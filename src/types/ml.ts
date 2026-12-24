/**
 * src/types/ml.ts — Strict Declarative Data Model for ExNihilo ML Studio
 *
 * Covers the interactive Node-Graph DAG canvas, Custom Causal Dataset Builder,
 * leak-free preprocessing pipeline, real trained models, evaluation reports,
 * animated Neural Network snapshots, and portable .exml / .ipynb exports.
 */

export type MLPortType = 'dataset' | 'split' | 'model' | 'eval';

export type MLNodeKind =
  | 'data_sql'
  | 'data_builder'
  | 'data_csv'
  | 'prep_split'
  | 'train_nn'
  | 'train_gbdt'
  | 'train_rf'
  | 'train_tree'
  | 'train_linear'
  | 'train_kmeans'
  | 'eval_metrics'
  | 'use_predict'
  | 'use_export';

export interface MLNodeConfig {
  // data_sql
  tableName?: string;
  // data_builder
  datasetSpec?: DatasetSpecV1;
  // data_csv (loaded transiently in memory/IDB)
  csvName?: string;
  // prep_split
  targetColumn?: string;
  excludedColumns?: string[];
  trainPct?: number;
  valPct?: number;
  splitStrategy?: 'stratified' | 'random' | 'chronological';
  imputeStrategy?: 'median' | 'mode' | 'drop';
  seed?: number;
  // training hyperparameters
  epochs?: number;
  learningRate?: number;
  batchSize?: number;
  hiddenLayers?: number[]; // e.g. [6, 4] for NN
  activation?: 'relu' | 'tanh' | 'sigmoid';
  dropout?: number;
  nTrees?: number; // RF / GBDT
  maxDepth?: number;
  l2Lambda?: number;
  kClusters?: number; // K-Means
  // eval
  threshold?: number;
  sortMetric?: 'accuracy' | 'macroF1' | 'rmse' | 'silhouette';
  // predict
  whatIfRow?: Record<string, string | number | boolean | null>;
}

export interface MLCanvasNode {
  id: string;
  kind: MLNodeKind;
  title: string;
  x: number;
  y: number;
  config: MLNodeConfig;
}

export interface MLCanvasEdge {
  id: string;
  fromNodeId: string;
  fromPort: MLPortType;
  toNodeId: string;
  toPort: MLPortType;
}

export interface MLFlowProjectV1 {
  schemaVersion: 1;
  id: string;
  title: string;
  updatedAt: string;
  nodes: MLCanvasNode[];
  edges: MLCanvasEdge[];
  embedRawRows?: boolean;
}

// ── Custom Dataset Builder & Safe Causal Signal Engine (Zero eval!) ──────────

export type ColumnDataType = 'integer' | 'decimal' | 'currency' | 'category' | 'boolean' | 'date' | 'text' | 'id';
export type ColumnRole = 'feature' | 'target' | 'pk' | 'timestamp';
export type DistributionKind = 'uniform' | 'normal' | 'pareto' | 'bimodal' | 'weighted' | 'sequential' | 'seasonal';

export interface CategoryWeight {
  value: string;
  weight: number;
}

export interface ColumnSpec {
  id: string;
  name: string;
  role: ColumnRole;
  type: ColumnDataType;
  distribution: DistributionKind;
  min?: number;
  max?: number;
  mean?: number;
  std?: number;
  decimals?: number;
  categories?: CategoryWeight[];
  nullPct?: number;      // 0..60
  outlierPct?: number;   // 0..20
}

export type RuleOp = '<' | '<=' | '>' | '>=' | '==' | '!=';

export interface CausalRule {
  id: string;
  column: string;
  op: RuleOp;
  value: string | number | boolean;
  effect: number; // logit delta (classification) or additive offset (regression)
}

export interface DatasetSpecV1 {
  tableName: string;
  presetId?: string;
  task: MLTaskKind;
  rowCount: number;
  seed: number;
  noiseLevel: number; // 0..1 irreducible noise
  targetColumn: string;
  columns: ColumnSpec[];
  rules: CausalRule[];
  baseIntercept?: number;
  clusterCount?: number;
  clusterSpread?: number;
}

export interface RawDataset {
  name: string;
  source: 'sql' | 'synthetic-studio' | 'csv';
  columns: string[];
  rows: Array<Array<string | number | boolean | null>>;
  seed?: number;
  spec?: DatasetSpecV1;
}

export interface ColumnHistogram {
  column: string;
  kind: 'numeric' | 'category';
  bins: Array<{ label: string; count: number }>;
  nullCount: number;
}

export interface DatasetPreviewReport {
  sampleColumns: string[];
  sampleRows: Array<Array<string | number | boolean | null>>;
  histograms: ColumnHistogram[];
  correlations: Array<{ column: string; r: number }>;
  targetBalance: Array<{ label: string; count: number; pct: number }>;
  estimatedSignal: 'Weak' | 'Moderate' | 'Strong';
}

// ── Leak-Free Preprocessing & ML Tasks ───────────────────────────────────────

export type MLTaskKind = 'classification' | 'regression' | 'clustering';

export interface ColumnHygiene {
  column: string;
  inferredType: 'numeric' | 'category' | 'boolean' | 'id' | 'date';
  nullCount: number;
  nullPct: number;
  uniqueCount: number;
  autoExcludedReason?: string;
  selected: boolean;
}

export interface FittedFeatureEncoder {
  column: string;
  kind: 'numeric' | 'onehot' | 'boolean';
  imputeValue: number | string;
  mean: number;
  std: number;
  categories?: string[]; // capped top-N for onehot
}

