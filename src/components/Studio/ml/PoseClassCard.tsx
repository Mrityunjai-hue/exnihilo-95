/**
 * PoseClassCard.tsx — Authentic Teachable Machine Pose Class Card
 *
 * Uses Google MediaPipe Pose Landmarker Lite (loaded cleanly on demand) to detect
 * 33 real body keypoints, overlay live blue skeleton lines, and capture invariant
 * 42-dim pose feature vectors from either Webcam or uploaded photos.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  captureHandSnapshot,
  capturePoseSnapshot,
  detectHandSample,
  detectHandVideoFrame,
  detectPoseSample,
  detectPoseVideoFrame,
  drawHandSkeleton,
  drawPoseSkeleton,
  getHandLandmarker,
  getPoseLandmarker,
  type PoseClassBucket,
  type PoseLandmark,
  type PoseTrackMode,
} from '../../../engine/ml/pose/poseFeatures';
import { makeMlId } from '../../../utils/mlStorage';

export interface PoseClassCardProps {
  bucket: PoseClassBucket;
  trackMode: PoseTrackMode;
  onChangeTrackMode: (mode: PoseTrackMode) => void;
  canDelete: boolean;
  onRename: (id: string, name: string) => void;
  onToggleEnabled: (id: string) => void;
  onDelete: (id: string) => void;
  onClearSamples: (id: string) => void;
  onAddSamples: (id: string, samples: Array<{ id: string; dataUrl: string; features: number[] }>) => void;
  onRemoveSample: (id: string, sampleId: string) => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  cardRef?: (el: HTMLElement | null) => void;
}

export const PoseClassCard: React.FC<PoseClassCardProps> = ({
  bucket,
  trackMode,
  onChangeTrackMode,
  canDelete,
  onRename,
  onToggleEnabled,
  onDelete,
  onClearSamples,
  onAddSamples,
  onRemoveSample,
  onNotice,
  cardRef,
}) => {
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [inputMode, setInputMode] = useState<'none' | 'webcam' | 'upload'>('none');
  const [flipCam, setFlipCam] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [poseHint, setPoseHint] = useState<string | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastLandmarksRef = useRef<PoseLandmark[] | null>(null);
  const lastHintRef = useRef<string | null>(null);
  const flipCamRef = useRef<boolean>(flipCam);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    flipCamRef.current = flipCam;
  }, [flipCam]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [menuOpen]);

  useEffect(() => {
    if (inputMode !== 'webcam') {
      lastLandmarksRef.current = null;
      setPoseHint(null);
      return;
    }
    let cancelled = false;
    setCamError(null);
    setPoseHint(null);
    setLoadingMsg(trackMode === 'hand' ? 'Loading Hand Landmarker…' : 'Loading Pose Landmarker…');

    const loadDetector =
      trackMode === 'hand'
        ? getHandLandmarker((m) => { if (!cancelled) setLoadingMsg(m); }, 'VIDEO').then((d) => ({ kind: 'hand' as const, d }))
        : getPoseLandmarker((m) => { if (!cancelled) setLoadingMsg(m); }, 'VIDEO').then((d) => ({ kind: 'body' as const, d }));

    Promise.all([
      loadDetector,
      navigator.mediaDevices?.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      }) ?? Promise.reject(new Error('Camera API unavailable.')),
    ])
      .then(([loaded, stream]) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setLoadingMsg(null);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        // Smooth VIDEO-mode rAF tracking loop with exact object-fit: cover coordinate mapping
        let lastRunMs = 0;
        const loop = (now: number) => {
          if (cancelled) return;
          rafRef.current = window.requestAnimationFrame(loop);
          if (now - lastRunMs < 55) return; // ~18fps smooth & battery-friendly
          const v = videoRef.current;
          const cv = overlayRef.current;
          if (!v || !cv || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
          if (v.currentTime === lastVideoTimeRef.current) return;
          lastVideoTimeRef.current = v.currentTime;
          lastRunMs = now;

          const ctx = cv.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, cv.width, cv.height);
          try {
            if (loaded.kind === 'hand') {
              const { landmarks, hint } = detectHandVideoFrame(loaded.d, v);
              lastLandmarksRef.current = landmarks;
              if (landmarks) {
                drawHandSkeleton(ctx, landmarks, cv.width, cv.height, flipCamRef.current, v.videoWidth, v.videoHeight);
              }
              if (hint !== lastHintRef.current) {
                lastHintRef.current = hint;
                setPoseHint(hint);
              }
            } else {
              const { landmarks, quality } = detectPoseVideoFrame(loaded.d, v);
              lastLandmarksRef.current = quality.isUsable ? landmarks : null;
              if (landmarks && quality.hasShoulders) {
                drawPoseSkeleton(ctx, landmarks, cv.width, cv.height, flipCamRef.current, v.videoWidth, v.videoHeight);
              }
              const hint = quality.hint ? `${quality.hint} (Or switch to Hand 21-pt.)` : null;
              if (hint !== lastHintRef.current) {
                lastHintRef.current = hint;
                setPoseHint(hint);
              }
            }
          } catch {
            // skip transient frame
          }
        };
        rafRef.current = window.requestAnimationFrame(loop);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadingMsg(null);
          setCamError(err instanceof Error ? err.message : 'Unable to initialize landmark detector.');
        }
      });

    return () => {
      cancelled = true;
      lastVideoTimeRef.current = -1;
      lastLandmarksRef.current = null;
      lastHintRef.current = null;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (recTimerRef.current !== null) window.clearInterval(recTimerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, [inputMode, trackMode]);

  const capturePose = async () => {
    const v = videoRef.current;
    if (!v || v.readyState < 2) return;
    try {
      const lm = lastLandmarksRef.current;
      const sample = lm
        ? trackMode === 'hand'
          ? captureHandSnapshot(v, lm, flipCamRef.current)
          : capturePoseSnapshot(v, lm, flipCamRef.current)
        : null;
      if (!sample) {
        onNotice(
          trackMode === 'hand'
            ? 'No hand detected in frame — hold one hand clearly inside the box.'
            : 'No confident body pose in frame — step back for shoulders, or switch to Hand 21-pt.',
          'neutral'
        );
        return;
      }
      onAddSamples(bucket.id, [{ id: makeMlId('pos'), dataUrl: sample.dataUrl, features: sample.features }]);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Pose capture failed.', 'danger');
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setLoadingMsg(trackMode === 'hand' ? 'Loading Hand Landmarker…' : 'Loading Pose Landmarker…');
    let added = 0;
    try {
      if (trackMode === 'hand') await getHandLandmarker((m) => setLoadingMsg(m), 'IMAGE');
      else await getPoseLandmarker((m) => setLoadingMsg(m), 'IMAGE');
      for (const file of Array.from(files).slice(0, 30)) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = () => rej(new Error('Read failed'));
          r.readAsDataURL(file);
        });
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = () => rej(new Error('Image load failed'));
          i.src = dataUrl;
        });
        const s = trackMode === 'hand' ? await detectHandSample(img, false) : await detectPoseSample(img, false);
        if (s) {
          onAddSamples(bucket.id, [{ id: makeMlId('pos'), dataUrl: s.dataUrl, features: s.features }]);
          added++;
        }
      }
      if (added > 0) onNotice(`Detected ${added} ${trackMode === 'hand' ? 'hand' : 'pose'}${added === 1 ? '' : 's'} for ${bucket.name}`, 'success');
      else onNotice(`No ${trackMode === 'hand' ? 'hand' : 'human pose'} detected in the uploaded image(s).`, 'neutral');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not load MediaPipe detector (check internet access).', 'danger');
    } finally {
      setLoadingMsg(null);
    }
  };

  return (
    <article
      ref={cardRef}
      data-testid={`tm-pose-card-${bucket.id}`}
      className={`tm-card tm-class-card ${!bucket.enabled ? 'is-disabled' : ''}`}
    >
      <div className="tm-class-head">
        <div className="tm-class-title">
          {editing ? (
            <input
              autoFocus
              value={bucket.name}
              aria-label="Pose class name"
              onChange={(e) => onRename(bucket.id, e.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditing(false);
              }}
            />
          ) : (
            <>
              <h3 onClick={() => setEditing(true)}>{bucket.name}</h3>
              <button type="button" className="tm-icon-btn" title="Edit class name" aria-label="Edit class name" onClick={() => setEditing(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            </>
          )}
          {!bucket.enabled && <span className="tm-pill-muted">Disabled</span>}
        </div>

        <div className="tm-menu-wrap" ref={menuRef}>
          <button type="button" className="tm-icon-btn" aria-label={`Options for ${bucket.name}`} onClick={() => setMenuOpen((o) => !o)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" />
            </svg>
          </button>
          {menuOpen && (
            <div className="tm-popover">
              <button type="button" disabled={!canDelete} onClick={() => { setMenuOpen(false); onDelete(bucket.id); }}>Delete Class</button>
              <button type="button" onClick={() => { setMenuOpen(false); onToggleEnabled(bucket.id); }}>{bucket.enabled ? 'Disable Class' : 'Enable Class'}</button>
              <button type="button" disabled={bucket.samples.length === 0} onClick={() => { setMenuOpen(false); onClearSamples(bucket.id); }}>Remove All Samples</button>
            </div>
          )}
        </div>
      </div>

      <div className={`tm-class-body ${inputMode !== 'none' ? 'is-split' : ''}`}>
        {inputMode === 'webcam' && (
          <div className="tm-inline-pane">
            <div className="tm-inline-head">
              <strong>Webcam</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" className="tm-mini-link" onClick={() => setFlipCam((f) => !f)}>Flip</button>
                <button type="button" className="tm-mini-link" onClick={() => setInputMode('upload')}>Upload</button>
                <button type="button" className="tm-icon-btn" aria-label="Close webcam pane" onClick={() => setInputMode('none')}>×</button>
              </div>
            </div>
            <div className="tm-track-toggle" role="group" aria-label="Tracking mode">
              <button type="button" className={trackMode === 'body' ? 'is-on' : ''} onClick={() => onChangeTrackMode('body')}>Body 33-pt</button>
              <button type="button" className={trackMode === 'hand' ? 'is-on' : ''} onClick={() => onChangeTrackMode('hand')}>Hand 21-pt</button>
            </div>
            {camError ? (
              <div className="tm-cam-err">{camError}</div>
            ) : (
              <>
                <div className="tm-cam-box" style={{ position: 'relative' }}>
                  <video ref={videoRef} playsInline muted style={{ transform: flipCam ? 'scaleX(-1)' : undefined }} />
                  <canvas ref={overlayRef} width={320} height={320} className="tm-pose-overlay" />
                  {loadingMsg && <div className="tm-pose-loading">{loadingMsg}</div>}
                  {!loadingMsg && poseHint && <div className="tm-pose-hint">{poseHint}</div>}
                </div>
                <div className="tm-cam-btns">
                  <button
                    type="button"
                    className={`tm-btn-cam ${recording ? 'is-rec' : ''}`}
                    disabled={Boolean(loadingMsg)}
                    onPointerDown={() => {
                      setRecording(true);
                      void capturePose();
                      recTimerRef.current = window.setInterval(() => { void capturePose(); }, 340);
                    }}
                    onPointerUp={() => {
                      setRecording(false);
                      if (recTimerRef.current !== null) window.clearInterval(recTimerRef.current);
                    }}
                    onPointerLeave={() => {
                      setRecording(false);
                      if (recTimerRef.current !== null) window.clearInterval(recTimerRef.current);
                    }}
                  >
                    {recording ? 'Recording…' : 'Hold to Record'}
                  </button>
                  <button type="button" className="tm-btn-soft" disabled={Boolean(loadingMsg)} onClick={() => void capturePose()}>+1</button>
                </div>
              </>
            )}
          </div>
        )}

        {inputMode === 'upload' && (
          <div className="tm-inline-pane">
            <div className="tm-inline-head">
              <strong>File</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" className="tm-mini-link" onClick={() => setInputMode('webcam')}>Webcam</button>
                <button type="button" className="tm-icon-btn" aria-label="Close upload pane" onClick={() => setInputMode('none')}>×</button>
              </div>
            </div>
            <label className="tm-drop-tile">
              <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
              <span>{loadingMsg || 'Choose photos with a visible person / pose'}</span>
            </label>
            <p className="tm-crop-note">
              {trackMode === 'hand' ? 'Extracts 21 real finger keypoints via MediaPipe Hands' : 'Extracts 33 real body keypoints via MediaPipe Pose'}
            </p>
          </div>
        )}

        <div className="tm-samples-side">
          <div className="tm-samples-label">
            <span>{bucket.samples.length === 0 ? 'Add Pose Samples:' : `${bucket.samples.length} Pose Sample${bucket.samples.length === 1 ? '' : 's'}`}</span>
          </div>

          {bucket.samples.length > 0 && (
            <div className="tm-thumbs">
              {bucket.samples.map((s) => (
                <div key={s.id} className="tm-thumb">
                  <img src={s.dataUrl} alt="Pose sample" />
                  <button type="button" aria-label="Remove sample" onClick={() => onRemoveSample(bucket.id, s.id)}>×</button>
                </div>
              ))}
            </div>
          )}

          {inputMode === 'none' && (
            <div className="tm-tile-row">
              <button type="button" className="tm-source-tile" onClick={() => setInputMode('webcam')}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" />
                </svg>
                <span>Webcam</span>
              </button>
              <button type="button" className="tm-source-tile" onClick={() => setInputMode('upload')}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
                </svg>
                <span>Upload</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
