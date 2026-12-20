'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  PvpMatchFormat,
  PvpMatchState,
  PvpBotSkill,
  PvpGhostRunPayload,
  buildDifficultyMixForConfig,
  createPvpMatch,
  rematchPvpMatch,
  joinOrUpdatePlayer,
  beginCountdown,
  startRoundRacing,
  applyHostRefereeSubmission,
  expireCurrentRound,
  getLeaderboardSorted,
  normalizeRoomCode,
  createRivalBotIdentity,
  computeBotSolveDelayMs,
  decodeSignalPayload,
  decodeGhostRunCode,
  encodeGhostRunCode,
} from '../../utils/pvpEngine';
import {
  PvpPlayerIdentity,
  loadPvpIdentity,
  savePvpIdentity,
} from '../../utils/pvpIdentity';
import {
  PvpRoomTransport,
  NatStatus,
  probeWebRtcConnectivity,
  saveMatchCheckpoint,
} from '../../utils/pvpTransport';
import { extractColumnSchemaInfo } from '../../utils/challengePool';
import {
  evaluateChallengeSubmission,
  EvaluationResult,
  warmupChallengeSqlJs,
} from '../../utils/challengeEvaluator';
import { recordChallengeAttempt, recordPvpCompleted } from '../../utils/challengeStatsStore';
import { downloadScorecardPng } from '../../utils/scorecardCanvas';
import { ALL_DOMAINS, SQLChallenge, loadChallengeById } from '../../data/challenges';
import type { Dialect } from '../../engine/parser';
import { QueryEditor } from '../IDE/QueryEditor';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDropdown,
  StudioInput,
} from '../Studio/ui';
import {
  PVP_AVATARS,
  PVP_ACCENT_COLORS,
  PvpAvatarBadge,
} from '../Brand/PvpAvatars';
import {
  SwordsDuelIcon,
  TimerClockIcon,
  TrophyCupIcon,
  BotCircuitIcon,
  DownloadPngIcon,
  TablesArtifactIcon,
  KeyArtifactIcon,
  LinkShareIcon,
  VerifiedSealIcon,
  WifiStatusIcon,
} from '../Brand/ExIcons';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export interface PvpArenaPanelProps {
  initialPvpParam?: string | null;
  initialGhostParam?: string | null;
  onActiveRaceChange?: (isRacing: boolean) => void;
  studioMode?: boolean;
}

