/**
 * src/engine/ml/worker/runner.ts — Shared Pure ML Execution Pipeline
 *
 * Used identically inside ml.worker.ts (browser off-thread) and Node/Vitest tests.
 */

import type {
  EpochSnapshot,
  EvalReport,
  MLNodeConfig,
  MLNodeKind,
  ModelRaceEntry,
  SplitDataset,
  TrainedModelArtifact,
} from '../../../types/ml';
import { sha256Hex } from '../../../utils/mlValidation';
import { evaluateClassification, evaluateRegression } from '../core/metrics';
import { projectToPca2D } from '../core/pca';
import { assessTestGeneralization, computePermutationImportance } from '../tabular/explain';
import {
  predictSingleVector,
  trainBaseline,
  trainDecisionTree,
  trainGbdt,
  trainKMeans,
  trainLinearOrLogistic,
  trainMlpNeuralNet,
  trainRandomForest,
} from '../tabular/models';

export function buildEvalReport(
  split: SplitDataset,
  weights: TrainedModelArtifact['weights'],
  modelLabel: string,
  trainMs: number,
  history: EpochSnapshot[],
  threshold = 0.5,
  kLabels?: number[],
  elbowSweep?: Array<{ k: number; inertia: number; silhouette: number }>
): EvalReport {
  const bestEpoch = history.length
    ? history.reduce((best, cur) => (cur.valLoss < best.valLoss ? cur : best), history[0]).epoch
    : undefined;
  const overfitDetected =
    history.length >= 6 &&
    bestEpoch !== undefined &&
    history[history.length - 1].valLoss > history[history.length - 1].trainLoss * 1.35 &&
    bestEpoch < history[history.length - 1].epoch;

  const featureImportance = computePermutationImportance(
    weights,
    split.XTest,
    split.yTest,
    split.preprocessor.expandedNames,
    split.task
  );
  const genCheck = assessTestGeneralization(split.XTrain, split.XTest);

  if (split.task === 'classification') {
    const probs = split.XTest.map((x) => {
      const p = predictSingleVector(weights, x).probs;
      if (p && p.length) return p;
      const k = Math.max(2, split.preprocessor.classLabels.length);
      return new Array(k).fill(1 / k);
    });
    const cls = evaluateClassification(
      split.yTest,
      probs,
      split.preprocessor.classLabels,
      split.yTrain,
      threshold
    );
    const lift = ((cls.accuracy - cls.baselineAccuracy) * 100).toFixed(1);
    const topFeat = featureImportance[0]?.feature;
    return {
      task: 'classification',
      modelType: weights.type,
      modelLabel,
      trainMs,
      history,
      classification: cls,
      featureImportance,
      bestEpoch,
      overfitDetected,
      generalizationWarning: genCheck.warning,
      summary: `${modelLabel} scored ${(cls.accuracy * 100).toFixed(1)}% accuracy (${Number(lift) >= 0 ? '+' : ''}${lift} pts vs baseline, Macro-F1 ${cls.macroF1.toFixed(2)}, ROC-AUC ${cls.rocAuc.toFixed(2)})${topFeat ? ` — led by ${topFeat}.` : '.'}`,
    };
  }

  if (split.task === 'regression') {
    const preds = split.XTest.map((x) => predictSingleVector(weights, x).value);
    const reg = evaluateRegression(split.yTest, preds, split.yTrain);
    const topFeat = featureImportance[0]?.feature;
    return {
      task: 'regression',
      modelType: weights.type,
      modelLabel,
      trainMs,
      history,
      regression: reg,
      featureImportance,
      bestEpoch,
      overfitDetected,
      summary: `${modelLabel} achieved RMSE ${reg.rmse.toFixed(1)} vs baseline ${reg.baselineRmse.toFixed(1)} (R² ${reg.r2.toFixed(2)}, MAE ${reg.mae.toFixed(1)})${topFeat ? ` — driven by ${topFeat}.` : '.'}`,
    };
  }

  // Clustering
  const km = weights.type === 'kmeans' ? weights : null;
  const labels = kLabels ?? split.XTrain.map((x) => predictSingleVector(weights, x).cluster ?? 0);
  const pcaPts = projectToPca2D(split.XTrain.slice(0, 260));
  const counts = new Map<number, number>();
  for (const c of labels) counts.set(c, (counts.get(c) ?? 0) + 1);
  const total = Math.max(1, labels.length);
  const k = km?.k ?? 3;
  const sweepItem = elbowSweep?.find((e) => e.k === k);
  const silhouette = sweepItem?.silhouette ?? 0;

  return {
    task: 'clustering',
    modelType: weights.type,
    modelLabel,
    trainMs,
    history,
    clustering: {
      k,
      silhouette,
      inertia: km?.inertia ?? 0,
      elbowSweep: elbowSweep ?? [],
      pca2d: pcaPts.map((pt, i) => ({ x: pt.x, y: pt.y, cluster: labels[i] ?? 0 })),
      clusterSizes: Array.from(counts.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([cluster, count]) => ({ cluster, count, pct: (count / total) * 100 })),
    },
    featureImportance: [],
    summary: `K-Means grouped ${total} rows into ${k} clusters with Silhouette Score ${silhouette.toFixed(2)}.`,
  };
}

