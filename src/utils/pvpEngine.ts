/**
 * pvpEngine.ts — Custom Friend PvP State Machine, Star Referee Scoring,
 * Compressed Offer/Reply & Ghost Run Codecs, and Calibrated Rival Bot.
 */

import type { ChallengeDifficulty } from '../data/challenges';
import { pickNonRepeatingChallenges, generateCryptoSeed } from './challengePool';
import type { EvaluationResult } from './challengeEvaluator';
import {
  compressBytes,
  decompressBytes,
  uint8ArrayToBase64Url,
  base64UrlToUint8Array,
} from './shareEncoder';
import { PvpPlayerIdentity, sanitizePlayerName, sanitizeAvatarId, sanitizeAccentColor } from './pvpIdentity';
import { loadChallengeStats, markQuestionsRecentlySeen } from './challengeStatsStore';

export type PvpMatchFormat = 'score-race' | 'sql-sprint' | 'sudden-death';
export type PvpBotSkill = 'chill' | 'pro' | 'speedrunner';

export interface PvpRoundConfig {
  format: PvpMatchFormat;
  bestOf: 1 | 3 | 5;
  difficultyMix: ChallengeDifficulty[];
  timePerRoundSec: number;
  topicDomain?: string;
}

export interface PvpPlayerState {
  playerId: string;
  displayName: string;
  avatarId: string;
  accentColor: string;
  isHost: boolean;
  isBot?: boolean;
  botSkill?: PvpBotSkill;
  ready: boolean;
  score: number;
  firstBloodCount: number;
  solvedCount: number;
  currentRoundStatus: 'coding' | 'testing' | 'accepted' | 'timeout';
  currentRoundAttempts: number;
  lastSolveMs: number | null;
  totalTimeMs: number;
  connected: boolean;
}

export interface PvpSubmittedSolution {
  playerId: string;
  displayName: string;
  avatarId: string;
  accentColor: string;
  roundIdx: number;
  challengeId: number;
  sql: string;
  status: EvaluationResult['status'];
  runtimeMs: number;
  solveElapsedMs: number;
  scoreAwarded: number;
  gotFirstBlood: boolean;
}

export type PvpMatchPhase = 'lobby' | 'countdown' | 'racing' | 'round-over' | 'match-over';

export interface PvpMatchState {
  matchId: string;
  roomCode: string;
  hostPlayerId: string;
  config: PvpRoundConfig;
  seed: number;
  questionIds: number[];
  excludeHistoryIds: number[];
  phase: PvpMatchPhase;
  activeRoundIdx: number;
  roundStartedAtEpochMs: number;
  roundEndsAtEpochMs: number;
  countdownEndsAtEpochMs: number;
  players: PvpPlayerState[];
  firstBloodClaimedThisRound: boolean;
  roundSubmissions: Record<number, PvpSubmittedSolution[]>;
}

const ROOM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const partA =
    ROOM_ALPHABET[bytes[0] % ROOM_ALPHABET.length] +
    ROOM_ALPHABET[bytes[1] % ROOM_ALPHABET.length] +
    ROOM_ALPHABET[bytes[2] % ROOM_ALPHABET.length];
  const partB =
    ROOM_ALPHABET[bytes[3] % ROOM_ALPHABET.length] +
    ROOM_ALPHABET[bytes[4] % ROOM_ALPHABET.length] +
    ROOM_ALPHABET[bytes[5] % ROOM_ALPHABET.length];
  return `${partA}-${partB}`;
}

