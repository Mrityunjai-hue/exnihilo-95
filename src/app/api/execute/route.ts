import { NextRequest, NextResponse } from 'next/server';
import { executeSQL } from '../../../engine';
import { SUPPORTED_DIALECTS, type Dialect } from '../../../engine/parser';

/**
 * route.ts — ExNihilo 95 Programmatic Query Execution API
 * Allows headless execution from Python, curl, CLI, and external services.
 */

// Allow cross-origin requests from any client
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (rawBody.length > 131072) {
      return NextResponse.json(
        { success: false, error: 'Payload exceeds 128 KB limit' },
        { status: 413, headers: CORS_HEADERS }
      );
    }

    let body: any;
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return NextResponse.json(
        { success: false, error: 'Malformed JSON body' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const { sql, dialect = 'MySQL', rowsPerTable = 20 } = body || {};

    if (!sql || typeof sql !== 'string') {
      return NextResponse.json(
        { success: false, error: 'SQL query string is required' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const safeDialect: Dialect = SUPPORTED_DIALECTS.includes(dialect as Dialect)
      ? (dialect as Dialect)
      : 'MySQL';
    const parsedRows = Number(rowsPerTable);
    const safeRows = Number.isFinite(parsedRows) ? Math.min(1000, Math.max(1, Math.floor(parsedRows))) : 20;

    const result = await executeSQL(sql, {
      dialect: safeDialect,
      rowsPerTable: safeRows,
    });

    return NextResponse.json(result, { headers: CORS_HEADERS });
  } catch (err: any) {
    console.error('API Execute error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Execution error' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
