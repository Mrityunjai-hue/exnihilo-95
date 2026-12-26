/**
 * src/engine/ml/cv/ocrEngine.ts — Real Local OCR / Document Extract (Tesseract.js v5 CDN WASM)
 *
 * Zero upfront npm bundle weight: dynamically imports official Tesseract.js v5 ESM worker
 * strictly when the user clicks "Extract Text (OCR)".
 * Never returns fake text if offline or CDN-blocked — throws a clear error message instead.
 */

import { sanitizeSqlIdentifier } from '../../../utils/mlValidation';

export type OcrLang = 'eng' | 'spa' | 'fra' | 'deu' | 'hin';

export interface OcrWordItem {
  text: string;
  confidence: number; // 0..100
}

export interface OcrLineItem {
  text: string;
  confidence: number; // 0..100
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrExtractResult {
  lang: OcrLang;
  fullText: string;
  avgConfidence: number; // 0..100
  elapsedMs: number;
  lines: OcrLineItem[];
  words: OcrWordItem[];
  lowConfWordCount: number;
  wordConfBins: number[]; // 10 bins (0-10% .. 90-100%)
}

export interface ParsedOcrTable {
  columns: string[];
  rows: string[][];
  mode: 'table' | 'key_value' | 'lines';
}

interface TesseractRecognizeData {
  text?: string;
  confidence?: number;
  lines?: Array<{ text: string; confidence: number; bbox?: { x0: number; y0: number; x1: number; y1: number } }>;
  words?: Array<{ text: string; confidence: number }>;
  blocks?: Array<{
    paragraphs?: Array<{
      lines?: Array<{
        text: string;
        confidence: number;
        bbox?: { x0: number; y0: number; x1: number; y1: number };
        words?: Array<{ text: string; confidence: number }>;
      }>;
    }>;
  }>;
}

interface TesseractWorkerLike {
  recognize: (
    image: string | HTMLCanvasElement | HTMLImageElement,
    options?: Record<string, unknown>,
    output?: { text?: boolean; blocks?: boolean; hocr?: boolean; tsv?: boolean }
  ) => Promise<{ data: TesseractRecognizeData }>;
  terminate: () => Promise<unknown>;
}

type CreateWorkerFn = (
  langs: string,
  oem: number,
  opts: Record<string, unknown>
) => Promise<TesseractWorkerLike>;

const TESS_ESM_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';
const TESS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js';
const TESS_CORE_DIR = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0';

let cachedLang: OcrLang | null = null;
let cachedWorker: TesseractWorkerLike | null = null;

/** Handles jsDelivr's ESM bundle where Tesseract.js v5 attaches `createWorker` on `default`. */
export function resolveTesseractCreateWorker(mod: unknown): CreateWorkerFn {
  const m = mod as { createWorker?: unknown; default?: { createWorker?: unknown } } | null | undefined;
  const fn = typeof m?.createWorker === 'function' ? m.createWorker : m?.default?.createWorker;
  if (typeof fn !== 'function') {
    throw new Error('Loaded Tesseract.js module does not expose createWorker.');
  }
  return fn as CreateWorkerFn;
}

/** Extracts normalized lines/words from Tesseract v5 output (flat arrays, nested blocks, or text fallback). */
export function extractOcrStructure(data: TesseractRecognizeData): {
  lines: OcrLineItem[];
  words: OcrWordItem[];
} {
  const avg = Math.max(0, Math.min(100, Number(data.confidence) || 0));
  let rawLines = data.lines ?? [];
  let rawWords = data.words ?? [];

  if ((rawLines.length === 0 || rawWords.length === 0) && Array.isArray(data.blocks)) {
    const bLines: NonNullable<TesseractRecognizeData['lines']> = [];
    const bWords: NonNullable<TesseractRecognizeData['words']> = [];
    for (const blk of data.blocks) {
      for (const para of blk.paragraphs ?? []) {
        for (const ln of para.lines ?? []) {
          bLines.push(ln);
          if (Array.isArray(ln.words)) bWords.push(...ln.words);
        }
      }
    }
    if (rawLines.length === 0) rawLines = bLines;
    if (rawWords.length === 0) rawWords = bWords;
  }

  let lines: OcrLineItem[] = rawLines
    .map((l) => ({
      text: l.text.trim(),
      confidence: Math.max(0, Math.min(100, Number(l.confidence) || 0)),
      bbox: l.bbox ?? { x0: 0, y0: 0, x1: 0, y1: 0 },
    }))
    .filter((l) => l.text.length > 0);

  if (lines.length === 0 && data.text?.trim()) {
    lines = data.text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text) => ({ text, confidence: avg, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } }));
  }

  const words: OcrWordItem[] = rawWords
    .map((w) => ({
      text: w.text.trim(),
      confidence: Math.max(0, Math.min(100, Number(w.confidence) || 0)),
    }))
    .filter((w) => w.text.length > 0);

  return { lines, words };
}

