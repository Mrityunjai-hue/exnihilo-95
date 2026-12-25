/**
 * src/components/Studio/ml/CvProView.tsx — Native Teachable Machine CV Pro Workspace
 *
 * All 4 tabs run 100% locally (0 MB downloads, zero dead buttons) with Webcam + Upload,
 * live preview testing, real step-by-step animations, scroll + drag-pan, and DOM-measured
 * sweeping cubic Bézier connector wires.
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  autoTuneCv,
  computeAnomalyScores,
  computeEdgeAndColorAnalysis,
  computeOcclusionSaliency,
  renderAugmentedDataUrl,
  runNmsWithTrace,
  type BoundingBox,
  type SaliencyResult,
} from '../../../engine/ml/cv/cvEngine';
import {
  extractFeaturesFromImageData,
  loadFileToImageSample,
} from '../../../engine/ml/image/imageFeatures';
import {
  predictSingleVector,
  trainBaseline,
  trainDecisionTree,
  trainLinearOrLogistic,
  trainMlpNeuralNet,
} from '../../../engine/ml/tabular/models';
import { useCanvasDragPan } from '../../../hooks/useCanvasDragPan';
import type { SerializedModelWeights } from '../../../types/ml';
import { makeMlId } from '../../../utils/mlStorage';
import { NlpCvHoodDrawer, type HoodRaceItem } from './NlpCvHoodDrawer';
import { WebcamSnapPanel, type CapturedCamSample } from './WebcamSnapPanel';
import '../../../styles/nlp-cv-studio.css';

export interface CvProViewProps {
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

type CvTask = 'saliency' | 'similarity' | 'bbox' | 'edge';
type CvAlgoId = 'logistic' | 'mlp' | 'tree';

interface ImgItem {
  id: string;
  dataUrl: string;
  features: number[];
  name: string;
}

interface WireGeom {
  id: string;
  d: string;
}

const CamIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" />
  </svg>
);
const UploadIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 15V4m0 0-4 4m4-4 4 4" /><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);

const CV_COLORS = ['#E67701', '#1967D2', '#0D9488', '#7C3AED', '#DC2626', '#CA8A04'];

interface CvClassBucket {
  id: string;
  name: string;
  items: ImgItem[];
}

const DEMO_BOXES: BoundingBox[] = [
  { id: 'b1', label: 'object', x: 0.14, y: 0.2, w: 0.34, h: 0.48, score: 0.94 },
  { id: 'b2', label: 'object', x: 0.18, y: 0.24, w: 0.32, h: 0.46, score: 0.78 },
  { id: 'b3', label: 'object', x: 0.12, y: 0.18, w: 0.35, h: 0.45, score: 0.62 },
  { id: 'b4', label: 'cup', x: 0.62, y: 0.34, w: 0.24, h: 0.38, score: 0.89 },
  { id: 'b5', label: 'cup', x: 0.66, y: 0.36, w: 0.22, h: 0.36, score: 0.71 },
];

export const CvProView: React.FC<CvProViewProps> = ({ onNotice }) => {
  const { scrollRef, panning, panHandlers } = useCanvasDragPan<HTMLDivElement>();
  const [task, setTask] = useState<CvTask>('saliency');

  // Occlusion Saliency (dynamic multi-class — "+ Add a class" supported!)
  const [cvClasses, setCvClasses] = useState<CvClassBucket[]>([
    { id: 'c1', name: 'Class 1', items: [] },
    { id: 'c2', name: 'Class 2', items: [] },
  ]);
  const [camFor, setCamFor] = useState<string | null>(null);
  const [weights, setWeights] = useState<SerializedModelWeights | null>(null);
  const [trainedLabels, setTrainedLabels] = useState<string[]>([]);
  const [augPreviews, setAugPreviews] = useState<Array<{ label: string; url: string }>>([]);
  const [testUrl, setTestUrl] = useState<string | null>(null);
  const [testPred, setTestPred] = useState<{ probs: number[]; winIdx: number; label: string } | null>(null);
  const [saliency, setSaliency] = useState<SaliencyResult | null>(null);
  const [salSweepIdx, setSalSweepIdx] = useState<number | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatOpacity, setHeatOpacity] = useState(0.65);
  const [liveSalCam, setLiveSalCam] = useState(false);
  const [tuneNote, setTuneNote] = useState<string | null>(null);

  // Similarity & Defect
  const [refs, setRefs] = useState<ImgItem[]>([]);
  const [queries, setQueries] = useState<ImgItem[]>([]);
  const [anomThr, setAnomThr] = useState(0.78);
  const [liveSimCam, setLiveSimCam] = useState(false);
  const [liveSimScore, setLiveSimScore] = useState<number | null>(null);

  // BBox & NMS Lab
  const [bboxImg, setBboxImg] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<BoundingBox[]>(DEMO_BOXES);
  const [drawLabel, setDrawLabel] = useState<'object' | 'cup' | 'person'>('object');
  const [confThr, setConfThr] = useState(0.5);
  const [iouThr, setIouThr] = useState(0.45);
  const [showRaw, setShowRaw] = useState(false);
  const [nmsStepIdx, setNmsStepIdx] = useState<number | null>(null);
  const [boxModelNote, setBoxModelNote] = useState<string | null>(null);
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);
  const bboxStageRef = useRef<HTMLDivElement>(null);

  // Edge & Color Vision (Real offline 0 MB live computer vision!)
  const [edgeThr, setEdgeThr] = useState(55);
  const [edgeDetector, setEdgeDetector] = useState<'sobel' | 'roberts'>('sobel');
  const [paletteCount, setPaletteCount] = useState(5);
  const [edgeLiveCam, setEdgeLiveCam] = useState(false);
  const [edgeSrcUrl, setEdgeSrcUrl] = useState<string | null>(null);
  const [edgeOutUrl, setEdgeOutUrl] = useState<string | null>(null);
  const [edgeStats, setEdgeStats] = useState<{ density: number; ink: number; bright: number; palette: Array<{ hex: string; pct: number }> } | null>(null);

  // Native Advanced accordion + Under the hood drawer + Algorithm selection & Model Race
  const [advOpen, setAdvOpen] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [cvAlgo, setCvAlgo] = useState<CvAlgoId>('logistic');
  const [cvEpochs, setCvEpochs] = useState(80);
  const [cvL2, setCvL2] = useState(0.02);
  const [salGrid, setSalGrid] = useState<4 | 6 | 8>(6);
  const [simMetric, setSimMetric] = useState<'cosine' | 'euclidean'>('cosine');
  const [boxAlgo, setBoxAlgo] = useState<'logistic' | 'tree'>('logistic');
  const [cvRace, setCvRace] = useState<HoodRaceItem[]>([]);
  const [cvLossHist, setCvLossHist] = useState<Array<{ epoch: number; loss: number }>>([]);
  const [cvAcc, setCvAcc] = useState<number | null>(null);
  const [cvConf, setCvConf] = useState<number[][] | undefined>(undefined);

  const sweepTimerRef = useRef<number | null>(null);
  const stopSweep = () => {
    if (sweepTimerRef.current !== null) {
      window.clearInterval(sweepTimerRef.current);
      sweepTimerRef.current = null;
    }
  };
  useEffect(() => () => stopSweep(), []);

  // Exact DOM-measured cubic Bézier connector wires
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
    if (!stage || !train || !preview) { setWires([]); return; }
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
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(recomputeWires) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', recomputeWires);
    return () => { ro?.disconnect(); window.removeEventListener('resize', recomputeWires); };
  }, [task, cvClasses, camFor, augPreviews.length, refs.length, queries.length, testUrl, liveSalCam, liveSimCam, edgeLiveCam, edgeOutUrl, recomputeWires]);

  const regLeft = (id: string) => (el: HTMLElement | null) => {
    if (el) leftCardRefs.current[id] = el;
    else delete leftCardRefs.current[id];
  };

  const switchTask = (next: CvTask) => {
    stopSweep();
    leftCardRefs.current = {};
    setCamFor(null);
    setLiveSalCam(false);
    setLiveSimCam(false);
    setEdgeLiveCam(false);
    setNmsStepIdx(null);
    setSalSweepIdx(null);
    setTask(next);
  };

  const updateAugFrom = (dataUrl: string) => {
    const img = new Image();
    img.onload = () => {
      setAugPreviews([
        { label: 'Original', url: renderAugmentedDataUrl(img, {}) },
        { label: 'Flip', url: renderAugmentedDataUrl(img, { flipX: true }) },
        { label: 'Rotate +12°', url: renderAugmentedDataUrl(img, { rotateDeg: 12 }) },
        { label: 'Bright +16%', url: renderAugmentedDataUrl(img, { brightness: 0.16, contrast: 1.08 }) },
      ]);
    };
    img.src = dataUrl;
  };

  const addCamSample = (target: string, sample: CapturedCamSample) => {
    if (target === 'bbox') {
      setBboxImg(sample.dataUrl);
      setCamFor(null);
      onNotice('Captured frame into BBox canvas — drag to draw boxes!', 'success');
      return;
    }
    const item: ImgItem = { id: makeMlId('cam'), dataUrl: sample.dataUrl, features: sample.features, name: `cam_${Date.now() % 10000}.jpg` };
    if (target === 'ref') { setRefs((p) => [...p, item]); return; }
    if (target === 'q') { setQueries((p) => [...p, item]); return; }
    setCvClasses((prev) => prev.map((c, idx) => {
      if (c.id !== target) return c;
      if (idx === 0 && c.items.length === 0) updateAugFrom(item.dataUrl);
      return { ...c, items: [...c.items, item] };
    }));
  };

  const loadFiles = async (files: FileList | null, target: string) => {
    if (!files?.length) return;
    const loaded: ImgItem[] = [];
    for (const f of Array.from(files).slice(0, 20)) {
      if (!f.type.startsWith('image/')) continue;
      const s = await loadFileToImageSample(f);
      loaded.push({ id: makeMlId('img'), dataUrl: s.dataUrl, features: s.features, name: f.name });
    }
    if (!loaded.length) return;
    if (target === 'ref') setRefs((p) => [...p, ...loaded]);
    else if (target === 'q') setQueries((p) => [...p, ...loaded]);
    else {
      setCvClasses((prev) => prev.map((c, idx) => {
        if (c.id !== target) return c;
        if (idx === 0 && loaded[0]) updateAugFrom(loaded[0].dataUrl);
        return { ...c, items: [...c.items, ...loaded] };
      }));
    }
    onNotice(`Added ${loaded.length} image${loaded.length === 1 ? '' : 's'}.`, 'success');
  };

  const scoreRgbaForClass = (rgba: Uint8ClampedArray, size: number, mdl: SerializedModelWeights, classIdx: number) => {
    const feats = extractFeaturesFromImageData(rgba, size);
    const p = predictSingleVector(mdl, feats);
    return p.probs?.[classIdx] ?? (p.value === classIdx ? 1 : 0);
  };

  const activeCvClasses = cvClasses.filter((c) => c.items.length > 0);
  const totalImgs = cvClasses.reduce((s, c) => s + c.items.length, 0);

  const trainSaliencyModel = async () => {
    const valid = cvClasses.filter((c) => c.items.length >= 2);
    if (valid.length < 2) {
      onNotice('Capture or upload at least 2 images in at least 2 classes first.', 'neutral');
      return;
    }
    const K = valid.length;
    const X: Float64Array[] = [];
    const y: number[] = [];
    valid.forEach((cls, ci) => {
      cls.items.forEach((it) => { X.push(Float64Array.from(it.features)); y.push(ci); });
    });
    const evalAcc = (mdl: SerializedModelWeights) => {
      let ok = 0;
      const cm = Array.from({ length: K }, () => new Array<number>(K).fill(0));
      X.forEach((xi, idx) => {
        const pred = Math.max(0, Math.min(K - 1, Math.round(predictSingleVector(mdl, xi).value)));
        cm[y[idx]][pred]++;
        if (pred === y[idx]) ok++;
      });
      return { acc: ok / Math.max(1, X.length), cm };
    };
    const featNames = Array.from({ length: X[0]?.length ?? 72 }, (_, i) => `px_${i}`);
    const logRes = trainLinearOrLogistic(X, y, X, y, 'classification', K, { epochs: cvEpochs, lr: 0.15, l2: cvL2 });
    const treeW = trainDecisionTree(X, y, featNames, 'classification', K, 4);
    const mlpRes = await trainMlpNeuralNet(X, y, X, y, 'classification', K, { epochs: Math.max(25, Math.min(80, cvEpochs)), learningRate: 0.012, batchSize: 8, hiddenLayers: [6, 4], activation: 'tanh', l2Lambda: cvL2, seed: 42 });
    const baseW = trainBaseline(y, 'classification', K);

    const logEv = evalAcc(logRes.weights);
    const treeEv = evalAcc(treeW);
    const mlpEv = evalAcc(mlpRes.weights);
    const baseEv = evalAcc(baseW);

    const entries = [
      { id: 'logistic', label: 'Linear / Logistic', score: logEv.acc, cm: logEv.cm, mdl: logRes.weights },
      { id: 'mlp', label: 'Neural Network (MLP)', score: mlpEv.acc, cm: mlpEv.cm, mdl: mlpRes.weights },
      { id: 'tree', label: 'Decision Tree', score: treeEv.acc, cm: treeEv.cm, mdl: treeW },
    ];
    const best = [...entries].sort((a, b) => b.score - a.score)[0];
    setCvRace([
      ...entries.map((e) => ({ id: e.id, label: e.label, score: e.score, subLabel: `${(e.score * 100).toFixed(0)}%`, winner: e.id === best.id, active: e.id === cvAlgo })),
      { id: 'baseline', label: 'Majority Baseline', score: baseEv.acc, subLabel: `${(baseEv.acc * 100).toFixed(0)}%`, winner: false, active: false },
    ]);
    const picked = entries.find((e) => e.id === cvAlgo) ?? entries[0];
    setWeights(picked.mdl);
    setTrainedLabels(valid.map((c) => c.name));
    setCvAcc(picked.score);
    setCvConf(picked.cm);
    setCvLossHist((cvAlgo === 'mlp' ? mlpRes.history : logRes.history).map((h) => ({ epoch: h.epoch, loss: h.trainLoss })));
    const t = autoTuneCv(totalImgs);
    setTuneNote(t.rationale);
    onNotice(`Trained ${picked.label} on ${K} classes (${(picked.score * 100).toFixed(0)}% fit) — race winner: ${best.label}.`, 'success');
  };

  const runSaliencyOnUrl = (dataUrl: string) => {
    if (!weights) { onNotice('Train your classes first.', 'neutral'); return; }
    setTestUrl(dataUrl);
    const labels = trainedLabels.length >= 2 ? trainedLabels : activeCvClasses.map((c) => c.name);
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 64;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      const feats = extractFeaturesFromImageData(data, 64);
      const pred = predictSingleVector(weights, feats);
      const probs = pred.probs ?? labels.map((_, i) => (i === Math.round(pred.value) ? 1 : 0));
      const winIdx = probs.indexOf(Math.max(...probs));
      const sal = computeOcclusionSaliency(data, 64, 64, (masked) => scoreRgbaForClass(masked, 64, weights, winIdx), salGrid);
      setTestPred({ probs, winIdx, label: labels[winIdx] ?? `Class ${winIdx + 1}` });
      setSaliency(sal);
      stopSweep();
      let idx = 0;
      setSalSweepIdx(0);
      sweepTimerRef.current = window.setInterval(() => {
        idx++;
        if (idx >= sal.drops.length) { stopSweep(); setSalSweepIdx(null); }
        else setSalSweepIdx(idx);
      }, 55);
      onNotice(`Real Occlusion Heatmap computed (max prob drop ${(sal.maxDrop * 100).toFixed(1)}%).`, 'success');
    };
    img.src = dataUrl;
  };

  const anomaly = useMemo(() => {
    if (!refs.length) return null;
    return computeAnomalyScores(refs.map((r) => r.features), queries.map((q) => q.features), simMetric);
  }, [refs, queries, simMetric]);

  const nmsTrace = useMemo(() => runNmsWithTrace(boxes, iouThr, confThr), [boxes, iouThr, confThr]);
  const displayBoxes = showRaw ? boxes.filter((b) => b.score >= confThr) : nmsTrace.kept;

  const playNmsSweep = () => {
    if (!nmsTrace.steps.length) return;
    stopSweep();
    let idx = 0;
    setNmsStepIdx(0);
    sweepTimerRef.current = window.setInterval(() => {
      idx++;
      if (idx >= nmsTrace.steps.length) stopSweep();
      else setNmsStepIdx(idx);
    }, 620);
  };

  const trainBoxCropModel = () => {
    if (!bboxImg || boxes.length < 1) {
      onNotice('Capture/upload an image and draw at least 1 box first.', 'neutral');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const samplePatch = (x: number, y: number, w: number, h: number) => {
        const cv = document.createElement('canvas');
        cv.width = 64; cv.height = 64;
        const ctx = cv.getContext('2d');
        if (!ctx) return new Array<number>(72).fill(0);
        ctx.drawImage(img, x * img.naturalWidth, y * img.naturalHeight, Math.max(8, w * img.naturalWidth), Math.max(8, h * img.naturalHeight), 0, 0, 64, 64);
        return extractFeaturesFromImageData(ctx.getImageData(0, 0, 64, 64).data, 64);
      };
      const pos = boxes.map((b) => Float64Array.from(samplePatch(b.x, b.y, b.w, b.h)));
      const bg = [
        Float64Array.from(samplePatch(0.0, 0.0, 0.25, 0.25)),
        Float64Array.from(samplePatch(0.75, 0.0, 0.25, 0.25)),
        Float64Array.from(samplePatch(0.0, 0.75, 0.25, 0.25)),
      ];
      const X = [...pos, ...bg];
      const y = [...pos.map(() => 0), ...bg.map(() => 1)];
      const featNames = Array.from({ length: X[0]?.length ?? 72 }, (_, i) => `px_${i}`);
      const modelW = boxAlgo === 'tree'
        ? trainDecisionTree(X, y, featNames, 'classification', 2, 3)
        : trainLinearOrLogistic(X, y, X, y, 'classification', 2, { epochs: 60, lr: 0.15, l2: 0.02 }).weights;
      const scored = boxes.map((b, i) => {
        const pr = predictSingleVector(modelW, Array.from(pos[i]));
        return { ...b, score: Math.round((pr.probs?.[0] ?? 0.5) * 100) / 100 };
      });
      setBoxes(scored);
      setBoxModelNote(`Trained ${boxAlgo === 'tree' ? 'Decision Tree' : 'Linear / Logistic'} crop scorer (${pos.length} box vs 3 bg patches).`);
      onNotice('Updated box confidence scores from real trained crop model!', 'success');
    };
    img.src = bboxImg;
  };

  const runEdgeAnalysis = useCallback((source: HTMLImageElement | HTMLVideoElement, flipX = false) => {
    const size = 128;
    const cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const sw = (source as HTMLVideoElement).videoWidth || (source as HTMLImageElement).naturalWidth || size;
    const sh = (source as HTMLVideoElement).videoHeight || (source as HTMLImageElement).naturalHeight || size;
    const side = Math.min(sw, sh);
    ctx.save();
    if (flipX) { ctx.translate(size, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, size, size);
    ctx.restore();
    const imgData = ctx.getImageData(0, 0, size, size);
    const res = computeEdgeAndColorAnalysis(imgData.data, size, size, edgeThr, edgeDetector, paletteCount);
    const outData = new ImageData(new Uint8ClampedArray(res.edgeRgba), size, size);
    ctx.putImageData(outData, 0, 0);
    setEdgeOutUrl(cv.toDataURL('image/png'));
    setEdgeStats({ density: res.edgeDensity, ink: res.inkRatio, bright: res.brightness, palette: res.palette });
  }, [edgeThr, edgeDetector, paletteCount]);

  useEffect(() => {
    if (!edgeSrcUrl || edgeLiveCam) return;
    const img = new Image();
    img.onload = () => runEdgeAnalysis(img, false);
    img.src = edgeSrcUrl;
  }, [edgeSrcUrl, edgeThr, edgeLiveCam, runEdgeAnalysis]);

  const cvRec =
    task === 'saliency'
      ? totalImgs >= 24
        ? { id: 'mlp', label: 'Neural Network (MLP)', why: '24+ images gives enough diversity for non-linear hidden layers to learn lighting & shape.' }
        : { id: 'logistic', label: 'Linear / Logistic', why: 'Small image set (<24) — L2 Logistic generalizes faster without memorizing noise.' }
      : task === 'similarity'
      ? { id: 'cosine', label: 'Cosine Centroid', why: 'Scale & brightness invariant against lighting shifts compared to raw Euclidean distance.' }
      : task === 'bbox'
      ? { id: 'logistic', label: 'Linear / Logistic', why: 'Fastest calibrated confidence scorer when only a few box crops are drawn.' }
      : { id: 'sobel', label: 'Sobel 3×3', why: 'Less sensitive to webcam sensor noise than Roberts 2×2 while running at live speed.' };

  const renderCvFooter = () => (
    <>
      <div className="tm-adv-wrap">
        <button
          type="button"
          className={`tm-adv-toggle ${advOpen ? 'is-open' : ''}`}
          data-testid="cv-adv-toggle"
          onClick={() => setAdvOpen((v) => !v)}
        >
          <span>Advanced</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d={advOpen ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
          </svg>
        </button>
        {advOpen && (
          <div className="tm-adv-body" data-testid="cv-adv-panel">
            {task === 'saliency' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span style={{ justifyContent: 'space-between', width: '100%' }}><span>Architecture</span><em className="tm-algo-rec">★ {cvRec.id}</em></span>
                  <select value={cvAlgo} onChange={(e) => setCvAlgo(e.target.value as CvAlgoId)} data-testid="cv-algo-select">
                    <option value="logistic">Linear / Logistic{cvRec.id === 'logistic' ? ' ★' : ''}</option>
                    <option value="mlp">Neural Network (MLP){cvRec.id === 'mlp' ? ' ★' : ''}</option>
                    <option value="tree">Decision Tree</option>
                  </select>
                </div>
                <p className="tm-algo-note">{cvRec.why}</p>
                <div className="tm-adv-row">
                  <span>Patch Grid</span>
                  <select value={salGrid} onChange={(e) => setSalGrid(Number(e.target.value) as 4 | 6 | 8)}>
                    <option value={4}>4×4 fast</option>
                    <option value={6}>6×6 grid</option>
                    <option value={8}>8×8 fine</option>
                  </select>
                </div>
                <div className="tm-adv-row"><span>Epochs</span><input type="number" min={20} max={200} step={10} value={cvEpochs} onChange={(e) => setCvEpochs(Number(e.target.value) || 80)} /></div>
                <div className="tm-adv-row"><span>L2 Reg</span><input type="number" min={0.001} max={0.1} step={0.005} value={cvL2} onChange={(e) => setCvL2(Number(e.target.value) || 0.02)} /></div>
              </>
            )}
            {task === 'similarity' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span>Distance Metric</span>
                  <select value={simMetric} onChange={(e) => setSimMetric(e.target.value as 'cosine' | 'euclidean')}>
                    <option value="cosine">Cosine Centroid ★</option>
                    <option value="euclidean">Euclidean L2 Distance</option>
                  </select>
                </div>
                <p className="tm-algo-note">{cvRec.why}</p>
              </>
            )}
            {task === 'bbox' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span>Box Scorer Algorithm</span>
                  <select value={boxAlgo} onChange={(e) => setBoxAlgo(e.target.value as 'logistic' | 'tree')}>
                    <option value="logistic">Linear / Logistic ★</option>
                    <option value="tree">Decision Tree</option>
                  </select>
                </div>
                <p className="tm-algo-note">{cvRec.why}</p>
              </>
            )}
            {task === 'edge' && (
              <>
                <div className="tm-adv-row is-stacked">
                  <span>Edge Operator</span>
                  <select value={edgeDetector} onChange={(e) => setEdgeDetector(e.target.value as 'sobel' | 'roberts')}>
                    <option value="sobel">Sobel 3×3 ★</option>
                    <option value="roberts">Roberts 2×2 (fast)</option>
                  </select>
                </div>
                <div className="tm-adv-row"><span>Palette Colors</span><input type="number" min={3} max={8} value={paletteCount} onChange={(e) => setPaletteCount(Number(e.target.value) || 5)} /></div>
                <p className="tm-algo-note">{cvRec.why}</p>
              </>
            )}
            <button
              type="button"
              className="tm-adv-reset"
              onClick={() => {
                setCvAlgo('logistic'); setCvEpochs(80); setCvL2(0.02); setSalGrid(6); setSimMetric('cosine'); setBoxAlgo('logistic'); setEdgeDetector('sobel'); setPaletteCount(5);
              }}
            >
              ↺ Reset Defaults
            </button>
          </div>
        )}
      </div>
      <button type="button" className="tm-hood-btn" data-testid="cv-hood-btn" onClick={() => setHoodOpen((v) => !v)}>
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
      data-testid="cv-pro-view"
      {...panHandlers}
    >
      <div className="nc-scroll-inner">
        <div className="nc-bar-wrap">
          <div className="nc-task-dock" role="tablist" aria-label="CV Pro tasks">
            <button type="button" role="tab" aria-selected={task === 'saliency'} className={`nc-tab ${task === 'saliency' ? 'is-on' : ''}`} data-testid="cv-task-saliency" onClick={() => switchTask('saliency')}>Occlusion Saliency</button>
            <button type="button" role="tab" aria-selected={task === 'similarity'} className={`nc-tab ${task === 'similarity' ? 'is-on' : ''}`} data-testid="cv-task-similarity" onClick={() => switchTask('similarity')}>Similarity &amp; Defect</button>
            <button type="button" role="tab" aria-selected={task === 'bbox'} className={`nc-tab ${task === 'bbox' ? 'is-on' : ''}`} data-testid="cv-task-bbox" onClick={() => switchTask('bbox')}>BBox &amp; NMS Lab</button>
            <button type="button" role="tab" aria-selected={task === 'edge'} className={`nc-tab ${task === 'edge' ? 'is-on' : ''}`} data-testid="cv-task-edge" onClick={() => switchTask('edge')}>Edge &amp; Color</button>
          </div>
        </div>

        <div className="nc-tm-stage" ref={stageRef}>
          <svg className="tm-svg-connectors" width={stageSize.w} height={stageSize.h} aria-hidden="true">
            {wires.map((w) => <path key={w.id} d={w.d} fill="none" stroke="var(--tm-wire)" strokeWidth="2" />)}
          </svg>

          {/* ── 1. OCCLUSION SALIENCY (Webcam + Upload + Live Test + Sweep Animation) ── */}
          {task === 'saliency' && (
            <>
              <div className="nc-tm-left">
                {cvClasses.map((cls) => (
                  <article key={cls.id} ref={regLeft(cls.id)} className="tm-card tm-class-card">
                    <div className="tm-class-head">
                      <input
                        className="nc-title-input"
                        aria-label="Class name"
                        value={cls.name}
                        onChange={(e) => setCvClasses((p) => p.map((x) => (x.id === cls.id ? { ...x, name: e.target.value } : x)))}
                      />
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="tm-samples-label">{cls.items.length} images</span>
                        {cls.items.length > 0 && (
                          <button
                            type="button"
                            className="tm-mini-link"
                            aria-label={`Clear ${cls.name} images`}
                            onClick={() => {
                              setCvClasses((p) => p.map((x) => (x.id === cls.id ? { ...x, items: [] } : x)));
                              setWeights(null);
                              setTestPred(null);
                            }}
                          >
                            Clear
                          </button>
                        )}
                        {cvClasses.length > 2 && (
                          <button
                            type="button"
                            className="tm-icon-btn"
                            aria-label={`Delete ${cls.name}`}
                            style={{ width: 22, height: 22, fontSize: 15 }}
                            onClick={() => {
                              delete leftCardRefs.current[cls.id];
                              setCvClasses((p) => p.filter((x) => x.id !== cls.id));
                              setWeights(null);
                              setTrainedLabels([]);
                              setTestPred(null);
                              setSaliency(null);
                              setCvRace([]);
                              setCvAcc(null);
                            }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="tm-class-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {cls.items.length > 0 && (
                        <div className="nc-thumb-grid">
                          {cls.items.map((it) => (
                            <div key={it.id} className="nc-thumb">
                              <img src={it.dataUrl} alt={it.name} />
                              <button type="button" onClick={() => setCvClasses((p) => p.map((x) => (x.id === cls.id ? { ...x, items: x.items.filter((y) => y.id !== it.id) } : x)))}>×</button>
                            </div>
                          ))}
                        </div>
                      )}
                      {camFor === cls.id ? (
                        <WebcamSnapPanel
                          label={`${cls.name} Camera`}
                          onCapture={(s) => addCamSample(cls.id, s)}
                          onClose={() => setCamFor(null)}
                        />
                      ) : (
                        <>
                          <span className="tm-samples-label">Add Image Samples:</span>
                          <div className="nc-tile-pair">
                            <button type="button" className="tm-source-tile" onClick={() => setCamFor(cls.id)}>
                              <CamIcon />
                              <span>Webcam</span>
                            </button>
                            <label className="tm-source-tile" style={{ cursor: 'pointer' }}>
                              <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { void loadFiles(e.target.files, cls.id); e.target.value = ''; }} />
                              <UploadIcon />
                              <span>Upload</span>
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  </article>
                ))}
                <button
                  type="button"
                  className="tm-add-class"
                  data-testid="cv-add-class"
                  onClick={() => setCvClasses((p) => [...p, { id: makeMlId('cvc'), name: `Class ${p.length + 1}`, items: [] }])}
                >
                  + Add a class
                </button>
                {augPreviews.length > 0 && (
                  <article ref={regLeft('aug')} className="tm-card tm-class-card">
                    <div className="tm-class-head"><h3>Augmentation Preview</h3></div>
                    <div className="tm-class-body">
                      <div className="nc-aug-strip">{augPreviews.map((a) => <div key={a.label} className="nc-aug-item"><img src={a.url} alt={a.label} /><span>{a.label}</span></div>)}</div>
                    </div>
                  </article>
                )}
              </div>

              <div className="nc-tm-mid">
                <section className="tm-card tm-train-card" ref={trainCardRef}>
                  <div className="tm-train-top">
                    <h3>Training</h3>
                    <button type="button" className="tm-btn-train" onClick={() => void trainSaliencyModel()}>Train Model</button>
                    <button type="button" className="tm-btn-autotune" onClick={() => { const t = autoTuneCv(totalImgs); setTuneNote(t.rationale); onNotice(t.rationale, 'success'); }}>✦ Auto-Tune Parameters</button>
                    {tuneNote && <p className="tm-tune-note">{tuneNote}</p>}
                    {cvAcc !== null && <span className="tm-train-done">{(cvAcc * 100).toFixed(0)}% training fit ({cvAlgo})</span>}
                    <p className="nc-note">Masks each <code>{salGrid}×{salGrid}</code> patch with mean RGB to compute exact probability drop (animated sweep on test).</p>
                  </div>
                  {renderCvFooter()}
                </section>
              </div>

              <div className="nc-tm-right">
                <section className="tm-card tm-preview-card" ref={previewCardRef}>
                  <div className="tm-preview-head">
                    <h3>Preview</h3>
                    {testPred && <span className="tm-samples-label">{testPred.label} · {Math.round((testPred.probs[testPred.winIdx] ?? 0) * 100)}%</span>}
                  </div>
                  <div className="tm-preview-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="nc-tile-pair">
                      <button type="button" className={`tm-source-tile ${liveSalCam ? 'is-on' : ''}`} onClick={() => setLiveSalCam((v) => !v)}>
                        <CamIcon />
                        <span>{liveSalCam ? 'Stop Cam' : 'Live Cam'}</span>
                      </button>
                      <label className="tm-source-tile" style={{ cursor: 'pointer' }}>
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setLiveSalCam(false); void loadFileToImageSample(f).then((s) => runSaliencyOnUrl(s.dataUrl)); }} />
                        <UploadIcon />
                        <span>Upload</span>
                      </label>
                    </div>

                    {liveSalCam && (
                      <>
                        {!weights && <p className="nc-note" style={{ color: 'var(--tm-accent)' }}>Train your classes on the left to see live predictions (you can still snap a photo).</p>}
                        <WebcamSnapPanel
                          mode="live"
                          onLiveFrame={(s) => {
                            if (!weights) return;
                            const labels = trainedLabels.length >= 2 ? trainedLabels : activeCvClasses.map((c) => c.name);
                            const pr = predictSingleVector(weights, s.features);
                            const probs = pr.probs ?? labels.map((_, i) => (i === Math.round(pr.value) ? 1 : 0));
                            const winIdx = probs.indexOf(Math.max(...probs));
                            setTestPred({ probs, winIdx, label: labels[winIdx] ?? `Class ${winIdx + 1}` });
                          }}
                          onCapture={(s) => { setLiveSalCam(false); runSaliencyOnUrl(s.dataUrl); }}
                          onClose={() => setLiveSalCam(false)}
                        />
                      </>
                    )}

                    {testUrl && !liveSalCam && (
                      <div className="nc-cv-stage">
                        <img src={testUrl} alt="Saliency test" />
                        {showHeatmap && saliency && (
                          <div className="nc-sal-grid" style={{ gridTemplateColumns: `repeat(${saliency.gridSize}, 1fr)` }}>
                            {saliency.drops.map((d, i) => {
                              const scanning = salSweepIdx === i;
                              const done = salSweepIdx === null || i <= salSweepIdx;
                              return (
                                <div
                                  key={i}
                                  style={{
                                    background: scanning ? 'rgba(255,255,255,0.68)' : done ? `rgba(239, 68, 68, ${(d * heatOpacity).toFixed(2)})` : 'transparent',
                                    outline: scanning ? '2px solid #fff' : 'none',
                                  }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {testPred && (
                      <div className="tm-prob-list">
                        {(trainedLabels.length >= 2 ? trainedLabels : cvClasses.map((c) => c.name)).map((lbl, idx) => {
                          const pct = Math.round((testPred.probs[idx] ?? 0) * 100);
                          return (
                            <div key={`${lbl}-${idx}`} className={`tm-prob-row ${testPred.winIdx === idx ? 'is-win' : ''}`}>
                              <span>{lbl}</span>
                              <div className="tm-prob-track"><i style={{ width: `${pct}%`, background: CV_COLORS[idx % CV_COLORS.length] }} /></div>
                              <b>{pct}%</b>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {saliency && !liveSalCam && (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={showHeatmap} onChange={(e) => setShowHeatmap(e.target.checked)} /> Occlusion Heatmap</label>
                          <button type="button" className="tm-mini-link" onClick={() => { if (testUrl) runSaliencyOnUrl(testUrl); }}>Replay Sweep</button>
                        </div>
                        <input type="range" className="nc-range" min={0.15} max={0.9} step={0.05} value={heatOpacity} onChange={(e) => setHeatOpacity(Number(e.target.value))} />
                      </>
                    )}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* ── 2. SIMILARITY & DEFECT (Webcam + Upload + Live Defect Inspector) ── */}
          {task === 'similarity' && (
            <>
              <div className="nc-tm-left">
                <article ref={regLeft('ref')} className="tm-card tm-class-card">
                  <div className="tm-class-head">
                    <h3>Reference &quot;Good&quot;</h3>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="tm-samples-label">{refs.length} refs</span>
                      {(refs.length > 0 || queries.length > 0) && (
                        <button type="button" className="tm-mini-link" onClick={() => { setRefs([]); setQueries([]); setLiveSimScore(null); }}>Clear</button>
                      )}
                    </div>
                  </div>
                  <div className="tm-class-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {refs.length > 0 && <div className="nc-thumb-grid">{refs.map((r) => <div key={r.id} className="nc-thumb"><img src={r.dataUrl} alt={r.name} /><button type="button" onClick={() => setRefs((p) => p.filter((x) => x.id !== r.id))}>×</button></div>)}</div>}
                    {camFor === 'ref' ? (
                      <WebcamSnapPanel label="Capture Good Ref" onCapture={(s) => addCamSample('ref', s)} onClose={() => setCamFor(null)} />
                    ) : (
                      <div className="nc-tile-pair">
                        <button type="button" className="tm-source-tile" onClick={() => setCamFor('ref')}>
                          <CamIcon />
                          <span>Good Cam</span>
                        </button>
                        <label className="tm-source-tile" style={{ cursor: 'pointer' }}>
                          <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { void loadFiles(e.target.files, 'ref'); e.target.value = ''; }} />
                          <UploadIcon />
                          <span>Good Files</span>
                        </label>
                      </div>
                    )}
                    {camFor === 'q' ? (
                      <WebcamSnapPanel label="Capture Test Photo" onCapture={(s) => addCamSample('q', s)} onClose={() => setCamFor(null)} />
                    ) : (
                      <div className="nc-tile-pair">
                        <button type="button" className="tm-source-tile" onClick={() => setCamFor('q')}>
                          <CamIcon />
                          <span>Test Cam</span>
                        </button>
                        <label className="tm-source-tile" style={{ cursor: 'pointer' }}>
                          <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { void loadFiles(e.target.files, 'q'); e.target.value = ''; }} />
                          <UploadIcon />
                          <span>Test ({queries.length})</span>
                        </label>
                      </div>
                    )}
                  </div>
                </article>
              </div>
              <div className="nc-tm-mid">
                <section className="tm-card tm-train-card" ref={trainCardRef}>
                  <div className="tm-train-top">
                    <h3>Threshold</h3>
                    <div className="nc-prob-lbl"><span>Cutoff</span><b className="mono">{anomThr.toFixed(2)}</b></div>
                    <input type="range" className="nc-range" min={0.4} max={0.99} step={0.01} value={anomThr} onChange={(e) => setAnomThr(Number(e.target.value))} />
                    <button type="button" className="tm-btn-autotune" disabled={!anomaly} onClick={() => { if (!anomaly) return; setAnomThr(anomaly.suggestedThreshold); onNotice(`Auto-Threshold: ${anomaly.suggestedThreshold.toFixed(2)}`, 'success'); }}>✦ Auto-Threshold</button>
                    <p className="nc-note">Measures real {simMetric} similarity to the mean vector of all &quot;Good&quot; references.</p>
                  </div>
                  {renderCvFooter()}
                </section>
              </div>
              <div className="nc-tm-right">
                <section className="tm-card tm-preview-card" ref={previewCardRef}>
                  <div className="tm-preview-head">
                    <h3>Live Inspector</h3>
                    <button type="button" className="tm-mini-link" onClick={() => setLiveSimCam((v) => !v)}>{liveSimCam ? 'Stop Cam' : 'Live Cam'}</button>
                  </div>
                  <div className="tm-preview-body" style={{ display: 'flex', flexDirection: 'column', gap: 9, maxHeight: 420, overflowY: 'auto' }}>
                    {liveSimCam && (
                      <>
                        <WebcamSnapPanel
                          mode="live"
                          onLiveFrame={(s) => {
                            if (!refs.length) return;
                            const res = computeAnomalyScores(refs.map((r) => r.features), [s.features], simMetric);
                            setLiveSimScore(res.scores[0] ?? 0);
                          }}
                          onClose={() => setLiveSimCam(false)}
                        />
                        {liveSimScore !== null && (
                          <div className="nc-pair">
                            <div className="nc-prob-lbl">
                              <strong>Live Match: {(liveSimScore * 100).toFixed(0)}%</strong>
                              <strong style={{ color: liveSimScore >= anomThr ? '#10b981' : '#ef4444' }}>{liveSimScore >= anomThr ? 'PASS' : 'DEFECT'}</strong>
                            </div>
                            <div className="nc-prob-trk"><i style={{ width: `${Math.round(liveSimScore * 100)}%`, background: liveSimScore >= anomThr ? '#10b981' : '#ef4444' }} /></div>
                          </div>
                        )}
                      </>
                    )}
                    {!anomaly || queries.length === 0 ? <p className="nc-note">Add &quot;Good&quot; refs (webcam or upload) and either click Live Cam or add Test photos.</p> : queries.map((q, i) => ({ q, score: anomaly.scores[i] ?? 0 })).sort((a, b) => a.score - b.score).map(({ q, score }) => (
                      <div key={q.id} className="nc-pair" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><img src={q.dataUrl} alt={q.name} style={{ width: 34, height: 34, borderRadius: 5, objectFit: 'cover' }} /><span>{q.name} ({score.toFixed(2)})</span></div>
                        <strong style={{ color: score >= anomThr ? '#10b981' : '#ef4444' }}>{score >= anomThr ? 'PASS' : 'DEFECT'}</strong>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* ── 3. BBOX & NMS LAB (Webcam + Draw + Real NMS Sweep Animation + Train Crop Scorer) ── */}
          {task === 'bbox' && (
            <>
              <div className="nc-tm-left">
                <article ref={regLeft('bbox')} className="tm-card tm-class-card">
                  <div className="tm-class-head"><h3>Annotation Image</h3><span className="tm-samples-label">{boxes.length} boxes</span></div>
                  <div className="tm-class-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {camFor === 'bbox' ? (
                      <WebcamSnapPanel label="Snap Scene Photo" onCapture={(s) => addCamSample('bbox', s)} onClose={() => setCamFor(null)} />
                    ) : (
                      <div className="nc-tile-pair">
                        <button type="button" className="tm-source-tile" onClick={() => setCamFor('bbox')}>
                          <CamIcon />
                          <span>Webcam</span>
                        </button>
                        <label className="tm-source-tile" style={{ cursor: 'pointer' }}>
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const r = new FileReader(); r.onload = () => setBboxImg(String(r.result)); r.readAsDataURL(f); }} />
                          <UploadIcon />
                          <span>Upload</span>
                        </label>
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="tm-samples-label">Draw label</span>
                      <select value={drawLabel} onChange={(e) => setDrawLabel(e.target.value as 'object' | 'cup' | 'person')} style={{ width: 120 }}>
                        <option value="object">object</option>
                        <option value="cup">cup</option>
                        <option value="person">person</option>
                      </select>
                    </div>
                    {boxes.length > 0 && (
                      <div className="nc-tokens" style={{ maxHeight: 74, overflowY: 'auto' }}>
                        {boxes.map((b, i) => (
                          <span key={b.id} className="nc-tok">
                            #{i + 1} {b.label} <small>{b.score.toFixed(2)}</small>
                            <button type="button" aria-label={`Delete box ${i + 1}`} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--tm-err)', padding: '0 2px' }} onClick={() => setBoxes((p) => p.filter((x) => x.id !== b.id))}>×</button>
                          </span>
                        ))}
                      </div>
                    )}
                    <button type="button" className="tm-btn-train" onClick={trainBoxCropModel}>Train Box Scorer</button>
                    {boxModelNote && <p className="nc-note">{boxModelNote}</p>}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="tm-btn-soft" style={{ flex: 1 }} onClick={() => { setBoxes(DEMO_BOXES); setNmsStepIdx(null); }}>Reset Samples</button>
                      <button type="button" className="tm-btn-soft" style={{ flex: 1 }} onClick={() => { setBoxes([]); setNmsStepIdx(null); }}>Clear All</button>
                    </div>
                  </div>
                </article>
              </div>
              <div className="nc-tm-mid">
                <section className="tm-card tm-train-card" ref={trainCardRef}>
                  <div className="tm-train-top">
                    <h3>NMS Controls</h3>
                    <button type="button" className="tm-btn-train" onClick={playNmsSweep}>▶ Animate NMS Sweep</button>
                    <div className="nc-prob-lbl"><span>Confidence</span><b className="mono">{confThr.toFixed(2)}</b></div>
                    <input type="range" className="nc-range" min={0.1} max={0.95} step={0.05} value={confThr} onChange={(e) => setConfThr(Number(e.target.value))} />
                    <div className="nc-prob-lbl"><span>NMS IoU</span><b className="mono">{iouThr.toFixed(2)}</b></div>
                    <input type="range" className="nc-range" min={0.1} max={0.9} step={0.05} value={iouThr} onChange={(e) => setIouThr(Number(e.target.value))} />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="tm-btn-soft" style={{ flex: 1, opacity: !showRaw ? 1 : 0.55 }} onClick={() => setShowRaw(false)}>Kept ({nmsTrace.kept.length})</button>
                      <button type="button" className="tm-btn-soft" style={{ flex: 1, opacity: showRaw ? 1 : 0.55 }} onClick={() => setShowRaw(true)}>Raw ({boxes.length})</button>
                    </div>
                    {nmsStepIdx !== null && nmsTrace.steps[nmsStepIdx] && (
                      <div className="nc-formula">
                        {nmsTrace.steps[nmsStepIdx].label} ({nmsTrace.steps[nmsStepIdx].score.toFixed(2)}):{' '}
                        {nmsTrace.steps[nmsStepIdx].status === 'kept'
                          ? 'KEPT'
                          : `SUPPRESSED (IoU ${nmsTrace.steps[nmsStepIdx].iou?.toFixed(2)} > ${iouThr.toFixed(2)})`}
                      </div>
                    )}
                  </div>
                  {renderCvFooter()}
                </section>
              </div>
              <div className="nc-tm-right">
                <section className="tm-card tm-preview-card" ref={previewCardRef}>
                  <div className="tm-preview-head"><h3>Interactive Canvas</h3><span className="tm-samples-label">Drag to draw</span></div>
                  <div className="tm-preview-body">
                    <div
                      ref={bboxStageRef}
                      className="nc-cv-stage"
                      data-no-pan="true"
                      style={{ cursor: 'crosshair' }}
                      onPointerDown={(e) => { e.stopPropagation(); const r = bboxStageRef.current?.getBoundingClientRect(); if (r) drawStartRef.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }}
                      onPointerUp={(e) => {
                        const s = drawStartRef.current; const r = bboxStageRef.current?.getBoundingClientRect(); drawStartRef.current = null;
                        if (!s || !r) return;
                        const ex = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), ey = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
                        if (Math.abs(ex - s.x) < 0.05 || Math.abs(ey - s.y) < 0.05) return;
                        setBoxes((p) => [...p, { id: makeMlId('box'), label: drawLabel, x: Math.min(s.x, ex), y: Math.min(s.y, ey), w: Math.abs(ex - s.x), h: Math.abs(ey - s.y), score: 0.92 }]);
                      }}
                    >
                      {bboxImg ? <img src={bboxImg} alt="Annotation target" /> : (
                        <svg viewBox="0 0 320 320" width="100%" height="100%" aria-hidden="true">
                          <rect width="320" height="320" fill="#0f172a" />
                          {Array.from({ length: 16 }, (_, i) => <line key={`h${i}`} x1="0" y1={i * 20} x2="320" y2={i * 20} stroke="rgba(148,163,184,0.12)" />)}
                          {Array.from({ length: 16 }, (_, i) => <line key={`v${i}`} x1={i * 20} y1="0" x2={i * 20} y2="320" stroke="rgba(148,163,184,0.12)" />)}
                        </svg>
                      )}
                      {(nmsStepIdx !== null ? boxes : displayBoxes).map((b) => {
                        const st = nmsTrace.steps.find((s) => s.candId === b.id);
                        const stepIdx = nmsTrace.steps.findIndex((s) => s.candId === b.id);
                        const isActiveSweep = nmsStepIdx !== null && stepIdx === nmsStepIdx;
                        const isSup = nmsStepIdx !== null && st?.status === 'suppressed' && stepIdx <= nmsStepIdx;
                        const col = isSup ? '#ef4444' : b.label === 'cup' ? '#34d399' : '#60a5fa';
                        return (
                          <div
                            key={b.id}
                            style={{
                              position: 'absolute', left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`,
                              border: `${isActiveSweep ? 3 : 2}px ${isSup ? 'dashed' : 'solid'} ${col}`,
                              opacity: isSup ? 0.52 : 1,
                              background: isSup ? 'rgba(239,68,68,0.14)' : 'rgba(96,165,250,0.1)',
                              borderRadius: 4, pointerEvents: 'none', transition: 'all 180ms ease',
                            }}
                          >
                            <span className="mono" style={{ position: 'absolute', top: -18, left: -2, fontSize: 9.5, fontWeight: 700, padding: '1px 5px', borderRadius: '3px 3px 0 0', background: col, color: '#0b0c10', whiteSpace: 'nowrap' }}>
                              {b.label} {b.score.toFixed(2)}{isSup ? ' ×' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}

          {/* ── 4. EDGE & COLOR VISION (Live Real Sobel Edges + Quantized Palette — 0 MB Offline!) ── */}
          {task === 'edge' && (
            <>
              <div className="nc-tm-left">
                <article ref={regLeft('edge')} className="tm-card tm-class-card">
                  <div className="tm-class-head"><h3>Source Feed</h3><span className="tm-samples-label">0 MB local</span></div>
                  <div className="tm-class-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="nc-tile-pair">
                      <button type="button" className={`tm-source-tile ${edgeLiveCam ? 'is-on' : ''}`} onClick={() => setEdgeLiveCam((v) => !v)}>
                        <CamIcon />
                        <span>{edgeLiveCam ? 'Stop Cam' : 'Live Cam'}</span>
                      </button>
                      <label className="tm-source-tile" style={{ cursor: 'pointer' }}>
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setEdgeLiveCam(false); const r = new FileReader(); r.onload = () => setEdgeSrcUrl(String(r.result)); r.readAsDataURL(f); }} />
                        <UploadIcon />
                        <span>Upload</span>
                      </label>
                    </div>
                    {edgeLiveCam && (
                      <WebcamSnapPanel
                        mode="live"
                        liveIntervalMs={140}
                        onLiveFrame={(_, v) => runEdgeAnalysis(v, true)}
                        onClose={() => setEdgeLiveCam(false)}
                      />
                    )}
                    {!edgeLiveCam && edgeSrcUrl && (
                      <div className="nc-cv-stage"><img src={edgeSrcUrl} alt="Original" /></div>
                    )}
                  </div>
                </article>
              </div>
              <div className="nc-tm-mid">
                <section className="tm-card tm-train-card" ref={trainCardRef}>
                  <div className="tm-train-top">
                    <h3>Sobel &amp; Palette</h3>
                    <div className="nc-prob-lbl"><span>Edge Threshold</span><b className="mono">{edgeThr}</b></div>
                    <input type="range" className="nc-range" min={15} max={140} step={5} value={edgeThr} onChange={(e) => setEdgeThr(Number(e.target.value))} />
                    <p className="nc-note">Real 3×3 Sobel gradient magnitude + 5-bin dominant color quantization — runs at live webcam speed with zero CDN downloads.</p>
                    {edgeStats && (
                      <div className="tm-nn-live-stats">
                        <div><small>Edges</small><b>{(edgeStats.density * 100).toFixed(1)}%</b></div>
                        <div><small>Ink/Dark</small><b>{(edgeStats.ink * 100).toFixed(0)}%</b></div>
                        <div><small>Luma</small><b>{(edgeStats.bright * 100).toFixed(0)}%</b></div>
                      </div>
                    )}
                  </div>
                  {renderCvFooter()}
                </section>
              </div>
              <div className="nc-tm-right">
                <section className="tm-card tm-preview-card" ref={previewCardRef}>
                  <div className="tm-preview-head"><h3>Edge Map &amp; Colors</h3></div>
                  <div className="tm-preview-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {edgeOutUrl ? (
                      <div className="nc-cv-stage"><img src={edgeOutUrl} alt="Sobel edges" /></div>
                    ) : (
                      <p className="nc-note">Click Live Webcam or Upload Image on the left to inspect real Sobel edges and dominant colors.</p>
                    )}
                    {edgeStats && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        {edgeStats.palette.map((sw) => (
                          <div key={sw.hex} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                            <div style={{ width: '100%', height: 26, borderRadius: 5, background: sw.hex, border: '1px solid var(--tm-line)' }} />
                            <span className="mono" style={{ fontSize: 9.5, color: 'var(--tm-fg-2)' }}>{sw.pct}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
    <NlpCvHoodDrawer
      open={hoodOpen}
      onClose={() => setHoodOpen(false)}
      summary={
        task === 'saliency'
          ? cvAcc !== null
            ? `Active ${cvAlgo} scored ${(cvAcc * 100).toFixed(0)}% fit across ${totalImgs} captured images. Note: add held-out Test photos on the right for unbiased generalization.`
            : 'Capture/upload 2+ images per class and click Train Model to race Linear/Logistic, Neural Network (MLP), Decision Tree & Majority Baseline.'
          : task === 'similarity'
          ? `Using ${simMetric} similarity against ${refs.length} Good reference vectors (cutoff ${anomThr.toFixed(2)}).`
          : task === 'bbox'
          ? `NMS kept ${nmsTrace.kept.length} of ${boxes.length} boxes at IoU ${iouThr.toFixed(2)} (confidence ≥ ${confThr.toFixed(2)}).`
          : `${edgeDetector === 'sobel' ? 'Sobel 3×3' : 'Roberts 2×2'} edge detector with ${paletteCount}-color quantization at threshold ${edgeThr}.`
      }
      recommendedAlgo={{ label: cvRec.label, why: cvRec.why }}
      kpis={
        task === 'saliency'
          ? [{ label: 'Images', value: `${totalImgs}` }, { label: 'Grid', value: `${salGrid}×${salGrid}` }, { label: 'Algo', value: cvAlgo.toUpperCase() }]
          : task === 'similarity'
          ? [{ label: 'Refs', value: `${refs.length}` }, { label: 'Tests', value: `${queries.length}` }, { label: 'Cutoff', value: anomThr.toFixed(2) }]
          : task === 'bbox'
          ? [{ label: 'Kept', value: `${nmsTrace.kept.length}` }, { label: 'Suppressed', value: `${nmsTrace.suppressed.length}` }, { label: 'IoU', value: iouThr.toFixed(2) }]
          : [{ label: 'Edges', value: edgeStats ? `${(edgeStats.density * 100).toFixed(1)}%` : '—' }, { label: 'Palette', value: `${paletteCount}` }, { label: 'Thr', value: `${edgeThr}` }]
      }
      race={task === 'saliency' ? cvRace : []}
      lossHistory={task === 'saliency' ? cvLossHist : []}
      confusion={task === 'saliency' ? cvConf : undefined}
      classLabels={(activeCvClasses.length >= 2 ? activeCvClasses : cvClasses).map((c) => c.name)}
      auditLines={[
        { label: 'Task', value: task },
        { label: 'Runtime', value: '0 MB Offline' },
        ...(task === 'saliency' ? [{ label: 'Features', value: '72-dim RGB+Chroma+Sobel' }] : []),
      ]}
    />
    </div>
  );
};
