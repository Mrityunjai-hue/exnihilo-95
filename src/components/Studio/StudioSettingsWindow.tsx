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
  removeUserApiKey,
  verifyAndSaveUserApiKey,
} from '../../utils/apiQuota';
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
  | 'about';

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
    setKeyStatus(null);
    setAuthMsg(null);
    setCookieSavedMsg(null);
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
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
                    <StudioCard className="ex-profile-card">
                      <div className="ex-profile-avatar">
                        {(auth.currentUser.displayName || auth.currentUser.usernameNorm).slice(0, 1).toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ex-row-title">{auth.currentUser.displayName}</div>
                        <div className="ex-row-desc">@{auth.currentUser.usernameNorm} · {auth.currentUser.email}</div>
                      </div>
                      <StudioBadge tone="success">Local Keychain</StudioBadge>
                    </StudioCard>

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
                      <StudioButton
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          const r = await auth.deleteAccount();
                          setAuthMsg(r.success ? { text: 'Local account deleted.', tone: 'ok' } : { text: r.error || 'Delete failed.', tone: 'err' });
                        }}
                      >
                        Delete Local Account
                      </StudioButton>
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
              <StudioCard className="ex-settings-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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
                    style={{ flex: 1 }}
                  />
                  <StudioButton variant="primary" size="sm" onClick={handleSaveKey}>
                    Verify & Save
                  </StudioButton>
                </div>
                {keyStatus && <div style={{ fontSize: 12, color: 'var(--ex-info)' }}>{keyStatus}</div>}
              </StudioCard>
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
                  ExNihilo SQL Studio v2.3.1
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
          </div>
        </div>
      </div>
    </div>
  );
};
