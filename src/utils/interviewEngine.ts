/**
 * interviewEngine.ts — Timed Mock Interview Engine, Refresh Recovery & Hiring Debrief Calculator
 */

import { CHALLENGE_INDEX, type ChallengeDifficulty, type ChallengeDomain } from '../data/challenges';
import { pickNonRepeatingChallenges, generateCryptoSeed } from './challengePool';
import { loadChallengeStats, markQuestionsRecentlySeen, recordInterviewCompleted } from './challengeStatsStore';

export const ACTIVE_INTERVIEW_STORAGE_KEY = 'exnihilo_active_interview_v1';

export type InterviewPresetId = 'fast-screen' | 'senior-eng' | 'company-focus' | 'custom';

export interface InterviewPresetConfig {
  id: InterviewPresetId;
  label: string;
  subtitle: string;
  durationSec: number;
  questionCount: number;
  difficulties: ChallengeDifficulty[];
  domains?: string[];
  companyTag?: string;
  strictMode: boolean;
}

export const INTERVIEW_PRESETS: InterviewPresetConfig[] = [
  {
    id: 'fast-screen',
    label: 'Fast SQL Screen',
    subtitle: '25 min · 3 Questions (2 Easy, 1 Medium)',
    durationSec: 25 * 60,
    questionCount: 3,
    difficulties: ['Easy', 'Easy', 'Medium'],
    strictMode: true,
  },
  {
    id: 'senior-eng',
    label: 'Senior Engineer',
    subtitle: '40 min · 4 Questions (1 Easy, 2 Medium, 1 Hard)',
    durationSec: 40 * 60,
    questionCount: 4,
    difficulties: ['Easy', 'Medium', 'Medium', 'Hard'],
    strictMode: true,
  },
  {
    id: 'company-focus',
    label: 'Company Track',
    subtitle: '45 min · 4 Company-Tagged Questions',
    durationSec: 45 * 60,
    questionCount: 4,
    difficulties: ['Easy', 'Medium', 'Medium', 'Hard'],
    companyTag: 'Meta',
    strictMode: true,
  },
];

export interface InterviewRoundState {
  challengeId: number;
  solved: boolean;
  attempts: number;
  elapsedSolveMs: number | null;
  lastRuntimeMs: number | null;
  lastStatus: string | null;
}

export interface InterviewSessionState {
  sessionId: string;
  presetLabel: string;
  strictMode: boolean;
  startedAtEpochMs: number;
  endsAtEpochMs: number;
  questionIds: number[];
  activeIdx: number;
  flaggedIds: number[];
  draftSqlById: Record<number, string>;
  roundStates: Record<number, InterviewRoundState>;
  isCompleted: boolean;
  completedAtEpochMs?: number;
}

export type HiringBand = 'Strong Hire' | 'Hire' | 'Lean / Borderline' | 'Keep Practicing';

export interface InterviewDebriefReport {
  compositeScore: number;
  band: HiringBand;
  accuracyPct: number;
  cleanlinessPct: number;
  pacingPct: number;
  solvedCount: number;
  totalCount: number;
  elapsedSec: number;
  domainBreakdown: Array<{ domain: ChallengeDomain; solved: number; total: number }>;
  weakestDomain: ChallengeDomain | null;
}

const DIFF_WEIGHTS: Record<ChallengeDifficulty, number> = {
  Easy: 1.0,
  Medium: 1.5,
  Hard: 2.2,
  Expert: 2.8,
};

export function createInterviewSession(config: InterviewPresetConfig): InterviewSessionState {
  const stats = loadChallengeStats();
  const picks = pickNonRepeatingChallenges({
    count: config.questionCount,
    difficulties: config.difficulties,
    domains: config.domains,
    companyTag: config.companyTag,
    recentIds: stats.recentQuestionIds,
    seed: generateCryptoSeed(),
  });

  const questionIds = picks.map((p) => p.id);
  markQuestionsRecentlySeen(questionIds);

  const now = Date.now();
  const roundStates: Record<number, InterviewRoundState> = {};
  for (const id of questionIds) {
    roundStates[id] = {
      challengeId: id,
      solved: false,
      attempts: 0,
      elapsedSolveMs: null,
      lastRuntimeMs: null,
      lastStatus: null,
    };
  }

  const session: InterviewSessionState = {
    sessionId: `int-${now}-${Math.floor(Math.random() * 1000)}`,
    presetLabel: config.companyTag ? `${config.label} (${config.companyTag})` : config.label,
    strictMode: config.strictMode,
    startedAtEpochMs: now,
    endsAtEpochMs: now + config.durationSec * 1000,
    questionIds,
    activeIdx: 0,
    flaggedIds: [],
    draftSqlById: {},
    roundStates,
    isCompleted: false,
  };

  saveInterviewSession(session);
  return session;
}

