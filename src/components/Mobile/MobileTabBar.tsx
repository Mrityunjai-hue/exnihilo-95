'use client';

/**
 * MobileTabBar.tsx — Liquid-Glass Pill Bottom Tab Bar (< 1024px)
 * All tabs are smooth pills with a gliding liquid-glass selection capsule
 * nested inside an OG Windows 95 Silver curved dock.
 */

import React from 'react';

export type MobileTabId = 'chat' | 'tables' | 'insights' | 'apikey';

interface MobileTabBarProps {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
  tableCount: number;
  hidden?: boolean;
}

const TABS: Array<{ id: MobileTabId; icon: string; label: string; hasBadge?: boolean }> = [
  { id: 'chat', icon: '💬', label: 'Chat' },
  { id: 'tables', icon: '🗄️', label: 'Tables', hasBadge: true },
  { id: 'insights', icon: '📊', label: 'Insights' },
  { id: 'apikey', icon: '🔑', label: 'API Key' },
];

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  onSelectTab,
  tableCount,
  hidden = false,
}) => {
  if (hidden) return null;

  const activeIdx = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab)
  );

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
        aria-label="Mobile Navigation"
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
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
        }}
      >
        {/* Sliding Liquid-Glass Active Pill Indicator */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '4px',
            left: '4px',
            bottom: '4px',
            width: 'calc((100% - 8px) / 4)',
            transform: `translateX(${activeIdx * 100}%)`,
            transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
            borderRadius: '9999px',
            background: 'linear-gradient(135deg, rgba(0, 0, 128, 0.9) 0%, rgba(16, 132, 208, 0.85) 100%)',
            backdropFilter: 'blur(12px) saturate(160%)',
            WebkitBackdropFilter: 'blur(12px) saturate(160%)',
            boxShadow:
              'inset 0 1px 1.5px rgba(255, 255, 255, 0.6), inset 0 -1px 2px rgba(0, 0, 48, 0.35), 0 4px 12px rgba(0, 81, 212, 0.32)',
            border: '1px solid rgba(255, 255, 255, 0.42)',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className="ex-flow-press"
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
                color: isActive ? '#ffffff' : '#111827',
                fontWeight: isActive ? 700 : 600,
                fontSize: '10px',
                cursor: 'pointer',
                padding: '2px',
                transition: 'color 240ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <span style={{ fontSize: '13.5px', lineHeight: 1 }}>
                {tab.icon}
                {tab.hasBadge && tableCount > 0 && (
                  <span
                    style={{
                      marginLeft: '3px',
                      backgroundColor: isActive ? 'rgba(255,255,255,0.92)' : '#000080',
                      color: isActive ? '#000080' : '#ffffff',
                      borderRadius: '9999px',
                      padding: '0 5px',
                      fontSize: '8.5px',
                      fontWeight: 800,
                      verticalAlign: 'top',
                      transition: 'background-color 240ms ease, color 240ms ease',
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
