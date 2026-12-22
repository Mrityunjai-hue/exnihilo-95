/**
 * AppShellRouter.tsx — Seamless Switch Between Modern Studio Shell (Default) & Classic Desktop
 *
 * - Default on Desktop/Web (>= 1024px): `<ModernStudioShell />` wrapped in `<DesktopShellFrame />`
 *   so the 20px curved refractive Tauri window shell still works identically on `.exe` builds.
 * - Mobile (< 1024px): delegates straight to `<Desktop />` (PocketSQLChat untouched).
 * - Deep links (?pvp=, ?ghost=, #share=) or Classic Mode switch: delegates straight to `<Desktop />`.
 */

'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { DesktopShellFrame } from '../Desktop/DesktopShellFrame';
import { ModernStudioShell } from './ModernStudioShell';

const Desktop = dynamic(
  () => import('../Win95/Desktop').then((mod) => mod.Desktop),
  { ssr: false }
);

const SHELL_MODE_KEY = 'exnihilo_shell_mode';
const SESSION_CLASSIC_KEY = 'exnihilo_session_classic';

function resolveInitialMode(): 'studio' | 'classic' {
  if (typeof window === 'undefined') return 'studio';
  if (window.innerWidth < 1024) return 'classic';

  const params = new URLSearchParams(window.location.search);
  const queryMode = params.get('shell') || params.get('mode');
  if (queryMode === 'classic' || queryMode === 'win95' || queryMode === 'safe') return 'classic';
  if (queryMode === 'studio') {
    try {
      sessionStorage.removeItem(SESSION_CLASSIC_KEY);
      localStorage.setItem(SHELL_MODE_KEY, 'studio');
    } catch {}
    return 'studio';
  }
  if (params.get('pvp') || params.get('ghost')) return 'classic';
  if (window.location.hash.includes('share=')) return 'classic';

  // Always default fresh browser visits to the latest Modern Studio design;
  // Classic Win95 only stays active if explicitly launched during this session.
  try {
    if (localStorage.getItem(SHELL_MODE_KEY) === 'classic') {
      localStorage.setItem(SHELL_MODE_KEY, 'studio');
    }
    if (sessionStorage.getItem(SESSION_CLASSIC_KEY) === '1') return 'classic';
  } catch {}
  return 'studio';
}

export const AppShellRouter: React.FC = () => {
  const [mode, setMode] = useState<'studio' | 'classic'>(resolveInitialMode);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) {
        setMode('classic');
      } else {
        setMode(resolveInitialMode());
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleSwitchToClassic = (openTarget?: string) => {
    try {
      sessionStorage.setItem(SESSION_CLASSIC_KEY, '1');
      if (!openTarget) {
        localStorage.setItem('exnihilo_active_theme', 'win95-classic');
      }
      if (openTarget) {
        sessionStorage.setItem('exnihilo_classic_open_target', openTarget);
      }
    } catch {}
    setMode('classic');
  };

  if (mode === 'classic') {
    return <Desktop />;
  }

  return (
    <DesktopShellFrame activeTitle="ExNihilo SQL Studio">
      <ModernStudioShell onSwitchToClassic={handleSwitchToClassic} />
    </DesktopShellFrame>
  );
};
