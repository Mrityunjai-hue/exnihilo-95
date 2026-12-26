import { describe, expect, it } from 'vitest';
import {
  applyEdgeOperator,
  calibrateDefectDetector,
  computeIoU,
  computeMapAt50,
  computePairwiseIoUMatrix,
  computePatchDiffHeatmap,
  extractDominantPaletteKMeans,
  generateHardNegativeBoxes,
  runNmsWithTrace,
  scoreDefectItem,
  type BBoxItem,
} from '../../engine/ml/cv/cvLabEngine';

function makeRgba(w: number, h: number, fn: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * w + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

describe('Phase 2 CV Lab — Defect & Anomaly Inspection', () => {
  it('calibrates k-NN leave-one-out threshold, passes normal items, and flags outlier defect', () => {
    const good = [
      [0.92, 0.12, 0.08, 0.50],
      [0.90, 0.14, 0.10, 0.52],
      [0.93, 0.11, 0.09, 0.49],
      [0.89, 0.15, 0.07, 0.51],
      [0.91, 0.13, 0.11, 0.48],
    ];
    const mdl = calibrateDefectDetector(good, 'knn', 2.0);
    expect(mdl.looScores.length).toBe(good.length);
    expect(mdl.falseAlarmRate).toBeLessThanOrEqual(0.2);

    const normalTest = scoreDefectItem(mdl, [0.91, 0.13, 0.09, 0.50]);
    expect(normalTest.status).toBe('PASS');

    const defectTest = scoreDefectItem(mdl, [-0.85, 0.90, 0.72, -0.45]);
    expect(defectTest.status).toBe('DEFECT');
    expect(defectTest.similarity).toBeLessThan(mdl.cutoff);
  });

  it('locates exact altered patch via computePatchDiffHeatmap', () => {
    const ref = makeRgba(64, 64, () => [100, 100, 100]);
    const test = makeRgba(64, 64, (x, y) => (x >= 48 && y >= 48 ? [255, 20, 20] : [100, 100, 100]));
    const hm = computePatchDiffHeatmap(ref, test, 64, 64, 4);
    expect(hm.topCell.row).toBe(3);
    expect(hm.topCell.col).toBe(3);
    expect(hm.maxDiff).toBeGreaterThan(0.3);
  });
});

describe('Phase 2 CV Lab — BBox, Hard/Soft-NMS, mAP@0.5 & Hard Negatives', () => {
  const sampleBoxes: BBoxItem[] = [
    { id: 'b1', label: 'mug', x: 0.10, y: 0.10, w: 0.30, h: 0.30, score: 0.95 },
    { id: 'b2', label: 'mug', x: 0.12, y: 0.12, w: 0.30, h: 0.30, score: 0.70 },
    { id: 'b3', label: 'bottle', x: 0.60, y: 0.20, w: 0.25, h: 0.50, score: 0.88 },
  ];

  it('computes exact IoU and pairwise IoU matrix', () => {
    expect(computeIoU(sampleBoxes[0], sampleBoxes[0])).toBeCloseTo(1, 6);
    expect(computeIoU(sampleBoxes[0], sampleBoxes[2])).toBeCloseTo(0, 6);
    const mat = computePairwiseIoUMatrix(sampleBoxes);
    expect(mat.length).toBe(3);
    expect(mat[0][1]).toBeGreaterThan(0.6);
    expect(mat[0][2]).toBe(0);
  });

  it('Hard NMS suppresses duplicate while Soft-NMS decays score smoothly', () => {
    const hard = runNmsWithTrace(sampleBoxes, 'hard', 0.45, 0.25, 0.5);
    expect(hard.kept.map((b) => b.id)).toEqual(['b1', 'b3']);
    expect(hard.suppressed.map((b) => b.id)).toEqual(['b2']);
    expect(hard.steps.some((s) => !s.kept && s.candidateId === 'b2' && s.reason.includes('Suppressed'))).toBe(true);

    const soft = runNmsWithTrace(sampleBoxes, 'soft', 0.45, 0.25, 0.5);
    expect(soft.finalScores.b2).toBeGreaterThan(0);
    expect(soft.finalScores.b2).toBeLessThan(0.70);
  });

  it('computes real mAP@0.5 only when ground truth exists and returns null otherwise', () => {
    expect(computeMapAt50(sampleBoxes, [])).toBeNull();
    const gt: BBoxItem[] = [
      { id: 'g1', label: 'mug', x: 0.10, y: 0.10, w: 0.30, h: 0.30, score: 1, isGroundTruth: true },
      { id: 'g2', label: 'bottle', x: 0.60, y: 0.20, w: 0.25, h: 0.50, score: 1, isGroundTruth: true },
    ];
    const kept = runNmsWithTrace(sampleBoxes, 'hard', 0.45, 0.25).kept;
    const res = computeMapAt50(kept, gt);
    expect(res).not.toBeNull();
    expect(res!.map50).toBeCloseTo(1.0, 2);
  });

  it('samples hard-negative background boxes with zero positive overlap (IoU < 0.05)', () => {
    const negs = generateHardNegativeBoxes(sampleBoxes, 5, 42);
    expect(negs.length).toBeGreaterThan(0);
    for (const neg of negs) {
      for (const pos of sampleBoxes) {
        expect(computeIoU(neg, pos)).toBeLessThan(0.05);
      }
    }
  });
});

describe('Phase 2 CV Lab — Edge Operators & K-Means++ Palette', () => {
  it('returns 0 edge density on flat image and detects sharp vertical edge on Scharr/Sobel/Roberts', () => {
    const flat = makeRgba(64, 64, () => [120, 120, 120]);
    const split = makeRgba(64, 64, (x) => (x < 32 ? [10, 10, 10] : [245, 245, 245]));
    for (const op of ['scharr', 'sobel', 'roberts'] as const) {
      expect(applyEdgeOperator(flat, 64, 64, op, 0.15).edgeDensity).toBe(0);
      expect(applyEdgeOperator(split, 64, 64, op, 0.15).edgeDensity).toBeGreaterThan(0.01);
    }
  });

  it('extracts accurate two-tone dominant palette via K-Means++ (~50% / ~50%)', () => {
    const twoTone = makeRgba(64, 64, (x) => (x < 32 ? [230, 30, 30] : [30, 90, 230]));
    const pal = extractDominantPaletteKMeans(twoTone, 2, 42);
    expect(pal.length).toBe(2);
    expect(pal[0].pct).toBeGreaterThan(45);
    expect(pal[1].pct).toBeGreaterThan(45);
  });
});
