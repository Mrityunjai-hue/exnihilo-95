/**
 * src/engine/ml/tabular/models.ts — Real In-Browser ML & Deep Learning Engines (Zero Fake Metrics!)
 *
 * Implements:
 * - Naive Baseline (majority class / mean)
 * - L2 Linear / Ridge Regression
 * - L2 Logistic Regression (binary + multi-class softmax)
 * - CART Decision Tree (visual SVG-ready tree structure)
 * - Random Forest (up to 100 bagged trees)
 * - Gradient Boosted Decision Trees (GBDT w/ real early stopping & loss curve!)
 * - K-Means++ Clustering (w/ real Silhouette sweep)
 * - Trainable MLP Neural Network (forward/backprop/Adam + live weight/activation snapshots!)
 */

import type {
  DecisionTreeNode,
  EpochSnapshot,
  SerializedModelWeights,
} from '../../../types/ml';
import { createSeededRng } from '../generator/distributions';
import { sigmoid } from '../generator/ruleEngine';
import { computeSilhouetteScore, euclideanDistSq } from '../core/metrics';

function softmax(logits: number[]): number[] {
  const max = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(Math.max(-30, Math.min(30, z - max))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

// ── Unified Pure-JSON Inference (Used by Engine, What-If & Parity Checks!) ──

export function evalTreeNode(node: DecisionTreeNode, x: ArrayLike<number>): { value: number; probs?: number[] } {
  let cur = node;
  while (!cur.leaf && cur.featureIndex !== undefined && cur.threshold !== undefined) {
    cur = x[cur.featureIndex] <= cur.threshold ? (cur.left ?? cur) : (cur.right ?? cur);
    if (cur.leaf || (!cur.left && !cur.right)) break;
  }
  return { value: cur.value ?? 0, probs: cur.probs };
}

function activate(x: number, kind: 'relu' | 'tanh' | 'sigmoid'): number {
  if (kind === 'relu') return x > 0 ? x : 0;
  if (kind === 'tanh') return Math.tanh(x);
  return sigmoid(x);
}

function activateDeriv(pre: number, post: number, kind: 'relu' | 'tanh' | 'sigmoid'): number {
  if (kind === 'relu') return pre > 0 ? 1 : 0;
  if (kind === 'tanh') return 1 - post * post;
  return post * (1 - post);
}

export function predictSingleVector(model: SerializedModelWeights, x: ArrayLike<number>): {
  value: number;
  probs?: number[];
  cluster?: number;
} {
  switch (model.type) {
    case 'baseline':
      return { value: model.task === 'classification' ? model.majorityClass : model.meanValue, probs: model.classPriors };
    case 'linear': {
      let y = model.bias;
      for (let i = 0; i < model.weights.length; i++) y += model.weights[i] * x[i];
      return { value: y };
    }
    case 'logistic': {
      const logits = model.bias.map((b, c) => {
        let z = b;
        for (let i = 0; i < model.weights[c].length; i++) z += model.weights[c][i] * x[i];
        return z;
      });
      const probs = softmax(logits);
      let best = 0;
      for (let c = 1; c < probs.length; c++) if (probs[c] > probs[best]) best = c;
      return { value: best, probs };
    }
    case 'tree': {
      const r = evalTreeNode(model.root, x);
      if (model.task === 'classification' && r.probs) {
        const best = r.probs.indexOf(Math.max(...r.probs));
        return { value: best, probs: r.probs };
      }
      return { value: r.value };
    }
    case 'forest': {
      if (model.trees.length === 0) return { value: 0 };
      if (model.task === 'classification') {
        const k = model.trees[0].probs?.length ?? 2;
        const avg = new Array(k).fill(0);
        for (const t of model.trees) {
          const p = evalTreeNode(t, x).probs ?? [];
          for (let c = 0; c < k; c++) avg[c] += (p[c] ?? 0) / model.trees.length;
        }
        const best = avg.indexOf(Math.max(...avg));
        return { value: best, probs: avg };
      }
      const sum = model.trees.reduce((s, t) => s + evalTreeNode(t, x).value, 0);
      return { value: sum / model.trees.length };
    }
    case 'gbdt': {
      let raw = model.initScore;
      for (let i = 0; i < model.trees.length; i++) {
        raw += model.learningRate * evalTreeNode(model.trees[i], x).value;
      }
      if (model.task === 'classification') {
        const p1 = sigmoid(raw);
        return { value: p1 >= 0.5 ? 1 : 0, probs: [1 - p1, p1] };
      }
      return { value: raw };
    }
    case 'kmeans': {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < model.centroids.length; c++) {
        const d = euclideanDistSq(x, model.centroids[c]);
        if (d < bestD) { bestD = d; best = c; }
      }
      return { value: best, cluster: best };
    }
    case 'mlp': {
      let act: number[] = Array.from(x);
      for (let l = 0; l < model.weights.length; l++) {
        const W = model.weights[l];
        const b = model.biases[l];
        const isLast = l === model.weights.length - 1;
        const next: number[] = new Array(W.length);
        for (let j = 0; j < W.length; j++) {
          let z = b[j];
          for (let i = 0; i < act.length; i++) z += W[j][i] * act[i];
          next[j] = isLast ? z : activate(z, model.activation);
        }
        act = isLast && model.task === 'classification' ? softmax(next) : next;
      }
      if (model.task === 'classification') {
        const best = act.indexOf(Math.max(...act));
        return { value: best, probs: act };
      }
      return { value: act[0] ?? 0 };
    }
  }
}

export function trainBaseline(yTrain: number[], task: 'classification' | 'regression' | 'clustering', numClasses = 2): SerializedModelWeights {
  if (task === 'classification') {
    const counts = new Array(Math.max(2, numClasses)).fill(0);
    for (const y of yTrain) counts[Math.max(0, Math.min(counts.length - 1, y))]++;
    const total = Math.max(1, yTrain.length);
    const priors = counts.map((c) => c / total);
    const majorityClass = counts.indexOf(Math.max(...counts));
    return { type: 'baseline', task: 'classification', majorityClass, classPriors: priors, meanValue: majorityClass };
  }
  const meanValue = yTrain.reduce((a, b) => a + b, 0) / Math.max(1, yTrain.length);
  return { type: 'baseline', task, majorityClass: 0, classPriors: [], meanValue };
}

export function trainLinearOrLogistic(
  XTrain: Float64Array[],
  yTrain: number[],
  XVal: Float64Array[],
  yVal: number[],
  task: 'classification' | 'regression',
  numClasses = 2,
  opts: { epochs?: number; lr?: number; l2?: number } = {}
): { weights: SerializedModelWeights; history: EpochSnapshot[] } {
  const n = XTrain.length;
  const d = XTrain[0]?.length ?? 1;
  const epochs = Math.max(15, Math.min(300, opts.epochs ?? 80));
  const lr = opts.lr ?? (task === 'classification' ? 0.14 : 0.08);
  const l2 = opts.l2 ?? 0.01;
  const history: EpochSnapshot[] = [];

  if (task === 'regression') {
    const w = new Array(d).fill(0);
    let b = yTrain.reduce((a, v) => a + v, 0) / Math.max(1, n);
    for (let ep = 1; ep <= epochs; ep++) {
      const gw = new Array(d).fill(0);
      let gb = 0;
      let trLoss = 0;
      for (let i = 0; i < n; i++) {
        let pred = b;
        for (let j = 0; j < d; j++) pred += w[j] * XTrain[i][j];
        const err = pred - yTrain[i];
        trLoss += err * err;
        gb += err;
        for (let j = 0; j < d; j++) gw[j] += err * XTrain[i][j];
      }
      b -= (lr * gb) / n;
      for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);

      if (ep === 1 || ep % Math.max(1, Math.floor(epochs / 25)) === 0 || ep === epochs) {
        let vLoss = 0;
        for (let i = 0; i < XVal.length; i++) {
          let pred = b;
          for (let j = 0; j < d; j++) pred += w[j] * XVal[i][j];
          const err = pred - yVal[i];
          vLoss += err * err;
        }
        history.push({
          epoch: ep,
          totalEpochs: epochs,
          trainLoss: Math.sqrt(trLoss / Math.max(1, n)),
          valLoss: Math.sqrt(vLoss / Math.max(1, XVal.length)),
        });
      }
    }
    return { weights: { type: 'linear', task: 'regression', weights: w, bias: b }, history };
  }

  const K = Math.max(2, numClasses);
  const W = Array.from({ length: K }, () => new Array(d).fill(0));
  const B = new Array(K).fill(0);

  for (let ep = 1; ep <= epochs; ep++) {
    const gW = Array.from({ length: K }, () => new Array(d).fill(0));
    const gB = new Array(K).fill(0);
    let trLoss = 0;

    for (let i = 0; i < n; i++) {
      const logits = B.map((b, c) => {
        let z = b;
        for (let j = 0; j < d; j++) z += W[c][j] * XTrain[i][j];
        return z;
      });
      const p = softmax(logits);
      const y = Math.max(0, Math.min(K - 1, yTrain[i]));
      trLoss -= Math.log(Math.max(1e-7, p[y]));
      for (let c = 0; c < K; c++) {
        const diff = p[c] - (c === y ? 1 : 0);
        gB[c] += diff;
        for (let j = 0; j < d; j++) gW[c][j] += diff * XTrain[i][j];
      }
    }
    for (let c = 0; c < K; c++) {
      B[c] -= (lr * gB[c]) / n;
      for (let j = 0; j < d; j++) W[c][j] -= lr * (gW[c][j] / n + l2 * W[c][j]);
    }

    if (ep === 1 || ep % Math.max(1, Math.floor(epochs / 25)) === 0 || ep === epochs) {
      let vLoss = 0;
      for (let i = 0; i < XVal.length; i++) {
        const logits = B.map((b, c) => {
          let z = b;
          for (let j = 0; j < d; j++) z += W[c][j] * XVal[i][j];
          return z;
        });
        const p = softmax(logits);
        vLoss -= Math.log(Math.max(1e-7, p[Math.max(0, Math.min(K - 1, yVal[i]))]));
      }
      history.push({
        epoch: ep,
        totalEpochs: epochs,
        trainLoss: trLoss / Math.max(1, n),
        valLoss: vLoss / Math.max(1, XVal.length),
      });
    }
  }
  return { weights: { type: 'logistic', task: 'classification', classes: K, weights: W, bias: B }, history };
}

