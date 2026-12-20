/**
 * ModernStudioShell.tsx — Unified Flagship ExNihilo SQL Studio
 *
 * Every single screen, dialog, dropdown, drawer, and workflow lives natively inside
 * the Studio Design System (`studio.css` + `ui.tsx`):
 * - SQL Studio (Editor, Schema Tree, Data | Chart | Steps | Explain)
 * - Schema Diagram (Interactive ERD)
 * - Challenge Arena (Practice 130+, Mock Interview, PvP Friends, Stats & Streak)
 * - SQL Noir Case Files (Detective)
 * - SQL Reference & Dictionary
 * - Data, Starter Worlds & Time-Travel Snapshots
 * - AI Copilot Slide-Over Drawer, Dialect Translator, Share Modal, Settings & ⌘K
 * - Custom StudioDropdown everywhere (zero native OS <select> popups)
 * - Classic Windows 95 Desktop stays optional behind the bottom-right toggle switch
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../../styles/studio.css';
import type { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import type { TableEntryDTO } from '../../engine/worker/catalogAdapter';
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
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';
import {
  AlertHexIcon,
  DownloadPngIcon,
  RunTriangleIcon,
  TablesArtifactIcon,
} from '../Brand/ExIcons';
import { QueryEditor } from '../IDE/QueryEditor';
import {
  StudioBadge,
  StudioButton,
  StudioDropdown,
  StudioEmptyState,
  StudioInput,
  StudioModal,
  StudioRailItem,
  StudioSwitch,
  StudioTabs,
  StudioToast,
} from './ui';
import { StudioCopilotDrawer } from './StudioCopilotDrawer';
import {
  StudioSettingsModal,
  StudioShareModal,
  StudioTranslateModal,
} from './StudioOverlays';
import { StudioErdView } from './views/StudioErdView';
import { StudioChallengesView, type StudioArenaTab } from './views/StudioChallengesView';
import { StudioDetectiveView } from './views/StudioDetectiveView';
import { StudioDictionaryView } from './views/StudioDictionaryView';
import { StudioDataView } from './views/StudioDataView';

export type StudioThemeMode = 'dark' | 'light';
export type StudioView = 'editor' | 'erd' | 'challenges' | 'detective' | 'dictionary' | 'data';
export type StudioResultTab = 'data' | 'chart' | 'steps' | 'explain';

interface StudioQueryTab {
  id: string;
  title: string;
  sql: string;
  result: ExecutionSuccess | null;
  error: string | null;
  execMs: number | null;
}

const DEFAULT_SQL = `SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(o.total_usd), 2) AS revenue
FROM customers c
JOIN orders o ON c.id = o.customer_id
GROUP BY c.name
ORDER BY revenue DESC;`;

const STUDIO_THEME_KEY = 'exnihilo_studio_theme';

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
  const [studioTheme, setStudioTheme] = useState<StudioThemeMode>(() => {
    if (typeof window === 'undefined') return 'dark';
    return localStorage.getItem(STUDIO_THEME_KEY) === 'light' ? 'light' : 'dark';
  });
  const [activeView, setActiveView] = useState<StudioView>('editor');
  const [arenaInitialTab, setArenaInitialTab] = useState<StudioArenaTab>('practice');

  const [dialect, setDialect] = useState<Dialect>('PostgreSQL');
  const [rowsPerTable, setRowsPerTable] = useState<number>(20);
  const [wrapLines, setWrapLines] = useState<boolean>(false);
  const [tabs, setTabs] = useState<StudioQueryTab[]>([
    { id: 'tab_1', title: 'Query 1.sql', sql: DEFAULT_SQL, result: null, error: null, execMs: null },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab_1');
  const [resultTab, setResultTab] = useState<StudioResultTab>('data');

  const [tables, setTables] = useState<TableEntryDTO[]>([]);
  const [catalogSnapshot, setCatalogSnapshot] = useState<any>({ tables: [] });
  const [schemaFilter, setSchemaFilter] = useState<string>('');
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [editorPct, setEditorPct] = useState<number>(37);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'neutral' | 'success' | 'danger' } | null>(null);

  // Native Studio Overlays
  const [isCmdOpen, setIsCmdOpen] = useState<boolean>(false);
  const [cmdQuery, setCmdQuery] = useState<string>('');
  const [isCopilotOpen, setIsCopilotOpen] = useState<boolean>(false);
  const [isTranslateOpen, setIsTranslateOpen] = useState<boolean>(false);
  const [isShareOpen, setIsShareOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  // Steps & Explain state
  const [logicalStages, setLogicalStages] = useState<LogicalStepStage[]>([]);
  const [logicalIdx, setLogicalIdx] = useState<number>(0);
  const [logicalReason, setLogicalReason] = useState<string | null>(null);
  const [explainLines, setExplainLines] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const setTheme = useCallback((next: StudioThemeMode) => {
    setStudioTheme(next);
    try { localStorage.setItem(STUDIO_THEME_KEY, next); } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(studioTheme === 'dark' ? 'light' : 'dark');
  }, [studioTheme, setTheme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-studio-theme', studioTheme);
    return () => { document.documentElement.removeAttribute('data-studio-theme'); };
  }, [studioTheme]);

  const flashNotice = useCallback((msg: string, tone: 'neutral' | 'success' | 'danger' = 'neutral') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3200);
  }, []);

  const refreshCatalog = useCallback(() => {
    try {
      const snap = sqlWorkerClient.getCatalogSnapshot();
      setCatalogSnapshot(snap);
      const list = Array.isArray(snap?.tables) ? snap.tables : [];
      setTables(list);
      setExpandedTable((prev) => {
        if (prev && list.some((t: TableEntryDTO) => t.tableName === prev)) return prev;
        const preferred = list.find((t: TableEntryDTO) => t.tableName.toLowerCase() === 'orders') || list[list.length - 1];
        return preferred ? preferred.tableName : null;
      });
    } catch {}
  }, []);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  const updateActiveTab = useCallback(
    (patch: Partial<StudioQueryTab>) => {
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, ...patch } : t)));
    },
    [activeTab.id]
  );

  const runQuery = useCallback(
    async (sqlOverride?: string) => {
      const targetSql = (sqlOverride ?? activeTab.sql).trim();
      if (!targetSql) return;
      setIsRunning(true);
      setSortCol(null);
      const t0 = performance.now();
      try {
        const res = await sqlWorkerClient.execute(targetSql, dialect, { rowsPerTable });
        const elapsed = performance.now() - t0;
        if (res.ok) {
          updateActiveTab({ result: res, error: null, execMs: elapsed });
          refreshCatalog();
          setLogicalStages([]);
          setExplainLines([]);
          setLogicalReason(null);
        } else {
          updateActiveTab({ result: null, error: res.message || 'Query execution failed.', execMs: elapsed });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        updateActiveTab({ result: null, error: msg, execMs: performance.now() - t0 });
      } finally {
        setIsRunning(false);
      }
    },
    [activeTab.sql, dialect, rowsPerTable, refreshCatalog, updateActiveTab]
  );

  const openQueryInStudio = useCallback(
    (sql: string, title?: string, autoRun = true) => {
      const id = `tab_${Date.now()}`;
      setTabs((prev) => [...prev, { id, title: title || `Query ${prev.length + 1}.sql`, sql, result: null, error: null, execMs: null }]);
      setActiveTabId(id);
      setActiveView('editor');
      setResultTab('data');
      if (autoRun) {
        setTimeout(() => runQuery(sql), 20);
      }
    },
    [runQuery]
  );

  // Lazy-compute Logical Steps & Explain Plan only when those tabs are opened
  useEffect(() => {
    if (activeView !== 'editor') return;
    if (resultTab === 'steps' && activeTab.sql.trim() && logicalStages.length === 0 && !logicalReason) {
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
  }, [activeView, resultTab, activeTab.sql, dialect, logicalStages.length, logicalReason, explainLines.length]);

  // Global shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCmdOpen((v) => !v);
        setCmdQuery('');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setIsCopilotOpen((v) => !v);
      } else if (activeView === 'editor' && (e.key === 'F5' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter'))) {
        if (!isCmdOpen && !isCopilotOpen && !isSettingsOpen && !isTranslateOpen && !isShareOpen) {
          e.preventDefault();
          runQuery();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, isCmdOpen, isCopilotOpen, isSettingsOpen, isTranslateOpen, isShareOpen, runQuery]);

  const handleNewTab = (title?: string, sql = '') => {
    const newId = `tab_${Date.now()}`;
    setTabs((prev) => [...prev, { id: newId, title: title || `Query ${prev.length + 1}.sql`, sql, result: null, error: null, execMs: null }]);
    setActiveTabId(newId);
    setResultTab('data');
  };

  const handleCloseTab = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (activeTabId === id) setActiveTabId(next[next.length - 1].id);
  };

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
      setTabs([{ id: 'tab_1', title: 'Query 1.sql', sql: DEFAULT_SQL, result: null, error: null, execMs: null }]);
      setActiveTabId('tab_1');
      setLogicalStages([]);
      setExplainLines([]);
      setIsSettingsOpen(false);
      flashNotice('Database memory reset', 'success');
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Reset failed', 'danger');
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

  const handleSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = mainRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      setEditorPct(Math.max(22, Math.min(72, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const filteredTables = useMemo(() => {
    const q = schemaFilter.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter(
      (t) =>
        t.tableName.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [tables, schemaFilter]);

  const resultCols = useMemo(() => activeTab.result?.columns || [], [activeTab.result]);
  const rawRows = useMemo(() => activeTab.result?.rows || [], [activeTab.result]);

  const displayRows = useMemo(() => {
    if (sortCol === null) return rawRows;
    return [...rawRows].sort((a, b) => {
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
  }, [rawRows, sortCol, sortDir]);

  const summaryLine = useMemo(
    () => summarizeResultStory(resultCols, rawRows),
    [resultCols, rawRows]
  );

  const chartData = useMemo(() => {
    if (!resultCols.length || !rawRows.length) return null;
    let labelIdx = 0;
    let numIdx = -1;
    for (let i = 0; i < resultCols.length; i++) {
      const sample = rawRows.slice(0, 12).map((r) => r[i]).filter((v) => v !== null && v !== undefined);
      const isNum = sample.length > 0 && sample.every((v) => typeof v !== 'boolean' && Number.isFinite(Number(v)));
      if (isNum && numIdx === -1 && !resultCols[i].toLowerCase().endsWith('id')) numIdx = i;
      else if (!isNum && labelIdx === 0) labelIdx = i;
    }
    if (numIdx === -1) return null;
    const rows = rawRows.slice(0, 12).map((r, i) => ({
      label: String(r[labelIdx] ?? `Row ${i + 1}`).slice(0, 24),
      value: Number(r[numIdx]) || 0,
    }));
    const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
    return { metric: resultCols[numIdx], rows, max };
  }, [resultCols, rawRows]);

  const schemaMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const t of tables) map[t.tableName] = t.columns.map((c) => c.name);
    return map;
  }, [tables]);

  const commands = useMemo(
    () => [
      { id: 'view-editor', label: 'Go to SQL Studio', hint: 'View', action: () => { setActiveView('editor'); setIsCmdOpen(false); } },
      { id: 'view-erd', label: 'Go to Schema Diagram (ERD)', hint: 'View', action: () => { setActiveView('erd'); setIsCmdOpen(false); } },
      { id: 'view-challenges', label: 'Go to SQL Challenge Arena (130+ Problems)', hint: 'Arena', action: () => { setArenaInitialTab('practice'); setActiveView('challenges'); setIsCmdOpen(false); } },
      { id: 'view-interview', label: 'Start Mock SQL Interview', hint: 'Arena', action: () => { setArenaInitialTab('interview'); setActiveView('challenges'); setIsCmdOpen(false); } },
      { id: 'view-pvp', label: 'Open Friend PvP Duel Arena', hint: 'Arena', action: () => { setArenaInitialTab('pvp'); setActiveView('challenges'); setIsCmdOpen(false); } },
      { id: 'view-detective', label: 'Go to SQL Noir Case Files', hint: 'Cases', action: () => { setActiveView('detective'); setIsCmdOpen(false); } },
      { id: 'view-dict', label: 'Go to SQL Dictionary & Reference', hint: 'Docs', action: () => { setActiveView('dictionary'); setIsCmdOpen(false); } },
      { id: 'view-data', label: 'Go to Data, Starter Worlds & Snapshots', hint: 'Data', action: () => { setActiveView('data'); setIsCmdOpen(false); } },
      { id: 'run', label: 'Run Query', hint: 'F5', action: () => { setActiveView('editor'); setIsCmdOpen(false); runQuery(); } },
      { id: 'format', label: 'Format SQL', hint: 'Beautify', action: () => { updateActiveTab({ sql: formatSql(activeTab.sql) }); setIsCmdOpen(false); } },
      { id: 'copilot', label: 'Open AI Copilot Drawer', hint: '⌘I', action: () => { setIsCmdOpen(false); setIsCopilotOpen(true); } },
      { id: 'translate', label: 'Translate SQL Dialect', hint: dialect, action: () => { setIsCmdOpen(false); setIsTranslateOpen(true); } },
      { id: 'share', label: 'Share Query Link', hint: 'URL', action: () => { setIsCmdOpen(false); setIsShareOpen(true); } },
      { id: 'import', label: 'Import CSV / TSV / JSON / SQLite', hint: 'Local', action: () => { setIsCmdOpen(false); fileInputRef.current?.click(); } },
      { id: 'settings', label: 'Open Settings & API Keys', hint: 'Config', action: () => { setIsCmdOpen(false); setIsSettingsOpen(true); } },
      { id: 'theme', label: `Switch to ${studioTheme === 'dark' ? 'Light' : 'Dark'} Mode`, hint: 'Theme', action: () => { toggleTheme(); setIsCmdOpen(false); } },
      { id: 'classic', label: 'Switch to Classic Windows 95 Desktop', hint: 'Legacy', action: () => { setIsCmdOpen(false); onSwitchToClassic(); } },
    ],
    [activeTab.sql, dialect, onSwitchToClassic, runQuery, studioTheme, toggleTheme, updateActiveTab]
  );

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
  }, [commands, cmdQuery]);

  const viewLabel =
    activeView === 'editor'
      ? 'Workspace'
      : activeView === 'erd'
        ? 'Schema Diagram'
        : activeView === 'challenges'
          ? 'Challenge Arena'
          : activeView === 'detective'
            ? 'Case Files'
            : activeView === 'dictionary'
              ? 'SQL Dictionary'
              : 'Data & Worlds';

  return (
    <div
      className="ex-studio"
      data-studio-theme={studioTheme}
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

      {/* ── Single 48px Unified Top Bar ───────────────────────────────────── */}
      <header className="ex-topbar">
        <div className="ex-brand">
          <button
            type="button"
            className="ex-brand-trigger"
            onClick={() => {
              if (activeView === 'editor') setSidebarOpen((v) => !v);
              else setActiveView('editor');
            }}
            title={activeView === 'editor' ? 'Toggle schema sidebar' : 'Return to SQL Studio'}
            aria-label={activeView === 'editor' ? 'Toggle schema sidebar' : 'Return to SQL Studio'}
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

        <div className="ex-topbar-actions">
          {activeView === 'editor' && (
            <>
              <StudioButton variant="ghost" className="ex-topbar-btn" onClick={() => setIsTranslateOpen(true)}>
                Translate
              </StudioButton>
              <StudioButton variant="ghost" className="ex-topbar-btn" onClick={() => setIsShareOpen(true)}>
                Share
              </StudioButton>
            </>
          )}
          <StudioButton
            variant="secondary"
            className="ex-topbar-btn"
            aria-label="Command palette"
            onClick={() => { setIsCmdOpen(true); setCmdQuery(''); }}
          >
            <span>⌘K</span>
          </StudioButton>
          <StudioButton
            variant="secondary"
            className="ex-topbar-btn"
            onClick={() => setIsCopilotOpen(true)}
          >
            <span>Copilot</span>
          </StudioButton>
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

      {/* ── Main Shell: 48px Activity Rail + Active Studio Screen ─────────── */}
      <div className="ex-workspace">
        <nav className="ex-rail" aria-label="Workspace navigation">
          <div className="ex-rail-group">
            <StudioRailItem active={activeView === 'editor'} label="SQL Studio" onClick={() => setActiveView('editor')}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="4 17 10 11 4 5" />
                <line x1="12" y1="19" x2="20" y2="19" />
              </svg>
            </StudioRailItem>
            <StudioRailItem active={activeView === 'erd'} label="Schema Diagram (ERD)" onClick={() => setActiveView('erd')}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="6" height="6" rx="1" />
                <rect x="15" y="15" width="6" height="6" rx="1" />
                <rect x="15" y="3" width="6" height="6" rx="1" />
                <path d="M9 6h6" />
                <path d="M6 9v6a3 3 0 0 0 3 3h6" />
              </svg>
            </StudioRailItem>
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
            <StudioRailItem active={activeView === 'detective'} label="SQL Noir Case Files" onClick={() => setActiveView('detective')}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </StudioRailItem>
            <StudioRailItem active={activeView === 'dictionary'} label="SQL Dictionary" onClick={() => setActiveView('dictionary')}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
              </svg>
            </StudioRailItem>
            <StudioRailItem active={activeView === 'data'} label="Data, Starter Worlds & Snapshots" onClick={() => setActiveView('data')}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <ellipse cx="12" cy="5" rx="9" ry="3" />
                <path d="M3 5v14a9 3 0 0 0 18 0V5" />
                <path d="M3 12a9 3 0 0 0 18 0" />
              </svg>
            </StudioRailItem>
          </div>

          <div className="ex-rail-group">
            <StudioRailItem active={isCopilotOpen} label="AI Copilot (⌘I)" onClick={() => setIsCopilotOpen(true)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
              </svg>
            </StudioRailItem>
            <StudioRailItem active={isSettingsOpen} label="Settings & Preferences" onClick={() => setIsSettingsOpen(true)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
              </svg>
            </StudioRailItem>
          </div>
        </nav>

        {/* Active View Content */}
        {activeView === 'erd' ? (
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
            onLoadWorld={handleLoadWorld}
            onTriggerImport={() => fileInputRef.current?.click()}
            onQueryTable={(name) => openQueryInStudio(`SELECT * FROM "${name}" LIMIT 50;`, `${name}.sql`, true)}
            onRefreshCatalog={refreshCatalog}
            onNotice={(msg) => flashNotice(msg, 'success')}
          />
        ) : (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', overflow: 'hidden' }}>
            {sidebarOpen && (
              <aside className="ex-sidebar">
                <StudioInput
                  placeholder="Filter schema..."
                  value={schemaFilter}
                  onChange={(e) => setSchemaFilter(e.target.value)}
                  aria-label="Filter schema"
                />
                <div className="ex-section-label">
                  <span>Tables</span>
                </div>
                <div className="ex-tree-scroll">
                  {filteredTables.length === 0 ? (
                    <div className="ex-sidebar-empty">
                      Run any query and ExNihilo synthesizes matching tables here automatically.
                    </div>
                  ) : (
                    filteredTables.map((t) => {
                      const isOpen = expandedTable === t.tableName;
                      const count = t.rowCount ?? t.columns.length;
                      return (
                        <div key={t.tableName} className="ex-tree-group">
                          <button
                            type="button"
                            className="ex-tree-item"
                            data-active={isOpen ? 'true' : 'false'}
                            onClick={() => setExpandedTable(isOpen ? null : t.tableName)}
                            onDoubleClick={() => {
                              const q = `SELECT * FROM "${t.tableName}" LIMIT 50;`;
                              updateActiveTab({ sql: q });
                              runQuery(q);
                            }}
                          >
                            <span className="ex-tree-label">
                              <span className="ex-tree-chevron" aria-hidden="true">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  {isOpen ? <path d="m6 9 6 6 6-6" /> : <path d="m9 6 6 6-6 6" />}
                                </svg>
                              </span>
                              <TablesArtifactIcon size={13} />
                              <span className="ex-tree-name">
                                {t.tableName} <span className="ex-tree-paren">({count})</span>
                              </span>
                            </span>
                          </button>
                          {isOpen && (
                            <div className="ex-tree-children">
                              {t.columns.map((c) => (
                                <div key={c.name} className="ex-tree-col">
                                  <span className="ex-tree-col-name">
                                    {studioTheme === 'dark' && <TablesArtifactIcon size={11} color="var(--ex-text-muted)" />}
                                    <span>{c.name}</span>
                                    {studioTheme === 'dark' && (
                                      <span className="ex-tree-col-type">
                                        [{(c.logicalType || c.sqliteType || 'text').toLowerCase()}]
                                      </span>
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="ex-sidebar-footer">
                  <button type="button" className="ex-sidebar-link" onClick={() => setActiveView('erd')}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="6" height="6" rx="1" />
                      <rect x="15" y="15" width="6" height="6" rx="1" />
                      <rect x="15" y="3" width="6" height="6" rx="1" />
                      <path d="M9 6h6" />
                      <path d="M6 9v6a3 3 0 0 0 3 3h6" />
                    </svg>
                    <span>{studioTheme === 'light' ? 'Schema Diagram' : 'Visual ERD'}</span>
                  </button>
                </div>
              </aside>
            )}

            <main ref={mainRef} className="ex-main">
              <section className="ex-editor-pane" style={{ height: `${editorPct}%` }}>
                <div className="ex-file-tabs" role="tablist">
                  {tabs.map((tab) => (
                    <div
                      key={tab.id}
                      role="tab"
                      aria-selected={tab.id === activeTab.id}
                      className="ex-file-tab"
                      data-active={tab.id === activeTab.id ? 'true' : 'false'}
                      onClick={() => setActiveTabId(tab.id)}
                    >
                      <span>{tab.title}</span>
                      {tabs.length > 1 && (
                        <button
                          type="button"
                          className="ex-tab-close"
                          aria-label={`Close ${tab.title}`}
                          onClick={(e) => handleCloseTab(e, tab.id)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    className="ex-file-tab-add"
                    onClick={() => handleNewTab()}
                    aria-label="New query tab"
                  >
                    +
                  </button>
                </div>

                <div className="ex-editor-canvas">
                  <QueryEditor
                    value={activeTab.sql}
                    onChange={(val) => updateActiveTab({ sql: val })}
                    onRun={(sel) => runQuery(sel)}
                    dialect={dialect}
                    schemaTables={schemaMap}
                    wrapLines={wrapLines}
                    studioTheme={studioTheme}
                  />
                </div>
              </section>

              <div className="ex-splitter" onMouseDown={handleSplitterMouseDown} role="separator" aria-orientation="horizontal" />

              <section className="ex-results-pane">
                <StudioTabs<StudioResultTab>
                  activeId={resultTab}
                  onChange={setResultTab}
                  items={[
                    { id: 'data', label: 'Data' },
                    { id: 'chart', label: 'Chart' },
                    { id: 'steps', label: 'Steps' },
                    { id: 'explain', label: 'Explain' },
                  ]}
                />

                {activeTab.error ? (
                  <div className="ex-error-box">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      <AlertHexIcon size={14} color="var(--ex-danger)" />
                      <span>Query Error</span>
                    </span>
                    <div style={{ marginTop: 4 }}>{activeTab.error}</div>
                  </div>
                ) : resultTab === 'data' ? (
                  rawRows.length === 0 ? (
                    <StudioEmptyState
                      icon={<TablesArtifactIcon size={24} color="var(--ex-text-muted)" />}
                      title="Ready to run"
                      description="Press Run or Ctrl/Cmd+Enter — missing tables and realistic relational rows are synthesized automatically in memory."
                      action={
                        <StudioButton variant="secondary" size="sm" onClick={() => runQuery()}>
                          <RunTriangleIcon size={10} />
                          <span>Run Sample Query</span>
                        </StudioButton>
                      }
                    />
                  ) : (
                    <>
                      {summaryLine && (
                        <div className="ex-summary-strip">
                          <span>{summaryLine}</span>
                        </div>
                      )}
                      <div className="ex-table-wrap">
                        <table className="ex-table">
                          <thead>
                            <tr>
                              {resultCols.map((col, idx) => {
                                const sampleVal = rawRows.find((r) => r[idx] !== null && r[idx] !== undefined)?.[idx];
                                const isNum = typeof sampleVal === 'number';
                                return (
                                  <th
                                    key={col}
                                    className={isNum ? 'is-num' : ''}
                                    onClick={() => {
                                      if (sortCol === idx) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                                      else { setSortCol(idx); setSortDir('desc'); }
                                    }}
                                  >
                                    {col}
                                    {sortCol === idx ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody>
                            {displayRows.map((row, ri) => (
                              <tr key={ri}>
                                {row.map((cell, ci) => {
                                  const isNull = cell === null || cell === undefined;
                                  const isNum = !isNull && typeof cell === 'number';
                                  return (
                                    <td
                                      key={ci}
                                      className={`${isNum ? 'is-num' : ''} ${isNull ? 'is-null' : ''}`.trim()}
                                      title="Click to copy"
                                      onClick={() => {
                                        if (!isNull && navigator.clipboard) {
                                          navigator.clipboard.writeText(String(cell));
                                          flashNotice(`Copied "${String(cell).slice(0, 24)}"`);
                                        }
                                      }}
                                    >
                                      {isNull ? 'NULL' : String(cell)}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )
                ) : resultTab === 'chart' ? (
                  !chartData ? (
                    <StudioEmptyState
                      title="No numeric metric to chart"
                      description="Run an aggregation query like SUM() or COUNT() to render a clean visual comparison."
                    />
                  ) : (
                    <div className="ex-chart-list">
                      <div className="ex-section-label" style={{ padding: 0 }}>
                        <span>{chartData.metric}</span>
                        <span>Top {chartData.rows.length}</span>
                      </div>
                      {chartData.rows.map((row, i) => (
                        <div key={`${row.label}-${i}`} className="ex-chart-row">
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ex-text-primary)' }}>
                            {row.label}
                          </span>
                          <div className="ex-chart-track">
                            <div className="ex-chart-fill" style={{ width: `${Math.max(2, (Math.abs(row.value) / chartData.max) * 100)}%` }} />
                          </div>
                          <span className="ex-tree-count" style={{ textAlign: 'right', color: 'var(--ex-text-secondary)' }}>
                            {row.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                ) : resultTab === 'steps' ? (
                  logicalStages.length === 0 ? (
                    <StudioEmptyState
                      title="Logical SQL Steps"
                      description={logicalReason || 'Computing FROM → WHERE → GROUP BY → SELECT → ORDER BY stages...'}
                    />
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '10px 20px' }}>
                        {logicalStages.map((s, idx) => (
                          <StudioButton
                            key={s.id}
                            size="sm"
                            variant={idx === logicalIdx ? 'secondary' : 'ghost'}
                            onClick={() => setLogicalIdx(idx)}
                          >
                            {s.label} ({s.rowCount})
                          </StudioButton>
                        ))}
                      </div>
                      {logicalStages[logicalIdx] && (
                        <>
                          <div className="ex-summary-strip" style={{ marginTop: 0 }}>
                            <span>{logicalStages[logicalIdx].narration}</span>
                          </div>
                          <div className="ex-table-wrap">
                            <table className="ex-table">
                              <thead>
                                <tr>{logicalStages[logicalIdx].columns.map((c) => <th key={c}>{c}</th>)}</tr>
                              </thead>
                              <tbody>
                                {logicalStages[logicalIdx].rows.map((r, ri) => (
                                  <tr key={ri}>
                                    {(Array.isArray(r) ? r : []).map((cell, ci) => (
                                      <td key={ci} className={cell === null ? 'is-null' : ''}>
                                        {cell === null ? 'NULL' : String(cell)}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )
                ) : (
                  <div style={{ padding: 20, overflowY: 'auto', fontFamily: 'var(--ex-font-mono)', fontSize: 12, color: 'var(--ex-text-secondary)', lineHeight: 1.8 }}>
                    {explainLines.length === 0 ? 'Loading execution plan...' : explainLines.map((line, i) => <div key={i}>{line}</div>)}
                  </div>
                )}
              </section>
            </main>
          </div>
        )}
      </div>

      {/* ── Unified 34px Status Bar Across All Studio Screens ─────────────── */}
      <footer className="ex-statusbar">
        <div className="ex-status-group">
          <span className="ex-status-ready">
            {studioTheme === 'dark' && (
              <span className={`ex-status-dot ${isRunning ? 'busy' : activeTab.error ? 'err' : ''}`.trim()} />
            )}
            <span>{isRunning ? 'Executing…' : activeTab.error ? 'Error' : 'Ready'}</span>
          </span>
          {activeTab.execMs !== null && (
            <>
              <span className="ex-status-sep">·</span>
              <span>{activeTab.execMs.toFixed(0)} ms</span>
            </>
          )}
          <span className="ex-status-sep">·</span>
          <span>{tables.length} {tables.length === 1 ? 'table' : 'tables'} synthesized</span>
          <span className="ex-status-sep">·</span>
          <span>{rowsPerTable} rows/tbl</span>
        </div>

        <div className="ex-status-group">
          <button type="button" className="ex-link-btn" onClick={toggleTheme}>
            {studioTheme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
          <StudioSwitch
            checked={false}
            onChange={(v) => v && onSwitchToClassic()}
            label={studioTheme === 'light' ? 'Switch to Win95 Mode' : 'Classic Win95 Mode'}
          />
        </div>
      </footer>

      {/* ── Native Studio Command Palette (⌘K) ────────────────────────────── */}
      <StudioModal isOpen={isCmdOpen} title="Command Palette" subtitle="Jump to any Studio view, action, or setting" onClose={() => setIsCmdOpen(false)} width={500}>
        <StudioInput
          autoFocus
          placeholder="Search views, commands, tools…"
          value={cmdQuery}
          onChange={(e) => setCmdQuery(e.target.value)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 360, overflowY: 'auto' }}>
          {filteredCommands.map((cmd) => (
            <button key={cmd.id} type="button" className="ex-menu-item" onClick={cmd.action}>
              <span>{cmd.label}</span>
              <StudioBadge>{cmd.hint}</StudioBadge>
            </button>
          ))}
        </div>
      </StudioModal>

      {/* ── Native Studio AI Copilot Drawer ───────────────────────────────── */}
      <StudioCopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        dialect={dialect}
        activeSql={activeTab.sql}
        activeResult={activeTab.result}
        onInsertSql={(sql) => { setActiveView('editor'); updateActiveTab({ sql }); }}
        onInsertAndRun={(sql) => { setActiveView('editor'); updateActiveTab({ sql }); setTimeout(() => runQuery(sql), 20); }}
      />

      {/* ── Native Studio Modals (Zero .win95-window Bleed) ───────────────── */}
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
      <StudioSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        studioTheme={studioTheme}
        onThemeChange={setTheme}
        dialect={dialect}
        onDialectChange={setDialect}
        rowsPerTable={rowsPerTable}
        onRowsChange={setRowsPerTable}
        wrapLines={wrapLines}
        onWrapLinesChange={setWrapLines}
        onResetDatabase={handleResetDatabase}
        onSwitchToClassic={() => { setIsSettingsOpen(false); onSwitchToClassic(); }}
      />

      <StudioToast message={toast?.msg || null} tone={toast?.tone} />
    </div>
  );
};
