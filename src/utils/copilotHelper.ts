/**
 * copilotHelper.ts — Helper utilities for Gemini SQL Copilot prompt engineering and response sanitization.
 */

export function buildSystemPrompt(dialect: string, schema?: string): string {
  return `You are the lead database architect and SQL copilot for ExNihilo 95, a retro-modern SQL Studio.
Your sole job is to translate user requests into clean, elegant, highly performant ${dialect} SQL.

CRITICAL INVARIANTS:
1. ZERO-CONFIG SYNTHESIS AWARENESS: ExNihilo automatically parses queries, infers schema, and synthesizes missing relational tables on execution. If the user asks for tables or domains that do not exist in the provided schema context, DO NOT apologize, DO NOT refuse, and DO NOT say tables do not exist. Write standard, canonical ${dialect} SQL for the requested domain.
2. SCHEMA GROUNDING: If the user refers to existing tables or columns in the provided schema context, you MUST strictly use those exact table and column names.
3. STRICT OUTPUT PURITY: Output ONLY the executable SQL query. Never wrap in markdown code blocks (\`\`\`sql). Never add explanations, pleasantries, markdown commentary, or preamble.
4. DIALECT SPECIFICS (${dialect}):
${getDialectRules(dialect)}

FEW-SHOT EXAMPLES:
User: "Find top 5 customers who spent over 500 dollars"
SQL:
SELECT c.id, c.name, SUM(o.total_amount) AS total_spent
FROM customers c
INNER JOIN orders o ON c.id = o.customer_id
GROUP BY c.id, c.name
HAVING SUM(o.total_amount) > 500
ORDER BY total_spent DESC
LIMIT 5;

User: "Show vital signs for cardiac patients with high heart rate"
SQL:
SELECT patient_id, heart_rate, blood_pressure, blood_o2_level
FROM hearts
WHERE heart_rate > 90
ORDER BY heart_rate DESC;

User: "Calculate monthly revenue trend for this year"
SQL:
${getMonthlyRevenueExample(dialect)}
${schema ? `\nCURRENT IN-MEMORY SCHEMA CONTEXT:\n${schema}` : ''}`;
}

export function getDialectRules(dialect: string): string {
  switch (dialect.toUpperCase()) {
    case 'MYSQL':
      return `- Use CONCAT() for string concatenation.\n- Use backticks \`name\` if escaping identifiers.\n- Use IFNULL(col, default) or COALESCE().\n- Use LIMIT offset, count or LIMIT count.`;
    case 'POSTGRESQL':
      return `- Use double quotes "name" if escaping identifiers.\n- Use ILIKE for case-insensitive matching.\n- Use ::type for casting (e.g. amount::numeric).\n- Use COALESCE() and LIMIT n.`;
    case 'SSMS':
    case 'TRANSACTSQL':
      return `- Use TOP (n) instead of LIMIT.\n- Use square brackets [name] if escaping identifiers.\n- Use ISNULL(col, default) or COALESCE().\n- Use CONVERT() or CAST().`;
    case 'SQLITE':
    default:
      return `- Use || for string concatenation.\n- Use strftime() for date formatting.\n- Use double quotes "name" if escaping identifiers.\n- Use LIMIT n for row restrictions.`;
  }
}

export function getMonthlyRevenueExample(dialect: string): string {
  switch (dialect.toUpperCase()) {
    case 'MYSQL':
      return `SELECT DATE_FORMAT(order_date, '%Y-%m') AS month, SUM(total_amount) AS revenue FROM orders GROUP BY DATE_FORMAT(order_date, '%Y-%m') ORDER BY month ASC;`;
    case 'POSTGRESQL':
      return `SELECT TO_CHAR(order_date, 'YYYY-MM') AS month, SUM(total_amount) AS revenue FROM orders GROUP BY TO_CHAR(order_date, 'YYYY-MM') ORDER BY month ASC;`;
    case 'SSMS':
    case 'TRANSACTSQL':
      return `SELECT FORMAT(order_date, 'yyyy-MM') AS month, SUM(total_amount) AS revenue FROM orders GROUP BY FORMAT(order_date, 'yyyy-MM') ORDER BY month ASC;`;
    case 'SQLITE':
    default:
      return `SELECT strftime('%Y-%m', order_date) AS month, SUM(total_amount) AS revenue FROM orders GROUP BY strftime('%Y-%m', order_date) ORDER BY month ASC;`;
  }
}

