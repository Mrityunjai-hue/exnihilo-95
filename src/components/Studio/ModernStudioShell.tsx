/**
 * ModernStudioShell.tsx — Ground-Up Calm Flagship SQL Studio (ExNihilo Studio)
 *
 * Follows `src/components/Studio/DESIGN_SYSTEM.md` strictly:
 * - Default Calm Neutral Dark (`#0E0F11`) with 1-click Clean Light Precision (`#FFFFFF`)
 * - Single 44px top bar, slim 240px sidebar, silent 1px draggable divider
 * - Underline tabs (`Data | Chart | Steps | Explain`) + borderless horizontal-rule grid
 * - Zero `.win95-*` chrome bleed; Classic Win95 Desktop stays 1 quiet click away
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../../styles/studio.css';
import type { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import { ReadOnlyCatalogAdapter, type TableEntryDTO } from '../../engine/worker/catalogAdapter';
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
import { CopilotDialog } from '../IDE/CopilotDialog';
import { ERDViewer } from '../IDE/ERDViewer';
import { DialectTranslateDialog } from '../IDE/DialectTranslateDialog';
import { SnapshotsDialog } from '../IDE/SnapshotsDialog';
import { ShareDialog } from '../Win95/ShareDialog';
import {
  StudioButton,
  StudioEmptyState,
  StudioInput,
  StudioModal,
  StudioPill,
  StudioSelect,
  StudioTabs,
} from './ui';

export type StudioThemeMode = 'dark' | 'light';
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

export interface ModernStudioShellProps {
  onSwitchToClassic: (openTarget?: string) => void;
}

export const ModernStudioShell: React.FC<ModernStudioShellProps> = ({
  onSwitchToClassic,
}) => {
  const [studioTheme, setStudioTheme] = useState<StudioThemeMode>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem(STUDIO_THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [dialect, setDialect] = useState<Dialect>('PostgreSQL');
  const [rowsPerTable, setRowsPerTable] = useState<number>(20);
  const [tabs, setTabs] = useState<StudioQueryTab[]>([
    { id: 'tab_1', title: 'Query 1.sql', sql: DEFAULT_SQL, result: null, error: null, execMs: null },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab_1');
  const [resultTab, setResultTab] = useState<StudioResultTab>('data');

  const [tables, setTables] = useState<TableEntryDTO[]>([]);
  const [schemaFilter, setSchemaFilter] = useState<string>('');
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [editorPct, setEditorPct] = useState<number>(37);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Overlays & Tools
  const [isCmdOpen, setIsCmdOpen] = useState<boolean>(false);
  const [cmdQuery, setCmdQuery] = useState<string>('');
  const [isCopilotOpen, setIsCopilotOpen] = useState<boolean>(false);
  const [isErdOpen, setIsErdOpen] = useState<boolean>(false);
  const [isTranslateOpen, setIsTranslateOpen] = useState<boolean>(false);
  const [isSnapshotsOpen, setIsSnapshotsOpen] = useState<boolean>(false);
  const [isShareOpen, setIsShareOpen] = useState<boolean>(false);
  const [isWorldsOpen, setIsWorldsOpen] = useState<boolean>(false);

  // Steps & Explain state
  const [logicalStages, setLogicalStages] = useState<LogicalStepStage[]>([]);
  const [logicalIdx, setLogicalIdx] = useState<number>(0);
  const [logicalReason, setLogicalReason] = useState<string | null>(null);
  const [explainLines, setExplainLines] = useState<string[]>([]);
  const [catalogSnapshot, setCatalogSnapshot] = useState<any>({ tables: [] });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const readOnlyCatalog = useMemo(
    () => new ReadOnlyCatalogAdapter(catalogSnapshot),
    [catalogSnapshot]
  );

  const toggleTheme = useCallback(() => {
    setStudioTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(STUDIO_THEME_KEY, next);
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-studio-theme', studioTheme);
    return () => {
      document.documentElement.removeAttribute('data-studio-theme');
    };
  }, [studioTheme]);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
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

  // Lazy-compute Logical Steps & Explain Plan only when those tabs are opened
  useEffect(() => {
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
          setExplainLines(
            res.rows.map((r) => (Array.isArray(r) ? r.slice(0, 4).join('  |  ') : String(r)))
          );
        } else {
          setExplainLines(['No physical plan available for this statement.']);
        }
      }).catch(() => {
        if (alive) setExplainLines(['Unable to inspect query plan.']);
      });
      return () => { alive = false; };
    }
  }, [resultTab, activeTab.sql, dialect, logicalStages.length, logicalReason, explainLines.length]);

  // Global shortcuts: Cmd/Ctrl+K, F5, Cmd/Ctrl+Enter
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCmdOpen((v) => !v);
        setCmdQuery('');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setIsCopilotOpen(true);
      } else if (e.key === 'F5' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
        if (!isCmdOpen && !isCopilotOpen) {
          e.preventDefault();
          runQuery();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCmdOpen, isCopilotOpen, runQuery]);

  const handleNewTab = (title?: string, sql: string = '') => {
    const nextNum = tabs.length + 1;
    const newId = `tab_${Date.now()}`;
    setTabs((prev) => [...prev, { id: newId, title: title || `Query ${nextNum}.sql`, sql, result: null, error: null, execMs: null }]);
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
    setIsWorldsOpen(false);
    try {
      for (const tbl of world.tables) {
        await sqlWorkerClient.importTabular(tbl.tableName, tbl.columns, tbl.rows, 'default');
      }
      refreshCatalog();
      const newId = `world_${Date.now()}`;
      setTabs((prev) => [...prev, { id: newId, title: `${world.id}.sql`, sql: world.sampleQuery, result: null, error: null, execMs: null }]);
      setActiveTabId(newId);
      setResultTab('data');
      flashNotice(`Loaded ${world.label} (${world.tables.length} tables)`);
      await runQuery(world.sampleQuery);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Could not load starter world');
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
            flashNotice(`Loaded SQLite database "${file.name}"`);
          }
          continue;
        }
        if (ext === 'csv' || ext === 'tsv' || ext === 'json') {
          parsedDatasets.push(parseTabularFile(file.name, await file.text()));
          continue;
        }
        handleNewTab(file.name, await file.text());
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
        handleNewTab(`${parsedDatasets[0].tableName}.sql`, sql);
        await runQuery(sql);
        flashNotice(`Imported ${parsedDatasets.length} table${parsedDatasets.length === 1 ? '' : 's'}${fks.length ? ` · ${fks.length} FK link${fks.length === 1 ? '' : 's'}` : ''}`);
      }
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'File import failed');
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
      { id: 'run', label: 'Run Query', hint: 'F5', action: () => { setIsCmdOpen(false); runQuery(); } },
      { id: 'format', label: 'Format SQL', hint: 'Beautify', action: () => { updateActiveTab({ sql: formatSql(activeTab.sql) }); setIsCmdOpen(false); } },
      { id: 'copilot', label: 'Ask AI Copilot', hint: '⌘I', action: () => { setIsCmdOpen(false); setIsCopilotOpen(true); } },
      { id: 'erd', label: 'Open Schema Diagram (ERD)', hint: 'Graph', action: () => { setIsCmdOpen(false); setIsErdOpen(true); } },
      { id: 'worlds', label: 'Load Starter World', hint: '3 datasets', action: () => { setIsCmdOpen(false); setIsWorldsOpen(true); } },
      { id: 'import', label: 'Import CSV / TSV / JSON / SQLite', hint: 'Local', action: () => { setIsCmdOpen(false); fileInputRef.current?.click(); } },
      { id: 'translate', label: 'Translate SQL Dialect', hint: dialect, action: () => { setIsCmdOpen(false); setIsTranslateOpen(true); } },
      { id: 'snapshots', label: 'Time-Travel Snapshots', hint: 'Save/Restore', action: () => { setIsCmdOpen(false); setIsSnapshotsOpen(true); } },
      { id: 'share', label: 'Share Query Link', hint: 'URL', action: () => { setIsCmdOpen(false); setIsShareOpen(true); } },
      { id: 'theme', label: `Switch Studio to ${studioTheme === 'dark' ? 'Light' : 'Dark'} Mode`, hint: 'Palette', action: () => { toggleTheme(); setIsCmdOpen(false); } },
      { id: 'rows_20', label: 'Synthetic Rows: 20 per table', hint: rowsPerTable === 20 ? 'Active' : 'Rows', action: () => { setRowsPerTable(20); flashNotice('Synthetic rows set to 20'); setIsCmdOpen(false); } },
      { id: 'rows_50', label: 'Synthetic Rows: 50 per table', hint: rowsPerTable === 50 ? 'Active' : 'Rows', action: () => { setRowsPerTable(50); flashNotice('Synthetic rows set to 50'); setIsCmdOpen(false); } },
      { id: 'rows_100', label: 'Synthetic Rows: 100 per table', hint: rowsPerTable === 100 ? 'Active' : 'Rows', action: () => { setRowsPerTable(100); flashNotice('Synthetic rows set to 100'); setIsCmdOpen(false); } },
      { id: 'rows_250', label: 'Synthetic Rows: 250 per table', hint: rowsPerTable === 250 ? 'Active' : 'Rows', action: () => { setRowsPerTable(250); flashNotice('Synthetic rows set to 250'); setIsCmdOpen(false); } },
      { id: 'challenges', label: 'Open SQL Challenge Arena (130+ Problems)', hint: 'Classic', action: () => { setIsCmdOpen(false); onSwitchToClassic('challenges'); } },
      { id: 'interview', label: 'Start Mock SQL Interview', hint: 'Classic', action: () => { setIsCmdOpen(false); onSwitchToClassic('challenges-interview'); } },
      { id: 'pvp', label: 'Open Friend PvP Duel', hint: 'Classic', action: () => { setIsCmdOpen(false); onSwitchToClassic('challenges-pvp'); } },
      { id: 'detective', label: 'Open SQL Noir Case Files', hint: 'Classic', action: () => { setIsCmdOpen(false); onSwitchToClassic('detective'); } },
      { id: 'classic', label: 'Switch to Classic Windows 95 Desktop', hint: 'Theme', action: () => { setIsCmdOpen(false); onSwitchToClassic(); } },
    ],
    [activeTab.sql, dialect, flashNotice, onSwitchToClassic, rowsPerTable, runQuery, studioTheme, toggleTheme, updateActiveTab]
  );

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
  }, [commands, cmdQuery]);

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
          <span>Drop CSV, TSV, JSON, SQL, or SQLite files to load instantly</span>
        </div>
      )}

      {/* ── Single 48px Header Bar ────────────────────────────────────────── */}
      <header className="ex-topbar">
        <div className="ex-brand">
          <button
            type="button"
            className="ex-brand-trigger"
            onClick={() => setSidebarOpen((v) => !v)}
            title="Toggle schema sidebar"
            aria-label="Toggle schema sidebar"
          >
            <ExNihiloLogo size={22} showText={false} />
            <span className="ex-brand-wordmark">ExNihilo</span>
          </button>
          <span className="ex-crumb">
            <span>Workspace</span>
            <span className="ex-crumb-sep">/</span>
            <strong>default</strong>
          </span>
          <StudioSelect
            compact
            className="ex-dialect-select"
            aria-label="SQL Dialect"
            value={dialect}
            onChange={(e) => setDialect(e.target.value as Dialect)}
          >
            <option value="PostgreSQL">PostgreSQL</option>
            <option value="MySQL">MySQL</option>
            <option value="SQLite">SQLite</option>
            <option value="SSMS">SQL Server</option>
          </StudioSelect>
        </div>

        <div className="ex-topbar-actions">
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
          <StudioButton
            variant="primary"
            className="ex-topbar-btn ex-run-btn"
            onClick={() => runQuery()}
            disabled={isRunning}
          >
            {studioTheme === 'light' && <RunTriangleIcon size={10} color="currentColor" />}
            <span>{isRunning ? 'Running…' : 'Run'}</span>
          </StudioButton>
        </div>
      </header>

      {/* ── Workspace: Slim Sidebar + Full-Bleed Editor/Results ──────────── */}
      <div className="ex-workspace">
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
              <button type="button" className="ex-sidebar-link" onClick={() => setIsErdOpen(true)}>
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
          {/* SQL Editor Pane */}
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
                studioTheme={studioTheme}
              />
            </div>
          </section>

          {/* Silent 1px Draggable Divider */}
          <div className="ex-splitter" onMouseDown={handleSplitterMouseDown} role="separator" aria-orientation="horizontal" />

          {/* Airy Results Pane */}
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
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
                  </div>
                  {logicalStages[logicalIdx] && (
                    <>
                      <div className="ex-summary-strip" style={{ marginTop: 0 }}>
                        <span>{logicalStages[logicalIdx].narration}</span>
                      </div>
                      <div className="ex-table-wrap">
                        <table className="ex-table">
                          <thead>
                            <tr>
                              {logicalStages[logicalIdx].columns.map((c) => <th key={c}>{c}</th>)}
                            </tr>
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
              <div style={{ padding: 16, overflowY: 'auto', fontFamily: 'var(--ex-font-mono)', fontSize: 12, color: 'var(--ex-text-secondary)', lineHeight: 1.8 }}>
                {explainLines.length === 0 ? 'Loading execution plan...' : explainLines.map((line, i) => <div key={i}>{line}</div>)}
              </div>
            )}
          </section>

          {/* Quiet 30px Status Micro-Bar */}
          <footer className="ex-statusbar">
            <div className="ex-status-group">
              <span className="ex-status-ready">
                {studioTheme === 'dark' && (
                  <span className={`ex-status-dot ${isRunning ? 'busy' : activeTab.error ? 'err' : ''}`.trim()} />
                )}
                <span>{statusNotice || (isRunning ? 'Executing…' : activeTab.error ? 'Error' : 'Ready')}</span>
              </span>
              {activeTab.execMs !== null && (
                <>
                  <span className="ex-status-sep">·</span>
                  <span>{activeTab.execMs.toFixed(0)} ms</span>
                </>
              )}
              <span className="ex-status-sep">·</span>
              <span>{tables.length} {tables.length === 1 ? 'table' : 'tables'} synthesized</span>
            </div>

            <div className="ex-status-group">
              <button type="button" className="ex-link-btn" onClick={toggleTheme}>
                {studioTheme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={false}
                className="ex-classic-switch"
                onClick={() => onSwitchToClassic()}
              >
                {studioTheme === 'dark' && (
                  <span className="ex-switch-track" aria-hidden="true">
                    <span className="ex-switch-thumb" />
                  </span>
                )}
                <span>{studioTheme === 'light' ? 'Switch to Win95 Mode' : 'Classic Win95 Mode'}</span>
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* ── Native Studio Command Palette (⌘K) ────────────────────────────── */}
      <StudioModal isOpen={isCmdOpen} title="Command Palette" onClose={() => setIsCmdOpen(false)} width={480}>
        <StudioInput
          autoFocus
          placeholder="Search commands, tables, or modes..."
          value={cmdQuery}
          onChange={(e) => setCmdQuery(e.target.value)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 340, overflowY: 'auto' }}>
          {filteredCommands.map((cmd) => (
            <button key={cmd.id} type="button" className="ex-menu-item" onClick={cmd.action}>
              <span>{cmd.label}</span>
              <StudioPill>{cmd.hint}</StudioPill>
            </button>
          ))}
        </div>
      </StudioModal>

      {/* ── Starter Worlds Picker Modal ───────────────────────────────────── */}
      <StudioModal isOpen={isWorldsOpen} title="Load Starter World" onClose={() => setIsWorldsOpen(false)} width={460}>
        {STARTER_WORLDS.map((w) => (
          <button
            key={w.id}
            type="button"
            className="ex-menu-item"
            style={{ padding: '10px 12px', border: '1px solid var(--ex-border-subtle)' }}
            onClick={() => handleLoadWorld(w)}
          >
            <div>
              <div style={{ fontWeight: 600, color: 'var(--ex-text-primary)' }}>{w.label}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ex-text-muted)', marginTop: 2 }}>{w.summary}</div>
            </div>
            <StudioPill tone="info">{w.tables.length} tables</StudioPill>
          </button>
        ))}
      </StudioModal>

      {/* ── Reused Existing Engines / Dialogs ─────────────────────────────── */}
      <div className="ex-studio-portal-bridge">
        <CopilotDialog
          isOpen={isCopilotOpen}
          onClose={() => setIsCopilotOpen(false)}
          dialect={dialect}
          activeSql={activeTab.sql}
          activeResult={activeTab.result}
          onInsertSql={(sql) => updateActiveTab({ sql })}
          onInsertAndRun={(sql) => { updateActiveTab({ sql }); runQuery(sql); }}
        />
        {isErdOpen && (
          <ERDViewer
            catalog={readOnlyCatalog}
            isOpen={isErdOpen}
            onClose={() => setIsErdOpen(false)}
            onLoadQuery={(sql) => { setIsErdOpen(false); handleNewTab('erd_join.sql', sql); runQuery(sql); }}
          />
        )}
        <DialectTranslateDialog
          isOpen={isTranslateOpen}
          onClose={() => setIsTranslateOpen(false)}
          currentSql={activeTab.sql}
          currentDialect={dialect}
          onApplyTranslation={(sql, target) => {
            if (target) setDialect(target);
            updateActiveTab({ sql });
            setIsTranslateOpen(false);
          }}
          onOpenInNewTab={(sql, title, target) => {
            if (target) setDialect(target);
            handleNewTab(title, sql);
            setIsTranslateOpen(false);
          }}
        />
        <SnapshotsDialog
          isOpen={isSnapshotsOpen}
          onClose={() => setIsSnapshotsOpen(false)}
          onRestored={(name) => { refreshCatalog(); flashNotice(`Restored snapshot "${name || 'checkpoint'}"`); }}
        />
        <ShareDialog
          isOpen={isShareOpen}
          zIndex={99995}
          queryText={activeTab.sql}
          currentDialect={dialect}
          onClose={() => setIsShareOpen(false)}
          onFocus={() => {}}
        />
      </div>
    </div>
  );
};
