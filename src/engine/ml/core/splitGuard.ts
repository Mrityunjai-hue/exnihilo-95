/**
 * src/engine/ml/core/splitGuard.ts — Anti-Overfitting, Anti-Leakage & Reality-Check Core
 *
 * Shared guardrails used across CV & NLP Studio modules:
 *  - Perceptual 64-bit dHash burst-frame detection & Hamming distance
 *  - Laplacian variance sharpness / blur scoring
 *  - Group-aware stratified Train / Val / Test splitter (zero cross-split leakage!)
 *  - Validation temperature scaling calibration
 *  - Out-of-distribution (OOD) distance & abstention check
 *  - Automated plain-English RealityCheck warnings
 */

export interface ImageQualityInfo {
  dhash: string; // 16-char hex representing 64-bit hash
  sharpness: number; // Laplacian variance (>80 sharp, 30-80 soft, <30 blurry)
  blurLabel: 'sharp' | 'soft' | 'blurry';
}

export interface BurstGroupSummary {
  groupIds: number[];
  uniqueCount: number;
  duplicateCount: number;
  duplicateRatio: number;
  duplicateFlags: boolean[];
}

export interface GroupSplitResult {
  trainIdx: number[];
  valIdx: number[];
  testIdx: number[];
  uniqueTrainGroups: number;
  uniqueValGroups: number;
  uniqueTestGroups: number;
  insufficientTestData: boolean;
}

export interface RealityCheck {
  code:
    | 'DUPLICATE_BURST'
    | 'OVERFITTING_GAP'
    | 'CLASS_IMBALANCE'
    | 'SMALL_TEST_SET'
    | 'BACKGROUND_BIASED_FEATURES'
    | 'POOR_BLURRY_SAMPLES'
    | 'UNSEEN_VOCAB';
  severity: 'warn' | 'info';
  message: string;
}

/** Fast 9×8 grayscale difference hash encoded as 16-char hex (safe in JSON & older browsers). */
export function computeDHash64(rgba: Uint8ClampedArray, width: number, height: number): string {
  const cols = 9;
  const rows = 8;
  const lum = (x: number, y: number) => {
    const sx = Math.min(width - 1, Math.max(0, Math.floor((x / cols) * width)));
    const sy = Math.min(height - 1, Math.max(0, Math.floor((y / rows) * height)));
    const i = (sy * width + sx) * 4;
    return 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  };
  let hex = '';
  let nibble = 0;
  let bitPos = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const bit = lum(x, y) > lum(x + 1, y) ? 1 : 0;
      nibble = (nibble << 1) | bit;
      bitPos++;
      if (bitPos === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bitPos = 0;
      }
    }
  }
  return hex;
}

const POPCOUNT_4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function hammingDistanceHex64(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let dist = Math.abs(a.length - b.length) * 4;
  for (let i = 0; i < len; i++) {
    const x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    dist += POPCOUNT_4[x & 0xf];
  }
  return dist;
}

/** Real discrete Laplacian variance blur detector (higher = sharper). */
export function computeLaplacianSharpness(rgba: Uint8ClampedArray, width: number, height: number): { sharpness: number; blurLabel: 'sharp' | 'soft' | 'blurry' } {
  if (width < 3 || height < 3) return { sharpness: 0, blurLabel: 'blurry' };
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = -4 * gray[i] + gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  const mean = sum / Math.max(1, count);
  const sharpness = Math.max(0, sumSq / Math.max(1, count) - mean * mean);
  const blurLabel = sharpness >= 120 ? 'sharp' : sharpness >= 40 ? 'soft' : 'blurry';
  return { sharpness, blurLabel };
}

