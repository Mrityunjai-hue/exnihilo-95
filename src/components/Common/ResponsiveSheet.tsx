'use client';

/**
 * ResponsiveSheet.tsx — Adaptive Pointer-Driven Liquid Sheet
 * Unified Pointer Events with flick-velocity dismissal, upward rubber-band stretch,
 * and live backdrop blur/opacity interpolation on mobile (< 1024px).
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
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events in tests may omit pointer capture
    }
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
    // Downward moves 1:1; upward pulls apply subtle rubber-band resistance
    setDragOffsetY(rawDelta >= 0 ? rawDelta : rawDelta * 0.22);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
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
  const backdropAlpha = Math.max(0.08, 0.5 * (1 - dragRatio));

  return (
    <div
      className="ex-flow-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99995,
        backgroundColor: `rgba(0, 0, 0, ${backdropAlpha.toFixed(3)})`,
        backdropFilter: `blur(${Math.max(1, 6 * (1 - dragRatio)).toFixed(1)}px)`,
        WebkitBackdropFilter: `blur(${Math.max(1, 6 * (1 - dragRatio)).toFixed(1)}px)`,
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '16px',
        boxSizing: 'border-box',
      }}
      onClick={onClose}
    >
      <div
        className={`win95-window ${!isDragging && dragOffsetY === 0 ? 'ex-flow-sheet' : ''}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isMobile ? '100%' : '580px',
          maxWidth: isMobile ? '100%' : '92vw',
          maxHeight: isMobile ? '89dvh' : '82vh',
          borderRadius: isMobile ? '22px 22px 0 0' : '14px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 -10px 36px rgba(0, 0, 0, 0.42)',
          background: 'rgba(192, 192, 192, 0.96)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          color: '#111827',
          borderTop: '2px solid rgba(255, 255, 255, 0.92)',
          borderLeft: isMobile ? 'none' : '2px solid #ffffff',
          borderRight: isMobile ? 'none' : '2px solid #808080',
          borderBottom: isMobile ? 'none' : '2px solid #808080',
          transform: dragOffsetY !== 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
          paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : undefined,
        }}
      >
        {/* Drag Handle Pill on Mobile */}
        {isMobile && (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            style={{
              padding: '9px 0 5px 0',
              display: 'flex',
              justifyContent: 'center',
              cursor: isDragging ? 'grabbing' : 'grab',
              touchAction: 'none',
            }}
          >
            <div
              style={{
                width: isDragging ? '48px' : '40px',
                height: '4.5px',
                borderRadius: '9999px',
                backgroundColor: isDragging ? 'rgba(0, 0, 128, 0.45)' : 'rgba(0, 0, 0, 0.28)',
                transition: 'width 180ms ease, background-color 180ms ease',
              }}
            />
          </div>
        )}

        {/* Titlebar */}
        <div
          className="win95-titlebar"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{
            padding: '7px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexShrink: 0,
            borderRadius: isMobile ? '12px 12px 0 0' : undefined,
            margin: isMobile ? '0 5px' : undefined,
            touchAction: isMobile ? 'none' : undefined,
          }}
        >
          <div className="win95-titlebar-text" style={{ fontSize: '12px', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <span>{title}</span>
            {subtitle && (
              <span style={{ opacity: 0.85, fontWeight: 'normal', marginLeft: '6px', fontSize: '10px' }}>
                {subtitle}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              minWidth: '28px',
              minHeight: '28px',
              borderRadius: '9999px',
              border: '1px solid rgba(255,255,255,0.45)',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              fontSize: '11px',
              fontWeight: 'bold',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Close"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            overscrollBehavior: 'contain',
            padding: '10px',
          }}
        >
          {children}
        </div>

        {footer && (
          <div
            style={{
              padding: '8px 10px',
              borderTop: '1px solid var(--w95-dark-gray, #808080)',
              background: 'var(--w95-gray, #c0c0c0)',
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
