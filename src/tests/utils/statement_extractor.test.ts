import { describe, it, expect } from 'vitest';
import {
  splitSqlStatementsWithOffsets,
  extractStatementUnderCursor,
} from '../../utils/sqlStatementExtractor';

describe('SQL Statement Boundary Extractor', () => {
  const script = `SELECT 1;
SELECT 'hello; world' AS greeting FROM users;
-- comment with ; semicolon
SELECT COUNT(*) FROM orders;`;

  it('ignores semicolons inside single quotes and line comments', () => {
    const stmts = splitSqlStatementsWithOffsets(script);
    expect(stmts).toHaveLength(3);
    expect(stmts[0].sql).toBe('SELECT 1;');
    expect(stmts[1].sql).toContain("hello; world");
    expect(stmts[2].sql).toContain('SELECT COUNT(*) FROM orders;');
  });

  it('extracts only the statement enclosing the cursor offset', () => {
    const idxSecond = script.indexOf('greeting');
    const selected = extractStatementUnderCursor(script, idxSecond);
    expect(selected).toBe("SELECT 'hello; world' AS greeting FROM users;");

    const idxThird = script.indexOf('COUNT(*)');
    const third = extractStatementUnderCursor(script, idxThird);
    expect(third).toContain('SELECT COUNT(*) FROM orders;');
  });
});
