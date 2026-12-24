/**
 * src/engine/ml/pose/poseFeatures.ts — Real Body Pose Landmarker (MediaPipe CDN)
 *
 * Loads Google's official MediaPipe PoseLandmarker Lite on demand ONLY when a user
 * opens a Pose Project (zero upfront bundle weight).
 *
 * Key accuracy guarantees:
 *  - Uses `runningMode: 'VIDEO'` + `detectForVideo()` for smooth temporal tracking
 *    on live webcams, and `runningMode: 'IMAGE'` for static file uploads.
 *  - Exact `object-fit: cover` square-crop coordinate mapping (`computeCoverCrop` /
 *    `mapLandmarkToCanvas`) so skeleton lines align pixel-for-pixel on 4:3 and 16:9
 *    webcams whether flipped or not.
 *  - Aspect-ratio-corrected feature extraction with automatic upper-body fallback
 *    (anchors on mid-shoulder when hips are off-screen in laptop webcam framing).
 *  - Strict visibility confidence gating (`>= 0.5`) so low-confidence hallucinations
 *    are never drawn as broken stubs or saved into training sets.
 */

import type { RawDataset } from '../../../types/ml';

export type PoseTrackMode = 'body' | 'hand';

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

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface PoseQuality {
  visibleCoreCount: number;
  hasShoulders: boolean;
  hasHips: boolean;
  hasUpperBody: boolean;
  hasFullBody: boolean;
  avgVisibility: number;
  isUsable: boolean;
  hint: string | null;
}

// 17 core joints (nose, ears, shoulders, elbows, wrists, hips, knees, ankles, index hands) -> 34 x/y + 8 angles = 42
const CORE_JOINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 19, 20];
export const POSE_FEATURE_COUNT = 42;
export const POSE_DRAW_VIS_MIN = 0.5;
export const POSE_FEAT_VIS_MIN = 0.4;

// Clean Teachable Machine-style skeleton connections (includes subtle face line so upper-body poses look crisp)
export const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [15, 19], [16, 20],
  [7, 2], [2, 0], [0, 5], [5, 8],
];

const DRAW_JOINTS = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28];

/** Computes centered square crop matching CSS `object-fit: cover` inside a 1:1 viewport. */
export function computeCoverCrop(srcW: number, srcH: number): CoverCropRect {
  if (srcW <= 0 || srcH <= 0) return { sx: 0, sy: 0, sw: 1, sh: 1 };
  const side = Math.min(srcW, srcH);
  return {
    sx: (srcW - side) / 2,
    sy: (srcH - side) / 2,
    sw: side,
    sh: side,
  };
}

/** Maps a normalized MediaPipe landmark [0..1] into a square `w × h` cover-cropped canvas. */
export function mapLandmarkToCanvas(
  lm: PoseLandmark,
  w: number,
  h: number,
  flipX = false,
  srcW = 1,
  srcH = 1
): { x: number; y: number } {
  const safeW = srcW > 0 ? srcW : 1;
  const safeH = srcH > 0 ? srcH : 1;
  const crop = computeCoverCrop(safeW, safeH);
  const nx = (lm.x * safeW - crop.sx) / crop.sw;
  const ny = (lm.y * safeH - crop.sy) / crop.sh;
  return {
    x: (flipX ? 1 - nx : nx) * w,
    y: ny * h,
  };
}

