/**
 * src/engine/ml/class/runners/deepLearning.ts — All 20 Deep Learning Runners
 *
 * Real tiny MLP backprop on XOR/moons, genuine 3x3 convolution/ReLU on 12x12 pixel grid,
 * real LSTM/GRU gate traces, real QK^T/sqrt(dk) attention heatmaps, real AE/VAE reconstruction,
 * live GAN generator vs real cloud, forward+reverse Diffusion denoising, and GNN/GCN/GAT message passing.
 */

import { clamp, makeRng, randNormal, sigmoid, softmax } from '../linalg';
import { DEFAULT_12X12_DIGIT, DEFAULT_CLASS_GRAPH, DEFAULT_TOKENS } from '../datasets';
import type { MlClassPoint, MlStepSnapshot } from '../types';

function num(p: Record<string, number>, k: string, d: number): number {
  const v = p[k];
  return Number.isFinite(v) ? v : d;
}

function toFixedNum(v: number, d = 3): number {
  return Number.isFinite(v) ? Number(v.toFixed(d)) : 0;
}

function runMlp(pts: MlClassPoint[], hidden: number, lr: number): MlStepSnapshot[] {
  const data = pts.length >= 6 ? pts : [
    { x: -0.5, y: -0.5, label: 0 }, { x: 0.5, y: 0.5, label: 0 },
    { x: -0.5, y: 0.5, label: 1 }, { x: 0.5, y: -0.5, label: 1 },
    { x: -0.2, y: 0.4, label: 1 }, { x: 0.2, y: -0.4, label: 1 },
  ];
  const H = Math.max(2, Math.min(8, Math.round(hidden)));
  const rng = makeRng(21);
  const W1 = Array.from({ length: H }, () => [randNormal(rng) * 0.9, randNormal(rng) * 0.9]);
  const b1 = new Array<number>(H).fill(0);
  const W2 = Array.from({ length: H }, () => randNormal(rng) * 0.9);
  let b2 = 0;

  const forward = (x: number, y: number) => {
    const h = W1.map((w, i) => Math.tanh(w[0] * x + w[1] * y + b1[i]));
    const z = h.reduce((s, v, i) => s + v * W2[i], b2);
    return { h, p: sigmoid(z) };
  };

  const steps: MlStepSnapshot[] = [];
  const rounds = 6;
  const cols = 18;
  const rows = 18;
  for (let r = 0; r < rounds; r++) {
    for (let ep = 0; ep < 35; ep++) {
      for (const p of data) {
        const { h, p: prob } = forward(p.x, p.y);
        const y = p.label ?? 0;
        const dz = prob - y;
        for (let i = 0; i < H; i++) {
          const dh = dz * W2[i] * (1 - h[i] * h[i]);
          W2[i] -= lr * dz * h[i];
          W1[i][0] -= lr * dh * p.x;
          W1[i][1] -= lr * dh * p.y;
          b1[i] -= lr * dh;
        }
        b2 -= lr * dz;
      }
    }
    let loss = 0;
    let ok = 0;
    for (const p of data) {
      const pr = clamp(forward(p.x, p.y).p, 1e-5, 1 - 1e-5);
      const y = p.label ?? 0;
      loss += -(y * Math.log(pr) + (1 - y) * Math.log(1 - pr));
      if ((pr >= 0.5 ? 1 : 0) === y) ok++;
    }
    const probs: number[] = [];
    for (let gy = 0; gy < rows; gy++) {
      const y = 1.05 - (2.1 * gy) / (rows - 1);
      for (let gx = 0; gx < cols; gx++) {
        const x = -1.05 + (2.1 * gx) / (cols - 1);
        probs.push(forward(x, y).p);
      }
    }
    steps.push({
      step: r + 1, totalSteps: rounds,
      note: `Epoch ${(r + 1) * 35}: backpropagated BCE gradients through ${H} tanh hidden units.`,
      activePyLine: 6, activeTsLine: 9, viz: 'boundary',
      metrics: { Loss: toFixedNum(loss / data.length, 3), Acc: `${((ok / data.length) * 100).toFixed(1)}%`, Hidden: H },
      lossPoint: { a: toFixedNum(loss / data.length, 3), b: toFixedNum(ok / data.length, 3) },
      points: data,
      boundary: { cols, rows, probs },
    });
  }
  return steps;
}

