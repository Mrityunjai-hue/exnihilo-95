/**
 * src/engine/ml/image/imageEmbedder.ts — On-Demand Google MobileNetV3 Semantic Embedder
 *
 * Mirrors poseFeatures.ts: dynamically imports `@mediapipe/tasks-vision@0.10.18`
 * from jsDelivr + Google's official quantized/float32 MobileNetV3-Small model
 * (~4 MB, 1024-dim L2-normalized semantic vector). ZERO upfront bundle weight!
 *
 * Used strictly on demand inside Image Project so face vs bottle vs phone work
 * regardless of angle, lighting, hand skin tone, or room background.
 * Falls back cleanly to the offline 72-dim color/edge baseline if CDN is blocked.
 */

export type ImageBackboneMode = 'mobilenetv3' | 'baseline72';

export const MOBILENET_EMBED_DIM = 1024;
const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const MOBILENET_V3_URL =
  'https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite';

interface ImageEmbedderLike {
  embed: (input: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement) => {
    embeddings?: Array<{ floatEmbedding?: Float32Array | number[] }>;
  };
}

interface VisionModLike {
  FilesetResolver: { forVisionTasks: (base: string) => Promise<unknown> };
  ImageEmbedder: {
    createFromOptions: (vision: unknown, opts: Record<string, unknown>) => Promise<ImageEmbedderLike>;
  };
}

let embedderPromise: Promise<ImageEmbedderLike> | null = null;
let embedderLoaded = false;

export function isImageEmbedderReady(): boolean {
  return embedderLoaded;
}

export async function getImageEmbedder(onStatus?: (msg: string) => void): Promise<ImageEmbedderLike> {
  if (!embedderPromise) {
    embedderPromise = (async () => {
      onStatus?.('Loading MobileNetV3 semantic model (~4 MB)…');
      const mod = (await import(/* webpackIgnore: true */ VISION_URL)) as VisionModLike;
      const vision = await mod.FilesetResolver.forVisionTasks(WASM_BASE);
      const embedder = await mod.ImageEmbedder.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MOBILENET_V3_URL,
        },
        runningMode: 'IMAGE',
        l2Normalize: true,
      });
      embedderLoaded = true;
      onStatus?.('MobileNetV3 ready');
      return embedder;
    })().catch((err) => {
      embedderPromise = null;
      embedderLoaded = false;
      throw err;
    });
  }
  return embedderPromise;
}

/** Extracts a 1024-dim L2-normalized semantic vector from a canvas/image/video. */
export async function embedWithMobileNet(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement
): Promise<number[] | null> {
  try {
    const embedder = await getImageEmbedder();
    const res = embedder.embed(source);
    const emb = res.embeddings?.[0]?.floatEmbedding;
    if (!emb || emb.length === 0) return null;
    return Array.from(emb);
  } catch {
    return null;
  }
}

/** Embeds a saved dataUrl thumbnail (canvas size 224x224 matches MobileNetV3 native resolution). */
export async function embedDataUrlWithMobileNet(dataUrl: string): Promise<number[] | null> {
  if (!dataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => resolve(null);
    img.onload = async () => {
      const cv = document.createElement('canvas');
      cv.width = 224;
      cv.height = 224;
      const ctx = cv.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, 224, 224);
      resolve(await embedWithMobileNet(cv));
    };
    img.src = dataUrl;
  });
}

/** Returns a cached ImageEmbedder instance only if already loaded (zero unintended downloads). */
export async function tryEmbedIfLoaded(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement
): Promise<number[] | null> {
  if (!embedderLoaded || !embedderPromise) return null;
  return embedWithMobileNet(source);
}
