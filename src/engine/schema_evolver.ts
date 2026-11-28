/**
 * schema_evolver.ts — Non-Destructive Schema Evolution for Inferred Tables
 *
 * Safety Invariants:
 * 1. ONLY runs on existing tables with provenance `source === 'inferred'`.
 *    User-created DDL tables, CSV-imported tables, and AI-synthesized tables are NEVER auto-altered.
 * 2. Wrapped in try/catch — if ALTER TABLE fails (e.g. reserved word), silently yields to SQLite.
 * 3. Backfills coherent values matching active query predicates so follow-up filters return rows.
 */

import { inferColumnIntelligence } from './column_intelligence';
import { inferFakerFromColumnName } from './domain_dictionary';
import { SQLITE_DDL, LogicalType } from './inference';
import { resolveTableSource } from './worker/catalogAdapter';
import type { SessionCatalog } from './catalog';
import type { ColumnPredicateConstraint, PredicateExtractionResult } from './predicate_extractor';

const SQLITE_SYSTEM_COLS = new Set(['rowid', '_rowid_', 'oid']);

function inferColumnTypeForEvolution(colName: string, constraint?: ColumnPredicateConstraint): LogicalType {
  const sampleLit = constraint?.equals?.[0] ?? constraint?.inValues?.[0] ?? constraint?.min?.value ?? constraint?.max?.value;
  if (typeof sampleLit === 'number') {
    return Number.isInteger(sampleLit) ? 'INTEGER' : 'NUMERIC';
  }
  if (typeof sampleLit === 'boolean') return 'BOOLEAN';
  if (typeof sampleLit === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(sampleLit)) return 'DATE';
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(sampleLit)) return 'TIMESTAMP';
    return 'VARCHAR';
  }

  const n = colName.toLowerCase();
  if (n.endsWith('_at') || n.includes('timestamp')) return 'TIMESTAMP';
  if (n.endsWith('_date') || n === 'date' || n === 'dob') return 'DATE';
  if (n.startsWith('is_') || n.startsWith('has_')) return 'BOOLEAN';
  if (n.includes('price') || n.includes('amount') || n.includes('total') || n.includes('score') || n.includes('rate')) return 'NUMERIC';
  if (n.endsWith('_id') || n.includes('count') || n.includes('qty') || n === 'age') return 'INTEGER';
  return 'VARCHAR';
}

function generateEvolutionCellValue(
  tableName: string,
  colName: string,
  logicalType: LogicalType,
  rowIndex: number,
  constraint?: ColumnPredicateConstraint
): string | number {
  if (constraint && (rowIndex % 2 === 0 || rowIndex < 5)) {
    if (constraint.inValues.length > 0) return constraint.inValues[rowIndex % constraint.inValues.length];
    if (constraint.equals.length > 0) {
      const v = constraint.equals[rowIndex % constraint.equals.length];
      return typeof v === 'boolean' ? (v ? 1 : 0) : v;
    }
  }

  const fakerFn = inferFakerFromColumnName(colName);
  if (fakerFn) {
    const val = fakerFn();
    if (val !== undefined && val !== null) return val;
  }

  const intel = inferColumnIntelligence(colName, tableName);
  if (intel) {
    const val = intel.generate(rowIndex);
    if (val !== undefined && val !== null) return val;
  }

  const n = colName.toLowerCase();
  if (n.includes('tier') || n.includes('plan')) {
    return ['Bronze', 'Silver', 'Gold', 'Platinum'][rowIndex % 4];
  }

  switch (logicalType) {
    case 'INTEGER':
      return 1 + (rowIndex * 3);
    case 'NUMERIC':
      return Number((19.99 + rowIndex * 12.5).toFixed(2));
    case 'BOOLEAN':
      return rowIndex % 2 === 0 ? 1 : 0;
    case 'DATE':
      return new Date(Date.now() - rowIndex * 86400000).toISOString().split('T')[0];
    case 'TIMESTAMP':
      return new Date(Date.now() - rowIndex * 3600000).toISOString().replace('T', ' ').substring(0, 19);
    default: {
      const clean = colName.replace(/_/g, ' ');
      return `${clean.charAt(0).toUpperCase() + clean.slice(1)} #${rowIndex + 1}`;
    }
  }
}

export function evolveInferredSchemasBeforeExecution(params: {
  db: any;
  catalog: SessionCatalog;
  reusedTables: string[];
  predicates: PredicateExtractionResult;
}): string[] {
  const evolvedColumns: string[] = [];
  const { db, catalog, reusedTables, predicates } = params;
  if (!db || !catalog || reusedTables.length === 0) return evolvedColumns;

  try {
    for (const rawTable of reusedTables) {
      const tblName = rawTable.toLowerCase();
      const entry = catalog.get(tblName);
      if (!entry) continue;

      // CRITICAL SAFETY GUARD: Only auto-evolve inferred tables
      if (resolveTableSource(entry) !== 'inferred') continue;

      const referencedCols = predicates.referencedColumnsByTable[tblName] || [];
      if (referencedCols.length === 0) continue;

      let existingColSet: Set<string>;
      try {
        const pragmaRes = db.exec(`PRAGMA table_info("${tblName.replace(/"/g, '""')}");`);
        existingColSet = new Set(
          (pragmaRes?.[0]?.values || []).map((row: any[]) => String(row[1]).toLowerCase())
        );
      } catch {
        continue;
      }

      const missingCols = referencedCols.filter(
        (c) => c && !SQLITE_SYSTEM_COLS.has(c) && !existingColSet.has(c)
      );
      if (missingCols.length === 0) continue;

      // Fetch existing rowids once for coherent backfill
      let rowIds: number[] = [];
      try {
        const idRes = db.exec(`SELECT rowid FROM "${tblName.replace(/"/g, '""')}";`);
        rowIds = (idRes?.[0]?.values || []).map((r: any[]) => Number(r[0]));
      } catch {
        rowIds = [];
      }

      for (const colName of missingCols) {
        const constraint = predicates.constraints[`${tblName}.${colName}`] || predicates.constraints[colName];
        const logicalType = inferColumnTypeForEvolution(colName, constraint);
        const sqliteType = SQLITE_DDL[logicalType] || 'TEXT';

        try {
          const safeTbl = tblName.replace(/"/g, '""');
          const safeCol = colName.replace(/"/g, '""');
          db.run(`ALTER TABLE "${safeTbl}" ADD COLUMN "${safeCol}" ${sqliteType};`);

          if (rowIds.length > 0) {
            const stmt = db.prepare(`UPDATE "${safeTbl}" SET "${safeCol}" = ? WHERE rowid = ?;`);
            try {
              db.exec('BEGIN TRANSACTION;');
              for (let i = 0; i < rowIds.length; i++) {
                const val = generateEvolutionCellValue(tblName, colName, logicalType, i, constraint);
                stmt.run([val, rowIds[i]]);
              }
              db.exec('COMMIT;');
            } catch {
              try { db.exec('ROLLBACK;'); } catch {}
            } finally {
              stmt.free();
            }
          }

          entry.schema.columns.push({
            name: colName,
            logicalType,
            sqliteType,
            source: 'Auto-evolved inferred column',
          });
          evolvedColumns.push(`${tblName}.${colName}`);
        } catch {
          // Never abort user's query if ALTER TABLE fails; let SQLite report any real syntax error
        }
      }
    }
  } catch {
    // Fail-safe: evolution is purely assistive
  }

  return evolvedColumns;
}
