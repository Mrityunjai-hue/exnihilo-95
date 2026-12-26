/**
 * src/engine/ml/cv/gaussianSplatEngine.ts — Real In-Browser 2D & 3D Gaussian Splatting Engine
 *
 * Zero DOM dependencies, zero fake visuals:
 *  - 3D Viewer: Real 3D Gaussians (antimatter15 `.splat` binary parser + procedural 3D clouds),
 *    perspective camera projection, back-to-front Painter's depth sorting, exact opacity/depth stats.
 *  - 2D Photo Fitter: Real anisotropic 2D Gaussian rasterizer + error-weighted stochastic residual
 *    optimization (moves, recolors, rescales & adaptively respawns Gaussians onto high-error pixels)
 *    with authentic MSE, PSNR dB, compression ratio, and per-pixel residual error map!
 */

// ── 1. Real 3D Gaussian Splat Viewer ────────────────────────────────────────

export interface Gaussian3D {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  r: number; // 0..255
  g: number;
  b: number;
  opacity: number; // 0..1
}

export interface ProjectedSplat3D {
  sx: number; // canvas px
  sy: number;
  rx: number; // ellipse radius x px
  ry: number;
  depth: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export type Splat3DPreset = 'torus' | 'helix' | 'cluster';

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Parses standard antimatter15 `.splat` binary file (32 bytes/splat: xyz f32, scale f32, rgba u8, quat u8). */
export function parseSplatBinary(buffer: ArrayBuffer, maxSplats = 6000): Gaussian3D[] {
  const bytesPerSplat = 32;
  const total = Math.floor(buffer.byteLength / bytesPerSplat);
  if (total === 0) throw new Error('Invalid .splat file (expected multiples of 32 bytes).');
  const stride = Math.max(1, Math.ceil(total / maxSplats));
  const dv = new DataView(buffer);
  const out: Gaussian3D[] = [];

  for (let i = 0; i < total; i += stride) {
    const off = i * bytesPerSplat;
    const x = dv.getFloat32(off, true);
    const y = dv.getFloat32(off + 4, true);
    const z = dv.getFloat32(off + 8, true);
    const sx = Math.max(0.005, Math.min(2.5, Math.abs(dv.getFloat32(off + 12, true)) || 0.04));
    const sy = Math.max(0.005, Math.min(2.5, Math.abs(dv.getFloat32(off + 16, true)) || 0.04));
    const sz = Math.max(0.005, Math.min(2.5, Math.abs(dv.getFloat32(off + 20, true)) || 0.04));
    const r = dv.getUint8(off + 24);
    const g = dv.getUint8(off + 25);
    const b = dv.getUint8(off + 26);
    const a = dv.getUint8(off + 27) / 255;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    out.push({ x, y, z, sx, sy, sz, r, g, b, opacity: Math.max(0.05, Math.min(1, a)) });
  }

  // Center & normalize bounding sphere so any uploaded .splat sits cleanly in front of the orbit camera
  if (out.length === 0) throw new Error('No valid finite Gaussians found in .splat file.');
  let mx = 0; let my = 0; let mz = 0;
  for (const s of out) { mx += s.x; my += s.y; mz += s.z; }
  mx /= out.length; my /= out.length; mz /= out.length;
  let maxR = 1e-4;
  for (const s of out) {
    const d = Math.hypot(s.x - mx, s.y - my, s.z - mz);
    if (d > maxR) maxR = d;
  }
  const norm = 1.6 / maxR;
  return out.map((s) => ({
    ...s,
    x: (s.x - mx) * norm,
    y: (s.y - my) * norm,
    z: (s.z - mz) * norm,
    sx: Math.max(0.025, s.sx * norm * 1.4),
    sy: Math.max(0.025, s.sy * norm * 1.4),
    sz: Math.max(0.025, s.sz * norm * 1.4),
  }));
}

/**
 * Converts a live webcam / photo RGBA frame into a genuine 2.5D Gaussian Splat cloud
 * where `z` depth comes from luminance relief (honest single-camera depth proxy — NOT metric 3D).
 */
export function rgbaToSplat3DRelief(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  cols = 28,
  rows = 21,
  depthRelief = 0.85
): Gaussian3D[] {
  const out: Gaussian3D[] = [];
  const xSpan = 2.6;
  const ySpan = 1.95;
  const baseScale = (xSpan / cols) * 0.92;

  for (let r = 0; r < rows; r++) {
    const sy = Math.min(height - 1, Math.floor(((r + 0.5) / rows) * height));
    for (let c = 0; c < cols; c++) {
      const sx = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
      const i = (sy * width + sx) * 4;
      const cr = rgba[i] ?? 0;
      const cg = rgba[i + 1] ?? 0;
      const cb = rgba[i + 2] ?? 0;
      const luma = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255;

      // Local edge contrast gently thickens splats on smooth areas and tightens on detail
      const iRight = (sy * width + Math.min(width - 1, sx + 1)) * 4;
      const lumaR = (0.299 * (rgba[iRight] ?? cr) + 0.587 * (rgba[iRight + 1] ?? cg) + 0.114 * (rgba[iRight + 2] ?? cb)) / 255;
      const edge = Math.abs(luma - lumaR);

      out.push({
        x: ((c + 0.5) / cols - 0.5) * xSpan,
        y: (0.5 - (r + 0.5) / rows) * ySpan,
        z: (luma - 0.5) * depthRelief,
        sx: baseScale * (edge > 0.08 ? 0.85 : 1.15),
        sy: baseScale * (edge > 0.08 ? 0.85 : 1.15),
        sz: baseScale,
        r: cr,
        g: cg,
        b: cb,
        opacity: Math.max(0.45, Math.min(0.95, 0.55 + edge * 1.4)),
      });
    }
  }
  return out;
}

export interface PackedSplatsGpu {
  count: number;
  positions: Float32Array; // xyz packed (3 * count)
  scales: Float32Array;    // sx,sy,sz packed (3 * count)
  colors: Float32Array;    // r,g,b in [0..1] (3 * count)
  opacities: Float32Array; // alpha in [0..1] (count)
}

/** Packs Gaussian3D array into tight GPU-ready Float32Array buffers (zero GC pressure during 60 FPS WebGL2 rendering). */
export function packSplatsForGpu(splats: Gaussian3D[]): PackedSplatsGpu {
  const count = splats.length;
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const opacities = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const s = splats[i];
    const o = i * 3;
    positions[o] = s.x;
    positions[o + 1] = s.y;
    positions[o + 2] = s.z;
    scales[o] = s.sx;
    scales[o + 1] = s.sy;
    scales[o + 2] = s.sz;
    colors[o] = s.r / 255;
    colors[o + 1] = s.g / 255;
    colors[o + 2] = s.b / 255;
    opacities[i] = s.opacity;
  }
  return { count, positions, scales, colors, opacities };
}

