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

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { flushSync } from 'react-dom';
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
import { callCopilotWithTransport } from '../../utils/copilotClientTransport';
import { sqlWorkerClient } from '../../engine/worker/SQLWorkerClient';
import { useMessageAudio } from '../../hooks/useMessageAudio';
import { useCatalog } from '../../hooks/useCatalog';
import { useFlowyPillDrag } from '../../hooks/useFlowyPillDrag';
import { useExtensionsStore } from '../../extensions/useExtensionsStore';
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
import { DEFAULT_STUDIO_SQL } from '../../utils/workbenchStorage';
import {
  MobileLiveCanvas,
  loadMobileSceneMode,
  saveMobileSceneMode,
  type MobileLiveCanvasHandle,
  type MobileSceneMode,
} from './MobileLiveCanvas';
import { DebuggingDuckOverlay } from '../Studio/cdo/DebuggingDuckOverlay';
import { DuckAvatar } from '../Studio/cdo/DuckAvatar';
import { subscribeCdoFindings } from '../../engine/cdo/cdoBus';
import type { CdoFixAction } from '../../engine/cdo/cdoTypes';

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

const shortDialectLabel = (d: Dialect): string => {
  if (d === 'PostgreSQL') return 'PG';
  if (d === 'MySQL') return 'MySQL';
  if (d === 'SQLite') return 'SQLite';
  return 'T-SQL';
};

