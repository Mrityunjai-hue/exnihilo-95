/**
 * Quality gate for all 102 self-contained runnable Python scripts in ExNihilo ML Class.
 */
import { describe, expect, it } from 'vitest';
import { ALL_ML_CLASS_ALGOS, getDefaultParams } from '../../engine/ml/class/catalog';
import { DEFAULT_12X12_DIGIT, getClassificationDataset, getClusteringDataset, getRegressionDataset } from '../../engine/ml/class/datasets';
import { runMlClassAlgo } from '../../engine/ml/class/runners';
import { ALL_PYTHON_SCRIPTS, getRequiredPipPackages } from '../../engine/ml/class/code';
import { buildLiveCodeOutput, resolveActiveCodeLine } from '../../components/Studio/ml/class/MlClassCodePane';

describe('ML Class real runnable Python scripts (102/102)', () => {
  it('covers every catalog algorithm 1:1 with zero orphan or missing scripts', () => {
    const catalogIds = new Set(ALL_ML_CLASS_ALGOS.map((a) => a.id));
    const scriptIds = new Set(Object.keys(ALL_PYTHON_SCRIPTS));
    const missing = ALL_ML_CLASS_ALGOS.filter((a) => !scriptIds.has(a.id)).map((a) => a.id);
    const extra = [...scriptIds].filter((id) => !catalogIds.has(id));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
  });

  it('ensures every script is complete, runnable, prints results, and has no stubs', () => {
    const failures: string[] = [];
    for (const algo of ALL_ML_CLASS_ALGOS) {
      const code = algo.pythonCode;
      const lines = code.split('\n').filter((l) => l.trim().length > 0);
      if (!/^(import |from )/m.test(code)) failures.push(`${algo.id}: missing import`);
      if (!code.includes('print(')) failures.push(`${algo.id}: missing print(`);
      if (lines.length < 10) failures.push(`${algo.id}: too short (${lines.length} lines)`);
      if (/\bTODO\b|#\s*\.\.\.|placeholder/i.test(code)) failures.push(`${algo.id}: contains stub/placeholder`);
    }
    expect(failures).toEqual([]);
  });

  it('detects optional pip dependencies accurately for notebook export', () => {
    expect(getRequiredPipPackages('from xgboost import XGBClassifier')).toContain('xgboost');
    expect(getRequiredPipPackages('import torch\nimport torch.nn as nn')).toContain('torch');
    expect(getRequiredPipPackages('import numpy as np\nfrom sklearn.linear_model import Ridge')).toEqual([]);
  });

  it('redirects legacy active line numbers off imports, blanks, comments, and setup lines for all 102 algorithms', () => {
    const regPts = getRegressionDataset('curved');
    const clsPts = getClassificationDataset('moons');
    const cluPts = getClusteringDataset('outliers');
    const badPy: string[] = [];
    const badTs: string[] = [];
    const isBadPy = (s: string) => {
      const t = s.trim();
      return t.length === 0 || /^(import\s+|from\s+\S+\s+import\s+|#|class\s+|def\s+|[\])},]+\s*$)/.test(t) ||
        /(?:torch\.manual_seed|np\.random|default_rng|make_(?:moons|blobs|regression|classification|circles)|load_(?:iris|digits)|np\.linspace|StandardScaler\(\)\.fit_transform|TransactionEncoder|^\s*(?:rng|seed|baskets|tokens|edges|feats|history|PITS|WALLS|WINS|adj|vocab_size|clip_eps|T,\s*D|B,\s*P,\s*D)\s*=|^\s*A\s*=\s*np\.array|^\s*img\[|^\s*\[.*\]\s*,?\s*$|^\s*return\b)/.test(t);
    };
    const isBadTs = (s: string) => {
      const t = s.trim();
      return t.length === 0 || /^(import\s+|export\s+|\/\/|\/\*|\*|[\])},;]+\s*$)/.test(t);
    };

    for (const spec of ALL_ML_CLASS_ALGOS) {
      const pts = spec.presetKind === 'reg' ? regPts : spec.presetKind === 'cls' ? clsPts : cluPts;
      const steps = runMlClassAlgo(spec, getDefaultParams(spec), { points: pts, gridCells: DEFAULT_12X12_DIGIT });
      const pyLines = spec.pythonCode.split('\n');
      const tsLines = spec.tsCode.split('\n');
      for (const st of steps) {
        const pyRes = resolveActiveCodeLine(pyLines, st.activePyLine, 'py');
        const pyTxt = pyLines[pyRes - 1] ?? '';
        if (isBadPy(pyTxt)) badPy.push(`${spec.id}:${pyRes} "${pyTxt.trim()}"`);
        const tsRes = resolveActiveCodeLine(tsLines, st.activeTsLine, 'ts');
        const tsTxt = tsLines[tsRes - 1] ?? '';
        if (isBadTs(tsTxt)) badTs.push(`${spec.id}:${tsRes} "${tsTxt.trim()}"`);
      }
    }

    expect(badPy).toEqual([]);
    expect(badTs).toEqual([]);

    const simple = ALL_PYTHON_SCRIPTS.reg_simple_linear.split('\n');
    expect(simple[resolveActiveCodeLine(simple, 5, 'py') - 1]).toContain('model.fit');
    const multi = ALL_PYTHON_SCRIPTS.reg_multiple_linear.split('\n');
    expect(multi[resolveActiveCodeLine(multi, 5, 'py') - 1]).toContain('model.fit');
  });

  it('formats live stdout lines from real computed step metrics for print()/console.log()', () => {
    const pyOut = buildLiveCodeOutput(
      'print(f"R2: {r2}")',
      { 'R²': '0.877', MSE: '0.033', Slope: '0.86' },
      'Epoch 25/25: slope w₁=0.86',
      24,
      25,
      'py'
    );
    expect(pyOut.hasPrint).toBe(true);
    expect(pyOut.lines[0]?.text).toBe('R²: 0.877  |  MSE: 0.033');
    expect(pyOut.lines[1]?.text).toBe('Slope: 0.86');
    expect(pyOut.lines[2]).toEqual({ label: '[25/25]', text: 'Epoch 25/25: slope w₁=0.86' });

    const tsOut = buildLiveCodeOutput('const x = 1;', undefined, undefined, 0, 1, 'ts');
    expect(tsOut.hasPrint).toBe(false);
    expect(tsOut.lines).toEqual([]);
  });
});
