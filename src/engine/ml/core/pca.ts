/**
 * src/engine/ml/core/pca.ts — Fast Power-Iteration 2D PCA Projection w/ Transform Basis
 *
 * `fitPca2D(X)` returns the exact mean + pc1 + pc2 basis so high-dimensional centroids
 * and unseen live test inputs project honestly into the exact same 2D coordinate frame.
 */

export interface Pca2DModel {
  mean: Float64Array;
  pc1: Float64Array;
  pc2: Float64Array;
  varRatio1: number;
  varRatio2: number;
  points: Array<{ x: number; y: number }>;
  transform: (vec: ArrayLike<number>) => { x: number; y: number };
}

export function fitPca2D(X: Float64Array[]): Pca2DModel {
  const n = X.length;
  if (n === 0) {
    return {
      mean: new Float64Array(0),
      pc1: new Float64Array(0),
      pc2: new Float64Array(0),
      varRatio1: 0,
      varRatio2: 0,
      points: [],
      transform: () => ({ x: 0, y: 0 }),
    };
  }
  const d = X[0].length;
  if (d === 0) {
    return {
      mean: new Float64Array(0),
      pc1: new Float64Array(0),
      pc2: new Float64Array(0),
      varRatio1: 0,
      varRatio2: 0,
      points: X.map(() => ({ x: 0, y: 0 })),
      transform: () => ({ x: 0, y: 0 }),
    };
  }
  if (d === 1) {
    const mean = new Float64Array([X.reduce((s, r) => s + r[0], 0) / n]);
    const pc1 = new Float64Array([1]);
    const pc2 = new Float64Array([0]);
    const transform = (vec: ArrayLike<number>) => ({ x: (vec[0] ?? 0) - mean[0], y: 0 });
    return { mean, pc1, pc2, varRatio1: 1, varRatio2: 0, points: X.map(transform), transform };
  }

  // Mean center
  const mean = new Float64Array(d);
  for (const r of X) for (let j = 0; j < d; j++) mean[j] += r[j];
  for (let j = 0; j < d; j++) mean[j] /= n;

  // Covariance matrix (d x d)
  const cov: Float64Array[] = Array.from({ length: d }, () => new Float64Array(d));
  for (const r of X) {
    for (let a = 0; a < d; a++) {
      const da = r[a] - mean[a];
      for (let b = a; b < d; b++) cov[a][b] += da * (r[b] - mean[b]);
    }
  }
  let totalVar = 0;
  for (let a = 0; a < d; a++) {
    for (let b = a; b < d; b++) {
      const v = cov[a][b] / Math.max(1, n - 1);
      cov[a][b] = v;
      cov[b][a] = v;
    }
    totalVar += Math.max(0, cov[a][a]);
  }

  const powerIter = (mat: Float64Array[], ortho?: Float64Array): { vec: Float64Array; eig: number } => {
    const v = new Float64Array(d);
    for (let j = 0; j < d; j++) v[j] = 0.5 + ((j * 17) % 11) / 11;
    for (let it = 0; it < 32; it++) {
      const next = new Float64Array(d);
      for (let i = 0; i < d; i++) {
        let s = 0;
        for (let j = 0; j < d; j++) s += mat[i][j] * v[j];
        next[i] = s;
      }
      if (ortho) {
        let dot = 0;
        for (let j = 0; j < d; j++) dot += next[j] * ortho[j];
        for (let j = 0; j < d; j++) next[j] -= dot * ortho[j];
      }
      let norm = 0;
      for (let j = 0; j < d; j++) norm += next[j] * next[j];
      norm = Math.sqrt(norm) || 1;
      for (let j = 0; j < d; j++) v[j] = next[j] / norm;
    }
    // Rayleigh quotient for eigenvalue / explained variance
    let eig = 0;
    for (let i = 0; i < d; i++) {
      let mv = 0;
      for (let j = 0; j < d; j++) mv += mat[i][j] * v[j];
      eig += v[i] * mv;
    }
    return { vec: v, eig: Math.max(0, eig) };
  };

  const c1 = powerIter(cov);
  const c2 = powerIter(cov, c1.vec);
  const denom = Math.max(1e-9, totalVar);

  const transform = (vec: ArrayLike<number>) => {
    let x = 0;
    let y = 0;
    for (let j = 0; j < d; j++) {
      const dj = (vec[j] ?? 0) - mean[j];
      x += dj * c1.vec[j];
      y += dj * c2.vec[j];
    }
    return { x, y };
  };

  return {
    mean,
    pc1: c1.vec,
    pc2: c2.vec,
    varRatio1: Math.min(1, c1.eig / denom),
    varRatio2: Math.min(1, c2.eig / denom),
    points: X.map(transform),
    transform,
  };
}

export function projectToPca2D(X: Float64Array[]): Array<{ x: number; y: number }> {
  return fitPca2D(X).points;
}
