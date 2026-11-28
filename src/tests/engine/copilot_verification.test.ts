import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../../app/api/copilot/route';
import { POST as VALIDATE_KEY_POST } from '../../app/api/validate-key/route';
import { verifyAndRepairCopilotSql } from '../../utils/copilotClientVerify';
import { SQLExecutor } from '../../engine/executor';
import { parseSemanticQuery } from '../../engine/semantic_query_parser';
import {
  getMaskedApiKey,
  isValidGeminiKeyFormat,
  SHARED_DAILY_LIMIT,
} from '../../utils/apiQuota';

describe('Copilot Security, Dry-Run Verification & BYOK Quota', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('SEC-1: sends API key via x-goog-api-key header and NEVER in URL query string', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};

    const mockFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedHeaders = (init?.headers as Record<string, string>) || {};
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ intent: 'list', sql: 'SELECT * FROM customers LIMIT 5;' }) }],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', mockFetch);

    const req = new NextRequest('http://localhost:3000/api/copilot', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Show 5 customers',
        dialect: 'SQLite',
        userApiKey: 'AIzaSySecretTestKey9999',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(capturedUrl).not.toContain('key=');
    expect(capturedUrl).not.toContain('AIzaSySecretTestKey9999');
    expect(capturedHeaders['x-goog-api-key']).toBe('AIzaSySecretTestKey9999');
  });

  it('transpiles PostgreSQL ILIKE before SQLite EXPLAIN QUERY PLAN dry-run and repairs on failure', async () => {
    const exec = new SQLExecutor();
    await exec.init();
    await exec.execute('SELECT id, email FROM customers LIMIT 5;', 'PostgreSQL');

    // Valid PostgreSQL ILIKE must pass transpiled dry-run
    const pgCheck = await exec.executeDryRunExplain(`SELECT id FROM customers WHERE email ILIKE '%example%';`);
    expect(pgCheck.ok).toBe(true);

    // Invalid column triggers 1x repair loop cleanly
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        sql: 'SELECT id, email FROM customers LIMIT 5;',
      }),
    });

    const repaired = await verifyAndRepairCopilotSql({
      sql: 'SELECT nonexistent_col FROM customers;',
      dialect: 'PostgreSQL',
      ddl: [exec.getTableDdl('customers')],
      dryRunFn: (s) => exec.executeDryRunExplain(s),
      fetchFn: mockFetch as any,
    });

    expect(repaired.repaired).toBe(true);
    expect(repaired.verified).toBe(true);
    expect(repaired.sql).toBe('SELECT id, email FROM customers LIMIT 5;');
  });

  it('masks saved API keys showing only last 4 characters and defines 5/day shared limit', () => {
    expect(SHARED_DAILY_LIMIT).toBe(5);
    const masked = getMaskedApiKey('AIzaSyAbCdEfGhIjKlMnOpQrStUvWx1234');
    expect(masked).toMatch(/^•+1234$/);
    expect(masked).not.toContain('AIzaSy');
    expect(isValidGeminiKeyFormat('arbitrary-junk-key')).toBe(false);
    expect(isValidGeminiKeyFormat('AIzaSyAbCdEfGhIjKlMnOpQrStUvWx1234')).toBe(true);
  });

  it('rejects arbitrary invalid userApiKey with 401 (never falls back to shared key or dummy SQL)', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'AIzaSyServerOwnedKeyShouldNeverBeUsed000';

    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ error: { message: 'API_KEY_INVALID' } }),
    });
    vi.stubGlobal('fetch', mockFetch);

    try {
      const req = new NextRequest('http://localhost:3000/api/copilot', {
        method: 'POST',
        body: JSON.stringify({
          prompt: 'Show pregnancy records',
          dialect: 'SQLite',
          userApiKey: 'random-fake-value',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.ok).toBe(false);
      expect(data.invalidUserKey).toBe(true);
      expect(data.error).toBe('INVALID_USER_API_KEY');
      // Verify server owner key was NEVER used
      const sentHeaders = mockFetch.mock.calls.map((c) => c[1]?.headers?.['x-goog-api-key']);
      expect(sentHeaders).not.toContain('AIzaSyServerOwnedKeyShouldNeverBeUsed000');
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
      else delete process.env.GEMINI_API_KEY;
    }
  });

  it('validates keys via /api/validate-key against Google AI Studio format & status', async () => {
    const badFormatReq = new NextRequest('http://localhost:3000/api/validate-key', {
      method: 'POST',
      body: JSON.stringify({ userApiKey: 'not-a-gemini-key' }),
    });
    const badFormatRes = await VALIDATE_KEY_POST(badFormatReq);
    expect(badFormatRes.status).toBe(400);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    const rejectedReq = new NextRequest('http://localhost:3000/api/validate-key', {
      method: 'POST',
      body: JSON.stringify({ userApiKey: 'AIzaSyFakeKeyThatLooksPlausible123456' }),
    });
    const rejectedRes = await VALIDATE_KEY_POST(rejectedReq);
    expect(rejectedRes.status).toBe(401);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }));
    const okReq = new NextRequest('http://localhost:3000/api/validate-key', {
      method: 'POST',
      body: JSON.stringify({ userApiKey: 'AIzaSyRealLookingValidKey1234567890' }),
    });
    const okRes = await VALIDATE_KEY_POST(okReq);
    expect(okRes.status).toBe(200);
  });

  it('enforces server-side 5/day shared quota when no userApiKey is supplied', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'AIzaSyServerOwnedQuotaTestKey9999999';

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ sql: 'SELECT * FROM pregnancy LIMIT 5;', explanation: 'Pregnancy rows' }) }] } }],
      }),
    }));

    try {
      const testIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
      for (let i = 0; i < SHARED_DAILY_LIMIT; i++) {
        const req = new NextRequest('http://localhost:3000/api/copilot', {
          method: 'POST',
          headers: { 'x-forwarded-for': testIp },
          body: JSON.stringify({ prompt: `Query ${i}`, dialect: 'SQLite' }),
        });
        const r = await POST(req);
        expect(r.status).toBe(200);
      }

      const sixthReq = new NextRequest('http://localhost:3000/api/copilot', {
        method: 'POST',
        headers: { 'x-forwarded-for': testIp },
        body: JSON.stringify({ prompt: '6th free call bypass attempt', dialect: 'SQLite' }),
      });
      const sixthRes = await POST(sixthReq);
      expect(sixthRes.status).toBe(429);
      const body = await sixthRes.json();
      expect(body.error).toBe('SHARED_QUOTA_EXCEEDED');
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
      else delete process.env.GEMINI_API_KEY;
    }
  });

  it('forwards active table focus, DDL, sampleRows, and conversation history to Gemini (and resolves pronouns offline)', async () => {
    let capturedPayload: any = null;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      capturedPayload = JSON.parse(String(init?.body || '{}'));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ sql: 'SELECT * FROM pregnancy WHERE trimester = \'Second Trimester\';', explanation: 'Filtered current pregnancy table.' }) }] } }],
        }),
      };
    }));

    const req = new NextRequest('http://localhost:3000/api/copilot', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'help me filter this current table for second trimester',
        dialect: 'SSMS',
        ddl: ['CREATE TABLE "pregnancy" ("id" INTEGER, "gestational_week" INTEGER, "trimester" TEXT);'],
        sampleRows: { pregnancy: [[1, 18, 'Second Trimester']] },
        activeContext: {
          activeTable: 'pregnancy',
          lastExecutedSql: 'SELECT * FROM pregnancy;',
        },
        history: [
          { role: 'user', text: 'SELECT * FROM pregnancy;' },
          { role: 'model', text: 'Pregnancy table loaded with 20 rows.' },
        ],
        userApiKey: 'AIzaSySecretTestKey99999999999',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.sql).toContain('pregnancy');

    const sysText = capturedPayload?.systemInstruction?.parts?.[0]?.text || '';
    expect(sysText).toContain('ACTIVE WORKSPACE FOCUS');
    expect(sysText).toContain('Current Active / Focused Table: "pregnancy"');
    expect(sysText).toContain('Last Executed SQL Query: SELECT * FROM pregnancy;');
    expect(capturedPayload?.contents?.length).toBe(3);

    // Offline pronoun fallback respects activeTable
    const offline = parseSemanticQuery('show me rows from this current table', {
      activeTable: 'pregnancy',
      knownTables: ['pregnancy'],
    });
    expect(offline.tableName).toBe('pregnancy');
    expect(offline.sql).toContain('"pregnancy"');
  });
});
