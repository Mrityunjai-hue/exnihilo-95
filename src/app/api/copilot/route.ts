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
import { analyzeSqlForCdo } from '../../../engine/cdo/cdoRules';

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

const SHARED_DAILY_LIMIT = 5;
const MAX_QUOTA_ENTRIES = 10_000;

function getSharedQuotaStore(): Map<string, { day: string; count: number }> {
  const g = globalThis as unknown as { __exSharedQuotaMap?: Map<string, { day: string; count: number }> };
  if (!g.__exSharedQuotaMap) {
    g.__exSharedQuotaMap = new Map();
  }
  return g.__exSharedQuotaMap;
}

function consumeSharedServerQuota(req: NextRequest): { allowed: boolean; remaining: number } {
  const forwarded = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'local';
  const ip = forwarded.split(',')[0].trim().slice(0, 64) || 'local';
  const day = new Date().toISOString().slice(0, 10);
  const store = getSharedQuotaStore();
  const entry = store.get(ip);

  if (!entry || entry.day !== day) {
    if (!entry && store.size >= MAX_QUOTA_ENTRIES) {
      // Evict stale-day entries first, then oldest entry to keep O(1) bounded memory under millions of users
      for (const [k, v] of store.entries()) {
        if (v.day !== day) store.delete(k);
        if (store.size < MAX_QUOTA_ENTRIES) break;
      }
      while (store.size >= MAX_QUOTA_ENTRIES) {
        const oldest = store.keys().next().value;
        if (!oldest) break;
        store.delete(oldest);
      }
    }
    store.set(ip, { day, count: 1 });
    return { allowed: true, remaining: SHARED_DAILY_LIMIT - 1 };
  }

  if (entry.count >= SHARED_DAILY_LIMIT) {
    return { allowed: false, remaining: 0 };
  }

  entry.count += 1;
  return { allowed: true, remaining: Math.max(0, SHARED_DAILY_LIMIT - entry.count) };
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (rawBody.length > 65536) {
      return NextResponse.json({ ok: false, error: 'Request payload exceeds 64 KB limit' }, { status: 413 });
    }
    let body: any;
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return NextResponse.json({ ok: false, error: 'Malformed JSON body' }, { status: 400 });
    }
    // SECURITY: never log apiKey, userApiKey, or raw body
    const {
      prompt,
      schema,
      ddl,
      sampleRows,
      activeContext,
      history,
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

    // 1. Pure Conversational Greeting Interceptor (short greetings only — never hijack prompts about tables/SQL)
    const isPureGreeting =
      /^(hello|hi|hey|greetings|who are you|what can you do|good morning|good evening|good afternoon)\b/i.test(trimmed) &&
      trimmed.split(/\s+/).length <= 4 &&
      !/(table|sql|column|query|select|schema|database|data|filter|show|list|about)/i.test(trimmed);
    if (isPureGreeting && !isSchemaMode && !isRepairMode) {
      return NextResponse.json({
        ok: true,
        text: `Hello! I'm your ExNihilo SQL Copilot. I can query your live ${dialect} tables, explain columns, or synthesize new tables.\n\nTry asking:\n• "What tables do I have right now?"\n• "Summarize my current table"\n• "table for emergency_dispatches"`,
        sql: activeContext?.activeTable
          ? `SELECT * FROM "${activeContext.activeTable}" LIMIT 10;`
          : `SELECT 'Hello from ExNihilo Copilot!' AS message, '${dialect}' AS dialect;`,
      });
    }

    const trimmedUserKey = typeof userApiKey === 'string' ? userApiKey.trim() : '';
    const hasUserKey = trimmedUserKey.length > 0;
    const apiKey = hasUserKey ? trimmedUserKey : process.env.GEMINI_API_KEY;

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

    // Enforce hard server-side 5/day courtesy limit across ALL modes when using the shared server key
    if (!hasUserKey) {
      const quota = consumeSharedServerQuota(req);
      if (!quota.allowed) {
        return NextResponse.json(
          {
            ok: false,
            rateLimited: true,
            error: 'SHARED_QUOTA_EXCEEDED',
            message: 'You have reached the 5/day shared Gemini API limit on this server. Add your own free Google AI Studio key to continue.',
          },
          { status: 429 }
        );
      }
    }

    // Helper for transient offline/upstream fallback ONLY when not caused by an invalid user key or quota block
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

      const ddlNames = Array.isArray(ddl)
        ? ddl
            .map((d: unknown) => (typeof d === 'string' ? d.match(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+["`\[]?([a-zA-Z0-9_]+)/i)?.[1] : undefined))
            .filter((n): n is string => Boolean(n))
        : [];
      const ddlSchemas = Array.isArray(ddl)
        ? ddl
            .map((d: unknown) => {
              if (typeof d !== 'string') return null;
              const nm = d.match(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+["`\[]?([a-zA-Z0-9_]+)/i)?.[1];
              if (!nm) return null;
              const colBody = d.match(/\(([\s\S]*)\)/)?.[1] ?? '';
              const columns = colBody
                .split(',')
                .map((p) => p.trim().match(/^["`\[]?([a-zA-Z_][a-zA-Z0-9_]*)/)?.[1])
                .filter((c): c is string => typeof c === 'string' && !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)$/i.test(c));
              return { tableName: nm, columns };
            })
            .filter((s): s is { tableName: string; columns: string[] } => Boolean(s))
        : [];

      // Try deterministic CDO SQL repair FIRST if the prompt includes a real broken SQL query
      const embeddedSql =
        (isRepairMode && typeof failedSql === 'string' ? failedSql : null) ||
        targetPrompt.match(/(SELECT\b[\s\S]+)/i)?.[1]?.trim() ||
        null;
      if (embeddedSql) {
        const fixes = analyzeSqlForCdo({
          sql: embeddedSql,
          dialect,
          tableNames: ddlNames,
          tableSchemas: ddlSchemas,
          execError: typeof previousError === 'string' ? previousError : null,
        });
        const rewrite = fixes.find((f) => f.fixAction?.kind === 'rewrite_sql');
        if (rewrite?.fixAction?.kind === 'rewrite_sql') {
          return NextResponse.json({
            ok: true,
            sql: rewrite.fixAction.nextSql,
            rateLimited,
            offlineFallback: true,
            explanation: `Fixed locally (no LLM needed): ${rewrite.title} — ${rewrite.summary}`,
            text: `Fixed locally: ${rewrite.title}`,
          });
        }
      }

      const semantic = parseSemanticQuery(targetPrompt, {
        activeTable: typeof activeContext?.activeTable === 'string' ? activeContext.activeTable : undefined,
        knownTables: ddlNames,
      });
      return NextResponse.json({
        ok: true,
        sql: semantic.sql,
        rateLimited,
        offlineFallback: true,
        text: rateLimited
          ? 'Shared Gemini API limit reached. Add your own free key for uninterrupted AI.'
          : `Generated ${dialect} query using local fallback (${semantic.tableName}):`,
      });
    };

    const systemPrompt = isSchemaMode
      ? buildSchemaSystemPrompt(tableName || targetPrompt.replace(/^create table\s*/i, '').trim(), dialect)
      : isRepairMode
      ? buildRepairSystemPrompt(dialect, ddl, sampleRows)
      : buildGroundedSystemPrompt(dialect, schema, ddl, sampleRows, activeContext);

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

    const historyContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = Array.isArray(history)
      ? history
          .filter((h: any) => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim())
          .slice(-8)
          .map((h: any) => ({
            role: h.role,
            parts: [{ text: h.text.trim().slice(0, 1200) }],
          }))
      : [];

    const contents = [
      ...historyContents,
      {
        role: 'user' as const,
        parts: [{ text: userContent }],
      },
    ];

    let response: Response | null = null;
    let hitRateLimit = false;
    let rejectedUserKey = false;

    for (const model of candidateModels) {
      const generationConfig: Record<string, any> = {
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      };
      if (!isSchemaMode) {
        generationConfig.responseSchema = SQL_COPILOT_SCHEMA;
      }
      if (model.startsWith('gemini-2.5')) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig,
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (res.ok) {
          response = res;
          break;
        }

        if (res.status === 429) {
          hitRateLimit = true;
        }

        // Google AI Studio returns 400 (API_KEY_INVALID), 401, or 403 for invalid keys — NEVER fail open or fall back!
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          const errText = await res.text().catch(() => '');
          const isThinkingConfigErr = res.status === 400 && /thinkingConfig|thinking_budget/i.test(errText);
          if (isThinkingConfigErr && generationConfig.thinkingConfig) {
            delete generationConfig.thinkingConfig;
            const retryRes = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents, generationConfig }),
              signal: AbortSignal.timeout(15000),
            });
            if (retryRes.ok) {
              response = retryRes;
              break;
            }
          }
          if (hasUserKey) {
            rejectedUserKey = true;
          }
          break;
        }
      } catch {
        continue;
      }
    }

    if (rejectedUserKey) {
      return NextResponse.json(
        {
          ok: false,
          invalidUserKey: true,
          error: 'INVALID_USER_API_KEY',
          message: 'Your Gemini API key was rejected by Google AI Studio. Remove it or paste a valid key from aistudio.google.com.',
        },
        { status: 401 }
      );
    }

    if (hitRateLimit && (!response || !response.ok)) {
      return NextResponse.json(
        {
          ok: false,
          rateLimited: true,
          error: 'GEMINI_RATE_LIMITED',
          message: hasUserKey
            ? 'Your Gemini API key hit its Google rate limit. Please wait a moment and try again.'
            : 'Shared Gemini rate limit reached. Add your own free Google AI Studio key to continue.',
        },
        { status: 429 }
      );
    }

    if (!response || !response.ok) {
      return createFallbackResponse(false);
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
      const cleanedSql = cleanCopilotResponse(structured.sql);
      if (/^\s*SELECT\s+1\s+AS\s+placeholder\b/i.test(cleanedSql)) {
        return createFallbackResponse(false);
      }
      return NextResponse.json({
        ok: true,
        sql: cleanedSql,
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
    return NextResponse.json(
      { ok: false, error: 'INTERNAL_ERROR', message: error?.message || 'Failed to generate SQL' },
      { status: 500 }
    );
  }
}
