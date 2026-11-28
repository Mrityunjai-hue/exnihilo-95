/**
 * PocketSQLChat.tsx — Dual-Native Mobile App-Shell & Conversational SQL/AI Workbench (< 1024px)
 *
 * Features:
 * - Locked 100dvh / --app-vvh VisualViewport app-shell with zero body-scroll drift
 * - Bottom Tab Bar (Chat, Tables (N), API Key) with auto-hide on soft keyboard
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
import { MobileMoreTab } from './MobileMoreTab';
import { MobileQuotaCard } from './MobileQuotaCard';
import { DialectPopoverMenu } from './DialectPopoverMenu';
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';
import { AiThinkingArtifact } from '../Common/AiThinkingArtifact';
import {
  AlertHexIcon,
  ArrowDownIcon,
  BoltSelectIcon,
  ChartBarsIcon,
  CopilotPrismIcon,
  CopySheetsIcon,
  EditNibIcon,
  ExpandOutIcon,
  FullscreenExpandIcon,
  HistoryClockIcon,
  JsonBracesIcon,
  KernelSiliconIcon,
  MoreDotsIcon,
  RerunCycleIcon,
  RunTriangleIcon,
  SearchLensIcon,
  SoundMuteIcon,
  SoundWaveIcon,
  StopBlockIcon,
  SyncOrbitIcon,
  TablesArtifactIcon,
  TrashCanIcon,
  VerifiedSealIcon,
} from '../Brand/ExIcons';
import { tokenizeSql } from '../../utils/sqlTokenizer';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import { useMessageAudio } from '../../hooks/useMessageAudio';
import { useCatalog } from '../../hooks/useCatalog';
import { useFlowyPillDrag } from '../../hooks/useFlowyPillDrag';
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
  removeUserApiKey,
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

function extractCreateTableColumns(sql?: string): Array<{ name: string; type: string }> {
  if (!sql || !/\bCREATE\s+TABLE\b/i.test(sql)) return [];
  const match = sql.match(/CREATE\s+TABLE\s+[^(]+\(([\s\S]+)\)/i);
  if (!match) return [];
  return match[1]
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim())
    .filter((part) => part && !/^(PRIMARY\s+KEY|FOREIGN\s+KEY|CONSTRAINT|UNIQUE|CHECK)\b/i.test(part))
    .slice(0, 8)
    .map((part) => {
      const tokens = part.replace(/^["`\[]|["`\]]/g, '').split(/\s+/);
      const name = (tokens[0] || '').replace(/["`\]]/g, '');
      const type = (tokens[1] || 'TEXT').toUpperCase();
      return { name, type };
    })
    .filter((c) => Boolean(c.name));
}

const STARTER_CHIPS: Array<{ kind: 'select' | 'join' | 'group' | 'niche'; label: string; sql: string }> = [
  { kind: 'select', label: 'Beehive Colonies', sql: 'SELECT * FROM beehive_colonies LIMIT 12;' },
  { kind: 'join', label: 'JOIN orders + customers', sql: 'SELECT o.id AS order_id, c.first_name, c.country, o.total_amount FROM orders o JOIN customers c ON o.customer_id = c.id LIMIT 15;' },
  { kind: 'group', label: 'GROUP BY + HAVING', sql: "SELECT origin_region, COUNT(*) AS roasteries, ROUND(AVG(quality_score), 1) AS avg_score FROM coffee_roasteries GROUP BY origin_region HAVING COUNT(*) >= 2;" },
  { kind: 'niche', label: 'Espresso Roasts', sql: "SELECT origin_region, variety_or_blend, quality_score, price_per_unit_usd FROM espresso_shots WHERE quality_score >= 85 LIMIT 12;" },
];

const renderHighlightedSql = (sql: string, darkSurface: boolean) =>
  tokenizeSql(sql).map((tk, i) => {
    let color = darkSurface ? '#e2e8f0' : '#0f172a';
    if (tk.kind === 'keyword') color = darkSurface ? '#93c5fd' : '#000080';
    else if (tk.kind === 'string') color = darkSurface ? '#86efac' : '#047857';
    else if (tk.kind === 'number') color = darkSurface ? '#f9a8d4' : '#7e22ce';
    else if (tk.kind === 'operator') color = darkSurface ? '#fca5a5' : '#b91c1c';
    else if (tk.kind === 'comment') color = darkSurface ? '#94a3b8' : '#64748b';
    return (
      <span key={i} style={{ color, fontWeight: tk.kind === 'keyword' ? 700 : 400 }}>
        {tk.text}
      </span>
    );
  });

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

  // Sheets, Quick Controls & Mobile UX States
  const [inspectedTable, setInspectedTable] = useState<TableEntryDTO | null>(null);
  const [isDialectMenuOpen, setIsDialectMenuOpen] = useState(false);
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [fullscreenTable, setFullscreenTable] = useState<ExecutionSuccess | null>(null);
  const [fullscreenFilter, setFullscreenFilter] = useState('');
  const [fullscreenSort, setFullscreenSort] = useState<{ colIdx: number; dir: 'asc' | 'desc' } | null>(null);
  const [cellPreview, setCellPreview] = useState<{ col: string; value: string; typeLabel: string } | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<'all' | 'user' | 'auto'>('all');
  const [coachDismissed, setCoachDismissed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('exnihilo_pill_coach_dismissed') === 'true';
    }
    return false;
  });
  const [expandedTableId, setExpandedTableId] = useState<string | null>(null);
  const [activeSubResultTab, setActiveSubResultTab] = useState<Record<string, number>>({});
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [quotaTick, setQuotaTick] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastText(null), 1900);
  };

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

  const { playSendSound, playReceiveSound, triggerHaptic, isMuted, toggleMute } = useMessageAudio();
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
        triggerHaptic(8);
      }
    }
  }, [messages, playReceiveSound, triggerHaptic]);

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
    }, 18000);

    const isTableRequest = /^(table|create table|schema for|synthesize table)\b/i.test(promptText.trim());
    const cleanPromptName = promptText.replace(/^(table|create table|schema for|synthesize table)\s*/i, '').trim();

    // Always pull live tables from worker right before querying AI so recent auto-synthesized tables (e.g. pregnancy) are included
    let liveTablesSnapshot = catalogTables;
    try {
      const fresh = await refreshWorkerCatalog();
      if (Array.isArray(fresh) && fresh.length > 0) {
        liveTablesSnapshot = fresh;
      }
    } catch {
      // fall back to reactive catalogTables snapshot
    }

    const lastSql = (lastExecutedQueryRef.current || queryText || '').trim();
    const activeFromSql = lastSql.match(/\b(?:FROM|INTO|UPDATE|TABLE)\s+["`\[]?([a-zA-Z0-9_]+)/i)?.[1];
    const activeTable =
      inspectedTable?.tableName ||
      activeFromSql ||
      liveTablesSnapshot.find((t) => (t as any).recentlyTouched)?.tableName ||
      liveTablesSnapshot[liveTablesSnapshot.length - 1]?.tableName;

    const activeContext = {
      activeTable,
      lastExecutedSql: lastSql || undefined,
      lastResult:
        result && Array.isArray(result.columns) && result.columns.length > 0
          ? {
              columns: result.columns,
              rowCount: result.rowCount,
              sampleRows: Array.isArray(result.rows) ? result.rows.slice(0, 3) : [],
            }
          : undefined,
    };

    const history = messages
      .filter((m) => m.id !== 'welcome-1' && m.text !== 'QUOTA_EXHAUSTED')
      .slice(-6)
      .map((m) => {
        if (m.sender === 'user') {
          return { role: 'user' as const, text: m.text || m.sql || '' };
        }
        if (m.sender === 'kernel' && m.result) {
          return {
            role: 'user' as const,
            text: `[Executed SQL returning ${m.result.rowCount} rows with columns: ${(m.result.columns || []).join(', ')}]`,
          };
        }
        return {
          role: 'model' as const,
          text: [m.text, m.sql].filter(Boolean).join('\n'),
        };
      })
      .filter((h) => h.text.trim().length > 0);

    try {
      const grounded = buildGroundedContextFromCatalog(liveTablesSnapshot);

      const res = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptText,
          dialect,
          schema: grounded.schemaText,
          ddl: grounded.ddl,
          sampleRows: grounded.sampleRows,
          activeContext,
          history,
          userApiKey: userKey || undefined,
          mode: isTableRequest ? 'schema' : undefined,
          tableName: isTableRequest ? cleanPromptName : undefined,
        }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));

      // Hard auth / quota rejection — never fall back to local dummy parser when key is rejected or shared quota exhausted
      if (res.status === 401 || data?.invalidUserKey) {
        removeUserApiKey();
        setQuotaTick((t) => t + 1);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            sender: 'error',
            timestamp: timeStr,
            error: data?.message || 'Your Gemini API key is invalid or rejected. Please add a valid key in the API Key tab.',
          },
        ]);
        return;
      }

      if (res.status === 429 || data?.error === 'SHARED_QUOTA_EXCEEDED') {
        setMessages((prev) => [
          ...prev,
          {
            id: `quota-${Date.now()}`,
            sender: 'copilot',
            timestamp: timeStr,
            text: 'QUOTA_EXHAUSTED',
          },
        ]);
        return;
      }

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
                ? `Synthesized schema for "${data.tableName}":`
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
        const knownNames = liveTablesSnapshot.map((t) => t.tableName).filter(Boolean);
        const semantic = parseSemanticQuery(promptText, { activeTable, knownTables: knownNames });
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
              text: `Synthesized schema for "${tbl}":`,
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
              text: `Generated ${dialect} query (offline fallback · target: ${semantic.tableName}):`,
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
            sql: activeTable ? `SELECT * FROM "${activeTable}" LIMIT 20;` : 'SELECT * FROM customers LIMIT 20;',
            text: activeTable ? `Querying active table "${activeTable}":` : 'Generated starter query:',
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
        { id: `user-${Date.now()}`, sender: 'user', timestamp: timeStr, text: aiPrompt },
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

  const copyToClipboard = (text: string, label = 'Copied to clipboard') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      showToast(label);
      triggerHaptic(5);
    }
  };

  const handleInspectTableByName = async (tblName: string) => {
    const clean = tblName.replace(/^["'`\[]|["'`\]]$/g, '').trim();
    const match = catalogTables.find((t) => t.tableName.toLowerCase() === clean.toLowerCase());
    if (match) {
      setInspectedTable(match);
      return;
    }
    const fresh = await refreshWorkerCatalog();
    const afterMatch = (fresh || []).find((t) => t.tableName.toLowerCase() === clean.toLowerCase());
    if (afterMatch) {
      setInspectedTable(afterMatch);
    } else {
      setActiveTab('tables');
      setTableSearch(clean);
    }
  };

  const recentQueries = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.sender === 'user' && m.sql && !seen.has(m.sql)) {
        seen.add(m.sql);
        out.push(m.sql);
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [messages]);

  const filteredCatalogTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return catalogTables.filter((t) => {
      if (tableFilter === 'user' && !t.isUserCreated) return false;
      if (tableFilter === 'auto' && t.isUserCreated) return false;
      if (!q) return true;
      return (
        t.tableName.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
      );
    });
  }, [catalogTables, tableSearch, tableFilter]);

  const processedFullscreenRows = useMemo(() => {
    if (!fullscreenTable?.rows) return [];
    const filterQ = fullscreenFilter.trim().toLowerCase();
    let list = fullscreenTable.rows;
    if (filterQ) {
      list = list.filter(
        (r) =>
          Array.isArray(r) &&
          r.some((cell) => String(cell ?? 'NULL').toLowerCase().includes(filterQ))
      );
    }
    if (fullscreenSort) {
      const { colIdx, dir } = fullscreenSort;
      list = [...list].sort((a, b) => {
        const av = Array.isArray(a) ? a[colIdx] : null;
        const bv = Array.isArray(b) ? b[colIdx] : null;
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv), undefined, { numeric: true });
        return dir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [fullscreenTable, fullscreenFilter, fullscreenSort]);

  const canGoBackInsideApp =
    Boolean(cellPreview) ||
    Boolean(inspectedTable) ||
    Boolean(fullscreenTable) ||
    isQuickMenuOpen ||
    isDialectMenuOpen ||
    activeTab !== 'chat';

  const handleBack = () => {
    if (cellPreview) {
      setCellPreview(null);
      return;
    }
    if (inspectedTable) {
      setInspectedTable(null);
      return;
    }
    if (fullscreenTable) {
      setFullscreenTable(null);
      return;
    }
    if (isQuickMenuOpen) {
      setIsQuickMenuOpen(false);
      return;
    }
    if (isDialectMenuOpen) {
      setIsDialectMenuOpen(false);
      return;
    }
    if (activeTab !== 'chat') {
      setActiveTab('chat');
    }
  };

  // Keep shared counter re-evaluated cleanly
  const sharedRemaining = useMemo(() => remainingSharedCalls(), [quotaTick]);
  const userHasKey = useMemo(() => hasUserApiKey(), [quotaTick]);

  const composerPillDrag = useFlowyPillDrag({
    count: 2,
    activeIndex: composerMode === 'sql' ? 0 : 1,
    onSelect: (idx) => {
      triggerHaptic(5);
      setComposerMode(idx === 0 ? 'sql' : 'ai');
      textareaRef.current?.focus({ preventScroll: true });
    },
  });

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
        {/* ── Floating Top Bar (Contextual In-App Back · Centered OG Win95 Hero Pill) ── */}
        <div
          style={{
            position: 'absolute',
            top: 'calc(6px + env(safe-area-inset-top, 0px))',
            left: '6px',
            right: '6px',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '38px',
            pointerEvents: 'none',
          }}
        >
          {canGoBackInsideApp && (
            <button
              type="button"
              className="ex-flow-press ex-flow-bubble"
              onClick={handleBack}
              style={{
                position: 'absolute',
                left: 0,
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
              title="Back to Chat"
            >
              <span style={{ fontSize: '10px' }}>◀</span>
              <span>Back</span>
            </button>
          )}

          <div
            className="ex-flow-press ex-glass-pill"
            onClick={() => {
              setIsQuickMenuOpen(false);
              setIsDialectMenuOpen((prev) => !prev);
            }}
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
                width: '28px',
                height: '28px',
                backgroundColor: 'rgba(255, 255, 255, 0.94)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'inset 0 1px 2px rgba(0, 0, 128, 0.2)',
              }}
            >
              <ExNihiloLogo size={20} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <span style={{ color: '#ffffff', fontSize: '11px', fontWeight: 800, whiteSpace: 'nowrap' }}>
                ExNihilo 95
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '9.5px', color: isOnline ? '#e0f2fe' : '#fde68a', fontWeight: 700 }}>
                <span
                  style={{
                    width: '5px',
                    height: '5px',
                    backgroundColor: isOnline ? '#22c55e' : '#f59e0b',
                    borderRadius: '50%',
                    display: 'inline-block',
                  }}
                />
                <span>{dialect}</span>
                {!isOnline && <span style={{ opacity: 0.9 }}>· Offline WASM</span>}
                <span style={{ fontSize: '8px' }}>▾</span>
              </div>
            </div>
          </div>

          {/* Symmetrical Top-Right Circular Quick Pill (Recent, Sound, Clear) */}
          <button
            type="button"
            className="ex-flow-press"
            onClick={() => {
              setIsDialectMenuOpen(false);
              setConfirmClearChat(false);
              setIsQuickMenuOpen((prev) => !prev);
            }}
            style={{
              position: 'absolute',
              right: 0,
              width: '38px',
              height: '38px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(192, 192, 192, 0.9)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderTop: '2px solid rgba(255, 255, 255, 0.9)',
              borderLeft: '2px solid rgba(255, 255, 255, 0.9)',
              borderBottom: '2px solid #808080',
              borderRight: '2px solid #808080',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.24)',
              color: '#000080',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
            title="Quick Actions (History, Sound, Clear)"
          >
            <MoreDotsIcon size={17} />
          </button>
        </div>

        {/* Floating Curved Confirmation Toast */}
        {toastText && (
          <div
            className="ex-flow-popover ex-glass-pill"
            style={{
              position: 'fixed',
              top: 'calc(50px + env(safe-area-inset-top, 0px))',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 2500,
              borderRadius: '9999px',
              padding: '6px 14px',
              color: '#ffffff',
              fontSize: '11px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              pointerEvents: 'none',
            }}
          >
            <VerifiedSealIcon size={13} color="#4ade80" />
            <span>{toastText}</span>
          </div>
        )}

        {/* Top-Right Quick Actions Popover */}
        {isQuickMenuOpen && (
          <>
            <div
              className="ex-flow-backdrop"
              style={{ position: 'fixed', inset: 0, zIndex: 1998, backgroundColor: 'rgba(0,0,0,0.2)' }}
              onClick={() => setIsQuickMenuOpen(false)}
            />
            <div
              className="ex-flow-bubble"
              style={{
                position: 'fixed',
                top: 'calc(52px + env(safe-area-inset-top, 0px))',
                right: '10px',
                width: 'min(290px, calc(100vw - 24px))',
                backgroundColor: 'rgba(192, 192, 192, 0.95)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                borderRadius: '18px',
                borderTop: '2px solid rgba(255,255,255,0.9)',
                borderLeft: '2px solid rgba(255,255,255,0.9)',
                borderBottom: '2px solid #808080',
                borderRight: '2px solid #808080',
                boxShadow: '0 18px 40px rgba(0,0,0,0.32)',
                padding: '10px',
                zIndex: 1999,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ flex: 1, minHeight: '34px' }}
                  onClick={() => {
                    toggleMute();
                    showToast(isMuted ? 'Sound & Haptics ON' : 'Muted');
                  }}
                >
                  {isMuted ? <SoundMuteIcon size={14} color="#64748b" /> : <SoundWaveIcon size={14} color="#000080" />}
                  <span>{isMuted ? 'Sound: OFF' : 'Sound: ON'}</span>
                </button>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{
                    flex: 1,
                    minHeight: '34px',
                    color: confirmClearChat ? '#ffffff' : '#b91c1c',
                    backgroundColor: confirmClearChat ? '#b91c1c' : '#d4d0c8',
                  }}
                  onClick={() => {
                    if (!confirmClearChat) {
                      setConfirmClearChat(true);
                      return;
                    }
                    setMessages([WELCOME_MSG()]);
                    saveChatHistory([WELCOME_MSG()]);
                    setConfirmClearChat(false);
                    setIsQuickMenuOpen(false);
                    showToast('Chat cleared');
                  }}
                >
                  <TrashCanIcon size={13} color={confirmClearChat ? '#ffffff' : '#b91c1c'} />
                  <span>{confirmClearChat ? 'Tap Confirm' : 'Clear Chat'}</span>
                </button>
              </div>

              <div style={{ fontSize: '10px', fontWeight: 800, color: '#334155', display: 'flex', alignItems: 'center', gap: '5px', paddingLeft: '2px' }}>
                <HistoryClockIcon size={12} color="#000080" />
                <span>RECENT QUERIES ({recentQueries.length})</span>
              </div>
              {recentQueries.length === 0 ? (
                <div style={{ fontSize: '11px', color: '#475569', padding: '6px', backgroundColor: '#ece9d8', borderRadius: '10px' }}>
                  No SQL queries executed yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '190px', overflowY: 'auto' }}>
                  {recentQueries.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="ex-flow-press"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        handleInsertSqlIntoComposer(q);
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '7px 10px',
                        borderRadius: '10px',
                        backgroundColor: '#ffffff',
                        border: '1px solid #cbd5e1',
                        fontFamily: 'Consolas, monospace',
                        fontSize: '10.5px',
                        color: '#0f172a',
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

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
          <div key="tab-chat" className="ex-flow-stage" style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div
              ref={chatScrollContainerRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                setShowScrollBottom(distanceFromBottom > 140);
              }}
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
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', maxWidth: '88%' }}>
                        <div
                          style={{
                            background: 'linear-gradient(135deg, #000080 0%, #1084d0 100%)',
                            color: '#ffffff',
                            borderRadius: '18px 18px 4px 18px',
                            padding: '8px 12px',
                            boxShadow: '0 3px 10px rgba(0, 0, 128, 0.22)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                            wordBreak: 'break-word',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', opacity: 0.88, fontSize: '9px' }}>
                            <span style={{ fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              {msg.text && !msg.sql && <CopilotPrismIcon size={11} color="#e0f2fe" />}
                              <span>You</span>
                            </span>
                            <span>{msg.timestamp}</span>
                          </div>
                          {msg.text && <div style={{ fontSize: '12px', lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{msg.text}</div>}
                          {msg.sql && (
                            <pre
                              style={{
                                margin: 0,
                                padding: '7px 9px',
                                backgroundColor: 'rgba(15, 23, 42, 0.55)',
                                fontSize: '11px',
                                fontFamily: 'Consolas, monospace',
                                borderRadius: '10px',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                                border: '1px solid rgba(255,255,255,0.14)',
                              }}
                            >
                              {renderHighlightedSql(msg.sql, true)}
                            </pre>
                          )}
                          {msg.sql && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '2px' }}>
                              <button
                                type="button"
                                className="ex-flow-press"
                                style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.25)', color: '#fff', borderRadius: '9999px', padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                onClick={() => copyToClipboard(msg.sql!, 'Copied SQL')}
                                title="Copy SQL"
                              >
                                <CopySheetsIcon size={11} color="#ffffff" />
                              </button>
                              <button
                                type="button"
                                className="ex-flow-press"
                                style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.25)', color: '#fff', borderRadius: '9999px', padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                onClick={() => handleInsertSqlIntoComposer(msg.sql!)}
                                title="Edit in SQL"
                              >
                                <EditNibIcon size={11} color="#ffffff" />
                              </button>
                              <button
                                type="button"
                                className="ex-flow-press"
                                style={{ background: 'rgba(255,255,255,0.28)', border: '1px solid rgba(255,255,255,0.35)', color: '#fff', borderRadius: '9999px', padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                onClick={() => handleSend(msg.sql, 'sql')}
                                title="Re-run SQL"
                              >
                                <RerunCycleIcon size={11} color="#ffffff" />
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
                            borderRadius: '18px 18px 18px 4px',
                            borderTop: '2px solid #ffffff',
                            borderLeft: '2px solid #ffffff',
                            borderBottom: '2px solid #a855f7',
                            borderRight: '2px solid #a855f7',
                            padding: '9px 11px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                            boxShadow: '0 4px 12px rgba(91, 33, 182, 0.14)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '10px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 'bold', color: '#6b21a8', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <CopilotPrismIcon size={14} color="#7c3aed" />
                              <span>Gemini Copilot</span>
                            </span>
                            {msg.verified && (
                              <span style={{ fontSize: '9px', backgroundColor: '#dcfce7', color: '#166534', padding: '2px 7px', borderRadius: '9999px', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <VerifiedSealIcon size={11} color="#166534" />
                                <span>{msg.repaired ? 'Verified (repaired)' : 'Verified schema'}</span>
                              </span>
                            )}
                            <span style={{ color: '#666', fontSize: '9px' }}>{msg.timestamp}</span>
                          </div>

                          {msg.text && <div style={{ fontSize: '11.5px', color: '#1e293b', lineHeight: 1.35 }}>{msg.text}</div>}

                          {msg.sql && (() => {
                            const ddlCols = extractCreateTableColumns(msg.sql);
                            if (ddlCols.length === 0) return null;
                            return (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                {ddlCols.map((c) => (
                                  <span
                                    key={c.name}
                                    style={{
                                      fontSize: '9.5px',
                                      backgroundColor: '#f3e8ff',
                                      color: '#581c87',
                                      border: '1px solid #d8b4fe',
                                      borderRadius: '9999px',
                                      padding: '2px 7px',
                                      fontFamily: 'Consolas, monospace',
                                    }}
                                  >
                                    {c.name} <span style={{ opacity: 0.65 }}>{c.type}</span>
                                  </span>
                                ))}
                              </div>
                            );
                          })()}

                          {msg.sql && (
                            <pre
                              style={{
                                margin: 0,
                                padding: '7px 9px',
                                backgroundColor: '#ffffff',
                                border: '1px solid #d8b4fe',
                                fontSize: '11px',
                                fontFamily: 'Consolas, monospace',
                                borderRadius: '10px',
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {renderHighlightedSql(msg.sql, false)}
                            </pre>
                          )}

                          {msg.sql && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                              <button
                                type="button"
                                className="ex-pill-btn"
                                style={{ fontSize: '10.5px', minHeight: '34px' }}
                                onClick={() => handleInsertSqlIntoComposer(msg.sql!)}
                              >
                                <EditNibIcon size={12} />
                                <span>Edit in SQL</span>
                              </button>
                              <button
                                type="button"
                                className="ex-pill-primary"
                                style={{ fontSize: '11px', minHeight: '34px' }}
                                onClick={() => handleSend(msg.sql, 'sql')}
                              >
                                <RunTriangleIcon size={11} color="#ffffff" />
                                <span>Run in SQL</span>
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
                          backgroundColor: '#fef2f2',
                          borderRadius: '18px 18px 18px 4px',
                          borderTop: '2px solid #ffffff',
                          borderLeft: '2px solid #ffffff',
                          borderBottom: '2px solid #dc2626',
                          borderRight: '2px solid #dc2626',
                          padding: '9px 11px',
                          boxShadow: '0 3px 10px rgba(185, 28, 28, 0.14)',
                        }}
                      >
                        <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#b91c1c', marginBottom: '3px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <AlertHexIcon size={14} color="#b91c1c" />
                          <span>Execution / AI Error ({msg.timestamp})</span>
                        </div>
                        <div style={{ fontSize: '11px', color: '#7f1d1d', lineHeight: 1.35 }}>{msg.error}</div>
                        <button
                          type="button"
                          className="ex-pill-btn"
                          style={{ fontSize: '10.5px', minHeight: '34px', marginTop: '7px', color: '#5b21b6' }}
                          onClick={() => {
                            const failedSql = msg.sql || lastExecutedQueryRef.current || queryText || '';
                            const fixPrompt = `Fix this SQL error: ${msg.error}\n\nQuery:\n${failedSql}`;
                            setComposerMode('ai');
                            setAiDraft(fixPrompt);
                            handleSend(fixPrompt, 'ai');
                          }}
                        >
                          <CopilotPrismIcon size={13} color="#7c3aed" />
                          <span>Fix with AI</span>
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
                          padding: '9px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '7px',
                          boxShadow: '0 4px 14px rgba(0,0,0,0.16)',
                          borderRadius: '18px 18px 18px 4px',
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10px', gap: '4px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 'bold', color: '#000080', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <KernelSiliconIcon size={14} color="#000080" />
                              <span>Kernel</span>
                            </span>
                            {displayedGrid && (
                              <span style={{ color: '#15803d', fontWeight: 'bold', fontSize: '9.5px', backgroundColor: '#dcfce7', padding: '1px 7px', borderRadius: '9999px' }}>
                                {displayedGrid.rowCount} rows · {res?.executionTimeMs?.toFixed(0) ?? 0}ms
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            {displayedGrid && displayedGrid.columns?.length > 0 && (
                              <>
                                <button
                                  type="button"
                                  className="ex-pill-btn"
                                  style={{ minHeight: '26px', fontSize: '9.5px', padding: '0 9px' }}
                                  onClick={() => setExpandedTableId(isExpanded ? null : msg.id)}
                                >
                                  <ExpandOutIcon size={11} />
                                  <span>{isExpanded ? 'Less' : 'Expand'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="ex-pill-btn"
                                  style={{ minHeight: '26px', fontSize: '9.5px', padding: '0 9px', color: '#000080' }}
                                  onClick={() => {
                                    setFullscreenFilter('');
                                    setFullscreenSort(null);
                                    setFullscreenTable({
                                      ...(res as ExecutionSuccess),
                                      columns: displayedGrid.columns,
                                      rows: displayedGrid.rows,
                                      rowCount: displayedGrid.rowCount,
                                    });
                                  }}
                                >
                                  <FullscreenExpandIcon size={11} color="#000080" />
                                  <span>Full</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {msg.text && <div style={{ fontSize: '11.5px', color: '#1e293b', lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{msg.text}</div>}

                        {/* Multi-Statement Sub-Tabs */}
                        {subResults && (
                          <div style={{ display: 'flex', gap: '5px', overflowX: 'auto', paddingBottom: '2px' }}>
                            {subResults.map((sr, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                className={activeSubIdx === sIdx ? 'ex-pill-primary' : 'ex-pill-btn'}
                                onClick={() => setActiveSubResultTab((prev) => ({ ...prev, [msg.id]: sIdx }))}
                                style={{ minHeight: '26px', fontSize: '9.5px', padding: '0 10px' }}
                              >
                                Result {sIdx + 1} · {sr.rowCount}
                              </button>
                            ))}
                          </div>
                        )}

                        {displayedGrid && displayedGrid.columns?.length > 0 && (
                          <div
                            className="win95-sunken ex-scroll-fade-x"
                            style={{
                              width: '100%',
                              borderRadius: '10px',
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
                                  <th style={{ border: '1px solid #808080', padding: '3px 6px', textAlign: 'center', fontWeight: 'bold', color: '#475569', fontSize: '9.5px' }}>
                                    #
                                  </th>
                                  {displayedGrid.columns.map((col, cIdx) => (
                                    <th key={cIdx} style={{ border: '1px solid #808080', padding: '3px 7px', textAlign: 'left', fontWeight: 'bold', color: '#000', fontSize: '10px' }}>
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(displayedGrid.rows || []).map((row, rIdx) => (
                                  <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 6px', textAlign: 'center', color: '#64748b', fontSize: '9.5px' }}>
                                      {rIdx + 1}
                                    </td>
                                    {displayedGrid.columns.map((colName, cIdx) => {
                                      const val = Array.isArray(row) ? row[cIdx] : undefined;
                                      const isNum = typeof val === 'number';
                                      return (
                                        <td
                                          key={cIdx}
                                          onClick={() => {
                                            if (val != null) {
                                              setCellPreview({
                                                col: colName,
                                                value: String(val),
                                                typeLabel: typeof val,
                                              });
                                            }
                                          }}
                                          style={{
                                            border: '1px solid #e2e8f0',
                                            padding: '3px 7px',
                                            textAlign: isNum ? 'right' : 'left',
                                            fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                                            color: val == null ? '#64748b' : '#0f172a',
                                            cursor: val != null ? 'pointer' : 'default',
                                          }}
                                        >
                                          {val == null ? (
                                            <span style={{ background: '#f1f5f9', padding: '1px 5px', borderRadius: '9999px', fontSize: '9px' }}>NULL</span>
                                          ) : (
                                            String(val)
                                          )}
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
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <BoltSelectIcon size={11} color="#b45309" />
                              <span>Synthesized:</span>
                              {res.inferredTables.map((tbl) => (
                                <button
                                  key={tbl}
                                  type="button"
                                  className="ex-pill-btn"
                                  style={{ minHeight: '22px', padding: '0 8px', fontSize: '9.5px', color: '#000080' }}
                                  onClick={() => handleInspectTableByName(tbl)}
                                >
                                  {tbl} ›
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              className="ex-pill-btn"
                              style={{ minHeight: '26px', fontSize: '9.5px', padding: '0 9px', color: '#5b21b6' }}
                              onClick={() => handleSend(`table for ${res.inferredTables[0]}`, 'ai')}
                            >
                              <CopilotPrismIcon size={11} color="#7c3aed" />
                              <span>Enrich</span>
                            </button>
                          </div>
                        )}

                        {displayedGrid && displayedGrid.columns?.length > 0 && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '5px' }}>
                            <button
                              type="button"
                              className="ex-pill-btn"
                              style={{ minHeight: '26px', fontSize: '9.5px', padding: '0 9px' }}
                              onClick={() => {
                                const csv = [displayedGrid.columns.join(','), ...(displayedGrid.rows || []).map((r) => (Array.isArray(r) ? r.join(',') : ''))].join('\n');
                                copyToClipboard(csv, `Copied ${displayedGrid.rowCount} CSV rows`);
                              }}
                            >
                              <CopySheetsIcon size={11} />
                              <span>Copy CSV</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Zero-State Starter Chips (Curved OG Win95 Pills with Custom Icons) */}
              {messages.length <= 1 && !activeDraft.trim() && (
                <div className="ex-flow-bubble" style={{ display: 'flex', flexDirection: 'column', gap: '7px', padding: '6px 2px' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 'bold', color: '#475569' }}>
                    Tap any starter query — missing tables synthesize automatically:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {STARTER_CHIPS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        className="ex-pill-btn"
                        onClick={() => handleSend(chip.sql, 'sql')}
                        style={{ minHeight: '38px', padding: '0 12px', fontSize: '11px', color: '#000080' }}
                      >
                        {chip.kind === 'select' && <TablesArtifactIcon size={13} color="#000080" />}
                        {chip.kind === 'join' && <SyncOrbitIcon size={13} color="#1084d0" />}
                        {chip.kind === 'group' && <ChartBarsIcon size={13} color="#15803d" />}
                        {chip.kind === 'niche' && <CopilotPrismIcon size={13} color="#7c3aed" />}
                        <span>{chip.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(isLoading || isAiLoading) && (
                <div style={{ display: 'flex', justifyContent: 'flex-start', width: '100%' }}>
                  <AiThinkingArtifact mode={isAiLoading ? 'ai' : 'sql'} dialect={dialect} />
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Floating Scroll-to-Bottom Pill when reading older results */}
            {showScrollBottom && (
              <button
                type="button"
                className="ex-flow-press ex-glass-pill"
                onClick={() => {
                  chatScrollContainerRef.current?.scrollTo({
                    top: chatScrollContainerRef.current.scrollHeight,
                    behavior: 'smooth',
                  });
                }}
                style={{
                  position: 'absolute',
                  right: '16px',
                  bottom: '74px',
                  width: '36px',
                  height: '36px',
                  borderRadius: '9999px',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  zIndex: 40,
                }}
                title="Jump to latest"
              >
                <ArrowDownIcon size={16} color="#ffffff" />
              </button>
            )}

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

              {composerMode === 'sql' && !activeDraft.trim() && recentQueries.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'flex-start', padding: '0 2px' }}>
                  <button
                    type="button"
                    className="ex-pill-btn"
                    style={{ minHeight: '24px', fontSize: '10px', padding: '0 9px', color: '#000080' }}
                    onClick={() => handleInsertSqlIntoComposer(recentQueries[0])}
                  >
                    <RerunCycleIcon size={11} color="#000080" />
                    <span>Last Query</span>
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', width: '100%' }}>
                {/* Draggable Liquid-Glass [ SQL | AI ] Pill Switcher */}
                <div
                  ref={composerPillDrag.trackRef}
                  {...composerPillDrag.trackHandlers}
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
                    minWidth: '104px',
                    boxSizing: 'border-box',
                    touchAction: 'pan-y',
                    userSelect: 'none',
                    cursor: composerPillDrag.isDragging ? 'grabbing' : 'pointer',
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
                      transform: composerPillDrag.pillTransform,
                      transition: composerPillDrag.isDragging ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
                      pointerEvents: 'none',
                      zIndex: 0,
                    }}
                  />
                  <button
                    type="button"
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
                      cursor: composerPillDrag.isDragging ? 'grabbing' : 'pointer',
                      background: 'transparent',
                      color: composerPillDrag.visualIndex === 0 ? '#ffffff' : '#1f2937',
                      transition: 'color 180ms ease',
                      WebkitTapHighlightColor: 'transparent',
                    }}
                  >
                    SQL
                  </button>
                  <button
                    type="button"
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
                      cursor: composerPillDrag.isDragging ? 'grabbing' : 'pointer',
                      background: 'transparent',
                      color: composerPillDrag.visualIndex === 1 ? '#ffffff' : '#1f2937',
                      transition: 'color 180ms ease',
                      WebkitTapHighlightColor: 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '3px',
                    }}
                  >
                    <CopilotPrismIcon size={11} color={composerPillDrag.visualIndex === 1 ? '#e0f2fe' : '#7c3aed'} />
                    <span>AI</span>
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
                  placeholder={composerMode === 'sql' ? 'Write SQL query...' : 'Ask Gemini AI (e.g. "table for beehive_colonies")'}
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
                      className="ex-pill-btn"
                      onClick={() => handleSend(selectedText, 'sql')}
                      style={{ minHeight: '34px', padding: '0 10px', color: '#b45309' }}
                      title="Run Selected SQL"
                    >
                      <BoltSelectIcon size={13} color="#b45309" />
                    </button>
                  )}

                  {showStopButton ? (
                    <button
                      type="button"
                      className="ex-flow-press"
                      onClick={onCancelQuery}
                      style={{
                        color: '#ffffff',
                        backgroundColor: '#b91c1c',
                        borderRadius: '9999px',
                        borderTop: '2px solid #fca5a5',
                        borderLeft: '2px solid #fca5a5',
                        borderBottom: '2px solid #7f1d1d',
                        borderRight: '2px solid #7f1d1d',
                        minWidth: '44px',
                        minHeight: '40px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                      title="Stop Execution"
                    >
                      <StopBlockIcon size={13} color="#ffffff" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ex-flow-press"
                      onClick={() => handleSend()}
                      disabled={!activeDraft.trim() || isAiLoading || isLoading}
                      style={{
                        color: activeDraft.trim() ? '#ffffff' : '#64748b',
                        background: activeDraft.trim() ? 'linear-gradient(135deg, #000080 0%, #1084d0 100%)' : '#d4d0c8',
                        borderRadius: '9999px',
                        borderTop: activeDraft.trim() ? '2px solid #93c5fd' : '2px solid #ffffff',
                        borderLeft: activeDraft.trim() ? '2px solid #93c5fd' : '2px solid #ffffff',
                        borderBottom: activeDraft.trim() ? '2px solid #000048' : '2px solid #808080',
                        borderRight: activeDraft.trim() ? '2px solid #000048' : '2px solid #808080',
                        minWidth: '44px',
                        minHeight: '40px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: activeDraft.trim() ? 'pointer' : 'default',
                      }}
                      title={composerMode === 'ai' ? 'Ask Copilot AI' : 'Run SQL'}
                    >
                      {composerMode === 'ai' ? (
                        <CopilotPrismIcon size={16} color={activeDraft.trim() ? '#ffffff' : '#64748b'} />
                      ) : (
                        <RunTriangleIcon size={14} color={activeDraft.trim() ? '#ffffff' : '#64748b'} />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 2: SEARCHABLE LIVE TABLES CATALOG (OG Win95 Curved Style) ── */}
        {activeTab === 'tables' && (
          <div
            key="tab-tables"
            className="ex-flow-stage"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              padding: '56px 10px 14px 10px',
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
                className="ex-pill-btn"
                onClick={() => {
                  refreshWorkerCatalog();
                  showToast('Catalog synced');
                }}
                style={{ minHeight: '32px', padding: '0 11px', fontSize: '11px' }}
              >
                <SyncOrbitIcon size={12} color="#000080" />
                <span>Sync</span>
              </button>
            </div>

            {catalogTables.length > 0 && (
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div
                  style={{
                    flex: '1 1 160px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    backgroundColor: '#ffffff',
                    borderRadius: '9999px',
                    padding: '0 10px',
                    minHeight: '34px',
                    borderTop: '2px solid #808080',
                    borderLeft: '2px solid #808080',
                    borderBottom: '2px solid #ffffff',
                    borderRight: '2px solid #ffffff',
                  }}
                >
                  <SearchLensIcon size={13} color="#64748b" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Filter tables or columns..."
                    style={{ border: 'none', outline: 'none', width: '100%', fontSize: '12px', background: 'transparent', color: '#0f172a' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {(['all', 'user', 'auto'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={tableFilter === f ? 'ex-pill-primary' : 'ex-pill-btn'}
                      onClick={() => setTableFilter(f)}
                      style={{ minHeight: '30px', padding: '0 9px', fontSize: '10px', textTransform: 'capitalize' }}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {catalogTables.length === 0 ? (
              <div
                style={{
                  padding: '18px',
                  textAlign: 'center',
                  fontSize: '12px',
                  color: '#111827',
                  backgroundColor: '#c0c0c0',
                  borderRadius: '18px',
                  borderTop: '2px solid #ffffff',
                  borderLeft: '2px solid #ffffff',
                  borderBottom: '2px solid #808080',
                  borderRight: '2px solid #808080',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  alignItems: 'center',
                }}
              >
                <span>No tables materialized yet. Tap any domain below to synthesize instantly:</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center' }}>
                  {['beehive_colonies', 'espresso_shots', 'exoplanet_transits', 'customers'].map((demo) => (
                    <button
                      key={demo}
                      type="button"
                      className="ex-pill-btn"
                      style={{ minHeight: '32px', color: '#000080' }}
                      onClick={() => {
                        setActiveTab('chat');
                        handleSend(`SELECT * FROM ${demo} LIMIT 15;`, 'sql');
                      }}
                    >
                      <RunTriangleIcon size={10} color="#15803d" />
                      <span>{demo}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : filteredCatalogTables.length === 0 ? (
              <div style={{ padding: '14px', textAlign: 'center', fontSize: '11.5px', color: '#ffffff', fontWeight: 600 }}>
                No tables match &ldquo;{tableSearch}&rdquo;.
              </div>
            ) : (
              filteredCatalogTables.map((t) => (
                <div
                  key={t.tableName}
                  className="ex-flow-press"
                  onClick={() => setInspectedTable(t)}
                  style={{
                    padding: '10px 12px',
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
                    gap: '8px',
                    minHeight: '52px',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <TablesArtifactIcon size={14} color="#000080" />
                      <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#000080' }}>{t.tableName}</span>
                      <span style={{ fontSize: '9px', padding: '1px 7px', borderRadius: '9999px', backgroundColor: '#ece9d8', border: '1px solid #808080', color: '#111827', fontWeight: 700 }}>
                        {t.source || 'inferred'}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: '#374151' }}>
                      {t.rowCount} rows · {t.columns.length} cols
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                    <button
                      type="button"
                      className="ex-pill-primary"
                      style={{ minHeight: '30px', width: '30px', padding: 0 }}
                      title={`Run SELECT * FROM ${t.tableName}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTab('chat');
                        handleSend(`SELECT * FROM "${t.tableName.replace(/"/g, '""')}" LIMIT 25;`, 'sql');
                      }}
                    >
                      <RunTriangleIcon size={11} color="#ffffff" />
                    </button>
                    <span style={{ fontSize: '11.5px', color: '#000080', fontWeight: 'bold' }}>Inspect ›</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ── TAB 3: PERSONAL GEMINI API KEY ── */}
        {activeTab === 'apikey' && (
          <MobileMoreTab onKeyUpdated={() => setQuotaTick((t) => t + 1)} />
        )}
      </div>

      {/* ── One-time Dismissible Draggable-Pill Coachmark ── */}
      {!coachDismissed && !isKeyboardOpen && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            padding: '0 10px 2px 10px',
            backgroundColor: '#008080',
          }}
        >
          <button
            type="button"
            className="ex-pill-btn"
            onClick={() => {
              setCoachDismissed(true);
              if (typeof window !== 'undefined') localStorage.setItem('exnihilo_pill_coach_dismissed', 'true');
            }}
            style={{ minHeight: '22px', fontSize: '9.5px', padding: '0 10px', backgroundColor: '#ece9d8', color: '#000080' }}
          >
            <span>Tip: Slide tabs or [SQL | AI] pill to switch · Tap to dismiss</span>
          </button>
        </div>
      )}

      {/* ── Fixed Bottom Tab Bar (Hidden gracefully when soft keyboard opens) ── */}
      <MobileTabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        tableCount={catalogTables.length}
        hidden={isKeyboardOpen}
        onTabSnap={() => triggerHaptic(6)}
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
          showToast(`Dropped ${tbl}`);
        }}
        onCopyNotice={(lbl) => showToast(lbl)}
      />

      {/* ── Fullscreen Data Sheet (Filter, Sort, CSV/JSON Export, Tap Cell) ── */}
      <ResponsiveSheet
        isOpen={Boolean(fullscreenTable)}
        onClose={() => setFullscreenTable(null)}
        title="Fullscreen Data Sheet"
        subtitle={
          fullscreenTable
            ? `${processedFullscreenRows.length}/${fullscreenTable.rowCount} rows · ${fullscreenTable.columns.length} cols`
            : undefined
        }
        footer={
          fullscreenTable && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '10px', color: '#475569' }}>
                {fullscreenTable.executionTimeMs.toFixed(0)}ms · Tap any cell to read
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ minHeight: '34px', padding: '0 11px', fontSize: '10.5px' }}
                  onClick={() => {
                    const csv = [
                      fullscreenTable.columns.join(','),
                      ...processedFullscreenRows.map((r) => (Array.isArray(r) ? r.join(',') : '')),
                    ].join('\n');
                    copyToClipboard(csv, `Copied ${processedFullscreenRows.length} CSV rows`);
                  }}
                >
                  <CopySheetsIcon size={12} />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ minHeight: '34px', padding: '0 11px', fontSize: '10.5px', color: '#000080' }}
                  onClick={() => {
                    const json = JSON.stringify(
                      processedFullscreenRows.map((r) =>
                        Object.fromEntries(fullscreenTable.columns.map((c, idx) => [c, Array.isArray(r) ? r[idx] : null]))
                      ),
                      null,
                      2
                    );
                    copyToClipboard(json, `Copied ${processedFullscreenRows.length} JSON objects`);
                  }}
                >
                  <JsonBracesIcon size={12} color="#000080" />
                  <span>JSON</span>
                </button>
              </div>
            </div>
          )
        }
      >
        {fullscreenTable && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: '#ffffff',
                borderRadius: '9999px',
                padding: '0 10px',
                minHeight: '34px',
                borderTop: '2px solid #808080',
                borderLeft: '2px solid #808080',
                borderBottom: '2px solid #ffffff',
                borderRight: '2px solid #ffffff',
              }}
            >
              <SearchLensIcon size={13} color="#64748b" />
              <input
                type="text"
                value={fullscreenFilter}
                onChange={(e) => setFullscreenFilter(e.target.value)}
                placeholder="Filter rows..."
                style={{ border: 'none', outline: 'none', width: '100%', fontSize: '12px', background: 'transparent', color: '#0f172a' }}
              />
            </div>

            <div className="win95-sunken ex-scroll-fade-x" style={{ backgroundColor: '#fff', borderRadius: '10px', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'Consolas, monospace', whiteSpace: 'nowrap' }}>
                <thead style={{ position: 'sticky', top: 0, backgroundColor: '#d4d0c8' }}>
                  <tr>
                    <th style={{ border: '1px solid #808080', padding: '4px 6px', textAlign: 'center', color: '#475569', fontSize: '9.5px' }}>#</th>
                    {fullscreenTable.columns.map((col, cIdx) => {
                      const activeSort = fullscreenSort?.colIdx === cIdx ? fullscreenSort.dir : null;
                      return (
                        <th
                          key={cIdx}
                          onClick={() =>
                            setFullscreenSort((prev) =>
                              prev && prev.colIdx === cIdx
                                ? prev.dir === 'asc'
                                  ? { colIdx: cIdx, dir: 'desc' }
                                  : null
                                : { colIdx: cIdx, dir: 'asc' }
                            )
                          }
                          style={{ border: '1px solid #808080', padding: '4px 8px', textAlign: 'left', color: '#000', cursor: 'pointer', userSelect: 'none' }}
                        >
                          {col} {activeSort === 'asc' ? '▲' : activeSort === 'desc' ? '▼' : ''}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {processedFullscreenRows.map((row, rIdx) => (
                    <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ border: '1px solid #e2e8f0', padding: '3px 6px', textAlign: 'center', color: '#64748b', fontSize: '9.5px' }}>
                        {rIdx + 1}
                      </td>
                      {fullscreenTable.columns.map((colName, cIdx) => {
                        const val = Array.isArray(row) ? row[cIdx] : undefined;
                        const isNum = typeof val === 'number';
                        return (
                          <td
                            key={cIdx}
                            onClick={() => {
                              if (val != null) {
                                setCellPreview({ col: colName, value: String(val), typeLabel: typeof val });
                              }
                            }}
                            style={{
                              border: '1px solid #e2e8f0',
                              padding: '3px 8px',
                              textAlign: isNum ? 'right' : 'left',
                              fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                              color: val == null ? '#64748b' : '#0f172a',
                              cursor: val != null ? 'pointer' : 'default',
                            }}
                          >
                            {val == null ? (
                              <span style={{ background: '#f1f5f9', padding: '1px 5px', borderRadius: '9999px', fontSize: '9px' }}>NULL</span>
                            ) : (
                              String(val)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </ResponsiveSheet>

      {/* ── Tap-Any-Cell Full Reader Modal Overlay ── */}
      {cellPreview && (
        <div
          className="ex-flow-backdrop"
          onClick={() => setCellPreview(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            backgroundColor: 'rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
        >
          <div
            className="ex-flow-bubble"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(360px, 100%)',
              backgroundColor: 'rgba(192, 192, 192, 0.96)',
              borderRadius: '18px',
              borderTop: '2px solid #ffffff',
              borderLeft: '2px solid #ffffff',
              borderBottom: '2px solid #808080',
              borderRight: '2px solid #808080',
              boxShadow: '0 18px 44px rgba(0, 0, 0, 0.42)',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#000080', fontFamily: 'Consolas, monospace' }}>
                  {cellPreview.col}
                </span>
                <span style={{ fontSize: '9px', background: '#dbeafe', color: '#1e40af', padding: '1px 6px', borderRadius: '9999px', fontWeight: 700 }}>
                  {cellPreview.typeLabel}
                </span>
              </div>
              <button
                type="button"
                className="ex-pill-btn"
                style={{ minHeight: '26px', padding: '0 8px', fontSize: '10px' }}
                onClick={() => setCellPreview(null)}
              >
                Close
              </button>
            </div>
            <div
              className="win95-sunken"
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '10px',
                fontFamily: 'Consolas, monospace',
                fontSize: '12px',
                color: '#0f172a',
                maxHeight: '220px',
                overflowY: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {cellPreview.value}
            </div>
            <button
              type="button"
              className="ex-pill-primary"
              onClick={() => {
                copyToClipboard(cellPreview.value, 'Copied cell value');
                setCellPreview(null);
              }}
              style={{ width: '100%', minHeight: '38px' }}
            >
              <CopySheetsIcon size={13} color="#ffffff" />
              <span>Copy Value</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
