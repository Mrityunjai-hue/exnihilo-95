/**
 * Unit tests for Dynamic Database Tree, Live Catalog Introspection & Workspace VFS.
 */
import { describe, expect, it } from 'vitest';
import { SQLExecutor } from '../../engine/executor';
import { buildCatalogSnapshotFromExecutor } from '../../engine/worker/catalogAdapter';
import {
  createMemoryFsAdapter,
  normalizeVfsPath,
} from '../../engine/vfs/workspaceFs';
import {
  buildDatabaseTree,
  buildWorkspaceTree,
  filterExplorerTree,
  flattenVisibleNodes,
} from '../../components/Studio/workbench/treeModel';

describe('Dynamic Explorer & Catalog Introspection', () => {
  it('introspects real views, indexes, triggers, routines, and schemas from SQLite executor', async () => {
    const exec = new SQLExecutor();
    await exec.init();
    await exec.execute(
      `CREATE TABLE airlines (id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT);
       CREATE INDEX idx_airlines_name ON airlines(name);
       CREATE VIEW v_airlines AS SELECT id, name FROM airlines;`,
      'SQLite'
    );
    exec.getCatalog().createDatabase('analytics');
    exec.getCatalog().setRoutine('calc_tax', 'FUNCTION', ['amount'], 'SELECT amount * 0.1', 'REAL', 'default');

    const snap = buildCatalogSnapshotFromExecutor(exec);
    expect(snap.databases).toContain('default');
    expect(snap.databases).toContain('analytics');
    expect(snap.views?.some((v) => v.viewName === 'v_airlines')).toBe(true);
    expect(snap.routines?.some((r) => r.routineName === 'calc_tax')).toBe(true);
    const airlines = snap.tables.find((t) => t.tableName === 'airlines');
    expect(airlines?.indexes?.some((i) => i.name === 'idx_airlines_name')).toBe(true);

    const tree = buildDatabaseTree(snap, [{ id: 'ex.erd', name: 'Schema Diagram', version: '2.2.1', category: 'tools' }]);
    const defaultSchema = tree.find((n) => n.label === 'default');
    expect(defaultSchema?.children?.some((c) => c.kind === 'view_group' && c.count === 1)).toBe(true);
    expect(defaultSchema?.children?.some((c) => c.kind === 'routine_group' && c.count === 1)).toBe(true);
    expect(defaultSchema?.children?.some((c) => c.kind === 'extension_group' && c.count === 1)).toBe(true);

    // Analytics has zero views/routines, so empty groups stay hidden by default
    const analytics = tree.find((n) => n.label === 'analytics');
    expect(analytics?.children?.some((c) => c.kind === 'view_group')).toBe(false);

    // Show empty groups toggle exposes empty folders dynamically
    const withEmpty = buildDatabaseTree(snap, [], { showEmptyGroups: true });
    expect(withEmpty.find((n) => n.label === 'analytics')?.children?.some((c) => c.kind === 'view_group')).toBe(true);

    // Filter preserves ancestor path and marks it auto-expanded
    const filtered = filterExplorerTree(tree, 'idx_airlines');
    expect(filtered.nodes.length).toBe(1);
    expect(filtered.autoExpandIds.has('db:default')).toBe(true);
    expect(filtered.autoExpandIds.has('db:default/tables')).toBe(true);
    const flat = flattenVisibleNodes(filtered.nodes, filtered.autoExpandIds);
    expect(flat.some((r) => r.node.label === 'idx_airlines_name')).toBe(true);
  });

  it('handles nested Workspace VFS CRUD, sorting, duplicate, and traversal rejection', async () => {
    const fs = createMemoryFsAdapter();
    expect(() => normalizeVfsPath('/queries/../secret.sql')).toThrow();

    await fs.write('/queries/revenue.sql', 'SELECT 1;');
    await fs.mkdir('/datasets');
    await fs.write('/datasets/orders.csv', 'id,total\n1,42\n');
    const copy = await fs.duplicate('/queries/revenue.sql');
    expect(copy.name).toBe('revenue_copy.sql');
    expect(await fs.readText(copy.path)).toBe('SELECT 1;');

    await fs.rename('/queries/revenue.sql', '/datasets/revenue.sql');
    expect(await fs.readText('/datasets/revenue.sql')).toBe('SELECT 1;');

    await expect(fs.rename('/datasets', '/datasets/nested')).rejects.toThrow();

    const tree = buildWorkspaceTree(await fs.list());
    expect(tree.map((n) => n.label)).toEqual(['datasets', 'queries']);
    const datasets = tree[0];
    expect(datasets.children?.map((c) => c.label)).toEqual(['orders.csv', 'revenue.sql']);

    await fs.remove('/queries');
    expect((await fs.list()).some((e) => e.path.startsWith('/queries'))).toBe(false);
  });
});
