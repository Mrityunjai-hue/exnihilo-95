'use client';

/**
 * ExIcons.tsx — Bespoke Geometric & Beveled Vector Artifact Library for ExNihilo 95
 * Replaces generic OS platform emojis with crisp, resolution-independent vector marks
 * harmonious with OG Windows 95 silver bevels and frosted liquid glass.
 */

import React from 'react';

export interface ExIconProps {
  size?: number;
  className?: string;
  color?: string;
}

export const ChatArtifactIcon: React.FC<ExIconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path
      d="M4 4.5C4 3.67 4.67 3 5.5 3H14.5C15.33 3 16 3.67 16 4.5V12.2C16 13.03 15.33 13.7 14.5 13.7H8.8L5.2 16.8V13.7H5.5C4.67 13.7 4 13.03 4 12.2V4.5Z"
      stroke={color}
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M7.2 7.2L9.4 9L7.2 10.8" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="10.4" y1="10.8" x2="13.2" y2="10.8" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const TablesArtifactIcon: React.FC<ExIconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <ellipse cx="10" cy="5.2" rx="6" ry="2.4" stroke={color} strokeWidth="1.65" />
    <path d="M4 5.2V10C4 11.32 6.69 12.4 10 12.4C13.31 12.4 16 11.32 16 10V5.2" stroke={color} strokeWidth="1.65" />
    <path d="M4 10V14.8C4 16.12 6.69 17.2 10 17.2C13.31 17.2 16 16.12 16 14.8V10" stroke={color} strokeWidth="1.65" />
    <circle cx="13.2" cy="8.2" r="0.85" fill={color} />
    <circle cx="13.2" cy="13" r="0.85" fill={color} />
  </svg>
);

export const KeyArtifactIcon: React.FC<ExIconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="7.2" cy="10" r="3.6" stroke={color} strokeWidth="1.7" />
    <circle cx="7.2" cy="10" r="1.2" fill={color} />
    <path d="M10.8 10H17.2V12.8" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14.4 10V12.2" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const CopilotPrismIcon: React.FC<ExIconProps> = ({ size = 15, color = '#7c3aed' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path
      d="M10 2L12.1 7.9L18 10L12.1 12.1L10 18L7.9 12.1L2 10L7.9 7.9L10 2Z"
      fill={color}
      fillOpacity="0.18"
      stroke={color}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10" r="1.5" fill={color} />
    <circle cx="15.8" cy="4.2" r="1" fill={color} />
  </svg>
);

