/**
 * treeModel.ts — Pure Dynamic Explorer Tree Builder & Filter Engine
 *
 * Zero React deps, zero hardcoded mock nodes or counts.
 * Builds recursive `ExplorerNode[]` trees directly from:
 * - Live `CatalogSnapshotDTO` (databases, tables, columns, indexes, triggers, views, routines)
 * - Live installed extensions list
 * - Live `WorkspaceFsEntry[]` virtual filesystem entries
 */

import type {
  CatalogSnapshotDTO,
  IndexDTO,
  RoutineDTO,
  TableEntryDTO,
  TriggerDTO,
  ViewDTO,
} from '../../../engine/worker/catalogAdapter';
import type { WorkspaceFsEntry } from '../../../engine/vfs/workspaceFs';

export type ExplorerNodeKind =
  | 'schema'
  | 'table_group'
  | 'table'
  | 'column_group'
  | 'column'
  | 'index_group'
  | 'index'
  | 'trigger_group'
  | 'trigger'
  | 'view_group'
  | 'view'
  | 'routine_group'
  | 'routine'
  | 'extension_group'
  | 'extension'
  | 'fs_folder'
  | 'fs_file';

export interface ExtensionSummaryItem {
  id: string;
  name: string;
  version: string;
  category: string;
}

export interface ExplorerNode {
  id: string;
  kind: ExplorerNodeKind;
  label: string;
  count?: number;
  meta?: string;
  badge?: 'PK' | 'FK' | 'UQ';
  ext?: string;
  title?: string;
  children?: ExplorerNode[];
  payload?: unknown;
}

export function shortSqlType(raw?: string): string {
  const t = (raw || 'text').toLowerCase();
  if (t.includes('int')) return 'int';
  if (t.includes('real') || t.includes('num') || t.includes('dec') || t.includes('float') || t.includes('double')) return 'num';
  if (t.includes('bool')) return 'bool';
  if (t.includes('date') || t.includes('time')) return 'ts';
  if (t.includes('varchar') || t.includes('char') || t.includes('text')) return 'text';
  if (t.includes('blob')) return 'blob';
  return t.slice(0, 8);
}

function buildTableNode(db: string, t: TableEntryDTO, tableTriggers: TriggerDTO[]): ExplorerNode {
  const colNodes: ExplorerNode[] = (t.columns || []).map((c) => {
    const isPk = Boolean(c.isPrimaryKey);
    const isFk = Boolean(c.isForeignKey) || (!isPk && /_id$/i.test(c.name));
    return {
      id: `db:${db}/table:${t.tableName}/col:${c.name}`,
      kind: 'column',
      label: c.name,
      meta: shortSqlType(c.logicalType || c.sqliteType),
      badge: isPk ? 'PK' : isFk ? 'FK' : undefined,
      title: `${c.name}: ${c.logicalType || c.sqliteType || 'TEXT'}`,
      payload: { table: t, column: c },
    };
  });

  const idxNodes: ExplorerNode[] = (t.indexes || []).map((idx: IndexDTO) => ({
    id: `db:${db}/table:${t.tableName}/idx:${idx.name}`,
    kind: 'index',
    label: idx.name,
    meta: idx.columns.length > 0 ? idx.columns.join(', ') : idx.origin,
    badge: idx.unique ? 'UQ' : undefined,
    title: `${idx.unique ? 'UNIQUE ' : ''}INDEX ${idx.name} (${idx.columns.join(', ')})`,
    payload: { table: t, index: idx },
  }));

  const trgNodes: ExplorerNode[] = tableTriggers.map((tr) => ({
    id: `db:${db}/table:${t.tableName}/trg:${tr.triggerName}`,
    kind: 'trigger',
    label: tr.triggerName,
    meta: `${tr.timing} ${tr.event}`,
    title: `${tr.timing} ${tr.event} ON ${tr.targetTable}`,
    payload: { table: t, trigger: tr },
  }));

  // Flatten columns directly when no extra indexes/triggers exist; group cleanly when present
  const children: ExplorerNode[] =
    idxNodes.length === 0 && trgNodes.length === 0
      ? colNodes
      : [
          {
            id: `db:${db}/table:${t.tableName}/columns`,
            kind: 'column_group',
            label: 'columns',
            count: colNodes.length,
            children: colNodes,
          },
          ...(idxNodes.length > 0
            ? [{
                id: `db:${db}/table:${t.tableName}/indexes`,
                kind: 'index_group' as const,
                label: 'indexes',
                count: idxNodes.length,
                children: idxNodes,
              }]
            : []),
          ...(trgNodes.length > 0
            ? [{
                id: `db:${db}/table:${t.tableName}/triggers`,
                kind: 'trigger_group' as const,
                label: 'triggers',
                count: trgNodes.length,
                children: trgNodes,
              }]
            : []),
        ];

  return {
    id: `db:${db}/table:${t.tableName}`,
    kind: 'table',
    label: t.tableName,
    count: t.rowCount ?? 0,
    title: `${db}.${t.tableName} (${t.rowCount ?? 0} rows) · Double-click to query`,
    children,
    payload: t,
  };
}

