import { describe, it, expect } from 'vitest';
import { SQLExecutor } from '../../engine/executor';

describe('Non-Destructive Schema Evolution Safety', () => {
  it('auto-evolves inferred tables via ALTER TABLE when querying new columns', async () => {
    const exec = new SQLExecutor();
    await exec.init();

    // Materialize initial inferred table
    const first = await exec.execute('SELECT id, name FROM customers;', 'SQLite', { rowsPerTable: 10 });
    expect(first.ok).toBe(true);

    // Follow-up query references brand new column `loyalty_tier`
    const second = await exec.execute(
      `SELECT c.id, c.name, c.loyalty_tier FROM customers c WHERE c.loyalty_tier = 'Platinum';`,
      'SQLite'
    );
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.columns).toContain('loyalty_tier');
      expect(second.rows.length).toBeGreaterThanOrEqual(1);
    }

    // Verify catalog DDL now includes loyalty_tier
    const ddl = exec.getTableDdl('customers');
    expect(ddl.toLowerCase()).toContain('loyalty_tier');
  });

  it('NEVER auto-alters user-created DDL tables (Zero-Breakage Safety Rule)', async () => {
    const exec = new SQLExecutor();
    await exec.init();

    await exec.createUserTable(
      'strict_users',
      'CREATE TABLE strict_users (id INTEGER PRIMARY KEY, username TEXT);',
      [
        { name: 'id', type: 'INTEGER', isPrimaryKey: true, isNotNull: true, isUnique: true, isAutoIncrement: true },
        { name: 'username', type: 'VARCHAR', isPrimaryKey: false, isNotNull: false, isUnique: false, isAutoIncrement: false },
      ],
      'default',
      5
    );

    const res = await exec.execute('SELECT id, nonexistent_col FROM strict_users;', 'SQLite');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message.toLowerCase()).toContain('no such column');
    }
  });
});
