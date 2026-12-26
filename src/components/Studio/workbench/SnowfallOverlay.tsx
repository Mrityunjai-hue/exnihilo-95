/**
 * SnowfallOverlay.tsx — Interactive Ambient Snowfall with Ledge Accumulation
 *
 * Pure click-through `<canvas>` overlay (`pointer-events: none`) that:
 * - Renders gentle multi-depth drifting snowflakes (warm pearl on dark, frost-tinted on light)
 * - Detects visible Studio element ledges and accumulates soft rounded snow caps
 * - Lets users sweep/brush snow off interactively with cursor or touch movement
 * - Automatically pauses when hidden and cleans up cleanly when toggled off
 */

'use client';

import React, { useEffect, useRef } from 'react';

export interface SnowfallOverlayProps {
  active: boolean;
  scheme: 'dark' | 'light';
  /** Changes on route/view/overlay switches so stale ledges clear on the exact frame. */
  viewKey?: string;
  /** Increment to puff all settled snowdrifts away in a soothing flurry. */
  clearNonce?: number;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  amp: number;
  alpha: number;
  burst?: boolean;
  life?: number;
}

interface Ledge {
  id: string;
  x1: number;
  x2: number;
  y: number;
  buckets: Float32Array;
}

const BUCKET_PX = 4;
const MAX_CAP_PX = 10;
const BRUSH_RADIUS = 38;
const LEDGE_SELECTORS = [
  '.ex-nb-cell.is-active',
  '.ex-nb-cell',
  '.ex-nb-focus-top',
  '.ex-nb-kpi-strip',
  '.ex-nb-btn-primary',
  '.ex-run-btn',
  '.ex-card',
  '.ex-results-pane',
  '.ex-statusbar',
].join(', ');

function smoothStepCopy(prev: Map<string, Ledge>, nextRaw: Array<{ id: string; x1: number; x2: number; y: number }>, seedOnEmpty: boolean): Ledge[] {
  const out: Ledge[] = [];
  for (const r of nextRaw) {
    const width = r.x2 - r.x1;
    if (width < 36) continue;
    const count = Math.max(4, Math.ceil(width / BUCKET_PX));
    const old = prev.get(r.id);
    const buckets = new Float32Array(count);
    if (old && Math.abs(old.x1 - r.x1) < 12 && Math.abs(old.y - r.y) < 12) {
      const n = Math.min(count, old.buckets.length);
      for (let i = 0; i < n; i++) buckets[i] = old.buckets[i];
    } else if (seedOnEmpty) {
      // Soft initial dusting so snowfall feels cozy immediately on toggle
      const waveOffset = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const edge = Math.sin((i / Math.max(1, count - 1)) * Math.PI);
        const ripple = 0.65 + 0.35 * Math.sin(i * 0.24 + waveOffset);
        buckets[i] = Math.max(0, Math.min(MAX_CAP_PX * 0.55, edge * ripple * (2.6 + Math.random() * 1.4)));
      }
    }
    out.push({ id: r.id, x1: r.x1, x2: r.x2, y: r.y, buckets });
  }
  return out;
}

function isVisiblyUnclipped(el: Element, rect: DOMRect, vw: number, vh: number): boolean {
  if (rect.width < 48 || rect.height < 18) return false;
  if (rect.top < 12 || rect.top > vh - 18) return false;
  if (rect.right < 0 || rect.left > vw) return false;
  const scrollParent = el.closest('.ex-nb-cells, .ex-nb-focus-body, .ex-settings-body, .ex-market-list');
  if (scrollParent && scrollParent !== el) {
    const pRect = scrollParent.getBoundingClientRect();
    if (rect.top < pRect.top + 4 || rect.top > pRect.bottom - 10) return false;
  }
  return true;
}

