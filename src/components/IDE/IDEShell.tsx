/**
 * IDEShell.tsx — Complete Windows 95 SQL Development Studio Window
 * Features:
 *  - Multi-tab query workspace with clean new tab defaults
 *  - Draggable & resizable layout splitters (Schema Tree, Query Editor, Results Grid)
 *  - SQL Beautifier / Formatter (`handleFormatSql`)
 *  - Execution Query History Drawer & modal
 *  - Full integration with upgraded ResultsGrid, SchemaTree, and Toolbar across all 4 dialects
 */

import React, { useState, useEffect, useRef } from 'react';
import { useDraggable } from '../../hooks/useDraggable';
import { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { ReadOnlyCatalogAdapter } from '../../engine/worker/catalogAdapter';
import { SnapshotsDialog } from './SnapshotsDialog';
import { QueryEditor } from './QueryEditor';
import { ResultsGrid } from './ResultsGrid';
import { SchemaTree } from './SchemaTree';
import { Toolbar } from './Toolbar';
import { ERDViewer } from './ERDViewer';
import { ShareDialog } from '../Win95/ShareDialog';
import { WindowControls } from '../Win95/WindowControls';
import { KeyboardShortcutsDialog } from '../Win95/KeyboardShortcutsDialog';
import { SnippetsPanel } from './SnippetsPanel';
import { ExplainPlanViewer } from './ExplainPlanViewer';
import { CopilotDialog } from './CopilotDialog';
import { CreateDatabaseDialog } from './CreateDatabaseDialog';
import { CreateTableWizard } from './CreateTableWizard';
import { useTheme } from '../../hooks/useTheme';
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';
import { hasDialectSugar, transpileDialectSugar } from '../../engine/transpiler';
import { formatSql } from '../../utils/sqlFormatter';
import { DialectTranslateDialog } from './DialectTranslateDialog';
import { FileTransferDialog, FileDialogMode } from '../Win95/FileTransferDialog';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import {
  parseTabularFile,
  isSQLiteBinary,
  ParsedTableDataset,
  detectForeignKeys,
  chunkRows,
} from '../../utils/tabularImporter';
import { STARTER_WORLDS, type StarterWorld } from '../../data/starterWorlds';
import { TableImportModal } from './TableImportModal';
import { CommandPalette, type CommandPaletteAction } from './CommandPalette';
import { useCatalog } from '../../hooks/useCatalog';
import {
  AlertHexIcon,
  BoltSelectIcon,
  BookGuideIcon,
  CopilotPrismIcon,
  CopySheetsIcon,
  DownloadPngIcon,
  EditNibIcon,
  GlobeNetIcon,
  HistoryClockIcon,
  KernelSiliconIcon,
  KeyboardKeyIcon,
  LinkShareIcon,
  RunTriangleIcon,
  SaveDiskIcon,
  SearchLensIcon,
  SlidersGearIcon,
  SparkIdeaIcon,
  SplitPaneIcon,
  SyncOrbitIcon,
  TablesArtifactIcon,
  TrashCanIcon,
  WandFormatIcon,
} from '../Brand/ExIcons';

import {
  useWorkspaceStorage,
  loadWorkspaceFromStorage,
  removeTabFromStorage,
  clearWorkspaceStorage,
  PersistedTabMeta,
} from '../../hooks/useWorkspaceStorage';


interface QueryTab {
  id:              string;
  title:           string;
  queryText:       string;
  result:          ExecutionSuccess | null;
  isLoading:       boolean;
  executionTimeMs: number | null;
  isPinned?:       boolean;
}

interface QueryHistoryItem {
  id: string;
  sql: string;
  timestamp: Date;
  executionTimeMs: number | null;
  rowCount: number;
  dialect: Dialect;
}

interface IDEShellProps {
  isOpen:                  boolean;
  isMinimized:             boolean;
  zIndex:                  number;
  position?:               { x: number; y: number };
  isMaximized?:            boolean;
  onMaximize?:             () => void;
  dialect:                 Dialect;
  rowsPerTable?:           number;
  onRowsPerTableChange?:   (count: number) => void;
  initialQueryText:        string;
  initialResult:           ExecutionSuccess | null;
  initialIsLoading:        boolean;
  initialExecutionTimeMs:  number | null;
  catalog?:                any;
  executor?:               any;
  onFocus:                 () => void;
  onClose:                 () => void;
  onMinimize:              () => void;
  onDialectChange:         (dialect: Dialect) => void;
  onQueryChange:           (query: string) => void;
  onRun:                   (queryToRun?: string) => void;
  onCancelQuery?:          () => void;
  onReset:                 () => void;
  onOpenHelp:              () => void;
  onOpenSettings:          () => void;
  onOpenChallenges?:       () => void;
  onOpenDetective?:        () => void;
  onOpenERD?:              () => void;
  openCopilotSignal?:      number;
  onStartTour:             () => void;
  crtEnabled?:             boolean;
  onToggleCrt?:            () => void;
}

export const IDEShell: React.FC<IDEShellProps> = ({
  isOpen,
  isMinimized,
  zIndex,
  position: propPosition,
  isMaximized: propIsMaximized,
  onMaximize: propOnMaximize,
  dialect,
  rowsPerTable = 20,
  onRowsPerTableChange,
  initialQueryText,
  initialResult,
  initialIsLoading,
  initialExecutionTimeMs,
  catalog: propCatalog,
  executor,
  onFocus,
  onClose,
  onMinimize,
  onDialectChange,
  onQueryChange,
  onRun,
  onCancelQuery,
  onReset,
  onOpenHelp,
  onOpenSettings,
  onOpenChallenges,
  onOpenDetective,
  onOpenERD,
  openCopilotSignal,
  onStartTour,
  crtEnabled,
  onToggleCrt,
}) => {
  const { activeTheme } = useTheme();
  const isMac = activeTheme === 'macos-glass';
  const {
    position,
    handleMouseDown: handleHeaderDrag,
    windowRef,
    fitWidth,
    fitHeight,
  } = useDraggable(propPosition || { x: 12, y: 8 }, {
    fillWorkspace: true,
    preferredWidth: 1680,
    margin: 12,
  });
  const [activeMenu, setActiveMenu] = useState<'file' | 'edit' | 'query' | 'view' | 'tools' | 'help' | null>(null);
  const [showExplorer, setShowExplorer] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('exnihilo_navigator_width');
        if (saved) {
          const parsed = Number(saved);
          if (parsed >= 240 && parsed <= 480) return parsed;
        }
      } catch {}
    }
    return 280;
  });
  const [isResizingHorizontal, setIsResizingHorizontal] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('exnihilo_navigator_width', String(sidebarWidth));
      } catch {}
    }
  }, [sidebarWidth]);

  const [editorHeightPercent, setEditorHeightPercent] = useState(42); // 42% height for editor
  const [hasSelection, setHasSelection] = useState(false);
  const [selectedText, setSelectedText] = useState('');

  const handleOpenERD = () => {
    if (onOpenERD) {
      onOpenERD();
    } else {
      setIsERDOpen(true);
    }
  };
  const [refreshKey, setRefreshKey] = useState(0);
  const [internalMaximized, setInternalMaximized] = useState(false);
  const isMaximized = propIsMaximized !== undefined ? propIsMaximized : internalMaximized;
  const toggleMaximize = () => {
    if (propOnMaximize) {
      propOnMaximize();
    } else {
      setInternalMaximized((prev) => !prev);
    }
  };

  // Visual Database Manager state
  const [showCreateDbDialog, setShowCreateDbDialog] = useState(false);
  const [showCreateTableWizard, setShowCreateTableWizard] = useState(false);
  const [createTableTargetDb, setCreateTableTargetDb] = useState('default');
  const [dbManagerNotif, setDbManagerNotif] = useState<{ msg: string; ok: boolean } | null>(null);

  // Query History State
  const [queryHistory, setQueryHistory] = useState<QueryHistoryItem[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isSnippetsOpen, setIsSnippetsOpen] = useState(false);
  const [isExplainPlanOpen, setIsExplainPlanOpen] = useState(false);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isTranslateDialogOpen, setIsTranslateDialogOpen] = useState(false);
  const [isSnapshotsOpen, setIsSnapshotsOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [fileDialogOpen, setFileDialogOpen] = useState(false);
  const [fileDialogMode, setFileDialogMode] = useState<FileDialogMode>('open');
  const [importDataset, setImportDataset] = useState<ParsedTableDataset | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const handleOpenFile = () => {
    setFileDialogMode('open');
    setFileDialogOpen(true);
    setActiveMenu(null);
  };

  const handleSaveAs = () => {
    setFileDialogMode('save');
    setFileDialogOpen(true);
    setActiveMenu(null);
  };

  const handleConfirmImport = async (
    tableName: string,
    columns: Array<{ name: string; sqliteType: 'INTEGER' | 'REAL' | 'TEXT' }>,
    rows: unknown[][],
    dbName: string
  ) => {
    await sqlWorkerClient.importTabular(tableName, columns, rows, dbName);
    setRefreshKey((k) => k + 1);

    const query = `SELECT * FROM "${tableName}" LIMIT 50;`;
    handleNewTab(`${tableName}.sql`, query);
    onRun(query);

    setDbManagerNotif({
      msg: `✅ Table "${tableName}" materialized (${rows.length} rows).`,
      ok: true,
    });
    setTimeout(() => setDbManagerNotif(null), 4000);
  };

  const handleFileLoaded = (content: string, loadedName: string) => {
    const ext = loadedName.split('.').pop()?.toLowerCase();
    if (ext === 'csv' || ext === 'tsv' || ext === 'json') {
      const parsed = parseTabularFile(loadedName, content);
      setImportDataset(parsed);
      setIsImportModalOpen(true);
      return;
    }
    handleNewTab(loadedName, content);
    setDbManagerNotif({ msg: `✅ Loaded "${loadedName}".`, ok: true });
    setTimeout(() => setDbManagerNotif(null), 3500);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
  };

  const handleLoadStarterWorld = async (world: StarterWorld) => {
    setActiveMenu(null);
    try {
      for (const tbl of world.tables) {
        await sqlWorkerClient.importTabular(tbl.tableName, tbl.columns, tbl.rows, 'default');
      }
      setRefreshKey((k) => k + 1);
      handleNewTab(`${world.id}_world.sql`, world.sampleQuery);
      onRun(world.sampleQuery);
      const links = detectForeignKeys(world.tables);
      setDbManagerNotif({
        msg: `Loaded "${world.label}" (${world.tables.length} tables${links.length > 0 ? `, ${links.length} auto-detected FK link${links.length === 1 ? '' : 's'}` : ''}).`,
        ok: true,
      });
      setTimeout(() => setDbManagerNotif(null), 5000);
    } catch (err: any) {
      setDbManagerNotif({ msg: err?.message || 'Failed to load starter world.', ok: false });
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);

    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const tabularFiles = Array.from(files).filter((f) => {
      const ex = f.name.split('.').pop()?.toLowerCase();
      return ex === 'csv' || ex === 'tsv' || ex === 'json';
    });

    // Multi-file batch CSV/TSV/JSON import with auto-FK detection for ERD
    if (tabularFiles.length > 1) {
      try {
        const parsedAll: ParsedTableDataset[] = [];
        for (const tf of tabularFiles) {
          const text = await tf.text();
          parsedAll.push(parseTabularFile(tf.name, text));
        }
        for (const ds of parsedAll) {
          const batches = chunkRows(ds.rows, 250);
          if (batches.length <= 1) {
            await sqlWorkerClient.importTabular(ds.tableName, ds.columns, ds.rows, 'default');
          } else {
            // Create table schema with first batch, then append remaining chunks safely
            await sqlWorkerClient.importTabular(ds.tableName, ds.columns, batches[0], 'default');
            for (let b = 1; b < batches.length; b++) {
              const colNames = ds.columns.map((c) => `"${c.name.replace(/"/g, '""')}"`).join(', ');
              const vals = batches[b]
                .map((row) =>
                  `(${ds.columns.map((_, ci) => {
                    const v = row[ci];
                    if (v === null || v === undefined) return 'NULL';
                    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
                    return `'${String(v).replace(/'/g, "''")}'`;
                  }).join(', ')})`
                )
                .join(', ');
              await sqlWorkerClient.execute(`INSERT INTO "${ds.tableName}" (${colNames}) VALUES ${vals};`, dialect);
            }
          }
        }
        const links = detectForeignKeys(parsedAll);
        setRefreshKey((k) => k + 1);
        const firstJoin = links[0]
          ? `SELECT *\nFROM "${links[0].fromTable}" a\nJOIN "${links[0].toTable}" b ON a."${links[0].fromColumn}" = b."${links[0].toColumn}"\nLIMIT 50;`
          : `SELECT * FROM "${parsedAll[0].tableName}" LIMIT 50;`;
        handleNewTab(`${parsedAll[0].tableName}_batch.sql`, firstJoin);
        onRun(firstJoin);
        setDbManagerNotif({
          msg: `Imported ${parsedAll.length} tables${links.length > 0 ? ` • Detected ${links.length} ERD FK link${links.length === 1 ? '' : 's'}` : ''}.`,
          ok: true,
        });
        setTimeout(() => setDbManagerNotif(null), 5000);
      } catch (err: any) {
        setDbManagerNotif({ msg: err?.message || 'Batch import failed.', ok: false });
      }
      return;
    }

    const file = files[0];
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (ext === 'sqlite' || ext === 'db' || ext === 'sqlite3') {
      const reader = new FileReader();
      reader.onload = async () => {
        const buffer = reader.result as ArrayBuffer;
        const u8 = new Uint8Array(buffer);
        if (isSQLiteBinary(u8)) {
          await sqlWorkerClient.importSqliteBinary(u8);
          setRefreshKey((k) => k + 1);
          setDbManagerNotif({ msg: `✅ Loaded SQLite binary "${file.name}".`, ok: true });
          setTimeout(() => setDbManagerNotif(null), 4000);
        } else {
          setDbManagerNotif({ msg: `⚠️ File "${file.name}" is not a valid SQLite database.`, ok: false });
        }
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    if (ext === 'csv' || ext === 'tsv' || ext === 'json') {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        const parsed = parseTabularFile(file.name, text);
        setImportDataset(parsed);
        setIsImportModalOpen(true);
      };
      reader.readAsText(file);
      return;
    }

    // Default to SQL text
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      handleNewTab(file.name, text);
      setDbManagerNotif({ msg: `✅ Loaded file "${file.name}".`, ok: true });
      setTimeout(() => setDbManagerNotif(null), 3500);
    };
    reader.readAsText(file);
  };

  // Editor cursor tracking & dynamic catalog autocomplete
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  const { tables: liveWorkerTables, version: liveCatalogVersion } = useCatalog();
  const catalog = propCatalog || (executor ? executor.getCatalog() : new ReadOnlyCatalogAdapter({ databases: ['default'], tables: [], version: 0 }));
  const catalogSchemaMap = React.useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const t of liveWorkerTables || []) {
      if (t?.tableName) {
        map[t.tableName] = (t.columns || []).map((c) => c.name);
      }
    }
    const entries = catalog?.getAll ? catalog.getAll() : [];
    for (const entry of (entries || [])) {
      if (entry && entry.tableName && !map[entry.tableName]) {
        map[entry.tableName] = (entry.schema?.columns || entry.columns || []).map((c: any) => c?.name || String(c));
      }
    }
    return map;
  }, [liveWorkerTables, liveCatalogVersion, catalog, refreshKey, initialResult]);

  const filteredHistory = React.useMemo(() => {
    if (!historySearch.trim()) return queryHistory;
    const q = historySearch.toLowerCase().trim();
    return queryHistory.filter(
      (item) => item.sql.toLowerCase().includes(q) || item.dialect.toLowerCase().includes(q)
    );
  }, [queryHistory, historySearch]);

  // Drag Resizing State (vertical editor/results splitter)
  const [isResizingVertical, setIsResizingVertical] = useState(false);

  const menuBarRef = useRef<HTMLDivElement>(null);
  const studioBodyRef = useRef<HTMLDivElement>(null);

  // ── Multi-Tab State Management with Debounced Persistence ─────────────────
  const { saveWorkspaceDebounced, storageEstimate, formatIDEDisk } = useWorkspaceStorage(500);
  const [showFormatConfirmDialog, setShowFormatConfirmDialog] = useState(false);

  const [tabs, setTabs] = useState<QueryTab[]>(() => {

    const stored = loadWorkspaceFromStorage();
    if (stored && stored.tabs.length > 0) {
      return stored.tabs.map((t) => ({
        id: t.id,
        title: t.title,
        queryText: t.queryText,
        result: null,
        isLoading: false,
        executionTimeMs: null,
      }));
    }
    return [
      {
        id: 'tab_1',
        title: 'Query 1.sql',
        queryText: initialQueryText,
        result: initialResult,
        isLoading: initialIsLoading,
        executionTimeMs: initialExecutionTimeMs,
      },
    ];
  });

  const [activeTabId, setActiveTabId] = useState<string>(() => {
    const stored = loadWorkspaceFromStorage();
    if (stored && stored.activeTabId && stored.tabs.some((t) => t.id === stored.activeTabId)) {
      return stored.activeTabId;
    }
    return 'tab_1';
  });

  const activeErrorLocation = React.useMemo(() => {
    const active = tabs.find((t) => t.id === activeTabId);
    if (!active || !active.result || (active.result as any).ok !== false) return null;
    const msg = (active.result as any).message || '';
    const match = msg.match(/line\s+(\d+)(?:,\s*(?:col|column)\s+(\d+))?/i);
    if (match) {
      return {
        line: parseInt(match[1], 10),
        col: match[2] ? parseInt(match[2], 10) : 1,
        message: msg,
      };
    }
    return null;
  }, [tabs, activeTabId]);

  const [tabContextMenu, setTabContextMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);
  const [isERDOpen, setIsERDOpen] = useState(false);

  const handleTogglePin = (tabId: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, isPinned: !t.isPinned } : t))
    );
  };

  const handleReset = () => {
    onReset();
    clearWorkspaceStorage();
    const resetTab: QueryTab = {
      id: 'tab_1',
      title: 'Query 1.sql',
      queryText: `-- Welcome to ExNihilo 95!\n-- Memory & catalog reset successfully.\nSELECT * FROM customers;`,
      result: null,
      isLoading: false,
      executionTimeMs: null,
      isPinned: false,
    };
    setTabs([resetTab]);
    setActiveTabId('tab_1');
    onQueryChange(resetTab.queryText);
    setRefreshKey((k) => k + 1);
  };

  // Sync workspace state to localStorage with 500ms debounce
  useEffect(() => {
    const meta = tabs.map((t) => ({
      id: t.id,
      title: t.title,
      queryText: t.queryText,
      dialect,
      isPinned: Boolean(t.isPinned),
    }));
    saveWorkspaceDebounced(meta, activeTabId);
  }, [tabs, activeTabId, dialect, saveWorkspaceDebounced]);

  // Safe Alt Keyboard Shortcuts (Alt+T, Alt+W, Alt+], Alt+[)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Shift+F (Format) or Ctrl+Shift+T (Translate Dialect)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
        const k = e.key.toLowerCase();
        if (k === 'f') {
          e.preventDefault();
          const raw = activeTab.queryText;
          if (raw.trim()) {
            const formatted = formatSql(raw);
            handleActiveQueryChange(formatted);
          }
          return;
        }
        if (k === 't') {
          e.preventDefault();
          setIsTranslateDialogOpen(true);
          return;
        }
      }

      if (!e.altKey) return;

      const keyLower = e.key.toLowerCase();
      if (keyLower === 't') {
        e.preventDefault();
        const nextNum = tabs.length + 1;
        const newTabId = `tab_${Date.now()}`;
        const initialSql = `-- Query ${nextNum}.sql\n\n`;
        const newTab: QueryTab = {
          id: newTabId,
          title: `Query ${nextNum}.sql`,
          queryText: initialSql,
          result: null,
          isLoading: false,
          executionTimeMs: null,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTabId);
        onQueryChange(initialSql);
      } else if (keyLower === 'w') {
        e.preventDefault();
        if (tabs.length <= 1) {
          const resetTab: QueryTab = {
            id: 'tab_1',
            title: 'Query 1.sql',
            queryText: '-- New Query Tab\nSELECT * FROM customers;',
            result: null,
            isLoading: false,
            executionTimeMs: null,
          };
          setTabs([resetTab]);
          setActiveTabId('tab_1');
          onQueryChange(resetTab.queryText);
          return;
        }
        removeTabFromStorage(activeTabId);
        const remaining = tabs.filter((t) => t.id !== activeTabId);
        setTabs(remaining);
        const nextActive = remaining[remaining.length - 1];
        setActiveTabId(nextActive.id);
        onQueryChange(nextActive.queryText);
      } else if (e.key === ']' || e.key === '}') {
        e.preventDefault();
        const currIdx = tabs.findIndex((t) => t.id === activeTabId);
        const nextIdx = (currIdx + 1) % tabs.length;
        setActiveTabId(tabs[nextIdx].id);
        onQueryChange(tabs[nextIdx].queryText);
      } else if (e.key === '[' || e.key === '{') {
        e.preventDefault();
        const currIdx = tabs.findIndex((t) => t.id === activeTabId);
        const prevIdx = (currIdx - 1 + tabs.length) % tabs.length;
        setActiveTabId(tabs[prevIdx].id);
        onQueryChange(tabs[prevIdx].queryText);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeTabId, tabs, onQueryChange]);

  // Track previous initialQueryText to only update query text on explicit external load
  const prevInitialQueryRef = useRef(initialQueryText);

  // Sync execution results & external query load with active tab
  useEffect(() => {
    const isExternalQueryLoad = prevInitialQueryRef.current !== initialQueryText;
    prevInitialQueryRef.current = initialQueryText;

    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === activeTabId
          ? {
              ...tab,
              queryText: isExternalQueryLoad && initialQueryText ? initialQueryText : tab.queryText,
              result: initialResult,
              isLoading: initialIsLoading,
              executionTimeMs: initialExecutionTimeMs,
            }
          : tab
      )
    );

    // Record execution into query history log on new result arrival
    if (initialResult && !initialIsLoading) {
      const activeTabObj = tabs.find((t) => t.id === activeTabId);
      if (activeTabObj) {
        setQueryHistory((prev) => [
          {
            id: `hist_${Date.now()}`,
            sql: activeTabObj.queryText,
            timestamp: new Date(),
            executionTimeMs: initialExecutionTimeMs,
            rowCount: initialResult.rowCount,
            dialect,
          },
          ...prev.slice(0, 49), // Keep last 50 history entries
        ]);
      }
    }
  }, [initialQueryText, initialResult, initialIsLoading, initialExecutionTimeMs, activeTabId]);

  // Handle Drag Resizing for Vertical (Editor/Results) and Horizontal (Navigator) Splitters
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingVertical && studioBodyRef.current) {
        const rect = studioBodyRef.current.getBoundingClientRect();
        const relativeY = e.clientY - rect.top;
        const newPercent = Math.max(20, Math.min(75, (relativeY / rect.height) * 100));
        setEditorHeightPercent(newPercent);
      }
      if (isResizingHorizontal && studioBodyRef.current) {
        const rect = studioBodyRef.current.getBoundingClientRect();
        const relativeX = e.clientX - rect.left;
        const newWidth = Math.max(240, Math.min(480, relativeX));
        setSidebarWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setIsResizingVertical(false);
      setIsResizingHorizontal(false);
    };

    if (isResizingVertical || isResizingHorizontal) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingVertical, isResizingHorizontal]);

  // Close menus on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setActiveMenu(null);
      }
      setTabContextMenu(null);
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  if (!isOpen) return null;

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  // ── Tab Operations & Context Menu ─────────────────────────────────────────

  const MAX_TABS = 12;

  const handleNewTab = (customTitle?: string, customSql?: string) => {
    if (tabs.length >= MAX_TABS) {
      setDbManagerNotif({
        msg: `⚠️ Maximum tabs limit (${MAX_TABS}) reached. Please close an unused tab.`,
        ok: false,
      });
      setTimeout(() => setDbManagerNotif(null), 4000);
      return;
    }

    const nextNum = tabs.length + 1;
    const newTabId = `tab_${Date.now()}`;
    const initialSql = customSql !== undefined ? customSql : `-- Query ${nextNum}.sql\n\n`;

    const newTab: QueryTab = {
      id: newTabId,
      title: customTitle || `Query ${nextNum}.sql`,
      queryText: initialSql,
      result: null,
      isLoading: false,
      executionTimeMs: null,
    };

    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTabId);
    onQueryChange(initialSql);
    setActiveMenu(null);
    setTabContextMenu(null);
  };

  const handleCloseTab = (e: React.MouseEvent | null, tabIdToClose: string) => {
    if (e) e.stopPropagation();
    removeTabFromStorage(tabIdToClose);

    if (tabs.length <= 1) {
      const resetTab: QueryTab = {
        id: 'tab_1',
        title: 'Query 1.sql',
        queryText: '-- New Query Tab\nSELECT * FROM customers;',
        result: null,
        isLoading: false,
        executionTimeMs: null,
      };
      setTabs([resetTab]);
      setActiveTabId('tab_1');
      onQueryChange(resetTab.queryText);
      setActiveMenu(null);
      setTabContextMenu(null);
      return;
    }

    const remaining = tabs.filter((t) => t.id !== tabIdToClose);
    setTabs(remaining);

    if (activeTabId === tabIdToClose) {
      const nextActive = remaining[remaining.length - 1];
      setActiveTabId(nextActive.id);
      onQueryChange(nextActive.queryText);
    }
    setActiveMenu(null);
    setTabContextMenu(null);
  };

  const handleDuplicateTab = (tabIdToDuplicate: string) => {
    const target = tabs.find((t) => t.id === tabIdToDuplicate);
    if (!target) return;
    const newTabId = `tab_${Date.now()}`;
    const newTab: QueryTab = {
      id: newTabId,
      title: `${target.title.replace(/\.sql$/i, '')} (Copy).sql`,
      queryText: target.queryText,
      result: null,
      isLoading: false,
      executionTimeMs: null,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTabId);
    onQueryChange(target.queryText);
    setTabContextMenu(null);
  };

  const handleCloseOtherTabs = (targetTabId: string) => {
    tabs.filter((t) => t.id !== targetTabId).forEach((t) => removeTabFromStorage(t.id));
    const kept = tabs.filter((t) => t.id === targetTabId);
    setTabs(kept);
    setActiveTabId(targetTabId);
    if (kept[0]) onQueryChange(kept[0].queryText);
    setTabContextMenu(null);
  };

  const handleTabContextMenu = (e: React.MouseEvent, tabId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setTabContextMenu({ x: e.clientX, y: e.clientY, tabId });
  };

  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingTabTitle, setEditingTabTitle] = useState('');

  const handleStartRenameTab = (tabId: string, currentTitle: string) => {
    setEditingTabId(tabId);
    setEditingTabTitle(currentTitle);
    setTabContextMenu(null);
  };

  const handleCommitRenameTab = (tabId: string, rawTitle: string) => {
    let clean = rawTitle.trim();
    if (!clean) clean = 'Query.sql';
    if (!clean.endsWith('.sql')) clean += '.sql';
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, title: clean } : t)));
    setEditingTabId(null);
  };


  const handleSelectTab = (tabId: string) => {
    setActiveTabId(tabId);
    const targetTab = tabs.find((t) => t.id === tabId);
    if (targetTab) {
      onQueryChange(targetTab.queryText);
    }
  };

  const handleActiveQueryChange = (newText: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTabId ? { ...t, queryText: newText } : t))
    );
    onQueryChange(newText);
  };

  // SQL Beautifier / Formatter (String-Safe, Comment-Safe, Idempotent)
  const handleFormatSql = () => {
    const raw = activeTab.queryText;
    if (!raw.trim()) return;
    const formatted = formatSql(raw);
    handleActiveQueryChange(formatted);
  };

  // Interactive SQL Dialect Cross-Compiler & Translator Dialog
  const handleTranslateDialect = () => {
    setIsTranslateDialogOpen(true);
  };

  const handleSelectTable = (tableName: string, querySql?: string) => {
    const tabTitle = `${tableName}.sql`;
    const existing = tabs.find(
      (t) => t.title.toLowerCase() === tabTitle.toLowerCase() || t.id === `tbl_${tableName.toLowerCase()}`
    );

    if (existing) {
      handleSelectTab(existing.id);
      if (querySql) handleActiveQueryChange(querySql);
      return;
    }

    handleNewTab(tabTitle, querySql || `SELECT * FROM ${tableName};`);
  };

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
    setActiveMenu(null);
  };

  const handleExecute = () => {
    const targetToRun = hasSelection && selectedText ? selectedText : activeTab.queryText;
    onRun(targetToRun);
    setActiveMenu(null);
  };

  // Global F5 & Ctrl+Enter shortcut intercept inside IDE window
  useEffect(() => {
    if (!isOpen || isMinimized) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeTab.isLoading) {
        e.preventDefault();
        e.stopPropagation();
        onCancelQuery?.();
        return;
      }
      if (e.key === 'F5' || e.code === 'F5' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        e.stopPropagation();
        handleExecute();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        e.stopPropagation();
        handleSaveAs();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        e.stopPropagation();
        handleOpenFile();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault();
        e.stopPropagation();
        setIsCopilotOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        e.stopPropagation();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isMinimized, handleExecute, activeTab.isLoading, onCancelQuery]);

  useEffect(() => {
    if (openCopilotSignal) {
      setIsCopilotOpen(true);
    }
  }, [openCopilotSignal]);

  const handleDownloadSql = () => {
    const blob = new Blob([activeTab.queryText], { type: 'text/sql' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTab.title.endsWith('.sql') ? activeTab.title : `${activeTab.title}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    setActiveMenu(null);
  };

  const handleInsertTemplate = (sqlTemplate: string) => {
    handleActiveQueryChange(sqlTemplate);
    setActiveMenu(null);
  };

  if (!isOpen) return null;

  return (
    <div
      ref={windowRef}
      id="ide-window"
      data-maximized={isMaximized ? 'true' : 'false'}
      className="win95-window"
      style={
        isMaximized
          ? {
              position: 'fixed',
              top: isMac ? '28px' : 0,
              left: 0,
              width: '100%',
              height: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
              maxWidth: '100%',
              maxHeight: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
              zIndex: 1000,
              display: isMinimized ? 'none' : 'flex',
              flexDirection: 'column',
              borderRadius: 0,
              boxSizing: 'border-box',
              overflow: 'hidden',
            }
          : {
              position: 'absolute',
              top: `${position.y}px`,
              left: `${position.x}px`,
              width: `min(${fitWidth}px, calc(100% - ${position.x}px - 8px))`,
              height: `min(${fitHeight}px, calc(100% - ${position.y}px - 8px))`,
              maxWidth: `calc(100% - ${position.x}px - 8px)`,
              maxHeight: `calc(100% - ${position.y}px - 8px)`,
              minWidth: 0,
              zIndex,
              display: isMinimized ? 'none' : 'flex',
              flexDirection: 'column',
              boxSizing: 'border-box',
              overflow: 'hidden',
            }
      }
      onMouseDown={onFocus}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* File Drag & Drop Overlay */}
      {isDraggingFile && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0, 0, 128, 0.25)',
            border: '3px dashed var(--w95-accent-color, #000080)',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            className="win95-window"
            style={{ padding: '16px 24px', textAlign: 'center', fontWeight: 'bold', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <DownloadPngIcon size={15} />
            <span>Drop CSV, TSV, JSON, or SQLite database to import directly into ExNihilo Studio</span>
          </div>
        </div>
      )}
      {/* Titlebar with Drag & Double-Click Maximize */}
      <div
        className="win95-titlebar"
        onMouseDown={(e) => {
          onFocus();
          if (!isMaximized) handleHeaderDrag(e);
        }}
        onDoubleClick={toggleMaximize}
        style={{ cursor: isMaximized ? 'default' : 'move' }}
      >
        <div className="win95-titlebar-text">
          <ExNihiloLogo size={16} showText={false} />
          <span>ExNihilo SQL Studio — [{dialect}] — {activeTab.title}</span>
        </div>
        <WindowControls
          onMinimize={onMinimize}
          onMaximize={toggleMaximize}
          isMaximized={isMaximized}
          onClose={onClose}
        />
      </div>

      {/* Menu Strip (Hidden in macOS Modern Theme because MacMenuBar provides native top bar) */}
      <div
        ref={menuBarRef}
        className="win95-window-menu-strip"
        style={{
          display: 'flex',
          gap: '2px',
          padding: '2px 4px',
          borderBottom: '1px solid var(--w95-dark-gray, #808080)',
          fontSize: '11px',
          position: 'relative',
          background: 'var(--w95-gray, #c0c0c0)',
          color: 'var(--w95-text-color, #000000)',
        }}
      >
        {/* FILE MENU */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              cursor: 'pointer',
              padding: '2px 6px',
              backgroundColor: activeMenu === 'file' ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
              color: activeMenu === 'file' ? '#ffffff' : 'var(--w95-text-color, #000000)',
            }}
            onClick={() => setActiveMenu(activeMenu === 'file' ? null : 'file')}
          >
            <u>F</u>ile
          </span>
          {activeMenu === 'file' && (
            <div className="win95-dropdown-menu">
              <div className="win95-dropdown-item" onClick={() => handleNewTab()} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <TablesArtifactIcon size={12} />
                <span>New Query Tab (Ctrl+N)</span>
              </div>
              <div className="win95-dropdown-item" onClick={handleOpenFile} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CopySheetsIcon size={12} />
                <span>Open Query / File... (Ctrl+O)</span>
              </div>
              <div className="win95-dropdown-item" onClick={handleSaveAs} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SaveDiskIcon size={12} />
                <span>Save Query As... (Ctrl+S)</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsShareOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <LinkShareIcon size={12} />
                <span>Share Query Link...</span>
              </div>
              <div className="win95-dropdown-divider" />
              <div style={{ padding: '2px 8px', fontSize: '9.5px', fontWeight: 'bold', opacity: 0.65 }}>
                LOAD STARTER WORLD
              </div>
              {STARTER_WORLDS.map((w) => (
                <div
                  key={w.id}
                  className="win95-dropdown-item"
                  onClick={() => handleLoadStarterWorld(w)}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  title={w.summary}
                >
                  <SparkIdeaIcon size={11} color="#2563eb" />
                  <span>{w.label} ({w.tables.length} tbls)</span>
                </div>
              ))}
              <div className="win95-dropdown-divider" />
              <div className="win95-dropdown-item" onClick={(e) => handleCloseTab(e, activeTabId)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <TrashCanIcon size={12} />
                <span>Close Active Tab</span>
              </div>
              <div className="win95-dropdown-item" onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>Exit Studio</span>
              </div>
            </div>
          )}
        </div>

        {/* EDIT MENU */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              cursor: 'pointer',
              padding: '2px 6px',
              backgroundColor: activeMenu === 'edit' ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
              color: activeMenu === 'edit' ? '#ffffff' : 'var(--w95-text-color, #000000)',
            }}
            onClick={() => setActiveMenu(activeMenu === 'edit' ? null : 'edit')}
          >
            <u>E</u>dit
          </span>
          {activeMenu === 'edit' && (
            <div className="win95-dropdown-menu">
              <div className="win95-dropdown-item" onClick={() => { handleFormatSql(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <WandFormatIcon size={12} />
                <span>Format SQL Query (Ctrl+Shift+F)</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { handleTranslateDialect(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <GlobeNetIcon size={12} />
                <span>Translate Dialect... (Ctrl+Shift+T)</span>
              </div>
              <div className="win95-dropdown-divider" />
              <div className="win95-dropdown-item" onClick={() => { handleActiveQueryChange(''); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <TrashCanIcon size={12} />
                <span>Clear Query Text</span>
              </div>
            </div>
          )}
        </div>

        {/* QUERY MENU */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              cursor: 'pointer',
              padding: '2px 6px',
              backgroundColor: activeMenu === 'query' ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
              color: activeMenu === 'query' ? '#ffffff' : 'var(--w95-text-color, #000000)',
            }}
            onClick={() => setActiveMenu(activeMenu === 'query' ? null : 'query')}
          >
            <u>Q</u>uery
          </span>
          {activeMenu === 'query' && (
            <div className="win95-dropdown-menu">
              <div className="win95-dropdown-item" onClick={handleExecute} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <RunTriangleIcon size={12} color="#15803d" />
                <span>Run All / Active (F5)</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsCopilotOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CopilotPrismIcon size={12} />
                <span>Ask Gemini AI Copilot... (Ctrl+I)</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { handleTranslateDialect(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <GlobeNetIcon size={12} />
                <span>Translate Dialect...</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsExplainPlanOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SearchLensIcon size={12} />
                <span>Explain Query Plan...</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsSnippetsOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <BookGuideIcon size={12} />
                <span>SQL Snippets Library...</span>
              </div>
              <div className="win95-dropdown-divider" />
              <div className="win95-dropdown-item" onClick={() => { setIsHistoryOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <HistoryClockIcon size={12} />
                <span>View Query History</span>
              </div>
            </div>
          )}
        </div>

        {/* VIEW MENU */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              cursor: 'pointer',
              padding: '2px 6px',
              backgroundColor: activeMenu === 'view' ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
              color: activeMenu === 'view' ? '#ffffff' : 'var(--w95-text-color, #000000)',
            }}
            onClick={() => setActiveMenu(activeMenu === 'view' ? null : 'view')}
          >
            <u>V</u>iew
          </span>
          {activeMenu === 'view' && (
            <div className="win95-dropdown-menu">
              <div className="win95-dropdown-item" onClick={() => { setShowExplorer(!showExplorer); setActiveMenu(null); }}>
                <span>{showExplorer ? '✓ Hide Explorer Sidebar' : '  Show Explorer Sidebar'}</span>
              </div>
              <div className="win95-dropdown-item" onClick={handleRefresh} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SyncOrbitIcon size={12} />
                <span>Refresh Schema Tree</span>
              </div>
              <div className="win95-dropdown-divider" />
              <div className="win95-dropdown-item" onClick={() => { onOpenSettings(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SlidersGearIcon size={12} />
                <span>Vintage Themes & Dark Mode...</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { onToggleCrt?.(); setActiveMenu(null); }}>
                <span>{crtEnabled ? '✓ CRT Scanline Filter (ON)' : '  CRT Scanline Filter (OFF)'}</span>
              </div>
            </div>
          )}
        </div>

        {/* TOOLS MENU */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              cursor: 'pointer',
              padding: '2px 6px',
              backgroundColor: activeMenu === 'tools' ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
              color: activeMenu === 'tools' ? '#ffffff' : 'var(--w95-text-color, #000000)',
            }}
            onClick={() => setActiveMenu(activeMenu === 'tools' ? null : 'tools')}
          >
            <u>T</u>ools
          </span>
          {activeMenu === 'tools' && (
            <div className="win95-dropdown-menu">
              <div className="win95-dropdown-item" onClick={() => { handleOpenERD(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <GlobeNetIcon size={12} />
                <span>Entity Relationship Diagram (ERD)</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsCopilotOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CopilotPrismIcon size={12} />
                <span>Gemini SQL Copilot (Natural Language)...</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsSnippetsOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <BookGuideIcon size={12} />
                <span>Saved Queries & Snippets...</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsExplainPlanOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SearchLensIcon size={12} />
                <span>Query Plan Optimizer...</span>
              </div>
              {onOpenChallenges && (
                <div className="win95-dropdown-item" onClick={() => { onOpenChallenges(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <BoltSelectIcon size={12} />
                  <span>SQL Challenge Arena...</span>
                </div>
              )}
              <div className="win95-dropdown-divider" />
              <div className="win95-dropdown-item" onClick={() => { onReset(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SyncOrbitIcon size={12} />
                <span>Reset Schema & Database</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { onOpenSettings(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SlidersGearIcon size={12} />
                <span>Control Panel Options...</span>
              </div>
            </div>
          )}
        </div>

        {/* HELP MENU */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              cursor: 'pointer',
              padding: '2px 6px',
              backgroundColor: activeMenu === 'help' ? 'var(--w95-title-active-bg, #000080)' : 'transparent',
              color: activeMenu === 'help' ? '#ffffff' : 'var(--w95-text-color, #000000)',
            }}
            onClick={() => setActiveMenu(activeMenu === 'help' ? null : 'help')}
          >
            <u>H</u>elp
          </span>
          {activeMenu === 'help' && (
            <div className="win95-dropdown-menu">
              <div className="win95-dropdown-item" onClick={() => { onOpenHelp(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <BookGuideIcon size={12} />
                <span>Open SQL Tutorial Guide (`winhlp32.exe`)</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { setIsShortcutsOpen(true); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <KeyboardKeyIcon size={12} />
                <span>Keyboard Shortcuts & Accelerators...</span>
              </div>
              <div className="win95-dropdown-item" onClick={() => { onStartTour(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SparkIdeaIcon size={12} />
                <span>Start Guided Feature Tour</span>
              </div>
              <div className="win95-dropdown-divider" />
              <div className="win95-dropdown-item" onClick={() => { onOpenSettings(); setActiveMenu(null); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SlidersGearIcon size={12} />
                <span>Options & Control Panel...</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Action Toolbar */}
      <Toolbar
        dialect={dialect}
        onDialectChange={onDialectChange}
        rowsPerTable={rowsPerTable}
        onRowsPerTableChange={onRowsPerTableChange}
        onRun={handleExecute}
        onRunSelection={() => {
          if (hasSelection && selectedText) {
            onRun(selectedText);
          }
        }}
        onCancelQuery={onCancelQuery}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onReset={handleReset}
        onFormatSql={handleFormatSql}
        onTranslateDialect={handleTranslateDialect}
        onOpenExplainPlan={() => setIsExplainPlanOpen(true)}
        onOpenCopilot={() => setIsCopilotOpen(true)}
        onOpenSnapshots={() => setIsSnapshotsOpen(true)}
        onInsertTemplate={handleInsertTemplate}
        onToggleHistory={() => setIsHistoryOpen(true)}
        onOpenERD={handleOpenERD}
        onOpenDetective={onOpenDetective}
        onOpenHelp={onOpenHelp}
        onOpenSettings={onOpenSettings}
        onStartTour={onStartTour}
        onOpenShare={() => setIsShareOpen(true)}
        crtEnabled={crtEnabled}
        onToggleCrt={onToggleCrt}
        isLoading={activeTab.isLoading}
        hasSelection={hasSelection}
        selectedLineCount={hasSelection && selectedText ? selectedText.split(/\r?\n/).length : 0}
        historyCount={queryHistory.length}
      />

      {/* Main Studio Body Layout with Resizable Split Panes */}
      <div ref={studioBodyRef} style={{ display: 'flex', flex: 1, padding: '4px', gap: '2px', overflow: 'hidden', position: 'relative' }}>
        {/* Left Explorer Pane (Schema Tree) - Resizable Database Navigator */}
        {showExplorer && (
          <div
            id="tour-schema-tree"
            style={{
              width: `${sidebarWidth}px`,
              minWidth: '240px',
              maxWidth: '480px',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0,
            }}
          >
            <SchemaTree
              catalog={catalog}
              executor={executor}
              onSelectTable={handleSelectTable}
              onRefresh={handleRefresh}
              onNewDatabase={() => setShowCreateDbDialog(true)}
              onNewTable={(targetDb) => { setCreateTableTargetDb(targetDb); setShowCreateTableWizard(true); }}
              onOpenERD={handleOpenERD}
              onToggleCollapse={() => setShowExplorer(false)}
            />
          </div>
        )}

        {/* Horizontal Drag Resizer Splitter Handle */}
        {showExplorer && (
          <div
            onMouseDown={() => setIsResizingHorizontal(true)}
            style={{
              width: '5px',
              cursor: 'col-resize',
              background: isMac ? 'rgba(255, 255, 255, 0.08)' : 'var(--w95-gray, #c0c0c0)',
              borderLeft: isMac ? 'none' : '1px solid var(--w95-white, #ffffff)',
              borderRight: isMac ? 'none' : '1px solid var(--w95-dark-gray, #808080)',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              userSelect: 'none',
              zIndex: 10,
              transition: 'background 0.1s ease',
            }}
            title="Drag to resize Database Navigator (240px - 480px)"
          />
        )}

        {/* Collapsed Sidebar Restore Button */}
        {!showExplorer && (
          <button
            className="win95-button"
            onClick={() => setShowExplorer(true)}
            title="Expand Database Navigator"
            style={{
              width: '20px',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-start',
              padding: '8px 2px',
              fontSize: '10px',
              cursor: 'pointer',
              gap: '6px',
              flexShrink: 0,
            }}
          >
            <span>▶</span>
            <span style={{ writingMode: 'vertical-rl', letterSpacing: '2px', fontSize: '9px', fontWeight: 'bold' }}>
              NAVIGATOR
            </span>
          </button>
        )}

        {/* Right Work Area */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', height: '100%', overflow: 'hidden' }}>
          {/* Query Editor Multi-Tab Bar */}
          <div id="tour-query-tabs" className="win95-editor-tabs">
            {[...tabs]
              .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0))
              .map((tab) => {
                const isActive = tab.id === activeTabId;
                const isEditing = editingTabId === tab.id;
                return (
                  <div
                    key={tab.id}
                    className={`win95-editor-tab ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectTab(tab.id)}
                    onContextMenu={(e) => handleTabContextMenu(e, tab.id)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleStartRenameTab(tab.id, tab.title);
                    }}
                    title={isEditing ? '' : `${tab.title} (Double-click to rename)`}
                  >
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '10px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePin(tab.id);
                      }}
                      title={tab.isPinned ? 'Unpin tab' : 'Pin tab'}
                    >
                      {tab.isPinned ? '📌' : '📄'}
                    </button>
                    {isEditing ? (
                      <input
                        autoFocus
                        className="win95-sunken"
                        style={{
                          fontSize: '11px',
                          padding: '0 2px',
                          width: '110px',
                          background: 'var(--w95-sunken-bg, #ffffff)',
                          color: 'var(--w95-sunken-text, #000000)',
                        }}
                        value={editingTabTitle}
                        onChange={(e) => setEditingTabTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRenameTab(tab.id, editingTabTitle);
                          if (e.key === 'Escape') setEditingTabId(null);
                        }}
                        onBlur={() => handleCommitRenameTab(tab.id, editingTabTitle)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <span>{tab.title}</span>
                    )}
                    {!tab.isPinned && !isEditing && (
                      <button
                        className="win95-editor-tab-close"
                        onClick={(e) => handleCloseTab(e, tab.id)}
                        title="Close Tab"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}

            {tabContextMenu && (
              <div
                className="win95-dropdown-menu"
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  left: `${tabContextMenu.x}px`,
                  top: `${tabContextMenu.y}px`,
                  zIndex: 9999,
                  boxShadow: '2px 2px 5px rgba(0,0,0,0.5)',
                }}
              >
                <div
                  className="win95-dropdown-item"
                  onClick={() => {
                    const t = tabs.find((x) => x.id === tabContextMenu.tabId);
                    if (t) handleStartRenameTab(t.id, t.title);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <EditNibIcon size={12} />
                  <span>Rename Tab</span>
                </div>
                <div className="win95-dropdown-item" onClick={() => handleDuplicateTab(tabContextMenu.tabId)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CopySheetsIcon size={12} />
                  <span>Duplicate Tab</span>
                </div>
                <div className="win95-dropdown-item" onClick={() => handleCloseTab(null, tabContextMenu.tabId)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <TrashCanIcon size={12} />
                  <span>Close Tab</span>
                </div>
                <div className="win95-dropdown-item" onClick={() => handleCloseOtherTabs(tabContextMenu.tabId)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <TrashCanIcon size={12} />
                  <span>Close Other Tabs</span>
                </div>
              </div>
            )}


            <button
              className="win95-new-tab-btn"
              onClick={() => handleNewTab()}
              title="Open New Query Tab"
            >
              +
            </button>
          </div>

          {/* Query Editor Pane */}
          <div id="tour-query-editor" style={{ height: `${editorHeightPercent}%`, minHeight: '110px' }}>
            <QueryEditor
              value={activeTab.queryText}
              onChange={handleActiveQueryChange}
              onRun={onRun}
              dialect={dialect}
              onSelectionChange={(hasSel, selText) => {
                setHasSelection(hasSel);
                setSelectedText(selText);
              }}
              onCursorChange={(line, col) => setCursorPos({ line, col })}
              schemaTables={catalogSchemaMap}
              errorLocation={activeErrorLocation}
            />
          </div>

          {/* Vertical Drag Resizer Handle with Grip & Split Ratio Controls */}
          <div
            onMouseDown={() => setIsResizingVertical(true)}
            style={{
              height: '14px',
              cursor: 'row-resize',
              background: 'var(--w95-gray, #c0c0c0)',
              borderTop: '1px solid var(--w95-white, #ffffff)',
              borderBottom: '1px solid var(--w95-dark-gray, #808080)',
              userSelect: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 6px',
              fontSize: '9px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', opacity: 0.8 }}>
              <span style={{ letterSpacing: '1px', fontWeight: 'bold' }}>:::</span>
              <span style={{ fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Splitter</span>
            </div>

            {/* Split View Quick Controls */}
            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
              <button
                className="win95-button"
                style={{ fontSize: '8px', padding: '0 4px', height: '14px', lineHeight: '12px' }}
                onClick={(e) => { e.stopPropagation(); setEditorHeightPercent(75); }}
                title="Expand Query Editor Pane (75% Editor / 25% Results)"
              >
                ▲ 75% Editor
              </button>
              <button
                className="win95-button"
                style={{ fontSize: '8px', padding: '0 4px', height: '14px', lineHeight: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                onClick={(e) => { e.stopPropagation(); setEditorHeightPercent(50); }}
                title="Balance Editor & Results (50% / 50%)"
              >
                <SplitPaneIcon size={10} />
                <span>50/50</span>
              </button>
              <button
                className="win95-button"
                style={{ fontSize: '8px', padding: '0 4px', height: '14px', lineHeight: '12px' }}
                onClick={(e) => { e.stopPropagation(); setEditorHeightPercent(25); }}
                title="Expand Results Grid Pane (25% Editor / 75% Results)"
              >
                ▼ 75% Results
              </button>
            </div>
          </div>

          {/* Results Grid Pane */}
          <div id="tour-results-grid" style={{ flex: 1, overflow: 'hidden' }}>
            <ResultsGrid
              result={activeTab.result}
              isLoading={activeTab.isLoading}
              executionTimeMs={activeTab.executionTimeMs}
              dialect={dialect}
              onRunSample={handleExecute}
            />


          </div>
        </div>
      </div>

      {/* Global Window Status Bar */}
      <div className="win95-statusbar">
        <div className="win95-statusbar-pane" style={{ flex: 1, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          {activeTab.isLoading ? (
            <SyncOrbitIcon size={11} color="#0284c7" />
          ) : (
            <KernelSiliconIcon size={11} color="#047857" />
          )}
          <span>{activeTab.isLoading ? 'Executing Query...' : 'Ready'} — Tab {tabs.findIndex((t) => t.id === activeTabId) + 1} of {tabs.length}</span>
        </div>
        <div className="win95-statusbar-pane">
          Ln {cursorPos.line}, Col {cursorPos.col}
        </div>
        <div className="win95-statusbar-pane">
          {activeTab.result ? `${activeTab.result.rowCount} rows (${activeTab.executionTimeMs?.toFixed(0) ?? 0}ms)` : '0 rows'}
        </div>
        <div className="win95-statusbar-pane">
          Dialect: <strong>{dialect}</strong>
        </div>
        <div className="win95-statusbar-pane">
          Tables: <strong>{catalog.getAll().length}</strong>
        </div>
        <div className="win95-statusbar-pane" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>Storage: <strong>{storageEstimate.usedMb} MB / {storageEstimate.totalQuotaMb} MB</strong></span>
          <button
            type="button"
            className="win95-button"
            style={{ fontSize: '10px', padding: '0 6px', height: '18px', lineHeight: '16px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            onClick={() => setShowFormatConfirmDialog(true)}
            title="Format IDE IndexedDB disk (preserves user login/auth session)"
          >
            <SaveDiskIcon size={11} />
            <span>Reset Disk</span>
          </button>
        </div>
      </div>

      {/* Format IDE Disk Confirmation Modal */}
      {showFormatConfirmDialog && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
          }}
        >
          <div className="win95-window" style={{ width: '400px', boxShadow: '4px 4px 10px rgba(0,0,0,0.5)' }}>
            <div className="win95-titlebar">
              <div className="win95-titlebar-text">
                <AlertHexIcon size={13} color="#fde047" />
                <span>Confirm Format IDE Disk</span>
              </div>
              <div className="win95-titlebar-controls">
                <button className="win95-btn-titlebar" onClick={() => setShowFormatConfirmDialog(false)}>
                  ✕
                </button>
              </div>
            </div>

            <div style={{ padding: '16px' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', marginBottom: '12px' }}>
                <div style={{ paddingTop: '2px' }}><SaveDiskIcon size={28} color="#475569" /></div>
                <div style={{ fontSize: '11px', lineHeight: '1.5' }}>
                  <strong>Are you sure you want to Format the IDE Disk?</strong>
                  <p style={{ margin: '4px 0 0 0', color: '#555' }}>
                    This will clear all saved SQL query tabs from IndexedDB and reset the IDE workspace.
                    <br /><br />
                    <strong style={{ color: '#006600' }}>✓ Safe Hybrid Storage:</strong> Your login account, credentials, and user session in localStorage will remain <strong>100% untouched</strong>.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                <button
                  className="win95-button"
                  style={{ fontWeight: 'bold', color: '#b00020' }}
                  onClick={async () => {
                    await formatIDEDisk();
                    const resetTabId = 'tab_1';
                    const resetTab: QueryTab = {
                      id: resetTabId,
                      title: 'Query 1.sql',
                      queryText: initialQueryText,
                      result: null,
                      isLoading: false,
                      executionTimeMs: null,
                    };
                    setTabs([resetTab]);
                    setActiveTabId(resetTabId);
                    onQueryChange(initialQueryText);
                    setShowFormatConfirmDialog(false);
                  }}
                >
                  Confirm Format
                </button>
                <button className="win95-button" onClick={() => setShowFormatConfirmDialog(false)}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Query History Modal Drawer */}
      {isHistoryOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
          }}
        >
          <div className="win95-window" style={{ width: '540px', height: '420px', display: 'flex', flexDirection: 'column', boxShadow: '4px 4px 10px rgba(0,0,0,0.5)' }}>
            <div className="win95-titlebar">
              <div className="win95-titlebar-text">
                <HistoryClockIcon size={13} />
                <span>Query Execution History ({queryHistory.length} entries)</span>
              </div>
              <div className="win95-titlebar-controls">
                <button className="win95-btn-titlebar" onClick={() => setIsHistoryOpen(false)}>
                  ✕
                </button>
              </div>
            </div>

            <div style={{ padding: '8px', flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ display: 'flex', gap: '6px', marginBottom: '6px', alignItems: 'center' }}>
                <input
                  type="text"
                  placeholder="🔍 Search history by SQL snippet or dialect..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '3px 6px',
                    fontSize: '11px',
                    fontFamily: 'var(--w95-font)',
                    border: '1px solid #808080',
                    background: '#ffffff',
                  }}
                />
                {historySearch && (
                  <button
                    className="win95-button"
                    style={{ fontSize: '10px', padding: '1px 6px' }}
                    onClick={() => setHistorySearch('')}
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="win95-sunken" style={{ flex: 1, overflow: 'auto', background: '#ffffff', padding: '4px' }}>
                {filteredHistory.length === 0 ? (
                  <div style={{ padding: '20px', color: '#888', textAlign: 'center', fontSize: '11px' }}>
                    {queryHistory.length === 0
                      ? 'No execution history recorded in this session. Run queries to populate history!'
                      : 'No queries match your search filter.'}
                  </div>
                ) : (
                  filteredHistory.map((item, idx) => (
                    <div
                      key={item.id}
                      style={{
                        padding: '6px',
                        borderBottom: '1px solid #e0e0e0',
                        fontSize: '11px',
                        background: idx % 2 === 0 ? '#fcfcfc' : '#ffffff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#666', fontSize: '10px', marginBottom: '3px' }}>
                        <span>
                          🕒 {item.timestamp.toLocaleTimeString()} | Dialect: <strong>{item.dialect}</strong>
                        </span>
                        <span style={{ color: '#006600', fontWeight: 'bold' }}>
                          {item.rowCount} rows ({item.executionTimeMs?.toFixed(1)} ms)
                        </span>
                      </div>

                      <pre
                        style={{
                          margin: 0,
                          fontFamily: 'monospace',
                          fontSize: '10px',
                          whiteSpace: 'pre-wrap',
                          background: '#f4f4f4',
                          padding: '4px',
                          border: '1px solid #ddd',
                          maxHeight: '60px',
                          overflow: 'hidden',
                        }}
                      >
                        {item.sql}
                      </pre>

                      <div style={{ display: 'flex', gap: '4px', marginTop: '4px', justifyContent: 'flex-end' }}>
                        <button
                          className="win95-button"
                          style={{ fontSize: '9px', padding: '1px 6px', fontWeight: 'bold' }}
                          onClick={() => {
                            handleActiveQueryChange(item.sql);
                            setIsHistoryOpen(false);
                            onRun(item.sql);
                          }}
                          title="Execute this query immediately in active tab"
                        >
                          ▶️ Run
                        </button>
                        <button
                          className="win95-button"
                          style={{ fontSize: '9px', padding: '1px 6px' }}
                          onClick={() => {
                            handleActiveQueryChange(item.sql);
                            setIsHistoryOpen(false);
                          }}
                        >
                          📥 Load into Active Tab
                        </button>
                        <button
                          className="win95-button"
                          style={{ fontSize: '9px', padding: '1px 6px' }}
                          onClick={() => {
                            handleNewTab(`History #${queryHistory.length - idx}.sql`, item.sql);
                            setIsHistoryOpen(false);
                          }}
                        >
                          ➕ Open in New Tab
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                <button
                  className="win95-button"
                  style={{ fontSize: '10.5px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  onClick={() => setQueryHistory([])}
                  disabled={queryHistory.length === 0}
                >
                  <TrashCanIcon size={11} />
                  <span>Clear History</span>
                </button>
                <button className="win95-button" style={{ fontWeight: 'bold' }} onClick={() => setIsHistoryOpen(false)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive ERD Diagram Viewer */}
      {isERDOpen && <ERDViewer catalog={catalog} onClose={() => setIsERDOpen(false)} />}

      {/* Share SQL Query Playground Modal */}
      <ShareDialog
        isOpen={isShareOpen}
        zIndex={99999}
        queryText={activeTab.queryText}
        currentDialect={dialect}
        tabTitle={activeTab.title}
        onClose={() => setIsShareOpen(false)}
        onFocus={() => {}}
      />

      {/* Keyboard Shortcuts Reference Dialog */}
      <KeyboardShortcutsDialog
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* SQL Snippets Library Modal */}
      <SnippetsPanel
        isOpen={isSnippetsOpen}
        onClose={() => setIsSnippetsOpen(false)}
        currentQueryText={activeTab.queryText}
        currentDialect={dialect}
        onLoadSnippet={(sql, targetDialect) => {
          handleActiveQueryChange(sql);
          if (targetDialect && targetDialect !== dialect) {
            onDialectChange(targetDialect);
          }
        }}
        onOpenSnippetInNewTab={(title, sql) => {
          handleNewTab(title, sql);
        }}
      />

      {/* Query Execution Plan Viewer Modal */}
      <ExplainPlanViewer
        isOpen={isExplainPlanOpen}
        onClose={() => setIsExplainPlanOpen(false)}
        queryText={activeTab.queryText}
        dialect={dialect}
        executor={executor}
      />

      {/* Gemini SQL Copilot Modal */}
      <CopilotDialog
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        dialect={dialect}
        activeSql={activeTab.queryText}
        activeResult={activeTab.result}
        schemaContext={
          catalog?.getAll
            ? (catalog.getAll() || []).map((t: any) => {
                const cols = t?.schema?.columns || t?.columns || [];
                return `${t?.tableName || 'table'} (${(Array.isArray(cols) ? cols : []).map((c: any) => `${c?.name || c} ${c?.logicalType || c?.type || ''}`).join(', ')})`;
              }).join('\n')
            : ''
        }
        onInsertSql={(sql) => handleInsertTemplate(sql)}
        onInsertAndRun={(sql) => {
          handleInsertTemplate(sql);
          onRun(sql);
        }}
      />

      {/* Power-User Command Palette (Cmd/Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        tables={liveWorkerTables}
        onSelectTable={(tbl) => {
          const q = `SELECT * FROM "${tbl}" LIMIT 20;`;
          handleNewTab(`${tbl}.sql`, q);
          onRun(q);
        }}
        actions={[
          { id: 'run', icon: <RunTriangleIcon size={13} color="#15803d" />, label: hasSelection ? 'Run Selected SQL' : 'Run All SQL', shortcut: 'F5', onRun: handleExecute },
          { id: 'copilot', icon: <CopilotPrismIcon size={13} />, label: 'Ask Gemini SQL Copilot', shortcut: 'Ctrl+I', onRun: () => setIsCopilotOpen(true) },
          { id: 'format', icon: <WandFormatIcon size={13} />, label: 'Format & Beautify SQL', shortcut: 'Ctrl+Shift+F', onRun: handleFormatSql },
          { id: 'erd', icon: <GlobeNetIcon size={13} />, label: 'Open Entity Relationship Diagram (ERD)', onRun: handleOpenERD },
          { id: 'snapshots', icon: <SaveDiskIcon size={13} />, label: 'Open Time-Travel Snapshots', onRun: () => setIsSnapshotsOpen(true) },
          { id: 'translate', icon: <SyncOrbitIcon size={13} />, label: 'Translate SQL Dialect', shortcut: 'Ctrl+Shift+T', onRun: handleTranslateDialect },
          { id: 'explain', icon: <SearchLensIcon size={13} />, label: 'View Query Explain Plan', shortcut: 'Ctrl+E', onRun: () => setIsExplainPlanOpen(true) },
          { id: 'newtab', icon: <CopySheetsIcon size={13} />, label: 'Open New Query Tab', onRun: () => handleNewTab() },
          { id: 'history', icon: <HistoryClockIcon size={13} />, label: 'Execution History', onRun: () => setIsHistoryOpen(true) },
          ...STARTER_WORLDS.map((w) => ({
            id: `world-${w.id}`,
            icon: <SparkIdeaIcon size={13} color="#2563eb" />,
            label: `Load Starter World: ${w.label}`,
            onRun: () => handleLoadStarterWorld(w),
          })),
        ] satisfies CommandPaletteAction[]}
      />

      {/* ── Visual Database Manager Modals ─────────────────────────────────── */}

      {/* DB Manager: Success/Error notification (auto-dismiss handled inside SchemaTree, duplicate here for tab-level context) */}
      {dbManagerNotif && (
        <div style={{
          position: 'fixed', bottom: 40, right: 24, zIndex: 99998,
          padding: '6px 14px', fontSize: 11, fontFamily: 'var(--w95-font)',
          background: dbManagerNotif.ok ? '#dfffdf' : '#ffe0e0',
          border: `1px solid ${dbManagerNotif.ok ? '#80c080' : '#c08080'}`,
          boxShadow: '2px 2px 4px rgba(0,0,0,0.3)',
        }}>
          {dbManagerNotif.msg}
        </div>
      )}

      {/* Create Database Dialog */}
      {showCreateDbDialog && (
        <CreateDatabaseDialog
          existingDatabases={catalog.getDatabaseNames()}
          onConfirm={async (dbName) => {
            const ok = await sqlWorkerClient.createUserDatabase(dbName);
            setShowCreateDbDialog(false);
            if (ok) {
              setDbManagerNotif({ msg: `✅ Database "${dbName}" created.`, ok: true });
              setTimeout(() => setDbManagerNotif(null), 3500);
              handleRefresh();
            } else {
              setDbManagerNotif({ msg: `❌ Could not create database "${dbName}".`, ok: false });
              setTimeout(() => setDbManagerNotif(null), 4000);
            }
          }}
          onCancel={() => setShowCreateDbDialog(false)}
        />
      )}

      {/* Create Table Wizard */}
      {showCreateTableWizard && (
        <CreateTableWizard
          dialect={dialect}
          catalog={catalog}
          defaultDb={createTableTargetDb}
          initialRows={rowsPerTable}
          onConfirm={async (tableName, ddlSql, columns, dbName, rowsToGenerate) => {
            setShowCreateTableWizard(false);
            const result = await sqlWorkerClient.createUserTable(tableName, ddlSql, columns, dbName, rowsToGenerate);
            if (result.ok) {
              setDbManagerNotif({ msg: `✅ Table "${tableName}" created with ${result.rowCount} rows.`, ok: true });
              setTimeout(() => setDbManagerNotif(null), 4000);
              handleRefresh();
              // Open a SELECT tab for the new table
              handleSelectTable(tableName, `SELECT * FROM ${tableName};`);
            } else {
              setDbManagerNotif({ msg: `❌ Failed to create "${tableName}": ${result.error ?? 'Unknown error'}`, ok: false });
              setTimeout(() => setDbManagerNotif(null), 5000);
            }
          }}
          onCancel={() => setShowCreateTableWizard(false)}
        />
      )}

      {/* ── Dialect Cross-Compiler & Interactive Translator Modal ─────────── */}
      <DialectTranslateDialog
        isOpen={isTranslateDialogOpen}
        onClose={() => setIsTranslateDialogOpen(false)}
        currentSql={activeTab.queryText}
        currentDialect={dialect}
        onApplyTranslation={(translatedSql, newDialect) => {
          handleActiveQueryChange(translatedSql);
          if (newDialect && onDialectChange) {
            onDialectChange(newDialect);
          }
        }}
        onOpenInNewTab={(translatedSql, tabTitle, newDialect) => {
          handleNewTab(tabTitle, translatedSql);
          if (newDialect && onDialectChange) {
            onDialectChange(newDialect);
          }
        }}
      />

      {/* ── Windows 95 Open & Save As Common Dialog ─────────────────────────── */}
      <FileTransferDialog
        isOpen={fileDialogOpen}
        mode={fileDialogMode}
        onClose={() => setFileDialogOpen(false)}
        onOpenSqlFile={handleFileLoaded}
        currentQueryText={activeTab.queryText}
        currentResult={activeTab.result}
        executor={executor}
        zIndex={zIndex + 10}
      />

      {/* ── Tabular Data Import Wizard Modal (CSV / TSV / JSON) ──────────────── */}
      <TableImportModal
        isOpen={isImportModalOpen}
        dataset={importDataset}
        zIndex={zIndex + 20}
        onClose={() => setIsImportModalOpen(false)}
        onImport={handleConfirmImport}
      />

      {/* ── Time-Travel Database Snapshots & Checkpoints Modal ────────────────── */}
      <SnapshotsDialog
        isOpen={isSnapshotsOpen}
        onClose={() => setIsSnapshotsOpen(false)}
        onRestored={() => setRefreshKey((k) => k + 1)}
        zIndex={zIndex + 10}
      />
    </div>
  );
};
