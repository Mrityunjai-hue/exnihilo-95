/**
 * src/engine/ml/image/imageTrainer.ts — Honest, Leakage-Proof Image Classification Trainer
 *
 * Supports:
 *  - Semantic 1024-dim MobileNetV3 embeddings (angle/background invariant!) OR 72-dim offline baseline
 *  - Burst-duplicate grouping via perceptual dHash64 (NEVER split across train/val/test!)
 *  - Single-label Softmax (temperature-scaled) AND Multi-label One-vs-Rest Sigmoid (both objects!)
 *  - Left/Right crop dual-object check so side-by-side objects are flagged honestly
 *  - Refuses fake test percentages when unique groups < 6, flags tiny test splits (< 8)
 */

import type { EpochSnapshot, SerializedModelWeights } from '../../../types/ml';
import {
  applyTemperature,
  buildRealityChecks,
  checkOodAndAbstain,
  fitTemperatureScaling,
  groupImageBurstDuplicates,
  stratifiedGroupSplit,
  type RealityCheck,
} from '../core/splitGuard';
import {
  predictSingleVector,
  trainBaseline,
  trainLinearOrLogistic,
  trainMlpNeuralNet,
} from '../tabular/models';
import { IMAGE_FEATURE_COUNT, type ImageClassBucket } from './imageFeatures';

export type ImageHeadAlgo = 'prototype' | 'logistic' | 'mlp';
export type ImagePredictionMode = 'single' | 'multi';
export type ImageFeatureSource = 'mobilenetv3' | 'baseline72';

export interface ImageRaceEntry {
  id: ImageHeadAlgo | 'baseline';
  label: string;
  testAcc: number;
  valAcc: number;
  trainAcc: number;
  winner: boolean;
}

export interface TrainedImageBundle {
  algo: ImageHeadAlgo;
  recommendedAlgo: ImageHeadAlgo;
  predictionMode: ImagePredictionMode;
  featureSource: ImageFeatureSource;
  featureDim: number;
  classLabels: string[];
  weights: SerializedModelWeights;
  /** Independent One-vs-Rest binary sigmoid heads for true multi-label & dual-object detection */
  ovrWeights: Array<{ w: number[]; b: number }>;
  temperature: number;
  centroids: number[][];
  meanCentroidDist: number;
  stdCentroidDist: number;
  trainAcc: number;
  valAcc: number;
  testAcc: number;
  baselineAcc: number;
  insufficientTestData: boolean;
  lowConfidenceTest: boolean;
  uniqueTrainGroups: number;
  uniqueValGroups: number;
  uniqueTestGroups: number;
  confusion: number[][];
  testProbs: number[][];
  testActual: number[];
  yTrain: number[];
  trainMs: number;
  race: ImageRaceEntry[];
  history: EpochSnapshot[];
  warnings: RealityCheck[];
  classStats: Array<{ name: string; total: number; unique: number; blurryCount: number }>;
}

function sigmoidScalar(z: number): number {
  const c = Math.max(-30, Math.min(30, z));
  return 1 / (1 + Math.exp(-c));
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}

function l2Dist(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    s += d * d;
  }
  return Math.sqrt(s);
}

/** Trains a cosine prototype matcher encoded directly as a pure-JSON logistic weight matrix. */
function trainCosinePrototype(XTrain: Float64Array[], yTrain: number[], numClasses: number, dim: number): SerializedModelWeights {
  const counts = new Array<number>(numClasses).fill(0);
  const weights = Array.from({ length: numClasses }, () => new Array<number>(dim).fill(0));
  XTrain.forEach((x, idx) => {
    const c = yTrain[idx];
    counts[c]++;
    for (let j = 0; j < dim; j++) weights[c][j] += x[j];
  });
  // Scale logit gain cleanly so cosine similarities map to well-separated probabilities
  const gain = dim >= 256 ? 10 : 6;
  for (let c = 0; c < numClasses; c++) {
    let norm = 0;
    for (let j = 0; j < dim; j++) {
      weights[c][j] /= Math.max(1, counts[c]);
      norm += weights[c][j] * weights[c][j];
    }
    norm = Math.sqrt(norm) || 1;
    for (let j = 0; j < dim; j++) weights[c][j] = (weights[c][j] / norm) * gain;
  }
  return {
    type: 'logistic',
    task: 'classification',
    classes: numClasses,
    weights,
    bias: new Array<number>(numClasses).fill(0),
  };
}

