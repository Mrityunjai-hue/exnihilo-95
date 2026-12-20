'use client';

/**
 * StudioOverlays.tsx — Complete Native Studio Modals & Overlays
 *
 * Replaces legacy Win95 popups inside Studio:
 * - Dialect Translator Modal (custom StudioDropdown source/target pickers)
 * - Share Query Link Modal
 * - Settings, Preferences, BYOK API Key, Shortcuts & About Modal
 * - Command Palette (⌘K)
 */

import React, { useEffect, useMemo, useState } from 'react';
import type { Dialect } from '../../engine/parser';
import {
  translateDialect,
  type SourceDialect,
  type TargetDialect,
} from '../../engine/dialect_translator';
import { encodeSharePayload } from '../../utils/shareEncoder';
import {
  getMaskedApiKey,
  getUserApiKey,
  removeUserApiKey,
  verifyAndSaveUserApiKey,
} from '../../utils/apiQuota';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDropdown,
  StudioInput,
  StudioModal,
  StudioSegmented,
  StudioSwitch,
  StudioTextarea,
} from './ui';

/* ── 1. Dialect Translator Modal ──────────────────────────────────────────── */
const SOURCE_OPTS: { value: SourceDialect; label: string }[] = [
  { value: 'Auto-Detect', label: 'Auto-Detect' },
  { value: 'PostgreSQL', label: 'PostgreSQL' },
  { value: 'MySQL', label: 'MySQL' },
  { value: 'SQLite', label: 'SQLite' },
  { value: 'TransactSQL', label: 'SQL Server (T-SQL)' },
  { value: 'Oracle', label: 'Oracle' },
  { value: 'Snowflake', label: 'Snowflake' },
];

const TARGET_OPTS: { value: TargetDialect; label: string }[] = [
  { value: 'PostgreSQL', label: 'PostgreSQL' },
  { value: 'MySQL', label: 'MySQL' },
  { value: 'SQLite', label: 'SQLite' },
  { value: 'TransactSQL', label: 'SQL Server (T-SQL)' },
  { value: 'Oracle', label: 'Oracle' },
];

export interface StudioTranslateModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSql: string;
  currentDialect: Dialect;
  onApply: (sql: string, target: Dialect) => void;
  onOpenNewTab: (sql: string, title: string, target: Dialect) => void;
}

export const StudioTranslateModal: React.FC<StudioTranslateModalProps> = ({
  isOpen,
  onClose,
  currentSql,
  currentDialect,
  onApply,
  onOpenNewTab,
}) => {
  const [source, setSource] = useState<SourceDialect>('Auto-Detect');
  const [target, setTarget] = useState<TargetDialect>(
    currentDialect === 'SSMS' ? 'PostgreSQL' : 'TransactSQL'
  );
  const [inputSql, setInputSql] = useState(currentSql);

  useEffect(() => {
    if (isOpen) setInputSql(currentSql);
  }, [isOpen, currentSql]);

  const result = useMemo(
    () => translateDialect(inputSql, target, source),
    [inputSql, target, source]
  );

  const mapToDialect = (t: TargetDialect): Dialect =>
    t === 'TransactSQL' ? 'SSMS' : t === 'Oracle' ? 'PostgreSQL' : t;

  return (
    <StudioModal
      isOpen={isOpen}
      title="Dialect Translator"
      subtitle="Transpile SQL cleanly across engines using the local AST engine"
      onClose={onClose}
      width={780}
      footer={
        <>
          <StudioButton variant="secondary" onClick={onClose}>
            Cancel
          </StudioButton>
          <StudioButton
            variant="secondary"
            onClick={() => {
              onOpenNewTab(result.translatedSql, `${target.toLowerCase()}.sql`, mapToDialect(target));
              onClose();
            }}
          >
            Open in New Tab
          </StudioButton>
          <StudioButton
            variant="primary"
            onClick={() => {
              onApply(result.translatedSql, mapToDialect(target));
              onClose();
            }}
          >
            Apply to Editor
          </StudioButton>
        </>
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <StudioDropdown value={source} options={SOURCE_OPTS} onChange={setSource} ariaLabel="Source dialect" />
        <span style={{ color: 'var(--ex-text-muted)', fontSize: 13 }}>→</span>
        <StudioDropdown value={target} options={TARGET_OPTS} onChange={setTarget} ariaLabel="Target dialect" />
        <StudioBadge tone="info">Detected: {result.sourceDialect}</StudioBadge>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ex-text-muted)' }}>Source SQL</span>
          <StudioTextarea
            value={inputSql}
            onChange={(e) => setInputSql(e.target.value)}
            style={{ minHeight: 200, fontFamily: 'var(--ex-font-mono)' }}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ex-text-muted)' }}>{target} Output</span>
          <pre className="ex-code-block" style={{ minHeight: 200, flex: 1 }}>
            {result.translatedSql || '-- Enter SQL on the left'}
          </pre>
        </div>
      </div>

      {result.transformations.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {result.transformations.map((t, i) => (
            <StudioBadge key={i} tone="neutral">
              {t}
            </StudioBadge>
          ))}
        </div>
      )}
    </StudioModal>
  );
};

