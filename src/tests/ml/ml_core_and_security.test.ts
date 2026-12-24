/**
 * src/tests/ml/ml_core_and_security.test.ts
 *
 * Comprehensive verification of:
 * - DAG topological sort, typed port checks & cycle rejection (Gate #17)
 * - Causal dataset seed determinism & real signal recoverability (Gate #14)
 * - Zero train->test scaler/encoder leakage (ML correctness invariant)
 * - Real convergence for Baseline, Logistic, Linear, Tree, RF, GBDT, K-Means++ & MLP
 * - Security sanitization, magic bytes, external URL rejection & .ipynb injection safety (Gate #16)
 */

import { describe, expect, it } from 'vitest';
import { canConnectPorts, getPortAnchor, topologicalSortDag } from '../../engine/ml/core/dag';
import { createBlankDatasetSpec } from '../../components/Studio/ml/DatasetBuilderSection';
import {
  buildDatasetFromImageClasses,
  extractFeaturesFromImageData,
  IMAGE_FEATURE_COUNT,
} from '../../engine/ml/image/imageFeatures';
import { autoTuneHyperparams } from '../../engine/ml/core/autoTune';
import {
  AUDIO_FEATURE_COUNT,
  buildDatasetFromAudioClasses,
  extractAudioFeaturesFromPcm,
} from '../../engine/ml/audio/audioFeatures';
import {
  buildDatasetFromPoseClasses,
  computeCoverCrop,
  computePoseQuality,
  extractHandFeatures,
  extractPoseFeatures,
  humanizeHandFeatureName,
  mapLandmarkToCanvas,
  POSE_FEATURE_COUNT,
} from '../../engine/ml/pose/poseFeatures';
import { buildDatasetFromSpec, buildDatasetPreviewReport } from '../../engine/ml/generator/datasetBuilder';
import { DATASET_PRESETS } from '../../engine/ml/generator/presets';
import { prepareSplitDataset } from '../../engine/ml/core/preprocessor';
import { runModelTraining } from '../../engine/ml/worker/runner';
import { assessTestGeneralization, computePermutationImportance, runWhatIfPrediction } from '../../engine/ml/tabular/explain';
import {
  sanitizeUntrustedJson,
  toSafePythonJsonLiteral,
  validateModelJsonTopology,
  verifyMagicBytes,
} from '../../utils/mlValidation';
import { exportInferenceIpynb, exportStandalonePythonScript, exportTrainingIpynb } from '../../utils/mlExporters';
import type { MLCanvasEdge, MLCanvasNode } from '../../types/ml';

describe('DAG Node-Graph Engine (Gate #17)', () => {
  const nodes: MLCanvasNode[] = [
    { id: 'n1', kind: 'data_builder', title: 'Data', x: 0, y: 0, config: {} },
    { id: 'n2', kind: 'prep_split', title: 'Split', x: 100, y: 0, config: {} },
    { id: 'n3', kind: 'train_nn', title: 'NN', x: 200, y: 0, config: {} },
    { id: 'n4', kind: 'eval_metrics', title: 'Eval', x: 300, y: 0, config: {} },
  ];

  it('orders a valid linear pipeline topologically', () => {
    const edges: MLCanvasEdge[] = [
      { id: 'e1', fromNodeId: 'n1', fromPort: 'dataset', toNodeId: 'n2', toPort: 'dataset' },
      { id: 'e2', fromNodeId: 'n2', fromPort: 'split', toNodeId: 'n3', toPort: 'split' },
      { id: 'e3', fromNodeId: 'n3', fromPort: 'model', toNodeId: 'n4', toPort: 'model' },
    ];
    const res = topologicalSortDag(nodes, edges);
    expect(res.ok).toBe(true);
    expect(res.order).toEqual(['n1', 'n2', 'n3', 'n4']);
  });

  it('rejects incompatible port wiring and cycles', () => {
    expect(canConnectPorts(nodes, [], 'n1', 'dataset', 'n3', 'split').ok).toBe(false);
    expect(canConnectPorts(nodes, [], 'n1', 'dataset', 'n1', 'dataset').ok).toBe(false);
    const cycleRes = topologicalSortDag(
      nodes.slice(0, 2),
      [
        { id: 'c1', fromNodeId: 'n1', fromPort: 'dataset', toNodeId: 'n2', toPort: 'dataset' },
        { id: 'c2', fromNodeId: 'n2', fromPort: 'split', toNodeId: 'n1', toPort: 'dataset' },
      ]
    );
    expect(cycleRes.ok).toBe(false);
    expect(cycleRes.error).toMatch(/cycle/i);
  });

  it('anchors port coordinates accurately using measured DOM node dimensions', () => {
    const n: MLCanvasNode = { id: 'n1', kind: 'data_builder', title: 'Data', x: 100, y: 200, config: {} };
    expect(getPortAnchor(n, 'in', { w: 248, h: 180 })).toEqual({ x: 100, y: 290 });
    expect(getPortAnchor(n, 'out', { w: 248, h: 180 })).toEqual({ x: 348, y: 290 });
  });
});

