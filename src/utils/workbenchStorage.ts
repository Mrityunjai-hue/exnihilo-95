/**
 * workbenchStorage.ts — Versioned, quota-safe persistence for Studio Workbench v2
 *
 * Persists layout sizes, open SQL tab text, split groups, preferences, and query history.
 * Never serializes raw query result rows into localStorage.
 */

import type { Dialect } from '../engine/parser';
import type {
  EditorGroupState,
  QueryHistoryEntry,
  StudioQueryTabMeta,
  StudioWorkbenchStateV2,
} from '../extensions/types';

export const WORKBENCH_STORAGE_KEY = 'exnihilo_workbench_v2';
export const MAX_HISTORY_ENTRIES = 50;
export const MAX_SQL_PERSIST_LEN = 20_000;

export const DEFAULT_STUDIO_SQL = `SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(o.total_usd), 2) AS revenue
FROM customers c
JOIN orders o ON c.id = o.customer_id
GROUP BY c.name
ORDER BY revenue DESC;`;

const VALID_DIALECTS = new Set<Dialect>(['PostgreSQL', 'MySQL', 'SQLite', 'SSMS', 'TransactSQL']);

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeTab(raw: unknown, idx: number): StudioQueryTabMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `tab_${idx + 1}`;
  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : `Query ${idx + 1}.sql`;
  const sql = typeof obj.sql === 'string' ? obj.sql.slice(0, MAX_SQL_PERSIST_LEN) : '';
  const lastRunSql = typeof obj.lastRunSql === 'string' ? obj.lastRunSql.slice(0, MAX_SQL_PERSIST_LEN) : undefined;
  return { id, title, sql, lastRunSql, pinned: Boolean(obj.pinned) };
}

function sanitizeHistoryEntry(raw: unknown, idx: number): QueryHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const sql = typeof obj.sql === 'string' ? obj.sql.trim().slice(0, MAX_SQL_PERSIST_LEN) : '';
  if (!sql) return null;
  const dialect = VALID_DIALECTS.has(obj.dialect as Dialect) ? (obj.dialect as Dialect) : 'PostgreSQL';
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `hist_${idx}`,
    sql,
    dialect,
    executedAt: typeof obj.executedAt === 'string' ? obj.executedAt : new Date().toISOString(),
    execMs: typeof obj.execMs === 'number' && Number.isFinite(obj.execMs) ? Math.max(0, obj.execMs) : 0,
    rowCount: typeof obj.rowCount === 'number' && Number.isFinite(obj.rowCount) ? Math.max(0, obj.rowCount) : 0,
    ok: obj.ok !== false,
    pinned: Boolean(obj.pinned),
  };
}

export function buildDefaultWorkbenchState(): StudioWorkbenchStateV2 {
  const defaultTab: StudioQueryTabMeta = {
    id: 'tab_1',
    title: 'Query 1.sql',
    sql: DEFAULT_STUDIO_SQL,
  };
  return {
    schemaVersion: 2,
    dialect: 'PostgreSQL',
    rowsPerTable: 20,
    fontSize: 13.5,
    wrapLines: false,
    sidebarOpen: true,
    sidebarWidth: 256,
    panelOpen: true,
    editorPct: 38,
    splitPct: 50,
    activeGroupId: 'left',
    groups: [{ id: 'left', tabs: [defaultTab], activeTabId: defaultTab.id }],
    queryHistory: [],
  };
}

export function sanitizeWorkbenchState(raw: unknown): StudioWorkbenchStateV2 {
  const defaults = buildDefaultWorkbenchState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 2) return defaults;

  const rawGroups = Array.isArray(obj.groups) ? obj.groups.slice(0, 2) : [];
  const groups: EditorGroupState[] = [];
  for (const g of rawGroups) {
    if (!g || typeof g !== 'object') continue;
    const go = g as Record<string, unknown>;
    const gid: 'left' | 'right' = go.id === 'right' ? 'right' : 'left';
    if (groups.some((existing) => existing.id === gid)) continue;
    const tabs = (Array.isArray(go.tabs) ? go.tabs : [])
      .map((t, i) => sanitizeTab(t, i))
      .filter((t): t is StudioQueryTabMeta => t !== null)
      .slice(0, 25);
    if (tabs.length === 0) continue;
    const activeTabId = tabs.some((t) => t.id === go.activeTabId) ? String(go.activeTabId) : tabs[0].id;
    groups.push({ id: gid, tabs, activeTabId });
  }

  const finalGroups = groups.length > 0 ? groups : defaults.groups;
  const activeGroupId: 'left' | 'right' = finalGroups.some((g) => g.id === obj.activeGroupId)
    ? (obj.activeGroupId as 'left' | 'right')
    : finalGroups[0].id;

  const queryHistory = (Array.isArray(obj.queryHistory) ? obj.queryHistory : [])
    .map((h, i) => sanitizeHistoryEntry(h, i))
    .filter((h): h is QueryHistoryEntry => h !== null)
    .slice(0, MAX_HISTORY_ENTRIES);

  return {
    schemaVersion: 2,
    dialect: VALID_DIALECTS.has(obj.dialect as Dialect) ? (obj.dialect as Dialect) : 'PostgreSQL',
    rowsPerTable: clamp(obj.rowsPerTable, 5, 500, 20),
    fontSize: clamp(obj.fontSize, 11, 20, 13.5),
    wrapLines: Boolean(obj.wrapLines),
    sidebarOpen: obj.sidebarOpen !== false,
    sidebarWidth: clamp(obj.sidebarWidth, 184, 420, 256),
    panelOpen: obj.panelOpen !== false,
    editorPct: clamp(obj.editorPct, 22, 74, 38),
    splitPct: clamp(obj.splitPct, 25, 75, 50),
    activeGroupId,
    groups: finalGroups,
    queryHistory,
  };
}

export function loadWorkbenchState(): StudioWorkbenchStateV2 {
  if (typeof window === 'undefined' || !window.localStorage) return buildDefaultWorkbenchState();
  try {
    const raw = localStorage.getItem(WORKBENCH_STORAGE_KEY);
    if (!raw) return buildDefaultWorkbenchState();
    return sanitizeWorkbenchState(JSON.parse(raw));
  } catch {
    return buildDefaultWorkbenchState();
  }
}

export function saveWorkbenchState(state: StudioWorkbenchStateV2): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(WORKBENCH_STORAGE_KEY, JSON.stringify(sanitizeWorkbenchState(state)));
  } catch {}
}

export function appendHistoryEntry(
  history: QueryHistoryEntry[],
  entry: Omit<QueryHistoryEntry, 'id' | 'executedAt'>
): QueryHistoryEntry[] {
  const cleanSql = entry.sql.trim().slice(0, MAX_SQL_PERSIST_LEN);
  if (!cleanSql) return history;
  const pinned = history.filter((h) => h.pinned && h.sql !== cleanSql);
  const unpinned = history.filter((h) => !h.pinned && h.sql !== cleanSql);
  const prevMatch = history.find((h) => h.sql === cleanSql);
  const next: QueryHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sql: cleanSql,
    dialect: entry.dialect,
    executedAt: new Date().toISOString(),
    execMs: entry.execMs,
    rowCount: entry.rowCount,
    ok: entry.ok,
    pinned: prevMatch?.pinned || false,
  };
  const combined = next.pinned ? [next, ...pinned, ...unpinned] : [...pinned, next, ...unpinned];
  return combined.slice(0, MAX_HISTORY_ENTRIES);
}