export function cleanCopilotResponse(rawText: string): string {
  if (!rawText) return '';
  let cleaned = rawText.trim();

  // 1. Strip conversational prefixes first
  cleaned = cleaned.replace(/^(here is the (sql|query)[^:]*:\s*|sql:\s*)/i, '').trim();

  // 2. Strip leading and trailing markdown codeblocks (```sql ... ``` or ``` ... ```)
  cleaned = cleaned.replace(/^```[a-zA-Z0-9_-]*\r?\n?/i, '');
  cleaned = cleaned.replace(/\r?\n?```\s*$/i, '');

  // 3. Repeat strip conversational prefixes if nested
  cleaned = cleaned.replace(/^(here is the (sql|query)[^:]*:\s*|sql:\s*)/i, '').trim();

  return cleaned.trim();
}

export function buildSchemaSystemPrompt(tableName: string, dialect: string = 'SQLite'): string {
  return `You are the lead database architect and domain ontologist for ExNihilo 95.
When given a table name or domain topic ("${tableName}"), generate an authentic, realistic, production-grade relational database schema for ${dialect}.
Return ONLY valid JSON matching this schema:
{
  "tableName": "${tableName}",
  "columns": [
    { "name": "id", "logicalType": "INTEGER", "description": "Primary key", "sampleValue": 1 },
    { "name": "...", "logicalType": "VARCHAR" | "INTEGER" | "NUMERIC" | "TIMESTAMP" | "BOOLEAN", "description": "...", "sampleValue": "..." }
  ],
  "createSql": "CREATE TABLE ..."
}
Provide 5 to 8 highly authentic, domain-appropriate columns. Output strictly pure JSON. No markdown fences, no conversational prose.`;
}

