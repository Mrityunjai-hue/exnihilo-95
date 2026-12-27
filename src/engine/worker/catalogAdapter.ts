/**
 * catalogAdapter.ts — Lightweight Main-Thread Catalog Store & Adapter
 *
 * Provides a pure, zero-dependency, JSON-serializable catalog wrapper
 * exposing the read-only interface consumed by SchemaTree, ERDViewer,
 * IDEShell, PocketSQLShell, and Autocomplete without loading the SQL engine
 * or Faker into the main browser thread.
 */

export type TableSource = 'inferred' | 'ai-synthesized' | 'imported' | 'user';

export interface ColumnDTO {
  name: string;
  logicalType: string;
  sqliteType: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  referencesTable?: string;
  referencesColumn?: string;
}

export interface IndexDTO {
  name: string;
  tableName: string;
  dbName: string;
  unique: boolean;
  columns: string[];
  origin: 'c' | 'u' | 'pk';
}

export interface ViewDTO {
  viewName: string;
  dbName: string;
  querySql: string;
  columns: ColumnDTO[];
}

export interface RoutineDTO {
  routineName: string;
  dbName: string;
  type: 'FUNCTION' | 'PROCEDURE';
  parameters: string[];
  returnType?: string;
  body: string;
}

export interface TriggerDTO {
  triggerName: string;
  targetTable: string;
  dbName: string;
  timing: 'BEFORE' | 'AFTER' | 'INSTEAD OF';
  event: 'INSERT' | 'UPDATE' | 'DELETE';
  body: string;
}

export interface TableEntryDTO {
  tableName: string;
  dbName: string;
  rowCount: number;
  isUserCreated: boolean;
  source?: TableSource;
  ddl?: string;
  recentlyTouched?: boolean;
  columns: ColumnDTO[];
  indexes?: IndexDTO[];
  triggers?: string[];
  sampleRows?: unknown[][]; // First 3 rows for preview & Copilot grounding
}

export interface CatalogSnapshotDTO {
  databases: string[];
  tables: TableEntryDTO[];
  views?: ViewDTO[];
  routines?: RoutineDTO[];
  triggers?: TriggerDTO[];
  version: number;
}

export interface ReadOnlyCatalogEntry {
  tableName: string;
  dbName: string;
  rowCount: number;
  isUserDefined: boolean;
  source?: TableSource;
  ddl?: string;
  recentlyTouched?: boolean;
  schema: {
    columns: ColumnDTO[];
  };
  columns?: ColumnDTO[]; // Convenience accessor matching schema.columns
  sampleRows?: unknown[][];
}

export class ReadOnlyCatalogAdapter {
  private snapshot: CatalogSnapshotDTO;
  private tablesMap: Map<string, TableEntryDTO> = new Map();

  constructor(snapshot: CatalogSnapshotDTO) {
    this.snapshot = snapshot || { databases: ['default'], tables: [], version: 0 };
    for (const t of this.snapshot.tables || []) {
      const dbKey = (t.dbName || 'default').toLowerCase();
      const tblKey = t.tableName.toLowerCase();
      this.tablesMap.set(`${dbKey}.${tblKey}`, t);
      // Flat accessor for default db
      if (dbKey === 'default') {
        this.tablesMap.set(tblKey, t);
      }
    }
  }

  getDatabases(): string[] {
    return this.snapshot.databases && this.snapshot.databases.length > 0
      ? this.snapshot.databases
      : ['default'];
  }

  getDatabaseNames(): string[] {
    return this.getDatabases();
  }

  private toReadOnlyEntry(t: TableEntryDTO): ReadOnlyCatalogEntry {
    return {
      tableName: t.tableName,
      dbName: t.dbName || 'default',
      rowCount: t.rowCount,
      isUserDefined: t.isUserCreated,
      source: t.source,
      ddl: t.ddl,
      recentlyTouched: t.recentlyTouched,
      schema: {
        columns: t.columns || [],
      },
      columns: t.columns || [],
      sampleRows: t.sampleRows,
    };
  }

