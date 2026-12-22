/**
 * StudioNotebookView.tsx — Jupyter-Style Multi-Cell SQL Notebook Workbench
 *
 * Implements complete Jupyter notebook workflows over the shared local SQLite WASM kernel:
 * - Sequential FIFO execution (Run Cell, Run All, Stop Interrupt, Restart & Clear)
 * - In [n]: / Out [n]: prompt numbering & collapsible outputs
 * - Code (SQL + CodeMirror autocomplete) & XSS-free Markdown cells
 * - Lossless .sqlnb + standard Jupyter .ipynb import & export
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Dialect } from '../../../engine/parser';
import type { ExecutionSuccess } from '../../../engine/executor';
import type { StudioSyntaxColors } from '../../IDE/QueryEditor';
import { NotebookCellCard } from '../workbench/NotebookCellCard';
import { StudioBadge, StudioButton, StudioModal } from '../ui';
import { RunTriangleIcon, StopBlockIcon } from '../../Brand/ExIcons';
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
  studioTheme: 'dark' | 'light';
  syntaxColors: StudioSyntaxColors;
  fontSize: number;
  wrapLines: boolean;
  onRefreshCatalog: () => Promise<void> | void;
  onRecordHistory: (sql: string, result: ExecutionSuccess) => void;
  onOpenInStudio: (sql: string, title: string) => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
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

export const StudioNotebookView: React.FC<StudioNotebookViewProps> = ({
  dialect,
  rowsPerTable,
  schemaTables,
  tableNames,
  studioTheme,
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
    () => store.notebooks[0]?.cells[0]?.id || ''
  );
  const [renamingNbId, setRenamingNbId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

  const activeNotebook = useMemo(
    () => store.notebooks.find((n) => n.id === store.activeNotebookId) || store.notebooks[0],
    [store]
  );

  // Persist notebook source changes debounced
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

  const insertCellAt = (type: 'sql' | 'markdown', afterCellId?: string) => {
    const nextCell: NotebookCell = {
      id: makeNotebookId('cell'),
      type,
      source: '',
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
    if (cell.type === 'sql') {
      kernel.enqueueCells([cell]);
    }
    const next = activeNotebook.cells[idx + 1];
    if (next) {
      setActiveCellId(next.id);
    } else {
      insertCellAt('sql', cell.id);
    }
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

  const handleDeleteCell = (cellId: string) => {
    if (activeNotebook.cells.length <= 1) return;
    const idx = activeNotebook.cells.findIndex((c) => c.id === cellId);
    const fallback = activeNotebook.cells[idx - 1] || activeNotebook.cells[idx + 1];
    updateActiveCells((cells) => cells.filter((c) => c.id !== cellId));
    kernel.clearCellRuntime(cellId);
    if (fallback && activeCellId === cellId) {
      setActiveCellId(fallback.id);
    }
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

  const handleCopyCsv = (cols: string[], rows: unknown[][]) => {
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [cols.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    navigator.clipboard?.writeText(csv);
    onNotice('Copied cell output as CSV', 'success');
  };

  const handleConfirmRestart = async (wipeTables: boolean) => {
    setConfirmRestartOpen(false);
    await kernel.restartKernel(wipeTables);
    onNotice(
      wipeTables ? 'Kernel restarted & session tables cleared.' : 'Outputs & execution counters cleared.',
      'success'
    );
  };

  const activeCell = activeNotebook.cells.find((c) => c.id === activeCellId) || activeNotebook.cells[0];

  return (
    <div className="ex-nb-shell">
      <input
        ref={importInputRef}
        type="file"
        accept=".sqlnb,.ipynb,.json"
        style={{ display: 'none' }}
        onChange={handleImportNotebook}
      />

      {/* Notebook Tabs Bar */}
      <div className="ex-nb-tabs">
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
          <button
            type="button"
            className="ex-nb-tab-add"
            onClick={handleCreateNotebook}
            title="New SQL Notebook"
          >
            + New Notebook
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StudioBadge tone={kernel.isBusy ? 'warning' : 'success'}>
            {kernel.isBusy ? 'Kernel Busy' : `Kernel Idle · ${tableNames.length} tbl`}
          </StudioBadge>
        </div>
      </div>

      {/* Jupyter Toolbar */}
      <div className="ex-nb-toolbar">
        <div className="ex-nb-toolbar-group">
          <StudioButton size="sm" variant="secondary" onClick={() => insertCellAt('sql', activeCell?.id)}>
            + SQL Cell
          </StudioButton>
          <StudioButton size="sm" variant="secondary" onClick={() => insertCellAt('markdown', activeCell?.id)}>
            + Markdown
          </StudioButton>
          <span className="ex-nb-sep" />
          <StudioButton
            size="sm"
            variant="primary"
            onClick={() => activeCell && activeCell.type === 'sql' && kernel.enqueueCells([activeCell])}
            disabled={!activeCell || activeCell.type !== 'sql'}
          >
            <RunTriangleIcon size={10} color="currentColor" />
            <span>Run Cell</span>
          </StudioButton>
          <StudioButton
            size="sm"
            variant="secondary"
            data-testid="nb-btn-run-all"
            onClick={() => kernel.enqueueCells(activeNotebook.cells)}
            disabled={kernel.isBusy}
          >
            ▶▶ Run All
          </StudioButton>
          {kernel.isBusy && (
            <StudioButton size="sm" variant="danger" onClick={kernel.stopQueue}>
              <StopBlockIcon size={10} color="currentColor" />
              <span>Stop</span>
            </StudioButton>
          )}
          <StudioButton
            size="sm"
            variant="ghost"
            onClick={() => setConfirmRestartOpen(true)}
            title="Restart SQLite kernel or clear outputs"
          >
            ↻ Restart
          </StudioButton>
        </div>

        <div className="ex-nb-toolbar-group">
          <StudioButton size="sm" variant="ghost" onClick={() => importInputRef.current?.click()}>
            Import
          </StudioButton>
          <StudioButton
            size="sm"
            variant="ghost"
            onClick={() => {
              const name = activeNotebook.title.endsWith('.sqlnb')
                ? activeNotebook.title
                : `${activeNotebook.title}.sqlnb`;
              downloadJson(name, exportNotebookAsSqlnb({ ...activeNotebook, dialect }));
              onNotice(`Exported ${name}`, 'success');
            }}
          >
            .sqlnb
          </StudioButton>
          <StudioButton
            size="sm"
            variant="ghost"
            onClick={() => {
              const base = activeNotebook.title.replace(/\.(sqlnb|ipynb|json)$/i, '');
              downloadJson(`${base}.ipynb`, exportNotebookAsIpynb({ ...activeNotebook, dialect }, kernel.runtimes));
              onNotice(`Exported ${base}.ipynb (Jupyter format)`, 'success');
            }}
          >
            .ipynb
          </StudioButton>
        </div>
      </div>

      {/* Notebook Document Canvas */}
      <div className="ex-nb-canvas">
        <div className="ex-nb-sheet">
          {activeNotebook.cells.map((cell, idx) => (
            <NotebookCellCard
              key={cell.id}
              cell={cell}
              index={idx}
              totalCells={activeNotebook.cells.length}
              isActive={cell.id === activeCellId}
              dialect={dialect}
              schemaTables={schemaTables}
              studioTheme={studioTheme}
              syntaxColors={syntaxColors}
              fontSize={fontSize}
              wrapLines={wrapLines}
              runtime={kernel.runtimes[cell.id] || EMPTY_CELL_RUNTIME}
              onFocus={() => setActiveCellId(cell.id)}
              onChangeSource={(src) =>
                updateActiveCells((cells) =>
                  cells.map((c) => (c.id === cell.id ? { ...c, source: src } : c))
                )
              }
              onRunCell={() => cell.type === 'sql' && kernel.enqueueCells([cell])}
              onRunAndAdvance={() => handleRunActiveAndAdvance(cell.id)}
              onMove={(dir) => handleMoveCell(cell.id, dir)}
              onInsertBelow={(t) => insertCellAt(t, cell.id)}
              onDelete={() => handleDeleteCell(cell.id)}
              onToggleCollapse={() => kernel.toggleOutputCollapse(cell.id)}
              onSelectOutputTab={(tab) => kernel.setOutputTab(cell.id, tab)}
              onOpenInStudio={(sql) => onOpenInStudio(sql, `cell_${idx + 1}.sql`)}
              onCopyCsv={handleCopyCsv}
            />
          ))}

          <div className="ex-nb-bottom-add">
            <StudioButton size="sm" variant="secondary" onClick={() => insertCellAt('sql')}>
              + Add SQL Cell
            </StudioButton>
            <StudioButton size="sm" variant="ghost" onClick={() => insertCellAt('markdown')}>
              + Add Markdown Note
            </StudioButton>
          </div>
        </div>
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
          Clearing outputs resets <code>In [n]:</code> counters to <code>[ ]</code>. Restarting the kernel also drops all tables currently held in the WASM SQLite session.
        </p>
      </StudioModal>
    </div>
  );
};
