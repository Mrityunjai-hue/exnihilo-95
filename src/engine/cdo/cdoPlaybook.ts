/**
 * src/engine/cdo/cdoPlaybook.ts — Offline BM25/TF-IDF Troubleshooting Playbook Index
 *
 * Zero download, zero API key, <5ms lookup. Powers the Playbook tab inside
 * the CDO Inspector (structured cards, NOT a chatbot conversation).
 */

import type { CdoPlaybookCard, CdoSurface } from './cdoTypes';

export const CDO_PLAYBOOK_CARDS: CdoPlaybookCard[] = [
  // ── SQL Traps & Dialects ──────────────────────────────────────────────────
  {
    id: 'sql_where_agg',
    surface: 'sql',
    title: 'WHERE cannot filter aggregate functions',
    tags: ['where', 'having', 'avg', 'sum', 'count', 'min', 'max', 'group by', 'aggregate', 'misuse'],
    summary: 'WHERE runs before grouping. Move AVG(), SUM(), COUNT(), MIN(), or MAX() filters into HAVING after GROUP BY.',
    check: 'Confirm every non-aggregated SELECT column appears in GROUP BY.',
    diff: { before: 'WHERE AVG(ticket_price) > 400', after: 'HAVING AVG(ticket_price) > 400' },
  },
  {
    id: 'sql_null_eq',
    surface: 'sql',
    title: 'Comparing against NULL with = or != always returns empty',
    tags: ['null', 'is null', 'is not null', 'empty', 'zero rows', 'missing', 'equality'],
    summary: 'In SQL three-valued logic, NULL = NULL evaluates to UNKNOWN (falsy). Use IS NULL or IS NOT NULL.',
    check: 'Check nullable foreign keys or optional columns before trusting 0 rows.',
    diff: { before: 'WHERE deleted_at = NULL', after: 'WHERE deleted_at IS NULL' },
  },
  {
    id: 'sql_join_no_on',
    surface: 'sql',
    title: 'JOIN without ON causes Cartesian row explosion',
    tags: ['join', 'cross join', 'on', 'duplicate rows', 'slow', 'explosion', 'multiply'],
    summary: 'Joining two tables without a matching ON or USING condition multiplies every row in A by every row in B.',
    check: 'Verify the JOIN key cardinality (1:1, 1:N, or accidental N:M).',
  },
  {
    id: 'sql_left_join_where',
    surface: 'sql',
    title: 'WHERE filter on right table silently turns LEFT JOIN into INNER JOIN',
    tags: ['left join', 'missing rows', 'where', 'null', 'inner join', 'outer'],
    summary: 'Filtering a right-table column in WHERE drops the NULL-extended rows LEFT JOIN tried to preserve.',
    check: 'Move right-table predicates into the ON clause or wrap with OR right.col IS NULL.',
  },
  {
    id: 'sql_select_star',
    surface: 'sql',
    title: 'SELECT * without LIMIT slows large tables',
    tags: ['select *', 'limit', 'top', 'performance', 'slow', 'scan', 'large table'],
    summary: 'Pulling every column and row increases transfer and memory cost on real databases.',
    check: 'List only the columns you need and bound previews with LIMIT / TOP.',
    diff: { before: 'SELECT * FROM orders;', after: 'SELECT * FROM orders LIMIT 50;' },
  },
  {
    id: 'sql_dialect_top',
    surface: 'sql',
    title: 'TOP (n) is T-SQL syntax — use LIMIT in PG / MySQL / SQLite',
    tags: ['top', 'limit', 'tsql', 'ssms', 'postgresql', 'mysql', 'sqlite', 'syntax error'],
    summary: 'Switch dialect picker to SQL Server (T-SQL) or replace TOP n with trailing LIMIT n.',
    check: 'Verify active dialect pill in the bottom status bar matches your query.',
    diff: { before: 'SELECT TOP 10 * FROM flights;', after: 'SELECT * FROM flights LIMIT 10;' },
  },
  {
    id: 'sql_dialect_ilike',
    surface: 'sql',
    title: 'ILIKE is PostgreSQL syntax — use LOWER() LIKE in SQLite/MySQL',
    tags: ['ilike', 'like', 'case insensitive', 'sqlite', 'postgresql', 'syntax'],
    summary: 'SQLite treats ASCII LIKE as case-insensitive by default; for portable behavior use LOWER(col) LIKE LOWER(...).',
    check: 'Check whether your query expects case-sensitive matching for accented characters.',
  },
  {
    id: 'sql_full_scan',
    surface: 'sql',
    title: 'Full table SCAN without index',
    tags: ['scan', 'explain', 'index', 'slow', 'temp b-tree', 'order by', 'performance'],
    summary: 'SQLite scanned every row linearly instead of seeking an index, or built a temp B-tree for sorting.',
    check: 'Consider indexing high-selectivity WHERE, JOIN, or ORDER BY columns.',
  },
  {
    id: 'sql_distinct_dups',
    surface: 'sql',
    title: 'Duplicate rows inflated SUM() or COUNT() after JOIN',
    tags: ['duplicate', 'distinct', 'sum', 'count', 'inflated', 'wrong numbers', 'join'],
    summary: 'A 1-to-many JOIN duplicates parent columns on each child match, inflating aggregates.',
    check: 'Aggregate the child table in a CTE first before joining back to the parent.',
  },
  {
    id: 'sql_typo_ident',
    surface: 'sql',
    title: 'No such table or column (likely typo or missing alias)',
    tags: ['no such table', 'no such column', 'not found', 'typo', 'alias', 'syntax'],
    summary: 'Compare the identifier spelling against Explorer tables and confirm aliases defined in FROM match SELECT.',
    check: 'Once a table is aliased (FROM orders o), reference o.col instead of orders.col.',
  },
  {
    id: 'sql_divide_zero',
    surface: 'sql',
    title: 'Integer division truncates decimals or divides by zero',
    tags: ['division', 'zero', 'integer', 'decimal', 'percent', 'ratio', 'nullif'],
    summary: 'In SQLite/PG, 1 / 2 returns 0. Cast one side to REAL/FLOAT and guard denominators with NULLIF(den, 0).',
    check: 'Confirm numerator * 1.0 / NULLIF(denominator, 0) for accurate percentages.',
  },
  // ── Notebook ──────────────────────────────────────────────────────────────
  {
    id: 'nb_stale_cell',
    surface: 'notebook',
    title: 'Stale downstream notebook cell after schema/data change',
    tags: ['notebook', 'cell', 'stale', 'order', 'dropped', 'table not found', 'rerun'],
    summary: 'An earlier cell mutated or dropped a table that a later cell still depends on.',
    check: 'Re-run cells top-to-bottom from the cell that creates or modifies the table.',
  },
  // ── ML Studio (Tabular / Image / Audio / Pose) ────────────────────────────
  {
    id: 'ml_duplicate_burst',
    surface: 'ml',
    title: 'Near-duplicate bursts inflate validation & test accuracy',
    tags: ['duplicate', 'burst', '100%', 'accuracy', 'leakage', 'webcam', 'dhash', 'overfitting'],
    summary: 'Holding the webcam button captures near-identical frames. ExNihilo groups them by dHash64 before splitting so splits stay honest.',
    check: 'Record from varied angles, distances, lighting, and backgrounds.',
  },
  {
    id: 'ml_overfit_gap',
    surface: 'ml',
    title: 'Large train vs validation gap (overfitting)',
    tags: ['overfit', 'overfitting', 'gap', 'train', 'val', 'loss', 'memorize', 'generalize'],
    summary: 'The model memorized training examples instead of general patterns (train accuracy much higher than val/test).',
    check: 'Click Auto-Tune, add more varied samples, increase L2 regularization, or shrink hidden layers.',
  },
  {
    id: 'ml_target_leakage',
    surface: 'ml',
    title: 'Suspicious 100% tabular accuracy (target leakage / ID column)',
    tags: ['leakage', '100%', 'id', 'tabular', 'suspicious', 'feature importance', 'perfect'],
    summary: 'An identifier, timestamp, or derived column directly encodes the target label.',
    check: 'Exclude IDs/codes/post-outcome columns in Split & Prep before retraining.',
  },
  {
    id: 'ml_imbalance',
    surface: 'ml',
    title: 'Severe class imbalance biases predictions to majority class',
    tags: ['imbalance', 'class', 'majority', 'minority', 'skew', 'f1', 'recall', 'baseline'],
    summary: 'When one class dominates, predicting it every time looks accurate but fails on the minority class.',
    check: 'Compare Accuracy against Majority Baseline and inspect Macro F1 & Per-Class Recall.',
  },
  {
    id: 'ml_tiny_test',
    surface: 'ml',
    title: 'Tiny held-out test split (<8 unique groups)',
    tags: ['tiny', 'small', 'test', 'split', 'groups', 'n/a', 'swing', 'variance'],
    summary: 'With only a handful of unique test examples, a single mistake swings Accuracy by 15–50%.',
    check: 'Collect at least 15–20 varied examples per class before trusting test %.',
  },
  {
    id: 'ml_bg_bias',
    surface: 'ml',
    title: 'Background-biased image model (wall/lighting shortcut)',
    tags: ['background', 'wall', 'bottle', 'phone', 'saliency', 'occlusion', 'center focus', 'mobilenet'],
    summary: 'If all photos of Class A share one room/background, the model learns the background instead of the object.',
    check: 'Enable Center-Focus Crop, run Explain Frame (Saliency), and switch to MobileNetV3.',
  },
  {
    id: 'ml_blurry_samples',
    surface: 'ml',
    title: 'Blurry samples detected (low Laplacian sharpness)',
    tags: ['blur', 'blurry', 'sharpness', 'laplacian', 'camera', 'focus', 'fuzzy'],
    summary: 'Motion-blurred frames degrade edge and semantic embeddings.',
    check: 'Remove amber-dot thumbnails and hold steady in brighter light while recording.',
  },
  {
    id: 'ml_dual_objects',
    surface: 'ml',
    title: 'Model misclassifies when two objects appear together',
    tags: ['both', 'two objects', 'multi-label', 'sigmoid', 'softmax', 'dual', 'combined'],
    summary: 'Single-label Softmax forces probabilities to sum to 100%, so it cannot output high scores for both objects.',
    check: 'Switch Prediction Mode to Multi-Label (Both Objects) and retrain.',
  },
  // ── CV Lab (6 Tools) ──────────────────────────────────────────────────────
  {
    id: 'cv_bbox_zero_kept',
    surface: 'cv',
    title: 'BBox NMS kept 0 boxes (confidence cutoff too high)',
    tags: ['bbox', 'nms', '0 boxes', 'cutoff', 'threshold', 'iou', 'detect', 'efficientdet'],
    summary: 'All candidate boxes fell below the Confidence Cutoff slider.',
    check: 'Lower Confidence Cutoff (e.g., 0.20) or switch to Soft-NMS to preserve overlapping detections.',
  },
  {
    id: 'cv_bbox_no_gt',
    surface: 'cv',
    title: 'mAP@0.5 shows N/A without Ground Truth (GT) boxes',
    tags: ['map', 'ground truth', 'gt', 'ap', 'pr curve', 'bbox', 'n/a'],
    summary: 'Precision-Recall and mAP@0.5 require at least one GT box to measure detection overlap.',
    check: 'Check "Draw as Ground Truth (GT)" and draw true object bounds, or load Sample Scene.',
  },
  {
    id: 'cv_defect_fa',
    surface: 'cv',
    title: 'High false-alarm rate on Normal references',
    tags: ['defect', 'anomaly', 'false alarm', 'cutoff', 'loo', 'sigma', 'pass', 'borderline'],
    summary: 'Your sensitivity multiplier (μ − Nσ) is too tight for natural variation in Good photos.',
    check: 'Raise Sensitivity toward 2.5σ–3.0σ or add more varied Normal lighting/angle samples.',
  },
  {
    id: 'cv_edges_flat',
    surface: 'cv',
    title: 'Edge map looks empty (threshold too high or flat image)',
    tags: ['edges', 'scharr', 'sobel', 'roberts', 'histogram', 'flat', 'threshold', 'blur'],
    summary: 'High edge threshold suppresses subtle gradients on smooth or low-contrast images.',
    check: 'Lower Edge Threshold below 0.15 and toggle Log scale in the Gradient Density Curve.',
  },
  {
    id: 'cv_ocr_low_conf',
    surface: 'cv',
    title: 'Low OCR confidence (<65%) on receipt or document',
    tags: ['ocr', 'tesseract', 'confidence', 'receipt', 'garbled', 'wrong text', 'sqlite'],
    summary: 'Skewed angles, shadows, or small fonts reduce Tesseract.js v5 character recognition accuracy.',
    check: 'Retake closer with flat bright lighting before clicking Send Table → SQLite.',
  },
  {
    id: 'cv_seg_collapse',
    surface: 'cv',
    title: 'Segmentation mask is all foreground or all background',
    tags: ['cutout', 'mask', 'segment', 'selfie', 'transparent', '0%', '100%', 'threshold'],
    summary: 'Selfie Segmenter works best on clearly lit human/portrait silhouettes.',
    check: 'Adjust Threshold toward 0.50 and verify a subject is clearly framed in view.',
  },
  {
    id: 'cv_splat_fallback',
    surface: 'cv',
    title: '3D Splat Viewer using Canvas2D fallback (WebGL2 unavailable)',
    tags: ['splat', '3d', 'webgl', 'webgl2', 'black canvas', 'gpu', 'fallback', 'orbit'],
    summary: 'Hardware WebGL2 context is unavailable or lost, so ExNihilo automatically falls back to crisp Canvas2D rendering.',
    check: 'Keep splat counts reasonable or enable hardware acceleration in browser settings.',
  },
  // ── NLP Studio ────────────────────────────────────────────────────────────
  {
    id: 'nlp_unseen_vocab',
    surface: 'nlp',
    title: 'Unseen Vocabulary (OOD) — model safely abstained',
    tags: ['unseen', 'vocab', 'oov', 'unknown', 'nlp', '50%', 'xyzzy', 'tokens'],
    summary: 'None of the input tokens appeared in training data, so the classifier refuses to guess randomly.',
    check: 'Add examples covering those words or switch to Char N-gram (2–4) for typo resilience.',
  },
  {
    id: 'nlp_closed_form',
    surface: 'nlp',
    title: 'No epoch loss curve for Naive Bayes or Nearest Centroid',
    tags: ['loss', 'epoch', 'naive bayes', 'centroid', 'closed-form', 'curve', 'nlp'],
    summary: 'NB and Nearest Centroid solve analytically in a single pass with no iterative epochs.',
    check: 'Switch Algorithm to Softmax Logistic, Linear SVM, or Char N-gram to view smooth epoch loss.',
  },
  {
    id: 'nlp_sql_bridge_labels',
    surface: 'nlp',
    title: 'SQL → NLP Bridge needs at least 2 distinct label values',
    tags: ['sql bridge', 'nlp', 'import', 'labels', 'columns', 'sqlite'],
    summary: 'Supervised classification requires examples from two or more different target categories.',
    check: 'Verify the chosen Label Column is categorical (not a unique ID or constant value).',
  },
  // ── Runtime / CDN / Permissions ───────────────────────────────────────────
  {
    id: 'rt_cdn_blocked',
    surface: 'runtime',
    title: 'Optional CDN model download blocked or offline',
    tags: ['cdn', 'offline', 'fetch', 'cors', 'jsdelivr', 'googleapis', 'tesseract', 'mediapipe', 'efficientdet', 'network'],
    summary: 'Browser/proxy blocked cdn.jsdelivr.net or storage.googleapis.com. Core SQL, Tabular ML, and 72-dim baselines remain 100% offline.',
    check: 'Check internet/firewall access, or switch Image/Defect backbone to Offline 72-dim Baseline.',
  },
  {
    id: 'rt_cam_denied',
    surface: 'runtime',
    title: 'Camera or Microphone permission denied',
    tags: ['webcam', 'camera', 'mic', 'microphone', 'permission', 'notallowederror', 'blocked'],
    summary: 'OS or browser blocked media capture for this origin.',
    check: 'Allow Camera/Mic in site permissions, or use Upload Image / File mode instead.',
  },
];

