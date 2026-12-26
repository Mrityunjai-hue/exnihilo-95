/**
 * src/components/Studio/ml/class/MlClassView.tsx — Rule-Based Atlas Editorial Lab + 3-Zone Docs
 *
 * Strict 28px alignment rail across Title, Plot Strip, Full-Width Responsive Canvas, Docked
 * Transport Bar, and Live Code Strip — ZERO dead side gutters, ZERO empty vertical void!
 */

'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ALL_ML_CLASS_ALGOS,
  ML_CLASS_TREE,
  findMlAlgoById,
  getDefaultParams,
} from '../../../../engine/ml/class/catalog';
import {
  DEFAULT_12X12_DIGIT,
  getClassificationDataset,
  getClusteringDataset,
  getRegressionDataset,
  type ClsPreset,
  type ClusterPreset,
  type RegPreset,
} from '../../../../engine/ml/class/datasets';
import { runMlClassAlgo } from '../../../../engine/ml/class/runners';
import type { MlClassPoint, MlStepSnapshot } from '../../../../engine/ml/class/types';
import { buildMonotoneSplinePath } from '../HoodCharts';
import { MlClassCanvas } from './MlClassCanvas';
import { MlClassCodePane } from './MlClassCodePane';
import { MlClassDocsView } from './MlClassDocsView';
import { MlClassTreeHome } from './MlClassTreeHome';
import { RlSnakeArena } from './labs/RlSnakeArena';
import { MctsTicTacToeLab } from './labs/MctsTicTacToeLab';
import { PpoBalancerLab } from './labs/PpoBalancerLab';
import { MlpPlayground } from './labs/MlpPlayground';
import { CnnDrawLab } from './labs/CnnDrawLab';
import { SeqGateLab } from './labs/SeqGateLab';
import { AttentionLab } from './labs/AttentionLab';
import { GenerativeLab } from './labs/GenerativeLab';
import { GraphMessageLab } from './labs/GraphMessageLab';
import { NaiveBayesTextLab } from './labs/NaiveBayesTextLab';
import { DbscanCursorLab } from './labs/DbscanCursorLab';
import { MarketBasketLab } from './labs/MarketBasketLab';

const RL_SNAKE_IDS = new Set(['rl_q_learning', 'rl_sarsa', 'rl_dqn', 'rl_reinforce', 'rl_a2c', 'rl_a3c', 'rl_dyna_q']);
const RL_MCTS_IDS = new Set(['rl_alphazero', 'rl_muzero']);
const RL_PPO_IDS = new Set(['rl_ppo', 'rl_ddpg', 'rl_td3', 'rl_sac']);
const DL_CNN_IDS = new Set(['dl_lenet', 'dl_alexnet', 'dl_vgg', 'dl_resnet', 'dl_efficientnet']);
const DL_SEQ_IDS = new Set(['dl_rnn', 'dl_lstm', 'dl_gru']);
const DL_ATTN_IDS = new Set(['dl_transformer', 'dl_bert', 'dl_gpt', 'dl_vit', 'self_bert_mlm', 'self_gpt_causal']);
const DL_GEN_IDS = new Set(['dl_autoencoder', 'dl_vae', 'dl_gan', 'dl_diffusion', 'self_mae']);
const DL_GRAPH_IDS = new Set(['dl_gnn', 'dl_gcn', 'dl_gat']);
const NB_TEXT_IDS = new Set(['cls_nb_multinomial', 'cls_nb_bernoulli']);
const DBSCAN_IDS = new Set(['uns_dbscan', 'uns_hdbscan', 'uns_optics']);
const BASKET_IDS = new Set(['uns_apriori', 'uns_fpgrowth', 'uns_eclat']);

const PROGRESS_KEY = 'exnihilo_ml_class_done_v1';

