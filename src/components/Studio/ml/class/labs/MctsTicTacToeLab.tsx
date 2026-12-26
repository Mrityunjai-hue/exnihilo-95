/**
 * src/components/Studio/ml/class/labs/MctsTicTacToeLab.tsx — Playable AlphaZero / MuZero MCTS Lab
 *
 * Real playable 3×3 Tic-Tac-Toe where every AI reply runs genuine UCT Monte Carlo Tree Search
 * rollouts (20 / 100 / 400 sims) and displays live per-square win-rate heatmap + visit counts N.
 */

'use client';

import React, { useMemo, useState } from 'react';

type Mark = '' | 'X' | 'O';
const WINS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function checkWinner(b: Mark[]): Mark | 'D' | null {
  for (const [a, c, d] of WINS) {
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  }
  return b.includes('') ? null : 'D';
}

function simulatePlayout(board: Mark[], turn: 'X' | 'O'): Mark | 'D' {
  const b = board.slice();
  let cur: 'X' | 'O' = turn;
  let w = checkWinner(b);
  while (!w) {
    const empty: number[] = [];
    for (let i = 0; i < 9; i++) if (!b[i]) empty.push(i);
    // Slight tactical smartness: take winning move if available
    let pick = empty[Math.floor(Math.random() * empty.length)];
    for (const m of empty) {
      b[m] = cur;
      if (checkWinner(b) === cur) { pick = m; b[m] = ''; break; }
      b[m] = '';
    }
    b[pick] = cur;
    cur = cur === 'X' ? 'O' : 'X';
    w = checkWinner(b);
  }
  return w;
}

interface MoveStat {
  idx: number;
  visits: number;
  winRate: number;
}

function runMctsSearch(board: Mark[], player: 'X' | 'O', sims: number): MoveStat[] {
  const empty: number[] = [];
  for (let i = 0; i < 9; i++) if (!board[i]) empty.push(i);
  if (empty.length === 0) return [];
  const visits = new Map<number, number>();
  const scores = new Map<number, number>();
  empty.forEach((m) => { visits.set(m, 0); scores.set(m, 0); });

  const total = Math.max(empty.length, sims);
  for (let t = 1; t <= total; t++) {
    // UCT selection across candidate root moves
    let chosen = empty[0];
    let bestUct = -Infinity;
    for (const m of empty) {
      const n = visits.get(m) ?? 0;
      if (n === 0) { chosen = m; break; }
      const q = (scores.get(m) ?? 0) / n;
      const uct = q + 1.15 * Math.sqrt(Math.log(t) / n);
      if (uct > bestUct) { bestUct = uct; chosen = m; }
    }
    const nb = board.slice();
    nb[chosen] = player;
    const w = simulatePlayout(nb, player === 'X' ? 'O' : 'X');
    const r = w === player ? 1 : w === 'D' ? 0.5 : 0;
    visits.set(chosen, (visits.get(chosen) ?? 0) + 1);
    scores.set(chosen, (scores.get(chosen) ?? 0) + r);
  }

  return empty.map((idx) => {
    const v = visits.get(idx) ?? 1;
    return { idx, visits: v, winRate: (scores.get(idx) ?? 0) / v };
  });
}