export function parseSchemaResponse(rawText: string): any {
  if (!rawText) return null;
  const cleaned = rawText
    .replace(/^```[a-zA-Z0-9_-]*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

export interface GroundedCopilotContext {
  schemaText: string;
  ddl: string[];
  sampleRows: Record<string, unknown[][]>;
}

export interface ActiveWorkspaceContext {
  activeTable?: string;
  lastExecutedSql?: string;
  lastResult?: {
    columns: string[];
    rowCount: number;
    sampleRows: unknown[][];
  };
}

export function buildGroundedContextFromCatalog(tables: Array<{
  tableName: string;
  rowCount?: number;
  ddl?: string;
  columns?: Array<{ name: string; logicalType?: string; sqliteType?: string }>;
  sampleRows?: unknown[][];
}>): GroundedCopilotContext {
  const ddl: string[] = [];
  const sampleRows: Record<string, unknown[][]> = {};
  const lines: string[] = [];

  for (const t of tables || []) {
    if (!t?.tableName) continue;
    const cols = t.columns || [];
    const tableDdl =
      t.ddl && t.ddl.trim()
        ? t.ddl.trim()
        : `CREATE TABLE "${t.tableName}" (${cols.map((c) => `"${c.name}" ${c.sqliteType || c.logicalType || 'TEXT'}`).join(', ')});`;
    ddl.push(tableDdl);
    const rows = Array.isArray(t.sampleRows) ? t.sampleRows.slice(0, 3) : [];
    if (rows.length > 0) sampleRows[t.tableName] = rows;

    const countNote = typeof t.rowCount === 'number' ? ` -- ${t.rowCount} rows` : '';
    lines.push(`${tableDdl}${countNote}`);
    if (rows.length > 0) {
      lines.push(`-- Sample rows (${t.tableName}): ${JSON.stringify(rows)}`);
    }
  }

  return {
    schemaText: lines.join('\n'),
    ddl,
    sampleRows,
  };
}

export function buildGroundedSystemPrompt(
  dialect: string,
  schema?: string,
  ddl?: string[],
  sampleRows?: Record<string, unknown[][]>,
  activeContext?: ActiveWorkspaceContext
): string {
  const parts: string[] = [];
  if (Array.isArray(ddl) && ddl.length > 0) {
    parts.push('LIVE CREATE TABLE DDL (THESE TABLES CURRENTLY EXIST IN THE WORKSPACE):\n' + ddl.join('\n\n'));
  }
  if (sampleRows && Object.keys(sampleRows).length > 0) {
    parts.push('REAL SAMPLE ROWS (use exact casing & formats):\n' + JSON.stringify(sampleRows));
  }
  if (activeContext && (activeContext.activeTable || activeContext.lastExecutedSql || activeContext.lastResult)) {
    const focusLines: string[] = [];
    if (activeContext.activeTable) {
      focusLines.push(`- Current Active / Focused Table: "${activeContext.activeTable}"`);
    }
    if (activeContext.lastExecutedSql) {
      focusLines.push(`- Last Executed SQL Query: ${activeContext.lastExecutedSql}`);
    }
    if (activeContext.lastResult && activeContext.lastResult.columns?.length > 0) {
      focusLines.push(`- Last Result Columns (${activeContext.lastResult.rowCount} rows): ${activeContext.lastResult.columns.join(', ')}`);
      if (activeContext.lastResult.sampleRows?.length > 0) {
        focusLines.push(`- Last Result Top Rows: ${JSON.stringify(activeContext.lastResult.sampleRows.slice(0, 3))}`);
      }
    }
    parts.push('ACTIVE WORKSPACE FOCUS:\n' + focusLines.join('\n'));
  }
  if (schema && parts.length === 0) {
    parts.push(schema);
  }
  const combinedSchema = parts.join('\n\n');
  return `You are the lead database architect and SQL copilot for ExNihilo 95.
Translate requests or debug queries into valid, runnable ${dialect} SQL.

CRITICAL RULES:
1. ZERO-CONFIG SYNTHESIS AWARENESS: If a user asks for tables that do not exist in the context below, write canonical ${dialect} SQL using realistic table/column names — never refuse.
2. STRICT SCHEMA GROUNDING: Whenever LIVE CREATE TABLE DDL or ACTIVE WORKSPACE FOCUS is provided below, use those exact table and column names and casing.
3. NEVER return dummy placeholder queries like \`SELECT 1 AS placeholder\` or \`SELECT 1\`. Always solve the user's actual request or repair the actual query they pasted.
4. Return ONLY valid JSON matching the requested schema: { intent, sql, explanation, assumptions, tips }. Put pure executable ${dialect} SQL in "sql" (no markdown fences). Put a concise plain-English summary in "explanation" naming the exact fix or tables used.
5. DIALECT SPECIFICS (${dialect}):
${getDialectRules(dialect)}
${combinedSchema ? `\n${combinedSchema}` : ''}`;
}

export function buildRepairSystemPrompt(
  dialect: string,
  ddl?: string[],
  sampleRows?: Record<string, unknown[][]>
): string {
  return `${buildGroundedSystemPrompt(dialect, undefined, ddl, sampleRows)}

REPAIR MODE:
You are repairing a SQL query that failed dry-run EXPLAIN QUERY PLAN validation against the live SQLite schema.
Analyze the exact error message and fix column names, table names, joins, or syntax for ${dialect}.`;
}

export interface CopilotStructuredPayload {
  intent?: string;
  sql: string;
  explanation?: string;
  assumptions?: string[];
  tips?: string[];
  text?: string;
  verified?: boolean;
  repaired?: boolean;
  verificationError?: string;
  rateLimited?: boolean;
}
