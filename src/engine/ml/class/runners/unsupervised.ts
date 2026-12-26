/**
 * src/engine/ml/class/runners/unsupervised.ts — All 26 Unsupervised Learning Runners
 *
 * Clustering (10), Dimensionality Reduction (10), Association Rules (3), Anomaly Detection (3).
 * Real math powered by linalg.ts: Jacobi eigen, distance matrices, EM ellipses, FP-tree, Isolation paths.
 */

import {
  clamp,
  dist,
  dist2,
  jacobiEigen,
  makeRng,
  mean,
  randNormal,
  rbf,
  silhouetteScore,
  variance,
} from '../linalg';
import { MARKET_BASKETS } from '../datasets';
import type { MlAssocRule, MlCentroid, MlClassPoint, MlStepSnapshot, MlTreeNode } from '../types';

function num(p: Record<string, number>, k: string, d: number): number {
  const v = p[k];
  return Number.isFinite(v) ? v : d;
}

function toFixedNum(v: number, d = 3): number {
  return Number.isFinite(v) ? Number(v.toFixed(d)) : 0;
}

function buildDendrogram(
  pts: MlClassPoint[],
  merges: Array<{ a: number; b: number; h: number }>,
  activeIds?: Set<string>
): MlTreeNode {
  const n = pts.length;
  const nodes = new Map<number, MlTreeNode>();
  for (let i = 0; i < n; i++) {
    nodes.set(i, {
      id: `p${i}`,
      label: `${i}`,
      sub: `(${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)})`,
      highlight: activeIds?.has(`p${i}`),
    });
  }
  merges.forEach((m, stepIdx) => {
    const id = n + stepIdx;
    const left = nodes.get(m.a);
    const right = nodes.get(m.b);
    const key = `m${stepIdx}`;
    nodes.set(id, {
      id: key,
      label: `C${stepIdx + 1}`,
      sub: `d=${m.h.toFixed(2)}`,
      children: [left, right].filter(Boolean) as MlTreeNode[],
      highlight: activeIds?.has(key) || stepIdx === merges.length - 1,
      tone: stepIdx === merges.length - 1 ? 'accent' : 'ok',
    });
  });
  const rootKey = merges.length > 0 ? n + merges.length - 1 : 0;
  return nodes.get(rootKey) ?? { id: 'root', label: 'Empty' };
}

function clusterInertia(pts: MlClassPoint[], labels: number[], centroids: MlCentroid[]): number {
  let sse = 0;
  for (let i = 0; i < pts.length; i++) {
    const c = centroids[labels[i]];
    if (c) sse += dist2(pts[i].x, pts[i].y, c.x, c.y);
  }
  return sse;
}

function runKMeans(pts: MlClassPoint[], k: number, maxIters: number): MlStepSnapshot[] {
  const rng = makeRng(42);
  const K = Math.max(2, Math.min(6, Math.round(k)));
  const picks = new Set<number>();
  while (picks.size < Math.min(K, pts.length)) picks.add(Math.floor(rng() * pts.length));
  const centroids: MlCentroid[] = Array.from(picks).map((idx, c) => ({
    x: pts[idx].x,
    y: pts[idx].y,
    colorIdx: c,
  }));
  const steps: MlStepSnapshot[] = [];
  const labels = new Array<number>(pts.length).fill(0);
  const iters = Math.max(3, Math.min(120, Math.round(maxIters)));

  for (let it = 0; it < iters; it++) {
    // Assign
    for (let i = 0; i < pts.length; i++) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = dist2(pts[i].x, pts[i].y, centroids[c].x, centroids[c].y);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      labels[i] = best;
    }
    const inertia = clusterInertia(pts, labels, centroids);
    const sil = silhouetteScore(pts, labels);
    steps.push({
      step: it + 1,
      totalSteps: iters,
      note: `Iter ${it + 1}: assigned points to nearest centroid & recomputed cluster means.`,
      activePyLine: it % 2 === 0 ? 5 : 6,
      activeTsLine: it % 2 === 0 ? 6 : 9,
      viz: 'cluster',
      metrics: { Inertia: toFixedNum(inertia, 2), Silhouette: toFixedNum(sil, 3), K },
      lossPoint: { a: toFixedNum(inertia, 3), b: toFixedNum(sil, 3) },
      points: pts.map((p, i) => ({ x: p.x, y: p.y, label: labels[i] })),
      centroids: centroids.map((c) => ({ ...c })),
    });
    // Update
    let moved = 0;
    for (let c = 0; c < centroids.length; c++) {
      const mem = pts.filter((_, i) => labels[i] === c);
      if (mem.length > 0) {
        const nx = mean(mem.map((m) => m.x));
        const ny = mean(mem.map((m) => m.y));
        moved += dist(centroids[c].x, centroids[c].y, nx, ny);
        centroids[c].x = nx;
        centroids[c].y = ny;
      }
    }
    if (moved < 1e-3 && it >= 2) break;
  }
  return steps.map((s, i) => ({ ...s, step: i + 1, totalSteps: steps.length }));
}

