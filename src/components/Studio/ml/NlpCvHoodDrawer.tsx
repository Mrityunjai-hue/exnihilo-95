/**
 * src/components/Studio/ml/NlpCvHoodDrawer.tsx — Shared Native "Under the hood" Slide-Over Drawer
 *
 * Reuses the exact `.tm-hood*` classes from ml-studio.css so NLP Studio & CV Pro match
 * Tabular / Image / Audio / Pose identically:
 *  - Plain-English summary & ★ Best-for-task verdict
 *  - KPI tiles
 *  - Real head-to-head Model Race bar chart
 *  - Real Loss / convergence curve SVG
 *  - Held-out Confusion Matrix & Top Learned Weights/Features
 *  - Zero-leakage / active configuration audit
 */

'use client';

import React from 'react';

export interface HoodRaceItem {
  id: string;
  label: string;
  score: number; // [0..1]
  subLabel?: string;
  winner?: boolean;
  active?: boolean;
}

export interface HoodKpi {
  label: string;
  value: string;
}

export interface HoodFeatureBar {
  label: string;
  value: number; // signed or [0..1]
  display: string;
  tone?: 'pos' | 'neg' | 'acc';
}

export interface NlpCvHoodDrawerProps {
  open: boolean;
  title?: string;
  summary: string;
  recommendedAlgo?: { label: string; why: string };
  kpis?: HoodKpi[];
  race?: HoodRaceItem[];
  lossHistory?: Array<{ epoch: number; loss: number }>;
  confusion?: number[][];
  classLabels?: string[];
  topFeatures?: HoodFeatureBar[];
  auditLines?: Array<{ label: string; value: string }>;
  onClose: () => void;
}

export const NlpCvHoodDrawer: React.FC<NlpCvHoodDrawerProps> = ({
  open,
  title = 'Under the hood',
  summary,
  recommendedAlgo,
  kpis = [],
  race = [],
  lossHistory = [],
  confusion,
  classLabels = [],
  topFeatures = [],
  auditLines = [],
  onClose,
}) => {
  if (!open) return null;

  const maxLoss = Math.max(0.01, ...lossHistory.map((h) => h.loss));
  const lossPts =
    lossHistory.length >= 2
      ? lossHistory
          .map((h, i) => {
            const x = 8 + (i / (lossHistory.length - 1)) * 314;
            const y = 10 + (1 - Math.min(1, h.loss / maxLoss)) * 62;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  const maxFeatAbs = Math.max(0.01, ...topFeatures.map((f) => Math.abs(f.value)));

  return (
    <aside className="tm-hood" data-testid="nc-hood-drawer" aria-label={title}>
      <div className="tm-hood-head">
        <h3>{title}</h3>
        <button type="button" className="tm-icon-btn" aria-label="Close Under the hood" onClick={onClose}>×</button>
      </div>

      <div className="tm-hood-body">
        <div className="tm-stack">
          <div className="tm-summary">{summary}</div>

          {recommendedAlgo && (
            <div className="tm-hood-box">
              <div className="tm-hood-box-head">
                <strong>★ Best Algorithm for this Task</strong>
                <span>recommended</span>
              </div>
              <div style={{ fontSize: 12.6, fontWeight: 650, color: 'var(--tm-accent)' }}>
                {recommendedAlgo.label}
              </div>
              <p className="nc-note">{recommendedAlgo.why}</p>
            </div>
          )}

          {kpis.length > 0 && (
            <div className="tm-kpis" style={{ gridTemplateColumns: `repeat(${Math.min(3, kpis.length)}, 1fr)` }}>
              {kpis.map((k) => (
                <div key={k.label}>
                  <small>{k.label}</small>
                  <b>{k.value}</b>
                </div>
              ))}
            </div>
          )}

          {race.length > 0 && (
            <div className="tm-hood-box">
              <div className="tm-hood-box-head">
                <strong>Model Race</strong>
                <span>held-out score</span>
              </div>
              {race.map((r) => (
                <div key={r.id} className="tm-bar-row">
                  <span className="tm-ellipsis" style={{ color: r.winner || r.active ? 'var(--tm-fg)' : undefined, fontWeight: r.winner ? 700 : 500 }}>
                    {r.winner ? '★ ' : ''}{r.label}
                  </span>
                  <div className="tm-bar-track">
                    <i
                      style={{
                        width: `${Math.max(4, Math.round(r.score * 100))}%`,
                        background: r.winner ? 'var(--tm-ok)' : r.active ? 'var(--tm-accent)' : 'var(--tm-wire)',
                      }}
                    />
                  </div>
                  <b className="tm-mono">{r.subLabel ?? `${(r.score * 100).toFixed(1)}%`}</b>
                </div>
              ))}
            </div>
          )}

          {lossPts && (
            <div className="tm-hood-box">
              <div className="tm-hood-box-head">
                <strong>Loss per epoch</strong>
                <span>{lossHistory.length} snapshots</span>
              </div>
              <svg viewBox="0 0 330 82" width="100%" height="82" aria-label="Training loss curve">
                <line x1="8" y1="72" x2="322" y2="72" stroke="var(--tm-line)" />
                <polyline points={lossPts} fill="none" stroke="var(--tm-accent)" strokeWidth="2.2" strokeLinejoin="round" />
              </svg>
              <div className="tm-legend">
                <span><i style={{ background: 'var(--tm-accent)' }} /> Start {lossHistory[0].loss.toFixed(3)} → End {lossHistory[lossHistory.length - 1].loss.toFixed(3)}</span>
              </div>
            </div>
          )}

          {confusion && confusion.length > 0 && (
            <div className="tm-hood-box">
              <div className="tm-hood-box-head">
                <strong>Confusion Matrix</strong>
                <span>actual × pred</span>
              </div>
              <div className="tm-cm" style={{ gridTemplateColumns: `repeat(${confusion.length}, minmax(0, 1fr))` }}>
                {confusion.flatMap((row, r) =>
                  row.map((val, c) => (
                    <div key={`${r}-${c}`} className={`tm-cm-cell ${r === c ? 'is-ok' : val > 0 ? 'is-err' : ''}`}>
                      <b>{val}</b>
                      <small>A:{(classLabels[r] ?? `C${r}`).slice(0, 5)} P:{(classLabels[c] ?? `C${c}`).slice(0, 5)}</small>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {topFeatures.length > 0 && (
            <div className="tm-hood-box">
              <div className="tm-hood-box-head">
                <strong>Top Features / Weights</strong>
                <span>learned impact</span>
              </div>
              {topFeatures.slice(0, 8).map((f) => (
                <div key={f.label} className="tm-bar-row">
                  <span className="tm-ellipsis">{f.label}</span>
                  <div className="tm-bar-track">
                    <i
                      style={{
                        width: `${Math.max(5, Math.round((Math.abs(f.value) / maxFeatAbs) * 100))}%`,
                        background: f.tone === 'neg' ? 'var(--tm-err)' : f.tone === 'pos' ? 'var(--tm-ok)' : 'var(--tm-accent)',
                      }}
                    />
                  </div>
                  <b className="tm-mono">{f.display}</b>
                </div>
              ))}
            </div>
          )}

          {auditLines.length > 0 && (
            <div className="tm-hood-box">
              <div className="tm-hood-box-head">
                <strong>Audit &amp; Config</strong>
                <span>zero leakage</span>
              </div>
              {auditLines.map((a) => (
                <div key={a.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 11.4 }}>
                  <span style={{ color: 'var(--tm-fg-2)' }}>{a.label}</span>
                  <b className="mono" style={{ color: 'var(--tm-fg)', textAlign: 'right' }}>{a.value}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
