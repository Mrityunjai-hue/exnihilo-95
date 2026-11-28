'use client';

/**
 * ResponsiveSheet.tsx — Adaptive Native Container
 * Renders as a swipe-to-dismiss bottom sheet on mobile (< 1024px)
 * and a centered classic dialog window on desktop (>= 1024px).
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
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setIsMobile(window.innerWidth < 1024);
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    if (!isOpen) setDragOffsetY(0);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const delta = (e.touches[0]?.clientY ?? touchStartYRef.current) - touchStartYRef.current;
    if (delta > 0) setDragOffsetY(delta);
  };

  const handleTouchEnd = () => {
    if (dragOffsetY > 85) {
      onClose();
    }
    setDragOffsetY(0);
    touchStartYRef.current = null;
  };

  return (
    <div
      className="ex-flow-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99995,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '16px',
        boxSizing: 'border-box',
      }}
      onClick={onClose}
    >
      <div
        className={`win95-window ${dragOffsetY === 0 ? 'ex-flow-sheet' : ''}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isMobile ? '100%' : '560px',
          maxWidth: isMobile ? '100%' : '92vw',
          maxHeight: isMobile ? '88dvh' : '82vh',
          borderRadius: isMobile ? '22px 22px 0 0' : '12px',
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
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: dragOffsetY === 0 ? 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
          paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : undefined,
        }}
      >
        {/* Drag Handle Pill on Mobile */}
        {isMobile && (
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            style={{
              padding: '8px 0 4px 0',
              display: 'flex',
              justifyContent: 'center',
              cursor: 'grab',
              touchAction: 'none',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '4px',
                borderRadius: '2px',
                backgroundColor: 'rgba(0, 0, 0, 0.28)',
              }}
            />
          </div>
        )}

        {/* Titlebar */}
        <div
          className="win95-titlebar"
          onTouchStart={isMobile ? handleTouchStart : undefined}
          onTouchMove={isMobile ? handleTouchMove : undefined}
          onTouchEnd={isMobile ? handleTouchEnd : undefined}
          style={{
            padding: '6px 10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexShrink: 0,
            borderRadius: isMobile ? '8px 8px 0 0' : undefined,
            margin: isMobile ? '0 4px' : undefined,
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
            className="win95-btn-titlebar"
            onClick={onClose}
            style={{ minWidth: '28px', minHeight: '28px', fontSize: '12px' }}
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