/* ── 2. Share Query Modal ─────────────────────────────────────────────────── */
export interface StudioShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  sql: string;
  dialect: Dialect;
  title: string;
  onCopy: (msg: string) => void;
}

export const StudioShareModal: React.FC<StudioShareModalProps> = ({
  isOpen,
  onClose,
  sql,
  dialect,
  title,
  onCopy,
}) => {
  const [autoRun, setAutoRun] = useState(true);
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined' || !isOpen) return '';
    const hash = encodeSharePayload({ queryText: sql, dialect, title, autoRun });
    return `${window.location.origin}/${hash}`;
  }, [isOpen, sql, dialect, title, autoRun]);

  return (
    <StudioModal
      isOpen={isOpen}
      title="Share Query"
      subtitle="Zero-server compressed link — runs entirely in the recipient's browser"
      onClose={onClose}
      width={540}
      footer={
        <>
          <StudioButton variant="secondary" onClick={onClose}>
            Done
          </StudioButton>
          <StudioButton
            variant="primary"
            onClick={() => {
              if (navigator.clipboard && shareUrl) {
                navigator.clipboard.writeText(shareUrl);
                onCopy('Share link copied to clipboard');
              }
            }}
          >
            Copy Share Link
          </StudioButton>
        </>
      }
    >
      <StudioInput readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} />
      <div className="ex-settings-row" style={{ border: 'none', paddingBottom: 0 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ex-text-primary)' }}>
            Auto-run on open
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--ex-text-muted)' }}>
            Synthesize tables and display results immediately for the viewer.
          </div>
        </div>
        <StudioSwitch checked={autoRun} onChange={setAutoRun} ariaLabel="Auto-run query on open" />
      </div>
    </StudioModal>
  );
};

/* ── 3. Settings, Preferences, Shortcuts & About Modal ────────────────────── */
export interface StudioSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  studioTheme: 'dark' | 'light';
  onThemeChange: (next: 'dark' | 'light') => void;
  activeThemeLabel?: string;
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

type SettingsTab = 'general' | 'ai' | 'shortcuts' | 'about';

