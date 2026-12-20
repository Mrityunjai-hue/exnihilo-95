/**
 * logical_stepper.ts — Offline Logical SQL Execution Visualizer & Result Storyteller
 *
 * Decomposes a single SELECT statement into logical execution stages:
 *   1. FROM / JOIN
 *   2. WHERE
 *   3. GROUP BY / HAVING
 *   4. SELECT / DISTINCT
 *   5. ORDER BY / LIMIT
 *
 * Executes staged preview queries (capped at 50 rows) against the live SQLite WASM session
 * with zero backend/LLM calls and generates plain-English narration per stage + result summaries.
 */

export interface LogicalStepStage {
  id: 'from' | 'where' | 'group' | 'select' | 'order';
  label: string;
  clauseSql: string;
  narration: string;
  columns: string[];
  rows: unknown[][];
  rowCount: number;
  rowDelta: number | null;
}

export interface ParsedSelectClauses {
  isDistinct: boolean;
  selectExpr: string;
  fromClause: string;
  whereClause?: string;
  groupByClause?: string;
  havingClause?: string;
  orderByClause?: string;
  limitClause?: string;
}

const MAX_PREVIEW_ROWS = 50;

/** Strips SQL line/block comments outside quoted strings */
function stripComments(sql: string): string {
  return sql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
    .replace(/;+\s*$/, '');
}

/** Finds top-level keyword indices outside parentheses and single/double/backtick quotes */
function findTopLevelClauses(sql: string): Array<{ keyword: string; index: number; end: number }> {
  const keywords = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT'];
  const hits: Array<{ keyword: string; index: number; end: number }> = [];
  let depth = 0;
  let quote: string | null = null;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      if (ch === quote && sql[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0) continue;

    // Must be at word boundary
    const prev = i === 0 ? ' ' : sql[i - 1];
    if (/[a-zA-Z0-9_]/.test(prev)) continue;

    const rest = sql.slice(i);
    for (const kw of keywords) {
      const pattern = kw.includes(' ')
        ? new RegExp(`^${kw.replace(' ', '\\s+')}(?=[\\s(;]|$)`, 'i')
        : new RegExp(`^${kw}(?=[\\s(;]|$)`, 'i');
      const m = rest.match(pattern);
      if (m) {
        hits.push({ keyword: kw, index: i, end: i + m[0].length });
        i += m[0].length - 1;
        break;
      }
    }
  }
  return hits;
}

/** Parses a single non-CTE, non-UNION SELECT into top-level logical clauses */
export function decomposeSelectQuery(rawSql: string): { ok: true; clauses: ParsedSelectClauses } | { ok: false; reason: string } {
  const sql = stripComments(rawSql);
  if (!sql) return { ok: false, reason: 'Empty query.' };
  if (/^WITH\b/i.test(sql)) {
    return { ok: false, reason: 'Common Table Expressions (WITH) use the Physical Execution Tree instead.' };
  }
  if (!/^SELECT\b/i.test(sql)) {
    return { ok: false, reason: 'Logical step-by-step playback supports single SELECT queries.' };
  }
  if (sql.includes(';')) {
    return { ok: false, reason: 'Select a single SELECT statement to step through its logical order.' };
  }

  const hits = findTopLevelClauses(sql);
  if (hits.some((h) => h.keyword === 'UNION')) {
    return { ok: false, reason: 'UNION queries use the Physical Execution Tree.' };
  }

  const selectHit = hits.find((h) => h.keyword === 'SELECT');
  const fromHit = hits.find((h) => h.keyword === 'FROM');
  if (!selectHit || !fromHit) {
    return { ok: false, reason: 'Query has no FROM clause — nothing to filter, join, or group.' };
  }

  const section = (kw: string): string | undefined => {
    const idx = hits.findIndex((h) => h.keyword === kw);
    if (idx === -1) return undefined;
    const start = hits[idx].end;
    const end = idx + 1 < hits.length ? hits[idx + 1].index : sql.length;
    const val = sql.slice(start, end).trim();
    return val || undefined;
  };

  const rawSelect = section('SELECT') || '*';
  const isDistinct = /^DISTINCT\b/i.test(rawSelect);
  const selectExpr = isDistinct ? rawSelect.replace(/^DISTINCT\s+/i, '').trim() : rawSelect;
  const fromClause = section('FROM') || '';
  if (!fromClause) {
    return { ok: false, reason: 'Could not extract FROM clause.' };
  }

  return {
    ok: true,
    clauses: {
      isDistinct,
      selectExpr,
      fromClause,
      whereClause: section('WHERE'),
      groupByClause: section('GROUP BY'),
      havingClause: section('HAVING'),
      orderByClause: section('ORDER BY'),
      limitClause: section('LIMIT'),
    },
  };
}

