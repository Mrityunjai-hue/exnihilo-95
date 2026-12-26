/**
 * src/engine/cdo/cdoRules.ts — Comprehensive Deterministic Chief Debugging Officer (CDO) Rules
 *
 * Zero-API, instant (<5ms) diagnostic + 1-click auto-fix pipeline covering 18+ real SQL bugs,
 * live catalog schema/alias/FK inference, ML/CV/NLP RealityChecks, and Runtime/CDN failures.
 *
 * Every SQL rewrite rule produces safe, previewed inline diffs verified against ExNihilo's parser.
 */

import type { CdoChecklistScenario, CdoContextEvent, CdoFinding } from './cdoTypes';

export interface CdoTableSchema {
  tableName: string;
  columns: string[];
}

const AGG_RE = /\b(?:AVG|SUM|COUNT|MIN|MAX)\s*\(/i;
const SQL_KEYWORDS = new Set([
  'SELECT', 'DISTINCT', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'OUTER', 'NATURAL',
  'ON', 'USING', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'TOP', 'AS', 'AND', 'OR',
  'NOT', 'IN', 'IS', 'NULL', 'LIKE', 'ILIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'UNION', 'ALL',
  'WITH', 'TRUE', 'FALSE', 'CAST', 'ROUND', 'SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'COALESCE', 'IFNULL', 'DATE_FORMAT',
  'STRFTIME', 'LOWER', 'UPPER', 'TRIM', 'LENGTH', 'NOW', 'CURRENT_TIMESTAMP', 'CURRENT_DATE', 'DISTINCT',
]);

const KEYWORD_TYPOS: Array<[RegExp, string, string]> = [
  [/^\s*(SELEC|SLECT|SELCT|SEECT|SLEECT)\b/i, 'SELECT', 'SELEC/SLECT'],
  [/\b(FORM|FRMO|FOM|FR0M)\b/gi, 'FROM', 'FORM'],
  [/\b(WHER|WHRE|WEHRE|WERE)\b/gi, 'WHERE', 'WHER'],
  [/\b(JION|JON|JOI)\b/gi, 'JOIN', 'JION'],
  [/\b(INNR|INER)\s+JOIN\b/gi, 'INNER JOIN', 'INNR JOIN'],
  [/\b(LFT|LEF)\s+JOIN\b/gi, 'LEFT JOIN', 'LFT JOIN'],
  [/\b(RGHT|RIHT)\s+JOIN\b/gi, 'RIGHT JOIN', 'RGHT JOIN'],
  [/\b(GROP|GROU|GRUP)\s+BY\b/gi, 'GROUP BY', 'GROP BY'],
  [/\b(ORDR|ODER|ORDRE)\s+BY\b/gi, 'ORDER BY', 'ORDR BY'],
  [/\b(HAVNG|HVING|HAVIN)\b/gi, 'HAVING', 'HAVNG'],
  [/\b(LIMT|LMIT|LIIMT)\b/gi, 'LIMIT', 'LIMT'],
  [/\b(DISTINT|DISCTINCT|DISTNCT)\b/gi, 'DISTINCT', 'DISTINT'],
];

/** Bounded Levenshtein edit distance (small identifier typos only). */
export function editDistance(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (Math.abs(s.length - t.length) > 3) return 99;
  const dp: number[] = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const tmp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[t.length];
}

export function findClosestIdentifier(target: string, candidates: string[], maxDist = 2): string | null {
  const clean = target.replace(/["`\[\]]/g, '').trim();
  if (clean.length < 3 || candidates.length === 0) return null;
  let best: string | null = null;
  let bestDist = maxDist + 1;
  for (const c of candidates) {
    if (c.toLowerCase() === clean.toLowerCase()) return null;
    const d = editDistance(clean, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/** Strips SQL comments and replaces string literal contents with spaces (preserving length & newlines). */
function maskCommentsAndStrings(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/'(?:''|[^'])*'/g, (m) => "'" + m.slice(1, -1).replace(/[^\n]/g, ' ') + "'");
}

function splitTopLevelCommas(expr: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  let inSingle = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === "'") {
      inSingle = !inSingle;
      cur += ch;
      continue;
    }
    if (!inSingle) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function getLineNumber(sql: string, index: number): number {
  return sql.slice(0, Math.max(0, index)).split(/\r?\n/).length;
}

function parseBoundTables(stripped: string): Array<{ table: string; alias: string }> {
  const bound: Array<{ table: string; alias: string }> = [];
  const re = /\b(?:FROM|JOIN)\s+["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/gi;
  for (const m of stripped.matchAll(re)) {
    const table = m[1];
    const maybeAlias = m[2];
    const alias =
      maybeAlias && !SQL_KEYWORDS.has(maybeAlias.toUpperCase())
        ? maybeAlias
        : table;
    bound.push({ table, alias });
  }
  return bound;
}

// ── 1. Keyword Typo Fixer (FORM, WHER, JION, GROP BY, ORDR BY, etc.) ────────
export function detectKeywordTypo(sql: string): {
  title: string;
  summary: string;
  evidence: string;
  diff: { before: string; after: string };
  nextSql: string;
} | null {
  const masked = maskCommentsAndStrings(sql);
  for (const [re, right] of KEYWORD_TYPOS) {
    re.lastIndex = 0;
    const m = re.exec(masked);
    if (!m || m.index === undefined) continue;
    const bad = sql.slice(m.index, m.index + m[0].length).trim();
    // Skip accidental column/table match where lowercase word is inside FROM <name>
    if (/^(FORM|WERE)$/i.test(bad) && m.index > 0 && /\b(SELECT|AS|,)\s*$/i.test(masked.slice(Math.max(0, m.index - 12), m.index))) {
      continue;
    }
    const ln = getLineNumber(sql, m.index);
    const nextSql = sql.slice(0, m.index) + right + sql.slice(m.index + m[0].length);
    return {
      title: `Keyword typo "${bad}" → "${right}"`,
      summary: `Misspelled SQL keyword on line ${ln}.`,
      evidence: `Line ${ln}`,
      diff: { before: bad, after: right },
      nextSql,
    };
  }
  return null;
}

// ── 2. Unbalanced Parentheses & Unclosed Quotes ─────────────────────────────
export function detectUnbalancedSyntax(strippedSql: string): {
  id: string;
  title: string;
  summary: string;
  evidence: string;
} | null {
  let inSingle = false;
  let inDouble = false;
  let parenDepth = 0;
  let firstOpenParenLine = 1;
  let line = 1;

  for (let i = 0; i < strippedSql.length; i++) {
    const ch = strippedSql[i];
    if (ch === '\n') line++;
    if (ch === "'" && !inDouble) {
      if (inSingle && strippedSql[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble) {
      if (ch === '(') {
        if (parenDepth === 0) firstOpenParenLine = line;
        parenDepth++;
      } else if (ch === ')') {
        parenDepth--;
        if (parenDepth < 0) {
          return {
            id: 'sql_extra_paren',
            title: 'Extra closing parenthesis ")"',
            summary: `Found an unmatched ")" around line ${line}.`,
            evidence: `Line ${line}`,
          };
        }
      }
    }
  }
  if (inSingle) {
    return {
      id: 'sql_unclosed_single_quote',
      title: "Unclosed string quote (')",
      summary: 'A single-quoted string literal was opened but never closed.',
      evidence: `Line ${line}`,
    };
  }
  if (inDouble) {
    return {
      id: 'sql_unclosed_double_quote',
      title: 'Unclosed identifier quote (")',
      summary: 'A double-quoted identifier was opened but never closed.',
      evidence: `Line ${line}`,
    };
  }
  if (parenDepth > 0) {
    return {
      id: 'sql_unclosed_paren',
      title: `Unclosed parenthesis (${parenDepth} missing ")")`,
      summary: `Opened "(" around line ${firstOpenParenLine} without a matching closing ")".`,
      evidence: `Line ${firstOpenParenLine}`,
    };
  }
  return null;
}

// ── 3. Empty / Dangling Incomplete Clause ───────────────────────────────────
export function detectIncompleteClause(sql: string): {
  title: string;
  summary: string;
  evidence: string;
} | null {
  const stripped = maskCommentsAndStrings(sql).replace(/;\s*$/, '').trim();
  const checks: Array<[RegExp, string, string]> = [
    [/\bFROM\s*(?=$|\b(?:WHERE|JOIN|INNER|LEFT|RIGHT|FULL|CROSS|GROUP|HAVING|ORDER|LIMIT)\b)/i, 'FROM', 'Specify a table name after FROM.'],
    [/\bJOIN\s*(?=$|\b(?:ON|USING|WHERE|GROUP|HAVING|ORDER|LIMIT)\b)/i, 'JOIN', 'Specify a table name after JOIN.'],
    [/\bWHERE\s*(?=$|\b(?:GROUP|HAVING|ORDER|LIMIT)\b)/i, 'WHERE', 'Add a filter condition after WHERE (or remove WHERE).'],
    [/\bON\s*(?=$|\b(?:WHERE|JOIN|INNER|LEFT|RIGHT|FULL|CROSS|GROUP|HAVING|ORDER|LIMIT)\b)/i, 'ON', 'Add a join condition like `a.id = b.a_id` after ON.'],
    [/\bGROUP\s+BY\s*(?=$|\b(?:HAVING|ORDER|LIMIT)\b)/i, 'GROUP BY', 'Add column name(s) after GROUP BY.'],
    [/\bHAVING\s*(?=$|\b(?:ORDER|LIMIT)\b)/i, 'HAVING', 'Add an aggregate condition after HAVING.'],
    [/\bORDER\s+BY\s*(?=$|\bLIMIT\b)/i, 'ORDER BY', 'Add column name(s) after ORDER BY.'],
    [/\bLIMIT\s*$/i, 'LIMIT', 'Add a row count number after LIMIT (e.g. LIMIT 20).'],
  ];
  for (const [re, kw, msg] of checks) {
    const m = stripped.match(re);
    if (m && m.index !== undefined) {
      const ln = getLineNumber(sql, m.index);
      return { title: `Incomplete ${kw} clause`, summary: msg, evidence: `Line ${ln}` };
    }
  }
  return null;
}

// ── 4. Missing FROM Clause (infers table + alias from live catalog!) ────────
export function detectMissingFromClause(
  sql: string,
  tableNames: string[] = [],
  tableSchemas: CdoTableSchema[] = []
): {
  title: string;
  summary: string;
  evidence: string;
  checkPrompt: string;
  diff: { before: string; after: string };
  fixLabel?: string;
  nextSql?: string;
} | null {
  const stripped = maskCommentsAndStrings(sql).trim();
  if (!/^\s*SELECT\b/i.test(stripped)) return null;
  if (/\bFROM\b/i.test(stripped)) return null;
  const hasClauses = /\b(JOIN|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY)\b/i.test(stripped);
  const hasColDot = /\b[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*/.test(stripped);
  if (!hasClauses && !hasColDot) return null;

  const joinedAliases = new Set<string>();
  const joinedTables = new Set<string>();
  for (const m of stripped.matchAll(/\bJOIN\s+["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/gi)) {
    const tbl = m[1].toLowerCase();
    joinedTables.add(tbl);
    if (m[2] && !SQL_KEYWORDS.has(m[2].toUpperCase())) joinedAliases.add(m[2].toLowerCase());
    else joinedAliases.add(tbl);
  }

  const orphanColsByAlias = new Map<string, Set<string>>();
  for (const m of stripped.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g)) {
    const al = m[1].toLowerCase();
    const col = m[2].toLowerCase();
    if (joinedAliases.has(al)) continue;
    const s = orphanColsByAlias.get(al) ?? new Set<string>();
    s.add(col);
    orphanColsByAlias.set(al, s);
  }

  // Also grab unqualified columns in SELECT when there are no `alias.col` refs
  const unqualCols = new Set<string>();
  if (orphanColsByAlias.size === 0) {
    const selPart = stripped.match(/^\s*SELECT\s+(?:DISTINCT\s+)?([\s\S]*?)(?=\b(?:JOIN|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b|$)/i)?.[1] ?? '';
    for (const m of selPart.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g)) {
      const w = m[1].toLowerCase();
      if (!SQL_KEYWORDS.has(w.toUpperCase())) unqualCols.add(w);
    }
  }

  const lines = sql.split(/\r?\n/);
  const insertAt = Math.max(
    1,
    lines.findIndex((l) => /^\s*(?:(?:INNER|LEFT|RIGHT|FULL|CROSS|NATURAL)?\s*(?:OUTER\s+)?JOIN|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b/i.test(l))
  );

  const allKnownTables =
    tableSchemas.length > 0
      ? tableSchemas
      : tableNames.map((tableName) => ({ tableName, columns: [] as string[] }));

  let inferredTable: string | null = null;
  let inferredAlias: string | null = null;
  const firstOrphan = Array.from(orphanColsByAlias.entries())[0];

  if (firstOrphan) {
    const [alias, cols] = firstOrphan;
    inferredAlias = alias;
    let bestScore = -1;
    for (const tbl of allKnownTables) {
      const lowName = tbl.tableName.toLowerCase();
      if (joinedTables.has(lowName)) continue;
      let score = 0;
      if (lowName === alias) score += 10;
      else if (lowName.startsWith(alias)) score += 4;
      if (tbl.columns.length > 0) {
        const lowCols = new Set(tbl.columns.map((c) => c.toLowerCase()));
        for (const c of cols) if (lowCols.has(c)) score += 5;
      }
      if (score > bestScore && score >= 4) {
        bestScore = score;
        inferredTable = tbl.tableName;
      }
    }
  } else if (unqualCols.size > 0 && tableSchemas.length > 0) {
    let bestScore = 0;
    for (const tbl of tableSchemas) {
      if (joinedTables.has(tbl.tableName.toLowerCase())) continue;
      const lowCols = new Set(tbl.columns.map((c) => c.toLowerCase()));
      let hits = 0;
      for (const c of unqualCols) if (lowCols.has(c)) hits++;
      if (hits > bestScore) {
        bestScore = hits;
        inferredTable = tbl.tableName;
      }
    }
  }

  const fromLine = inferredTable
    ? `FROM ${inferredTable}${inferredAlias && inferredAlias !== inferredTable.toLowerCase() ? ` ${inferredAlias}` : ''}`
    : null;

  let nextSql: string | undefined;
  if (fromLine) {
    const copy = [...lines];
    const targetIdx = insertAt >= 0 && insertAt < copy.length ? insertAt : copy.length;
    if (targetIdx > 0 && copy[targetIdx - 1].trim() === '') copy[targetIdx - 1] = fromLine;
    else copy.splice(targetIdx, 0, fromLine);
    nextSql = copy.join('\n');
  }

  const evidenceLine = insertAt >= 0 ? `Line ${insertAt + 1}` : 'Line 1';
  if (fromLine && inferredTable) {
    return {
      title: inferredAlias
        ? `Missing FROM clause (${inferredAlias} → ${inferredTable})`
        : `Missing FROM clause (matched ${inferredTable})`,
      summary: inferredAlias
        ? `Query references "${inferredAlias}." without a FROM table. Matched "${inferredTable}" from your live catalog.`
        : `Columns match table "${inferredTable}" in your live catalog.`,
      evidence: evidenceLine,
      checkPrompt: `Confirm "${inferredTable}" is the base table.`,
      diff: { before: '(no FROM clause)', after: fromLine },
      fixLabel: `Insert ${fromLine}`,
      nextSql,
    };
  }

  return {
    title: 'Missing FROM clause',
    summary: 'SELECT references table columns or JOIN without specifying a base FROM table first.',
    evidence: evidenceLine,
    checkPrompt: inferredAlias
      ? `Add "FROM <table_name> ${inferredAlias}" right after SELECT.`
      : 'Add a FROM <table> line right after your SELECT columns.',
    diff: { before: '(no FROM clause)', after: inferredAlias ? `FROM <table> ${inferredAlias}` : 'FROM <table>' },
  };
}

// ── 5. Trailing / Double Comma Fixes ────────────────────────────────────────
export function detectTrailingCommaBeforeClause(sql: string): {
  title: string;
  summary: string;
  evidence: string;
  diff: { before: string; after: string };
  nextSql: string;
} | null {
  const doubleComma = sql.match(/,\s*,/);
  if (doubleComma && doubleComma.index !== undefined) {
    const ln = getLineNumber(sql, doubleComma.index);
    const nextSql = sql.slice(0, doubleComma.index) + ',' + sql.slice(doubleComma.index + doubleComma[0].length);
    return {
      title: 'Duplicate comma (`, ,`)',
      summary: `Empty expression between two commas on line ${ln}.`,
      evidence: `Line ${ln}`,
      diff: { before: doubleComma[0], after: ',' },
      nextSql,
    };
  }

  const re = /,(\s*)(FROM|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b/i;
  const m = sql.match(re);
  if (!m || m.index === undefined) return null;
  const beforeIdx = getLineNumber(sql, m.index);
  const kw = m[2].replace(/\s+/g, ' ').toUpperCase();
  const nextSql = sql.slice(0, m.index) + sql.slice(m.index + 1);
  return {
    title: `Trailing comma before ${kw}`,
    summary: `Remove the extra comma on line ${beforeIdx} right before ${kw}.`,
    evidence: `Line ${beforeIdx}`,
    diff: { before: `, ${kw}`, after: kw },
    nextSql,
  };
}

// ── 6. Broken Boolean Ops (`==`, `&&`, `WHERE AND`, trailing `AND`/`OR`) ───
export function detectBooleanSyntaxMistakes(sql: string): {
  id: string;
  title: string;
  summary: string;
  evidence: string;
  diff: { before: string; after: string };
  nextSql: string;
} | null {
  const masked = maskCommentsAndStrings(sql);
  const eqEq = masked.match(/==/);
  if (eqEq && eqEq.index !== undefined) {
    const ln = getLineNumber(sql, eqEq.index);
    return {
      id: 'sql_double_equals',
      title: 'Use single "=" instead of "==" in SQL',
      summary: `SQL uses "=" for equality comparisons (line ${ln}).`,
      evidence: `Line ${ln}`,
      diff: { before: '==', after: '=' },
      nextSql: sql.slice(0, eqEq.index) + '=' + sql.slice(eqEq.index + 2),
    };
  }
  const ampAmp = masked.match(/&&/);
  if (ampAmp && ampAmp.index !== undefined) {
    const ln = getLineNumber(sql, ampAmp.index);
    return {
      id: 'sql_double_amp',
      title: 'Use "AND" instead of "&&" in SQL',
      summary: `Standard SQL uses the AND keyword (line ${ln}).`,
      evidence: `Line ${ln}`,
      diff: { before: '&&', after: 'AND' },
      nextSql: sql.slice(0, ampAmp.index) + 'AND' + sql.slice(ampAmp.index + 2),
    };
  }
  const whereAnd = masked.match(/\bWHERE\s+(AND|OR)\b/i);
  if (whereAnd && whereAnd.index !== undefined) {
    const ln = getLineNumber(sql, whereAnd.index);
    return {
      id: 'sql_where_leading_op',
      title: `Leading "${whereAnd[1].toUpperCase()}" right after WHERE`,
      summary: `Remove the extra "${whereAnd[1].toUpperCase()}" immediately after WHERE on line ${ln}.`,
      evidence: `Line ${ln}`,
      diff: { before: `WHERE ${whereAnd[1].toUpperCase()}`, after: 'WHERE' },
      nextSql: sql.slice(0, whereAnd.index) + 'WHERE' + sql.slice(whereAnd.index + whereAnd[0].length),
    };
  }
  const trailingOp = masked.match(/\b(AND|OR)(\s*)(?=$|;|\b(?:GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b)/i);
  if (trailingOp && trailingOp.index !== undefined) {
    const ln = getLineNumber(sql, trailingOp.index);
    return {
      id: 'sql_trailing_bool_op',
      title: `Dangling "${trailingOp[1].toUpperCase()}" with no condition`,
      summary: `Remove the unfinished "${trailingOp[1].toUpperCase()}" on line ${ln} or add a condition after it.`,
      evidence: `Line ${ln}`,
      diff: { before: `${trailingOp[1].toUpperCase()} ...`, after: '(removed)' },
      nextSql: (sql.slice(0, trailingOp.index).trimEnd() + sql.slice(trailingOp.index + trailingOp[1].length)).replace(/[ \t]+\n/g, '\n'),
    };
  }
  return null;
}

// ── 7. Missing Comma Between Multi-Line SELECT Items ────────────────────────
export function detectMissingSelectComma(sql: string): {
  title: string;
  summary: string;
  evidence: string;
  diff: { before: string; after: string };
  nextSql: string;
} | null {
  const m = maskCommentsAndStrings(sql).match(/^\s*SELECT\s+(?:DISTINCT\s+)?([\s\S]*?)\bFROM\b/i);
  if (!m || m.index === undefined) return null;
  const startOff = m.index + m[0].indexOf(m[1]);
  const block = sql.slice(startOff, startOff + m[1].length);
  const lines = block.split(/\r?\n/);
  if (lines.length < 2) return null;

  for (let i = 0; i < lines.length - 1; i++) {
    const cur = lines[i].trimEnd();
    const nxt = lines[i + 1].trim();
    if (!cur.trim() || !nxt) continue;
    if (cur.endsWith(',') || cur.endsWith('(') || /\b(?:AS|CASE|WHEN|THEN|ELSE|AND|OR|\+|\-|\*|\/)$/i.test(cur.trim())) continue;
    if (/^(?:AS|AND|OR|WHEN|THEN|ELSE|END|,|\))/i.test(nxt)) continue;
    if (/\b(?:[a-zA-Z_][a-zA-Z0-9_]*|\))\s*$/.test(cur) && /^(?:[a-zA-Z_][a-zA-Z0-9_.]*\s*[(,]|[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_]|SUM|AVG|COUNT|MIN|MAX|ROUND|COALESCE)/i.test(nxt)) {
      const insertPos = startOff + lines.slice(0, i + 1).join('\n').length;
      const ln = getLineNumber(sql, insertPos);
      return {
        title: `Missing comma after SELECT expression`,
        summary: `Add a comma at the end of line ${ln} before "${nxt.slice(0, 28)}".`,
        evidence: `Line ${ln}`,
        diff: { before: cur.trim(), after: `${cur.trim()},` },
        nextSql: sql.slice(0, insertPos) + ',' + sql.slice(insertPos),
      };
    }
  }
  return null;
}

// ── 8. Out-of-Order Top-Level SQL Clauses ───────────────────────────────────
export function detectAndFixSqlClauseOrder(sql: string): {
  title: string;
  summary: string;
  evidence: string;
  badLine?: number;
  diff: { before: string; after: string };
  nextSql: string;
} | null {
  const hasSemiEnd = /;\s*$/.test(sql);
  const body = sql.replace(/;\s*$/, '').trim();
  if (body.includes(';') || /^\s*WITH\b/i.test(body) || /\b(UNION|INTERSECT|EXCEPT)\b/i.test(body)) {
    return null;
  }

  const CLAUSE_RANK: Record<string, number> = {
    SELECT: 0, FROM: 1, JOIN: 2, WHERE: 3, GROUP_BY: 4, HAVING: 5, ORDER_BY: 6, LIMIT: 7,
  };
  const CLAUSE_LABEL: Record<string, string> = {
    SELECT: 'SELECT', FROM: 'FROM', JOIN: 'JOIN', WHERE: 'WHERE', GROUP_BY: 'GROUP BY', HAVING: 'HAVING', ORDER_BY: 'ORDER BY', LIMIT: 'LIMIT',
  };

  const lines = body.split(/\r?\n/);
  interface Segment { kind: string; text: string; startLine: number; origIdx: number }
  const segments: Segment[] = [];
  let depth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (depth === 0 && trimmed) {
      let kind: string | null = null;
      if (/^SELECT\b/i.test(trimmed)) kind = 'SELECT';
      else if (/^FROM\b/i.test(trimmed)) kind = 'FROM';
      else if (/^(?:INNER|LEFT|RIGHT|FULL|CROSS|NATURAL)?\s*(?:OUTER\s+)?JOIN\b/i.test(trimmed)) kind = 'JOIN';
      else if (/^WHERE\b/i.test(trimmed)) kind = 'WHERE';
      else if (/^GROUP\s+BY\b/i.test(trimmed)) kind = 'GROUP_BY';
      else if (/^HAVING\b/i.test(trimmed)) kind = 'HAVING';
      else if (/^ORDER\s+BY\b/i.test(trimmed)) kind = 'ORDER_BY';
      else if (/^LIMIT\b/i.test(trimmed)) kind = 'LIMIT';

      if (kind) segments.push({ kind, text: line, startLine: i + 1, origIdx: segments.length });
      else if (segments.length > 0) segments[segments.length - 1].text += `\n${line}`;
      else return null;
    } else if (segments.length > 0) {
      segments[segments.length - 1].text += `\n${line}`;
    }

    const clean = maskCommentsAndStrings(line);
    for (const ch of clean) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
    }
  }

  if (segments.length < 3 || !segments.some((s) => s.kind === 'SELECT') || !segments.some((s) => s.kind === 'FROM')) {
    return null;
  }

  let maxRank = -1;
  let maxKind = '';
  let culprit: Segment | null = null;
  for (const s of segments) {
    const r = CLAUSE_RANK[s.kind];
    if (r < maxRank) {
      culprit = s;
      break;
    }
    if (r > maxRank) {
      maxRank = r;
      maxKind = s.kind;
    }
  }
  if (!culprit) return null;

  const sorted = [...segments].sort((a, b) => {
    const ra = CLAUSE_RANK[a.kind];
    const rb = CLAUSE_RANK[b.kind];
    return ra !== rb ? ra - rb : a.origIdx - b.origIdx;
  });

  const targetPrevIdx = sorted.findIndex((s) => s.origIdx === culprit!.origIdx) - 1;
  const afterLabel = targetPrevIdx >= 0 ? CLAUSE_LABEL[sorted[targetPrevIdx].kind] : 'FROM';
  const nextSql = sorted.map((s) => s.text).join('\n') + (hasSemiEnd ? ';' : '');

  return {
    title: `${CLAUSE_LABEL[culprit.kind]} placed after ${CLAUSE_LABEL[maxKind]}`,
    summary: `Move ${CLAUSE_LABEL[culprit.kind]} right after ${afterLabel} (before ${CLAUSE_LABEL[maxKind]}).`,
    evidence: `Line ${culprit.startLine}`,
    badLine: culprit.startLine,
    diff: {
      before: `${culprit.text.split('\n')[0].trim()}  (after ${CLAUSE_LABEL[maxKind]})`,
      after: `Move right after ${afterLabel}`,
    },
    nextSql,
  };
}

// ── 9. Missing / Incomplete GROUP BY Detector ───────────────────────────────
export function detectGroupByIssues(sql: string): {
  id: string;
  title: string;
  summary: string;
  diff: { before: string; after: string };
  fixLabel: string;
  nextSql: string;
} | null {
  const masked = maskCommentsAndStrings(sql).replace(/;\s*$/, '');
  const selMatch = masked.match(/^\s*SELECT\s+(?:DISTINCT\s+)?([\s\S]*?)\bFROM\b/i);
  if (!selMatch) return null;
  const rawSel = selMatch[1];
  if (!AGG_RE.test(rawSel)) return null;

  const items = splitTopLevelCommas(rawSel);
  const nonAggCols: string[] = [];
  for (const item of items) {
    if (AGG_RE.test(item)) continue;
    // Strip trailing AS alias
    const expr = item.replace(/\s+AS\s+[a-zA-Z_][a-zA-Z0-9_]*$/i, '').trim();
    if (/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(expr) && !SQL_KEYWORDS.has(expr.toUpperCase())) {
      nonAggCols.push(expr);
    }
  }
  if (nonAggCols.length === 0) return null;

  const gbMatch = masked.match(/\bGROUP\s+BY\s+([\s\S]*?)(?=\b(?:HAVING|ORDER\s+BY|LIMIT)\b|$)/i);
  if (!gbMatch) {
    const hasSemi = /;\s*$/.test(sql);
    const body = sql.replace(/;\s*$/, '');
    const gbClause = `GROUP BY ${nonAggCols.join(', ')}`;
    const insertMatch = body.match(/\b(HAVING|ORDER\s+BY|LIMIT)\b/i);
    const nextSql =
      insertMatch && insertMatch.index !== undefined
        ? `${body.slice(0, insertMatch.index).trimEnd()}\n${gbClause}\n${body.slice(insertMatch.index)}${hasSemi ? ';' : ''}`
        : `${body.trimEnd()}\n${gbClause}${hasSemi ? ';' : ''}`;
    return {
      id: 'sql_missing_groupby',
      title: `Missing GROUP BY for ${nonAggCols.join(', ')}`,
      summary: 'Mixing non-aggregated columns with SUM/COUNT/AVG requires GROUP BY.',
      diff: { before: '(no GROUP BY)', after: gbClause },
      fixLabel: `Add ${gbClause}`,
      nextSql,
    };
  }

  const gbLow = gbMatch[1].toLowerCase();
  const missing = nonAggCols.filter((c) => !gbLow.includes(c.toLowerCase()));
  if (missing.length === 0) return null;

  const gbEnd = (gbMatch.index ?? 0) + gbMatch[0].trimEnd().length;
  const nextSql = `${sql.slice(0, gbEnd)}, ${missing.join(', ')}${sql.slice(gbEnd)}`;
  return {
    id: 'sql_incomplete_groupby',
    title: `GROUP BY missing ${missing.join(', ')}`,
    summary: `Non-aggregated SELECT column(s) should appear in GROUP BY for accurate totals.`,
    diff: { before: `GROUP BY ${gbMatch[1].trim()}`, after: `GROUP BY ${gbMatch[1].trim()}, ${missing.join(', ')}` },
    fixLabel: `Add ${missing.join(', ')}`,
    nextSql,
  };
}

// ── 10. Undefined Table Alias Detector (uses live catalog!) ─────────────────
export function detectUndefinedAlias(sql: string, tableSchemas: CdoTableSchema[]): {
  title: string;
  summary: string;
  diff: { before: string; after: string };
  fixLabel: string;
  nextSql: string;
} | null {
  const masked = maskCommentsAndStrings(sql);
  if (!/\bFROM\b/i.test(masked)) return null;
  const bound = parseBoundTables(masked);
  if (bound.length === 0) return null;
  const validAliases = new Set(bound.flatMap((b) => [b.alias.toLowerCase(), b.table.toLowerCase()]));

  for (const m of masked.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g)) {
    const al = m[1];
    const col = m[2];
    if (validAliases.has(al.toLowerCase())) continue;
    // Try matching column owner among bound tables first
    let target = bound.find((b) => {
      const schema = tableSchemas.find((t) => t.tableName.toLowerCase() === b.table.toLowerCase());
      return schema?.columns.some((c) => c.toLowerCase() === col.toLowerCase());
    });
    if (!target && bound.length === 1) target = bound[0];
    if (!target) continue;
    return {
      title: `Unknown alias "${al}" — did you mean "${target.alias}"?`,
      summary: `Alias "${al}" is not defined in FROM/JOIN. Column "${col}" belongs to "${target.table}".`,
      diff: { before: `${al}.${col}`, after: `${target.alias}.${col}` },
      fixLabel: `Replace ${al}. → ${target.alias}.`,
      nextSql: sql.replace(new RegExp(`\\b${al}\\.`, 'g'), `${target.alias}.`),
    };
  }
  return null;
}

// ── 11. Smart JOIN ON Suggestion from Live Catalog ──────────────────────────
export function suggestJoinPredicate(sql: string, tableSchemas: CdoTableSchema[]): {
  predicate: string;
  nextSql: string;
} | null {
  const masked = maskCommentsAndStrings(sql);
  const joinMatch = masked.match(/\bJOIN\s+["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/i);
  const fromMatch = masked.match(/\bFROM\s+["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/i);
  if (!joinMatch || !fromMatch || joinMatch.index === undefined) return null;

  const leftTbl = fromMatch[1];
  const leftAlias = fromMatch[2] && !SQL_KEYWORDS.has(fromMatch[2].toUpperCase()) ? fromMatch[2] : leftTbl;
  const rightTbl = joinMatch[1];
  const rightAlias = joinMatch[2] && !SQL_KEYWORDS.has(joinMatch[2].toUpperCase()) ? joinMatch[2] : rightTbl;

  const lSchema = tableSchemas.find((t) => t.tableName.toLowerCase() === leftTbl.toLowerCase());
  const rSchema = tableSchemas.find((t) => t.tableName.toLowerCase() === rightTbl.toLowerCase());
  if (!lSchema || !rSchema) return null;

  const lCols = new Set(lSchema.columns.map((c) => c.toLowerCase()));
  const rCols = new Set(rSchema.columns.map((c) => c.toLowerCase()));
  const singular = (s: string) => s.toLowerCase().replace(/s$/, '');

  let pred: string | null = null;
  if (lCols.has('id') && rCols.has(`${singular(leftTbl)}_id`)) pred = `${leftAlias}.id = ${rightAlias}.${singular(leftTbl)}_id`;
  else if (rCols.has('id') && lCols.has(`${singular(rightTbl)}_id`)) pred = `${leftAlias}.${singular(rightTbl)}_id = ${rightAlias}.id`;
  else {
    const shared = lSchema.columns.find((c) => c.toLowerCase() !== 'id' && rCols.has(c.toLowerCase()));
    if (shared) pred = `${leftAlias}.${shared} = ${rightAlias}.${shared}`;
  }
  if (!pred) return null;

  const insertPos = joinMatch.index + joinMatch[0].length;
  return {
    predicate: pred,
    nextSql: `${sql.slice(0, insertPos)} ON ${pred}${sql.slice(insertPos)}`,
  };
}

// ── 12. Humanizer for Residual PEG.js Syntax Errors ─────────────────────────
export function humanizeSqlParserError(rawError: string, sql: string): {
  title: string;
  summary: string;
  evidence?: string;
} {
  const peg = rawError.match(/but\s+"([^"]+)"\s+found/i);
  if (peg) {
    const tok = peg[1];
    const lines = sql.split(/\r?\n/);
    const hitLineIdx = lines.findIndex((l) => l.trim().startsWith(tok));
    const word = hitLineIdx >= 0 ? lines[hitLineIdx].trim().split(/\s+/)[0] : tok;
    return {
      title: `Unexpected "${word}" in SQL query`,
      summary: `The parser did not expect "${word}" here — check clause order, a missing comma above, missing FROM, or an unclosed quote.`,
      evidence: hitLineIdx >= 0 ? `Line ${hitLineIdx + 1}` : undefined,
    };
  }
  return {
    title: 'Query execution failed',
    summary: rawError.slice(0, 160),
  };
}

// ── Master SQL Diagnostic Pipeline ──────────────────────────────────────────
export function analyzeSqlForCdo(params: {
  sql: string;
  dialect: string;
  tableNames?: string[];
  tableSchemas?: CdoTableSchema[];
  execError?: string | null;
  execMs?: number | null;
  explainText?: string | null;
}): CdoFinding[] {
  const { sql, dialect, tableNames = [], tableSchemas = [], execError, execMs, explainText } = params;
  const trimmed = sql.trim();
  if (!trimmed) return [];
  const findings: CdoFinding[] = [];
  const now = Date.now();
  const masked = maskCommentsAndStrings(trimmed);
  const lines = trimmed.split(/\r?\n/);

  // 1) Unbalanced quotes / parens
  const syn = detectUnbalancedSyntax(trimmed.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));
  if (syn) {
    findings.push({
      id: syn.id,
      severity: 'critical',
      surface: 'sql',
      title: syn.title,
      summary: syn.summary,
      evidence: syn.evidence,
      checkPrompt: 'Match every opening quote or parenthesis before running.',
      timestamp: now,
    });
  }

  // 2) Keyword typos (FORM, WHER, JION, GROP BY, ORDR BY, LIMT...)
  const kwTypo = detectKeywordTypo(trimmed);
  if (kwTypo) {
    findings.push({
      id: 'sql_kw_typo',
      severity: 'critical',
      surface: 'sql',
      title: kwTypo.title,
      summary: kwTypo.summary,
      evidence: kwTypo.evidence,
      checkPrompt: 'Check surrounding keywords for typos.',
      diff: kwTypo.diff,
      fixLabel: `Fix to ${kwTypo.diff.after}`,
      fixAction: { kind: 'rewrite_sql', nextSql: kwTypo.nextSql },
      timestamp: now,
    });
  }

  // 3) Missing FROM clause (with live catalog table+column alias inference)
  const missingFrom = !kwTypo ? detectMissingFromClause(trimmed, tableNames, tableSchemas) : null;
  if (missingFrom) {
    findings.push({
      id: 'sql_missing_from',
      severity: 'critical',
      surface: 'sql',
      title: missingFrom.title,
      summary: missingFrom.summary,
      evidence: missingFrom.evidence,
      checkPrompt: missingFrom.checkPrompt,
      diff: missingFrom.diff,
      fixLabel: missingFrom.fixLabel,
      fixAction: missingFrom.nextSql ? { kind: 'rewrite_sql', nextSql: missingFrom.nextSql } : undefined,
      copilotPrompt: `Fix the missing FROM clause in this ${dialect} query:\n${trimmed}`,
      timestamp: now,
    });
  }

  // 4) Incomplete dangling clause (empty FROM / WHERE / GROUP BY / ORDER BY / LIMIT)
  const incomplete = detectIncompleteClause(trimmed);
  if (incomplete) {
    findings.push({
      id: 'sql_incomplete_clause',
      severity: 'critical',
      surface: 'sql',
      title: incomplete.title,
      summary: incomplete.summary,
      evidence: incomplete.evidence,
      checkPrompt: 'Complete the clause or remove the dangling keyword.',
      timestamp: now,
    });
  }

  // 5) Trailing / duplicate comma
  const comma = detectTrailingCommaBeforeClause(trimmed);
  if (comma) {
    findings.push({
      id: 'sql_trailing_comma',
      severity: 'critical',
      surface: 'sql',
      title: comma.title,
      summary: comma.summary,
      evidence: comma.evidence,
      checkPrompt: 'Remove extra commas before SQL clause keywords.',
      diff: comma.diff,
      fixLabel: 'Remove Comma',
      fixAction: { kind: 'rewrite_sql', nextSql: comma.nextSql },
      timestamp: now,
    });
  }

  // 6) Missing comma in multi-line SELECT
  const missComma = !comma ? detectMissingSelectComma(trimmed) : null;
  if (missComma) {
    findings.push({
      id: 'sql_missing_comma',
      severity: 'critical',
      surface: 'sql',
      title: missComma.title,
      summary: missComma.summary,
      evidence: missComma.evidence,
      checkPrompt: 'Separate every SELECT expression with a comma.',
      diff: missComma.diff,
      fixLabel: 'Insert Comma',
      fixAction: { kind: 'rewrite_sql', nextSql: missComma.nextSql },
      timestamp: now,
    });
  }

  // 7) Broken boolean operators (`==`, `&&`, `WHERE AND`, dangling `AND`/`OR`)
  const boolBug = detectBooleanSyntaxMistakes(trimmed);
  if (boolBug) {
    findings.push({
      id: boolBug.id,
      severity: 'critical',
      surface: 'sql',
      title: boolBug.title,
      summary: boolBug.summary,
      evidence: boolBug.evidence,
      checkPrompt: 'Verify boolean logic after rewriting.',
      diff: boolBug.diff,
      fixLabel: 'Apply Fix',
      fixAction: { kind: 'rewrite_sql', nextSql: boolBug.nextSql },
      timestamp: now,
    });
  }

  // 8) Clause-order analyzer & 1-click reorder
  const clauseOrderFix = !missingFrom && !kwTypo ? detectAndFixSqlClauseOrder(trimmed) : null;
  if (clauseOrderFix) {
    findings.push({
      id: 'sql_clause_order',
      severity: 'critical',
      surface: 'sql',
      title: clauseOrderFix.title,
      summary: clauseOrderFix.summary,
      evidence: clauseOrderFix.evidence,
      checkPrompt: 'Canonical order: SELECT → FROM → JOIN → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT.',
      diff: clauseOrderFix.diff,
      fixLabel: 'Reorder Clauses',
      fixAction: { kind: 'rewrite_sql', nextSql: clauseOrderFix.nextSql },
      secondaryLabel: clauseOrderFix.badLine ? `Jump to Line ${clauseOrderFix.badLine}` : undefined,
      secondaryAction: clauseOrderFix.badLine ? { kind: 'jump_line', line: clauseOrderFix.badLine } : undefined,
      copilotPrompt: `Fix SQL clause order:\n${trimmed}`,
      timestamp: now,
    });
  }

  // 9) WHERE containing aggregate function -> HAVING
  const whereAggRe = /\bWHERE\b([\s\S]*?\b(?:AVG|SUM|COUNT|MIN|MAX)\s*\([^)]*\)[^\n;]*)/i;
  const whereAggMatch = masked.match(whereAggRe);
  if (whereAggMatch) {
    const lineIdx = lines.findIndex((l) => /\bWHERE\b/i.test(l) && AGG_RE.test(l));
    const beforeLine = lineIdx >= 0 ? lines[lineIdx].trim() : `WHERE ${whereAggMatch[1].trim().slice(0, 60)}`;
    const afterLine = beforeLine.replace(/\bWHERE\b/i, 'HAVING');
    const nextSql = lineIdx >= 0 ? lines.map((l, i) => (i === lineIdx ? l.replace(/\bWHERE\b/i, 'HAVING') : l)).join('\n') : trimmed.replace(/\bWHERE\b/i, 'HAVING');
    findings.push({
      id: 'sql_where_agg',
      severity: 'critical',
      surface: 'sql',
      title: 'WHERE cannot filter aggregate functions',
      summary: 'Aggregate expressions like AVG() or SUM() run after GROUP BY, so they belong in HAVING.',
      evidence: `Line ${lineIdx >= 0 ? lineIdx + 1 : 1}`,
      checkPrompt: 'Confirm GROUP BY covers all non-aggregated SELECT columns.',
      diff: { before: beforeLine, after: afterLine },
      fixLabel: 'Apply Fix',
      fixAction: { kind: 'rewrite_sql', nextSql },
      timestamp: now,
    });
  }

  // 10) Undefined table alias -> suggest matching alias from live catalog
  const undefAlias = !missingFrom ? detectUndefinedAlias(trimmed, tableSchemas) : null;
  if (undefAlias) {
    findings.push({
      id: 'sql_undef_alias',
      severity: 'critical',
      surface: 'sql',
      title: undefAlias.title,
      summary: undefAlias.summary,
      checkPrompt: 'Match every alias prefix to its FROM / JOIN definition.',
      diff: undefAlias.diff,
      fixLabel: undefAlias.fixLabel,
      fixAction: { kind: 'rewrite_sql', nextSql: undefAlias.nextSql },
      timestamp: now,
    });
  }

  // 11) Missing or incomplete GROUP BY
  const gbIssue = !missingFrom && !clauseOrderFix ? detectGroupByIssues(trimmed) : null;
  if (gbIssue) {
    findings.push({
      id: gbIssue.id,
      severity: 'warn',
      surface: 'sql',
      title: gbIssue.title,
      summary: gbIssue.summary,
      checkPrompt: 'Non-aggregated SELECT columns should appear in GROUP BY.',
      diff: gbIssue.diff,
      fixLabel: gbIssue.fixLabel,
      fixAction: { kind: 'rewrite_sql', nextSql: gbIssue.nextSql },
      timestamp: now,
    });
  }

  // 12) `= NULL` / `!= NULL` trap
  const nullCmpRe = /(=|!=|<>)\s*NULL\b/i;
  if (nullCmpRe.test(masked)) {
    const lineIdx = lines.findIndex((l) => nullCmpRe.test(l));
    const fixLine = (s: string) => s.replace(/(!=|<>)\s*NULL\b/gi, 'IS NOT NULL').replace(/=\s*NULL\b/gi, 'IS NULL');
    const beforeLine = lineIdx >= 0 ? lines[lineIdx].trim() : '= NULL';
    findings.push({
      id: 'sql_null_cmp',
      severity: 'warn',
      surface: 'sql',
      title: 'Comparing to NULL with = or != always evaluates empty',
      summary: 'SQL three-valued logic treats `= NULL` as UNKNOWN. Use `IS NULL` / `IS NOT NULL`.',
      evidence: lineIdx >= 0 ? `Line ${lineIdx + 1}` : undefined,
      checkPrompt: 'Verify whether you want missing values included or excluded.',
      diff: { before: beforeLine, after: fixLine(beforeLine) },
      fixLabel: 'Use IS NULL',
      fixAction: { kind: 'rewrite_sql', nextSql: fixLine(trimmed) },
      timestamp: now,
    });
  }

  // 13) Dialect mismatches (TOP in PG/MySQL/SQLite, ILIKE in SQLite)
  const dUpper = dialect.toUpperCase();
  if (dUpper !== 'SSMS' && dUpper !== 'TRANSACTSQL' && /\bSELECT\s+TOP\s+\(?\d+\)?/i.test(masked)) {
    const m = masked.match(/\bSELECT\s+TOP\s+\(?(\d+)\)?/i);
    const n = m?.[1] ?? '10';
    const cleaned = trimmed.replace(/\bTOP\s+\(?\d+\)?\s+/i, '').replace(/;\s*$/, '');
    findings.push({
      id: 'sql_top_mismatch',
      severity: 'warn',
      surface: 'sql',
      title: `TOP ${n} is T-SQL syntax (${dialect} uses LIMIT)`,
      summary: `Switch dialect to SQL Server or replace TOP ${n} with trailing LIMIT ${n}.`,
      checkPrompt: 'Confirm the active dialect pill in the bottom bar matches your query.',
      diff: { before: `SELECT TOP ${n} ...`, after: `SELECT ... LIMIT ${n};` },
      fixLabel: `Rewrite to LIMIT ${n}`,
      fixAction: { kind: 'rewrite_sql', nextSql: `${cleaned}\nLIMIT ${n};` },
      timestamp: now,
    });
  }
  if (dUpper === 'SQLITE' && /\bILIKE\b/i.test(masked)) {
    findings.push({
      id: 'sql_ilike_sqlite',
      severity: 'warn',
      surface: 'sql',
      title: 'ILIKE is PostgreSQL syntax — use LIKE in SQLite',
      summary: 'SQLite does not support ILIKE directly; ASCII LIKE is already case-insensitive.',
      checkPrompt: 'Switch to PostgreSQL dialect or use LOWER(col) LIKE LOWER(...).',
      diff: { before: 'col ILIKE pattern', after: 'col LIKE pattern' },
      fixLabel: 'Replace with LIKE',
      fixAction: { kind: 'rewrite_sql', nextSql: trimmed.replace(/\bILIKE\b/gi, 'LIKE') },
      timestamp: now,
    });
  }

  // 14) JOIN without ON/USING (+ smart FK suggestion from live catalog!)
  if (/\b(?:INNER|LEFT|RIGHT|FULL)?\s*JOIN\b/i.test(masked) && !/\b(?:CROSS|NATURAL)\s+JOIN\b/i.test(masked) && !/\b(?:ON|USING)\s*[(\s]/i.test(masked)) {
    const sug = suggestJoinPredicate(trimmed, tableSchemas);
    findings.push({
      id: 'sql_join_no_on',
      severity: 'warn',
      surface: 'sql',
      title: 'JOIN missing ON / USING predicate',
      summary: sug
        ? `Without ON, every row multiplies. Suggested key from catalog: ${sug.predicate}.`
        : 'Joining without a matching condition produces a Cartesian product that explodes row counts.',
      checkPrompt: 'Check which foreign key connects these two tables.',
      diff: sug ? { before: 'JOIN ...', after: `JOIN ... ON ${sug.predicate}` } : undefined,
      fixLabel: sug ? `Add ON ${sug.predicate}` : undefined,
      fixAction: sug ? { kind: 'rewrite_sql', nextSql: sug.nextSql } : undefined,
      copilotPrompt: `Add the proper JOIN ON condition for this ${dialect} query:\n${trimmed}`,
      timestamp: now,
    });
  }

  // 15) SELECT * without LIMIT
  if (/^\s*SELECT\s+\*\s+FROM\b/i.test(masked) && !/\bLIMIT\b|\bTOP\s+\(?\d+\)?|\bFETCH\s+FIRST\b/i.test(masked)) {
    findings.push({
      id: 'sql_select_star',
      severity: 'tip',
      surface: 'sql',
      title: 'SELECT * without a LIMIT clause',
      summary: 'Bounding previews with LIMIT avoids pulling unnecessary rows on production tables.',
      checkPrompt: 'Do you actually need every column and all rows?',
      diff: { before: 'SELECT * FROM ...;', after: 'SELECT * FROM ... LIMIT 50;' },
      fixLabel: 'Append LIMIT 50',
      fixAction: { kind: 'rewrite_sql', nextSql: `${trimmed.replace(/;\s*$/, '')}\nLIMIT 50;` },
      timestamp: now,
    });
  }

  // 16) Execution error + Levenshtein table/column typo match + fallback humanizer
  if (execError) {
    const noTable = execError.match(/no such table:\s*["`]?([a-zA-Z0-9_]+)["`]?/i);
    const noCol = execError.match(/no such column:\s*["`]?([a-zA-Z0-9_.]+)["`]?/i);
    const closestTable = noTable ? findClosestIdentifier(noTable[1], tableNames, 2) : null;
    const allCols = Array.from(new Set(tableSchemas.flatMap((t) => t.columns)));
    const rawBadCol = noCol ? noCol[1].split('.').pop() ?? '' : '';
    const closestCol = rawBadCol ? findClosestIdentifier(rawBadCol, allCols, 2) : null;

    if (noTable && closestTable) {
      findings.unshift({
        id: `sql_typo_${noTable[1]}`,
        severity: 'critical',
        surface: 'sql',
        title: `Table "${noTable[1]}" not found — did you mean "${closestTable}"?`,
        summary: 'Close match found in your live database catalog (≤2 character edits).',
        evidence: execError.slice(0, 120),
        checkPrompt: `Confirm "${closestTable}" is the intended table.`,
        diff: { before: noTable[1], after: closestTable },
        fixLabel: `Rename to ${closestTable}`,
        fixAction: { kind: 'rewrite_sql', nextSql: trimmed.replace(new RegExp(`\\b${noTable[1]}\\b`, 'g'), closestTable) },
        timestamp: now,
      });
    } else if (noCol && closestCol) {
      findings.unshift({
        id: `sql_col_typo_${rawBadCol}`,
        severity: 'critical',
        surface: 'sql',
        title: `Column "${rawBadCol}" not found — did you mean "${closestCol}"?`,
        summary: 'Close column match found in your live catalog tables (≤2 character edits).',
        evidence: execError.slice(0, 120),
        checkPrompt: `Confirm "${closestCol}" belongs to the referenced table.`,
        diff: { before: rawBadCol, after: closestCol },
        fixLabel: `Rename to ${closestCol}`,
        fixAction: { kind: 'rewrite_sql', nextSql: trimmed.replace(new RegExp(`\\b${rawBadCol}\\b`, 'g'), closestCol) },
        timestamp: now,
      });
    } else if (!findings.some((f) => f.severity === 'critical')) {
      const humanized = humanizeSqlParserError(execError, trimmed);
      findings.unshift({
        id: 'sql_exec_err',
        severity: 'critical',
        surface: 'sql',
        title: humanized.title,
        summary: humanized.summary,
        evidence: humanized.evidence,
        checkPrompt: 'Check clause order, commas, quotes, and active dialect.',
        fixLabel: 'Open Problems',
        fixAction: { kind: 'open_problems' },
        copilotPrompt: `Help fix this ${dialect} execution error:\nError: ${execError}\nQuery:\n${trimmed}`,
        timestamp: now,
      });
    }
  }

  // 17) Slow query / full scan
  if (typeof execMs === 'number' && execMs > 250) {
    findings.push({
      id: 'sql_slow',
      severity: 'tip',
      surface: 'sql',
      title: `Query ran in ${execMs.toFixed(0)} ms`,
      summary: 'Inspect the query plan for full table scans or temp B-tree sorting.',
      checkPrompt: 'Filter earlier with WHERE or index your JOIN / ORDER BY column.',
      fixLabel: 'Open Explain',
      fixAction: { kind: 'open_explain' },
      timestamp: now,
    });
  } else if (explainText && /\bSCAN\b/i.test(explainText) && /\bUSE TEMP B-TREE\b/i.test(explainText)) {
    findings.push({
      id: 'sql_scan_btree',
      severity: 'tip',
      surface: 'sql',
      title: 'Full SCAN + temp B-tree sort detected',
      summary: 'SQLite scanned the table and sorted results in memory/temp storage.',
      checkPrompt: 'Consider whether an index on the ORDER BY / GROUP BY column helps.',
      fixLabel: 'Open Explain',
      fixAction: { kind: 'open_explain' },
      timestamp: now,
    });
  }

  return findings.slice(0, 4);
}

/** Converts any emitted CdoContextEvent (Notebook, ML, CV, NLP, Runtime) into a structured finding. */
export function eventToFinding(event: CdoContextEvent): CdoFinding | null {
  if (event.kind === 'status' || event.kind === 'sql_exec_ok') return null;
  const msg = (event.message ?? '').trim();
  const title = event.title?.trim() || 'Issue detected';
  const isCdn = /jsdelivr|googleapis|failed to fetch|cors|offline|network|404/i.test(msg);
  const isPerm = /notallowederror|permission|denied.*camera|denied.*mic/i.test(msg);

  if (isCdn) {
    return {
      id: `rt_cdn_${event.surface}`,
      severity: 'warn',
      surface: event.surface,
      title: 'External model download blocked or offline',
      summary: 'Core SQL, Tabular ML, and 72-dim baselines stay offline. Check network/proxy for CDN assets.',
      evidence: msg.slice(0, 110),
      checkPrompt: 'Verify access to cdn.jsdelivr.net / storage.googleapis.com or use offline mode.',
      timestamp: Date.now(),
    };
  }
  if (isPerm) {
    return {
      id: `rt_perm_${event.surface}`,
      severity: 'warn',
      surface: event.surface,
      title: 'Camera / Microphone permission denied',
      summary: 'Allow media access in browser site settings, or switch to Upload Image / File mode.',
      evidence: msg.slice(0, 110),
      checkPrompt: 'Check browser address-bar permissions or use local file upload.',
      timestamp: Date.now(),
    };
  }

  return {
    id: event.id ?? `${event.surface}_${event.code ?? event.kind}`,
    severity: event.severity ?? (event.kind === 'runtime_error' || event.kind === 'notebook_error' ? 'critical' : 'warn'),
    surface: event.surface,
    title,
    summary: msg || 'Inspect the highlighted module for details.',
    checkPrompt:
      event.surface === 'ml'
        ? 'Open Under the hood to check split size, duplicates, and baseline lift.'
        : event.surface === 'nlp'
          ? 'Verify unique sample counts, vocabulary coverage, or SQL label column.'
          : event.surface === 'cv'
            ? 'Adjust confidence/edge thresholds or verify input framing.'
            : 'Check the failing step and verify upstream inputs.',
    copilotPrompt: msg ? `Help diagnose this ${event.surface.toUpperCase()} issue: ${title} — ${msg}` : undefined,
    timestamp: Date.now(),
  };
}

/** Grounded 3-checkbox diagnostic scenarios for silent logic bugs (zero chatbot!). */
export function buildCdoChecklists(ctx: { sql: string; tableCount: number }): CdoChecklistScenario[] {
  const hasJoin = /\bJOIN\b/i.test(ctx.sql);
  const hasWhere = /\bWHERE\b/i.test(ctx.sql);
  return [
    {
      id: 'wrong_numbers',
      label: 'Wrong numbers',
      items: [
        {
          id: 'wn1',
          text: hasJoin ? 'Verify JOIN key does not duplicate parent rows (1:N).' : 'Check whether table rows contain duplicates before SUM/COUNT.',
          tip: 'Try SELECT COUNT(*), COUNT(DISTINCT id) FROM your_table;',
        },
        {
          id: 'wn2',
          text: hasWhere ? 'Confirm WHERE does not drop NULL rows from a LEFT JOIN.' : 'Check if NULL values are silently excluded from AVG/COUNT(col).',
          tip: 'COUNT(*) includes NULL rows; COUNT(col) skips them.',
        },
        {
          id: 'wn3',
          text: 'Check integer division (1 / 2 = 0) and unit mismatches.',
          tip: 'Multiply numerator by 1.0 or CAST(... AS REAL).',
        },
      ],
    },
    {
      id: 'slow_query',
      label: 'Slow query',
      items: [
        { id: 'sq1', text: 'Open Explain tab and look for SCAN without an index.', tip: 'Target WHERE / JOIN / ORDER BY columns.' },
        { id: 'sq2', text: 'Replace SELECT * with only needed columns + LIMIT.', tip: 'Avoids transferring wide unused columns.' },
        { id: 'sq3', text: 'Check for CROSS JOIN or missing ON predicates.', tip: 'Verify active catalog has ' + ctx.tableCount + ' tables.' },
      ],
    },
    {
      id: 'suspicious_ml',
      label: 'Suspicious ML %',
      items: [
        { id: 'ml1', text: 'Check unique split counts vs raw sample counts.', tip: 'Duplicate bursts inflate test accuracy.' },
        { id: 'ml2', text: 'Verify no ID, code, or target-derived column leaked in.', tip: 'Exclude identifiers before training.' },
        { id: 'ml3', text: 'Compare Accuracy against Majority Baseline & Macro F1.', tip: 'Tiny test splits (<8) swing ±20% easily.' },
      ],
    },
    {
      id: 'bad_prediction',
      label: 'Bad prediction',
      items: [
        { id: 'bp1', text: 'Check OOD / Unseen Vocabulary abstention badge first.', tip: 'Test input may differ sharply from training set.' },
        { id: 'bp2', text: 'Inspect Explain Frame (Saliency) or Word Attributions.', tip: 'Make sure it looks at the object, not the wall.' },
        { id: 'bp3', text: 'For dual objects, switch Image Mode to Multi-Label.', tip: 'Softmax forces scores to sum to 100%.' },
      ],
    },
  ];
}
