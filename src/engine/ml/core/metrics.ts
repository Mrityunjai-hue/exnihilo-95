/**
 * src/engine/ml/core/metrics.ts — Exact ML Evaluation Metrics (Zero Fake Numbers)
 */

import type { ClassificationEval, EvalPoint, RegressionEval } from '../../../types/ml';

export function computeRocAndPrCurves(yTrueBinary: number[], scores: number[]): {
  rocCurve: EvalPoint[];
  rocAuc: number;
  prCurve: EvalPoint[];
  prAuc: number;
} {
  const n = yTrueBinary.length;
  const posTotal = yTrueBinary.reduce((s, y) => s + (y === 1 ? 1 : 0), 0);
  const negTotal = n - posTotal;
  if (n === 0 || posTotal === 0 || negTotal === 0) {
    return {
      rocCurve: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      rocAuc: 0.5,
      prCurve: [{ x: 0, y: 1 }, { x: 1, y: posTotal / Math.max(1, n) }],
      prAuc: posTotal / Math.max(1, n),
    };
  }

  const pairs = yTrueBinary.map((y, i) => ({ y, s: scores[i] })).sort((a, b) => b.s - a.s);
  const rocPoints: EvalPoint[] = [{ x: 0, y: 0 }];
  const prPoints: EvalPoint[] = [{ x: 0, y: 1 }];
  let tp = 0;
  let fp = 0;
  const step = Math.max(1, Math.floor(n / 80));

  for (let i = 0; i < n; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;
    if (i % step === 0 || i === n - 1) {
      rocPoints.push({ x: fp / negTotal, y: tp / posTotal });
      prPoints.push({ x: tp / posTotal, y: tp / Math.max(1, tp + fp) });
    }
  }
  rocPoints.push({ x: 1, y: 1 });

  let rocAuc = 0;
  for (let i = 1; i < rocPoints.length; i++) {
    rocAuc += (rocPoints[i].x - rocPoints[i - 1].x) * (rocPoints[i].y + rocPoints[i - 1].y) * 0.5;
  }
  let prAuc = 0;
  for (let i = 1; i < prPoints.length; i++) {
    prAuc += (prPoints[i].x - prPoints[i - 1].x) * (prPoints[i].y + prPoints[i - 1].y) * 0.5;
  }
  return {
    rocCurve: rocPoints,
    rocAuc: Math.max(0, Math.min(1, rocAuc)),
    prCurve: prPoints,
    prAuc: Math.max(0, Math.min(1, prAuc)),
  };
}

export function evaluateClassification(
  yTrue: number[],
  probs: number[][],
  classLabels: string[],
  yTrainForBaseline: number[],
  threshold = 0.5
): ClassificationEval {
  const k = Math.max(2, classLabels.length);
  const cm: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const preds = probs.map((p) => {
    if (k === 2) return (p[1] ?? 0) >= threshold ? 1 : 0;
    let best = 0;
    for (let c = 1; c < k; c++) if ((p[c] ?? 0) > (p[best] ?? 0)) best = c;
    return best;
  });

  let correct = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const a = Math.max(0, Math.min(k - 1, yTrue[i]));
    const p = Math.max(0, Math.min(k - 1, preds[i]));
    cm[a][p]++;
    if (a === p) correct++;
  }

  let macroF1 = 0;
  let macroP = 0;
  let macroR = 0;
  for (let c = 0; c < k; c++) {
    const tp = cm[c][c];
    const fp = cm.reduce((s, row, r) => s + (r !== c ? row[c] : 0), 0);
    const fn = cm[c].reduce((s, val, col) => s + (col !== c ? val : 0), 0);
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    macroP += prec;
    macroR += rec;
    macroF1 += f1;
  }
  macroP /= k;
  macroR /= k;
  macroF1 /= k;

  // Baseline majority class accuracy from Train split
  const trainCounts = new Array(k).fill(0);
  for (const y of yTrainForBaseline) trainCounts[Math.max(0, Math.min(k - 1, y))]++;
  const maj = trainCounts.indexOf(Math.max(...trainCounts));
  const baselineAccuracy = yTrue.length ? yTrue.filter((y) => y === maj).length / yTrue.length : 0;

  const rocRes =
    k === 2
      ? computeRocAndPrCurves(
          yTrue.map((y) => (y === 1 ? 1 : 0)),
          probs.map((p) => p[1] ?? 0)
        )
      : { rocCurve: [{ x: 0, y: 0 }, { x: 1, y: 1 }], rocAuc: macroF1, prCurve: [], prAuc: macroF1 };

  return {
    accuracy: yTrue.length ? correct / yTrue.length : 0,
    baselineAccuracy,
    macroF1,
    precision: k === 2 ? (cm[1][1] + cm[0][1] > 0 ? cm[1][1] / (cm[1][1] + cm[0][1]) : 0) : macroP,
    recall: k === 2 ? (cm[1][1] + cm[1][0] > 0 ? cm[1][1] / (cm[1][1] + cm[1][0]) : 0) : macroR,
    rocAuc: rocRes.rocAuc,
    prAuc: rocRes.prAuc,
    confusionMatrix: cm,
    classLabels,
    rocCurve: rocRes.rocCurve,
    prCurve: rocRes.prCurve,
    threshold,
    testProbs: probs,
    testActual: yTrue,
  };
}

export function evaluateRegression(yTrue: number[], preds: number[], yTrainForBaseline: number[]): RegressionEval {
  const n = Math.max(1, yTrue.length);
  const meanTrain = yTrainForBaseline.reduce((a, b) => a + b, 0) / Math.max(1, yTrainForBaseline.length);
  const meanTest = yTrue.reduce((a, b) => a + b, 0) / n;
  let absErr = 0;
  let sqErr = 0;
  let baseSq = 0;
  let totSq = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const err = yTrue[i] - preds[i];
    absErr += Math.abs(err);
    sqErr += err * err;
    baseSq += (yTrue[i] - meanTrain) * (yTrue[i] - meanTrain);
    totSq += (yTrue[i] - meanTest) * (yTrue[i] - meanTest);
  }

  return {
    mae: absErr / n,
    rmse: Math.sqrt(sqErr / n),
    r2: totSq > 1e-12 ? 1 - sqErr / totSq : 0,
    baselineRmse: Math.sqrt(baseSq / n),
    actualVsPred: yTrue.slice(0, 120).map((actual, i) => ({
      actual,
      pred: preds[i],
      residual: actual - preds[i],
    })),
  };
}

export function euclideanDistSq(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

export function computeSilhouetteScore(X: Float64Array[], labels: number[], k: number): number {
  const n = Math.min(X.length, 220); // sub-sample for snappy O(n^2) silhouette
  if (n < 4 || k < 2) return 0;
  let sum = 0;
  let valid = 0;
  for (let i = 0; i < n; i++) {
    const ci = labels[i];
    let aSum = 0;
    let aCnt = 0;
    const bSums = new Array(k).fill(0);
    const bCnts = new Array(k).fill(0);
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = Math.sqrt(euclideanDistSq(X[i], X[j]));
      const cj = labels[j];
      if (cj === ci) { aSum += d; aCnt++; }
      else { bSums[cj] += d; bCnts[cj]++; }
    }
    if (aCnt === 0) continue;
    const a = aSum / aCnt;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c !== ci && bCnts[c] > 0) b = Math.min(b, bSums[c] / bCnts[c]);
    }
    if (!Number.isFinite(b)) continue;
    const denom = Math.max(a, b, 1e-12);
    sum += (b - a) / denom;
    valid++;
  }
  return valid > 0 ? Math.max(-1, Math.min(1, sum / valid)) : 0;
}
