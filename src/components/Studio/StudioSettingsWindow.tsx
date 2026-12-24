/**
 * StudioSettingsWindow.tsx — Flagship Fixed-Size Two-Column Settings & Account Window
 *
 * Fixed dimensions (820x580, clamped to viewport) so switching sections NEVER jumps or resizes.
 * Restores EVERY previously existing section cleanly into its rightful home:
 * - Workspace: General, Appearance & Themes, Keyboard Shortcuts
 * - Account & AI: Account & Profile (real useAuth PBKDF2), AI & API Keys (real BYOK)
 * - Privacy & Legal: Cookies & Storage (real consent storage), Terms & Legal (copy attribution)
 * - Community: Join the Team (open roles & roadmap), About ExNihilo
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { Dialect } from '../../engine/parser';
import {
  getMaskedApiKey,
  getUserApiKey,
  remainingSharedCalls,
  removeUserApiKey,
  verifyAndSaveUserApiKey,
} from '../../utils/apiQuota';
import {
  checkDesktopUpdate,
  installReadyDesktopUpdate,
  isRealTauriWindow,
  type DesktopUpdateState,
} from '../../utils/desktopRuntime';
import { useCatalog } from '../../hooks/useCatalog';
import { useAuth } from '../../hooks/useAuth';
import { getStoredCookiePreferences, type CookiePreferences } from '../Win95/CookieConsentDialog';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDropdown,
  StudioInput,
  StudioSegmented,
  StudioSwitch,
} from './ui';

export type StudioSettingsSection =
  | 'general'
  | 'appearance'
  | 'shortcuts'
  | 'account'
  | 'ai'
  | 'cookies'
  | 'legal'
  | 'team'
  | 'about'
  | 'updates'
  | 'uninstall';

const APP_VERSION = '2.4.1';

function isNewerVersion(remoteTag: string, current: string): boolean {
  const clean = (v: string) => v.replace(/^(desktop-)?v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const r = clean(remoteTag);
  const c = clean(current);
  for (let i = 0; i < Math.max(r.length, c.length); i++) {
    if ((r[i] || 0) > (c[i] || 0)) return true;
    if ((r[i] || 0) < (c[i] || 0)) return false;
  }
  return false;
}

export interface StudioSettingsWindowProps {
  isOpen: boolean;
  initialSection?: StudioSettingsSection;
  onClose: () => void;
  studioTheme: 'dark' | 'light';
  onThemeChange: (next: 'dark' | 'light') => void;
  activeThemeLabel?: string;
  isDefaultTheme?: boolean;
  onResetTheme?: () => void;
  onOpenMarketplaceThemes?: () => void;
  fontSize?: number;
  onFontSizeChange?: (next: number) => void;
  dialect: Dialect;
  onDialectChange: (next: Dialect) => void;
  rowsPerTable: number;
  onRowsChange: (next: number) => void;
  wrapLines: boolean;
  onWrapLinesChange: (next: boolean) => void;
  onResetDatabase: () => void;
  onSwitchToClassic: () => void;
}

interface NavItem {
  id: StudioSettingsSection;
  label: string;
  group: string;
  subtitle: string;
  keywords: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'general', label: 'General', group: 'Workspace', subtitle: 'SQL dialect, editor defaults, row volume, and session reset', keywords: 'dialect rows wrap font reset database' },
  { id: 'appearance', label: 'Appearance & Themes', group: 'Workspace', subtitle: 'Color scheme, default restore, Marketplace themes, and Classic mode', keywords: 'theme dark light reset classic win95 colors' },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', group: 'Workspace', subtitle: 'Quick reference for every ExNihilo workbench command', keywords: 'hotkeys keybindings ctrl cmd' },
  { id: 'account', label: 'Account & Profile', group: 'Account & AI', subtitle: 'Local-first PBKDF2 account stored privately in your browser', keywords: 'login signup profile password sign out delete' },
  { id: 'ai', label: 'AI & API Keys', group: 'Account & AI', subtitle: 'Bring-your-own Gemini key for schema-aware Copilot queries', keywords: 'gemini byok api key copilot quota' },
  { id: 'cookies', label: 'Cookies & Storage', group: 'Privacy & Legal', subtitle: 'Manage local browser storage and optional performance telemetry', keywords: 'cookie consent storage privacy analytics' },
  { id: 'legal', label: 'Terms & Legal', group: 'Privacy & Legal', subtitle: 'Licensing, privacy policy, ownership, and attribution notice', keywords: 'terms privacy license copyright dmca attribution' },
  { id: 'team', label: 'Join the Team', group: 'Community', subtitle: 'Open-source roadmap, contributor roles, and repository links', keywords: 'contributors github roadmap open source team' },
  { id: 'about', label: 'About ExNihilo', group: 'Community', subtitle: 'Version info, local-first architecture, and credits', keywords: 'version about info wasm mit' },
  { id: 'updates', label: 'Updates', group: 'System', subtitle: 'Check for new desktop or web releases and restart to apply updates', keywords: 'update version upgrade release check restart latest' },
  { id: 'uninstall', label: 'Uninstall & Reset', group: 'System', subtitle: 'Remove local app data, unregister cache, or uninstall the desktop app', keywords: 'uninstall remove delete wipe reset apps' },
];

const ATTRIBUTION_TEXT = `Original Concept, Architecture & Design by Mrityunjai (@Mrityunjai-hue)
Official Repository: https://github.com/Mrityunjai-hue/exnihilo-95
Live App: https://exnihilo-95.vercel.app`;

const OPEN_ROLES = [
  { title: 'Frontend Engineers', desc: 'React, Next.js, TypeScript — workbench UX, visualizations & theme craft' },
  { title: 'SQL Engine & Data Engineers', desc: 'Dialect transpilation, synthetic relational rules & cross-table realism' },
  { title: 'Designers & UX Polish', desc: 'Typography, icons, accessible theme packs & micro-interactions' },
  { title: 'Content & Challenge Authors', desc: 'SQL drills, detective case files, tutorials & documentation' },
];

export const StudioSettingsWindow: React.FC<StudioSettingsWindowProps> = ({
  isOpen,
  initialSection = 'general',
  onClose,
  studioTheme,
  onThemeChange,
  activeThemeLabel,
  isDefaultTheme = true,
  onResetTheme,
  onOpenMarketplaceThemes,
  fontSize = 13.5,
  onFontSizeChange,
  dialect,
  onDialectChange,
  rowsPerTable,
  onRowsChange,
  wrapLines,
  onWrapLinesChange,
  onResetDatabase,
  onSwitchToClassic,
}) => {
  const [section, setSection] = useState<StudioSettingsSection>(initialSection);
  const [navSearch, setNavSearch] = useState('');

  // AI BYOK state
  const [apiKey, setApiKey] = useState('');
  const [savedMasked, setSavedMasked] = useState('');
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [freeRemaining, setFreeRemaining] = useState(5);

  // Local diagnostics / confirm states
  const [storageKb, setStorageKb] = useState(0);
  const [snippetCount, setSnippetCount] = useState(0);
  const [historyCount, setHistoryCount] = useState(0);
  const [confirmDeleteAcct, setConfirmDeleteAcct] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [generalMsg, setGeneralMsg] = useState<string | null>(null);
  const [copiedUninstallCmd, setCopiedUninstallCmd] = useState(false);
  const [isTauri, setIsTauri] = useState(false);

  // Updates section state
  const [updateState, setUpdateState] = useState<DesktopUpdateState>({ status: 'idle' });
  const [updateCheckedAt, setUpdateCheckedAt] = useState<string | null>(null);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [webLatestVersion, setWebLatestVersion] = useState<string | null>(null);

  const { tables: catalogTables } = useCatalog();

  // Account & Auth state (real useAuth hook)
  const auth = useAuth();
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Password change state
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');

  // Cookie preferences state (real storage key)
  const [prefStorage, setPrefStorage] = useState(true);
  const [prefAnalytics, setPrefAnalytics] = useState(true);
  const [cookieSavedMsg, setCookieSavedMsg] = useState<string | null>(null);

  // Legal copy confirmation
  const [copiedAttr, setCopiedAttr] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSection(initialSection);
    setNavSearch('');
    const key = getUserApiKey();
    setApiKey(key);
    setSavedMasked(getMaskedApiKey(key));
    setFreeRemaining(remainingSharedCalls());
    setKeyStatus(null);
    setAuthMsg(null);
    setCookieSavedMsg(null);
    setGeneralMsg(null);
    setConfirmDeleteAcct(false);
    setConfirmWipe(false);
    setIsTauri(isRealTauriWindow());
    try {
      let totalBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        const v = localStorage.getItem(k) || '';
        totalBytes += (k.length + v.length) * 2;
      }
      setStorageKb(Math.max(1, Math.round(totalBytes / 1024)));
      const snips = JSON.parse(localStorage.getItem('exnihilo_snippets') || '[]');
      setSnippetCount(Array.isArray(snips) ? snips.length : 0);
      const wb = JSON.parse(localStorage.getItem('exnihilo_studio_workbench_v1') || '{}');
      setHistoryCount(Array.isArray(wb?.history) ? wb.history.length : 0);
    } catch {}
    const stored = getStoredCookiePreferences();
    if (stored) {
      setPrefStorage(Boolean(stored.preferences));
      setPrefAnalytics(Boolean(stored.analytics));
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onUpdateEv = (ev: Event) => {
      const detail = (ev as CustomEvent<DesktopUpdateState>).detail;
      if (detail?.status) {
        setUpdateState(detail);
        if (detail.status === 'ready') {
          setUpdateMessage(`Update v${detail.version || ''} is downloaded and ready to install.`);
        } else if (detail.status === 'error') {
          setUpdateMessage(detail.notes || 'Unable to check for updates right now.');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('exnihilo-desktop-update', onUpdateEv);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('exnihilo-desktop-update', onUpdateEv);
    };
  }, [isOpen, onClose]);

  const filteredNav = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.subtitle.toLowerCase().includes(q) ||
        i.keywords.includes(q)
    );
  }, [navSearch]);

  const groupedNav = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of filteredNav) {
      const list = map.get(item.group) || [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filteredNav]);

  if (!isOpen) return null;

  const activeMeta = NAV_ITEMS.find((i) => i.id === section) || NAV_ITEMS[0];

  const handleSaveKey = async () => {
    const val = apiKey.trim();
    if (!val) {
      removeUserApiKey();
      setSavedMasked('');
      setKeyStatus('Removed custom key — using daily free quota.');
      return;
    }
    setKeyStatus('Validating…');
    const res = await verifyAndSaveUserApiKey(val);
    if (res.ok) {
      setSavedMasked(getMaskedApiKey(val));
      setKeyStatus('Key verified and stored locally in your browser.');
    } else {
      setKeyStatus(res.error || 'Key rejected by Google AI Studio.');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const res =
        authMode === 'login'
          ? await auth.login(username, password)
          : await auth.signUp(fullName, username, email, password);
      if (res.success) {
        setPassword('');
        setAuthMsg({ text: authMode === 'login' ? 'Signed in locally.' : 'Local account created.', tone: 'ok' });
      } else {
        setAuthMsg({ text: res.error || 'Authentication failed.', tone: 'err' });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangePassword = async () => {
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const res = await auth.changePassword(oldPw, newPw);
      if (res.success) {
        setOldPw('');
        setNewPw('');
        setAuthMsg({ text: 'Password updated cleanly.', tone: 'ok' });
      } else {
        setAuthMsg({ text: res.error || 'Could not update password.', tone: 'err' });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveCookies = () => {
    const payload: CookiePreferences = {
      essential: true,
      preferences: prefStorage,
      analytics: prefAnalytics,
      timestamp: new Date().toISOString(),
    };
    try {
      localStorage.setItem('exnihilo_cookie_consent', JSON.stringify(payload));
      setCookieSavedMsg('Privacy preferences saved locally.');
    } catch {
      setCookieSavedMsg('Unable to write localStorage.');
    }
  };

  return (
    <div className="ex-overlay" onMouseDown={onClose}>
      <div
        className="ex-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Settings & Account"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Fixed Left Navigation Column */}
        <aside className="ex-settings-nav">
          <div className="ex-settings-nav-head">
            <span className="ex-settings-brand">Settings</span>
            <StudioInput
              placeholder="Search settings…"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              aria-label="Search settings"
            />
          </div>

          <div className="ex-settings-nav-scroll">
            {groupedNav.map(([group, items]) => (
              <div key={group} className="ex-settings-group">
                <div className="ex-settings-group-label">{group}</div>
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`ex-settings-nav-item ${section === item.id ? 'is-active' : ''}`.trim()}
                    onClick={() => setSection(item.id)}
                  >
                    <span>{item.label}</span>
                    {item.id === 'account' && auth.isLoggedIn && (
                      <span className="ex-settings-online-dot" aria-label="Signed in" />
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </aside>

        {/* Fixed-Height Right Content Pane */}
        <div className="ex-settings-main">
          <header className="ex-settings-head">
            <div>
              <h2 className="ex-settings-title">{activeMeta.label}</h2>
              <p className="ex-settings-sub">{activeMeta.subtitle}</p>
            </div>
            <StudioButton variant="ghost" size="sm" onClick={onClose} aria-label="Close settings">
              Close
            </StudioButton>
          </header>

          <div className="ex-settings-body">
            {section === 'general' && (
              <div>
                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Default SQL Dialect</div>
                    <div className="ex-row-desc">Controls syntax highlighting, autocomplete, and transpilation.</div>
                  </div>
                  <StudioDropdown<Dialect>
                    align="right"
                    value={dialect}
                    onChange={onDialectChange}
                    ariaLabel="Default SQL dialect"
                    options={[
                      { value: 'PostgreSQL', label: 'PostgreSQL' },
                      { value: 'MySQL', label: 'MySQL' },
                      { value: 'SQLite', label: 'SQLite' },
                      { value: 'SSMS', label: 'SQL Server' },
                    ]}
                  />
                </div>

                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Synthetic Rows Per Table</div>
                    <div className="ex-row-desc">Default volume generated when querying missing tables.</div>
                  </div>
                  <StudioDropdown<number>
                    align="right"
                    value={rowsPerTable}
                    onChange={onRowsChange}
                    ariaLabel="Synthetic rows per table"
                    options={[
                      { value: 10, label: '10 rows' },
                      { value: 20, label: '20 rows' },
                      { value: 50, label: '50 rows' },
                      { value: 100, label: '100 rows' },
                      { value: 250, label: '250 rows' },
                    ]}
                  />
                </div>

                {onFontSizeChange && (
                  <div className="ex-settings-row">
                    <div>
                      <div className="ex-row-title">Editor Font Size</div>
                      <div className="ex-row-desc">Use Ctrl+= / Ctrl+- anytime to zoom the SQL editor.</div>
                    </div>
                    <StudioDropdown<number>
                      align="right"
                      value={Math.round(fontSize)}
                      onChange={onFontSizeChange}
                      ariaLabel="Editor font size"
                      options={[
                        { value: 12, label: '12 px' },
                        { value: 13, label: '13 px' },
                        { value: 14, label: '14 px' },
                        { value: 15, label: '15 px' },
                        { value: 16, label: '16 px' },
                        { value: 18, label: '18 px' },
                      ]}
                    />
                  </div>
                )}

                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Soft Wrap Editor Lines</div>
                    <div className="ex-row-desc">Wrap long SQL queries inside the editor viewport.</div>
                  </div>
                  <StudioSwitch checked={wrapLines} onChange={onWrapLinesChange} ariaLabel="Soft wrap editor lines" />
                </div>

                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Local Storage Usage</div>
                    <div className="ex-row-desc">
                      {storageKb} KB stored locally · {catalogTables.length} active tables · {snippetCount} snippets · {historyCount} history items
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <StudioButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        try {
                          const dump: Record<string, string | null> = {};
                          for (let i = 0; i < localStorage.length; i++) {
                            const k = localStorage.key(i);
                            if (k && k.startsWith('exnihilo_') && !k.includes('api_key')) {
                              dump[k] = localStorage.getItem(k);
                            }
                          }
                          const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `exnihilo-backup-${new Date().toISOString().slice(0, 10)}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                          setGeneralMsg('Exported workspace backup (API keys excluded).');
                        } catch {
                          setGeneralMsg('Unable to export backup.');
                        }
                      }}
                    >
                      Export Backup
                    </StudioButton>
                    <StudioButton
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        try {
                          const raw = localStorage.getItem('exnihilo_studio_workbench_v1');
                          if (raw) {
                            const wb = JSON.parse(raw);
                            wb.history = [];
                            localStorage.setItem('exnihilo_studio_workbench_v1', JSON.stringify(wb));
                          }
                          setHistoryCount(0);
                          setGeneralMsg('Cleared query history.');
                        } catch {}
                      }}
                    >
                      Clear History
                    </StudioButton>
                  </div>
                </div>
                {generalMsg && (
                  <div style={{ fontSize: 12, color: 'var(--ex-info)', padding: '6px 0' }}>{generalMsg}</div>
                )}

                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title" style={{ color: 'var(--ex-danger)' }}>Reset In-Memory Database</div>
                    <div className="ex-row-desc">Drops all synthesized and imported tables from this session.</div>
                  </div>
                  <StudioButton size="sm" variant="danger" onClick={onResetDatabase}>
                    Reset Database
                  </StudioButton>
                </div>
              </div>
            )}

            {section === 'appearance' && (
              <div>
                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Active Color Theme</div>
                    <div className="ex-row-desc">{activeThemeLabel || 'Calm Neutral Dark'}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {!isDefaultTheme && onResetTheme && (
                      <StudioButton size="sm" variant="secondary" onClick={onResetTheme}>
                        Reset to Default
                      </StudioButton>
                    )}
                    {onOpenMarketplaceThemes && (
                      <StudioButton size="sm" variant="primary" onClick={onOpenMarketplaceThemes}>
                        Browse Themes
                      </StudioButton>
                    )}
                  </div>
                </div>

                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Quick Base Mode</div>
                    <div className="ex-row-desc">Flip instantly between Calm Neutral Dark and Clean Light Precision.</div>
                  </div>
                  <StudioSegmented<'dark' | 'light'>
                    activeId={studioTheme}
                    onChange={onThemeChange}
                    items={[
                      { id: 'dark', label: 'Dark' },
                      { id: 'light', label: 'Light' },
                    ]}
                  />
                </div>

                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Classic Windows 95 Desktop</div>
                    <div className="ex-row-desc">Open the nostalgic multi-window Windows 95 shell anytime.</div>
                  </div>
                  <StudioButton size="sm" variant="secondary" onClick={onSwitchToClassic}>
                    Launch Classic Mode
                  </StudioButton>
                </div>
              </div>
            )}

            {section === 'shortcuts' && (
              <div>
                {[
                  ['Run Query / Selection', 'Ctrl/Cmd + Enter · F5'],
                  ['Quick Open (Tabs, Tables, History)', 'Ctrl/Cmd + P'],
                  ['Command Palette', 'Ctrl/Cmd + K · Ctrl + Shift + P'],
                  ['Extensions & Theme Store', 'Ctrl/Cmd + Shift + X'],
                  ['Split Editor Right', 'Ctrl/Cmd + \\'],
                  ['Toggle Explorer Sidebar', 'Ctrl/Cmd + B'],
                  ['Toggle Results Panel', 'Ctrl/Cmd + J'],
                  ['Format SQL Document', 'Shift + Alt + F'],
                  ['Toggle Zen Mode', 'Ctrl/Cmd + Alt + Z'],
                  ['AI Copilot Drawer', 'Ctrl/Cmd + I'],
                  ['Autocomplete Suggest', 'Ctrl + Space'],
                  ['Close Modal / Exit Zen', 'Escape'],
                ].map(([label, keys]) => (
                  <div key={label} className="ex-settings-row">
                    <span className="ex-row-title">{label}</span>
                    <span className="ex-kbd">{keys}</span>
                  </div>
                ))}
              </div>
            )}

            {section === 'account' && (
              <div className="ex-settings-stack">
                {auth.isLoggedIn && auth.currentUser ? (
                  <>
                    <StudioCard className="ex-profile-card" style={{ gap: 14 }}>
                      <div
                        className="ex-profile-avatar"
                        style={{
                          width: 48,
                          height: 48,
                          fontSize: 19,
                          background: 'linear-gradient(135deg, #3b82f6, #10b981)',
                          color: '#ffffff',
                          position: 'relative',
                        }}
                      >
                        {(auth.currentUser.displayName || auth.currentUser.usernameNorm).slice(0, 1).toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ex-row-title" style={{ fontSize: 15 }}>{auth.currentUser.displayName}</div>
                        <div className="ex-row-desc">@{auth.currentUser.usernameNorm} · {auth.currentUser.email}</div>
                        <div style={{ fontSize: 11, color: 'var(--ex-text-muted)', marginTop: 3 }}>
                          Joined {new Date(auth.currentUser.joinDate).toLocaleDateString()}
                          {auth.activeSession?.expiresAt
                            ? ` · Session valid until ${new Date(auth.activeSession.expiresAt).toLocaleDateString()}`
                            : ''}
                        </div>
                      </div>
                      <StudioBadge tone="success">Active</StudioBadge>
                    </StudioCard>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
                      <StudioCard style={{ padding: '10px 12px' }}>
                        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ex-text-primary)' }}>{catalogTables.length}</div>
                        <div style={{ fontSize: 11, color: 'var(--ex-text-muted)' }}>Tables</div>
                      </StudioCard>
                      <StudioCard style={{ padding: '10px 12px' }}>
                        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ex-text-primary)' }}>{snippetCount}</div>
                        <div style={{ fontSize: 11, color: 'var(--ex-text-muted)' }}>Snippets</div>
                      </StudioCard>
                      <StudioCard style={{ padding: '10px 12px' }}>
                        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ex-text-primary)' }}>{historyCount}</div>
                        <div style={{ fontSize: 11, color: 'var(--ex-text-muted)' }}>History</div>
                      </StudioCard>
                      <StudioCard style={{ padding: '10px 12px' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ex-accent)' }}>PBKDF2</div>
                        <div style={{ fontSize: 11, color: 'var(--ex-text-muted)' }}>600k rounds</div>
                      </StudioCard>
                    </div>

                    <StudioCard className="ex-settings-card">
                      <div className="ex-row-title">Change Password</div>
                      <div className="ex-form-grid">
                        <StudioInput type="password" placeholder="Current password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
                        <StudioInput type="password" placeholder="New password (8+ chars)" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                      </div>
                      <div>
                        <StudioButton size="sm" variant="secondary" disabled={authBusy} onClick={handleChangePassword}>
                          Update Password
                        </StudioButton>
                      </div>
                    </StudioCard>

                    <div className="ex-settings-row" style={{ border: 'none' }}>
                      <StudioButton size="sm" variant="secondary" onClick={auth.logout}>
                        Sign Out
                      </StudioButton>
                      {confirmDeleteAcct ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--ex-danger)' }}>Confirm delete?</span>
                          <StudioButton size="sm" variant="ghost" onClick={() => setConfirmDeleteAcct(false)}>
                            Cancel
                          </StudioButton>
                          <StudioButton
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              const r = await auth.deleteAccount();
                              setConfirmDeleteAcct(false);
                              setAuthMsg(r.success ? { text: 'Local account deleted.', tone: 'ok' } : { text: r.error || 'Delete failed.', tone: 'err' });
                            }}
                          >
                            Yes, Delete
                          </StudioButton>
                        </div>
                      ) : (
                        <StudioButton size="sm" variant="danger" onClick={() => setConfirmDeleteAcct(true)}>
                          Delete Local Account
                        </StudioButton>
                      )}
                    </div>
                  </>
                ) : (
                  <StudioCard className="ex-settings-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <StudioSegmented<'login' | 'signup'>
                        activeId={authMode}
                        onChange={(m) => { setAuthMode(m); setAuthMsg(null); }}
                        items={[
                          { id: 'login', label: 'Sign In' },
                          { id: 'signup', label: 'Create Account' },
                        ]}
                      />
                      <StudioBadge tone="info">PBKDF2 Local-Only</StudioBadge>
                    </div>
                    <form onSubmit={handleAuthSubmit} className="ex-settings-stack" style={{ gap: 10 }}>
                      {authMode === 'signup' && (
                        <>
                          <StudioInput placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                          <StudioInput placeholder="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                        </>
                      )}
                      <StudioInput placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} required />
                      <StudioInput placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                      <div>
                        <StudioButton type="submit" variant="primary" size="sm" disabled={authBusy}>
                          {authMode === 'login' ? 'Sign In' : 'Create Local Account'}
                        </StudioButton>
                      </div>
                    </form>
                    <div className="ex-row-desc">
                      Accounts are hashed with PBKDF2-SHA256 (600,000 iterations) and stay 100% in your browser — nothing is uploaded anywhere.
                    </div>
                  </StudioCard>
                )}
                {authMsg && (
                  <div style={{ fontSize: 12, color: authMsg.tone === 'ok' ? 'var(--ex-accent)' : 'var(--ex-danger)' }}>
                    {authMsg.text}
                  </div>
                )}
              </div>
            )}

            {section === 'ai' && (
              <div className="ex-settings-stack">
                <StudioCard className="ex-settings-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div className="ex-row-title">Gemini API Key (BYOK)</div>
                    <StudioBadge tone={savedMasked ? 'success' : 'neutral'}>
                      {savedMasked ? `Saved ${savedMasked}` : 'Shared Quota'}
                    </StudioBadge>
                  </div>
                  <div className="ex-row-desc">
                    Stored only in your browser and verified against Google AI Studio before saving. Clear it anytime to fall back to the daily free quota.
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <StudioInput
                      type="password"
                      placeholder="AIzaSy…"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveKey();
                        }
                      }}
                      style={{ flex: 1 }}
                    />
                    <StudioButton variant="primary" size="sm" onClick={handleSaveKey}>
                      Verify & Save
                    </StudioButton>
                    {savedMasked && (
                      <StudioButton
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          removeUserApiKey();
                          setApiKey('');
                          setSavedMasked('');
                          setKeyStatus('Removed custom key — using daily free quota.');
                        }}
                      >
                        Remove
                      </StudioButton>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                      Get a free Gemini API key →
                    </a>
                    {keyStatus && <span style={{ fontSize: 12, color: 'var(--ex-info)' }}>{keyStatus}</span>}
                  </div>
                </StudioCard>

                <StudioCard className="ex-settings-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="ex-row-title">Daily Free Quota</div>
                    <span style={{ fontSize: 12, fontFamily: 'var(--ex-font-mono)', color: 'var(--ex-text-secondary)' }}>
                      {freeRemaining} / 5 remaining
                    </span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--ex-bg-elevated)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, Math.max(0, (freeRemaining / 5) * 100))}%`,
                        background: 'var(--ex-accent)',
                        borderRadius: 999,
                      }}
                    />
                  </div>
                  <div className="ex-row-desc">
                    Add your own Gemini key above for unlimited grounded SQL generation and query optimization.
                  </div>
                </StudioCard>
              </div>
            )}

            {section === 'cookies' && (
              <div className="ex-settings-stack">
                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Essential Local Storage</div>
                    <div className="ex-row-desc">Required for SQLite catalog, open tabs, and local keychain auth.</div>
                  </div>
                  <StudioBadge tone="success">Always On</StudioBadge>
                </div>
                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Workspace Preferences</div>
                    <div className="ex-row-desc">Remembers theme selection, font size, sidebar width, and history.</div>
                  </div>
                  <StudioSwitch checked={prefStorage} onChange={setPrefStorage} ariaLabel="Allow preference storage" />
                </div>
                <div className="ex-settings-row">
                  <div>
                    <div className="ex-row-title">Anonymous Performance Metrics</div>
                    <div className="ex-row-desc">Helps monitor load latency via privacy-safe Vercel Speed Insights.</div>
                  </div>
                  <StudioSwitch checked={prefAnalytics} onChange={setPrefAnalytics} ariaLabel="Allow anonymous metrics" />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 12 }}>
                  <StudioButton variant="primary" size="sm" onClick={handleSaveCookies}>
                    Save Preferences
                  </StudioButton>
                  {cookieSavedMsg && <span style={{ fontSize: 12, color: 'var(--ex-info)' }}>{cookieSavedMsg}</span>}
                </div>
              </div>
            )}

            {section === 'legal' && (
              <div className="ex-settings-stack">
                <StudioCard className="ex-settings-card">
                  <div className="ex-row-title">Terms, Privacy & Ownership</div>
                  <p className="ex-row-desc" style={{ lineHeight: 1.6, margin: 0 }}>
                    ExNihilo SQL Studio runs 100% locally in your browser or desktop app under the MIT License. Your queries, CSV imports, and local accounts never leave your device unless you explicitly send a prompt to your own Gemini API key.
                  </p>
                </StudioCard>
                <StudioCard className="ex-settings-card">
                  <div className="ex-row-title">Official Attribution Notice</div>
                  <pre className="ex-code-block">{ATTRIBUTION_TEXT}</pre>
                  <div>
                    <StudioButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        navigator.clipboard?.writeText(ATTRIBUTION_TEXT);
                        setCopiedAttr(true);
                        setTimeout(() => setCopiedAttr(false), 2000);
                      }}
                    >
                      {copiedAttr ? 'Copied Notice' : 'Copy Attribution'}
                    </StudioButton>
                  </div>
                </StudioCard>
              </div>
            )}

            {section === 'team' && (
              <div className="ex-settings-stack">
                <StudioCard className="ex-settings-card">
                  <div className="ex-row-title">Build ExNihilo With Us</div>
                  <p className="ex-row-desc" style={{ lineHeight: 1.6, margin: 0 }}>
                    ExNihilo is an open-source local-first SQL Studio. Contributions to engine realism, themes, challenges, and UX polish are always welcome.
                  </p>
                  <div>
                    <a href="https://github.com/Mrityunjai-hue/exnihilo-95" target="_blank" rel="noreferrer" style={{ fontSize: 12.5, fontWeight: 500 }}>
                      Open GitHub Repository →
                    </a>
                  </div>
                </StudioCard>
                <div className="ex-roles-grid">
                  {OPEN_ROLES.map((r) => (
                    <StudioCard key={r.title} className="ex-settings-card" style={{ gap: 4 }}>
                      <div className="ex-row-title">{r.title}</div>
                      <div className="ex-row-desc">{r.desc}</div>
                    </StudioCard>
                  ))}
                </div>
              </div>
            )}

            {section === 'about' && (
              <StudioCard className="ex-settings-card">
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ex-text-primary)' }}>
                  ExNihilo SQL Studio v{APP_VERSION}
                </div>
                <p className="ex-row-desc" style={{ lineHeight: 1.65, margin: 0 }}>
                  Zero-config in-browser and desktop SQL IDE powered by SQLite WebAssembly (sql.js), AST relational synthesis, cross-table invariant reconciliation, and Faker.js. Designed and built by Mrityunjai (@Mrityunjai-hue).
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <StudioBadge tone="info">Local-First WASM</StudioBadge>
                  <StudioBadge tone="success">MIT License</StudioBadge>
                  <StudioBadge>Zero Backend</StudioBadge>
                </div>
              </StudioCard>
            )}

            {section === 'updates' && (
              <div className="ex-settings-stack">
                <StudioCard className="ex-settings-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <div className="ex-row-title" style={{ fontSize: 15 }}>
                        ExNihilo SQL Studio v{APP_VERSION}
                      </div>
                      <div className="ex-row-desc">
                        {isTauri ? 'Windows Desktop App (Tauri v2 Auto-Updater)' : 'Web Studio (Live Vercel & Service Worker)'}
                      </div>
                    </div>
                    <StudioBadge
                      tone={
                        updateState.status === 'ready' || webLatestVersion
                          ? 'warning'
                          : updateState.status === 'error'
                            ? 'danger'
                            : 'success'
                      }
                    >
                      {updateState.status === 'checking'
                        ? 'Checking…'
                        : updateState.status === 'downloading'
                          ? `Downloading ${updateState.percent ?? 0}%`
                          : updateState.status === 'ready'
                            ? `v${updateState.version || ''} Ready`
                            : updateState.status === 'error'
                              ? 'Check Failed'
                              : webLatestVersion
                                ? `v${webLatestVersion} Available`
                                : 'Current'}
                    </StudioBadge>
                  </div>

                  {updateState.status === 'downloading' && (
                    <div style={{ height: 6, borderRadius: 999, background: 'var(--ex-bg-elevated)', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, Math.max(0, updateState.percent ?? 0))}%`,
                          background: 'var(--ex-accent)',
                          borderRadius: 999,
                          transition: 'width 0.2s linear',
                        }}
                      />
                    </div>
                  )}

                  {updateMessage && (
                    <div className="ex-row-desc" style={{ color: 'var(--ex-text-primary)', lineHeight: 1.55 }}>
                      {updateMessage}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {updateState.status === 'ready' ? (
                      <StudioButton
                        variant="primary"
                        size="sm"
                        onClick={() => void installReadyDesktopUpdate()}
                      >
                        ↻ Restart to Update
                      </StudioButton>
                    ) : (
                      <StudioButton
                        variant="primary"
                        size="sm"
                        disabled={updateState.status === 'checking' || updateState.status === 'downloading'}
                        onClick={async () => {
                          setUpdateState({ status: 'checking' });
                          setUpdateMessage(null);
                          setWebLatestVersion(null);
                          try {
                            if (isTauri) {
                              const status = await checkDesktopUpdate();
                              setUpdateCheckedAt(new Date().toLocaleTimeString());
                              if (status === 'up_to_date') {
                                setUpdateState({ status: 'idle' });
                                setUpdateMessage(`You're on the latest desktop release (v${APP_VERSION}).`);
                              } else if (status === 'ready') {
                                setUpdateState({ status: 'ready' });
                              } else if (status === 'checking') {
                                setUpdateMessage('Update check already in progress…');
                              } else {
                                setUpdateState({ status: 'idle' });
                                setUpdateMessage('Update check finished.');
                              }
                            } else {
                              if ('serviceWorker' in navigator) {
                                const regs = await navigator.serviceWorker.getRegistrations();
                                await Promise.all(regs.map((r) => r.update().catch(() => {})));
                              }
                              const res = await fetch(
                                'https://api.github.com/repos/Mrityunjai-hue/exnihilo-95/releases/latest',
                                { cache: 'no-store' }
                              );
                              if (!res.ok) throw new Error(`HTTP ${res.status}`);
                              const data = (await res.json()) as { tag_name?: string };
                              const tag = String(data?.tag_name || '').trim();
                              const cleanVer = tag.replace(/^(desktop-)?v/i, '');
                              setUpdateCheckedAt(new Date().toLocaleTimeString());
                              setUpdateState({ status: 'idle' });
                              if (tag && isNewerVersion(tag, APP_VERSION)) {
                                setWebLatestVersion(cleanVer);
                                setUpdateMessage(`A newer desktop release (v${cleanVer}) is available on GitHub Releases.`);
                              } else {
                                setUpdateMessage(`You're up to date on v${APP_VERSION}.`);
                              }
                            }
                          } catch (err) {
                            setUpdateState({ status: 'error' });
                            setUpdateMessage(err instanceof Error ? err.message : 'Unable to reach update server.');
                          }
                        }}
                      >
                        {updateState.status === 'checking' ? 'Checking…' : 'Check for Updates'}
                      </StudioButton>
                    )}

                    {webLatestVersion && (
                      <a href="/download" style={{ fontSize: 12.5, fontWeight: 600 }}>
                        Open Download Page →
                      </a>
                    )}
                    <a
                      href="https://github.com/Mrityunjai-hue/exnihilo-95/releases"
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: 12.5 }}
                    >
                      Release Notes →
                    </a>
                  </div>

                  {updateCheckedAt && (
                    <div style={{ fontSize: 11.5, color: 'var(--ex-text-muted)' }}>
                      Last checked at {updateCheckedAt}
                    </div>
                  )}
                </StudioCard>

                <StudioCard className="ex-settings-card">
                  <div className="ex-row-title">How Updates Work</div>
                  <div className="ex-row-desc" style={{ lineHeight: 1.6 }}>
                    <strong>Desktop App (.exe):</strong> Automatically checks signed GitHub Releases in the background and shows a <em>Restart to Update</em> pill in the top bar.<br />
                    <strong>Web Studio:</strong> Updates automatically on every deployment — reload anytime to pick up the newest Service Worker bundle.
                  </div>
                </StudioCard>
              </div>
            )}

            {section === 'uninstall' && (
              <div className="ex-settings-stack">
                <StudioCard className="ex-settings-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div className="ex-row-title">
                      {isTauri ? 'Uninstall Windows Desktop App' : 'Uninstall Web App / PWA'}
                    </div>
                    <StudioBadge tone="warning">System</StudioBadge>
                  </div>
                  <p className="ex-row-desc" style={{ lineHeight: 1.6, margin: 0 }}>
                    {isTauri
                      ? 'ExNihilo uses the standard Windows NSIS uninstaller. Open Windows Settings → Apps → Installed apps → ExNihilo 95 → Uninstall.'
                      : 'If installed as a PWA, open your browser menu (⋮) → Uninstall ExNihilo 95 (or remove it from your home screen on mobile).'}
                  </p>
                  {isTauri && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <StudioButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          navigator.clipboard?.writeText('start ms-settings:appsfeatures');
                          setCopiedUninstallCmd(true);
                          setTimeout(() => setCopiedUninstallCmd(false), 2200);
                        }}
                      >
                        {copiedUninstallCmd ? 'Copied Command!' : 'Copy Installed Apps Command'}
                      </StudioButton>
                      <span style={{ fontSize: 11.5, fontFamily: 'var(--ex-font-mono)', color: 'var(--ex-text-muted)' }}>
                        start ms-settings:appsfeatures
                      </span>
                    </div>
                  )}
                </StudioCard>

                <StudioCard className="ex-settings-card">
                  <div className="ex-row-title" style={{ color: 'var(--ex-danger)' }}>
                    Wipe All Local App Data & Reset
                  </div>
                  <p className="ex-row-desc" style={{ lineHeight: 1.6, margin: 0 }}>
                    Permanently deletes all local accounts, saved tabs, snippets, query history, cached offline assets, and stored API keys ({storageKb} KB), then reloads fresh.
                  </p>
                  {confirmWipe ? (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: 'var(--ex-danger)', fontWeight: 600 }}>
                        This cannot be undone.
                      </span>
                      <StudioButton size="sm" variant="ghost" onClick={() => setConfirmWipe(false)}>
                        Cancel
                      </StudioButton>
                      <StudioButton
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          try {
                            if ('serviceWorker' in navigator) {
                              const regs = await navigator.serviceWorker.getRegistrations();
                              await Promise.all(regs.map((r) => r.unregister()));
                            }
                            if ('caches' in window) {
                              const keys = await caches.keys();
                              await Promise.all(keys.map((k) => caches.delete(k)));
                            }
                            localStorage.clear();
                            sessionStorage.clear();
                          } catch {}
                          window.location.reload();
                        }}
                      >
                        Yes, Wipe & Reload
                      </StudioButton>
                    </div>
                  ) : (
                    <div>
                      <StudioButton size="sm" variant="danger" onClick={() => setConfirmWipe(true)}>
                        Wipe All Local Data
                      </StudioButton>
                    </div>
                  )}
                </StudioCard>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
