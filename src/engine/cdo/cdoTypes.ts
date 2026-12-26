/**
 * src/engine/cdo/cdoTypes.ts — Chief Debugging Officer (CDO) Strict Types
 *
 * Zero-chatbot diagnostic inspector contracts: structured findings,
 * inline before/after diffs, Socratic checkboxes, and offline BM25 playbook cards.
 */

export type CdoMood = 'sleeping' | 'calm' | 'thinking' | 'alert' | 'celebrate' | 'win95';

export type CdoSurface =
  | 'sql'
  | 'notebook'
  | 'challenges'
  | 'detective'
  | 'ml'
  | 'cv'
  | 'nlp'
  | 'runtime';

export type CdoSeverity = 'critical' | 'warn' | 'tip';

export type CdoSensitivity = 'proactive' | 'quiet' | 'manual';

export interface CdoInlineDiff {
  before: string;
  after: string;
}

export type CdoFixAction =
  | { kind: 'rewrite_sql'; nextSql: string; label?: string }
  | { kind: 'jump_line'; line: number; col?: number }
  | { kind: 'open_explain' }
  | { kind: 'open_problems' }
  | { kind: 'navigate'; view: 'editor' | 'notebook' | 'ml' | 'erd' | 'data' }
  | { kind: 'open_copilot'; prompt: string }
  | { kind: 'copy_text'; text: string };

export interface CdoFinding {
  id: string;
  severity: CdoSeverity;
  surface: CdoSurface;
  title: string;
  summary: string;
  evidence?: string;
  checkPrompt: string; // Physical checkbox item (NOT a chat reply!)
  diff?: CdoInlineDiff;
  fixLabel?: string;
  fixAction?: CdoFixAction;
  secondaryLabel?: string;
  secondaryAction?: CdoFixAction;
  copilotPrompt?: string;
  timestamp: number;
  resolved?: boolean;
}

export interface CdoPlaybookCard {
  id: string;
  surface: CdoSurface;
  title: string;
  tags: string[];
  summary: string;
  check: string;
  diff?: CdoInlineDiff;
  copilotPrompt?: string;
}

export interface CdoChecklistScenario {
  id: 'wrong_numbers' | 'slow_query' | 'suspicious_ml' | 'bad_prediction';
  label: string;
  items: Array<{ id: string; text: string; tip: string }>;
}

export interface CdoContextEvent {
  id?: string;
  surface: CdoSurface;
  kind:
    | 'sql_diagnostics'
    | 'sql_exec_error'
    | 'sql_exec_ok'
    | 'notebook_error'
    | 'ml_warning'
    | 'cv_issue'
    | 'nlp_issue'
    | 'runtime_error'
    | 'status';
  code?: string;
  title?: string;
  message?: string;
  sql?: string;
  dialect?: string;
  line?: number;
  col?: number;
  execMs?: number;
  explainText?: string;
  severity?: CdoSeverity;
  busy?: boolean;
}

export interface CdoCaseLogItem {
  id: string;
  surface: CdoSurface;
  title: string;
  fixedAt: number;
}
