/**
 * src/engine/ml/audio/audioFeatures.ts — Real Spectral Audio Feature Extractor
 *
 * Pure TypeScript Radix-2 FFT + 24 log-spaced Mel-like frequency bands extracted
 * across a 1-second audio window (works 100% locally in both browser & Tauri):
 *   - 24 band mean energies (captures tone/pitch signature)
 *   - 24 band peak energies (captures claps/clicks/consonants)
 *   - 24 band temporal std devs (captures modulation/envelope/rhythm)
 * Total: 72 normalized features feeding straight into ExNihilo's real ML Worker.
 */

import type { RawDataset } from '../../../types/ml';

export interface AudioSample {
  id: string;
  specUrl: string; // tiny visual spectrogram thumbnail dataURL
  features: number[];
}

export interface AudioClassBucket {
  id: string;
  name: string;
  enabled: boolean;
  locked?: boolean; // Background Noise default class cannot be deleted/disabled
  samples: AudioSample[];
}

export const AUDIO_BAND_COUNT = 24;
export const AUDIO_FEATURE_COUNT = 72; // 24 mean + 24 max + 24 std

/** In-place iterative Radix-2 Cooley-Tukey FFT. Length must be a power of 2. */
function fftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wLenR = Math.cos(ang);
    const wLenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      const half = len >> 1;
      for (let k = 0; k < half; k++) {
        const uR = re[i + k];
        const uI = im[i + k];
        const vR = re[i + k + half] * wr - im[i + k + half] * wi;
        const vI = re[i + k + half] * wi + im[i + k + half] * wr;
        re[i + k] = uR + vR;
        im[i + k] = uI + vI;
        re[i + k + half] = uR - vR;
        im[i + k + half] = uI - vI;
        const nextWr = wr * wLenR - wi * wLenI;
        wi = wr * wLenI + wi * wLenR;
        wr = nextWr;
      }
    }
  }
}

/** Computes a spectrogram matrix [frames][24 bands] in [0..1] from mono PCM samples. */
export function computeSpectrogramBands(
  pcm: Float32Array,
  sampleRate: number,
  fftSize = 512,
  hopSize = 256
): number[][] {
  const half = fftSize >> 1;
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  // Precompute Hann window
  const hann = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  // Precompute 24 log-spaced frequency band bin ranges (80 Hz -> min(7500 Hz, Nyquist))
  const fMin = 80;
  const fMax = Math.max(fMin * 2, Math.min(7500, sampleRate * 0.48));
  const hzPerBin = sampleRate / fftSize;
  const edges: number[] = [];
  for (let b = 0; b <= AUDIO_BAND_COUNT; b++) {
    const hz = fMin * Math.pow(fMax / fMin, b / AUDIO_BAND_COUNT);
    edges.push(Math.max(1, Math.min(half - 1, Math.round(hz / hzPerBin))));
  }

  const frames: number[][] = [];
  for (let start = 0; start + fftSize <= pcm.length; start += hopSize) {
    for (let i = 0; i < fftSize; i++) {
      re[i] = pcm[start + i] * hann[i];
      im[i] = 0;
    }
    fftRadix2(re, im);

    const bands = new Array<number>(AUDIO_BAND_COUNT);
    for (let b = 0; b < AUDIO_BAND_COUNT; b++) {
      const lo = edges[b];
      const hi = Math.max(lo + 1, edges[b + 1]);
      let magSum = 0;
      for (let k = lo; k < hi && k < half; k++) {
        magSum += Math.hypot(re[k], im[k]);
      }
      const avg = magSum / Math.max(1, hi - lo);
      // Log compression normalized cleanly to [0..1]
      const db = Math.log10(1 + avg * 1.6);
      bands[b] = Math.max(0, Math.min(1, db / 2.2));
    }
    frames.push(bands);
  }
  return frames;
}

/** Summarizes a spectrogram window into a deterministic 72-dim normalized feature vector. */
export function extractAudioFeaturesFromPcm(pcm: Float32Array, sampleRate = 16000): {
  features: number[];
  spectrogram: number[][];
} {
  const frames = computeSpectrogramBands(pcm, sampleRate, 512, Math.max(256, Math.floor(pcm.length / 40)));
  if (frames.length === 0) {
    return { features: new Array(AUDIO_FEATURE_COUNT).fill(0), spectrogram: [[0]] };
  }

  const mean = new Array<number>(AUDIO_BAND_COUNT).fill(0);
  const max = new Array<number>(AUDIO_BAND_COUNT).fill(0);
  for (const fr of frames) {
    for (let b = 0; b < AUDIO_BAND_COUNT; b++) {
      mean[b] += fr[b];
      if (fr[b] > max[b]) max[b] = fr[b];
    }
  }
  for (let b = 0; b < AUDIO_BAND_COUNT; b++) mean[b] /= frames.length;

  const std = new Array<number>(AUDIO_BAND_COUNT).fill(0);
  for (const fr of frames) {
    for (let b = 0; b < AUDIO_BAND_COUNT; b++) {
      const d = fr[b] - mean[b];
      std[b] += d * d;
    }
  }
  for (let b = 0; b < AUDIO_BAND_COUNT; b++) {
    std[b] = Math.min(1, Math.sqrt(std[b] / frames.length) * 2.5);
  }

  return { features: [...mean, ...max, ...std], spectrogram: frames };
}