const renderHighlightedSql = (sql: string, _darkSurface?: boolean) =>
  tokenizeSql(sql).map((tk, i) => {
    let color = 'var(--m-ink)';
    if (tk.kind === 'keyword') color = 'var(--m-kw)';
    else if (tk.kind === 'string') color = 'var(--m-str)';
    else if (tk.kind === 'number') color = 'var(--m-num)';
    else if (tk.kind === 'operator') color = 'var(--m-op)';
    else if (tk.kind === 'comment') color = 'var(--m-ink-3)';
    return (
      <span key={i} style={{ color, fontWeight: tk.kind === 'keyword' ? 550 : 400 }}>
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
  const extStore = useExtensionsStore();
  const mobileTheme = extStore.effectiveTheme.scheme;
  const cdoInstalled = extStore.isEnabled('exnihilo.cdo-duck');
  const [cdoOpen, setCdoOpen] = useState(false);
  const [cdoCount, setCdoCount] = useState(0);
  const [cdoCrit, setCdoCrit] = useState(0);
  const [cdoExecError, setCdoExecError] = useState<string | null>(null);
  const [cdoNudge, setCdoNudge] = useState<{ title: string; count: number } | null>(null);
  const [cdoHopping, setCdoHopping] = useState(false);
  const cdoNudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cdoHopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCdoCritIdRef = useRef<string | null>(null);
  const cdoOpenRef = useRef(false);

  useEffect(() => {
    cdoOpenRef.current = cdoOpen;
    if (cdoOpen) setCdoNudge(null);
  }, [cdoOpen]);

  useEffect(() => {
    return subscribeCdoFindings((list) => {
      const crits = list.filter((f) => f.severity === 'critical');
      const warnCount = list.filter((f) => f.severity === 'warn').length;
      setCdoCrit(crits.length);
      setCdoCount(crits.length + warnCount);

      const topCrit = crits[0];
      if (!topCrit) {
        lastCdoCritIdRef.current = null;
        setCdoNudge(null);
        return;
      }
      if (topCrit.id !== lastCdoCritIdRef.current) {
        lastCdoCritIdRef.current = topCrit.id;
        // One-shot attention hop on header duck icon
        setCdoHopping(true);
        if (cdoHopTimerRef.current) clearTimeout(cdoHopTimerRef.current);
        cdoHopTimerRef.current = setTimeout(() => setCdoHopping(false), 520);
        // Surface compact interactive popup only when inspector is closed
        if (!cdoOpenRef.current) {
          setCdoNudge({ title: topCrit.title, count: crits.length + warnCount });
          if (cdoNudgeTimerRef.current) clearTimeout(cdoNudgeTimerRef.current);
          cdoNudgeTimerRef.current = setTimeout(() => setCdoNudge(null), 4600);
        }
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (cdoNudgeTimerRef.current) clearTimeout(cdoNudgeTimerRef.current);
      if (cdoHopTimerRef.current) clearTimeout(cdoHopTimerRef.current);
    };
  }, []);
  const toggleMobileTheme = () => {
    triggerHaptic(5);
    extStore.setActiveThemeId(
      mobileTheme === 'dark' ? 'exnihilo.theme-clean-light' : 'exnihilo.theme-calm-dark'
    );
  };
  const [expandedCatalogTable, setExpandedCatalogTable] = useState<string | null>(null);
  const [armedDeleteTable, setArmedDeleteTable] = useState<string | null>(null);

  useEffect(() => {
    if (!armedDeleteTable) return;
    const t = setTimeout(() => setArmedDeleteTable(null), 3200);
    return () => clearTimeout(t);
  }, [armedDeleteTable]);

  useEffect(() => {
    document.documentElement.setAttribute('data-studio-theme', mobileTheme);
    return () => { document.documentElement.removeAttribute('data-studio-theme'); };
  }, [mobileTheme]);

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
  const [showLaunchpad, setShowLaunchpad] = useState<boolean>(true);
  const [ufoBeamOn, setUfoBeamOn] = useState<boolean>(false);
  const [sceneMode, setSceneMode] = useState<MobileSceneMode>(() => loadMobileSceneMode());
  const [sqlPulseNonce, setSqlPulseNonce] = useState(0);
  const liveCanvasRef = useRef<MobileLiveCanvasHandle>(null);
  const [composerMode, setComposerMode] = useState<'sql' | 'ai'>('sql');
  const [sqlDraft, setSqlDraft] = useState('SELECT * FROM flights LIMIT 5;');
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
      setCdoExecError(null);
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
      setCdoExecError(activeError.message || activeError.rawMessage || 'SQL Execution failed.');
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

      const { status, data } = await callCopilotWithTransport(
        {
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
        },
        { signal: controller.signal }
      );

      // Hard auth / quota rejection — never fall back to local dummy parser when key is rejected or shared quota exhausted
      if (status === 401 || data?.invalidUserKey) {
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

      if (status === 429 || data?.error === 'SHARED_QUOTA_EXCEEDED') {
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

  const switchLaunchpad = useCallback((nextShow: boolean) => {
    if (nextShow) {
      // Keep the Launchpad composer warm & immediately runnable with a crisp starter query
      setSqlDraft((prev) => (prev.trim() ? prev : 'SELECT * FROM flights LIMIT 5;'));
    }
    if (typeof document !== 'undefined') {
      const docWithVt = document as Document & { startViewTransition?: (cb: () => void) => unknown };
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (docWithVt.startViewTransition && !reduced) {
        try {
          docWithVt.startViewTransition(() => {
            flushSync(() => {
              setShowLaunchpad(nextShow);
            });
          });
          return;
        } catch {
          // Graceful fallback if a view transition is interrupted
        }
      }
    }
    setShowLaunchpad(nextShow);
  }, []);

  const handleSend = async (forcedInput?: string, forcedMode?: 'sql' | 'ai') => {
    const modeToUse = forcedMode || composerMode;
    const raw = (forcedInput !== undefined ? forcedInput : modeToUse === 'sql' ? sqlDraft : aiDraft).trim();
    if (!raw) return;

    playSendSound();
    if (showLaunchpad) switchLaunchpad(false);
    setActiveTab('chat');
    setSqlPulseNonce((n) => n + 1);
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
    setCdoExecError(null);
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
    if (showLaunchpad) switchLaunchpad(false);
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
    cdoOpen ||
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
    if (cdoOpen) {
      setCdoOpen(false);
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

  const handleCdoFix = (action: CdoFixAction) => {
    if (action.kind === 'rewrite_sql') {
      setCdoOpen(false);
      setCdoExecError(null);
      setActiveTab('chat');
      setComposerMode('sql');
      setSqlDraft(action.nextSql);
      showToast('Applied CDO fix');
    } else if (action.kind === 'open_copilot') {
      setCdoOpen(false);
      setActiveTab('chat');
      setComposerMode('ai');
      setAiDraft(action.prompt);
      setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 40);
    } else if (action.kind === 'copy_text') {
      copyToClipboard(action.text);
    } else if (action.kind === 'jump_line') {
      setCdoOpen(false);
      setActiveTab('chat');
      showToast(`Check line ${action.line}${action.col ? `, col ${action.col}` : ''}`);
    } else {
      setCdoOpen(false);
      showToast('Available in Desktop Studio');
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
      className="ex-m-shell"
      data-studio-theme={mobileTheme}
      style={{
        position: 'fixed',
        top: `${viewportOffsetTop}px`,
        left: 0,
        right: 0,
        height: viewportHeight ? `${viewportHeight}px` : 'var(--app-vvh, 100dvh)',
        width: '100vw',
        background: 'var(--m-bg)',
        color: 'var(--m-ink)',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {/* ── Main Content Stage Above Floating Pill Nav ── */}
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
        {/* Living Observatory 2D Canvas Backdrop (Night + Day pair, active on Chat & Launchpad) */}
        {activeTab === 'chat' && (
          <MobileLiveCanvas
            ref={liveCanvasRef}
            theme={mobileTheme}
            mode={sceneMode}
            pulseNonce={sqlPulseNonce}
          />
        )}

        {/* Top-level interactive UFO tractor beam toggle (lifts "schema" toward the saucer!) */}
        {activeTab === 'chat' && showLaunchpad && (
          <button
            type="button"
            className={`ex-obs-ufo ${sceneMode === 'quiet' ? 'is-quiet' : ''} ${ufoBeamOn ? 'is-beam-on' : ''} ${mobileTheme === 'light' ? 'is-light' : ''}`.trim()}
            onClick={() => {
              triggerHaptic(7);
              setUfoBeamOn((prev) => !prev);
            }}
            aria-pressed={ufoBeamOn}
            aria-label={ufoBeamOn ? 'Turn off UFO tractor beam' : 'Turn on UFO tractor beam'}
            title={ufoBeamOn ? 'Tap UFO to release schema' : 'Tap UFO to abduct schema'}
            data-testid="mobile-ufo-toggle"
          >
            <span className="ex-obs-beam" aria-hidden="true">
              <span className="ex-obs-mote m1" />
              <span className="ex-obs-mote m2" />
              <span className="ex-obs-mote m3" />
              <span className="ex-obs-mote m4" />
            </span>
            <span className="ex-obs-spark s1" aria-hidden="true" />
            <span className="ex-obs-spark s2" aria-hidden="true" />
            <span className="ex-obs-spark s3" aria-hidden="true" />
            <img
              src="/mobile/ufo-sprite.webp"
              alt=""
              className="ex-obs-ufo-img"
              draggable={false}
            />
          </button>
        )}

        {/* Top-level interactive Moon (Night) <-> Sun (Dawn) toggle outside backdrop stacking context */}
        {activeTab === 'chat' && showLaunchpad && (
          <button
            type="button"
            className={`ex-obs-celestial ${mobileTheme === 'light' ? 'is-day' : 'is-night'}`}
            onClick={toggleMobileTheme}
            aria-label={mobileTheme === 'dark' ? 'Switch to daylight mode' : 'Switch to night mode'}
            title={mobileTheme === 'dark' ? 'Tap moon for Daylight' : 'Tap sun for Night'}
            data-testid="mobile-celestial-toggle"
          >
            <span className="ex-obs-moon" aria-hidden="true">
              <svg viewBox="0 0 36 36" width="32" height="32">
                <defs>
                  <radialGradient id="exMoonGrad" cx="32%" cy="35%" r="70%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="68%" stopColor="#e2e8f0" />
                    <stop offset="100%" stopColor="#94a3b8" />
                  </radialGradient>
                </defs>
                <path
                  d="M25.5 23.2A11.5 11.5 0 0 1 12.8 7.5a11.8 11.8 0 1 0 12.7 15.7Z"
                  fill="url(#exMoonGrad)"
                />
              </svg>
            </span>
            <span className="ex-obs-sun" aria-hidden="true">
              <span className="ex-obs-sun-corona" />
              <span className="ex-obs-sun-core" />
            </span>
          </button>
        )}

        {/* Subtle Ambient Top Halo (secondary tabs only) */}
        {activeTab !== 'chat' && (
          <div
            aria-hidden="true"
            className="ex-m-ambient"
            style={{ background: composerMode === 'ai' ? 'var(--m-glow-ai)' : 'var(--m-glow-blue)' }}
          />
        )}

        {/* ── Clean Top Header: Minimal Observatory Bar on Launchpad, Floating Pill elsewhere ── */}
        {activeTab === 'chat' && showLaunchpad ? (
          <header className={`ex-m-lp-topbar ${mobileTheme === 'light' ? 'is-light' : 'is-dark'}`}>
            <button
              type="button"
              className="ex-m-lp-brand"
              onClick={() => {
                setIsQuickMenuOpen(false);
                setCdoOpen(false);
                setIsDialectMenuOpen((prev) => !prev);
              }}
              aria-label="ExNihilo — Switch SQL dialect"
              title="Switch SQL dialect"
            >
              <ExNihiloLogo size={21} showText={false} />
              <span>ExNihilo</span>
            </button>
            <div className="ex-m-lp-top-actions">
              {cdoInstalled && (
                <button
                  type="button"
                  className={`ex-m-lp-icon-btn ${cdoCount > 0 ? 'is-alert' : ''} ${cdoHopping ? 'is-hop' : ''}`.trim()}
                  data-testid="mobile-cdo-toggle"
                  onClick={() => {
                    setIsDialectMenuOpen(false);
                    setIsQuickMenuOpen(false);
                    setCdoOpen((prev) => !prev);
                  }}
                  aria-label={`Chief Debugging Officer (${cdoCount} issues)`}
                  aria-pressed={cdoOpen}
                  title="Chief Debugging Officer"
                >
                  <DuckAvatar
                    mood={cdoCrit > 0 ? 'alert' : isLoading ? 'thinking' : cdoOpen ? 'calm' : 'sleeping'}
                    size={20}
                    scheme={mobileTheme}
                    strokeWidth={2.4}
                  />
                  {cdoCount > 0 && (
                    <span className={`cdo-perch-badge ${cdoCrit === 0 ? 'is-warn' : ''}`}>{cdoCount}</span>
                  )}
                </button>
              )}
              <button
                type="button"
                className="ex-m-lp-icon-btn"
                onClick={() => {
                  setIsDialectMenuOpen(false);
                  setCdoOpen(false);
                  setConfirmClearChat(false);
                  setIsQuickMenuOpen((prev) => !prev);
                }}
                aria-label="Quick Actions"
                title="Quick Actions"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
            </div>
          </header>
        ) : (
        <div
          style={{
            position: 'absolute',
            top: 'calc(8px + env(safe-area-inset-top, 0px))',
            left: '14px',
            right: '14px',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            height: '38px',
            pointerEvents: 'none',
          }}
        >
          {canGoBackInsideApp ? (
            <button
              type="button"
              className="ex-flow-press ex-m-hdr-btn"
              onClick={handleBack}
              aria-label="Back to Chat"
              title="Back to Chat"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              className="ex-flow-press ex-m-hdr-btn"
              onClick={toggleMobileTheme}
              aria-label={mobileTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={mobileTheme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {mobileTheme === 'dark' ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
                </svg>
              )}
            </button>
          )}

          <button
            type="button"
            className="ex-flow-press ex-m-hdr-pill"
            style={{ minWidth: 0, maxWidth: 'calc(100% - 130px)', overflow: 'hidden' }}
            onClick={() => {
              setIsQuickMenuOpen(false);
              setCdoOpen(false);
              setIsDialectMenuOpen((prev) => !prev);
            }}
            title="Switch SQL dialect"
          >
            <ExNihiloLogo size={16} showText={false} />
            <span>{composerMode === 'ai' ? 'Copilot' : 'ExNihilo'}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 500, color: 'var(--m-ink-3)' }}>
              <span
                style={{
                  width: '5.5px',
                  height: '5.5px',
                  borderRadius: '50%',
                  background: !isOnline ? '#f59e0b' : composerMode === 'ai' ? 'var(--m-ai)' : 'var(--m-ok)',
                }}
              />
              <span>{composerMode === 'ai' && isOnline ? 'Verified' : shortDialectLabel(dialect)}</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, pointerEvents: 'none' }}>
            {cdoInstalled && (
              <button
                type="button"
                className={`ex-flow-press ex-m-hdr-btn is-cdo ${cdoCount > 0 ? 'is-alert' : ''} ${cdoHopping ? 'is-hop' : ''}`.trim()}
                data-testid="mobile-cdo-toggle"
                onClick={() => {
                  setIsDialectMenuOpen(false);
                  setIsQuickMenuOpen(false);
                  setCdoOpen((prev) => !prev);
                }}
                aria-label={`Chief Debugging Officer (${cdoCount} issues)`}
                aria-pressed={cdoOpen}
                title="Chief Debugging Officer"
              >
                <DuckAvatar
                  mood={cdoCrit > 0 ? 'alert' : isLoading ? 'thinking' : cdoOpen ? 'calm' : 'sleeping'}
                  size={19}
                  scheme={mobileTheme}
                  strokeWidth={2.4}
                />
                {cdoCount > 0 && (
                  <span className={`cdo-perch-badge ${cdoCrit === 0 ? 'is-warn' : ''}`}>{cdoCount}</span>
                )}
              </button>
            )}
            <button
              type="button"
              className="ex-flow-press ex-m-hdr-btn"
              onClick={() => {
                setIsDialectMenuOpen(false);
                setCdoOpen(false);
                setConfirmClearChat(false);
                setIsQuickMenuOpen((prev) => !prev);
              }}
              aria-label="Quick Actions"
              title="Quick Actions"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                <circle cx="12" cy="5.5" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="12" cy="18.5" r="1.1" fill="currentColor" stroke="none" />
              </svg>
            </button>
          </div>
        </div>
        )}

        {/* Compact Animated CDO Error Popup (auto-dismisses; tap to open Inspector) */}
        {cdoInstalled && (
          <div
            role="status"
            aria-live="polite"
            className={`cdo-m-toast ${mobileTheme === 'light' ? 'is-light' : ''} ${cdoNudge && !cdoOpen && !isQuickMenuOpen && !isDialectMenuOpen && !toastText ? 'is-visible' : ''}`.trim()}
            data-testid="mobile-cdo-popup"
          >
            <button
              type="button"
              className="cdo-m-toast-main"
              onClick={() => {
                if (cdoNudgeTimerRef.current) clearTimeout(cdoNudgeTimerRef.current);
                setCdoNudge(null);
                setIsDialectMenuOpen(false);
                setIsQuickMenuOpen(false);
                triggerHaptic(8);
                setCdoOpen(true);
              }}
            >
              <DuckAvatar mood="alert" size={24} scheme={mobileTheme} strokeWidth={2.4} />
              <span className="cdo-m-toast-body">
                <span className="cdo-m-toast-title">{cdoNudge?.title ?? ''}</span>
                <span className="cdo-m-toast-cta">
                  {cdoNudge && cdoNudge.count > 1 ? `${cdoNudge.count} issues · Tap to inspect` : 'Tap duck to fix →'}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="cdo-m-toast-close"
              aria-label="Dismiss alert"
              onClick={() => {
                if (cdoNudgeTimerRef.current) clearTimeout(cdoNudgeTimerRef.current);
                setCdoNudge(null);
              }}
            >
              ×
            </button>
          </div>
        )}

        {/* Floating Confirmation Toast */}
        {toastText && (
          <div
            className="ex-flow-popover"
            style={{
              position: 'fixed',
              top: 'calc(54px + env(safe-area-inset-top, 0px))',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 2500,
              borderRadius: '9999px',
              padding: '6px 13px',
              background: 'var(--m-elev)',
              border: '1px solid var(--m-hair-strong)',
              boxShadow: 'var(--m-shadow)',
              color: 'var(--m-ink)',
              fontSize: '11.5px',
              fontWeight: 550,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              pointerEvents: 'none',
            }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--m-ok)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
            <span>{toastText}</span>
          </div>
        )}

        {/* Top-Right Quick Actions Popover */}
        {isQuickMenuOpen && (
          <>
            <div
              className="ex-flow-backdrop"
              style={{ position: 'fixed', inset: 0, zIndex: 1998, backgroundColor: 'rgba(0,0,0,0.28)' }}
              onClick={() => setIsQuickMenuOpen(false)}
            />
            <div
              className="ex-flow-bubble"
              style={{
                position: 'fixed',
                top: 'calc(54px + env(safe-area-inset-top, 0px))',
                right: '14px',
                width: 'min(286px, calc(100vw - 28px))',
                background: 'var(--m-elev)',
                backdropFilter: 'blur(22px)',
                WebkitBackdropFilter: 'blur(22px)',
                borderRadius: '18px',
                border: '1px solid var(--m-hair-strong)',
                boxShadow: 'var(--m-shadow)',
                padding: '10px',
                zIndex: 1999,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ flex: 1, minHeight: '34px' }}
                  onClick={() => {
                    const next: MobileSceneMode = sceneMode === 'live' ? 'quiet' : 'live';
                    setSceneMode(next);
                    saveMobileSceneMode(next);
                    showToast(next === 'live' ? 'Live Observatory ON' : 'Quiet Focus ON');
                  }}
                >
                  <span>{sceneMode === 'live' ? 'Live Scene' : 'Quiet Mode'}</span>
                </button>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ flex: 1, minHeight: '34px' }}
                  onClick={() => { setIsQuickMenuOpen(false); setActiveTab('tables'); }}
                >
                  <span>Tables ({catalogTables.length})</span>
                </button>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ flex: 1, minHeight: '34px' }}
                  onClick={() => {
                    toggleMute();
                    showToast(isMuted ? 'Sound ON' : 'Muted');
                  }}
                >
                  {isMuted ? <SoundMuteIcon size={13} color="var(--m-ink-3)" /> : <SoundWaveIcon size={13} color="var(--m-ink)" />}
                  <span>{isMuted ? 'Muted' : 'Sound On'}</span>
                </button>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ flex: 1, minHeight: '34px' }}
                  onClick={() => { setIsQuickMenuOpen(false); onSwitchToDesktop(); }}
                >
                  <span>Desktop UI</span>
                </button>
              </div>

              <button
                type="button"
                className={`ex-pill-danger ${confirmClearChat ? 'is-armed' : ''}`.trim()}
                style={{ width: '100%', minHeight: '34px' }}
                onClick={() => {
                  if (!confirmClearChat) { setConfirmClearChat(true); return; }
                  const fresh = WELCOME_MSG();
                  setMessages([fresh]);
                  saveChatHistory([fresh]);
                  setConfirmClearChat(false);
                  setIsQuickMenuOpen(false);
                  showToast('Chat cleared');
                }}
              >
                <TrashCanIcon size={13} />
                <span>{confirmClearChat ? 'Tap Again to Clear Chat' : 'Clear Chat History'}</span>
              </button>

              <div style={{ height: '1px', background: 'var(--m-hair)', margin: '2px 0' }} />

              <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--m-ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', paddingLeft: '4px' }}>
                Recent Queries ({recentQueries.length})
              </div>
              {recentQueries.length === 0 ? (
                <div style={{ fontSize: '11.5px', color: 'var(--m-ink-3)', padding: '6px 4px' }}>
                  No SQL queries executed yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '190px', overflowY: 'auto' }}>
                  {recentQueries.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="ex-flow-press"
                      onClick={() => { setIsQuickMenuOpen(false); handleInsertSqlIntoComposer(q); }}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: 'var(--m-bg)',
                        border: '1px solid var(--m-hair)',
                        fontFamily: 'var(--m-mono)',
                        fontSize: '10.5px',
                        color: 'var(--m-ink-2)',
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

        {/* ── TAB 1: OBSERVATORY LAUNCHPAD HERO OR FRAMED MORPH MESSAGE WORKBENCH ── */}
        {activeTab === 'chat' && showLaunchpad && (
          <section
            key="tab-launchpad"
            className={`ex-m-launchpad ${mobileTheme === 'light' ? 'is-light' : 'is-dark'}`}
            data-testid="mobile-launchpad"
            aria-label="ExNihilo SQL launchpad"
            onPointerMove={(e) => liveCanvasRef.current?.handleScenePointerMove(e.clientX, e.clientY)}
            onPointerLeave={() => liveCanvasRef.current?.handleScenePointerLeave()}
            onPointerDown={(e) => {
              const target = e.target as HTMLElement | null;
              if (target?.closest('button, a, input, textarea, [data-scene-ignore]')) return;
              liveCanvasRef.current?.handleSceneTap(e.clientX, e.clientY);
            }}
          >
            <div className="ex-m-lp-inner">
              <div className="ex-m-lp-hero" data-scene-ignore="true">
                <h1>
                  Zero-
                  <span
                    className={`ex-m-lp-schema ${ufoBeamOn ? 'is-abducted' : ''}`}
                    aria-label="schema"
                  >
                    {'schema'.split('').map((ch, i) => (
                      <span key={ch} className={`ex-m-lp-ch ch-${i}`} aria-hidden="true">
                        {ch}
                      </span>
                    ))}
                  </span>{' '}
                  SQL.
                </h1>
                <p>
                  Type any query.{' '}
                  <span className="ex-m-lp-under-wrap">
                    Real tables synthesize locally.
                    <span className="ex-m-lp-glow-line" aria-hidden="true" />
                  </span>
                </p>
              </div>

              <form
                className={`ex-m-lp-composer ${composerMode === 'ai' ? 'is-ai' : ''}`}
                data-scene-ignore="true"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
              >
                <textarea
                  id="ex-m-lp-composer-input"
                  name="sql-prompt"
                  ref={textareaRef}
                  value={activeDraft}
                  onChange={(e) => {
                    setActiveDraft(e.target.value);
                    if (composerMode === 'sql') setCdoExecError(null);
                  }}
                  onFocus={() => { if (typeof window !== 'undefined') window.scrollTo(0, 0); }}
                  placeholder={composerMode === 'sql' ? 'SELECT * FROM flights LIMIT 5;' : 'Ask Copilot anything about your data…'}
                  rows={2}
                  aria-label={composerMode === 'sql' ? 'SQL query composer' : 'Copilot prompt composer'}
                  className={composerMode === 'sql' ? 'is-sql' : ''}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                />
                <div className="ex-m-lp-cfoot">
                  <div className="ex-m-lp-cfoot-l">
                    {/* Real unmistakable sliding [ SQL | AI ] toggle */}
                    <div
                      className={`ex-m-lp-seg ${composerMode === 'ai' ? 'is-ai' : 'is-sql'}`}
                      role="group"
                      aria-label="Composer mode"
                    >
                      <span className="ex-m-lp-seg-knob" aria-hidden="true" />
                      <button
                        type="button"
                        aria-pressed={composerMode === 'sql'}
                        onClick={() => setComposerMode('sql')}
                      >
                        SQL
                      </button>
                      <button
                        type="button"
                        aria-pressed={composerMode === 'ai'}
                        onClick={() => setComposerMode('ai')}
                      >
                        AI
                      </button>
                    </div>
                    {/* Real clickable dialect picker matching its chevron */}
                    <button
                      type="button"
                      className="ex-m-lp-dialect"
                      onClick={() => setIsDialectMenuOpen((prev) => !prev)}
                      aria-label={`Switch dialect (${dialect})`}
                    >
                      <span>{shortDialectLabel(dialect)}</span>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                    <a
                      href="https://github.com/Mrityunjai-hue/exnihilo-95"
                      target="_blank"
                      rel="noreferrer"
                      className="ex-m-lp-gh"
                      aria-label="View ExNihilo on GitHub"
                      title="GitHub Repository"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                      </svg>
                    </a>
                  </div>
                  <button
                    type="submit"
                    className="ex-m-lp-send"
                    disabled={isLoading || isAiLoading || !activeDraft.trim()}
                    aria-label={composerMode === 'ai' ? 'Send prompt' : 'Run SQL query'}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 19V5" />
                      <path d="m5 12 7-7 7 7" />
                    </svg>
                  </button>
                </div>
              </form>

              <div className="ex-m-lp-pills" data-scene-ignore="true">
                <button type="button" onClick={() => void handleSend('SELECT * FROM flights LIMIT 10;', 'sql')}>
                  <svg className="ico-flights" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" />
                  </svg>
                  <span>Explore flights</span>
                </button>
                <button type="button" onClick={() => void handleSend(DEFAULT_STUDIO_SQL, 'sql')}>
                  <svg className="ico-join" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="18" cy="18" r="3" />
                    <circle cx="6" cy="6" r="3" />
                    <path d="M6 21V9a9 9 0 0 0 9 9" />
                  </svg>
                  <span>Revenue join</span>
                </button>
                <button type="button" onClick={() => { setComposerMode('ai'); setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 40); }}>
                  <svg className="ico-ai" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z" />
                  </svg>
                  <span>Ask Copilot</span>
                </button>
                <button type="button" onClick={() => { setCdoOpen(true); }}>
                  <svg className="ico-duck" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20c3.3 0 6-2.7 6-6v-2a6 6 0 1 0-12 0v2c0 3.3 2.7 6 6 6Z" />
                    <path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
                  </svg>
                  <span>Debug Duck</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'chat' && !showLaunchpad && (
          <div key="tab-chat" className={`ex-flow-stage ex-m-chat-frame ${mobileTheme === 'light' ? 'is-light' : 'is-dark'}`} data-chat="true">
            <header className="ex-m-chat-head">
              <div className="ex-m-chat-head-l">
                <span className="ex-m-chat-title">
                  {composerMode === 'ai' ? 'Copilot' : 'SQL Studio'}
                </span>
                <span className={`ex-m-live-pill ${!isOnline ? 'is-warn' : cdoExecError ? 'is-err' : ''}`}>
                  <i />
                  <span>{!isOnline ? 'Offline' : cdoExecError ? 'Error' : 'Live'}</span>
                </span>
              </div>
              <div className="ex-m-chat-head-r">
                <button
                  type="button"
                  className="ex-m-chat-dialect"
                  onClick={() => setIsDialectMenuOpen(true)}
                >
                  {shortDialectLabel(dialect)}
                </button>
                <button
                  type="button"
                  className="ex-m-chat-close"
                  onClick={() => switchLaunchpad(true)}
                  aria-label="Back to launchpad"
                  title="Back to launchpad"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </header>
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
                width: '100%',
                background: 'transparent',
                overflowY: 'auto',
                overflowX: 'hidden',
                padding: '12px 14px 12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '15px',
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
                            background: 'var(--m-user)',
                            border: '1px solid var(--m-hair)',
                            color: 'var(--m-ink)',
                            borderRadius: '20px 20px 6px 20px',
                            padding: msg.sql ? '10px 13px' : '10px 14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                            wordBreak: 'break-word',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', fontSize: '9.5px', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--m-ink-3)' }}>
                            <span>{msg.sql ? 'SQL' : 'AI'}</span>
                            <span style={{ fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{msg.timestamp}</span>
                          </div>
                          {msg.text && <div style={{ fontSize: '13px', lineHeight: 1.46, whiteSpace: 'pre-wrap', letterSpacing: '-0.005em' }}>{msg.text}</div>}
                          {msg.sql && (
                            <pre
                              style={{
                                margin: 0,
                                fontSize: '11.2px',
                                lineHeight: 1.62,
                                fontFamily: 'var(--m-mono)',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {renderHighlightedSql(msg.sql)}
                            </pre>
                          )}
                          {msg.sql && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '2px', marginTop: '2px' }}>
                              <button type="button" className="ex-m-act" onClick={() => copyToClipboard(msg.sql!, 'Copied SQL')} title="Copy SQL" aria-label="Copy SQL">
                                <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                              </button>
                              <button type="button" className="ex-m-act" onClick={() => handleInsertSqlIntoComposer(msg.sql!)} title="Edit SQL" aria-label="Edit SQL">
                                <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                              </button>
                              <button type="button" className="ex-m-act" onClick={() => handleSend(msg.sql, 'sql')} title="Re-run SQL" aria-label="Re-run SQL">
                                <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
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
                    <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', flexDirection: 'column', gap: '9px', width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', fontWeight: 600, color: 'var(--m-ink)' }}>
                          <span style={{ width: '22px', height: '22px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, rgba(124,58,237,0.22), rgba(59,130,246,0.22))', border: '1px solid rgba(167,139,250,0.34)' }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--m-ai)" strokeWidth="2"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></svg>
                          </span>
                          <span>Gemini Copilot</span>
                        </div>
                        {msg.verified ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2.5px 8px', borderRadius: '999px', background: 'var(--m-ok-soft)', color: 'var(--m-ok)', fontSize: '9.5px', fontWeight: 600 }}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="m5 12 4.5 4.5L19 7" /></svg>
                            <span>{msg.repaired ? 'Verified (repaired)' : 'Verified SQL'}</span>
                          </span>
                        ) : (
                          <span style={{ fontSize: '10.5px', color: 'var(--m-ink-3)' }}>{msg.timestamp}</span>
                        )}
                      </div>

                      {msg.text && (
                        <div style={{ fontSize: '12.8px', lineHeight: 1.54, color: 'var(--m-ink-2)', padding: '0 2px', whiteSpace: 'pre-wrap' }}>
                          {msg.text}
                        </div>
                      )}

                      {msg.sql && (
                        <div style={{ borderRadius: '15px', background: 'var(--m-elev)', border: '1px solid var(--m-hair)', overflow: 'hidden' }}>
                          <div style={{ height: '31px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--m-hair)', fontSize: '10px', fontWeight: 600, color: 'var(--m-ink-3)', letterSpacing: '0.04em' }}>
                            <span>{dialect.toUpperCase()}</span>
                            <button type="button" className="ex-m-act" style={{ height: '24px', fontSize: '10px' }} onClick={() => copyToClipboard(msg.sql!, 'Copied SQL')}>
                              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                              <span>Copy</span>
                            </button>
                          </div>
                          <pre className="ex-m-code-pad" style={{ margin: 0, fontSize: '10.9px', lineHeight: 1.62, fontFamily: 'var(--m-mono)', overflowX: 'auto', whiteSpace: 'pre-wrap', color: 'var(--m-ink)' }}>
                            {renderHighlightedSql(msg.sql)}
                          </pre>
                        </div>
                      )}

                      {msg.sql && (() => {
                        const ddlCols = extractCreateTableColumns(msg.sql);
                        if (ddlCols.length === 0) return null;
                        return (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', padding: '0 2px' }}>
                            {ddlCols.map((c) => (
                              <span key={c.name} style={{ fontFamily: 'var(--m-mono)', fontSize: '9.5px', padding: '2.5px 8px', borderRadius: '999px', background: 'var(--m-soft)', border: '1px solid var(--m-hair)', color: 'var(--m-ink-2)' }}>
                                {c.name} <span style={{ color: 'var(--m-ink-3)', marginLeft: '3px' }}>{c.type}</span>
                              </span>
                            ))}
                          </div>
                        );
                      })()}

                      {msg.sql && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px' }}>
                          <button type="button" className="ex-m-act" onClick={() => handleInsertSqlIntoComposer(msg.sql!)}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                            <span>Edit in SQL</span>
                          </button>
                          <button type="button" className="ex-pill-primary" style={{ minHeight: '28px', padding: '0 12px', fontSize: '10.8px' }} onClick={() => handleSend(msg.sql, 'sql')}>
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>
                            <span>Run Query</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                if (msg.sender === 'error') {
                  return (
                    <div key={msg.id} className="ex-flow-bubble" style={{ width: '100%' }}>
                      <div style={{ background: 'var(--m-danger-soft)', border: '1px solid rgba(248, 113, 113, 0.28)', borderRadius: '16px', padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--m-danger)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
                          <span>Query Error</span>
                          <span style={{ marginLeft: 'auto', fontSize: '10px', opacity: 0.75, fontWeight: 500 }}>{msg.timestamp}</span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--m-ink-2)', lineHeight: 1.48, fontFamily: 'var(--m-mono)', wordBreak: 'break-word' }}>{msg.error}</div>
                        <button
                          type="button"
                          className="ex-pill-btn"
                          style={{ alignSelf: 'flex-start', minHeight: '30px', color: 'var(--m-ai)', borderColor: 'rgba(167,139,250,0.3)' }}
                          onClick={() => {
                            const failedSql = msg.sql || lastExecutedQueryRef.current || queryText || '';
                            const fixPrompt = `Fix this SQL error: ${msg.error}\n\nQuery:\n${failedSql}`;
                            setComposerMode('ai');
                            setAiDraft(fixPrompt);
                            handleSend(fixPrompt, 'ai');
                          }}
                        >
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></svg>
                          <span>Fix with AI</span>
                        </button>
                      </div>
                    </div>
                  );
                }

                // KERNEL RESULT BLOCK (Open Editorial + Hairline Scrollable Table)
                const res = msg.result;
                const isExpanded = expandedTableId === msg.id;
                const subResults = res?.allResults && res.allResults.length > 1 ? res.allResults : null;
                const activeSubIdx = activeSubResultTab[msg.id] || 0;
                const displayedGrid = subResults ? subResults[activeSubIdx] || subResults[0] : res;

                return (
                  <div key={msg.id} className="ex-flow-bubble" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px', gap: '6px' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', fontWeight: 600, color: 'var(--m-ink)' }}>
                        <span style={{ width: '22px', height: '22px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--m-soft)', border: '1px solid var(--m-hair)', color: 'var(--m-ink-2)' }}>
                          <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><ellipse cx="12" cy="5" rx="8" ry="2.8" /><path d="M4 5v14a8 2.8 0 0 0 16 0V5" /></svg>
                        </span>
                        <span>Kernel</span>
                        {displayedGrid && (
                          <span style={{ padding: '2px 7.5px', borderRadius: '999px', background: 'var(--m-ok-soft)', color: 'var(--m-ok)', fontSize: '9.5px', fontWeight: 600 }}>
                            {displayedGrid.rowCount} rows
                          </span>
                        )}
                      </div>
                      {res && (
                        <span style={{ fontSize: '10.5px', color: 'var(--m-ink-3)', fontVariantNumeric: 'tabular-nums' }}>
                          {res.executionTimeMs?.toFixed(0) ?? 0} ms
                        </span>
                      )}
                    </div>

                    {msg.text && (
                      <div style={{ fontSize: '12.8px', lineHeight: 1.54, color: 'var(--m-ink-2)', padding: '0 2px', whiteSpace: 'pre-wrap' }}>
                        {msg.text}
                      </div>
                    )}

                    {subResults && (
                      <div style={{ display: 'flex', gap: '5px', overflowX: 'auto', paddingBottom: '2px' }}>
                        {subResults.map((sr, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            className={activeSubIdx === sIdx ? 'ex-pill-primary' : 'ex-pill-btn'}
                            onClick={() => setActiveSubResultTab((prev) => ({ ...prev, [msg.id]: sIdx }))}
                            style={{ minHeight: '26px', fontSize: '10px', padding: '0 10px' }}
                          >
                            Result {sIdx + 1} · {sr.rowCount}
                          </button>
                        ))}
                      </div>
                    )}

                    {displayedGrid && displayedGrid.columns?.length > 0 && (
                      <div style={{ borderRadius: '16px', background: 'var(--m-elev)', border: '1px solid var(--m-hair)', overflow: 'hidden' }}>
                        <div
                          className="ex-scroll-fade-x"
                          style={{
                            width: '100%',
                            maxHeight: isExpanded ? '60vh' : '236px',
                            overflowX: 'auto',
                            overflowY: 'auto',
                            WebkitOverflowScrolling: 'touch',
                            overscrollBehavior: 'contain',
                            touchAction: 'pan-x pan-y',
                            boxSizing: 'border-box',
                          }}
                        >
                          <table style={{ minWidth: '100%', width: 'max-content', borderCollapse: 'collapse', fontSize: '11.4px', whiteSpace: 'nowrap' }}>
                            <thead style={{ position: 'sticky', top: 0, background: 'var(--m-soft)', zIndex: 1 }}>
                              <tr>
                                {displayedGrid.columns.map((col, cIdx) => {
                                  const isNumCol = (displayedGrid.rows || []).slice(0, 6).some((r) => Array.isArray(r) && typeof r[cIdx] === 'number');
                                  return (
                                    <th
                                      key={cIdx}
                                      style={{
                                        borderBottom: '1px solid var(--m-hair)',
                                        padding: '8px 11px',
                                        textAlign: isNumCol ? 'right' : 'left',
                                        fontWeight: 600,
                                        color: 'var(--m-ink-3)',
                                        fontSize: '9.5px',
                                        letterSpacing: '0.05em',
                                        textTransform: 'uppercase',
                                      }}
                                    >
                                      {col}
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {(displayedGrid.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {displayedGrid.columns.map((colName, cIdx) => {
                                    const val = Array.isArray(row) ? row[cIdx] : undefined;
                                    const isNum = typeof val === 'number';
                                    const isLastRow = rIdx === (displayedGrid.rows || []).length - 1;
                                    return (
                                      <td
                                        key={cIdx}
                                        onClick={() => {
                                          if (val != null) setCellPreview({ col: colName, value: String(val), typeLabel: typeof val });
                                        }}
                                        style={{
                                          borderBottom: isLastRow ? 'none' : '1px solid var(--m-hair)',
                                  padding: '8.5px 11px',
                                  textAlign: isNum ? 'right' : 'left',
                                  fontFamily: isNum ? 'var(--m-sans)' : cIdx === 0 ? 'var(--m-mono)' : 'var(--m-sans)',
                                  fontSize: cIdx === 0 && !isNum ? '10.6px' : '11.4px',
                                  fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                                  color: val == null ? 'var(--m-ink-3)' : cIdx === 0 && !isNum ? 'var(--m-ink-2)' : 'var(--m-ink)',
                                  cursor: val != null ? 'pointer' : 'default',
                                        }}
                                      >
                                        {val == null ? <span style={{ fontStyle: 'italic', opacity: 0.7 }}>NULL</span> : String(val)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--m-hair)', fontSize: '10px', color: 'var(--m-ink-3)' }}>
                          <span>{displayedGrid.rowCount} rows · scrollable</span>
                          <button
                            type="button"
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
                            style={{ background: 'none', border: 'none', color: 'var(--m-accent)', fontSize: '10px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                          >
                            Full sheet ›
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Quiet Icon Action Row (ChatGPT / Claude style) */}
                    {displayedGrid && displayedGrid.columns?.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px', flexWrap: 'wrap', gap: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                          <button
                            type="button"
                            className="ex-m-act"
                            onClick={() => {
                              const csv = [displayedGrid.columns.join(','), ...(displayedGrid.rows || []).map((r) => (Array.isArray(r) ? r.join(',') : ''))].join('\n');
                              copyToClipboard(csv, `Copied ${displayedGrid.rowCount} CSV rows`);
                            }}
                          >
                            <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                            <span>CSV</span>
                          </button>
                          <button type="button" className="ex-m-act" onClick={() => setExpandedTableId(isExpanded ? null : msg.id)}>
                            <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M3 17v4M9 11v10M15 7v14M21 13v8" /></svg>
                            <span>{isExpanded ? 'Less' : 'More'}</span>
                          </button>
                          <button
                            type="button"
                            className="ex-m-act"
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
                            <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
                            <span>Full</span>
                          </button>
                        </div>

                        {res && res.inferredTables && res.inferredTables.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSend(`table for ${res.inferredTables[0]}`, 'ai')}
                            style={{
                              height: '28px',
                              padding: '0 11px',
                              borderRadius: '999px',
                              border: 'none',
                              background: 'var(--m-accent-soft)',
                              color: 'var(--m-accent)',
                              fontSize: '10.5px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              cursor: 'pointer',
                            }}
                          >
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></svg>
                            <span>Enrich</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Zero-State Starter Prompt Pills */}
              {messages.length <= 1 && (
                <div className="ex-flow-bubble" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '4px 2px' }}>
                  <div style={{ fontSize: '11.5px', color: 'var(--m-ink-3)' }}>
                    Try a query — missing tables synthesize automatically
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {STARTER_CHIPS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        className="ex-pill-btn"
                        onClick={() => handleSend(chip.sql, 'sql')}
                        style={{ minHeight: '32px', padding: '0 12px', fontSize: '11px', color: 'var(--m-ink-2)' }}
                      >
                        {chip.label}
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

            {/* Subtle Scroll-to-Bottom Pill */}
            {showScrollBottom && (
              <button
                type="button"
                className="ex-flow-press ex-m-hdr-btn"
                onClick={() => chatScrollContainerRef.current?.scrollTo({ top: chatScrollContainerRef.current.scrollHeight, behavior: 'smooth' })}
                style={{
                  position: 'absolute',
                  right: '16px',
                  bottom: '104px',
                  width: '34px',
                  height: '34px',
                  background: 'var(--m-elev)',
                  border: '1px solid var(--m-hair-strong)',
                  boxShadow: 'var(--m-shadow)',
                  zIndex: 40,
                }}
                title="Jump to latest"
                aria-label="Jump to latest"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
              </button>
            )}

            {/* ── Flagship Floating Composer Capsule (ChatGPT / Claude / Gemini DNA) ── */}
            <div style={{ padding: '4px 12px 6px', flexShrink: 0, width: '100%', boxSizing: 'border-box', position: 'relative', zIndex: 2 }}>
              <div className={`ex-m-composer ${composerMode === 'ai' ? 'is-ai' : ''}`.trim()}>
                <textarea
                  id="ex-m-lp-composer-input"
                  name="sql-prompt"
                  ref={textareaRef}
                  value={activeDraft}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setActiveDraft(nextVal);
                    if (composerMode === 'sql') setCdoExecError(null);
                  }}
                  onSelect={handleSelectText}
                  onKeyUp={handleSelectText}
                  onFocus={() => { if (typeof window !== 'undefined') window.scrollTo(0, 0); }}
                  placeholder={composerMode === 'sql' ? 'Write SQL query…' : 'Ask Copilot anything about your data…'}
                  rows={1}
                  style={{
                    width: '100%',
                    resize: 'none',
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    minHeight: '24px',
                    maxHeight: '124px',
                    padding: '2px 0',
                    fontSize: '16px',
                    lineHeight: 1.4,
                    fontFamily: composerMode === 'sql' ? 'var(--m-mono)' : 'var(--m-sans)',
                    color: 'var(--m-ink)',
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

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                    {/* Draggable [ SQL | AI ] Switcher */}
                    <div
                      ref={composerPillDrag.trackRef}
                      {...composerPillDrag.trackHandlers}
                      style={{
                        position: 'relative',
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        padding: '2.5px',
                        background: 'var(--m-soft)',
                        borderRadius: '9999px',
                        border: '1px solid var(--m-hair)',
                        height: '30px',
                        minWidth: '94px',
                        boxSizing: 'border-box',
                        touchAction: 'pan-y',
                        userSelect: 'none',
                        cursor: composerPillDrag.isDragging ? 'grabbing' : 'pointer',
                      }}
                    >
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          top: '2.5px',
                          left: '2.5px',
                          bottom: '2.5px',
                          width: 'calc((100% - 5px) / 2)',
                          borderRadius: '9999px',
                          background: composerPillDrag.visualIndex === 1 ? 'linear-gradient(135deg, #7c3aed, #3b82f6)' : 'var(--m-elev)',
                          boxShadow: composerPillDrag.visualIndex === 1 ? '0 2px 8px rgba(124,58,237,0.34)' : '0 1px 4px rgba(0,0,0,0.18)',
                          transform: composerPillDrag.pillTransform,
                          transition: composerPillDrag.isDragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), background 200ms ease',
                          pointerEvents: 'none',
                          zIndex: 0,
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => { setComposerMode('sql'); textareaRef.current?.focus({ preventScroll: true }); }}
                        style={{
                          position: 'relative', zIndex: 1, border: 'none', borderRadius: '9999px', background: 'transparent',
                          fontSize: '10.5px', fontWeight: 600, cursor: 'pointer',
                          color: composerPillDrag.visualIndex === 0 ? 'var(--m-ink)' : 'var(--m-ink-3)',
                          padding: 0,
                        }}
                      >
                        SQL
                      </button>
                      <button
                        type="button"
                        onClick={() => { setComposerMode('ai'); textareaRef.current?.focus({ preventScroll: true }); }}
                        style={{
                          position: 'relative', zIndex: 1, border: 'none', borderRadius: '9999px', background: 'transparent',
                          fontSize: '10.5px', fontWeight: 600, cursor: 'pointer',
                          color: composerPillDrag.visualIndex === 1 ? '#ffffff' : 'var(--m-ink-3)',
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '3px', padding: 0,
                        }}
                      >
                        <svg width="9.5" height="9.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2 6.5L20.5 10.5 14 12.5 12 19l-2-6.5L3.5 10.5 10 8.5z" /></svg>
                        <span>AI</span>
                      </button>
                    </div>

                    {composerMode === 'sql' && !activeDraft.trim() && recentQueries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleInsertSqlIntoComposer(recentQueries[0])}
                        style={{
                          height: '28px', padding: '0 9px', borderRadius: '999px', background: 'transparent',
                          border: '1px solid var(--m-hair)', color: 'var(--m-ink-2)', fontSize: '10.5px', fontWeight: 550,
                          display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer',
                        }}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
                        <span>Last</span>
                      </button>
                    )}

                    {composerMode === 'ai' && !userHasKey && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('apikey')}
                        style={{ background: 'none', border: 'none', color: 'var(--m-ink-3)', fontSize: '10.5px', cursor: 'pointer', padding: '0 4px', whiteSpace: 'nowrap' }}
                      >
                        {sharedRemaining}/5 free
                      </button>
                    )}

                    {selectedText && composerMode === 'sql' && (
                      <button
                        type="button"
                        onClick={() => handleSend(selectedText, 'sql')}
                        style={{
                          height: '28px', padding: '0 9px', borderRadius: '999px', background: 'var(--m-accent-soft)',
                          border: 'none', color: 'var(--m-accent)', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer',
                        }}
                      >
                        Run Sel
                      </button>
                    )}
                  </div>

                  {showStopButton ? (
                    <button
                      type="button"
                      className="ex-flow-press"
                      onClick={onCancelQuery}
                      aria-label="Stop Execution"
                      style={{
                        width: '34px', height: '34px', borderRadius: '999px', border: 'none',
                        background: 'var(--m-danger)', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                      }}
                    >
                      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="3" width="10" height="10" rx="2" /></svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ex-flow-press"
                      onClick={() => handleSend()}
                      disabled={!activeDraft.trim() || isAiLoading || isLoading}
                      aria-label={composerMode === 'ai' ? 'Ask Copilot AI' : 'Run SQL'}
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '999px',
                        border: 'none',
                        background: composerMode === 'ai' ? 'linear-gradient(135deg, #7c3aed, #3b82f6)' : 'var(--m-send-bg)',
                        color: composerMode === 'ai' ? '#ffffff' : 'var(--m-send-ink)',
                        opacity: !activeDraft.trim() || isAiLoading || isLoading ? 0.35 : 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: activeDraft.trim() ? 'pointer' : 'default',
                        boxShadow: activeDraft.trim() ? '0 3px 12px rgba(0, 0, 0, 0.2)' : 'none',
                      }}
                    >
                      {composerMode === 'ai' ? (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 2: FLAGSHIP TABLES CATALOG (Expandable PK/FK + 1-Tap Delete) ── */}
        {activeTab === 'tables' && (
          <div
            key="tab-tables"
            className="ex-flow-stage"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              padding: 'calc(58px + env(safe-area-inset-top, 0px)) 14px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '11px',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 2px' }}>
              <span style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--m-ink)' }}>
                Tables
              </span>
              <button
                type="button"
                className="ex-pill-btn"
                onClick={() => { refreshWorkerCatalog(); showToast('Catalog synced'); }}
                style={{ minHeight: '30px', padding: '0 12px', fontSize: '11px', color: 'var(--m-ink)' }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>
                <span>Sync</span>
              </button>
            </div>

            {catalogTables.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '38px', padding: '0 13px', borderRadius: '999px', background: 'var(--m-elev)', border: '1px solid var(--m-hair)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--m-ink-3)" strokeWidth="1.85"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search tables or columns…"
                    style={{ border: 'none', outline: 'none', width: '100%', fontSize: '13px', background: 'transparent', color: 'var(--m-ink)' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {(['all', 'user', 'auto'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={tableFilter === f ? 'ex-pill-primary' : 'ex-pill-btn'}
                      onClick={() => setTableFilter(f)}
                      style={{ minHeight: '26px', padding: '0 11px', fontSize: '10.5px', textTransform: 'capitalize' }}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {catalogTables.length === 0 ? (
              <div style={{ padding: '20px 16px', textAlign: 'center', fontSize: '12.5px', color: 'var(--m-ink-3)', background: 'var(--m-elev)', borderRadius: '18px', border: '1px solid var(--m-hair)', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
                <span>No tables materialized yet. Tap any starter below to synthesize instantly:</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center' }}>
                  {['beehive_colonies', 'espresso_shots', 'flights', 'customers'].map((demo) => (
                    <button key={demo} type="button" className="ex-pill-btn" onClick={() => { setActiveTab('chat'); handleSend(`SELECT * FROM ${demo} LIMIT 20;`, 'sql'); }}>
                      {demo}
                    </button>
                  ))}
                </div>
              </div>
            ) : filteredCatalogTables.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: 'var(--m-ink-3)' }}>
                No tables match &ldquo;{tableSearch}&rdquo;.
              </div>
            ) : (
              filteredCatalogTables.map((t) => {
                const isOpen = expandedCatalogTable === t.tableName;
                const isArmed = armedDeleteTable === t.tableName;
                return (
                  <div
                    key={t.tableName}
                    style={{
                      borderRadius: '18px',
                      background: 'var(--m-elev)',
                      border: '1px solid var(--m-hair)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      onClick={() => setExpandedCatalogTable(isOpen ? null : t.tableName)}
                      style={{ padding: '12px 13px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', cursor: 'pointer' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={isOpen ? 'var(--m-kw)' : 'var(--m-ink-3)'} strokeWidth="1.85" style={{ flexShrink: 0 }}>
                          <ellipse cx="12" cy="5" rx="8" ry="2.8" /><path d="M4 5v14a8 2.8 0 0 0 16 0V5" />
                        </svg>
                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--m-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.tableName}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--m-ink-3)', fontWeight: 500, flexShrink: 0 }}>
                          {t.rowCount} rows
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-label={isArmed ? `Confirm delete ${t.tableName}` : `Delete ${t.tableName}`}
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!isArmed) {
                            setArmedDeleteTable(t.tableName);
                            return;
                          }
                          await sqlWorkerClient.dropUserTable(t.tableName, t.dbName || 'default');
                          setArmedDeleteTable(null);
                          if (expandedCatalogTable === t.tableName) setExpandedCatalogTable(null);
                          await refreshWorkerCatalog();
                          showToast(`Deleted ${t.tableName}`);
                        }}
                        style={{
                          height: '28px',
                          padding: isArmed ? '0 10px' : '0',
                          width: isArmed ? 'auto' : '28px',
                          borderRadius: '999px',
                          border: 'none',
                          background: isArmed ? 'var(--m-danger)' : isOpen ? 'var(--m-danger-soft)' : 'transparent',
                          color: isArmed ? '#ffffff' : isOpen ? 'var(--m-danger)' : 'var(--m-ink-3)',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        {isArmed ? 'Confirm' : (
                          <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
                        )}
                      </button>
                    </div>

                    {isOpen && (
                      <>
                        <div style={{ padding: '2px 13px 6px', borderTop: '1px solid var(--m-hair)', background: 'var(--m-sub-bg)' }}>
                          {t.columns.map((c, idx) => (
                            <div key={c.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6.5px 0', borderBottom: idx === t.columns.length - 1 ? 'none' : '1px solid var(--m-hair)', fontSize: '11.4px' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--m-ink-2)' }}>
                                {c.isPrimaryKey && <span style={{ fontSize: '8.5px', fontWeight: 700, padding: '1.5px 5px', borderRadius: '4px', background: 'var(--m-accent-soft)', color: 'var(--m-kw)' }}>PK</span>}
                                {c.isForeignKey && <span style={{ fontSize: '8.5px', fontWeight: 700, padding: '1.5px 5px', borderRadius: '4px', background: 'var(--m-ai-soft)', color: 'var(--m-ai)' }}>FK</span>}
                                <span>{c.name}</span>
                              </span>
                              <span style={{ fontFamily: 'var(--m-mono)', fontSize: '10px', color: 'var(--m-ink-3)' }}>{c.logicalType || c.sqliteType}</span>
                            </div>
                          ))}
                        </div>
                        <div style={{ padding: '9px 12px', borderTop: '1px solid var(--m-hair)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <button type="button" onClick={() => setInspectedTable(t)} style={{ background: 'none', border: 'none', fontSize: '10.8px', color: 'var(--m-ink-3)', cursor: 'pointer', padding: 0 }}>
                            Tap for 50-row preview
                          </button>
                          <button
                            type="button"
                            className="ex-pill-primary"
                            style={{ minHeight: '26px', padding: '0 11px', fontSize: '10.5px' }}
                            onClick={() => {
                              setActiveTab('chat');
                              handleSend(`SELECT * FROM "${t.tableName.replace(/"/g, '""')}" LIMIT 25;`, 'sql');
                            }}
                          >
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>
                            <span>Query</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── TAB 3: PERSONAL GEMINI API KEY ── */}
        {activeTab === 'apikey' && (
          <MobileMoreTab onKeyUpdated={() => setQuotaTick((t) => t + 1)} />
        )}
      </div>

      {/* ── One-time Dismissible Draggable-Pill Coachmark ── */}
      {!coachDismissed && !isKeyboardOpen && !(activeTab === 'chat' && showLaunchpad) && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '0 14px 4px', background: 'transparent' }}>
          <button
            type="button"
            className="ex-pill-btn"
            onClick={() => {
              setCoachDismissed(true);
              if (typeof window !== 'undefined') localStorage.setItem('exnihilo_pill_coach_dismissed', 'true');
            }}
            style={{ minHeight: '22px', fontSize: '9.5px', padding: '0 10px', color: 'var(--m-ink-3)', background: 'var(--m-elev)', borderColor: 'var(--m-hair)' }}
          >
            <span>Tip: Slide tabs or [SQL | AI] pill · Tap to dismiss</span>
          </button>
        </div>
      )}

      {/* ── Fixed Bottom Tab Bar (Hidden on Launchpad & when soft keyboard opens) ── */}
      {!(activeTab === 'chat' && showLaunchpad) && (
        <MobileTabBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          tableCount={catalogTables.length}
          hidden={isKeyboardOpen}
          onTabSnap={() => triggerHaptic(6)}
        />
      )}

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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: 'var(--m-ink-3)' }}>
                {fullscreenTable.executionTimeMs.toFixed(0)} ms · Tap any cell to read
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="ex-pill-btn"
                  style={{ minHeight: '32px', padding: '0 12px', fontSize: '11px' }}
                  onClick={() => {
                    const csv = [
                      fullscreenTable.columns.join(','),
                      ...processedFullscreenRows.map((r) => (Array.isArray(r) ? r.join(',') : '')),
                    ].join('\n');
                    copyToClipboard(csv, `Copied ${processedFullscreenRows.length} CSV rows`);
                  }}
                >
                  CSV
                </button>
                <button
                  type="button"
                  className="ex-pill-primary"
                  style={{ minHeight: '32px', padding: '0 13px', fontSize: '11px' }}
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
                  JSON
                </button>
              </div>
            </div>
          )
        }
      >
        {fullscreenTable && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '38px', padding: '0 13px', borderRadius: '999px', background: 'var(--m-elev)', border: '1px solid var(--m-hair)' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--m-ink-3)" strokeWidth="1.85"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input
                type="text"
                value={fullscreenFilter}
                onChange={(e) => setFullscreenFilter(e.target.value)}
                placeholder="Filter rows…"
                style={{ border: 'none', outline: 'none', width: '100%', fontSize: '13px', background: 'transparent', color: 'var(--m-ink)' }}
              />
            </div>

            <div className="ex-scroll-fade-x" style={{ background: 'var(--m-elev)', border: '1px solid var(--m-hair)', borderRadius: '15px', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11.5px', fontFamily: 'var(--m-mono)', whiteSpace: 'nowrap' }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--m-soft)' }}>
                  <tr>
                    <th style={{ borderBottom: '1px solid var(--m-hair)', padding: '8px 8px', textAlign: 'center', color: 'var(--m-ink-3)', fontSize: '9.5px' }}>#</th>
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
                          style={{ borderBottom: '1px solid var(--m-hair)', padding: '8px 11px', textAlign: 'left', color: 'var(--m-ink-3)', fontSize: '9.5px', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer', userSelect: 'none' }}
                        >
                          {col} {activeSort === 'asc' ? '↑' : activeSort === 'desc' ? '↓' : ''}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {processedFullscreenRows.map((row, rIdx) => (
                    <tr key={rIdx} style={{ background: rIdx % 2 === 0 ? 'transparent' : 'var(--m-row-alt)' }}>
                      <td style={{ borderBottom: rIdx === processedFullscreenRows.length - 1 ? 'none' : '1px solid var(--m-hair)', padding: '7.5px 8px', textAlign: 'center', color: 'var(--m-ink-3)', fontSize: '10px' }}>
                        {rIdx + 1}
                      </td>
                      {fullscreenTable.columns.map((colName, cIdx) => {
                        const val = Array.isArray(row) ? row[cIdx] : undefined;
                        const isNum = typeof val === 'number';
                        return (
                          <td
                            key={cIdx}
                            onClick={() => { if (val != null) setCellPreview({ col: colName, value: String(val), typeLabel: typeof val }); }}
                            style={{
                              borderBottom: rIdx === processedFullscreenRows.length - 1 ? 'none' : '1px solid var(--m-hair)',
                              padding: '7.5px 11px',
                              textAlign: isNum ? 'right' : 'left',
                              fontVariantNumeric: isNum ? 'tabular-nums' : undefined,
                              color: val == null ? 'var(--m-ink-3)' : 'var(--m-ink)',
                              cursor: val != null ? 'pointer' : 'default',
                            }}
                          >
                            {val == null ? <span style={{ fontStyle: 'italic', opacity: 0.65 }}>NULL</span> : String(val)}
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

      {/* ── Tap-Any-Cell Reader Modal ── */}
      {cellPreview && (
        <div
          className="ex-flow-backdrop"
          onClick={() => setCellPreview(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            backgroundColor: 'rgba(0, 0, 0, 0.48)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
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
              background: 'var(--m-elev)',
              borderRadius: '20px',
              border: '1px solid var(--m-hair-strong)',
              boxShadow: 'var(--m-shadow)',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--m-ink)', fontFamily: 'var(--m-mono)' }}>
                  {cellPreview.col}
                </span>
                <span style={{ fontSize: '9px', background: 'var(--m-accent-soft)', color: 'var(--m-kw)', padding: '2px 7px', borderRadius: '999px', fontWeight: 600 }}>
                  {cellPreview.typeLabel}
                </span>
              </div>
              <button type="button" className="ex-m-hdr-btn" style={{ width: '28px', height: '28px' }} onClick={() => setCellPreview(null)} aria-label="Close">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
            <div
              style={{
                background: 'var(--m-bg)',
                border: '1px solid var(--m-hair)',
                borderRadius: '12px',
                padding: '11px 12px',
                fontFamily: 'var(--m-mono)',
                fontSize: '12px',
                color: 'var(--m-ink)',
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
              onClick={() => { copyToClipboard(cellPreview.value, 'Copied cell value'); setCellPreview(null); }}
              style={{ width: '100%', minHeight: '38px' }}
            >
              Copy Value
            </button>
          </div>
        </div>
      )}
      <DebuggingDuckOverlay
        active={cdoInstalled}
        hidePerch
        anchorMode="top-right"
        isOpen={cdoOpen}
        onToggleOpen={() => setCdoOpen((v) => !v)}
        onClose={() => setCdoOpen(false)}
        scheme={mobileTheme}
        activeView="editor"
        dialect={dialect}
        activeSql={composerMode === 'sql' && sqlDraft.trim() ? sqlDraft : lastExecutedQueryRef.current}
        tableNames={catalogTables.map((t) => t.tableName)}
        tableSchemas={catalogTables.map((t) => ({ tableName: t.tableName, columns: t.columns.map((c) => c.name) }))}
        execError={cdoExecError}
        execMs={result?.executionTimeMs ?? null}
        explainText={null}
        isBusy={isLoading}
        onApplyFix={handleCdoFix}
      />
    </div>
  );
};