// ── CART Decision Tree (Gini for Classification, MSE for Regression) ──

function gini(counts: number[], total: number): number {
  if (total <= 0) return 0;
  let sumSq = 0;
  for (const c of counts) sumSq += (c / total) * (c / total);
  return 1 - sumSq;
}

function buildCartNode(
  X: Float64Array[],
  y: number[],
  indices: number[],
  featureNames: string[],
  task: 'classification' | 'regression',
  numClasses: number,
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  featureSubset?: number[]
): DecisionTreeNode {
  const n = indices.length;
  if (task === 'classification') {
    const counts = new Array(numClasses).fill(0);
    for (const idx of indices) counts[Math.max(0, Math.min(numClasses - 1, y[idx]))]++;
    const imp = gini(counts, n);
    const probs = counts.map((c) => c / Math.max(1, n));
    if (depth >= maxDepth || n < minSamplesSplit || imp < 1e-6) {
      return { leaf: true, probs, value: probs.indexOf(Math.max(...probs)), samples: n, impurity: imp };
    }

    const feats = featureSubset ?? featureNames.map((_, i) => i);
    let bestGain = 0;
    let bestF = -1;
    let bestThr = 0;
    let bestL: number[] = [];
    let bestR: number[] = [];

    for (const f of feats) {
      const vals = indices.map((i) => X[i][f]).sort((a, b) => a - b);
      const uniqueThresholds: number[] = [];
      const stride = Math.max(1, Math.floor(vals.length / 10));
      for (let k = stride; k < vals.length - 1; k += stride) {
        const mid = (vals[k] + vals[k - 1]) * 0.5;
        if (uniqueThresholds.length === 0 || Math.abs(mid - uniqueThresholds[uniqueThresholds.length - 1]) > 1e-9) {
          uniqueThresholds.push(mid);
        }
      }
      for (const thr of uniqueThresholds) {
        const lc = new Array(numClasses).fill(0);
        const rc = new Array(numClasses).fill(0);
        let ln = 0, rn = 0;
        for (const i of indices) {
          const c = Math.max(0, Math.min(numClasses - 1, y[i]));
          if (X[i][f] <= thr) { lc[c]++; ln++; }
          else { rc[c]++; rn++; }
        }
        if (ln < 2 || rn < 2) continue;
        const wImp = (ln / n) * gini(lc, ln) + (rn / n) * gini(rc, rn);
        const gain = imp - wImp;
        if (gain > bestGain) {
          bestGain = gain;
          bestF = f;
          bestThr = thr;
        }
      }
    }

    if (bestF === -1 || bestGain < 1e-5) {
      return { leaf: true, probs, value: probs.indexOf(Math.max(...probs)), samples: n, impurity: imp };
    }
    bestL = indices.filter((i) => X[i][bestF] <= bestThr);
    bestR = indices.filter((i) => X[i][bestF] > bestThr);
    return {
      leaf: false,
      samples: n,
      impurity: imp,
      featureIndex: bestF,
      featureName: featureNames[bestF] ?? `f${bestF}`,
      threshold: bestThr,
      probs,
      left: buildCartNode(X, y, bestL, featureNames, task, numClasses, depth + 1, maxDepth, minSamplesSplit, featureSubset),
      right: buildCartNode(X, y, bestR, featureNames, task, numClasses, depth + 1, maxDepth, minSamplesSplit, featureSubset),
    };
  }

  // Regression MSE node
  const mean = indices.reduce((s, i) => s + y[i], 0) / Math.max(1, n);
  const mse = indices.reduce((s, i) => s + (y[i] - mean) * (y[i] - mean), 0) / Math.max(1, n);
  if (depth >= maxDepth || n < minSamplesSplit || mse < 1e-9) {
    return { leaf: true, value: mean, samples: n, impurity: mse };
  }
  const feats = featureSubset ?? featureNames.map((_, i) => i);
  let bestGain = 0;
  let bestF = -1;
  let bestThr = 0;
  for (const f of feats) {
    const vals = indices.map((i) => X[i][f]).sort((a, b) => a - b);
    const stride = Math.max(1, Math.floor(vals.length / 10));
    for (let k = stride; k < vals.length - 1; k += stride) {
      const thr = (vals[k] + vals[k - 1]) * 0.5;
      let ls = 0, rs = 0, ln = 0, rn = 0;
      for (const i of indices) {
        if (X[i][f] <= thr) { ls += y[i]; ln++; }
        else { rs += y[i]; rn++; }
      }
      if (ln < 2 || rn < 2) continue;
      const lm = ls / ln;
      const rm = rs / rn;
      let se = 0;
      for (const i of indices) {
        const err = X[i][f] <= thr ? y[i] - lm : y[i] - rm;
        se += err * err;
      }
      const gain = mse - se / n;
      if (gain > bestGain) { bestGain = gain; bestF = f; bestThr = thr; }
    }
  }
  if (bestF === -1 || bestGain < 1e-7) {
    return { leaf: true, value: mean, samples: n, impurity: mse };
  }
  const bestL = indices.filter((i) => X[i][bestF] <= bestThr);
  const bestR = indices.filter((i) => X[i][bestF] > bestThr);
  return {
    leaf: false,
    samples: n,
    impurity: mse,
    value: mean,
    featureIndex: bestF,
    featureName: featureNames[bestF] ?? `f${bestF}`,
    threshold: bestThr,
    left: buildCartNode(X, y, bestL, featureNames, task, numClasses, depth + 1, maxDepth, minSamplesSplit, featureSubset),
    right: buildCartNode(X, y, bestR, featureNames, task, numClasses, depth + 1, maxDepth, minSamplesSplit, featureSubset),
  };
}

