/**
 * challengeStatsStore.ts — Versioned Stats & History Persistence (v1 -> v2 Migration)
 *
 * Tracks solved challenge mastery across Practice, Mock Interviews, and Friend PvP,
 * computes domain radar accuracy, weak-area nudges, and validates JSON backup imports.
 */

import { ALL_DOMAINS, CHALLENGE_INDEX, type ChallengeDifficulty, type ChallengeDomain } from '../data/challenges';

export const LEGACY_PROGRESS_KEY = 'exnihilo_challenge_progress';
export const STATS_V2_STORAGE_KEY = 'exnihilo_challenge_stats_v2';
const MAX_RECENT_IDS = 40;

export interface ChallengeProblemStats {
  challengeId: number;
  domain: ChallengeDomain;
  difficulty: ChallengeDifficulty;
  attempts: number;
  solved: boolean;
  bestSolveMs: number | null;
  lastAttemptAtIso: string;
}

export interface InterviewCompletedRecord {
  sessionId: string;
  presetLabel: string;
  completedAtIso: string;
  score: number;
  band: string;
  solvedCount: number;
  totalCount: number;
  elapsedSec: number;
}

export interface PvpMatchSummaryRecord {
  matchId: string;
  roomCode: string;
  playedAtIso: string;
  format: string;
  playerCount: number;
  myScore: number;
  won: boolean;
  isDraw: boolean;
}

export interface ChallengeStatsProfileV2 {
  version: 2;
  problems: Record<number, ChallengeProblemStats>;
  interviews: InterviewCompletedRecord[];
  pvpHistory: PvpMatchSummaryRecord[];
  recentQuestionIds: number[];
  dailyStreak?: number;
  lastDailySolvedDate?: string;
  updatedAtIso: string;
}

function emptyStatsV2(): ChallengeStatsProfileV2 {
  return {
    version: 2,
    problems: {},
    interviews: [],
    pvpHistory: [],
    recentQuestionIds: [],
    dailyStreak: 0,
    lastDailySolvedDate: undefined,
    updatedAtIso: new Date().toISOString(),
  };
}

export function loadChallengeStats(): ChallengeStatsProfileV2 {
  if (typeof window === 'undefined') return emptyStatsV2();

  let profile: ChallengeStatsProfileV2 | null = null;
  try {
    const raw = localStorage.getItem(STATS_V2_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 2 && parsed.problems && typeof parsed.problems === 'object') {
        profile = {
          version: 2,
          problems: parsed.problems,
          interviews: Array.isArray(parsed.interviews) ? parsed.interviews : [],
          pvpHistory: Array.isArray(parsed.pvpHistory) ? parsed.pvpHistory : [],
          recentQuestionIds: Array.isArray(parsed.recentQuestionIds) ? parsed.recentQuestionIds : [],
          dailyStreak: typeof parsed.dailyStreak === 'number' && Number.isFinite(parsed.dailyStreak) ? parsed.dailyStreak : 0,
          lastDailySolvedDate: typeof parsed.lastDailySolvedDate === 'string' ? parsed.lastDailySolvedDate : undefined,
          updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
        };
      }
    }
  } catch {
    profile = null;
  }

  if (!profile) {
    profile = emptyStatsV2();
  }

  // Seamless v1 -> v2 migration: merge any solved IDs from exnihilo_challenge_progress
  try {
    const legacyRaw = localStorage.getItem(LEGACY_PROGRESS_KEY);
    if (legacyRaw) {
      const ids = JSON.parse(legacyRaw);
      if (Array.isArray(ids)) {
        const metaMap = new Map(CHALLENGE_INDEX.map((m) => [m.id, m]));
        let mutated = false;
        for (const id of ids) {
          const numId = Number(id);
          if (!Number.isFinite(numId)) continue;
          const meta = metaMap.get(numId);
          if (!profile.problems[numId]) {
            profile.problems[numId] = {
              challengeId: numId,
              domain: meta?.domain || 'Filtering & String Functions',
              difficulty: meta?.difficulty || 'Easy',
              attempts: 1,
              solved: true,
              bestSolveMs: null,
              lastAttemptAtIso: new Date().toISOString(),
            };
            mutated = true;
          } else if (!profile.problems[numId].solved) {
            profile.problems[numId].solved = true;
            mutated = true;
          }
        }
        if (mutated) {
          saveChallengeStats(profile);
        }
      }
    }
  } catch {
    // ignore corrupt legacy storage
  }

  return profile;
}

