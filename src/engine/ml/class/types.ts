/**
 * src/engine/ml/class/types.ts — Complete Type System for ExNihilo ML Class (~87 Algorithms)
 *
 * Every algorithm emits real `StepSnapshot[]` frames produced by actual math — ZERO fake playback.
 * Unified visualization payload supports 8 crisp SVG renderers inside `MlClassCanvas.tsx`.
 */

export type MlClassTier = 'Exact TS' | 'Edu Core' | 'Micro-Scale';

export type MlFamilyId =
  | 'supervised'
  | 'unsupervised'
  | 'semi_supervised'
  | 'self_supervised'
  | 'reinforcement'
  | 'deep_learning';

export type MlVizKind =
  | 'regression'
  | 'boundary'
  | 'cluster'
  | 'scatter2d'
  | 'tree'
  | 'heatmap'
  | 'gridworld'
  | 'graph'
  | 'signal'
  | 'assoc'
  | 'grid_patch'
  | 'bars';

export interface MlParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultVal: number;
  tip: string;
  options?: Array<{ value: number; label: string }>;
}

export interface MlTreeNode {
  id: string;
  label: string;
  sub?: string;
  children?: MlTreeNode[];
  highlight?: boolean;
  tone?: 'ok' | 'warn' | 'err' | 'accent';
}

export interface MlClassPoint {
  x: number;
  y: number;
  label?: number; // class or cluster id (-1 = noise/outlier)
  weight?: number; // e.g. AdaBoost sample weight
  isSupport?: boolean; // SVM/SVR support vector
  isMedoid?: boolean; // K-Medoids
  isCore?: boolean; // DBSCAN core point
  isPseudo?: boolean; // Semi-supervised pseudo-labeled
  isAnomaly?: boolean;
  residual?: number; // Regression y - yHat
  predY?: number;
  trail?: Array<{ x: number; y: number }>; // Mean Shift / GD / Diffusion trajectory
}

export interface MlCentroid {
  x: number;
  y: number;
  colorIdx: number;
  rx?: number; // GMM ellipse radii
  ry?: number;
  angle?: number;
}

export interface MlGridCell {
  r: number;
  c: number;
  val: number; // V(s) or max Q
  kind: 'empty' | 'start' | 'goal' | 'pit' | 'wall';
  arrow?: 'U' | 'D' | 'L' | 'R' | null;
  visit?: number;
  isAgent?: boolean;
}

export interface MlGraphNode {
  id: string;
  x: number;
  y: number;
  label: string;
  cls: number;
  score?: number;
}

export interface MlGraphEdge {
  from: number;
  to: number;
  weight: number; // attention / similarity / geodesic highlight
  active?: boolean;
}

export interface MlAssocRule {
  lhs: string[];
  rhs: string[];
  support: number;
  confidence: number;
  lift: number;
  pruned?: boolean;
}

export interface MlStepSnapshot {
  step: number;
  totalSteps: number;
  note: string;
  activePyLine: number; // 1-indexed line highlight in Python code
  activeTsLine: number; // 1-indexed line highlight in TS code
  viz: MlVizKind;
  metrics: Record<string, string | number>;
  lossPoint?: { a: number; b?: number };
  // Unified payload fields (each renderer reads what it needs)
  points?: MlClassPoint[];
  pointsAlt?: MlClassPoint[]; // e.g. generated GAN / Diffusion points
  curve?: Array<{ x: number; y: number; lo?: number; hi?: number }>; // Regression fit / GP band / Reachability
  extraCurves?: Array<{ label: string; color: string; pts: Array<{ x: number; y: number }> }>;
  centroids?: MlCentroid[];
  boundary?: { cols: number; rows: number; probs: number[] }; // 0..1 or class id per cell
  boundaryMulti?: { cols: number; rows: number; cls: number[] };
  xDomain?: [number, number];
  yDomain?: [number, number];
  tree?: MlTreeNode;
  heatmap?: { rows: string[]; cols: string[]; values: number[][]; min?: number; max?: number; caption?: string };
  gridworld?: { rows: number; cols: number; cells: MlGridCell[] };
  graph?: { nodes: MlGraphNode[]; edges: MlGraphEdge[] };
  signals?: Array<{ label: string; color: string; values: number[] }>;
  assoc?: { itemsets: Array<{ items: string[]; support: number; pruned?: boolean }>; rules: MlAssocRule[] };
  patchGrid?: { size: number; cells: number[]; mask?: boolean[]; recon?: number[]; caption?: string };
  bars?: Array<{ label: string; value: number; color?: string; max?: number }>;
  splitLines?: Array<{ axis: 'x' | 'y'; pos: number; min?: number; max?: number; color?: string }>;
}

export interface MlAlgoSpec {
  id: string;
  name: string;
  family: MlFamilyId;
  category: string;
  subCategory?: string;
  tier: MlClassTier;
  summary: string;
  formula: string;
  complexity: string;
  whenToUse: string[];
  avoidWhen: string[];
  realWorld?: string[];
  compareWith: string[];
  params: MlParamSpec[];
  pythonCode: string;
  tsCode: string;
  presetKind: 'reg' | 'cls' | 'cluster' | 'dimred' | 'assoc' | 'anomaly' | 'rl' | 'seq' | 'graph' | 'text' | 'grid';
  runnerGroup: 'regression' | 'classification' | 'ensemble' | 'unsupervised' | 'semi_self' | 'rl' | 'dl';
  lossLabels?: [string, string?];
  defaultMetricLabels?: string[];
}

export interface MlFamilyGroup {
  id: MlFamilyId;
  title: string;
  subtitle: string;
  categories: Array<{
    name: string;
    algos: MlAlgoSpec[];
  }>;
}