export interface FittedPreprocessor {
  task: MLTaskKind;
  targetColumn: string;
  inputColumns: string[];
  encoders: FittedFeatureEncoder[];
  expandedNames: string[];
  classLabels: string[]; // for classification
}

export interface SplitDataset {
  task: MLTaskKind;
  preprocessor: FittedPreprocessor;
  hygiene: ColumnHygiene[];
  totalRows: number;
  trainCount: number;
  valCount: number;
  testCount: number;
  featureCount: number;
  rawTestRows: Array<Record<string, string | number | boolean | null>>;
  XTrain: Float64Array[];
  yTrain: number[];
  XVal: Float64Array[];
  yVal: number[];
  XTest: Float64Array[];
  yTest: number[];
  warnings: string[];
}

// ── Trained Models (Pure Serialized JSON — Safe for .exml & .ipynb Export!) ──

export interface DecisionTreeNode {
  leaf: boolean;
  value?: number;          // regression prediction
  probs?: number[];        // class probabilities
  samples: number;
  impurity: number;
  featureIndex?: number;
  featureName?: string;
  threshold?: number;
  left?: DecisionTreeNode;
  right?: DecisionTreeNode;
}

export type SerializedModelWeights =
  | { type: 'baseline'; task: MLTaskKind; majorityClass: number; classPriors: number[]; meanValue: number }
  | { type: 'linear'; task: 'regression'; weights: number[]; bias: number }
  | { type: 'logistic'; task: 'classification'; classes: number; weights: number[][]; bias: number[] }
  | { type: 'tree'; task: 'classification' | 'regression'; root: DecisionTreeNode }
  | { type: 'forest'; task: 'classification' | 'regression'; trees: DecisionTreeNode[] }
  | { type: 'gbdt'; task: 'classification' | 'regression'; initScore: number; learningRate: number; trees: DecisionTreeNode[]; bestRound: number }
  | { type: 'kmeans'; task: 'clustering'; k: number; centroids: number[][]; inertia: number }
  | { type: 'mlp'; task: MLTaskKind; layers: number[]; activation: 'relu' | 'tanh' | 'sigmoid'; weights: number[][][]; biases: number[][] };

export interface EpochSnapshot {
  epoch: number;
  totalEpochs: number;
  trainLoss: number;
  valLoss: number;
  trainMetric?: number;
  valMetric?: number;
  // Compact live layer snapshots for the animated Neural Network node
  weights?: number[][][];
  activations?: number[][];
}

export interface EvalPoint {
  x: number;
  y: number;
}

export interface ClassificationEval {
  accuracy: number;
  baselineAccuracy: number;
  macroF1: number;
  precision: number;
  recall: number;
  rocAuc: number;
  prAuc: number;
  confusionMatrix: number[][]; // [actual][predicted]
  classLabels: string[];
  rocCurve: EvalPoint[];
  prCurve: EvalPoint[];
  threshold: number;
  testProbs: number[][];
  testActual: number[];
}

export interface RegressionEval {
  mae: number;
  rmse: number;
  r2: number;
  baselineRmse: number;
  actualVsPred: Array<{ actual: number; pred: number; residual: number }>;
}

export interface ClusteringEval {
  k: number;
  silhouette: number;
  inertia: number;
  elbowSweep: Array<{ k: number; inertia: number; silhouette: number }>;
  pca2d: Array<{ x: number; y: number; cluster: number; label?: string }>;
  clusterSizes: Array<{ cluster: number; count: number; pct: number }>;
}

export interface FeatureImportanceItem {
  feature: string;
  importance: number;
}

export interface EvalReport {
  task: MLTaskKind;
  modelType: SerializedModelWeights['type'];
  modelLabel: string;
  trainMs: number;
  history: EpochSnapshot[];
  classification?: ClassificationEval;
  regression?: RegressionEval;
  clustering?: ClusteringEval;
  featureImportance: FeatureImportanceItem[];
  summary: string;
  bestEpoch?: number;
  overfitDetected?: boolean;
  generalizationWarning?: string;
}

export interface ModelRaceEntry {
  modelType: SerializedModelWeights['type'];
  label: string;
  score: number;
  metricName: string;
  trainMs: number;
  weights: SerializedModelWeights;
  evalReport: EvalReport;
}

export interface TrainedModelArtifact {
  schemaVersion: 1;
  modelId: string;
  label: string;
  createdAt: string;
  task: MLTaskKind;
  preprocessor: FittedPreprocessor;
  weights: SerializedModelWeights;
  evalReport: EvalReport;
  race?: ModelRaceEntry[];
  sha256?: string;
}

export interface PredictionOutput {
  task: MLTaskKind;
  label: string;
  value: number;
  probabilities?: Array<{ label: string; prob: number }>;
  contributions: Array<{ feature: string; delta: number }>;
}

export const ML_LIMITS = {
  MAX_ROWS_DEFAULT: 50_000,
  MAX_ROWS_HIGH_MEM: 100_000,
  MAX_NODES: 60,
  MAX_EDGES: 120,
  MAX_UNDO_STEPS: 40,
  MAX_CLASSES: 20,
  MAX_SAMPLES_PER_CLASS: 2_000,
  MAX_IMAGE_BYTES: 10 * 1024 * 1024,
  MAX_EXML_BYTES: 50 * 1024 * 1024,
  MAX_VISIBLE_NN_NEURONS: 8,
} as const;