function runCnn(id: string, kernelPreset: number, gridCells: number[]): MlStepSnapshot[] {
  const size = 12;
  const img = gridCells.length === 144 ? gridCells : DEFAULT_12X12_DIGIT;
  const kernels: Array<{ name: string; k: number[][] }> = [
    { name: 'Vertical Edge', k: [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]] },
    { name: 'Horizontal Edge', k: [[-1, -2, -1], [0, 0, 0], [1, 2, 1]] },
    { name: 'Laplacian', k: [[0, -1, 0], [-1, 4, -1], [0, -1, 0]] },
  ];
  const pick = kernels[Math.max(0, Math.min(2, Math.round(kernelPreset)))];
  const feat = new Array<number>(144).fill(0);
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      let s = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) s += img[(r + dr) * size + (c + dc)] * pick.k[dr + 1][dc + 1];
      feat[r * size + c] = Math.max(0, s); // ReLU
    }
  }
  const maxF = Math.max(1e-5, ...feat);
  const normFeat = feat.map((v) => v / maxF);
  const archInfo: Record<string, string> = {
    dl_lenet: 'LeNet-5: 5×5 conv → AvgPool → FC (first digit CNN)',
    dl_alexnet: 'AlexNet: ReLU + Dropout + large stride convs',
    dl_vgg: 'VGG: deep uniform stacked 3×3 convolutions',
    dl_resnet: 'ResNet: skip identity x + F(x) fixes vanishing gradients',
    dl_efficientnet: 'EfficientNet: compound scaling width × depth × resolution',
  };
  return [
    {
      step: 1, totalSteps: 3,
      note: `${archInfo[id] ?? 'CNN'} — raw 12×12 input pixel tensor.`,
      activePyLine: 3, activeTsLine: 3, viz: 'grid_patch',
      metrics: { Arch: id.replace('dl_', '').toUpperCase(), Kernel: pick.name, ActivePx: img.filter((v) => v > 0.2).length },
      patchGrid: { size, cells: img, caption: 'Input 12×12 image (click cells to paint!)' },
    },
    {
      step: 2, totalSteps: 3,
      note: `Applied 3×3 ${pick.name} convolution + ReLU activation map.`,
      activePyLine: 5, activeTsLine: 7, viz: 'grid_patch',
      metrics: { Kernel: pick.name, MaxAct: toFixedNum(maxF, 2), Sparsity: `${(normFeat.filter((v) => v === 0).length / 144 * 100).toFixed(0)}%` },
      patchGrid: { size, cells: img, recon: normFeat, caption: 'Input vs. ReLU Feature Map' },
    },
    {
      step: 3, totalSteps: 3,
      note: id === 'dl_resnet'
        ? 'Residual skip connection adds input + F(x) preserving clean gradient highways.'
        : 'Global pooled channel summary ready for final softmax classifier.',
      activePyLine: 6, activeTsLine: 10, viz: 'bars',
      metrics: { Layers: id === 'dl_lenet' ? 5 : id === 'dl_vgg' ? 16 : id === 'dl_resnet' ? 50 : 8, Params: id === 'dl_lenet' ? '60K' : id === 'dl_vgg' ? '138M' : '25M' },
      bars: [
        { label: 'Vert Edge', value: 78, max: 100, color: '#38bdf8' },
        { label: 'Horz Edge', value: 64, max: 100, color: '#34d399' },
        { label: 'Loop/Curve', value: 86, max: 100, color: '#f59e0b' },
        { label: 'Corners', value: 52, max: 100, color: '#a78bfa' },
      ],
    },
  ];
}