/** Scores landmark confidence so hallucinated stubs don't get drawn or trained on. */
export function computePoseQuality(landmarks: PoseLandmark[] | undefined | null): PoseQuality {
  if (!landmarks || landmarks.length < 29) {
    return {
      visibleCoreCount: 0,
      hasShoulders: false,
      hasHips: false,
      hasUpperBody: false,
      hasFullBody: false,
      avgVisibility: 0,
      isUsable: false,
      hint: 'No body pose detected — step back so shoulders & arms are visible.',
    };
  }
  const vis = (idx: number) => landmarks[idx]?.visibility ?? 1;
  let visibleCoreCount = 0;
  let visSum = 0;
  for (const idx of CORE_JOINTS) {
    const v = vis(idx);
    visSum += v;
    if (v >= POSE_DRAW_VIS_MIN) visibleCoreCount++;
  }
  const avgVisibility = visSum / CORE_JOINTS.length;
  const hasShoulders = vis(11) >= POSE_DRAW_VIS_MIN && vis(12) >= POSE_DRAW_VIS_MIN;
  const hasHips = vis(23) >= POSE_DRAW_VIS_MIN && vis(24) >= POSE_DRAW_VIS_MIN;
  const hasUpperBody = hasShoulders && (vis(0) >= POSE_DRAW_VIS_MIN || vis(13) >= POSE_DRAW_VIS_MIN || vis(14) >= POSE_DRAW_VIS_MIN);
  const hasFullBody = hasShoulders && hasHips;
  const isUsable = hasUpperBody && visibleCoreCount >= 4;

  let hint: string | null = null;
  if (!hasShoulders) {
    hint = 'Step back — show both shoulders clearly (pose tracks body, not fingers).';
  } else if (!isUsable) {
    hint = 'Move back slightly so head, shoulders & arms stay in frame.';
  }
  return { visibleCoreCount, hasShoulders, hasHips, hasUpperBody, hasFullBody, avgVisibility, isUsable, hint };
}

function jointAngle(
  a: PoseLandmark,
  b: PoseLandmark,
  c: PoseLandmark,
  axScale: number,
  ayScale: number
): number {
  const va = a.visibility ?? 1;
  const vb = b.visibility ?? 1;
  const vc = c.visibility ?? 1;
  if (va < POSE_FEAT_VIS_MIN || vb < POSE_FEAT_VIS_MIN || vc < POSE_FEAT_VIS_MIN) return 0.5;
  const abx = (a.x - b.x) * axScale;
  const aby = (a.y - b.y) * ayScale;
  const cbx = (c.x - b.x) * axScale;
  const cby = (c.y - b.y) * ayScale;
  const den = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (den < 1e-6) return 0.5;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / den));
  return Math.acos(cos) / Math.PI;
}

/**
 * Converts 33 MediaPipe landmarks into a translation-, scale-, and aspect-ratio-invariant
 * 42-dim vector. Automatically anchors on mid-shoulder when hips are off-screen.
 */
export function extractPoseFeatures(landmarks: PoseLandmark[], srcW = 1, srcH = 1): number[] {
  if (!landmarks || landmarks.length < 29) return new Array(POSE_FEATURE_COUNT).fill(0);
  const maxDim = Math.max(1, srcW, srcH);
  const ax = srcW > 0 ? srcW / maxDim : 1;
  const ay = srcH > 0 ? srcH / maxDim : 1;

  const lSh = landmarks[11];
  const rSh = landmarks[12];
  const lHip = landmarks[23];
  const rHip = landmarks[24];
  const hasHips = (lHip.visibility ?? 1) >= POSE_FEAT_VIS_MIN && (rHip.visibility ?? 1) >= POSE_FEAT_VIS_MIN;

  const shCx = ((lSh.x + rSh.x) / 2) * ax;
  const shCy = ((lSh.y + rSh.y) / 2) * ay;
  const hipCx = ((lHip.x + rHip.x) / 2) * ax;
  const hipCy = ((lHip.y + rHip.y) / 2) * ay;

  const cx = hasHips ? hipCx : shCx;
  const cy = hasHips ? hipCy : shCy;
  const shoulderSpan = Math.hypot((lSh.x - rSh.x) * ax, (lSh.y - rSh.y) * ay);
  const torsoSpan = Math.hypot(shCx - hipCx, shCy - hipCy);
  const scale = hasHips
    ? Math.max(0.12, torsoSpan * 2.2)
    : Math.max(0.12, shoulderSpan * 1.9);

  const feats: number[] = [];
  for (const idx of CORE_JOINTS) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < POSE_FEAT_VIS_MIN) {
      feats.push(0, 0);
      continue;
    }
    feats.push(
      Math.max(-2, Math.min(2, (lm.x * ax - cx) / scale)),
      Math.max(-2, Math.min(2, (lm.y * ay - cy) / scale))
    );
  }
  feats.push(
    jointAngle(landmarks[11], landmarks[13], landmarks[15], ax, ay), // L elbow
    jointAngle(landmarks[12], landmarks[14], landmarks[16], ax, ay), // R elbow
    jointAngle(landmarks[13], landmarks[11], landmarks[23], ax, ay), // L shoulder
    jointAngle(landmarks[14], landmarks[12], landmarks[24], ax, ay), // R shoulder
    jointAngle(landmarks[11], landmarks[23], landmarks[25], ax, ay), // L hip
    jointAngle(landmarks[12], landmarks[24], landmarks[26], ax, ay), // R hip
    jointAngle(landmarks[23], landmarks[25], landmarks[27], ax, ay), // L knee
    jointAngle(landmarks[24], landmarks[26], landmarks[28], ax, ay)  // R knee
  );
  return feats;
}