export type StageExecutorFn = (sql: string) => Promise<{
  ok: boolean;
  columns?: string[];
  rows?: unknown[][];
  rowCount?: number;
}>;

/** Builds and executes staged logical SQL queries, capping returned preview rows at 50 per stage */
export async function runLogicalStepPipeline(
  rawSql: string,
  executeFn: StageExecutorFn
): Promise<{ ok: true; stages: LogicalStepStage[] } | { ok: false; reason: string }> {
  const parsed = decomposeSelectQuery(rawSql);
  if (!parsed.ok) return parsed;
  const c = parsed.clauses;

  const definitions: Array<{
    id: LogicalStepStage['id'];
    label: string;
    sql: string;
    narration: (count: number, prev: number | null) => string;
  }> = [];

  const hasJoin = /\bJOIN\b/i.test(c.fromClause);
  definitions.push({
    id: 'from',
    label: hasJoin ? '1. FROM + JOIN' : '1. FROM',
    sql: `SELECT * FROM ${c.fromClause} LIMIT ${MAX_PREVIEW_ROWS};`,
    narration: (cnt) =>
      hasJoin
        ? `Combined tables from ${c.fromClause.slice(0, 60)}${c.fromClause.length > 60 ? '...' : ''} (${cnt} preview row${cnt === 1 ? '' : 's'}).`
        : `Loaded source rows from ${c.fromClause} (${cnt} preview row${cnt === 1 ? '' : 's'}).`,
  });

  if (c.whereClause) {
    const whereExpr = c.whereClause;
    definitions.push({
      id: 'where',
      label: '2. WHERE',
      sql: `SELECT * FROM ${c.fromClause} WHERE ${whereExpr} LIMIT ${MAX_PREVIEW_ROWS};`,
      narration: (cnt, prev) =>
        `Applied WHERE ${whereExpr.slice(0, 54)} — kept ${cnt}${prev !== null ? ` of ${prev}` : ''} row${cnt === 1 ? '' : 's'}.`,
    });
  }

  if (c.groupByClause || c.havingClause) {
    const grpParts = [
      `SELECT * FROM ${c.fromClause}`,
      c.whereClause ? `WHERE ${c.whereClause}` : '',
      c.groupByClause ? `GROUP BY ${c.groupByClause}` : '',
      c.havingClause ? `HAVING ${c.havingClause}` : '',
      `LIMIT ${MAX_PREVIEW_ROWS};`,
    ]
      .filter(Boolean)
      .join(' ');
    definitions.push({
      id: 'group',
      label: c.havingClause ? '3. GROUP BY + HAVING' : '3. GROUP BY',
      sql: grpParts,
      narration: (cnt, prev) =>
        `Collapsed rows by ${c.groupByClause || 'aggregate'}${c.havingClause ? ` & filtered HAVING ${c.havingClause.slice(0, 40)}` : ''} → ${cnt} group${cnt === 1 ? '' : 's'}${prev !== null ? ` (from ${prev})` : ''}.`,
    });
  }

  const selectSql = [
    `SELECT ${c.isDistinct ? 'DISTINCT ' : ''}${c.selectExpr}`,
    `FROM ${c.fromClause}`,
    c.whereClause ? `WHERE ${c.whereClause}` : '',
    c.groupByClause ? `GROUP BY ${c.groupByClause}` : '',
    c.havingClause ? `HAVING ${c.havingClause}` : '',
    `LIMIT ${MAX_PREVIEW_ROWS};`,
  ]
    .filter(Boolean)
    .join(' ');
  definitions.push({
    id: 'select',
    label: c.isDistinct ? '4. SELECT DISTINCT' : '4. SELECT',
    sql: selectSql,
    narration: (cnt, prev) =>
      `Projected requested columns${c.isDistinct ? ' and removed duplicates (DISTINCT)' : ''} — ${cnt} row${cnt === 1 ? '' : 's'}${prev !== null && cnt !== prev ? ` (was ${prev})` : ''}.`,
  });

  if (c.orderByClause || c.limitClause) {
    const orderSql = [
      `SELECT ${c.isDistinct ? 'DISTINCT ' : ''}${c.selectExpr}`,
      `FROM ${c.fromClause}`,
      c.whereClause ? `WHERE ${c.whereClause}` : '',
      c.groupByClause ? `GROUP BY ${c.groupByClause}` : '',
      c.havingClause ? `HAVING ${c.havingClause}` : '',
      c.orderByClause ? `ORDER BY ${c.orderByClause}` : '',
      c.limitClause ? `LIMIT ${c.limitClause}` : `LIMIT ${MAX_PREVIEW_ROWS}`,
    ]
      .filter(Boolean)
      .join(' ') + ';';
    definitions.push({
      id: 'order',
      label: c.limitClause ? '5. ORDER BY + LIMIT' : '5. ORDER BY',
      sql: orderSql,
      narration: (cnt, prev) =>
        `Sorted${c.orderByClause ? ` by ${c.orderByClause.slice(0, 48)}` : ''}${c.limitClause ? ` and capped with LIMIT ${c.limitClause}` : ''} → final ${cnt} row${cnt === 1 ? '' : 's'}${prev !== null && cnt !== prev ? ` (trimmed ${prev - cnt})` : ''}.`,
    });
  }

  const stages: LogicalStepStage[] = [];
  let prevCount: number | null = null;
  for (const def of definitions) {
    const res = await executeFn(def.sql);
    if (!res || !res.ok) continue;
    const rows = Array.isArray(res.rows) ? res.rows.slice(0, MAX_PREVIEW_ROWS) : [];
    const columns = Array.isArray(res.columns) ? res.columns : [];
    const count = typeof res.rowCount === 'number' ? res.rowCount : rows.length;
    stages.push({
      id: def.id,
      label: def.label,
      clauseSql: def.sql,
      narration: def.narration(count, prevCount),
      columns,
      rows,
      rowCount: count,
      rowDelta: prevCount === null ? null : count - prevCount,
    });
    prevCount = count;
  }

  if (stages.length === 0) {
    return { ok: false, reason: 'Could not run intermediate logical stages on this query.' };
  }
  return { ok: true, stages };
}

