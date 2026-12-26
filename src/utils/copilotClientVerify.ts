'use client';

/**
 * copilotClientVerify.ts — Client-Only Dry-Run Verification & Auto-Repair Loop
 * Isolated from copilotHelper.ts so Next.js Server/API routes never statically
 * trace Web Worker / React storage hooks into the server bundle.
 */

import { cleanCopilotResponse } from './copilotHelper';
import { callCopilotWithTransport } from './copilotClientTransport';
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
  if (/^\s*SELECT\s+1\s+AS\s+placeholder\b/i.test(cleanSql)) {
    return { sql: '', verified: false, repaired: false, error: 'Rejected placeholder query' };
  }

  const dryRun = params.dryRunFn || ((s: string) => sqlWorkerClient.dryRunExplain(s, 1500));

  const firstCheck = await dryRun(cleanSql);
  if (firstCheck.ok) {
    return { sql: cleanSql, verified: true, repaired: false };
  }

  try {
    const { status, data: repairData } = await callCopilotWithTransport(
      {
        mode: 'repair',
        prompt: `Fix this ${params.dialect} SQL query`,
        failedSql: cleanSql,
        error: firstCheck.error || 'Validation failed',
        dialect: params.dialect,
        ddl: params.ddl,
        sampleRows: params.sampleRows,
        userApiKey: params.userApiKey || undefined,
      },
      { fetchFn: params.fetchFn, signal: AbortSignal.timeout(5500) }
    );

    if (status >= 200 && status < 300) {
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