/**
 * Trains independent L2-regularized One-vs-Rest binary sigmoid classifiers AND records
 * real per-epoch mean BCE train/val loss + validation accuracy so Under the hood ALWAYS
 * displays a true learning curve in Multi-label mode.
 */
export function trainOvRSigmoid(
  XTrain: Float64Array[],
  yTrain: number[],
  numClasses: number,
  opts: { epochs?: number; lr?: number; l2?: number; XVal?: Float64Array[]; yVal?: number[] } = {}
): { heads: Array<{ w: number[]; b: number }>; history: EpochSnapshot[] } {
  const n = XTrain.length;
  const d = XTrain[0]?.length ?? IMAGE_FEATURE_COUNT;
  const epochs = opts.epochs ?? (d >= 256 ? 90 : 75);
  const lr = opts.lr ?? (d >= 256 ? 0.55 : 0.2);
  const l2 = opts.l2 ?? (d >= 256 ? 0.01 : 0.03);
  const XVal = opts.XVal && opts.XVal.length > 0 ? opts.XVal : XTrain;
  const yVal = opts.yVal && opts.yVal.length > 0 ? opts.yVal : yTrain;

  const heads: Array<{ w: number[]; b: number; wPos: number; wNeg: number }> = [];
  for (let c = 0; c < numClasses; c++) {
    const posCount = yTrain.reduce((s, y) => s + (y === c ? 1 : 0), 0);
    const negCount = Math.max(1, n - posCount);
    heads.push({
      w: new Array<number>(d).fill(0),
      b: 0,
      wPos: n / (2 * Math.max(1, posCount)),
      wNeg: n / (2 * negCount),
    });
  }

  const history: EpochSnapshot[] = [];
  const sampleEvery = Math.max(1, Math.floor(epochs / 30));

  for (let ep = 1; ep <= epochs; ep++) {
    let trLossSum = 0;
    const invN = 1 / Math.max(1, n);
    for (let c = 0; c < numClasses; c++) {
      const h = heads[c];
      const gw = new Array<number>(d).fill(0);
      let gb = 0;
      for (let i = 0; i < n; i++) {
        const x = XTrain[i];
        const y = yTrain[i] === c ? 1 : 0;
        const p = sigmoidScalar(dot(h.w, x) + h.b);
        if (ep === 1 || ep === epochs || ep % sampleEvery === 0) {
          trLossSum -= y * Math.log(Math.max(1e-7, p)) + (1 - y) * Math.log(Math.max(1e-7, 1 - p));
        }
        const err = (p - y) * (y === 1 ? h.wPos : h.wNeg);
        for (let j = 0; j < d; j++) gw[j] += err * x[j];
        gb += err;
      }
      for (let j = 0; j < d; j++) h.w[j] -= lr * (gw[j] * invN + l2 * h.w[j]);
      h.b -= lr * gb * invN;
    }

    if (ep === 1 || ep === epochs || ep % sampleEvery === 0) {
      let valLossSum = 0;
      let valOk = 0;
      for (let i = 0; i < XVal.length; i++) {
        let bestC = 0;
        let bestP = -1;
        for (let c = 0; c < numClasses; c++) {
          const p = sigmoidScalar(dot(heads[c].w, XVal[i]) + heads[c].b);
          const y = yVal[i] === c ? 1 : 0;
          valLossSum -= y * Math.log(Math.max(1e-7, p)) + (1 - y) * Math.log(Math.max(1e-7, 1 - p));
          if (p > bestP) {
            bestP = p;
            bestC = c;
          }
        }
        if (bestC === yVal[i]) valOk++;
      }
      history.push({
        epoch: ep,
        totalEpochs: epochs,
        trainLoss: trLossSum / Math.max(1, n * numClasses),
        valLoss: valLossSum / Math.max(1, XVal.length * numClasses),
        valMetric: XVal.length > 0 ? valOk / XVal.length : 0,
      });
    }
  }

  return { heads: heads.map(({ w, b }) => ({ w, b })), history };
}

