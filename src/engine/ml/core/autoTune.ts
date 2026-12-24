/**
 * src/engine/ml/core/autoTune.ts — Data-Driven Hyperparameter Auto-Tuner
 *
 * Computes real, transparent, dataset-aware defaults for MLP, GBDT, Random Forest,
 * Decision Tree, Linear/Logistic, and K-Means based on sample count, feature count,
 * class imbalance, and modality (image vs tabular).
 */

import type { MLNodeKind, MLTaskKind } from '../../../types/ml';

export interface AutoTuneInput {
  mode: 'tabular' | 'image';
  task: MLTaskKind;
  modelKind: MLNodeKind;
  rowCount: number;
  featureCount: number;
  classCounts?: number[];
}

export interface AutoTuneResult {
  epochs: number;
  batchSize: number;
  learningRate: number;
  hiddenLayers: number[];
  activation: 'relu' | 'tanh' | 'sigmoid';
  l2Lambda: number;
  nTrees: number;
  maxDepth: number;
  kClusters: number;
  imbalanceRatio: number;
  reasons: string[];
}

export function autoTuneHyperparams(input: AutoTuneInput): AutoTuneResult {
  const n = Math.max(4, input.rowCount);
  const f = Math.max(1, input.featureCount);
  const reasons: string[] = [];

  // Measure class skew if provided
  const validCounts = (input.classCounts ?? []).filter((c) => c > 0);
  const minC = validCounts.length >= 2 ? Math.min(...validCounts) : n;
  const maxC = validCounts.length >= 2 ? Math.max(...validCounts) : n;
  const imbalanceRatio = minC > 0 ? maxC / minC : 1;

  if (imbalanceRatio >= 1.8) {
    reasons.push(`Class skew ${imbalanceRatio.toFixed(1)}:1 → balanced class weights enabled`);
  }

  const highDimSmallN = f >= Math.max(12, n * 0.45);
  let epochs = 50;
  let batchSize = 16;
  let learningRate = input.mode === 'image' ? 0.012 : 0.02;
  let hiddenLayers = [6, 4];
  let activation: 'relu' | 'tanh' | 'sigmoid' = 'relu';
  let l2Lambda = 0.002;
  let nTrees = 50;
  let maxDepth = 4;
  const kClusters = n >= 600 ? 4 : 3;

  // Scale batch size sensibly to actual training set size (~75% of rows)
  const estTrain = Math.max(4, Math.round(n * 0.75));
  if (estTrain <= 60) {
    batchSize = 16;
  } else if (estTrain <= 300) {
    batchSize = 16;
  } else if (estTrain <= 1200) {
    batchSize = 32;
  } else if (estTrain <= 5000) {
    batchSize = 64;
  } else {
    batchSize = 128;
  }

  if (input.modelKind === 'train_nn') {
    if (input.mode === 'image') {
      if (estTrain < 120) {
        epochs = 55;
        learningRate = 0.01;
        hiddenLayers = [6, 4];
        l2Lambda = 0.035;
        activation = 'tanh';
        reasons.push(`Small image set (~${n} imgs, ${f} feats) → L2=0.035 + tanh [6,4] curbs overconfidence`);
      } else {
        epochs = 65;
        learningRate = 0.008;
        hiddenLayers = [8, 6];
        l2Lambda = 0.012;
        activation = 'relu';
        reasons.push(`${n} images → [8,6] ReLU layers, batch ${batchSize}, L2=0.012`);
      }
    } else if (n < 400) {
      epochs = 65;
      learningRate = 0.018;
      hiddenLayers = [6, 4];
      l2Lambda = highDimSmallN ? 0.025 : 0.008;
      reasons.push(`Compact table (${n} rows) → 65 epochs, [6,4], lr 0.018`);
    } else if (n <= 3000) {
      epochs = 48;
      learningRate = 0.022;
      hiddenLayers = [8, 6];
      l2Lambda = 0.003;
      reasons.push(`${n.toLocaleString()} rows → [8,6] layers, batch ${batchSize}, lr 0.022`);
    } else {
      epochs = 35;
      learningRate = 0.025;
      hiddenLayers = [8, 6];
      l2Lambda = 0.0015;
      reasons.push(`Large table (${n.toLocaleString()} rows) → 35 epochs, batch ${batchSize}`);
    }
  } else if (input.modelKind === 'train_linear') {
    epochs = n < 200 ? 90 : 60;
    learningRate = input.mode === 'image' ? 0.08 : 0.05;
    l2Lambda = highDimSmallN ? 0.06 : 0.015;
    reasons.push(`Linear/Logistic tuned → ${epochs} epochs, L2=${l2Lambda}`);
  } else if (input.modelKind === 'train_gbdt') {
    nTrees = n < 400 ? 35 : n <= 3000 ? 60 : 80;
    maxDepth = n < 400 ? 2 : 3;
    learningRate = n < 400 ? 0.08 : 0.1;
    reasons.push(`GBDT tuned → ${nTrees} trees, depth ${maxDepth}, lr ${learningRate}`);
  } else if (input.modelKind === 'train_rf') {
    nTrees = n < 400 ? 25 : 45;
    maxDepth = n < 400 ? 4 : 5;
    reasons.push(`Random Forest tuned → ${nTrees} trees, depth ${maxDepth}`);
  } else if (input.modelKind === 'train_tree') {
    maxDepth = n < 300 ? 3 : n <= 2000 ? 4 : 5;
    reasons.push(`Decision Tree tuned → max depth ${maxDepth}`);
  } else if (input.modelKind === 'train_kmeans') {
    reasons.push(`Clustering starter → K=${kClusters} (check silhouette sweep Under the hood)`);
  }

  return {
    epochs,
    batchSize,
    learningRate,
    hiddenLayers,
    activation,
    l2Lambda,
    nTrees,
    maxDepth,
    kClusters,
    imbalanceRatio,
    reasons,
  };
}
