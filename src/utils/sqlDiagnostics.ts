/**
 * sqlDiagnostics.ts — Read-only offline SQL syntax diagnostics for Problems tab
 *
 * Calls `parse()` from `src/engine/parser.ts` strictly read-only — never mutates
 * engine state or synthetic data.
 */

import { parse, type Dialect } from '../engine/parser';

export interface SqlDiagnostic {
  id: string;
  severity: 'error' | 'warning';
  line: number;
  col: number;
  message: string;
}

export function analyzeSqlDiagnostics(sql: string, dialect: Dialect): SqlDiagnostic[] {
  const trimmed = sql.trim();
  if (!trimmed) return [];

  // Strip pure comments-only buffers
  const stripped = trimmed.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!stripped) return [];

  const diagnostics: SqlDiagnostic[] = [];

  try {
    const res = parse(trimmed, dialect);
    if (!res.ok) {
      const rawErr = res.raw as { location?: { start?: { line?: number; column?: number } }; message?: string };
      const line = Math.max(1, Number(rawErr?.location?.start?.line) || 1);
      const col = Math.max(1, Number(rawErr?.location?.start?.column) || 1);
      const msg = (res.message || 'Syntax error').replace(/\s+/g, ' ').trim().slice(0, 180);
      diagnostics.push({
        id: `err_${line}_${col}`,
        severity: 'error',
        line,
        col,
        message: msg,
      });
    }
  } catch (err) {
    diagnostics.push({
      id: 'err_1_1',
      severity: 'error',
      line: 1,
      col: 1,
      message: (err instanceof Error ? err.message : 'Unable to parse query').slice(0, 180),
    });
  }

  // Helpful non-blocking warning: SELECT * without LIMIT
  if (/^\s*SELECT\s+\*\s+FROM\b/i.test(stripped) && !/\bLIMIT\b|\bTOP\s+\d+\b|\bFETCH\s+FIRST\b/i.test(stripped)) {
    diagnostics.push({
      id: 'warn_select_star',
      severity: 'warning',
      line: 1,
      col: 1,
      message: 'SELECT * without a LIMIT clause may return large result sets on real tables.',
    });
  }

  return diagnostics;
}
