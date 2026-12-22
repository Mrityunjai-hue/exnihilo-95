import { describe, expect, it } from 'vitest';
import {
  buildDefaultNotebooksState,
  exportNotebookAsIpynb,
  exportNotebookAsSqlnb,
  parseImportedNotebookFile,
} from '../../utils/notebookStorage';
import { EXTENSION_CATALOG, getExtensionById } from '../../extensions/registry';

describe('SQL Notebook Storage & Extension Registration', () => {
  it('registers exnihilo.notebook in the Extensions Marketplace catalog', () => {
    const ext = getExtensionById('exnihilo.notebook');
    expect(ext).toBeDefined();
    expect(ext?.defaultInstalled).toBe(true);
    expect(ext?.contributes.railViews?.some((r) => r.id === 'notebook')).toBe(true);
    expect(EXTENSION_CATALOG.filter((e) => e.id === 'exnihilo.notebook')).toHaveLength(1);
  });

  it('round-trips .sqlnb export and import cleanly without losing cells', () => {
    const store = buildDefaultNotebooksState();
    const doc = store.notebooks[0];
    const json = exportNotebookAsSqlnb(doc);
    const parsed = parseImportedNotebookFile('revenue.sqlnb', json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.notebook.title).toBe(doc.title);
      expect(parsed.notebook.cells.length).toBe(doc.cells.length);
      expect(parsed.notebook.cells[0].type).toBe('markdown');
      expect(parsed.notebook.cells[1].type).toBe('sql');
    }
  });

  it('exports valid nbformat v4.5 .ipynb JSON with table/error outputs and imports it back', () => {
    const doc = buildDefaultNotebooksState().notebooks[0];
    const sqlCellId = doc.cells[1].id;
    const ipynbRaw = exportNotebookAsIpynb(doc, {
      [sqlCellId]: {
        status: 'success',
        executionCount: 1,
        execMs: 3.5,
        error: null,
        result: {
          ok: true,
          columns: ['name', 'revenue'],
          rows: [['Alice', 120.5]],
          rowCount: 1,
          executionTimeMs: 3.5,
          inferredTables: ['customers'],
          reusedTables: [],
        },
      },
    });

    const ipynb = JSON.parse(ipynbRaw);
    expect(ipynb.nbformat).toBe(4);
    expect(ipynb.cells[1].cell_type).toBe('code');
    expect(ipynb.cells[1].execution_count).toBe(1);
    expect(ipynb.cells[1].outputs[0].data['text/html'][0]).toContain('<td>Alice</td>');

    const reimported = parseImportedNotebookFile('shared.ipynb', ipynbRaw);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.notebook.cells.length).toBe(doc.cells.length);
      expect(reimported.notebook.cells[1].type).toBe('sql');
    }
  });

  it('rejects malformed JSON and caps excessive cell imports safely', () => {
    const bad = parseImportedNotebookFile('bad.sqlnb', '{ not json');
    expect(bad.ok).toBe(false);

    const huge = JSON.stringify({
      cells: Array.from({ length: 140 }, (_, i) => ({
        type: i % 2 === 0 ? 'sql' : 'markdown',
        source: 'SELECT 1;',
      })),
    });
    const res = parseImportedNotebookFile('huge.sqlnb', huge);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.notebook.cells.length).toBe(100);
    }
  });
});
