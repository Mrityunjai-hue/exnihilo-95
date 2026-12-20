import { describe, expect, it } from 'vitest';
import { analyzeSqlDiagnostics } from '../../utils/sqlDiagnostics';

describe('sqlDiagnostics', () => {
  it('returns no errors for valid SQL with LIMIT', () => {
    expect(analyzeSqlDiagnostics('SELECT id, name FROM users LIMIT 10;', 'PostgreSQL')).toEqual([]);
  });

  it('emits a non-blocking warning for SELECT * without LIMIT', () => {
    const diags = analyzeSqlDiagnostics('SELECT * FROM orders;', 'PostgreSQL');
    expect(diags.some((d) => d.severity === 'warning')).toBe(true);
    expect(diags.some((d) => d.severity === 'error')).toBe(false);
  });

  it('reports syntax errors cleanly without throwing', () => {
    const diags = analyzeSqlDiagnostics('SELECT FROM WHERE ===', 'PostgreSQL');
    expect(diags.some((d) => d.severity === 'error')).toBe(true);
  });
});