export function predictOvRSigmoid(heads: Array<{ w: number[]; b: number }>, x: ArrayLike<number>): number[] {
  return heads.map((h) => sigmoidScalar(dot(h.w, x) + h.b));
}

function logitsFromModel(model: SerializedModelWeights, x: ArrayLike<number>, numClasses: number): number[] {
  if (model.type === 'logistic') {
    return model.bias.map((b, c) => dot(model.weights[c], x) + b);
  }
  const p = predictSingleVector(model, x);
  const probs = p.probs ?? Array.from({ length: numClasses }, (_, i) => (i === Math.round(p.value) ? 1 : 0));
  return probs.map((v) => Math.log(Math.max(1e-6, v)));
}

function evalSplit(model: SerializedModelWeights, X: Float64Array[], y: number[], K: number, T = 1.0) {
  const cm = Array.from({ length: K }, () => new Array<number>(K).fill(0));
  let ok = 0;
  for (let i = 0; i < X.length; i++) {
    const probs = applyTemperature(logitsFromModel(model, X[i], K), T);
    const pred = probs.indexOf(Math.max(...probs));
    cm[y[i]][pred]++;
    if (pred === y[i]) ok++;
  }
  return { acc: X.length > 0 ? ok / X.length : 0, cm };
}

export function recommendImageAlgo(minUniquePerClass: number, featureSource: ImageFeatureSource = 'baseline72'): ImageHeadAlgo {
  if (featureSource === 'mobilenetv3') {
    // Cosine Prototype & Logistic excel on L2-normalized semantic MobileNetV3 embeddings
    return minUniquePerClass < 15 ? 'prototype' : 'logistic';
  }
  if (minUniquePerClass < 12) return 'prototype';
  if (minUniquePerClass < 40) return 'logistic';
  return 'mlp';
}

export interface CropDualCheckResult {
  bothDetected: boolean;
  detectedLabels: string[];
  leftLabel?: string;
  rightLabel?: string;
}

/** Checks left/right crop probabilities to honestly detect two distinct objects side by side. */
export function detectDualObjectsFromProbs(
  classLabels: string[],
  leftProbs: number[] | null,
  rightProbs: number[] | null,
  detectThreshold = 0.55
): CropDualCheckResult {
  if (!leftProbs || !rightProbs || classLabels.length < 2) {
    return { bothDetected: false, detectedLabels: [] };
  }
  const lIdx = leftProbs.indexOf(Math.max(...leftProbs, 0));
  const rIdx = rightProbs.indexOf(Math.max(...rightProbs, 0));
  const lConf = leftProbs[lIdx] ?? 0;
  const rConf = rightProbs[rIdx] ?? 0;
  if (lIdx !== rIdx && lConf >= detectThreshold && rConf >= detectThreshold) {
    return {
      bothDetected: true,
      detectedLabels: [classLabels[lIdx], classLabels[rIdx]],
      leftLabel: classLabels[lIdx],
      rightLabel: classLabels[rIdx],
    };
  }
  return { bothDetected: false, detectedLabels: [] };
}

