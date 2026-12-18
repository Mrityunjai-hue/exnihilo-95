import React from 'react';

/**
 * Win95Icons.tsx — Authentic Pixel-Art & Vector Icon Set for ExNihilo 95 Desktop
 */

// 1. Author Shield Icon (MS Shield emblem)
export const AuthorShieldIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 3L4 9V17C4 24.5 10 31.5 18 34C26 31.5 32 24.5 32 17V9L18 3Z" fill="#1b2a4a" stroke="#ffffff" strokeWidth="1.5" />
    <path d="M18 4.5L5.5 10V17C5.5 23.5 11 29.8 18 32.2V4.5Z" fill="#2c4475" />
    <path d="M18 4.5V32.2C25 29.8 30.5 23.5 30.5 17V10L18 4.5Z" fill="#4466aa" />
    <rect x="7" y="11" width="22" height="12" rx="1" fill="#111c33" stroke="#8bbcf7" strokeWidth="1" opacity="0.8" />
    <text x="11" y="21" font-family="'Courier New', monospace" font-size="10" font-weight="900" fill="#ffffff" letter-spacing="1">MS</text>
  </svg>
);

// 2. Reboot 95 Icon (Power Ring with Refresh Arrows)
export const RebootIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#0f2638" stroke="#3877ab" strokeWidth="1.5" />
    <path d="M18 7A11 11 0 1 1 7 18" stroke="#50e3c2" strokeWidth="3" strokeLinecap="round" />
    <polygon points="7,11 12,18 3,18" fill="#50e3c2" />
    <circle cx="18" cy="18" r="5" fill="#ffffff" stroke="#0f2638" strokeWidth="1.5" />
    <line x1="18" y1="14" x2="18" y2="17" stroke="#0f2638" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// 3. About ExNihilo Icon (Cosmic Spiral Galaxy Window)
export const AboutIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="4" width="30" height="28" fill="#c0c0c0" stroke="#ffffff" strokeWidth="1.5" />
    <line x1="3" y1="32" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <line x1="33" y1="4" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <rect x="5" y="6" width="26" height="5" fill="navy" />
    <rect x="5" y="13" width="22" height="17" fill="#090514" />
    {/* Cosmic Galaxy Spiral */}
    <ellipse cx="16" cy="21" rx="8" ry="4" fill="none" stroke="#a855f7" strokeWidth="1.5" transform="rotate(-25 16 21)" />
    <ellipse cx="16" cy="21" rx="5" ry="2" fill="none" stroke="#60a5fa" strokeWidth="1.5" transform="rotate(35 16 21)" />
    <circle cx="16" cy="21" r="2" fill="#ffffff" />
    {/* Window Controls */}
    <rect x="24" y="15" width="5" height="4" fill="#c0c0c0" stroke="#000" strokeWidth="0.5" />
  </svg>
);

// 4. Join the Team Icon (Team Circle of 5 People)
export const TeamIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="15" fill="#15243b" stroke="#ffffff" strokeWidth="1" />
    {/* 5 Colored Figures */}
    <circle cx="18" cy="8" r="3" fill="#38bdf8" />
    <circle cx="27" cy="14" r="3" fill="#f43f5e" />
    <circle cx="23" cy="25" r="3" fill="#fbbf24" />
    <circle cx="13" cy="25" r="3" fill="#34d399" />
    <circle cx="9" cy="14" r="3" fill="#a78bfa" />
    {/* Connecting hands circle */}
    <circle cx="18" cy="18" r="8" fill="none" stroke="#64748b" strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

// 5. SQL IDE Icon (3D Database Cylinder Window)
export const IdeIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="4" width="30" height="28" fill="#c0c0c0" stroke="#ffffff" strokeWidth="1.5" />
    <line x1="3" y1="32" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <line x1="33" y1="4" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <rect x="5" y="6" width="26" height="5" fill="navy" />
    <rect x="5" y="13" width="26" height="17" fill="#1e293b" />
    {/* 3D Database Cylinder */}
    <g transform="translate(11, 15)">
      <path d="M 0,10 L 0,14 C 0,17 14,17 14,14 L 14,10 Z" fill="#3b82f6" stroke="#0f172a" strokeWidth="0.8" />
      <ellipse cx="7" cy="10" rx="7" ry="3" fill="#60a5fa" stroke="#0f172a" strokeWidth="0.8" />

      <path d="M 0,4 L 0,8 C 0,11 14,11 14,8 L 14,4 Z" fill="#3b82f6" stroke="#0f172a" strokeWidth="0.8" />
      <ellipse cx="7" cy="4" rx="7" ry="3" fill="#93c5fd" stroke="#0f172a" strokeWidth="0.8" />
    </g>
  </svg>
);

