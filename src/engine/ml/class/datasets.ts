/**
 * src/engine/ml/class/datasets.ts — Clean Seeded Interactive Datasets for ML Class
 *
 * All datasets live in clean [-1..1] / [0..1] normalized coordinates so students can
 * click to add custom points, switch presets, and observe real algorithm behavior clearly.
 */

import { makeRng, randNormal } from './linalg';
import type { MlClassPoint } from './types';

export type RegPreset = 'linear' | 'curved' | 'outliers';
export type ClsPreset = 'moons' | 'linear' | 'circles' | 'xor';
export type ClusterPreset = 'blobs' | 'moons' | 'rings' | 'outliers';

export function getRegressionDataset(preset: RegPreset = 'curved', seed = 7): MlClassPoint[] {
  const rng = makeRng(seed);
  const pts: MlClassPoint[] = [];
  const n = 28;
  for (let i = 0; i < n; i++) {
    const x = -0.92 + (1.84 * i) / (n - 1) + (rng() - 0.5) * 0.05;
    let y = 0;
    if (preset === 'linear') y = 0.65 * x + 0.08 + randNormal(rng) * 0.14;
    else if (preset === 'curved') y = 0.55 * Math.sin(x * 2.5) + 0.15 * x + randNormal(rng) * 0.1;
    else {
      y = 0.58 * x + randNormal(rng) * 0.1;
      if (i === 5 || i === 18) y += 0.72;
      if (i === 23) y -= 0.68;
    }
    pts.push({ x: Number(x.toFixed(3)), y: Number(Math.max(-1.05, Math.min(1.05, y)).toFixed(3)) });
  }
  return pts;
}

export function getClassificationDataset(preset: ClsPreset = 'moons', seed = 11): MlClassPoint[] {
  const rng = makeRng(seed);
  const pts: MlClassPoint[] = [];
  const half = 24;
  if (preset === 'linear') {
    for (let i = 0; i < half; i++) {
      pts.push({ x: -0.45 + randNormal(rng) * 0.24, y: 0.35 + randNormal(rng) * 0.24, label: 0 });
      pts.push({ x: 0.45 + randNormal(rng) * 0.24, y: -0.35 + randNormal(rng) * 0.24, label: 1 });
    }
  } else if (preset === 'circles') {
    for (let i = 0; i < half; i++) {
      const a1 = (2 * Math.PI * i) / half + rng() * 0.15;
      const r1 = 0.28 + randNormal(rng) * 0.06;
      pts.push({ x: Math.cos(a1) * r1, y: Math.sin(a1) * r1, label: 0 });
      const r2 = 0.74 + randNormal(rng) * 0.07;
      pts.push({ x: Math.cos(a1) * r2, y: Math.sin(a1) * r2, label: 1 });
    }
  } else if (preset === 'xor') {
    for (let i = 0; i < half; i++) {
      const s = i % 2 === 0 ? 1 : -1;
      pts.push({ x: 0.44 * s + randNormal(rng) * 0.18, y: 0.44 * s + randNormal(rng) * 0.18, label: 0 });
      pts.push({ x: 0.44 * s + randNormal(rng) * 0.18, y: -0.44 * s + randNormal(rng) * 0.18, label: 1 });
    }
  } else {
    // moons
    for (let i = 0; i < half; i++) {
      const t = (Math.PI * i) / (half - 1);
      pts.push({
        x: Math.cos(t) * 0.56 - 0.22 + randNormal(rng) * 0.07,
        y: Math.sin(t) * 0.52 - 0.1 + randNormal(rng) * 0.07,
        label: 0,
      });
      pts.push({
        x: 1 - Math.cos(t) * 0.56 - 0.78 + randNormal(rng) * 0.07,
        y: 0.15 - Math.sin(t) * 0.52 + randNormal(rng) * 0.07,
        label: 1,
      });
    }
  }
  return pts.map((p) => ({
    x: Number(Math.max(-0.98, Math.min(0.98, p.x)).toFixed(3)),
    y: Number(Math.max(-0.98, Math.min(0.98, p.y)).toFixed(3)),
    label: p.label,
  }));
}

