/**
 * NlpStudioView.tsx — Phase 3 NLP Studio (Sentiment · Intent · Spam · Language · Blank Custom)
 *
 * Strictly reuses existing Teachable Machine classes/tokens from ml-studio.css:
 *  - Identical 3-column connected canvas with live SVG Bezier wires
 *  - Full class CRUD (inline rename, pencil, ⋮ menu: Disable, Bulk Paste, Clear, Delete)
 *  - Real 6-way algorithm race + Loss per epoch + Clickable Confusion Matrix + Unseen Vocab guard
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  exportNlpPythonScript,
  getNlpPresetClasses,
  groupTextDuplicates,
  NLP_ALGO_LABELS,
  predictAndExplainText,
  recommendNlpAlgo,
  trainNlpClassifier,
  type NlpAlgoId,
  type NlpClassBucket,
  type NlpTaskPresetId,
  type TrainedNlpBundle,
} from '../../../engine/ml/nlp/textClassifierEngine';
import { makeMlId } from '../../../utils/mlStorage';
import { useCanvasDragPan } from '../../../hooks/useCanvasDragPan';
import type { TableEntryDTO } from '../../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../../engine/worker/SQLWorkerClient';
import { DonutGauge, SegmentedBar, SmoothAreaChart } from './HoodCharts';
import { emitCdoEvent } from '../../../engine/cdo/cdoBus';

const CLASS_COLORS = ['#E67701', '#1967D2', '#0D9488', '#D97706', '#7C3AED', '#DC2626'];

const DEFAULT_PREVIEW: Record<NlpTaskPresetId, string> = {
  sentiment: 'Fast local SQL studio, effortless workflow — zero lag!',
  intent: 'My monthly invoice charged twice, please refund!',
  spam: 'URGENT!! Claim FREE $500 bonus NOW at https://win.example',
  language: 'Bonjour mon ami, merci beaucoup pour votre aide!',
  custom: '',
};

function makeCubic(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mid.toFixed(1)} ${y1.toFixed(1)}, ${mid.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function downloadFile(name: string, content: string, mime = 'text/x-python') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const NlpClassCard: React.FC<{
  bucket: NlpClassBucket;
  canDelete: boolean;
  cardRef?: (el: HTMLElement | null) => void;
  onRename: (id: string, name: string) => void;
  onToggleEnabled: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: (id: string) => void;
  onAddTexts: (id: string, items: string[]) => void;
  onRemoveText: (id: string, idx: number) => void;
}> = ({ bucket, canDelete, cardRef, onRename, onToggleEnabled, onDelete, onClear, onAddTexts, onRemoveText }) => {
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [draft, setDraft] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  const dupInfo = useMemo(() => groupTextDuplicates(bucket.texts, 0.9), [bucket.texts]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [menuOpen]);

  return (
    <article
      ref={cardRef}
      data-testid={`nlp-class-card-${bucket.id}`}
      className={`tm-card tm-class-card ${!bucket.enabled ? 'is-disabled' : ''}`}
    >
      <div className="tm-class-head">
        <div className="tm-class-title">
          {editing ? (
            <input
              autoFocus
              value={bucket.name}
              aria-label="Class name"
              onChange={(e) => onRename(bucket.id, e.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditing(false);
              }}
            />
          ) : (
            <>
              <h3 onClick={() => setEditing(true)}>{bucket.name}</h3>
              <button type="button" className="tm-icon-btn" title="Rename class" aria-label="Rename class" onClick={() => setEditing(true)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            </>
          )}
          <span className="tm-pill-muted">{bucket.texts.length} · {dupInfo.uniqueCount} unique</span>
        </div>

        <div className="tm-menu-wrap" ref={menuRef}>
          <button type="button" className="tm-icon-btn" data-testid={`nlp-menu-${bucket.id}`} aria-label={`Options for ${bucket.name}`} onClick={() => setMenuOpen((v) => !v)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" />
            </svg>
          </button>
          {menuOpen && (
            <div className="tm-popover">
              <button type="button" onClick={() => { setMenuOpen(false); setBulkOpen((v) => !v); }}>
                {bulkOpen ? 'Hide Bulk Paste' : 'Bulk Paste Lines'}
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); onToggleEnabled(bucket.id); }}>
                {bucket.enabled ? 'Disable Class' : 'Enable Class'}
              </button>
              <button type="button" disabled={bucket.texts.length === 0} onClick={() => { setMenuOpen(false); onClear(bucket.id); }}>
                Remove All Texts
              </button>
              <button type="button" disabled={!canDelete} data-testid={`nlp-del-${bucket.id}`} onClick={() => { setMenuOpen(false); onDelete(bucket.id); }}>
                Delete Class
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="tm-class-body">
        {bucket.texts.length >= 4 && dupInfo.duplicateRatio >= 0.3 && (
          <p className="tm-burst-warn" data-testid={`nlp-dup-warn-${bucket.id}`}>
            {dupInfo.duplicateCount} near-duplicate text{dupInfo.duplicateCount === 1 ? '' : 's'} detected — grouped before splitting to prevent leakage.
          </p>
        )}

        {bulkOpen && (
          <div className="tm-inline-pane">
            <textarea
              className="tm-nlp-textarea"
              rows={3}
              placeholder="Paste one example per line…"
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <button type="button" className="tm-mini-link" onClick={() => setBulkOpen(false)}>Cancel</button>
              <button
                type="button"
                className="tm-btn-soft"
                onClick={() => {
                  const lines = bulkText.split('\n').map((l) => l.trim()).filter(Boolean);
                  if (lines.length) onAddTexts(bucket.id, lines);
                  setBulkText('');
                  setBulkOpen(false);
                }}
              >
                Add Lines
              </button>
            </div>
          </div>
        )}

        <div className="tm-nlp-list">
          {bucket.texts.length === 0 ? (
            <span className="tm-muted-sm">No samples yet — type below and press Enter.</span>
          ) : (
            bucket.texts.map((txt, idx) => (
              <div key={`${idx}-${txt.slice(0, 12)}`} className="tm-nlp-item">
                <span>{txt}</span>
                <button type="button" aria-label="Remove text" onClick={() => onRemoveText(bucket.id, idx)}>×</button>
              </div>
            ))
          )}
        </div>

        <div className="tm-nlp-add-row">
          <input
            placeholder={`Add ${bucket.name} example & press Enter…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.trim()) {
                onAddTexts(bucket.id, [draft.trim()]);
                setDraft('');
              }
            }}
          />
          <button
            type="button"
            className="tm-btn-soft"
            onClick={() => {
              if (!draft.trim()) return;
              onAddTexts(bucket.id, [draft.trim()]);
              setDraft('');
            }}
          >
            +
          </button>
        </div>
      </div>
    </article>
  );
};

export const NlpStudioView: React.FC<{
  tables?: TableEntryDTO[];
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}> = ({ tables = [], onNotice }) => {
  const [preset, setPreset] = useState<NlpTaskPresetId>('sentiment');
  const [classes, setClasses] = useState<NlpClassBucket[]>(() => getNlpPresetClasses('sentiment'));
  const [sqlOpen, setSqlOpen] = useState(false);
  const [sqlTable, setSqlTable] = useState<string>(tables[0]?.tableName ?? '');
  const [sqlTextCol, setSqlTextCol] = useState<string>('');
  const [sqlLabelCol, setSqlLabelCol] = useState<string>('');
  const [sqlLoading, setSqlLoading] = useState(false);
  const [algoChoice, setAlgoChoice] = useState<'auto' | NlpAlgoId>('auto');
  const [ngrams, setNgrams] = useState<1 | 2>(2);
  const [stemming, setStemming] = useState(true);
  const [removeStopwords, setRemoveStopwords] = useState(true);
  const [spamSignals, setSpamSignals] = useState(false);
  const [epochs, setEpochs] = useState(75);
  const [lr, setLr] = useState(0.6);
  const [l2, setL2] = useState(0.004);
  const [abstentionThr, setAbstentionThr] = useState(0.6);

  const [bundle, setBundle] = useState<TrainedNlpBundle | null>(null);
  const [previewText, setPreviewText] = useState(DEFAULT_PREVIEW.sentiment);
  const [advOpen, setAdvOpen] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [selCell, setSelCell] = useState<{ actual: number; pred: number } | null>(null);

  // Connector geometry refs
  const { scrollRef: panStageRef, panning: stagePanning, panHandlers: stagePanHandlers } = useCanvasDragPan<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement>(null);
  const leftRefs = useRef<Record<string, HTMLElement | null>>({});
  const midRef = useRef<HTMLElement>(null);
  const rightRef = useRef<HTMLElement>(null);
  const [wires, setWires] = useState<Array<{ id: string; d: string }>>([]);
  const [stageSize, setStageSize] = useState({ w: 1200, h: 720 });

  const switchPreset = (next: NlpTaskPresetId) => {
    setPreset(next);
    setClasses(getNlpPresetClasses(next));
    setPreviewText(DEFAULT_PREVIEW[next]);
    setBundle(null);
    setSelCell(null);
    setAlgoChoice('auto');
    setStemming(next !== 'language');
    setRemoveStopwords(next !== 'language');
    setSpamSignals(next === 'spam');
    leftRefs.current = {};
  };

  const recomputeWires = useCallback(() => {
    const stage = stageRef.current;
    const mid = midRef.current;
    const right = rightRef.current;
    if (!stage || !mid || !right) return;
    const sRect = stage.getBoundingClientRect();
    const rel = (r: DOMRect) => ({
      left: r.left - sRect.left + stage.scrollLeft,
      right: r.right - sRect.left + stage.scrollLeft,
      cy: r.top - sRect.top + stage.scrollTop + r.height / 2,
    });
    const mp = rel(mid.getBoundingClientRect());
    const rp = rel(right.getBoundingClientRect());
    const next: Array<{ id: string; d: string }> = [];
    for (const [id, el] of Object.entries(leftRefs.current)) {
      if (!el || !el.isConnected) continue;
      const lp = rel(el.getBoundingClientRect());
      next.push({ id: `l-${id}`, d: makeCubic(lp.right, lp.cy, mp.left, mp.cy) });
    }
    next.push({ id: 'm-r', d: makeCubic(mp.right, mp.cy, rp.left, rp.cy) });
    setStageSize({ w: Math.max(stage.scrollWidth, stage.clientWidth), h: Math.max(stage.scrollHeight, stage.clientHeight) });
    setWires(next);
  }, []);

  useLayoutEffect(() => {
    const raf = window.requestAnimationFrame(recomputeWires);
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return () => window.cancelAnimationFrame(raf);
    const ro = new ResizeObserver(() => window.requestAnimationFrame(recomputeWires));
    ro.observe(stage);
    window.addEventListener('resize', recomputeWires);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', recomputeWires);
    };
  }, [classes, advOpen, hoodOpen, bundle, recomputeWires]);

  const activeSqlTable = useMemo(
    () => tables.find((t) => t.tableName === sqlTable) ?? tables[0] ?? null,
    [tables, sqlTable]
  );

  useEffect(() => {
    if (!activeSqlTable) return;
    if (sqlTable !== activeSqlTable.tableName) setSqlTable(activeSqlTable.tableName);
    const cols = activeSqlTable.columns;
    if (cols.length === 0) return;
    const isTextish = (t: string) => /char|text|string|clob/i.test(t);
    if (!sqlTextCol || !cols.some((c) => c.name === sqlTextCol)) {
      const pick = cols.find((c) => isTextish(c.sqliteType) || isTextish(c.logicalType)) ?? cols[0];
      setSqlTextCol(pick.name);
    }
    if (!sqlLabelCol || !cols.some((c) => c.name === sqlLabelCol)) {
      const alt = cols.find((c) => c.name !== sqlTextCol && (isTextish(c.sqliteType) || /label|cat|class|sent|type|status/i.test(c.name)))
        ?? cols.find((c) => c.name !== sqlTextCol)
        ?? cols[0];
      setSqlLabelCol(alt.name);
    }
  }, [activeSqlTable, sqlTable, sqlTextCol, sqlLabelCol]);

  const handleLoadFromSql = async () => {
    if (!activeSqlTable || !sqlTextCol || !sqlLabelCol) {
      onNotice('Select a SQLite table, text column, and label column first.', 'neutral');
      return;
    }
    if (sqlTextCol === sqlLabelCol) {
      onNotice('Choose two different columns for Text and Label.', 'neutral');
      return;
    }
    setSqlLoading(true);
    try {
      const q = (id: string) => `"${id.replace(/"/g, '""')}"`;
      const sql = `SELECT ${q(sqlTextCol)}, ${q(sqlLabelCol)} FROM ${q(activeSqlTable.tableName)} LIMIT 1000;`;
      const res = await sqlWorkerClient.execute(sql, 'SQLite');
      if (!res.ok) throw new Error(res.message);
      const rows = (res.rows ?? []) as unknown[][];
      const buckets = new Map<string, string[]>();
      for (const row of rows) {
        const txt = row[0] == null ? '' : String(row[0]).trim();
        const lbl = row[1] == null ? '' : String(row[1]).trim();
        if (!txt || !lbl) continue;
        const arr = buckets.get(lbl) ?? [];
        arr.push(txt);
        buckets.set(lbl, arr);
      }
      const sorted = Array.from(buckets.entries()).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
      if (sorted.length < 2) {
        onNotice(`Need at least 2 distinct non-empty labels in "${sqlLabelCol}" (found ${sorted.length}).`, 'neutral');
        return;
      }
      const nextClasses: NlpClassBucket[] = sorted.map(([name, texts]) => ({
        id: makeMlId('ncls'),
        name,
        enabled: true,
        texts,
      }));
      leftRefs.current = {};
      setClasses(nextClasses);
      setBundle(null);
      setSelCell(null);
      setPreviewText(sorted[0][1][0] ?? '');
      setSqlOpen(false);
      const total = sorted.reduce((s, [, arr]) => s + arr.length, 0);
      onNotice(`Imported ${total} rows across ${sorted.length} labels from "${activeSqlTable.tableName}".`, 'success');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'SQLite import failed.', 'danger');
    } finally {
      setSqlLoading(false);
    }
  };

  const activeCount = classes.filter((c) => c.enabled && c.texts.some((t) => t.trim())).length;
  const totalTexts = classes.filter((c) => c.enabled).reduce((s, c) => s + c.texts.length, 0);
  const canTrain = activeCount >= 2 && totalTexts >= 4;

  const handleAutoTune = () => {
    const minU = Math.min(...classes.filter((c) => c.enabled).map((c) => groupTextDuplicates(c.texts, 0.9).uniqueCount));
    const rec = recommendNlpAlgo(preset, minU);
    setAlgoChoice(rec);
    setNgrams(preset === 'language' ? 1 : 2);
    setStemming(preset !== 'language');
    setRemoveStopwords(preset !== 'language');
    setSpamSignals(preset === 'spam');
    setEpochs(rec === 'svm' ? 90 : 75);
    setLr(rec === 'svm' ? 0.35 : 0.6);
    onNotice(`Auto-Tuned: ${NLP_ALGO_LABELS[rec]}`, 'success');
  };

  const handleTrain = () => {
    if (!canTrain) return;
    try {
      const trained = trainNlpClassifier(classes, preset, {
        algo: algoChoice,
        ngrams,
        stemming,
        removeStopwords,
        spamSignals,
        epochs,
        lr,
        l2,
      });
      setBundle(trained);
      setSelCell(null);
      if (trained.warnings.length > 0) {
        emitCdoEvent({ surface: 'nlp', kind: 'nlp_issue', code: trained.warnings[0].code, title: 'NLP Reality Check', message: trained.warnings[0].message, severity: 'warn' });
      } else {
        emitCdoEvent({ surface: 'nlp', kind: 'status', code: 'clear_surface' });
      }
      const msg = trained.insufficientTestData
        ? `Too few unique texts for honest test % (${trained.uniqueTrainGroups}/${trained.uniqueValGroups}/${trained.uniqueTestGroups}). Model: ${NLP_ALGO_LABELS[trained.algo]}.`
        : `Held-out Test: ${(trained.testAcc * 100).toFixed(1)}% (F1 ${(trained.macroF1 * 100).toFixed(1)}%, Baseline ${(trained.baselineAcc * 100).toFixed(1)}%) · ${NLP_ALGO_LABELS[trained.algo]}.`;
      onNotice(msg, trained.insufficientTestData || trained.lowConfidenceTest ? 'neutral' : 'success');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Training failed.', 'danger');
    }
  };

  const livePred = useMemo(() => {
    if (!bundle || !previewText.trim()) return null;
    return predictAndExplainText(bundle, previewText, abstentionThr);
  }, [bundle, previewText, abstentionThr]);

  const noHonestTest = Boolean(bundle?.insufficientTestData);

  return (
    <div className={`tm-workspace ${hoodOpen ? 'is-hood-open' : ''}`} data-testid="nlp-studio-view">
      <div
        className="tm-stage"
        ref={(el) => {
          (stageRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          (panStageRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        }}
        style={{ cursor: stagePanning ? 'grabbing' : 'grab' }}
        {...stagePanHandlers}
      >
        <div className="tm-cvlab-tabs" role="tablist" aria-label="NLP tasks">
          {([
            ['sentiment', 'Sentiment'],
            ['intent', 'Intent'],
            ['spam', 'Spam'],
            ['language', 'Language'],
            ['custom', 'Blank Custom'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={preset === id}
              data-testid={`nlp-tab-${id}`}
              className={preset === id ? 'is-on' : ''}
              onClick={() => switchPreset(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <svg className="tm-svg-connectors" width={stageSize.w} height={stageSize.h} aria-hidden="true">
          {wires.map((w) => <path key={w.id} d={w.d} className="tm-wire-path" />)}
        </svg>

        <div className="tm-columns" style={{ marginTop: 48 }}>
          {/* ── COLUMN 1: DYNAMIC TEXT CLASS CARDS ─────────────────────── */}
          <div className="tm-col-left">
            <div className="tm-card tm-class-card" style={{ padding: '10px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-fg-2)' }}>SQL → NLP Bridge</span>
                <button
                  type="button"
                  className="tm-mini-link"
                  data-testid="nlp-sql-bridge-toggle"
                  onClick={() => setSqlOpen((v) => !v)}
                >
                  {sqlOpen ? 'Hide' : 'Import from SQLite'}
                </button>
              </div>
              {sqlOpen && (
                <div className="tm-stack" style={{ gap: 8, marginTop: 10 }} data-testid="nlp-sql-bridge-pane">
                  {tables.length === 0 ? (
                    <p className="tm-muted-sm">No SQLite tables loaded yet. Create or import a table in SQL Studio or OCR Extract first.</p>
                  ) : (
                    <>
                      <label className="tm-adv-row is-stacked">
                        <span>Table</span>
                        <select value={activeSqlTable?.tableName ?? ''} onChange={(e) => setSqlTable(e.target.value)}>
                          {tables.map((t) => (
                            <option key={t.tableName} value={t.tableName}>{t.tableName} ({t.rowCount})</option>
                          ))}
                        </select>
                      </label>
                      <label className="tm-adv-row is-stacked">
                        <span>Text Column</span>
                        <select value={sqlTextCol} onChange={(e) => setSqlTextCol(e.target.value)}>
                          {(activeSqlTable?.columns ?? []).map((c) => (
                            <option key={c.name} value={c.name}>{c.name} ({c.sqliteType})</option>
                          ))}
                        </select>
                      </label>
                      <label className="tm-adv-row is-stacked">
                        <span>Label Column</span>
                        <select value={sqlLabelCol} onChange={(e) => setSqlLabelCol(e.target.value)}>
                          {(activeSqlTable?.columns ?? []).map((c) => (
                            <option key={c.name} value={c.name}>{c.name} ({c.sqliteType})</option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="tm-btn-soft"
                        data-testid="nlp-sql-load-btn"
                        disabled={sqlLoading || !activeSqlTable}
                        onClick={() => void handleLoadFromSql()}
                      >
                        {sqlLoading ? 'Loading…' : 'Load Rows'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {classes.map((bucket) => (
              <NlpClassCard
                key={bucket.id}
                bucket={bucket}
                canDelete={classes.length > 2}
                cardRef={(el) => {
                  if (el) leftRefs.current[bucket.id] = el;
                  else delete leftRefs.current[bucket.id];
                }}
                onRename={(id, name) => setClasses((p) => p.map((c) => (c.id === id ? { ...c, name } : c)))}
                onToggleEnabled={(id) => setClasses((p) => p.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)))}
                onDelete={(id) => {
                  delete leftRefs.current[id];
                  setClasses((p) => p.filter((c) => c.id !== id));
                  setBundle(null);
                }}
                onClear={(id) => {
                  setClasses((p) => p.map((c) => (c.id === id ? { ...c, texts: [] } : c)));
                  setBundle(null);
                }}
                onAddTexts={(id, items) => {
                  setClasses((p) => p.map((c) => (c.id === id ? { ...c, texts: [...c.texts, ...items] } : c)));
                  setBundle(null);
                }}
                onRemoveText={(id, idx) => {
                  setClasses((p) => p.map((c) => (c.id === id ? { ...c, texts: c.texts.filter((_, i) => i !== idx) } : c)));
                  setBundle(null);
                }}
              />
            ))}

            <button
              type="button"
              className="tm-add-class"
              data-testid="nlp-add-class"
              onClick={() => setClasses((p) => [...p, { id: makeMlId('ncls'), name: `Class ${p.length + 1}`, enabled: true, texts: [] }])}
            >
              <span>+ Add a class</span>
            </button>
          </div>

          {/* ── COLUMN 2: TRAINING CARD ────────────────────────────────── */}
          <div className="tm-col-mid">
            <section className="tm-card tm-train-card" ref={midRef}>
              <div className="tm-train-top">
                <h3>Training</h3>
                <button type="button" className="tm-btn-train" data-testid="nlp-train-btn" disabled={!canTrain} onClick={handleTrain}>
                  Train Model
                </button>
                <button type="button" className="tm-btn-autotune" disabled={!canTrain} onClick={handleAutoTune}>
                  ✦ Auto-Tune Parameters
                </button>
                {bundle && bundle.warnings.length > 0 && (
                  <button type="button" className="tm-imbalance-note tm-warn-btn" onClick={() => setHoodOpen(true)}>
                    {bundle.warnings.length} reality check{bundle.warnings.length === 1 ? '' : 's'} — view Under the hood →
                  </button>
                )}
                {bundle && (
                  <p className={`tm-train-done ${bundle.lowConfidenceTest && !bundle.insufficientTestData ? 'is-warn' : ''}`} data-testid="nlp-train-summary">
                    {bundle.insufficientTestData
                      ? 'Too few unique texts for honest test %'
                      : bundle.lowConfidenceTest
                        ? `${(bundle.testAcc * 100).toFixed(0)}% (tiny test: ${bundle.uniqueTestGroups} unique)`
                        : `${(bundle.testAcc * 100).toFixed(1)}% accuracy`}
                  </p>
                )}
              </div>

              <div className="tm-adv-wrap">
                <button type="button" className={`tm-adv-toggle ${advOpen ? 'is-open' : ''}`} onClick={() => setAdvOpen((v) => !v)}>
                  <span>Advanced</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d={advOpen ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
                  </svg>
                </button>

                {advOpen && (
                  <div className="tm-adv-body">
                    <label className="tm-adv-row is-stacked">
                      <span>Algorithm (6-way race)</span>
                      <select data-testid="nlp-algo-select" value={algoChoice} onChange={(e) => setAlgoChoice(e.target.value as 'auto' | NlpAlgoId)}>
                        <option value="auto">Auto ★ (task-matched)</option>
                        <option value="logistic">Softmax Logistic (L2)</option>
                        <option value="cnb">Complement Naive Bayes</option>
                        <option value="mnb">Multinomial Naive Bayes</option>
                        <option value="svm">Linear SVM (Hinge)</option>
                        <option value="centroid">Nearest Centroid (Cosine)</option>
                        <option value="char_ngram">Char N-gram (2–4) Linear</option>
                      </select>
                    </label>
                    <label className="tm-adv-row is-stacked">
                      <span>Word N-grams</span>
                      <select value={ngrams} onChange={(e) => setNgrams(Number(e.target.value) as 1 | 2)}>
                        <option value={1}>Unigrams (1)</option>
                        <option value={2}>Unigrams + Bigrams (1–2)</option>
                      </select>
                    </label>
                    <label className="tm-switch"><input type="checkbox" checked={stemming} onChange={(e) => setStemming(e.target.checked)} /><span>Stemming</span></label>
                    <label className="tm-switch"><input type="checkbox" checked={removeStopwords} onChange={(e) => setRemoveStopwords(e.target.checked)} /><span>Remove stopwords</span></label>
                    <label className="tm-switch"><input type="checkbox" checked={spamSignals} onChange={(e) => setSpamSignals(e.target.checked)} /><span>Spam signals (URL/CAPS/!)</span></label>
                    <div className="tm-adv-row is-stacked">
                      <span>Abstention Threshold</span>
                      <input type="number" min={0.4} max={0.9} step={0.05} value={abstentionThr} onChange={(e) => setAbstentionThr(Math.max(0.4, Math.min(0.9, Number(e.target.value) || 0.6)))} />
                    </div>
                  </div>
                )}

                <button type="button" className="tm-hood-btn" data-testid="nlp-hood-btn" onClick={() => setHoodOpen((v) => !v)}>
                  <span>Under the hood</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5 20V10M12 20V4M19 20v-7" />
                  </svg>
                </button>
              </div>
            </section>
          </div>

          {/* ── COLUMN 3: LIVE PREVIEW & WORD ATTRIBUTIONS ─────────────── */}
          <div className="tm-col-right">
            <section className="tm-card tm-preview-card" ref={rightRef}>
              <div className="tm-preview-head">
                <h3>Preview</h3>
                <button
                  type="button"
                  className="tm-btn-export"
                  disabled={!bundle}
                  onClick={() => {
                    if (!bundle) return;
                    downloadFile(`nlp_${preset}_predict.py`, exportNlpPythonScript(bundle));
                    onNotice(`Downloaded nlp_${preset}_predict.py`, 'success');
                  }}
                >
                  predict.py
                </button>
              </div>
              <div className="tm-preview-body">
                <textarea
                  className="tm-nlp-textarea"
                  data-testid="nlp-preview-input"
                  rows={3}
                  placeholder="Type a sentence to test live…"
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                />
                {!bundle ? (
                  <p className="tm-muted-sm">Click <strong>Train Model</strong> to compute TF-IDF weights, 6-way model race, and word-level attributions.</p>
                ) : !livePred ? (
                  <p className="tm-muted-sm">Type text above for real-time prediction.</p>
                ) : (
                  <>
                    {(livePred.unseenVocab || livePred.isUncertain) && (
                      <div className="tm-guard-row" data-testid="nlp-guard-badges">
                        {livePred.unseenVocab && <span className="tm-guard-pill is-ood">Unseen Vocabulary</span>}
                        {livePred.isUncertain && !livePred.unseenVocab && (
                          <span className="tm-guard-pill">Uncertain (&lt; {Math.round(abstentionThr * 100)}%)</span>
                        )}
                      </div>
                    )}

                    <div className="tm-prob-list">
                      {bundle.classLabels.map((lbl, i) => {
                        const p = livePred.probs[i] ?? 0;
                        const isWin = !livePred.unseenVocab && i === livePred.topIdx;
                        return (
                          <div key={lbl} className={`tm-prob-row ${isWin ? 'is-win' : ''}`}>
                            <span>{lbl}</span>
                            <div className="tm-prob-track">
                              <i style={{ width: `${Math.round(p * 100)}%`, background: CLASS_COLORS[i % CLASS_COLORS.length] }} />
                            </div>
                            <b>{Math.round(p * 100)}%</b>
                          </div>
                        );
                      })}
                    </div>

                    {livePred.attributions.length > 0 && (
                      <div className="tm-hood-box" style={{ padding: 9 }}>
                        <div className="tm-hood-box-head"><strong>Word Attribution</strong><span>→ {livePred.label}</span></div>
                        <div className="tm-nlp-attr-wrap">
                          {livePred.attributions.map((a) => (
                            <span
                              key={a.token}
                              className={`tm-nlp-attr ${!a.known ? 'is-unk' : a.score >= 0 ? 'is-pos' : 'is-neg'}`}
                              title={a.known ? `weight × TF-IDF: ${a.score >= 0 ? '+' : ''}${a.score.toFixed(3)}` : 'Not in training vocabulary'}
                            >
                              {a.token}{a.known ? ` ${a.score >= 0 ? '+' : ''}${a.score.toFixed(2)}` : ' ?'}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* ── RICH UNDER THE HOOD DRAWER ───────────────────────────────── */}
      {hoodOpen && (
        <aside className="tm-hood" data-testid="nlp-hood" aria-label="NLP diagnostics">
          <div className="tm-hood-head">
            <h3>Under the hood</h3>
            <button type="button" className="tm-icon-btn" aria-label="Close Under the hood" onClick={() => setHoodOpen(false)}>×</button>
          </div>
          <div className="tm-hood-body">
            {!bundle ? (
              <p className="tm-empty-note">Train the model to inspect 6-way algorithm race, loss curve, confusion matrix, and top learned terms.</p>
            ) : (
              <div className="tm-stack">
                {bundle.warnings.length > 0 && (
                  <div className="tm-imbalance-note" data-testid="nlp-gen-warning">
                    <strong>Reality check:</strong>
                    <ul className="tm-warn-list">
                      {bundle.warnings.map((w, i) => <li key={i}>{w.message}</li>)}
                    </ul>
                  </div>
                )}

                <div className="tm-kpis is-6">
                  <div><small>{noHonestTest ? 'Test Acc' : 'Accuracy'}</small><b>{noHonestTest ? 'N/A' : `${(bundle.testAcc * 100).toFixed(1)}%`}</b></div>
                  <div><small>Macro F1</small><b>{noHonestTest ? 'N/A' : `${(bundle.macroF1 * 100).toFixed(1)}%`}</b></div>
                  <div><small>Precision</small><b>{noHonestTest ? 'N/A' : `${(bundle.precision * 100).toFixed(1)}%`}</b></div>
                  <div><small>Recall</small><b>{noHonestTest ? 'N/A' : `${(bundle.recall * 100).toFixed(1)}%`}</b></div>
                  <div><small>Vocab</small><b>{bundle.vocab.length}</b></div>
                  <div><small>Baseline</small><b>{noHonestTest ? 'N/A' : `${(bundle.baselineAcc * 100).toFixed(1)}%`}</b></div>
                </div>

                {/* Generalization Overview Donut + Split Metadata */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head">
                    <strong>Run Overview &amp; Lift</strong>
                    {!noHonestTest && bundle.testAcc >= bundle.baselineAcc && (
                      <span className="tm-hood-pill-ok">+{((bundle.testAcc - bundle.baselineAcc) * 100).toFixed(1)}% vs base</span>
                    )}
                  </div>
                  <DonutGauge
                    centerValue={noHonestTest ? 'N/A' : `${(bundle.testAcc * 100).toFixed(0)}%`}
                    centerLabel={noHonestTest ? 'tiny split' : 'test acc'}
                    segments={
                      noHonestTest
                        ? [
                            { label: 'Train groups', value: bundle.uniqueTrainGroups, color: 'var(--tm-accent)' },
                            { label: 'Val groups', value: bundle.uniqueValGroups, color: '#f59e0b' },
                            { label: 'Test groups', value: bundle.uniqueTestGroups, color: 'var(--tm-ok)' },
                          ]
                        : [
                            { label: 'Correct', value: Math.max(0, bundle.testAcc), color: 'var(--tm-ok)' },
                            { label: 'Errors', value: Math.max(0, 1 - bundle.testAcc), color: 'var(--tm-err)' },
                          ]
                    }
                  />
                  <div className="tm-meta-grid">
                    <div><small>Algorithm</small><b>{NLP_ALGO_LABELS[bundle.algo]}</b></div>
                    <div><small>Calibration</small><b>T = {bundle.temperature.toFixed(2)} · {bundle.trainMs} ms</b></div>
                    <div><small>Train / Val</small><b>{(bundle.trainAcc * 100).toFixed(0)}% / {(bundle.valAcc * 100).toFixed(0)}%</b></div>
                    <div><small>Unique Split</small><b>{bundle.uniqueTrainGroups} / {bundle.uniqueValGroups} / {bundle.uniqueTestGroups}</b></div>
                  </div>
                </div>

                {/* Smooth Loss Curve (Monotone Cubic Spline) */}
                <div className="tm-hood-box" data-testid="nlp-loss-box">
                  <div className="tm-hood-box-head">
                    <strong>Loss per epoch</strong>
                    <span>{bundle.history.length > 0 ? `${bundle.history[bundle.history.length - 1].totalEpochs} epochs` : 'Closed-form'}</span>
                  </div>
                  {bundle.history.length > 0 ? (() => {
                    const h = bundle.history;
                    const lastEp = h[h.length - 1].totalEpochs;
                    return (
                      <>
                        <SmoothAreaChart
                          height={128}
                          yTickFmt={(v) => v.toFixed(2)}
                          xLabels={['ep 1', `ep ${Math.round(lastEp / 2)}`, `ep ${lastEp}`]}
                          series={[
                            { label: 'Train', color: 'var(--tm-accent)', values: h.map((p) => p.trainLoss), fillOpacity: 0.22 },
                            { label: 'Val', color: 'var(--tm-ok)', values: h.map((p) => p.valLoss), fillOpacity: 0.16 },
                          ]}
                        />
                        <div className="tm-loss-stats">
                          <span><i style={{ background: 'var(--tm-accent)' }} />Train {h[0].trainLoss.toFixed(2)} → <b>{h[h.length - 1].trainLoss.toFixed(2)}</b></span>
                          <span><i style={{ background: 'var(--tm-ok)' }} />Val {h[0].valLoss.toFixed(2)} → <b>{h[h.length - 1].valLoss.toFixed(2)}</b></span>
                        </div>
                      </>
                    );
                  })() : (
                    <p className="tm-muted-sm">Naive Bayes &amp; Nearest Centroid fit in 1 closed-form pass. Switch to Logistic, SVM, or Char N-gram for smooth epoch loss curves.</p>
                  )}
                </div>

                {/* 6-Way Model Race with Lift vs Baseline */}
                <div className="tm-hood-box" data-testid="nlp-race-box">
                  <div className="tm-hood-box-head"><strong>6-Way Model Race</strong><span>vs baseline</span></div>
                  <div className="tm-stack" style={{ gap: 7 }}>
                    {[...bundle.race].sort((a, b) => b.testAcc - a.testAcc).map((r) => {
                      const lift = (r.testAcc - bundle.baselineAcc) * 100;
                      return (
                        <div key={r.id} className={`tm-race-row ${r.winner ? 'is-win' : ''}`}>
                          <span className="tm-ellipsis" title={r.label}>{r.winner ? '★ ' : ''}{r.label}</span>
                          <div className="tm-bar-track">
                            <i style={{ width: `${Math.round(r.testAcc * 100)}%`, background: r.winner ? 'var(--tm-accent)' : r.id === 'baseline' ? 'var(--tm-fg-3)' : 'var(--tm-ok)' }} />
                          </div>
                          <span className="tm-mono">{noHonestTest ? '—' : `${(r.testAcc * 100).toFixed(0)}%`}</span>
                          <span className={`tm-race-lift ${!noHonestTest && lift > 0.1 ? 'is-pos' : ''}`}>
                            {noHonestTest || r.id === 'baseline' ? '' : `${lift >= 0 ? '+' : ''}${lift.toFixed(0)}%`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Per-Class Precision / Recall / F1 Breakdown + Mini Bars */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Per-Class Metrics</strong><span>{noHonestTest ? 'split preview' : 'precision / recall / F1'}</span></div>
                  <table className="tm-perclass-tbl">
                    <thead><tr><th>Class</th><th>Prec</th><th>Rec</th><th>F1</th><th>Sup</th></tr></thead>
                    <tbody>
                      {bundle.classLabels.map((lbl, c) => {
                        const tp = bundle.confusion[c]?.[c] ?? 0;
                        const rowSum = (bundle.confusion[c] ?? []).reduce((a, b) => a + b, 0);
                        const colSum = bundle.confusion.reduce((a, row) => a + (row[c] ?? 0), 0);
                        const prec = colSum > 0 ? tp / colSum : 0;
                        const rec = rowSum > 0 ? tp / rowSum : 0;
                        const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
                        return (
                          <tr key={lbl}>
                            <td>{lbl}</td>
                            <td>{(prec * 100).toFixed(0)}%</td>
                            <td>{(rec * 100).toFixed(0)}%</td>
                            <td>
                              <span className="tm-mini-f1">
                                <i><b style={{ width: `${Math.round(f1 * 100)}%` }} /></i>
                                {(f1 * 100).toFixed(0)}%
                              </span>
                            </td>
                            <td>{rowSum}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Class Balance & Unique vs Duplicate Hygiene */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Class Balance &amp; Hygiene</strong><span>deduplicated</span></div>
                  <SegmentedBar
                    segments={bundle.classStats.map((st, idx) => ({
                      label: st.name,
                      value: st.unique,
                      color: CLASS_COLORS[idx % CLASS_COLORS.length],
                    }))}
                  />
                  <div className="tm-meta-grid" style={{ marginTop: 2 }}>
                    {bundle.classStats.map((st) => {
                      const dups = Math.max(0, st.total - st.unique);
                      return (
                        <div key={st.name}>
                          <small>{st.name}</small>
                          <b>{st.unique} unique{dups > 0 ? ` (${dups} dup)` : ''}</b>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Labeled Clickable Confusion Matrix */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Confusion Matrix</strong><span>{noHonestTest ? 'train fallback' : 'actual → pred'}</span></div>
                  <div className="tm-cm-wrap">
                    <div style={{ display: 'grid', gridTemplateColumns: `62px repeat(${bundle.confusion.length}, 1fr)`, gap: 4 }}>
                      <div />
                      {bundle.classLabels.map((lbl) => (
                        <div key={`ch-${lbl}`} className="tm-cm-hdr" title={`Predicted ${lbl}`}>{lbl}</div>
                      ))}
                      {bundle.confusion.flatMap((row, r) => {
                        const rowMax = Math.max(1, ...row);
                        return [
                          <div key={`rh-${r}`} className="tm-cm-row-lbl" title={`Actual ${bundle.classLabels[r]}`}>{bundle.classLabels[r]}</div>,
                          ...row.map((val, c) => {
                            const alpha = Math.min(0.62, 0.1 + (val / rowMax) * 0.52);
                            const bg = r === c ? `rgba(16, 185, 129, ${alpha.toFixed(2)})` : val > 0 ? `rgba(239, 68, 68, ${alpha.toFixed(2)})` : 'var(--tm-surface)';
                            return (
                              <button
                                key={`${r}-${c}`}
                                type="button"
                                className={`tm-cm-cell ${selCell?.actual === r && selCell?.pred === c ? 'is-sel' : ''}`}
                                style={{ background: bg, padding: '10px 4px' }}
                                title={`Actual ${bundle.classLabels[r]} → Predicted ${bundle.classLabels[c]}: ${val}`}
                                onClick={() => setSelCell({ actual: r, pred: c })}
                              >
                                <b>{val}</b>
                              </button>
                            );
                          }),
                        ];
                      })}
                    </div>
                  </div>
                  {selCell && selCell.actual !== selCell.pred && (
                    <div className="tm-cm-samples">
                      {bundle.misclassified.filter((m) => m.actual === selCell.actual && m.pred === selCell.pred).slice(0, 4).map((m, i) => (
                        <div key={i} className="tm-cm-sample-line">&ldquo;{m.text}&rdquo; ({Math.round(m.confidence * 100)}%)</div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Top Learned Terms — Bipolar Horizontal Bars */}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Top Learned Terms</strong><span>{bundle.algo}</span></div>
                  <div className="tm-stack" style={{ gap: 10 }}>
                    {bundle.topTermsPerClass.map((t) => {
                      const combined = [
                        ...t.positive.slice(0, 3),
                        ...t.negative.slice(0, 2),
                      ];
                      const maxW = Math.max(0.01, ...combined.map((p) => Math.abs(p.w)));
                      return (
                        <div key={t.label}>
                          <small style={{ color: 'var(--tm-fg)', fontWeight: 600, fontSize: 11 }}>{t.label}</small>
                          <div className="tm-bipolar-grid">
                            {combined.map((p) => {
                              const pos = p.w >= 0;
                              const halfPct = Math.min(50, (Math.abs(p.w) / maxW) * 50);
                              return (
                                <div key={`${t.label}-${p.term}`} className="tm-bipolar-row">
                                  <span title={p.term}>{p.term}</span>
                                  <div className="tm-bipolar-track">
                                    <div className="tm-bipolar-zero" />
                                    <div
                                      className="tm-bipolar-fill"
                                      style={{
                                        left: pos ? '50%' : `${50 - halfPct}%`,
                                        width: `${halfPct}%`,
                                        background: pos ? 'var(--tm-ok)' : 'var(--tm-err)',
                                      }}
                                    />
                                  </div>
                                  <span className="tm-bipolar-val" style={{ color: pos ? 'var(--tm-ok)' : 'var(--tm-err)' }}>
                                    {pos ? '+' : ''}{p.w.toFixed(2)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
