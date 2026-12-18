/**
 * useDraggable.ts — Viewport- and Container-Aware Window Dragging & Sizing Hook
 *
 * Keeps every internal window and dialog strictly bounded inside the active workspace
 * (.win95-desktop / Tauri .desktop-slab-content / browser viewport) on open, drag, and resize.
 */

import { useState, useCallback, useRef, useEffect } from 'react';

export interface Position {
  x: number;
  y: number;
}

export interface WindowBounds {
  width: number;
  height: number;
}

export interface DraggableOptions {
  /** Preferred dialog width in px when space permits. */
  preferredWidth?: number;
  /** Preferred dialog height in px when space permits. */
  preferredHeight?: number;
  /** Occupy full available workspace width/height minus margins (for IDE, Arena, Detective). */
  fillWorkspace?: boolean;
  /** Outer breathing room around the window inside workspace bounds (default: 10px). */
  margin?: number;
}

export interface ClampedWindowRect {
  x: number;
  y: number;
  width: number;
  height?: number;
  maxWidth: number;
  maxHeight: number;
}

export function getWorkspaceBounds(el?: HTMLElement | null): WindowBounds {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 760 };
  }
  const desktopEl =
    (el?.closest('.win95-desktop') as HTMLElement | null) ||
    (document.querySelector('.win95-desktop') as HTMLElement | null);

  if (desktopEl && desktopEl.clientWidth > 0 && desktopEl.clientHeight > 0) {
    return {
      width: desktopEl.clientWidth,
      height: desktopEl.clientHeight,
    };
  }

  const slabContent = document.querySelector('.desktop-slab-content') as HTMLElement | null;
  if (slabContent && slabContent.clientWidth > 0 && slabContent.clientHeight > 0) {
    return {
      width: slabContent.clientWidth,
      height: Math.max(240, slabContent.clientHeight - 30),
    };
  }

  return {
    width: window.innerWidth,
    height: Math.max(240, window.innerHeight - 30),
  };
}

export function clampWindowRect(
  pos: Position,
  bounds: WindowBounds,
  options: DraggableOptions & { actualWidth?: number; actualHeight?: number } = {}
): ClampedWindowRect {
  const margin = Math.max(0, options.margin ?? (options.fillWorkspace ? 12 : 8));
  const availW = Math.max(260, bounds.width - margin * 2);
  const availH = Math.max(180, bounds.height - margin * 2);

  const fitWidth = options.fillWorkspace
    ? options.preferredWidth
      ? Math.min(options.preferredWidth, availW)
      : availW
    : options.preferredWidth
    ? Math.min(options.preferredWidth, availW)
    : availW;

  const fitHeight = options.fillWorkspace
    ? options.preferredHeight
      ? Math.min(options.preferredHeight, availH)
      : availH
    : options.preferredHeight
    ? Math.min(options.preferredHeight, availH)
    : undefined;

  const effectiveW = Math.min(availW, Math.max(120, options.actualWidth || fitWidth));
  const effectiveH = Math.min(
    availH,
    Math.max(90, options.actualHeight || fitHeight || Math.min(340, availH))
  );

  const gapX = Math.min(margin, Math.max(0, Math.floor((bounds.width - effectiveW) / 2)));
  const gapY = Math.min(margin, Math.max(0, Math.floor((bounds.height - effectiveH) / 2)));
  const maxX = Math.max(gapX, bounds.width - effectiveW - gapX);
  const maxY = Math.max(gapY, bounds.height - effectiveH - gapY);

  return {
    x: Math.round(Math.max(gapX, Math.min(maxX, pos.x))),
    y: Math.round(Math.max(gapY, Math.min(maxY, pos.y))),
    width: Math.round(fitWidth),
    height: fitHeight !== undefined ? Math.round(fitHeight) : undefined,
    maxWidth: Math.round(availW),
    maxHeight: Math.round(availH),
  };
}

export function useDraggable(
  initialPosition: Position = { x: 80, y: 50 },
  options: DraggableOptions = {}
) {
  const windowRef = useRef<HTMLDivElement | null>(null);
  const optionsRef = useRef<DraggableOptions>(options);
  optionsRef.current = options;

  const [bounds, setBounds] = useState<WindowBounds>(() => getWorkspaceBounds());
  const [position, setPosition] = useState<Position>(() => {
    const initialBounds = getWorkspaceBounds();
    const clamped = clampWindowRect(initialPosition, initialBounds, options);
    return { x: clamped.x, y: clamped.y };
  });

  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0,
    mouseY: 0,
    startX: initialPosition.x,
    startY: initialPosition.y,
  });

  const syncBoundsAndClamp = useCallback(() => {
    const nextBounds = getWorkspaceBounds(windowRef.current);
    setBounds(nextBounds);
    setPosition((prev) => {
      const clamped = clampWindowRect(prev, nextBounds, {
        ...optionsRef.current,
        actualWidth: windowRef.current?.offsetWidth || undefined,
        actualHeight: windowRef.current?.offsetHeight || undefined,
      });
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      return { x: clamped.x, y: clamped.y };
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    syncBoundsAndClamp();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        syncBoundsAndClamp();
      });
      const target =
        (windowRef.current?.closest('.win95-desktop') as HTMLElement | null) ||
        (document.querySelector('.win95-desktop') as HTMLElement | null) ||
        (document.querySelector('.desktop-slab-content') as HTMLElement | null);
      if (target) ro.observe(target);
      if (windowRef.current) ro.observe(windowRef.current);
    }

    window.addEventListener('resize', syncBoundsAndClamp);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncBoundsAndClamp);
    };
  }, [syncBoundsAndClamp]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('button') || target.closest('input') || target.closest('select')) {
        return;
      }

      isDraggingRef.current = true;
      dragStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        startX: position.x,
        startY: position.y,
      };

      e.preventDefault();
    },
    [position]
  );

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;

      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      const liveBounds = getWorkspaceBounds(windowRef.current);

      const clamped = clampWindowRect(
        {
          x: dragStartRef.current.startX + deltaX,
          y: dragStartRef.current.startY + deltaY,
        },
        liveBounds,
        {
          ...optionsRef.current,
          margin: 0,
          actualWidth: windowRef.current?.offsetWidth || undefined,
          actualHeight: windowRef.current?.offsetHeight || undefined,
        }
      );

      setPosition({ x: clamped.x, y: clamped.y });
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const currentRect = clampWindowRect(position, bounds, {
    ...options,
    actualWidth: windowRef.current?.offsetWidth || undefined,
    actualHeight: windowRef.current?.offsetHeight || undefined,
  });

  return {
    position,
    setPosition,
    handleMouseDown,
    windowRef,
    bounds,
    fitWidth: currentRect.width,
    fitHeight: currentRect.height,
    maxWidth: currentRect.maxWidth,
    maxHeight: currentRect.maxHeight,
  };
}
