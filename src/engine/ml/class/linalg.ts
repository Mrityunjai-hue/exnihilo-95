/**
 * src/engine/ml/class/linalg.ts — Tiny Zero-Dependency Linear Algebra & PRNG Helpers
 *
 * Pure deterministic math powering real Regression, Ridge/Lasso, LDA/QDA, PCA/SVD/ICA/Spectral,
 * Gaussian Process, SVM, GMM, Attention, Diffusion, and GNN labs in pure TypeScript.
 */

export function makeRng(seed = 42): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function randNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return s / xs.length;
}

export function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(dist2(ax, ay, bx, by));
}

export function sigmoid(z: number): number {
  const c = Math.max(-30, Math.min(30, z));
  return 1 / (1 + Math.exp(-c));
}

export function softmax(xs: number[]): number[] {
  if (xs.length === 0) return [];
  const m = Math.max(...xs);
  const ex = xs.map((v) => Math.exp(Math.max(-30, Math.min(30, v - m))));
  const s = ex.reduce((a, b) => a + b, 0) || 1;
  return ex.map((v) => v / s);
}

export function rbf(x1: number[], x2: number[], gamma: number): number {
  let d = 0;
  for (let i = 0; i < x1.length; i++) {
    const diff = x1[i] - x2[i];
    d += diff * diff;
  }
  return Math.exp(-gamma * d);
}

export function transpose(A: number[][]): number[][] {
  if (A.length === 0) return [];
  const m = A.length;
  const n = A[0].length;
  const out = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) out[j][i] = A[i][j];
  }
  return out;
}

export function matmul(A: number[][], B: number[][]): number[][] {
  const m = A.length;
  const k = A[0]?.length ?? 0;
  const n = B[0]?.length ?? 0;
  const out = Array.from({ length: m }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < m; i++) {
    for (let p = 0; p < k; p++) {
      const aip = A[i][p];
      for (let j = 0; j < n; j++) out[i][j] += aip * B[p][j];
    }
  }
  return out;
}

/** Gauss-Jordan linear solver A x = b with ridge damping fallback for numerical stability. */
export function solveLinearSystem(A: number[][], b: number[], ridge = 1e-6): number[] {
  const n = A.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [
    ...row.map((v, j) => (i === j ? v + ridge : v)),
    b[i] ?? 0,
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const piv = Math.abs(M[col][col]) < 1e-10 ? 1e-10 : M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

export function invertMatrix(A: number[][], ridge = 1e-6): number[][] {
  const n = A.length;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const e = new Array<number>(n).fill(0);
    e[j] = 1;
    cols.push(solveLinearSystem(A, e, ridge));
  }
  return transpose(cols);
}

/** Ridge OLS solver: (X^T X + lambda I)^-1 X^T y (keeps intercept unpenalized when skipFirst=true). */
export function fitRidge(X: number[][], y: number[], lambda = 0, skipFirst = true): number[] {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (n === 0 || p === 0) return [];
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = j; k < p; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
    if (!skipFirst || j > 0) XtX[j][j] += lambda;
  }
  return solveLinearSystem(XtX, Xty, 1e-8);
}

/** Symmetric matrix Jacobi eigendecomposition returning eigenvalues & eigenvectors sorted descending. */
export function jacobiEigen(S: number[][], maxIters = 60): { values: number[]; vectors: number[][] } {
  const n = S.length;
  const A = S.map((r) => [...r]);
  const V: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));

  for (let iter = 0; iter < maxIters; iter++) {
    let p = 0;
    let q = 1;
    let maxOff = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(A[i][j]) > maxOff) {
          maxOff = Math.abs(A[i][j]);
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-8) break;
    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    for (let i = 0; i < n; i++) {
      if (i === p || i === q) continue;
      const aip = A[i][p];
      const aiq = A[i][q];
      A[i][p] = A[p][i] = c * aip - s * aiq;
      A[i][q] = A[q][i] = s * aip + c * aiq;
    }
    A[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    A[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    A[p][q] = A[q][p] = 0;

    for (let i = 0; i < n; i++) {
      const vip = V[i][p];
      const viq = V[i][q];
      V[i][p] = c * vip - s * viq;
      V[i][q] = s * vip + c * viq;
    }
  }

  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
  const values = order.map((i) => A[i][i]);
  const vectors = order.map((j) => V.map((row) => row[j])); // each entry is an eigenvector
  return { values, vectors };
}

