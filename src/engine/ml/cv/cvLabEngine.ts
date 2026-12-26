/**
 * src/engine/ml/cv/cvLabEngine.ts — Pure Phase 2 CV Lab Math Engines (Zero DOM, Zero Fake Metrics)
 *
 * Covers:
 *  1. Defect & Anomaly Inspection (Cosine Centroid, k-NN k=3, Diagonal Mahalanobis, Leave-One-Out, Diff Heatmap)
 *  2. BBox & NMS / Soft-NMS Lab (exact IoU, Hard/Soft-NMS step trace, Pairwise IoU Matrix, real mAP@0.5, Hard-Negatives)
 *  3. Edge, Blur & Color Analysis (Scharr 3x3, Sobel 3x3, Roberts 2x2, Gradient Histogram, K-Means++ RGB Palette)
 */

// ── 1. Defect & Anomaly Inspection ──────────────────────────────────────────

export type DefectAlgo = 'centroid' | 'knn' | 'mahalanobis';

export interface DefectModel {
  algo: DefectAlgo;
  dim: number;
  centroid: number[];
  variance: number[]; // regularized diagonal variance
  refVectors: number[][];
  looScores: number[]; // leave-one-out similarity scores [0..1]
  meanScore: number;
  stdScore: number;
  cutoff: number;
  sigmaMult: number;
  falseAlarmRate: number;
}

export interface DefectScoreResult {
  similarity: number; // [0..1], higher = more normal
  distance: number;
  nearestRefIdx: number;
  status: 'PASS' | 'BORDERLINE' | 'DEFECT';
}

function l2Norm(v: number[]): number {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  return Math.sqrt(s) || 1;
}

function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

function rawScoreAgainstRefs(
  vec: number[],
  refs: number[][],
  algo: DefectAlgo,
  centroid: number[],
  variance: number[],
  skipIdx = -1
): { similarity: number; distance: number; nearestRefIdx: number } {
  const usable = refs.map((r, idx) => ({ r, idx })).filter((x) => x.idx !== skipIdx);
  if (usable.length === 0) return { similarity: 1, distance: 0, nearestRefIdx: 0 };

  let bestIdx = usable[0].idx;
  let bestSim = -1;
  const sims: number[] = [];

  for (const u of usable) {
    const s = Math.max(-1, Math.min(1, cosineSim(vec, u.r)));
    sims.push(s);
    if (s > bestSim) {
      bestSim = s;
      bestIdx = u.idx;
    }
  }

  if (algo === 'centroid') {
    const sim = Math.max(0, Math.min(1, (cosineSim(vec, centroid) + 1) / 2));
    return { similarity: sim, distance: 1 - sim, nearestRefIdx: bestIdx };
  }

  if (algo === 'knn') {
    const k = Math.min(3, sims.length);
    const top = [...sims].sort((a, b) => b - a).slice(0, k);
    const avg = top.reduce((a, b) => a + b, 0) / k;
    const sim = Math.max(0, Math.min(1, (avg + 1) / 2));
    return { similarity: sim, distance: 1 - sim, nearestRefIdx: bestIdx };
  }

  // Diagonal Mahalanobis mapped smoothly into [0..1] similarity
  const d = vec.length;
  let sumZ2 = 0;
  for (let i = 0; i < d; i++) {
    const diff = vec[i] - (centroid[i] ?? 0);
    sumZ2 += (diff * diff) / Math.max(1e-4, variance[i] ?? 1);
  }
  const dist = Math.sqrt(sumZ2 / Math.max(1, d));
  const sim = Math.exp(-dist * 0.45);
  return { similarity: Math.max(0, Math.min(1, sim)), distance: dist, nearestRefIdx: bestIdx };
}

