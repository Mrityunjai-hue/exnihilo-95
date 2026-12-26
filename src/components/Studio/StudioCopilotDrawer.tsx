'use client';

/**
 * StudioCopilotDrawer.tsx — Native Studio Right-Side AI Copilot Drawer
 *
 * Reuses existing grounded schema memory, BYOK Gemini key validation,
 * shared quota enforcement, transport, and SQL auto-repair — 100% Studio styled.
 */

import React, { useEffect, useState } from 'react';
import type { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { useCatalog } from '../../hooks/useCatalog';
import { buildGroundedContextFromCatalog } from '../../utils/copilotHelper';
import { callCopilotWithTransport } from '../../utils/copilotClientTransport';
import { verifyAndRepairCopilotSql } from '../../utils/copilotClientVerify';
import {
  API_KEY_PRIVACY_DISCLOSURE,
  getMaskedApiKey,
  getUserApiKey,
  hasSharedCallsRemaining,
  incrementSharedCalls,
  remainingSharedCalls,
  removeUserApiKey,
  verifyAndSaveUserApiKey,
} from '../../utils/apiQuota';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDrawer,
  StudioInput,
  StudioTextarea,
} from './ui';

interface CopilotTurn {
  role: 'user' | 'model';
  text: string;
  sql?: string;
  verified?: boolean;
}

const HISTORY_KEY = 'exnihilo_desktop_copilot_history_v1';

export interface StudioCopilotDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  dialect: Dialect;
  activeSql: string;
  activeResult: ExecutionSuccess | null;
  tables?: Array<{
    tableName: string;
    rowCount?: number;
    ddl?: string;
    columns?: Array<{ name: string; logicalType?: string; sqliteType?: string }>;
    sampleRows?: unknown[][];
  }>;
  onInsertSql: (sql: string) => void;
  onInsertAndRun: (sql: string) => void;
  onOpenAiSettings?: () => void;
  prefillPrompt?: string | null;
  onPrefillConsumed?: () => void;
}

