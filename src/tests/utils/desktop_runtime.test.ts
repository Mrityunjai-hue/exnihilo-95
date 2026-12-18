import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  isDesktopApp,
  isRealTauriWindow,
  getPvpSignalEndpoint,
  checkDesktopUpdate,
  installReadyDesktopUpdate,
} from '../../utils/desktopRuntime';
import {
  validateGeminiKeyWithTransport,
  callCopilotWithTransport,
} from '../../utils/copilotClientTransport';
import { OPTIONS as signalOptions, GET as signalGet } from '../../app/api/pvp/signal/route';
import { clampWindowRect } from '../../hooks/useDraggable';

describe('Phase 1: Desktop Runtime Detection, Serverless BYOK Transport & CORS', () => {
  const origWindow = (globalThis as any).window;

  beforeEach(() => {
    (globalThis as any).window = {
      location: { search: '', protocol: 'http:' },
    };
  });

  afterEach(() => {
    (globalThis as any).window = origWindow;
  });

  it('detects standard web vs ?desktopPreview=1 vs real Tauri __TAURI_INTERNALS__ cleanly', () => {
    expect(isDesktopApp()).toBe(false);
    expect(isRealTauriWindow()).toBe(false);
    expect(getPvpSignalEndpoint()).toBe('/api/pvp/signal');

    (globalThis as any).window.location.search = '?desktopPreview=1';
    expect(isDesktopApp()).toBe(true);
    expect(isRealTauriWindow()).toBe(false);

    (globalThis as any).window.__TAURI_INTERNALS__ = { invoke: async () => null };
    expect(isRealTauriWindow()).toBe(true);
    expect(getPvpSignalEndpoint()).toBe('https://exnihilo-95.vercel.app/api/pvp/signal');
  });

  it('routes Web Copilot/Key verification to local /api/* unchanged, and routes Desktop Tauri direct-to-Google or offline heuristic cleanly', async () => {
    let seenUrl = '';
    const webMockFetch = (async (url: string) => {
      seenUrl = url;
      return new Response(JSON.stringify({ ok: true, valid: true, sql: 'SELECT 1;' }), { status: 200 });
    }) as any;

    const webKeyRes = await validateGeminiKeyWithTransport('AIza_mock_valid_key_1234567890123', webMockFetch);
    expect(seenUrl).toBe('/api/validate-key');
    expect(webKeyRes.valid).toBe(true);

    // Switch to simulated Tauri desktop runtime
    (globalThis as any).window.__TAURI_INTERNALS__ = { invoke: async () => null };

    // 1. Offline/no-key Desktop fallback works without any network call
    const offlineRes = await callCopilotWithTransport(
      { prompt: 'show top orders', dialect: 'SQLite', activeContext: { activeTable: 'orders' } },
      {
        fetchFn: (() => {
          throw new Error('Network should NOT be called when userApiKey is empty in Desktop');
        }) as any,
      }
    );
    expect(offlineRes.status).toBe(200);
    expect(offlineRes.data.offlineFallback).toBe(true);
    expect(offlineRes.data.sql.toLowerCase()).toContain('orders');

    // 2. Desktop BYOK calls Google Gemini directly with x-goog-api-key header
    let googleUrl = '';
    let googleHeaderKey = '';
    const desktopMockFetch = (async (url: string, init?: any) => {
      googleUrl = url;
      googleHeaderKey = init?.headers?.['x-goog-api-key'] || '';
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ sql: 'SELECT id FROM orders LIMIT 5;', explanation: 'Top 5' }) }],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as any;

    const byokRes = await callCopilotWithTransport(
      {
        prompt: 'top 5 orders',
        dialect: 'SQLite',
        userApiKey: 'AIza_desktop_user_key_1234567890',
      },
      { fetchFn: desktopMockFetch }
    );
    expect(googleUrl).toContain('generativelanguage.googleapis.com');
    expect(googleHeaderKey).toBe('AIza_desktop_user_key_1234567890');
    expect(byokRes.status).toBe(200);
    expect(byokRes.data.sql).toBe('SELECT id FROM orders LIMIT 5;');
  });

  it('includes CORS headers on /api/pvp/signal OPTIONS and GET responses for desktop .exe origin', async () => {
    const optRes = await signalOptions();
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const getRes = await signalGet(new NextRequest('http://localhost:3000/api/pvp/signal?roomCode=X'));
    expect(getRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('clamps floating and oversized window rects strictly inside active desktop bounds across all window sizes', () => {
    // Tight 1080x700 window where glass slab desktop height ~590px
    const smallRect = clampWindowRect(
      { x: 500, y: 400 },
      { width: 1052, height: 590 },
      { preferredWidth: 880, preferredHeight: 590, margin: 12 }
    );
    expect(smallRect.width).toBe(880);
    expect(smallRect.height).toBeLessThanOrEqual(566);
    expect(smallRect.x + smallRect.width).toBeLessThanOrEqual(1052);
    expect(smallRect.y + (smallRect.height ?? 0)).toBeLessThanOrEqual(590);

    // Narrow 640x400 window: preferred 1140x780 ERD must shrink inside container
    const shrinkRect = clampWindowRect(
      { x: 120, y: 80 },
      { width: 640, height: 400 },
      { preferredWidth: 1140, preferredHeight: 780, margin: 10 }
    );
    expect(shrinkRect.width).toBeLessThanOrEqual(620);
    expect(shrinkRect.height).toBeLessThanOrEqual(380);
    expect(shrinkRect.x).toBeGreaterThanOrEqual(0);
    expect(shrinkRect.y).toBeGreaterThanOrEqual(0);
    expect(shrinkRect.x + shrinkRect.width).toBeLessThanOrEqual(640);
    expect(shrinkRect.y + (shrinkRect.height ?? 0)).toBeLessThanOrEqual(400);
  });

  it('invokes desktop updater check and restart-to-update commands safely via __TAURI_INTERNALS__', async () => {
    const calls: string[] = [];
    (globalThis as any).window.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string) => {
        calls.push(cmd);
        return cmd === 'desktop_check_update' ? 'ready' : null;
      },
    };
    const status = await checkDesktopUpdate();
    await installReadyDesktopUpdate();
    expect(status).toBe('ready');
    expect(calls).toEqual(['desktop_check_update', 'desktop_install_ready_update']);
  });
});