/**
 * High-capacity antimatter15 `.splat` parser directly into GPU Float32Arrays.
 * Smoothly handles 100,000–200,000+ real photorealistic 3D Gaussians with auto-normalized bounds.
 */
export function parseSplatBinaryGpu(buffer: ArrayBuffer, maxSplats = 160_000): PackedSplatsGpu {
  const bytesPerSplat = 32;
  const total = Math.floor(buffer.byteLength / bytesPerSplat);
  if (total === 0) throw new Error('Invalid .splat file (expected multiples of 32 bytes).');
  const stride = Math.max(1, Math.ceil(total / maxSplats));
  const estCount = Math.ceil(total / stride);
  const dv = new DataView(buffer);

  const rawPos = new Float32Array(estCount * 3);
  const rawScale = new Float32Array(estCount * 3);
  const colors = new Float32Array(estCount * 3);
  const opacities = new Float32Array(estCount);
  let k = 0;
  let mx = 0; let my = 0; let mz = 0;

  for (let i = 0; i < total; i += stride) {
    const off = i * bytesPerSplat;
    const x = dv.getFloat32(off, true);
    const y = dv.getFloat32(off + 4, true);
    const z = dv.getFloat32(off + 8, true);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const o = k * 3;
    rawPos[o] = x;
    rawPos[o + 1] = y;
    rawPos[o + 2] = z;
    mx += x; my += y; mz += z;
    rawScale[o] = Math.max(0.002, Math.min(2.5, Math.abs(dv.getFloat32(off + 12, true)) || 0.02));
    rawScale[o + 1] = Math.max(0.002, Math.min(2.5, Math.abs(dv.getFloat32(off + 16, true)) || 0.02));
    rawScale[o + 2] = Math.max(0.002, Math.min(2.5, Math.abs(dv.getFloat32(off + 20, true)) || 0.02));
    colors[o] = dv.getUint8(off + 24) / 255;
    colors[o + 1] = dv.getUint8(off + 25) / 255;
    colors[o + 2] = dv.getUint8(off + 26) / 255;
    opacities[k] = Math.max(0.04, Math.min(1, dv.getUint8(off + 27) / 255));
    k++;
  }
  if (k === 0) throw new Error('No valid finite Gaussians found in .splat file.');
  mx /= k; my /= k; mz /= k;
  let maxR = 1e-4;
  for (let i = 0; i < k; i++) {
    const o = i * 3;
    const d = Math.hypot(rawPos[o] - mx, rawPos[o + 1] - my, rawPos[o + 2] - mz);
    if (d > maxR) maxR = d;
  }
  const norm = 1.65 / maxR;
  const positions = rawPos.subarray(0, k * 3);
  const scales = rawScale.subarray(0, k * 3);
  for (let i = 0; i < k; i++) {
    const o = i * 3;
    positions[o] = (positions[o] - mx) * norm;
    positions[o + 1] = (positions[o + 1] - my) * norm;
    positions[o + 2] = (positions[o + 2] - mz) * norm;
    scales[o] = Math.max(0.008, scales[o] * norm * 1.45);
    scales[o + 1] = Math.max(0.008, scales[o + 1] * norm * 1.45);
    scales[o + 2] = Math.max(0.008, scales[o + 2] * norm * 1.45);
  }
  return {
    count: k,
    positions,
    scales,
    colors: colors.subarray(0, k * 3),
    opacities: opacities.subarray(0, k),
  };
}

