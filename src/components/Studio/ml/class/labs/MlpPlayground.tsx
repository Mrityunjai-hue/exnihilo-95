/**
 * src/components/Studio/ml/class/labs/MlpPlayground.tsx — Live Continuous 2D Neural Network Playground
 *
 * Real continuous backprop loop (epochs climb live 0 -> 400 and stop cleanly — never loops back!).
 * Add/remove hidden neurons (2..8), swap activation (tanh/ReLU/sigmoid), click plot to drop points,
 * and watch live glowing neuron weights + decision boundary morph every frame.
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getClassificationDataset } from '../../../../../engine/ml/class/datasets';
import type { MlClassPoint } from '../../../../../engine/ml/class/types';

type ActName = 'tanh' | 'relu' | 'sigmoid';

function act(z: number, kind: ActName): number {
  if (kind === 'relu') return z > 0 ? z : 0.02 * z;
  if (kind === 'sigmoid') return 1 / (1 + Math.exp(-Math.max(-15, Math.min(15, z))));
  return Math.tanh(z);
}
function dAct(z: number, a: number, kind: ActName): number {
  if (kind === 'relu') return z > 0 ? 1 : 0.02;
  if (kind === 'sigmoid') return a * (1 - a);
  return 1 - a * a;
}
const sig = (z: number) => 1 / (1 + Math.exp(-Math.max(-15, Math.min(15, z))));

interface MlpNet {
  w1: number[][]; // [H][2]
  b1: number[];
  w2: number[];   // [H]
  b2: number;
}

function initNet(H: number): MlpNet {
  const w1 = Array.from({ length: H }, (_, i) => [
    Math.sin(i * 2.1 + 0.5) * 1.4,
    Math.cos(i * 1.7 + 0.9) * 1.4,
  ]);
  const b1 = Array.from({ length: H }, (_, i) => (i % 2 === 0 ? 0.15 : -0.15));
  const w2 = Array.from({ length: H }, (_, i) => (i % 2 === 0 ? 0.9 : -0.9));
  return { w1, b1, w2, b2: 0 };
}

function forward(net: MlpNet, x: number, y: number, kind: ActName) {
  const z1: number[] = [];
  const a1: number[] = [];
  let z2 = net.b2;
  for (let h = 0; h < net.b1.length; h++) {
    const z = net.w1[h][0] * x + net.w1[h][1] * y + net.b1[h];
    const a = act(z, kind);
    z1.push(z);
    a1.push(a);
    z2 += net.w2[h] * a;
  }
  return { z1, a1, p: sig(z2) };
}

export interface MlpPlaygroundProps {
  maxEpochs?: number;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const MlpPlayground: React.FC<MlpPlaygroundProps> = ({ maxEpochs = 400, onMetricsChange }) => {
  const [hidden, setHidden] = useState(5);
  const [activation, setActivation] = useState<ActName>('tanh');
  const [dataset, setDataset] = useState<'moons' | 'circles' | 'xor'>('circles');
  const [pts, setPts] = useState<MlClassPoint[]>(() => getClassificationDataset('circles'));
  const [nextLbl, setNextLbl] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [epoch, setEpoch] = useState(0);
  const [loss, setLoss] = useState(0.69);
  const [acc, setAcc] = useState(0.5);
  const netRef = useRef<MlpNet>(initNet(5));
  const [, setTick] = useState(0);

  const resetNet = useCallback((hCount: number) => {
    netRef.current = initNet(hCount);
    setEpoch(0);
    setPlaying(true);
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!playing || epoch >= maxEpochs) {
      if (epoch >= maxEpochs && playing) setPlaying(false);
      return;
    }
    const id = window.setInterval(() => {
      const net = netRef.current;
      const lr = 0.08;
      const H = net.b1.length;
      const gw1 = Array.from({ length: H }, () => [0, 0]);
      const gb1 = Array(H).fill(0);
      const gw2 = Array(H).fill(0);
      let gb2 = 0;
      let totalLoss = 0;
      let right = 0;

      for (let rep = 0; rep < 3; rep++) {
        gw1.forEach((r) => { r[0] = 0; r[1] = 0; });
        gb1.fill(0);
        gw2.fill(0);
        gb2 = 0;
        totalLoss = 0;
        right = 0;
        for (const p of pts) {
          const y = p.label ?? 0;
          const f = forward(net, p.x, p.y, activation);
          const pc = Math.max(1e-6, Math.min(1 - 1e-6, f.p));
          totalLoss += -(y * Math.log(pc) + (1 - y) * Math.log(1 - pc));
          if ((f.p >= 0.5 ? 1 : 0) === y) right++;
          const dz2 = f.p - y;
          gb2 += dz2;
          for (let h = 0; h < H; h++) {
            gw2[h] += dz2 * f.a1[h];
            const da1 = dz2 * net.w2[h];
            const dz1 = da1 * dAct(f.z1[h], f.a1[h], activation);
            gw1[h][0] += dz1 * p.x;
            gw1[h][1] += dz1 * p.y;
            gb1[h] += dz1;
          }
        }
        const n = Math.max(1, pts.length);
        for (let h = 0; h < H; h++) {
          net.w1[h][0] -= lr * (gw1[h][0] / n);
          net.w1[h][1] -= lr * (gw1[h][1] / n);
          net.b1[h] -= lr * (gb1[h] / n);
          net.w2[h] -= lr * (gw2[h] / n);
        }
        net.b2 -= lr * (gb2 / n);
      }

      const lVal = totalLoss / Math.max(1, pts.length);
      const aVal = right / Math.max(1, pts.length);
      let tp = 0, fp = 0, fn = 0;
      for (const p of pts) {
        const y = p.label ?? 0;
        const pred = forward(net, p.x, p.y, activation).p >= 0.5 ? 1 : 0;
        if (y === 1 && pred === 1) tp++;
        else if (y === 0 && pred === 1) fp++;
        else if (y === 1 && pred === 0) fn++;
      }
      const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
      const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
      setLoss(lVal);
      setAcc(aVal);
      setEpoch((e) => Math.min(maxEpochs, e + 3));
      setTick((t) => t + 1);
      onMetricsChange?.({
        Epoch: `${Math.min(maxEpochs, epoch + 3)}/${maxEpochs}`,
        Accuracy: `${(aVal * 100).toFixed(1)}%`,
        Loss: lVal.toFixed(3),
        Precision: `${(prec * 100).toFixed(1)}%`,
        Recall: `${(rec * 100).toFixed(1)}%`,
        'F1 Score': `${(f1 * 100).toFixed(1)}%`,
        Neurons: hidden,
        Errors: pts.length - right,
      });
    }, 55);
    return () => window.clearInterval(id);
  }, [activation, epoch, hidden, maxEpochs, onMetricsChange, playing, pts]);

  // Decision boundary heatmap grid (22×22)
  const cells = useMemo(() => {
    const N = 22;
    const arr: Array<{ x: number; y: number; p: number }> = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const x = -1.2 + (c / (N - 1)) * 2.4;
        const y = 1.2 - (r / (N - 1)) * 2.4;
        arr.push({ x: c, y: r, p: forward(netRef.current, x, y, activation).p });
      }
    }
    return arr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activation, epoch]);

  const toPx = (v: number) => ((v + 1.2) / 2.4) * 264;
  const toPy = (v: number) => ((1.2 - v) / 2.4) * 264;

  return (
    <div className="rl-arena" data-testid="mlp-playground">
      <div className="rl-toolbar">
        <div className="rl-actions">
          <button type="button" className="mlc-t-btn is-play" onClick={() => setPlaying((p) => !p)}>
            {playing ? '⏸ Pause' : epoch >= maxEpochs ? '✓ Done' : '▶ Train Live'}
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={() => resetNet(hidden)}>↺ Reset</button>
          <div className="mlc-seg">
            {(['circles', 'moons', 'xor'] as const).map((d) => (
              <button key={d} type="button" className={dataset === d ? 'is-on' : ''} onClick={() => { setDataset(d); setPts(getClassificationDataset(d)); resetNet(hidden); }}>
                {d}
              </button>
            ))}
          </div>
          <div className="mlc-seg">
            {(['tanh', 'relu', 'sigmoid'] as const).map((a) => (
              <button key={a} type="button" className={activation === a ? 'is-on' : ''} onClick={() => { setActivation(a); resetNet(hidden); }}>
                {a}
              </button>
            ))}
          </div>
        </div>
        <div className="rl-actions">
          <button type="button" className="mlc-ghost-btn" onClick={() => { const h = Math.max(2, hidden - 1); setHidden(h); resetNet(h); }}>− Neuron</button>
          <span className="rl-score-pill">{hidden} hidden</span>
          <button type="button" className="mlc-ghost-btn" onClick={() => { const h = Math.min(8, hidden + 1); setHidden(h); resetNet(h); }}>+ Neuron</button>
        </div>
      </div>

      <div className="rl-stage">
        <div className="dl-split">
          {/* Glowing Live Weight Graph */}
          <svg viewBox="0 0 220 264" className="dl-net-svg" aria-label="Live neural network weights">
            {netRef.current.w1.map((row, h) => {
              const hy = 34 + (h / Math.max(1, hidden - 1)) * 196;
              return (
                <g key={h}>
                  <line x1="36" y1="88" x2="110" y2={hy} stroke={row[0] >= 0 ? '#60a5fa' : '#e6c291'} strokeWidth={Math.min(5, Math.max(0.8, Math.abs(row[0]) * 1.4))} strokeOpacity="0.78" />
                  <line x1="36" y1="176" x2="110" y2={hy} stroke={row[1] >= 0 ? '#60a5fa' : '#e6c291'} strokeWidth={Math.min(5, Math.max(0.8, Math.abs(row[1]) * 1.4))} strokeOpacity="0.78" />
                  <line x1="110" y1={hy} x2="184" y2="132" stroke={netRef.current.w2[h] >= 0 ? '#60a5fa' : '#e6c291'} strokeWidth={Math.min(5, Math.max(0.8, Math.abs(netRef.current.w2[h]) * 1.4))} strokeOpacity="0.82" />
                  <circle cx="110" cy={hy} r="11" fill="var(--tm-surface-2)" stroke="var(--tm-accent)" strokeWidth="1.5" />
                  <text x="110" y={hy + 3.5} textAnchor="middle" fontSize="9" fill="var(--tm-fg-2)" fontFamily="var(--ex-font-mono)">h{h + 1}</text>
                </g>
              );
            })}
            <circle cx="36" cy="88" r="14" fill="var(--tm-surface-2)" stroke="#60a5fa" strokeWidth="1.8" />
            <text x="36" y="92" textAnchor="middle" fontSize="10" fill="var(--tm-fg)" fontFamily="var(--ex-font-mono)">x₁</text>
            <circle cx="36" cy="176" r="14" fill="var(--tm-surface-2)" stroke="#60a5fa" strokeWidth="1.8" />
            <text x="36" y="180" textAnchor="middle" fontSize="10" fill="var(--tm-fg)" fontFamily="var(--ex-font-mono)">x₂</text>
            <circle cx="184" cy="132" r="16" fill="var(--tm-surface-2)" stroke="#34d399" strokeWidth="2" />
            <text x="184" y="136" textAnchor="middle" fontSize="10" fontWeight="700" fill="#34d399" fontFamily="var(--ex-font-mono)">ŷ</text>
            <text x="110" y="252" textAnchor="middle" fontSize="9.5" fill="var(--tm-fg-3)" fontFamily="var(--ex-font-mono)">
              ep {epoch}/{maxEpochs} · loss {loss.toFixed(3)} · {Math.round(acc * 100)}%
            </text>
          </svg>

          {/* Clickable 2D Decision Boundary */}
          <div className="dl-boundary-col">
            <svg
              viewBox="0 0 264 264"
              className="dl-boundary-svg"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * 2.4 - 1.2;
                const y = 1.2 - ((e.clientY - rect.top) / rect.height) * 2.4;
                setPts((prev) => [...prev, { x, y, label: nextLbl }]);
              }}
            >
              {cells.map((c, idx) => (
                <rect
                  key={idx}
                  x={c.x * 12}
                  y={c.y * 12}
                  width="12.5"
                  height="12.5"
                  fill={c.p >= 0.5 ? `rgba(230, 194, 145, ${0.12 + (c.p - 0.5) * 0.72})` : `rgba(96, 165, 250, ${0.12 + (0.5 - c.p) * 0.72})`}
                />
              ))}
              {pts.map((p, i) => (
                <circle
                  key={i}
                  cx={toPx(p.x)}
                  cy={toPy(p.y)}
                  r="4.6"
                  fill={p.label === 1 ? '#e6c291' : '#60a5fa'}
                  stroke="#0d1117"
                  strokeWidth="1.2"
                />
              ))}
            </svg>
            <button type="button" className="mlc-ghost-btn" onClick={() => setNextLbl((l) => (l === 0 ? 1 : 0))}>
              Click adds: {nextLbl === 1 ? '● Class 1 (Amber)' : '● Class 0 (Blue)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