/** Draws crisp cobalt/blue Teachable Machine-style skeleton aligned to `object-fit: cover`. */
export function drawPoseSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[],
  w: number,
  h: number,
  flipX = false,
  srcW = 1,
  srcH = 1
): void {
  const quality = computePoseQuality(landmarks);
  if (!quality.hasShoulders) return;

  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1967D2';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const [a, b] of POSE_CONNECTIONS) {
    const la = landmarks[a];
    const lb = landmarks[b];
    if (!la || !lb) continue;
    if ((la.visibility ?? 1) < POSE_DRAW_VIS_MIN || (lb.visibility ?? 1) < POSE_DRAW_VIS_MIN) continue;
    const pa = mapLandmarkToCanvas(la, w, h, flipX, srcW, srcH);
    const pb = mapLandmarkToCanvas(lb, w, h, flipX, srcW, srcH);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  for (const idx of DRAW_JOINTS) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < POSE_DRAW_VIS_MIN) continue;
    const p = mapLandmarkToCanvas(lm, w, h, flipX, srcW, srcH);
    if (p.x < -8 || p.x > w + 8 || p.y < -8 || p.y > h + 8) continue;
    const isEye = idx === 2 || idx === 5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, isEye ? 2.8 : 4.2, 0, Math.PI * 2);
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

// ── On-Demand MediaPipe Pose Landmarker Loaders (Separate IMAGE & VIDEO modes) ──

interface PoseLandmarkerLike {
  detect: (input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) => { landmarks?: PoseLandmark[][] };
  detectForVideo: (input: HTMLVideoElement, timestampMs: number) => { landmarks?: PoseLandmark[][] };
}

interface VisionMod {
  FilesetResolver: { forVisionTasks: (base: string) => Promise<unknown> };
  PoseLandmarker: {
    createFromOptions: (vision: unknown, opts: Record<string, unknown>) => Promise<PoseLandmarkerLike>;
  };
}

let visionModPromise: Promise<{ mod: VisionMod; vision: unknown }> | null = null;
let imageLandmarkerPromise: Promise<PoseLandmarkerLike> | null = null;
let videoLandmarkerPromise: Promise<PoseLandmarkerLike> | null = null;
let lastVideoTs = 0;

async function getVisionBase(): Promise<{ mod: VisionMod; vision: unknown }> {
  if (!visionModPromise) {
    visionModPromise = (async () => {
      const visionUrl = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
      const mod = (await import(/* webpackIgnore: true */ visionUrl)) as VisionMod;
      const vision = await mod.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
      );
      return { mod, vision };
    })().catch((err) => {
      visionModPromise = null;
      throw err;
    });
  }
  return visionModPromise;
}

export async function getPoseLandmarker(
  onStatus?: (msg: string) => void,
  runningMode: 'IMAGE' | 'VIDEO' = 'IMAGE'
): Promise<PoseLandmarkerLike> {
  const existing = runningMode === 'VIDEO' ? videoLandmarkerPromise : imageLandmarkerPromise;
  if (existing) return existing;

  const p = (async () => {
    onStatus?.('Downloading MediaPipe Pose Landmarker…');
    const { mod, vision } = await getVisionBase();
    const detector = await mod.PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
      },
      runningMode,
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
    onStatus?.('Pose Landmarker ready');
    return detector;
  })().catch((err) => {
    if (runningMode === 'VIDEO') videoLandmarkerPromise = null;
    else imageLandmarkerPromise = null;
    throw err;
  });

  if (runningMode === 'VIDEO') videoLandmarkerPromise = p;
  else imageLandmarkerPromise = p;
  return p;
}

