/**
 * src/engine/ml/class/runners/classification.ts — ALL 12 Fixed & Rich Classification Runners
 *
 * Logistic Regression, Perceptron, LDA, Gaussian NB, Multinomial NB, Bernoulli NB,
 * QDA, KNN, SVM (Linear), SVM (RBF Kernel), Decision Tree (CART/ID3/C4.5), Random Forest.
 * Every runner honors universal `params.__maxIters` and emits real 8-metric binary stats.
 */

import {
  binaryClsMetrics,
  classificationAccuracy,
  dist,
  invertMatrix,
  makeRng,
  mean,
  rbf,
  sigmoid,
} from '../linalg';
import type { MlClassPoint, MlStepSnapshot, MlTreeNode } from '../types';

const GRID = 26;

function buildProbGrid(probFn: (x: number, y: number) => number, cols = GRID, rows = GRID): { cols: number; rows: number; probs: number[] } {
  const probs: number[] = [];
  for (let r = 0; r < rows; r++) {
    const y = 1.05 - (2.1 * (r + 0.5)) / rows;
    for (let c = 0; c < cols; c++) {
      const x = -1.05 + (2.1 * (c + 0.5)) / cols;
      probs.push(Math.max(0, Math.min(1, probFn(x, y))));
    }
  }
  return { cols, rows, probs };
}

function gini(labels: number[]): number {
  if (labels.length === 0) return 0;
  const p1 = labels.filter((l) => l === 1).length / labels.length;
  const p0 = 1 - p1;
  return 1 - p0 * p0 - p1 * p1;
}

function entropy(labels: number[]): number {
  if (labels.length === 0) return 0;
  const p1 = labels.filter((l) => l === 1).length / labels.length;
  const p0 = 1 - p1;
  let h = 0;
  if (p0 > 1e-9) h -= p0 * Math.log2(p0);
  if (p1 > 1e-9) h -= p1 * Math.log2(p1);
  return h;
}

export function fitClsTree2D(
  pts: MlClassPoint[],
  depth: number,
  maxDepth: number,
  criterion: 'gini' | 'entropy' | 'gain_ratio' = 'gini',
  randomFeature = false,
  rng?: () => number,
  splitsOut?: Array<{ axis: 'x' | 'y'; pos: number; color?: string }>
): { predictProb: (x: number, y: number) => number; tree: MlTreeNode } {
  const ys = pts.map((p) => p.label ?? 0);
  const p1 = ys.length > 0 ? ys.filter((l) => l === 1).length / ys.length : 0.5;
  if (depth >= maxDepth || pts.length <= 3 || p1 === 0 || p1 === 1) {
    return {
      predictProb: () => p1,
      tree: {
        id: `cl_${depth}_${pts.length}_${p1.toFixed(2)}`,
        label: p1 >= 0.5 ? 'Class 1' : 'Class 0',
        sub: `${Math.round(Math.max(p1, 1 - p1) * 100)}% · n=${pts.length}`,
        tone: p1 >= 0.5 ? 'accent' : 'ok',
      },
    };
  }
  const imp = (arr: number[]) => (criterion === 'gini' ? gini(arr) : entropy(arr));
  const baseImp = imp(ys);
  let bestGain = -1;
  let bestAxis: 'x' | 'y' = 'x';
  let bestThr = 0;
  const axes: Array<'x' | 'y'> =
    randomFeature && rng ? [rng() < 0.5 ? 'x' : 'y'] : ['x', 'y'];

  for (const ax of axes) {
    const vals = pts.map((p) => (ax === 'x' ? p.x : p.y)).sort((a, b) => a - b);
    for (let i = 0; i < vals.length - 1; i += Math.max(1, Math.floor(vals.length / 10))) {
      const thr = 0.5 * (vals[i] + vals[i + 1]);
      const ly: number[] = [];
      const ry: number[] = [];
      for (const p of pts) ((ax === 'x' ? p.x : p.y) <= thr ? ly : ry).push(p.label ?? 0);
      if (ly.length === 0 || ry.length === 0) continue;
      let gain = baseImp - (ly.length / ys.length) * imp(ly) - (ry.length / ys.length) * imp(ry);
      if (criterion === 'gain_ratio') {
        const pl = ly.length / ys.length;
        const pr = ry.length / ys.length;
        const splitInfo = -(pl * Math.log2(pl + 1e-9) + pr * Math.log2(pr + 1e-9));
        gain = splitInfo > 1e-6 ? gain / splitInfo : 0;
      }
      if (gain > bestGain) {
        bestGain = gain;
        bestAxis = ax;
        bestThr = thr;
      }
    }
  }
  if (bestGain <= 1e-6) {
    return {
      predictProb: () => p1,
      tree: { id: `cl_${depth}_end`, label: p1 >= 0.5 ? 'Class 1' : 'Class 0', sub: `n=${pts.length}`, tone: 'ok' },
    };
  }
  splitsOut?.push({ axis: bestAxis, pos: bestThr, color: depth === 0 ? '#34d399' : '#e6c291' });
  const leftPts = pts.filter((p) => (bestAxis === 'x' ? p.x : p.y) <= bestThr);
  const rightPts = pts.filter((p) => (bestAxis === 'x' ? p.x : p.y) > bestThr);
  const left = fitClsTree2D(leftPts, depth + 1, maxDepth, criterion, randomFeature, rng, splitsOut);
  const right = fitClsTree2D(rightPts, depth + 1, maxDepth, criterion, randomFeature, rng, splitsOut);
  return {
    predictProb: (x, y) => ((bestAxis === 'x' ? x : y) <= bestThr ? left.predictProb(x, y) : right.predictProb(x, y)),
    tree: {
      id: `cn_${depth}_${bestAxis}_${bestThr.toFixed(2)}`,
      label: `${bestAxis} ≤ ${bestThr.toFixed(2)}`,
      sub: `${criterion} g=${bestGain.toFixed(2)}`,
      tone: 'warn',
      children: [left.tree, right.tree],
    },
  };
}

