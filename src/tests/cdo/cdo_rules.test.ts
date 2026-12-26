import { describe, expect, it } from 'vitest';
import { emitCdoEvent, recordCdoCaseFixed, resetCdoBusForTests, getCdoCaseLog } from '../../engine/cdo/cdoBus';
import { searchCdoPlaybook } from '../../engine/cdo/cdoPlaybook';
import { analyzeSqlForCdo, buildCdoChecklists, detectAndFixSqlClauseOrder, detectMissingFromClause, detectTrailingCommaBeforeClause, detectUnbalancedSyntax, editDistance, eventToFinding, findClosestIdentifier, humanizeSqlParserError } from '../../engine/cdo/cdoRules';

describe('CDO Duck — Deterministic SQL & Typo Rules', () => {
  it('detects missing FROM clause and infers base table + alias from live catalog schemas', () => {
    const broken = [
      'SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(o.total_usd), 2) AS revenue',
      '',
      'JOIN orders o ON c.id = o.customer_id',
      'GROUP BY c.name',
      'ORDER BY revenue DESC',
    ].join('\n');
    const res = detectMissingFromClause(broken, ['customers', 'orders'], [
      { tableName: 'customers', columns: ['id', 'name', 'email'] },
      { tableName: 'orders', columns: ['id', 'customer_id', 'total_usd'] },
    ]);
    expect(res).toBeTruthy();
    expect(res?.title).toContain('customers');
    expect(res?.nextSql).toContain('FROM customers c\nJOIN orders o ON c.id = o.customer_id');

    const findings = analyzeSqlForCdo({
      sql: broken,
      dialect: 'PostgreSQL',
      tableNames: ['customers', 'orders'],
      tableSchemas: [
        { tableName: 'customers', columns: ['id', 'name'] },
        { tableName: 'orders', columns: ['id', 'customer_id', 'total_usd'] },
      ],
      execError: 'Expected "(" ... or end of input but "J" found.',
    });
    expect(findings[0]?.id).toBe('sql_missing_from');
    expect(findings[0]?.fixLabel).toBe('Insert FROM customers c');
  });

  it('catches trailing commas, unclosed quotes, and unbalanced parentheses', () => {
    const comma = detectTrailingCommaBeforeClause('SELECT a, b,\nFROM users;');
    expect(comma?.nextSql).toBe('SELECT a, b\nFROM users;');
    expect(detectUnbalancedSyntax("SELECT * FROM users WHERE name = 'Alice")).toBeTruthy();
    expect(detectUnbalancedSyntax('SELECT COUNT(id FROM users')).toBeTruthy();
    expect(detectUnbalancedSyntax('SELECT COUNT(id)) FROM users')).toBeTruthy();
  });

  it('detects misplaced JOIN after GROUP BY / ORDER BY and reorders query accurately', () => {
    const bad = [
      'SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(o.total_usd), 2) AS revenue',
      'FROM customers c',
      'GROUP BY c.name',
      'ORDER BY revenue DESC',
      'JOIN orders o ON c.id = o.customer_id',
    ].join('\n');
    const findings = analyzeSqlForCdo({
      sql: bad,
      dialect: 'PostgreSQL',
      execError: 'Expected ",", "--", "/*", ";", "EXCEPT" or end of input but "J" found.',
    });
    const orderFix = findings.find((f) => f.id === 'sql_clause_order');
    expect(orderFix).toBeTruthy();
    expect(orderFix?.title).toContain('JOIN');
    expect(orderFix?.fixAction?.kind).toBe('rewrite_sql');
    if (orderFix?.fixAction?.kind === 'rewrite_sql') {
      const outLines = orderFix.fixAction.nextSql.split('\n');
      expect(outLines[1]).toBe('FROM customers c');
      expect(outLines[2]).toBe('JOIN orders o ON c.id = o.customer_id');
      expect(outLines[3]).toBe('GROUP BY c.name');
      expect(outLines[4]).toBe('ORDER BY revenue DESC');
    }
  });

  it('reorders WHERE after GROUP BY and ORDER BY after LIMIT, and humanizes PEG.js errors', () => {
    const fixWhere = detectAndFixSqlClauseOrder('SELECT dept, COUNT(*)\nFROM emp\nGROUP BY dept\nWHERE active = 1;');
    expect(fixWhere?.nextSql).toBe('SELECT dept, COUNT(*)\nFROM emp\nWHERE active = 1\nGROUP BY dept;');

    const fixLim = detectAndFixSqlClauseOrder('SELECT id\nFROM emp\nLIMIT 10\nORDER BY id DESC');
    expect(fixLim?.nextSql).toBe('SELECT id\nFROM emp\nORDER BY id DESC\nLIMIT 10');

    const human = humanizeSqlParserError('Expected ",", "--" or end of input but "J" found.', 'SELECT a\nFROM t\nJOIN b ON a.id = b.id');
    expect(human.title).toContain('JOIN');
    expect(human.summary).not.toContain('Expected ","');
  });

  it('flags WHERE with aggregate function and produces a HAVING rewrite', () => {
    const findings = analyzeSqlForCdo({
      sql: 'SELECT airline, AVG(ticket_price)\nFROM flights\nGROUP BY airline\nWHERE AVG(ticket_price) > 400;',
      dialect: 'PostgreSQL',
    });
    const hit = findings.find((f) => f.id === 'sql_where_agg');
    expect(hit).toBeTruthy();
    expect(hit?.severity).toBe('critical');
    expect(hit?.diff?.after).toContain('HAVING AVG(ticket_price) > 400');
    expect(hit?.fixAction?.kind).toBe('rewrite_sql');
    if (hit?.fixAction?.kind === 'rewrite_sql') {
      expect(hit.fixAction.nextSql).toContain('HAVING AVG(ticket_price) > 400');
      expect(hit.fixAction.nextSql).not.toContain('WHERE AVG(');
    }
  });

  it('catches = NULL and != NULL traps with safe IS NULL / IS NOT NULL rewrite', () => {
    const findings = analyzeSqlForCdo({
      sql: 'SELECT * FROM users WHERE deleted_at = NULL LIMIT 10;',
      dialect: 'SQLite',
    });
    const hit = findings.find((f) => f.id === 'sql_null_cmp');
    expect(hit).toBeTruthy();
    if (hit?.fixAction?.kind === 'rewrite_sql') {
      expect(hit.fixAction.nextSql).toContain('IS NULL');
    }
  });

  it('detects dialect mismatch (TOP in PostgreSQL, ILIKE in SQLite) and JOIN without ON', () => {
    const pg = analyzeSqlForCdo({ sql: 'SELECT TOP 5 * FROM orders;', dialect: 'PostgreSQL' });
    expect(pg.some((f) => f.id === 'sql_top_mismatch')).toBe(true);

    const sq = analyzeSqlForCdo({ sql: 'SELECT * FROM users WHERE name ILIKE "%ali%";', dialect: 'SQLite' });
    expect(sq.some((f) => f.id === 'sql_ilike_sqlite')).toBe(true);

    const j = analyzeSqlForCdo({ sql: 'SELECT * FROM a JOIN b LIMIT 10;', dialect: 'SQLite' });
    expect(j.some((f) => f.id === 'sql_join_no_on')).toBe(true);
  });

  it('suggests closest table name via bounded Levenshtein distance', () => {
    expect(editDistance('custmers', 'customers')).toBe(1);
    expect(findClosestIdentifier('custmers', ['orders', 'customers', 'flights'], 2)).toBe('customers');
    expect(findClosestIdentifier('completely_unrelated_xyz', ['orders', 'customers'], 2)).toBeNull();

    const findings = analyzeSqlForCdo({
      sql: 'SELECT * FROM custmers LIMIT 5;',
      dialect: 'SQLite',
      tableNames: ['customers', 'orders'],
      execError: 'no such table: custmers',
    });
    const typo = findings.find((f) => f.id === 'sql_typo_custmers');
    expect(typo).toBeTruthy();
    expect(typo?.title).toContain('customers');
    if (typo?.fixAction?.kind === 'rewrite_sql') {
      expect(typo.fixAction.nextSql).toContain('FROM customers');
    }
  });

  it('builds grounded checklists referencing active SQL structure', () => {
    const lists = buildCdoChecklists({ sql: 'SELECT * FROM a LEFT JOIN b ON a.id = b.a_id WHERE b.x = 1', tableCount: 4 });
    expect(lists).toHaveLength(4);
    expect(lists[0].items[0].text).toContain('JOIN key');
    expect(lists[0].items[1].text).toContain('LEFT JOIN');
  });
});

