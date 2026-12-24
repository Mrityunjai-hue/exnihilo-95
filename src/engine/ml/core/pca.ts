/**
 * src/engine/ml/core/pca.ts — Fast Power-Iteration 2D PCA Projection
 */

export function projectToPca2D(X: Float64Array[]): Array<{ x: number; y: number }> {
  const n = X.length;
  if (n === 0) return [];
  const d = X[0].length;
  if (d === 0) return X.map(() => ({ x: 0, y: 0 }));
  if (d === 1) return X.map((r) => ({ x: r[0], y: 0 }));

  // Mean center
  const mean = new Float64Array(d);
  for (const r of X) for (let j = 0; j < d; j++) mean[j] += r[j];
  for (let j = 0; j < d; j++) mean[j] /= n;

  // Covariance matrix (d x d)
  const cov: Float64Array[] = Array.from({ length: d }, () => new Float64Array(d));
  for (const r of X) {
    for (let a = 0; a < d; a++) {
      const da = r[a] - mean[a];
      for (let b = a; b < d; b++) {
        cov[a][b] += da * (r[b] - mean[b]);
      }
    }
  }
  for (let a = 0; a < d; a++) {
    for (let b = a; b < d; b++) {
      const v = cov[a][b] / Math.max(1, n - 1);
      cov[a][b] = v;
      cov[b][a] = v;
    }
  }

  const powerIter = (mat: Float64Array[], ortho?: Float64Array): Float64Array => {
    const v = new Float64Array(d);
    for (let j = 0; j < d; j++) v[j] = 0.5 + ((j * 17) % 11) / 11;
    for (let it = 0; it < 28; it++) {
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
    return v;
  };

  const pc1 = powerIter(cov);
  const pc2 = powerIter(cov, pc1);

  return X.map((r) => {
    let x = 0;
    let y = 0;
    for (let j = 0; j < d; j++) {
      const dj = r[j] - mean[j];
      x += dj * pc1[j];
      y += dj * pc2[j];
    }
    return { x, y };
  });
}
