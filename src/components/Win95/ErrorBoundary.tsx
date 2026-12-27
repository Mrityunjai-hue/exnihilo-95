'use client';

import React, { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  copied: boolean;
  autoReloading: boolean;
}

export const CHUNK_RELOAD_KEY = 'exnihilo_chunk_reload';

export function isChunkLoadError(error: Error | null | undefined): boolean {
  if (!error) return false;
  const msg = error.message || '';
  return (
    error.name === 'ChunkLoadError' ||
    msg.includes('Loading chunk') ||
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed')
  );
}

async function clearStaleCachesAndReload(): Promise<void> {
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {}
  window.location.reload();
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      copied: false,
      autoReloading: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('ExNihilo 95 Unhandled Error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
    // Auto-recover once from stale deploy chunks (common on iOS Safari / PWA right after Vercel deploys)
    if (typeof window !== 'undefined' && isChunkLoadError(error)) {
      try {
        if (window.sessionStorage.getItem(CHUNK_RELOAD_KEY) !== '1') {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
          this.setState({ autoReloading: true });
          void clearStaleCachesAndReload();
        }
      } catch {
        this.setState({ autoReloading: true });
        void clearStaleCachesAndReload();
      }
    }
  }

  handleRestart = (): void => {
    this.setState({ hasError: false, error: null, errorInfo: null, autoReloading: false });
  };

  handleReload = (): void => {
    if (typeof window !== 'undefined') {
      void clearStaleCachesAndReload();
    }
  };

  handleSafeResetReload = (): void => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('exnihilo_workbench_v2');
        localStorage.removeItem('exnihilo_open_windows');
      } catch {}
      window.location.reload();
    }
  };

  handleCopyDetails = (): void => {
    const details = `ExNihilo 95 Crash Report:
Time: ${new Date().toISOString()}
Error: ${this.state.error?.name || 'Error'}: ${this.state.error?.message || 'Unknown error'}
Stack:
${this.state.error?.stack || 'No stack trace available'}
Component Stack:
${this.state.errorInfo?.componentStack || 'No component stack'}`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(details).then(() => {
        this.setState({ copied: true });
        setTimeout(() => this.setState({ copied: false }), 2500);
      });
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      if (isChunkLoadError(this.state.error)) {
        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: '#030b2f',
              color: '#f8fafc',
              fontFamily: "var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif",
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: '14px',
              zIndex: 999999,
            }}
          >
            <div style={{ fontSize: '19px', fontWeight: 700, letterSpacing: '-0.02em' }}>
              {this.state.autoReloading ? 'Updating ExNihilo…' : 'New version available'}
            </div>
            <p style={{ maxWidth: '300px', fontSize: '13.5px', lineHeight: 1.5, color: '#cbd5e1', margin: 0 }}>
              {this.state.autoReloading
                ? 'Clearing stale cached files and loading the latest build.'
                : 'A cached app chunk timed out after a recent update. Reload to fetch the latest version.'}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                height: '38px',
                padding: '0 20px',
                borderRadius: '999px',
                border: '1px solid rgba(255,255,255,0.2)',
                background: '#f8fafc',
                color: '#0b1120',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload App
            </button>
          </div>
        );
      }

      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: '#0000AA',
            color: '#FFFFFF',
            fontFamily: "'Courier New', Courier, monospace",
            padding: '40px',
            boxSizing: 'border-box',
            zIndex: 999999,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            userSelect: 'text',
          }}
        >
          <div style={{ maxWidth: '780px', width: '100%' }}>
            <div
              style={{
                backgroundColor: '#AAAAAA',
                color: '#0000AA',
                display: 'inline-block',
                padding: '2px 14px',
                fontWeight: 'bold',
                fontSize: '18px',
                marginBottom: '20px',
              }}
            >
              ExNihilo 95
            </div>

            <p style={{ fontSize: '15px', lineHeight: '1.6', marginBottom: '16px' }}>
              An unexpected exception has occurred in the application sub-system.
              <br />
              Current process was trapped safely by the ExNihilo Error Recovery Boundary.
            </p>

            <div
              style={{
                backgroundColor: '#000077',
                border: '1px solid #5555FF',
                padding: '14px',
                marginBottom: '20px',
                fontSize: '13px',
                lineHeight: '1.5',
                maxHeight: '220px',
                overflowY: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              <div style={{ color: '#FFFF55', fontWeight: 'bold', marginBottom: '6px' }}>
                {this.state.error?.name || 'Error'}: {this.state.error?.message || 'Unknown application error'}
              </div>
              <div style={{ color: '#AAAAAA', fontSize: '12px' }}>
                {this.state.error?.stack || this.state.errorInfo?.componentStack || 'No stack trace available.'}
              </div>
            </div>

            <p style={{ fontSize: '14px', marginBottom: '24px' }}>
              * Click <strong>Restart IDE</strong> to attempt recovery without losing local catalog state.
              <br />
              * Click <strong>Reload Application</strong> to refresh the complete window.
            </p>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button
                onClick={this.handleRestart}
                style={{
                  backgroundColor: '#C0C0C0',
                  color: '#000000',
                  borderTop: '2px solid #FFFFFF',
                  borderLeft: '2px solid #FFFFFF',
                  borderRight: '2px solid #808080',
                  borderBottom: '2px solid #808080',
                  padding: '8px 18px',
                  fontWeight: 'bold',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                Restart IDE
              </button>

              <button
                onClick={this.handleReload}
                style={{
                  backgroundColor: '#C0C0C0',
                  color: '#000000',
                  borderTop: '2px solid #FFFFFF',
                  borderLeft: '2px solid #FFFFFF',
                  borderRight: '2px solid #808080',
                  borderBottom: '2px solid #808080',
                  padding: '8px 18px',
                  fontWeight: 'bold',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                Reload Application
              </button>

              <button
                onClick={this.handleSafeResetReload}
                style={{
                  backgroundColor: '#C0C0C0',
                  color: '#000000',
                  borderTop: '2px solid #FFFFFF',
                  borderLeft: '2px solid #FFFFFF',
                  borderRight: '2px solid #808080',
                  borderBottom: '2px solid #808080',
                  padding: '8px 18px',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                Reset Saved Tabs & Reload
              </button>

              <button
                onClick={this.handleCopyDetails}
                style={{
                  backgroundColor: '#C0C0C0',
                  color: '#000000',
                  borderTop: '2px solid #FFFFFF',
                  borderLeft: '2px solid #FFFFFF',
                  borderRight: '2px solid #808080',
                  borderBottom: '2px solid #808080',
                  padding: '8px 18px',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                {this.state.copied ? 'Copied to Clipboard!' : 'Copy Error Details'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