export function saveChallengeStats(profile: ChallengeStatsProfileV2): void {
  if (typeof window === 'undefined') return;
  try {
    profile.updatedAtIso = new Date().toISOString();
    localStorage.setItem(STATS_V2_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

export function recordChallengeAttempt(params: {
  challengeId: number;
  domain: ChallengeDomain;
  difficulty: ChallengeDifficulty;
  solved: boolean;
  runtimeMs?: number;
}): ChallengeStatsProfileV2 {
  const profile = loadChallengeStats();
  const prev = profile.problems[params.challengeId];
  const nowIso = new Date().toISOString();
  const cleanRuntime = typeof params.runtimeMs === 'number' && Number.isFinite(params.runtimeMs) ? params.runtimeMs : null;

  profile.problems[params.challengeId] = {
    challengeId: params.challengeId,
    domain: params.domain,
    difficulty: params.difficulty,
    attempts: (prev?.attempts || 0) + 1,
    solved: Boolean(prev?.solved || params.solved),
    bestSolveMs:
      params.solved && cleanRuntime !== null
        ? prev?.bestSolveMs !== null && prev?.bestSolveMs !== undefined
          ? Math.min(prev.bestSolveMs, cleanRuntime)
          : cleanRuntime
        : prev?.bestSolveMs ?? null,
    lastAttemptAtIso: nowIso,
  };

  profile.recentQuestionIds = [
    params.challengeId,
    ...profile.recentQuestionIds.filter((id) => id !== params.challengeId),
  ].slice(0, MAX_RECENT_IDS);

  if (params.solved && typeof window !== 'undefined') {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_PROGRESS_KEY);
      const legacyIds: number[] = legacyRaw ? JSON.parse(legacyRaw) : [];
      if (Array.isArray(legacyIds) && !legacyIds.includes(params.challengeId)) {
        localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify([...legacyIds, params.challengeId]));
      }
    } catch {}
  }

  saveChallengeStats(profile);
  return profile;
}

export function recordDailyChallengeSolved(dateKey: string): { streak: number; lastDailySolvedDate: string } {
  const profile = loadChallengeStats();
  if (profile.lastDailySolvedDate === dateKey) {
    return { streak: profile.dailyStreak || 1, lastDailySolvedDate: dateKey };
  }
  let nextStreak = 1;
  if (profile.lastDailySolvedDate) {
    const prevMs = Date.parse(`${profile.lastDailySolvedDate}T00:00:00Z`);
    const currMs = Date.parse(`${dateKey}T00:00:00Z`);
    if (Number.isFinite(prevMs) && Number.isFinite(currMs)) {
      const diffDays = Math.round((currMs - prevMs) / 86_400_000);
      if (diffDays === 1) {
        nextStreak = (profile.dailyStreak || 0) + 1;
      }
    }
  }
  profile.dailyStreak = nextStreak;
  profile.lastDailySolvedDate = dateKey;
  saveChallengeStats(profile);
  return { streak: nextStreak, lastDailySolvedDate: dateKey };
}

export function markQuestionsRecentlySeen(ids: number[]): ChallengeStatsProfileV2 {
  const profile = loadChallengeStats();
  const incoming = ids.filter((id) => Number.isFinite(id));
  const merged = [...incoming, ...profile.recentQuestionIds.filter((id) => !incoming.includes(id))];
  profile.recentQuestionIds = merged.slice(0, MAX_RECENT_IDS);
  saveChallengeStats(profile);
  return profile;
}

export function recordInterviewCompleted(record: InterviewCompletedRecord): ChallengeStatsProfileV2 {
  const profile = loadChallengeStats();
  profile.interviews = [record, ...profile.interviews.filter((i) => i.sessionId !== record.sessionId)].slice(0, 30);
  saveChallengeStats(profile);
  return profile;
}

export function recordPvpCompleted(record: PvpMatchSummaryRecord): ChallengeStatsProfileV2 {
  const profile = loadChallengeStats();
  profile.pvpHistory = [record, ...profile.pvpHistory.filter((p) => p.matchId !== record.matchId)].slice(0, 30);
  saveChallengeStats(profile);
  return profile;
}

export interface DomainRadarStat {
  domain: ChallengeDomain;
  shortLabel: string;
  attempted: number;
  solved: number;
  totalAttempts: number;
  accuracyPct: number;
  avgRuntimeMs: number | null;
}

const DOMAIN_SHORT_LABELS: Record<string, string> = {
  'Filtering & String Functions': 'Filtering',
  'Aggregations & Grouping': 'Grouping',
  'Joins & Relational Sets': 'Joins',
  'Subqueries & CTEs': 'CTEs',
  'Window Ranking & Ordering': 'Win Rank',
  'Window Offset Functions': 'Win Offset',
  'Sliding Window Aggregates': 'Sliding',
  'Date & Time Analytics': 'Dates',
  'DDL, Constraints & Triggers': 'DDL/DML',
  'Recursive CTEs & Graphs': 'Recursive',
};

