/**
 * ml_schema_predictor.ts — Lightweight Subword Vector Embedding & Semantic Schema Predictor
 *
 * Employs character 3-gram and 4-gram sparse embeddings with cosine similarity
 * across pre-computed cluster centroids to generalize unseen table names to their
 * most probable domain taxonomy without external dependencies.
 */

import { EXPANDED_DOMAIN_CATALOG, DomainColumnSpec } from './domain_catalog_data';

export interface MLPredictionResult {
  domainKey: string;
  confidence: number;
  columns: DomainColumnSpec[];
}

// Extract character n-grams (3-grams and 4-grams) from an input string
function vectorizeSubwords(text: string): Map<string, number> {
  const clean = `_${text.toLowerCase().trim()}_`;
  const vec = new Map<string, number>();

  for (let n of [3, 4]) {
    for (let i = 0; i <= clean.length - n; i++) {
      const gram = clean.substring(i, i + n);
      vec.set(gram, (vec.get(gram) || 0) + 1);
    }
  }

  // Normalize L2 vector norm
  let sumSq = 0;
  for (const val of vec.values()) {
    sumSq += val * val;
  }
  const norm = Math.sqrt(sumSq) || 1;
  for (const [gram, val] of vec.entries()) {
    vec.set(gram, val / norm);
  }

  return vec;
}

// Compute cosine similarity between two normalized sparse vectors
function cosineSimilarity(vecA: Map<string, number>, vecB: Map<string, number>): number {
  let dot = 0;
  for (const [gram, valA] of vecA.entries()) {
    const valB = vecB.get(gram);
    if (valB !== undefined) {
      dot += valA * valB;
    }
  }
  return dot;
}

// Compute Damerau-Levenshtein similarity in [0, 1] so single adjacent transpositions (e.g. invocie -> invoice) score high
function damerauSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase();
  const s2 = b.toLowerCase();
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0;
  const maxLen = Math.max(len1, len2);
  if (Math.abs(len1 - len2) > 3) return 0;

  const d: number[][] = Array.from({ length: len1 + 1 }, () => new Array<number>(len2 + 1).fill(0));
  for (let i = 0; i <= len1; i++) d[i][0] = i;
  for (let j = 0; j <= len2; j++) d[0][j] = j;

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s1[i - 1] === s2[j - 2] && s1[i - 2] === s2[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
    }
  }
  const dist = d[len1][len2];
  return dist <= 2 ? Math.max(0, 1 - dist / maxLen) : 0;
}

// Pre-computed per-alias vectors so typos match single domain names with high precision
const DOMAIN_ALIAS_VECTORS: Array<{ key: string; alias: string; vector: Map<string, number> }> =
  Object.entries(EXPANDED_DOMAIN_CATALOG).flatMap(([key, spec]) =>
    Array.from(new Set([key, ...spec.aliases])).map((alias) => ({
      key,
      alias,
      vector: vectorizeSubwords(alias),
    }))
  );

export function predictDomainWithML(tableName: string, threshold = 0.42): MLPredictionResult | null {
  const normalizedInput = tableName.toLowerCase().trim();
  const inputVec = vectorizeSubwords(normalizedInput);
  const strippedPrimary = normalizedInput
    .replace(/_(records|record|entries|entry|rows|row|items|item|data|info|details)$/, '');
  const primaryVec = strippedPrimary && strippedPrimary !== normalizedInput
    ? vectorizeSubwords(strippedPrimary)
    : null;
  const primaryTerm = strippedPrimary || normalizedInput;

  let bestMatch: { key: string; score: number } | null = null;

  for (const entry of DOMAIN_ALIAS_VECTORS) {
    let score = cosineSimilarity(inputVec, entry.vector);
    if (primaryVec) {
      const primaryScore = cosineSimilarity(primaryVec, entry.vector);
      if (primaryScore > score) score = primaryScore;
    }
    const typoSim = Math.max(
      primaryTerm.length >= 4 && entry.alias.length >= 4 ? damerauSimilarity(primaryTerm, entry.alias) : 0,
      normalizedInput.length >= 4 && entry.alias.length >= 4 ? damerauSimilarity(normalizedInput, entry.alias) : 0
    );
    if (typoSim > score) {
      score = typoSim;
    }
    if (!bestMatch || score > bestMatch.score) {
      bestMatch = { key: entry.key, score };
    }
  }

  if (bestMatch && bestMatch.score >= threshold) {
    const spec = EXPANDED_DOMAIN_CATALOG[bestMatch.key];
    if (spec) {
      return {
        domainKey: bestMatch.key,
        confidence: parseFloat(bestMatch.score.toFixed(3)),
        columns: spec.columns,
      };
    }
  }

  return null;
}

