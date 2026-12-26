'use client';

/**
 * CopilotDialog.tsx — Windows 95 AI SQL Copilot Assistant
 * Translates natural language prompts into executable dialect-calibrated SQL queries.
 */

import React, { useState, useEffect } from 'react';
import { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import { useTheme } from '../../hooks/useTheme';
import { useCatalog } from '../../hooks/useCatalog';
import {
  buildGroundedContextFromCatalog,
} from '../../utils/copilotHelper';
import { verifyAndRepairCopilotSql } from '../../utils/copilotClientVerify';
import { callCopilotWithTransport } from '../../utils/copilotClientTransport';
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
  AlertHexIcon,
  BoltSelectIcon,
  CopilotPrismIcon,
  EyeClosedIcon,
  EyeOpenIcon,
  RunTriangleIcon,
  TablesArtifactIcon,
  TrashCanIcon,
  VerifiedSealIcon,
} from '../Brand/ExIcons';

interface CopilotTurn {
  role: 'user' | 'model';
  text: string;
  sql?: string;
}

const COPILOT_HISTORY_KEY = 'exnihilo_desktop_copilot_history_v1';

interface CopilotDialogProps {
  isOpen: boolean;
  onClose: () => void;
  dialect: Dialect;
  schemaContext?: string;
  activeSql?: string;
  activeResult?: ExecutionSuccess | null;
  onInsertSql: (sql: string) => void;
  onInsertAndRun?: (sql: string) => void;
}