export interface BuildDatabaseTreeOptions {
  showEmptyGroups?: boolean;
}

export function buildDatabaseTree(
  snapshot: CatalogSnapshotDTO,
  installedExtensions: ExtensionSummaryItem[] = [],
  options: BuildDatabaseTreeOptions = {}
): ExplorerNode[] {
  const showEmpty = Boolean(options.showEmptyGroups);
  const dbSet = new Set<string>(snapshot.databases.length > 0 ? snapshot.databases : ['default']);
  for (const t of snapshot.tables || []) dbSet.add(t.dbName || 'default');
  for (const v of snapshot.views || []) dbSet.add(v.dbName || 'default');
  for (const r of snapshot.routines || []) dbSet.add(r.dbName || 'default');
  for (const tr of snapshot.triggers || []) dbSet.add(tr.dbName || 'default');

  const dbs = Array.from(dbSet).sort((a, b) => (a === 'default' ? -1 : b === 'default' ? 1 : a.localeCompare(b)));

  return dbs.map((db) => {
    const dbKey = db.toLowerCase();
    const dbTables = (snapshot.tables || [])
      .filter((t) => (t.dbName || 'default').toLowerCase() === dbKey)
      .sort((a, b) => a.tableName.localeCompare(b.tableName));
    const dbViews = (snapshot.views || [])
      .filter((v) => (v.dbName || 'default').toLowerCase() === dbKey)
      .sort((a, b) => a.viewName.localeCompare(b.viewName));
    const dbRoutines = (snapshot.routines || [])
      .filter((r) => (r.dbName || 'default').toLowerCase() === dbKey)
      .sort((a, b) => a.routineName.localeCompare(b.routineName));
    const dbTriggers = (snapshot.triggers || [])
      .filter((tr) => (tr.dbName || 'default').toLowerCase() === dbKey);

    const tableNodes = dbTables.map((t) => {
      const attached = dbTriggers.filter((tr) => tr.targetTable.toLowerCase() === t.tableName.toLowerCase());
      return buildTableNode(db, t, attached);
    });

    const viewNodes: ExplorerNode[] = dbViews.map((v: ViewDTO) => ({
      id: `db:${db}/view:${v.viewName}`,
      kind: 'view',
      label: v.viewName,
      meta: 'view',
      title: v.querySql || `VIEW ${v.viewName}`,
      children: (v.columns || []).map((c) => ({
        id: `db:${db}/view:${v.viewName}/col:${c.name}`,
        kind: 'column' as const,
        label: c.name,
        meta: shortSqlType(c.logicalType || c.sqliteType),
        payload: { view: v, column: c },
      })),
      payload: v,
    }));

    const routineNodes: ExplorerNode[] = dbRoutines.map((r: RoutineDTO) => ({
      id: `db:${db}/routine:${r.routineName}`,
      kind: 'routine',
      label: `${r.routineName}(${r.parameters.length})`,
      meta: r.type === 'PROCEDURE' ? 'proc' : r.returnType ? shortSqlType(r.returnType) : 'fn',
      title: `${r.type} ${r.routineName}(${r.parameters.join(', ')})`,
      payload: r,
    }));

    const schemaChildren: ExplorerNode[] = [
      {
        id: `db:${db}/tables`,
        kind: 'table_group',
        label: 'tables',
        count: tableNodes.length,
        children: tableNodes,
        payload: { dbName: db },
      },
    ];

    if (viewNodes.length > 0 || showEmpty) {
      schemaChildren.push({
        id: `db:${db}/views`,
        kind: 'view_group',
        label: 'views',
        count: viewNodes.length,
        children: viewNodes,
        payload: { dbName: db },
      });
    }
    if (routineNodes.length > 0 || showEmpty) {
      schemaChildren.push({
        id: `db:${db}/routines`,
        kind: 'routine_group',
        label: 'functions',
        count: routineNodes.length,
        children: routineNodes,
        payload: { dbName: db },
      });
    }
    if (dbKey === 'default' && (installedExtensions.length > 0 || showEmpty)) {
      schemaChildren.push({
        id: `db:${db}/extensions`,
        kind: 'extension_group',
        label: 'extensions',
        count: installedExtensions.length,
        children: installedExtensions
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((ext) => ({
            id: `ext:${ext.id}`,
            kind: 'extension' as const,
            label: ext.name,
            meta: `v${ext.version}`,
            title: `${ext.name} (${ext.category})`,
            payload: ext,
          })),
      });
    }

    return {
      id: `db:${db}`,
      kind: 'schema',
      label: db,
      children: schemaChildren,
      payload: { dbName: db },
    };
  });
}

