/**
 * predicate_extractor.ts — Non-Destructive AST Predicate & Column Reference Extractor
 * Extracts WHERE / HAVING / JOIN ON filter constraints and per-table column references
 * so synthetic rows satisfy real user filters and inferred tables can safely auto-evolve.
 * Always wrapped in try/catch — returns empty result on any obscure/malformed SQL.
 */

import { parse, Dialect } from './parser';

export interface BoundConstraint {
  value: number | string;
  inclusive: boolean;
}

export interface ColumnPredicateConstraint {
  equals: Array<string | number | boolean>;
  inValues: Array<string | number>;
  likePatterns: string[];
  min?: BoundConstraint;
  max?: BoundConstraint;
}

export interface PredicateExtractionResult {
  /** Keyed by "table.col" and unqualified "col" (lowercase) */
  constraints: Record<string, ColumnPredicateConstraint>;
  /** Table aliases map (lowercase alias -> lowercase real table name) */
  aliases: Record<string, string>;
  /** Columns explicitly referenced per table (lowercase) */
  referencedColumnsByTable: Record<string, string[]>;
  /** SELECT output aliases to exclude from auto-evolution */
  selectAliases: string[];
}

function emptyConstraint(): ColumnPredicateConstraint {
  return { equals: [], inValues: [], likePatterns: [] };
}

function ensureConstraint(map: Record<string, ColumnPredicateConstraint>, key: string): ColumnPredicateConstraint {
  if (!map[key]) map[key] = emptyConstraint();
  return map[key];
}

function extractLiteralValue(node: any): string | number | boolean | null {
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'number' && typeof node.value === 'number') return node.value;
  if ((node.type === 'single_quote_string' || node.type === 'string') && node.value !== undefined) {
    return String(node.value);
  }
  if (node.type === 'bool') return Boolean(node.value);
  if (node.type === 'unary_expr' && node.operator === '-' && node.expr?.type === 'number') {
    return -Number(node.expr.value);
  }
  return null;
}

function resolveColRef(node: any, aliases: Record<string, string>, defaultTable?: string): { table?: string; column: string } | null {
  if (!node || typeof node !== 'object' || node.type !== 'column_ref') return null;
  let colName = '';
  if (typeof node.column === 'string') colName = node.column;
  else if (node.column?.expr?.value) colName = String(node.column.expr.value);
  else if (typeof node.column?.value === 'string') colName = node.column.value;

  colName = colName.toLowerCase().trim();
  if (!colName || colName === '*') return null;

  const rawTbl = node.table ? String(node.table).toLowerCase().trim() : '';
  const resolvedTbl = rawTbl ? (aliases[rawTbl] || rawTbl) : defaultTable;
  return { table: resolvedTbl, column: colName };
}

function recordConstraint(
  map: Record<string, ColumnPredicateConstraint>,
  ref: { table?: string; column: string },
  apply: (c: ColumnPredicateConstraint) => void
) {
  apply(ensureConstraint(map, ref.column));
  if (ref.table) {
    apply(ensureConstraint(map, `${ref.table}.${ref.column}`));
  }
}

