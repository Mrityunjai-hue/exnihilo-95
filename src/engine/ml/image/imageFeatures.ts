/**
 * src/engine/ml/image/imageFeatures.ts — Real Offline Visual Feature Extractor
 *
 * Extracts a lighting-resilient, deterministic 72-dimension feature vector from
 * any image cropped to a 64x64 square canvas (zero external CDN fetches, works
 * offline in browser and Tauri desktop):
 *   - 4x4 spatial RGB grid (48 features — weighted/normalized with global contrast)
 *   - Global lighting-invariant chroma (R-G, R-B, G-B) + luma histogram (12 features)
 *   - 4x3 Sobel edge-energy grid (12 features — captures bottle/object silhouette!)
 */

import type { RawDataset } from '../../../types/ml';
import { computeDHash64, computeLaplacianSharpness } from '../core/splitGuard';

export interface ImageSample {
  id: string;
  dataUrl: string;
  features: number[];
  embedding?: number[];
  dhash?: string;
  sharpness?: number;
  blurLabel?: 'sharp' | 'soft' | 'blurry';
}

export interface ImageClassBucket {
  id: string;
  name: string;
  enabled: boolean;
  samples: ImageSample[];
}

export const IMAGE_FEATURE_COUNT = 72;

export function extractFeaturesFromImageData(data: Uint8ClampedArray, size = 64): number[] {
  const feats: number[] = [];
  const totalPx = Math.max(1, size * size);

  // Global brightness mean so mild room-lighting shifts don't dominate predictions
  let gLuma = 0;
  for (let i = 0; i < totalPx * 4; i += 4) {
    gLuma += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
  }
  gLuma /= totalPx;
  const gain = gLuma > 0.05 ? Math.min(1.8, Math.max(0.55, 0.48 / gLuma)) : 1;

  // 1) 4x4 spatial exposure-normalized RGB grid (48)
  const grid = 4;
  const cell = Math.floor(size / grid);
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let r = 0, g = 0, b = 0, count = 0;
      for (let y = gy * cell; y < (gy + 1) * cell; y++) {
        for (let x = gx * cell; x < (gx + 1) * cell; x++) {
          const i = (y * size + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count++;
        }
      }
      const den = Math.max(1, count * 255);
      feats.push(
        Math.min(1, (r / den) * gain),
        Math.min(1, (g / den) * gain),
        Math.min(1, (b / den) * gain)
      );
    }
  }

  // 2) Lighting-resilient center chroma + global RGB histogram (12)
  const bins = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let cRG = 0, cRB = 0, cGB = 0, cCount = 0;
  const cLo = Math.floor(size * 0.25);
  const cHi = Math.floor(size * 0.75);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      bins[Math.min(3, r >> 6)]++;
      bins[4 + Math.min(3, g >> 6)]++;
      if (y >= cLo && y < cHi && x >= cLo && x < cHi) {
        cRG += (r - g) / 255;
        cRB += (r - b) / 255;
        cGB += (g - b) / 255;
        cCount++;
      } else {
        bins[8 + Math.min(3, b >> 6)]++;
      }
    }
  }
  const cDen = Math.max(1, cCount);
  // 8 normalized RGB histogram bins + 3 center chroma means + global brightness
  for (let bi = 0; bi < 8; bi++) feats.push(bins[bi] / totalPx);
  feats.push(
    Math.max(0, Math.min(1, 0.5 + (cRG / cDen) * 1.4)),
    Math.max(0, Math.min(1, 0.5 + (cRB / cDen) * 1.4)),
    Math.max(0, Math.min(1, 0.5 + (cGB / cDen) * 1.4)),
    Math.max(0, Math.min(1, gLuma))
  );

  // 3) 4x3 Sobel luminance edge energy grid (12)
  const edgeCols = 4;
  const edgeRows = 3;
  const eW = Math.floor(size / edgeCols);
  const eH = Math.floor(size / edgeRows);
  const lum = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(size - 1, x));
    const cy = Math.max(0, Math.min(size - 1, y));
    const i = (cy * size + cx) * 4;
    return (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
  };
  for (let ry = 0; ry < edgeRows; ry++) {
    for (let cx = 0; cx < edgeCols; cx++) {
      let sum = 0, cnt = 0;
      for (let y = ry * eH + 1; y < (ry + 1) * eH - 1; y += 2) {
        for (let x = cx * eW + 1; x < (cx + 1) * eW - 1; x += 2) {
          const gx = lum(x + 1, y) - lum(x - 1, y);
          const gy = lum(x, y + 1) - lum(x, y - 1);
          sum += Math.hypot(gx, gy);
          cnt++;
        }
      }
      feats.push(Math.min(1, (sum / Math.max(1, cnt)) * 2.1));
    }
  }

  return feats;
}

/**
 * Draws a square crop (`full`, `left` 65% slice, or `right` 65% slice) onto a fresh canvas.
 * `left` / `right` crops let Image Project detect two distinct objects placed side by side.
 */