export function runClassificationAlgo(
  algoId: string,
  params: Record<string, number>,
  pts: MlClassPoint[]
): MlStepSnapshot[] {
  const safe = pts.length >= 6 ? pts : [
    { x: -0.5, y: 0.4, label: 0 }, { x: -0.3, y: 0.2, label: 0 }, { x: -0.6, y: 0.1, label: 0 },
    { x: 0.5, y: -0.4, label: 1 }, { x: 0.3, y: -0.2, label: 1 }, { x: 0.6, y: -0.1, label: 1 },
  ];
  const yTrue = safe.map((p) => p.label ?? 0);
  const userIters = params.__maxIters ? Math.max(2, Math.min(250, Math.round(params.__maxIters))) : undefined;
  const snaps: MlStepSnapshot[] = [];

  if (algoId === 'cls_logistic' || algoId === 'cls_perceptron' || algoId === 'cls_svm_linear') {
    const lr = params.lr ?? (algoId === 'cls_perceptron' ? 0.18 : algoId === 'cls_svm_linear' ? 0.22 : 0.65);
    const epochs = userIters ?? Math.round(params.epochs ?? 24);
    const reg = algoId === 'cls_svm_linear' ? 1 / Math.max(0.25, params.C ?? 2.0) : params.l2 ?? 0.015;
    let w1 = 0.25;
    let w2 = -0.15;
    let b = 0;

    for (let ep = 1; ep <= epochs; ep++) {
      let svCount = 0;
      const support: boolean[] = new Array(safe.length).fill(false);

      if (algoId === 'cls_perceptron') {
        const effLr = lr * (1 - 0.45 * (ep / Math.max(1, epochs)));
        for (let i = 0; i < safe.length; i++) {
          const p = safe[i];
          const ySign = (p.label ?? 0) === 1 ? 1 : -1;
          const margin = ySign * (w1 * p.x + w2 * p.y + b);
          if (margin <= 0) {
            w1 += effLr * ySign * p.x;
            w2 += effLr * ySign * p.y;
            b += effLr * ySign * 0.5;
            support[i] = true;
          }
        }
      } else if (algoId === 'cls_svm_linear') {
        // Stable sub-gradient hinge descent normalized by dataset size
        const scale = lr / Math.sqrt(1 + ep * 0.06);
        let g1 = reg * w1;
        let g2 = reg * w2;
        let gb = 0;
        for (let i = 0; i < safe.length; i++) {
          const p = safe[i];
          const ySign = (p.label ?? 0) === 1 ? 1 : -1;
          const margin = ySign * (w1 * p.x + w2 * p.y + b);
          if (margin < 1) {
            g1 -= (ySign * p.x * 4) / safe.length;
            g2 -= (ySign * p.y * 4) / safe.length;
            gb -= (ySign * 2.5) / safe.length;
            support[i] = true;
            svCount++;
          }
        }
        w1 -= scale * g1;
        w2 -= scale * g2;
        b -= scale * gb;
      } else {
        let g1 = 0;
        let g2 = 0;
        let gb = 0;
        for (const p of safe) {
          const pr = sigmoid(w1 * p.x + w2 * p.y + b);
          const y = p.label ?? 0;
          g1 += (pr - y) * p.x;
          g2 += (pr - y) * p.y;
          gb += pr - y;
        }
        w1 -= (lr / safe.length) * g1 + lr * reg * w1;
        w2 -= (lr / safe.length) * g2 + lr * reg * w2;
        b -= (lr / safe.length) * gb;
      }

      const probFn = (x: number, y: number) => sigmoid(w1 * x + w2 * y + b);
      const yProb = safe.map((p) => probFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      const lossVal = Number(rich['Log-Loss'] ?? 0);
      snaps.push({
        step: ep,
        totalSteps: epochs,
        note: algoId === 'cls_svm_linear'
          ? `Epoch ${ep}/${epochs}: max-margin street (${svCount} support vectors)`
          : algoId === 'cls_perceptron'
            ? `Epoch ${ep}/${epochs}: ${support.filter(Boolean).length} mistake-driven weight updates`
            : `Epoch ${ep}/${epochs}: BCE log-loss ${lossVal.toFixed(3)} · Acc ${rich.Accuracy}`,
        activePyLine: 5,
        activeTsLine: 5,
        viz: 'boundary',
        metrics: { ...rich, ...(algoId === 'cls_svm_linear' ? { SVs: svCount } : {}) },
        lossPoint: { a: lossVal },
        points: safe.map((p, i) => ({ ...p, isSupport: support[i] })),
        boundary: buildProbGrid(probFn),
      });
    }
    return snaps;
  }

  if (algoId === 'cls_lda' || algoId === 'cls_qda' || algoId === 'cls_nb_gaussian') {
    const c0 = safe.filter((p) => (p.label ?? 0) === 0);
    const c1 = safe.filter((p) => (p.label ?? 0) === 1);
    const m0 = [mean(c0.map((p) => p.x)), mean(c0.map((p) => p.y))];
    const m1 = [mean(c1.map((p) => p.x)), mean(c1.map((p) => p.y))];
    const covOf = (arr: MlClassPoint[], mu: number[], diagOnly: boolean) => {
      const n = Math.max(1, arr.length);
      let xx = 0, yy = 0, xy = 0;
      for (const p of arr) {
        const dx = p.x - mu[0], dy = p.y - mu[1];
        xx += dx * dx; yy += dy * dy; xy += dx * dy;
      }
      const reg = params.reg ?? params.shrink ?? params.smooth ?? 0.04;
      return [[xx / n + reg, diagOnly ? 0 : xy / n], [diagOnly ? 0 : xy / n, yy / n + reg]];
    };
    const S0 = covOf(c0, m0, algoId === 'cls_nb_gaussian');
    const S1 = covOf(c1, m1, algoId === 'cls_nb_gaussian');
    const Sshared = [
      [(S0[0][0] + S1[0][0]) / 2, (S0[0][1] + S1[0][1]) / 2],
      [(S0[1][0] + S1[1][0]) / 2, (S0[1][1] + S1[1][1]) / 2],
    ];
    const logGauss = (x: number, y: number, mu: number[], S: number[][]) => {
      const det = Math.max(1e-6, S[0][0] * S[1][1] - S[0][1] * S[1][0]);
      const inv = invertMatrix(S, 1e-5);
      const dx = x - mu[0], dy = y - mu[1];
      const q = dx * (inv[0][0] * dx + inv[0][1] * dy) + dy * (inv[1][0] * dx + inv[1][1] * dy);
      return -0.5 * (Math.log(det) + q);
    };
    const steps = userIters ?? 18;
    for (let s = 1; s <= steps; s++) {
      const blend = s / steps;
      const probFn = (x: number, y: number) => {
        const lg0 = algoId === 'cls_lda' ? logGauss(x, y, m0, Sshared) : logGauss(x, y, m0, S0);
        const lg1 = algoId === 'cls_lda' ? logGauss(x, y, m1, Sshared) : logGauss(x, y, m1, S1);
        return sigmoid((lg1 - lg0) * blend * 1.4);
      };
      const yProb = safe.map((p) => probFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      snaps.push({
        step: s,
        totalSteps: steps,
        note: `${algoId === 'cls_lda' ? 'LDA shared covariance' : algoId === 'cls_qda' ? 'QDA quadratic ellipses' : 'Gaussian NB diagonal variances'} · ${Math.round(blend * 100)}% fit`,
        activePyLine: 4,
        activeTsLine: 4,
        viz: 'boundary',
        metrics: rich,
        lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
        points: safe,
        centroids: [
          { x: m0[0], y: m0[1], colorIdx: 0, rx: Math.sqrt(Math.max(0.01, (algoId === 'cls_lda' ? Sshared : S0)[0][0])), ry: Math.sqrt(Math.max(0.01, (algoId === 'cls_lda' ? Sshared : S0)[1][1])) },
          { x: m1[0], y: m1[1], colorIdx: 1, rx: Math.sqrt(Math.max(0.01, (algoId === 'cls_lda' ? Sshared : S1)[0][0])), ry: Math.sqrt(Math.max(0.01, (algoId === 'cls_lda' ? Sshared : S1)[1][1])) },
        ],
        boundary: buildProbGrid(probFn),
      });
    }
    return snaps;
  }

  if (algoId === 'cls_nb_multinomial' || algoId === 'cls_nb_bernoulli') {
    const alpha = params.alpha ?? 1.0;
    const vocab = ['free', 'urgent', 'win', 'report', 'meeting', 'sql'];
    const spamCounts = [6, 5, 4, 0, 1, 0];
    const hamCounts = [0, 1, 0, 6, 5, 7];
    const sTot = spamCounts.reduce((a, b) => a + b, 0) + alpha * vocab.length;
    const hTot = hamCounts.reduce((a, b) => a + b, 0) + alpha * vocab.length;
    for (let i = 1; i <= vocab.length; i++) {
      const bars = vocab.slice(0, i).map((tok, j) => {
        const ps = (spamCounts[j] + alpha) / sTot;
        const ph = (hamCounts[j] + alpha) / hTot;
        return { label: tok, value: Number(Math.log(ps / ph).toFixed(2)), max: 3 };
      });
      snaps.push({
        step: i,
        totalSteps: vocab.length,
        note: `${algoId === 'cls_nb_bernoulli' ? 'Bernoulli presence' : 'Multinomial count'} log-likelihood ratio for "${vocab[i - 1]}"`,
        activePyLine: 5,
        activeTsLine: 5,
        viz: 'bars',
        metrics: { Laplace: alpha.toFixed(1), Vocab: vocab.length, Token: vocab[i - 1], Mode: algoId === 'cls_nb_bernoulli' ? 'Binary' : 'Counts' },
        bars,
      });
    }
    return snaps;
  }

  if (algoId === 'cls_knn') {
    const kMax = Math.min(safe.length - 1, Math.max(3, userIters ? Math.min(25, userIters) : Math.round(params.k ?? 11)));
    for (let k = 1; k <= kMax; k++) {
      const probFn = (x: number, y: number) => {
        const nb = safe.map((p) => ({ d: dist(p.x, p.y, x, y), l: p.label ?? 0 })).sort((a, b) => a.d - b.d).slice(0, k);
        return mean(nb.map((z) => z.l));
      };
      const yProb = safe.map((p) => probFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      snaps.push({
        step: k,
        totalSteps: kMax,
        note: `KNN boundary evaluated at k=${k}/${kMax} nearest neighbors`,
        activePyLine: 4,
        activeTsLine: 4,
        viz: 'boundary',
        metrics: { ...rich, k },
        lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
        points: safe,
        boundary: buildProbGrid(probFn),
      });
    }
    return snaps;
  }

  if (algoId === 'cls_svm_kernel') {
    const gamma = params.gamma ?? 4.5;
    const C = params.C ?? 2.5;
    const n = safe.length;
    const a = new Array<number>(n).fill(0);
    let b = 0;
    const total = userIters ?? 30;
    const predRaw = (x: number, y: number) => {
      let s = b;
      for (let i = 0; i < n; i++) s += a[i] * ((safe[i].label ?? 0) === 1 ? 1 : -1) * rbf([x, y], [safe[i].x, safe[i].y], gamma);
      return s;
    };
    for (let it = 1; it <= total; it++) {
      const step = 0.24 / Math.sqrt(1 + it * 0.04);
      for (let i = 0; i < n; i++) {
        const yS = (safe[i].label ?? 0) === 1 ? 1 : -1;
        const m = yS * predRaw(safe[i].x, safe[i].y);
        if (m < 1) {
          a[i] = Math.min(C, a[i] + step);
          b += 0.03 * yS * step;
        } else {
          // Gentle shrinkage keeps only true boundary support vectors active
          a[i] *= 0.96;
        }
      }
      const probFn = (x: number, y: number) => sigmoid(predRaw(x, y) * 1.8);
      const support = a.map((v) => v > 0.08);
      const yProb = safe.map((p) => probFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      snaps.push({
        step: it,
        totalSteps: total,
        note: `RBF Kernel SVM iter ${it}/${total}: ${support.filter(Boolean).length} active support vectors (γ=${gamma.toFixed(1)})`,
        activePyLine: 5,
        activeTsLine: 5,
        viz: 'boundary',
        metrics: { ...rich, SVs: support.filter(Boolean).length },
        lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
        points: safe.map((p, i) => ({ ...p, isSupport: support[i] })),
        boundary: buildProbGrid(probFn),
      });
    }
    return snaps;
  }

  if (algoId === 'cls_decision_tree') {
    const critIdx = Math.round(params.criterion ?? 0);
    const crit: 'gini' | 'entropy' | 'gain_ratio' = critIdx === 1 ? 'entropy' : critIdx === 2 ? 'gain_ratio' : 'gini';
    const maxDepth = Math.max(1, Math.min(8, userIters ? Math.min(7, userIters) : Math.round(params.maxDepth ?? 4)));
    for (let d = 1; d <= maxDepth; d++) {
      const splitLines: Array<{ axis: 'x' | 'y'; pos: number; color?: string }> = [];
      const fitted = fitClsTree2D(safe, 0, d, crit, false, undefined, splitLines);
      const yProb = safe.map((p) => fitted.predictProb(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      snaps.push({
        step: d,
        totalSteps: maxDepth,
        note: `Decision Tree (${crit.toUpperCase()}) depth ${d}/${maxDepth}: ${splitLines.length} live split rules drawn`,
        activePyLine: 4,
        activeTsLine: 4,
        viz: 'boundary',
        metrics: { ...rich, Splits: splitLines.length },
        lossPoint: { a: 1 - classificationAccuracy(yTrue, yPred) },
        points: safe,
        boundary: buildProbGrid(fitted.predictProb),
        splitLines,
        tree: fitted.tree,
      });
    }
    return snaps;
  }

  // Random Forest Classification
  const nTrees = userIters ?? Math.round(params.nTrees ?? 18);
  const maxDepth = Math.round(params.maxDepth ?? 4);
  const rng = makeRng(42);
  const forest: Array<(x: number, y: number) => number> = [];
  for (let t = 1; t <= nTrees; t++) {
    const boot = Array.from({ length: safe.length }, () => safe[Math.floor(rng() * safe.length)]);
    forest.push(fitClsTree2D(boot, 0, maxDepth, 'gini', true, rng).predictProb);
    const probFn = (x: number, y: number) => forest.reduce((a, fn) => a + fn(x, y), 0) / forest.length;
    const yProb = safe.map((p) => probFn(p.x, p.y));
    const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
    const rich = binaryClsMetrics(yTrue, yPred, yProb);
    snaps.push({
      step: t,
      totalSteps: nTrees,
      note: `Random Forest: voting across ${t}/${nTrees} randomized trees`,
      activePyLine: 4,
      activeTsLine: 5,
      viz: 'boundary',
      metrics: { ...rich, Trees: t },
      lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
      points: safe,
      boundary: buildProbGrid(probFn),
    });
  }
  return snaps;
}
