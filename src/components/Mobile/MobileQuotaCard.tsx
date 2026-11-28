'use client';

/**
 * MobileQuotaCard.tsx — Inline BYOK Courtesy Quota Card in Mobile Chat Stream
 * Styled in OG Windows 95 Classic Silver & Navy with smooth curves.
 */

import React, { useState } from 'react';
import {
  API_KEY_PRIVACY_DISCLOSURE,
  getMaskedApiKey,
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

  const handleRemove = () => {
    removeUserApiKey();
    setSavedMasked('');
    setKeyDraft('');
  };

  if (savedMasked) {
    return (
      <div
        style={{
          padding: '10px 12px',
          backgroundColor: '#dcfce7',
          borderTop: '2px solid #ffffff',
          borderLeft: '2px solid #ffffff',
          borderBottom: '2px solid #166534',
          borderRight: '2px solid #166534',
          borderRadius: '16px 16px 16px 4px',
          maxWidth: '92%',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 'bold', color: '#166534' }}>
          <VerifiedSealIcon size={15} color="#166534" />
          <span>Key saved ({savedMasked}). AI Copilot is now unlimited for you.</span>
        </div>
        <button
          type="button"
          className="ex-pill-btn"
          onClick={handleRemove}
          style={{ alignSelf: 'flex-start', minHeight: '34px', color: '#b91c1c', padding: '0 12px' }}
        >
          <TrashCanIcon size={13} color="#b91c1c" />
          <span>Remove Key</span>
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: '#c0c0c0',
        borderTop: '2px solid #ffffff',
        borderLeft: '2px solid #ffffff',
        borderBottom: '2px solid #808080',
        borderRight: '2px solid #808080',
        borderRadius: '16px 16px 16px 4px',
        maxWidth: '94%',
        overflow: 'hidden',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.18)',
      }}
    >
        <div
          style={{
            background: 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
            color: '#ffffff',
            padding: '6px 10px',
            fontSize: '11px',
            fontWeight: 'bold',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <KeyArtifactIcon size={14} color="#ffffff" />
          <span>5 Free Shared AI Calls Used Today</span>
        </div>

      <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '11px', color: '#111827', lineHeight: 1.4 }}>
          Add your free Gemini API key to continue using AI Copilot. SQL queries continue to run without a key.
        </div>

        {isEditing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', gap: '4px' }}>
              <input
                type={showKey ? 'text' : 'password'}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder="Paste AIzaSy... key"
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
                }}
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeClosedIcon size={16} /> : <EyeOpenIcon size={16} />}
              </button>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="ex-pill-primary"
                onClick={handleSave}
                disabled={!keyDraft.trim() || isValidating}
                style={{ flex: 1, minHeight: '42px', fontSize: '11.5px' }}
              >
                <VerifiedSealIcon size={14} color="#ffffff" />
                <span>{isValidating ? 'Verifying...' : 'Verify & Save'}</span>
              </button>
              <button
                type="button"
                className="ex-pill-btn"
                onClick={() => { setIsEditing(false); setValidationError(''); }}
                style={{ minHeight: '42px', fontSize: '11px', padding: '0 12px' }}
              >
                Cancel
              </button>
            </div>
            {validationError && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10.5px', color: '#b91c1c', fontWeight: 'bold' }}>
                <AlertHexIcon size={12} color="#b91c1c" />
                <span>{validationError}</span>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ex-pill-primary"
              onClick={() => setIsEditing(true)}
              style={{ flex: 1, minHeight: '44px', fontSize: '11px' }}
            >
              <KeyArtifactIcon size={14} color="#ffffff" />
              <span>Add My Gemini Key</span>
            </button>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                minHeight: '44px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 12px',
                borderRadius: '10px',
                backgroundColor: '#d4d0c8',
                borderTop: '2px solid #ffffff',
                borderLeft: '2px solid #ffffff',
                borderBottom: '2px solid #808080',
                borderRight: '2px solid #808080',
                fontSize: '11px',
                textDecoration: 'none',
                color: '#000080',
                fontWeight: 'bold',
                boxSizing: 'border-box',
              }}
            >
              Get free key →
            </a>
          </div>
        )}

        <div style={{ fontSize: '9.5px', color: '#374151', lineHeight: 1.35 }}>
          {API_KEY_PRIVACY_DISCLOSURE}
        </div>
      </div>
    </div>
  );
};
