/**
 * src/engine/ml/tabular/explain.ts — Permutation Feature Importance & What-If Inference
 *
 * Uses continuous probability loss (negative log-loss for classification, RMSE for
 * regression) averaged across 3 permutations so correlated features and small test
 * splits still reveal real non-zero sensitivity instead of flat 0.000 step accuracy.
 */

import type {
  FeatureImportanceItem,
  FittedPreprocessor,
  PredictionOutput,
  SerializedModelWeights,
} from '../../../types/ml';
import { createSeededRng } from '../generator/distributions';
import { transformSingleRow } from '../core/preprocessor';
import { predictSingleVector } from './models';
import { humanizeAudioFeatureName } from '../audio/audioFeatures';
import { humanizePoseFeatureName } from '../pose/poseFeatures';

/** Maps raw image/audio/pose extractor indices to meaningful human-readable names. */
function humanizeFeatureName(name: string): string {
  if (name.startsWith('aud_')) return humanizeAudioFeatureName(name);
  if (name.startsWith('pose_')) return humanizePoseFeatureName(name);
  const m = name.match(/^px_(\d+)$/);
  if (!m) return name;
  const idx = Number(m[1]);
  if (idx < 48) {
    const cell = Math.floor(idx / 3);
    const ch = ['Red', 'Green', 'Blue'][idx % 3];
    const row = Math.floor(cell / 4);
    const col = cell % 4;
    const region =
      row <= 1 && col <= 1 ? 'Top-Left'
        : row <= 1 ? 'Top-Right'
          : col <= 1 ? 'Bottom-Left'
            : 'Bottom-Right';
    return `${region} ${ch}`;
  }
  if (idx < 56) return `Color Hist ${idx - 47}`;
  if (idx === 56) return 'Center R−G Chroma';
  if (idx === 57) return 'Center R−B Chroma';
  if (idx === 58) return 'Center G−B Chroma';
  if (idx === 59) return 'Global Brightness';
  return `Edge Region ${idx - 59}`;
}

export function computePermutationImportance(
  model: SerializedModelWeights,
  XTest: Float64Array[],
  yTest: number[],
  featureNames: string[],
  task: 'classification' | 'regression' | 'clustering'
): FeatureImportanceItem[] {
  if (task === 'clustering' || XTest.length < 2 || featureNames.length === 0) return [];

  // Continuous scoring (higher = better): -logLoss for classification, -RMSE for regression
  const scoreSet = (X: Float64Array[]) => {
    if (task === 'classification') {
      let nll = 0;
      for (let i = 0; i < X.length; i++) {
        const pred = predictSingleVector(model, X[i]);
        const probs = pred.probs;
        const yi = Math.max(0, yTest[i] | 0);
        const p = probs && probs[yi] !== undefined ? probs[yi] : (pred.value === yi ? 0.99 : 0.01);
        nll -= Math.log(Math.max(1e-5, Math.min(1, p)));
      }
      return -nll / Math.max(1, X.length);
    }
    let sq = 0;
    for (let i = 0; i < X.length; i++) {
      const err = predictSingleVector(model, X[i]).value - yTest[i];
      sq += err * err;
    }
    return -Math.sqrt(sq / Math.max(1, X.length));
  };

  const sampleN = Math.min(XTest.length, 260);
  const subX = XTest.slice(0, sampleN);
  const base = scoreSet(subX);
  const rng = createSeededRng(1337);
  const repeats = sampleN <= 40 ? 4 : 2;
  const isImage = featureNames.length >= 60 && featureNames.every((n) => n.startsWith('px_'));
  const isAudio = featureNames.length >= 60 && featureNames.every((n) => n.startsWith('aud_'));
  const isPose = featureNames.length >= 30 && featureNames.every((n) => n.startsWith('pose_'));

  const rawItems: FeatureImportanceItem[] = [];
  for (let f = 0; f < featureNames.length; f++) {
    let totalDrop = 0;
    for (let r = 0; r < repeats; r++) {
      const colVals = subX.map((row) => row[f]);
      for (let i = colVals.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [colVals[i], colVals[j]] = [colVals[j], colVals[i]];
      }
      const permuted = subX.map((row, i) => {
        const copy = new Float64Array(row);
        copy[f] = colVals[i];
        return copy;
      });
      totalDrop += Math.max(0, base - scoreSet(permuted));
    }
    rawItems.push({ feature: featureNames[f], importance: totalDrop / repeats });
  }

  // Group image/audio features by readable region/band so users see meaningful areas instead of raw indices!
  if (isImage || isAudio) {
    const labelOf = (raw: string) =>
      isImage
        ? humanizeFeatureName(raw).replace(/\s+(Red|Green|Blue)$/, '').replace(/\s+\d+$/, '')
        : humanizeFeatureName(raw);
    const grouped = new Map<string, number>();
    for (const it of rawItems) {
      const label = labelOf(it.feature);
      grouped.set(label, (grouped.get(label) ?? 0) + it.importance);
    }
    const groupedItems = Array.from(grouped.entries())
      .map(([feature, importance]) => ({ feature, importance }))
      .sort((a, b) => b.importance - a.importance);

    // If all permutation drops are still tiny (e.g. near-identical burst test frames), fallback honestly to input weight magnitude
    const maxDrop = groupedItems[0]?.importance ?? 0;
    if (maxDrop < 1e-4 && (model.type === 'mlp' || model.type === 'logistic')) {
      const wByRegion = new Map<string, number>();
      const firstMat = model.type === 'mlp' ? model.weights[0] : model.weights;
      for (let f = 0; f < featureNames.length; f++) {
        let mag = 0;
        for (const row of firstMat) mag += Math.abs(row[f] ?? 0);
        const label = labelOf(featureNames[f]);
        wByRegion.set(label, (wByRegion.get(label) ?? 0) + mag);
      }
      return Array.from(wByRegion.entries())
        .map(([feature, importance]) => ({ feature, importance }))
        .sort((a, b) => b.importance - a.importance)
        .slice(0, 8);
    }
    return groupedItems.slice(0, 8);
  }

  // Fallback for pose/tabular MLP/Logistic if hard-separable tiny split gave all ~0
  const pretty = isPose ? rawItems.map((it) => ({ feature: humanizeFeatureName(it.feature), importance: it.importance })) : rawItems;
  const maxTab = pretty.reduce((m, x) => Math.max(m, x.importance), 0);
  if (maxTab < 1e-5 && (model.type === 'mlp' || model.type === 'logistic')) {
    const firstMat = model.type === 'mlp' ? model.weights[0] : model.weights;
    return featureNames
      .map((feature, f) => ({
        feature: isPose ? humanizeFeatureName(feature) : feature,
        importance: firstMat.reduce((s, row) => s + Math.abs(row[f] ?? 0), 0),
      }))
      .sort((a, b) => b.importance - a.importance)
      .slice(0, 8);
  }

  return pretty.sort((a, b) => b.importance - a.importance).slice(0, 8);
}

