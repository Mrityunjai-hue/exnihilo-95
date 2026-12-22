/**
 * useNotebookKernel.ts — Single-Flight FIFO Execution Engine for SQL Notebooks
 *
 * Guarantees deterministic Jupyter execution semantics:
 * - Strict sequential execution (one sqlWorkerClient.execute at a time)
 * - Sequential In [n] execution counter
 * - Halt queue automatically on first error so downstream cells do not run against invalid state
 * - Clean interrupt / Stop support without corrupting prior session tables
 */

'use client';

import { useCallback, useRef, useState } from 'react';
import type { Dialect } from '../engine/parser';
import type { ExecutionSuccess } from '../engine/executor';
import { sqlWorkerClient } from '../engine/worker/SQLWorkerClient';
import {
  EMPTY_CELL_RUNTIME,
  type CellRuntimeState,
  type NotebookCell,
} from '../types/notebook';

export interface UseNotebookKernelOptions {
  dialect: Dialect;
  rowsPerTable: number;
  onCellSuccess?: (sql: string, result: ExecutionSuccess) => void;
  onRefreshCatalog?: () => Promise<void> | void;
}

export function useNotebookKernel({
  dialect,
  rowsPerTable,
  onCellSuccess,
  onRefreshCatalog,
}: UseNotebookKernelOptions) {
  const [runtimes, setRuntimes] = useState<Record<string, CellRuntimeState>>({});
  const [isBusy, setIsBusy] = useState(false);

  const counterRef = useRef(0);
  const queueRef = useRef<Array<{ id: string; source: string }>>([]);
  const isPumpingRef = useRef(false);
  const stopFlagRef = useRef(false);
  const dialectRef = useRef(dialect);
  const rowsRef = useRef(rowsPerTable);
  const callbacksRef = useRef({ onCellSuccess, onRefreshCatalog });

  dialectRef.current = dialect;
  rowsRef.current = rowsPerTable;
  callbacksRef.current = { onCellSuccess, onRefreshCatalog };

  const setCellRuntime = useCallback(
    (cellId: string, updater: (prev: CellRuntimeState) => CellRuntimeState) => {
      setRuntimes((prev) => ({
        ...prev,
        [cellId]: updater(prev[cellId] ?? { ...EMPTY_CELL_RUNTIME }),
      }));
    },
    []
  );

  const drainPendingToIdle = useCallback((pendingIds: string[]) => {
    if (pendingIds.length === 0) return;
    setRuntimes((prev) => {
      const next = { ...prev };
      for (const id of pendingIds) {
        const cur = next[id];
        if (cur && cur.status === 'queued') {
          next[id] = { ...cur, status: 'idle' };
        }
      }
      return next;
    });
  }, []);

  const pumpQueue = useCallback(async () => {
    if (isPumpingRef.current) return;
    isPumpingRef.current = true;
    stopFlagRef.current = false;
    setIsBusy(true);

    try {
      while (queueRef.current.length > 0 && !stopFlagRef.current) {
        const item = queueRef.current.shift()!;
        const trimmed = item.source.trim();
        if (!trimmed) {
          setCellRuntime(item.id, (prev) => ({ ...prev, status: 'idle' }));
          continue;
        }

        const runSeq = ++counterRef.current;
        setCellRuntime(item.id, (prev) => ({
          ...prev,
          status: 'running',
          executionCount: runSeq,
          error: null,
        }));

        try {
          const res = await sqlWorkerClient.execute(trimmed, dialectRef.current, {
            rowsPerTable: rowsRef.current,
          });

          if (stopFlagRef.current) {
            setCellRuntime(item.id, (prev) => ({
              ...prev,
              status: 'error',
              error: 'Execution interrupted by user.',
            }));
            break;
          }

          if (res.ok) {
            setCellRuntime(item.id, (prev) => ({
              ...prev,
              status: 'success',
              executionCount: runSeq,
              result: res,
              error: null,
              execMs: res.executionTimeMs,
              outputCollapsed: false,
            }));
            callbacksRef.current.onCellSuccess?.(trimmed, res);
            await callbacksRef.current.onRefreshCatalog?.();
          } else {
            setCellRuntime(item.id, (prev) => ({
              ...prev,
              status: 'error',
              executionCount: runSeq,
              result: null,
              error: res.message,
              execMs: res.executionTimeMs,
              outputCollapsed: false,
            }));
            // Stop Run All cleanly on first error (exact Jupyter behavior)
            const abandoned = queueRef.current.splice(0).map((q) => q.id);
            drainPendingToIdle(abandoned);
            break;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Query execution failed.';
          setCellRuntime(item.id, (prev) => ({
            ...prev,
            status: 'error',
            executionCount: runSeq,
            result: null,
            error: msg,
            outputCollapsed: false,
          }));
          const abandoned = queueRef.current.splice(0).map((q) => q.id);
          drainPendingToIdle(abandoned);
          break;
        }
      }
    } finally {
      const remaining = queueRef.current.splice(0).map((q) => q.id);
      drainPendingToIdle(remaining);
      isPumpingRef.current = false;
      stopFlagRef.current = false;
      setIsBusy(false);
    }
  }, [drainPendingToIdle, setCellRuntime]);

  const enqueueCells = useCallback(
    (cells: NotebookCell[]) => {
      const sqlCells = cells.filter((c) => c.type === 'sql' && c.source.trim().length > 0);
      if (sqlCells.length === 0) return;

      const queuedSet = new Set(queueRef.current.map((q) => q.id));
      const toAdd = sqlCells.filter((c) => !queuedSet.has(c.id));
      if (toAdd.length === 0) return;

      setRuntimes((prev) => {
        const next = { ...prev };
        for (const c of toAdd) {
          const cur = next[c.id] ?? { ...EMPTY_CELL_RUNTIME };
          if (cur.status !== 'running') {
            next[c.id] = { ...cur, status: 'queued' };
          }
        }
        return next;
      });

      for (const c of toAdd) {
        queueRef.current.push({ id: c.id, source: c.source });
      }
      void pumpQueue();
    },
    [pumpQueue]
  );

  const stopQueue = useCallback(() => {
    stopFlagRef.current = true;
    const abandoned = queueRef.current.splice(0).map((q) => q.id);
    drainPendingToIdle(abandoned);
    sqlWorkerClient.cancelActiveQuery('USER_CANCELLED');
  }, [drainPendingToIdle]);

  const clearAllOutputs = useCallback(() => {
    stopFlagRef.current = true;
    queueRef.current = [];
    counterRef.current = 0;
    setRuntimes({});
  }, []);

  const restartKernel = useCallback(async (resetDatabaseTables = true) => {
    stopFlagRef.current = true;
    queueRef.current = [];
    counterRef.current = 0;
    if (isPumpingRef.current) {
      sqlWorkerClient.cancelActiveQuery('USER_CANCELLED');
    }
    if (resetDatabaseTables) {
      await sqlWorkerClient.reset();
      await callbacksRef.current.onRefreshCatalog?.();
    }
    setRuntimes({});
  }, []);

  const toggleOutputCollapse = useCallback(
    (cellId: string) => {
      setCellRuntime(cellId, (prev) => ({
        ...prev,
        outputCollapsed: !prev.outputCollapsed,
      }));
    },
    [setCellRuntime]
  );

  const setOutputTab = useCallback(
    (cellId: string, tab: 'table' | 'chart') => {
      setCellRuntime(cellId, (prev) => ({
        ...prev,
        outputTab: tab,
        outputCollapsed: false,
      }));
    },
    [setCellRuntime]
  );

  const clearCellRuntime = useCallback((cellId: string) => {
    setRuntimes((prev) => {
      if (!(cellId in prev)) return prev;
      const next = { ...prev };
      delete next[cellId];
      return next;
    });
  }, []);

  return {
    runtimes,
    isBusy,
    enqueueCells,
    stopQueue,
    clearAllOutputs,
    restartKernel,
    toggleOutputCollapse,
    setOutputTab,
    clearCellRuntime,
  };
}
