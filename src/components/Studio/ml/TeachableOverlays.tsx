/**
 * TeachableOverlays.tsx — "Under the hood" Slide-Over Drawer & Export Model Modal
 *
 * Closely mirrors Google Teachable Machine's progressive disclosure:
 *  - `UnderTheHoodDrawer`: 400px (expandable to 700px with ↔) side panel that
 *    pushes the flex canvas smoothly left instead of covering Preview!
 *  - `ExportModelModal`: clean centered modal for Jupyter .ipynb, predict.py,
 *    .exml project bundle, and SQLite write-back.
 */

'use client';

import React, { useMemo, useState } from 'react';
import type {
  DecisionTreeNode,
  MLFlowProjectV1,
  SplitDataset,
  TrainedModelArtifact,
} from '../../../types/ml';
import { evaluateClassification } from '../../../engine/ml/core/metrics';
import {
  exportExmlBundle,
  exportInferenceIpynb,
  exportStandalonePythonScript,
  exportTrainingIpynb,
} from '../../../utils/mlExporters';
import { sanitizeSqlIdentifier } from '../../../utils/mlValidation';
import type { TrainedImageBundle } from '../../../engine/ml/image/imageTrainer';
import { NeuralNetNodeGraph } from './NeuralNetNodeGraph';

function downloadText(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const MiniTreeSvg: React.FC<{ root: DecisionTreeNode }> = ({ root }) => {
  const items: Array<{ node: DecisionTreeNode; x: number; y: number; px?: number; py?: number }> = [];
  const walk = (n: DecisionTreeNode, x: number, y: number, span: number, depth: number, px?: number, py?: number) => {
    items.push({ node: n, x, y, px, py });
    if (n.leaf || depth >= 3) return;
    if (n.left) walk(n.left, x - span, y + 66, span * 0.52, depth + 1, x, y);
    if (n.right) walk(n.right, x + span, y + 66, span * 0.52, depth + 1, x, y);
  };
  walk(root, 200, 26, 92, 0);
  return (
    <svg viewBox="0 0 400 245" width="100%" height="220">
      {items.map((it, i) =>
        it.px !== undefined && it.py !== undefined ? (
          <line key={`l-${i}`} x1={it.px} y1={it.py + 14} x2={it.x} y2={it.y - 14} stroke="var(--tm-wire)" strokeWidth="1.5" />
        ) : null
      )}
      {items.map((it, i) => (
        <g key={`n-${i}`}>
          <rect
            x={it.x - 38}
            y={it.y - 14}
            width={76}
            height={28}
            rx={6}
            fill={it.node.leaf ? 'var(--tm-ok-soft)' : 'var(--tm-tint)'}
            stroke={it.node.leaf ? 'var(--tm-ok)' : 'var(--tm-line)'}
          />
          <text x={it.x} y={it.y - 1} textAnchor="middle" fill="var(--tm-fg)" fontSize="8" fontFamily="JetBrains Mono, monospace">
            {it.node.leaf
              ? it.node.probs ? `P=${Math.round((it.node.probs[1] ?? it.node.probs[0]) * 100)}%` : `${(it.node.value ?? 0).toFixed(0)}`
              : `${(it.node.featureName ?? '').slice(0, 9)}`}
          </text>
          <text x={it.x} y={it.y + 9} textAnchor="middle" fill="var(--tm-fg-3)" fontSize="7" fontFamily="JetBrains Mono, monospace">
            {it.node.leaf ? `n=${it.node.samples}` : `≤ ${(it.node.threshold ?? 0).toFixed(1)}`}
          </text>
        </g>
      ))}
    </svg>
  );
};

export const UnderTheHoodDrawer: React.FC<{
  open: boolean;
  artifact: TrainedModelArtifact | null;
  splitDataset: SplitDataset | null;
  imageBundle?: TrainedImageBundle | null;
  threshold: number;
  onThresholdChange: (t: number) => void;
  onClose: () => void;
}> = ({ open, artifact, splitDataset, imageBundle, threshold, onThresholdChange, onClose }) => {
  const [wide, setWide] = useState(false);
  const [selCell, setSelCell] = useState<{ actual: number; pred: number } | null>(null);

  const cls = useMemo(() => {
    const raw = artifact?.evalReport.classification;
    if (!raw) return null;
    if (Math.abs(threshold - raw.threshold) < 0.001) return raw;
    return evaluateClassification(raw.testActual, raw.testProbs, raw.classLabels, raw.testActual, threshold);
  }, [artifact, threshold]);

  const sampleRows = useMemo(() => {
    if (!selCell || !cls || !splitDataset) return [];
    const out: Array<{ idx: number; conf: number; row: Record<string, string | number | boolean | null> }> = [];
    for (let i = 0; i < cls.testActual.length && out.length < 6; i++) {
      const probs = cls.testProbs[i] ?? [];
      const pred = cls.classLabels.length === 2 ? ((probs[1] ?? 0) >= threshold ? 1 : 0) : probs.indexOf(Math.max(...probs));
      if (cls.testActual[i] === selCell.actual && pred === selCell.pred) {
        out.push({ idx: i + 1, conf: Math.max(...probs, 0), row: splitDataset.rawTestRows[i] ?? {} });
      }
    }
    return out;
  }, [selCell, cls, splitDataset, threshold]);

  if (!open) return null;

  return (
    <aside className={`tm-hood ${wide ? 'is-wide' : ''}`} data-testid="tm-under-the-hood" aria-label="Under the hood diagnostics">
      <div className="tm-hood-head">
        <h3>Under the hood</h3>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="tm-icon-btn" title={wide ? 'Narrow panel' : 'Expand panel'} onClick={() => setWide((w) => !w)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />
            </svg>
          </button>
          <button type="button" className="tm-icon-btn" aria-label="Close Under the hood" onClick={onClose}>×</button>
        </div>
      </div>

      <div className="tm-hood-body">
        {!artifact ? (
          <p className="tm-empty-note">Train a model to see more detailed information about it here.</p>
        ) : (
          <div className="tm-stack">
            <div className="tm-summary">{artifact.evalReport.summary}</div>

            {artifact.evalReport.generalizationWarning && (
              <div className="tm-imbalance-note" data-testid="tm-gen-warning">
                <strong>Reality check:</strong>
                <ul className="tm-warn-list">
                  {artifact.evalReport.generalizationWarning
                    .split('\n')
                    .filter(Boolean)
                    .map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                </ul>
              </div>
            )}

            {/* Accuracy / Metrics Summary */}
            {cls && (() => {
              const noHonestTest = /too few unique angles/i.test(artifact.evalReport.summary);
              return (
              <>
                <div className="tm-kpis is-6" data-testid="tm-hood-kpis">
                  <div><small>{noHonestTest ? 'Test Acc' : 'Accuracy'}</small><b>{noHonestTest ? 'N/A' : `${(cls.accuracy * 100).toFixed(1)}%`}</b></div>
                  <div><small>Macro F1</small><b>{noHonestTest ? 'N/A' : `${(cls.macroF1 * 100).toFixed(1)}%`}</b></div>
                  <div><small>Precision</small><b>{noHonestTest ? 'N/A' : `${(cls.precision * 100).toFixed(1)}%`}</b></div>
                  <div><small>Recall</small><b>{noHonestTest ? 'N/A' : `${(cls.recall * 100).toFixed(1)}%`}</b></div>
                  <div><small>ROC-AUC</small><b>{noHonestTest ? 'N/A' : cls.rocAuc.toFixed(2)}</b></div>
                  <div><small>Baseline</small><b>{noHonestTest ? 'N/A' : `${(cls.baselineAccuracy * 100).toFixed(1)}%`}</b></div>
                </div>

                {/* Dataset Health, Split & Model Spec (scannable at a glance!) */}
                <div className="tm-hood-box" data-testid="tm-hood-meta">
                  <div className="tm-hood-box-head">
                    <strong>Run Overview &amp; Split</strong>
                    <span>{artifact.evalReport.trainMs} ms</span>
                  </div>
                  <div className="tm-meta-grid">
                    <div><small>Model</small><b>{artifact.evalReport.modelLabel}</b></div>
                    {imageBundle ? (
                      <>
                        <div><small>Mode</small><b>{imageBundle.predictionMode === 'multi' ? 'Multi-label (OvR)' : 'Single-label'}</b></div>
                        <div><small>Unique Split</small><b>{imageBundle.uniqueTrainGroups} / {imageBundle.uniqueValGroups} / {imageBundle.uniqueTestGroups}</b></div>
                        <div><small>Calibration</small><b>T = {imageBundle.temperature.toFixed(2)}</b></div>
                        <div><small>Train Acc</small><b>{(imageBundle.trainAcc * 100).toFixed(0)}%</b></div>
                        <div><small>Val Acc</small><b>{(imageBundle.valAcc * 100).toFixed(0)}%</b></div>
                      </>
                    ) : splitDataset ? (
                      <>
                        <div><small>Split Rows</small><b>{splitDataset.trainCount} / {splitDataset.valCount} / {splitDataset.testCount}</b></div>
                        <div><small>Features</small><b>{splitDataset.featureCount} cols</b></div>
                      </>
                    ) : null}
                  </div>
                  {imageBundle && imageBundle.classStats.length > 0 && (
                    <div className="tm-perclass-wrap">
                      <table className="tm-perclass-tbl">
                        <thead>
                          <tr><th>Class</th><th>Samples</th><th>Unique</th><th>Blurry</th></tr>
                        </thead>
                        <tbody>
                          {imageBundle.classStats.map((cs) => (
                            <tr key={cs.name}>
                              <td>{cs.name}</td>
                              <td>{cs.total}</td>
                              <td>{cs.unique}</td>
                              <td>{cs.blurryCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Per-Class Accuracy, Precision, Recall & F1 */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head">
                    <strong>Per-class Breakdown</strong>
                    <span>{noHonestTest ? 'train fallback (not test)' : 'test split'}</span>
                  </div>
                  <table className="tm-perclass-tbl">
                    <thead>
                      <tr><th>Class</th><th>Acc</th><th>Prec</th><th>Rec</th><th>F1</th></tr>
                    </thead>
                    <tbody>
                      {cls.classLabels.map((lbl, r) => {
                        const row = cls.confusionMatrix[r] ?? [];
                        const tp = row[r] ?? 0;
                        const actualTotal = row.reduce((a, b) => a + b, 0);
                        const predTotal = cls.confusionMatrix.reduce((a, cr) => a + (cr[r] ?? 0), 0);
                        const acc = actualTotal > 0 ? tp / actualTotal : 0;
                        const prec = predTotal > 0 ? tp / predTotal : 0;
                        const rec = actualTotal > 0 ? tp / actualTotal : 0;
                        const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
                        return (
                          <tr key={lbl}>
                            <td>{lbl}</td>
                            <td>{(acc * 100).toFixed(0)}%</td>
                            <td>{(prec * 100).toFixed(0)}%</td>
                            <td>{(rec * 100).toFixed(0)}%</td>
                            <td>{(f1 * 100).toFixed(0)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Threshold + Confusion Matrix */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head">
                    <strong>Confusion Matrix</strong>
                    <span>{noHonestTest ? 'train fallback' : 'click cell'}</span>
                  </div>
                  {cls.classLabels.length === 2 && (
                    <label className="tm-slider" style={{ marginBottom: 8 }}>
                      <div><span>Decision threshold</span><b>{threshold.toFixed(2)}</b></div>
                      <input type="range" min={0.05} max={0.95} step={0.01} value={threshold} onChange={(e) => onThresholdChange(Number(e.target.value))} />
                    </label>
                  )}
                  <div className="tm-cm" style={{ gridTemplateColumns: `repeat(${cls.confusionMatrix.length}, 1fr)` }}>
                    {cls.confusionMatrix.flatMap((row, r) =>
                      row.map((val, c) => (
                        <button
                          key={`${r}-${c}`}
                          type="button"
                          className={`tm-cm-cell ${r === c ? 'is-ok' : 'is-err'} ${selCell?.actual === r && selCell?.pred === c ? 'is-sel' : ''}`}
                          onClick={() => setSelCell({ actual: r, pred: c })}
                        >
                          <b>{val}</b>
                          <small>A:{cls.classLabels[r].slice(0, 10)} → P:{cls.classLabels[c].slice(0, 10)}</small>
                        </button>
                      ))
                    )}
                  </div>
                  {selCell && sampleRows.length > 0 && (
                    <div className="tm-cm-samples">
                      <small>Sample rows ({sampleRows.length}):</small>
                      {sampleRows.map((sr) => (
                        <div key={sr.idx} className="tm-cm-sample-line">
                          <b>#{sr.idx}</b> ({(sr.conf * 100).toFixed(0)}%) —{' '}
                          {Object.entries(sr.row).filter(([k]) => !k.startsWith('px_')).slice(0, 4).map(([k, v]) => `${k}=${v}`).join(', ') || 'image sample'}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ROC Curve */}
                {cls.rocCurve.length > 2 && (
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>ROC Curve</strong><span>PR-AUC {cls.prAuc.toFixed(2)}</span></div>
                    <svg viewBox="0 0 320 140" width="100%" height="136">
                      <line x1="12" y1="128" x2="308" y2="10" stroke="var(--tm-wire)" strokeDasharray="3 3" />
                      <polyline
                        points={cls.rocCurve.map((p) => `${12 + p.x * 296},${128 - p.y * 118}`).join(' ')}
                        fill="none"
                        stroke="var(--tm-accent)"
                        strokeWidth="2.4"
                      />
                    </svg>
                  </div>
                )}
              </>
              );
            })()}

            {artifact.evalReport.regression && (
              <>
                <div className="tm-kpis">
                  <div><small>RMSE</small><b>{artifact.evalReport.regression.rmse.toFixed(0)}</b></div>
                  <div><small>MAE</small><b>{artifact.evalReport.regression.mae.toFixed(0)}</b></div>
                  <div><small>R²</small><b>{artifact.evalReport.regression.r2.toFixed(2)}</b></div>
                </div>
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Actual vs. Predicted</strong><span>test split</span></div>
                  <svg viewBox="0 0 320 160" width="100%" height="156">
                    {(() => {
                      const pts = artifact.evalReport.regression!.actualVsPred;
                      const vals = pts.flatMap((p) => [p.actual, p.pred]);
                      const lo = Math.min(...vals);
                      const hi = Math.max(...vals);
                      const span = Math.max(1e-6, hi - lo);
                      return (
                        <>
                          <line x1="12" y1="148" x2="308" y2="12" stroke="var(--tm-wire)" strokeDasharray="3 3" />
                          {pts.slice(0, 180).map((p, i) => (
                            <circle key={i} cx={12 + ((p.actual - lo) / span) * 296} cy={148 - ((p.pred - lo) / span) * 136} r={2.8} fill="var(--tm-accent)" fillOpacity="0.65" />
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              </>
            )}

            {artifact.evalReport.clustering && (
              <div className="tm-hood-box">
                <div className="tm-hood-box-head"><strong>2D PCA Clusters</strong><span>Silhouette {artifact.evalReport.clustering.silhouette.toFixed(2)}</span></div>
                <svg viewBox="-1.2 -1.2 2.4 2.4" width="100%" height="180">
                  {(() => {
                    const pts = artifact.evalReport.clustering!.pca2d;
                    const mx = Math.max(...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))), 0.1);
                    const cols = ['#1967d2', '#0d9488', '#d97706', '#dc2626', '#7c3aed', '#0891b2'];
                    return pts.map((p, i) => (
                      <circle key={i} cx={p.x / mx} cy={-p.y / mx} r={0.045} fill={cols[p.cluster % cols.length]} fillOpacity="0.82" />
                    ));
                  })()}
                </svg>
              </div>
            )}

            {/* Loss per epoch (ALWAYS rendered — real curves for OvR Multi-label, Logistic, GBDT & MLP!) */}
            <div className="tm-hood-box" data-testid="tm-loss-box">
              <div className="tm-hood-box-head">
                <strong>Loss per epoch</strong>
                <span>
                  {artifact.evalReport.history.length > 0
                    ? artifact.evalReport.overfitDetected
                      ? 'Overfit alert'
                      : `${artifact.evalReport.history[artifact.evalReport.history.length - 1].totalEpochs} epochs`
                    : 'Closed-form'}
                </span>
              </div>
              {artifact.evalReport.history.length > 0 ? (
                <>
                  {(() => {
                    const h = artifact.evalReport.history;
                    const first = h[0];
                    const last = h[h.length - 1];
                    const maxL = Math.max(...h.flatMap((p) => [p.trainLoss, p.valLoss]), 0.1);
                    const minL = 0;
                    const toPts = (k: 'trainLoss' | 'valLoss') =>
                      h.map((p, i) => `${28 + (i / Math.max(1, h.length - 1)) * 282},${106 - ((p[k] - minL) / Math.max(1e-6, maxL - minL)) * 90}`).join(' ');
                    return (
                      <>
                        <svg viewBox="0 0 320 122" width="100%" height="118">
                          <line x1="28" y1="16" x2="310" y2="16" stroke="var(--tm-line)" strokeDasharray="3 3" />
                          <line x1="28" y1="61" x2="310" y2="61" stroke="var(--tm-line)" strokeDasharray="3 3" />
                          <line x1="28" y1="106" x2="310" y2="106" stroke="var(--tm-line)" />
                          <text x="24" y="19" textAnchor="end" fill="var(--tm-fg-3)" fontSize="8" fontFamily="JetBrains Mono, monospace">{maxL.toFixed(2)}</text>
                          <text x="24" y="64" textAnchor="end" fill="var(--tm-fg-3)" fontSize="8" fontFamily="JetBrains Mono, monospace">{(maxL / 2).toFixed(2)}</text>
                          <text x="24" y="109" textAnchor="end" fill="var(--tm-fg-3)" fontSize="8" fontFamily="JetBrains Mono, monospace">0.00</text>
                          <polyline points={toPts('trainLoss')} fill="none" stroke="var(--tm-accent)" strokeWidth="2.2" />
                          <polyline points={toPts('valLoss')} fill="none" stroke="var(--tm-ok)" strokeWidth="2.2" />
                        </svg>
                        <div className="tm-loss-stats">
                          <span><i style={{ background: 'var(--tm-accent)' }} />Train {first.trainLoss.toFixed(2)} → <b>{last.trainLoss.toFixed(2)}</b></span>
                          <span><i style={{ background: 'var(--tm-ok)' }} />Val {first.valLoss.toFixed(2)} → <b>{last.valLoss.toFixed(2)}</b></span>
                        </div>
                      </>
                    );
                  })()}
                </>
              ) : (
                <p className="tm-muted-sm">
                  Cosine Prototype computes class centroids in 1 closed-form pass (no gradient epochs). Switch Head Algorithm to <strong>Softmax Logistic</strong> or <strong>MLP</strong> (or enable <strong>Multi-label</strong>) to inspect epoch loss curves.
                </p>
              )}
            </div>

            {/* Neural Network full graph */}
            {artifact.weights.type === 'mlp' && (
              <div className="tm-hood-box">
                <div className="tm-hood-box-head"><strong>Neural Network Weights</strong><span>{artifact.weights.layers.join(' → ')}</span></div>
                <NeuralNetNodeGraph
                  layers={artifact.weights.layers.map((n) => Math.min(6, n))}
                  inputLabels={artifact.preprocessor.expandedNames.filter((n) => !n.startsWith('px_'))}
                  outputLabels={artifact.preprocessor.classLabels}
                  snapshot={artifact.evalReport.history.slice(-1)[0] ?? null}
                  isTraining={false}
                  height={190}
                />
              </div>
            )}

            {artifact.weights.type === 'tree' && (
              <div className="tm-hood-box">
                <div className="tm-hood-box-head"><strong>Decision Tree Map</strong><span>top 3 levels</span></div>
                <MiniTreeSvg root={artifact.weights.root} />
              </div>
            )}

            {/* Model Race */}
            {artifact.race && artifact.race.length > 0 && (
              <div className="tm-hood-box">
                <div className="tm-hood-box-head"><strong>Model Race</strong><span>{artifact.race[0].metricName}</span></div>
                <div className="tm-stack" style={{ gap: 6 }}>
                  {artifact.race.map((r, i) => (
                    <div key={`${r.label}-${i}`} className="tm-bar-row">
                      <span className="tm-ellipsis">{i === 0 ? '★ ' : ''}{r.label}</span>
                      <div className="tm-bar-track">
                        <i
                          style={{
                            width: `${r.metricName === 'RMSE' ? Math.max(12, 100 - Math.min(86, (r.score / Math.max(1, artifact.race![artifact.race!.length - 1].score)) * 70)) : Math.min(100, r.score * 100)}%`,
                            background: i === 0 ? 'var(--tm-accent)' : 'var(--tm-fg-3)',
                          }}
                        />
                      </div>
                      <span className="tm-mono">{r.metricName === 'RMSE' ? r.score.toFixed(0) : `${(r.score * 100).toFixed(1)}%`}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Feature Importance */}
            {artifact.evalReport.featureImportance.length > 0 && (
              <div className="tm-hood-box">
                <div className="tm-hood-box-head"><strong>Feature Importance</strong><span>permutation drop</span></div>
                <div className="tm-stack" style={{ gap: 6 }}>
                  {artifact.evalReport.featureImportance.slice(0, 6).map((f) => {
                    const top = artifact.evalReport.featureImportance[0]?.importance || 1;
                    return (
                      <div key={f.feature} className="tm-bar-row">
                        <span className="tm-ellipsis" title={f.feature}>{f.feature}</span>
                        <div className="tm-bar-track"><i style={{ width: `${f.importance > 0 ? Math.max(4, (f.importance / top) * 100) : 0}%`, background: 'var(--tm-accent)' }} /></div>
                        <span className="tm-mono">{f.importance >= 0.01 ? f.importance.toFixed(3) : f.importance > 0 ? f.importance.toFixed(4) : '0.000'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

export const ExportModelModal: React.FC<{
  open: boolean;
  projectTitle: string;
  mode: 'tabular' | 'image';
  project: MLFlowProjectV1;
  artifact: TrainedModelArtifact | null;
  splitDataset: SplitDataset | null;
  onWritePredictionsToSql: (artifact: TrainedModelArtifact, split: SplitDataset) => Promise<void>;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  onClose: () => void;
}> = ({ open, projectTitle, mode, project, artifact, splitDataset, onWritePredictionsToSql, onNotice, onClose }) => {
  const [showCode, setShowCode] = useState(false);
  const pyCode = useMemo(() => (artifact ? exportStandalonePythonScript(artifact) : ''), [artifact]);

  if (!open || !artifact) return null;

  const base = sanitizeSqlIdentifier(projectTitle, 'exnihilo_model');

  return (
    <div className="tm-backdrop" onClick={onClose}>
      <div className="tm-modal" role="dialog" aria-modal="true" aria-label="Export Model" onClick={(e) => e.stopPropagation()}>
        <div className="tm-modal-head">
          <div>
            <h3>Export your model</h3>
            <p>Safe JSON &amp; NumPy weights — zero pickle files, runs anywhere locally.</p>
          </div>
          <button type="button" className="tm-icon-btn" aria-label="Close export modal" onClick={onClose}>×</button>
        </div>

        <div className="tm-export-grid">
          <button
            type="button"
            className="tm-export-opt is-primary"
            onClick={() => {
              downloadText(`${base}_inference.ipynb`, exportInferenceIpynb(artifact, splitDataset?.rawTestRows[0] ?? {}));
              onNotice(`Downloaded ${base}_inference.ipynb`, 'success');
            }}
          >
            <strong>Jupyter .ipynb (Inference)</strong>
            <span>Embedded weights — run predictions immediately in Jupyter or Colab.</span>
          </button>

          <button
            type="button"
            className="tm-export-opt"
            onClick={() => {
              downloadText(`${base}_training.ipynb`, exportTrainingIpynb(artifact));
              onNotice(`Downloaded ${base}_training.ipynb`, 'success');
            }}
          >
            <strong>Jupyter .ipynb (Full Training)</strong>
            <span>Clean scikit-learn pipeline matching your split &amp; algorithm.</span>
          </button>

          <button
            type="button"
            className="tm-export-opt"
            onClick={() => {
              downloadText('predict.py', pyCode, 'text/x-python');
              onNotice('Downloaded predict.py', 'success');
            }}
          >
            <strong>Standalone predict.py</strong>
            <span>Zero-dependency Python module ready for APIs or scripts.</span>
          </button>

          <button
            type="button"
            className="tm-export-opt"
            onClick={() => {
              downloadText(`${base}.exml`, exportExmlBundle(project, artifact));
              onNotice(`Saved ${base}.exml`, 'success');
            }}
          >
            <strong>Save Project (.exml)</strong>
            <span>Full project schema, hyperparameters, and trained weights.</span>
          </button>
        </div>

        {mode === 'tabular' && splitDataset && (
          <div className="tm-modal-footer-row">
            <button
              type="button"
              className="tm-btn-soft"
              onClick={async () => {
                await onWritePredictionsToSql(artifact, splitDataset);
                onClose();
              }}
            >
              Write Test Predictions → SQLite Table
            </button>
            <button type="button" className="tm-mini-link" onClick={() => setShowCode((v) => !v)}>
              {showCode ? 'Hide predict.py preview' : 'Preview predict.py'}
            </button>
          </div>
        )}

        {showCode && <pre className="tm-code">{pyCode}</pre>}
      </div>
    </div>
  );
};
