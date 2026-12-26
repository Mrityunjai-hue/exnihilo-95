/**
 * src/components/Studio/ml/HoodCharts.tsx — Clean, Smooth SVG Metric Visuals for "Under the hood"
 *
 * Uses monotone cubic Hermite splines (Fritsch–Carlson) so curves look silky smooth
 * WITHOUT ever overshooting above max or dipping below zero. Zero external chart libs.
 */

'use client';

import React, { useId } from 'react';

export interface SmoothSeries {
  label: string;
  color: string;
  values: number[];
  fillOpacity?: number;
  dashed?: boolean;
}

/** Converts (x,y) points to a smooth monotone cubic Bézier SVG path (never overshoots!). */
export function buildMonotoneSplinePath(points: Array<{ x: number; y: number }>): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (n === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(1e-6, points[i + 1].x - points[i].x);
    dx.push(dxi);
    dy.push(points[i + 1].y - points[i].y);
    m.push(dy[i] / dxi);
  }

  const t: number[] = new Array(n).fill(0);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) t[i] = 0;
    else t[i] = (m[i - 1] + m[i]) / 2;
  }

  // Clamp tangents to preserve monotonicity
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-9) {
      t[i] = 0;
      t[i + 1] = 0;
    } else {
      const a = t[i] / m[i];
      const b = t[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const k = 3 / Math.sqrt(s);
        t[i] = k * a * m[i];
        t[i + 1] = k * b * m[i];
      }
    }
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const cx1 = points[i].x + h;
    const cy1 = points[i].y + t[i] * h;
    const cx2 = points[i + 1].x - h;
    const cy2 = points[i + 1].y - t[i + 1] * h;
    d += ` C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${points[i + 1].y.toFixed(1)}`;
  }
  return d;
}