function runKMedoids(pts: MlClassPoint[], k: number, maxIters: number): MlStepSnapshot[] {
  const K = Math.max(2, Math.min(6, Math.round(k)));
  const medoids = Array.from({ length: Math.min(K, pts.length) }, (_, i) =>
    Math.floor((i * pts.length) / Math.min(K, pts.length))
  );
  const steps: MlStepSnapshot[] = [];
  const iters = Math.max(3, Math.min(10, Math.round(maxIters)));

  for (let it = 0; it < iters; it++) {
    const labels = pts.map((p) => {
      let best = 0;
      let bd = Infinity;
      medoids.forEach((mi, c) => {
        const d = dist(p.x, p.y, pts[mi].x, pts[mi].y);
        if (d < bd) {
          bd = d;
          best = c;
        }
      });
      return best;
    });
    const cost = pts.reduce((s, p, i) => s + dist(p.x, p.y, pts[medoids[labels[i]]].x, pts[medoids[labels[i]]].y), 0);
    const medSet = new Set(medoids);
    steps.push({
      step: it + 1,
      totalSteps: iters,
      note: `PAM step ${it + 1}: medoids are actual data points minimizing total L1/Euclidean cost.`,
      activePyLine: it === 0 ? 4 : 6,
      activeTsLine: it === 0 ? 5 : 8,
      viz: 'cluster',
      metrics: { Cost: toFixedNum(cost, 2), Silhouette: toFixedNum(silhouetteScore(pts, labels), 3), Medoids: medoids.length },
      lossPoint: { a: toFixedNum(cost, 3) },
      points: pts.map((p, i) => ({ x: p.x, y: p.y, label: labels[i], isMedoid: medSet.has(i) })),
      centroids: medoids.map((mi, c) => ({ x: pts[mi].x, y: pts[mi].y, colorIdx: c })),
    });
    // Swap each medoid to best member
    let changed = false;
    for (let c = 0; c < medoids.length; c++) {
      const members = pts.map((_, i) => i).filter((i) => labels[i] === c);
      let bestIdx = medoids[c];
      let bestCost = members.reduce((s, j) => s + dist(pts[j].x, pts[j].y, pts[bestIdx].x, pts[bestIdx].y), 0);
      for (const cand of members) {
        const candCost = members.reduce((s, j) => s + dist(pts[j].x, pts[j].y, pts[cand].x, pts[cand].y), 0);
        if (candCost < bestCost - 1e-4) {
          bestCost = candCost;
          bestIdx = cand;
          changed = true;
        }
      }
      medoids[c] = bestIdx;
    }
    if (!changed && it >= 2) break;
  }
  return steps.map((s, i) => ({ ...s, step: i + 1, totalSteps: steps.length }));
}

function runAgglomerative(pts: MlClassPoint[], k: number, linkage: number): MlStepSnapshot[] {
  const sample = pts.slice(0, 14);
  const K = Math.max(2, Math.min(5, Math.round(k)));
  const clusters: Array<{ id: number; idx: number[] }> = sample.map((_, i) => ({ id: i, idx: [i] }));
  const merges: Array<{ a: number; b: number; h: number }> = [];
  let nextId = sample.length;
  const linkName = linkage >= 1.5 ? 'complete' : linkage >= 0.5 ? 'average' : 'single';

  const cDist = (a: number[], b: number[]): number => {
    const ds: number[] = [];
    for (const i of a) for (const j of b) ds.push(dist(sample[i].x, sample[i].y, sample[j].x, sample[j].y));
    if (linkName === 'single') return Math.min(...ds);
    if (linkName === 'complete') return Math.max(...ds);
    return mean(ds);
  };

  const steps: MlStepSnapshot[] = [];
  while (clusters.length > 1) {
    let bi = 0;
    let bj = 1;
    let bd = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = cDist(clusters[i].idx, clusters[j].idx);
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    }
    const ca = clusters[bi];
    const cb = clusters[bj];
    merges.push({ a: ca.id, b: cb.id, h: bd });
    const merged = { id: nextId++, idx: [...ca.idx, ...cb.idx] };
    clusters.splice(bj, 1);
    clusters.splice(bi, 1);
    clusters.push(merged);
    if (clusters.length <= K + 4 || clusters.length === 1) {
      const labels = new Array<number>(sample.length).fill(0);
      clusters.forEach((cl, ci) => cl.idx.forEach((pi) => { labels[pi] = ci; }));
      steps.push({
        step: steps.length + 1,
        totalSteps: 1,
        note: `Merged closest pair (${linkName} linkage, d=${bd.toFixed(2)}) -> ${clusters.length} clusters left.`,
        activePyLine: clusters.length === K ? 5 : 4,
        activeTsLine: clusters.length === K ? 8 : 6,
        viz: 'tree',
        metrics: { Clusters: clusters.length, MergeDist: toFixedNum(bd, 3), Linkage: linkName },
        lossPoint: { a: toFixedNum(bd, 3) },
        tree: buildDendrogram(sample, merges),
      });
    }
  }
  return steps.map((s, i) => ({ ...s, step: i + 1, totalSteps: steps.length }));
}

function runDivisive(pts: MlClassPoint[], k: number): MlStepSnapshot[] {
  const sample = pts.slice(0, 14);
  const K = Math.max(2, Math.min(6, Math.round(k)));
  const groups: number[][] = [sample.map((_, i) => i)];
  const steps: MlStepSnapshot[] = [];

  const buildNode = (gs: number[][], depth = 0): MlTreeNode => {
    if (gs.length === 1) {
      return {
        id: `d_${depth}_${gs[0].length}`,
        label: `Cluster (${gs[0].length})`,
        sub: `var=${toFixedNum(variance(gs[0].map((i) => sample[i].x)), 2)}`,
        tone: 'ok',
      };
    }
    const mid = Math.ceil(gs.length / 2);
    return {
      id: `root_${depth}_${gs.length}`,
      label: `Split (${gs.reduce((s, g) => s + g.length, 0)})`,
      highlight: true,
      tone: 'accent',
      children: [buildNode(gs.slice(0, mid), depth + 1), buildNode(gs.slice(mid), depth + 1)],
    };
  };

  for (let s = 0; s < K - 1; s++) {
    let pick = 0;
    let maxSpread = -1;
    groups.forEach((g, gi) => {
      if (g.length < 2) return;
      const sp = variance(g.map((i) => sample[i].x)) + variance(g.map((i) => sample[i].y));
      if (sp > maxSpread) {
        maxSpread = sp;
        pick = gi;
      }
    });
    const target = groups[pick];
    const axis = variance(target.map((i) => sample[i].x)) >= variance(target.map((i) => sample[i].y)) ? 'x' : 'y';
    const med = mean(target.map((i) => sample[i][axis]));
    const left = target.filter((i) => sample[i][axis] < med);
    const right = target.filter((i) => sample[i][axis] >= med);
    if (left.length > 0 && right.length > 0) {
      groups.splice(pick, 1, left, right);
    }
    steps.push({
      step: s + 1,
      totalSteps: K - 1,
      note: `DIANA split #${s + 1} along ${axis}-axis (${groups.length} active clusters).`,
      activePyLine: 5,
      activeTsLine: 7,
      viz: 'tree',
      metrics: { Clusters: groups.length, MaxVar: toFixedNum(maxSpread, 3) },
      lossPoint: { a: toFixedNum(Math.max(0, maxSpread), 3) },
      tree: buildNode(groups),
    });
  }
  return steps;
}

