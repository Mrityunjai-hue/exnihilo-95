/**
 * src/engine/ml/generator/datasetBuilder.ts — Seeded Causal Tabular Dataset Generator
 *
 * Generates genuinely patterned, statistically faithful datasets with configurable
 * distributions, NULL rates, outliers, and zero-eval causal rules.
 */

import type {
  ColumnHistogram,
  ColumnSpec,
  DatasetPreviewReport,
  DatasetSpecV1,
  RawDataset,
} from '../../../types/ml';
import { clampRowCount, sanitizeSqlIdentifier } from '../../../utils/mlValidation';
import {
  clampFinite,
  createSeededRng,
  sampleBimodal,
  sampleNormal,
  samplePareto,
  sampleUniform,
  sampleWeightedCategory,
  type RngFn,
} from './distributions';
import { computeRuleScore, sigmoid, type RowMap } from './ruleEngine';

function generateFeatureValue(col: ColumnSpec, rowIdx: number, rng: RngFn): string | number | boolean | null {
  if (col.role === 'pk' || col.type === 'id') {
    return (col.min ?? 1) + rowIdx;
  }

  // Optional missingness injection
  const nullPct = Math.max(0, Math.min(60, col.nullPct ?? 0));
  if (nullPct > 0 && rng() * 100 < nullPct) return null;

  if (col.type === 'category') {
    return sampleWeightedCategory(rng, col.categories ?? [{ value: 'A', weight: 50 }, { value: 'B', weight: 50 }]);
  }
  if (col.type === 'boolean') {
    return rng() < 0.5 ? 1 : 0;
  }
  if (col.type === 'date') {
    const start = Date.UTC(2025, 0, 1);
    const dayOffset = Math.floor(rowIdx / 4) + Math.floor(rng() * 5);
    return new Date(start + dayOffset * 86_400_000).toISOString().slice(0, 10);
  }
  if (col.type === 'text') {
    return `${sanitizeSqlIdentifier(col.name, 'item')}_${rowIdx + 1}`;
  }

  const min = Number.isFinite(col.min) ? col.min! : 0;
  const max = Number.isFinite(col.max) ? col.max! : 100;
  const mean = Number.isFinite(col.mean) ? col.mean! : (min + max) / 2;
  const std = Number.isFinite(col.std) ? col.std! : Math.max(1, (max - min) / 5);

  let raw = 0;
  switch (col.distribution) {
    case 'normal':
      raw = sampleNormal(rng, mean, std);
      break;
    case 'pareto':
      raw = samplePareto(rng, min, max);
      break;
    case 'bimodal':
      raw = sampleBimodal(rng, min, max);
      break;
    case 'seasonal':
      raw = mean + Math.sin((rowIdx / 24) * Math.PI * 2) * std * 0.8 + sampleNormal(rng, 0, std * 0.35);
      break;
    case 'sequential':
      raw = min + rowIdx;
      break;
    default:
      raw = sampleUniform(rng, min, max);
  }

  // Optional outlier injection
  const outlierPct = Math.max(0, Math.min(20, col.outlierPct ?? 0));
  if (outlierPct > 0 && rng() * 100 < outlierPct) {
    raw = max + Math.abs(sampleNormal(rng, 0, (max - min) * 0.35));
  } else {
    raw = clampFinite(raw, min, max);
  }

  if (col.type === 'integer') return Math.round(raw);
  const dec = Math.max(0, Math.min(4, col.decimals ?? (col.type === 'currency' ? 2 : 2)));
  const factor = Math.pow(10, dec);
  return Math.round(raw * factor) / factor;
}

