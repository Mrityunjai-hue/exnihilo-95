/**
 * transpiler.ts — Multi-Dialect AST & Grammar Transpiler
 *
 * Transpiles non-native SQL dialect sugar (Snowflake/BigQuery QUALIFY,
 * Oracle ROWNUM, and T-SQL/Oracle PIVOT) into standard ANSI SQL constructs
 * (CTEs, LIMIT, conditional CASE aggregations) that SQLite WASM executes natively.
 *
 * Non-negotiable: Pure, fast-path fall-through for standard queries;
 * zero allocation overhead if no dialect sugar is detected.
 */

function stripLiteralsAndComments(sql: string): string {
  return sql.replace(
    /(\/\*[\s\S]*?\*\/|--[^\r\n]*|'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")/g,
    ' '
  );
}

export function hasDialectSugar(sql: string): boolean {
  if (!sql || sql.length > 100_000) return false;
  return /\b(QUALIFY|ROWNUM|PIVOT|UNPIVOT|FETCH\s+(?:FIRST|NEXT)|GENERATE_SERIES)\b/i.test(stripLiteralsAndComments(sql));
}

/**
 * Transpiles Oracle `WHERE ROWNUM <= N` into SQLite standard `LIMIT N`.
 */
export function transpileRownum(sql: string): string {
  const rownumRegex = /(?:WHERE\s+)?(?:\bAND\s+)?\bROWNUM\s*(<=|<|=)\s*(\d+)(?:\s+AND\b)?/i;
  const match = sql.match(rownumRegex);
  if (!match) return sql;

  const op = match[1];
  const num = parseInt(match[2], 10);
  let limitVal = num;
  if (op === '<') limitVal = Math.max(0, num - 1);
  if (op === '=') limitVal = 1;

  let rewritten = sql.replace(match[0], (full) => {
    // If the matched string started with WHERE and had no AND afterwards, remove WHERE
    if (/^WHERE/i.test(full.trim()) && !/AND$/i.test(full.trim())) {
      return '';
    }
    // If it was chained with AND
    if (/AND$/i.test(full.trim())) {
      return /^WHERE/i.test(full.trim()) ? 'WHERE ' : '';
    }
    return '';
  });

  // Clean up any double spaces or dangling WHERE / semicolons
  rewritten = rewritten.replace(/\bWHERE\s*(ORDER\s+BY|GROUP\s+BY|LIMIT|;|$)/i, '$1').trim();
  const semi = rewritten.endsWith(';') ? ';' : '';
  const bare = semi ? rewritten.slice(0, -1).trim() : rewritten;

  // Append or reconcile LIMIT
  const existingLimit = bare.match(/\bLIMIT\s+(\d+)/i);
  if (existingLimit) {
    const cur = parseInt(existingLimit[1], 10);
    const minLimit = Math.min(cur, limitVal);
    return bare.replace(/\bLIMIT\s+\d+/i, `LIMIT ${minLimit}`) + semi;
  }

  return `${bare} LIMIT ${limitVal}${semi}`;
}

/**
 * Transpiles Snowflake / BigQuery `QUALIFY <condition>` into a CTE wrapper.
 */
export function transpileQualify(sql: string): string {
  // Extract query up to QUALIFY, the condition, and any trailing ORDER BY / LIMIT
  const qualifyRegex = /^([\s\S]+?)\s+QUALIFY\s+([\s\S]+?)(?:\s+(ORDER\s+BY[\s\S]+?|\bLIMIT\s+\d+[\s\S]*))?;?$/i;
  const match = sql.trim().match(qualifyRegex);
  if (!match) return sql;

  const baseQuery = match[1].trim();
  const qualifyCond = match[2].trim();
  const trailing = match[3] ? match[3].trim() : '';

  // If base query already starts with WITH, chain the CTE
  if (/^WITH\s+/i.test(baseQuery)) {
    // Replace the main SELECT of the CTE with _qualify_stage AS ( ... )
    const mainSelectMatch = baseQuery.match(/(?:^|\n)(SELECT[\s\S]+)$/i);
    if (mainSelectMatch) {
      const ctes = baseQuery.substring(0, baseQuery.length - mainSelectMatch[1].length).trim();
      const mainSelect = mainSelectMatch[1].trim();
      return `${ctes}, _qualify_stage AS (\n  ${mainSelect}\n)\nSELECT * FROM _qualify_stage WHERE ${qualifyCond}${trailing ? '\n' + trailing : ''};`;
    }
  }

  return `WITH _qualify_stage AS (\n  ${baseQuery}\n)\nSELECT * FROM _qualify_stage WHERE ${qualifyCond}${trailing ? '\n' + trailing : ''};`;
}

/**
 * Transpiles T-SQL / Oracle `PIVOT ( agg(val) FOR col IN (vals) )` into conditional CASE aggregation.
 */
export function transpilePivot(sql: string): string {
  const pivotRegex = /([\s\S]+?)\s+PIVOT\s*\(\s*(\w+)\s*\(\s*([\w.]+)\s*\)\s+FOR\s+([\w.]+)\s+IN\s*\(\s*([^\)]+)\s*\)\s*\)(?:\s+AS\s+(\w+))?/i;
  const match = sql.match(pivotRegex);
  if (!match) return sql;

  const basePart = match[1].trim();
  const aggFunc = match[2].toUpperCase();
  const valCol = match[3].trim();
  const pivotCol = match[4].trim();
  const inValuesRaw = match[5].trim();
  const alias = match[6] || 'pvt';

  const inValues = inValuesRaw
    .split(',')
    .map(v => v.trim().replace(/^['"\[]|['"\]]$/g, ''))
    .filter(Boolean);

  const caseStatements = inValues.map(val => {
    return `${aggFunc}(CASE WHEN ${pivotCol} = '${val}' THEN ${valCol} END) AS "${val}"`;
  });

  // Wrap base query in a subquery/CTE
  const fromClause = basePart.startsWith('(') ? `${basePart} AS _pivot_src` : `(${basePart}) AS _pivot_src`;

  return `SELECT\n  ${caseStatements.join(',\n  ')}\nFROM ${fromClause};`;
}

/**
 * Transpiles T-SQL / Oracle `UNPIVOT (valCol FOR keyCol IN (c1, c2, ...))` into UNION ALL.
 */
export function transpileUnpivot(sql: string): string {
  const re = /([\s\S]+?)\s+UNPIVOT\s*\(\s*(\w+)\s+FOR\s+(\w+)\s+IN\s*\(\s*([^)]+)\s*\)\s*\)(?:\s+AS\s+\w+)?/i;
  const match = sql.match(re);
  if (!match) return sql;

  const basePart = match[1].trim();
  const valCol = match[2].trim();
  const keyCol = match[3].trim();
  const cols = match[4]
    .split(',')
    .map((c) => c.trim().replace(/^["'`[]|["'`\]]$/g, ''))
    .filter(Boolean);
  if (cols.length === 0) return sql;

  const fromExpr = basePart.startsWith('(')
    ? `${basePart} AS _unpvt_src`
    : /^SELECT\b/i.test(basePart)
      ? `(${basePart}) AS _unpvt_src`
      : /^FROM\b/i.test(basePart)
        ? basePart.replace(/^FROM\s+/i, '')
        : basePart;

  const branches = cols.map(
    (c) => `SELECT '${c}' AS "${keyCol}", "${c}" AS "${valCol}" FROM ${fromExpr}`
  );
  return `${branches.join('\nUNION ALL\n')};`;
}

/**
 * Transpiles ANSI/Oracle/T-SQL `OFFSET x ROWS FETCH NEXT y ROWS ONLY` or `FETCH FIRST n ROWS ONLY`.
 */
export function transpileFetchFirst(sql: string): string {
  let out = sql;
  const offsetFetchRe = /\bOFFSET\s+(\d+)\s+ROWS?\s+FETCH\s+(?:FIRST|NEXT)\s+(\d+)\s+ROWS?\s+ONLY\b/i;
  if (offsetFetchRe.test(out)) {
    out = out.replace(offsetFetchRe, (_m, off, cnt) => `LIMIT ${cnt} OFFSET ${off}`);
  }
  const fetchOnlyRe = /\bFETCH\s+(?:FIRST|NEXT)\s+(\d+)\s+ROWS?\s+ONLY\b/i;
  if (fetchOnlyRe.test(out)) {
    out = out.replace(fetchOnlyRe, (_m, cnt) => `LIMIT ${cnt}`);
  }
  return out;
}

/**
 * Transpiles PostgreSQL `FROM GENERATE_SERIES(start, stop [, step])` into a recursive CTE.
 */
export function transpileGenerateSeries(sql: string): string {
  const re = /\bFROM\s+GENERATE_SERIES\s*\(\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*(-?\d+))?\s*\)(?:\s+(?:AS\s+)?(\w+))?/i;
  const match = sql.match(re);
  if (!match) return sql;
  const start = parseInt(match[1], 10);
  const stop = parseInt(match[2], 10);
  const step = match[3] ? parseInt(match[3], 10) : start <= stop ? 1 : -1;
  if (!Number.isFinite(start) || !Number.isFinite(stop) || !Number.isFinite(step) || step === 0) return sql;
  if (Math.abs((stop - start) / step) > 10_000) return sql;
  const alias = match[4] || 'generate_series';
  const cmp = step > 0 ? '<=' : '>=';
  const cte = `WITH RECURSIVE _gs(value) AS (SELECT ${start} UNION ALL SELECT value + (${step}) FROM _gs WHERE value + (${step}) ${cmp} ${stop}) `;
  const rewritten = sql.replace(re, `FROM _gs AS ${alias}`).replace(/\b${alias}\b(?=\s*(?:,|\s+FROM|\s+AS))/i, 'value');
  return cte + rewritten;
}

/**
 * Master Dialect Transpiler with Fail-Safe Circuit Breaker.
 */
export function transpileDialectSugar(sql: string): string {
  if (!hasDialectSugar(sql)) return sql;

  const bare = stripLiteralsAndComments(sql);
  let result = sql;
  try {
    if (/\bROWNUM\b/i.test(bare)) {
      result = transpileRownum(result);
    }
    if (/\bFETCH\s+(?:FIRST|NEXT)\b/i.test(bare)) {
      result = transpileFetchFirst(result);
    }
    if (/\bGENERATE_SERIES\b/i.test(bare)) {
      result = transpileGenerateSeries(result);
    }
    if (/\bUNPIVOT\b/i.test(bare)) {
      result = transpileUnpivot(result);
    } else if (/\bPIVOT\b/i.test(bare)) {
      result = transpilePivot(result);
    }
    if (/\bQUALIFY\b/i.test(bare)) {
      result = transpileQualify(result);
    }
    return result;
  } catch {
    // Fail-soft: if any AST anomaly occurs, return original query text untouched
    return sql;
  }
}
