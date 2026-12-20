/**
 * ChallengeWindow.tsx — Flagship Dual-Pane Interactive SQL Challenge Arena (126+ Problems)
 */

import React, { useState, useEffect } from 'react';
import {
  SQLChallenge,
  CHALLENGE_INDEX,
  loadChallengeById,
  getFilteredChallengeMetadata,
  ChallengeMetadata,
  ChallengeDifficulty,
  ChallengeDomain,
} from '../../data/challenges';
import { evaluateChallengeSubmission, EvaluationResult } from '../../utils/challengeEvaluator';
import { getDailyChallengeMeta } from '../../utils/challengePool';
import {
  loadChallengeStats,
  recordChallengeAttempt,
  recordDailyChallengeSolved,
} from '../../utils/challengeStatsStore';
import { renderScorecardToDataUrl } from '../../utils/scorecardCanvas';
import { WindowControls } from './WindowControls';
import { QueryEditor } from '../IDE/QueryEditor';
import { Dialect } from '../../engine/parser';
import { useTheme } from '../../hooks/useTheme';
import { useDraggable } from '../../hooks/useDraggable';
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';
import { loadActiveInterviewSession } from '../../utils/interviewEngine';
import { InterviewArenaPanel, ArenaStatsPanel } from './InterviewArenaPanel';
import { PvpArenaPanel } from './PvpArenaPanel';
import {
  AlertHexIcon,
  AppIcon,
  ChartBarsIcon,
  DownloadPngIcon,
  RunTriangleIcon,
  SearchLensIcon,
  SparkIdeaIcon,
  SwordsDuelIcon,
  TablesArtifactIcon,
  TimerClockIcon,
  TrophyCupIcon,
  VerifiedSealIcon,
} from '../Brand/ExIcons';

export type ArenaModeTab = 'practice' | 'interview' | 'pvp' | 'stats';

interface ChallengeWindowProps {
  isOpen:        boolean;
  isMinimized?:  boolean;
  zIndex:        number;
  isMaximized?:  boolean;
  onMaximize?:   () => void;
  onClose:       () => void;
  onMinimize?:   () => void;
  onFocus:       () => void;
  onTryInStudio?: (sql: string, ddl: string, seed: string) => void;
  initialTab?:   ArenaModeTab;
  initialTabSignal?: number;
  initialPvpParam?: string | null;
  initialGhostParam?: string | null;
}

const STORAGE_KEY = 'exnihilo_challenge_progress';