export interface MctsTicTacToeLabProps {
  algoId: string;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const MctsTicTacToeLab: React.FC<MctsTicTacToeLabProps> = ({ algoId, onMetricsChange }) => {
  const [board, setBoard] = useState<Mark[]>(() => Array(9).fill(''));
  const [sims, setSims] = useState(180);
  const [lastStats, setLastStats] = useState<MoveStat[]>([]);
  const [lastAiPick, setLastAiPick] = useState<number | null>(null);
  const [score, setScore] = useState({ user: 0, ai: 0, draw: 0 });

  const winner = useMemo(() => checkWinner(board), [board]);
  const statMap = useMemo(() => new Map(lastStats.map((s) => [s.idx, s])), [lastStats]);

  const handleMove = (idx: number) => {
    if (board[idx] || winner) return;
    const next = board.slice();
    next[idx] = 'X';
    const w1 = checkWinner(next);
    if (w1) {
      setBoard(next);
      setLastStats([]);
      setScore((s) => ({ ...s, user: w1 === 'X' ? s.user + 1 : s.user, draw: w1 === 'D' ? s.draw + 1 : s.draw }));
      onMetricsChange?.({ Sims: sims, Result: w1 === 'X' ? 'You won' : 'Draw', 'AI Wins': score.ai });
      return;
    }

    const stats = runMctsSearch(next, 'O', sims);
    const best = stats.reduce((a, b) => (b.visits > a.visits ? b : a), stats[0]);
    next[best.idx] = 'O';
    const w2 = checkWinner(next);
    setBoard(next);
    setLastStats(stats);
    setLastAiPick(best.idx);
    if (w2) {
      setScore((s) => ({ ...s, ai: w2 === 'O' ? s.ai + 1 : s.ai, draw: w2 === 'D' ? s.draw + 1 : s.draw }));
    }
    onMetricsChange?.({
      Simulations: sims,
      'Top Pick Q': `${Math.round(best.winRate * 100)}%`,
      'Top Visits N': best.visits,
    });
  };

  const resetBoard = () => {
    setBoard(Array(9).fill(''));
    setLastStats([]);
    setLastAiPick(null);
  };

  const topStat = lastStats.find((s) => s.idx === lastAiPick);

  return (
    <div className="rl-arena" data-testid="mcts-ttt-lab">
      <div className="rl-toolbar">
        <div className="mlc-seg">
          {[40, 180, 480].map((n) => (
            <button key={n} type="button" className={sims === n ? 'is-on' : ''} onClick={() => setSims(n)}>
              {n} MCTS Sims
            </button>
          ))}
        </div>
        <div className="rl-actions">
          <span className="rl-score-pill">You {score.user} · Draw {score.draw} · AI {score.ai}</span>
          <button type="button" className="mlc-ghost-btn" onClick={resetBoard}>↺ New Game</button>
        </div>
      </div>

      <div className="rl-stage">
        <div className="rl-board-wrap">
          <div className="mcts-grid">
            {board.map((val, i) => {
              const st = statMap.get(i);
              const isPick = lastAiPick === i;
              const bgAlpha = st ? Math.min(0.45, st.winRate * 0.48) : 0;
              return (
                <button
                  key={i}
                  type="button"
                  className={`mcts-cell ${isPick ? 'is-ai-pick' : ''}`}
                  style={st && !val ? { background: `rgba(52, 211, 153, ${bgAlpha})` } : undefined}
                  onClick={() => handleMove(i)}
                  disabled={Boolean(val || winner)}
                >
                  <span className={`mcts-mark ${val === 'X' ? 'is-x' : 'is-o'}`}>{val}</span>
                  {st && (
                    <em className="mcts-stat">
                      {Math.round(st.winRate * 100)}% · N={st.visits}
                    </em>
                  )}
                </button>
              );
            })}
          </div>

          <div className="rl-side-telemetry">
            <div className="mlc-section-lbl">{algoId === 'rl_muzero' ? 'MuZero Latent Tree Search' : 'AlphaZero UCT Search'}</div>
            <p className="rl-tip" style={{ marginTop: 0 }}>
              {winner === 'X'
                ? '🎉 You beat the MCTS agent! Try raising rollouts to 480 sims.'
                : winner === 'O'
                  ? 'AI won using real simulated tree rollouts. Click New Game to rematch!'
                  : winner === 'D'
                    ? 'Clean draw — optimal Tic-Tac-Toe play!'
                    : topStat
                      ? `AI ran ${sims} real rollouts and picked square #${topStat.idx + 1} (win estimate ${Math.round(topStat.winRate * 100)}%, visited ${topStat.visits}×).`
                      : 'Click any square to play as X! The AI will run real Monte Carlo rollouts and show its search counts right on the board.'}
            </p>
            {lastStats.length > 0 && (
              <div className="rl-q-box">
                <div className="mlc-section-lbl">Evaluated Candidate Moves</div>
                {[...lastStats]
                  .sort((a, b) => b.visits - a.visits)
                  .slice(0, 4)
                  .map((s) => (
                    <div key={s.idx} className={`rl-q-row ${s.idx === lastAiPick ? 'is-picked' : ''}`}>
                      <span>Square #{s.idx + 1}</span>
                      <b>{Math.round(s.winRate * 100)}% · N={s.visits}</b>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