function loadDoneSet(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

/** Exact custom document + circled "i" vector icon supplied by the user. */
const DocsInfoIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="13" y="10" width="26" height="82" rx="4" stroke="currentColor" strokeWidth="4.2" fill="none" />
    <path d="M27 17 C27 14 29 12 32 12 H61 L79 30 V57 A17 17 0 0 0 60 74 A17 17 0 0 0 58 84 H32 C29 84 27 82 27 79 Z" fill="currentColor" />
    <path d="M60 12 V26 C60 29 62 31 65 31 H79 L60 12 Z" fill="var(--tm-surface, #17171a)" fillOpacity="0.95" />
    <path d="M63 16 L75 28 H65 C63.8 28 63 27.2 63 26 Z" fill="currentColor" />
    <rect x="35" y="29" width="21" height="4.5" rx="2.25" fill="var(--tm-surface, #17171a)" />
    <rect x="35" y="38" width="26" height="4.5" rx="2.25" fill="var(--tm-surface, #17171a)" />
    <rect x="35" y="47" width="15" height="4.5" rx="2.25" fill="var(--tm-surface, #17171a)" />
    <circle cx="72" cy="70" r="19" fill="var(--tm-surface, #17171a)" />
    <circle cx="72" cy="70" r="15.5" fill="currentColor" />
    <circle cx="73.2" cy="61.5" r="2.6" fill="var(--tm-surface, #17171a)" />
    <path d="M67.5 67.5 H73.8 L71.4 76.2 H74.6 L73.9 79 H66.2 L66.9 76.2 H68.6 L70.2 70.3 H66.8 Z" fill="var(--tm-surface, #17171a)" />
  </svg>
);

const CleanSparkline: React.FC<{ values: number[] }> = ({ values }) => {
  const uid = useId().replace(/:/g, '');
  if (values.length < 2) return null;
  const W = 280;
  const H = 58;
  const padY = 8;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-6, max - min);
  const pts = values.map((v, i) => ({
    x: 2 + (i / (values.length - 1)) * (W - 8),
    y: padY + (1 - (v - min) / span) * (H - padY * 2),
  }));
  const lineD = buildMonotoneSplinePath(pts);
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mlc-clean-spark" role="img" aria-label="Metric trend">
      <defs>
        <linearGradient id={`spk-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#spk-${uid})`} />
      <path d={lineD} fill="none" stroke="#34d399" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx={last.x} cy={last.y} r="5" fill="#34d399" fillOpacity="0.24" />
      <circle cx={last.x} cy={last.y} r="2.6" fill="#34d399" />
    </svg>
  );
};

function buildLegendItems(snap: MlStepSnapshot): Array<{ label: string; color: string; kind: 'dot' | 'line' | 'band' }> {
  if (snap.viz === 'regression') {
    const items: Array<{ label: string; color: string; kind: 'dot' | 'line' | 'band' }> = [
      { label: 'Observed', color: '#60a5fa', kind: 'dot' },
      { label: snap.curve?.some((c) => c.lo !== undefined) ? 'Mean μ(x)' : 'Fit ŷ', color: 'var(--tm-accent)', kind: 'line' },
    ];
    if (snap.curve?.some((c) => c.lo !== undefined)) {
      items.push({ label: '±1σ / ±2σ', color: 'rgba(96, 165, 250, 0.45)', kind: 'band' });
    }
    return items;
  }
  if (snap.viz === 'boundary') {
    return [
      { label: 'Class 0', color: '#60a5fa', kind: 'dot' },
      { label: 'Class 1', color: '#e6c291', kind: 'dot' },
    ];
  }
  if (snap.viz === 'cluster') {
    return [
      { label: 'Clusters', color: '#60a5fa', kind: 'dot' },
      { label: 'Center / Outlier', color: '#f87171', kind: 'dot' },
    ];
  }
  if (snap.viz === 'gridworld') {
    return [
      { label: 'Positive V(s)', color: '#34d399', kind: 'dot' },
      { label: 'Pit −8', color: '#f87171', kind: 'dot' },
      { label: 'Agent', color: 'var(--tm-accent)', kind: 'dot' },
    ];
  }
  return [];
}

export interface MlClassViewProps {
  onNotice?: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  onToggleMenu?: () => void;
}

