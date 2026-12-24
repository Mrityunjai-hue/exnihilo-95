/**
 * src/engine/ml/pose/poseFeatures.ts — Real Body Pose Landmarker (MediaPipe CDN)
 *
 * Loads Google's official MediaPipe PoseLandmarker Lite on demand ONLY when a user
 * opens a Pose Project (zero upfront bundle weight!). Extracts 33 real body
 * landmarks, draws live skeleton overlays, and builds a translation- and
 * scale-invariant 42-dim pose vector (centered on hips, normalized by torso scale)
 * so poses remain accurate whether you stand close, far, left, or right.
 */

import type { RawDataset } from '../../../types/ml';

export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PoseSample {
  id: string;
  dataUrl: string;
  features: number[];
}

export interface PoseClassBucket {
  id: string;
  name: string;
  enabled: boolean;
  samples: PoseSample[];
}

// 17 core visible joints (head, shoulders, elbows, wrists, hips, knees, ankles) -> 34 normalized x/y + 8 limb angles = 42 features
const CORE_JOINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 19, 20];
export const POSE_FEATURE_COUNT = 42;

export const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [15, 19], [16, 20], [7, 0], [8, 0],
];

function jointAngle(a: PoseLandmark, b: PoseLandmark, c: PoseLandmark): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const den = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (den < 1e-6) return 0.5;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / den));
  return Math.acos(cos) / Math.PI; // [0..1]
}

/** Converts 33 raw MediaPipe landmarks into a translation- & scale-invariant 42-dim vector. */
export function extractPoseFeatures(landmarks: PoseLandmark[]): number[] {
  if (landmarks.length < 29) return new Array(POSE_FEATURE_COUNT).fill(0);
  const lHip = landmarks[23];
  const rHip = landmarks[24];
  const lSh = landmarks[11];
  const rSh = landmarks[12];
  const cx = (lHip.x + rHip.x) / 2;
  const cy = (lHip.y + rHip.y) / 2;
  const shCx = (lSh.x + rSh.x) / 2;
  const shCy = (lSh.y + rSh.y) / 2;
  const torso = Math.max(0.08, Math.hypot(shCx - cx, shCy - cy));
  const scale = torso * 2.2;

  const feats: number[] = [];
  for (const idx of CORE_JOINTS) {
    const lm = landmarks[idx];
    feats.push(
      Math.max(-2, Math.min(2, (lm.x - cx) / scale)),
      Math.max(-2, Math.min(2, (lm.y - cy) / scale))
    );
  }
  // 8 invariant joint angles (arms, shoulders, hips, knees)
  feats.push(
    jointAngle(landmarks[11], landmarks[13], landmarks[15]), // L elbow
    jointAngle(landmarks[12], landmarks[14], landmarks[16]), // R elbow
    jointAngle(landmarks[13], landmarks[11], landmarks[23]), // L shoulder
    jointAngle(landmarks[14], landmarks[12], landmarks[24]), // R shoulder
    jointAngle(landmarks[11], landmarks[23], landmarks[25]), // L hip
    jointAngle(landmarks[12], landmarks[24], landmarks[26]), // R hip
    jointAngle(landmarks[23], landmarks[25], landmarks[27]), // L knee
    jointAngle(landmarks[24], landmarks[26], landmarks[28])  // R knee
  );
  return feats;
}