  getAll(): ReadOnlyCatalogEntry[] {
    return (this.snapshot.tables || []).map((t) => this.toReadOnlyEntry(t));
  }

  getTable(name: string, dbName: string = 'default'): TableEntryDTO | undefined {
    const key = `${dbName.toLowerCase()}.${name.toLowerCase()}`;
    return this.tablesMap.get(key) || this.tablesMap.get(name.toLowerCase());
  }

  get(name: string, dbName: string = 'default'): ReadOnlyCatalogEntry | undefined {
    const t = this.getTable(name, dbName);
    return t ? this.toReadOnlyEntry(t) : undefined;
  }

  has(name: string, dbName: string = 'default'): boolean {
    return this.getTable(name, dbName) !== undefined;
  }

  getDatabase(dbName: string) {
    const targetDb = dbName.toLowerCase();
    const tables = new Map<string, ReadOnlyCatalogEntry>();
    for (const t of this.snapshot.tables || []) {
      if ((t.dbName || 'default').toLowerCase() === targetDb) {
        tables.set(t.tableName.toLowerCase(), this.toReadOnlyEntry(t));
      }
    }
    const views = new Map<string, ViewDTO>();
    for (const v of this.snapshot.views || []) {
      if ((v.dbName || 'default').toLowerCase() === targetDb) views.set(v.viewName.toLowerCase(), v);
    }
    const routines = new Map<string, RoutineDTO>();
    for (const r of this.snapshot.routines || []) {
      if ((r.dbName || 'default').toLowerCase() === targetDb) routines.set(r.routineName.toLowerCase(), r);
    }
    const triggers = new Map<string, TriggerDTO>();
    for (const tr of this.snapshot.triggers || []) {
      if ((tr.dbName || 'default').toLowerCase() === targetDb) triggers.set(tr.triggerName.toLowerCase(), tr);
    }
    return {
      name: dbName,
      tables,
      views,
      routines,
      triggers,
    };
  }

  toAutocompleteMap(): Record<string, string[]> {
    const map: Record<string, string[]> = {};
    for (const t of this.snapshot.tables || []) {
      map[t.tableName] = (t.columns || []).map((c) => c.name);
    }
    return map;
  }
}

/**
 * Resolves table provenance from catalog entry metadata without importing heavy engine modules.
 */
export function resolveTableSource(entry: { isUserDefined?: boolean; schema?: { columns?: Array<{ source?: string }> } }): TableSource {
  const cols = entry.schema?.columns || [];
  if (cols.some((c) => c?.source === 'csv_import')) return 'imported';
  if (cols.some((c) => c?.source === 'ai_synthesized' || c?.source === 'ai-synthesized')) return 'ai-synthesized';
  if (entry.isUserDefined) return 'user';
  return 'inferred';
}

/**
 * Extracts a JSON-serializable CatalogSnapshotDTO from any SQLExecutor-compatible instance.
 */