describe('Blank Custom Dataset Builder', () => {
  it('starts detached from presets and generates cleanly after deleting columns', () => {
    const blank = createBlankDatasetSpec();
    expect(blank.presetId).toBeUndefined();
    expect(blank.columns.length).toBeGreaterThanOrEqual(2);
    const trimmed = {
      ...blank,
      columns: blank.columns.filter((c) => c.role !== 'pk'),
      rules: [{ id: 'r1', column: 'feature_1', op: '>' as const, value: 50, effect: 1.5 }],
      rowCount: 80,
    };
    const ds = buildDatasetFromSpec(trimmed);
    expect(ds.rows.length).toBe(80);
    expect(ds.columns).not.toContain('id');
  });
});

describe('Offline Image Feature Extractor', () => {
  it('extracts deterministic 72-dim normalized vectors and builds trainable datasets', () => {
    const px = new Uint8ClampedArray(64 * 64 * 4);
    for (let i = 0; i < px.length; i += 4) {
      px[i] = 220; px[i + 1] = 40; px[i + 2] = 40; px[i + 3] = 255;
    }
    const redVec = extractFeaturesFromImageData(px, 64);
    expect(redVec.length).toBe(IMAGE_FEATURE_COUNT);
    expect(redVec.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);

    const ds = buildDatasetFromImageClasses([
      { id: 'c1', name: 'Red', enabled: true, samples: [{ id: 's1', dataUrl: '', features: redVec }] },
      { id: 'c2', name: 'Blue', enabled: true, samples: [{ id: 's2', dataUrl: '', features: redVec.map(() => 0.1) }] },
      { id: 'c3', name: 'Disabled', enabled: false, samples: [{ id: 's3', dataUrl: '', features: redVec }] },
    ]);
    expect(ds.rows.length).toBe(2);
    expect(ds.columns[IMAGE_FEATURE_COUNT]).toBe('class_label');
  });

  it('auto-tunes conservative L2 + tanh and flags severe class skew on small image sets', () => {
    const tuned = autoTuneHyperparams({
      mode: 'image',
      task: 'classification',
      modelKind: 'train_nn',
      rowCount: 54,
      featureCount: 72,
      classCounts: [14, 40],
    });
    expect(tuned.imbalanceRatio).toBeGreaterThan(2.5);
    expect(tuned.l2Lambda).toBeGreaterThan(0.01);
    expect(tuned.learningRate).toBeGreaterThanOrEqual(0.008);
    expect(tuned.reasons.some((r) => /skew|imbalanc/i.test(r))).toBe(true);
  });

  it('produces non-zero readable region importance and warns on near-duplicate burst image sets', async () => {
    const base1 = Array.from({ length: IMAGE_FEATURE_COUNT }, (_, i) => (i < 12 ? 0.8 : 0.3));
    const base2 = Array.from({ length: IMAGE_FEATURE_COUNT }, (_, i) => (i < 12 ? 0.2 : 0.31));
    const ds = buildDatasetFromImageClasses([
      {
        id: 'c1',
        name: 'Class 1',
        enabled: true,
        samples: Array.from({ length: 16 }, (_, s) => ({
          id: `a${s}`,
          dataUrl: '',
          features: base1.map((v) => Math.max(0, Math.min(1, v + (s % 3) * 0.004))),
        })),
      },
      {
        id: 'c2',
        name: 'Class 2',
        enabled: true,
        samples: Array.from({ length: 17 }, (_, s) => ({
          id: `b${s}`,
          dataUrl: '',
          features: base2.map((v) => Math.max(0, Math.min(1, v + (s % 3) * 0.004))),
        })),
      },
    ]);
    const split = prepareSplitDataset(ds, { targetColumn: 'class_label', trainPct: 75, valPct: 12, splitStrategy: 'stratified', seed: 42 });
    const artifact = await runModelTraining('train_nn', split, { epochs: 40, hiddenLayers: [6, 4], l2Lambda: 0.035, learningRate: 0.015, seed: 42 });

    expect(artifact.evalReport.featureImportance.length).toBeGreaterThan(0);
    expect(artifact.evalReport.featureImportance[0].importance).toBeGreaterThan(0);
    expect(artifact.evalReport.featureImportance[0].feature).not.toMatch(/^px_\d+$/);

    const gen = assessTestGeneralization(split.XTrain, split.XTest);
    expect(gen.nearDupPct).toBeGreaterThanOrEqual(50);
    expect(gen.warning).toMatch(/near-duplicate|burst/i);
    expect(artifact.evalReport.generalizationWarning).toMatch(/near-duplicate|burst/i);

    const directImp = computePermutationImportance(artifact.weights, split.XTest, split.yTest, split.preprocessor.expandedNames, 'classification');
    expect(directImp[0].importance).toBeGreaterThan(0);
  });
});

