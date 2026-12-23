/**
 * StudioNotebookView.tsx — Canvas & Focus Dock SQL Notebook Workbench
 *
 * Refined full-width editorial split-pane design:
 * - Default palettes: Obsidian & Champagne (dark) and Paper & Cobalt (light)
 *   while automatically respecting any custom Marketplace theme tokens
 * - Left 54% flowing document pane with flush active-cell focus wash & calm actions
 * - Right 46% live Focus Canvas showing Output (KPIs + bars + inline share table),
 *   full Table, real EXPLAIN QUERY PLAN, and live kernel Schema explorer
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Dialect } from '../../../engine/parser';
import type { ExecutionSuccess } from '../../../engine/executor';
import type { TableEntryDTO } from '../../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../../engine/worker/SQLWorkerClient';
import type { StudioSyntaxColors } from '../../IDE/QueryEditor';
import { NotebookCellCard } from '../workbench/NotebookCellCard';
import { StudioExplainView } from '../workbench/ResultsViews';
import { StudioButton, StudioModal } from '../ui';
import { useNotebookKernel } from '../../../hooks/useNotebookKernel';
import { EMPTY_CELL_RUNTIME, type NotebookCell, type NotebooksStoreV1 } from '../../../types/notebook';
import {
  createBlankNotebook,
  exportNotebookAsIpynb,
  exportNotebookAsSqlnb,
  loadNotebooksState,
  makeNotebookId,
  parseImportedNotebookFile,
  saveNotebooksState,
} from '../../../utils/notebookStorage';

export interface StudioNotebookViewProps {
  dialect: Dialect;
  rowsPerTable: number;
  schemaTables: Record<string, string[]>;
  tableNames: string[];
  tables?: TableEntryDTO[];
  studioTheme: 'dark' | 'light';
  activeThemeId?: string;
  syntaxColors: StudioSyntaxColors;
  fontSize: number;
  wrapLines: boolean;
  onRefreshCatalog: () => Promise<void> | void;
  onRecordHistory: (sql: string, result: ExecutionSuccess) => void;
  onOpenInStudio: (sql: string, title: string) => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

type FocusTab = 'output' | 'table' | 'explain' | 'schema';

function fmtVal(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function downloadJson(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function deriveNotebookHeadline(title: string): string {
  const clean = title.replace(/\.(sqlnb|ipynb|json)$/i, '').replace(/[_-]+/g, ' ').trim();
  if (!clean) return 'SQL Notebook';
  return clean.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export const StudioNotebookView: React.FC<StudioNotebookViewProps> = ({
  dialect,
  rowsPerTable,
  schemaTables,
  tableNames,
  tables = [],
  studioTheme,
  activeThemeId,
  syntaxColors,
  fontSize,
  wrapLines,
  onRefreshCatalog,
  onRecordHistory,
  onOpenInStudio,
  onNotice,
}) => {
  const [store, setStore] = useState<NotebooksStoreV1>(loadNotebooksState);
  const [activeCellId, setActiveCellId] = useState<string>(
    () => store.notebooks[0]?.cells.find((c) => c.type === 'sql')?.id || store.notebooks[0]?.cells[0]?.id || ''
  );
  const [focusTab, setFocusTab] = useState<FocusTab>('output');
  const [renamingNbId, setRenamingNbId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [explainLines, setExplainLines] = useState<string[]>([]);
  const [explainKey, setExplainKey] = useState<string>('');

  const importInputRef = useRef<HTMLInputElement>(null);

  const activeNotebook = useMemo(
    () => store.notebooks.find((n) => n.id === store.activeNotebookId) || store.notebooks[0],
    [store]
  );

  // Pick Obsidian & Champagne for default dark, Paper & Cobalt for default light, else inherit Marketplace theme
  const nbPalette = useMemo(() => {
    if (activeThemeId === 'exnihilo.theme-obsidian-champagne' || activeThemeId === 'exnihilo.theme-calm-dark') {
      return 'champagne';
    }
    if (activeThemeId === 'exnihilo.theme-paper-cobalt' || activeThemeId === 'exnihilo.theme-clean-light') {
      return 'paper';
    }
    return 'custom';
  }, [activeThemeId]);

  useEffect(() => {
    const t = window.setTimeout(() => saveNotebooksState(store), 300);
    return () => window.clearTimeout(t);
  }, [store]);

  useEffect(() => {
    if (activeNotebook && !activeNotebook.cells.some((c) => c.id === activeCellId)) {
      setActiveCellId(activeNotebook.cells[0]?.id || '');
    }
  }, [activeNotebook, activeCellId]);

  const kernel = useNotebookKernel({
    dialect,
    rowsPerTable,
    onCellSuccess: onRecordHistory,
    onRefreshCatalog,
  });

  const activeCell = activeNotebook.cells.find((c) => c.id === activeCellId) || activeNotebook.cells[0];
  // If focused cell is Markdown, show the most recent executed SQL cell output on the right Focus Canvas
  const focusedSqlCell = useMemo(() => {
    if (activeCell?.type === 'sql') return activeCell;
    const executed = activeNotebook.cells.find(
      (c) => c.type === 'sql' && (kernel.runtimes[c.id]?.result || kernel.runtimes[c.id]?.error)
    );
    return executed || activeNotebook.cells.find((c) => c.type === 'sql') || null;
  }, [activeCell, activeNotebook.cells, kernel.runtimes]);

  const focusedRuntime = focusedSqlCell ? kernel.runtimes[focusedSqlCell.id] || EMPTY_CELL_RUNTIME : EMPTY_CELL_RUNTIME;
  const focusedIndex = focusedSqlCell ? activeNotebook.cells.findIndex((c) => c.id === focusedSqlCell.id) : -1;
  const focusedSqlOrder = focusedSqlCell
    ? activeNotebook.cells.filter((c) => c.type === 'sql').findIndex((c) => c.id === focusedSqlCell.id) + 1
    : 0;
  const focusedDisplayNum = String(focusedRuntime.executionCount ?? (focusedSqlOrder || 1)).padStart(2, '0');

  const effectiveSyntaxColors = useMemo<StudioSyntaxColors>(() => {
    if (nbPalette === 'champagne') {
      return {
        keyword: '#d8a97b',
        fn: '#b8c7be',
        string: '#9ec4a3',
        number: '#e5be8a',
        operator: '#cfc7bc',
        comment: '#686056',
      };
    }
    if (nbPalette === 'paper') {
      return {
        keyword: '#1d4ed8',
        fn: '#6d28d9',
        string: '#0f766e',
        number: '#b45309',
        operator: '#3a3842',
        comment: '#8c8892',
      };
    }
    return syntaxColors;
  }, [nbPalette, syntaxColors]);

  // Fetch real SQLite EXPLAIN QUERY PLAN when the Explain tab is opened
  useEffect(() => {
    if (focusTab !== 'explain' || !focusedSqlCell?.source.trim()) return;
    const clean = focusedSqlCell.source
      .replace(/--.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim()
      .replace(/;+$/, '');
    if (!clean) return;
    const cacheKey = `${focusedSqlCell.id}:${dialect}:${clean}`;
    if (explainKey === cacheKey) return;
    let alive = true;
    sqlWorkerClient
      .execute(`EXPLAIN QUERY PLAN ${clean};`, dialect)
      .then((res) => {
        if (!alive) return;
        setExplainKey(cacheKey);
        if (res.ok && res.rows?.length) {
          setExplainLines(res.rows.map((r) => (Array.isArray(r) ? r.slice(0, 4).join('  |  ') : String(r))));
        } else {
          setExplainLines(['No physical plan available for this statement.']);
        }
      })
      .catch(() => {
        if (alive) {
          setExplainKey(cacheKey);
          setExplainLines(['Unable to inspect query plan.']);
        }
      });
    return () => {
      alive = false;
    };
  }, [focusTab, focusedSqlCell, dialect, explainKey]);

  const totalExecMs = useMemo(
    () =>
      activeNotebook.cells.reduce((sum, c) => sum + (kernel.runtimes[c.id]?.execMs || 0), 0),
    [activeNotebook.cells, kernel.runtimes]
  );

  // Derive clean KPI & horizontal bar series from focused result
  const outputAnalytics = useMemo(() => {
    const res = focusedRuntime.result;
    if (!res || !res.columns.length || !res.rows.length) return null;
    const nums: number[] = [];
    const labels: number[] = [];
    res.columns.forEach((col, i) => {
      const sample = res.rows.slice(0, 20).map((r) => r[i]).filter((v) => v !== null && v !== undefined);
      const isNum = sample.length > 0 && sample.every((v) => typeof v !== 'boolean' && Number.isFinite(Number(v)));
      if (isNum) nums.push(i);
      else labels.push(i);
    });
    const nonIdNums = nums.filter((i) => !res.columns[i].toLowerCase().endsWith('id'));
    const metricIdx =
      nonIdNums.find((i) => /rev|amount|price|salary|cost|profit|sales|delay/i.test(res.columns[i])) ??
      nonIdNums.find((i) => /sum|total|avg|score|count/i.test(res.columns[i])) ??
      nonIdNums[0] ??
      nums[0] ??
      -1;
    const labelIdx = labels[0] ?? 0;
    if (metricIdx === -1) return null;

    const allVals = res.rows.map((r) => Number(r[metricIdx])).filter((n) => Number.isFinite(n));
    const total = allVals.reduce((a, b) => a + b, 0);
    const avg = allVals.length ? total / allVals.length : 0;
    const topPts = res.rows.slice(0, 5).map((r, i) => {
      const value = Number(r[metricIdx]) || 0;
      return {
        label: String(r[labelIdx] ?? `Row ${i + 1}`).slice(0, 22),
        value,
        share: total > 0 ? (value / total) * 100 : 0,
      };
    });
    const max = Math.max(...topPts.map((p) => Math.abs(p.value)), 1);
    return {
      metricCol: res.columns[metricIdx],
      labelCol: res.columns[labelIdx],
      total,
      avg,
      topLabel: topPts[0]?.label || '—',
      topShare: topPts[0]?.share || 0,
      max,
      topPts,
      rowCount: res.rowCount,
    };
  }, [focusedRuntime.result]);

  const updateActiveCells = (updater: (cells: NotebookCell[]) => NotebookCell[]) => {
    setStore((prev) => ({
      ...prev,
      notebooks: prev.notebooks.map((nb) =>
        nb.id === activeNotebook.id
          ? { ...nb, updatedAt: new Date().toISOString(), cells: updater(nb.cells) }
          : nb
      ),
    }));
  };

  const insertCellAt = (type: 'sql' | 'markdown', afterCellId?: string, initialSource = '') => {
    const nextCell: NotebookCell = {
      id: makeNotebookId('cell'),
      type,
      source: initialSource,
    };
    updateActiveCells((cells) => {
      const idx = afterCellId ? cells.findIndex((c) => c.id === afterCellId) : cells.length - 1;
      const copy = [...cells];
      copy.splice(idx < 0 ? copy.length : idx + 1, 0, nextCell);
      return copy;
    });
    setActiveCellId(nextCell.id);
    return nextCell;
  };

  const handleRunActiveAndAdvance = (cellId: string) => {
    const idx = activeNotebook.cells.findIndex((c) => c.id === cellId);
    const cell = activeNotebook.cells[idx];
    if (!cell) return;
    if (cell.type === 'sql') kernel.enqueueCells([cell]);
    const next = activeNotebook.cells[idx + 1];
    if (next) setActiveCellId(next.id);
    else insertCellAt('sql', cell.id);
  };

  const handleMoveCell = (cellId: string, dir: -1 | 1) => {
    updateActiveCells((cells) => {
      const idx = cells.findIndex((c) => c.id === cellId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= cells.length) return cells;
      const copy = [...cells];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleDuplicateCell = (cellId: string) => {
    const orig = activeNotebook.cells.find((c) => c.id === cellId);
    if (!orig) return;
    insertCellAt(orig.type, orig.id, orig.source);
  };

  const handleDeleteCell = (cellId: string) => {
    if (activeNotebook.cells.length <= 1) return;
    const idx = activeNotebook.cells.findIndex((c) => c.id === cellId);
    const fallback = activeNotebook.cells[idx - 1] || activeNotebook.cells[idx + 1];
    updateActiveCells((cells) => cells.filter((c) => c.id !== cellId));
    kernel.clearCellRuntime(cellId);
    if (fallback && activeCellId === cellId) setActiveCellId(fallback.id);
  };

  const handleCreateNotebook = () => {
    const nextNb = createBlankNotebook(store.notebooks.length + 1, dialect);
    setStore((prev) => ({
      ...prev,
      activeNotebookId: nextNb.id,
      notebooks: [...prev.notebooks, nextNb],
    }));
    setActiveCellId(nextNb.cells[0].id);
  };

  const handleCloseNotebook = (nbId: string) => {
    if (store.notebooks.length <= 1) return;
    setStore((prev) => {
      const next = prev.notebooks.filter((n) => n.id !== nbId);
      const nextActive = prev.activeNotebookId === nbId ? next[0].id : prev.activeNotebookId;
      return { ...prev, activeNotebookId: nextActive, notebooks: next };
    });
  };

  const handleImportNotebook = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const res = parseImportedNotebookFile(file.name, raw);
      if (!res.ok) {
        onNotice(res.error, 'danger');
        return;
      }
      setStore((prev) => ({
        ...prev,
        activeNotebookId: res.notebook.id,
        notebooks: [...prev.notebooks, res.notebook],
      }));
      setActiveCellId(res.notebook.cells[0].id);
      onNotice(`Imported "${res.notebook.title}" (${res.notebook.cells.length} cells)`, 'success');
    } catch {
      onNotice('Unable to read notebook file.', 'danger');
    }
  };

  const handleCopyCsv = () => {
    const res = focusedRuntime.result;
    if (!res || res.columns.length === 0) return;
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [res.columns.map(esc).join(','), ...res.rows.map((r) => r.map(esc).join(','))].join('\n');
    navigator.clipboard?.writeText(csv);
    onNotice('Copied output as CSV', 'success');
  };

  const handleConfirmRestart = async (wipeTables: boolean) => {
    setConfirmRestartOpen(false);
    setExplainLines([]);
    setExplainKey('');
    await kernel.restartKernel(wipeTables);
    onNotice(
      wipeTables ? 'Kernel restarted & session tables cleared.' : 'Outputs & execution counters cleared.',
      'success'
    );
  };

  const handleExportSqlnb = () => {
    const name = activeNotebook.title.endsWith('.sqlnb')
      ? activeNotebook.title
      : `${activeNotebook.title}.sqlnb`;
    downloadJson(name, exportNotebookAsSqlnb({ ...activeNotebook, dialect }));
    onNotice(`Exported ${name}`, 'success');
  };

  const handleExportIpynb = () => {
    const base = activeNotebook.title.replace(/\.(sqlnb|ipynb|json)$/i, '');
    downloadJson(`${base}.ipynb`, exportNotebookAsIpynb({ ...activeNotebook, dialect }, kernel.runtimes));
    onNotice(`Exported ${base}.ipynb (Jupyter format)`, 'success');
  };

  const resolvedTableMeta = useMemo(() => {
    if (tables.length > 0) return tables;
    return tableNames.map((name) => ({
      tableName: name,
      dbName: 'default',
      rowCount: 0,
      isUserCreated: false,
      columns: (schemaTables[name] || []).map((c) => ({ name: c, logicalType: '', sqliteType: '' })),
    })) as TableEntryDTO[];
  }, [tables, tableNames, schemaTables]);

  return (
    <div
      className="ex-nb-shell"
      data-nb-palette={nbPalette}
      data-nb-scheme={studioTheme}
    >
      <input
        ref={importInputRef}
        type="file"
        accept=".sqlnb,.ipynb,.json"
        style={{ display: 'none' }}
        onChange={handleImportNotebook}
      />

      {/* ── Single Calm Flush Header Bar (all actions visible, zero box soup) ── */}
      <div className="ex-nb-header">
        <div className="ex-nb-header-left">
          <div className="ex-nb-tabs-list">
            {store.notebooks.map((nb) => {
              const isSel = nb.id === activeNotebook.id;
              return (
                <div
                  key={nb.id}
                  className={`ex-nb-tab ${isSel ? 'is-active' : ''}`}
                  onClick={() => setStore((prev) => ({ ...prev, activeNotebookId: nb.id }))}
                  onDoubleClick={() => {
                    setRenamingNbId(nb.id);
                    setDraftTitle(nb.title);
                  }}
                >
                  {isSel && <i className="ex-nb-tab-dot" aria-hidden="true" />}
                  {renamingNbId === nb.id ? (
                    <input
                      className="ex-tab-rename-input"
                      value={draftTitle}
                      autoFocus
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onBlur={() => {
                        const clean = draftTitle.trim() || nb.title;
                        setStore((prev) => ({
                          ...prev,
                          notebooks: prev.notebooks.map((x) => (x.id === nb.id ? { ...x, title: clean } : x)),
                        }));
                        setRenamingNbId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') setRenamingNbId(null);
                      }}
                    />
                  ) : (
                    <span>{nb.title}</span>
                  )}
                  {store.notebooks.length > 1 && (
                    <button
                      type="button"
                      className="ex-nb-tab-x"
                      aria-label={`Close ${nb.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCloseNotebook(nb.id);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <span className="ex-nb-vsep" />
          <button type="button" className="ex-nb-ghost" onClick={handleCreateNotebook} title="New SQL Notebook">
            + New
          </button>
          <button type="button" className="ex-nb-ghost" onClick={() => importInputRef.current?.click()}>
            Import
          </button>
        </div>

        <div className="ex-nb-header-right">
          <button
            type="button"
            className="ex-nb-ghost"
            onClick={() => setConfirmRestartOpen(true)}
            title="Restart kernel or clear outputs"
          >
            Restart
          </button>
          <button type="button" className="ex-nb-ghost" onClick={handleExportSqlnb}>
            Export .sqlnb
          </button>
          <button type="button" className="ex-nb-ghost is-dim" onClick={handleExportIpynb}>
            .ipynb
          </button>
          {kernel.isBusy ? (
            <button type="button" className="ex-nb-btn-primary is-stop" onClick={kernel.stopQueue}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="ex-nb-btn-primary"
              data-testid="nb-btn-run-all"
              onClick={() => kernel.enqueueCells(activeNotebook.cells)}
            >
              <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
              <span>Run All</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Main Split: 54% Flowing Document | 46% Live Focus Canvas ── */}
      <div className="ex-nb-split">
        {/* LEFT PANE: Editorial Notebook Document */}
        <section className="ex-nb-doc">
          <div className="ex-nb-doc-head">
            <div>
              <h1 className="ex-nb-doc-title">{deriveNotebookHeadline(activeNotebook.title)}</h1>
              <p className="ex-nb-doc-sub">
                Sequential SQL over your local WASM kernel — select any cell to focus its output on the right.
              </p>
            </div>
            <div className="ex-nb-doc-meta">
              {activeNotebook.cells.length} cells
              {totalExecMs > 0 ? ` · ${totalExecMs.toFixed(1)} ms` : ''}
            </div>
          </div>

          <div className="ex-nb-cells">
            {activeNotebook.cells.map((cell, idx) => {
              const sqlOrder =
                cell.type === 'sql'
                  ? activeNotebook.cells.slice(0, idx + 1).filter((c) => c.type === 'sql').length
                  : undefined;
              return (
              <NotebookCellCard
                key={cell.id}
                cell={cell}
                index={idx}
                sqlOrder={sqlOrder}
                totalCells={activeNotebook.cells.length}
                isActive={cell.id === activeCellId}
                dialect={dialect}
                schemaTables={schemaTables}
                studioTheme={studioTheme}
                syntaxColors={effectiveSyntaxColors}
                fontSize={fontSize}
                wrapLines={wrapLines}
                runtime={kernel.runtimes[cell.id] || EMPTY_CELL_RUNTIME}
                onFocus={() => setActiveCellId(cell.id)}
                onChangeSource={(src) =>
                  updateActiveCells((cells) =>
                    cells.map((c) => (c.id === cell.id ? { ...c, source: src } : c))
                  )
                }
                onRunCell={() => {
                  if (cell.type === 'sql') {
                    setActiveCellId(cell.id);
                    kernel.enqueueCells([cell]);
                    setFocusTab('output');
                  }
                }}
                onRunAndAdvance={() => handleRunActiveAndAdvance(cell.id)}
                onMove={(dir) => handleMoveCell(cell.id, dir)}
                onDuplicate={() => handleDuplicateCell(cell.id)}
                onInsertBelow={(t) => insertCellAt(t, cell.id)}
                onDelete={() => handleDeleteCell(cell.id)}
                onOpenInStudio={(sql) => onOpenInStudio(sql, `cell_${idx + 1}.sql`)}
                onInspectOutput={() => {
                  setActiveCellId(cell.id);
                  setFocusTab('output');
                }}
              />
              );
            })}
          </div>

          <div className="ex-nb-insert-bar">
            <div className="ex-nb-insert-left">
              <button
                type="button"
                className="ex-nb-ghost is-hi"
                onClick={() => insertCellAt('sql', activeCell?.id)}
              >
                + Add SQL Cell
              </button>
              <button
                type="button"
                className="ex-nb-ghost"
                onClick={() => insertCellAt('markdown', activeCell?.id)}
              >
                + Add Note
              </button>
            </div>
            <div className="ex-nb-kbd-inline">
              <span><strong>Shift+Enter</strong> run &amp; next</span>
              <span><strong>Ctrl+Enter</strong> run</span>
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Spacious Live Focus Output Canvas */}
        <aside className="ex-nb-focus">
          <div className="ex-nb-focus-top">
            <div className="ex-nb-utabs" role="tablist" aria-label="Notebook focus panel">
              {(['output', 'table', 'explain', 'schema'] as FocusTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={focusTab === tab}
                  className={`ex-nb-utab ${focusTab === tab ? 'is-active' : ''}`}
                  onClick={() => setFocusTab(tab)}
                >
                  {tab === 'output'
                    ? 'Output'
                    : tab === 'table'
                      ? 'Table'
                      : tab === 'explain'
                        ? 'Explain'
                        : `Schema`}
                </button>
              ))}
            </div>

            {focusedRuntime.result && focusedRuntime.result.columns.length > 0 && (focusTab === 'output' || focusTab === 'table') && (
              <button type="button" className="ex-nb-ghost is-dim" onClick={handleCopyCsv}>
                Copy CSV
              </button>
            )}
          </div>

          <div className="ex-nb-focus-body">
            {focusTab === 'schema' ? (
              <div className="ex-nb-schema-view">
                <div className="ex-nb-fhead">
                  <h2>Live Kernel Tables</h2>
                  <span>{resolvedTableMeta.length} active</span>
                </div>
                {resolvedTableMeta.length === 0 ? (
                  <p className="ex-nb-empty-note">
                    Run any SQL cell on the left — tables are synthesized automatically in memory and appear here instantly.
                  </p>
                ) : (
                  <div className="ex-nb-schema-list">
                    {resolvedTableMeta.map((tbl) => (
                      <div key={tbl.tableName} className="ex-nb-schema-item">
                        <div className="ex-nb-schema-head">
                          <strong>{tbl.tableName}</strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {tbl.rowCount > 0 && <span>{tbl.rowCount} rows</span>}
                            <button
                              type="button"
                              className="ex-nb-sum-link"
                              onClick={() =>
                                insertCellAt('sql', activeCell?.id, `SELECT * FROM ${tbl.tableName} LIMIT 10;`)
                              }
                            >
                              + Query
                            </button>
                          </div>
                        </div>
                        <div className="ex-nb-schema-cols">
                          {(tbl.columns || []).map((col) => (
                            <span key={col.name} className="ex-nb-col-chip">
                              {col.name}
                              {col.logicalType || col.sqliteType ? <em>{(col.logicalType || col.sqliteType).toLowerCase()}</em> : null}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : !focusedSqlCell ? (
              <p className="ex-nb-empty-note">Add a SQL cell on the left to inspect live output here.</p>
            ) : focusedRuntime.error ? (
              <div className="ex-nb-err-box" role="alert">
                <strong>Execution Error · Cell {String(focusedIndex + 1).padStart(2, '0')}</strong>
                <p>{focusedRuntime.error}</p>
              </div>
            ) : focusTab === 'explain' ? (
              <div className="ex-nb-explain-wrap">
                <div className="ex-nb-fhead">
                  <h2>{focusedDisplayNum} · Execution Plan</h2>
                  <span>EXPLAIN QUERY PLAN</span>
                </div>
                <StudioExplainView lines={explainLines} />
              </div>
            ) : !focusedRuntime.result ? (
              <div className="ex-nb-empty-focus">
                <h2>{focusedDisplayNum} · Ready to execute</h2>
                <p>
                  Press <strong>Run</strong> or <strong>Shift+Enter</strong> to execute this cell against the shared local WASM kernel and stream live KPIs, bars, and rows here.
                </p>
                <button
                  type="button"
                  className="ex-nb-btn-primary"
                  onClick={() => {
                    kernel.enqueueCells([focusedSqlCell]);
                  }}
                >
                  Run Cell {focusedDisplayNum}
                </button>
              </div>
            ) : focusTab === 'table' ? (
              <>
                <div className="ex-nb-fhead">
                  <h2>{focusedDisplayNum} · Full Result Rows</h2>
                  <span>
                    {focusedRuntime.result.rowCount} rows
                    {focusedRuntime.execMs !== null ? ` · ${focusedRuntime.execMs.toFixed(1)} ms` : ''}
                  </span>
                </div>
                {focusedRuntime.result.columns.length === 0 ? (
                  <p className="ex-nb-empty-note">{focusedRuntime.result.message || 'Statement executed successfully.'}</p>
                ) : (
                  <div className="ex-table-scroll ex-nb-focus-table-scroll">
                    <table className="ex-nb-ct">
                      <thead>
                        <tr>
                          {focusedRuntime.result.columns.map((col, ci) => {
                            const isNum = focusedRuntime.result!.rows
                              .slice(0, 8)
                              .some((r) => typeof r[ci] === 'number');
                            return (
                              <th key={`${col}-${ci}`} className={isNum ? 'is-num' : ''}>
                                {col}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {focusedRuntime.result.rows.slice(0, 200).map((row, ri) => (
                          <tr key={ri}>
                            {row.map((val, ci) => (
                              <td
                                key={ci}
                                className={
                                  val === null || val === undefined
                                    ? 'is-null'
                                    : typeof val === 'number'
                                      ? 'is-num'
                                      : ''
                                }
                              >
                                {val === null || val === undefined ? 'NULL' : String(val)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              /* DEFAULT 'output' TAB — Editorial KPIs + Calm Bars + Hairline Table w/ inline share micro-bars */
              <>
                <div className="ex-nb-fhead">
                  <h2>
                    {focusedDisplayNum} ·{' '}
                    {focusedRuntime.result.inferredTables.length > 0
                      ? focusedRuntime.result.inferredTables.join(', ')
                      : 'Query Output'}
                  </h2>
                  <span>
                    {focusedRuntime.result.rowCount} rows
                    {focusedRuntime.execMs !== null ? ` · ${focusedRuntime.execMs.toFixed(1)} ms` : ''}
                    {focusedRuntime.executionCount !== null ? ` · Out [${focusedRuntime.executionCount}]` : ''}
                  </span>
                </div>

                {outputAnalytics ? (
                  <>
                    <div className="ex-nb-kpi-strip">
                      <div className="ex-nb-kpi">
                        <small>Total {outputAnalytics.metricCol.replace(/^total_/i, '')}</small>
                        <b>{fmtVal(outputAnalytics.total)}</b>
                        <span>{outputAnalytics.rowCount} rows returned</span>
                      </div>
                      <div className="ex-nb-kpi">
                        <small>Leading {outputAnalytics.labelCol}</small>
                        <b className="is-clip">{outputAnalytics.topLabel}</b>
                        <span>{outputAnalytics.topShare.toFixed(1)}% share</span>
                      </div>
                      <div className="ex-nb-kpi">
                        <small>Avg {outputAnalytics.metricCol.replace(/^(total|avg)_/i, '')}</small>
                        <b>{fmtVal(outputAnalytics.avg)}</b>
                        <span>per row</span>
                      </div>
                    </div>

                    <div className="ex-nb-bars">
                      <div className="ex-nb-brow-lbl">
                        <span>{outputAnalytics.metricCol} by {outputAnalytics.labelCol}</span>
                        <span>top {outputAnalytics.topPts.length}</span>
                      </div>
                      {outputAnalytics.topPts.map((pt, i) => (
                        <div key={`${pt.label}-${i}`} className="ex-nb-brow">
                          <span className="ex-nb-bn">{pt.label}</span>
                          <div className="ex-nb-bt">
                            <div
                              className={`ex-nb-bf ${i === 0 ? 'is-lead' : i === 1 ? 'is-1' : i === 2 ? 'is-2' : 'is-3'}`}
                              style={{ width: `${Math.max(4, (Math.abs(pt.value) / outputAnalytics.max) * 100)}%` }}
                            />
                          </div>
                          <span className="ex-nb-bv">{fmtVal(pt.value)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}

                {focusedRuntime.result.columns.length === 0 ? (
                  <p className="ex-nb-empty-note">{focusedRuntime.result.message || 'Statement executed successfully.'}</p>
                ) : (
                  <div className="ex-table-scroll ex-nb-focus-table-scroll">
                    <table className="ex-nb-ct">
                      <thead>
                        <tr>
                          {focusedRuntime.result.columns.map((col, ci) => {
                            const isNum = focusedRuntime.result!.rows
                              .slice(0, 8)
                              .some((r) => typeof r[ci] === 'number');
                            return (
                              <th key={`${col}-${ci}`} className={isNum ? 'is-num' : ''}>
                                {col}
                              </th>
                            );
                          })}
                          {outputAnalytics && <th className="is-num">share</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {focusedRuntime.result.rows.slice(0, 12).map((row, ri) => {
                          const metricVal = outputAnalytics
                            ? Number(row[focusedRuntime.result!.columns.indexOf(outputAnalytics.metricCol)]) || 0
                            : 0;
                          const sharePct =
                            outputAnalytics && outputAnalytics.total > 0
                              ? (metricVal / outputAnalytics.total) * 100
                              : 0;
                          return (
                            <tr key={ri}>
                              {row.map((val, ci) => (
                                <td
                                  key={ci}
                                  className={
                                    val === null || val === undefined
                                      ? 'is-null'
                                      : typeof val === 'number'
                                        ? 'is-num'
                                        : ci === 0
                                          ? 'is-lead-col'
                                          : ''
                                  }
                                >
                                  {val === null || val === undefined ? 'NULL' : String(val)}
                                </td>
                              ))}
                              {outputAnalytics && (
                                <td className="is-num">
                                  <span className="ex-nb-sh-cell">
                                    <span className="ex-nb-mini-bar" aria-hidden="true">
                                      <i
                                        style={{
                                          width: `${Math.min(100, Math.max(3, (Math.abs(metricVal) / outputAnalytics.max) * 100))}%`,
                                        }}
                                      />
                                    </span>
                                    <span>{sharePct.toFixed(1)}%</span>
                                  </span>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Quiet Live Kernel Footer */}
          <footer className="ex-nb-kfoot">
            <div className="ex-nb-ktbls">
              {tableNames.slice(0, 4).map((name) => {
                const entry = tables.find((t) => t.tableName === name);
                return (
                  <button
                    key={name}
                    type="button"
                    className="ex-nb-ktbl"
                    onClick={() => setFocusTab('schema')}
                    title={`Inspect ${name} columns`}
                  >
                    {name}
                    {entry ? <span>{entry.rowCount}</span> : null}
                  </button>
                );
              })}
              {tableNames.length > 4 && (
                <button type="button" className="ex-nb-ktbl" onClick={() => setFocusTab('schema')}>
                  +{tableNames.length - 4} more
                </button>
              )}
            </div>
            <div className={`ex-nb-kstat ${kernel.isBusy ? 'is-busy' : ''}`}>
              <i aria-hidden="true" />
              <span>{kernel.isBusy ? 'Executing' : 'Ready · sql.js WASM'}</span>
            </div>
          </footer>
        </aside>
      </div>

      <StudioModal
        isOpen={confirmRestartOpen}
        title="Restart Notebook Kernel?"
        subtitle="Choose whether to only clear cell outputs or also reset all synthesized/imported session tables."
        onClose={() => setConfirmRestartOpen(false)}
        width={440}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <StudioButton size="sm" variant="ghost" onClick={() => setConfirmRestartOpen(false)}>
              Cancel
            </StudioButton>
            <StudioButton size="sm" variant="secondary" onClick={() => void handleConfirmRestart(false)}>
              Clear Outputs Only
            </StudioButton>
            <StudioButton size="sm" variant="danger" onClick={() => void handleConfirmRestart(true)}>
              Restart Kernel &amp; Wipe Tables
            </StudioButton>
          </div>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ex-text-secondary)', lineHeight: 1.55 }}>
          Clearing outputs resets cell counters. Restarting the kernel also drops all tables currently held in the WASM SQLite session.
        </p>
      </StudioModal>
    </div>
  );
};