export function predictImageWithGuards(
  bundle: TrainedImageBundle,
  features: number[],
  abstentionThreshold = 0.6,
  crops?: { left?: number[] | null; right?: number[] | null }
): {
  probs: number[];
  label: string;
  topIdx: number;
  topProb: number;
  isUncertain: boolean;
  isOod: boolean;
  minDist: number;
  detectedLabels: string[];
  dualCropCheck: CropDualCheckResult;
} {
  const fullProbs =
    bundle.predictionMode === 'multi'
      ? predictOvRSigmoid(bundle.ovrWeights, features)
      : applyTemperature(logitsFromModel(bundle.weights, features, bundle.classLabels.length), bundle.temperature);

  const leftProbs =
    crops?.left && crops.left.length === bundle.featureDim
      ? bundle.predictionMode === 'multi'
        ? predictOvRSigmoid(bundle.ovrWeights, crops.left)
        : applyTemperature(logitsFromModel(bundle.weights, crops.left, bundle.classLabels.length), bundle.temperature)
      : null;
  const rightProbs =
    crops?.right && crops.right.length === bundle.featureDim
      ? bundle.predictionMode === 'multi'
        ? predictOvRSigmoid(bundle.ovrWeights, crops.right)
        : applyTemperature(logitsFromModel(bundle.weights, crops.right, bundle.classLabels.length), bundle.temperature)
      : null;

  // In multi-label mode, pool full + left + right crops so two side-by-side objects both trigger cleanly
  const probs =
    bundle.predictionMode === 'multi'
      ? fullProbs.map((p, i) => Math.max(p, leftProbs?.[i] ?? 0, rightProbs?.[i] ?? 0))
      : fullProbs;

  let minDist = Infinity;
  for (const c of bundle.centroids) {
    const d = l2Dist(features, c);
    if (d < minDist) minDist = d;
  }
  const guard = checkOodAndAbstain(probs, minDist, bundle.meanCentroidDist, bundle.stdCentroidDist, abstentionThreshold);
  const dualCropCheck = detectDualObjectsFromProbs(bundle.classLabels, leftProbs, rightProbs, Math.max(0.5, abstentionThreshold - 0.05));

  let detectedLabels: string[] = [];
  if (bundle.predictionMode === 'multi') {
    const multiThr = Math.min(0.55, Math.max(0.45, abstentionThreshold - 0.05));
    detectedLabels = bundle.classLabels.filter((_, i) => (probs[i] ?? 0) >= multiThr);
  } else if (dualCropCheck.bothDetected) {
    detectedLabels = dualCropCheck.detectedLabels;
  }

  // When two objects are explicitly present in separate crops, don't dismiss it as "Uncertain" noise
  return {
    probs,
    label: bundle.classLabels[guard.topIdx] ?? '',
    topIdx: guard.topIdx,
    topProb: guard.topProb,
    isUncertain: detectedLabels.length >= 2 ? false : guard.isUncertain,
    isOod: guard.isOod,
    minDist,
    detectedLabels,
    dualCropCheck,
  };
}

