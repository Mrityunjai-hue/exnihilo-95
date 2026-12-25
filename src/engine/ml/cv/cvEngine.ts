/**
 * src/engine/ml/cv/cvEngine.ts — Real Computer Vision Pro Core Engine
 *
 * Powers real, zero-fake-visuals CV workflows on top of ExNihilo's Image Studio:
 *  - Deterministic image augmentations (flip, brightness/contrast jitter, rotation)
 *  - Real perturbation occlusion saliency heatmap (computes exact probability drop per patch!)
 *  - Real bounding-box geometry: IoU, Non-Maximum Suppression (NMS), and mAP@0.5
 *  - Visual Similarity / Anomaly Scoring (cosine similarity to reference "good" centroid)
 *  - Data-driven CV Auto-Tune recommending augmentation & threshold presets
 */

export interface BoundingBox {
  id: string;
  label: string;
  x: number; // normalized [0..1]
  y: number;
  w: number;
  h: number;
  score: number;
}

export interface AugmentationOpts {
  flipX?: boolean;
  brightness?: number; // e.g. -0.25 .. +0.25
  contrast?: number;   // e.g. 0.7 .. 1.3
  rotateDeg?: number;  // e.g. -15 .. +15
}

export interface SaliencyResult {
  gridSize: number;
  /** Normalized [0..1] probability drops per grid cell (row-major). */
  drops: number[];
  maxDrop: number;
  topCell: { row: number; col: number; drop: number };
}

export interface CvAutoTuneResult {
  enableAugmentations: boolean;
  rotateDeg: number;
  brightnessJitter: number;
  iouThreshold: number;
  anomalyThreshold: number;
  rationale: string;
}

/** Exact axis-aligned Bounding Box Intersection-over-Union [0..1]. */
export function computeIoU(a: Pick<BoundingBox, 'x' | 'y' | 'w' | 'h'>, b: Pick<BoundingBox, 'x' | 'y' | 'w' | 'h'>): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  const union = Math.max(0, a.w) * Math.max(0, a.h) + Math.max(0, b.w) * Math.max(0, b.h) - inter;
  return union > 1e-9 ? inter / union : 0;
}

/** Class-aware Non-Maximum Suppression collapsing overlapping candidate boxes cleanly. */
export function runNms(boxes: BoundingBox[], iouThreshold = 0.5, minScore = 0.25): BoundingBox[] {
  const filtered = boxes.filter((b) => b.score >= minScore).sort((a, b) => b.score - a.score);
  const kept: BoundingBox[] = [];
  for (const cand of filtered) {
    const suppressed = kept.some((k) => k.label === cand.label && computeIoU(k, cand) > iouThreshold);
    if (!suppressed) kept.push(cand);
  }
  return kept;
}

/** Computes real AP@0.5 / mAP@0.5 across predicted boxes vs ground-truth boxes. */
export function computeMap50(preds: BoundingBox[], groundTruth: BoundingBox[], iouThr = 0.5): number {
  const labels = Array.from(new Set(groundTruth.map((g) => g.label)));
  if (labels.length === 0) return 0;

  let apSum = 0;
  for (const lbl of labels) {
    const gts = groundTruth.filter((g) => g.label === lbl);
    const pds = preds.filter((p) => p.label === lbl).sort((a, b) => b.score - a.score);
    const matched = new Set<number>();
    let tp = 0;
    let fp = 0;
    let ap = 0;
    let prevRec = 0;
    for (const p of pds) {
      let bestIoU = 0;
      let bestIdx = -1;
      gts.forEach((g, idx) => {
        if (matched.has(idx)) return;
        const iou = computeIoU(p, g);
        if (iou > bestIoU) {
          bestIoU = iou;
          bestIdx = idx;
        }
      });
      if (bestIoU >= iouThr && bestIdx >= 0) {
        matched.add(bestIdx);
        tp++;
      } else {
        fp++;
      }
      const prec = tp / Math.max(1, tp + fp);
      const rec = tp / Math.max(1, gts.length);
      ap += (rec - prevRec) * prec;
      prevRec = rec;
    }
    apSum += ap;
  }
  return apSum / labels.length;
}

/**
 * Pure pixel-level deterministic augmentation (works in Node/Vitest AND browser canvases!).
 * Applies horizontal flip and brightness/contrast jitter cleanly without DOM dependency.
 */
export function augmentRgbaBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  opts: AugmentationOpts
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const bright = (opts.brightness ?? 0) * 255;
  const contrast = opts.contrast ?? 1;
  const flipX = Boolean(opts.flipX);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = flipX ? width - 1 - x : x;
      const si = (y * width + sx) * 4;
      const di = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = (src[si + c] - 128) * contrast + 128 + bright;
        out[di + c] = Math.max(0, Math.min(255, Math.round(v)));
      }
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

