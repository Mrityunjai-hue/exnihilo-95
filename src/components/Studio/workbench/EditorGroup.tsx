/**
 * EditorGroup.tsx — Flush 36px VS Code tab strip, breadcrumb, optional CodeLens & QueryEditor
 *
 * Supports:
 * - Flush VS Code tabs with SQL file icon, 2px top active accent bar, dirty dot, pin icon
 * - Middle-click close, drag-to-reorder, double-click rename, custom right-click menu
 * - Split Editor Right / Close Split controls
 */

'use client';

import React, { useState } from 'react';
import type { Dialect } from '../../../engine/parser';
import type { ExecutionSuccess } from '../../../engine/executor';
import { QueryEditor, type StudioSyntaxColors } from '../../IDE/QueryEditor';
import { StudioContextMenu, type StudioContextMenuItem } from '../ui';

export interface StudioTabView {
  id: string;
  title: string;
  sql: string;
  lastRunSql?: string;
  pinned?: boolean;
  result: ExecutionSuccess | null;
  error: string | null;
  execMs: number | null;
}

export interface EditorGroupProps {
  groupId: 'left' | 'right';
  isActiveGroup: boolean;
  isSplit: boolean;
  tabs: StudioTabView[];
  activeTabId: string;
  dialect: Dialect;
  schemaTables: Record<string, string[]>;
  tableNames: string[];
  studioTheme: 'dark' | 'light';
  syntaxColors: StudioSyntaxColors;
  fontSize: number;
  wrapLines: boolean;
  focusDimmer: boolean;
  codeLens: boolean;
  isRunning: boolean;
  jumpTarget: { line: number; col: number; nonce: number } | null;
  errorLocation?: { line: number; col?: number; message: string } | null;
  onFocusGroup: () => void;
  onSelectTab: (tabId: string) => void;
  onNewTab: () => void;
  onCloseTab: (tabId: string) => void;
  onCloseOthers: (tabId: string) => void;
  onCloseRight: (tabId: string) => void;
  onRenameTab: (tabId: string, newTitle: string) => void;
  onTogglePinTab: (tabId: string) => void;
  onDuplicateTab: (tabId: string) => void;
  onReorderTabs: (fromId: string, toId: string) => void;
  onSplitRight?: () => void;
  onCloseGroup?: () => void;
  onChangeSql: (sql: string) => void;
  onRun: (sqlOverride?: string) => void;
  onFormat: () => void;
  onCursorChange: (line: number, col: number) => void;
}

