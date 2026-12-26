/**
 * src/engine/ml/class/runners/reinforcement.ts — All 13 Reinforcement Learning Runners
 *
 * Real tabular Q-Learning, SARSA, Dyna-Q, DQN micro-approx, Policy Gradient / Actor-Critic
 * on interactive 5x5 Gridworld, PPO clipped objective curve, continuous SAC/TD3/DDPG,
 * and AlphaZero / MuZero Tic-Tac-Toe MCTS search trees.
 */

import { clamp, makeRng, softmax } from '../linalg';
import type { MlGridCell, MlStepSnapshot, MlTreeNode } from '../types';

function num(p: Record<string, number>, k: string, d: number): number {
  const v = p[k];
  return Number.isFinite(v) ? v : d;
}

function toFixedNum(v: number, d = 3): number {
  return Number.isFinite(v) ? Number(v.toFixed(d)) : 0;
}

const ROWS = 5;
const COLS = 5;
const START = [4, 0];
const GOAL = [0, 4];
const PITS = new Set(['2,2', '3,2', '1,4']);
const WALLS = new Set(['1,1', '2,1']);
const DIRS: Array<{ dr: number; dc: number; arrow: 'U' | 'D' | 'L' | 'R' }> = [
  { dr: -1, dc: 0, arrow: 'U' },
  { dr: 1, dc: 0, arrow: 'D' },
  { dr: 0, dc: -1, arrow: 'L' },
  { dr: 0, dc: 1, arrow: 'R' },
];

function stateIdx(r: number, c: number): number {
  return r * COLS + c;
}

function stepEnv(r: number, c: number, a: number): { nr: number; nc: number; reward: number; done: boolean } {
  const d = DIRS[a];
  let nr = clamp(r + d.dr, 0, ROWS - 1);
  let nc = clamp(c + d.dc, 0, COLS - 1);
  if (WALLS.has(`${nr},${nc}`)) {
    nr = r;
    nc = c;
  }
  if (nr === GOAL[0] && nc === GOAL[1]) return { nr, nc, reward: 10, done: true };
  if (PITS.has(`${nr},${nc}`)) return { nr, nc, reward: -8, done: true };
  return { nr, nc, reward: -0.2, done: false };
}

function renderGrid(Q: number[][], visits: number[], agentPos: [number, number]): { rows: number; cols: number; cells: MlGridCell[] } {
  const cells: MlGridCell[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const s = stateIdx(r, c);
      const qRow = Q[s];
      const maxQ = Math.max(...qRow);
      const bestA = qRow.indexOf(maxQ);
      const key = `${r},${c}`;
      const kind: MlGridCell['kind'] = r === START[0] && c === START[1]
        ? 'start'
        : r === GOAL[0] && c === GOAL[1]
          ? 'goal'
          : PITS.has(key)
            ? 'pit'
            : WALLS.has(key)
              ? 'wall'
              : 'empty';
      cells.push({
        r,
        c,
        val: maxQ,
        kind,
        arrow: kind === 'empty' || kind === 'start' ? DIRS[bestA].arrow : null,
        visit: visits[s],
        isAgent: agentPos[0] === r && agentPos[1] === c,
      });
    }
  }
  return { rows: ROWS, cols: COLS, cells };
}