export async function trainImageWithSplitGuard(
  classes: ImageClassBucket[],
  requestedAlgo: ImageHeadAlgo | 'auto',
  opts: {
    epochs?: number;
    lr?: number;
    l2?: number;
    paceMs?: number;
    predictionMode?: ImagePredictionMode;
    featureSource?: ImageFeatureSource;
  } = {},
  onEpoch?: (snap: EpochSnapshot) => void
): Promise<TrainedImageBundle> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const active = classes.filter((c) => c.enabled && c.samples.length > 0);
  if (active.length < 2) throw new Error('Enable at least 2 classes with images before training.');
  const K = active.length;
  const classLabels = active.map((c) => c.name);
  const predictionMode: ImagePredictionMode = opts.predictionMode ?? 'single';

  // Use semantic MobileNetV3 embeddings whenever requested & available, else 72-dim offline baseline
  const useMobileNet =
    opts.featureSource === 'mobilenetv3' &&
    active.every((cls) => cls.samples.some((s) => Array.isArray(s.embedding) && s.embedding.length > 0));
  const featureSource: ImageFeatureSource = useMobileNet ? 'mobilenetv3' : 'baseline72';

  const getVec = (s: { features: number[]; embedding?: number[] }) =>
    useMobileNet ? s.embedding ?? [] : s.features;
  const sampleDim = active.flatMap((c) => c.samples).map((s) => getVec(s).length).find((len) => len > 0) ?? IMAGE_FEATURE_COUNT;

  const XAll: Float64Array[] = [];
  const yAll: number[] = [];
  const gAll: number[] = [];
  const classStats: Array<{ name: string; total: number; unique: number; blurryCount: number }> = [];
  let gOffset = 0;

  active.forEach((cls, ci) => {
    const hashes = cls.samples.map((s) => s.dhash ?? '');
    const burst = groupImageBurstDuplicates(hashes, 6);
    const blurryCount = cls.samples.filter((s) => s.blurLabel === 'blurry').length;
    classStats.push({ name: cls.name, total: cls.samples.length, unique: burst.uniqueCount, blurryCount });
    cls.samples.forEach((s, idx) => {
      const vec = getVec(s);
      if (vec.length !== sampleDim) return;
      XAll.push(Float64Array.from(vec));
      yAll.push(ci);
      gAll.push(gOffset + (burst.groupIds[idx] ?? idx));
    });
    gOffset += burst.uniqueCount + 1;
  });

  if (XAll.length < 4) throw new Error('Add at least 4 total images across 2+ classes.');

  const split = stratifiedGroupSplit(yAll, gAll, 0.7, 0.15, 42);
  const XTrain = split.trainIdx.map((i) => XAll[i]);
  const yTrain = split.trainIdx.map((i) => yAll[i]);
  const XVal = split.valIdx.length > 0 ? split.valIdx.map((i) => XAll[i]) : XTrain;
  const yVal = split.valIdx.length > 0 ? split.valIdx.map((i) => yAll[i]) : yTrain;
  const XTest = split.testIdx.length > 0 ? split.testIdx.map((i) => XAll[i]) : XVal;
  const yTest = split.testIdx.length > 0 ? split.testIdx.map((i) => yAll[i]) : yVal;

  const minUnique = Math.min(...classStats.map((c) => c.unique));
  const recAlgo = recommendImageAlgo(minUnique, featureSource);
  const chosenAlgo: ImageHeadAlgo = requestedAlgo === 'auto' ? recAlgo : requestedAlgo;
  const epochs = opts.epochs ?? (useMobileNet ? 90 : chosenAlgo === 'mlp' ? 50 : 75);
  const lr = opts.lr ?? (useMobileNet ? (chosenAlgo === 'mlp' ? 0.008 : 0.45) : chosenAlgo === 'mlp' ? 0.01 : 0.12);
  const l2 = opts.l2 ?? (useMobileNet ? 0.01 : minUnique < 15 ? 0.04 : 0.015);

  const protoW = trainCosinePrototype(XTrain, yTrain, K, sampleDim);
  const logRes = trainLinearOrLogistic(XTrain, yTrain, XVal, yVal, 'classification', K, { epochs, lr, l2 });
  const ovrRes = trainOvRSigmoid(XTrain, yTrain, K, {
    epochs: useMobileNet ? 90 : 75,
    lr: useMobileNet ? 0.55 : 0.2,
    l2: useMobileNet ? 0.01 : 0.03,
    XVal,
    yVal,
  });
  const ovrWeights = ovrRes.heads;

  // Skip heavy MLP training when not selected on high-dim 1024 embeddings so training finishes in <100ms
  const shouldTrainMlp = chosenAlgo === 'mlp' || !useMobileNet;
  const mlpRes = shouldTrainMlp
    ? await trainMlpNeuralNet(
        XTrain,
        yTrain,
        XVal,
        yVal,
        'classification',
        K,
        {
          epochs: useMobileNet ? Math.min(40, Math.max(20, epochs)) : Math.min(80, Math.max(25, epochs)),
          learningRate: Math.min(0.03, lr),
          batchSize: 12,
          hiddenLayers: useMobileNet ? [6] : [6, 4],
          activation: 'tanh',
          l2Lambda: l2,
          seed: 42,
          paceMs: chosenAlgo === 'mlp' ? opts.paceMs ?? 45 : 0,
        },
        chosenAlgo === 'mlp' ? onEpoch : undefined
      )
    : null;
  const baseW = trainBaseline(yTrain, 'classification', K);

  const pickedRaw = chosenAlgo === 'prototype' ? protoW : chosenAlgo === 'logistic' ? logRes.weights : mlpRes!.weights;
  const valLogits = split.valIdx.length >= 4 ? XVal.map((x) => logitsFromModel(pickedRaw, x, K)) : [];
  const temperature = valLogits.length >= 4 ? fitTemperatureScaling(valLogits, yVal) : 1.0;

  const evalAll = (mdl: SerializedModelWeights, T = 1.0) => ({
    train: evalSplit(mdl, XTrain, yTrain, K, T),
    val: evalSplit(mdl, XVal, yVal, K, T),
    test: evalSplit(mdl, XTest, yTest, K, T),
  });

  const pEv = evalAll(protoW, 1.0);
  const lEv = evalAll(logRes.weights, chosenAlgo === 'logistic' ? temperature : 1.0);
  const mEv = mlpRes ? evalAll(mlpRes.weights, chosenAlgo === 'mlp' ? temperature : 1.0) : null;
  const bEv = evalAll(baseW, 1.0);

  const raceRaw = [
    { id: 'prototype' as const, label: 'Cosine Prototype', ev: pEv },
    { id: 'logistic' as const, label: 'Softmax Logistic', ev: lEv },
    ...(mEv ? [{ id: 'mlp' as const, label: 'Neural Network (MLP)', ev: mEv }] : []),
  ];
  const winner = [...raceRaw].sort((a, b) => b.ev.test.acc - a.ev.test.acc || b.ev.val.acc - a.ev.val.acc)[0].id;
  const race: ImageRaceEntry[] = [
    ...raceRaw.map((r) => ({
      id: r.id,
      label: r.label,
      testAcc: r.ev.test.acc,
      valAcc: r.ev.val.acc,
      trainAcc: r.ev.train.acc,
      winner: r.id === winner,
    })),
    { id: 'baseline', label: 'Majority Baseline', testAcc: bEv.test.acc, valAcc: bEv.val.acc, trainAcc: bEv.train.acc, winner: false },
  ];

  // Compute class centroids & intra-class distance spread on TRAIN set for OOD detection
  const centroids: number[][] = Array.from({ length: K }, () => new Array<number>(sampleDim).fill(0));
  const cCounts = new Array<number>(K).fill(0);
  XTrain.forEach((x, i) => {
    cCounts[yTrain[i]]++;
    for (let j = 0; j < sampleDim; j++) centroids[yTrain[i]][j] += x[j];
  });
  for (let c = 0; c < K; c++) for (let j = 0; j < sampleDim; j++) centroids[c][j] /= Math.max(1, cCounts[c]);
  const trainDists = XTrain.map((x, i) => l2Dist(x, centroids[yTrain[i]]));
  const meanCentroidDist = trainDists.reduce((s, d) => s + d, 0) / Math.max(1, trainDists.length);
  const stdCentroidDist = Math.sqrt(trainDists.reduce((s, d) => s + (d - meanCentroidDist) ** 2, 0) / Math.max(1, trainDists.length));

  const pickedEv = chosenAlgo === 'prototype' ? pEv : chosenAlgo === 'logistic' ? lEv : mEv!;
  const pickedT = chosenAlgo === 'prototype' ? 1.0 : temperature;
  const testProbs = XTest.map((x) => applyTemperature(logitsFromModel(pickedRaw, x, K), pickedT));
  const warnings = buildRealityChecks({
    classStats,
    trainAcc: pickedEv.train.acc,
    valAcc: pickedEv.val.acc,
    testUniqueCount: split.uniqueTestGroups,
    isRawPixelBaseline: featureSource === 'baseline72',
  });
  const trainMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));

  return {
    algo: chosenAlgo,
    recommendedAlgo: recAlgo,
    predictionMode,
    featureSource,
    featureDim: sampleDim,
    classLabels,
    weights: pickedRaw,
    ovrWeights,
    temperature: pickedT,
    centroids,
    meanCentroidDist,
    stdCentroidDist,
    trainAcc: pickedEv.train.acc,
    valAcc: pickedEv.val.acc,
    testAcc: pickedEv.test.acc,
    baselineAcc: bEv.test.acc,
    insufficientTestData: split.insufficientTestData,
    lowConfidenceTest: split.uniqueTestGroups < 8,
    uniqueTrainGroups: split.uniqueTrainGroups,
    uniqueValGroups: split.uniqueValGroups,
    uniqueTestGroups: split.uniqueTestGroups,
    confusion: pickedEv.test.cm,
    testProbs,
    testActual: yTest,
    yTrain,
    trainMs,
    race,
    history:
      predictionMode === 'multi'
        ? ovrRes.history
        : chosenAlgo === 'mlp'
          ? mlpRes?.history ?? []
          : chosenAlgo === 'logistic'
            ? logRes.history
            : [],
    warnings,
    classStats,
  };
}