// 6. Legal & IP Notice Icon (Judge Gavel & Patent Scroll)
export const LegalIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Patent Scroll */}
    <rect x="6" y="8" width="18" height="24" rx="2" fill="#fef3c7" stroke="#b45309" strokeWidth="1.5" />
    <line x1="10" y1="13" x2="20" y2="13" stroke="#d97706" strokeWidth="1.5" />
    <line x1="10" y1="17" x2="18" y2="17" stroke="#d97706" strokeWidth="1.5" />
    <text x="11" y="25" font-family="'Courier New', monospace" font-size="7" font-weight="bold" fill="#78350f">IP</text>
    {/* Gavel */}
    <g transform="rotate(-30 22 18)">
      <rect x="18" y="10" width="12" height="6" rx="1" fill="#78350f" stroke="#451a03" strokeWidth="1" />
      <rect x="23" y="16" width="2" height="14" fill="#b45309" stroke="#451a03" strokeWidth="0.8" />
    </g>
  </svg>
);

// 7. SQL Dictionary Icon (Stacked Reference Books)
export const DictionaryIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Stacked Books */}
    <rect x="4" y="24" width="28" height="6" rx="1" fill="#ef4444" stroke="#991b1b" strokeWidth="1" />
    <rect x="6" y="17" width="26" height="6" rx="1" fill="#3b82f6" stroke="#1d4ed8" strokeWidth="1" />
    <rect x="3" y="10" width="28" height="6" rx="1" fill="#10b981" stroke="#047857" strokeWidth="1" />
    {/* Open Dictionary on Top */}
    <path d="M 5,6 Q 18,2 31,6 L 31,12 Q 18,8 5,12 Z" fill="#fffbeb" stroke="#b45309" strokeWidth="1" />
    <line x1="18" y1="4" x2="18" y2="10" stroke="#b45309" strokeWidth="1" />
    <text x="7" y="9" font-family="'Courier New', monospace" font-size="4" font-weight="900" fill="#78350f">SQL</text>
  </svg>
);

// 8. Recycle Bin Icon (Trash Bin with Refresh Arrows)
export const RecycleBinIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Win95 Wireframe Trash Can */}
    <path d="M8 10 L11 31 L25 31 L28 10 Z" fill="#e2e8f0" stroke="#475569" strokeWidth="1.5" />
    <ellipse cx="18" cy="10" rx="10" ry="3" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
    {/* Blue Refresh Arrows inside */}
    <path d="M 14,17 A 5,5 0 0,1 22,17" fill="none" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" />
    <polygon points="22,14 25,18 20,18" fill="#0284c7" />
    <path d="M 22,23 A 5,5 0 0,1 14,23" fill="none" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" />
    <polygon points="14,26 11,22 16,22" fill="#0284c7" />
  </svg>
);

// 9. Query Tutorial Icon (Question Mark Window with Flowchart)
export const TutorialIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="4" width="30" height="28" fill="#c0c0c0" stroke="#ffffff" strokeWidth="1.5" />
    <line x1="3" y1="32" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <line x1="33" y1="4" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <rect x="5" y="6" width="26" height="5" fill="navy" />
    <rect x="5" y="13" width="26" height="17" fill="#f8fafc" />
    {/* Flowchart Nodes */}
    <rect x="7" y="15" width="8" height="4" rx="1" fill="#3b82f6" />
    <rect x="21" y="15" width="8" height="4" rx="1" fill="#10b981" />
    <rect x="14" y="24" width="8" height="4" rx="1" fill="#f59e0b" />
    <line x1="11" y1="19" x2="18" y2="24" stroke="#64748b" strokeWidth="1" />
    <line x1="25" y1="19" x2="18" y2="24" stroke="#64748b" strokeWidth="1" />
    {/* Red Question Mark */}
    <text x="14" y="23" font-family="sans-serif" font-size="14" font-weight="900" fill="#dc2626">?</text>
  </svg>
);

