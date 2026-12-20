/**
 * challengeEvaluator.ts — Automated WASM Evaluation & Scoring Engine
 * Compares user SQL output against ground truth datasets with cell-by-cell float tolerances,
 * column header normalization, multiset row frequency comparison, and hidden edge case grading.
 */

import { SQLChallenge } from '../data/challenges/types';
import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import { registerCustomSqliteFunctions } from '../engine/sqliteFunctions';
import { transpileDialectForSqlite } from '../engine/executor';
import type { Dialect } from '../engine/parser';

export interface EvaluationResult {
  isCorrect: boolean;
  status: 'ACCEPTED' | 'WRONG_ANSWER' | 'SYNTAX_ERROR' | 'COLUMN_MISMATCH' | 'ROW_COUNT_MISMATCH';
  errorMessage?: string;
  diagnosis?: string;
  runtimeMs: number;
  userResult?: {
    columns: string[];
    rows: any[][];
  };
  expectedOutput: {
    columns: string[];
    rows: any[][];
  };
  mismatches?: {
    rowIdx: number;
    colIdx: number;
    colName: string;
    userVal: any;
    expectedVal: any;
  }[];
}

let sqlJsInstance: any = null;

async function getSqlJs() {
  if (!sqlJsInstance) {
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    const isBrowser = typeof window !== 'undefined' && !isNode;
    sqlJsInstance = await initSqlJs(
      isBrowser ? { locateFile: () => '/sql-wasm.wasm' } : undefined
    );
  }
  return sqlJsInstance;
}

/**
 * Preloads WASM binary during PvP 3-2-1 countdown so first query runs instantaneously.
 */
export async function warmupChallengeSqlJs(): Promise<void> {
  await getSqlJs();
}

/**
 * Normalizes a value for comparison (handles nulls, float precision tolerance, string trimming)
 */
function valuesMatch(valA: any, valB: any): boolean {
  if ((valA === null || valA === undefined) && (valB === null || valB === undefined)) {
    return true;
  }
  if ((valA === null || valA === undefined) || (valB === null || valB === undefined)) {
    return false;
  }

  // Numerical comparison with float precision tolerance (1e-4)
  const numA = Number(valA);
  const numB = Number(valB);
  if (!isNaN(numA) && !isNaN(numB) && typeof valA !== 'boolean' && typeof valB !== 'boolean') {
    return Math.abs(numA - numB) < 0.0001;
  }

  // String comparison
  return String(valA).trim().toLowerCase() === String(valB).trim().toLowerCase();
}

/**
 * Checks if two row tuples match across all columns in order
 */
function rowsMatch(rowA: any[], rowB: any[]): boolean {
  if (!rowA || !rowB || rowA.length !== rowB.length) return false;
  for (let c = 0; c < rowA.length; c++) {
    if (!valuesMatch(rowA[c], rowB[c])) return false;
  }
  return true;
}

/**
 * Deterministic offline Mistake Explainer comparing user SQL + output vs expected output.
 * Zero LLM calls — catches the most common SQL student errors immediately.
 */
