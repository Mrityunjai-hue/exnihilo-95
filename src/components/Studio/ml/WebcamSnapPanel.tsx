/**
 * src/components/Studio/ml/WebcamSnapPanel.tsx — Reusable Inline Webcam Capture & Live Frame Hook
 *
 * Powers real webcam capture (Snap + Hold-to-Record burst + Flip) AND optional live
 * continuous frame scoring across ALL Computer Vision Pro tabs. Always stops tracks cleanly.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { captureCroppedSample } from '../../../engine/ml/image/imageFeatures';

export interface CapturedCamSample {
  dataUrl: string;
  features: number[];
}

export interface WebcamSnapPanelProps {
  label?: string;
  mode?: 'capture' | 'live';
  onCapture?: (sample: CapturedCamSample) => void;
  onLiveFrame?: (sample: CapturedCamSample, video: HTMLVideoElement) => void;
  liveIntervalMs?: number;
  onClose?: () => void;
  children?: React.ReactNode;
}

export const WebcamSnapPanel: React.FC<WebcamSnapPanelProps> = ({
  label = 'Webcam',
  mode = 'capture',
  onCapture,
  onLiveFrame,
  liveIntervalMs = 220,
  onClose,
  children,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const liveRef = useRef(onLiveFrame);
  const flipRef = useRef(true);

  const [flip, setFlip] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);

  useEffect(() => { liveRef.current = onLiveFrame; }, [onLiveFrame]);
  useEffect(() => { flipRef.current = flip; }, [flip]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera API unavailable in this browser.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: 320, height: 320 }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) setError('Camera permission denied — allow webcam access or use Upload.');
      });

    return () => {
      cancelled = true;
      if (recTimerRef.current !== null) { window.clearInterval(recTimerRef.current); recTimerRef.current = null; }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mode !== 'live') return;
    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.readyState < 2 || !liveRef.current) return;
      const sample = captureCroppedSample(v, flipRef.current);
      liveRef.current(sample, v);
    }, liveIntervalMs);
    return () => window.clearInterval(id);
  }, [mode, liveIntervalMs]);

  const snapOnce = () => {
    const v = videoRef.current;
    if (!v || v.readyState < 2 || !onCapture) return;
    onCapture(captureCroppedSample(v, flipRef.current));
  };

  const startHold = () => {
    if (!onCapture) return;
    setHolding(true);
    snapOnce();
    recTimerRef.current = window.setInterval(snapOnce, 180);
  };
  const stopHold = () => {
    setHolding(false);
    if (recTimerRef.current !== null) { window.clearInterval(recTimerRef.current); recTimerRef.current = null; }
  };

  return (
    <div className="nc-cam-panel" data-no-pan="true">
      <div className="nc-cam-head">
        <span>{mode === 'live' ? <span className="nc-live-badge"><i /> LIVE</span> : <strong>{label}</strong>}</span>
        <div style={{ display: 'inline-flex', gap: 6 }}>
          <button type="button" className="tm-mini-link" onClick={() => setFlip((f) => !f)}>Flip</button>
          {onClose && <button type="button" className="tm-mini-link" onClick={onClose}>Close</button>}
        </div>
      </div>

      <div className="nc-cam-video">
        {error ? (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14, textAlign: 'center', color: '#e2e8f0', fontSize: 11.5 }}>
            {error}
          </div>
        ) : (
          <video ref={videoRef} muted playsInline style={{ transform: flip ? 'scaleX(-1)' : 'none' }} />
        )}
        {children}
      </div>

      {onCapture && !error && (
        <div className="nc-cam-actions">
          <button
            type="button"
            className="tm-btn-train"
            style={{ flex: 1, height: 32, fontSize: 12 }}
            onPointerDown={startHold}
            onPointerUp={stopHold}
            onPointerLeave={stopHold}
            onPointerCancel={stopHold}
          >
            {holding ? 'Capturing…' : 'Hold to Record'}
          </button>
          <button type="button" className="tm-btn-soft" onClick={snapOnce}>+1 Snap</button>
        </div>
      )}
    </div>
  );
};