export const SnowfallOverlay: React.FC<SnowfallOverlayProps> = ({
  active,
  scheme,
  viewKey = '',
  clearNonce = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const schemeRef = useRef(scheme);
  const ledgesRef = useRef<Ledge[]>([]);
  const flakesRef = useRef<Flake[]>([]);
  const clearHandledRef = useRef(clearNonce);
  const rescanFnRef = useRef<((dropTransient?: boolean) => void) | null>(null);
  const lastViewKeyRef = useRef(viewKey);

  schemeRef.current = scheme;

  // On view/modal/panel change, immediately drop stale ledges on the exact same frame
  useEffect(() => {
    if (!active) {
      lastViewKeyRef.current = viewKey;
      return;
    }
    if (lastViewKeyRef.current === viewKey) return;
    lastViewKeyRef.current = viewKey;

    // Immediately keep only the persistent bottom sill so zero ghost snow lingers mid-air
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);

    ledgesRef.current = ledgesRef.current.filter((l) => l.id === 'bottom_sill');
    const raf = window.requestAnimationFrame(() => {
      rescanFnRef.current?.(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [active, viewKey]);

  // One-click brush/shake clear triggered from status bar
  useEffect(() => {
    if (!active || clearNonce === clearHandledRef.current) return;
    clearHandledRef.current = clearNonce;
    const puffs: Flake[] = [];
    for (const ledge of ledgesRef.current) {
      for (let i = 0; i < ledge.buckets.length; i += 2) {
        const h = ledge.buckets[i];
        if (h > 0.6 && puffs.length < 180) {
          puffs.push({
            x: ledge.x1 + i * BUCKET_PX,
            y: ledge.y - h * 0.5,
            r: 1.4 + Math.random() * 1.8,
            vx: (Math.random() - 0.5) * 3.4,
            vy: -1.4 - Math.random() * 2.2,
            phase: Math.random() * Math.PI * 2,
            amp: 0.4,
            alpha: 0.85,
            burst: true,
            life: 1.0,
          });
        }
        ledge.buckets[i] = 0;
        if (i + 1 < ledge.buckets.length) ledge.buckets[i + 1] = 0;
      }
    }
    flakesRef.current.push(...puffs);
  }, [active, clearNonce]);

  useEffect(() => {
    if (!active) {
      ledgesRef.current = [];
      flakesRef.current = [];
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let w = window.innerWidth;
    let h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const makeFlake = (randomY: boolean): Flake => {
      const r = 1.0 + Math.random() * 2.1;
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -8 - Math.random() * 40,
        r,
        vy: 0.38 + r * 0.28 + Math.random() * 0.25,
        vx: -0.18 + Math.random() * 0.36,
        phase: Math.random() * Math.PI * 2,
        amp: 0.25 + Math.random() * 0.55,
        alpha: 0.35 + Math.random() * 0.5,
      };
    };

    const targetCount = w < 720 ? 52 : 96;
    flakesRef.current = Array.from({ length: targetCount }, () => makeFlake(true));

    const scanLedges = (seedOnEmpty: boolean, dropTransient = false) => {
      const prevMap = new Map<string, Ledge>();
      for (const l of ledgesRef.current) {
        if (!dropTransient || l.id === 'bottom_sill') prevMap.set(l.id, l);
      }

      const raw: Array<{ id: string; x1: number; x2: number; y: number }> = [];
      const nodes = document.querySelectorAll(LEDGE_SELECTORS);
      let idx = 0;
      for (const el of Array.from(nodes)) {
        if (idx > 28) break;
        const rect = el.getBoundingClientRect();
        if (!isVisiblyUnclipped(el, rect, w, h)) continue;
        const x1 = Math.max(0, Math.round(rect.left));
        const x2 = Math.min(w, Math.round(rect.right));
        // Deduplicate nearly identical Y edges on overlapping spans
        const y = Math.round(rect.top);
        const dup = raw.some((e) => Math.abs(e.y - y) < 6 && Math.max(e.x1, x1) < Math.min(e.x2, x2) - 24);
        if (dup) continue;
        const tag = el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : 'el';
        raw.push({ id: `${tag}_${Math.round(x1 / 12)}_${Math.round(y / 12)}`, x1, x2, y });
        idx++;
      }
      // Subtle resting ledge across the bottom statusbar seam
      raw.push({ id: 'bottom_sill', x1: 0, x2: w, y: Math.max(20, h - 30) });
      ledgesRef.current = smoothStepCopy(prevMap, raw, seedOnEmpty);
    };

    rescanFnRef.current = (dropTransient = false) => scanLedges(false, dropTransient);
    scanLedges(true);

    // Throttle DOM/layout/scroll rescans so rapid scrolling never forces per-frame reflows
    let scanTimer = 0;
    let scanRaf = 0;
    const scheduleRescan = () => {
      if (scanTimer) return;
      scanTimer = window.setTimeout(() => {
        scanTimer = 0;
        if (scanRaf) return;
        scanRaf = window.requestAnimationFrame(() => {
          scanRaf = 0;
          scanLedges(false);
        });
      }, 180);
    };

    const studioEl = document.querySelector('.ex-studio');
    const mutationObserver = studioEl && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => scheduleRescan())
      : null;
    mutationObserver?.observe(studioEl!, { childList: true, subtree: true });

    const resizeObserver = studioEl && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => scheduleRescan())
      : null;
    if (studioEl) resizeObserver?.observe(studioEl);

    // Interactive cursor/touch brush clearing
    let lastPx = -999;
    let lastPy = -999;
    const sweepAt = (px: number, py: number) => {
      const mvx = lastPx > -900 ? Math.max(-5, Math.min(5, (px - lastPx) * 0.28)) : 0;
      const mvy = lastPy > -900 ? Math.max(-4, Math.min(2, (py - lastPy) * 0.18 - 1.0)) : -1.2;
      lastPx = px;
      lastPy = py;

      for (const ledge of ledgesRef.current) {
        if (px < ledge.x1 - BRUSH_RADIUS || px > ledge.x2 + BRUSH_RADIUS) continue;
        if (Math.abs(py - ledge.y) > BRUSH_RADIUS + 8) continue;
        const startI = Math.max(0, Math.floor((px - BRUSH_RADIUS - ledge.x1) / BUCKET_PX));
        const endI = Math.min(ledge.buckets.length - 1, Math.ceil((px + BRUSH_RADIUS - ledge.x1) / BUCKET_PX));
        for (let i = startI; i <= endI; i++) {
          const bx = ledge.x1 + i * BUCKET_PX;
          const dist = Math.hypot(bx - px, ledge.y - py);
          if (dist > BRUSH_RADIUS) continue;
          const cur = ledge.buckets[i];
          if (cur <= 0.15) continue;
          const factor = 1 - dist / BRUSH_RADIUS;
          const removed = cur * Math.min(1, factor * 0.72 + 0.15);
          ledge.buckets[i] = Math.max(0, cur - removed);
          if (removed > 0.8 && flakesRef.current.length < targetCount + 190 && Math.random() < 0.65) {
            flakesRef.current.push({
              x: bx,
              y: ledge.y - cur * 0.6,
              r: 1.2 + Math.random() * 1.5,
              vx: mvx + (Math.random() - 0.5) * 1.8,
              vy: mvy - Math.random() * 1.1,
              phase: Math.random() * Math.PI * 2,
              amp: 0.35,
              alpha: 0.82,
              burst: true,
              life: 1.0,
            });
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => sweepAt(e.clientX, e.clientY);
    const onResize = () => {
      resize();
      scheduleRescan();
    };
    const onScroll = () => scheduleRescan();

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    let t = 0;
    const render = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(render);
        return;
      }
      t += 0.016;
      ctx.clearRect(0, 0, w, h);

      const isLight = schemeRef.current === 'light';
      const flakeRgb = isLight ? '152, 184, 224' : '248, 244, 236';
      const driftFill = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(246, 242, 234, 0.88)';
      const driftStroke = isLight ? 'rgba(130, 166, 212, 0.55)' : 'rgba(255, 255, 255, 0.25)';

      // 1. Draw soft settled snowdrifts on ledges
      ctx.fillStyle = driftFill;
      ctx.strokeStyle = driftStroke;
      ctx.lineWidth = isLight ? 1 : 0.7;

      for (const ledge of ledgesRef.current) {
        const b = ledge.buckets;
        let inRun = false;
        let runStart = 0;
        for (let i = 0; i <= b.length; i++) {
          const val = i < b.length ? b[i] : 0;
          if (val > 0.35 && !inRun) {
            inRun = true;
            runStart = i;
            ctx.beginPath();
            ctx.moveTo(ledge.x1 + i * BUCKET_PX, ledge.y + 0.5);
          }
          if (inRun && i < b.length && val > 0.35) {
            const x = ledge.x1 + i * BUCKET_PX + BUCKET_PX * 0.5;
            const y = ledge.y - val;
            ctx.lineTo(x, y);
          } else if (inRun) {
            const endX = ledge.x1 + (i - 1) * BUCKET_PX + BUCKET_PX;
            ctx.lineTo(endX, ledge.y + 0.5);
            ctx.lineTo(ledge.x1 + runStart * BUCKET_PX, ledge.y + 0.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            inRun = false;
          }
        }
      }

      // 2. Update & draw falling + brushed flakes
      const flakes = flakesRef.current;
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        if (f.burst) {
          f.vy += 0.055;
          f.vx *= 0.985;
          f.x += f.vx;
          f.y += f.vy;
          f.life = (f.life ?? 1) - 0.018;
          if (f.life <= 0 || f.y > h + 20) {
            flakes.splice(i, 1);
            continue;
          }
        } else {
          f.x += f.vx + Math.sin(t * 1.1 + f.phase) * f.amp * 0.55;
          f.y += f.vy;

          // Check landing on any ledge
          let landed = false;
          for (const ledge of ledgesRef.current) {
            if (f.x < ledge.x1 || f.x > ledge.x2) continue;
            const idx = Math.floor((f.x - ledge.x1) / BUCKET_PX);
            if (idx < 0 || idx >= ledge.buckets.length) continue;
            const surfaceY = ledge.y - ledge.buckets[idx];
            if (f.y >= surfaceY && f.y <= ledge.y + 6) {
              // Pile softly & relax neighbors for smooth rounded caps
              const deposit = f.r * 0.62;
              ledge.buckets[idx] = Math.min(MAX_CAP_PX, ledge.buckets[idx] + deposit);
              if (idx > 0) ledge.buckets[idx - 1] = Math.min(MAX_CAP_PX, ledge.buckets[idx - 1] + deposit * 0.45);
              if (idx < ledge.buckets.length - 1) ledge.buckets[idx + 1] = Math.min(MAX_CAP_PX, ledge.buckets[idx + 1] + deposit * 0.45);
              landed = true;
              break;
            }
          }

          if (landed || f.y > h + 10) {
            flakes[i] = makeFlake(false);
            continue;
          }
          if (f.x < -12) f.x = w + 10;
          if (f.x > w + 12) f.x = -10;
        }

        const alpha = f.burst ? f.alpha * (f.life ?? 1) : f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${flakeRgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
        if (isLight && !f.burst && f.r > 1.7) {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * 0.55, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(3)})`;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (scanTimer) window.clearTimeout(scanTimer);
      if (scanRaf) window.cancelAnimationFrame(scanRaf);
      rescanFnRef.current = null;
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="ex-snow-canvas"
      data-testid="snowfall-canvas"
      aria-hidden="true"
    />
  );
};
