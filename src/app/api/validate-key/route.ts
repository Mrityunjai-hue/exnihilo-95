import { NextRequest, NextResponse } from 'next/server';
import { isValidGeminiKeyFormat } from '../../../utils/apiQuota';

/**
 * POST /api/validate-key — Live BYOK Verification Against Google AI Studio
 * Security invariants:
 * - SEC-1: Key sent only via x-goog-api-key header (never query params).
 * - SEC-2: Key is never logged, stored server-side, or returned in response.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawKey = typeof body?.userApiKey === 'string' ? body.userApiKey.trim() : '';

    if (!isValidGeminiKeyFormat(rawKey)) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          message: 'Invalid Gemini API key format. Keys from Google AI Studio start with "AIza".',
        },
        { status: 400 }
      );
    }

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
      method: 'GET',
      headers: {
        'x-goog-api-key': rawKey,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      return NextResponse.json({ ok: true, valid: true });
    }

    return NextResponse.json(
      {
        ok: false,
        valid: false,
        message: 'Google AI Studio rejected this API key. Check permissions or generate a new key.',
      },
      { status: 401 }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        message: 'Unable to verify API key right now. Please check your connection.',
      },
      { status: 502 }
    );
  }
}
