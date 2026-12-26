/**
 * src/components/Studio/cdo/DebuggingDuckOverlay.tsx — Compact Zero-Chat CDO Inspector
 *
 * Small 34px draggable perch holding a crisp 22px hollow yellow-outline vector duck.
 * Opens a structured 3-tab diagnostic inspector (`Issues | Checklist | Playbook`):
 *  - ZERO chat bubbles, ZERO typing indicators, ZERO automatic API calls
 *  - 100% local deterministic rules + offline BM25 playbook retrieval
 *  - Optional single understated footer link (`Open in Copilot ->`)
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../../../styles/cdo-duck.css';
import type { CdoFinding, CdoFixAction, CdoMood } from '../../../engine/cdo/cdoTypes';
import {
  getCdoCaseLog,
  notifyCdoFindings,
  recordCdoCaseFixed,
  subscribeCdoEvents,
} from '../../../engine/cdo/cdoBus';
import { searchCdoPlaybook } from '../../../engine/cdo/cdoPlaybook';
import { analyzeSqlForCdo, buildCdoChecklists, eventToFinding, type CdoTableSchema } from '../../../engine/cdo/cdoRules';
import { DuckAvatar } from './DuckAvatar';

export interface DebuggingDuckOverlayProps {
  active: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  scheme: 'dark' | 'light';
  activeView: string;
  dialect: string;
  activeSql: string;
  tableNames: string[];
  tableSchemas?: CdoTableSchema[];
  execError: string | null;
  execMs: number | null;
  explainText: string | null;
  isBusy: boolean;
  rightOffsetPx?: number; // Automatically shifts left of open drawers (Copilot / Under the hood)
  hidePerch?: boolean;
  anchorMode?: 'bottom-right' | 'top-right';
  onApplyFix: (action: CdoFixAction) => void;
}

const SOUND_KEY = 'exnihilo_cdo_sound_v1';
const POS_KEY = 'exnihilo_cdo_offset_v1';
const QUACK_COOLDOWN_MS = 1200;

let sharedDuckAudioCtx: AudioContext | null = null;
let lastErrorQuackAt = 0;

function getDuckAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedDuckAudioCtx || sharedDuckAudioCtx.state === 'closed') {
      sharedDuckAudioCtx = new AudioCtx();
    }
    if (sharedDuckAudioCtx.state === 'suspended') {
      void sharedDuckAudioCtx.resume().catch(() => {});
    }
    return sharedDuckAudioCtx;
  } catch {
    return null;
  }
}

export function playDuckQuack(variant: 'error' | 'fix' = 'error'): void {
  try {
    if (variant === 'error') {
      const now = Date.now();
      if (now - lastErrorQuackAt < QUACK_COOLDOWN_MS) return;
      lastErrorQuackAt = now;
    }
    const ctx = getDuckAudioCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    filter.type = 'bandpass';
    filter.Q.setValueAtTime(variant === 'error' ? 2.4 : 1.6, t);

    if (variant === 'error') {
      // Short rubber-duck "quack" pitch drop through nasal formant filter
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(560, t);
      osc.frequency.exponentialRampToValueAtTime(290, t + 0.13);
      filter.frequency.setValueAtTime(1150, t);
      filter.frequency.exponentialRampToValueAtTime(540, t + 0.13);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.09);
      filter.frequency.setValueAtTime(1000, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.045, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  } catch {
    // ignore audio block
  }
}

export const DebuggingDuckOverlay: React.FC<DebuggingDuckOverlayProps> = ({
  active,
  isOpen,
  onToggleOpen,
  onClose,
  scheme,
  activeView,
  dialect,
  activeSql,
  tableNames,
  tableSchemas = [],
  execError,
  execMs,
  explainText,
  isBusy,
  rightOffsetPx = 0,
  hidePerch = false,
  anchorMode = 'bottom-right',
  onApplyFix,
}) => {
  const [tab, setTab] = useState<'issues' | 'checklist' | 'playbook'>('issues');
  const [eventFindings, setEventFindings] = useState<CdoFinding[]>([]);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [scenarioId, setScenarioId] = useState<'wrong_numbers' | 'slow_query' | 'suspicious_ml' | 'bad_prediction'>('wrong_numbers');
  const [playbookQuery, setPlaybookQuery] = useState('');
  const [snoozeUntil, setSnoozeUntil] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => {
    try { return typeof window === 'undefined' ? true : window.localStorage.getItem(SOUND_KEY) !== '0'; } catch { return true; }
  });
  const [extraBottom, setExtraBottom] = useState<number>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(POS_KEY) : null;
      const val = raw ? Number(raw) : 0;
      return Number.isFinite(val) ? Math.max(0, Math.min(260, val)) : 0;
    } catch { return 0; }
  });
  const dragRef = useRef<{ y0: number; base: number; moved: boolean } | null>(null);
  const prevCritCountRef = useRef(0);
  const seenCritIdsRef = useRef<Set<string>>(new Set());
  const [, setSnoozeTick] = useState(0);

  // Unlock shared AudioContext on first user gesture so mobile browsers allow error quacks
  useEffect(() => {
    if (!active) return;
    const unlock = () => { void getDuckAudioCtx(); };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [active]);

  // Auto-wake duck when snooze window expires
  useEffect(() => {
    const remaining = snoozeUntil - Date.now();
    if (remaining <= 0) return;
    const t = window.setTimeout(() => setSnoozeTick((n) => n + 1), remaining + 25);
    return () => window.clearTimeout(t);
  }, [snoozeUntil]);

  // Subscribe to real app signals (ML, CV Lab, NLP, Notebook, Runtime)
  useEffect(() => {
    if (!active) return;
    const unsub = subscribeCdoEvents((ev) => {
      if (ev.kind === 'status' && ev.code === 'clear_surface') {
        setEventFindings((prev) => prev.filter((f) => f.surface !== ev.surface));
        return;
      }
      const f = eventToFinding(ev);
      if (!f) return;
      setEventFindings((prev) => [f, ...prev.filter((x) => x.id !== f.id)].slice(0, 8));
    });
    const onUnhandled = (e: PromiseRejectionEvent) => {
      const msg = e.reason instanceof Error ? e.reason.message : String(e.reason ?? '');
      if (!msg || msg.includes('_vercel/')) return;
      const f = eventToFinding({ surface: 'runtime', kind: 'runtime_error', title: 'Runtime error', message: msg });
      if (f) setEventFindings((prev) => [f, ...prev.filter((x) => x.id !== f.id)].slice(0, 8));
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    return () => {
      unsub();
      window.removeEventListener('unhandledrejection', onUnhandled);
    };
  }, [active]);

  // Real-time local SQL AST + catalog typo rules
  const sqlFindings = useMemo(
    () =>
      active && (activeView === 'editor' || activeView === 'notebook')
        ? analyzeSqlForCdo({ sql: activeSql, dialect, tableNames, tableSchemas, execError, execMs, explainText })
        : [],
    [active, activeView, activeSql, dialect, tableNames, tableSchemas, execError, execMs, explainText]
  );

  const findings = useMemo(() => {
    const merged = [...sqlFindings, ...eventFindings];
    const seen = new Set<string>();
    return merged.filter((f) => {
      if (seen.has(f.id)) return false;
      seen.add(f.id);
      return true;
    }).slice(0, 6);
  }, [sqlFindings, eventFindings]);

  const snoozed = snoozeUntil > Date.now();
  const critCount = findings.filter((f) => f.severity === 'critical').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const totalAlertCount = critCount + warnCount;

  // Sync findings immediately to listeners, quack on new critical errors, celebrate once when cleared
  useEffect(() => {
    notifyCdoFindings(snoozed ? [] : findings, isBusy);

    const prevCrit = prevCritCountRef.current;
    prevCritCountRef.current = critCount;

    const currentCritIds = new Set(findings.filter((f) => f.severity === 'critical').map((f) => f.id));
    const hasNewCrit = !snoozed && Array.from(currentCritIds).some((id) => !seenCritIdsRef.current.has(id));
    seenCritIdsRef.current = currentCritIds;

    if (hasNewCrit && soundOn) {
      playDuckQuack('error');
    }

    if (prevCrit > 0 && critCount === 0) {
      setCelebrating(true);
      if (soundOn) playDuckQuack('fix');
      recordCdoCaseFixed({ id: `fix_${Date.now()}`, surface: 'sql', title: 'Resolved critical issue' });
      const t = window.setTimeout(() => setCelebrating(false), 1800);
      return () => window.clearTimeout(t);
    }
  }, [findings, critCount, isBusy, snoozed, soundOn]);

  // Esc closes popover cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const checklists = useMemo(() => buildCdoChecklists({ sql: activeSql, tableCount: tableNames.length }), [activeSql, tableNames.length]);
  const activeScenario = checklists.find((c) => c.id === scenarioId) ?? checklists[0];

  const playbookMatches = useMemo(() => {
    const surfaceHint =
      activeView === 'ml' ? 'all' : activeView === 'notebook' ? 'notebook' : activeView === 'editor' ? 'sql' : 'all';
    return searchCdoPlaybook(playbookQuery, playbookQuery.trim() ? 'all' : surfaceHint, 4);
  }, [playbookQuery, activeView]);

  if (!active || (hidePerch && !isOpen)) return null;

  const isTopRight = anchorMode === 'top-right';
  const mood: CdoMood = celebrating
    ? 'celebrate'
    : isBusy
      ? 'thinking'
      : !snoozed && totalAlertCount > 0
        ? 'alert'
        : isOpen
          ? 'calm'
          : 'sleeping';

  const caseCount = getCdoCaseLog().length;
  const topCopilotPrompt = findings.find((f) => f.copilotPrompt)?.copilotPrompt ??
    (activeSql.trim() ? `Review this ${dialect} SQL for bugs or optimizations:\n${activeSql}` : 'Help me debug my current ExNihilo workspace.');

  return (
    <>
      {isTopRight && isOpen && (
        <div className="cdo-backdrop" onClick={onClose} aria-hidden="true" />
      )}
      <div
        className={`cdo-anchor ${isTopRight ? 'is-top-right' : ''}`.trim()}
        data-testid="cdo-overlay"
        style={
          isTopRight
            ? {
                top: 'calc(54px + env(safe-area-inset-top, 0px))',
                right: '14px',
              }
            : {
                right: `${14 + rightOffsetPx}px`,
                bottom: `${40 + extraBottom}px`,
              }
        }
      >
      {isOpen && (
        <section
          className={`cdo-panel ${scheme === 'light' ? 'is-light' : ''}`}
          data-testid="cdo-panel"
          aria-label="Chief Debugging Officer Inspector"
        >
          <div className="cdo-head">
            <div className="cdo-head-left">
              <DuckAvatar mood={mood} size={18} scheme={scheme} strokeWidth={2.5} />
              <strong>CDO Inspector</strong>
              {critCount > 0 ? (
                <span className="cdo-pill is-crit">{critCount} critical</span>
              ) : warnCount > 0 ? (
                <span className="cdo-pill is-warn">{warnCount} warn</span>
              ) : (
                <span className="cdo-pill is-ok">All clear</span>
              )}
            </div>
            <div className="cdo-head-actions">
              <button
                type="button"
                className={`cdo-icon-btn ${soundOn ? 'is-on' : ''}`}
                title={soundOn ? 'Mute duck quack (errors & fixes)' : 'Enable duck quack (errors & fixes)'}
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  try { window.localStorage.setItem(SOUND_KEY, next ? '1' : '0'); } catch {}
                  if (next) playDuckQuack('error');
                }}
              >
                {soundOn ? '♪' : '⊘'}
              </button>
              <button
                type="button"
                className="cdo-icon-btn"
                title="Snooze alerts for 15 min"
                onClick={() => {
                  setSnoozeUntil(Date.now() + 15 * 60 * 1000);
                  onClose();
                }}
              >
                ⏱
              </button>
              <button type="button" className="cdo-icon-btn" aria-label="Close CDO Inspector" onClick={onClose}>
                ×
              </button>
            </div>
          </div>

          <div className="cdo-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'issues'} className={tab === 'issues' ? 'is-on' : ''} onClick={() => setTab('issues')}>
              Issues{findings.length > 0 ? ` (${findings.length})` : ''}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'checklist'} className={tab === 'checklist' ? 'is-on' : ''} onClick={() => setTab('checklist')}>
              Checklist
            </button>
            <button type="button" role="tab" aria-selected={tab === 'playbook'} className={tab === 'playbook' ? 'is-on' : ''} onClick={() => setTab('playbook')}>
              Playbook
            </button>
          </div>

          <div className="cdo-body">
            {tab === 'issues' && (
              findings.length === 0 ? (
                <div className="cdo-empty">
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                    <DuckAvatar mood="sleeping" size={32} scheme={scheme} strokeWidth={2.2} />
                  </div>
                  Zero active issues.<br />
                  {caseCount > 0 ? `${caseCount} caught & resolved this session.` : 'Watching SQL, ML, CV Lab, NLP & runtime quietly.'}
                </div>
              ) : (
                findings.map((f) => (
                  <article key={f.id} className="cdo-card" data-testid={`cdo-finding-${f.id}`}>
                    <div className="cdo-card-head">
                      <strong>{f.title}</strong>
                      <span className="cdo-tag">{f.surface.toUpperCase()}{f.evidence ? ` · ${f.evidence}` : ''}</span>
                    </div>
                    <p className="cdo-summary">{f.summary}</p>
                    {f.diff && (
                      <div className="cdo-diff">
                        <div className="is-del">- {f.diff.before}</div>
                        <div className="is-add">+ {f.diff.after}</div>
                      </div>
                    )}
                    <label className="cdo-check">
                      <input
                        type="checkbox"
                        checked={Boolean(checkedIds[f.id])}
                        onChange={(e) => setCheckedIds((p) => ({ ...p, [f.id]: e.target.checked }))}
                      />
                      <span>{f.checkPrompt}</span>
                    </label>
                    <div className="cdo-btn-row">
                      {f.fixLabel && f.fixAction && (
                        <button
                          type="button"
                          className="cdo-btn is-primary"
                          onClick={() => {
                            onApplyFix(f.fixAction!);
                            if (f.fixAction?.kind === 'rewrite_sql') {
                              recordCdoCaseFixed({ id: f.id, surface: f.surface, title: f.title });
                              setCelebrating(true);
                              if (soundOn) playDuckQuack('fix');
                              window.setTimeout(() => setCelebrating(false), 1600);
                            }
                          }}
                        >
                          {f.fixLabel}
                        </button>
                      )}
                      {f.secondaryLabel && f.secondaryAction && (
                        <button type="button" className="cdo-btn" onClick={() => onApplyFix(f.secondaryAction!)}>
                          {f.secondaryLabel}
                        </button>
                      )}
                      {f.surface !== 'sql' && (
                        <button
                          type="button"
                          className="cdo-btn"
                          onClick={() => setEventFindings((p) => p.filter((x) => x.id !== f.id))}
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )
            )}

            {tab === 'checklist' && (
              <>
                <div className="cdo-scenarios">
                  {checklists.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      className={scenarioId === sc.id ? 'is-on' : ''}
                      onClick={() => setScenarioId(sc.id)}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
                <div className="cdo-card">
                  {activeScenario.items.map((it) => (
                    <label key={it.id} className="cdo-check" style={{ padding: '3px 0' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(checkedIds[it.id])}
                        onChange={(e) => setCheckedIds((p) => ({ ...p, [it.id]: e.target.checked }))}
                      />
                      <span>
                        <strong style={{ fontWeight: 600, color: 'inherit' }}>{it.text}</strong>
                        <br />
                        <span style={{ fontSize: 10.2, opacity: 0.85 }}>{it.tip}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </>
            )}

            {tab === 'playbook' && (
              <>
                <input
                  className="cdo-search"
                  data-testid="cdo-playbook-search"
                  placeholder="Lookup error code or symptom…"
                  value={playbookQuery}
                  onChange={(e) => setPlaybookQuery(e.target.value)}
                />
                {playbookMatches.length === 0 ? (
                  <div className="cdo-empty">No matching offline playbook card. Try keywords like <code>null</code>, <code>join</code>, <code>duplicate</code>, or <code>ocr</code>.</div>
                ) : (
                  playbookMatches.map(({ card, score }) => (
                    <article key={card.id} className="cdo-card">
                      <div className="cdo-card-head">
                        <strong>{card.title}</strong>
                        <span className="cdo-tag">{card.surface.toUpperCase()} · {score}%</span>
                      </div>
                      <p className="cdo-summary">{card.summary}</p>
                      {card.diff && (
                        <div className="cdo-diff">
                          <div className="is-del">- {card.diff.before}</div>
                          <div className="is-add">+ {card.diff.after}</div>
                        </div>
                      )}
                      <span style={{ fontSize: 10.4, opacity: 0.8 }}>Check: {card.check}</span>
                    </article>
                  ))
                )}
              </>
            )}
          </div>

          <div className="cdo-foot">
            <span>Local BM25 · 0ms{snoozed ? ' · snoozed' : ''}</span>
            <button
              type="button"
              className="cdo-foot-link"
              onClick={() => onApplyFix({ kind: 'open_copilot', prompt: topCopilotPrompt })}
            >
              Open in Copilot →
            </button>
          </div>
        </section>
      )}

      {/* Subtle 34px draggable perch (small & calm — never blocks workspace!) */}
      {!hidePerch && (
      <button
        type="button"
        className={`cdo-perch ${scheme === 'light' ? 'is-light' : ''} ${!snoozed && totalAlertCount > 0 ? 'is-alert' : ''}`}
        data-testid="cdo-perch-btn"
        aria-label={`Chief Debugging Officer (${totalAlertCount} issues)`}
        title="Chief Debugging Officer (Ctrl+Shift+D) — drag vertically to reposition"
        onPointerDown={(e) => {
          dragRef.current = { y0: e.clientY, base: extraBottom, moved: false };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dy = d.y0 - e.clientY;
          if (Math.abs(dy) > 4) d.moved = true;
          if (d.moved) {
            const next = Math.max(0, Math.min(260, Math.round(d.base + dy)));
            setExtraBottom(next);
          }
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          if (d?.moved) {
            try { window.localStorage.setItem(POS_KEY, String(extraBottom)); } catch {}
          } else {
            onToggleOpen();
          }
        }}
      >
        <DuckAvatar mood={mood} size={22} scheme={scheme} strokeWidth={2.2} />
        {!snoozed && totalAlertCount > 0 && (
          <span className={`cdo-perch-badge ${critCount === 0 ? 'is-warn' : ''}`}>{totalAlertCount}</span>
        )}
      </button>
      )}
      </div>
    </>
  );
};
