'use client';

/**
 * PvpAvatars.tsx — 8 High-Craft Modern Geometric Vector Avatars
 *
 * Designed as cohesive duotone minimal emblems (smooth gradients, balanced negative space,
 * crisp linework, subtle highlight ring) matching the ExNihilo interlocking ribbon logo.
 */

import React, { useId } from 'react';

export interface PvpAvatarDef {
  id: string;
  label: string;
  bgGradient: [string, string];
  renderGlyph: (accent: string, uid: string) => React.ReactNode;
}

export const PVP_ACCENT_COLORS = [
  '#3b82f6', // Electric Blue
  '#8b5cf6', // Violet
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#f43f5e', // Rose
  '#06b6d4', // Cyan
] as const;

export const PVP_AVATARS: PvpAvatarDef[] = [
  {
    id: 'cipher-fox',
    label: 'Cipher Fox',
    bgGradient: ['#1a1728', '#2a1f3d'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`fox-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
        </defs>
        {/* Minimalist faceted fox silhouette */}
        <path d="M9 10L16 14L11 22Z" fill={accent} opacity="0.9" />
        <path d="M27 10L20 14L25 22Z" fill={accent} opacity="0.72" />
        <path d="M10 15L18 11L26 15L18 29Z" fill={`url(#fox-${uid})`} />
        <path d="M18 11L26 15L18 29Z" fill="#ffffff" opacity="0.12" />
        <path d="M13.5 18.5L18 27L22.5 18.5L18 21Z" fill="#fff7ed" opacity="0.92" />
        <circle cx="14.7" cy="18.2" r="1.2" fill="#0f172a" />
        <circle cx="21.3" cy="18.2" r="1.2" fill="#0f172a" />
        <path d="M16.8 24.4H19.2L18 26.1Z" fill="#0f172a" />
      </g>
    ),
  },
  {
    id: 'kernel-bot',
    label: 'Kernel Bot',
    bgGradient: ['#0f172a', '#162032'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`bot-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
        </defs>
        <path d="M18 6V10" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        <circle cx="18" cy="5.5" r="2" fill={accent} />
        <rect x="8.5" y="10.5" width="19" height="16.5" rx="5.5" fill={`url(#bot-${uid})`} />
        <rect x="11.5" y="14.5" width="13" height="6" rx="3" fill="#0b1120" />
        <rect x="13.5" y="16.3" width="3" height="2.4" rx="1.2" fill={accent} />
        <rect x="19.5" y="16.3" width="3" height="2.4" rx="1.2" fill="#34d399" />
        <path d="M15 23.2H21" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: 'query-knight',
    label: 'Query Knight',
    bgGradient: ['#0f1f3a', '#1a325c'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`kn-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        <path d="M18 5.5L26.5 10V18.5C26.5 24 22.8 28 18 30C13.2 28 9.5 24 9.5 18.5V10L18 5.5Z" fill={`url(#kn-${uid})`} />
        <path d="M18 5.5L26.5 10V18.5C26.5 24 22.8 28 18 30V5.5Z" fill="#0f172a" opacity="0.18" />
        <path d="M12.5 14.5H23.5V17.8L18 20L12.5 17.8V14.5Z" fill="#0b1120" />
        <path d="M14.5 16.5H16.5M19.5 16.5H21.5" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M16 7.8L18 4.8L20 7.8" fill={accent} />
      </g>
    ),
  },
  {
    id: 'retro-wizard',
    label: 'SQL Wizard',
    bgGradient: ['#1d1136', '#2e1a58'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`wiz-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor={accent} />
          </linearGradient>
        </defs>
        <path d="M18 5L25.5 19H10.5L18 5Z" fill={`url(#wiz-${uid})`} />
        <ellipse cx="18" cy="19" rx="11" ry="2.6" fill="#c4b5fd" />
        <path d="M18 10L19 12.2L21.3 12.6L19.5 14L20 16.2L18 15L16 16.2L16.5 14L14.7 12.6L17 12.2Z" fill="#fde68a" />
        <path d="M13 21.5C13 26.5 15.2 29.8 18 30.8C20.8 29.8 23 26.5 23 21.5Z" fill="#f1f5f9" opacity="0.92" />
        <circle cx="15.7" cy="23.4" r="1.05" fill="#0f172a" />
        <circle cx="20.3" cy="23.4" r="1.05" fill="#0f172a" />
      </g>
    ),
  },
  {
    id: 'data-ninja',
    label: 'Index Ninja',
    bgGradient: ['#111216', '#1f222a'],
    renderGlyph: (accent) => (
      <g>
        <circle cx="18" cy="18.5" r="9.5" fill="#18181b" stroke="#3f3f46" strokeWidth="1.2" />
        <path d="M8.5 14.5H27.5V19.5C24.5 21 11.5 21 8.5 19.5V14.5Z" fill="#fef3c7" opacity="0.92" />
        <rect x="8.2" y="12" width="19.6" height="3.2" rx="1.6" fill={accent} />
        <path d="M26.5 13.6L30 16.5L28.5 18.8" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M12.5 17L16.2 17.9M23.5 17L19.8 17.9" stroke="#0f172a" strokeWidth="1.9" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: 'dba-owl',
    label: 'Schema Owl',
    bgGradient: ['#063128', '#0a4a3c'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`owl-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
        </defs>
        <path d="M11 9L14.5 12H21.5L25 9L26.5 19.5C26.5 25 22.8 28.5 18 29.5C13.2 28.5 9.5 25 9.5 19.5Z" fill={`url(#owl-${uid})`} />
        <circle cx="14.2" cy="17.5" r="3.9" fill="#ecfdf5" />
        <circle cx="21.8" cy="17.5" r="3.9" fill="#ecfdf5" />
        <circle cx="14.2" cy="17.5" r="1.7" fill="#0f172a" />
        <circle cx="21.8" cy="17.5" r="1.7" fill="#0f172a" />
        <circle cx="14.8" cy="16.9" r="0.6" fill="#ffffff" />
        <circle cx="22.4" cy="16.9" r="0.6" fill="#ffffff" />
        <path d="M16.2 21.5H19.8L18 24.4Z" fill={accent} />
      </g>
    ),
  },
  {
    id: 'neon-duck',
    label: 'Debugger Duck',
    bgGradient: ['#082f49', '#0c4a6e'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`dk-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#eab308" />
          </linearGradient>
        </defs>
        <circle cx="16.8" cy="17.8" r="8.2" fill={`url(#dk-${uid})`} />
        <path d="M21 18.2C24.5 18 27.6 19.2 27.8 21.2C28 22.8 24.8 23.6 20.8 22.6Z" fill="#f97316" />
        <rect x="11.2" y="13.8" width="11.2" height="4.4" rx="2" fill="#0f172a" opacity="0.88" stroke={accent} strokeWidth="1.2" />
        <line x1="16.8" y1="13.8" x2="16.8" y2="18.2" stroke={accent} strokeWidth="0.9" opacity="0.65" />
        <circle cx="14.3" cy="16" r="1" fill="#e0f2fe" />
        <circle cx="19.3" cy="16" r="1" fill="#e0f2fe" />
      </g>
    ),
  },
  {
    id: 'cyber-cat',
    label: 'Syntax Cat',
    bgGradient: ['#2c1030', '#45184c'],
    renderGlyph: (accent, uid) => (
      <g>
        <defs>
          <linearGradient id={`cat-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
        </defs>
        <path d="M9.5 10L15 14L9.5 18.5Z" fill={`url(#cat-${uid})`} />
        <path d="M26.5 10L21 14L26.5 18.5Z" fill={`url(#cat-${uid})`} />
        <path d="M10.8 12.2L13.5 14.3L10.8 16.4Z" fill={accent} opacity="0.65" />
        <path d="M25.2 12.2L22.5 14.3L25.2 16.4Z" fill={accent} opacity="0.65" />
        <ellipse cx="18" cy="20.5" rx="8.8" ry="7.6" fill={`url(#cat-${uid})`} />
        <rect x="11.5" y="17.2" width="13" height="4.2" rx="2.1" fill="#0f172a" />
        <circle cx="14.8" cy="19.3" r="1.2" fill={accent} />
        <circle cx="21.2" cy="19.3" r="1.2" fill="#34d399" />
        <path d="M16.8 23H19.2L18 24.6Z" fill="#f43f5e" />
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
}> = ({ avatarId, accentColor = '#3b82f6', size = 34, label }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const def = getPvpAvatar(avatarId);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      role="img"
      aria-label={label || def.label}
      style={{
        borderRadius: Math.round(size * 0.28),
        flexShrink: 0,
        border: `1.5px solid ${accentColor}`,
        background: `linear-gradient(145deg, ${def.bgGradient[0]}, ${def.bgGradient[1]})`,
        boxShadow: `0 2px 10px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.14)`,
        transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease',
      }}
    >
      {def.renderGlyph(accentColor, uid)}
    </svg>
  );
};