/** Clusters near-identical burst frames using union-find over dHash64 Hamming distance. */
export function groupImageBurstDuplicates(dhashes: string[], maxHamming = 6): BurstGroupSummary {
  const n = dhashes.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let i = 0; i < n; i++) {
    if (!dhashes[i]) continue;
    for (let j = i + 1; j < n; j++) {
      if (!dhashes[j]) continue;
      if (hammingDistanceHex64(dhashes[i], dhashes[j]) <= maxHamming) unite(i, j);
    }
  }
  const seen = new Map<number, number>();
  const groupIds: number[] = [];
  const duplicateFlags: boolean[] = [];
  let nextId = 0;
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!seen.has(root)) {
      seen.set(root, nextId++);
      duplicateFlags.push(false);
    } else {
      duplicateFlags.push(true);
    }
    groupIds.push(seen.get(root)!);
  }
  const uniqueCount = seen.size;
  const duplicateCount = Math.max(0, n - uniqueCount);
  return {
    groupIds,
    uniqueCount,
    duplicateCount,
    duplicateRatio: n > 0 ? duplicateCount / n : 0,
    duplicateFlags,
  };
}

/** Strict group-aware stratified Train / Val / Test splitter (zero leakage across identical groups!). */
export function stratifiedGroupSplit(
  labels: number[],
  groupIds: number[],
  trainRatio = 0.7,
  valRatio = 0.15,
  seed = 42
): GroupSplitResult {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  // Map each group to its majority label and member indices
  const groups = new Map<number, { indices: number[]; label: number }>();
  for (let i = 0; i < labels.length; i++) {
    const gid = groupIds[i] ?? i;
    const g = groups.get(gid) ?? { indices: [], label: labels[i] };
    g.indices.push(i);
    groups.set(gid, g);
  }

  const byLabel = new Map<number, number[]>();
  for (const [gid, g] of groups.entries()) {
    const list = byLabel.get(g.label) ?? [];
    list.push(gid);
    byLabel.set(g.label, list);
  }

  const trainIdx: number[] = [];
  const valIdx: number[] = [];
  const testIdx: number[] = [];
  let uniqueTrainGroups = 0;
  let uniqueValGroups = 0;
  let uniqueTestGroups = 0;
  let insufficientTestData = false;

  for (const gids of byLabel.values()) {
    const shuffled = [...gids];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const gCount = shuffled.length;
    if (gCount < 6) insufficientTestData = true;

    let nVal = gCount >= 4 ? Math.max(1, Math.round(gCount * valRatio)) : 0;
    let nTest = gCount >= 3 ? Math.max(1, Math.round(gCount * (1 - trainRatio - valRatio))) : 0;
    if (nVal + nTest >= gCount) {
      nVal = gCount >= 3 ? 1 : 0;
      nTest = gCount >= 2 ? 1 : 0;
    }
    for (let i = 0; i < gCount; i++) {
      const members = groups.get(shuffled[i])!.indices;
      if (i < nTest) {
        testIdx.push(...members);
        uniqueTestGroups++;
      } else if (i < nTest + nVal) {
        valIdx.push(...members);
        uniqueValGroups++;
      } else {
        trainIdx.push(...members);
        uniqueTrainGroups++;
      }
    }
  }

  return {
    trainIdx,
    valIdx,
    testIdx,
    uniqueTrainGroups,
    uniqueValGroups,
    uniqueTestGroups,
    insufficientTestData,
  };
}

function softmax(logits: number[]): number[] {
  const m = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-30, Math.min(30, v - m))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/** Optimizes temperature scalar T > 0 on validation logits to curb overconfident wrong predictions. */
export function fitTemperatureScaling(valLogits: number[][], valLabels: number[]): number {
  if (valLogits.length < 4) return 1.0;
  let bestT = 1.0;
  let bestNll = Infinity;
  for (let t = 0.5; t <= 4.0; t += 0.1) {
    let nll = 0;
    for (let i = 0; i < valLogits.length; i++) {
      const p = softmax(valLogits[i].map((z) => z / t));
      nll -= Math.log(Math.max(1e-7, p[valLabels[i]] ?? 1e-7));
    }
    if (nll < bestNll) {
      bestNll = nll;
      bestT = t;
    }
  }
  return Math.round(bestT * 100) / 100;
}

