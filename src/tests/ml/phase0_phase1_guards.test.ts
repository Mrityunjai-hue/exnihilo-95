import { describe, expect, it } from 'vitest';
import { fitPca2D, projectToPca2D } from '../../engine/ml/core/pca';
import {
  applyTemperature,
  checkOodAndAbstain,
  computeDHash64,
  computeLaplacianSharpness,
  fitTemperatureScaling,
  groupImageBurstDuplicates,
  hammingDistanceHex64,
  stratifiedGroupSplit,
} from '../../engine/ml/core/splitGuard';
import {
  computeImageOcclusionSaliency,
  extractFeaturesFromImageData,
  type ImageClassBucket,
} from '../../engine/ml/image/imageFeatures';
import {
  detectDualObjectsFromProbs,
  predictImageWithGuards,
  trainImageWithSplitGuard,
} from '../../engine/ml/image/imageTrainer';

function makeRgba(width: number, height: number, fill: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = fill(x, y);
      const i = (y * width + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

describe('Phase 0 — PCA fit/transform parity', () => {
  it('fitPca2D().transform(x) matches projectToPca2D within 1e-9 and projects unseen vectors deterministically', () => {
    const X = [
      Float64Array.from([1, 2, 0.5, 4]),
      Float64Array.from([2, 1.5, 1, 3.2]),
      Float64Array.from([5, 6, 4.5, 0.5]),
      Float64Array.from([6, 5.2, 5.1, 0.2]),
      Float64Array.from([3, 3.1, 2.2, 2.1]),
    ];
    const fitted = fitPca2D(X);
    const wrapped = projectToPca2D(X);
    expect(fitted.points.length).toBe(X.length);
    for (let i = 0; i < X.length; i++) {
      expect(Math.abs(fitted.points[i].x - wrapped[i].x)).toBeLessThan(1e-9);
      expect(Math.abs(fitted.points[i].y - wrapped[i].y)).toBeLessThan(1e-9);
      const re = fitted.transform(X[i]);
      expect(Math.abs(re.x - fitted.points[i].x)).toBeLessThan(1e-9);
      expect(Math.abs(re.y - fitted.points[i].y)).toBeLessThan(1e-9);
    }
    const unseen = fitted.transform([4, 4, 3, 1.5]);
    const unseenAgain = fitted.transform([4, 4, 3, 1.5]);
    expect(Number.isFinite(unseen.x)).toBe(true);
    expect(Number.isFinite(unseen.y)).toBe(true);
    expect(unseen.x).toBeCloseTo(unseenAgain.x, 12);
    expect(unseen.y).toBeCloseTo(unseenAgain.y, 12);
  });
});

describe('Phase 0 — dHash64, burst detection, blur scoring & group split', () => {
  it('collapses 40 identical frames to 1 unique group with Hamming distance 0', () => {
    const img = makeRgba(64, 64, (x, y) => [Math.min(255, x * 4), Math.min(255, y * 4), 120]);
    const hash = computeDHash64(img, 64, 64);
    expect(hash.length).toBe(16);
    expect(hammingDistanceHex64(hash, hash)).toBe(0);
    const summary = groupImageBurstDuplicates(Array.from({ length: 40 }, () => hash), 6);
    expect(summary.uniqueCount).toBe(1);
    expect(summary.duplicateCount).toBe(39);
    expect(summary.duplicateRatio).toBeCloseTo(39 / 40, 6);
  });

  it('scores flat blurry image significantly lower than sharp checkerboard', () => {
    const flat = makeRgba(64, 64, () => [128, 128, 128]);
    const sharp = makeRgba(64, 64, (x, y) => ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0 ? [250, 250, 250] : [10, 10, 10]));
    const flatRes = computeLaplacianSharpness(flat, 64, 64);
    const sharpRes = computeLaplacianSharpness(sharp, 64, 64);
    expect(flatRes.sharpness).toBeLessThan(sharpRes.sharpness);
    expect(flatRes.blurLabel).toBe('blurry');
    expect(sharpRes.blurLabel).toBe('sharp');
  });

  it('stratifiedGroupSplit keeps zero group overlap across train/val/test and flags small group counts', () => {
    const labels: number[] = [];
    const groups: number[] = [];
    for (let g = 0; g < 16; g++) {
      const cls = g < 8 ? 0 : 1;
      for (let k = 0; k < 3; k++) {
        labels.push(cls);
        groups.push(g);
      }
    }
    const res = stratifiedGroupSplit(labels, groups, 0.7, 0.15, 42);
    expect(res.insufficientTestData).toBe(false);
    const trainG = new Set(res.trainIdx.map((i) => groups[i]));
    const valG = new Set(res.valIdx.map((i) => groups[i]));
    const testG = new Set(res.testIdx.map((i) => groups[i]));
    for (const g of trainG) {
      expect(valG.has(g)).toBe(false);
      expect(testG.has(g)).toBe(false);
    }
    for (const g of valG) {
      expect(testG.has(g)).toBe(false);
    }

    const tiny = stratifiedGroupSplit([0, 0, 0, 1, 1, 1], [0, 0, 0, 1, 1, 1], 0.7, 0.15, 42);
    expect(tiny.insufficientTestData).toBe(true);
  });

  it('calibrates temperature scaling and flags uncertain + OOD predictions honestly', () => {
    const valLogits = [
      [5, -5],
      [6, -4],
      [-5, 5],
      [-4, 6],
      [4, -3],
      [-3, 4],
      [4, -2],
      [-2, 5],
    ];
    const valLabels = [0, 0, 1, 1, 0, 1, 1, 0]; // intentionally overconfident errors
    const T = fitTemperatureScaling(valLogits, valLabels);
    expect(T).toBeGreaterThan(1.0);
    const raw = applyTemperature([5, -5], 1.0);
    const cal = applyTemperature([5, -5], T);
    expect(cal[0]).toBeLessThan(raw[0]);

    const unc = checkOodAndAbstain([0.54, 0.46], 0.2, 0.25, 0.1, 0.6);
    expect(unc.isUncertain).toBe(true);
    expect(unc.isOod).toBe(false);

    const ood = checkOodAndAbstain([0.92, 0.08], 2.5, 0.3, 0.15, 0.6);
    expect(ood.isUncertain).toBe(false);
    expect(ood.isOod).toBe(true);
  });
});

describe('Phase 1 — Red-Team: 40 identical human vs 41 identical phone regression', () => {
  it('refuses fake 100% test % and surfaces DUPLICATE_BURST + BACKGROUND_BIASED_FEATURES warnings', async () => {
    const humanImg = makeRgba(64, 64, (x, y) => [210, 165, 130 + ((x + y) % 4)]);
    const phoneImg = makeRgba(64, 64, (x, y) => [30, 34 + (y % 4), 48 + (x % 4)]);
    const hFeat = extractFeaturesFromImageData(humanImg, 64);
    const pFeat = extractFeaturesFromImageData(phoneImg, 64);
    const hHash = computeDHash64(humanImg, 64, 64);
    const pHash = computeDHash64(phoneImg, 64, 64);

    const classes: ImageClassBucket[] = [
      {
        id: 'human',
        name: 'Human',
        enabled: true,
        samples: Array.from({ length: 40 }, (_, i) => ({
          id: `h${i}`,
          dataUrl: '',
          features: hFeat,
          dhash: hHash,
          sharpness: 60,
          blurLabel: 'soft',
        })),
      },
      {
        id: 'phone',
        name: 'Phone',
        enabled: true,
        samples: Array.from({ length: 41 }, (_, i) => ({
          id: `p${i}`,
          dataUrl: '',
          features: pFeat,
          dhash: pHash,
          sharpness: 60,
          blurLabel: 'soft',
        })),
      },
    ];

    const bundle = await trainImageWithSplitGuard(classes, 'auto', { paceMs: 0 });
    expect(bundle.insufficientTestData).toBe(true);
    const codes = new Set(bundle.warnings.map((w) => w.code));
    expect(codes.has('DUPLICATE_BURST')).toBe(true);
    expect(codes.has('BACKGROUND_BIASED_FEATURES')).toBe(true);
    expect(codes.has('SMALL_TEST_SET')).toBe(true);
    expect(bundle.classStats[0].unique).toBe(1);
    expect(bundle.classStats[1].unique).toBe(1);
    expect(bundle.algo).toBe('prototype');
  });

  it('trains cleanly on genuinely varied multi-angle classes with honest held-out split and race', async () => {
    const mkVaried = (prefix: string, seed: number, base: [number, number, number]) =>
      Array.from({ length: 14 }, (_, i) => {
        const stripe = (i % 5) + 2;
        const img = makeRgba(64, 64, (x, y) => {
          const checker = (Math.floor((x + i * 3) / stripe) + Math.floor((y + seed * 2) / stripe)) % 2 === 0;
          const v = checker ? 22 : -22;
          return [
            Math.max(0, Math.min(255, base[0] + v + (x % 7))),
            Math.max(0, Math.min(255, base[1] + v + (y % 5))),
            Math.max(0, Math.min(255, base[2] + v + ((i * 9) % 35))),
          ];
        });
        return {
          id: `${prefix}_${i}`,
          dataUrl: '',
          features: extractFeaturesFromImageData(img, 64),
          dhash: computeDHash64(img, 64, 64),
          sharpness: 180,
          blurLabel: 'sharp' as const,
        };
      });

    const classes: ImageClassBucket[] = [
      { id: 'c0', name: 'Warm', enabled: true, samples: mkVaried('w', 1, [225, 70, 55]) },
      { id: 'c1', name: 'Cool', enabled: true, samples: mkVaried('c', 2, [50, 90, 225]) },
    ];

    const bundle = await trainImageWithSplitGuard(classes, 'logistic', { paceMs: 0 });
    expect(bundle.uniqueTrainGroups + bundle.uniqueValGroups + bundle.uniqueTestGroups).toBeGreaterThanOrEqual(4);
    expect(bundle.race.length).toBe(4);
    expect(bundle.testProbs.length).toBe(bundle.testActual.length);
    const pred = predictImageWithGuards(bundle, classes[0].samples[0].features, 0.6);
    expect(pred.label).toBe('Warm');
    expect(pred.topProb).toBeGreaterThan(0.5);
  });
});

describe('Phase 1 — Exact Perturbation Occlusion Saliency', () => {
  it('locates the exact discriminative patch with highest raw probability drop', () => {
    // 60x60 image divided into 6x6 grid (10x10 px per cell); patch (row=2, col=4) is bright red beacon
    const targetRow = 2;
    const targetCol = 4;
    const targetIdx = targetRow * 6 + targetCol;
    const img = makeRgba(60, 60, (x, y) => {
      const r = Math.floor(y / 10);
      const c = Math.floor(x / 10);
      if (r === targetRow && c === targetCol) return [255, 20, 20];
      return [20, 20, 20];
    });

    const res = computeImageOcclusionSaliency(
      img,
      60,
      60,
      (masked) => {
        let redSum = 0;
        for (let i = 0; i < masked.length; i += 4) redSum += masked[i] / 255;
        return redSum / 3600;
      },
      6
    );
    expect(res.topCell.index).toBe(targetIdx);
    expect(res.topCell.row).toBe(targetRow);
    expect(res.topCell.col).toBe(targetCol);
    expect(res.maxDrop).toBeGreaterThan(0);
    expect(res.drops[targetIdx]).toBeCloseTo(1, 6);
  });
});

describe('Phase 1.5 — Multi-label (Both Objects) & Semantic 1024-dim Support', () => {
  it('flags BOTH objects independently (> 0.55) on blended 1024-dim embeddings in multi-label mode', async () => {
    const dim = 1024;
    const mkEmb = (seed: number, activeStart: number, activeEnd: number) => {
      const v = new Array<number>(dim).fill(0);
      let norm = 0;
      for (let i = 0; i < dim; i++) {
        const base = i >= activeStart && i < activeEnd ? 1.0 : 0.02;
        const jitter = ((Math.sin(i * 0.7 + seed * 1.9) + 1) * 0.08);
        v[i] = base + jitter;
        norm += v[i] * v[i];
      }
      norm = Math.sqrt(norm) || 1;
      return v.map((x) => x / norm);
    };

    const classes: ImageClassBucket[] = [
      {
        id: 'face',
        name: 'Face',
        enabled: true,
        samples: Array.from({ length: 12 }, (_, i) => ({
          id: `f_${i}`,
          dataUrl: '',
          features: new Array(72).fill(0.1),
          embedding: mkEmb(i + 1, 0, 120),
          dhash: i.toString(16).padStart(16, 'a'),
          sharpness: 180,
          blurLabel: 'sharp' as const,
        })),
      },
      {
        id: 'bottle',
        name: 'Bottle',
        enabled: true,
        samples: Array.from({ length: 12 }, (_, i) => ({
          id: `b_${i}`,
          dataUrl: '',
          features: new Array(72).fill(0.8),
          embedding: mkEmb(i + 50, 200, 320),
          dhash: (i + 100).toString(16).padStart(16, 'b'),
          sharpness: 180,
          blurLabel: 'sharp' as const,
        })),
      },
    ];

    const bundle = await trainImageWithSplitGuard(classes, 'auto', {
      featureSource: 'mobilenetv3',
      predictionMode: 'multi',
      paceMs: 0,
    });
    expect(bundle.featureSource).toBe('mobilenetv3');
    expect(bundle.featureDim).toBe(1024);
    expect(bundle.predictionMode).toBe('multi');
    // MobileNetV3 must NOT trigger raw-pixel background warning
    expect(bundle.warnings.some((w) => w.code === 'BACKGROUND_BIASED_FEATURES')).toBe(false);
    // Tiny test split (< 8 unique test groups) must be flagged honestly
    expect(bundle.lowConfidenceTest).toBe(true);
    // Real per-epoch OvR BCE loss curve must be populated and trend downward
    expect(bundle.history.length).toBeGreaterThanOrEqual(10);
    expect(bundle.history[bundle.history.length - 1].trainLoss).toBeLessThan(bundle.history[0].trainLoss);

    // Dual-object frame containing BOTH Face + Bottle semantic signals via left/right crops
    const leftFace = mkEmb(999, 0, 120);
    const rightBottle = mkEmb(888, 200, 320);
    const blended = leftFace.map((v, i) => (v + rightBottle[i]) / Math.SQRT2);
    const pred = predictImageWithGuards(bundle, blended, 0.6, { left: leftFace, right: rightBottle });
    expect(pred.probs[0]).toBeGreaterThan(0.55);
    expect(pred.probs[1]).toBeGreaterThan(0.55);
    expect(pred.detectedLabels).toEqual(['Face', 'Bottle']);
    expect(pred.isUncertain).toBe(false);
  });

  it('detectDualObjectsFromProbs detects two distinct side-by-side objects cleanly', () => {
    const dual = detectDualObjectsFromProbs(['Face', 'Bottle'], [0.88, 0.12], [0.15, 0.85], 0.55);
    expect(dual.bothDetected).toBe(true);
    expect(dual.detectedLabels).toEqual(['Face', 'Bottle']);

    const same = detectDualObjectsFromProbs(['Face', 'Bottle'], [0.91, 0.09], [0.82, 0.18], 0.55);
    expect(same.bothDetected).toBe(false);
    expect(same.detectedLabels).toEqual([]);
  });
});
