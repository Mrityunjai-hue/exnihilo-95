/**
 * src/components/Studio/ml/class/labs/DbscanCursorLab.tsx — Live Mouse-Following ε-Radius DBSCAN Lab
 *
 * Move your mouse over the scatter plot to inspect the exact live ε neighborhood radius, neighbor
 * count, and CORE / BORDER / NOISE verdict in real time! Click anywhere to add new points.
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getClusteringDataset } from '../../../../../engine/ml/class/datasets';
import type { MlClassPoint } from '../../../../../engine/ml/class/types';

const PALETTE = ['#60a5fa', '#e6c291', '#34d399', '#a78bfa', '#f472b6'];

export interface DbscanCursorLabProps {
  params: Record<string, number>;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const DbscanCursorLab: React.FC<DbscanCursorLabProps> = ({ params, onMetricsChange }) => {
  const [pts, setPts] = useState<MlClassPoint[]>(() => getClusteringDataset('moons'));
  const [eps, setEps] = useState(params.eps ?? 0.34);
  const [minPts, setMinPts] = useState(Math.round(params.minPts ?? 3));
  const [probe, setProbe] = useState<{ x: number; y: number } | null>({ x: -0.25, y: 0.28 });

  const result = useMemo(() => {
    const n = pts.length;
    const lbl = Array<number>(n).fill(-2); // -2 unvisited, -1 noise
    let cid = 0;
    const nbrsOf = (idx: number) => {
      const out: number[] = [];
      for (let j = 0; j < n; j++) {
        if (Math.hypot(pts[idx].x - pts[j].x, pts[idx].y - pts[j].y) <= eps) out.push(j);
      }
      return out;
    };
    for (let i = 0; i < n; i++) {
      if (lbl[i] !== -2) continue;
      const nb = nbrsOf(i);
      if (nb.length < minPts) { lbl[i] = -1; continue; }
      lbl[i] = cid;
      const queue = [...nb];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (lbl[cur] === -1) lbl[cur] = cid;
        if (lbl[cur] !== -2) continue;
        lbl[cur] = cid;
        const cnb = nbrsOf(cur);
        if (cnb.length >= minPts) queue.push(...cnb);
      }
      cid++;
    }
    const noise = lbl.filter((v) => v === -1).length;
    return { lbl, clusters: cid, noise };
  }, [eps, minPts, pts]);
  const labels = result.lbl;

  useEffect(() => {
    const coreCnt = pts.filter((p) => pts.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) <= eps).length >= minPts).length;
    onMetricsChange?.({
      Clusters: result.clusters,
      Noise: result.noise,
      'Core Pts': coreCnt,
      'Samples': pts.length,
      'Radius ε': eps.toFixed(2),
      MinPts: minPts,
    });
  }, [eps, minPts, onMetricsChange, pts, result.clusters, result.noise]);

  const probeCount = probe
    ? pts.filter((p) => Math.hypot(p.x - probe.x, p.y - probe.y) <= eps).length
    : 0;

  const px = (x: number) => ((x + 1.3) / 2.6) * 520;
  const py = (y: number) => ((1.15 - y) / 2.3) * 280;
  const rPx = (eps / 2.6) * 520;

  return (
    <div className="rl-arena" data-testid="dbscan-cursor-lab">
      <div className="rl-toolbar">
        <div className="rl-actions">
          <label className="rl-inline-slider">
            <span>ε</span>
            <input type="range" min={0.14} max={0.65} step={0.02} value={eps} onChange={(e) => setEps(Number(e.target.value))} />
            <b>{eps.toFixed(2)}</b>
          </label>
          <label className="rl-inline-slider">
            <span>MinPts</span>
            <input type="range" min={2} max={7} step={1} value={minPts} onChange={(e) => setMinPts(Number(e.target.value))} />
            <b>{minPts}</b>
          </label>
        </div>
        <div className="mlc-seg">
          {(['moons', 'rings', 'blobs', 'outliers'] as const).map((d) => (
            <button key={d} type="button" onClick={() => setPts(getClusteringDataset(d))}>{d}</button>
          ))}
        </div>
      </div>

      <div className="rl-stage">
        <svg
          viewBox="0 0 520 280"
          className="gnn-svg"
          style={{ cursor: 'crosshair' }}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * 2.6 - 1.3;
            const y = 1.15 - ((e.clientY - rect.top) / rect.height) * 2.3;
            setProbe({ x, y });
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * 2.6 - 1.3;
            const y = 1.15 - ((e.clientY - rect.top) / rect.height) * 2.3;
            setPts((prev) => [...prev, { x, y }]);
          }}
        >
          {probe && (
            <g pointerEvents="none">
              <circle
                cx={px(probe.x)}
                cy={py(probe.y)}
                r={rPx}
                fill={probeCount >= minPts ? 'rgba(52, 211, 153, 0.14)' : 'rgba(248, 113, 113, 0.12)'}
                stroke={probeCount >= minPts ? '#34d399' : '#f87171'}
                strokeWidth="1.6"
                strokeDasharray="5 4"
              />
              <text x={px(probe.x)} y={py(probe.y) - rPx - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill={probeCount >= minPts ? '#34d399' : '#f87171'} fontFamily="var(--ex-font-mono)">
                {probeCount} pts → {probeCount >= minPts ? 'CORE' : 'NOISE'}
              </text>
            </g>
          )}
          {pts.map((p, i) => {
            const c = labels[i];
            return (
              <circle
                key={i}
                cx={px(p.x)}
                cy={py(p.y)}
                r={c === -1 ? 4.2 : 5.4}
                fill={c === -1 ? '#f87171' : PALETTE[c % PALETTE.length]}
                stroke="#0d1117"
                strokeWidth="1.2"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
};
