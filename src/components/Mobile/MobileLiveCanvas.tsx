/**
 * MobileLiveCanvas.tsx — Unified Living Observatory Backdrop (Dark ↔ Light Seamless Transform)
 *
 * - ONE unified illustration (`/mobile/observatory-night.webp`) for BOTH Dark & Light Mode
 *   so tower, mountains, trees & lake NEVER jump or swap — daylight smoothly blooms over 900ms!
 * - Interactive sky Moon (Night) ↔ Sun (Day) button rendered right inside the canvas sky
 * - Pixel-verified lens glass origin (`0.7169, 0.6391`) & barrel angle (`-2.354 rad`)
 * - Pixel-verified inner lake water polygon (zero shimmer on pine trees or shoreline grass!)
 * - Authentic astronomical stars (radial bloom + tapered 4-point diffraction spikes)
 * - Soft feathered drifting atmospheric clouds (FreeAI-style mist wisps)
 * - Real dual-stage inverse-square candle flicker on tower windows & lantern (dims smoothly in Day)
 * - Centered animated 16-bit UFO (`/mobile/ufo-sprite.webp`) with golden `+` sparkles & warp-zip
 */

'use client';

import React, { useEffect, useImperativeHandle, useRef } from 'react';

export type MobileSceneMode = 'live' | 'quiet';

export const MOBILE_SCENE_STORAGE_KEY = 'exnihilo_mobile_scene_v1';

export function loadMobileSceneMode(): MobileSceneMode {
  if (typeof window === 'undefined') return 'live';
  try {
    return window.localStorage.getItem(MOBILE_SCENE_STORAGE_KEY) === 'quiet' ? 'quiet' : 'live';
  } catch {
    return 'live';
  }
}

export function saveMobileSceneMode(mode: MobileSceneMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MOBILE_SCENE_STORAGE_KEY, mode);
  } catch {}
}

export interface MobileLiveCanvasHandle {
  handleScenePointerMove: (clientX: number, clientY: number) => void;
  handleScenePointerLeave: () => void;
  handleSceneTap: (clientX: number, clientY: number) => boolean;
}

export interface MobileLiveCanvasProps {
  theme: 'dark' | 'light';
  mode: MobileSceneMode;
  /** Incremented whenever a real SQL query executes to pulse the telescope lens. */
  pulseNonce?: number;
}

export interface CoverRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export function computeCoverRect(
  natW: number,
  natH: number,
  viewW: number,
  viewH: number
): CoverRect {
  const scale = Math.max(viewW / natW, viewH / natH);
  const dw = natW * scale;
  const dh = natH * scale;
  return { dx: (viewW - dw) * 0.5, dy: viewH - dh, dw, dh };
}

// Visually verified via lens_check.png & lake_check.png on 756x1344 observatory-night.webp
const ANCHORS = {
  lensX: 0.7169,
  lensY: 0.6391,
  lensAngle: -2.354, // exact 45 deg vector matching painted brass barrel
  win1X: 0.7513,
  win1Y: 0.7502,
  win2X: 0.8585,
  win2Y: 0.7508,
  lanternX: 0.7954,
  lanternY: 0.821,
  // Tight open-water inner slices verified strictly clear of foreground pines & grass banks
  waterSlices: [
    [0.798, 0.315, 0.445],
    [0.808, 0.32, 0.495],
    [0.822, 0.33, 0.535],
    [0.836, 0.255, 0.545],
    [0.85, 0.285, 0.515],
    [0.862, 0.335, 0.478],
    [0.874, 0.355, 0.455],
  ] as ReadonlyArray<readonly [number, number, number]>,
};

function getLakeRowBounds(ny: number): [number, number] | null {
  const s = ANCHORS.waterSlices;
  if (ny < s[0][0] || ny > s[s.length - 1][0]) return null;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i];
    const b = s[i + 1];
    if (ny >= a[0] && ny <= b[0]) {
      const f = (ny - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
  }
  return null;
}

export function isPointInLake(nx: number, ny: number): boolean {
  const b = getLakeRowBounds(ny);
  if (!b) return false;
  return nx >= b[0] && nx <= b[1];
}

export function isPointNearTower(nx: number, ny: number): boolean {
  return nx >= 0.65 && nx <= 0.95 && ny >= 0.59 && ny <= 0.9;
}