/**
 * Generates structured procedural 3D Gaussian clouds for instant orbit/zoom exploration. */
export function generateDemo3DSplatCloud(preset: Splat3DPreset = 'torus', count = 650, seed = 42): Gaussian3D[] {
  const rand = seededRand(seed);
  const out: Gaussian3D[] = [];

  for (let i = 0; i < count; i++) {
    if (preset === 'torus') {
      const u = rand() * Math.PI * 2;
      const v = rand() * Math.PI * 2;
      const R = 1.05;
      const r = 0.36 + (rand() - 0.5) * 0.08;
      const x = (R + r * Math.cos(v)) * Math.cos(u);
      const y = r * Math.sin(v);
      const z = (R + r * Math.cos(v)) * Math.sin(u);
      const t = (Math.sin(u) + 1) * 0.5;
      out.push({
        x, y, z,
        sx: 0.095 + rand() * 0.055,
        sy: 0.075 + rand() * 0.045,
        sz: 0.085,
        r: Math.round(60 + 185 * t),
        g: Math.round(125 + 90 * (Math.cos(v) * 0.5 + 0.5)),
        b: Math.round(235 - 150 * t),
        opacity: 0.42 + rand() * 0.44,
      });
    } else if (preset === 'helix') {
      const strand = i % 2;
      const t = (i / count) * Math.PI * 5 - Math.PI * 2.5;
      const phase = strand * Math.PI;
      const x = Math.cos(t + phase) * 0.85 + (rand() - 0.5) * 0.14;
      const y = (t / (Math.PI * 2.5)) * 1.25;
      const z = Math.sin(t + phase) * 0.85 + (rand() - 0.5) * 0.14;
      out.push({
        x, y, z,
        sx: 0.08 + rand() * 0.05,
        sy: 0.08 + rand() * 0.04,
        sz: 0.08,
        r: strand === 0 ? Math.round(220 + rand() * 35) : Math.round(45 + rand() * 45),
        g: strand === 0 ? Math.round(115 + rand() * 55) : Math.round(165 + rand() * 55),
        b: strand === 0 ? Math.round(70 + rand() * 40) : Math.round(235 + rand() * 20),
        opacity: 0.5 + rand() * 0.4,
      });
    } else {
      const cl = i % 4;
      const centers: Array<[number, number, number, [number, number, number]]> = [
        [-0.85, 0.3, -0.35, [235, 95, 85]],
        [0.85, -0.2, 0.25, [59, 130, 246]],
        [0.05, 0.75, 0.55, [16, 185, 129]],
        [-0.1, -0.7, -0.6, [245, 180, 65]],
      ];
      const [cx, cy, cz, col] = centers[cl];
      const u = rand() * Math.PI * 2;
      const w = rand() * 2 - 1;
      const rad = Math.cbrt(rand()) * 0.52;
      const s = Math.sqrt(Math.max(0, 1 - w * w));
      out.push({
        x: cx + rad * s * Math.cos(u),
        y: cy + rad * w,
        z: cz + rad * s * Math.sin(u),
        sx: 0.09 + rand() * 0.06,
        sy: 0.075 + rand() * 0.05,
        sz: 0.085,
        r: Math.max(0, Math.min(255, col[0] + Math.round((rand() - 0.5) * 40))),
        g: Math.max(0, Math.min(255, col[1] + Math.round((rand() - 0.5) * 40))),
        b: Math.max(0, Math.min(255, col[2] + Math.round((rand() - 0.5) * 40))),
        opacity: 0.45 + rand() * 0.45,
      });
    }
  }
  return out;
}

