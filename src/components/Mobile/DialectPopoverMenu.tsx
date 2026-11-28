'use client';

import React, { useEffect } from 'react';
import { Dialect } from '../../engine/parser';
import { DialectBadgeMark, VerifiedSealIcon } from '../Brand/ExIcons';

interface DialectPopoverMenuProps {
  isOpen: boolean;
  onClose: () => void;
  activeDialect: Dialect;
  onSelectDialect: (dialect: Dialect) => void;
}

interface DialectItem {
  id: Dialect;
  icon: string;
  name: string;
  badge: string;
  description: string;
}

const DIALECT_ITEMS: DialectItem[] = [
  {
    id: 'SQLite',
    icon: '🪶',
    name: 'SQLite',
    badge: 'WASM Default',
    description: 'In-memory zero-latency execution • Browser SQLite 3.45',
  },
  {
    id: 'MySQL',
    icon: '🐬',
    name: 'MySQL',
    badge: 'v8.0',
    description: 'LIMIT offset, backtick quotes `col`, GROUP_CONCAT',
  },
  {
    id: 'PostgreSQL',
    icon: '🐘',
    name: 'PostgreSQL',
    badge: 'v16',
    description: 'ILIKE pattern matching, ::casting, RETURNING clause',
  },
  {
    id: 'SSMS',
    icon: '🏢',
    name: 'SSMS',
    badge: 'T-SQL',
    description: 'TOP N clauses, [Bracket] identifiers, DATEDIFF syntax',
  },
];

export const DialectPopoverMenu: React.FC<DialectPopoverMenuProps> = ({
  isOpen,
  onClose,
  activeDialect,
  onSelectDialect,
}) => {
  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop overlay for click-outside dismissal */}
      <div
        className="ex-flow-backdrop"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1999,
          backgroundColor: 'rgba(0, 0, 0, 0.28)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
        }}
        onClick={onClose}
      />

      {/* Floating Curved Liquid-Glass Win95 Popover Card */}
      <div
        className="ex-flow-popover"
        style={{
          position: 'fixed',
          top: '56px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'calc(100vw - 28px)',
          maxWidth: '328px',
          backgroundColor: 'rgba(192, 192, 192, 0.92)',
          backdropFilter: 'blur(22px) saturate(160%)',
          WebkitBackdropFilter: 'blur(22px) saturate(160%)',
          borderRadius: '20px',
          borderTop: '2px solid rgba(255, 255, 255, 0.9)',
          borderLeft: '2px solid rgba(255, 255, 255, 0.9)',
          borderBottom: '2px solid #808080',
          borderRight: '2px solid #808080',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.4)',
          zIndex: 2000,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          padding: '8px',
          boxSizing: 'border-box',
          fontFamily: "'Segoe UI', Tahoma, sans-serif",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '4px 8px 8px 8px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #e2ded5',
            marginBottom: '6px',
          }}
        >
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              color: '#0f172a',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}
          >
            Select Active Dialect
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{
              backgroundColor: '#e2ded5',
              border: 'none',
              borderRadius: '50%',
              width: '22px',
              height: '22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              cursor: 'pointer',
              color: '#64748b',
              fontWeight: 'bold',
            }}
            title="Close menu"
          >
            ✕
          </button>
        </div>

        {/* Dialect Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          {DIALECT_ITEMS.map((item) => {
            const isActive = activeDialect === item.id;
            return (
              <div
                key={item.id}
                onClick={() => {
                  onSelectDialect(item.id);
                  onClose();
                }}
                style={{
                  borderRadius: '9999px',
                  padding: '9px 14px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  cursor: 'pointer',
                  backgroundColor: isActive ? undefined : 'rgba(255, 255, 255, 0.9)',
                  backgroundImage: isActive ? 'linear-gradient(135deg, rgba(0, 0, 128, 0.9) 0%, rgba(16, 132, 208, 0.86) 100%)' : 'none',
                  border: isActive ? '1px solid rgba(255, 255, 255, 0.48)' : '1px solid #a3a3a3',
                  color: isActive ? '#ffffff' : '#000000',
                  boxShadow: isActive ? 'inset 0 1px 1px rgba(255,255,255,0.55), 0 4px 14px rgba(0, 81, 212, 0.3)' : 'none',
                  transition: 'all 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <div
                  style={{
                    width: '18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    paddingTop: '2px',
                  }}
                >
                  {isActive && <VerifiedSealIcon size={15} color="#4ade80" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <DialectBadgeMark dialect={item.id} size={17} />
                    <span style={{ fontSize: '12px', fontWeight: 800 }}>{item.name}</span>
                    <span
                      style={{
                        fontSize: '9px',
                        fontWeight: 700,
                        padding: '1px 5px',
                        borderRadius: '6px',
                        backgroundColor: isActive ? 'rgba(255, 255, 255, 0.25)' : '#e2e8f0',
                        color: isActive ? '#ffffff' : '#475569',
                      }}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '10px',
                      color: isActive ? '#e0f2fe' : '#64748b',
                      marginTop: '2px',
                      lineHeight: '1.3',
                    }}
                  >
                    {item.description}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};
