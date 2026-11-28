'use client';

/**
 * MobileTableInspector.tsx — Detailed Curved Table Sheet for Mobile Tables Tab
 * Shows columns (curved PK/FK badges), highlighted SQLite DDL with 1-tap copy,
 * live 50-row preview with NULL pills, and 2-tap safe Drop confirmation.
 */

import React, { useEffect, useState } from 'react';
import { ResponsiveSheet } from '../Common/ResponsiveSheet';
import type { TableEntryDTO } from '../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import {
  AlertHexIcon,
  CopilotPrismIcon,
  CopySheetsIcon,
  RunTriangleIcon,
  TrashCanIcon,
} from '../Brand/ExIcons';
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
      .finally(() => {
        if (active) setLoadingPreview(false);
      });

    return () => {
      active = false;
    };
  }, [table]);

  useEffect(() => {
    if (!confirmDrop) return;
    const t = setTimeout(() => setConfirmDrop(false), 3000);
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
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ex-pill-primary"
            style={{ flex: 1, minHeight: '40px', fontSize: '11px' }}
            onClick={() => {
              onRunSelect(table.tableName);
              onClose();
            }}
          >
            <RunTriangleIcon size={12} color="#ffffff" />
            <span>SELECT *</span>
          </button>
          <button
            type="button"
            className="ex-pill-btn"
            style={{ flex: 1, minHeight: '40px', fontSize: '11px', color: '#5b21b6' }}
            onClick={() => {
              onEnrichWithAi(table.tableName);
              onClose();
            }}
          >
            <CopilotPrismIcon size={14} color="#6b21a8" />
            <span>Enrich with AI</span>
          </button>
          <button
            type="button"
            className="ex-pill-btn"
            style={{
              minHeight: '40px',
              fontSize: '11px',
              color: confirmDrop ? '#ffffff' : '#b91c1c',
              backgroundColor: confirmDrop ? '#b91c1c' : '#d4d0c8',
              padding: '0 12px',
            }}
            onClick={() => {
              if (!confirmDrop) {
                setConfirmDrop(true);
                return;
              }
              onDropTable(table.tableName);
              onClose();
            }}
          >
            {confirmDrop ? <AlertHexIcon size={13} color="#ffffff" /> : <TrashCanIcon size={13} color="#b91c1c" />}
            <span>{confirmDrop ? 'Tap to Confirm Drop' : 'Drop'}</span>
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {/* Columns & Keys */}
        <div>
          <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#000080', marginBottom: '4px' }}>
            Columns & Constraints
          </div>
          <div className="win95-sunken" style={{ backgroundColor: '#fff', borderRadius: '10px', padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {table.columns.map((c) => (
              <div
                key={c.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '11px',
                  padding: '3px 6px',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontFamily: 'Consolas, monospace', fontWeight: 600 }}>
                  <span>{c.name}</span>
                  {c.isPrimaryKey && (
                    <span style={{ fontSize: '9px', background: '#fef08a', color: '#854d0e', padding: '1px 6px', borderRadius: '9999px', fontWeight: 800 }}>
                      PK
                    </span>
                  )}
                  {c.isForeignKey && (
                    <span style={{ fontSize: '9px', background: '#dbeafe', color: '#1e40af', padding: '1px 6px', borderRadius: '9999px', fontWeight: 800 }}>
                      FK → {c.referencesTable}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: '10px', color: '#475569', fontWeight: 600 }}>{c.logicalType || c.sqliteType}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Live 50-Row Preview */}
        <div>
          <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#000080', marginBottom: '4px', display: 'flex', justifyContent: 'space-between' }}>
            <span>Live Data Preview ({previewRows.length} rows)</span>
            {loadingPreview && <span style={{ fontSize: '10px', color: '#64748b' }}>Loading...</span>}
          </div>
          <div
            className="win95-sunken ex-scroll-fade-x"
            style={{
              backgroundColor: '#fff',
              borderRadius: '10px',
              maxHeight: '240px',
              overflowX: 'auto',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'Consolas, monospace', whiteSpace: 'nowrap' }}>
              <thead style={{ position: 'sticky', top: 0, backgroundColor: '#d4d0c8' }}>
                <tr>
                  <th style={{ border: '1px solid #808080', padding: '3px 6px', textAlign: 'center', color: '#475569', fontSize: '9.5px' }}>#</th>
                  {previewCols.map((col, idx) => (
                    <th key={idx} style={{ border: '1px solid #808080', padding: '3px 6px', textAlign: 'left', color: '#000' }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, rIdx) => (
                  <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#fff' : '#f8fafc' }}>
                    <td style={{ border: '1px solid #e2e8f0', padding: '3px 6px', textAlign: 'center', color: '#64748b', fontSize: '9.5px' }}>
                      {rIdx + 1}
                    </td>
                    {previewCols.map((_, cIdx) => {
                      const val = Array.isArray(row) ? row[cIdx] : undefined;
                      const isNum = typeof val === 'number';
                      return (
                        <td
                          key={cIdx}
                          style={{
                            border: '1px solid #e2e8f0',
                            padding: '3px 6px',
                            textAlign: isNum ? 'right' : 'left',
                            fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                            color: val == null ? '#64748b' : '#0f172a',
                          }}
                        >
                          {val == null ? (
                            <span style={{ background: '#f1f5f9', padding: '1px 5px', borderRadius: '9999px', fontSize: '9px' }}>NULL</span>
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Raw CREATE TABLE DDL */}
        {table.ddl && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#000080' }}>SQLite DDL</span>
              <button
                type="button"
                className="ex-pill-btn"
                style={{ minHeight: '26px', padding: '0 9px', fontSize: '10px' }}
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    navigator.clipboard.writeText(table.ddl || '');
                    onCopyNotice?.('Copied table DDL');
                  }
                }}
              >
                <CopySheetsIcon size={11} />
                <span>Copy DDL</span>
              </button>
            </div>
            <pre
              className="win95-sunken"
              style={{
                margin: 0,
                padding: '8px',
                borderRadius: '10px',
                backgroundColor: '#ffffff',
                fontSize: '10px',
                fontFamily: 'Consolas, monospace',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                color: '#0f172a',
              }}
            >
              {tokenizeSql(table.ddl).map((tk, i) => (
                <span
                  key={i}
                  style={{
                    color:
                      tk.kind === 'keyword'
                        ? '#000080'
                        : tk.kind === 'string'
                          ? '#047857'
                          : tk.kind === 'number'
                            ? '#7e22ce'
                            : tk.kind === 'operator'
                              ? '#b91c1c'
                              : '#0f172a',
                    fontWeight: tk.kind === 'keyword' ? 700 : 400,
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