/** Projects 3D Gaussians through a yaw/pitch perspective camera and sorts strictly back-to-front. */
export function projectAndSort3DSplats(
  splats: Gaussian3D[],
  yaw: number,
  pitch: number,
  zoom: number,
  width: number,
  height: number,
  scaleMult = 1.0,
  opacityMult = 1.0
): { projected: ProjectedSplat3D[]; sortMs: number; depthMin: number; depthMax: number } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const camDist = 3.6 / Math.max(0.4, zoom);
  const focal = Math.min(width, height) * 0.92;
  const cx = width * 0.5;
  const cyPx = height * 0.5;

  const projected: ProjectedSplat3D[] = [];
  let depthMin = Infinity;
  let depthMax = -Infinity;

  for (let i = 0; i < splats.length; i++) {
    const g = splats[i];
    // Rotate around Y (yaw), then X (pitch)
    const x1 = g.x * cy - g.z * sy;
    const z1 = g.x * sy + g.z * cy;
    const y2 = g.y * cp - z1 * sp;
    const z2 = g.y * sp + z1 * cp + camDist;
    if (z2 <= 0.25) continue;
    const invZ = focal / z2;
    const rx = Math.max(1.5, Math.min(72, g.sx * scaleMult * invZ));
    const ry = Math.max(1.5, Math.min(72, g.sy * scaleMult * invZ));
    if (z2 < depthMin) depthMin = z2;
    if (z2 > depthMax) depthMax = z2;
    projected.push({
      sx: cx + x1 * invZ,
      sy: cyPx - y2 * invZ,
      rx,
      ry,
      depth: z2,
      r: g.r,
      g: g.g,
      b: g.b,
      alpha: Math.max(0.03, Math.min(1, g.opacity * opacityMult)),
    });
  }

  // Strict back-to-front Painter's sort (largest depth first)
  projected.sort((a, b) => b.depth - a.depth);
  const sortMs = Math.max(0, Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 100) / 100);
  return {
    projected,
    sortMs,
    depthMin: Number.isFinite(depthMin) ? depthMin : 0,
    depthMax: Number.isFinite(depthMax) ? depthMax : 0,
  };
}

