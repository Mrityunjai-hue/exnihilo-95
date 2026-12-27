'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import '../../styles/marketing.css';
import { FloatingBlobs, MarketingFooter, MarketingHeader } from '../../components/Marketing/MarketingBrand';
import { usePWAInstall } from '../../hooks/usePWAInstall';

type OsKey = 'windows' | 'macos' | 'linux' | 'mobile' | 'web';

const RELEASE_BASE = 'https://github.com/Mrityunjai-hue/exnihilo-95/releases/latest/download';
const SETUP_URL = `${RELEASE_BASE}/ExNihilo-95-Setup-x64.exe`;
const PORTABLE_URL = `${RELEASE_BASE}/ExNihilo-95-Portable.exe`;
const SHA_URL = `${RELEASE_BASE}/SHA256SUMS.txt`;
const HASH_CMD = 'certutil -hashfile ExNihilo-95-Setup-x64.exe SHA256';
const CLONE_CMD = 'git clone https://github.com/Mrityunjai-hue/exnihilo-95.git && cd exnihilo-95 && npm install && npm run dev';

function detectClientOs(): { key: OsKey; label: string } {
  if (typeof navigator === 'undefined') return { key: 'windows', label: 'Windows (x64)' };
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod|android|mobile/.test(ua)) return { key: 'mobile', label: 'Mobile (iOS / Android)' };
  if (ua.includes('mac') || ua.includes('darwin')) return { key: 'macos', label: 'macOS' };
  if (ua.includes('linux')) return { key: 'linux', label: 'Linux' };
  return { key: 'windows', label: 'Windows (x64)' };
}