export function normalizeRoomCode(raw: string): string {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  if (clean.length > 3) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

export function buildDifficultyMixForConfig(
  format: PvpMatchFormat,
  bestOf: 1 | 3 | 5
): ChallengeDifficulty[] {
  if (format === 'sudden-death') return ['Hard'];
  if (bestOf === 1) return ['Medium'];
  if (bestOf === 3) return ['Easy', 'Medium', 'Hard'];
  return ['Easy', 'Easy', 'Medium', 'Medium', 'Hard'];
}

export function createPvpMatch(
  hostIdentity: PvpPlayerIdentity,
  config: PvpRoundConfig,
  extraExcludeIds: number[] = []
): PvpMatchState {
  const safeConfig: PvpRoundConfig = {
    ...config,
    timePerRoundSec: Math.min(1800, Math.max(30, Math.floor(Number.isFinite(config.timePerRoundSec) ? config.timePerRoundSec : 240))),
  };
  const count = safeConfig.format === 'sudden-death' ? 1 : safeConfig.bestOf;
  const stats = loadChallengeStats();
  const seed = generateCryptoSeed();
  const picks = pickNonRepeatingChallenges({
    count,
    difficulties: safeConfig.difficultyMix,
    domains: safeConfig.topicDomain && safeConfig.topicDomain !== 'All' ? [safeConfig.topicDomain] : undefined,
    recentIds: stats.recentQuestionIds,
    excludeIds: extraExcludeIds,
    seed,
  });
  const questionIds = picks.map((p) => p.id);
  markQuestionsRecentlySeen(questionIds);

  const now = Date.now();
  return {
    matchId: `pvp-${now}-${seed.toString(36).slice(0, 5)}`,
    roomCode: generateRoomCode(),
    hostPlayerId: hostIdentity.playerId,
    config: safeConfig,
    seed,
    questionIds,
    excludeHistoryIds: [...extraExcludeIds],
    phase: 'lobby',
    activeRoundIdx: 0,
    roundStartedAtEpochMs: 0,
    roundEndsAtEpochMs: 0,
    countdownEndsAtEpochMs: 0,
    players: [
      {
        playerId: hostIdentity.playerId,
        displayName: sanitizePlayerName(hostIdentity.displayName),
        avatarId: sanitizeAvatarId(hostIdentity.avatarId),
        accentColor: sanitizeAccentColor(hostIdentity.accentColor),
        isHost: true,
        ready: true,
        score: 0,
        firstBloodCount: 0,
        solvedCount: 0,
        currentRoundStatus: 'coding',
        currentRoundAttempts: 0,
        lastSolveMs: null,
        totalTimeMs: 0,
        connected: true,
      },
    ],
    firstBloodClaimedThisRound: false,
    roundSubmissions: {},
  };
}

/**
 * Starts a clean Rematch with existing players & roomCode, excluding ALL previously seen
 * question IDs in the room history + global recent buffer.
 */
export function rematchPvpMatch(prevMatch: PvpMatchState): PvpMatchState {
  const nextExclude = Array.from(
    new Set([...prevMatch.excludeHistoryIds, ...prevMatch.questionIds])
  );
  const count = prevMatch.config.format === 'sudden-death' ? 1 : prevMatch.config.bestOf;
  const stats = loadChallengeStats();
  const seed = generateCryptoSeed();
  const picks = pickNonRepeatingChallenges({
    count,
    difficulties: prevMatch.config.difficultyMix,
    domains:
      prevMatch.config.topicDomain && prevMatch.config.topicDomain !== 'All'
        ? [prevMatch.config.topicDomain]
        : undefined,
    recentIds: stats.recentQuestionIds,
    excludeIds: nextExclude,
    seed,
  });
  const questionIds = picks.map((p) => p.id);
  markQuestionsRecentlySeen(questionIds);

  return {
    ...prevMatch,
    matchId: `pvp-${Date.now()}-${seed.toString(36).slice(0, 5)}`,
    seed,
    questionIds,
    excludeHistoryIds: nextExclude,
    phase: 'lobby',
    activeRoundIdx: 0,
    roundStartedAtEpochMs: 0,
    roundEndsAtEpochMs: 0,
    countdownEndsAtEpochMs: 0,
    firstBloodClaimedThisRound: false,
    roundSubmissions: {},
    players: prevMatch.players.map((p) => ({
      ...p,
      ready: p.isHost || Boolean(p.isBot),
      score: 0,
      firstBloodCount: 0,
      solvedCount: 0,
      currentRoundStatus: 'coding',
      currentRoundAttempts: 0,
      lastSolveMs: null,
      totalTimeMs: 0,
    })),
  };
}

export function joinOrUpdatePlayer(
  match: PvpMatchState,
  identity: PvpPlayerIdentity,
  opts?: { isBot?: boolean; botSkill?: PvpBotSkill; ready?: boolean }
): PvpMatchState {
  const idx = match.players.findIndex((p) => p.playerId === identity.playerId);
  if (idx >= 0) {
    const nextPlayers = [...match.players];
    nextPlayers[idx] = {
      ...nextPlayers[idx],
      displayName: sanitizePlayerName(identity.displayName),
      avatarId: sanitizeAvatarId(identity.avatarId),
      accentColor: sanitizeAccentColor(identity.accentColor),
      connected: true,
      ready: opts?.ready ?? nextPlayers[idx].ready,
    };
    return { ...match, players: nextPlayers };
  }

  if (match.players.length >= 6) return match;

  return {
    ...match,
    players: [
      ...match.players,
      {
        playerId: identity.playerId,
        displayName: sanitizePlayerName(identity.displayName),
        avatarId: sanitizeAvatarId(identity.avatarId),
        accentColor: sanitizeAccentColor(identity.accentColor),
        isHost: false,
        isBot: opts?.isBot,
        botSkill: opts?.botSkill,
        ready: opts?.ready ?? false,
        score: 0,
        firstBloodCount: 0,
        solvedCount: 0,
        currentRoundStatus: 'coding',
        currentRoundAttempts: 0,
        lastSolveMs: null,
        totalTimeMs: 0,
        connected: true,
      },
    ],
  };
}

export function beginCountdown(match: PvpMatchState, nowMs: number = Date.now()): PvpMatchState {
  return {
    ...match,
    phase: 'countdown',
    countdownEndsAtEpochMs: nowMs + 3000,
  };
}

export function startRoundRacing(
  match: PvpMatchState,
  roundIdx: number,
  nowMs: number = Date.now()
): PvpMatchState {
  return {
    ...match,
    phase: 'racing',
    activeRoundIdx: roundIdx,
    roundStartedAtEpochMs: nowMs,
    roundEndsAtEpochMs: nowMs + match.config.timePerRoundSec * 1000,
    firstBloodClaimedThisRound: false,
    players: match.players.map((p) => ({
      ...p,
      currentRoundStatus: 'coding',
      currentRoundAttempts: 0,
      lastSolveMs: null,
    })),
  };
}

export function scorePvpAcceptance(params: {
  difficulty: ChallengeDifficulty;
  remainingRatio: number;
  attemptsBeforeAccept: number;
  isFirstBlood: boolean;
}): number {
  const base =
    params.difficulty === 'Expert'
      ? 1250
      : params.difficulty === 'Hard'
      ? 1000
      : params.difficulty === 'Medium'
      ? 750
      : 500;
  const speedBonus = Math.round(Math.max(0, Math.min(1, params.remainingRatio)) * 300);
  const firstTryBonus = params.attemptsBeforeAccept === 0 ? 100 : 0;
  const firstBloodBonus = params.isFirstBlood ? 150 : 0;
  const wrongPenalty = params.attemptsBeforeAccept * 40;
  return Math.max(250, base + speedBonus + firstTryBonus + firstBloodBonus - wrongPenalty);
}

/**
 * Pure Host Referee handler for a player's round submission.
 * Prevents duplicate scoring, awards First-Blood once, records SQL for post-round Showdown,
 * and advances to round-over / match-over deterministically.
 */
export function applyHostRefereeSubmission(
  match: PvpMatchState,
  params: {
    playerId: string;
    roundIdx: number;
    challengeId: number;
    difficulty: ChallengeDifficulty;
    sql: string;
    evalResult: Pick<EvaluationResult, 'isCorrect' | 'status' | 'runtimeMs'>;
    nowMs?: number;
  }
): PvpMatchState {
  if (match.phase !== 'racing' || params.roundIdx !== match.activeRoundIdx) {
    return match;
  }

  const now = params.nowMs ?? Date.now();
  const playerIdx = match.players.findIndex((p) => p.playerId === params.playerId);
  if (playerIdx < 0) return match;

  const player = match.players[playerIdx];
  if (player.currentRoundStatus === 'accepted') {
    return match; // Ignore double submissions once already accepted
  }

  const nextPlayers = [...match.players];
  const prevSubs = match.roundSubmissions[params.roundIdx] || [];
  let claimedFirstBlood = match.firstBloodClaimedThisRound;

  if (!params.evalResult.isCorrect) {
    nextPlayers[playerIdx] = {
      ...player,
      currentRoundAttempts: player.currentRoundAttempts + 1,
      currentRoundStatus: 'coding',
    };
    return {
      ...match,
      players: nextPlayers,
    };
  }

  const gotFirstBlood = !claimedFirstBlood;
  claimedFirstBlood = true;

  const totalBudgetMs = Math.max(1000, match.config.timePerRoundSec * 1000);
  const solveElapsedMs = Math.max(500, now - match.roundStartedAtEpochMs);
  const remainingRatio = Math.max(0, (match.roundEndsAtEpochMs - now) / totalBudgetMs);

  const scoreAwarded = scorePvpAcceptance({
    difficulty: params.difficulty,
    remainingRatio,
    attemptsBeforeAccept: player.currentRoundAttempts,
    isFirstBlood: gotFirstBlood,
  });

  nextPlayers[playerIdx] = {
    ...player,
    score: player.score + scoreAwarded,
    firstBloodCount: player.firstBloodCount + (gotFirstBlood ? 1 : 0),
    solvedCount: player.solvedCount + 1,
    currentRoundAttempts: player.currentRoundAttempts + 1,
    currentRoundStatus: 'accepted',
    lastSolveMs: solveElapsedMs,
    totalTimeMs: player.totalTimeMs + solveElapsedMs,
  };

  const subRecord: PvpSubmittedSolution = {
    playerId: player.playerId,
    displayName: player.displayName,
    avatarId: player.avatarId,
    accentColor: player.accentColor,
    roundIdx: params.roundIdx,
    challengeId: params.challengeId,
    sql: String(params.sql || '').slice(0, 16384),
    status: params.evalResult.status,
    runtimeMs: Math.max(0, Math.min(60000, Math.round(Number(params.evalResult.runtimeMs) || 0))),
    solveElapsedMs,
    scoreAwarded,
    gotFirstBlood,
  };

  const updatedSubs = {
    ...match.roundSubmissions,
    [params.roundIdx]: [...prevSubs, subRecord],
  };

  const allAccepted = nextPlayers.every((p) => !p.connected || p.currentRoundStatus === 'accepted');
  const isFinalRound = params.roundIdx >= match.questionIds.length - 1;
  const endsEarlyForFormat =
    match.config.format === 'sudden-death' ||
    (match.config.format === 'sql-sprint' && nextPlayers[playerIdx].solvedCount >= Math.ceil(match.questionIds.length / 2));

  let nextPhase: PvpMatchPhase = match.phase;
  if (endsEarlyForFormat) {
    nextPhase = 'match-over';
  } else if (allAccepted) {
    nextPhase = isFinalRound ? 'match-over' : 'round-over';
  }

  return {
    ...match,
    phase: nextPhase,
    firstBloodClaimedThisRound: claimedFirstBlood,
    players: nextPlayers,
    roundSubmissions: updatedSubs,
  };
}

export function expireCurrentRound(match: PvpMatchState): PvpMatchState {
  if (match.phase !== 'racing') return match;
  const isFinalRound = match.activeRoundIdx >= match.questionIds.length - 1;
  return {
    ...match,
    phase: isFinalRound ? 'match-over' : 'round-over',
    players: match.players.map((p) =>
      p.currentRoundStatus === 'accepted'
        ? p
        : {
            ...p,
            currentRoundStatus: 'timeout',
            totalTimeMs: p.totalTimeMs + match.config.timePerRoundSec * 1000,
          }
    ),
  };
}

export function getLeaderboardSorted(players: PvpPlayerState[]): PvpPlayerState[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
    return b.firstBloodCount - a.firstBloodCount;
  });
}

