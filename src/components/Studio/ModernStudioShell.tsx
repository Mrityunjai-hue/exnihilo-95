/**
 * ModernStudioShell.tsx — ExNihilo SQL Studio VS Code / Cursor Workbench & Marketplace
 *
 * Composes focused workbench modules:
 * - ExplorerPanel (Tables w/ Dark+Light type parity, History, Snippets)
 * - EditorGroup (1 or 2 side-by-side panes via Ctrl+\, flush 36px tabs, context menu)
 * - StatusBar (Sidebar toggle, Problems count, Ln/Col, Spaces, UTF-8, Dialect, Theme)
 * - QuickOpenModal (Ctrl+P files/tables/history/snippets, > commands)
 * - StudioExtensionsView (Ctrl+Shift+X Marketplace & live-preview Theme Store)
 *
 * Leaves `src/engine/` and Classic Windows 95 Mode 100% untouched.
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../../styles/studio.css';
import type { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import type { CatalogSnapshotDTO, TableEntryDTO } from '../../engine/worker/catalogAdapter';
import { EXTENSION_CATALOG } from '../../extensions/registry';
import { formatSql } from '../../utils/sqlFormatter';
import {
  chunkRows,
  detectForeignKeys,
  parseTabularFile,
  isSQLiteBinary,
  type ParsedTableDataset,
} from '../../utils/tabularImporter';
import {
  runLogicalStepPipeline,
  summarizeResultStory,
  type LogicalStepStage,
} from '../../engine/logical_stepper';
import { STARTER_WORLDS, type StarterWorld } from '../../data/starterWorlds';
import { useSnippetsStorage } from '../../hooks/useSnippetsStorage';
import { useExtensionsStore } from '../../extensions/useExtensionsStore';
import { themeTokensToStyle } from '../../extensions/themeEngine';
import type { ProSnippetItem } from '../../extensions/packs/snippetsPackPro';
import type { QueryHistoryEntry } from '../../extensions/types';
import {
  appendHistoryEntry,
  loadWorkbenchState,
  saveWorkbenchState,
  DEFAULT_STUDIO_SQL,
} from '../../utils/workbenchStorage';
import { analyzeSqlDiagnostics } from '../../utils/sqlDiagnostics';
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';
import {
  AlertHexIcon,
  DownloadPngIcon,
  RunTriangleIcon,
  TablesArtifactIcon,
} from '../Brand/ExIcons';
import {
  StudioButton,
  StudioDropdown,
  StudioEmptyState,
  StudioModal,
  StudioRailItem,
  StudioTabs,
  StudioToast,
} from './ui';
import { StudioCopilotDrawer } from './StudioCopilotDrawer';
import {
  StudioShareModal,
  StudioTranslateModal,
} from './StudioOverlays';
import { StudioSettingsWindow, type StudioSettingsSection } from './StudioSettingsWindow';
import { StudioErdView } from './views/StudioErdView';
import { StudioChallengesView, type StudioArenaTab } from './views/StudioChallengesView';
import { StudioDetectiveView } from './views/StudioDetectiveView';
import { StudioDictionaryView } from './views/StudioDictionaryView';
import { StudioDataView } from './views/StudioDataView';
import { StudioExtensionsView } from './views/StudioExtensionsView';
import { StudioNotebookView } from './views/StudioNotebookView';
import { SnowfallOverlay } from './workbench/SnowfallOverlay';
import { DebuggingDuckOverlay } from './cdo/DebuggingDuckOverlay';
import { subscribeCdoFindings } from '../../engine/cdo/cdoBus';
import type { CdoFixAction } from '../../engine/cdo/cdoTypes';
import { ExplorerPanel } from './workbench/ExplorerPanel';
import { EditorGroup, type StudioTabView } from './workbench/EditorGroup';
import { StatusBar } from './workbench/StatusBar';
import { QuickOpenModal, type QuickOpenItem } from './workbench/QuickOpenModal';
import { StudioChartView, StudioExplainView, StudioStepsView } from './workbench/ResultsViews';

const LazyStudioMLView = React.lazy(() =>
  import('./views/StudioMLView').then((m) => ({ default: m.StudioMLView }))
);

export type StudioView = 'editor' | 'notebook' | 'ml' | 'erd' | 'challenges' | 'detective' | 'dictionary' | 'data' | 'extensions';
export type StudioResultTab = 'data' | 'chart' | 'steps' | 'explain' | 'problems';

interface GroupState {
  id: 'left' | 'right';
  tabs: StudioTabView[];
  activeTabId: string;
}

const DIALECT_OPTIONS: { value: Dialect; label: string; badge?: string }[] = [
  { value: 'PostgreSQL', label: 'PostgreSQL', badge: 'PG' },
  { value: 'MySQL', label: 'MySQL', badge: '8.0' },
  { value: 'SQLite', label: 'SQLite', badge: 'WASM' },
  { value: 'SSMS', label: 'SQL Server', badge: 'T-SQL' },
];

export interface ModernStudioShellProps {
  onSwitchToClassic: (openTarget?: string) => void;
}

export const ModernStudioShell: React.FC<ModernStudioShellProps> = ({
  onSwitchToClassic,
}) => {
  const studioRootRef = useRef<HTMLDivElement | null>(null);
  const initialWb = useMemo(() => loadWorkbenchState(), []);
  const extStore = useExtensionsStore();
  const { snippets } = useSnippetsStorage();

  const [activeView, setActiveView] = useState<StudioView>('editor');
  const [extInitialFilter, setExtInitialFilter] = useState<'all' | 'installed' | 'themes'>('all');
  const [arenaInitialTab, setArenaInitialTab] = useState<StudioArenaTab>('practice');

  const [dialect, setDialect] = useState<Dialect>(initialWb.dialect);
  const [rowsPerTable, setRowsPerTable] = useState<number>(initialWb.rowsPerTable);
  const [fontSize, setFontSize] = useState<number>(initialWb.fontSize);
  const [wrapLines, setWrapLines] = useState<boolean>(initialWb.wrapLines);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(initialWb.sidebarOpen);
  const [sidebarWidth, setSidebarWidth] = useState<number>(initialWb.sidebarWidth);
  const [panelOpen, setPanelOpen] = useState<boolean>(initialWb.panelOpen);
  const [editorPct, setEditorPct] = useState<number>(initialWb.editorPct);
  const [splitPct, setSplitPct] = useState<number>(initialWb.splitPct);
  const [zenMode, setZenMode] = useState<boolean>(false);

  const [groups, setGroups] = useState<GroupState[]>(() =>
    initialWb.groups.map((g) => ({
      id: g.id,
      activeTabId: g.activeTabId,
      tabs: g.tabs.map((t) => ({
        ...t,
        result: null,
        error: null,
        execMs: null,
      })),
    }))
  );
  const [activeGroupId, setActiveGroupId] = useState<'left' | 'right'>(initialWb.activeGroupId);
  const [queryHistory, setQueryHistory] = useState<QueryHistoryEntry[]>(initialWb.queryHistory);
  const [resultTab, setResultTab] = useState<StudioResultTab>('data');

  const [tables, setTables] = useState<TableEntryDTO[]>([]);
  const [catalogSnapshot, setCatalogSnapshot] = useState<CatalogSnapshotDTO>({
    databases: ['default'],
    tables: [],
    views: [],
    routines: [],
    triggers: [],
    version: 0,
  });
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [jumpTarget, setJumpTarget] = useState<{ line: number; col: number; nonce: number } | null>(null);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [rowFilter, setRowFilter] = useState<string>('');

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'neutral' | 'success' | 'danger' } | null>(null);

  // Lazy add-on pack data
  const [extraWorlds, setExtraWorlds] = useState<StarterWorld[]>([]);
  const [proSnippets, setProSnippets] = useState<ProSnippetItem[]>([]);

  // Overlays
  const [quickOpen, setQuickOpen] = useState<{ open: boolean; mode: 'files' | 'commands' }>({ open: false, mode: 'files' });
  const [isCopilotOpen, setIsCopilotOpen] = useState<boolean>(false);
  const [isTranslateOpen, setIsTranslateOpen] = useState<boolean>(false);
  const [isShareOpen, setIsShareOpen] = useState<boolean>(false);
  const [tableToDrop, setTableToDrop] = useState<TableEntryDTO | null>(null);
  const [isDroppingTable, setIsDroppingTable] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [settingsSection, setSettingsSection] = useState<StudioSettingsSection>('general');

  // Steps & Explain
  const [logicalStages, setLogicalStages] = useState<LogicalStepStage[]>([]);
  const [logicalIdx, setLogicalIdx] = useState<number>(0);
  const [logicalReason, setLogicalReason] = useState<string | null>(null);
  const [explainLines, setExplainLines] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  // Extension feature flags
  const notebookEnabled = extStore.isEnabled('exnihilo.notebook');
  const mlStudioEnabled = extStore.isEnabled('exnihilo.ml-studio');
  const erdEnabled = extStore.isEnabled('exnihilo.erd');
  const arenaEnabled = extStore.isEnabled('exnihilo.arena');
  const noirEnabled = extStore.isEnabled('exnihilo.noir');
  const dictEnabled = extStore.isEnabled('exnihilo.dictionary');
  const dataEnabled = extStore.isEnabled('exnihilo.data-worlds');
  const copilotEnabled = extStore.isEnabled('exnihilo.copilot');
  const translatorEnabled = extStore.isEnabled('exnihilo.translator');
  const stepperEnabled = extStore.isEnabled('exnihilo.stepper');
  const exportPackEnabled = extStore.isEnabled('exnihilo.export-pack');
  const worldPackPlusEnabled = extStore.isEnabled('exnihilo.world-pack-plus');
  const snippetsProEnabled = extStore.isEnabled('exnihilo.snippets-pro');
  const commandCenterOn = extStore.isEnabled('exnihilo.polish-command-center');
  const sparklinesOn = extStore.isEnabled('exnihilo.polish-sparklines');
  const glassPolishOn = extStore.isEnabled('exnihilo.polish-glass');
  const focusDimmerOn = extStore.isEnabled('exnihilo.polish-focus-dimmer');
  const codeLensOn = extStore.isEnabled('exnihilo.polish-codelens');
  const snowfallInstalled = extStore.isEnabled('exnihilo.polish-snowfall');
  const cdoInstalled = extStore.isEnabled('exnihilo.cdo-duck');
  const [cdoOpen, setCdoOpen] = useState(false);
  const [cdoCount, setCdoCount] = useState(0);
  const [cdoCrit, setCdoCrit] = useState(0);
  const [copilotPrefill, setCopilotPrefill] = useState<string | null>(null);

  useEffect(() => {
    return subscribeCdoFindings((list) => {
      const crit = list.filter((f) => f.severity === 'critical').length;
      const warn = list.filter((f) => f.severity === 'warn').length;
      setCdoCrit(crit);
      setCdoCount(crit + warn);
    });
  }, []);

  useEffect(() => {
    if (!cdoInstalled) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setCdoOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cdoInstalled]);

  const [snowfallOn, setSnowfallOn] = useState<boolean>(() => {
    try { return typeof window !== 'undefined' && window.localStorage.getItem('exnihilo_snowfall_enabled') === '1'; } catch { return false; }
  });
  const [snowClearNonce, setSnowClearNonce] = useState(0);

  const toggleSnowfall = useCallback(() => {
    setSnowfallOn((prev) => {
      const next = !prev;
      try { window.localStorage.setItem('exnihilo_snowfall_enabled', next ? '1' : '0'); } catch {}
      return next;
    });
  }, []);

  const effectiveTheme = extStore.effectiveTheme;
  const studioTheme = effectiveTheme.scheme;
  const themeStyle = useMemo(
    () => themeTokensToStyle(effectiveTheme.tokens) as React.CSSProperties,
    [effectiveTheme.tokens]
  );

  // Active group & active tab
  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || groups[0],
    [groups, activeGroupId]
  );
  const activeTab = useMemo(
    () => activeGroup.tabs.find((t) => t.id === activeGroup.activeTabId) || activeGroup.tabs[0],
    [activeGroup]
  );

  // Sync theme scheme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-studio-theme', studioTheme);
    return () => { document.documentElement.removeAttribute('data-studio-theme'); };
  }, [studioTheme]);

  // Lazy-load optional packs ONLY when installed/enabled
  useEffect(() => {
    if (!worldPackPlusEnabled) {
      setExtraWorlds([]);
      return;
    }
    let alive = true;
    import('../../extensions/packs/worldPackPlus').then((m) => {
      if (alive) setExtraWorlds(m.EXPANDED_WORLDS as StarterWorld[]);
    }).catch(() => {});
    return () => { alive = false; };
  }, [worldPackPlusEnabled]);

  useEffect(() => {
    if (!snippetsProEnabled) {
      setProSnippets([]);
      return;
    }
    let alive = true;
    import('../../extensions/packs/snippetsPackPro').then((m) => {
      if (alive) setProSnippets(m.PRO_SNIPPETS);
    }).catch(() => {});
    return () => { alive = false; };
  }, [snippetsProEnabled]);

  // Persist workbench layout & SQL text (debounced, never stores raw rows)
  useEffect(() => {
    const t = setTimeout(() => {
      saveWorkbenchState({
        schemaVersion: 2,
        dialect,
        rowsPerTable,
        fontSize,
        wrapLines,
        sidebarOpen,
        sidebarWidth,
        panelOpen,
        editorPct,
        splitPct,
        activeGroupId,
        groups: groups.map((g) => ({
          id: g.id,
          activeTabId: g.activeTabId,
          tabs: g.tabs.map((tab) => ({
            id: tab.id,
            title: tab.title,
            sql: tab.sql,
            lastRunSql: tab.lastRunSql,
            pinned: tab.pinned,
          })),
        })),
        queryHistory,
      });
    }, 350);
    return () => clearTimeout(t);
  }, [dialect, rowsPerTable, fontSize, wrapLines, sidebarOpen, sidebarWidth, panelOpen, editorPct, splitPct, activeGroupId, groups, queryHistory]);

  const flashNotice = useCallback((msg: string, tone: 'neutral' | 'success' | 'danger' = 'neutral') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3200);
  }, []);

  const refreshCatalog = useCallback(() => {
    try {
      const snap = sqlWorkerClient.getCatalogSnapshot();
      const list = Array.isArray(snap?.tables) ? snap.tables : [];
      setCatalogSnapshot({
        databases: Array.isArray(snap?.databases) && snap.databases.length > 0 ? snap.databases : ['default'],
        tables: list,
        views: Array.isArray(snap?.views) ? snap.views : [],
        routines: Array.isArray(snap?.routines) ? snap.routines : [],
        triggers: Array.isArray(snap?.triggers) ? snap.triggers : [],
        version: snap?.version ?? Date.now(),
      });
      setTables(list);
      setExpandedTable((prev) => {
        if (prev && list.some((t: TableEntryDTO) => t.tableName === prev)) return prev;
        const preferred = list.find((t: TableEntryDTO) => t.tableName.toLowerCase() === 'orders') || list[list.length - 1];
        return preferred ? preferred.tableName : null;
      });
    } catch {}
  }, []);

  const installedExtensions = useMemo(
    () =>
      EXTENSION_CATALOG
        .filter((ext) => ext.category !== 'themes' && extStore.state.installed[ext.id]?.enabled)
        .map((ext) => ({ id: ext.id, name: ext.name, version: ext.version, category: ext.category })),
    [extStore.state.installed]
  );

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  // Debounced live SQL diagnostics (read-only AST check)
  const [diagnostics, setDiagnostics] = useState(() => analyzeSqlDiagnostics(activeTab.sql, dialect));
  useEffect(() => {
    const t = setTimeout(() => {
      setDiagnostics(analyzeSqlDiagnostics(activeTab.sql, dialect));
    }, 300);
    return () => clearTimeout(t);
  }, [activeTab.sql, dialect]);

  const errorCount = useMemo(() => diagnostics.filter((d) => d.severity === 'error').length, [diagnostics]);
  const warningCount = useMemo(() => diagnostics.filter((d) => d.severity === 'warning').length, [diagnostics]);

  const updateTabInGroup = useCallback(
    (groupId: 'left' | 'right', tabId: string, patch: Partial<StudioTabView>) => {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? { ...g, tabs: g.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)) }
            : g
        )
      );
    },
    []
  );

  const updateActiveTab = useCallback(
    (patch: Partial<StudioTabView>) => {
      updateTabInGroup(activeGroup.id, activeTab.id, patch);
    },
    [activeGroup.id, activeTab.id, updateTabInGroup]
  );

  const handleCdoFix = useCallback((action: CdoFixAction) => {
    if (action.kind === 'rewrite_sql') {
      setActiveView('editor');
      updateActiveTab({ sql: action.nextSql });
      flashNotice('Applied CDO fix (Ctrl+Z to undo).', 'success');
    } else if (action.kind === 'jump_line') {
      setActiveView('editor');
      flashNotice(`Check Line ${action.line}${action.col ? `, Col ${action.col}` : ''}.`);
    } else if (action.kind === 'open_explain') {
      setActiveView('editor');
      setPanelOpen(true);
      setResultTab('explain');
    } else if (action.kind === 'open_problems') {
      setActiveView('editor');
      setPanelOpen(true);
      setResultTab('problems');
    } else if (action.kind === 'navigate') {
      setActiveView(action.view);
    } else if (action.kind === 'open_copilot') {
      setCdoOpen(false);
      setCopilotPrefill(action.prompt);
      setIsCopilotOpen(true);
    } else if (action.kind === 'copy_text') {
      void navigator.clipboard?.writeText(action.text).catch(() => {});
      flashNotice('Copied to clipboard.', 'success');
    }
  }, [flashNotice, updateActiveTab]);

  const runQuery = useCallback(
    async (sqlOverride?: string, targetGroupId?: 'left' | 'right', targetTabId?: string) => {
      const gId = targetGroupId || activeGroup.id;
      const g = groups.find((x) => x.id === gId) || activeGroup;
      const tId = targetTabId || g.activeTabId;
      const tabObj = g.tabs.find((x) => x.id === tId) || g.tabs[0];
      const targetSql = (sqlOverride ?? tabObj.sql).trim();
      if (!targetSql) return;

      setIsRunning(true);
      setPanelOpen(true);
      setSortCol(null);
      if (resultTab === 'problems') setResultTab('data');

      const t0 = performance.now();
      try {
        const res = await sqlWorkerClient.execute(targetSql, dialect, { rowsPerTable });
        const elapsed = performance.now() - t0;
        if (res.ok) {
          updateTabInGroup(gId, tId, { result: res, error: null, execMs: elapsed, lastRunSql: tabObj.sql });
          setQueryHistory((prev) =>
            appendHistoryEntry(prev, { sql: targetSql, dialect, execMs: elapsed, rowCount: res.rowCount, ok: true })
          );
          refreshCatalog();
          setLogicalStages([]);
          setExplainLines([]);
          setLogicalReason(null);
        } else {
          updateTabInGroup(gId, tId, { result: null, error: res.message || 'Query execution failed.', execMs: elapsed, lastRunSql: tabObj.sql });
          setQueryHistory((prev) =>
            appendHistoryEntry(prev, { sql: targetSql, dialect, execMs: elapsed, rowCount: 0, ok: false })
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        updateTabInGroup(gId, tId, { result: null, error: msg, execMs: performance.now() - t0 });
      } finally {
        setIsRunning(false);
      }
    },
    [activeGroup, dialect, groups, refreshCatalog, resultTab, rowsPerTable, updateTabInGroup]
  );

  const openQueryInStudio = useCallback(
    (sql: string, title?: string, autoRun = true) => {
      const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const gId = activeGroup.id;
      setGroups((prev) =>
        prev.map((g) =>
          g.id === gId
            ? {
                ...g,
                activeTabId: id,
                tabs: [
                  ...g.tabs,
                  { id, title: title || `Query ${g.tabs.length + 1}.sql`, sql, result: null, error: null, execMs: null },
                ],
              }
            : g
        )
      );
      setActiveView('editor');
      setResultTab('data');
      if (autoRun) {
        setPanelOpen(true);
        setTimeout(() => runQuery(sql, gId, id), 25);
      }
    },
    [activeGroup.id, runQuery]
  );

  const handleNewTab = useCallback((groupId: 'left' | 'right') => {
    const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              activeTabId: id,
              tabs: [...g.tabs, { id, title: `Query ${g.tabs.length + 1}.sql`, sql: '', result: null, error: null, execMs: null }],
            }
          : g
      )
    );
    setActiveGroupId(groupId);
  }, []);

  const handleCloseTab = useCallback((groupId: 'left' | 'right', tabId: string) => {
    setGroups((prev) => {
      const g = prev.find((x) => x.id === groupId);
      if (!g) return prev;
      const nextTabs = g.tabs.filter((t) => t.id !== tabId);
      if (nextTabs.length === 0) {
        if (prev.length <= 1) return prev;
        const remaining = prev.filter((x) => x.id !== groupId);
        setActiveGroupId(remaining[0].id);
        return remaining;
      }
      const nextActive = g.activeTabId === tabId ? nextTabs[nextTabs.length - 1].id : g.activeTabId;
      return prev.map((x) => (x.id === groupId ? { ...x, tabs: nextTabs, activeTabId: nextActive } : x));
    });
  }, []);

  const handleCloseOthers = useCallback((groupId: 'left' | 'right', keepId: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? { ...g, activeTabId: keepId, tabs: g.tabs.filter((t) => t.id === keepId || t.pinned) }
          : g
      )
    );
  }, []);

  const handleCloseRight = useCallback((groupId: 'left' | 'right', fromId: string) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const ordered = [...g.tabs].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
        const idx = ordered.findIndex((t) => t.id === fromId);
        const kept = ordered.filter((t, i) => i <= idx || t.pinned);
        const nextActive = kept.some((t) => t.id === g.activeTabId) ? g.activeTabId : kept[kept.length - 1].id;
        return { ...g, tabs: kept, activeTabId: nextActive };
      })
    );
  }, []);

  const handleDuplicateTab = useCallback((groupId: 'left' | 'right', tabId: string) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const src = g.tabs.find((t) => t.id === tabId);
        if (!src) return g;
        const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        return {
          ...g,
          activeTabId: id,
          tabs: [...g.tabs, { ...src, id, pinned: false, title: `${src.title.replace(/\.sql$/i, '')} copy.sql` }],
        };
      })
    );
  }, []);

  const handleReorderTabs = useCallback((groupId: 'left' | 'right', fromId: string, toId: string) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const arr = [...g.tabs];
        const fromIdx = arr.findIndex((t) => t.id === fromId);
        const toIdx = arr.findIndex((t) => t.id === toId);
        if (fromIdx === -1 || toIdx === -1) return g;
        const [moved] = arr.splice(fromIdx, 1);
        arr.splice(toIdx, 0, moved);
        return { ...g, tabs: arr };
      })
    );
  }, []);

  const handleSplitRight = useCallback(() => {
    if (groups.length >= 2) {
      setActiveGroupId('right');
      return;
    }
    const copyId = `tab_${Date.now()}_r`;
    const copyTab: StudioTabView = {
      ...activeTab,
      id: copyId,
      pinned: false,
      title: activeTab.title,
    };
    setGroups((prev) => [...prev, { id: 'right', tabs: [copyTab], activeTabId: copyId }]);
    setActiveGroupId('right');
    if (typeof window !== 'undefined' && window.innerWidth < 1180) {
      setSidebarOpen(false);
    }
  }, [activeTab, groups.length]);

  const handleCloseSplitGroup = useCallback(() => {
    setGroups((prev) => prev.slice(0, 1));
    setActiveGroupId('left');
  }, []);

  // Lazy-compute Logical Steps & Explain Plan only when visible
  useEffect(() => {
    if (activeView !== 'editor') return;
    if (resultTab === 'steps' && stepperEnabled && activeTab.sql.trim() && logicalStages.length === 0 && !logicalReason) {
      let alive = true;
      runLogicalStepPipeline(activeTab.sql, async (stageSql) => {
        const exec = await sqlWorkerClient.execute(stageSql, dialect);
        if (!exec || !exec.ok) return { ok: false };
        return { ok: true, columns: exec.columns, rows: exec.rows, rowCount: exec.rowCount };
      }).then((out) => {
        if (!alive) return;
        if (out.ok) {
          setLogicalStages(out.stages);
          setLogicalIdx(0);
        } else {
          setLogicalReason(out.reason);
        }
      });
      return () => { alive = false; };
    }
    if (resultTab === 'explain' && activeTab.sql.trim() && explainLines.length === 0) {
      let alive = true;
      const clean = activeTab.sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;+$/, '');
      if (!clean) return;
      sqlWorkerClient.execute(`EXPLAIN QUERY PLAN ${clean};`, dialect).then((res) => {
        if (!alive) return;
        if (res.ok && res.rows) {
          setExplainLines(res.rows.map((r) => (Array.isArray(r) ? r.slice(0, 4).join('  |  ') : String(r))));
        } else {
          setExplainLines(['No physical plan available for this statement.']);
        }
      }).catch(() => {
        if (alive) setExplainLines(['Unable to inspect query plan.']);
      });
      return () => { alive = false; };
    }
  }, [activeView, resultTab, stepperEnabled, activeTab.sql, dialect, logicalStages.length, logicalReason, explainLines.length]);

  const openDisabledNotice = useCallback((name: string) => {
    flashNotice(`${name} is disabled — re-enable it in Extensions (Ctrl+Shift+X).`, 'neutral');
  }, [flashNotice]);

  // Global IDE keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.key === 'Escape' && zenMode) {
        setZenMode(false);
        return;
      }
      if (mod && key === 'k') {
        e.preventDefault();
        setQuickOpen((v) => ({ open: !v.open, mode: 'commands' }));
      } else if (mod && e.shiftKey && key === 'p') {
        e.preventDefault();
        setQuickOpen({ open: true, mode: 'commands' });
      } else if (mod && key === 'p') {
        e.preventDefault();
        setQuickOpen({ open: true, mode: 'files' });
      } else if (mod && e.shiftKey && key === 'x') {
        e.preventDefault();
        setActiveView('extensions');
      } else if (mod && key === 'i') {
        e.preventDefault();
        if (copilotEnabled) setIsCopilotOpen((v) => !v);
        else openDisabledNotice('AI Copilot');
      } else if (mod && e.key === '\\') {
        if (activeView === 'editor') {
          e.preventDefault();
          if (groups.length < 2) handleSplitRight();
          else handleCloseSplitGroup();
        }
      } else if (mod && e.altKey && key === 'z') {
        e.preventDefault();
        setZenMode((v) => !v);
      } else if (mod && key === 'j' && activeView === 'editor') {
        e.preventDefault();
        setPanelOpen((v) => !v);
      } else if (mod && key === 'b' && activeView === 'editor') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setFontSize((s) => Math.min(20, s + 1));
      } else if (mod && e.key === '-') {
        e.preventDefault();
        setFontSize((s) => Math.max(11, s - 1));
      } else if (activeView === 'editor' && (e.key === 'F5' || (mod && e.key === 'Enter'))) {
        if (!quickOpen.open && !isCopilotOpen && !isSettingsOpen && !isTranslateOpen && !isShareOpen) {
          e.preventDefault();
          runQuery();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, copilotEnabled, groups.length, handleCloseSplitGroup, handleSplitRight, isCopilotOpen, isSettingsOpen, isShareOpen, isTranslateOpen, openDisabledNotice, quickOpen.open, runQuery, zenMode]);

  const handleLoadWorld = async (world: StarterWorld) => {
    try {
      for (const tbl of world.tables) {
        await sqlWorkerClient.importTabular(tbl.tableName, tbl.columns, tbl.rows, 'default');
      }
      refreshCatalog();
      openQueryInStudio(world.sampleQuery, `${world.id}.sql`, true);
      flashNotice(`Loaded ${world.label} (${world.tables.length} tables)`, 'success');
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Could not load starter world', 'danger');
    }
  };

  const handleResetDatabase = async () => {
    try {
      await sqlWorkerClient.reset();
      refreshCatalog();
      setGroups([{ id: 'left', activeTabId: 'tab_1', tabs: [{ id: 'tab_1', title: 'Query 1.sql', sql: DEFAULT_STUDIO_SQL, result: null, error: null, execMs: null }] }]);
      setActiveGroupId('left');
      setLogicalStages([]);
      setExplainLines([]);
      setIsSettingsOpen(false);
      flashNotice('Database memory reset', 'success');
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Reset failed', 'danger');
    }
  };

  const handleConfirmDropTable = async () => {
    if (!tableToDrop || isDroppingTable) return;
    const { tableName, dbName } = tableToDrop;
    setIsDroppingTable(true);
    try {
      const ok = await sqlWorkerClient.dropUserTable(tableName, dbName || 'default');
      if (ok) {
        setExpandedTable((prev) => (prev === tableName ? null : prev));
        setLogicalStages([]);
        setExplainLines([]);
        refreshCatalog();
        flashNotice(`Deleted table "${tableName}"`, 'success');
      } else {
        flashNotice(`Table "${tableName}" could not be found`, 'danger');
      }
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : `Failed to delete "${tableName}"`, 'danger');
    } finally {
      setIsDroppingTable(false);
      setTableToDrop(null);
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    try {
      const parsedDatasets: ParsedTableDataset[] = [];
      for (const file of files) {
        const ext = file.name.split('.').pop()?.toLowerCase();
        if (ext === 'sqlite' || ext === 'db' || ext === 'sqlite3') {
          const buf = new Uint8Array(await file.arrayBuffer());
          if (isSQLiteBinary(buf)) {
            await sqlWorkerClient.importSqliteBinary(buf);
            refreshCatalog();
            flashNotice(`Loaded SQLite database "${file.name}"`, 'success');
          }
          continue;
        }
        if (ext === 'csv' || ext === 'tsv' || ext === 'json') {
          parsedDatasets.push(parseTabularFile(file.name, await file.text()));
          continue;
        }
        openQueryInStudio(await file.text(), file.name, false);
      }
      if (parsedDatasets.length > 0) {
        for (const ds of parsedDatasets) {
          const batches = chunkRows(ds.rows, 250);
          await sqlWorkerClient.importTabular(ds.tableName, ds.columns, batches[0] || [], 'default');
          for (let i = 1; i < batches.length; i++) {
            const colNames = ds.columns.map((c) => `"${c.name.replace(/"/g, '""')}"`).join(', ');
            const vals = batches[i]
              .map((row) => `(${ds.columns.map((_, ci) => {
                const v = row[ci];
                if (v === null || v === undefined) return 'NULL';
                return typeof v === 'number' && Number.isFinite(v) ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
              }).join(', ')})`)
              .join(', ');
            await sqlWorkerClient.execute(`INSERT INTO "${ds.tableName}" (${colNames}) VALUES ${vals};`, dialect);
          }
        }
        const fks = detectForeignKeys(parsedDatasets);
        refreshCatalog();
        const sql = fks[0]
          ? `SELECT *\nFROM "${fks[0].fromTable}" a\nJOIN "${fks[0].toTable}" b ON a."${fks[0].fromColumn}" = b."${fks[0].toColumn}"\nLIMIT 50;`
          : `SELECT * FROM "${parsedDatasets[0].tableName}" LIMIT 50;`;
        openQueryInStudio(sql, `${parsedDatasets[0].tableName}.sql`, true);
        flashNotice(`Imported ${parsedDatasets.length} table${parsedDatasets.length === 1 ? '' : 's'}`, 'success');
      }
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'File import failed', 'danger');
    }
  };

  const handleExportPro = async (format: 'md' | 'sql' | 'jsonl' | 'html') => {
    if (!activeTab.result) return;
    const mod = await import('../../extensions/packs/exportPack');
    const cols = activeTab.result.columns;
    const rows = activeTab.result.rows;
    const base = activeTab.title.replace(/\.sql$/i, '') || 'results';
    if (format === 'md') {
      mod.downloadTextFile(`${base}.md`, mod.formatAsMarkdown(cols, rows), 'text/markdown');
    } else if (format === 'sql') {
      mod.downloadTextFile(`${base}_inserts.sql`, mod.formatAsSqlInserts(cols, rows, base), 'text/sql');
    } else if (format === 'jsonl') {
      mod.downloadTextFile(`${base}.jsonl`, mod.formatAsJsonLines(cols, rows), 'application/x-ndjson');
    } else {
      mod.downloadTextFile(`${base}.html`, mod.formatAsHtmlReport(cols, rows, activeTab.title), 'text/html');
    }
    flashNotice(`Exported ${base}.${format}`, 'success');
  };

  const handleSidebarResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      setSidebarWidth(Math.max(184, Math.min(420, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSplitResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = splitContainerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      setSplitPct(Math.max(25, Math.min(75, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = mainRef.current?.getBoundingClientRect();
    if (!rect) return;
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      setEditorPct(Math.max(22, Math.min(74, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resultCols = useMemo(() => activeTab.result?.columns || [], [activeTab.result]);
  const rawRows = useMemo(() => activeTab.result?.rows || [], [activeTab.result]);

  const numericMaxByCol = useMemo(() => {
    const map: Record<number, number> = {};
    if (!sparklinesOn || rawRows.length === 0) return map;
    resultCols.forEach((col, i) => {
      if (col.toLowerCase().endsWith('id')) return;
      const sample = rawRows.slice(0, 20).map((r) => r[i]).filter((v) => v !== null && v !== undefined);
      if (sample.length > 0 && sample.every((v) => typeof v !== 'boolean' && Number.isFinite(Number(v)))) {
        map[i] = Math.max(...rawRows.map((r) => Math.abs(Number(r[i]) || 0)), 1);
      }
    });
    return map;
  }, [sparklinesOn, resultCols, rawRows]);

  const displayRows = useMemo(() => {
    const q = rowFilter.trim().toLowerCase();
    const base = q
      ? rawRows.filter((row) => row.some((cell) => String(cell ?? '').toLowerCase().includes(q)))
      : rawRows;
    if (sortCol === null) return base;
    return [...base].sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      const na = Number(va);
      const nb = Number(vb);
      const cmp =
        va !== null && vb !== null && Number.isFinite(na) && Number.isFinite(nb)
          ? na - nb
          : String(va ?? '').localeCompare(String(vb ?? ''));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rawRows, rowFilter, sortCol, sortDir]);

  const handleCopyCsv = useCallback(() => {
    if (!resultCols.length || !displayRows.length) return;
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [resultCols.map(esc).join(','), ...displayRows.map((r) => r.map(esc).join(','))].join('\n');
    navigator.clipboard?.writeText(csv);
    flashNotice(`Copied ${displayRows.length} rows as CSV`, 'success');
  }, [resultCols, displayRows, flashNotice]);

  const summaryLine = useMemo(() => summarizeResultStory(resultCols, rawRows), [resultCols, rawRows]);

  const schemaMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const t of tables) map[t.tableName] = t.columns.map((c) => c.name);
    return map;
  }, [tables]);

  const tableNames = useMemo(() => tables.map((t) => t.tableName), [tables]);

  const syntaxColors = useMemo(
    () => ({
      keyword: effectiveTheme.tokens.synKeyword,
      fn: effectiveTheme.tokens.synFn,
      string: effectiveTheme.tokens.synString,
      number: effectiveTheme.tokens.synNumber,
      operator: effectiveTheme.tokens.synOperator,
      comment: effectiveTheme.tokens.synComment,
    }),
    [effectiveTheme.tokens]
  );

  const quickOpenItems = useMemo<QuickOpenItem[]>(() => {
    const list: QuickOpenItem[] = [];
    // Open tabs
    groups.forEach((g) =>
      g.tabs.forEach((t) => {
        list.push({
          id: `tab:${g.id}:${t.id}`,
          label: t.title,
          detail: g.id === 'right' ? 'Right split pane' : 'Active workspace tab',
          badge: 'Tab',
          kind: 'tab',
          action: () => {
            setActiveView('editor');
            setActiveGroupId(g.id);
            setGroups((prev) => prev.map((x) => (x.id === g.id ? { ...x, activeTabId: t.id } : x)));
          },
        });
      })
    );
    // Tables
    tables.forEach((t) => {
      list.push({
        id: `tbl:${t.tableName}`,
        label: t.tableName,
        detail: `${t.columns.length} columns`,
        badge: 'Table',
        kind: 'table',
        action: () => openQueryInStudio(`SELECT * FROM "${t.tableName}" LIMIT 50;`, `${t.tableName}.sql`, true),
      });
    });
    // History
    queryHistory.slice(0, 15).forEach((h) => {
      list.push({
        id: `hist:${h.id}`,
        label: h.sql.replace(/\s+/g, ' ').slice(0, 64),
        detail: `${h.dialect} · ${h.rowCount} rows`,
        badge: 'History',
        kind: 'history',
        action: () => openQueryInStudio(h.sql, 'history.sql', false),
      });
    });
    // Snippets
    [...snippets.map((s) => ({ id: s.id, name: s.name, sql: s.sql })), ...proSnippets.map((p) => ({ id: p.id, name: p.name, sql: p.sql }))].forEach((s) => {
      list.push({
        id: `snip:${s.id}`,
        label: s.name,
        badge: 'Snippet',
        kind: 'snippet',
        action: () => openQueryInStudio(s.sql, `${s.name.slice(0, 20).toLowerCase().replace(/\s+/g, '_')}.sql`, false),
      });
    });
    // Commands
    list.push(
      { id: 'cmd:editor', label: 'Go to SQL Studio', badge: 'View', kind: 'command', action: () => setActiveView('editor') },
      ...(notebookEnabled ? [{ id: 'cmd:notebook', label: 'Open Jupyter SQL Notebooks (.sqlnb)', badge: 'Notebook', kind: 'command' as const, action: () => setActiveView('notebook') }] : []),
      ...(mlStudioEnabled ? [{ id: 'cmd:ml', label: 'Open ML & Deep Learning Canvas', badge: 'ML', kind: 'command' as const, action: () => setActiveView('ml') }] : []),
      { id: 'cmd:ext', label: 'Open Extensions & Theme Marketplace', badge: 'Ctrl+Shift+X', kind: 'command', action: () => { setExtInitialFilter('all'); setActiveView('extensions'); } },
      { id: 'cmd:themes', label: 'Browse Color Themes', badge: 'Store', kind: 'command', action: () => { setExtInitialFilter('themes'); setActiveView('extensions'); } },
      ...(erdEnabled ? [{ id: 'cmd:erd', label: 'Go to Schema Diagram (ERD)', badge: 'View', kind: 'command' as const, action: () => setActiveView('erd') }] : []),
      ...(arenaEnabled ? [{ id: 'cmd:arena', label: 'Go to SQL Challenge Arena', badge: 'Arena', kind: 'command' as const, action: () => { setArenaInitialTab('practice'); setActiveView('challenges'); } }] : []),
      ...(arenaEnabled ? [{ id: 'cmd:pvp', label: 'Open Friend PvP Duel Arena', badge: 'Arena', kind: 'command' as const, action: () => { setArenaInitialTab('pvp'); setActiveView('challenges'); } }] : []),
      ...(noirEnabled ? [{ id: 'cmd:noir', label: 'Go to SQL Noir Case Files', badge: 'Cases', kind: 'command' as const, action: () => setActiveView('detective') }] : []),
      ...(dictEnabled ? [{ id: 'cmd:dict', label: 'Go to SQL Dictionary & Reference', badge: 'Docs', kind: 'command' as const, action: () => setActiveView('dictionary') }] : []),
      ...(dataEnabled ? [{ id: 'cmd:data', label: 'Go to Data, Starter Worlds & Snapshots', badge: 'Data', kind: 'command' as const, action: () => setActiveView('data') }] : []),
      { id: 'cmd:run', label: 'Run Query', badge: 'F5', kind: 'command', action: () => { setActiveView('editor'); runQuery(); } },
      { id: 'cmd:split', label: groups.length < 2 ? 'Split Editor Right' : 'Close Split Editor', badge: 'Ctrl+\\', kind: 'command', action: () => { setActiveView('editor'); if (groups.length < 2) handleSplitRight(); else handleCloseSplitGroup(); } },
      { id: 'cmd:format', label: 'Format SQL Document', badge: 'Shift+Alt+F', kind: 'command', action: () => updateActiveTab({ sql: formatSql(activeTab.sql) }) },
      { id: 'cmd:zen', label: zenMode ? 'Exit Zen Mode' : 'Enter Zen Mode', badge: 'Ctrl+Alt+Z', kind: 'command', action: () => setZenMode((v) => !v) },
      { id: 'cmd:sidebar', label: sidebarOpen ? 'Hide Explorer Sidebar' : 'Show Explorer Sidebar', badge: 'Ctrl+B', kind: 'command', action: () => setSidebarOpen((v) => !v) },
      { id: 'cmd:panel', label: panelOpen ? 'Hide Results Panel' : 'Show Results Panel', badge: 'Ctrl+J', kind: 'command', action: () => setPanelOpen((v) => !v) },
      { id: 'cmd:problems', label: 'Show SQL Problems & Diagnostics', badge: `${errorCount}E`, kind: 'command', action: () => { setActiveView('editor'); setPanelOpen(true); setResultTab('problems'); } },
      ...(copilotEnabled ? [{ id: 'cmd:copilot', label: 'Open AI Copilot Drawer', badge: 'Ctrl+I', kind: 'command' as const, action: () => setIsCopilotOpen(true) }] : []),
      ...(translatorEnabled ? [{ id: 'cmd:trans', label: 'Translate SQL Dialect', badge: dialect, kind: 'command' as const, action: () => setIsTranslateOpen(true) }] : []),
      { id: 'cmd:share', label: 'Share Query Link', badge: 'URL', kind: 'command', action: () => setIsShareOpen(true) },
      { id: 'cmd:import', label: 'Import CSV / TSV / JSON / SQLite', badge: 'Local', kind: 'command', action: () => fileInputRef.current?.click() },
      { id: 'cmd:account', label: 'Open Account & Profile', badge: 'Local', kind: 'command', action: () => { setSettingsSection('account'); setIsSettingsOpen(true); } },
      { id: 'cmd:cookies', label: 'Cookies & Storage Privacy', badge: 'Legal', kind: 'command', action: () => { setSettingsSection('cookies'); setIsSettingsOpen(true); } },
      { id: 'cmd:legal', label: 'Terms, License & Attribution', badge: 'Legal', kind: 'command', action: () => { setSettingsSection('legal'); setIsSettingsOpen(true); } },
      { id: 'cmd:team', label: 'Join the Team & Roadmap', badge: 'OSS', kind: 'command', action: () => { setSettingsSection('team'); setIsSettingsOpen(true); } },
      { id: 'cmd:settings', label: 'Open Settings & Preferences', badge: 'Config', kind: 'command', action: () => { setSettingsSection('general'); setIsSettingsOpen(true); } },
      { id: 'cmd:theme', label: `Switch to ${studioTheme === 'dark' ? 'Light' : 'Dark'} Base Theme`, badge: 'Theme', kind: 'command', action: () => extStore.setActiveThemeId(studioTheme === 'dark' ? 'exnihilo.theme-clean-light' : 'exnihilo.theme-calm-dark') },
      ...(snowfallInstalled ? [{ id: 'cmd:snow', label: snowfallOn ? 'Disable Interactive Snowfall' : 'Enable Interactive Snowfall', badge: 'Ambient', kind: 'command' as const, action: toggleSnowfall }] : []),
      ...(cdoInstalled ? [{ id: 'cmd:cdo', label: cdoOpen ? 'Close CDO Debugging Duck' : 'Open CDO Debugging Duck (Ctrl+Shift+D)', badge: 'CDO', kind: 'command' as const, action: () => setCdoOpen((v) => !v) }] : []),
      { id: 'cmd:classic', label: 'Switch to Classic Windows 95 Desktop', badge: 'Legacy', kind: 'command', action: () => onSwitchToClassic() }
    );
    return list;
  }, [activeTab.sql, arenaEnabled, copilotEnabled, dataEnabled, dialect, dictEnabled, erdEnabled, errorCount, extStore, groups, handleCloseSplitGroup, handleSplitRight, mlStudioEnabled, noirEnabled, notebookEnabled, onSwitchToClassic, openQueryInStudio, panelOpen, proSnippets, queryHistory, runQuery, sidebarOpen, snippets, snowfallInstalled, snowfallOn, studioTheme, tables, toggleSnowfall, translatorEnabled, updateActiveTab, zenMode]);

  const resultTabItems = useMemo(
    () => [
      { id: 'data', label: 'Data' },
      { id: 'chart', label: 'Chart' },
      ...(stepperEnabled ? [{ id: 'steps', label: 'Steps' }] : []),
      { id: 'explain', label: 'Explain' },
      { id: 'problems', label: errorCount > 0 ? `Problems (${errorCount})` : warningCount > 0 ? `Problems (${warningCount})` : 'Problems' },
    ],
    [errorCount, stepperEnabled, warningCount]
  );

  const viewLabel =
    activeView === 'editor'
      ? 'Workspace'
      : activeView === 'notebook'
        ? 'SQL Notebooks'
        : activeView === 'ml'
          ? 'ML Canvas'
          : activeView === 'erd'
          ? 'Schema Diagram'
          : activeView === 'challenges'
            ? 'Challenge Arena'
            : activeView === 'detective'
              ? 'Case Files'
              : activeView === 'dictionary'
                ? 'SQL Dictionary'
                : activeView === 'extensions'
                  ? 'Extensions'
                  : 'Data & Worlds';

  // Click-and-drag horizontal scroll for any overflowing Studio result/data table
  useEffect(() => {
    const root = studioRootRef.current;
    if (!root) return;
    let scroller: HTMLElement | null = null;
    let startX = 0;
    let startLeft = 0;
    let dragged = false;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('button, a, input, select, textarea, [role="button"]')) return;
      const wrap = target.closest('.ex-table-scroll, .ex-table-wrap, .ex-table-scroll-x') as HTMLElement | null;
      if (!wrap || wrap.scrollWidth <= wrap.clientWidth + 2) return;
      scroller = wrap;
      startX = e.clientX;
      startLeft = wrap.scrollLeft;
      dragged = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!scroller) return;
      const dx = e.clientX - startX;
      if (!dragged && Math.abs(dx) > 5) {
        dragged = true;
        scroller.classList.add('is-dragging-scroll');
      }
      if (dragged) {
        e.preventDefault();
        scroller.scrollLeft = startLeft - dx;
      }
    };

    const endDrag = () => {
      if (!scroller) return;
      scroller.classList.remove('is-dragging-scroll');
      const didDrag = dragged;
      scroller = null;
      dragged = false;
      if (didDrag) {
        const suppressClick = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        root.addEventListener('click', suppressClick, { capture: true, once: true });
        window.setTimeout(() => root.removeEventListener('click', suppressClick, { capture: true }), 0);
      }
    };

    root.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', endDrag);
    return () => {
      root.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', endDrag);
    };
  }, []);

  return (
    <div
      ref={studioRootRef}
      className={`ex-studio ${glassPolishOn ? 'ex-glass-polish' : ''} ${zenMode ? 'is-zen' : ''}`.trim()}
      data-studio-theme={studioTheme}
      style={themeStyle}
      onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDraggingFile(false); }}
      onDrop={(e) => { e.preventDefault(); setIsDraggingFile(false); handleFiles(e.dataTransfer.files); }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".csv,.tsv,.json,.sql,.sqlite,.db,.sqlite3"
        style={{ display: 'none' }}
        onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
      />

      {isDraggingFile && (
        <div className="ex-drop-overlay">
          <DownloadPngIcon size={24} color="var(--ex-info)" />
          <span>Drop CSV, TSV, JSON, SQL, or SQLite files to import locally</span>
        </div>
      )}

      {/* ── Unified 48px Top Bar ──────────────────────────────────────────── */}
      {!zenMode && (
        <header className="ex-topbar">
          <div className="ex-brand">
            <button
              type="button"
              className="ex-brand-trigger"
              onClick={() => {
                if (activeView === 'editor') setSidebarOpen((v) => !v);
                else setActiveView('editor');
              }}
              title={activeView === 'editor' ? 'Toggle Explorer sidebar (Ctrl+B)' : 'Return to SQL Studio'}
              aria-label={activeView === 'editor' ? 'Toggle Explorer sidebar' : 'Return to SQL Studio'}
            >
              <ExNihiloLogo size={22} showText={false} />
              <span className="ex-brand-wordmark">ExNihilo</span>
            </button>
            <span className="ex-crumb">
              {activeView === 'editor' ? (
                <>
                  <span>Workspace</span>
                  <span className="ex-crumb-sep">/</span>
                  <strong>default</strong>
                </>
              ) : (
                <strong>{viewLabel}</strong>
              )}
            </span>
            <StudioDropdown<Dialect>
              compact
              tone="accent"
              ariaLabel="SQL Dialect"
              value={dialect}
              options={DIALECT_OPTIONS}
              onChange={(d) => { setDialect(d); flashNotice(`Dialect set to ${d}`); }}
            />
          </div>

          {commandCenterOn && (
            <button
              type="button"
              className="ex-command-center"
              onClick={() => setQuickOpen({ open: true, mode: 'files' })}
              aria-label="Open Quick Search"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <span>Search tables, queries, commands…</span>
              <span className="ex-kbd">⌘P</span>
            </button>
          )}

          <div className="ex-topbar-actions">
            {activeView === 'editor' && (
              <>
                {translatorEnabled && (
                  <StudioButton variant="ghost" className="ex-topbar-btn" onClick={() => setIsTranslateOpen(true)}>
                    Translate
                  </StudioButton>
                )}
                <StudioButton variant="ghost" className="ex-topbar-btn" onClick={() => setIsShareOpen(true)}>
                  Share
                </StudioButton>
              </>
            )}
            <StudioButton
              variant="secondary"
              className="ex-topbar-btn"
              aria-label="Command palette"
              onClick={() => setQuickOpen({ open: true, mode: 'commands' })}
            >
              <span>⌘K</span>
            </StudioButton>
            {copilotEnabled && (
              <StudioButton variant="secondary" className="ex-topbar-btn" onClick={() => setIsCopilotOpen(true)}>
                <span>Copilot</span>
              </StudioButton>
            )}
            {activeView === 'editor' && (
              <StudioButton
                variant="primary"
                className="ex-topbar-btn ex-run-btn"
                onClick={() => runQuery()}
                disabled={isRunning}
              >
                {studioTheme === 'light' && <RunTriangleIcon size={10} color="currentColor" />}
                <span>{isRunning ? 'Running…' : 'Run'}</span>
              </StudioButton>
            )}
          </div>
        </header>
      )}

      {/* ── Main Shell: 48px Activity Rail + Active Screen ────────────────── */}
      <div className="ex-workspace">
        {!zenMode && (
          <nav className="ex-rail" aria-label="Workspace navigation">
            <div className="ex-rail-group">
              <StudioRailItem active={activeView === 'editor'} label="SQL Studio" onClick={() => setActiveView('editor')}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="4 17 10 11 4 5" />
                  <line x1="12" y1="19" x2="20" y2="19" />
                </svg>
              </StudioRailItem>
              {notebookEnabled && (
                <StudioRailItem
                  active={activeView === 'notebook'}
                  label="SQL Notebooks (Jupyter Mode)"
                  onClick={() => setActiveView('notebook')}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="3" width="16" height="18" rx="2" />
                    <rect x="7" y="6.5" width="10" height="4.5" rx="1" />
                    <rect x="7" y="13.5" width="10" height="4.5" rx="1" />
                  </svg>
                </StudioRailItem>
              )}
              {mlStudioEnabled && (
                <StudioRailItem
                  active={activeView === 'ml'}
                  label="ML & Deep Learning Canvas"
                  onClick={() => setActiveView('ml')}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="5.5" cy="12" r="2.2" />
                    <circle cx="18.5" cy="6" r="2.2" />
                    <circle cx="18.5" cy="18" r="2.2" />
                    <line x1="7.6" y1="11" x2="16.4" y2="6.9" />
                    <line x1="7.6" y1="13" x2="16.4" y2="17.1" />
                  </svg>
                </StudioRailItem>
              )}
              {erdEnabled && (
                <StudioRailItem active={activeView === 'erd'} label="Schema Diagram (ERD)" onClick={() => setActiveView('erd')}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="6" height="6" rx="1" />
                    <rect x="15" y="15" width="6" height="6" rx="1" />
                    <rect x="15" y="3" width="6" height="6" rx="1" />
                    <path d="M9 6h6" />
                    <path d="M6 9v6a3 3 0 0 0 3 3h6" />
                  </svg>
                </StudioRailItem>
              )}
              {arenaEnabled && (
                <StudioRailItem active={activeView === 'challenges'} label="Challenge Arena · Interview · PvP" onClick={() => setActiveView('challenges')}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                    <path d="M4 22h16" />
                    <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                    <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                    <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                  </svg>
                </StudioRailItem>
              )}
              {noirEnabled && (
                <StudioRailItem active={activeView === 'detective'} label="SQL Noir Case Files" onClick={() => setActiveView('detective')}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </StudioRailItem>
              )}
              {dictEnabled && (
                <StudioRailItem active={activeView === 'dictionary'} label="SQL Dictionary" onClick={() => setActiveView('dictionary')}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                  </svg>
                </StudioRailItem>
              )}
              {dataEnabled && (
                <StudioRailItem active={activeView === 'data'} label="Data, Starter Worlds & Snapshots" onClick={() => setActiveView('data')}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <ellipse cx="12" cy="5" rx="9" ry="3" />
                    <path d="M3 5v14a9 3 0 0 0 18 0V5" />
                    <path d="M3 12a9 3 0 0 0 18 0" />
                  </svg>
                </StudioRailItem>
              )}
              <StudioRailItem
                active={activeView === 'extensions'}
                label="Extensions & Themes (Ctrl+Shift+X)"
                onClick={() => { setExtInitialFilter('all'); setActiveView('extensions'); }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1.2" />
                  <rect x="14" y="3" width="7" height="7" rx="1.2" />
                  <rect x="3" y="14" width="7" height="7" rx="1.2" />
                  <rect x="14" y="14" width="7" height="7" rx="1.2" />
                </svg>
              </StudioRailItem>
            </div>

            <div className="ex-rail-group">
              {copilotEnabled && (
                <StudioRailItem active={isCopilotOpen} label="AI Copilot (Ctrl+I)" onClick={() => setIsCopilotOpen(true)}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                  </svg>
                </StudioRailItem>
              )}
              <StudioRailItem
                active={isSettingsOpen && settingsSection === 'account'}
                label="Account & Profile"
                onClick={() => { setSettingsSection('account'); setIsSettingsOpen(true); }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </StudioRailItem>
              <StudioRailItem
                active={isSettingsOpen && settingsSection !== 'account'}
                label="Settings & Preferences"
                onClick={() => { setSettingsSection('general'); setIsSettingsOpen(true); }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
              </StudioRailItem>
            </div>
          </nav>
        )}

        {/* Active View Content */}
        {activeView === 'notebook' && notebookEnabled ? (
          <StudioNotebookView
            dialect={dialect}
            rowsPerTable={rowsPerTable}
            schemaTables={schemaMap}
            tableNames={tableNames}
            tables={tables}
            studioTheme={studioTheme}
            activeThemeId={extStore.state.activeThemeId}
            syntaxColors={syntaxColors}
            fontSize={fontSize}
            wrapLines={wrapLines}
            onRefreshCatalog={refreshCatalog}
            onRecordHistory={(sql, res) =>
              setQueryHistory((prev) =>
                appendHistoryEntry(prev, {
                  sql,
                  dialect,
                  execMs: res.executionTimeMs,
                  rowCount: res.rowCount,
                  ok: true,
                })
              )
            }
            onOpenInStudio={(sql, title) => openQueryInStudio(sql, title, false)}
            onNotice={flashNotice}
          />
        ) : activeView === 'ml' && mlStudioEnabled ? (
          <React.Suspense
            fallback={
              <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: 'var(--ex-text-muted)', fontSize: 13 }}>
                Loading ML &amp; Deep Learning Canvas…
              </div>
            }
          >
            <LazyStudioMLView
              tables={tables}
              studioTheme={studioTheme}
              activeThemeId={extStore.state.activeThemeId}
              onRefreshCatalog={refreshCatalog}
              onNotice={flashNotice}
            />
          </React.Suspense>
        ) : activeView === 'erd' ? (
          <StudioErdView
            catalogSnapshot={catalogSnapshot}
            onOpenQueryInStudio={(sql, title) => openQueryInStudio(sql, title, true)}
            onLoadSampleSchema={() => handleLoadWorld(STARTER_WORLDS[0])}
          />
        ) : activeView === 'challenges' ? (
          <StudioChallengesView
            studioTheme={studioTheme}
            dialect={dialect}
            initialTab={arenaInitialTab}
            onOpenInStudio={(sql, title) => openQueryInStudio(sql, title, false)}
            onNotice={(msg) => flashNotice(msg, 'success')}
          />
        ) : activeView === 'detective' ? (
          <StudioDetectiveView />
        ) : activeView === 'dictionary' ? (
          <StudioDictionaryView onTryInStudio={(sql, title) => openQueryInStudio(sql, title, true)} />
        ) : activeView === 'data' ? (
          <StudioDataView
            tables={tables}
            extraWorlds={extraWorlds}
            onLoadWorld={handleLoadWorld}
            onTriggerImport={() => fileInputRef.current?.click()}
            onQueryTable={(name) => openQueryInStudio(`SELECT * FROM "${name}" LIMIT 50;`, `${name}.sql`, true)}
            onDropTable={setTableToDrop}
            onRefreshCatalog={refreshCatalog}
            onNotice={(msg) => flashNotice(msg, 'success')}
          />
        ) : activeView === 'extensions' ? (
          <StudioExtensionsView
            installedMap={extStore.state.installed}
            activeThemeId={extStore.state.activeThemeId}
            previewThemeId={extStore.previewThemeId}
            customThemes={extStore.state.customThemes}
            initialFilter={extInitialFilter}
            onPreviewTheme={extStore.setPreviewThemeId}
            onActivateTheme={extStore.setActiveThemeId}
            onInstall={extStore.installExtension}
            onUninstall={(id) => { extStore.uninstallExtension(id); }}
            onToggleEnabled={extStore.setExtensionEnabled}
            onImportCustomTheme={extStore.installCustomTheme}
            onOpenExtension={(id) => {
              if (id === 'exnihilo.ml-studio') setActiveView('ml');
              else if (id === 'exnihilo.notebook') setActiveView('notebook');
              else if (id === 'exnihilo.erd') setActiveView('erd');
              else if (id === 'exnihilo.arena') { setArenaInitialTab('practice'); setActiveView('challenges'); }
              else if (id === 'exnihilo.noir') setActiveView('detective');
              else if (id === 'exnihilo.dictionary') setActiveView('dictionary');
              else if (id === 'exnihilo.data-worlds') setActiveView('data');
              else if (id === 'exnihilo.copilot') setIsCopilotOpen(true);
              else if (id === 'exnihilo.translator') setIsTranslateOpen(true);
              else if (id === 'exnihilo.cdo-duck') setCdoOpen(true);
              else if (id === 'exnihilo.stepper') { setActiveView('editor'); setPanelOpen(true); setResultTab('steps'); }
            }}
            onNotice={flashNotice}
          />
        ) : (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', overflow: 'hidden' }}>
            {!zenMode && sidebarOpen && (
              <>
                <ExplorerPanel
                  width={sidebarWidth}
                  catalogSnapshot={catalogSnapshot}
                  tables={tables}
                  installedExtensions={installedExtensions}
                  expandedTable={expandedTable}
                  onToggleTable={setExpandedTable}
                  onRefreshCatalog={async () => {
                    await sqlWorkerClient.getCatalog();
                    refreshCatalog();
                  }}
                  onQueryTable={(name) => {
                    const q = `SELECT * FROM "${name}" LIMIT 50;`;
                    updateActiveTab({ sql: q });
                    runQuery(q);
                  }}
                  onQuerySql={(sql, title, autoRun) => openQueryInStudio(sql, title, Boolean(autoRun))}
                  onCreateSchema={async (dbName) => {
                    const ok = await sqlWorkerClient.createUserDatabase(dbName);
                    if (ok) {
                      refreshCatalog();
                      flashNotice(`Created schema "${dbName}"`, 'success');
                    } else {
                      flashNotice(`Could not create schema "${dbName}"`, 'danger');
                    }
                  }}
                  onDropSchema={async (dbName) => {
                    const ok = await sqlWorkerClient.dropUserDatabase(dbName);
                    if (ok) {
                      refreshCatalog();
                      flashNotice(`Dropped schema "${dbName}"`, 'success');
                    } else {
                      flashNotice(`Could not drop schema "${dbName}"`, 'danger');
                    }
                  }}
                  onDropTable={setTableToDrop}
                  onDropView={(v) => {
                    runQuery(`DROP VIEW IF EXISTS "${v.viewName}";`);
                  }}
                  onTriggerImport={() => fileInputRef.current?.click()}
                  onOpenWorkspaceFile={(entry, content) => {
                    openQueryInStudio(content, entry.name, false);
                  }}
                  onOpenExtensions={() => { setExtInitialFilter('installed'); setActiveView('extensions'); }}
                  onNotice={(msg) => flashNotice(msg, 'success')}
                  onOpenErd={() => setActiveView('erd')}
                  erdEnabled={erdEnabled}
                  history={queryHistory}
                  onOpenHistoryQuery={(h, autoRun) => openQueryInStudio(h.sql, 'history.sql', autoRun)}
                  onTogglePinHistory={(id) =>
                    setQueryHistory((prev) => prev.map((h) => (h.id === id ? { ...h, pinned: !h.pinned } : h)))
                  }
                  onClearHistory={() => setQueryHistory((prev) => prev.filter((h) => h.pinned))}
                  snippets={snippets}
                  proSnippets={proSnippets}
                  onOpenSnippet={(sql, title) => openQueryInStudio(sql, title, false)}
                  onOpenMarketplaceSnippets={() => { setExtInitialFilter('all'); setActiveView('extensions'); }}
                />
                <div
                  className="ex-sidebar-resizer"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize explorer sidebar"
                  title="Drag to resize · Double-click to reset"
                  onMouseDown={handleSidebarResizeMouseDown}
                  onDoubleClick={() => setSidebarWidth(256)}
                />
              </>
            )}

            <main ref={mainRef} className="ex-main">
              {zenMode && (
                <button type="button" className="ex-zen-exit" onClick={() => setZenMode(false)}>
                  Exit Zen Mode (Esc)
                </button>
              )}

              <section
                ref={splitContainerRef}
                className={`ex-editor-pane ex-split-container ${groups.length > 1 ? 'is-split' : ''}`.trim()}
                style={{ height: !zenMode && panelOpen ? `${editorPct}%` : '100%' }}
              >
                {groups.map((g, gi) => (
                  <React.Fragment key={g.id}>
                    {gi === 1 && (
                      <div
                        className="ex-split-divider"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="Resize split editors"
                        onMouseDown={handleSplitResizeMouseDown}
                        onDoubleClick={() => setSplitPct(50)}
                      />
                    )}
                    <div
                      className="ex-split-pane"
                      style={groups.length > 1 ? { width: gi === 0 ? `${splitPct}%` : `${100 - splitPct}%` } : { width: '100%' }}
                    >
                      <EditorGroup
                        groupId={g.id}
                        isActiveGroup={g.id === activeGroup.id}
                        isSplit={groups.length > 1}
                        tabs={g.tabs}
                        activeTabId={g.activeTabId}
                        dialect={dialect}
                        schemaTables={schemaMap}
                        tableNames={tableNames}
                        studioTheme={studioTheme}
                        syntaxColors={syntaxColors}
                        fontSize={fontSize}
                        wrapLines={wrapLines}
                        focusDimmer={focusDimmerOn}
                        codeLens={codeLensOn}
                        isRunning={isRunning}
                        jumpTarget={jumpTarget}
                        errorLocation={
                          g.id === activeGroup.id && diagnostics[0]?.severity === 'error'
                            ? { line: diagnostics[0].line, col: diagnostics[0].col, message: diagnostics[0].message }
                            : null
                        }
                        onFocusGroup={() => setActiveGroupId(g.id)}
                        onSelectTab={(tabId) => {
                          setActiveGroupId(g.id);
                          setGroups((prev) => prev.map((x) => (x.id === g.id ? { ...x, activeTabId: tabId } : x)));
                        }}
                        onNewTab={() => handleNewTab(g.id)}
                        onCloseTab={(tabId) => handleCloseTab(g.id, tabId)}
                        onCloseOthers={(tabId) => handleCloseOthers(g.id, tabId)}
                        onCloseRight={(tabId) => handleCloseRight(g.id, tabId)}
                        onRenameTab={(tabId, title) => updateTabInGroup(g.id, tabId, { title })}
                        onTogglePinTab={(tabId) => {
                          const found = g.tabs.find((t) => t.id === tabId);
                          updateTabInGroup(g.id, tabId, { pinned: !found?.pinned });
                        }}
                        onDuplicateTab={(tabId) => handleDuplicateTab(g.id, tabId)}
                        onReorderTabs={(fromId, toId) => handleReorderTabs(g.id, fromId, toId)}
                        onSplitRight={handleSplitRight}
                        onCloseGroup={groups.length > 1 ? handleCloseSplitGroup : undefined}
                        onChangeSql={(sql) => updateTabInGroup(g.id, g.activeTabId, { sql })}
                        onRun={(sel) => runQuery(sel, g.id, g.activeTabId)}
                        onFormat={() => {
                          const current = g.tabs.find((t) => t.id === g.activeTabId);
                          if (current) updateTabInGroup(g.id, current.id, { sql: formatSql(current.sql) });
                        }}
                        onCursorChange={(line, col) => {
                          if (g.id === activeGroup.id) setCursorPos({ line, col });
                        }}
                      />
                    </div>
                  </React.Fragment>
                ))}
              </section>

              {!zenMode && panelOpen && (
                <>
                  <div className="ex-splitter" onMouseDown={handleSplitterMouseDown} role="separator" aria-orientation="horizontal" />
                  <section className="ex-results-pane">
                    <StudioTabs
                      activeId={resultTab}
                      onChange={(id) => setResultTab(id as StudioResultTab)}
                      items={resultTabItems}
                      trailing={
                        resultTab === 'data' && exportPackEnabled && activeTab.result ? (
                          <div className="ex-export-bar">
                            <button type="button" className="ex-export-btn" onClick={() => handleExportPro('md')}>MD</button>
                            <button type="button" className="ex-export-btn" onClick={() => handleExportPro('sql')}>SQL</button>
                            <button type="button" className="ex-export-btn" onClick={() => handleExportPro('jsonl')}>JSONL</button>
                            <button type="button" className="ex-export-btn" onClick={() => handleExportPro('html')}>HTML</button>
                          </div>
                        ) : undefined
                      }
                    />

                    {resultTab === 'problems' ? (
                      <div className="ex-problems-list">
                        {diagnostics.length === 0 ? (
                          <StudioEmptyState
                            icon={<TablesArtifactIcon size={20} color="var(--ex-accent)" />}
                            title="No problems detected"
                            description={`Syntax checks run locally offline for ${dialect}.`}
                          />
                        ) : (
                          diagnostics.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              className={`ex-problem-row is-${d.severity}`}
                              onClick={() => setJumpTarget({ line: d.line, col: d.col, nonce: Date.now() })}
                            >
                              <span className="ex-problem-icon">{d.severity === 'error' ? '⊗' : '△'}</span>
                              <span className="ex-problem-msg">{d.message}</span>
                              <span className="ex-problem-loc">Ln {d.line}, Col {d.col}</span>
                            </button>
                          ))
                        )}
                      </div>
                    ) : activeTab.error ? (
                      <div style={{ padding: 20 }}>
                        <div className="ex-error-banner">
                          <AlertHexIcon size={16} color="var(--ex-danger)" />
                          <span style={{ whiteSpace: 'pre-wrap' }}>{activeTab.error}</span>
                        </div>
                      </div>
                    ) : !activeTab.result ? (
                      <StudioEmptyState
                        icon={<TablesArtifactIcon size={22} color="var(--ex-text-muted)" />}
                        title="Ready to run"
                        description="Press Run or Ctrl/Cmd+Enter — missing tables and realistic relational rows are synthesized automatically in memory."
                        action={
                          <StudioButton variant="secondary" size="sm" onClick={() => runQuery()}>
                            <RunTriangleIcon size={10} color="currentColor" />
                            <span>Run Sample Query</span>
                          </StudioButton>
                        }
                      />
                    ) : resultTab === 'data' ? (
                      <>
                        <div className="ex-summary-wrap">
                          <div className="ex-summary-bar">
                            <span className="ex-summary-text">{summaryLine || `${displayRows.length} rows returned`}</span>
                            <div className="ex-summary-tools">
                              <input
                                type="text"
                                className="ex-result-filter"
                                placeholder="Filter rows…"
                                value={rowFilter}
                                onChange={(e) => setRowFilter(e.target.value)}
                                aria-label="Filter result rows"
                              />
                              <button type="button" className="ex-export-btn" onClick={handleCopyCsv}>
                                Copy CSV
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="ex-table-scroll">
                          <table className="ex-table">
                            <thead>
                              <tr>
                                {resultCols.map((col, ci) => {
                                  const isNumCol = Boolean(numericMaxByCol[ci]) || rawRows.slice(0, 6).some((r) => typeof r[ci] === 'number');
                                  return (
                                    <th
                                      key={col + ci}
                                      className={isNumCol ? 'is-num' : ''}
                                      onClick={() => {
                                        if (sortCol === ci) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                                        else { setSortCol(ci); setSortDir('desc'); }
                                      }}
                                    >
                                      <span>{col}{sortCol === ci ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}</span>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {displayRows.length === 0 ? (
                                <tr>
                                  <td colSpan={Math.max(1, resultCols.length)} className="ex-filter-empty">
                                    No rows match &ldquo;{rowFilter}&rdquo;.{' '}
                                    <button type="button" className="ex-link-btn" onClick={() => setRowFilter('')}>
                                      Clear filter
                                    </button>
                                  </td>
                                </tr>
                              ) : (
                                displayRows.map((row, ri) => (
                                  <tr key={ri}>
                                    {resultCols.map((col, ci) => {
                                      const val = row[ci];
                                      const isNull = val === null || val === undefined;
                                      const isNum = !isNull && typeof val === 'number';
                                      const maxVal = numericMaxByCol[ci];
                                      const pct = isNum && maxVal ? Math.min(100, Math.round((Math.abs(val) / maxVal) * 100)) : 0;
                                      return (
                                        <td
                                          key={ci}
                                          className={`${isNull ? 'is-null' : isNum ? 'is-num' : ''} ${pct > 0 ? 'has-spark' : ''}`.trim()}
                                        >
                                          {pct > 0 && <span className="ex-spark-bar" style={{ width: `${pct}%` }} aria-hidden="true" />}
                                          <span className="ex-cell-text">
                                            {isNull ? 'NULL' : String(val)}
                                          </span>
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : resultTab === 'chart' ? (
                      <StudioChartView columns={resultCols} rows={rawRows} />
                    ) : resultTab === 'steps' ? (
                      <StudioStepsView
                        stages={logicalStages}
                        activeIdx={logicalIdx}
                        reason={logicalReason}
                        onSelectIdx={setLogicalIdx}
                      />
                    ) : (
                      <StudioExplainView lines={explainLines} />
                    )}
                  </section>
                </>
              )}
            </main>
          </div>
        )}
      </div>

      {/* ── Upgraded Bottom Status Bar ────────────────────────────────────── */}
      {!zenMode && (
        <StatusBar
          isEditorView={activeView === 'editor'}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          panelOpen={panelOpen}
          onTogglePanel={() => setPanelOpen((v) => !v)}
          isRunning={isRunning}
          hasError={Boolean(activeTab.error)}
          execMs={activeTab.execMs}
          tableCount={tables.length}
          rowsPerTable={rowsPerTable}
          cursorPos={cursorPos}
          errorCount={errorCount}
          warningCount={warningCount}
          onOpenProblems={() => { setPanelOpen(true); setResultTab('problems'); }}
          dialect={dialect}
          onDialectChange={(d) => { setDialect(d); flashNotice(`Dialect set to ${d}`); }}
          activeThemeLabel={effectiveTheme.label}
          activeThemeScheme={studioTheme}
          isDefaultTheme={extStore.state.activeThemeId === 'exnihilo.theme-calm-dark'}
          onResetTheme={() => {
            extStore.setActiveThemeId('exnihilo.theme-calm-dark');
            flashNotice('Restored default Calm Neutral Dark theme', 'success');
          }}
          onOpenThemes={() => { setExtInitialFilter('themes'); setActiveView('extensions'); }}
          onToggleQuickTheme={() =>
            extStore.setActiveThemeId(studioTheme === 'dark' ? 'exnihilo.theme-clean-light' : 'exnihilo.theme-calm-dark')
          }
          snowfallInstalled={snowfallInstalled}
          snowfallOn={snowfallOn}
          onToggleSnowfall={toggleSnowfall}
          onClearSnow={() => setSnowClearNonce((n) => n + 1)}
          cdoInstalled={cdoInstalled}
          cdoOpen={cdoOpen}
          cdoCount={cdoCount}
          cdoCrit={cdoCrit}
          onToggleCdo={() => setCdoOpen((v) => !v)}
        />
      )}

      {/* ── Unified Quick Open (Ctrl+P) & Command Palette (>) ─────────────── */}
      <QuickOpenModal
        isOpen={quickOpen.open}
        initialMode={quickOpen.mode}
        items={quickOpenItems}
        onClose={() => setQuickOpen((v) => ({ ...v, open: false }))}
      />

      {/* ── AI Copilot Drawer ─────────────────────────────────────────────── */}
      <StudioCopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        dialect={dialect}
        activeSql={activeTab.sql}
        activeResult={activeTab.result}
        tables={tables}
        onInsertSql={(sql) => { setActiveView('editor'); updateActiveTab({ sql }); }}
        onInsertAndRun={(sql) => { setActiveView('editor'); updateActiveTab({ sql }); setTimeout(() => runQuery(sql), 20); }}
        onOpenAiSettings={() => {
          setIsCopilotOpen(false);
          setSettingsSection('ai');
          setIsSettingsOpen(true);
        }}
        prefillPrompt={copilotPrefill}
        onPrefillConsumed={() => setCopilotPrefill(null)}
      />

      {/* ── Native Studio Modals ──────────────────────────────────────────── */}
      <StudioTranslateModal
        isOpen={isTranslateOpen}
        onClose={() => setIsTranslateOpen(false)}
        currentSql={activeTab.sql}
        currentDialect={dialect}
        onApply={(sql, target) => { setDialect(target); updateActiveTab({ sql }); flashNotice(`Translated to ${target}`, 'success'); }}
        onOpenNewTab={(sql, title, target) => { setDialect(target); openQueryInStudio(sql, title, false); }}
      />
      <StudioShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        sql={activeTab.sql}
        dialect={dialect}
        title={activeTab.title}
        onCopy={(msg) => flashNotice(msg, 'success')}
      />
      <StudioSettingsWindow
        isOpen={isSettingsOpen}
        initialSection={settingsSection}
        onClose={() => setIsSettingsOpen(false)}
        studioTheme={studioTheme}
        onThemeChange={(next) =>
          extStore.setActiveThemeId(next === 'dark' ? 'exnihilo.theme-calm-dark' : 'exnihilo.theme-clean-light')
        }
        activeThemeLabel={effectiveTheme.label}
        isDefaultTheme={extStore.state.activeThemeId === 'exnihilo.theme-calm-dark'}
        onResetTheme={() => {
          extStore.setActiveThemeId('exnihilo.theme-calm-dark');
          flashNotice('Restored default Calm Neutral Dark theme', 'success');
        }}
        onOpenMarketplaceThemes={() => {
          setIsSettingsOpen(false);
          setExtInitialFilter('themes');
          setActiveView('extensions');
        }}
        fontSize={fontSize}
        onFontSizeChange={setFontSize}
        dialect={dialect}
        onDialectChange={setDialect}
        rowsPerTable={rowsPerTable}
        onRowsChange={setRowsPerTable}
        wrapLines={wrapLines}
        onWrapLinesChange={setWrapLines}
        onResetDatabase={handleResetDatabase}
        onSwitchToClassic={() => { setIsSettingsOpen(false); onSwitchToClassic(); }}
      />

      <StudioModal
        isOpen={Boolean(tableToDrop)}
        title={tableToDrop ? `Delete table "${tableToDrop.tableName}"?` : 'Delete table'}
        subtitle="Removes this table and all its rows from the current local session."
        onClose={() => { if (!isDroppingTable) setTableToDrop(null); }}
        width={420}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <StudioButton variant="secondary" size="sm" onClick={() => setTableToDrop(null)} disabled={isDroppingTable}>
              Cancel
            </StudioButton>
            <StudioButton variant="danger" size="sm" onClick={handleConfirmDropTable} disabled={isDroppingTable}>
              {isDroppingTable ? 'Deleting…' : 'Delete Table'}
            </StudioButton>
          </div>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ex-text-secondary)', lineHeight: 1.55 }}>
          You can always recreate it by running a query referencing{' '}
          <code style={{ color: 'var(--ex-text-primary)', fontFamily: 'var(--ex-font-mono)' }}>
            {tableToDrop?.tableName}
          </code>{' '}
          or restoring a saved snapshot.
        </p>
      </StudioModal>

      <StudioToast message={toast?.msg || null} tone={toast?.tone} />
      <SnowfallOverlay
        active={snowfallInstalled && snowfallOn}
        scheme={studioTheme}
        viewKey={`${activeView}:${sidebarOpen ? 1 : 0}:${panelOpen ? 1 : 0}:${isSettingsOpen ? 1 : 0}:${isCopilotOpen ? 1 : 0}:${zenMode ? 1 : 0}`}
        clearNonce={snowClearNonce}
      />
      <DebuggingDuckOverlay
        active={cdoInstalled && !zenMode}
        isOpen={cdoOpen}
        onToggleOpen={() => setCdoOpen((v) => !v)}
        onClose={() => setCdoOpen(false)}
        scheme={studioTheme}
        activeView={activeView}
        dialect={dialect}
        activeSql={activeTab.sql}
        tableNames={tables.map((t) => t.tableName)}
        tableSchemas={tables.map((t) => ({ tableName: t.tableName, columns: t.columns.map((c) => c.name) }))}
        execError={activeTab.sql === activeTab.lastRunSql ? activeTab.error : null}
        execMs={activeTab.execMs}
        explainText={null}
        isBusy={isRunning}
        rightOffsetPx={isCopilotOpen ? 416 : 0}
        onApplyFix={handleCdoFix}
      />
    </div>
  );
};
