/**
 * exportPack.ts — Lazy-loaded Export Studio Pro Marketplace Add-On
 * Formats query results into Markdown tables, SQL INSERTs, JSONL, or standalone HTML.
 */

function escapeSql(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val === 'boolean') return val ? '1' : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatAsMarkdown(columns: string[], rows: unknown[][]): string {
  const header = `| ${columns.join(' | ')} |`;
  const sep = `| ${columns.map(() => '---').join(' | ')} |`;
  const body = rows.map(
    (r) => `| ${columns.map((_, i) => String(r[i] ?? 'NULL').replace(/\|/g, '\\|')).join(' | ')} |`
  );
  return [header, sep, ...body].join('\n');
}

export function formatAsSqlInserts(columns: string[], rows: unknown[][], tableName = 'results'): string {
  const cols = columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
  return rows
    .map((r) => `INSERT INTO "${tableName}" (${cols}) VALUES (${columns.map((_, i) => escapeSql(r[i])).join(', ')});`)
    .join('\n');
}

export function formatAsJsonLines(columns: string[], rows: unknown[][]): string {
  return rows
    .map((r) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((c, i) => { obj[c] = r[i] ?? null; });
      return JSON.stringify(obj);
    })
    .join('\n');
}

export function formatAsHtmlReport(columns: string[], rows: unknown[][], title = 'ExNihilo Query Export'): string {
  const ths = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const trs = rows
    .map((r) => `<tr>${columns.map((_, i) => `<td>${r[i] === null || r[i] === undefined ? '<em>NULL</em>' : escapeHtml(r[i])}</td>`).join('')}</tr>`)
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:Inter,system-ui,sans-serif;padding:24px;background:#0e0f11;color:#f3f4f6}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:8px 12px;border-bottom:1px solid #2e323a;text-align:left}th{color:#9ca3af;font-weight:600;background:#17191d}</style></head><body><h2>${escapeHtml(title)}</h2><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain'): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
