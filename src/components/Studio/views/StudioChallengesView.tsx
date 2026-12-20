'use client';

/**
 * StudioChallengesView.tsx — Native Full-Workspace SQL Challenge Arena
 *
 * Unifies Practice (130+ problems), Mock Interview, PvP Friends, and Stats & Streak
 * cleanly inside ExNihilo SQL Studio with custom StudioDropdown filters and zero Win95 chrome.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_DOMAINS,
  CHALLENGE_INDEX,
  loadChallengeById,
  type ChallengeDifficulty,
  type ChallengeDomain,
  type SQLChallenge,
} from '../../../data/challenges';
import { evaluateChallengeSubmission, type EvaluationResult } from '../../../utils/challengeEvaluator';
import { getDailyChallengeMeta } from '../../../utils/challengePool';
import {
  loadChallengeStats,
  recordChallengeAttempt,
  recordDailyChallengeSolved,
} from '../../../utils/challengeStatsStore';
import type { Dialect } from '../../../engine/parser';
import { QueryEditor } from '../../IDE/QueryEditor';
import { ArenaStatsPanel, InterviewArenaPanel } from '../../Win95/InterviewArenaPanel';
import { PvpArenaPanel } from '../../Win95/PvpArenaPanel';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDropdown,
  StudioInput,
  StudioSegmented,
} from '../ui';

export type StudioArenaTab = 'practice' | 'interview' | 'pvp' | 'stats';

export interface StudioChallengesViewProps {
  studioTheme: 'dark' | 'light';
  dialect: Dialect;
  initialTab?: StudioArenaTab;
  onOpenInStudio: (sql: string, title?: string) => void;
  onNotice: (msg: string) => void;
}

const SOLVED_KEY = 'exnihilo_challenge_progress';

const DIFF_OPTS: { value: 'All' | ChallengeDifficulty; label: string }[] = [
  { value: 'All', label: 'All Levels' },
  { value: 'Easy', label: 'Easy' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Hard', label: 'Hard' },
  { value: 'Expert', label: 'Expert' },
];

export const StudioChallengesView: React.FC<StudioChallengesViewProps> = ({
  studioTheme,
  dialect,
  initialTab = 'practice',
  onOpenInStudio,
  onNotice,
}) => {
  const [tab, setTab] = useState<StudioArenaTab>(initialTab);
  const [search, setSearch] = useState('');
  const [diffFilter, setDiffFilter] = useState<'All' | ChallengeDifficulty>('All');
  const [domainFilter, setDomainFilter] = useState<'All' | ChallengeDomain>('All');
  const [selectedId, setSelectedId] = useState<number>(CHALLENGE_INDEX[0]?.id ?? 175);
  const [challenge, setChallenge] = useState<SQLChallenge | null>(null);
  const [userSql, setUserSql] = useState('');
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [solvedIds, setSolvedIds] = useState<number[]>([]);
  const [dailyStreak, setDailyStreak] = useState(0);

  const daily = useMemo(() => getDailyChallengeMeta(), []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SOLVED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSolvedIds(parsed);
      }
      setDailyStreak(loadChallengeStats().dailyStreak || 0);
    } catch {}
  }, []);

  useEffect(() => {
    let alive = true;
    setEvalResult(null);
    setShowHint(false);
    loadChallengeById(selectedId).then((ch) => {
      if (!alive || !ch) return;
      setChallenge(ch);
      setUserSql(ch.starterSql || '-- Write your SQL solution here\n');
    });
    return () => { alive = false; };
  }, [selectedId]);

  const domainOpts = useMemo(
    () => [
      { value: 'All' as 'All' | ChallengeDomain, label: 'All Topics' },
      ...ALL_DOMAINS.map((d) => ({ value: d as 'All' | ChallengeDomain, label: d })),
    ],
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CHALLENGE_INDEX.filter((item) => {
      if (diffFilter !== 'All' && item.difficulty !== diffFilter) return false;
      if (domainFilter !== 'All' && item.domain !== domainFilter) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || item.domain.toLowerCase().includes(q);
    });
  }, [search, diffFilter, domainFilter]);

  const handleSubmit = async () => {
    if (!challenge || !userSql.trim()) return;
    setIsEvaluating(true);
    try {
      const res = await evaluateChallengeSubmission(challenge, userSql, dialect);
      setEvalResult(res);
      recordChallengeAttempt({
        challengeId: challenge.id,
        domain: challenge.domain,
        difficulty: challenge.difficulty,
        solved: res.isCorrect,
        runtimeMs: res.runtimeMs || 0,
      });
      if (res.isCorrect) {
        setSolvedIds((prev) => {
          if (prev.includes(challenge.id)) return prev;
          const next = [...prev, challenge.id];
          try { localStorage.setItem(SOLVED_KEY, JSON.stringify(next)); } catch {}
          return next;
        });
        if (daily.challenge.id === challenge.id) {
          const stats = recordDailyChallengeSolved(daily.dateKey);
          setDailyStreak(stats.streak || 0);
        }
        onNotice(`Accepted: ${challenge.title}`);
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  const toneForDiff = (d: ChallengeDifficulty) =>
    d === 'Easy' ? 'success' : d === 'Medium' ? 'warning' : d === 'Hard' ? 'danger' : 'info';

  return (
    <div className="ex-view">
      <div className="ex-view-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <div className="ex-view-title">SQL Challenge Arena</div>
            <div className="ex-view-subtitle">
              {solvedIds.length} solved · {CHALLENGE_INDEX.length} problems{dailyStreak > 0 ? ` · ${dailyStreak}d streak` : ''}
            </div>
          </div>
          <StudioSegmented<StudioArenaTab>
            activeId={tab}
            onChange={setTab}
            items={[
              { id: 'practice', label: 'Practice' },
              { id: 'interview', label: 'Mock Interview' },
              { id: 'pvp', label: 'PvP Friends' },
              { id: 'stats', label: 'Stats & Streak' },
            ]}
          />
        </div>

        {tab === 'practice' && (
          <StudioButton size="sm" variant="secondary" onClick={() => setSelectedId(daily.challenge.id)}>
            Daily Challenge
          </StudioButton>
        )}
      </div>

      {tab === 'practice' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          {/* Left Problem List */}
          <aside
            style={{
              width: 300,
              flexShrink: 0,
              borderRight: '1px solid var(--ex-border-subtle)',
              background: 'var(--ex-bg-sidebar)',
              display: 'flex',
              flexDirection: 'column',
              padding: 12,
              gap: 10,
              overflow: 'hidden',
            }}
          >
            <StudioInput placeholder="Search problems…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div style={{ display: 'flex', gap: 6 }}>
              <StudioDropdown compact value={diffFilter} options={DIFF_OPTS} onChange={setDiffFilter} ariaLabel="Filter difficulty" />
              <StudioDropdown<'All' | ChallengeDomain> compact value={domainFilter} options={domainOpts} onChange={setDomainFilter} ariaLabel="Filter topic" menuWidth={230} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
              {filtered.map((item) => {
                const active = item.id === selectedId;
                const solved = solvedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="ex-tree-item"
                    data-active={active ? 'true' : 'false'}
                    onClick={() => setSelectedId(item.id)}
                    style={{ minHeight: 38, padding: '6px 8px' }}
                  >
                    <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: 2 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: active ? 'var(--ex-text-primary)' : 'var(--ex-text-secondary)', fontSize: 12.5 }}>
                        {solved ? '✓ ' : ''}{item.title}
                      </span>
                      <span style={{ fontSize: 10.5, color: 'var(--ex-text-muted)' }}>{item.difficulty}</span>
                    </span>
                    {daily.challenge.id === item.id && <StudioBadge tone="info">Daily</StudioBadge>}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Split: Prompt + Editor + Result */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {challenge && (
              <>
                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--ex-border-subtle)', overflowY: 'auto', maxHeight: '38%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ex-text-primary)' }}>{challenge.title}</span>
                      <StudioBadge tone={toneForDiff(challenge.difficulty)}>{challenge.difficulty}</StudioBadge>
                      <StudioBadge>{challenge.domain}</StudioBadge>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {challenge.hints.length > 0 && (
                        <StudioButton size="sm" variant="ghost" onClick={() => setShowHint((v) => !v)}>
                          {showHint ? 'Hide Hint' : 'Hint'}
                        </StudioButton>
                      )}
                      <StudioButton size="sm" variant="secondary" onClick={() => onOpenInStudio(userSql, `challenge_${challenge.id}.sql`)}>
                        Open in Studio
                      </StudioButton>
                      <StudioButton size="sm" variant="primary" onClick={handleSubmit} disabled={isEvaluating}>
                        {isEvaluating ? 'Checking…' : 'Submit Solution'}
                      </StudioButton>
                    </div>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ex-text-secondary)', lineHeight: 1.55 }}>{challenge.description}</div>
                  {showHint && challenge.hints[0] && (
                    <StudioCard style={{ padding: '8px 12px', fontSize: 12.5, color: 'var(--ex-info)' }}>
                      {challenge.hints[0]}
                    </StudioCard>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {challenge.inputTables.map((t) => (
                      <StudioBadge key={t.tableName}>
                        {t.tableName} ({t.columns.map((c) => c.name).join(', ')})
                      </StudioBadge>
                    ))}
                  </div>
                </div>

                <div style={{ flex: 1, minHeight: 140, borderBottom: '1px solid var(--ex-border-subtle)' }}>
                  <QueryEditor
                    value={userSql}
                    onChange={setUserSql}
                    onRun={handleSubmit}
                    dialect={dialect}
                    studioTheme={studioTheme}
                  />
                </div>

                <div style={{ height: '28%', minHeight: 120, overflowY: 'auto', padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {!evalResult ? (
                    <div style={{ fontSize: 12.5, color: 'var(--ex-text-muted)' }}>
                      Write your query and press Submit Solution (or Ctrl/Cmd+Enter) to run against the isolated testbed.
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <StudioBadge tone={evalResult.isCorrect ? 'success' : 'danger'}>
                          {evalResult.isCorrect ? 'Accepted' : evalResult.status.replace(/_/g, ' ')}
                        </StudioBadge>
                        <span style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>
                          {evalResult.runtimeMs.toFixed(1)} ms
                        </span>
                      </div>
                      {(evalResult.diagnosis || evalResult.errorMessage) && (
                        <div style={{ fontSize: 12.5, color: evalResult.isCorrect ? 'var(--ex-accent)' : 'var(--ex-danger)' }}>
                          {evalResult.diagnosis || evalResult.errorMessage}
                        </div>
                      )}
                      {evalResult.expectedOutput?.columns?.length > 0 && (
                        <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>
                          Expected columns: <span style={{ fontFamily: 'var(--ex-font-mono)' }}>{evalResult.expectedOutput.columns.join(', ')}</span> ({evalResult.expectedOutput.rows.length} rows)
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="ex-studio-surface">
          {tab === 'interview' && (
            <InterviewArenaPanel
              onPracticeDomain={(domain) => {
                setDomainFilter(domain);
                setTab('practice');
              }}
            />
          )}
          {tab === 'pvp' && <PvpArenaPanel studioMode />}
          {tab === 'stats' && (
            <ArenaStatsPanel
              onPracticeDomain={(domain) => {
                setDomainFilter(domain);
                setTab('practice');
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
