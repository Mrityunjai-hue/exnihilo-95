'use client';

/**
 * MobileQuotaCard.tsx — Inline BYOK Courtesy Quota Card in Mobile Chat Stream
 * Privacy & Security Invariants:
 * - type="password" input with show/hide toggle
 * - Last-4 masked display when a key is saved
 * - Explicit Remove Key control + verbatim disclosure text
 */

import React, { useState } from 'react';
import {
  API_KEY_PRIVACY_DISCLOSURE,
  getMaskedApiKey,
  removeUserApiKey,
  setUserApiKey,
} from '../../utils/apiQuota';

interface MobileQuotaCardProps {
  onKeySaved?: () => void;
}

export const MobileQuotaCard: React.FC<MobileQuotaCardProps> = ({ onKeySaved }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savedMasked, setSavedMasked] = useState(() => getMaskedApiKey());

  const handleSave = () => {
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    setUserApiKey(trimmed);
    setSavedMasked(getMaskedApiKey(trimmed));
    setKeyDraft('');
    setIsEditing(false);
    onKeySaved?.();
  };

  const handleRemove = () => {
    removeUserApiKey();
    setSavedMasked('');
    setKeyDraft('');
  };

  if (savedMasked) {
    return (
      <div
        className="win95-window"
        style={{
          padding: '10px',
          backgroundColor: '#dcfce7',
          border: '2px outset #86efac',
          borderRadius: '14px 14px 14px 3px',
          maxWidth: '92%',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        <div style={{ fontSize: '11.5px', fontWeight: 'bold', color: '#166534' }}>
          ✅ Key saved ({savedMasked}). AI Copilot is now unlimited for you.
        </div>
        <button
          type="button"
          className="win95-button"
          onClick={handleRemove}
          style={{ alignSelf: 'flex-start', minHeight: '36px', fontSize: '10.5px', color: '#b91c1c', padding: '0 8px' }}
        >
          🗑 Remove Key
        </button>
      </div>
    );
  }

  return (
    <div
      className="win95-window"
      style={{
        padding: '12px',
        backgroundColor: '#faf5ff',
        border: '2px outset #c084fc',
        borderRadius: '16px 16px 16px 3px',
        maxWidth: '94%',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.14)',
      }}
    >
      <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#6b21a8' }}>
        ✨ You&apos;ve used your 5 free AI calls today
      </div>
      <div style={{ fontSize: '11px', color: '#334155', lineHeight: 1.4 }}>
        Add your free Gemini API key to keep using Copilot AI. SQL execution continues to work without a key.
      </div>

      {isEditing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '4px' }}>
            <input
              type={showKey ? 'text' : 'password'}
              className="win95-sunken"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="Paste AIzaSy... key"
              autoComplete="off"
              spellCheck={false}
              style={{
                flex: 1,
                minHeight: '44px',
                padding: '6px 8px',
                fontSize: '16px',
                backgroundColor: '#ffffff',
                color: '#000000',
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
              onClick={handleSave}
              disabled={!keyDraft.trim()}
              style={{ flex: 1, minHeight: '42px', fontWeight: 'bold', fontSize: '11px', color: '#15803d' }}
            >
              💾 Save Key
            </button>
            <button
              type="button"
              className="win95-button"
              onClick={() => setIsEditing(false)}
              style={{ minHeight: '42px', fontSize: '11px', padding: '0 10px' }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="win95-button"
            onClick={() => setIsEditing(true)}
            style={{ flex: 1, minHeight: '44px', fontWeight: 'bold', fontSize: '11px', color: '#6b21a8' }}
          >
            🔑 Add My Gemini Key
          </button>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="win95-button"
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 10px',
              fontSize: '11px',
              textDecoration: 'none',
              color: '#000080',
              fontWeight: 600,
              boxSizing: 'border-box',
            }}
          >
            Get a free key →
          </a>
        </div>
      )}

      <div style={{ fontSize: '9.5px', color: '#475569', lineHeight: 1.35 }}>
        {API_KEY_PRIVACY_DISCLOSURE}
      </div>
    </div>
  );
};
