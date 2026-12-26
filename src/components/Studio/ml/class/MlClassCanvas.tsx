/**
 * src/components/Studio/ml/class/MlClassCanvas.tsx — Full-Width Responsive Atlas Visualizations
 *
 * Uses ResizeObserver so SVG coordinate space matches real pixel dimensions 1:1 — zero dead
 * side gutters, zero stretched fonts, clean round ticks, crisp L-shaped axes, layered ribbons,
 * hover crosshair tooltips, curved Bézier trees, rounded pill heatmaps & soft Gridworld tiles.
 */

'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { buildMonotoneSplinePath } from '../HoodCharts';
import type { MlStepSnapshot, MlTreeNode } from '../../../../engine/ml/class/types';

const PALETTE = ['#60a5fa', '#e6c291', '#34d399', '#a78bfa', '#f472b6', '#2dd4bf'];

function mapX(x: number, dom: [number, number], padL: number, plotW: number): number {
  return padL + ((x - dom[0]) / Math.max(1e-6, dom[1] - dom[0])) * plotW;
}

function mapY(y: number, dom: [number, number], padT: number, plotH: number): number {
  return padT + plotH * (1 - (y - dom[0]) / Math.max(1e-6, dom[1] - dom[0]));
}

/** Generate clean human-friendly axis ticks (e.g. -1.0, -0.5, 0.0, 0.5, 1.0 instead of 1.3, 0.6). */
function niceTicks(lo: number, hi: number, target = 5): number[] {
  const span = Math.max(1e-6, hi - lo);
  const rawStep = span / Math.max(2, target - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const nice = norm <= 1.2 ? 1 : norm <= 2.5 ? 2 : norm <= 5.5 ? 5 : 10;
  const step = nice * mag;
  const first = Math.ceil((lo - 1e-9) / step) * step;
  const out: number[] = [];
  for (let v = first; v <= hi + 1e-9; v += step) {
    out.push(Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(4)));
  }
  return out.length >= 2 ? out : [lo, (lo + hi) / 2, hi];
}

function formatTick(v: number): string {
  if (Math.abs(v) >= 10) return v.toFixed(0);
  if (Math.abs(v - Math.round(v)) < 1e-6 && Math.abs(v) >= 2) return v.toFixed(0);
  return v.toFixed(1);
}

function layoutTree(root: MlTreeNode, width: number, height: number): {
  nodes: Array<{ n: MlTreeNode; x: number; y: number }>;
  edges: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  boxW: number;
} {
  const nodes: Array<{ n: MlTreeNode; x: number; y: number }> = [];
  const edges: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const depthCount = (n: MlTreeNode): number =>
    !n.children || n.children.length === 0 ? 1 : 1 + Math.max(...n.children.map(depthCount));
  const maxD = Math.max(1, depthCount(root));
  const leafCount = (n: MlTreeNode): number =>
    !n.children || n.children.length === 0 ? 1 : n.children.reduce((s, c) => s + leafCount(c), 0);
  const totalLeaves = Math.max(1, leafCount(root));
  const usableW = Math.max(240, width - 32);
  const boxW = Math.max(52, Math.min(96, Math.floor(usableW / totalLeaves) - 10));
  const topY = 30;
  const spanY = Math.max(80, height - 64);

  let cursor = 0;
  const walk = (n: MlTreeNode, d: number): { x: number; y: number } => {
    const y = topY + (maxD <= 1 ? spanY / 2 : (d / (maxD - 1)) * spanY);
    if (!n.children || n.children.length === 0) {
      const x = 16 + ((cursor + 0.5) / totalLeaves) * usableW;
      cursor++;
      nodes.push({ n, x, y });
      return { x, y };
    }
    const childPos = n.children.map((c) => walk(c, d + 1));
    const x = (childPos[0].x + childPos[childPos.length - 1].x) / 2;
    nodes.push({ n, x, y });
    for (const cp of childPos) edges.push({ x1: x, y1: y + 17, x2: cp.x, y2: cp.y - 17 });
    return { x, y };
  };
  walk(root, 0);
  return { nodes, edges, boxW };
}

function heatColor(val: number, min = 0, max = 1): string {
  const t = Math.max(0, Math.min(1, (val - min) / Math.max(1e-6, max - min)));
  const r = Math.round(22 + t * 44);
  const g = Math.round(34 + t * 156);
  const b = Math.round(62 + t * 170);
  return `rgb(${r}, ${g}, ${b})`;
}

