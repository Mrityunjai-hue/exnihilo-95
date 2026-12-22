/**
 * notebookStorage.ts — Quota-safe localStorage persistence & .sqlnb / .ipynb import/export
 *
 * Persists ONLY notebook definitions & cell source (never cached result rows)
 * so large query results cannot trigger QuotaExceededError.
 */

import type { Dialect } from '../engine/parser';
import type {
  CellRuntimeState,
  NotebookCell,
  NotebookDocumentV1,
  NotebooksStoreV1,
} from '../types/notebook';

export const NOTEBOOKS_STORAGE_KEY = 'exnihilo_notebooks_v1';
const MAX_NOTEBOOKS = 20;
const MAX_CELLS_PER_NOTEBOOK = 100;
const MAX_CELL_CHARS = 50_000;
const MAX_STORAGE_BYTES = 350_000;

export function makeNotebookId(prefix = 'nb'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createStarterNotebook(): NotebookDocumentV1 {
  return {
    id: 'nb_starter',
    title: 'revenue_investigation.sqlnb',
    dialect: 'PostgreSQL',
    updatedAt: new Date().toISOString(),
    cells: [
      {
        id: 'cell_md_1',
        type: 'markdown',
        source:
          '# Zero-Schema SQL Notebook\n\nRun each SQL cell sequentially with **`Shift + Enter`** (run & advance) or click **Run All**. Tables created or synthesized in `In [1]:` stay live for downstream cells.',
      },
      {
        id: 'cell_sql_1',
        type: 'sql',
        source: `SELECT
  c.name AS customer_name,
  COUNT(o.id) AS total_orders,
  ROUND(SUM(o.total), 2) AS revenue
FROM customers c
INNER JOIN orders o ON c.id = o.customer_id
GROUP BY c.name
ORDER BY revenue DESC
LIMIT 8;`,
      },
      {
        id: 'cell_md_2',
        type: 'markdown',
        source: '### Downstream Follow-Up\n\nNotice `customers` and `orders` now exist in the live kernel — run `In [2]:` to summarize the exact synthesized dataset.',
      },
      {
        id: 'cell_sql_2',
        type: 'sql',
        source: `SELECT
  COUNT(*) AS total_orders,
  ROUND(AVG(total), 2) AS avg_order_value,
  ROUND(MAX(total), 2) AS largest_order
FROM orders;`,
      },
    ],
  };
}

export function createBlankNotebook(index = 1, dialect?: Dialect): NotebookDocumentV1 {
  return {
    id: makeNotebookId('nb'),
    title: `notebook_${index}.sqlnb`,
    dialect,
    updatedAt: new Date().toISOString(),
    cells: [
      {
        id: makeNotebookId('cell'),
        type: 'markdown',
        source: `## Notebook ${index}\n\nDocument your analysis notes and run SQL cells below.`,
      },
      {
        id: makeNotebookId('cell'),
        type: 'sql',
        source: `SELECT * FROM flights LIMIT 12;`,
      },
    ],
  };
}

function sanitizeCell(raw: unknown, idx: number): NotebookCell | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'markdown' ? 'markdown' : 'sql';
  const source = typeof obj.source === 'string'
    ? obj.source.slice(0, MAX_CELL_CHARS)
    : Array.isArray(obj.source)
      ? obj.source.filter((s) => typeof s === 'string').join('').slice(0, MAX_CELL_CHARS)
      : '';
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : makeNotebookId(`cell${idx}`),
    type,
    source,
    collapsed: Boolean(obj.collapsed),
  };
}

export function buildDefaultNotebooksState(): NotebooksStoreV1 {
  const starter = createStarterNotebook();
  return {
    schemaVersion: 1,
    activeNotebookId: starter.id,
    notebooks: [starter],
  };
}

export function loadNotebooksState(): NotebooksStoreV1 {
  const defaults = buildDefaultNotebooksState();
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = localStorage.getItem(NOTEBOOKS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<NotebooksStoreV1>;
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1 || !Array.isArray(parsed.notebooks)) {
      return defaults;
    }

    const valid: NotebookDocumentV1[] = [];
    for (const nb of parsed.notebooks.slice(0, MAX_NOTEBOOKS)) {
      if (!nb || typeof nb !== 'object' || !Array.isArray(nb.cells)) continue;
      const cells = nb.cells
        .slice(0, MAX_CELLS_PER_NOTEBOOK)
        .map((c, i) => sanitizeCell(c, i))
        .filter((c): c is NotebookCell => Boolean(c));
      if (cells.length === 0) continue;
      valid.push({
        id: typeof nb.id === 'string' && nb.id ? nb.id : makeNotebookId('nb'),
        title: typeof nb.title === 'string' && nb.title.trim() ? nb.title.trim().slice(0, 80) : 'untitled.sqlnb',
        dialect: nb.dialect,
        updatedAt: typeof nb.updatedAt === 'string' ? nb.updatedAt : new Date().toISOString(),
        cells,
      });
    }

    if (valid.length === 0) return defaults;
    const activeNotebookId = valid.some((n) => n.id === parsed.activeNotebookId)
      ? String(parsed.activeNotebookId)
      : valid[0].id;

    return { schemaVersion: 1, activeNotebookId, notebooks: valid };
  } catch {
    return defaults;
  }
}