export const KernelSiliconIcon: React.FC<ExIconProps> = ({ size = 15, color = '#000080' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="4.5" y="4.5" width="11" height="11" rx="2.5" stroke={color} strokeWidth="1.6" fill={color} fillOpacity="0.12" />
    <rect x="7.5" y="7.5" width="5" height="5" rx="1" fill={color} />
    <path d="M7.5 2V4.5M12.5 2V4.5M7.5 15.5V18M12.5 15.5V18M2 7.5H4.5M2 12.5H4.5M15.5 7.5H18M15.5 12.5H18" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const AlertHexIcon: React.FC<ExIconProps> = ({ size = 15, color = '#b91c1c' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 2.6L17.4 15.8H2.6L10 2.6Z" stroke={color} strokeWidth="1.7" strokeLinejoin="round" fill={color} fillOpacity="0.14" />
    <line x1="10" y1="7.8" x2="10" y2="11.6" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="10" cy="13.8" r="0.95" fill={color} />
  </svg>
);

export const VerifiedSealIcon: React.FC<ExIconProps> = ({ size = 14, color = '#15803d' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="10" cy="10" r="7.5" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="1.7" />
    <path d="M6.8 10.2L9 12.4L13.5 7.8" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const DialectBadgeMark: React.FC<{ dialect: string; size?: number }> = ({ dialect, size = 18 }) => {
  const d = dialect.toLowerCase();
  if (d.includes('sqlite')) {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="16" height="16" rx="4.5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
        <path d="M6.5 13.5C7 9.2 10.2 6.5 14 5.5C13.2 9.4 10.8 11.8 6.5 13.5Z" fill="#38bdf8" />
      </svg>
    );
  }
  if (d.includes('mysql')) {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="16" height="16" rx="4.5" fill="#0369a1" stroke="#bae6fd" strokeWidth="1.2" />
        <path d="M5.5 13C6.8 9.2 10.2 6.8 14.5 7.2C12.8 9.5 11.5 10.8 11.8 13.2" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="13.2" cy="7.5" r="1" fill="#fde047" />
      </svg>
    );
  }
  if (d.includes('postgres')) {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="16" height="16" rx="4.5" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="1.2" />
        <path d="M6.5 8.2C6.5 6.3 8.1 5.2 10 5.2C11.9 5.2 13.5 6.3 13.5 8.2C13.5 10.8 11.5 11.8 11.5 14.8" stroke="#ffffff" strokeWidth="1.65" strokeLinecap="round" />
        <circle cx="8.6" cy="8.3" r="0.9" fill="#93c5fd" />
        <circle cx="11.4" cy="8.3" r="0.9" fill="#93c5fd" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="16" height="16" rx="4.5" fill="#7f1d1d" stroke="#fca5a5" strokeWidth="1.2" />
      <rect x="5.5" y="5.5" width="9" height="3.2" rx="1" fill="#ffffff" />
      <rect x="5.5" y="10.8" width="9" height="3.2" rx="1" fill="#fca5a5" />
    </svg>
  );
};

export const RunTriangleIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4.2 3.1L12.6 8L4.2 12.9V3.1Z" fill={color} stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);

export const StopBlockIcon: React.FC<ExIconProps> = ({ size = 12, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="3.5" y="3.5" width="9" height="9" rx="1.8" fill={color} />
  </svg>
);

export const BoltSelectIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M9.2 1.8L3.8 8.8H8L6.8 14.2L12.2 7.2H8L9.2 1.8Z" fill={color} stroke={color} strokeWidth="1" strokeLinejoin="round" />
  </svg>
);

export const CopySheetsIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="5.5" y="4.5" width="7.5" height="9" rx="1.5" stroke={color} strokeWidth="1.5" />
    <path d="M3.5 11.2V3.8C3.5 3.08 4.08 2.5 4.8 2.5H10.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const EditNibIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M11.2 2.4L13.6 4.8L5.8 12.6L2.8 13.2L3.4 10.2L11.2 2.4Z" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const RerunCycleIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.2 7.8A4.8 4.8 0 1 1 5.2 11.9" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M2.2 5.2L3.2 8.2L6.2 7.2" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SyncOrbitIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 7.5A5 5 0 0 1 11.7 4.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    <path d="M13 8.5A5 5 0 0 1 4.3 11.8" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    <path d="M11.8 2.2V4.7H9.3M4.2 13.8V11.3H6.7" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ExpandOutIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4.5 6.2L8 9.8L11.5 6.2" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const FullscreenExpandIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2.5 5.8V2.5H5.8M10.2 2.5H13.5V5.8M13.5 10.2V13.5H10.2M5.8 13.5H2.5V10.2" stroke={color} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SearchLensIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="4.3" stroke={color} strokeWidth="1.6" />
    <line x1="10.2" y1="10.2" x2="13.6" y2="13.6" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const TrashCanIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 4.5H13M6 2.5H10M4.5 4.5V12.8C4.5 13.35 4.95 13.8 5.5 13.8H10.5C11.05 13.8 11.5 13.35 11.5 12.8V4.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const EyeOpenIcon: React.FC<ExIconProps> = ({ size = 15, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M2.5 10C4.6 6.4 7.2 5 10 5C12.8 5 15.4 6.4 17.5 10C15.4 13.6 12.8 15 10 15C7.2 15 4.6 13.6 2.5 10Z" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    <circle cx="10" cy="10" r="2.3" stroke={color} strokeWidth="1.6" />
  </svg>
);

export const EyeClosedIcon: React.FC<ExIconProps> = ({ size = 15, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M3 10.5C5 13.3 7.4 14.5 10 14.5C12.6 14.5 15 13.3 17 10.5" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M4.2 12.2L2.8 14.2M10 14.6V16.8M15.8 12.2L17.2 14.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const JsonBracesIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M5.6 2.6C4.4 2.6 4.2 3.4 4.2 4.4V6.2C4.2 7 3.6 7.8 2.8 8C3.6 8.2 4.2 9 4.2 9.8V11.6C4.2 12.6 4.4 13.4 5.6 13.4M10.4 2.6C11.6 2.6 11.8 3.4 11.8 4.4V6.2C11.8 7 12.4 7.8 13.2 8C12.4 8.2 11.8 9 11.8 9.8V11.6C11.8 12.6 11.6 13.4 10.4 13.4" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const MoreDotsIcon: React.FC<ExIconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="5" cy="10" r="1.5" fill={color} />
    <circle cx="10" cy="10" r="1.5" fill={color} />
    <circle cx="15" cy="10" r="1.5" fill={color} />
  </svg>
);

export const ArrowDownIcon: React.FC<ExIconProps> = ({ size = 15, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 3V12.5M4 8.8L8 12.8L12 8.8" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const HistoryClockIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="5.6" stroke={color} strokeWidth="1.5" />
    <path d="M8 5V8.3L10.3 9.7" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SoundWaveIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 6.2H5.4L8.6 3.5V12.5L5.4 9.8H3V6.2Z" stroke={color} strokeWidth="1.45" strokeLinejoin="round" />
    <path d="M11 5.6C11.8 6.4 11.8 9.6 11 10.4M13 4C14.3 5.8 14.3 10.2 13 12" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
  </svg>
);

export const SoundMuteIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 6.2H5.4L8.6 3.5V12.5L5.4 9.8H3V6.2Z" stroke={color} strokeWidth="1.45" strokeLinejoin="round" />
    <path d="M11 6L14 10M14 6L11 10" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const WandFormatIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2.8 13.2L10.8 5.2" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    <path d="M12.2 2L12.7 3.4L14 3.9L12.7 4.4L12.2 5.8L11.7 4.4L10.4 3.9L11.7 3.4L12.2 2Z" fill={color} />
  </svg>
);

export const ChartBarsIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2.5" y="8.5" width="2.6" height="5" rx="0.8" fill={color} />
    <rect x="6.7" y="4.5" width="2.6" height="9" rx="0.8" fill={color} />
    <rect x="10.9" y="6.8" width="2.6" height="6.7" rx="0.8" fill={color} />
  </svg>
);

export const GlobeNetIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="5.6" stroke={color} strokeWidth="1.4" />
    <ellipse cx="8" cy="8" rx="2.5" ry="5.6" stroke={color} strokeWidth="1.2" />
    <path d="M2.6 8H13.4" stroke={color} strokeWidth="1.2" />
  </svg>
);

export const SaveDiskIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 2.5H11.2L13.5 4.8V13.5H3V2.5Z" stroke={color} strokeWidth="1.35" strokeLinejoin="round" />
    <rect x="5" y="2.5" width="5" height="3.5" stroke={color} strokeWidth="1.1" />
    <rect x="4.8" y="8.6" width="6.4" height="4.9" stroke={color} strokeWidth="1.1" />
  </svg>
);

export const DetectiveBadgeIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.2 7.2H12.8L11.4 3.4H4.6L3.2 7.2Z" stroke={color} strokeWidth="1.35" strokeLinejoin="round" />
    <path d="M1.8 7.4H14.2" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="5.6" cy="11.1" r="1.8" stroke={color} strokeWidth="1.3" />
    <circle cx="10.4" cy="11.1" r="1.8" stroke={color} strokeWidth="1.3" />
    <path d="M7.4 11.1H8.6" stroke={color} strokeWidth="1.3" />
  </svg>
);

export const LinkShareIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M6.6 9.4L9.4 6.6" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
    <path d="M9.8 4.4L11.1 3.1C12.1 2.1 13.7 3.7 12.7 4.7L11.1 6.3" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    <path d="M6.2 11.6L4.9 12.9C3.9 13.9 2.3 12.3 3.3 11.3L4.9 9.7" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const SparkIdeaIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 2.2C5.9 2.2 4.3 3.8 4.3 5.8C4.3 7.2 5.2 8.2 6 9.1V10.8H10V9.1C10.8 8.2 11.7 7.2 11.7 5.8C11.7 3.8 10.1 2.2 8 2.2Z" stroke={color} strokeWidth="1.35" strokeLinejoin="round" />
    <path d="M6.3 13H9.7" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
  </svg>
);

