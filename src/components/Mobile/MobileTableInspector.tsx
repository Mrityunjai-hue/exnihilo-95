'use client';

/**
 * MobileTableInspector.tsx — Flagship Table Detail Bottom Sheet
 */

import React, { useEffect, useState } from 'react';
import { ResponsiveSheet } from '../Common/ResponsiveSheet';
import type { TableEntryDTO } from '../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import { tokenizeSql } from '../../utils/sqlTokenizer';

interface MobileTableInspectorProps {
  table: TableEntryDTO | null;
  onClose: () => void;
  onRunSelect: (tableName: string) => void;
  onEnrichWithAi: (tableName: string) => void;
  onDropTable: (tableName: string) => void;
  onCopyNotice?: (label: string) => void;
}

export const MobileTableInspector: React.FC<MobileTableInspectorProps> = ({
  table,
  onClose,
  onRunSelect,
  onEnrichWithAi,
  onDropTable,
  onCopyNotice,
}) => {
  const [previewRows, setPreviewRows] = useState<unknown[][]>([]);
  const [previewCols, setPreviewCols] = useState<string[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);

  useEffect(() => {
    setConfirmDrop(false);
    if (!table) return;
    let active = true;
    setPreviewCols((table.columns || []).map((c) => c.name));
    setPreviewRows(Array.isArray(table.sampleRows) ? table.sampleRows : []);
    setLoadingPreview(true);

    sqlWorkerClient
      .execute(`SELECT * FROM "${table.tableName.replace(/"/g, '""')}" LIMIT 50;`, 'SQLite')
      .then((res) => {
        if (!active || !res?.ok) return;
        if (res.columns?.length) setPreviewCols(res.columns);
        if (Array.isArray(res.rows)) setPreviewRows(res.rows);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingPreview(false); });

    return () => { active = false; };
  }, [table]);

  useEffect(() => {
    if (!confirmDrop) return;
    const t = setTimeout(() => setConfirmDrop(false), 3200);
    return () => clearTimeout(t);
  }, [confirmDrop]);

  if (!table) return null;

  return (
    <ResponsiveSheet
      isOpen={Boolean(table)}
      onClose={onClose}
      title={table.tableName}
      subtitle={`${table.rowCount} rows · ${table.columns.length} cols · ${table.source || 'inferred'}`}
      footer={
        <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ex-pill-primary"
            style={{ flex: 1, minHeight: '38px' }}
            onClick={() => { onRunSelect(table.tableName); onClose(); }}
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>
            <span>Query Table</span>
          </button>
          <button
            type="button"
            className="ex-pill-btn"
            style={{ flex: 1, minHeight: '38px', color: 'var(--m-ai)', borderColor: 'rgba(167,139,250,0.3)' }}
            onClick={() => { onEnrichWithAi(table.tableName); onClose(); }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></svg>
            <span>Enrich</span>
          </button>
          <button
            type="button"
            className={`ex-pill-danger ${confirmDrop ? 'is-armed' : ''}`.trim()}
            style={{ minHeight: '38px', padding: '0 14px' }}
            onClick={() => {
              if (!confirmDrop) { setConfirmDrop(true); return; }
              onDropTable(table.tableName);
              onClose();
            }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
            <span>{confirmDrop ? 'Confirm' : 'Delete'}</span>
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--m-ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '7px' }}>
            Columns
          </div>
          <div style={{ background: 'var(--m-elev)', border: '1px solid var(--m-hair)', borderRadius: '15px', overflow: 'hidden' }}>
            {table.columns.map((c, idx) => (
              <div
                key={c.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '12px',
                  padding: '9px 13px',
                  borderBottom: idx === table.columns.length - 1 ? 'none' : '1px solid var(--m-hair)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontFamily: 'var(--m-mono)', color: 'var(--m-ink)' }}>
                  {c.isPrimaryKey && (
                    <span style={{ fontSize: '8.5px', background: 'var(--m-accent-soft)', color: 'var(--m-kw)', padding: '1.5px 5px', borderRadius: '4px', fontWeight: 700 }}>PK</span>
                  )}
                  {c.isForeignKey && (
                    <span style={{ fontSize: '8.5px', background: 'var(--m-ai-soft)', color: 'var(--m-ai)', padding: '1.5px 5px', borderRadius: '4px', fontWeight: 700 }}>FK</span>
                  )}
                  <span>{c.name}</span>
                </div>
                <span style={{ fontSize: '10.5px', fontFamily: 'var(--m-mono)', color: 'var(--m-ink-3)' }}>{c.logicalType || c.sqliteType}</span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--m-ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '7px', display: 'flex', justifyContent: 'space-between' }}>
            <span>Preview ({previewRows.length} rows)</span>
            {loadingPreview && <span style={{ fontWeight: 500, textTransform: 'none' }}>Loading…</span>}
          </div>
          <div
            className="ex-scroll-fade-x"
            style={{
              background: 'var(--m-elev)',
              border: '1px solid var(--m-hair)',
              borderRadius: '15px',
              maxHeight: '240px',
              overflowX: 'auto',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11.4px', fontFamily: 'var(--m-mono)', whiteSpace: 'nowrap' }}>
              <thead style={{ position: 'sticky', top: 0, background: 'var(--m-soft)', zIndex: 1 }}>
                <tr>
                  <th style={{ borderBottom: '1px solid var(--m-hair)', padding: '8px 8px', textAlign: 'center', color: 'var(--m-ink-3)', fontSize: '9.5px' }}>#</th>
                  {previewCols.map((col, idx) => (
                    <th key={idx} style={{ borderBottom: '1px solid var(--m-hair)', padding: '8px 11px', textAlign: 'left', color: 'var(--m-ink-3)', fontSize: '9.5px', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, rIdx) => (
                  <tr key={rIdx} style={{ background: rIdx % 2 === 0 ? 'transparent' : 'var(--m-row-alt)' }}>
                    <td style={{ borderBottom: rIdx === previewRows.length - 1 ? 'none' : '1px solid var(--m-hair)', padding: '7.5px 8px', textAlign: 'center', color: 'var(--m-ink-3)', fontSize: '10px' }}>
                      {rIdx + 1}
                    </td>
                    {previewCols.map((_, cIdx) => {
                      const val = Array.isArray(row) ? row[cIdx] : undefined;
                      const isNum = typeof val === 'number';
                      return (
                        <td
                          key={cIdx}
                          style={{
                            borderBottom: rIdx === previewRows.length - 1 ? 'none' : '1px solid var(--m-hair)',
                            padding: '7.5px 11px',
                            textAlign: isNum ? 'right' : 'left',
                            fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                            color: val == null ? 'var(--m-ink-3)' : 'var(--m-ink)',
                          }}
                        >
                          {val == null ? <span style={{ opacity: 0.65, fontStyle: 'italic', fontSize: '10px' }}>NULL</span> : String(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {table.ddl && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
              <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--m-ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>DDL</span>
              <button
                type="button"
                className="ex-m-act"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    navigator.clipboard.writeText(table.ddl || '');
                    onCopyNotice?.('Copied table DDL');
                  }
                }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                <span>Copy</span>
              </button>
            </div>
            <pre
              className="ex-m-code-pad"
              style={{
                margin: 0,
                padding: '11px 13px',
                borderRadius: '14px',
                background: 'var(--m-elev)',
                border: '1px solid var(--m-hair)',
                fontSize: '10.8px',
                fontFamily: 'var(--m-mono)',
                lineHeight: 1.6,
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                color: 'var(--m-ink)',
              }}
            >
              {tokenizeSql(table.ddl).map((tk, i) => (
                <span
                  key={i}
                  style={{
                    color:
                      tk.kind === 'keyword' ? 'var(--m-kw)'
                        : tk.kind === 'string' ? 'var(--m-str)'
                          : tk.kind === 'number' ? 'var(--m-num)'
                            : tk.kind === 'operator' ? 'var(--m-op)'
                              : 'var(--m-ink)',
                    fontWeight: tk.kind === 'keyword' ? 550 : 400,
                  }}
                >
                  {tk.text}
                </span>
              ))}
            </pre>
          </div>
        )}
      </div>
    </ResponsiveSheet>
  );
};