export const PvpArenaPanel: React.FC<PvpArenaPanelProps> = ({
  initialPvpParam,
  initialGhostParam,
  onActiveRaceChange,
  studioMode = false,
}) => {
  // Custom player profile
  const [identity, setIdentity] = useState<PvpPlayerIdentity>(() => loadPvpIdentity());

  // Room / Lobby configuration
  const [format, setFormat] = useState<PvpMatchFormat>('score-race');
  const [bestOf, setBestOf] = useState<1 | 3 | 5>(3);
  const [timePerRoundSec, setTimePerRoundSec] = useState<number>(240);
  const [topicDomain, setTopicDomain] = useState<string>('All');
  const [botSkill, setBotSkill] = useState<PvpBotSkill>('pro');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [manualOfferCode, setManualOfferCode] = useState<string>('');
  const [manualAnswerInput, setManualAnswerInput] = useState<string>('');
  const [manualReplyOut, setManualReplyOut] = useState<string>('');
  const [showManualFallback, setShowManualFallback] = useState<boolean>(false);
  const [natStatus, setNatStatus] = useState<NatStatus>('checking');
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);

  // Live Match State
  const [match, setMatch] = useState<PvpMatchState | null>(null);
  const [challengesById, setChallengesById] = useState<Record<number, SQLChallenge>>({});
  const [draftSql, setDraftSql] = useState<string>('-- Write your SQL query here\nSELECT ');
  const [dialect, setDialect] = useState<Dialect>('SQLite');
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);
  const [isDryRun, setIsDryRun] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const transportRef = useRef<PvpRoomTransport | null>(null);
  const matchRef = useRef<PvpMatchState | null>(null);
  const challengesByIdRef = useRef<Record<number, SQLChallenge>>({});
  matchRef.current = match;
  challengesByIdRef.current = challengesById;

  // Notify parent when race starts/ends so library distractions stay hidden
  useEffect(() => {
    const isBusy = Boolean(match && match.phase !== 'lobby');
    onActiveRaceChange?.(isBusy);
  }, [match?.phase, onActiveRaceChange]);

  // Run 4s NAT preflight check on mount
  useEffect(() => {
    probeWebRtcConnectivity().then(setNatStatus);
  }, []);

  // Cleanup transport on unmount
  useEffect(() => {
    return () => {
      transportRef.current?.destroy();
      transportRef.current = null;
    };
  }, []);

  // Load challenge payloads whenever match.questionIds changes
  useEffect(() => {
    if (!match) return;
    let active = true;
    Promise.all(
      match.questionIds.map(async (id) => {
        if (challengesById[id]) return [id, challengesById[id]] as const;
        const c = await loadChallengeById(id);
        return c ? ([id, c] as const) : null;
      })
    ).then((pairs) => {
      if (!active) return;
      const next: Record<number, SQLChallenge> = {};
      for (const p of pairs) {
        if (p) next[p[0]] = p[1];
      }
      if (Object.keys(next).length > 0) {
        setChallengesById((prev) => ({ ...prev, ...next }));
      }
    });
    return () => {
      active = false;
    };
  }, [match?.matchId, match?.questionIds.join(',')]);

  // Reset editor draft when activeRoundIdx changes
  useEffect(() => {
    if (!match || match.phase !== 'racing') return;
    const qid = match.questionIds[match.activeRoundIdx];
    const ch = challengesById[qid];
    setDraftSql(ch?.starterSql || '-- Write your SQL query here\nSELECT ');
    setEvalResult(null);
  }, [match?.matchId, match?.activeRoundIdx, match?.phase]);

  // Record PvP completion stats cleanly
  const recordedMatchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!match || match.phase !== 'match-over') return;
    if (recordedMatchIdRef.current === match.matchId) return;
    recordedMatchIdRef.current = match.matchId;

    const sorted = getLeaderboardSorted(match.players);
    const me = match.players.find((p) => p.playerId === identity.playerId);
    const topScore = sorted[0]?.score || 0;
    const winnersCount = sorted.filter((p) => p.score === topScore).length;
    const won = Boolean(me && me.score === topScore && winnersCount === 1);
    const isDraw = Boolean(me && me.score === topScore && winnersCount > 1);

    recordPvpCompleted({
      matchId: match.matchId,
      roomCode: match.roomCode,
      playedAtIso: new Date().toISOString(),
      format: match.config.format,
      playerCount: match.players.length,
      myScore: me?.score || 0,
      won,
      isDraw,
    });
  }, [match?.phase, match?.matchId]);

  const updateIdentityField = (patch: Partial<PvpPlayerIdentity>) => {
    const saved = savePvpIdentity({ ...identity, ...patch });
    setIdentity(saved);
    if (match && match.phase === 'lobby') {
      if (match.hostPlayerId === saved.playerId) {
        const next = joinOrUpdatePlayer(match, saved, { ready: true });
        setMatch(next);
        transportRef.current?.broadcast({ type: 'state-sync', match: next, sentAtMs: Date.now() });
      } else {
        transportRef.current?.sendToHost({ type: 'identity-update', identity: saved });
      }
    }
  };

  const attachTransport = useCallback(
    (roomCode: string, isHost: boolean) => {
      transportRef.current?.destroy();
      const transport = new PvpRoomTransport(roomCode, identity, isHost, {
        onConnectionIssue: (msg) => setConnectionNotice(msg),
        onWireMessage: (msg) => {
          const cur = matchRef.current;
          if (!cur) {
            if (!isHost && msg.type === 'state-sync') {
              setMatch(msg.match);
              saveMatchCheckpoint(msg.match);
            }
            return;
          }

          if (isHost) {
            if (msg.type === 'join-request' || msg.type === 'identity-update') {
              const updated = joinOrUpdatePlayer(cur, msg.identity);
              setMatch(updated);
              saveMatchCheckpoint(updated);
              transportRef.current?.broadcast({ type: 'state-sync', match: updated, sentAtMs: Date.now() });
            } else if (msg.type === 'ready-toggle') {
              const updated = {
                ...cur,
                players: cur.players.map((p) =>
                  p.playerId === msg.playerId ? { ...p, ready: msg.ready } : p
                ),
              };
              setMatch(updated);
              transportRef.current?.broadcast({ type: 'state-sync', match: updated, sentAtMs: Date.now() });
            } else if (msg.type === 'submit-round') {
              const ch = challengesByIdRef.current[msg.challengeId];
              const judged = applyHostRefereeSubmission(cur, {
                playerId: msg.playerId,
                roundIdx: msg.roundIdx,
                challengeId: msg.challengeId,
                difficulty: ch?.difficulty || 'Medium',
                sql: msg.sql,
                evalResult: msg.evalResult,
              });
              setMatch(judged);
              saveMatchCheckpoint(judged);
              transportRef.current?.broadcast({ type: 'state-sync', match: judged, sentAtMs: Date.now() });
            }
          } else if (msg.type === 'state-sync') {
            setMatch(msg.match);
            saveMatchCheckpoint(msg.match);
          }
        },
      });
      transportRef.current = transport;
      return transport;
    },
    [identity, challengesById]
  );

  // Hydrate initial ?pvp= or ?ghost= invite automatically
  const handledUrlInviteRef = useRef(false);
  useEffect(() => {
    if (handledUrlInviteRef.current) return;
    if (initialPvpParam) {
      handledUrlInviteRef.current = true;
      const cleaned = initialPvpParam.trim();
      if (/^[A-Z0-9]{3}-?[A-Z0-9]{3}$/i.test(cleaned)) {
        setJoinCodeInput(normalizeRoomCode(cleaned));
      } else {
        decodeSignalPayload(cleaned).then((sig) => {
          if (sig?.roomCode) {
            setJoinCodeInput(normalizeRoomCode(sig.roomCode));
            setManualOfferCode(cleaned);
            setShowManualFallback(true);
          }
        });
      }
    } else if (initialGhostParam) {
      handledUrlInviteRef.current = true;
      decodeGhostRunCode(initialGhostParam).then((ghost) => {
        if (ghost) startGhostDuel(ghost);
      });
    }
  }, [initialPvpParam, initialGhostParam]);

  // Countdown + Racing timers (Host authoritative)
  useEffect(() => {
    if (!match) return;
    const isHost = match.hostPlayerId === identity.playerId;

    if (match.phase === 'countdown') {
      warmupChallengeSqlJs().catch(() => {});
      const timer = setInterval(() => {
        const remMs = match.countdownEndsAtEpochMs - Date.now();
        setCountdownNum(Math.max(1, Math.ceil(remMs / 1000)));
        if (remMs <= 0 && isHost) {
          const started = startRoundRacing(match, match.activeRoundIdx, Date.now());
          setMatch(started);
          saveMatchCheckpoint(started);
          transportRef.current?.stopRelayPolling();
          transportRef.current?.broadcast({ type: 'state-sync', match: started, sentAtMs: Date.now() });
        }
      }, 150);
      return () => clearInterval(timer);
    }

    if (match.phase === 'racing') {
      const timer = setInterval(() => {
        const rem = Math.max(0, Math.ceil((match.roundEndsAtEpochMs - Date.now()) / 1000));
        setSecondsLeft(rem);
        if (rem <= 0 && isHost) {
          const expired = expireCurrentRound(match);
          setMatch(expired);
          saveMatchCheckpoint(expired);
          transportRef.current?.broadcast({ type: 'state-sync', match: expired, sentAtMs: Date.now() });
        }
      }, 250);
      return () => clearInterval(timer);
    }
  }, [match?.phase, match?.activeRoundIdx, match?.matchId, identity.playerId]);

  // Simulated Rival Bot timer when battling solo bot
  useEffect(() => {
    if (!match || match.phase !== 'racing') return;
    if (match.hostPlayerId !== identity.playerId) return;
    const botPlayer = match.players.find((p) => p.isBot && p.currentRoundStatus === 'coding');
    if (!botPlayer) return;

    const qid = match.questionIds[match.activeRoundIdx];
    const ch = challengesById[qid];
    if (!ch) return;

    const delayMs = computeBotSolveDelayMs(ch.difficulty, botPlayer.botSkill || 'pro');
    const timer = setTimeout(() => {
      const latest = matchRef.current;
      if (!latest || latest.phase !== 'racing' || latest.activeRoundIdx !== match.activeRoundIdx) return;
      const judged = applyHostRefereeSubmission(latest, {
        playerId: botPlayer.playerId,
        roundIdx: latest.activeRoundIdx,
        challengeId: ch.id,
        difficulty: ch.difficulty,
        sql: ch.solutionSql,
        evalResult: { isCorrect: true, status: 'ACCEPTED', runtimeMs: 3.4 },
      });
      setMatch(judged);
      saveMatchCheckpoint(judged);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [match?.phase, match?.activeRoundIdx, match?.matchId, challengesById, identity.playerId]);

  const handleCreateCustomRoom = async (withBot: boolean) => {
    setConnectionNotice(null);
    const created = createPvpMatch(identity, {
      format,
      bestOf,
      difficultyMix: buildDifficultyMixForConfig(format, bestOf),
      timePerRoundSec,
      topicDomain,
    });

    if (withBot) {
      const bot = createRivalBotIdentity(botSkill);
      const withBotMatch = joinOrUpdatePlayer(created, bot.identity, {
        isBot: true,
        botSkill: bot.skill,
        ready: true,
      });
      setMatch(withBotMatch);
      const started = beginCountdown(withBotMatch, Date.now());
      setMatch(started);
      return;
    }

    setMatch(created);
    saveMatchCheckpoint(created);
    const transport = attachTransport(created.roomCode, true);
    await transport.startHostRelay();
    const offer = await transport.generateManualHostOfferCode(created.config, created.questionIds);
    if (offer) setManualOfferCode(offer);
  };

  const handleJoinRoomByCode = async () => {
    const code = normalizeRoomCode(joinCodeInput);
    if (code.length < 7) {
      setConnectionNotice('Enter a 6-character room code (e.g. XNH-492).');
      return;
    }
    setConnectionNotice(null);
    const transport = attachTransport(code, false);
    // Emit via BroadcastChannel immediately for same-browser multi-tab + also announce via WebRTC relay
    transport.sendToHost({ type: 'join-request', identity });
    await transport.createGuestOfferCode(true);
    setConnectionNotice(`Joined signaling for ${code} — waiting for Host state sync...`);
  };

  const startGhostDuel = (ghost: PvpGhostRunPayload) => {
    const base = createPvpMatch(
      identity,
      {
        format: ghost.format,
        bestOf: (ghost.questionIds.length === 1 ? 1 : ghost.questionIds.length === 5 ? 5 : 3) as 1 | 3 | 5,
        difficultyMix: ['Medium'],
        timePerRoundSec: 240,
      },
      []
    );
    base.questionIds = ghost.questionIds;
    const ghostPlayerId = `ghost-${ghost.senderName}`;
    let withGhost = joinOrUpdatePlayer(
      base,
      {
        playerId: ghostPlayerId,
        displayName: `${ghost.senderName} (Ghost)`,
        avatarId: ghost.avatarId,
        accentColor: ghost.accentColor,
      },
      { ready: true }
    );
    const totalGhostScore = ghost.submissions.reduce((s, x) => s + x.scoreAwarded, 0);
    withGhost = {
      ...withGhost,
      players: withGhost.players.map((p) =>
        p.playerId === ghostPlayerId
          ? {
              ...p,
              score: totalGhostScore,
              solvedCount: ghost.submissions.length,
              currentRoundStatus: 'accepted',
            }
          : p
      ),
    };
    setMatch(beginCountdown(withGhost, Date.now()));
  };

  const handleStartRoomMatch = () => {
    if (!match || match.hostPlayerId !== identity.playerId) return;
    const started = beginCountdown(match, Date.now());
    setMatch(started);
    saveMatchCheckpoint(started);
    transportRef.current?.stopRelayPolling();
    transportRef.current?.broadcast({ type: 'state-sync', match: started, sentAtMs: Date.now() });
  };

  const handleRunSql = async (isSubmit: boolean) => {
    if (!match || match.phase !== 'racing') return;
    const qid = match.questionIds[match.activeRoundIdx];
    const ch = challengesById[qid];
    if (!ch) return;

    setIsRunning(true);
    setIsDryRun(!isSubmit);
    try {
      const res = await evaluateChallengeSubmission(ch, draftSql, dialect);
      setEvalResult(res);
      if (!isSubmit) return;

      recordChallengeAttempt({
        challengeId: qid,
        domain: ch.domain,
        difficulty: ch.difficulty,
        solved: res.isCorrect,
        runtimeMs: res.isCorrect ? Math.round(res.runtimeMs) : undefined,
      });

      if (match.hostPlayerId === identity.playerId) {
        const judged = applyHostRefereeSubmission(match, {
          playerId: identity.playerId,
          roundIdx: match.activeRoundIdx,
          challengeId: qid,
          difficulty: ch.difficulty,
          sql: draftSql,
          evalResult: res,
        });
        setMatch(judged);
        saveMatchCheckpoint(judged);
        transportRef.current?.broadcast({ type: 'state-sync', match: judged, sentAtMs: Date.now() });
      } else {
        transportRef.current?.sendToHost({
          type: 'submit-round',
          playerId: identity.playerId,
          roundIdx: match.activeRoundIdx,
          challengeId: qid,
          sql: draftSql,
          evalResult: {
            isCorrect: res.isCorrect,
            status: res.status,
            runtimeMs: res.runtimeMs,
          },
        });
      }
    } finally {
      setIsRunning(false);
    }
  };

  const copyShareUrl = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(null), 2200);
  };

  // =========================================================================
  // SUB-VIEW 1: SETUP / LOBBY (Name + Avatar Picker + Room Creation/Join)
  // =========================================================================
  if (!match || match.phase === 'lobby') {
    const isHost = !match || match.hostPlayerId === identity.playerId;

    if (studioMode) {
      return (
        <div style={{ flex: 1, overflowY: 'auto', padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: 1180, width: '100%', margin: '0 auto' }}>
          {/* Fighter Identity Card */}
          <StudioCard style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '18px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <PvpAvatarBadge avatarId={identity.avatarId} accentColor={identity.accentColor} size={50} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ex-text-muted)' }}>
                    Arena Profile
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <StudioInput
                      data-testid="pvp-name-input"
                      value={identity.displayName}
                      maxLength={24}
                      placeholder="Enter display name…"
                      onChange={(e) => updateIdentityField({ displayName: e.target.value })}
                      style={{ width: 220, fontWeight: 600 }}
                    />
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      {PVP_ACCENT_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          title={`Accent color ${hex}`}
                          onClick={() => updateIdentityField({ accentColor: hex })}
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            background: hex,
                            cursor: 'pointer',
                            border: identity.accentColor === hex ? '2px solid var(--ex-bg-canvas)' : '1px solid transparent',
                            boxShadow: identity.accentColor === hex ? `0 0 0 2px ${hex}` : 'none',
                            transition: 'transform 120ms ease',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <StudioBadge tone={natStatus === 'p2p-ready' ? 'success' : 'warning'}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <WifiStatusIcon size={12} color="currentColor" />
                  <span>
                    {natStatus === 'checking'
                      ? 'Checking WebRTC…'
                      : natStatus === 'p2p-ready'
                        ? 'P2P Direct Ready'
                        : 'Relay / Manual Mode'}
                  </span>
                </span>
              </StudioBadge>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px' }}>
              {PVP_AVATARS.map((av) => {
                const selected = identity.avatarId === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    data-testid={`pvp-avatar-${av.id}`}
                    onClick={() => updateIdentityField({ avatarId: av.id })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      background: selected ? 'var(--ex-bg-selected)' : 'var(--ex-bg-sidebar)',
                      border: `1px solid ${selected ? identity.accentColor : 'var(--ex-border-subtle)'}`,
                      color: selected ? 'var(--ex-text-primary)' : 'var(--ex-text-secondary)',
                      fontSize: '12px',
                      fontWeight: selected ? 600 : 500,
                      textAlign: 'left',
                      transition: 'background 120ms ease, border-color 120ms ease',
                    }}
                  >
                    <PvpAvatarBadge avatarId={av.id} accentColor={identity.accentColor} size={24} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{av.label}</span>
                  </button>
                );
              })}
            </div>
          </StudioCard>

          {match ? (
            <StudioCard style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ex-text-muted)' }}>
                    Room Ready
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                    <span style={{ fontSize: '24px', fontWeight: 700, fontFamily: 'var(--ex-font-mono)', letterSpacing: '0.08em', color: 'var(--ex-text-primary)' }}>
                      {match.roomCode}
                    </span>
                    <StudioButton
                      size="sm"
                      variant="secondary"
                      onClick={() => copyShareUrl(`${window.location.origin}/?pvp=${match.roomCode}`, 'Invite link copied')}
                    >
                      {copiedMsg || 'Copy Invite URL'}
                    </StudioButton>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {isHost && (
                    <StudioButton variant="primary" data-testid="btn-start-pvp-room" onClick={handleStartRoomMatch}>
                      Start Match ({match.players.length})
                    </StudioButton>
                  )}
                  <StudioButton variant="secondary" onClick={() => { transportRef.current?.destroy(); setMatch(null); }}>
                    Leave Room
                  </StudioButton>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '10px' }}>
                {match.players.map((p) => (
                  <div
                    key={p.playerId}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: 'var(--ex-bg-sidebar)',
                      border: '1px solid var(--ex-border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    <PvpAvatarBadge avatarId={p.avatarId} accentColor={p.accentColor} size={32} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ex-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.displayName}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--ex-text-muted)' }}>
                        {p.isHost ? 'Host Referee' : p.ready ? 'Ready' : 'Joined'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </StudioCard>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 0.85fr)', gap: '16px', alignItems: 'start' }}>
              <StudioCard style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'visible' }}>
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--ex-text-primary)' }}>Create Custom Match</div>
                  <div style={{ fontSize: '12px', color: 'var(--ex-text-muted)', marginTop: '2px' }}>
                    Host a zero-server head-to-head room or race against an adaptive SQL bot.
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ex-text-muted)' }}>Match Format</span>
                    <StudioDropdown<PvpMatchFormat>
                      value={format}
                      onChange={setFormat}
                      ariaLabel="Match format"
                      options={[
                        { value: 'score-race', label: 'Score Race', description: 'Points + First Blood bonus' },
                        { value: 'sql-sprint', label: 'SQL Sprint', description: 'First to majority wins' },
                        { value: 'sudden-death', label: 'Sudden Death', description: '1 hard deciding query' },
                      ]}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ex-text-muted)' }}>Rounds</span>
                    <StudioDropdown<1 | 3 | 5>
                      value={bestOf}
                      onChange={setBestOf}
                      ariaLabel="Match rounds"
                      options={[
                        { value: 1, label: 'Best of 1' },
                        { value: 3, label: 'Best of 3', badge: 'Default' },
                        { value: 5, label: 'Best of 5' },
                      ]}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ex-text-muted)' }}>Time / Round</span>
                    <StudioDropdown<number>
                      value={timePerRoundSec}
                      onChange={setTimePerRoundSec}
                      ariaLabel="Time per round"
                      options={[
                        { value: 120, label: '2 min', description: 'Blitz pace' },
                        { value: 240, label: '4 min', description: 'Standard pace' },
                        { value: 360, label: '6 min', description: 'Deep problem solving' },
                      ]}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ex-text-muted)' }}>Topic Pool</span>
                    <StudioDropdown<string>
                      value={topicDomain}
                      onChange={setTopicDomain}
                      ariaLabel="Topic pool"
                      align="right"
                      menuWidth={240}
                      options={ALL_DOMAINS.map((d) => ({ value: d, label: d }))}
                    />
                  </div>
                </div>

                <div style={{ height: 1, background: 'var(--ex-border-subtle)' }} />

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <StudioButton variant="primary" data-testid="btn-host-pvp-room" onClick={() => handleCreateCustomRoom(false)}>
                    Create Friend Room
                  </StudioButton>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <StudioDropdown<PvpBotSkill>
                      compact
                      align="right"
                      value={botSkill}
                      onChange={setBotSkill}
                      ariaLabel="Rival bot difficulty"
                      options={[
                        { value: 'chill', label: 'Chill Bot' },
                        { value: 'pro', label: 'Pro Bot' },
                        { value: 'speedrunner', label: 'Speedrunner' },
                      ]}
                    />
                    <StudioButton variant="secondary" data-testid="btn-pvp-rival-bot" onClick={() => handleCreateCustomRoom(true)}>
                      <BotCircuitIcon size={14} color="currentColor" />
                      <span>Battle Rival Bot</span>
                    </StudioButton>
                  </div>
                </div>
              </StudioCard>

              <StudioCard style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--ex-text-primary)' }}>Join a Friend&apos;s Room</div>
                  <div style={{ fontSize: '12px', color: 'var(--ex-text-muted)', marginTop: '2px', lineHeight: 1.5 }}>
                    Enter the 6-character room code shared by the match host to sync directly over WebRTC.
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <StudioInput
                    data-testid="pvp-join-code-input"
                    value={joinCodeInput}
                    placeholder="e.g. XNH-492"
                    onChange={(e) => setJoinCodeInput(normalizeRoomCode(e.target.value))}
                    style={{ flex: 1, fontFamily: 'var(--ex-font-mono)', fontSize: 14, fontWeight: 600, letterSpacing: '0.06em' }}
                  />
                  <StudioButton variant="secondary" data-testid="btn-join-pvp-room" onClick={handleJoinRoomByCode}>
                    Join
                  </StudioButton>
                </div>

                <StudioButton size="sm" variant="ghost" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => setShowManualFallback((v) => !v)}>
                  {showManualFallback ? 'Hide manual relay code' : 'Strict NAT / firewall? Use manual code'}
                </StudioButton>

                {showManualFallback && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', borderRadius: '8px', background: 'var(--ex-bg-sidebar)', border: '1px solid var(--ex-border-subtle)' }}>
                    <StudioInput
                      value={manualOfferCode}
                      placeholder="Paste host offer code…"
                      onChange={(e) => setManualOfferCode(e.target.value)}
                    />
                    <StudioButton
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const t = attachTransport(joinCodeInput || 'MANUAL', false);
                        const reply = await t.replyToManualHostOffer(manualOfferCode);
                        if (reply) {
                          setManualReplyOut(reply.answerCode);
                          copyShareUrl(reply.answerCode, 'Reply code copied');
                        }
                      }}
                    >
                      Generate Reply Code
                    </StudioButton>
                    {manualReplyOut && <StudioInput readOnly value={manualReplyOut} />}
                  </div>
                )}

                {connectionNotice && (
                  <div style={{ fontSize: '12px', color: 'var(--ex-info)' }}>{connectionNotice}</div>
                )}
              </StudioCard>
            </div>
          )}
        </div>
      );
    }

    return (
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Custom Player Identity Bar (Custom Name + 8 SVG Avatars + Accent Color) */}
        <div className="win95-panel" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <PvpAvatarBadge avatarId={identity.avatarId} accentColor={identity.accentColor} size={42} />
              <div>
                <div style={{ fontSize: '10.5px', opacity: 0.75, fontWeight: 'bold' }}>YOUR ARENA FIGHTER</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px' }}>
                  <input
                    data-testid="pvp-name-input"
                    className="win95-sunken"
                    value={identity.displayName}
                    maxLength={24}
                    placeholder="Enter your custom name..."
                    onChange={(e) => updateIdentityField({ displayName: e.target.value })}
                    style={{ padding: '4px 8px', fontSize: '12px', fontWeight: 700, width: '190px' }}
                  />
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {PVP_ACCENT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        title={`Ring color ${hex}`}
                        onClick={() => updateIdentityField({ accentColor: hex })}
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          background: hex,
                          cursor: 'pointer',
                          border: identity.accentColor === hex ? '2px solid #ffffff' : '1px solid rgba(0,0,0,0.4)',
                          boxShadow: identity.accentColor === hex ? '0 0 0 1.5px #0f172a' : 'none',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(15,23,42,0.08)',
              }}
            >
              <WifiStatusIcon size={13} color={natStatus === 'p2p-ready' ? '#15803d' : '#d97706'} />
              <span>
                {natStatus === 'checking'
                  ? 'Checking P2P WebRTC...'
                  : natStatus === 'p2p-ready'
                  ? 'P2P Direct WebRTC Ready'
                  : 'Same-Browser / Manual Relay Mode'}
              </span>
            </div>
          </div>

          {/* 8 Custom SVG Vector Avatar Picker */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', fontWeight: 'bold', opacity: 0.78 }}>Avatar:</span>
            {PVP_AVATARS.map((av) => {
              const selected = identity.avatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  data-testid={`pvp-avatar-${av.id}`}
                  onClick={() => updateIdentityField({ avatarId: av.id })}
                  title={av.label}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 7px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    background: selected ? 'rgba(37, 99, 235, 0.14)' : 'transparent',
                    border: selected ? `2px solid ${identity.accentColor}` : '1px solid rgba(128,128,128,0.3)',
                    color: 'inherit',
                    fontSize: '10.5px',
                    fontWeight: selected ? 800 : 500,
                  }}
                >
                  <PvpAvatarBadge avatarId={av.id} accentColor={identity.accentColor} size={22} />
                  <span>{av.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Room Waiting Roster vs Room Creator / Joiner */}
        {match ? (
          <div className="win95-panel" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '11px', opacity: 0.75, fontWeight: 'bold' }}>CUSTOM FRIEND ROOM READY</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '2px' }}>
                  <span style={{ fontSize: '20px', fontWeight: 900, fontFamily: 'Consolas, monospace', letterSpacing: '1px' }}>
                    {match.roomCode}
                  </span>
                  <button
                    className="win95-button"
                    style={{ fontSize: '11px', padding: '3px 9px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    onClick={() => {
                      const url = `${window.location.origin}/?pvp=${match.roomCode}`;
                      copyShareUrl(url, 'Invite link copied!');
                    }}
                  >
                    <LinkShareIcon size={12} />
                    <span>{copiedMsg || 'Copy Invite URL'}</span>
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                {isHost && (
                  <button
                    className="win95-button"
                    data-testid="btn-start-pvp-room"
                    onClick={handleStartRoomMatch}
                    style={{ padding: '6px 14px', fontWeight: 800, background: '#15803d', color: '#fff', fontSize: '12px' }}
                  >
                    Start Match ({match.players.length} Player{match.players.length > 1 ? 's' : ''})
                  </button>
                )}
                <button
                  className="win95-button"
                  style={{ padding: '6px 10px', fontSize: '11.5px' }}
                  onClick={() => {
                    transportRef.current?.destroy();
                    setMatch(null);
                  }}
                >
                  Leave Room
                </button>
              </div>
            </div>

            {/* Players Roster Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(160px, 1fr))', gap: '8px' }}>
              {match.players.map((p) => (
                <div
                  key={p.playerId}
                  className="win95-sunken"
                  style={{ padding: '8px 10px', display: 'flex', alignItems: 'center', gap: '8px', borderRadius: '4px' }}
                >
                  <PvpAvatarBadge avatarId={p.avatarId} accentColor={p.accentColor} size={30} />
                  <div style={{ overflow: 'hidden' }}>
                    <div style={{ fontWeight: 800, fontSize: '12px', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {p.displayName}
                    </div>
                    <div style={{ fontSize: '10px', opacity: 0.75 }}>
                      {p.isHost ? 'Host Referee' : p.ready ? 'Ready' : 'Joined'}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Optional 100% Zero-Server Manual SDP Fallback */}
            <div>
              <button
                type="button"
                className="win95-button"
                style={{ fontSize: '10.5px', padding: '2px 8px' }}
                onClick={() => setShowManualFallback((v) => !v)}
              >
                {showManualFallback ? 'Hide Direct 1v1 Manual Signal Fallback' : 'Firewall / Strict NAT? Use Direct 1v1 Manual Code'}
              </button>
              {showManualFallback && (
                <div className="win95-sunken" style={{ marginTop: '8px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px' }}>
                  {isHost ? (
                    <>
                      <div>
                        <strong>Step 1:</strong> Send your Invite Code to your friend:
                        <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                          <input className="win95-sunken" readOnly value={manualOfferCode} style={{ flex: 1, fontSize: '10.5px', padding: '3px 6px' }} />
                          <button className="win95-button" onClick={() => copyShareUrl(manualOfferCode, 'Offer copied!')}>Copy</button>
                        </div>
                      </div>
                      <div>
                        <strong>Step 2:</strong> Paste Friend&apos;s Reply Code:
                        <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                          <input
                            className="win95-sunken"
                            placeholder="Paste friend reply code..."
                            value={manualAnswerInput}
                            onChange={(e) => setManualAnswerInput(e.target.value)}
                            style={{ flex: 1, fontSize: '10.5px', padding: '3px 6px' }}
                          />
                          <button
                            className="win95-button"
                            onClick={async () => {
                              const ok = await transportRef.current?.acceptManualAnswerCode(manualAnswerInput);
                              setConnectionNotice(ok ? 'Direct WebRTC link opened!' : 'Invalid Reply Code.');
                            }}
                          >
                            Connect Peer
                          </button>
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: '12px' }}>
            {/* Create Custom Match Card */}
            <div className="win95-panel" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '13px' }}>
                <SwordsDuelIcon size={15} color="#7c3aed" />
                <span>Create Custom PvP Match</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '11.5px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontWeight: 'bold' }}>
                  Format
                  <select className="win95-sunken" value={format} onChange={(e) => setFormat(e.target.value as PvpMatchFormat)} style={{ padding: '4px' }}>
                    <option value="score-race">Score Race (Points + First Blood)</option>
                    <option value="sql-sprint">SQL Sprint (First to Majority Wins)</option>
                    <option value="sudden-death">Sudden Death (1 Hard Question)</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontWeight: 'bold' }}>
                  Rounds
                  <select
                    className="win95-sunken"
                    value={bestOf}
                    disabled={format === 'sudden-death'}
                    onChange={(e) => setBestOf(Number(e.target.value) as 1 | 3 | 5)}
                    style={{ padding: '4px' }}
                  >
                    <option value={1}>Best of 1</option>
                    <option value={3}>Best of 3 (Recommended)</option>
                    <option value={5}>Best of 5</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontWeight: 'bold' }}>
                  Time / Round
                  <select className="win95-sunken" value={timePerRoundSec} onChange={(e) => setTimePerRoundSec(Number(e.target.value))} style={{ padding: '4px' }}>
                    <option value={120}>2 min (Blitz)</option>
                    <option value={240}>4 min (Standard)</option>
                    <option value={360}>6 min (Deep)</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontWeight: 'bold' }}>
                  Topic Pool
                  <select className="win95-sunken" value={topicDomain} onChange={(e) => setTopicDomain(e.target.value)} style={{ padding: '4px' }}>
                    {ALL_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                <button
                  className="win95-button"
                  data-testid="btn-host-pvp-room"
                  onClick={() => handleCreateCustomRoom(false)}
                  style={{ padding: '7px 14px', fontWeight: 800, background: '#1d4ed8', color: '#fff', fontSize: '12px' }}
                >
                  Create Friend Room
                </button>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <select
                    className="win95-sunken"
                    value={botSkill}
                    onChange={(e) => setBotSkill(e.target.value as PvpBotSkill)}
                    style={{ fontSize: '11px', padding: '5px' }}
                  >
                    <option value="chill">Chill Bot</option>
                    <option value="pro">Pro Bot</option>
                    <option value="speedrunner">Speedrunner Bot</option>
                  </select>
                  <button
                    className="win95-button"
                    data-testid="btn-pvp-rival-bot"
                    onClick={() => handleCreateCustomRoom(true)}
                    style={{
                      padding: '7px 12px',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: '#7c3aed',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  >
                    <BotCircuitIcon size={14} color="#ffffff" />
                    <span>Battle Rival Bot</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Join Friend Room Card */}
            <div className="win95-panel" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontWeight: 800, fontSize: '13px' }}>Join a Friend&apos;s Room</div>
              <div style={{ fontSize: '11.5px', opacity: 0.78 }}>
                Enter the 6-character Room Code shared by the match host, or paste a direct invite code.
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  data-testid="pvp-join-code-input"
                  className="win95-sunken"
                  value={joinCodeInput}
                  placeholder="e.g. XNH-492"
                  onChange={(e) => setJoinCodeInput(normalizeRoomCode(e.target.value))}
                  style={{ flex: 1, padding: '6px 10px', fontFamily: 'Consolas, monospace', fontSize: '14px', fontWeight: 800 }}
                />
                <button
                  className="win95-button"
                  data-testid="btn-join-pvp-room"
                  onClick={handleJoinRoomByCode}
                  style={{ padding: '6px 14px', fontWeight: 800, background: '#047857', color: '#fff' }}
                >
                  Join
                </button>
              </div>

              {showManualFallback && (
                <div className="win95-sunken" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '11px' }}>
                  <strong>Direct Zero-Server Offer Code:</strong>
                  <input
                    className="win95-sunken"
                    value={manualOfferCode}
                    placeholder="Paste Host Offer Code..."
                    onChange={(e) => setManualOfferCode(e.target.value)}
                    style={{ padding: '3px 6px', fontSize: '10.5px' }}
                  />
                  <button
                    className="win95-button"
                    onClick={async () => {
                      const t = attachTransport(joinCodeInput || 'MANUAL', false);
                      const reply = await t.replyToManualHostOffer(manualOfferCode);
                      if (reply) {
                        setManualReplyOut(reply.answerCode);
                        copyShareUrl(reply.answerCode, 'Reply code copied!');
                      }
                    }}
                  >
                    Generate Reply Code
                  </button>
                  {manualReplyOut && (
                    <input className="win95-sunken" readOnly value={manualReplyOut} style={{ fontSize: '10.5px', padding: '3px 6px' }} />
                  )}
                </div>
              )}

              {connectionNotice && (
                <div style={{ fontSize: '11px', color: '#0369a1', fontWeight: 'bold' }}>{connectionNotice}</div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SUB-VIEW 2: 3-2-1 COUNTDOWN (Preloads SQLite WASM quietly)
  // =========================================================================
  if (match.phase === 'countdown') {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '16px',
        }}
      >
        <div style={{ fontSize: '13px', fontWeight: 800, opacity: 0.78, letterSpacing: '1px', textTransform: 'uppercase' }}>
          Round {match.activeRoundIdx + 1} of {match.questionIds.length} · Warming SQL Engine
        </div>
        <div
          data-testid="pvp-countdown-number"
          style={{
            fontSize: '72px',
            fontWeight: 900,
            color: '#2563eb',
            fontFamily: 'Consolas, monospace',
            lineHeight: 1,
          }}
        >
          {countdownNum}
        </div>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          {match.players.map((p) => (
            <div key={p.playerId} className="win95-panel" style={{ padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <PvpAvatarBadge avatarId={p.avatarId} accentColor={p.accentColor} size={26} />
              <span style={{ fontWeight: 700, fontSize: '12px' }}>{p.displayName}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-VIEW 3: ROUND-OVER / MATCH-OVER SHOWDOWN & REMATCH
  // =========================================================================
  if (match.phase === 'round-over' || match.phase === 'match-over') {
    const isHost = match.hostPlayerId === identity.playerId;
    const sorted = getLeaderboardSorted(match.players);
    const roundSubs = match.roundSubmissions[match.activeRoundIdx] || [];
    const currentQid = match.questionIds[match.activeRoundIdx];
    const ch = challengesById[currentQid];
    const me = match.players.find((p) => p.playerId === identity.playerId);

    return (
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="win95-panel" style={{ padding: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <TrophyCupIcon size={24} color="#d97706" />
            <div>
              <div style={{ fontSize: '11px', fontWeight: 'bold', opacity: 0.75 }}>
                {match.phase === 'match-over' ? 'MATCH COMPLETE · FINAL STANDINGS' : `ROUND ${match.activeRoundIdx + 1} COMPLETE`}
              </div>
              <div style={{ fontSize: '17px', fontWeight: 900 }}>
                Winner: {sorted[0]?.displayName} ({sorted[0]?.score} pts)
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {match.phase === 'round-over' && isHost && (
              <button
                className="win95-button"
                onClick={() => {
                  const next = beginCountdown({ ...match, activeRoundIdx: match.activeRoundIdx + 1 }, Date.now());
                  setMatch(next);
                  saveMatchCheckpoint(next);
                  transportRef.current?.broadcast({ type: 'state-sync', match: next, sentAtMs: Date.now() });
                }}
                style={{ padding: '6px 14px', fontWeight: 800, background: '#1d4ed8', color: '#fff' }}
              >
                Next Round ({match.activeRoundIdx + 2}/{match.questionIds.length})
              </button>
            )}

            {match.phase === 'match-over' && (
              <>
                {isHost && (
                  <button
                    className="win95-button"
                    data-testid="btn-pvp-rematch"
                    onClick={() => {
                      const fresh = rematchPvpMatch(match);
                      const started = beginCountdown(fresh, Date.now());
                      setMatch(started);
                      saveMatchCheckpoint(started);
                      transportRef.current?.broadcast({ type: 'state-sync', match: started, sentAtMs: Date.now() });
                    }}
                    style={{ padding: '6px 14px', fontWeight: 800, background: '#15803d', color: '#fff' }}
                  >
                    Rematch (Fresh Questions)
                  </button>
                )}

                <button
                  className="win95-button"
                  onClick={async () => {
                    const ghostSubs = Object.values(match.roundSubmissions)
                      .flat()
                      .filter((s) => s.playerId === identity.playerId);
                    const code = await encodeGhostRunCode({
                      v: 1,
                      senderName: identity.displayName,
                      avatarId: identity.avatarId,
                      accentColor: identity.accentColor,
                      format: match.config.format,
                      questionIds: match.questionIds,
                      submissions: ghostSubs.map((s) => ({
                        roundIdx: s.roundIdx,
                        challengeId: s.challengeId,
                        solveElapsedMs: s.solveElapsedMs,
                        scoreAwarded: s.scoreAwarded,
                        runtimeMs: s.runtimeMs,
                        sql: s.sql,
                      })),
                    });
                    copyShareUrl(`${window.location.origin}/?ghost=${code}`, 'Ghost Duel link copied!');
                  }}
                  style={{ padding: '6px 10px', fontWeight: 'bold' }}
                >
                  {copiedMsg || 'Share Async Ghost Link'}
                </button>

                <button
                  className="win95-button"
                  onClick={() =>
                    downloadScorecardPng(
                      {
                        mode: 'pvp',
                        title: `${match.roomCode} · ${match.config.format.toUpperCase()}`,
                        subtitle: `${match.players.length} Players · Winner: ${sorted[0]?.displayName}`,
                        primaryMetricLabel: 'My Match Score',
                        primaryMetricValue: `${me?.score || 0}`,
                        badgeText: sorted[0]?.playerId === identity.playerId ? '1ST PLACE VICTORY' : `RANK #${sorted.findIndex((p) => p.playerId === identity.playerId) + 1}`,
                        playerName: identity.displayName,
                        rows: sorted.slice(0, 5).map((p, idx) => ({
                          label: `#${idx + 1} ${p.displayName}`,
                          value: `${p.score} pts (${p.solvedCount} solved)`,
                        })),
                      },
                      `exnihilo-pvp-${match.roomCode}.png`
                    )
                  }
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 10px', fontWeight: 'bold' }}
                >
                  <DownloadPngIcon size={13} />
                  <span>Save PNG</span>
                </button>
              </>
            )}

            <button
              className="win95-button"
              onClick={() => {
                transportRef.current?.destroy();
                setMatch(null);
              }}
              style={{ padding: '6px 10px' }}
            >
              Exit to Lobby
            </button>
          </div>
        </div>

        {/* Standings Row */}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(sorted.length, 3)}, 1fr)`, gap: '10px' }}>
          {sorted.map((p, idx) => (
            <div key={p.playerId} className="win95-sunken" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontWeight: 900, fontSize: '14px', width: '20px' }}>#{idx + 1}</span>
                <PvpAvatarBadge avatarId={p.avatarId} accentColor={p.accentColor} size={32} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: '12.5px' }}>{p.displayName}</div>
                  <div style={{ fontSize: '10.5px', opacity: 0.78 }}>
                    {p.solvedCount} solved · {p.firstBloodCount} first-blood
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#2563eb' }}>{p.score}</div>
            </div>
          ))}
        </div>

        {/* All-Player Side-by-Side SQL Showdown */}
        <div className="win95-panel" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontWeight: 800, fontSize: '12.5px' }}>
            Round {match.activeRoundIdx + 1} SQL Showdown {ch ? `— #${ch.id} ${ch.title}` : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
            {roundSubs.map((sub) => (
              <div key={sub.playerId} className="win95-sunken" style={{ padding: '8px', borderRadius: '4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '11.5px' }}>
                    <PvpAvatarBadge avatarId={sub.avatarId} accentColor={sub.accentColor} size={22} />
                    <span>{sub.displayName}</span>
                  </span>
                  <span style={{ fontSize: '10.5px', fontWeight: 'bold', color: '#15803d' }}>
                    +{sub.scoreAwarded} ({(sub.solveElapsedMs / 1000).toFixed(1)}s)
                  </span>
                </div>
                <pre style={{ margin: 0, padding: '8px', background: '#0f172a', color: '#e2e8f0', fontSize: '11px', overflowX: 'auto', borderRadius: '3px' }}>
                  {sub.sql}
                </pre>
              </div>
            ))}
            {ch && (
              <div className="win95-sunken" style={{ padding: '8px', borderRadius: '4px' }}>
                <div style={{ fontWeight: 800, fontSize: '11.5px', marginBottom: '6px', color: '#0369a1' }}>
                  Canonical Solution
                </div>
                <pre style={{ margin: 0, padding: '8px', background: '#0f172a', color: '#86efac', fontSize: '11px', overflowX: 'auto', borderRadius: '3px' }}>
                  {ch.solutionSql}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-VIEW 4: ACTIVE MATCH — BREATHABLE 3-BAND TOP-TO-BOTTOM ARENA
  // Band 1: Players (Name, Avatar, Score, Status) + Timer
  // Band 2: Question Prompt + Columns Info Badges Only (no giant table dumps)
  // Band 3: Tall Code Editor + Test / Submit + Concise Diff Output
  // =========================================================================
  const activeQid = match.questionIds[match.activeRoundIdx];
  const activeChallenge = challengesById[activeQid] || null;
  const schemaCardInfo = activeChallenge ? extractColumnSchemaInfo(activeChallenge) : null;
  const myState = match.players.find((p) => p.playerId === identity.playerId);

  return (
    <div data-testid="pvp-live-match-screen" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', gap: '6px', padding: '6px' }}>
      {/* BAND 1: TOP SCOREBOARD BAR (Player Avatars, Names, Live Scores & Timer) */}
      <div
        data-testid="pvp-band-1-scoreboard"
        className="win95-panel"
        style={{
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: 1 }}>
          {match.players.map((p) => (
            <div
              key={p.playerId}
              className="win95-sunken"
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                border: p.playerId === identity.playerId ? `2px solid ${p.accentColor}` : undefined,
              }}
            >
              <PvpAvatarBadge avatarId={p.avatarId} accentColor={p.accentColor} size={30} />
              <div style={{ lineHeight: 1.2 }}>
                <div style={{ fontWeight: 800, fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span>{p.displayName}</span>
                  {p.currentRoundStatus === 'accepted' && <VerifiedSealIcon size={12} color="#15803d" />}
                </div>
                <div style={{ fontSize: '10.5px', opacity: 0.85, fontFamily: 'Consolas, monospace' }}>
                  <strong>{p.score}</strong> pts ·{' '}
                  <span style={{ color: p.currentRoundStatus === 'accepted' ? '#15803d' : '#0369a1' }}>
                    {p.currentRoundStatus === 'accepted' ? 'Accepted' : 'Coding'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 800, opacity: 0.85 }}>
            Round {match.activeRoundIdx + 1} / {match.questionIds.length}
          </div>
          <div
            data-testid="pvp-round-timer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 10px',
              borderRadius: '5px',
              fontFamily: 'Consolas, monospace',
              fontWeight: 900,
              fontSize: '14px',
              background: secondsLeft <= 30 ? '#991b1b' : '#0f172a',
              color: secondsLeft <= 30 ? '#fecaca' : '#38bdf8',
            }}
          >
            <TimerClockIcon size={14} color="currentColor" />
            <span>{formatClock(secondsLeft)}</span>
          </div>
        </div>
      </div>

      {/* BAND 2: CLEAN QUESTION & COLUMN SCHEMA CARD (No congested sidebars or giant dumps) */}
      <div
        data-testid="pvp-band-2-question"
        className="win95-sunken"
        style={{
          padding: '10px 14px',
          display: 'grid',
          gridTemplateColumns: '1.15fr 0.85fr',
          gap: '14px',
          maxHeight: '220px',
          overflowY: 'auto',
          flexShrink: 0,
        }}
      >
        <div>
          {activeChallenge ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
                <span style={{ fontWeight: 900, fontSize: '13.5px' }}>
                  #{activeChallenge.id}. {activeChallenge.title}
                </span>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 'bold',
                    padding: '1px 6px',
                    borderRadius: '3px',
                    background: '#e2e8f0',
                    color: '#0f172a',
                  }}
                >
                  {activeChallenge.difficulty}
                </span>
              </div>
              <div style={{ fontSize: '12px', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                {activeChallenge.description}
              </div>
            </>
          ) : (
            <div>Loading challenge #{activeQid}...</div>
          )}
        </div>

        {/* Columns & Contract Info Only */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderLeft: '1px solid rgba(128,128,128,0.25)', paddingLeft: '12px' }}>
          {schemaCardInfo?.tables.map((t) => (
            <div key={t.tableName}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 800, fontSize: '11.5px', marginBottom: '4px' }}>
                <TablesArtifactIcon size={12} />
                <code>Table: {t.tableName}</code>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {t.columns.map((c) => (
                  <span
                    key={c.name}
                    className="win95-panel"
                    style={{
                      padding: '2px 6px',
                      fontSize: '10.5px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontFamily: 'Consolas, monospace',
                    }}
                  >
                    {c.constraints.length > 0 && <KeyArtifactIcon size={10} color="#d97706" />}
                    <strong>{c.name}</strong>
                    <span style={{ opacity: 0.72 }}>{c.type}</span>
                    {c.constraints.length > 0 && (
                      <span style={{ fontSize: '9px', color: '#0369a1', fontWeight: 'bold' }}>[{c.constraints.join(',')}]</span>
                    )}
                    {c.formatExamples.length > 0 && (
                      <span style={{ fontSize: '9.5px', opacity: 0.72 }}>e.g. &apos;{c.formatExamples[0]}&apos;</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {schemaCardInfo && (
            <div style={{ fontSize: '11px', marginTop: 'auto', padding: '5px 7px', borderRadius: '3px', background: 'rgba(37,99,235,0.08)' }}>
              <strong>Return Columns:</strong> <code>{schemaCardInfo.outputColumns.join(', ')}</code>
              {schemaCardInfo.requireOrder ? ' · Ordered output required' : ''}
            </div>
          )}
        </div>
      </div>

      {/* BAND 3: PRIVATE CODE EDITOR & TEST / SUBMIT CONSOLE */}
      <div data-testid="pvp-band-3-editor" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px', overflow: 'hidden', minHeight: '220px' }}>
        <div className="win95-panel" style={{ padding: '5px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <select
              className="win95-sunken"
              value={dialect}
              onChange={(e) => setDialect(e.target.value as Dialect)}
              style={{ fontSize: '11px', padding: '2px 6px' }}
            >
              <option value="SQLite">SQLite (Exact)</option>
              <option value="MySQL">MySQL</option>
              <option value="PostgreSQL">PostgreSQL</option>
              <option value="SSMS">SSMS (T-SQL)</option>
            </select>
            {myState?.currentRoundStatus === 'accepted' && (
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#15803d' }}>
                Accepted! Waiting for remaining players...
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              className="win95-button"
              disabled={isRunning || !activeChallenge}
              onClick={() => handleRunSql(false)}
              style={{ fontSize: '11.5px', padding: '4px 12px' }}
            >
              Test Query
            </button>
            <button
              className="win95-button"
              data-testid="btn-pvp-submit-answer"
              disabled={isRunning || !activeChallenge || myState?.currentRoundStatus === 'accepted'}
              onClick={() => handleRunSql(true)}
              style={{ fontSize: '12px', padding: '4px 14px', fontWeight: 800, background: '#15803d', color: '#fff' }}
            >
              {isRunning ? 'Grading...' : 'Submit Answer (Ctrl+Enter)'}
            </button>
          </div>
        </div>

        <div className="win95-sunken" style={{ flex: 1, overflow: 'hidden' }}>
          <QueryEditor
            value={draftSql}
            onChange={setDraftSql}
            onRun={() => handleRunSql(true)}
            dialect={dialect}
          />
        </div>

        {evalResult && (
          <div className="win95-panel" style={{ maxHeight: '140px', overflowY: 'auto', padding: '6px 10px', fontSize: '11px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span style={{ fontWeight: 800, color: evalResult.isCorrect ? '#15803d' : '#b91c1c' }}>
                {isDryRun ? '[Dry Test] ' : ''}
                {evalResult.status} ({evalResult.runtimeMs.toFixed(1)} ms)
              </span>
              {evalResult.errorMessage && <span style={{ color: '#b91c1c' }}>{evalResult.errorMessage}</span>}
            </div>
            {evalResult.userResult && evalResult.userResult.columns.length > 0 && (
              <table className="win95-grid" style={{ width: '100%', fontSize: '10.5px' }}>
                <thead>
                  <tr>
                    {evalResult.userResult.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {evalResult.userResult.rows.slice(0, 5).map((r, rIdx) => (
                    <tr key={rIdx}>
                      {r.map((cell, cIdx) => (
                        <td key={cIdx}>{cell === null ? 'NULL' : String(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