export const SlidersGearIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2.5 4.8H13.5M2.5 8H13.5M2.5 11.2H13.5" stroke={color} strokeWidth="1.35" strokeLinecap="round" />
    <circle cx="5.5" cy="4.8" r="1.4" fill="currentColor" />
    <circle cx="10.5" cy="8" r="1.4" fill="currentColor" />
    <circle cx="6.8" cy="11.2" r="1.4" fill="currentColor" />
  </svg>
);

export const BookGuideIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 3.2H7.2C7.7 3.2 8 3.5 8 4V12.8C7.6 12.3 7 12.1 6.3 12.1H3V3.2Z" stroke={color} strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M13 3.2H8.8C8.3 3.2 8 3.5 8 4V12.8C8.4 12.3 9 12.1 9.7 12.1H13V3.2Z" stroke={color} strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

export const KeyboardKeyIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="3.5" width="12" height="9" rx="1.6" stroke={color} strokeWidth="1.35" />
    <path d="M4.5 6.5H6M7.5 6.5H9M10.5 6.5H11.5M5 9.5H11" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const WifiStatusIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2.5 6.2C5.6 3.5 10.4 3.5 13.5 6.2" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    <path d="M4.8 8.8C6.6 7.2 9.4 7.2 11.2 8.8" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="8" cy="11.6" r="1.2" fill={color} />
  </svg>
);