/** Measures real Train->Test near-duplicate rate so burst webcam frames trigger an honest caution. */
export function assessTestGeneralization(
  XTrain: Float64Array[],
  XTest: Float64Array[]
): { nearDupPct: number; smallTestSet: boolean; warning?: string } {
  const testN = XTest.length;
  const smallTestSet = testN < 15;
  if (testN === 0 || XTrain.length === 0) {
    return { nearDupPct: 0, smallTestSet, warning: 'Very few test samples — metrics may be overly optimistic.' };
  }
  const d = XTest[0].length;
  const trainSample = XTrain.slice(0, Math.min(XTrain.length, 200));
  let nearDups = 0;
  for (let i = 0; i < testN; i++) {
    let bestRms = Infinity;
    for (let j = 0; j < trainSample.length; j++) {
      let sq = 0;
      for (let k = 0; k < d; k++) {
        const diff = XTest[i][k] - trainSample[j][k];
        sq += diff * diff;
      }
      const rms = Math.sqrt(sq / Math.max(1, d));
      if (rms < bestRms) bestRms = rms;
    }
    if (bestRms < 0.25) nearDups++;
  }
  const nearDupPct = (nearDups / testN) * 100;
  if (nearDupPct >= 50) {
    return {
      nearDupPct,
      smallTestSet,
      warning: `${Math.round(nearDupPct)}% of test samples are near-duplicates of training frames (burst capture). Capture varied angles & lighting for trustworthy accuracy.`,
    };
  }
  if (smallTestSet) {
    return {
      nearDupPct,
      smallTestSet,
      warning: `Only ${testN} unseen test rows — a single image swings accuracy by ${(100 / Math.max(1, testN)).toFixed(0)}%. Add more samples for reliable scores.`,
    };
  }
  return { nearDupPct, smallTestSet };
}

/** Real What-If single-row inference + leave-one-to-mean delta attribution. */
export function runWhatIfPrediction(
  model: SerializedModelWeights,
  preprocessor: FittedPreprocessor,
  rawRow: Record<string, string | number | boolean | null>,
  threshold = 0.5
): PredictionOutput {
  const vec = transformSingleRow(rawRow, preprocessor);
  const pred = predictSingleVector(model, vec);

  let primaryScore = pred.value;
  let label = String(pred.value);
  let probabilities: PredictionOutput['probabilities'];

  if (preprocessor.task === 'classification' && pred.probs) {
    probabilities = preprocessor.classLabels.map((lbl, i) => ({ label: lbl, prob: pred.probs![i] ?? 0 }));
    if (preprocessor.classLabels.length === 2) {
      primaryScore = pred.probs[1] ?? 0;
      const idx = primaryScore >= threshold ? 1 : 0;
      label = preprocessor.classLabels[idx] ?? String(idx);
    } else {
      const best = pred.probs.indexOf(Math.max(...pred.probs));
      primaryScore = pred.probs[best] ?? 0;
      label = preprocessor.classLabels[best] ?? String(best);
    }
  } else if (preprocessor.task === 'clustering') {
    label = `Cluster ${pred.cluster ?? 0}`;
  }

  const contributions = preprocessor.expandedNames.map((name, i) => {
    const neutral = new Float64Array(vec);
    neutral[i] = 0;
    const alt = predictSingleVector(model, neutral);
    const altScore =
      preprocessor.task === 'classification' && alt.probs && preprocessor.classLabels.length === 2
        ? alt.probs[1] ?? 0
        : alt.value;
    return { feature: name, delta: primaryScore - altScore };
  }).filter((c) => Math.abs(c.delta) > 1e-4)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 5);

  return {
    task: preprocessor.task,
    label,
    value: primaryScore,
    probabilities,
    contributions,
  };
}
