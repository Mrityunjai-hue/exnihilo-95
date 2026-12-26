/**
 * GaussianSplatPanel.tsx — Real 2D Photo→Splat Fitter + Interactive 3D .splat Viewer
 *
 * Strictly reuses existing CV Lab / Teachable Machine classes (`tm-card`, `tm-source-tile`,
 * `tm-train-card`, `tm-preview-card`, `tm-hood`, `tm-kpis.is-6`, `tm-meta-grid`).
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  generateDemo3DSplatCloud,
  initGaussians2D,
  packSplatsForGpu,
  parseSplatBinaryGpu,
  rgbaToSplat3DRelief,
  stepGaussianFit2D,
  type Gaussian2D,
  type PackedSplatsGpu,
  type Splat3DPreset,
} from '../../../engine/ml/cv/gaussianSplatEngine';
import { InlineWebcamSnap } from './InlineWebcamSnap';
import { WebGL2SplatCanvas, type WebGL2SplatMeta } from './WebGL2SplatCanvas';

type SplatMode = 'fit2d' | 'view3d';

interface FitHistoryPoint {
  step: number;
  mse: number;
  psnrDb: number;
}

function makeSamplePhotoDataUrl(): string {
  const cv = document.createElement('canvas');
  cv.width = 240;
  cv.height = 180;
  const ctx = cv.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 240, 180);
  grad.addColorStop(0, '#1e3a5f');
  grad.addColorStop(1, '#3b1f47');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 240, 180);
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(82, 92, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(138, 42, 68, 96);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(166, 68, 16, 0, Math.PI * 2);
  ctx.fill();
  return cv.toDataURL('image/png');
}

function downloadJson(filename: string, obj: unknown) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const DEMO_SPLAT_FILES = [
  { id: 'garden_arch', label: 'Arch Garden', file: '/ml-splats/garden_arch.splat' },
  { id: 'city_block', label: 'City Block', file: '/ml-splats/city_block.splat' },
  { id: 'mountain_lake', label: 'Alpine Lake', file: '/ml-splats/mountain_lake.splat' },
] as const;

export const GaussianSplatColumns: React.FC<{
  leftCardRef: React.RefObject<HTMLDivElement | null>;
  midCardRef: React.RefObject<HTMLElement | null>;
  rightCardRef: React.RefObject<HTMLElement | null>;
  hoodOpen: boolean;
  onToggleHood: () => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  onStateForHood: (data: React.ReactNode) => void;
}> = ({ leftCardRef, midCardRef, rightCardRef, onToggleHood, onNotice, onStateForHood }) => {
  const [splatMode, setSplatMode] = useState<SplatMode>('fit2d');

  // ── 2D Photo -> Gaussian Splat Fitter state ────────────────────────────
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [count2d, setCount2d] = useState(72);
  const [lr2d, setLr2d] = useState(0.42);
  const [adaptiveRespawn, setAdaptiveRespawn] = useState(true);
  const [running2d, setRunning2d] = useState(false);
  const [view2d, setView2d] = useState<'splats' | 'error' | 'original'>('splats');
  const [history2d, setHistory2d] = useState<FitHistoryPoint[]>([]);
  const [compRatio, setCompRatio] = useState<number>(0);

  const fitW = 96;
  const fitH = 72;
  const targetRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const gauss2dRef = useRef<Gaussian2D[]>([]);
  const rendered2dRef = useRef<Uint8ClampedArray | null>(null);
  const error2dRef = useRef<Uint8ClampedArray | null>(null);
  const canvas2dRef = useRef<HTMLCanvasElement>(null);

  // ── 3D Gaussian Splat Viewer state (GPU-packed Float32Arrays for 160K+ splats!) ──
  const [preset3d, setPreset3d] = useState<Splat3DPreset>('torus');
  const [packed3d, setPacked3d] = useState<PackedSplatsGpu>(() => packSplatsForGpu(generateDemo3DSplatCloud('torus', 1800, 42)));
  const [source3dName, setSource3dName] = useState('Torus (1,800 splats)');
  const [cam3dOpen, setCam3dOpen] = useState(false);
  const [depthRelief, setDepthRelief] = useState(0.95);
  const [view3d, setView3d] = useState<'splats' | 'centers' | 'depth'>('splats');
  const [scaleMult, setScaleMult] = useState(1.1);
  const [opacityMult, setOpacityMult] = useState(0.85);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [yaw, setYaw] = useState(0.6);
  const [pitch, setPitch] = useState(0.35);
  const [zoom, setZoom] = useState(1.0);
  const [glMeta, setGlMeta] = useState<WebGL2SplatMeta>({ backend: 'WebGL2 GPU', sortMs: 0, depthMin: 0, depthMax: 0 });
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const stats3d = useMemo(() => {
    const n = packed3d.count;
    const opacityBins = new Array<number>(10).fill(0);
    let opSum = 0;
    let scSum = 0;
    const step = Math.max(1, Math.floor(n / 4000));
    let sampled = 0;
    for (let i = 0; i < n; i += step) {
      const op = packed3d.opacities[i];
      opSum += op;
      scSum += (packed3d.scales[i * 3] + packed3d.scales[i * 3 + 1] + packed3d.scales[i * 3 + 2]) / 3;
      opacityBins[Math.min(9, Math.floor(op * 10))]++;
      sampled++;
    }
    return {
      count: n,
      memoryKB: Math.round(((n * 40) / 1024) * 10) / 10,
      meanOpacity: sampled > 0 ? opSum / sampled : 0,
      avgScale: sampled > 0 ? scSum / sampled : 0,
      opacityBins,
    };
  }, [packed3d]);

  const paint2dCanvas = (mode: 'splats' | 'error' | 'original') => {
    const cv = canvas2dRef.current;
    if (!cv) return;
    cv.width = fitW;
    cv.height = fitH;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const buf =
      mode === 'original'
        ? targetRgbaRef.current
        : mode === 'error'
          ? error2dRef.current
          : rendered2dRef.current;
    if (!buf) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(buf), fitW, fitH), 0, 0);
  };

  // Decode target photo & initialize 2D Gaussians
  const init2dFromUrl = async (url: string) => {
    setRunning2d(false);
    setSrcUrl(url);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error('Image decode failed'));
        el.src = url;
      });
      const cv = document.createElement('canvas');
      cv.width = fitW;
      cv.height = fitH;
      const ctx = cv.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, fitW, fitH);
      const rgba = ctx.getImageData(0, 0, fitW, fitH).data;
      targetRgbaRef.current = new Uint8ClampedArray(rgba);
      const init = initGaussians2D(targetRgbaRef.current, fitW, fitH, count2d, 42);
      const step0 = stepGaussianFit2D(init, targetRgbaRef.current, fitW, fitH, 0.01, false);
      gauss2dRef.current = step0.gaussians;
      rendered2dRef.current = step0.renderedRgba;
      error2dRef.current = step0.errorRgba;
      setHistory2d([{ step: 0, mse: step0.mse, psnrDb: step0.psnrDb }]);
      setCompRatio(step0.compressionRatio);
      window.requestAnimationFrame(() => paint2dCanvas(view2d));
    } catch {
      onNotice('Could not decode target image.', 'danger');
    }
  };

  const reset2d = () => {
    if (!targetRgbaRef.current) return;
    setRunning2d(false);
    const init = initGaussians2D(targetRgbaRef.current, fitW, fitH, count2d, 42);
    const step0 = stepGaussianFit2D(init, targetRgbaRef.current, fitW, fitH, 0.01, false);
    gauss2dRef.current = step0.gaussians;
    rendered2dRef.current = step0.renderedRgba;
    error2dRef.current = step0.errorRgba;
    setHistory2d([{ step: 0, mse: step0.mse, psnrDb: step0.psnrDb }]);
    setCompRatio(step0.compressionRatio);
    paint2dCanvas(view2d);
  };

  useEffect(() => {
    if (splatMode === 'fit2d') paint2dCanvas(view2d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view2d, splatMode]);

  // Live 2D optimization loop
  useEffect(() => {
    if (!running2d || splatMode !== 'fit2d' || !targetRgbaRef.current) return;
    const id = window.setInterval(() => {
      if (!targetRgbaRef.current) return;
      const res = stepGaussianFit2D(gauss2dRef.current, targetRgbaRef.current, fitW, fitH, lr2d, adaptiveRespawn);
      gauss2dRef.current = res.gaussians;
      rendered2dRef.current = res.renderedRgba;
      error2dRef.current = res.errorRgba;
      setCompRatio(res.compressionRatio);
      setHistory2d((prev) => {
        const step = (prev[prev.length - 1]?.step ?? 0) + 1;
        const next = [...prev, { step, mse: res.mse, psnrDb: res.psnrDb }];
        return next.length > 160 ? next.slice(next.length - 160) : next;
      });
      paint2dCanvas(view2d);
    }, 90);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running2d, splatMode, lr2d, adaptiveRespawn, view2d]);

  const [activeDemoFile, setActiveDemoFile] = useState<string>('');
  const [loadingSplat, setLoadingSplat] = useState(false);

  const loadDemoSplatFile = async (item: { id: string; label: string; file: string }) => {
    setCam3dOpen(false);
    setLoadingSplat(true);
    try {
      const resp = await fetch(item.file);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const buf = await resp.arrayBuffer();
      const parsed = parseSplatBinaryGpu(buf, 160_000);
      setPacked3d(parsed);
      setActiveDemoFile(item.file);
      setSource3dName(`${item.label} (${parsed.count.toLocaleString()} splats)`);
      setYaw(0.55);
      setPitch(0.32);
      setZoom(1.0);
      onNotice(`Loaded ${parsed.count.toLocaleString()} splats from ${item.file}`, 'success');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to load demo .splat scene.', 'danger');
    } finally {
      setLoadingSplat(false);
    }
  };

  // Convert any live webcam frame or photo dataUrl into a 2.5D Gaussian Splat relief cloud
  const applyFrameTo3DRelief = async (url: string, label = 'Live Webcam 2.5D') => {
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error('Frame decode failed'));
        el.src = url;
      });
      const cv = document.createElement('canvas');
      cv.width = 144;
      cv.height = 108;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 144, 108);
      const rgba = ctx.getImageData(0, 0, 144, 108).data;
      // 72x54 = 3,888 smooth GPU splats (6.6x sharper than the old 28x21 Canvas2D grid!)
      const cloud = rgbaToSplat3DRelief(rgba, 144, 108, 72, 54, depthRelief);
      setPacked3d(packSplatsForGpu(cloud));
      setSource3dName(`${label} (${cloud.length.toLocaleString()} splats)`);
    } catch {
      // ignore transient webcam frame decode error
    }
  };

  // 3D Auto-Orbit loop
  useEffect(() => {
    if (splatMode !== 'view3d' || !autoOrbit) return;
    const id = window.setInterval(() => {
      setYaw((y) => (y + 0.025) % (Math.PI * 2));
    }, 33);
    return () => window.clearInterval(id);
  }, [splatMode, autoOrbit]);

  // Populate live Under the hood drawer
  useEffect(() => {
    if (splatMode === 'fit2d') {
      const last = history2d[history2d.length - 1];
      const first = history2d[0];
      if (!last) {
        onStateForHood(<p className="tm-empty-note">Load or snap a photo to inspect live MSE loss, PSNR dB, and compression ratio.</p>);
        return;
      }
      const maxMse = Math.max(1, ...history2d.map((p) => p.mse));
      const pts = history2d.map((p, i) => `${26 + (i / Math.max(1, history2d.length - 1)) * 284},${104 - (p.mse / maxMse) * 86}`).join(' ');
      onStateForHood(
        <div className="tm-stack">
          <div className="tm-kpis is-6">
            <div><small>Step</small><b>{last.step}</b></div>
            <div><small>PSNR</small><b>{last.psnrDb.toFixed(1)} dB</b></div>
            <div><small>MSE</small><b>{last.mse.toFixed(0)}</b></div>
            <div><small>Splats</small><b>{gauss2dRef.current.length}</b></div>
            <div><small>Compress</small><b>{compRatio.toFixed(1)}×</b></div>
            <div><small>Grid</small><b>{fitW}×{fitH}</b></div>
          </div>
          <div className="tm-hood-box" data-testid="gsplat-mse-box">
            <div className="tm-hood-box-head"><strong>MSE Loss per step</strong><span>{history2d.length} pts</span></div>
            <svg viewBox="0 0 320 118" width="100%" height="114">
              <line x1="26" y1="18" x2="310" y2="18" stroke="var(--tm-line)" strokeDasharray="3 3" />
              <line x1="26" y1="61" x2="310" y2="61" stroke="var(--tm-line)" strokeDasharray="3 3" />
              <line x1="26" y1="104" x2="310" y2="104" stroke="var(--tm-line)" />
              <text x="22" y="21" textAnchor="end" fill="var(--tm-fg-3)" fontSize="8" fontFamily="JetBrains Mono, monospace">{maxMse.toFixed(0)}</text>
              <text x="22" y="107" textAnchor="end" fill="var(--tm-fg-3)" fontSize="8" fontFamily="JetBrains Mono, monospace">0</text>
              {history2d.length >= 2 && <polyline points={pts} fill="none" stroke="var(--tm-accent)" strokeWidth="2.2" />}
            </svg>
            <div className="tm-loss-stats">
              <span>MSE {first.mse.toFixed(0)} → <b>{last.mse.toFixed(0)}</b></span>
              <span>PSNR {first.psnrDb.toFixed(1)} → <b>{last.psnrDb.toFixed(1)} dB</b></span>
            </div>
          </div>
          <div className="tm-hood-box">
            <div className="tm-hood-box-head"><strong>Memory Breakdown</strong><span>real bytes</span></div>
            <div className="tm-meta-grid">
              <div><small>Raw RGB</small><b>{((fitW * fitH * 3) / 1024).toFixed(1)} KB</b></div>
              <div><small>Gaussian Set</small><b>{((gauss2dRef.current.length * 32) / 1024).toFixed(1)} KB</b></div>
              <div><small>Adaptive Respawn</small><b>{adaptiveRespawn ? 'ON' : 'OFF'}</b></div>
              <div><small>Step Size (LR)</small><b>{lr2d.toFixed(2)}</b></div>
            </div>
          </div>
        </div>
      );
    } else {
      const mx = Math.max(1, ...stats3d.opacityBins);
      onStateForHood(
        <div className="tm-stack">
          <div className="tm-kpis is-6">
            <div><small>Splats</small><b>{stats3d.count.toLocaleString()}</b></div>
            <div><small>Sort ms</small><b>{glMeta.sortMs.toFixed(1)}</b></div>
            <div><small>Memory</small><b>{stats3d.memoryKB} KB</b></div>
            <div><small>Opacity</small><b>{(stats3d.meanOpacity * 100).toFixed(0)}%</b></div>
            <div><small>Avg Scale</small><b>{stats3d.avgScale.toFixed(2)}</b></div>
            <div><small>Depth</small><b>{(glMeta.depthMax - glMeta.depthMin).toFixed(1)}</b></div>
          </div>
          <div className="tm-hood-box">
            <div className="tm-hood-box-head"><strong>Opacity Histogram</strong><span>{glMeta.backend}</span></div>
            <div className="tm-hist-bars" style={{ height: 64 }}>
              {stats3d.opacityBins.map((c, i) => (
                <div key={i} className="tm-hist-col" title={`${i * 10}–${(i + 1) * 10}%: ${c} splats`}>
                  <i style={{ height: `${c > 0 ? Math.max(6, Math.round((c / mx) * 100)) : 0}%`, background: 'var(--tm-accent)' }} />
                </div>
              ))}
            </div>
            <div className="tm-axis-row"><span>0%</span><span>50%</span><span>100%</span></div>
          </div>
          <div className="tm-hood-box">
            <div className="tm-hood-box-head"><strong>Camera State</strong><span>{glMeta.backend}</span></div>
            <div className="tm-meta-grid">
              <div><small>Source</small><b>{source3dName}</b></div>
              <div><small>Zoom</small><b>{zoom.toFixed(2)}×</b></div>
              <div><small>Yaw</small><b>{Math.round((yaw * 180) / Math.PI) % 360}°</b></div>
              <div><small>Pitch</small><b>{Math.round((pitch * 180) / Math.PI)}°</b></div>
              <div><small>Near</small><b>{glMeta.depthMin.toFixed(2)}</b></div>
              <div><small>Far</small><b>{glMeta.depthMax.toFixed(2)}</b></div>
            </div>
          </div>
        </div>
      );
    }
  }, [splatMode, history2d, compRatio, adaptiveRespawn, lr2d, stats3d, glMeta, source3dName, zoom, yaw, pitch, onStateForHood]);

  const lastFit = history2d[history2d.length - 1];

  return (
    <>
      {/* ── COLUMN 1: MODE & INPUT ───────────────────────────────────── */}
      <div className="tm-col-left" ref={leftCardRef}>
        <article className="tm-card tm-class-card">
          <div className="tm-class-head">
            <div className="tm-class-title">
              <h3>Gaussian Splatting</h3>
              <span className="tm-pill-muted">{splatMode === 'fit2d' ? '2D Fitter' : '3D Viewer'}</span>
            </div>
            {splatMode === 'fit2d' && (
              <button type="button" className="tm-mini-link" data-testid="gsplat-sample-btn" onClick={() => void init2dFromUrl(makeSamplePhotoDataUrl())}>
                Sample Photo
              </button>
            )}
          </div>
          <div className="tm-class-body">
            <div className="tm-track-toggle">
              <button type="button" data-testid="gsplat-mode-2d" className={splatMode === 'fit2d' ? 'is-on' : ''} onClick={() => setSplatMode('fit2d')}>
                2D Photo Fitter
              </button>
              <button type="button" data-testid="gsplat-mode-3d" className={splatMode === 'view3d' ? 'is-on' : ''} onClick={() => { setRunning2d(false); setSplatMode('view3d'); }}>
                3D Splat Viewer
              </button>
            </div>

            {splatMode === 'fit2d' ? (
              <>
                <p className="tm-adv-note">
                  Fits real anisotropic 2D Gaussians to your photo or webcam frame by minimizing pixel MSE step by step (adaptive respawn moves weak splats to high-error regions).
                </p>
                {camOpen && (
                  <InlineWebcamSnap
                    title="Webcam · Target Frame"
                    snapLabel="Snap Target"
                    onCaptureDataUrl={(url) => {
                      setCamOpen(false);
                      void init2dFromUrl(url);
                    }}
                    onClose={() => setCamOpen(false)}
                    onNotice={onNotice}
                  />
                )}
                <div className="tm-tile-row">
                  <button type="button" className={`tm-source-tile is-wide ${camOpen ? 'is-on' : ''}`} onClick={() => setCamOpen((v) => !v)}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                    <span>Webcam</span>
                  </button>
                  <label className="tm-source-tile is-wide">
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () => void init2dFromUrl(String(r.result));
                        r.readAsDataURL(f);
                      }}
                    />
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                    <span>Upload Photo</span>
                  </label>
                </div>
              </>
            ) : (
              <>
                <p className="tm-adv-note">
                  Real depth-sorted 3D Gaussians. Use <strong>Live Webcam</strong> for a real-time <strong>2.5D brightness-relief splat cloud</strong>, upload any <strong>.splat</strong> file, or pick a 3D preset. (True 360° photogrammetry requires COLMAP + GPU.)
                </p>
                {cam3dOpen && (
                  <InlineWebcamSnap
                    title="Webcam · 2.5D Splat Relief"
                    allowLive
                    snapLabel="Freeze Frame"
                    onCaptureDataUrl={(url) => {
                      setAutoOrbit(false);
                      void applyFrameTo3DRelief(url, 'Webcam 2.5D');
                    }}
                    onClose={() => setCam3dOpen(false)}
                    onNotice={onNotice}
                  />
                )}
                <div className="tm-quick-presets">
                  {DEMO_SPLAT_FILES.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      data-testid={`gsplat-demo-${d.id}`}
                      disabled={loadingSplat}
                      className={`tm-chip ${activeDemoFile === d.file ? 'is-on' : ''}`}
                      onClick={() => void loadDemoSplatFile(d)}
                    >
                      {d.label}
                    </button>
                  ))}
                  {(['torus', 'helix', 'cluster'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`tm-chip ${!activeDemoFile && preset3d === p ? 'is-on' : ''}`}
                      onClick={() => {
                        setCam3dOpen(false);
                        setActiveDemoFile('');
                        setPreset3d(p);
                        const cloud = generateDemo3DSplatCloud(p, 1800, 42);
                        setPacked3d(packSplatsForGpu(cloud));
                        setSource3dName(`${p[0].toUpperCase()}${p.slice(1)} (${cloud.length.toLocaleString()} splats)`);
                      }}
                    >
                      {p[0].toUpperCase() + p.slice(1)}
                    </button>
                  ))}
                </div>
                {loadingSplat && <p className="tm-tune-note">Loading binary .splat scene…</p>}
                {activeDemoFile && (
                  <a className="tm-mini-link" href={activeDemoFile} download style={{ alignSelf: 'flex-start', textDecoration: 'none' }}>
                    ↓ Download current .splat file
                  </a>
                )}
                <div className="tm-tile-row">
                  <button
                    type="button"
                    className={`tm-source-tile is-wide ${cam3dOpen ? 'is-on' : ''}`}
                    data-testid="gsplat-3d-cam-btn"
                    onClick={() => setCam3dOpen((v) => !v)}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                    <span>Live Webcam</span>
                  </button>
                  <label className="tm-source-tile is-wide">
                    <input
                      type="file"
                      accept=".splat"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        try {
                          setCam3dOpen(false);
                          const parsed = parseSplatBinaryGpu(await f.arrayBuffer(), 160_000);
                          setPacked3d(parsed);
                          setSource3dName(`${f.name} (${parsed.count.toLocaleString()} splats)`);
                          onNotice(`Loaded ${parsed.count.toLocaleString()} real 3D Gaussians from ${f.name} (${glMeta.backend})`, 'success');
                        } catch (err) {
                          onNotice(err instanceof Error ? err.message : 'Invalid .splat file.', 'danger');
                        }
                      }}
                    />
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                    <span>Upload .splat</span>
                  </label>
                </div>
              </>
            )}
          </div>
        </article>
      </div>

      {/* ── COLUMN 2: CONTROLS ───────────────────────────────────────── */}
      <div className="tm-col-mid">
        <section className="tm-card tm-train-card" ref={midCardRef}>
          <div className="tm-train-top">
            <h3>{splatMode === 'fit2d' ? 'Optimize' : 'Camera & Render'}</h3>
            {splatMode === 'fit2d' ? (
              <>
                <button
                  type="button"
                  className={`tm-btn-train ${running2d ? 'is-stop' : ''}`}
                  data-testid="gsplat-fit-btn"
                  disabled={!srcUrl}
                  onClick={() => setRunning2d((v) => !v)}
                >
                  {running2d ? 'Pause Fitting' : 'Start Fitting'}
                </button>
                <div className="tm-saliency-controls">
                  <button type="button" disabled={!srcUrl} onClick={() => {
                    if (!targetRgbaRef.current) return;
                    const res = stepGaussianFit2D(gauss2dRef.current, targetRgbaRef.current, fitW, fitH, lr2d, adaptiveRespawn);
                    gauss2dRef.current = res.gaussians;
                    rendered2dRef.current = res.renderedRgba;
                    error2dRef.current = res.errorRgba;
                    setCompRatio(res.compressionRatio);
                    setHistory2d((p) => [...p, { step: (p[p.length - 1]?.step ?? 0) + 1, mse: res.mse, psnrDb: res.psnrDb }]);
                    paint2dCanvas(view2d);
                  }}>
                    +1 Step
                  </button>
                  <button type="button" disabled={!srcUrl} onClick={reset2d}>Reset</button>
                </div>
                {lastFit && (
                  <p className="tm-train-done" data-testid="gsplat-fit-stat">
                    Step {lastFit.step} · {lastFit.psnrDb.toFixed(1)} dB
                  </p>
                )}
                <label className="tm-slider">
                  <div><span>Gaussians</span><b>{count2d}</b></div>
                  <input type="range" min={24} max={160} step={8} value={count2d} onChange={(e) => setCount2d(Number(e.target.value))} />
                </label>
                <label className="tm-slider">
                  <div><span>Step Size (LR)</span><b>{lr2d.toFixed(2)}</b></div>
                  <input type="range" min={0.1} max={0.85} step={0.05} value={lr2d} onChange={(e) => setLr2d(Number(e.target.value))} />
                </label>
                <label className="tm-switch">
                  <input type="checkbox" checked={adaptiveRespawn} onChange={(e) => setAdaptiveRespawn(e.target.checked)} />
                  <span>Adaptive respawn</span>
                </label>
              </>
            ) : (
              <>
                <div className="tm-track-toggle" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                  <button type="button" className={view3d === 'splats' ? 'is-on' : ''} onClick={() => setView3d('splats')}>Splats</button>
                  <button type="button" className={view3d === 'centers' ? 'is-on' : ''} onClick={() => setView3d('centers')}>Centers</button>
                  <button type="button" className={view3d === 'depth' ? 'is-on' : ''} onClick={() => setView3d('depth')}>Depth</button>
                </div>
                <label className="tm-slider">
                  <div><span>Splat Scale</span><b>{scaleMult.toFixed(2)}×</b></div>
                  <input type="range" min={0.4} max={2.4} step={0.05} value={scaleMult} onChange={(e) => setScaleMult(Number(e.target.value))} />
                </label>
                <label className="tm-slider">
                  <div><span>Opacity</span><b>{Math.round(opacityMult * 100)}%</b></div>
                  <input type="range" min={0.2} max={1.0} step={0.05} value={opacityMult} onChange={(e) => setOpacityMult(Number(e.target.value))} />
                </label>
                {cam3dOpen && (
                  <label className="tm-slider">
                    <div><span>2.5D Depth Relief</span><b>{depthRelief.toFixed(2)}</b></div>
                    <input type="range" min={0.2} max={2.0} step={0.05} value={depthRelief} onChange={(e) => setDepthRelief(Number(e.target.value))} />
                  </label>
                )}
                <label className="tm-switch">
                  <input type="checkbox" checked={autoOrbit} onChange={(e) => setAutoOrbit(e.target.checked)} />
                  <span>Auto-orbit camera</span>
                </label>
                <button type="button" className="tm-btn-soft" onClick={() => { setYaw(0.6); setPitch(0.35); setZoom(1.0); }}>
                  Reset Camera
                </button>
              </>
            )}
          </div>
          <div className="tm-adv-wrap">
            <button type="button" className="tm-hood-btn" data-testid="cvlab-hood-btn" onClick={onToggleHood}>
              <span>Under the hood</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 20V10M12 20V4M19 20v-7" />
              </svg>
            </button>
          </div>
        </section>
      </div>

      {/* ── COLUMN 3: LIVE VIEWPORT ──────────────────────────────────── */}
      <div className={`tm-col-right ${splatMode === 'view3d' ? 'is-splat-wide' : ''}`}>
        <section className="tm-card tm-preview-card" ref={rightCardRef}>
          <div className="tm-preview-head">
            <h3>{splatMode === 'fit2d' ? 'Reconstruction' : '3D Viewport'}</h3>
            {splatMode === 'view3d' && <span className="tm-pill-muted">{glMeta.backend}</span>}
            {splatMode === 'fit2d' && srcUrl && (
              <button type="button" className="tm-btn-export" onClick={() => downloadJson('gaussians_2d.json', { width: fitW, height: fitH, gaussians: gauss2dRef.current })}>
                Export JSON
              </button>
            )}
          </div>
          <div className="tm-preview-body">
            {splatMode === 'fit2d' ? (
              !srcUrl ? (
                <p className="tm-muted-sm">Click <strong>Sample Photo</strong>, snap a webcam frame, or upload an image to fit live 2D Gaussians.</p>
              ) : (
                <>
                  <div className="tm-track-toggle" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    <button type="button" className={view2d === 'splats' ? 'is-on' : ''} onClick={() => setView2d('splats')}>Splats</button>
                    <button type="button" className={view2d === 'error' ? 'is-on' : ''} onClick={() => setView2d('error')}>Error</button>
                    <button type="button" className={view2d === 'original' ? 'is-on' : ''} onClick={() => setView2d('original')}>Original</button>
                  </div>
                  <canvas ref={canvas2dRef} className="tm-cvlab-edge-cv" />
                </>
              )
            ) : (
              <>
                <WebGL2SplatCanvas
                  packed={packed3d}
                  yaw={yaw}
                  pitch={pitch}
                  zoom={zoom}
                  scaleMult={scaleMult}
                  opacityMult={opacityMult}
                  viewMode={view3d}
                  onMeta={setGlMeta}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    e.currentTarget.style.cursor = 'grabbing';
                    setAutoOrbit(false);
                    dragRef.current = { x: e.clientX, y: e.clientY, yaw, pitch };
                  }}
                  onPointerMove={(e) => {
                    if (!dragRef.current) return;
                    e.stopPropagation();
                    const dx = e.clientX - dragRef.current.x;
                    const dy = e.clientY - dragRef.current.y;
                    setYaw(dragRef.current.yaw + dx * 0.012);
                    setPitch(Math.max(-1.45, Math.min(1.45, dragRef.current.pitch + dy * 0.012)));
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    e.currentTarget.releasePointerCapture?.(e.pointerId);
                    e.currentTarget.style.cursor = 'grab';
                    dragRef.current = null;
                  }}
                  onPointerLeave={(e) => {
                    if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                      e.currentTarget.style.cursor = 'grab';
                      dragRef.current = null;
                    }
                  }}
                  onWheel={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setZoom((z) => Math.max(0.45, Math.min(2.8, z - e.deltaY * 0.0014)));
                  }}
                />
                <p className="tm-muted-sm" style={{ textAlign: 'center' }}>
                  Drag to orbit · Scroll to zoom ({packed3d.count.toLocaleString()} splats · {glMeta.backend})
                </p>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
};
