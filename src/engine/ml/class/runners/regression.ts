/**
 * src/engine/ml/class/runners/regression.ts — ALL 12 Real Regression Runners
 *
 * Simple Linear, Multiple Linear, Polynomial, Ridge (L2), Lasso (L1), Elastic Net,
 * Decision Tree Reg, Random Forest Reg, Gradient Boosting Reg, SVR, KNN Regressor, Gaussian Process.
 */

import {
  clamp,
  dist,
  fitRidge,
  invertMatrix,
  makeRng,
  mean,
  rbf,
  regressionMetrics,
} from '../linalg';
import type { MlClassPoint, MlStepSnapshot, MlTreeNode } from '../types';

function polyFeatures(x: number, deg: number): number[] {
  const row = [1];
  let cur = 1;
  for (let d = 1; d <= deg; d++) {
    cur *= x;
    row.push(cur);
  }
  return row;
}

function predictPoly(x: number, w: number[]): number {
  let s = 0;
  let p = 1;
  for (let d = 0; d < w.length; d++) {
    s += w[d] * p;
    p *= x;
  }
  return clamp(s, -2.5, 2.5);
}

function makeCurve(fn: (x: number) => number, bandFn?: (x: number) => number, steps = 45) {
  const out: Array<{ x: number; y: number; lo?: number; hi?: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const x = -1 + (2 * i) / steps;
    const y = clamp(fn(x), -1.6, 1.6);
    if (bandFn) {
      const b = bandFn(x);
      out.push({ x, y, lo: clamp(y - b, -1.8, 1.8), hi: clamp(y + b, -1.8, 1.8) });
    } else {
      out.push({ x, y });
    }
  }
  return out;
}

function fullRegMetrics(m: { mse: number; rmse: number; mae: number; r2: number; maxErr: number; bias: number }, count: number, extra?: Record<string, string | number>) {
  return {
    'R²': m.r2.toFixed(3),
    MSE: m.mse.toFixed(3),
    RMSE: m.rmse.toFixed(3),
    MAE: m.mae.toFixed(3),
    'Max Err': m.maxErr.toFixed(3),
    Bias: m.bias >= 0 ? `+${m.bias.toFixed(3)}` : m.bias.toFixed(3),
    Samples: count,
    ...extra,
  };
}

function decoratePts(pts: MlClassPoint[], predFn: (p: MlClassPoint) => number, support?: boolean[]): MlClassPoint[] {
  return pts.map((p, i) => {
    const predY = predFn(p);
    return { ...p, predY, residual: p.y - predY, isSupport: support?.[i] };
  });
}

function fitStump1D(xs: number[], ys: number[], depth: number, maxDepth: number, minLeaf: number): { predict: (x: number) => number; tree: MlTreeNode } {
  const m = mean(ys);
  if (depth >= maxDepth || xs.length <= Math.max(2, minLeaf * 2)) {
    return {
      predict: () => m,
      tree: { id: `l_${depth}_${m.toFixed(2)}`, label: `ŷ = ${m.toFixed(2)}`, sub: `n=${ys.length}`, tone: 'ok' },
    };
  }
  let bestThr = 0;
  let bestSse = Infinity;
  let found = false;
  const sorted = [...xs].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i + 1] - sorted[i] < 1e-6) continue;
    const thr = 0.5 * (sorted[i] + sorted[i + 1]);
    const ly: number[] = [];
    const ry: number[] = [];
    for (let j = 0; j < xs.length; j++) (xs[j] <= thr ? ly : ry).push(ys[j]);
    if (ly.length < minLeaf || ry.length < minLeaf) continue;
    const lm = mean(ly);
    const rm = mean(ry);
    let sse = 0;
    for (const v of ly) sse += (v - lm) * (v - lm);
    for (const v of ry) sse += (v - rm) * (v - rm);
    if (sse < bestSse) {
      bestSse = sse;
      bestThr = thr;
      found = true;
    }
  }
  if (!found) {
    return {
      predict: () => m,
      tree: { id: `l_${depth}_${m.toFixed(2)}`, label: `ŷ = ${m.toFixed(2)}`, sub: `n=${ys.length}`, tone: 'ok' },
    };
  }
  const lx: number[] = [];
  const ly: number[] = [];
  const rx: number[] = [];
  const ry: number[] = [];
  for (let j = 0; j < xs.length; j++) {
    if (xs[j] <= bestThr) { lx.push(xs[j]); ly.push(ys[j]); }
    else { rx.push(xs[j]); ry.push(ys[j]); }
  }
  const left = fitStump1D(lx, ly, depth + 1, maxDepth, minLeaf);
  const right = fitStump1D(rx, ry, depth + 1, maxDepth, minLeaf);
  return {
    predict: (x: number) => (x <= bestThr ? left.predict(x) : right.predict(x)),
    tree: {
      id: `n_${depth}_${bestThr.toFixed(2)}`,
      label: `x ≤ ${bestThr.toFixed(2)}`,
      sub: `n=${ys.length}`,
      tone: 'accent',
      children: [left.tree, right.tree],
    },
  };
}