export function buildDatasetFromSpec(
  spec: DatasetSpecV1,
  opts?: { maxRowsOverride?: number; highMem?: boolean }
): RawDataset {
  const rowCount = opts?.maxRowsOverride
    ? Math.max(1, Math.min(opts.maxRowsOverride, spec.rowCount))
    : clampRowCount(spec.rowCount, opts?.highMem);
  const rng = createSeededRng(spec.seed);
  const columns = spec.columns.map((c) => sanitizeSqlIdentifier(c.name, 'col'));
  const targetCol = spec.columns.find((c) => c.role === 'target' || c.name === spec.targetColumn);
  const featureCols = spec.columns.filter((c) => c !== targetCol && c.role !== 'pk' && c.type !== 'id');

  // Pre-build true cluster centroids for genuine K-Means geometry
  const kCount = Math.max(2, Math.min(6, spec.clusterCount ?? 3));
  const centroids: number[][] = [];
  if (spec.task === 'clustering') {
    for (let k = 0; k < kCount; k++) {
      centroids.push(
        featureCols.map((c) => {
          const min = c.min ?? 0;
          const max = c.max ?? 100;
          const t = (k + 0.5) / kCount + (rng() - 0.5) * 0.25;
          return min + Math.max(0.08, Math.min(0.92, t)) * (max - min);
        })
      );
    }
  }

  const noiseScale = Math.max(0, Math.min(1, spec.noiseLevel));
  const rows: Array<Array<string | number | boolean | null>> = [];

  for (let i = 0; i < rowCount; i++) {
    const rowMap: RowMap = {};
    const clusterIdx = spec.task === 'clustering' ? i % kCount : -1;

    spec.columns.forEach((col, ci) => {
      if (col === targetCol) return;
      if (spec.task === 'clustering' && col.role !== 'pk' && col.type !== 'id' && (col.type === 'integer' || col.type === 'decimal' || col.type === 'currency')) {
        const fi = featureCols.indexOf(col);
        const min = col.min ?? 0;
        const max = col.max ?? 100;
        const span = Math.max(1e-6, max - min);
        const cVal = centroids[clusterIdx][fi] ?? (min + max) / 2;
        const spread = span * (0.045 + noiseScale * 0.14);
        const val = clampFinite(sampleNormal(rng, cVal, spread), min, max);
        rowMap[col.name] = col.type === 'integer' ? Math.round(val) : Math.round(val * 100) / 100;
      } else {
        rowMap[col.name] = generateFeatureValue(col, i, rng);
      }
      // Mirror sanitized key if different
      if (columns[ci] !== col.name) rowMap[columns[ci]] = rowMap[col.name];
    });

    if (targetCol) {
      const ruleScore = computeRuleScore(spec.rules, rowMap, spec.baseIntercept ?? 0);
      if (spec.task === 'classification') {
        const noise = sampleNormal(rng, 0, noiseScale * 1.9);
        const p = sigmoid(ruleScore + noise);
        rowMap[targetCol.name] = rng() < p ? 1 : 0;
      } else if (spec.task === 'regression') {
        const span = Math.max(1, (targetCol.max ?? 500_000) - (targetCol.min ?? 0));
        // Continuous contribution from first numeric features keeps regression rich & realistic
        let cont = 0;
        for (const fc of featureCols) {
          if (fc.type === 'integer' || fc.type === 'decimal' || fc.type === 'currency') {
            const v = Number(rowMap[fc.name]);
            const fMin = fc.min ?? 0;
            const fMax = fc.max ?? 100;
            if (Number.isFinite(v) && fMax > fMin) {
              const norm = (v - fMin) / (fMax - fMin);
              cont += (norm - 0.5) * span * 0.08;
            }
          }
        }
        const noise = sampleNormal(rng, 0, span * (0.02 + noiseScale * 0.18));
        const val = clampFinite(ruleScore + cont + noise, targetCol.min, targetCol.max);
        rowMap[targetCol.name] = Math.round(val);
      }
    }

    rows.push(spec.columns.map((c) => rowMap[c.name] ?? null));
  }

  return {
    name: sanitizeSqlIdentifier(spec.tableName, 'custom_dataset'),
    source: 'synthetic-studio',
    columns,
    rows,
    seed: spec.seed,
    spec,
  };
}

function pearsonR(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den < 1e-12 ? 0 : Math.max(-1, Math.min(1, num / den));
}