export function isPointNearUfo(px: number, py: number, ux: number, uy: number): boolean {
  return Math.hypot(px - ux, py - uy) <= 46;
}

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export interface Star {
  nx: number;
  ny: number;
  size: number;
  hero: boolean;
  animated: boolean;
  baseAlpha: number;
  tint: 'white' | 'warm' | 'cool';
  phase: number;
  speed: number;
}

/** Jittered stratified sky stars + faint dust layer (zero diagonal streaks or clumps). */
export function generateSkyStars(): Star[] {
  const stars: Star[] = [];
  const skipStar = (nx: number, ny: number): boolean => {
    const nearMoon = Math.hypot(nx - 0.11, ny - 0.125) < 0.088;
    const nearUfo = Math.hypot((nx - 0.5) * 1.1, (ny - 0.145) * 1.7) < 0.16;
    const nearHeadline = ny > 0.22 && ny < 0.318 && nx > 0.08 && nx < 0.92;
    const insideComposer = ny > 0.335 && ny < 0.495 && nx > 0.06 && nx < 0.94;
    return nearMoon || nearUfo || nearHeadline || insideComposer;
  };

  // Primary 14x10 stratified grid guarantees natural even spacing across the night sky
  const cols = 14;
  const rows = 10;
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      idx++;
      const jx = 0.12 + seeded(idx * 31 + r * 7 + 13) * 0.76;
      const jy = 0.12 + seeded(idx * 47 + c * 11 + 29) * 0.76;
      const nx = 0.02 + ((c + jx) / cols) * 0.96;
      const ny = 0.055 + ((r + jy) / rows) * 0.51;
      if (skipStar(nx, ny)) continue;
      // Only ~16% softly twinkle; keep ~84% calm fixed dim stars
      const animated = seeded(idx * 59 + 5) < 0.17;
      const hero = animated && seeded(idx * 73 + 19) < 0.38 && ny > 0.075 && ny < 0.54;
      stars.push({
        nx,
        ny,
        size: hero ? 1.12 : animated ? 0.88 : 0.52 + seeded(idx * 19 + 71) * 0.4,
        hero,
        animated,
        baseAlpha: animated ? 0.42 + seeded(idx * 23 + 41) * 0.3 : 0.18 + seeded(idx * 17 + 37) * 0.28,
        tint: idx % 7 === 0 ? 'warm' : idx % 5 === 0 ? 'cool' : 'white',
        phase: seeded(idx * 29 + 91) * Math.PI * 2,
        speed: 0.7 + seeded(idx * 37 + 111) * 1.1,
      });
    }
  }

  // Secondary micro-dust fixed stars for depth (independent primes prevent linear correlation)
  for (let i = 0; i < 72; i++) {
    const nx = 0.02 + seeded(i * 101 + 313) * 0.96;
    const ny = 0.05 + seeded(i * 157 + 727) * 0.52;
    if (skipStar(nx, ny)) continue;
    stars.push({
      nx,
      ny,
      size: 0.45 + seeded(i * 43 + 97) * 0.32,
      hero: false,
      animated: false,
      baseAlpha: 0.14 + seeded(i * 61 + 193) * 0.22,
      tint: i % 5 === 0 ? 'cool' : i % 8 === 0 ? 'warm' : 'white',
      phase: 0,
      speed: 0,
    });
  }

  return stars;
}

interface CloudWisp {
  x: number;
  ny: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

interface Comet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
}

interface GlintBar {
  ny: number;
  frac: number;
  w: number;
  phase: number;
  speed: number;
  gold: boolean;
}

interface Wake {
  x: number;
  y: number;
  nx: number;
  ny: number;
  rx: number;
  maxRx: number;
  alpha: number;
}

interface Firefly {
  nx: number;
  ny: number;
  phase: number;
  amp: number;
}

interface Bird {
  x: number;
  y: number;
  vx: number;
  phase: number;
}