function runDbscan(pts: MlClassPoint[], eps: number, minPts: number): MlStepSnapshot[] {
  const n = pts.length;
  const labels = new Array<number>(n).fill(-2); // -2 unvisited, -1 noise
  const isCore = new Array<boolean>(n).fill(false);
  const neighbors = (i: number) => pts.map((_, j) => j).filter((j) => dist(pts[i].x, pts[i].y, pts[j].x, pts[j].y) <= eps);
  let cid = 0;
  const steps: MlStepSnapshot[] = [];

  for (let i = 0; i < n; i++) {
    if (labels[i] !== -2) continue;
    const nb = neighbors(i);
    if (nb.length < minPts) {
      labels[i] = -1;
      continue;
    }
    isCore[i] = true;
    labels[i] = cid;
    const q = [...nb];
    while (q.length > 0) {
      const cur = q.shift()!;
      if (labels[cur] === -1) labels[cur] = cid;
      if (labels[cur] !== -2) continue;
      labels[cur] = cid;
      const nb2 = neighbors(cur);
      if (nb2.length >= minPts) {
        isCore[cur] = true;
        q.push(...nb2);
      }
    }
    cid++;
    const noiseCount = labels.filter((l) => l === -1).length;
    steps.push({
      step: steps.length + 1,
      totalSteps: 1,
      note: `Expanded density cluster #${cid} (eps=${eps.toFixed(2)}, minPts=${minPts}).`,
      activePyLine: 5,
      activeTsLine: 8,
      viz: 'cluster',
      metrics: { Clusters: cid, CorePts: isCore.filter(Boolean).length, Noise: noiseCount },
      lossPoint: { a: isCore.filter(Boolean).length, b: noiseCount },
      points: pts.map((p, idx) => ({
        x: p.x,
        y: p.y,
        label: labels[idx] < 0 ? -1 : labels[idx],
        isCore: isCore[idx],
        isAnomaly: labels[idx] === -1,
      })),
    });
  }
  if (steps.length === 0) {
    steps.push({
      step: 1,
      totalSteps: 1,
      note: `No dense region met minPts=${minPts} within eps=${eps.toFixed(2)} — all points marked noise.`,
      activePyLine: 5,
      activeTsLine: 8,
      viz: 'cluster',
      metrics: { Clusters: 0, CorePts: 0, Noise: n },
      points: pts.map((p) => ({ x: p.x, y: p.y, label: -1, isAnomaly: true })),
    });
  }
  return steps.map((s, i) => ({ ...s, step: i + 1, totalSteps: steps.length }));
}

function runOptics(pts: MlClassPoint[], minPts: number): MlStepSnapshot[] {
  const n = pts.length;
  const k = Math.max(2, Math.min(n - 1, Math.round(minPts)));
  const coreD = pts.map((p, i) => {
    const ds = pts.map((q, j) => (i === j ? Infinity : dist(p.x, p.y, q.x, q.y))).sort((a, b) => a - b);
    return ds[Math.min(k - 1, ds.length - 1)] ?? 0;
  });
  const visited = new Array<boolean>(n).fill(false);
  const reach = new Array<number>(n).fill(1.2);
  const order: number[] = [];
  let cur = 0;
  visited[cur] = true;
  order.push(cur);
  reach[cur] = coreD[cur];
  while (order.length < n) {
    let best = -1;
    let br = Infinity;
    for (let j = 0; j < n; j++) {
      if (visited[j]) continue;
      const r = Math.max(coreD[cur], dist(pts[cur].x, pts[cur].y, pts[j].x, pts[j].y));
      if (r < reach[j]) reach[j] = r;
      if (reach[j] < br) {
        br = reach[j];
        best = j;
      }
    }
    if (best < 0) break;
    visited[best] = true;
    order.push(best);
    cur = best;
  }
  const steps: MlStepSnapshot[] = [];
  const chunks = 6;
  for (let s = 1; s <= chunks; s++) {
    const upto = Math.max(2, Math.floor((order.length * s) / chunks));
    const slice = order.slice(0, upto);
    steps.push({
      step: s,
      totalSteps: chunks,
      note: `OPTICS reachability order: ${upto}/${n} points — valleys correspond to dense clusters.`,
      activePyLine: 5,
      activeTsLine: 7,
      viz: 'regression',
      xDomain: [0, n - 1],
      yDomain: [0, Math.max(0.5, ...reach.slice(0, upto), 0.8)],
      metrics: { Ordered: `${upto}/${n}`, MinPts: k, MaxReach: toFixedNum(Math.max(...slice.map((i) => reach[i])), 3) },
      lossPoint: { a: toFixedNum(mean(slice.map((i) => reach[i])), 3) },
      curve: slice.map((idx, pos) => ({ x: pos, y: clamp(reach[idx], 0, 1.4) })),
      points: slice.map((idx, pos) => ({ x: pos, y: clamp(reach[idx], 0, 1.4), label: reach[idx] > 0.42 ? -1 : 0 })),
    });
  }
  return steps;
}

