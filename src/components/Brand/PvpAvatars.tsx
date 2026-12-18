'use client';

/**
 * PvpAvatars.tsx — 8 Bespoke Vector Character Avatars + Accent Palette
 * Clean geometric/pixel-bevel SVGs harmonious with Win95, WinXP, Win2000, Win7 Aero & macOS Glass.
 */

import React from 'react';

export interface PvpAvatarDef {
  id: string;
  label: string;
  bgGradient: [string, string];
  renderGlyph: (accent: string) => React.ReactNode;
}

export const PVP_ACCENT_COLORS = [
  '#2563eb', // Cobalt
  '#7c3aed', // Electric Violet
  '#059669', // Emerald
  '#d97706', // Amber
  '#e11d48', // Crimson
  '#0891b2', // Cyan
] as const;

export const PVP_AVATARS: PvpAvatarDef[] = [
  {
    id: 'cipher-fox',
    label: 'Cipher Fox',
    bgGradient: ['#1e1b4b', '#312e81'],
    renderGlyph: (accent) => (
      <g>
        <polygon points="8,8 14,16 10,20" fill={accent} />
        <polygon points="28,8 22,16 26,20" fill={accent} />
        <polygon points="9,16 27,16 18,30" fill="#f97316" />
        <polygon points="13,18 23,18 18,28" fill="#ffedd5" />
        <circle cx="14.5" cy="19.5" r="1.4" fill="#0f172a" />
        <circle cx="21.5" cy="19.5" r="1.4" fill="#0f172a" />
        <polygon points="16.5,24.5 19.5,24.5 18,26.8" fill="#0f172a" />
      </g>
    ),
  },
  {
    id: 'kernel-bot',
    label: 'Kernel Bot',
    bgGradient: ['#0f172a', '#1e293b'],
    renderGlyph: (accent) => (
      <g>
        <rect x="17" y="5" width="2" height="5" fill={accent} />
        <circle cx="18" cy="5" r="2" fill={accent} />
        <rect x="9" y="10" width="18" height="16" rx="4" fill="#cbd5e1" stroke={accent} strokeWidth="1.5" />
        <rect x="12" y="14" width="12" height="5" rx="1.5" fill="#0f172a" />
        <circle cx="15" cy="16.5" r="1.4" fill="#38bdf8" />
        <circle cx="21" cy="16.5" r="1.4" fill="#38bdf8" />
        <rect x="14" y="21.5" width="8" height="2" rx="1" fill="#475569" />
      </g>
    ),
  },
  {
    id: 'query-knight',
    label: 'Query Knight',
    bgGradient: ['#172554', '#1e3a8a'],
    renderGlyph: (accent) => (
      <g>
        <path d="M18 6L26 11V19C26 24.5 22 28.2 18 30C14 28.2 10 24.5 10 19V11L18 6Z" fill="#94a3b8" stroke="#f8fafc" strokeWidth="1.3" />
        <path d="M18 6V30" stroke="#475569" strokeWidth="1.2" />
        <rect x="12.5" y="14.5" width="11" height="3.2" rx="1" fill="#0f172a" />
        <circle cx="15.5" cy="16.1" r="1" fill={accent} />
        <circle cx="20.5" cy="16.1" r="1" fill={accent} />
        <polygon points="15,6 18,3 21,6" fill={accent} />
      </g>
    ),
  },
  {
    id: 'retro-wizard',
    label: 'SQL Wizard',
    bgGradient: ['#2e1065', '#4c1d95'],
    renderGlyph: (accent) => (
      <g>
        <polygon points="18,4 25,18 11,18" fill={accent} />
        <ellipse cx="18" cy="18" rx="10" ry="2.4" fill="#c4b5fd" />
        <circle cx="18" cy="11.5" r="1.5" fill="#fde047" />
        <circle cx="18" cy="23.5" r="5" fill="#fde68a" />
        <path d="M14 26L18 32L22 26" fill="#f8fafc" />
        <circle cx="16.3" cy="23" r="1.1" fill="#0f172a" />
        <circle cx="19.7" cy="23" r="1.1" fill="#0f172a" />
      </g>
    ),
  },
  {
    id: 'data-ninja',
    label: 'Index Ninja',
    bgGradient: ['#020617', '#18181b'],
    renderGlyph: (accent) => (
      <g>
        <circle cx="18" cy="18" r="9.5" fill="#27272a" stroke="#52525b" strokeWidth="1.2" />
        <rect x="9" y="14" width="18" height="6" rx="1.5" fill="#fef3c7" />
        <rect x="8.5" y="12.2" width="19" height="2.6" rx="1" fill={accent} />
        <line x1="13" y1="16.5" x2="16" y2="17.2" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="23" y1="16.5" x2="20" y2="17.2" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: 'dba-owl',
    label: 'Schema Owl',
    bgGradient: ['#064e3b', '#065f46'],
    renderGlyph: (accent) => (
      <g>
        <circle cx="18" cy="19" r="9" fill="#d97706" />
        <circle cx="14.2" cy="16.5" r="3.6" fill="#fefce8" stroke={accent} strokeWidth="1.2" />
        <circle cx="21.8" cy="16.5" r="3.6" fill="#fefce8" stroke={accent} strokeWidth="1.2" />
        <circle cx="14.2" cy="16.5" r="1.4" fill="#0f172a" />
        <circle cx="21.8" cy="16.5" r="1.4" fill="#0f172a" />
        <polygon points="16.5,19.8 19.5,19.8 18,23" fill="#facc15" />
      </g>
    ),
  },
  {
    id: 'neon-duck',
    label: 'Debugger Duck',
    bgGradient: ['#0c4a6e', '#0369a1'],
    renderGlyph: (accent) => (
      <g>
        <circle cx="18" cy="17.5" r="8.2" fill="#facc15" />
        <ellipse cx="21.5" cy="20" rx="5.2" ry="2.4" fill="#ea580c" />
        <circle cx="16.2" cy="15.5" r="1.3" fill="#0f172a" />
        <circle cx="21.2" cy="15.5" r="1.3" fill="#0f172a" />
        <rect x="13" y="13.2" width="10" height="4.2" rx="1" fill="none" stroke={accent} strokeWidth="1.4" />
      </g>
    ),
  },
  {
    id: 'cyber-cat',
    label: 'Syntax Cat',
    bgGradient: ['#4a044e', '#701a75'],
    renderGlyph: (accent) => (
      <g>
        <polygon points="10,9 15,15 9,19" fill="#e2e8f0" />
        <polygon points="26,9 21,15 27,19" fill="#e2e8f0" />
        <circle cx="18" cy="19.5" r="8.5" fill="#f8fafc" />
        <rect x="12" y="16.8" width="12" height="3.6" rx="1.5" fill="#0f172a" />
        <circle cx="15" cy="18.6" r="1.1" fill={accent} />
        <circle cx="21" cy="18.6" r="1.1" fill={accent} />
        <polygon points="17,21.5 19,21.5 18,23" fill="#f43f5e" />
      </g>
    ),
  },
];

export function getPvpAvatar(avatarId: string): PvpAvatarDef {
  return PVP_AVATARS.find((a) => a.id === avatarId) || PVP_AVATARS[0];
}

export const PvpAvatarBadge: React.FC<{
  avatarId: string;
  accentColor?: string;
  size?: number;
  label?: string;
}> = ({ avatarId, accentColor = '#2563eb', size = 34, label }) => {
  const def = getPvpAvatar(avatarId);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      role="img"
      aria-label={label || def.label}
      style={{
        borderRadius: '8px',
        flexShrink: 0,
        border: `2px solid ${accentColor}`,
        background: `linear-gradient(135deg, ${def.bgGradient[0]}, ${def.bgGradient[1]})`,
        boxShadow: '0 2px 6px rgba(0,0,0,0.28)',
      }}
    >
      {def.renderGlyph(accentColor)}
    </svg>
  );
};
