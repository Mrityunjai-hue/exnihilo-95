/**
 * SettingsDialog.tsx — Windows 95 Options & Control Panel Dialog
 */

import React, { useState, useEffect } from 'react';
import { Dialect } from '../../engine/parser';
import { useDraggable } from '../../hooks/useDraggable';
import { WindowControls } from './WindowControls';
import { useTheme, ThemeId, THEME_PRESETS, TypographyMode } from '../../hooks/useTheme';
import { AppIcon } from '../Brand/ExIcons';

interface SettingsDialogProps {
  isOpen:         boolean;
  zIndex:         number;
  currentDialect: Dialect;
  rowsPerTable:   number;
  tableCap:       number;
  crtEnabled?:    boolean;
  onToggleCrt?:   () => void;
  onSave:         (rows: number, cap: number, dialect: Dialect) => void;
  onClose:        () => void;
  onFocus:        () => void;
  onOpenCookies?: () => void;
  onOpenLegal?:   (tab?: 'terms' | 'privacy') => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  isOpen,
  zIndex,
  currentDialect,
  rowsPerTable,
  tableCap,
  crtEnabled,
  onToggleCrt,
  onSave,
  onClose,
  onFocus,
  onOpenCookies,
  onOpenLegal,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'themes' | 'engine' | 'about'>('general');
  const [localRows, setLocalRows] = useState<number>(rowsPerTable);
  const [localCap, setLocalCap] = useState<number>(tableCap);
  const [localDialect, setLocalDialect] = useState<Dialect>(currentDialect);
  const [uiScale, setUiScale] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('exnihilo_ui_scale') || '1';
    }
    return '1';
  });
  const [queryTimeoutMs, setQueryTimeoutMs] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('exnihilo_query_timeout_ms') || '5000';
    }
    return '5000';
  });
  const { position, handleMouseDown, windowRef, fitWidth, maxWidth, maxHeight } = useDraggable(
    { x: 160, y: 60 },
    { preferredWidth: 460, margin: 10 }
  );
  const { activeTheme, setTheme, typographyMode, setTypographyMode } = useTheme();

  const handleTimeoutChange = (ms: string) => {
    setQueryTimeoutMs(ms);
    if (typeof window !== 'undefined') {
      localStorage.setItem('exnihilo_query_timeout_ms', ms);
    }
  };

  const handleScaleChange = (scale: string) => {
    setUiScale(scale);
    if (typeof window !== 'undefined') {
      localStorage.setItem('exnihilo_ui_scale', scale);
      document.documentElement.style.setProperty('--ide-scale', scale);
      (document.body.style as any).zoom = scale === '1' ? '' : scale;
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = () => {
    onSave(localRows, localCap, localDialect);
  };

  const handleOk = () => {
    handleApply();
    onClose();
  };

  return (
    <div
      ref={windowRef}
      id="settings-window"
      className="win95-window"
      style={{
        position: 'absolute',
        top: `${position.y}px`,
        left: `${position.x}px`,
        width: `${fitWidth}px`,
        maxWidth: `${maxWidth}px`,
        maxHeight: `${maxHeight}px`,
        zIndex,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
      }}
      onMouseDown={onFocus}
    >
      {/* Titlebar with Drag Handler */}
      <div
        className="win95-titlebar"
        onMouseDown={(e) => {
          onFocus();
          handleMouseDown(e);
        }}
        style={{ cursor: 'move' }}
      >
        <div className="win95-titlebar-text">
          <AppIcon id="settings" variant="inline" size={13} />
          <span>ExNihilo Settings & Options</span>
        </div>
        <WindowControls
          showMinimize={false}
          showMaximize={false}
          onClose={onClose}
        />
      </div>

      {/* Dialog Body */}
      <div style={{ padding: '8px' }}>
        {/* Tabs */}
        <div className="win95-tabs">
          <div
            className={`win95-tab ${activeTab === 'general' ? 'active' : ''}`}
            onClick={() => setActiveTab('general')}
          >
            General
          </div>
          <div
            className={`win95-tab ${activeTab === 'themes' ? 'active' : ''}`}
            onClick={() => setActiveTab('themes')}
          >
            🎨 Display & Themes
          </div>
          <div
            className={`win95-tab ${activeTab === 'engine' ? 'active' : ''}`}
            onClick={() => setActiveTab('engine')}
          >
            Engine
          </div>
          <div
            className={`win95-tab ${activeTab === 'about' ? 'active' : ''}`}
            onClick={() => setActiveTab('about')}
          >
            About
          </div>
        </div>

        {/* Tab Content Panel */}
        <div
          className="win95-inset"
          style={{ padding: '16px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)', minHeight: '180px' }}
        >
          {activeTab === 'general' && (
            <div>
              <fieldset style={{ border: '1px solid #808080', padding: '10px', marginBottom: '12px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  Synthetic Data Limits
                </legend>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <label htmlFor="rowsPerTable">Rows per generated table:</label>
                  <input
                    id="rowsPerTable"
                    type="number"
                    min="1"
                    max="100"
                    value={localRows}
                    onChange={(e) => setLocalRows(Number(e.target.value) || 20)}
                    className="win95-sunken"
                    style={{ width: '60px', padding: '2px 4px', fontSize: '11px' }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label htmlFor="tableCap">Max tables per session:</label>
                  <input
                    id="tableCap"
                    type="number"
                    min="5"
                    max="50"
                    value={localCap}
                    onChange={(e) => setLocalCap(Number(e.target.value) || 25)}
                    className="win95-sunken"
                    style={{ width: '60px', padding: '2px 4px', fontSize: '11px' }}
                  />
                </div>
              </fieldset>

              <fieldset style={{ border: '1px solid #808080', padding: '10px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  Default SQL Dialect
                </legend>
                <select
                  value={localDialect}
                  onChange={(e) => setLocalDialect(e.target.value as Dialect)}
                  className="win95-sunken"
                  style={{ width: '100%', padding: '3px', fontSize: '11px' }}
                >
                  <option value="MySQL">MySQL (Default)</option>
                  <option value="PostgreSQL">PostgreSQL</option>
                  <option value="SQLite">SQLite</option>
                  <option value="SSMS">SSMS (Transact-SQL)</option>
                </select>
              </fieldset>
            </div>
          )}

          {activeTab === 'themes' && (
            <div>
              <fieldset style={{ border: '1px solid #808080', padding: '10px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  🎨 Vintage Theme & Nostalgia Skins
                </legend>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                  {THEME_PRESETS.map((t) => {
                    const isSelected = activeTheme === t.id;
                    return (
                      <div
                        key={t.id}
                        onClick={() => setTheme(t.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          border: isSelected ? '2px solid #38bdf8' : '1px solid var(--w95-dark-gray, #808080)',
                          background: isSelected ? 'rgba(56, 189, 248, 0.15)' : 'var(--w95-sunken-bg, #ffffff)',
                          cursor: 'pointer',
                          borderRadius: '6px',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: '11px', color: 'var(--w95-text-color, #000)' }}>{t.name}</strong>
                          <div style={{ fontSize: '10px', color: 'var(--w95-dark-gray, #555)' }}>{t.badge}</div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <div
                            title="Desktop Background"
                            style={{
                              width: '18px',
                              height: '18px',
                              background: t.desktopBg,
                              border: '1px solid rgba(255, 255, 255, 0.3)',
                              borderRadius: '4px',
                            }}
                          />
                          <div
                            title="Window Titlebar"
                            style={{
                              width: '26px',
                              height: '18px',
                              background: t.titleGradient,
                              border: '1px solid rgba(255, 255, 255, 0.3)',
                              borderRadius: '4px',
                            }}
                          />
                          {isSelected && <span style={{ color: '#10b981', fontWeight: 'bold', fontSize: '13px' }}>✓</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </fieldset>

              {/* CRT Monitor Filter Toggle */}
              {onToggleCrt && (
                <fieldset style={{ border: '1px solid var(--w95-dark-gray, #808080)', padding: '10px', marginTop: '12px' }}>
                  <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                    📺 Retro CRT Monitor Effects
                  </legend>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '11px',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(crtEnabled)}
                      onChange={onToggleCrt}
                    />
                    <strong>Enable Retro CRT Scanline & Glow Overlay</strong>
                  </label>
                  <p style={{ margin: '4px 0 0 24px', fontSize: '10px', opacity: 0.8 }}>
                    Simulates authentic 1990s CRT monitor scanlines, edge vignette, and micro-flicker.
                  </p>
                </fieldset>
              )}

              {/* HiDPI Display & UI Zoom */}
              <fieldset style={{ border: '1px solid var(--w95-dark-gray, #808080)', padding: '10px', marginTop: '12px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  🔍 HiDPI Display & UI Zoom
                </legend>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label htmlFor="uiScaleSelect" style={{ fontSize: '11px' }}>
                    <strong>Desktop Scale:</strong>
                  </label>
                  <select
                    id="uiScaleSelect"
                    value={uiScale}
                    onChange={(e) => handleScaleChange(e.target.value)}
                    className="win95-sunken"
                    style={{ padding: '2px 6px', fontSize: '11px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
                  >
                    <option value="1">100% (Standard 1024x768)</option>
                    <option value="1.15">115% (Comfortable)</option>
                    <option value="1.25">125% (Large / HiDPI)</option>
                    <option value="1.5">150% (Ultra-Large / 4K)</option>
                  </select>
                </div>
                <p style={{ margin: '6px 0 0 0', fontSize: '10px', opacity: 0.8 }}>
                  Scales retro windows, fonts, and controls for modern high-DPI and 4K displays.
                </p>
              </fieldset>

              {/* Typography & Readability Mode */}
              <fieldset style={{ border: '1px solid var(--w95-dark-gray, #808080)', padding: '10px', marginTop: '12px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  🔤 Typography & Font Rendering
                </legend>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="typographyMode"
                      value="hybrid"
                      checked={typographyMode === 'hybrid'}
                      onChange={() => setTypographyMode('hybrid')}
                      style={{ marginTop: '2px' }}
                    />
                    <div>
                      <strong>Retro-Modern Hybrid (Recommended)</strong>
                      <div style={{ fontSize: '10px', opacity: 0.75 }}>
                        Crisp Inter for query editor, results tables & docs; classic pixel font for titlebars & buttons.
                      </div>
                    </div>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="typographyMode"
                      value="pure95"
                      checked={typographyMode === 'pure95'}
                      onChange={() => setTypographyMode('pure95')}
                      style={{ marginTop: '2px' }}
                    />
                    <div>
                      <strong>Pure 1995 Aliased</strong>
                      <div style={{ fontSize: '10px', opacity: 0.75 }}>
                        Authentic pixelated MS Sans Serif font everywhere across windows and text.
                      </div>
                    </div>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="typographyMode"
                      value="modern"
                      checked={typographyMode === 'modern'}
                      onChange={() => setTypographyMode('modern')}
                      style={{ marginTop: '2px' }}
                    />
                    <div>
                      <strong>Modern Clean</strong>
                      <div style={{ fontSize: '10px', opacity: 0.75 }}>
                        Antialiased modern Inter across titlebars, controls, and body text.
                      </div>
                    </div>
                  </label>
                </div>
              </fieldset>
            </div>
          )}

          {activeTab === 'engine' && (
            <div>
              <fieldset style={{ border: '1px solid #808080', padding: '10px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  Execution Engine Details
                </legend>
                <p style={{ margin: '4px 0', fontSize: '11px' }}>
                  <strong>Runtime:</strong> WebAssembly In-Browser (sql.js v1.14.2)
                </p>
                <p style={{ margin: '4px 0', fontSize: '11px' }}>
                  <strong>Thread Architecture:</strong> Dedicated Web Worker (Off-thread, non-blocking)
                </p>
                <p style={{ margin: '4px 0', fontSize: '11px' }}>
                  <strong>SQLite Kernel:</strong> 3.49.1 (Full Join & Right Join enabled)
                </p>
                <p style={{ margin: '4px 0', fontSize: '11px' }}>
                  <strong>Parser:</strong> node-sql-parser v5.4.0
                </p>
                <p style={{ margin: '4px 0', fontSize: '11px' }}>
                  <strong>Data Generator:</strong> @faker-js/faker (deterministic hash seed)
                </p>
              </fieldset>

              <fieldset style={{ border: '1px solid #808080', padding: '10px', marginTop: '10px' }}>
                <legend style={{ padding: '0 4px', fontSize: '11px', fontWeight: 'bold' }}>
                  ⏱️ Query Execution Watchdog & Timeout
                </legend>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label htmlFor="queryTimeoutSelect" style={{ fontSize: '11px' }}>
                    <strong>Execution Limit:</strong>
                  </label>
                  <select
                    id="queryTimeoutSelect"
                    value={queryTimeoutMs}
                    onChange={(e) => handleTimeoutChange(e.target.value)}
                    className="win95-sunken"
                    style={{ padding: '2px 6px', fontSize: '11px', background: 'var(--w95-sunken-bg, #ffffff)', color: 'var(--w95-sunken-text, #000000)' }}
                  >
                    <option value="3000">3 Seconds (Fast)</option>
                    <option value="5000">5 Seconds (Default)</option>
                    <option value="15000">15 Seconds (Complex CTEs)</option>
                    <option value="30000">30 Seconds (Heavy Benchmarks)</option>
                  </select>
                </div>
                <p style={{ margin: '6px 0 0 0', fontSize: '10px', opacity: 0.8 }}>
                  Off-thread Web Worker terminates execution immediately if query exceeds this duration.
                </p>
              </fieldset>
            </div>
          )}

          {activeTab === 'about' && (
            <div style={{ textAlign: 'center', padding: '8px 0', color: 'var(--w95-sunken-text, #000000)' }}>
              <div style={{ fontSize: '32px', marginBottom: '6px' }}>🗄️</div>
              <strong style={{ fontSize: '13px' }}>ExNihilo for Windows 95</strong>
              <div style={{ fontSize: '11px', color: 'var(--w95-dark-gray, #64748b)', margin: '4px 0' }}>Version 1.0 (Build 950)</div>
              <div style={{ fontSize: '11px', color: 'var(--w95-accent-color, var(--w95-titlebar-active, #000080))', marginTop: '10px' }}>
                <strong>Built by:</strong>{' '}
                <a
                  href="https://github.com/Mrityunjai-hue"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--w95-accent-color, var(--w95-titlebar-active, #0000ee))', fontWeight: 'bold' }}
                >
                  Mrityunjai
                </a>
              </div>
              <div style={{ fontSize: '11px', marginTop: '4px' }}>
                <strong>Powered by:</strong>{' '}
                <a
                  href="https://n8n-ds-community.netlify.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--w95-accent-color, var(--w95-titlebar-active, #0000ee))', fontWeight: 'bold' }}
                >
                  N8N Data Science Community
                </a>{' '}
                using AI
              </div>
              <div style={{ fontSize: '10px', color: 'var(--w95-dark-gray, #64748b)', marginTop: '10px' }}>
                Zero-config in-browser SQL IDE with automatic schema inference and synthetic data generation.
              </div>

              {/* Legal & Cookie Quick Links */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
                {onOpenCookies && (
                  <button
                    type="button"
                    className="win95-button"
                    style={{ fontSize: '10px', padding: '2px 8px' }}
                    onClick={() => {
                      onOpenCookies();
                      onClose();
                    }}
                  >
                    🍪 Cookie Preferences
                  </button>
                )}
                {onOpenLegal && (
                  <>
                    <button
                      type="button"
                      className="win95-button"
                      style={{ fontSize: '10px', padding: '2px 8px' }}
                      onClick={() => {
                        onOpenLegal('terms');
                        onClose();
                      }}
                    >
                      📜 Terms of Service
                    </button>
                    <button
                      type="button"
                      className="win95-button"
                      style={{ fontSize: '10px', padding: '2px 8px' }}
                      onClick={() => {
                        onOpenLegal('privacy');
                        onClose();
                      }}
                    >
                      🔒 Privacy Policy
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
          <button className="win95-button" style={{ minWidth: '70px' }} onClick={handleOk}>
            OK
          </button>
          <button className="win95-button" style={{ minWidth: '70px' }} onClick={onClose}>
            Cancel
          </button>
          <button className="win95-button" style={{ minWidth: '70px' }} onClick={handleApply}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
};
