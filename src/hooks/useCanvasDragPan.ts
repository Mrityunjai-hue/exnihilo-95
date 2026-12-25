/**
 * src/hooks/useCanvasDragPan.ts — Smooth background drag-to-pan for scrollable ML workspaces.
 * Leaves native mouse-wheel/trackpad scrollbars intact and ignores interactive controls.
 */

import { useCallback, useRef, useState } from 'react';

const INTERACTIVE_SEL =
  'button, a, input, textarea, select, label, [role="button"], [role="slider"], [data-no-pan="true"], .nc-cv-stage';

export function useCanvasDragPan<T extends HTMLElement>() {
  const scrollRef = useRef<T>(null);
  const dragRef = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const [panning, setPanning] = useState(false);

  const onPointerDown = useCallback((e: React.PointerEvent<T>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const el = scrollRef.current;
    if (!el) return;
    const target = e.target as HTMLElement | null;
    if (e.button === 0 && target?.closest(INTERACTIVE_SEL)) return;
    // Allow text selection inside pre/code blocks unless middle-clicking
    if (e.button === 0 && target?.closest('pre, code, p, span.nc-text-chip, .nc-tok')) return;

    dragRef.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
    setPanning(true);
    el.setPointerCapture?.(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<T>) => {
    const d = dragRef.current;
    const el = scrollRef.current;
    if (!d || !el) return;
    el.scrollLeft = d.sl - (e.clientX - d.x);
    el.scrollTop = d.st - (e.clientY - d.y);
  }, []);

  const endPan = useCallback((e: React.PointerEvent<T>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setPanning(false);
    scrollRef.current?.releasePointerCapture?.(e.pointerId);
  }, []);

  return {
    scrollRef,
    panning,
    panHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endPan,
      onPointerCancel: endPan,
      onPointerLeave: endPan,
    },
  };
}
