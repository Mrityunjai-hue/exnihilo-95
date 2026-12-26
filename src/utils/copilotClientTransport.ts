/**
 * copilotClientTransport.ts — Unified Copilot & Key Verification Transport
 *
 * - On Web / Vercel: delegates 100% unchanged to '/api/validate-key' and '/api/copilot'.
 * - Inside Tauri Desktop (.exe static offline app): talks directly to Google AI Studio using
 *   the user's own free BYOK key (no backend server needed), or falls back cleanly to ExNihilo's
 *   local deterministic SQL/schema synthesizer when offline or without a key.
 */

import { isRealTauriWindow } from './desktopRuntime';
import {
  cleanCopilotResponse,
  buildGroundedSystemPrompt,
  buildRepairSystemPrompt,
  buildSchemaSystemPrompt,
  parseSchemaResponse,
  type ActiveWorkspaceContext,
} from './copilotHelper';
import { resolveOmniDomainSchema } from '../engine/omni_domain_classifier';
import { parseSemanticQuery } from '../engine/semantic_query_parser';
import { analyzeSqlForCdo } from '../engine/cdo/cdoRules';

export interface CopilotTransportRequest {
  prompt?: string;
  dialect?: string;
  schema?: string;
  ddl?: string[];
  sampleRows?: Record<string, unknown[][]>;
  activeContext?: ActiveWorkspaceContext;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  userApiKey?: string;
  mode?: 'schema' | 'repair' | string;
  tableName?: string;
  failedSql?: string;
  error?: string;
}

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

export async function validateGeminiKeyWithTransport(
  trimmedKey: string,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; valid?: boolean; message?: string }> {
  if (!isRealTauriWindow()) {
    const res = await fetchFn('/api/validate-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userApiKey: trimmedKey }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok && Boolean(data?.valid),
      valid: Boolean(data?.valid),
      message: data?.message,
    };
  }

  // Desktop App direct BYOK verification against Google AI Studio (zero intermediate server)
  const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
    method: 'GET',
    headers: { 'x-goog-api-key': trimmedKey },
    signal: AbortSignal.timeout(8000),
  });
  if (res.ok) {
    return { ok: true, valid: true };
  }
  return {
    ok: false,
    valid: false,
    message: 'Google AI Studio rejected this API key. Check permissions or generate a new key.',
  };
}