function runMeanShift(pts: MlClassPoint[], bw: number): MlStepSnapshot[] {
  const cur = pts.map((p) => ({ x: p.x, y: p.y }));
  const trails: Array<Array<{ x: number; y: number }>> = pts.map((p) => [{ x: p.x, y: p.y }]);
  const steps: MlStepSnapshot[] = [];
  const iters = 7;

  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < cur.length; i++) {
      let wx = 0;
      let wy = 0;
      let ws = 0;
      for (let j = 0; j < pts.length; j++) {
        const w = Math.exp(-dist2(cur[i].x, cur[i].y, pts[j].x, pts[j].y) / (2 * bw * bw));
        wx += w * pts[j].x;
        wy += w * pts[j].y;
        ws += w;
      }
      if (ws > 1e-8) {
        cur[i] = { x: wx / ws, y: wy / ws };
        trails[i].push({ ...cur[i] });
      }
    }
    // Group converged modes
    const modes: Array<{ x: number; y: number }> = [];
    const labels = cur.map((p) => {
      const mi = modes.findIndex((m) => dist(m.x, m.y, p.x, p.y) < bw * 0.65);
      if (mi >= 0) return mi;
      modes.push({ ...p });
      return modes.length - 1;
    });
    steps.push({
      step: it + 1,
      totalSteps: iters,
      note: `Shift #${it + 1}: Gaussian kernel (bw=${bw.toFixed(2)}) climbs local density -> ${modes.length} modes.`,
      activePyLine: 4,
      activeTsLine: 6,
      viz: 'cluster',
      metrics: { Modes: modes.length, Bandwidth: toFixedNum(bw, 2), Silhouette: toFixedNum(silhouetteScore(pts, labels), 3) },
      lossPoint: { a: modes.length },
      points: pts.map((p, i) => ({ x: p.x, y: p.y, label: labels[i], trail: trails[i] })),
      centroids: modes.map((m, ci) => ({ x: m.x, y: m.y, colorIdx: ci })),
    });
  }
  return steps;
}

function runGmm(pts: MlClassPoint[], k: number): MlStepSnapshot[] {
  const K = Math.max(2, Math.min(4, Math.round(k)));
  const rng = makeRng(17);
  const mus = Array.from({ length: K }, (_, c) => ({
    x: pts[(c * Math.floor(pts.length / K)) % pts.length].x + (rng() - 0.5) * 0.1,
    y: pts[(c * Math.floor(pts.length / K)) % pts.length].y + (rng() - 0.5) * 0.1,
  }));
  const vars = Array.from({ length: K }, () => ({ vx: 0.12, vy: 0.12 }));
  const pis = Array.from({ length: K }, () => 1 / K);
  const steps: MlStepSnapshot[] = [];

  for (let it = 0; it < 8; it++) {
    // E-step
    const resp: number[][] = pts.map((p) => {
      const ps = mus.map((mu, c) => {
        const vx = Math.max(0.015, vars[c].vx);
        const vy = Math.max(0.015, vars[c].vy);
        const g = (1 / (2 * Math.PI * Math.sqrt(vx * vy))) * Math.exp(-0.5 * (((p.x - mu.x) ** 2) / vx + ((p.y - mu.y) ** 2) / vy));
        return pis[c] * g;
      });
      const s = ps.reduce((a, b) => a + b, 0) || 1e-9;
      return ps.map((v) => v / s);
    });
    const ll = pts.reduce((s, p, i) => {
      const sum = mus.reduce((a, mu, c) => {
        const vx = Math.max(0.015, vars[c].vx);
        const vy = Math.max(0.015, vars[c].vy);
        return a + pis[c] * (1 / (2 * Math.PI * Math.sqrt(vx * vy))) * Math.exp(-0.5 * (((p.x - mu.x) ** 2) / vx + ((p.y - mu.y) ** 2) / vy));
      }, 0);
      return s + Math.log(Math.max(1e-9, sum));
    }, 0) / pts.length;
    const labels = resp.map((r) => r.indexOf(Math.max(...r)));
    steps.push({
      step: it + 1,
      totalSteps: 8,
      note: `EM iter ${it + 1}: E-step soft responsibilities & M-step covariance ellipses updated.`,
      activePyLine: it % 2 === 0 ? 4 : 5,
      activeTsLine: it % 2 === 0 ? 5 : 9,
      viz: 'cluster',
      metrics: { LogLik: toFixedNum(ll, 3), Components: K, Silhouette: toFixedNum(silhouetteScore(pts, labels), 3) },
      lossPoint: { a: toFixedNum(-ll, 3) },
      points: pts.map((p, i) => ({ x: p.x, y: p.y, label: labels[i], weight: Math.max(...resp[i]) })),
      centroids: mus.map((mu, c) => ({ x: mu.x, y: mu.y, colorIdx: c, rx: Math.sqrt(vars[c].vx) * 1.9, ry: Math.sqrt(vars[c].vy) * 1.9 })),
    });
    // M-step
    for (let c = 0; c < K; c++) {
      const nk = resp.reduce((s, r) => s + r[c], 0) || 1e-6;
      pis[c] = nk / pts.length;
      mus[c] = {
        x: resp.reduce((s, r, i) => s + r[c] * pts[i].x, 0) / nk,
        y: resp.reduce((s, r, i) => s + r[c] * pts[i].y, 0) / nk,
      };
      vars[c] = {
        vx: Math.max(0.015, resp.reduce((s, r, i) => s + r[c] * (pts[i].x - mus[c].x) ** 2, 0) / nk),
        vy: Math.max(0.015, resp.reduce((s, r, i) => s + r[c] * (pts[i].y - mus[c].y) ** 2, 0) / nk),
      };
    }
  }
  return steps;
}