export function getClusteringDataset(preset: ClusterPreset = 'blobs', seed = 23): MlClassPoint[] {
  const rng = makeRng(seed);
  const pts: MlClassPoint[] = [];
  if (preset === 'moons') {
    return getClassificationDataset('moons', seed).map(({ x, y }) => ({ x, y, label: 0 }));
  }
  if (preset === 'rings') {
    return getClassificationDataset('circles', seed).map(({ x, y }) => ({ x, y, label: 0 }));
  }
  const centers = [
    [-0.52, 0.44],
    [0.52, 0.36],
    [0.02, -0.48],
  ];
  for (const [cx, cy] of centers) {
    for (let i = 0; i < 14; i++) {
      pts.push({
        x: Number((cx + randNormal(rng) * 0.16).toFixed(3)),
        y: Number((cy + randNormal(rng) * 0.16).toFixed(3)),
        label: 0,
      });
    }
  }
  if (preset === 'outliers') {
    pts.push({ x: -0.9, y: -0.82, label: 0 });
    pts.push({ x: 0.88, y: -0.78, label: 0 });
    pts.push({ x: 0.05, y: 0.88, label: 0 });
  }
  return pts;
}

export const MARKET_BASKETS: string[][] = [
  ['Bread', 'Milk', 'Butter'],
  ['Bread', 'Milk', 'Eggs'],
  ['Milk', 'Diapers', 'Beer'],
  ['Bread', 'Milk', 'Diapers', 'Beer'],
  ['Bread', 'Butter', 'Jam'],
  ['Milk', 'Diapers', 'Butter'],
  ['Bread', 'Eggs', 'Coffee'],
  ['Bread', 'Milk', 'Coffee'],
  ['Diapers', 'Beer', 'Chips'],
  ['Bread', 'Milk', 'Butter', 'Eggs'],
];

export const DEFAULT_CLASS_GRAPH = {
  nodes: [
    { id: 'A', x: 0.16, y: 0.3, label: 'A', cls: 0 },
    { id: 'B', x: 0.34, y: 0.16, label: 'B', cls: 0 },
    { id: 'C', x: 0.36, y: 0.54, label: 'C', cls: 0 },
    { id: 'D', x: 0.64, y: 0.24, label: 'D', cls: 1 },
    { id: 'E', x: 0.66, y: 0.68, label: 'E', cls: 1 },
    { id: 'F', x: 0.84, y: 0.44, label: 'F', cls: 1 },
    { id: 'G', x: 0.5, y: 0.42, label: 'G', cls: 0 },
  ],
  edges: [
    { from: 0, to: 1, weight: 0.9 },
    { from: 0, to: 2, weight: 0.85 },
    { from: 1, to: 2, weight: 0.75 },
    { from: 1, to: 6, weight: 0.7 },
    { from: 2, to: 6, weight: 0.8 },
    { from: 6, to: 3, weight: 0.45 },
    { from: 6, to: 4, weight: 0.4 },
    { from: 3, to: 4, weight: 0.85 },
    { from: 3, to: 5, weight: 0.9 },
    { from: 4, to: 5, weight: 0.88 },
  ],
};

export const DEFAULT_12X12_DIGIT: number[] = (() => {
  const g = new Array<number>(144).fill(0);
  // Crisp hand-drawn "3" / arch pattern
  const on = [
    [2, 3], [2, 4], [2, 5], [2, 6], [2, 7],
    [3, 8], [4, 8], [5, 7], [5, 6], [5, 5], [5, 4],
    [6, 8], [7, 8], [8, 8], [9, 7], [9, 6], [9, 5], [9, 4], [9, 3],
  ];
  for (const [r, c] of on) g[r * 12 + c] = 1;
  return g;
})();

export const DEFAULT_TOKENS = ['The', 'local', 'SQL', 'model', 'learns', 'fast'];
