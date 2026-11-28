'use client';

/**
 * MobileMoreTab.tsx — Native Mobile Settings, Dialect, Theme, API Key & Export Tab
 */

import React, { useState } from 'react';
import type { Dialect } from '../../engine/parser';
import { THEME_PRESETS, useTheme } from '../../hooks/useTheme';
import {
  API_KEY_PRIVACY_DISCLOSURE,
  getMaskedApiKey,
  getUserApiKey,
  remainingSharedCalls,
  removeUserApiKey,
  setUserApiKey,
} from '../../utils/apiQuota';

interface MobileMoreTabProps {
  dialect: Dialect;
  onDialectChange: (d: Dialect) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  crtEnabled?: boolean;
  onToggleCrt?: () => void;
  onOpenSnapshots: () => void;
  onExportSqlite: () => void;
  onClearHistory: () => void;
  onResetKernel: () => void;
  onSwitchToDesktop: () => void;
}

const DIALECTS: Array<{ id: Dialect; label: string }> = [
  { id: 'SQLite', label: 'SQLite WASM' },
  { id: 'PostgreSQL', label: 'PostgreSQL' },
  { id: 'MySQL', label: 'MySQL' },
  { id: 'SSMS', label: 'SQL Server (T-SQL)' },
];

export const MobileMoreTab: React.FC<MobileMoreTabProps> = ({
  dialect,
  onDialectChange,
  isMuted,
  onToggleMute,
  crtEnabled,
  onToggleCrt,
  onOpenSnapshots,
  onExportSqlite,
  onClearHistory,
  onResetKernel,
  onSwitchToDesktop,
}) => {
  const { activeTheme, setTheme } = useTheme();
  const [keyInput, setKeyInput] = useState(() => getUserApiKey());
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const maskedKey = getMaskedApiKey();
  const remaining = remainingSharedCalls();

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        padding: '54px 10px 18px 10px',
        backgroundColor: '#f1f5f9',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        boxSizing: 'border-box',
      }}
    >
      {/* SQL Dialect */}
      <div className="win95-window" style={{ padding: '10px' }}>
        <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#000080', marginBottom: '6px' }}>
          ⚡ Active SQL Dialect
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
          {DIALECTS.map((d) => (
            <button
              key={d.id}
              type="button"
              className="win95-button"
              onClick={() => onDialectChange(d.id)}
              style={{
                minHeight: '44px',
                fontSize: '11px',
                fontWeight: dialect === d.id ? 'bold' : 'normal',
                backgroundColor: dialect === d.id ? '#dbeafe' : undefined,
                borderColor: dialect === d.id ? '#000080' : undefined,
              }}
            >
              {dialect === d.id ? '✓ ' : ''}{d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Gemini API Key (BYOK) */}
      <div className="win95-window" style={{ padding: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#6b21a8' }}>
            🔑 Personal Gemini API Key
          </span>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: '10px', color: '#0000ee', textDecoration: 'underline' }}
          >
            Get free key →
          </a>
        </div>
        <div style={{ fontSize: '10px', color: '#475569', marginBottom: '6px' }}>
          {maskedKey
            ? `Saved: ${maskedKey} (Unlimited AI Copilot)`
            : `${remaining}/5 free shared AI calls remaining today`}
        </div>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
          <input
            type={showKey ? 'text' : 'password'}
            className="win95-sunken"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="AIzaSy..."
            autoComplete="off"
            spellCheck={false}
            style={{
              flex: 1,
              minHeight: '44px',
              padding: '6px 8px',
              fontSize: '16px',
              backgroundColor: '#fff',
              color: '#000',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="button"
            className="win95-button"
            onClick={() => setShowKey((v) => !v)}
            style={{ minWidth: '44px', minHeight: '44px', fontSize: '14px' }}
            title={showKey ? 'Hide key' : 'Show key'}
          >
            {showKey ? '🙈' : '👁'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className="win95-button"
            style={{ flex: 1, minHeight: '44px', fontWeight: 'bold', fontSize: '11px', color: '#15803d' }}
            onClick={() => {
              setUserApiKey(keyInput);
              setSavedNotice(keyInput.trim() ? 'Key saved on this device.' : 'Key cleared.');
              setTimeout(() => setSavedNotice(''), 2500);
            }}
          >
            💾 Save Key
          </button>
          {maskedKey && (
            <button
              type="button"
              className="win95-button"
              style={{ minHeight: '44px', fontSize: '11px', color: '#b91c1c', padding: '0 10px' }}
              onClick={() => {
                removeUserApiKey();
                setKeyInput('');
                setShowKey(false);
                setSavedNotice('Key removed.');
                setTimeout(() => setSavedNotice(''), 2500);
              }}
            >
              🗑 Remove Key
            </button>
          )}
        </div>
        {savedNotice && (
          <div style={{ fontSize: '10px', color: '#15803d', fontWeight: 'bold', marginTop: '4px' }}>
            ✓ {savedNotice}
          </div>
        )}
        <div style={{ fontSize: '9.5px', color: '#475569', marginTop: '6px', lineHeight: 1.35 }}>
          {API_KEY_PRIVACY_DISCLOSURE}
        </div>
      </div>

      {/* Theme Picker */}
      <div className="win95-window" style={{ padding: '10px' }}>
        <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#000080', marginBottom: '6px' }}>
          🎨 Theme Skin
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
          {THEME_PRESETS.map((t) => (
            <button
              key={t.id}
              type="button"
              className="win95-button"
              onClick={() => setTheme(t.id)}
              style={{
                minHeight: '44px',
                fontSize: '10.5px',
                fontWeight: activeTheme === t.id ? 'bold' : 'normal',
                backgroundColor: activeTheme === t.id ? '#dbeafe' : undefined,
              }}
            >
              {activeTheme === t.id ? '✓ ' : ''}{t.name.split(' ')[0]}
            </button>
          ))}
        </div>
      </div>

      {/* Utilities & Workspace */}
      <div className="win95-window" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#000080', marginBottom: '2px' }}>
          🛠️ Tools & Workspace
        </div>
        {onToggleCrt && (
          <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px' }} onClick={onToggleCrt}>
            📺 CRT Scanline Filter: {crtEnabled ? 'ON' : 'OFF'}
          </button>
        )}
        <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px' }} onClick={onToggleMute}>
          {isMuted ? '🔇 Sound Effects: MUTED' : '🔊 Sound Effects: ON'}
        </button>
        <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px' }} onClick={onOpenSnapshots}>
          💾 Checkpoints & Savepoints
        </button>
        <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px' }} onClick={onExportSqlite}>
          📦 Export SQLite Database (.sqlite)
        </button>
        <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px' }} onClick={onSwitchToDesktop}>
          🖥️ Switch to Desktop IDE Studio
        </button>
        <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px', color: '#b91c1c' }} onClick={onClearHistory}>
          🗑️ Clear Chat History
        </button>
        <button type="button" className="win95-button" style={{ minHeight: '44px', fontSize: '11px', color: '#b91c1c' }} onClick={onResetKernel}>
          🔄 Reset In-Memory Database
        </button>
      </div>
    </div>
  );
};
