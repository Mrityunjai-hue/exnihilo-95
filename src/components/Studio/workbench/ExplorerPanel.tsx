/**
 * ExplorerPanel.tsx — VS Code-style collapsible Explorer sidebar
 *
 * Sections:
 * - TABLES: schema tree with column type parity in ALL themes (Dark, Light, Marketplace)
 * - HISTORY: last 50 executed queries with search, pin, rerun, clear
 * - SNIPPETS: saved user snippets + optional SQL Power Snippets Pack
 */

'use client';

import React, { useMemo, useState } from 'react';
import type { TableEntryDTO } from '../../../engine/worker/catalogAdapter';
import type { QueryHistoryEntry } from '../../../extensions/types';
import type { SavedSnippet } from '../../../hooks/useSnippetsStorage';
import type { ProSnippetItem } from '../../../extensions/packs/snippetsPackPro';
import { TablesArtifactIcon } from '../../Brand/ExIcons';
import { StudioAccordionSection, StudioContextMenu, StudioInput, type StudioContextMenuItem } from '../ui';

function shortType(raw?: string): string {
  const t = (raw || 'text').toLowerCase();
  if (t.includes('int')) return 'int';
  if (t.includes('real') || t.includes('num') || t.includes('dec') || t.includes('float') || t.includes('double')) return 'num';
  if (t.includes('bool')) return 'bool';
  if (t.includes('date') || t.includes('time')) return 'ts';
  if (t.includes('varchar') || t.includes('char') || t.includes('text')) return 'text';
  return t.slice(0, 8);
}