export const SmoothAreaChart: React.FC<{
  series: SmoothSeries[];
  height?: number;
  maxY?: number;
  yTickFmt?: (v: number) => string;
  xLabels?: [string, string, string];
  markerPct?: number; // 0..100 vertical dashed marker
  markerLabel?: string;
  markerColor?: string;
  showDots?: boolean;
}> = ({
  series,
  height = 128,
  maxY: maxYProp,
  yTickFmt = (v) => (v >= 10 ? v.toFixed(0) : v.toFixed(2)),
  xLabels,
  markerPct,
  markerLabel,
  markerColor = '#ef4444',
  showDots = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const W = 320;
  const H = 122;
  const padL = 32;
  const padR = 10;
  const padT = 12;
  const padB = xLabels ? 20 : 10;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const computedMax = Math.max(
    1e-6,
    maxYProp ?? Math.max(...series.flatMap((s) => s.values), 0.1) * 1.08
  );

  const gridFracs = [0, 0.5, 1];

  return (
    <div className="tm-chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={height} role="img">
        <defs>
          {series.map((s, si) => (
            <linearGradient key={si} id={`grad-${uid}-${si}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={s.fillOpacity ?? 0.22} />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
            </linearGradient>
          ))}
        </defs>

        {gridFracs.map((f) => {
          const y = padT + plotH * (1 - f);
          return (
            <g key={f}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke="var(--tm-line)"
                strokeDasharray={f === 0 ? undefined : '3 3'}
                strokeOpacity={f === 0 ? 1 : 0.7}
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fill="var(--tm-fg-3)"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {yTickFmt(computedMax * f)}
              </text>
            </g>
          );
        })}

        {markerPct !== undefined && (() => {
          const mx = padL + (Math.max(0, Math.min(100, markerPct)) / 100) * plotW;
          return (
            <g>
              <line
                x1={mx}
                y1={padT}
                x2={mx}
                y2={padT + plotH}
                stroke={markerColor}
                strokeWidth="1.4"
                strokeDasharray="3 2"
              />
              {markerLabel && (
                <text
                  x={mx + (markerPct > 78 ? -3 : 3)}
                  y={padT + 8}
                  textAnchor={markerPct > 78 ? 'end' : 'start'}
                  fill={markerColor}
                  fontSize="8"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {markerLabel}
                </text>
              )}
            </g>
          );
        })()}

        {series.map((s, si) => {
          if (s.values.length === 0) return null;
          const pts = s.values.map((v, i) => ({
            x: padL + (s.values.length === 1 ? plotW / 2 : (i / (s.values.length - 1)) * plotW),
            y: padT + plotH * (1 - Math.max(0, Math.min(1, v / computedMax))),
          }));
          const lineD = buildMonotoneSplinePath(pts);
          const baseY = padT + plotH;
          const areaD =
            pts.length >= 2
              ? `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
              : '';
          const last = pts[pts.length - 1];
          return (
            <g key={si}>
              {areaD && !s.dashed && <path d={areaD} fill={`url(#grad-${uid}-${si})`} />}
              <path
                d={lineD}
                fill="none"
                stroke={s.color}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={s.dashed ? '4 3' : undefined}
              />
              {showDots && last && (
                <>
                  <circle cx={last.x} cy={last.y} r="5.5" fill={s.color} fillOpacity="0.2" />
                  <circle cx={last.x} cy={last.y} r="2.9" fill={s.color} />
                </>
              )}
            </g>
          );
        })}

        {xLabels && (
          <>
            <text x={padL} y={H - 4} textAnchor="start" fill="var(--tm-fg-3)" fontSize="8.5" fontFamily="JetBrains Mono, monospace">{xLabels[0]}</text>
            <text x={padL + plotW / 2} y={H - 4} textAnchor="middle" fill="var(--tm-fg-3)" fontSize="8.5" fontFamily="JetBrains Mono, monospace">{xLabels[1]}</text>
            <text x={W - padR} y={H - 4} textAnchor="end" fill="var(--tm-fg-3)" fontSize="8.5" fontFamily="JetBrains Mono, monospace">{xLabels[2]}</text>
          </>
        )}
      </svg>
    </div>
  );
};

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export const DonutGauge: React.FC<{
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  size?: number;
}> = ({ segments, centerValue, centerLabel, size = 84 }) => {
  const r = 34;
  const circ = 2 * Math.PI * r;
  const total = Math.max(1e-6, segments.reduce((a, s) => a + Math.max(0, s.value), 0));
  let offset = 0;

  return (
    <div className="tm-donut-row">
      <svg width={size} height={size} viewBox="0 0 88 88" className="tm-donut-svg">
        <circle cx="44" cy="44" r={r} fill="none" stroke="var(--tm-disabled-bg)" strokeWidth="9" />
        {segments.map((s, idx) => {
          const frac = Math.max(0, s.value) / total;
          const len = frac * circ;
          const curOffset = offset;
          offset += len;
          if (len <= 0.4) return null;
          return (
            <circle
              key={idx}
              cx="44"
              cy="44"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth="9"
              strokeLinecap={segments.filter((x) => x.value > 0).length === 1 ? 'round' : 'butt'}
              strokeDasharray={`${len.toFixed(2)} ${(circ - len).toFixed(2)}`}
              strokeDashoffset={(-curOffset).toFixed(2)}
              transform="rotate(-90 44 44)"
            />
          );
        })}
        <text x="44" y="42" textAnchor="middle" fill="var(--tm-fg)" fontSize="14.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {centerValue}
        </text>
        <text x="44" y="55" textAnchor="middle" fill="var(--tm-fg-3)" fontSize="7.8" fontWeight="600">
          {centerLabel}
        </text>
      </svg>
      <div className="tm-donut-legend">
        {segments.map((s, i) => (
          <div key={i} className="tm-donut-leg-item">
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{((Math.max(0, s.value) / total) * 100).toFixed(0)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SegmentedBar: React.FC<{
  segments: DonutSegment[];
  height?: number;
}> = ({ segments, height = 10 }) => {
  const total = Math.max(1e-6, segments.reduce((a, s) => a + Math.max(0, s.value), 0));
  return (
    <div className="tm-seg-wrap">
      <div className="tm-seg-bar" style={{ height }}>
        {segments.map((s, i) => {
          const pct = (Math.max(0, s.value) / total) * 100;
          if (pct <= 0) return null;
          return <i key={i} title={`${s.label}: ${pct.toFixed(1)}%`} style={{ width: `${pct}%`, background: s.color }} />;
        })}
      </div>
      <div className="tm-seg-leg">
        {segments.map((s, i) => (
          <span key={i}>
            <b style={{ background: s.color }} />
            {s.label} <em>{((Math.max(0, s.value) / total) * 100).toFixed(0)}%</em>
          </span>
        ))}
      </div>
    </div>
  );
};
