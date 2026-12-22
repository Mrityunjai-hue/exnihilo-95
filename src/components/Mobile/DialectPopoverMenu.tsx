'use client';

import React, { useEffect } from 'react';
import { Dialect } from '../../engine/parser';
import { DialectBadgeMark } from '../Brand/ExIcons';

interface DialectPopoverMenuProps {
  isOpen: boolean;
  onClose: () => void;
  activeDialect: Dialect;
  onSelectDialect: (dialect: Dialect) => void;
}

const DIALECT_ITEMS: Array<{ id: Dialect; name: string; badge: string; description: string }> = [
  { id: 'PostgreSQL', name: 'PostgreSQL', badge: 'v16', description: 'ILIKE matching, ::casting, RETURNING clause' },
  { id: 'MySQL', name: 'MySQL', badge: 'v8.0', description: 'LIMIT offset, backtick quotes, GROUP_CONCAT' },
  { id: 'SQLite', name: 'SQLite', badge: 'WASM', description: 'Zero-latency in-memory SQLite 3.45' },
  { id: 'SSMS', name: 'SQL Server', badge: 'T-SQL', description: 'TOP N clauses, [Bracket] identifiers, DATEDIFF' },
];

export const DialectPopoverMenu: React.FC<DialectPopoverMenuProps> = ({
  isOpen,
  onClose,
  activeDialect,
  onSelectDialect,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <>
      <div
        className="ex-flow-backdrop"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1999,
          backgroundColor: 'rgba(0, 0, 0, 0.36)',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
        }}
        onClick={onClose}
      />

      <div
        className="ex-flow-popover"
        style={{
          position: 'fixed',
          top: 'calc(56px + env(safe-area-inset-top, 0px))',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'calc(100vw - 28px)',
          maxWidth: '336px',
          background: 'var(--m-elev)',
          borderRadius: '20px',
          border: '1px solid var(--m-hair-strong)',
          boxShadow: 'var(--m-shadow)',
          zIndex: 2000,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          padding: '10px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            padding: '2px 6px 9px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid var(--m-hair)',
            marginBottom: '8px',
          }}
        >
          <span style={{ fontSize: '10.5px', fontWeight: 600, color: 'var(--m-ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
            SQL Dialect
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="ex-m-hdr-btn" style={{ width: '26px', height: '26px' }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          {DIALECT_ITEMS.map((item) => {
            const isActive = activeDialect === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="ex-flow-press"
                onClick={() => { onSelectDialect(item.id); onClose(); }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  borderRadius: '13px',
                  padding: '9px 11px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  cursor: 'pointer',
                  background: isActive ? 'var(--m-accent-soft)' : 'transparent',
                  border: isActive ? '1px solid rgba(59, 130, 246, 0.28)' : '1px solid transparent',
                  color: 'var(--m-ink)',
                }}
              >
                <div style={{ paddingTop: '2px', flexShrink: 0 }}>
                  <DialectBadgeMark dialect={item.id} size={18} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--m-ink)' }}>{item.name}</span>
                    <span style={{ fontSize: '9px', fontWeight: 600, padding: '1px 6px', borderRadius: '999px', background: 'var(--m-soft)', color: 'var(--m-ink-3)' }}>
                      {item.badge}
                    </span>
                    {isActive && (
                      <svg style={{ marginLeft: 'auto' }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--m-accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12 4.5 4.5L19 7" />
                      </svg>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--m-ink-3)', marginTop: '2px', lineHeight: 1.35 }}>
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
