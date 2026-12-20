/**
 * ExNihiloLogo.tsx — Official Universal Brand Logo for ExNihilo SQL Studio
 *
 * Single consistent high-precision interlocking blue & emerald ribbon "N" monogram
 * used across the web app, desktop shell, favicon, PWA icons, and Windows installer.
 */

import React, { useId } from 'react';
import { useTheme } from '../../hooks/useTheme';

export interface ExNihiloLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ExNihiloLogo: React.FC<ExNihiloLogoProps> = ({
  size = 32,
  showText = false,
  className = '',
  style,
}) => {
  const { activeTheme } = useTheme();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blueGradId = `exBlue-${uid}`;
  const emeraldGradId = `exEmerald-${uid}`;

  const isMac = activeTheme === 'macos-glass';
  const isNoir = activeTheme === 'win95-noir';
  const isWin7 = activeTheme === 'win7-aero';
  const isXP = activeTheme === 'winxp-luna';
  const is2000 = activeTheme === 'win2000';
  const isClassic = !isMac && !isNoir && !isWin7 && !isXP && !is2000;

  const textColor = isMac
    ? '#f3f4f6'
    : isNoir
      ? '#38bdf8'
      : isWin7
        ? '#1e3a8a'
        : isXP
          ? '#ffffff'
          : is2000
            ? '#0a246a'
            : '#000080';

  return (
    <div
      className={`exnihilo-logo-root ${className}`.trim()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: size > 24 ? '10px' : '7px',
        userSelect: 'none',
        ...style,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="88 88 336 336"
        aria-hidden={!showText}
        style={{ display: 'block', flexShrink: 0 }}
      >
        <defs>
          <linearGradient id={blueGradId} x1="112" y1="120" x2="300" y2="392" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="48%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#4f46e5" />
          </linearGradient>
          <linearGradient id={emeraldGradId} x1="212" y1="120" x2="400" y2="392" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="52%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
        </defs>

        {/* Emerald Right Ribbon */}
        <path
          d="M312 178 L376 134 V378 L210 264"
          fill="none"
          stroke={`url(#${emeraldGradId})`}
          strokeWidth="46"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Blue Left Ribbon */}
        <path
          d="M200 334 L136 378 V134 L302 248"
          fill="none"
          stroke={`url(#${blueGradId})`}
          strokeWidth="46"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showText && (
        <span
          style={{
            fontSize: size > 32 ? '22px' : '15px',
            fontWeight: 700,
            letterSpacing: isClassic ? 'normal' : '-0.02em',
            color: textColor,
            fontFamily: isClassic ? 'var(--w95-font-family, Tahoma, sans-serif)' : 'inherit',
          }}
        >
          ExNihilo
        </span>
      )}
    </div>
  );
};