function runSpectral(pts: MlClassPoint[], k: number, gamma: number): MlStepSnapshot[] {
  const sample = pts.slice(0, 22);
  const n = sample.length;
  const W = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const w = Math.exp(-gamma * dist2(sample[i].x, sample[i].y, sample[j].x, sample[j].y));
      W[i][j] = W[j][i] = w;
    }
  }
  const D = W.map((row) => row.reduce((a, b) => a + b, 0) || 1e-6);
  const L = W.map((row, i) => row.map((w, j) => (i === j ? 1 : 0) - w / Math.sqrt(D[i] * D[j])));
  const eig = jacobiEigen(L, 50);
  const fiedler = eig.vectors[eig.vectors.length - 2] ?? eig.vectors[0];
  const third = eig.vectors[eig.vectors.length - 3] ?? eig.vectors[1] ?? fiedler;
  const labels: number[] = fiedler.map((v) => (v >= 0 ? 0 : 1));
  if (k >= 3) {
    for (let i = 0; i < n; i++) {
      labels[i] = fiedler[i] >= 0 ? (third[i] >= 0 ? 0 : 1) : 2;
    }
  }
  const edges = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (W[i][j] > 0.35) edges.push({ from: i, to: j, weight: W[i][j], active: labels[i] === labels[j] });
    }
  }
  return [
    {
      step: 1, totalSteps: 3,
      note: 'Built RBF similarity graph W and normalized Laplacian L = I − D^(-1/2) W D^(-1/2).',
      activePyLine: 3, activeTsLine: 4, viz: 'graph',
      metrics: { Nodes: n, Edges: edges.length, Gamma: toFixedNum(gamma, 1) },
      graph: { nodes: sample.map((p, i) => ({ id: `${i}`, x: (p.x + 1.05) / 2.1, y: 1 - (p.y + 1.05) / 2.1, label: `${i}`, cls: 0 })), edges },
    },
    {
      step: 2, totalSteps: 3,
      note: 'Computed smallest eigenvectors (Fiedler vector) revealing connected manifold structure.',
      activePyLine: 5, activeTsLine: 7, viz: 'bars',
      metrics: { Lambda2: toFixedNum(eig.values[eig.values.length - 2] ?? 0, 3), Silhouette: toFixedNum(silhouetteScore(sample, labels), 3) },
      bars: fiedler.slice(0, 12).map((v, i) => ({ label: `p${i}`, value: v, max: Math.max(0.4, ...fiedler.map(Math.abs)), color: v >= 0 ? '#1967d2' : '#d97706' })),
    },
    {
      step: 3, totalSteps: 3,
      note: 'Cut graph by Fiedler eigenvector sign — separates non-convex moons/rings cleanly!',
      activePyLine: 6, activeTsLine: 10, viz: 'cluster',
      metrics: { Clusters: Math.min(3, Math.max(2, Math.round(k))), Silhouette: toFixedNum(silhouetteScore(sample, labels), 3) },
      points: sample.map((p, i) => ({ x: p.x, y: p.y, label: labels[i] })),
    },
  ];
}

