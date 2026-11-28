'use client';

/**
 * MobileTabBar.tsx — Interactive Pointer-Draggable Liquid-Glass Pill Tab Bar (< 1024px)
 * Supports 1:1 thumb drag across tabs, liquid capsule swell, rubber-band edges,
 * live overlap highlight, and velocity-aware release snapping.
 */

import React from 'react';
import { useFlowyPillDrag } from '../../hooks/useFlowyPillDrag';
import { ChatArtifactIcon, KeyArtifactIcon, TablesArtifactIcon } from '../Brand/ExIcons';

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
  { id: 'apikey', label: 'API Key' },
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
        padding: '4px 8px calc(6px + env(safe-area-inset-bottom, 0px)) 8px',
        backgroundColor: '#008080',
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
          height: '52px',
          padding: '4px',
          borderRadius: '9999px',
          backgroundColor: 'rgba(192, 192, 192, 0.92)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderTop: '2px solid rgba(255, 255, 255, 0.9)',
          borderLeft: '2px solid rgba(255, 255, 255, 0.9)',
          borderBottom: '2px solid #808080',
          borderRight: '2px solid #808080',
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.25)',
          boxSizing: 'border-box',
          touchAction: 'pan-y',
          userSelect: 'none',
          cursor: isDragging ? 'grabbing' : 'pointer',
        }}
      >
        {/* Draggable Liquid-Glass Active Pill Indicator */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '4px',
            left: '4px',
            bottom: '4px',
            width: 'calc((100% - 8px) / 3)',
            transform: pillTransform,
            transition: isDragging ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
            borderRadius: '9999px',
            background: 'linear-gradient(135deg, rgba(0, 0, 128, 0.9) 0%, rgba(16, 132, 208, 0.85) 100%)',
            backdropFilter: 'blur(12px) saturate(165%)',
            WebkitBackdropFilter: 'blur(12px) saturate(165%)',
            boxShadow: isDragging
              ? 'inset 0 1px 2px rgba(255, 255, 255, 0.7), 0 6px 18px rgba(0, 81, 212, 0.42)'
              : 'inset 0 1px 1.5px rgba(255, 255, 255, 0.6), inset 0 -1px 2px rgba(0, 0, 48, 0.35), 0 4px 12px rgba(0, 81, 212, 0.32)',
            border: '1px solid rgba(255, 255, 255, 0.46)',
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
                minHeight: '42px',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '1px',
                borderRadius: '9999px',
                background: 'transparent',
                border: 'none',
                color: isHighlighted ? '#ffffff' : '#111827',
                fontWeight: isHighlighted ? 700 : 600,
                fontSize: '10px',
                cursor: isDragging ? 'grabbing' : 'pointer',
                padding: '2px',
                transition: 'color 180ms ease',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 1 }}>
                {tab.id === 'chat' && <ChatArtifactIcon size={16} color={isHighlighted ? '#ffffff' : '#0f172a'} />}
                {tab.id === 'tables' && <TablesArtifactIcon size={16} color={isHighlighted ? '#ffffff' : '#0f172a'} />}
                {tab.id === 'apikey' && <KeyArtifactIcon size={16} color={isHighlighted ? '#ffffff' : '#0f172a'} />}
                {tab.hasBadge && tableCount > 0 && (
                  <span
                    style={{
                      marginLeft: '4px',
                      backgroundColor: isHighlighted ? 'rgba(255,255,255,0.92)' : '#000080',
                      color: isHighlighted ? '#000080' : '#ffffff',
                      borderRadius: '9999px',
                      padding: '1px 5px',
                      fontSize: '8.5px',
                      fontWeight: 800,
                      transition: 'background-color 180ms ease, color 180ms ease',
                    }}
                  >
                    {tableCount}
                  </span>
                )}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