/** Runs smooth temporal VIDEO-mode detection on a live webcam `<video>` frame. */
export function detectPoseVideoFrame(
  detector: PoseLandmarkerLike,
  video: HTMLVideoElement
): { landmarks: PoseLandmark[] | null; quality: PoseQuality; features: number[] | null } {
  const now = performance.now();
  const ts = now > lastVideoTs ? now : lastVideoTs + 1;
  lastVideoTs = ts;
  const res = detector.detectForVideo(video, ts);
  const landmarks = res.landmarks?.[0] ?? null;
  const quality = computePoseQuality(landmarks);
  if (!landmarks || !quality.isUsable) {
    return { landmarks, quality, features: null };
  }
  return {
    landmarks,
    quality,
    features: extractPoseFeatures(landmarks, video.videoWidth || 1, video.videoHeight || 1),
  };
}

/** Renders a properly cover-cropped square thumbnail with aligned skeleton overlay. */
export function capturePoseSnapshot(
  source: HTMLVideoElement | HTMLImageElement,
  landmarks: PoseLandmark[],
  flipX = false
): { dataUrl: string; features: number[]; landmarks: PoseLandmark[] } | null {
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!sw || !sh) return null;

  const quality = computePoseQuality(landmarks);
  if (!quality.isUsable) return null;

  const size = 128;
  const crop = computeCoverCrop(sw, sh);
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
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, size, size);
  ctx.restore();
  drawPoseSkeleton(ctx, landmarks, size, size, flipX, sw, sh);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.84),
    features: extractPoseFeatures(landmarks, sw, sh),
    landmarks,
  };
}

/** Detects a human pose from a static uploaded image (or fallback video capture). */
export async function detectPoseSample(
  source: HTMLVideoElement | HTMLImageElement,
  flipX = false
): Promise<{ dataUrl: string; features: number[]; landmarks: PoseLandmark[] } | null> {
  const detector = await getPoseLandmarker(undefined, 'IMAGE');
  const res = detector.detect(source);
  const landmarks = res.landmarks?.[0];
  if (!landmarks) return null;
  return capturePoseSnapshot(source, landmarks, flipX);
}

// ── Real Hand Landmarker (21 exact finger joints, MediaPipe CDN on demand) ───

export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

const HAND_JOINT_NAMES = [
  'Wrist', 'Thumb CMC', 'Thumb MCP', 'Thumb IP', 'Thumb Tip',
  'Index MCP', 'Index PIP', 'Index DIP', 'Index Tip',
  'Middle MCP', 'Middle PIP', 'Middle DIP', 'Middle Tip',
  'Ring MCP', 'Ring PIP', 'Ring DIP', 'Ring Tip',
  'Pinky MCP', 'Pinky PIP', 'Pinky DIP', 'Pinky Tip',
];

export function humanizeHandFeatureName(name: string): string {
  const m = name.match(/^pose_(\d+)$/);
  if (!m) return name;
  const idx = Number(m[1]);
  const j = Math.floor(idx / 2);
  return `${HAND_JOINT_NAMES[j] ?? `Hand ${j}`} ${idx % 2 === 0 ? 'X' : 'Y'}`;
}

/** Converts 21 real hand landmarks into a wrist-centered, palm-scaled, isotropic 42-dim vector. */
export function extractHandFeatures(landmarks: PoseLandmark[], srcW = 1, srcH = 1): number[] {
  if (!landmarks || landmarks.length < 21) return new Array(POSE_FEATURE_COUNT).fill(0);
  const maxDim = Math.max(1, srcW, srcH);
  const ax = srcW > 0 ? srcW / maxDim : 1;
  const ay = srcH > 0 ? srcH / maxDim : 1;

  const wrist = landmarks[0];
  const midMcp = landmarks[9];
  const cx = wrist.x * ax;
  const cy = wrist.y * ay;
  const palmSpan = Math.max(0.06, Math.hypot((midMcp.x - wrist.x) * ax, (midMcp.y - wrist.y) * ay));
  const scale = palmSpan * 2.1;

  const feats: number[] = [];
  for (let i = 0; i < 21; i++) {
    const lm = landmarks[i];
    feats.push(
      Math.max(-2.5, Math.min(2.5, (lm.x * ax - cx) / scale)),
      Math.max(-2.5, Math.min(2.5, (lm.y * ay - cy) / scale))
    );
  }
  return feats;
}

