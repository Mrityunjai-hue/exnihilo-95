/**
 * src/engine/ml/cv/objectDetector.ts — Real Live Auto Object Detector (MediaPipe EfficientDet-Lite0)
 *
 * Uses Google's official INT8 EfficientDet-Lite0 (~4.6 MB, 80 COCO classes: person,
 * cell phone, bottle, cup, laptop, book, chair, etc.) via the exact same
 * `@mediapipe/tasks-vision@0.10.18` CDN loader pattern proven in poseFeatures.ts.
 * Keeps separate `IMAGE` and `VIDEO` instances so timestamps never collide.
 */

export interface DetectedObjectBox {
  id: string;
  label: string;
  score: number;
  x: number; // normalized [0..1]
  y: number;
  w: number;
  h: number;
}

interface ObjectDetectorLike {
  detect: (input: HTMLImageElement | HTMLCanvasElement) => {
    detections?: Array<{
      boundingBox?: { originX: number; originY: number; width: number; height: number };
      categories?: Array<{ categoryName?: string; score?: number }>;
    }>;
  };
  detectForVideo: (input: HTMLVideoElement, timestampMs: number) => {
    detections?: Array<{
      boundingBox?: { originX: number; originY: number; width: number; height: number };
      categories?: Array<{ categoryName?: string; score?: number }>;
    }>;
  };
  setOptions?: (opts: { scoreThreshold?: number }) => Promise<void>;
}

const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const DETECTOR_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite';

let imageDetectorPromise: Promise<ObjectDetectorLike> | null = null;
let videoDetectorPromise: Promise<ObjectDetectorLike> | null = null;
let lastTs = 0;

export async function getObjectDetector(
  runningMode: 'IMAGE' | 'VIDEO',
  scoreThreshold = 0.4,
  onStatus?: (msg: string) => void
): Promise<ObjectDetectorLike> {
  const existing = runningMode === 'VIDEO' ? videoDetectorPromise : imageDetectorPromise;
  if (existing) return existing;

  const p = (async () => {
    onStatus?.('Loading EfficientDet-Lite0 (~4.6 MB, 80 COCO classes)…');
    const mod = (await import(/* webpackIgnore: true */ VISION_URL)) as {
      FilesetResolver: { forVisionTasks: (base: string) => Promise<unknown> };
      ObjectDetector: { createFromOptions: (vision: unknown, opts: Record<string, unknown>) => Promise<ObjectDetectorLike> };
    };
    const vision = await mod.FilesetResolver.forVisionTasks(WASM_BASE);
    const detector = await mod.ObjectDetector.createFromOptions(vision, {
      baseOptions: { modelAssetPath: DETECTOR_MODEL_URL },
      runningMode,
      scoreThreshold,
      maxResults: 12,
    });
    onStatus?.('Object Detector ready');
    return detector;
  })().catch((err) => {
    if (runningMode === 'VIDEO') videoDetectorPromise = null;
    else imageDetectorPromise = null;
    throw err;
  });

  if (runningMode === 'VIDEO') videoDetectorPromise = p;
  else imageDetectorPromise = p;
  return p;
}

function mapDetections(
  raw: ReturnType<ObjectDetectorLike['detect']>,
  srcW: number,
  srcH: number,
  flipX: boolean,
  minScore: number
): DetectedObjectBox[] {
  const list = raw.detections ?? [];
  const out: DetectedObjectBox[] = [];
  const sw = Math.max(1, srcW);
  const sh = Math.max(1, srcH);

  list.forEach((d, idx) => {
    const bb = d.boundingBox;
    const cat = d.categories?.[0];
    if (!bb || !cat || (cat.score ?? 0) < minScore) return;
    const nx = bb.originX / sw;
    const ny = bb.originY / sh;
    const nw = bb.width / sw;
    const nh = bb.height / sh;
    out.push({
      id: `det_${idx + 1}`,
      label: cat.categoryName || 'object',
      score: cat.score ?? 0,
      x: Math.max(0, Math.min(1, flipX ? 1 - nx - nw : nx)),
      y: Math.max(0, Math.min(1, ny)),
      w: Math.max(0.01, Math.min(1, nw)),
      h: Math.max(0.01, Math.min(1, nh)),
    });
  });
  return out.sort((a, b) => b.score - a.score);
}

export async function detectObjectsInImage(
  img: HTMLImageElement | HTMLCanvasElement,
  scoreThreshold = 0.4,
  onStatus?: (msg: string) => void
): Promise<DetectedObjectBox[]> {
  const det = await getObjectDetector('IMAGE', scoreThreshold, onStatus);
  await det.setOptions?.({ scoreThreshold });
  const raw = det.detect(img);
  const w = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const h = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  return mapDetections(raw, w, h, false, scoreThreshold);
}

export function detectObjectsInVideoFrame(
  det: ObjectDetectorLike,
  video: HTMLVideoElement,
  flipX: boolean,
  scoreThreshold = 0.4
): DetectedObjectBox[] {
  const now = Math.max(lastTs + 1, Math.round(performance.now()));
  lastTs = now;
  const raw = det.detectForVideo(video, now);
  return mapDetections(raw, video.videoWidth || 1, video.videoHeight || 1, flipX, scoreThreshold);
}