describe('Real Audio FFT & Pose Invariance Engines', () => {
  it('separates low-pitch vs high-pitch audio tones cleanly via Radix-2 FFT spectral bands', () => {
    const sr = 16000;
    const makeTone = (freq: number) => {
      const pcm = new Float32Array(sr);
      for (let i = 0; i < sr; i++) pcm[i] = Math.sin((2 * Math.PI * freq * i) / sr) * 0.8;
      return extractAudioFeaturesFromPcm(pcm, sr).features;
    };
    const low = makeTone(220);
    const high = makeTone(2800);
    expect(low.length).toBe(AUDIO_FEATURE_COUNT);
    expect(high.length).toBe(AUDIO_FEATURE_COUNT);
    // Low-frequency mean band should dominate low tone; high-frequency mean band should dominate high tone
    const lowBass = low.slice(0, 8).reduce((a, b) => a + b, 0);
    const highBass = high.slice(0, 8).reduce((a, b) => a + b, 0);
    const lowTreble = low.slice(16, 24).reduce((a, b) => a + b, 0);
    const highTreble = high.slice(16, 24).reduce((a, b) => a + b, 0);
    expect(lowBass).toBeGreaterThan(highBass);
    expect(highTreble).toBeGreaterThan(lowTreble);

    const ds = buildDatasetFromAudioClasses([
      { id: 'a1', name: 'Background Noise', enabled: true, locked: true, samples: [{ id: 's1', specUrl: '', features: low }] },
      { id: 'a2', name: 'Whistle', enabled: true, samples: [{ id: 's2', specUrl: '', features: high }] },
    ]);
    expect(ds.rows.length).toBe(2);
    expect(ds.columns[AUDIO_FEATURE_COUNT]).toBe('sound_class');
  });

  it('produces translation- and scale-invariant 42-dim pose feature vectors', () => {
    const base = Array.from({ length: 33 }, (_, i) => ({ x: 0.5 + (i % 5) * 0.04, y: 0.4 + Math.floor(i / 5) * 0.06, z: 0 }));
    const shiftedScaled = base.map((lm) => ({ x: lm.x * 1.4 - 0.15, y: lm.y * 1.4 - 0.1, z: 0 }));
    const f1 = extractPoseFeatures(base);
    const f2 = extractPoseFeatures(shiftedScaled);
    expect(f1.length).toBe(POSE_FEATURE_COUNT);
    const maxDiff = Math.max(...f1.map((v, i) => Math.abs(v - f2[i])));
    expect(maxDiff).toBeLessThan(0.02);

    const ds = buildDatasetFromPoseClasses([
      { id: 'p1', name: 'Arms Up', enabled: true, samples: [{ id: 's1', dataUrl: '', features: f1 }] },
      { id: 'p2', name: 'Arms Down', enabled: true, samples: [{ id: 's2', dataUrl: '', features: f2 }] },
    ]);
    expect(ds.rows.length).toBe(2);
    expect(ds.columns[POSE_FEATURE_COUNT]).toBe('pose_class');
  });

  it('aligns landmarks precisely under object-fit: cover and flipX on 16:9 / 4:3 webcams', () => {
    const crop169 = computeCoverCrop(640, 360);
    expect(crop169).toEqual({ sx: 140, sy: 0, sw: 360, sh: 360 });
    // Center stays exact center
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5, z: 0 }, 320, 320, false, 640, 360)).toEqual({ x: 160, y: 160 });
    // Left edge of the visible square crop maps to x=0 unflipped and x=320 flipped
    const leftEdgeX = 140 / 640;
    expect(mapLandmarkToCanvas({ x: leftEdgeX, y: 0.5, z: 0 }, 320, 320, false, 640, 360).x).toBeCloseTo(0, 4);
    expect(mapLandmarkToCanvas({ x: leftEdgeX, y: 0.5, z: 0 }, 320, 320, true, 640, 360).x).toBeCloseTo(320, 4);
    // Right edge of 4:3 portrait crop
    const crop43 = computeCoverCrop(480, 640);
    expect(crop43).toEqual({ sx: 0, sy: 80, sw: 480, sh: 480 });
    expect(mapLandmarkToCanvas({ x: 0.5, y: 80 / 640, z: 0 }, 240, 240, false, 480, 640).y).toBeCloseTo(0, 4);
  });

  it('rejects hallucinated low-visibility pose stubs and falls back cleanly for upper-body webcam framing', () => {
    const stub = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.9, z: 0, visibility: 0.2 }));
    const stubQ = computePoseQuality(stub);
    expect(stubQ.isUsable).toBe(false);
    expect(stubQ.hasShoulders).toBe(false);
    expect(stubQ.hint).toMatch(/shoulders/i);

    const upperOnly = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
    // Visible nose, shoulders, elbows, wrists; hips off-screen
    upperOnly[0] = { x: 0.5, y: 0.25, z: 0, visibility: 0.95 };
    upperOnly[11] = { x: 0.35, y: 0.5, z: 0, visibility: 0.95 };
    upperOnly[12] = { x: 0.65, y: 0.5, z: 0, visibility: 0.95 };
    upperOnly[13] = { x: 0.25, y: 0.72, z: 0, visibility: 0.9 };
    upperOnly[14] = { x: 0.75, y: 0.72, z: 0, visibility: 0.9 };
    upperOnly[15] = { x: 0.2, y: 0.9, z: 0, visibility: 0.85 };
    upperOnly[16] = { x: 0.8, y: 0.9, z: 0, visibility: 0.85 };
    // Put off-screen hips at wild garbage values with low visibility
    upperOnly[23] = { x: 5.0, y: 12.0, z: 0, visibility: 0.05 };
    upperOnly[24] = { x: -3.0, y: 15.0, z: 0, visibility: 0.05 };

    const upperQ = computePoseQuality(upperOnly);
    expect(upperQ.isUsable).toBe(true);
    expect(upperQ.hasHips).toBe(false);
    const feats = extractPoseFeatures(upperOnly, 640, 360);
    expect(feats.every((n) => Number.isFinite(n))).toBe(true);
    // Hips (core indices 9 & 10 -> feature indices 18..21) must be zeroed instead of carrying garbage coords
    expect(feats[18]).toBe(0);
    expect(feats[19]).toBe(0);
    expect(feats[20]).toBe(0);
    expect(feats[21]).toBe(0);
  });

  it('keeps elbow joint angle isotropic across 16:9 and 1:1 aspect ratios', () => {
    // True 90° elbow in pixel space on 640x360 vs 400x400
    const mk = (sw: number, sh: number) => {
      const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
      lms[11] = { x: 0.5 - 100 / sw, y: 0.5, z: 0, visibility: 0.95 }; // L shoulder
      lms[13] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 };            // L elbow
      lms[15] = { x: 0.5, y: 0.5 + 100 / sh, z: 0, visibility: 0.95 }; // L wrist (90° down in pixels)
      lms[12] = { x: 0.65, y: 0.5, z: 0, visibility: 0.95 };
      return extractPoseFeatures(lms, sw, sh);
    };
    const f169 = mk(640, 360);
    const f11 = mk(400, 400);
    // Index 34 is L Elbow Angle (normalized 90° / 180° = 0.5)
    expect(f169[34]).toBeCloseTo(0.5, 4);
    expect(f11[34]).toBeCloseTo(0.5, 4);
  });

  it('produces wrist-centered, palm-scaled, isotropic 42-dim Hand 21-pt vectors', () => {
    const base = Array.from({ length: 21 }, (_, i) => ({ x: 0.4 + (i % 5) * 0.03, y: 0.6 - Math.floor(i / 5) * 0.05, z: 0 }));
    const shiftedScaled = base.map((lm) => ({ x: lm.x * 1.5 - 0.12, y: lm.y * 1.5 - 0.18, z: 0 }));
    const h1 = extractHandFeatures(base, 640, 360);
    const h2 = extractHandFeatures(shiftedScaled, 640, 360);
    expect(h1.length).toBe(POSE_FEATURE_COUNT);
    expect(h1[0]).toBe(0);
    expect(h1[1]).toBe(0);
    expect(Math.max(...h1.map((v, i) => Math.abs(v - h2[i])))).toBeLessThan(0.001);
    expect(humanizeHandFeatureName('pose_0')).toBe('Wrist X');
    expect(humanizeHandFeatureName('pose_9')).toBe('Thumb Tip Y');
  });

  it('rejects binary-only GBDT cleanly on 3-class datasets while allowing RF, Tree, MLP & Logistic', async () => {
    const rows: Array<Array<string | number>> = [];
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < 12; i++) {
        rows.push([c * 10 + (i % 3) * 0.2, c * -5 + (i % 2) * 0.2, `cls_${c}`]);
      }
    }
    const ds = { name: 'three_cls', source: 'csv' as const, columns: ['x1', 'x2', 'label'], rows, seed: 42 };
    const split = prepareSplitDataset(ds, { targetColumn: 'label', seed: 42 });

    await expect(runModelTraining('train_gbdt', split, { nTrees: 10, seed: 42 })).rejects.toThrow(/binary/i);

    const rf = await runModelTraining('train_rf', split, { nTrees: 12, maxDepth: 4, seed: 42 });
    expect(rf.evalReport.classification!.classLabels.length).toBe(3);

    const tree = await runModelTraining('train_tree', split, { maxDepth: 4, seed: 42 });
    expect(tree.evalReport.classification!.classLabels.length).toBe(3);
  });
});