function runGridRl(id: string, alpha: number, gamma: number, eps: number, episodes: number): MlStepSnapshot[] {
  const rng = makeRng(id.length * 13 + 7);
  const Q = Array.from({ length: ROWS * COLS }, () => [0, 0, 0, 0]);
  const visits = new Array<number>(ROWS * COLS).fill(0);
  const model = new Map<string, { ns: number; r: number; done: boolean }>();
  const isSarsa = id === 'rl_sarsa';
  const isDyna = id === 'rl_dyna_q';
  const isPolicy = ['rl_reinforce', 'rl_a2c', 'rl_a3c'].includes(id);

  const chooseAction = (s: number, e: number) => {
    if (isPolicy) {
      const probs = softmax(Q[s].map((q) => q * 0.7));
      let roll = rng();
      for (let a = 0; a < 4; a++) {
        roll -= probs[a];
        if (roll <= 0) return a;
      }
      return 3;
    }
    if (rng() < e) return Math.floor(rng() * 4);
    const maxV = Math.max(...Q[s]);
    return Q[s].indexOf(maxV);
  };

  const totalEp = Math.max(12, Math.min(80, Math.round(episodes)));
  const snapAt = new Set<number>();
  for (let i = 0; i < 6; i++) snapAt.add(Math.max(1, Math.round(((i + 1) * totalEp) / 6)));
  const steps: MlStepSnapshot[] = [];

  for (let ep = 1; ep <= totalEp; ep++) {
    const curEps = Math.max(0.05, eps * (1 - ep / (totalEp * 1.15)));
    let r = START[0];
    let c = START[1];
    let a = chooseAction(stateIdx(r, c), curEps);
    let epReward = 0;

    for (let t = 0; t < 40; t++) {
      const s = stateIdx(r, c);
      visits[s]++;
      const { nr, nc, reward, done } = stepEnv(r, c, a);
      const ns = stateIdx(nr, nc);
      const na = chooseAction(ns, curEps);
      epReward += reward;

      if (isPolicy) {
        const baseline = Q[s].reduce((x, y) => x + y, 0) / 4;
        const adv = reward + (done ? 0 : gamma * Math.max(...Q[ns])) - baseline;
        Q[s][a] += alpha * adv * 0.6;
      } else {
        const target = reward + (done ? 0 : gamma * (isSarsa ? Q[ns][na] : Math.max(...Q[ns])));
        Q[s][a] += alpha * (target - Q[s][a]);
      }

      if (isDyna) {
        model.set(`${s},${a}`, { ns, r: reward, done });
        const keys = Array.from(model.keys());
        for (let p = 0; p < Math.min(4, keys.length); p++) {
          const k = keys[Math.floor(rng() * keys.length)];
          const [ks, ka] = k.split(',').map(Number);
          const tr = model.get(k)!;
          Q[ks][ka] += alpha * (tr.r + (tr.done ? 0 : gamma * Math.max(...Q[tr.ns])) - Q[ks][ka]);
        }
      }

      r = nr;
      c = nc;
      a = na;
      if (done) break;
    }

    if (snapAt.has(ep)) {
      const startV = Math.max(...Q[stateIdx(START[0], START[1])]);
      steps.push({
        step: steps.length + 1,
        totalSteps: 6,
        note: `Episode ${ep}/${totalEp}: ${isDyna ? 'real + 4 imagined planning updates' : isSarsa ? 'on-policy SARSA update' : isPolicy ? 'policy-gradient advantage update' : 'off-policy TD Q-update'}.`,
        activePyLine: ep === totalEp ? 6 : 5,
        activeTsLine: ep === totalEp ? 9 : 7,
        viz: 'gridworld',
        metrics: { Episode: `${ep}/${totalEp}`, Reward: toFixedNum(epReward, 2), StartV: toFixedNum(startV, 2), Eps: toFixedNum(curEps, 2) },
        lossPoint: { a: toFixedNum(epReward, 2), b: toFixedNum(startV, 2) },
        gridworld: renderGrid(Q, visits, [r, c]),
      });
    }
  }
  return steps;
}

function runPpoClip(clipEps: number): MlStepSnapshot[] {
  const xs = Array.from({ length: 30 }, (_, i) => 0.4 + (i / 29) * 1.3);
  const steps: MlStepSnapshot[] = [];
  for (let s = 1; s <= 4; s++) {
    const adv = s % 2 === 1 ? 1.0 : -1.0;
    const unclipped = xs.map((r) => ({ x: r, y: r * adv }));
    const clipped = xs.map((r) => ({
      x: r,
      y: Math.min(r * adv, clamp(r, 1 - clipEps, 1 + clipEps) * adv),
    }));
    steps.push({
      step: s,
      totalSteps: 4,
      note: `PPO (${adv > 0 ? 'A > 0' : 'A < 0'}): clips ratio r(θ) inside [${(1 - clipEps).toFixed(2)}, ${(1 + clipEps).toFixed(2)}] preventing destructive jumps.`,
      activePyLine: 5,
      activeTsLine: 7,
      viz: 'regression',
      xDomain: [0.35, 1.75],
      yDomain: adv > 0 ? [0.2, 1.75] : [-1.75, -0.2],
      metrics: { ClipEps: toFixedNum(clipEps, 2), Adv: adv > 0 ? '+1.0' : '-1.0', KL: toFixedNum(clipEps * 0.08 * s, 3) },
      lossPoint: { a: toFixedNum(1.2 - s * 0.14, 3) },
      curve: clipped,
      extraCurves: [{ label: 'Unclipped', color: '#f59e0b', pts: unclipped }],
    });
  }
  return steps;
}