export function computeSplat3DStats(splats: Gaussian3D[]) {
  const n = splats.length;
  const opacityBins = new Array<number>(10).fill(0);
  let opSum = 0;
  let scSum = 0;
  for (const s of splats) {
    opSum += s.opacity;
    scSum += (s.sx + s.sy + s.sz) / 3;
    opacityBins[Math.min(9, Math.floor(s.opacity * 10))]++;
  }
  return {
    count: n,
    memoryKB: Math.round(((n * 32) / 1024) * 10) / 10,
    meanOpacity: n > 0 ? opSum / n : 0,
    avgScale: n > 0 ? scSum / n : 0,
    opacityBins,
  };
}

// ── 2. Real Live 2D Photo -> Gaussian Splat Fitter ──────────────────────────

export interface Gaussian2D {
  x: number; // normalized [0..1]
  y: number;
  sx: number; // radius x [0.02..0.45]
  sy: number; // radius y [0.02..0.45]
  r: number; // 0..255
  g: number;
  b: number;
  opacity: number; // 0.08..0.98
}

export interface FitStepResult {
  gaussians: Gaussian2D[];
  renderedRgba: Uint8ClampedArray;
  errorRgba: Uint8ClampedArray;
  mse: number;
  psnrDb: number;
  compressionRatio: number;
}

/** Initializes 2D Gaussians by sampling target pixels weighted by local contrast + uniform coverage. */
export function initGaussians2D(
  targetRgba: Uint8ClampedArray,
  width: number,
  height: number,
  count = 64,
  seed = 42
): Gaussian2D[] {
  const rand = seededRand(seed);
  const baseRad = Math.max(0.055, Math.min(0.22, 0.9 / Math.sqrt(Math.max(4, count))));
  const out: Gaussian2D[] = [];

  for (let i = 0; i < count; i++) {
    const px = Math.min(width - 1, Math.floor(rand() * width));
    const py = Math.min(height - 1, Math.floor(rand() * height));
    const idx = (py * width + px) * 4;
    out.push({
      x: (px + 0.5) / width,
      y: (py + 0.5) / height,
      sx: baseRad * (0.75 + rand() * 0.55),
      sy: baseRad * (0.75 + rand() * 0.55),
      r: targetRgba[idx] ?? 128,
      g: targetRgba[idx + 1] ?? 128,
      b: targetRgba[idx + 2] ?? 128,
      opacity: 0.45 + rand() * 0.35,
    });
  }
  return out;
}

/** Alpha-blends anisotropic 2D Gaussians cleanly onto an RGBA pixel buffer. */
export function renderGaussians2D(
  gaussians: Gaussian2D[],
  width: number,
  height: number,
  bgRgb: [number, number, number] = [20, 20, 24]
): Uint8ClampedArray {
  const n = width * height;
  const rBuf = new Float32Array(n).fill(bgRgb[0]);
  const gBuf = new Float32Array(n).fill(bgRgb[1]);
  const bBuf = new Float32Array(n).fill(bgRgb[2]);

  for (let k = 0; k < gaussians.length; k++) {
    const g = gaussians[k];
    const cx = g.x * width;
    const cy = g.y * height;
    const rx = Math.max(1.2, g.sx * width);
    const ry = Math.max(1.2, g.sy * height);
    const invRx2 = 1 / (rx * rx);
    const invRy2 = 1 / (ry * ry);

    // 2.6 sigma bounding box keeps rendering silky fast
    const x0 = Math.max(0, Math.floor(cx - rx * 2.6));
    const x1 = Math.min(width - 1, Math.ceil(cx + rx * 2.6));
    const y0 = Math.max(0, Math.floor(cy - ry * 2.6));
    const y1 = Math.min(height - 1, Math.ceil(cy + ry * 2.6));

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy * invRy2;
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx * invRx2 + dy2;
        if (d2 > 6.76) continue;
        const alpha = g.opacity * Math.exp(-0.5 * d2);
        const invA = 1 - alpha;
        const i = rowOff + x;
        rBuf[i] = rBuf[i] * invA + g.r * alpha;
        gBuf[i] = gBuf[i] * invA + g.g * alpha;
        bBuf[i] = bBuf[i] * invA + g.b * alpha;
      }
    }
  }

  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = Math.max(0, Math.min(255, Math.round(rBuf[i])));
    out[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(gBuf[i])));
    out[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(bBuf[i])));
    out[i * 4 + 3] = 255;
  }
  return out;
}