/** Crisp organic pinpoint star (subtle tight glow — zero giant blurry blobs!). */
function drawCraftedStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  alpha: number,
  hero: boolean,
  tint: Star['tint']
) {
  const rgb =
    tint === 'warm' ? '254, 243, 199' : tint === 'cool' ? '186, 230, 253' : '241, 245, 249';

  // Tight subtle halo (no bloated hazy discs!)
  const haloR = hero ? r * 3.8 : r * 2.1;
  const halo = ctx.createRadialGradient(x, y, 0.1, x, y, haloR);
  halo.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.45).toFixed(3)})`);
  halo.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, haloR, 0, Math.PI * 2);
  ctx.fill();

  if (hero) {
    // Razor-thin crisp 4-point pixel-fine sparkle cross
    const spike = r * 4.2 * (0.75 + alpha * 0.25);
    ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.78).toFixed(2)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(x - spike, y);
    ctx.lineTo(x + spike, y);
    ctx.moveTo(x, y - spike);
    ctx.lineTo(x, y + spike);
    ctx.stroke();
  }

  ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.05).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Soft multi-radial atmospheric drifting cloud wisp (seamless FreeAI feel, zero hard edges). */
function drawAtmosphericCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dayMix: number,
  alpha: number
) {
  const puffs = [
    { px: 0.18, py: 0.58, r: h * 0.85 },
    { px: 0.42, py: 0.42, r: h * 1.08 },
    { px: 0.64, py: 0.45, r: h * 1.02 },
    { px: 0.82, py: 0.6, r: h * 0.82 },
  ];
  // Interpolate Night twilight indigo mist -> Day warm white haze
  const rr = Math.round(92 + (255 - 92) * dayMix);
  const gg = Math.round(118 + (255 - 118) * dayMix);
  const bb = Math.round(186 + (255 - 186) * dayMix);
  const baseA = alpha * (0.65 + 0.35 * dayMix);

  for (const p of puffs) {
    const px = x + p.px * w;
    const py = y + p.py * h;
    const g = ctx.createRadialGradient(px, py - p.r * 0.12, p.r * 0.08, px, py, p.r);
    g.addColorStop(0, `rgba(${rr}, ${gg}, ${bb}, ${baseA.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${rr}, ${gg}, ${bb}, ${(baseA * 0.35).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rr}, ${gg}, ${bb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const MobileLiveCanvas = React.forwardRef<MobileLiveCanvasHandle, MobileLiveCanvasProps>(
  ({ theme, mode, pulseNonce = 0 }, ref) => {
    const wrapRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const themeRef = useRef(theme);
    const modeRef = useRef(mode);

    const stateRef = useRef({
      w: 390,
      h: 844,
      dayMix: theme === 'light' ? 1 : 0, // continuous 0 (Night) .. 1 (Day)
      sqlPulse: 0,
      towerBoost: 0,
      cover: { dx: 0, dy: 0, dw: 390, dh: 844 } as CoverRect,
      comets: [] as Comet[],
      wakes: [] as Wake[],
      birds: [] as Bird[],
      lastWakeAt: 0,
      lastPulseNonce: 0,
    });

    useEffect(() => {
      themeRef.current = theme;
    }, [theme]);

    useEffect(() => {
      modeRef.current = mode;
    }, [mode]);

    useEffect(() => {
      if (pulseNonce > 0 && pulseNonce !== stateRef.current.lastPulseNonce) {
        stateRef.current.lastPulseNonce = pulseNonce;
        stateRef.current.sqlPulse = 1;
        stateRef.current.towerBoost = 0.95;
      }
    }, [pulseNonce]);

    const toArtNorm = (lx: number, ly: number) => {
      const c = stateRef.current.cover;
      return { nx: (lx - c.dx) / c.dw, ny: (ly - c.dy) / c.dh };
    };

    useImperativeHandle(ref, () => ({
      handleScenePointerMove(clientX, clientY) {
        const el = wrapRef.current;
        if (!el || modeRef.current === 'quiet') return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        const { nx, ny } = toArtNorm(lx, ly);
        if (isPointNearTower(nx, ny)) {
          stateRef.current.towerBoost = Math.max(stateRef.current.towerBoost, 0.72);
        }
        const now = performance.now();
        if (isPointInLake(nx, ny) && now - stateRef.current.lastWakeAt > 170) {
          stateRef.current.lastWakeAt = now;
          stateRef.current.wakes.push({ x: lx, y: ly, nx, ny, rx: 3, maxRx: 22, alpha: 0.78 });
        }
      },
      handleScenePointerLeave() {},
      handleSceneTap(clientX, clientY) {
        const el = wrapRef.current;
        if (!el || modeRef.current === 'quiet') return false;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        const st = stateRef.current;
        const { nx, ny } = toArtNorm(lx, ly);
        if (isPointNearTower(nx, ny)) {
          st.towerBoost = 1;
          st.sqlPulse = Math.max(st.sqlPulse, 1);
          return true;
        }
        if (isPointInLake(nx, ny)) {
          st.wakes.push({ x: lx, y: ly, nx, ny, rx: 4, maxRx: 30, alpha: 0.92 });
          return true;
        }
        if (ly < st.h * 0.52) {
          if (themeRef.current === 'dark') {
            st.comets.push({
              x: Math.max(12, lx - 54),
              y: Math.max(14, ly - 22),
              vx: 235,
              vy: 94,
              len: 84,
              life: 0.9,
              maxLife: 0.9,
            });
          } else {
            st.birds.push({ x: Math.max(-16, lx - 36), y: ly, vx: 32, phase: 0 });
          }
          return true;
        }
        return false;
      },
    }), []);

    useEffect(() => {
      const wrap = wrapRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Load unified illustration once for real physical water-reflection wave displacement!
      const artImg = new Image();
      artImg.decoding = 'async';
      artImg.src = '/mobile/observatory-night.webp';
      let artReady = false;
      artImg.onload = () => {
        artReady = true;
      };

      // Dense natural night sky: stratified calm fixed dim stars + few gentle twinkles
      const stars: Star[] = generateSkyStars();

      // Soft hovering atmospheric cloud wisps drifting across twilight ridge (FreeAI feel)
      const cloudWisps: CloudWisp[] = [
        { x: -0.08, ny: 0.48, w: 180, h: 36, speed: 0.0085, alpha: 0.18 },
        { x: 0.36, ny: 0.44, w: 220, h: 42, speed: 0.006, alpha: 0.16 },
        { x: 0.78, ny: 0.52, w: 165, h: 34, speed: 0.0072, alpha: 0.17 },
      ];

      // Strictly inside verified open water polygon (`lake_check.png`), perspective scaled
      const glints: GlintBar[] = Array.from({ length: 20 }, (_, i) => {
        const ny = 0.8 + (i / 20) * 0.072;
        const depth = (ny - 0.8) / 0.072; // 0 far .. 1 near
        return {
          ny,
          frac: 0.12 + seeded(i * 13 + 7) * 0.76,
          w: 2.5 + depth * 7 + seeded(i * 17) * 2.5,
          phase: seeded(i * 23) * Math.PI * 2,
          speed: 1.0 + seeded(i * 29) * 0.8,
          gold: ny > 0.81 && ny < 0.848 && i % 2 === 0, // mirrors painted amber sparkle pool!
        };
      });

      const fireflies: Firefly[] = Array.from({ length: 8 }, (_, i) => ({
        nx: i < 5 ? 0.62 + i * 0.07 : 0.09 + (i - 5) * 0.1,
        ny: i < 5 ? 0.835 + (i % 2) * 0.045 : 0.815 + (i % 2) * 0.045,
        phase: seeded(i * 31) * Math.PI * 2,
        amp: 6 + (i % 3) * 3,
      }));

      const reducedMotion =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

      let isVisible = true;
      let rafId = 0;
      let lastTs = performance.now();
      let t = 0;

      const resize = () => {
        const rect = wrap.getBoundingClientRect();
        const w = Math.max(240, Math.round(rect.width));
        const h = Math.max(360, Math.round(rect.height));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        stateRef.current.w = w;
        stateRef.current.h = h;
        stateRef.current.cover = computeCoverRect(756, 1344, w, h);
      };
      resize();

      const drawFrame = (dt: number) => {
        const st = stateRef.current;
        const { w, h, cover } = st;
        const targetDay = themeRef.current === 'light' ? 1 : 0;
        const isStatic = modeRef.current === 'quiet' || reducedMotion;

        // Smooth 900ms continuous Night <-> Day mix interpolation
        if (isStatic) {
          st.dayMix = targetDay;
        } else {
          st.dayMix += (targetDay - st.dayMix) * Math.min(1, dt * 3.8);
          if (Math.abs(targetDay - st.dayMix) < 0.002) st.dayMix = targetDay;
        }
        const dayMix = st.dayMix;
        const nightMix = 1 - dayMix;

        ctx.clearRect(0, 0, w, h);
        if (isStatic) return;

        t += dt;
        st.sqlPulse = Math.max(0, st.sqlPulse - dt * 0.72);
        st.towerBoost = Math.max(0, st.towerBoost - dt * 0.85);

        // 1. Drifting atmospheric cloud wisps (smoothly shifts indigo mist -> sunlit ivory!)
        for (const c of cloudWisps) {
          c.x = (c.x + c.speed * dt) % 1.48;
          drawAtmosphericCloud(ctx, (c.x - 0.24) * w, c.ny * h, c.w, c.h, dayMix, c.alpha);
        }

        // 2. Crafted Astronomical Stars & Comets (mostly calm fixed dim stars + few gentle twinkles!)
        if (nightMix > 0.02) {
          for (const s of stars) {
            const alpha = s.animated
              ? (s.baseAlpha * 0.45 + s.baseAlpha * 0.68 * Math.pow(0.5 + 0.5 * Math.sin(t * s.speed + s.phase), 1.6)) * nightMix
              : s.baseAlpha * nightMix;
            drawCraftedStar(ctx, s.nx * w, s.ny * h, s.size, alpha, s.hero, s.tint);
          }

          if (nightMix > 0.5 && Math.random() < dt * 0.1 && st.comets.length < 1) {
            st.comets.push({
              x: w * (0.08 + Math.random() * 0.34),
              y: h * (0.08 + Math.random() * 0.09),
              vx: 215,
              vy: 82,
              len: 78,
              life: 0.9,
              maxLife: 0.9,
            });
          }
          for (let i = st.comets.length - 1; i >= 0; i--) {
            const c = st.comets[i];
            c.x += c.vx * dt;
            c.y += c.vy * dt;
            c.life -= dt;
            if (c.life <= 0) { st.comets.splice(i, 1); continue; }
            const a = Math.sin((c.life / c.maxLife) * Math.PI) * nightMix;
            const mag = Math.hypot(c.vx, c.vy) || 1;
            const tx = c.x - (c.vx / mag) * c.len;
            const ty = c.y - (c.vy / mag) * c.len;
            const g = ctx.createLinearGradient(c.x, c.y, tx, ty);
            g.addColorStop(0, `rgba(255, 255, 255, ${(a * 0.95).toFixed(2)})`);
            g.addColorStop(0.3, `rgba(186, 230, 253, ${(a * 0.45).toFixed(2)})`);
            g.addColorStop(1, 'rgba(186, 230, 253, 0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }

        // 3. Daylight flapping birds (glide in naturally as dayMix rises!)
        if (dayMix > 0.35) {
          if (Math.random() < dt * 0.16 && st.birds.length < 3) {
            st.birds.push({ x: -16, y: h * (0.09 + Math.random() * 0.06), vx: 26 + Math.random() * 10, phase: Math.random() * 6 });
          }
          ctx.save();
          ctx.globalAlpha = Math.min(1, (dayMix - 0.35) / 0.65) * 0.56;
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.4;
          ctx.lineCap = 'round';
          for (let i = st.birds.length - 1; i >= 0; i--) {
            const b = st.birds[i];
            b.x += b.vx * dt;
            if (b.x > w + 18) { st.birds.splice(i, 1); continue; }
            const flap = Math.sin(t * 7.5 + b.phase) * 3.5;
            ctx.beginPath();
            ctx.moveTo(b.x - 5, b.y + flap);
            ctx.quadraticCurveTo(b.x - 2, b.y - 1.5, b.x, b.y);
            ctx.quadraticCurveTo(b.x + 2, b.y - 1.5, b.x + 5, b.y + flap);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 4. Pixel-EXACT Telescope Lens Glow & Volumetric Beam (verified on lens_check.png!)
        const lx = cover.dx + ANCHORS.lensX * cover.dw;
        const ly = cover.dy + ANCHORS.lensY * cover.dh;
        const beamAlpha = nightMix * (0.14 + st.sqlPulse * 0.24) + dayMix * st.sqlPulse * 0.14;
        if (beamAlpha > 0.01) {
          const beamLen = 152 + st.sqlPulse * 85;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(ANCHORS.lensAngle);
          // Outer soft atmospheric cone
          const outer = ctx.createLinearGradient(0, 0, beamLen, 0);
          outer.addColorStop(0, `rgba(224, 242, 254, ${(beamAlpha * 0.9).toFixed(3)})`);
          outer.addColorStop(0.28, `rgba(254, 249, 195, ${(beamAlpha * 0.48).toFixed(3)})`);
          outer.addColorStop(0.75, `rgba(186, 230, 253, ${(beamAlpha * 0.12).toFixed(3)})`);
          outer.addColorStop(1, 'rgba(186, 230, 253, 0)');
          ctx.fillStyle = outer;
          ctx.beginPath();
          ctx.moveTo(0, -3.5);
          ctx.lineTo(beamLen, -36);
          ctx.lineTo(beamLen, 36);
          ctx.lineTo(0, 3.5);
          ctx.closePath();
          ctx.fill();

          // Luminous inner core beam
          const inner = ctx.createLinearGradient(0, 0, beamLen * 0.65, 0);
          inner.addColorStop(0, `rgba(255, 255, 255, ${(beamAlpha * 0.95).toFixed(3)})`);
          inner.addColorStop(1, 'rgba(254, 249, 195, 0)');
          ctx.fillStyle = inner;
          ctx.beginPath();
          ctx.moveTo(0, -1.5);
          ctx.lineTo(beamLen * 0.65, -13);
          ctx.lineTo(beamLen * 0.65, 13);
          ctx.lineTo(0, 1.5);
          ctx.closePath();
          ctx.fill();

          // Floating dust motes drifting *along* the beam axis
          for (let m = 0; m < 8; m++) {
            const md = ((m * 0.16 + t * (0.06 + (m % 3) * 0.02)) % 0.84) + 0.08;
            const mx = md * beamLen;
            const my = Math.sin(t * 1.6 + m * 2.1) * (2 + md * 18);
            const ma = (1 - md) * nightMix * 0.72;
            if (ma > 0.04) {
              ctx.fillStyle = `rgba(254, 249, 195, ${ma.toFixed(2)})`;
              ctx.beginPath();
              ctx.arc(mx, my, 1.1, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
        // Tight optical glass specular glint sitting strictly inside the painted lens rim
        const lensGlow = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 11);
        lensGlow.addColorStop(0, `rgba(236, 254, 255, ${(0.65 + st.sqlPulse * 0.35).toFixed(2)})`);
        lensGlow.addColorStop(0.4, `rgba(56, 189, 248, ${(0.28 + 0.14 * Math.sin(t * 2.8)).toFixed(2)})`);
        lensGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = lensGlow;
        ctx.beginPath();
        ctx.arc(lx, ly, 11, 0, Math.PI * 2);
        ctx.fill();

        // 5. Realistic Dual-Stage Candle Glow on Painted Windows & Lantern (dims smoothly in Day!)
        if (nightMix > 0.03) {
          const flick =
            (0.84 + 0.16 * Math.sin(t * 6.2) + 0.08 * Math.sin(t * 13.1) + st.towerBoost * 0.45) *
            nightMix;
          const lights = [
            { x: cover.dx + ANCHORS.win1X * cover.dw, y: cover.dy + ANCHORS.win1Y * cover.dh, r: 24 },
            { x: cover.dx + ANCHORS.win2X * cover.dw, y: cover.dy + ANCHORS.win2Y * cover.dh, r: 22 },
            { x: cover.dx + ANCHORS.lanternX * cover.dw, y: cover.dy + ANCHORS.lanternY * cover.dh, r: 34 },
          ];
          for (const g of lights) {
            const outer = ctx.createRadialGradient(g.x, g.y, 1, g.x, g.y, g.r);
            outer.addColorStop(0, `rgba(254, 249, 195, ${(0.38 * flick).toFixed(3)})`);
            outer.addColorStop(0.32, `rgba(251, 191, 36, ${(0.22 * flick).toFixed(3)})`);
            outer.addColorStop(0.7, `rgba(234, 88, 12, ${(0.06 * flick).toFixed(3)})`);
            outer.addColorStop(1, 'rgba(234, 88, 12, 0)');
            ctx.fillStyle = outer;
            ctx.beginPath();
            ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 6. Physically displaced water reflections (ambient wave + REAL ripple wave distortion!)
        if (artReady && artImg.naturalWidth > 0 && artImg.naturalHeight > 0) {
          const natW = artImg.naturalWidth;
          const natH = artImg.naturalHeight;
          const s0 = ANCHORS.waterSlices[0][0];
          const s1 = ANCHORS.waterSlices[ANCHORS.waterSlices.length - 1][0];
          const startY = cover.dy + s0 * cover.dh;
          const endY = cover.dy + s1 * cover.dh;
          const stripPx = 2;

          ctx.save();
          if (dayMix > 0.02) {
            ctx.filter = `brightness(${(1 + 0.42 * dayMix).toFixed(2)}) saturate(${(1 + 0.12 * dayMix).toFixed(2)}) contrast(${(1 + 0.04 * dayMix).toFixed(2)}) sepia(${(0.08 * dayMix).toFixed(2)})`;
          }
          for (let py = startY; py < endY; py += stripPx) {
            const ny = (py - cover.dy) / cover.dh;
            const bounds = getLakeRowBounds(ny);
            if (!bounds) continue;
            const [lxN, rxN] = bounds;
            const rowCenterX = cover.dx + ((lxN + rxN) * 0.5) * cover.dw;

            // Gentle continuous ambient alpine water shimmer
            const depthF = (ny - s0) / Math.max(0.001, s1 - s0);
            let dispX =
              Math.sin(py * 0.24 + t * 2.1) * (0.7 + depthF * 1.4) +
              Math.sin(py * 0.1 - t * 1.25) * (0.4 + depthF * 0.7);

            // Real physical ripple wave displacement when user taps/drags water!
            for (let k = 0; k < st.wakes.length; k++) {
              const wk = st.wakes[k];
              const dyW = (py - wk.y) / 0.26; // perspective-matched vertical distance
              const dxW = rowCenterX - wk.x;
              const dist = Math.hypot(dxW * 0.22, dyW);
              const crestDist = dist - wk.rx;
              // Sinusoidal wave packet right along the expanding ripple crest
              if (Math.abs(crestDist) < 18) {
                const env = Math.cos((crestDist / 18) * Math.PI * 0.5);
                dispX += Math.sin(crestDist * 0.85) * env * env * wk.alpha * 6.5;
              }
            }

            // Clamp tiny edge margins slightly inward so banks never tear
            const safeL = lxN + 0.008;
            const safeR = rxN - 0.008;
            if (safeR <= safeL) continue;
            const sx = safeL * natW;
            const sw = (safeR - safeL) * natW;
            const sy = ny * natH;
            const sh = Math.max(1, (stripPx / cover.dh) * natH);
            const dx = cover.dx + safeL * cover.dw + dispX;
            const dw = (safeR - safeL) * cover.dw;
            ctx.drawImage(artImg, sx, sy, sw, sh, dx, py, dw, stripPx + 0.5);
          }
          ctx.restore();
        }

        // Crisp subtle surface shimmer dashes moving gently with the displaced water
        for (const gl of glints) {
          const b = getLakeRowBounds(gl.ny);
          if (!b) continue;
          const nx = b[0] + (b[1] - b[0]) * gl.frac;
          let sx = cover.dx + nx * cover.dw + Math.sin(t * 0.9 + gl.phase) * 2.5;
          const sy = cover.dy + gl.ny * cover.dh;
          // Shift sparkle glints with passing ripple crests too!
          for (let k = 0; k < st.wakes.length; k++) {
            const wk = st.wakes[k];
            const dist = Math.hypot((sx - wk.x) * 0.55, (sy - wk.y) / 0.26);
            const cd = dist - wk.rx;
            if (Math.abs(cd) < 14) {
              sx += Math.sin(cd * 0.7) * wk.alpha * 4;
            }
          }
          const a = Math.max(0, 0.08 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(t * gl.speed + gl.phase), 2.4));
          if (dayMix > 0.5) {
            ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.65).toFixed(2)})`;
          } else {
            ctx.fillStyle = gl.gold
              ? `rgba(254, 243, 199, ${(a * 0.56).toFixed(2)})`
              : `rgba(186, 230, 253, ${(a * 0.48).toFixed(2)})`;
          }
          ctx.beginPath();
          ctx.roundRect(sx - gl.w * 0.5, sy, gl.w, 1.3, 999);
          ctx.fill();
        }

        // 7. Realistic Multi-Ring Tapered Specular Water Ripples (clipped strictly inside water!)
        for (let i = st.wakes.length - 1; i >= 0; i--) {
          const wk = st.wakes[i];
          wk.rx += 30 * dt;
          wk.alpha -= 0.7 * dt;
          if (wk.alpha <= 0 || wk.rx > wk.maxRx) { st.wakes.splice(i, 1); continue; }
          const ry = wk.rx * 0.26;
          const rgb = dayMix > 0.5 ? '255, 255, 255' : '212, 242, 255';

          // Primary crest ring with front-facing specular highlight
          const g1 = ctx.createLinearGradient(wk.x, wk.y - ry, wk.x, wk.y + ry);
          g1.addColorStop(0, `rgba(${rgb}, ${(wk.alpha * 0.35).toFixed(2)})`);
          g1.addColorStop(0.5, `rgba(${rgb}, ${(wk.alpha * 0.14).toFixed(2)})`);
          g1.addColorStop(1, `rgba(${rgb}, ${(wk.alpha * 0.92).toFixed(2)})`);
          ctx.strokeStyle = g1;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(wk.x, wk.y, wk.rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Trailing secondary echo ring
          if (wk.rx > 7) {
            const r2 = wk.rx * 0.64;
            ctx.strokeStyle = `rgba(${rgb}, ${(wk.alpha * 0.48).toFixed(2)})`;
            ctx.lineWidth = 1.05;
            ctx.beginPath();
            ctx.ellipse(wk.x, wk.y, r2, r2 * 0.26, 0, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Subtle dark inner trough shadow under front rim for genuine 3D water depth
          if (wk.rx > 9) {
            ctx.strokeStyle = `rgba(15, 23, 42, ${(wk.alpha * (dayMix > 0.5 ? 0.12 : 0.26)).toFixed(2)})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.ellipse(wk.x, wk.y + 1.4, wk.rx * 0.94, ry * 0.9, 0, 0.12 * Math.PI, 0.88 * Math.PI);
            ctx.stroke();
          }
        }

        // 8. Soft Meadow Fireflies (Night -> fade gracefully into Day!)
        if (nightMix > 0.06) {
          for (const f of fireflies) {
            const fx = cover.dx + f.nx * cover.dw + Math.sin(t * 0.7 + f.phase) * f.amp;
            const fy = cover.dy + f.ny * cover.dh + Math.cos(t * 0.55 + f.phase) * (f.amp * 0.6);
            const g = Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + f.phase), 1.6) * nightMix;
            const fg = ctx.createRadialGradient(fx, fy, 0.3, fx, fy, 6.5);
            fg.addColorStop(0, `rgba(254, 249, 195, ${(0.9 * g).toFixed(2)})`);
            fg.addColorStop(0.5, `rgba(190, 242, 100, ${(0.28 * g).toFixed(2)})`);
            fg.addColorStop(1, 'rgba(190, 242, 100, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.arc(fx, fy, 6.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      };

      const loop = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        if (isVisible && !document.hidden) {
          drawFrame(dt);
        }
        if (modeRef.current === 'live' && !reducedMotion) {
          rafId = window.requestAnimationFrame(loop);
        }
      };

      drawFrame(0.016);
      if (modeRef.current === 'live' && !reducedMotion) {
        rafId = window.requestAnimationFrame(loop);
      }

      const io =
        typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver((entries) => {
              isVisible = entries.some((e) => e.isIntersecting);
            })
          : null;
      io?.observe(wrap);

      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
      ro?.observe(wrap);

      const onVis = () => {
        lastTs = performance.now();
      };
      document.addEventListener('visibilitychange', onVis);

      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        io?.disconnect();
        ro?.disconnect();
        document.removeEventListener('visibilitychange', onVis);
      };
    }, [mode]);

    return (
      <div
        ref={wrapRef}
        className={`ex-obs-backdrop ${theme === 'light' ? 'is-light' : 'is-dark'}`}
        data-testid="mobile-observatory-backdrop"
      >
        {/* ONE unified Observatory illustration transforming smoothly Night <-> Dawn! */}
        <div className="ex-obs-art" />
        {/* Smooth atmospheric golden-dawn sky wash crossfading over the exact same geometry */}
        <div className="ex-obs-daywash" />
        <canvas ref={canvasRef} className="ex-obs-canvas" />
      </div>
    );
  }
);

MobileLiveCanvas.displayName = 'MobileLiveCanvas';
