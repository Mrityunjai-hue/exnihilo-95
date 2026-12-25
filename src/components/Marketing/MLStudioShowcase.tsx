'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import '../../styles/ml-showcase.css';

type MLMode = 'tabular' | 'image' | 'audio' | 'pose';
type ImageSample = 'bottle' | 'portrait' | 'mixed';
type AudioSample = 'ambient' | 'clap' | 'voice';
type PoseSample = 'tree' | 'arms_up' | 't_pose';

const MODE_META: Array<{ id: MLMode; label: string; tag: string; accent: string; sub: string }> = [
  { id: 'tabular', label: 'Tabular ML', tag: 'SQL · CSV · Builder', accent: '#d8a97b', sub: 'Adjust customer features and watch real logistic probabilities shift across the network.' },
  { id: 'image', label: 'Image Vision', tag: 'Webcam · Upload', accent: '#60a5fa', sub: 'Hold-to-record webcam or drag-drop images with balanced class weighting and live bars.' },
  { id: 'audio', label: 'Audio FFT', tag: '24-Band Spectrum', accent: '#34d399', sub: 'Pure Radix-2 FFT spectrograms with a locked Background Noise class and live mic preview.' },
  { id: 'pose', label: 'Pose & Hand', tag: '33-pt Body · 21-pt Hand', accent: '#a78bfa', sub: 'Switch between 33-keypoint body skeletons and 21-keypoint hand finger tracking with exact cover-crop alignment.' },
];

const GALLERY_SHOTS = [
  { src: '/showcase/ml_showcase_nn_dark.png', label: 'Live NN Training', cap: 'Training card expands to 448px streaming real Adam epochs live from Web Worker & shrinks back when done.' },
  { src: '/showcase/ml_showcase_picker_light.png', label: 'Multi-Modal Picker', cap: 'Clean picker across Tabular Data, Image, Audio FFT, and Pose/Hand — plus NLP & CV roadmaps.' },
  { src: '/showcase/ml_showcase_audio_light.png', label: 'Audio FFT Studio', cap: 'Locked Background Noise class, Mic/Upload inline panes, and live cubic Bézier connectors.' },
  { src: '/showcase/ml_showcase_hood_light.png', label: 'Under the Hood', cap: 'Non-overlapping diagnostics drawer: Accuracy, Confusion Matrix, ROC & Feature Importance.' },
];

// Pose skeleton coordinates for smooth SVG morphing
const POSE_SHAPES: Record<PoseSample, { label: string; probs: [number, number, number]; joints: Record<string, [number, number]> }> = {
  tree: {
    label: 'Tree Pose',
    probs: [95, 3, 2],
    joints: {
      head: [80, 26], shL: [62, 52], shR: [98, 52], elL: [54, 34], elR: [106, 34],
      wrL: [72, 16], wrR: [88, 16], hipL: [68, 92], hipR: [92, 92],
      knL: [68, 128], knR: [112, 114], anL: [68, 160], anR: [74, 126],
    },
  },
  arms_up: {
    label: 'Arms Up',
    probs: [4, 94, 2],
    joints: {
      head: [80, 26], shL: [62, 52], shR: [98, 52], elL: [46, 30], elR: [114, 30],
      wrL: [42, 10], wrR: [118, 10], hipL: [68, 92], hipR: [92, 92],
      knL: [66, 128], knR: [94, 128], anL: [64, 160], anR: [96, 160],
    },
  },
  t_pose: {
    label: 'T-Pose',
    probs: [2, 3, 95],
    joints: {
      head: [80, 26], shL: [62, 52], shR: [98, 52], elL: [38, 52], elR: [122, 52],
      wrL: [14, 52], wrR: [146, 52], hipL: [68, 92], hipR: [92, 92],
      knL: [66, 128], knR: [94, 128], anL: [64, 160], anR: [96, 160],
    },
  },
};

const POSE_LINKS: Array<[string, string]> = [
  ['shL', 'shR'], ['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR'],
  ['shL', 'hipL'], ['shR', 'hipR'], ['hipL', 'hipR'],
  ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'knR'], ['knR', 'anR'],
];