export function buildCatalogSnapshotFromExecutor(
  exec: {
    getCatalog: () => {
      getDatabaseNames?: () => string[];
      getAll?: () => any[];
      getAllViews?: () => any[];
      getAllRoutines?: () => any[];
      getAllTriggers?: () => any[];
    };
    getTableForeignKeys?: (tableName: string) => Array<{ from: string; toTable: string; toCol: string }>;
    getTableIndexes?: (tableName: string) => Array<{ name: string; unique: boolean; columns: string[]; origin: 'c' | 'u' | 'pk' }>;
    getViewColumns?: (viewName: string) => Array<{ name: string; sqliteType: string }>;
    getTableSampleRows?: (tableName: string, limit?: number) => unknown[][];
    getTableDdl?: (tableName: string) => string;
  },
  touchedTables?: Set<string>
): CatalogSnapshotDTO {
  const cat = exec.getCatalog();
  const dbNames = cat.getDatabaseNames ? cat.getDatabaseNames() : ['default'];
  const entries = cat.getAll ? cat.getAll() : [];

  const tables: TableEntryDTO[] = entries.map((entry: any) => {
    const fks = exec.getTableForeignKeys ? exec.getTableForeignKeys(entry.tableName) : [];
    const fkMap = new Map<string, { table: string; column: string }>();
    fks.forEach((f) => fkMap.set(f.from.toLowerCase(), { table: f.toTable, column: f.toCol }));

    const sampleRows = exec.getTableSampleRows ? exec.getTableSampleRows(entry.tableName, 3) : [];
    const ddl = exec.getTableDdl ? exec.getTableDdl(entry.tableName) : '';
    const source = resolveTableSource(entry);
    const dbName = entry.dbName || 'default';
    const rawIndexes = exec.getTableIndexes ? exec.getTableIndexes(entry.tableName) : [];
    const indexes: IndexDTO[] = rawIndexes.map((idx) => ({
      ...idx,
      tableName: entry.tableName,
      dbName,
    }));

    return {
      tableName: entry.tableName,
      dbName,
      rowCount: entry.rowCount,
      isUserCreated: Boolean(entry.isUserDefined),
      source,
      ddl,
      recentlyTouched: touchedTables ? touchedTables.has(String(entry.tableName).toLowerCase()) : false,
      columns: (entry.schema?.columns || []).map((col: any) => {
        const colName = col?.name || String(col);
        const colLower = colName.toLowerCase();
        const fk = fkMap.get(colLower) || col?.references;
        return {
          name: colName,
          logicalType: col?.logicalType || 'VARCHAR',
          sqliteType: col?.sqliteType || 'TEXT',
          isPrimaryKey: Boolean(col?.isPrimaryKey || colLower === 'id' || colLower === `${String(entry.tableName).toLowerCase()}_id`),
          isForeignKey: Boolean(fk),
          referencesTable: fk?.table,
          referencesColumn: fk?.column || 'id',
        };
      }),
      indexes,
      triggers: Array.isArray(entry.triggers) ? [...entry.triggers] : [],
      sampleRows,
    };
  });

  const views: ViewDTO[] = (cat.getAllViews ? cat.getAllViews() : []).map((v: any) => {
    const viewCols = exec.getViewColumns ? exec.getViewColumns(v.viewName) : [];
    return {
      viewName: String(v.viewName),
      dbName: String(v.dbName || 'default'),
      querySql: String(v.querySql || ''),
      columns: viewCols.map((c) => ({
        name: c.name,
        logicalType: c.sqliteType || 'TEXT',
        sqliteType: c.sqliteType || 'TEXT',
      })),
    };
  });

  const routines: RoutineDTO[] = (cat.getAllRoutines ? cat.getAllRoutines() : []).map((r: any) => ({
    routineName: String(r.routineName),
    dbName: String(r.dbName || 'default'),
    type: r.type === 'PROCEDURE' ? 'PROCEDURE' : 'FUNCTION',
    parameters: Array.isArray(r.parameters) ? r.parameters.map(String) : [],
    returnType: r.returnType ? String(r.returnType) : undefined,
    body: String(r.body || ''),
  }));

  const triggers: TriggerDTO[] = (cat.getAllTriggers ? cat.getAllTriggers() : []).map((tr: any) => ({
    triggerName: String(tr.triggerName),
    targetTable: String(tr.targetTable || ''),
    dbName: String(tr.dbName || 'default'),
    timing: tr.timing || 'AFTER',
    event: tr.event || 'INSERT',
    body: String(tr.body || ''),
  }));

  return {
    databases: dbNames.length > 0 ? dbNames : ['default'],
    tables,
    views,
    routines,
    triggers,
    version: Date.now(),
  };
}
