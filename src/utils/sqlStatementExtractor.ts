/**
 * sqlStatementExtractor.ts — Quote & Comment-Aware Semicolon Statement Boundary Resolver
 * Used by Desktop QueryEditor (Shift+Cmd/Ctrl+Enter) to isolate the single statement
 * enclosing the user's cursor without breaking on semicolons inside strings or comments.
 */

export interface StatementRange {
  from: number;
  to: number;
  sql: string;
}

export function splitSqlStatementsWithOffsets(sql: string): StatementRange[] {
  if (!sql) return [];
  const ranges: StatementRange[] = [];
  let start = 0;
  let i = 0;
  const n = sql.length;

  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < n) {
    const ch = sql[i];
    const next = i + 1 < n ? sql[i + 1] : '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (inSingle) {
      if (ch === "'" && next === "'") {
        i += 2;
        continue;
      }
      if (ch === '\\' && next) {
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i++;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && next === '"') {
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i++;
      continue;
    }
    if (inBacktick) {
      if (ch === '`') inBacktick = false;
      i++;
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      i++;
      continue;
    }
    if (ch === '`') {
      inBacktick = true;
      i++;
      continue;
    }

    if (ch === ';') {
      const slice = sql.slice(start, i + 1).trim();
      if (slice && slice !== ';') {
        ranges.push({ from: start, to: i + 1, sql: slice });
      }
      start = i + 1;
    }
    i++;
  }

  if (start < n) {
    const tail = sql.slice(start).trim();
    if (tail && tail !== ';') {
      ranges.push({ from: start, to: n, sql: tail });
    }
  }

  return ranges;
}

export function extractStatementUnderCursor(sql: string, cursorOffset: number): string {
  const ranges = splitSqlStatementsWithOffsets(sql);
  if (ranges.length === 0) return sql.trim();

  const clamped = Math.max(0, Math.min(cursorOffset, sql.length));
  for (const r of ranges) {
    if (clamped >= r.from && clamped <= r.to) {
      return r.sql;
    }
  }
  // If cursor is on trailing whitespace after last semicolon, run last statement
  return ranges[ranges.length - 1].sql;
}