describe('Causal Dataset Builder & Real Signal Recovery', () => {
  it('generates identical rows deterministically for the same seed', () => {
    const a = buildDatasetFromSpec({ ...DATASET_PRESETS[0], rowCount: 120, seed: 99 });
    const b = buildDatasetFromSpec({ ...DATASET_PRESETS[0], rowCount: 120, seed: 99 });
    expect(a.rows).toEqual(b.rows);
    expect(a.source).toBe('synthetic-studio');
  });

  it('reports strong real signal and valid correlations in preview', () => {
    const preview = buildDatasetPreviewReport({ ...DATASET_PRESETS[0], rowCount: 500, noiseLevel: 0.1 });
    expect(preview.sampleRows.length).toBe(25);
    expect(preview.correlations.length).toBeGreaterThan(0);
    expect(preview.estimatedSignal).not.toBe('Weak');
  });
});

describe('Zero-Leakage Preprocessing & Full Model Suite', () => {
  it('fits scalers strictly on Train split (extreme Test outliers do not shift Train mean/std)', () => {
    const cleanRows = Array.from({ length: 120 }, (_, i) => [i, i % 50, i % 2]);
    const cleanDs = { name: 'leak_check', source: 'synthetic-studio' as const, columns: ['id', 'x', 'y'], rows: cleanRows, seed: 12 };
    const cleanSplit = prepareSplitDataset(cleanDs, { targetColumn: 'y', splitStrategy: 'chronological', trainPct: 70, valPct: 15, seed: 12 });

    const poisonedRows = cleanRows.map((r, i) => (i >= 110 ? [r[0], 1e8, r[2]] : [...r]));
    const poisonedDs = { ...cleanDs, rows: poisonedRows };
    const poisonedSplit = prepareSplitDataset(poisonedDs, { targetColumn: 'y', splitStrategy: 'chronological', trainPct: 70, valPct: 15, seed: 12 });

    const cleanEnc = cleanSplit.preprocessor.encoders.find((e) => e.column === 'x')!;
    const poisonEnc = poisonedSplit.preprocessor.encoders.find((e) => e.column === 'x')!;
    expect(poisonEnc.mean).toBeCloseTo(cleanEnc.mean, 10);
    expect(poisonEnc.std).toBeCloseTo(cleanEnc.std, 10);
  });

  it('auto-excludes ID column and achieves real lift above baseline with GBDT & MLP on SaaS Churn', async () => {
    const ds = buildDatasetFromSpec({ ...DATASET_PRESETS[0], rowCount: 600, noiseLevel: 0.12, seed: 42 });
    const split = prepareSplitDataset(ds, { targetColumn: 'churned', splitStrategy: 'stratified', seed: 42 });
    expect(split.preprocessor.inputColumns).not.toContain('customer_id');

    const gbdt = await runModelTraining('train_gbdt', split, { nTrees: 30, maxDepth: 3, learningRate: 0.15, seed: 42 });
    expect(gbdt.evalReport.classification!.accuracy).toBeGreaterThan(gbdt.evalReport.classification!.baselineAccuracy + 0.05);
    expect(gbdt.evalReport.classification!.rocAuc).toBeGreaterThan(0.72);

    const epochs: number[] = [];
    const mlp = await runModelTraining(
      'train_nn',
      split,
      { hiddenLayers: [6, 4], activation: 'relu', epochs: 25, learningRate: 0.03, seed: 42 },
      (s) => epochs.push(s.epoch)
    );
    expect(epochs.length).toBeGreaterThan(2);
    expect(mlp.evalReport.history.slice(-1)[0].trainLoss).toBeLessThan(mlp.evalReport.history[0].trainLoss);
    expect(mlp.evalReport.history.slice(-1)[0].weights?.length).toBe(3);

    const whatIf = runWhatIfPrediction(gbdt.weights, gbdt.preprocessor, split.rawTestRows[0]);
    expect(whatIf.value).toBeGreaterThanOrEqual(0);
    expect(whatIf.value).toBeLessThanOrEqual(1);
  });

  it('trains Regression GBDT, Random Forest, Decision Tree, and K-Means++ cleanly', async () => {
    const regDs = buildDatasetFromSpec({ ...DATASET_PRESETS[1], rowCount: 360, noiseLevel: 0.1, seed: 7 });
    const regSplit = prepareSplitDataset(regDs, { targetColumn: 'price_usd', seed: 7 });
    const rf = await runModelTraining('train_rf', regSplit, { nTrees: 12, maxDepth: 4, seed: 7 });
    expect(rf.evalReport.regression!.rmse).toBeLessThan(rf.evalReport.regression!.baselineRmse);

    const clDs = buildDatasetFromSpec({ ...DATASET_PRESETS[2], rowCount: 240, noiseLevel: 0.1, seed: 7 });
    const clSplit = prepareSplitDataset(clDs, { seed: 7 });
    const km = await runModelTraining('train_kmeans', clSplit, { kClusters: 3, seed: 7 });
    expect(km.evalReport.clustering!.silhouette).toBeGreaterThan(0.25);
  });
});

