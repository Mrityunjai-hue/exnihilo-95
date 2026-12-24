/**
 * AudioClassCard.tsx — Authentic Teachable Machine Audio Class Card
 *
 * - Locked `Background Noise` class (no delete/disable/rename, `?` tooltip)
 * - Inline `Mic` recorder with live waveform bars, `Record 1s`, `Record 4×` burst
 * - Inline `Upload` pane for .wav / .mp3 / .ogg / .m4a sliced into real 1s spectrograms
 * - Scrollable mini-spectrogram thumbnail grid with hover-only delete `×`
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  decodeAudioFileToSamples,
  extractAudioFeaturesFromPcm,
  renderSpectrogramThumb,
  type AudioClassBucket,
} from '../../../engine/ml/audio/audioFeatures';
import { makeMlId } from '../../../utils/mlStorage';

export interface AudioClassCardProps {
  bucket: AudioClassBucket;
  canDelete: boolean;
  onRename: (id: string, name: string) => void;
  onToggleEnabled: (id: string) => void;
  onDelete: (id: string) => void;
  onClearSamples: (id: string) => void;
  onAddSamples: (id: string, samples: Array<{ id: string; specUrl: string; features: number[] }>) => void;
  onRemoveSample: (id: string, sampleId: string) => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  cardRef?: (el: HTMLElement | null) => void;
}

export const AudioClassCard: React.FC<AudioClassCardProps> = ({
  bucket,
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
  const [inputMode, setInputMode] = useState<'none' | 'mic' | 'upload'>('none');
  const [micError, setMicError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => new Array(20).fill(0.08));

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const procRef = useRef<ScriptProcessorNode | null>(null);
  const pcmBufRef = useRef<Float32Array[]>([]);
  const rafRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [menuOpen]);

  // Manage live mic stream & live visualizer bars strictly while Mic pane is open
  useEffect(() => {
    if (inputMode !== 'mic') return;
    let cancelled = false;
    setMicError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone API unavailable in this browser.');
      return;
    }

    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false }, video: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const ctx = new Ctx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;
        src.connect(analyser);

        const proc = ctx.createScriptProcessor(2048, 1, 1);
        procRef.current = proc;
        proc.onaudioprocess = (ev) => {
          const ch = ev.inputBuffer.getChannelData(0);
          pcmBufRef.current.push(new Float32Array(ch));
          if (pcmBufRef.current.length > 60) pcmBufRef.current.shift();
        };
        src.connect(proc);
        proc.connect(ctx.destination);

        const bins = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(bins);
          setLevels(Array.from({ length: 20 }, (_, i) => Math.max(0.06, (bins[i] ?? 0) / 255)));
          rafRef.current = window.requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => {
        if (!cancelled) setMicError('Microphone permission denied. Use Upload instead or allow mic access.');
      });

    return () => {
      cancelled = true;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (procRef.current) {
        try { procRef.current.disconnect(); } catch {}
        procRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [inputMode]);

  const recordClips = async (count: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx || recording) return;
    setRecording(true);
    try {
      const sr = ctx.sampleRate;
      const samples: Array<{ id: string; specUrl: string; features: number[] }> = [];
      for (let c = 0; c < count; c++) {
        pcmBufRef.current = [];
        await new Promise((r) => setTimeout(r, 950));
        const chunks = pcmBufRef.current;
        const total = chunks.reduce((s, a) => s + a.length, 0);
        if (total < 1024) continue;
        const merged = new Float32Array(total);
        let off = 0;
        for (const ch of chunks) {
          merged.set(ch, off);
          off += ch.length;
        }
        const { features, spectrogram } = extractAudioFeaturesFromPcm(merged, sr);
        samples.push({ id: makeMlId('aud'), specUrl: renderSpectrogramThumb(spectrogram), features });
      }
      if (samples.length > 0) {
        onAddSamples(bucket.id, samples);
        onNotice(`Recorded ${samples.length} audio clip${samples.length === 1 ? '' : 's'} into ${bucket.name}`, 'success');
      }
    } finally {
      setRecording(false);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    let added = 0;
    for (const file of Array.from(files).slice(0, 12)) {
      try {
        const sliced = await decodeAudioFileToSamples(file, 12);
        onAddSamples(bucket.id, sliced.map((s) => ({ id: makeMlId('aud'), ...s })));
        added += sliced.length;
      } catch (err) {
        onNotice(err instanceof Error ? err.message : `Could not decode ${file.name}`, 'danger');
      }
    }
    if (added > 0) onNotice(`Added ${added} spectral sample${added === 1 ? '' : 's'} to ${bucket.name}`, 'success');
  };

  const minLabel = bucket.locked ? 'Add Audio Samples (6+ recommended):' : 'Add Audio Samples (4+ recommended):';

  return (
    <article
      ref={cardRef}
      data-testid={`tm-audio-card-${bucket.id}`}
      className={`tm-card tm-class-card ${!bucket.enabled ? 'is-disabled' : ''}`}
    >
      <div className="tm-class-head">
        <div className="tm-class-title">
          {editing && !bucket.locked ? (
            <input
              autoFocus
              value={bucket.name}
              aria-label="Audio class name"
              onChange={(e) => onRename(bucket.id, e.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditing(false);
              }}
            />
          ) : (
            <>
              <h3 onClick={() => !bucket.locked && setEditing(true)}>{bucket.name}</h3>
              {bucket.locked ? (
                <span
                  className="tm-tip"
                  title="Background Noise teaches the model what silence & ambient room sound look like. You cannot delete or disable this class."
                >
                  ?
                </span>
              ) : (
                <button type="button" className="tm-icon-btn" title="Edit class name" aria-label="Edit class name" onClick={() => setEditing(true)}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </button>
              )}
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
              <button type="button" disabled={!canDelete || bucket.locked} onClick={() => { setMenuOpen(false); onDelete(bucket.id); }}>Delete Class</button>
              <button type="button" disabled={bucket.locked} onClick={() => { setMenuOpen(false); onToggleEnabled(bucket.id); }}>{bucket.enabled ? 'Disable Class' : 'Enable Class'}</button>
              <button type="button" disabled={bucket.samples.length === 0} onClick={() => { setMenuOpen(false); onClearSamples(bucket.id); }}>Remove All Samples</button>
            </div>
          )}
        </div>
      </div>

      <div className={`tm-class-body ${inputMode !== 'none' ? 'is-split' : ''}`}>
        {inputMode === 'mic' && (
          <div className="tm-inline-pane">
            <div className="tm-inline-head">
              <strong>Mic</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" className="tm-mini-link" onClick={() => setInputMode('upload')}>Upload</button>
                <button type="button" className="tm-icon-btn" aria-label="Close mic pane" onClick={() => setInputMode('none')}>×</button>
              </div>
            </div>
            {micError ? (
              <div className="tm-cam-err">{micError}</div>
            ) : (
              <>
                <div className="tm-eq-box" aria-label="Live microphone spectrum">
                  {levels.map((lv, i) => (
                    <i key={i} style={{ height: `${Math.round(lv * 100)}%` }} />
                  ))}
                </div>
                <div className="tm-cam-btns">
                  <button type="button" className={`tm-btn-cam ${recording ? 'is-rec' : ''}`} disabled={recording} onClick={() => void recordClips(1)}>
                    {recording ? 'Recording…' : 'Record 1s'}
                  </button>
                  <button type="button" className="tm-btn-soft" disabled={recording} onClick={() => void recordClips(4)}>
                    4× Burst
                  </button>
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
                <button type="button" className="tm-mini-link" onClick={() => setInputMode('mic')}>Mic</button>
                <button type="button" className="tm-icon-btn" aria-label="Close upload pane" onClick={() => setInputMode('none')}>×</button>
              </div>
            </div>
            <label className="tm-drop-tile">
              <input type="file" accept="audio/*" multiple style={{ display: 'none' }} onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
              <span>Choose .wav, .mp3, .ogg or .m4a files</span>
            </label>
            <p className="tm-crop-note">Sliced into 1-second spectrograms</p>
          </div>
        )}

        <div className="tm-samples-side">
          <div className="tm-samples-label">
            <span>{bucket.samples.length === 0 ? minLabel : `${bucket.samples.length} Audio Sample${bucket.samples.length === 1 ? '' : 's'}`}</span>
          </div>

          {bucket.samples.length > 0 && (
            <div className="tm-thumbs is-spec">
              {bucket.samples.map((s) => (
                <div key={s.id} className="tm-thumb is-spec">
                  <img src={s.specUrl} alt="Spectrogram sample" />
                  <button type="button" aria-label="Remove sample" onClick={() => onRemoveSample(bucket.id, s.id)}>×</button>
                </div>
              ))}
            </div>
          )}

          {inputMode === 'none' && (
            <div className="tm-tile-row">
              <button type="button" className="tm-source-tile" data-testid={`tm-mic-btn-${bucket.id}`} onClick={() => setInputMode('mic')}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
                </svg>
                <span>Mic</span>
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