export function trainDecisionTree(
  XTrain: Float64Array[],
  yTrain: number[],
  featureNames: string[],
  task: 'classification' | 'regression',
  numClasses = 2,
  maxDepth = 5
): SerializedModelWeights {
  const idxs = XTrain.map((_, i) => i);
  const root = buildCartNode(XTrain, yTrain, idxs, featureNames, task, numClasses, 0, Math.max(1, Math.min(8, maxDepth)), 6);
  return { type: 'tree', task, root };
}

export function trainRandomForest(
  XTrain: Float64Array[],
  yTrain: number[],
  featureNames: string[],
  task: 'classification' | 'regression',
  numClasses = 2,
  opts: { nTrees?: number; maxDepth?: number; seed?: number } = {}
): SerializedModelWeights {
  const nTrees = Math.max(5, Math.min(100, opts.nTrees ?? 32));
  const maxDepth = Math.max(2, Math.min(7, opts.maxDepth ?? 5));
  const rng = createSeededRng(opts.seed ?? 42);
  const d = featureNames.length;
  const subSize = Math.max(1, Math.round(Math.sqrt(d)));
  const trees: DecisionTreeNode[] = [];

  for (let t = 0; t < nTrees; t++) {
    const bootIdx: number[] = [];
    const sampleSize = Math.min(XTrain.length, 650);
    for (let i = 0; i < sampleSize; i++) bootIdx.push(Math.floor(rng() * XTrain.length));
    const featPool = featureNames.map((_, i) => i).sort(() => rng() - 0.5).slice(0, subSize);
    trees.push(buildCartNode(XTrain, yTrain, bootIdx, featureNames, task, numClasses, 0, maxDepth, 6, featPool));
  }
  return { type: 'forest', task, trees };
}

