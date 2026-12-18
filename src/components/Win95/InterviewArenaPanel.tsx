'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  INTERVIEW_PRESETS,
  InterviewPresetConfig,
  InterviewSessionState,
  InterviewDebriefReport,
  createInterviewSession,
  loadActiveInterviewSession,
  saveInterviewSession,
  remainingInterviewSeconds,
  calculateInterviewDebrief,
  finalizeInterviewSession,
} from '../../utils/interviewEngine';
import {
  loadChallengeStats,
  recordChallengeAttempt,
  computeDomainRadarStats,
  exportStatsBackupJson,
  importStatsBackupJson,
  ChallengeStatsProfileV2,
} from '../../utils/challengeStatsStore';
import { extractColumnSchemaInfo } from '../../utils/challengePool';
import {
  evaluateChallengeSubmission,
  EvaluationResult,
  warmupChallengeSqlJs,
} from '../../utils/challengeEvaluator';
import { downloadScorecardPng } from '../../utils/scorecardCanvas';
import {
  ALL_COMPANY_TAGS,
  ALL_DOMAINS,
  ChallengeDifficulty,
  ChallengeDomain,
  SQLChallenge,
  loadChallengeById,
} from '../../data/challenges';
import type { Dialect } from '../../engine/parser';
import { QueryEditor } from '../IDE/QueryEditor';
import {
  TimerClockIcon,
  TrophyCupIcon,
  FlagPinIcon,
  VerifiedSealIcon,
  AlertHexIcon,
  DownloadPngIcon,
  TablesArtifactIcon,
  KeyArtifactIcon,
} from '../Brand/ExIcons';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export interface InterviewArenaPanelProps {
  onPracticeDomain?: (domain: ChallengeDomain) => void;
}