function tokenizePlaybook(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export interface PlaybookMatch {
  card: CdoPlaybookCard;
  score: number; // normalized 0..100
}

/**
 * Pure offline BM25-inspired ranked lookup over curated playbook cards.
 * Returns top `limit` structured cards in <5ms with zero API calls.
 */
export function searchCdoPlaybook(
  query: string,
  surfaceFilter?: CdoSurface | 'all',
  limit = 4
): PlaybookMatch[] {
  const pool =
    surfaceFilter && surfaceFilter !== 'all'
      ? CDO_PLAYBOOK_CARDS.filter((c) => c.surface === surfaceFilter)
      : CDO_PLAYBOOK_CARDS;

  const qTokens = Array.from(new Set(tokenizePlaybook(query)));
  if (qTokens.length === 0) {
    return pool.slice(0, limit).map((card) => ({ card, score: 100 }));
  }

  // Document frequencies for IDF weighting
  const N = CDO_PLAYBOOK_CARDS.length;
  const docs = pool.map((card) => {
    const titleT = tokenizePlaybook(card.title);
    const tagT = tokenizePlaybook(card.tags.join(' '));
    const bodyT = tokenizePlaybook(`${card.summary} ${card.check}`);
    const all = [...titleT, ...tagT, ...bodyT];
    return { card, titleSet: new Set(titleT), tagSet: new Set(tagT), freq: countMap(all), len: Math.max(1, all.length) };
  });
  const avgLen = docs.reduce((a, d) => a + d.len, 0) / Math.max(1, docs.length);
  const df = new Map<string, number>();
  for (const t of qTokens) {
    df.set(
      t,
      CDO_PLAYBOOK_CARDS.filter((c) =>
        `${c.title} ${c.tags.join(' ')} ${c.summary} ${c.check}`.toLowerCase().includes(t)
      ).length
    );
  }

  const k1 = 1.4;
  const b = 0.72;
  const scored: Array<{ card: CdoPlaybookCard; raw: number }> = [];

  for (const d of docs) {
    let raw = 0;
    for (const qt of qTokens) {
      const nq = df.get(qt) ?? 0;
      const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
      const tf = d.freq.get(qt) ?? 0;
      if (tf > 0) {
        const bm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (d.len / avgLen)));
        raw += idf * bm;
      }
      if (d.titleSet.has(qt)) raw += 1.5;
      if (d.tagSet.has(qt)) raw += 1.25;
      // Gentle prefix match for partial typing ("unsee" -> "unseen")
      if (tf === 0 && qt.length >= 3) {
        for (const tag of d.card.tags) {
          if (tag.startsWith(qt) || qt.startsWith(tag)) {
            raw += 0.65;
            break;
          }
        }
      }
    }
    if (raw > 0) scored.push({ card: d.card, raw });
  }

  if (scored.length === 0) return [];
  const maxRaw = Math.max(...scored.map((s) => s.raw), 1e-6);
  return scored
    .sort((a, b) => b.raw - a.raw)
    .slice(0, limit)
    .map((s) => ({ card: s.card, score: Math.min(99, Math.max(42, Math.round((s.raw / maxRaw) * 98))) }));
}

function countMap(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}
