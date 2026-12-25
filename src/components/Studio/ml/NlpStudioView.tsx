/**
 * src/components/Studio/ml/NlpStudioView.tsx — Native Teachable Machine NLP Studio
 *
 * Uses the exact default ExNihilo Teachable Machine (`tm-*`) cards, live DOM-measured
 * sweeping cubic Bézier connector wires, and genuinely live epoch-by-epoch animated
 * training (expanding Training card with real top-term weights & Stop Training mid-epoch).
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  autoTuneNlp,
  clusterTextsWithTrace,
  exportNlpNotebook,
  exportNlpPredictPy,
  extractKeywordsWithTrace,
  findDuplicatesWithMatrix,
  getNlpRecommendation,
  NLP_ALGOS,
  NLP_DEMO_BUCKETS,
  predictNlp,
  semanticSearch,
  tagNerTokens,
  trainAndRaceNlp,
  trainNlpClassifierAsync,
  type NlpAlgoId,
  type NlpClassBucket,
  type NlpLinearModel,
  type NlpLiveEpoch,
  type NlpRaceEntry,
  type NlpTaskId,
} from '../../../engine/ml/nlp/nlpEngine';
import { useCanvasDragPan } from '../../../hooks/useCanvasDragPan';
import { makeMlId } from '../../../utils/mlStorage';
import { NlpCvHoodDrawer, type HoodFeatureBar, type HoodKpi, type HoodRaceItem } from './NlpCvHoodDrawer';
import '../../../styles/nlp-cv-studio.css';

export interface NlpStudioViewProps {
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

type NlpViewTask = NlpTaskId | 'semantic';

interface WireGeom {
  id: string;
  d: string;
}

const TASKS: Array<{ id: NlpViewTask; label: string }> = [
  { id: 'sentiment', label: 'Sentiment' },
  { id: 'intent', label: 'Intent' },
  { id: 'spam', label: 'Spam' },
  { id: 'language', label: 'Language' },
  { id: 'ner', label: 'NER Tags' },
  { id: 'topics', label: 'Topics' },
  { id: 'duplicates', label: 'Duplicates' },
  { id: 'keywords', label: 'Keywords' },
  { id: 'semantic', label: 'Semantic' },
];

const DEFAULT_CORPUS = [
  'Slow query export on large flights table',
  'Double charge on my monthly billing invoice',
  'Add dark mode keyboard shortcut in editor',
  'Missing PDF receipt download for Q4 bill',
  'SQL query export freezes on huge CSV',
  'Please refund accidental Pro plan payment',
  'Would love ONNX model export feature',
  'CSV importer drops timestamp column format',
  'App crashed when exporting CSV',
  'App crashes when exporting CSV',
  'Need tax invoice PDF for finance team',
  'Add shortcut toggle for light theme UI',
];

const DEFAULT_KW =
  'Running the SQL notebook completely inside local WASM makes offline mode feel instant. Being able to query SQLite tables, render a crisp donut chart, and export CSV results without uploading data is huge for privacy. Local WASM and SQLite notebooks keep analytics fast and offline.';

const CLS_COLORS = ['#E67701', '#1967D2', '#0D9488', '#7C3AED', '#DC2626', '#CA8A04'];
const NER_COLORS: Record<string, string> = { PERSON: '#3b82f6', PRODUCT: '#10b981', DATE: '#f59e0b', AMOUNT: '#a855f7', ORG: '#ec4899' };

function downloadText(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Live bipartite graph drawing real top-6 learned TF-IDF words -> output classes during training! */
const LiveWordWeightGraph: React.FC<{ snap: NlpLiveEpoch }> = ({ snap }) => {
  const W = 408;
  const H = 196;
  const terms = snap.topTerms.length ? snap.topTerms : ['vocab…'];
  const classes = snap.classLabels.length ? snap.classLabels : ['Class 1', 'Class 2'];
  const inX = 96;
  const outX = 312;
  const maxAbs = Math.max(
    0.15,
    ...snap.termWeights.flatMap((row) => row.map((v) => Math.abs(v)))
  );

  const inPos = terms.map((_, i) => 28 + ((H - 52) / Math.max(1, terms.length - 1)) * i);
  const outPos = classes.map((_, i) =>
    classes.length === 1 ? H / 2 : 42 + ((H - 84) / (classes.length - 1)) * i
  );

  return (
    <div className="ex-ml-nn-stage is-training">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={188} aria-label="Live TF-IDF word-to-class weights">
        <text x={inX} y={13} textAnchor="middle" className="ex-ml-nn-lh">TOP TERMS</text>
        <text x={outX} y={13} textAnchor="middle" className="ex-ml-nn-lh">CLASSES</text>
        {classes.map((_, ci) =>
          terms.map((__, ti) => {
            const w = snap.termWeights[ci]?.[ti] ?? 0;
            const mag = Math.min(1, Math.abs(w) / maxAbs);
            const pos = w >= 0;
            return (
              <g key={`${ci}-${ti}`}>
                <line
                  x1={inX + 8}
                  y1={inPos[ti]}
                  x2={outX - 10}
                  y2={outPos[ci]}
                  stroke={pos ? '#10b981' : '#ef4444'}
                  strokeOpacity={0.14 + mag * 0.72}
                  strokeWidth={0.7 + mag * 2.2}
                />
                {mag > 0.45 && (
                  <circle r="2.3" fill={pos ? '#34d399' : '#f87171'}>
                    <animateMotion
                      dur={`${(0.95 + (ti % 3) * 0.22).toFixed(2)}s`}
                      repeatCount="indefinite"
                      path={`M ${inX + 8} ${inPos[ti]} L ${outX - 10} ${outPos[ci]}`}
                    />
                  </circle>
                )}
              </g>
            );
          })
        )}
        {terms.map((t, i) => (
          <g key={`t-${i}`}>
            <circle cx={inX} cy={inPos[i]} r={7} className="ex-ml-nn-in" />
            <text x={inX - 12} y={inPos[i] + 3.5} textAnchor="end" className="ex-ml-nn-lbl">{t.slice(0, 11)}</text>
          </g>
        ))}
        {classes.map((lbl, i) => (
          <g key={`c-${i}`}>
            <circle cx={outX} cy={outPos[i]} r={10} className="ex-ml-nn-out" fillOpacity={0.85} />
            <text x={outX + 15} y={outPos[i] + 3.5} textAnchor="start" className="ex-ml-nn-lbl is-out">{lbl.slice(0, 10)}</text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export const NlpStudioView: React.FC<NlpStudioViewProps> = ({ onNotice }) => {
  const { scrollRef, panning, panHandlers } = useCanvasDragPan<HTMLDivElement>();
  const [task, setTask] = useState<NlpViewTask>('sentiment');
  const [xrayOpen, setXrayOpen] = useState(false);

  const [buckets, setBuckets] = useState<NlpClassBucket[]>(() => NLP_DEMO_BUCKETS.sentiment);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [model, setModel] = useState<NlpLinearModel | null>(null);
  const [tuneNote, setTuneNote] = useState<string | null>(null);
  const [thresholdOverride, setThresholdOverride] = useState<number | null>(null);
  const [previewText, setPreviewText] = useState('Fast local SQL studio, effortless workflow — not slow!');

  // Genuine live epoch-by-epoch training state
  const [isTraining, setIsTraining] = useState(false);
  const [liveSnap, setLiveSnap] = useState<NlpLiveEpoch | null>(null);
  const [expandAnim, setExpandAnim] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const shrinkTimerRef = useRef<number | null>(null);
  const animTimerRef = useRef<number | null>(null);

  // Special task state + real animated inspection frames
  const [nerInput, setNerInput] = useState('Priya ordered Pro Plan for $249 on Dec 24 at Acme Labs.');
  const [nerGazetteer, setNerGazetteer] = useState<Record<string, 'PERSON' | 'PRODUCT' | 'DATE' | 'AMOUNT' | 'ORG'>>({});
  const [nerNewWord, setNerNewWord] = useState('');
  const [nerNewTag, setNerNewTag] = useState<'PERSON' | 'PRODUCT' | 'DATE' | 'AMOUNT' | 'ORG'>('PRODUCT');
  const [corpusText, setCorpusText] = useState(DEFAULT_CORPUS.join('\n'));
  const [clusterK, setClusterK] = useState<number | undefined>(undefined);
  const [topicFrameIdx, setTopicFrameIdx] = useState<number | null>(null);
  const [activeTopic, setActiveTopic] = useState<number | null>(null);
  const [hoveredDocIdx, setHoveredDocIdx] = useState<number | null>(null);

  const [dupThr, setDupThr] = useState(0.55);
  const [dupMethod, setDupMethod] = useState<'jaccard' | 'cosine'>('jaccard');
  const [dupTestText, setDupTestText] = useState('App crashed while exporting my CSV file');
  const [dupViewMode, setDupViewMode] = useState<'test' | 'matrix'>('test');
  const [selectedPair, setSelectedPair] = useState<{ i: number; j: number } | null>({ i: 8, j: 9 });
  const [scanCell, setScanCell] = useState<{ i: number; j: number } | null>(null);

  const [kwDoc, setKwDoc] = useState(DEFAULT_KW);
  const [kwMethod, setKwMethod] = useState<'tfidf' | 'textrank'>('textrank');
  const [kwIterIdx, setKwIterIdx] = useState<number | null>(null);
  const [activeKw, setActiveKw] = useState<string | null>(null);

  const [semQuery, setSemQuery] = useState('refund accidental billing payment');

  // Shared native Advanced accordion + Under the hood drawer + Algorithm selector
  const [advOpen, setAdvOpen] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [nlpAlgo, setNlpAlgo] = useState<NlpAlgoId>('logistic');
  const [nGrams, setNGrams] = useState<1 | 2>(1);
  const [l2Val, setL2Val] = useState(0.015);
  const [epochsVal, setEpochsVal] = useState(90);
  const [race, setRace] = useState<NlpRaceEntry[]>([]);
  const [kwTopN, setKwTopN] = useState(7);
  const [semMode, setSemMode] = useState<'hybrid' | 'exact'>('hybrid');

  // Exact DOM-measured cubic Bézier connector wires (same proven approach as StudioMLView!)
  const stageRef = useRef<HTMLDivElement>(null);
  const leftCardRefs = useRef<Record<string, HTMLElement | null>>({});
  const trainCardRef = useRef<HTMLElement>(null);
  const previewCardRef = useRef<HTMLElement>(null);
  const [wires, setWires] = useState<WireGeom[]>([]);
  const [stageSize, setStageSize] = useState({ w: 1200, h: 640 });

  const recomputeWires = useCallback(() => {
    const stage = stageRef.current;
    const train = trainCardRef.current;
    const preview = previewCardRef.current;
    if (!stage || !train || !preview) {
      setWires([]);
      return;
    }
    const sr = stage.getBoundingClientRect();
    const tr = train.getBoundingClientRect();
    const pr = preview.getBoundingClientRect();
    const tL = { x: tr.left - sr.left, y: tr.top + tr.height / 2 - sr.top };
    const tR = { x: tr.right - sr.left, y: tr.top + tr.height / 2 - sr.top };
    const pL = { x: pr.left - sr.left, y: pr.top + pr.height / 2 - sr.top };

    const next: WireGeom[] = [];
    Object.entries(leftCardRefs.current).forEach(([id, el]) => {
      if (!el) return;
      const lr = el.getBoundingClientRect();
      const x1 = lr.right - sr.left;
      const y1 = lr.top + lr.height / 2 - sr.top;
      const mx = (x1 + tL.x) / 2;
      next.push({ id: `l-${id}`, d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mx.toFixed(1)} ${y1.toFixed(1)}, ${mx.toFixed(1)} ${tL.y.toFixed(1)}, ${tL.x.toFixed(1)} ${tL.y.toFixed(1)}` });
    });
    const mx2 = (tR.x + pL.x) / 2;
    next.push({ id: 'mid-right', d: `M ${tR.x.toFixed(1)} ${tR.y.toFixed(1)} C ${mx2.toFixed(1)} ${tR.y.toFixed(1)}, ${mx2.toFixed(1)} ${pL.y.toFixed(1)}, ${pL.x.toFixed(1)} ${pL.y.toFixed(1)}` });

    setStageSize({ w: Math.ceil(sr.width), h: Math.ceil(sr.height) });
    setWires(next);
  }, []);

  useLayoutEffect(() => {
    recomputeWires();
    const t = window.setTimeout(recomputeWires, 290); // re-measure after expand/shrink transition
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(recomputeWires) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', recomputeWires);
    return () => {
      window.clearTimeout(t);
      ro?.disconnect();
      window.removeEventListener('resize', recomputeWires);
    };
  }, [task, buckets.length, expandAnim, isTraining, model, xrayOpen, recomputeWires]);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (shrinkTimerRef.current !== null) window.clearTimeout(shrinkTimerRef.current);
    if (animTimerRef.current !== null) window.clearInterval(animTimerRef.current);
  }, []);

  const stopAnim = () => {
    if (animTimerRef.current !== null) {
      window.clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }
  };

  const switchTask = (next: NlpViewTask) => {
    abortRef.current?.abort();
    if (shrinkTimerRef.current !== null) window.clearTimeout(shrinkTimerRef.current);
    stopAnim();
    leftCardRefs.current = {};
    setIsTraining(false);
    setExpandAnim(false);
    setLiveSnap(null);
    setTopicFrameIdx(null);
    setActiveTopic(null);
    setScanCell(null);
    setKwIterIdx(null);
    setActiveKw(null);
    setTask(next);
    setModel(null);
    setTuneNote(null);
    setThresholdOverride(null);
    if (next === 'sentiment' || next === 'intent' || next === 'spam' || next === 'language') {
      setBuckets(NLP_DEMO_BUCKETS[next].map((b) => ({ ...b, samples: [...b.samples] })));
      if (next === 'sentiment') setPreviewText('Fast local SQL studio, effortless workflow — not slow!');
      if (next === 'intent') setPreviewText('I got billed twice for my Pro plan invoice');
      if (next === 'spam') setPreviewText('WIN FREE GIFT NOW!! Click http://bit.ly/claim');
      if (next === 'language') setPreviewText('Bonjour, cette application fonctionne hors ligne.');
    }
  };

  const isClassify = task === 'sentiment' || task === 'intent' || task === 'spam' || task === 'language';

  const handleTrainLive = async () => {
    if (!isClassify) return;
    if (shrinkTimerRef.current !== null) window.clearTimeout(shrinkTimerRef.current);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsTraining(true);
    setLiveSnap(null);
    const opts = { nGrams, l2: l2Val, epochs: epochsVal, ...(thresholdOverride !== null ? { threshold: thresholdOverride } : {}) };
    try {
      if (nlpAlgo === 'logistic') {
        setExpandAnim(true);
        const trained = await trainNlpClassifierAsync(
          buckets,
          task as NlpTaskId,
          { paceMs: 75, ...opts },
          (snap) => setLiveSnap(snap),
          ctrl.signal
        );
        const raced = trainAndRaceNlp(buckets, task as NlpTaskId, 'logistic', opts);
        setModel({ ...trained, threshold: thresholdOverride ?? trained.threshold });
        setRace(raced.race);
        setTuneNote(trained.tuneNote);
        setThresholdOverride(trained.threshold);
        onNotice(`Trained Logistic: ${(trained.accuracy * 100).toFixed(1)}% acc (F1 ${trained.macroF1.toFixed(2)}) — best race winner: ${raced.winnerId}.`, 'success');
        shrinkTimerRef.current = window.setTimeout(() => setExpandAnim(false), 900);
      } else {
        const raced = trainAndRaceNlp(buckets, task as NlpTaskId, nlpAlgo, opts);
        setModel(raced.model);
        setRace(raced.race);
        setTuneNote(raced.model.tuneNote);
        setThresholdOverride(raced.model.threshold);
        setExpandAnim(false);
        onNotice(`Trained ${nlpAlgo === 'nb' ? 'Naive Bayes' : 'Nearest Centroid'}: ${(raced.model.accuracy * 100).toFixed(1)}% acc (F1 ${raced.model.macroF1.toFixed(2)}).`, 'success');
      }
    } catch (err) {
      setExpandAnim(false);
      const msg = err instanceof Error ? err.message : 'Training failed.';
      if (!/cancelled/i.test(msg)) onNotice(msg, 'danger');
    } finally {
      setIsTraining(false);
    }
  };

  const handleAutoTune = () => {
    if (isClassify) {
      const cfg = autoTuneNlp(buckets, task as NlpTaskId);
      setNGrams(cfg.nGrams);
      setL2Val(cfg.l2);
      setEpochsVal(cfg.epochs);
      setThresholdOverride(cfg.threshold);
      setTuneNote(cfg.rationale);
      onNotice(`Auto-Tuned: ${cfg.rationale}`, 'success');
    } else if (task === 'topics') {
      const lines = corpusText.split('\n').filter((l) => l.trim());
      if (lines.length < 4) { onNotice('Add at least 4 lines to auto-tune K.', 'neutral'); return; }
      const full = clusterTextsWithTrace(lines);
      const best = [...full.sweep].sort((a, b) => b.silhouette - a.silhouette)[0];
      const pickK = best?.k ?? full.k;
      setClusterK(pickK);
      setTopicFrameIdx(null);
      onNotice(`Auto-Tune picked K=${pickK} (best Silhouette ${best?.silhouette.toFixed(2) ?? full.silhouette.toFixed(2)}).`, 'success');
    } else if (task === 'duplicates') {
      setDupThr(0.55);
      onNotice('Auto-Threshold set to 0.55.', 'success');
    } else if (task === 'keywords') {
      setKwMethod(kwDoc.split(/[.!?\n]+/).filter((s) => s.trim()).length >= 2 ? 'textrank' : 'tfidf');
      onNotice('Auto-selected best keyword extractor for document length.', 'success');
    }
  };

  const livePred = useMemo(() => {
    if (!model || !previewText.trim()) return null;
    return predictNlp(previewText, thresholdOverride !== null ? { ...model, threshold: thresholdOverride } : model);
  }, [model, previewText, thresholdOverride]);

  const nerTags = useMemo(() => tagNerTokens(nerInput, nerGazetteer), [nerInput, nerGazetteer]);
  const topicRes = useMemo(() => {
    if (task !== 'topics') return null;
    try {
      const lines = corpusText.split('\n').filter((l) => l.trim());
      const defaultK = lines.length < 18 ? Math.min(3, Math.max(2, lines.length - 1)) : undefined;
      return clusterTextsWithTrace(lines, clusterK ?? defaultK);
    } catch { return null; }
  }, [task, corpusText, clusterK]);
  const dupRes = useMemo(
    () => (task === 'duplicates' ? findDuplicatesWithMatrix(corpusText.split('\n'), dupThr, dupMethod) : null),
    [task, corpusText, dupThr, dupMethod]
  );
  const dupTestMatches = useMemo(() => {
    if (task !== 'duplicates' || !dupTestText.trim()) return [];
    const lines = corpusText.split('\n').map((l) => l.trim()).filter(Boolean);
    const probe = findDuplicatesWithMatrix([dupTestText.trim(), ...lines], 0, dupMethod);
    return lines
      .map((text, idx) => {
        const bd = probe.breakdown(0, idx + 1);
        return { idx, text, score: bd.score, shared: bd.shared, onlyA: bd.onlyA, onlyB: bd.onlyB, formula: bd.formula };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
  }, [task, dupTestText, corpusText, dupMethod]);
  const kwRes = useMemo(
    () => (task === 'keywords' ? extractKeywordsWithTrace(kwDoc, kwMethod, kwTopN) : null),
    [task, kwDoc, kwMethod, kwTopN]
  );
  const semHits = useMemo(
    () => {
      if (task !== 'semantic') return [];
      const hits = semanticSearch(semQuery, corpusText.split('\n'));
      return semMode === 'exact' ? hits.filter((h) => h.matchedTerms.length > 0) : hits;
    },
    [task, semQuery, corpusText, semMode]
  );

  const totalSamples = buckets.reduce((s, b) => s + b.samples.length, 0);
  const rec = getNlpRecommendation(task, totalSamples);
  const hoodData = useMemo(() => {
    const recLabel =
      NLP_ALGOS.find((a) => a.id === rec.algo)?.label ??
      (rec.algo === 'kmeans' ? 'K-Means++ (TF-IDF)' : rec.algo === 'jaccard' ? 'Token Jaccard' : rec.algo === 'textrank' ? 'TextRank Graph' : rec.algo === 'hybrid' ? 'Hybrid Concept + TF-IDF' : 'Rule + Gazetteer BIO');

    if (isClassify) {
      const topFeats: HoodFeatureBar[] = model
        ? model.vectorizer.vocab
            .map((term, idx) => ({
              label: term,
              value: model.weights[0]?.[idx] ?? 0,
              display: `${(model.weights[0]?.[idx] ?? 0) >= 0 ? '+' : ''}${(model.weights[0]?.[idx] ?? 0).toFixed(2)}`,
              tone: ((model.weights[0]?.[idx] ?? 0) >= 0 ? 'pos' : 'neg') as 'pos' | 'neg',
            }))
            .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
            .slice(0, 8)
        : [];
      const raceItems: HoodRaceItem[] = race.map((r) => ({
        id: r.id,
        label: r.label,
        score: r.accuracy,
        subLabel: `${(r.accuracy * 100).toFixed(0)}%`,
        winner: r.winner,
        active: r.id === nlpAlgo,
      }));
      const kpis: HoodKpi[] = model
        ? [
            { label: 'Accuracy', value: `${(model.accuracy * 100).toFixed(1)}%` },
            { label: 'Macro-F1', value: model.macroF1.toFixed(2) },
            { label: 'Vocab', value: `${model.vectorizer.vocab.length}` },
          ]
        : [{ label: 'Texts', value: `${totalSamples}` }, { label: 'Classes', value: `${buckets.length}` }, { label: 'Algo', value: nlpAlgo.toUpperCase() }];
      return {
        summary: model
          ? `${NLP_ALGOS.find((a) => a.id === nlpAlgo)?.label} scored ${(model.accuracy * 100).toFixed(1)}% accuracy (F1 ${model.macroF1.toFixed(2)}) on ${model.testCount} held-out texts vs ${(model.baselineAccuracy * 100).toFixed(0)}% majority baseline.`
          : 'Click Train Model to run Softmax Logistic, Naive Bayes, and Nearest Centroid head-to-head on an identical stratified split.',
        recommendedAlgo: { label: recLabel, why: rec.why },
        kpis,
        race: raceItems,
        lossHistory: model?.history,
        confusion: model?.confusion,
        classLabels: model?.classLabels,
        topFeatures: topFeats,
        auditLines: model
          ? [
              { label: 'Train / Test Split', value: `${model.trainCount} / ${model.testCount}` },
              { label: 'Duplicate Leaks', value: `${model.duplicateLeakCount}` },
              { label: 'Features', value: model.vectorizer.useCharNgrams ? 'char 2–3 grams' : `${nGrams}-grams` },
              { label: 'Algorithm', value: nlpAlgo },
            ]
          : [],
      };
    }
    if (task === 'topics' && topicRes) {
      return {
        summary: `K-Means++ partitioned ${topicRes.points.length} rows into ${topicRes.k} clusters (Silhouette ${topicRes.silhouette.toFixed(2)}).`,
        recommendedAlgo: { label: recLabel, why: rec.why },
        kpis: [{ label: 'Best K', value: `${topicRes.k}` }, { label: 'Silhouette', value: topicRes.silhouette.toFixed(2) }, { label: 'Iterations', value: `${topicRes.iterations.length}` }],
        race: topicRes.sweep.map((s) => ({
          id: `k-${s.k}`,
          label: `K = ${s.k} clusters`,
          score: Math.max(0, (s.silhouette + 1) / 2),
          subLabel: s.silhouette.toFixed(2),
          winner: s.k === topicRes.k,
        })),
        auditLines: [{ label: 'Vectorizer', value: 'TF-IDF (stopwords off)' }, { label: 'Projection', value: '2D PCA' }],
      };
    }
    if (task === 'duplicates' && dupRes) {
      return {
        summary: `${dupMethod === 'jaccard' ? 'Token Jaccard' : 'TF-IDF Cosine'} flagged ${dupRes.pairs.length} pairs above ${dupThr.toFixed(2)} (${dupRes.exactCount} exact, ${dupRes.nearCount} near).`,
        recommendedAlgo: { label: recLabel, why: rec.why },
        kpis: [{ label: 'Docs', value: `${dupRes.docs.length}` }, { label: 'Matches', value: `${dupRes.pairs.length}` }, { label: 'Cutoff', value: dupThr.toFixed(2) }],
        auditLines: [{ label: 'Metric', value: dupMethod }, { label: 'Total Pairs', value: `${(dupRes.docs.length * (dupRes.docs.length - 1)) / 2}` }],
      };
    }
    if (task === 'keywords' && kwRes) {
      return {
        summary: `${kwMethod === 'textrank' ? 'TextRank power-iteration' : 'TF-IDF'} ranked ${kwRes.terms.length} key terms across ${kwRes.edges.length} co-occurrence edges.`,
        recommendedAlgo: { label: recLabel, why: rec.why },
        kpis: [{ label: 'Terms', value: `${kwRes.terms.length}` }, { label: 'Edges', value: `${kwRes.edges.length}` }, { label: 'Iters', value: `${kwRes.iterations.length}` }],
        topFeatures: kwRes.terms.map((t) => ({ label: t.term, value: t.score, display: t.score.toFixed(2), tone: 'acc' as const })),
        auditLines: [{ label: 'Method', value: kwMethod }, { label: 'Top N', value: `${kwTopN}` }],
      };
    }
    return {
      summary: task === 'semantic'
        ? `Local offline vector search (${semMode}) scored ${semHits.length} docs with cosine similarity.`
        : `Deterministic BIO tagger found ${nerTags.filter((t) => t.label !== 'O').length} entities.`,
      recommendedAlgo: { label: recLabel, why: rec.why },
      kpis: task === 'semantic'
        ? [{ label: 'Hits', value: `${semHits.length}` }, { label: 'Top Match', value: semHits[0] ? `${Math.round(semHits[0].score * 100)}%` : '—' }]
        : [{ label: 'Tokens', value: `${nerTags.length}` }, { label: 'Entities', value: `${nerTags.filter((t) => t.label !== 'O').length}` }],
      auditLines: [{ label: 'Runtime', value: '0 MB Offline' }],
    };
  }, [isClassify, model, race, nlpAlgo, nGrams, totalSamples, buckets.length, rec, task, topicRes, dupRes, dupMethod, dupThr, kwRes, kwMethod, kwTopN, semHits, semMode, nerTags]);

  const playTopicAnim = () => {
    if (!topicRes?.iterations.length) return;
    stopAnim();
    let idx = 0;
    setTopicFrameIdx(0);
    animTimerRef.current = window.setInterval(() => {
      idx++;
      if (idx >= topicRes.iterations.length) {
        stopAnim();
        setTopicFrameIdx(topicRes.iterations.length - 1);
      } else {
        setTopicFrameIdx(idx);
      }
    }, 650);
  };

  const playDupScan = () => {
    if (!dupRes || dupRes.docs.length < 2) return;
    stopAnim();
    const pairs: Array<{ i: number; j: number }> = [];
    for (let i = 0; i < dupRes.docs.length; i++) {
      for (let j = i + 1; j < dupRes.docs.length; j++) pairs.push({ i, j });
    }
    let idx = 0;
    animTimerRef.current = window.setInterval(() => {
      if (idx >= pairs.length) {
        stopAnim();
        setScanCell(null);
        if (dupRes.pairs[0]) setSelectedPair({ i: dupRes.pairs[0].i, j: dupRes.pairs[0].j });
      } else {
        const cur = pairs[idx++];
        setScanCell(cur);
        if (dupRes.matrix[cur.i]?.[cur.j] >= dupThr) setSelectedPair(cur);
      }
    }, Math.max(45, Math.min(180, Math.round(2800 / Math.max(1, pairs.length)))));
  };

  const playKwAnim = () => {
    if (!kwRes?.iterations.length) return;
    stopAnim();
    let idx = 0;
    setKwIterIdx(0);
    animTimerRef.current = window.setInterval(() => {
      idx++;
      if (idx >= kwRes.iterations.length) {
        stopAnim();
        setKwIterIdx(kwRes.iterations.length - 1);
      } else {
        setKwIterIdx(idx);
      }
    }, 240);
  };

  const addSample = (id: string) => {
    const val = (drafts[id] ?? '').trim();
    if (!val) return;
    setBuckets((prev) => prev.map((b) => (b.id === id ? { ...b, samples: [...b.samples, { id: makeMlId('txt'), text: val }] } : b)));
    setDrafts((prev) => ({ ...prev, [id]: '' }));
  };

  const regLeft = (id: string) => (el: HTMLElement | null) => {
    if (el) leftCardRefs.current[id] = el;
    else delete leftCardRefs.current[id];
  };

  const renderCardFooter = () => (
    <>
      <div className="tm-adv-wrap">
        <button
          type="button"
          className={`tm-adv-toggle ${advOpen ? 'is-open' : ''}`}
          data-testid="nlp-adv-toggle"
          onClick={() => setAdvOpen((v) => !v)}
        >
          <span>Advanced</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d={advOpen ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
          </svg>
        </button>
        {advOpen && (
          <div className="tm-adv-body" data-testid="nlp-adv-panel">
            {isClassify && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span style={{ justifyContent: 'space-between', width: '100%' }}><span>Algorithm</span><em className="tm-algo-rec">★ {rec.algo}</em></span>
                  <select value={nlpAlgo} onChange={(e) => setNlpAlgo(e.target.value as NlpAlgoId)} data-testid="nlp-algo-select">
                    {NLP_ALGOS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}{a.id === rec.algo ? ' ★' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="tm-algo-note">{rec.why}</p>
                <div className="tm-adv-row">
                  <span>N-Grams</span>
                  <select value={nGrams} onChange={(e) => setNGrams(Number(e.target.value) as 1 | 2)}>
                    <option value={1}>Unigrams (1)</option>
                    <option value={2}>Unigrams + Bigrams (1–2)</option>
                  </select>
                </div>
                {nlpAlgo === 'logistic' && (
                  <>
                    <div className="tm-adv-row">
                      <span>Epochs</span>
                      <input type="number" min={20} max={200} step={10} value={epochsVal} onChange={(e) => setEpochsVal(Number(e.target.value) || 80)} />
                    </div>
                    <div className="tm-adv-row">
                      <span>L2 Reg</span>
                      <input type="number" min={0.001} max={0.1} step={0.002} value={l2Val} onChange={(e) => setL2Val(Number(e.target.value) || 0.01)} />
                    </div>
                  </>
                )}
              </>
            )}
            {task === 'topics' && (
              <>
                <p className="tm-algo-note"><strong>★ Recommended:</strong> {rec.why}</p>
                <div className="tm-adv-row"><span>Clusters (K)</span><input type="number" min={2} max={6} value={topicRes?.k ?? 3} onChange={(e) => setClusterK(Number(e.target.value))} /></div>
              </>
            )}
            {task === 'duplicates' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span>Similarity Algorithm</span>
                  <select value={dupMethod} onChange={(e) => setDupMethod(e.target.value as 'jaccard' | 'cosine')}>
                    <option value="jaccard">Token Jaccard ★</option>
                    <option value="cosine">TF-IDF Cosine</option>
                  </select>
                </div>
                <p className="tm-algo-note">{rec.why}</p>
              </>
            )}
            {task === 'keywords' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span>Ranking Algorithm</span>
                  <select value={kwMethod} onChange={(e) => setKwMethod(e.target.value as 'textrank' | 'tfidf')}>
                    <option value="textrank">TextRank Graph ★</option>
                    <option value="tfidf">TF-IDF Weights</option>
                  </select>
                </div>
                <div className="tm-adv-row"><span>Top Phrases</span><input type="number" min={4} max={12} value={kwTopN} onChange={(e) => setKwTopN(Number(e.target.value) || 7)} /></div>
                <p className="tm-algo-note">{rec.why}</p>
              </>
            )}
            {task === 'semantic' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span>Matching Engine</span>
                  <select value={semMode} onChange={(e) => setSemMode(e.target.value as 'hybrid' | 'exact')}>
                    <option value="hybrid">Hybrid Concept + TF-IDF ★</option>
                    <option value="exact">Exact Stem Match Only</option>
                  </select>
                </div>
                <p className="tm-algo-note">{rec.why}</p>
              </>
            )}
            {task === 'ner' && (
              <>
                <p className="tm-algo-note"><strong>★ Recommended:</strong> {rec.why}</p>
                <div className="tm-adv-row is-stacked">
                  <span>Add Custom Entity Rule</span>
                  <div className="nc-ner-row">
                    <input
                      className="nc-field nc-ner-input"
                      placeholder="Word (e.g. ExNihilo)"
                      value={nerNewWord}
                      onChange={(e) => setNerNewWord(e.target.value)}
                    />
                    <select className="nc-ner-select" value={nerNewTag} onChange={(e) => setNerNewTag(e.target.value as 'PERSON' | 'PRODUCT' | 'DATE' | 'AMOUNT' | 'ORG')}>
                      <option value="PERSON">PERSON</option>
                      <option value="PRODUCT">PRODUCT</option>
                      <option value="ORG">ORG</option>
                      <option value="DATE">DATE</option>
                      <option value="AMOUNT">AMOUNT</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    className="tm-btn-soft"
                    onClick={() => {
                      const w = nerNewWord.trim().toLowerCase();
                      if (!w) return;
                      setNerGazetteer((g) => ({ ...g, [w]: nerNewTag }));
                      setNerNewWord('');
                      onNotice(`Added NER rule: "${w}" → ${nerNewTag}`, 'success');
                    }}
                  >
                    + Add Entity Rule
                  </button>
                </div>
                {Object.keys(nerGazetteer).length > 0 && (
                  <div className="nc-tokens">
                    {Object.entries(nerGazetteer).map(([w, tag]) => (
                      <span key={w} className="nc-tok">
                        {w} <small>{tag}</small>
                        <button
                          type="button"
                          aria-label={`Remove NER rule ${w}`}
                          style={{ border: 0, background: 'transparent', cursor: 'pointer', padding: '0 2px', color: 'var(--tm-err)' }}
                          onClick={() => setNerGazetteer((g) => { const n = { ...g }; delete n[w]; return n; })}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
            <button
              type="button"
              className="tm-adv-reset"
              onClick={() => {
                setNlpAlgo((rec.algo === 'nb' || rec.algo === 'centroid' ? rec.algo : 'logistic'));
                setNGrams(1); setL2Val(0.015); setEpochsVal(90); setClusterK(undefined); setDupThr(0.55); setKwTopN(7); setSemMode('hybrid');
              }}
            >
              ↺ Reset Defaults
            </button>
          </div>
        )}
      </div>
      <button type="button" className="tm-hood-btn" data-testid="nlp-hood-btn" onClick={() => setHoodOpen((v) => !v)}>
        <span>Under the hood</span>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 20V10M12 20V4M19 20v-7" />
        </svg>
      </button>
    </>
  );

  return (
    <div className={`nc-workspace-row ${hoodOpen ? 'is-hood-open' : ''}`}>
    <div
      ref={scrollRef}
      className={`nc-scroll-host ${panning ? 'is-panning' : ''}`}
      data-testid="nlp-studio-view"
      {...panHandlers}
    >
      <div className="nc-scroll-inner">
        {/* Whisper-quiet segmented task dock */}
        <div className="nc-bar-wrap">
          <div className="nc-task-dock" role="tablist" aria-label="NLP Studio tasks">
            {TASKS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={task === t.id}
                className={`nc-tab ${task === t.id ? 'is-on' : ''}`}
                data-testid={`nlp-task-${t.id}`}
                onClick={() => switchTask(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="tm-tip"
            style={{ width: 22, height: 22, fontSize: 11.5 }}
            title="How this task works"
            aria-label="How this task works"
            onClick={() => setXrayOpen((v) => !v)}
          >
            ?
          </button>
        </div>

        {xrayOpen && (
          <div className="nc-xray">
            {isClassify && '1. Tokenize → 2. Stratified Split (zero leakage) → 3. Train-Only TF-IDF → 4. Live Softmax Logistic Epochs → 5. Real Word Attribution'}
            {task === 'ner' && '1. Tokenize → 2. Context / Regex Rules → 3. BIO Sequence (B-/I-/O) → 4. Structured JSON'}
            {task === 'topics' && '1. TF-IDF Vectors → 2. Silhouette Sweep (K=2..6) → 3. Animated K-Means++ (Assign ↔ Move Centroid) → 4. 2D PCA Map + Grouped Topics'}
            {task === 'duplicates' && '1. Tokenize / TF-IDF → 2. Pairwise N×N Matrix Sweep → 3. Shared vs Unique Token Diff → 4. Exact Formula'}
            {task === 'keywords' && '1. Stopword Filter → 2. Window-3 Co-Occurrence Graph → 3. Iterative TextRank Power-Flow → 4. Ranked Phrases & Highlight'}
            {task === 'semantic' && '1. Stem + Concept Tag Expansion → 2. Local TF-IDF Vectors → 3. Cosine Similarity → 4. Matched Concept Recall'}
          </div>
        )}

      {/* Native Teachable Machine 3-column canvas with REAL DOM-measured cubic Bézier wires */}
      <div className="nc-tm-stage" ref={stageRef}>
        <svg className="tm-svg-connectors" width={stageSize.w} height={stageSize.h} aria-hidden="true">
          {wires.map((w) => (
            <path key={w.id} d={w.d} fill="none" stroke="var(--tm-wire)" strokeWidth="2" />
          ))}
        </svg>

        {/* ── SUPERVISED CLASSIFICATION (Sentiment · Intent · Spam · Language) ── */}
        {isClassify && (
          <>
            <div className="nc-tm-left">
              {buckets.map((b) => (
                <article key={b.id} ref={regLeft(b.id)} className="tm-card tm-class-card" data-testid={`nlp-class-${b.id}`}>
                  <div className="tm-class-head">
                    <div className="tm-class-title" style={{ flex: 1 }}>
                      <input
                        className="nc-title-input"
                        aria-label="Class name"
                        value={b.name}
                        data-testid={`nlp-class-name-${b.id}`}
                        onChange={(e) => {
                          const name = e.target.value;
                          setBuckets((prev) => prev.map((x) => (x.id === b.id ? { ...x, name } : x)));
                          setModel(null);
                        }}
                      />
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span className="tm-samples-label">{b.samples.length} texts</span>
                      {b.samples.length > 0 && (
                        <button
                          type="button"
                          className="tm-mini-link"
                          title="Clear all texts in this class"
                          aria-label={`Clear ${b.name} texts`}
                          onClick={() => {
                            setBuckets((prev) => prev.map((x) => (x.id === b.id ? { ...x, samples: [] } : x)));
                            setModel(null);
                          }}
                        >
                          Clear
                        </button>
                      )}
                      {buckets.length > 2 && (
                        <button
                          type="button"
                          className="tm-icon-btn"
                          data-testid={`nlp-delete-class-${b.id}`}
                          aria-label={`Delete ${b.name}`}
                          title={`Delete ${b.name}`}
                          style={{ width: 22, height: 22, fontSize: 16 }}
                          onClick={() => {
                            delete leftCardRefs.current[b.id];
                            setBuckets((prev) => prev.filter((x) => x.id !== b.id));
                            setModel(null);
                            setLiveSnap(null);
                            setRace([]);
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="tm-class-body">
                    <div className="nc-chip-grid">
                      {b.samples.map((s) => (
                        <span key={s.id} className="nc-text-chip" title={s.text}>
                          <span>{s.text}</span>
                          <button
                            type="button"
                            aria-label="Remove text"
                            onClick={() => setBuckets((prev) => prev.map((x) => (x.id === b.id ? { ...x, samples: x.samples.filter((y) => y.id !== s.id) } : x)))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="nc-inline-add">
                      <input
                        className="nc-field"
                        placeholder={`Add ${b.name} text & press Enter…`}
                        value={drafts[b.id] ?? ''}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') addSample(b.id); }}
                      />
                      <button type="button" className="tm-btn-soft" onClick={() => addSample(b.id)}>+</button>
                    </div>
                  </div>
                </article>
              ))}
              <button
                type="button"
                className="tm-add-class"
                data-testid="nlp-add-class"
                onClick={() => {
                  setBuckets((prev) => [...prev, { id: makeMlId('ncls'), name: `Class ${prev.length + 1}`, samples: [] }]);
                  setModel(null);
                }}
              >
                + Add a class
              </button>
            </div>

            <div className={`nc-tm-mid ${expandAnim ? 'is-expanded' : ''}`}>
              <section className={`tm-card tm-train-card ${expandAnim ? 'is-nn-expanded' : ''}`} ref={trainCardRef}>
                <div className="tm-train-top">
                  <div className="tm-train-head-row">
                    <h3>Training</h3>
                    {expandAnim && liveSnap && (
                      <span className="tm-nn-live-badge"><i /> Epoch {liveSnap.epoch}/{liveSnap.totalEpochs}</span>
                    )}
                  </div>

                  {/* GENUINELY LIVE expanding word-weight graph during training! */}
                  {expandAnim && liveSnap && (
                    <div className="tm-nn-expand-box" data-testid="nlp-live-graph">
                      <LiveWordWeightGraph snap={liveSnap} />
                      <div className="tm-nn-live-stats">
                        <div><small>Loss</small><b>{liveSnap.loss.toFixed(3)}</b></div>
                        <div><small>Val Acc</small><b>{Math.round(liveSnap.valAcc * 100)}%</b></div>
                        <div><small>Vocab</small><b>{liveSnap.topTerms.length} top</b></div>
                      </div>
                      <div className="tm-progress">
                        <i style={{ width: `${Math.round((liveSnap.epoch / Math.max(1, liveSnap.totalEpochs)) * 100)}%` }} />
                      </div>
                    </div>
                  )}

                  {isTraining ? (
                    <button type="button" className="tm-btn-train is-stop" onClick={() => abortRef.current?.abort()}>
                      Stop Training
                    </button>
                  ) : (
                    <button type="button" className="tm-btn-train" data-testid="nlp-btn-train" onClick={() => void handleTrainLive()}>
                      Train Model
                    </button>
                  )}

                  <button type="button" className="tm-btn-autotune" data-testid="nlp-btn-autotune" disabled={isTraining} onClick={handleAutoTune}>
                    ✦ Auto-Tune Parameters
                  </button>

                  {tuneNote && !expandAnim && <p className="tm-tune-note">{tuneNote}</p>}

                  {model && !isTraining && !expandAnim && (
                    <div className="tm-train-done-row">
                      <span className="tm-train-done">
                        {(model.accuracy * 100).toFixed(1)}% accuracy
                      </span>
                      {liveSnap && (
                        <button type="button" className="tm-mini-link" onClick={() => { setExpandAnim(true); shrinkTimerRef.current = window.setTimeout(() => setExpandAnim(false), 2600); }}>
                          View Graph
                        </button>
                      )}
                    </div>
                  )}

                  {model && task === 'spam' && !expandAnim && (
                    <div style={{ marginTop: 6 }}>
                      <div className="nc-prob-lbl"><span>Threshold</span><b className="mono">{(thresholdOverride ?? model.threshold).toFixed(2)}</b></div>
                      <input type="range" className="nc-range" min={0.2} max={0.85} step={0.05} value={thresholdOverride ?? model.threshold} onChange={(e) => setThresholdOverride(Number(e.target.value))} />
                    </div>
                  )}
                </div>
                {renderCardFooter()}
              </section>
            </div>

            <div className="nc-tm-right">
              <section className="tm-card tm-preview-card" ref={previewCardRef}>
                <div className="tm-preview-head">
                  <h3>Preview</h3>
                  {model && (
                    <button
                      type="button"
                      className="tm-btn-export"
                      onClick={() => {
                        downloadText(`exnihilo_nlp_${task}.ipynb`, exportNlpNotebook(model), 'application/json');
                        onNotice('Exported zero-pickle Jupyter notebook (.ipynb)', 'success');
                      }}
                    >
                      ↑ Export .ipynb
                    </button>
                  )}
                </div>
                <div className="tm-preview-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <textarea className="nc-area" value={previewText} onChange={(e) => setPreviewText(e.target.value)} placeholder="Type text to test live…" />

                  {!model ? (
                    <p className="nc-note">You must train a model on the left before you can preview word attributions here.</p>
                  ) : livePred ? (
                    <>
                      <div className="nc-tokens">
                        {livePred.attributions.map((a, i) => {
                          const pos = a.score > 0.015;
                          const neg = a.score < -0.015;
                          return (
                            <span
                              key={`${a.token}-${i}`}
                              className="nc-tok"
                              style={{
                                background: pos ? 'rgba(16, 185, 129, 0.18)' : neg ? 'rgba(239, 68, 68, 0.18)' : undefined,
                                borderColor: pos ? 'rgba(16, 185, 129, 0.45)' : neg ? 'rgba(239, 68, 68, 0.42)' : undefined,
                              }}
                            >
                              {a.token}
                              {Math.abs(a.score) > 0.015 && <small>{a.score > 0 ? '+' : ''}{a.score.toFixed(2)}</small>}
                            </span>
                          );
                        })}
                      </div>
                      <div className="tm-arrow-down" aria-hidden="true">↓</div>
                      <div className="tm-output-head">Output</div>
                      <div className="tm-prob-list">
                        {model.classLabels.map((lbl, idx) => {
                          const pct = Math.round((livePred.probs[idx] ?? 0) * 100);
                          const isWin = livePred.classIdx === idx;
                          return (
                            <div key={lbl} className={`tm-prob-row ${isWin ? 'is-win' : ''}`}>
                              <span>{lbl}</span>
                              <div className="tm-prob-track"><i style={{ width: `${pct}%`, background: CLS_COLORS[idx % CLS_COLORS.length] }} /></div>
                              <b>{pct}%</b>
                            </div>
                          );
                        })}
                      </div>
                      <div className="nc-export-row">
                        <button type="button" className="tm-btn-soft" style={{ flex: 1 }} onClick={() => { downloadText(`predict_${task}.py`, exportNlpPredictPy(model), 'text/x-python'); onNotice('Exported predict.py', 'success'); }}>
                          predict.py
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              </section>
            </div>
          </>
        )}

        {/* ── NER ── */}
        {task === 'ner' && (
          <>
            <div className="nc-tm-left">
              <article ref={regLeft('ner')} className="tm-card tm-class-card">
                <div className="tm-class-head"><h3>Input Sentence</h3><span className="tm-samples-label">BIO Tagger</span></div>
                <div className="tm-class-body">
                  <textarea className="nc-area" style={{ minHeight: 110 }} value={nerInput} onChange={(e) => setNerInput(e.target.value)} />
                </div>
              </article>
            </div>
            <div className="nc-tm-mid">
              <section className="tm-card tm-train-card" ref={trainCardRef}>
                <div className="tm-train-top">
                  <h3>Tagged Tokens</h3>
                  <div className="nc-tokens">
                    {nerTags.map((t, i) => (
                      <span key={`${t.text}-${i}`} className="nc-tok" style={t.label !== 'O' ? { borderColor: NER_COLORS[t.label], background: `${NER_COLORS[t.label]}22` } : undefined}>
                        {t.text} <small>{t.bio}</small>
                      </span>
                    ))}
                  </div>
                </div>
                {renderCardFooter()}
              </section>
            </div>
            <div className="nc-tm-right">
              <section className="tm-card tm-preview-card" ref={previewCardRef}>
                <div className="tm-preview-head"><h3>Structured JSON</h3></div>
                <div className="tm-preview-body">
                  <pre className="nc-pre-box">
                    {JSON.stringify(nerTags.filter((t) => t.label !== 'O').reduce<Record<string, string[]>>((acc, t) => { acc[t.label] = [...(acc[t.label] ?? []), t.text]; return acc; }, {}), null, 2)}
                  </pre>
                </div>
              </section>
            </div>
          </>
        )}

        {/* ── TOPICS (Animated K-Means++ + Clear Topic Cards + Axes + Hover) ── */}
        {task === 'topics' && (
          <>
            <div className="nc-tm-left">
              <article ref={regLeft('topics')} className="tm-card tm-class-card">
                <div className="tm-class-head">
                  <h3>Text Corpus</h3>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="tm-samples-label">{corpusText.split('\n').filter((l) => l.trim()).length} rows</span>
                    <button type="button" className="tm-mini-link" onClick={() => { setCorpusText(DEFAULT_CORPUS.join('\n')); setClusterK(undefined); }}>Reset</button>
                  </div>
                </div>
                <div className="tm-class-body"><textarea className="nc-area" style={{ minHeight: 240 }} value={corpusText} onChange={(e) => { setCorpusText(e.target.value); setTopicFrameIdx(null); }} /></div>
              </article>
            </div>
            <div className="nc-tm-mid">
              <section className="tm-card tm-train-card" ref={trainCardRef}>
                <div className="tm-train-top">
                  <h3>K-Means++ Topics</h3>
                  <button type="button" className="tm-btn-train" onClick={playTopicAnim}>▶ Animate K-Means++</button>
                  <div className="nc-prob-lbl"><span>Clusters (K)</span><b className="mono">{topicRes?.k ?? 3}</b></div>
                  <input type="range" className="nc-range" min={2} max={6} value={topicRes?.k ?? 3} onChange={(e) => { setClusterK(Number(e.target.value)); setTopicFrameIdx(null); }} />
                  <button type="button" className="tm-btn-autotune" onClick={handleAutoTune}>✦ Auto-Tune K</button>
                  {topicRes && (
                    <>
                      <span className="tm-train-done">
                        Silhouette {topicRes.silhouette.toFixed(2)} — {topicRes.silhouette >= 0.45 ? 'strong' : topicRes.silhouette >= 0.2 ? 'fair' : 'overlapping'}
                      </span>
                      <p className="nc-note">
                        {topicFrameIdx !== null && topicRes.iterations[topicFrameIdx]
                          ? `Iter ${topicRes.iterations[topicFrameIdx].iter}/${topicRes.iterations.length} · ${topicRes.iterations[topicFrameIdx].moved} moved · inertia ${topicRes.iterations[topicFrameIdx].inertia.toFixed(2)}`
                          : 'Groups similar rows by TF-IDF words. >0.45 strong · 0.2–0.45 fair.'}
                      </p>
                      <div className="nc-topic-list">
                        {topicRes.grouped.map((g) => (
                          <div
                            key={g.cluster}
                            className={`nc-topic-card ${activeTopic === g.cluster ? 'is-hi' : ''}`}
                            onClick={() => setActiveTopic((p) => (p === g.cluster ? null : g.cluster))}
                          >
                            <div className="nc-topic-head">
                              <span className="nc-topic-dot" style={{ background: CLS_COLORS[g.cluster % CLS_COLORS.length] }} />
                              <span>{g.label}</span>
                              <span className="tm-samples-label" style={{ marginLeft: 'auto' }}>{g.docs.length}</span>
                            </div>
                            <div className="nc-topic-kws">{g.keywords.join(', ')}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                {renderCardFooter()}
              </section>
            </div>
            <div className="nc-tm-right">
              <section className="tm-card tm-preview-card" ref={previewCardRef}>
                <div className="tm-preview-head"><h3>2D PCA Map &amp; Sentences</h3></div>
                <div className="tm-preview-body">
                  {topicRes && (() => {
                    const frame = topicFrameIdx !== null ? topicRes.iterations[topicFrameIdx] : topicRes.iterations[topicRes.iterations.length - 1];
                    const labelsNow = frame?.labels ?? topicRes.points.map((p) => p.cluster);
                    const xs = topicRes.points.map((p) => p.x), ys = topicRes.points.map((p) => p.y);
                    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
                    const rawPx = (v: number) => 42 + ((v - minX) / Math.max(1e-6, maxX - minX)) * 236;
                    const rawPy = (v: number) => 34 + ((v - minY) / Math.max(1e-6, maxY - minY)) * 136;
                    const pts2d = topicRes.points.map((pt, i) => {
                      let x = rawPx(pt.x), y = rawPy(pt.y);
                      let hits = 0;
                      for (let j = 0; j < i; j++) {
                        if (Math.hypot(rawPx(topicRes.points[j].x) - x, rawPy(topicRes.points[j].y) - y) < 16) hits++;
                      }
                      if (hits > 0) {
                        const ang = hits * 2.15;
                        x += Math.cos(ang) * 14 * Math.min(2, hits);
                        y += Math.sin(ang) * 14 * Math.min(2, hits);
                      }
                      return { x, y, c: labelsNow[i] ?? 0, text: pt.text, i };
                    });
                    const halos = Array.from({ length: topicRes.k }, (_, ci) => {
                      const mem = pts2d.filter((p) => p.c === ci);
                      if (!mem.length) return null;
                      const cx = mem.reduce((s, p) => s + p.x, 0) / mem.length;
                      const cy = mem.reduce((s, p) => s + p.y, 0) / mem.length;
                      const r = Math.min(62, Math.max(20, ...mem.map((p) => Math.hypot(p.x - cx, p.y - cy) + 13)));
                      const ly = cy - r - 8 >= 15 ? cy - r - 8 : cy + r + 13;
                      return { ci, cx, cy, r, lx: cx, ly };
                    }).filter(Boolean) as Array<{ ci: number; cx: number; cy: number; r: number; lx: number; ly: number }>;
                    for (let a = 0; a < halos.length; a++) {
                      for (let b = a + 1; b < halos.length; b++) {
                        if (Math.abs(halos[a].lx - halos[b].lx) < 32 && Math.abs(halos[a].ly - halos[b].ly) < 16) {
                          halos[b].ly += halos[b].ly < 105 ? -16 : 16;
                        }
                      }
                    }
                    return (
                      <>
                        <svg viewBox="0 0 320 208" width="100%" height="208" style={{ background: 'var(--tm-surface-2)', borderRadius: 8, border: '1px solid var(--tm-line)' }}>
                          <line x1={28} y1={182} x2={302} y2={182} stroke="var(--tm-line)" strokeDasharray="3 3" />
                          <line x1={28} y1={18} x2={28} y2={182} stroke="var(--tm-line)" strokeDasharray="3 3" />
                          <text x={165} y={199} textAnchor="middle" fontSize="9.2" fill="var(--tm-fg-3)" fontFamily="monospace">PC1 (word similarity)</text>
                          <text x={12} y={102} textAnchor="middle" fontSize="9.2" fill="var(--tm-fg-3)" fontFamily="monospace" transform="rotate(-90 12 102)">PC2</text>
                          {halos.map((h) => {
                            const col = CLS_COLORS[h.ci % CLS_COLORS.length];
                            const dim = activeTopic !== null && activeTopic !== h.ci;
                            return <circle key={`halo-${h.ci}`} cx={h.cx} cy={h.cy} r={h.r} fill={col} fillOpacity={dim ? 0.03 : 0.1} stroke={col} strokeOpacity={dim ? 0.12 : 0.45} strokeWidth={1.3} strokeDasharray="4 3" />;
                          })}
                          {pts2d.map((p) => {
                            const h = halos.find((x) => x.ci === p.c);
                            if (!h) return null;
                            const dim = activeTopic !== null && activeTopic !== p.c;
                            return <line key={`ray-${p.i}`} x1={p.x} y1={p.y} x2={h.cx} y2={h.cy} stroke={CLS_COLORS[p.c % CLS_COLORS.length]} strokeOpacity={dim ? 0.06 : 0.28} strokeWidth={1} />;
                          })}
                          {pts2d.map((p) => {
                            const col = CLS_COLORS[p.c % CLS_COLORS.length];
                            const dim = activeTopic !== null && activeTopic !== p.c;
                            return (
                              <g
                                key={`pt-${p.i}`}
                                style={{ cursor: 'pointer', opacity: dim ? 0.2 : 1 }}
                                onMouseEnter={() => setHoveredDocIdx(p.i)}
                                onMouseLeave={() => setHoveredDocIdx(null)}
                                onClick={() => setActiveTopic((prev) => (prev === p.c ? null : p.c))}
                              >
                                <circle cx={p.x} cy={p.y} r={hoveredDocIdx === p.i ? 10 : 8} fill={col} stroke="var(--tm-surface)" strokeWidth={1.6} style={{ transition: 'all 220ms ease' }} />
                                <text x={p.x} y={p.y + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff" fontFamily="monospace">{p.i + 1}</text>
                                <title>{`Topic ${p.c + 1} · #${p.i + 1}: ${p.text}`}</title>
                              </g>
                            );
                          })}
                          {halos.map((h) => {
                            const col = CLS_COLORS[h.ci % CLS_COLORS.length];
                            const dim = activeTopic !== null && activeTopic !== h.ci;
                            return (
                              <g key={`lbl-${h.ci}`} style={{ opacity: dim ? 0.25 : 1, cursor: 'pointer' }} onClick={() => setActiveTopic((prev) => (prev === h.ci ? null : h.ci))}>
                                <rect x={h.lx - 13} y={h.ly - 9} width={26} height={14} rx={7} fill={col} />
                                <text x={h.lx} y={h.ly + 1} textAnchor="middle" fontSize="8.2" fontWeight="700" fill="#fff" fontFamily="monospace">{`T${h.ci + 1}`}</text>
                              </g>
                            );
                          })}
                        </svg>
                        <div className="nc-topic-list">
                          {topicRes.grouped
                            .filter((g) => activeTopic === null || activeTopic === g.cluster)
                            .map((g) => (
                              <div key={`grp-${g.cluster}`} className="nc-topic-card">
                                <div className="nc-topic-head">
                                  <span className="nc-topic-dot" style={{ background: CLS_COLORS[g.cluster % CLS_COLORS.length] }} />
                                  <span>{g.label}</span>
                                </div>
                                {g.docs.map((d) => (
                                  <div
                                    key={d.idx}
                                    className={`nc-topic-item ${hoveredDocIdx === d.idx ? 'is-hi' : ''}`}
                                    onMouseEnter={() => setHoveredDocIdx(d.idx)}
                                    onMouseLeave={() => setHoveredDocIdx(null)}
                                  >
                                    #{d.idx + 1} {d.text}
                                  </div>
                                ))}
                              </div>
                            ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </section>
            </div>
          </>
        )}

        {/* ── DUPLICATES / SIMILARITY (Animated Sweep + N×N Matrix + Formula Diff) ── */}
        {task === 'duplicates' && dupRes && (
          <>
            <div className="nc-tm-left">
              <article ref={regLeft('dup')} className="tm-card tm-class-card">
                <div className="tm-class-head">
                  <h3>Corpus</h3>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="tm-samples-label">{dupRes.pairs.length} matches</span>
                    <button type="button" className="tm-mini-link" onClick={() => { setCorpusText(DEFAULT_CORPUS.join('\n')); setSelectedPair({ i: 8, j: 9 }); }}>Reset</button>
                  </div>
                </div>
                <div className="tm-class-body"><textarea className="nc-area" style={{ minHeight: 240 }} value={corpusText} onChange={(e) => setCorpusText(e.target.value)} /></div>
              </article>
            </div>
            <div className="nc-tm-mid">
              <section className="tm-card tm-train-card" ref={trainCardRef}>
                <div className="tm-train-top">
                  <h3>Similarity</h3>
                  <button type="button" className="tm-btn-train" onClick={playDupScan}>▶ Scan Pairs</button>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="tm-btn-soft" style={{ flex: 1, opacity: dupMethod === 'jaccard' ? 1 : 0.55 }} onClick={() => setDupMethod('jaccard')}>Jaccard</button>
                    <button type="button" className="tm-btn-soft" style={{ flex: 1, opacity: dupMethod === 'cosine' ? 1 : 0.55 }} onClick={() => setDupMethod('cosine')}>Cosine</button>
                  </div>
                  <div className="nc-prob-lbl"><span>Threshold</span><b className="mono">{dupThr.toFixed(2)}</b></div>
                  <input type="range" className="nc-range" min={0.15} max={1} step={0.05} value={dupThr} onChange={(e) => setDupThr(Number(e.target.value))} />
                  <p className="nc-note">{dupRes.exactCount} exact · {dupRes.nearCount} near-match</p>
                  <p className="nc-note">Click any matrix cell to see shared vs unique words.</p>
                </div>
                {renderCardFooter()}
              </section>
            </div>
            <div className="nc-tm-right">
              <section className="tm-card tm-preview-card" ref={previewCardRef}>
                <div className="tm-preview-head">
                  <h3>{dupViewMode === 'test' ? 'Test Duplicate' : 'N×N Matrix'}</h3>
                  <div style={{ display: 'inline-flex', gap: 3, background: 'var(--tm-surface-2)', padding: 2, borderRadius: 6, border: '1px solid var(--tm-line)' }}>
                    <button type="button" className={`nc-tab ${dupViewMode === 'test' ? 'is-on' : ''}`} style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => setDupViewMode('test')}>Test</button>
                    <button type="button" className={`nc-tab ${dupViewMode === 'matrix' ? 'is-on' : ''}`} style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => setDupViewMode('matrix')}>Matrix</button>
                  </div>
                </div>
                <div className="tm-preview-body">
                  {dupViewMode === 'test' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                      <textarea
                        className="nc-area"
                        style={{ minHeight: 62 }}
                        value={dupTestText}
                        onChange={(e) => setDupTestText(e.target.value)}
                        placeholder="Type a new sentence to check against corpus…"
                        data-testid="dup-test-input"
                      />
                      {dupTestMatches.length === 0 ? (
                        <p className="nc-note">Type a sentence above to compare it against every corpus row live.</p>
                      ) : (
                        dupTestMatches.map((m) => {
                          const status = m.score >= 0.9 ? 'EXACT' : m.score >= dupThr ? 'DUPLICATE' : m.score >= dupThr * 0.65 ? 'NEAR' : 'UNIQUE';
                          const col = status === 'EXACT' || status === 'DUPLICATE' ? 'var(--tm-err)' : status === 'NEAR' ? '#E67701' : 'var(--tm-ok)';
                          return (
                            <div key={m.idx} className="nc-pair">
                              <div className="nc-prob-lbl" style={{ marginBottom: 2 }}>
                                <span><strong>#{m.idx + 1}</strong> · {Math.round(m.score * 100)}%</span>
                                <b style={{ color: col, fontSize: 10 }}>{status}</b>
                              </div>
                              <div className="tm-prob-track" style={{ height: 7 }}><i style={{ width: `${Math.round(m.score * 100)}%`, background: col }} /></div>
                              <span className="nc-note" style={{ color: 'var(--tm-fg)' }}>{m.text}</span>
                              {m.shared.length > 0 && (
                                <div className="nc-tokens">
                                  {m.shared.slice(0, 5).map((t) => <span key={t} className="nc-tok" style={{ background: 'var(--tm-tint)', borderColor: 'var(--tm-accent)' }}>{t}</span>)}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <>
                      <div
                        className="nc-heatmap"
                        style={{ gridTemplateColumns: `repeat(${dupRes.docs.length}, minmax(0, 1fr))` }}
                      >
                        {dupRes.matrix.flatMap((row, r) =>
                          row.map((val, c) => {
                            const isScan = scanCell && ((scanCell.i === r && scanCell.j === c) || (scanCell.i === c && scanCell.j === r));
                            const isSel = selectedPair && ((selectedPair.i === r && selectedPair.j === c) || (selectedPair.i === c && selectedPair.j === r));
                            const bg = r === c ? 'var(--tm-surface-2)' : `rgba(13, 148, 136, ${Math.min(0.85, val * 0.9)})`;
                            return (
                              <button
                                key={`${r}-${c}`}
                                type="button"
                                className={`nc-hm-cell ${isScan ? 'is-scan' : ''} ${isSel ? 'is-sel' : ''}`}
                                style={{ background: bg }}
                                title={`#${r + 1} vs #${c + 1}: ${Math.round(val * 100)}%`}
                                onClick={() => { if (r !== c) setSelectedPair({ i: Math.min(r, c), j: Math.max(r, c) }); }}
                              >
                                {dupRes.docs.length <= 12 && r !== c ? Math.round(val * 100) : ''}
                              </button>
                            );
                          })
                        )}
                      </div>
                      {selectedPair && dupRes.docs[selectedPair.i] && dupRes.docs[selectedPair.j] && (() => {
                        const bd = dupRes.breakdown(selectedPair.i, selectedPair.j);
                        return (
                          <div className="nc-diff-box">
                            <div className="nc-formula">{bd.formula}</div>
                            <span className="nc-note"><strong>#{bd.i + 1}:</strong> {dupRes.docs[bd.i]}</span>
                            <span className="nc-note"><strong>#{bd.j + 1}:</strong> {dupRes.docs[bd.j]}</span>
                            <div className="nc-tokens">
                              {bd.shared.map((t) => <span key={`s-${t}`} className="nc-tok" style={{ background: 'var(--tm-ok-soft)', borderColor: 'var(--tm-ok)' }}>{t}</span>)}
                              {bd.onlyA.slice(0, 6).map((t) => <span key={`a-${t}`} className="nc-tok" style={{ opacity: 0.7 }}>{t} <small>A</small></span>)}
                              {bd.onlyB.slice(0, 6).map((t) => <span key={`b-${t}`} className="nc-tok" style={{ opacity: 0.7 }}>{t} <small>B</small></span>)}
                            </div>
                          </div>
                        );
                      })()}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, maxHeight: 150, overflowY: 'auto' }}>
                        {dupRes.pairs.length === 0 ? <p className="nc-note">No pairs above {dupThr.toFixed(2)} — lower the slider to see near-matches.</p> : dupRes.pairs.map((p, i) => (
                          <button
                            key={i}
                            type="button"
                            className="nc-pair"
                            style={{ textAlign: 'left', cursor: 'pointer' }}
                            onClick={() => setSelectedPair({ i: p.i, j: p.j })}
                          >
                            <strong>#{p.i + 1} ↔ #{p.j + 1} ({Math.round(p.score * 100)}%)</strong>
                            <span className="nc-note">{p.textA}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </section>
            </div>
          </>
        )}

        {/* ── KEYWORDS (Animated TextRank Flow + Dynamic Pill Sizing + Doc Highlight) ── */}
        {task === 'keywords' && kwRes && (() => {
          const iterSnap = kwIterIdx !== null ? kwRes.iterations[kwIterIdx] : null;
          const scoreOf = (term: string, fallback: number) => iterSnap?.find((x) => x.term === term)?.score ?? fallback;
          return (
            <>
              <div className="nc-tm-left">
                <article ref={regLeft('kw')} className="tm-card tm-class-card">
                  <div className="tm-class-head">
                    <h3>Document</h3>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="tm-samples-label">{kwMethod}</span>
                      <button type="button" className="tm-mini-link" onClick={() => { setKwDoc(DEFAULT_KW); setKwIterIdx(null); }}>Reset</button>
                    </div>
                  </div>
                  <div className="tm-class-body">
                    <textarea className="nc-area" style={{ minHeight: 140 }} value={kwDoc} onChange={(e) => { setKwDoc(e.target.value); setKwIterIdx(null); }} />
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <button type="button" className="tm-btn-soft" style={{ flex: 1, opacity: kwMethod === 'textrank' ? 1 : 0.55 }} onClick={() => { setKwMethod('textrank'); setKwIterIdx(null); }}>TextRank</button>
                      <button type="button" className="tm-btn-soft" style={{ flex: 1, opacity: kwMethod === 'tfidf' ? 1 : 0.55 }} onClick={() => { setKwMethod('tfidf'); setKwIterIdx(null); }}>TF-IDF</button>
                    </div>
                    <div className="nc-doc-preview" aria-label="Highlighted document preview">
                      {kwDoc.split(/(\s+)/).map((tok, idx) => {
                        const clean = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
                        const isHi = activeKw ? clean === activeKw : kwRes.terms.slice(0, 3).some((t) => t.term === clean);
                        return isHi ? <mark key={idx}>{tok}</mark> : <React.Fragment key={idx}>{tok}</React.Fragment>;
                      })}
                    </div>
                  </div>
                </article>
              </div>
              <div className="nc-tm-mid">
                <section className="tm-card tm-train-card" ref={trainCardRef}>
                  <div className="tm-train-top">
                    <h3>Term Graph</h3>
                    <button type="button" className="tm-btn-train" onClick={playKwAnim}>▶ Animate Ranking</button>
                    <p className="nc-note">
                      {kwIterIdx !== null
                        ? `Power-iteration ${kwIterIdx + 1}/${kwRes.iterations.length} — score flows along co-occurrence edges.`
                        : 'Window-3 co-occurrence graph. Hover any node to highlight in document.'}
                    </p>
                    <svg viewBox="0 0 264 218" width="100%" height="218" style={{ background: 'var(--tm-surface-2)', borderRadius: 8, border: '1px solid var(--tm-line)' }}>
                      {(() => {
                        const pos = new Map<string, { x: number; y: number }>();
                        kwRes.terms.forEach((t, i) => {
                          const ang = (i / Math.max(1, kwRes.terms.length)) * Math.PI * 2 - Math.PI / 2;
                          pos.set(t.term, { x: 132 + Math.cos(ang) * 86, y: 109 + Math.sin(ang) * 76 });
                        });
                        return (
                          <>
                            {kwRes.edges.map((e, i) => {
                              const a = pos.get(e.a), b = pos.get(e.b);
                              if (!a || !b) return null;
                              const hi = activeKw === e.a || activeKw === e.b;
                              return (
                                <g key={i}>
                                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--tm-accent)" strokeOpacity={hi ? 0.9 : 0.3} strokeWidth={Math.min(3.2, 0.8 + e.weight * 0.9)} />
                                  {kwIterIdx !== null && (
                                    <circle r="2.2" fill="var(--tm-accent)">
                                      <animateMotion dur="0.9s" repeatCount="indefinite" path={`M ${a.x} ${a.y} L ${b.x} ${b.y}`} />
                                    </circle>
                                  )}
                                </g>
                              );
                            })}
                            {kwRes.terms.map((t) => {
                              const p = pos.get(t.term)!;
                              const sc = scoreOf(t.term, t.score);
                              const pillW = Math.max(54, t.term.length * 6.8 + 18);
                              return (
                                <g
                                  key={t.term}
                                  style={{ cursor: 'pointer' }}
                                  onMouseEnter={() => setActiveKw(t.term)}
                                  onMouseLeave={() => setActiveKw(null)}
                                >
                                  <rect
                                    x={p.x - pillW / 2} y={p.y - 12} width={pillW} height={24} rx={12}
                                    fill={activeKw === t.term ? 'var(--tm-tint)' : 'var(--tm-surface)'}
                                    stroke="var(--tm-accent)" strokeWidth={1.1 + sc * 1.4}
                                    style={{ transition: 'all 220ms ease' }}
                                  />
                                  <text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="9.8" fontWeight="600" fill="var(--tm-fg)" fontFamily="monospace">{t.term}</text>
                                </g>
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                  {renderCardFooter()}
                </section>
              </div>
              <div className="nc-tm-right">
                <section className="tm-card tm-preview-card" ref={previewCardRef}>
                  <div className="tm-preview-head"><h3>Ranked Phrases</h3></div>
                  <div className="tm-preview-body">
                    <div className="nc-probs">
                      {kwRes.terms.map((t) => {
                        const sc = scoreOf(t.term, t.score);
                        return (
                          <div
                            key={t.term}
                            onMouseEnter={() => setActiveKw(t.term)}
                            onMouseLeave={() => setActiveKw(null)}
                            style={{ cursor: 'pointer', opacity: activeKw && activeKw !== t.term ? 0.55 : 1 }}
                          >
                            <div className="nc-prob-lbl">
                              <span>{t.term} <small style={{ opacity: 0.7 }}>({t.count}× · deg {kwRes.degrees[t.term] ?? 0})</small></span>
                              <b className="mono">{sc.toFixed(2)}</b>
                            </div>
                            <div className="nc-prob-trk"><i style={{ width: `${Math.round(sc * 100)}%`, background: 'var(--tm-accent)' }} /></div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              </div>
            </>
          );
        })()}

        {/* ── SEMANTIC SEARCH (Live Local Hybrid Vector Engine — 0 MB Offline) ── */}
        {task === 'semantic' && (
          <>
            <div className="nc-tm-left">
              <article ref={regLeft('sem')} className="tm-card tm-class-card">
                <div className="tm-class-head">
                  <h3>Search Corpus</h3>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="tm-samples-label">{corpusText.split('\n').filter((l) => l.trim()).length} docs</span>
                    <button type="button" className="tm-mini-link" onClick={() => setCorpusText(DEFAULT_CORPUS.join('\n'))}>Reset</button>
                  </div>
                </div>
                <div className="tm-class-body"><textarea className="nc-area" style={{ minHeight: 240 }} value={corpusText} onChange={(e) => setCorpusText(e.target.value)} /></div>
              </article>
            </div>
            <div className="nc-tm-mid">
              <section className="tm-card tm-train-card" ref={trainCardRef}>
                <div className="tm-train-top">
                  <h3>Semantic Query</h3>
                  <input
                    className="nc-field"
                    value={semQuery}
                    onChange={(e) => setSemQuery(e.target.value)}
                    placeholder="e.g. refund billing charge"
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {['export freezes', 'refund invoice', 'dark shortcut', 'app bug'].map((preset) => (
                      <button key={preset} type="button" className="tm-mini-link" onClick={() => setSemQuery(preset)}>{preset}</button>
                    ))}
                  </div>
                  <p className="nc-note">Hybrid offline vector search (stemming + concept recall + TF-IDF cosine, 0 MB download).</p>
                </div>
                {renderCardFooter()}
              </section>
            </div>
            <div className="nc-tm-right">
              <section className="tm-card tm-preview-card" ref={previewCardRef}>
                <div className="tm-preview-head"><h3>Ranked Matches</h3></div>
                <div className="tm-preview-body" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
                  {semHits.length === 0 ? (
                    <p className="nc-note">Type a query on the left to rank matching sentences.</p>
                  ) : semHits.slice(0, 8).map((h) => (
                    <div key={h.idx} className="nc-pair">
                      <div className="nc-prob-lbl" style={{ marginBottom: 2 }}>
                        <strong>#{h.idx + 1}</strong>
                        <b className="mono">{Math.round(h.score * 100)}%</b>
                      </div>
                      <div className="nc-prob-trk"><i style={{ width: `${Math.round(h.score * 100)}%`, background: h.score >= 0.35 ? '#10b981' : 'var(--tm-accent)' }} /></div>
                      <span className="nc-note" style={{ color: 'var(--tm-fg)' }}>{h.text}</span>
                      {(h.matchedTerms.length > 0 || h.matchedConcepts.length > 0) && (
                        <div className="nc-tokens">
                          {h.matchedTerms.map((t) => <span key={`mt-${t}`} className="nc-tok" style={{ background: 'rgba(16,185,129,0.16)', borderColor: 'rgba(16,185,129,0.45)' }}>{t}</span>)}
                          {h.matchedConcepts.map((c) => <span key={`mc-${c}`} className="nc-tok" style={{ background: 'var(--tm-tint)', borderColor: 'var(--tm-accent)' }}>≈ {c}</span>)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
      </div>
    </div>
    <NlpCvHoodDrawer open={hoodOpen} onClose={() => setHoodOpen(false)} {...hoodData} />
    </div>
  );
};
