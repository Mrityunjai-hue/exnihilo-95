/**
 * CvLabView.tsx — Phase 2 CV Lab (Defect & Anomaly · BBox & Soft-NMS · Edge, Blur & Color)
 *
 * Reuses 100% of existing Teachable Machine classes/tokens from ml-studio.css:
 *  - Calm 3-column connected layout (tm-columns / tm-card / tm-source-tile / tm-train-card / tm-preview-card)
 *  - Side-by-side Under the hood slide-over drawer (tm-hood, pushes canvas, zero overlap)
 *  - Zero fake metrics: real leave-one-out defect scoring, real IoU/Soft-NMS trace, real mAP@0.5, real K-Means++ palette
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  applyEdgeOperator,
  calibrateDefectDetector,
  computeMapAt50,
  computePairwiseIoUMatrix,
  computePatchDiffHeatmap,
  EDGE_KERNELS,
  extractDominantPaletteKMeans,
  generateHardNegativeBoxes,
  runNmsWithTrace,
  scoreDefectItem,
  type BBoxItem,
  type DefectAlgo,
  type DefectModel,
  type EdgeOperator,
} from '../../../engine/ml/cv/cvLabEngine';
import {
  embedDataUrlWithMobileNet,
  getImageEmbedder,
  type ImageBackboneMode,
} from '../../../engine/ml/image/imageEmbedder';
import { loadFileToImageSample, type ImageSample } from '../../../engine/ml/image/imageFeatures';
import { computeLaplacianSharpness, groupImageBurstDuplicates } from '../../../engine/ml/core/splitGuard';
import { makeMlId } from '../../../utils/mlStorage';
import { useCanvasDragPan } from '../../../hooks/useCanvasDragPan';
import { InlineWebcamSnap } from './InlineWebcamSnap';
import { GaussianSplatColumns } from './GaussianSplatPanel';
import { OcrExtractColumns } from './OcrExtractPanel';
import { CutoutMaskColumns } from './CutoutMaskPanel';
import { DonutGauge, SegmentedBar, SmoothAreaChart } from './HoodCharts';
import { detectObjectsInImage } from '../../../engine/ml/cv/objectDetector';
import { emitCdoEvent } from '../../../engine/cdo/cdoBus';

export type CvLabTask = 'defect' | 'bbox' | 'edges' | 'splat' | 'ocr' | 'cutout';

interface CvLabViewProps {
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  onRefreshCatalog?: () => Promise<void> | void;
}

const BOX_COLORS = ['#1967D2', '#E67701', '#0D9488', '#DC2626', '#7C3AED', '#0891B2'];

function makeCubic(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mid.toFixed(1)} ${y1.toFixed(1)}, ${mid.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function downloadBlob(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Draws a crisp procedural scene dataUrl for instant 1-click testing of BBox or Edge/Blur/Color labs. */
function makeSampleSceneDataUrl(kind: 'bbox' | 'edges'): string {
  const cv = document.createElement('canvas');
  cv.width = 480;
  cv.height = 360;
  const ctx = cv.getContext('2d')!;
  if (kind === 'bbox') {
    const grad = ctx.createLinearGradient(0, 0, 480, 360);
    grad.addColorStop(0, '#dbe4ee');
    grad.addColorStop(1, '#b8c6d8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 480, 360);
    // Table line
    ctx.fillStyle = '#9aa8b8';
    ctx.fillRect(0, 265, 480, 95);
    // Mug
    ctx.fillStyle = '#d9534f';
    ctx.fillRect(78, 155, 86, 118);
    ctx.strokeStyle = '#d9534f';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(164, 214, 24, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    // Bottle
    ctx.fillStyle = '#1f4e79';
    ctx.fillRect(284, 78, 72, 198);
    ctx.fillStyle = '#111827';
    ctx.fillRect(302, 54, 36, 26);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(296, 145, 48, 52);
  } else {
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(0, 0, 480, 360);
    ctx.fillStyle = '#e07a5f';
    ctx.beginPath();
    ctx.arc(150, 180, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#81b29a';
    ctx.fillRect(265, 86, 150, 190);
    ctx.fillStyle = '#f2cc8f';
    ctx.beginPath();
    ctx.moveTo(240, 280);
    ctx.lineTo(350, 108);
    ctx.lineTo(440, 280);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.strokeRect(32, 32, 416, 296);
  }
  return cv.toDataURL('image/png');
}

function defaultSampleBoxes(): BBoxItem[] {
  return [
    { id: 'b1', label: 'mug', x: 0.14, y: 0.40, w: 0.27, h: 0.38, score: 0.94 },
    { id: 'b2', label: 'mug', x: 0.16, y: 0.42, w: 0.27, h: 0.37, score: 0.72 },
    { id: 'b3', label: 'mug', x: 0.13, y: 0.38, w: 0.26, h: 0.39, score: 0.51 },
    { id: 'b4', label: 'bottle', x: 0.57, y: 0.14, w: 0.20, h: 0.64, score: 0.91 },
    { id: 'b5', label: 'bottle', x: 0.59, y: 0.17, w: 0.19, h: 0.60, score: 0.68 },
    { id: 'g1', label: 'mug', x: 0.14, y: 0.40, w: 0.27, h: 0.38, score: 1, isGroundTruth: true },
    { id: 'g2', label: 'bottle', x: 0.57, y: 0.14, w: 0.20, h: 0.64, score: 1, isGroundTruth: true },
  ];
}

/** Decodes any image preserving exact aspect ratio (maxDim caps compute cleanly without squashing edges/circles!). */
async function decodeRgba(dataUrl: string, maxDim = 320, forceSquare = false): Promise<ImageData> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const el = new Image();
    el.onload = () => res(el);
    el.onerror = () => rej(new Error('Image decode failed.'));
    el.src = dataUrl;
  });
  let w = maxDim;
  let h = maxDim;
  if (!forceSquare && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    w = Math.max(16, Math.round(img.naturalWidth * scale));
    h = Math.max(16, Math.round(img.naturalHeight * scale));
  }
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export const CvLabView: React.FC<CvLabViewProps> = ({ onNotice, onRefreshCatalog }) => {
  const [task, setTask] = useState<CvLabTask>('defect');
  const [hoodOpen, setHoodOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(true);
  const [openCam, setOpenCam] = useState<'none' | 'defect-good' | 'defect-test' | 'bbox' | 'edges'>('none');
  const [splatHoodNode, setSplatHoodNode] = useState<React.ReactNode>(null);
  const [ocrHoodNode, setOcrHoodNode] = useState<React.ReactNode>(null);
  const [cutoutHoodNode, setCutoutHoodNode] = useState<React.ReactNode>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectStatus, setDetectStatus] = useState<string | null>(null);

  // Connector geometry refs
  const { scrollRef: panStageRef, panning: stagePanning, panHandlers: stagePanHandlers } = useCanvasDragPan<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement>(null);
  const leftCardRef = useRef<HTMLDivElement>(null);
  const midCardRef = useRef<HTMLElement>(null);
  const rightCardRef = useRef<HTMLElement>(null);
  const [wires, setWires] = useState<Array<{ id: string; d: string }>>([]);
  const [stageSize, setStageSize] = useState({ w: 1200, h: 720 });

  // ── 1. Defect & Anomaly state ──────────────────────────────────────────
  const [goodSamples, setGoodSamples] = useState<ImageSample[]>([]);
  const [testSamples, setTestSamples] = useState<ImageSample[]>([]);
  const [defectAlgo, setDefectAlgo] = useState<DefectAlgo>('knn');
  const [defectBackbone, setDefectBackbone] = useState<ImageBackboneMode>('mobilenetv3');
  const [sigmaMult, setSigmaMult] = useState(2.0);
  const [defectModel, setDefectModel] = useState<DefectModel | null>(null);
  const [defectStatus, setDefectStatus] = useState<string | null>(null);
  const [defectBackboneUsed, setDefectBackboneUsed] = useState<'mobilenetv3' | 'baseline72'>('baseline72');
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [diffHeatmap, setDiffHeatmap] = useState<{ gridSize: number; diffs: number[]; maxDiff: number; testUrl: string; refUrl: string } | null>(null);

  // ── 2. BBox & Soft-NMS state ───────────────────────────────────────────
  const [sceneUrl, setSceneUrl] = useState<string | null>(null);
  const [labels, setLabels] = useState<Array<{ name: string; color: string }>>([
    { name: 'mug', color: BOX_COLORS[0] },
    { name: 'bottle', color: BOX_COLORS[1] },
  ]);
  const [newLabelName, setNewLabelName] = useState('');
  const [activeLabel, setActiveLabel] = useState('mug');
  const [boxes, setBoxes] = useState<BBoxItem[]>([]);
  const [nmsMode, setNmsMode] = useState<'hard' | 'soft'>('hard');
  const [iouThr, setIouThr] = useState(0.45);
  const [confThr, setConfThr] = useState(0.25);
  const [softSigma, setSoftSigma] = useState(0.5);
  const [drawGtMode, setDrawGtMode] = useState(false);
  const [bboxView, setBboxView] = useState<'kept' | 'suppressed' | 'raw'>('kept');
  const [nmsStepIdx, setNmsStepIdx] = useState<number | null>(null);
  const [nmsPlaying, setNmsPlaying] = useState(false);
  const [dragBox, setDragBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const bboxStageRef = useRef<HTMLDivElement>(null);

  // ── 3. Edge, Blur & Color state ────────────────────────────────────────
  const [edgeSrcUrl, setEdgeSrcUrl] = useState<string | null>(null);
  const [edgeOp, setEdgeOp] = useState<EdgeOperator>('scharr');
  const [edgeThr, setEdgeThr] = useState(0.18);
  const [paletteK, setPaletteK] = useState(5);
  const [edgeView, setEdgeView] = useState<'edges' | 'overlay' | 'original'>('edges');
  const [edgeStats, setEdgeStats] = useState<{
    width: number;
    height: number;
    sharpness: number;
    blurLabel: 'sharp' | 'soft' | 'blurry';
    edgeDensity: number;
    meanMagnitude: number;
    histogram: number[];
    channelMeans: { r: number; g: number; b: number };
    palette: Array<{ hex: string; rgb: [number, number, number]; pct: number }>;
  } | null>(null);
  const [gradLogScale, setGradLogScale] = useState(true);
  const edgeCanvasRef = useRef<HTMLCanvasElement>(null);

  // Live DOM-measured SVG Bezier connectors
  const recomputeWires = useCallback(() => {
    const stage = stageRef.current;
    const l = leftCardRef.current;
    const m = midCardRef.current;
    const r = rightCardRef.current;
    if (!stage || !l || !m || !r) return;
    const sRect = stage.getBoundingClientRect();
    const rel = (rect: DOMRect) => ({
      left: rect.left - sRect.left + stage.scrollLeft,
      right: rect.right - sRect.left + stage.scrollLeft,
      cy: rect.top - sRect.top + stage.scrollTop + rect.height / 2,
    });
    const lp = rel(l.getBoundingClientRect());
    const mp = rel(m.getBoundingClientRect());
    const rp = rel(r.getBoundingClientRect());
    setStageSize({ w: Math.max(stage.scrollWidth, stage.clientWidth), h: Math.max(stage.scrollHeight, stage.clientHeight) });
    setWires([
      { id: 'l-m', d: makeCubic(lp.right, lp.cy, mp.left, mp.cy) },
      { id: 'm-r', d: makeCubic(mp.right, mp.cy, rp.left, rp.cy) },
    ]);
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
  }, [task, hoodOpen, advOpen, goodSamples.length, testSamples.length, boxes.length, sceneUrl, edgeSrcUrl, recomputeWires]);

  // ── Defect Handlers ────────────────────────────────────────────────────
  const goodBurst = useMemo(() => groupImageBurstDuplicates(goodSamples.map((s) => s.dhash ?? ''), 6), [goodSamples]);

  const addDefectFiles = async (files: FileList | null, target: 'good' | 'test') => {
    if (!files || files.length === 0) return;
    const loaded: ImageSample[] = [];
    for (const f of Array.from(files).slice(0, 40)) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const s = await loadFileToImageSample(f, false);
        loaded.push({ id: makeMlId('def'), ...s });
      } catch {
        // skip unreadable file
      }
    }
    if (loaded.length === 0) return;
    if (target === 'good') setGoodSamples((prev) => [...prev, ...loaded]);
    else setTestSamples((prev) => [...prev, ...loaded]);
    setDefectModel(null);
    setDiffHeatmap(null);
    onNotice(`Added ${loaded.length} photo${loaded.length === 1 ? '' : 's'} to ${target === 'good' ? 'Normal References' : 'Test Queue'}.`, 'success');
  };

  const handleCalibrateDefect = async () => {
    if (goodSamples.length < 2) {
      onNotice('Add at least 2 Normal / Good photos first.', 'neutral');
      return;
    }
    setDefectStatus('Preparing features…');
    try {
      let useMnv3 = defectBackbone === 'mobilenetv3';
      let nextGood = goodSamples;
      let nextTest = testSamples;

      if (useMnv3) {
        try {
          await getImageEmbedder((m) => setDefectStatus(m));
          nextGood = await Promise.all(
            goodSamples.map(async (s) => (s.embedding?.length ? s : { ...s, embedding: (await embedDataUrlWithMobileNet(s.dataUrl)) ?? undefined }))
          );
          nextTest = await Promise.all(
            testSamples.map(async (s) => (s.embedding?.length ? s : { ...s, embedding: (await embedDataUrlWithMobileNet(s.dataUrl)) ?? undefined }))
          );
          if (!nextGood.every((s) => s.embedding?.length)) throw new Error('Embedding missing');
          setGoodSamples(nextGood);
          setTestSamples(nextTest);
        } catch {
          useMnv3 = false;
          onNotice('MobileNetV3 unavailable offline — calibrated with 72-dim baseline.', 'neutral');
        }
      }

      const goodVecs = nextGood.map((s) => (useMnv3 ? s.embedding! : s.features));
      const mdl = calibrateDefectDetector(goodVecs, defectAlgo, sigmaMult);
      setDefectBackboneUsed(useMnv3 ? 'mobilenetv3' : 'baseline72');
      setDefectModel(mdl);
      onNotice(`Calibrated (${mdl.algo}, cutoff ${(mdl.cutoff * 100).toFixed(0)}%, LOO FA ${(mdl.falseAlarmRate * 100).toFixed(0)}%).`, 'success');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Calibration failed.', 'danger');
    } finally {
      setDefectStatus(null);
    }
  };

  const scoredQueue = useMemo(() => {
    if (!defectModel) return [];
    return testSamples
      .map((s) => {
        const vec = defectBackboneUsed === 'mobilenetv3' ? s.embedding ?? s.features : s.features;
        return { sample: s, result: scoreDefectItem(defectModel, vec) };
      })
      .sort((a, b) => a.result.similarity - b.result.similarity);
  }, [defectModel, defectBackboneUsed, testSamples]);

  const inspectDiff = async (testSample: ImageSample, refIdx: number) => {
    const refSample = goodSamples[refIdx] ?? goodSamples[0];
    if (!refSample) return;
    setSelectedTestId(testSample.id);
    try {
      const [refData, testData] = await Promise.all([decodeRgba(refSample.dataUrl, 96, true), decodeRgba(testSample.dataUrl, 96, true)]);
      const hm = computePatchDiffHeatmap(refData.data, testData.data, 96, 96, 8);
      setDiffHeatmap({ gridSize: hm.gridSize, diffs: hm.diffs, maxDiff: hm.maxDiff, testUrl: testSample.dataUrl, refUrl: refSample.dataUrl });
    } catch {
      onNotice('Could not compute difference heatmap.', 'danger');
    }
  };

  // ── BBox & Soft-NMS Computed State ─────────────────────────────────────
  const predBoxes = useMemo(() => boxes.filter((b) => !b.isGroundTruth), [boxes]);
  const gtBoxes = useMemo(() => boxes.filter((b) => b.isGroundTruth), [boxes]);
  const nmsRes = useMemo(() => runNmsWithTrace(boxes, nmsMode, iouThr, confThr, softSigma), [boxes, nmsMode, iouThr, confThr, softSigma]);
  const iouMatrix = useMemo(() => computePairwiseIoUMatrix(predBoxes), [predBoxes]);
  const mapRes = useMemo(() => computeMapAt50(nmsRes.kept, gtBoxes), [nmsRes.kept, gtBoxes]);
  const hardNegs = useMemo(() => generateHardNegativeBoxes(predBoxes, 6, 42), [predBoxes]);

  useEffect(() => {
    if (!nmsPlaying || nmsRes.steps.length === 0) return;
    const id = window.setInterval(() => {
      setNmsStepIdx((prev) => {
        if (prev === null) return 0;
        if (prev + 1 >= nmsRes.steps.length) {
          setNmsPlaying(false);
          return nmsRes.steps.length - 1;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [nmsPlaying, nmsRes.steps.length]);

  const activeStep = nmsStepIdx !== null ? nmsRes.steps[Math.min(nmsStepIdx, nmsRes.steps.length - 1)] : null;
  const visibleBoxes = useMemo(() => {
    if (activeStep) {
      const ids = new Set([...activeStep.keptIds, ...activeStep.suppressedIds, activeStep.candidateId]);
      return predBoxes.filter((b) => ids.has(b.id));
    }
    if (bboxView === 'kept') return nmsRes.kept;
    if (bboxView === 'suppressed') return nmsRes.suppressed;
    return predBoxes;
  }, [activeStep, bboxView, nmsRes.kept, nmsRes.suppressed, predBoxes]);
  const showGtBoxes = bboxView === 'raw' || drawGtMode;

  const labelColor = (name: string) => labels.find((l) => l.name === name)?.color ?? '#1967D2';

  const handleLoadSampleScene = () => {
    setSceneUrl(makeSampleSceneDataUrl('bbox'));
    setBoxes(defaultSampleBoxes());
    setNmsStepIdx(null);
    setNmsPlaying(false);
    onNotice('Loaded sample scene with overlapping boxes & ground truth.', 'success');
  };

  const handleAutoDetect = async () => {
    if (!sceneUrl) {
      onNotice('Snap a webcam scene, upload a photo, or click Sample Scene first.', 'neutral');
      return;
    }
    setDetecting(true);
    setDetectStatus('Loading EfficientDet-Lite0 (~4.6 MB, 80 COCO classes)…');
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error('Scene image decode failed.'));
        el.src = sceneUrl;
      });
      const found = await detectObjectsInImage(img, confThr, (m) => setDetectStatus(m));
      if (found.length === 0) {
        onNotice(`No COCO objects detected above ${(confThr * 100).toFixed(0)}% confidence. Try lowering the cutoff.`, 'neutral');
        return;
      }
      setLabels((prev) => {
        const next = [...prev];
        for (const d of found) {
          if (!next.some((l) => l.name === d.label)) {
            next.push({ name: d.label, color: BOX_COLORS[next.length % BOX_COLORS.length] });
          }
        }
        return next;
      });
      setActiveLabel((prev) => prev || found[0].label);
      setBoxes((prev) => {
        const keptManual = prev.filter((b) => !b.id.startsWith('det_'));
        const detItems: BBoxItem[] = found.map((d, i) => ({
          id: `det_${i + 1}`,
          label: d.label,
          x: d.x,
          y: d.y,
          w: d.w,
          h: d.h,
          score: d.score,
        }));
        return [...keptManual, ...detItems];
      });
      setBboxView('kept');
      setNmsStepIdx(null);
      setNmsPlaying(false);
      onNotice(`Detected ${found.length} object${found.length === 1 ? '' : 's'} with EfficientDet-Lite0.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Object detector failed to load (check internet for ~4.6 MB model).';
      emitCdoEvent({ surface: 'cv', kind: 'cv_issue', code: 'det_error', title: 'EfficientDet auto-detect failed', message: msg, severity: 'warn' });
      onNotice(msg, 'danger');
    } finally {
      setDetecting(false);
      setDetectStatus(null);
    }
  };

  // ── Edge, Blur & Color Processing ──────────────────────────────────────
  useEffect(() => {
    if (task !== 'edges' || !edgeSrcUrl || !edgeCanvasRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const imgData = await decodeRgba(edgeSrcUrl, 320, false);
        if (cancelled) return;
        const { sharpness, blurLabel } = computeLaplacianSharpness(imgData.data, imgData.width, imgData.height);
        const edge = applyEdgeOperator(imgData.data, imgData.width, imgData.height, edgeOp, edgeThr);
        const palette = extractDominantPaletteKMeans(imgData.data, paletteK, 42);
        setEdgeStats({
          width: imgData.width,
          height: imgData.height,
          sharpness,
          blurLabel,
          edgeDensity: edge.edgeDensity,
          meanMagnitude: edge.meanMagnitude,
          histogram: edge.histogram,
          channelMeans: edge.channelMeans,
          palette,
        });
        const cv = edgeCanvasRef.current!;
        cv.width = imgData.width;
        cv.height = imgData.height;
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        if (edgeView === 'original') {
          ctx.putImageData(imgData, 0, 0);
        } else if (edgeView === 'edges') {
          ctx.putImageData(new ImageData(new Uint8ClampedArray(edge.edgeMask), imgData.width, imgData.height), 0, 0);
        } else {
          const out = new Uint8ClampedArray(imgData.data);
          for (let i = 0; i < out.length; i += 4) {
            if (edge.edgeMask[i] > 0) {
              out[i] = 25;
              out[i + 1] = 205;
              out[i + 2] = 255;
            }
          }
          ctx.putImageData(new ImageData(out, imgData.width, imgData.height), 0, 0);
        }
      } catch {
        // ignore transient decode error
      }
    })();
    return () => { cancelled = true; };
  }, [task, edgeSrcUrl, edgeOp, edgeThr, paletteK, edgeView]);

  return (
    <div className={`tm-workspace ${hoodOpen ? 'is-hood-open' : ''}`} data-testid="cv-lab-view">
      <div
        className="tm-stage"
        ref={(el) => {
          (stageRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          (panStageRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        }}
        style={{ cursor: stagePanning ? 'grabbing' : 'grab' }}
        {...stagePanHandlers}
      >
        {/* Minimal floating sub-task selector matching the calm pill aesthetic */}
        <div className="tm-cvlab-tabs" role="tablist" aria-label="CV Lab tools">
          <button type="button" role="tab" aria-selected={task === 'defect'} data-testid="cvlab-tab-defect" className={task === 'defect' ? 'is-on' : ''} onClick={() => { setTask('defect'); setOpenCam('none'); }}>
            Defect
          </button>
          <button type="button" role="tab" aria-selected={task === 'bbox'} data-testid="cvlab-tab-bbox" className={task === 'bbox' ? 'is-on' : ''} onClick={() => { setTask('bbox'); setOpenCam('none'); }}>
            BBox &amp; Detect
          </button>
          <button type="button" role="tab" aria-selected={task === 'edges'} data-testid="cvlab-tab-edges" className={task === 'edges' ? 'is-on' : ''} onClick={() => { setTask('edges'); setOpenCam('none'); }}>
            Edges &amp; Color
          </button>
          <button type="button" role="tab" aria-selected={task === 'splat'} data-testid="cvlab-tab-splat" className={task === 'splat' ? 'is-on' : ''} onClick={() => { setTask('splat'); setOpenCam('none'); }}>
            Splat 2D/3D
          </button>
          <button type="button" role="tab" aria-selected={task === 'ocr'} data-testid="cvlab-tab-ocr" className={task === 'ocr' ? 'is-on' : ''} onClick={() => { setTask('ocr'); setOpenCam('none'); }}>
            OCR Extract
          </button>
          <button type="button" role="tab" aria-selected={task === 'cutout'} data-testid="cvlab-tab-cutout" className={task === 'cutout' ? 'is-on' : ''} onClick={() => { setTask('cutout'); setOpenCam('none'); }}>
            Cutout Mask
          </button>
        </div>

        <svg className="tm-svg-connectors" width={stageSize.w} height={stageSize.h} aria-hidden="true">
          {wires.map((w) => (
            <path key={w.id} d={w.d} className="tm-wire-path" />
          ))}
        </svg>

        <div className="tm-columns" style={{ marginTop: 48 }}>
          {task === 'splat' ? (
            <GaussianSplatColumns
              leftCardRef={leftCardRef}
              midCardRef={midCardRef}
              rightCardRef={rightCardRef}
              hoodOpen={hoodOpen}
              onToggleHood={() => setHoodOpen((v) => !v)}
              onNotice={onNotice}
              onStateForHood={setSplatHoodNode}
            />
          ) : task === 'ocr' ? (
            <OcrExtractColumns
              leftCardRef={leftCardRef}
              midCardRef={midCardRef}
              rightCardRef={rightCardRef}
              onToggleHood={() => setHoodOpen((v) => !v)}
              onRefreshCatalog={onRefreshCatalog}
              onNotice={onNotice}
              onStateForHood={setOcrHoodNode}
            />
          ) : task === 'cutout' ? (
            <CutoutMaskColumns
              leftCardRef={leftCardRef}
              midCardRef={midCardRef}
              rightCardRef={rightCardRef}
              onToggleHood={() => setHoodOpen((v) => !v)}
              onNotice={onNotice}
              onStateForHood={setCutoutHoodNode}
            />
          ) : (
          <>
          {/* ── COLUMN 1: LEFT INPUT CARD ──────────────────────────────── */}
          <div className="tm-col-left" ref={leftCardRef}>
            {task === 'defect' && (
              <>
                <article className="tm-card tm-class-card">
                  <div className="tm-class-head">
                    <div className="tm-class-title">
                      <h3>Normal / Good References</h3>
                      <span className="tm-pill-muted">{goodSamples.length} · {goodBurst.uniqueCount} unique</span>
                    </div>
                    {goodSamples.length > 0 && (
                      <button type="button" className="tm-mini-link" onClick={() => { setGoodSamples([]); setDefectModel(null); setDiffHeatmap(null); }}>Clear</button>
                    )}
                  </div>
                  <div className="tm-class-body">
                    {goodSamples.length >= 6 && goodBurst.duplicateRatio >= 0.35 && (
                      <p className="tm-burst-warn">{goodBurst.duplicateCount} near-duplicate references detected — vary angle &amp; lighting.</p>
                    )}
                    {goodSamples.length > 0 && (
                      <div className="tm-thumbs">
                        {goodSamples.map((s) => (
                          <div key={s.id} className="tm-thumb">
                            <img src={s.dataUrl} alt="" />
                            {s.blurLabel === 'blurry' && <i className="tm-thumb-blur" aria-label="Blurry" />}
                            <button type="button" aria-label="Remove reference" onClick={() => { setGoodSamples((p) => p.filter((x) => x.id !== s.id)); setDefectModel(null); }}>×</button>
                          </div>
                        ))}
                      </div>
                    )}
                    {openCam === 'defect-good' && (
                      <InlineWebcamSnap
                        title="Webcam · Good Refs"
                        allowHold
                        onCaptureSample={(s) => {
                          setGoodSamples((p) => [...p, s]);
                          setDefectModel(null);
                          setDiffHeatmap(null);
                        }}
                        onClose={() => setOpenCam('none')}
                        onNotice={onNotice}
                      />
                    )}
                    <div className="tm-tile-row">
                      <button
                        type="button"
                        className={`tm-source-tile is-wide ${openCam === 'defect-good' ? 'is-on' : ''}`}
                        data-testid="cvlab-cam-good"
                        onClick={() => setOpenCam((c) => (c === 'defect-good' ? 'none' : 'defect-good'))}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                        <span>Webcam</span>
                      </button>
                      <label className="tm-source-tile is-wide">
                        <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { void addDefectFiles(e.target.files, 'good'); e.target.value = ''; }} />
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                        <span>Upload</span>
                      </label>
                    </div>
                  </div>
                </article>

                <article className="tm-card tm-class-card">
                  <div className="tm-class-head">
                    <div className="tm-class-title">
                      <h3>Test Inspection Queue</h3>
                      <span className="tm-pill-muted">{testSamples.length} items</span>
                    </div>
                    {testSamples.length > 0 && (
                      <button type="button" className="tm-mini-link" onClick={() => { setTestSamples([]); setDiffHeatmap(null); }}>Clear</button>
                    )}
                  </div>
                  <div className="tm-class-body">
                    {testSamples.length > 0 && (
                      <div className="tm-thumbs">
                        {testSamples.map((s) => (
                          <div key={s.id} className="tm-thumb">
                            <img src={s.dataUrl} alt="" />
                            <button type="button" aria-label="Remove test photo" onClick={() => setTestSamples((p) => p.filter((x) => x.id !== s.id))}>×</button>
                          </div>
                        ))}
                      </div>
                    )}
                    {openCam === 'defect-test' && (
                      <InlineWebcamSnap
                        title="Webcam · Test Queue"
                        allowHold
                        onCaptureSample={(s) => {
                          setTestSamples((p) => [...p, s]);
                          setDiffHeatmap(null);
                        }}
                        onClose={() => setOpenCam('none')}
                        onNotice={onNotice}
                      />
                    )}
                    <div className="tm-tile-row">
                      <button
                        type="button"
                        className={`tm-source-tile is-wide ${openCam === 'defect-test' ? 'is-on' : ''}`}
                        data-testid="cvlab-cam-test"
                        onClick={() => setOpenCam((c) => (c === 'defect-test' ? 'none' : 'defect-test'))}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                        <span>Webcam</span>
                      </button>
                      <label className="tm-source-tile is-wide">
                        <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { void addDefectFiles(e.target.files, 'test'); e.target.value = ''; }} />
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                        <span>Upload</span>
                      </label>
                    </div>
                  </div>
                </article>
              </>
            )}

            {task === 'bbox' && (
              <article className="tm-card tm-class-card">
                <div className="tm-class-head">
                  <div className="tm-class-title">
                    <h3>Scene &amp; Labels</h3>
                    <span className="tm-pill-muted">{predBoxes.length} boxes · {gtBoxes.length} GT</span>
                  </div>
                  <button type="button" className="tm-mini-link" data-testid="cvlab-bbox-sample" onClick={handleLoadSampleScene}>Sample Scene</button>
                </div>
                <div className="tm-class-body">
                  {openCam === 'bbox' && (
                    <InlineWebcamSnap
                      title="Webcam · Scene Capture"
                      snapLabel="Snap Scene"
                      onCaptureDataUrl={(url) => {
                        setSceneUrl(url);
                        setOpenCam('none');
                        onNotice('Captured webcam scene — click-drag on it to draw boxes.', 'success');
                      }}
                      onClose={() => setOpenCam('none')}
                      onNotice={onNotice}
                    />
                  )}
                  <div className="tm-tile-row">
                    <button
                      type="button"
                      className={`tm-source-tile is-wide ${openCam === 'bbox' ? 'is-on' : ''}`}
                      data-testid="cvlab-cam-bbox"
                      onClick={() => setOpenCam((c) => (c === 'bbox' ? 'none' : 'bbox'))}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                      <span>Webcam</span>
                    </button>
                    <label className="tm-source-tile is-wide">
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          const r = new FileReader();
                          r.onload = () => setSceneUrl(String(r.result));
                          r.readAsDataURL(f);
                        }}
                      />
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                      <span>Upload Scene</span>
                    </label>
                  </div>

                  <p className="tm-adv-note">
                    <strong>What this does:</strong> Object detectors (like YOLO) often draw duplicate overlapping boxes on the same object. Draw 2–3 overlapping prediction boxes (leave <em>Ground Truth</em> unchecked), or click <strong>Sample Scene</strong>, then press <strong>Step</strong> to watch NMS keep the best box and remove duplicates.
                  </p>

                  {/* Dynamic Label Palette CRUD — every label including predefined ones can be deleted! */}
                  <div className="tm-cvlab-labels">
                    {labels.length === 0 ? (
                      <span className="tm-muted-sm">No labels yet — add one below to draw boxes.</span>
                    ) : (
                      labels.map((l) => (
                        <div key={l.name} className={`tm-cvlab-lbl-chip ${activeLabel === l.name ? 'is-on' : ''}`}>
                          <button type="button" onClick={() => setActiveLabel(l.name)}>
                            <i style={{ background: l.color }} />
                            {l.name}
                          </button>
                          <button
                            type="button"
                            data-testid={`cvlab-del-lbl-${l.name}`}
                            aria-label={`Delete label ${l.name}`}
                            onClick={() => {
                              const nextLabels = labels.filter((x) => x.name !== l.name);
                              setLabels(nextLabels);
                              setBoxes((prev) => prev.filter((b) => b.label !== l.name));
                              if (activeLabel === l.name) setActiveLabel(nextLabels[0]?.name ?? '');
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      placeholder="New label name…"
                      value={newLabelName}
                      onChange={(e) => setNewLabelName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newLabelName.trim()) {
                          const nm = newLabelName.trim();
                          if (!labels.some((x) => x.name === nm)) {
                            setLabels((p) => [...p, { name: nm, color: BOX_COLORS[p.length % BOX_COLORS.length] }]);
                          }
                          setActiveLabel(nm);
                          setNewLabelName('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="tm-btn-soft"
                      onClick={() => {
                        const nm = newLabelName.trim();
                        if (!nm) return;
                        if (!labels.some((x) => x.name === nm)) {
                          setLabels((p) => [...p, { name: nm, color: BOX_COLORS[p.length % BOX_COLORS.length] }]);
                        }
                        setActiveLabel(nm);
                        setNewLabelName('');
                      }}
                    >
                      + Add
                    </button>
                  </div>

                  {boxes.length > 0 && (
                    <div className="tm-inline-list">
                      {boxes.map((b) => (
                        <div key={b.id} className="tm-inline-item" style={{ alignItems: 'center', gap: 6 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <i style={{ width: 8, height: 8, borderRadius: 99, background: labelColor(b.label), display: 'inline-block' }} />
                            <strong>{b.id}</strong> · {b.label} {b.isGroundTruth ? '(GT)' : `${Math.round(b.score * 100)}%`}
                          </span>
                          <button type="button" className="tm-icon-btn" style={{ width: 22, height: 22, fontSize: 14 }} onClick={() => setBoxes((p) => p.filter((x) => x.id !== b.id))}>×</button>
                        </div>
                      ))}
                      <button type="button" className="tm-mini-link" onClick={() => { setBoxes([]); setNmsStepIdx(null); }}>Clear all boxes</button>
                    </div>
                  )}
                </div>
              </article>
            )}

            {task === 'edges' && (
              <article className="tm-card tm-class-card">
                <div className="tm-class-head">
                  <div className="tm-class-title">
                    <h3>Source Feed</h3>
                    <span className="tm-pill-muted">Signal Lab</span>
                  </div>
                  <button type="button" className="tm-mini-link" data-testid="cvlab-edge-sample" onClick={() => setEdgeSrcUrl(makeSampleSceneDataUrl('edges'))}>Sample Photo</button>
                </div>
                <div className="tm-class-body">
                  {openCam === 'edges' && (
                    <InlineWebcamSnap
                      title="Webcam · Live / Snap"
                      allowLive
                      snapLabel="Snap Frame"
                      onCaptureDataUrl={(url) => setEdgeSrcUrl(url)}
                      onClose={() => setOpenCam('none')}
                      onNotice={onNotice}
                    />
                  )}
                  <div className="tm-tile-row">
                    <button
                      type="button"
                      className={`tm-source-tile is-wide ${openCam === 'edges' ? 'is-on' : ''}`}
                      data-testid="cvlab-cam-edges"
                      onClick={() => setOpenCam((c) => (c === 'edges' ? 'none' : 'edges'))}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                      <span>Webcam</span>
                    </button>
                    <label className="tm-source-tile is-wide">
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          const r = new FileReader();
                          r.onload = () => setEdgeSrcUrl(String(r.result));
                          r.readAsDataURL(f);
                        }}
                      />
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                      <span>Upload Photo</span>
                    </label>
                  </div>
                  {edgeStats && (
                    <div className="tm-adv-note">
                      Sharpness (Laplacian var): <strong>{edgeStats.sharpness.toFixed(0)}</strong> ({edgeStats.blurLabel}) · Edge density: <strong>{(edgeStats.edgeDensity * 100).toFixed(1)}%</strong>
                    </div>
                  )}
                </div>
              </article>
            )}
          </div>

          {/* ── COLUMN 2: MIDDLE CONTROLS CARD ─────────────────────────── */}
          <div className="tm-col-mid">
            <section className="tm-card tm-train-card" ref={midCardRef}>
              <div className="tm-train-top">
                <h3>{task === 'defect' ? 'Calibration' : task === 'bbox' ? 'Suppression' : 'Operators'}</h3>

                {task === 'defect' && (
                  <>
                    <button type="button" className="tm-btn-train" data-testid="cvlab-calibrate-btn" disabled={goodSamples.length < 2} onClick={() => void handleCalibrateDefect()}>
                      Calibrate Threshold
                    </button>
                    {defectStatus && <p className="tm-tune-note">{defectStatus}</p>}
                    {defectModel && (
                      <p className="tm-train-done">
                        Cutoff {(defectModel.cutoff * 100).toFixed(0)}% · FA {(defectModel.falseAlarmRate * 100).toFixed(0)}%
                      </p>
                    )}
                  </>
                )}

                {task === 'bbox' && (
                  <>
                    <button
                      type="button"
                      className="tm-btn-train"
                      data-testid="cvlab-autodetect-btn"
                      disabled={!sceneUrl || detecting}
                      onClick={() => void handleAutoDetect()}
                    >
                      {detecting ? 'Detecting…' : 'Auto-Detect (EfficientDet)'}
                    </button>
                    {detectStatus && <p className="tm-tune-note">{detectStatus}</p>}
                    <div className="tm-track-toggle">
                      <button type="button" className={nmsMode === 'hard' ? 'is-on' : ''} onClick={() => { setNmsMode('hard'); setNmsStepIdx(null); }}>Hard NMS</button>
                      <button type="button" className={nmsMode === 'soft' ? 'is-on' : ''} data-testid="cvlab-softnms-btn" onClick={() => { setNmsMode('soft'); setNmsStepIdx(null); }}>Soft-NMS</button>
                    </div>
                    <div className="tm-saliency-controls">
                      <button type="button" onClick={() => { setNmsPlaying(false); setNmsStepIdx((p) => (p === null ? 0 : Math.max(0, p - 1))); }}>Prev</button>
                      <button type="button" onClick={() => { if (nmsRes.steps.length === 0) return; setNmsPlaying((pl) => !pl); }}>{nmsPlaying ? 'Pause' : 'Play'}</button>
                      <button type="button" onClick={() => { setNmsPlaying(false); setNmsStepIdx((p) => (p === null ? 0 : Math.min(nmsRes.steps.length - 1, p + 1))); }}>Step</button>
                      <button type="button" onClick={() => { setNmsPlaying(false); setNmsStepIdx(null); }}>All</button>
                    </div>
                    {activeStep && (
                      <p className="tm-tune-note" data-testid="cvlab-nms-step">
                        Step {activeStep.step}/{nmsRes.steps.length}: <strong>{activeStep.candidateId}</strong> — {activeStep.reason}
                      </p>
                    )}
                  </>
                )}

                {task === 'edges' && (
                  <>
                    <label className="tm-adv-row is-stacked">
                      <span>Operator</span>
                      <select value={edgeOp} onChange={(e) => setEdgeOp(e.target.value as EdgeOperator)}>
                        <option value="scharr">Scharr 3×3 (accurate ★)</option>
                        <option value="sobel">Sobel 3×3</option>
                        <option value="roberts">Roberts 2×2 (fast)</option>
                      </select>
                    </label>
                    <label className="tm-slider">
                      <div><span>Edge Threshold</span><b>{edgeThr.toFixed(2)}</b></div>
                      <input type="range" min={0.05} max={0.6} step={0.01} value={edgeThr} onChange={(e) => setEdgeThr(Number(e.target.value))} />
                    </label>
                    <label className="tm-slider">
                      <div><span>Palette Colors</span><b>{paletteK}</b></div>
                      <input type="range" min={3} max={8} step={1} value={paletteK} onChange={(e) => setPaletteK(Number(e.target.value))} />
                    </label>
                  </>
                )}
              </div>

              <div className="tm-adv-wrap">
                {task !== 'edges' && (
                  <>
                    <button type="button" className={`tm-adv-toggle ${advOpen ? 'is-open' : ''}`} onClick={() => setAdvOpen((v) => !v)}>
                      <span>Advanced</span>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d={advOpen ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
                      </svg>
                    </button>
                    {advOpen && (
                      <div className="tm-adv-body">
                        {task === 'defect' ? (
                          <>
                            <label className="tm-adv-row is-stacked">
                              <span>Algorithm</span>
                              <select value={defectAlgo} onChange={(e) => setDefectAlgo(e.target.value as DefectAlgo)}>
                                <option value="knn">k-NN Distance (k=3 ★)</option>
                                <option value="centroid">Cosine Centroid</option>
                                <option value="mahalanobis">Diagonal Mahalanobis</option>
                              </select>
                            </label>
                            <label className="tm-adv-row is-stacked">
                              <span>Backbone</span>
                              <select value={defectBackbone} onChange={(e) => setDefectBackbone(e.target.value as ImageBackboneMode)}>
                                <option value="mobilenetv3">MobileNetV3-Small ★</option>
                                <option value="baseline72">Offline 72-dim Baseline</option>
                              </select>
                            </label>
                            <label className="tm-slider">
                              <div><span>Sensitivity (μ − Nσ)</span><b>{sigmaMult.toFixed(1)}σ</b></div>
                              <input type="range" min={1.0} max={3.5} step={0.1} value={sigmaMult} onChange={(e) => setSigmaMult(Number(e.target.value))} />
                            </label>
                          </>
                        ) : (
                          <>
                            <label className="tm-slider">
                              <div><span>IoU Threshold</span><b>{iouThr.toFixed(2)}</b></div>
                              <input type="range" min={0.1} max={0.9} step={0.05} value={iouThr} onChange={(e) => setIouThr(Number(e.target.value))} />
                            </label>
                            <label className="tm-slider">
                              <div><span>Confidence Cutoff</span><b>{confThr.toFixed(2)}</b></div>
                              <input type="range" min={0.05} max={0.9} step={0.05} value={confThr} onChange={(e) => setConfThr(Number(e.target.value))} />
                            </label>
                            {nmsMode === 'soft' && (
                              <label className="tm-slider">
                                <div><span>Soft-NMS σ</span><b>{softSigma.toFixed(2)}</b></div>
                                <input type="range" min={0.1} max={1.2} step={0.05} value={softSigma} onChange={(e) => setSoftSigma(Number(e.target.value))} />
                              </label>
                            )}
                            <label className="tm-switch">
                              <input type="checkbox" checked={drawGtMode} onChange={(e) => setDrawGtMode(e.target.checked)} />
                              <span>Draw as Ground Truth (GT)</span>
                            </label>
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}

                <button type="button" className="tm-hood-btn" data-testid="cvlab-hood-btn" onClick={() => setHoodOpen((v) => !v)}>
                  <span>Under the hood</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5 20V10M12 20V4M19 20v-7" />
                  </svg>
                </button>
              </div>
            </section>
          </div>

          {/* ── COLUMN 3: RIGHT OUTPUT / INTERACTIVE PREVIEW CARD ──────── */}
          <div className="tm-col-right">
            <section className="tm-card tm-preview-card" ref={rightCardRef}>
              <div className="tm-preview-head">
                <h3>{task === 'defect' ? 'Inspector' : task === 'bbox' ? 'Scene Canvas' : 'Analysis'}</h3>
                {task === 'defect' && defectModel && (
                  <button type="button" className="tm-btn-export" onClick={() => downloadBlob('defect_model.json', JSON.stringify({ algo: defectModel.algo, cutoff: defectModel.cutoff, falseAlarmRate: defectModel.falseAlarmRate, backbone: defectBackboneUsed }, null, 2))}>
                    Export JSON
                  </button>
                )}
                {task === 'bbox' && boxes.length > 0 && (
                  <button type="button" className="tm-btn-export" onClick={() => downloadBlob('boxes_coco.json', JSON.stringify({ images: [{ id: 1, file_name: 'scene.png' }], annotations: nmsRes.kept.map((b, i) => ({ id: i + 1, category: b.label, bbox: [b.x, b.y, b.w, b.h], score: b.score })) }, null, 2))}>
                    COCO JSON
                  </button>
                )}
                {task === 'edges' && edgeStats && (
                  <button type="button" className="tm-btn-export" onClick={() => downloadBlob('palette.css', `:root {\n${edgeStats.palette.map((s, i) => `  --color-${i + 1}: ${s.hex};`).join('\n')}\n}\n`, 'text/css')}>
                    Export CSS
                  </button>
                )}
              </div>

              <div className="tm-preview-body">
                {task === 'defect' && (
                  !defectModel ? (
                    <p className="tm-muted-sm">Upload Good references and click <strong>Calibrate Threshold</strong>.</p>
                  ) : scoredQueue.length === 0 ? (
                    <p className="tm-muted-sm">Upload Test Items on the left to inspect them against the calibrated cutoff ({(defectModel.cutoff * 100).toFixed(0)}%).</p>
                  ) : (
                    <>
                      <div className="tm-stack" style={{ gap: 8 }}>
                        {scoredQueue.map(({ sample, result }) => (
                          <button
                            key={sample.id}
                            type="button"
                            className={`tm-cvlab-qrow ${selectedTestId === sample.id ? 'is-sel' : ''}`}
                            onClick={() => void inspectDiff(sample, result.nearestRefIdx)}
                          >
                            <img src={sample.dataUrl} alt="" />
                            <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                                <strong>{(result.similarity * 100).toFixed(0)}% sim</strong>
                                <span className={`tm-cvlab-status is-${result.status.toLowerCase()}`}>{result.status}</span>
                              </div>
                              <div className="tm-prob-track" style={{ height: 7, marginTop: 4 }}>
                                <i style={{ width: `${Math.round(result.similarity * 100)}%`, background: result.status === 'PASS' ? 'var(--tm-ok)' : result.status === 'BORDERLINE' ? '#f59e0b' : 'var(--tm-err)' }} />
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                      {diffHeatmap && (
                        <div className="tm-saliency-box">
                          <div className="tm-saliency-head"><strong>Diff Heatmap (8×8)</strong><span>vs nearest Good ref</span></div>
                          <div className="tm-saliency-frame">
                            <img src={diffHeatmap.testUrl} alt="Diff preview" />
                            <div className="tm-saliency-grid" style={{ gridTemplateColumns: `repeat(${diffHeatmap.gridSize}, 1fr)`, gridTemplateRows: `repeat(${diffHeatmap.gridSize}, 1fr)` }}>
                              {diffHeatmap.diffs.map((d, i) => (
                                <div key={i} style={{ background: `rgba(217, 48, 37, ${(d * 0.65).toFixed(2)})` }} />
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )
                )}

                {task === 'bbox' && (
                  <>
                    <div className="tm-track-toggle" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                      <button type="button" className={bboxView === 'kept' ? 'is-on' : ''} onClick={() => setBboxView('kept')}>Kept ({nmsRes.kept.length})</button>
                      <button type="button" className={bboxView === 'suppressed' ? 'is-on' : ''} onClick={() => setBboxView('suppressed')}>Supp ({nmsRes.suppressed.length})</button>
                      <button type="button" className={bboxView === 'raw' ? 'is-on' : ''} onClick={() => setBboxView('raw')}>Raw ({predBoxes.length})</button>
                    </div>
                    <div
                      ref={bboxStageRef}
                      className="tm-cvlab-scene"
                      style={{ touchAction: 'none' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (!sceneUrl || !bboxStageRef.current || !activeLabel) return;
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        const r = bboxStageRef.current.getBoundingClientRect();
                        const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                        const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
                        setDragBox({ x0: x, y0: y, x1: x, y1: y });
                      }}
                      onPointerMove={(e) => {
                        if (!dragBox || !bboxStageRef.current) return;
                        e.stopPropagation();
                        const r = bboxStageRef.current.getBoundingClientRect();
                        setDragBox((d) => d ? { ...d, x1: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y1: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) } : null);
                      }}
                      onPointerUp={(e) => {
                        if (!dragBox) return;
                        e.stopPropagation();
                        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        const x = Math.min(dragBox.x0, dragBox.x1);
                        const y = Math.min(dragBox.y0, dragBox.y1);
                        const w = Math.abs(dragBox.x1 - dragBox.x0);
                        const h = Math.abs(dragBox.y1 - dragBox.y0);
                        setDragBox(null);
                        if (w >= 0.04 && h >= 0.04) {
                          setBoxes((p) => [
                            ...p,
                            { id: `${drawGtMode ? 'g' : 'b'}${p.length + 1}`, label: activeLabel, x, y, w, h, score: drawGtMode ? 1 : 0.85, isGroundTruth: drawGtMode },
                          ]);
                        }
                      }}
                    >
                      {sceneUrl ? (
                        <img src={sceneUrl} alt="Detection scene" draggable={false} />
                      ) : (
                        <div className="tm-muted-sm" style={{ padding: 28, textAlign: 'center' }}>Click <strong>Sample Scene</strong> or upload a photo, then click-drag to draw boxes.</div>
                      )}
                      {visibleBoxes.map((b) => {
                        const isSup = activeStep?.suppressedIds.includes(b.id);
                        const score = nmsRes.finalScores[b.id] ?? b.score;
                        return (
                          <div
                            key={b.id}
                            className={`tm-cvlab-box ${isSup ? 'is-sup' : ''}`}
                            style={{
                              left: `${b.x * 100}%`,
                              top: `${b.y * 100}%`,
                              width: `${b.w * 100}%`,
                              height: `${b.h * 100}%`,
                              borderColor: labelColor(b.label),
                            }}
                          >
                            <span style={isSup ? { top: 'auto', bottom: -17, background: 'var(--tm-fg-3)' } : { background: labelColor(b.label) }}>
                              {b.id} {b.label} {Math.round(score * 100)}%
                            </span>
                          </div>
                        );
                      })}
                      {showGtBoxes && gtBoxes.map((g) => (
                        <div
                          key={g.id}
                          className="tm-cvlab-box"
                          style={{
                            left: `${g.x * 100}%`,
                            top: `${g.y * 100}%`,
                            width: `${g.w * 100}%`,
                            height: `${g.h * 100}%`,
                            borderColor: '#10b981',
                            borderStyle: 'dotted',
                          }}
                        >
                          <span style={{ top: 'auto', bottom: -17, background: '#10b981' }}>
                            GT {g.label}
                          </span>
                        </div>
                      ))}
                      {dragBox && (
                        <div
                          className="tm-cvlab-box"
                          style={{
                            left: `${Math.min(dragBox.x0, dragBox.x1) * 100}%`,
                            top: `${Math.min(dragBox.y0, dragBox.y1) * 100}%`,
                            width: `${Math.abs(dragBox.x1 - dragBox.x0) * 100}%`,
                            height: `${Math.abs(dragBox.y1 - dragBox.y0) * 100}%`,
                            borderColor: labelColor(activeLabel),
                          }}
                        />
                      )}
                    </div>
                    <p className="tm-muted-sm" style={{ textAlign: 'center' }}>
                      {activeLabel ? <>Drag on image to add a <strong>{activeLabel}</strong>{drawGtMode ? ' (GT)' : ''} box.</> : 'Add a label on the left before drawing boxes.'}
                    </p>
                  </>
                )}

                {task === 'edges' && (
                  !edgeSrcUrl ? (
                    <p className="tm-muted-sm">Click <strong>Sample Photo</strong> or upload an image to inspect edges, blur, and dominant palette.</p>
                  ) : (
                    <>
                      <div className="tm-track-toggle" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                        <button type="button" className={edgeView === 'edges' ? 'is-on' : ''} onClick={() => setEdgeView('edges')}>Edges</button>
                        <button type="button" className={edgeView === 'overlay' ? 'is-on' : ''} onClick={() => setEdgeView('overlay')}>Overlay</button>
                        <button type="button" className={edgeView === 'original' ? 'is-on' : ''} onClick={() => setEdgeView('original')}>Original</button>
                      </div>
                      <canvas ref={edgeCanvasRef} className="tm-cvlab-edge-cv" style={{ objectFit: 'contain' }} />
                      {edgeStats && (
                        <div className="tm-cvlab-swatches">
                          {edgeStats.palette.map((s) => (
                            <button
                              key={s.hex}
                              type="button"
                              className="tm-cvlab-swatch"
                              title={`Copy ${s.hex}`}
                              onClick={() => {
                                void navigator.clipboard?.writeText(s.hex).catch(() => {});
                                onNotice(`Copied ${s.hex} (${s.pct}%)`, 'success');
                              }}
                            >
                              <i style={{ background: s.hex }} />
                              <span>{s.hex}</span>
                              <small>{s.pct}%</small>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )
                )}
              </div>
            </section>
          </div>
          </>
          )}
        </div>
      </div>

      {/* Side-by-side Under the hood drawer (reuses exact .tm-hood shell!) */}
      {hoodOpen && (
        <aside className="tm-hood" data-testid="cvlab-hood" aria-label="CV Lab diagnostics">
          <div className="tm-hood-head">
            <h3>Under the hood</h3>
            <button type="button" className="tm-icon-btn" aria-label="Close Under the hood" onClick={() => setHoodOpen(false)}>×</button>
          </div>
          <div className="tm-hood-body">
            {task === 'splat' && splatHoodNode}
            {task === 'ocr' && ocrHoodNode}
            {task === 'cutout' && cutoutHoodNode}
            {task === 'defect' && (
              defectModel ? (() => {
                const passCnt = scoredQueue.filter((q) => q.result.status === 'PASS').length;
                const borderCnt = scoredQueue.filter((q) => q.result.status === 'BORDERLINE').length;
                const defCnt = scoredQueue.filter((q) => q.result.status === 'DEFECT').length;
                return (
                <div className="tm-stack">
                  <div className="tm-kpis is-6">
                    <div><small>Cutoff</small><b>{(defectModel.cutoff * 100).toFixed(0)}%</b></div>
                    <div><small>LOO Mean</small><b>{(defectModel.meanScore * 100).toFixed(0)}%</b></div>
                    <div><small>LOO Std</small><b>{(defectModel.stdScore * 100).toFixed(1)}%</b></div>
                    <div><small>False Alarm</small><b>{(defectModel.falseAlarmRate * 100).toFixed(0)}%</b></div>
                    <div><small>Pass</small><b>{passCnt}</b></div>
                    <div><small>Defect</small><b>{defCnt}</b></div>
                  </div>
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>Inspection Breakdown</strong><span>{defectBackboneUsed}</span></div>
                    <DonutGauge
                      centerValue={scoredQueue.length > 0 ? `${Math.round((passCnt / scoredQueue.length) * 100)}%` : `${Math.round(defectModel.cutoff * 100)}%`}
                      centerLabel={scoredQueue.length > 0 ? 'pass rate' : 'cutoff'}
                      segments={
                        scoredQueue.length > 0
                          ? [
                              { label: 'Pass', value: passCnt, color: 'var(--tm-ok)' },
                              { label: 'Borderline', value: borderCnt, color: '#f59e0b' },
                              { label: 'Defect', value: defCnt, color: 'var(--tm-err)' },
                            ]
                          : [
                              { label: 'Good refs', value: goodSamples.length, color: 'var(--tm-ok)' },
                              { label: 'False alarm', value: Math.max(0.01, defectModel.falseAlarmRate * goodSamples.length), color: '#f59e0b' },
                            ]
                      }
                    />
                    <div className="tm-meta-grid">
                      <div><small>Algorithm</small><b>{defectModel.algo === 'knn' ? 'k-NN (k=3)' : defectModel.algo === 'centroid' ? 'Cosine Centroid' : 'Mahalanobis'}</b></div>
                      <div><small>Sensitivity</small><b>μ − {sigmaMult.toFixed(1)}σ</b></div>
                      <div><small>Good Refs</small><b>{goodSamples.length} ({goodBurst.uniqueCount} unique)</b></div>
                      <div><small>Queue</small><b>{testSamples.length} ({borderCnt} borderline)</b></div>
                    </div>
                  </div>
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>LOO vs Test Similarity Curve</strong><span>cutoff {(defectModel.cutoff * 100).toFixed(0)}%</span></div>
                    <SmoothAreaChart
                      height={122}
                      yTickFmt={(v) => v.toFixed(0)}
                      xLabels={['0%', '50%', '100%']}
                      markerPct={defectModel.cutoff * 100}
                      markerLabel={`cut ${(defectModel.cutoff * 100).toFixed(0)}%`}
                      series={[
                        {
                          label: 'Good (LOO)',
                          color: 'var(--tm-ok)',
                          fillOpacity: 0.22,
                          values: Array.from({ length: 10 }, (_, bin) =>
                            defectModel.looScores.filter((s) => s >= bin / 10 && s < (bin + 1) / 10 + (bin === 9 ? 0.01 : 0)).length
                          ),
                        },
                        ...(scoredQueue.length > 0
                          ? [{
                              label: 'Test Queue',
                              color: 'var(--tm-accent)',
                              fillOpacity: 0.2,
                              values: Array.from({ length: 10 }, (_, bin) =>
                                scoredQueue.filter((q) => q.result.similarity >= bin / 10 && q.result.similarity < (bin + 1) / 10 + (bin === 9 ? 0.01 : 0)).length
                              ),
                            }]
                          : []),
                      ]}
                    />
                    <div className="tm-loss-stats">
                      <span><i style={{ background: 'var(--tm-ok)' }} />Good (LOO)</span>
                      {scoredQueue.length > 0 && <span><i style={{ background: 'var(--tm-accent)' }} />Test Queue</span>}
                    </div>
                  </div>
                  {scoredQueue.length > 0 && (
                    <div className="tm-hood-box">
                      <div className="tm-hood-box-head"><strong>Worst-First Queue</strong><span>live scores</span></div>
                      <table className="tm-perclass-tbl">
                        <thead><tr><th>Item</th><th>Sim</th><th>Dist</th><th>Status</th></tr></thead>
                        <tbody>
                          {scoredQueue.slice(0, 8).map((q, idx) => (
                            <tr key={q.sample.id}>
                              <td>#{idx + 1}</td>
                              <td>{(q.result.similarity * 100).toFixed(1)}%</td>
                              <td>{q.result.distance.toFixed(3)}</td>
                              <td>{q.result.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                );
              })() : (
                <p className="tm-empty-note">Calibrate a Normal reference set to inspect live leave-one-out metrics, cutoff line, and score histogram.</p>
              )
            )}

            {task === 'bbox' && (
              <div className="tm-stack">
                <div className="tm-kpis is-6">
                  <div><small>Kept</small><b>{nmsRes.kept.length}</b></div>
                  <div><small>Suppressed</small><b>{nmsRes.suppressed.length}</b></div>
                  <div><small>Raw Boxes</small><b>{predBoxes.length}</b></div>
                  <div><small>GT Boxes</small><b>{gtBoxes.length}</b></div>
                  <div><small>mAP@0.5</small><b>{mapRes ? `${(mapRes.map50 * 100).toFixed(0)}%` : 'N/A'}</b></div>
                  <div><small>Hard Negs</small><b>{hardNegs.length}</b></div>
                </div>
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Suppression Ratio &amp; Spec</strong><span>{nmsRes.steps.length} steps</span></div>
                  <SegmentedBar
                    segments={[
                      { label: 'Kept', value: nmsRes.kept.length, color: 'var(--tm-ok)' },
                      { label: 'Suppressed', value: nmsRes.suppressed.length, color: '#f59e0b' },
                      { label: 'Ground Truth', value: gtBoxes.length, color: 'var(--tm-accent)' },
                    ]}
                  />
                  <div className="tm-meta-grid">
                    <div><small>Mode</small><b>{nmsMode === 'hard' ? 'Hard NMS' : `Soft-NMS (σ=${softSigma.toFixed(2)})`}</b></div>
                    <div><small>IoU / Conf</small><b>{iouThr.toFixed(2)} / {confThr.toFixed(2)}</b></div>
                    <div><small>Labels</small><b>{labels.length} active</b></div>
                    <div><small>Active Step</small><b>{activeStep ? `#${activeStep.step}` : 'All'}</b></div>
                  </div>
                </div>
                {mapRes && mapRes.perClass.length > 0 && (
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>PR Curve &amp; Per-Class AP@0.5</strong><span>{(mapRes.map50 * 100).toFixed(1)}%</span></div>
                    {mapRes.prPoints.length >= 2 && (
                      <SmoothAreaChart
                        height={116}
                        maxY={1}
                        yTickFmt={(v) => `${Math.round(v * 100)}%`}
                        xLabels={['0% rec', '50% rec', '100% rec']}
                        series={[
                          { label: 'Precision', color: 'var(--tm-accent)', values: mapRes.prPoints.map((p) => p.y), fillOpacity: 0.24 },
                        ]}
                      />
                    )}
                    <table className="tm-perclass-tbl">
                      <thead><tr><th>Label</th><th>GT</th><th>AP@0.5</th></tr></thead>
                      <tbody>
                        {mapRes.perClass.map((c) => (
                          <tr key={c.label}><td>{c.label}</td><td>{c.gtCount}</td><td>{(c.ap * 100).toFixed(1)}%</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="tm-hood-box">
                  <div className="tm-hood-box-head"><strong>Pairwise IoU Matrix</strong><span>max 6×6</span></div>
                  {predBoxes.length === 0 ? (
                    <p className="tm-muted-sm">Add prediction boxes (leave GT unchecked) to inspect pairwise IoU overlap.</p>
                  ) : (
                    <div className="tm-iou-grid" style={{ gridTemplateColumns: `28px repeat(${Math.min(6, predBoxes.length)}, 1fr)` }}>
                      <div />
                      {predBoxes.slice(0, 6).map((b) => <div key={`h-${b.id}`} className="tm-iou-hdr">{b.id}</div>)}
                      {iouMatrix.slice(0, 6).flatMap((row, r) => [
                        <div key={`r-${predBoxes[r].id}`} className="tm-iou-hdr">{predBoxes[r].id}</div>,
                        ...row.slice(0, 6).map((val, c) => (
                          <div key={`${r}-${c}`} className="tm-cm-cell" style={{ background: `rgba(25, 103, 210, ${(val * 0.55).toFixed(2)})`, padding: '6px 2px' }}>
                            <b style={{ fontSize: 10.5 }}>{val.toFixed(2)}</b>
                          </div>
                        )),
                      ])}
                    </div>
                  )}
                </div>
                {nmsRes.steps.length > 0 && (
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>NMS Step Trace</strong><span>{nmsMode}</span></div>
                    <table className="tm-perclass-tbl">
                      <thead><tr><th>#</th><th>Box</th><th>IoU</th><th>Action</th></tr></thead>
                      <tbody>
                        {nmsRes.steps.slice(0, 8).map((s) => (
                          <tr key={s.step}>
                            <td>{s.step}</td>
                            <td>{s.candidateId}</td>
                            <td>{s.maxIoU.toFixed(2)}</td>
                            <td>{s.kept ? 'KEPT' : 'SUPP'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {task === 'edges' && (
              edgeStats ? (() => {
                const totalPx = Math.max(1, edgeStats.histogram.reduce((a, b) => a + b, 0));
                const flatPct = (edgeStats.histogram[0] / totalPx) * 100;
                const displayVals = gradLogScale
                  ? edgeStats.histogram.map((c) => Math.log1p(c))
                  : edgeStats.histogram.map((c, i) => (i === 0 ? 0 : c));
                const luma = 0.299 * edgeStats.channelMeans.r + 0.587 * edgeStats.channelMeans.g + 0.114 * edgeStats.channelMeans.b;
                return (
                <div className="tm-stack">
                  <div className="tm-kpis is-6">
                    <div><small>Sharpness</small><b>{edgeStats.sharpness.toFixed(0)}</b></div>
                    <div><small>Edge %</small><b>{(edgeStats.edgeDensity * 100).toFixed(1)}%</b></div>
                    <div><small>Status</small><b>{edgeStats.blurLabel}</b></div>
                    <div><small>Mean Mag</small><b>{edgeStats.meanMagnitude.toFixed(3)}</b></div>
                    <div><small>Palette</small><b>{edgeStats.palette.length} cols</b></div>
                    <div><small>Size</small><b>{edgeStats.width}×{edgeStats.height}</b></div>
                  </div>
                  <div className="tm-hood-box" data-testid="cvlab-grad-hist">
                    <div className="tm-hood-box-head">
                      <strong>Gradient Density Curve</strong>
                      <button type="button" className="tm-mini-link" onClick={() => setGradLogScale((v) => !v)}>
                        {gradLogScale ? 'Log scale' : 'Non-flat only'}
                      </button>
                    </div>
                    <p className="tm-muted-sm" style={{ fontSize: 10.4 }}>
                      {flatPct.toFixed(0)}% flat pixels (bin 0). {gradLogScale ? 'Log scale keeps subtle edge bins visible.' : 'Bin 0 hidden so real edges stand out.'}
                    </p>
                    <SmoothAreaChart
                      height={120}
                      yTickFmt={(v) => (gradLogScale ? v.toFixed(1) : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0))}
                      xLabels={['0.00', `thr ${edgeThr.toFixed(2)}`, '1.00']}
                      markerPct={edgeThr * 100}
                      markerLabel={`thr ${edgeThr.toFixed(2)}`}
                      series={[{ label: 'Gradient', color: 'var(--tm-accent)', values: displayVals, fillOpacity: 0.24 }]}
                    />
                  </div>
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>Color Palette Proportion</strong><span>K-Means++</span></div>
                    <SegmentedBar
                      height={14}
                      segments={edgeStats.palette.map((s) => ({ label: s.hex, value: s.pct, color: s.hex }))}
                    />
                  </div>
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>RGB Channel Means</strong><span>Luma {luma.toFixed(0)}</span></div>
                    <div className="tm-stack" style={{ gap: 6 }}>
                      {[
                        { label: 'Red', val: edgeStats.channelMeans.r, col: '#ef4444' },
                        { label: 'Green', val: edgeStats.channelMeans.g, col: '#10b981' },
                        { label: 'Blue', val: edgeStats.channelMeans.b, col: '#3b82f6' },
                      ].map((ch) => (
                        <div key={ch.label} className="tm-bar-row" style={{ gridTemplateColumns: '48px 1fr 40px' }}>
                          <span>{ch.label}</span>
                          <div className="tm-bar-track"><i style={{ width: `${Math.round((ch.val / 255) * 100)}%`, background: ch.col }} /></div>
                          <span className="tm-mono">{ch.val.toFixed(0)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>Palette Table</strong><span>K-Means++</span></div>
                    <table className="tm-perclass-tbl">
                      <thead><tr><th>Hex</th><th>RGB</th><th>Share</th></tr></thead>
                      <tbody>
                        {edgeStats.palette.map((s) => (
                          <tr key={s.hex}>
                            <td style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <i style={{ width: 9, height: 9, borderRadius: 2, background: s.hex, display: 'inline-block', border: '1px solid rgba(0,0,0,0.15)' }} />
                              {s.hex}
                            </td>
                            <td>{s.rgb.join(',')}</td>
                            <td>{s.pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="tm-hood-box">
                    <div className="tm-hood-box-head"><strong>Kernel Matrix</strong><span>{EDGE_KERNELS[edgeOp].name}</span></div>
                    <pre className="tm-code" style={{ maxHeight: 200 }}>
                      {`Gx:\n${EDGE_KERNELS[edgeOp].gx.map((r) => r.map((v) => String(v).padStart(4)).join('')).join('\n')}\n\nGy:\n${EDGE_KERNELS[edgeOp].gy.map((r) => r.map((v) => String(v).padStart(4)).join('')).join('\n')}`}
                    </pre>
                  </div>
                </div>
                );
              })() : (
                <p className="tm-empty-note">Snap or upload a photo to inspect live gradient distributions, RGB balance, palette table, and kernel matrices.</p>
              )
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