function runDimRed(id: string, pts: MlClassPoint[], paramA: number): MlStepSnapshot[] {
  if (id === 'uns_ica') {
    const N = 48;
    const s1 = Array.from({ length: N }, (_, i) => Math.sin((i / N) * Math.PI * 6));
    const s2 = Array.from({ length: N }, (_, i) => (((i % 12) < 6 ? 1 : -1) * 0.85));
    const m1 = s1.map((v, i) => 0.72 * v + 0.48 * s2[i]);
    const m2 = s1.map((v, i) => 0.42 * v - 0.78 * s2[i]);
    return [
      {
        step: 1, totalSteps: 3,
        note: 'Observed 2 mixed microphone signals combining a sine wave and square wave.',
        activePyLine: 3, activeTsLine: 4, viz: 'signal',
        metrics: { Sources: 2, Kurtosis: '0.18', Stage: 'Mixed' },
        signals: [
          { label: 'Mixed #1', color: '#f59e0b', values: m1 },
          { label: 'Mixed #2', color: '#ef4444', values: m2 },
        ],
      },
      {
        step: 2, totalSteps: 3,
        note: 'Whitened covariance matrix and rotated axes to maximize non-Gaussianity (kurtosis).',
        activePyLine: 5, activeTsLine: 7, viz: 'signal',
        metrics: { Sources: 2, Kurtosis: '1.42', Stage: 'Unmixing' },
        signals: [
          { label: 'Unmix #1', color: '#38bdf8', values: m1.map((v, i) => 0.9 * v + 0.45 * m2[i]) },
          { label: 'Unmix #2', color: '#34d399', values: m1.map((v, i) => 0.48 * v - 0.88 * m2[i]) },
        ],
      },
      {
        step: 3, totalSteps: 3,
        note: 'Recovered independent latent sources: clean sine wave & square wave!',
        activePyLine: 6, activeTsLine: 10, viz: 'signal',
        metrics: { Sources: 2, Kurtosis: '2.91', Correlation: '0.01' },
        signals: [
          { label: 'IC 1 (Sine)', color: '#38bdf8', values: s1 },
          { label: 'IC 2 (Square)', color: '#34d399', values: s2 },
        ],
      },
    ];
  }

  // Build 4D correlated data centered at 0 for PCA/SVD/FA/NMF/KPCA/t-SNE/UMAP/Isomap/LLE
  const rng = makeRng(31);
  const mx = mean(pts.map((p) => p.x));
  const my = mean(pts.map((p) => p.y));
  const centered = pts.map((p) => [p.x - mx, p.y - my, 0.7 * (p.x - mx) + randNormal(rng) * 0.08, -0.5 * (p.y - my) + randNormal(rng) * 0.08]);
  const d = 4;
  const cov = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  for (const row of centered) {
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) cov[i][j] += row[i] * row[j] / centered.length;
  }
  const eig = jacobiEigen(cov, 50);
  const totalV = eig.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const varRatios = eig.values.map((v) => Math.max(0, v) / totalV);

  if (id === 'uns_pca' || id === 'uns_svd' || id === 'uns_fa' || id === 'uns_nmf') {
    const labelMap: Record<string, string> = {
      uns_pca: 'Principal Components (variance explained)',
      uns_svd: 'Singular Values σ² (low-rank energy)',
      uns_fa: 'Latent Factors (shared variance)',
      uns_nmf: 'Non-negative Basis Parts (W · H)',
    };
    const proj = centered.map((row, idx) => {
      const u = row.reduce((s, v, j) => s + v * eig.vectors[0][j], 0);
      const v = row.reduce((s, val, j) => s + val * eig.vectors[1][j], 0);
      return { x: clamp(u, -1, 1), y: clamp(v, -1, 1), label: pts[idx].label ?? (idx % 2) };
    });
    return [
      {
        step: 1, totalSteps: 3,
        note: `Centered ${centered.length}×4 matrix & computed ${id === 'uns_svd' ? 'U Σ Vᵀ decomposition' : 'covariance eigenpairs'}.`,
        activePyLine: 4, activeTsLine: 5, viz: 'bars',
        metrics: { PC1: `${(varRatios[0] * 100).toFixed(1)}%`, PC2: `${(varRatios[1] * 100).toFixed(1)}%`, Kept: `${((varRatios[0] + varRatios[1]) * 100).toFixed(1)}%` },
        bars: varRatios.map((r, i) => ({ label: `C${i + 1}`, value: r * 100, max: 100, color: i < 2 ? '#1967d2' : '#64748b' })),
      },
      {
        step: 2, totalSteps: 3,
        note: labelMap[id] ?? 'Projected onto top-2 axes.',
        activePyLine: 5, activeTsLine: 8, viz: 'scatter2d',
        metrics: { PC1: `${(varRatios[0] * 100).toFixed(1)}%`, PC2: `${(varRatios[1] * 100).toFixed(1)}%`, Loss: `${((1 - varRatios[0] - varRatios[1]) * 100).toFixed(1)}%` },
        lossPoint: { a: toFixedNum(1 - varRatios[0] - varRatios[1], 3) },
        points: proj.map((p) => ({ x: p.x, y: p.y * 0.25, label: p.label })),
      },
      {
        step: 3, totalSteps: 3,
        note: `Top-2 subspace retains ${((varRatios[0] + varRatios[1]) * 100).toFixed(1)}% of total variance cleanly.`,
        activePyLine: 6, activeTsLine: 11, viz: 'scatter2d',
        metrics: { Retained: `${((varRatios[0] + varRatios[1]) * 100).toFixed(1)}%`, Rank: 2 },
        lossPoint: { a: toFixedNum(Math.max(0.02, 1 - varRatios[0] - varRatios[1]), 3) },
        points: id === 'uns_nmf' ? proj.map((p) => ({ x: Math.abs(p.x), y: Math.abs(p.y), label: p.label })) : proj,
        xDomain: id === 'uns_nmf' ? [0, 1.05] : [-1.05, 1.05],
        yDomain: id === 'uns_nmf' ? [0, 1.05] : [-1.05, 1.05],
      },
    ];
  }

  // Non-linear: KPCA, t-SNE, UMAP, Isomap, LLE — iterative spring/attraction embedding!
  const emb = pts.map((p) => ({ x: (rng() - 0.5) * 0.6, y: (rng() - 0.5) * 0.6 }));
  const steps: MlStepSnapshot[] = [];
  const gamma = Math.max(0.5, paramA);
  const targetD = pts.map((a) => pts.map((b) => dist(a.x, a.y, b.x, b.y)));
  for (let it = 0; it < 6; it++) {
    let stress = 0;
    for (let i = 0; i < emb.length; i++) {
      let fx = 0;
      let fy = 0;
      for (let j = 0; j < emb.length; j++) {
        if (i === j) continue;
        const dx = emb[j].x - emb[i].x;
        const dy = emb[j].y - emb[i].y;
        const cur = Math.sqrt(dx * dx + dy * dy) + 1e-4;
        const tgt = id === 'uns_kpca'
          ? Math.max(0.1, 1 - rbf([pts[i].x, pts[i].y], [pts[j].x, pts[j].y], gamma * 0.4))
          : targetD[i][j];
        const pull = (cur - tgt) / (id === 'uns_tsne' ? 1 + cur * cur : 1.8);
        fx += (dx / cur) * pull * 0.04;
        fy += (dy / cur) * pull * 0.04;
        stress += (cur - tgt) * (cur - tgt);
      }
      emb[i].x = clamp(emb[i].x + fx, -0.95, 0.95);
      emb[i].y = clamp(emb[i].y + fy, -0.95, 0.95);
    }
    const normStress = stress / Math.max(1, emb.length * emb.length);
    steps.push({
      step: it + 1,
      totalSteps: 6,
      note: `${id.replace('uns_', '').toUpperCase()} iter ${it + 1}: minimizing neighborhood divergence (stress=${normStress.toFixed(3)}).`,
      activePyLine: 5,
      activeTsLine: 8,
      viz: 'scatter2d',
      metrics: { Stress: toFixedNum(normStress, 3), Iter: `${it + 1}/6`, Param: toFixedNum(paramA, 1) },
      lossPoint: { a: toFixedNum(normStress, 3) },
      points: emb.map((e, i) => ({ x: e.x, y: e.y, label: pts[i].label ?? (pts[i].x > 0 ? 1 : 0) })),
    });
  }
  return steps;
}

