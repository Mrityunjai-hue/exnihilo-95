/**
 * PocketSQLChat.tsx — Dual-Native Mobile App-Shell & Conversational SQL/AI Workbench (< 1024px)
 *
 * Features:
 * - Locked 100dvh / --app-vvh VisualViewport app-shell with zero body-scroll drift
 * - Bottom Tab Bar (Chat, Tables (N), Insights, More) with auto-hide on soft keyboard
 * - Segmented [ SQL | AI ] composer toggle with independent sqlDraft / aiDraft buffers
 * - Grounded & dry-run verified Gemini Copilot + 5/day shared courtesy quota & BYOK card
 * - Zero-state starter chips, 300ms stop-button threshold, multi-statement result tabs
 * - Swipeable ResponsiveSheet table inspector & fullscreen data sheet
 * - IndexedDB chat history with seamless localStorage migration
 */

'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import '../../styles/mobileFlow.css';
import type { Dialect } from '../../engine/parser';
import type { ExecutionSuccess } from '../../engine/executor';
import type { SessionCatalog } from '../../engine/catalog';
import type { TableEntryDTO } from '../../engine/worker/catalogAdapter';
import { ResponsiveSheet } from '../Common/ResponsiveSheet';
import { MobileTabBar, type MobileTabId } from './MobileTabBar';
import { MobileTableInspector } from './MobileTableInspector';
import { MobileInsightsTab } from './MobileInsightsTab';
import { MobileMoreTab } from './MobileMoreTab';
import { MobileQuotaCard } from './MobileQuotaCard';
import { DialectPopoverMenu } from './DialectPopoverMenu';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import { useMessageAudio } from '../../hooks/useMessageAudio';
import { useCatalog } from '../../hooks/useCatalog';
import { resolveOmniDomainSchema } from '../../engine/omni_domain_classifier';
import { parseSemanticQuery } from '../../engine/semantic_query_parser';
import {
  buildGroundedContextFromCatalog,
} from '../../utils/copilotHelper';
import { verifyAndRepairCopilotSql } from '../../utils/copilotClientVerify';
import {
  getUserApiKey,
  hasSharedCallsRemaining,
  hasUserApiKey,
  incrementSharedCalls,
  remainingSharedCalls,
} from '../../utils/apiQuota';
import {
  loadChatHistory,
  readLegacyLocalStorageHistory,
  saveChatHistory,
} from '../../utils/chatHistoryStorage';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'kernel' | 'copilot' | 'error';
  timestamp: string;
  text?: string;
  sql?: string;
  result?: ExecutionSuccess;
  error?: string;
  executionTimeMs?: number;
  verified?: boolean;
  repaired?: boolean;
  rateLimited?: boolean;
}

interface PocketSQLChatProps {
  dialect: Dialect;
  onDialectChange: (dialect: Dialect) => void;
  queryText: string;
  onQueryChange: (query: string) => void;
  onRun: (customQuery?: string) => Promise<any> | void;
  onCancelQuery?: () => void;
  isLoading: boolean;
  result: ExecutionSuccess | null;
  activeError?: any;
  catalog: SessionCatalog | any;
  onSwitchToDesktop: () => void;
  crtEnabled?: boolean;
  onToggleCrt?: () => void;
}

const WELCOME_MSG = (): ChatMessage => ({
  id: 'welcome-1',
  sender: 'kernel',
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  text: 'ExNihilo 95 Pocket Kernel ready. Run SQL or switch to AI mode — missing tables synthesize automatically!',
});

const STARTER_CHIPS: Array<{ label: string; sql: string }> = [
  { label: '📋 SELECT customers', sql: 'SELECT * FROM "customers" LIMIT 10;' },
  { label: '🔗 JOIN orders + customers', sql: 'SELECT o.id AS order_id, c.name, o.total_amount FROM orders o JOIN customers c ON o.customer_id = c.id LIMIT 15;' },
  { label: '📊 GROUP BY revenue', sql: 'SELECT status, COUNT(*) AS orders_count, ROUND(SUM(total_amount), 2) AS total_revenue FROM orders GROUP BY status ORDER BY total_revenue DESC;' },
];

