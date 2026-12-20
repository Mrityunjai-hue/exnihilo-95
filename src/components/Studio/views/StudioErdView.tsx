'use client';

/**
 * StudioErdView.tsx — Native Interactive Schema Diagram / Visual ERD
 *
 * Uses `extractERDData` directly inside clean ExNihilo Studio cards,
 * hairline SVG Bezier FK links, pan/zoom controls, and right-side Inspector.
 */

import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { extractERDData, type ERDNode } from '../../../engine/erd_extractor';
import { ReadOnlyCatalogAdapter } from '../../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../../engine/worker/SQLWorkerClient';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioEmptyState,
  StudioInput,
} from '../ui';

export interface StudioErdViewProps {
  catalogSnapshot: any;
  onOpenQueryInStudio: (sql: string, title?: string) => void;
  onLoadSampleSchema: () => void;
}

export const StudioErdView: React.FC<StudioErdViewProps> = ({
  catalogSnapshot,
  onOpenQueryInStudio,
  onLoadSampleSchema,
}) => {
  const adapter = useMemo(() => new ReadOnlyCatalogAdapter(catalogSnapshot), [catalogSnapshot]);
  const graph = useMemo(() => extractERDData(adapter), [adapter]);

  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [zoom, setZoom] = useState(1);
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [samplePreview, setSamplePreview] = useState<{ cols: string[]; rows: unknown[][] } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null);

  const computeLayout = useCallback((nodes: ERDNode[]) => {
    const cols = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(nodes.length || 1))));
    const colBottom = new Array(cols).fill(48);
    const next: Record<string, { x: number; y: number }> = {};
    nodes.forEach((n, idx) => {
      const c = idx % cols;
      next[n.id] = { x: 48 + c * 330, y: colBottom[c] };
      colBottom[c] += 66 + Math.min(n.columns.length, 10) * 26 + 56;
    });
    return next;
  }, []);

  useEffect(() => {
    setPositions((prev) => {
      const missing = graph.nodes.some((n) => !prev[n.id]);
      if (missing || Object.keys(prev).length === 0) return computeLayout(graph.nodes);
      return prev;
    });
    if (!selectedId && graph.nodes.length > 0) setSelectedId(graph.nodes[0].id);
  }, [graph.nodes, selectedId, computeLayout]);

  useEffect(() => {
    if (!selectedId) {
      setSamplePreview(null);
      return;
    }
    let alive = true;
    sqlWorkerClient
      .execute(`SELECT * FROM "${selectedId}" LIMIT 5;`, 'SQLite')
      .then((res) => {
        if (!alive) return;
        if (res.ok) setSamplePreview({ cols: res.columns, rows: res.rows });
        else setSamplePreview(null);
      })
      .catch(() => {
        if (alive) setSamplePreview(null);
      });
    return () => { alive = false; };
  }, [selectedId]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const dx = (e.clientX - dragging.sx) / zoom;
      const dy = (e.clientY - dragging.sy) / zoom;
      setPositions((p) => ({
        ...p,
        [dragging.id]: { x: Math.max(16, dragging.ox + dx), y: Math.max(16, dragging.oy + dy) },
      }));
    };
    const onUp = () => setDragging(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, zoom]);

  const visibleNodes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return graph.nodes;
    return graph.nodes.filter((n) => n.tableName.toLowerCase().includes(q));
  }, [graph.nodes, filter]);

  const selectedNode = graph.nodes.find((n) => n.id === selectedId) || null;
  const relatedLinks = selectedNode
    ? graph.links.filter((l) => l.sourceTable === selectedNode.id || l.targetTable === selectedNode.id)
    : [];

  return (
    <div className="ex-view">
      <div className="ex-view-header">
        <div>
          <div className="ex-view-title">Schema Diagram (ERD)</div>
          <div className="ex-view-subtitle">
            {graph.nodes.length} tables · {graph.links.length} detected relationships
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StudioInput
            placeholder="Filter tables…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ width: 170 }}
          />
          <StudioButton size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}>
            −
          </StudioButton>
          <StudioBadge>{Math.round(zoom * 100)}%</StudioBadge>
          <StudioButton size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(2))))}>
            +
          </StudioButton>
          <StudioButton size="sm" variant="secondary" onClick={() => { setPositions(computeLayout(graph.nodes)); setZoom(1); }}>
            Auto Layout
          </StudioButton>
        </div>
      </div>

      {graph.nodes.length === 0 ? (
        <StudioEmptyState
          title="No tables yet"
          description="Run any SQL query or load a starter world to visualize tables and foreign key relationships interactively."
          action={
            <StudioButton variant="primary" size="sm" onClick={onLoadSampleSchema}>
              Load Sample Schema
            </StudioButton>
          }
        />
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          {/* Interactive Canvas */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              overflow: 'auto',
              background: 'var(--ex-bg-sidebar)',
              backgroundImage: 'radial-gradient(var(--ex-border-strong) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: 1400,
                height: 980,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
            >
              {/* Relationship Curves */}
              <svg width="1400" height="980" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                {graph.links.map((link) => {
                  const s = positions[link.sourceTable];
                  const t = positions[link.targetTable];
                  if (!s || !t) return null;
                  const x1 = s.x + 256;
                  const y1 = s.y + 44;
                  const x2 = t.x;
                  const y2 = t.y + 44;
                  const cx = (x1 + x2) / 2;
                  const active = selectedId === link.sourceTable || selectedId === link.targetTable;
                  return (
                    <path
                      key={link.id}
                      d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={active ? 'var(--ex-info)' : 'var(--ex-border-strong)'}
                      strokeWidth={active ? 2.2 : 1.5}
                      strokeDasharray={active ? undefined : '4 3'}
                    />
                  );
                })}
              </svg>

              {/* Draggable Table Cards */}
              {visibleNodes.map((node) => {
                const pos = positions[node.id] || { x: 40, y: 40 };
                const active = selectedId === node.id;
                return (
                  <div
                    key={node.id}
                    className="ex-card"
                    onClick={() => setSelectedId(node.id)}
                    style={{
                      position: 'absolute',
                      left: pos.x,
                      top: pos.y,
                      width: 256,
                      borderColor: active ? 'var(--ex-info)' : 'var(--ex-border-strong)',
                      boxShadow: active ? '0 0 0 1px var(--ex-info), 0 12px 28px rgba(0,0,0,0.28)' : '0 8px 20px rgba(0,0,0,0.18)',
                    }}
                  >
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(node.id);
                        setDragging({ id: node.id, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y });
                      }}
                      style={{
                        padding: '9px 12px',
                        borderBottom: '1px solid var(--ex-border-subtle)',
                        background: 'var(--ex-bg-sidebar)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'grab',
                        userSelect: 'none',
                      }}
                    >
                      <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--ex-text-primary)' }}>{node.tableName}</span>
                      <span className="ex-tree-count">{node.rowCount}</span>
                    </div>
                    <div style={{ padding: '4px 0' }}>
                      {node.columns.slice(0, 10).map((col) => (
                        <div
                          key={col.name}
                          style={{
                            padding: '4px 12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 11.5,
                          }}
                        >
                          <span style={{ color: 'var(--ex-text-primary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            {col.isPrimaryKey && <StudioBadge tone="warning">PK</StudioBadge>}
                            {col.isForeignKey && <StudioBadge tone="info">FK</StudioBadge>}
                            <span>{col.name}</span>
                          </span>
                          <span style={{ fontFamily: 'var(--ex-font-mono)', fontSize: 10.5, color: 'var(--ex-text-muted)' }}>
                            {col.type}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Inspector Panel */}
          {selectedNode && (
            <aside
              style={{
                width: 300,
                flexShrink: 0,
                borderLeft: '1px solid var(--ex-border-subtle)',
                background: 'var(--ex-bg-canvas)',
                display: 'flex',
                flexDirection: 'column',
                overflowY: 'auto',
                padding: 16,
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ex-text-primary)' }}>{selectedNode.tableName}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--ex-text-muted)' }}>
                    {selectedNode.columns.length} columns · {selectedNode.rowCount} rows
                  </div>
                </div>
                <StudioButton
                  size="sm"
                  variant="primary"
                  onClick={() => onOpenQueryInStudio(`SELECT * FROM "${selectedNode.tableName}" LIMIT 50;`, `${selectedNode.tableName}.sql`)}
                >
                  Query
                </StudioButton>
              </div>

              {relatedLinks.length > 0 && (
                <StudioCard style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ex-text-muted)' }}>Relationships</div>
                  {relatedLinks.map((l) => {
                    const joinSql = `SELECT *\nFROM "${l.sourceTable}" s\nJOIN "${l.targetTable}" t ON s."${l.sourceColumn}" = t."${l.targetColumn}"\nLIMIT 50;`;
                    return (
                      <div key={l.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ fontSize: 11.5, color: 'var(--ex-text-secondary)', fontFamily: 'var(--ex-font-mono)' }}>
                          {l.sourceTable}.{l.sourceColumn} → {l.targetTable}.{l.targetColumn}
                        </div>
                        <StudioButton size="sm" variant="secondary" onClick={() => onOpenQueryInStudio(joinSql, `join_${l.sourceTable}.sql`)}>
                          Generate JOIN in Studio
                        </StudioButton>
                      </div>
                    );
                  })}
                </StudioCard>
              )}

              {samplePreview && samplePreview.rows.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ex-text-muted)' }}>Sample Preview</div>
                  <div style={{ overflowX: 'auto', border: '1px solid var(--ex-border-subtle)', borderRadius: 7 }}>
                    <table className="ex-table" style={{ fontSize: 11 }}>
                      <thead>
                        <tr>
                          {samplePreview.cols.slice(0, 2).map((c) => <th key={c} style={{ padding: '6px 10px' }}>{c}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {samplePreview.rows.slice(0, 4).map((r, ri) => (
                          <tr key={ri}>
                            {r.slice(0, 2).map((cell, ci) => (
                              <td key={ci} style={{ height: 28, padding: '0 10px', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {cell === null ? 'NULL' : String(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
};
