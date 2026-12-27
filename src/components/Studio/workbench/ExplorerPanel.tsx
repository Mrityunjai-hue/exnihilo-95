/**
 * ExplorerPanel.tsx — Dynamic Hierarchical Database Tree & Workspace File System
 *
 * - DATABASE: live SQLite/SessionCatalog tree (schemas, tables, columns, indexes,
 *   triggers, views, functions, installed extensions) — zero hardcoded mock nodes.
 * - WORKSPACE: real IndexedDB-backed nested folders & files with create, F2 rename,
 *   duplicate, delete, internal drag-and-drop move, and OS file drop.
 * - 100% monochrome vector SVG icons (zero emojis).
 * - Preserves collapsible HISTORY & SNIPPETS accordions + Visual ERD shortcut.
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CatalogSnapshotDTO,
  RoutineDTO,
  TableEntryDTO,
  TriggerDTO,
  ViewDTO,
} from '../../../engine/worker/catalogAdapter';
import {
  getWorkspaceFs,
  getVfsParentDir,
  normalizeVfsPath,
  type WorkspaceFsEntry,
} from '../../../engine/vfs/workspaceFs';
import type { QueryHistoryEntry } from '../../../extensions/types';
import type { SavedSnippet } from '../../../hooks/useSnippetsStorage';
import type { ProSnippetItem } from '../../../extensions/packs/snippetsPackPro';
import { StudioAccordionSection, StudioContextMenu, StudioInput, type StudioContextMenuItem } from '../ui';
import {
  BracesIcon,
  ChevronIcon,
  ColumnDotIcon,
  ExtensionPuzzleIcon,
  FileTypeIcon,
  FolderIcon,
  IndexKeyIcon,
  NewFileIcon,
  NewFolderIcon,
  PlusIcon,
  RefreshIcon,
  SchemaIcon,
  SearchIcon,
  TableGridIcon,
  TriggerBoltIcon,
  UploadIcon,
  ViewEyeIcon,
} from './TreeIcons';
import {
  buildDatabaseTree,
  buildWorkspaceTree,
  filterExplorerTree,
  flattenVisibleNodes,
  type ExplorerNode,
  type ExtensionSummaryItem,
} from './treeModel';

const EXPANDED_STORAGE_KEY = 'exnihilo_explorer_expanded_v1';
const SHOW_EMPTY_STORAGE_KEY = 'exnihilo_explorer_show_empty_v1';

function loadExpandedSet(): Set<string> {
  if (typeof window === 'undefined') return new Set(['db:default', 'db:default/tables']);
  try {
    const raw = localStorage.getItem(EXPANDED_STORAGE_KEY);
    if (!raw) return new Set(['db:default', 'db:default/tables']);
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return new Set(arr.filter((x): x is string => typeof x === 'string'));
  } catch {}
  return new Set(['db:default', 'db:default/tables']);
}

function saveExpandedSet(next: Set<string>): void {
  try {
    localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(Array.from(next).slice(0, 200)));
  } catch {}
}

function relTime(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function renderNodeIcon(node: ExplorerNode, open: boolean): React.ReactNode {
  switch (node.kind) {
    case 'schema': return <SchemaIcon size={13} />;
    case 'table_group':
    case 'view_group':
    case 'column_group':
    case 'index_group':
    case 'trigger_group':
    case 'fs_folder':
      return <FolderIcon size={13} open={open} />;
    case 'table': return <TableGridIcon size={13} />;
    case 'view': return <ViewEyeIcon size={13} />;
    case 'routine_group':
    case 'routine': return <BracesIcon size={13} />;
    case 'index': return <IndexKeyIcon size={12} />;
    case 'trigger': return <TriggerBoltIcon size={12} />;
    case 'extension_group':
    case 'extension': return <ExtensionPuzzleIcon size={13} />;
    case 'column': return <ColumnDotIcon size={11} />;
    case 'fs_file': return <FileTypeIcon size={13} ext={node.ext} />;
  }
}

export interface ExplorerPanelProps {
  width: number;
  catalogSnapshot?: CatalogSnapshotDTO;
  tables: TableEntryDTO[];
  installedExtensions?: ExtensionSummaryItem[];
  expandedTable: string | null;
  onToggleTable: (name: string | null) => void;
  onRefreshCatalog?: () => Promise<void> | void;
  onQueryTable: (tableName: string) => void;
  onQuerySql?: (sql: string, title: string, autoRun?: boolean) => void;
  onCreateSchema?: (dbName: string) => Promise<void> | void;
  onDropSchema?: (dbName: string) => Promise<void> | void;
  onDropTable?: (table: TableEntryDTO) => void;
  onDropView?: (view: ViewDTO) => void;
  onTriggerImport?: () => void;
  onOpenWorkspaceFile?: (entry: WorkspaceFsEntry, content: string) => void;
  onOpenExtensions?: () => void;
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
  catalogSnapshot,
  tables,
  installedExtensions = [],
  expandedTable,
  onToggleTable,
  onRefreshCatalog,
  onQueryTable,
  onQuerySql,
  onCreateSchema,
  onDropSchema,
  onDropTable,
  onDropView,
  onTriggerImport,
  onOpenWorkspaceFile,
  onOpenExtensions,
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
  const fs = useMemo(() => getWorkspaceFs(), []);
  const [filter, setFilter] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => loadExpandedSet());
  const [showEmptyGroups, setShowEmptyGroups] = useState<boolean>(() => {
    try { return typeof window !== 'undefined' && localStorage.getItem(SHOW_EMPTY_STORAGE_KEY) === '1'; } catch { return false; }
  });
  const [fsEntries, setFsEntries] = useState<WorkspaceFsEntry[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [osDropActive, setOsDropActive] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: StudioContextMenuItem[] } | null>(null);
  const createWrapRef = useRef<HTMLDivElement>(null);

  const loadFs = useCallback(async () => {
    try {
      setFsEntries(await fs.list());
    } catch { /* ignore storage errors */ }
  }, [fs]);

  useEffect(() => {
    void loadFs();
  }, [loadFs]);

  // Keep newly expandedTable synced into multi-expand Set
  useEffect(() => {
    if (!expandedTable) return;
    const match = tables.find((t) => t.tableName === expandedTable);
    const db = match?.dbName || 'default';
    const nodeId = `db:${db}/table:${expandedTable}`;
    setExpandedIds((prev) => {
      if (prev.has(nodeId) && prev.has(`db:${db}`) && prev.has(`db:${db}/tables`)) return prev;
      const next = new Set(prev);
      next.add(`db:${db}`);
      next.add(`db:${db}/tables`);
      next.add(nodeId);
      saveExpandedSet(next);
      return next;
    });
  }, [expandedTable, tables]);

  useEffect(() => {
    if (!createOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!createWrapRef.current?.contains(e.target as Node)) setCreateOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [createOpen]);

  const effectiveSnapshot = useMemo<CatalogSnapshotDTO>(
    () =>
      catalogSnapshot ?? {
        databases: ['default'],
        tables,
        views: [],
        routines: [],
        triggers: [],
        version: 0,
      },
    [catalogSnapshot, tables]
  );

  const rawDbTree = useMemo(
    () => buildDatabaseTree(effectiveSnapshot, installedExtensions, { showEmptyGroups }),
    [effectiveSnapshot, installedExtensions, showEmptyGroups]
  );
  const rawWsTree = useMemo(() => buildWorkspaceTree(fsEntries), [fsEntries]);

  const { nodes: dbNodes, autoExpandIds: dbAuto } = useMemo(
    () => filterExplorerTree(rawDbTree, filter),
    [rawDbTree, filter]
  );
  const { nodes: wsNodes, autoExpandIds: wsAuto } = useMemo(
    () => filterExplorerTree(rawWsTree, filter),
    [rawWsTree, filter]
  );

  const displayExpanded = useMemo(() => {
    if (!filter.trim()) return expandedIds;
    const merged = new Set(expandedIds);
    dbAuto.forEach((id) => merged.add(id));
    wsAuto.forEach((id) => merged.add(id));
    return merged;
  }, [filter, expandedIds, dbAuto, wsAuto]);

  const visibleDbRows = useMemo(() => flattenVisibleNodes(dbNodes, displayExpanded), [dbNodes, displayExpanded]);
  const visibleWsRows = useMemo(() => flattenVisibleNodes(wsNodes, displayExpanded), [wsNodes, displayExpanded]);

  const toggleExpand = useCallback((node: ExplorerNode) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      saveExpandedSet(next);
      return next;
    });
    if (node.kind === 'table') {
      const tbl = node.payload as TableEntryDTO;
      onToggleTable(expandedTable === tbl.tableName ? null : tbl.tableName);
    }
  }, [expandedTable, onToggleTable]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await onRefreshCatalog?.();
      await loadFs();
      onNotice?.('Workspace refreshed');
    } finally {
      window.setTimeout(() => setRefreshing(false), 320);
    }
  };

  const handleCreateFile = async (dir = '/') => {
    const raw = window.prompt('New file name (e.g. report.sql, script.py, notes.md):', 'query.sql');
    if (!raw || !raw.trim()) return;
    try {
      const target = normalizeVfsPath(`${dir}/${raw.trim()}`);
      const starter = target.endsWith('.sql') ? '-- New SQL file\nSELECT 1;\n' : target.endsWith('.py') ? '# New Python script\n' : '';
      const created = await fs.write(target, starter);
      await loadFs();
      if (dir !== '/') {
        setExpandedIds((prev) => {
          const next = new Set(prev);
          next.add(`fs:${dir}`);
          saveExpandedSet(next);
          return next;
        });
      }
      onOpenWorkspaceFile?.(created, starter);
      onNotice?.(`Created ${created.name}`);
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'Could not create file');
    }
  };

  const handleCreateFolder = async (dir = '/') => {
    const raw = window.prompt('New folder name:', 'queries');
    if (!raw || !raw.trim()) return;
    try {
      const created = await fs.mkdir(normalizeVfsPath(`${dir}/${raw.trim()}`));
      await loadFs();
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (dir !== '/') next.add(`fs:${dir}`);
        next.add(`fs:${created.path}`);
        saveExpandedSet(next);
        return next;
      });
      onNotice?.(`Created folder ${created.name}`);
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'Could not create folder');
    }
  };

  const commitRename = async (node: ExplorerNode) => {
    const nextName = renameDraft.trim();
    setRenamingId(null);
    if (!nextName || nextName === node.label) return;
    if (node.kind === 'fs_file' || node.kind === 'fs_folder') {
      const entry = node.payload as WorkspaceFsEntry;
      const parent = getVfsParentDir(entry.path);
      try {
        const dest = normalizeVfsPath(`${parent}/${nextName}`);
        await fs.rename(entry.path, dest);
        await loadFs();
        onNotice?.(`Renamed to ${nextName}`);
      } catch (err) {
        onNotice?.(err instanceof Error ? err.message : 'Rename failed');
      }
    }
  };

  const handleOpenNode = async (node: ExplorerNode) => {
    if (node.kind === 'table') {
      onQueryTable((node.payload as TableEntryDTO).tableName);
    } else if (node.kind === 'view') {
      const v = node.payload as ViewDTO;
      onQuerySql?.(`SELECT * FROM "${v.viewName}" LIMIT 50;`, `${v.viewName}.sql`, true);
    } else if (node.kind === 'routine') {
      const r = node.payload as RoutineDTO;
      onQuerySql?.(r.body || `-- ${r.type} ${r.routineName}`, `${r.routineName}.sql`, false);
    } else if (node.kind === 'trigger') {
      const tr = (node.payload as { trigger: TriggerDTO }).trigger;
      onQuerySql?.(tr.body || `-- TRIGGER ${tr.triggerName}`, `${tr.triggerName}.sql`, false);
    } else if (node.kind === 'extension') {
      onOpenExtensions?.();
    } else if (node.kind === 'fs_file') {
      const entry = node.payload as WorkspaceFsEntry;
      try {
        const text = await fs.readText(entry.path);
        onOpenWorkspaceFile?.(entry, text);
      } catch (err) {
        onNotice?.(err instanceof Error ? err.message : 'Unable to open file');
      }
    }
  };

  const buildContextMenu = (node: ExplorerNode): StudioContextMenuItem[] => {
    if (node.kind === 'schema') {
      const dbName = String((node.payload as { dbName: string }).dbName);
      return [
        ...(onCreateSchema ? [{ id: 'new-schema', label: 'New Schema…', onSelect: () => {
          const name = window.prompt('New schema / database name:', 'analytics');
          if (name && name.trim()) void onCreateSchema(name.trim());
        }}] : []),
        { id: 'copy-db', label: 'Copy Schema Name', onSelect: () => { navigator.clipboard?.writeText(dbName); onNotice?.(`Copied "${dbName}"`); } },
        ...(dbName !== 'default' && onDropSchema
          ? [{ id: 'drop-db', label: 'Drop Schema…', danger: true, dividerBefore: true, onSelect: () => {
              if (window.confirm(`Drop schema "${dbName}" and all its objects?`)) void onDropSchema(dbName);
            }}]
          : []),
      ];
    }
    if (node.kind === 'table') {
      const tbl = node.payload as TableEntryDTO;
      return [
        { id: 'query', label: 'Query Table (LIMIT 50)', onSelect: () => onQueryTable(tbl.tableName) },
        ...(tbl.ddl ? [{ id: 'ddl', label: 'Open CREATE TABLE DDL', onSelect: () => onQuerySql?.(tbl.ddl!, `${tbl.tableName}_ddl.sql`, false) }] : []),
        ...(erdEnabled ? [{ id: 'erd', label: 'Open Visual ERD', onSelect: onOpenErd }] : []),
        { id: 'copy-name', label: 'Copy Table Name', onSelect: () => { navigator.clipboard?.writeText(tbl.tableName); onNotice?.(`Copied "${tbl.tableName}"`); } },
        { id: 'copy-drop', label: 'Copy DROP TABLE SQL', onSelect: () => { navigator.clipboard?.writeText(`DROP TABLE IF EXISTS "${tbl.tableName}";`); onNotice?.(`Copied DROP TABLE SQL`); } },
        ...(onDropTable ? [{ id: 'drop', label: 'Delete Table…', danger: true, dividerBefore: true, onSelect: () => onDropTable(tbl) }] : []),
      ];
    }
    if (node.kind === 'view') {
      const v = node.payload as ViewDTO;
      return [
        { id: 'query-view', label: 'Query View (LIMIT 50)', onSelect: () => onQuerySql?.(`SELECT * FROM "${v.viewName}" LIMIT 50;`, `${v.viewName}.sql`, true) },
        { id: 'def-view', label: 'Open View Definition', onSelect: () => onQuerySql?.(`CREATE VIEW "${v.viewName}" AS\n${v.querySql};`, `${v.viewName}.sql`, false) },
        { id: 'copy-view', label: 'Copy View Name', onSelect: () => { navigator.clipboard?.writeText(v.viewName); onNotice?.(`Copied "${v.viewName}"`); } },
        ...(onDropView ? [{ id: 'drop-view', label: 'Drop View…', danger: true, dividerBefore: true, onSelect: () => onDropView(v) }] : []),
      ];
    }
    if (node.kind === 'extension') {
      return [
        { id: 'open-ext', label: 'Open in Marketplace', onSelect: () => onOpenExtensions?.() },
      ];
    }
    if (node.kind === 'fs_folder') {
      const entry = node.payload as WorkspaceFsEntry;
      return [
        { id: 'new-file', label: 'New File…', onSelect: () => void handleCreateFile(entry.path) },
        { id: 'new-folder', label: 'New Folder…', onSelect: () => void handleCreateFolder(entry.path) },
        { id: 'rename', label: 'Rename (F2)', dividerBefore: true, onSelect: () => { setRenamingId(node.id); setRenameDraft(node.label); } },
        { id: 'copy-path', label: 'Copy Path', onSelect: () => { navigator.clipboard?.writeText(entry.path); onNotice?.(`Copied "${entry.path}"`); } },
        { id: 'delete', label: 'Delete Folder…', danger: true, dividerBefore: true, onSelect: async () => {
          if (!window.confirm(`Delete folder "${entry.name}" and its contents?`)) return;
          await fs.remove(entry.path);
          await loadFs();
          onNotice?.(`Deleted ${entry.name}`);
        }},
      ];
    }
    if (node.kind === 'fs_file') {
      const entry = node.payload as WorkspaceFsEntry;
      return [
        { id: 'open', label: 'Open', onSelect: () => void handleOpenNode(node) },
        { id: 'rename', label: 'Rename (F2)', onSelect: () => { setRenamingId(node.id); setRenameDraft(node.label); } },
        { id: 'dup', label: 'Duplicate', onSelect: async () => {
          await fs.duplicate(entry.path);
          await loadFs();
          onNotice?.(`Duplicated ${entry.name}`);
        }},
        { id: 'dl', label: 'Download', onSelect: async () => {
          const bytes = await fs.readBytes(entry.path);
          const blob = new Blob([new Uint8Array(bytes)]);
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = entry.name;
          a.click();
          URL.revokeObjectURL(url);
        }},
        { id: 'copy-path', label: 'Copy Path', onSelect: () => { navigator.clipboard?.writeText(entry.path); onNotice?.(`Copied "${entry.path}"`); } },
        { id: 'delete', label: 'Delete File', danger: true, dividerBefore: true, onSelect: async () => {
          await fs.remove(entry.path);
          await loadFs();
          onNotice?.(`Deleted ${entry.name}`);
        }},
      ];
    }
    return [
      { id: 'copy', label: 'Copy Name', onSelect: () => { navigator.clipboard?.writeText(node.label); onNotice?.(`Copied "${node.label}"`); } },
    ];
  };

  const handleTreeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, rows: ReturnType<typeof flattenVisibleNodes>) => {
    if (rows.length === 0 || renamingId) return;
    const idx = rows.findIndex((r) => r.node.id === focusedId);
    const cur = idx >= 0 ? rows[idx] : rows[0];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedId(rows[Math.min(rows.length - 1, idx + 1)].node.id);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedId(rows[Math.max(0, idx <= 0 ? 0 : idx - 1)].node.id);
    } else if (e.key === 'ArrowRight' && cur.node.children) {
      e.preventDefault();
      if (!displayExpanded.has(cur.node.id)) toggleExpand(cur.node);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (cur.node.children && displayExpanded.has(cur.node.id)) toggleExpand(cur.node);
      else if (cur.parentId) setFocusedId(cur.parentId);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void handleOpenNode(cur.node);
    } else if (e.key === 'F2' && (cur.node.kind === 'fs_file' || cur.node.kind === 'fs_folder')) {
      e.preventDefault();
      setRenamingId(cur.node.id);
      setRenameDraft(cur.node.label);
    } else if (e.key === 'Delete' && cur.node.kind === 'table' && onDropTable) {
      e.preventDefault();
      onDropTable(cur.node.payload as TableEntryDTO);
    }
  };

  const handleDropMove = async (e: React.DragEvent, targetFolderPath: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);
    setOsDropActive(false);

    // Internal VFS drag-move
    const srcPath = e.dataTransfer.getData('application/x-exnihilo-vfs-path');
    if (srcPath) {
      try {
        const name = srcPath.split('/').pop() || '';
        const dest = normalizeVfsPath(`${targetFolderPath}/${name}`);
        if (dest !== srcPath) {
          await fs.rename(srcPath, dest);
          await loadFs();
          onNotice?.(`Moved ${name}`);
        }
      } catch (err) {
        onNotice?.(err instanceof Error ? err.message : 'Move failed');
      }
      return;
    }

    // External OS file drop straight into Workspace folder
    if (e.dataTransfer.files?.length > 0) {
      let added = 0;
      for (const file of Array.from(e.dataTransfer.files)) {
        try {
          const buf = new Uint8Array(await file.arrayBuffer());
          const dest = normalizeVfsPath(`${targetFolderPath}/${file.name}`);
          await fs.write(dest, buf);
          added++;
        } catch (err) {
          onNotice?.(err instanceof Error ? err.message : `Failed to add ${file.name}`);
        }
      }
      if (added > 0) {
        await loadFs();
        onNotice?.(`Added ${added} file${added === 1 ? '' : 's'} to workspace`);
      }
    }
  };

  const renderRows = (rows: ReturnType<typeof flattenVisibleNodes>) =>
    rows.map(({ node, depth }) => {
      const hasKids = Boolean(node.children && node.children.length > 0);
      const isOpen = hasKids && displayExpanded.has(node.id);
      const isFs = node.kind === 'fs_file' || node.kind === 'fs_folder';
      const fsEntry = isFs ? (node.payload as WorkspaceFsEntry) : null;
      const isRenaming = renamingId === node.id;

      return (
        <div
          key={node.id}
          role="treeitem"
          aria-expanded={hasKids ? isOpen : undefined}
          aria-selected={focusedId === node.id}
          className={`ex-dtree-row ${node.kind === 'schema' ? 'is-schema' : ''} ${focusedId === node.id ? 'is-focused' : ''} ${dragOverId === node.id ? 'is-drag-over' : ''}`}
          style={{ paddingLeft: 6 + depth * 14 }}
          title={node.title || node.label}
          draggable={isFs && !isRenaming}
          onDragStart={(e) => {
            if (fsEntry) e.dataTransfer.setData('application/x-exnihilo-vfs-path', fsEntry.path);
          }}
          onDragOver={(e) => {
            if (node.kind === 'fs_folder') {
              e.preventDefault();
              setDragOverId(node.id);
            }
          }}
          onDragLeave={() => {
            if (dragOverId === node.id) setDragOverId(null);
          }}
          onDrop={(e) => {
            if (node.kind === 'fs_folder' && fsEntry) void handleDropMove(e, fsEntry.path);
          }}
          onClick={() => {
            setFocusedId(node.id);
            if (hasKids) toggleExpand(node);
            else if (node.kind === 'fs_file' || node.kind === 'extension') void handleOpenNode(node);
          }}
          onDoubleClick={() => {
            if (node.kind === 'table' || node.kind === 'view' || node.kind === 'routine' || node.kind === 'trigger' || node.kind === 'fs_file') {
              void handleOpenNode(node);
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setFocusedId(node.id);
            setCtxMenu({ x: e.clientX, y: e.clientY, items: buildContextMenu(node) });
          }}
        >
          {Array.from({ length: depth }).map((_, i) => (
            <span key={i} className="ex-dtree-guide" style={{ left: 12 + i * 14 }} aria-hidden="true" />
          ))}
          <span className="ex-dtree-chev" aria-hidden="true">
            {hasKids ? <ChevronIcon size={11} open={isOpen} /> : null}
          </span>
          <span className="ex-dtree-icon">{renderNodeIcon(node, isOpen)}</span>
          {node.badge && (
            <span className={`ex-dtree-badge is-${node.badge.toLowerCase()}`}>{node.badge}</span>
          )}
          {isRenaming ? (
            <input
              type="text"
              className="ex-dtree-rename-input"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => void commitRename(node)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void commitRename(node);
                if (e.key === 'Escape') setRenamingId(null);
                e.stopPropagation();
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span className="ex-dtree-label">
              {node.label}
              {node.count !== undefined && <span className="ex-dtree-count">({node.count})</span>}
            </span>
          )}
          {!isRenaming && node.meta && <span className="ex-dtree-meta">{node.meta}</span>}
        </div>
      );
    });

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
      <div className="ex-exp-head">
        <span className="ex-exp-title">Database</span>
        <div className="ex-exp-actions" ref={createWrapRef}>
          <button
            type="button"
            className={`ex-exp-icon-btn ${refreshing ? 'is-spinning' : ''}`}
            onClick={() => void handleRefreshAll()}
            aria-label="Refresh database and workspace"
            title="Refresh"
          >
            <RefreshIcon size={13} />
          </button>
          <button
            type="button"
            className="ex-exp-icon-btn"
            onClick={() => setCreateOpen((o) => !o)}
            aria-label="Create schema, file, or folder"
            aria-expanded={createOpen}
            title="Create…"
          >
            <PlusIcon size={14} />
          </button>
          {createOpen && (
            <div className="ex-exp-create-pop" role="menu">
              {onCreateSchema && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    const name = window.prompt('New schema / database name:', 'analytics');
                    if (name && name.trim()) void onCreateSchema(name.trim());
                  }}
                >
                  <SchemaIcon size={13} />
                  <span>New Schema…</span>
                </button>
              )}
              <button type="button" onClick={() => { setCreateOpen(false); void handleCreateFile('/'); }}>
                <NewFileIcon size={13} />
                <span>New File…</span>
              </button>
              <button type="button" onClick={() => { setCreateOpen(false); void handleCreateFolder('/'); }}>
                <NewFolderIcon size={13} />
                <span>New Folder…</span>
              </button>
              {onTriggerImport && (
                <button type="button" onClick={() => { setCreateOpen(false); onTriggerImport(); }}>
                  <UploadIcon size={13} />
                  <span>Import CSV / SQLite</span>
                </button>
              )}
              <hr />
              <button
                type="button"
                onClick={() => {
                  const next = !showEmptyGroups;
                  setShowEmptyGroups(next);
                  try { localStorage.setItem(SHOW_EMPTY_STORAGE_KEY, next ? '1' : '0'); } catch {}
                  setCreateOpen(false);
                }}
              >
                <FolderIcon size={13} />
                <span>{showEmptyGroups ? 'Hide empty groups' : 'Show empty groups'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="ex-sidebar-search">
        <div className="ex-exp-search">
          <span className="ex-exp-search-icon"><SearchIcon size={12} /></span>
          <StudioInput
            placeholder="Filter tables, views, files…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter explorer"
          />
        </div>
      </div>

      <div className="ex-explorer-scroll">
        <div
          className="ex-dtree"
          role="tree"
          aria-label="Database objects"
          tabIndex={0}
          onKeyDown={(e) => handleTreeKeyDown(e, visibleDbRows)}
        >
          {visibleDbRows.length === 0 ? (
            <div className="ex-sidebar-empty">
              {filter.trim() ? 'No matching database objects.' : 'Run any query and ExNihilo materializes tables here automatically.'}
            </div>
          ) : (
            renderRows(visibleDbRows)
          )}
        </div>

        <div className="ex-exp-section-sep">
          <div className="ex-exp-head">
            <span className="ex-exp-title">Workspace</span>
            <div className="ex-exp-actions">
              <button
                type="button"
                className="ex-exp-icon-btn"
                onClick={() => void handleCreateFile('/')}
                aria-label="New file"
                title="New File"
              >
                <NewFileIcon size={13} />
              </button>
              <button
                type="button"
                className="ex-exp-icon-btn"
                onClick={() => void handleCreateFolder('/')}
                aria-label="New folder"
                title="New Folder"
              >
                <NewFolderIcon size={13} />
              </button>
            </div>
          </div>
          <div
            className={`ex-dtree ${osDropActive ? 'is-drop-target' : ''}`}
            role="tree"
            aria-label="Workspace files"
            tabIndex={0}
            onKeyDown={(e) => handleTreeKeyDown(e, visibleWsRows)}
            onDragOver={(e) => { e.preventDefault(); setOsDropActive(true); }}
            onDragLeave={() => setOsDropActive(false)}
            onDrop={(e) => void handleDropMove(e, '/')}
          >
            {visibleWsRows.length === 0 ? (
              <div className="ex-sidebar-empty">
                {filter.trim() ? 'No matching files.' : 'Create or drop .sql, .py, .ipynb, or .csv files here.'}
              </div>
            ) : (
              renderRows(visibleWsRows)
            )}
          </div>
        </div>

        <div className="ex-exp-section-sep">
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

      {ctxMenu && (
        <StudioContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxMenu.items}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </aside>
  );
};