export const PocketSQLChat: React.FC<PocketSQLChatProps> = ({
  dialect,
  onDialectChange,
  queryText,
  onQueryChange,
  onRun,
  onCancelQuery,
  isLoading,
  result,
  activeError,
  catalog,
  onSwitchToDesktop,
  crtEnabled,
  onToggleCrt,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const legacy = readLegacyLocalStorageHistory<ChatMessage>();
    return legacy && legacy.length > 0 ? legacy : [WELCOME_MSG()];
  });

  // Load full IndexedDB history cleanly after mount (zero loss from localStorage)
  useEffect(() => {
    let active = true;
    loadChatHistory<ChatMessage>().then((saved) => {
      if (active && saved && saved.length > 0) {
        setMessages(saved);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      saveChatHistory(messages);
    }
  }, [messages]);

  // Tab, Sheet & Mode Navigation
  const [activeTab, setActiveTab] = useState<MobileTabId>('chat');
  const [composerMode, setComposerMode] = useState<'sql' | 'ai'>('sql');
  const [sqlDraft, setSqlDraft] = useState('');
  const [aiDraft, setAiDraft] = useState('');
  const [selectedText, setSelectedText] = useState('');

  // Sheets & Popovers
  const [inspectedTable, setInspectedTable] = useState<TableEntryDTO | null>(null);
  const [isDialectMenuOpen, setIsDialectMenuOpen] = useState(false);
  const [fullscreenTable, setFullscreenTable] = useState<ExecutionSuccess | null>(null);
  const [expandedTableId, setExpandedTableId] = useState<string | null>(null);
  const [activeSubResultTab, setActiveSubResultTab] = useState<Record<string, number>>({});
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [quotaTick, setQuotaTick] = useState(0);

  // 300ms Stop Button Threshold (prevents flicker on fast queries)
  const [showStopButton, setShowStopButton] = useState(false);
  useEffect(() => {
    if (!isLoading) {
      setShowStopButton(false);
      return;
    }
    const timer = setTimeout(() => setShowStopButton(true), 300);
    return () => clearTimeout(timer);
  }, [isLoading]);

  // Single VisualViewport listener + Triple-Lock root viewport
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [viewportOffsetTop, setViewportOffsetTop] = useState<number>(0);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const origHtmlOverflow = document.documentElement.style.overflow;
    const origHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const origBodyOverflow = document.body.style.overflow;
    const origBodyOverscroll = document.body.style.overscrollBehavior;
    const origBodyPosition = document.body.style.position;

    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.body.style.position = 'fixed';
    document.body.style.width = '100%';
    document.body.style.height = '100%';

    return () => {
      document.documentElement.style.overflow = origHtmlOverflow;
      document.documentElement.style.overscrollBehavior = origHtmlOverscroll;
      document.body.style.overflow = origBodyOverflow;
      document.body.style.overscrollBehavior = origBodyOverscroll;
      document.body.style.position = origBodyPosition;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const updateViewport = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      setViewportHeight(vv.height);
      setViewportOffsetTop(vv.offsetTop || 0);
      setIsKeyboardOpen(vv.height < window.innerHeight * 0.78);
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--app-vvh', `${vv.height}px`);
      }
      if (window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };
    window.visualViewport.addEventListener('resize', updateViewport);
    window.visualViewport.addEventListener('scroll', updateViewport);
    window.addEventListener('scroll', updateViewport);
    updateViewport();
    return () => {
      window.visualViewport?.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('scroll', updateViewport);
    };
  }, []);

  const { playSendSound, playReceiveSound, isMuted, toggleMute } = useMessageAudio();
  const lastAudibleMsgIdRef = useRef<string>('welcome-1');
  const chatScrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeDraft = composerMode === 'sql' ? sqlDraft : aiDraft;
  const setActiveDraft = composerMode === 'sql' ? setSqlDraft : setAiDraft;

  // Authoritative reactive catalog from worker
  const { tables: workerTables, refresh: refreshWorkerCatalog } = useCatalog();
  const catalogTables: TableEntryDTO[] = useMemo(() => {
    if (workerTables && workerTables.length > 0) return workerTables;
    const fallbackList = catalog?.getAll ? catalog.getAll() : [];
    return (fallbackList || []).map((t: any) => ({
      tableName: t.tableName,
      dbName: t.dbName || 'default',
      rowCount: t.rowCount ?? 0,
      isUserCreated: Boolean(t.isUserDefined ?? t.isUserCreated),
      source: t.source || (t.isUserDefined ? 'user' : 'inferred'),
      ddl: t.ddl || '',
      columns: t.schema?.columns || t.columns || [],
      sampleRows: t.sampleRows || [],
    }));
  }, [workerTables, catalog]);

  useEffect(() => {
    if (messages.length === 0) return;
    const latestMsg = messages[messages.length - 1];
    if (latestMsg && latestMsg.id !== lastAudibleMsgIdRef.current) {
      lastAudibleMsgIdRef.current = latestMsg.id;
      if (latestMsg.sender === 'kernel' || latestMsg.sender === 'copilot' || latestMsg.sender === 'error') {
        playReceiveSound();
      }
    }
  }, [messages, playReceiveSound]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(Math.max(40, scrollHeight), 130)}px`;
    }
  }, [activeDraft, composerMode]);

  const lastResultRef = useRef<ExecutionSuccess | null>(null);
  useEffect(() => {
    if (result && result !== lastResultRef.current) {
      lastResultRef.current = result;
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => [
        ...prev,
        {
          id: `res-${Date.now()}`,
          sender: 'kernel',
          timestamp: timeStr,
          result,
          executionTimeMs: result.executionTimeMs,
        },
      ]);
    }
  }, [result]);

  const lastErrorRef = useRef<any>(null);
  const lastExecutedQueryRef = useRef<string>('');
  useEffect(() => {
    if (activeError && activeError !== lastErrorRef.current) {
      lastErrorRef.current = activeError;
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const failedSql = lastExecutedQueryRef.current || queryText || '';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'error',
          timestamp: timeStr,
          error: activeError.message || activeError.rawMessage || 'SQL Execution failed.',
          sql: failedSql,
        },
      ]);
    }
  }, [activeError, queryText]);

  useEffect(() => {
    if (activeTab === 'chat' && chatScrollContainerRef.current) {
      chatScrollContainerRef.current.scrollTo({
        top: chatScrollContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages, isLoading, isAiLoading, activeTab]);

  const handleSelectText = () => {
    if (textareaRef.current) {
      const { selectionStart, selectionEnd, value } = textareaRef.current;
      setSelectedText(selectionStart !== selectionEnd ? value.substring(selectionStart, selectionEnd).trim() : '');
    }
  };

  const handleAskCopilot = async (promptText: string) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userKey = getUserApiKey();

    if (!userKey && !hasSharedCallsRemaining()) {
      setMessages((prev) => [
        ...prev,
        {
          id: `quota-${Date.now()}`,
          sender: 'copilot',
          timestamp: timeStr,
          text: 'QUOTA_EXHAUSTED',
        },
      ]);
      setQuotaTick((t) => t + 1);
      return;
    }

    if (!userKey) {
      incrementSharedCalls();
      setQuotaTick((t) => t + 1);
    }

    setIsAiLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      try { controller.abort(); } catch {}
    }, 8500);

    const isTableRequest = /^(table|create table|schema for|synthesize table)\b/i.test(promptText.trim());
    const cleanPromptName = promptText.replace(/^(table|create table|schema for|synthesize table)\s*/i, '').trim();

    try {
      const grounded = buildGroundedContextFromCatalog(catalogTables);

      const res = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptText,
          dialect,
          schema: grounded.schemaText,
          ddl: grounded.ddl,
          sampleRows: grounded.sampleRows,
          userApiKey: userKey || undefined,
          mode: isTableRequest ? 'schema' : undefined,
          tableName: isTableRequest ? cleanPromptName : undefined,
        }),
        signal: controller.signal,
      });

      const data = await res.json();

      if (data.ok && (data.sql || data.text)) {
        let finalSql = data.sql || '';
        let verified = false;
        let repaired = false;

        if (finalSql && !isTableRequest && !data.rateLimited) {
          const check = await verifyAndRepairCopilotSql({
            sql: finalSql,
            dialect,
            ddl: grounded.ddl,
            sampleRows: grounded.sampleRows,
            userApiKey: userKey || undefined,
          });
          finalSql = check.sql || finalSql;
          verified = check.verified;
          repaired = check.repaired;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            sender: 'copilot',
            timestamp: timeStr,
            sql: finalSql || undefined,
            verified,
            repaired,
            rateLimited: Boolean(data.rateLimited),
            text:
              data.text ||
              data.explanation ||
              (data.mode === 'schema'
                ? `✨ Synthesized authentic schema for "${data.tableName}":`
                : 'Generated SQL query:'),
          },
        ]);

        if (data.schema?.columns && typeof window !== 'undefined') {
          import('../../engine/continual_learner')
            .then(({ continualLearner }) => {
              continualLearner.recordTableExperience(data.tableName || 'table', data.schema.columns);
            })
            .catch(() => {});
        }
        return;
      }
      throw new Error(data.message || 'Copilot fallback');
    } catch {
      try {
        const semantic = parseSemanticQuery(promptText);
        if (semantic.isTableCreation || isTableRequest) {
          const tbl = semantic.tableName;
          const cols = resolveOmniDomainSchema(tbl);
          const colDefs = cols
            .map((c) => `  "${c.name}" ${c.logicalType === 'INTEGER' ? 'INTEGER' : c.logicalType === 'NUMERIC' ? 'NUMERIC' : c.logicalType === 'TIMESTAMP' ? 'TIMESTAMP' : c.logicalType === 'BOOLEAN' ? 'BOOLEAN' : 'VARCHAR(255)'}${c.isPrimaryKey ? ' PRIMARY KEY' : ''}`)
            .join(',\n');
          const createdDdl = `CREATE TABLE IF NOT EXISTS "${tbl}" (\n${colDefs}\n);`;
          setMessages((prev) => [
            ...prev,
            {
              id: `ai-${Date.now()}`,
              sender: 'copilot',
              timestamp: timeStr,
              sql: createdDdl,
              text: `✨ Synthesized schema for "${tbl}":`,
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `ai-${Date.now()}`,
              sender: 'copilot',
              timestamp: timeStr,
              sql: semantic.sql,
              text: 'Generated query (offline fallback):',
            },
          ]);
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            sender: 'copilot',
            timestamp: timeStr,
            sql: 'SELECT * FROM customers LIMIT 20;',
            text: 'Generated starter query:',
          },
        ]);
      }
    } finally {
      clearTimeout(timeoutId);
      setIsAiLoading(false);
    }
  };

  const handleSend = async (forcedInput?: string, forcedMode?: 'sql' | 'ai') => {
    const modeToUse = forcedMode || composerMode;
    const raw = (forcedInput !== undefined ? forcedInput : modeToUse === 'sql' ? sqlDraft : aiDraft).trim();
    if (!raw) return;

    playSendSound();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const isExplicitAi = raw.startsWith('@ai') || raw.startsWith('/ai');
    const isSqlStatement =
      /^\s*(SELECT\b|INSERT\s+INTO\b|UPDATE\b|DELETE\s+FROM\b|CREATE\s+TABLE\b|WITH\b|DROP\s+TABLE\b|ALTER\s+TABLE\b|EXPLAIN\b|PRAGMA\b|DESCRIBE\b|SHOW\s+(TABLES|COLUMNS|DATABASES|CREATE\s+TABLE|INDEX)\b)/i.test(
        raw
      );

    // Explicit AI toggle OR @ai prefix -> route to AI Copilot
    if (modeToUse === 'ai' || isExplicitAi || (!forcedInput && !isSqlStatement)) {
      const aiPrompt = isExplicitAi ? raw.replace(/^[@/]ai\s*/i, '').trim() : raw;
      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, sender: 'user', timestamp: timeStr, text: `✨ ${aiPrompt}` },
      ]);
      if (forcedInput === undefined) {
        if (modeToUse === 'ai') setAiDraft('');
        else setSqlDraft('');
      }
      setSelectedText('');
      await handleAskCopilot(aiPrompt);
      return;
    }

    // Standard SQL Execution
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, sender: 'user', timestamp: timeStr, sql: raw },
    ]);
    lastExecutedQueryRef.current = raw;
    onQueryChange(raw);
    if (forcedInput === undefined) {
      setSqlDraft('');
    }
    setSelectedText('');
    onRun(raw);
  };

  const handleInsertSqlIntoComposer = (sql: string) => {
    setComposerMode('sql');
    setSqlDraft(sql);
    setActiveTab('chat');
    setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 40);
  };

  const copyToClipboard = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
  };

  const handleBack = () => {
    if (inspectedTable) {
      setInspectedTable(null);
      return;
    }
    if (fullscreenTable) {
      setFullscreenTable(null);
      return;
    }
    if (activeTab !== 'chat') {
      setActiveTab('chat');
      return;
    }
    if (typeof window !== 'undefined') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = '/landing';
      }
    }
  };

  // Keep shared counter re-evaluated cleanly
  const sharedRemaining = useMemo(() => remainingSharedCalls(), [quotaTick]);
  const userHasKey = useMemo(() => hasUserApiKey(), [quotaTick]);

  return (
    <div
      style={{
        position: 'fixed',
        top: `${viewportOffsetTop}px`,
        left: 0,
        right: 0,
        height: viewportHeight ? `${viewportHeight}px` : 'var(--app-vvh, 100dvh)',
        width: '100vw',
        backgroundColor: '#008080',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        overflow: 'hidden',
        fontFamily: "'Segoe UI', Tahoma, sans-serif",
      }}
    >
      {/* ── Main Content Stage Above Bottom Tab Bar ── */}
      <div
        style={{
          position: 'relative',
          flex: '1 1 auto',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── Floating Top Bar (Back · OG Win95 Hero Pill · Catalog Counter) ── */}
        <div
          style={{
            position: 'absolute',
            top: 'calc(6px + env(safe-area-inset-top, 0px))',
            left: '6px',
            right: '6px',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            pointerEvents: 'none',
          }}
        >
          <button
            type="button"
            className="ex-flow-press"
            onClick={handleBack}
            style={{
              height: '38px',
              borderRadius: '9999px',
              padding: '0 13px',
              fontSize: '11.5px',
              fontWeight: 'bold',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              backgroundColor: 'rgba(192, 192, 192, 0.9)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderTop: '2px solid rgba(255, 255, 255, 0.9)',
              borderLeft: '2px solid rgba(255, 255, 255, 0.9)',
              borderBottom: '2px solid #808080',
              borderRight: '2px solid #808080',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.24)',
              color: '#000080',
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
            title="Go Back"
          >
            <span style={{ fontSize: '10px' }}>◀</span>
            <span>Back</span>
          </button>

          <div
            className="ex-flow-press ex-glass-pill"
            onClick={() => setIsDialectMenuOpen((prev) => !prev)}
            style={{
              borderRadius: '9999px',
              padding: '2px 13px 2px 6px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer',
              height: '38px',
              userSelect: 'none',
              pointerEvents: 'auto',
            }}
            title="Tap to switch SQL dialect"
          >
            <div
              style={{
                width: '26px',
                height: '26px',
                backgroundColor: '#ffffff',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '13px',
              }}
            >
              💾
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <span style={{ color: '#ffffff', fontSize: '11px', fontWeight: 800, whiteSpace: 'nowrap' }}>
                ExNihilo 95
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', fontSize: '9.5px', color: '#e0f2fe', fontWeight: 700 }}>
                <span style={{ width: '5px', height: '5px', backgroundColor: '#22c55e', borderRadius: '50%', display: 'inline-block' }} />
                <span>{dialect}</span>
                <span style={{ fontSize: '8px' }}>▾</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className={`ex-flow-press ${activeTab === 'tables' ? 'ex-glass-pill' : ''}`}
            onClick={() => setActiveTab((prev) => (prev === 'tables' ? 'chat' : 'tables'))}
            style={{
              height: '38px',
              borderRadius: '9999px',
              padding: '0 11px',
              fontSize: '11px',
              fontWeight: 'bold',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              backgroundColor: activeTab === 'tables' ? undefined : 'rgba(192, 192, 192, 0.9)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderTop: activeTab === 'tables' ? undefined : '2px solid rgba(255, 255, 255, 0.9)',
              borderLeft: activeTab === 'tables' ? undefined : '2px solid rgba(255, 255, 255, 0.9)',
              borderBottom: activeTab === 'tables' ? undefined : '2px solid #808080',
              borderRight: activeTab === 'tables' ? undefined : '2px solid #808080',
              boxShadow: activeTab === 'tables' ? undefined : '0 4px 12px rgba(0, 0, 0, 0.24)',
              color: activeTab === 'tables' ? '#ffffff' : '#111827',
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
            title={activeTab === 'tables' ? 'Close Tables Catalog' : `Open Tables Catalog (${catalogTables.length} tables)`}
          >
            <span>🗄️</span>
            <span
              style={{
                backgroundColor: activeTab === 'tables' ? 'rgba(255,255,255,0.92)' : '#000080',
                color: activeTab === 'tables' ? '#000080' : '#ffffff',
                padding: '1px 6px',
                borderRadius: '9999px',
                fontSize: '9px',
                fontWeight: 800,
                transition: 'all 240ms ease',
              }}
            >
              {catalogTables.length}
            </span>
          </button>
        </div>

        <DialectPopoverMenu
          isOpen={isDialectMenuOpen}
          onClose={() => setIsDialectMenuOpen(false)}
          activeDialect={dialect}
          onSelectDialect={(d) => {
            onDialectChange(d);
            setIsDialectMenuOpen(false);
          }}
        />

        {/* ── TAB 1: CHAT WORKBENCH ── */}
        {activeTab === 'chat' && (
          <div key="tab-chat" className="ex-flow-stage" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div
              ref={chatScrollContainerRef}
              style={{
                flex: '1 1 auto',
                minHeight: 0,
                width: 'calc(100% - 12px)',
                margin: '6px 6px 2px 6px',
                borderRadius: '16px',
                borderTop: '2px solid #808080',
                borderLeft: '2px solid #808080',
                borderBottom: '2px solid #ffffff',
                borderRight: '2px solid #ffffff',
                backgroundColor: '#ffffff',
                overflowY: 'auto',
                overflowX: 'hidden',
                padding: '50px 10px 12px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                WebkitOverflowScrolling: 'touch',
                overscrollBehavior: 'contain',
                boxSizing: 'border-box',
              }}
            >
              {messages.map((msg) => {
                if (msg.sender === 'user') {
                  return (
                    <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', maxWidth: '86%' }}>
                        <div
                          style={{
                            background: 'linear-gradient(135deg, #000080 0%, #1084d0 100%)',
                            color: '#ffffff',
                            borderRadius: '18px 18px 3px 18px',
                            padding: '8px 12px',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                            wordBreak: 'break-word',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', opacity: 0.85, fontSize: '9px' }}>
                            <span style={{ fontWeight: 'bold' }}>You</span>
                            <span>{msg.timestamp}</span>
                          </div>
                          {msg.text && <div style={{ fontSize: '12px', lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{msg.text}</div>}
                          {msg.sql && (
                            <pre
                              style={{
                                margin: 0,
                                padding: '6px 8px',
                                backgroundColor: 'rgba(0, 0, 0, 0.35)',
                                color: '#86efac',
                                fontSize: '11px',
                                fontFamily: 'Consolas, monospace',
                                borderRadius: '6px',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {msg.sql}
                            </pre>
                          )}
                          {msg.sql && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '2px' }}>
                              <button
                                type="button"
                                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#fff', borderRadius: '4px', padding: '4px 8px', fontSize: '10px', cursor: 'pointer' }}
                                onClick={() => copyToClipboard(msg.sql!)}
                                title="Copy SQL"
                              >
                                📋
                              </button>
                              <button
                                type="button"
                                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#fff', borderRadius: '4px', padding: '4px 8px', fontSize: '10px', cursor: 'pointer' }}
                                onClick={() => handleInsertSqlIntoComposer(msg.sql!)}
                                title="Edit in SQL"
                              >
                                ✎
                              </button>
                              <button
                                type="button"
                                style={{ background: 'rgba(255,255,255,0.28)', border: 'none', color: '#fff', borderRadius: '4px', padding: '4px 8px', fontSize: '10px', cursor: 'pointer' }}
                                onClick={() => handleSend(msg.sql, 'sql')}
                                title="Re-run SQL"
                              >
                                ↺
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (msg.sender === 'copilot') {
                  if (msg.text === 'QUOTA_EXHAUSTED') {
                    return (
                      <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', justifyContent: 'flex-start', width: '100%' }}>
                        <MobileQuotaCard onKeySaved={() => setQuotaTick((t) => t + 1)} />
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', justifyContent: 'flex-start', width: '100%' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', maxWidth: '94%' }}>
                        <div
                          className="win95-window"
                          style={{
                            backgroundColor: '#f5f0ff',
                            borderRadius: '18px 18px 18px 3px',
                            border: '2px outset #c084fc',
                            padding: '8px 10px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.14)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '10px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 'bold', color: '#6b21a8' }}>✨ Gemini Copilot</span>
                            {msg.verified && (
                              <span style={{ fontSize: '9px', backgroundColor: '#dcfce7', color: '#166534', padding: '1px 5px', borderRadius: '4px', fontWeight: 'bold' }}>
                                {msg.repaired ? '✓ Verified (repaired)' : '✓ Verified on live schema'}
                              </span>
                            )}
                            <span style={{ color: '#666', fontSize: '9px' }}>{msg.timestamp}</span>
                          </div>

                          {msg.text && <div style={{ fontSize: '11.5px', color: '#1e293b', lineHeight: 1.35 }}>{msg.text}</div>}

                          {msg.sql && (
                            <pre
                              style={{
                                margin: 0,
                                padding: '6px 8px',
                                backgroundColor: '#ffffff',
                                border: '1px solid #c084fc',
                                color: '#000000',
                                fontSize: '11px',
                                fontFamily: 'Consolas, monospace',
                                borderRadius: '6px',
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {msg.sql}
                            </pre>
                          )}

                          {msg.sql && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                              <button
                                type="button"
                                className="win95-button"
                                style={{ fontSize: '10.5px', minHeight: '34px', padding: '2px 8px' }}
                                onClick={() => handleInsertSqlIntoComposer(msg.sql!)}
                              >
                                ✎ Edit in SQL
                              </button>
                              <button
                                type="button"
                                className="win95-button"
                                style={{ fontSize: '11px', minHeight: '34px', padding: '2px 10px', fontWeight: 'bold', color: '#15803d' }}
                                onClick={() => handleSend(msg.sql, 'sql')}
                              >
                                ▶ Run in SQL
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (msg.sender === 'error') {
                  return (
                    <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', justifyContent: 'flex-start', width: '100%' }}>
                      <div
                        className="win95-window"
                        style={{
                          maxWidth: '92%',
                          backgroundColor: '#fee2e2',
                          borderRadius: '18px 18px 18px 3px',
                          border: '2px outset #ffffff',
                          padding: '8px 10px',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.14)',
                        }}
                      >
                        <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#b91c1c', marginBottom: '2px' }}>
                          ⚠️ Execution / AI Error ({msg.timestamp})
                        </div>
                        <div style={{ fontSize: '11px', color: '#7f1d1d', lineHeight: 1.35 }}>{msg.error}</div>
                        <button
                          type="button"
                          className="win95-button"
                          style={{ fontSize: '10.5px', minHeight: '36px', padding: '2px 10px', marginTop: '6px', fontWeight: 'bold', color: '#6b21a8' }}
                          onClick={() => {
                            const failedSql = msg.sql || lastExecutedQueryRef.current || queryText || '';
                            const fixPrompt = `Fix this SQL error: ${msg.error}\n\nQuery:\n${failedSql}`;
                            setComposerMode('ai');
                            setAiDraft(fixPrompt);
                            handleSend(fixPrompt, 'ai');
                          }}
                        >
                          ✨ Fix with AI
                        </button>
                      </div>
                    </div>
                  );
                }

                // KERNEL RESULT CARD
                const res = msg.result;
                const isExpanded = expandedTableId === msg.id;
                const subResults = res?.allResults && res.allResults.length > 1 ? res.allResults : null;
                const activeSubIdx = activeSubResultTab[msg.id] || 0;
                const displayedGrid = subResults ? subResults[activeSubIdx] || subResults[0] : res;

                return (
                  <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', justifyContent: 'flex-start', width: '100%' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: '100%', minWidth: 0 }}>
                      <div
                        className="win95-window"
                        style={{
                          width: '100%',
                          minWidth: 0,
                          boxSizing: 'border-box',
                          backgroundColor: '#ece9d8',
                          padding: '8px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.16)',
                          borderRadius: '18px 18px 18px 3px',
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10px', gap: '4px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 'bold', color: '#000080' }}>💾 Kernel</span>
                            {displayedGrid && (
                              <span style={{ color: '#15803d', fontWeight: 'bold', fontSize: '9.5px' }}>
                                • {displayedGrid.rowCount} rows ({res?.executionTimeMs?.toFixed(0) ?? 0}ms)
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {displayedGrid && displayedGrid.columns?.length > 0 && (
                              <>
                                <button
                                  type="button"
                                  className="win95-button"
                                  style={{ fontSize: '9.5px', padding: '2px 6px', fontWeight: 'bold' }}
                                  onClick={() => setExpandedTableId(isExpanded ? null : msg.id)}
                                >
                                  {isExpanded ? '⛶ Less' : '⛶ Expand'}
                                </button>
                                <button
                                  type="button"
                                  className="win95-button"
                                  style={{ fontSize: '9.5px', padding: '2px 6px', fontWeight: 'bold' }}
                                  onClick={() =>
                                    setFullscreenTable({
                                      ...(res as ExecutionSuccess),
                                      columns: displayedGrid.columns,
                                      rows: displayedGrid.rows,
                                      rowCount: displayedGrid.rowCount,
                                    })
                                  }
                                >
                                  🗖 Full
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {msg.text && <div style={{ fontSize: '11.5px', color: '#1e293b', lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{msg.text}</div>}

                        {/* Multi-Statement Sub-Tabs */}
                        {subResults && (
                          <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }}>
                            {subResults.map((sr, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                className="win95-button"
                                onClick={() => setActiveSubResultTab((prev) => ({ ...prev, [msg.id]: sIdx }))}
                                style={{
                                  fontSize: '9.5px',
                                  padding: '2px 7px',
                                  fontWeight: activeSubIdx === sIdx ? 'bold' : 'normal',
                                  backgroundColor: activeSubIdx === sIdx ? '#dbeafe' : undefined,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                Result {sIdx + 1} · {sr.rowCount} rows
                              </button>
                            ))}
                          </div>
                        )}

                        {displayedGrid && displayedGrid.columns?.length > 0 && (
                          <div
                            className="win95-sunken"
                            style={{
                              width: '100%',
                              maxHeight: isExpanded ? '60vh' : '220px',
                              overflowX: 'auto',
                              overflowY: 'auto',
                              backgroundColor: '#ffffff',
                              WebkitOverflowScrolling: 'touch',
                              overscrollBehavior: 'contain',
                              touchAction: 'pan-x pan-y',
                              boxSizing: 'border-box',
                            }}
                          >
                            <table style={{ minWidth: '100%', width: 'max-content', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'Consolas, monospace', whiteSpace: 'nowrap' }}>
                              <thead style={{ position: 'sticky', top: 0, backgroundColor: '#d4d0c8', zIndex: 1 }}>
                                <tr>
                                  {displayedGrid.columns.map((col, cIdx) => (
                                    <th key={cIdx} style={{ border: '1px solid #808080', padding: '3px 6px', textAlign: 'left', fontWeight: 'bold', color: '#000', fontSize: '10px' }}>
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(displayedGrid.rows || []).map((row, rIdx) => (
                                  <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#ffffff' : '#f8f8f8' }}>
                                    {displayedGrid.columns.map((_, cIdx) => {
                                      const val = Array.isArray(row) ? row[cIdx] : undefined;
                                      return (
                                        <td key={cIdx} style={{ border: '1px solid #e0e0e0', padding: '2px 6px', color: val == null ? '#888' : '#000' }}>
                                          {val == null ? 'NULL' : String(val)}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {res && res.inferredTables && res.inferredTables.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '9.5px', color: '#475569', flexWrap: 'wrap' }}>
                            <span>⚡ Synthesized: <strong>{res.inferredTables.join(', ')}</strong></span>
                            <button
                              type="button"
                              className="win95-button"
                              style={{ fontSize: '9.5px', padding: '2px 7px', color: '#6b21a8', fontWeight: 'bold' }}
                              onClick={() => handleSend(`table for ${res.inferredTables[0]}`, 'ai')}
                            >
                              ✨ Enrich with AI
                            </button>
                          </div>
                        )}

                        {displayedGrid && displayedGrid.columns?.length > 0 && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '4px' }}>
                            <button
                              type="button"
                              className="win95-button"
                              style={{ fontSize: '10px', padding: '2px 7px' }}
                              onClick={() => {
                                const csv = [displayedGrid.columns.join(','), ...(displayedGrid.rows || []).map((r) => (Array.isArray(r) ? r.join(',') : ''))].join('\n');
                                copyToClipboard(csv);
                              }}
                            >
                              📋 Copy CSV
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Zero-State Starter Chips (Curved OG Win95 Pills) */}
              {messages.length <= 1 && !activeDraft.trim() && (
                <div className="ex-flow-bubble" style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '6px 2px' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 'bold', color: '#475569' }}>
                    Tap a starter query to try instant zero-config synthesis:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {STARTER_CHIPS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        className="ex-flow-press"
                        onClick={() => handleSend(chip.sql, 'sql')}
                        style={{
                          minHeight: '40px',
                          padding: '4px 12px',
                          fontSize: '11px',
                          fontWeight: 600,
                          borderRadius: '9999px',
                          backgroundColor: '#d4d0c8',
                          borderTop: '2px solid #ffffff',
                          borderLeft: '2px solid #ffffff',
                          borderBottom: '2px solid #808080',
                          borderRight: '2px solid #808080',
                          color: '#000080',
                          cursor: 'pointer',
                        }}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(isLoading || isAiLoading) && (
                <div style={{ display: 'flex', justifyContent: 'flex-start', width: '100%' }}>
                  <div className="win95-window" style={{ padding: '6px 12px', fontSize: '11px', color: '#000080', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>⏳</span>
                    <span>{isAiLoading ? 'Gemini Copilot verifying SQL...' : 'Executing in SQLite WASM...'}</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* ── Sticky Bottom Composer with [ SQL | AI ] Toggle (OG Win95 Curved Style) ── */}
            <div
              style={{
                margin: '4px 6px 6px 6px',
                padding: '8px',
                borderRadius: '16px',
                backgroundColor: '#c0c0c0',
                borderTop: '2px solid #ffffff',
                borderLeft: '2px solid #ffffff',
                borderBottom: '2px solid #808080',
                borderRight: '2px solid #808080',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.22)',
                display: 'flex',
                flexDirection: 'column',
                gap: '5px',
                flexShrink: 0,
                width: 'calc(100% - 12px)',
                boxSizing: 'border-box',
              }}
            >
              {composerMode === 'ai' && !userHasKey && (
                <div style={{ fontSize: '10px', color: '#1f2937', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
                  <span>{sharedRemaining}/5 shared AI calls left today</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('apikey')}
                    style={{ background: 'none', border: 'none', color: '#000080', fontWeight: 'bold', fontSize: '10px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                  >
                    Add your free key
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', width: '100%' }}>
                {/* Gliding Liquid-Glass [ SQL | ✨AI ] Pill Switcher */}
                <div
                  style={{
                    position: 'relative',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    padding: '3px',
                    backgroundColor: '#d4d0c8',
                    borderRadius: '9999px',
                    borderTop: '2px solid #808080',
                    borderLeft: '2px solid #808080',
                    borderBottom: '2px solid #ffffff',
                    borderRight: '2px solid #ffffff',
                    flexShrink: 0,
                    height: '40px',
                    minWidth: '96px',
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    aria-hidden="true"
                    className="ex-glass-pill"
                    style={{
                      position: 'absolute',
                      top: '3px',
                      left: '3px',
                      bottom: '3px',
                      width: 'calc((100% - 6px) / 2)',
                      borderRadius: '9999px',
                      transform: `translateX(${composerMode === 'ai' ? '100%' : '0%'})`,
                      transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
                      pointerEvents: 'none',
                      zIndex: 0,
                    }}
                  />
                  <button
                    type="button"
                    className="ex-flow-press"
                    onClick={() => {
                      setComposerMode('sql');
                      textareaRef.current?.focus({ preventScroll: true });
                    }}
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      border: 'none',
                      borderRadius: '9999px',
                      padding: '0 8px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      background: 'transparent',
                      color: composerMode === 'sql' ? '#ffffff' : '#1f2937',
                      transition: 'color 220ms ease',
                    }}
                  >
                    SQL
                  </button>
                  <button
                    type="button"
                    className="ex-flow-press"
                    onClick={() => {
                      setComposerMode('ai');
                      textareaRef.current?.focus({ preventScroll: true });
                    }}
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      border: 'none',
                      borderRadius: '9999px',
                      padding: '0 8px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      background: 'transparent',
                      color: composerMode === 'ai' ? '#ffffff' : '#1f2937',
                      transition: 'color 220ms ease',
                    }}
                  >
                    ✨AI
                  </button>
                </div>

                <textarea
                  ref={textareaRef}
                  value={activeDraft}
                  onChange={(e) => setActiveDraft(e.target.value)}
                  onSelect={handleSelectText}
                  onKeyUp={handleSelectText}
                  onFocus={() => {
                    if (typeof window !== 'undefined') window.scrollTo(0, 0);
                  }}
                  placeholder={composerMode === 'sql' ? 'Write SQL query...' : 'Ask Gemini AI to write or fix SQL...'}
                  style={{
                    flex: '1 1 auto',
                    minWidth: 0,
                    resize: 'none',
                    minHeight: '40px',
                    maxHeight: '130px',
                    height: '40px',
                    padding: '8px 11px',
                    fontSize: '16px',
                    lineHeight: '1.35',
                    fontFamily: composerMode === 'sql' ? 'Consolas, monospace' : "'Segoe UI', Tahoma, sans-serif",
                    backgroundColor: '#ffffff',
                    color: '#000000',
                    borderRadius: '12px',
                    borderTop: '2px solid #808080',
                    borderLeft: '2px solid #808080',
                    borderBottom: '2px solid #ffffff',
                    borderRight: '2px solid #ffffff',
                    boxSizing: 'border-box',
                    overflowY: 'auto',
                  }}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flexShrink: 0 }}>
                  {selectedText && composerMode === 'sql' && (
                    <button
                      type="button"
                      onClick={() => handleSend(selectedText, 'sql')}
                      style={{
                        fontSize: '12px',
                        fontWeight: 'bold',
                        color: '#b45309',
                        minHeight: '34px',
                        padding: '0 10px',
                        borderRadius: '10px',
                        backgroundColor: '#d4d0c8',
                        borderTop: '2px solid #ffffff',
                        borderLeft: '2px solid #ffffff',
                        borderBottom: '2px solid #808080',
                        borderRight: '2px solid #808080',
                        cursor: 'pointer',
                      }}
                      title="Run Selected SQL"
                    >
                      ⚡
                    </button>
                  )}

                  {showStopButton ? (
                    <button
                      type="button"
                      onClick={onCancelQuery}
                      style={{
                        fontSize: '14px',
                        fontWeight: 'bold',
                        color: '#ffffff',
                        backgroundColor: '#b91c1c',
                        borderRadius: '12px',
                        borderTop: '2px solid #fca5a5',
                        borderLeft: '2px solid #fca5a5',
                        borderBottom: '2px solid #7f1d1d',
                        borderRight: '2px solid #7f1d1d',
                        minWidth: '44px',
                        minHeight: '40px',
                        cursor: 'pointer',
                      }}
                      title="Stop Execution"
                    >
                      ■
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSend()}
                      disabled={!activeDraft.trim() || isAiLoading || isLoading}
                      style={{
                        fontSize: '15px',
                        fontWeight: 'bold',
                        color: activeDraft.trim() ? '#ffffff' : '#64748b',
                        background: activeDraft.trim() ? 'linear-gradient(90deg, #000080 0%, #1084d0 100%)' : '#d4d0c8',
                        borderRadius: '12px',
                        borderTop: activeDraft.trim() ? '2px solid #60a5fa' : '2px solid #ffffff',
                        borderLeft: activeDraft.trim() ? '2px solid #60a5fa' : '2px solid #ffffff',
                        borderBottom: activeDraft.trim() ? '2px solid #000040' : '2px solid #808080',
                        borderRight: activeDraft.trim() ? '2px solid #000040' : '2px solid #808080',
                        minWidth: '44px',
                        minHeight: '40px',
                        cursor: activeDraft.trim() ? 'pointer' : 'default',
                      }}
                      title={composerMode === 'ai' ? 'Ask Copilot AI' : 'Run SQL'}
                    >
                      ➤
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 2: LIVE TABLES CATALOG (OG Win95 Curved Style) ── */}
        {activeTab === 'tables' && (
          <div
            key="tab-tables"
            className="ex-flow-stage"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              padding: '58px 10px 14px 10px',
              backgroundColor: '#008080',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#ffffff', textShadow: '0 1px 2px rgba(0,0,0,0.4)' }}>
                In-Memory Tables ({catalogTables.length})
              </span>
              <button
                type="button"
                onClick={() => refreshWorkerCatalog()}
                style={{
                  minHeight: '36px',
                  padding: '0 12px',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  borderRadius: '10px',
                  backgroundColor: '#c0c0c0',
                  borderTop: '2px solid #ffffff',
                  borderLeft: '2px solid #ffffff',
                  borderBottom: '2px solid #808080',
                  borderRight: '2px solid #808080',
                  cursor: 'pointer',
                }}
              >
                🔄 Sync
              </button>
            </div>

            {catalogTables.length === 0 ? (
              <div
                style={{
                  padding: '20px',
                  textAlign: 'center',
                  fontSize: '12px',
                  color: '#111827',
                  backgroundColor: '#c0c0c0',
                  borderRadius: '16px',
                  borderTop: '2px solid #ffffff',
                  borderLeft: '2px solid #ffffff',
                  borderBottom: '2px solid #808080',
                  borderRight: '2px solid #808080',
                }}
              >
                No tables materialized yet. Run any query in Chat to synthesize tables automatically!
              </div>
            ) : (
              catalogTables.map((t) => (
                <div
                  key={t.tableName}
                  className="ex-flow-press"
                  onClick={() => setInspectedTable(t)}
                  style={{
                    padding: '10px 14px',
                    backgroundColor: 'rgba(192, 192, 192, 0.94)',
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                    borderRadius: '18px',
                    borderTop: '2px solid rgba(255, 255, 255, 0.9)',
                    borderLeft: '2px solid rgba(255, 255, 255, 0.9)',
                    borderBottom: '2px solid #808080',
                    borderRight: '2px solid #808080',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.2)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    minHeight: '52px',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#000080' }}>📊 {t.tableName}</span>
                      <span style={{ fontSize: '9px', padding: '1px 6px', borderRadius: '6px', backgroundColor: '#ece9d8', border: '1px solid #808080', color: '#111827', fontWeight: 700 }}>
                        {t.source || 'inferred'}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: '#374151' }}>
                      {t.rowCount} rows · {t.columns.length} cols
                    </span>
                  </div>
                  <span style={{ fontSize: '12px', color: '#000080', fontWeight: 'bold' }}>Inspect ›</span>
                </div>
              ))
            )}
          </div>
        )}

        {/* ── TAB 3: INSIGHTS ANALYTICS ── */}
        {activeTab === 'insights' && (
          <MobileInsightsTab result={result} onGoToChat={() => setActiveTab('chat')} />
        )}

        {/* ── TAB 4: PERSONAL GEMINI API KEY ── */}
        {activeTab === 'apikey' && (
          <MobileMoreTab onKeyUpdated={() => setQuotaTick((t) => t + 1)} />
        )}
      </div>

      {/* ── Fixed Bottom Tab Bar (Hidden gracefully when soft keyboard opens) ── */}
      <MobileTabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        tableCount={catalogTables.length}
        hidden={isKeyboardOpen}
      />

      {/* ── Swipeable Table Detail Bottom Sheet ── */}
      <MobileTableInspector
        table={inspectedTable}
        onClose={() => setInspectedTable(null)}
        onRunSelect={(tbl) => {
          setActiveTab('chat');
          handleSend(`SELECT * FROM "${tbl}" LIMIT 25;`, 'sql');
        }}
        onEnrichWithAi={(tbl) => {
          setActiveTab('chat');
          handleSend(`table for ${tbl}`, 'ai');
        }}
        onDropTable={async (tbl) => {
          await sqlWorkerClient.dropUserTable(tbl);
          await refreshWorkerCatalog();
        }}
      />

      {/* ── Fullscreen Data Sheet (Adaptive ResponsiveSheet) ── */}
      <ResponsiveSheet
        isOpen={Boolean(fullscreenTable)}
        onClose={() => setFullscreenTable(null)}
        title="📊 Fullscreen Data Sheet"
        subtitle={fullscreenTable ? `${fullscreenTable.rowCount} rows · ${fullscreenTable.columns.length} cols` : undefined}
        footer={
          fullscreenTable && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '10px', color: '#475569' }}>
                Executed in {fullscreenTable.executionTimeMs.toFixed(0)}ms
              </span>
              <button
                type="button"
                className="win95-button"
                style={{ minHeight: '38px', padding: '0 12px', fontSize: '11px', fontWeight: 'bold' }}
                onClick={() => {
                  const csv = [
                    fullscreenTable.columns.join(','),
                    ...(fullscreenTable.rows || []).map((r) => (Array.isArray(r) ? r.join(',') : '')),
                  ].join('\n');
                  copyToClipboard(csv);
                }}
              >
                📋 Copy CSV
              </button>
            </div>
          )
        }
      >
        {fullscreenTable && (
          <div className="win95-sunken" style={{ backgroundColor: '#fff', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'Consolas, monospace', whiteSpace: 'nowrap' }}>
              <thead style={{ position: 'sticky', top: 0, backgroundColor: '#d4d0c8' }}>
                <tr>
                  {fullscreenTable.columns.map((col, cIdx) => (
                    <th key={cIdx} style={{ border: '1px solid #808080', padding: '4px 8px', textAlign: 'left', color: '#000' }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(fullscreenTable.rows || []).map((row, rIdx) => (
                  <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#ffffff' : '#f8f8f8' }}>
                    {fullscreenTable.columns.map((_, cIdx) => {
                      const val = Array.isArray(row) ? row[cIdx] : undefined;
                      return (
                        <td key={cIdx} style={{ border: '1px solid #e0e0e0', padding: '3px 8px', color: val == null ? '#888' : '#000' }}>
                          {val == null ? 'NULL' : String(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ResponsiveSheet>
    </div>
  );
};
