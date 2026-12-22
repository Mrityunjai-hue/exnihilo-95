'use client';

/**
 * MobileMoreTab.tsx — Flagship Gemini API Key Tab (Exact Preview Match)
 */

import React, { useState } from 'react';
import {
  API_KEY_PRIVACY_DISCLOSURE,
  getMaskedApiKey,
  getUserApiKey,
  remainingSharedCalls,
  removeUserApiKey,
  verifyAndSaveUserApiKey,
} from '../../utils/apiQuota';

interface MobileApiKeyTabProps {
  onKeyUpdated?: () => void;
}

export const MobileMoreTab: React.FC<MobileApiKeyTabProps> = ({ onKeyUpdated }) => {
  const [keyInput, setKeyInput] = useState(() => getUserApiKey());
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const maskedKey = getMaskedApiKey();
  const remaining = remainingSharedCalls();

  return (
    <div
      className="ex-flow-stage"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        padding: 'calc(58px + env(safe-area-inset-top, 0px)) 14px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ padding: '0 2px' }}>
        <div style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--m-ink)' }}>
          API Key
        </div>
        <div style={{ fontSize: '12.5px', color: 'var(--m-ink-3)', marginTop: '3px' }}>
          Bring your free Gemini key for unlimited Copilot. SQL always runs offline.
        </div>
      </div>

      <div
        style={{
          background: 'var(--m-elev)',
          borderRadius: '18px',
          border: '1px solid var(--m-hair)',
          padding: '15px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--m-ink)', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--m-kw)" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="8" cy="14" r="4" /><path d="m11 11 9-9" /><path d="m16 6 3 3" />
            </svg>
            Gemini API Key
          </span>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: '11.5px', color: 'var(--m-accent)', textDecoration: 'none', fontWeight: 550 }}
          >
            Get key →
          </a>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '9px 11px',
            borderRadius: '12px',
            background: maskedKey ? 'var(--m-ok-soft)' : 'var(--m-accent-soft)',
            color: maskedKey ? 'var(--m-ok)' : 'var(--m-accent)',
            fontSize: '11.5px',
            fontWeight: 600,
          }}
        >
          {maskedKey ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
          )}
          <span>{maskedKey ? `Active · ${maskedKey} · Unlimited AI` : `${remaining}/5 free shared AI calls left today`}</span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            height: '44px',
            padding: '0 6px 0 12px',
            borderRadius: '12px',
            background: 'var(--m-bg)',
            border: '1px solid var(--m-hair-strong)',
          }}
        >
          <input
            type={showKey ? 'text' : 'password'}
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="AIzaSy…"
            autoComplete="off"
            spellCheck={false}
            style={{
              flex: 1,
              minWidth: 0,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: '16px',
              fontFamily: 'var(--m-mono)',
              color: 'var(--m-ink)',
            }}
          />
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            aria-label={showKey ? 'Hide key' : 'Show key'}
            className="ex-m-act"
            style={{ width: '34px', height: '34px', justifyContent: 'center', color: 'var(--m-ink-3)' }}
          >
            {showKey ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2M1 1l22 22" /></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="ex-pill-primary"
            disabled={isValidating}
            onClick={async () => {
              setSavedNotice(null);
              setIsValidating(true);
              const result = await verifyAndSaveUserApiKey(keyInput);
              setIsValidating(false);
              if (result.ok) {
                setSavedNotice({
                  ok: true,
                  text: keyInput.trim() ? 'Verified and saved locally on this device.' : 'Key cleared.',
                });
                onKeyUpdated?.();
              } else {
                setSavedNotice({ ok: false, text: result.error || 'Invalid Gemini API key.' });
              }
            }}
            style={{ flex: 1, minHeight: '40px', fontSize: '12.5px' }}
          >
            {isValidating ? 'Verifying…' : 'Verify & Save'}
          </button>

          {maskedKey && (
            <button
              type="button"
              className="ex-pill-danger"
              onClick={() => {
                removeUserApiKey();
                setKeyInput('');
                setShowKey(false);
                setSavedNotice({ ok: true, text: 'Key removed from this browser.' });
                onKeyUpdated?.();
              }}
              style={{ minHeight: '40px', padding: '0 16px', fontSize: '12.5px' }}
            >
              Remove
            </button>
          )}
        </div>

        {savedNotice && (
          <div style={{ fontSize: '11.5px', fontWeight: 550, color: savedNotice.ok ? 'var(--m-ok)' : 'var(--m-danger)' }}>
            {savedNotice.text}
          </div>
        )}
      </div>

      <div
        style={{
          fontSize: '11.5px',
          color: 'var(--m-ink-3)',
          lineHeight: 1.55,
          padding: '12px 14px',
          borderRadius: '14px',
          background: 'var(--m-elev)',
          border: '1px solid var(--m-hair)',
        }}
      >
        {API_KEY_PRIVACY_DISCLOSURE}
      </div>
    </div>
  );
};