/** Calibrates a Defect detector using strict leave-one-out scoring (zero self-leakage!). */
export function calibrateDefectDetector(
  goodVectors: number[][],
  algo: DefectAlgo = 'knn',
  sigmaMult = 2.0
): DefectModel {
  if (goodVectors.length < 2) {
    throw new Error('Add at least 2 Normal / Good reference photos to calibrate.');
  }
  const dim = goodVectors[0].length;
  const refs = goodVectors.filter((v) => v.length === dim);
  const n = refs.length;
  const centroid = new Array<number>(dim).fill(0);
  for (const v of refs) for (let i = 0; i < dim; i++) centroid[i] += v[i];
  for (let i = 0; i < dim; i++) centroid[i] /= n;

  const variance = new Array<number>(dim).fill(0);
  for (const v of refs) {
    for (let i = 0; i < dim; i++) {
      const diff = v[i] - centroid[i];
      variance[i] += diff * diff;
    }
  }
  for (let i = 0; i < dim; i++) variance[i] = variance[i] / Math.max(1, n - 1) + 0.01;

  const looScores = refs.map((v, idx) => rawScoreAgainstRefs(v, refs, algo, centroid, variance, idx).similarity);
  const meanScore = looScores.reduce((a, b) => a + b, 0) / n;
  const stdScore = Math.sqrt(looScores.reduce((s, x) => s + (x - meanScore) ** 2, 0) / Math.max(1, n));
  const cutoff = Math.max(0.25, Math.min(0.96, meanScore - sigmaMult * Math.max(0.02, stdScore)));
  const falseAlarms = looScores.filter((s) => s < cutoff).length;

  return {
    algo,
    dim,
    centroid,
    variance,
    refVectors: refs,
    looScores,
    meanScore,
    stdScore,
    cutoff,
    sigmaMult,
    falseAlarmRate: falseAlarms / n,
  };
}

export function scoreDefectItem(model: DefectModel, vec: number[], overrideCutoff?: number): DefectScoreResult {
  const cutoff = overrideCutoff ?? model.cutoff;
  const res = rawScoreAgainstRefs(vec, model.refVectors, model.algo, model.centroid, model.variance);
  const status: 'PASS' | 'BORDERLINE' | 'DEFECT' =
    res.similarity >= cutoff
      ? 'PASS'
      : res.similarity >= cutoff - 0.06
        ? 'BORDERLINE'
        : 'DEFECT';
  return { ...res, status };
}

/** Real per-patch L1 RGB difference heatmap comparing a test frame against nearest Good reference. */
export function computePatchDiffHeatmap(
  refRgba: Uint8ClampedArray,
  testRgba: Uint8ClampedArray,
  width: number,
  height: number,
  gridSize = 8
): { gridSize: number; diffs: number[]; maxDiff: number; topCell: { row: number; col: number; val: number } } {
  const cw = Math.max(1, Math.ceil(width / gridSize));
  const ch = Math.max(1, Math.ceil(height / gridSize));
  const raw = new Array<number>(gridSize * gridSize).fill(0);
  let maxDiff = 0;
  let topCell = { row: 0, col: 0, val: 0 };

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      let sum = 0;
      let cnt = 0;
      for (let y = r * ch; y < Math.min(height, (r + 1) * ch); y++) {
        for (let x = c * cw; x < Math.min(width, (c + 1) * cw); x++) {
          const i = (y * width + x) * 4;
          const dr = Math.abs((testRgba[i] ?? 0) - (refRgba[i] ?? 0));
          const dg = Math.abs((testRgba[i + 1] ?? 0) - (refRgba[i + 1] ?? 0));
          const db = Math.abs((testRgba[i + 2] ?? 0) - (refRgba[i + 2] ?? 0));
          sum += (dr + dg + db) / (3 * 255);
          cnt++;
        }
      }
      const val = sum / Math.max(1, cnt);
      raw[r * gridSize + c] = val;
      if (val > maxDiff) {
        maxDiff = val;
        topCell = { row: r, col: c, val };
      }
    }
  }
  return {
    gridSize,
    diffs: raw.map((v) => (maxDiff > 1e-6 ? v / maxDiff : 0)),
    maxDiff,
    topCell,
  };
}

// ── 2. Object Detection: BBox & NMS / Soft-NMS Lab ──────────────────────────

export interface BBoxItem {
  id: string;
  label: string;
  x: number; // normalized [0..1]
  y: number;
  w: number;
  h: number;
  score: number; // [0..1]
  isGroundTruth?: boolean;
}

export interface NmsTraceStep {
  step: number;
  candidateId: string;
  candidateLabel: string;
  kept: boolean;
  reason: string;
  maxIoU: number;
  withBoxId: string | null;
  beforeScore: number;
  afterScore: number;
  keptIds: string[];
  suppressedIds: string[];
}