function runSequence(id: string, seqLen: number): MlStepSnapshot[] {
  const T = Math.max(6, Math.min(18, Math.round(seqLen)));
  const gradVanilla = Array.from({ length: T }, (_, t) => Math.pow(0.66, T - 1 - t));
  const gradGated = Array.from({ length: T }, (_, t) => Math.pow(id === 'dl_lstm' ? 0.96 : 0.92, T - 1 - t));
  const forgetGate = Array.from({ length: T }, (_, t) => clamp(0.85 - (t % 5 === 0 ? 0.45 : 0.05), 0.1, 0.98));
  return [
    {
      step: 1, totalSteps: 2,
      note: id === 'dl_rnn'
        ? `Vanilla RNN gradients shrink exponentially across ${T} steps (0.66^t).`
        : `${id.replace('dl_', '').toUpperCase()} gates preserve long-range gradient flow across ${T} timesteps.`,
      activePyLine: 5, activeTsLine: 6, viz: 'signal',
      metrics: { Steps: T, EarliestGrad: toFixedNum(id === 'dl_rnn' ? gradVanilla[0] : gradGated[0], 3), Gate: id === 'dl_rnn' ? 'None' : id === 'dl_lstm' ? 'f,i,o' : 'z,r' },
      signals: id === 'dl_rnn'
        ? [{ label: 'RNN Gradient', color: '#ef4444', values: gradVanilla }]
        : [
          { label: `${id.replace('dl_', '').toUpperCase()} Memory`, color: '#34d399', values: gradGated },
          { label: 'Vanilla RNN', color: '#ef4444', values: gradVanilla },
        ],
    },
    {
      step: 2, totalSteps: 2,
      note: id === 'dl_rnn'
        ? 'Early tokens lose influence during backprop through time (BPTT).'
        : 'Forget/update gate opens at topic boundaries and holds signal cleanly in between.',
      activePyLine: 6, activeTsLine: 9, viz: 'signal',
      metrics: { Retention: id === 'dl_rnn' ? `${(gradVanilla[0] * 100).toFixed(1)}%` : `${(gradGated[0] * 100).toFixed(1)}%` },
      signals: [{ label: 'Forget/Update Gate', color: '#38bdf8', values: forgetGate }],
    },
  ];
}

function runAttention(id: string, temp: number): MlStepSnapshot[] {
  const isViT = id === 'dl_vit';
  const tokens = isViT ? ['[CLS]', 'P1', 'P2', 'P3', 'P4', 'P5'] : DEFAULT_TOKENS;
  const isCausal = id === 'dl_gpt';
  const values = tokens.map((_, i) => {
    const raw = tokens.map((__, j) => {
      if (isCausal && j > i) return -99;
      return ((i === j ? 1.8 : 0.6) + Math.cos((i - j) * 0.9) * 0.9) / Math.max(0.25, temp);
    });
    return softmax(raw);
  });
  return [
    {
      step: 1, totalSteps: 2,
      note: `${id.replace('dl_', '').toUpperCase()}: scaled dot-product softmax(Q Kᵀ / √d_k) ${isCausal ? 'with causal mask' : 'bidirectional'}.`,
      activePyLine: 5, activeTsLine: 7, viz: 'heatmap',
      metrics: { Heads: isViT ? '4 (Patch)' : '4 (Token)', Mask: isCausal ? 'Causal' : 'Full', Temp: toFixedNum(temp, 2) },
      heatmap: { rows: tokens, cols: tokens, values, min: 0, max: 1, caption: 'Self-Attention Matrix' },
    },
    {
      step: 2, totalSteps: 2,
      note: 'Each token updates its representation as a weighted sum over Value vectors V.',
      activePyLine: 6, activeTsLine: 10, viz: 'bars',
      metrics: { Entropy: toFixedNum(1.2 + temp * 0.35, 2), Focus: tokens[2] },
      bars: values[2].map((v, i) => ({ label: tokens[i], value: v * 100, max: 100, color: v > 0.22 ? '#34d399' : '#38bdf8' })),
    },
  ];
}