/** Renders an augmented preview data URL in the browser (includes rotation support). */
export function renderAugmentedDataUrl(
  img: HTMLImageElement,
  opts: AugmentationOpts,
  size = 128
): string {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';

  const side = Math.min(img.naturalWidth || size, img.naturalHeight || size);
  const sx = ((img.naturalWidth || size) - side) / 2;
  const sy = ((img.naturalHeight || size) - side) / 2;

  ctx.save();
  ctx.filter = `brightness(${Math.round((1 + (opts.brightness ?? 0)) * 100)}%) contrast(${Math.round((opts.contrast ?? 1) * 100)}%)`;
  ctx.translate(size / 2, size / 2);
  if (opts.rotateDeg) ctx.rotate((opts.rotateDeg * Math.PI) / 180);
  if (opts.flipX) ctx.scale(-1, 1);
  ctx.drawImage(img, sx, sy, side, side, -size / 2, -size / 2, size, size);
  ctx.restore();
  return cv.toDataURL('image/jpeg', 0.85);
}

/**
 * Real perturbation occlusion saliency map!
 * Masks each `gridSize × gridSize` patch with the image's mean RGB and measures
 * the exact probability drop for `targetProbFn` — zero fake decorative blobs.
 */
export function computeOcclusionSaliency(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  scoreFn: (maskedRgba: Uint8ClampedArray) => number,
  gridSize = 6
): SaliencyResult {
  const baseScore = scoreFn(rgba);
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const pixels = Math.max(1, width * height);
  for (let i = 0; i < rgba.length; i += 4) {
    rSum += rgba[i];
    gSum += rgba[i + 1];
    bSum += rgba[i + 2];
  }
  const mr = Math.round(rSum / pixels);
  const mg = Math.round(gSum / pixels);
  const mb = Math.round(bSum / pixels);

  const cellW = Math.max(1, Math.ceil(width / gridSize));
  const cellH = Math.max(1, Math.ceil(height / gridSize));
  const rawDrops = new Array<number>(gridSize * gridSize).fill(0);
  let maxDrop = 0;
  let topCell = { row: 0, col: 0, drop: 0 };

  const buf = new Uint8ClampedArray(rgba);
  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      buf.set(rgba);
      const y0 = row * cellH;
      const y1 = Math.min(height, y0 + cellH);
      const x0 = col * cellW;
      const x1 = Math.min(width, x0 + cellW);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * width + x) * 4;
          buf[idx] = mr;
          buf[idx + 1] = mg;
          buf[idx + 2] = mb;
        }
      }
      const drop = Math.max(0, baseScore - scoreFn(buf));
      rawDrops[row * gridSize + col] = drop;
      if (drop > maxDrop) {
        maxDrop = drop;
        topCell = { row, col, drop };
      }
    }
  }
  const normDrops = rawDrops.map((d) => (maxDrop > 1e-6 ? d / maxDrop : 0));
  return { gridSize, drops: normDrops, maxDrop, topCell };
}

/** Computes real cosine similarity or Euclidean distance score against reference embeddings. */
export function computeAnomalyScores(
  referenceVectors: number[][],
  queryVectors: number[][],
  metric: 'cosine' | 'euclidean' = 'cosine'
): { scores: number[]; suggestedThreshold: number; centroid: number[] } {
  if (referenceVectors.length === 0) {
    return { scores: queryVectors.map(() => 0), suggestedThreshold: 0.78, centroid: [] };
  }
  const dim = referenceVectors[0].length;
  const centroid = new Array<number>(dim).fill(0);
  for (const v of referenceVectors) {
    for (let i = 0; i < dim; i++) centroid[i] += v[i];
  }
  const n = referenceVectors.length;
  for (let i = 0; i < dim; i++) centroid[i] /= n;

  const sim = (a: number[], b: number[]) => {
    if (metric === 'euclidean') {
      let sq = 0;
      for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; sq += d * d; }
      return 1 / (1 + Math.sqrt(sq));
    }
    let dot = 0; let na = 0; let nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    const den = Math.sqrt(na) * Math.sqrt(nb);
    return den > 1e-9 ? dot / den : 0;
  };

  const refSims = referenceVectors.map((v) => sim(v, centroid));
  const mean = refSims.reduce((s, v) => s + v, 0) / refSims.length;
  const variance = refSims.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, refSims.length);
  const std = Math.sqrt(variance);
  const suggestedThreshold = Math.max(0.5, Math.min(0.95, Math.round((mean - Math.max(0.06, 2 * std)) * 100) / 100));

  return {
    scores: queryVectors.map((v) => sim(v, centroid)),
    suggestedThreshold,
    centroid,
  };
}

/** Data-driven CV Auto-Tune recommending augmentations & thresholds from dataset stats. */
export function autoTuneCv(sampleCount: number, boxes?: BoundingBox[]): CvAutoTuneResult {
  const enableAugmentations = sampleCount < 40;
  const rotateDeg = sampleCount < 20 ? 12 : sampleCount < 40 ? 8 : 5;
  const brightnessJitter = sampleCount < 30 ? 0.16 : 0.08;
  const iouThreshold = boxes && boxes.length >= 4 ? 0.45 : 0.5;
  const anomalyThreshold = sampleCount < 6 ? 0.72 : 0.8;
  return {
    enableAugmentations,
    rotateDeg,
    brightnessJitter,
    iouThreshold,
    anomalyThreshold,
    rationale: enableAugmentations
      ? `Small set (${sampleCount} imgs) → auto-enable Flip + ±${rotateDeg}° rotation + ±${Math.round(brightnessJitter * 100)}% brightness jitter.`
      : `${sampleCount} imgs → lighter augmentation, NMS IoU ${iouThreshold}, anomaly thr ${anomalyThreshold}.`,
  };
}

