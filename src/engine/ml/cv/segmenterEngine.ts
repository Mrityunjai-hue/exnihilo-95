/**
 * src/engine/ml/cv/segmenterEngine.ts — Real Background Segmentation / Cutout (MediaPipe ImageSegmenter)
 *
 * Loads Google's official `selfie_segmenter` float16 (~250 KB) on demand via CDN.
 * Computes exact foreground/background area %, renders:
 *  - Clean transparent cutout (PNG downloadable!)
 *  - Blurred portrait background
 *  - Translucent segmentation mask overlay
 */

export type SegmentOutputMode = 'cutout' | 'blur' | 'mask';

interface ImageSegmenterLike {
  segment: (input: HTMLImageElement | HTMLCanvasElement) => {
    confidenceMasks?: Array<{ getAsFloat32Array: () => Float32Array; width: number; height: number }>;
    categoryMask?: { getAsUint8Array: () => Uint8Array; width: number; height: number };
  };
}

const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const SEG_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';

let segmenterPromise: Promise<ImageSegmenterLike> | null = null;

export async function getImageSegmenter(onStatus?: (msg: string) => void): Promise<ImageSegmenterLike> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      onStatus?.('Loading MediaPipe Selfie Segmenter (~250 KB)…');
      const mod = (await import(/* webpackIgnore: true */ VISION_URL)) as {
        FilesetResolver: { forVisionTasks: (base: string) => Promise<unknown> };
        ImageSegmenter: { createFromOptions: (vision: unknown, opts: Record<string, unknown>) => Promise<ImageSegmenterLike> };
      };
      const vision = await mod.FilesetResolver.forVisionTasks(WASM_BASE);
      const seg = await mod.ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: SEG_MODEL_URL },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
      onStatus?.('Segmenter ready');
      return seg;
    })().catch((err) => {
      segmenterPromise = null;
      throw err;
    });
  }
  return segmenterPromise;
}

/** Pure helper computing exact foreground mask stats + composited output RGBA (Vitest-testable!). */
export function compositeSegmentationMask(
  srcRgba: Uint8ClampedArray,
  bgBlurRgba: Uint8ClampedArray | null,
  maskProbs: Float32Array,
  width: number,
  height: number,
  mode: SegmentOutputMode,
  threshold = 0.5,
  feather = 0.14
): { outRgba: Uint8ClampedArray; foregroundPct: number; bins: number[] } {
  const n = width * height;
  const out = new Uint8ClampedArray(n * 4);
  const bins = new Array<number>(10).fill(0);
  let fgCount = 0;
  const lo = Math.max(0, threshold - feather);
  const hi = Math.min(1, threshold + feather);
  const span = Math.max(0.01, hi - lo);

  for (let i = 0; i < n; i++) {
    const p = Math.max(0, Math.min(1, maskProbs[i] ?? 0));
    bins[Math.min(9, Math.floor(p * 10))]++;
    if (p >= threshold) fgCount++;
    const a = p <= lo ? 0 : p >= hi ? 1 : (p - lo) / span;
    const o = i * 4;

    if (mode === 'mask') {
      // Vivid cyan-emerald foreground vs dark slate background
      out[o] = Math.round(18 + a * 20);
      out[o + 1] = Math.round(28 + a * 185);
      out[o + 2] = Math.round(45 + a * 170);
      out[o + 3] = 255;
    } else if (mode === 'blur' && bgBlurRgba) {
      out[o] = Math.round(srcRgba[o] * a + bgBlurRgba[o] * (1 - a));
      out[o + 1] = Math.round(srcRgba[o + 1] * a + bgBlurRgba[o + 1] * (1 - a));
      out[o + 2] = Math.round(srcRgba[o + 2] * a + bgBlurRgba[o + 2] * (1 - a));
      out[o + 3] = 255;
    } else {
      // Real transparent PNG cutout
      out[o] = srcRgba[o];
      out[o + 1] = srcRgba[o + 1];
      out[o + 2] = srcRgba[o + 2];
      out[o + 3] = Math.round(a * 255);
    }
  }

  return {
    outRgba: out,
    foregroundPct: (fgCount / Math.max(1, n)) * 100,
    bins,
  };
}
