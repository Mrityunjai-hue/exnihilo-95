/**
 * NotebookCellCard.tsx — Editorial Canvas Cell for SQL Notebooks (Canvas & Focus Dock)
 *
 * Flowing borderless cell row with flush active focus wash, subtle index gutter,
 * contextual inline actions on the active cell, real CodeMirror SQL editor,
 * XSS-free Markdown notes, and a calm one-line result summary linking to the Focus Canvas.
 */

'use client';

import React, { useState } from 'react';
import type { Dialect } from '../../../engine/parser';
import { QueryEditor, type StudioSyntaxColors } from '../../IDE/QueryEditor';
import { SafeMarkdown } from './SafeMarkdown';
import type { CellRuntimeState, NotebookCell } from '../../../types/notebook';

export interface NotebookCellCardProps {
  cell: NotebookCell;
  index: number;
  sqlOrder?: number;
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
  onDuplicate: () => void;
  onInsertBelow: (type: 'sql' | 'markdown') => void;
  onDelete: () => void;
  onOpenInStudio: (sql: string) => void;
  onInspectOutput: () => void;
}

function deriveCellLabel(cell: NotebookCell, index: number): string {
  if (cell.type === 'markdown') return 'Note';
  const lines = cell.source.split('\n').map((l) => l.trim()).filter(Boolean);
  const comment = lines.find((l) => l.startsWith('--'));
  if (comment) {
    const cleaned = comment.replace(/^--+\s*/, '').slice(0, 38);
    if (cleaned.length >= 3) return cleaned;
  }
  const fromMatch = cell.source.match(/\bFROM\s+["'`]?([a-zA-Z0-9_]+)/i);
  if (fromMatch?.[1]) return `Query · ${fromMatch[1]}`;
  return `SQL Cell ${index + 1}`;
}

export const NotebookCellCard: React.FC<NotebookCellCardProps> = ({
  cell,
  index,
  sqlOrder,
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
  onDuplicate,
  onInsertBelow,
  onDelete,
  onOpenInStudio,
  onInspectOutput,
}) => {
  const [editingMd, setEditingMd] = useState(() => cell.type === 'markdown' && !cell.source.trim());

  const idxLabel =
    cell.type === 'markdown'
      ? 'MD'
      : runtime.status === 'running' || runtime.status === 'queued'
        ? '••'
        : String(runtime.executionCount ?? sqlOrder ?? index + 1).padStart(2, '0');

  const cellTitle = deriveCellLabel(cell, index);

  const handleKeyDownCapture = (e: React.KeyboardEvent) => {
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (cell.type === 'markdown') setEditingMd(false);
      onRunAndAdvance();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (cell.type === 'markdown') setEditingMd(false);
      else onRunCell();
    }
  };

  // Compact 1-line summary beneath SQL editor pointing into the Focus Canvas
  const summaryInfo = (() => {
    if (cell.type !== 'sql') return null;
    if (runtime.status === 'queued') return { tone: 'busy', text: 'Queued in FIFO kernel…' };
    if (runtime.status === 'running') return { tone: 'busy', text: 'Executing against local WASM kernel…' };
    if (runtime.error) return { tone: 'err', text: runtime.error.split('\n')[0].slice(0, 86) };
    if (runtime.result) {
      const n = runtime.result.rowCount;
      const topRow = runtime.result.rows[0];
      const preview =
        topRow && topRow.length > 0 && topRow[0] !== null && topRow[0] !== undefined
          ? String(topRow[0]).slice(0, 26)
          : null;
      return {
        tone: 'ok',
        text: `${n} ${n === 1 ? 'row' : 'rows'}`,
        detail: preview ? `Lead: ${preview}` : runtime.result.message || 'Done',
      };
    }
    return null;
  })();

  return (
    <article
      className={`ex-nb-cell ${isActive ? 'is-active' : ''} ${
        runtime.status === 'running' ? 'is-running' : ''
      } ${runtime.status === 'error' ? 'is-error' : ''} ${
        cell.type === 'markdown' ? 'is-md' : ''
      }`.trim()}
      data-testid={`nb-cell-${index}`}
      onMouseDown={onFocus}
      onFocus={onFocus}
      onKeyDownCapture={handleKeyDownCapture}
    >
      <div className="ex-nb-cidx" aria-hidden="true">
        {idxLabel}
      </div>

      <div className="ex-nb-cmain">
        {cell.type === 'sql' ? (
          <>
            <div className="ex-nb-chead">
              <div className="ex-nb-clabel">
                <span>{cellTitle}</span>
                {runtime.execMs !== null && (
                  <small className="ex-nb-ms">{runtime.execMs.toFixed(1)} ms</small>
                )}
              </div>

              <div className="ex-nb-cacts">
                <button
                  type="button"
                  className="ex-nb-cact is-run"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRunCell();
                  }}
                  title="Run cell (Ctrl+Enter) · Run & advance (Shift+Enter)"
                  aria-label={`Run SQL cell ${index + 1}`}
                >
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                  <span>Run</span>
                </button>

                {isActive && (
                  <>
                    <button
                      type="button"
                      className="ex-nb-cact"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInStudio(cell.source);
                      }}
                      title="Open in SQL Editor tab"
                    >
                      To Tab
                    </button>
                    <button
                      type="button"
                      className="ex-nb-cact is-icon"
                      disabled={index === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMove(-1);
                      }}
                      aria-label="Move cell up"
                      title="Move cell up"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="18 15 12 9 6 15" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="ex-nb-cact is-icon"
                      disabled={index >= totalCells - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMove(1);
                      }}
                      aria-label="Move cell down"
                      title="Move cell down"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="ex-nb-cact is-icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicate();
                      }}
                      aria-label="Duplicate cell"
                      title="Duplicate cell"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="9" width="12" height="12" rx="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="ex-nb-cact is-icon"
                      disabled={totalCells <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete();
                      }}
                      aria-label="Delete cell"
                      title="Delete cell"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14H6L5 6" />
                        <path d="M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  </>
                )}
              </div>
            </div>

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

            {summaryInfo && (
              <div className={`ex-nb-csum is-${summaryInfo.tone}`}>
                <i className="ex-nb-sdot" aria-hidden="true" />
                <span className="ex-nb-sum-txt">
                  {summaryInfo.text}
                  {summaryInfo.detail && (
                    <>
                      {' · '}
                      <strong>{summaryInfo.detail}</strong>
                    </>
                  )}
                </span>
                {summaryInfo.tone === 'ok' && (
                  isActive ? (
                    <span className="ex-nb-sum-link is-here">Live in Focus Canvas</span>
                  ) : (
                    <button
                      type="button"
                      className="ex-nb-sum-link"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectOutput();
                      }}
                    >
                      Inspect →
                    </button>
                  )
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="ex-nb-chead is-md-head">
              <span className="ex-nb-md-tag">INSIGHT</span>
              {isActive && (
                <div className="ex-nb-cacts">
                  <button
                    type="button"
                    className="ex-nb-cact"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingMd((v) => !v);
                    }}
                  >
                    {editingMd ? 'Done' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    className="ex-nb-cact is-icon"
                    disabled={index === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMove(-1);
                    }}
                    aria-label="Move cell up"
                    title="Move cell up"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="18 15 12 9 6 15" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="ex-nb-cact is-icon"
                    disabled={index >= totalCells - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMove(1);
                    }}
                    aria-label="Move cell down"
                    title="Move cell down"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="ex-nb-cact is-icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicate();
                    }}
                    aria-label="Duplicate note"
                    title="Duplicate note"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="12" height="12" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="ex-nb-cact is-icon"
                    disabled={totalCells <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete();
                    }}
                    aria-label="Delete note"
                    title="Delete note"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14H6L5 6" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            {editingMd ? (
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
          </>
        )}
      </div>

      {/* Jupyter/VS Code-style insert-below divider (cleanly hidden at rest, revealed on hover/active/touch) */}
      <div className="ex-nb-insert-seam" aria-label={`Insert cell below cell ${index + 1}`}>
        <div className="ex-nb-insert-pill">
          <button
            type="button"
            className="ex-nb-seam-btn"
            data-testid={`nb-insert-sql-${index}`}
            onClick={(e) => {
              e.stopPropagation();
              onInsertBelow('sql');
            }}
            title="Insert SQL cell below"
          >
            + SQL
          </button>
          <span className="ex-nb-seam-dot" aria-hidden="true">·</span>
          <button
            type="button"
            className="ex-nb-seam-btn"
            data-testid={`nb-insert-md-${index}`}
            onClick={(e) => {
              e.stopPropagation();
              onInsertBelow('markdown');
            }}
            title="Insert Markdown note below"
          >
            + Note
          </button>
        </div>
      </div>
    </article>
  );
};