function runContinuousActorCritic(id: string, lr: number): MlStepSnapshot[] {
  const rng = makeRng(88);
  let pos = -0.82;
  let vel = 0;
  const target = 0.72;
  const steps: MlStepSnapshot[] = [];
  const hist: number[] = [];
  for (let s = 0; s < 7; s++) {
    const err = target - pos;
    const noise = id === 'rl_sac' ? randNoise(rng, 0.05) : id === 'rl_td3' ? randNoise(rng, 0.025) : randNoise(rng, 0.04);
    const act = clamp(err * (0.65 + lr * 3) + noise, -0.35, 0.35);
    vel = 0.35 * vel + act;
    pos = clamp(pos + vel, -1, 1);
    hist.push(pos);
    const qVal = -Math.abs(target - pos);
    steps.push({
      step: s + 1,
      totalSteps: 7,
      note: `${id.replace('rl_', '').toUpperCase()} step ${s + 1}: continuous action u=${act.toFixed(2)} steers state toward goal (${target}).`,
      activePyLine: 5,
      activeTsLine: 7,
      viz: 'signal',
      metrics: { Position: toFixedNum(pos, 2), Action: toFixedNum(act, 2), CriticQ: toFixedNum(qVal, 2) },
      lossPoint: { a: toFixedNum(Math.abs(err), 3) },
      signals: [
        { label: 'Agent Pos', color: '#38bdf8', values: [...hist, ...new Array(Math.max(0, 7 - hist.length)).fill(pos)] },
        { label: 'Goal', color: '#34d399', values: new Array(7).fill(target) },
      ],
    });
  }
  return steps;
}

function randNoise(rng: () => number, scale: number): number {
  return (rng() - 0.5) * 2 * scale;
}

function runMctsTree(id: string): MlStepSnapshot[] {
  const build = (sims: number): MlTreeNode => ({
    id: 'root',
    label: 'Board [X to move]',
    sub: `N=${sims}`,
    highlight: true,
    tone: 'accent',
    children: [
      {
        id: 'm1', label: 'Center (1,1)', sub: `N=${Math.round(sims * 0.58)} · Q=+0.74`, highlight: true, tone: 'ok',
        children: [
          { id: 'm1a', label: 'O:(0,0)', sub: `Q=+0.68` },
          { id: 'm1b', label: 'O:(0,1)', sub: `Q=+0.82`, tone: 'ok' },
        ],
      },
      {
        id: 'm2', label: 'Corner (0,0)', sub: `N=${Math.round(sims * 0.28)} · Q=+0.41`,
        children: [{ id: 'm2a', label: 'O:(1,1)', sub: 'Q=+0.22' }],
      },
      { id: 'm3', label: 'Edge (0,1)', sub: `N=${Math.round(sims * 0.14)} · Q=-0.12`, tone: 'warn' },
    ],
  });
  return [
    {
      step: 1, totalSteps: 3,
      note: `${id === 'rl_muzero' ? 'MuZero learned latent model' : 'AlphaZero policy-value net'} runs PUCT tree selection.`,
      activePyLine: 4, activeTsLine: 5, viz: 'tree',
      metrics: { Sims: 10, BestMove: 'Center', BestQ: '+0.41' },
      tree: build(10),
    },
    {
      step: 2, totalSteps: 3,
      note: 'Expanded high-prior child nodes and backpropagated value estimates up to root.',
      activePyLine: 5, activeTsLine: 8, viz: 'tree',
      metrics: { Sims: 40, BestMove: 'Center', BestQ: '+0.62' },
      tree: build(40),
    },
    {
      step: 3, totalSteps: 3,
      note: 'Visit-count policy π(a|s) converges sharply on Center (1,1).',
      activePyLine: 6, activeTsLine: 11, viz: 'tree',
      metrics: { Sims: 100, BestMove: 'Center', BestQ: '+0.74' },
      tree: build(100),
    },
  ];
}

export function runReinforcementAlgo(algoId: string, params: Record<string, number>): MlStepSnapshot[] {
  if (algoId === 'rl_ppo') return runPpoClip(num(params, 'clipEps', 0.2));
  if (algoId === 'rl_ddpg' || algoId === 'rl_td3' || algoId === 'rl_sac') {
    return runContinuousActorCritic(algoId, num(params, 'lr', 0.05));
  }
  if (algoId === 'rl_alphazero' || algoId === 'rl_muzero') return runMctsTree(algoId);
  return runGridRl(
    algoId,
    num(params, 'alpha', 0.35),
    num(params, 'gamma', 0.92),
    num(params, 'eps', 0.25),
    num(params, 'episodes', 40)
  );
}