export const MlClassView: React.FC<MlClassViewProps> = ({ onNotice, onToggleMenu }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [docsOpen, setDocsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['supervised']));
  const [doneIds, setDoneIds] = useState<Set<string>>(() => loadDoneSet());

  const spec = useMemo(() => findMlAlgoById(selectedId ?? 'reg_simple_linear'), [selectedId]);
  const familyTitle = useMemo(
    () => ML_CLASS_TREE.find((f) => f.id === spec.family)?.title ?? spec.family,
    [spec.family]
  );

  const [params, setParams] = useState<Record<string, number>>(() => getDefaultParams(spec));
  const [customPoints, setCustomPoints] = useState<MlClassPoint[]>(() => getRegressionDataset('curved'));
  const [nextLabel, setNextLabel] = useState(0);
  const [gridCells, setGridCells] = useState<number[]>(() => [...DEFAULT_12X12_DIGIT]);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(650);
  const [stepIdx, setStepIdx] = useState(0);
  const [presetTag, setPresetTag] = useState('curved');
  const [maxIters, setMaxIters] = useState<number>(25);
  const [itersDraft, setItersDraft] = useState<string>('25');
  const [liveLabMetrics, setLiveLabMetrics] = useState<Record<string, string | number> | null>(null);

  const commitIters = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const next = Number.isFinite(parsed) ? Math.max(5, Math.min(500, parsed)) : maxIters;
    setMaxIters(next);
    setItersDraft(String(next));
    setStepIdx((s) => Math.min(s, Math.max(0, next - 1)));
  };

  const selectAlgo = (id: string, openDocs = false) => {
    const next = findMlAlgoById(id);
    setSelectedId(id);
    setDocsOpen(openDocs);
    setParams(getDefaultParams(next));
    setPlaying(false);
    setStepIdx(0);
    setLiveLabMetrics(null);
    const nextIters = next.id === 'dl_mlp' ? 180 : next.id === 'dl_gan' ? 180 : next.family === 'reinforcement' ? 150 : 25;
    setMaxIters(nextIters);
    setItersDraft(String(nextIters));
    setExpanded((prev) => new Set(prev).add(next.family));
    if (next.presetKind === 'reg') {
      setPresetTag('curved');
      setCustomPoints(getRegressionDataset('curved'));
    } else if (next.presetKind === 'cls') {
      setPresetTag('moons');
      setCustomPoints(getClassificationDataset('moons'));
    } else if (next.presetKind === 'cluster' || next.presetKind === 'dimred' || next.presetKind === 'anomaly') {
      const p = next.presetKind === 'anomaly' ? 'outliers' : 'blobs';
      setPresetTag(p);
      setCustomPoints(getClusteringDataset(p));
    }
  };

  const toggleDone = (id: string) => {
    setDoneIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(Array.from(next)));
      } catch { /* ignore storage quota */ }
      return next;
    });
  };

  const effectiveParams = useMemo(
    () => ({ ...params, __maxIters: maxIters }),
    [maxIters, params]
  );

  const steps = useMemo(
    () => runMlClassAlgo(spec, effectiveParams, { points: customPoints, gridCells }),
    [spec, effectiveParams, customPoints, gridCells]
  );

  const safeIdx = Math.min(Math.max(0, stepIdx), Math.max(0, steps.length - 1));
  const curSnap = steps[safeIdx];
  const legendItems = useMemo(() => buildLegendItems(curSnap), [curSnap]);

  useEffect(() => {
    if (!playing || steps.length <= 1) return;
    const id = window.setInterval(() => {
      setStepIdx((cur) => {
        if (cur + 1 >= steps.length) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
    }, speedMs);
    return () => window.clearInterval(id);
  }, [playing, speedMs, steps.length]);

  const hasCustomLab =
    RL_SNAKE_IDS.has(spec.id) ||
    RL_MCTS_IDS.has(spec.id) ||
    RL_PPO_IDS.has(spec.id) ||
    spec.id === 'dl_mlp' ||
    DL_CNN_IDS.has(spec.id) ||
    DL_SEQ_IDS.has(spec.id) ||
    DL_ATTN_IDS.has(spec.id) ||
    DL_GEN_IDS.has(spec.id) ||
    DL_GRAPH_IDS.has(spec.id) ||
    NB_TEXT_IDS.has(spec.id) ||
    DBSCAN_IDS.has(spec.id) ||
    BASKET_IDS.has(spec.id);

  const lossSeriesA = steps.slice(0, safeIdx + 1).map((s) => s.lossPoint?.a).filter((v): v is number => v !== undefined && Number.isFinite(v));
  const topMetrics = useMemo(
    () => Object.entries(hasCustomLab && liveLabMetrics ? liveLabMetrics : curSnap.metrics).slice(0, 8),
    [curSnap.metrics, hasCustomLab, liveLabMetrics]
  );

  const q = query.trim().toLowerCase();
  const filteredTree = useMemo(() => {
    if (!q) return ML_CLASS_TREE;
    return ML_CLASS_TREE.map((fam) => ({
      ...fam,
      categories: fam.categories
        .map((cat) => ({
          ...cat,
          algos: cat.algos.filter(
            (a) =>
              a.name.toLowerCase().includes(q) ||
              a.category.toLowerCase().includes(q) ||
              a.summary.toLowerCase().includes(q) ||
              (a.realWorld ?? []).some((rw) => rw.toLowerCase().includes(q))
          ),
        }))
        .filter((cat) => cat.algos.length > 0),
    })).filter((fam) => fam.categories.length > 0);
  }, [q]);

  const applyPreset = (name: string) => {
    setPresetTag(name);
    setStepIdx(0);
    setPlaying(false);
    if (spec.presetKind === 'reg') setCustomPoints(getRegressionDataset(name as RegPreset));
    else if (spec.presetKind === 'cls') setCustomPoints(getClassificationDataset(name as ClsPreset));
    else setCustomPoints(getClusteringDataset(name as ClusterPreset));
  };

  const interactiveMode: 'point' | 'grid' | 'none' =
    spec.presetKind === 'grid' && curSnap.viz === 'grid_patch'
      ? 'grid'
      : ['regression', 'boundary', 'cluster'].includes(curSnap.viz) && ['reg', 'cls', 'cluster', 'anomaly'].includes(spec.presetKind)
        ? 'point'
        : 'none';

  const presetOptions =
    spec.presetKind === 'reg'
      ? ['curved', 'linear', 'outliers']
      : spec.presetKind === 'cls'
        ? ['moons', 'linear', 'circles', 'xor']
        : ['cluster', 'dimred', 'anomaly'].includes(spec.presetKind)
          ? ['blobs', 'moons', 'rings', 'outliers']
          : [];

  const tierDotClass = spec.tier === 'Exact TS' ? 'd-exact' : spec.tier === 'Edu Core' ? 'd-edu' : 'd-micro';
  const shortChip = spec.params[0]
    ? `${spec.params[0].label.split(' ')[0]}: ${params[spec.params[0].key] ?? spec.params[0].defaultVal}`
    : spec.complexity;

  const handleShare = async () => {
    const text = `${spec.name} (${spec.family.replace('_', ' ')}) — ${spec.summary}\nFormula: ${spec.formula}`;
    try {
      await navigator.clipboard.writeText(text);
      onNotice?.(`Copied ${spec.name} summary`, 'success');
    } catch {
      onNotice?.('Clipboard unavailable', 'danger');
    }
  };

  return (
    <div className="mlc-atlas">
      <header className="mlc-topbar">
        <div className="mlc-brand-zone">
          {onToggleMenu && (
            <button type="button" className="mlc-menu-btn" aria-label="Open ML Studio menu" onClick={onToggleMenu}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          )}
          <div className="mlc-brand-copy">
            <strong>ExNihilo ML Class</strong>
            <span>Atlas Editorial Lab</span>
          </div>
        </div>

        <div className="mlc-breadcrumb">
          <button
            type="button"
            className="mlc-bc-btn"
            onClick={() => {
              setPlaying(false);
              setDocsOpen(false);
              setSelectedId(null);
            }}
          >
            Classroom
          </button>
          {selectedId ? (
            <>
              <span className="mlc-bc-sep">/</span>
              <span className="mlc-bc-muted">{familyTitle.replace(/^\d+\.\s*/, '')}</span>
              <span className="mlc-bc-sep">/</span>
              <strong>{docsOpen ? `${spec.name} · Docs` : spec.name}</strong>
              <span className={`mlc-live-pill ${tierDotClass}`}>
                <i /> {docsOpen ? 'Documentation' : 'Live Inference'}
              </span>
            </>
          ) : (
            <>
              <span className="mlc-bc-sep">/</span>
              <strong>{docsOpen ? 'Documentation' : 'All 6 Families'}</strong>
              <span className="mlc-live-pill d-exact">
                <i /> {ALL_ML_CLASS_ALGOS.length} algorithms
              </span>
            </>
          )}
        </div>

        <div className="mlc-topbar-right">
          {selectedId && <span className="mlc-bc-mono">{shortChip}</span>}
          <button
            type="button"
            className={`mlc-docs-btn ${docsOpen ? 'is-on' : ''}`}
            data-testid="mlc-docs-btn"
            onClick={() => {
              if (!selectedId) setSelectedId('reg_simple_linear');
              setDocsOpen((v) => !v);
            }}
            title={selectedId ? `Open student documentation for ${spec.name}` : 'Open ML Class documentation'}
          >
            <DocsInfoIcon size={17} />
            <span>Docs</span>
          </button>
          {selectedId && <button type="button" className="mlc-ghost-btn" onClick={handleShare}>Share</button>}
        </div>
      </header>

      {!selectedId && !docsOpen ? (
        <MlClassTreeHome doneIds={doneIds} onSelectAlgo={(id, openDocs) => selectAlgo(id, Boolean(openDocs))} />
      ) : docsOpen ? (
        <MlClassDocsView
          spec={spec}
          steps={steps}
          onSelectAlgo={selectAlgo}
          onBackToLab={() => setDocsOpen(false)}
          onNotice={onNotice}
        />
      ) : (
        <div className="mlc-body">
          {/* LEFT: Quiet 6-Family Algorithm Tree */}
          <aside className="mlc-tree">
            <input
              type="text"
              className="mlc-search"
              placeholder="Search..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search algorithms"
            />
            <div className="mlc-tree-scroll">
              {filteredTree.map((fam) => {
                const isOpen = q.length > 0 || expanded.has(fam.id);
                const count = fam.categories.reduce((s, c) => s + c.algos.length, 0);
                return (
                  <div key={fam.id} className="mlc-fam">
                    <button
                      type="button"
                      className="mlc-fam-btn"
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(fam.id)) next.delete(fam.id);
                          else next.add(fam.id);
                          return next;
                        })
                      }
                    >
                      <span>{fam.title} {fam.id !== 'supervised' && <em>({count})</em>}</span>
                      <span className="mlc-caret">{isOpen ? '⌄' : '›'}</span>
                    </button>
                    {isOpen && fam.categories.map((cat) => (
                      <div key={cat.name} className="mlc-cat">
                        <div className="mlc-cat-lbl">{cat.name}</div>
                        {cat.algos.map((a) => {
                          const active = a.id === selectedId;
                          const dotCls = a.tier === 'Exact TS' ? 'd-exact' : a.tier === 'Edu Core' ? 'd-edu' : 'd-micro';
                          return (
                            <button
                              key={a.id}
                              type="button"
                              className={`mlc-algo-item ${active ? 'is-active' : ''}`}
                              onClick={() => selectAlgo(a.id)}
                            >
                              <span className="mlc-algo-label">
                                {doneIds.has(a.id) ? '✓ ' : ''}{a.name}
                              </span>
                              {active && (
                                <span className={`mlc-active-tag ${dotCls}`}>
                                  <i /> {a.tier === 'Exact TS' ? 'Exact' : a.tier === 'Edu Core' ? 'Edu' : 'Micro'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* CENTER: Strict 28px Rail — Header → Flex Plot → Docked Transport → Code Strip */}
          <main className="mlc-center">
            <div className="mlc-hero-head">
              <div>
                <h1>{spec.name}</h1>
                <p>{spec.summary}</p>
              </div>
              <button
                type="button"
                className={`mlc-studied-btn ${doneIds.has(spec.id) ? 'is-done' : ''}`}
                onClick={() => toggleDone(spec.id)}
                title="Track progress locally"
              >
                {doneIds.has(spec.id) ? '✓ Studied' : `${doneIds.size}/${ALL_ML_CLASS_ALGOS.length} studied`}
              </button>
            </div>

            {hasCustomLab ? (
              <div className="mlc-plot-stage mlc-custom-lab-stage">
                {RL_SNAKE_IDS.has(spec.id) && (
                  <RlSnakeArena algoId={spec.id} algoName={spec.name} params={params} onMetricsChange={setLiveLabMetrics} />
                )}
                {RL_MCTS_IDS.has(spec.id) && (
                  <MctsTicTacToeLab algoId={spec.id} onMetricsChange={setLiveLabMetrics} />
                )}
                {RL_PPO_IDS.has(spec.id) && (
                  <PpoBalancerLab algoId={spec.id} params={params} onMetricsChange={setLiveLabMetrics} />
                )}
                {spec.id === 'dl_mlp' && (
                  <MlpPlayground maxEpochs={maxIters} onMetricsChange={setLiveLabMetrics} />
                )}
                {DL_CNN_IDS.has(spec.id) && (
                  <CnnDrawLab algoId={spec.id} onMetricsChange={setLiveLabMetrics} />
                )}
                {DL_SEQ_IDS.has(spec.id) && (
                  <SeqGateLab algoId={spec.id} onMetricsChange={setLiveLabMetrics} />
                )}
                {DL_ATTN_IDS.has(spec.id) && (
                  <AttentionLab algoId={spec.id} onMetricsChange={setLiveLabMetrics} />
                )}
                {DL_GEN_IDS.has(spec.id) && (
                  <GenerativeLab algoId={spec.id} maxSteps={maxIters} onMetricsChange={setLiveLabMetrics} />
                )}
                {DL_GRAPH_IDS.has(spec.id) && (
                  <GraphMessageLab algoId={spec.id} onMetricsChange={setLiveLabMetrics} />
                )}
                {NB_TEXT_IDS.has(spec.id) && (
                  <NaiveBayesTextLab algoId={spec.id} alpha={params.alpha} onMetricsChange={setLiveLabMetrics} />
                )}
                {DBSCAN_IDS.has(spec.id) && (
                  <DbscanCursorLab params={params} onMetricsChange={setLiveLabMetrics} />
                )}
                {BASKET_IDS.has(spec.id) && (
                  <MarketBasketLab onMetricsChange={setLiveLabMetrics} />
                )}
              </div>
            ) : (
              <>
                <div className="mlc-plot-stage">
                  <div className="mlc-plot-bar">
                    <div className="mlc-plot-bar-l">
                      <span className="mlc-section-lbl">Interactive Plot</span>
                      {interactiveMode === 'point' && <span className="mlc-chip-quiet">Click to add point</span>}
                    </div>
                    <div className="mlc-plot-legend">
                      {legendItems.map((it) => (
                        <span key={it.label} className="mlc-leg-item">
                          <i className={`is-${it.kind}`} style={{ background: it.color }} />
                          {it.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <MlClassCanvas
                    snapshot={curSnap}
                    interactiveMode={interactiveMode}
                    nextPointLabel={nextLabel}
                    onAddPoint={(x, y, label) => {
                      setCustomPoints((prev) => [...prev, { x, y, label }]);
                      setStepIdx((s) => Math.max(0, Math.min(s, steps.length - 1)));
                    }}
                    onToggleGridCell={(idx) =>
                      setGridCells((prev) => prev.map((v, i) => (i === idx ? (v > 0.5 ? 0 : 1) : v)))
                    }
                  />
                </div>

                {/* Flush Docked Transport Bar (ZERO floating gap, clean segmented speed pills!) */}
                <div className="mlc-dock">
                  <div className="mlc-dock-group">
                    <button type="button" className="mlc-t-btn" onClick={() => { setPlaying(false); setStepIdx(0); }}>↺ Reset</button>
                    <span className="mlc-dock-sep" />
                    <button type="button" className="mlc-t-btn" onClick={() => { setPlaying(false); setStepIdx((s) => Math.max(0, s - 1)); }} aria-label="Previous step">◀</button>
                    <button
                      type="button"
                      className="mlc-t-btn is-play"
                      onClick={() => {
                        if (!playing && safeIdx >= steps.length - 1) setStepIdx(0);
                        setPlaying((p) => !p);
                      }}
                    >
                      {playing ? '⏸ Pause' : '▶ Play'}
                    </button>
                    <button type="button" className="mlc-t-btn" onClick={() => { setPlaying(false); setStepIdx((s) => Math.min(steps.length - 1, s + 1)); }} aria-label="Next step">Step ▶</button>
                  </div>

                  <div className="mlc-dock-scrub">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, steps.length - 1)}
                      value={safeIdx}
                      style={{ '--range-pct': `${steps.length > 1 ? (safeIdx / (steps.length - 1)) * 100 : 100}%` } as React.CSSProperties}
                      onChange={(e) => { setPlaying(false); setStepIdx(Number(e.target.value)); }}
                      aria-label="Step scrubber"
                    />
                    <span>{safeIdx + 1}/{steps.length}</span>
                  </div>

                  <div className="mlc-dock-right">
                    <label className="mlc-iter-ctl" title="Set max epochs / iterations (5–500)">
                      <span>Iters</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        value={itersDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (!/^\d*$/.test(raw)) return;
                          setItersDraft(raw);
                          if (raw !== '') {
                            const n = parseInt(raw, 10);
                            if (n >= 5 && n <= 500) {
                              setMaxIters(n);
                              setStepIdx((s) => Math.min(s, Math.max(0, n - 1)));
                            }
                          }
                        }}
                        onBlur={() => commitIters(itersDraft)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitIters(itersDraft);
                            e.currentTarget.blur();
                          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                            e.preventDefault();
                            const delta = e.key === 'ArrowUp' ? 5 : -5;
                            const base = parseInt(itersDraft, 10);
                            const next = Math.max(5, Math.min(500, (Number.isFinite(base) ? base : maxIters) + delta));
                            setMaxIters(next);
                            setItersDraft(String(next));
                            setStepIdx((s) => Math.min(s, Math.max(0, next - 1)));
                          }
                        }}
                        aria-label="Max iterations or epochs"
                      />
                    </label>
                    <div className="mlc-dock-speeds">
                      {[
                        { ms: 1000, lbl: '0.5×' },
                        { ms: 650, lbl: '1×' },
                        { ms: 320, lbl: '2×' },
                      ].map((opt) => (
                        <button
                          key={opt.ms}
                          type="button"
                          className={speedMs === opt.ms ? 'is-on' : ''}
                          onClick={() => setSpeedMs(opt.ms)}
                        >
                          {opt.lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            <MlClassCodePane
              spec={spec}
              activePyLine={curSnap.activePyLine}
              activeTsLine={curSnap.activeTsLine}
              stepNote={curSnap.note}
              stepIndex={safeIdx}
              totalSteps={steps.length}
              metrics={hasCustomLab && liveLabMetrics ? liveLabMetrics : curSnap.metrics}
              onNotice={onNotice}
            />
          </main>

          {/* RIGHT: Clean Hairline Inspector */}
          <aside className="mlc-inspector">
            <section className="mlc-insp-sec">
              <div className="mlc-metric-head-row">
                <div className="mlc-section-lbl">Live Metrics</div>
                <span className="mlc-metric-count">{topMetrics.length} metrics</span>
              </div>
              <div className="mlc-metric-grid">
                {topMetrics.map(([k, v]) => (
                  <div key={k} className="mlc-metric-stat">
                    <span>{k}</span>
                    <b>{String(v)}</b>
                  </div>
                ))}
              </div>
              <CleanSparkline values={lossSeriesA} />
            </section>

            {hasCustomLab && (spec.id === 'dl_mlp' || spec.id === 'dl_gan') && (
              <section className="mlc-insp-sec">
                <div className="mlc-section-lbl">Training Budget</div>
                <label className="mlc-param">
                  <div className="mlc-param-top">
                    <span>Target Epochs / Steps</span>
                    <b>{maxIters}</b>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={600}
                    step={20}
                    value={maxIters}
                    style={{ '--range-pct': `${((maxIters - 20) / (600 - 20)) * 100}%` } as React.CSSProperties}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setMaxIters(next);
                      setItersDraft(String(next));
                    }}
                  />
                  <small>Controls how many epochs/steps the live loop runs before pausing cleanly.</small>
                </label>
              </section>
            )}

            {!hasCustomLab && (spec.params.length > 0 || presetOptions.length > 0) && (
              <section className="mlc-insp-sec">
                <div className="mlc-section-lbl">Parameters</div>
                {spec.params.map((pm) => (
                  <label key={pm.key} className="mlc-param">
                    <div className="mlc-param-top">
                      <span>{pm.label}</span>
                      <b>
                        {pm.options
                          ? pm.options.find((o) => o.value === Math.round(params[pm.key] ?? pm.defaultVal))?.label ?? params[pm.key]
                          : params[pm.key] ?? pm.defaultVal}
                      </b>
                    </div>
                    {pm.options ? (
                      <select
                        value={Math.round(params[pm.key] ?? pm.defaultVal)}
                        onChange={(e) => {
                          setParams((prev) => ({ ...prev, [pm.key]: Number(e.target.value) }));
                          setStepIdx(0);
                        }}
                      >
                        {pm.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    ) : (
                      <input
                        type="range"
                        min={pm.min}
                        max={pm.max}
                        step={pm.step}
                        value={params[pm.key] ?? pm.defaultVal}
                        style={{
                          '--range-pct': `${pm.max > pm.min ? (((params[pm.key] ?? pm.defaultVal) - pm.min) / (pm.max - pm.min)) * 100 : 0}%`,
                        } as React.CSSProperties}
                        onChange={(e) => setParams((prev) => ({ ...prev, [pm.key]: Number(e.target.value) }))}
                      />
                    )}
                    <small>{pm.tip}</small>
                  </label>
                ))}

                {presetOptions.length > 0 && (
                  <div className="mlc-dataset-wrap">
                    <span className="mlc-ds-lbl">Dataset</span>
                    <div className="mlc-ds-seg">
                      {presetOptions.map((pr) => (
                        <button
                          key={pr}
                          type="button"
                          className={presetTag === pr ? 'is-on' : ''}
                          onClick={() => applyPreset(pr)}
                        >
                          {pr}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {interactiveMode === 'point' && spec.presetKind === 'cls' && (
                  <button type="button" className="mlc-ghost-btn is-full" onClick={() => setNextLabel((l) => (l === 0 ? 1 : 0))}>
                    Click adds: {nextLabel === 0 ? '● Class 0 (Blue)' : '● Class 1 (Champagne)'}
                  </button>
                )}
                {interactiveMode === 'grid' && (
                  <button type="button" className="mlc-ghost-btn is-full" onClick={() => setGridCells([...DEFAULT_12X12_DIGIT])}>
                    Reset 12×12 digit
                  </button>
                )}
              </section>
            )}

            <section className="mlc-insp-sec">
              <div className="mlc-section-lbl">When to Use / Avoid</div>
              <ul className="mlc-guide-list">
                {spec.whenToUse.map((s, i) => (
                  <li key={`u-${i}`} className="is-use">
                    <span className="mlc-gi">✓</span>
                    <span>{s}</span>
                  </li>
                ))}
                {spec.avoidWhen.map((s, i) => (
                  <li key={`a-${i}`} className="is-avoid">
                    <span className="mlc-gi">⚠</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>

              {spec.realWorld && spec.realWorld.length > 0 && (
                <div className="mlc-rw-block">
                  <div className="mlc-rw-lbl">Real-World Scenarios</div>
                  <ul className="mlc-rw-list">
                    {spec.realWorld.map((rw, i) => (
                      <li key={i}>{rw}</li>
                    ))}
                  </ul>
                </div>
              )}

              {spec.compareWith.length > 0 && (
                <div className="mlc-compare-wrap">
                  <span>Compare:</span>
                  {spec.compareWith.map((cid) => {
                    const target = ALL_ML_CLASS_ALGOS.find((a) => a.id === cid);
                    if (!target) return null;
                    return (
                      <button key={cid} type="button" className="mlc-cmp-pill" onClick={() => selectAlgo(cid)}>
                        {target.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
};
