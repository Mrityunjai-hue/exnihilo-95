/**
 * NotebookCellCard.tsx — Classic Jupyter-style SQL / Markdown Cell + Inline Output
 */

'use client';

import React, { useState } from 'react';
import type { Dialect } from '../../../engine/parser';
import { QueryEditor, type StudioSyntaxColors } from '../../IDE/QueryEditor';
import { StudioChartView } from './ResultsViews';
import { SafeMarkdown } from './SafeMarkdown';
import { StudioBadge, StudioButton } from '../ui';
import { RunTriangleIcon, TrashCanIcon } from '../../Brand/ExIcons';
import type { CellRuntimeState, NotebookCell } from '../../../types/notebook';

export interface NotebookCellCardProps {
  cell: NotebookCell;
  index: number;
  totalCells: number;
  isActive: boolean;
  dialect: Dialect;
  schemaTables: Record<string, string[]>;
  studioTheme: 'dark' | 'light';
  syntaxColors: StudioSyntaxColors;
  fontSize: number;
  wrapLines: boolean;
  runtime: CellRuntimeState;
  onFocus: () => void;
  onChangeSource: (source: string) => void;
  onRunCell: () => void;
  onRunAndAdvance: () => void;
  onMove: (dir: -1 | 1) => void;
  onInsertBelow: (type: 'sql' | 'markdown') => void;
  onDelete: () => void;
  onToggleCollapse: () => void;
  onSelectOutputTab: (tab: 'table' | 'chart') => void;
  onOpenInStudio: (sql: string) => void;
  onCopyCsv: (cols: string[], rows: unknown[][]) => void;
}