export const StudioSettingsModal: React.FC<StudioSettingsModalProps> = ({
  isOpen,
  onClose,
  studioTheme,
  onThemeChange,
  activeThemeLabel,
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
  const [tab, setTab] = useState<SettingsTab>('general');
  const [apiKey, setApiKey] = useState('');
  const [savedMasked, setSavedMasked] = useState('');
  const [keyStatus, setKeyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const key = getUserApiKey();
    setApiKey(key);
    setSavedMasked(getMaskedApiKey(key));
    setKeyStatus(null);
  }, [isOpen]);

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
      setKeyStatus('Key verified and stored locally in browser.');
    } else {
      setKeyStatus(res.error || 'Key rejected by Google AI Studio.');
    }
  };

  return (
    <StudioModal
      isOpen={isOpen}
      title="Settings"
      subtitle="Preferences, AI key, keyboard shortcuts, and workspace controls"
      onClose={onClose}
      width={620}
    >
      <StudioSegmented<SettingsTab>
        activeId={tab}
        onChange={setTab}
        items={[
          { id: 'general', label: 'General' },
          { id: 'ai', label: 'AI & Keys' },
          { id: 'shortcuts', label: 'Shortcuts' },
          { id: 'about', label: 'About' },
        ]}
      />

      {tab === 'general' && (
        <div>
          <div className="ex-settings-row">
            <div>
              <div style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>Appearance</div>
              <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>
                {activeThemeLabel ? `Active: ${activeThemeLabel}. ` : ''}Switch base mode or browse Marketplace themes.
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StudioSegmented<'dark' | 'light'>
                activeId={studioTheme}
                onChange={onThemeChange}
                items={[
                  { id: 'dark', label: 'Dark' },
                  { id: 'light', label: 'Light' },
                ]}
              />
              {onOpenMarketplaceThemes && (
                <StudioButton size="sm" variant="secondary" onClick={onOpenMarketplaceThemes}>
                  More Themes…
                </StudioButton>
              )}
            </div>
          </div>

          {onFontSizeChange && (
            <div className="ex-settings-row">
              <div>
                <div style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>Editor Font Size</div>
                <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Use Ctrl+= / Ctrl+- anytime to zoom the SQL editor.</div>
              </div>
              <StudioDropdown<number>
                align="right"
                value={Math.round(fontSize)}
                onChange={(v) => onFontSizeChange(v)}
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
              <div style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>Default SQL Dialect</div>
              <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Controls syntax highlighting, autocomplete, and transpilation.</div>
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
              <div style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>Synthetic Rows Per Table</div>
              <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Default row volume generated when querying missing tables.</div>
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

          <div className="ex-settings-row">
            <div>
              <div style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>Soft Wrap Editor Lines</div>
              <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Wrap long SQL queries inside the editor canvas.</div>
            </div>
            <StudioSwitch checked={wrapLines} onChange={onWrapLinesChange} ariaLabel="Soft wrap editor lines" />
          </div>

          <div className="ex-settings-row">
            <div>
              <div style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>Classic Windows 95 Mode</div>
              <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Switch to the nostalgic multi-window Windows 95 desktop.</div>
            </div>
            <StudioSwitch checked={false} onChange={(v) => v && onSwitchToClassic()} ariaLabel="Enable Classic Win95 Mode" />
          </div>

          <div className="ex-settings-row">
            <div>
              <div style={{ fontWeight: 500, color: 'var(--ex-danger)' }}>Reset In-Memory Database</div>
              <div style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Drops all synthesized and imported tables from the session.</div>
            </div>
            <StudioButton size="sm" variant="danger" onClick={onResetDatabase}>
              Reset Database
            </StudioButton>
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <StudioCard style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontWeight: 600, color: 'var(--ex-text-primary)' }}>Gemini API Key (BYOK)</div>
            <StudioBadge tone={savedMasked ? 'success' : 'neutral'}>
              {savedMasked ? `Saved ${savedMasked}` : 'Shared Quota'}
            </StudioBadge>
          </div>
          <div style={{ fontSize: 12, color: 'var(--ex-text-muted)', lineHeight: 1.55 }}>
            Your key is stored only in your local browser storage and verified before saving. Clear it to fall back to the daily free quota.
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

      {tab === 'shortcuts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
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
              <span style={{ color: 'var(--ex-text-primary)', fontSize: 13 }}>{label}</span>
              <span className="ex-kbd">{keys}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'about' && (
        <StudioCard style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ex-text-primary)' }}>
            ExNihilo SQL Studio v2.3.1
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ex-text-secondary)', lineHeight: 1.6 }}>
            Zero-config in-browser and desktop SQL IDE powered by SQLite WebAssembly (`sql.js`), AST relational synthesis, and Faker.js. All data stays 100% local in your browser or desktop app.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <StudioBadge tone="info">Local-First WASM</StudioBadge>
            <StudioBadge tone="success">MIT License</StudioBadge>
            <StudioBadge>Zero Backend Required</StudioBadge>
          </div>
        </StudioCard>
      )}
    </StudioModal>
  );
};