export function extractPredicates(sql: string, dialect: Dialect = 'MySQL'): PredicateExtractionResult {
  const empty: PredicateExtractionResult = {
    constraints: {},
    aliases: {},
    referencedColumnsByTable: {},
    selectAliases: [],
  };

  if (!sql || typeof sql !== 'string') return empty;

  try {
    const parseResult = parse(sql, dialect);
    if (!parseResult.ok || !parseResult.ast) return empty;

    const astNodes = Array.isArray(parseResult.ast) ? parseResult.ast : [parseResult.ast];
    const aliases: Record<string, string> = {};
    const constraints: Record<string, ColumnPredicateConstraint> = {};
    const tableCols = new Map<string, Set<string>>();
    const selectAliasSet = new Set<string>();
    const fromTables: string[] = [];

    const addTableCol = (tbl: string | undefined, col: string) => {
      if (!tbl || !col || col === '*') return;
      const t = tbl.toLowerCase();
      if (!tableCols.has(t)) tableCols.set(t, new Set());
      tableCols.get(t)!.add(col.toLowerCase());
    };

    // Pass 1: Collect table names, aliases, and SELECT aliases
    const collectMetadata = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(collectMetadata);
        return;
      }
      if (Array.isArray(node.from)) {
        for (const f of node.from) {
          if (f?.table && typeof f.table === 'string') {
            const tbl = f.table.toLowerCase();
            fromTables.push(tbl);
            aliases[tbl] = tbl;
            if (f.as && typeof f.as === 'string') {
              aliases[f.as.toLowerCase()] = tbl;
            }
          }
        }
      }
      if (Array.isArray(node.columns)) {
        for (const c of node.columns) {
          if (c?.as && typeof c.as === 'string') {
            selectAliasSet.add(c.as.toLowerCase());
          }
        }
      }
      for (const k of Object.keys(node)) {
        if (typeof node[k] === 'object') collectMetadata(node[k]);
      }
    };
    collectMetadata(astNodes);

    const soleTable = new Set(fromTables).size === 1 ? fromTables[0] : undefined;

    // Pass 2: Extract predicates and column references
    const walkExpr = (node: any, insideSelectOrClause: boolean) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach((n) => walkExpr(n, insideSelectOrClause));
        return;
      }

      if (node.type === 'column_ref') {
        const ref = resolveColRef(node, aliases, soleTable);
        if (ref && ref.table && !selectAliasSet.has(ref.column)) {
          addTableCol(ref.table, ref.column);
        }
        return;
      }

      if (node.type === 'binary_expr') {
        const op = String(node.operator || '').toUpperCase();
        const leftRef = resolveColRef(node.left, aliases, soleTable);
        const rightRef = resolveColRef(node.right, aliases, soleTable);
        const leftLit = extractLiteralValue(node.left);
        const rightLit = extractLiteralValue(node.right);

        if (leftRef && rightLit !== null) {
          applyBinaryConstraint(constraints, leftRef, op, rightLit);
        } else if (rightRef && leftLit !== null) {
          const flippedOp = op === '>' ? '<' : op === '>=' ? '<=' : op === '<' ? '>' : op === '<=' ? '>=' : op;
          applyBinaryConstraint(constraints, rightRef, flippedOp, leftLit);
        } else if (leftRef && op === 'IN' && node.right?.type === 'expr_list' && Array.isArray(node.right.value)) {
          const vals = node.right.value
            .map((v: any) => extractLiteralValue(v))
            .filter((v: any): v is string | number => typeof v === 'string' || typeof v === 'number');
          if (vals.length > 0) {
            recordConstraint(constraints, leftRef, (c) => {
              c.inValues.push(...vals);
            });
          }
        } else if (leftRef && op === 'BETWEEN' && node.right?.type === 'expr_list' && Array.isArray(node.right.value)) {
          const v1 = extractLiteralValue(node.right.value[0]);
          const v2 = extractLiteralValue(node.right.value[1]);
          if (v1 !== null && typeof v1 !== 'boolean') {
            recordConstraint(constraints, leftRef, (c) => {
              c.min = { value: v1, inclusive: true };
            });
          }
          if (v2 !== null && typeof v2 !== 'boolean') {
            recordConstraint(constraints, leftRef, (c) => {
              c.max = { value: v2, inclusive: true };
            });
          }
        }
      }

      for (const k of Object.keys(node)) {
        if (typeof node[k] === 'object') walkExpr(node[k], true);
      }
    };

    walkExpr(astNodes, false);

    const referencedColumnsByTable: Record<string, string[]> = {};
    for (const [tbl, set] of tableCols.entries()) {
      referencedColumnsByTable[tbl] = Array.from(set);
    }

    return {
      constraints,
      aliases,
      referencedColumnsByTable,
      selectAliases: Array.from(selectAliasSet),
    };
  } catch {
    return empty;
  }
}

function applyBinaryConstraint(
  map: Record<string, ColumnPredicateConstraint>,
  ref: { table?: string; column: string },
  op: string,
  val: string | number | boolean
) {
  if (op === '=' || op === '==') {
    recordConstraint(map, ref, (c) => {
      if (!c.equals.includes(val)) c.equals.push(val);
    });
  } else if (op === 'LIKE' || op === 'ILIKE') {
    recordConstraint(map, ref, (c) => {
      c.likePatterns.push(String(val));
    });
  } else if ((op === '>' || op === '>=') && typeof val !== 'boolean') {
    recordConstraint(map, ref, (c) => {
      c.min = { value: val, inclusive: op === '>=' };
    });
  } else if ((op === '<' || op === '<=') && typeof val !== 'boolean') {
    recordConstraint(map, ref, (c) => {
      c.max = { value: val, inclusive: op === '<=' };
    });
  }
}
