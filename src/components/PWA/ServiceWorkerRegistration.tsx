'use client';

import { useEffect } from 'react';
import { CHUNK_RELOAD_KEY } from '../Win95/ErrorBoundary';

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Clear one-shot chunk recovery flag once the app boots cleanly
    try {
      window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {}

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js')
          .then((reg) => {
            reg.update().catch(() => {});
          })
          .catch((err) => {
            console.warn('Service worker registration failed:', err);
          });
      });
    }
  }, []);

  return null;
}