/** Real coordinate descent for Lasso (L1) & Elastic Net (L1 + L2) on standardized polynomial basis. */
function runCoordDescent(
  pts: MlClassPoint[],
  deg: number,
  alpha: number,
  l1Ratio: number,
  maxIter: number,
  totalName: string
): MlStepSnapshot[] {
  const X = pts.map((p) => polyFeatures(p.x, deg));
  const y = pts.map((p) => p.y);
  const n = X.length;
  const p = deg + 1;
  const w = new Array<number>(p).fill(0);
  const snaps: MlStepSnapshot[] = [];
  const l1 = alpha * l1Ratio;
  const l2 = alpha * (1 - l1Ratio);
  const soft = (z: number, g: number) => (z > g ? z - g : z < -g ? z + g : 0);

  for (let iter = 1; iter <= maxIter; iter++) {
    for (let j = 0; j < p; j++) {
      let num = 0;
      let den = 0;
      for (let i = 0; i < n; i++) {
        let pred = 0;
        for (let k = 0; k < p; k++) if (k !== j) pred += X[i][k] * w[k];
        num += X[i][j] * (y[i] - pred);
        den += X[i][j] * X[i][j];
      }
      if (j === 0) {
        w[j] = den > 1e-8 ? num / den : 0;
      } else {
        w[j] = soft(num, l1 * n * 0.15) / (den + l2 * n * 0.15 + 1e-8);
      }
    }
    const yPred = pts.map((pt) => predictPoly(pt.x, w));
    const m = regressionMetrics(y, yPred);
    const nonZero = w.slice(1).filter((v) => Math.abs(v) > 1e-3).length;
    snaps.push({
      step: iter,
      totalSteps: maxIter,
      note: `${totalName} coord-descent ${iter}/${maxIter}: ${nonZero}/${deg} active terms`,
      activePyLine: 5,
      activeTsLine: 6,
      viz: 'regression',
      metrics: fullRegMetrics(m, n, { Active: `${nonZero}/${deg}` }),
      lossPoint: { a: m.mse },
      points: decoratePts(pts, (pt) => predictPoly(pt.x, w)),
      curve: makeCurve((x) => predictPoly(x, w)),
      bars: w.slice(1).map((v, i) => ({ label: `x^${i + 1}`, value: Number(v.toFixed(3)), max: 1.5 })),
      xDomain: [-1.05, 1.05],
      yDomain: [-1.15, 1.15],
    });
  }
  return snaps;
}