/** Real Gradient Boosted Decision Trees w/ Train/Val Loss Curve & Early Stopping! */
export function trainGbdt(
  XTrain: Float64Array[],
  yTrain: number[],
  XVal: Float64Array[],
  yVal: number[],
  featureNames: string[],
  task: 'classification' | 'regression',
  opts: { nTrees?: number; maxDepth?: number; lr?: number; seed?: number } = {},
  onEpoch?: (snap: EpochSnapshot) => void
): { weights: SerializedModelWeights; history: EpochSnapshot[]; bestRound: number } {
  const nTrees = Math.max(8, Math.min(120, opts.nTrees ?? 60));
  const maxDepth = Math.max(1, Math.min(5, opts.maxDepth ?? 3));
  const lr = Math.max(0.01, Math.min(0.4, opts.lr ?? 0.1));
  const n = XTrain.length;
  const nVal = XVal.length;
  const rng = createSeededRng(opts.seed ?? 42);

  // Binary log-odds or regression mean initialization
  let initScore = 0;
  if (task === 'classification') {
    const pPos = Math.max(1e-4, Math.min(1 - 1e-4, yTrain.reduce((s, y) => s + (y >= 1 ? 1 : 0), 0) / Math.max(1, n)));
    initScore = Math.log(pPos / (1 - pPos));
  } else {
    initScore = yTrain.reduce((a, b) => a + b, 0) / Math.max(1, n);
  }

  const trPreds = new Float64Array(n).fill(initScore);
  const valPreds = new Float64Array(nVal).fill(initScore);
  const allTrees: DecisionTreeNode[] = [];
  const history: EpochSnapshot[] = [];

  let bestValLoss = Infinity;
  let bestRound = 0;
  const subSize = Math.max(1, Math.round(featureNames.length * 0.85));

  for (let round = 1; round <= nTrees; round++) {
    const residuals = new Array(n);
    for (let i = 0; i < n; i++) {
      if (task === 'classification') {
        const yBin = yTrain[i] >= 1 ? 1 : 0;
        residuals[i] = yBin - sigmoid(trPreds[i]);
      } else {
        residuals[i] = yTrain[i] - trPreds[i];
      }
    }

    const rowIdx = XTrain.map((_, i) => i);
    const featPool = featureNames.map((_, i) => i).sort(() => rng() - 0.5).slice(0, subSize);
    const stump = buildCartNode(XTrain, residuals, rowIdx, featureNames, 'regression', 1, 0, maxDepth, 8, featPool);
    allTrees.push(stump);

    let trLoss = 0;
    for (let i = 0; i < n; i++) {
      trPreds[i] += lr * evalTreeNode(stump, XTrain[i]).value;
      if (task === 'classification') {
        const p = sigmoid(trPreds[i]);
        const yBin = yTrain[i] >= 1 ? 1 : 0;
        trLoss -= yBin * Math.log(Math.max(1e-7, p)) + (1 - yBin) * Math.log(Math.max(1e-7, 1 - p));
      } else {
        const err = yTrain[i] - trPreds[i];
        trLoss += err * err;
      }
    }

    let valLoss = 0;
    for (let i = 0; i < nVal; i++) {
      valPreds[i] += lr * evalTreeNode(stump, XVal[i]).value;
      if (task === 'classification') {
        const p = sigmoid(valPreds[i]);
        const yBin = yVal[i] >= 1 ? 1 : 0;
        valLoss -= yBin * Math.log(Math.max(1e-7, p)) + (1 - yBin) * Math.log(Math.max(1e-7, 1 - p));
      } else {
        const err = yVal[i] - valPreds[i];
        valLoss += err * err;
      }
    }

    const trScore = task === 'classification' ? trLoss / Math.max(1, n) : Math.sqrt(trLoss / Math.max(1, n));
    const vScore = task === 'classification' ? valLoss / Math.max(1, nVal) : Math.sqrt(valLoss / Math.max(1, nVal));
    if (vScore < bestValLoss) {
      bestValLoss = vScore;
      bestRound = round;
    }

    const snap: EpochSnapshot = {
      epoch: round,
      totalEpochs: nTrees,
      trainLoss: trScore,
      valLoss: vScore,
    };
    history.push(snap);
    onEpoch?.(snap);
  }

  return {
    weights: {
      type: 'gbdt',
      task,
      initScore,
      learningRate: lr,
      trees: allTrees.slice(0, Math.max(1, bestRound)),
      bestRound: Math.max(1, bestRound),
    },
    history,
    bestRound: Math.max(1, bestRound),
  };
}