export const InterviewArenaPanel: React.FC<InterviewArenaPanelProps> = ({ onPracticeDomain }) => {
  const [session, setSession] = useState<InterviewSessionState | null>(null);
  const [challengesById, setChallengesById] = useState<Record<number, SQLChallenge>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [debrief, setDebrief] = useState<InterviewDebriefReport | null>(null);
  const [dialect, setDialect] = useState<Dialect>('SQLite');
  const [leftSubTab, setLeftSubTab] = useState<'problem' | 'columns' | 'output'>('problem');
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);
  const [dryRunResult, setDryRunResult] = useState<EvaluationResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);

  // Setup state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('fast-screen');
  const [companyTag, setCompanyTag] = useState<string>('Meta');
  const [customMinutes, setCustomMinutes] = useState<number>(35);
  const [customCount, setCustomCount] = useState<number>(3);
  const [customDomain, setCustomDomain] = useState<string>('All');
  const [strictMode, setStrictMode] = useState<boolean>(true);
  const [reviewExpandedId, setReviewExpandedId] = useState<number | null>(null);

  // Hydrate interrupted session across page refresh + preload WASM
  useEffect(() => {
    warmupChallengeSqlJs().catch(() => {});
    const existing = loadActiveInterviewSession();
    if (existing) {
      setSession(existing);
      if (existing.isCompleted) {
        setDebrief(calculateInterviewDebrief(existing));
      } else {
        setSecondsLeft(remainingInterviewSeconds(existing));
      }
    }
  }, []);

  // Lazy load challenge payloads for active session IDs
  useEffect(() => {
    if (!session) return;
    let active = true;
    Promise.all(
      session.questionIds.map(async (id) => {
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
  }, [session?.sessionId]);

  // Accurate deadline ticker (auto-submits cleanly when deadline expires)
  useEffect(() => {
    if (!session || session.isCompleted) return;
    const tick = () => {
      const rem = remainingInterviewSeconds(session);
      setSecondsLeft(rem);
      if (rem <= 0) {
        const fin = finalizeInterviewSession(session);
        setSession(fin.session);
        setDebrief(fin.report);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [session]);

  const activeQuestionId = session ? session.questionIds[session.activeIdx] : null;
  const activeChallenge = activeQuestionId ? challengesById[activeQuestionId] || null : null;
  const schemaCardInfo = useMemo(
    () => (activeChallenge ? extractColumnSchemaInfo(activeChallenge) : null),
    [activeChallenge]
  );

  const startInterview = () => {
    let config: InterviewPresetConfig;
    if (selectedPresetId === 'custom') {
      const diffs: ChallengeDifficulty[] = Array.from({ length: customCount }, (_, idx) =>
        idx === 0 ? 'Easy' : idx === customCount - 1 && customCount >= 3 ? 'Hard' : 'Medium'
      );
      config = {
        id: 'custom',
        label: customDomain === 'All' ? 'Custom SQL Drill' : `Drill: ${customDomain.split(' ')[0]}`,
        subtitle: `${customMinutes} min · ${customCount} Questions`,
        durationSec: customMinutes * 60,
        questionCount: customCount,
        difficulties: diffs,
        domains: customDomain === 'All' ? undefined : [customDomain],
        strictMode,
      };
    } else {
      const preset = INTERVIEW_PRESETS.find((p) => p.id === selectedPresetId) || INTERVIEW_PRESETS[0];
      config = {
        ...preset,
        companyTag: preset.id === 'company-focus' ? companyTag : preset.companyTag,
        strictMode,
      };
    }

    const newSession = createInterviewSession(config);
    setSession(newSession);
    setDebrief(null);
    setEvalResult(null);
    setDryRunResult(null);
    setSecondsLeft(remainingInterviewSeconds(newSession));
    setLeftSubTab('problem');
  };

  const updateDraftSql = useCallback(
    (sql: string) => {
      setSession((prev) => {
        if (!prev) return prev;
        const qid = prev.questionIds[prev.activeIdx];
        const next: InterviewSessionState = {
          ...prev,
          draftSqlById: { ...prev.draftSqlById, [qid]: sql },
        };
        saveInterviewSession(next);
        return next;
      });
    },
    []
  );

  const toggleFlag = () => {
    if (!session || !activeQuestionId) return;
    const isFlagged = session.flaggedIds.includes(activeQuestionId);
    const next: InterviewSessionState = {
      ...session,
      flaggedIds: isFlagged
        ? session.flaggedIds.filter((id) => id !== activeQuestionId)
        : [...session.flaggedIds, activeQuestionId],
    };
    setSession(next);
    saveInterviewSession(next);
  };

  const runEvaluation = async (isSubmit: boolean) => {
    if (!session || !activeChallenge || !activeQuestionId) return;
    const sql =
      session.draftSqlById[activeQuestionId] ??
      activeChallenge.starterSql ??
      '-- Write your SQL query here\nSELECT ';
    setIsEvaluating(true);
    try {
      const res = await evaluateChallengeSubmission(activeChallenge, sql, dialect);
      if (!isSubmit) {
        setDryRunResult(res);
        setEvalResult(null);
        return;
      }

      setEvalResult(res);
      setDryRunResult(null);

      const prevRound = session.roundStates[activeQuestionId] || {
        challengeId: activeQuestionId,
        solved: false,
        attempts: 0,
        elapsedSolveMs: null,
        lastRuntimeMs: null,
        lastStatus: null,
      };
      const elapsedNow = Date.now() - session.startedAtEpochMs;
      const nowSolved = prevRound.solved || res.isCorrect;

      recordChallengeAttempt({
        challengeId: activeQuestionId,
        domain: activeChallenge.domain,
        difficulty: activeChallenge.difficulty,
        solved: res.isCorrect,
        runtimeMs: res.isCorrect ? Math.round(res.runtimeMs) : undefined,
      });

      const nextSession: InterviewSessionState = {
        ...session,
        roundStates: {
          ...session.roundStates,
          [activeQuestionId]: {
            ...prevRound,
            attempts: prevRound.attempts + 1,
            solved: nowSolved,
            elapsedSolveMs: prevRound.elapsedSolveMs ?? (res.isCorrect ? elapsedNow : null),
            lastRuntimeMs: Math.round(res.runtimeMs),
            lastStatus: res.status,
          },
        },
      };
      setSession(nextSession);
      saveInterviewSession(nextSession);
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleFinishNow = () => {
    if (!session) return;
    const fin = finalizeInterviewSession(session);
    setSession(fin.session);
    setDebrief(fin.report);
  };

  const handleDiscardOrReset = () => {
    saveInterviewSession(null);
    setSession(null);
    setDebrief(null);
    setEvalResult(null);
    setDryRunResult(null);
  };

  // =========================================================================
  // VIEW 1: HIRING DEBRIEF REPORT
  // =========================================================================
  if (session && debrief) {
    const bandColor =
      debrief.band === 'Strong Hire'
        ? '#15803d'
        : debrief.band === 'Hire'
        ? '#0369a1'
        : debrief.band === 'Lean / Borderline'
        ? '#b45309'
        : '#b91c1c';

    return (
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div
          className="win95-panel"
          style={{
            padding: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', opacity: 0.75, fontWeight: 'bold', textTransform: 'uppercase' }}>
              Interview Complete · {session.presetLabel}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
              <TrophyCupIcon size={22} color={bandColor} />
              <span style={{ fontSize: '20px', fontWeight: 800, color: bandColor }}>{debrief.band}</span>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: '4px',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  background: bandColor,
                  color: '#fff',
                }}
              >
                {debrief.compositeScore} / 100
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="win95-button"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 10px', fontWeight: 'bold' }}
              onClick={() =>
                downloadScorecardPng(
                  {
                    mode: 'interview',
                    title: session.presetLabel,
                    subtitle: `Completed ${debrief.solvedCount}/${debrief.totalCount} SQL Questions in ${formatClock(debrief.elapsedSec)}`,
                    primaryMetricLabel: 'Composite Score',
                    primaryMetricValue: `${debrief.compositeScore}/100`,
                    badgeText: debrief.band,
                    rows: [
                      { label: 'Correctness (Weighted)', value: `${debrief.accuracyPct}%` },
                      { label: 'Cleanliness (First-Try)', value: `${debrief.cleanlinessPct}%` },
                      { label: 'Time Pacing Score', value: `${debrief.pacingPct}%` },
                      { label: 'Questions Passed', value: `${debrief.solvedCount} / ${debrief.totalCount}` },
                      {
                        label: 'Weakest Area',
                        value: debrief.weakestDomain ? debrief.weakestDomain.split(' ')[0] : 'None (Clean Sweep)',
                      },
                    ],
                  },
                  `exnihilo-interview-${debrief.compositeScore}.png`
                )
              }
            >
              <DownloadPngIcon size={13} />
              <span>Save PNG Scorecard</span>
            </button>

            {debrief.weakestDomain && onPracticeDomain && (
              <button
                className="win95-button"
                style={{ padding: '5px 10px', fontWeight: 'bold', color: '#0369a1' }}
                onClick={() => {
                  const dom = debrief.weakestDomain!;
                  handleDiscardOrReset();
                  onPracticeDomain(dom);
                }}
              >
                Drill Weakest: {debrief.weakestDomain.split(' ')[0]}
              </button>
            )}

            <button className="win95-button" style={{ padding: '5px 10px', fontWeight: 'bold' }} onClick={handleDiscardOrReset}>
              New Interview
            </button>
          </div>
        </div>

        {/* Score Breakdown Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(120px, 1fr))', gap: '10px' }}>
          {[
            { label: 'Accuracy', val: `${debrief.accuracyPct}%` },
            { label: 'Cleanliness', val: `${debrief.cleanlinessPct}%` },
            { label: 'Pacing', val: `${debrief.pacingPct}%` },
            { label: 'Time Used', val: formatClock(debrief.elapsedSec) },
          ].map((stat) => (
            <div key={stat.label} className="win95-sunken" style={{ padding: '10px 12px', borderRadius: '4px' }}>
              <div style={{ fontSize: '10px', opacity: 0.72, fontWeight: 'bold' }}>{stat.label}</div>
              <div style={{ fontSize: '18px', fontWeight: 800, marginTop: '2px' }}>{stat.val}</div>
            </div>
          ))}
        </div>

        {/* Per-Question Debrief Review */}
        <div className="win95-panel" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontWeight: 'bold', fontSize: '12px' }}>Question Breakdown & Canonical Solutions</div>
          {session.questionIds.map((id, idx) => {
            const ch = challengesById[id];
            const st = session.roundStates[id];
            const isExpanded = reviewExpandedId === id;
            return (
              <div key={id} className="win95-sunken" style={{ padding: '8px 10px', borderRadius: '3px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {st?.solved ? <VerifiedSealIcon size={14} color="#15803d" /> : <AlertHexIcon size={14} color="#b91c1c" />}
                    <span style={{ fontWeight: 'bold', fontSize: '12px' }}>
                      Q{idx + 1}. {ch ? `#${ch.id} ${ch.title}` : `Challenge #${id}`}
                    </span>
                    {ch && (
                      <span style={{ fontSize: '10px', opacity: 0.75 }}>
                        [{ch.difficulty} · {ch.domain}]
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '11px', opacity: 0.8 }}>{st?.attempts || 0} tries</span>
                    <button
                      className="win95-button"
                      style={{ fontSize: '10px', padding: '2px 8px' }}
                      onClick={() => setReviewExpandedId(isExpanded ? null : id)}
                    >
                      {isExpanded ? 'Hide SQL' : 'Compare SQL'}
                    </button>
                  </div>
                </div>
                {isExpanded && ch && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '8px' }}>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: 'bold', marginBottom: '3px' }}>Your Draft SQL</div>
                      <pre
                        style={{
                          margin: 0,
                          padding: '8px',
                          background: '#0f172a',
                          color: '#e2e8f0',
                          fontSize: '11px',
                          overflowX: 'auto',
                          borderRadius: '3px',
                        }}
                      >
                        {session.draftSqlById[id] || '-- (No SQL submitted)'}
                      </pre>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: 'bold', marginBottom: '3px' }}>Canonical Solution</div>
                      <pre
                        style={{
                          margin: 0,
                          padding: '8px',
                          background: '#0f172a',
                          color: '#86efac',
                          fontSize: '11px',
                          overflowX: 'auto',
                          borderRadius: '3px',
                        }}
                      >
                        {ch.solutionSql}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: SETUP / PRESET SELECTION SCREEN
  // =========================================================================
  if (!session) {
    return (
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>Timed SQL Mock Interview</h2>
            <p style={{ margin: '3px 0 0 0', fontSize: '11.5px', opacity: 0.78 }}>
              Simulates real technical screening with deadline persistence across reloads, verified non-repeating problems, and structured hiring feedback.
            </p>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 'bold', cursor: 'pointer' }}>
            <input type="checkbox" checked={strictMode} onChange={(e) => setStrictMode(e.target.checked)} />
            <span>Strict Mode (Hide Hints & Difficulty)</span>
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(170px, 1fr))', gap: '10px' }}>
          {INTERVIEW_PRESETS.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className="win95-panel"
                onClick={() => setSelectedPresetId(preset.id)}
                style={{
                  textAlign: 'left',
                  padding: '12px',
                  cursor: 'pointer',
                  border: active ? '2px solid #2563eb' : undefined,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '12.5px' }}>
                  <TimerClockIcon size={14} color={active ? '#2563eb' : 'currentColor'} />
                  <span>{preset.label}</span>
                </div>
                <div style={{ fontSize: '11px', opacity: 0.8, lineHeight: 1.35 }}>{preset.subtitle}</div>
              </button>
            );
          })}

          <button
            type="button"
            className="win95-panel"
            onClick={() => setSelectedPresetId('custom')}
            style={{
              textAlign: 'left',
              padding: '12px',
              cursor: 'pointer',
              border: selectedPresetId === 'custom' ? '2px solid #2563eb' : undefined,
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: '12.5px' }}>Custom Drill</div>
            <div style={{ fontSize: '11px', opacity: 0.8, lineHeight: 1.35 }}>
              Configure 15–90 min timer, 2–6 questions, and optional SQL topic focus.
            </div>
          </button>
        </div>

        {selectedPresetId === 'company-focus' && (
          <div className="win95-sunken" style={{ padding: '12px', display: 'flex', alignItems: 'center', gap: '12px', borderRadius: '4px' }}>
            <span style={{ fontWeight: 'bold', fontSize: '11.5px' }}>Target Company Track:</span>
            <select
              className="win95-sunken"
              value={companyTag}
              onChange={(e) => setCompanyTag(e.target.value)}
              style={{ padding: '4px 8px', fontSize: '11.5px' }}
            >
              {ALL_COMPANY_TAGS.filter((t) => t !== 'All').map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}

        {selectedPresetId === 'custom' && (
          <div
            className="win95-sunken"
            style={{ padding: '12px', display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', borderRadius: '4px' }}
          >
            <label style={{ fontSize: '11.5px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '6px' }}>
              Minutes:
              <input
                type="number"
                min={15}
                max={90}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Math.min(90, Math.max(15, Number(e.target.value) || 15)))}
                className="win95-sunken"
                style={{ width: '58px', padding: '3px 6px' }}
              />
            </label>
            <label style={{ fontSize: '11.5px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '6px' }}>
              Questions:
              <input
                type="number"
                min={2}
                max={6}
                value={customCount}
                onChange={(e) => setCustomCount(Math.min(6, Math.max(2, Number(e.target.value) || 2)))}
                className="win95-sunken"
                style={{ width: '52px', padding: '3px 6px' }}
              />
            </label>
            <label style={{ fontSize: '11.5px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '6px' }}>
              Topic Focus:
              <select
                className="win95-sunken"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                style={{ padding: '3px 8px' }}
              >
                {ALL_DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div>
          <button
            className="win95-button"
            data-testid="btn-start-interview"
            onClick={startInterview}
            style={{
              padding: '8px 20px',
              fontSize: '13px',
              fontWeight: 800,
              background: '#1d4ed8',
              color: '#ffffff',
            }}
          >
            Start Timed Interview
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: ACTIVE INTERVIEW WORKSPACE (UNCLUTTERED)
  // =========================================================================
  const shownResult = evalResult || dryRunResult;
  const activeDraftSql =
    activeQuestionId !== null
      ? session.draftSqlById[activeQuestionId] ??
        activeChallenge?.starterSql ??
        '-- Write your SQL query here\nSELECT '
      : '';

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Interview Header Strip */}
      <div
        className="win95-panel"
        style={{
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 800, fontSize: '12px', marginRight: '6px' }}>{session.presetLabel}</span>
          {session.questionIds.map((qid, idx) => {
            const st = session.roundStates[qid];
            const isCurrent = idx === session.activeIdx;
            const isFlagged = session.flaggedIds.includes(qid);
            return (
              <button
                key={qid}
                className="win95-button"
                onClick={() => {
                  const next = { ...session, activeIdx: idx };
                  setSession(next);
                  saveInterviewSession(next);
                  setEvalResult(null);
                  setDryRunResult(null);
                }}
                style={{
                  padding: '3px 9px',
                  fontSize: '11px',
                  fontWeight: isCurrent ? 800 : 600,
                  border: isCurrent ? '2px solid #2563eb' : undefined,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span>Q{idx + 1}</span>
                {st?.solved && <VerifiedSealIcon size={11} color="#15803d" />}
                {isFlagged && <FlagPinIcon size={11} color="#d97706" />}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            data-testid="interview-countdown"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 9px',
              borderRadius: '4px',
              fontFamily: 'Consolas, monospace',
              fontWeight: 800,
              fontSize: '13px',
              background: secondsLeft <= 120 ? '#991b1b' : '#0f172a',
              color: secondsLeft <= 120 ? '#fecaca' : '#38bdf8',
            }}
          >
            <TimerClockIcon size={13} color="currentColor" />
            <span>{formatClock(secondsLeft)}</span>
          </div>

          <button className="win95-button" style={{ fontSize: '11px', padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }} onClick={toggleFlag}>
            <FlagPinIcon size={12} color={activeQuestionId && session.flaggedIds.includes(activeQuestionId) ? '#d97706' : 'currentColor'} />
            <span>{activeQuestionId && session.flaggedIds.includes(activeQuestionId) ? 'Flagged' : 'Flag'}</span>
          </button>

          <button
            className="win95-button"
            data-testid="btn-finish-interview"
            onClick={handleFinishNow}
            style={{ fontSize: '11px', padding: '4px 10px', fontWeight: 'bold', background: '#047857', color: '#fff' }}
          >
            Finish Interview
          </button>
        </div>
      </div>

      {/* Main Two-Pane Workspace */}
      <div style={{ flex: 1, display: 'flex', gap: '6px', padding: '6px', overflow: 'hidden' }}>
        {/* Left: Question + Clean Schema Info */}
        <div className="win95-sunken" style={{ width: '42%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: '4px', padding: '6px', borderBottom: '1px solid rgba(128,128,128,0.3)' }}>
            {(['problem', 'columns', 'output'] as const).map((tab) => (
              <button
                key={tab}
                className="win95-button"
                onClick={() => setLeftSubTab(tab)}
                style={{
                  fontSize: '11px',
                  padding: '3px 10px',
                  fontWeight: leftSubTab === tab ? 800 : 500,
                }}
              >
                {tab === 'problem' ? 'Problem' : tab === 'columns' ? 'Columns Info' : 'Expected Output'}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '12px', fontSize: '12px', lineHeight: 1.55 }}>
            {!activeChallenge ? (
              <div>Loading challenge #{activeQuestionId}...</div>
            ) : leftSubTab === 'problem' ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <h3 style={{ margin: 0, fontSize: '13.5px', fontWeight: 800 }}>
                    #{activeChallenge.id}. {activeChallenge.title}
                  </h3>
                  {!session.strictMode && (
                    <span style={{ fontSize: '10px', padding: '2px 6px', borderRadius: '3px', background: '#e2e8f0', color: '#0f172a', fontWeight: 'bold' }}>
                      {activeChallenge.difficulty}
                    </span>
                  )}
                </div>
                <div style={{ whiteSpace: 'pre-line' }}>{activeChallenge.description}</div>
              </>
            ) : leftSubTab === 'columns' && schemaCardInfo ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {schemaCardInfo.tables.map((t) => (
                  <div key={t.tableName} className="win95-panel" style={{ padding: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, marginBottom: '6px' }}>
                      <TablesArtifactIcon size={13} />
                      <code>{t.tableName}</code>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {t.columns.map((col) => (
                        <div
                          key={col.name}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            fontSize: '11px',
                            padding: '2px 4px',
                            borderBottom: '1px dashed rgba(128,128,128,0.22)',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                            {col.constraints.length > 0 && <KeyArtifactIcon size={11} color="#d97706" />}
                            <code>{col.name}</code>
                            {col.formatExamples.length > 0 && (
                              <span style={{ fontSize: '10px', opacity: 0.7 }}>
                                (e.g. {col.formatExamples.map((ex) => `'${ex}'`).join(', ')})
                              </span>
                            )}
                          </span>
                          <span style={{ fontSize: '10px', opacity: 0.8, fontFamily: 'Consolas, monospace' }}>
                            {col.type}
                            {col.constraints.length > 0 ? ` [${col.constraints.join(',')}]` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div style={{ fontSize: '11px', padding: '6px', borderRadius: '3px', background: 'rgba(37,99,235,0.08)' }}>
                  <strong>Required Output Columns:</strong>{' '}
                  <code>{schemaCardInfo.outputColumns.join(', ')}</code>
                  {schemaCardInfo.requireOrder ? ' · Strict row ordering required' : ''}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>Expected Output Schema & Sample</div>
                <table className="win95-grid" style={{ width: '100%', fontSize: '11px' }}>
                  <thead>
                    <tr>
                      {(activeChallenge.expectedOutput?.columns || []).map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(activeChallenge.expectedOutput?.rows || []).slice(0, 12).map((row, idx) => (
                      <tr key={idx}>
                        {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                          <td key={cIdx}>{cell === null ? 'NULL' : String(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right: Code Editor + Test / Submit + Diff Output */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px', overflow: 'hidden' }}>
          <div className="win95-panel" style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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

            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                className="win95-button"
                disabled={isEvaluating || !activeChallenge}
                onClick={() => runEvaluation(false)}
                style={{ fontSize: '11.5px', padding: '4px 10px' }}
              >
                Test Query
              </button>
              <button
                className="win95-button"
                data-testid="btn-submit-interview-answer"
                disabled={isEvaluating || !activeChallenge}
                onClick={() => runEvaluation(true)}
                style={{ fontSize: '11.5px', padding: '4px 12px', fontWeight: 800, background: '#15803d', color: '#fff' }}
              >
                {isEvaluating ? 'Running...' : 'Submit Answer'}
              </button>
            </div>
          </div>

          <div className="win95-sunken" style={{ flex: 1, minHeight: '210px', overflow: 'hidden' }}>
            <QueryEditor
              value={activeDraftSql}
              onChange={updateDraftSql}
              onRun={() => runEvaluation(true)}
              dialect={dialect}
            />
          </div>

          {shownResult && (
            <div className="win95-panel" style={{ maxHeight: '180px', overflowY: 'auto', padding: '8px 10px', fontSize: '11px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontWeight: 800, color: shownResult.isCorrect ? '#15803d' : '#b91c1c' }}>
                  {dryRunResult ? '[Dry Test] ' : ''}
                  {shownResult.status} ({shownResult.runtimeMs.toFixed(1)} ms)
                </span>
                {shownResult.errorMessage && <span style={{ color: '#b91c1c' }}>{shownResult.errorMessage}</span>}
              </div>
              {shownResult.userResult && shownResult.userResult.columns.length > 0 && (
                <table className="win95-grid" style={{ width: '100%', fontSize: '10.5px' }}>
                  <thead>
                    <tr>
                      {shownResult.userResult.columns.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shownResult.userResult.rows.slice(0, 6).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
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
    </div>
  );
};

// =========================================================================
// EXPORTED STATS RADAR & BACKUP PANEL (Tab 4 of ChallengeWindow)
// =========================================================================
export const ArenaStatsPanel: React.FC<{ onPracticeDomain?: (domain: ChallengeDomain) => void }> = ({
  onPracticeDomain,
}) => {
  const [profile, setProfile] = useState<ChallengeStatsProfileV2 | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const refresh = () => setProfile(loadChallengeStats());

  useEffect(() => {
    refresh();
  }, []);

  if (!profile) return null;

  const { radar, weakestDomains, totalSolved, overallAccuracyPct } = computeDomainRadarStats(profile);

  // Build crisp SVG Radar Polygon over top 8 SQL domains
  const topRadar = radar.slice(0, 8);
  const cx = 150;
  const cy = 140;
  const radius = 95;
  const polygonPoints = topRadar
    .map((item, idx) => {
      const angle = (Math.PI * 2 * idx) / topRadar.length - Math.PI / 2;
      const pct = Math.max(0.12, item.accuracyPct / 100);
      const x = cx + Math.cos(angle) * radius * pct;
      const y = cy + Math.sin(angle) * radius * pct;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const handleExport = () => {
    const json = exportStatsBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'exnihilo-sql-stats.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importStatsBackupJson(String(reader.result || ''));
      if (res.ok && res.profile) {
        setProfile(res.profile);
        setImportMsg('Stats backup imported cleanly.');
      } else {
        setImportMsg(res.error || 'Import failed.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>SQL Mastery & Topic Radar</h2>
          <div style={{ fontSize: '11.5px', opacity: 0.78 }}>
            Solved: <strong>{totalSolved}</strong> · Accuracy: <strong>{overallAccuracyPct}%</strong> · Interviews:{' '}
            <strong>{profile.interviews.length}</strong> · PvP Duels: <strong>{profile.pvpHistory.length}</strong>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button className="win95-button" style={{ fontSize: '11px', padding: '4px 10px' }} onClick={handleExport}>
            Export JSON Backup
          </button>
          <label className="win95-button" style={{ fontSize: '11px', padding: '4px 10px', cursor: 'pointer' }}>
            Import JSON
            <input
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => handleImport(e.target.files?.[0] || null)}
            />
          </label>
        </div>
      </div>

      {importMsg && (
        <div className="win95-sunken" style={{ padding: '6px 10px', fontSize: '11px', color: '#0369a1' }}>
          {importMsg}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '14px', alignItems: 'start' }}>
        {/* SVG Radar Visualization */}
        <div className="win95-sunken" style={{ padding: '10px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <svg width={300} height={280} viewBox="0 0 300 280" role="img" aria-label="SQL Domain Accuracy Radar">
            {[0.33, 0.66, 1].map((ring) => (
              <circle
                key={ring}
                cx={cx}
                cy={cy}
                r={radius * ring}
                fill="none"
                stroke="rgba(148, 163, 184, 0.35)"
                strokeDasharray="3 3"
              />
            ))}
            {topRadar.map((item, idx) => {
              const angle = (Math.PI * 2 * idx) / topRadar.length - Math.PI / 2;
              const x2 = cx + Math.cos(angle) * radius;
              const y2 = cy + Math.sin(angle) * radius;
              const lx = cx + Math.cos(angle) * (radius + 22);
              const ly = cy + Math.sin(angle) * (radius + 18);
              return (
                <g key={item.domain}>
                  <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="rgba(148, 163, 184, 0.35)" />
                  <text
                    x={lx}
                    y={ly}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="currentColor"
                  >
                    {item.shortLabel}
                  </text>
                </g>
              );
            })}
            <polygon points={polygonPoints} fill="rgba(37, 99, 235, 0.28)" stroke="#2563eb" strokeWidth="2" />
          </svg>
        </div>

        {/* Accessible Breakdown Table + Weak Area Drills */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <table className="win95-grid" style={{ width: '100%', fontSize: '11px' }}>
            <thead>
              <tr>
                <th>SQL Domain</th>
                <th>Solved</th>
                <th>Attempted</th>
                <th>Accuracy</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {radar.map((r) => (
                <tr key={r.domain}>
                  <td style={{ fontWeight: 'bold' }}>{r.domain}</td>
                  <td>{r.solved}</td>
                  <td>{r.attempted}</td>
                  <td>{r.attempted > 0 ? `${r.accuracyPct}%` : '—'}</td>
                  <td>
                    {onPracticeDomain && (
                      <button
                        className="win95-button"
                        style={{ fontSize: '10px', padding: '1px 7px' }}
                        onClick={() => onPracticeDomain(r.domain)}
                      >
                        Practice
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {weakestDomains.length > 0 && (
            <div className="win95-panel" style={{ padding: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ fontSize: '11.5px' }}>
                <strong>Recommended Focus:</strong>{' '}
                {weakestDomains.map((w) => w.shortLabel).join(', ')}
              </div>
              {onPracticeDomain && (
                <button
                  className="win95-button"
                  style={{ fontSize: '11px', padding: '4px 10px', fontWeight: 'bold', background: '#1d4ed8', color: '#fff' }}
                  onClick={() => onPracticeDomain(weakestDomains[0].domain)}
                >
                  Drill {weakestDomains[0].shortLabel}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