export default function DownloadPage() {
  const [detected, setDetected] = useState<{ key: OsKey; label: string }>({ key: 'windows', label: 'Windows (x64)' });
  const [selectedOs, setSelectedOs] = useState<OsKey>('windows');
  const [hashOpen, setHashOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();

  useEffect(() => {
    const info = detectClientOs();
    setDetected(info);
    setSelectedOs(info.key);
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2400);
  };

  const copyText = async (key: string, text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
    setCopiedKey(key);
    flash(msg);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
  };

  const handlePwaClick = async () => {
    if (isInstalled) {
      flash('ExNihilo is already installed on this device.');
      return;
    }
    if (isInstallable) {
      const ok = await promptInstall();
      if (ok) {
        flash('Installed ExNihilo for offline use.');
        return;
      }
    }
    flash('Use your browser menu → "Add to Home Screen" or "Install app".');
  };

  const primaryMeta: Record<OsKey, { badge: string; title: string; desc: string; meta: string }> = {
    windows: {
      badge: '⊞',
      title: 'Windows (x64)',
      desc: 'Tauri v2 desktop build with a curved 20px glass-slab frame, NSIS installer & uninstaller, and built-in one-click top-bar auto-updates.',
      meta: 'ExNihilo-95-Setup-x64.exe · 6.4 MB · Portable.exe · 15.9 MB · SHA256SUMS.txt',
    },
    macos: {
      badge: '⌘',
      title: 'macOS (Web / Build from Source)',
      desc: 'Use the instant Web Studio offline PWA immediately, or compile a native Tauri v2 macOS build from source with one command.',
      meta: CLONE_CMD,
    },
    linux: {
      badge: '>_',
      title: 'Linux (Web / Build from Source)',
      desc: 'Run the full sql.js 1.14.2 WebAssembly IDE in any modern browser or clone the repo to run locally or build a Tauri bundle.',
      meta: CLONE_CMD,
    },
    mobile: {
      badge: '▯',
      title: 'Mobile Pocket PWA',
      desc: 'Chat-style mobile SQL workbench with real SQLite execution, Obsidian Dark & Warm Paper Light themes, and inline scrollable result grids.',
      meta: 'iOS Safari & Android Chrome supported · Add to Home Screen',
    },
    web: {
      badge: '◎',
      title: 'Web Studio (Zero Install)',
      desc: 'Launch the full sql.js 1.14.2 WebAssembly IDE directly at https://exnihilo-95.vercel.app/ with local persistence and zero backend.',
      meta: 'Always latest · Offline Service Worker ready · Chrome / Edge / Firefox',
    },
  };

  const active = primaryMeta[selectedOs];
  const osTabs: Array<[OsKey, string]> = [
    ['windows', 'Windows'],
    ['macos', 'macOS'],
    ['linux', 'Linux'],
    ['mobile', 'Mobile PWA'],
    ['web', 'Web Studio'],
  ];

  return (
    <div className="exm-root">
      <MarketingHeader activeTab="download" />

      <main className="exm-page-enter" style={{ position: 'relative' }}>
        <FloatingBlobs />
        <section className="exm-section" style={{ borderTop: 0, paddingTop: 54, textAlign: 'center', position: 'relative', zIndex: 2 }}>
          <div className="exm-eyebrow">
            <span className="exm-live-dot" />
            desktop-v2.7.4 · Latest GitHub Release
          </div>
          <h1 className="exm-hero-title" style={{ fontSize: 'clamp(36px, 5.4vw, 62px)' }}>
            Get ExNihilo on<br />every device.
          </h1>
          <p className="exm-hero-sub" style={{ marginBottom: 8 }}>
            Native Windows installer, instant zero-install web studio, and Pocket mobile chat — free and open source forever.
          </p>

          <div>
            <span className="exm-detected-chip">
              <span className="exm-live-dot" />
              Detected OS: {detected.label}
            </span>
          </div>

          <div className="exm-dl-os-bar" role="tablist" aria-label="Select platform">
            {osTabs.map(([k, lbl]) => {
              const isDet = detected.key === k;
              const isSel = selectedOs === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={isSel}
                  className={`exm-nav-tab ${isSel ? 'active' : ''}`}
                  style={isSel ? { background: '#fff', boxShadow: '0 2px 8px rgba(17,19,21,0.08)' } : undefined}
                  onClick={() => setSelectedOs(k)}
                >
                  <span>{lbl}</span>
                  {isDet && <span className="exm-detected-pill">Detected</span>}
                </button>
              );
            })}
          </div>

          <div className="exm-dl-grid" style={{ textAlign: 'left' }}>
            <div className="exm-dl-card featured">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div className="exm-dl-icon" style={{ marginBottom: 0, fontFamily: 'var(--font-mono), monospace', fontWeight: 700, fontSize: 16 }}>
                  {active.badge}
                </div>
                {detected.key === selectedOs && (
                  <span className="exm-tag emerald">Recommended for you</span>
                )}
              </div>
              <h3>{active.title}</h3>
              <p>{active.desc}</p>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {selectedOs === 'windows' && (
                  <>
                    <a href={SETUP_URL} className="exm-btn exm-btn-primary">
                      <span>Download Setup .exe</span>
                      <span>↓</span>
                    </a>
                    <a href={PORTABLE_URL} className="exm-btn exm-btn-secondary">Portable .exe</a>
                    <a href={SHA_URL} className="exm-btn exm-btn-secondary">SHA256SUMS.txt</a>
                  </>
                )}
                {selectedOs === 'web' && (
                  <Link href="/" className="exm-btn exm-btn-primary">
                    <span>Open Studio (/)</span>
                    <span className="exm-arrow">→</span>
                  </Link>
                )}
                {selectedOs === 'mobile' && (
                  <>
                    <button type="button" className="exm-btn exm-btn-primary" onClick={handlePwaClick}>
                      {isInstalled ? '✓ App Installed' : 'Install Mobile PWA'}
                    </button>
                    <Link href="/" className="exm-btn exm-btn-secondary">Open Mobile Web</Link>
                  </>
                )}
                {(selectedOs === 'macos' || selectedOs === 'linux') && (
                  <>
                    <Link href="/" className="exm-btn exm-btn-primary">
                      <span>Open Web Studio (/)</span>
                      <span className="exm-arrow">→</span>
                    </Link>
                    <button
                      type="button"
                      className="exm-btn exm-btn-secondary"
                      onClick={() => copyText('cli', CLONE_CMD, 'Copied git clone command.')}
                    >
                      {copiedKey === 'cli' ? '✓ Copied Clone' : 'Copy Build Command'}
                    </button>
                  </>
                )}
              </div>
              <div className="exm-dl-meta">{active.meta}</div>
            </div>

            <div className="exm-dl-card">
              <div className="exm-dl-icon">◎</div>
              <h3>Web App</h3>
              <p>Open the full offline-capable SQL Studio directly at the root URL (<code>/</code>) with zero installation.</p>
              <Link href="/" className="exm-btn exm-btn-secondary">
                Open Studio <span className="exm-arrow">→</span>
              </Link>
              <div className="exm-dl-meta">Always latest · Chrome / Edge / Firefox</div>
            </div>

            <div className="exm-dl-card">
              <div className="exm-dl-icon">▯</div>
              <h3>Mobile PWA</h3>
              <p>Visit from iOS or Android and tap &ldquo;Add to Home Screen&rdquo; for the Pocket chat SQL workbench.</p>
              <button type="button" className="exm-btn exm-btn-secondary" onClick={handlePwaClick}>
                {isInstalled ? '✓ Installed' : 'Install PWA'} <span className="exm-arrow">→</span>
              </button>
              <div className="exm-dl-meta">Obsidian Dark &amp; Warm Paper Light</div>
            </div>
          </div>

          <div className="exm-smartscreen" style={{ textAlign: 'left' }}>
            <div className="exm-ss-head">
              <div style={{ fontSize: 13.5, color: 'var(--exm-amber-ink)', maxWidth: 580 }}>
                <strong>Unsigned Open-Source Build:</strong> Windows SmartScreen may warn on first launch because ExNihilo is a free MIT project without a paid Authenticode certificate.{' '}
                <button
                  type="button"
                  style={{ border: 0, background: 'transparent', color: '#92400e', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}
                  onClick={() => setHashOpen((o) => !o)}
                >
                  {hashOpen ? 'Hide verification ↑' : 'How to verify ↓'}
                </button>
              </div>
              <button
                type="button"
                className={`exm-copy-cmd ${copiedKey === 'hash' ? 'copied' : ''}`}
                onClick={() => copyText('hash', HASH_CMD, 'Copied certutil SHA-256 command.')}
              >
                <span>{HASH_CMD}</span>
                <strong>{copiedKey === 'hash' ? '✓ Copied' : 'Copy'}</strong>
              </button>
            </div>
            {hashOpen && (
              <div style={{ marginTop: 14, fontSize: 13, color: 'var(--exm-amber-ink)', lineHeight: 1.65 }}>
                1. Download <a href={SHA_URL} style={{ color: '#92400e', fontWeight: 600 }}>SHA256SUMS.txt</a> from the latest GitHub Release alongside the installer.<br />
                2. Run the <code>certutil</code> command above in PowerShell or CMD and compare the output hash.<br />
                3. On the SmartScreen prompt, click <strong>More info</strong> → <strong>Run anyway</strong> to complete installation.
              </div>
            )}
          </div>

          <div style={{ textAlign: 'left', marginTop: 44 }}>
            <h2 style={{ fontSize: 21, letterSpacing: '-0.02em', margin: '0 0 6px' }}>Starter Datasets</h2>
            <p style={{ margin: 0, color: 'var(--exm-ink-2)', fontSize: 14 }}>
              Drop these ready-made files into ExNihilo to test relational joins and CSV imports completely offline.
            </p>
            <div className="exm-starter-grid">
              <div className="exm-starter-card">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14.5 }}>exnihilo_starter_pack.sql</div>
                  <div style={{ fontSize: 12.5, color: 'var(--exm-ink-3)' }}>Customer LTV + Window salary queries</div>
                </div>
                <a href="/demo/exnihilo_starter_pack.sql" download className="exm-btn exm-btn-secondary">Download .sql</a>
              </div>
              <div className="exm-starter-card">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14.5 }}>retro_hardware_inventory.csv</div>
                  <div style={{ fontSize: 12.5, color: 'var(--exm-ink-3)' }}>Sample CSV catalog for instant import</div>
                </div>
                <a href="/demo/retro_hardware_inventory.csv" download className="exm-btn exm-btn-secondary">Download .csv</a>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'left', marginTop: 52 }}>
            <h2 style={{ fontSize: 22, letterSpacing: '-0.025em', margin: '0 0 12px' }}>Release Notes</h2>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.7.4</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 26, 2026 · Latest</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>Extensions Marketplace Redesign, Cursor-Grade Motion &amp; ML Class Light Mode</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Rebuilt the Extensions &amp; Theme Marketplace with distinct icons (incl. DuckAvatar), mini-IDE live theme preview, clickable color token swatches, WCAG contrast grades, JSON export, and 1-click Open launcher; added unified motion tokens, instant Command Palette (⌘K), interruptible exit transitions, keyboard navigation with typeahead, sliding tab/segmented indicators, smooth accordions, thin 6px scrollbars; and fixed ML Class Tree position + Workspace Light Mode with code auto-scroll.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.7.1</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 26, 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>Full Desktop, Landing &amp; SQL Noir Smoothness Sweep</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Eliminated all transition: all rules across landing, ML showcase, and SQL Noir CSS; added contained overscroll &amp; momentum scrolling across all 20 desktop Studio panes; hover-gated touch lifts; and added reduced-motion guards.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.7.0</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 26, 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>CDO Debug Duck (Desktop &amp; Mobile), 102-Algo ML Class &amp; Butter-Smooth Polish</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Added Chief Debugging Officer (CDO) Debug Duck across Desktop and Mobile with animated error popups, cross-platform quack audio, instant error-clear sync, inline SQL diffs, and offline BM25 playbook; shipped the 102-algorithm ML Class curriculum with verified live Python/TS line tracking &amp; docs; pre-filled a clean ready-to-run query on mobile; and tuned momentum scrolling &amp; GPU-smooth transitions.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.6.0</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 26, 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>CV Lab (6 Tools), NLP Studio (6-Way Race) &amp; Smooth Diagnostics</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Added MobileNetV3 Image embeddings with Multi-Label &amp; Occlusion Saliency, 6-tool CV Lab (Defect, EfficientDet-Lite0 BBox/NMS, Edges &amp; Color, Gaussian Splat 2D/3D with demo scenes, Local OCR → SQLite, Cutout Mask), 5-preset NLP Studio with SQL → NLP Bridge, and smooth monotone spline Under the hood charts.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.5.0</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 23, 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>Jupyter-Style SQL Notebooks Extension (.sqlnb / .ipynb)</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Added the first-party SQL Notebooks Marketplace extension featuring In [n] / Out [n] Jupyter cells, sequential FIFO WebAssembly execution queue, XSS-safe Markdown notes, inline interactive charts, and .sqlnb / .ipynb import &amp; export.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.3.2</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 22, 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>Interactive Landing, Settings Updates/Uninstall, Copilot Key Fix &amp; Drag-Scroll</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Clean desktop titlebar, horizontal click-and-drag scrolling for wide tables, fixed sticky-footer Copilot Add Key box, upgraded Account/Profile, dedicated Updates &amp; Uninstall settings, and Studio-first browser routing.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.3.1</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 20, 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>QueryEditor Crash Hotfix, Results Redesign &amp; Fixed Settings</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Fixed the CodeMirror RangeError crash on single-character / EOF syntax errors, added clamped error marks, and shipped a fixed-size Settings &amp; Account dialog.
                </div>
              </div>
            </div>
            <div className="exm-release-row">
              <div>
                <div style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 13, fontWeight: 600 }}>desktop-v2.3.0</div>
                <div style={{ fontSize: 12, color: 'var(--exm-ink-3)', marginTop: 2 }}>Dec 2026</div>
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>VS Code Workbench &amp; Extensions Marketplace</div>
                <div style={{ fontSize: 13.5, color: 'var(--exm-ink-2)', lineHeight: 1.58 }}>
                  Flush 36px tabs, split side-by-side editor (Ctrl+\), Explorer query history &amp; snippets, and modular Theme &amp; Feature Marketplace.
                </div>
              </div>
            </div>
            <div style={{ marginTop: 18 }}>
              <a href="https://github.com/Mrityunjai-hue/exnihilo-95/releases" target="_blank" rel="noreferrer" className="exm-btn exm-btn-secondary">
                All GitHub Releases →
              </a>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
      {toast && <div className="exm-toast" role="status">{toast}</div>}
    </div>
  );
}