export const TimerClockIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8.8" r="5.2" stroke={color} strokeWidth="1.4" />
    <path d="M6.2 2H9.8" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    <path d="M8 5.6V9L10.3 10.2" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SwordsDuelIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 13L12.5 3.5M12.5 3.5H9.8M12.5 3.5V6.2" stroke={color} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M13 13L3.5 3.5M3.5 3.5H6.2M3.5 3.5V6.2" stroke={color} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M2.2 10.8L5.2 13.8M13.8 10.8L10.8 13.8" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const TrophyCupIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4.8 3H11.2V6.8C11.2 8.7 9.8 10.2 8 10.2C6.2 10.2 4.8 8.7 4.8 6.8V3Z" stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M4.8 4.2H3.2C2.6 4.2 2.2 4.6 2.2 5.2V6C2.2 7 3.1 7.8 4.8 7.8" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
    <path d="M11.2 4.2H12.8C13.4 4.2 13.8 4.6 13.8 5.2V6C13.8 7 12.9 7.8 11.2 7.8" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
    <path d="M8 10.2V12.8M5.4 13H10.6" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const FlagPinIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 2.5V14" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
    <path d="M4 3H12.2L10.4 5.8L12.2 8.5H4" stroke={color} strokeWidth="1.35" strokeLinejoin="round" fill={color} fillOpacity="0.2" />
  </svg>
);

