'use client';

/**
 * AiThinkingArtifact.tsx — Custom Animated AI Thinking & WASM Execution Artifacts
 * Replaces flat generic hourglass indicators with an eye-catching orbital "X/N"
 * singularity core and isometric WASM matrix trace tailored to ExNihilo 95.
 */

import React, { useEffect, useState } from 'react';

interface AiThinkingArtifactProps {
  mode: 'ai' | 'sql';
  dialect?: string;
}

const AI_PHASES = [
  'Inspecting live catalog schema...',
  'Composing verified SQL logic...',
  'Dry-running against SQLite WASM...',
];

const SQL_PHASES = [
  'Synthesizing missing tables...',
  'Populating relational integrity...',
  'Executing query in WASM...',
];

export const AiThinkingArtifact: React.FC<AiThinkingArtifactProps> = ({ mode, dialect }) => {
  const [tick, setTick] = useState(0);
  const phaseIdx = tick % 3;

  useEffect(() => {
    const id = setInterval(() => {
      setTick((prev) => prev + 1);
    }, 950);
    return () => clearInterval(id);
  }, [mode]);

  if (mode === 'ai') {
    return (
      <div
        className="ex-flow-bubble ex-ai-aurora-card"
        style={{
          maxWidth: '92%',
          padding: '10px 13px',
          borderRadius: '20px 20px 20px 4px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          color: '#1e1b4b',
        }}
      >
        {/* Custom Orbital Singularity Artifact */}
        <div style={{ position: 'relative', width: '40px', height: '40px', flexShrink: 0 }}>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="exAiCoreGrad" x1="6" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#7c3aed" />
                <stop offset="55%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#06b6d4" />
              </linearGradient>
            </defs>
            {/* Outer counter-rotating calibration ring */}
            <circle
              cx="20"
              cy="20"
              r="17"
              stroke="url(#exAiCoreGrad)"
              strokeWidth="1.5"
              strokeDasharray="6 4 2 4"
              className="ex-orbit-cw"
              style={{ transformOrigin: '20px 20px' }}
            />
            {/* Inner tilted orbital track */}
            <ellipse
              cx="20"
              cy="20"
              rx="12.5"
              ry="7.5"
              stroke="#8b5cf6"
              strokeOpacity="0.6"
              strokeWidth="1.2"
              className="ex-orbit-ccw"
              style={{ transformOrigin: '20px 20px' }}
            />
            {/* Genesis Singularity Diamond Core */}
            <path
              d="M20 9.5L26.5 20L20 30.5L13.5 20L20 9.5Z"
              fill="url(#exAiCoreGrad)"
              fillOpacity="0.22"
              stroke="url(#exAiCoreGrad)"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Interlocking XN glyph & glowing core */}
            <circle cx="20" cy="20" r="3" fill="#4f46e5" className="ex-node-pulse" />
            <circle cx="20" cy="4.2" r="1.6" fill="#06b6d4" className="ex-node-pulse" />
            <circle cx="35.8" cy="20" r="1.4" fill="#7c3aed" className="ex-node-pulse" />
          </svg>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#5b21b6', letterSpacing: '0.01em' }}>
              Gemini Copilot Reasoning
            </span>
            {dialect && (
              <span
                style={{
                  fontSize: '9px',
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(124, 58, 237, 0.14)',
                  color: '#5b21b6',
                }}
              >
                {dialect}
              </span>
            )}
          </div>

          {/* Phased live reasoning readout + waveform dots */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#3730a3', fontWeight: 600 }}>
            <span className="ex-eq-bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>{AI_PHASES[phaseIdx]}</span>
          </div>
        </div>
      </div>
    );
  }

  // SQL / WASM Execution Matrix Artifact
  return (
    <div
      className="ex-flow-bubble ex-sql-pulse-card"
      style={{
        maxWidth: '90%',
        padding: '9px 13px',
        borderRadius: '20px 20px 20px 4px',
        display: 'flex',
        alignItems: 'center',
        gap: '11px',
        color: '#0f172a',
      }}
    >
      {/* 3x3 Silicon Relational Matrix Artifact */}
      <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="2" y="2" width="30" height="30" rx="8" fill="#000080" fillOpacity="0.09" stroke="#1084d0" strokeWidth="1.4" />
        {[0, 1, 2].map((row) =>
          [0, 1, 2].map((col) => {
            const idx = row * 3 + col;
            const active = (idx + phaseIdx * 2) % 4 === 0;
            return (
              <rect
                key={`${row}-${col}`}
                x={7 + col * 7.5}
                y={7 + row * 7.5}
                width="5"
                height="5"
                rx="1.3"
                fill={active ? '#0ea5e9' : '#000080'}
                fillOpacity={active ? 0.95 : 0.25}
                style={{ transition: 'fill 260ms ease, fill-opacity 260ms ease' }}
              />
            );
          })
        )}
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#000080' }}>
          SQLite WASM Kernel
        </span>
        <span style={{ fontSize: '11px', fontWeight: 600, color: '#0369a1' }}>
          {SQL_PHASES[phaseIdx]}
        </span>
      </div>
    </div>
  );
};