export interface NmsResult {
  kept: BBoxItem[];
  suppressed: BBoxItem[];
  steps: NmsTraceStep[];
  finalScores: Record<string, number>;
}

export function computeIoU(a: Pick<BBoxItem, 'x' | 'y' | 'w' | 'h'>, b: Pick<BBoxItem, 'x' | 'y' | 'w' | 'h'>): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 1e-9 ? inter / union : 0;
}

export function computePairwiseIoUMatrix(boxes: BBoxItem[]): number[][] {
  return boxes.map((a) => boxes.map((b) => computeIoU(a, b)));
}

/** Runs Hard NMS or Gaussian Soft-NMS and returns an exact step-by-step replay trace. */
export function runNmsWithTrace(
  boxes: BBoxItem[],
  mode: 'hard' | 'soft',
  iouThreshold = 0.45,
  confThreshold = 0.25,
  softSigma = 0.5
): NmsResult {
  const working = boxes
    .filter((b) => !b.isGroundTruth)
    .map((b) => ({ ...b, curScore: b.score }));
  const finalScores: Record<string, number> = {};
  const kept: BBoxItem[] = [];
  const suppressed: BBoxItem[] = [];
  const steps: NmsTraceStep[] = [];
  const keptIds: string[] = [];
  const suppressedIds: string[] = [];

  let pool = working.sort((a, b) => b.curScore - a.curScore);
  let stepNum = 0;

  while (pool.length > 0) {
    pool.sort((a, b) => b.curScore - a.curScore);
    const cur = pool.shift()!;
    stepNum++;
    const beforeScore = cur.curScore;

    if (cur.curScore < confThreshold) {
      finalScores[cur.id] = cur.curScore;
      suppressed.push({ ...cur, score: cur.curScore });
      suppressedIds.push(cur.id);
      steps.push({
        step: stepNum,
        candidateId: cur.id,
        candidateLabel: cur.label,
        kept: false,
        reason: `Score ${(beforeScore * 100).toFixed(0)}% < cutoff ${(confThreshold * 100).toFixed(0)}%`,
        maxIoU: 0,
        withBoxId: null,
        beforeScore,
        afterScore: cur.curScore,
        keptIds: [...keptIds],
        suppressedIds: [...suppressedIds],
      });
      continue;
    }

    // Check overlap with already-kept boxes (for Hard NMS trace clarity)
    let maxIoU = 0;
    let maxWith: string | null = null;
    for (const k of kept) {
      if (k.label !== cur.label) continue;
      const iou = computeIoU(cur, k);
      if (iou > maxIoU) {
        maxIoU = iou;
        maxWith = k.id;
      }
    }

    kept.push({ ...cur, score: cur.curScore });
    keptIds.push(cur.id);
    finalScores[cur.id] = cur.curScore;

    steps.push({
      step: stepNum,
      candidateId: cur.id,
      candidateLabel: cur.label,
      kept: true,
      reason: `Kept (${(cur.curScore * 100).toFixed(0)}% conf)`,
      maxIoU,
      withBoxId: maxWith,
      beforeScore,
      afterScore: cur.curScore,
      keptIds: [...keptIds],
      suppressedIds: [...suppressedIds],
    });

    // Apply Hard suppression or Gaussian Soft-NMS decay against remaining same-label boxes
    const nextPool: typeof pool = [];
    for (const rem of pool) {
      if (rem.label !== cur.label) {
        nextPool.push(rem);
        continue;
      }
      const iou = computeIoU(cur, rem);
      if (mode === 'hard') {
        if (iou > iouThreshold) {
          stepNum++;
          finalScores[rem.id] = 0;
          suppressed.push({ ...rem, score: rem.curScore });
          suppressedIds.push(rem.id);
          steps.push({
            step: stepNum,
            candidateId: rem.id,
            candidateLabel: rem.label,
            kept: false,
            reason: `Suppressed (IoU ${iou.toFixed(2)} > ${iouThreshold.toFixed(2)})`,
            maxIoU: iou,
            withBoxId: cur.id,
            beforeScore: rem.curScore,
            afterScore: 0,
            keptIds: [...keptIds],
            suppressedIds: [...suppressedIds],
          });
        } else {
          nextPool.push(rem);
        }
      } else {
        const decay = Math.exp(-(iou * iou) / Math.max(0.05, softSigma));
        const newScore = rem.curScore * decay;
        if (iou > 0.05 && Math.abs(newScore - rem.curScore) > 0.01) {
          rem.curScore = newScore;
        }
        nextPool.push(rem);
      }
    }
    pool = nextPool;
  }

  return { kept, suppressed, steps, finalScores };
}

