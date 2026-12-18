'use client';

/**
 * DesktopShellFrame.tsx — 20px Mac-Style Curved Refractive Glass Slab Frame
 *
 * - Pass-through (<>{children}</>) in normal Web browsers & SSR (zero impact on existing site).
 * - Active inside Tauri Desktop App (.exe) or ?desktopPreview=1:
 *   Wraps the app inside a 20px squircle transparent glass cutout with chromatic
 *   light-dispersion edges, Mac traffic lights, drag/resize strips, cursor light sheen,
 *   and CSS containment trapping all fixed/viewport elements cleanly inside the curved slab.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  isDesktopApp,
  isRealTauriWindow,
  isDesktopWindowMaximized,
  minimizeDesktopWindow,
  toggleMaximizeDesktopWindow,
  closeDesktopWindow,
  startDesktopDrag,
  startDesktopResize,
  readOpenedDesktopFile,
  setDesktopWin11Acrylic,
  checkDesktopUpdate,
  installReadyDesktopUpdate,
  type DesktopResizeDirection,
  type DesktopUpdateState,
  type OpenedDesktopFile,
} from '../../utils/desktopRuntime';
import { ExNihiloLogo } from '../Brand/ExNihiloLogo';

export interface DesktopShellFrameProps {
  children: React.ReactNode;
  activeTitle?: string;
  onOpenDesktopFile?: (file: OpenedDesktopFile) => void;
  onOpenDeepLink?: (url: string) => void;
}

const RESIZE_HANDLES: Array<{ dir: DesktopResizeDirection; style: React.CSSProperties; cursor: string }> = [
  { dir: 'North', style: { top: 0, left: 16, right: 16, height: 6 }, cursor: 'ns-resize' },
  { dir: 'South', style: { bottom: 0, left: 16, right: 16, height: 6 }, cursor: 'ns-resize' },
  { dir: 'West', style: { left: 0, top: 16, bottom: 16, width: 6 }, cursor: 'ew-resize' },
  { dir: 'East', style: { right: 0, top: 16, bottom: 16, width: 6 }, cursor: 'ew-resize' },
  { dir: 'NorthWest', style: { top: 0, left: 0, width: 16, height: 16 }, cursor: 'nwse-resize' },
  { dir: 'NorthEast', style: { top: 0, right: 0, width: 16, height: 16 }, cursor: 'nesw-resize' },
  { dir: 'SouthWest', style: { bottom: 0, left: 0, width: 16, height: 16 }, cursor: 'nesw-resize' },
  { dir: 'SouthEast', style: { bottom: 0, right: 0, width: 16, height: 16 }, cursor: 'nwse-resize' },
];

export const DesktopShellFrame: React.FC<DesktopShellFrameProps> = ({
  children,
  activeTitle = 'ExNihilo 95 SQL Studio',
  onOpenDesktopFile,
  onOpenDeepLink,
}) => {
  const [desktopActive, setDesktopActive] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [glassPerf, setGlassPerf] = useState<'refractive' | 'lite'>('refractive');
  const [nativeBlur, setNativeBlur] = useState(false);
  const [hoveredTraffic, setHoveredTraffic] = useState(false);
  const [updateState, setUpdateState] = useState<DesktopUpdateState>({ status: 'idle' });

  const shellRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const active = isDesktopApp();
    setDesktopActive(active);
    if (!active || typeof document === 'undefined') return;

    document.documentElement.setAttribute('data-desktop-app', '1');
    try {
      const savedPerf = localStorage.getItem('exnihilo_glass_perf');
      if (savedPerf === 'lite') setGlassPerf('lite');
    } catch {}

    if (isRealTauriWindow()) {
      isDesktopWindowMaximized().then(setIsMaximized).catch(() => {});
      checkDesktopUpdate().catch(() => {});
    } else {
      try {
        const params = new URLSearchParams(window.location.search);
        const mockVer = params.get('mockUpdate');
        if (mockVer) {
          setUpdateState({ status: 'ready', version: mockVer, notes: `Update v${mockVer} ready` });
        }
      } catch {}
    }

    const onUpdateEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<DesktopUpdateState>).detail;
      if (detail && detail.status) {
        setUpdateState(detail);
      }
    };

    const onResize = () => {
      if (isRealTauriWindow()) {
        isDesktopWindowMaximized().then(setIsMaximized).catch(() => {});
      }
    };
    window.addEventListener('exnihilo-desktop-update', onUpdateEvent);
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('exnihilo-desktop-update', onUpdateEvent);
      window.removeEventListener('resize', onResize);
      document.documentElement.removeAttribute('data-desktop-app');
    };
  }, []);

  // Listen for Tauri deep-link / Explorer double-click launch-args events
  useEffect(() => {
    if (!desktopActive || !isRealTauriWindow()) return;

    const handleLaunchArg = async (argStr: string) => {
      const val = String(argStr || '').trim();
      if (!val) return;
      if (/^exnihilo:\/\//i.test(val)) {
        onOpenDeepLink?.(val);
        return;
      }
      const fileData = await readOpenedDesktopFile(val);
      if (fileData) {
        onOpenDesktopFile?.(fileData);
      }
    };

    const onCustomLaunch = (ev: Event) => {
      const custom = ev as CustomEvent<string | string[]>;
      const list = Array.isArray(custom.detail) ? custom.detail : [custom.detail];
      for (const item of list) {
        if (item) handleLaunchArg(item);
      }
    };

    window.addEventListener('exnihilo-desktop-launch-arg', onCustomLaunch);
    return () => {
      window.removeEventListener('exnihilo-desktop-launch-arg', onCustomLaunch);
    };
  }, [desktopActive, onOpenDesktopFile, onOpenDeepLink]);

  // 60fps zero-reflow cursor light sheen on refractive curved bezel
  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (glassPerf === 'lite' || !shellRef.current) return;
      if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return;
      }
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const el = shellRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
        const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
        el.style.setProperty('--glass-glint-x', `${xPct.toFixed(1)}%`);
        el.style.setProperty('--glass-glint-y', `${yPct.toFixed(1)}%`);
      });
    },
    [glassPerf]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  if (!desktopActive) {
    return <>{children}</>;
  }

  const handleToggleMaximize = async () => {
    if (isRealTauriWindow()) {
      const next = await toggleMaximizeDesktopWindow();
      setIsMaximized(next);
    } else {
      setIsMaximized((prev) => !prev);
    }
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  };

  const togglePerf = () => {
    const next = glassPerf === 'refractive' ? 'lite' : 'refractive';
    setGlassPerf(next);
    try {
      localStorage.setItem('exnihilo_glass_perf', next);
    } catch {}
  };

  const toggleWin11Acrylic = async () => {
    const next = !nativeBlur;
    const ok = await setDesktopWin11Acrylic(next);
    if (ok) setNativeBlur(next);
  };

  return (
    <div
      className={`desktop-glass-slab-viewport ${isMaximized ? 'is-maximized' : ''}`}
      data-testid="desktop-glass-viewport"
    >
      <div
        ref={shellRef}
        className={`desktop-glass-slab-shell ${isMaximized ? 'is-maximized' : ''}`}
        data-glass-perf={glassPerf}
        data-testid="desktop-glass-slab-shell"
        onPointerMove={handlePointerMove}
      >
        {/* Framing Resize Hitboxes (Desktop .exe floating mode) */}
        {!isMaximized &&
          RESIZE_HANDLES.map(({ dir, style, cursor }) => (
            <div
              key={dir}
              aria-hidden="true"
              onMouseDown={(e) => {
                e.stopPropagation();
                startDesktopResize(dir);
              }}
              style={{
                position: 'absolute',
                zIndex: 1000010,
                cursor,
                ...style,
              }}
            />
          ))}

        {/* Top Curved Glass Titlebar with Authentic Mac Traffic Lights */}
        <header
          className="desktop-slab-topbar"
          data-tauri-drag-region=""
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            if (e.button === 0) startDesktopDrag();
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            handleToggleMaximize();
          }}
        >
          <div
            className="desktop-traffic-lights"
            onMouseEnter={() => setHoveredTraffic(true)}
            onMouseLeave={() => setHoveredTraffic(false)}
          >
            <button
              type="button"
              aria-label="Close application"
              title="Close"
              data-testid="desktop-btn-close"
              className="desktop-traffic-dot dot-close"
              onClick={() => closeDesktopWindow()}
            >
              {hoveredTraffic && (
                <svg width="8" height="8" viewBox="0 0 8 8" stroke="#4d0000" strokeWidth="1.4" strokeLinecap="round">
                  <path d="M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5" />
                </svg>
              )}
            </button>
            <button
              type="button"
              aria-label="Minimize window"
              title="Minimize"
              data-testid="desktop-btn-minimize"
              className="desktop-traffic-dot dot-minimize"
              onClick={() => minimizeDesktopWindow()}
            >
              {hoveredTraffic && (
                <svg width="8" height="8" viewBox="0 0 8 8" stroke="#5c3c00" strokeWidth="1.4" strokeLinecap="round">
                  <path d="M1.5 4H6.5" />
                </svg>
              )}
            </button>
            <button
              type="button"
              aria-label="Maximize or restore window"
              title={isMaximized ? 'Restore' : 'Maximize'}
              data-testid="desktop-btn-maximize"
              className="desktop-traffic-dot dot-maximize"
              onClick={handleToggleMaximize}
            >
              {hoveredTraffic && (
                <svg width="8" height="8" viewBox="0 0 8 8" stroke="#004d00" strokeWidth="1.3" strokeLinecap="round">
                  <path d="M1.5 4.8L4.8 1.5M3.2 6.5L6.5 3.2" />
                </svg>
              )}
            </button>
          </div>

          <div className="desktop-slab-title" data-tauri-drag-region="">
            <ExNihiloLogo size={14} showText={false} />
            <span>{activeTitle}</span>
          </div>

          <div className="desktop-slab-actions">
            {updateState.status === 'downloading' && (
              <span
                className="desktop-slab-pill desktop-slab-pill-downloading"
                data-testid="desktop-update-downloading"
                title={`Downloading ExNihilo 95 v${updateState.version || ''}...`}
              >
                &darr; Downloading v{updateState.version || ''} ({updateState.percent ?? 0}%)
              </span>
            )}
            {updateState.status === 'ready' && (
              <button
                type="button"
                className="desktop-slab-pill desktop-slab-pill-update"
                data-testid="desktop-btn-restart-update"
                onClick={() => installReadyDesktopUpdate()}
                title={updateState.notes || `Install ExNihilo 95 v${updateState.version || ''} and restart`}
              >
                &#8635; v{updateState.version || ''} Ready &middot; Restart to Update
              </button>
            )}
            {updateState.status === 'installing' && (
              <span className="desktop-slab-pill desktop-slab-pill-update">
                Restarting to update...
              </span>
            )}
            {isRealTauriWindow() && (
              <button
                type="button"
                className="desktop-slab-pill"
                onClick={toggleWin11Acrylic}
                title="Toggle native Windows 11 DWM Acrylic blur"
              >
                {nativeBlur ? 'OS Acrylic On' : 'OS Acrylic'}
              </button>
            )}
            <button
              type="button"
              className="desktop-slab-pill"
              onClick={togglePerf}
              title="Switch between full Chromatic Refractive edges and low-GPU Lite Glass"
            >
              {glassPerf === 'refractive' ? 'Refractive Glass' : 'Lite Glass'}
            </button>
          </div>
        </header>

        {/* Contained Inner Workspace (traps position:fixed windows & menus inside the 20px curve) */}
        <div className="desktop-slab-content">{children}</div>
      </div>
    </div>
  );
};