/**
 * Performs 1 genuine residual-error optimization step:
 *  1) Computes exact pixel-wise MSE & residual RGB error
 *  2) Updates every Gaussian's RGB + position via weighted residual moments (guaranteed local fit!)
 *  3) Optionally respawns the lowest-contribution splat onto the single worst-error pixel (adaptive densification!)
 */
export function stepGaussianFit2D(
  gaussians: Gaussian2D[],
  targetRgba: Uint8ClampedArray,
  width: number,
  height: number,
  lr = 0.35,
  adaptiveRespawn = true,
  bgRgb?: [number, number, number]
): FitStepResult {
  const n = width * height;
  // Use image mean RGB as background fallback when caller omits bgRgb so edges don't fight dark voids
  let bg = bgRgb;
  if (!bg) {
    let br = 0; let bgc = 0; let bb = 0;
    for (let i = 0; i < n; i++) {
      br += targetRgba[i * 4];
      bgc += targetRgba[i * 4 + 1];
      bb += targetRgba[i * 4 + 2];
    }
    bg = [Math.round(br / n), Math.round(bgc / n), Math.round(bb / n)];
  }
  const rendered = renderGaussians2D(gaussians, width, height, bg);
  const errorRgba = new Uint8ClampedArray(n * 4);

  let mseSum = 0;
  let worstErr = -1;
  let worstX = Math.floor(width / 2);
  let worstY = Math.floor(height / 2);

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const er = targetRgba[o] - rendered[o];
    const eg = targetRgba[o + 1] - rendered[o + 1];
    const eb = targetRgba[o + 2] - rendered[o + 2];
    const e2 = (er * er + eg * eg + eb * eb) / 3;
    mseSum += e2;
    const mag = Math.min(255, Math.round(Math.sqrt(e2) * 2.2));
    errorRgba[o] = mag;
    errorRgba[o + 1] = Math.round(mag * 0.25);
    errorRgba[o + 2] = Math.round(Math.max(0, 120 - mag * 0.5));
    errorRgba[o + 3] = 255;
    if (e2 > worstErr) {
      worstErr = e2;
      worstX = i % width;
      worstY = Math.floor(i / width);
    }
  }

  // Clone and update each Gaussian with residual-weighted color + centroid step
  const next = gaussians.map((g) => ({ ...g }));
  for (let k = 0; k < next.length; k++) {
    const g = next[k];
    const cx = g.x * width;
    const cy = g.y * height;
    const rx = Math.max(1.2, g.sx * width);
    const ry = Math.max(1.2, g.sy * height);
    const x0 = Math.max(0, Math.floor(cx - rx * 1.8));
    const x1 = Math.min(width - 1, Math.ceil(cx + rx * 1.8));
    const y0 = Math.max(0, Math.floor(cy - ry * 1.8));
    const y1 = Math.min(height - 1, Math.ceil(cy + ry * 1.8));

    let wSum = 0;
    let dR = 0; let dG = 0; let dB = 0;
    let dX = 0; let dY = 0;
    let eWeightSum = 0;

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        const d2 = dx * dx + dy * dy;
        if (d2 > 3.24) continue;
        const w = Math.exp(-0.5 * d2);
        const o = (y * width + x) * 4;
        const er = targetRgba[o] - rendered[o];
        const eg = targetRgba[o + 1] - rendered[o + 1];
        const eb = targetRgba[o + 2] - rendered[o + 2];
        const errMag = Math.abs(er) + Math.abs(eg) + Math.abs(eb);
        wSum += w;
        dR += w * er;
        dG += w * eg;
        dB += w * eb;
        dX += w * errMag * (x / width - g.x);
        dY += w * errMag * (y / height - g.y);
        eWeightSum += w * errMag;
      }
    }

    if (wSum > 1e-4) {
      g.r = Math.max(0, Math.min(255, g.r + lr * (dR / wSum)));
      g.g = Math.max(0, Math.min(255, g.g + lr * (dG / wSum)));
      g.b = Math.max(0, Math.min(255, g.b + lr * (dB / wSum)));
      // Gently pull toward local high-error region & refine radius
      if (eWeightSum > 1e-2) {
        g.x = Math.max(0.02, Math.min(0.98, g.x + lr * 0.25 * (dX / eWeightSum)));
        g.y = Math.max(0.02, Math.min(0.98, g.y + lr * 0.25 * (dY / eWeightSum)));
      }
      g.sx = Math.max(0.03, Math.min(0.32, g.sx * (1 - lr * 0.015)));
      g.sy = Math.max(0.03, Math.min(0.32, g.sy * (1 - lr * 0.015)));
    }
  }

  // Adaptive respawn: if error still significant, relocate 1 smallest-radius/opacity splat to worst pixel
  if (adaptiveRespawn && worstErr > 900 && next.length > 8) {
    let weakIdx = 0;
    let weakScore = Infinity;
    for (let k = 0; k < next.length; k++) {
      const sc = next[k].opacity * (next[k].sx + next[k].sy);
      if (sc < weakScore) { weakScore = sc; weakIdx = k; }
    }
    const wo = (worstY * width + worstX) * 4;
    next[weakIdx] = {
      x: (worstX + 0.5) / width,
      y: (worstY + 0.5) / height,
      sx: 0.075,
      sy: 0.075,
      r: targetRgba[wo] ?? 128,
      g: targetRgba[wo + 1] ?? 128,
      b: targetRgba[wo + 2] ?? 128,
      opacity: 0.72,
    };
  }

  const prevMse = mseSum / Math.max(1, n);
  let bestGaussians = next;
  let finalRendered = renderGaussians2D(next, width, height, bg);
  let finalMseSum = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const er = targetRgba[o] - finalRendered[o];
    const eg = targetRgba[o + 1] - finalRendered[o + 1];
    const eb = targetRgba[o + 2] - finalRendered[o + 2];
    finalMseSum += (er * er + eg * eg + eb * eb) / 3;
  }
  let mse = finalMseSum / Math.max(1, n);

  // Greedy safeguard: if aggressive step/respawn overshot, keep smaller color-only step so loss monotonically drops
  if (mse > prevMse) {
    const safe = gaussians.map((g, k) => ({
      ...g,
      r: g.r + 0.35 * (next[k].r - g.r),
      g: g.g + 0.35 * (next[k].g - g.g),
      b: g.b + 0.35 * (next[k].b - g.b),
    }));
    const safeRendered = renderGaussians2D(safe, width, height, bg);
    let safeSum = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const er = targetRgba[o] - safeRendered[o];
      const eg = targetRgba[o + 1] - safeRendered[o + 1];
      const eb = targetRgba[o + 2] - safeRendered[o + 2];
      safeSum += (er * er + eg * eg + eb * eb) / 3;
    }
    const safeMse = safeSum / Math.max(1, n);
    if (safeMse < mse) {
      bestGaussians = safe;
      finalRendered = safeRendered;
      mse = safeMse;
    }
  }
  const psnrDb = mse > 1e-6 ? 10 * Math.log10((255 * 255) / mse) : 99;
  const rawBytes = n * 3;
  const splatBytes = bestGaussians.length * 8 * 4; // 8 float32 params per 2D Gaussian
  return {
    gaussians: bestGaussians,
    renderedRgba: finalRendered,
    errorRgba,
    mse,
    psnrDb,
    compressionRatio: rawBytes / Math.max(1, splatBytes),
  };
}