export const BotCircuitIcon: React.FC<ExIconProps> = ({ size = 14, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="3" y="4.5" width="10" height="8.5" rx="2" stroke={color} strokeWidth="1.35" />
    <path d="M8 2V4.5" stroke={color} strokeWidth="1.35" strokeLinecap="round" />
    <circle cx="6" cy="8.2" r="1" fill={color} />
    <circle cx="10" cy="8.2" r="1" fill={color} />
    <path d="M5.8 10.8H10.2" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const DownloadPngIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 2.5V10M8 10L5.2 7.2M8 10L10.8 7.2" stroke={color} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3 12.8H13" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
  </svg>
);

export const RefreshArcIcon: React.FC<ExIconProps> = ({ size = 13, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M13 8A5 5 0 1 1 11.4 4.3" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
    <path d="M11.6 2.3V4.8H9.1" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SplitPaneIcon: React.FC<ExIconProps> = ({ size = 12, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.6" stroke={color} strokeWidth="1.35" />
    <path d="M2.2 8H13.8" stroke={color} strokeWidth="1.35" />
  </svg>
);

export type AppIconId =
  | 'account'
  | 'auth'
  | 'admin'
  | 'about'
  | 'welcome'
  | 'ide'
  | 'copilot'
  | 'challenges'
  | 'interview'
  | 'challenges-interview'
  | 'pvp'
  | 'challenges-pvp'
  | 'detective'
  | 'erd'
  | 'sqlDictionary'
  | 'help'
  | 'wizard'
  | 'settings'
  | 'crt'
  | 'tour'
  | 'reboot'
  | 'contributors'
  | 'legal'
  | 'cookies'
  | 'network'
  | 'network_offline'
  | 'recycle'
  | 'launchpad'
  | 'shutdown';

interface AppIconMeta {
  from: string;
  to: string;
  accent: string;
  renderGlyph: (stroke: string, accent: string) => React.ReactNode;
}

const APP_ICON_REGISTRY: Record<AppIconId, AppIconMeta> = {
  account: {
    from: '#1e3a8a',
    to: '#0f172a',
    accent: '#93c5fd',
    renderGlyph: (s, a) => (
      <>
        <path d="M12 3.2L18.8 6V11.2C18.8 15.6 15.9 19.2 12 20.8C8.1 19.2 5.2 15.6 5.2 11.2V6L12 3.2Z" stroke={s} strokeWidth="1.65" strokeLinejoin="round" />
        <circle cx="12" cy="9.6" r="2.2" fill={a} />
        <path d="M8.6 15.8C9.3 14.1 10.6 13.4 12 13.4C13.4 13.4 14.7 14.1 15.4 15.8" stroke={a} strokeWidth="1.6" strokeLinecap="round" />
      </>
    ),
  },
  auth: {
    from: '#3730a3',
    to: '#1e1b4b',
    accent: '#a5b4fc',
    renderGlyph: (s, a) => (
      <>
        <circle cx="9.2" cy="12" r="3.4" stroke={s} strokeWidth="1.7" />
        <circle cx="9.2" cy="12" r="1.1" fill={a} />
        <path d="M12.6 12H19.2V14.8M16.4 12V14.2" stroke={s} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  admin: {
    from: '#1d4ed8',
    to: '#0f172a',
    accent: '#7dd3fc',
    renderGlyph: (s, a) => (
      <>
        <rect x="4.5" y="4.5" width="15" height="15" rx="3" stroke={s} strokeWidth="1.65" />
        <circle cx="12" cy="10" r="2.2" fill={a} />
        <path d="M8.4 15.8C9.2 14.2 10.5 13.6 12 13.6C13.5 13.6 14.8 14.2 15.6 15.8" stroke={a} strokeWidth="1.55" strokeLinecap="round" />
      </>
    ),
  },
  about: {
    from: '#0f172a',
    to: '#0c4a6e',
    accent: '#38bdf8',
    renderGlyph: (s, a) => (
      <>
        <path d="M7.5 17V7.2L16.5 16.8V7" stroke={s} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <polygon points="12,9.8 14.2,12 12,14.2 9.8,12" fill={a} />
      </>
    ),
  },
  welcome: {
    from: '#0f172a',
    to: '#0c4a6e',
    accent: '#38bdf8',
    renderGlyph: (s, a) => (
      <>
        <path d="M7.5 17V7.2L16.5 16.8V7" stroke={s} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <polygon points="12,9.8 14.2,12 12,14.2 9.8,12" fill={a} />
      </>
    ),
  },
  ide: {
    from: '#0369a1',
    to: '#0f172a',
    accent: '#7dd3fc',
    renderGlyph: (s, a) => (
      <>
        <ellipse cx="12" cy="6.6" rx="6.5" ry="2.5" stroke={s} strokeWidth="1.65" />
        <path d="M5.5 6.6V12C5.5 13.4 8.4 14.5 12 14.5C15.6 14.5 18.5 13.4 18.5 12V6.6" stroke={s} strokeWidth="1.65" />
        <path d="M5.5 12V17.4C5.5 18.8 8.4 19.9 12 19.9C15.6 19.9 18.5 18.8 18.5 17.4V12" stroke={s} strokeWidth="1.65" />
        <path d="M8.8 10.2L10.4 11.4L8.8 12.6" stroke={a} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  copilot: {
    from: '#5b21b6',
    to: '#1e1b4b',
    accent: '#c4b5fd',
    renderGlyph: (s, a) => (
      <>
        <path d="M12 3.8L14 9.5L19.8 11.5L14 13.5L12 19.2L10 13.5L4.2 11.5L10 9.5L12 3.8Z" stroke={s} strokeWidth="1.6" strokeLinejoin="round" fill={a} fillOpacity="0.22" />
        <circle cx="17.8" cy="5.8" r="1.2" fill={a} />
      </>
    ),
  },
  challenges: {
    from: '#b45309',
    to: '#451a03',
    accent: '#fde047',
    renderGlyph: (s, a) => (
      <>
        <path d="M7.5 5H16.5V10.2C16.5 12.7 14.5 14.7 12 14.7C9.5 14.7 7.5 12.7 7.5 10.2V5Z" stroke={s} strokeWidth="1.65" strokeLinejoin="round" />
        <path d="M7.5 6.8H5.4C4.7 6.8 4.2 7.3 4.2 8V8.8C4.2 10.2 5.4 11.2 7.5 11.2" stroke={a} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M16.5 6.8H18.6C19.3 6.8 19.8 7.3 19.8 8V8.8C19.8 10.2 18.6 11.2 16.5 11.2" stroke={a} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M12 14.7V18.2M8.6 18.4H15.4" stroke={s} strokeWidth="1.65" strokeLinecap="round" />
      </>
    ),
  },
  interview: {
    from: '#1e40af',
    to: '#0f172a',
    accent: '#60a5fa',
    renderGlyph: (s, a) => (
      <>
        <circle cx="12" cy="13" r="6.4" stroke={s} strokeWidth="1.65" />
        <path d="M9.6 4.2H14.4" stroke={a} strokeWidth="1.65" strokeLinecap="round" />
        <path d="M12 9.4V13.2L14.8 14.8" stroke={a} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  'challenges-interview': {
    from: '#1e40af',
    to: '#0f172a',
    accent: '#60a5fa',
    renderGlyph: (s, a) => (
      <>
        <circle cx="12" cy="13" r="6.4" stroke={s} strokeWidth="1.65" />
        <path d="M9.6 4.2H14.4" stroke={a} strokeWidth="1.65" strokeLinecap="round" />
        <path d="M12 9.4V13.2L14.8 14.8" stroke={a} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  pvp: {
    from: '#6d28d9',
    to: '#311042',
    accent: '#f472b6',
    renderGlyph: (s, a) => (
      <>
        <path d="M5.5 18.5L17.8 6.2M17.8 6.2H14.2M17.8 6.2V9.8" stroke={s} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M18.5 18.5L6.2 6.2M6.2 6.2H9.8M6.2 6.2V9.8" stroke={a} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  'challenges-pvp': {
    from: '#6d28d9',
    to: '#311042',
    accent: '#f472b6',
    renderGlyph: (s, a) => (
      <>
        <path d="M5.5 18.5L17.8 6.2M17.8 6.2H14.2M17.8 6.2V9.8" stroke={s} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M18.5 18.5L6.2 6.2M6.2 6.2H9.8M6.2 6.2V9.8" stroke={a} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  detective: {
    from: '#334155',
    to: '#0f172a',
    accent: '#fbbf24',
    renderGlyph: (s, a) => (
      <>
        <path d="M4.5 7.5H10L11.8 9.4H19.5V18H4.5V7.5Z" stroke={s} strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="14.2" cy="14" r="3" stroke={a} strokeWidth="1.6" />
        <path d="M16.5 16.3L19.2 19" stroke={a} strokeWidth="1.7" strokeLinecap="round" />
      </>
    ),
  },
  erd: {
    from: '#0f766e',
    to: '#042f2e',
    accent: '#5eead4',
    renderGlyph: (s, a) => (
      <>
        <rect x="4.2" y="5" width="6" height="4.6" rx="1.2" stroke={s} strokeWidth="1.6" />
        <rect x="13.8" y="5" width="6" height="4.6" rx="1.2" stroke={s} strokeWidth="1.6" />
        <rect x="9" y="14.6" width="6" height="4.6" rx="1.2" stroke={a} strokeWidth="1.6" />
        <path d="M10.2 7.3H13.8M12 9.6V14.6" stroke={a} strokeWidth="1.5" strokeLinecap="round" />
      </>
    ),
  },
  sqlDictionary: {
    from: '#047857',
    to: '#064e3b',
    accent: '#6ee7b7',
    renderGlyph: (s, a) => (
      <>
        <path d="M4.5 5.4H10.5C11.3 5.4 12 6 12 6.8V18.4C11.3 17.6 10.4 17.2 9.3 17.2H4.5V5.4Z" stroke={s} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M19.5 5.4H13.5C12.7 5.4 12 6 12 6.8V18.4C12.7 17.6 13.6 17.2 14.7 17.2H19.5V5.4Z" stroke={a} strokeWidth="1.6" strokeLinejoin="round" />
      </>
    ),
  },
  help: {
    from: '#0284c7',
    to: '#0c4a6e',
    accent: '#bae6fd',
    renderGlyph: (s, a) => (
      <>
        <circle cx="12" cy="12" r="7.5" stroke={s} strokeWidth="1.65" />
        <path d="M9.8 9.6C9.8 8.4 10.8 7.5 12 7.5C13.2 7.5 14.2 8.4 14.2 9.5C14.2 10.7 12 11.2 12 12.8" stroke={a} strokeWidth="1.65" strokeLinecap="round" />
        <circle cx="12" cy="15.8" r="1" fill={a} />
      </>
    ),
  },
  wizard: {
    from: '#4338ca',
    to: '#1e1b4b',
    accent: '#a5b4fc',
    renderGlyph: (s, a) => (
      <>
        <path d="M5 19L15.4 8.6" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M16.5 4L17.3 6.2L19.5 7L17.3 7.8L16.5 10L15.7 7.8L13.5 7L15.7 6.2L16.5 4Z" fill={a} />
      </>
    ),
  },
  settings: {
    from: '#475569',
    to: '#1e293b',
    accent: '#94a3b8',
    renderGlyph: (s, a) => (
      <>
        <path d="M4.5 7.5H19.5M4.5 12H19.5M4.5 16.5H19.5" stroke={s} strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8.5" cy="7.5" r="2" fill={a} />
        <circle cx="15.5" cy="12" r="2" fill={a} />
        <circle cx="10.2" cy="16.5" r="2" fill={a} />
      </>
    ),
  },
  crt: {
    from: '#065f46',
    to: '#0f172a',
    accent: '#34d399',
    renderGlyph: (s, a) => (
      <>
        <rect x="4" y="5" width="16" height="11" rx="2" stroke={s} strokeWidth="1.65" />
        <path d="M8.5 19H15.5M12 16V19" stroke={s} strokeWidth="1.65" strokeLinecap="round" />
        <path d="M6.8 10.5H10L11.4 8.4L13.2 12.6L14.5 10.5H17.2" stroke={a} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  tour: {
    from: '#d97706',
    to: '#78350f',
    accent: '#fef08a',
    renderGlyph: (s, a) => (
      <>
        <circle cx="12" cy="12" r="7.5" stroke={s} strokeWidth="1.65" />
        <polygon points="12,7.2 14.5,12 12,16.8 9.5,12" stroke={a} strokeWidth="1.5" fill={a} fillOpacity="0.28" />
      </>
    ),
  },
  reboot: {
    from: '#0e7490',
    to: '#164e63',
    accent: '#67e8f9',
    renderGlyph: (s, a) => (
      <>
        <path d="M18.2 12A6.4 6.4 0 1 1 16.4 7.4" stroke={s} strokeWidth="1.7" strokeLinecap="round" />
        <path d="M16.8 4.6V8H13.4" stroke={a} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  contributors: {
    from: '#0284c7',
    to: '#1e3a8a',
    accent: '#7dd3fc',
    renderGlyph: (s, a) => (
      <>
        <circle cx="12" cy="7.5" r="2.2" stroke={s} strokeWidth="1.55" />
        <circle cx="6.8" cy="15.2" r="2" stroke={a} strokeWidth="1.55" />
        <circle cx="17.2" cy="15.2" r="2" stroke={a} strokeWidth="1.55" />
        <path d="M10.4 9.2L8.2 13.4M13.6 9.2L15.8 13.4M9 15.2H15" stroke={s} strokeWidth="1.35" strokeLinecap="round" />
      </>
    ),
  },
  legal: {
    from: '#334155',
    to: '#1e293b',
    accent: '#cbd5e1',
    renderGlyph: (s, a) => (
      <>
        <path d="M12 5V18.5M7 18.5H17M5.5 8.5H18.5" stroke={s} strokeWidth="1.65" strokeLinecap="round" />
        <path d="M5.5 8.5L3.8 13H7.2L5.5 8.5Z" stroke={a} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M18.5 8.5L16.8 13H20.2L18.5 8.5Z" stroke={a} strokeWidth="1.4" strokeLinejoin="round" />
      </>
    ),
  },
  cookies: {
    from: '#92400e',
    to: '#451a03',
    accent: '#fcd34d',
    renderGlyph: (s, a) => (
      <>
        <path d="M12 3.8L18.4 6.6V11.8C18.4 15.7 15.7 19.1 12 20.4C8.3 19.1 5.6 15.7 5.6 11.8V6.6L12 3.8Z" stroke={s} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M9.4 12.2L11.2 14L14.8 10.2" stroke={a} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  network: {
    from: '#047857',
    to: '#064e3b',
    accent: '#34d399',
    renderGlyph: (s, a) => (
      <>
        <path d="M4.8 9.2C8.8 5.6 15.2 5.6 19.2 9.2" stroke={s} strokeWidth="1.7" strokeLinecap="round" />
        <path d="M7.6 12.4C10 10.2 14 10.2 16.4 12.4" stroke={a} strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="12" cy="16.2" r="1.4" fill={a} />
      </>
    ),
  },
  network_offline: {
    from: '#475569',
    to: '#1e293b',
    accent: '#f87171',
    renderGlyph: (s, a) => (
      <>
        <path d="M5.2 9.6C9 6.2 15 6.2 18.8 9.6" stroke={s} strokeWidth="1.65" strokeLinecap="round" opacity="0.55" />
        <path d="M5.5 18L18.5 5" stroke={a} strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
  },
  recycle: {
    from: '#334155',
    to: '#0f172a',
    accent: '#94a3b8',
    renderGlyph: (s, a) => (
      <>
        <path d="M5.5 7.2H18.5M9.5 7.2V5H14.5V7.2" stroke={s} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7.2 7.2L8.1 18.5H15.9L16.8 7.2" stroke={s} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10.4 10.8V15.2M13.6 10.8V15.2" stroke={a} strokeWidth="1.5" strokeLinecap="round" />
      </>
    ),
  },
  launchpad: {
    from: '#6d28d9',
    to: '#312e81',
    accent: '#c4b5fd',
    renderGlyph: (s, a) => (
      <>
        <rect x="5" y="5" width="5.8" height="5.8" rx="1.6" fill={s} />
        <rect x="13.2" y="5" width="5.8" height="5.8" rx="1.6" fill={a} />
        <rect x="5" y="13.2" width="5.8" height="5.8" rx="1.6" fill={a} />
        <rect x="13.2" y="13.2" width="5.8" height="5.8" rx="1.6" fill={s} />
      </>
    ),
  },
  shutdown: {
    from: '#991b1b',
    to: '#450a0a',
    accent: '#fca5a5',
    renderGlyph: (s, a) => (
      <>
        <path d="M12 4.5V11" stroke={a} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M7.4 7.6C5.9 9 5.2 10.8 5.2 12.8C5.2 16.5 8.2 19.5 12 19.5C15.8 19.5 18.8 16.5 18.8 12.8C18.8 10.8 18.1 9 16.6 7.6" stroke={s} strokeWidth="1.7" strokeLinecap="round" />
      </>
    ),
  },
};

export interface AppIconProps {
  id: AppIconId;
  variant?: 'tile' | 'inline';
  size?: number;
  color?: string;
}

export const AppIcon: React.FC<AppIconProps> = ({
  id,
  variant = 'inline',
  size = variant === 'tile' ? 38 : 14,
  color = 'currentColor',
}) => {
  const meta = APP_ICON_REGISTRY[id] || APP_ICON_REGISTRY.ide;
  const gradId = `ex-tile-${id}`;

  if (variant === 'inline') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        {meta.renderGlyph(color, color)}
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 38 38" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={meta.from} />
          <stop offset="100%" stopColor={meta.to} />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="35" height="35" rx="9.5" fill={`url(#${gradId})`} />
      <rect x="2" y="2" width="34" height="34" rx="9" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
      <g transform="translate(7, 7)">{meta.renderGlyph('#ffffff', meta.accent)}</g>
    </svg>
  );
};