export function saveNotebooksState(store: NotebooksStoreV1): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const minimal: NotebooksStoreV1 = {
      schemaVersion: 1,
      activeNotebookId: store.activeNotebookId,
      notebooks: store.notebooks.slice(0, MAX_NOTEBOOKS).map((n) => ({
        id: n.id,
        title: n.title,
        dialect: n.dialect,
        updatedAt: n.updatedAt,
        cells: n.cells.slice(0, MAX_CELLS_PER_NOTEBOOK).map((c) => ({
          id: c.id,
          type: c.type,
          source: c.source.slice(0, MAX_CELL_CHARS),
          ...(c.collapsed ? { collapsed: true } : {}),
        })),
      })),
    };
    const json = JSON.stringify(minimal);
    if (json.length * 2 <= MAX_STORAGE_BYTES) {
      localStorage.setItem(NOTEBOOKS_STORAGE_KEY, json);
    }
  } catch {
    // Ignore storage quota / private-browsing failures safely
  }
}

export function exportNotebookAsSqlnb(doc: NotebookDocumentV1): string {
  return JSON.stringify(
    {
      format: 'exnihilo.sqlnb',
      schemaVersion: 1,
      title: doc.title,
      dialect: doc.dialect,
      exportedAt: new Date().toISOString(),
      cells: doc.cells.map((c) => ({ id: c.id, type: c.type, source: c.source })),
    },
    null,
    2
  );
}

function escapeHtmlCell(val: unknown): string {
  return String(val ?? 'NULL')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function exportNotebookAsIpynb(
  doc: NotebookDocumentV1,
  runtimes: Record<string, CellRuntimeState>
): string {
  const ipynb = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: {
        name: 'exnihilo-sql',
        display_name: `ExNihilo SQL (${doc.dialect || 'PostgreSQL'})`,
        language: 'sql',
      },
      language_info: { name: 'sql' },
    },
    cells: doc.cells.map((cell) => {
      const lines = cell.source.split('\n').map((line, i, arr) => (i < arr.length - 1 ? `${line}\n` : line));
      if (cell.type === 'markdown') {
        return { cell_type: 'markdown', metadata: {}, source: lines };
      }
      const rt = runtimes[cell.id];
      const outputs: unknown[] = [];
      if (rt?.error) {
        outputs.push({
          output_type: 'error',
          ename: 'SQLExecutionError',
          evalue: rt.error,
          traceback: [rt.error],
        });
      } else if (rt?.result && rt.result.columns.length > 0) {
        const header = rt.result.columns.join(' | ');
        const bodyLines = rt.result.rows.slice(0, 25).map((r) => r.map((v) => String(v ?? 'NULL')).join(' | '));
        const htmlHead = `<tr>${rt.result.columns.map((c) => `<th>${escapeHtmlCell(c)}</th>`).join('')}</tr>`;
        const htmlRows = rt.result.rows
          .slice(0, 25)
          .map((r) => `<tr>${r.map((v) => `<td>${escapeHtmlCell(v)}</td>`).join('')}</tr>`)
          .join('');
        outputs.push({
          output_type: 'execute_result',
          execution_count: rt.executionCount || 1,
          metadata: {},
          data: {
            'text/plain': [`${header}\n${bodyLines.join('\n')}`],
            'text/html': [`<table><thead>${htmlHead}</thead><tbody>${htmlRows}</tbody></table>`],
          },
        });
      }
      return {
        cell_type: 'code',
        execution_count: rt?.executionCount ?? null,
        metadata: {},
        source: lines,
        outputs,
      };
    }),
  };
  return JSON.stringify(ipynb, null, 2);
}

export function parseImportedNotebookFile(
  filename: string,
  rawText: string
): { ok: true; notebook: NotebookDocumentV1 } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.cells)) {
      return { ok: false, error: 'Invalid notebook JSON: missing cells array.' };
    }

    const cells: NotebookCell[] = [];
    for (let i = 0; i < Math.min(parsed.cells.length, MAX_CELLS_PER_NOTEBOOK); i++) {
      const rawCell = parsed.cells[i] as Record<string, unknown> | null;
      if (!rawCell || typeof rawCell !== 'object') continue;
      // Support both native .sqlnb (`type: 'sql'|'markdown'`) and Jupyter .ipynb (`cell_type: 'code'|'markdown'`)
      const normalizedType =
        rawCell.type === 'markdown' || rawCell.cell_type === 'markdown' ? 'markdown' : 'sql';
      const normalized = sanitizeCell({ ...rawCell, type: normalizedType }, i);
      if (normalized) cells.push(normalized);
    }

    if (cells.length === 0) {
      return { ok: false, error: 'Notebook file contains zero valid cells.' };
    }

    const cleanName = filename.trim() ? filename.trim().replace(/\.(json)$/i, '.sqlnb') : 'imported.sqlnb';
    return {
      ok: true,
      notebook: {
        id: makeNotebookId('nb'),
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : cleanName,
        dialect: typeof parsed.dialect === 'string' ? (parsed.dialect as Dialect) : undefined,
        updatedAt: new Date().toISOString(),
        cells,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to parse notebook file.' };
  }
}