export const ChallengeWindow: React.FC<ChallengeWindowProps> = ({
  isOpen,
  isMinimized = false,
  zIndex,
  isMaximized: propIsMaximized,
  onMaximize: propOnMaximize,
  onClose,
  onMinimize,
  onFocus,
  onTryInStudio,
  initialTab,
  initialTabSignal,
  initialPvpParam,
  initialGhostParam,
}) => {
  const { activeTheme } = useTheme();
  const isMac = activeTheme === 'macos-glass';
  const {
    position,
    handleMouseDown: handleHeaderDrag,
    windowRef,
    fitWidth,
    fitHeight,
  } = useDraggable({ x: 16, y: 10 }, { fillWorkspace: true, preferredWidth: 1680, margin: 14 });
  const [arenaMode, setArenaMode] = useState<ArenaModeTab>(() => {
    if (initialTab) return initialTab;
    if (initialPvpParam || initialGhostParam) return 'pvp';
    const activeInterview = loadActiveInterviewSession();
    if (activeInterview && !activeInterview.isCompleted) return 'interview';
    return 'practice';
  });
  const [isPvpRacing, setIsPvpRacing] = useState<boolean>(false);

  useEffect(() => {
    if (initialTab) setArenaMode(initialTab);
  }, [initialTab, initialTabSignal]);
  useEffect(() => {
    if (initialPvpParam || initialGhostParam) setArenaMode('pvp');
  }, [initialPvpParam, initialGhostParam]);
  const [internalMaximized, setInternalMaximized] = useState(false);
  const isMaximized = propIsMaximized !== undefined ? propIsMaximized : internalMaximized;
  const toggleMaximize = () => {
    if (propOnMaximize) {
      propOnMaximize();
    } else {
      setInternalMaximized((prev) => !prev);
    }
  };
  const [solvedIds, setSolvedIds] = useState<number[]>([]);
  const [selectedId, setSelectedId] = useState<number>(CHALLENGE_INDEX[0]?.id ?? 175);
  const [selectedChallenge, setSelectedChallenge] = useState<SQLChallenge | null>(null);
  const [isLoadingChallenge, setIsLoadingChallenge] = useState<boolean>(true);
  const [userSql, setUserSql] = useState<string>('');
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);

  // Filter States
  const [diffFilter, setDiffFilter] = useState<string>('All');
  const [domainFilter, setDomainFilter] = useState<string>('All');
  const [companyFilter, setCompanyFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Accordion Toggles & Daily Challenge
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [showSolution, setShowSolution] = useState(false);
  const dailyMeta = React.useMemo(() => getDailyChallengeMeta(), []);
  const [dailyStreak, setDailyStreak] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    return loadChallengeStats().dailyStreak || 0;
  });
  const [dailySolvedToday, setDailySolvedToday] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return loadChallengeStats().lastDailySolvedDate === dailyMeta.dateKey;
  });

  const handleDownloadDailyCard = () => {
    const dataUrl = renderScorecardToDataUrl({
      mode: 'interview',
      title: `SQL of the Day — #${dailyMeta.challenge.id}`,
      subtitle: `${dailyMeta.challenge.title} (${dailyMeta.challenge.difficulty})`,
      primaryMetricLabel: 'DAILY STREAK',
      primaryMetricValue: `${Math.max(1, dailyStreak)}d`,
      badgeText: dailySolvedToday ? 'SOLVED' : 'ACTIVE',
      rows: [
        { label: 'Date', value: dailyMeta.dateKey },
        { label: 'Domain', value: dailyMeta.challenge.domain },
        { label: 'Total Solved', value: `${solvedIds.length} / ${CHALLENGE_INDEX.length}` },
      ],
    });
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `exnihilo-daily-${dailyMeta.dateKey}.png`;
    a.click();
  };

  // Load progress on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          setSolvedIds(JSON.parse(saved));
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  // Asynchronously load challenge shard on selection
  useEffect(() => {
    let isMounted = true;
    setIsLoadingChallenge(true);
    loadChallengeById(selectedId).then((c) => {
      if (isMounted && c) {
        setSelectedChallenge(c);
        setUserSql(c.starterSql);
        setEvaluation(null);
        setRevealedHints({});
        setShowSolution(false);
        setIsLoadingChallenge(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [selectedId]);

  const filteredChallenges = getFilteredChallengeMetadata(
    searchQuery,
    diffFilter,
    domainFilter,
    companyFilter
  );

  const progressPercent = Math.round((solvedIds.length / (CHALLENGE_INDEX.length || 1)) * 100);

  if (!isOpen || isMinimized) return null;

  const handleSelectChallenge = (meta: ChallengeMetadata) => {
    setSelectedId(meta.id);
  };

  const handleRunTest = async () => {
    if (!selectedChallenge) return;
    setIsEvaluating(true);
    setEvaluation(null);
    try {
      const res = await evaluateChallengeSubmission(selectedChallenge, userSql);
      setEvaluation(res);

      recordChallengeAttempt({
        challengeId: selectedChallenge.id,
        domain: selectedChallenge.domain,
        difficulty: selectedChallenge.difficulty,
        solved: res.isCorrect,
        runtimeMs: res.isCorrect ? Math.round(res.runtimeMs) : undefined,
      });

      if (res.isCorrect) {
        if (selectedChallenge.id === dailyMeta.challenge.id) {
          const streakRes = recordDailyChallengeSolved(dailyMeta.dateKey);
          setDailyStreak(streakRes.streak);
          setDailySolvedToday(true);
        }
        if (!solvedIds.includes(selectedChallenge.id)) {
          const nextSolved = [...solvedIds, selectedChallenge.id];
          setSolvedIds(nextSolved);
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSolved));
          }
        }
      }
    } catch (err: any) {
      setEvaluation({
        isCorrect: false,
        runtimeMs: 0,
        status: 'SYNTAX_ERROR',
        errorMessage: err.message || String(err),
        expectedOutput: selectedChallenge.expectedOutput,
      });
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleTryInStudioClick = () => {
    if (!selectedChallenge || !onTryInStudio) return;
    onTryInStudio(userSql, selectedChallenge.inputSchemaSql, selectedChallenge.seedDataSql);
  };

  return (
    <div
      ref={windowRef}
      id="challenges-window"
      className="win95-window"
      style={
        isMaximized
          ? {
              position: 'fixed',
              top: isMac ? '28px' : 0,
              left: 0,
              width: '100%',
              height: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
              maxWidth: '100%',
              maxHeight: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
              zIndex: 1000,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'none',
              borderRadius: 0,
              boxSizing: 'border-box',
              overflow: 'hidden',
            }
          : {
              position: 'absolute',
              top: `${position.y}px`,
              left: `${position.x}px`,
              width: `min(${fitWidth}px, calc(100% - ${position.x}px - 8px))`,
              height: `min(${fitHeight}px, calc(100% - ${position.y}px - 8px))`,
              maxWidth: `calc(100% - ${position.x}px - 8px)`,
              maxHeight: `calc(100% - ${position.y}px - 8px)`,
              minWidth: 0,
              zIndex,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '4px 4px 12px rgba(0,0,0,0.5)',
              boxSizing: 'border-box',
              overflow: 'hidden',
            }
      }
      onMouseDown={onFocus}
    >
      {/* Titlebar */}
      <div
        className="win95-titlebar"
        style={{ background: 'var(--w95-title-active-bg, #000080)', cursor: isMaximized ? 'default' : 'move' }}
        onMouseDown={(e) => {
          onFocus();
          if (!isMaximized) handleHeaderDrag(e);
        }}
        onDoubleClick={toggleMaximize}
      >
        <div className="win95-titlebar-text">
          <ExNihiloLogo size={16} showText={false} />
          <span>
            {arenaMode === 'interview'
              ? 'ExNihilo SQL Arena — Timed Mock Interview'
              : arenaMode === 'pvp'
              ? 'ExNihilo SQL Arena — Friend PvP Duel'
              : arenaMode === 'stats'
              ? 'ExNihilo SQL Arena — Mastery & Radar Stats'
              : `ExNihilo SQL Challenge Arena — ${selectedChallenge ? `#${selectedChallenge.id}. ${selectedChallenge.title}` : `Loading #${selectedId}...`}`}
          </span>
        </div>
        <WindowControls
          onMinimize={onMinimize}
          onMaximize={toggleMaximize}
          isMaximized={isMaximized}
          onClose={onClose}
        />
      </div>

      {/* Arena Top Mode Navigation Strip */}
      {!isPvpRacing && (
        <div
          style={{
            background: 'var(--w95-gray, #c0c0c0)',
            borderBottom: '1px solid var(--w95-dark-gray, #808080)',
            padding: '4px 8px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0,
          }}
        >
          {([
            { id: 'practice', label: 'Practice Library', Icon: TrophyCupIcon },
            { id: 'interview', label: 'Mock Interview', Icon: TimerClockIcon },
            { id: 'pvp', label: 'PvP With Friends', Icon: SwordsDuelIcon },
            { id: 'stats', label: 'Radar & History', Icon: TablesArtifactIcon },
          ] as const).map(({ id, label, Icon }) => {
            const active = arenaMode === id;
            return (
              <button
                key={id}
                data-testid={`arena-tab-${id}`}
                className="win95-button"
                onClick={() => setArenaMode(id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 12px',
                  fontSize: '11.5px',
                  fontWeight: active ? 800 : 600,
                  borderBottom: active ? '2px solid #2563eb' : undefined,
                  background: active ? 'var(--w95-light-gray, #e5e7eb)' : undefined,
                }}
              >
                <Icon size={13} color={active ? '#2563eb' : 'currentColor'} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}

      {arenaMode === 'interview' && (
        <InterviewArenaPanel
          onPracticeDomain={(dom) => {
            setDomainFilter(dom);
            setArenaMode('practice');
          }}
        />
      )}

      {arenaMode === 'pvp' && (
        <PvpArenaPanel
          initialPvpParam={initialPvpParam}
          initialGhostParam={initialGhostParam}
          onActiveRaceChange={setIsPvpRacing}
        />
      )}

      {arenaMode === 'stats' && (
        <ArenaStatsPanel
          onPracticeDomain={(dom) => {
            setDomainFilter(dom);
            setArenaMode('practice');
          }}
        />
      )}

      {arenaMode === 'practice' && (
      <>
      {/* Deterministic SQL of the Day & Local Streak Strip */}
      <div
        style={{
          background: 'linear-gradient(90deg, #0f172a 0%, #1e3a8a 100%)',
          color: '#f8fafc',
          padding: '5px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          fontSize: '10.5px',
          borderBottom: '1px solid #0f172a',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700, color: '#fde047' }}>
            <SparkIdeaIcon size={12} color="#fde047" />
            <span>SQL of the Day ({dailyMeta.dateKey}):</span>
          </span>
          <span>
            <strong>#{dailyMeta.challenge.id} {dailyMeta.challenge.title}</strong> ({dailyMeta.challenge.difficulty})
          </span>
          <span
            style={{
              background: dailySolvedToday ? '#15803d' : 'rgba(255,255,255,0.16)',
              padding: '1px 6px',
              borderRadius: '3px',
              fontSize: '9.5px',
              fontWeight: 700,
            }}
          >
            Streak: {dailyStreak}d {dailySolvedToday ? '• Done' : ''}
          </span>
        </div>
        <div style={{ display: 'inline-flex', gap: '6px' }}>
          <button
            type="button"
            className="win95-button"
            style={{ fontSize: '10px', padding: '1px 8px', fontWeight: 'bold' }}
            onClick={() => setSelectedId(dailyMeta.challenge.id)}
          >
            Open Daily
          </button>
          {dailySolvedToday && (
            <button
              type="button"
              className="win95-button"
              style={{ fontSize: '10px', padding: '1px 8px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
              onClick={handleDownloadDailyCard}
            >
              <DownloadPngIcon size={11} />
              <span>Share Card (PNG)</span>
            </button>
          )}
        </div>
      </div>

      {/* Control Strip & Multi-Filters */}
      <div
        style={{
          background: 'var(--w95-gray, #c0c0c0)',
          borderBottom: '1px solid var(--w95-dark-gray, #808080)',
          padding: '6px 8px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'center',
          fontSize: '11px',
        }}
      >
        {/* Difficulty Filter Tabs */}
        <div style={{ display: 'flex', gap: '2px' }}>
          {['All', 'Easy', 'Medium', 'Hard', 'Expert'].map((diff) => {
            const dotColor =
              diff === 'Easy' ? '#16a34a' :
              diff === 'Medium' ? '#ca8a04' :
              diff === 'Hard' ? '#dc2626' :
              diff === 'Expert' ? '#7c3aed' : null;
            return (
              <button
                key={diff}
                className="win95-button"
                style={{
                  fontSize: '10px',
                  fontWeight: diffFilter === diff ? 'bold' : 'normal',
                  background: diffFilter === diff ? 'var(--w95-light-gray, #e0e0e0)' : undefined,
                  padding: '2px 8px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
                onClick={() => setDiffFilter(diff)}
              >
                {dotColor && (
                  <span
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '50%',
                      background: dotColor,
                      display: 'inline-block',
                      flexShrink: 0,
                    }}
                  />
                )}
                <span>{diff}</span>
              </button>
            );
          })}
        </div>

        <div className="win95-divider-v" style={{ height: '18px' }} />

        {/* Company Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <label style={{ fontWeight: 'bold' }}>Company:</label>
          <select
            className="win95-sunken"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            style={{ fontSize: '10px', padding: '1px 4px' }}
          >
            <option value="All">All Companies</option>
            <option value="Google">Google</option>
            <option value="Meta">Meta</option>
            <option value="Amazon">Amazon</option>
            <option value="Apple">Apple</option>
            <option value="Microsoft">Microsoft</option>
            <option value="Netflix">Netflix</option>
            <option value="Uber">Uber</option>
            <option value="Stripe">Stripe</option>
          </select>
        </div>

        {/* Search Input */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', flex: 1, minWidth: '160px' }}>
          <span style={{ position: 'absolute', left: '6px', display: 'inline-flex', alignItems: 'center', color: '#64748b', pointerEvents: 'none' }}>
            <SearchLensIcon size={11} />
          </span>
          <input
            type="text"
            className="win95-sunken"
            placeholder="Filter 126+ problems..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', fontSize: '10px', padding: '2px 6px 2px 20px' }}
          />
        </div>

        {/* Global Solved Progress Meter */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            background: 'var(--w95-sunken-bg, #ffffff)',
            border: '1px solid var(--w95-dark-gray, #808080)',
            padding: '2px 8px',
            borderRadius: '2px',
            fontSize: '10px',
            fontWeight: 'bold',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <TrophyCupIcon size={12} color="#b45309" />
            <span>Progress:</span>
          </span>
          <span style={{ color: '#008000' }}>
            {solvedIds.length} / {CHALLENGE_INDEX.length} Solved ({progressPercent}%)
          </span>
        </div>
      </div>

      {/* Main Dual-Pane Body */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', padding: '4px', gap: '4px' }}>
        {/* Left Column: Problem Browser & Statement */}
        <div
          style={{
            width: '420px',
            minWidth: '320px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            overflow: 'hidden',
          }}
        >
          {/* Problem Selector List */}
          <div
            className="win95-sunken"
            style={{
              height: '140px',
              overflowY: 'auto',
              background: 'var(--w95-sunken-bg, #ffffff)',
              padding: '4px',
            }}
          >
            {filteredChallenges.length === 0 ? (
              <div style={{ padding: '8px', fontSize: '11px', color: '#808080' }}>
                No challenges match your filter criteria.
              </div>
            ) : (
              filteredChallenges.map((c) => {
                const isSelected = selectedId === c.id;
                const isSolved = solvedIds.includes(c.id);

                return (
                  <div
                    key={c.id}
                    onClick={() => handleSelectChallenge(c)}
                    style={{
                      padding: '3px 6px',
                      fontSize: '11px',
                      cursor: 'pointer',
                      background: isSelected ? '#000080' : 'transparent',
                      color: isSelected ? '#ffffff' : 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderRadius: '1px',
                      marginBottom: '1px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                      <span>{isSolved ? '✅' : '📄'}</span>
                      <span style={{ fontWeight: isSelected ? 'bold' : 'normal', whiteSpace: 'nowrap' }}>
                        #{c.id}. {c.title}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: '9px',
                        padding: '1px 4px',
                        borderRadius: '2px',
                        background: c.difficulty === 'Easy' ? '#e6ffe6' : c.difficulty === 'Medium' ? '#fff0e6' : '#ffe6e6',
                        color: c.difficulty === 'Easy' ? '#006600' : c.difficulty === 'Medium' ? '#cc6600' : '#cc0000',
                        fontWeight: 'bold',
                        marginLeft: '6px',
                      }}
                    >
                      {c.difficulty}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Problem Details Panel */}
          <div
            className="win95-sunken"
            style={{
              flex: 1,
              overflowY: 'auto',
              background: 'var(--w95-sunken-bg, #ffffff)',
              padding: '10px',
              fontSize: '11px',
              lineHeight: '1.5',
            }}
          >
            {!selectedChallenge || isLoadingChallenge ? (
              <div style={{ padding: '30px', textAlign: 'center', fontSize: '12px', color: '#666' }}>
                ⏳ Loading challenge #{selectedId}...
              </div>
            ) : (
              <>
                {/* Metadata Header */}
                <div style={{ borderBottom: '1px solid #c0c0c0', paddingBottom: '6px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <h3 style={{ margin: 0, fontSize: '13px', color: '#000080' }}>
                      #{selectedChallenge.id}. {selectedChallenge.title}
                    </h3>
                    <span
                      style={{
                        padding: '2px 6px',
                        fontSize: '10px',
                        fontWeight: 'bold',
                        borderRadius: '3px',
                        background: selectedChallenge.difficulty === 'Easy' ? '#d4edda' : selectedChallenge.difficulty === 'Medium' ? '#fff3cd' : '#f8d7da',
                        color: selectedChallenge.difficulty === 'Easy' ? '#155724' : selectedChallenge.difficulty === 'Medium' ? '#856404' : '#721c24',
                      }}
                    >
                      {selectedChallenge.difficulty}
                    </span>
                  </div>

                  {/* Tags */}
                  <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '9px', background: '#e0e0e0', padding: '1px 5px', borderRadius: '2px' }}>
                      {selectedChallenge.domain}
                    </span>
                    {selectedChallenge.companyTags.map((tag) => (
                      <span
                        key={tag}
                        style={{ fontSize: '9px', background: '#d0e0f0', color: '#004080', padding: '1px 5px', borderRadius: '2px', fontWeight: 'bold' }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Problem Description */}
                <div style={{ whiteSpace: 'pre-line', marginBottom: '12px' }}>
                  {selectedChallenge.description}
                </div>

                {/* Sample Input Tables */}
                <div style={{ marginBottom: '12px' }}>
                  <h4 style={{ margin: '0 0 4px 0', fontSize: '11px', color: '#333', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <TablesArtifactIcon size={12} />
                    <span>Sample Input Data:</span>
                  </h4>
                  {(selectedChallenge.inputTables || []).map((tbl) => (
                    <div key={tbl.tableName} style={{ marginBottom: '8px' }}>
                      <div style={{ fontWeight: 'bold', fontSize: '10px', color: '#000080' }}>
                        Table: <code>{tbl.tableName}</code>
                      </div>
                      <table className="win95-grid" style={{ width: '100%', fontSize: '10px', marginTop: '2px' }}>
                        <thead>
                          <tr>
                            {(tbl.columns || []).map((c) => (
                              <th key={c.name}>{c.name}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(tbl.rows || []).map((row, idx) => (
                            <tr key={idx}>
                              {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                                <td key={cIdx}>{cell === null ? <i style={{ color: '#808080' }}>NULL</i> : String(cell)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>

                {/* Expected Output Grid */}
                <div style={{ marginBottom: '12px' }}>
                  <h4 style={{ margin: '0 0 4px 0', fontSize: '11px', color: '#333', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <ChartBarsIcon size={12} />
                    <span>Expected Output Table:</span>
                  </h4>
                  <table className="win95-grid" style={{ width: '100%', fontSize: '10px' }}>
                    <thead>
                      <tr>
                        {(selectedChallenge.expectedOutput?.columns || []).map((col) => (
                          <th key={col}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedChallenge.expectedOutput?.rows || []).map((row, rIdx) => (
                        <tr key={rIdx}>
                          {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                            <td key={cIdx}>{cell === null ? <i style={{ color: '#808080' }}>NULL</i> : String(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Hints Accordion */}
                <div style={{ borderTop: '1px solid #c0c0c0', paddingTop: '8px' }}>
                  <h4 style={{ margin: '0 0 6px 0', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <SparkIdeaIcon size={12} color="#b45309" />
                    <span>Hints &amp; Canonical Solution:</span>
                  </h4>
                  {(selectedChallenge.hints || []).map((hint, idx) => {
                    const isRevealed = revealedHints[idx];
                    return (
                      <div key={idx} style={{ marginBottom: '4px' }}>
                        <button
                          className="win95-button"
                          style={{ fontSize: '10px', padding: '1px 6px', textAlign: 'left', width: '100%' }}
                          onClick={() =>
                            setRevealedHints((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                        >
                          {isRevealed ? `▼ Hint #${idx + 1}` : `► Reveal Hint #${idx + 1}`}
                        </button>
                        {isRevealed && (
                          <div
                            style={{
                              padding: '6px',
                              background: '#ffffcc',
                              border: '1px solid #cccc00',
                              fontSize: '10px',
                              marginTop: '2px',
                            }}
                          >
                            {hint}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Reveal Solution Button (Only Unlocked After Solving) */}
                  <div style={{ marginTop: '6px' }}>
                    {solvedIds.includes(selectedChallenge.id) ? (
                      <>
                        <button
                          className="win95-button"
                          style={{ fontSize: '10px', padding: '1px 6px', width: '100%', fontWeight: 'bold' }}
                          onClick={() => setShowSolution((prev) => !prev)}
                        >
                          {showSolution ? '▲ Hide Canonical Solution' : 'Reveal Canonical Solution SQL (Unlocked)'}
                        </button>
                        {showSolution && (
                          <pre
                            className="win95-sunken"
                            style={{
                              padding: '6px',
                              fontSize: '10px',
                              fontFamily: 'var(--w95-mono)',
                              background: '#f4f4f4',
                              overflowX: 'auto',
                              marginTop: '2px',
                            }}
                          >
                            {selectedChallenge.solutionSql}
                          </pre>
                        )}
                      </>
                    ) : (
                      <div
                        style={{
                          fontSize: '10px',
                          color: '#808080',
                          textAlign: 'center',
                          padding: '4px',
                          background: '#f0f0f0',
                          border: '1px dashed #a0a0a0',
                        }}
                      >
                        Solution unlocks after you submit an accepted query.
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Column: Code Editor & Evaluation Results */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px', overflow: 'hidden' }}>
          {/* Action Toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'var(--w95-gray, #c0c0c0)',
              padding: '4px 6px',
              border: '1px solid var(--w95-dark-gray, #808080)',
            }}
          >
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                className="win95-button"
                style={{ fontWeight: 'bold', padding: '3px 12px', fontSize: '11px', background: '#008000', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                onClick={handleRunTest}
                disabled={isEvaluating}
              >
                <RunTriangleIcon size={11} color="#ffffff" />
                <span>{isEvaluating ? 'Evaluating...' : 'Submit Solution'}</span>
              </button>
              <button
                className="win95-button"
                style={{ padding: '3px 10px', fontSize: '11px' }}
                onClick={handleRunTest}
                disabled={isEvaluating}
              >
                Test Query
              </button>
            </div>

            {onTryInStudio && (
              <button
                className="win95-button"
                style={{ padding: '3px 10px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                onClick={handleTryInStudioClick}
                title="Materialize challenge tables and open in main SQL Studio"
              >
                <AppIcon id="ide" variant="inline" size={12} />
                <span>Try in Main Studio</span>
              </button>
            )}
          </div>

          {/* CodeMirror SQL Editor Canvas */}
          <div className="win95-sunken" style={{ flex: 1, minHeight: '220px', position: 'relative' }}>
            <QueryEditor
              value={userSql}
              onChange={setUserSql}
              dialect={'MySQL' as Dialect}
              onRun={handleRunTest}
            />
          </div>

          {/* Evaluation Result & Diff Output Canvas */}
          <div
            className="win95-sunken"
            style={{
              height: '240px',
              background: 'var(--w95-sunken-bg, #ffffff)',
              overflowY: 'auto',
              padding: '8px',
              fontSize: '11px',
              position: 'relative',
            }}
          >
            {!evaluation ? (
              <div style={{ color: '#808080', textAlign: 'center', marginTop: '40px' }}>
                Click <strong>Submit Solution</strong> to evaluate your query against test cases.
              </div>
            ) : evaluation.isCorrect ? (
              <div style={{ background: '#d4edda', border: '1px solid #c3e6cb', padding: '10px', borderRadius: '3px' }}>
                <h3 style={{ margin: 0, color: '#155724', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <VerifiedSealIcon size={14} color="#155724" />
                  <span>ACCEPTED — 100% Match</span>
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '10px', color: '#155724' }}>
                  Execution Runtime: <strong>{evaluation.runtimeMs.toFixed(1)} ms</strong>
                </p>

                {/* User Result Table */}
                {evaluation.userResult && Array.isArray(evaluation.userResult.columns) && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ fontWeight: 'bold', fontSize: '10px', color: '#155724' }}>Your Output:</div>
                    <table className="win95-grid" style={{ width: '100%', fontSize: '10px', marginTop: '2px' }}>
                      <thead>
                        <tr>
                          {(evaluation.userResult.columns || []).map((c) => (
                            <th key={c}>{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(evaluation.userResult.rows || []).map((row, rIdx) => (
                          <tr key={rIdx}>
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
            ) : (
              <div style={{ background: '#f8d7da', border: '1px solid #f5c6cb', padding: '10px', borderRadius: '3px' }}>
                <h3 style={{ margin: 0, color: '#721c24', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <AlertHexIcon size={14} color="#721c24" />
                  <span>{evaluation.status.replace(/_/g, ' ')}</span>
                </h3>
                <p style={{ margin: '4px 0 6px 0', fontSize: '11px', color: '#721c24', fontWeight: 'bold' }}>
                  {evaluation.errorMessage}
                </p>
                {evaluation.diagnosis && (
                  <div
                    style={{
                      margin: '0 0 8px 0',
                      padding: '6px 8px',
                      background: '#fffbeb',
                      border: '1px solid #f59e0b',
                      color: '#78350f',
                      fontSize: '10.5px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '5px',
                      borderRadius: '2px',
                    }}
                  >
                    <SparkIdeaIcon size={12} color="#b45309" />
                    <span>
                      <strong>Mistake Explainer:</strong> {evaluation.diagnosis}
                    </span>
                  </div>
                )}

                {/* Diff Comparison Grid if user query returned output */}
                {evaluation.userResult && Array.isArray(evaluation.userResult.columns) && (
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 'bold', fontSize: '10px', color: '#cc0000' }}>Your Output:</div>
                      <table className="win95-grid" style={{ width: '100%', fontSize: '10px' }}>
                        <thead>
                          <tr>
                            {(evaluation.userResult.columns || []).map((c) => (
                              <th key={c}>{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(evaluation.userResult.rows || []).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {(Array.isArray(row) ? row : []).map((cell, cIdx) => {
                                const isMismatched = evaluation.mismatches?.some(
                                  (m) => m.rowIdx === rIdx + 1 && m.colIdx === cIdx
                                );
                                return (
                                  <td
                                    key={cIdx}
                                    style={{
                                      background: isMismatched ? '#ffcccc' : undefined,
                                      fontWeight: isMismatched ? 'bold' : 'normal',
                                      color: isMismatched ? '#cc0000' : undefined,
                                    }}
                                  >
                                    {cell === null ? 'NULL' : String(cell)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 'bold', fontSize: '10px', color: '#006600' }}>Expected Output:</div>
                      <table className="win95-grid" style={{ width: '100%', fontSize: '10px' }}>
                        <thead>
                          <tr>
                            {(evaluation.expectedOutput?.columns || []).map((c) => (
                              <th key={c}>{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(evaluation.expectedOutput?.rows || []).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                                <td key={cIdx}>{cell === null ? 'NULL' : String(cell)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