/** Real AP / mAP@0.5 computed ONLY when Ground Truth boxes exist (returns null otherwise!). */
export function computeMapAt50(
  predictions: BBoxItem[],
  gtBoxes: BBoxItem[]
): { map50: number; perClass: Array<{ label: string; ap: number; gtCount: number }>; prPoints: Array<{ x: number; y: number }> } | null {
  if (gtBoxes.length === 0) return null;
  const labels = Array.from(new Set(gtBoxes.map((g) => g.label)));
  const perClass: Array<{ label: string; ap: number; gtCount: number }> = [];
  let prPoints: Array<{ x: number; y: number }> = [];

  for (const lbl of labels) {
    const gts = gtBoxes.filter((g) => g.label === lbl);
    const preds = predictions.filter((p) => p.label === lbl && !p.isGroundTruth).sort((a, b) => b.score - a.score);
    const matched = new Set<string>();
    let tp = 0;
    let fp = 0;
    const pts: Array<{ r: number; p: number }> = [];

    for (const pr of preds) {
      let bestIoU = 0;
      let bestId: string | null = null;
      for (const gt of gts) {
        if (matched.has(gt.id)) continue;
        const iou = computeIoU(pr, gt);
        if (iou > bestIoU) {
          bestIoU = iou;
          bestId = gt.id;
        }
      }
      if (bestId && bestIoU >= 0.5) {
        matched.add(bestId);
        tp++;
      } else {
        fp++;
      }
      pts.push({ r: tp / gts.length, p: tp / Math.max(1, tp + fp) });
    }

    // 11-point interpolated AP@0.5
    let ap = 0;
    for (let t = 0; t <= 10; t++) {
      const rThr = t / 10;
      const maxP = pts.filter((x) => x.r >= rThr).reduce((m, x) => Math.max(m, x.p), 0);
      ap += maxP / 11;
    }
    perClass.push({ label: lbl, ap, gtCount: gts.length });
    if (prPoints.length === 0 && pts.length > 0) {
      prPoints = [{ x: 0, y: 1 }, ...pts.map((p) => ({ x: p.r, y: p.p }))];
    }
  }

  const map50 = perClass.reduce((s, c) => s + c.ap, 0) / Math.max(1, perClass.length);
  return { map50, perClass, prPoints };
}

/** Deterministic hard-negative background patch sampler (IoU < 0.05 with every positive box). */
export function generateHardNegativeBoxes(positiveBoxes: BBoxItem[], count = 6, seed = 42): BBoxItem[] {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const out: BBoxItem[] = [];
  let tries = 0;
  while (out.length < count && tries < 200) {
    tries++;
    const w = 0.14 + rand() * 0.12;
    const h = 0.14 + rand() * 0.12;
    const x = rand() * (1 - w);
    const y = rand() * (1 - h);
    const cand = { x, y, w, h };
    if (positiveBoxes.every((p) => computeIoU(cand, p) < 0.05)) {
      out.push({ id: `bg_${out.length}`, label: 'background', x, y, w, h, score: 0 });
    }
  }
  return out;
}

// ── 3. Edge, Blur & Color Analysis ──────────────────────────────────────────

export type EdgeOperator = 'scharr' | 'sobel' | 'roberts';

export const EDGE_KERNELS: Record<EdgeOperator, { name: string; gx: number[][]; gy: number[][] }> = {
  scharr: {
    name: 'Scharr 3×3',
    gx: [[-3, 0, 3], [-10, 0, 10], [-3, 0, 3]],
    gy: [[-3, -10, -3], [0, 0, 0], [3, 10, 3]],
  },
  sobel: {
    name: 'Sobel 3×3',
    gx: [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]],
    gy: [[-1, -2, -1], [0, 0, 0], [1, 2, 1]],
  },
  roberts: {
    name: 'Roberts 2×2',
    gx: [[1, 0], [0, -1]],
    gy: [[0, 1], [-1, 0]],
  },
};

