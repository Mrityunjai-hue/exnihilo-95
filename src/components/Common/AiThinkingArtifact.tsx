'use client';

/**
 * AiThinkingArtifact.tsx — Calm Flagship Copilot & WASM Kernel Status Cards
 */

import React, { useEffect, useState } from 'react';

interface AiThinkingArtifactProps {
  mode: 'ai' | 'sql';
  dialect?: string;
}

const AI_PHASES = [
  'Checking live catalog schema…',
  'Composing verified SQL logic…',
  'Dry-running in SQLite WASM…',
];

const SQL_PHASES = [
  'Synthesizing missing tables…',
  'Generating relational rows…',
  'Executing query locally…',
];

export const AiThinkingArtifact: React.FC<AiThinkingArtifactProps> = ({ mode, dialect }) => {
  const [tick, setTick] = useState(0);
  const phaseIdx = tick % 3;

  useEffect(() => {
    const id = setInterval(() => setTick((prev) => prev + 1), 950);
    return () => clearInterval(id);
  }, [mode]);

  if (mode === 'ai') {
    return (
      <div
        className="ex-flow-bubble ex-ai-aurora-card"
        style={{
          maxWidth: '94%',
          padding: '10px 13px',
          borderRadius: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '11px',
        }}
      >
        <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <defs>
            <linearGradient id="exAiCoreGrad" x1="3" y1="3" x2="29" y2="29" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="13" stroke="url(#exAiCoreGrad)" strokeWidth="1.6" strokeDasharray="5 3.5" className="ex-orbit-cw" style={{ transformOrigin: '16px 16px' }} />
          <path d="M16 7l2.4 6.6L25 16l-6.6 2.4L16 25l-2.4-6.6L7 16l6.6-2.4z" fill="url(#exAiCoreGrad)" fillOpacity="0.24" stroke="url(#exAiCoreGrad)" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--m-ink)' }}>
              Gemini Copilot
            </span>
            {dialect && (
              <span style={{ fontSize: '9.5px', fontWeight: 600, padding: '1px 6px', borderRadius: '999px', background: 'var(--m-ai-soft)', color: 'var(--m-ai)' }}>
                {dialect}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--m-ink-2)' }}>
            <span className="ex-eq-bars" aria-hidden="true"><i /><i /><i /></span>
            <span>{AI_PHASES[phaseIdx]}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="ex-flow-bubble ex-sql-pulse-card"
      style={{
        maxWidth: '90%',
        padding: '10px 13px',
        borderRadius: '16px',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
      }}
    >
      <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => {
            const active = (r * 3 + c + phaseIdx * 2) % 4 === 0;
            return (
              <rect
                key={`${r}-${c}`}
                x={3 + c * 8}
                y={3 + r * 8}
                width="5.5"
                height="5.5"
                rx="1.6"
                fill="var(--m-accent)"
                fillOpacity={active ? 0.95 : 0.22}
                style={{ transition: 'fill-opacity 240ms ease' }}
              />
            );
          })
        )}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--m-ink)' }}>Kernel</span>
        <span style={{ fontSize: '11px', color: 'var(--m-ink-3)' }}>{SQL_PHASES[phaseIdx]}</span>
      </div>
    </div>
  );
};