export function runRegressionAlgo(
  algoId: string,
  params: Record<string, number>,
  pts: MlClassPoint[]
): MlStepSnapshot[] {
  const safePts = pts.length >= 4 ? pts : [{ x: -0.6, y: -0.4 }, { x: -0.2, y: -0.1 }, { x: 0.2, y: 0.25 }, { x: 0.6, y: 0.55 }];
  const yTrue = safePts.map((p) => p.y);
  const userIters = params.__maxIters ? Math.max(2, Math.min(200, Math.round(params.__maxIters))) : undefined;
  const snaps: MlStepSnapshot[] = [];

  if (algoId === 'reg_simple_linear' || algoId === 'reg_multiple_linear') {
    const lr = params.lr ?? 0.2;
    const epochs = userIters ?? Math.round(params.epochs ?? 24);
    let b = 0;
    let w1 = 0;
    let w2 = 0;
    for (let ep = 1; ep <= epochs; ep++) {
      let gb = 0;
      let g1 = 0;
      let g2 = 0;
      const n = safePts.length;
      for (const p of safePts) {
        const z = algoId === 'reg_multiple_linear' ? b + w1 * p.x + w2 * (p.x * p.x - 0.3) : b + w1 * p.x;
        const err = z - p.y;
        gb += (2 / n) * err;
        g1 += (2 / n) * err * p.x;
        if (algoId === 'reg_multiple_linear') g2 += (2 / n) * err * (p.x * p.x - 0.3);
      }
      b -= lr * gb;
      w1 -= lr * g1;
      w2 -= lr * g2;
      const predFn = (x: number) =>
        algoId === 'reg_multiple_linear' ? b + w1 * x + w2 * (x * x - 0.3) : b + w1 * x;
      const yPred = safePts.map((p) => predFn(p.x));
      const m = regressionMetrics(yTrue, yPred);
      snaps.push({
        step: ep,
        totalSteps: epochs,
        note: `Epoch ${ep}/${epochs}: slope w₁=${w1.toFixed(2)}, intercept b=${b.toFixed(2)}`,
        activePyLine: ep % 2 === 1 ? 5 : 6,
        activeTsLine: 5,
        viz: 'regression',
        metrics: fullRegMetrics(m, n, { Slope: w1.toFixed(2) }),
        lossPoint: { a: m.mse },
        points: decoratePts(safePts, (p) => predFn(p.x)),
        curve: makeCurve(predFn),
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  if (algoId === 'reg_polynomial' || algoId === 'reg_ridge') {
    const maxDeg = Math.round(params.degree ?? (algoId === 'reg_ridge' ? 7 : 4));
    const alpha = algoId === 'reg_ridge' ? params.alpha ?? 0.3 : params.alpha ?? 0.0;
    const total = algoId === 'reg_ridge' ? 10 : Math.max(1, maxDeg);
    for (let s = 1; s <= total; s++) {
      const deg = algoId === 'reg_ridge' ? maxDeg : s;
      const lam = algoId === 'reg_ridge' ? alpha * (s / total) * 2.5 : alpha;
      const X = safePts.map((p) => polyFeatures(p.x, deg));
      const w = fitRidge(X, yTrue, lam, true);
      const yPred = safePts.map((p) => predictPoly(p.x, w));
      const m = regressionMetrics(yTrue, yPred);
      const wNorm = Math.sqrt(w.slice(1).reduce((a, v) => a + v * v, 0));
      snaps.push({
        step: s,
        totalSteps: total,
        note:
          algoId === 'reg_ridge'
            ? `Ridge λ=${lam.toFixed(2)} shrinks ‖w‖₂ → ${wNorm.toFixed(2)}`
            : `Fitting degree ${deg} polynomial (‖w‖₂=${wNorm.toFixed(2)})`,
        activePyLine: 4,
        activeTsLine: 4,
        viz: 'regression',
        metrics: fullRegMetrics(m, safePts.length, { '‖w‖₂': wNorm.toFixed(2) }),
        lossPoint: { a: m.mse, b: wNorm * 0.05 },
        points: decoratePts(safePts, (p) => predictPoly(p.x, w)),
        curve: makeCurve((x) => predictPoly(x, w)),
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  if (algoId === 'reg_lasso') {
    return runCoordDescent(safePts, Math.round(params.degree ?? 6), params.alpha ?? 0.35, 1.0, userIters ?? Math.round(params.maxIter ?? 24), 'Lasso');
  }

  if (algoId === 'reg_elastic_net') {
    return runCoordDescent(safePts, Math.round(params.degree ?? 6), params.alpha ?? 0.35, params.l1Ratio ?? 0.5, userIters ?? Math.round(params.maxIter ?? 24), 'Elastic Net');
  }

  if (algoId === 'reg_decision_tree') {
    const maxDepth = Math.round(params.maxDepth ?? 3);
    const minLeaf = Math.round(params.minSamplesLeaf ?? 2);
    const xs = safePts.map((p) => p.x);
    for (let d = 1; d <= maxDepth; d++) {
      const fitted = fitStump1D(xs, yTrue, 0, d, minLeaf);
      const yPred = safePts.map((p) => fitted.predict(p.x));
      const m = regressionMetrics(yTrue, yPred);
      snaps.push({
        step: d,
        totalSteps: maxDepth,
        note: `Grew regression tree to depth ${d}/${maxDepth}`,
        activePyLine: 4,
        activeTsLine: 5,
        viz: 'regression',
        metrics: fullRegMetrics(m, safePts.length, { Depth: d }),
        lossPoint: { a: m.mse },
        points: decoratePts(safePts, (p) => fitted.predict(p.x)),
        curve: makeCurve(fitted.predict),
        tree: fitted.tree,
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  if (algoId === 'reg_random_forest') {
    const nTrees = userIters ?? Math.round(params.nTrees ?? 18);
    const maxDepth = Math.round(params.maxDepth ?? 3);
    const rng = makeRng(19);
    const trees: Array<(x: number) => number> = [];
    for (let t = 1; t <= nTrees; t++) {
      const bx: number[] = [];
      const by: number[] = [];
      for (let i = 0; i < safePts.length; i++) {
        const idx = Math.floor(rng() * safePts.length);
        bx.push(safePts[idx].x);
        by.push(safePts[idx].y);
      }
      trees.push(fitStump1D(bx, by, 0, maxDepth, 2).predict);
      const ensFn = (x: number) => trees.reduce((a, fn) => a + fn(x), 0) / trees.length;
      const yPred = safePts.map((p) => ensFn(p.x));
      const m = regressionMetrics(yTrue, yPred);
      snaps.push({
        step: t,
        totalSteps: nTrees,
        note: `Averaged ${t}/${nTrees} bootstrapped regression trees`,
        activePyLine: 4,
        activeTsLine: 5,
        viz: 'regression',
        metrics: fullRegMetrics(m, safePts.length, { Trees: t }),
        lossPoint: { a: m.mse },
        points: decoratePts(safePts, (p) => ensFn(p.x)),
        curve: makeCurve(ensFn),
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  if (algoId === 'reg_gradient_boosting') {
    const nTrees = userIters ?? Math.round(params.nTrees ?? 20);
    const lr = params.lr ?? 0.25;
    const maxDepth = Math.round(params.maxDepth ?? 2);
    const base = mean(yTrue);
    const curPred = new Array<number>(safePts.length).fill(base);
    const xs = safePts.map((p) => p.x);
    const learners: Array<(x: number) => number> = [];
    for (let t = 1; t <= nTrees; t++) {
      const resid = yTrue.map((y, i) => y - curPred[i]);
      const st = fitStump1D(xs, resid, 0, maxDepth, 2).predict;
      learners.push(st);
      for (let i = 0; i < curPred.length; i++) curPred[i] += lr * st(xs[i]);
      const ensFn = (x: number) => base + learners.reduce((a, fn) => a + lr * fn(x), 0);
      const m = regressionMetrics(yTrue, curPred);
      snaps.push({
        step: t,
        totalSteps: nTrees,
        note: `Boosting round ${t}/${nTrees}: fitting residual tree (lr=${lr.toFixed(2)})`,
        activePyLine: 5,
        activeTsLine: 6,
        viz: 'regression',
        metrics: fullRegMetrics(m, safePts.length, { Round: t }),
        lossPoint: { a: m.mse },
        points: decoratePts(safePts, (p) => ensFn(p.x)),
        curve: makeCurve(ensFn),
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  if (algoId === 'reg_svr') {
    const C = params.C ?? 3.0;
    const eps = params.epsilon ?? 0.14;
    const gamma = params.gamma ?? 4.0;
    const n = safePts.length;
    const dual = new Array<number>(n).fill(0);
    let bias = 0;
    const total = userIters ?? 24;
    const lr = 0.08;
    const predFn = (x: number) => {
      let s = bias;
      for (let i = 0; i < n; i++) s += dual[i] * rbf([x], [safePts[i].x], gamma);
      return s;
    };
    for (let it = 1; it <= total; it++) {
      for (let i = 0; i < n; i++) {
        const err = safePts[i].y - predFn(safePts[i].x);
        if (Math.abs(err) > eps) {
          const step = lr * Math.sign(err);
          dual[i] = clamp(dual[i] + step, -C, C);
          bias += step * 0.12;
        }
      }
      const support = dual.map((a) => Math.abs(a) > 0.02);
      const yPred = safePts.map((p) => predFn(p.x));
      const m = regressionMetrics(yTrue, yPred);
      snaps.push({
        step: it,
        totalSteps: total,
        note: `SVR ε-tube (±${eps.toFixed(2)}): ${support.filter(Boolean).length} support vectors`,
        activePyLine: 5,
        activeTsLine: 5,
        viz: 'regression',
        metrics: fullRegMetrics(m, n, { SVs: support.filter(Boolean).length }),
        lossPoint: { a: m.mse },
        points: decoratePts(safePts, (p) => predFn(p.x), support),
        curve: makeCurve(predFn, () => eps),
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  if (algoId === 'reg_knn') {
    const kMax = Math.min(safePts.length, Math.max(1, Math.round(params.k ?? 5)));
    for (let k = 1; k <= kMax; k++) {
      const predFn = (x: number) => {
        const nb = safePts
          .map((p) => ({ d: Math.abs(p.x - x), y: p.y }))
          .sort((a, b) => a.d - b.d)
          .slice(0, k);
        return mean(nb.map((z) => z.y));
      };
      const yPred = safePts.map((p) => predFn(p.x));
      const m = regressionMetrics(yTrue, yPred);
      snaps.push({
        step: k,
        totalSteps: kMax,
        note: `KNN Regressor with k=${k} nearest neighbors`,
        activePyLine: 4,
        activeTsLine: 4,
        viz: 'regression',
        metrics: fullRegMetrics(m, safePts.length, { k }),
        lossPoint: { a: m.mse },
        points: decoratePts(safePts, (p) => predFn(p.x)),
        curve: makeCurve(predFn, undefined, 60),
        xDomain: [-1.05, 1.05],
        yDomain: [-1.15, 1.15],
      });
    }
    return snaps;
  }

  // Gaussian Process Regression — exact RBF posterior mean + ±2σ uncertainty band!
  const ellBase = params.lengthScale ?? 0.35;
  const noise = params.noise ?? 0.08;
  const n = safePts.length;
  const revealCount = Math.min(10, n);
  for (let s = 1; s <= revealCount; s++) {
    const count = Math.max(2, Math.round((s / revealCount) * n));
    const sub = safePts.slice(0, count);
    const ell = ellBase;
    const K = Array.from({ length: count }, (_, i) =>
      Array.from({ length: count }, (__, j) => {
        const diff = sub[i].x - sub[j].x;
        return Math.exp(-(diff * diff) / (2 * ell * ell)) + (i === j ? noise * noise : 0);
      })
    );
    const Kinv = invertMatrix(K, 1e-5);
    const sy = sub.map((p) => p.y);
    const alphaVec = Kinv.map((row) => row.reduce((a, v, j) => a + v * sy[j], 0));
    const meanFn = (x: number) =>
      sub.reduce((a, p, i) => a + alphaVec[i] * Math.exp(-((x - p.x) ** 2) / (2 * ell * ell)), 0);
    const stdFn = (x: number) => {
      const kStar = sub.map((p) => Math.exp(-((x - p.x) ** 2) / (2 * ell * ell)));
      const quad = kStar.reduce((a, ki, i) => a + ki * Kinv[i].reduce((b, kij, j) => b + kij * kStar[j], 0), 0);
      return 2 * Math.sqrt(Math.max(0.002, 1 - quad));
    };
    const yPred = sub.map((p) => meanFn(p.x));
    const m = regressionMetrics(sy, yPred);
    const avgStd = mean(makeCurve(meanFn, stdFn).map((c) => ((c.hi ?? c.y) - (c.lo ?? c.y)) / 4));
    snaps.push({
      step: s,
      totalSteps: revealCount,
      note: `GP posterior conditioned on ${count}/${n} observations (±2σ ribbon)`,
      activePyLine: 5,
      activeTsLine: 5,
      viz: 'regression',
      metrics: fullRegMetrics(m, count, { 'Avg σ': avgStd.toFixed(2) }),
      lossPoint: { a: avgStd },
      points: decoratePts(sub, (p) => meanFn(p.x)),
      curve: makeCurve(meanFn, stdFn),
      xDomain: [-1.05, 1.05],
      yDomain: [-1.25, 1.25],
    });
  }
  return snaps;
}
