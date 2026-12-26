/**
 * StudioMLView.tsx — Authentic Teachable Machine-Style 3-Column ML Studio
 *
 * Faithfully matches the live-inspected Google Teachable Machine workspace:
 *  - Floating top-left header pill (≡ Menu + ExNihilo ML)
 *  - New Project picker (Tabular Data Project · Image Project · Audio/Pose coming next)
 *  - Calm 3-column connected dataflow on neutral canvas:
 *      Column 1: Class / Data Source cards (+ dashed "Add a class" card)
 *      Column 2: Training card (Train Model + collapsible Advanced accordion + Under the hood)
 *      Column 3: Preview card (Export Model + Input toggle + live Output probability bars)
 *  - Live DOM-measured SVG cubic Bézier connectors (midpoint control points, 0px drift)
 *  - Side-by-side "Under the hood" drawer (pushes canvas, never overlaps Preview!)
 *  - Inline full-featured Custom Dataset Builder modal/view (Blank Custom, Delete col, Rules, Preview)
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../../../styles/ml-studio.css';
import type {
  DatasetSpecV1,
  EpochSnapshot,
  MLFlowProjectV1,
  MLNodeKind,
  RawDataset,
  SplitDataset,
  TrainedModelArtifact,
} from '../../../types/ml';
import { ML_LIMITS } from '../../../types/ml';
import type { TableEntryDTO } from '../../../engine/worker/catalogAdapter';
import { DATASET_PRESETS } from '../../../engine/ml/generator/presets';
import { buildSqliteWriteStatements } from '../../../engine/ml/generator/datasetBuilder';
import {
  captureCroppedSample,
  computeImageOcclusionSaliency,
  cropSourceToCanvas,
  extractFeaturesFromImageData,
  IMAGE_FEATURE_COUNT,
  loadFileToImageSample,
  type ImageClassBucket,
  type OcclusionSaliencyResult,
} from '../../../engine/ml/image/imageFeatures';
import {
  embedDataUrlWithMobileNet,
  embedWithMobileNet,
  getImageEmbedder,
  type ImageBackboneMode,
} from '../../../engine/ml/image/imageEmbedder';
import {
  predictImageWithGuards,
  recommendImageAlgo,
  trainImageWithSplitGuard,
  type ImageHeadAlgo,
  type ImagePredictionMode,
  type TrainedImageBundle,
} from '../../../engine/ml/image/imageTrainer';
import { evaluateClassification } from '../../../engine/ml/core/metrics';
import {
  AUDIO_FEATURE_COUNT,
  buildDatasetFromAudioClasses,
  decodeAudioFileToSamples,
  extractAudioFeaturesFromPcm,
  humanizeAudioFeatureName,
  type AudioClassBucket,
} from '../../../engine/ml/audio/audioFeatures';
import {
  buildDatasetFromPoseClasses,
  detectHandSample,
  detectHandVideoFrame,
  detectPoseSample,
  detectPoseVideoFrame,
  drawHandSkeleton,
  drawPoseSkeleton,
  getHandLandmarker,
  getPoseLandmarker,
  humanizeHandFeatureName,
  humanizePoseFeatureName,
  POSE_FEATURE_COUNT,
  type PoseClassBucket,
  type PoseTrackMode,
} from '../../../engine/ml/pose/poseFeatures';
import { autoTuneHyperparams, type AutoTuneResult } from '../../../engine/ml/core/autoTune';
import { mlWorkerClient } from '../../../engine/ml/worker/MLWorkerClient';
import { runWhatIfPrediction } from '../../../engine/ml/tabular/explain';
import { predictSingleVector } from '../../../engine/ml/tabular/models';
import { transformSingleRow } from '../../../engine/ml/core/preprocessor';
import { loadSavedMlFlow, makeMlId, parseExmlImport, saveMlFlow } from '../../../utils/mlStorage';
import { exportExmlBundle } from '../../../utils/mlExporters';
import { parseTabularFile } from '../../../utils/tabularImporter';
import { sanitizeSqlIdentifier } from '../../../utils/mlValidation';
import { sqlWorkerClient } from '../../../engine/worker/SQLWorkerClient';
import { NeuralNetNodeGraph } from '../ml/NeuralNetNodeGraph';
import { createBlankDatasetSpec, DatasetBuilderSection } from '../ml/DatasetBuilderSection';
import { ImageClassCard } from '../ml/ImageClassCard';
import { AudioClassCard } from '../ml/AudioClassCard';
import { PoseClassCard } from '../ml/PoseClassCard';
import { CvLabView } from '../ml/CvLabView';
import { NlpStudioView } from '../ml/NlpStudioView';
import { MlClassView } from '../ml/class/MlClassView';
import { ExportModelModal, UnderTheHoodDrawer } from '../ml/TeachableOverlays';
import { useCanvasDragPan } from '../../../hooks/useCanvasDragPan';
import { emitCdoEvent } from '../../../engine/cdo/cdoBus';

export interface StudioMLViewProps {
  tables: TableEntryDTO[];
  studioTheme: 'dark' | 'light';
  activeThemeId?: string;
  onRefreshCatalog: () => Promise<void> | void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

type ProjectMode = 'picker' | 'tabular' | 'image' | 'audio' | 'pose' | 'cv_lab' | 'nlp' | 'ml_class';

interface WireGeom {
  id: string;
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const TOOLTIPS = {
  epochs:
    'One epoch means every sample in your training dataset has been fed through the model once. Higher epochs let the model learn more patterns until validation loss flattens.',
  batchSize:
    'Number of samples processed per training update. Smaller batches update more often; larger batches are smoother.',
  learningRate:
    'Be careful tweaking this number! Even small differences can have huge effects on how well your model learns.',
};

const TABULAR_MODELS: Array<{ kind: MLNodeKind; label: string }> = [
  { kind: 'train_nn', label: 'Neural Network (MLP)' },
  { kind: 'train_gbdt', label: 'GBDT Booster' },
  { kind: 'train_rf', label: 'Random Forest' },
  { kind: 'train_tree', label: 'Decision Tree' },
  { kind: 'train_linear', label: 'Linear / Logistic' },
  { kind: 'train_kmeans', label: 'K-Means PCA' },
];

const DEFAULT_IMAGE_CLASSES = (): ImageClassBucket[] => [
  { id: makeMlId('cls'), name: 'Class 1', enabled: true, samples: [] },
  { id: makeMlId('cls'), name: 'Class 2', enabled: true, samples: [] },
];

const DEFAULT_AUDIO_CLASSES = (): AudioClassBucket[] => [
  { id: makeMlId('acls'), name: 'Background Noise', enabled: true, locked: true, samples: [] },
  { id: makeMlId('acls'), name: 'Class 2', enabled: true, samples: [] },
];

const DEFAULT_POSE_CLASSES = (): PoseClassBucket[] => [
  { id: makeMlId('pcls'), name: 'Class 1', enabled: true, samples: [] },
  { id: makeMlId('pcls'), name: 'Class 2', enabled: true, samples: [] },
];

const CLASS_COLORS = ['#E67701', '#1967D2', '#0D9488', '#D97706', '#7C3AED', '#DC2626'];

function makeCubic(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mid.toFixed(1)} ${y1.toFixed(1)}, ${mid.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

const HelpTip: React.FC<{ text: string }> = ({ text }) => (
  <span className="tm-tip" title={text} aria-label={text}>?</span>
);

export const StudioMLView: React.FC<StudioMLViewProps> = ({
  tables,
  studioTheme,
  activeThemeId,
  onRefreshCatalog,
  onNotice,
}) => {
  // Top-level studio mode (defaults cleanly to New Project picker matching Teachable Machine)
  const [mode, setMode] = useState<ProjectMode>('picker');
  const [menuOpen, setMenuOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Project persistence (for .exml save/load compatibility)
  const [project, setProject] = useState<MLFlowProjectV1>(loadSavedMlFlow);
  const [tabularSource, setTabularSource] = useState<'builder' | 'sql' | 'csv'>('builder');
  const [selectedTable, setSelectedTable] = useState<string>(tables[0]?.tableName ?? '');
  const [datasetSpec, setDatasetSpec] = useState<DatasetSpecV1>(() => JSON.parse(JSON.stringify(DATASET_PRESETS[0])));
  const [csvDataset, setCsvDataset] = useState<RawDataset | null>(null);
  const [sourcePane, setSourcePane] = useState<'none' | 'sql' | 'csv'>('none');

  // Split & Prep state
  const [targetColumn, setTargetColumn] = useState<string>('churned');
  const [splitStrategy, setSplitStrategy] = useState<'stratified' | 'random' | 'chronological'>('stratified');
  const [trainPct, setTrainPct] = useState(70);
  const [valPct, setValPct] = useState(15);
  const [excludedCols, setExcludedCols] = useState<string[]>([]);
  const [splitExpanded, setSplitExpanded] = useState(false);

  // Image / Audio / Pose Project classes & live preview state
  const [imageClasses, setImageClasses] = useState<ImageClassBucket[]>(DEFAULT_IMAGE_CLASSES);
  const [audioClasses, setAudioClasses] = useState<AudioClassBucket[]>(DEFAULT_AUDIO_CLASSES);
  const [poseClasses, setPoseClasses] = useState<PoseClassBucket[]>(DEFAULT_POSE_CLASSES);
  const [poseTrackMode, setPoseTrackMode] = useState<PoseTrackMode>('body');
  const [previewInputOn, setPreviewInputOn] = useState(true);
  const [previewImageSource, setPreviewImageSource] = useState<'file' | 'webcam'>('file');
  const [previewFlip, setPreviewFlip] = useState(true);
  const [previewImageDataUrl, setPreviewImageDataUrl] = useState<string | null>(null);
  const [previewImageFeatures, setPreviewImageFeatures] = useState<number[] | null>(null);
  const [previewAudioFeatures, setPreviewAudioFeatures] = useState<number[] | null>(null);
  const [previewPoseFeatures, setPreviewPoseFeatures] = useState<number[] | null>(null);
  const [previewAudioSource, setPreviewAudioSource] = useState<'mic' | 'file'>('mic');
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const previewPoseOverlayRef = useRef<HTMLCanvasElement>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);

  // Image Phase 1 Guardrails, Semantic MobileNetV3, Multi-Label & Interactive Occlusion Saliency
  const [imageBackbone, setImageBackbone] = useState<ImageBackboneMode>('mobilenetv3');
  const [imagePredMode, setImagePredMode] = useState<ImagePredictionMode>('multi');
  const [imageAlgo, setImageAlgo] = useState<'auto' | ImageHeadAlgo>('auto');
  const [centerFocus, setCenterFocus] = useState(false);
  const [abstentionThr, setAbstentionThr] = useState(0.6);
  const [salGrid, setSalGrid] = useState<4 | 6 | 8>(4);
  const [imageBundle, setImageBundle] = useState<TrainedImageBundle | null>(null);
  const [imageTrainStatus, setImageTrainStatus] = useState<string | null>(null);
  const [previewImageCrops, setPreviewImageCrops] = useState<{
    full?: number[];
    left?: number[] | null;
    right?: number[] | null;
  } | null>(null);
  const [saliency, setSaliency] = useState<OcclusionSaliencyResult | null>(null);
  const [saliencyLabel, setSaliencyLabel] = useState<string>('');
  const [salCellIdx, setSalCellIdx] = useState<number | null>(null);
  const [salOpen, setSalOpen] = useState(false);
  const [salPlaying, setSalPlaying] = useState(false);
  const [salComputing, setSalComputing] = useState(false);

  // Model & Training Hyperparameters
  const [trainKind, setTrainKind] = useState<MLNodeKind>('train_nn');
  const [epochs, setEpochs] = useState(50);
  const [batchSize, setBatchSize] = useState(16);
  const [learningRate, setLearningRate] = useState(0.01);
  const [hiddenLayers, setHiddenLayers] = useState<number[]>([6, 4]);
  const [activation, setActivation] = useState<'relu' | 'tanh' | 'sigmoid'>('relu');
  const [l2Lambda, setL2Lambda] = useState(0.008);
  const [nTrees, setNTrees] = useState(55);
  const [maxDepth, setMaxDepth] = useState(3);
  const [kClusters, setKClusters] = useState(3);
  const [threshold, setThreshold] = useState(0.5);
  const [autoTuneOnTrain, setAutoTuneOnTrain] = useState(true);
  const [lastTuneNote, setLastTuneNote] = useState<string | null>(null);

  // Animated expanding Neural Network training state
  const [nnAnimActive, setNnAnimActive] = useState(false);
  const nnPlayTimersRef = useRef<number[]>([]);

  // Runtime ML state
  const [rawDataset, setRawDataset] = useState<RawDataset | null>(null);
  const [splitDataset, setSplitDataset] = useState<SplitDataset | null>(null);
  const [artifact, setArtifact] = useState<TrainedModelArtifact | null>(null);
  const [liveEpoch, setLiveEpoch] = useState<EpochSnapshot | null>(null);
  const [isTraining, setIsTraining] = useState(false);
  const [whatIfRow, setWhatIfRow] = useState<Record<string, string | number | boolean | null>>({});

  // Connector geometry refs
  const { scrollRef: panStageRef, panning: stagePanning, panHandlers: stagePanHandlers } = useCanvasDragPan<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement>(null);
  const leftCardRefs = useRef<Record<string, HTMLElement | null>>({});
  const trainCardRef = useRef<HTMLElement>(null);
  const previewCardRef = useRef<HTMLElement>(null);
  const [wires, setWires] = useState<WireGeom[]>([]);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 1200, h: 760 });
  const importFileRef = useRef<HTMLInputElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  // Sync palette to ExNihilo theme
  const paletteMode = useMemo(() => {
    if (studioTheme === 'light') return 'light';
    if (activeThemeId === 'exnihilo.theme-obsidian-champagne' || activeThemeId === 'exnihilo.theme-calm-dark') return 'dark';
    return 'custom-dark';
  }, [studioTheme, activeThemeId]);

  useEffect(() => {
    const t = window.setTimeout(() => saveMlFlow(project), 350);
    return () => window.clearTimeout(t);
  }, [project]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [menuOpen]);

  // Keep live target & task model synced cleanly when tabular dataset spec changes
  useEffect(() => {
    if (tabularSource !== 'builder') return;
    if (datasetSpec.task === 'clustering') {
      setTargetColumn('');
      setTrainKind('train_kmeans');
    } else if (datasetSpec.targetColumn) {
      setTargetColumn(datasetSpec.targetColumn);
      if (trainKind === 'train_kmeans') setTrainKind('train_nn');
    }
  }, [datasetSpec.targetColumn, datasetSpec.task, tabularSource]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live Image & Pose Preview webcam loop
  useEffect(() => {
    const active = (mode === 'image' || mode === 'pose') && Boolean(artifact) && previewInputOn && previewImageSource === 'webcam' && !builderOpen;
    if (!active) {
      if (previewTimerRef.current !== null) {
        window.clearInterval(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let lastTime = -1;
    let lastRun = 0;

    const startStream = async () => {
      try {
        const poseDetector =
          mode === 'pose'
            ? poseTrackMode === 'hand'
              ? await getHandLandmarker(undefined, 'VIDEO').then((d) => ({ kind: 'hand' as const, d }))
              : await getPoseLandmarker(undefined, 'VIDEO').then((d) => ({ kind: 'body' as const, d }))
            : null;
        const stream = await navigator.mediaDevices?.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
          audio: false,
        });
        if (!stream) throw new Error('Camera unavailable');
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        previewStreamRef.current = stream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          void previewVideoRef.current.play().catch(() => {});
        }
        if (mode === 'image') {
          let busy = false;
          previewTimerRef.current = window.setInterval(() => {
            const v = previewVideoRef.current;
            if (busy || !v || v.readyState < 2) return;
            busy = true;
            void (async () => {
              try {
                if (imageBundle?.featureSource === 'mobilenetv3') {
                  const fullCv = cropSourceToCanvas(v, 224, previewFlip, 'full', centerFocus);
                  const leftCv = cropSourceToCanvas(v, 224, previewFlip, 'left', false);
                  const rightCv = cropSourceToCanvas(v, 224, previewFlip, 'right', false);
                  const [full, left, right] = await Promise.all([
                    embedWithMobileNet(fullCv),
                    embedWithMobileNet(leftCv),
                    embedWithMobileNet(rightCv),
                  ]);
                  if (full) {
                    setPreviewImageCrops({ full, left, right });
                  }
                } else {
                  const s = captureCroppedSample(v, previewFlip, centerFocus);
                  const lCv = cropSourceToCanvas(v, 64, previewFlip, 'left', false);
                  const rCv = cropSourceToCanvas(v, 64, previewFlip, 'right', false);
                  const lCtx = lCv.getContext('2d', { willReadFrequently: true });
                  const rCtx = rCv.getContext('2d', { willReadFrequently: true });
                  const left = lCtx ? extractFeaturesFromImageData(lCtx.getImageData(0, 0, 64, 64).data, 64) : null;
                  const right = rCtx ? extractFeaturesFromImageData(rCtx.getImageData(0, 0, 64, 64).data, 64) : null;
                  setPreviewImageFeatures(s.features);
                  setPreviewImageCrops({ left, right });
                }
              } catch {
                // ignore transient frame error
              } finally {
                busy = false;
              }
            })();
          }, imageBundle?.featureSource === 'mobilenetv3' ? 320 : 220);
        } else if (mode === 'pose' && poseDetector) {
          const tickPose = (now: number) => {
            if (cancelled) return;
            rafId = window.requestAnimationFrame(tickPose);
            if (now - lastRun < 60) return;
            const v = previewVideoRef.current;
            const cv = previewPoseOverlayRef.current;
            if (!v || !cv || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
            if (v.currentTime === lastTime) return;
            lastTime = v.currentTime;
            lastRun = now;
            const ctx = cv.getContext('2d');
            if (!ctx) return;
            ctx.clearRect(0, 0, cv.width, cv.height);
            try {
              if (poseDetector.kind === 'hand') {
                const { landmarks, features } = detectHandVideoFrame(poseDetector.d, v);
                if (features) setPreviewPoseFeatures(features);
                if (landmarks) {
                  drawHandSkeleton(ctx, landmarks, cv.width, cv.height, previewFlip, v.videoWidth, v.videoHeight);
                }
              } else {
                const { landmarks, quality, features } = detectPoseVideoFrame(poseDetector.d, v);
                if (features) setPreviewPoseFeatures(features);
                if (landmarks && quality.hasShoulders) {
                  drawPoseSkeleton(ctx, landmarks, cv.width, cv.height, previewFlip, v.videoWidth, v.videoHeight);
                }
              }
            } catch {
              // ignore transient frame
            }
          };
          rafId = window.requestAnimationFrame(tickPose);
        }
      } catch {
        if (!cancelled) onNotice('Camera access blocked. Switch Preview input to File.', 'danger');
      }
    };
    void startStream();

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (previewTimerRef.current !== null) window.clearInterval(previewTimerRef.current);
      if (previewStreamRef.current) previewStreamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, [mode, poseTrackMode, artifact, previewInputOn, previewImageSource, previewFlip, centerFocus, imageBundle?.featureSource, builderOpen, onNotice]);

  // Live Audio Preview microphone classification loop
  useEffect(() => {
    const active = mode === 'audio' && Boolean(artifact) && previewInputOn && previewAudioSource === 'mic';
    if (!active) {
      if (previewAudioCtxRef.current) {
        void previewAudioCtxRef.current.close().catch(() => {});
        previewAudioCtxRef.current = null;
      }
      return;
    }
    let cancelled = false;
    let stream: MediaStream | null = null;
    let proc: ScriptProcessorNode | null = null;
    const chunks: Float32Array[] = [];
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    navigator.mediaDevices
      ?.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false }, video: false })
      .then((st) => {
        if (cancelled) { st.getTracks().forEach((t) => t.stop()); return; }
        stream = st;
        const ctx = new Ctx();
        previewAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(st);
        proc = ctx.createScriptProcessor(2048, 1, 1);
        let ticks = 0;
        proc.onaudioprocess = (ev) => {
          chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
          if (chunks.length > 24) chunks.shift();
          ticks++;
          if (ticks % 4 === 0 && chunks.length >= 6) {
            const total = chunks.reduce((s, a) => s + a.length, 0);
            const merged = new Float32Array(total);
            let off = 0;
            for (const c of chunks) { merged.set(c, off); off += c.length; }
            setPreviewAudioFeatures(extractAudioFeaturesFromPcm(merged, ctx.sampleRate).features);
          }
        };
        src.connect(proc);
        proc.connect(ctx.destination);
      })
      .catch(() => onNotice('Microphone access denied. Switch Preview to File.', 'danger'));

    return () => {
      cancelled = true;
      if (proc) try { proc.disconnect(); } catch {}
      if (previewAudioCtxRef.current) {
        void previewAudioCtxRef.current.close().catch(() => {});
        previewAudioCtxRef.current = null;
      }
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [mode, artifact, previewInputOn, previewAudioSource, onNotice]);

  // Live DOM-measured SVG cubic Bézier connectors (exact Teachable Machine geometry!)
  const recomputeWires = useCallback(() => {
    const stage = stageRef.current;
    const trainEl = trainCardRef.current;
    const prevEl = previewCardRef.current;
    if (!stage || !trainEl || !prevEl) return;

    const sRect = stage.getBoundingClientRect();
    const scrollL = stage.scrollLeft;
    const scrollT = stage.scrollTop;
    const rel = (r: DOMRect) => ({
      left: r.left - sRect.left + scrollL,
      right: r.right - sRect.left + scrollL,
      cy: r.top - sRect.top + scrollT + r.height / 2,
    });

    const tPt = rel(trainEl.getBoundingClientRect());
    const pPt = rel(prevEl.getBoundingClientRect());

    const nextWires: WireGeom[] = [];
    for (const [id, el] of Object.entries(leftCardRefs.current)) {
      if (!el || !el.isConnected) continue;
      const cPt = rel(el.getBoundingClientRect());
      nextWires.push({
        id: `w-${id}-train`,
        d: makeCubic(cPt.right, cPt.cy, tPt.left, tPt.cy),
        x1: cPt.right,
        y1: cPt.cy,
        x2: tPt.left,
        y2: tPt.cy,
      });
    }
    nextWires.push({
      id: 'w-train-preview',
      d: makeCubic(tPt.right, tPt.cy, pPt.left, pPt.cy),
      x1: tPt.right,
      y1: tPt.cy,
      x2: pPt.left,
      y2: pPt.cy,
    });

    setStageSize({ w: Math.max(stage.scrollWidth, stage.clientWidth), h: Math.max(stage.scrollHeight, stage.clientHeight) });
    setWires(nextWires);
  }, []);

  useLayoutEffect(() => {
    if (mode === 'picker' || builderOpen) return;
    const raf = window.requestAnimationFrame(recomputeWires);
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(raf);
    }
    const ro = new ResizeObserver(() => window.requestAnimationFrame(recomputeWires));
    ro.observe(stage);
    if (trainCardRef.current) ro.observe(trainCardRef.current);
    if (previewCardRef.current) ro.observe(previewCardRef.current);
    for (const el of Object.values(leftCardRefs.current)) {
      if (el) ro.observe(el);
    }
    window.addEventListener('resize', recomputeWires);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', recomputeWires);
    };
  }, [
    mode,
    builderOpen,
    imageClasses,
    audioClasses,
    poseClasses,
    advancedOpen,
    splitExpanded,
    sourcePane,
    hoodOpen,
    artifact,
    tabularSource,
    nnAnimActive,
    recomputeWires,
  ]);

  // Clear NN playback timers on unmount
  const clearNnTimers = useCallback(() => {
    for (const tid of nnPlayTimersRef.current) window.clearTimeout(tid);
    nnPlayTimersRef.current = [];
  }, []);
  useEffect(() => () => clearNnTimers(), [clearNnTimers]);

  // Persistent saliency patch playback (steps cleanly cell by cell until paused or stopped)
  useEffect(() => {
    if (!salPlaying || !salOpen || !saliency) return;
    const total = saliency.gridSize * saliency.gridSize;
    const id = window.setInterval(() => {
      setSalCellIdx((prev) => (prev === null ? 0 : (prev + 1) % total));
    }, 360);
    return () => window.clearInterval(id);
  }, [salPlaying, salOpen, saliency]);

  /** Replays REAL epoch snapshots smoothly while the Training card expands, then shrinks cleanly back. */
  const playNnHistoryAnimation = useCallback((history: EpochSnapshot[]) => {
    clearNnTimers();
    if (!history.length) return;
    setNnAnimActive(true);
    const stepMs = Math.max(70, Math.min(130, Math.round(1800 / history.length)));
    history.forEach((snap, idx) => {
      const tid = window.setTimeout(() => setLiveEpoch(snap), idx * stepMs);
      nnPlayTimersRef.current.push(tid);
    });
    const shrinkTid = window.setTimeout(() => {
      setNnAnimActive(false);
    }, history.length * stepMs + 900);
    nnPlayTimersRef.current.push(shrinkTid);
  }, [clearNnTimers]);

  // Live imbalance diagnostic for Image / Audio / Pose classes
  const imageImbalanceInfo = useMemo(() => {
    const list =
      mode === 'image' ? imageClasses : mode === 'audio' ? audioClasses : mode === 'pose' ? poseClasses : null;
    if (!list) return null;
    const active = list.filter((c) => c.enabled && c.samples.length > 0);
    if (active.length < 2) return null;
    const sorted = [...active].sort((a, b) => a.samples.length - b.samples.length);
    const minC = sorted[0];
    const maxC = sorted[sorted.length - 1];
    const ratio = maxC.samples.length / Math.max(1, minC.samples.length);
    if (ratio < 1.8) return null;
    return { minName: minC.name, minN: minC.samples.length, maxName: maxC.name, maxN: maxC.samples.length, ratio };
  }, [mode, imageClasses, audioClasses, poseClasses]);

  const computeAutoTune = useCallback((): AutoTuneResult => {
    const activeList =
      mode === 'image' ? imageClasses : mode === 'audio' ? audioClasses : mode === 'pose' ? poseClasses : null;
    const classCounts = activeList ? activeList.filter((c) => c.enabled).map((c) => c.samples.length) : undefined;
    const estRows = activeList
      ? (classCounts ?? []).reduce((a, b) => a + b, 0)
      : tabularSource === 'builder'
        ? datasetSpec.rowCount
        : tabularSource === 'csv'
          ? csvDataset?.rows.length ?? 500
          : tables.find((t) => t.tableName === selectedTable)?.rowCount ?? 500;
    const estFeats =
      mode === 'image'
        ? IMAGE_FEATURE_COUNT
        : mode === 'audio'
          ? AUDIO_FEATURE_COUNT
          : mode === 'pose'
            ? POSE_FEATURE_COUNT
            : tabularSource === 'builder'
              ? Math.max(1, datasetSpec.columns.length - 1)
              : rawDataset?.columns.length ?? 8;
    const task = mode === 'tabular' ? datasetSpec.task : 'classification';
    return autoTuneHyperparams({
      mode: mode === 'tabular' ? 'tabular' : 'image',
      task,
      modelKind: trainKind,
      rowCount: Math.max(4, estRows),
      featureCount: Math.max(1, estFeats),
      classCounts,
    });
  }, [mode, imageClasses, audioClasses, poseClasses, tabularSource, datasetSpec, csvDataset, tables, selectedTable, rawDataset, trainKind]);

  const applyAutoTune = useCallback((silent = false): AutoTuneResult => {
    const tuned = computeAutoTune();
    setEpochs(tuned.epochs);
    setBatchSize(tuned.batchSize);
    setLearningRate(tuned.learningRate);
    setHiddenLayers(tuned.hiddenLayers);
    setActivation(tuned.activation);
    setL2Lambda(tuned.l2Lambda);
    setNTrees(tuned.nTrees);
    setMaxDepth(tuned.maxDepth);
    setKClusters(tuned.kClusters);
    const note = tuned.reasons[0] ?? `Tuned for current dataset (${tuned.epochs} ep, lr ${tuned.learningRate})`;
    setLastTuneNote(note);
    if (!silent) onNotice(`Auto-Tuned: ${note}`, 'success');
    return tuned;
  }, [computeAutoTune, onNotice]);

  const resetDefaults = () => {
    setEpochs(50);
    setBatchSize(16);
    setLearningRate(mode === 'image' ? 0.01 : 0.02);
    setHiddenLayers([6, 4]);
    setActivation('relu');
    setL2Lambda(mode === 'image' ? 0.03 : 0.002);
    setNTrees(55);
    setMaxDepth(3);
    setKClusters(3);
    setLastTuneNote(null);
  };

  const openMode = (next: ProjectMode) => {
    setMode(next);
    setMenuOpen(false);
    setBuilderOpen(false);
    setArtifact(null);
    setSplitDataset(null);
    setLiveEpoch(null);
    setWhatIfRow({});
    setPreviewImageDataUrl(null);
    setPreviewImageFeatures(null);
    setPreviewImageCrops(null);
    setPreviewAudioFeatures(null);
    setPreviewPoseFeatures(null);
    setImageBundle(null);
    setImageTrainStatus(null);
    setSaliency(null);
    setSalCellIdx(null);
    setSalOpen(false);
    setSalPlaying(false);
    setLastTuneNote(null);
    if (next === 'tabular') {
      setTrainKind('train_nn');
      setLearningRate(0.02);
    } else if (next === 'image' || next === 'audio' || next === 'pose') {
      setTrainKind('train_nn');
      setLearningRate(next === 'pose' ? 0.008 : 0.01);
    }
    leftCardRefs.current = {};
  };

  // Can train? Synced strictly to preprocessor.ts (>=12 rows across >=2 classes w/ >=2 samples each)
  const activeImageClasses = imageClasses.filter((c) => c.enabled && c.samples.length >= 2);
  const activeAudioClasses = audioClasses.filter((c) => c.enabled && c.samples.length >= 2);
  const activePoseClasses = poseClasses.filter((c) => c.enabled && c.samples.length >= 2);
  const mediaTotalSamples =
    mode === 'image'
      ? imageClasses.filter((c) => c.enabled).reduce((s, c) => s + c.samples.length, 0)
      : mode === 'audio'
        ? audioClasses.filter((c) => c.enabled).reduce((s, c) => s + c.samples.length, 0)
        : mode === 'pose'
          ? poseClasses.filter((c) => c.enabled).reduce((s, c) => s + c.samples.length, 0)
          : 0;
  const activeClassCount =
    mode === 'image'
      ? activeImageClasses.length
      : mode === 'audio'
        ? activeAudioClasses.length
        : mode === 'pose'
          ? activePoseClasses.length
          : 2;
  const canTrainTabular =
    tabularSource === 'builder'
      ? datasetSpec.columns.length >= 2
      : tabularSource === 'sql'
        ? Boolean(selectedTable)
        : Boolean(csvDataset && csvDataset.rows.length >= 12);
  const canTrain =
    mode === 'tabular' ? canTrainTabular : activeClassCount >= 2 && mediaTotalSamples >= 12;

  const availableModels = useMemo(() => {
    if (mode === 'tabular') {
      return datasetSpec.task === 'clustering'
        ? TABULAR_MODELS.filter((m) => m.kind === 'train_kmeans')
        : TABULAR_MODELS;
    }
    // Unlock ALL real multiclass architectures for Image, Audio & Pose (GBDT is binary-only)
    return TABULAR_MODELS.filter((m) => m.kind !== 'train_kmeans' && (m.kind !== 'train_gbdt' || activeClassCount <= 2));
  }, [mode, datasetSpec.task, activeClassCount]);

  // Guard against staying on a binary-only GBDT model when user adds a 3rd class
  useEffect(() => {
    if (!availableModels.some((m) => m.kind === trainKind)) {
      setTrainKind(availableModels[0]?.kind ?? 'train_nn');
    }
  }, [availableModels, trainKind]);

  // Train handler (100% real off-thread Web Worker + optional Auto-Tune + animated expanding NN view!)
  const handleTrain = async () => {
    if (!canTrain) return;
    clearNnTimers();
    const tuned = mode !== 'image' && autoTuneOnTrain ? applyAutoTune(true) : null;
    const effEpochs = tuned?.epochs ?? epochs;
    const effBatch = tuned?.batchSize ?? batchSize;
    const effLr = tuned?.learningRate ?? learningRate;
    const effLayers = tuned?.hiddenLayers ?? hiddenLayers;
    const effAct = tuned?.activation ?? activation;
    const effL2 = tuned?.l2Lambda ?? l2Lambda;
    const effTrees = tuned?.nTrees ?? nTrees;
    const effDepth = tuned?.maxDepth ?? maxDepth;
    const effK = tuned?.kClusters ?? kClusters;

    setIsTraining(true);
    setLiveEpoch(null);
    setSaliency(null);
    setSalCellIdx(null);
    setSalOpen(false);
    setSalPlaying(false);

    // Phase 1 Image Trainer: MobileNetV3 semantic embeddings (w/ offline fallback) + dHash64 group split + OvR multi-label
    if (mode === 'image') {
      setLastTuneNote(null);
      setImageTrainStatus(null);
      try {
        let classesForTrain = imageClasses;
        let featureSource: 'mobilenetv3' | 'baseline72' = imageBackbone;

        if (imageBackbone === 'mobilenetv3') {
          try {
            await getImageEmbedder((msg) => setImageTrainStatus(msg));
            const totalToEmbed = imageClasses
              .filter((c) => c.enabled)
              .reduce((sum, c) => sum + c.samples.filter((s) => !s.embedding?.length).length, 0);
            let done = 0;
            const nextClasses: ImageClassBucket[] = [];
            for (const cls of imageClasses) {
              if (!cls.enabled) {
                nextClasses.push(cls);
                continue;
              }
              const nextSamples = [];
              for (const s of cls.samples) {
                if (s.embedding && s.embedding.length > 0) {
                  nextSamples.push(s);
                  continue;
                }
                const emb = await embedDataUrlWithMobileNet(s.dataUrl);
                done++;
                if (totalToEmbed > 0) setImageTrainStatus(`Embedding images ${done}/${totalToEmbed}…`);
                nextSamples.push(emb ? { ...s, embedding: emb } : s);
              }
              nextClasses.push({ ...cls, samples: nextSamples });
            }
            const hasEmbeddings = nextClasses
              .filter((c) => c.enabled && c.samples.length > 0)
              .every((c) => c.samples.some((s) => s.embedding && s.embedding.length > 0));
            if (!hasEmbeddings) throw new Error('MobileNetV3 returned no embeddings.');
            classesForTrain = nextClasses;
            setImageClasses(nextClasses);
          } catch {
            featureSource = 'baseline72';
            onNotice('MobileNetV3 unavailable offline — fell back to 72-dim Color/Edge baseline.', 'neutral');
          }
        }

        setImageTrainStatus('Training head & validating splits…');
        const willUseMlp =
          imageAlgo === 'mlp' ||
          (imageAlgo === 'auto' &&
            recommendImageAlgo(Math.min(...activeImageClasses.map((c) => c.samples.length)), featureSource) === 'mlp');
        if (willUseMlp) setNnAnimActive(true);

        const bundle = await trainImageWithSplitGuard(
          classesForTrain,
          imageAlgo,
          {
            epochs: effEpochs,
            lr: effLr,
            l2: effL2,
            paceMs: 45,
            predictionMode: imagePredMode,
            featureSource,
          },
          (snap) => setLiveEpoch(snap)
        );
        const clsEval = evaluateClassification(
          bundle.testActual,
          bundle.testProbs,
          bundle.classLabels,
          bundle.yTrain,
          0.5
        );
        const algoLabel =
          bundle.algo === 'prototype'
            ? 'Cosine Prototype'
            : bundle.algo === 'logistic'
              ? 'Softmax Logistic'
              : 'Neural Network (MLP)';
        const backboneLabel = bundle.featureSource === 'mobilenetv3' ? 'MobileNetV3-Small (1024-dim semantic)' : '72-dim Color/Edge Baseline';
        const modeLabel = bundle.predictionMode === 'multi' ? 'Multi-label (Both Objects)' : 'Single-label';
        const summary = bundle.insufficientTestData
          ? `Too few unique angles for an honest test % (${bundle.uniqueTrainGroups} train / ${bundle.uniqueValGroups} val / ${bundle.uniqueTestGroups} test unique groups). ${backboneLabel} · ${algoLabel} · ${modeLabel}.`
          : `Held-out Test: ${(bundle.testAcc * 100).toFixed(1)}%${bundle.lowConfidenceTest ? ` (tiny test: ${bundle.uniqueTestGroups} unique — add more angles!)` : ''} · Val ${(bundle.valAcc * 100).toFixed(1)}% · Baseline ${(bundle.baselineAcc * 100).toFixed(1)}% · ${backboneLabel} · ${modeLabel}.`;
        const warningText = bundle.warnings.map((w) => w.message).join('\n');
        const expandedNames = Array.from({ length: bundle.featureDim }, (_, i) => `px_${i}`);
        const baseReport = {
          task: 'classification' as const,
          modelType: bundle.weights.type,
          modelLabel: `${algoLabel} (${bundle.featureSource === 'mobilenetv3' ? 'MobileNetV3' : 'Baseline'})`,
          trainMs: bundle.trainMs,
          history: bundle.history,
          classification: clsEval,
          featureImportance: [],
          summary,
          overfitDetected: bundle.trainAcc - bundle.valAcc > 0.15,
          generalizationWarning: warningText || undefined,
        };
        const trained: TrainedModelArtifact = {
          schemaVersion: 1,
          modelId: makeMlId('imgmdl'),
          label: baseReport.modelLabel,
          createdAt: new Date().toISOString(),
          task: 'classification',
          preprocessor: {
            task: 'classification',
            targetColumn: 'class_label',
            inputColumns: expandedNames,
            encoders: [],
            expandedNames,
            classLabels: bundle.classLabels,
          },
          weights: bundle.weights,
          evalReport: baseReport,
          race: [...bundle.race]
            .sort((a, b) => b.testAcc - a.testAcc || b.valAcc - a.valAcc)
            .map((r) => ({
              modelType: r.id === 'prototype' ? 'logistic' : r.id === 'baseline' ? 'baseline' : r.id,
              label: r.label,
              score: r.testAcc,
              metricName: 'Test Acc',
              trainMs: bundle.trainMs,
              weights: bundle.weights,
              evalReport: baseReport,
            })),
        };
        setImageBundle(bundle);
        setPreviewImageCrops(null);
        setSplitDataset(null);
        setArtifact(trained);
        if (bundle.warnings.length > 0) {
          for (const w of bundle.warnings.slice(0, 3)) {
            emitCdoEvent({
              surface: 'ml',
              kind: 'ml_warning',
              code: `img_${w.code}`,
              title: `Image check: ${w.code.replace(/_/g, ' ').toLowerCase()}`,
              message: w.message,
              severity: w.severity === 'warn' ? 'warn' : 'tip',
            });
          }
        } else {
          emitCdoEvent({ surface: 'ml', kind: 'status', code: 'clear_surface' });
        }
        onNotice(summary, bundle.insufficientTestData || bundle.lowConfidenceTest ? 'neutral' : 'success');
        if (bundle.algo === 'mlp' && bundle.history.length > 0) {
          setLiveEpoch(bundle.history[bundle.history.length - 1]);
          const shrinkTid = window.setTimeout(() => setNnAnimActive(false), 850);
          nnPlayTimersRef.current.push(shrinkTid);
        } else {
          setNnAnimActive(false);
        }
      } catch (err) {
        setNnAnimActive(false);
        onNotice(err instanceof Error ? err.message : 'Image training failed.', 'danger');
      } finally {
        setImageTrainStatus(null);
        setIsTraining(false);
      }
      return;
    }

    if (trainKind === 'train_nn') setNnAnimActive(true);
    try {
      let ds: RawDataset;
      if (mode === 'audio') {
        ds = buildDatasetFromAudioClasses(audioClasses);
        if (ds.rows.length < 4) throw new Error('Add at least 2 audio samples to at least 2 classes.');
      } else if (mode === 'pose') {
        ds = buildDatasetFromPoseClasses(poseClasses);
        if (ds.rows.length < 4) throw new Error('Add at least 2 pose samples to at least 2 classes.');
      } else if (tabularSource === 'sql') {
        const safe = sanitizeSqlIdentifier(selectedTable, selectedTable);
        const res = await sqlWorkerClient.execute(`SELECT * FROM "${safe}" LIMIT ${ML_LIMITS.MAX_ROWS_DEFAULT};`, 'SQLite');
        if (!res.ok || !res.columns?.length) throw new Error(res.ok ? 'Empty SQLite table.' : res.message);
        ds = {
          name: selectedTable,
          source: 'sql',
          columns: res.columns,
          rows: res.rows.map((r) => (Array.isArray(r) ? r.map((v) => (v === undefined ? null : (v as string | number | boolean | null))) : [])),
        };
      } else if (tabularSource === 'csv') {
        if (!csvDataset) throw new Error('Upload a CSV/JSON file first.');
        ds = csvDataset;
      } else {
        ds = await mlWorkerClient.generateDataset(datasetSpec);
      }

      setRawDataset(ds);
      const effectiveTarget =
        mode === 'audio'
          ? 'sound_class'
          : mode === 'pose'
            ? 'pose_class'
            : trainKind === 'train_kmeans'
              ? undefined
              : targetColumn || datasetSpec.targetColumn || ds.columns[ds.columns.length - 1];

      const { split, artifact: trained } = await mlWorkerClient.train(
        trainKind,
        ds,
        {
          targetColumn: effectiveTarget,
          excludedColumns: mode === 'tabular' ? excludedCols : undefined,
          trainPct: mode === 'tabular' ? trainPct : 75,
          valPct: mode === 'tabular' ? valPct : 12,
          splitStrategy: mode === 'tabular' ? splitStrategy : 'stratified',
          imputeStrategy: 'median',
          seed: 42,
        },
        {
          epochs: effEpochs,
          batchSize: effBatch,
          learningRate: effLr,
          hiddenLayers: effLayers,
          activation: effAct,
          l2Lambda: effL2,
          nTrees: effTrees,
          maxDepth: effDepth,
          kClusters: effK,
        },
        (snap) => setLiveEpoch(snap)
      );

      setSplitDataset(split);
      setArtifact(trained);
      if (trained.evalReport.generalizationWarning) {
        emitCdoEvent({
          surface: 'ml',
          kind: 'ml_warning',
          code: 'gen_warning',
          title: trained.evalReport.overfitDetected ? 'Overfitting detected' : 'Generalization warning',
          message: trained.evalReport.generalizationWarning,
          severity: 'warn',
        });
      } else if (split.warnings.length > 0) {
        emitCdoEvent({
          surface: 'ml',
          kind: 'ml_warning',
          code: 'split_warning',
          title: 'Dataset split warning',
          message: split.warnings[0],
          severity: 'warn',
        });
      } else {
        emitCdoEvent({ surface: 'ml', kind: 'status', code: 'clear_surface' });
      }
      if (mode === 'tabular' && split.rawTestRows[0]) setWhatIfRow(split.rawTestRows[0]);
      onNotice(trained.evalReport.summary, 'success');

      // Epochs streamed LIVE during training above — just hold the real final frame briefly, then shrink cleanly back!
      if (trainKind === 'train_nn' && trained.evalReport.history.length > 0) {
        setLiveEpoch(trained.evalReport.history[trained.evalReport.history.length - 1]);
        const shrinkTid = window.setTimeout(() => setNnAnimActive(false), 850);
        nnPlayTimersRef.current.push(shrinkTid);
      } else {
        setNnAnimActive(false);
      }
    } catch (err) {
      setNnAnimActive(false);
      const msg = err instanceof Error ? err.message : 'Training failed.';
      if (!/cancelled/i.test(msg)) {
        emitCdoEvent({ surface: 'ml', kind: 'ml_warning', code: 'train_err', title: 'Training failed', message: msg, severity: 'critical' });
        onNotice(msg, 'danger');
      }
    } finally {
      setIsTraining(false);
    }
  };

  // Write generated synthetic dataset to SQLite
  const handleWriteDatasetToSql = async (spec: DatasetSpecV1) => {
    const ds = await mlWorkerClient.generateDataset(spec);
    const { ddl, batches } = buildSqliteWriteStatements(ds, 400);
    await sqlWorkerClient.execute(ddl, 'SQLite');
    for (const batch of batches) {
      await sqlWorkerClient.execute(
        batch.sql.replace(/\?/g, () => {
          const val = batch.params.shift();
          if (val === null || val === undefined) return 'NULL';
          if (typeof val === 'number') return String(val);
          return `'${String(val).replace(/'/g, "''")}'`;
        }),
        'SQLite'
      );
    }
    setRawDataset(ds);
    await onRefreshCatalog();
    onNotice(`Saved "${ds.name}" (${ds.rows.length.toLocaleString()} rows) into SQLite.`, 'success');
  };

  const handleWritePredictionsToSql = async (mdl: TrainedModelArtifact, split: SplitDataset) => {
    const safeTable = sanitizeSqlIdentifier(`ml_pred_${mdl.preprocessor.targetColumn || mdl.task}`, 'ml_predictions');
    const predRows = split.rawTestRows.map((row, i) => {
      const p = predictSingleVector(mdl.weights, split.XTest[i]);
      const label =
        mdl.task === 'classification'
          ? mdl.preprocessor.classLabels[Math.round(p.value)] ?? String(p.value)
          : mdl.task === 'clustering'
            ? `Cluster ${p.cluster ?? 0}`
            : String(Math.round(p.value * 100) / 100);
      const conf = p.probs ? Math.max(...p.probs) : 1;
      const actual = mdl.preprocessor.targetColumn ? row[mdl.preprocessor.targetColumn] ?? null : null;
      return [i + 1, actual, label, Math.round(conf * 1000) / 1000];
    });
    const ds: RawDataset = {
      name: safeTable,
      source: 'synthetic-studio',
      columns: ['test_row_id', 'actual', 'predicted', 'confidence'],
      rows: predRows,
    };
    const { ddl, batches } = buildSqliteWriteStatements(ds, 300);
    await sqlWorkerClient.execute(ddl, 'SQLite');
    for (const b of batches) {
      await sqlWorkerClient.execute(
        b.sql.replace(/\?/g, () => {
          const v = b.params.shift();
          if (v === null || v === undefined) return 'NULL';
          if (typeof v === 'number') return String(v);
          return `'${String(v).replace(/'/g, "''")}'`;
        }),
        'SQLite'
      );
    }
    await onRefreshCatalog();
    onNotice(`Saved ${predRows.length} predictions to SQLite "${safeTable}"`, 'success');
  };

  const handleCsvUpload = async (file: File) => {
    try {
      const parsed = parseTabularFile(file.name, await file.text());
      if (!parsed || parsed.columns.length === 0) throw new Error('No tabular rows found.');
      const ds: RawDataset = {
        name: sanitizeSqlIdentifier(file.name.replace(/\.[^.]+$/, ''), 'uploaded_csv'),
        source: 'csv',
        columns: parsed.columns.map((c) => c.name),
        rows: parsed.rows.slice(0, ML_LIMITS.MAX_ROWS_DEFAULT).map((r) => r.map((v) => (v === undefined ? null : (v as string | number | boolean | null)))),
      };
      setCsvDataset(ds);
      setRawDataset(ds);
      setTabularSource('csv');
      setSourcePane('none');
      setTargetColumn(ds.columns[ds.columns.length - 1] ?? '');
      onNotice(`Loaded ${ds.rows.length.toLocaleString()} rows from ${file.name}`, 'success');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to parse file.', 'danger');
    }
  };

  // Live Preview output bars
  const tabularPred = useMemo(() => {
    if (mode !== 'tabular' || !artifact) return null;
    const base = splitDataset?.rawTestRows[0] ?? {};
    return runWhatIfPrediction(artifact.weights, artifact.preprocessor, { ...base, ...whatIfRow }, threshold);
  }, [mode, artifact, splitDataset, whatIfRow, threshold]);

  const imageGuardPred = useMemo(() => {
    if (mode !== 'image' || !imageBundle) return null;
    const vec =
      imageBundle.featureSource === 'mobilenetv3'
        ? previewImageCrops?.full ?? null
        : previewImageFeatures;
    if (!vec || vec.length !== imageBundle.featureDim) return null;
    return predictImageWithGuards(imageBundle, vec, abstentionThr, {
      left: previewImageCrops?.left,
      right: previewImageCrops?.right,
    });
  }, [mode, imageBundle, previewImageCrops, previewImageFeatures, abstentionThr]);

  const liveMediaProbs = useMemo(() => {
    if (!artifact) return null;
    if (mode === 'image' && imageGuardPred && imageBundle) {
      return imageBundle.classLabels.map((lbl, idx) => ({ label: lbl, prob: imageGuardPred.probs[idx] ?? 0 }));
    }
    if (mode === 'image' && previewImageFeatures) {
      const row: Record<string, number> = {};
      previewImageFeatures.forEach((v, i) => { row[`px_${i}`] = v; });
      const pred = predictSingleVector(artifact.weights, transformSingleRow(row, artifact.preprocessor));
      return artifact.preprocessor.classLabels.map((lbl, idx) => ({ label: lbl, prob: pred.probs?.[idx] ?? 0 }));
    }
    if (mode === 'audio' && previewAudioFeatures) {
      const row: Record<string, number> = {};
      previewAudioFeatures.forEach((v, i) => { row[`aud_${i}`] = v; });
      const pred = predictSingleVector(artifact.weights, transformSingleRow(row, artifact.preprocessor));
      return artifact.preprocessor.classLabels.map((lbl, idx) => ({ label: lbl, prob: pred.probs?.[idx] ?? 0 }));
    }
    if (mode === 'pose' && previewPoseFeatures) {
      const row: Record<string, number> = {};
      previewPoseFeatures.forEach((v, i) => { row[`pose_${i}`] = v; });
      const pred = predictSingleVector(artifact.weights, transformSingleRow(row, artifact.preprocessor));
      return artifact.preprocessor.classLabels.map((lbl, idx) => ({ label: lbl, prob: pred.probs?.[idx] ?? 0 }));
    }
    return null;
  }, [mode, artifact, imageGuardPred, imageBundle, previewImageFeatures, previewAudioFeatures, previewPoseFeatures]);

  const runExplainFrame = useCallback(async () => {
    if (mode !== 'image' || !imageBundle) return;
    let srcUrl = previewImageDataUrl;
    if (previewImageSource === 'webcam' && previewVideoRef.current && previewVideoRef.current.readyState >= 2) {
      const snap = captureCroppedSample(previewVideoRef.current, previewFlip, centerFocus);
      srcUrl = snap.dataUrl;
      setPreviewImageDataUrl(snap.dataUrl);
      setPreviewImageFeatures(snap.features);
      if (imageBundle.featureSource === 'mobilenetv3') {
        const fullCv = cropSourceToCanvas(previewVideoRef.current, 224, previewFlip, 'full', centerFocus);
        const emb = await embedWithMobileNet(fullCv);
        if (emb) setPreviewImageCrops({ full: emb });
      }
    }
    if (!srcUrl) {
      onNotice('Upload or capture a test image first to explain it.', 'neutral');
      return;
    }
    setSalComputing(true);
    setSalPlaying(false);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('Could not decode test image.'));
        i.src = srcUrl!;
      });

      if (imageBundle.featureSource === 'mobilenetv3') {
        const cv = document.createElement('canvas');
        cv.width = 224;
        cv.height = 224;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas unavailable.');
        ctx.drawImage(img, 0, 0, 224, 224);
        const rgba = ctx.getImageData(0, 0, 224, 224).data;
        const baseEmb = await embedWithMobileNet(cv);
        if (!baseEmb) throw new Error('MobileNetV3 embedder unavailable.');
        const basePred = predictImageWithGuards(imageBundle, baseEmb, abstentionThr);
        const baseProb = basePred.probs[basePred.topIdx] ?? 0;

        let rSum = 0; let gSum = 0; let bSum = 0;
        const pxN = 224 * 224;
        for (let i = 0; i < rgba.length; i += 4) { rSum += rgba[i]; gSum += rgba[i + 1]; bSum += rgba[i + 2]; }
        const mr = Math.round(rSum / pxN);
        const mg = Math.round(gSum / pxN);
        const mb = Math.round(bSum / pxN);

        const g = Math.min(6, salGrid);
        const cell = Math.ceil(224 / g);
        const rawDrops = new Array<number>(g * g).fill(0);
        let maxDrop = 0;
        let topCell = { row: 0, col: 0, drop: 0, index: 0 };
        const work = document.createElement('canvas');
        work.width = 224;
        work.height = 224;
        const wctx = work.getContext('2d');
        if (!wctx) throw new Error('Canvas unavailable.');

        for (let r = 0; r < g; r++) {
          for (let c = 0; c < g; c++) {
            wctx.drawImage(cv, 0, 0);
            wctx.fillStyle = `rgb(${mr},${mg},${mb})`;
            wctx.fillRect(c * cell, r * cell, cell, cell);
            const emb = await embedWithMobileNet(work);
            const p = emb ? predictImageWithGuards(imageBundle, emb, abstentionThr).probs[basePred.topIdx] ?? 0 : baseProb;
            const drop = Math.max(0, baseProb - p);
            const idx = r * g + c;
            rawDrops[idx] = drop;
            if (drop > maxDrop) {
              maxDrop = drop;
              topCell = { row: r, col: c, drop, index: idx };
            }
          }
        }
        setSaliency({
          gridSize: g,
          baseProb,
          rawDrops,
          drops: rawDrops.map((d) => (maxDrop > 1e-6 ? d / maxDrop : 0)),
          maxDrop,
          topCell,
        });
        setSaliencyLabel(basePred.label);
        setSalCellIdx(topCell.index);
        setSalOpen(true);
      } else {
        const cv = document.createElement('canvas');
        cv.width = 64;
        cv.height = 64;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas unavailable.');
        ctx.drawImage(img, 0, 0, 64, 64);
        const rgba = ctx.getImageData(0, 0, 64, 64).data;
        const pred = predictImageWithGuards(imageBundle, extractFeaturesFromImageData(rgba, 64), abstentionThr);
        const res = computeImageOcclusionSaliency(
          rgba,
          64,
          64,
          (masked) => predictImageWithGuards(imageBundle, extractFeaturesFromImageData(masked, 64), abstentionThr).probs[pred.topIdx] ?? 0,
          salGrid
        );
        setSaliency(res);
        setSaliencyLabel(pred.label);
        setSalCellIdx(res.topCell.index);
        setSalOpen(true);
      }
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Saliency analysis failed.', 'danger');
    } finally {
      setSalComputing(false);
    }
  }, [mode, imageBundle, previewImageDataUrl, previewImageSource, previewFlip, centerFocus, abstentionThr, salGrid, onNotice]);

  const availableCols = useMemo(() => {
    if (tabularSource === 'builder') return datasetSpec.columns.map((c) => c.name);
    if (tabularSource === 'sql' && selectedTable) {
      return tables.find((t) => t.tableName === selectedTable)?.columns.map((c) => c.name) ?? [];
    }
    return csvDataset?.columns ?? rawDataset?.columns ?? [];
  }, [tabularSource, datasetSpec.columns, selectedTable, tables, csvDataset, rawDataset]);

  const nnOutProbs = useMemo(() => {
    if (!artifact || artifact.weights.type !== 'mlp' || !splitDataset?.rawTestRows[0]) return undefined;
    return predictSingleVector(artifact.weights, transformSingleRow(splitDataset.rawTestRows[0], artifact.preprocessor)).probs;
  }, [artifact, splitDataset]);

  return (
    <div className="tm-shell" data-tm-mode={paletteMode}>
      <input
        ref={importFileRef}
        type="file"
        accept=".exml,.json"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const res = parseExmlImport(await f.text());
          if (!res.ok) onNotice(res.error, 'danger');
          else {
            setProject(res.project);
            const builderNode = res.project.nodes.find((n) => n.kind === 'data_builder');
            if (builderNode?.config.datasetSpec) setDatasetSpec(builderNode.config.datasetSpec);
            setMode('tabular');
            onNotice(`Opened ${res.project.title}`, 'success');
          }
        }}
      />

      {/* Floating Top-Left Header Pill (hidden on ML Class which renders unified Atlas topbar) */}
      <div className={`tm-header-pill ${mode === 'ml_class' ? 'is-hidden-bar' : ''}`} ref={menuWrapRef}>
        <button
          type="button"
          className="tm-icon-btn"
          aria-label="Open ML Studio menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <button type="button" className="tm-brand" onClick={() => setMode('picker')}>
          ExNihilo <span>ML Studio</span>
        </button>
        {mode !== 'picker' && (
          <span className="tm-mode-chip">
            {mode === 'image' ? 'Image' : mode === 'audio' ? 'Audio' : mode === 'pose' ? 'Pose' : mode === 'cv_lab' ? 'CV Lab' : mode === 'nlp' ? 'NLP Studio' : mode === 'ml_class' ? 'ML Class' : 'Tabular'}
          </span>
        )}

        {menuOpen && (
          <div className="tm-popover tm-main-menu">
            <button type="button" onClick={() => openMode('picker')}>New Project</button>
            <button type="button" onClick={() => openMode('tabular')}>Tabular Data Project</button>
            <button type="button" onClick={() => openMode('image')}>Image Project</button>
            <button type="button" onClick={() => openMode('audio')}>Audio Project</button>
            <button type="button" onClick={() => openMode('pose')}>Pose &amp; Hand Project</button>
            <button type="button" onClick={() => openMode('cv_lab')}>CV Lab (Defect · BBox · Edges · Splat)</button>
            <button type="button" onClick={() => openMode('nlp')}>NLP Studio (Sentiment · Intent · Spam · Lang)</button>
            <button type="button" onClick={() => openMode('ml_class')}>ML Class (102-Algo Interactive Tree)</button>
            <hr />
            <button type="button" onClick={() => { setMenuOpen(false); importFileRef.current?.click(); }}>
              Open project from file (.exml)
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                const blob = new Blob([exportExmlBundle(project, artifact)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${sanitizeSqlIdentifier(project.title, 'exnihilo_ml')}.exml`;
                a.click();
                URL.revokeObjectURL(url);
                onNotice('Saved project .exml file', 'success');
              }}
            >
              Download project as file (.exml)
            </button>
            <hr />
            <button type="button" onClick={() => { setMenuOpen(false); setHoodOpen(true); }}>
              Under the hood
            </button>
          </div>
        )}
      </div>

      {/* ── VIEW 1: NEW PROJECT PICKER (matches /train) ─────────────────── */}
      {mode === 'picker' && (
        <main className="tm-picker" data-testid="tm-picker">
          <h1>New Project</h1>
          <div className="tm-picker-links">
            <button type="button" className="tm-pill-link" onClick={() => importFileRef.current?.click()}>
              Open an existing project from a file.
            </button>
          </div>

          <div className="tm-picker-grid">
            <button type="button" className="tm-project-card" data-testid="tm-pick-tabular" onClick={() => openMode('tabular')}>
              <div className="tm-preview-strip is-tabular" aria-hidden="true">
                <span className="tm-strip-tile">SQL</span>
                <span className="tm-strip-tile is-hi">NN</span>
                <span className="tm-strip-tile">ROC</span>
              </div>
              <div className="tm-project-copy">
                <h2>Tabular Data Project</h2>
                <p>Teach from SQLite tables, CSV/JSON files, or a completely custom dataset generator with live neural networks &amp; GBDT.</p>
              </div>
            </button>

            <button type="button" className="tm-project-card" data-testid="tm-pick-image" onClick={() => openMode('image')}>
              <div className="tm-preview-strip is-image" aria-hidden="true">
                <span className="tm-strip-tile">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 15-5-5L5 19"/></svg>
                </span>
                <span className="tm-strip-tile is-hi">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/></svg>
                </span>
                <span className="tm-strip-tile">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 18h16M7 14l4-4 3 3 5-6"/></svg>
                </span>
              </div>
              <div className="tm-project-copy">
                <h2>Image Project</h2>
                <p>Teach based on images, from files or your webcam. Runs 100% locally in your browser with real feature extraction.</p>
              </div>
            </button>
            <button type="button" className="tm-project-card" data-testid="tm-pick-audio" onClick={() => openMode('audio')}>
              <div className="tm-preview-strip is-audio" aria-hidden="true">
                <span className="tm-strip-tile">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 12v1M8 8v8M12 5v14M16 9v6M20 11v2"/></svg>
                </span>
                <span className="tm-strip-tile is-hi">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/></svg>
                </span>
                <span className="tm-strip-tile">FFT</span>
              </div>
              <div className="tm-project-copy">
                <h2>Audio Project</h2>
                <p>Teach from 1-second sounds using your microphone or .wav/.mp3 files with real FFT spectral bands.</p>
              </div>
            </button>

            <button type="button" className="tm-project-card" data-testid="tm-pick-pose" onClick={() => openMode('pose')}>
              <div className="tm-preview-strip is-pose" aria-hidden="true">
                <span className="tm-strip-tile">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="5" r="2.2"/><path d="M12 7v6m0 0-4 7m4-7 4 7M6 10l6 1 6-1"/></svg>
                </span>
                <span className="tm-strip-tile is-hi">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="5" r="2.2"/><path d="M12 7v6m0 0-4 7m4-7 4 7M5 6l7 4 7-4"/></svg>
                </span>
                <span className="tm-strip-tile">33/21</span>
              </div>
              <div className="tm-project-copy">
                <h2>Pose &amp; Hand Project</h2>
                <p>Switch between 33-pt Body skeletons and 21-pt Hand finger tracking via MediaPipe (loads on demand, cover-crop aligned).</p>
              </div>
            </button>

            <button type="button" className="tm-project-card" data-testid="tm-pick-cvlab" onClick={() => openMode('cv_lab')}>
              <div className="tm-preview-strip is-image" aria-hidden="true">
                <span className="tm-strip-tile is-sm">DEF</span>
                <span className="tm-strip-tile is-hi is-sm">NMS</span>
                <span className="tm-strip-tile is-sm">3D</span>
              </div>
              <div className="tm-project-copy">
                <h2>CV Lab</h2>
                <p>Defect inspection (LOO), BBox &amp; Soft-NMS step scrubber, Scharr/Sobel edge &amp; palette tools, and 2D/3D Gaussian Splatting.</p>
              </div>
            </button>

            <button type="button" className="tm-project-card" data-testid="tm-pick-nlp" onClick={() => openMode('nlp')}>
              <div className="tm-preview-strip is-tabular" aria-hidden="true">
                <span className="tm-strip-tile is-sm">TF-IDF</span>
                <span className="tm-strip-tile is-hi is-sm">SVM</span>
                <span className="tm-strip-tile is-sm">CNB</span>
              </div>
              <div className="tm-project-copy">
                <h2>NLP Studio</h2>
                <p>Sentiment, Intent, Spam &amp; Language with 6-way algorithm race, dedup splits, live word attribution &amp; Unseen Vocab checks.</p>
              </div>
            </button>

            <button type="button" className="tm-project-card" data-testid="tm-pick-mlclass" onClick={() => openMode('ml_class')}>
              <div className="tm-preview-strip is-pose" aria-hidden="true">
                <span className="tm-strip-tile is-sm">TREE</span>
                <span className="tm-strip-tile is-hi is-sm">102</span>
                <span className="tm-strip-tile is-sm">PY</span>
              </div>
              <div className="tm-project-copy">
                <h2>ML Class</h2>
                <p>Full 6-family interactive algorithm curriculum: step-by-step animated math, Python/TS code highlight, parameters &amp; .ipynb export.</p>
              </div>
            </button>
          </div>
        </main>
      )}

      {/* ── VIEW 1B: PHASE 2 CV LAB (Defect · BBox & Detect · Edges & Color · Splat 2D/3D · OCR · Cutout) ── */}
      {mode === 'cv_lab' && <CvLabView onNotice={onNotice} onRefreshCatalog={onRefreshCatalog} />}

      {/* ── VIEW 1C: PHASE 3 NLP STUDIO (Sentiment · Intent · Spam · Language · SQL Bridge) ── */}
      {mode === 'nlp' && <NlpStudioView tables={tables} onNotice={onNotice} />}

      {/* ── VIEW 1D: EXNIHILO ML CLASS (Atlas Editorial Lab + Python-Style Docs) ── */}
      {mode === 'ml_class' && (
        <MlClassView onNotice={onNotice} onToggleMenu={() => setMenuOpen((o) => !o)} />
      )}

      {/* ── VIEW 2: FULL-WIDTH INLINE CUSTOM DATASET BUILDER ────────────── */}
      {mode === 'tabular' && builderOpen && (
        <div className="tm-builder-sheet" data-testid="tm-builder-sheet">
          <div className="tm-builder-inner">
            <DatasetBuilderSection
              dataNode={{
                id: 'builder',
                kind: 'data_builder',
                title: datasetSpec.tableName,
                x: 0,
                y: 0,
                config: { datasetSpec },
              }}
              tables={tables}
              rawDataset={rawDataset}
              onEnsureDataNode={() => 'builder'}
              onUpdateNodeConfig={(_, patch) => {
                if (patch.datasetSpec) setDatasetSpec(patch.datasetSpec);
              }}
              onWriteDatasetToSql={handleWriteDatasetToSql}
              onUploadCsvFile={(f) => void handleCsvUpload(f)}
              onBackToCanvas={() => {
                setTabularSource('builder');
                setBuilderOpen(false);
              }}
              onNextStage={() => {
                setTabularSource('builder');
                setBuilderOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* ── VIEW 3: CALM 3-COLUMN CONNECTED WORKSPACE ───────────────────── */}
      {mode !== 'picker' && mode !== 'cv_lab' && mode !== 'nlp' && mode !== 'ml_class' && !builderOpen && (
        <div className={`tm-workspace ${hoodOpen ? 'is-hood-open' : ''}`}>
          <div
            className="tm-stage"
            ref={(el) => {
              (stageRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              (panStageRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            }}
            style={{ cursor: stagePanning ? 'grabbing' : 'grab' }}
            data-testid="tm-stage"
            {...stagePanHandlers}
          >
            {/* Full-viewport live DOM-measured SVG cubic Bézier connectors */}
            <svg className="tm-svg-connectors" width={stageSize.w} height={stageSize.h} aria-hidden="true">
              {wires.map((w) => (
                <path
                  key={w.id}
                  data-testid={`tm-wire-${w.id}`}
                  data-x1={w.x1.toFixed(1)}
                  data-y1={w.y1.toFixed(1)}
                  data-x2={w.x2.toFixed(1)}
                  data-y2={w.y2.toFixed(1)}
                  d={w.d}
                  className={`tm-wire-path ${isTraining ? 'is-active' : ''}`}
                />
              ))}
            </svg>

            <div className="tm-columns">
              {/* ── COLUMN 1: CLASSES (Image / Audio / Pose) OR DATA & SPLIT (Tabular) ── */}
              <div className="tm-col-left">
                {mode === 'image' ? (
                  <>
                    {imageClasses.map((bucket) => (
                      <ImageClassCard
                        key={bucket.id}
                        bucket={bucket}
                        canDelete={imageClasses.length > 2}
                        centerFocus={centerFocus}
                        cardRef={(el) => {
                          if (el) leftCardRefs.current[bucket.id] = el;
                          else delete leftCardRefs.current[bucket.id];
                        }}
                        onRename={(id, name) => setImageClasses((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)))}
                        onToggleEnabled={(id) => setImageClasses((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)))}
                        onDelete={(id) => {
                          delete leftCardRefs.current[id];
                          setImageClasses((prev) => prev.filter((c) => c.id !== id));
                        }}
                        onClearSamples={(id) => setImageClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: [] } : c)))}
                        onAddSamples={(id, samples) => setImageClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: [...c.samples, ...samples] } : c)))}
                        onRemoveSample={(id, sid) => setImageClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: c.samples.filter((s) => s.id !== sid) } : c)))}
                        onNotice={onNotice}
                      />
                    ))}

                    <button
                      type="button"
                      className="tm-add-class"
                      data-testid="tm-add-class"
                      onClick={() =>
                        setImageClasses((prev) => [
                          ...prev,
                          { id: makeMlId('cls'), name: `Class ${prev.length + 1}`, enabled: true, samples: [] },
                        ])
                      }
                    >
                      <span>+ Add a class</span>
                    </button>
                  </>
                ) : mode === 'audio' ? (
                  <>
                    {audioClasses.map((bucket) => (
                      <AudioClassCard
                        key={bucket.id}
                        bucket={bucket}
                        canDelete={audioClasses.length > 2}
                        cardRef={(el) => {
                          if (el) leftCardRefs.current[bucket.id] = el;
                          else delete leftCardRefs.current[bucket.id];
                        }}
                        onRename={(id, name) => setAudioClasses((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)))}
                        onToggleEnabled={(id) => setAudioClasses((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)))}
                        onDelete={(id) => {
                          delete leftCardRefs.current[id];
                          setAudioClasses((prev) => prev.filter((c) => c.id !== id));
                        }}
                        onClearSamples={(id) => setAudioClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: [] } : c)))}
                        onAddSamples={(id, samples) => setAudioClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: [...c.samples, ...samples] } : c)))}
                        onRemoveSample={(id, sid) => setAudioClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: c.samples.filter((s) => s.id !== sid) } : c)))}
                        onNotice={onNotice}
                      />
                    ))}
                    <button
                      type="button"
                      className="tm-add-class"
                      data-testid="tm-add-class"
                      onClick={() =>
                        setAudioClasses((prev) => [
                          ...prev,
                          { id: makeMlId('acls'), name: `Class ${prev.length + 1}`, enabled: true, samples: [] },
                        ])
                      }
                    >
                      <span>+ Add a class</span>
                    </button>
                  </>
                ) : mode === 'pose' ? (
                  <>
                    {poseClasses.map((bucket) => (
                      <PoseClassCard
                        key={bucket.id}
                        bucket={bucket}
                        trackMode={poseTrackMode}
                        onChangeTrackMode={(nextMode) => {
                          if (nextMode === poseTrackMode) return;
                          setPoseTrackMode(nextMode);
                          setPoseClasses((prev) => prev.map((c) => ({ ...c, samples: [] })));
                          setArtifact(null);
                          setPreviewPoseFeatures(null);
                          onNotice(
                            nextMode === 'hand'
                              ? 'Switched to Hand 21-pt tracking (previous body samples cleared so features match).'
                              : 'Switched to Body 33-pt tracking (previous hand samples cleared so features match).',
                            'neutral'
                          );
                        }}
                        canDelete={poseClasses.length > 2}
                        cardRef={(el) => {
                          if (el) leftCardRefs.current[bucket.id] = el;
                          else delete leftCardRefs.current[bucket.id];
                        }}
                        onRename={(id, name) => setPoseClasses((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)))}
                        onToggleEnabled={(id) => setPoseClasses((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)))}
                        onDelete={(id) => {
                          delete leftCardRefs.current[id];
                          setPoseClasses((prev) => prev.filter((c) => c.id !== id));
                        }}
                        onClearSamples={(id) => setPoseClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: [] } : c)))}
                        onAddSamples={(id, samples) => setPoseClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: [...c.samples, ...samples] } : c)))}
                        onRemoveSample={(id, sid) => setPoseClasses((prev) => prev.map((c) => (c.id === id ? { ...c, samples: c.samples.filter((s) => s.id !== sid) } : c)))}
                        onNotice={onNotice}
                      />
                    ))}
                    <button
                      type="button"
                      className="tm-add-class"
                      data-testid="tm-add-class"
                      onClick={() =>
                        setPoseClasses((prev) => [
                          ...prev,
                          { id: makeMlId('pcls'), name: `Class ${prev.length + 1}`, enabled: true, samples: [] },
                        ])
                      }
                    >
                      <span>+ Add a class</span>
                    </button>
                  </>
                ) : (
                  <>
                    {/* Tabular Data Source Card */}
                    <article
                      className="tm-card tm-class-card"
                      ref={(el) => {
                        if (el) leftCardRefs.current['tab_data'] = el;
                        else delete leftCardRefs.current['tab_data'];
                      }}
                    >
                      <div className="tm-class-head">
                        <div className="tm-class-title">
                          <h3>
                            {tabularSource === 'builder'
                              ? datasetSpec.tableName
                              : tabularSource === 'sql'
                                ? selectedTable || 'SQLite Table'
                                : csvDataset?.name || 'CSV / JSON File'}
                          </h3>
                          <span className="tm-pill-muted">
                            {tabularSource === 'builder'
                              ? `${datasetSpec.rowCount.toLocaleString()} rows · ${datasetSpec.columns.length} cols`
                              : tabularSource === 'csv' && csvDataset
                                ? `${csvDataset.rows.length.toLocaleString()} rows`
                                : `${tables.length} tables`}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="tm-mini-link"
                          onClick={() => {
                            setDatasetSpec(createBlankDatasetSpec());
                            setTabularSource('builder');
                            setBuilderOpen(true);
                          }}
                        >
                          Blank custom
                        </button>
                      </div>

                      <div className="tm-class-body">
                        <div className="tm-samples-label"><span>Choose Data Source:</span></div>
                        <div className="tm-tile-row">
                          <button
                            type="button"
                            className={`tm-source-tile is-wide ${tabularSource === 'builder' ? 'is-on' : ''}`}
                            data-testid="tm-open-builder"
                            onClick={() => {
                              setTabularSource('builder');
                              setSourcePane('none');
                              setBuilderOpen(true);
                            }}
                          >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M4 6h16M4 12h16M4 18h10"/><circle cx="18" cy="18" r="2.5"/></svg>
                            <span>Custom Builder</span>
                          </button>

                          <button
                            type="button"
                            className={`tm-source-tile is-wide ${sourcePane === 'sql' || tabularSource === 'sql' ? 'is-on' : ''}`}
                            onClick={() => {
                              setTabularSource('sql');
                              setSourcePane((p) => (p === 'sql' ? 'none' : 'sql'));
                            }}
                          >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>
                            <span>SQLite Table</span>
                          </button>

                          <button
                            type="button"
                            className={`tm-source-tile is-wide ${sourcePane === 'csv' || tabularSource === 'csv' ? 'is-on' : ''}`}
                            onClick={() => {
                              setTabularSource('csv');
                              setSourcePane((p) => (p === 'csv' ? 'none' : 'csv'));
                            }}
                          >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
                            <span>Upload CSV</span>
                          </button>
                        </div>

                        {tabularSource === 'builder' && (
                          <div className="tm-quick-presets">
                            {DATASET_PRESETS.map((p) => (
                              <button
                                key={p.presetId}
                                type="button"
                                className={`tm-chip ${datasetSpec.presetId === p.presetId ? 'is-on' : ''}`}
                                onClick={() => setDatasetSpec(JSON.parse(JSON.stringify(p)))}
                              >
                                {p.tableName}
                              </button>
                            ))}
                            <button type="button" className="tm-mini-link" onClick={() => setBuilderOpen(true)}>
                              Edit columns &amp; rules →
                            </button>
                          </div>
                        )}

                        {sourcePane === 'sql' && (
                          <div className="tm-inline-list">
                            {tables.length === 0 ? (
                              <p className="tm-muted-sm">No SQLite tables yet — create one via Custom Builder or SQL Studio.</p>
                            ) : (
                              tables.map((t) => (
                                <button
                                  key={t.tableName}
                                  type="button"
                                  className={`tm-inline-item ${selectedTable === t.tableName ? 'is-on' : ''}`}
                                  onClick={() => setSelectedTable(t.tableName)}
                                >
                                  <strong>{t.tableName}</strong>
                                  <span>{t.rowCount} rows</span>
                                </button>
                              ))
                            )}
                          </div>
                        )}

                        {sourcePane === 'csv' && (
                          <label className="tm-drop-tile" style={{ marginTop: 10 }}>
                            <input
                              type="file"
                              accept=".csv,.tsv,.json"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) void handleCsvUpload(f);
                              }}
                            />
                            <span>{csvDataset ? `Loaded: ${csvDataset.name} (${csvDataset.rows.length} rows)` : 'Choose CSV, TSV, or JSON file (stays 100% local)'}</span>
                          </label>
                        )}
                      </div>
                    </article>

                    {/* Clean & Split Card */}
                    <article
                      className="tm-card tm-class-card"
                      ref={(el) => {
                        if (el) leftCardRefs.current['tab_split'] = el;
                        else delete leftCardRefs.current['tab_split'];
                      }}
                    >
                      <div className="tm-class-head">
                        <div className="tm-class-title">
                          <h3>Clean &amp; Split</h3>
                          <span className="tm-pill-muted">{trainPct} / {valPct} / {Math.max(5, 100 - trainPct - valPct)}</span>
                        </div>
                        <button type="button" className="tm-mini-link" onClick={() => setSplitExpanded((v) => !v)}>
                          {splitExpanded ? 'Hide options' : 'Customize'}
                        </button>
                      </div>
                      <div className="tm-class-body">
                        <div className="tm-field-row">
                          <label className="tm-field">
                            <span>Target Column</span>
                            <select value={targetColumn} onChange={(e) => setTargetColumn(e.target.value)}>
                              <option value="">None (Clustering)</option>
                              {availableCols.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </label>
                          <label className="tm-field">
                            <span>Split Strategy</span>
                            <select value={splitStrategy} onChange={(e) => setSplitStrategy(e.target.value as 'stratified' | 'random' | 'chronological')}>
                              <option value="stratified">Stratified</option>
                              <option value="random">Random</option>
                              <option value="chronological">Chronological</option>
                            </select>
                          </label>
                        </div>
                        <div className="tm-splitbar">
                          <i style={{ flex: trainPct }} />
                          <i style={{ flex: valPct }} />
                          <i style={{ flex: Math.max(5, 100 - trainPct - valPct) }} />
                        </div>
                        {splitExpanded && (
                          <div className="tm-split-extra">
                            <label className="tm-slider">
                              <div><span>Train %</span><b>{trainPct}%</b></div>
                              <input type="range" min={50} max={85} value={trainPct} onChange={(e) => {
                                const nt = Number(e.target.value);
                                setTrainPct(nt);
                                setValPct((v) => Math.min(v, 95 - nt));
                              }} />
                            </label>
                            <div className="tm-excl-chips">
                              <small>Exclude columns:</small>
                              {availableCols.filter((c) => c !== targetColumn).map((c) => {
                                const out = excludedCols.includes(c);
                                return (
                                  <button
                                    key={c}
                                    type="button"
                                    className={`tm-chip ${out ? 'is-off' : ''}`}
                                    onClick={() => setExcludedCols((prev) => (out ? prev.filter((x) => x !== c) : [...prev, c]))}
                                  >
                                    {out ? '× ' : ''}{c}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  </>
                )}
              </div>

              {/* ── COLUMN 2: TRAINING CARD (smoothly expands for live NN training, then shrinks back!) ── */}
              <div className={`tm-col-mid ${nnAnimActive && trainKind === 'train_nn' ? 'is-nn-expanded' : ''}`}>
                <section className={`tm-card tm-train-card ${nnAnimActive && trainKind === 'train_nn' ? 'is-nn-expanded' : ''}`} ref={trainCardRef} data-testid="tm-train-card">
                  <div className="tm-train-top">
                    <div className="tm-train-head-row">
                      <h3>Training</h3>
                      {nnAnimActive && trainKind === 'train_nn' && (
                        <span className="tm-nn-live-badge">
                          <i /> {liveEpoch ? `Epoch ${liveEpoch.epoch}/${liveEpoch.totalEpochs}` : 'Training…'}
                        </span>
                      )}
                    </div>

                    {/* Expanded animated Neural Network stage (active during training or Replay, auto-shrinks when done!) */}
                    {nnAnimActive && trainKind === 'train_nn' && (
                      <div className="tm-nn-expand-box" data-testid="tm-nn-expanded">
                        <NeuralNetNodeGraph
                          layers={[
                            splitDataset?.featureCount ?? (mode === 'pose' ? POSE_FEATURE_COUNT : mode === 'image' ? 72 : mode === 'audio' ? 72 : 4),
                            ...hiddenLayers.map((n) => Math.min(6, n)),
                            splitDataset?.preprocessor.classLabels.length || (mode === 'image' ? activeImageClasses.length || 2 : 2),
                          ]}
                          inputLabels={
                            mode === 'pose'
                              ? Array.from({ length: 6 }, (_, i) =>
                                  poseTrackMode === 'hand'
                                    ? humanizeHandFeatureName(`pose_${i}`)
                                    : humanizePoseFeatureName(`pose_${i}`)
                                )
                              : mode === 'audio'
                                ? Array.from({ length: 6 }, (_, i) => humanizeAudioFeatureName(`band_${i}`))
                                : mode === 'image'
                                  ? ['Top-L', 'Top-M', 'Top-R', 'Mid-L', 'Center', 'Mid-R']
                                  : splitDataset?.preprocessor.expandedNames
                          }
                          outputLabels={splitDataset?.preprocessor.classLabels ?? (mode === 'image' ? imageClasses.filter((c) => c.enabled).map((c) => c.name) : undefined)}
                          snapshot={liveEpoch ?? artifact?.evalReport.history.slice(-1)[0] ?? null}
                          isTraining={true}
                          outputProbs={nnOutProbs}
                          height={210}
                        />
                        <div className="tm-nn-live-stats">
                          <div><small>Train Loss</small><b>{liveEpoch?.trainLoss.toFixed(3) ?? '—'}</b></div>
                          <div><small>Val Loss</small><b>{liveEpoch?.valLoss.toFixed(3) ?? '—'}</b></div>
                          <div><small>Accuracy</small><b>{liveEpoch?.valMetric !== undefined ? `${Math.round(liveEpoch.valMetric * 100)}%` : '…'}</b></div>
                        </div>
                        <div className="tm-progress">
                          <i style={{ width: `${liveEpoch ? Math.round((liveEpoch.epoch / Math.max(1, liveEpoch.totalEpochs)) * 100) : 10}%` }} />
                        </div>
                      </div>
                    )}

                    {isTraining ? (
                      <button type="button" className="tm-btn-train is-stop" onClick={() => { clearNnTimers(); setNnAnimActive(false); mlWorkerClient.abortActive(); }}>
                        Stop Training
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="tm-btn-train"
                        data-testid="tm-btn-train"
                        disabled={!canTrain}
                        onClick={() => void handleTrain()}
                        title={!canTrain && mode === 'image' ? 'Add at least 2 images to 2 classes first' : 'Train model'}
                      >
                        Train Model
                      </button>
                    )}

                    <button
                      type="button"
                      className="tm-btn-autotune"
                      data-testid="tm-btn-autotune"
                      disabled={!canTrain || isTraining}
                      onClick={() => applyAutoTune(false)}
                      title="Automatically adjust epochs, batch size, learning rate, layers & L2 for your dataset"
                    >
                      ✦ Auto-Tune Parameters
                    </button>

                    {lastTuneNote && !nnAnimActive && mode !== 'image' && (
                      <p className="tm-tune-note">{lastTuneNote}</p>
                    )}

                    {imageImbalanceInfo && (
                      <p className="tm-imbalance-note" data-testid="tm-imbalance-warn">
                        Balanced weights ON: <strong>{imageImbalanceInfo.maxName}</strong> ({imageImbalanceInfo.maxN}) vs <strong>{imageImbalanceInfo.minName}</strong> ({imageImbalanceInfo.minN}). Add more to {imageImbalanceInfo.minName} for best accuracy.
                      </p>
                    )}

                    {artifact?.evalReport.generalizationWarning && !nnAnimActive && (
                      <button
                        type="button"
                        className="tm-imbalance-note tm-warn-btn"
                        data-testid="tm-train-gen-warn"
                        onClick={() => setHoodOpen(true)}
                      >
                        {(() => {
                          const lines = artifact.evalReport.generalizationWarning.split('\n').filter(Boolean);
                          return lines.length > 1
                            ? `${lines.length} reality checks flagged — view Under the hood →`
                            : artifact.evalReport.generalizationWarning;
                        })()}
                      </button>
                    )}

                    {!canTrain && mode !== 'tabular' && (
                      <p className="tm-train-hint">
                        {activeClassCount < 2
                          ? `Add 2+ ${mode === 'audio' ? 'clips' : mode === 'pose' ? 'poses' : 'samples'} to at least 2 classes.`
                          : `Need 12+ total ${mode === 'audio' ? 'clips' : mode === 'pose' ? 'poses' : 'samples'} (${mediaTotalSamples}/12).`}
                      </p>
                    )}
                    {imageTrainStatus && (
                      <p className="tm-tune-note" data-testid="tm-img-status">{imageTrainStatus}</p>
                    )}

                    {artifact && !isTraining && !nnAnimActive && (
                      <div className="tm-train-done-row">
                        <span
                          className={`tm-train-done ${mode === 'image' && imageBundle?.lowConfidenceTest && !imageBundle.insufficientTestData ? 'is-warn' : ''}`}
                          data-testid="tm-train-summary"
                        >
                          {mode === 'image' && imageBundle?.insufficientTestData
                            ? 'Too few unique angles for honest test %'
                            : mode === 'image' && imageBundle?.lowConfidenceTest && artifact.evalReport.classification
                              ? `${(artifact.evalReport.classification.accuracy * 100).toFixed(0)}% (tiny test: ${imageBundle.uniqueTestGroups} unique)`
                              : artifact.evalReport.classification
                                ? `${(artifact.evalReport.classification.accuracy * 100).toFixed(1)}% accuracy`
                                : artifact.evalReport.regression
                                  ? `R² ${artifact.evalReport.regression.r2.toFixed(2)}`
                                  : `Silhouette ${artifact.evalReport.clustering?.silhouette.toFixed(2)}`}
                        </span>
                        {artifact.weights.type === 'mlp' && artifact.evalReport.history.length > 0 && (
                          <button
                            type="button"
                            className="tm-mini-link"
                            data-testid="tm-replay-nn"
                            onClick={() => playNnHistoryAnimation(artifact.evalReport.history)}
                          >
                            Replay History
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Collapsible Advanced Accordion */}
                  <div className="tm-adv-wrap">
                    <button
                      type="button"
                      className={`tm-adv-toggle ${advancedOpen ? 'is-open' : ''}`}
                      data-testid="tm-adv-toggle"
                      onClick={() => setAdvancedOpen((o) => !o)}
                    >
                      <span>Advanced</span>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d={advancedOpen ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
                      </svg>
                    </button>

                    {advancedOpen && (
                      <div className="tm-adv-body">
                        {mode === 'image' ? (
                          <>
                            <label className="tm-adv-row is-stacked">
                              <span>Backbone</span>
                              <select
                                data-testid="tm-image-backbone"
                                value={imageBackbone}
                                onChange={(e) => setImageBackbone(e.target.value as ImageBackboneMode)}
                              >
                                <option value="mobilenetv3">MobileNetV3-Small (semantic ★)</option>
                                <option value="baseline72">Color/Edge Baseline (72-dim offline)</option>
                              </select>
                            </label>
                            <label className="tm-adv-row is-stacked">
                              <span>Detection Mode</span>
                              <select
                                data-testid="tm-image-predmode"
                                value={imagePredMode}
                                onChange={(e) => setImagePredMode(e.target.value as ImagePredictionMode)}
                              >
                                <option value="multi">Multi-label (Both Objects ★)</option>
                                <option value="single">Single-label (Softmax)</option>
                              </select>
                            </label>
                            <label className="tm-adv-row is-stacked">
                              <span>Head Algorithm</span>
                              <select
                                data-testid="tm-image-algo"
                                value={imageAlgo}
                                onChange={(e) => setImageAlgo(e.target.value as 'auto' | ImageHeadAlgo)}
                              >
                                <option value="auto">Auto ★ (matches unique count)</option>
                                <option value="prototype">Cosine Prototype (few-shot)</option>
                                <option value="logistic">Softmax Logistic (L2)</option>
                                <option value="mlp">Neural Network (MLP)</option>
                              </select>
                            </label>
                            <label className="tm-switch">
                              <input
                                type="checkbox"
                                data-testid="tm-center-focus-toggle"
                                checked={centerFocus}
                                onChange={(e) => setCenterFocus(e.target.checked)}
                              />
                              <span>Center-Focus Crop (inner 64%)</span>
                            </label>
                            <div className="tm-adv-row is-stacked">
                              <span>Abstention Threshold</span>
                              <input
                                type="number"
                                data-testid="tm-abstention-input"
                                min={0.4}
                                max={0.85}
                                step={0.05}
                                value={abstentionThr}
                                onChange={(e) => setAbstentionThr(Math.max(0.4, Math.min(0.85, Number(e.target.value) || 0.6)))}
                              />
                            </div>
                            <div className="tm-adv-row is-stacked">
                              <span>Saliency Grid</span>
                              <select
                                data-testid="tm-saliency-grid"
                                value={salGrid}
                                onChange={(e) => setSalGrid(Number(e.target.value) as 4 | 6 | 8)}
                              >
                                <option value={4}>4×4 (fast)</option>
                                <option value={6}>6×6 (balanced)</option>
                                <option value={8}>8×8 (detailed)</option>
                              </select>
                            </div>
                            <p className="tm-adv-note">
                              {imageBackbone === 'mobilenetv3'
                                ? <><strong>MobileNetV3-Small (~4 MB CDN)</strong> extracts 1024-dim semantic features + left/right crops for dual-object detection. Falls back to 72-dim offline if blocked.</>
                                : <><strong>72-dim Color/Edge Baseline (0 MB offline)</strong>. Uses group-aware dHash64 splits to prevent duplicate leakage.</>}
                            </p>
                          </>
                        ) : (
                        <>
                        <label className="tm-switch" style={{ marginBottom: 2 }}>
                          <input type="checkbox" checked={autoTuneOnTrain} onChange={(e) => setAutoTuneOnTrain(e.target.checked)} />
                          <span>Auto-tune on train</span>
                        </label>
                        <label className="tm-adv-row is-stacked">
                          <span>Model Architecture</span>
                          <select
                            value={trainKind}
                            onChange={(e) => {
                              const nextK = e.target.value as MLNodeKind;
                              setTrainKind(nextK);
                              if (nextK === 'train_kmeans') setTargetColumn('');
                              // Reset LR to a healthy default for the chosen model family
                              if (nextK === 'train_gbdt') setLearningRate(0.1);
                              else if (nextK === 'train_nn') setLearningRate(mode === 'tabular' ? 0.02 : mode === 'pose' ? 0.008 : 0.01);
                              else if (nextK === 'train_linear') setLearningRate(0.05);
                            }}
                          >
                            {availableModels.map((m) => (
                              <option key={m.kind} value={m.kind}>
                                {m.kind === 'train_gbdt' ? 'GBDT Booster (binary)' : m.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        {(trainKind === 'train_nn' || trainKind === 'train_linear') && (
                          <>
                            <div className="tm-adv-row">
                              <span>Epochs: <HelpTip text={TOOLTIPS.epochs} /></span>
                              <input type="number" min={1} max={500} value={epochs} onChange={(e) => setEpochs(Math.max(1, Math.min(500, Number(e.target.value) || 50)))} />
                            </div>
                            <div className="tm-adv-row">
                              <span>Batch Size: <HelpTip text={TOOLTIPS.batchSize} /></span>
                              <select value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))}>
                                {[16, 32, 64, 128, 256, 512].map((b) => <option key={b} value={b}>{b}</option>)}
                              </select>
                            </div>
                            <div className="tm-adv-row">
                              <span>Learning Rate: <HelpTip text={TOOLTIPS.learningRate} /></span>
                              <input type="number" min={0.0001} max={0.5} step={0.001} value={learningRate} onChange={(e) => setLearningRate(Math.max(0.0001, Number(e.target.value) || 0.001))} />
                            </div>
                          </>
                        )}

                        {trainKind === 'train_nn' && (
                          <div className="tm-adv-row">
                            <span>Layers</span>
                            <input
                              value={hiddenLayers.join(',')}
                              onChange={(e) => {
                                const parsed = e.target.value.split(',').map((s) => Math.max(2, Math.min(8, Number(s.trim()) || 4))).slice(0, 3);
                                if (parsed.length) setHiddenLayers(parsed);
                              }}
                            />
                          </div>
                        )}

                        {(trainKind === 'train_gbdt' || trainKind === 'train_rf') && (
                          <div className="tm-adv-row">
                            <span>Trees</span>
                            <input type="number" min={10} max={100} value={nTrees} onChange={(e) => setNTrees(Math.max(10, Math.min(100, Number(e.target.value) || 40)))} />
                          </div>
                        )}
                        {trainKind === 'train_gbdt' && (
                          <div className="tm-adv-row">
                            <span>Learning Rate: <HelpTip text={TOOLTIPS.learningRate} /></span>
                            <input type="number" min={0.01} max={0.4} step={0.01} value={learningRate} onChange={(e) => setLearningRate(Math.max(0.01, Math.min(0.4, Number(e.target.value) || 0.1)))} />
                          </div>
                        )}

                        {(trainKind === 'train_gbdt' || trainKind === 'train_rf' || trainKind === 'train_tree') && (
                          <div className="tm-adv-row">
                            <span>Max Depth</span>
                            <input type="number" min={1} max={7} value={maxDepth} onChange={(e) => setMaxDepth(Math.max(1, Math.min(7, Number(e.target.value) || 3)))} />
                          </div>
                        )}

                        {trainKind === 'train_kmeans' && (
                          <div className="tm-adv-row">
                            <span>Clusters (K)</span>
                            <input type="number" min={2} max={6} value={kClusters} onChange={(e) => setKClusters(Math.max(2, Math.min(6, Number(e.target.value) || 3)))} />
                          </div>
                        )}

                        <button type="button" className="tm-adv-reset" onClick={resetDefaults}>
                          ↺ Reset Defaults
                        </button>
                        </>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      className="tm-hood-btn"
                      data-testid="tm-btn-hood"
                      onClick={() => setHoodOpen((o) => !o)}
                    >
                      <span>Under the hood</span>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M5 20V10M12 20V4M19 20v-7" />
                      </svg>
                    </button>
                  </div>
                </section>
              </div>

              {/* ── COLUMN 3: PREVIEW CARD (exact Teachable Machine output node!) ── */}
              <div className="tm-col-right">
                <section className="tm-card tm-preview-card" ref={previewCardRef} data-testid="tm-preview-card">
                  <div className="tm-preview-head">
                    <h3>Preview</h3>
                    <button
                      type="button"
                      className="tm-btn-export"
                      data-testid="tm-btn-export"
                      disabled={!artifact}
                      onClick={() => setExportOpen(true)}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 16V4m0 0-4 4m4-4 4 4M4 20h16" />
                      </svg>
                      Export Model
                    </button>
                  </div>

                  {!artifact ? (
                    <p className="tm-preview-empty">You must train a model on the left before you can preview it here.</p>
                  ) : mode === 'image' || mode === 'audio' || mode === 'pose' ? (
                    <div className="tm-preview-body">
                      <div className="tm-preview-controls">
                        <label className="tm-switch">
                          <input type="checkbox" checked={previewInputOn} onChange={(e) => setPreviewInputOn(e.target.checked)} />
                          <span>Input {previewInputOn ? 'ON' : 'OFF'}</span>
                        </label>
                        {mode === 'audio' ? (
                          <select value={previewAudioSource} onChange={(e) => setPreviewAudioSource(e.target.value as 'mic' | 'file')}>
                            <option value="mic">Microphone</option>
                            <option value="file">File</option>
                          </select>
                        ) : (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            {previewImageSource === 'webcam' && (
                              <button type="button" className="tm-mini-link" onClick={() => setPreviewFlip((f) => !f)}>Flip</button>
                            )}
                            <select value={previewImageSource} onChange={(e) => setPreviewImageSource(e.target.value as 'file' | 'webcam')}>
                              <option value="file">File</option>
                              <option value="webcam">Webcam</option>
                            </select>
                          </div>
                        )}
                      </div>

                      {previewInputOn && mode === 'audio' && (
                        previewAudioSource === 'mic' ? (
                          <div className="tm-muted-sm" style={{ textAlign: 'center', padding: '10px 6px' }}>
                            Listening to live microphone… speak or play a sound to see probabilities update.
                          </div>
                        ) : (
                          <label className="tm-drop-tile">
                            <input
                              type="file"
                              accept="audio/*"
                              style={{ display: 'none' }}
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                try {
                                  const s = await decodeAudioFileToSamples(f, 1);
                                  if (s[0]) setPreviewAudioFeatures(s[0].features);
                                } catch (err) {
                                  onNotice(err instanceof Error ? err.message : 'Invalid audio file.', 'danger');
                                }
                              }}
                            />
                            <span>Choose a .wav or .mp3 clip to test</span>
                          </label>
                        )
                      )}

                      {previewInputOn && (mode === 'image' || mode === 'pose') && (
                        previewImageSource === 'webcam' ? (
                          <div className="tm-cam-box is-preview" style={{ position: 'relative' }}>
                            <video ref={previewVideoRef} playsInline muted style={{ transform: previewFlip ? 'scaleX(-1)' : undefined }} />
                            {mode === 'image' && centerFocus && <div className="tm-crop-guide" data-testid="tm-preview-crop-guide" aria-hidden="true" />}
                            {mode === 'pose' && <canvas ref={previewPoseOverlayRef} width={320} height={320} className="tm-pose-overlay" />}
                          </div>
                        ) : (
                          <label className="tm-drop-tile">
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                try {
                                  if (mode === 'pose') {
                                    if (poseTrackMode === 'hand') await getHandLandmarker(undefined, 'IMAGE');
                                    else await getPoseLandmarker(undefined, 'IMAGE');
                                    const url = await new Promise<string>((res, rej) => {
                                      const r = new FileReader();
                                      r.onload = () => res(String(r.result));
                                      r.onerror = () => rej(new Error('Read failed'));
                                      r.readAsDataURL(f);
                                    });
                                    const img = await new Promise<HTMLImageElement>((res, rej) => {
                                      const i = new Image();
                                      i.onload = () => res(i);
                                      i.onerror = () => rej(new Error('Invalid image'));
                                      i.src = url;
                                    });
                                    const s =
                                      poseTrackMode === 'hand'
                                        ? await detectHandSample(img, false)
                                        : await detectPoseSample(img, false);
                                    if (!s) {
                                      onNotice(`No ${poseTrackMode === 'hand' ? 'hand' : 'pose'} detected in test image.`, 'neutral');
                                      return;
                                    }
                                    setPreviewImageDataUrl(s.dataUrl);
                                    setPreviewPoseFeatures(s.features);
                                  } else {
                                    const s = await loadFileToImageSample(f, centerFocus);
                                    setPreviewImageDataUrl(s.dataUrl);
                                    setPreviewImageFeatures(s.features);
                                    setPreviewImageCrops(null);
                                    setSaliency(null);
                                    setSalCellIdx(null);
                                    setSalOpen(false);
                                    setSalPlaying(false);
                                    if (imageBundle?.featureSource === 'mobilenetv3') {
                                      const img = await new Promise<HTMLImageElement>((res, rej) => {
                                        const el = new Image();
                                        el.onload = () => res(el);
                                        el.onerror = () => rej(new Error('Image load failed'));
                                        el.src = s.dataUrl;
                                      });
                                      const fullCv = cropSourceToCanvas(img, 224, false, 'full', centerFocus);
                                      const leftCv = cropSourceToCanvas(img, 224, false, 'left', false);
                                      const rightCv = cropSourceToCanvas(img, 224, false, 'right', false);
                                      const [full, left, right] = await Promise.all([
                                        embedWithMobileNet(fullCv),
                                        embedWithMobileNet(leftCv),
                                        embedWithMobileNet(rightCv),
                                      ]);
                                      if (full) setPreviewImageCrops({ full, left, right });
                                    }
                                  }
                                } catch (err) {
                                  onNotice(err instanceof Error ? err.message : 'Invalid image.', 'danger');
                                }
                              }}
                            />
                            {previewImageDataUrl ? (
                              <img src={previewImageDataUrl} alt="Preview test" className="tm-preview-img" />
                            ) : (
                              <span>{mode === 'pose' ? 'Drop or choose a pose photo' : 'Drop or choose a test image'}</span>
                            )}
                          </label>
                        )
                      )}

                      <div className="tm-arrow-down" aria-hidden="true">↓</div>

                      <div className="tm-output-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Output</span>
                        {mode === 'image' && imageBundle && (previewImageDataUrl || previewImageSource === 'webcam') && (
                          <button
                            type="button"
                            className="tm-mini-link"
                            data-testid="tm-explain-frame"
                            disabled={salComputing}
                            onClick={() => {
                              if (salOpen && saliency) {
                                setSalOpen(false);
                                setSalPlaying(false);
                              } else {
                                void runExplainFrame();
                              }
                            }}
                          >
                            {salComputing ? 'Explaining…' : salOpen ? 'Hide Saliency' : 'Explain Frame'}
                          </button>
                        )}
                      </div>

                      {mode === 'image' && imageGuardPred && (imageGuardPred.detectedLabels.length >= 2 || imageGuardPred.isUncertain || imageGuardPred.isOod) && (
                        <div className="tm-guard-row" data-testid="tm-guard-badges">
                          {imageGuardPred.detectedLabels.length >= 2 && (
                            <span className="tm-guard-pill is-multi" data-testid="tm-multi-pill">
                              Both detected: {imageGuardPred.detectedLabels.join(' + ')}
                            </span>
                          )}
                          {imageGuardPred.isUncertain && (
                            <span className="tm-guard-pill">
                              Uncertain (&lt; {Math.round(abstentionThr * 100)}%)
                            </span>
                          )}
                          {imageGuardPred.isOod && (
                            <span className="tm-guard-pill is-ood">
                              Unfamiliar frame (OOD)
                            </span>
                          )}
                        </div>
                      )}

                      <div className="tm-prob-list">
                        {(() => {
                          const list = liveMediaProbs ?? artifact.preprocessor.classLabels.map((lbl) => ({ label: lbl, prob: 0 }));
                          const topProb = Math.max(...list.map((x) => x.prob), 0.01);
                          return list.map((item, i) => {
                            const isWin = item.prob > 0 && Math.abs(item.prob - topProb) < 0.001;
                            return (
                              <div key={item.label} className={`tm-prob-row ${isWin ? 'is-win' : ''}`}>
                                <span>{item.label}</span>
                                <div className="tm-prob-track">
                                  <i style={{ width: `${Math.round(item.prob * 100)}%`, background: CLASS_COLORS[i % CLASS_COLORS.length] }} />
                                </div>
                                <b>{Math.round(item.prob * 100)}%</b>
                              </div>
                            );
                          });
                        })()}
                      </div>

                      {mode === 'image' && salOpen && saliency && previewImageDataUrl && (
                        <div className="tm-saliency-box" data-testid="tm-saliency-box">
                          <div className="tm-saliency-head">
                            <strong>Occlusion Saliency ({saliency.gridSize}×{saliency.gridSize})</strong>
                            <button type="button" className="tm-mini-link" onClick={() => void runExplainFrame()}>Refresh</button>
                          </div>
                          <div className="tm-saliency-frame">
                            <img src={previewImageDataUrl} alt="Saliency preview" />
                            <div
                              className="tm-saliency-grid"
                              style={{ gridTemplateColumns: `repeat(${saliency.gridSize}, 1fr)`, gridTemplateRows: `repeat(${saliency.gridSize}, 1fr)` }}
                            >
                              {saliency.drops.map((norm, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  data-testid={`tm-sal-cell-${idx}`}
                                  aria-label={`Patch ${idx + 1}: -${Math.round((saliency.rawDrops[idx] ?? 0) * 100)}%`}
                                  className={`tm-saliency-cell ${salCellIdx === idx ? 'is-sel' : ''}`}
                                  style={{ background: `rgba(217, 48, 37, ${(norm * 0.62).toFixed(3)})` }}
                                  onClick={() => { setSalPlaying(false); setSalCellIdx(idx); }}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="tm-saliency-controls">
                            <button
                              type="button"
                              onClick={() => {
                                setSalPlaying(false);
                                const total = saliency.gridSize * saliency.gridSize;
                                setSalCellIdx((prev) => ((prev ?? 0) - 1 + total) % total);
                              }}
                            >
                              Prev
                            </button>
                            <button
                              type="button"
                              onClick={() => setSalPlaying((p) => !p)}
                            >
                              {salPlaying ? 'Pause' : 'Play'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSalPlaying(false);
                                const total = saliency.gridSize * saliency.gridSize;
                                setSalCellIdx((prev) => ((prev ?? -1) + 1) % total);
                              }}
                            >
                              Step
                            </button>
                          </div>
                          {(() => {
                            const idx = salCellIdx ?? saliency.topCell.index;
                            const drop = saliency.rawDrops[idx] ?? 0;
                            const basePct = Math.round(saliency.baseProb * 100);
                            const maskedPct = Math.max(0, Math.round((saliency.baseProb - drop) * 100));
                            const deltaPct = Math.round(drop * 100);
                            const r = Math.floor(idx / saliency.gridSize) + 1;
                            const c = (idx % saliency.gridSize) + 1;
                            return (
                              <div className="tm-saliency-readout" data-testid="tm-saliency-readout">
                                Patch ({r},{c}) · {saliencyLabel}: {basePct}% → {maskedPct}% (−{deltaPct}%)
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="tm-preview-body">
                      <div className="tm-whatif-list">
                        {artifact.preprocessor.encoders.slice(0, 5).map((enc) => (
                          <label key={enc.column} className="tm-field">
                            <span>{enc.column}</span>
                            {enc.kind === 'onehot' ? (
                              <select
                                value={String(whatIfRow[enc.column] ?? enc.imputeValue)}
                                onChange={(e) => setWhatIfRow((prev) => ({ ...prev, [enc.column]: e.target.value }))}
                              >
                                {(enc.categories ?? []).map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                              </select>
                            ) : (
                              <input
                                type="number"
                                step="any"
                                value={String(whatIfRow[enc.column] ?? enc.imputeValue)}
                                onChange={(e) => setWhatIfRow((prev) => ({ ...prev, [enc.column]: Number(e.target.value) }))}
                              />
                            )}
                          </label>
                        ))}
                      </div>

                      <div className="tm-arrow-down" aria-hidden="true">↓</div>

                      <div className="tm-output-head">Output</div>
                      {tabularPred?.probabilities ? (
                        <div className="tm-prob-list">
                          {tabularPred.probabilities.map((p, i) => (
                            <div key={p.label} className="tm-prob-row">
                              <span>{artifact.preprocessor.targetColumn}={p.label}</span>
                              <div className="tm-prob-track">
                                <i style={{ width: `${Math.round(p.prob * 100)}%`, background: CLASS_COLORS[i % CLASS_COLORS.length] }} />
                              </div>
                              <b>{Math.round(p.prob * 100)}%</b>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="tm-pred-val">
                          <b>{tabularPred ? (artifact.task === 'clustering' ? tabularPred.label : tabularPred.value.toFixed(1)) : '—'}</b>
                          <span>{artifact.preprocessor.targetColumn || 'Segment'}</span>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>

          {/* Right Slide-Over "Under the hood" Drawer (pushes stage cleanly!) */}
          <UnderTheHoodDrawer
            open={hoodOpen}
            artifact={artifact}
            splitDataset={splitDataset}
            imageBundle={mode === 'image' ? imageBundle : null}
            threshold={threshold}
            onThresholdChange={setThreshold}
            onClose={() => setHoodOpen(false)}
          />
        </div>
      )}

      {/* Centered Export Model Modal */}
      <ExportModelModal
        open={exportOpen}
        projectTitle={mode === 'tabular' ? datasetSpec.tableName : `${mode}_classifier`}
        mode={mode === 'tabular' ? 'tabular' : 'image'}
        project={project}
        artifact={artifact}
        splitDataset={splitDataset}
        onWritePredictionsToSql={handleWritePredictionsToSql}
        onNotice={onNotice}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
};
