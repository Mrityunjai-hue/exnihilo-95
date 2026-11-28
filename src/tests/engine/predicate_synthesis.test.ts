import { describe, it, expect } from 'vitest';
import { SQLExecutor } from '../../engine/executor';

describe('Predicate-Aware Synthesis Accuracy', () => {
  it('returns matching rows on first run for equality + numeric inequality filters', async () => {
    const exec = new SQLExecutor();
    await exec.init();

    const res = await exec.execute(
      `SELECT id, status, total FROM orders WHERE status = 'shipped' AND total > 500;`,
      'SQLite',
      { rowsPerTable: 20 }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows.length).toBeGreaterThanOrEqual(5);
      for (const row of res.rows) {
        expect(row[1]).toBe('shipped');
        expect(Number(row[2])).toBeGreaterThan(500);
      }
    }
  });

  it('satisfies IN (...) and BETWEEN filters cleanly', async () => {
    const exec = new SQLExecutor();
    await exec.init();

    const res = await exec.execute(
      `SELECT id, tier, age FROM members WHERE tier IN ('Gold', 'Platinum') AND age BETWEEN 25 AND 40;`,
      'MySQL',
      { rowsPerTable: 20 }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows.length).toBeGreaterThanOrEqual(5);
      for (const row of res.rows) {
        expect(['Gold', 'Platinum']).toContain(row[1]);
        expect(Number(row[2])).toBeGreaterThanOrEqual(25);
        expect(Number(row[2])).toBeLessThanOrEqual(40);
      }
    }
  });

  it('satisfies LIKE pattern predicates', async () => {
    const exec = new SQLExecutor();
    await exec.init();

    const res = await exec.execute(
      `SELECT id, email FROM leads WHERE email LIKE '%@acme.com';`,
      'PostgreSQL',
      { rowsPerTable: 20 }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows.length).toBeGreaterThanOrEqual(5);
      for (const row of res.rows) {
        expect(String(row[1])).toMatch(/@acme\.com$/);
      }
    }
  });
});
