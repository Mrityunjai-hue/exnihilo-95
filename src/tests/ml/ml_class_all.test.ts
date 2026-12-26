import { describe, expect, it } from 'vitest';
import {
  ALL_ML_CLASS_ALGOS,
  ML_CLASS_TREE,
  getDefaultParams,
} from '../../engine/ml/class/catalog';
import {
  DEFAULT_12X12_DIGIT,
  getClassificationDataset,
  getClusteringDataset,
  getRegressionDataset,
} from '../../engine/ml/class/datasets';
import { runMlClassAlgo } from '../../engine/ml/class/runners';

describe('ExNihilo ML Class — Complete 6-Family Curriculum', () => {
  it('contains all 6 ML families with unique IDs covering every classic algorithm', () => {
    expect(ML_CLASS_TREE.map((f) => f.id)).toEqual([
      'supervised',
      'unsupervised',
      'semi_supervised',
      'self_supervised',
      'reinforcement',
      'deep_learning',
    ]);
    const ids = ALL_ML_CLASS_ALGOS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALL_ML_CLASS_ALGOS.length).toBeGreaterThanOrEqual(85);
  });

  it('every single algorithm executes real steps with finite metrics and valid code', () => {
    const regPts = getRegressionDataset('curved');
    const clsPts = getClassificationDataset('moons');
    const cluPts = getClusteringDataset('outliers');

    for (const spec of ALL_ML_CLASS_ALGOS) {
      expect(spec.pythonCode.trim().length, `${spec.id} missing pythonCode`).toBeGreaterThan(20);
      expect(spec.tsCode.trim().length, `${spec.id} missing tsCode`).toBeGreaterThan(15);
      expect(spec.whenToUse.length, `${spec.id} missing whenToUse`).toBeGreaterThan(0);
      expect(spec.realWorld?.length ?? 0, `${spec.id} missing realWorld`).toBeGreaterThan(0);

      const pts =
        spec.presetKind === 'reg'
          ? regPts
          : spec.presetKind === 'cls'
            ? clsPts
            : cluPts;

      const steps = runMlClassAlgo(spec, getDefaultParams(spec), {
        points: pts,
        gridCells: DEFAULT_12X12_DIGIT,
      });

      expect(steps.length, `${spec.id} returned 0 steps`).toBeGreaterThanOrEqual(1);
      for (const s of steps) {
        expect(s.note.length, `${spec.id} empty step note`).toBeGreaterThan(0);
        expect(s.activePyLine, `${spec.id} bad py line`).toBeGreaterThanOrEqual(1);
        expect(s.activeTsLine, `${spec.id} bad ts line`).toBeGreaterThanOrEqual(1);
        for (const [k, v] of Object.entries(s.metrics)) {
          if (typeof v === 'number') {
            expect(Number.isFinite(v), `${spec.id} metric ${k} is non-finite`).toBe(true);
          } else {
            expect(String(v).includes('NaN'), `${spec.id} metric ${k} has NaN`).toBe(false);
          }
        }
        if (s.lossPoint) {
          expect(Number.isFinite(s.lossPoint.a), `${spec.id} lossPoint.a non-finite`).toBe(true);
          if (s.lossPoint.b !== undefined) {
            expect(Number.isFinite(s.lossPoint.b), `${spec.id} lossPoint.b non-finite`).toBe(true);
          }
        }
      }
    }
  });
});