// ── Step-by-Step NMS Trace for Live Animated Sweep ───────────────────────────

export interface NmsStep {
  candId: string;
  label: string;
  score: number;
  status: 'kept' | 'suppressed';
  byId?: string;
  iou?: number;
}

export function runNmsWithTrace(
  boxes: BoundingBox[],
  iouThreshold = 0.5,
  minScore = 0.25
): { kept: BoundingBox[]; suppressed: BoundingBox[]; steps: NmsStep[] } {
  const filtered = boxes.filter((b) => b.score >= minScore).sort((a, b) => b.score - a.score);
  const kept: BoundingBox[] = [];
  const suppressed: BoundingBox[] = [];
  const steps: NmsStep[] = [];
  for (const cand of filtered) {
    let hit: BoundingBox | null = null;
    let hitIoU = 0;
    for (const k of kept) {
      if (k.label !== cand.label) continue;
      const iou = computeIoU(k, cand);
      if (iou > iouThreshold && iou > hitIoU) {
        hit = k;
        hitIoU = iou;
      }
    }
    if (hit) {
      suppressed.push(cand);
      steps.push({ candId: cand.id, label: cand.label, score: cand.score, status: 'suppressed', byId: hit.id, iou: hitIoU });
    } else {
      kept.push(cand);
      steps.push({ candId: cand.id, label: cand.label, score: cand.score, status: 'kept' });
    }
  }
  return { kept, suppressed, steps };
}

// ── Offline Edge, Palette & Ink-Density Vision Lab (0 MB, zero fake claims) ───

export interface EdgeVisionAnalysis {
  edgeDataUrl: string;
  edgeDensity: number; // [0..1]
  inkRatio: number;    // high-contrast pixels ratio
  brightness: number;  // [0..1]
  palette: Array<{ hex: string; pct: number }>;
}

/** Runs real Sobel 3×3 or Roberts 2×2 edge detection + configurable dominant color quantization. */
export function computeEdgeAndColorAnalysis(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  edgeThreshold = 55,
  detector: 'sobel' | 'roberts' = 'sobel',
  paletteSize = 5
): { edgeRgba: Uint8ClampedArray; edgeDensity: number; inkRatio: number; brightness: number; palette: Array<{ hex: string; pct: number }> } {
  const gray = new Float32Array(width * height);
  let lumaSum = 0;
  let darkPx = 0;
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = y;
    lumaSum += y;
    if (y < 92) darkPx++;
  }
  const edgeRgba = new Uint8ClampedArray(width * height * 4);
  let strong = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      let mag = 0;
      if (detector === 'roberts') {
        const gx = gray[i] - gray[i + width + 1];
        const gy = gray[i + 1] - gray[i + width];
        mag = Math.min(255, Math.hypot(gx, gy) * 1.9);
      } else {
        const gx = -gray[i - width - 1] + gray[i - width + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + width - 1] + gray[i + width + 1];
        const gy = -gray[i - width - 1] - 2 * gray[i - width] - gray[i - width + 1] + gray[i + width - 1] + 2 * gray[i + width] + gray[i + width + 1];
        mag = Math.min(255, Math.hypot(gx, gy));
      }
      const isEdge = mag >= edgeThreshold;
      if (isEdge) strong++;
      const o = i * 4;
      edgeRgba[o] = isEdge ? 56 : 12;
      edgeRgba[o + 1] = isEdge ? 189 : 16;
      edgeRgba[o + 2] = isEdge ? 248 : 22;
      edgeRgba[o + 3] = 255;
    }
  }
  // N-bin dominant color quantization (stride-sampled for instant 60fps webcam use)
  const bins = new Map<string, { r: number; g: number; b: number; n: number }>();
  const step = Math.max(1, Math.floor((width * height) / 900));
  let sampled = 0;
  for (let i = 0; i < width * height; i += step) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const entry = bins.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    entry.r += r; entry.g += g; entry.b += b; entry.n++;
    bins.set(key, entry);
    sampled++;
  }
  const palette = Array.from(bins.values())
    .sort((a, b) => b.n - a.n)
    .slice(0, Math.max(3, Math.min(8, paletteSize)))
    .map((e) => {
      const hx = (v: number) => Math.max(0, Math.min(255, Math.round(v / e.n))).toString(16).padStart(2, '0');
      return { hex: `#${hx(e.r)}${hx(e.g)}${hx(e.b)}`, pct: Math.round((e.n / Math.max(1, sampled)) * 100) };
    });

  return {
    edgeRgba,
    edgeDensity: strong / Math.max(1, (width - 2) * (height - 2)),
    inkRatio: darkPx / Math.max(1, width * height),
    brightness: lumaSum / Math.max(1, width * height * 255),
    palette,
  };
}
