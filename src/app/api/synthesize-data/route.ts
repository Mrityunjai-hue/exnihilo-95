import { NextRequest, NextResponse } from 'next/server';
import { generateSyntheticDataset } from '../../../engine/generator';
import { TableSchema, SQLITE_DDL, LogicalType } from '../../../engine/inference';
import { parseSchemaResponse } from '../../../utils/copilotHelper';

/**
 * POST /api/synthesize-data — Opt-In Gemini AI Custom Domain Row Synthesizer
 * Security invariants:
 * - SEC-1: x-goog-api-key header only (never URL query params)
 * - SEC-2: Never logs userApiKey or body
 * Falls back cleanly to deterministic generator if no key or network unavailable.
 */
export async function POST(req: NextRequest) {
  try {
    const rawTextBody = await req.text();
    if (rawTextBody.length > 65536) {
      return NextResponse.json({ ok: false, error: 'Payload exceeds 64 KB limit' }, { status: 413 });
    }
    let body: any;
    try {
      body = rawTextBody ? JSON.parse(rawTextBody) : {};
    } catch {
      return NextResponse.json({ ok: false, error: 'Malformed JSON body' }, { status: 400 });
    }
    // SECURITY: never log userApiKey
    const {
      tableName,
      columns = [],
      rowCount = 15,
      dialect = 'SQLite',
      userApiKey,
    } = body || {};

    if (!tableName || typeof tableName !== 'string') {
      return NextResponse.json({ ok: false, error: 'tableName is required' }, { status: 400 });
    }

    const safeTableName = tableName.trim().slice(0, 64).replace(/[^a-zA-Z0-9_]/g, '_') || 'entity';
    const safeCount = Math.min(Math.max(1, Number(rowCount) || 15), 25);
    const colList: Array<{ name: string; logicalType?: LogicalType }> = Array.isArray(columns)
      ? columns
          .filter((c: any) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim().length > 0)
          .slice(0, 32)
          .map((c: any) => ({ name: c.name.trim().slice(0, 64), logicalType: c.logicalType }))
      : [];

    const fallbackLocal = () => {
      const schema: TableSchema = {
        tableName: safeTableName.toLowerCase(),
        isDefault: false,
        columns: colList.map((c) => {
          const lt: LogicalType = c.logicalType || 'VARCHAR';
          return {
            name: c.name,
            logicalType: lt,
            sqliteType: SQLITE_DDL[lt] || 'TEXT',
            source: 'ai_synthesized',
          };
        }),
      };
      const ds = generateSyntheticDataset(
        new Map([[schema.tableName, schema]]),
        { generationOrder: [schema.tableName], relationships: [], selfJoins: [], tableSpecs: {} } as any,
        { rowsPerTable: safeCount }
      );
      return NextResponse.json({
        ok: true,
        source: 'deterministic_fallback',
        rows: ds.get(schema.tableName)?.rows || [],
      });
    };

    const trimmedUserKey = typeof userApiKey === 'string' ? userApiKey.trim() : '';
    if (!trimmedUserKey) {
      return fallbackLocal();
    }

    const promptText = `Generate ${safeCount} realistic JSON rows for table "${tableName}" (${dialect}) with columns: ${JSON.stringify(colList)}. Return JSON object { "rows": [ { ... } ] } only.`;

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedUserKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: {
          maxOutputTokens: 2048,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return NextResponse.json(
        { ok: false, error: 'INVALID_USER_API_KEY', message: 'Invalid Gemini API key rejected by Google AI Studio.' },
        { status: 401 }
      );
    }

    if (!res.ok) {
      return fallbackLocal();
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = parseSchemaResponse(rawText);

    if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
      return NextResponse.json({
        ok: true,
        source: 'ai-synthesized',
        rows: parsed.rows.slice(0, safeCount),
      });
    }

    return fallbackLocal();
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to synthesize custom data' }, { status: 500 });
  }
}
