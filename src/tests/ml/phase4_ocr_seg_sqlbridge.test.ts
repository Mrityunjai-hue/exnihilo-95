import { describe, expect, it } from 'vitest';
import { buildOcrSqliteSql, extractOcrStructure, parseOcrLinesToTable, resolveTesseractCreateWorker } from '../../engine/ml/cv/ocrEngine';
import { compositeSegmentationMask } from '../../engine/ml/cv/segmenterEngine';

describe('Phase 4: Local OCR table parser & safe SQLite writer', () => {
  it('resolves Tesseract createWorker from both named and default ESM exports', () => {
    const dummy = async () => ({});
    expect(resolveTesseractCreateWorker({ createWorker: dummy })).toBe(dummy);
    expect(resolveTesseractCreateWorker({ default: { createWorker: dummy } })).toBe(dummy);
    expect(() => resolveTesseractCreateWorker({})).toThrow(/createWorker/);
  });

  it('extracts lines & words from nested Tesseract v5 blocks or plain text fallback', () => {
    const fromBlocks = extractOcrStructure({
      confidence: 88,
      blocks: [
        {
          paragraphs: [
            {
              lines: [
                {
                  text: 'Total $20.52',
                  confidence: 94,
                  words: [
                    { text: 'Total', confidence: 95 },
                    { text: '$20.52', confidence: 93 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(fromBlocks.lines.map((l) => l.text)).toEqual(['Total $20.52']);
    expect(fromBlocks.words.map((w) => w.text)).toEqual(['Total', '$20.52']);

    const fromText = extractOcrStructure({ text: 'Line one\nLine two\n', confidence: 77 });
    expect(fromText.lines.map((l) => l.text)).toEqual(['Line one', 'Line two']);
  });

  it('parses key-value receipt lines with prices and totals', () => {
    const parsed = parseOcrLinesToTable([
      { text: 'Espresso Double $4.50', confidence: 92 },
      { text: 'Almond Croissant $5.25', confidence: 88 },
      { text: 'Total: $9.75', confidence: 95 },
    ]);
    expect(parsed.mode).toBe('key_value');
    expect(parsed.columns).toEqual(['field_or_item', 'value', 'confidence']);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]).toEqual(['Espresso Double', '$4.50', '92']);
    expect(parsed.rows[2]).toEqual(['Total', '$9.75', '95']);
  });

  it('parses pipe- and multi-space-delimited tabular rows', () => {
    const parsed = parseOcrLinesToTable([
      { text: 'Item | Qty | Price', confidence: 90 },
      { text: 'Latte | 2 | 11.00', confidence: 87 },
      { text: 'Muffin | 1 | 3.50', confidence: 84 },
    ]);
    expect(parsed.mode).toBe('table');
    expect(parsed.columns).toEqual(['col_1', 'col_2', 'col_3']);
    expect(parsed.rows[1]).toEqual(['Latte', '2', '11.00']);
  });

  it('falls back to indexed lines and handles empty input cleanly', () => {
    const empty = parseOcrLinesToTable([]);
    expect(empty.mode).toBe('lines');
    expect(empty.rows).toHaveLength(0);

    const plain = parseOcrLinesToTable([
      { text: 'Meeting notes from Monday standup', confidence: 79.6 },
      { text: 'Action item finalize schema migration', confidence: 82.1 },
    ]);
    expect(plain.mode).toBe('lines');
    expect(plain.rows[0]).toEqual(['1', 'Meeting notes from Monday standup', '80']);
    expect(plain.rows[1]).toEqual(['2', 'Action item finalize schema migration', '82']);
  });

  it('sanitizes table/column identifiers and escapes single quotes against SQL injection', () => {
    const parsed = {
      columns: ['item name', 'note; DROP TABLE users;--'],
      rows: [["O'Brien's Coffee", "'; DELETE FROM t; --"]],
      mode: 'table' as const,
    };
    const { tableName, statements } = buildOcrSqliteSql('receipt-2026; DROP TABLE x', parsed);
    expect(tableName).toMatch(/^[a-zA-Z_][a-zA-Z0-9_]*$/);
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain(`DROP TABLE IF EXISTS "${tableName}"`);
    expect(statements[1]).toContain("'O''Brien''s Coffee'");
    expect(statements[1]).toContain("'''; DELETE FROM t; --'");
  });
});

describe('Phase 4: Segmentation mask compositor (cutout / blur / mask)', () => {
  const src = new Uint8ClampedArray([
    200, 100, 50, 255, // px 0: low prob (BG)
    100, 150, 200, 255, // px 1: mid prob (feather edge)
    50, 200, 100, 255, // px 2: high prob (FG)
    20, 40, 60, 255, // px 3: high prob (FG)
  ]);
  const blur = new Uint8ClampedArray([
    10, 10, 10, 255,
    20, 20, 20, 255,
    30, 30, 30, 255,
    40, 40, 40, 255,
  ]);
  const probs = new Float32Array([0.1, 0.5, 0.9, 0.95]);

  it('computes exact cutout alpha, foregroundPct, and 10-bin histogram sum', () => {
    const res = compositeSegmentationMask(src, blur, probs, 2, 2, 'cutout', 0.5, 0.14);
    expect(res.foregroundPct).toBeCloseTo(75, 5); // 0.5, 0.9, 0.95 >= 0.5
    expect(res.bins.reduce((a, b) => a + b, 0)).toBe(4);
    expect(res.outRgba[3]).toBe(0); // BG transparent
    expect(res.outRgba[7]).toBeGreaterThan(100); // mid feathered
    expect(res.outRgba[7]).toBeLessThan(155);
    expect(res.outRgba[11]).toBe(255); // FG opaque
    expect(res.outRgba[15]).toBe(255); // FG opaque
  });

  it('blends sharp foreground over blurred background in blur mode', () => {
    const res = compositeSegmentationMask(src, blur, probs, 2, 2, 'blur', 0.5, 0.14);
    expect(res.outRgba[0]).toBe(10); // BG uses blur pixel
    expect(res.outRgba[3]).toBe(255);
    expect(res.outRgba[8]).toBe(50); // FG uses src pixel
    expect(res.outRgba[11]).toBe(255);
  });

  it('renders opaque visualization in mask mode', () => {
    const res = compositeSegmentationMask(src, null, probs, 2, 2, 'mask', 0.5, 0.14);
    expect(res.outRgba[3]).toBe(255);
    expect(res.outRgba[11]).toBe(255);
    expect(res.outRgba[9]).toBeGreaterThan(res.outRgba[1]); // FG brighter green/cyan than BG
  });
});
