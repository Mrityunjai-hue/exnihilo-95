'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import '../../styles/marketing.css';
import type { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import {
  ConstellationCanvas,
  ExNihiloLightLogo,
  FloatingBlobs,
  MarketingFooter,
  MarketingHeader,
} from '../../components/Marketing/MarketingBrand';
import {
  InteractiveArenaWidget,
  InteractiveInsightsWidget,
  InteractiveNoirWidget,
  InteractiveThemeWidget,
  NOIR_CASES,
} from '../../components/Marketing/InteractiveShowcases';
import { MLStudioShowcase } from '../../components/Marketing/MLStudioShowcase';

type ViewTab = 'overview' | 'architecture' | 'compare';
type SurfaceKey = 'dark' | 'light' | 'chart' | 'steps' | 'explain' | 'noir' | 'pvp' | 'settings';
type PresetKey = 'flights' | 'customers' | 'employees' | 'noir';
type OutTab = 'data' | 'chart' | 'tables';

const SURFACES: Array<{ key: SurfaceKey; label: string; src: string; caption: string; alt: string }> = [
  {
    key: 'dark',
    label: 'Dark IDE',
    src: '/showcase/fix_01_scrollable_output.png',
    caption: 'Real capture — Dark Studio IDE with sticky-header scrollable 20-row flights result grid.',
    alt: 'ExNihilo Dark IDE with scrollable 20-row flights output',
  },
  {
    key: 'light',
    label: 'Light Precision',
    src: '/showcase/polish_out_07_light_reset.png',
    caption: 'Real capture — Light Precision mode with full tab, typography, and table parity.',
    alt: 'ExNihilo Light Precision workspace',
  },
  {
    key: 'chart',
    label: 'Chart Donut',
    src: '/showcase/polish_out_04_chart_donut.png',
    caption: 'Real capture — Interactive Chart Donut visualization paired with KPI summary strip.',
    alt: 'ExNihilo interactive Chart Donut view',
  },
  {
    key: 'steps',
    label: 'Steps Pipeline',
    src: '/showcase/polish_out_05_steps.png',
    caption: 'Real capture — Step-by-step logical SQL execution pipeline inside Results.',
    alt: 'ExNihilo step-by-step logical execution pipeline',
  },
  {
    key: 'explain',
    label: 'Explain Plan',
    src: '/showcase/polish_out_06_explain.png',
    caption: 'Real capture — Visual SQLite query plan and scan inspection.',
    alt: 'ExNihilo SQLite visual explain plan',
  },
  {
    key: 'noir',
    label: 'SQL Noir',
    src: '/showcase/polish_noir_dark.png',
    caption: 'Real capture — Deep-dive forensic SQL Noir case study workbench.',
    alt: 'ExNihilo SQL Noir detective case files',
  },
  {
    key: 'pvp',
    label: 'PvP Duels',
    src: '/showcase/polish_pvp_dark.png',
    caption: 'Real capture — Head-to-head real-time PvP Duels matching Studio polish.',
    alt: 'ExNihilo PvP Duels head-to-head mode',
  },
  {
    key: 'settings',
    label: 'Themes',
    src: '/showcase/settings_03_appearance_light.png',
    caption: 'Real capture — Fixed-size Settings & Account dialog with Theme Marketplace.',
    alt: 'ExNihilo fixed-size Settings and Theme Marketplace',
  },
];

const DIALECT_OPTIONS: Array<{ value: Dialect; label: string }> = [
  { value: 'PostgreSQL', label: 'PostgreSQL' },
  { value: 'MySQL', label: 'MySQL' },
  { value: 'SQLite', label: 'SQLite' },
  { value: 'TransactSQL', label: 'T-SQL' },
];

const PRESETS: Record<PresetKey, { label: string; sql: Record<string, string> }> = {
  flights: {
    label: 'Flights Revenue',
    sql: {
      PostgreSQL: `SELECT airline, COUNT(*) AS flights,\n  ROUND(AVG(ticket_price), 2) AS avg_fare\nFROM flights\nGROUP BY airline\nORDER BY avg_fare DESC\nLIMIT 6;`,
      MySQL: `SELECT airline, COUNT(*) AS flights,\n  ROUND(AVG(ticket_price), 2) AS avg_fare\nFROM flights\nGROUP BY airline\nORDER BY avg_fare DESC\nLIMIT 6;`,
      SQLite: `SELECT airline, COUNT(*) AS flights,\n  ROUND(AVG(ticket_price), 2) AS avg_fare\nFROM flights\nGROUP BY airline\nORDER BY avg_fare DESC\nLIMIT 6;`,
      TransactSQL: `SELECT TOP 6 airline, COUNT(*) AS flights,\n  ROUND(AVG(ticket_price), 2) AS avg_fare\nFROM flights\nGROUP BY airline\nORDER BY avg_fare DESC;`,
    },
  },
  customers: {
    label: 'Customer JOIN',
    sql: {
      PostgreSQL: `SELECT c.name, COUNT(o.id) AS orders,\n  ROUND(SUM(o.total), 2) AS revenue\nFROM customers c\nINNER JOIN orders o ON c.id = o.customer_id\nGROUP BY c.name\nORDER BY revenue DESC\nLIMIT 6;`,
      MySQL: `SELECT c.name, COUNT(o.id) AS orders,\n  ROUND(SUM(o.total), 2) AS revenue\nFROM customers c\nINNER JOIN orders o ON c.id = o.customer_id\nGROUP BY c.name\nORDER BY revenue DESC\nLIMIT 6;`,
      SQLite: `SELECT c.name, COUNT(o.id) AS orders,\n  ROUND(SUM(o.total), 2) AS revenue\nFROM customers c\nINNER JOIN orders o ON c.id = o.customer_id\nGROUP BY c.name\nORDER BY revenue DESC\nLIMIT 6;`,
      TransactSQL: `SELECT TOP 6 c.name, COUNT(o.id) AS orders,\n  ROUND(SUM(o.total), 2) AS revenue\nFROM customers c\nINNER JOIN orders o ON c.id = o.customer_id\nGROUP BY c.name\nORDER BY revenue DESC;`,
    },
  },
  employees: {
    label: 'Window Rank',
    sql: {
      PostgreSQL: `SELECT name, department, salary,\n  RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk\nFROM employees\nLIMIT 6;`,
      MySQL: `SELECT name, department, salary,\n  RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk\nFROM employees\nLIMIT 6;`,
      SQLite: `SELECT name, department, salary,\n  RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk\nFROM employees\nLIMIT 6;`,
      TransactSQL: `SELECT TOP 6 name, department, salary,\n  RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk\nFROM employees;`,
    },
  },
  noir: {
    label: 'Noir Clues',
    sql: {
      PostgreSQL: `SELECT s.name AS suspect, c.location, c.confidence\nFROM suspects s\nINNER JOIN clues c ON s.id = c.suspect_id\nORDER BY c.confidence DESC\nLIMIT 5;`,
      MySQL: `SELECT s.name AS suspect, c.location, c.confidence\nFROM suspects s\nINNER JOIN clues c ON s.id = c.suspect_id\nORDER BY c.confidence DESC\nLIMIT 5;`,
      SQLite: `SELECT s.name AS suspect, c.location, c.confidence\nFROM suspects s\nINNER JOIN clues c ON s.id = c.suspect_id\nORDER BY c.confidence DESC\nLIMIT 5;`,
      TransactSQL: `SELECT TOP 5 s.name AS suspect, c.location, c.confidence\nFROM suspects s\nINNER JOIN clues c ON s.id = c.suspect_id\nORDER BY c.confidence DESC;`,
    },
  },
};

type ArchTrack = 'sql' | 'ml' | 'nlp' | 'cv';

interface ArchStage {
  idx: string;
  kicker: string;
  title: string;
  short: string;
  desc: string;
  files: string[];
  code: string;
}

const ARCH_TRACKS: Record<ArchTrack, { label: string; badge: string; heading: string; sub: string; stages: ArchStage[] }> = {
  sql: {
    label: 'SQL WASM Engine',
    badge: 'Live',
    heading: 'How zero-schema SQL execution actually works.',
    sub: 'Click any stage in the pipeline below to inspect the exact engine module and transformed representation powering ExNihilo SQL.',
    stages: [
      {
        idx: 'STAGE 01',
        kicker: 'STAGE 01 · PARSER & TRANSPILER',
        title: 'Multi-dialect SQL AST parsing',
        short: 'parser.ts & transpiler.ts normalize 4 SQL dialects into SQLite-safe ASTs.',
        desc: 'Incoming PostgreSQL, MySQL, SQLite, or T-SQL is parsed into an abstract syntax tree via node-sql-parser, then rewritten into valid SQLite syntax without breaking CTEs or window functions.',
        files: ['src/engine/parser.ts', 'src/engine/transpiler.ts', 'src/engine/dialect_translator.ts'],
        code: `// Input (T-SQL)\nSELECT TOP 5 airline, AVG(ticket_price)\nFROM flights WHERE status = 'ON_TIME';\n\n// Normalized SQLite AST output\nSELECT airline, AVG(ticket_price)\nFROM flights WHERE status = 'ON_TIME'\nLIMIT 5;`,
      },
      {
        idx: 'STAGE 02',
        kicker: 'STAGE 02 · INFERENCE',
        title: 'Zero-schema relationship recovery',
        short: 'inference.ts & relationships.ts recover tables, types, and foreign keys.',
        desc: 'Column names, JOIN ON predicates, WHERE literals, and GROUP BY expressions are inspected to infer primary keys, foreign keys, types, and domain category signals automatically.',
        files: ['src/engine/inference.ts', 'src/engine/relationships.ts', 'src/engine/column_intelligence.ts'],
        code: `// Detected Graph\nflights (id PK, airline TEXT, status TEXT, ticket_price REAL)\ncustomers (id PK, name TEXT) <- orders.customer_id FK\n\n// Constraint Satisfaction\nstatus IN ('ON_TIME', 'DELAYED', 'BOARDING')`,
      },
      {
        idx: 'STAGE 03',
        kicker: 'STAGE 03 · SYNTHESIS',
        title: 'Domain-authentic correlated rows',
        short: 'generator.ts & row_correlator.ts generate realistic, correlated rows.',
        desc: 'Instead of lorem ipsum, our row correlator and domain dictionaries populate realistic airlines, currencies, departments, names, and dates that satisfy your WHERE filters.',
        files: ['src/engine/generator.ts', 'src/engine/row_correlator.ts', 'src/engine/domain_catalog_data.ts'],
        code: `[\n  { id: 15, airline: "Air India",\n    status: "ON_TIME", fare: 892 },\n  { id: 16, airline: "Air France",\n    status: "ON_TIME", fare: 1105 },\n  { id: 17, airline: "British Airways",\n    status: "DELAYED", fare: 1422 }\n]`,
      },
      {
        idx: 'STAGE 04',
        kicker: 'STAGE 04 · WASM EXECUTION',
        title: 'Local SQLite WebAssembly Worker',
        short: 'executor.ts runs inside sql.js 1.14.2 with logical steps & explain plans.',
        desc: 'Synthesized DDL and rows load inside sql.js 1.14.2 on a dedicated Web Worker. Execution yields rows, EXPLAIN QUERY PLAN nodes, and step-by-step logical clause snapshots.',
        files: ['src/engine/executor.ts', 'src/engine/logical_stepper.ts', 'src/engine/worker/SQLWorkerClient.ts'],
        code: `{\n  dialect: "sqlite-wasm (sql.js 1.14.2)",\n  rowsReturned: 20,\n  tablesSynthesized: ["flights", "customers"],\n  explainNodes: ["SCAN flights", "USE TEMP B-TREE"]\n}`,
      },
    ],
  },
  ml: {
    label: 'ML / DL Studio',
    badge: 'Live v2.4.1',
    heading: 'How visual ML & live neural network training runs locally.',
    sub: 'Every mode — Tabular, Image, Audio FFT, Body 33-pt & Hand 21-pt — extracts clean numeric vectors and trains off-thread in a dedicated Web Worker.',
    stages: [
      {
        idx: 'STAGE 01',
        kicker: 'STAGE 01 · MULTI-MODAL CAPTURE',
        title: 'Tabular, Image, Audio FFT & MediaPipe',
        short: 'Dedicated extractors convert raw media, audio, poses & SQL tables to vectors.',
        desc: 'Causal Dataset Builder generates labeled tables with editable rules; Image extracts 72-dim spatial RGB + Sobel edges; Audio uses pure Radix-2 FFT into 24 log bands; Pose & Hand run Google MediaPipe on demand in VIDEO mode with exact object-fit: cover alignment.',
        files: ['src/engine/ml/generator/datasetBuilder.ts', 'src/engine/ml/image/imageFeatures.ts', 'src/engine/ml/audio/audioFeatures.ts', 'src/engine/ml/pose/poseFeatures.ts'],
        code: `// Unified Numeric Feature Vectors\nTabular: custom columns + SQLite + CSV/JSON\nImage:   72-dim spatial RGB + center chroma + Sobel\nAudio:   72-dim FFT (24 bands × mean/peak/std)\nPose:    42-dim body 33-pt (upper-body safe)\nHand:    42-dim wrist-centered 21-pt fingers`,
      },
      {
        idx: 'STAGE 02',
        kicker: 'STAGE 02 · SPLIT & AUTO-TUNE',
        title: 'Leak-free preprocessing & Auto-Tune',
        short: 'preprocessor.ts splits before scaling; autoTune.ts sets smart hyperparameters.',
        desc: 'Train/Val/Test splits happen before fitting scalers or encoders so metrics stay honest. Auto-Tune reads sample count, feature width, and class imbalance to configure epochs, batch size, learning rate, hidden layers, L2, and balanced class weights (capped at 4×).',
        files: ['src/engine/ml/core/preprocessor.ts', 'src/engine/ml/core/autoTune.ts'],
        code: `// Zero-leakage split + adaptive config\nsplit:   stratified 70 / 15 / 15\nimpute:  median (fit on XTrain only)\nweights: inverse-frequency (max 4.0×)\nl2:      auto-scaled for wide features`,
      },
      {
        idx: 'STAGE 03',
        kicker: 'STAGE 03 · OFF-THREAD WORKER TRAINING',
        title: 'Real live Adam epochs & model racing',
        short: 'ml.worker.ts streams live epochs for MLP while also running RF, Tree, GBDT & K-Means.',
        desc: 'Neural Network (MLP) trains via mini-batch Adam backpropagation with best-val-loss checkpointing inside ml.worker.ts, streaming real in-flight EpochSnapshots every ~75ms so Stop Training genuinely cancels mid-epoch.',
        files: ['src/engine/ml/tabular/models.ts', 'src/engine/ml/worker/runner.ts', 'src/engine/ml/worker/ml.worker.ts'],
        code: `// Live worker epoch message\n{\n  type: "EPOCH",\n  epoch: 18, totalEpochs: 50,\n  trainLoss: 0.241, valLoss: 0.278,\n  valMetric: 0.89, // real XVal accuracy\n  weights: [...], activations: [...]\n}`,
      },
      {
        idx: 'STAGE 04',
        kicker: 'STAGE 04 · DIAGNOSTICS & EXPORT',
        title: 'Under-the-hood explainability & .ipynb',
        short: 'Log-loss permutation importance, Reality Check & zero-pickle Python exports.',
        desc: 'Honest evaluation computes Confusion Matrix, Macro-F1, ROC-AUC, continuous negative log-loss permutation importance, and near-duplicate split warnings — then exports standalone .ipynb notebooks, predict.py, .exml bundles, or SQLite tables.',
        files: ['src/engine/ml/tabular/explain.ts', 'src/engine/ml/core/metrics.ts', 'src/utils/mlExporters.ts'],
        code: `// Zero-pickle portable export bundle\nexport/\n  model_inference.ipynb  # JSON weights + NumPy\n  model_training.ipynb   # reproducible script\n  predict.py             # standalone CLI\n  project.exml           # reload inside Studio`,
      },
    ],
  },
  nlp: {
    label: 'NLP Studio',
    badge: 'Live v2.5.0',
    heading: '9 zero-download NLP workflows, animated training & honest metrics.',
    sub: 'Every NLP task runs strictly client-side in pure TypeScript with train-only TF-IDF (zero leakage), multi-algorithm Model Race, and zero-pickle Python exports.',
    stages: [
      {
        idx: 'NLP 01',
        kicker: 'CLASSIFY · 4 TASKS',
        title: 'Sentiment, Intent, Spam & Language',
        short: 'Dynamic add/rename/delete classes + train-only TF-IDF (1–2 grams & char grams).',
        desc: 'Supports unlimited classes with inline rename, Clear, and Delete. Fits TF-IDF vocabulary strictly on the training split (reporting duplicate leaks), then trains with balanced class weights and live expanding word-weight epoch animation.',
        files: ['src/engine/ml/nlp/nlpEngine.ts', 'src/components/Studio/ml/NlpStudioView.tsx'],
        code: `// Supervised NLP Pipeline (0 MB offline)\nSentiment · Intent · Spam (+ URL/caps/urgency) · Language\ntrain: stratifiedSplit() -> fitTfidf(TRAIN ONLY)\nanim:  trainNlpClassifierAsync() -> LiveWordWeightGraph\nexport: exnihilo_nlp_<task>.ipynb & predict.py`,
      },
      {
        idx: 'NLP 02',
        kicker: 'MODEL RACE · 3 ALGOS',
        title: 'Logistic, Naive Bayes & Nearest Centroid',
        short: 'Pick an algorithm in Advanced ⌄ and compare all 3 + Baseline head-to-head.',
        desc: 'Every algorithm outputs exact linear log-odds/weight matrices so word attributions, live inference, and zero-pickle .ipynb / predict.py exports work identically across all 3 models — with task-specific ★ Recommended picks.',
        files: ['src/engine/ml/nlp/nlpEngine.ts', 'src/components/Studio/ml/NlpCvHoodDrawer.tsx'],
        code: `// Head-to-Head Model Race (same split)\n1. Softmax Logistic (L2)   — calibrated word weights\n2. Multinomial Naive Bayes — tiny/sparse Spam & Lang\n3. Nearest Centroid        — cosine prototype matcher\n4. Majority Baseline       — honest lift benchmark`,
      },
      {
        idx: 'NLP 03',
        kicker: 'UNSUPERVISED · 4 TASKS',
        title: 'Topics, Duplicates, Keywords & NER',
        short: 'Animated K-Means++, live Duplicate Test + N×N Matrix, TextRank & BIO NER.',
        desc: 'Topics plots translucent cluster halos with numbered points, Silhouette sweep & animated K-Means++ steps. Duplicates offers live Test Duplicate scoring + clickable 12×12 heatmap. Keywords animates TextRank power-iteration. NER tags BIO spans with custom Gazetteer rules.',
        files: ['src/engine/ml/nlp/nlpEngine.ts', 'src/styles/nlp-cv-studio.css'],
        code: `Topics:     TF-IDF -> K-Means++ -> Silhouette -> 2D PCA\nDuplicates: Live Test + N×N Jaccard / Cosine Matrix\nKeywords:   TextRank Power-Iteration + Doc Highlight\nNER Tags:   Rule + Custom Gazetteer BIO -> JSON`,
      },
      {
        idx: 'NLP 04',
        kicker: 'RETRIEVAL · 0 MB',
        title: 'Hybrid Offline Semantic Search',
        short: 'Stemming + concept recall + TF-IDF cosine ranked live in-browser.',
        desc: 'Matches exact keywords and related concepts (e.g. "refund invoice" ↔ billing/payment/receipt) using pure offline vector math with zero model downloads and clickable concept chips.',
        files: ['src/engine/ml/nlp/nlpEngine.ts', 'src/components/Studio/ml/NlpStudioView.tsx'],
        code: `// Hybrid Local Vector Search\nquery: "refund accidental billing payment"\ntokens: stem + CONCEPT_GROUPS recall tags\nscore:  cosine(qVec, docVec)\noutput: ranked bars + matched terms + ≈ concept chips`,
      },
    ],
  },
  cv: {
    label: 'CV Pro',
    badge: 'Live v2.5.0',
    heading: 'Computer Vision Pro: webcam capture, saliency sweeps & real geometry.',
    sub: '4 real offline vision workflows styled on native Teachable Machine tiles — live webcam capture, multi-class training, Model Race, and animated inspections.',
    stages: [
      {
        idx: 'CV 01',
        kicker: 'SALIENCY · MULTI-CLASS',
        title: 'Occlusion Saliency & Augmentation',
        short: 'Unlimited classes (Webcam + Upload) + real 4×4 / 6×6 / 8×8 patch sweeps.',
        desc: 'Add, rename, clear, and delete image classes freely. Generates flip, rotate & brightness previews automatically, then masks each patch with mean RGB to compute exact probability drops animated live over the photo.',
        files: ['src/engine/ml/cv/cvEngine.ts', 'src/components/Studio/ml/CvProView.tsx', 'src/components/Studio/ml/WebcamSnapPanel.tsx'],
        code: `// Real Perturbation Occlusion Saliency\nfor patch in grid(4x4 | 6x6 | 8x8):\n  masked = fillMeanRgb(rgba, patch)\n  drop   = max(0, baseProb - modelProb(masked))\n// Zero fake blobs — highlights true signal regions`,
      },
      {
        idx: 'CV 02',
        kicker: 'MODEL RACE · 3 ARCHS',
        title: 'Logistic, MLP & Decision Tree Race',
        short: 'Switch vision classifier in Advanced ⌄ with automatic dataset guidance.',
        desc: 'Extracts 72-dim exposure-normalized RGB + chroma + Sobel edge vectors per 64×64 crop, recommends Logistic on <24 images or Neural Network (MLP) on 24+, and races MLP, Logistic, Decision Tree & Baseline inside Under the hood.',
        files: ['src/engine/ml/image/imageFeatures.ts', 'src/engine/ml/tabular/models.ts'],
        code: `// Vision Classifier Architectures\n- Linear / Logistic ★ (<24 imgs, calibrated)\n- Neural Network (MLP) ★ (24+ imgs, non-linear)\n- Decision Tree (interpretable feature splits)\n- Majority Baseline (honest lift reference)`,
      },
      {
        idx: 'CV 03',
        kicker: 'DETECTION & ANOMALY',
        title: 'BBox & NMS Lab + Defect Inspector',
        short: 'Draw labeled boxes, train crop scorer, animate NMS IoU sweeps & live defects.',
        desc: 'Similarity & Defect compares webcam/uploaded test items against a "Good" reference centroid (Cosine or Euclidean) with auto μ − 2σ cutoff. BBox & NMS Lab lets you draw, label, delete, train a crop scorer, and animate step-by-step NMS suppression.',
        files: ['src/engine/ml/cv/cvEngine.ts', 'src/components/Studio/ml/CvProView.tsx'],
        code: `// Exact Geometry & Anomaly Scoring\nIoU:     interArea / unionArea\nNMS:     sort(score desc) -> suppress IoU > thr\nmAP@0.5: precision-recall integration\nDefect:  cosine/L2 vs Good centroid (auto μ - 2σ)`,
      },
      {
        idx: 'CV 04',
        kicker: 'EDGE & COLOR · LIVE',
        title: 'Sobel 3×3 / Roberts 2×2 & Palette Lab',
        short: 'Real-time edge detection, ink/luma metrics & 3–8 color quantization.',
        desc: 'Runs at live webcam speed with zero external CDN fetches. Switch operators (Sobel 3×3 ★ vs Roberts 2×2), tune threshold live, and inspect dominant RGB palette percentages, edge density, and ink/dark ratios.',
        files: ['src/engine/ml/cv/cvEngine.ts', 'src/components/Studio/ml/CvProView.tsx'],
        code: `// Offline Real-Time Frame Analysis\noperator:  Sobel 3x3 (noise-resilient) | Roberts 2x2\nmetrics:   edgeDensity · inkRatio · brightness\nquantize:  stride-sampled top 3–8 hex swatches\nsource:    Live Webcam | Local File Upload`,
      },
    ],
  },
};

const COMPARE_ROWS: Array<{
  cat: 'speed' | 'privacy' | 'learning' | 'ml';
  feat: string;
  ex: [boolean, string];
  docker: [boolean, string];
  fiddle: [boolean, string];
  tm: [boolean, string];
}> = [
  { cat: 'speed', feat: 'Run SQL without CREATE TABLE', ex: [true, 'Instant'], docker: [false, 'Manual DDL'], fiddle: [false, 'Manual DDL'], tm: [false, 'No SQL'] },
  { cat: 'speed', feat: 'Zero container / install required', ex: [true, 'Browser & .exe'], docker: [false, 'Docker Desktop'], fiddle: [true, 'Browser only'], tm: [true, 'Browser only'] },
  { cat: 'privacy', feat: 'Works 100% offline (SQL + core ML)', ex: [true, 'WASM + PWA'], docker: [true, 'Local daemon'], fiddle: [false, 'Cloud required'], tm: [false, 'Online assets'] },
  { cat: 'privacy', feat: 'Zero query or training data sent to servers', ex: [true, '0 bytes'], docker: [true, 'Local only'], fiddle: [false, 'Server executed'], tm: [true, 'Local inference'] },
  { cat: 'learning', feat: 'Interactive Chart + Steps + Explain + Notebook', ex: [true, 'Built in'], docker: [false, 'Separate tools'], fiddle: [false, 'Raw table only'], tm: [false, 'No SQL'] },
  { cat: 'learning', feat: '130 SQL Challenges, Noir Cases & PvP Duels', ex: [true, 'Integrated'], docker: [false, 'None'], fiddle: [false, 'None'], tm: [false, 'None'] },
  { cat: 'ml', feat: 'Tabular ML + Custom Causal Dataset Builder', ex: [true, '6 algorithms'], docker: [false, 'Manual setup'], fiddle: [false, 'None'], tm: [false, 'No Tabular'] },
  { cat: 'ml', feat: 'Image, Audio FFT, Body 33-pt & Hand 21-pt', ex: [true, 'Built in'], docker: [false, 'None'], fiddle: [false, 'None'], tm: [true, 'Img/Audio/Pose'] },
  { cat: 'ml', feat: 'Live Epoch NN Graph & Auto-Tune Parameters', ex: [true, 'Worker-streamed'], docker: [false, 'None'], fiddle: [false, 'None'], tm: [false, 'Basic epoch bar'] },
  { cat: 'ml', feat: 'Zero-pickle .ipynb, predict.py & SQLite export', ex: [true, 'Portable JSON'], docker: [false, 'Custom script'], fiddle: [false, 'None'], tm: [false, 'TF.js / Keras'] },
  { cat: 'ml', feat: 'NLP Studio (9 tasks + Model Race + .ipynb)', ex: [true, 'Live v2.5.0'], docker: [false, 'Manual libs'], fiddle: [false, 'None'], tm: [false, 'None'] },
  { cat: 'ml', feat: 'CV Pro (Saliency, Defect, BBox/NMS, Edges)', ex: [true, 'Live v2.5.0'], docker: [false, 'Manual libs'], fiddle: [false, 'None'], tm: [false, 'Class only'] },
  { cat: 'speed', feat: 'Multi-dialect (PG / MySQL / SQLite / T-SQL)', ex: [true, 'Auto-transpiled'], docker: [false, 'Single engine'], fiddle: [true, 'Separate tabs'], tm: [false, 'No SQL'] },
];

export default function LandingPage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>('overview');
  const [replayToken, setReplayToken] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [selectedNoirId, setSelectedNoirId] = useState(NOIR_CASES[0].id);

  // Surface switcher state
  const [surface, setSurface] = useState<SurfaceKey>('dark');
  const activeSurface = SURFACES.find((s) => s.key === surface) ?? SURFACES[0];

  // Architecture & Compare state
  const [archTrack, setArchTrack] = useState<ArchTrack>('sql');
  const [archIdx, setArchIdx] = useState(0);
  const [compareCat, setCompareCat] = useState<'all' | 'speed' | 'privacy' | 'learning' | 'ml'>('all');

  // Real Live SQL Playground state (wired to sqlWorkerClient)
  const [preset, setPreset] = useState<PresetKey>('flights');
  const [dialect, setDialect] = useState<Dialect>('PostgreSQL');
  const [sqlText, setSqlText] = useState<string>(PRESETS.flights.sql.PostgreSQL);
  const [outTab, setOutTab] = useState<OutTab>('data');
  const [isRunning, setIsRunning] = useState(false);
  const [pipeStep, setPipeStep] = useState(0);
  const [execResult, setExecResult] = useState<ExecutionSuccess | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<1 | -1>(-1);

  // Sync hash routing (#architecture, #compare)
  useEffect(() => {
    const syncHash = () => {
      const h = window.location.hash.replace('#', '');
      if (h === 'architecture' || h === 'compare') setActiveTab(h);
      else setActiveTab('overview');
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const switchTab = (tab: ViewTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = tab === 'overview' ? '/landing' : `/landing#${tab}`;
      window.history.replaceState(null, '', url);
    }
    rootRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Scroll-reveal observer scoped to .exm-root
  useEffect(() => {
    const scroller = rootRef.current;
    if (!scroller || activeTab !== 'overview') return;
    const els = Array.from(scroller.querySelectorAll('.exm-reveal'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            en.target.classList.add('in-view');
            io.unobserve(en.target);
          }
        }
      },
      { root: scroller, threshold: 0.06 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [activeTab]);

  const runLiveQuery = useCallback(
    async (queryToRun: string, activeDialect: Dialect) => {
      setIsRunning(true);
      setExecError(null);
      setSortCol(null);
      setPipeStep(1);
      const t1 = window.setTimeout(() => setPipeStep(2), 110);
      const t2 = window.setTimeout(() => setPipeStep(3), 240);

      try {
        const res = await sqlWorkerClient.execute(queryToRun, activeDialect, { rowsPerTable: 24 });
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        setPipeStep(4);
        if (res.ok) {
          setExecResult(res);
          setExecError(null);
        } else {
          setExecResult(null);
          setExecError(res.message);
        }
      } catch (err) {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        setPipeStep(0);
        setExecError(err instanceof Error ? err.message : 'Unable to execute query.');
      } finally {
        setIsRunning(false);
      }
    },
    []
  );

  // Execute initial flights query once mounted so users see live WASM rows immediately
  const didAutoRunRef = useRef(false);
  useEffect(() => {
    if (didAutoRunRef.current) return;
    didAutoRunRef.current = true;
    void runLiveQuery(PRESETS.flights.sql.PostgreSQL, 'PostgreSQL');
  }, [runLiveQuery]);

  const handleSelectPreset = (key: PresetKey) => {
    setPreset(key);
    const nextSql = PRESETS[key].sql[dialect] || PRESETS[key].sql.PostgreSQL;
    setSqlText(nextSql);
    void runLiveQuery(nextSql, dialect);
  };

  const handleSelectDialect = (d: Dialect) => {
    setDialect(d);
    const nextSql = PRESETS[preset].sql[d] || PRESETS[preset].sql.PostgreSQL;
    setSqlText(nextSql);
  };

  // Derived sorted rows + chart metric column
  const sortedRows = useMemo(() => {
    if (!execResult) return [];
    const copy = [...execResult.rows];
    if (sortCol !== null) {
      copy.sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
        return String(av ?? '').localeCompare(String(bv ?? '')) * sortDir;
      });
    }
    return copy;
  }, [execResult, sortCol, sortDir]);

  const chartInfo = useMemo(() => {
    if (!execResult || execResult.rows.length === 0) return null;
    const numIdx = execResult.columns.findIndex((_, i) =>
      execResult.rows.some((r) => typeof r[i] === 'number' && Number.isFinite(r[i]))
    );
    if (numIdx < 0) return null;
    // Prefer last numeric column for revenue/fare/confidence charts
    let bestNum = numIdx;
    for (let i = execResult.columns.length - 1; i >= 0; i--) {
      if (execResult.rows.some((r) => typeof r[i] === 'number' && Number.isFinite(r[i]))) {
        bestNum = i;
        break;
      }
    }
    const labelIdx = execResult.columns.findIndex((_, i) => i !== bestNum) >= 0
      ? execResult.columns.findIndex((_, i) => i !== bestNum)
      : bestNum;
    const max = Math.max(
      ...execResult.rows.map((r) => Math.abs(Number(r[bestNum]) || 0)),
      1
    );
    return { bestNum, labelIdx, max };
  }, [execResult]);

  const compareFiltered =
    compareCat === 'all' ? COMPARE_ROWS : COMPARE_ROWS.filter((r) => r.cat === compareCat);

  const activeArch = ARCH_TRACKS[archTrack];
  const stage = activeArch.stages[archIdx] ?? activeArch.stages[0];

  return (
    <div
      className="exm-root"
      ref={rootRef}
      data-reduce-motion={reduceMotion ? 'true' : 'false'}
      onScroll={(e) => {
        const el = e.currentTarget;
        const max = el.scrollHeight - el.clientHeight;
        setScrollProgress(max > 0 ? (el.scrollTop / max) * 100 : 0);
      }}
    >
      <MarketingHeader activeTab={activeTab} onSelectTab={switchTab} scrollProgress={scrollProgress} />

      {/* ==================== OVERVIEW (/landing) ==================== */}
      {activeTab === 'overview' && (
        <main className="exm-page-enter">
          <section className="exm-hero" ref={heroRef}>
            <FloatingBlobs />
            <ConstellationCanvas hostRef={heroRef} reduceMotion={reduceMotion} />
            <div className="exm-hero-inner">
              {/* Official Animated Light-Source Logo Centerpiece */}
              <ExNihiloLightLogo replayToken={replayToken} />

              <div className="exm-eyebrow">
                <span className="exm-live-dot" />
                ExNihilo v2.4.1 · SQL &amp; Visual ML Studio · Local-first WASM
              </div>

              <h1 className="exm-hero-title">
                Query anything.<br />
                <span className="exm-hero-grad">Zero schema required.</span>
              </h1>
              <p className="exm-hero-sub">
                Write real SQL against tables that don&apos;t exist yet. ExNihilo parses your AST, infers foreign keys, synthesizes domain-authentic rows, and executes locally inside your browser or Windows app.
              </p>

              <div className="exm-hero-ctas">
                <Link href="/download" className="exm-btn exm-btn-primary exm-btn-lg">
                  <span>Download for Windows</span>
                  <span>↓</span>
                </Link>
                <button
                  type="button"
                  className="exm-btn exm-btn-secondary exm-btn-lg"
                  onClick={() => document.getElementById('exm-sandbox')?.scrollIntoView({ behavior: 'smooth' })}
                >
                  Try Live SQL Playground <span className="exm-arrow">→</span>
                </button>
              </div>

              <div className="exm-hero-meta">
                <span>● Free &amp; MIT Open Source</span>
                <span>● No backend or signup</span>
                <span>● Works completely offline</span>
                <span>● <code>/</code> opens IDE directly</span>
              </div>

              {/* Interactive 8-View Real Screenshot Stage */}
              <div className="exm-stage-shell">
                <div className="exm-stage-topbar">
                  <div className="exm-stage-dots" aria-hidden="true">
                    <i /><i /><i />
                  </div>
                  <div className="exm-stage-switcher" role="tablist" aria-label="Product surface views">
                    {SURFACES.map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        role="tab"
                        aria-selected={surface === s.key}
                        className={`exm-surface-btn ${surface === s.key ? 'active' : ''}`}
                        onClick={() => setSurface(s.key)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="exm-stage-frame">
                  {SURFACES.map((s) => (
                    <img
                      key={s.key}
                      src={s.src}
                      alt={s.alt}
                      className={surface === s.key ? 'active' : ''}
                      loading={s.key === 'dark' ? 'eager' : 'lazy'}
                    />
                  ))}
                </div>

                <div className="exm-stage-caption">
                  <span>{activeSurface.caption}</span>
                  <span>
                    Press <span className="exm-kbd">Ctrl+K</span> in Studio
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Metrics Strip */}
          <section className="exm-section exm-section-tight exm-reveal">
            <div className="exm-metrics-grid">
              <div>
                <span className="exm-kicker">Local-First Engine</span>
                <h2 className="exm-sec-title">Built to test queries in seconds, not spin up containers.</h2>
                <p className="exm-sec-sub">
                  Everything runs inside a Web Worker backed by <code>sql.js 1.14.2</code> WebAssembly. Your queries and synthesized tables never leave your machine.
                </p>
              </div>
              <div className="exm-metrics-cards">
                <div className="exm-metric-card">
                  <div className="exm-metric-val">130</div>
                  <div className="exm-metric-lbl">SQL challenges (77 Easy · 50 Med · 3 Hard)</div>
                </div>
                <div className="exm-metric-card">
                  <div className="exm-metric-val">0 bytes</div>
                  <div className="exm-metric-lbl">Query data sent to any server</div>
                </div>
                <div className="exm-metric-card">
                  <div className="exm-metric-val">4 dialects</div>
                  <div className="exm-metric-lbl">PostgreSQL, MySQL, SQLite &amp; T-SQL</div>
                </div>
                <div className="exm-metric-card">
                  <div className="exm-metric-val">436 / 436</div>
                  <div className="exm-metric-lbl">Vitest SQL &amp; ML/Pose/Hand checks passing</div>
                </div>
              </div>
            </div>
          </section>

          {/* REAL LIVE SQL PLAYGROUND (wired to sqlWorkerClient) */}
          <section className="exm-section exm-reveal" id="exm-sandbox">
            <span className="exm-kicker">Live WebAssembly Sandbox</span>
            <h2 className="exm-sec-title">Feel zero-schema synthesis right here.</h2>
            <p className="exm-sec-sub">
              Edit any query, pick a preset, switch SQL dialects, and click <strong>Run Query</strong> — executed live inside your browser via <code>sql.js 1.14.2</code> WebAssembly with zero backend.
            </p>

            <div className="exm-playground">
              <div className="exm-pg-top">
                <div className="exm-pg-presets">
                  {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`exm-preset-pill ${preset === key ? 'active' : ''}`}
                      onClick={() => handleSelectPreset(key)}
                    >
                      {PRESETS[key].label}
                    </button>
                  ))}
                </div>
                <div className="exm-dialect-group">
                  {DIALECT_OPTIONS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      className={`exm-dialect-btn ${dialect === d.value ? 'active' : ''}`}
                      onClick={() => handleSelectDialect(d.value)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="exm-pg-body">
                <div className="exm-pg-editor">
                  <div className="exm-pg-editor-bar">
                    <span>query_sandbox.sql</span>
                    <span>{dialect} · live WASM</span>
                  </div>
                  <textarea
                    className="exm-pg-textarea"
                    aria-label="Live SQL playground editor"
                    spellCheck={false}
                    value={sqlText}
                    onChange={(e) => setSqlText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void runLiveQuery(sqlText, dialect);
                      }
                    }}
                  />
                  <div className="exm-pg-runbar">
                    <div className="exm-pipe-strip">
                      {['1. AST Parse', '2. Schema Infer', '3. Synthesize', '4. WASM Run'].map((lbl, i) => {
                        const n = i + 1;
                        const cls =
                          pipeStep > n || (!isRunning && pipeStep === 4)
                            ? 'done'
                            : pipeStep === n && isRunning
                            ? 'running'
                            : '';
                        return (
                          <span key={lbl} className={`exm-pipe-step ${cls}`}>
                            {lbl}
                          </span>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="exm-run-btn"
                      disabled={isRunning}
                      onClick={() => void runLiveQuery(sqlText, dialect)}
                    >
                      {isRunning ? 'Running…' : '▶ Run Query'}
                    </button>
                  </div>
                </div>

                <div className="exm-pg-output">
                  <div className="exm-pg-out-tabs">
                    <div className="exm-out-tab-group">
                      {([
                        ['data', 'Data'],
                        ['chart', 'Chart'],
                        ['tables', 'Tables'],
                      ] as Array<[OutTab, string]>).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={`exm-out-tab ${outTab === k ? 'active' : ''}`}
                          onClick={() => setOutTab(k)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <span className="exm-pg-kpi">
                      {execError
                        ? 'Error'
                        : execResult
                        ? `${execResult.rowCount} rows · ${execResult.executionTimeMs.toFixed(1)} ms`
                        : 'Initializing WASM…'}
                    </span>
                  </div>

                  <div className="exm-pg-out-body">
                    {execError && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#991b1b',
                          fontSize: 13,
                        }}
                      >
                        <strong>Execution error:</strong> {execError}
                      </div>
                    )}

                    {!execError && !execResult && (
                      <div style={{ color: 'var(--exm-ink-3)', fontSize: 13, padding: 12 }}>
                        Spinning up local WebAssembly SQLite engine and synthesizing tables…
                      </div>
                    )}

                    {!execError && execResult && outTab === 'data' && (
                      <table className="exm-table">
                        <thead>
                          <tr>
                            {execResult.columns.map((col, idx) => (
                              <th
                                key={`${col}-${idx}`}
                                onClick={() => {
                                  setSortDir(sortCol === idx ? (sortDir === 1 ? -1 : 1) : -1);
                                  setSortCol(idx);
                                }}
                              >
                                {col}
                                {sortCol === idx ? (sortDir === 1 ? ' ↑' : ' ↓') : ''}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sortedRows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((val, cIdx) => (
                                <td
                                  key={cIdx}
                                  style={{
                                    fontFamily:
                                      typeof val === 'number'
                                        ? 'var(--font-mono), monospace'
                                        : 'inherit',
                                  }}
                                >
                                  {val === null || val === undefined ? 'NULL' : String(val)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {!execError && execResult && outTab === 'chart' && (
                      chartInfo ? (
                        <div>
                          {execResult.rows.slice(0, 10).map((row, i) => {
                            const val = Number(row[chartInfo.bestNum]) || 0;
                            const pct = Math.max(4, Math.round((Math.abs(val) / chartInfo.max) * 100));
                            return (
                              <div className="exm-bar-row" key={i}>
                                <div className="exm-bar-head">
                                  <span>{String(row[chartInfo.labelIdx] ?? `Row ${i + 1}`)}</span>
                                  <span style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 12 }}>
                                    {val}
                                  </span>
                                </div>
                                <div className="exm-bar-track">
                                  <div className="exm-bar-fill" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ color: 'var(--exm-ink-3)', fontSize: 13 }}>
                          Include a numeric column (COUNT, SUM, AVG, etc.) to render a live chart.
                        </div>
                      )
                    )}

                    {!execError && execResult && outTab === 'tables' && (
                      <pre className="exm-ddl-pre">
                        {`-- Synthesized on demand in this session\nInferred tables: ${
                          execResult.inferredTables.length > 0
                            ? execResult.inferredTables.join(', ')
                            : 'none (reused existing session tables)'
                        }\nReused tables:   ${
                          execResult.reusedTables.length > 0
                            ? execResult.reusedTables.join(', ')
                            : 'none'
                        }\n\nOutput columns:\n${execResult.columns.map((c) => `  • ${c}`).join('\n')}`}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Feature Split: Interactive Instant Insights */}
          <section className="exm-section exm-reveal">
            <div className="exm-split">
              <div>
                <span className="exm-kicker">Instant Insights</span>
                <h2 className="exm-sec-title">Go from SQL rows to clarity in one click.</h2>
                <p className="exm-sec-sub">
                  Toggle the live widget right here between an interactive <strong>Donut chart</strong>, animated <strong>Bars</strong>, logical <strong>Execution Steps</strong>, or a real Studio capture.
                </p>
                <ul className="exm-check-list">
                  <li><span className="exm-check-ic">✓</span><span>Live row filtering, column sorting, and one-click CSV, Markdown, JSONL, and SQL export.</span></li>
                  <li><span className="exm-check-ic">✓</span><span>Delete specific tables from Explorer hover actions or Data view with safe confirmation.</span></li>
                  <li><span className="exm-check-ic">✓</span><span>Domain-aware synthesis generates correlated columns and foreign keys automatically.</span></li>
                </ul>
              </div>
              <InteractiveInsightsWidget />
            </div>
          </section>

          {/* Feature Split: Interactive Deep-Dive SQL Noir Case Studies */}
          <section className="exm-section exm-reveal">
            <div className="exm-split reverse">
              <InteractiveNoirWidget selectedId={selectedNoirId} />
              <div>
                <span className="exm-kicker">Deep-Dive Case Studies</span>
                <h2 className="exm-sec-title">Solve mysteries with real forensic SQL.</h2>
                <p className="exm-sec-sub">
                  Select any case below to load its forensic tables and reveal a clue query — or toggle straight to the real SQL Noir screenshot.
                </p>
                <div className="exm-case-list">
                  {NOIR_CASES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`exm-case-item ${selectedNoirId === c.id ? 'active' : ''}`}
                      onClick={() => setSelectedNoirId(c.id)}
                    >
                      <div>
                        <strong>{c.title}</strong>
                        <span>{c.sub}</span>
                      </div>
                      <span className={`exm-tag ${c.tone}`}>{c.badge}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Feature Split: Interactive PvP Duels & 130 Challenges */}
          <section className="exm-section exm-reveal">
            <div className="exm-split">
              <div>
                <span className="exm-kicker">Competitive Arena</span>
                <h2 className="exm-sec-title">PvP duels, 130 coding challenges &amp; mock interviews.</h2>
                <p className="exm-sec-sub">
                  Try the live <strong>PvP Race simulator</strong> or browse challenge difficulty tiers right inside the widget — built on the same local WebAssembly grader.
                </p>
                <div className="exm-case-list">
                  <div className="exm-case-item" style={{ cursor: 'default' }}>
                    <div>
                      <strong>Real-Time PvP Duels</strong>
                      <span>Instant shareable rooms, live match status &amp; head-to-head grading</span>
                    </div>
                    <span className="exm-tag emerald">Multiplayer</span>
                  </div>
                  <div className="exm-case-item" style={{ cursor: 'default' }}>
                    <div>
                      <strong>SQL Coding Challenges</strong>
                      <span>77 Easy · 50 Medium · 3 Hard graded deterministically</span>
                    </div>
                    <span className="exm-tag">130 Total</span>
                  </div>
                  <div className="exm-case-item" style={{ cursor: 'default' }}>
                    <div>
                      <strong>Mock Technical Interviews</strong>
                      <span>Timed drills covering CTEs, window functions &amp; cohorts</span>
                    </div>
                    <span className="exm-tag amber">Interview Ready</span>
                  </div>
                </div>
              </div>
              <InteractiveArenaWidget />
            </div>
          </section>

          {/* Feature Split: Interactive Live Theme Mini-Workbench */}
          <section className="exm-section exm-reveal">
            <div className="exm-split reverse">
              <InteractiveThemeWidget />
              <div>
                <span className="exm-kicker">Built to Feel Native</span>
                <h2 className="exm-sec-title">Your editor, your rules, your theme.</h2>
                <p className="exm-sec-sub">
                  Click any theme tab on the live mini-workbench to watch syntax colors, surfaces, and chrome morph instantly — with zero layout jump in Settings.
                </p>
                <ul className="exm-check-list">
                  <li><span className="exm-check-ic">✓</span><span>Flush tabs, split side-by-side editor (<code>Ctrl+\</code>), Explorer history &amp; Command Palette (<code>Ctrl+K</code>).</span></li>
                  <li><span className="exm-check-ic">✓</span><span>Modular Extensions Marketplace &amp; on-device encrypted BYOK Gemini Copilot.</span></li>
                  <li><span className="exm-check-ic">✓</span><span>Native Windows <code>.exe</code> with built-in top-bar auto-updates and curved 20px glass-slab chrome.</span></li>
                </ul>
              </div>
            </div>
          </section>

          {/* Practice Summary Strip */}
          <section className="exm-section exm-reveal">
            <div style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto' }}>
              <span className="exm-kicker">Everything In One Studio</span>
              <h2 className="exm-sec-title">Learn, investigate, compete &amp; ship offline.</h2>
              <p className="exm-sec-sub" style={{ margin: '0 auto' }}>
                Every mode shares the same local WebAssembly engine, modern Studio typography, and instant Dark / Light parity.
              </p>
            </div>
            <div className="exm-practice-grid">
              <div className="exm-practice-card">
                <div className="exm-practice-num">01 · FORENSICS</div>
                <h3>SQL Noir Cases</h3>
                <p>3 deep-dive mystery investigations with multi-table clues, evidence logs, and forensic timelines.</p>
              </div>
              <div className="exm-practice-card">
                <div className="exm-practice-num">02 · CHALLENGES</div>
                <h3>130 SQL Drills</h3>
                <p>Easy to Expert challenges graded deterministically against live SQLite reference outputs.</p>
              </div>
              <div className="exm-practice-card">
                <div className="exm-practice-num">03 · HEAD-TO-HEAD</div>
                <h3>PvP Duels</h3>
                <p>Challenge friends in live shareable rooms with synchronized timers and instant result verification.</p>
              </div>
              <div className="exm-practice-card">
                <div className="exm-practice-num">04 · AI COPILOT</div>
                <h3>BYOK Gemini</h3>
                <p>Generate, explain, and debug SQL queries using your own encrypted API key stored on-device.</p>
              </div>
            </div>
          </section>

          {/* NEW v2.4.0: Grand Animated Interactive ML Studio & NLP Roadmap Showcase */}
          <MLStudioShowcase />

          {/* Mobile Pocket Dual Showcase */}
          <section className="exm-section exm-reveal">
            <div className="exm-split">
              <div>
                <span className="exm-kicker">ExNihilo Pocket</span>
                <h2 className="exm-sec-title">Full SQL power, right in your pocket.</h2>
                <p className="exm-sec-sub">
                  Our conversational mobile workbench pairs the speed of chat with real SQLite execution, inline scrollable result cards, dry-run verified Copilot, and Obsidian Dark + Warm Paper Light parity.
                </p>
                <div className="exm-hero-ctas" style={{ justifyContent: 'flex-start', marginTop: 24, marginBottom: 0 }}>
                  <Link href="/download" className="exm-btn exm-btn-primary">
                    Install Mobile PWA <span className="exm-arrow">→</span>
                  </Link>
                  <button type="button" className="exm-btn exm-btn-secondary" onClick={() => switchTab('architecture')}>
                    Explore Engine
                  </button>
                </div>
              </div>
              <div className="exm-mobile-duo">
                <div className="exm-phone">
                  <img src="/showcase/mobile_live_01_dark_sql.png" alt="ExNihilo Pocket Obsidian Dark mode" loading="lazy" />
                </div>
                <div className="exm-phone">
                  <img src="/showcase/mobile_live_03_light_sql.png" alt="ExNihilo Pocket Warm Paper Light mode" loading="lazy" />
                </div>
              </div>
            </div>
          </section>

          {/* Closing CTA */}
          <section className="exm-section exm-reveal" style={{ textAlign: 'center' }}>
            <h2 className="exm-sec-title">Ready to open ExNihilo?</h2>
            <p className="exm-sec-sub" style={{ margin: '0 auto 28px' }}>
              The root URL (<code>/</code>) launches the full SQL Studio instantly. Or install the native Windows desktop app for offline speed.
            </p>
            <div className="exm-hero-ctas" style={{ marginBottom: 0 }}>
              <Link href="/" className="exm-btn exm-btn-primary exm-btn-lg">
                Open Studio (/) <span className="exm-arrow">→</span>
              </Link>
              <Link href="/download" className="exm-btn exm-btn-secondary exm-btn-lg">
                Download v2.4.1 (.exe)
              </Link>
            </div>
          </section>
        </main>
      )}

      {/* ==================== ARCHITECTURE ==================== */}
      {activeTab === 'architecture' && (
        <main className="exm-page-enter">
          <section className="exm-section" style={{ borderTop: 0, paddingTop: 58 }}>
            <span className="exm-kicker">Under The Hood</span>
            <h1 className="exm-sec-title">{activeArch.heading}</h1>
            <p className="exm-sec-sub">{activeArch.sub}</p>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '22px 0 8px' }} role="tablist" aria-label="Architecture tracks">
              {(['sql', 'ml', 'nlp', 'cv'] as ArchTrack[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={archTrack === t}
                  className={`exm-preset-pill ${archTrack === t ? 'active' : ''}`}
                  onClick={() => {
                    setArchTrack(t);
                    setArchIdx(0);
                  }}
                >
                  {ARCH_TRACKS[t].label} · <span style={{ opacity: 0.72, fontSize: 11 }}>{ARCH_TRACKS[t].badge}</span>
                </button>
              ))}
            </div>

            <div className="exm-arch-grid">
              {activeArch.stages.map((s, i) => (
                <button
                  key={s.idx}
                  type="button"
                  className={`exm-arch-node ${archIdx === i ? 'active' : ''}`}
                  onClick={() => setArchIdx(i)}
                >
                  <div className="exm-arch-idx">{s.idx}</div>
                  <h3>{s.title}</h3>
                  <p>{s.short}</p>
                </button>
              ))}
            </div>

            <div className="exm-arch-detail">
              <div>
                <span className="exm-kicker">{stage.kicker}</span>
                <h2 style={{ fontSize: 26, margin: '0 0 12px', letterSpacing: '-0.03em' }}>{stage.title}</h2>
                <p style={{ margin: '0 0 18px', color: '#9ca3af', fontSize: 15, lineHeight: 1.65 }}>{stage.desc}</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {stage.files.map((f) => (
                    <code
                      key={f}
                      style={{
                        background: 'rgba(255,255,255,0.08)',
                        padding: '4px 9px',
                        borderRadius: 8,
                        fontSize: 11.5,
                        color: '#93c5fd',
                      }}
                    >
                      {f}
                    </code>
                  ))}
                </div>
              </div>
              <pre>{stage.code}</pre>
            </div>

            <div className="exm-practice-grid" style={{ marginTop: 28 }}>
              <div className="exm-practice-card">
                <div className="exm-practice-num">SAFETY</div>
                <h3>Web Worker Isolation</h3>
                <p>Queries execute off the main UI thread so heavy aggregations never freeze editor typing.</p>
              </div>
              <div className="exm-practice-card">
                <div className="exm-practice-num">PRIVACY</div>
                <h3>Zero Telemetry Payload</h3>
                <p>No SQL, rows, or API keys ever touch a remote database. Keys stay encrypted locally.</p>
              </div>
              <div className="exm-practice-card">
                <div className="exm-practice-num">EXPLAIN</div>
                <h3>Visual Execution Steps</h3>
                <p><code>logical_stepper.ts</code> traces FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY.</p>
              </div>
              <div className="exm-practice-card">
                <div className="exm-practice-num">RECOVERY</div>
                <h3>Safe Error Boundaries</h3>
                <p>Clamped CodeMirror error marks and one-click tab reset protect users from editor crashes.</p>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ==================== COMPARE ==================== */}
      {activeTab === 'compare' && (
        <main className="exm-page-enter">
          <section className="exm-section" style={{ borderTop: 0, paddingTop: 58 }}>
            <span className="exm-kicker">Why ExNihilo</span>
            <h1 className="exm-sec-title">Built for instant iteration, not setup friction.</h1>
            <p className="exm-sec-sub">
              Filter the capability matrix to compare ExNihilo (SQL + Visual ML/DL Studio) against Docker Postgres, online SQL fiddles, and Teachable Machine.
            </p>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '24px 0 20px' }}>
              {([
                ['all', 'All Capabilities'],
                ['ml', 'ML / DL & AI'],
                ['speed', 'Speed & Setup'],
                ['privacy', 'Offline & Privacy'],
                ['learning', 'Learning & Insights'],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`exm-preset-pill ${compareCat === k ? 'active' : ''}`}
                  onClick={() => setCompareCat(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="exm-compare-wrap">
              <table className="exm-compare-tbl">
                <thead>
                  <tr>
                    <th>Capability</th>
                    <th className="ex-col">ExNihilo</th>
                    <th>Docker + Postgres</th>
                    <th>SQL Fiddles</th>
                    <th>Teachable Machine</th>
                  </tr>
                </thead>
                <tbody>
                  {compareFiltered.map((r) => (
                    <tr key={r.feat}>
                      <td style={{ fontWeight: 500 }}>{r.feat}</td>
                      <td className="ex-col">
                        <span className={r.ex[0] ? 'exm-badge-yes' : 'exm-badge-no'}>
                          {r.ex[0] ? '✓' : '◷'} {r.ex[1]}
                        </span>
                      </td>
                      <td>
                        <span className={r.docker[0] ? 'exm-badge-yes' : 'exm-badge-no'}>
                          {r.docker[0] ? '✓' : '—'} {r.docker[1]}
                        </span>
                      </td>
                      <td>
                        <span className={r.fiddle[0] ? 'exm-badge-yes' : 'exm-badge-no'}>
                          {r.fiddle[0] ? '✓' : '—'} {r.fiddle[1]}
                        </span>
                      </td>
                      <td>
                        <span className={r.tm[0] ? 'exm-badge-yes' : 'exm-badge-no'}>
                          {r.tm[0] ? '✓' : '—'} {r.tm[1]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      )}

      <MarketingFooter
        onReplayLogo={() => {
          switchTab('overview');
          setReplayToken((n) => n + 1);
        }}
        reduceMotion={reduceMotion}
        onToggleMotion={() => setReduceMotion((v) => !v)}
      />
    </div>
  );
}