/** Runs real Tesseract.js v5 WASM OCR on an image dataUrl or canvas. */
export async function runLocalOcr(
  source: string | HTMLCanvasElement | HTMLImageElement,
  lang: OcrLang = 'eng',
  onStatus?: (msg: string, progress?: number) => void
): Promise<OcrExtractResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    if (!cachedWorker || cachedLang !== lang) {
      if (cachedWorker) {
        await cachedWorker.terminate().catch(() => {});
        cachedWorker = null;
      }
      onStatus?.(`Loading Tesseract.js v5 OCR (${lang})…`, 0.08);
      const mod = await import(/* webpackIgnore: true */ TESS_ESM_URL);
      const createWorker = resolveTesseractCreateWorker(mod);
      cachedWorker = await createWorker(lang, 1, {
        workerPath: TESS_WORKER_URL,
        corePath: TESS_CORE_DIR,
        logger: (m: { status?: string; progress?: number }) => {
          if (m.status) {
            onStatus?.(
              `${m.status}${typeof m.progress === 'number' ? ` (${Math.round(m.progress * 100)}%)` : ''}`,
              m.progress
            );
          }
        },
      });
      cachedLang = lang;
    }

    onStatus?.('Recognizing text…', 0.4);
    const { data } = await cachedWorker.recognize(source, {}, { text: true, blocks: true });
    const { lines, words } = extractOcrStructure(data);

    const wordConfBins = new Array<number>(10).fill(0);
    let lowConfWordCount = 0;
    for (const w of words) {
      wordConfBins[Math.min(9, Math.floor(w.confidence / 10))]++;
      if (w.confidence < 65) lowConfWordCount++;
    }

    return {
      lang,
      fullText: (data.text ?? '').trim(),
      avgConfidence: Math.max(0, Math.min(100, Number(data.confidence) || 0)),
      elapsedMs: Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)),
      lines,
      words,
      lowConfWordCount,
      wordConfBins,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'OCR engine failed to load.';
    const netHint = /fetch|network|import|load|cors|404|offline/i.test(raw)
      ? ' Check internet for first-time ~12 MB language pack download.'
      : '';
    throw new Error(`OCR failed: ${raw}${netHint}`);
  }
}

/**
 * Pure parser turning extracted OCR lines into clean SQLite-ready rows & columns.
 * Detects key-value receipts (`Item: $4.50`), delimited/multi-space tables, or plain indexed lines.
 */
export function parseOcrLinesToTable(lines: Array<{ text: string; confidence: number }>): ParsedOcrTable {
  const clean = lines.map((l) => ({ text: l.text.trim(), conf: Math.round(l.confidence) })).filter((l) => l.text.length > 0);
  if (clean.length === 0) return { columns: ['line_no', 'text', 'confidence'], rows: [], mode: 'lines' };

  // 1) Explicit pipe / tab / 3+-column multi-space tabular rows first so rows ending in numbers aren't misread as key-value
  const splitRows = clean.map((l) => l.text.split(/\s{2,}|\t|\|/).map((s) => s.trim()).filter(Boolean));
  const explicitTableCount = clean.filter((l, i) => (l.text.includes('|') || l.text.includes('\t')) && splitRows[i].length >= 2).length;
  const wideTableCount = splitRows.filter((r) => r.length >= 3).length;
  if ((explicitTableCount >= 2 && explicitTableCount / clean.length >= 0.5) || (wideTableCount >= 2 && wideTableCount / clean.length >= 0.5)) {
    const maxCols = Math.min(8, Math.max(...splitRows.map((r) => r.length)));
    const columns = Array.from({ length: maxCols }, (_, i) => `col_${i + 1}`);
    const rows = splitRows.map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ''));
    return { columns, rows, mode: 'table' };
  }

  // 2) Receipt / Key-Value pattern (`Label: Value` or `Item   $12.50`)
  const kvMatches = clean.map((l) => {
    const colon = l.text.match(/^([^:]{2,40}):\s*(.+)$/);
    if (colon) return [colon[1].trim(), colon[2].trim(), String(l.conf)];
    const price = l.text.match(/^(.{2,36}?)\s+([$₹€£]?\d+(?:[.,]\d{1,2})?)$/);
    if (price) return [price[1].trim(), price[2].trim(), String(l.conf)];
    return null;
  });
  const kvCount = kvMatches.filter(Boolean).length;
  if (kvCount >= 2 && kvCount / clean.length >= 0.5) {
    return {
      columns: ['field_or_item', 'value', 'confidence'],
      rows: kvMatches.map((m, i) => m ?? [clean[i].text, '', String(clean[i].conf)]),
      mode: 'key_value',
    };
  }

  // 3) Remaining 2-column multi-space rows
  const multiCount = splitRows.filter((r) => r.length >= 2).length;
  if (multiCount >= 2 && multiCount / clean.length >= 0.5) {
    const maxCols = Math.min(8, Math.max(...splitRows.map((r) => r.length)));
    const columns = Array.from({ length: maxCols }, (_, i) => `col_${i + 1}`);
    const rows = splitRows.map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ''));
    return { columns, rows, mode: 'table' };
  }

  return {
    columns: ['line_no', 'text', 'confidence'],
    rows: clean.map((l, i) => [String(i + 1), l.text, String(l.conf)]),
    mode: 'lines',
  };
}

/** Builds parameterized-free safe escaped SQLite DDL + INSERT statements for the extracted table. */
export function buildOcrSqliteSql(rawTableName: string, table: ParsedOcrTable): { tableName: string; statements: string[] } {
  const tableName = sanitizeSqlIdentifier(rawTableName, 'ocr_extract');
  const cols = table.columns.map((c, i) => sanitizeSqlIdentifier(c, `col_${i + 1}`));
  const esc = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const ddl = `DROP TABLE IF EXISTS "${tableName}"; CREATE TABLE "${tableName}" (${cols.map((c) => `"${c}" TEXT`).join(', ')});`;
  const inserts = table.rows.slice(0, 500).map(
    (r) => `INSERT INTO "${tableName}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => esc(r[i] ?? '')).join(', ')});`
  );
  return { tableName, statements: [ddl, ...inserts] };
}