/**
 * Security / Fairness invariant: During an active 'racing' phase, hide every peer's SQL
 * from all other peers until 'round-over' or 'match-over'.
 */
export function maskMidMatchSolutions(
  match: PvpMatchState,
  viewerPlayerId: string
): PvpMatchState {
  if (match.phase !== 'racing') return match;
  const maskedSubs: Record<number, PvpSubmittedSolution[]> = {};
  for (const [roundKey, list] of Object.entries(match.roundSubmissions)) {
    const rIdx = Number(roundKey);
    if (rIdx === match.activeRoundIdx) {
      maskedSubs[rIdx] = list.map((s) =>
        s.playerId === viewerPlayerId ? s : { ...s, sql: '-- Hidden until round ends' }
      );
    } else {
      maskedSubs[rIdx] = list;
    }
  }
  return { ...match, roundSubmissions: maskedSubs };
}

// =========================================================================
// RIVAL BOT FOR ZERO-FRICTION SOLO PLAY
// =========================================================================
export function createRivalBotIdentity(skill: PvpBotSkill = 'pro'): {
  identity: PvpPlayerIdentity;
  skill: PvpBotSkill;
} {
  const names: Record<PvpBotSkill, string> = {
    chill: 'SyntaxBot (Chill)',
    pro: 'KernelBot (Pro)',
    speedrunner: 'IndexZero (Fast)',
  };
  return {
    skill,
    identity: {
      playerId: `bot-${skill}`,
      displayName: names[skill],
      avatarId: skill === 'speedrunner' ? 'data-ninja' : 'kernel-bot',
      accentColor: skill === 'speedrunner' ? '#e11d48' : '#0891b2',
    },
  };
}

