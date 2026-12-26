/**
 * src/engine/ml/class/docs/index.ts — Unified Lookup for All 102 Custom Beginner Docs
 */

import { SUPERVISED_DOCS } from './supervised';
import { UNSUPERVISED_DOCS } from './unsupervised';
import { SEMI_SELF_DOCS } from './semiSelf';
import { RL_DOCS } from './reinforcement';
import { DL_DOCS } from './deepLearning';
import type { MlAlgoDoc } from './types';

export const ALL_ALGO_DOCS: Record<string, MlAlgoDoc> = {
  ...SUPERVISED_DOCS,
  ...UNSUPERVISED_DOCS,
  ...SEMI_SELF_DOCS,
  ...RL_DOCS,
  ...DL_DOCS,
};

export function getAlgoDoc(id: string): MlAlgoDoc | undefined {
  return ALL_ALGO_DOCS[id];
}

export const METRIC_GUIDE: Record<string, { what: string; good: string }> = {
  MSE: { what: 'Average squared distance between actual and predicted values.', good: 'Closer to 0 is better (< 0.05 is very clean here).' },
  RMSE: { what: 'Square root of MSE — error in the same units as y.', good: 'Smaller is better; easy to read directly.' },
  MAE: { what: 'Average absolute gap between predictions and truth.', good: 'Robust to outliers; closer to 0 is better.' },
  'R²': { what: 'Share of pattern explained by the model.', good: '> 0.85 great · 0.6–0.85 decent · < 0.5 weak.' },
  'Avg σ': { what: 'Average uncertainty width (±σ) across the x range.', good: 'Tiny near data, wider in empty gaps (honest!).' },
  Obs: { what: 'Observed training points conditioned on so far.', good: 'More data pinches uncertainty tighter.' },
  Accuracy: { what: 'Percent of samples predicted with the right class.', good: 'Always compare vs. majority-class baseline!' },
  Acc: { what: 'Percent of samples predicted with the right class.', good: 'Higher is better (watch for overfitting!).' },
  Loss: { what: 'Training error objective being pushed downhill.', good: 'Smooth steady downward curve is healthy.' },
  Inertia: { what: 'Sum of squared distances from dots to cluster centers.', good: 'Drops sharply then bends flat at the best K.' },
  Silhouette: { what: 'Cluster tightness vs. separation (−1 to +1).', good: '> 0.50 crisp · 0.25–0.50 overlapping · < 0 weak.' },
  Cost: { what: 'Total distance from every dot to its real medoid.', good: 'Lower means tighter medoid grouping.' },
  Clusters: { what: 'Number of discovered active clusters.', good: 'Should reflect real natural groups.' },
  CorePts: { what: 'Dense points meeting minPts inside radius ε.', good: 'Anchors connected shapes cleanly.' },
  Noise: { what: 'Isolated points flagged as outliers (−1).', good: 'Expect a few red dots on outlier presets.' },
  ValidRules: { what: 'Rules passing both min support & confidence.', good: 'Check Lift > 1.0× to confirm real link.' },
  TopLift: { what: 'Boost over random chance co-occurrence.', good: '> 1.0× positive · 1.0× random · < 1.0× opposing.' },
  Reward: { what: 'Cumulative score earned in the latest episode.', good: 'Climbs upward toward +10 goal.' },
  StartV: { what: 'Expected future return standing at Start (S).', good: 'Turns clearly positive once path is learned.' },
  Eps: { what: 'Exploration chance of trying a random move.', good: 'Decays gently so good paths stabilize.' },
  InfoNCE: { what: 'Contrastive loss separating twins from strangers.', good: 'Drops smoothly as pairs align.' },
  Perplexity: { what: 'Uncertainty over next predicted word.', good: 'Lower means sharper confident prediction.' },
  ReconMSE: { what: 'Pixel gap comparing original vs. rebuilt image.', good: 'Closer to 0 means crisper reconstruction.' },
  Hop: { what: 'Message-passing rounds completed on graph.', good: '2–3 hops usually balances reach vs. clarity.' },
  BridgeG: { what: 'Feature value inside connecting bridge node G.', good: 'Near 0.0 shows balanced boundary.' },
};

export type { MlAlgoDoc, MlParamEffect } from './types';
