/**
 * Toolbar.tsx — Clean, Uncluttered Studio Action Toolbar
 * Includes primary execution, inline synthetic row generator, dialect picker,
 * ERD, templates, and a sleek consolidated 'More' dropdown menu.
 */

import React, { useState, useRef, useEffect } from 'react';
import { Dialect } from '../../engine/parser';
import { useTheme } from '../../hooks/useTheme';
import { CopilotIcon } from '../Win95/Win95Icons';
import {
  BoltSelectIcon,
  CopySheetsIcon,
  DetectiveBadgeIcon,
  GlobeNetIcon,
  HistoryClockIcon,
  LinkShareIcon,
  MoreDotsIcon,
  RunTriangleIcon,
  SaveDiskIcon,
  SearchLensIcon,
  SlidersGearIcon,
  SparkIdeaIcon,
  WandFormatIcon,
} from '../Brand/ExIcons';

interface ToolbarProps {
  dialect:              Dialect;
  onDialectChange:      (dialect: Dialect) => void;
  rowsPerTable?:        number;
  onRowsPerTableChange?: (count: number) => void;
  onRun:                () => void;
  onRunSelection?:      () => void;
  onCancelQuery?:       () => void;
  onOpenCommandPalette?: () => void;
  onReset:              () => void;
  onFormatSql?:         () => void;
  onTranslateDialect?:  () => void;
  onOpenExplainPlan?:   () => void;
  onInsertTemplate?:    (templateSql: string) => void;
  onToggleHistory?:     () => void;
  onOpenWorkspaces?:    () => void;
  onOpenSnapshots?:     () => void;
  onOpenERD?:           () => void;
  onOpenDetective?:     () => void;
  onOpenCopilot?:       () => void;
  onOpenHelp:           () => void;
  onOpenSettings:       () => void;
  onStartTour:          () => void;
  onOpenShare?:         () => void;
  crtEnabled?:          boolean;
  onToggleCrt?:         () => void;
  isLoading:            boolean;
  hasSelection?:        boolean;
  selectedLineCount?:   number;
  historyCount?:        number;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  dialect,
  onDialectChange,
  rowsPerTable = 20,
  onRowsPerTableChange,
  onRun,
  onRunSelection,
  onCancelQuery,
  onOpenCommandPalette,
  onReset,
  onFormatSql,
  onTranslateDialect,
  onOpenExplainPlan,
  onInsertTemplate,
  onToggleHistory,
  onOpenWorkspaces,
  onOpenSnapshots,
  onOpenERD,
  onOpenDetective,
  onOpenCopilot,
  onOpenHelp,
  onOpenSettings,
  onStartTour,
  onOpenShare,
  crtEnabled,
  onToggleCrt,
  isLoading,
  hasSelection = false,
  selectedLineCount = 0,
  historyCount = 0,
}) => {
  const { activeTheme } = useTheme();
  const isDark = activeTheme === 'macos-glass' || activeTheme === 'win95-noir';
  const isMac = activeTheme === 'macos-glass';
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState<string>('0.0');

  useEffect(() => {
    if (!isLoading) {
      setElapsedSec('0.0');
      return;
    }
    const start = performance.now();
    const interval = setInterval(() => {
      const elapsed = (performance.now() - start) / 1000;
      setElapsedSec(elapsed.toFixed(1));
    }, 100);
    return () => clearInterval(interval);
  }, [isLoading]);

  const moreMenuRef = useRef<HTMLDivElement>(null);
  const templateMenuRef = useRef<HTMLDivElement>(null);

  // Auto-close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
      if (templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
        setTemplateMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const templates = [
    {
      label: 'Basic SELECT Query',
      sql: `-- Basic SELECT Query\nSELECT id, name, category, price\nFROM products\nWHERE price > 50\nORDER BY price DESC;`,
    },
    {
      label: 'INNER JOIN Aggregation',
      sql: `-- INNER JOIN & Group Aggregation\nSELECT c.country, COUNT(o.id) AS order_count, SUM(o.total_amount) AS total_revenue\nFROM customers c\nJOIN orders o ON c.id = o.customer_id\nGROUP BY c.country\nHAVING order_count >= 2\nORDER BY total_revenue DESC;`,
    },
    {
      label: 'LEFT JOIN & NULL Filter',
      sql: `-- LEFT JOIN (Find customers with zero orders)\nSELECT c.id, c.name, c.email\nFROM customers c\nLEFT JOIN orders o ON c.id = o.customer_id\nWHERE o.id IS NULL;`,
    },
    {
      label: 'CTE & Subquery (WITH Clause)',
      sql: `-- Common Table Expression (CTE)\nWITH HighValueOrders AS (\n  SELECT customer_id, SUM(total_amount) AS total_spent\n  FROM orders\n  GROUP BY customer_id\n)\nSELECT c.name, h.total_spent\nFROM HighValueOrders h\nJOIN customers c ON h.customer_id = c.id\nORDER BY h.total_spent DESC;`,
    },
    {
      label: 'INSERT INTO Record',
      sql: `-- INSERT INTO Statement\nINSERT INTO customers (name, email, country)\nVALUES ('Alice Walker', 'alice@example.com', 'United States');`,
    },
  ];

  const handleSelectTemplate = (templateSql: string) => {
    if (onInsertTemplate) {
      onInsertTemplate(templateSql);
    }
    setTemplateMenuOpen(false);
  };

  return (
    <div
      className="win95-toolbar"
      style={{
        display: 'flex',
        flexWrap: isMac ? 'nowrap' : 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: isMac ? '6px 12px' : '3px 6px',
        minHeight: isMac ? '42px' : '32px',
        background: 'var(--w95-gray, #c0c0c0)',
        color: 'var(--w95-text-color, #000000)',
        borderBottom: '1px solid var(--w95-dark-gray, #808080)',
        gap: '8px',
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        position: 'relative',
        zIndex: 50,
        overflow: 'visible',
      }}
    >
      {/* Primary Execution & Core Controls — Single Calm Row */}
      <div style={{ display: 'flex', flexWrap: isMac ? 'nowrap' : 'wrap', alignItems: 'center', gap: '6px', minWidth: 0 }}>
        {/* Primary Run / Run Selection / Stop Button */}
        {isLoading ? (
          <button
            id="btn-stop-query"
            className="win95-button"
            style={{
              fontWeight: 600,
              color: '#ffffff',
              background: '#b91c1c',
              padding: isMac ? '4px 12px' : '2px 10px',
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
            onClick={onCancelQuery}
            title="Stop Query Execution (Esc)"
          >
            <span>■</span>
            <span>Stop</span>
            <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: '10.5px', opacity: 0.9 }}>
              {elapsedSec}s
            </span>
          </button>
        ) : (
          <button
            id="btn-run"
            className="win95-button"
            style={{
              fontWeight: 600,
              color: hasSelection
                ? (isDark ? '#e9d5ff' : '#6b21a8')
                : (isDark ? '#ffffff' : '#006600'),
              padding: isMac ? '4px 14px' : '2px 10px',
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
            onClick={hasSelection && onRunSelection ? onRunSelection : onRun}
            title={hasSelection ? 'Execute Selected SQL (⌘↵)' : 'Execute All Queries (F5)'}
          >
            <RunTriangleIcon size={12} color="currentColor" />
            <span>
              {hasSelection
                ? `Run Selection${selectedLineCount > 0 ? ` (${selectedLineCount})` : ''}`
                : 'Run'}
            </span>
          </button>
        )}

        {/* Format SQL Button */}
        <button
          id="btn-format"
          className="win95-button"
          onClick={onFormatSql}
          disabled={isLoading}
          title="Format & Beautify SQL Query (Ctrl+Shift+F)"
          style={{ padding: '2px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}
        >
          <WandFormatIcon size={12} color="currentColor" />
          <span>Format</span>
        </button>

        {/* AI Copilot Button */}
        {onOpenCopilot && (
          <button
            id="btn-copilot"
            className="win95-button"
            onClick={onOpenCopilot}
            title="Ask Gemini SQL Copilot (Natural Language to SQL) — Ctrl+I"
            style={{
              padding: isMac ? '4px 10px' : '2px 8px',
              fontSize: '12px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              color: isDark ? '#7dd3fc' : '#000080',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <CopilotIcon size={13} />
            <span>Copilot</span>
          </button>
        )}

        {/* Explain Plan / Logical Steps Button */}
        {onOpenExplainPlan && (
          <button
            id="btn-explain"
            className="win95-button"
            onClick={onOpenExplainPlan}
            disabled={isLoading}
            title="Step-by-Step Logical SQL Visualizer & Execution Plan (Ctrl+E)"
            style={{ padding: '2px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}
          >
            <SearchLensIcon size={12} color="currentColor" />
            <span>Explain</span>
          </button>
        )}

        <div className="win95-divider-v" style={{ margin: '0 2px' }} />

        {/* Dialect Selector — Clean text only */}
        <select
          id="dialect-select"
          aria-label="SQL Dialect"
          className="win95-sunken toolbar-dialect-select"
          value={dialect}
          onChange={(e) => onDialectChange(e.target.value as Dialect)}
          style={{
            fontSize: '11.5px',
            padding: '0 8px',
            height: isMac ? '28px' : '22px',
            background: 'var(--w95-sunken-bg, #ffffff)',
            color: 'var(--w95-sunken-text, #000000)',
            cursor: 'pointer',
          }}
        >
          <option value="MySQL">MySQL</option>
          <option value="PostgreSQL">PostgreSQL</option>
          <option value="SQLite">SQLite</option>
          <option value="SSMS">SSMS (T-SQL)</option>
        </select>

        {/* Synthetic Row Generator Control */}
        {onRowsPerTableChange && (
          <select
            id="tb-rows-select"
            aria-label="Synthetic Rows Per Table"
            className="win95-sunken toolbar-dialect-select toolbar-rows-select"
            value={rowsPerTable}
            onChange={(e) => onRowsPerTableChange(Number(e.target.value))}
            title="Synthetic row count per generated table"
            style={{
              fontSize: '11.5px',
              padding: '0 8px',
              height: isMac ? '28px' : '22px',
              lineHeight: 'normal',
              boxSizing: 'border-box',
              background: 'var(--w95-sunken-bg, #ffffff)',
              color: 'var(--w95-sunken-text, #000000)',
              cursor: 'pointer',
            }}
          >
            <option value={5}>5 rows</option>
            <option value={10}>10 rows</option>
            <option value={20}>20 rows</option>
            <option value={50}>50 rows</option>
            <option value={100}>100 rows</option>
            <option value={250}>250 rows</option>
            <option value={500}>500 rows</option>
          </select>
        )}
      </div>

      {/* Right Calm Cluster: Command Palette + Templates + More */}
      <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
        {onOpenCommandPalette && (
          <button
            id="btn-command-palette"
            className="win95-button"
            onClick={onOpenCommandPalette}
            title="Open Command Palette (Ctrl/Cmd + K)"
            style={{ padding: '2px 9px', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' }}
          >
            ⌘K
          </button>
        )}

        {/* Templates Dropdown */}
        <div ref={templateMenuRef} style={{ position: 'relative' }}>
          <button
            id="btn-templates"
            className="win95-button"
            onClick={(e) => {
              e.stopPropagation();
              setMoreMenuOpen(false);
              setTemplateMenuOpen((prev) => !prev);
            }}
            title="Insert Prebuilt SQL Query Templates"
            style={{ padding: '2px 10px', fontSize: '11.5px', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}
          >
            <CopySheetsIcon size={12} />
            <span>Templates</span>
          </button>

          {templateMenuOpen && (
            <div
              className={`win95-dropdown-menu ${isMac ? 'mac-dropdown-menu' : ''} toolbar-dropdown-right`}
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                left: 'auto',
                marginTop: '4px',
                width: '260px',
                zIndex: 9999999,
              }}
            >
              {templates.map((tpl, i) => (
                <div
                  key={i}
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => handleSelectTemplate(tpl.sql)}
                  style={{
                    padding: isMac ? '6px 10px' : '4px 8px',
                    fontSize: '11.5px',
                    cursor: 'pointer',
                  }}
                >
                  {tpl.label}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Consolidated "More ⋯" Dropdown (Translate, ERD, Snapshots, Case Files, History, Share, Settings) */}
        <div ref={moreMenuRef} style={{ position: 'relative' }}>
          <button
            id="btn-more-tools"
            className="win95-button"
            onClick={(e) => {
              e.stopPropagation();
              setTemplateMenuOpen(false);
              setMoreMenuOpen((prev) => !prev);
            }}
            title="Additional IDE Tools & Preferences"
            style={{ padding: '2px 10px', fontSize: '11.5px', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}
          >
            <MoreDotsIcon size={12} />
            <span>More</span>
          </button>

          {moreMenuOpen && (
            <div
              className={`win95-dropdown-menu ${isMac ? 'mac-dropdown-menu' : ''} toolbar-dropdown-right`}
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                left: 'auto',
                marginTop: '4px',
                width: '230px',
                zIndex: 9999999,
              }}
            >
              {onOpenERD && (
                <div
                  id="btn-erd"
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onOpenERD(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <GlobeNetIcon size={13} />
                  <span>Relation Visualizer (ERD)</span>
                </div>
              )}

              {onTranslateDialect && (
                <div
                  id="btn-translate-dialect"
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onTranslateDialect(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <WandFormatIcon size={13} />
                  <span>Translate Dialect</span>
                </div>
              )}

              {onToggleHistory && (
                <div
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onToggleHistory(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <HistoryClockIcon size={13} />
                  <span>Execution History ({historyCount})</span>
                </div>
              )}

              {onOpenSnapshots && (
                <div
                  id="btn-snapshots"
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onOpenSnapshots(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <SaveDiskIcon size={13} />
                  <span>Snapshots &amp; Checkpoints</span>
                </div>
              )}

              {onOpenDetective && (
                <div
                  id="btn-detective"
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onOpenDetective(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <DetectiveBadgeIcon size={13} />
                  <span>SQL Noir: Case Files</span>
                </div>
              )}

              {onOpenShare && (
                <div
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onOpenShare(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <LinkShareIcon size={13} />
                  <span>Share Query URL</span>
                </div>
              )}

              <div className={isMac ? 'mac-dropdown-divider' : 'win95-dropdown-divider'} />

              {onStartTour && (
                <div
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onStartTour(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <SparkIdeaIcon size={13} />
                  <span>Guided Tour</span>
                </div>
              )}

              {onOpenSettings && (
                <div
                  className={isMac ? 'mac-dropdown-item' : 'win95-dropdown-item'}
                  onClick={() => { onOpenSettings(); setMoreMenuOpen(false); }}
                  style={{ padding: isMac ? '6px 10px' : '4px 8px', fontSize: '11.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
                >
                  <SlidersGearIcon size={13} />
                  <span>Settings &amp; Themes</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
