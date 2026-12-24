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

export interface ImageSample {
  id: string;
  dataUrl: string;
  features: number[];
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

/** Center-crops an HTMLImageElement or HTMLVideoElement into a square 64x64 sample + thumbnail. */
export function captureCroppedSample(
  source: CanvasImageSource & { videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number },
  flipX = false
): { dataUrl: string; features: number[] } {
  const sw = source.videoWidth || source.naturalWidth || 64;
  const sh = source.videoHeight || source.naturalHeight || 64;
  const side = Math.min(sw, sh);
  const sx = (sw - side) / 2;
  const sy = (sh - side) / 2;

  const work = document.createElement('canvas');
  work.width = 64;
  work.height = 64;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  if (flipX) {
    ctx.translate(64, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, 64, 64);
  const imgData = ctx.getImageData(0, 0, 64, 64);
  const features = extractFeaturesFromImageData(imgData.data, 64);

  const thumb = document.createElement('canvas');
  thumb.width = 96;
  thumb.height = 96;
  const tctx = thumb.getContext('2d');
  if (tctx) {
    if (flipX) {
      tctx.translate(96, 0);
      tctx.scale(-1, 1);
    }
    tctx.drawImage(source, sx, sy, side, side, 0, 0, 96, 96);
  }
  return { dataUrl: thumb.toDataURL('image/jpeg', 0.8), features };
}

export function loadFileToImageSample(file: File): Promise<{ dataUrl: string; features: number[] }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Unsupported image: ${file.name}`));
      img.onload = () => {
        try {
          resolve(captureCroppedSample(img, false));
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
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
