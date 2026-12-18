/**
 * SQLDictionaryWindow.tsx — Clean Windows 95 Master-Detail SQL Dictionary & Reference
 * Designed for maximum readability, zero clutter, and comprehensive dialect reference.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { useDraggable } from '../../hooks/useDraggable';
import { WindowControls } from './WindowControls';
import {
  SQL_DICTIONARY_ITEMS,
  DIALECT_METADATA,
  DialectName,
  CommandCategory,
  SQLDictionaryItem,
} from '../../data/dialectCommands';
import { useTheme } from '../../hooks/useTheme';
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';

interface SQLDictionaryWindowProps {
  isOpen: boolean;
  isMinimized: boolean;
  zIndex: number;
  isMaximized?: boolean;
  onMaximize?: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onFocus: () => void;
  onTryInIde: (query: string, dialect: DialectName) => void;
}

export const SQLDictionaryWindow: React.FC<SQLDictionaryWindowProps> = ({
  isOpen,
  isMinimized,
  zIndex,
  isMaximized: propIsMaximized,
  onMaximize: propOnMaximize,
  onClose,
  onMinimize,
  onFocus,
  onTryInIde,
}) => {
  const { activeTheme } = useTheme();
  const isMac = activeTheme === 'macos-glass';
  const {
    position,
    handleMouseDown,
    windowRef,
    fitWidth,
    fitHeight,
    maxWidth,
    maxHeight,
  } = useDraggable({ x: 50, y: 20 }, { preferredWidth: 880, preferredHeight: 590, margin: 12 });
  const [internalMaximized, setInternalMaximized] = useState(false);
  const isMaximized = propIsMaximized !== undefined ? propIsMaximized : internalMaximized;
  const toggleMaximize = () => {
    if (propOnMaximize) {
      propOnMaximize();
    } else {
      setInternalMaximized((prev) => !prev);
    }
  };
  const [selectedDialect, setSelectedDialect] = useState<DialectName | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'supported' | 'coming_soon'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('dml-select');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const categories: CommandCategory[] = [
    'DML & Querying',
    'DDL & Schema',
    'Triggers & Stored Logic',
    'Transactions & Locks',
    'Null Handling',
    'String Functions',
    'Date & Time',
    'JSON & Semi-Structured',
    'Aggregate & Math',
    'Advanced & Windowing',
    'Procedural & Dynamic SQL',
    'GIS & Spatial',
    'Admin & Security',
  ];


  // Filter dictionary items
  const filteredItems = useMemo(() => {
    return SQL_DICTIONARY_ITEMS.filter((item) => {
      // Dialect filter
      if (selectedDialect !== 'ALL' && !item.dialects.includes(selectedDialect)) {
        return false;
      }
      // Status filter
      if (statusFilter !== 'ALL' && item.status !== statusFilter) {
        return false;
      }
      // Category filter
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.command.toLowerCase().includes(q);
        const matchSyntax = item.syntax.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        const matchNotes = item.notes?.toLowerCase().includes(q);
        if (!matchName && !matchSyntax && !matchDesc && !matchNotes) {
          return false;
        }
      }
      return true;
    });
  }, [selectedDialect, statusFilter, categoryFilter, searchQuery]);

  // Selected Item details
  const activeItem: SQLDictionaryItem = useMemo(() => {
    return (
      filteredItems.find((i) => i.id === selectedItemId) ||
      filteredItems[0] ||
      SQL_DICTIONARY_ITEMS[0]
    );
  }, [filteredItems, selectedItemId]);

  const handleCopyCode = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const windowStyle: React.CSSProperties = isMaximized
    ? {
        position: 'fixed',
        top: isMac ? '28px' : 0,
        left: 0,
        width: '100%',
        height: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
        maxWidth: '100%',
        maxHeight: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
        zIndex: 1000,
        display: isMinimized ? 'none' : 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }
    : {
        position: 'absolute',
        top: `${position.y}px`,
        left: `${position.x}px`,
        width: `${fitWidth}px`,
        height: `${fitHeight}px`,
        maxWidth: `${maxWidth}px`,
        maxHeight: `${maxHeight}px`,
        zIndex,
        display: isMinimized ? 'none' : 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        overflow: 'hidden',
      };

  return (
    <div ref={windowRef} id="sqlDictionary-window" className="win95-window" style={windowStyle} onMouseDown={onFocus}>
      {/* ── Title Bar ────────────────────────────────────────────────────── */}
      <div
        className="win95-titlebar"
        onMouseDown={(e) => {
          onFocus();
          handleMouseDown(e);
        }}
        onDoubleClick={toggleMaximize}
        style={{ cursor: isMaximized ? 'default' : 'move' }}
      >
        <div className="win95-titlebar-text">
          <ExNihiloLogo size={16} showText={false} />
          <span>SQL Dictionary & Dialect Reference (Windows 95)</span>
        </div>
        <WindowControls
          onMinimize={onMinimize}
          onMaximize={toggleMaximize}
          isMaximized={isMaximized}
          onClose={onClose}
        />
      </div>

      {/* ── Top Header Controls & Dialect Selector ────────────────────────── */}
      <div style={{ background: 'var(--w95-gray, #c0c0c0)', color: 'var(--w95-text-color, #000000)', padding: '6px 8px', borderBottom: '1px solid var(--w95-dark-gray, #808080)' }}>
        {/* Dialect Tabs Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '2px' }}>
            <button
              type="button"
              onClick={() => setSelectedDialect('ALL')}
              className={`win95-button ${selectedDialect === 'ALL' ? 'pressed' : ''}`}
              style={{
                fontSize: '11px',
                padding: '2px 10px',
                fontWeight: selectedDialect === 'ALL' ? 'bold' : 'normal',
                color: selectedDialect === 'ALL' ? 'var(--w95-accent-color, var(--w95-titlebar-active, #000080))' : 'var(--w95-text-color, #000000)',
              }}
            >
              🌐 All Dialects
            </button>
            {(Object.keys(DIALECT_METADATA) as DialectName[]).map((dialect) => {
              const meta = DIALECT_METADATA[dialect];
              const isSelected = selectedDialect === dialect;
              return (
                <button
                  key={dialect}
                  type="button"
                  onClick={() => setSelectedDialect(dialect)}
                  className={`win95-button ${isSelected ? 'pressed' : ''}`}
                  style={{
                    fontSize: '11px',
                    padding: '2px 10px',
                    fontWeight: isSelected ? 'bold' : 'normal',
                    color: isSelected ? 'var(--w95-accent-color, var(--w95-titlebar-active, #000080))' : 'var(--w95-text-color, #000000)',
                  }}
                >
                  {meta.icon} {dialect}
                </button>
              );
            })}
          </div>

          {/* Quick Counter */}
          <div style={{ fontSize: '11px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)', padding: '2px 8px', border: '1px solid var(--w95-dark-gray, #808080)', fontWeight: 'bold' }}>
            {filteredItems.length} Commands Available
          </div>
        </div>

        {/* Filters Bar: Search & Category Dropdowns */}
        <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', fontSize: '11px' }}>
          {/* Search Box */}
          <div style={{ flex: 1, minWidth: '200px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <strong>🔍 Search:</strong>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SQL keywords, syntax, functions..."
              style={{
                flex: 1,
                background: 'var(--w95-sunken-bg, #ffffff)',
                color: 'var(--w95-sunken-text, #000000)',
                border: '1px solid var(--w95-dark-gray, #808080)',
                padding: '2px 6px',
                fontSize: '11px',
                fontFamily: 'var(--w95-mono)',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="win95-button"
                style={{ fontSize: '10px', padding: '1px 5px' }}
              >
                ✕
              </button>
            )}
          </div>

          {/* Category Dropdown */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <strong>Category:</strong>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              style={{
                background: 'var(--w95-sunken-bg, #ffffff)',
                color: 'var(--w95-sunken-text, #000000)',
                border: '1px solid var(--w95-dark-gray, #808080)',
                padding: '2px 4px',
                fontSize: '11px',
              }}
            >
              <option value="ALL">All Categories ({categories.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '2px', background: 'var(--w95-gray, #d4d0c8)', padding: '1px 3px', border: '1px solid var(--w95-dark-gray, #808080)' }}>
            <span style={{ fontSize: '10px', color: 'var(--w95-dark-gray, #555555)', marginRight: '2px' }}>Status:</span>
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`win95-button ${statusFilter === 'ALL' ? 'pressed' : ''}`}
              style={{ fontSize: '10px', padding: '1px 5px' }}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('supported')}
              className={`win95-button ${statusFilter === 'supported' ? 'pressed' : ''}`}
              style={{ fontSize: '10px', padding: '1px 5px', color: statusFilter === 'supported' ? 'var(--w95-success-color, #008000)' : 'var(--w95-text-color, #000000)' }}
            >
              ✅ Executable
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('coming_soon')}
              className={`win95-button ${statusFilter === 'coming_soon' ? 'pressed' : ''}`}
              style={{ fontSize: '10px', padding: '1px 5px', color: statusFilter === 'coming_soon' ? 'var(--w95-accent-color, #808000)' : 'var(--w95-text-color, #000000)' }}
            >
              ⏳ Soon
            </button>
          </div>
        </div>
      </div>

      {/* ── 2-Pane Master Detail Layout ──────────────────────────────────── */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', padding: '4px', gap: '4px', background: 'var(--w95-gray, #c0c0c0)' }}>
        {/* Left Master Pane: Command Index List */}
        <div
          className="win95-inset"
          style={{
            width: '260px',
            height: '100%',
            overflowY: 'auto',
            background: 'var(--w95-sunken-bg, #ffffff)',
            color: 'var(--w95-sunken-text, #000000)',
            padding: '2px 2px 48px 2px',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ padding: '4px 6px', background: 'var(--w95-title-active-bg, #000080)', color: '#ffffff', fontWeight: 'bold', fontSize: '11px', marginBottom: '2px' }}>
            📋 Command Index ({filteredItems.length})
          </div>

          {filteredItems.length === 0 ? (
            <div style={{ padding: '16px', textWrap: 'wrap', textAlign: 'center', color: 'var(--w95-dark-gray, #777)', fontSize: '11px' }}>
              No commands match current filter criteria.
            </div>
          ) : (
            filteredItems.map((item) => {
              const isSelected = activeItem && activeItem.id === item.id;
              const isExecutable = item.status === 'supported';

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedItemId(item.id)}
                  style={{
                    padding: '4px 6px',
                    cursor: 'pointer',
                    background: isSelected ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
                    color: isSelected ? '#ffffff' : 'var(--w95-sunken-text, #000000)',
                    fontSize: '11px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '4px',
                    borderBottom: '1px solid var(--w95-dark-gray, #f0f0f0)',
                  }}
                >
                  <div style={{ fontFamily: 'var(--w95-mono)', fontWeight: isSelected ? 'bold' : 'normal', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.command}
                  </div>

                  <span style={{ fontSize: '10px', opacity: isSelected ? 1 : 0.75, flexShrink: 0 }}>
                    {isExecutable ? '✅' : '⏳'}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* Right Detail Pane: Command Inspector & Student Guide */}
        <div
          className="win95-inset"
          style={{
            flex: 1,
            height: '100%',
            overflowY: 'auto',
            background: 'var(--w95-sunken-bg, #ffffff)',
            color: 'var(--w95-sunken-text, #000000)',
            padding: '12px 14px 48px 14px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
          }}
        >
          {activeItem ? (
            <div>
              {/* Header: Title & Status Badge */}
              <div style={{ borderBottom: '2px solid var(--w95-dark-gray, #808080)', paddingBottom: '6px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px', color: 'var(--w95-sunken-text, #000080)', fontFamily: 'var(--w95-mono)', fontWeight: 'bold' }}>
                    {activeItem.command}
                  </h2>
                  <div style={{ fontSize: '10px', opacity: 0.8, marginTop: '2px' }}>
                    Category: <strong>{activeItem.category}</strong>
                  </div>
                </div>

                {activeItem.status === 'supported' ? (
                  <span style={{ background: 'rgba(19, 115, 51, 0.15)', color: 'var(--w95-success-color, #137333)', border: '1px solid var(--w95-success-color, #a8dab5)', padding: '2px 8px', fontSize: '11px', fontWeight: 'bold' }}>
                    ✅ Executable in ExNihilo IDE
                  </span>
                ) : (
                  <span style={{ background: 'rgba(176, 96, 0, 0.15)', color: 'var(--w95-accent-color, #b06000)', border: '1px solid var(--w95-accent-color, #fde293)', padding: '2px 8px', fontSize: '11px', fontWeight: 'bold' }}>
                    ⏳ Coming Soon / Advanced Dialect
                  </span>
                )}
              </div>

              {/* Dialect Badges */}
              <div style={{ marginBottom: '10px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px' }}>
                <span style={{ fontSize: '11px', fontWeight: 'bold', marginRight: '4px' }}>Dialect Support:</span>
                {activeItem.dialects.map((d) => (
                  <span
                    key={d}
                    style={{
                      background: 'var(--w95-title-active-bg, #000080)',
                      color: '#ffffff',
                      padding: '2px 6px',
                      fontSize: '10px',
                      fontWeight: 'bold',
                      borderRadius: '2px',
                    }}
                  >
                    {DIALECT_METADATA[d]?.icon} {d}
                  </span>
                ))}
              </div>

              {/* 1. What It Does */}
              <div style={{ marginBottom: '12px' }}>
                <strong style={{ fontSize: '11px', color: 'var(--w95-sunken-text, #000080)' }}>📘 What It Does:</strong>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', lineHeight: '1.5' }}>
                  {activeItem.description}
                </p>
              </div>

              {/* 2. Standard Syntax */}
              <div style={{ marginBottom: '12px' }}>
                <strong style={{ fontSize: '11px', color: 'var(--w95-sunken-text, #000080)' }}>📄 Standard Syntax:</strong>
                <div style={{ background: '#000000', color: '#00ff00', padding: '8px', fontFamily: 'var(--w95-mono)', fontSize: '11px', marginTop: '4px', border: '1px solid #808080' }}>
                  <code>{activeItem.syntax}</code>
                </div>
              </div>

              {/* 3. Dialect Variations Comparison Table (If Available) */}
              {activeItem.dialectVariations && activeItem.dialectVariations.length > 0 && (
                <div style={{ marginBottom: '12px' }}>
                  <strong style={{ fontSize: '11px', color: 'var(--w95-sunken-text, #000080)' }}>🔄 Dialect Variations Comparison:</strong>
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '4px', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ background: 'var(--w95-gray, #c0c0c0)', borderBottom: '1px solid var(--w95-dark-gray, #808080)', color: 'var(--w95-text-color, #000)' }}>
                        <th style={{ padding: '4px', textAlign: 'left', border: '1px solid var(--w95-dark-gray, #808080)' }}>Dialect</th>
                        <th style={{ padding: '4px', textAlign: 'left', border: '1px solid var(--w95-dark-gray, #808080)' }}>Dialect Syntax</th>
                        <th style={{ padding: '4px', textAlign: 'left', border: '1px solid var(--w95-dark-gray, #808080)' }}>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeItem.dialectVariations.map((v) => (
                        <tr key={v.dialect} style={{ background: 'var(--w95-grid-even-bg, #f8f9fa)', color: 'var(--w95-sunken-text, #000)' }}>
                          <td style={{ padding: '4px', border: '1px solid var(--w95-dark-gray, #dfdfdf)', fontWeight: 'bold' }}>
                            {DIALECT_METADATA[v.dialect]?.icon} {v.dialect}
                          </td>
                          <td style={{ padding: '4px', border: '1px solid var(--w95-dark-gray, #dfdfdf)', fontFamily: 'var(--w95-mono)' }}>
                            <code>{v.syntax}</code>
                          </td>
                          <td style={{ padding: '4px', border: '1px solid var(--w95-dark-gray, #dfdfdf)' }}>
                            {v.note || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 4. Executable Code Example */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <strong style={{ fontSize: '11px', color: 'var(--w95-sunken-text, #000080)' }}>💡 Code Example:</strong>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activeItem.id, activeItem.example)}
                    className="win95-button"
                    style={{ fontSize: '10px', padding: '1px 6px' }}
                  >
                    {copiedId === activeItem.id ? '✓ Copied!' : '📋 Copy SQL'}
                  </button>
                </div>
                <div style={{ background: 'var(--w95-grid-even-bg, #f0f4f8)', color: 'var(--w95-sunken-text, #111)', border: '1px dashed var(--w95-dark-gray, #000080)', padding: '8px', fontFamily: 'var(--w95-mono)', fontSize: '11px' }}>
                  <code>{activeItem.example}</code>
                </div>
              </div>

              {/* 5. Notes & Gotchas */}
              {activeItem.notes && (
                <div style={{ background: 'var(--w95-callout-yellow-bg, #fff8e1)', color: 'var(--w95-callout-yellow-text, #444)', borderLeft: '4px solid #ffb300', padding: '6px 10px', fontSize: '11px' }}>
                  <strong>🎓 Student Note:</strong> {activeItem.notes}
                </div>
              )}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--w95-dark-gray, #888)' }}>
              Select a command from the left index list to inspect its specification.
            </div>
          )}

          {/* Bottom Action Footer */}
          {activeItem && (
            <div style={{ marginTop: '16px', paddingTop: '10px', borderTop: '1px solid var(--w95-dark-gray, #808080)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '11px', color: 'var(--w95-dark-gray, #666)' }}>
                Selected Command: <strong>{activeItem.command}</strong>
              </div>

              {activeItem.status === 'supported' ? (
                <button
                  type="button"
                  onClick={() =>
                    onTryInIde(
                      activeItem.example,
                      selectedDialect !== 'ALL' ? selectedDialect : activeItem.dialects[0]
                    )
                  }
                  className="win95-button"
                  style={{
                    fontSize: '11px',
                    padding: '4px 14px',
                    fontWeight: 'bold',
                    color: 'var(--w95-accent-color, #000080)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <span>▶</span> Try in IDE ({selectedDialect !== 'ALL' ? selectedDialect : activeItem.dialects[0]})
                </button>
              ) : (
                <span style={{ fontSize: '11px', color: 'var(--w95-dark-gray, #888)', fontStyle: 'italic' }}>
                  ⏳ Planned for future engine update
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Status Bar ────────────────────────────────────────────────────── */}
      <div className="win95-statusbar">
        <div className="win95-statusbar-pane" style={{ flex: 1 }}>
          Active Selection: <strong>{activeItem?.command || 'None'}</strong> ({activeItem?.category || ''})
        </div>
        <div className="win95-statusbar-pane">
          ExNihilo SQL Dictionary Matrix v1.3
        </div>
      </div>
    </div>
  );
};
