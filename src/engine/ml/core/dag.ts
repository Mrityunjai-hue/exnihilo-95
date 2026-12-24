/**
 * src/engine/ml/core/dag.ts — Typed Node-Graph DAG Validator, Topological Runner & Auto-Layout
 *
 * Enforces Security Gate #17:
 * - Typed port compatibility (dataset -> split -> model -> eval)
 * - Kahn's algorithm cycle rejection
 * - Hard node (60) and edge (120) caps
 */

import {
  ML_LIMITS,
  type MLCanvasEdge,
  type MLCanvasNode,
  type MLNodeKind,
  type MLPortType,
} from '../../../types/ml';

export interface NodeSpecMeta {
  kind: MLNodeKind;
  label: string;
  short: string;
  category: 'data' | 'prepare' | 'train' | 'eval' | 'use';
  accentVar: string;
  inputs: MLPortType[];
  outputs: MLPortType[];
  defaultW: number;
  defaultH: number;
}

export const NODE_SPECS: Record<MLNodeKind, NodeSpecMeta> = {
  data_sql: {
    kind: 'data_sql',
    label: 'SQL Table',
    short: 'live table',
    category: 'data',
    accentVar: '#8ab4f8',
    inputs: [],
    outputs: ['dataset'],
    defaultW: 244,
    defaultH: 148,
  },
  data_builder: {
    kind: 'data_builder',
    label: 'Custom Builder',
    short: 'causal rules',
    category: 'data',
    accentVar: '#60a5fa',
    inputs: [],
    outputs: ['dataset'],
    defaultW: 248,
    defaultH: 156,
  },
  data_csv: {
    kind: 'data_csv',
    label: 'CSV / JSON File',
    short: 'local drop',
    category: 'data',
    accentVar: '#38bdf8',
    inputs: [],
    outputs: ['dataset'],
    defaultW: 240,
    defaultH: 142,
  },
  prep_split: {
    kind: 'prep_split',
    label: 'Clean & Split',
    short: '70/15/15',
    category: 'prepare',
    accentVar: '#8ec09a',
    inputs: ['dataset'],
    outputs: ['split'],
    defaultW: 244,
    defaultH: 162,
  },
  train_nn: {
    kind: 'train_nn',
    label: 'Neural Network',
    short: 'live NN',
    category: 'train',
    accentVar: '#d8a97b',
    inputs: ['split'],
    outputs: ['model'],
    defaultW: 488,
    defaultH: 378,
  },
  train_gbdt: {
    kind: 'train_gbdt',
    label: 'GBDT Booster',
    short: 'accurate',
    category: 'train',
    accentVar: '#d8a97b',
    inputs: ['split'],
    outputs: ['model'],
    defaultW: 264,
    defaultH: 166,
  },
  train_rf: {
    kind: 'train_rf',
    label: 'Random Forest',
    short: '100 trees',
    category: 'train',
    accentVar: '#d8a97b',
    inputs: ['split'],
    outputs: ['model'],
    defaultW: 260,
    defaultH: 158,
  },
  train_tree: {
    kind: 'train_tree',
    label: 'Decision Tree',
    short: 'visual SVG',
    category: 'train',
    accentVar: '#d8a97b',
    inputs: ['split'],
    outputs: ['model'],
    defaultW: 260,
    defaultH: 158,
  },
  train_linear: {
    kind: 'train_linear',
    label: 'Linear / Logistic',
    short: 'fast L2',
    category: 'train',
    accentVar: '#d8a97b',
    inputs: ['split'],
    outputs: ['model'],
    defaultW: 256,
    defaultH: 152,
  },
  train_kmeans: {
    kind: 'train_kmeans',
    label: 'K-Means PCA',
    short: 'clusters',
    category: 'train',
    accentVar: '#d8a97b',
    inputs: ['split'],
    outputs: ['model'],
    defaultW: 260,
    defaultH: 158,
  },
  eval_metrics: {
    kind: 'eval_metrics',
    label: 'Test & Metrics',
    short: 'CM / ROC',
    category: 'eval',
    accentVar: '#8ec09a',
    inputs: ['model'],
    outputs: ['eval'],
    defaultW: 286,
    defaultH: 204,
  },
  use_predict: {
    kind: 'use_predict',
    label: 'Predict Sandbox',
    short: 'what-if',
    category: 'use',
    accentVar: '#e5be8a',
    inputs: ['model'],
    outputs: [],
    defaultW: 276,
    defaultH: 176,
  },
  use_export: {
    kind: 'use_export',
    label: 'Export .ipynb',
    short: 'Jupyter',
    category: 'use',
    accentVar: '#8ec09a',
    inputs: ['model'],
    outputs: [],
    defaultW: 252,
    defaultH: 146,
  },
};

export interface DagCheckResult {
  ok: boolean;
  error?: string;
  order: string[];
}