/** Renders a crisp mini-spectrogram thumbnail dataURL matching Teachable Machine's blue/orange heat tiles. */
export function renderSpectrogramThumb(frames: number[][]): string {
  if (typeof document === 'undefined') return '';
  const W = 96;
  const H = 64;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#0c1b33';
  ctx.fillRect(0, 0, W, H);
  const fCount = Math.max(1, frames.length);
  const colW = W / fCount;
  const rowH = H / AUDIO_BAND_COUNT;

  for (let fi = 0; fi < frames.length; fi++) {
    const fr = frames[fi];
    for (let b = 0; b < AUDIO_BAND_COUNT; b++) {
      const v = Math.max(0, Math.min(1, fr[b] ?? 0));
      if (v < 0.04) continue;
      // Teachable Machine-style cool blue -> amber/orange spectral heat ramp
      const r = Math.round(v < 0.5 ? v * 80 : 40 + (v - 0.5) * 430);
      const g = Math.round(v < 0.5 ? 60 + v * 260 : 190 - (v - 0.5) * 140);
      const bl = Math.round(v < 0.5 ? 160 + v * 170 : 245 - (v - 0.5) * 420);
      ctx.fillStyle = `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, bl)})`;
      ctx.fillRect(fi * colW, H - (b + 1) * rowH, Math.ceil(colW), Math.ceil(rowH));
    }
  }
  return canvas.toDataURL('image/png');
}

/** Decodes an uploaded .wav/.mp3/.ogg/.m4a file into 1-second spectral samples. */
export async function decodeAudioFileToSamples(
  file: File,
  maxSamples = 20
): Promise<Array<{ specUrl: string; features: number[] }>> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error('Web Audio API unavailable in this browser.');
  const ctx = new Ctx();
  try {
    const buf = await file.arrayBuffer();
    const audio = await ctx.decodeAudioData(buf);
    const ch0 = audio.getChannelData(0);
    const sr = audio.sampleRate;
    const winLen = Math.min(ch0.length, sr); // 1 second window
    if (winLen < 1024) throw new Error('Audio clip is too short.');

    const hop = Math.max(512, Math.floor(winLen * 0.75));
    const out: Array<{ specUrl: string; features: number[] }> = [];
    for (let pos = 0; pos + winLen <= ch0.length && out.length < maxSamples; pos += hop) {
      const slice = ch0.subarray(pos, pos + winLen);
      const { features, spectrogram } = extractAudioFeaturesFromPcm(slice, sr);
      out.push({ specUrl: renderSpectrogramThumb(spectrogram), features });
    }
    if (out.length === 0) {
      const { features, spectrogram } = extractAudioFeaturesFromPcm(ch0, sr);
      out.push({ specUrl: renderSpectrogramThumb(spectrogram), features });
    }
    return out;
  } finally {
    void ctx.close().catch(() => {});
  }
}

export function buildDatasetFromAudioClasses(classes: AudioClassBucket[]): RawDataset {
  const columns = [
    ...Array.from({ length: AUDIO_FEATURE_COUNT }, (_, i) => `aud_${i}`),
    'sound_class',
  ];
  const rows: Array<Array<string | number | boolean | null>> = [];
  for (const cls of classes) {
    if (!cls.enabled) continue;
    for (const s of cls.samples) {
      if (s.features.length !== AUDIO_FEATURE_COUNT) continue;
      rows.push([...s.features, cls.name]);
    }
  }
  return { name: 'audio_classes', source: 'csv', columns, rows, seed: 42 };
}

/** Human-readable band names for Audio Feature Importance in Under the hood. */
export function humanizeAudioFeatureName(name: string): string {
  const m = name.match(/^aud_(\d+)$/);
  if (!m) return name;
  const idx = Number(m[1]);
  const band = idx % AUDIO_BAND_COUNT;
  const region = band < 6 ? 'Bass' : band < 12 ? 'Low-Mid' : band < 18 ? 'Mid Voice' : 'Treble';
  const stat = idx < 24 ? 'Mean' : idx < 48 ? 'Peak' : 'Envelope';
  return `${region} ${stat}`;
}
