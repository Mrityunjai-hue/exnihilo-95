/**
 * CutoutMaskPanel.tsx — Live Background Segmentation / Cutout (MediaPipe Selfie Segmenter ~250 KB)
 *
 * Strictly reuses existing CV Lab / Teachable Machine classes and Under the hood layout.
 * Zero fake masks: surfaces real error if offline/CDN blocked.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  compositeSegmentationMask,
  getImageSegmenter,
  type SegmentOutputMode,
} from '../../../engine/ml/cv/segmenterEngine';
import { InlineWebcamSnap } from './InlineWebcamSnap';
import { DonutGauge, SmoothAreaChart } from './HoodCharts';
import { emitCdoEvent } from '../../../engine/cdo/cdoBus';

export const CutoutMaskColumns: React.FC<{
  leftCardRef: React.RefObject<HTMLDivElement | null>;
  midCardRef: React.RefObject<HTMLElement | null>;
  rightCardRef: React.RefObject<HTMLElement | null>;
  onToggleHood: () => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  onStateForHood: (node: React.ReactNode) => void;
}> = ({ leftCardRef, midCardRef, rightCardRef, onToggleHood, onNotice, onStateForHood }) => {
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [mode, setMode] = useState<SegmentOutputMode>('cutout');
  const [threshold, setThreshold] = useState(0.5);
  const [feather, setFeather] = useState(0.14);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [segData, setSegData] = useState<{
    w: number;
    h: number;
    probs: Float32Array;
    srcRgba: Uint8ClampedArray;
    blurRgba: Uint8ClampedArray;
    elapsedMs: number;
  } | null>(null);
  const [fgPct, setFgPct] = useState(0);
  const [bins, setBins] = useState<number[]>([]);
  const outCanvasRef = useRef<HTMLCanvasElement>(null);

  const runSegment = async (urlOverride?: string) => {
    const target = urlOverride ?? srcUrl;
    if (!target) {
      onNotice('Snap a webcam frame or upload a photo first.', 'neutral');
      return;
    }
    setRunning(true);
    setErrorMsg(null);
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error('Image decode failed.'));
        el.src = target;
      });
      const maxDim = 320;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim));
      const w = Math.max(16, Math.round((img.naturalWidth || maxDim) * scale));
      const h = Math.max(16, Math.round((img.naturalHeight || maxDim) * scale));

      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, w, h);
      const srcRgba = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);

      // Prepare blurred background copy for Portrait Blur mode
      const bcv = document.createElement('canvas');
      bcv.width = w;
      bcv.height = h;
      const bctx = bcv.getContext('2d', { willReadFrequently: true })!;
      bctx.filter = 'blur(8px)';
      bctx.drawImage(img, 0, 0, w, h);
      const blurRgba = new Uint8ClampedArray(bctx.getImageData(0, 0, w, h).data);

      const seg = await getImageSegmenter();
      const raw = seg.segment(cv);
      const mask = raw.confidenceMasks?.[0] as ({ getAsFloat32Array: () => Float32Array; width: number; height: number; close?: () => void } | undefined);
      if (!mask) throw new Error('Segmenter returned no mask.');
      const probs = new Float32Array(mask.getAsFloat32Array());
      mask.close?.();
      const elapsedMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      setSegData({ w, h, probs, srcRgba, blurRgba, elapsedMs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Segmentation failed (check internet for ~250 KB model).';
      setErrorMsg(msg);
      emitCdoEvent({ surface: 'cv', kind: 'cv_issue', code: 'seg_error', title: 'Cutout segmentation failed', message: msg, severity: 'warn' });
      onNotice(msg, 'danger');
    } finally {
      setRunning(false);
    }
  };

  // Re-composite live when mode/threshold/feather changes (instant, zero re-inference!)
  useEffect(() => {
    if (!segData || !outCanvasRef.current) return;
    const comp = compositeSegmentationMask(segData.srcRgba, segData.blurRgba, segData.probs, segData.w, segData.h, mode, threshold, feather);
    setFgPct(comp.foregroundPct);
    setBins(comp.bins);
    const cv = outCanvasRef.current;
    cv.width = segData.w;
    cv.height = segData.h;
    const ctx = cv.getContext('2d');
    if (ctx) ctx.putImageData(new ImageData(new Uint8ClampedArray(comp.outRgba), segData.w, segData.h), 0, 0);
  }, [segData, mode, threshold, feather]);

  useEffect(() => {
    if (!segData) {
      onStateForHood(<p className="tm-empty-note">Run segmentation on a photo or webcam snap to inspect exact foreground/background area % and mask confidence distribution.</p>);
      return;
    }
    onStateForHood(
      <div className="tm-stack">
        <div className="tm-kpis is-6">
          <div><small>Foreground</small><b>{fgPct.toFixed(1)}%</b></div>
          <div><small>Background</small><b>{(100 - fgPct).toFixed(1)}%</b></div>
          <div><small>Threshold</small><b>{threshold.toFixed(2)}</b></div>
          <div><small>Feather</small><b>{feather.toFixed(2)}</b></div>
          <div><small>Time</small><b>{segData.elapsedMs} ms</b></div>
          <div><small>Size</small><b>{segData.w}×{segData.h}</b></div>
        </div>
        <div className="tm-hood-box">
          <div className="tm-hood-box-head"><strong>Area Composition</strong><span>{mode}</span></div>
          <DonutGauge
            centerValue={`${fgPct.toFixed(0)}%`}
            centerLabel="subject"
            segments={[
              { label: 'Foreground', value: fgPct, color: 'var(--tm-ok)' },
              { label: 'Background', value: Math.max(0, 100 - fgPct), color: 'var(--tm-fg-3)' },
            ]}
          />
        </div>
        <div className="tm-hood-box">
          <div className="tm-hood-box-head"><strong>Mask Confidence Density</strong><span>10 bins</span></div>
          <SmoothAreaChart
            height={118}
            yTickFmt={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0))}
            xLabels={['0% BG', '50%', '100% FG']}
            markerPct={threshold * 100}
            markerLabel={`thr ${threshold.toFixed(2)}`}
            series={[{ label: 'Pixels', color: 'var(--tm-ok)', values: bins, fillOpacity: 0.24 }]}
          />
        </div>
      </div>
    );
  }, [segData, fgPct, bins, threshold, feather, onStateForHood]);

  return (
    <>
      <div className="tm-col-left" ref={leftCardRef}>
        <article className="tm-card tm-class-card">
          <div className="tm-class-head">
            <div className="tm-class-title">
              <h3>Cutout &amp; Mask</h3>
              <span className="tm-pill-muted">Selfie Seg ~250 KB</span>
            </div>
          </div>
          <div className="tm-class-body">
            <p className="tm-adv-note">
              Real pixel-level foreground segmentation via Google MediaPipe (~250 KB CDN). Remove or blur backgrounds and export transparent PNG cutouts.
            </p>
            {camOpen && (
              <InlineWebcamSnap
                title="Webcam · Portrait Snap"
                snapLabel="Snap Photo"
                onCaptureDataUrl={(u) => {
                  setSrcUrl(u);
                  setCamOpen(false);
                  void runSegment(u);
                }}
                onClose={() => setCamOpen(false)}
                onNotice={onNotice}
              />
            )}
            <div className="tm-tile-row">
              <button type="button" className={`tm-source-tile is-wide ${camOpen ? 'is-on' : ''}`} data-testid="seg-cam-btn" onClick={() => setCamOpen((v) => !v)}>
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
                    r.onload = () => {
                      const u = String(r.result);
                      setSrcUrl(u);
                      setSegData(null);
                      setErrorMsg(null);
                    };
                    r.readAsDataURL(f);
                  }}
                />
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                <span>Upload Photo</span>
              </label>
            </div>
          </div>
        </article>
      </div>

      <div className="tm-col-mid">
        <section className="tm-card tm-train-card" ref={midCardRef}>
          <div className="tm-train-top">
            <h3>Mask Controls</h3>
            <button type="button" className="tm-btn-train" data-testid="seg-run-btn" disabled={!srcUrl || running} onClick={() => void runSegment()}>
              {running ? 'Segmenting…' : 'Segment Subject'}
            </button>
            {errorMsg && <p className="tm-burst-warn">{errorMsg}</p>}
            <div className="tm-track-toggle" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <button type="button" className={mode === 'cutout' ? 'is-on' : ''} onClick={() => setMode('cutout')}>Cutout</button>
              <button type="button" className={mode === 'blur' ? 'is-on' : ''} onClick={() => setMode('blur')}>Blur BG</button>
              <button type="button" className={mode === 'mask' ? 'is-on' : ''} onClick={() => setMode('mask')}>Mask</button>
            </div>
            <label className="tm-slider">
              <div><span>Threshold</span><b>{threshold.toFixed(2)}</b></div>
              <input type="range" min={0.15} max={0.85} step={0.02} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
            </label>
            <label className="tm-slider">
              <div><span>Edge Feather</span><b>{feather.toFixed(2)}</b></div>
              <input type="range" min={0.02} max={0.3} step={0.02} value={feather} onChange={(e) => setFeather(Number(e.target.value))} />
            </label>
            {segData && (
              <p className="tm-train-done">Foreground {fgPct.toFixed(1)}% · BG {(100 - fgPct).toFixed(1)}%</p>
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

      <div className="tm-col-right">
        <section className="tm-card tm-preview-card" ref={rightCardRef}>
          <div className="tm-preview-head">
            <h3>Output</h3>
            {segData && (
              <button
                type="button"
                className="tm-btn-export"
                onClick={() => {
                  const cv = outCanvasRef.current;
                  if (!cv) return;
                  const a = document.createElement('a');
                  a.href = cv.toDataURL('image/png');
                  a.download = `cutout_${mode}.png`;
                  a.click();
                  onNotice(`Downloaded cutout_${mode}.png`, 'success');
                }}
              >
                PNG
              </button>
            )}
          </div>
          <div className="tm-preview-body">
            {!segData ? (
              <p className="tm-muted-sm">Upload or snap a portrait photo, then click <strong>Segment Subject</strong>.</p>
            ) : (
              <canvas
                ref={outCanvasRef}
                className="tm-cvlab-edge-cv"
                style={{
                  objectFit: 'contain',
                  backgroundImage:
                    mode === 'cutout'
                      ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)'
                      : undefined,
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                  backgroundColor: '#f8fafc',
                }}
              />
            )}
          </div>
        </section>
      </div>
    </>
  );
};