/** Offline 1-sentence Result Storyteller from result columns + rows (zero LLM calls) */
export function summarizeResultStory(
  columns: string[],
  rows: unknown[][]
): string | null {
  if (!columns || columns.length === 0 || !rows || rows.length === 0) return null;

  const rowCount = rows.length;
  // Find first non-id numeric column & first readable label column
  let labelIdx = -1;
  let numIdx = -1;

  for (let c = 0; c < columns.length; c++) {
    const name = columns[c].toLowerCase();
    const vals = rows.map((r) => r[c]).filter((v) => v !== null && v !== undefined && v !== '');
    if (vals.length === 0) continue;
    const numericCount = vals.filter((v) => typeof v !== 'boolean' && Number.isFinite(Number(v))).length;
    if (numIdx === -1 && numericCount >= vals.length * 0.8 && name !== 'id' && !name.endsWith('_id')) {
      numIdx = c;
    } else if (labelIdx === -1 && numericCount < vals.length * 0.5) {
      labelIdx = c;
    }
  }

  if (numIdx !== -1) {
    const nums = rows.map((r) => Number(r[numIdx])).filter((n) => Number.isFinite(n));
    const sum = nums.reduce((a, b) => a + b, 0);
    const maxVal = Math.max(...nums);
    const maxIdx = rows.findIndex((r) => Number(r[numIdx]) === maxVal);
    const colName = columns[numIdx];
    const fmt = (n: number) =>
      Math.abs(n) >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : Number(n.toFixed(2)).toString();

    if (sum > 0 && rowCount > 1 && maxIdx >= 0) {
      const share = ((maxVal / sum) * 100).toFixed(1);
      const topLabel = labelIdx !== -1 ? `"${String(rows[maxIdx][labelIdx]).slice(0, 28)}"` : `Row #${maxIdx + 1}`;
      return `${rowCount} row${rowCount === 1 ? '' : 's'} • Top record ${topLabel} leads "${colName}" at ${fmt(maxVal)} (${share}% of ${fmt(sum)} total).`;
    }
    return `${rowCount} row${rowCount === 1 ? '' : 's'} • "${colName}" ranges up to ${fmt(maxVal)} (total ${fmt(sum)}).`;
  }

  return `${rowCount} row${rowCount === 1 ? '' : 's'} across ${columns.length} column${columns.length === 1 ? '' : 's'}.`;
}