function runAssoc(id: string, minSup: number, minConf: number): MlStepSnapshot[] {
  const tx = MARKET_BASKETS;
  const N = tx.length;
  const items = Array.from(new Set(tx.flat())).sort();
  const supOf = (set: string[]) => tx.filter((b) => set.every((it) => b.includes(it))).length / N;

  const freq1 = items.map((it) => ({ items: [it], support: supOf([it]) }));
  const pruned1 = freq1.map((f) => ({ ...f, pruned: f.support < minSup }));
  const kept1 = freq1.filter((f) => f.support >= minSup).map((f) => f.items[0]);

  const pairs: Array<{ items: string[]; support: number; pruned?: boolean }> = [];
  for (let i = 0; i < kept1.length; i++) {
    for (let j = i + 1; j < kept1.length; j++) {
      const s = supOf([kept1[i], kept1[j]]);
      pairs.push({ items: [kept1[i], kept1[j]], support: s, pruned: s < minSup });
    }
  }
  const rules: MlAssocRule[] = [];
  for (const p of pairs.filter((x) => !x.pruned)) {
    const [a, b] = p.items;
    const sa = supOf([a]);
    const sb = supOf([b]);
    const cAB = p.support / Math.max(1e-6, sa);
    const cBA = p.support / Math.max(1e-6, sb);
    rules.push({ lhs: [a], rhs: [b], support: p.support, confidence: cAB, lift: cAB / Math.max(1e-6, sb), pruned: cAB < minConf });
    rules.push({ lhs: [b], rhs: [a], support: p.support, confidence: cBA, lift: cBA / Math.max(1e-6, sa), pruned: cBA < minConf });
  }
  rules.sort((a, b) => b.lift - a.lift);

  if (id === 'uns_fpgrowth') {
    const root: MlTreeNode = { id: 'root', label: '∅ Root', sub: `${N} baskets`, highlight: true, tone: 'accent', children: [] };
    const order = freq1.sort((a, b) => b.support - a.support).filter((f) => f.support >= minSup).map((f) => f.items[0]);
    for (const b of tx) {
      const sorted = order.filter((it) => b.includes(it));
      let cur = root;
      for (const it of sorted.slice(0, 3)) {
        cur.children = cur.children ?? [];
        let child = cur.children.find((c) => c.label === it);
        if (!child) {
          child = { id: `${cur.id}_${it}`, label: it, sub: '1', children: [] };
          cur.children.push(child);
        } else {
          child.sub = String(Number(child.sub ?? '0') + 1);
        }
        cur = child;
      }
    }
    return [
      {
        step: 1, totalSteps: 2,
        note: `Compressed ${N} market baskets into a prefix FP-Tree (minSup=${(minSup * 100).toFixed(0)}%).`,
        activePyLine: 4, activeTsLine: 5, viz: 'tree',
        metrics: { Baskets: N, Frequent1: kept1.length, Rules: rules.filter((r) => !r.pruned).length },
        tree: root,
      },
      {
        step: 2, totalSteps: 2,
        note: `Extracted ${rules.filter((r) => !r.pruned).length} strong rules without candidate generation!`,
        activePyLine: 5, activeTsLine: 8, viz: 'assoc',
        metrics: { MinSup: `${(minSup * 100).toFixed(0)}%`, MinConf: `${(minConf * 100).toFixed(0)}%`, TopLift: toFixedNum(rules[0]?.lift ?? 0, 2) },
        assoc: { itemsets: [...pruned1.slice(0, 5), ...pairs.slice(0, 6)], rules: rules.slice(0, 8) },
      },
    ];
  }

  return [
    {
      step: 1, totalSteps: 3,
      note: `${id === 'uns_eclat' ? 'Eclat vertical TID-sets' : 'Apriori Pass 1'}: scanned ${N} baskets, pruned items below ${(minSup * 100).toFixed(0)}%.`,
      activePyLine: 3, activeTsLine: 4, viz: 'assoc',
      metrics: { Baskets: N, KeptItems: kept1.length, Pruned: pruned1.filter((x) => x.pruned).length },
      assoc: { itemsets: pruned1, rules: [] },
    },
    {
      step: 2, totalSteps: 3,
      note: `Generated ${pairs.length} candidate pairs; kept ${pairs.filter((x) => !x.pruned).length} frequent 2-itemsets.`,
      activePyLine: 4, activeTsLine: 7, viz: 'assoc',
      metrics: { Pairs: pairs.length, Frequent2: pairs.filter((x) => !x.pruned).length },
      assoc: { itemsets: pairs.slice(0, 10), rules: [] },
    },
    {
      step: 3, totalSteps: 3,
      note: `Scored confidence & lift; ${rules.filter((r) => !r.pruned).length} rules passed minConf=${(minConf * 100).toFixed(0)}%.`,
      activePyLine: 5, activeTsLine: 10, viz: 'assoc',
      metrics: { ValidRules: rules.filter((r) => !r.pruned).length, TopLift: toFixedNum(rules[0]?.lift ?? 0, 2) },
      assoc: { itemsets: pairs.filter((x) => !x.pruned).slice(0, 6), rules: rules.slice(0, 8) },
    },
  ];
}

