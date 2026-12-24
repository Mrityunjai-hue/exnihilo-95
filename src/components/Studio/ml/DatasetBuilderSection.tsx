/**
 * DatasetBuilderSection.tsx — Full-Width, Fully Labeled Data Input & Custom Generator
 *
 * Lets users switch cleanly between:
 *  - Custom Generator (start Blank or from a preset, deselect presets, add/delete ANY column,
 *    configure Role, Type, Distribution, Min/Max/Mean/Std, Null %, Outlier %, Category Weights,
 *    editable Causal Rule dropdowns, debounced 25-row live sample preview & mini histograms)
 *  - Live SQLite Table picker
 *  - Local CSV / TSV / JSON file loader
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type {
  CausalRule,
  CategoryWeight,
  ColumnDataType,
  ColumnRole,
  ColumnSpec,
  DatasetPreviewReport,
  DatasetSpecV1,
  DistributionKind,
  MLCanvasNode,
  MLTaskKind,
  RawDataset,
  RuleOp,
} from '../../../types/ml';
import type { TableEntryDTO } from '../../../engine/worker/catalogAdapter';
import { DATASET_PRESETS } from '../../../engine/ml/generator/presets';
import { buildDatasetPreviewReport } from '../../../engine/ml/generator/datasetBuilder';
import { sanitizeSqlIdentifier } from '../../../utils/mlValidation';
import { makeMlId } from '../../../utils/mlStorage';

export interface DatasetBuilderSectionProps {
  dataNode: MLCanvasNode | null;
  tables: TableEntryDTO[];
  rawDataset: RawDataset | null;
  onEnsureDataNode: (kind: 'data_builder' | 'data_sql' | 'data_csv') => string;
  onUpdateNodeConfig: (nodeId: string, patch: Partial<MLCanvasNode['config']>) => void;
  onWriteDatasetToSql: (spec: DatasetSpecV1) => Promise<void>;
  onUploadCsvFile: (file: File) => void;
  onNextStage: () => void;
  onBackToCanvas: () => void;
}

export function createBlankDatasetSpec(): DatasetSpecV1 {
  return {
    presetId: undefined,
    tableName: 'my_custom_table',
    task: 'classification',
    rowCount: 1000,
    seed: 42,
    noiseLevel: 0.2,
    targetColumn: 'label',
    baseIntercept: 0,
    columns: [
      { id: makeMlId('col'), name: 'id', role: 'pk', type: 'id', distribution: 'sequential', min: 1 },
      { id: makeMlId('col'), name: 'feature_1', role: 'feature', type: 'integer', distribution: 'normal', min: 0, max: 100, mean: 50, std: 18, nullPct: 0, outlierPct: 0 },
      { id: makeMlId('col'), name: 'label', role: 'target', type: 'boolean', distribution: 'weighted', nullPct: 0 },
    ],
    rules: [],
  };
}

const NUMERIC_TYPES: ColumnDataType[] = ['integer', 'decimal', 'currency'];

export const DatasetBuilderSection: React.FC<DatasetBuilderSectionProps> = ({
  dataNode,
  tables,
  rawDataset,
  onEnsureDataNode,
  onUpdateNodeConfig,
  onWriteDatasetToSql,
  onUploadCsvFile,
  onNextStage,
  onBackToCanvas,
}) => {
  const sourceMode: 'data_builder' | 'data_sql' | 'data_csv' =
    dataNode?.kind === 'data_sql' || dataNode?.kind === 'data_csv' ? dataNode.kind : 'data_builder';

  const activeSpec: DatasetSpecV1 = dataNode?.config.datasetSpec ?? DATASET_PRESETS[0];
  const [savingSql, setSavingSql] = useState(false);

  // Debounce preview generation so typing stays instant (exclude tableName so renaming never regenerates rows)
  const previewKey = useMemo(
    () =>
      JSON.stringify({
        task: activeSpec.task,
        seed: activeSpec.seed,
        noiseLevel: activeSpec.noiseLevel,
        targetColumn: activeSpec.targetColumn,
        baseIntercept: activeSpec.baseIntercept,
        clusterCount: activeSpec.clusterCount,
        columns: activeSpec.columns,
        rules: activeSpec.rules,
      }),
    [activeSpec]
  );

  const [preview, setPreview] = useState<DatasetPreviewReport | null>(null);
  useEffect(() => {
    if (sourceMode !== 'data_builder') return;
    if (activeSpec.columns.length === 0) {
      setPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        setPreview(buildDatasetPreviewReport(activeSpec));
      } catch {
        setPreview(null);
      }
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, sourceMode]);

  const updateSpec = (patch: Partial<DatasetSpecV1>) => {
    const id = dataNode?.kind === 'data_builder' ? dataNode.id : onEnsureDataNode('data_builder');
    onUpdateNodeConfig(id, { datasetSpec: { ...activeSpec, ...patch } });
  };

  const replaceSpec = (next: DatasetSpecV1) => {
    const id = dataNode?.kind === 'data_builder' ? dataNode.id : onEnsureDataNode('data_builder');
    onUpdateNodeConfig(id, { datasetSpec: next });
  };

  const handlePresetClick = (preset: DatasetSpecV1) => {
    if (activeSpec.presetId === preset.presetId) {
      // Allow deselecting the active preset cleanly to customize freely
      updateSpec({ presetId: undefined });
      return;
    }
    replaceSpec(JSON.parse(JSON.stringify(preset)));
  };

  const updateColumn = (colId: string, patch: Partial<ColumnSpec>) => {
    const prevCol = activeSpec.columns.find((c) => c.id === colId);
    if (!prevCol) return;

    let nextColumns = activeSpec.columns.map((c) => {
      if (c.id !== colId) {
        if (patch.role === 'target' && c.role === 'target') return { ...c, role: 'feature' as ColumnRole };
        return c;
      }
      const merged: ColumnSpec = { ...c, ...patch };
      if (patch.type === 'category' && (!merged.categories || merged.categories.length === 0)) {
        merged.categories = [
          { value: 'Option_A', weight: 50 },
          { value: 'Option_B', weight: 50 },
        ];
        merged.distribution = 'weighted';
      }
      if (patch.type && NUMERIC_TYPES.includes(patch.type)) {
        if (merged.min === undefined) merged.min = 0;
        if (merged.max === undefined) merged.max = 100;
        if (merged.mean === undefined) merged.mean = 50;
        if (merged.std === undefined) merged.std = 18;
      }
      return merged;
    });

    // Keep rule column names synced if user renames a column (including temporarily empty while typing)
    let nextRules = activeSpec.rules;
    if (patch.name !== undefined && patch.name !== prevCol.name) {
      nextRules = activeSpec.rules.map((r) => (r.column === prevCol.name ? { ...r, column: patch.name! } : r));
    }

    let nextTarget = activeSpec.targetColumn;
    if (patch.role === 'target') {
      nextTarget = patch.name ?? prevCol.name;
    } else if (patch.role !== undefined && prevCol.role === 'target') {
      nextTarget = '';
    } else if (patch.name !== undefined && prevCol.name === activeSpec.targetColumn) {
      nextTarget = patch.name;
    }

    updateSpec({ columns: nextColumns, rules: nextRules, targetColumn: nextTarget });
  };

  const deleteColumn = (colId: string) => {
    const col = activeSpec.columns.find((c) => c.id === colId);
    if (!col) return;
    const nextCols = activeSpec.columns.filter((c) => c.id !== colId);
    const nextRules = activeSpec.rules.filter((r) => r.column !== col.name);
    const nextTarget = activeSpec.targetColumn === col.name ? '' : activeSpec.targetColumn;
    updateSpec({ columns: nextCols, rules: nextRules, targetColumn: nextTarget, presetId: undefined });
  };

  const addColumn = () => {
    const idx = activeSpec.columns.length + 1;
    const name = sanitizeSqlIdentifier(`feature_${idx}`, `feature_${idx}`);
    updateSpec({
      presetId: undefined,
      columns: [
        ...activeSpec.columns,
        {
          id: makeMlId('col'),
          name,
          role: 'feature',
          type: 'integer',
          distribution: 'normal',
          min: 0,
          max: 100,
          mean: 50,
          std: 18,
          nullPct: 0,
          outlierPct: 0,
        },
      ],
    });
  };

  const updateCategories = (colId: string, cats: CategoryWeight[]) => {
    updateColumn(colId, { categories: cats });
  };

  const featureColumns = activeSpec.columns.filter((c) => c.role === 'feature' || (c.role !== 'pk' && c.role !== 'target' && c.type !== 'id'));

  const addRule = () => {
    const feat = featureColumns[0];
    if (!feat) return;
    const isCat = feat.type === 'category';
    const isBool = feat.type === 'boolean';
    const rule: CausalRule = {
      id: makeMlId('rule'),
      column: feat.name,
      op: isCat || isBool ? '==' : '>',
      value: isCat ? feat.categories?.[0]?.value ?? '' : isBool ? 1 : Math.round(((feat.min ?? 0) + (feat.max ?? 100)) / 2),
      effect: activeSpec.task === 'regression' ? 10000 : 1.0,
    };
    updateSpec({ rules: [...activeSpec.rules, rule] });
  };

  const updateRule = (ruleId: string, patch: Partial<CausalRule>) => {
    updateSpec({
      rules: activeSpec.rules.map((r) => {
        if (r.id !== ruleId) return r;
        const merged = { ...r, ...patch };
        if (patch.column) {
          const targetCol = activeSpec.columns.find((c) => c.name === patch.column);
          if (targetCol?.type === 'category') {
            merged.op = merged.op === '!=' ? '!=' : '==';
            merged.value = targetCol.categories?.[0]?.value ?? '';
          } else if (targetCol?.type === 'boolean') {
            merged.op = merged.op === '!=' ? '!=' : '==';
            merged.value = 1;
          } else if (typeof merged.value === 'string' && isNaN(Number(merged.value))) {
            merged.value = Math.round(((targetCol?.min ?? 0) + (targetCol?.max ?? 100)) / 2);
          }
        }
        return merged;
      }),
    });
  };

  return (
    <section className="ex-ml-section" data-testid="ml-section-data">
      <div className="ex-ml-sec-head">
        <div>
          <span className="ex-ml-kicker">Step 01 · Data Input</span>
          <h2>Choose or Build Your Dataset</h2>
          <p className="ex-ml-muted">
            Design completely custom columns, distributions, missingness, and causal rules — or load a live SQLite table or local CSV/JSON file.
          </p>
        </div>
        <div className="ex-ml-sec-acts">
          <button type="button" className="ex-ml-btn-sec" onClick={onBackToCanvas}>← Canvas</button>
          <button type="button" className="ex-ml-btn-pri" onClick={onNextStage}>Next: Clean &amp; Split →</button>
        </div>
      </div>

      {/* Data Source Switcher */}
      <div className="ex-ml-seg-bar">
        <button
          type="button"
          className={sourceMode === 'data_builder' ? 'is-on' : ''}
          onClick={() => onEnsureDataNode('data_builder')}
        >
          Custom Dataset Generator
        </button>
        <button
          type="button"
          className={sourceMode === 'data_sql' ? 'is-on' : ''}
          onClick={() => onEnsureDataNode('data_sql')}
        >
          Live SQLite Table ({tables.length})
        </button>
        <button
          type="button"
          className={sourceMode === 'data_csv' ? 'is-on' : ''}
          onClick={() => onEnsureDataNode('data_csv')}
        >
          Upload CSV / TSV / JSON
        </button>
      </div>

      {/* ── SOURCE: SQL TABLE ── */}
      {sourceMode === 'data_sql' && (
        <div className="ex-ml-card">
          <h3>Select a Live SQLite Table</h3>
          {tables.length === 0 ? (
            <p className="ex-ml-muted">No SQLite tables exist yet. Create one in SQL Studio or switch to Custom Dataset Generator to save synthetic rows straight into SQLite.</p>
          ) : (
            <div className="ex-ml-card-grid">
              {tables.map((t) => {
                const isOn = dataNode?.config.tableName === t.tableName;
                return (
                  <button
                    key={t.tableName}
                    type="button"
                    className={`ex-ml-choice-card ${isOn ? 'is-on' : ''}`}
                    onClick={() => {
                      const id = onEnsureDataNode('data_sql');
                      onUpdateNodeConfig(id, { tableName: t.tableName });
                    }}
                  >
                    <strong>{t.tableName}</strong>
                    <span>{t.rowCount.toLocaleString()} rows · {t.columns.length} columns</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── SOURCE: CSV UPLOAD ── */}
      {sourceMode === 'data_csv' && (
        <div className="ex-ml-card">
          <h3>Load Local Tabular File</h3>
          <p className="ex-ml-muted">Files stay 100% in your browser memory — zero server uploads. Up to 50,000 rows supported.</p>
          <label className="ex-ml-dropzone" style={{ marginTop: 12 }}>
            <input
              type="file"
              accept=".csv,.tsv,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onUploadCsvFile(f);
              }}
            />
            <strong>{dataNode?.config.csvName ? `Loaded: ${dataNode.config.csvName}` : 'Click to choose CSV, TSV, or JSON file'}</strong>
            <span>{rawDataset?.source === 'csv' ? `${rawDataset.rows.length.toLocaleString()} rows · ${rawDataset.columns.length} columns ready` : 'Supports headers and numeric / categorical columns'}</span>
          </label>
        </div>
      )}

      {/* ── SOURCE: CUSTOM DATASET BUILDER ── */}
      {sourceMode === 'data_builder' && (
        <>
          {/* Preset Picker with Blank Custom + Deselect */}
          <div className="ex-ml-card">
            <div className="ex-ml-row-between" style={{ marginBottom: 8 }}>
              <div>
                <strong>Template Presets</strong>
                <span className="ex-ml-hint"> — click an active preset again to detach &amp; edit freely, or start completely blank</span>
              </div>
              <span className="ex-ml-badge is-ok">
                {activeSpec.presetId ? `Preset: ${activeSpec.presetId}` : 'Custom Schema'} · Signal: {preview?.estimatedSignal ?? '—'}
              </span>
            </div>
            <div className="ex-ml-pills">
              <button
                type="button"
                className={`ex-ml-pill is-blank ${!activeSpec.presetId ? 'is-on' : ''}`}
                data-testid="ml-btn-blank-dataset"
                onClick={() => replaceSpec(createBlankDatasetSpec())}
              >
                + Blank Custom Dataset
              </button>
              {DATASET_PRESETS.map((p) => (
                <button
                  key={p.presetId}
                  type="button"
                  className={`ex-ml-pill ${activeSpec.presetId === p.presetId ? 'is-on' : ''}`}
                  onClick={() => handlePresetClick(p)}
                >
                  {p.tableName} <small>({p.task})</small>
                </button>
              ))}
              {activeSpec.presetId && (
                <button
                  type="button"
                  className="ex-ml-link"
                  onClick={() => updateSpec({ presetId: undefined })}
                >
                  Detach preset
                </button>
              )}
            </div>
          </div>

          {/* Dataset Settings Row — Fully Labeled */}
          <div className="ex-ml-card">
            <div className="ex-ml-meta-grid">
              <label className="ex-ml-field">
                <span>Table Name</span>
                <input
                  value={activeSpec.tableName}
                  placeholder="table_name"
                  onChange={(e) => updateSpec({ tableName: e.target.value })}
                  onBlur={() => updateSpec({ tableName: sanitizeSqlIdentifier(activeSpec.tableName, 'custom_ds') })}
                />
              </label>
              <label className="ex-ml-field">
                <span>ML Task Type</span>
                <select
                  value={activeSpec.task}
                  onChange={(e) => updateSpec({ task: e.target.value as MLTaskKind })}
                >
                  <option value="classification">Classification (Yes/No or Class)</option>
                  <option value="regression">Regression (Predict Number)</option>
                  <option value="clustering">Clustering (Unsupervised Groups)</option>
                </select>
              </label>
              <label className="ex-ml-field">
                <span>Row Count (50 – 50,000)</span>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={activeSpec.rowCount}
                  onChange={(e) => updateSpec({ rowCount: Math.max(50, Math.min(50000, Number(e.target.value) || 500)) })}
                />
              </label>
              <label className="ex-ml-field">
                <span>Random Seed</span>
                <input
                  type="number"
                  value={activeSpec.seed}
                  onChange={(e) => updateSpec({ seed: Number(e.target.value) || 42 })}
                />
              </label>
              <label className="ex-ml-field">
                <span>Noise Level ({Math.round(activeSpec.noiseLevel * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(activeSpec.noiseLevel * 100)}
                  onChange={(e) => updateSpec({ noiseLevel: Number(e.target.value) / 100 })}
                />
              </label>
              {activeSpec.task === 'clustering' && (
                <label className="ex-ml-field">
                  <span>True Clusters (K)</span>
                  <input
                    type="number"
                    min={2}
                    max={6}
                    value={activeSpec.clusterCount ?? 3}
                    onChange={(e) => updateSpec({ clusterCount: Math.max(2, Math.min(6, Number(e.target.value) || 3)) })}
                  />
                </label>
              )}
            </div>
          </div>

          {/* Full Labeled Column Designer */}
          <div className="ex-ml-card">
            <div className="ex-ml-row-between" style={{ marginBottom: 10 }}>
              <div>
                <strong>Columns Designer ({activeSpec.columns.length})</strong>
                <span className="ex-ml-hint"> — every field is labeled and editable; delete any column with ×</span>
              </div>
              <button type="button" className="ex-ml-btn-sec" data-testid="ml-btn-add-col" onClick={addColumn}>
                + Add Column
              </button>
            </div>

            {activeSpec.columns.length === 0 ? (
              <div className="ex-ml-empty-inline">
                No columns yet. Click <strong>+ Add Column</strong> to start designing your table schema.
              </div>
            ) : (
              <div className="ex-ml-table-scroll">
                <div className="ex-ml-col-grid-head">
                  <span>Column Name</span>
                  <span>Role</span>
                  <span>Data Type</span>
                  <span>Distribution</span>
                  <span>Min</span>
                  <span>Max</span>
                  <span>Mean</span>
                  <span>Std</span>
                  <span>Null %</span>
                  <span>Outlier %</span>
                  <span style={{ textAlign: 'center' }}>Del</span>
                </div>

                {activeSpec.columns.map((c) => {
                  const isNumeric = NUMERIC_TYPES.includes(c.type);
                  const isCat = c.type === 'category';
                  const isId = c.role === 'pk' || c.type === 'id';
                  return (
                    <div key={c.id} className="ex-ml-col-block" data-testid={`ml-col-row-${c.name}`}>
                      <div className="ex-ml-col-grid-row">
                        <input
                          aria-label={`Column name ${c.name}`}
                          value={c.name}
                          placeholder="column_name"
                          onChange={(e) => updateColumn(c.id, { name: e.target.value })}
                          onBlur={() => updateColumn(c.id, { name: sanitizeSqlIdentifier(c.name, 'col') })}
                        />
                        <select
                          aria-label={`Role for ${c.name}`}
                          value={c.role}
                          onChange={(e) => updateColumn(c.id, { role: e.target.value as ColumnRole })}
                        >
                          <option value="feature">Feature</option>
                          <option value="target">Target</option>
                          <option value="pk">Primary Key</option>
                          <option value="timestamp">Timestamp</option>
                        </select>
                        <select
                          aria-label={`Data type for ${c.name}`}
                          value={c.type}
                          onChange={(e) => updateColumn(c.id, { type: e.target.value as ColumnDataType })}
                        >
                          <option value="integer">Integer</option>
                          <option value="decimal">Decimal</option>
                          <option value="currency">Currency ($)</option>
                          <option value="category">Category</option>
                          <option value="boolean">Boolean (0/1)</option>
                          <option value="date">Date</option>
                          <option value="text">Text</option>
                          <option value="id">ID</option>
                        </select>
                        <select
                          aria-label={`Distribution for ${c.name}`}
                          value={c.distribution}
                          disabled={isId || c.type === 'date' || c.type === 'text'}
                          onChange={(e) => updateColumn(c.id, { distribution: e.target.value as DistributionKind })}
                        >
                          <option value="uniform">Uniform</option>
                          <option value="normal">Normal</option>
                          <option value="pareto">Pareto</option>
                          <option value="bimodal">Bimodal</option>
                          <option value="weighted">Weighted</option>
                          <option value="sequential">Sequential</option>
                          <option value="seasonal">Seasonal</option>
                        </select>
                        <input
                          type="number"
                          aria-label={`Min for ${c.name}`}
                          disabled={!isNumeric && !isId}
                          placeholder="—"
                          value={c.min ?? ''}
                          onChange={(e) => updateColumn(c.id, { min: e.target.value === '' ? undefined : Number(e.target.value) })}
                        />
                        <input
                          type="number"
                          aria-label={`Max for ${c.name}`}
                          disabled={!isNumeric}
                          placeholder="—"
                          value={c.max ?? ''}
                          onChange={(e) => updateColumn(c.id, { max: e.target.value === '' ? undefined : Number(e.target.value) })}
                        />
                        <input
                          type="number"
                          aria-label={`Mean for ${c.name}`}
                          disabled={!isNumeric || (c.distribution !== 'normal' && c.distribution !== 'seasonal')}
                          placeholder="auto"
                          value={c.mean ?? ''}
                          onChange={(e) => updateColumn(c.id, { mean: e.target.value === '' ? undefined : Number(e.target.value) })}
                        />
                        <input
                          type="number"
                          aria-label={`Std dev for ${c.name}`}
                          disabled={!isNumeric || (c.distribution !== 'normal' && c.distribution !== 'seasonal')}
                          placeholder="auto"
                          value={c.std ?? ''}
                          onChange={(e) => updateColumn(c.id, { std: e.target.value === '' ? undefined : Number(e.target.value) })}
                        />
                        <input
                          type="number"
                          aria-label={`Null percent for ${c.name}`}
                          min={0}
                          max={60}
                          disabled={isId}
                          value={c.nullPct ?? 0}
                          onChange={(e) => updateColumn(c.id, { nullPct: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })}
                        />
                        <input
                          type="number"
                          aria-label={`Outlier percent for ${c.name}`}
                          min={0}
                          max={20}
                          disabled={!isNumeric}
                          value={c.outlierPct ?? 0}
                          onChange={(e) => updateColumn(c.id, { outlierPct: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
                        />
                        <button
                          type="button"
                          className="ex-ml-del-btn"
                          title={`Delete column ${c.name}`}
                          aria-label={`Delete column ${c.name}`}
                          data-testid={`ml-del-col-${c.name}`}
                          onClick={() => deleteColumn(c.id)}
                        >
                          ×
                        </button>
                      </div>

                      {/* Inline Category Editor */}
                      {isCat && (
                        <div className="ex-ml-cat-editor">
                          <span className="ex-ml-cat-lbl">Categories &amp; Weights:</span>
                          {(c.categories ?? []).map((cat, ci) => (
                            <div key={ci} className="ex-ml-cat-chip">
                              <input
                                value={cat.value}
                                aria-label={`Category value ${ci + 1}`}
                                onChange={(e) => {
                                  const next = [...(c.categories ?? [])];
                                  next[ci] = { ...next[ci], value: e.target.value };
                                  updateCategories(c.id, next);
                                }}
                              />
                              <input
                                type="number"
                                min={1}
                                max={1000}
                                title="Relative weight"
                                aria-label={`Weight for ${cat.value}`}
                                value={cat.weight}
                                onChange={(e) => {
                                  const next = [...(c.categories ?? [])];
                                  next[ci] = { ...next[ci], weight: Math.max(1, Number(e.target.value) || 1) };
                                  updateCategories(c.id, next);
                                }}
                              />
                              <button
                                type="button"
                                className="ex-ml-x"
                                title="Remove category"
                                onClick={() => updateCategories(c.id, (c.categories ?? []).filter((_, i) => i !== ci))}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="ex-ml-link"
                            onClick={() => updateCategories(c.id, [...(c.categories ?? []), { value: `Cat_${(c.categories?.length ?? 0) + 1}`, weight: 20 }])}
                          >
                            + Add value
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Editable Causal Rules (Zero Eval!) */}
          {activeSpec.task !== 'clustering' && (
            <div className="ex-ml-card">
              <div className="ex-ml-row-between" style={{ marginBottom: 10 }}>
                <div>
                  <strong>Causal Target Rules ({activeSpec.rules.length})</strong>
                  <span className="ex-ml-hint">
                    {' '}— teaches the generator real signal ({activeSpec.task === 'regression' ? 'additive offset to target' : 'logit shift to probability'}) with zero eval()
                  </span>
                </div>
                <button type="button" className="ex-ml-btn-sec" disabled={featureColumns.length === 0} data-testid="ml-btn-add-rule" onClick={addRule}>
                  + Add Rule
                </button>
              </div>

              {activeSpec.rules.length === 0 ? (
                <div className="ex-ml-empty-inline">
                  No causal rules yet — target values will be mostly noise until you add a rule (e.g. <code>feature_1 &gt; 60 → +1.2</code>).
                </div>
              ) : (
                <div className="ex-ml-rule-table">
                  <div className="ex-ml-rule-head">
                    <span>If Column</span>
                    <span>Operator</span>
                    <span>Value</span>
                    <span>Effect ({activeSpec.task === 'regression' ? 'Offset' : 'Logit +/-'})</span>
                    <span style={{ textAlign: 'center' }}>Del</span>
                  </div>
                  {activeSpec.rules.map((r) => {
                    const colDef = activeSpec.columns.find((c) => c.name === r.column);
                    return (
                      <div key={r.id} className="ex-ml-rule-edit-row">
                        <select
                          aria-label="Rule column"
                          value={r.column}
                          onChange={(e) => updateRule(r.id, { column: e.target.value })}
                        >
                          {featureColumns.map((fc) => (
                            <option key={fc.id} value={fc.name}>{fc.name}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Rule operator"
                          value={r.op}
                          onChange={(e) => updateRule(r.id, { op: e.target.value as RuleOp })}
                        >
                          <option value="==">== equals</option>
                          <option value="!=">!= not equal</option>
                          <option value="<">&lt; less than</option>
                          <option value="<=">&lt;= at most</option>
                          <option value=">">&gt; greater than</option>
                          <option value=">=">&gt;= at least</option>
                        </select>
                        {colDef?.type === 'category' ? (
                          <select
                            aria-label="Rule category value"
                            value={String(r.value)}
                            onChange={(e) => updateRule(r.id, { value: e.target.value })}
                          >
                            {(colDef.categories ?? []).map((cat) => (
                              <option key={cat.value} value={cat.value}>{cat.value}</option>
                            ))}
                          </select>
                        ) : colDef?.type === 'boolean' ? (
                          <select
                            aria-label="Rule boolean value"
                            value={String(r.value)}
                            onChange={(e) => updateRule(r.id, { value: Number(e.target.value) })}
                          >
                            <option value="1">1 (True)</option>
                            <option value="0">0 (False)</option>
                          </select>
                        ) : (
                          <input
                            type="number"
                            step="any"
                            aria-label="Rule threshold value"
                            value={String(r.value)}
                            onChange={(e) => updateRule(r.id, { value: Number(e.target.value) })}
                          />
                        )}
                        <input
                          type="number"
                          step={activeSpec.task === 'regression' ? '100' : '0.1'}
                          aria-label="Rule effect"
                          value={r.effect}
                          onChange={(e) => updateRule(r.id, { effect: Number(e.target.value) || 0 })}
                        />
                        <button
                          type="button"
                          className="ex-ml-del-btn"
                          aria-label="Delete rule"
                          onClick={() => updateSpec({ rules: activeSpec.rules.filter((x) => x.id !== r.id) })}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Live Debounced Diagnostics + 25-Row Sample Preview */}
          {preview && (
            <div className="ex-ml-two-col">
              <div className="ex-ml-card">
                <div className="ex-ml-row-between" style={{ marginBottom: 8 }}>
                  <strong>Target Balance &amp; Signal</strong>
                  <span className="ex-ml-badge is-ok">{preview.estimatedSignal}</span>
                </div>
                {preview.targetBalance.length > 0 && (
                  <div className="ex-ml-balance">
                    {preview.targetBalance.slice(0, 6).map((b) => (
                      <div key={b.label} className="ex-ml-bar-row">
                        <span className="mono">{activeSpec.targetColumn}={b.label}</span>
                        <div className="ex-ml-bar-track"><i style={{ width: `${b.pct}%`, background: 'var(--ml-ok)' }} /></div>
                        <span className="mono">{b.pct.toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                )}
                {preview.correlations.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <div className="ex-ml-viz-head" style={{ marginBottom: 6 }}><strong>Pearson Correlations</strong><span>vs {activeSpec.targetColumn}</span></div>
                    {preview.correlations.map((c) => (
                      <div key={c.column} className="ex-ml-bar-row">
                        <span className="mono">{c.column}</span>
                        <div className="ex-ml-bar-track"><i style={{ width: `${Math.min(100, Math.abs(c.r) * 100)}%`, background: c.r >= 0 ? 'var(--ml-acc)' : 'var(--ml-ok)' }} /></div>
                        <span className="mono">{c.r >= 0 ? '+' : ''}{c.r.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="ex-ml-card">
                <div className="ex-ml-viz-head" style={{ marginBottom: 8 }}><strong>Distribution Histograms</strong><span>240-row live sample</span></div>
                <div className="ex-ml-hist-grid">
                  {preview.histograms.map((h) => {
                    const maxC = Math.max(...h.bins.map((b) => b.count), 1);
                    return (
                      <div key={h.column} className="ex-ml-hist">
                        <div className="ex-ml-hist-head">
                          <span className="mono">{h.column}</span>
                          {h.nullCount > 0 && <small>{h.nullCount} null</small>}
                        </div>
                        <div className="ex-ml-hist-bars">
                          {h.bins.map((b, i) => (
                            <i key={i} title={`${b.label}: ${b.count}`} style={{ height: `${Math.max(8, (b.count / maxC) * 100)}%` }} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {preview && preview.sampleRows.length > 0 && (
            <div className="ex-ml-card">
              <div className="ex-ml-row-between" style={{ marginBottom: 10 }}>
                <div>
                  <strong>Live Sample Preview (first 25 rows of {activeSpec.rowCount.toLocaleString()})</strong>
                  <span className="ex-ml-hint"> — updates automatically as you edit columns or rules</span>
                </div>
                <button
                  type="button"
                  className="ex-ml-btn-pri"
                  disabled={savingSql || activeSpec.columns.length === 0}
                  onClick={async () => {
                    setSavingSql(true);
                    try {
                      await onWriteDatasetToSql(activeSpec);
                    } finally {
                      setSavingSql(false);
                    }
                  }}
                >
                  {savingSql ? 'Saving to SQLite…' : `Save ${activeSpec.rowCount.toLocaleString()} Rows → SQLite`}
                </button>
              </div>
              <div className="ex-ml-table-scroll">
                <table className="ex-ml-sample-tbl">
                  <thead>
                    <tr>
                      {preview.sampleColumns.map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sampleRows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci}>
                            {cell === null || cell === undefined ? (
                              <span className="ex-ml-null-pill">NULL</span>
                            ) : (
                              String(cell)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
