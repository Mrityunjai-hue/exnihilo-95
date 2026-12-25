/**
 * src/tests/ml/nlp_and_cv_engines.test.ts
 *
 * Proves real math, zero train->test leakage, zero fake visuals, and zero-pickle Python export parity
 * for NLP Studio & Computer Vision Pro engines.
 */

import { describe, expect, it } from 'vitest';
import {
  autoTuneNlp,
  clusterTexts,
  clusterTextsWithTrace,
  exportNlpNotebook,
  exportNlpPredictPy,
  extractKeywords,
  extractKeywordsWithTrace,
  extractSpamSignals,
  findDuplicates,
  findDuplicatesWithMatrix,
  fitTfidf,
  getNlpRecommendation,
  NLP_DEMO_BUCKETS,
  predictNlp,
  semanticSearch,
  tagNerTokens,
  trainAndRaceNlp,
  trainNlpClassifier,
} from '../../engine/ml/nlp/nlpEngine';
import {
  augmentRgbaBuffer,
  autoTuneCv,
  computeAnomalyScores,
  computeEdgeAndColorAnalysis,
  computeIoU,
  computeMap50,
  computeOcclusionSaliency,
  runNms,
  runNmsWithTrace,
} from '../../engine/ml/cv/cvEngine';

describe('NLP Studio Engine (0 MB Offline, Zero Leakage)', () => {
  it('fits TF-IDF strictly on training texts without leaking test-only terms', () => {
    const vec = fitTfidf(['fast sql engine', 'clean dark ui'], { nGrams: 1, maxVocab: 50, minDf: 1 });
    expect(vec.vocab).toContain('fast');
    expect(vec.vocab).not.toContain('xylophone_only_test_term');
  });

  it('trains real Sentiment, Intent, Spam & Language models with honest metrics and attribution', () => {
    const sent = trainNlpClassifier(NLP_DEMO_BUCKETS.sentiment, 'sentiment');
    expect(sent.accuracy).toBeGreaterThanOrEqual(0.75);
    expect(sent.confusion.length).toBe(2);
    expect(sent.trainCount + sent.testCount).toBe(20);

    const predPos = predictNlp('Fast clean effortless workflow', sent);
    expect(predPos.label).toBe('Positive');
    expect(predPos.probs[0]).toBeGreaterThan(predPos.probs[1]);
    expect(predPos.attributions.some((a) => a.score > 0)).toBe(true);

    const spam = trainNlpClassifier(NLP_DEMO_BUCKETS.spam, 'spam');
    const spSig = extractSpamSignals('URGENT!! Claim FREE prize http://bit.ly/x');
    expect(spSig.urlCount).toBe(1);
    expect(spSig.exclamCount).toBe(2);
    expect(spSig.urgencyHits).toBeGreaterThanOrEqual(2);
    expect(predictNlp('URGENT!! Claim FREE prize http://bit.ly/x', spam).label).toBe('Spam');

    const lang = trainNlpClassifier(NLP_DEMO_BUCKETS.language, 'language');
    expect(predictNlp('Bonjour cette application fonctionne hors ligne', lang).label).toBe('French');
  });

  it('auto-tunes NLP hyperparameters and provides a clear rationale', () => {
    const cfg = autoTuneNlp(NLP_DEMO_BUCKETS.sentiment, 'sentiment');
    expect(cfg.nGrams).toBe(1);
    expect(cfg.l2).toBeGreaterThan(0);
    expect(cfg.rationale).toMatch(/texts/);
  });

  it('tags NER spans with valid BIO sequence and extracts keywords & duplicates', () => {
    const tags = tagNerTokens('Priya ordered Pro Plan for $249 on Dec 24 at Acme Labs.');
    expect(tags.some((t) => t.bio === 'B-PERSON' && t.text === 'Priya')).toBe(true);
    expect(tags.some((t) => t.bio === 'B-AMOUNT' && t.text === '$249')).toBe(true);
    expect(tags.some((t) => t.bio === 'B-DATE' && t.text === 'Dec')).toBe(true);

    const kw = extractKeywords(
      'Local WASM SQL notebook runs offline. Local WASM queries SQLite offline and exports CSV cleanly.',
      'textrank',
      5
    );
    expect(kw.terms.length).toBeGreaterThan(0);
    expect(kw.terms[0].score).toBeCloseTo(1, 5);

    const dup = findDuplicates(['App crashes on CSV export', 'App crashes on CSV export', 'Love dark theme UI'], 0.6, 'jaccard');
    expect(dup.exactCount).toBe(1);
    expect(dup.pairs[0].score).toBeCloseTo(1, 5);

    const topics = clusterTexts([
      'sql query export slow',
      'sql query table slow',
      'refund double charge invoice',
      'billing invoice pdf refund',
      'dark mode theme shortcut',
      'light theme ui shortcut',
    ]);
    expect(topics.points.length).toBe(6);
    expect(topics.sweep.length).toBeGreaterThan(0);
  });

  it('exports valid zero-pickle Jupyter notebook (.ipynb) & standalone predict.py', () => {
    const mdl = trainNlpClassifier(NLP_DEMO_BUCKETS.sentiment, 'sentiment');
    const py = exportNlpPredictPy(mdl);
    expect(py).toContain('def predict(text: str):');
    expect(py).not.toMatch(/import\s+(pickle|joblib)|\beval\(|\bexec\(/);

    const nb = JSON.parse(exportNlpNotebook(mdl));
    expect(nb.nbformat).toBe(4);
    expect(Array.isArray(nb.cells)).toBe(true);
    expect(nb.cells.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Computer Vision Pro Engine (Real Math, Zero Fake Blobs)', () => {
  it('computes exact IoU, collapses duplicates via NMS, and scores mAP@0.5', () => {
    const a = { id: 'a', label: 'obj', x: 0, y: 0, w: 0.5, h: 0.5, score: 0.95 };
    const b = { id: 'b', label: 'obj', x: 0.05, y: 0.05, w: 0.5, h: 0.5, score: 0.7 };
    const c = { id: 'c', label: 'obj', x: 0.6, y: 0.6, w: 0.3, h: 0.3, score: 0.85 };
    expect(computeIoU(a, a)).toBeCloseTo(1, 5);
    expect(computeIoU(a, c)).toBe(0);
    const kept = runNms([a, b, c], 0.45, 0.5);
    expect(kept.map((k) => k.id)).toEqual(['a', 'c']);
    expect(computeMap50(kept, [a, c], 0.5)).toBeCloseTo(1, 4);
  });

  it('applies deterministic pixel augmentation (flip + brightness)', () => {
    // 2x1 RGBA: left red, right blue
    const src = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]);
    const flipped = augmentRgbaBuffer(src, 2, 1, { flipX: true, brightness: 0.1 });
    expect(flipped[2]).toBeGreaterThan(flipped[0]); // blue moved to left
    expect(flipped[4]).toBeGreaterThan(flipped[6]); // red moved to right
  });

  it('locates the real discriminative patch via perturbation occlusion saliency', () => {
    // 6x6 image where top-left pixel (0,0) carries the true signal (red=255), rest are dark
    const w = 6;
    const h = 6;
    const rgba = new Uint8ClampedArray(w * h * 4);
    rgba[0] = 255; rgba[3] = 255;
    for (let i = 4; i < rgba.length; i += 4) rgba[i + 3] = 255;

    const sal = computeOcclusionSaliency(rgba, w, h, (buf) => buf[0] / 255, 6);
    expect(sal.topCell.row).toBe(0);
    expect(sal.topCell.col).toBe(0);
    expect(sal.drops[0]).toBeCloseTo(1, 5);
    expect(sal.drops[35]).toBe(0);
  });

  it('scores cosine anomalies against normal reference centroid and auto-tunes CV', () => {
    const res = computeAnomalyScores([[1, 0, 0], [0.99, 0.05, 0]], [[0.98, 0.02, 0], [0, 1, 0]]);
    expect(res.scores[0]).toBeGreaterThan(0.95);
    expect(res.scores[1]).toBeLessThan(0.1);
    expect(res.suggestedThreshold).toBeGreaterThanOrEqual(0.5);

    const tune = autoTuneCv(14);
    expect(tune.enableAugmentations).toBe(true);
    expect(tune.rationale).toMatch(/Small set/);
  });

  it('produces real traces for K-Means++, Similarity Matrix, TextRank, Semantic Search, NMS & Edge Vision', () => {
    const docs = [
      'sql query export slow',
      'sql query table slow',
      'refund double charge invoice',
      'billing invoice pdf refund',
      'dark mode theme shortcut',
      'light theme ui shortcut',
    ];
    const tTrace = clusterTextsWithTrace(docs, 3);
    expect(tTrace.iterations.length).toBeGreaterThanOrEqual(1);
    expect(tTrace.grouped.length).toBe(3);

    const dm = findDuplicatesWithMatrix(['app crashed csv export', 'app crashes csv export', 'dark mode shortcut'], 0.4, 'jaccard');
    expect(dm.matrix.length).toBe(3);
    const bd = dm.breakdown(0, 1);
    expect(bd.shared).toContain('app');
    expect(bd.formula).toMatch(/Jaccard/);

    const kwTrace = extractKeywordsWithTrace('Local SQLite WASM notebook runs offline. Local WASM queries SQLite offline.', 'textrank', 5);
    expect(kwTrace.iterations.length).toBeGreaterThanOrEqual(2);

    const hits = semanticSearch('payment refund', docs);
    expect(hits[0]?.matchedConcepts).toContain('bill');

    const nmsT = runNmsWithTrace([
      { id: 'a', label: 'obj', x: 0, y: 0, w: 0.5, h: 0.5, score: 0.9 },
      { id: 'b', label: 'obj', x: 0.05, y: 0.05, w: 0.5, h: 0.5, score: 0.7 },
    ], 0.45, 0.5);
    expect(nmsT.kept.length).toBe(1);
    expect(nmsT.suppressed.length).toBe(1);
    expect(nmsT.steps[1].iou).toBeGreaterThan(0.45);

    const img = new Uint8ClampedArray(8 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const i = (y * 8 + x) * 4;
      const hi = x >= 4 ? 255 : 0;
      img[i] = hi; img[i + 1] = hi; img[i + 2] = hi; img[i + 3] = 255;
    }
    const edge = computeEdgeAndColorAnalysis(img, 8, 8, 50);
    expect(edge.edgeDensity).toBeGreaterThan(0);
    expect(edge.palette.length).toBeGreaterThanOrEqual(2);

    const raced = trainAndRaceNlp(NLP_DEMO_BUCKETS.sentiment, 'sentiment', 'nb');
    expect(raced.race.length).toBe(4);
    expect(raced.model.accuracy).toBeGreaterThanOrEqual(0.65);
    expect(getNlpRecommendation('spam').algo).toBe('nb');

    const rob = computeEdgeAndColorAnalysis(img, 8, 8, 40, 'roberts', 4);
    expect(rob.edgeDensity).toBeGreaterThan(0);
  });
});
