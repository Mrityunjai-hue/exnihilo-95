/**
 * StatusBar.tsx — VS Code-grade 30px bottom status bar
 *
 * Left: Sidebar toggle (Ctrl+B), Diagnostics counter, Query status & timing
 * Right: Ln/Col, Spaces: 2, UTF-8, Dialect picker (upward popover), Panel toggle,
 *        Active Theme/Extensions badge, Theme flip, Classic Win95 switch
 */

'use client';

import React from 'react';
import type { Dialect } from '../../../engine/parser';
import { StudioDropdown } from '../ui';
import { DuckAvatar } from '../cdo/DuckAvatar';

const DIALECT_OPTS: { value: Dialect; label: string; badge?: string }[] = [
  { value: 'PostgreSQL', label: 'PostgreSQL', badge: 'PG' },
  { value: 'MySQL', label: 'MySQL', badge: '8.0' },
  { value: 'SQLite', label: 'SQLite', badge: 'WASM' },
  { value: 'SSMS', label: 'SQL Server', badge: 'T-SQL' },
];

export interface StatusBarProps {
  isEditorView: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
  isRunning: boolean;
  hasError: boolean;
  execMs: number | null;
  tableCount: number;
  rowsPerTable: number;
  cursorPos: { line: number; col: number };
  errorCount: number;
  warningCount: number;
  onOpenProblems: () => void;
  dialect: Dialect;
  onDialectChange: (d: Dialect) => void;
  activeThemeLabel: string;
  activeThemeScheme: 'dark' | 'light';
  isDefaultTheme: boolean;
  onResetTheme: () => void;
  onOpenThemes: () => void;
  onToggleQuickTheme: () => void;
  snowfallInstalled?: boolean;
  snowfallOn?: boolean;
  onToggleSnowfall?: () => void;
  onClearSnow?: () => void;
  cdoInstalled?: boolean;
  cdoOpen?: boolean;
  cdoCount?: number;
  cdoCrit?: number;
  onToggleCdo?: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  isEditorView,
  sidebarOpen,
  onToggleSidebar,
  panelOpen,
  onTogglePanel,
  isRunning,
  hasError,
  execMs,
  tableCount,
  rowsPerTable,
  cursorPos,
  errorCount,
  warningCount,
  onOpenProblems,
  dialect,
  onDialectChange,
  activeThemeLabel,
  activeThemeScheme,
  isDefaultTheme,
  onResetTheme,
  onOpenThemes,
  onToggleQuickTheme,
  snowfallInstalled = false,
  snowfallOn = false,
  onToggleSnowfall,
  onClearSnow,
  cdoInstalled = false,
  cdoOpen = false,
  cdoCount = 0,
  cdoCrit = 0,
  onToggleCdo,
}) => (
  <footer className="ex-statusbar">
    <div className="ex-status-group">
      {isEditorView && (
        <button
          type="button"
          className={`ex-status-btn ex-status-icon-btn ${sidebarOpen ? 'is-active' : ''}`.trim()}
          onClick={onToggleSidebar}
          aria-label="Toggle Explorer Sidebar (Ctrl+B)"
          title="Toggle Explorer Sidebar (Ctrl/Cmd+B)"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="9" y1="4" x2="9" y2="20" />
          </svg>
        </button>
      )}

      {isEditorView && (
        <button
          type="button"
          className={`ex-status-btn ${errorCount > 0 ? 'has-err' : ''}`.trim()}
          onClick={onOpenProblems}
          title="Show SQL Problems & Diagnostics"
        >
          <span className="ex-status-diag">⊗ {errorCount}</span>
          <span className="ex-status-diag">△ {warningCount}</span>
        </button>
      )}

      <span className="ex-status-sep">·</span>
      <span className="ex-status-ready">
        <span className={`ex-status-dot ${isRunning ? 'busy' : hasError ? 'err' : ''}`.trim()} />
        <span>{isRunning ? 'Executing…' : hasError ? 'Error' : 'Ready'}</span>
      </span>

      {execMs !== null && (
        <>
          <span className="ex-status-sep">·</span>
          <span>{execMs.toFixed(0)} ms</span>
        </>
      )}

      <span className="ex-status-sep">·</span>
      <span>{tableCount} {tableCount === 1 ? 'table' : 'tables'}</span>
      <span className="ex-status-sep">·</span>
      <span>{rowsPerTable} rows/tbl</span>
    </div>

    <div className="ex-status-group">
      {isEditorView && (
        <>
          <span className="ex-status-metric">Ln {cursorPos.line}, Col {cursorPos.col}</span>
          <span className="ex-status-meta">Spaces: 2</span>
          <span className="ex-status-meta">UTF-8</span>
          <StudioDropdown<Dialect>
            value={dialect}
            options={DIALECT_OPTS}
            onChange={onDialectChange}
            placement="top"
            align="right"
            compact
            ariaLabel="SQL dialect"
            className="ex-status-dialect"
          />
          <button
            type="button"
            className="ex-status-btn"
            onClick={onTogglePanel}
            title="Toggle results panel (Ctrl/Cmd+J)"
          >
            {panelOpen ? 'Hide Panel' : 'Show Panel'}
          </button>
          <span className="ex-status-sep">·</span>
        </>
      )}

      <button
        type="button"
        className="ex-status-btn"
        onClick={onOpenThemes}
        title="Browse themes & extensions (Ctrl+Shift+X)"
      >
        {activeThemeLabel}
      </button>

      {!isDefaultTheme && (
        <button
          type="button"
          className="ex-status-btn ex-status-reset"
          onClick={onResetTheme}
          title="Restore default Calm Neutral Dark theme"
        >
          Reset
        </button>
      )}

      {cdoInstalled && onToggleCdo && (
        <button
          type="button"
          className={`ex-status-btn ex-status-cdo ${cdoOpen ? 'is-active' : ''}`.trim()}
          onClick={onToggleCdo}
          aria-label="Toggle Chief Debugging Officer (Ctrl+Shift+D)"
          aria-pressed={cdoOpen}
          title="Chief Debugging Officer (Ctrl+Shift+D)"
          data-testid="status-cdo-toggle"
        >
          <DuckAvatar mood={cdoCrit > 0 ? 'alert' : 'calm'} size={15} scheme={activeThemeScheme} strokeWidth={2.6} />
          <span>CDO</span>
          {cdoCount > 0 && (
            <span className={`ex-status-cdo-cnt ${cdoCrit > 0 ? 'is-crit' : ''}`}>{cdoCount}</span>
          )}
        </button>
      )}

      {snowfallInstalled && onToggleSnowfall && (
        <>
          <button
            type="button"
            className={`ex-status-btn ex-status-snow ${snowfallOn ? 'is-active' : ''}`.trim()}
            onClick={onToggleSnowfall}
            aria-label={snowfallOn ? 'Turn off interactive snowfall' : 'Turn on interactive snowfall'}
            aria-pressed={snowfallOn}
            title={snowfallOn ? 'Interactive Snowfall ON — sweep cursor across snowdrifts to clean' : 'Turn on interactive snowfall'}
            data-testid="status-snow-toggle"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="12" y1="2" x2="12" y2="22" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <line x1="4.9" y1="4.9" x2="19.1" y2="19.1" />
              <line x1="19.1" y1="4.9" x2="4.9" y2="19.1" />
            </svg>
            <span>Snow</span>
          </button>
          {snowfallOn && onClearSnow && (
            <button
              type="button"
              className="ex-status-btn"
              onClick={onClearSnow}
              title="Sweep all settled snow away"
              aria-label="Sweep snow"
              data-testid="status-snow-clear"
            >
              Sweep
            </button>
          )}
        </>
      )}

      <button type="button" className="ex-link-btn" onClick={onToggleQuickTheme}>
        {activeThemeScheme === 'dark' ? 'Light' : 'Dark'}
      </button>
    </div>
  </footer>
);