const AUDIO_SPECTRA: Record<AudioSample, { label: string; probs: [number, number, number]; bars: number[] }> = {
  ambient: {
    label: 'Ambient Noise',
    probs: [92, 3, 5],
    bars: [18, 22, 20, 16, 14, 12, 11, 10, 9, 10, 8, 9, 8, 7, 8, 9, 7, 6, 7, 6],
  },
  clap: {
    label: 'Hand Clap',
    probs: [2, 95, 3],
    bars: [22, 38, 52, 68, 86, 94, 98, 90, 84, 78, 72, 66, 62, 55, 48, 42, 34, 28, 22, 16],
  },
  voice: {
    label: 'Voice Command',
    probs: [4, 5, 91],
    bars: [24, 48, 78, 92, 85, 64, 82, 90, 74, 52, 40, 32, 28, 22, 18, 15, 13, 12, 10, 8],
  },
};

const NLP_TOKENS = [
  { word: 'This', w: 0.14 },
  { word: 'studio', w: 0.28 },
  { word: 'makes', w: 0.34 },
  { word: 'ML', w: 0.42 },
  { word: 'effortless', w: 0.96 },
  { word: '&', w: 0.12 },
  { word: 'fast!', w: 0.88 },
];

export function MLStudioShowcase() {
  const [mode, setMode] = useState<MLMode>('tabular');
  const [paused, setPaused] = useState(false);
  const [tick, setTick] = useState(0);

  // Interactive per-mode demo state
  const [spend, setSpend] = useState(55);
  const [tickets, setTickets] = useState(4);
  const [contract, setContract] = useState<'Monthly' | 'Annual'>('Monthly');
  const [imgSample, setImgSample] = useState<ImageSample>('bottle');
  const [audSample, setAudSample] = useState<AudioSample>('clap');
  const [poseSample, setPoseSample] = useState<PoseSample>('arms_up');
  const [spotShot, setSpotShot] = useState(GALLERY_SHOTS[0]);

  // Gentle auto-cycle between the 4 modes when idle
  useEffect(() => {
    if (paused) return;
    const order: MLMode[] = ['tabular', 'image', 'audio', 'pose'];
    const id = window.setInterval(() => {
      setMode((curr) => order[(order.indexOf(curr) + 1) % order.length]);
    }, 6500);
    return () => window.clearInterval(id);
  }, [paused]);

  // Subtle animation clock for FFT bars & NLP token glow
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => (n + 1) % 1000), 180);
    return () => window.clearInterval(id);
  }, []);

  // Real logistic math for Tabular preview
  const tabularProbs = useMemo(() => {
    let logit = -0.7;
    if (spend < 65) logit += 1.25;
    if (tickets >= 3) logit += 1.05;
    logit += contract === 'Annual' ? -1.45 : 0.65;
    const churn = 1 / (1 + Math.exp(-logit));
    return { churn: Math.round(churn * 100), retain: 100 - Math.round(churn * 100) };
  }, [spend, tickets, contract]);

  const activeMeta = MODE_META.find((m) => m.id === mode) ?? MODE_META[0];
  const imgOut = imgSample === 'bottle' ? [94, 6] : imgSample === 'portrait' ? [7, 93] : [56, 44];
  const audOut = AUDIO_SPECTRA[audSample];
  const poseOut = POSE_SHAPES[poseSample];

  const nnLayers = useMemo(() => {
    const xs = [26, 98, 168, 238];
    const counts = [4, 5, 4, mode === 'audio' || mode === 'pose' ? 3 : 2];
    return xs.map((x, li) =>
      Array.from({ length: counts[li] }, (_, i) => {
        const y = 26 + ((152 - 26) / Math.max(1, counts[li] - 1)) * i;
        return { x, y };
      })
    );
  }, [mode]);

  return (
    <section className="mls-section" id="exm-ml-studio">
      <div className="mls-bg-aurora" aria-hidden="true" />

      <div className="mls-head">
        <span className="mls-kicker">NEW IN v2.5.0 · SQL, ML, NLP &amp; CV STUDIO</span>
        <h2 className="mls-title">Train real ML models visually.<br />Zero boilerplate.</h2>
        <p className="mls-sub">
          Interactive 3-column studio inspired by Teachable Machine — complete with <strong>Auto-Tune</strong>, smoothly expanding live <strong>Neural Network animations</strong>, honest <strong>Under the hood</strong> diagnostics, and zero-pickle <code>.ipynb</code> / <code>predict.py</code> exports.
        </p>
      </div>

      {/* Grand Obsidian Glass Interactive Stage */}
      <div
        className="mls-stage"
        style={{ ['--mls-acc' as string]: activeMeta.accent }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div className="mls-stage-top">
          <div className="mls-mode-pills" role="tablist" aria-label="ML Studio project modes">
            {MODE_META.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                className={`mls-mode-btn ${mode === m.id ? 'is-on' : ''}`}
                onClick={() => {
                  setPaused(true);
                  setMode(m.id);
                }}
              >
                <i style={{ background: m.accent }} />
                <span>{m.label}</span>
              </button>
            ))}
          </div>
          <span className="mls-live-badge"><i /> {activeMeta.tag} · Live Interactive</span>
        </div>

        {/* 3-Column Connected Flow with Animated Signal Pulses */}
        <div className="mls-flow" key={mode}>
          {/* Column 1: Interactive Input Card */}
          <div className="mls-card">
            <div className="mls-card-head">
              <strong>
                {mode === 'tabular' ? '01 · Custom Data' : mode === 'image' ? '01 · Image Classes' : mode === 'audio' ? '01 · Audio Spectrum' : '01 · Pose Keypoints'}
              </strong>
              <span className="mls-chip">Interactive</span>
            </div>

            {mode === 'tabular' && (
              <div className="mls-controls">
                <label className="mls-slider">
                  <div><span>Monthly Spend</span><b>${spend}</b></div>
                  <input type="range" min={15} max={220} value={spend} onChange={(e) => setSpend(Number(e.target.value))} />
                </label>
                <label className="mls-slider">
                  <div><span>Support Tickets</span><b>{tickets}</b></div>
                  <input type="range" min={0} max={9} value={tickets} onChange={(e) => setTickets(Number(e.target.value))} />
                </label>
                <div className="mls-toggle-row">
                  <span>Contract</span>
                  <div>
                    <button type="button" className={contract === 'Monthly' ? 'is-on' : ''} onClick={() => setContract('Monthly')}>Monthly</button>
                    <button type="button" className={contract === 'Annual' ? 'is-on' : ''} onClick={() => setContract('Annual')}>Annual</button>
                  </div>
                </div>
              </div>
            )}

            {mode === 'image' && (
              <div className="mls-controls">
                <div className="mls-cam-mock">
                  <span className="mls-reticle tl" aria-hidden="true" />
                  <span className="mls-reticle tr" aria-hidden="true" />
                  <span className="mls-reticle bl" aria-hidden="true" />
                  <span className="mls-reticle br" aria-hidden="true" />
                  <span className="mls-scanline" aria-hidden="true" />
                  <div className={`mls-cam-obj ${imgSample}`}>
                    {imgSample === 'bottle' ? (
                      <svg width="26" height="32" viewBox="0 0 26 32" fill="none" aria-hidden="true">
                        <rect x="9" y="1" width="8" height="4" rx="1.2" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M9 5L6 10V28C6 29.7 7.3 31 9 31H17C18.7 31 20 29.7 20 28V10L17 5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                        <path d="M6.5 18H19.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.65" />
                      </svg>
                    ) : imgSample === 'portrait' ? (
                      <svg width="28" height="30" viewBox="0 0 28 30" fill="none" aria-hidden="true">
                        <circle cx="14" cy="10" r="5.5" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M4 27C4 21.5 8.5 18 14 18C19.5 18 24 21.5 24 27" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg width="42" height="30" viewBox="0 0 42 30" fill="none" aria-hidden="true">
                        <rect x="5" y="4" width="6" height="3" rx="1" stroke="currentColor" strokeWidth="1.6" />
                        <path d="M5 7L3 11V26C3 27.1 3.9 28 5 28H11C12.1 28 13 27.1 13 26V11L11 7" stroke="currentColor" strokeWidth="1.6" />
                        <circle cx="29" cy="10" r="5" stroke="currentColor" strokeWidth="1.6" />
                        <path d="M20 27C20 21.8 24 18 29 18C34 18 38 21.8 38 27" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    )}
                    <span>{imgSample === 'bottle' ? 'Bottle' : imgSample === 'portrait' ? 'Portrait' : 'Mixed'}</span>
                  </div>
                  <span className="mls-crop-tag">64×64 square crop · Sobel + RGB</span>
                </div>
                <div className="mls-seg">
                  <button type="button" className={imgSample === 'bottle' ? 'is-on' : ''} onClick={() => setImgSample('bottle')}>Bottle</button>
                  <button type="button" className={imgSample === 'portrait' ? 'is-on' : ''} onClick={() => setImgSample('portrait')}>Portrait</button>
                  <button type="button" className={imgSample === 'mixed' ? 'is-on' : ''} onClick={() => setImgSample('mixed')}>Mixed</button>
                </div>
              </div>
            )}

            {mode === 'audio' && (
              <div className="mls-controls">
                <div className="mls-eq">
                  {audOut.bars.map((base, i) => {
                    const jitter = Math.sin(tick * 0.7 + i * 0.9) * (audSample === 'ambient' ? 3 : 9);
                    const h = Math.max(8, Math.min(100, base + jitter));
                    return <i key={i} style={{ height: `${h}%` }} />;
                  })}
                </div>
                <div className="mls-seg">
                  <button type="button" className={audSample === 'ambient' ? 'is-on' : ''} onClick={() => setAudSample('ambient')}>Noise</button>
                  <button type="button" className={audSample === 'clap' ? 'is-on' : ''} onClick={() => setAudSample('clap')}>Clap</button>
                  <button type="button" className={audSample === 'voice' ? 'is-on' : ''} onClick={() => setAudSample('voice')}>Voice</button>
                </div>
              </div>
            )}

            {mode === 'pose' && (
              <div className="mls-controls">
                <div className="mls-pose-box">
                  <svg viewBox="0 0 160 172" width="100%" height="148">
                    {POSE_LINKS.map(([a, b]) => (
                      <line
                        key={`${a}-${b}`}
                        x1={poseOut.joints[a][0]}
                        y1={poseOut.joints[a][1]}
                        x2={poseOut.joints[b][0]}
                        y2={poseOut.joints[b][1]}
                        className="mls-bone"
                      />
                    ))}
                    {Object.entries(poseOut.joints).map(([k, [x, y]]) => (
                      <circle key={k} cx={x} cy={y} r={k === 'head' ? 9 : 4.2} className="mls-joint" />
                    ))}
                  </svg>
                </div>
                <div className="mls-seg">
                  <button type="button" className={poseSample === 'tree' ? 'is-on' : ''} onClick={() => setPoseSample('tree')}>Tree</button>
                  <button type="button" className={poseSample === 'arms_up' ? 'is-on' : ''} onClick={() => setPoseSample('arms_up')}>Arms Up</button>
                  <button type="button" className={poseSample === 't_pose' ? 'is-on' : ''} onClick={() => setPoseSample('t_pose')}>T-Pose</button>
                </div>
              </div>
            )}
          </div>

          {/* Column 2: Live Pulsing Neural Network Card */}
          <div className="mls-card mls-card-nn">
            <span className="mls-bridge is-left" aria-hidden="true"><i /></span>
            <span className="mls-bridge is-right" aria-hidden="true"><i /></span>
            <div className="mls-card-head">
              <strong>02 · Live Neural Net</strong>
              <span className="mls-chip is-acc">✦ Auto-Tune ON</span>
            </div>
            <svg viewBox="0 0 264 176" width="100%" height="170" aria-label="Animated neural network visualization">
              {nnLayers.slice(0, -1).map((layerA, li) =>
                layerA.flatMap((a, ai) =>
                  nnLayers[li + 1].map((b, bi) => {
                    const active = (ai + bi + li + tick) % 5 === 0;
                    const pos = (ai + bi) % 2 === 0;
                    return (
                      <g key={`e-${li}-${ai}-${bi}`}>
                        <line
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={pos ? activeMeta.accent : '#8ec09a'}
                          strokeOpacity={active ? 0.85 : 0.22}
                          strokeWidth={active ? 2 : 1}
                        />
                        {active && (ai + bi) % 3 === 0 && (
                          <circle r="2.6" fill={activeMeta.accent}>
                            <animateMotion
                              dur="1.15s"
                              repeatCount="indefinite"
                              path={`M ${a.x} ${a.y} L ${b.x} ${b.y}`}
                            />
                          </circle>
                        )}
                      </g>
                    );
                  })
                )
              )}
              {nnLayers.map((layer, li) =>
                layer.map((n, ni) => (
                  <circle
                    key={`n-${li}-${ni}`}
                    cx={n.x}
                    cy={n.y}
                    r={li === nnLayers.length - 1 ? 9.5 : 7.5}
                    fill={li === 0 ? '#111318' : li === nnLayers.length - 1 ? '#8ec09a' : activeMeta.accent}
                    fillOpacity={li === 0 ? 1 : 0.45 + ((tick + ni + li) % 4) * 0.14}
                    stroke={li === 0 ? activeMeta.accent : '#f3eee7'}
                    strokeWidth={1.6}
                  />
                ))
              )}
            </svg>
            <div className="mls-nn-foot">
              <span>MLP · RF · Tree · Log · GBDT</span>
              <span>Auto-shrinks</span>
            </div>
          </div>

          {/* Column 3: Live Output Probability Bars */}
          <div className="mls-card">
            <div className="mls-card-head">
              <strong>03 · Live Preview</strong>
              <span className="mls-chip">.ipynb · .py</span>
            </div>
            <div className="mls-probs">
              {mode === 'tabular' && (
                <>
                  <div className="mls-prob">
                    <div className="mls-prob-lbl"><span>Churned</span><b>{tabularProbs.churn}%</b></div>
                    <div className="mls-prob-bar"><i style={{ width: `${tabularProbs.churn}%`, background: '#f59e0b' }} /></div>
                  </div>
                  <div className="mls-prob">
                    <div className="mls-prob-lbl"><span>Retained</span><b>{tabularProbs.retain}%</b></div>
                    <div className="mls-prob-bar"><i style={{ width: `${tabularProbs.retain}%`, background: '#10b981' }} /></div>
                  </div>
                </>
              )}
              {mode === 'image' && (
                <>
                  <div className="mls-prob">
                    <div className="mls-prob-lbl"><span>Bottle</span><b>{imgOut[0]}%</b></div>
                    <div className="mls-prob-bar"><i style={{ width: `${imgOut[0]}%`, background: '#60a5fa' }} /></div>
                  </div>
                  <div className="mls-prob">
                    <div className="mls-prob-lbl"><span>Portrait</span><b>{imgOut[1]}%</b></div>
                    <div className="mls-prob-bar"><i style={{ width: `${imgOut[1]}%`, background: '#d8a97b' }} /></div>
                  </div>
                </>
              )}
              {mode === 'audio' && (
                (['Background Noise', 'Hand Clap', 'Voice Command'] as const).map((lbl, idx) => (
                  <div key={lbl} className="mls-prob">
                    <div className="mls-prob-lbl"><span>{lbl}</span><b>{audOut.probs[idx]}%</b></div>
                    <div className="mls-prob-bar"><i style={{ width: `${audOut.probs[idx]}%`, background: idx === 1 ? '#34d399' : idx === 2 ? '#60a5fa' : '#94a3b8' }} /></div>
                  </div>
                ))
              )}
              {mode === 'pose' && (
                (['Tree Pose', 'Arms Up', 'T-Pose'] as const).map((lbl, idx) => (
                  <div key={lbl} className="mls-prob">
                    <div className="mls-prob-lbl"><span>{lbl}</span><b>{poseOut.probs[idx]}%</b></div>
                    <div className="mls-prob-bar"><i style={{ width: `${poseOut.probs[idx]}%`, background: idx === 1 ? '#a78bfa' : idx === 0 ? '#34d399' : '#60a5fa' }} /></div>
                  </div>
                ))
              )}
            </div>
            <p className="mls-stage-note">{activeMeta.sub}</p>
          </div>
        </div>
      </div>

      {/* Real Captured Screenshots Gallery Strip */}
      <div className="mls-gallery">
        <div className="mls-gallery-main">
          <img src={spotShot.src} alt={spotShot.label} />
          <div className="mls-gallery-cap">
            <strong>Real App Capture — {spotShot.label}</strong>
            <span>{spotShot.cap}</span>
          </div>
        </div>
        <div className="mls-gallery-tabs">
          {GALLERY_SHOTS.map((shot) => (
            <button
              key={shot.label}
              type="button"
              className={`mls-shot-thumb ${spotShot.label === shot.label ? 'is-on' : ''}`}
              onClick={() => setSpotShot(shot)}
            >
              <img src={shot.src} alt={shot.label} loading="lazy" />
              <span>{shot.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Dual Live v2.5.0 Showcase: NLP Studio + Computer Vision Pro */}
      <div className="mls-roadmap-duo">
        <div className="mls-nlp-banner">
          <div className="mls-nlp-copy">
            <span className="mls-nlp-pill">LIVE IN v2.5.0 · 0 MB OFFLINE</span>
            <h3>NLP Studio — 9 Real Language Tasks</h3>
            <p>
              Sentiment, Intent, Spam, Language, BIO NER (+ custom rules), Topics (K-Means++ halos), Duplicates (live Test + N×N matrix), Keywords (TextRank) &amp; Hybrid Semantic Search — with Logistic, Naive Bayes &amp; Centroid Model Race and .ipynb export.
            </p>
          </div>
          <div className="mls-nlp-viz" aria-label="Animated NLP token attention preview">
            <div className="mls-tokens">
              {NLP_TOKENS.map((t, i) => {
                const pulse = Math.max(t.w, ((tick + i * 2) % 7 === 0 ? 0.85 : t.w));
                return (
                  <span
                    key={t.word}
                    style={{
                      background: `rgba(96, 165, 250, ${(0.08 + pulse * 0.42).toFixed(2)})`,
                      borderColor: `rgba(147, 197, 253, ${(0.22 + pulse * 0.5).toFixed(2)})`,
                    }}
                  >
                    {t.word}
                  </span>
                );
              })}
            </div>
            <div className="mls-nlp-out">
              <span>Predicted Sentiment</span>
              <strong>Positive · 94%</strong>
            </div>
          </div>
        </div>

        <div className="mls-nlp-banner is-cv">
          <div className="mls-nlp-copy">
            <span className="mls-nlp-pill is-cv">LIVE IN v2.5.0 · WEBCAM + UPLOAD</span>
            <h3>Computer Vision Pro — 4 Live Labs</h3>
            <p>
              Multi-class Occlusion Saliency (4×4/6×6/8×8 real patch sweeps), Cosine/Euclidean Defect Inspector, Interactive BBox &amp; NMS Sweep Lab (+ crop scorer), and real-time Sobel/Roberts Edge &amp; Palette Vision.
            </p>
          </div>
          <div className="mls-cv-viz" aria-label="Animated Computer Vision detection and Grad-CAM preview">
            <div className={`mls-cv-box box-a ${tick % 6 < 3 ? 'is-hot' : ''}`}>
              <small>person 0.96</small>
            </div>
            <div className={`mls-cv-box box-b ${tick % 6 >= 2 ? 'is-hot' : ''}`}>
              <small>bottle 0.92</small>
            </div>
            <div className="mls-cv-heat" aria-hidden="true" />
            <div className="mls-cv-legend">
              <span>Grad-CAM</span>
              <span>IoU 0.84</span>
              <span>BBox</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mls-ctas">
        <Link href="/" className="exm-btn exm-btn-primary exm-btn-lg">
          Launch ML Studio (/) <span className="exm-arrow">→</span>
        </Link>
        <Link href="/download" className="exm-btn exm-btn-secondary exm-btn-lg">
          Download v2.5.0 (.exe)
        </Link>
      </div>
    </section>
  );
}
