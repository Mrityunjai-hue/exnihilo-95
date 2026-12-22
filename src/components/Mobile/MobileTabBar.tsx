'use client';

/**
 * MobileTabBar.tsx — Floating Glass Pill Navigation (Exact Flagship Spec)
 * Keeps 1:1 pointer-drag thumb snapping across Chat · Tables (N) · Key.
 */

import React from 'react';
import { useFlowyPillDrag } from '../../hooks/useFlowyPillDrag';

export type MobileTabId = 'chat' | 'tables' | 'apikey';

interface MobileTabBarProps {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
  tableCount: number;
  hidden?: boolean;
  onTabSnap?: () => void;
}

const TABS: Array<{ id: MobileTabId; label: string; hasBadge?: boolean }> = [
  { id: 'chat', label: 'Chat' },
  { id: 'tables', label: 'Tables', hasBadge: true },
  { id: 'apikey', label: 'Key' },
];

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  onSelectTab,
  tableCount,
  hidden = false,
  onTabSnap,
}) => {
  const activeIdx = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab)
  );

  const { trackRef, isDragging, visualIndex, pillTransform, trackHandlers } = useFlowyPillDrag({
    count: TABS.length,
    activeIndex: activeIdx,
    onSelect: (idx) => {
      const target = TABS[idx];
      if (target) {
        onTabSnap?.();
        onSelectTab(target.id);
      }
    },
  });

  if (hidden) return null;

  return (
    <div
      style={{
        padding: '2px 20px calc(10px + env(safe-area-inset-bottom, 0px)) 20px',
        background: 'transparent',
        flexShrink: 0,
        zIndex: 50,
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      <nav
        ref={trackRef}
        aria-label="Mobile Navigation"
        {...trackHandlers}
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          alignItems: 'center',
          height: '50px',
          padding: '4px',
          borderRadius: '9999px',
          background: 'var(--m-nav-bg)',
          backdropFilter: 'blur(22px) saturate(140%)',
          WebkitBackdropFilter: 'blur(22px) saturate(140%)',
          border: '1px solid var(--m-hair-strong)',
          boxShadow: 'var(--m-shadow), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
          boxSizing: 'border-box',
          touchAction: 'pan-y',
          userSelect: 'none',
          cursor: isDragging ? 'grabbing' : 'pointer',
        }}
      >
        {/* Sliding Tonal Glass Thumb */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '4px',
            left: '4px',
            bottom: '4px',
            width: 'calc((100% - 8px) / 3)',
            transform: pillTransform,
            transition: isDragging ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
            borderRadius: '9999px',
            background: 'var(--m-nav-active)',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        {TABS.map((tab, idx) => {
          const isHighlighted = visualIndex === idx;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              style={{
                position: 'relative',
                zIndex: 1,
                height: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                borderRadius: '9999px',
                background: 'transparent',
                border: 'none',
                color: isHighlighted ? 'var(--m-ink)' : 'var(--m-ink-3)',
                fontWeight: isHighlighted ? 600 : 500,
                fontSize: '11.5px',
                cursor: isDragging ? 'grabbing' : 'pointer',
                padding: '0 6px',
                transition: 'color 160ms ease',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {tab.id === 'chat' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={isHighlighted ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              )}
              {tab.id === 'tables' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={isHighlighted ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <ellipse cx="12" cy="5" rx="8" ry="2.8" />
                  <path d="M4 5v14a8 2.8 0 0 0 16 0V5" />
                </svg>
              )}
              {tab.id === 'apikey' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={isHighlighted ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="8" cy="14" r="4" />
                  <path d="m11 11 9-9" />
                  <path d="m16 6 3 3" />
                </svg>
              )}
              <span>{tab.label}</span>
              {tab.hasBadge && tableCount > 0 && (
                <span
                  style={{
                    fontSize: '9px',
                    fontWeight: 700,
                    padding: '1px 5px',
                    borderRadius: '999px',
                    background: 'var(--m-accent-soft)',
                    color: 'var(--m-accent)',
                    lineHeight: 1.3,
                  }}
                >
                  {tableCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