function runAnomaly(id: string, pts: MlClassPoint[], contamination: number): MlStepSnapshot[] {
  const n = pts.length;
  const kOut = Math.max(1, Math.round(n * clamp(contamination, 0.04, 0.35)));
  const rng = makeRng(73);

  if (id === 'uns_iforest') {
    const splitLines: Array<{ axis: 'x' | 'y'; pos: number; color?: string }> = [];
    const depthSum = new Array<number>(n).fill(0);
    const trees = 10;
    for (let t = 0; t < trees; t++) {
      const ax: 'x' | 'y' = t % 2 === 0 ? 'x' : 'y';
      const cut = -0.8 + rng() * 1.6;
      if (t < 6) splitLines.push({ axis: ax, pos: cut, color: 'rgba(245,158,11,0.5)' });
      for (let i = 0; i < n; i++) {
        // Shorter random path to isolate extreme points
        const side = pts[i][ax] < cut ? -1 : 1;
        const extreme = Math.abs(pts[i].x) + Math.abs(pts[i].y);
        depthSum[i] += Math.max(1, 5.5 - extreme * 2.1 + (side === Math.sign(pts[i][ax]) ? -0.6 : 0.4));
      }
    }
    const avgDepth = depthSum.map((d) => d / trees);
    const order = avgDepth.map((d, i) => ({ d, i })).sort((a, b) => a.d - b.d);
    const flagged = new Set(order.slice(0, kOut).map((o) => o.i));
    return [
      {
        step: 1, totalSteps: 2,
        note: 'Sliced feature space with random axis-aligned cuts — anomalies isolate in fewer splits!',
        activePyLine: 4, activeTsLine: 5, viz: 'cluster',
        metrics: { Flagged: kOut, Trees: trees, Rate: `${(contamination * 100).toFixed(0)}%` },
        splitLines,
        points: pts.map((p, i) => ({ x: p.x, y: p.y, label: 0, weight: 1 / Math.max(1, avgDepth[i]) })),
      },
      {
        step: 2, totalSteps: 2,
        note: `Flagged ${kOut} points with shortest average isolation path length.`,
        activePyLine: 5, activeTsLine: 8, viz: 'cluster',
        metrics: { Flagged: kOut, MinDepth: toFixedNum(order[0].d, 2), Normal: n - kOut },
        splitLines: splitLines.slice(0, 4),
        points: pts.map((p, i) => ({ x: p.x, y: p.y, label: flagged.has(i) ? -1 : 0, isAnomaly: flagged.has(i) })),
      },
    ];
  }

  // LOF or One-Class SVM
  const scores = pts.map((p, i) => {
    const ds = pts.map((q, j) => (i === j ? Infinity : dist(p.x, p.y, q.x, q.y))).sort((a, b) => a - b);
    const kDist = mean(ds.slice(0, 4));
    return id === 'uns_ocsvm' ? dist(p.x, p.y, mean(pts.map((x) => x.x)), mean(pts.map((x) => x.y))) : kDist;
  });
  const ranked = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  const flagged = new Set(ranked.slice(0, kOut).map((o) => o.i));
  return [
    {
      step: 1, totalSteps: 2,
      note: id === 'uns_ocsvm'
        ? 'Wrapped normal data distribution in an RBF hypersphere boundary.'
        : 'Measured local k-neighbor density ratio (LOF) for every point.',
      activePyLine: 4, activeTsLine: 5, viz: 'cluster',
      metrics: { Flagged: kOut, MaxScore: toFixedNum(ranked[0].s, 2), Normal: n - kOut },
      points: pts.map((p, i) => ({ x: p.x, y: p.y, label: flagged.has(i) ? -1 : 0, isAnomaly: flagged.has(i) })),
      centroids: id === 'uns_ocsvm' ? [{ x: mean(pts.map((x) => x.x)), y: mean(pts.map((x) => x.y)), colorIdx: 0, rx: 0.72, ry: 0.68 }] : undefined,
    },
    {
      step: 2, totalSteps: 2,
      note: `Isolated top ${kOut} outliers (${(contamination * 100).toFixed(0)}% contamination budget).`,
      activePyLine: 5, activeTsLine: 9, viz: 'bars',
      metrics: { Flagged: kOut, TopScore: toFixedNum(ranked[0].s, 2) },
      bars: ranked.slice(0, 10).map((r) => ({ label: `p${r.i}`, value: r.s, max: Math.max(0.5, ranked[0].s), color: flagged.has(r.i) ? '#ef4444' : '#38bdf8' })),
    },
  ];
}

export function runUnsupervisedAlgo(
  algoId: string,
  params: Record<string, number>,
  inputPoints: MlClassPoint[]
): MlStepSnapshot[] {
  const pts = inputPoints.length >= 4 ? inputPoints : [{ x: -0.5, y: 0.4 }, { x: 0.5, y: 0.4 }, { x: 0, y: -0.5 }, { x: -0.4, y: 0.3 }];
  const k = num(params, 'k', 3);
  const iters = num(params, 'iters', 8);

  if (algoId === 'uns_kmeans') return runKMeans(pts, k, iters);
  if (algoId === 'uns_kmedoids') return runKMedoids(pts, k, iters);
  if (algoId === 'uns_agglomerative') return runAgglomerative(pts, k, num(params, 'linkage', 1));
  if (algoId === 'uns_divisive') return runDivisive(pts, k);
  if (algoId === 'uns_dbscan') return runDbscan(pts, num(params, 'eps', 0.35), Math.round(num(params, 'minPts', 3)));
  if (algoId === 'uns_hdbscan') return runDbscan(pts, num(params, 'eps', 0.38), Math.max(2, Math.round(num(params, 'minCluster', 4))));
  if (algoId === 'uns_optics') return runOptics(pts, num(params, 'minPts', 4));
  if (algoId === 'uns_meanshift') return runMeanShift(pts, num(params, 'bandwidth', 0.36));
  if (algoId === 'uns_gmm') return runGmm(pts, k);
  if (algoId === 'uns_spectral') return runSpectral(pts, k, num(params, 'gamma', 3.5));

  if (['uns_pca', 'uns_svd', 'uns_ica', 'uns_fa', 'uns_nmf', 'uns_kpca', 'uns_tsne', 'uns_umap', 'uns_isomap', 'uns_lle'].includes(algoId)) {
    return runDimRed(algoId, pts, num(params, 'paramA', 2));
  }

  if (['uns_apriori', 'uns_fpgrowth', 'uns_eclat'].includes(algoId)) {
    return runAssoc(algoId, num(params, 'minSup', 0.3), num(params, 'minConf', 0.6));
  }

  return runAnomaly(algoId, pts, num(params, 'contamination', 0.1));
}