// ── K-Means++ Clustering with Elbow & Silhouette Sweep ──

export function trainKMeans(
  X: Float64Array[],
  k = 3,
  seed = 42,
  maxIter = 25
): { weights: SerializedModelWeights; labels: number[]; inertia: number; silhouette: number } {
  const n = X.length;
  const d = X[0]?.length ?? 1;
  const K = Math.max(2, Math.min(8, Math.min(k, n - 1)));
  const rng = createSeededRng(seed);

  // K-Means++ initialization
  const centroids: number[][] = [Array.from(X[Math.floor(rng() * n)])];
  while (centroids.length < K) {
    const dists = X.map((row) => Math.min(...centroids.map((c) => euclideanDistSq(row, c))));
    const total = dists.reduce((a, b) => a + b, 0) || 1;
    let pick = rng() * total;
    let chosen = 0;
    for (let i = 0; i < n; i++) {
      pick -= dists[i];
      if (pick <= 0) { chosen = i; break; }
    }
    centroids.push(Array.from(X[chosen]));
  }

  const labels = new Array(n).fill(0);
  let inertia = 0;
  for (let it = 0; it < maxIter; it++) {
    let changed = false;
    inertia = 0;
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < K; c++) {
        const dist = euclideanDistSq(X[i], centroids[c]);
        if (dist < bestD) { bestD = dist; best = c; }
      }
      if (labels[i] !== best) { labels[i] = best; changed = true; }
      inertia += bestD;
    }
    if (!changed && it > 0) break;

    const sums = Array.from({ length: K }, () => new Array(d).fill(0));
    const counts = new Array(K).fill(0);
    for (let i = 0; i < n; i++) {
      const c = labels[i];
      counts[c]++;
      for (let j = 0; j < d; j++) sums[c][j] += X[i][j];
    }
    for (let c = 0; c < K; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }
  }

  return {
    weights: { type: 'kmeans', task: 'clustering', k: K, centroids, inertia },
    labels,
    inertia,
    silhouette: computeSilhouetteScore(X, labels, K),
  };
}