export function computeDomainRadarStats(profile: ChallengeStatsProfileV2): {
  radar: DomainRadarStat[];
  weakestDomains: DomainRadarStat[];
  totalSolved: number;
  overallAccuracyPct: number;
} {
  const domains = ALL_DOMAINS.filter((d): d is ChallengeDomain => d !== 'All');
  const entries = Object.values(profile.problems || {});

  const radar: DomainRadarStat[] = domains.map((domain) => {
    const matches = entries.filter((p) => p.domain === domain);
    const attempted = matches.length;
    const solved = matches.filter((p) => p.solved).length;
    const totalAttempts = matches.reduce((s, p) => s + (p.attempts || 1), 0);
    const runtimes = matches.map((p) => p.bestSolveMs).filter((r): r is number => typeof r === 'number' && Number.isFinite(r));
    const avgRuntimeMs = runtimes.length > 0 ? Math.round(runtimes.reduce((a, b) => a + b, 0) / runtimes.length) : null;
    const accuracyPct = attempted > 0 ? Math.round((solved / attempted) * 100) : 0;

    return {
      domain,
      shortLabel: DOMAIN_SHORT_LABELS[domain] || domain.split(' ')[0],
      attempted,
      solved,
      totalAttempts,
      accuracyPct,
      avgRuntimeMs,
    };
  });

  // Prioritize domains attempted with lowest accuracy, then unattempted core domains
  const attemptedDomains = radar.filter((r) => r.attempted > 0).sort((a, b) => a.accuracyPct - b.accuracyPct);
  const unattemptedDomains = radar.filter((r) => r.attempted === 0 && r.domain !== 'Recursive CTEs & Graphs');
  const weakestDomains = [...attemptedDomains.filter((r) => r.accuracyPct < 100), ...unattemptedDomains].slice(0, 3);

  const totalSolved = entries.filter((p) => p.solved).length;
  const totalTried = entries.length;
  const overallAccuracyPct = totalTried > 0 ? Math.round((totalSolved / totalTried) * 100) : 0;

  return { radar, weakestDomains, totalSolved, overallAccuracyPct };
}

export function exportStatsBackupJson(): string {
  return JSON.stringify(loadChallengeStats(), null, 2);
}

export function importStatsBackupJson(rawJson: string): { ok: boolean; error?: string; profile?: ChallengeStatsProfileV2 } {
  if (!rawJson || rawJson.length > 1024 * 1024) {
    return { ok: false, error: 'Backup file is empty or exceeds 1 MB limit.' };
  }
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.version !== 2) {
      return { ok: false, error: 'Invalid backup schema: expected version 2 ExNihilo stats file.' };
    }
    if (!parsed.problems || typeof parsed.problems !== 'object' || Array.isArray(parsed.problems)) {
      return { ok: false, error: 'Invalid backup schema: missing problems map.' };
    }

    const sanitized = emptyStatsV2();
    for (const [k, v] of Object.entries(parsed.problems)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const numId = Number(k);
      if (!Number.isInteger(numId) || numId <= 0 || !v || typeof v !== 'object') continue;
      const item = v as Record<string, unknown>;
      sanitized.problems[numId] = {
        challengeId: numId,
        domain: (typeof item.domain === 'string' ? item.domain : 'Filtering & String Functions') as ChallengeDomain,
        difficulty: (typeof item.difficulty === 'string' ? item.difficulty : 'Easy') as ChallengeDifficulty,
        attempts: Math.max(1, Number(item.attempts) || 1),
        solved: Boolean(item.solved),
        bestSolveMs: typeof item.bestSolveMs === 'number' ? item.bestSolveMs : null,
        lastAttemptAtIso: typeof item.lastAttemptAtIso === 'string' ? item.lastAttemptAtIso : new Date().toISOString(),
      };
    }

    if (Array.isArray(parsed.interviews)) {
      sanitized.interviews = parsed.interviews.slice(0, 30);
    }
    if (Array.isArray(parsed.pvpHistory)) {
      sanitized.pvpHistory = parsed.pvpHistory.slice(0, 30);
    }
    if (Array.isArray(parsed.recentQuestionIds)) {
      sanitized.recentQuestionIds = parsed.recentQuestionIds
        .map((n: unknown) => Number(n))
        .filter((n: number) => Number.isInteger(n) && n > 0)
        .slice(0, MAX_RECENT_IDS);
    }

    saveChallengeStats(sanitized);
    return { ok: true, profile: sanitized };
  } catch {
    return { ok: false, error: 'Failed to parse JSON backup file.' };
  }
}
