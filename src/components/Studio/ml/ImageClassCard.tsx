/**
 * ImageClassCard.tsx — Authentic Teachable Machine Class Card for Image Projects
 *
 * Matches Google Teachable Machine's exact calm anatomy:
 *  - Editable class title + pencil icon + ⋮ menu (Delete, Disable, Remove All Samples)
 *  - Tinted square Webcam & Upload tiles that expand INLINE inside the card
 *  - Inline File split pane ("Images will be cropped to square" + live thumbnail grid)
 *  - Inline live square-cropped Webcam capture with Hold-to-Record + Flip Camera
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  captureCroppedSample,
  loadFileToImageSample,
  type ImageClassBucket,
  type ImageSample,
} from '../../../engine/ml/image/imageFeatures';
import { groupImageBurstDuplicates } from '../../../engine/ml/core/splitGuard';
import { makeMlId } from '../../../utils/mlStorage';

export interface ImageClassCardProps {
  bucket: ImageClassBucket;
  canDelete: boolean;
  centerFocus?: boolean;
  onRename: (id: string, name: string) => void;
  onToggleEnabled: (id: string) => void;
  onDelete: (id: string) => void;
  onClearSamples: (id: string) => void;
  onAddSamples: (id: string, samples: ImageSample[]) => void;
  onRemoveSample: (id: string, sampleId: string) => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  cardRef?: (el: HTMLElement | null) => void;
}

export const ImageClassCard: React.FC<ImageClassCardProps> = ({
  bucket,
  canDelete,
  centerFocus = true,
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
  const [inputMode, setInputMode] = useState<'none' | 'upload' | 'webcam'>('none');
  const [flipCam, setFlipCam] = useState(true);
  const [camError, setCamError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close ⋮ menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [menuOpen]);

  // Manage live camera stream strictly while inline webcam pane is open
  useEffect(() => {
    if (inputMode !== 'webcam') {
      if (recTimerRef.current !== null) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      setRecording(false);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera API unavailable in this browser.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: 320, height: 320 }, audio: false })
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
        if (!cancelled) setCamError('Camera permission denied. Use Upload instead or allow camera access.');
      });

    return () => {
      cancelled = true;
      if (recTimerRef.current !== null) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [inputMode]);

  const burstSummary = useMemo(
    () => groupImageBurstDuplicates(bucket.samples.map((s) => s.dhash ?? ''), 6),
    [bucket.samples]
  );

  const captureOnce = () => {
    const v = videoRef.current;
    if (!v || v.readyState < 2) return;
    try {
      const sample = captureCroppedSample(v, flipCam, centerFocus);
      onAddSamples(bucket.id, [{ id: makeMlId('img'), ...sample }]);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Capture failed.', 'danger');
    }
  };

  const startHoldRecord = () => {
    setRecording(true);
    captureOnce();
    recTimerRef.current = window.setInterval(captureOnce, 180);
  };

  const stopHoldRecord = () => {
    setRecording(false);
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const loaded: ImageSample[] = [];
    for (const file of Array.from(files).slice(0, 60)) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const s = await loadFileToImageSample(file, centerFocus);
        loaded.push({ id: makeMlId('img'), ...s });
      } catch {
        // skip unreadable image
      }
    }
    if (loaded.length > 0) {
      onAddSamples(bucket.id, loaded);
      onNotice(`Added ${loaded.length} image${loaded.length === 1 ? '' : 's'} to ${bucket.name}`, 'success');
    } else {
      onNotice('No valid image files found.', 'danger');
    }
  };

  return (
    <article
      ref={cardRef}
      data-testid={`tm-class-card-${bucket.id}`}
      className={`tm-card tm-class-card ${!bucket.enabled ? 'is-disabled' : ''}`}
    >
      {/* Class Header */}
      <div className="tm-class-head">
        <div className="tm-class-title">
          {editing ? (
            <input
              autoFocus
              value={bucket.name}
              aria-label="Class name"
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
          <button
            type="button"
            className="tm-icon-btn"
            aria-label={`Options for ${bucket.name}`}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="12" cy="19" r="2" />
            </svg>
          </button>
          {menuOpen && (
            <div className="tm-popover">
              <button
                type="button"
                disabled={!canDelete}
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(bucket.id);
                }}
              >
                Delete Class
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleEnabled(bucket.id);
                }}
              >
                {bucket.enabled ? 'Disable Class' : 'Enable Class'}
              </button>
              <button
                type="button"
                disabled={bucket.samples.length === 0}
                onClick={() => {
                  setMenuOpen(false);
                  onClearSamples(bucket.id);
                }}
              >
                Remove All Samples
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline Body — matches Teachable Machine split pane when Upload or Webcam is active! */}
      <div className={`tm-class-body ${inputMode !== 'none' ? 'is-split' : ''}`}>
        {inputMode === 'upload' && (
          <div className="tm-inline-pane">
            <div className="tm-inline-head">
              <strong>File</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" className="tm-mini-link" onClick={() => setInputMode('webcam')}>Webcam</button>
                <button type="button" className="tm-icon-btn" aria-label="Close upload pane" onClick={() => setInputMode('none')}>×</button>
              </div>
            </div>
            <label
              className={`tm-drop-tile ${draggingOver ? 'is-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingOver(true);
              }}
              onDragLeave={() => setDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingOver(false);
                void handleFiles(e.dataTransfer.files);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
              </svg>
              <span>Choose images from your files, or drag &amp; drop here</span>
            </label>
            <p className="tm-crop-note">
              {centerFocus ? 'Center-focus crop (inner 64%)' : 'Images will be cropped to square'}
            </p>
          </div>
        )}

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
            {camError ? (
              <div className="tm-cam-err">{camError}</div>
            ) : (
              <>
                <div className="tm-cam-box">
                  <video ref={videoRef} playsInline muted style={{ transform: flipCam ? 'scaleX(-1)' : undefined }} />
                  {centerFocus && <div className="tm-crop-guide" data-testid="tm-crop-guide" aria-hidden="true" />}
                </div>
                <div className="tm-cam-btns">
                  <button
                    type="button"
                    className={`tm-btn-cam ${recording ? 'is-rec' : ''}`}
                    onPointerDown={startHoldRecord}
                    onPointerUp={stopHoldRecord}
                    onPointerLeave={stopHoldRecord}
                  >
                    {recording ? 'Recording…' : 'Hold to Record'}
                  </button>
                  <button type="button" className="tm-btn-soft" onClick={captureOnce}>
                    +1
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Right Samples / Tiles Area */}
        <div className="tm-samples-side">
          <div className="tm-samples-label">
            <span>
              {bucket.samples.length === 0
                ? 'Add Image Samples:'
                : `${bucket.samples.length} Image Sample${bucket.samples.length === 1 ? '' : 's'} · ${burstSummary.uniqueCount} unique`}
            </span>
          </div>

          {bucket.samples.length >= 6 && burstSummary.duplicateRatio >= 0.35 && (
            <p className="tm-burst-warn" data-testid={`tm-burst-warn-${bucket.id}`}>
              {burstSummary.duplicateCount} near-duplicate frame{burstSummary.duplicateCount === 1 ? '' : 's'} detected — vary angle, distance &amp; background.
            </p>
          )}

          {bucket.samples.length > 0 && (
            <div className="tm-thumbs">
              {bucket.samples.map((s) => (
                <div key={s.id} className="tm-thumb" title={s.blurLabel === 'blurry' ? 'Blurry sample (low edge sharpness)' : undefined}>
                  <img src={s.dataUrl} alt="" />
                  {s.blurLabel === 'blurry' && <i className="tm-thumb-blur" aria-label="Blurry sample" />}
                  <button type="button" aria-label="Remove sample" onClick={() => onRemoveSample(bucket.id, s.id)}>×</button>
                </div>
              ))}
            </div>
          )}

          {inputMode === 'none' && (
            <div className="tm-tile-row">
              <button
                type="button"
                className="tm-source-tile"
                onClick={() => setInputMode('webcam')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="2" y="6" width="14" height="12" rx="2" />
                  <path d="m16 10 6-3v10l-6-3" />
                </svg>
                <span>Webcam</span>
              </button>
              <button
                type="button"
                className="tm-source-tile"
                data-testid={`tm-upload-btn-${bucket.id}`}
                onClick={() => setInputMode('upload')}
              >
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
