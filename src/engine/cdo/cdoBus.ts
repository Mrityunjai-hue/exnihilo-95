/**
 * src/engine/cdo/cdoBus.ts — Lightweight Typed Event Bus & Dedupe Ring Buffer
 *
 * Pure TS, zero React deps. Any studio view (SQL, Notebook, ML, CV Lab, NLP)
 * calls `emitCdoEvent(...)` to report real signals without coupling to the overlay.
 */

import type { CdoCaseLogItem, CdoContextEvent, CdoFinding } from './cdoTypes';

type BusListener = (event: CdoContextEvent) => void;
type FindingsListener = (findings: CdoFinding[], busy: boolean) => void;

const MAX_RECENT = 24;
const DEDUPE_MS = 8000;
const MAX_CASE_LOG = 12;

const listeners = new Set<BusListener>();
const findingsListeners = new Set<FindingsListener>();
const recentSignatures = new Map<string, number>();
let recentEvents: CdoContextEvent[] = [];
let sessionCaseLog: CdoCaseLogItem[] = [];
let celebrateNonce = 0;

export function subscribeCdoEvents(fn: BusListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitCdoEvent(event: CdoContextEvent): boolean {
  // Always let status/cleared events through immediately
  const isDedupable = event.kind === 'runtime_error' || event.kind === 'cv_issue' || event.kind === 'nlp_issue' || event.kind === 'ml_warning';
  if (isDedupable) {
    const sig = `${event.surface}:${event.kind}:${event.code ?? ''}:${(event.message ?? event.title ?? '').slice(0, 80)}`;
    const now = Date.now();
    const prev = recentSignatures.get(sig);
    if (prev && now - prev < DEDUPE_MS) return false;
    recentSignatures.set(sig, now);
    if (recentSignatures.size > 60) {
      for (const [k, ts] of recentSignatures.entries()) {
        if (now - ts > DEDUPE_MS * 2) recentSignatures.delete(k);
      }
    }
  }

  recentEvents = [event, ...recentEvents].slice(0, MAX_RECENT);
  for (const fn of listeners) fn(event);
  return true;
}

export function recordCdoCaseFixed(item: Omit<CdoCaseLogItem, 'fixedAt'>): void {
  if (sessionCaseLog.some((x) => x.id === item.id && x.title === item.title)) return;
  sessionCaseLog = [{ ...item, fixedAt: Date.now() }, ...sessionCaseLog].slice(0, MAX_CASE_LOG);
  celebrateNonce++;
}

export function getCdoCaseLog(): CdoCaseLogItem[] {
  return [...sessionCaseLog];
}

export function getCdoCelebrateNonce(): number {
  return celebrateNonce;
}

export function getRecentCdoEvents(): CdoContextEvent[] {
  return [...recentEvents];
}

export function notifyCdoFindings(findings: CdoFinding[], busy: boolean): void {
  for (const fn of findingsListeners) fn(findings, busy);
}

export function subscribeCdoFindings(fn: FindingsListener): () => void {
  findingsListeners.add(fn);
  return () => {
    findingsListeners.delete(fn);
  };
}

/** Test-only helper to keep unit tests isolated. */
export function resetCdoBusForTests(): void {
  recentSignatures.clear();
  recentEvents = [];
  sessionCaseLog = [];
  celebrateNonce = 0;
}