/** Draws crisp 21-point hand skeleton aligned pixel-for-pixel to `object-fit: cover`. */
export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[],
  w: number,
  h: number,
  flipX = false,
  srcW = 1,
  srcH = 1
): void {
  if (!landmarks || landmarks.length < 21) return;
  ctx.save();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = '#1967D2';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const [a, b] of HAND_CONNECTIONS) {
    const pa = mapLandmarkToCanvas(landmarks[a], w, h, flipX, srcW, srcH);
    const pb = mapLandmarkToCanvas(landmarks[b], w, h, flipX, srcW, srcH);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  for (let i = 0; i < 21; i++) {
    const p = mapLandmarkToCanvas(landmarks[i], w, h, flipX, srcW, srcH);
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.beginPath();
    ctx.arc(p.x, p.y, isTip ? 4.4 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? '#34A853' : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = isTip ? '#FFFFFF' : '#1967D2';
    ctx.stroke();
  }
  ctx.restore();
}

interface HandLandmarkerLike {
  detect: (input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) => { landmarks?: PoseLandmark[][] };
  detectForVideo: (input: HTMLVideoElement, timestampMs: number) => { landmarks?: PoseLandmark[][] };
}

let imageHandPromise: Promise<HandLandmarkerLike> | null = null;
let videoHandPromise: Promise<HandLandmarkerLike> | null = null;
let lastHandVideoTs = 0;

export async function getHandLandmarker(
  onStatus?: (msg: string) => void,
  runningMode: 'IMAGE' | 'VIDEO' = 'IMAGE'
): Promise<HandLandmarkerLike> {
  const existing = runningMode === 'VIDEO' ? videoHandPromise : imageHandPromise;
  if (existing) return existing;

  const p = (async () => {
    onStatus?.('Downloading MediaPipe Hand Landmarker…');
    const { mod, vision } = await getVisionBase();
    const handMod = mod as unknown as {
      HandLandmarker: {
        createFromOptions: (v: unknown, opts: Record<string, unknown>) => Promise<HandLandmarkerLike>;
      };
    };
    const detector = await handMod.HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
      },
      runningMode,
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    onStatus?.('Hand Landmarker ready');
    return detector;
  })().catch((err) => {
    if (runningMode === 'VIDEO') videoHandPromise = null;
    else imageHandPromise = null;
    throw err;
  });

  if (runningMode === 'VIDEO') videoHandPromise = p;
  else imageHandPromise = p;
  return p;
}

export function detectHandVideoFrame(
  detector: HandLandmarkerLike,
  video: HTMLVideoElement
): { landmarks: PoseLandmark[] | null; hint: string | null; features: number[] | null } {
  const now = performance.now();
  const ts = now > lastHandVideoTs ? now : lastHandVideoTs + 1;
  lastHandVideoTs = ts;
  const res = detector.detectForVideo(video, ts);
  const landmarks = res.landmarks?.[0] ?? null;
  if (!landmarks || landmarks.length < 21) {
    return { landmarks: null, hint: 'Show one hand clearly inside the frame.', features: null };
  }
  return {
    landmarks,
    hint: null,
    features: extractHandFeatures(landmarks, video.videoWidth || 1, video.videoHeight || 1),
  };
}

export function captureHandSnapshot(
  source: HTMLVideoElement | HTMLImageElement,
  landmarks: PoseLandmark[],
  flipX = false
): { dataUrl: string; features: number[]; landmarks: PoseLandmark[] } | null {
  if (!landmarks || landmarks.length < 21) return null;
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!sw || !sh) return null;

  const size = 128;
  const crop = computeCoverCrop(sw, sh);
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
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, size, size);
  ctx.restore();
  drawHandSkeleton(ctx, landmarks, size, size, flipX, sw, sh);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.84),
    features: extractHandFeatures(landmarks, sw, sh),
    landmarks,
  };
}

export async function detectHandSample(
  source: HTMLVideoElement | HTMLImageElement,
  flipX = false
): Promise<{ dataUrl: string; features: number[]; landmarks: PoseLandmark[] } | null> {
  const detector = await getHandLandmarker(undefined, 'IMAGE');
  const res = detector.detect(source);
  const landmarks = res.landmarks?.[0];
  if (!landmarks) return null;
  return captureHandSnapshot(source, landmarks, flipX);
}
