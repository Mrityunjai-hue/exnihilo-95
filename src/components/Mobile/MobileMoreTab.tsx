'use client';

/**
 * MobileMoreTab.tsx — Clean API Key Tab for Mobile (< 1024px)
 * Dedicated exclusively to user BYOK Gemini API key setup & privacy controls
 * in OG Windows 95 Classic Teal & Curved Silver style.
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
import {
  AlertHexIcon,
  EyeClosedIcon,
  EyeOpenIcon,
  KeyArtifactIcon,
  TrashCanIcon,
  VerifiedSealIcon,
} from '../Brand/ExIcons';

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
        padding: '58px 10px 18px 10px',
        backgroundColor: '#008080',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        boxSizing: 'border-box',
      }}
    >
      {/* OG Windows 95 Curved Window for API Key */}
      <div
        style={{
          backgroundColor: '#c0c0c0',
          borderRadius: '16px',
          borderTop: '2px solid #ffffff',
          borderLeft: '2px solid #ffffff',
          borderBottom: '2px solid #808080',
          borderRight: '2px solid #808080',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
            color: '#ffffff',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: 'bold',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <KeyArtifactIcon size={15} color="#ffffff" />
            <span>Personal Gemini API Key</span>
          </span>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: '10.5px',
              color: '#e0f2fe',
              textDecoration: 'underline',
              fontWeight: 600,
            }}
          >
            Get free key →
          </a>
        </div>

        <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div
            style={{
              padding: '8px 10px',
              borderRadius: '10px',
              backgroundColor: maskedKey ? '#dcfce7' : '#ece9d8',
              border: '1px solid #808080',
              fontSize: '11.5px',
              color: maskedKey ? '#166534' : '#111827',
              fontWeight: 600,
            }}
          >
            {maskedKey
              ? `Active personal key: ${maskedKey} (Unlimited AI Copilot)`
              : `${remaining}/5 free shared AI calls remaining today`}
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type={showKey ? 'text' : 'password'}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste AIzaSy... Gemini key"
              autoComplete="off"
              spellCheck={false}
              style={{
                flex: 1,
                minHeight: '44px',
                padding: '6px 10px',
                fontSize: '16px',
                backgroundColor: '#ffffff',
                color: '#000000',
                borderRadius: '10px',
                borderTop: '2px solid #808080',
                borderLeft: '2px solid #808080',
                borderBottom: '2px solid #ffffff',
                borderRight: '2px solid #ffffff',
                boxSizing: 'border-box',
              }}
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              title={showKey ? 'Hide key' : 'Show key'}
              style={{
                minWidth: '44px',
                minHeight: '44px',
                borderRadius: '10px',
                backgroundColor: '#d4d0c8',
                borderTop: '2px solid #ffffff',
                borderLeft: '2px solid #ffffff',
                borderBottom: '2px solid #808080',
                borderRight: '2px solid #808080',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#111827',
              }}
            >
              {showKey ? <EyeClosedIcon size={17} /> : <EyeOpenIcon size={17} />}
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
                    text: keyInput.trim() ? 'Verified & saved securely on this device.' : 'Key cleared.',
                  });
                  onKeyUpdated?.();
                } else {
                  setSavedNotice({
                    ok: false,
                    text: result.error || 'Invalid Gemini API key.',
                  });
                }
              }}
              style={{ flex: 1, minHeight: '44px', fontSize: '12px' }}
            >
              <VerifiedSealIcon size={14} color="#ffffff" />
              <span>{isValidating ? 'Verifying Key...' : 'Verify & Save Key'}</span>
            </button>

            {maskedKey && (
              <button
                type="button"
                className="ex-pill-btn"
                onClick={() => {
                  removeUserApiKey();
                  setKeyInput('');
                  setShowKey(false);
                  setSavedNotice({ ok: true, text: 'Key removed from this browser.' });
                  onKeyUpdated?.();
                }}
                style={{ minHeight: '44px', padding: '0 14px', color: '#b91c1c', fontSize: '11.5px' }}
              >
                <TrashCanIcon size={14} color="#b91c1c" />
                <span>Remove</span>
              </button>
            )}
          </div>

          {savedNotice && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: savedNotice.ok ? '#15803d' : '#b91c1c', fontWeight: 'bold' }}>
              {savedNotice.ok ? <VerifiedSealIcon size={13} color="#15803d" /> : <AlertHexIcon size={13} color="#b91c1c" />}
              <span>{savedNotice.text}</span>
            </div>
          )}

          <div
            style={{
              fontSize: '10px',
              color: '#374151',
              lineHeight: 1.4,
              backgroundColor: '#ece9d8',
              padding: '8px 10px',
              borderRadius: '10px',
              border: '1px solid #a3a3a3',
            }}
          >
            {API_KEY_PRIVACY_DISCLOSURE}
          </div>
        </div>
      </div>
    </div>
  );
};