export function regressionMetrics(yTrue: number[], yPred: number[]): {
  mse: number; rmse: number; mae: number; r2: number; maxErr: number; bias: number;
} {
  const n = Math.max(1, yTrue.length);
  const my = mean(yTrue);
  let sse = 0;
  let sae = 0;
  let sst = 0;
  let maxErr = 0;
  let sumErr = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const err = yTrue[i] - yPred[i];
    const ae = Math.abs(err);
    sse += err * err;
    sae += ae;
    sumErr += err;
    if (ae > maxErr) maxErr = ae;
    sst += (yTrue[i] - my) * (yTrue[i] - my);
  }
  const mse = sse / n;
  return {
    mse,
    rmse: Math.sqrt(mse),
    mae: sae / n,
    r2: sst > 1e-9 ? 1 - sse / sst : 0,
    maxErr,
    bias: sumErr / n,
  };
}

export function classificationAccuracy(yTrue: number[], yPred: number[]): number {
  if (yTrue.length === 0) return 0;
  let ok = 0;
  for (let i = 0; i < yTrue.length; i++) if (yTrue[i] === yPred[i]) ok++;
  return ok / yTrue.length;
}

/** Real binary classification metrics computed strictly from ground truth and predicted probs. */
export function binaryClsMetrics(
  yTrue: number[],
  yPred: number[],
  yProb?: number[]
): Record<string, string | number> {
  const n = Math.max(1, yTrue.length);
  let tp = 0, fp = 0, fn = 0, tn = 0, bce = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const t = yTrue[i] === 1 ? 1 : 0;
    const p = yPred[i] === 1 ? 1 : 0;
    if (t === 1 && p === 1) tp++;
    else if (t === 0 && p === 1) fp++;
    else if (t === 1 && p === 0) fn++;
    else tn++;
    if (yProb) {
      const pr = Math.max(1e-6, Math.min(1 - 1e-6, yProb[i]));
      bce -= t * Math.log(pr) + (1 - t) * Math.log(1 - pr);
    }
  }
  const acc = (tp + tn) / n;
  const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
  const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;

  // Exact Wilcoxon-Mann-Whitney AUC-ROC from probabilities
  let auc = 0.5;
  if (yProb) {
    const pos = yProb.filter((_, i) => yTrue[i] === 1);
    const neg = yProb.filter((_, i) => yTrue[i] !== 1);
    if (pos.length > 0 && neg.length > 0) {
      let wins = 0;
      for (const sp of pos) {
        for (const sn of neg) {
          if (sp > sn) wins += 1;
          else if (sp === sn) wins += 0.5;
        }
      }
      auc = wins / (pos.length * neg.length);
    }
  }

  return {
    Accuracy: `${(acc * 100).toFixed(1)}%`,
    Precision: `${(prec * 100).toFixed(1)}%`,
    Recall: `${(rec * 100).toFixed(1)}%`,
    'F1 Score': `${(f1 * 100).toFixed(1)}%`,
    ...(yProb ? { 'AUC-ROC': auc.toFixed(3), 'Log-Loss': (bce / n).toFixed(3) } : {}),
    Errors: fp + fn,
    'TP/FP/FN/TN': `${tp}/${fp}/${fn}/${tn}`,
  };
}

export function silhouetteScore(pts: Array<{ x: number; y: number }>, labels: number[]): number {
  const n = pts.length;
  const clusters = Array.from(new Set(labels.filter((l) => l >= 0)));
  if (n < 4 || clusters.length < 2) return 0;
  let sum = 0;
  let counted = 0;
  for (let i = 0; i < n; i++) {
    const li = labels[i];
    if (li < 0) continue;
    let aSum = 0;
    let aCnt = 0;
    const bMap = new Map<number, { sum: number; cnt: number }>();
    for (let j = 0; j < n; j++) {
      if (i === j || labels[j] < 0) continue;
      const d = dist(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
      if (labels[j] === li) {
        aSum += d;
        aCnt++;
      } else {
        const entry = bMap.get(labels[j]) ?? { sum: 0, cnt: 0 };
        entry.sum += d;
        entry.cnt++;
        bMap.set(labels[j], entry);
      }
    }
    const a = aCnt > 0 ? aSum / aCnt : 0;
    let b = Infinity;
    for (const entry of bMap.values()) {
      const avg = entry.sum / Math.max(1, entry.cnt);
      if (avg < b) b = avg;
    }
    if (!Number.isFinite(b) || Math.max(a, b) < 1e-9) continue;
    sum += (b - a) / Math.max(a, b);
    counted++;
  }
  return counted > 0 ? sum / counted : 0;
}