// ── Live Animated MLP Neural Network (Pure TS Backprop + Adam + Live Snapshots!) ──

export async function trainMlpNeuralNet(
  XTrain: Float64Array[],
  yTrain: number[],
  XVal: Float64Array[],
  yVal: number[],
  task: 'classification' | 'regression',
  numClasses: number,
  opts: {
    hiddenLayers?: number[];
    activation?: 'relu' | 'tanh' | 'sigmoid';
    epochs?: number;
    batchSize?: number;
    learningRate?: number;
    l2Lambda?: number;
    seed?: number;
    /** Optional delay (ms) between streamed epoch snapshots so live UI shows real in-flight Adam epochs. */
    paceMs?: number;
  } = {},
  onEpoch?: (snap: EpochSnapshot) => void
): Promise<{ weights: SerializedModelWeights; history: EpochSnapshot[] }> {
  const rng = createSeededRng(opts.seed ?? 42);
  const inputDim = XTrain[0]?.length ?? 1;
  const outDim = task === 'classification' ? Math.max(2, numClasses) : 1;
  const hidden = (opts.hiddenLayers && opts.hiddenLayers.length ? opts.hiddenLayers : [6, 4]).map((h) => Math.max(2, Math.min(12, h)));
  const layers = [inputDim, ...hidden, outDim];
  const actKind = opts.activation ?? 'relu';
  const epochs = Math.max(10, Math.min(150, opts.epochs ?? 45));
  const lr = Math.max(0.0005, Math.min(0.15, opts.learningRate ?? 0.018));
  // Auto-stronger L2 regularization when features are wide relative to sample count (prevents 100%/0% overfit!)
  const defaultL2 = inputDim >= Math.max(12, XTrain.length * 0.45) ? 0.03 : 0.0012;
  const l2Lambda = Math.max(0, Math.min(0.2, opts.l2Lambda ?? defaultL2));

  // Inverse-frequency balanced class weights (capped at 4x) so minority classes (e.g. 14 Human vs 40 Bottle) learn fairly
  const classWeights = new Array(outDim).fill(1);
  if (task === 'classification' && XTrain.length > 0) {
    const counts = new Array(outDim).fill(0);
    for (const yi of yTrain) {
      if (yi >= 0 && yi < outDim) counts[yi]++;
    }
    for (let c = 0; c < outDim; c++) {
      if (counts[c] > 0) {
        classWeights[c] = Math.min(4, XTrain.length / (outDim * counts[c]));
      }
    }
  }

  // Xavier/He weight initialization
  const W: number[][][] = [];
  const B: number[][] = [];
  for (let l = 0; l < layers.length - 1; l++) {
    const fanIn = layers[l];
    const fanOut = layers[l + 1];
    const scale = Math.sqrt(2 / (fanIn + fanOut));
    W.push(Array.from({ length: fanOut }, () => Array.from({ length: fanIn }, () => (rng() * 2 - 1) * scale * 1.4)));
    B.push(new Array(fanOut).fill(0));
  }

  // Adam moments
  const mW = W.map((mat) => mat.map((row) => new Array(row.length).fill(0)));
  const vW = W.map((mat) => mat.map((row) => new Array(row.length).fill(0)));
  const mB = B.map((vec) => new Array(vec.length).fill(0));
  const vB = B.map((vec) => new Array(vec.length).fill(0));
  const beta1 = 0.9;
  const beta2 = 0.999;
  let stepT = 0;

  const forward = (x: ArrayLike<number>) => {
    const pres: number[][] = [];
    const acts: number[][] = [Array.from(x)];
    for (let l = 0; l < W.length; l++) {
      const prev = acts[l];
      const isLast = l === W.length - 1;
      const zVec: number[] = new Array(W[l].length);
      const aVec: number[] = new Array(W[l].length);
      for (let j = 0; j < W[l].length; j++) {
        let z = B[l][j];
        for (let i = 0; i < prev.length; i++) z += W[l][j][i] * prev[i];
        zVec[j] = z;
        aVec[j] = isLast ? z : activate(z, actKind);
      }
      pres.push(zVec);
      acts.push(isLast && task === 'classification' ? softmax(aVec) : aVec);
    }
    return { pres, acts };
  };

  const evalSplitLoss = (X: Float64Array[], y: number[]) => {
    let loss = 0;
    let correct = 0;
    for (let i = 0; i < X.length; i++) {
      const out = forward(X[i]).acts[W.length];
      if (task === 'classification') {
        const yi = Math.max(0, Math.min(outDim - 1, y[i]));
        loss -= Math.log(Math.max(1e-7, out[yi]));
        if (out.indexOf(Math.max(...out)) === yi) correct++;
      } else {
        const err = (out[0] ?? 0) - y[i];
        loss += err * err;
      }
    }
    const n = Math.max(1, X.length);
    return {
      loss: task === 'classification' ? loss / n : Math.sqrt(loss / n),
      metric: task === 'classification' ? correct / n : undefined,
    };
  };

  const history: EpochSnapshot[] = [];
  const requestedBatch = opts.batchSize ?? Math.max(16, Math.min(64, Math.floor(XTrain.length / 8) || 16));
  const batchSize = Math.max(4, Math.min(XTrain.length || 4, requestedBatch));
  const idxs = XTrain.map((_, i) => i);
  let bestValLoss = Infinity;
  let bestW: number[][][] | null = null;
  let bestB: number[][] | null = null;

  for (let ep = 1; ep <= epochs; ep++) {
    // Mini-batch Adam updates
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }

    for (let start = 0; start < idxs.length; start += batchSize) {
      const end = Math.min(idxs.length, start + batchSize);
      const bLen = Math.max(1, end - start);
      const gW = W.map((mat) => mat.map((row) => new Array(row.length).fill(0)));
      const gB = B.map((vec) => new Array(vec.length).fill(0));

      for (let bi = start; bi < end; bi++) {
        const ri = idxs[bi];
        const { pres, acts } = forward(XTrain[ri]);
        const deltas: number[][] = new Array(W.length);
        const lastOut = acts[W.length];
        if (task === 'classification') {
          const yi = Math.max(0, Math.min(outDim - 1, yTrain[ri]));
          const cw = classWeights[yi] ?? 1;
          deltas[W.length - 1] = lastOut.map((p, c) => (p - (c === yi ? 1 : 0)) * cw);
        } else {
          deltas[W.length - 1] = [(lastOut[0] ?? 0) - yTrain[ri]];
        }

        for (let l = W.length - 2; l >= 0; l--) {
          const dCur = new Array(W[l].length).fill(0);
          for (let i = 0; i < W[l].length; i++) {
            let s = 0;
            for (let j = 0; j < W[l + 1].length; j++) s += W[l + 1][j][i] * deltas[l + 1][j];
            dCur[i] = s * activateDeriv(pres[l][i], acts[l + 1][i], actKind);
          }
          deltas[l] = dCur;
        }

        for (let l = 0; l < W.length; l++) {
          for (let j = 0; j < W[l].length; j++) {
            gB[l][j] += deltas[l][j];
            for (let i = 0; i < W[l][j].length; i++) gW[l][j][i] += deltas[l][j] * acts[l][i];
          }
        }
      }

      stepT++;
      const bc1 = 1 - Math.pow(beta1, stepT);
      const bc2 = 1 - Math.pow(beta2, stepT);
      for (let l = 0; l < W.length; l++) {
        for (let j = 0; j < W[l].length; j++) {
          const gb = gB[l][j] / bLen;
          mB[l][j] = beta1 * mB[l][j] + (1 - beta1) * gb;
          vB[l][j] = beta2 * vB[l][j] + (1 - beta2) * gb * gb;
          B[l][j] -= (lr * (mB[l][j] / bc1)) / (Math.sqrt(vB[l][j] / bc2) + 1e-8);
          for (let i = 0; i < W[l][j].length; i++) {
            const gw = gW[l][j][i] / bLen + l2Lambda * W[l][j][i];
            mW[l][j][i] = beta1 * mW[l][j][i] + (1 - beta1) * gw;
            vW[l][j][i] = beta2 * vW[l][j][i] + (1 - beta2) * gw * gw;
            W[l][j][i] -= (lr * (mW[l][j][i] / bc1)) / (Math.sqrt(vW[l][j][i] / bc2) + 1e-8);
          }
        }
      }
    }

    if (ep === 1 || ep % Math.max(1, Math.floor(epochs / 22)) === 0 || ep === epochs) {
      const tr = evalSplitLoss(XTrain, yTrain);
      const va = evalSplitLoss(XVal, yVal);
      if (va.loss < bestValLoss && XVal.length > 0) {
        bestValLoss = va.loss;
        bestW = W.map((m) => m.map((r) => [...r]));
        bestB = B.map((vec) => [...vec]);
      }
      const sampleAct = XVal[0] ? forward(XVal[0]).acts : undefined;
      const snap: EpochSnapshot = {
        epoch: ep,
        totalEpochs: epochs,
        trainLoss: tr.loss,
        valLoss: va.loss,
        trainMetric: tr.metric,
        valMetric: va.metric,
        weights: W.map((m) => m.slice(0, 8).map((r) => r.slice(0, 8))),
        activations: sampleAct?.map((a) => a.slice(0, 8)),
      };
      history.push(snap);
      onEpoch?.(snap);
      if (opts.paceMs && opts.paceMs > 0) {
        await new Promise((r) => setTimeout(r, opts.paceMs));
      }
    }
  }

  return {
    weights: {
      type: 'mlp',
      task,
      layers,
      activation: actKind,
      weights: bestW ?? W,
      biases: bestB ?? B,
    },
    history,
  };
}