function buildOfflineDesktopFallback(req: CopilotTransportRequest): {
  status: number;
  data: Record<string, unknown>;
} {
  const dialect = req.dialect || 'SQLite';
  const targetPrompt = req.prompt || req.tableName || req.failedSql || '';
  const isSchemaMode = req.mode === 'schema' || Boolean(req.tableName);

  if (isSchemaMode) {
    const cleanTable =
      (req.tableName || targetPrompt)
        .replace(/^create table\s*/i, '')
        .trim()
        .replace(/[^a-zA-Z0-9_]/g, '') || 'entity';
    const omni = resolveOmniDomainSchema(cleanTable);
    const cols =
      Array.isArray(omni) && omni.length > 0
        ? omni.map((c) => `  "${c.name}" ${c.logicalType === 'INTEGER' ? 'INT' : c.logicalType === 'NUMERIC' ? 'DECIMAL(12,2)' : c.logicalType === 'BOOLEAN' ? 'BOOLEAN' : 'VARCHAR(120)'}`)
        : ['  "id" INT PRIMARY KEY', '  "name" VARCHAR(120)', '  "created_at" TIMESTAMP'];
    const sql = `CREATE TABLE "${cleanTable}" (\n${cols.join(',\n')}\n);\n\nSELECT * FROM "${cleanTable}" LIMIT 15;`;
    return {
      status: 200,
      data: {
        ok: true,
        sql,
        explanation: `Synthesized deterministic ${dialect} schema for "${cleanTable}". Add a free Gemini key for custom LLM reasoning.`,
        offlineFallback: true,
      },
    };
  }

  const embeddedSql =
    (req.mode === 'repair' && req.failedSql ? req.failedSql : null) ||
    targetPrompt.match(/(SELECT\b[\s\S]+)/i)?.[1]?.trim() ||
    null;
  const ddlNames = Array.isArray(req.ddl)
    ? req.ddl
        .map((d) => d.match(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+["`\[]?([a-zA-Z0-9_]+)/i)?.[1])
        .filter((n): n is string => Boolean(n))
    : [];
  if (embeddedSql) {
    const fixes = analyzeSqlForCdo({
      sql: embeddedSql,
      dialect,
      tableNames: ddlNames,
      execError: req.error || null,
    });
    const rewrite = fixes.find((f) => f.fixAction?.kind === 'rewrite_sql');
    if (rewrite?.fixAction?.kind === 'rewrite_sql') {
      return {
        status: 200,
        data: {
          ok: true,
          sql: rewrite.fixAction.nextSql,
          explanation: `Fixed locally: ${rewrite.title} — ${rewrite.summary}`,
          offlineFallback: true,
        },
      };
    }
  }

  const parsed = parseSemanticQuery(targetPrompt, {
    activeTable: req.activeContext?.activeTable,
    knownTables: ddlNames,
  });
  const table = req.activeContext?.activeTable || parsed?.tableName || 'orders';
  const sql = parsed?.sql || `SELECT * FROM "${table}" LIMIT 20;`;
  return {
    status: 200,
    data: {
      ok: true,
      sql,
      explanation: `Generated locally via offline heuristic engine (${dialect}). Enter your free Gemini key for natural-language AI answers.`,
      offlineFallback: true,
    },
  };
}

export async function callCopilotWithTransport(
  payload: CopilotTransportRequest,
  opts?: { signal?: AbortSignal; fetchFn?: typeof fetch }
): Promise<{ status: number; data: any }> {
  const doFetch = opts?.fetchFn || fetch;

  if (!isRealTauriWindow()) {
    const res = await doFetch('/api/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: opts?.signal,
    });
    const data = await res.json().catch(() => ({}));
    const status = typeof res.status === 'number' ? res.status : res.ok ? 200 : 500;
    return { status, data };
  }

  // Inside Desktop App (.exe): purely local/direct zero-server execution
  const dialect = payload.dialect || 'SQLite';
  const userApiKey = typeof payload.userApiKey === 'string' ? payload.userApiKey.trim() : '';
  const targetPrompt = (payload.prompt || payload.tableName || payload.failedSql || '').trim();

  if (!targetPrompt) {
    return { status: 400, data: { ok: false, error: 'Prompt is required' } };
  }

  if (!userApiKey) {
    return buildOfflineDesktopFallback(payload);
  }

  const isSchemaMode = payload.mode === 'schema' || Boolean(payload.tableName);
  const isRepairMode = payload.mode === 'repair' && Boolean(payload.failedSql);

  const systemPrompt = isRepairMode
    ? buildRepairSystemPrompt(dialect, payload.ddl, payload.sampleRows)
    : isSchemaMode
    ? buildSchemaSystemPrompt(payload.tableName || targetPrompt, dialect)
    : buildGroundedSystemPrompt(
        dialect,
        payload.schema,
        payload.ddl,
        payload.sampleRows,
        payload.activeContext
      );

  const userTurnText = isRepairMode
    ? `Failed SQL:\n${payload.failedSql}\n\nSQLite Error:\n${payload.error || 'Syntax error'}\n\nReturn corrected JSON { sql, explanation }.`
    : targetPrompt;

  const geminiContents = [
    ...(payload.history || []).slice(-6).map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: [{ text: userTurnText }] },
  ];

  try {
    const res = await doFetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': userApiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: geminiContents,
          generationConfig: {
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
            ...(isSchemaMode ? {} : { responseSchema: SQL_COPILOT_SCHEMA }),
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
        signal: opts?.signal || AbortSignal.timeout(15000),
      }
    );

    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return {
        status: 401,
        data: {
          ok: false,
          invalidUserKey: true,
          error: 'INVALID_USER_API_KEY',
          message: 'Your Gemini API key was rejected by Google AI Studio.',
        },
      };
    }

    if (!res.ok) {
      return buildOfflineDesktopFallback(payload);
    }

    const raw = await res.json();
    const rawText = raw?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsedJson = parseSchemaResponse(rawText);

    if (parsedJson?.sql) {
      const cleaned = cleanCopilotResponse(parsedJson.sql);
      if (/^\s*SELECT\s+1\s+AS\s+placeholder\b/i.test(cleaned)) {
        return buildOfflineDesktopFallback(payload);
      }
      return {
        status: 200,
        data: {
          ok: true,
          sql: cleaned,
          explanation: parsedJson.explanation || '',
          intent: parsedJson.intent || '',
        },
      };
    }

    const cleanedSql = cleanCopilotResponse(rawText);
    if (cleanedSql) {
      return { status: 200, data: { ok: true, sql: cleanedSql } };
    }

    return buildOfflineDesktopFallback(payload);
  } catch {
    return buildOfflineDesktopFallback(payload);
  }
}