export const CopilotDialog: React.FC<CopilotDialogProps> = ({
  isOpen,
  onClose,
  dialect,
  schemaContext,
  activeSql,
  activeResult,
  onInsertSql,
  onInsertAndRun,
}) => {
  const { activeTheme } = useTheme();
  const isDark = activeTheme === 'macos-glass' || activeTheme === 'win95-noir';
  const { tables, refresh: refreshCatalog } = useCatalog();

  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<CopilotTurn[]>([]);
  const [apiKey, setApiKey] = useState('');
  const [savedMaskedKey, setSavedMaskedKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [remainingCalls, setRemainingCalls] = useState<number>(5);
  const [isLoading, setIsLoading] = useState(false);
  const [generatedSql, setGeneratedSql] = useState('');
  const [verificationState, setVerificationState] = useState<{ verified: boolean; repaired: boolean } | null>(null);
  const [explanationText, setExplanationText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedKey = getUserApiKey();
      setApiKey(savedKey);
      setSavedMaskedKey(getMaskedApiKey(savedKey));
      setRemainingCalls(remainingSharedCalls());
      try {
        const raw = sessionStorage.getItem(COPILOT_HISTORY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setHistory(parsed.slice(-12));
        }
      } catch {}
    }
  }, [isOpen]);

  const persistHistory = (next: CopilotTurn[]) => {
    const trimmed = next.slice(-12);
    setHistory(trimmed);
    try {
      sessionStorage.setItem(COPILOT_HISTORY_KEY, JSON.stringify(trimmed));
    } catch {}
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    const effectiveKey = apiKey.trim();

    if (!effectiveKey && !hasSharedCallsRemaining()) {
      setErrorMessage('You have used all 5 free shared AI calls today. Enter a valid Gemini API key below for unlimited Copilot access.');
      setRemainingCalls(0);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setGeneratedSql('');
    setVerificationState(null);
    setExplanationText('');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      try { controller.abort(); } catch {}
    }, 18000);

    try {
      if (effectiveKey) {
        const keyResult = await verifyAndSaveUserApiKey(effectiveKey);
        if (!keyResult.ok) {
          setErrorMessage(keyResult.error || 'Invalid Gemini API key rejected by Google AI Studio.');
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
        if (Array.isArray(fresh) && fresh.length > 0) liveTables = fresh;
      } catch {}

      const grounded = buildGroundedContextFromCatalog(liveTables);
      const activeFromSql = (activeSql || '').match(/\b(?:FROM|INTO|UPDATE|TABLE)\s+["`\[]?([a-zA-Z0-9_]+)/i)?.[1];
      const activeContext = {
        activeTable: activeFromSql || liveTables[liveTables.length - 1]?.tableName,
        lastExecutedSql: (activeSql || '').trim() || undefined,
        lastResult:
          activeResult && Array.isArray(activeResult.columns) && activeResult.columns.length > 0
            ? {
                columns: activeResult.columns,
                rowCount: activeResult.rowCount,
                sampleRows: Array.isArray(activeResult.rows) ? activeResult.rows.slice(0, 3) : [],
              }
            : undefined,
      };

      const payloadHistory = history.slice(-8).map((t) => ({
        role: t.role,
        text: t.sql ? `${t.text}\nSQL: ${t.sql}` : t.text,
      }));

      const { status, data } = await callCopilotWithTransport(
        {
          prompt: prompt.trim(),
          dialect,
          schema: grounded.schemaText || schemaContext,
          ddl: grounded.ddl,
          sampleRows: grounded.sampleRows,
          activeContext,
          history: payloadHistory,
          userApiKey: effectiveKey || undefined,
        },
        { signal: controller.signal }
      );
      if (status === 401 && data?.invalidUserKey) {
        removeUserApiKey();
        setSavedMaskedKey('');
        setRemainingCalls(remainingSharedCalls());
        setErrorMessage(data.message || 'Your Gemini API key was rejected by Google AI Studio.');
        return;
      }

      if (data.ok && data.sql) {
        const isFakePlaceholder = /^\s*SELECT\s+1\s+AS\s+placeholder\b/i.test(String(data.sql));
        if (isFakePlaceholder) {
          setErrorMessage('Copilot returned a placeholder instead of a real query. Rephrase or check your API key.');
          return;
        }
        const expl = data.explanation || data.text || '';
        if (data.offlineFallback) {
          setGeneratedSql(String(data.sql).trim());
          setVerificationState({ verified: false, repaired: false });
          setExplanationText(expl);
          persistHistory([
            ...history,
            { role: 'user', text: prompt.trim() },
            { role: 'model', text: expl || `Generated ${dialect} query (local fallback)`, sql: String(data.sql).trim() },
          ]);
          setPrompt('');
          return;
        }
        const verified = await verifyAndRepairCopilotSql({
          sql: data.sql,
          dialect,
          ddl: grounded.ddl,
          sampleRows: grounded.sampleRows,
          userApiKey: effectiveKey || undefined,
        });
        setGeneratedSql(verified.sql);
        setVerificationState({ verified: verified.verified, repaired: verified.repaired });
        setExplanationText(expl);
        persistHistory([
          ...history,
          { role: 'user', text: prompt.trim() },
          { role: 'model', text: expl || `Generated ${dialect} query`, sql: verified.sql },
        ]);
        setPrompt('');
      } else {
        setErrorMessage(data.message || data.error || 'Failed to generate SQL.');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setErrorMessage('Copilot request timed out after 18 seconds. Please try again.');
      } else {
        setErrorMessage(err?.message || 'Network error communicating with Copilot endpoint.');
      }
    } finally {
      clearTimeout(timeoutId);
      setIsLoading(false);
    }
  };

  const handleRemoveKey = () => {
    removeUserApiKey();
    setApiKey('');
    setSavedMaskedKey('');
    setShowKey(false);
    setRemainingCalls(remainingSharedCalls());
  };

  const handleInsert = () => {
    if (generatedSql) {
      onInsertSql(generatedSql);
      onClose();
    }
  };

  const handleInsertAndRun = () => {
    if (generatedSql) {
      if (onInsertAndRun) {
        onInsertAndRun(generatedSql);
      } else {
        onInsertSql(generatedSql);
      }
      onClose();
    }
  };

  const handleClearHistory = () => {
    persistHistory([]);
    setGeneratedSql('');
    setExplanationText('');
    setVerificationState(null);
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
        padding: '12px',
      }}
      onClick={onClose}
    >
      <div
        className="win95-window"
        style={{
          width: '520px',
          maxWidth: 'calc(100% - 16px)',
          maxHeight: 'calc(100% - 16px)',
          overflowY: 'auto',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '4px 4px 12px rgba(0,0,0,0.5)',
          background: 'var(--w95-gray, #c0c0c0)',
          color: 'var(--w95-text-color, #000000)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Titlebar */}
        <div className="win95-titlebar" style={{ padding: '3px 6px' }}>
          <div className="win95-titlebar-text" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <CopilotPrismIcon size={13} color="#ffffff" />
            <span>Gemini SQL Copilot — Natural Language Query Assistant</span>
          </div>
          <div className="win95-titlebar-controls">
            <button className="win95-btn-titlebar" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontSize: '11px', lineHeight: 1.4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span>
              Describe your query in plain English — follow-ups remember the last {Math.min(history.length, 8)} turns in <strong>{dialect}</strong>.
            </span>
            <span
              className="win95-sunken"
              style={{
                fontSize: '9.5px',
                padding: '1px 6px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: 'var(--w95-sunken-bg, #ffffff)',
                color: isDark ? '#93c5fd' : '#000080',
              }}
              title={tables.map((t) => `${t.tableName} (${t.columns.length} cols)`).join(', ') || 'No live tables yet — Copilot can synthesize new tables'}
            >
              <TablesArtifactIcon size={10} />
              <span>
                {tables.length > 0
                  ? `Aware of ${tables.length} table${tables.length === 1 ? '' : 's'} (${tables.reduce((acc, t) => acc + t.columns.length, 0)} cols)`
                  : 'Zero-config mode (0 tables)'}
              </span>
            </span>
          </div>

          {history.length > 0 && (
            <div
              className="win95-sunken"
              style={{
                maxHeight: '110px',
                overflowY: 'auto',
                padding: '6px 8px',
                background: 'var(--w95-sunken-bg, #ffffff)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                fontSize: '10px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                <span style={{ fontWeight: 'bold', opacity: 0.75 }}>RECENT CONTEXT ({history.length} turn{history.length === 1 ? '' : 's'})</span>
                <button
                  type="button"
                  className="win95-button"
                  style={{ fontSize: '9px', padding: '0 5px' }}
                  onClick={handleClearHistory}
                >
                  Clear Chat
                </button>
              </div>
              {history.slice(-6).map((turn, idx) => (
                <div
                  key={`${turn.role}-${idx}`}
                  style={{
                    padding: '3px 6px',
                    background: turn.role === 'user' ? (isDark ? 'rgba(59,130,246,0.18)' : '#eff6ff') : (isDark ? 'rgba(16,185,129,0.12)' : '#f0fdf4'),
                    borderLeft: `2px solid ${turn.role === 'user' ? '#2563eb' : '#16a34a'}`,
                    lineHeight: 1.3,
                  }}
                >
                  <strong>{turn.role === 'user' ? 'You:' : 'Copilot:'}</strong> {turn.text}
                </div>
              ))}
            </div>
          )}

          <div>
            <label style={{ fontSize: '10px', fontWeight: 'bold', display: 'block', marginBottom: '3px' }}>
              NATURAL LANGUAGE PROMPT:
            </label>
            <textarea
              className="win95-sunken"
              placeholder="e.g. Find top 5 customers with total order value > 1000 in 1995, ordered by total spent..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  handleGenerate();
                }
              }}
              rows={3}
              style={{
                width: '100%',
                padding: '6px',
                fontSize: '11px',
                background: 'var(--w95-sunken-bg, #ffffff)',
                color: 'var(--w95-sunken-text, #000000)',
                boxSizing: 'border-box',
              }}
            />
            {/* Quick Prompt Presets */}
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
              {[
                'Top 5 customers by spend',
                'Join orders with customers',
                'Monthly revenue trend',
                'Cardiac vitals with high heart rate',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="win95-button"
                  style={{ fontSize: '9px', padding: '1px 5px', opacity: 0.9, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                  onClick={() => setPrompt(preset)}
                >
                  <BoltSelectIcon size={10} />
                  <span>{preset}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
              <label style={{ fontSize: '10px', fontWeight: 'bold' }}>
                GEMINI API KEY ({savedMaskedKey ? `SAVED: ${savedMaskedKey}` : `${remainingCalls === Infinity ? '∞' : remainingCalls}/5 SHARED CALLS TODAY`}):
              </label>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: '10px', color: isDark ? '#93c5fd' : '#0000ee', textDecoration: 'underline' }}
              >
                Get free key →
              </a>
            </div>
            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
              <input
                type={showKey ? 'text' : 'password'}
                className="win95-sunken"
                placeholder="AIzaSy... (Saved locally only on this device)"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                style={{
                  flex: 1,
                  padding: '3px 6px',
                  fontSize: '11px',
                  background: 'var(--w95-sunken-bg, #ffffff)',
                  color: 'var(--w95-sunken-text, #000000)',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                className="win95-button"
                onClick={() => setShowKey((v) => !v)}
                style={{ fontSize: '10px', padding: '2px 6px', display: 'inline-flex', alignItems: 'center' }}
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeClosedIcon size={12} /> : <EyeOpenIcon size={12} />}
              </button>
              {apiKey.trim() && (
                <button
                  type="button"
                  className="win95-button"
                  onClick={handleRemoveKey}
                  style={{ fontSize: '10px', padding: '2px 6px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                  title="Remove saved API key from this browser"
                >
                  <TrashCanIcon size={11} color="#b91c1c" />
                  <span>Remove Key</span>
                </button>
              )}
            </div>
            <div style={{ fontSize: '9px', opacity: 0.8, marginTop: '4px', lineHeight: 1.3 }}>
              {API_KEY_PRIVACY_DISCLOSURE}
            </div>
          </div>

          {errorMessage && (
            <div
              style={{
                padding: '6px 8px',
                background: isDark ? 'rgba(239, 68, 68, 0.2)' : '#fff0f0',
                color: isDark ? '#fca5a5' : '#b00020',
                fontSize: '11px',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <AlertHexIcon size={13} color={isDark ? '#fca5a5' : '#b00020'} />
              <span>{errorMessage}</span>
            </div>
          )}

          {generatedSql && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label style={{ fontSize: '10px', fontWeight: 'bold', color: isDark ? '#4ade80' : '#137333' }}>
                  GENERATED {dialect.toUpperCase()} SQL:
                </label>
                {verificationState && (
                  <span style={{ fontSize: '9px', padding: '1px 6px', borderRadius: '2px', background: verificationState.verified ? '#dcfce7' : '#fef9c3', color: verificationState.verified ? '#166534' : '#854d0e', fontWeight: 'bold' }}>
                    {verificationState.verified
                      ? verificationState.repaired
                        ? '✓ Verified on live schema (auto-repaired)'
                        : '✓ Verified on live schema'
                      : '⚠ Unverified dry-run'}
                  </span>
                )}
              </div>
              {explanationText && (
                <div style={{ fontSize: '10px', opacity: 0.9, marginBottom: '4px' }}>
                  {explanationText}
                </div>
              )}
              <pre
                className="win95-sunken"
                style={{
                  padding: '8px',
                  fontSize: '11px',
                  maxHeight: '130px',
                  overflow: 'auto',
                  background: 'var(--w95-sunken-bg, #ffffff)',
                  color: 'var(--w95-sunken-text, #000000)',
                  fontFamily: 'var(--w95-mono)',
                  margin: 0,
                }}
              >
                {generatedSql}
              </pre>
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '6px',
            padding: '8px 12px',
            background: 'var(--w95-gray, #c0c0c0)',
            borderTop: '1px solid var(--w95-dark-gray, #808080)',
          }}
        >
          {generatedSql && (
            <>
              <button
                className="win95-button"
                style={{ fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                onClick={handleInsert}
              >
                <VerifiedSealIcon size={12} color="#15803d" />
                <span>Insert SQL</span>
              </button>
              {onInsertAndRun && (
                <button
                  className="win95-button"
                  style={{ fontWeight: 'bold', background: '#15803d', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  onClick={handleInsertAndRun}
                >
                  <RunTriangleIcon size={11} color="#ffffff" />
                  <span>Insert &amp; Run</span>
                </button>
              )}
            </>
          )}
          <button
            className="win95-button"
            style={{ fontWeight: !generatedSql ? 'bold' : 'normal', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            onClick={handleGenerate}
            disabled={isLoading || !prompt.trim()}
          >
            <CopilotPrismIcon size={12} />
            <span>{isLoading ? 'Generating...' : 'Generate SQL'}</span>
          </button>
          <button className="win95-button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
