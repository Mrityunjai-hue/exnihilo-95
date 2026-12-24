/**
 * src/engine/ml/worker/MLWorkerClient.ts — Resilient Client for Off-Thread ML Worker
 *
 * Streams live epoch snapshots to the animated Neural Network canvas node
 * and falls back cleanly to in-process execution inside Node / Vitest.
 */

import type {
  DatasetSpecV1,
  EpochSnapshot,
  MLNodeConfig,
  MLNodeKind,
  RawDataset,
  SplitDataset,
  TrainedModelArtifact,
} from '../../../types/ml';
import { buildDatasetFromSpec } from '../generator/datasetBuilder';
import { prepareSplitDataset, type PrepareOptions } from '../core/preprocessor';
import { runModelTraining } from './runner';

export class MLWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    {
      resolve: (val: unknown) => void;
      reject: (err: unknown) => void;
      onEpoch?: (snap: EpochSnapshot) => void;
    }
  >();

  constructor() {
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      this.spawn();
    }
  }

  private spawn() {
    try {
      this.worker = new Worker(new URL('./ml.worker.ts', import.meta.url));
      this.worker.onmessage = (event: MessageEvent) => {
        const msg = event.data;
        if (!msg?.id) return;
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        if (msg.type === 'EPOCH') {
          entry.onEpoch?.(msg.epoch);
          return;
        }
        this.pending.delete(msg.id);
        if (msg.ok) entry.resolve(msg.payload);
        else entry.reject(new Error(msg.error || 'ML worker error'));
      };
      this.worker.onerror = () => {
        for (const [, p] of this.pending.entries()) p.reject(new Error('ML worker restarted after error.'));
        this.pending.clear();
        try { this.worker?.terminate(); } catch {}
        this.worker = null;
        this.spawn();
      };
    } catch {
      this.worker = null;
    }
  }

  public abortActive(): void {
    for (const [, p] of this.pending.entries()) p.reject(new Error('Training cancelled by user.'));
    this.pending.clear();
    if (this.worker) {
      try { this.worker.terminate(); } catch {}
      this.worker = null;
      this.spawn();
    }
  }

  public async generateDataset(spec: DatasetSpecV1): Promise<RawDataset> {
    if (!this.worker) return buildDatasetFromSpec(spec);
    return this.call<RawDataset>({ type: 'GENERATE', spec });
  }

  public async prepare(dataset: RawDataset, options: PrepareOptions): Promise<SplitDataset> {
    if (!this.worker) return prepareSplitDataset(dataset, options);
    return this.call<SplitDataset>({ type: 'PREPARE', dataset, options });
  }

  public async train(
    kind: MLNodeKind,
    dataset: RawDataset,
    prepOptions: PrepareOptions,
    config: MLNodeConfig,
    onEpoch?: (snap: EpochSnapshot) => void
  ): Promise<{ split: SplitDataset; artifact: TrainedModelArtifact }> {
    if (!this.worker) {
      const split = prepareSplitDataset(dataset, prepOptions);
      const artifact = await runModelTraining(kind, split, config, onEpoch);
      return { split, artifact };
    }
    return this.call<{ split: SplitDataset; artifact: TrainedModelArtifact }>(
      { type: 'TRAIN', kind, dataset, prepOptions, config },
      onEpoch
    );
  }

  private call<T>(payload: Record<string, unknown>, onEpoch?: (snap: EpochSnapshot) => void): Promise<T> {
    const id = `ml_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onEpoch });
      this.worker!.postMessage({ id, ...payload });
    });
  }
}

export const mlWorkerClient = new MLWorkerClient();
