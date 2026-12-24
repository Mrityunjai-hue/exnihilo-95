/**
 * src/engine/ml/generator/distributions.ts — Deterministic Seeded Statistical Distributions
 *
 * Uses Mulberry32 PRNG so every generated dataset is 100% reproducible by seed.
 */

export type RngFn = () => number;

export function createSeededRng(seed: number | string): RngFn {
  let s = 0;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    s = (Math.floor(seed) ^ 0x9e3779b9) >>> 0;
  } else {
    const str = String(seed || '42');
    for (let i = 0; i < str.length; i++) {
      s = Math.imul(s ^ str.charCodeAt(i), 0x01000193) >>> 0;
    }
  }
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleUniform(rng: RngFn, min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + rng() * (hi - lo);
}

/** Box-Muller transform for true Gaussian values. */
export function sampleNormal(rng: RngFn, mean: number, std: number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * Math.max(1e-6, Math.abs(std));
}

/** Heavy-tailed skewed (80/20 Pareto-like) bounded distribution. */
export function samplePareto(rng: RngFn, min: number, max: number, alpha = 2.1): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const u = Math.max(1e-6, 1 - rng());
  const raw = Math.pow(u, -1 / alpha) - 1;
  const scaled = Math.min(1, raw / 4.2);
  return lo + scaled * (hi - lo);
}

/** Bimodal mixture of two distinct Gaussians. */
export function sampleBimodal(rng: RngFn, min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const span = Math.max(1e-6, hi - lo);
  const center = rng() < 0.5 ? lo + span * 0.28 : lo + span * 0.72;
  const val = sampleNormal(rng, center, span * 0.12);
  return Math.max(lo, Math.min(hi, val));
}

/** Weighted categorical pick (normalizes any positive weights automatically). */
export function sampleWeightedCategory(
  rng: RngFn,
  options: Array<{ value: string; weight: number }>
): string {
  if (!options.length) return 'Default';
  const total = options.reduce((s, o) => s + Math.max(0, o.weight || 0), 0);
  if (total <= 0) return options[0].value;
  let pick = rng() * total;
  for (const opt of options) {
    pick -= Math.max(0, opt.weight || 0);
    if (pick <= 0) return opt.value;
  }
  return options[options.length - 1].value;
}

export function clampFinite(v: number, min?: number, max?: number): number {
  if (!Number.isFinite(v)) return min ?? 0;
  let out = v;
  if (typeof min === 'number' && Number.isFinite(min)) out = Math.max(min, out);
  if (typeof max === 'number' && Number.isFinite(max)) out = Math.min(max, out);
  return out;
}
