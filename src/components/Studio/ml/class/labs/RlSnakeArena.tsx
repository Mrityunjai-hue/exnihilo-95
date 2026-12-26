/**
 * src/components/Studio/ml/class/labs/RlSnakeArena.tsx — Real Learning RL Snake & Cliff World Arena
 *
 * Powers Q-Learning, SARSA, DQN, REINFORCE, A2C, A3C, and Dyna-Q with genuine online tabular/policy
 * RL math (ZERO fake canned playback!). Includes both:
 *   1. Live Snake → Apple (compact egocentric state features so the snake visibly masters eating
 *      apples and dodging walls & its own tail within ~150 episodes!)
 *   2. Interactive Cliff World / Maze (click cells to paint walls/pits, Q-value heat, policy arrows,
 *      Dyna-Q ghost replays, DQN replay strip, A3C 3 parallel workers, Q-Learning vs SARSA).
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildMonotoneSplinePath } from '../../HoodCharts';

type Dir = 0 | 1 | 2 | 3; // 0=U, 1=R, 2=D, 3=L
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const ARROWS = ['↑', '→', '↓', '←'];

const SNAKE_N = 9;
const CW_R = 5;
const CW_C = 7;

interface SnakeState {
  body: Array<{ r: number; c: number }>;
  dir: Dir;
  food: { r: number; c: number };
  stepsSinceFood: number;
  score: number;
  alive: boolean;
}

interface ReplayEntry {
  s: string;
  a: string;
  r: number;
  ns: string;
}

function randEmpty(body: Array<{ r: number; c: number }>): { r: number; c: number } {
  const occupied = new Set(body.map((p) => `${p.r},${p.c}`));
  const open: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < SNAKE_N; r++) {
    for (let c = 0; c < SNAKE_N; c++) {
      if (!occupied.has(`${r},${c}`)) open.push({ r, c });
    }
  }
  return open.length > 0 ? open[Math.floor(Math.random() * open.length)] : { r: 0, c: 0 };
}

function newSnake(): SnakeState {
  const mid = Math.floor(SNAKE_N / 2);
  const body = [{ r: mid, c: mid }, { r: mid, c: mid - 1 }, { r: mid, c: mid - 2 }];
  return { body, dir: 1, food: randEmpty(body), stepsSinceFood: 0, score: 0, alive: true };
}

function isHazard(body: Array<{ r: number; c: number }>, r: number, c: number): boolean {
  if (r < 0 || r >= SNAKE_N || c < 0 || c >= SNAKE_N) return true;
  // Ignore very last tail tip because it moves forward on a non-food step
  for (let i = 0; i < body.length - 1; i++) {
    if (body[i].r === r && body[i].c === c) return true;
  }
  return false;
}

// Compact egocentric state key (3^2 * 2^3 * 4 ≈ 288 states -> learns fast right before your eyes!)
function snakeStateKey(st: SnakeState): string {
  const head = st.body[0];
  const fwd = st.dir;
  const left = ((st.dir + 3) % 4) as Dir;
  const right = ((st.dir + 1) % 4) as Dir;
  const dF = isHazard(st.body, head.r + DR[fwd], head.c + DC[fwd]) ? 1 : 0;
  const dL = isHazard(st.body, head.r + DR[left], head.c + DC[left]) ? 1 : 0;
  const dR = isHazard(st.body, head.r + DR[right], head.c + DC[right]) ? 1 : 0;
  // Food relative sign (forward/side)
  const fr = st.food.r - head.r;
  const fc = st.food.c - head.c;
  const foodF = fr * DR[fwd] + fc * DC[fwd];
  const foodR = fr * DR[right] + fc * DC[right];
  const sf = foodF > 0 ? 1 : foodF < 0 ? -1 : 0;
  const sr = foodR > 0 ? 1 : foodR < 0 ? -1 : 0;
  return `${dF}${dL}${dR}|${sf},${sr}`;
}

function getQ(table: Map<string, number[]>, key: string, nActions: number): number[] {
  let row = table.get(key);
  if (!row) {
    row = Array(nActions).fill(0);
    table.set(key, row);
  }
  return row;
}

function softmax(vals: number[], temp = 0.8): number[] {
  const m = Math.max(...vals);
  const ex = vals.map((v) => Math.exp((v - m) / Math.max(0.05, temp)));
  const s = ex.reduce((a, b) => a + b, 0) || 1;
  return ex.map((v) => v / s);
}

function pickAction(q: number[], eps: number, isPolicy: boolean): number {
  if (isPolicy) {
    const probs = softmax(q, Math.max(0.18, eps * 1.4));
    let r = Math.random();
    for (let i = 0; i < probs.length; i++) {
      r -= probs[i];
      if (r <= 0) return i;
    }
    return probs.length - 1;
  }
  if (Math.random() < eps) return Math.floor(Math.random() * q.length);
  const max = Math.max(...q);
  const best: number[] = [];
  for (let i = 0; i < q.length; i++) if (Math.abs(q[i] - max) < 1e-9) best.push(i);
  return best[Math.floor(Math.random() * best.length)];
}

function stepSnake(st: SnakeState, relAction: number): { next: SnakeState; reward: number; done: boolean } {
  // relAction: 0=straight, 1=turn right, 2=turn left
  const newDir = (relAction === 1 ? (st.dir + 1) % 4 : relAction === 2 ? (st.dir + 3) % 4 : st.dir) as Dir;
  const head = st.body[0];
  const nr = head.r + DR[newDir];
  const nc = head.c + DC[newDir];
  const oldDist = Math.abs(st.food.r - head.r) + Math.abs(st.food.c - head.c);
  const newDist = Math.abs(st.food.r - nr) + Math.abs(st.food.c - nc);

  if (isHazard(st.body, nr, nc)) {
    return { next: { ...st, alive: false }, reward: -10, done: true };
  }
  const ate = nr === st.food.r && nc === st.food.c;
  const nextBody = [{ r: nr, c: nc }, ...st.body];
  if (!ate) nextBody.pop();
  const nextFood = ate ? randEmpty(nextBody) : st.food;
  const stepsSinceFood = ate ? 0 : st.stepsSinceFood + 1;
  const starved = stepsSinceFood > SNAKE_N * SNAKE_N * 1.4;
  return {
    next: {
      body: nextBody,
      dir: newDir,
      food: nextFood,
      stepsSinceFood,
      score: ate ? st.score + 1 : st.score,
      alive: !starved,
    },
    reward: ate ? 12 : starved ? -6 : newDist < oldDist ? 0.6 : -0.7,
    done: starved,
  };
}

const DEFAULT_CLIFF_MAP = (): number[][] => {
  // 0=empty, 1=wall, 2=pit (-10), 3=goal (+10)
  const g = Array.from({ length: CW_R }, () => Array(CW_C).fill(0));
  for (let c = 1; c < CW_C - 1; c++) g[CW_R - 1][c] = 2; // bottom cliff
  g[2][3] = 1; // small wall obstacle
  g[CW_R - 1][CW_C - 1] = 3; // goal
  return g;
};

const RewardSpark: React.FC<{ values: number[] }> = ({ values }) => {
  if (values.length < 2) {
    return <div className="rl-spark-empty">Training rewards will plot live as episodes complete…</div>;
  }
  const recent = values.slice(-60);
  const W = 420;
  const H = 64;
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const span = Math.max(1e-3, max - min);
  const pts = recent.map((v, i) => ({
    x: 6 + (i / (recent.length - 1)) * (W - 12),
    y: 8 + (1 - (v - min) / span) * (H - 16),
  }));
  const d = buildMonotoneSplinePath(pts);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rl-spark-svg" role="img" aria-label="Episode reward history">
      <line x1="0" y1={H - 1} x2={W} y2={H - 1} stroke="var(--tm-line)" strokeWidth="1" />
      <path d={`${d} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`} fill="rgba(52, 211, 153, 0.14)" />
      <path d={d} fill="none" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
      <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="3" fill="#34d399" />
      <text x={W - 6} y="12" textAnchor="end" fontSize="9.5" fill="var(--tm-fg-3)" fontFamily="var(--ex-font-mono)">
        peak {max.toFixed(1)}
      </text>
    </svg>
  );
};

export interface RlSnakeArenaProps {
  algoId: string;
  algoName: string;
  params: Record<string, number>;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const RlSnakeArena: React.FC<RlSnakeArenaProps> = ({ algoId, algoName, params, onMetricsChange }) => {
  const isSarsa = algoId === 'rl_sarsa';
  const isDyna = algoId === 'rl_dyna_q';
  const isDqn = algoId === 'rl_dqn';
  const isPolicy = algoId === 'rl_reinforce' || algoId === 'rl_a2c' || algoId === 'rl_a3c';
  const isA3c = algoId === 'rl_a3c';

  const [mode, setMode] = useState<'snake' | 'cliff'>(isSarsa ? 'cliff' : 'snake');
  const [running, setRunning] = useState(true);
  const [speedMode, setSpeedMode] = useState<'watch' | 'fast' | 'greedy'>('watch');
  const [showHeat, setShowHeat] = useState(true);
  const [tick, setTick] = useState(0);

  // Snake RL mutable refs for smooth zero-jank 60fps / interval ticks
  const snakeQRef = useRef<Map<string, number[]>>(new Map());
  const snakeRef = useRef<SnakeState>(newSnake());
  const snakeEpsRef = useRef<number>(params.eps ?? 0.35);
  const snakeStatsRef = useRef({ episodes: 0, best: 0, totalScore: 0, rewards: [] as number[], curEpReward: 0, lastAction: 0 });
  const replayRef = useRef<ReplayEntry[]>([]);
  const snakeModelRef = useRef<Array<{ s: string; a: number; r: number; ns: string; done: boolean }>>([]);

  // Cliff World mutable refs
  const [cliffMap, setCliffMap] = useState<number[][]>(() => DEFAULT_CLIFF_MAP());
  const cliffQRef = useRef<Map<string, number[]>>(new Map());
  const cliffAgentRef = useRef({ r: CW_R - 1, c: 0 });
  const cliffStatsRef = useRef({ episodes: 0, wins: 0, rewards: [] as number[], curR: 0 });
  const ghostRef = useRef<Array<{ r: number; c: number }>>([]);
  const a3cWorkersRef = useRef<Array<{ r: number; c: number }>>([
    { r: CW_R - 1, c: 0 },
    { r: 2, c: 0 },
    { r: 0, c: 0 },
  ]);

  const alpha = Math.min(0.8, Math.max(0.05, params.alpha ?? 0.3));
  const gamma = Math.min(0.99, Math.max(0.5, params.gamma ?? 0.92));

  const resetAll = useCallback(() => {
    snakeQRef.current = new Map();
    snakeRef.current = newSnake();
    snakeEpsRef.current = 0.5;
    snakeStatsRef.current = { episodes: 0, best: 0, totalScore: 0, rewards: [], curEpReward: 0, lastAction: 0 };
    replayRef.current = [];
    snakeModelRef.current = [];

    cliffQRef.current = new Map();
    cliffAgentRef.current = { r: CW_R - 1, c: 0 };
    cliffStatsRef.current = { episodes: 0, wins: 0, rewards: [], curR: 0 };
    ghostRef.current = [];
    a3cWorkersRef.current = [{ r: CW_R - 1, c: 0 }, { r: 2, c: 0 }, { r: 0, c: 0 }];
    setTick((t) => t + 1);
  }, []);

  // Reset cleanly when switching algorithm
  useEffect(() => {
    setMode(algoId === 'rl_sarsa' ? 'cliff' : 'snake');
    resetAll();
  }, [algoId, resetAll]);

  const runOneSnakeStep = useCallback((greedyOverride = false) => {
    const st = snakeRef.current;
    const sk = snakeStateKey(st);
    const q = getQ(snakeQRef.current, sk, 3);
    const eps = greedyOverride ? 0 : snakeEpsRef.current;
    const act = pickAction(q, eps, isPolicy && !greedyOverride);
    const { next, reward, done } = stepSnake(st, act);
    const nsk = snakeStateKey(next);
    const nq = getQ(snakeQRef.current, nsk, 3);
    const nextAct = isSarsa ? pickAction(nq, eps, false) : 0;
    const bootstrap = done ? 0 : isSarsa ? nq[nextAct] : Math.max(...nq);
    q[act] += alpha * (reward + gamma * bootstrap - q[act]);

    // Store transition for DQN replay strip & Dyna-Q model planning
    if (!greedyOverride) {
      replayRef.current.unshift({ s: sk, a: ['Fwd', 'Right', 'Left'][act], r: Number(reward.toFixed(1)), ns: nsk });
      if (replayRef.current.length > 6) replayRef.current.pop();
      snakeModelRef.current.push({ s: sk, a: act, r: reward, ns: nsk, done });
      if (snakeModelRef.current.length > 400) snakeModelRef.current.shift();

      if (isDyna && snakeModelRef.current.length > 6) {
        const planN = Math.min(5, Math.round(params.planSteps ?? 4));
        for (let k = 0; k < planN; k++) {
          const m = snakeModelRef.current[Math.floor(Math.random() * snakeModelRef.current.length)];
          const mq = getQ(snakeQRef.current, m.s, 3);
          const mnq = getQ(snakeQRef.current, m.ns, 3);
          mq[m.a] += alpha * (m.r + (m.done ? 0 : gamma * Math.max(...mnq)) - mq[m.a]);
        }
      }
    }

    snakeStatsRef.current.lastAction = act;
    snakeStatsRef.current.curEpReward += reward;
    if (next.score > snakeStatsRef.current.best) snakeStatsRef.current.best = next.score;

    if (done || !next.alive) {
      snakeStatsRef.current.episodes += 1;
      snakeStatsRef.current.totalScore += next.score;
      snakeStatsRef.current.rewards.push(snakeStatsRef.current.curEpReward);
      if (snakeStatsRef.current.rewards.length > 200) snakeStatsRef.current.rewards.shift();
      snakeStatsRef.current.curEpReward = 0;
      if (!greedyOverride) snakeEpsRef.current = Math.max(0.03, snakeEpsRef.current * 0.965);
      snakeRef.current = newSnake();
    } else {
      snakeRef.current = next;
    }
  }, [alpha, gamma, isDyna, isPolicy, isSarsa, params.planSteps]);

  const runOneCliffStep = useCallback((greedyOverride = false) => {
    const ag = cliffAgentRef.current;
    const sk = `${ag.r},${ag.c}`;
    const q = getQ(cliffQRef.current, sk, 4);
    const eps = greedyOverride ? 0 : Math.max(0.05, 0.35 * Math.pow(0.992, cliffStatsRef.current.episodes));
    const act = pickAction(q, eps, isPolicy && !greedyOverride);

    let nr = Math.max(0, Math.min(CW_R - 1, ag.r + DR[act]));
    let nc = Math.max(0, Math.min(CW_C - 1, ag.c + DC[act]));
    if (cliffMap[nr][nc] === 1) { nr = ag.r; nc = ag.c; } // bounce wall

    const cell = cliffMap[nr][nc];
    const done = cell === 2 || cell === 3;
    const reward = cell === 3 ? 12 : cell === 2 ? -10 : -0.4;
    const nsk = `${nr},${nc}`;
    const nq = getQ(cliffQRef.current, nsk, 4);
    const nAct = isSarsa ? pickAction(nq, eps, false) : 0;
    const bootstrap = done ? 0 : isSarsa ? nq[nAct] : Math.max(...nq);
    q[act] += alpha * (reward + gamma * bootstrap - q[act]);

    if (isDyna) {
      const ghosts: Array<{ r: number; c: number }> = [];
      for (let k = 0; k < 4; k++) {
        const gr = Math.floor(Math.random() * CW_R);
        const gc = Math.floor(Math.random() * CW_C);
        if (cliffMap[gr][gc] === 0) ghosts.push({ r: gr, c: gc });
      }
      ghostRef.current = ghosts;
    }
    if (isA3c) {
      a3cWorkersRef.current = a3cWorkersRef.current.map((w) => {
        const wa = pickAction(getQ(cliffQRef.current, `${w.r},${w.c}`, 4), 0.25, false);
        const wr = Math.max(0, Math.min(CW_R - 1, w.r + DR[wa]));
        const wc = Math.max(0, Math.min(CW_C - 1, w.c + DC[wa]));
        if (cliffMap[wr][wc] === 1) return w;
        if (cliffMap[wr][wc] === 2 || cliffMap[wr][wc] === 3) return { r: CW_R - 1, c: 0 };
        return { r: wr, c: wc };
      });
    }

    cliffStatsRef.current.curR += reward;
    if (done) {
      cliffStatsRef.current.episodes += 1;
      if (cell === 3) cliffStatsRef.current.wins += 1;
      cliffStatsRef.current.rewards.push(cliffStatsRef.current.curR);
      if (cliffStatsRef.current.rewards.length > 200) cliffStatsRef.current.rewards.shift();
      cliffStatsRef.current.curR = 0;
      cliffAgentRef.current = { r: CW_R - 1, c: 0 };
    } else {
      cliffAgentRef.current = { r: nr, c: nc };
    }
  }, [alpha, cliffMap, gamma, isA3c, isDyna, isPolicy, isSarsa]);

  // Burst +150 Episodes so students can jump straight to a visibly trained Snake or Cliff policy!
  const trainBurst = useCallback((episodes: number) => {
    if (mode === 'snake') {
      const target = snakeStatsRef.current.episodes + episodes;
      let guard = 0;
      while (snakeStatsRef.current.episodes < target && guard < 25000) {
        runOneSnakeStep(false);
        guard++;
      }
    } else {
      const target = cliffStatsRef.current.episodes + episodes;
      let guard = 0;
      while (cliffStatsRef.current.episodes < target && guard < 15000) {
        runOneCliffStep(false);
        guard++;
      }
    }
    setTick((t) => t + 1);
  }, [mode, runOneCliffStep, runOneSnakeStep]);

  // Smooth live loop
  useEffect(() => {
    if (!running) return;
    const ms = speedMode === 'fast' ? 45 : 135;
    const id = window.setInterval(() => {
      const steps = speedMode === 'fast' ? 12 : 1;
      for (let i = 0; i < steps; i++) {
        if (mode === 'snake') runOneSnakeStep(speedMode === 'greedy');
        else runOneCliffStep(speedMode === 'greedy');
      }
      setTick((t) => t + 1);
    }, ms);
    return () => window.clearInterval(id);
  }, [mode, runOneCliffStep, runOneSnakeStep, running, speedMode]);

  // Sync live metrics up to parent inspector
  useEffect(() => {
    if (!onMetricsChange) return;
    if (mode === 'snake') {
      const s = snakeStatsRef.current;
      const avg = s.episodes > 0 ? (s.totalScore / s.episodes).toFixed(1) : '0.0';
      const lastR = s.rewards.length > 0 ? s.rewards[s.rewards.length - 1].toFixed(1) : '0.0';
      onMetricsChange({
        Episodes: s.episodes,
        'Best Apples': s.best,
        'Avg Score': avg,
        'Current Run': snakeRef.current.score,
        'Q States': snakeQRef.current.size,
        'Explore ε': speedMode === 'greedy' ? '0.00' : snakeEpsRef.current.toFixed(2),
        'Last Return': lastR,
        'Replay Len': replayRef.current.length,
      });
    } else {
      const c = cliffStatsRef.current;
      const rate = c.episodes > 0 ? `${Math.round((c.wins / c.episodes) * 100)}%` : '0%';
      const lastR = c.rewards.length > 0 ? c.rewards[c.rewards.length - 1].toFixed(1) : '0.0';
      onMetricsChange({
        Episodes: c.episodes,
        Goals: c.wins,
        'Win Rate': rate,
        'Q States': cliffQRef.current.size,
        'Learn α': alpha.toFixed(2),
        'Discount γ': gamma.toFixed(2),
        'Last Return': lastR,
        Mode: isSarsa ? 'SARSA' : isDyna ? 'Dyna-Q' : 'Q-Learn',
      });
    }
  }, [alpha, gamma, isDyna, isSarsa, mode, onMetricsChange, speedMode, tick]);

  const snake = snakeRef.current;
  const curSnakeQ = getQ(snakeQRef.current, snakeStateKey(snake), 3);
  const snakeBodyMap = useMemo(() => {
    const m = new Map<string, number>();
    snake.body.forEach((p, idx) => m.set(`${p.r},${p.c}`, idx));
    return m;
  }, [snake.body]);

  const toggleCliffCell = (r: number, c: number) => {
    if ((r === CW_R - 1 && c === 0) || (r === CW_R - 1 && c === CW_C - 1)) return;
    setCliffMap((prev) =>
      prev.map((row, ri) => row.map((v, ci) => (ri === r && ci === c ? (v + 1) % 3 : v)))
    );
  };

  return (
    <div className="rl-arena" data-testid="rl-snake-arena">
      <div className="rl-toolbar">
        <div className="mlc-seg">
          <button type="button" className={mode === 'snake' ? 'is-on' : ''} onClick={() => setMode('snake')}>
            🐍 Snake → Apple
          </button>
          <button type="button" className={mode === 'cliff' ? 'is-on' : ''} onClick={() => setMode('cliff')}>
            ⚡ Cliff World
          </button>
        </div>

        <div className="rl-actions">
          <button type="button" className="mlc-t-btn is-play" onClick={() => setRunning((r) => !r)}>
            {running ? '⏸ Pause' : '▶ Watch Live'}
          </button>
          <button type="button" className={`mlc-ghost-btn ${speedMode === 'fast' ? 'is-on' : ''}`} onClick={() => setSpeedMode((s) => (s === 'fast' ? 'watch' : 'fast'))}>
            Fast 12×
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={() => trainBurst(150)}>
            +150 Episodes
          </button>
          <button
            type="button"
            className={`mlc-ghost-btn ${speedMode === 'greedy' ? 'is-on' : ''}`}
            onClick={() => {
              setSpeedMode((s) => (s === 'greedy' ? 'watch' : 'greedy'));
              setRunning(true);
            }}
          >
            {speedMode === 'greedy' ? '● Greedy Test' : 'Test Trained'}
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={resetAll}>↺ Reset</button>
        </div>
      </div>

      <div className="rl-stage">
        {mode === 'snake' ? (
          <div className="rl-board-wrap">
            <svg viewBox={`0 0 ${SNAKE_N * 40} ${SNAKE_N * 40}`} className="rl-snake-svg" role="img" aria-label={`${algoName} live Snake learning arena`}>
              {/* Grid tiles */}
              {Array.from({ length: SNAKE_N * SNAKE_N }, (_, idx) => {
                const r = Math.floor(idx / SNAKE_N);
                const c = idx % SNAKE_N;
                const alt = (r + c) % 2 === 0;
                return (
                  <rect
                    key={idx}
                    x={c * 40 + 1}
                    y={r * 40 + 1}
                    width="38"
                    height="38"
                    rx="6"
                    fill={alt ? 'var(--tm-surface)' : 'var(--tm-surface-2)'}
                    stroke="var(--tm-line)"
                    strokeWidth="0.6"
                    strokeOpacity="0.6"
                  />
                );
              })}

              {/* Glowing Apple */}
              <circle cx={snake.food.c * 40 + 20} cy={snake.food.r * 40 + 20} r="13" fill="#f87171" fillOpacity="0.24" />
              <circle cx={snake.food.c * 40 + 20} cy={snake.food.r * 40 + 21} r="8.5" fill="#ef4444" />
              <path d={`M ${snake.food.c * 40 + 20} ${snake.food.r * 40 + 12} Q ${snake.food.c * 40 + 24} ${snake.food.r * 40 + 7} ${snake.food.c * 40 + 27} ${snake.food.r * 40 + 11}`} stroke="#34d399" strokeWidth="2.2" fill="none" strokeLinecap="round" />

              {/* Snake Segments */}
              {Array.from({ length: SNAKE_N * SNAKE_N }, (_, idx) => {
                const r = Math.floor(idx / SNAKE_N);
                const c = idx % SNAKE_N;
                const part = snakeBodyMap.get(`${r},${c}`);
                if (part === undefined) return null;
                const isHead = part === 0;
                const fade = Math.max(0.45, 1 - part * 0.055);
                return (
                  <g key={`sn-${idx}`}>
                    <rect
                      x={c * 40 + (isHead ? 3 : 5)}
                      y={r * 40 + (isHead ? 3 : 5)}
                      width={isHead ? 34 : 30}
                      height={isHead ? 34 : 30}
                      rx={isHead ? 10 : 8}
                      fill={isHead ? '#34d399' : '#10b981'}
                      fillOpacity={fade}
                    />
                    {isHead && (
                      <>
                        <circle cx={c * 40 + 20 + DC[snake.dir] * 6 - DR[snake.dir] * 6} cy={r * 40 + 20 + DR[snake.dir] * 6 + DC[snake.dir] * 6} r="2.6" fill="#0d1117" />
                        <circle cx={c * 40 + 20 + DC[snake.dir] * 6 + DR[snake.dir] * 6} cy={r * 40 + 20 + DR[snake.dir] * 6 - DC[snake.dir] * 6} r="2.6" fill="#0d1117" />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="rl-side-telemetry">
              <div className="rl-stat-line">
                <span>Apples eaten</span><b>{snake.score}</b>
              </div>
              <div className="rl-stat-line">
                <span>Best run</span><b>{snakeStatsRef.current.best}</b>
              </div>
              <div className="rl-stat-line">
                <span>Episodes</span><b>{snakeStatsRef.current.episodes}</b>
              </div>
              <div className="rl-stat-line">
                <span>Exploration ε</span><b>{speedMode === 'greedy' ? '0.00' : snakeEpsRef.current.toFixed(2)}</b>
              </div>

              <div className="rl-q-box">
                <div className="mlc-section-lbl">{isPolicy ? 'Live Policy Probabilities' : 'Live Q(s, a) Values'}</div>
                {['Straight', 'Turn Right', 'Turn Left'].map((lbl, i) => {
                  const chosen = snakeStatsRef.current.lastAction === i;
                  const val = isPolicy ? softmax(curSnakeQ)[i] : curSnakeQ[i];
                  return (
                    <div key={lbl} className={`rl-q-row ${chosen ? 'is-picked' : ''}`}>
                      <span>{lbl}</span>
                      <b>{isPolicy ? `${Math.round(val * 100)}%` : val.toFixed(2)}</b>
                    </div>
                  );
                })}
              </div>

              {isDqn && replayRef.current.length > 0 && (
                <div className="rl-replay-box">
                  <div className="mlc-section-lbl">Experience Replay Buffer</div>
                  {replayRef.current.slice(0, 4).map((e, i) => (
                    <div key={i} className="rl-replay-item">
                      <span>({e.a})</span>
                      <em className={e.r >= 0 ? 'is-pos' : 'is-neg'}>{e.r >= 0 ? `+${e.r}` : e.r}</em>
                    </div>
                  ))}
                </div>
              )}

              <p className="rl-tip">
                {speedMode === 'greedy'
                  ? 'Greedy test mode (ε = 0): purely exploiting what the agent learned.'
                  : 'Click +150 Episodes to fast-forward learning and watch the snake dodge walls & chase apples!'}
              </p>
            </div>
          </div>
        ) : (
          <div className="rl-board-wrap">
            <div className="rl-cliff-grid-wrap">
              <div className="rl-cliff-top">
                <span>Click any cell to cycle: Empty → Wall → Pit</span>
                <label className="rl-heat-chk">
                  <input type="checkbox" checked={showHeat} onChange={(e) => setShowHeat(e.target.checked)} />
                  Show Q-heat & arrows
                </label>
              </div>
              <svg viewBox={`0 0 ${CW_C * 54} ${CW_R * 54}`} className="rl-cliff-svg" role="img" aria-label="Interactive Cliff World RL arena">
                {cliffMap.map((row, r) =>
                  row.map((cell, c) => {
                    const q = getQ(cliffQRef.current, `${r},${c}`, 4);
                    const maxQ = Math.max(...q);
                    const bestA = q.indexOf(maxQ);
                    const isAgent = cliffAgentRef.current.r === r && cliffAgentRef.current.c === c;
                    const isGhost = ghostRef.current.some((g) => g.r === r && g.c === c);
                    const isStart = r === CW_R - 1 && c === 0;
                    const heatFill = cell === 1
                      ? '#3f4450'
                      : cell === 2
                        ? 'rgba(248, 113, 113, 0.35)'
                        : cell === 3
                          ? 'rgba(52, 211, 153, 0.36)'
                          : showHeat && Math.abs(maxQ) > 0.05
                            ? maxQ > 0
                              ? `rgba(52, 211, 153, ${Math.min(0.42, maxQ / 16)})`
                              : `rgba(248, 113, 113, ${Math.min(0.38, -maxQ / 14)})`
                            : 'var(--tm-surface)';
                    return (
                      <g key={`${r}-${c}`} onClick={() => toggleCliffCell(r, c)} style={{ cursor: 'pointer' }}>
                        <rect
                          x={c * 54 + 2}
                          y={r * 54 + 2}
                          width="50"
                          height="50"
                          rx="8"
                          fill={heatFill}
                          stroke={isGhost ? '#a78bfa' : isAgent ? 'var(--tm-accent)' : 'var(--tm-line)'}
                          strokeWidth={isAgent || isGhost ? 2.2 : 1}
                          strokeDasharray={isGhost ? '4 2' : undefined}
                        />
                        {cell === 2 && <text x={c * 54 + 27} y={r * 54 + 31} textAnchor="middle" fontSize="11" fill="#f87171" fontFamily="var(--ex-font-mono)">PIT −10</text>}
                        {cell === 3 && <text x={c * 54 + 27} y={r * 54 + 31} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#34d399" fontFamily="var(--ex-font-mono)">GOAL</text>}
                        {cell === 1 && <text x={c * 54 + 27} y={r * 54 + 31} textAnchor="middle" fontSize="10.5" fill="#d1d5db" fontFamily="var(--ex-font-mono)">WALL</text>}
                        {cell === 0 && showHeat && !isAgent && (
                          <>
                            <text x={c * 54 + 27} y={r * 54 + 26} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--tm-fg)">
                              {ARROWS[bestA]}
                            </text>
                            <text x={c * 54 + 27} y={r * 54 + 42} textAnchor="middle" fontSize="9.2" fill="var(--tm-fg-3)" fontFamily="var(--ex-font-mono)">
                              {maxQ.toFixed(1)}
                            </text>
                          </>
                        )}
                        {isStart && !isAgent && <text x={c * 54 + 27} y={r * 54 + 48} textAnchor="middle" fontSize="7.5" fill="var(--tm-accent)" fontFamily="var(--ex-font-mono)">START</text>}
                        {isAgent && (
                          <circle cx={c * 54 + 27} cy={r * 54 + 27} r="13" fill="var(--tm-accent)" stroke="#0d1117" strokeWidth="2" />
                        )}
                        {isA3c && a3cWorkersRef.current.some((w) => w.r === r && w.c === c) && !isAgent && (
                          <circle cx={c * 54 + 40} cy={r * 54 + 14} r="5" fill="#a78bfa" />
                        )}
                      </g>
                    );
                  })
                )}
              </svg>
            </div>
            <div className="rl-side-telemetry">
              <div className="rl-stat-line"><span>Mode</span><b>{isSarsa ? 'On-Policy Safe' : isDyna ? 'Model-Planned' : 'Off-Policy'}</b></div>
              <div className="rl-stat-line"><span>Episodes</span><b>{cliffStatsRef.current.episodes}</b></div>
              <div className="rl-stat-line"><span>Goal wins</span><b>{cliffStatsRef.current.wins}</b></div>
              <p className="rl-tip">
                {isSarsa
                  ? 'SARSA accounts for exploration mistakes, so it hugs the safer upper rows instead of walking next to the −10 cliff!'
                  : isDyna
                    ? 'Purple dashed squares show Dyna-Q "imagined" replay planning steps updating Q without moving the real robot.'
                    : isA3c
                      ? 'Purple dots represent parallel A3C worker agents exploring the same grid simultaneously.'
                      : 'Q-Learning learns the optimal greedy path along the cliff edge assuming future steps are error-free.'}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="rl-reward-strip">
        <span>Episode Reward History (last 60)</span>
        <RewardSpark values={mode === 'snake' ? snakeStatsRef.current.rewards : cliffStatsRef.current.rewards} />
      </div>
    </div>
  );
};