export const StudioCopilotDrawer: React.FC<StudioCopilotDrawerProps> = ({
  isOpen,
  onClose,
  dialect,
  activeSql,
  activeResult,
  tables: tablesProp,
  onInsertSql,
  onInsertAndRun,
  onOpenAiSettings,
  prefillPrompt,
  onPrefillConsumed,
}) => {
  const { tables: hookTables, refresh: refreshCatalog } = useCatalog();
  const tables = tablesProp && tablesProp.length > 0 ? tablesProp : hookTables;
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<CopilotTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remainingCalls, setRemainingCalls] = useState<number>(5);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savedMaskedKey, setSavedMaskedKey] = useState('');
  const [keyNotice, setKeyNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const saved = getUserApiKey();
    setApiKeyInput(saved);
    setSavedMaskedKey(getMaskedApiKey(saved));
    setRemainingCalls(remainingSharedCalls());
    try {
      const raw = sessionStorage.getItem(HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHistory(parsed.slice(-14));
      }
    } catch {}
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && prefillPrompt) {
      setPrompt(prefillPrompt);
      onPrefillConsumed?.();
    }
  }, [isOpen, prefillPrompt, onPrefillConsumed]);

  const persist = (next: CopilotTurn[]) => {
    const trimmed = next.slice(-14);
    setHistory(trimmed);
    try {
      sessionStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch {}
  };

  const handleSaveKey = async () => {
    const val = apiKeyInput.trim();
    if (!val) {
      removeUserApiKey();
      setSavedMaskedKey('');
      setKeyNotice('API key removed. Using shared free quota.');
      return;
    }
    setKeyNotice('Verifying key…');
    const res = await verifyAndSaveUserApiKey(val);
    if (res.ok) {
      setSavedMaskedKey(getMaskedApiKey(val));
      setKeyNotice('Verified and saved locally in your browser.');
    } else {
      setKeyNotice(res.error || 'Key rejected by Google AI Studio.');
    }
  };

  const handleSend = async () => {
    const text = prompt.trim();
    if (!text || isLoading) return;
    const effectiveKey = getUserApiKey() || apiKeyInput.trim();
    if (!effectiveKey && !hasSharedCallsRemaining()) {
      setErrorMsg('Daily free quota reached (5/5). Add your own Gemini API key below for unlimited use.');
      setShowKeyBox(true);
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    const nextHistory: CopilotTurn[] = [...history, { role: 'user', text }];
    persist(nextHistory);
    setPrompt('');

    const controller = new AbortController();
    const timer = setTimeout(() => { try { controller.abort(); } catch {} }, 18000);

    try {
      if (effectiveKey) {
        const keyCheck = await verifyAndSaveUserApiKey(effectiveKey);
        if (!keyCheck.ok) {
          setErrorMsg(keyCheck.error || 'Invalid Gemini API key.');
          return;
        }
        setSavedMaskedKey(getMaskedApiKey(effectiveKey));
      } else {
        incrementSharedCalls();
      }
      setRemainingCalls(remainingSharedCalls());

      let liveTables = tables;
      try {
        const fresh = await refreshCatalog();
        if (Array.isArray(fresh) && fresh.length > liveTables.length) liveTables = fresh;
      } catch {}

      const grounded = buildGroundedContextFromCatalog(liveTables);
      const activeFromSql = (activeSql || '').match(/\b(?:FROM|INTO|UPDATE|TABLE)\s+["`\[]?([a-zA-Z0-9_]+)/i)?.[1];
      const { status, data } = await callCopilotWithTransport(
        {
          prompt: text,
          dialect,
          schema: grounded.schemaText,
          ddl: grounded.ddl,
          sampleRows: grounded.sampleRows,
          userApiKey: effectiveKey || undefined,
          history: nextHistory.slice(-8).map((t) => ({
            role: t.role,
            text: t.sql ? `${t.text}\nSQL: ${t.sql}` : t.text,
          })),
          activeContext: {
            activeTable: activeFromSql || liveTables[liveTables.length - 1]?.tableName,
            lastExecutedSql: activeSql.trim() || undefined,
            lastResult:
              activeResult && activeResult.columns?.length > 0
                ? {
                    columns: activeResult.columns,
                    rowCount: activeResult.rowCount,
                    sampleRows: activeResult.rows?.slice(0, 3) || [],
                  }
                : undefined,
          },
        },
        { signal: controller.signal }
      );

      if (status >= 400 || data?.error) {
        setErrorMsg(data?.error || `Copilot request failed (HTTP ${status}).`);
        return;
      }

      const rawSql = String(data?.sql || '').trim();
      const isFakePlaceholder = /^\s*SELECT\s+1\s+AS\s+placeholder\b/i.test(rawSql);
      if (isFakePlaceholder) {
        setErrorMsg('Copilot returned a placeholder instead of a real fix. Check your SQL/API key or use CDO Inspector.');
        return;
      }
      let finalSql = rawSql;
      let isVerified = false;
      if (rawSql && !data?.offlineFallback) {
        try {
          const verified = await verifyAndRepairCopilotSql({
            sql: rawSql,
            dialect,
            ddl: grounded.ddl,
            sampleRows: grounded.sampleRows,
            userApiKey: effectiveKey || undefined,
          });
          finalSql = verified.sql || rawSql;
          isVerified = Boolean(verified.verified);
        } catch {}
      }

      const replyText = String(data?.explanation || data?.text || data?.message || (finalSql ? `Generated ${dialect} query:` : 'Done.'));
      persist([...nextHistory, { role: 'model', text: replyText, sql: finalSql || undefined, verified: isVerified }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI Copilot.');
    } finally {
      clearTimeout(timer);
      setIsLoading(false);
    }
  };

  return (
    <StudioDrawer
      isOpen={isOpen}
      title="AI Copilot"
      subtitle={`${dialect} · ${tables.length} table${tables.length === 1 ? '' : 's'} in context`}
      onClose={onClose}
      width={440}
      footer={
        <>
          {showKeyBox && (
            <StudioCard style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ex-text-primary)' }}>
                  Bring Your Own Gemini API Key
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {onOpenAiSettings && (
                    <StudioButton size="sm" variant="ghost" onClick={onOpenAiSettings}>
                      Settings →
                    </StudioButton>
                  )}
                  <StudioButton size="sm" variant="ghost" onClick={() => setShowKeyBox(false)} aria-label="Close API key box">
                    ×
                  </StudioButton>
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ex-text-muted)', lineHeight: 1.45 }}>
                {API_KEY_PRIVACY_DISCLOSURE}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <StudioInput
                  type="password"
                  placeholder="AIzaSy…"
                  autoFocus
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveKey();
                    }
                  }}
                  style={{ flex: 1 }}
                />
                <StudioButton size="sm" variant="primary" onClick={handleSaveKey}>
                  Verify & Save
                </StudioButton>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 11.5, color: 'var(--ex-info)' }}
                >
                  Get a free Gemini key →
                </a>
                {savedMaskedKey && (
                  <StudioButton
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      removeUserApiKey();
                      setApiKeyInput('');
                      setSavedMaskedKey('');
                      setKeyNotice('API key removed. Using shared free quota.');
                    }}
                  >
                    Remove Key
                  </StudioButton>
                )}
              </div>
              {keyNotice && <div style={{ fontSize: 11.5, color: 'var(--ex-info)' }}>{keyNotice}</div>}
            </StudioCard>
          )}
          <StudioTextarea
            placeholder="Ask in plain English — e.g. top 5 customers by revenue with order count…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
                e.preventDefault();
                handleSend();
              }
            }}
            style={{ minHeight: 68 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StudioButton
                size="sm"
                variant={showKeyBox ? 'secondary' : 'ghost'}
                data-testid="copilot-add-key-btn"
                onClick={() => setShowKeyBox((v) => !v)}
              >
                {savedMaskedKey ? `Key ${savedMaskedKey}` : `${remainingCalls}/5 free · Add Key`}
              </StudioButton>
              {history.length > 0 && (
                <StudioButton size="sm" variant="ghost" onClick={() => persist([])}>
                  Clear
                </StudioButton>
              )}
            </div>
            <StudioButton size="sm" variant="primary" onClick={handleSend} disabled={isLoading || !prompt.trim()}>
              {isLoading ? 'Thinking…' : 'Send'}
            </StudioButton>
          </div>
        </>
      }
    >
      {errorMsg && (
        <div className="ex-error-box" style={{ margin: 0 }}>
          {errorMsg}
        </div>
      )}

      {history.length === 0 ? (
        <StudioCard style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ex-text-primary)' }}>
            Grounded SQL Assistant
          </div>
          <div style={{ fontSize: 12, color: 'var(--ex-text-muted)', lineHeight: 1.55 }}>
            Ask for joins, window functions, schema refactors, or fixes. Copilot reads your active query, result preview, and live synthesized tables automatically.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              'Rank customers by revenue using DENSE_RANK',
              'Find orders above average order value',
              'Fix or optimize my current query',
            ].map((s) => (
              <StudioButton key={s} size="sm" variant="secondary" onClick={() => setPrompt(s)}>
                {s}
              </StudioButton>
            ))}
          </div>
        </StudioCard>
      ) : (
        history.map((turn, idx) => (
          <div
            key={idx}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              alignItems: turn.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '94%',
                padding: '9px 12px',
                borderRadius: 9,
                fontSize: 12.5,
                lineHeight: 1.5,
                background: turn.role === 'user' ? 'var(--ex-bg-selected)' : 'var(--ex-bg-sidebar)',
                border: `1px solid ${turn.role === 'user' ? 'var(--ex-border-summary)' : 'var(--ex-border-subtle)'}`,
                color: 'var(--ex-text-primary)',
              }}
            >
              {turn.text}
            </div>
            {turn.sql && (
              <StudioCard padded={false} style={{ width: '100%' }}>
                <div
                  style={{
                    padding: '6px 10px',
                    borderBottom: '1px solid var(--ex-border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <StudioBadge tone={turn.verified ? 'success' : 'neutral'}>
                    {turn.verified ? 'Verified SQL' : dialect}
                  </StudioBadge>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <StudioButton size="sm" variant="ghost" onClick={() => onInsertSql(turn.sql!)}>
                      Insert
                    </StudioButton>
                    <StudioButton
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        onInsertAndRun(turn.sql!);
                        onClose();
                      }}
                    >
                      Insert & Run
                    </StudioButton>
                  </div>
                </div>
                <pre className="ex-code-block" style={{ border: 'none', borderRadius: 0 }}>
                  {turn.sql}
                </pre>
              </StudioCard>
            )}
          </div>
        ))
      )}
    </StudioDrawer>
  );
};