export function buildWorkspaceTree(entries: WorkspaceFsEntry[]): ExplorerNode[] {
  const map = new Map<string, ExplorerNode>();
  const roots: ExplorerNode[] = [];

  const sorted = [...entries].sort((a, b) => {
    const depthDiff = a.path.split('/').length - b.path.split('/').length;
    if (depthDiff !== 0) return depthDiff;
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  for (const entry of sorted) {
    const node: ExplorerNode = {
      id: `fs:${entry.path}`,
      kind: entry.kind === 'folder' ? 'fs_folder' : 'fs_file',
      label: entry.name,
      ext: entry.ext,
      title: entry.path,
      children: entry.kind === 'folder' ? [] : undefined,
      payload: entry,
    };
    map.set(entry.path, node);

    const slash = entry.path.lastIndexOf('/');
    const parentPath = slash <= 0 ? '/' : entry.path.slice(0, slash);
    const parent = map.get(parentPath);
    if (parent && parent.children) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortKids = (list: ExplorerNode[]) => {
    list.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'fs_folder' ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
    for (const n of list) {
      if (n.children) sortKids(n.children);
    }
  };
  sortKids(roots);
  return roots;
}

export function filterExplorerTree(
  nodes: ExplorerNode[],
  rawQuery: string
): { nodes: ExplorerNode[]; autoExpandIds: Set<string> } {
  const q = rawQuery.trim().toLowerCase();
  const autoExpandIds = new Set<string>();
  if (!q) return { nodes, autoExpandIds };

  const walk = (list: ExplorerNode[]): ExplorerNode[] => {
    const out: ExplorerNode[] = [];
    for (const n of list) {
      const selfMatch = n.label.toLowerCase().includes(q) || (n.meta ?? '').toLowerCase().includes(q);
      const filteredKids = n.children ? walk(n.children) : undefined;
      if (selfMatch || (filteredKids && filteredKids.length > 0)) {
        if (filteredKids && filteredKids.length > 0) autoExpandIds.add(n.id);
        out.push({
          ...n,
          children: selfMatch ? n.children : filteredKids,
        });
      }
    }
    return out;
  };

  return { nodes: walk(nodes), autoExpandIds };
}

export interface FlatTreeRow {
  node: ExplorerNode;
  depth: number;
  parentId: string | null;
}

export function flattenVisibleNodes(
  nodes: ExplorerNode[],
  expandedIds: Set<string>,
  depth = 0,
  parentId: string | null = null
): FlatTreeRow[] {
  const out: FlatTreeRow[] = [];
  for (const node of nodes) {
    out.push({ node, depth, parentId });
    if (node.children && node.children.length > 0 && expandedIds.has(node.id)) {
      out.push(...flattenVisibleNodes(node.children, expandedIds, depth + 1, node.id));
    }
  }
  return out;
}
