/**
 * src/engine/ml/class/code/index.ts — Lookup for All 102 Real Self-Contained Runnable Python Scripts
 */

import { SUPERVISED_PYTHON_CODE } from './supervised';
import { UNSUPERVISED_PYTHON_CODE } from './unsupervised';
import { SEMI_SELF_PYTHON_CODE } from './semiSelf';
import { RL_PYTHON_CODE } from './rl';
import { DL_PYTHON_CODE } from './dl';

export const ALL_PYTHON_SCRIPTS: Record<string, string> = {
  ...SUPERVISED_PYTHON_CODE,
  ...UNSUPERVISED_PYTHON_CODE,
  ...SEMI_SELF_PYTHON_CODE,
  ...RL_PYTHON_CODE,
  ...DL_PYTHON_CODE,
};

export function getRealPythonCode(algoId: string, fallback: string): string {
  return ALL_PYTHON_SCRIPTS[algoId] ?? fallback;
}

/** Auto-detects extra pip packages needed for exported Jupyter (.ipynb) notebooks. */
export function getRequiredPipPackages(code: string): string[] {
  const pkgs: string[] = [];
  if (code.includes('from xgboost') || code.includes('import xgboost')) pkgs.push('xgboost');
  if (code.includes('from lightgbm') || code.includes('import lightgbm')) pkgs.push('lightgbm');
  if (code.includes('from catboost') || code.includes('import catboost')) pkgs.push('catboost');
  if (code.includes('import umap')) pkgs.push('umap-learn');
  if (code.includes('from mlxtend')) pkgs.push('mlxtend');
  if (code.includes('sklearn_extra')) pkgs.push('scikit-learn-extra');
  if (code.includes('import torch')) pkgs.push('torch');
  return pkgs;
}
