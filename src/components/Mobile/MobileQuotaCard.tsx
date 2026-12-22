'use client';

/**
 * MobileQuotaCard.tsx — Inline Flagship BYOK Quota Card in Mobile Chat Stream
 */

import React, { useState } from 'react';
import {
  API_KEY_PRIVACY_DISCLOSURE,
  getMaskedApiKey,
  removeUserApiKey,
  verifyAndSaveUserApiKey,
} from '../../utils/apiQuota';

interface MobileQuotaCardProps {
  onKeySaved?: () => void;
}

export const MobileQuotaCard: React.FC<MobileQuotaCardProps> = ({ onKeySaved }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savedMasked, setSavedMasked] = useState(() => getMaskedApiKey());
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState('');

  const handleSave = async () => {
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    setValidationError('');
    setIsValidating(true);
    const result = await verifyAndSaveUserApiKey(trimmed);
    setIsValidating(false);
    if (!result.ok) {
      setValidationError(result.error || 'Invalid Gemini API key.');
      return;
    }
    setSavedMasked(getMaskedApiKey(trimmed));
    setKeyDraft('');
    setIsEditing(false);
    onKeySaved?.();
  };

  if (savedMasked) {
    return (
      <div
        style={{
          padding: '12px 14px',
          background: 'var(--m-ok-soft)',
          border: '1px solid rgba(52, 211, 153, 0.25)',
          borderRadius: '16px',
          maxWidth: '94%',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', fontWeight: 600, color: 'var(--m-ok)' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
          <span>Key saved ({savedMasked}). Copilot is now unlimited.</span>
        </div>
        <button
          type="button"
          className="ex-pill-danger"
          onClick={() => { removeUserApiKey(); setSavedMasked(''); setKeyDraft(''); }}
          style={{ alignSelf: 'flex-start', minHeight: '30px' }}
        >
          Remove Key
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        background: 'var(--m-elev)',
        border: '1px solid var(--m-hair-strong)',
        borderRadius: '18px',
        width: '100%',
        padding: '13px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--m-ink)', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--m-kw)" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="8" cy="14" r="4" /><path d="m11 11 9-9" /><path d="m16 6 3 3" />
          </svg>
          5 Free AI Calls Used Today
        </span>
        <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" style={{ fontSize: '11px', color: 'var(--m-accent)', textDecoration: 'none', fontWeight: 550 }}>
          Get key →
        </a>
      </div>

      <div style={{ fontSize: '12px', color: 'var(--m-ink-2)', lineHeight: 1.48 }}>
        Add your free Gemini API key for unlimited Copilot. SQL queries always run offline without a key.
      </div>

      {isEditing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', height: '42px', padding: '0 6px 0 11px', borderRadius: '11px', background: 'var(--m-bg)', border: '1px solid var(--m-hair-strong)' }}>
            <input
              type={showKey ? 'text' : 'password'}
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="Paste AIzaSy… key"
              autoComplete="off"
              spellCheck={false}
              style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: '16px', fontFamily: 'var(--m-mono)', color: 'var(--m-ink)' }}
            />
            <button type="button" onClick={() => setShowKey((v) => !v)} className="ex-m-act" style={{ width: '32px', height: '32px', justifyContent: 'center' }} aria-label="Toggle key visibility">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>
            </button>
          </div>
          <div style={{ display: 'flex', gap: '7px' }}>
            <button type="button" className="ex-pill-primary" onClick={handleSave} disabled={!keyDraft.trim() || isValidating} style={{ flex: 1, minHeight: '36px' }}>
              {isValidating ? 'Verifying…' : 'Verify & Save'}
            </button>
            <button type="button" className="ex-pill-btn" onClick={() => { setIsEditing(false); setValidationError(''); }} style={{ minHeight: '36px', padding: '0 14px' }}>
              Cancel
            </button>
          </div>
          {validationError && <div style={{ fontSize: '11px', color: 'var(--m-danger)', fontWeight: 550 }}>{validationError}</div>}
        </div>
      ) : (
        <button type="button" className="ex-pill-primary" onClick={() => setIsEditing(true)} style={{ width: '100%', minHeight: '38px' }}>
          Add My Gemini Key
        </button>
      )}

      <div style={{ fontSize: '10.5px', color: 'var(--m-ink-3)', lineHeight: 1.4 }}>
        {API_KEY_PRIVACY_DISCLOSURE}
      </div>
    </div>
  );
};