export const EditorGroup: React.FC<EditorGroupProps> = ({
  groupId,
  isActiveGroup,
  isSplit,
  tabs,
  activeTabId,
  dialect,
  schemaTables,
  tableNames,
  studioTheme,
  syntaxColors,
  fontSize,
  wrapLines,
  focusDimmer,
  codeLens,
  isRunning,
  jumpTarget,
  errorLocation,
  onFocusGroup,
  onSelectTab,
  onNewTab,
  onCloseTab,
  onCloseOthers,
  onCloseRight,
  onRenameTab,
  onTogglePinTab,
  onDuplicateTab,
  onReorderTabs,
  onSplitRight,
  onCloseGroup,
  onChangeSql,
  onRun,
  onFormat,
  onCursorChange,
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const sortedTabs = [...tabs].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const buildMenuItems = (tabId: string): StudioContextMenuItem[] => {
    const tab = tabs.find((t) => t.id === tabId);
    const idx = sortedTabs.findIndex((t) => t.id === tabId);
    return [
      { id: 'pin', label: tab?.pinned ? 'Unpin Tab' : 'Pin Tab', onSelect: () => onTogglePinTab(tabId) },
      { id: 'dup', label: 'Duplicate Tab', onSelect: () => onDuplicateTab(tabId) },
      {
        id: 'rename',
        label: 'Rename',
        onSelect: () => {
          setRenamingId(tabId);
          setDraftTitle(tab?.title || '');
        },
      },
      ...(onSplitRight && !isSplit
        ? [{ id: 'split', label: 'Split Editor Right', shortcut: 'Ctrl+\\', dividerBefore: true, onSelect: onSplitRight }]
        : []),
      {
        id: 'close',
        label: 'Close',
        shortcut: 'Mid-click',
        dividerBefore: true,
        disabled: tabs.length <= 1 && !isSplit,
        onSelect: () => onCloseTab(tabId),
      },
      {
        id: 'close-others',
        label: 'Close Others',
        disabled: tabs.length <= 1,
        onSelect: () => onCloseOthers(tabId),
      },
      {
        id: 'close-right',
        label: 'Close to the Right',
        disabled: idx >= sortedTabs.length - 1,
        onSelect: () => onCloseRight(tabId),
      },
    ];
  };

  return (
    <div
      className={`ex-editor-group ${isSplit && isActiveGroup ? 'is-focused' : ''}`.trim()}
      data-group={groupId}
      onMouseDown={onFocusGroup}
    >
      {/* Flush 36px VS Code Tab Strip */}
      <div className="ex-file-tabs" role="tablist" aria-label={`Query tabs (${groupId})`}>
        <div className="ex-file-tabs-scroll">
          {sortedTabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            const isDirty = tab.lastRunSql !== undefined && tab.lastRunSql !== tab.sql;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                draggable={renamingId !== tab.id}
                onDragStart={() => setDragId(tab.id)}
                onDragOver={(e) => {
                  if (dragId && dragId !== tab.id) e.preventDefault();
                }}
                onDrop={() => {
                  if (dragId && dragId !== tab.id) onReorderTabs(dragId, tab.id);
                  setDragId(null);
                }}
                onDragEnd={() => setDragId(null)}
                onAuxClick={(e) => {
                  if (e.button === 1 && (tabs.length > 1 || isSplit)) {
                    e.preventDefault();
                    onCloseTab(tab.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setCtxMenu({ x: e.clientX, y: e.clientY, tabId: tab.id });
                }}
                className={`ex-file-tab ${tab.pinned ? 'is-pinned' : ''} ${isDirty ? 'is-dirty' : ''}`.trim()}
                data-active={isActive ? 'true' : 'false'}
                onClick={() => onSelectTab(tab.id)}
                onDoubleClick={() => {
                  setRenamingId(tab.id);
                  setDraftTitle(tab.title);
                }}
                title={`${tab.title} — Double-click to rename · Right-click for actions`}
              >
                <svg className="ex-tab-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <ellipse cx="12" cy="5" rx="8" ry="2.8" />
                  <path d="M4 5v14a8 2.8 0 0 0 16 0V5" />
                  <path d="M4 12a8 2.8 0 0 0 16 0" />
                </svg>

                {renamingId === tab.id ? (
                  <input
                    autoFocus
                    className="ex-tab-rename-input"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={() => {
                      const clean = draftTitle.trim();
                      if (clean) onRenameTab(tab.id, clean);
                      setRenamingId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const clean = draftTitle.trim();
                        if (clean) onRenameTab(tab.id, clean);
                        setRenamingId(null);
                      } else if (e.key === 'Escape') {
                        setRenamingId(null);
                      }
                    }}
                  />
                ) : (
                  <span className="ex-tab-title">{tab.title}</span>
                )}

                {tab.pinned && (
                  <span className="ex-tab-pin-mark" aria-label="Pinned">•</span>
                )}

                {!tab.pinned && isDirty && (
                  <span className="ex-tab-dirty-dot" aria-label="Unsaved changes" />
                )}

                {(tabs.length > 1 || isSplit) && !tab.pinned && (
                  <button
                    type="button"
                    className="ex-tab-close"
                    aria-label={`Close ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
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
            className="ex-file-tab-add"
            onClick={onNewTab}
            aria-label="New query tab"
            title="New query tab"
          >
            +
          </button>
        </div>

        <div className="ex-file-tabs-actions">
          <button
            type="button"
            className="ex-tab-action-btn"
            onClick={onFormat}
            title="Format SQL (Shift+Alt+F)"
            aria-label="Format SQL"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <line x1="21" y1="6" x2="3" y2="6" />
              <line x1="15" y1="12" x2="3" y2="12" />
              <line x1="17" y1="18" x2="3" y2="18" />
            </svg>
          </button>
          {!isSplit && onSplitRight && (
            <button
              type="button"
              className="ex-tab-action-btn"
              onClick={onSplitRight}
              title="Split Editor Right (Ctrl+\)"
              aria-label="Split Editor Right"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <line x1="12" y1="4" x2="12" y2="20" />
              </svg>
            </button>
          )}
          {isSplit && onCloseGroup && (
            <button
              type="button"
              className="ex-tab-action-btn"
              onClick={onCloseGroup}
              title="Close split pane"
              aria-label="Close split pane"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Slim VS Code Breadcrumb */}
      <div className="ex-editor-breadcrumb">
        <span>default</span>
        <span className="ex-crumb-sep">›</span>
        <strong>{activeTab.title}</strong>
        {tableNames.length > 0 && (
          <>
            <span className="ex-crumb-sep">›</span>
            <span className="ex-crumb-tables">{tableNames.slice(0, 3).join(', ')}</span>
          </>
        )}
      </div>

      {/* Optional VS Code CodeLens Inline Run & Timing Strip */}
      {codeLens && (
        <div className="ex-codelens-bar">
          <button
            type="button"
            className="ex-codelens-btn"
            onClick={() => onRun()}
            disabled={isRunning}
          >
            {isRunning ? 'Running…' : '▶ Run Query'}
          </button>
          <span className="ex-codelens-sep">|</span>
          <span>{dialect}</span>
          {activeTab.result && (
            <>
              <span className="ex-codelens-sep">·</span>
              <span>{activeTab.result.rowCount} rows</span>
            </>
          )}
          {activeTab.execMs !== null && (
            <>
              <span className="ex-codelens-sep">·</span>
              <span>{activeTab.execMs.toFixed(0)} ms</span>
            </>
          )}
        </div>
      )}

      {/* CodeMirror 6 Canvas */}
      <div className="ex-editor-canvas">
        <QueryEditor
          value={activeTab.sql}
          onChange={onChangeSql}
          onRun={onRun}
          onFormat={onFormat}
          onCursorChange={onCursorChange}
          dialect={dialect}
          schemaTables={schemaTables}
          wrapLines={wrapLines}
          studioTheme={studioTheme}
          syntaxColors={syntaxColors}
          fontSize={fontSize}
          focusDimmer={focusDimmer}
          errorLocation={errorLocation}
          jumpTarget={isActiveGroup ? jumpTarget : null}
        />
      </div>

      {ctxMenu && (
        <StudioContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={buildMenuItems(ctxMenu.tabId)}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
};
