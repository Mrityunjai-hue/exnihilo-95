'use client';

/**
 * MobileTabBar.tsx — Native Bottom Tab Bar (< 1024px)
 * Touch-safe 44px+ hitboxes, auto-hides cleanly when soft keyboard opens.
 */

import React from 'react';

export type MobileTabId = 'chat' | 'tables' | 'insights' | 'more';

interface MobileTabBarProps {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
  tableCount: number;
  hidden?: boolean;
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  onSelectTab,
  tableCount,
  hidden = false,
}) => {
  if (hidden) return null;

  const tabs: Array<{ id: MobileTabId; icon: string; label: string; badge?: number }> = [
    { id: 'chat', icon: '💬', label: 'Chat' },
    { id: 'tables', icon: '🗄️', label: 'Tables', badge: tableCount },
    { id: 'insights', icon: '📊', label: 'Insights' },
    { id: 'more', icon: '⚙️', label: 'More' },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="win95-window"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-around',
        height: '56px',
        minHeight: '56px',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        background: 'var(--w95-gray, #d4d0c8)',
        borderTop: '2px solid var(--w95-white, #ffffff)',
        flexShrink: 0,
        zIndex: 50,
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            style={{
              flex: 1,
              minHeight: '44px',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2px',
              background: isActive ? 'rgba(0, 0, 128, 0.1)' : 'transparent',
              border: 'none',
              borderTop: isActive ? '2px solid #000080' : '2px solid transparent',
              color: isActive ? '#000080' : '#334155',
              fontWeight: isActive ? 800 : 600,
              fontSize: '10px',
              cursor: 'pointer',
              padding: '4px 2px',
              position: 'relative',
            }}
          >
            <span style={{ fontSize: '15px', lineHeight: 1 }}>
              {tab.icon}
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  style={{
                    marginLeft: '3px',
                    backgroundColor: isActive ? '#000080' : '#475569',
                    color: '#ffffff',
                    borderRadius: '8px',
                    padding: '0 4px',
                    fontSize: '9px',
                    fontWeight: 800,
                    verticalAlign: 'top',
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </span>
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