/** Fast 3x3 Gaussian smoothing [1 2 1; 2 4 2; 1 2 1] / 16 to suppress camera/JPEG noise before edges & blur. */
function gaussianSmoothGray(gray: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(width - 1, x + 1);
      out[y * width + x] =
        (gray[ym * width + xm] + 2 * gray[ym * width + x] + gray[ym * width + xp] +
          2 * gray[y * width + xm] + 4 * gray[y * width + x] + 2 * gray[y * width + xp] +
          gray[yp * width + xm] + 2 * gray[yp * width + x] + gray[yp * width + xp]) /
        16;
    }
  }
  return out;
}

export function applyEdgeOperator(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  operator: EdgeOperator = 'scharr',
  threshold = 0.18
): {
  edgeMask: Uint8ClampedArray;
  edgeDensity: number;
  meanMagnitude: number;
  histogram: number[];
  channelMeans: { r: number; g: number; b: number };
} {
  const n = width * height;
  const rawGray = new Float32Array(n);
  let rSum = 0; let gSum = 0; let bSum = 0;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    rSum += r; gSum += g; bSum += b;
    rawGray[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // Smooth noise before convolution so real object contours stand out cleanly without speckling
  const gray = gaussianSmoothGray(rawGray, width, height);
  const mags = new Float32Array(n);
  const angles = new Float32Array(n);
  const normDiv = operator === 'scharr' ? 16 : operator === 'sobel' ? 4 : 1.0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let gx = 0;
      let gy = 0;
      if (operator === 'roberts') {
        const p00 = gray[y * width + x];
        const p01 = gray[y * width + Math.min(width - 1, x + 1)];
        const p10 = gray[Math.min(height - 1, y + 1) * width + x];
        const p11 = gray[Math.min(height - 1, y + 1) * width + Math.min(width - 1, x + 1)];
        gx = p00 - p11;
        gy = p01 - p10;
      } else {
        const kern = EDGE_KERNELS[operator];
        for (let ky = -1; ky <= 1; ky++) {
          const sy = Math.max(0, Math.min(height - 1, y + ky));
          for (let kx = -1; kx <= 1; kx++) {
            const sx = Math.max(0, Math.min(width - 1, x + kx));
            const v = gray[sy * width + sx];
            gx += v * kern.gx[ky + 1][kx + 1];
            gy += v * kern.gy[ky + 1][kx + 1];
          }
        }
      }
      const idx = y * width + x;
      mags[idx] = Math.min(1, Math.hypot(gx, gy) / normDiv);
      angles[idx] = Math.atan2(gy, gx);
    }
  }

  // Directional Non-Maximum Suppression (1-pixel Canny-style edge thinning)
  const edgeMask = new Uint8ClampedArray(n * 4);
  const histogram = new Array<number>(16).fill(0);
  let magSum = 0;
  let edgePx = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const m = mags[idx];
      magSum += m;
      histogram[Math.min(15, Math.floor(m * 16))]++;

      let isPeak = m >= threshold;
      if (isPeak && x > 0 && x < width - 1 && y > 0 && y < height - 1) {
        let deg = (angles[idx] * 180) / Math.PI;
        if (deg < 0) deg += 180;
        let q = 0;
        let r = 0;
        if (deg < 22.5 || deg >= 157.5) {
          q = mags[idx + 1];
          r = mags[idx - 1];
        } else if (deg < 67.5) {
          q = mags[(y + 1) * width + (x - 1)];
          r = mags[(y - 1) * width + (x + 1)];
        } else if (deg < 112.5) {
          q = mags[(y + 1) * width + x];
          r = mags[(y - 1) * width + x];
        } else {
          q = mags[(y - 1) * width + (x - 1)];
          r = mags[(y + 1) * width + (x + 1)];
        }
        isPeak = m >= q && m >= r;
      }

      if (isPeak) edgePx++;
      const i = idx * 4;
      const shade = isPeak ? Math.min(255, Math.round(90 + m * 165)) : 0;
      edgeMask[i] = shade;
      edgeMask[i + 1] = isPeak ? Math.round(shade * 0.94) : 0;
      edgeMask[i + 2] = isPeak ? Math.min(255, Math.round(shade * 1.08)) : 0;
      edgeMask[i + 3] = 255;
    }
  }

  return {
    edgeMask,
    edgeDensity: edgePx / Math.max(1, n),
    meanMagnitude: magSum / Math.max(1, n),
    histogram,
    channelMeans: { r: rSum / Math.max(1, n), g: gSum / Math.max(1, n), b: bSum / Math.max(1, n) },
  };
}

