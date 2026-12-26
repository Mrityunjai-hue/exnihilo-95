/**
 * QuickOpenModal.tsx — Unified VS Code Quick Open (Ctrl+P) & Command Palette (>)
 *
 * - Default mode: searches open tabs, tables, history queries, and snippets
 * - Prefix with `>` (or open via Ctrl+Shift+P / Cmd+K): searches commands
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StudioBadge, StudioInput, StudioModal } from '../ui';

export interface QuickOpenItem {
  id: string;
  label: string;
  detail?: string;
  badge: string;
  kind: 'command' | 'tab' | 'table' | 'history' | 'snippet';
  action: () => void;
}

export interface QuickOpenModalProps {
  isOpen: boolean;
  initialMode: 'files' | 'commands';
  items: QuickOpenItem[];
  onClose: () => void;
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({
  isOpen,
  initialMode,
  items,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery(initialMode === 'commands' ? '>' : '');
    setSelectedIdx(0);
    setTimeout(() => inputRef.current?.focus(), 10);
  }, [isOpen, initialMode]);

  const isCommandMode = query.startsWith('>');
  const cleanQ = (isCommandMode ? query.slice(1) : query).trim().toLowerCase();

  const filtered = useMemo(() => {
    const pool = isCommandMode
      ? items.filter((i) => i.kind === 'command')
      : items.filter((i) => i.kind !== 'command');
    if (!cleanQ) return pool.slice(0, 30);
    return pool
      .filter(
        (i) =>
          i.label.toLowerCase().includes(cleanQ) ||
          (i.detail && i.detail.toLowerCase().includes(cleanQ)) ||
          i.badge.toLowerCase().includes(cleanQ)
      )
      .slice(0, 30);
  }, [items, isCommandMode, cleanQ]);

  const safeIdx = Math.min(selectedIdx, Math.max(0, filtered.length - 1));

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[safeIdx]?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, safeIdx]);

  return (
    <StudioModal
      isOpen={isOpen}
      instant
      title={isCommandMode ? 'Command Palette' : 'Quick Open'}
      subtitle={isCommandMode ? 'Type a command or clear > to search tabs & tables' : 'Search tabs, tables, history, snippets — or type > for commands'}
      onClose={onClose}
      width={540}
    >
      <StudioInput
        ref={inputRef}
        placeholder={isCommandMode ? '> Search commands…' : 'Search tabs, tables, history, snippets…'}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelectedIdx(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIdx((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter' && filtered[safeIdx]) {
            e.preventDefault();
            filtered[safeIdx].action();
            onClose();
          }
        }}
      />

      <div className="ex-quickopen-list" role="listbox">
        {filtered.length === 0 ? (
          <div className="ex-sidebar-empty" style={{ padding: 18 }}>
            No matching {isCommandMode ? 'commands' : 'items'}.
          </div>
        ) : (
          filtered.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => { itemRefs.current[idx] = el; }}
              type="button"
              role="option"
              aria-selected={idx === safeIdx}
              className={`ex-quickopen-item ${idx === safeIdx ? 'is-active' : ''}`.trim()}
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={() => {
                item.action();
                onClose();
              }}
            >
              <span className="ex-quickopen-text">
                <span className="ex-quickopen-label">{item.label}</span>
                {item.detail && <span className="ex-quickopen-detail">{item.detail}</span>}
              </span>
              <StudioBadge tone={item.kind === 'command' ? 'info' : 'neutral'}>{item.badge}</StudioBadge>
            </button>
          ))
        )}
      </div>
    </StudioModal>
  );
};
