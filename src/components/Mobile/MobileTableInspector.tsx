'use client';

/**
 * MobileTableInspector.tsx — Detailed Table Sheet for Mobile Tables Tab
 * Shows columns (PK/FK badges), raw DDL, live 50-row preview, and Quick Actions.
 */

import React, { useEffect, useState } from 'react';
import { ResponsiveSheet } from '../Common/ResponsiveSheet';
import type { TableEntryDTO } from '../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';

interface MobileTableInspectorProps {
  table: TableEntryDTO | null;
  onClose: () => void;
  onRunSelect: (tableName: string) => void;
  onEnrichWithAi: (tableName: string) => void;
  onDropTable: (tableName: string) => void;
}

export const MobileTableInspector: React.FC<MobileTableInspectorProps> = ({
  table,
  onClose,
  onRunSelect,
  onEnrichWithAi,
  onDropTable,
}) => {
  const [previewRows, setPreviewRows] = useState<unknown[][]>([]);
  const [previewCols, setPreviewCols] = useState<string[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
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

  if (!table) return null;

  return (
    <ResponsiveSheet
      isOpen={Boolean(table)}
      onClose={onClose}
      title={`🗄️ ${table.tableName}`}
      subtitle={`${table.rowCount} rows · ${table.columns.length} cols · ${table.source || 'inferred'}`}
      footer={
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="win95-button"
            style={{ flex: 1, minHeight: '40px', fontWeight: 'bold', fontSize: '11px', color: '#15803d' }}
            onClick={() => {
              onRunSelect(table.tableName);
              onClose();
            }}
          >
            ▶ SELECT *
          </button>
          <button
            type="button"
            className="win95-button"
            style={{ flex: 1, minHeight: '40px', fontWeight: 'bold', fontSize: '11px', color: '#6b21a8' }}
            onClick={() => {
              onEnrichWithAi(table.tableName);
              onClose();
            }}
          >
            ✨ Enrich with AI
          </button>
          <button
            type="button"
            className="win95-button"
            style={{ minHeight: '40px', fontSize: '11px', color: '#b91c1c', padding: '0 10px' }}
            onClick={() => {
              onDropTable(table.tableName);
              onClose();
            }}
          >
            🗑 Drop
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
          <div className="win95-sunken" style={{ backgroundColor: '#fff', padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {table.columns.map((c) => (
              <div
                key={c.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '11px',
                  padding: '2px 4px',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontFamily: 'Consolas, monospace', fontWeight: 600 }}>
                  <span>{c.name}</span>
                  {c.isPrimaryKey && (
                    <span style={{ fontSize: '9px', background: '#fef08a', color: '#854d0e', padding: '0 4px', borderRadius: '3px', fontWeight: 800 }}>
                      PK
                    </span>
                  )}
                  {c.isForeignKey && (
                    <span style={{ fontSize: '9px', background: '#dbeafe', color: '#1e40af', padding: '0 4px', borderRadius: '3px', fontWeight: 800 }}>
                      FK → {c.referencesTable}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: '10px', color: '#475569' }}>{c.logicalType || c.sqliteType}</span>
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
            className="win95-sunken"
            style={{
              backgroundColor: '#fff',
              maxHeight: '240px',
              overflowX: 'auto',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'Consolas, monospace', whiteSpace: 'nowrap' }}>
              <thead style={{ position: 'sticky', top: 0, backgroundColor: '#d4d0c8' }}>
                <tr>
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
                    {previewCols.map((_, cIdx) => {
                      const val = Array.isArray(row) ? row[cIdx] : undefined;
                      return (
                        <td key={cIdx} style={{ border: '1px solid #e2e8f0', padding: '3px 6px', color: val == null ? '#94a3b8' : '#0f172a' }}>
                          {val == null ? 'NULL' : String(val)}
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
            <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#000080', marginBottom: '4px' }}>
              SQLite DDL
            </div>
            <pre
              className="win95-sunken"
              style={{
                margin: 0,
                padding: '6px',
                backgroundColor: '#ffffff',
                fontSize: '10px',
                fontFamily: 'Consolas, monospace',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                color: '#0f172a',
              }}
            >
              {table.ddl}
            </pre>
          </div>
        )}
      </div>
    </ResponsiveSheet>
  );
};