// 10. Setup Wizard Icon (Wizard Hat & Robot Builder Engine)
export const WizardIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="4" width="30" height="28" fill="#c0c0c0" stroke="#ffffff" strokeWidth="1.5" />
    <line x1="3" y1="32" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <line x1="33" y1="4" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <rect x="5" y="6" width="26" height="5" fill="navy" />
    {/* Wizard Hat & Wand */}
    <g transform="translate(6, 12)">
      <polygon points="12,2 4,16 20,16" fill="#4338ca" stroke="#312e81" strokeWidth="1" />
      <ellipse cx="12" cy="16" rx="10" ry="3" fill="#312e81" />
      <polygon points="12,5 14,8 11,8" fill="#fbbf24" />
      {/* Magic Wand */}
      <line x1="2" y1="4" x2="18" y2="18" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
      <circle cx="2" cy="4" r="2" fill="#ffffff" />
    </g>
  </svg>
);

// 11. Options & Config Icon (Control Knobs, Switches & Dials)
export const OptionsIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="4" width="30" height="28" fill="#c0c0c0" stroke="#ffffff" strokeWidth="1.5" />
    <line x1="3" y1="32" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <line x1="33" y1="4" x2="33" y2="32" stroke="#404040" strokeWidth="2" />
    <rect x="5" y="6" width="26" height="5" fill="navy" />
    {/* Controls & Dials */}
    <rect x="7" y="15" width="10" height="4" rx="2" fill="#10b981" />
    <circle cx="15" cy="17" r="2" fill="#ffffff" />
    
    <rect x="7" y="21" width="10" height="4" rx="2" fill="#64748b" />
    <circle cx="9" cy="23" r="2" fill="#ffffff" />

    {/* Metallic Rotary Dial */}
    <circle cx="24" cy="21" r="6" fill="#94a3b8" stroke="#334155" strokeWidth="1.5" />
    <line x1="24" y1="21" x2="27" y2="18" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// 12. Guided Tour Icon (Glowing Lightbulb)
export const TourIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Glow Rays */}
    <line x1="18" y1="2" x2="18" y2="5" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
    <line x1="7" y1="7" x2="9" y2="9" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
    <line x1="29" y1="7" x2="27" y2="9" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
    {/* Bulb Glass */}
    <path d="M 11,15 C 11,10 25,10 25,15 C 25,19 21,21 21,25 L 15,25 C 15,21 11,19 11,15 Z" fill="#fef08a" stroke="#d97706" strokeWidth="1.5" />
    {/* Filament */}
    <path d="M 16,18 L 18,14 L 20,18" fill="none" stroke="#d97706" strokeWidth="1.5" strokeLinecap="round" />
    {/* Screw Base */}
    <rect x="15" y="26" width="6" height="3" fill="#94a3b8" stroke="#475569" strokeWidth="1" />
    <rect x="16" y="29" width="4" height="2" rx="1" fill="#475569" />
  </svg>
);

// 13. Challenge Arena Trophy Icon
export const ChallengeIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="30" width="16" height="4" fill="#808080" stroke="#000000" strokeWidth="1" />
    <rect x="12" y="27" width="12" height="3" fill="#c0c0c0" stroke="#000000" strokeWidth="1" />
    <rect x="16" y="21" width="4" height="6" fill="#ffd700" stroke="#b8860b" strokeWidth="1" />
    <path d="M8 5H28V15C28 20.5 23.5 22 18 22C12.5 22 8 20.5 8 15V5Z" fill="#ffd700" stroke="#b8860b" strokeWidth="1.5" />
    <path d="M10 7H18V19C13.5 19 10 17.5 10 13V7Z" fill="#ffec8b" />
    <path d="M5 8C3 8 3 14 8 14" stroke="#ffd700" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <path d="M31 8C33 8 33 14 28 14" stroke="#ffd700" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <path d="M18 9L19.5 12H23L20 14L21.5 17L18 15L14.5 17L16 14L13 12H16.5L18 9Z" fill="#ffffff" stroke="#b8860b" strokeWidth="0.5" />
  </svg>
);