export function loadActiveInterviewSession(): InterviewSessionState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ACTIVE_INTERVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.questionIds) || parsed.questionIds.length === 0) return null;
    return parsed as InterviewSessionState;
  } catch {
    return null;
  }
}

export function saveInterviewSession(session: InterviewSessionState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      localStorage.removeItem(ACTIVE_INTERVIEW_STORAGE_KEY);
    } else {
      localStorage.setItem(ACTIVE_INTERVIEW_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {}
}

export function remainingInterviewSeconds(session: InterviewSessionState, nowMs: number = Date.now()): number {
  if (session.isCompleted) return 0;
  return Math.max(0, Math.ceil((session.endsAtEpochMs - nowMs) / 1000));
}

export function calculateInterviewDebrief(session: InterviewSessionState): InterviewDebriefReport {
  const metaMap = new Map(CHALLENGE_INDEX.map((c) => [c.id, c]));
  let maxWeight = 0;
  let earnedWeight = 0;
  let extraFails = 0;
  let solvedCount = 0;
  const domainCounts = new Map<ChallengeDomain, { solved: number; total: number }>();

  for (const id of session.questionIds) {
    const meta = metaMap.get(id);
    const diff: ChallengeDifficulty = meta?.difficulty || 'Medium';
    const domain: ChallengeDomain = meta?.domain || 'Filtering & String Functions';
    const weight = DIFF_WEIGHTS[diff] || 1.5;
    maxWeight += weight;

    const round = session.roundStates[id];
    const dc = domainCounts.get(domain) || { solved: 0, total: 0 };
    dc.total += 1;

    if (round?.solved) {
      earnedWeight += weight;
      solvedCount += 1;
      dc.solved += 1;
      extraFails += Math.max(0, (round.attempts || 1) - 1);
    } else if (round) {
      extraFails += round.attempts || 0;
    }

    domainCounts.set(domain, dc);
  }

  const accuracyRatio = maxWeight > 0 ? earnedWeight / maxWeight : 0;
  const accuracyPct = Math.round(accuracyRatio * 100);
  const cleanlinessPct = Math.max(0, Math.round(100 - extraFails * 12));

  const endRef = session.completedAtEpochMs || Date.now();
  const totalBudgetMs = Math.max(1000, session.endsAtEpochMs - session.startedAtEpochMs);
  const elapsedMs = Math.max(1000, Math.min(totalBudgetMs, endRef - session.startedAtEpochMs));
  const timeLeftRatio = Math.max(0, (totalBudgetMs - elapsedMs) / totalBudgetMs);
  const pacingPct =
    solvedCount === session.questionIds.length
      ? Math.round(70 + timeLeftRatio * 30)
      : Math.round(accuracyRatio * 75);

  const compositeScore = Math.max(
    0,
    Math.min(100, Math.round(accuracyPct * 0.7 + cleanlinessPct * 0.15 + pacingPct * 0.15))
  );

  const band: HiringBand =
    compositeScore >= 88
      ? 'Strong Hire'
      : compositeScore >= 72
      ? 'Hire'
      : compositeScore >= 55
      ? 'Lean / Borderline'
      : 'Keep Practicing';

  const domainBreakdown = Array.from(domainCounts.entries()).map(([domain, vals]) => ({
    domain,
    solved: vals.solved,
    total: vals.total,
  }));

  const weakest = [...domainBreakdown]
    .filter((d) => d.solved < d.total)
    .sort((a, b) => a.solved / a.total - b.solved / b.total)[0];

  return {
    compositeScore,
    band,
    accuracyPct,
    cleanlinessPct,
    pacingPct,
    solvedCount,
    totalCount: session.questionIds.length,
    elapsedSec: Math.round(elapsedMs / 1000),
    domainBreakdown,
    weakestDomain: weakest ? weakest.domain : null,
  };
}

export function finalizeInterviewSession(session: InterviewSessionState): {
  session: InterviewSessionState;
  report: InterviewDebriefReport;
} {
  const finalized: InterviewSessionState = {
    ...session,
    isCompleted: true,
    completedAtEpochMs: session.completedAtEpochMs || Date.now(),
  };
  saveInterviewSession(finalized);
  const report = calculateInterviewDebrief(finalized);

  recordInterviewCompleted({
    sessionId: finalized.sessionId,
    presetLabel: finalized.presetLabel,
    completedAtIso: new Date(finalized.completedAtEpochMs!).toISOString(),
    score: report.compositeScore,
    band: report.band,
    solvedCount: report.solvedCount,
    totalCount: report.totalCount,
    elapsedSec: report.elapsedSec,
  });

  return { session: finalized, report };
}