export function cropSourceToCanvas(
  source: CanvasImageSource & { videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number },
  outSize = 224,
  flipX = false,
  region: 'full' | 'left' | 'right' = 'full',
  centerFocus = false
): HTMLCanvasElement {
  const sw = source.videoWidth || source.naturalWidth || outSize;
  const sh = source.videoHeight || source.naturalHeight || outSize;
  let sx = 0;
  let sy = 0;
  let side = Math.min(sw, sh);

  if (region === 'left' || region === 'right') {
    side = Math.max(16, Math.round(Math.min(sw, sh) * 0.72));
    sy = (sh - side) / 2;
    const isVisualLeft = flipX ? region === 'right' : region === 'left';
    sx = isVisualLeft ? 0 : Math.max(0, sw - side);
  } else {
    side = centerFocus ? Math.max(16, Math.round(side * 0.64)) : side;
    sx = (sw - side) / 2;
    sy = (sh - side) / 2;
  }

  const cv = document.createElement('canvas');
  cv.width = outSize;
  cv.height = outSize;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  if (flipX) {
    ctx.translate(outSize, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, outSize, outSize);
  return cv;
}

/** Center-crops an HTMLImageElement or HTMLVideoElement into a square 64x64 sample + quality hashes. */
export function captureCroppedSample(
  source: CanvasImageSource & { videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number },
  flipX = false,
  centerFocus = false
): { dataUrl: string; features: number[]; dhash: string; sharpness: number; blurLabel: 'sharp' | 'soft' | 'blurry' } {
  const work = cropSourceToCanvas(source, 64, flipX, 'full', centerFocus);
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  const imgData = ctx.getImageData(0, 0, 64, 64);
  const features = extractFeaturesFromImageData(imgData.data, 64);
  const dhash = computeDHash64(imgData.data, 64, 64);
  const { sharpness, blurLabel } = computeLaplacianSharpness(imgData.data, 64, 64);

  // Save crisp 224x224 JPEG thumb so on-demand MobileNetV3 can embed saved samples without losing detail
  const thumb = cropSourceToCanvas(source, 224, flipX, 'full', centerFocus);
  return { dataUrl: thumb.toDataURL('image/jpeg', 0.85), features, dhash, sharpness, blurLabel };
}

export function loadFileToImageSample(
  file: File,
  centerFocus = false
): Promise<{ dataUrl: string; features: number[]; dhash: string; sharpness: number; blurLabel: 'sharp' | 'soft' | 'blurry' }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Unsupported image: ${file.name}`));
      img.onload = () => {
        try {
          resolve(captureCroppedSample(img, false, centerFocus));
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface OcclusionSaliencyResult {
  gridSize: number;
  baseProb: number;
  rawDrops: number[];
  drops: number[]; // normalized [0..1]
  maxDrop: number;
  topCell: { row: number; col: number; drop: number; index: number };
}

/**
 * Exact perturbation occlusion saliency: replaces each `gridSize x gridSize` patch with
 * the image's mean RGB and measures exact probability drop for `targetScoreFn`.
 */
export function computeImageOcclusionSaliency(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  targetScoreFn: (maskedRgba: Uint8ClampedArray) => number,
  gridSize = 6
): OcclusionSaliencyResult {
  const baseProb = targetScoreFn(rgba);
  let rSum = 0; let gSum = 0; let bSum = 0;
  const pxCount = Math.max(1, width * height);
  for (let i = 0; i < rgba.length; i += 4) {
    rSum += rgba[i]; gSum += rgba[i + 1]; bSum += rgba[i + 2];
  }
  const mr = Math.round(rSum / pxCount);
  const mg = Math.round(gSum / pxCount);
  const mb = Math.round(bSum / pxCount);

  const cellW = Math.max(1, Math.ceil(width / gridSize));
  const cellH = Math.max(1, Math.ceil(height / gridSize));
  const rawDrops = new Array<number>(gridSize * gridSize).fill(0);
  const buf = new Uint8ClampedArray(rgba);
  let maxDrop = 0;
  let topCell = { row: 0, col: 0, drop: 0, index: 0 };

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      buf.set(rgba);
      const y0 = row * cellH;
      const y1 = Math.min(height, y0 + cellH);
      const x0 = col * cellW;
      const x1 = Math.min(width, x0 + cellW);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          buf[i] = mr; buf[i + 1] = mg; buf[i + 2] = mb;
        }
      }
      const drop = Math.max(0, baseProb - targetScoreFn(buf));
      const idx = row * gridSize + col;
      rawDrops[idx] = drop;
      if (drop > maxDrop) {
        maxDrop = drop;
        topCell = { row, col, drop, index: idx };
      }
    }
  }
  return {
    gridSize,
    baseProb,
    rawDrops,
    drops: rawDrops.map((d) => (maxDrop > 1e-6 ? d / maxDrop : 0)),
    maxDrop,
    topCell,
  };
}

export function buildDatasetFromImageClasses(classes: ImageClassBucket[]): RawDataset {
  const columns = [
    ...Array.from({ length: IMAGE_FEATURE_COUNT }, (_, i) => `px_${i}`),
    'class_label',
  ];
  const rows: Array<Array<string | number | boolean | null>> = [];
  for (const cls of classes) {
    if (!cls.enabled) continue;
    for (const sample of cls.samples) {
      if (sample.features.length !== IMAGE_FEATURE_COUNT) continue;
      rows.push([...sample.features, cls.name]);
    }
  }
  return {
    name: 'image_classes',
    source: 'csv',
    columns,
    rows,
    seed: 42,
  };
}
