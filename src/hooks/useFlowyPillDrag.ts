'use client';

/**
 * useFlowyPillDrag.ts — Shared 1:1 Pointer-Draggable Liquid-Glass Pill Physics
 *
 * Gives multi-stop segmented controls (MobileTabBar, [SQL | AI] toggle)
 * fluid thumb-drag tracking, rubber-band edge resistance, liquid swell,
 * live overlap highlight index, and velocity-aware release snapping.
 */

import { useRef, useState, useCallback, useEffect } from 'react';

export interface UseFlowyPillDragOptions {
  count: number;
  activeIndex: number;
  onSelect: (index: number) => void;
}

function applyRubberBand(px: number, maxPx: number): number {
  if (px < 0) {
    return px * 0.24;
  }
  if (px > maxPx) {
    return maxPx + (px - maxPx) * 0.24;
  }
  return px;
}

export function computeSnappedPillIndex(
  currentPx: number,
  velocityPxPerMs: number,
  stepPx: number,
  count: number
): number {
  if (stepPx <= 0 || count <= 1) return 0;
  const projected = currentPx + velocityPxPerMs * 90;
  const rawIdx = Math.round(projected / stepPx);
  return Math.max(0, Math.min(count - 1, rawIdx));
}

export function useFlowyPillDrag({ count, activeIndex, onSelect }: UseFlowyPillDragOptions) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragTranslatePx, setDragTranslatePx] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const gestureRef = useRef<{
    pointerId: number;
    startX: number;
    basePx: number;
    stepPx: number;
    maxPx: number;
    lastX: number;
    lastTime: number;
    velocityPxPerMs: number;
    moved: boolean;
  } | null>(null);

  // Sync out stale hover state when activeIndex changes externally
  useEffect(() => {
    if (!isDragging) {
      setHoverIndex(null);
      setDragTranslatePx(null);
    }
  }, [activeIndex, isDragging]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const track = trackRef.current;
      if (!track || count <= 1) return;

      const rect = track.getBoundingClientRect();
      const innerWidth = Math.max(1, rect.width - 8);
      const stepPx = innerWidth / count;
      const maxPx = stepPx * (count - 1);
      const basePx = activeIndex * stepPx;

      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        // ignore if synthetic pointer
      }

      gestureRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        basePx,
        stepPx,
        maxPx,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocityPxPerMs: 0,
        moved: false,
      };
    },
    [activeIndex, count]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;

      const dxTotal = e.clientX - g.startX;
      if (!g.moved && Math.abs(dxTotal) < 6) {
        return;
      }

      if (!g.moved) {
        g.moved = true;
        setIsDragging(true);
      }

      const now = performance.now();
      const dt = Math.max(4, now - g.lastTime);
      const instantVel = (e.clientX - g.lastX) / dt;
      // Exponential smoothing for velocity
      g.velocityPxPerMs = g.velocityPxPerMs * 0.4 + instantVel * 0.6;
      g.lastX = e.clientX;
      g.lastTime = now;

      // Determine anchor: if pointer started over another button, allow jumping toward finger X or sliding 1:1 from base
      const track = trackRef.current;
      let targetPx = g.basePx + dxTotal;
      if (track) {
        const rect = track.getBoundingClientRect();
        const fingerRelX = e.clientX - rect.left - 4 - g.stepPx * 0.5;
        // Smooth blend toward finger center if user grabbed outside active pill
        if (Math.abs(fingerRelX - targetPx) > g.stepPx * 0.65) {
          targetPx = fingerRelX;
        }
      }

      const damped = applyRubberBand(targetPx, g.maxPx);
      setDragTranslatePx(damped);

      const liveIdx = Math.max(0, Math.min(count - 1, Math.round(damped / g.stepPx)));
      setHoverIndex(liveIdx);
    },
    [count]
  );

  const finishGesture = useCallback(
    (e: React.PointerEvent<HTMLElement>, cancel = false) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      gestureRef.current = null;

      try {
        trackRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (g.moved && !cancel && dragTranslatePx !== null) {
        const snapped = computeSnappedPillIndex(
          dragTranslatePx,
          g.velocityPxPerMs,
          g.stepPx,
          count
        );
        setIsDragging(false);
        setDragTranslatePx(null);
        setHoverIndex(null);
        if (snapped !== activeIndex) {
          onSelect(snapped);
        }
        return;
      }

      // Tap case (< 6px drag) -> resolve index from tap X cleanly
      if (!cancel && trackRef.current) {
        const rect = trackRef.current.getBoundingClientRect();
        const relX = e.clientX - rect.left - 4;
        const tappedIdx = Math.max(0, Math.min(count - 1, Math.floor(relX / g.stepPx)));
        if (tappedIdx !== activeIndex) {
          onSelect(tappedIdx);
        }
      }

      setIsDragging(false);
      setDragTranslatePx(null);
      setHoverIndex(null);
    },
    [activeIndex, count, dragTranslatePx, onSelect]
  );

  const visualIndex = hoverIndex !== null ? hoverIndex : activeIndex;

  const pillTransform =
    isDragging && dragTranslatePx !== null
      ? `translateX(${dragTranslatePx}px) scale(1.06)`
      : `translateX(${activeIndex * 100}%) scale(1)`;

  return {
    trackRef,
    isDragging,
    visualIndex,
    pillTransform,
    trackHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => finishGesture(e, false),
      onPointerCancel: (e: React.PointerEvent<HTMLElement>) => finishGesture(e, true),
    },
  };
}
