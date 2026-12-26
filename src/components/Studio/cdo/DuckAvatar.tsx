/**
 * src/components/Studio/cdo/DuckAvatar.tsx — Approved Classic CDO Hollow Yellow-Outline Vector Duck
 *
 * Pure monoline inline SVG (~1 KB, zero image assets, zero fill inside the body).
 * Crisp #FACC15 yellow outline on dark surfaces, #B45309/#CA8A04 on light surfaces,
 * plus stepped pixel-outline variant for Classic Win95 mode.
 */

'use client';

import React from 'react';
import type { CdoMood } from '../../../engine/cdo/cdoTypes';

export interface DuckAvatarProps {
  mood?: CdoMood;
  size?: number;
  scheme?: 'dark' | 'light';
  strokeWidth?: number;
  className?: string;
}

export const DuckAvatar: React.FC<DuckAvatarProps> = ({
  mood = 'calm',
  size = 22,
  scheme = 'dark',
  strokeWidth = 2.2,
  className = '',
}) => {
  const stroke = scheme === 'light' ? '#CA8A04' : '#FACC15';
  const moodCls =
    mood === 'sleeping'
      ? 'cdo-anim-float'
      : mood === 'celebrate'
        ? 'cdo-anim-hop'
        : mood === 'thinking'
          ? 'cdo-anim-tilt'
          : '';

  if (mood === 'win95') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        shapeRendering="crispEdges"
        fill="none"
        className={`cdo-duck-svg ${className}`.trim()}
        aria-hidden="true"
      >
        <rect x="1.5" y="1.5" width="21" height="21" stroke="#808080" strokeWidth="1" />
        <polyline points="2,22 2,2 22,2" stroke="#d4d4d4" strokeWidth="1" />
        <path
          d="M10 5h5v1h1v4h3v2h-3v1h1v1h1v3h-1v1h-2v1H7v-1H5v-2H4v-3h1v-1h2v1h2v-1h1v-1H9V6h1V5z"
          stroke={stroke}
          strokeWidth="1.15"
        />
        <rect x="12" y="7" width="3" height="2" stroke={stroke} strokeWidth="0.9" />
        <line x1="9" y1="8" x2="12" y2="8" stroke={stroke} strokeWidth="0.9" />
        <line x1="7" y1="15" x2="12" y2="15" stroke={stroke} strokeWidth="1" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`cdo-duck-svg ${moodCls} ${className}`.trim()}
      aria-hidden="true"
    >
      {/* Classic rubber-duck S-curve silhouette (hollow interior, crisp yellow stroke) */}
      <path
        d="M 38.5 14 C 44.5 14, 48.2 18.2, 48.2 23.6 C 48.2 26.8, 46.8 29.4, 44.4 31 C 43.2 31.8, 43.6 33.4, 45.2 34.4 C 48.8 36.6, 51.2 40.2, 50.4 44.8 C 49.4 50.2, 42.8 53.5, 32.5 53.5 C 21.6 53.5, 13.8 49.4, 12.2 42.2 C 11.4 38.6, 12.4 34.6, 14.2 31.8 C 15.6 29.6, 17.8 28.4, 20.6 29.2 C 24.4 30.3, 27.6 32.4, 30.2 32.2 C 31.8 32.1, 31.6 30.4, 30.8 29.2 C 29.4 27.2, 28.8 25.1, 28.8 23.2 C 28.8 18.2, 32.8 14, 38.5 14 Z"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Crown tuft curl */}
      <path
        d="M 37.2 14 C 36.4 10.6, 33.8 9.8, 32.8 11.2"
        stroke={stroke}
        strokeWidth={(strokeWidth * 0.85).toFixed(2)}
        strokeLinecap="round"
      />
      {/* Rounded dual-curve bill */}
      <path
        d="M 47.7 22.8 C 51.2 22.4, 55.2 23.4, 55.6 25.2 C 55.9 26.8, 52.8 28.4, 47.1 28.2"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 48.2 25.8 C 50.6 26.1, 52.8 25.8, 54.4 25.2"
        stroke={stroke}
        strokeWidth={(strokeWidth * 0.65).toFixed(2)}
        strokeLinecap="round"
      />
      {/* Layered swept wing */}
      <path
        d="M 21.8 38.4 C 26.2 36.8, 32.6 37.6, 36.6 41.2 C 38.2 42.6, 37.6 45.2, 35.4 46.2 C 30.4 48.4, 23.2 46.6, 20.6 42.4 C 19.6 40.8, 20.2 39, 21.8 38.4 Z"
        stroke={stroke}
        strokeWidth={(strokeWidth * 0.82).toFixed(2)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 25 42.6 C 28.6 43.8, 32.2 43.6, 34.8 42.4"
        stroke={stroke}
        strokeWidth={(strokeWidth * 0.58).toFixed(2)}
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Signature CDO round spectacle + temple arm */}
      <circle cx="40.6" cy="22.4" r="4.1" stroke={stroke} strokeWidth={(strokeWidth * 0.68).toFixed(2)} />
      <path d="M 36.5 22.1 L 29.8 20.8" stroke={stroke} strokeWidth={(strokeWidth * 0.62).toFixed(2)} strokeLinecap="round" />

      {/* Mood-specific eye & accents */}
      {mood === 'sleeping' && (
        <>
          <path d="M 38.7 22.7 Q 40.6 24.2 42.5 22.7" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <g fill={stroke} fontFamily="ui-monospace, monospace" fontWeight="700" className="cdo-anim-zzz">
            <text x="15" y="19" fontSize="9">z</text>
            <text x="20.5" y="13.5" fontSize="7" opacity="0.72">z</text>
          </g>
        </>
      )}
      {mood === 'calm' && <circle cx="41" cy="22.4" r="1.45" fill={stroke} />}
      {mood === 'thinking' && (
        <>
          <circle cx="41.2" cy="21.8" r="1.4" fill={stroke} />
          <path
            d="M 11 16 A 14 14 0 0 1 23 11"
            stroke={stroke}
            strokeWidth="1.35"
            strokeDasharray="2.5 3"
            strokeLinecap="round"
            opacity="0.78"
          />
          <circle cx="14" cy="21" r="1.2" fill={stroke} opacity="0.72" />
          <circle cx="18.5" cy="18.2" r="1.6" fill={stroke} opacity="0.88" />
        </>
      )}
      {mood === 'alert' && (
        <>
          <circle cx="41.1" cy="22.6" r="1.5" fill={stroke} />
          <path d="M 37.0 17.2 L 43.8 15.8" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
        </>
      )}
      {mood === 'celebrate' && (
        <>
          <path d="M 38.7 23 Q 40.6 21 42.5 23" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 16 14 L 12 10.5 M 11 22 L 6.5 21.5 M 21 9.5 L 19.5 5.5" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
};