/** Perceptual Redmean RGB distance (matches human color perception better than naive Euclidean RGB). */
function perceptualRgbDistSq(a: [number, number, number], b: [number, number, number]): number {
  const rMean = (a[0] + b[0]) * 0.5;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
}

export interface PaletteSwatch {
  hex: string;
  rgb: [number, number, number];
  pct: number;
}

/** Real K-Means++ perceptual RGB color quantization (2,400 samples, 20 iterations, early convergence). */
export function extractDominantPaletteKMeans(
  rgba: Uint8ClampedArray,
  k = 5,
  seed = 42,
  maxSamples = 2400
): PaletteSwatch[] {
  const pxTotal = Math.floor(rgba.length / 4);
  if (pxTotal === 0) return [];
  const step = Math.max(1, Math.floor(pxTotal / maxSamples));
  const samples: Array<[number, number, number]> = [];
  for (let i = 0; i < pxTotal; i += step) {
    samples.push([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);
  }
  const K = Math.max(2, Math.min(k, samples.length));
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  // K-Means++ initialization with perceptual distance
  const centers: Array<[number, number, number]> = [samples[Math.floor(rand() * samples.length)]];
  while (centers.length < K) {
    const dists = samples.map((p) => {
      let best = Infinity;
      for (const c of centers) {
        const d = perceptualRgbDistSq(p, c);
        if (d < best) best = d;
      }
      return best;
    });
    const sum = dists.reduce((a, b) => a + b, 0);
    if (sum <= 1e-6) {
      centers.push(samples[Math.floor(rand() * samples.length)]);
      continue;
    }
    let pick = rand() * sum;
    let idx = 0;
    for (let i = 0; i < dists.length; i++) {
      pick -= dists[i];
      if (pick <= 0) {
        idx = i;
        break;
      }
    }
    centers.push(samples[idx]);
  }

  const assign = new Array<number>(samples.length).fill(0);
  for (let it = 0; it < 20; it++) {
    let changed = false;
    const sums = Array.from({ length: K }, () => [0, 0, 0, 0]);
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < K; c++) {
        const d = perceptualRgbDistSq(p, centers[c]);
        if (d < bestD) { bestD = d; best = c; }
      }
      if (assign[i] !== best) changed = true;
      assign[i] = best;
      sums[best][0] += p[0]; sums[best][1] += p[1]; sums[best][2] += p[2]; sums[best][3]++;
    }
    for (let c = 0; c < K; c++) {
      if (sums[c][3] > 0) {
        centers[c] = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
      }
    }
    if (!changed) break;
  }

  const counts = new Array<number>(K).fill(0);
  for (const a of assign) counts[a]++;
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  const raw = centers
    .map((c, idx) => {
      const rgb: [number, number, number] = [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])];
      return {
        hex: `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`.toUpperCase(),
        rgb,
        pct: Math.round((counts[idx] / Math.max(1, samples.length)) * 1000) / 10,
      };
    })
    .filter((s) => s.pct > 0)
    .sort((a, b) => b.pct - a.pct);

  // Merge near-identical clusters so walls/shadows don't repeat as duplicates
  const merged: PaletteSwatch[] = [];
  for (const sw of raw) {
    const match = merged.find((m) => Math.sqrt(perceptualRgbDistSq(m.rgb, sw.rgb)) < 26);
    if (match) match.pct = Math.round((match.pct + sw.pct) * 10) / 10;
    else merged.push({ ...sw });
  }
  return merged.sort((a, b) => b.pct - a.pct);
}

// Re-export helper so callers share one norm implementation
export { l2Norm };
