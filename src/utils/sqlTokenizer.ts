/**
 * sqlTokenizer.ts — Lightweight Pure SQL Token Highlighter
 * Safely splits SQL strings into typed spans (keyword, string, number, operator,
 * comment, plain) for clean syntax coloring inside mobile chat bubbles & DDL sheets.
 */

export type SqlTokenKind = 'keyword' | 'string' | 'number' | 'operator' | 'comment' | 'plain';

export interface SqlToken {
  text: string;
  kind: SqlTokenKind;
}

const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'CROSS',
  'ON', 'AS', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'LIKE', 'ILIKE', 'BETWEEN',
  'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'DISTINCT',
  'UNION', 'ALL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'RECURSIVE',
  'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'IF', 'EXISTS',
  'DROP', 'ALTER', 'ADD', 'COLUMN', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES',
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'ROUND', 'COALESCE', 'CAST',
  'INTEGER', 'VARCHAR', 'TEXT', 'NUMERIC', 'REAL', 'TIMESTAMP', 'DATE', 'BOOLEAN', 'TRUE', 'FALSE',
]);

const TOKEN_RE = /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|<=|>=|<>|!=|=|<|>|\*|[^\s'"]+|\s+)/g;

export function tokenizeSql(sql: string): SqlToken[] {
  if (!sql) return [];
  const tokens: SqlToken[] = [];
  const matches = sql.match(TOKEN_RE);
  if (!matches) return [{ text: sql, kind: 'plain' }];

  for (const part of matches) {
    if (part.startsWith('--') || part.startsWith('/*')) {
      tokens.push({ text: part, kind: 'comment' });
    } else if (part.startsWith("'")) {
      tokens.push({ text: part, kind: 'string' });
    } else if (/^\d+(?:\.\d+)?$/.test(part)) {
      tokens.push({ text: part, kind: 'number' });
    } else if (/^(<=|>=|<>|!=|=|<|>)$/.test(part)) {
      tokens.push({ text: part, kind: 'operator' });
    } else if (SQL_KEYWORDS.has(part.toUpperCase())) {
      tokens.push({ text: part, kind: 'keyword' });
    } else {
      tokens.push({ text: part, kind: 'plain' });
    }
  }
  return tokens;
}