export function computeBotSolveDelayMs(
  difficulty: ChallengeDifficulty,
  skill: PvpBotSkill
): number {
  const baseMs =
    difficulty === 'Easy' ? 28_000 : difficulty === 'Medium' ? 48_000 : 72_000;
  const mult = skill === 'speedrunner' ? 0.52 : skill === 'pro' ? 0.85 : 1.35;
  const jitter = 0.88 + Math.random() * 0.24;
  return Math.round(baseMs * mult * jitter);
}

// =========================================================================
// ZERO-SERVER SIGNALING & ASYNC ?ghost= CODECS
// =========================================================================
export interface PvpManualSignalPayload {
  v: 1;
  type: 'offer' | 'answer';
  roomCode: string;
  senderId: string;
  senderName: string;
  avatarId: string;
  accentColor: string;
  sdp: string;
  config?: PvpRoundConfig;
  questionIds?: number[];
}

export async function encodeSignalPayload(payload: PvpManualSignalPayload): Promise<string> {
  const rawBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await compressBytes(rawBytes);
  return uint8ArrayToBase64Url(compressed);
}

export async function decodeSignalPayload(code: string): Promise<PvpManualSignalPayload | null> {
  try {
    const clean = String(code || '')
      .trim()
      .replace(/^.*[?&](?:pvp|signal)=/, '')
      .replace(/^#(?:pvp|signal)=/, '');
    if (!clean) return null;
    const raw = base64UrlToUint8Array(clean);
    const decompressed = await decompressBytes(raw);
    const parsed = JSON.parse(new TextDecoder().decode(decompressed));
    if (!parsed || parsed.v !== 1 || !parsed.roomCode || !parsed.sdp) return null;
    return parsed as PvpManualSignalPayload;
  } catch {
    return null;
  }
}

export interface PvpGhostRunPayload {
  v: 1;
  senderName: string;
  avatarId: string;
  accentColor: string;
  format: PvpMatchFormat;
  questionIds: number[];
  submissions: Array<{
    roundIdx: number;
    challengeId: number;
    solveElapsedMs: number;
    scoreAwarded: number;
    runtimeMs: number;
    sql: string;
  }>;
}

export async function encodeGhostRunCode(payload: PvpGhostRunPayload): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await compressBytes(bytes);
  return uint8ArrayToBase64Url(compressed);
}

export async function decodeGhostRunCode(rawParam: string): Promise<PvpGhostRunPayload | null> {
  try {
    const clean = String(rawParam || '')
      .trim()
      .replace(/^.*[?&#]ghost=/, '');
    if (!clean) return null;
    const bytes = base64UrlToUint8Array(clean);
    const decompressed = await decompressBytes(bytes);
    const parsed = JSON.parse(new TextDecoder().decode(decompressed));
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.questionIds)) return null;
    return parsed as PvpGhostRunPayload;
  } catch {
    return null;
  }
}