export function applyTemperature(logits: number[], T = 1.0): number[] {
  const safeT = Math.max(0.25, T);
  return softmax(logits.map((z) => z / safeT));
}

/** Checks both probability confidence abstention AND distance-based out-of-distribution (OOD). */
export function checkOodAndAbstain(
  probs: number[],
  minDist: number,
  meanDist: number,
  stdDist: number,
  abstentionThreshold = 0.6
): { topProb: number; topIdx: number; isUncertain: boolean; isOod: boolean } {
  const topIdx = probs.indexOf(Math.max(...probs, 0));
  const topProb = probs[topIdx] ?? 0;
  const oodCutoff = meanDist + Math.max(0.18, 2.5 * stdDist);
  const isOod = Number.isFinite(minDist) && meanDist > 0 && minDist > oodCutoff;
  return {
    topProb,
    topIdx,
    isUncertain: topProb < abstentionThreshold,
    isOod,
  };
}

/** Builds honest, plain-English Reality Check warnings surfaced inside Under the hood. */
export function buildRealityChecks(params: {
  classStats: Array<{ name: string; total: number; unique: number; blurryCount?: number }>;
  trainAcc?: number;
  valAcc?: number;
  testUniqueCount: number;
  isRawPixelBaseline?: boolean;
}): RealityCheck[] {
  const warnings: RealityCheck[] = [];
  for (const c of params.classStats) {
    const dup = c.total - c.unique;
    if (c.total >= 6 && dup / c.total >= 0.35) {
      warnings.push({
        code: 'DUPLICATE_BURST',
        severity: 'warn',
        message: `${dup} of ${c.total} images in "${c.name}" look nearly identical (only ${c.unique} unique angles). Move the object, angle, distance & background so the model generalizes.`,
      });
    }
    if (c.blurryCount && c.total >= 4 && c.blurryCount / c.total >= 0.3) {
      warnings.push({
        code: 'POOR_BLURRY_SAMPLES',
        severity: 'info',
        message: `${c.blurryCount}/${c.total} samples in "${c.name}" look blurry (low edge sharpness) — hold steady or add light.`,
      });
    }
  }
  const active = params.classStats.filter((c) => c.unique > 0);
  if (active.length >= 2) {
    const counts = active.map((c) => c.unique);
    const ratio = Math.max(...counts) / Math.max(1, Math.min(...counts));
    if (ratio >= 2.5) {
      warnings.push({
        code: 'CLASS_IMBALANCE',
        severity: 'warn',
        message: `Class imbalance detected (${ratio.toFixed(1)}× unique-sample ratio). Balanced class weights were applied automatically.`,
      });
    }
  }
  if (params.trainAcc !== undefined && params.valAcc !== undefined && params.trainAcc - params.valAcc > 0.15) {
    warnings.push({
      code: 'OVERFITTING_GAP',
      severity: 'warn',
      message: `Overfitting detected: Train ${(params.trainAcc * 100).toFixed(0)}% vs Val ${(params.valAcc * 100).toFixed(0)}% (+${Math.round((params.trainAcc - params.valAcc) * 100)} pt gap). Add more varied samples or raise L2 regularization.`,
    });
  }
  if (params.testUniqueCount < 8) {
    warnings.push({
      code: 'SMALL_TEST_SET',
      severity: 'warn',
      message: `Tiny held-out test split (${params.testUniqueCount} unique groups) — treat percentages cautiously until you add more varied examples.`,
    });
  }
  if (params.isRawPixelBaseline) {
    warnings.push({
      code: 'BACKGROUND_BIASED_FEATURES',
      severity: 'warn',
      message: 'Fast Color/Edge Baseline (0 MB) encodes room background & lighting — holding an object in front of your face can still match the background class. Use Center-Crop + varied backgrounds (or semantic MobileNetV2 embeddings).',
    });
  }
  return warnings;
}
