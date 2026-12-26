import { describe, expect, it } from 'vitest';
import { parse } from '../../engine/parser';
import { analyzeSqlForCdo, type CdoTableSchema } from '../../engine/cdo/cdoRules';

const SCHEMAS: CdoTableSchema[] = [
  { tableName: 'customers', columns: ['id', 'name', 'email'] },
  { tableName: 'orders', columns: ['id', 'customer_id', 'total_usd', 'status', 'order_date'] },
  { tableName: 'flights', columns: ['id', 'airline', 'ticket_price', 'status'] },
];
const NAMES = SCHEMAS.map((s) => s.tableName);

describe('CDO SQL Torture Suite — 15+ Real Broken Queries Round-Trip Verified', () => {
  const autoFixCases: Array<{
    name: string;
    badSql: string;
    dialect?: 'PostgreSQL' | 'SQLite' | 'MySQL';
    execError?: string;
    expectedId: string;
  }> = [
    {
      name: 'Deleted FROM line before JOIN (alias c -> customers)',
      badSql: 'SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(o.total_usd), 2) AS revenue\n\nJOIN orders o ON c.id = o.customer_id\nGROUP BY c.name\nORDER BY revenue DESC',
      expectedId: 'sql_missing_from',
    },
    {
      name: 'Deleted FROM line without JOIN (matches columns to orders)',
      badSql: 'SELECT customer_id, total_usd\nWHERE total_usd > 100',
      expectedId: 'sql_missing_from',
    },
    {
      name: 'JOIN placed after GROUP BY & ORDER BY',
      badSql: 'SELECT c.name, COUNT(o.id) AS orders\nFROM customers c\nGROUP BY c.name\nORDER BY orders DESC\nJOIN orders o ON c.id = o.customer_id',
      expectedId: 'sql_clause_order',
    },
    {
      name: 'WHERE placed after GROUP BY',
      badSql: 'SELECT status, COUNT(*)\nFROM orders\nGROUP BY status\nWHERE total_usd > 50;',
      expectedId: 'sql_clause_order',
    },
    {
      name: 'ORDER BY placed after LIMIT',
      badSql: 'SELECT id, name\nFROM customers\nLIMIT 10\nORDER BY name ASC;',
      expectedId: 'sql_clause_order',
    },
    {
      name: 'Trailing comma before FROM',
      badSql: 'SELECT id, name,\nFROM customers;',
      expectedId: 'sql_trailing_comma',
    },
    {
      name: 'Double comma in SELECT list',
      badSql: 'SELECT id, , name FROM customers;',
      expectedId: 'sql_trailing_comma',
    },
    {
      name: 'Missing comma between multi-line SELECT expressions',
      badSql: 'SELECT c.name\nCOUNT(o.id) AS orders\nFROM customers c\nJOIN orders o ON c.id = o.customer_id\nGROUP BY c.name',
      expectedId: 'sql_missing_comma',
    },
    {
      name: 'Keyword typo FORM -> FROM',
      badSql: 'SELECT id, name FORM customers LIMIT 5;',
      expectedId: 'sql_kw_typo',
    },
    {
      name: 'Keyword typo WHER -> WHERE',
      badSql: 'SELECT id FROM orders WHER total_usd > 10;',
      expectedId: 'sql_kw_typo',
    },
    {
      name: 'Keyword typo GROP BY -> GROUP BY',
      badSql: 'SELECT status, COUNT(*) FROM orders GROP BY status;',
      expectedId: 'sql_kw_typo',
    },
    {
      name: 'WHERE filtering aggregate AVG() -> HAVING',
      badSql: 'SELECT airline, AVG(ticket_price)\nFROM flights\nGROUP BY airline\nWHERE AVG(ticket_price) > 400;',
      expectedId: 'sql_where_agg',
    },
    {
      name: 'JavaScript == instead of =',
      badSql: "SELECT id FROM orders WHERE status == 'paid';",
      expectedId: 'sql_double_equals',
    },
    {
      name: 'JavaScript && instead of AND',
      badSql: "SELECT id FROM orders WHERE total_usd > 10 && status = 'paid';",
      expectedId: 'sql_double_amp',
    },
    {
      name: 'Leading AND right after WHERE',
      badSql: 'SELECT id FROM orders WHERE AND total_usd > 10;',
      expectedId: 'sql_where_leading_op',
    },
    {
      name: 'Dangling trailing AND at end of query',
      badSql: 'SELECT id FROM orders WHERE total_usd > 10 AND',
      expectedId: 'sql_trailing_bool_op',
    },
    {
      name: 'Missing GROUP BY when mixing column + COUNT(*)',
      badSql: 'SELECT status, COUNT(*) AS cnt\nFROM orders\nORDER BY cnt DESC;',
      expectedId: 'sql_missing_groupby',
    },
    {
      name: 'Incomplete GROUP BY missing second non-agg column',
      badSql: 'SELECT c.name, c.email, COUNT(o.id)\nFROM customers c\nJOIN orders o ON c.id = o.customer_id\nGROUP BY c.name;',
      expectedId: 'sql_incomplete_groupby',
    },
    {
      name: 'Undefined table alias x.name -> c.name',
      badSql: 'SELECT x.name FROM customers c LIMIT 5;',
      expectedId: 'sql_undef_alias',
    },
    {
      name: 'JOIN missing ON suggests real FK predicate from catalog',
      badSql: 'SELECT c.name, o.total_usd FROM customers c JOIN orders o LIMIT 5;',
      expectedId: 'sql_join_no_on',
    },
    {
      name: 'Typoed table name via live catalog Levenshtein',
      badSql: 'SELECT * FROM custmers LIMIT 5;',
      execError: 'no such table: custmers',
      expectedId: 'sql_typo_custmers',
    },
    {
      name: 'Typoed column name via live catalog Levenshtein',
      badSql: 'SELECT toatl_usd FROM orders LIMIT 5;',
      execError: 'no such column: toatl_usd',
      expectedId: 'sql_col_typo_toatl_usd',
    },
    {
      name: 'TOP n inside PostgreSQL dialect -> LIMIT n',
      badSql: 'SELECT TOP 5 id FROM flights;',
      dialect: 'PostgreSQL',
      expectedId: 'sql_top_mismatch',
    },
    {
      name: 'ILIKE inside SQLite dialect -> LIKE',
      badSql: "SELECT name FROM customers WHERE name ILIKE '%a%';",
      dialect: 'SQLite',
      expectedId: 'sql_ilike_sqlite',
    },
    {
      name: 'Comparing NULL with =',
      badSql: 'SELECT id FROM orders WHERE status = NULL LIMIT 10;',
      expectedId: 'sql_null_cmp',
    },
  ];

  for (const tc of autoFixCases) {
    it(`catches and cleanly auto-fixes: ${tc.name}`, () => {
      const dialect = tc.dialect ?? 'PostgreSQL';
      const findings = analyzeSqlForCdo({
        sql: tc.badSql,
        dialect,
        tableNames: NAMES,
        tableSchemas: SCHEMAS,
        execError: tc.execError ?? null,
      });
      const hit = findings.find((f) => f.id === tc.expectedId);
      expect(hit, `Expected finding "${tc.expectedId}" in ${JSON.stringify(findings.map((f) => f.id))}`).toBeTruthy();
      expect(hit?.fixAction?.kind).toBe('rewrite_sql');
      if (hit?.fixAction?.kind === 'rewrite_sql') {
        const parsed = parse(hit.fixAction.nextSql, dialect);
        expect(parsed.ok, `Auto-fixed SQL failed to parse!\nFixed:\n${hit.fixAction.nextSql}`).toBe(true);
      }
    });
  }

  it('catches incomplete dangling clauses and unbalanced quotes/parens', () => {
    expect(analyzeSqlForCdo({ sql: 'SELECT * FROM', dialect: 'SQLite' })[0]?.id).toBe('sql_incomplete_clause');
    expect(analyzeSqlForCdo({ sql: 'SELECT * FROM orders WHERE', dialect: 'SQLite' })[0]?.id).toBe('sql_incomplete_clause');
    expect(analyzeSqlForCdo({ sql: 'SELECT * FROM orders LIMIT', dialect: 'SQLite' })[0]?.id).toBe('sql_incomplete_clause');
    expect(analyzeSqlForCdo({ sql: "SELECT * FROM orders WHERE status = 'open", dialect: 'SQLite' })[0]?.id).toBe('sql_unclosed_single_quote');
    expect(analyzeSqlForCdo({ sql: 'SELECT COUNT(id FROM orders', dialect: 'SQLite' })[0]?.id).toBe('sql_unclosed_paren');
    expect(analyzeSqlForCdo({ sql: 'SELECT COUNT(id)) FROM orders', dialect: 'SQLite' })[0]?.id).toBe('sql_extra_paren');
  });
});
