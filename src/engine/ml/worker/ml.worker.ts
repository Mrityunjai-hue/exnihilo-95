/**
 * src/engine/ml/worker/ml.worker.ts — Dedicated Off-Thread ML & Dataset Worker
 */

import type { DatasetSpecV1, EpochSnapshot, MLNodeConfig, MLNodeKind, RawDataset } from '../../../types/ml';
import { buildDatasetFromSpec } from '../generator/datasetBuilder';
import { prepareSplitDataset, type PrepareOptions } from '../core/preprocessor';
import { runModelTraining } from './runner';

export type MLWorkerReq =
  | { id: string; type: 'GENERATE'; spec: DatasetSpecV1 }
  | { id: string; type: 'PREPARE'; dataset: RawDataset; options: PrepareOptions }
  | { id: string; type: 'TRAIN'; kind: MLNodeKind; dataset: RawDataset; prepOptions: PrepareOptions; config: MLNodeConfig };

self.onmessage = async (event: MessageEvent<MLWorkerReq>) => {
  const req = event.data;
  if (!req?.id) return;
  try {
    if (req.type === 'GENERATE') {
      const dataset = buildDatasetFromSpec(req.spec);
      self.postMessage({ id: req.id, ok: true, payload: dataset });
      return;
    }
    if (req.type === 'PREPARE') {
      const split = prepareSplitDataset(req.dataset, req.options);
      self.postMessage({ id: req.id, ok: true, payload: split });
      return;
    }
    if (req.type === 'TRAIN') {
      const split = prepareSplitDataset(req.dataset, req.prepOptions);
      const artifact = await runModelTraining(
        req.kind,
        split,
        req.config,
        (snap: EpochSnapshot) => {
          self.postMessage({ id: req.id, type: 'EPOCH', epoch: snap });
        },
        req.kind === 'train_nn' ? 75 : 0
      );
      self.postMessage({ id: req.id, ok: true, payload: { split, artifact } });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ML worker execution failed.';
    self.postMessage({ id: req.id, ok: false, error: message });
  }
};