function relTime(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export interface ExplorerPanelProps {
  width: number;
  tables: TableEntryDTO[];
  expandedTable: string | null;
  onToggleTable: (name: string | null) => void;
  onQueryTable: (tableName: string) => void;
  onDropTable?: (table: TableEntryDTO) => void;
  onNotice?: (msg: string) => void;
  onOpenErd: () => void;
  erdEnabled: boolean;
  history: QueryHistoryEntry[];
  onOpenHistoryQuery: (entry: QueryHistoryEntry, autoRun: boolean) => void;
  onTogglePinHistory: (id: string) => void;
  onClearHistory: () => void;
  snippets: SavedSnippet[];
  proSnippets: ProSnippetItem[];
  onOpenSnippet: (sql: string, title: string) => void;
  onOpenMarketplaceSnippets: () => void;
}

export const ExplorerPanel: React.FC<ExplorerPanelProps> = ({
  width,
  tables,
  expandedTable,
  onToggleTable,
  onQueryTable,
  onDropTable,
  onNotice,
  onOpenErd,
  erdEnabled,
  history,
  onOpenHistoryQuery,
  onTogglePinHistory,
  onClearHistory,
  snippets,
  proSnippets,
  onOpenSnippet,
  onOpenMarketplaceSnippets,
}) => {
  const [filter, setFilter] = useState('');
  const [tableMenu, setTableMenu] = useState<{ x: number; y: number; table: TableEntryDTO } | null>(null);

  const buildTableMenu = (tbl: TableEntryDTO): StudioContextMenuItem[] => [
    { id: 'query', label: 'Query Table (LIMIT 50)', onSelect: () => onQueryTable(tbl.tableName) },
    {
      id: 'copy-name',
      label: 'Copy Table Name',
      onSelect: () => {
        navigator.clipboard?.writeText(tbl.tableName);
        onNotice?.(`Copied "${tbl.tableName}"`);
      },
    },
    {
      id: 'copy-drop',
      label: 'Copy DROP TABLE SQL',
      onSelect: () => {
        navigator.clipboard?.writeText(`DROP TABLE IF EXISTS "${tbl.tableName}";`);
        onNotice?.(`Copied DROP TABLE SQL for "${tbl.tableName}"`);
      },
    },
    ...(onDropTable
      ? [{
          id: 'drop',
          label: 'Delete Table…',
          danger: true,
          dividerBefore: true,
          onSelect: () => onDropTable(tbl),
        }]
      : []),
  ];

  const filteredTables = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter(
      (t) =>
        t.tableName.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [tables, filter]);

  const filteredHistory = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => h.sql.toLowerCase().includes(q) || h.dialect.toLowerCase().includes(q));
  }, [history, filter]);

  const allSnippets = useMemo(() => {
    const combined = [
      ...snippets.map((s) => ({ id: s.id, name: s.name, sql: s.sql, tag: s.tags?.[0] || s.dialect })),
      ...proSnippets.map((p) => ({ id: p.id, name: p.name, sql: p.sql, tag: p.tag })),
    ];
    const q = filter.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter((s) => s.name.toLowerCase().includes(q) || s.sql.toLowerCase().includes(q));
  }, [snippets, proSnippets, filter]);

  return (
    <aside className="ex-sidebar" style={{ width }} aria-label="Explorer">
      <div className="ex-sidebar-search">
        <StudioInput
          placeholder="Filter workspace…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter explorer"
        />
      </div>

      <div className="ex-explorer-scroll">
        <StudioAccordionSection title="Tables" count={filteredTables.length} defaultOpen>
          {filteredTables.length === 0 ? (
            <div className="ex-sidebar-empty">
              Run any query and ExNihilo synthesizes matching tables here automatically.
            </div>
          ) : (
            filteredTables.map((t) => {
              const isOpen = expandedTable === t.tableName;
              const count = t.rowCount ?? 0;
              return (
                <div key={t.tableName} className="ex-tree-group">
                  <div
                    className="ex-tree-row"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setTableMenu({ x: e.clientX, y: e.clientY, table: t });
                    }}
                  >
                    <button
                      type="button"
                      className="ex-tree-item"
                      data-active={isOpen ? 'true' : 'false'}
                      onClick={() => onToggleTable(isOpen ? null : t.tableName)}
                      onDoubleClick={() => onQueryTable(t.tableName)}
                      title="Click to inspect · Double-click to query · Right-click for actions"
                    >
                      <span className="ex-tree-label">
                        <span className="ex-tree-chevron" aria-hidden="true">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            {isOpen ? <path d="m6 9 6 6 6-6" /> : <path d="m9 6 6 6-6 6" />}
                          </svg>
                        </span>
                        <TablesArtifactIcon size={13} />
                        <span className="ex-tree-name">
                          {t.tableName} <span className="ex-tree-paren">({count})</span>
                        </span>
                      </span>
                    </button>
                    {onDropTable && (
                      <button
                        type="button"
                        className="ex-tree-del"
                        aria-label={`Delete table ${t.tableName}`}
                        title={`Delete table ${t.tableName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDropTable(t);
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="M19 6l-1 14H6L5 6" />
                          <line x1="10" y1="11" x2="10" y2="17" />
                          <line x1="14" y1="11" x2="14" y2="17" />
                        </svg>
                      </button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="ex-tree-children">
                      {t.columns.map((c) => {
                        const isPk = Boolean(c.isPrimaryKey);
                        const isFk = Boolean(c.isForeignKey) || (!isPk && /_id$/i.test(c.name));
                        return (
                          <div key={c.name} className="ex-tree-col" title={`${c.name}: ${c.logicalType || c.sqliteType || 'text'}`}>
                            <span className="ex-tree-col-name">
                              {isPk ? (
                                <span className="ex-col-key is-pk" aria-label="Primary key">PK</span>
                              ) : isFk ? (
                                <span className="ex-col-key is-fk" aria-label="Foreign key">FK</span>
                              ) : (
                                <TablesArtifactIcon size={11} color="var(--ex-text-muted)" />
                              )}
                              <span className="ex-tree-col-label">{c.name}</span>
                            </span>
                            <span className="ex-tree-col-type">
                              {shortType(c.logicalType || c.sqliteType)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </StudioAccordionSection>

        <StudioAccordionSection
          title="History"
          count={filteredHistory.length}
          defaultOpen={false}
          actions={
            history.length > 0 ? (
              <button
                type="button"
                className="ex-accordion-btn"
                onClick={onClearHistory}
                title="Clear unpinned history"
              >
                Clear
              </button>
            ) : null
          }
        >
          {filteredHistory.length === 0 ? (
            <div className="ex-sidebar-empty">Executed queries appear here automatically.</div>
          ) : (
            <div className="ex-history-list">
              {filteredHistory.map((h) => (
                <div key={h.id} className="ex-history-item">
                  <button
                    type="button"
                    className="ex-history-main"
                    onClick={() => onOpenHistoryQuery(h, false)}
                    onDoubleClick={() => onOpenHistoryQuery(h, true)}
                    title={`${h.sql}\n\nClick to load · Double-click to run`}
                  >
                    <span className="ex-history-sql">
                      <span className={`ex-history-dot ${h.ok ? 'ok' : 'err'}`} aria-hidden="true" />
                      {h.sql.replace(/\s+/g, ' ')}
                    </span>
                    <span className="ex-history-meta">
                      <span>{h.dialect}</span>
                      <span>·</span>
                      <span>{h.ok ? `${h.rowCount}r` : 'err'}</span>
                      <span>·</span>
                      <span>{relTime(h.executedAt)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`ex-history-pin ${h.pinned ? 'is-pinned' : ''}`.trim()}
                    onClick={() => onTogglePinHistory(h.id)}
                    aria-label={h.pinned ? 'Unpin query' : 'Pin query'}
                    title={h.pinned ? 'Unpin' : 'Pin query'}
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill={h.pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                      <path d="M12 17v5" />
                      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1z" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}
        </StudioAccordionSection>

        <StudioAccordionSection
          title="Snippets"
          count={allSnippets.length}
          defaultOpen={false}
          actions={
            proSnippets.length === 0 ? (
              <button
                type="button"
                className="ex-accordion-btn"
                onClick={onOpenMarketplaceSnippets}
                title="Browse SQL Power Snippets in Marketplace"
              >
                + Pack
              </button>
            ) : null
          }
        >
          <div className="ex-history-list">
            {allSnippets.map((s) => (
              <button
                key={s.id}
                type="button"
                className="ex-snippet-item"
                onClick={() => onOpenSnippet(s.sql, `${s.name.slice(0, 22).replace(/\s+/g, '_').toLowerCase()}.sql`)}
                title={s.sql}
              >
                <span className="ex-snippet-name">{s.name}</span>
                <span className="ex-snippet-tag">{s.tag}</span>
              </button>
            ))}
          </div>
        </StudioAccordionSection>
      </div>

      {erdEnabled && (
        <div className="ex-sidebar-footer">
          <button type="button" className="ex-sidebar-link" onClick={onOpenErd}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="6" height="6" rx="1" />
              <rect x="15" y="15" width="6" height="6" rx="1" />
              <rect x="15" y="3" width="6" height="6" rx="1" />
              <path d="M9 6h6" />
              <path d="M6 9v6a3 3 0 0 0 3 3h6" />
            </svg>
            <span>Visual ERD</span>
          </button>
        </div>
      )}

      {tableMenu && (
        <StudioContextMenu
          x={tableMenu.x}
          y={tableMenu.y}
          items={buildTableMenu(tableMenu.table)}
          onClose={() => setTableMenu(null)}
        />
      )}
    </aside>
  );
};
