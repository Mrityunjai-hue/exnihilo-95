/**
 * src/engine/ml/core/preprocessor.ts — Strictly Leak-Free Split & Featurization Pipeline
 *
 * ALWAYS splits raw rows into Train / Val / Test BEFORE fitting imputers,
 * one-hot category caps, or mean/std scalers (fitted EXCLUSIVELY on Train!).
 */

import type {
  ColumnHygiene,
  FittedFeatureEncoder,
  FittedPreprocessor,
  MLTaskKind,
  RawDataset,
  SplitDataset,
} from '../../../types/ml';
import { createSeededRng } from '../generator/distributions';

export interface PrepareOptions {
  targetColumn?: string;
  excludedColumns?: string[];
  trainPct?: number;
  valPct?: number;
  splitStrategy?: 'stratified' | 'random' | 'chronological';
  imputeStrategy?: 'median' | 'mode' | 'drop';
  seed?: number;
}

const MAX_OHE_CATEGORIES = 10;

function shuffleInPlace<T>(arr: T[], seed: number): T[] {
  const rng = createSeededRng(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function inferColumnType(values: Array<string | number | boolean | null>, name: string): ColumnHygiene['inferredType'] {
  const nonNull = values.filter((v) => v !== null && v !== undefined && v !== '');
  if (nonNull.length === 0) return 'category';
  const low = name.toLowerCase();
  if (/^(id|uuid|.*_id|.*_uuid|.*_code)$/.test(low) && new Set(nonNull.map(String)).size > nonNull.length * 0.85) {
    return 'id';
  }
  if (nonNull.every((v) => typeof v === 'boolean')) return 'boolean';
  if (nonNull.every((v) => typeof v === 'number' && Number.isFinite(v))) return 'numeric';
  const numericHits = nonNull.filter((v) => v !== '' && Number.isFinite(Number(v))).length;
  if (numericHits / nonNull.length > 0.92) return 'numeric';
  const dateHits = nonNull.filter((v) => /^\d{4}-\d{2}-\d{2}/.test(String(v))).length;
  if (dateHits / nonNull.length > 0.8) return 'date';
  return 'category';
}

export function inferTaskFromTarget(dataset: RawDataset, targetColumn?: string): MLTaskKind {
  if (!targetColumn) return 'clustering';
  const ti = dataset.columns.indexOf(targetColumn);
  if (ti < 0) return 'clustering';
  const vals = dataset.rows.map((r) => r[ti]).filter((v) => v !== null && v !== undefined && v !== '');
  const uniq = new Set(vals.map(String));
  if (uniq.size <= 10) return 'classification';
  const numericRatio = vals.filter((v) => Number.isFinite(Number(v))).length / Math.max(1, vals.length);
  return numericRatio > 0.92 ? 'regression' : 'classification';
}

function computeMedian(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function computeMode(vals: string[]): string {
  const counts = new Map<string, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = 'OTHER';
  let bestN = -1;
  for (const [k, c] of counts.entries()) {
    if (c > bestN) { bestN = c; best = k; }
  }
  return best;
}

export function transformSingleRow(
  row: Record<string, string | number | boolean | null>,
  prep: FittedPreprocessor
): Float64Array {
  const out = new Float64Array(prep.expandedNames.length);
  let offset = 0;

  for (const enc of prep.encoders) {
    const raw = row[enc.column];
    if (enc.kind === 'numeric') {
      const n = raw === null || raw === undefined || raw === '' ? Number(enc.imputeValue) : Number(raw);
      const val = Number.isFinite(n) ? n : Number(enc.imputeValue);
      out[offset++] = enc.std > 1e-8 ? (val - enc.mean) / enc.std : 0;
    } else if (enc.kind === 'boolean') {
      const isMissing = raw === null || raw === undefined || raw === '';
      const b = isMissing
        ? Number(enc.imputeValue)
        : raw === true || raw === 1 || String(raw).toLowerCase() === 'true' || String(raw) === '1'
          ? 1
          : 0;
      out[offset++] = enc.std > 1e-8 ? (b - enc.mean) / enc.std : b;
    } else {
      const cat = raw === null || raw === undefined || raw === '' ? String(enc.imputeValue) : String(raw);
      const cats = enc.categories ?? [];
      for (let i = 0; i < cats.length; i++) {
        out[offset++] = cat === cats[i] ? 1 : 0;
      }
    }
  }
  return out;
}

export function prepareSplitDataset(dataset: RawDataset, opts: PrepareOptions = {}): SplitDataset {
  const warnings: string[] = [];
  const targetCol = opts.targetColumn && dataset.columns.includes(opts.targetColumn)
    ? opts.targetColumn
    : undefined;
  const task = inferTaskFromTarget(dataset, targetCol);
  const tIdx = targetCol ? dataset.columns.indexOf(targetCol) : -1;
  const manualExcluded = new Set(opts.excludedColumns ?? []);

  // Build row objects, dropping only rows missing the target value (supervised tasks)
  let validRows: Array<Record<string, string | number | boolean | null>> = [];
  let droppedTargetNulls = 0;
  for (const r of dataset.rows) {
    if (tIdx >= 0 && (r[tIdx] === null || r[tIdx] === undefined || r[tIdx] === '')) {
      droppedTargetNulls++;
      continue;
    }
    const obj: Record<string, string | number | boolean | null> = {};
    dataset.columns.forEach((c, ci) => { obj[c] = r[ci] ?? null; });
    validRows.push(obj);
  }
  if (droppedTargetNulls > 0) {
    warnings.push(`Dropped ${droppedTargetNulls} rows with missing target value "${targetCol}".`);
  }

  // Hygiene audit + leakage detection
  const hygiene: ColumnHygiene[] = dataset.columns.map((col) => {
    const vals = validRows.map((r) => r[col]);
    const nullCount = vals.filter((v) => v === null || v === undefined || v === '').length;
    const uniq = new Set(vals.filter((v) => v !== null && v !== undefined && v !== '').map(String)).size;
    const inferredType = inferColumnType(vals, col);

    let autoExcludedReason: string | undefined;
    if (col === targetCol) autoExcludedReason = 'Target column';
    else if (inferredType === 'id') autoExcludedReason = 'ID column (leakage risk)';
    else if (uniq <= 1) autoExcludedReason = 'Constant column (zero variance)';
    else if (inferredType === 'date') autoExcludedReason = 'Date column (excluded from raw numeric)';

    const selected = col !== targetCol && !manualExcluded.has(col) && !autoExcludedReason;
    return {
      column: col,
      inferredType,
      nullCount,
      nullPct: validRows.length ? (nullCount / validRows.length) * 100 : 0,
      uniqueCount: uniq,
      autoExcludedReason,
      selected,
    };
  });

  const inputColumns = hygiene.filter((h) => h.selected).map((h) => h.column);
  if (opts.imputeStrategy === 'drop') {
    const before = validRows.length;
    validRows = validRows.filter((r) => inputColumns.every((c) => r[c] !== null && r[c] !== undefined && r[c] !== ''));
    if (validRows.length < before) {
      warnings.push(`Dropped ${before - validRows.length} rows containing NULL features.`);
    }
  }

  if (validRows.length < 12) {
    throw new Error(`Need at least 12 valid rows to split, train, and evaluate reliably (got ${validRows.length}).`);
  }
  if (inputColumns.length === 0) {
    throw new Error('Select at least one valid feature column (all non-target columns were excluded).');
  }

  // Build target encoding
  let classLabels: string[] = [];
  const labelToIdx = new Map<string, number>();
  if (task === 'classification' && targetCol) {
    classLabels = Array.from(new Set(validRows.map((r) => String(r[targetCol])))).sort();
    classLabels.forEach((lbl, i) => labelToIdx.set(lbl, i));
  }

  // STRICT SPLIT FIRST — BEFORE FITTING ANY PREPROCESSOR STATS!
  const seed = opts.seed ?? dataset.seed ?? 42;
  const trainPct = Math.max(0.5, Math.min(0.85, (opts.trainPct ?? 70) / 100));
  const valPct = Math.max(0.05, Math.min(0.3, (opts.valPct ?? 15) / 100));

  let trainRows: typeof validRows = [];
  let valRows: typeof validRows = [];
  let testRows: typeof validRows = [];

  if (task === 'classification' && targetCol && (opts.splitStrategy ?? 'stratified') === 'stratified') {
    const byClass = new Map<string, typeof validRows>();
    for (const r of validRows) {
      const k = String(r[targetCol]);
      const bucket = byClass.get(k) ?? [];
      bucket.push(r);
      byClass.set(k, bucket);
    }
    for (const [, bucket] of byClass.entries()) {
      const shuf = shuffleInPlace([...bucket], seed + bucket.length);
      const nTrain = Math.max(1, Math.floor(shuf.length * trainPct));
      const nVal = Math.max(1, Math.floor(shuf.length * valPct));
      trainRows.push(...shuf.slice(0, nTrain));
      valRows.push(...shuf.slice(nTrain, nTrain + nVal));
      testRows.push(...shuf.slice(nTrain + nVal));
    }
    trainRows = shuffleInPlace(trainRows, seed + 1);
    valRows = shuffleInPlace(valRows, seed + 2);
    testRows = shuffleInPlace(testRows, seed + 3);
  } else if (opts.splitStrategy === 'chronological') {
    const nTrain = Math.floor(validRows.length * trainPct);
    const nVal = Math.floor(validRows.length * valPct);
    trainRows = validRows.slice(0, nTrain);
    valRows = validRows.slice(nTrain, nTrain + nVal);
    testRows = validRows.slice(nTrain + nVal);
  } else {
    const shuf = shuffleInPlace([...validRows], seed);
    const nTrain = Math.floor(shuf.length * trainPct);
    const nVal = Math.floor(shuf.length * valPct);
    trainRows = shuf.slice(0, nTrain);
    valRows = shuf.slice(nTrain, nTrain + nVal);
    testRows = shuf.slice(nTrain + nVal);
  }

  // Fallback safeguard for tiny subsets
  if (valRows.length === 0) valRows = trainRows.slice(-Math.max(1, Math.floor(trainRows.length * 0.15)));
  if (testRows.length === 0) testRows = valRows.slice();

  // FIT PREPROCESSOR STRICTLY ON trainRows ONLY (ZERO LEAKAGE!)
  const encoders: FittedFeatureEncoder[] = [];
  const expandedNames: string[] = [];

  for (const col of inputColumns) {
    const h = hygiene.find((x) => x.column === col)!;
    const rawTrainVals = trainRows.map((r) => r[col]);
    const nonNull = rawTrainVals.filter((v) => v !== null && v !== undefined && v !== '');

    if (h.inferredType === 'numeric') {
      const nums = nonNull.map(Number).filter(Number.isFinite);
      const imputeValue = computeMedian(nums);
      const filled = rawTrainVals.map((v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? imputeValue : Number(v)));
      const mean = filled.reduce((a, b) => a + b, 0) / Math.max(1, filled.length);
      const variance = filled.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, filled.length);
      const std = Math.sqrt(variance) || 1;
      encoders.push({ column: col, kind: 'numeric', imputeValue, mean, std });
      expandedNames.push(col);
    } else if (h.inferredType === 'boolean') {
      const nums: number[] = nonNull.map((v) => (v === true || v === 1 || String(v).toLowerCase() === 'true' || String(v) === '1' ? 1 : 0));
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / Math.max(1, nums.length);
      const imputeValue = mean >= 0.5 ? 1 : 0;
      const variance = nums.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, nums.length);
      const std = Math.sqrt(variance) || 1;
      encoders.push({ column: col, kind: 'boolean', imputeValue, mean, std });
      expandedNames.push(col);
    } else {
      const strs = nonNull.map(String);
      const imputeValue = computeMode(strs);
      const freq = new Map<string, number>();
      for (const s of strs) freq.set(s, (freq.get(s) ?? 0) + 1);
      const categories = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_OHE_CATEGORIES)
        .map(([k]) => k);
      encoders.push({ column: col, kind: 'onehot', imputeValue, mean: 0, std: 1, categories });
      for (const cat of categories) expandedNames.push(`${col}=${cat}`);
    }
  }

  const preprocessor: FittedPreprocessor = {
    task,
    targetColumn: targetCol ?? '',
    inputColumns,
    encoders,
    expandedNames,
    classLabels,
  };

  const encodeTarget = (r: Record<string, string | number | boolean | null>) => {
    if (!targetCol) return 0;
    if (task === 'classification') return labelToIdx.get(String(r[targetCol])) ?? 0;
    const n = Number(r[targetCol]);
    return Number.isFinite(n) ? n : 0;
  };

  // Detect class imbalance warning
  if (task === 'classification' && classLabels.length >= 2) {
    const counts = new Array(classLabels.length).fill(0);
    for (const r of trainRows) counts[encodeTarget(r)]++;
    const maxShare = Math.max(...counts) / Math.max(1, trainRows.length);
    if (maxShare > 0.72) {
      warnings.push(`Imbalanced target (${(maxShare * 100).toFixed(0)}% majority) — prioritize Macro-F1 & PR-AUC over raw accuracy.`);
    }
  }

  return {
    task,
    preprocessor,
    hygiene,
    totalRows: validRows.length,
    trainCount: trainRows.length,
    valCount: valRows.length,
    testCount: testRows.length,
    featureCount: expandedNames.length,
    rawTestRows: testRows,
    XTrain: trainRows.map((r) => transformSingleRow(r, preprocessor)),
    yTrain: trainRows.map(encodeTarget),
    XVal: valRows.map((r) => transformSingleRow(r, preprocessor)),
    yVal: valRows.map(encodeTarget),
    XTest: testRows.map((r) => transformSingleRow(r, preprocessor)),
    yTest: testRows.map(encodeTarget),
    warnings,
  };
}