// 14. Case Files Detective Icon (Windows 95 Investigation Docket)
export const DetectiveIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Manila Folder Tab & Body */}
    <path d="M4 8H15L18 11H32V30H4V8Z" fill="#e6c280" stroke="#000000" strokeWidth="1.2" />
    <path d="M4 12H32V30H4V12Z" fill="#f5d79e" stroke="#000000" strokeWidth="1.2" />
    <line x1="8" y1="16" x2="22" y2="16" stroke="#8c6d1f" strokeWidth="1.5" />
    <line x1="8" y1="20" x2="20" y2="20" stroke="#8c6d1f" strokeWidth="1.5" />
    {/* Magnifying Glass */}
    <circle cx="23" cy="22" r="6" fill="#cbe6f6" stroke="#000000" strokeWidth="1.5" fillOpacity="0.8" />
    <line x1="27.5" y1="26.5" x2="33" y2="32" stroke="#000000" strokeWidth="3" strokeLinecap="round" />
    <line x1="28.5" y1="27.5" x2="32" y2="31" stroke="#d4af37" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

// 15. Gemini SQL Copilot Icon (Windows 95 Retro AI Robot Assistant)
export const CopilotIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <line x1="8" y1="1" x2="8" y2="4" stroke="#d97706" strokeWidth="1.2" strokeLinecap="round" />
    <circle cx="8" cy="1.5" r="1.2" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.5" />
    <rect x="2.5" y="4" width="11" height="9" rx="1" fill="#c0c0c0" stroke="#000000" strokeWidth="1" />
    <line x1="3" y1="4.5" x2="13" y2="4.5" stroke="#ffffff" strokeWidth="0.8" />
    <rect x="4" y="6" width="8" height="4" fill="#000080" stroke="#000000" strokeWidth="0.6" />
    <rect x="5.5" y="7" width="2" height="2" fill="#00ffff" />
    <rect x="8.5" y="7" width="2" height="2" fill="#00ffff" />
    <rect x="1" y="7" width="1.5" height="3" fill="#808080" stroke="#000000" strokeWidth="0.5" />
    <rect x="13.5" y="7" width="1.5" height="3" fill="#808080" stroke="#000000" strokeWidth="0.5" />
    <rect x="5" y="13.5" width="6" height="1.5" fill="#475569" stroke="#000000" strokeWidth="0.5" />
  </svg>
);

// 16. Mock Interview Stopwatch Icon (Windows 95 Cobalt & Silver Chronometer)
export const MockInterviewIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="14" y="3" width="8" height="3" fill="#c0c0c0" stroke="#000000" strokeWidth="1" />
    <rect x="16.5" y="6" width="3" height="2" fill="#808080" />
    <circle cx="18" cy="20" r="12" fill="#000080" stroke="#000000" strokeWidth="1.5" />
    <circle cx="18" cy="20" r="9.5" fill="#e2e8f0" stroke="#ffffff" strokeWidth="1" />
    <line x1="18" y1="20" x2="18" y2="13" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
    <line x1="18" y1="20" x2="23" y2="23" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="18" cy="20" r="1.8" fill="#000080" />
  </svg>
);

// 17. PvP Friends Crossed Swords Shield Icon (Windows 95 Crimson/Gold vs Cobalt)
export const PvpDuelIcon: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 4L30 9V18C30 25 24.5 29.8 18 32C11.5 29.8 6 25 6 18V9L18 4Z" fill="#1e293b" stroke="#000000" strokeWidth="1.5" />
    <path d="M18 6L27.5 10V18C27.5 23.5 23 27.6 18 29.5V6Z" fill="#7c3aed" fillOpacity="0.45" />
    <path d="M10 26L25 11M25 11H20.5M25 11V15.5" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M26 26L11 11M11 11H15.5M11 11V15.5" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
