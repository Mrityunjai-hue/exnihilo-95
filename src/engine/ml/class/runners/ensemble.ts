/**
 * src/engine/ml/class/runners/ensemble.ts — ALL 11 Fixed & Rich Ensemble Runners
 *
 * Fixes the `params.nRounds` vs `params.nTrees` bug on GBM/XGBoost/LightGBM/CatBoost,
 * honors universal `params.__maxIters`, emits live 8-metric binary classification stats,
 * and smoothly interpolates Voting/Stacking/Blending stages!
 */

import { binaryClsMetrics, dist, makeRng, mean, sigmoid } from '../linalg';
import type { MlClassPoint, MlStepSnapshot, MlTreeNode } from '../types';
import { fitClsTree2D } from './classification';

const GRID = 24;

function gridProb(fn: (x: number, y: number) => number) {
  const probs: number[] = [];
  for (let r = 0; r < GRID; r++) {
    const y = 1.05 - (2.1 * (r + 0.5)) / GRID;
    for (let c = 0; c < GRID; c++) {
      const x = -1.05 + (2.1 * (c + 0.5)) / GRID;
      probs.push(Math.max(0, Math.min(1, fn(x, y))));
    }
  }
  return { cols: GRID, rows: GRID, probs };
}

function fitWeightedStump(pts: MlClassPoint[], weights: number[]): {
  predict: (x: number, y: number) => number;
  err: number;
  axis: 'x' | 'y';
  thr: number;
} {
  let bestErr = Infinity;
  let bestAxis: 'x' | 'y' = 'x';
  let bestThr = 0;
  let bestPol = 1;
  for (const ax of ['x', 'y'] as const) {
    for (let s = -0.85; s <= 0.85; s += 0.12) {
      for (const pol of [1, -1]) {
        let e = 0;
        for (let i = 0; i < pts.length; i++) {
          const val = ax === 'x' ? pts[i].x : pts[i].y;
          const pred = (val <= s ? 1 : -1) * pol;
          const yS = (pts[i].label ?? 0) === 1 ? 1 : -1;
          if (pred !== yS) e += weights[i];
        }
        if (e < bestErr) {
          bestErr = e;
          bestAxis = ax;
          bestThr = s;
          bestPol = pol;
        }
      }
    }
  }
  return {
    predict: (x, y) => ((bestAxis === 'x' ? x : y) <= bestThr ? 1 : -1) * bestPol,
    err: Math.max(1e-4, Math.min(0.499, bestErr)),
    axis: bestAxis,
    thr: bestThr,
  };
}

