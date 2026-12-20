/**
 * ResultsViews.tsx — Flagship Studio Results Views (Chart, Steps, Explain)
 *
 * Replaces raw/basic outputs with cohesive, theme-safe, interactive views:
 * - StudioChartView: KPI strip, Metric/Label pickers, Bar / Column / Donut SVG
 * - StudioStepsView: Clean logical pipeline bar (no double numbering), Prev/Next, delta badge
 * - StudioExplainView: Visual SQLite query-plan node cards with operation badges & verdict
 */

'use client';

import React, { useMemo, useState } from 'react';
import type { LogicalStepStage } from '../../../engine/logical_stepper';
import { StudioBadge, StudioButton, StudioDropdown, StudioEmptyState, StudioSegmented } from '../ui';

/* ── 1. Interactive Chart Analytics View ──────────────────────────────────── */
type ChartKind = 'bar' | 'column' | 'donut';

const PALETTE = [
  'var(--ex-info)',
  'var(--ex-accent)',
  'var(--ex-syn-keyword)',
  'var(--ex-warn)',
  'var(--ex-syn-number)',
  'var(--ex-syn-string)',
];

function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export const StudioChartView: React.FC<{ columns: string[]; rows: unknown[][] }> = ({ columns, rows }) => {
  const { numCols, labelCols } = useMemo(() => {
    const nums: number[] = [];
    const labels: number[] = [];
    columns.forEach((col, i) => {
      const sample = rows.slice(0, 20).map((r) => r[i]).filter((v) => v !== null && v !== undefined);
      const isNum = sample.length > 0 && sample.every((v) => typeof v !== 'boolean' && Number.isFinite(Number(v)));
      if (isNum) nums.push(i);
      else labels.push(i);
    });
    return { numCols: nums, labelCols: labels };
  }, [columns, rows]);

  const defaultMetric = useMemo(() => {
    const nonId = numCols.filter((i) => !columns[i].toLowerCase().endsWith('id'));
    // Prefer revenue/amount/total/sum/avg over plain counts when multiple metrics exist
    const preferred = nonId.find((i) => /rev|total|amount|sum|avg|price|score|salary/i.test(columns[i]));
    return preferred ?? nonId[0] ?? numCols[0] ?? -1;
  }, [columns, numCols]);

  const [metricIdx, setMetricIdx] = useState<number>(defaultMetric);
  const [labelIdx, setLabelIdx] = useState<number>(labelCols[0] ?? 0);
  const [kind, setKind] = useState<ChartKind>('bar');

  const activeMetric = numCols.includes(metricIdx) ? metricIdx : defaultMetric;
  const activeLabel = labelIdx >= 0 && labelIdx < columns.length ? labelIdx : 0;

  const series = useMemo(() => {
    if (activeMetric === -1 || rows.length === 0) return null;
    const pts = rows.slice(0, 14).map((r, i) => ({
      label: String(r[activeLabel] ?? `Row ${i + 1}`).slice(0, 26),
      value: Number(r[activeMetric]) || 0,
    }));
    const allVals = rows.map((r) => Number(r[activeMetric])).filter((n) => Number.isFinite(n));
    const total = allVals.reduce((a, b) => a + b, 0);
    const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1);
    const min = allVals.length ? Math.min(...allVals) : 0;
    const avg = allVals.length ? total / allVals.length : 0;
    return { pts, total, max, min, avg, maxAll: allVals.length ? Math.max(...allVals) : 0 };
  }, [rows, activeLabel, activeMetric]);

  if (!series || numCols.length === 0) {
    return (
      <StudioEmptyState
        title="No numeric metric to visualize"
        description="Run a query returning at least one numeric column (COUNT, SUM, AVG, price, score) to generate interactive charts."
      />
    );
  }

  // Donut SVG arcs
  const donutSlices = (() => {
    const posTotal = series.pts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
    const top = series.pts.slice(0, 6);
    const rest = series.pts.slice(6).reduce((s, p) => s + Math.max(0, p.value), 0);
    const finalPts = rest > 0 ? [...top, { label: 'Others', value: rest }] : top;
    const r = 56;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    return finalPts.map((p, i) => {
      const frac = Math.max(0, p.value) / posTotal;
      const dash = frac * circ;
      const slice = { ...p, pct: frac * 100, dash, offset, color: PALETTE[i % PALETTE.length] };
      offset += dash;
      return slice;
    });
  })();

  return (
    <div className="ex-chart-shell">
      {/* Toolbar: Metric / Label / Chart Type */}
      <div className="ex-chart-toolbar">
        <div className="ex-chart-controls">
          <span className="ex-chart-ctl-label">Metric</span>
          <StudioDropdown<number>
            compact
            value={activeMetric}
            onChange={setMetricIdx}
            ariaLabel="Chart metric column"
            options={numCols.map((i) => ({ value: i, label: columns[i] }))}
          />
          <span className="ex-chart-ctl-label">By</span>
          <StudioDropdown<number>
            compact
            value={activeLabel}
            onChange={setLabelIdx}
            ariaLabel="Chart label column"
            options={columns.map((c, i) => ({ value: i, label: c }))}
          />
        </div>
        <StudioSegmented<ChartKind>
          activeId={kind}
          onChange={setKind}
          items={[
            { id: 'bar', label: 'Bars' },
            { id: 'column', label: 'Columns' },
            { id: 'donut', label: 'Share' },
          ]}
        />
      </div>

      {/* KPI Strip */}
      <div className="ex-kpi-strip">
        <div className="ex-kpi-card">
          <span className="ex-kpi-label">Total {columns[activeMetric]}</span>
          <span className="ex-kpi-val">{fmtCompact(series.total)}</span>
        </div>
        <div className="ex-kpi-card">
          <span className="ex-kpi-label">Average</span>
          <span className="ex-kpi-val">{fmtCompact(series.avg)}</span>
        </div>
        <div className="ex-kpi-card">
          <span className="ex-kpi-label">Highest</span>
          <span className="ex-kpi-val">{fmtCompact(series.maxAll)}</span>
        </div>
        <div className="ex-kpi-card">
          <span className="ex-kpi-label">Lowest</span>
          <span className="ex-kpi-val">{fmtCompact(series.min)}</span>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="ex-chart-body">
        {kind === 'bar' ? (
          <div className="ex-chart-list">
            {series.pts.map((p, i) => {
              const share = series.total > 0 ? (p.value / series.total) * 100 : 0;
              return (
                <div key={i} className="ex-chart-row">
                  <span className="ex-chart-lbl" title={p.label}>{p.label}</span>
                  <div className="ex-chart-track">
                    <div
                      className="ex-chart-fill"
                      style={{
                        width: `${Math.max(2, (Math.abs(p.value) / series.max) * 100)}%`,
                        background: i === 0 ? 'var(--ex-accent)' : 'var(--ex-info)',
                      }}
                    />
                  </div>
                  <span className="ex-chart-val">
                    {fmtCompact(p.value)}
                    <span className="ex-chart-pct">{share.toFixed(1)}%</span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : kind === 'column' ? (
          <div className="ex-col-chart">
            {series.pts.slice(0, 10).map((p, i) => {
              const hPct = Math.max(4, (Math.abs(p.value) / series.max) * 100);
              return (
                <div key={i} className="ex-col-item" title={`${p.label}: ${fmtCompact(p.value)}`}>
                  <span className="ex-col-val">{fmtCompact(p.value)}</span>
                  <div className="ex-col-track">
                    <div
                      className="ex-col-bar"
                      style={{
                        height: `${hPct}%`,
                        background: i === 0 ? 'var(--ex-accent)' : 'var(--ex-info)',
                      }}
                    />
                  </div>
                  <span className="ex-col-lbl">{p.label.split(' ')[0]}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="ex-donut-wrap">
            <svg width="160" height="160" viewBox="0 0 160 160" aria-label={`Share of ${columns[activeMetric]}`}>
              <circle cx="80" cy="80" r="56" fill="none" stroke="var(--ex-bg-active)" strokeWidth="20" />
              {donutSlices.map((s, i) => (
                <circle
                  key={i}
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke={s.color}
                  strokeWidth="20"
                  strokeDasharray={`${s.dash} ${2 * Math.PI * 56}`}
                  strokeDashoffset={-s.offset}
                  transform="rotate(-90 80 80)"
                />
              ))}
              <text x="80" y="76" textAnchor="middle" fill="var(--ex-text-muted)" fontSize="10" fontFamily="var(--ex-font-sans)">
                TOTAL
              </text>
              <text x="80" y="94" textAnchor="middle" fill="var(--ex-text-primary)" fontSize="15" fontWeight="600" fontFamily="var(--ex-font-mono)">
                {fmtCompact(series.total)}
              </text>
            </svg>
            <div className="ex-donut-legend">
              {donutSlices.map((s, i) => (
                <div key={i} className="ex-donut-item">
                  <span className="ex-donut-dot" style={{ background: s.color }} />
                  <span className="ex-donut-name">{s.label}</span>
                  <span className="ex-donut-num">{s.pct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ── 2. Clean Logical Steps Pipeline View ─────────────────────────────────── */
export const StudioStepsView: React.FC<{
  stages: LogicalStepStage[];
  activeIdx: number;
  reason: string | null;
  onSelectIdx: (i: number) => void;
}> = ({ stages, activeIdx, reason, onSelectIdx }) => {
  if (reason) {
    return <StudioEmptyState title="Step preview unavailable" description={reason} />;
  }
  if (stages.length === 0) {
    return (
      <StudioEmptyState
        title="Tracing logical execution stages…"
        description="Evaluating FROM, JOIN, WHERE, GROUP BY, SELECT, and ORDER BY in memory."
      />
    );
  }

  const safeIdx = Math.min(activeIdx, stages.length - 1);
  const current = stages[safeIdx];
  const prev = safeIdx > 0 ? stages[safeIdx - 1] : null;
  const cleanLabel = (raw: string) => raw.replace(/^\d+\.\s*/, '').trim();

  return (
    <div className="ex-steps-shell">
      <div className="ex-steps-bar">
        <div className="ex-steps-track">
          {stages.map((s, i) => (
            <React.Fragment key={s.id}>
              {i > 0 && <span className="ex-steps-arrow" aria-hidden="true">→</span>}
              <button
                type="button"
                className={`ex-step-pill ${i === safeIdx ? 'is-active' : i < safeIdx ? 'is-done' : ''}`.trim()}
                onClick={() => onSelectIdx(i)}
              >
                <span className="ex-step-num">{i + 1}</span>
                <span>{cleanLabel(s.label)}</span>
                <span className="ex-step-rows">{s.rowCount}</span>
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="ex-steps-nav">
          <StudioButton size="sm" variant="secondary" disabled={safeIdx <= 0} onClick={() => onSelectIdx(safeIdx - 1)}>
            Prev
          </StudioButton>
          <StudioButton size="sm" variant="secondary" disabled={safeIdx >= stages.length - 1} onClick={() => onSelectIdx(safeIdx + 1)}>
            Next
          </StudioButton>
        </div>
      </div>

      <div className="ex-steps-meta">
        <span>{current.narration}</span>
        {prev && prev.rowCount !== current.rowCount && (
          <StudioBadge tone={current.rowCount < prev.rowCount ? 'warning' : 'info'}>
            {prev.rowCount} → {current.rowCount} rows
          </StudioBadge>
        )}
      </div>

      <div className="ex-table-scroll">
        <table className="ex-table">
          <thead>
            <tr>
              {current.columns.map((c, ci) => <th key={`${c}_${ci}`}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {current.rows.map((r, ri) => (
              <tr key={ri}>
                {(Array.isArray(r) ? r : []).map((cell, ci) => (
                  <td key={ci} className={cell === null ? 'is-null' : typeof cell === 'number' ? 'is-num' : ''}>
                    {cell === null ? 'NULL' : String(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ── 3. Visual Query Execution Plan (Explain) ─────────────────────────────── */
interface PlanNode {
  id: string;
  parent: string;
  detail: string;
  badge: string;
  tone: 'success' | 'info' | 'warning' | 'neutral';
  tip: string;
}

function parsePlanLines(lines: string[]): PlanNode[] {
  return lines
    .map((line, i) => {
      const parts = line.split('|').map((s) => s.trim());
      if (parts.length < 4) return null;
      const detail = parts.slice(3).join(' | ');
      const up = detail.toUpperCase();
      if (up.includes('USING INDEX') || up.includes('USING COVERING INDEX')) {
        return { id: parts[0], parent: parts[1], detail, badge: 'Index Search', tone: 'success' as const, tip: 'Fast lookup using an active B-tree index.' };
      }
      if (up.includes('PRIMARY KEY')) {
        return { id: parts[0], parent: parts[1], detail, badge: 'PK Lookup', tone: 'info' as const, tip: 'Direct O(log n) rowid lookup via primary key.' };
      }
      if (up.includes('TEMP B-TREE')) {
        return { id: parts[0], parent: parts[1], detail, badge: 'Temp Sort', tone: 'warning' as const, tip: 'SQLite builds an in-memory sort tree for grouping or ordering.' };
      }
      if (up.includes('SCAN')) {
        return { id: parts[0], parent: parts[1], detail, badge: 'Full Scan', tone: 'warning' as const, tip: 'Reads every row sequentially — fine on small tables, consider an index at scale.' };
      }
      return { id: `${parts[0]}_${i}`, parent: parts[1], detail, badge: 'Step', tone: 'neutral' as const, tip: 'Internal SQLite execution step.' };
    })
    .filter((n): n is PlanNode => n !== null);
}

export const StudioExplainView: React.FC<{ lines: string[] }> = ({ lines }) => {
  const nodes = useMemo(() => parsePlanLines(lines), [lines]);

  if (lines.length === 0) {
    return <StudioEmptyState title="Analyzing query plan…" description="Inspecting SQLite execution strategy in memory." />;
  }

  if (nodes.length === 0) {
    return (
      <div className="ex-explain-shell">
        <div className="ex-explain-fallback">{lines.join('\n')}</div>
      </div>
    );
  }

  const indexHits = nodes.filter((n) => n.tone === 'success' || n.tone === 'info').length;
  const scans = nodes.filter((n) => n.badge === 'Full Scan').length;
  const sorts = nodes.filter((n) => n.badge === 'Temp Sort').length;

  return (
    <div className="ex-explain-shell">
      <div className="ex-explain-verdict">
        <div>
          <strong>Execution Plan Overview</strong>
          <span className="ex-explain-sub">
            {indexHits} indexed lookup{indexHits === 1 ? '' : 's'} · {scans} full scan{scans === 1 ? '' : 's'} · {sorts} temp sort{sorts === 1 ? '' : 's'}
          </span>
        </div>
        <StudioBadge tone={scans === 0 ? 'success' : 'warning'}>
          {scans === 0 ? 'Index Optimized' : 'Small-Table Scan'}
        </StudioBadge>
      </div>

      <div className="ex-explain-list">
        {nodes.map((node, i) => (
          <div key={`${node.id}_${i}`} className="ex-explain-node" style={{ marginLeft: node.parent !== '0' ? 24 : 0 }}>
            <div className="ex-explain-node-head">
              <span className="ex-step-num">{i + 1}</span>
              <StudioBadge tone={node.tone}>{node.badge}</StudioBadge>
              <code className="ex-explain-code">{node.detail}</code>
            </div>
            <div className="ex-explain-tip">{node.tip}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
