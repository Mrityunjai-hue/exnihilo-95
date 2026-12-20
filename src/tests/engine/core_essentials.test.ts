import { describe, expect, it } from 'vitest';
import { diagnoseSqlMistake } from '../../utils/challengeEvaluator';
import { getDailyChallengeMeta } from '../../utils/challengePool';
import {
  decomposeSelectQuery,
  runLogicalStepPipeline,
  summarizeResultStory,
} from '../../engine/logical_stepper';
import { chunkRows, detectForeignKeys } from '../../utils/tabularImporter';
import { STARTER_WORLDS } from '../../data/starterWorlds';

describe('Core Essentials: Mistake Explainer, Daily Challenge, Logical Stepper & Multi-CSV FK', () => {
  it('diagnoses common SQL mistakes deterministically offline', () => {
    expect(
      diagnoseSqlMistake({
        status: 'ROW_COUNT_MISMATCH',
        userSql: 'SELECT id FROM customers WHERE referee_id != NULL;',
        expectedOutput: { columns: ['id'], rows: [[1]] },
      })
    ).toContain('IS NULL');

    expect(
      diagnoseSqlMistake({
        status: 'ROW_COUNT_MISMATCH',
        userSql: 'SELECT c.name, o.id FROM customers c INNER JOIN orders o ON c.id = o.customer_id;',
        canonicalSql: 'SELECT c.name, o.id FROM customers c LEFT JOIN orders o ON c.id = o.customer_id;',
        userResult: { columns: ['name', 'id'], rows: [['Alice', 1]] },
        expectedOutput: { columns: ['name', 'id'], rows: [['Alice', 1], ['Bob', null]] },
      })
    ).toContain('LEFT JOIN');

    expect(
      diagnoseSqlMistake({
        status: 'ROW_COUNT_MISMATCH',
        userSql: 'SELECT city FROM users;',
        userResult: { columns: ['city'], rows: [['NYC'], ['NYC']] },
        expectedOutput: { columns: ['city'], rows: [['NYC']] },
      })
    ).toContain('DISTINCT');

    expect(
      diagnoseSqlMistake({
        status: 'WRONG_ANSWER',
        userSql: 'SELECT id FROM items;',
        userResult: { columns: ['id'], rows: [[2], [1]] },
        expectedOutput: { columns: ['id'], rows: [[1], [2]] },
      })
    ).toContain('ORDER BY');
  });

  it('selects deterministic SQL of the Day per YYYY-MM-DD date key', () => {
    const a1 = getDailyChallengeMeta('2026-12-20');
    const a2 = getDailyChallengeMeta('2026-12-20');
    expect(a1.challenge.id).toBe(a2.challenge.id);
    expect(a1.challenge.id).toBeLessThan(3000);

    const seen = new Set(
      ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map(
        (d) => getDailyChallengeMeta(d).challenge.id
      )
    );
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('decomposes single SELECT queries and runs logical pipeline stages with row deltas', async () => {
    const sql = `SELECT dept, SUM(salary) AS total_sal
      FROM employees
      WHERE active = 1
      GROUP BY dept
      HAVING SUM(salary) > 100
      ORDER BY total_sal DESC
      LIMIT 5;`;

    const parsed = decomposeSelectQuery(sql);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.clauses.fromClause).toBe('employees');
      expect(parsed.clauses.whereClause).toBe('active = 1');
      expect(parsed.clauses.groupByClause).toBe('dept');
      expect(parsed.clauses.limitClause).toBe('5');
    }

    const cte = decomposeSelectQuery('WITH x AS (SELECT 1) SELECT * FROM x;');
    expect(cte.ok).toBe(false);

    const mockRowsByStage = [
      [['Eng', 500], ['Eng', 300], ['Ops', 200], ['Sales', 50]],
      [['Eng', 500], ['Eng', 300], ['Ops', 200]],
      [['Eng', 800], ['Ops', 200]],
      [['Eng', 800], ['Ops', 200]],
      [['Eng', 800], ['Ops', 200]],
    ];
    let idx = 0;
    const pipe = await runLogicalStepPipeline(sql, async () => {
      const rows = mockRowsByStage[idx++] || [];
      return { ok: true, columns: ['dept', 'salary'], rows, rowCount: rows.length };
    });
    expect(pipe.ok).toBe(true);
    if (pipe.ok) {
      expect(pipe.stages.map((s) => s.id)).toEqual(['from', 'where', 'group', 'select', 'order']);
      expect(pipe.stages[1].rowDelta).toBe(-1);
    }
  });

  it('generates offline Result Storyteller summaries from numeric results', () => {
    const story = summarizeResultStory(
      ['category', 'revenue'],
      [
        ['Hardware', 750],
        ['Software', 250],
      ]
    );
    expect(story).toContain('Hardware');
    expect(story).toContain('75.0%');
    expect(summarizeResultStory([], [])).toBeNull();
  });

  it('detects *_id foreign keys across Starter Worlds and chunks rows safely', () => {
    expect(STARTER_WORLDS).toHaveLength(3);
    const hospital = STARTER_WORLDS[0];
    const links = detectForeignKeys(hospital.tables);
    expect(links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fromTable: 'visits', fromColumn: 'patient_id', toTable: 'patients', toColumn: 'id' }),
        expect.objectContaining({ fromTable: 'visits', fromColumn: 'doctor_id', toTable: 'doctors', toColumn: 'id' }),
      ])
    );

    expect(chunkRows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
