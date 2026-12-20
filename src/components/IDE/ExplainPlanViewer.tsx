'use client';

/**
 * ExplainPlanViewer.tsx — Visual Query Execution Plan & Optimizer Analyzer
 * Transforms raw SQLite EXPLAIN QUERY PLAN bytecode into an interactive hierarchical
 * execution tree with branch guides, bottleneck detection, index advisor, and raw opcodes.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Dialect } from '../../engine/parser';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import { useTheme } from '../../hooks/useTheme';
import {
  runLogicalStepPipeline,
  type LogicalStepStage,
} from '../../engine/logical_stepper';

interface ExplainPlanViewerProps {
  isOpen: boolean;
  onClose: () => void;
  queryText: string;
  dialect: Dialect;
  executor?: any;
}

export interface PlanNode {
  id: number;
  parent: number;
  notused: number;
  detail: string;
  depth: number;
  opType: 'SCAN' | 'INDEX' | 'SORT' | 'COROUTINE' | 'JOIN' | 'OP';
}

export function parsePlanNodes(rawRows: any[]): PlanNode[] {
  const rawNodes = rawRows.map((r: any) => ({
    id: Number(Array.isArray(r) ? r[0] : (r.id ?? r.selectid ?? 0)),
    parent: Number(Array.isArray(r) ? r[1] : (r.parent ?? r.order ?? 0)),
    notused: Number(Array.isArray(r) ? r[2] : (r.notused ?? 0)),
    detail: String(Array.isArray(r) ? (r[3] || r[2] || '') : (r.detail ?? '')),
  }));

  return rawNodes.map((n: any) => {
    let depth = 0;
    let currParent = n.parent;
    const visited = new Set<number>();
    while (currParent > 0 && !visited.has(currParent)) {
      visited.add(currParent);
      depth++;
      const parentObj = rawNodes.find((x: any) => x.id === currParent);
      currParent = parentObj ? parentObj.parent : 0;
    }

    let opType: PlanNode['opType'] = 'OP';
    if (/SCAN/i.test(n.detail)) opType = 'SCAN';
    else if (/INDEX|COVERING/i.test(n.detail)) opType = 'INDEX';
    else if (/TEMP B-TREE|ORDER BY|SORT/i.test(n.detail)) opType = 'SORT';
    else if (/CO-ROUTINE|SUBQUERY/i.test(n.detail)) opType = 'COROUTINE';
    else if (/JOIN|NESTED/i.test(n.detail)) opType = 'JOIN';

    return {
      ...n,
      depth,
      opType,
    };
  });
}

export function inferRecommendedIndex(sql: string, scannedTables: string[]): { table: string; column: string; indexSql: string } | null {
  if (!scannedTables || scannedTables.length === 0) return null;
  const targetTable = scannedTables[0];

  const whereMatch = sql.match(/WHERE\s+([\s\S]+?)(?:ORDER\s+BY|GROUP\s+BY|LIMIT|;|$)/i);
  if (whereMatch) {
    const whereClause = whereMatch[1];
    const colMatch = whereClause.match(new RegExp(`(?:${targetTable}\\.)?([a-zA-Z0-9_]+)\\s*(?:=|>|<|>=|<=|IN|LIKE|BETWEEN)`, 'i'));
    if (colMatch && colMatch[1] && !['AND', 'OR', 'NOT'].includes(colMatch[1].toUpperCase())) {
      const col = colMatch[1];
      return {
        table: targetTable,
        column: col,
        indexSql: `CREATE INDEX idx_${targetTable}_${col} ON ${targetTable}(${col});`,
      };
    }
  }

  const joinMatch = sql.match(new RegExp(`(?:JOIN\\s+${targetTable}\\s+(?:AS\\s+)?([a-zA-Z0-9_]+)?\\s+ON|ON\\s+[\\s\\S]*?${targetTable}\\.)([a-zA-Z0-9_]+)`, 'i'));
  if (joinMatch && joinMatch[2]) {
    const col = joinMatch[2];
    return {
      table: targetTable,
      column: col,
      indexSql: `CREATE INDEX idx_${targetTable}_${col} ON ${targetTable}(${col});`,
    };
  }

  const orderMatch = sql.match(/ORDER\s+BY\s+([a-zA-Z0-9_]+)(?:\.([a-zA-Z0-9_]+))?/i);
  if (orderMatch) {
    const col = orderMatch[2] || orderMatch[1];
    return {
      table: targetTable,
      column: col,
      indexSql: `CREATE INDEX idx_${targetTable}_${col} ON ${targetTable}(${col});`,
    };
  }

  return {
    table: targetTable,
    column: 'id',
    indexSql: `CREATE INDEX idx_${targetTable}_id ON ${targetTable}(id);`,
  };
}

export const ExplainPlanViewer: React.FC<ExplainPlanViewerProps> = ({
  isOpen,
  onClose,
  queryText,
  dialect,
  executor,
}) => {
  const { activeTheme } = useTheme();
  const isDark = activeTheme === 'macos-glass' || activeTheme === 'win95-noir';

  const [activeTab, setActiveTab] = useState<'tree' | 'logical' | 'insights' | 'raw'>('logical');
  const [logicalStages, setLogicalStages] = useState<LogicalStepStage[]>([]);
  const [logicalReason, setLogicalReason] = useState<string | null>(null);
  const [logicalIdx, setLogicalIdx] = useState<number>(0);
  const [isPlayingLogical, setIsPlayingLogical] = useState<boolean>(false);
  const [planRows, setPlanRows] = useState<PlanNode[]>([]);
  const [rawOutput, setRawOutput] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [copyFeedback, setCopyFeedback] = useState(false);

  // What-If Simulation State
  const [whatIfNodes, setWhatIfNodes] = useState<PlanNode[] | null>(null);
  const [isWhatIfActive, setIsWhatIfActive] = useState<boolean>(false);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [indexApplied, setIndexApplied] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setIsLoading(true);
    setErrorMsg(null);
    setSelectedNodeId(null);
    setWhatIfNodes(null);
    setIsWhatIfActive(false);
    setIndexApplied(false);

    (async () => {
      try {
        // Clean query text (first executable SELECT query)
        const cleanQuery = queryText
          .replace(/--.*$/gm, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim();

        if (!cleanQuery) {
          if (isMounted) {
            setErrorMsg('Please enter a valid SQL statement to analyze.');
            setIsLoading(false);
          }
          return;
        }

        const explainSql = `EXPLAIN QUERY PLAN ${cleanQuery.replace(/;+$/, '')};`;
        const res = await sqlWorkerClient.execute(explainSql, dialect);

        if (res && res.ok && res.rows && res.rows.length > 0) {
          const nodes = parsePlanNodes(res.rows);

          if (isMounted) {
            setPlanRows(nodes);
            setRawOutput(
              nodes
                .map((n) => `[ID: ${n.id} -> Parent: ${n.parent}] (Depth: ${n.depth}) ${n.detail}`)
                .join('\n')
            );
          }
        } else {
          if (isMounted) {
            setPlanRows([]);
            setRawOutput('Query planned with direct scalar evaluation.');
          }
        }

        // Compute offline Logical SQL Execution Pipeline (FROM -> WHERE -> GROUP -> SELECT -> ORDER)
        const logicalRes = await runLogicalStepPipeline(cleanQuery, async (sql) => {
          const stageExec = await sqlWorkerClient.execute(sql, dialect);
          if (!stageExec || !stageExec.ok) {
            return { ok: false };
          }
          return {
            ok: true,
            columns: stageExec.columns || [],
            rows: stageExec.rows || [],
            rowCount: stageExec.rowCount ?? (stageExec.rows?.length || 0),
          };
        });
        if (isMounted) {
          if (logicalRes.ok) {
            setLogicalStages(logicalRes.stages);
            setLogicalReason(null);
            setLogicalIdx(0);
          } else {
            setLogicalStages([]);
            setLogicalReason(logicalRes.reason);
            setActiveTab('tree');
          }
          setIsPlayingLogical(false);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (isMounted) {
          setErrorMsg(err?.message || 'Failed to generate execution plan.');
          setIsLoading(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isOpen, queryText, dialect]);

  useEffect(() => {
    if (!isPlayingLogical || logicalStages.length <= 1) return;
    const timer = setInterval(() => {
      setLogicalIdx((prev) => {
        if (prev + 1 >= logicalStages.length) {
          setIsPlayingLogical(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1400);
    return () => clearInterval(timer);
  }, [isPlayingLogical, logicalStages.length]);

  // Aggregate execution plan metrics
  const metrics = useMemo(() => {
    const totalSteps = planRows.length;
    const scans = planRows.filter((n) => n.opType === 'SCAN');
    const sorts = planRows.filter((n) => n.opType === 'SORT');
    const indices = planRows.filter((n) => n.opType === 'INDEX');
    const coroutines = planRows.filter((n) => n.opType === 'COROUTINE');

    const scannedTables = scans.map((s) => {
      const match = s.detail.match(/SCAN (TABLE\s+)?([a-zA-Z0-9_]+)/i);
      return match ? match[2] : 'table';
    });

    const isHighComplexity = scans.length > 0 && sorts.length > 0;
    const estimatedCostRating = isHighComplexity
      ? 'O(N log N) — Sequential Scan & Temp Sort'
      : scans.length > 0
      ? 'O(N) — Linear Table Scan'
      : indices.length > 0
      ? 'O(log N) — B-Tree Index Seek'
      : 'O(1) — Direct Scalar Lookup';

    return {
      totalSteps,
      scansCount: scans.length,
      sortsCount: sorts.length,
      indicesCount: indices.length,
      coroutinesCount: coroutines.length,
      scannedTables: Array.from(new Set(scannedTables)),
      estimatedCostRating,
    };
  }, [planRows]);

  const simulatedMetrics = useMemo(() => {
    if (!whatIfNodes) return null;
    const totalSteps = whatIfNodes.length;
    const scans = whatIfNodes.filter((n) => n.opType === 'SCAN');
    const sorts = whatIfNodes.filter((n) => n.opType === 'SORT');
    const indices = whatIfNodes.filter((n) => n.opType === 'INDEX');
    const coroutines = whatIfNodes.filter((n) => n.opType === 'COROUTINE');
    const scannedTables = scans.map((s) => {
      const match = s.detail.match(/SCAN (TABLE\s+)?([a-zA-Z0-9_]+)/i);
      return match ? match[2] : 'table';
    });
    const isHighComplexity = scans.length > 0 && sorts.length > 0;
    const estimatedCostRating = isHighComplexity
      ? 'O(N log N) — Sequential Scan & Temp Sort'
      : scans.length > 0
      ? 'O(N) — Linear Table Scan'
      : indices.length > 0
      ? 'O(log N) — B-Tree Index Seek'
      : 'O(1) — Direct Scalar Lookup';

    return {
      totalSteps,
      scansCount: scans.length,
      sortsCount: sorts.length,
      indicesCount: indices.length,
      coroutinesCount: coroutines.length,
      scannedTables: Array.from(new Set(scannedTables)),
      estimatedCostRating,
    };
  }, [whatIfNodes]);

  const recommendedIndex = useMemo(() => {
    return inferRecommendedIndex(queryText, metrics.scannedTables);
  }, [queryText, metrics.scannedTables]);

  const handleSimulateIndex = async () => {
    if (!recommendedIndex) return;
    setIsSimulating(true);
    try {
      const cleanQuery = queryText
        .replace(/--.*$/gm, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim()
        .replace(/;+$/, '');

      // 1. Create temporary savepoint
      await sqlWorkerClient.execute('SAVEPOINT what_if_idx;', dialect);
      // 2. Create index in savepoint
      await sqlWorkerClient.execute(recommendedIndex.indexSql, dialect);
      // 3. Re-run explain
      const simRes = await sqlWorkerClient.execute(`EXPLAIN QUERY PLAN ${cleanQuery};`, dialect);
      // 4. Rollback and release savepoint immediately
      try {
        await sqlWorkerClient.execute('ROLLBACK TO what_if_idx;', dialect);
        await sqlWorkerClient.execute('RELEASE what_if_idx;', dialect);
      } catch {}

      if (simRes && simRes.ok && simRes.rows) {
        const nodes = parsePlanNodes(simRes.rows);
        setWhatIfNodes(nodes);
        setIsWhatIfActive(true);
      }
    } catch (err: any) {
      try {
        await sqlWorkerClient.execute('ROLLBACK TO what_if_idx;', dialect);
        await sqlWorkerClient.execute('RELEASE what_if_idx;', dialect);
      } catch {}
      setErrorMsg(`Simulation failed: ${err?.message || err}`);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleApplyIndex = async () => {
    if (!recommendedIndex) return;
    setIsApplying(true);
    try {
      const res = await sqlWorkerClient.execute(recommendedIndex.indexSql, dialect);
      if (res.ok) {
        setIndexApplied(true);
        const cleanQuery = queryText
          .replace(/--.*$/gm, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim()
          .replace(/;+$/, '');
        const planRes = await sqlWorkerClient.execute(`EXPLAIN QUERY PLAN ${cleanQuery};`, dialect);
        if (planRes && planRes.ok && planRes.rows) {
          const nodes = parsePlanNodes(planRes.rows);
          setPlanRows(nodes);
          setIsWhatIfActive(false);
        }
      }
    } catch (err: any) {
      setErrorMsg(`Failed to apply index: ${err?.message || err}`);
    } finally {
      setIsApplying(false);
    }
  };

  const activeNodes = isWhatIfActive && whatIfNodes ? whatIfNodes : planRows;
  const activeMetrics = isWhatIfActive && simulatedMetrics ? simulatedMetrics : metrics;

  const handleCopyRaw = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(rawOutput);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        backdropFilter: isDark ? 'blur(8px)' : undefined,
      }}
      onClick={onClose}
    >
      <div
        className="win95-window"
        style={{
          width: '680px',
          maxWidth: '95vw',
          height: '560px',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: isDark ? '0 16px 40px rgba(0,0,0,0.6)' : '4px 4px 14px rgba(0,0,0,0.5)',
          borderRadius: isDark ? '12px' : '0',
          overflow: 'hidden',
          background: 'var(--w95-gray, #c0c0c0)',
          color: 'var(--w95-text-color, #000000)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Titlebar */}
        <div className="win95-titlebar" style={{ padding: '4px 8px' }}>
          <div className="win95-titlebar-text" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>⚡</span>
            <strong>Query Execution Plan & Optimizer Analyzer</strong>
          </div>
          <div className="win95-titlebar-controls">
            <button className="win95-btn-titlebar" onClick={onClose} title="Close">
              ✕
            </button>
          </div>
        </div>

        {/* Subheader Dialect & Optimizer Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 12px',
            background: isDark ? 'rgba(255, 255, 255, 0.04)' : '#ece9d8',
            borderBottom: '1px solid var(--w95-border-dark, #808080)',
            fontSize: '11px',
          }}
        >
          <div>
            <span>Engine: <strong>SQLite 3.49.1 (WASM)</strong></span>
            <span style={{ margin: '0 8px', opacity: 0.5 }}>│</span>
            <span>Target Dialect: <strong>{dialect}</strong></span>
          </div>

          <span
            style={{
              padding: '2px 8px',
              borderRadius: '4px',
              fontWeight: 'bold',
              fontFamily: 'var(--w95-mono)',
              fontSize: '10px',
              background: activeMetrics.scansCount > 0 ? (isDark ? 'rgba(239, 68, 68, 0.2)' : '#fce8e6') : (isDark ? 'rgba(34, 197, 94, 0.2)' : '#e6f4ea'),
              color: activeMetrics.scansCount > 0 ? (isDark ? '#f87171' : '#c5221f') : (isDark ? '#4ade80' : '#137333'),
              border: `1px solid ${activeMetrics.scansCount > 0 ? (isDark ? 'rgba(239,68,68,0.4)' : '#f5c6cb') : (isDark ? 'rgba(34,197,94,0.4)' : '#c3e6cb')}`,
            }}
          >
            {activeMetrics.estimatedCostRating}
          </span>
        </div>

        {/* What-If Active Diff Bar */}
        {isWhatIfActive && simulatedMetrics && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 12px',
              background: isDark ? 'rgba(34, 197, 94, 0.2)' : '#e6f4ea',
              borderBottom: '1px solid #34a853',
              fontSize: '11px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '13px' }}>⚡</span>
              <span>
                <strong>What-If Simulation Active:</strong> Scans: <span style={{ color: '#ef4444', textDecoration: 'line-through' }}>{metrics.scansCount}</span> ➔ <span style={{ color: '#16a34a', fontWeight: 'bold' }}>{simulatedMetrics.scansCount}</span> │ Cost: <span style={{ textDecoration: 'line-through' }}>{metrics.estimatedCostRating.split('—')[0]}</span> ➔ <span style={{ color: '#16a34a', fontWeight: 'bold' }}>{simulatedMetrics.estimatedCostRating.split('—')[0]}</span>
              </span>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                className="win95-button"
                style={{ fontSize: '10px', padding: '1px 8px' }}
                onClick={() => setIsWhatIfActive(false)}
              >
                Show Baseline
              </button>
              {!indexApplied && (
                <button
                  className="win95-button"
                  style={{ fontSize: '10px', padding: '1px 8px', fontWeight: 'bold' }}
                  onClick={handleApplyIndex}
                  disabled={isApplying}
                >
                  {isApplying ? 'Applying...' : '💾 Apply Permanently'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Executive Metric Cards Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '8px',
            padding: '8px 12px',
            background: isDark ? 'rgba(20, 20, 24, 0.7)' : '#f0f0f0',
            borderBottom: '1px solid var(--w95-border-dark, #808080)',
          }}
        >
          <div className="win95-sunken" style={{ padding: '6px 8px', background: 'var(--w95-sunken-bg, #ffffff)', borderRadius: isDark ? '4px' : '0' }}>
            <div style={{ fontSize: '9px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>TOTAL STEPS</div>
            <div style={{ fontSize: '16px', fontWeight: 'bold', marginTop: '2px', color: 'var(--w95-text-color)' }}>{activeMetrics.totalSteps}</div>
          </div>

          <div className="win95-sunken" style={{ padding: '6px 8px', background: 'var(--w95-sunken-bg, #ffffff)', borderRadius: isDark ? '4px' : '0' }}>
            <div style={{ fontSize: '9px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>TABLE SCANS</div>
            <div style={{ fontSize: '16px', fontWeight: 'bold', marginTop: '2px', color: activeMetrics.scansCount > 0 ? '#ef4444' : (isDark ? '#4ade80' : '#16a34a') }}>
              {activeMetrics.scansCount}
            </div>
          </div>

          <div className="win95-sunken" style={{ padding: '6px 8px', background: 'var(--w95-sunken-bg, #ffffff)', borderRadius: isDark ? '4px' : '0' }}>
            <div style={{ fontSize: '9px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>TEMP B-TREES</div>
            <div style={{ fontSize: '16px', fontWeight: 'bold', marginTop: '2px', color: activeMetrics.sortsCount > 0 ? '#eab308' : (isDark ? '#94a3b8' : '#666666') }}>
              {activeMetrics.sortsCount}
            </div>
          </div>

          <div className="win95-sunken" style={{ padding: '6px 8px', background: 'var(--w95-sunken-bg, #ffffff)', borderRadius: isDark ? '4px' : '0' }}>
            <div style={{ fontSize: '9px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>INDEX SEEKS</div>
            <div style={{ fontSize: '16px', fontWeight: 'bold', marginTop: '2px', color: activeMetrics.indicesCount > 0 ? '#22c55e' : (isDark ? '#94a3b8' : '#666666') }}>
              {activeMetrics.indicesCount}
            </div>
          </div>
        </div>

        {/* View Mode Tabs */}
        <div style={{ display: 'flex', gap: '4px', padding: '6px 12px 0 12px', background: 'var(--w95-gray, #c0c0c0)' }}>
          <button
            className={`win95-tab ${activeTab === 'logical' ? 'active' : ''}`}
            onClick={() => setActiveTab('logical')}
            style={{
              padding: '4px 12px',
              fontSize: '11px',
              fontWeight: activeTab === 'logical' ? 'bold' : 'normal',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>Logical Steps ({logicalStages.length})</span>
          </button>

          <button
            className={`win95-tab ${activeTab === 'tree' ? 'active' : ''}`}
            onClick={() => setActiveTab('tree')}
            style={{
              padding: '4px 12px',
              fontSize: '11px',
              fontWeight: activeTab === 'tree' ? 'bold' : 'normal',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>🌳</span>
            <span>Visual Execution Tree</span>
          </button>

          <button
            className={`win95-tab ${activeTab === 'insights' ? 'active' : ''}`}
            onClick={() => setActiveTab('insights')}
            style={{
              padding: '4px 12px',
              fontSize: '11px',
              fontWeight: activeTab === 'insights' ? 'bold' : 'normal',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>⚠️</span>
            <span>Optimizer Insights ({metrics.scansCount + metrics.sortsCount} alerts)</span>
          </button>

          <button
            className={`win95-tab ${activeTab === 'raw' ? 'active' : ''}`}
            onClick={() => setActiveTab('raw')}
            style={{
              padding: '4px 12px',
              fontSize: '11px',
              fontWeight: activeTab === 'raw' ? 'bold' : 'normal',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>📝</span>
            <span>Raw SQLite Bytecode</span>
          </button>
        </div>

        {/* Content Body Area */}
        <div style={{ padding: '0 12px 10px 12px', flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {isLoading ? (
            <div
              className="win95-sunken"
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--w95-sunken-bg, #ffffff)',
                color: 'var(--w95-sunken-text, #000000)',
                fontSize: '12px',
              }}
            >
              <div style={{ fontSize: '28px', marginBottom: '8px' }}>⏳</div>
              <strong>Analyzing AST & SQLite Execution Bytecode...</strong>
              <span style={{ fontSize: '11px', opacity: 0.7, marginTop: '4px' }}>Evaluating scan paths, index access, and temporary sorting structures</span>
            </div>
          ) : errorMsg ? (
            <div
              className="win95-sunken"
              style={{
                flex: 1,
                padding: '16px',
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#fff0f0',
                color: isDark ? '#fca5a5' : '#b00020',
                fontFamily: 'var(--w95-mono)',
                fontSize: '11px',
                overflow: 'auto',
                border: isDark ? '1px solid rgba(239, 68, 68, 0.3)' : undefined,
                borderRadius: isDark ? '6px' : '0',
              }}
            >
              <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '8px' }}>⚠️ Execution Plan Analysis Error</div>
              <p>{errorMsg}</p>
            </div>
          ) : (
            <div
              className="win95-sunken"
              style={{
                flex: 1,
                background: 'var(--w95-sunken-bg, #ffffff)',
                color: 'var(--w95-sunken-text, #000000)',
                overflow: 'auto',
                padding: '10px',
                borderRadius: isDark ? '6px' : '0',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {activeTab === 'logical' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minHeight: 0 }}>
                  {logicalStages.length === 0 ? (
                    <div style={{ padding: '18px', textAlign: 'center', opacity: 0.8, fontSize: '11px' }}>
                      {logicalReason || 'No logical steps available for this statement.'}
                    </div>
                  ) : (() => {
                    const stage = logicalStages[Math.min(logicalIdx, logicalStages.length - 1)];
                    return (
                      <>
                        {/* Stage Navigation Pills */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {logicalStages.map((s, idx) => (
                              <button
                                key={s.id}
                                type="button"
                                className="win95-button"
                                onClick={() => {
                                  setIsPlayingLogical(false);
                                  setLogicalIdx(idx);
                                }}
                                style={{
                                  fontSize: '10px',
                                  padding: '2px 8px',
                                  fontWeight: idx === logicalIdx ? 'bold' : 'normal',
                                  background: idx === logicalIdx ? '#1d4ed8' : undefined,
                                  color: idx === logicalIdx ? '#ffffff' : undefined,
                                }}
                              >
                                {s.label} ({s.rowCount})
                              </button>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button
                              type="button"
                              className="win95-button"
                              style={{ fontSize: '10px', padding: '2px 8px' }}
                              disabled={logicalIdx <= 0}
                              onClick={() => { setIsPlayingLogical(false); setLogicalIdx((i) => Math.max(0, i - 1)); }}
                            >
                              Prev
                            </button>
                            <button
                              type="button"
                              className="win95-button"
                              style={{ fontSize: '10px', padding: '2px 8px', fontWeight: 'bold' }}
                              onClick={() => {
                                if (logicalIdx >= logicalStages.length - 1) setLogicalIdx(0);
                                setIsPlayingLogical((p) => !p);
                              }}
                            >
                              {isPlayingLogical ? 'Pause' : 'Play'}
                            </button>
                            <button
                              type="button"
                              className="win95-button"
                              style={{ fontSize: '10px', padding: '2px 8px' }}
                              disabled={logicalIdx >= logicalStages.length - 1}
                              onClick={() => { setIsPlayingLogical(false); setLogicalIdx((i) => Math.min(logicalStages.length - 1, i + 1)); }}
                            >
                              Next
                            </button>
                          </div>
                        </div>

                        {/* Plain-English Narration Banner */}
                        <div
                          style={{
                            padding: '6px 10px',
                            background: isDark ? 'rgba(59,130,246,0.16)' : '#eff6ff',
                            border: '1px solid #93c5fd',
                            fontSize: '11px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <span><strong>{stage.label}:</strong> {stage.narration}</span>
                          {stage.rowDelta !== null && stage.rowDelta !== 0 && (
                            <span style={{ fontWeight: 'bold', fontSize: '10px', color: stage.rowDelta < 0 ? '#b91c1c' : '#15803d', whiteSpace: 'nowrap' }}>
                              {stage.rowDelta > 0 ? `+${stage.rowDelta}` : stage.rowDelta} rows
                            </span>
                          )}
                        </div>

                        {/* Intermediate Result Table Preview (capped at 50 rows) */}
                        <div style={{ flex: 1, overflow: 'auto', border: '1px solid var(--w95-dark-gray, #808080)' }}>
                          <table className="win95-grid" style={{ width: '100%', fontSize: '10px', borderCollapse: 'collapse' }}>
                            <thead>
                              <tr style={{ position: 'sticky', top: 0, background: 'var(--w95-gray, #c0c0c0)' }}>
                                {stage.columns.map((col, ci) => (
                                  <th key={ci} style={{ padding: '3px 6px', textAlign: 'left', whiteSpace: 'nowrap' }}>{col}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {stage.rows.map((r, ri) => (
                                <tr key={ri}>
                                  {(Array.isArray(r) ? r : []).map((cell, ci) => (
                                    <td key={ci} style={{ padding: '2px 6px', whiteSpace: 'nowrap' }}>
                                      {cell === null || cell === undefined ? <i style={{ opacity: 0.55 }}>NULL</i> : String(cell)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                              {stage.rows.length === 0 && (
                                <tr>
                                  <td colSpan={Math.max(1, stage.columns.length)} style={{ textAlign: 'center', padding: '12px', opacity: 0.7 }}>
                                    0 rows remaining at this stage.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

              {activeTab === 'tree' && (
                /* Tab 1: Visual Execution Tree with Depth Indentation & Branch Connectors */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ fontSize: '11px', opacity: 0.7, marginBottom: '6px' }}>
                    Execution pipeline evaluated from innermost co-routines to outer projections:
                  </div>

                  {activeNodes.length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', opacity: 0.7 }}>
                      No scan or sort operations recorded for this query.
                    </div>
                  ) : (
                    activeNodes.map((node, idx) => {
                      const isSelected = selectedNodeId === node.id;
                      const indentPx = node.depth * 24;

                      // Badge styling
                      const badgeStyles = {
                        SCAN: {
                          bg: isDark ? 'rgba(239, 68, 68, 0.25)' : '#fbe4e4',
                          color: isDark ? '#f87171' : '#990000',
                          border: isDark ? 'rgba(239, 68, 68, 0.4)' : '#f5c6cb',
                          label: 'SCAN',
                        },
                        INDEX: {
                          bg: isDark ? 'rgba(34, 197, 94, 0.25)' : '#e0f4e0',
                          color: isDark ? '#4ade80' : '#006600',
                          border: isDark ? 'rgba(34, 197, 94, 0.4)' : '#c3e6cb',
                          label: 'INDEX',
                        },
                        SORT: {
                          bg: isDark ? 'rgba(234, 179, 8, 0.25)' : '#fff2cc',
                          color: isDark ? '#facc15' : '#806000',
                          border: isDark ? 'rgba(234, 179, 8, 0.4)' : '#ffeeba',
                          label: 'SORT',
                        },
                        COROUTINE: {
                          bg: isDark ? 'rgba(56, 189, 248, 0.25)' : '#e0f2fe',
                          color: isDark ? '#38bdf8' : '#0369a1',
                          border: isDark ? 'rgba(56, 189, 248, 0.4)' : '#bae6fd',
                          label: 'CO-ROUTINE',
                        },
                        JOIN: {
                          bg: isDark ? 'rgba(168, 85, 247, 0.25)' : '#f3e8ff',
                          color: isDark ? '#c084fc' : '#7e22ce',
                          border: isDark ? 'rgba(168, 85, 247, 0.4)' : '#e9d5ff',
                          label: 'JOIN',
                        },
                        OP: {
                          bg: isDark ? 'rgba(255, 255, 255, 0.1)' : '#f0f0f0',
                          color: isDark ? '#e2e8f0' : '#333333',
                          border: isDark ? 'rgba(255, 255, 255, 0.15)' : '#d0d0d0',
                          label: 'OP',
                        },
                      }[node.opType];

                      return (
                        <div
                          key={node.id}
                          onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '6px 10px',
                            paddingLeft: `${10 + indentPx}px`,
                            borderRadius: isDark ? '6px' : '2px',
                            background: isSelected
                              ? (isDark ? 'rgba(56, 189, 248, 0.2)' : '#e8f0fe')
                              : (idx % 2 === 0 ? (isDark ? 'rgba(255, 255, 255, 0.02)' : 'transparent') : (isDark ? 'rgba(255, 255, 255, 0.04)' : '#fafafa')),
                            border: isSelected
                              ? `1px solid ${isDark ? '#38bdf8' : '#000080'}`
                              : '1px solid transparent',
                            cursor: 'pointer',
                            transition: 'background 0.15s ease',
                          }}
                        >
                          {/* Visual Tree Connector Guides */}
                          {node.depth > 0 && (
                            <span
                              style={{
                                fontFamily: 'var(--w95-mono)',
                                color: isDark ? '#64748b' : '#999999',
                                fontSize: '11px',
                                userSelect: 'none',
                              }}
                            >
                              └──
                            </span>
                          )}

                          {/* Operation Badge */}
                          <span
                            style={{
                              fontSize: '10px',
                              fontFamily: 'var(--w95-mono)',
                              fontWeight: 'bold',
                              padding: '2px 6px',
                              borderRadius: '3px',
                              background: badgeStyles.bg,
                              color: badgeStyles.color,
                              border: `1px solid ${badgeStyles.border}`,
                              minWidth: '55px',
                              textAlign: 'center',
                            }}
                          >
                            {badgeStyles.label}
                          </span>

                          {/* Node Step Detail Text — Crystal High Contrast */}
                          <span
                            style={{
                              flex: 1,
                              fontFamily: 'var(--w95-mono)',
                              fontSize: '12px',
                              color: 'var(--w95-text-color)',
                              fontWeight: node.opType === 'SCAN' || node.opType === 'SORT' ? 'bold' : 'normal',
                            }}
                          >
                            {node.detail}
                          </span>

                          {/* Node Identification Tags */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                fontSize: '10px',
                                fontFamily: 'var(--w95-mono)',
                                padding: '1px 5px',
                                borderRadius: '3px',
                                background: isDark ? 'rgba(255,255,255,0.06)' : '#e0e0e0',
                                color: isDark ? '#94a3b8' : '#666666',
                              }}
                            >
                              ID #{node.id}
                            </span>

                            {node.parent > 0 && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontFamily: 'var(--w95-mono)',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                  background: isDark ? 'rgba(255,255,255,0.04)' : '#eaeaea',
                                  color: isDark ? '#64748b' : '#888888',
                                }}
                              >
                                ↳ parent: #{node.parent}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {activeTab === 'insights' && (
                /* Tab 2: Optimizer Insights & Bottlenecks Advisor */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '13px', borderBottom: '1px solid var(--w95-border-dark)', paddingBottom: '6px' }}>
                    🔍 Optimizer Health Diagnostics & Index Recommendations
                  </div>

                  {/* Diagnostic 1: Table Scans */}
                  {metrics.scansCount > 0 ? (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: isDark ? '6px' : '2px',
                        background: isDark ? 'rgba(239, 68, 68, 0.15)' : '#fdf2f2',
                        border: `1px solid ${isDark ? 'rgba(239, 68, 68, 0.35)' : '#f8b4b4'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', color: isDark ? '#f87171' : '#c5221f', fontSize: '12px' }}>
                        <span>⚠️</span>
                        <span>Full Table Scan Detected ({metrics.scansCount} operations)</span>
                      </div>
                      <p style={{ fontSize: '11px', marginTop: '6px', lineHeight: 1.5, color: 'var(--w95-text-color)' }}>
                        The query optimizer is scanning all rows sequentially on table(s):{' '}
                        <strong>{metrics.scannedTables.join(', ')}</strong>.
                        While synthetic in-memory databases evaluate this in sub-milliseconds, production databases with millions of rows will experience high disk I/O.
                      </p>
                      <div
                        style={{
                          marginTop: '8px',
                          padding: '6px 10px',
                          background: isDark ? 'rgba(0,0,0,0.4)' : '#f3f4f6',
                          borderRadius: '4px',
                          fontFamily: 'var(--w95-mono)',
                          fontSize: '11px',
                          color: isDark ? '#38bdf8' : '#0369a1',
                        }}
                      >
                        💡 Recommended Index: <code>{recommendedIndex ? recommendedIndex.indexSql : `CREATE INDEX idx_${metrics.scannedTables[0] || 'tbl'}_id ON ${metrics.scannedTables[0] || 'table'}(id);`}</code>
                      </div>

                      {/* What-If Simulation & Permanent Apply Action Buttons */}
                      <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          className="win95-button"
                          style={{
                            fontSize: '11px',
                            padding: '3px 10px',
                            fontWeight: 'bold',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            cursor: 'pointer',
                          }}
                          onClick={handleSimulateIndex}
                          disabled={isSimulating}
                        >
                          <span>⚡</span>
                          <span>{isSimulating ? 'Simulating...' : 'Simulate Index (What-If)'}</span>
                        </button>

                        {!indexApplied ? (
                          <button
                            className="win95-button"
                            style={{
                              fontSize: '11px',
                              padding: '3px 10px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              cursor: 'pointer',
                            }}
                            onClick={handleApplyIndex}
                            disabled={isApplying}
                          >
                            <span>💾</span>
                            <span>{isApplying ? 'Creating Index...' : 'Apply Index to Database'}</span>
                          </button>
                        ) : (
                          <span style={{ color: '#16a34a', fontWeight: 'bold', fontSize: '11px' }}>
                            ✅ Index Applied to Database!
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: isDark ? '6px' : '2px',
                        background: isDark ? 'rgba(34, 197, 94, 0.15)' : '#f0fdf4',
                        border: `1px solid ${isDark ? 'rgba(34, 197, 94, 0.35)' : '#bbf7d0'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', color: isDark ? '#4ade80' : '#15803d', fontSize: '12px' }}>
                        <span>✅</span>
                        <span>Zero Sequential Table Scans</span>
                      </div>
                      <p style={{ fontSize: '11px', marginTop: '4px', color: 'var(--w95-text-color)' }}>
                        All relational lookups utilize direct key indexing or streaming subqueries.
                      </p>
                    </div>
                  )}

                  {/* Diagnostic 2: In-Memory Temp B-Tree Sorts */}
                  {metrics.sortsCount > 0 && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: isDark ? '6px' : '2px',
                        background: isDark ? 'rgba(234, 179, 8, 0.15)' : '#fefce8',
                        border: `1px solid ${isDark ? 'rgba(234, 179, 8, 0.35)' : '#fde047'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', color: isDark ? '#facc15' : '#854d0e', fontSize: '12px' }}>
                        <span>ℹ️</span>
                        <span>Temporary B-Tree Sort Buffer Used ({metrics.sortsCount} sorting phases)</span>
                      </div>
                      <p style={{ fontSize: '11px', marginTop: '6px', lineHeight: 1.5, color: 'var(--w95-text-color)' }}>
                        An in-memory temporary B-Tree buffer was allocated to perform <code>ORDER BY</code> or <code>GROUP BY</code> sorting.
                        To eliminate temp sort overhead in production, add an index covering the sorting expression in matching order.
                      </p>
                    </div>
                  )}

                  {/* Diagnostic 3: Co-Routine Pipeline */}
                  {metrics.coroutinesCount > 0 && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: isDark ? '6px' : '2px',
                        background: isDark ? 'rgba(56, 189, 248, 0.12)' : '#f0f9ff',
                        border: `1px solid ${isDark ? 'rgba(56, 189, 248, 0.3)' : '#bae6fd'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', color: isDark ? '#38bdf8' : '#0369a1', fontSize: '12px' }}>
                        <span>⚙️</span>
                        <span>Streaming Co-Routine Evaluation</span>
                      </div>
                      <p style={{ fontSize: '11px', marginTop: '4px', color: 'var(--w95-text-color)' }}>
                        Subqueries and CTE views are being executed via cooperative multi-tasking co-routines, pipelining rows without materializing full intermediate tables.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'raw' && (
                /* Tab 3: Raw SQLite Bytecode View */
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>
                      Raw SQLite EXPLAIN QUERY PLAN opcode output:
                    </span>
                    <button
                      className="win95-button"
                      onClick={handleCopyRaw}
                      style={{ fontSize: '11px', padding: '2px 8px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <span>{copyFeedback ? '✓' : '📋'}</span>
                      <span>{copyFeedback ? 'Copied!' : 'Copy Plan'}</span>
                    </button>
                  </div>

                  <pre
                    style={{
                      flex: 1,
                      margin: 0,
                      padding: '10px',
                      background: isDark ? 'rgba(0, 0, 0, 0.45)' : '#f8f8f8',
                      color: isDark ? '#38bdf8' : '#000080',
                      fontFamily: 'var(--w95-mono)',
                      fontSize: '11px',
                      lineHeight: 1.6,
                      borderRadius: isDark ? '4px' : '0',
                      border: '1px solid var(--w95-border-dark, #808080)',
                      overflow: 'auto',
                    }}
                  >
                    {rawOutput}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Dialog Action Buttons Footer */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
            <span style={{ fontSize: '10px', opacity: 0.65 }}>
              Tip: Press <strong>F5</strong> to re-run your query after altering syntax to test optimizer effects.
            </span>
            <button
              className="win95-button"
              style={{ padding: '4px 20px', fontWeight: 'bold', fontSize: '11px' }}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
