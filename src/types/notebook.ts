/**
 * src/types/notebook.ts — Declarative Data Model for ExNihilo SQL Notebooks (.sqlnb)
 */

import type { Dialect } from '../engine/parser';
import type { ExecutionSuccess } from '../engine/executor';

export type NotebookCellType = 'sql' | 'markdown';

export interface NotebookCell {
  id: string;
  type: NotebookCellType;
  source: string;
  collapsed?: boolean;
}

export interface NotebookDocumentV1 {
  id: string;
  title: string;
  dialect?: Dialect;
  updatedAt: string;
  cells: NotebookCell[];
}

export interface NotebooksStoreV1 {
  schemaVersion: 1;
  activeNotebookId: string;
  notebooks: NotebookDocumentV1[];
}

export type CellExecutionStatus = 'idle' | 'queued' | 'running' | 'success' | 'error';

export type NotebookCellOutputTab = 'table' | 'chart';

export interface CellRuntimeState {
  status: CellExecutionStatus;
  executionCount: number | null;
  result: ExecutionSuccess | null;
  error: string | null;
  execMs: number | null;
  outputTab?: NotebookCellOutputTab;
  outputCollapsed?: boolean;
}

export const EMPTY_CELL_RUNTIME: CellRuntimeState = {
  status: 'idle',
  executionCount: null,
  result: null,
  error: null,
  execMs: null,
  outputTab: 'table',
  outputCollapsed: false,
};
