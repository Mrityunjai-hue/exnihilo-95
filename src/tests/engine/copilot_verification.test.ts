import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../../app/api/copilot/route';
import { verifyAndRepairCopilotSql } from '../../utils/copilotClientVerify';
import { SQLExecutor } from '../../engine/executor';
import {
  getMaskedApiKey,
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
  });
});
