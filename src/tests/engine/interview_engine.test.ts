import { describe, it, expect, beforeEach } from 'vitest';
import {
  getVerifiedCompetitivePool,
  pickNonRepeatingChallenges,
  extractColumnSchemaInfo,
} from '../../utils/challengePool';
import {
  LEGACY_PROGRESS_KEY,
  STATS_V2_STORAGE_KEY,
  loadChallengeStats,
  recordChallengeAttempt,
  computeDomainRadarStats,
  exportStatsBackupJson,
  importStatsBackupJson,
} from '../../utils/challengeStatsStore';
import {
  INTERVIEW_PRESETS,
  ACTIVE_INTERVIEW_STORAGE_KEY,
  createInterviewSession,
  loadActiveInterviewSession,
  remainingInterviewSeconds,
  calculateInterviewDebrief,
  finalizeInterviewSession,
} from '../../utils/interviewEngine';
import { evaluateChallengeSubmission } from '../../utils/challengeEvaluator';
import { loadChallengeById, CHALLENGE_INDEX } from '../../data/challenges';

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

describe('Phase 1: Challenge Pool, Evaluator DML/Dialect, Stats Migration & Interview Engine', () => {
  beforeEach(() => {
    const ls = createMemoryStorage();
    (globalThis as any).window = globalThis;
    (globalThis as any).localStorage = ls;
  });

  it('excludes all #3001..#3048 vague placeholders from competitive pool', () => {
    const pool = getVerifiedCompetitivePool();
    expect(pool.length).toBeGreaterThanOrEqual(80);
    expect(pool.length).toBeLessThan(CHALLENGE_INDEX.length);
    expect(pool.every((c) => c.id < 3000)).toBe(true);
  });

  it('picks non-repeating challenges, honors excludeIds, and spills Expert -> Hard smoothly', () => {
    const firstDraw = pickNonRepeatingChallenges({
      count: 4,
      difficulties: ['Expert', 'Hard', 'Medium', 'Easy'],
      seed: 424242,
    });
    expect(firstDraw).toHaveLength(4);
    const firstIds = firstDraw.map((c) => c.id);
    expect(new Set(firstIds).size).toBe(4);
    expect(firstIds.every((id) => id < 3000)).toBe(true);

    // Rematch excluding firstIds should never repeat any of them
    const rematchDraw = pickNonRepeatingChallenges({
      count: 4,
      difficulties: ['Expert', 'Hard', 'Medium', 'Easy'],
      excludeIds: firstIds,
      recentIds: firstIds,
      seed: 424242,
    });
    expect(rematchDraw).toHaveLength(4);
    for (const c of rematchDraw) {
      expect(firstIds.includes(c.id)).toBe(false);
    }
  });

  it('extracts concise Table/Column/Type/Key + string format hints without raw table dumps', async () => {
    const c = await loadChallengeById(196);
    expect(c).toBeTruthy();
    const info = extractColumnSchemaInfo(c!);
    expect(info.tables.length).toBeGreaterThan(0);
    expect(info.tables[0].tableName.toLowerCase()).toBe('person');
    const colNames = info.tables[0].columns.map((col) => col.name.toLowerCase());
    expect(colNames).toContain('email');
    expect(info.outputColumns.length).toBeGreaterThan(0);
  });

  it('grades DML DELETE (#196) and UPDATE (#627) mutation queries cleanly alongside SELECT', async () => {
    const c196 = await loadChallengeById(196);
    expect(c196).toBeTruthy();
    const delRes = await evaluateChallengeSubmission(
      c196!,
      `DELETE p1 FROM Person p1 JOIN Person p2 ON p1.email = p2.email AND p1.id > p2.id;`
    );
    // Test portable SQLite DELETE correlated form
    const sqliteDel = await evaluateChallengeSubmission(
      c196!,
      `DELETE FROM Person WHERE id NOT IN (SELECT min_id FROM (SELECT MIN(id) AS min_id FROM Person GROUP BY email));`
    );
    expect(delRes.status === 'ACCEPTED' || sqliteDel.status === 'ACCEPTED').toBe(true);
    expect(sqliteDel.isCorrect).toBe(true);

    const c627 = await loadChallengeById(627);
    expect(c627).toBeTruthy();
    const swapRes = await evaluateChallengeSubmission(
      c627!,
      `UPDATE Salary SET sex = CASE WHEN sex = 'm' THEN 'f' ELSE 'm' END;`
    );
    expect(swapRes.isCorrect).toBe(true);
    expect(swapRes.status).toBe('ACCEPTED');
  });

  it('transpiles non-SQLite syntax (T-SQL TOP / PostgreSQL ILIKE) when dialect is provided', async () => {
    const c175 = await loadChallengeById(175);
    expect(c175).toBeTruthy();
    const res = await evaluateChallengeSubmission(
      c175!,
      `SELECT TOP 100 p.firstName, p.lastName, a.city, a.state FROM Person p LEFT JOIN Address a ON p.personId = a.personId;`,
      'SSMS'
    );
    expect(res.isCorrect).toBe(true);
  });

  it('migrates legacy v1 exnihilo_challenge_progress into v2 and rejects prototype pollution or bad JSON imports', () => {
    localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify([175, 176]));
    const migrated = loadChallengeStats();
    expect(migrated.version).toBe(2);
    expect(migrated.problems[175]?.solved).toBe(true);
    expect(migrated.problems[176]?.solved).toBe(true);
    expect(localStorage.getItem(STATS_V2_STORAGE_KEY)).toBeTruthy();

    recordChallengeAttempt({
      challengeId: 180,
      domain: 'Joins & Relational Sets',
      difficulty: 'Medium',
      solved: false,
      runtimeMs: undefined,
    });
    const radar = computeDomainRadarStats(loadChallengeStats());
    expect(radar.totalSolved).toBe(2);

    const backup = exportStatsBackupJson();
    localStorage.clear();
    const badSchema = importStatsBackupJson(JSON.stringify({ version: 1, problems: {} }));
    expect(badSchema.ok).toBe(false);

    const protoTest = importStatsBackupJson(
      '{"version":2,"problems":{"__proto__":{"solved":true},"175":{"solved":true,"attempts":2,"domain":"Joins & Relational Sets","difficulty":"Easy"}}}'
    );
    expect(protoTest.ok).toBe(true);
    expect(({} as any).solved).toBeUndefined();

    const restored = importStatsBackupJson(backup);
    expect(restored.ok).toBe(true);
    expect(restored.profile?.problems[180]?.attempts).toBe(1);
  });

  it('persists interview session deadline across reload and calculates Hiring Debrief accurately', () => {
    const preset = INTERVIEW_PRESETS[0]; // Fast SQL Screen
    const session = createInterviewSession(preset);
    expect(session.questionIds).toHaveLength(3);
    expect(localStorage.getItem(ACTIVE_INTERVIEW_STORAGE_KEY)).toBeTruthy();

    const reloaded = loadActiveInterviewSession();
    expect(reloaded?.sessionId).toBe(session.sessionId);
    expect(remainingInterviewSeconds(reloaded!, session.startedAtEpochMs + 60_000)).toBe(
      preset.durationSec - 60
    );

    // Solve all 3 cleanly
    for (const qid of session.questionIds) {
      session.roundStates[qid].solved = true;
      session.roundStates[qid].attempts = 1;
      session.roundStates[qid].elapsedSolveMs = 45_000;
    }
    session.completedAtEpochMs = session.startedAtEpochMs + 180_000;

    const { report } = finalizeInterviewSession(session);
    expect(report.solvedCount).toBe(3);
    expect(report.accuracyPct).toBe(100);
    expect(report.band).toBe('Strong Hire');
    expect(loadChallengeStats().interviews).toHaveLength(1);
  });
});