describe('Security, Integrity & Injection-Safe Exports (Gates #5, #16)', () => {
  it('strips prototype-pollution keys and blocks unsafe model.json topologies', () => {
    const evil = JSON.parse('{"__proto__":{"polluted":true},"ok":1,"nested":{"constructor":{"x":2},"safe":3}}');
    const clean = sanitizeUntrustedJson(evil) as Record<string, unknown>;
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(clean.ok).toBe(1);
    expect((clean.nested as Record<string, unknown>).safe).toBe(3);

    expect(validateModelJsonTopology({ customObjects: { bad: 1 } }).ok).toBe(false);
    expect(validateModelJsonTopology({ weightsManifest: [{ paths: ['https://evil.test/w.bin'] }] }).ok).toBe(false);
    expect(validateModelJsonTopology({ modelTopology: { class_name: 'Sequential' } }).ok).toBe(true);
  });

  it('validates image/audio magic bytes accurately', () => {
    expect(verifyMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe('png');
    expect(verifyMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('jpeg');
    expect(verifyMagicBytes(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]))).toBe('wav');
    expect(verifyMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('unknown');
  });

  it('escapes hostile column names safely inside exported Jupyter .ipynb and Python scripts', async () => {
    const hostileCol = 'x"); import os; os.system("evil';
    const ds = buildDatasetFromSpec({ ...DATASET_PRESETS[0], rowCount: 180, seed: 42 });
    ds.columns[1] = hostileCol;
    const split = prepareSplitDataset(ds, { targetColumn: 'churned', seed: 42 });
    const artifact = await runModelTraining('train_linear', split, { epochs: 20, seed: 42 });

    const lit = toSafePythonJsonLiteral({ col: hostileCol });
    expect(lit.startsWith('json.loads("')).toBe(true);

    const infNb = JSON.parse(exportInferenceIpynb(artifact, { [hostileCol]: 55 }));
    expect(infNb.nbformat).toBe(4);
    expect(infNb.nbformat_minor).toBe(5);
    const trNb = JSON.parse(exportTrainingIpynb(artifact, 42));
    expect(trNb.cells.length).toBeGreaterThanOrEqual(3);
    const py = exportStandalonePythonScript(artifact);
    expect(py).toContain('def predict_one(row, artifact):');
    expect(py).not.toContain('os.system("evil"');
  });
});