export async function runModelTraining(
  kind: MLNodeKind,
  split: SplitDataset,
  config: MLNodeConfig,
  onEpoch?: (snap: EpochSnapshot) => void,
  epochPaceMs = 0
): Promise<TrainedModelArtifact> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const numClasses = Math.max(2, split.preprocessor.classLabels.length);
  const seed = config.seed ?? 42;
  const threshold = config.threshold ?? 0.5;
  let weights: TrainedModelArtifact['weights'];
  let label = 'Model';
  let history: EpochSnapshot[] = [];
  let kLabels: number[] | undefined;
  let elbowSweep: Array<{ k: number; inertia: number; silhouette: number }> | undefined;

  if (split.task === 'clustering' || kind === 'train_kmeans') {
    const k = config.kClusters ?? 3;
    elbowSweep = [];
    let chosen = trainKMeans(split.XTrain, k, seed);
    for (let cand = 2; cand <= Math.min(6, Math.max(2, split.XTrain.length - 1)); cand++) {
      const res = cand === k ? chosen : trainKMeans(split.XTrain, cand, seed);
      elbowSweep.push({ k: cand, inertia: res.inertia, silhouette: res.silhouette });
      if (cand === k) chosen = res;
    }
    weights = chosen.weights;
    kLabels = chosen.labels;
    label = `K-Means (K=${k})`;
  } else if (kind === 'train_nn') {
    label = 'Neural Network (MLP)';
    const res = await trainMlpNeuralNet(
      split.XTrain,
      split.yTrain,
      split.XVal,
      split.yVal,
      split.task,
      numClasses,
      {
        hiddenLayers: config.hiddenLayers ?? [6, 4],
        activation: config.activation ?? 'relu',
        epochs: config.epochs ?? 45,
        batchSize: config.batchSize,
        learningRate: config.learningRate ?? 0.018,
        l2Lambda: config.l2Lambda,
        seed,
        paceMs: epochPaceMs,
      },
      onEpoch
    );
    weights = res.weights;
    history = res.history;
  } else if (kind === 'train_gbdt') {
    if (split.task === 'classification' && numClasses > 2) {
      throw new Error(`GBDT Booster currently supports binary (2-class) classification or regression. Use Neural Network, Random Forest, Decision Tree, or Logistic for ${numClasses} classes.`);
    }
    label = 'GBDT Booster';
    const res = trainGbdt(
      split.XTrain,
      split.yTrain,
      split.XVal,
      split.yVal,
      split.preprocessor.expandedNames,
      split.task,
      {
        nTrees: config.nTrees ?? 60,
        maxDepth: config.maxDepth ?? 3,
        lr: config.learningRate ?? 0.1,
        seed,
      },
      onEpoch
    );
    weights = res.weights;
    history = res.history;
  } else if (kind === 'train_rf') {
    const nTrees = Math.max(5, Math.min(100, config.nTrees ?? 35));
    label = `Random Forest (${nTrees})`;
    weights = trainRandomForest(
      split.XTrain,
      split.yTrain,
      split.preprocessor.expandedNames,
      split.task,
      numClasses,
      { nTrees, maxDepth: config.maxDepth ?? 5, seed }
    );
  } else if (kind === 'train_tree') {
    label = 'Decision Tree';
    weights = trainDecisionTree(
      split.XTrain,
      split.yTrain,
      split.preprocessor.expandedNames,
      split.task,
      numClasses,
      config.maxDepth ?? 4
    );
  } else {
    label = split.task === 'classification' ? 'Logistic Regression' : 'Ridge Linear Regression';
    const res = trainLinearOrLogistic(
      split.XTrain,
      split.yTrain,
      split.XVal,
      split.yVal,
      split.task,
      numClasses,
      { epochs: config.epochs ?? 80, lr: config.learningRate, l2: config.l2Lambda ?? 0.01 }
    );
    weights = res.weights;
    history = res.history;
  }

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const evalReport = buildEvalReport(split, weights, label, elapsed, history, threshold, kLabels, elbowSweep);

  // Fast real "Race All Models" baseline comparison on the exact same held-out test split
  let race: ModelRaceEntry[] | undefined;
  if (split.task !== 'clustering') {
    const baseW = trainBaseline(split.yTrain, split.task, numClasses);
    const baseRep = buildEvalReport(split, baseW, 'Baseline', 1, [], threshold);
    const metricName = split.task === 'classification' ? 'Accuracy' : 'RMSE';
    const scoreOf = (r: EvalReport) =>
      split.task === 'classification' ? r.classification?.accuracy ?? 0 : r.regression?.rmse ?? 0;

    race = [
      { modelType: 'baseline', label: 'Baseline', score: scoreOf(baseRep), metricName, trainMs: 1, weights: baseW, evalReport: baseRep },
      { modelType: weights.type, label, score: scoreOf(evalReport), metricName, trainMs: elapsed, weights, evalReport },
    ];
    if (kind !== 'train_linear') {
      const linT0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const lin = trainLinearOrLogistic(split.XTrain, split.yTrain, split.XVal, split.yVal, split.task, numClasses, { epochs: 55 });
      const linRep = buildEvalReport(split, lin.weights, split.task === 'classification' ? 'Logistic' : 'Linear', (typeof performance !== 'undefined' ? performance.now() : Date.now()) - linT0, lin.history, threshold);
      race.push({ modelType: lin.weights.type, label: linRep.modelLabel, score: scoreOf(linRep), metricName, trainMs: linRep.trainMs, weights: lin.weights, evalReport: linRep });
    }
    if (kind !== 'train_tree') {
      const treeW = trainDecisionTree(split.XTrain, split.yTrain, split.preprocessor.expandedNames, split.task, numClasses, 4);
      const treeRep = buildEvalReport(split, treeW, 'Tree', 2, [], threshold);
      race.push({ modelType: 'tree', label: 'Tree', score: scoreOf(treeRep), metricName, trainMs: 2, weights: treeW, evalReport: treeRep });
    }
    race.sort((a, b) => (split.task === 'classification' ? b.score - a.score : a.score - b.score));
  }

  const sha256 = await sha256Hex(JSON.stringify(weights));
  return {
    schemaVersion: 1,
    modelId: `mdl_${Date.now().toString(36)}`,
    label,
    createdAt: new Date().toISOString(),
    task: split.task,
    preprocessor: split.preprocessor,
    weights,
    evalReport,
    race,
    sha256,
  };
}