export function buildDatasetPreviewReport(spec: DatasetSpecV1): DatasetPreviewReport {
  const sample = buildDatasetFromSpec(spec, { maxRowsOverride: 240 });
  const histograms: ColumnHistogram[] = [];
  const tIdx = sample.columns.indexOf(sanitizeSqlIdentifier(spec.targetColumn, ''));

  spec.columns.slice(0, 6).forEach((col, ci) => {
    if (col.role === 'pk' || col.type === 'id') return;
    let nullCount = 0;
    const vals = sample.rows.map((r) => {
      const v = r[ci];
      if (v === null || v === undefined) { nullCount++; return null; }
      return v;
    }).filter((v): v is string | number | boolean => v !== null);

    if (col.type === 'category' || col.type === 'boolean') {
      const counts = new Map<string, number>();
      for (const v of vals) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
      histograms.push({
        column: col.name,
        kind: 'category',
        nullCount,
        bins: Array.from(counts.entries()).slice(0, 6).map(([label, count]) => ({ label, count })),
      });
    } else if (col.type === 'integer' || col.type === 'decimal' || col.type === 'currency') {
      const nums = vals.map(Number).filter(Number.isFinite);
      const min = nums.length ? Math.min(...nums) : 0;
      const max = nums.length ? Math.max(...nums) : 1;
      const binCount = 8;
      const step = (max - min) / binCount || 1;
      const bins = Array.from({ length: binCount }, (_, bi) => ({
        label: `${(min + bi * step).toFixed(0)}`,
        count: 0,
      }));
      for (const n of nums) {
        const bi = Math.max(0, Math.min(binCount - 1, Math.floor((n - min) / step)));
        bins[bi].count++;
      }
      histograms.push({ column: col.name, kind: 'numeric', nullCount, bins });
    }
  });

  const correlations: Array<{ column: string; r: number }> = [];
  const targetBalance: Array<{ label: string; count: number; pct: number }> = [];
  if (tIdx >= 0) {
    const tNums = sample.rows.map((r) => Number(r[tIdx]));
    const counts = new Map<string, number>();
    for (const r of sample.rows) {
      const k = String(r[tIdx] ?? 'NULL');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const total = Math.max(1, sample.rows.length);
    for (const [label, count] of counts.entries()) {
      targetBalance.push({ label, count, pct: (count / total) * 100 });
    }

    spec.columns.forEach((col, ci) => {
      if (ci === tIdx || col.role === 'pk' || col.type === 'id') return;
      if (col.type === 'integer' || col.type === 'decimal' || col.type === 'currency' || col.type === 'boolean') {
        const xs: number[] = [];
        const ys: number[] = [];
        for (let ri = 0; ri < sample.rows.length; ri++) {
          const x = Number(sample.rows[ri][ci]);
          const y = tNums[ri];
          if (sample.rows[ri][ci] !== null && Number.isFinite(x) && Number.isFinite(y)) {
            xs.push(x);
            ys.push(y);
          }
        }
        correlations.push({ column: col.name, r: pearsonR(xs, ys) });
      }
    });
    correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  }

  const maxR = correlations.reduce((m, c) => Math.max(m, Math.abs(c.r)), 0);
  const estimatedSignal =
    spec.task === 'clustering'
      ? spec.noiseLevel < 0.35 ? 'Strong' : spec.noiseLevel < 0.65 ? 'Moderate' : 'Weak'
      : maxR >= 0.32 ? 'Strong' : maxR >= 0.16 ? 'Moderate' : 'Weak';

  return {
    sampleColumns: sample.columns,
    sampleRows: sample.rows.slice(0, 25),
    histograms: histograms.slice(0, 4),
    correlations: correlations.slice(0, 6),
    targetBalance,
    estimatedSignal,
  };
}

/** Builds chunked parameterized SQL CREATE + INSERT statements for writing synthetic tables to SQLite. */
export function buildSqliteWriteStatements(dataset: RawDataset, chunkSize = 500): {
  ddl: string;
  batches: Array<{ sql: string; params: Array<string | number | null> }>;
} {
  const safeName = sanitizeSqlIdentifier(dataset.name, 'ml_dataset');
  const colDefs = dataset.columns.map((c, ci) => {
    const sample = dataset.rows.slice(0, 30).map((r) => r[ci]).find((v) => v !== null && v !== undefined);
    const colType = typeof sample === 'number'
      ? Number.isInteger(sample) ? 'INTEGER' : 'REAL'
      : 'TEXT';
    return `"${sanitizeSqlIdentifier(c, `col_${ci}`)}" ${colType}`;
  });
  const ddl = `DROP TABLE IF EXISTS "${safeName}"; CREATE TABLE "${safeName}" (${colDefs.join(', ')});`;

  const batches: Array<{ sql: string; params: Array<string | number | null> }> = [];
  const colCount = dataset.columns.length;
  const quotedCols = dataset.columns.map((c, ci) => `"${sanitizeSqlIdentifier(c, `col_${ci}`)}"`).join(', ');
  const singleRowPlaceholder = `(${Array(colCount).fill('?').join(', ')})`;

  for (let i = 0; i < dataset.rows.length; i += chunkSize) {
    const slice = dataset.rows.slice(i, i + chunkSize);
    const params: Array<string | number | null> = [];
    for (const r of slice) {
      for (let ci = 0; ci < colCount; ci++) {
        const v = r[ci];
        if (v === null || v === undefined) params.push(null);
        else if (typeof v === 'boolean') params.push(v ? 1 : 0);
        else params.push(v);
      }
    }
    const sql = `INSERT INTO "${safeName}" (${quotedCols}) VALUES ${slice.map(() => singleRowPlaceholder).join(', ')};`;
    batches.push({ sql, params });
  }
  return { ddl, batches };
}
