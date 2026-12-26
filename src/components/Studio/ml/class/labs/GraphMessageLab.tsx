/**
 * src/components/Studio/ml/class/labs/GraphMessageLab.tsx — Interactive GNN / GCN / GAT Message Passing
 *
 * Click empty canvas to add nodes, click two nodes to toggle edges, toggle seed class labels,
 * and click "Send Messages (1 Hop)" to animate glowing packets along curved edges live!
 */

'use client';

import React, { useState } from 'react';

interface GNode { id: string; x: number; y: number; score: number; fixed?: boolean }
interface GEdge { a: number; b: number }

const INIT_NODES: GNode[] = [
  { id: 'A', x: 90, y: 78, score: 1, fixed: true },
  { id: 'B', x: 185, y: 55, score: 0 },
  { id: 'C', x: 185, y: 155, score: 0 },
  { id: 'G', x: 270, y: 112, score: 0 },
  { id: 'D', x: 355, y: 65, score: 0 },
  { id: 'E', x: 355, y: 155, score: 0 },
  { id: 'F', x: 450, y: 108, score: -1, fixed: true },
];
const INIT_EDGES: GEdge[] = [
  { a: 0, b: 1 }, { a: 0, b: 2 }, { a: 1, b: 2 },
  { a: 1, b: 3 }, { a: 2, b: 3 }, { a: 3, b: 4 },
  { a: 3, b: 5 }, { a: 4, b: 5 }, { a: 4, b: 6 }, { a: 5, b: 6 },
];

export interface GraphMessageLabProps {
  algoId: string;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const GraphMessageLab: React.FC<GraphMessageLabProps> = ({ algoId, onMetricsChange }) => {
  const [nodes, setNodes] = useState<GNode[]>(INIT_NODES);
  const [edges, setEdges] = useState<GEdge[]>(INIT_EDGES);
  const [selected, setSelected] = useState<number | null>(null);
  const [hops, setHops] = useState(0);
  const [pulse, setPulse] = useState(0); // 0..1 packet travel animation

  const runOneHop = () => {
    setPulse(0.05);
    const start = performance.now();
    const anim = (now: number) => {
      const t = Math.min(1, (now - start) / 420);
      setPulse(t);
      if (t < 1) requestAnimationFrame(anim);
      else {
        setPulse(0);
        setNodes((prev) => {
          const next = prev.map((n, i) => {
            if (n.fixed) return n;
            const nbrs = edges.flatMap((e) => (e.a === i ? [e.b] : e.b === i ? [e.a] : []));
            if (nbrs.length === 0) return n;
            let sum = n.score;
            let wSum = 1;
            for (const j of nbrs) {
              const alpha = algoId === 'dl_gat'
                ? (Math.sign(prev[j].score || 1) === Math.sign(n.score || prev[j].score || 1) ? 0.92 : 0.25)
                : algoId === 'dl_gcn'
                  ? 1 / Math.sqrt((nbrs.length + 1) * 3)
                  : 1;
              sum += alpha * prev[j].score;
              wSum += alpha;
            }
            return { ...n, score: Math.tanh((sum / wSum) * 1.25) };
          });
          onMetricsChange?.({ Hops: hops + 1, Nodes: next.length, Edges: edges.length });
          return next;
        });
        setHops((h) => h + 1);
      }
    };
    requestAnimationFrame(anim);
  };

  const resetGraph = () => {
    setNodes(INIT_NODES);
    setEdges(INIT_EDGES);
    setSelected(null);
    setHops(0);
    setPulse(0);
  };

  const colorOf = (s: number) =>
    s > 0.12 ? `rgba(96, 165, 250, ${0.3 + s * 0.65})` : s < -0.12 ? `rgba(230, 194, 145, ${0.3 - s * 0.65})` : 'var(--tm-surface-2)';

  return (
    <div className="rl-arena" data-testid="graph-message-lab">
      <div className="rl-toolbar">
        <div className="rl-actions">
          <button type="button" className="mlc-t-btn is-play" onClick={runOneHop} disabled={pulse > 0}>
            ⚡ Send Messages (1 Hop)
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={resetGraph}>↺ Reset</button>
        </div>
        <span className="rl-score-pill">Hop {hops} · Click empty space to add node</span>
      </div>
      <div className="rl-stage">
        <svg
          viewBox="0 0 540 220"
          className="gnn-svg"
          onClick={(e) => {
            if ((e.target as SVGElement).closest('g[data-node]')) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * 540;
            const y = ((e.clientY - rect.top) / rect.height) * 220;
            setNodes((prev) => [...prev, { id: `N${prev.length}`, x, y, score: 0 }]);
          }}
        >
          {edges.map((e, i) => {
            const A = nodes[e.a], B = nodes[e.b];
            if (!A || !B) return null;
            const thick = algoId === 'dl_gat' && Math.sign(A.score) === Math.sign(B.score) && Math.abs(A.score) > 0.1 ? 3.2 : 1.5;
            return (
              <g key={i}>
                <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="var(--tm-accent)" strokeWidth={thick} strokeOpacity="0.45" />
                {pulse > 0 && (
                  <circle cx={A.x + (B.x - A.x) * pulse} cy={A.y + (B.y - A.y) * pulse} r="4.2" fill="#34d399" />
                )}
              </g>
            );
          })}
          {nodes.map((n, i) => (
            <g
              key={n.id}
              data-node={i}
              style={{ cursor: 'pointer' }}
              onClick={(ev) => {
                ev.stopPropagation();
                if (selected === null) { setSelected(i); return; }
                if (selected === i) { setSelected(null); return; }
                setEdges((prev) => {
                  const exists = prev.findIndex((ed) => (ed.a === selected && ed.b === i) || (ed.a === i && ed.b === selected));
                  if (exists >= 0) return prev.filter((_, idx) => idx !== exists);
                  return [...prev, { a: selected, b: i }];
                });
                setSelected(null);
              }}
            >
              <circle cx={n.x} cy={n.y} r="19" fill={colorOf(n.score)} stroke={selected === i ? '#34d399' : 'var(--tm-accent)'} strokeWidth={selected === i ? 2.8 : 1.6} />
              <text x={n.x} y={n.y - 2} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={Math.abs(n.score) > 0.35 ? '#0d1117' : 'var(--tm-fg)'} fontFamily="var(--ex-font-mono)">{n.id}</text>
              <text x={n.x} y={n.y + 10} textAnchor="middle" fontSize="8.8" fill={Math.abs(n.score) > 0.35 ? '#1f2937' : 'var(--tm-fg-2)'} fontFamily="var(--ex-font-mono)">{n.score.toFixed(2)}</text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};