/** Draws clean cobalt/blue Teachable Machine-style skeleton lines + keypoints onto a canvas. */
export function drawPoseSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[],
  w: number,
  h: number,
  flipX = false
): void {
  const px = (x: number) => (flipX ? (1 - x) * w : x * w);
  const py = (y: number) => y * h;

  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1967D2';
  ctx.lineCap = 'round';
  for (const [a, b] of POSE_CONNECTIONS) {
    const la = landmarks[a];
    const lb = landmarks[b];
    if (!la || !lb) continue;
    if ((la.visibility ?? 1) < 0.25 || (lb.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.moveTo(px(la.x), py(la.y));
    ctx.lineTo(px(lb.x), py(lb.y));
    ctx.stroke();
  }

  for (const idx of CORE_JOINTS) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.arc(px(lm.x), py(lm.y), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1967D2';
    ctx.stroke();
  }
  ctx.restore();
}

export function buildDatasetFromPoseClasses(classes: PoseClassBucket[]): RawDataset {
  const columns = [
    ...Array.from({ length: POSE_FEATURE_COUNT }, (_, i) => `pose_${i}`),
    'pose_class',
  ];
  const rows: Array<Array<string | number | boolean | null>> = [];
  for (const cls of classes) {
    if (!cls.enabled) continue;
    for (const s of cls.samples) {
      if (s.features.length !== POSE_FEATURE_COUNT) continue;
      rows.push([...s.features, cls.name]);
    }
  }
  return { name: 'pose_classes', source: 'csv', columns, rows, seed: 42 };
}

export function humanizePoseFeatureName(name: string): string {
  const m = name.match(/^pose_(\d+)$/);
  if (!m) return name;
  const idx = Number(m[1]);
  const jointNames = [
    'Head', 'L Ear', 'R Ear', 'L Shoulder', 'R Shoulder', 'L Elbow', 'R Elbow',
    'L Wrist', 'R Wrist', 'L Hip', 'R Hip', 'L Knee', 'R Knee', 'L Ankle', 'R Ankle',
    'L Hand', 'R Hand',
  ];
  if (idx < 34) {
    return `${jointNames[Math.floor(idx / 2)] ?? 'Joint'} ${idx % 2 === 0 ? 'X' : 'Y'}`;
  }
  const angleNames = [
    'L Elbow Angle', 'R Elbow Angle', 'L Shoulder Angle', 'R Shoulder Angle',
    'L Hip Angle', 'R Hip Angle', 'L Knee Angle', 'R Knee Angle',
  ];
  return angleNames[idx - 34] ?? 'Limb Angle';
}

// ── Singleton On-Demand MediaPipe Pose Landmarker Loader ─────────────────────

interface PoseLandmarkerLike {
  detect: (input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) => { landmarks?: PoseLandmark[][] };
}

let landmarkerPromise: Promise<PoseLandmarkerLike> | null = null;

export async function getPoseLandmarker(onStatus?: (msg: string) => void): Promise<PoseLandmarkerLike> {
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    onStatus?.('Downloading MediaPipe Pose Landmarker…');
    const visionUrl = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
    const mod = (await import(/* webpackIgnore: true */ visionUrl)) as {
      FilesetResolver: { forVisionTasks: (base: string) => Promise<unknown> };
      PoseLandmarker: {
        createFromOptions: (vision: unknown, opts: Record<string, unknown>) => Promise<PoseLandmarkerLike>;
      };
    };
    const vision = await mod.FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
    );
    const detector = await mod.PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
      },
      runningMode: 'IMAGE',
      numPoses: 1,
    });
    onStatus?.('Pose Landmarker ready');
    return detector;
  })().catch((err) => {
    landmarkerPromise = null;
    throw err;
  });
  return landmarkerPromise;
}

/** Captures a square thumbnail with skeleton overlay + real 42-dim pose feature vector. */
export async function detectPoseSample(
  source: HTMLVideoElement | HTMLImageElement,
  flipX = false
): Promise<{ dataUrl: string; features: number[]; landmarks: PoseLandmark[] } | null> {
  const detector = await getPoseLandmarker();
  const res = detector.detect(source);
  const landmarks = res.landmarks?.[0];
  if (!landmarks || landmarks.length < 29) return null;

  const size = 128;
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!sw || !sh) return null;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  if (flipX) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, size, size);
  ctx.restore();
  drawPoseSkeleton(ctx, landmarks, size, size, flipX);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.82),
    features: extractPoseFeatures(landmarks),
    landmarks,
  };
}
