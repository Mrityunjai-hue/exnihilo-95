/**
 * desktopRuntime.ts — Zero-Dependency Bridge Between Next.js Web UI & Rust Tauri v2 Shell
 *
 * Strictly safe on SSR, Web browsers, Vercel, and inside Tauri v2 WebView2.
 * Uses window.__TAURI_INTERNALS__.invoke cleanly so Web builds incur 0 KB of extra JS SDK dependencies.
 */

export type DesktopResizeDirection =
  | 'East'
  | 'North'
  | 'NorthEast'
  | 'NorthWest'
  | 'South'
  | 'SouthEast'
  | 'SouthWest'
  | 'West';

export interface OpenedDesktopFile {
  fileName: string;
  isBinary: boolean;
  textContent?: string;
  bytes?: number[];
}

export interface DesktopUpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'installing' | 'error';
  version?: string;
  percent?: number;
  notes?: string;
}

export async function checkDesktopUpdate(): Promise<string | null> {
  return await invokeDesktop<string>('desktop_check_update');
}

export async function installReadyDesktopUpdate(): Promise<void> {
  await invokeDesktop('desktop_install_ready_update');
}

interface TauriInternalsLike {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInternals(): TauriInternalsLike | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as unknown as { __TAURI_INTERNALS__?: TauriInternalsLike }).__TAURI_INTERNALS__;
  return raw && typeof raw.invoke === 'function' ? raw : null;
}

/** True ONLY when executing inside an actual Tauri Rust WebView window. */
export function isRealTauriWindow(): boolean {
  return Boolean(getTauriInternals());
}

/** True inside the Tauri Desktop app OR when ?desktopPreview=1 is explicitly active in browser testing. */
export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (isRealTauriWindow()) return true;
  if (window.location.protocol.startsWith('tauri')) return true;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('desktopPreview') === '1' || params.get('desktopApp') === '1') {
      return true;
    }
  } catch {}
  return false;
}

async function invokeDesktop<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  const internals = getTauriInternals();
  if (!internals?.invoke) return null;
  try {
    return await internals.invoke<T>(cmd, args);
  } catch {
    return null;
  }
}

export async function minimizeDesktopWindow(): Promise<void> {
  await invokeDesktop('desktop_minimize');
}

export async function toggleMaximizeDesktopWindow(): Promise<boolean> {
  const res = await invokeDesktop<boolean>('desktop_toggle_maximize');
  return Boolean(res);
}

export async function closeDesktopWindow(): Promise<void> {
  await invokeDesktop('desktop_close');
}

export async function startDesktopDrag(): Promise<void> {
  await invokeDesktop('desktop_start_drag');
}

export async function startDesktopResize(direction: DesktopResizeDirection): Promise<void> {
  await invokeDesktop('desktop_start_resize', { direction });
}

export async function isDesktopWindowMaximized(): Promise<boolean> {
  const res = await invokeDesktop<boolean>('desktop_is_maximized');
  return Boolean(res);
}

export async function setDesktopWin11Acrylic(enabled: boolean): Promise<boolean> {
  const res = await invokeDesktop<boolean>('set_win11_acrylic', { enabled });
  return Boolean(res);
}

export async function readOpenedDesktopFile(path: string): Promise<OpenedDesktopFile | null> {
  return await invokeDesktop<OpenedDesktopFile>('read_opened_desktop_file', { path });
}

/**
 * Safely opens http/https links externally in the user's system browser inside Desktop App,
 * or opens a clean noopener tab on Web. Rejects non-HTTP schemes.
 */
export async function openExternalSafe(url: string): Promise<void> {
  const trimmed = String(url || '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return;

  if (isRealTauriWindow()) {
    const handled = await invokeDesktop<boolean>('desktop_open_external', { url: trimmed });
    if (handled !== null) return;
  }

  if (typeof window !== 'undefined') {
    window.open(trimmed, '_blank', 'noopener,noreferrer');
  }
}

/**
 * Resolves the ephemeral /api/pvp/signal endpoint:
 * - On Web / Vercel: relative '/api/pvp/signal' (same origin).
 * - Inside standalone static Desktop .exe: uses hosted Vercel Hobby free relay origin so friends across the net can connect.
 */
export function getPvpSignalEndpoint(): string {
  if (typeof window !== 'undefined' && (isRealTauriWindow() || window.location.protocol.startsWith('tauri'))) {
    const base = (process.env.NEXT_PUBLIC_PVP_SIGNAL_ORIGIN || 'https://exnihilo-95.vercel.app').replace(/\/+$/, '');
    return `${base}/api/pvp/signal`;
  }
  return '/api/pvp/signal';
}
