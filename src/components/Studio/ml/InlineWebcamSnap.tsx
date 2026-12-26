/**
 * InlineWebcamSnap.tsx — Reusable Inline Webcam Capture Pane (Exact Teachable Machine Style)
 *
 * Reuses existing `.tm-inline-pane`, `.tm-cam-box`, `.tm-btn-cam`, and `.tm-cam-btns` classes.
 * Safely starts/stops MediaStream tracks strictly while open and supports:
 *  - Single snap (`+1` / `Snap`)
 *  - Optional `Hold to Record` burst capture (for Defect references/queue)
 *  - Optional continuous live frame callback (for Edge, Blur & Color live preview)
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { captureCroppedSample, type ImageSample } from '../../../engine/ml/image/imageFeatures';
import { makeMlId } from '../../../utils/mlStorage';

export interface InlineWebcamSnapProps {
  title?: string;
  allowHold?: boolean;
  allowLive?: boolean;
  snapLabel?: string;
  onCaptureSample?: (sample: ImageSample) => void;
  onCaptureDataUrl?: (dataUrl: string) => void;
  onClose: () => void;
  onNotice?: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

export const InlineWebcamSnap: React.FC<InlineWebcamSnapProps> = ({
  title = 'Webcam',
  allowHold = false,
  allowLive = false,
  snapLabel = 'Snap Frame',
  onCaptureSample,
  onCaptureDataUrl,
  onClose,
  onNotice,
}) => {
  const [flipCam, setFlipCam] = useState(true);
  const [camError, setCamError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [liveOn, setLiveOn] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const liveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera API unavailable in this browser.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: 480, height: 360 }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) setCamError('Camera permission denied. Allow camera access or use Upload.');
      });

    return () => {
      cancelled = true;
      if (holdTimerRef.current !== null) window.clearInterval(holdTimerRef.current);
      if (liveTimerRef.current !== null) window.clearInterval(liveTimerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const grabOnce = () => {
    const v = videoRef.current;
    if (!v || v.readyState < 2) return;
    try {
      if (onCaptureSample) {
        const s = captureCroppedSample(v, flipCam, false);
        onCaptureSample({ id: makeMlId('cam'), ...s });
      }
      if (onCaptureDataUrl) {
        const cv = document.createElement('canvas');
        cv.width = 480;
        cv.height = 360;
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        if (flipCam) {
          ctx.translate(480, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(v, 0, 0, 480, 360);
        onCaptureDataUrl(cv.toDataURL('image/jpeg', 0.86));
      }
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'Capture failed.', 'danger');
    }
  };

  useEffect(() => {
    if (!liveOn) {
      if (liveTimerRef.current !== null) {
        window.clearInterval(liveTimerRef.current);
        liveTimerRef.current = null;
      }
      return;
    }
    grabOnce();
    liveTimerRef.current = window.setInterval(grabOnce, 320);
    return () => {
      if (liveTimerRef.current !== null) {
        window.clearInterval(liveTimerRef.current);
        liveTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveOn, flipCam]);

  const startHold = () => {
    setRecording(true);
    grabOnce();
    holdTimerRef.current = window.setInterval(grabOnce, 220);
  };

  const stopHold = () => {
    setRecording(false);
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  return (
    <div className="tm-inline-pane" data-testid="cvlab-webcam-pane">
      <div className="tm-inline-head">
        <strong>{title}</strong>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button type="button" className="tm-mini-link" onClick={() => setFlipCam((f) => !f)}>Flip</button>
          <button type="button" className="tm-icon-btn" aria-label="Close webcam" onClick={onClose}>×</button>
        </div>
      </div>

      {camError ? (
        <div className="tm-cam-err">{camError}</div>
      ) : (
        <>
          <div className="tm-cam-box" style={{ aspectRatio: onCaptureDataUrl ? '4 / 3' : '1 / 1' }}>
            <video ref={videoRef} playsInline muted style={{ transform: flipCam ? 'scaleX(-1)' : undefined }} />
          </div>
          <div className="tm-cam-btns">
            {allowHold ? (
              <>
                <button
                  type="button"
                  className={`tm-btn-cam ${recording ? 'is-rec' : ''}`}
                  onPointerDown={startHold}
                  onPointerUp={stopHold}
                  onPointerLeave={stopHold}
                >
                  {recording ? 'Recording…' : 'Hold to Record'}
                </button>
                <button type="button" className="tm-btn-soft" onClick={grabOnce}>+1</button>
              </>
            ) : (
              <>
                <button type="button" className="tm-btn-cam" onClick={grabOnce}>{snapLabel}</button>
                {allowLive && (
                  <button
                    type="button"
                    className={`tm-btn-soft ${liveOn ? 'is-on' : ''}`}
                    onClick={() => setLiveOn((v) => !v)}
                  >
                    {liveOn ? 'Stop Live' : 'Live'}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};
