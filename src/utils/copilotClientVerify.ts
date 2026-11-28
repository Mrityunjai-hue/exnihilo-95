'use client';

/**
 * copilotClientVerify.ts — Client-Only Dry-Run Verification & Auto-Repair Loop
 * Isolated from copilotHelper.ts so Next.js Server/API routes never statically
 * trace Web Worker / React storage hooks into the server bundle.
 */

import { cleanCopilotResponse } from './copilotHelper';
import { sqlWorkerClient } from '../engine/worker/SQLWorkerClient';

export async function verifyAndRepairCopilotSql(params: {
  sql: string;
  dialect: string;
  ddl?: string[];
  sampleRows?: Record<string, unknown[][]>;
  userApiKey?: string;
  dryRunFn?: (sql: string) => Promise<{ ok: boolean; error?: string }>;
  fetchFn?: typeof fetch;
}): Promise<{ sql: string; verified: boolean; repaired: boolean; error?: string }> {
  const cleanSql = cleanCopilotResponse(params.sql);
  if (!cleanSql) {
    return { sql: '', verified: false, repaired: false, error: 'Empty SQL' };
  }

  const dryRun = params.dryRunFn || ((s: string) => sqlWorkerClient.dryRunExplain(s, 1500));

  const firstCheck = await dryRun(cleanSql);
  if (firstCheck.ok) {
    return { sql: cleanSql, verified: true, repaired: false };
  }

  try {
    const doFetch = params.fetchFn || fetch;
    const res = await doFetch('/api/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'repair',
        prompt: `Fix this ${params.dialect} SQL query`,
        failedSql: cleanSql,
        error: firstCheck.error || 'Validation failed',
        dialect: params.dialect,
        ddl: params.ddl,
        sampleRows: params.sampleRows,
        userApiKey: params.userApiKey || undefined,
      }),
      signal: AbortSignal.timeout(5500),
    });

    if (res.ok) {
      const repairData = await res.json();
      const repairedSql = cleanCopilotResponse(repairData?.sql || '');
      if (repairedSql && repairedSql !== cleanSql) {
        const secondCheck = await dryRun(repairedSql);
        if (secondCheck.ok) {
          return { sql: repairedSql, verified: true, repaired: true };
        }
        return { sql: repairedSql, verified: false, repaired: true, error: secondCheck.error };
      }
    }
  } catch {
    // gracefully return unverified original SQL without throwing
  }

  return { sql: cleanSql, verified: false, repaired: false, error: firstCheck.error };
}