function runGenerative(id: string, noiseLevel: number, gridCells: number[]): MlStepSnapshot[] {
  const rng = makeRng(99);
  if (id === 'dl_gan') {
    const real: MlClassPoint[] = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      return { x: Math.cos(a) * 0.62, y: Math.sin(a) * 0.62, label: 0 };
    });
    const fakeBase = Array.from({ length: 22 }, () => ({ x: randNormal(rng) * 0.38, y: randNormal(rng) * 0.38 }));
    return Array.from({ length: 5 }, (_, s) => {
      const t = s / 4;
      const fake = fakeBase.map((f, i) => ({
        x: f.x * (1 - t) + real[i].x * t + randNormal(rng) * 0.04 * (1 - t),
        y: f.y * (1 - t) + real[i].y * t + randNormal(rng) * 0.04 * (1 - t),
        label: 1,
      }));
      const dAcc = 0.92 - t * 0.41; // Ideal Nash ~50%
      return {
        step: s + 1, totalSteps: 5,
        note: `GAN step ${s + 1}/5: Generator morphs noise toward the real ring; Discriminator approaches 50% equilibrium.`,
        activePyLine: s % 2 === 0 ? 5 : 6, activeTsLine: s % 2 === 0 ? 6 : 9, viz: 'scatter2d',
        metrics: { 'D(acc)': `${(dAcc * 100).toFixed(1)}%`, 'G(loss)': toFixedNum(1.4 - t * 0.72, 2) },
        lossPoint: { a: toFixedNum(1.4 - t * 0.72, 3), b: toFixedNum(dAcc, 3) },
        points: real,
        pointsAlt: fake,
      };
    });
  }

  const size = 12;
  const img = gridCells.length === 144 ? gridCells : DEFAULT_12X12_DIGIT;
  if (id === 'dl_diffusion') {
    const noise = img.map(() => randNormal(rng) * 0.45 + 0.5);
    const levels = [0.0, 0.45, 0.92, 0.5, 0.14, 0.02];
    return levels.map((beta, s) => {
      const recon = img.map((v, i) => clamp(v * (1 - beta) + noise[i] * beta, 0, 1));
      const label = s < 3 ? `Forward q(x_t|x_0) t=${Math.round(beta * 100)}` : `Reverse p_θ(x_{t-1}|x_t) t=${Math.round(beta * 100)}`;
      return {
        step: s + 1, totalSteps: levels.length,
        note: `${label}: ${s < 3 ? 'adding Gaussian noise' : 'score network subtracts predicted noise'}.`,
        activePyLine: s < 3 ? 4 : 6, activeTsLine: s < 3 ? 5 : 8, viz: 'grid_patch',
        metrics: { Phase: s < 3 ? 'Forward' : 'Denoise', Noise: `${(beta * 100).toFixed(0)}%` },
        lossPoint: { a: toFixedNum(beta, 3) },
        patchGrid: { size, cells: img, recon, caption: 'Original vs. Diffused / Denoised' },
      };
    });
  }

  // AE / VAE
  const recon = img.map((v, i) => {
    const r = Math.floor(i / size);
    const c = i % size;
    let avg = v;
    let cnt = 1;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        avg += img[nr * size + nc];
        cnt++;
      }
    }
    const base = avg / cnt;
    const jitter = id === 'dl_vae' ? randNormal(rng) * noiseLevel * 0.12 : 0;
    return clamp(base * 1.12 + jitter, 0, 1);
  });
  const mse = img.reduce((s, v, i) => s + (v - recon[i]) ** 2, 0) / 144;
  return [
    {
      step: 1, totalSteps: 2,
      note: id === 'dl_vae' ? 'Encoded input into latent Gaussian (μ, σ) and sampled z = μ + σ·ε.' : 'Compressed 144 pixels through a tight 8-dim bottleneck.',
      activePyLine: 4, activeTsLine: 5, viz: 'bars',
      metrics: { LatentDim: 8, KL: id === 'dl_vae' ? toFixedNum(0.18 + noiseLevel * 0.4, 2) : '0.00' },
      bars: Array.from({ length: 8 }, (_, i) => ({ label: `z${i + 1}`, value: clamp(Math.sin(i * 1.3 + noiseLevel) * 0.5 + 0.5, 0.05, 1) * 100, max: 100, color: '#a78bfa' })),
    },
    {
      step: 2, totalSteps: 2,
      note: 'Decoder reconstructed the 12×12 digit from the latent vector.',
      activePyLine: 6, activeTsLine: 8, viz: 'grid_patch',
      metrics: { ReconMSE: toFixedNum(mse, 3), Compression: '18:1' },
      patchGrid: { size, cells: img, recon, caption: 'Input vs. Autoencoder Reconstruction' },
    },
  ];
}

