/**
 * StatusBar.tsx — VS Code-grade 30px bottom status bar
 *
 * Left: Sidebar toggle (Ctrl+B), Diagnostics counter, Query status & timing
 * Right: Ln/Col, Spaces: 2, UTF-8, Dialect picker (upward popover), Panel toggle,
 *        Active Theme/Extensions badge, Theme flip, Classic Win95 switch
 */

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { Dialect } from '../../../engine/parser';
import { StudioDropdown } from '../ui';
import { DuckAvatar } from '../cdo/DuckAvatar';

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function estimateLocalStorageBytes(): number {
  try {
    let total = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) ?? '';
      total += (k.length + (window.localStorage.getItem(k)?.length ?? 0)) * 2;
    }
    return total;
  } catch {
    return 0;
  }
}

interface StorageStats {
  usage: number;
  quota: number;
  estimated: boolean;
}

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
}) => {
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const reqSeqRef = React.useRef(0);

  const readStorage = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const seq = ++reqSeqRef.current;
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (seq !== reqSeqRef.current) return;
        const usage = typeof est.usage === 'number' && Number.isFinite(est.usage) ? Math.max(0, est.usage) : 0;
        const quota = typeof est.quota === 'number' && Number.isFinite(est.quota) ? Math.max(0, est.quota) : 0;
        if (quota > 0) {
          setStorage({ usage, quota, estimated: true });
          return;
        }
      }
    } catch { /* fall back to localStorage estimate */ }
    if (seq !== reqSeqRef.current) return;
    const lsBytes = Math.max(0, estimateLocalStorageBytes());
    setStorage({ usage: lsBytes, quota: 5 * 1024 * 1024, estimated: false });
  }, []);

  // Re-measure on mount, query/table changes, VFS mutations, cross-tab storage, focus, and 10s visible tick
  useEffect(() => {
    const id = window.setTimeout(() => { void readStorage(); }, 0);
    return () => window.clearTimeout(id);
  }, [readStorage, tableCount, execMs]);

  useEffect(() => {
    const onChanged = () => { void readStorage(); };
    const onVisibility = () => {
      if (!document.hidden) void readStorage();
    };
    window.addEventListener('exnihilo-storage-changed', onChanged);
    window.addEventListener('storage', onChanged);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(() => {
      if (!document.hidden) void readStorage();
    }, 10_000);
    return () => {
      reqSeqRef.current++;
      window.removeEventListener('exnihilo-storage-changed', onChanged);
      window.removeEventListener('storage', onChanged);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [readStorage]);

  const storagePct = storage && storage.quota > 0
    ? Math.min(100, Math.max(0, (storage.usage / storage.quota) * 100))
    : 0;
  const storageTone = storagePct >= 90 ? 'is-crit' : storagePct >= 70 ? 'is-warn' : '';
  const storageFillPct = storage && storage.usage > 0 ? Math.max(4, storagePct) : 0;
  const storageText = storage
    ? `${formatBytesCompact(storage.usage)} / ${formatBytesCompact(storage.quota)}`
    : '';

  return (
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

      {storage && (
        <>
          <span className="ex-status-sep">·</span>
          <button
            type="button"
            className={`ex-status-btn ex-status-storage ${storageTone}`.trim()}
            onClick={() => void readStorage()}
            title={`Local storage: ${formatBytesCompact(storage.usage)} / ${formatBytesCompact(storage.quota)} (${storagePct.toFixed(storagePct < 1 ? 2 : 1)}%)${storage.estimated ? ' · Origin quota' : ' · localStorage'} — Click to refresh`}
            aria-label={`Storage used ${formatBytesCompact(storage.usage)} of ${formatBytesCompact(storage.quota)}`}
            data-testid="status-storage-bar"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <ellipse cx="12" cy="5.5" rx="8" ry="2.8" />
              <path d="M4 5.5v6.5c0 1.55 3.58 2.8 8 2.8s8-1.25 8-2.8V5.5" />
              <path d="M4 12v6.5c0 1.55 3.58 2.8 8 2.8s8-1.25 8-2.8V12" />
            </svg>
            <span className="ex-storage-track" aria-hidden="true">
              <span className="ex-storage-fill" style={{ width: `${storageFillPct}%` }} />
            </span>
            <span className="ex-storage-txt">{storageText}</span>
          </button>
        </>
      )}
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
};
