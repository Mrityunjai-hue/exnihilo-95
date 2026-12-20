/**
 * ResultsGrid.tsx — Enhanced Windows 95 ListView Results Grid
 * Supports multi-statement tabs, export (CSV, JSON, INSERTs), column sorting,
 * quick row search filtering (ReDoS-safe), cell value inspection, and DOM Virtualization.
 *
 * NOTE: All React Hooks are declared unconditionally at top of component (Rules of Hooks).
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ExecutionSuccess } from '../../engine/executor';
import { Dialect } from '../../engine/parser';
import { useTheme } from '../../hooks/useTheme';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import type { MutationDiffDTO } from '../../engine/worker/protocol';
import {
  generateInsertStatements,
  generateDDLStatement,
  ExportColumnDef,
  ColumnType,
} from '../../engine/sql_exporter';
import { pickSmartChartColumns } from '../../utils/chartColumnPicker';
import { summarizeResultStory } from '../../engine/logical_stepper';
import {
  BoltSelectIcon,
  ChartBarsIcon,
  CopySheetsIcon,
  EditNibIcon,
  JsonBracesIcon,
  RerunCycleIcon,
  SearchLensIcon,
  SparkIdeaIcon,
  TablesArtifactIcon,
  VerifiedSealIcon,
} from '../Brand/ExIcons';

interface ResultsGridProps {
  result:          ExecutionSuccess | null;
  error?:          any;
  isLoading:       boolean;
  executionTimeMs: number | null;
  dialect?:        string;
  onRunSample?:    () => void;
}

const ROW_HEIGHT = 26;
const OVERSCAN = 5;

export type VisualLayout = 'dashboard' | 'bars' | 'line' | 'kpis' | 'profiler';

export const ResultsGrid: React.FC<ResultsGridProps> = ({
  result,
  error,
  isLoading,
  executionTimeMs,
  dialect = 'MySQL',
  onRunSample,
}) => {
  const [activeTab, setActiveTab] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortColIdx, setSortColIdx] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(300);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const { activeTheme } = useTheme();
  const isDark = activeTheme === 'macos-glass' || activeTheme === 'win95-noir';

  // Output View Mode ('data' for Grid, 'visual' for Instant Charting)
  const [viewMode, setViewMode] = useState<'data' | 'visual'>('data');
  const [chartType, setChartType] = useState<VisualLayout>('dashboard');
  const [selectedCatCol, setSelectedCatCol] = useState<number>(0);
  const [selectedNumCol, setSelectedNumCol] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);

  // Cell inspector modal state
  const [inspectedCell, setInspectedCell] = useState<{
    val: any;
    colName: string;
    rowIdx: number;
  } | null>(null);

  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [showDiffModal, setShowDiffModal] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [undoStatus, setUndoStatus] = useState<string | null>(null);

  const mutationDiff: MutationDiffDTO | null = useMemo(() => {
    if (!result) return null;
    if ((result as any).mutationDiff) return (result as any).mutationDiff;
    if (result.columns?.includes('rows_affected') && result.rows?.[0]?.[1] > 0) {
      return {
        tableName: result.inferredTables?.[0] || 'table',
        type: 'UPDATE',
        rowsAffected: Number(result.rows[0][1]),
        timestamp: Date.now(),
      };
    }
    return null;
  }, [result]);

  const handleUndoMutation = async () => {
    setIsUndoing(true);
    try {
      const res = await sqlWorkerClient.undoLastMutation();
      if (res && res.undone) {
        showToast('↩️ Mutation undone! Restored previous database state.');
        setUndoStatus('Mutation reverted.');
      } else {
        showToast(`Undo unavailable: ${res?.message || 'No checkpoint'}`);
      }
    } catch (e: any) {
      showToast(`Undo failed: ${e?.message || e}`);
    } finally {
      setIsUndoing(false);
    }
  };

  // Reset state when new query result arrives
  useEffect(() => {
    setActiveTab(0);
    setSearchQuery('');
    setSortColIdx(null);
    setSortDir('asc');
    setInspectedCell(null);
    setScrollTop(0);
    setUndoStatus(null);
    setShowDiffModal(false);
  }, [result]);


  // Update viewport height on resize or container mount
  useEffect(() => {
    if (!containerRef.current) return;
    const updateHeight = () => {
      if (containerRef.current) {
        setViewportHeight(containerRef.current.clientHeight || 300);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Extract active query result data safely for top-level hooks
  const currentResult = useMemo(() => {
    if (!result) return { columns: [] as string[], rows: [] as any[][], rowCount: 0 };
    const hasMultiple = Boolean(result.allResults && result.allResults.length > 1);
    if (hasMultiple && result.allResults && result.allResults[activeTab]) {
      return result.allResults[activeTab];
    }
    return { columns: result.columns || [], rows: result.rows || [], rowCount: result.rowCount || 0 };
  }, [result, activeTab]);

  const columns = useMemo(() => currentResult.columns || [], [currentResult]);
  const rowCount = currentResult.rowCount || 0;

  const rawRows = useMemo(() => {
    return currentResult.rows || [];
  }, [currentResult]);

  const resultStory = useMemo(
    () => summarizeResultStory(columns, rawRows),
    [columns, rawRows]
  );

  // Calculate memory byte size once when active raw rows change
  const dataSizeFormatted = useMemo(() => {
    if (!rawRows || rawRows.length === 0) return '0 B';
    const bytes = new Blob([JSON.stringify(rawRows)]).size;
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }, [rawRows]);

  // Filtered and Sorted Rows computation (Hook at top level)
  // Security Guardrail: Case-insensitive plain .includes() matching to prevent ReDoS
  const processedRows = useMemo(() => {
    if (!rawRows || rawRows.length === 0) return [];
    let list = rawRows
      .filter((r): r is any[] => Array.isArray(r))
      .map((row, originalIndex) => ({ row, originalIndex }));

    // Search filter (ReDoS Immunity: plain .includes())
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(({ row }) =>
        Array.isArray(row) && row.some((cell) => cell !== null && cell !== undefined && String(cell).toLowerCase().includes(q))
      );
    }

    // Interactive Column Sorting
    if (sortColIdx !== null) {
      list.sort((a, b) => {
        const valA = a.row[sortColIdx];
        const valB = b.row[sortColIdx];

        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;

        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortDir === 'asc' ? valA - valB : valB - valA;
        }

        const strA = String(valA).toLowerCase();
        const strB = String(valB).toLowerCase();
        return sortDir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
      });
    }

    return list;
  }, [rawRows, searchQuery, sortColIdx, sortDir]);

  // Virtualization Slice Math
  const visibleStartIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleEndIndex = Math.min(
    processedRows.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN
  );
  const visibleRows = processedRows.slice(visibleStartIndex, visibleEndIndex);

  const topSpacerHeight = visibleStartIndex * ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(0, (processedRows.length - visibleEndIndex) * ROW_HEIGHT);

  // Infer column data types from row values for clear header badges (Top-Level Hook)
  const columnTypes = useMemo(() => {
    return columns.map((_, colIdx) => {
      for (const row of rawRows) {
        if (!Array.isArray(row)) continue;
        const val = row[colIdx];
        if (val !== null && val !== undefined) {
          if (typeof val === 'number') {
            return Number.isInteger(val) ? 'INT' : 'DEC';
          }
          if (typeof val === 'boolean') return 'BOOL';
          if (typeof val === 'string') {
            if (/^\d{4}-\d{2}-\d{2}/.test(val)) return 'DATE';
            return 'TEXT';
          }
        }
      }
      return 'ANY';
    });
  }, [columns, rawRows]);

  // Identify numeric & categorical column indices for instant zero-config charting (Top-Level Hook)
  const numericColIndices = useMemo(() => {
    const indices: number[] = [];
    columns.forEach((_, idx) => {
      const hasNum = rawRows.some(r => typeof r[idx] === 'number');
      if (hasNum) indices.push(idx);
    });
    return indices;
  }, [columns, rawRows]);

  const categoricalColIndices = useMemo(() => {
    const indices: number[] = [];
    columns.forEach((_, idx) => {
      if (!numericColIndices.includes(idx)) indices.push(idx);
    });
    return indices.length > 0 ? indices : columns.map((_, i) => i);
  }, [columns, numericColIndices]);

  useEffect(() => {
    if (columns.length > 0) {
      const { catIndex, numIndex } = pickSmartChartColumns(columns, rawRows);
      setSelectedCatCol(catIndex);
      setSelectedNumCol(numIndex);
    }
  }, [columns, rawRows]);

  const chartData = useMemo(() => {
    if (rawRows.length === 0) return [];
    return rawRows.slice(0, 30).map((r, i) => {
      const rawCat = r[selectedCatCol];
      const label = rawCat !== null && rawCat !== undefined ? String(rawCat) : `Row ${i + 1}`;
      const rawVal = r[selectedNumCol];
      const value = typeof rawVal === 'number' ? rawVal : parseFloat(rawVal) || 0;
      return { label, value };
    });
  }, [rawRows, selectedCatCol, selectedNumCol]);

  const maxChartVal = useMemo(() => {
    return Math.max(...chartData.map(d => d.value), 0.0001);
  }, [chartData]);

  const minChartVal = useMemo(() => {
    if (chartData.length === 0) return 0;
    return Math.min(...chartData.map(d => d.value));
  }, [chartData]);

  const sumChartVal = useMemo(() => {
    return chartData.reduce((acc, d) => acc + d.value, 0);
  }, [chartData]);

  const avgChartVal = useMemo(() => {
    return chartData.length > 0 ? sumChartVal / chartData.length : 0;
  }, [chartData, sumChartVal]);

  const peakItem = useMemo(() => {
    if (chartData.length === 0) return null;
    return chartData.reduce((prev, curr) => (curr.value > prev.value ? curr : prev), chartData[0]);
  }, [chartData]);

  const floorItem = useMemo(() => {
    if (chartData.length === 0) return null;
    return chartData.reduce((prev, curr) => (curr.value < prev.value ? curr : prev), chartData[0]);
  }, [chartData]);

  const trajectoryDelta = useMemo(() => {
    if (chartData.length < 2) return null;
    const first = chartData[0].value;
    const last = chartData[chartData.length - 1].value;
    if (first === 0) return last === 0 ? 0 : 100;
    return ((last - first) / Math.abs(first)) * 100;
  }, [chartData]);

  // Column Profiling & Intelligence data (Top-Level Hook)
  const columnProfiles = useMemo(() => {
    if (!columns || columns.length === 0) return [];
    return columns.map((col, idx) => {
      let nonNullCount = 0;
      let nullCount = 0;
      const distinctSet = new Set<string>();
      let numSum = 0;
      let numCount = 0;
      let minNum = Infinity;
      let maxNum = -Infinity;
      let sampleVal: any = null;

      for (const r of rawRows) {
        const v = r[idx];
        if (v === null || v === undefined) {
          nullCount++;
        } else {
          nonNullCount++;
          distinctSet.add(typeof v === 'object' ? JSON.stringify(v) : String(v));
          if (sampleVal === null) sampleVal = v;
          if (typeof v === 'number') {
            numSum += v;
            numCount++;
            if (v < minNum) minNum = v;
            if (v > maxNum) maxNum = v;
          }
        }
      }

      const type = columnTypes[idx] || 'TEXT';
      const fillRate = rawRows.length > 0 ? (nonNullCount / rawRows.length) * 100 : 0;
      const isNumeric = numCount > 0;

      return {
        name: col,
        type,
        totalCount: rawRows.length,
        nonNullCount,
        nullCount,
        fillRate,
        distinctCount: distinctSet.size,
        sampleVal,
        isNumeric,
        min: isNumeric && minNum !== Infinity ? minNum : null,
        max: isNumeric && maxNum !== -Infinity ? maxNum : null,
        avg: isNumeric && numCount > 0 ? numSum / numCount : null,
      };
    });
  }, [columns, rawRows, columnTypes]);

  const showToast = (msg: string) => {
    setToastNotice(msg);
    setTimeout(() => setToastNotice(null), 2500);
  };

  // Early returns AFTER ALL hooks have been declared unconditionally (Rules of Hooks)
  if (isLoading) {
    return (
      <div
        className="win95-inset"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--w95-sunken-bg, #ffffff)',
          color: 'var(--w95-sunken-text, #000000)',
          gap: '8px',
        }}
      >
        <div style={{ fontSize: '28px', animation: 'spin 1s linear infinite' }}>⏳</div>
        <div style={{ fontSize: '12px', fontWeight: 'bold' }}>Executing Query in WebAssembly...</div>
        <div style={{ fontSize: '10px', color: 'var(--w95-dark-gray, #666)' }}>Inferring schema & generating synthetic dataset</div>
      </div>
    );
  }

  if (!result) {
    return (
      <div
        className="win95-inset"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--w95-sunken-bg, #ffffff)',
          color: 'var(--w95-sunken-text, #666666)',
          gap: '10px',
        }}
      >
        <TablesArtifactIcon size={32} color={isDark ? '#475569' : '#94a3b8'} />
        <div style={{ fontSize: '12px', textAlign: 'center', maxWidth: '360px', lineHeight: '1.5', opacity: 0.85 }}>
          Run any SQL query or press <strong>F5</strong> — ExNihilo automatically synthesizes realistic relational tables in memory.
        </div>
        {onRunSample && (
          <button
            type="button"
            className="win95-button"
            onClick={onRunSample}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 14px',
              fontSize: '11px',
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            <span style={{ color: '#008000', fontSize: '13px' }}>▶</span>
            <span>Run Sample Query (F5)</span>
          </button>
        )}
      </div>
    );
  }

  const { inferredTables, reusedTables, allResults } = result;
  const hasMultipleResults = Boolean(allResults && allResults.length > 1);

  // Handle column header click for sorting (ASC -> DESC -> Unsorted)
  const handleColumnSort = (colIdx: number) => {
    if (sortColIdx === colIdx) {
      if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortColIdx(null); // Clear sort
        setSortDir('asc');
      }
    } else {
      setSortColIdx(colIdx);
      setSortDir('asc');
    }
  };

  // Export handlers
  const handleExportCSV = () => {
    const rowsToExport = rawRows.filter((r): r is any[] => Array.isArray(r));
    if (rowsToExport.length === 0) return;
    const header = columns.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
    const body = rowsToExport
      .map((r) =>
        r
          .map((v) => {
            if (v === null || v === undefined) return '""';
            const str = String(v).replace(/"/g, '""');
            return `"${str}"`;
          })
          .join(',')
      )
      .join('\n');

    const csvContent = `${header}\n${body}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `query_result_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('✓ CSV file exported successfully.');
  };

  const handleExportJSON = () => {
    const rowsToExport = rawRows.filter((r): r is any[] => Array.isArray(r));
    if (rowsToExport.length === 0) return;
    const jsonArr = rowsToExport.map((r) => {
      const obj: Record<string, any> = {};
      columns.forEach((col, i) => {
        obj[col] = r[i];
      });
      return obj;
    });

    const jsonStr = JSON.stringify(jsonArr, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `query_result_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('✓ JSON file exported successfully.');
  };

  const handleExportExcel = () => {
    const rowsToExport = rawRows.filter((r): r is any[] => Array.isArray(r));
    if (rowsToExport.length === 0) return;

    let xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#000080" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="QueryResult">
  <Table>
   <Row>`;

    columns.forEach((col) => {
      xml += `<Cell ss:StyleID="Header"><Data ss:Type="String">${String(col).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</Data></Cell>`;
    });
    xml += `</Row>`;

    rowsToExport.forEach((row) => {
      xml += `<Row>`;
      row.forEach((val) => {
        if (val === null || val === undefined) {
          xml += `<Cell><Data ss:Type="String"></Data></Cell>`;
        } else if (typeof val === 'number') {
          xml += `<Cell><Data ss:Type="Number">${val}</Data></Cell>`;
        } else {
          const safeStr = String(val).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          xml += `<Cell><Data ss:Type="String">${safeStr}</Data></Cell>`;
        }
      });
      xml += `</Row>`;
    });

    xml += `</Table>
 </Worksheet>
</Workbook>`;

    const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `query_result_${Date.now()}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('✓ Excel spreadsheet (.xls) exported successfully.');
  };

  const handleExportSQL = () => {
    const rowsToExport = rawRows;
    if (rowsToExport.length === 0) return;
    const tableName = inferredTables[0] || 'result_data';
    const targetDialect = (dialect as Dialect) || 'MySQL';

    const insertStatements = generateInsertStatements(
      tableName,
      columns,
      rowsToExport,
      targetDialect
    );

    const blob = new Blob([insertStatements], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tableName}_inserts_${targetDialect.toLowerCase()}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`✓ Exported ${rowsToExport.length} INSERTs (${targetDialect}).`);
  };

  const handleExportDDL = () => {
    const tableName = inferredTables[0] || 'result_data';
    const targetDialect = (dialect as Dialect) || 'MySQL';

    // Infer basic types for columns from first non-null row
    const exportCols: ExportColumnDef[] = columns.map((colName, colIdx) => {
      let inferredType: ColumnType = 'VARCHAR';
      for (const row of rawRows) {
        const val = row[colIdx];
        if (val !== null && val !== undefined) {
          if (typeof val === 'number') {
            inferredType = Number.isInteger(val) ? 'INTEGER' : 'NUMERIC';
          } else if (typeof val === 'boolean') {
            inferredType = 'BOOLEAN';
          } else if (val instanceof Date || (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val))) {
            inferredType = 'TIMESTAMP';
          }
          break;
        }
      }
      return {
        name: colName,
        inferredType,
        isPrimaryKey: colName.toLowerCase() === 'id',
      };
    });

    const ddlStatement = generateDDLStatement(tableName, exportCols, targetDialect);
    const blob = new Blob([ddlStatement], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tableName}_schema_${targetDialect.toLowerCase()}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`✓ Exported Schema DDL (${targetDialect}).`);
  };

  return (
    <div
      className="win95-inset"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--w95-sunken-bg, #ffffff)',
        color: 'var(--w95-sunken-text, #000000)',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Safe DML Mutation Action Bar */}
      {mutationDiff && !undoStatus && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '4px 10px',
            background: isDark ? 'rgba(234, 179, 8, 0.2)' : '#fff8e1',
            borderBottom: '1px solid var(--w95-border-dark, #808080)',
            fontSize: '11px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <BoltSelectIcon size={13} color="#b45309" />
            <span>
              <strong>DML Mutation:</strong> {mutationDiff.rowsAffected} row{mutationDiff.rowsAffected === 1 ? '' : 's'} affected on <code>{mutationDiff.tableName}</code>.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {mutationDiff.preRows && mutationDiff.preRows.length > 0 && (
              <button
                className="win95-button"
                style={{ fontSize: '10px', padding: '1px 6px', display: 'flex', alignItems: 'center', gap: '4px' }}
                onClick={() => setShowDiffModal(true)}
              >
                <SearchLensIcon size={11} color="currentColor" />
                <span>Preview Diff</span>
              </button>
            )}
            <button
              className="win95-button"
              style={{ fontSize: '10px', padding: '1px 8px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '4px' }}
              onClick={handleUndoMutation}
              disabled={isUndoing}
            >
              <RerunCycleIcon size={11} color="currentColor" />
              <span>{isUndoing ? 'Reverting...' : '1-Click Undo'}</span>
            </button>
          </div>
        </div>
      )}
      {undoStatus && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '4px 10px',
            background: isDark ? 'rgba(34, 197, 94, 0.2)' : '#e6f4ea',
            borderBottom: '1px solid #34a853',
            fontSize: '11px',
            color: isDark ? '#4ade80' : '#137333',
            fontWeight: 'bold',
          }}
        >
          <VerifiedSealIcon size={13} color={isDark ? '#4ade80' : '#137333'} />
          <span style={{ marginLeft: '6px' }}>{undoStatus}</span>
        </div>
      )}

      {/* Action & Export Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '2px 6px',
          height: '28px',
          boxSizing: 'border-box',
          background: 'var(--w95-gray, #c0c0c0)',
          color: 'var(--w95-text-color, #000000)',
          borderBottom: '1px solid var(--w95-dark-gray, #808080)',
          fontSize: '11px',
          gap: '6px',
        }}
      >
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          {/* Output View Mode Toggles */}
          <button
            className={`win95-button ${viewMode === 'data' ? 'active' : ''}`}
            style={{
              fontSize: '11px',
              padding: '1px 8px',
              fontWeight: viewMode === 'data' ? 'bold' : 'normal',
              background: viewMode === 'data' ? 'var(--w95-sunken-bg, #ffffff)' : undefined,
              color: viewMode === 'data' ? 'var(--w95-sunken-text, #000000)' : undefined,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer',
            }}
            onClick={() => setViewMode('data')}
            title="View query results as tabular data grid"
          >
            <TablesArtifactIcon size={12} color="currentColor" />
            <span>Data</span>
          </button>

          <button
            className={`win95-button ${viewMode === 'visual' ? 'active' : ''}`}
            style={{
              fontSize: '11px',
              padding: '1px 8px',
              fontWeight: viewMode === 'visual' ? 'bold' : 'normal',
              background: viewMode === 'visual' ? 'var(--w95-sunken-bg, #ffffff)' : undefined,
              color: viewMode === 'visual' ? 'var(--w95-sunken-text, #000000)' : undefined,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer',
            }}
            onClick={() => setViewMode('visual')}
            title="Visualize query results as interactive charts"
          >
            <ChartBarsIcon size={12} color="currentColor" />
            <span>Visual</span>
          </button>

          <div className="win95-divider-v" style={{ margin: '0 2px' }} />

          {/* Consolidated Export Dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              className="win95-button"
              style={{ fontSize: '11px', padding: '1px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              onClick={() => setExportMenuOpen((prev) => !prev)}
              title="Export result set to file format"
            >
              <CopySheetsIcon size={11} color="currentColor" />
              <span>Export ▾</span>
            </button>

            {exportMenuOpen && (
              <div
                className="win95-window"
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  marginTop: '2px',
                  width: '180px',
                  background: 'var(--w95-gray, #c0c0c0)',
                  boxShadow: '2px 2px 8px rgba(0,0,0,0.3)',
                  padding: '2px',
                  zIndex: 99999,
                }}
              >
                <div
                  className="win95-menu-item"
                  onClick={() => { handleExportCSV(); setExportMenuOpen(false); }}
                  style={{ padding: '4px 8px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <CopySheetsIcon size={12} />
                  <span>Export as CSV File</span>
                </div>
                <div
                  className="win95-menu-item"
                  onClick={() => { handleExportExcel(); setExportMenuOpen(false); }}
                  style={{ padding: '4px 8px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <TablesArtifactIcon size={12} color="#15803d" />
                  <span>Export as Excel Sheet (.xls)</span>
                </div>
                <div
                  className="win95-menu-item"
                  onClick={() => { handleExportJSON(); setExportMenuOpen(false); }}
                  style={{ padding: '4px 8px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <JsonBracesIcon size={12} />
                  <span>Export as JSON File</span>
                </div>
                <div
                  className="win95-menu-item"
                  onClick={() => { handleExportSQL(); setExportMenuOpen(false); }}
                  style={{ padding: '4px 8px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <EditNibIcon size={12} />
                  <span>Export as SQL INSERTs</span>
                </div>
                <div
                  className="win95-menu-item"
                  onClick={() => { handleExportDDL(); setExportMenuOpen(false); }}
                  style={{ padding: '4px 8px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <BoltSelectIcon size={12} />
                  <span>Export as DDL Schema</span>
                </div>
              </div>
            )}
          </div>

          {toastNotice && (
            <span style={{ color: '#006600', fontWeight: 'bold', fontSize: '10px' }}>
              {toastNotice}
            </span>
          )}
        </div>

        {/* Quick Row Search Input */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--w95-text-color, #000000)' }}>Filter:</label>
          <input
            type="text"
            className="win95-sunken"
            placeholder="Search rows..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '130px', padding: '1px 4px', fontSize: '10px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
          />
          {searchQuery && (
            <button
              className="win95-button"
              style={{ fontSize: '9px', padding: '0 4px', minHeight: '18px' }}
              onClick={() => setSearchQuery('')}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Multi-Query Result Tabs */}
      {hasMultipleResults && allResults && (
        <div
          style={{
            display: 'flex',
            gap: '2px',
            background: 'var(--w95-gray, #d4d0c8)',
            color: 'var(--w95-text-color, #000000)',
            padding: '3px 4px 0 4px',
            borderBottom: '1px solid var(--w95-dark-gray, #808080)',
            overflowX: 'auto',
          }}
        >
          {allResults.map((r, idx) => {
            const isActive = activeTab === idx;
            return (
              <button
                key={idx}
                className={`win95-tab ${isActive ? 'active' : ''}`}
                style={{
                  fontSize: '11px',
                  padding: '2px 8px',
                  fontWeight: isActive ? 'bold' : 'normal',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer',
                }}
                onClick={() => setActiveTab(idx)}
              >
                <span>📊</span>
                <span>Query #{r.queryIndex} ({r.rowCount} rows)</span>
              </button>
            );
          })}
        </div>
      )}

      {viewMode === 'visual' ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}>
          {/* Visual Controls Strip */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '4px 8px',
              background: 'var(--w95-gray, #c0c0c0)',
              borderBottom: '1px solid var(--w95-dark-gray, #808080)',
              fontSize: '11px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
              <strong>View:</strong>
              <select
                className="win95-sunken"
                value={chartType}
                onChange={(e) => setChartType(e.target.value as any)}
                style={{ padding: '1px 4px', fontSize: '11px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
              >
                <option value="dashboard">📊 Executive Dashboard (All-in-One)</option>
                <option value="bars">📶 Proportional Distribution</option>
                <option value="line">📈 Trajectory & Trend Area</option>
                <option value="kpis">🎛️ Metric KPI Cards</option>
                <option value="profiler">📋 Column Health & Profiler</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
              <strong>Category (X):</strong>
              <select
                className="win95-sunken"
                value={selectedCatCol}
                onChange={(e) => setSelectedCatCol(Number(e.target.value))}
                style={{ padding: '1px 4px', fontSize: '11px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
              >
                {columns.map((c, i) => (
                  <option key={i} value={i}>{c}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
              <strong>Metric (Y):</strong>
              <select
                className="win95-sunken"
                value={selectedNumCol}
                onChange={(e) => setSelectedNumCol(Number(e.target.value))}
                style={{ padding: '1px 4px', fontSize: '11px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
              >
                {columns.map((c, i) => (
                  <option key={i} value={i}>{c}</option>
                ))}
              </select>
            </div>

            <span style={{ marginLeft: 'auto', fontSize: '10px', opacity: 0.85, whiteSpace: 'nowrap' }}>
              Total: <strong>{sumChartVal.toLocaleString()}</strong> │ Avg: <strong>{avgChartVal.toFixed(2)}</strong> │ Peak: <strong>{maxChartVal.toLocaleString()}</strong>
            </span>
          </div>

          {/* Visual Canvas Viewport */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {rawRows.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 12px', opacity: 0.7 }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>📊</div>
                <strong style={{ fontSize: '13px' }}>No query result data available</strong>
                <p style={{ fontSize: '11px', marginTop: '4px' }}>Execute a query first to visualize results.</p>
              </div>
            ) : numericColIndices.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 12px', opacity: 0.8 }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>💡</div>
                <strong style={{ fontSize: '13px' }}>No numeric columns found in this result set</strong>
                <p style={{ fontSize: '11px', marginTop: '4px' }}>
                  Include numeric fields (e.g. <code>COUNT()</code>, <code>SUM()</code>, <code>price</code>, <code>value</code>) in your query to render charts.
                </p>
              </div>
            ) : (
              <>
                {/* 1. Executive Metric KPI Row (Rendered in 'dashboard' or 'kpis' modes) */}
                {(chartType === 'dashboard' || chartType === 'kpis') && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                    <div className="win95-sunken" style={{ padding: '12px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)', borderRadius: isDark ? '6px' : '0' }}>
                      <div style={{ fontSize: '10px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>
                        {/^total$/i.test(columns[selectedNumCol]) ? 'SUM OF TOTAL' : `TOTAL ${columns[selectedNumCol]}`}
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 'bold', marginTop: '6px', color: isDark ? '#38bdf8' : '#000080' }}>
                        {sumChartVal.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '10px', opacity: 0.6, marginTop: '4px' }}>Cumulative across {chartData.length} records</div>
                    </div>

                    <div className="win95-sunken" style={{ padding: '12px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)', borderRadius: isDark ? '6px' : '0' }}>
                      <div style={{ fontSize: '10px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>
                        MEAN AVERAGE
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 'bold', marginTop: '6px', color: isDark ? '#4ade80' : '#006600' }}>
                        {avgChartVal.toFixed(2)}
                      </div>
                      <div style={{ fontSize: '10px', opacity: 0.6, marginTop: '4px' }}>Per category record</div>
                    </div>

                    <div className="win95-sunken" style={{ padding: '12px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)', borderRadius: isDark ? '6px' : '0' }}>
                      <div style={{ fontSize: '10px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>
                        PEAK MAXIMUM
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 'bold', marginTop: '6px', color: isDark ? '#f43f5e' : '#800000' }}>
                        {maxChartVal.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '10px', opacity: 0.6, marginTop: '4px', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                        Top: {peakItem?.label || 'N/A'}
                      </div>
                    </div>

                    <div className="win95-sunken" style={{ padding: '12px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)', borderRadius: isDark ? '6px' : '0' }}>
                      <div style={{ fontSize: '10px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 'bold' }}>
                        FLOOR MINIMUM
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 'bold', marginTop: '6px', color: isDark ? '#a78bfa' : '#4b0082' }}>
                        {minChartVal.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '10px', opacity: 0.6, marginTop: '4px', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                        Low: {floorItem?.label || 'N/A'}
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. Dual-Panel Analytical Visuals (Bar Breakdown + Trajectory Area) */}
                {(chartType === 'dashboard' || chartType === 'bars' || chartType === 'line') && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: chartType === 'dashboard' ? 'repeat(auto-fit, minmax(360px, 1fr))' : '1fr',
                      gap: '12px',
                    }}
                  >
                    {/* Left Panel: Category Proportional Distribution */}
                    {(chartType === 'dashboard' || chartType === 'bars') && (
                      <div
                        className="win95-sunken"
                        style={{
                          padding: '12px',
                          background: 'var(--w95-sunken-bg, #ffffff)',
                          color: 'var(--w95-sunken-text, #000000)',
                          borderRadius: isDark ? '6px' : '0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--w95-border-dark)', paddingBottom: '6px' }}>
                          <span style={{ fontWeight: 'bold', fontSize: '12px' }}>
                            📶 Category Distribution ({columns[selectedCatCol]})
                          </span>
                          <span style={{ fontSize: '10px', opacity: 0.7 }}>
                            Top {Math.min(chartData.length, 15)} records
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: chartType === 'dashboard' ? '280px' : 'none', overflowY: 'auto' }}>
                          {chartData.slice(0, 15).map((d, idx) => {
                            const pct = Math.max(3, (d.value / maxChartVal) * 100);
                            const retroPalette = ['#000080', '#008080', '#800080', '#808000', '#006600', '#800000', '#1084d0'];
                            const barColor = isDark
                              ? 'linear-gradient(90deg, #38bdf8, #818cf8)'
                              : retroPalette[idx % retroPalette.length];

                            return (
                              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px' }}>
                                <span style={{ width: '18px', textAlign: 'center', opacity: 0.6, fontSize: '10px' }}>#{idx + 1}</span>
                                <div
                                  style={{
                                    width: '110px',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    fontWeight: 'bold',
                                    textAlign: 'right',
                                    color: 'var(--w95-sunken-text, #000000)',
                                  }}
                                  title={d.label}
                                >
                                  {d.label}
                                </div>

                                <div
                                  className="win95-sunken"
                                  style={{
                                    flex: 1,
                                    height: '18px',
                                    background: 'var(--w95-sunken-bg, #ffffff)',
                                    position: 'relative',
                                    overflow: 'hidden',
                                    display: 'flex',
                                    alignItems: 'center',
                                    borderRadius: isDark ? '4px' : '0',
                                  }}
                                >
                                  <div
                                    style={{
                                      width: `${pct}%`,
                                      height: '100%',
                                      background: barColor,
                                      transition: 'width 0.3s ease-out',
                                      borderRight: isDark ? 'none' : '1px solid #000000',
                                    }}
                                  />
                                </div>

                                <div
                                  style={{
                                    minWidth: '75px',
                                    fontWeight: 'bold',
                                    fontFamily: 'var(--w95-mono)',
                                    fontSize: '11px',
                                    textAlign: 'right',
                                    color: 'var(--w95-sunken-text, #000000)',
                                  }}
                                >
                                  {d.value.toLocaleString()}
                                  <span style={{ fontSize: '9px', opacity: 0.65, marginLeft: '4px' }}>
                                    ({sumChartVal > 0 ? ((d.value / sumChartVal) * 100).toFixed(0) : 0}%)
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Right Panel: Trajectory & Trend Polyline Area */}
                    {(chartType === 'dashboard' || chartType === 'line') && (
                      <div
                        className="win95-sunken"
                        style={{
                          padding: '12px',
                          background: 'var(--w95-sunken-bg, #ffffff)',
                          color: 'var(--w95-sunken-text, #000000)',
                          borderRadius: isDark ? '6px' : '0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--w95-border-dark)', paddingBottom: '6px' }}>
                          <span style={{ fontWeight: 'bold', fontSize: '12px' }}>
                            📈 Value Trajectory & Trendline
                          </span>
                          {trajectoryDelta !== null && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 'bold',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: trajectoryDelta >= 0 ? (isDark ? 'rgba(74, 222, 128, 0.2)' : '#e6f4ea') : (isDark ? 'rgba(244, 63, 94, 0.2)' : '#fce8e6'),
                                color: trajectoryDelta >= 0 ? (isDark ? '#4ade80' : '#137333') : (isDark ? '#f43f5e' : '#c5221f'),
                              }}
                            >
                              {trajectoryDelta >= 0 ? `▲ +${trajectoryDelta.toFixed(1)}%` : `▼ ${trajectoryDelta.toFixed(1)}%`}
                            </span>
                          )}
                        </div>

                        <div style={{ padding: '6px 0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <svg viewBox="0 0 500 170" style={{ width: '100%', height: '170px', overflow: 'visible' }}>
                            {/* Gridlines */}
                            <line x1="0" y1="20" x2="500" y2="20" stroke="var(--w95-dark-gray)" strokeDasharray="3 3" opacity="0.3" />
                            <line x1="0" y1="80" x2="500" y2="80" stroke="var(--w95-dark-gray)" strokeDasharray="3 3" opacity="0.3" />
                            <line x1="0" y1="140" x2="500" y2="140" stroke="var(--w95-dark-gray)" strokeWidth="1" opacity="0.6" />

                            {chartData.length > 1 && (
                              <>
                                <polygon
                                  points={`0,140 ${chartData.map((d, idx) => {
                                    const x = (idx / (chartData.length - 1)) * 500;
                                    const y = 140 - (d.value / maxChartVal) * 120;
                                    return `${x},${y}`;
                                  }).join(' ')} 500,140`}
                                  fill={isDark ? 'rgba(56, 189, 248, 0.18)' : 'rgba(0, 0, 128, 0.12)'}
                                />
                                <polyline
                                  points={chartData.map((d, idx) => {
                                    const x = (idx / (chartData.length - 1)) * 500;
                                    const y = 140 - (d.value / maxChartVal) * 120;
                                    return `${x},${y}`;
                                  }).join(' ')}
                                  fill="none"
                                  stroke={isDark ? '#38bdf8' : '#000080'}
                                  strokeWidth="2.5"
                                />
                                {chartData.map((d, idx) => {
                                  const x = (idx / (chartData.length - 1)) * 500;
                                  const y = 140 - (d.value / maxChartVal) * 120;
                                  return (
                                    <g key={idx}>
                                      <circle cx={x} cy={y} r="3.5" fill={isDark ? '#38bdf8' : '#000080'} />
                                      {chartData.length <= 15 && (
                                        <text x={x} y={y - 7} textAnchor="middle" fontSize="8.5" fill="var(--w95-sunken-text, #000000)" fontWeight="bold">
                                          {d.value}
                                        </text>
                                      )}
                                    </g>
                                  );
                                })}
                              </>
                            )}
                          </svg>

                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', opacity: 0.75, padding: '0 4px' }}>
                            <span>Start: {chartData[0]?.label}</span>
                            <span>Mid: {chartData[Math.floor(chartData.length / 2)]?.label}</span>
                            <span>End: {chartData[chartData.length - 1]?.label}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Column Profiling & Intelligence Matrix (Rendered in 'dashboard' or 'profiler' modes) */}
                {(chartType === 'dashboard' || chartType === 'profiler') && (
                  <div
                    className="win95-sunken"
                    style={{
                      padding: '12px',
                      background: 'var(--w95-sunken-bg, #ffffff)',
                      color: 'var(--w95-sunken-text, #000000)',
                      borderRadius: isDark ? '6px' : '0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--w95-border-dark)', paddingBottom: '6px' }}>
                      <span style={{ fontWeight: 'bold', fontSize: '12px' }}>
                        📋 Column Profiler & Health Matrix
                      </span>
                      <span style={{ fontSize: '10px', opacity: 0.7 }}>
                        {columns.length} columns inspected across {rawRows.length} rows
                      </span>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                      <table className="win95-grid" style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: 'var(--w95-gray, #c0c0c0)' }}>
                            <th style={{ textAlign: 'left', padding: '4px 8px' }}>Column</th>
                            <th style={{ textAlign: 'center', padding: '4px 8px' }}>Type</th>
                            <th style={{ textAlign: 'left', padding: '4px 8px' }}>Completeness</th>
                            <th style={{ textAlign: 'center', padding: '4px 8px' }}>Distinct</th>
                            <th style={{ textAlign: 'left', padding: '4px 8px' }}>Summary / Range</th>
                          </tr>
                        </thead>
                        <tbody>
                          {columnProfiles.map((p, idx) => (
                            <tr key={idx} style={{ height: '24px' }}>
                              <td style={{ fontWeight: 'bold', padding: '3px 8px' }}>{p.name}</td>
                              <td style={{ textAlign: 'center', padding: '3px 8px' }}>
                                <span style={{ fontSize: '9px', padding: '1px 4px', borderRadius: '3px', background: isDark ? 'rgba(255,255,255,0.1)' : '#e0e0e0', fontFamily: 'var(--w95-mono)' }}>
                                  {p.type}
                                </span>
                              </td>
                              <td style={{ padding: '3px 8px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <div style={{ width: '60px', height: '8px', background: isDark ? 'rgba(255,255,255,0.1)' : '#e0e0e0', borderRadius: '4px', overflow: 'hidden' }}>
                                    <div style={{ width: `${p.fillRate}%`, height: '100%', background: p.fillRate === 100 ? '#22c55e' : '#eab308' }} />
                                  </div>
                                  <span>{p.fillRate.toFixed(0)}% ({p.nonNullCount}/{p.totalCount})</span>
                                </div>
                              </td>
                              <td style={{ textAlign: 'center', padding: '3px 8px', fontFamily: 'var(--w95-mono)' }}>
                                {p.distinctCount}
                              </td>
                              <td style={{ padding: '3px 8px', fontSize: '10px', opacity: 0.85, fontFamily: p.isNumeric ? 'var(--w95-mono)' : undefined }}>
                                {p.isNumeric ? (
                                  `Min: ${p.min?.toLocaleString()} │ Max: ${p.max?.toLocaleString()} │ Avg: ${p.avg?.toFixed(2)}`
                                ) : (
                                  `Sample: "${String(p.sampleVal || '').slice(0, 24)}"`
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
      /* Virtualized Scrollable Grid Table + Offline Result Storyteller */
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
        {resultStory && (
          <div
            style={{
              padding: '3px 8px',
              background: isDark ? 'rgba(59, 130, 246, 0.14)' : '#f0f7ff',
              borderBottom: '1px solid var(--w95-dark-gray, #808080)',
              color: isDark ? '#cbd5e1' : '#1e3a8a',
              fontSize: '10.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              flexShrink: 0,
            }}
          >
            <SparkIdeaIcon size={11} color={isDark ? '#60a5fa' : '#2563eb'} />
            <span><strong>Summary:</strong> {resultStory}</span>
          </div>
        )}
      <div
        ref={containerRef}
        onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
        style={{ flex: 1, overflow: 'auto', position: 'relative', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
      >
        <table className="win95-grid" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ position: 'sticky', top: 0, zIndex: 10, background: 'var(--w95-gray, #c0c0c0)', color: 'var(--w95-text-color, #000000)' }}>
              <th style={{ width: '40px', textAlign: 'center' }}>#</th>
              {columns.map((col, idx) => {
                const isSorted = sortColIdx === idx;
                const colType = columnTypes[idx] || 'ANY';
                return (
                  <th
                    key={idx}
                    onClick={() => handleColumnSort(idx)}
                    style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap', padding: '3px 8px' }}
                    title={`Click to sort ${col} (${colType}) (ASC -> DESC -> Unsorted)`}
                  >
                    <span style={{ fontWeight: 'bold' }}>{col}</span>
                    <span style={{ marginLeft: '4px', fontSize: '9px', opacity: 0.65, fontWeight: 'normal', fontFamily: 'var(--w95-mono)' }}>
                      [{colType}]
                    </span>
                    {isSorted && (
                      <span style={{ marginLeft: '4px', fontSize: '9px', color: 'var(--w95-text-color, #000080)' }}>
                        {sortDir === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {processedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} style={{ textAlign: 'center', padding: '16px', color: 'var(--w95-dark-gray, #666)' }}>
                  {searchQuery ? 'No rows match filter criteria.' : 'Query executed successfully (0 rows returned).'}
                </td>
              </tr>
            ) : (
              <>
                {/* Top Virtual Spacer */}
                {topSpacerHeight > 0 && (
                  <tr style={{ height: `${topSpacerHeight}px` }}>
                    <td colSpan={columns.length + 1} style={{ padding: 0, border: 'none' }} />
                  </tr>
                )}

                {/* Visible Virtual Window Rows */}
                {visibleRows.map(({ row, originalIndex }) => (
                  <tr key={originalIndex} style={{ height: `${ROW_HEIGHT}px` }}>
                    <td style={{ textAlign: 'center', color: 'var(--w95-text-color, #888)', background: 'var(--w95-gray, #f5f5f5)', fontWeight: 'bold', fontSize: '10px' }}>
                      {originalIndex + 1}
                    </td>
                    {Array.isArray(row) ? row.map((val, colIdx) => {
                      const isNum = typeof val === 'number';
                      return (
                        <td
                          key={colIdx}
                          onDoubleClick={() => setInspectedCell({ val, colName: columns[colIdx], rowIdx: originalIndex + 1 })}
                            onClick={() => {
                              if (val !== null && val !== undefined && typeof navigator !== 'undefined' && navigator.clipboard) {
                                navigator.clipboard.writeText(typeof val === 'object' ? JSON.stringify(val) : String(val));
                                showToast(`Copied: ${String(val).slice(0, 24)}`);
                              }
                            }}
                            title="Click to copy, double-click to inspect cell value"
                            style={{
                              cursor: 'pointer',
                              textAlign: isNum ? 'right' : 'left',
                              fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                              fontFamily: isNum ? 'var(--w95-mono)' : undefined,
                              padding: '2px 8px',
                            }}
                          >
                            {val === null || val === undefined ? (
                              <span
                                style={{
                                  fontSize: '9.5px',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  background: isDark ? 'rgba(148, 163, 184, 0.16)' : '#f1f5f9',
                                  color: isDark ? '#94a3b8' : '#64748b',
                                  fontStyle: 'italic',
                                }}
                              >
                                NULL
                              </span>
                            ) : typeof val === 'object' ? (
                            JSON.stringify(val)
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    }) : null}
                  </tr>
                ))}

                {/* Bottom Virtual Spacer */}
                {bottomSpacerHeight > 0 && (
                  <tr style={{ height: `${bottomSpacerHeight}px` }}>
                    <td colSpan={columns.length + 1} style={{ padding: 0, border: 'none' }} />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>
      </div>
      )}

      {/* Grid Bottom Summary Bar */}
      <div className="win95-statusbar">
        <div className="win95-statusbar-pane">
          Rows: <strong>{processedRows.length}</strong> {searchQuery && `(filtered from ${rowCount})`}
        </div>
        <div className="win95-statusbar-pane">
          Size: <strong>{dataSizeFormatted}</strong>
        </div>
        <div className="win95-statusbar-pane">
          Time: <strong>{executionTimeMs !== null ? `${executionTimeMs.toFixed(1)} ms` : '0 ms'}</strong>
        </div>
        {inferredTables.length > 0 && (
          <div className="win95-statusbar-pane" style={{ color: 'var(--w95-text-color, #000080)' }}>
            Inferred: <strong>{inferredTables.join(', ')}</strong>
          </div>
        )}
        {reusedTables.length > 0 && (
          <div className="win95-statusbar-pane" style={{ color: 'var(--w95-text-color, #006600)' }}>
            Cached: <strong>{reusedTables.join(', ')}</strong>
          </div>
        )}
      </div>

      {/* Win95 Cell Value Inspector Modal */}
      {inspectedCell && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
          }}
        >
          <div className="win95-window" style={{ width: '420px', boxShadow: '4px 4px 10px rgba(0,0,0,0.5)' }}>
            <div className="win95-titlebar">
              <div className="win95-titlebar-text">
                <span>🔍</span>
                <span>Cell Inspector — [{inspectedCell.colName}] Row #{inspectedCell.rowIdx}</span>
              </div>
              <div className="win95-titlebar-controls">
                <button className="win95-btn-titlebar" onClick={() => setInspectedCell(null)}>
                  ✕
                </button>
              </div>
            </div>

            <div style={{ padding: '12px' }}>
              <div style={{ fontSize: '11px', fontWeight: 'bold', marginBottom: '4px' }}>
                Column: <span style={{ color: 'var(--w95-text-color, #000080)' }}>{inspectedCell.colName}</span> | Type:{' '}
                <span style={{ color: 'var(--w95-text-color, #800080)' }}>{inspectedCell.val === null ? 'NULL' : typeof inspectedCell.val}</span>
              </div>

              <textarea
                readOnly
                className="win95-sunken"
                value={
                  inspectedCell.val === null || inspectedCell.val === undefined
                    ? '<NULL>'
                    : typeof inspectedCell.val === 'object'
                    ? JSON.stringify(inspectedCell.val, null, 2)
                    : String(inspectedCell.val)
                }
                style={{
                  width: '100%',
                  height: '140px',
                  fontFamily: 'monospace',
                  fontSize: '11px',
                  background: 'var(--w95-sunken-bg, #ffffff)',
                  color: 'var(--w95-sunken-text, #000000)',
                  boxSizing: 'border-box',
                }}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
                <span style={{ fontSize: '10px', color: '#666' }}>
                  Length: {String(inspectedCell.val || '').length} characters
                </span>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    className="win95-button"
                    onClick={() => {
                      navigator.clipboard.writeText(String(inspectedCell.val || ''));
                      showToast('✓ Cell value copied to clipboard.');
                    }}
                  >
                    📋 Copy Value
                  </button>
                  <button className="win95-button" style={{ fontWeight: 'bold' }} onClick={() => setInspectedCell(null)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Safe DML Mutation Diff Modal */}
      {showDiffModal && mutationDiff && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
            padding: '12px',
          }}
          onClick={() => setShowDiffModal(false)}
        >
          <div
            className="win95-window"
            style={{
              width: '560px',
              maxWidth: '95vw',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '4px 4px 12px rgba(0,0,0,0.5)',
              background: 'var(--w95-gray, #c0c0c0)',
              color: 'var(--w95-text-color, #000000)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="win95-titlebar" style={{ padding: '3px 6px' }}>
              <div className="win95-titlebar-text">
                <span>🔍</span>
                <span>DML Mutation Diff — {mutationDiff.tableName}</span>
              </div>
              <div className="win95-titlebar-controls">
                <button className="win95-btn-titlebar" onClick={() => setShowDiffModal(false)}>
                  ✕
                </button>
              </div>
            </div>

            <div style={{ padding: '10px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '11px' }}>
                Showing sample rows before and after the <strong>{mutationDiff.type}</strong> operation ({mutationDiff.rowsAffected} rows modified):
              </div>

              <div>
                <strong style={{ fontSize: '11px', color: '#c5221f' }}>🟥 State Before Mutation:</strong>
                <pre
                  className="win95-sunken"
                  style={{
                    padding: '6px',
                    fontSize: '10px',
                    maxHeight: '120px',
                    overflow: 'auto',
                    background: 'var(--w95-sunken-bg, #ffffff)',
                    color: 'var(--w95-sunken-text, #000000)',
                  }}
                >
                  {JSON.stringify(mutationDiff.preRows || [], null, 2)}
                </pre>
              </div>

              <div>
                <strong style={{ fontSize: '11px', color: '#137333' }}>🟩 State After Mutation:</strong>
                <pre
                  className="win95-sunken"
                  style={{
                    padding: '6px',
                    fontSize: '10px',
                    maxHeight: '120px',
                    overflow: 'auto',
                    background: 'var(--w95-sunken-bg, #ffffff)',
                    color: 'var(--w95-sunken-text, #000000)',
                  }}
                >
                  {JSON.stringify(mutationDiff.postRows || [], null, 2)}
                </pre>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', padding: '8px 10px', borderTop: '1px solid var(--w95-dark-gray)' }}>
              <button
                className="win95-button"
                style={{ fontWeight: 'bold' }}
                onClick={() => {
                  setShowDiffModal(false);
                  handleUndoMutation();
                }}
              >
                ↩️ Revert (Undo)
              </button>
              <button className="win95-button" onClick={() => setShowDiffModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