export function canConnectPorts(
  nodes: MLCanvasNode[],
  edges: MLCanvasEdge[],
  fromNodeId: string,
  fromPort: MLPortType,
  toNodeId: string,
  toPort: MLPortType
): { ok: boolean; reason?: string } {
  if (fromNodeId === toNodeId) return { ok: false, reason: 'Cannot wire a node to itself.' };
  if (edges.length >= ML_LIMITS.MAX_EDGES) return { ok: false, reason: `Maximum ${ML_LIMITS.MAX_EDGES} wires reached.` };
  if (fromPort !== toPort) return { ok: false, reason: `Incompatible ports (${fromPort} → ${toPort}).` };
  const fromNode = nodes.find((n) => n.id === fromNodeId);
  const toNode = nodes.find((n) => n.id === toNodeId);
  if (!fromNode || !toNode) return { ok: false, reason: 'Missing source or target node.' };
  if (!NODE_SPECS[fromNode.kind].outputs.includes(fromPort)) return { ok: false, reason: 'Invalid output port.' };
  if (!NODE_SPECS[toNode.kind].inputs.includes(toPort)) return { ok: false, reason: 'Invalid input port.' };

  const dup = edges.some(
    (e) => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId && e.fromPort === fromPort && e.toPort === toPort
  );
  if (dup) return { ok: false, reason: 'Wire already exists.' };

  // Each input port accepts 1 upstream wire (keeps execution unambiguous — replace old wire cleanly at UI layer)
  const synthetic: MLCanvasEdge = {
    id: '__probe__',
    fromNodeId,
    fromPort,
    toNodeId,
    toPort,
  };
  const filtered = edges.filter((e) => !(e.toNodeId === toNodeId && e.toPort === toPort));
  const check = topologicalSortDag(nodes, [...filtered, synthetic]);
  if (!check.ok) return { ok: false, reason: check.error };
  return { ok: true };
}

/** Kahn's topological sort — detects cycles deterministically. */
export function topologicalSortDag(nodes: MLCanvasNode[], edges: MLCanvasEdge[]): DagCheckResult {
  if (nodes.length > ML_LIMITS.MAX_NODES) {
    return { ok: false, error: `Maximum ${ML_LIMITS.MAX_NODES} nodes exceeded.`, order: [] };
  }
  if (edges.length > ML_LIMITS.MAX_EDGES) {
    return { ok: false, error: `Maximum ${ML_LIMITS.MAX_EDGES} wires exceeded.`, order: [] };
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (!nodeIds.has(e.fromNodeId) || !nodeIds.has(e.toNodeId)) continue;
    adj.get(e.fromNodeId)!.push(e.toNodeId);
    inDegree.set(e.toNodeId, (inDegree.get(e.toNodeId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    order.push(id);
    for (const nxt of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(nxt) ?? 0) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }
  if (order.length !== nodes.length) {
    return { ok: false, error: 'Cycle detected in pipeline — remove the circular wire.', order: [] };
  }
  return { ok: true, order };
}

/** Auto-arranges nodes cleanly left-to-right by stage column. */
export function tidyDagLayout(nodes: MLCanvasNode[]): MLCanvasNode[] {
  const cols: Record<NodeSpecMeta['category'], MLCanvasNode[]> = {
    data: [],
    prepare: [],
    train: [],
    eval: [],
    use: [],
  };
  for (const n of nodes) {
    cols[NODE_SPECS[n.kind].category].push(n);
  }
  const xStart = [20, 326, 632, 1178, 1178];
  const orderedKeys: NodeSpecMeta['category'][] = ['data', 'prepare', 'train', 'eval', 'use'];
  const next = new Map<string, { x: number; y: number }>();

  let evalBottomY = 76;
  orderedKeys.forEach((cat, ci) => {
    const group = cols[cat];
    let y = cat === 'use' ? evalBottomY : cat === 'train' ? 80 : 148;
    if (cat === 'eval') y = 76;
    for (const node of group) {
      const spec = NODE_SPECS[node.kind];
      next.set(node.id, { x: xStart[ci], y });
      y += spec.defaultH + 30;
    }
    if (cat === 'eval') evalBottomY = y;
  });

  // Shift train left if no prepare column exists
  if (cols.prepare.length === 0) {
    for (const n of cols.train) {
      const pos = next.get(n.id);
      if (pos) pos.x -= 140;
    }
  }

  return nodes.map((n) => {
    const pos = next.get(n.id);
    return pos ? { ...n, x: pos.x, y: pos.y } : n;
  });
}

export function getPortAnchor(
  node: MLCanvasNode,
  dir: 'in' | 'out',
  measured?: { w: number; h: number }
): { x: number; y: number } {
  const spec = NODE_SPECS[node.kind];
  const w = measured?.w ?? spec.defaultW;
  const h = measured?.h ?? spec.defaultH;
  return {
    x: dir === 'out' ? node.x + w : node.x,
    y: node.y + h / 2,
  };
}