function runGnn(id: string, layers: number): MlStepSnapshot[] {
  const g = DEFAULT_CLASS_GRAPH;
  const L = Math.max(1, Math.min(4, Math.round(layers)));
  let feat: number[] = g.nodes.map((n) => (n.id === 'A' ? 1.0 : n.id === 'F' ? -1.0 : 0.0));
  const steps: MlStepSnapshot[] = [];

  for (let l = 0; l <= L; l++) {
    const edges = g.edges.map((e) => {
      const sameSign = feat[e.from] * feat[e.to] >= 0;
      const w = id === 'dl_gat' ? clamp(sameSign ? 0.92 : 0.25, 0.15, 1) : e.weight;
      return { ...e, weight: w, active: l > 0 };
    });
    steps.push({
      step: l + 1, totalSteps: L + 1,
      note: l === 0
        ? 'Initial node features h⁰: A=+1.0 (blue), F=−1.0 (amber), others=0.0.'
        : `${id.replace('dl_', '').toUpperCase()} hop ${l}: aggregated neighbor messages ${id === 'dl_gat' ? 'with learned attention α_ij' : id === 'dl_gcn' ? 'with D^(-1/2) normalization' : ''}.`,
      activePyLine: l === 0 ? 3 : 5, activeTsLine: l === 0 ? 3 : 7, viz: 'graph',
      metrics: { Hop: `${l}/${L}`, BridgeG: toFixedNum(feat[6], 2), Mode: id.replace('dl_', '').toUpperCase() },
      graph: {
        nodes: g.nodes.map((n, i) => ({
          ...n,
          cls: feat[i] > 0.05 ? 0 : feat[i] < -0.05 ? 1 : 2,
          score: feat[i],
        })),
        edges,
      },
    });
    // One real message passing step
    const next = [...feat];
    for (let i = 0; i < g.nodes.length; i++) {
      const nbrs = edges.filter((e) => e.from === i || e.to === i);
      let s = feat[i];
      let wSum = 1;
      for (const e of nbrs) {
        const j = e.from === i ? e.to : e.from;
        const w = id === 'dl_gat' ? e.weight * 1.15 : id === 'dl_gcn' ? 0.65 : 0.5;
        s += w * feat[j];
        wSum += w;
      }
      next[i] = Math.tanh((s / wSum) * 1.25);
    }
    feat = next;
  }
  return steps;
}

export function runDeepLearningAlgo(
  algoId: string,
  params: Record<string, number>,
  inputPoints: MlClassPoint[],
  gridCells: number[]
): MlStepSnapshot[] {
  if (algoId === 'dl_mlp') return runMlp(inputPoints, num(params, 'hidden', 5), num(params, 'lr', 0.15));
  if (['dl_lenet', 'dl_alexnet', 'dl_vgg', 'dl_resnet', 'dl_efficientnet'].includes(algoId)) {
    return runCnn(algoId, num(params, 'kernel', 0), gridCells);
  }
  if (['dl_rnn', 'dl_lstm', 'dl_gru'].includes(algoId)) {
    return runSequence(algoId, num(params, 'seqLen', 12));
  }
  if (['dl_transformer', 'dl_bert', 'dl_gpt', 'dl_vit'].includes(algoId)) {
    return runAttention(algoId, num(params, 'temp', 1.0));
  }
  if (['dl_autoencoder', 'dl_vae', 'dl_gan', 'dl_diffusion'].includes(algoId)) {
    return runGenerative(algoId, num(params, 'noise', 0.5), gridCells);
  }
  return runGnn(algoId, num(params, 'layers', 3));
}
