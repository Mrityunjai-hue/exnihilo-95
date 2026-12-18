import { describe, it, expect, beforeEach } from 'vitest';
import {
  sanitizePlayerName,
  loadPvpIdentity,
  savePvpIdentity,
} from '../../utils/pvpIdentity';
import {
  createPvpMatch,
  rematchPvpMatch,
  joinOrUpdatePlayer,
  startRoundRacing,
  applyHostRefereeSubmission,
  maskMidMatchSolutions,
  getLeaderboardSorted,
  encodeSignalPayload,
  decodeSignalPayload,
  encodeGhostRunCode,
  decodeGhostRunCode,
} from '../../utils/pvpEngine';
import { GET as signalGet, POST as signalPost } from '../../app/api/pvp/signal/route';
import { NextRequest } from 'next/server';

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

describe('Phase 3: Friend PvP Identity, Star Referee, Codecs & Ephemeral Signal API', () => {
  beforeEach(() => {
    (globalThis as any).window = globalThis;
    (globalThis as any).localStorage = createMemoryStorage();
  });

  it('sanitizes custom player names and persists SVG avatar + accent color', () => {
    expect(sanitizePlayerName('  <b>Alice</b>\n\tSQLMasterUltraLongName123  ')).toBe(
      'Alice SQLMasterUltraLong'
    );
    expect(sanitizePlayerName('   ')).toBe('SQL Challenger');

    const saved = savePvpIdentity({
      playerId: 'p-123',
      displayName: 'NovaDB',
      avatarId: 'retro-wizard',
      accentColor: '#7c3aed',
    });
    expect(saved.displayName).toBe('NovaDB');
    expect(loadPvpIdentity().avatarId).toBe('retro-wizard');
  });

  it('round-trips compressed Invite/Offer signal payloads and Async Ghost challenge URLs', async () => {
    const code = await encodeSignalPayload({
      v: 1,
      type: 'offer',
      roomCode: 'XNH-777',
      senderId: 'p-host',
      senderName: 'Alice',
      avatarId: 'cipher-fox',
      accentColor: '#2563eb',
      sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n',
      config: {
        format: 'score-race',
        bestOf: 3,
        difficultyMix: ['Easy', 'Medium', 'Hard'],
        timePerRoundSec: 240,
      },
      questionIds: [175, 180, 185],
    });
    const decoded = await decodeSignalPayload(`https://exnihilo.dev/?pvp=${code}`);
    expect(decoded?.roomCode).toBe('XNH-777');
    expect(decoded?.questionIds).toEqual([175, 180, 185]);

    const ghostCode = await encodeGhostRunCode({
      v: 1,
      senderName: 'Bob',
      avatarId: 'data-ninja',
      accentColor: '#e11d48',
      format: 'score-race',
      questionIds: [595],
      submissions: [
        {
          roundIdx: 0,
          challengeId: 595,
          solveElapsedMs: 18500,
          scoreAwarded: 820,
          runtimeMs: 4.2,
          sql: 'SELECT name, population, area FROM World WHERE area >= 3000000 OR population >= 25000000;',
        },
      ],
    });
    const ghostDecoded = await decodeGhostRunCode(`#ghost=${ghostCode}`);
    expect(ghostDecoded?.senderName).toBe('Bob');
    expect(ghostDecoded?.submissions[0]?.scoreAwarded).toBe(820);
  });

  it('enforces First-Blood once, blocks duplicate round submissions, masks mid-match SQL, and guarantees non-repeating rematches', () => {
    const host = {
      playerId: 'p-host',
      displayName: 'HostOne',
      avatarId: 'cipher-fox',
      accentColor: '#2563eb',
    };
    const guest = {
      playerId: 'p-guest',
      displayName: 'GuestTwo',
      avatarId: 'kernel-bot',
      accentColor: '#059669',
    };

    let match = createPvpMatch(host, {
      format: 'score-race',
      bestOf: 3,
      difficultyMix: ['Easy', 'Medium', 'Hard'],
      timePerRoundSec: 240,
    });
    expect(match.questionIds).toHaveLength(3);
    expect(match.questionIds.every((id) => id < 3000)).toBe(true);

    match = joinOrUpdatePlayer(match, guest, { ready: true });
    match = startRoundRacing(match, 0, 1_000_000);

    // Wrong guess by guest
    match = applyHostRefereeSubmission(match, {
      playerId: guest.playerId,
      roundIdx: 0,
      challengeId: match.questionIds[0],
      difficulty: 'Easy',
      sql: 'SELECT wrong;',
      evalResult: { isCorrect: false, status: 'WRONG_ANSWER', runtimeMs: 2.1 },
      nowMs: 1_010_000,
    });
    expect(match.players.find((p) => p.playerId === guest.playerId)?.currentRoundAttempts).toBe(1);

    // Host solves first -> gets First-Blood
    match = applyHostRefereeSubmission(match, {
      playerId: host.playerId,
      roundIdx: 0,
      challengeId: match.questionIds[0],
      difficulty: 'Easy',
      sql: 'SELECT secret_host_answer;',
      evalResult: { isCorrect: true, status: 'ACCEPTED', runtimeMs: 3.0 },
      nowMs: 1_020_000,
    });
    expect(match.phase).toBe('racing');
    expect(match.firstBloodClaimedThisRound).toBe(true);

    // Duplicate accept from host must be ignored
    const scoreAfterAccept = match.players[0].score;
    match = applyHostRefereeSubmission(match, {
      playerId: host.playerId,
      roundIdx: 0,
      challengeId: match.questionIds[0],
      difficulty: 'Easy',
      sql: 'SELECT duplicate;',
      evalResult: { isCorrect: true, status: 'ACCEPTED', runtimeMs: 1.0 },
      nowMs: 1_025_000,
    });
    expect(match.players[0].score).toBe(scoreAfterAccept);

    // Mid-match masking hides Host SQL from Guest while racing
    const maskedForGuest = maskMidMatchSolutions(match, guest.playerId);
    expect(maskedForGuest.roundSubmissions[0][0].sql).toBe('-- Hidden until round ends');

    // Guest solves -> moves to round-over and unlocks SQL showdown
    match = applyHostRefereeSubmission(match, {
      playerId: guest.playerId,
      roundIdx: 0,
      challengeId: match.questionIds[0],
      difficulty: 'Easy',
      sql: 'SELECT guest_answer;',
      evalResult: { isCorrect: true, status: 'ACCEPTED', runtimeMs: 2.5 },
      nowMs: 1_040_000,
    });
    expect(match.phase).toBe('round-over');

    const sorted = getLeaderboardSorted(match.players);
    expect(sorted[0].playerId).toBe(host.playerId);

    // Rematch must pick completely fresh questions!
    const rematch = rematchPvpMatch(match);
    for (const qid of rematch.questionIds) {
      expect(match.questionIds.includes(qid)).toBe(false);
    }
  });

  it('handles ephemeral WebRTC signaling via /api/pvp/signal and rejects oversized or 7th-player overflows', async () => {
    const post = async (payload: unknown) => {
      const req = new NextRequest('http://localhost:3000/api/pvp/signal', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return signalPost(req);
    };

    const r1 = await post({
      action: 'host-announce',
      roomCode: 'T9Z-412',
      peerId: 'host-1',
      displayName: 'Host',
    });
    expect(r1.status).toBe(200);

    // Add 5 guests (total 6 players)
    for (let g = 1; g <= 5; g++) {
      const gr = await post({
        action: 'guest-offer',
        roomCode: 'T9Z-412',
        peerId: `guest-${g}`,
        displayName: `Friend ${g}`,
        sdp: `offer-sdp-${g}`,
      });
      expect(gr.status).toBe(200);
    }

    // 6th guest (7th player) must be rejected cleanly with 409
    const overflow = await post({
      action: 'guest-offer',
      roomCode: 'T9Z-412',
      peerId: 'guest-6',
      displayName: 'Friend 6',
      sdp: 'offer-sdp-6',
    });
    expect(overflow.status).toBe(409);

    // Host posts answer
    const ans = await post({
      action: 'host-answer',
      roomCode: 'T9Z-412',
      targetGuestId: 'guest-1',
      sdp: 'answer-sdp-1',
    });
    expect(ans.status).toBe(200);

    const getReq = new NextRequest('http://localhost:3000/api/pvp/signal?roomCode=T9Z-412');
    const getRes = await signalGet(getReq);
    expect(getRes.status).toBe(200);
    const json = await getRes.json();
    expect(json.room.answersByGuestId['guest-1'].sdp).toBe('answer-sdp-1');
  });
});