export function diagnoseSqlMistake(params: {
  status: EvaluationResult['status'];
  userSql: string;
  canonicalSql?: string;
  userResult?: { columns: string[]; rows: unknown[][] };
  expectedOutput: { columns: string[]; rows: unknown[][] };
}): string | undefined {
  if (params.status === 'ACCEPTED' || params.status === 'SYNTAX_ERROR') return undefined;

  const userUpper = (params.userSql || '').replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').toUpperCase();
  const canonUpper = (params.canonicalSql || '').toUpperCase();
  const userRows = params.userResult?.rows || [];
  const expRows = params.expectedOutput?.rows || [];

  // 1. Classic SQL NULL comparison pitfall (`= NULL` or `!= NULL` or `<> NULL`)
  if (/(?:=|!=|<>)\s*NULL\b/.test(userUpper)) {
    return 'Comparing against NULL with = / != always yields UNKNOWN in SQL. Use IS NULL or IS NOT NULL instead.';
  }

  // 2. Column mismatch / missing alias
  if (params.status === 'COLUMN_MISMATCH') {
    const uCols = params.userResult?.columns || [];
    const eCols = params.expectedOutput?.columns || [];
    if (uCols.length !== eCols.length) {
      return `Your SELECT returns ${uCols.length} column(s) instead of ${eCols.length}. Verify which fields the prompt asks for: [${eCols.join(', ')}].`;
    }
    return `Your column names/order differ from [${eCols.join(', ')}]. Use AS aliases to match the required headers.`;
  }

  // 3. INNER JOIN dropping unmatched rows
  if (
    userRows.length < expRows.length &&
    /\bJOIN\b/.test(userUpper) &&
    !/\bLEFT\s+(?:OUTER\s+)?JOIN\b/.test(userUpper) &&
    /\bLEFT\s+(?:OUTER\s+)?JOIN\b/.test(canonUpper)
  ) {
    return 'Your INNER JOIN dropped rows with no matching record. Try LEFT JOIN to preserve unmatched rows (e.g., customers with 0 orders or NULLs).';
  }

  // 4. Duplicate rows needing DISTINCT or GROUP BY
  if (userRows.length > expRows.length) {
    const uniqueKeys = new Set(userRows.map((r) => JSON.stringify(r)));
    if (uniqueKeys.size === expRows.length) {
      return 'Your query produced duplicate rows matching the expected unique count. Add DISTINCT or refine your GROUP BY.';
    }
    if (!/\bWHERE\b/.test(userUpper) && /\bWHERE\b/.test(canonUpper)) {
      return `Returned ${userRows.length - expRows.length} extra row(s). Double-check your WHERE filter conditions.`;
    }
    return `Returned ${userRows.length - expRows.length} extra row(s). Check join cardinality (1-to-many blowup) or add HAVING / DISTINCT.`;
  }

  // 5. Missing rows diagnosis
  if (userRows.length < expRows.length) {
    if (/\bWHERE\b/.test(userUpper) && !/\bIS\s+NULL\b/.test(userUpper) && /\bIS\s+NULL\b/.test(canonUpper)) {
      return 'Your WHERE clause may be filtering out NULL values accidentally. Check whether you need OR col IS NULL.';
    }
    if (/\bHAVING\b/.test(userUpper) && /\bWHERE\b/.test(userUpper)) {
      return `Missing ${expRows.length - userRows.length} row(s). Ensure pre-aggregation filters stay in WHERE and aggregate conditions stay in HAVING.`;
    }
    return `Missing ${expRows.length - userRows.length} expected row(s). Review overly strict WHERE predicates, INNER JOINs, or LIMIT bounds.`;
  }

  // 6. Same rows, wrong order
  if (userRows.length === expRows.length && userRows.length > 1) {
    const sortedKey = (rows: unknown[][]) => rows.map((r) => JSON.stringify(r)).sort().join('|');
    if (sortedKey(userRows) === sortedKey(expRows)) {
      return 'Your row values are 100% correct, but the sort order differs. Add or check ORDER BY (ASC / DESC).';
    }
  }

  // 7. Aggregation/rounding hint
  if (/\bROUND\s*\(/.test(canonUpper) && !/\bROUND\s*\(/.test(userUpper)) {
    return 'Check numeric precision — the reference solution applies ROUND(...) to one or more calculated columns.';
  }

  return 'Compare the highlighted cells carefully: check join keys, NULL handling (COALESCE/IFNULL), and grouping granularity.';
}

/**
 * Evaluates a user SQL query submission against a challenge payload
 */
export async function evaluateChallengeSubmission(
  challenge: SQLChallenge,
  userSql: string,
  dialect?: Dialect
): Promise<EvaluationResult> {
  const startTime = performance.now();
  if (typeof userSql !== 'string' || userSql.length > 65536) {
    return {
      isCorrect: false,
      status: 'SYNTAX_ERROR',
      errorMessage: 'SQL submission must be a valid string under 64 KB.',
      runtimeMs: 0,
      expectedOutput: challenge.expectedOutput,
    };
  }
  let db: SqlJsDatabase | null = null;

  try {
    const SQL = await getSqlJs();
    db = new SQL.Database();
    if (!db) {
      throw new Error('Failed to initialize SQLite WASM database');
    }

    // Register all custom multi-dialect functions
    registerCustomSqliteFunctions(db);

    // 1. Materialize DDL Schema and DML Seed Dataset
    db.run(challenge.inputSchemaSql);
    db.run(challenge.seedDataSql);

    // 2. Transpile dialect sugar (e.g., TOP n, ILIKE, ::type) cleanly before executing in SQLite
    const execSql =
      dialect && dialect !== 'SQLite' ? transpileDialectForSqlite(userSql) : userSql;
    const isDmlMutation = /^\s*(UPDATE|DELETE|INSERT)\b/i.test(userSql);

    let results = db.exec(execSql);

    // Support DML challenges (e.g. #196 Delete Duplicate Emails, #627 Swap Salary) where students write DELETE/UPDATE
    if ((!results || results.length === 0) && isDmlMutation && challenge.inputTables?.length > 0) {
      const targetTable = challenge.inputTables[0].tableName;
      const expectedCols = challenge.expectedOutput?.columns || [];
      const colProjection =
        expectedCols.length > 0
          ? expectedCols.map((c) => `"${c.replace(/"/g, '')}"`).join(', ')
          : '*';
      results = db.exec(`SELECT ${colProjection} FROM "${targetTable.replace(/"/g, '')}";`);
    }

    const runtimeMs = performance.now() - startTime;

    if (!results || results.length === 0) {
      const isExpectedEmpty = challenge.expectedOutput.rows.length === 0;
      return {
        isCorrect: isExpectedEmpty,
        status: isExpectedEmpty ? 'ACCEPTED' : 'ROW_COUNT_MISMATCH',
        errorMessage: isExpectedEmpty ? undefined : 'Query returned 0 rows.',
        diagnosis: isExpectedEmpty
          ? undefined
          : diagnoseSqlMistake({
              status: 'ROW_COUNT_MISMATCH',
              userSql,
              canonicalSql: challenge.solutionSql,
              userResult: { columns: challenge.expectedOutput.columns, rows: [] },
              expectedOutput: challenge.expectedOutput,
            }),
        runtimeMs,
        userResult: { columns: challenge.expectedOutput.columns, rows: [] },
        expectedOutput: challenge.expectedOutput,
      };
    }

    const userColumns = results[0].columns || [];
    const userRows = results[0].values || [];

    const userResult = { columns: userColumns, rows: userRows };
    const expectedCols = challenge.expectedOutput.columns;
    const expectedRows = challenge.expectedOutput.rows;

    // 3. Column Count & Name Verification
    if (userColumns.length !== expectedCols.length) {
      return {
        isCorrect: false,
        status: 'COLUMN_MISMATCH',
        errorMessage: `Column count mismatch: Expected ${expectedCols.length} columns [${expectedCols.join(', ')}], but your query returned ${userColumns.length} columns [${userColumns.join(', ')}].`,
        diagnosis: diagnoseSqlMistake({
          status: 'COLUMN_MISMATCH',
          userSql,
          canonicalSql: challenge.solutionSql,
          userResult,
          expectedOutput: challenge.expectedOutput,
        }),
        runtimeMs,
        userResult,
        expectedOutput: challenge.expectedOutput,
      };
    }

    for (let c = 0; c < expectedCols.length; c++) {
      if (userColumns[c].toLowerCase() !== expectedCols[c].toLowerCase()) {
        return {
          isCorrect: false,
          status: 'COLUMN_MISMATCH',
          errorMessage: `Column header mismatch at position ${c + 1}: Expected "${expectedCols[c]}", but query returned "${userColumns[c]}". Use "AS ${expectedCols[c]}" to alias the column.`,
          diagnosis: diagnoseSqlMistake({
            status: 'COLUMN_MISMATCH',
            userSql,
            canonicalSql: challenge.solutionSql,
            userResult,
            expectedOutput: challenge.expectedOutput,
          }),
          runtimeMs,
          userResult,
          expectedOutput: challenge.expectedOutput,
        };
      }
    }

    // 4. Row Count Verification
    if (userRows.length !== expectedRows.length) {
      return {
        isCorrect: false,
        status: 'ROW_COUNT_MISMATCH',
        errorMessage: `Row count mismatch: Expected ${expectedRows.length} rows, but your query returned ${userRows.length} rows.`,
        diagnosis: diagnoseSqlMistake({
          status: 'ROW_COUNT_MISMATCH',
          userSql,
          canonicalSql: challenge.solutionSql,
          userResult,
          expectedOutput: challenge.expectedOutput,
        }),
        runtimeMs,
        userResult,
        expectedOutput: challenge.expectedOutput,
      };
    }

    // 5. Row Comparison: Order-dependent vs Multiset frequency matching
    const requireStrictOrder = Boolean(challenge.requireOrder || challenge.ordered);

    if (requireStrictOrder) {
      const mismatches: {
        rowIdx: number;
        colIdx: number;
        colName: string;
        userVal: any;
        expectedVal: any;
      }[] = [];

      for (let r = 0; r < expectedRows.length; r++) {
        for (let c = 0; c < expectedCols.length; c++) {
          const uVal = userRows[r] ? userRows[r][c] : undefined;
          const eVal = expectedRows[r][c];

          if (!valuesMatch(uVal, eVal)) {
            mismatches.push({
              rowIdx: r + 1,
              colIdx: c,
              colName: expectedCols[c],
              userVal: uVal,
              expectedVal: eVal,
            });
          }
        }
      }

      if (mismatches.length > 0) {
        return {
          isCorrect: false,
          status: 'WRONG_ANSWER',
          errorMessage: `Wrong answer: ${mismatches.length} cell(s) mismatched output expectation (ORDER BY required).`,
          diagnosis: diagnoseSqlMistake({
            status: 'WRONG_ANSWER',
            userSql,
            canonicalSql: challenge.solutionSql,
            userResult,
            expectedOutput: challenge.expectedOutput,
          }),
          runtimeMs,
          userResult,
          expectedOutput: challenge.expectedOutput,
          mismatches,
        };
      }
    } else {
      // Multiset 1-to-1 matching
      const matchedExpectedIndices = new Set<number>();
      for (let uIdx = 0; uIdx < userRows.length; uIdx++) {
        const uRow = userRows[uIdx];
        let foundMatch = false;

        for (let eIdx = 0; eIdx < expectedRows.length; eIdx++) {
          if (matchedExpectedIndices.has(eIdx)) continue;
          if (rowsMatch(uRow, expectedRows[eIdx])) {
            matchedExpectedIndices.add(eIdx);
            foundMatch = true;
            break;
          }
        }

        if (!foundMatch) {
          return {
            isCorrect: false,
            status: 'WRONG_ANSWER',
            errorMessage: `Wrong answer: User row [${uRow.join(', ')}] does not match any expected row in the target set.`,
            diagnosis: diagnoseSqlMistake({
              status: 'WRONG_ANSWER',
              userSql,
              canonicalSql: challenge.solutionSql,
              userResult,
              expectedOutput: challenge.expectedOutput,
            }),
            runtimeMs,
            userResult,
            expectedOutput: challenge.expectedOutput,
          };
        }
      }
    }

    // 6. Grade Hidden Edge Test Cases (if configured)
    if (challenge.hiddenTestCases && challenge.hiddenTestCases.length > 0) {
      for (let i = 0; i < challenge.hiddenTestCases.length; i++) {
        const tc = challenge.hiddenTestCases[i];
        let tcDb: SqlJsDatabase | null = null;
        try {
          tcDb = new SQL.Database();
          if (!tcDb) {
            throw new Error('Failed to initialize SQLite for hidden test case');
          }
          registerCustomSqliteFunctions(tcDb);
          tcDb.run(challenge.inputSchemaSql);
          tcDb.run(tc.seedDataSql);

          let tcRes = tcDb.exec(execSql);
          if ((!tcRes || tcRes.length === 0) && isDmlMutation && challenge.inputTables?.length > 0) {
            const targetTable = challenge.inputTables[0].tableName;
            const expectedCols = tc.expectedOutput?.columns || [];
            const colProjection =
              expectedCols.length > 0
                ? expectedCols.map((c) => `"${c.replace(/"/g, '')}"`).join(', ')
                : '*';
            tcRes = tcDb.exec(`SELECT ${colProjection} FROM "${targetTable.replace(/"/g, '')}";`);
          }
          const tcCols = tcRes[0]?.columns || [];
          const tcUserRows = tcRes[0]?.values || [];
          const tcExpCols = tc.expectedOutput.columns || [];

          if (tcExpCols.length > 0 && tcCols.length !== tcExpCols.length) {
            return {
              isCorrect: false,
              status: 'COLUMN_MISMATCH',
              errorMessage: `Failed on hidden edge case #${i + 1} (${tc.name}): Expected ${tcExpCols.length} columns [${tcExpCols.join(', ')}], got ${tcCols.length}.`,
              runtimeMs,
              expectedOutput: challenge.expectedOutput,
            };
          }

          if (tcUserRows.length !== tc.expectedOutput.rows.length) {
            return {
              isCorrect: false,
              status: 'WRONG_ANSWER',
              errorMessage: `Failed on hidden edge case #${i + 1} (${tc.name}): Expected ${tc.expectedOutput.rows.length} rows, but query returned ${tcUserRows.length}. Check boundary & NULL conditions.`,
              runtimeMs,
              expectedOutput: challenge.expectedOutput,
            };
          }

          if (requireStrictOrder) {
            for (let r = 0; r < tc.expectedOutput.rows.length; r++) {
              if (!rowsMatch(tcUserRows[r], tc.expectedOutput.rows[r])) {
                return {
                  isCorrect: false,
                  status: 'WRONG_ANSWER',
                  errorMessage: `Failed on hidden edge case #${i + 1} (${tc.name}): Row ${r + 1} mismatch (ORDER BY required).`,
                  runtimeMs,
                  expectedOutput: challenge.expectedOutput,
                };
              }
            }
          } else {
            // Check multiset matching on hidden case
            const matchedTc = new Set<number>();
            for (const uRow of tcUserRows) {
              let matched = false;
              for (let eIdx = 0; eIdx < tc.expectedOutput.rows.length; eIdx++) {
                if (matchedTc.has(eIdx)) continue;
                if (rowsMatch(uRow, tc.expectedOutput.rows[eIdx])) {
                  matchedTc.add(eIdx);
                  matched = true;
                  break;
                }
              }
              if (!matched) {
                return {
                  isCorrect: false,
                  status: 'WRONG_ANSWER',
                  errorMessage: `Failed on hidden edge case #${i + 1} (${tc.name}): Produced unexpected values on edge case dataset.`,
                  runtimeMs,
                  expectedOutput: challenge.expectedOutput,
                };
              }
            }
          }
        } finally {
          if (tcDb) {
            try { tcDb.close(); } catch {}
          }
        }
      }
    }

    return {
      isCorrect: true,
      status: 'ACCEPTED',
      runtimeMs,
      userResult,
      expectedOutput: challenge.expectedOutput,
    };
  } catch (err: any) {
    const runtimeMs = performance.now() - startTime;
    return {
      isCorrect: false,
      status: 'SYNTAX_ERROR',
      errorMessage: err.message || 'SQL Execution Error',
      runtimeMs,
      expectedOutput: challenge.expectedOutput,
    };
  } finally {
    if (db) {
      try {
        db.close();
      } catch (e) {
        // ignore
      }
    }
  }
}
