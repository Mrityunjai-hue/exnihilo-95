'use client';

/**
 * ResponsiveSheet.tsx — Adaptive Pointer-Driven Flagship Bottom Sheet
 */

import React, { useEffect, useRef, useState } from 'react';

interface ResponsiveSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function shouldDismissSheetSwipe(deltaY: number, velocityPxPerMs: number): boolean {
  return deltaY > 85 || (deltaY > 28 && velocityPxPerMs > 0.45);
}

export const ResponsiveSheet: React.FC<ResponsiveSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
}) => {
  const [isMobile, setIsMobile] = useState(true);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startYRef = useRef<number | null>(null);
  const lastSampleRef = useRef<{ y: number; t: number }>({ y: 0, t: 0 });
  const velocityRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setIsMobile(window.innerWidth < 1024);
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setDragOffsetY(0);
      setIsDragging(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMobile) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    startYRef.current = e.clientY;
    lastSampleRef.current = { y: e.clientY, t: performance.now() };
    velocityRef.current = 0;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startYRef.current === null) return;
    const rawDelta = e.clientY - startYRef.current;
    const now = performance.now();
    const dt = now - lastSampleRef.current.t;
    if (dt >= 8) {
      velocityRef.current = (e.clientY - lastSampleRef.current.y) / dt;
      lastSampleRef.current = { y: e.clientY, t: now };
    }
    setDragOffsetY(rawDelta >= 0 ? rawDelta : rawDelta * 0.22);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
    const shouldDismiss = shouldDismissSheetSwipe(dragOffsetY, velocityRef.current);
    setIsDragging(false);
    startYRef.current = null;
    if (shouldDismiss) {
      setDragOffsetY(0);
      onClose();
      return;
    }
    setDragOffsetY(0);
  };

  const dragRatio = Math.min(1, Math.max(0, dragOffsetY / 320));
  const backdropAlpha = Math.max(0.08, 0.52 * (1 - dragRatio));

  return (
    <div
      className="ex-flow-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99995,
        backgroundColor: `rgba(0, 0, 0, ${backdropAlpha.toFixed(3)})`,
        backdropFilter: `blur(${Math.max(2, 8 * (1 - dragRatio)).toFixed(1)}px)`,
        WebkitBackdropFilter: `blur(${Math.max(2, 8 * (1 - dragRatio)).toFixed(1)}px)`,
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '16px',
        boxSizing: 'border-box',
      }}
      onClick={onClose}
    >
      <div
        className={!isDragging && dragOffsetY === 0 ? 'ex-flow-sheet' : undefined}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isMobile ? '100%' : '580px',
          maxWidth: isMobile ? '100%' : '92vw',
          maxHeight: isMobile ? '89dvh' : '82vh',
          borderRadius: isMobile ? '24px 24px 0 0' : '20px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: 'var(--m-shadow)',
          background: 'var(--m-elev)',
          color: 'var(--m-ink)',
          border: '1px solid var(--m-hair-strong)',
          borderBottom: isMobile ? 'none' : '1px solid var(--m-hair-strong)',
          transform: dragOffsetY !== 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : undefined,
        }}
      >
        {isMobile && (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            style={{
              padding: '10px 0 4px 0',
              display: 'flex',
              justifyContent: 'center',
              cursor: isDragging ? 'grabbing' : 'grab',
              touchAction: 'none',
            }}
          >
            <div
              style={{
                width: isDragging ? '44px' : '36px',
                height: '4px',
                borderRadius: '9999px',
                background: isDragging ? 'var(--m-accent)' : 'var(--m-hair-strong)',
                transition: 'width 160ms ease, background 160ms ease',
              }}
            />
          </div>
        )}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{
            padding: '10px 16px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexShrink: 0,
            borderBottom: '1px solid var(--m-hair)',
            touchAction: isMobile ? 'none' : undefined,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
            <span style={{ fontSize: '14.5px', fontWeight: 600, letterSpacing: '-0.015em', color: 'var(--m-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {title}
            </span>
            {subtitle && (
              <span style={{ fontSize: '11.5px', color: 'var(--m-ink-3)' }}>
                {subtitle}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ex-m-hdr-btn"
            style={{ width: '30px', height: '30px' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            overscrollBehavior: 'contain',
            padding: '14px 16px',
            background: 'var(--m-bg)',
          }}
        >
          {children}
        </div>

        {footer && (
          <div
            style={{
              padding: '11px 16px',
              borderTop: '1px solid var(--m-hair)',
              background: 'var(--m-elev)',
              flexShrink: 0,
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