describe('CDO Duck — Offline BM25 Playbook & Event Bus', () => {
  it('ranks relevant playbook cards locally with zero API calls', () => {
    const ocr = searchCdoPlaybook('tesseract receipt garbled ocr', 'all', 3);
    expect(ocr.length).toBeGreaterThan(0);
    expect(ocr[0].card.id).toBe('cv_ocr_low_conf');

    const nlp = searchCdoPlaybook('unseen vocab oov', 'all', 3);
    expect(nlp[0].card.id).toBe('nlp_unseen_vocab');

    const sql = searchCdoPlaybook('where avg having', 'all', 3);
    expect(sql[0].card.id).toBe('sql_where_agg');
  });

  it('classifies CDN offline errors and camera denials accurately', () => {
    const cdn = eventToFinding({ surface: 'cv', kind: 'cv_issue', message: 'Failed to fetch from cdn.jsdelivr.net' });
    expect(cdn?.id).toBe('rt_cdn_cv');
    const perm = eventToFinding({ surface: 'ml', kind: 'runtime_error', message: 'NotAllowedError: Permission denied camera' });
    expect(perm?.id).toBe('rt_perm_ml');
  });

  it('deduplicates repeated runtime events and tracks session case log', () => {
    resetCdoBusForTests();
    expect(emitCdoEvent({ surface: 'cv', kind: 'cv_issue', code: 'ocr_error', message: 'timeout' })).toBe(true);
    expect(emitCdoEvent({ surface: 'cv', kind: 'cv_issue', code: 'ocr_error', message: 'timeout' })).toBe(false);
    recordCdoCaseFixed({ id: 'f1', surface: 'sql', title: 'Moved AVG to HAVING' });
    expect(getCdoCaseLog()).toHaveLength(1);
  });
});
