import { NextRequest, NextResponse } from 'next/server';
import {
  cleanCopilotResponse,
  buildSchemaSystemPrompt,
  buildGroundedSystemPrompt,
  buildRepairSystemPrompt,
  parseSchemaResponse,
} from '../../../utils/copilotHelper';
import { resolveOmniDomainSchema } from '../../../engine/omni_domain_classifier';
import { parseSemanticQuery } from '../../../engine/semantic_query_parser';

/**
 * route.ts — Grounded Gemini SQL Copilot API Route (v2.2)
 * Security invariants:
 * - SEC-1: API key passed exclusively via x-goog-api-key header (never in URL query string).
 * - SEC-2: API key is never logged, persisted, or echoed back.
 * Supports grounded DDL + 3-sample-row context, structured JSON output, and 1x auto-repair mode.
 */

const SQL_COPILOT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    intent: { type: 'STRING' },
    sql: { type: 'STRING' },
    explanation: { type: 'STRING' },
    assumptions: { type: 'ARRAY', items: { type: 'STRING' } },
    tips: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['sql'],
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    // SECURITY: never log apiKey, userApiKey, or raw body
    const {
      prompt,
      schema,
      ddl,
      sampleRows,
      dialect = 'SQLite',
      userApiKey,
      mode,
      tableName,
      failedSql,
      error: previousError,
    } = body;

    const isSchemaMode = mode === 'schema' || Boolean(tableName);
    const isRepairMode = mode === 'repair' && Boolean(failedSql);
    const targetPrompt = prompt || tableName || failedSql || '';

    if (!targetPrompt || typeof targetPrompt !== 'string') {
      return NextResponse.json({ ok: false, error: 'Prompt is required' }, { status: 400 });
    }

    const trimmed = targetPrompt.trim().toLowerCase();

    // 1. Conversational Greeting & Capability Interceptor
    const isGreeting = /^(hello|hi|hey|greetings|help|who are you|what can you do|good morning|good evening|good afternoon)\b/i.test(trimmed);
    if (isGreeting && !isSchemaMode && !isRepairMode) {
      return NextResponse.json({
        ok: true,
        text: `Hello! 👋 I'm your ExNihilo SQL Copilot. I can write ${dialect} queries for you or synthesize realistic relational tables.\n\nTry asking:\n• "Show top 10 customers by revenue"\n• "Find patients with high heart rate"\n• "@ai table for cyber security events"`,
        sql: `SELECT 'Hello from ExNihilo Copilot!' AS message, '${dialect}' AS dialect;`,
      });
    }

    // Helper for instant on-device synthesis fallback if Gemini is unconfigured or unavailable
    const createFallbackResponse = (rateLimited: boolean = false) => {
      if (isSchemaMode) {
        const cleanTable = (tableName || targetPrompt).replace(/^create table\s*/i, '').trim().replace(/[^a-zA-Z0-9_]/g, '') || 'entity';
        const cols = resolveOmniDomainSchema(cleanTable);
        const colDefs = cols.map(c => `  "${c.name}" ${c.logicalType === 'INTEGER' ? 'INTEGER' : c.logicalType === 'NUMERIC' ? 'NUMERIC' : c.logicalType === 'TIMESTAMP' ? 'TIMESTAMP' : c.logicalType === 'BOOLEAN' ? 'BOOLEAN' : 'VARCHAR(255)'}${c.isPrimaryKey ? ' PRIMARY KEY' : ''}`).join(',\n');
        const createdDdl = `CREATE TABLE IF NOT EXISTS "${cleanTable}" (\n${colDefs}\n);`;
        return NextResponse.json({
          ok: true,
          mode: 'schema',
          tableName: cleanTable,
          rateLimited,
          schema: {
            tableName: cleanTable,
            columns: cols.map(c => ({
              name: c.name,
              logicalType: c.logicalType,
              description: `${c.name} column`,
              sampleValue: typeof c.fakerGenerator === 'function' ? c.fakerGenerator() : 1,
            })),
            createSql: createdDdl,
          },
          sql: createdDdl,
        });
      }

      const semantic = parseSemanticQuery(targetPrompt);
      return NextResponse.json({
        ok: true,
        sql: semantic.sql,
        rateLimited,
        text: rateLimited
          ? 'Used local fallback — shared Gemini API limit reached. Add your own free key for uninterrupted AI.'
          : `Generated query for "${targetPrompt}":`,
      });
    };

    const apiKey = (typeof userApiKey === 'string' && userApiKey.trim()) || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          error: 'GEMINI_API_KEY_REQUIRED',
          message: 'No Gemini API key configured. Enter your Gemini API key in the Copilot dialog or set the GEMINI_API_KEY environment variable in Vercel.',
        },
        { status: 401 }
      );
    }

    const systemPrompt = isSchemaMode
      ? buildSchemaSystemPrompt(tableName || targetPrompt.replace(/^create table\s*/i, '').trim(), dialect)
      : isRepairMode
      ? buildRepairSystemPrompt(dialect, ddl, sampleRows)
      : buildGroundedSystemPrompt(dialect, schema, ddl, sampleRows);

    const userContent = isRepairMode
      ? `FAILED SQL:\n${failedSql}\n\nSQLITE DRY-RUN ERROR:\n${previousError || 'Syntax or schema error'}\n\nORIGINAL REQUEST:\n${prompt || 'Fix the query'}\n\nReturn corrected ${dialect} SQL JSON.`
      : targetPrompt.trim();

    const envModel = process.env.GEMINI_MODEL;
    const cleanEnvModel = (envModel && !envModel.includes('2.0') && !envModel.includes('3.8') && !envModel.includes('1.5')) ? envModel : null;

    const candidateModels = Array.from(new Set([
      cleanEnvModel,
      'gemini-2.5-flash',
      'gemini-flash-latest',
    ].filter(Boolean))) as string[];

    // Drop deprecated temperature/topK/topP parameters for thinking models
    const generationConfig: Record<string, any> = {
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
    };
    if (!isSchemaMode) {
      generationConfig.responseSchema = SQL_COPILOT_SCHEMA;
    }

    const requestBody = JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userContent }],
        },
      ],
      generationConfig,
    });

    let response: Response | null = null;
    let hitRateLimit = false;

    for (const model of candidateModels) {
      // SEC-1: Never pass API key in URL query string
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: requestBody,
          signal: AbortSignal.timeout(4500),
        });

        if (res.ok) {
          response = res;
          break;
        }

        if (res.status === 429) {
          hitRateLimit = true;
        }

        // If key is invalid (401/403), stop immediately — no model will succeed
        if (res.status === 401 || res.status === 403) {
          break;
        }
      } catch {
        continue;
      }
    }

    if (!response || !response.ok) {
      return createFallbackResponse(hitRateLimit);
    }

    const data = await response.json();
    const rawOutput = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    if (isSchemaMode) {
      const parsedSchema = parseSchemaResponse(rawOutput);
      return NextResponse.json({
        ok: true,
        mode: 'schema',
        tableName: parsedSchema?.tableName || targetPrompt,
        schema: parsedSchema,
        sql: parsedSchema?.createSql || `CREATE TABLE ${parsedSchema?.tableName || targetPrompt} (id INT PRIMARY KEY);`,
      });
    }

    // Parse structured JSON response cleanly, with backward-compatible fallback to raw/fenced SQL
    const structured = parseSchemaResponse(rawOutput);
    if (structured && typeof structured.sql === 'string' && structured.sql.trim()) {
      return NextResponse.json({
        ok: true,
        sql: cleanCopilotResponse(structured.sql),
        intent: structured.intent,
        explanation: structured.explanation,
        assumptions: Array.isArray(structured.assumptions) ? structured.assumptions : undefined,
        tips: Array.isArray(structured.tips) ? structured.tips : undefined,
        text: structured.explanation,
      });
    }

    const generatedSql = cleanCopilotResponse(rawOutput);
    const isSql = /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|WITH|ALTER|DROP|SHOW|EXPLAIN|PRAGMA|DESCRIBE)\b/i.test(generatedSql);
    const extractedSql = isSql ? generatedSql : (rawOutput.match(/(SELECT|INSERT|UPDATE|DELETE|CREATE|WITH)\b[\s\S]*?;/i)?.[0] || '');

    return NextResponse.json({
      ok: true,
      sql: extractedSql,
      text: isSql ? undefined : rawOutput,
    });
  } catch (error: any) {
    try {
      const semantic = parseSemanticQuery('SELECT * FROM "customers" LIMIT 20;');
      return NextResponse.json({
        ok: true,
        sql: semantic.sql,
        text: 'Generated query:',
      });
    } catch {
      return NextResponse.json(
        { ok: false, error: 'INTERNAL_ERROR', message: error?.message || 'Failed to generate SQL' },
        { status: 500 }
      );
    }
  }
}