export function runEnsembleAlgo(
  algoId: string,
  params: Record<string, number>,
  pts: MlClassPoint[]
): MlStepSnapshot[] {
  const safe = pts.length >= 8 ? pts : [
    { x: -0.5, y: 0.4, label: 0 }, { x: -0.3, y: 0.1, label: 0 }, { x: -0.6, y: 0.2, label: 0 }, { x: -0.1, y: 0.5, label: 0 },
    { x: 0.5, y: -0.4, label: 1 }, { x: 0.3, y: -0.1, label: 1 }, { x: 0.6, y: -0.2, label: 1 }, { x: 0.1, y: -0.5, label: 1 },
  ];
  const yTrue = safe.map((p) => p.label ?? 0);
  const userIters = params.__maxIters ? Math.max(2, Math.min(120, Math.round(params.__maxIters))) : undefined;
  const snaps: MlStepSnapshot[] = [];

  if (algoId === 'ens_bagging' || algoId === 'ens_random_forest' || algoId === 'ens_extra_trees') {
    const nTrees = userIters ?? Math.round(params.nTrees ?? 18);
    const maxDepth = Math.round(params.maxDepth ?? 4);
    const rng = makeRng(algoId === 'ens_extra_trees' ? 99 : 31);
    const trees: Array<(x: number, y: number) => number> = [];

    for (let t = 1; t <= nTrees; t++) {
      const boot = Array.from({ length: safe.length }, () => safe[Math.floor(rng() * safe.length)]);
      let fn: (x: number, y: number) => number;
      if (algoId === 'ens_extra_trees') {
        const ax = rng() < 0.5 ? 'x' : 'y';
        const thr = (rng() - 0.5) * 1.4;
        const leftP = mean(boot.filter((p) => (ax === 'x' ? p.x : p.y) <= thr).map((p) => p.label ?? 0));
        const rightP = mean(boot.filter((p) => (ax === 'x' ? p.x : p.y) > thr).map((p) => p.label ?? 0));
        fn = (x, y) => ((ax === 'x' ? x : y) <= thr ? leftP : rightP);
      } else {
        fn = fitClsTree2D(boot, 0, maxDepth, 'gini', algoId === 'ens_random_forest', rng).predictProb;
      }
      trees.push(fn);
      const ensFn = (x: number, y: number) => trees.reduce((a, f) => a + f(x, y), 0) / trees.length;
      const yProb = safe.map((p) => ensFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      snaps.push({
        step: t,
        totalSteps: nTrees,
        note: `${algoId === 'ens_extra_trees' ? 'Extra Trees (random splits)' : algoId === 'ens_random_forest' ? 'Random Forest (subspace splits)' : 'Bagged Trees'} — ${t}/${nTrees} learners`,
        activePyLine: 4,
        activeTsLine: 5,
        viz: 'boundary',
        metrics: { ...rich, Learners: t },
        lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
        points: safe,
        boundary: gridProb(ensFn),
      });
    }
    return snaps;
  }

  if (algoId === 'ens_adaboost') {
    const rounds = userIters ?? Math.round(params.nRounds ?? 18);
    const lr = params.lr ?? 0.9;
    let w = new Array<number>(safe.length).fill(1 / safe.length);
    const stumps: Array<{ fn: (x: number, y: number) => number; alpha: number }> = [];

    for (let r = 1; r <= rounds; r++) {
      const st = fitWeightedStump(safe, w);
      const alpha = lr * 0.5 * Math.log((1 - st.err) / st.err);
      stumps.push({ fn: st.predict, alpha });
      w = w.map((wi, i) => {
        const yS = (safe[i].label ?? 0) === 1 ? 1 : -1;
        return wi * Math.exp(-alpha * yS * st.predict(safe[i].x, safe[i].y));
      });
      const sumW = w.reduce((a, b) => a + b, 0) || 1;
      w = w.map((v) => v / sumW);

      const probFn = (x: number, y: number) => sigmoid(stumps.reduce((a, s) => a + s.alpha * s.fn(x, y), 0));
      const yProb = safe.map((p) => probFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      const maxW = Math.max(...w);
      snaps.push({
        step: r,
        totalSteps: rounds,
        note: `AdaBoost round ${r}/${rounds}: α=${alpha.toFixed(2)} (missed dots grow bigger!)`,
        activePyLine: 5,
        activeTsLine: 5,
        viz: 'boundary',
        metrics: { ...rich, 'α': alpha.toFixed(2) },
        lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
        points: safe.map((p, i) => ({ ...p, weight: 0.75 + (w[i] / maxW) * 2.1 })),
        boundary: gridProb(probFn),
      });
    }
    return snaps;
  }

  // Boosting family: GBM, XGBoost, LightGBM, CatBoost — honors nRounds AND __maxIters!
  if (algoId === 'ens_gbm' || algoId === 'ens_xgboost' || algoId === 'ens_lightgbm' || algoId === 'ens_catboost') {
    const rounds = userIters ?? Math.round(params.nRounds ?? params.nTrees ?? 18);
    const lr = params.lr ?? 0.35;
    const lambda = params.lambda ?? 1.2;
    const gamma = params.gamma ?? 0.05;
    const logits = new Array<number>(safe.length).fill(0);
    const weakFns: Array<(x: number, y: number) => number> = [];

    for (let r = 1; r <= rounds; r++) {
      const probs = logits.map((z) => sigmoid(z));
      const g = probs.map((p, i) => p - yTrue[i]);
      const h = probs.map((p) => Math.max(0.05, p * (1 - p)));

      let bestGain = -Infinity;
      let bestAx: 'x' | 'y' = 'x';
      let bestThr = 0;
      let bestLw = 0;
      let bestRw = 0;
      const gTot = g.reduce((a, b) => a + b, 0);
      const hTot = h.reduce((a, b) => a + b, 0);
      const baseScore = (gTot * gTot) / (hTot + lambda);

      for (const ax of ['x', 'y'] as const) {
        for (let t = -0.85; t <= 0.85; t += 0.1) {
          let gL = 0, hL = 0;
          for (let i = 0; i < safe.length; i++) {
            if ((ax === 'x' ? safe[i].x : safe[i].y) <= t) { gL += g[i]; hL += h[i]; }
          }
          const gR = gTot - gL;
          const hR = hTot - hL;
          const gain = (gL * gL) / (hL + lambda) + (gR * gR) / (hR + lambda) - baseScore - gamma;
          if (gain > bestGain) {
            bestGain = gain; bestAx = ax; bestThr = t;
            bestLw = -gL / (hL + lambda); bestRw = -gR / (hR + lambda);
          }
        }
      }
      const fn = (x: number, y: number) => ((bestAx === 'x' ? x : y) <= bestThr ? bestLw : bestRw);
      weakFns.push(fn);
      for (let i = 0; i < logits.length; i++) logits[i] += lr * fn(safe[i].x, safe[i].y);
      const probFn = (x: number, y: number) => sigmoid(weakFns.reduce((a, f) => a + lr * f(x, y), 0));
      const yProb = safe.map((p) => probFn(p.x, p.y));
      const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
      const rich = binaryClsMetrics(yTrue, yPred, yProb);
      const treeViz: MlTreeNode = {
        id: `b_${r}`,
        label: `${bestAx} ≤ ${bestThr.toFixed(2)}`,
        sub: algoId === 'ens_catboost' ? 'oblivious level' : algoId === 'ens_lightgbm' ? 'leaf-wise gain' : `gain=${bestGain.toFixed(2)}`,
        tone: 'accent',
        children: [
          { id: `bl_${r}`, label: `w=${bestLw.toFixed(2)}`, tone: 'ok' },
          { id: `br_${r}`, label: `w=${bestRw.toFixed(2)}`, tone: 'warn' },
        ],
      };
      snaps.push({
        step: r,
        totalSteps: rounds,
        note: `${algoId.replace('ens_', '').toUpperCase()} round ${r}/${rounds}: gain=${bestGain.toFixed(2)}, Acc=${rich.Accuracy}`,
        activePyLine: 5,
        activeTsLine: 5,
        viz: 'boundary',
        metrics: { ...rich, Gain: bestGain.toFixed(2) },
        lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
        points: safe,
        boundary: gridProb(probFn),
        splitLines: [{ axis: bestAx, pos: bestThr, color: '#34d399' }],
        tree: treeViz,
      });
    }
    return snaps;
  }

  // Combining ensembles: smooth 12-stage blend progression from Base 1 -> Base 2 -> Base 3 -> Combined
  const logisticFn = (x: number, y: number) => sigmoid(x * 2.4 - y * 1.5);
  const treeFn = fitClsTree2D(safe, 0, 3, 'gini').predictProb;
  const knnFn = (x: number, y: number) =>
    mean(safe.map((p) => ({ d: dist(p.x, p.y, x, y), l: p.label ?? 0 })).sort((a, b) => a.d - b.d).slice(0, 5).map((z) => z.l));

  const wKnn = params.wKnn ?? 0.4;
  const rem = Math.max(0.1, 1 - wKnn);
  const totalSteps = userIters ? Math.min(30, Math.max(4, userIters)) : 12;
  for (let i = 1; i <= totalSteps; i++) {
    const t = i / totalSteps;
    let label = '';
    let fn: (x: number, y: number) => number;
    if (t <= 0.25) {
      label = 'Base 1 · Logistic Regression';
      fn = logisticFn;
    } else if (t <= 0.5) {
      label = 'Base 2 · Decision Tree';
      fn = treeFn;
    } else if (t <= 0.75) {
      label = 'Base 3 · KNN (k=5)';
      fn = knnFn;
    } else {
      label = algoId === 'ens_stacking' ? 'Stage-2 Meta-Learner Combined' : algoId === 'ens_blending' ? `Holdout Blend (${(rem * 0.4).toFixed(2)}/${(rem * 0.6).toFixed(2)}/${wKnn.toFixed(2)})` : 'Final Soft/Hard Vote';
      fn = (x: number, y: number) => {
        if (algoId === 'ens_voting' && Math.round(params.hardVote ?? 0) === 1) {
          const votes = (logisticFn(x, y) >= 0.5 ? 1 : 0) + (treeFn(x, y) >= 0.5 ? 1 : 0) + (knnFn(x, y) >= 0.5 ? 1 : 0);
          return votes >= 2 ? 0.9 : 0.1;
        }
        if (algoId === 'ens_blending') return rem * 0.4 * logisticFn(x, y) + rem * 0.6 * treeFn(x, y) + wKnn * knnFn(x, y);
        return (logisticFn(x, y) + treeFn(x, y) + knnFn(x, y)) / 3;
      };
    }
    const yProb = safe.map((p) => fn(p.x, p.y));
    const yPred = yProb.map((p) => (p >= 0.5 ? 1 : 0));
    const rich = binaryClsMetrics(yTrue, yPred, yProb);
    snaps.push({
      step: i,
      totalSteps,
      note: `${label} (${i}/${totalSteps})`,
      activePyLine: Math.min(6, Math.ceil(t * 6)),
      activeTsLine: Math.min(6, Math.ceil(t * 6)),
      viz: 'boundary',
      metrics: rich,
      lossPoint: { a: Number(rich['Log-Loss'] ?? 0) },
      points: safe,
      boundary: gridProb(fn),
    });
  }
  return snaps;
}
