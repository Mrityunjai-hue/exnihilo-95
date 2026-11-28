'use client';

/**
 * CommandPalette.tsx — Power-User Cmd/Ctrl+K Studio Action & Table Jumper
 */

import React, { useEffect, useMemo, useState } from 'react';
import type { TableEntryDTO } from '../../engine/worker/catalogAdapter';
import { BoltSelectIcon, TablesArtifactIcon } from '../Brand/ExIcons';

export interface CommandPaletteAction {
  id: string;
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  actions: CommandPaletteAction[];
  tables: TableEntryDTO[];
  onSelectTable: (tableName: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  actions,
  tables,
  onSelectTable,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const items = useMemo(() => {
    const tableActions: CommandPaletteAction[] = (tables || []).map((t) => ({
      id: `tbl-${t.tableName}`,
      icon: '🗄️',
      label: `Query table: ${t.tableName} (${t.rowCount} rows)`,
      shortcut: 'SELECT *',
      onRun: () => onSelectTable(t.tableName),
    }));
    const all = [...actions, ...tableActions];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((a) => a.label.toLowerCase().includes(q));
  }, [actions, tables, onSelectTable, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '12vh',
      }}
      onClick={onClose}
    >
      <div
        className="win95-window ex-desktop-pop"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '490px',
          maxWidth: '92vw',
          boxShadow: '0 16px 40px rgba(0, 0, 0, 0.48)',
          background: 'var(--w95-gray, #c0c0c0)',
          color: 'var(--w95-text-color, #000000)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div className="win95-titlebar" style={{ padding: '4px 8px' }}>
          <div className="win95-titlebar-text" style={{ fontSize: '11px', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <BoltSelectIcon size={12} color="#ffffff" />
            <span>Command Palette</span>
          </div>
          <button className="win95-btn-titlebar" onClick={onClose}>
            ✕
          </button>
        </div>

        <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <input
            autoFocus
            type="text"
            className="win95-sunken"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or table name..."
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[selectedIdx]) {
                e.preventDefault();
                items[selectedIdx].onRun();
                onClose();
              }
            }}
            style={{
              width: '100%',
              padding: '6px 8px',
              fontSize: '12px',
              background: 'var(--w95-sunken-bg, #ffffff)',
              color: 'var(--w95-sunken-text, #000000)',
              boxSizing: 'border-box',
            }}
          />

          <div
            className="win95-sunken"
            style={{
              maxHeight: '280px',
              overflowY: 'auto',
              background: 'var(--w95-sunken-bg, #ffffff)',
              color: 'var(--w95-sunken-text, #000000)',
            }}
          >
            {items.length === 0 ? (
              <div style={{ padding: '12px', fontSize: '11px', color: '#64748b', textAlign: 'center' }}>
                No matching commands or tables.
              </div>
            ) : (
              items.map((item, idx) => {
                const isSelected = idx === selectedIdx;
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => {
                      item.onRun();
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      cursor: 'pointer',
                      fontSize: '11.5px',
                      backgroundColor: isSelected ? '#000080' : 'transparent',
                      color: isSelected ? '#ffffff' : 'inherit',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {item.id.startsWith('tbl-') ? (
                        <TablesArtifactIcon size={14} color={isSelected ? '#ffffff' : '#000080'} />
                      ) : (
                        <span>{item.icon}</span>
                      )}
                      <span>{item.label}</span>
                    </div>
                    {item.shortcut && (
                      <span style={{ fontSize: '10px', opacity: 0.75, fontFamily: 'var(--w95-mono)' }}>
                        {item.shortcut}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
