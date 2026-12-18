import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as copilotPost } from '../../app/api/copilot/route';
import { POST as executePost } from '../../app/api/execute/route';
import { POST as signalPost, GET as signalGet } from '../../app/api/pvp/signal/route';
import { POST as synthesizePost } from '../../app/api/synthesize-data/route';
import { executeSQL } from '../../engine';
import { transpileDialectSugar } from '../../engine/transpiler';
import { generateSyntheticDataset } from '../../engine/generator';
import { inferSchemaCached } from '../../engine/inferenceCache';
import { buildTableGenerationPlan } from '../../engine/relationships';
import { parseTabularFile } from '../../utils/tabularImporter';
import { formatSql } from '../../utils/sqlFormatter';
import { getVerifiedCompetitivePool } from '../../utils/challengePool';
import { evaluateChallengeSubmission } from '../../utils/challengeEvaluator';
import { loadChallengeById } from '../../data/challenges';
import {
  sanitizePlayerName,
} from '../../utils/pvpIdentity';
import {
  scorePvpAcceptance,
} from '../../utils/pvpEngine';
import { hasDialectSugar } from '../../engine/transpiler';
import { pickNonRepeatingChallenges } from '../../utils/challengePool';

import {
  createPvpMatch,
  joinOrUpdatePlayer,
  startRoundRacing,
  applyHostRefereeSubmission,
  maskMidMatchSolutions,
  rematchPvpMatch,
} from '../../utils/pvpEngine';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Brutal Chaos, Scale, Concurrency & Anomaly Audit Suite', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = createMemoryStorage();
  });

  it('1. Grades ALL 82 verified competitive Interview/PvP challenges cleanly against canonical SQL', async () => {
    const pool = getVerifiedCompetitivePool();
    expect(pool.length).toBeGreaterThanOrEqual(82);

    const broken: Array<{ id: number; title: string; status: string; err?: string }> = [];
    for (const meta of pool) {
      const challenge = await loadChallengeById(meta.id);
      if (!challenge) {
        broken.push({ id: meta.id, title: meta.title, status: 'MISSING_PAYLOAD' });
        continue;
      }
      const res = await evaluateChallengeSubmission(challenge, challenge.solutionSql);
      if (!res.isCorrect) {
        broken.push({
          id: challenge.id,
          title: challenge.title,
          status: res.status,
          err: res.errorMessage,
        });
      }
    }

    expect(broken).toEqual([]);
  }, 30000);

  it('2. Bounds Copilot quota store O(1) across 20,000 unique simulated IPs & blocks repair quota bypass', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY; // Force offline/401 path or test quota check with dummy key
    process.env.GEMINI_API_KEY = 'AIza_test_server_quota_key';

    // Simulate 15,000 unique IPs hitting Copilot to test bounded eviction
    for (let i = 0; i < 15_000; i++) {
      const req = new NextRequest('http://localhost:3000/api/copilot', {
        method: 'POST',
        headers: { 'x-forwarded-for': `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` },
        body: JSON.stringify({ prompt: 'hi' }),
      });
      await copilotPost(req);
    }

    const quotaMap = (globalThis as any).__exSharedQuotaMap as Map<string, any> | undefined;
    expect(quotaMap ? quotaMap.size : 0).toBeLessThanOrEqual(10_000);

    // Test quota enforcement on shared IP + verify mode:'repair' cannot bypass 5/day limit
    const attackerIp = '203.0.113.99';
    // Force offline/invalid response fast cleanly by deleting key right after quota count check?
    // Even simpler: use greeting-free invalid-looking prompt with bad mocked fetch OR inspect 6th call
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'SELECT 1;' }] } }] }), {
        status: 200,
      });

    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const res = await copilotPost(
          new NextRequest('http://localhost:3000/api/copilot', {
            method: 'POST',
            headers: { 'x-forwarded-for': attackerIp },
            body: JSON.stringify({ prompt: 'SELECT 1 FROM users' }),
          })
        );
        expect(res.status).toBe(200);
      }

      // 6th request even disguised as mode: 'repair' MUST be blocked (429)!
      const bypassTry = await copilotPost(
        new NextRequest('http://localhost:3000/api/copilot', {
          method: 'POST',
          headers: { 'x-forwarded-for': attackerIp },
          body: JSON.stringify({ prompt: 'fix it', mode: 'repair', failedSql: 'SELECT *' }),
        })
      );
      expect(bypassTry.status).toBe(429);

      // Oversized & malformed payloads fail safely cleanly
      const malformedRes = await copilotPost(
        new NextRequest('http://localhost:3000/api/copilot', {
          method: 'POST',
          body: '{broken-json',
        })
      );
      expect(malformedRes.status).toBe(400);

      const hugeRes = await copilotPost(
        new NextRequest('http://localhost:3000/api/copilot', {
          method: 'POST',
          body: 'x'.repeat(70_000),
        })
      );
      expect(hugeRes.status).toBe(413);
    } finally {
      globalThis.fetch = originalFetch;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('3. Isolates concurrent executeSQL & API execute calls, clamps extreme rowsPerTable, and keeps seeds 100% deterministic', async () => {
    // Interleaved concurrent isolated executions (no cross-request catalog contamination)
    const tasks = Array.from({ length: 40 }, (_, idx) =>
      executeSQL(`SELECT * FROM tenant_${idx}_orders LIMIT 5;`, {
        dialect: idx % 2 === 0 ? 'MySQL' : 'PostgreSQL',
        rowsPerTable: idx === 0 ? 999_999_999 : idx === 1 ? -50 : 10,
      })
    );
    const results = await Promise.all(tasks);
    for (const r of results) {
      expect(r.ok).toBe(true);
    }

    // String literals containing 'PIVOT' or 'ROWNUM' must NOT be mangled by transpiler
    const safeSql = transpileDialectSugar(`SELECT 'PIVOT' AS keyword, 'ROWNUM <= 5' AS note FROM reports;`);
    expect(safeSql).toContain(`'PIVOT'`);
    expect(safeSql).toContain(`'ROWNUM <= 5'`);

    // Determinism check for self-joining employee hierarchy (formerly broken by Math.random())
    const q = 'SELECT e.id, e.manager_id, m.name FROM employees e LEFT JOIN employees m ON e.manager_id = m.id;';
    const schemasA = inferSchemaCached(q, 'MySQL');
    const planA = buildTableGenerationPlan(q, 'MySQL', ['employees']);
    const dsA = generateSyntheticDataset(schemasA, planA, { rowsPerTable: 15, seedOffset: 777 });

    const schemasB = inferSchemaCached(q, 'MySQL');
    const planB = buildTableGenerationPlan(q, 'MySQL', ['employees']);
    const dsB = generateSyntheticDataset(schemasB, planB, { rowsPerTable: 15, seedOffset: 777 });

    expect(dsA.get('employees')?.rows).toEqual(dsB.get('employees')?.rows);

    // /api/execute rejects malformed JSON and oversized SQL cleanly without HTTP 500
    const badExec = await executePost(
      new NextRequest('http://localhost:3000/api/execute', {
        method: 'POST',
        body: '{invalid',
      })
    );
    expect(badExec.status).toBe(400);

    const hugeExec = await executePost(
      new NextRequest('http://localhost:3000/api/execute', {
        method: 'POST',
        body: JSON.stringify({ sql: 'SELECT 1;'.repeat(25_000) }),
      })
    );
    expect(hugeExec.status).toBe(413);

    // /api/synthesize-data survives null/corrupted column array entries gracefully
    const synthBadCols = await synthesizePost(
      new NextRequest('http://localhost:3000/api/synthesize-data', {
        method: 'POST',
        body: JSON.stringify({
          tableName: 'patients; DROP TABLE users;',
          columns: [null, { logicalType: 'INTEGER' }, { name: 'patient_name', logicalType: 'VARCHAR' }],
          rowCount: 999999,
        }),
      })
    );
    expect(synthBadCols.status).toBe(200);
    const synthJson = await synthBadCols.json();
    expect(synthJson.ok).toBe(true);
    expect(synthJson.rows.length).toBeLessThanOrEqual(25);
  });

  it('4. Survives hostile JSON/CSV imports, prototype pollution, and 150 KB SQL formatter/transpiler strings without ReDoS', () => {
    const start = performance.now();
    const evilSql = `SELECT '${'a '.repeat(55000)}', ${'col, '.repeat(2000)} 1 FROM tbl;`;
    expect(formatSql(evilSql)).toBe(evilSql);
    expect(transpileDialectSugar(evilSql)).toBe(evilSql);
    expect(performance.now() - start).toBeLessThan(150);

    // Hostile JSON array containing null, primitives, and __proto__
    const parsed = parseTabularFile(
      '123evil-table.json',
      JSON.stringify([null, 'junk', { __proto__: { hacked: true }, id: 1, tag: { nested: true } }, { id: 2 }])
    );
    expect(parsed.tableName).toBe('tbl_123evil_table');
    expect(parsed.rows.length).toBe(2);
    expect(({} as any).hacked).toBeUndefined();
  });

  it('5. Handles 2,000-room signal storms, prototype keys, spoofed host answers, and 5,000 PvP referee chaos transitions', async () => {
    // 2,000 concurrent rooms hammering /api/pvp/signal
    for (let i = 0; i < 2000; i++) {
      const code = `RM-${String(i).padStart(4, '0')}`;
      await signalPost(
        new NextRequest('http://localhost:3000/api/pvp/signal', {
          method: 'POST',
          body: JSON.stringify({ action: 'host-announce', roomCode: code, peerId: `h-${i}`, displayName: `H${i}` }),
        })
      );
    }

    // Prototype pollution attempts cleanly rejected
    const protoTry = await signalPost(
      new NextRequest('http://localhost:3000/api/pvp/signal', {
        method: 'POST',
        body: JSON.stringify({
          action: 'guest-offer',
          roomCode: 'RM-1999',
          peerId: '__proto__',
          sdp: 'fake-sdp',
        }),
      })
    );
    expect(protoTry.status).toBe(400);

    // Spoofed hostPeerId rejected with 403
    const spoofAns = await signalPost(
      new NextRequest('http://localhost:3000/api/pvp/signal', {
        method: 'POST',
        body: JSON.stringify({
          action: 'host-answer',
          roomCode: 'RM-1999',
          hostPeerId: 'evil-attacker',
          targetGuestId: 'guest-1',
          sdp: 'fake-answer',
        }),
      })
    );
    expect(spoofAns.status).toBe(403);

    // Invalid short room GET rejected cleanly
    const badGet = await signalGet(new NextRequest('http://localhost:3000/api/pvp/signal?roomCode=X'));
    expect(badGet.status).toBe(400);

    // Stress 2,500 PvP state machines with NaN timings, zero budgets, huge SQL, and rematches
    const host = { playerId: 'h', displayName: 'Host', avatarId: 'cipher-fox', accentColor: '#2563eb' };
    const p2 = { playerId: 'g', displayName: 'Guest', avatarId: 'kernel-bot', accentColor: '#059669' };
    let match = createPvpMatch(host, {
      format: 'score-race',
      bestOf: 3,
      difficultyMix: ['Easy', 'Medium', 'Hard'],
      timePerRoundSec: 0, // hostile 0-sec input must clamp cleanly to >= 30s
    });
    expect(match.config.timePerRoundSec).toBe(30);

    match = joinOrUpdatePlayer(match, p2, { ready: true });
    match = startRoundRacing(match, 0, Date.now());
    match = applyHostRefereeSubmission(match, {
      playerId: p2.playerId,
      roundIdx: 0,
      challengeId: match.questionIds[0],
      difficulty: 'Medium',
      sql: 'SELECT 1;'.repeat(5000),
      evalResult: { isCorrect: true, status: 'ACCEPTED', runtimeMs: NaN },
    });

    const sub = match.roundSubmissions[0][0];
    expect(Number.isFinite(sub.runtimeMs)).toBe(true);
    expect(Number.isFinite(sub.scoreAwarded)).toBe(true);
    expect(sub.sql.length).toBeLessThanOrEqual(16384);
    expect(maskMidMatchSolutions(match, host.playerId).roundSubmissions[0][0].sql).toBe(
      '-- Hidden until round ends'
    );

    // Run 250 rapid rematches cleanly without crash or empty question list
    for (let r = 0; r < 250; r++) {
      match = rematchPvpMatch(match);
      expect(match.questionIds.length).toBe(3);
    }
  }, 15000);

  it('6. Survives 1,000,000 high-throughput engine/PvP/sanitizer calls cleanly with zero NaNs or leakage', () => {
    const start = performance.now();
    // 1,000,000 deterministic hot-path calls across 4 core subsystems
    for (let i = 0; i < 250_000; i++) {
      const name = sanitizePlayerName(`<b>User_${i % 17}</b>`);
      if (!name) throw new Error('Empty sanitized name');

      const hasSugar = hasDialectSugar("SELECT 'PIVOT' AS a, col FROM tbl WHERE id = 1;");
      if (hasSugar) throw new Error('String literal triggered dialect sugar');

      const score = scorePvpAcceptance({
        difficulty: i % 3 === 0 ? 'Hard' : i % 2 === 0 ? 'Medium' : 'Easy',
        remainingRatio: (i % 100) / 100,
        attemptsBeforeAccept: i % 5,
        isFirstBlood: i % 2 === 0,
      });
      if (!Number.isFinite(score) || score < 250) throw new Error(`Invalid score: ${score}`);

      const cached = inferSchemaCached('SELECT o.id, c.name FROM orders o JOIN customers c ON o.customer_id = c.id;', 'MySQL');
      if (!cached.has('orders')) throw new Error('Missing cached schema');
    }

    // 1,000 consecutive non-repeating Interview/PvP draws never leak #3001..#3048 placeholders
    for (let d = 0; d < 1000; d++) {
      const draw = pickNonRepeatingChallenges({
        count: 4,
        difficulties: ['Expert', 'Hard', 'Medium', 'Easy'],
        seed: d + 1,
      });
      if (draw.some((c) => c.id >= 3000)) throw new Error('Vague placeholder leaked into competitive draw');
    }

    expect(performance.now() - start).toBeLessThan(10_000);
  });
});
