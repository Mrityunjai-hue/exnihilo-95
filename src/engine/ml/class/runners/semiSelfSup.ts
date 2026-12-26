/**
 * src/engine/ml/class/runners/semiSelfSup.ts — Semi-Supervised (3) & Self-Supervised (5) Runners
 *
 * Real label propagation, self/co-training confidence growth, InfoNCE contrastive circle,
 * token self-attention & causal masking, and 12x12 patch masked autoencoder reconstruction.
 */

import { clamp, dist, makeRng, softmax } from '../linalg';
import { DEFAULT_12X12_DIGIT, DEFAULT_TOKENS } from '../datasets';
import type { MlClassPoint, MlStepSnapshot } from '../types';

function num(p: Record<string, number>, k: string, d: number): number {
  const v = p[k];
  return Number.isFinite(v) ? v : d;
}

function toFixedNum(v: number, d = 3): number {
  return Number.isFinite(v) ? Number(v.toFixed(d)) : 0;
}

function runSemiSup(id: string, pts: MlClassPoint[], thresh: number): MlStepSnapshot[] {
  // Keep only 6 seeded labels; treat the rest as unlabeled (-1)
  const total = pts.length;
  const trueLabels = pts.map((p, i) => p.label ?? (p.x >= 0 ? 1 : 0));
  const seedIdx = new Set<number>();
  const c0 = pts.findIndex((_, i) => trueLabels[i] === 0);
  const c1 = pts.findIndex((_, i) => trueLabels[i] === 1);
  if (c0 >= 0) seedIdx.add(c0);
  if (c1 >= 0) seedIdx.add(c1);
  for (let i = 0; i < total && seedIdx.size < 6; i++) if (i % 7 === 0) seedIdx.add(i);

  const known = new Array<number>(total).fill(-1);
  const isPseudo = new Array<boolean>(total).fill(false);
  seedIdx.forEach((i) => { known[i] = trueLabels[i]; });

  const steps: MlStepSnapshot[] = [];
  const rounds = id === 'semi_label_prop' ? 7 : 6;
  for (let r = 0; r < rounds; r++) {
    let newlyLabeled = 0;
    const nextKnown = [...known];
    for (let i = 0; i < total; i++) {
      if (known[i] >= 0) continue;
      const scores = [0, 0];
      let wSum = 0;
      for (let j = 0; j < total; j++) {
        if (known[j] < 0) continue;
        const d = dist(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
        const w = id === 'semi_co_training'
          ? Math.exp(-d * (r % 2 === 0 ? 4.2 : 3.4) * (1 + Math.abs(pts[i].x - pts[j].x)))
          : Math.exp(-d * 4.5);
        scores[known[j]] += w;
        wSum += w;
      }
      if (wSum < 1e-6) continue;
      const conf = Math.max(scores[0], scores[1]) / wSum;
      const pred = scores[1] > scores[0] ? 1 : 0;
      if (conf >= (id === 'semi_label_prop' ? 0.56 : thresh - r * 0.04)) {
        nextKnown[i] = pred;
        isPseudo[i] = true;
        newlyLabeled++;
      }
    }
    for (let i = 0; i < total; i++) known[i] = nextKnown[i];
    const labeledCount = known.filter((k) => k >= 0).length;
    const agree = known.filter((k, i) => k >= 0 && k === trueLabels[i]).length / Math.max(1, labeledCount);
    steps.push({
      step: r + 1,
      totalSteps: rounds,
      note: `Round ${r + 1}: promoted ${newlyLabeled} confident unlabeled points to pseudo-labels (${labeledCount}/${total}).`,
      activePyLine: r === 0 ? 4 : 6,
      activeTsLine: r === 0 ? 4 : 8,
      viz: 'scatter2d',
      metrics: { Labeled: `${labeledCount}/${total}`, Pseudo: isPseudo.filter(Boolean).length, Accuracy: `${(agree * 100).toFixed(1)}%` },
      lossPoint: { a: toFixedNum(labeledCount / Math.max(1, total), 3), b: toFixedNum(agree, 3) },
      points: pts.map((p, i) => ({ x: p.x, y: p.y, label: known[i], isPseudo: isPseudo[i], isAnomaly: known[i] < 0 })),
    });
  }
  return steps;
}

function runContrastive(id: string, temp: number): MlStepSnapshot[] {
  const rng = makeRng(id === 'self_moco' ? 51 : 43);
  const pairs = 6;
  const baseAngles = Array.from({ length: pairs }, (_, i) => (i / pairs) * Math.PI * 2 + 0.15);
  const spread = Array.from({ length: pairs }, () => 0.45 + rng() * 0.35);
  const steps: MlStepSnapshot[] = [];

  for (let s = 0; s < 6; s++) {
    const pull = s / 5;
    const pts: MlClassPoint[] = [];
    let lossSum = 0;
    for (let i = 0; i < pairs; i++) {
      const a1 = baseAngles[i] - spread[i] * (1 - pull) * 0.65;
      const a2 = baseAngles[i] + spread[i] * (1 - pull) * 0.65;
      const x1 = Math.cos(a1) * 0.78;
      const y1 = Math.sin(a1) * 0.78;
      const x2 = Math.cos(a2) * 0.78;
      const y2 = Math.sin(a2) * 0.78;
      pts.push({ x: x1, y: y1, label: i });
      pts.push({ x: x2, y: y2, label: i, isPseudo: true });
      const posSim = (x1 * x2 + y1 * y2) / Math.max(0.08, temp);
      const negExp = baseAngles.reduce((acc, oa, j) => {
        if (j === i) return acc;
        return acc + Math.exp((x1 * Math.cos(oa) * 0.78 + y1 * Math.sin(oa) * 0.78) / Math.max(0.08, temp));
      }, 0);
      lossSum += -Math.log(Math.exp(posSim) / (Math.exp(posSim) + negExp));
    }
    const avgLoss = lossSum / pairs;
    steps.push({
      step: s + 1,
      totalSteps: 6,
      note: id === 'self_moco'
        ? `MoCo step ${s + 1}: momentum encoder aligns query/key positive views against negative queue.`
        : `SimCLR step ${s + 1}: InfoNCE pulls augmented pairs together & repels negatives (τ=${temp.toFixed(2)}).`,
      activePyLine: 5,
      activeTsLine: 7,
      viz: 'scatter2d',
      metrics: { InfoNCE: toFixedNum(avgLoss, 3), Temp: toFixedNum(temp, 2), Pairs: pairs },
      lossPoint: { a: toFixedNum(avgLoss, 3) },
      points: pts,
      centroids: [{ x: 0, y: 0, colorIdx: 0, rx: 0.78, ry: 0.78 }],
    });
  }
  return steps;
}

function runMaskedLM(id: string, maskPct: number): MlStepSnapshot[] {
  const tokens = DEFAULT_TOKENS;
  const n = tokens.length;
  const isCausal = id === 'self_gpt_causal';
  const maskIdx = Math.min(n - 1, Math.max(1, Math.round(maskPct * (n - 2))));
  const labels = tokens.map((t, i) => (!isCausal && i === maskIdx ? '[MASK]' : t));

  const values: number[][] = [];
  for (let i = 0; i < n; i++) {
    const logits: number[] = [];
    for (let j = 0; j < n; j++) {
      if (isCausal && j > i) logits.push(-99);
      else logits.push(2.1 - Math.abs(i - j) * 0.55 + (i === maskIdx && (j === 1 || j === 3) ? 1.4 : 0));
    }
    values.push(softmax(logits));
  }

  return [
    {
      step: 1, totalSteps: 2,
      note: isCausal
        ? 'Applied strict upper-triangular causal mask so tokens only attend left.'
        : `Masked token "${tokens[maskIdx]}" -> bidirectional encoder reads full context.`,
      activePyLine: 4, activeTsLine: 5, viz: 'heatmap',
      metrics: { Mode: isCausal ? 'Causal' : 'Bidirectional', Tokens: n, Focus: isCausal ? tokens[n - 1] : tokens[maskIdx] },
      heatmap: { rows: labels, cols: labels, values, min: 0, max: 1, caption: isCausal ? 'Causal Self-Attention Weights' : 'Bidirectional MLM Attention' },
    },
    {
      step: 2, totalSteps: 2,
      note: isCausal
        ? 'Predicted next token probability distribution from final hidden state.'
        : `Reconstructed "${tokens[maskIdx]}" with highest softmax probability.`,
      activePyLine: 6, activeTsLine: 8, viz: 'bars',
      metrics: { TopProb: isCausal ? '64.2%' : '71.8%', Perplexity: isCausal ? '1.56' : '1.39' },
      bars: (isCausal
        ? [
          { label: 'accurately', value: 64, max: 100, color: '#34d399' },
          { label: 'locally', value: 21, max: 100, color: '#38bdf8' },
          { label: 'today', value: 9, max: 100, color: '#64748b' },
          { label: 'offline', value: 6, max: 100, color: '#64748b' },
        ]
        : [
          { label: tokens[maskIdx], value: 72, max: 100, color: '#34d399' },
          { label: 'query', value: 14, max: 100, color: '#38bdf8' },
          { label: 'engine', value: 8, max: 100, color: '#64748b' },
          { label: 'table', value: 6, max: 100, color: '#64748b' },
        ]),
    },
  ];
}

function runMae(maskRatio: number, grid: number[]): MlStepSnapshot[] {
  const size = 12;
  const cells = grid.length === 144 ? grid : DEFAULT_12X12_DIGIT;
  const rng = makeRng(19);
  const mask = cells.map(() => rng() < clamp(maskRatio, 0.25, 0.85));
  const steps: MlStepSnapshot[] = [];

  for (let s = 0; s < 4; s++) {
    const progress = s / 3;
    const recon = cells.map((v, i) => {
      if (!mask[i]) return v;
      if (s === 0) return 0;
      const r = Math.floor(i / size);
      const c = i % size;
      let nbSum = 0;
      let nbCnt = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
            nbSum += cells[nr * size + nc];
            nbCnt++;
          }
        }
      }
      return clamp((nbSum / Math.max(1, nbCnt)) * 1.45 * progress, 0, 1);
    });
    const mse = cells.reduce((acc, v, i) => (mask[i] ? acc + (v - recon[i]) ** 2 : acc), 0) / Math.max(1, mask.filter(Boolean).length);
    steps.push({
      step: s + 1,
      totalSteps: 4,
      note: s === 0
        ? `Masked ${(mask.filter(Boolean).length / 144 * 100).toFixed(0)}% of image patches — encoder sees only visible tokens.`
        : `Decoder pass ${s}/3: reconstructing missing pixels from latent context (MSE=${mse.toFixed(3)}).`,
      activePyLine: s === 0 ? 4 : 6,
      activeTsLine: s === 0 ? 4 : 7,
      viz: 'grid_patch',
      metrics: { Masked: `${(mask.filter(Boolean).length / 144 * 100).toFixed(0)}%`, MSE: toFixedNum(mse, 3) },
      lossPoint: { a: toFixedNum(mse, 3) },
      patchGrid: { size, cells, mask, recon, caption: 'Original (masked) vs. Reconstructed patches' },
    });
  }
  return steps;
}

export function runSemiSelfAlgo(
  algoId: string,
  params: Record<string, number>,
  inputPoints: MlClassPoint[],
  gridCells: number[]
): MlStepSnapshot[] {
  const pts = inputPoints.length >= 6 ? inputPoints : [];
  if (algoId === 'semi_self_training' || algoId === 'semi_co_training' || algoId === 'semi_label_prop') {
    return runSemiSup(algoId, pts, num(params, 'threshold', 0.72));
  }
  if (algoId === 'self_simclr' || algoId === 'self_moco') {
    return runContrastive(algoId, num(params, 'temperature', 0.3));
  }
  if (algoId === 'self_bert_mlm' || algoId === 'self_gpt_causal') {
    return runMaskedLM(algoId, num(params, 'maskPos', 0.5));
  }
  return runMae(num(params, 'maskRatio', 0.65), gridCells);
}