export const NotebookCellCard: React.FC<NotebookCellCardProps> = ({
  cell,
  index,
  totalCells,
  isActive,
  dialect,
  schemaTables,
  studioTheme,
  syntaxColors,
  fontSize,
  wrapLines,
  runtime,
  onFocus,
  onChangeSource,
  onRunCell,
  onRunAndAdvance,
  onMove,
  onInsertBelow,
  onDelete,
  onToggleCollapse,
  onSelectOutputTab,
  onOpenInStudio,
  onCopyCsv,
}) => {
  const [editingMd, setEditingMd] = useState(() => cell.type === 'markdown' && !cell.source.trim());

  const promptBadge =
    runtime.status === 'running' || runtime.status === 'queued'
      ? 'In [*]:'
      : runtime.executionCount !== null
        ? `In [${runtime.executionCount}]:`
        : 'In [ ]:';

  const outBadge =
    runtime.executionCount !== null ? `Out [${runtime.executionCount}]:` : 'Out:';

  const handleKeyDownCapture = (e: React.KeyboardEvent) => {
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (cell.type === 'markdown') {
        setEditingMd(false);
        onRunAndAdvance();
      } else {
        onRunAndAdvance();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (cell.type === 'markdown') setEditingMd(false);
      else onRunCell();
    }
  };

  const hasOutput =
    cell.type === 'sql' && (Boolean(runtime.error) || Boolean(runtime.result));

  return (
    <article
      className={`ex-nb-cell ${isActive ? 'is-active' : ''} ${
        runtime.status === 'running' ? 'is-running' : ''
      } ${runtime.status === 'error' ? 'is-error' : ''}`.trim()}
      data-testid={`nb-cell-${index}`}
      onMouseDown={onFocus}
      onFocus={onFocus}
      onKeyDownCapture={handleKeyDownCapture}
    >
      {/* Cell Header Strip (Mobile-friendly gutter + actions) */}
      <div className="ex-nb-cell-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {cell.type === 'sql' ? (
            <button
              type="button"
              className="ex-nb-run-chip"
              onClick={(e) => {
                e.stopPropagation();
                onRunCell();
              }}
              title="Run cell (Ctrl+Enter) · Run & advance (Shift+Enter)"
              aria-label={`Run SQL cell ${index + 1}`}
            >
              <RunTriangleIcon size={10} color="currentColor" />
              <span className="ex-nb-prompt">{promptBadge}</span>
            </button>
          ) : (
            <span className="ex-nb-md-tag">Markdown</span>
          )}

          {runtime.status === 'queued' && <StudioBadge tone="info">Queued</StudioBadge>}
          {runtime.status === 'running' && <StudioBadge tone="info">Executing…</StudioBadge>}
          {runtime.status === 'success' && runtime.execMs !== null && (
            <span className="ex-nb-timing">
              {runtime.result?.rowCount ?? 0} rows · {runtime.execMs.toFixed(1)} ms
            </span>
          )}
        </div>

        <div className="ex-nb-cell-actions">
          {cell.type === 'markdown' && (
            <StudioButton
              size="sm"
              variant="ghost"
              onClick={() => setEditingMd((v) => !v)}
            >
              {editingMd ? 'Render' : 'Edit'}
            </StudioButton>
          )}
          {cell.type === 'sql' && (
            <StudioButton
              size="sm"
              variant="ghost"
              onClick={() => onOpenInStudio(cell.source)}
              title="Open this cell SQL in a Workspace tab"
            >
              To Tab
            </StudioButton>
          )}
          <StudioButton
            size="sm"
            variant="ghost"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label="Move cell up"
            title="Move cell up"
          >
            ↑
          </StudioButton>
          <StudioButton
            size="sm"
            variant="ghost"
            disabled={index >= totalCells - 1}
            onClick={() => onMove(1)}
            aria-label="Move cell down"
            title="Move cell down"
          >
            ↓
          </StudioButton>
          <StudioButton
            size="sm"
            variant="ghost"
            onClick={() => onInsertBelow('sql')}
            title="Insert SQL cell below"
          >
            + SQL
          </StudioButton>
          <StudioButton
            size="sm"
            variant="ghost"
            onClick={() => onInsertBelow('markdown')}
            title="Insert Markdown cell below"
          >
            + MD
          </StudioButton>
          <StudioButton
            size="sm"
            variant="ghost"
            disabled={totalCells <= 1}
            onClick={onDelete}
            aria-label="Delete cell"
            title="Delete cell"
          >
            <TrashCanIcon size={12} color="currentColor" />
          </StudioButton>
        </div>
      </div>

      {/* Cell Input Body */}
      <div className="ex-nb-cell-input">
        <div className="ex-nb-gutter" aria-hidden="true">
          {cell.type === 'sql' ? promptBadge : 'Md:'}
        </div>
        <div className="ex-nb-input-main">
          {cell.type === 'sql' ? (
            <div className="ex-nb-editor-wrap">
              <QueryEditor
                value={cell.source}
                onChange={onChangeSource}
                onRun={() => onRunCell()}
                dialect={dialect}
                schemaTables={schemaTables}
                studioTheme={studioTheme}
                syntaxColors={syntaxColors}
                fontSize={fontSize}
                wrapLines={wrapLines}
              />
            </div>
          ) : editingMd ? (
            <textarea
              className="ex-nb-md-textarea"
              value={cell.source}
              autoFocus
              placeholder="Write Markdown notes (# Heading, **bold**, `inline SQL`, - bullets)…"
              onChange={(e) => onChangeSource(e.target.value)}
              onBlur={() => {
                if (cell.source.trim()) setEditingMd(false);
              }}
            />
          ) : (
            <div
              className="ex-nb-md-preview"
              onDoubleClick={() => setEditingMd(true)}
              title="Double-click to edit Markdown"
            >
              <SafeMarkdown source={cell.source} />
            </div>
          )}
        </div>
      </div>

      {/* Inline Jupyter Output Block */}
      {hasOutput && (
        <div className="ex-nb-cell-output">
          <button
            type="button"
            className="ex-nb-gutter ex-nb-out-gutter"
            onClick={onToggleCollapse}
            title={runtime.outputCollapsed ? 'Expand output' : 'Collapse output'}
          >
            {outBadge}
          </button>

          <div className="ex-nb-output-main">
            {runtime.error ? (
              <div className="ex-error-banner" role="alert">
                <strong>SQL Execution Error:</strong>
                <span>{runtime.error}</span>
              </div>
            ) : runtime.result ? (
              runtime.outputCollapsed ? (
                <button
                  type="button"
                  className="ex-nb-collapsed-bar"
                  onClick={onToggleCollapse}
                >
                  Output collapsed ({runtime.result.rowCount} rows) — click to expand
                </button>
              ) : (
                <>
                  <div className="ex-nb-out-meta">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <StudioButton
                        size="sm"
                        variant={(runtime.outputTab || 'table') === 'table' ? 'secondary' : 'ghost'}
                        onClick={() => onSelectOutputTab('table')}
                      >
                        Table
                      </StudioButton>
                      <StudioButton
                        size="sm"
                        variant={runtime.outputTab === 'chart' ? 'secondary' : 'ghost'}
                        onClick={() => onSelectOutputTab('chart')}
                      >
                        Chart
                      </StudioButton>
                      {runtime.result.inferredTables.length > 0 && (
                        <StudioBadge tone="info">
                          Synthesized: {runtime.result.inferredTables.join(', ')}
                        </StudioBadge>
                      )}
                    </div>
                    {runtime.result.columns.length > 0 && (
                      <StudioButton
                        size="sm"
                        variant="ghost"
                        onClick={() => onCopyCsv(runtime.result!.columns, runtime.result!.rows)}
                      >
                        Copy CSV
                      </StudioButton>
                    )}
                  </div>

                  {runtime.outputTab === 'chart' ? (
                    <div className="ex-nb-chart-box">
                      <StudioChartView
                        columns={runtime.result.columns}
                        rows={runtime.result.rows}
                      />
                    </div>
                  ) : runtime.result.columns.length === 0 ? (
                    <div className="ex-nb-ok-msg">
                      {runtime.result.message || 'Statement executed successfully against local kernel.'}
                    </div>
                  ) : (
                    <div className="ex-table-scroll ex-nb-table-scroll">
                      <table className="ex-table">
                        <thead>
                          <tr>
                            {runtime.result.columns.map((col, ci) => {
                              const isNumCol = runtime.result!.rows
                                .slice(0, 8)
                                .some((r) => typeof r[ci] === 'number');
                              return (
                                <th key={`${col}-${ci}`} className={isNumCol ? 'is-num' : ''}>
                                  {col}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {runtime.result.rows.slice(0, 100).map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cellVal, ci) => (
                                <td
                                  key={ci}
                                  className={
                                    cellVal === null || cellVal === undefined
                                      ? 'is-null'
                                      : typeof cellVal === 'number'
                                        ? 'is-num'
                                        : ''
                                  }
                                >
                                  {cellVal === null || cellVal === undefined ? 'NULL' : String(cellVal)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {runtime.result.rows.length > 100 && (
                        <div className="ex-nb-trunc-note">
                          Showing first 100 of {runtime.result.rows.length} rows inline. Use Copy CSV or To Tab for full export.
                        </div>
                      )}
                    </div>
                  )}
                </>
              )
            ) : null}
          </div>
        </div>
      )}
    </article>
  );
};