export interface MlClassCanvasProps {
  snapshot: MlStepSnapshot;
  interactiveMode?: 'point' | 'grid' | 'none';
  onAddPoint?: (x: number, y: number, label: number) => void;
  onToggleGridCell?: (index: number) => void;
  nextPointLabel?: number;
}

export const MlClassCanvas: React.FC<MlClassCanvasProps> = ({
  snapshot,
  interactiveMode = 'none',
  onAddPoint,
  onToggleGridCell,
  nextPointLabel = 0,
}) => {
  const uid = useId().replace(/:/g, '');
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 760, h: 300 });
  const [hover, setHover] = useState<{ sx: number; sy: number; text: string } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 80 && r.height > 80) {
        setSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (snapshot.viz === 'assoc' && snapshot.assoc) {
    return (
      <div ref={hostRef} className="mlc-canvas-host">
        <div className="mlc-assoc">
          <div className="mlc-assoc-col">
            <div className="mlc-section-lbl">Frequent Itemsets</div>
            {snapshot.assoc.itemsets.map((it, idx) => (
              <div key={idx} className={`mlc-assoc-row ${it.pruned ? 'is-pruned' : ''}`}>
                <span>{it.items.join(' + ')}</span>
                <div className="mlc-assoc-meter"><i style={{ width: `${Math.min(100, it.support * 100)}%` }} /></div>
                <b>{(it.support * 100).toFixed(0)}%</b>
              </div>
            ))}
          </div>
          <div className="mlc-assoc-col">
            <div className="mlc-section-lbl">Rules (Confidence · Lift)</div>
            {snapshot.assoc.rules.length === 0 ? (
              <div className="mlc-muted">Step forward to generate &amp; filter strong rules.</div>
            ) : (
              snapshot.assoc.rules.map((r, idx) => (
                <div key={idx} className={`mlc-assoc-row is-rule ${r.pruned ? 'is-pruned' : ''}`}>
                  <span>{r.lhs.join(',')} → {r.rhs.join(',')}</span>
                  <b>{(r.confidence * 100).toFixed(0)}% · {r.lift.toFixed(2)}×</b>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  if (snapshot.viz === 'gridworld' && snapshot.gridworld) {
    const { rows, cols, cells } = snapshot.gridworld;
    const arrowMap = { U: '↑', D: '↓', L: '←', R: '→' };
    return (
      <div ref={hostRef} className="mlc-canvas-host mlc-gw-host">
        <div className="mlc-gridworld" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
          {cells.map((cell) => {
            const vNorm = Math.max(-1, Math.min(1, cell.val / 8));
            const bg =
              cell.kind === 'wall'
                ? 'var(--tm-line)'
                : cell.kind === 'goal'
                  ? 'rgba(52, 211, 153, 0.24)'
                  : cell.kind === 'pit'
                    ? 'rgba(248, 113, 113, 0.22)'
                    : vNorm > 0
                      ? `rgba(52, 211, 153, ${0.06 + vNorm * 0.24})`
                      : vNorm < 0
                        ? `rgba(248, 113, 113, ${0.06 + Math.abs(vNorm) * 0.2})`
                        : 'var(--tm-surface-2)';
            return (
              <div key={`${cell.r}-${cell.c}`} className={`mlc-gw-cell ${cell.isAgent ? 'is-agent' : ''}`} style={{ background: bg }}>
                {cell.kind === 'goal' && <span className="mlc-gw-tag is-goal">GOAL +10</span>}
                {cell.kind === 'pit' && <span className="mlc-gw-tag is-pit">PIT −8</span>}
                {cell.kind === 'wall' && <span className="mlc-gw-tag">WALL</span>}
                {(cell.kind === 'empty' || cell.kind === 'start') && (
                  <>
                    <span className="mlc-gw-arrow">{cell.arrow ? arrowMap[cell.arrow] : '·'}</span>
                    <span className="mlc-gw-val">{cell.val.toFixed(1)}</span>
                  </>
                )}
                {cell.kind === 'start' && <span className="mlc-gw-start">START</span>}
                {cell.isAgent && <span className="mlc-gw-agent" title="Current agent position" />}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (snapshot.viz === 'grid_patch' && snapshot.patchGrid) {
    const { size: gSize, cells, mask, recon, caption } = snapshot.patchGrid;
    const renderMatrix = (vals: number[], applyMask: boolean, clickable: boolean, title: string) => (
      <div className="mlc-patch-box">
        <div className="mlc-section-lbl">{title}</div>
        <div className="mlc-patch-grid" style={{ gridTemplateColumns: `repeat(${gSize}, 1fr)` }}>
          {vals.map((v, idx) => {
            const hidden = applyMask && mask?.[idx];
            const op = Math.max(0.05, Math.min(1, v));
            return (
              <button
                key={idx}
                type="button"
                className={`mlc-patch-cell ${hidden ? 'is-masked' : ''}`}
                disabled={!clickable}
                onClick={() => clickable && onToggleGridCell?.(idx)}
                style={{ background: hidden ? 'var(--tm-disabled-bg)' : `rgba(96, 165, 250, ${op})` }}
                aria-label={`Pixel ${idx}`}
              />
            );
          })}
        </div>
      </div>
    );
    return (
      <div ref={hostRef} className="mlc-canvas-host mlc-patch-wrap">
        <div className="mlc-patch-pair">
          {renderMatrix(cells, Boolean(mask), interactiveMode === 'grid', mask ? 'Masked Input (click to edit)' : 'Input 12×12 Tensor')}
          {recon && renderMatrix(recon, false, false, 'Feature / Reconstructed Output')}
        </div>
        {caption && <div className="mlc-caption">{caption}</div>}
      </div>
    );
  }

  // Real 1:1 responsive pixel coordinates — zero dead horizontal space!
  const W = Math.max(300, size.w);
  const H = Math.max(220, size.h);
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const xDom: [number, number] = snapshot.xDomain ?? [-1.05, 1.05];
  const yDom: [number, number] = snapshot.yDomain ?? [-1.05, 1.05];
  const isPlotViz = ['regression', 'boundary', 'cluster', 'scatter2d'].includes(snapshot.viz);
  const yTicks = niceTicks(yDom[0], yDom[1], 5);
  const xTicks = niceTicks(xDom[0], xDom[1], 5);

  const handleSvgMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isPlotViz) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (sx < padL || sx > W - padR || sy < padT || sy > H - padB) {
      setHover(null);
      return;
    }
    const dataX = xDom[0] + ((sx - padL) / plotW) * (xDom[1] - xDom[0]);
    const dataY = yDom[1] - ((sy - padT) / plotH) * (yDom[1] - yDom[0]);

    let text = `x=${dataX.toFixed(2)}  y=${dataY.toFixed(2)}`;
    if (snapshot.curve && snapshot.curve.length > 1) {
      let best = snapshot.curve[0];
      let bd = Math.abs(best.x - dataX);
      for (const c of snapshot.curve) {
        const d = Math.abs(c.x - dataX);
        if (d < bd) { bd = d; best = c; }
      }
      if (best.lo !== undefined && best.hi !== undefined) {
        text = `x=${best.x.toFixed(2)}  μ=${best.y.toFixed(2)}  ±2σ=${((best.hi - best.lo) / 2).toFixed(2)}`;
      } else {
        text = `x=${best.x.toFixed(2)}  ŷ=${best.y.toFixed(2)}`;
      }
    } else if (snapshot.points && snapshot.points.length > 0) {
      let best = snapshot.points[0];
      let bd = Infinity;
      for (const pt of snapshot.points) {
        const d = (pt.x - dataX) ** 2 + (pt.y - dataY) ** 2;
        if (d < bd) { bd = d; best = pt; }
      }
      if (bd < 0.04) {
        const tag = best.isAnomaly ? 'outlier' : best.label !== undefined ? `grp ${best.label}` : 'pt';
        text = `(${best.x.toFixed(2)}, ${best.y.toFixed(2)}) · ${tag}`;
      }
    }
    setHover({ sx, sy, text });
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (interactiveMode !== 'point' || !onAddPoint || !isPlotViz) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (sx < padL || sx > W - padR || sy < padT || sy > H - padB) return;
    const x = xDom[0] + ((sx - padL) / plotW) * (xDom[1] - xDom[0]);
    const y = yDom[1] - ((sy - padT) / plotH) * (yDom[1] - yDom[0]);
    onAddPoint(Number(x.toFixed(3)), Number(y.toFixed(3)), nextPointLabel);
  };

  const curvePts = snapshot.curve?.map((c) => ({
    x: mapX(c.x, xDom, padL, plotW),
    y: mapY(c.y, yDom, padT, plotH),
  })) ?? [];
  const smoothCurvePath = curvePts.length > 1 ? buildMonotoneSplinePath(curvePts) : '';

  return (
    <div ref={hostRef} className="mlc-canvas-host">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className={`mlc-svg ${interactiveMode === 'point' ? 'is-clickable' : ''}`}
        onMouseMove={handleSvgMove}
        onMouseLeave={() => setHover(null)}
        onClick={handleSvgClick}
        role="img"
        aria-label={snapshot.note}
      >
        <defs>
          <clipPath id={`clip-${uid}`}>
            <rect x={padL} y={padT} width={plotW} height={plotH} />
          </clipPath>
          <filter id={`glow-${uid}`} x="-15%" y="-40%" width="130%" height="180%">
            <feGaussianBlur stdDeviation="2.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id={`heat-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={heatColor(0)} />
            <stop offset="50%" stopColor={heatColor(0.5)} />
            <stop offset="100%" stopColor={heatColor(1)} />
          </linearGradient>
        </defs>

        {/* Crisp L-Shaped Axis Spines + Clean Round Ticks */}
        {isPlotViz && (
          <g>
            {yTicks.map((tv) => {
              const gy = mapY(tv, yDom, padT, plotH);
              const isZero = Math.abs(tv) < 1e-6;
              return (
                <g key={`yt-${tv}`}>
                  <line
                    x1={padL}
                    y1={gy}
                    x2={W - padR}
                    y2={gy}
                    stroke="var(--tm-line)"
                    strokeOpacity={isZero ? 0.85 : 0.45}
                    strokeDasharray={isZero ? undefined : '3 4'}
                  />
                  <text
                    x={padL - 9}
                    y={gy + 3.5}
                    textAnchor="end"
                    fill="var(--tm-fg-3)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {formatTick(tv)}
                  </text>
                </g>
              );
            })}
            {xTicks.map((tv) => {
              const gx = mapX(tv, xDom, padL, plotW);
              return (
                <g key={`xt-${tv}`}>
                  <line x1={gx} y1={padT} x2={gx} y2={H - padB} stroke="var(--tm-line)" strokeOpacity={Math.abs(tv) < 1e-6 ? 0.55 : 0.25} strokeDasharray="3 4" />
                  <line x1={gx} y1={H - padB} x2={gx} y2={H - padB + 4} stroke="var(--tm-line)" />
                  <text x={gx} y={H - 8} textAnchor="middle" fill="var(--tm-fg-3)" fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {formatTick(tv)}
                  </text>
                </g>
              );
            })}
            {/* L-shaped spines */}
            <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="var(--tm-line)" strokeWidth="1.2" />
            <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="var(--tm-line)" strokeWidth="1.2" />
          </g>
        )}

        <g clipPath={isPlotViz ? `url(#clip-${uid})` : undefined}>
          {snapshot.boundary && (() => {
            const { cols, rows, probs } = snapshot.boundary;
            const cw = plotW / cols;
            const ch = plotH / rows;
            const edges: React.ReactNode[] = [];
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const pr = probs[r * cols + c] >= 0.5;
                if (c + 1 < cols && (probs[r * cols + c + 1] >= 0.5) !== pr) {
                  const ex = padL + (c + 1) * cw;
                  edges.push(<line key={`ve-${r}-${c}`} x1={ex} y1={padT + r * ch} x2={ex} y2={padT + (r + 1) * ch} stroke="var(--tm-fg)" strokeOpacity="0.58" strokeWidth="1.6" />);
                }
                if (r + 1 < rows && (probs[(r + 1) * cols + c] >= 0.5) !== pr) {
                  const ey = padT + (r + 1) * ch;
                  edges.push(<line key={`he-${r}-${c}`} x1={padL + c * cw} y1={ey} x2={padL + (c + 1) * cw} y2={ey} stroke="var(--tm-fg)" strokeOpacity="0.58" strokeWidth="1.6" />);
                }
              }
            }
            return (
              <g>
                {probs.map((pr, idx) => {
                  const r = Math.floor(idx / cols);
                  const c = idx % cols;
                  const fill = pr >= 0.5
                    ? `rgba(230, 194, 145, ${Math.min(0.42, (pr - 0.5) * 0.8 + 0.06)})`
                    : `rgba(96, 165, 250, ${Math.min(0.42, (0.5 - pr) * 0.8 + 0.06)})`;
                  return <rect key={idx} x={padL + c * cw} y={padT + r * ch} width={cw + 0.9} height={ch + 0.9} fill={fill} />;
                })}
                {edges}
              </g>
            );
          })()}

          {snapshot.splitLines?.map((sl, i) =>
            sl.axis === 'x' ? (
              <line key={i} x1={mapX(sl.pos, xDom, padL, plotW)} y1={padT} x2={mapX(sl.pos, xDom, padL, plotW)} y2={H - padB} stroke={sl.color ?? '#e6c291'} strokeDasharray="4 4" strokeOpacity="0.6" strokeWidth="1.2" />
            ) : (
              <line key={i} x1={padL} y1={mapY(sl.pos, yDom, padT, plotH)} x2={W - padR} y2={mapY(sl.pos, yDom, padT, plotH)} stroke={sl.color ?? '#e6c291'} strokeDasharray="4 4" strokeOpacity="0.6" strokeWidth="1.2" />
            )
          )}

          {snapshot.points?.map((p, i) =>
            p.trail && p.trail.length > 1 ? (
              <path
                key={`tr-${i}`}
                fill="none"
                stroke="var(--tm-accent)"
                strokeOpacity="0.48"
                strokeWidth="1.4"
                d={buildMonotoneSplinePath(p.trail.map((t) => ({ x: mapX(t.x, xDom, padL, plotW), y: mapY(t.y, yDom, padT, plotH) })))}
              />
            ) : null
          )}

          {snapshot.curve && snapshot.curve.some((c) => c.lo !== undefined && c.hi !== undefined) && (() => {
            const outerUp = snapshot.curve.map((c) => `${mapX(c.x, xDom, padL, plotW).toFixed(1)},${mapY(c.hi ?? c.y, yDom, padT, plotH).toFixed(1)}`);
            const outerDn = [...snapshot.curve].reverse().map((c) => `${mapX(c.x, xDom, padL, plotW).toFixed(1)},${mapY(c.lo ?? c.y, yDom, padT, plotH).toFixed(1)}`);
            const innerUp = snapshot.curve.map((c) => {
              const half = ((c.hi ?? c.y) - c.y) * 0.5;
              return `${mapX(c.x, xDom, padL, plotW).toFixed(1)},${mapY(c.y + half, yDom, padT, plotH).toFixed(1)}`;
            });
            const innerDn = [...snapshot.curve].reverse().map((c) => {
              const half = (c.y - (c.lo ?? c.y)) * 0.5;
              return `${mapX(c.x, xDom, padL, plotW).toFixed(1)},${mapY(c.y - half, yDom, padT, plotH).toFixed(1)}`;
            });
            return (
              <g>
                <polygon points={[...outerUp, ...outerDn].join(' ')} fill="rgba(96, 165, 250, 0.14)" />
                <polygon points={[...innerUp, ...innerDn].join(' ')} fill="rgba(96, 165, 250, 0.24)" />
                <polyline fill="none" stroke="rgba(96, 165, 250, 0.45)" strokeWidth="1" points={outerUp.join(' ')} />
                <polyline fill="none" stroke="rgba(96, 165, 250, 0.45)" strokeWidth="1" points={outerDn.join(' ')} />
              </g>
            );
          })()}

          {snapshot.viz === 'regression' && snapshot.points?.map((p, i) =>
            p.predY !== undefined ? (
              <line key={`res-${i}`} x1={mapX(p.x, xDom, padL, plotW)} y1={mapY(p.y, yDom, padT, plotH)} x2={mapX(p.x, xDom, padL, plotW)} y2={mapY(p.predY, yDom, padT, plotH)} stroke="#f87171" strokeOpacity="0.48" strokeDasharray="2 2" strokeWidth="1.2" />
            ) : null
          )}

          {snapshot.extraCurves?.map((ec, i) => (
            <path
              key={i}
              fill="none"
              stroke={ec.color}
              strokeWidth="1.9"
              strokeDasharray="5 4"
              d={buildMonotoneSplinePath(ec.pts.map((pt) => ({ x: mapX(pt.x, xDom, padL, plotW), y: mapY(pt.y, yDom, padT, plotH) })))}
            />
          ))}

          {smoothCurvePath && (
            <path
              d={smoothCurvePath}
              fill="none"
              stroke="var(--tm-accent)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter={`url(#glow-${uid})`}
            />
          )}

          {snapshot.centroids?.map((c, i) => {
            const cx = mapX(c.x, xDom, padL, plotW);
            const cy = mapY(c.y, yDom, padT, plotH);
            const col = PALETTE[c.colorIdx % PALETTE.length];
            return (
              <g key={`c-${i}`}>
                {(c.rx || c.ry) && (
                  <ellipse
                    cx={cx}
                    cy={cy}
                    rx={((c.rx ?? 0.25) / (xDom[1] - xDom[0])) * plotW}
                    ry={((c.ry ?? 0.25) / (yDom[1] - yDom[0])) * plotH}
                    fill={col}
                    fillOpacity="0.09"
                    stroke={col}
                    strokeOpacity="0.65"
                    strokeDasharray="4 4"
                    strokeWidth="1.5"
                  />
                )}
                {!(c.rx && snapshot.viz === 'scatter2d') && (
                  <>
                    <circle cx={cx} cy={cy} r="7" fill={col} fillOpacity="0.18" />
                    <path d={`M ${cx - 5} ${cy} L ${cx + 5} ${cy} M ${cx} ${cy - 5} L ${cx} ${cy + 5}`} stroke={col} strokeWidth="2.2" strokeLinecap="round" />
                  </>
                )}
              </g>
            );
          })}

          {isPlotViz && snapshot.points?.map((p, i) => {
            const cx = mapX(p.x, xDom, padL, plotW);
            const cy = mapY(p.y, yDom, padT, plotH);
            const col = p.isAnomaly
              ? '#f87171'
              : p.label !== undefined && p.label >= 0
                ? PALETTE[p.label % PALETTE.length]
                : '#60a5fa';
            const wScale = p.weight ? Math.max(0.7, Math.min(2.2, p.weight)) : 1;
            const coreR = (p.isCore ? 5.2 : 4.5) * wScale;
            return (
              <g key={`p-${i}`}>
                <circle cx={cx} cy={cy} r={coreR + 3.8} fill={col} fillOpacity={p.isPseudo ? 0.12 : 0.22} />
                {p.isSupport && <circle cx={cx} cy={cy} r={coreR + 4} fill="none" stroke="var(--tm-fg)" strokeOpacity="0.88" strokeWidth="1.4" strokeDasharray="2 2" />}
                {p.isMedoid && <rect x={cx - 7} y={cy - 7} width="14" height="14" rx="4" fill="none" stroke="var(--tm-fg)" strokeWidth="1.6" />}
                <circle cx={cx} cy={cy} r={coreR} fill={col} fillOpacity={p.isPseudo ? 0.58 : 1} stroke="var(--tm-surface)" strokeWidth="1.6" />
              </g>
            );
          })}

          {snapshot.pointsAlt?.map((p, i) => {
            const cx = mapX(p.x, xDom, padL, plotW);
            const cy = mapY(p.y, yDom, padT, plotH);
            return (
              <g key={`alt-${i}`}>
                <circle cx={cx} cy={cy} r="7" fill="#e6c291" fillOpacity="0.2" />
                <circle cx={cx} cy={cy} r="4.1" fill="#e6c291" stroke="var(--tm-surface)" strokeWidth="1.4" />
              </g>
            );
          })}
        </g>

        {isPlotViz && hover && (() => {
          const pillW = Math.max(122, hover.text.length * 6.5 + 18);
          const px = hover.sx + pillW + 12 > W - padR ? hover.sx - pillW - 10 : hover.sx + 10;
          const py = Math.max(padT + 4, Math.min(H - padB - 30, hover.sy - 30));
          return (
            <g pointerEvents="none">
              <line x1={hover.sx} y1={padT} x2={hover.sx} y2={H - padB} stroke="var(--tm-fg)" strokeOpacity="0.28" strokeDasharray="3 3" strokeWidth="1" />
              <circle cx={hover.sx} cy={hover.sy} r="3.5" fill="var(--tm-accent)" stroke="var(--tm-surface)" strokeWidth="1.5" />
              <rect x={px} y={py} width={pillW} height="24" rx="7" fill="var(--tm-surface)" stroke="var(--tm-line)" strokeWidth="1" />
              <text x={px + 9} y={py + 15.5} fill="var(--tm-fg)" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                {hover.text}
              </text>
            </g>
          );
        })()}

        {snapshot.viz === 'tree' && snapshot.tree && (() => {
          const { nodes, edges, boxW } = layoutTree(snapshot.tree, W, H);
          return (
            <g>
              {edges.map((e, i) => {
                const my = (e.y1 + e.y2) / 2;
                return (
                  <path
                    key={i}
                    d={`M ${e.x1} ${e.y1} C ${e.x1} ${my}, ${e.x2} ${my}, ${e.x2} ${e.y2}`}
                    fill="none"
                    stroke="var(--tm-line)"
                    strokeOpacity="0.85"
                    strokeWidth="1.5"
                  />
                );
              })}
              {nodes.map(({ n, x, y }) => {
                const stroke = n.tone === 'accent' ? 'var(--tm-accent)' : n.tone === 'ok' ? 'var(--tm-ok)' : n.tone === 'warn' ? '#f59e0b' : 'var(--tm-line)';
                const chars = Math.max(6, Math.floor((boxW - 8) / 5.7));
                return (
                  <g key={n.id}>
                    <rect x={x - boxW / 2} y={y - 17} width={boxW} height="34" rx="9" fill="var(--tm-surface-2)" stroke={stroke} strokeWidth={n.highlight ? 1.8 : 1.1} />
                    <text x={x} y={y - 1} textAnchor="middle" fill="var(--tm-fg)" fontSize="9.8" fontWeight="600">{n.label.slice(0, chars)}</text>
                    {n.sub && <text x={x} y={y + 11} textAnchor="middle" fill="var(--tm-fg-3)" fontSize="8.2" fontFamily="JetBrains Mono, monospace">{n.sub.slice(0, chars + 2)}</text>}
                  </g>
                );
              })}
            </g>
          );
        })()}

        {snapshot.viz === 'heatmap' && snapshot.heatmap && (() => {
          const { rows, cols, values, min = 0, max = 1, caption } = snapshot.heatmap;
          const nR = rows.length;
          const nC = cols.length;
          const gw = Math.min(460, W - 160);
          const gh = Math.max(140, H - 84);
          const sx = (W - gw) / 2 + 24;
          const sy = 40;
          const cw = gw / Math.max(1, nC);
          const ch = gh / Math.max(1, nR);
          return (
            <g>
              {caption && <text x={W / 2} y="15" textAnchor="middle" fill="var(--tm-fg-2)" fontSize="11" fontWeight="600">{caption}</text>}
              {cols.map((cl, ci) => (
                <text key={`hc-${ci}`} x={sx + ci * cw + cw / 2} y={sy - 8} textAnchor="middle" fill="var(--tm-fg-3)" fontSize="10" fontFamily="JetBrains Mono, monospace">{cl}</text>
              ))}
              {rows.map((rl, ri) => (
                <React.Fragment key={`hr-${ri}`}>
                  <text x={sx - 10} y={sy + ri * ch + ch / 2 + 3.5} textAnchor="end" fill="var(--tm-fg-3)" fontSize="10" fontFamily="JetBrains Mono, monospace">{rl}</text>
                  {values[ri].map((v, ci) => (
                    <g key={`${ri}-${ci}`}>
                      <rect x={sx + ci * cw + 2} y={sy + ri * ch + 2} width={cw - 4} height={ch - 4} rx="7" fill={heatColor(v, min, max)} />
                      <text x={sx + ci * cw + cw / 2} y={sy + ri * ch + ch / 2 + 3.5} textAnchor="middle" fill={v > 0.45 ? '#0b1220' : '#e2e8f0'} fontSize="9.4" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                        {v.toFixed(2)}
                      </text>
                    </g>
                  ))}
                </React.Fragment>
              ))}
              <rect x={sx + gw / 2 - 90} y={sy + gh + 16} width="180" height="7" rx="3.5" fill={`url(#heat-${uid})`} />
              <text x={sx + gw / 2 - 98} y={sy + gh + 23} textAnchor="end" fill="var(--tm-fg-3)" fontSize="9" fontFamily="JetBrains Mono, monospace">{min.toFixed(1)}</text>
              <text x={sx + gw / 2 + 98} y={sy + gh + 23} textAnchor="start" fill="var(--tm-fg-3)" fontSize="9" fontFamily="JetBrains Mono, monospace">{max.toFixed(1)}</text>
            </g>
          );
        })()}

        {snapshot.viz === 'graph' && snapshot.graph && (
          <g>
            {snapshot.graph.edges.map((e, i) => {
              const a = snapshot.graph!.nodes[e.from];
              const b = snapshot.graph!.nodes[e.to];
              if (!a || !b) return null;
              const x1 = padL + a.x * plotW;
              const y1 = padT + a.y * plotH;
              const x2 = padL + b.x * plotW;
              const y2 = padT + b.y * plotH;
              return (
                <path
                  key={`ge-${i}`}
                  d={`M ${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 - 12} ${x2} ${y2}`}
                  fill="none"
                  stroke={e.active ? 'var(--tm-accent)' : 'var(--tm-line)'}
                  strokeOpacity={Math.max(0.24, Math.min(0.92, e.weight))}
                  strokeWidth={1.2 + e.weight * 3}
                  strokeLinecap="round"
                />
              );
            })}
            {snapshot.graph.nodes.map((n) => {
              const cx = padL + n.x * plotW;
              const cy = padT + n.y * plotH;
              const fill = n.cls === 0 ? '#60a5fa' : n.cls === 1 ? '#e6c291' : '#64748b';
              return (
                <g key={n.id}>
                  <circle cx={cx} cy={cy} r="24" fill={fill} fillOpacity="0.16" />
                  <circle cx={cx} cy={cy} r="18" fill={fill} stroke="var(--tm-surface)" strokeWidth="2.2" />
                  <text x={cx} y={cy + 3.5} textAnchor="middle" fill="#0d1117" fontSize="11.5" fontWeight="700">{n.label}</text>
                  {n.score !== undefined && (
                    <g>
                      <rect x={cx - 20} y={cy + 22} width="40" height="16" rx="8" fill="var(--tm-surface)" stroke="var(--tm-line)" strokeWidth="0.9" />
                      <text x={cx} y={cy + 33} textAnchor="middle" fill="var(--tm-fg-2)" fontSize="8.6" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                        {n.score.toFixed(2)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {snapshot.viz === 'signal' && snapshot.signals && (
          <g>
            <line x1={padL} y1={padT + plotH / 2} x2={W - padR} y2={padT + plotH / 2} stroke="var(--tm-line)" strokeOpacity="0.65" strokeDasharray="3 4" />
            <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="var(--tm-line)" />
            <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="var(--tm-line)" />
            {snapshot.signals.map((sig, si) => {
              const maxAbs = Math.max(1, ...sig.values.map(Math.abs));
              const pts = sig.values.map((v, i) => ({
                x: padL + (i / Math.max(1, sig.values.length - 1)) * plotW,
                y: padT + plotH / 2 - (v / maxAbs) * (plotH * 0.39),
              }));
              return (
                <g key={si}>
                  <path d={buildMonotoneSplinePath(pts)} fill="none" stroke={sig.color} strokeWidth="2.5" strokeLinecap="round" filter={`url(#glow-${uid})`} />
                  <circle cx={padL + 14 + si * 155} cy={padT + 11} r="4" fill={sig.color} />
                  <text x={padL + 23 + si * 155} y={padT + 14.5} fill="var(--tm-fg-2)" fontSize="10.5" fontWeight="600">{sig.label}</text>
                </g>
              );
            })}
          </g>
        )}

        {snapshot.viz === 'bars' && snapshot.bars && (() => {
          const list = snapshot.bars;
          const maxV = Math.max(0.1, ...list.map((b) => Math.max(Math.abs(b.value), b.max ?? 0)));
          const hasNeg = list.some((b) => b.value < 0);
          const zeroY = hasNeg ? padT + plotH / 2 : H - padB - 2;
          const bw = Math.min(54, (plotW / Math.max(1, list.length)) * 0.62);
          const step = plotW / Math.max(1, list.length);
          return (
            <g>
              <line x1={padL} y1={zeroY} x2={W - padR} y2={zeroY} stroke="var(--tm-line)" strokeOpacity="0.85" />
              {list.map((b, i) => {
                const h = (Math.abs(b.value) / maxV) * (hasNeg ? plotH * 0.41 : plotH * 0.8);
                const x = padL + i * step + (step - bw) / 2;
                const y = b.value >= 0 ? zeroY - h : zeroY;
                const col = b.color ?? (b.value >= 0 ? '#60a5fa' : '#e6c291');
                return (
                  <g key={i}>
                    <rect x={x} y={y} width={bw} height={Math.max(3, h)} rx="6" fill={col} fillOpacity="0.88" />
                    <text x={x + bw / 2} y={H - 8} textAnchor="middle" fill="var(--tm-fg-3)" fontSize="9.8" fontFamily="JetBrains Mono, monospace">{b.label.slice(0, 9)}</text>
                    <text x={x + bw / 2} y={b.value >= 0 ? y - 6 : y + h + 13} textAnchor="middle" fill="var(--tm-fg-2)" fontSize="9.4" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                      {Math.abs(b.value) >= 10 ? b.value.toFixed(0) : b.value.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })()}
      </svg>
    </div>
  );
};
