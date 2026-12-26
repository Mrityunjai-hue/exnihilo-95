/**
 * src/components/Studio/ml/class/labs/AttentionLab.tsx — Editable Self-Attention, BERT, GPT & ViT Lab
 *
 * Type ANY sentence, hover any word to light up curved weighted attention arcs computed from real
 * deterministic token dot-products, click words to toggle [MASK] in BERT, step causal reveal in GPT,
 * or click patches on a 4×4 grid in ViT!
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';

function hashVec(word: string, d = 6): number[] {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '') || 'x';
  return Array.from({ length: d }, (_, k) => {
    let h = 2166136261 ^ (k * 16777619);
    for (let i = 0; i < clean.length; i++) {
      h ^= clean.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 200) / 100 - 1;
  });
}

function softmaxRow(scores: number[]): number[] {
  const masked = scores.map((s) => (Number.isFinite(s) ? s : -1e9));
  const m = Math.max(...masked);
  const ex = masked.map((s) => (s < -1e8 ? 0 : Math.exp(s - m)));
  const sum = ex.reduce((a, b) => a + b, 0) || 1;
  return ex.map((v) => v / sum);
}

export interface AttentionLabProps {
  algoId: string;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const AttentionLab: React.FC<AttentionLabProps> = ({ algoId, onMetricsChange }) => {
  const isGpt = algoId === 'dl_gpt' || algoId === 'self_gpt_causal';
  const isBert = algoId === 'dl_bert' || algoId === 'self_bert_mlm';
  const isVit = algoId === 'dl_vit';

  const [sentence, setSentence] = useState('The local SQL model learns fast');
  const [focusIdx, setFocusIdx] = useState(3);
  const [maskedIdx, setMaskedIdx] = useState<number | null>(isBert ? 2 : null);
  const [gptStep, setGptStep] = useState(5);
  const [vitPatch, setVitPatch] = useState(5);

  const tokens = useMemo(
    () => sentence.trim().split(/\s+/).filter(Boolean).slice(0, 8),
    [sentence]
  );
  const safeFocus = Math.min(focusIdx, Math.max(0, tokens.length - 1));

  const weights = useMemo(() => {
    const vecs = tokens.map((t, i) => hashVec(i === maskedIdx ? 'mask' : t));
    return tokens.map((_, i) => {
      const scores = tokens.map((__, j) => {
        if (isGpt && j > i) return -Infinity; // Causal triangular mask!
        const dot = vecs[i].reduce((s, v, k) => s + v * vecs[j][k], 0);
        const posBoost = Math.exp(-Math.abs(i - j) * 0.35) * 0.9;
        return dot * 1.4 + posBoost;
      });
      return softmaxRow(scores);
    });
  }, [isGpt, maskedIdx, tokens]);

  const row = weights[safeFocus] ?? [];
  const topTarget = row.length > 0 ? row.indexOf(Math.max(...row)) : 0;

  useEffect(() => {
    if (isVit) {
      onMetricsChange?.({
        Grid: '4×4 Patches',
        Selected: `P${vitPatch + 1}`,
        Mode: 'Global Attn',
        Tokens: 16,
        Heads: 4,
        Mask: 'None',
      });
    } else if (tokens.length > 0) {
      const ent = -row.reduce((s, p) => (p > 1e-6 ? s + p * Math.log(p) : s), 0);
      onMetricsChange?.({
        Tokens: tokens.length,
        Focus: tokens[safeFocus] ?? '',
        'Top Attn': `${tokens[topTarget] ?? ''} ${Math.round((row[topTarget] ?? 0) * 100)}%`,
        'Max Weight': `${Math.round((row[topTarget] ?? 0) * 100)}%`,
        Entropy: ent.toFixed(2),
        Mask: isGpt ? 'Causal Left' : isBert ? 'MLM Bidir' : 'Full Self',
      });
    }
  }, [isBert, isGpt, isVit, onMetricsChange, row, safeFocus, tokens, topTarget, vitPatch]);

  if (isVit) {
    const vr = Math.floor(vitPatch / 4), vc = vitPatch % 4;
    return (
      <div className="rl-arena" data-testid="vit-attention-lab">
        <div className="rl-toolbar">
          <span style={{ fontSize: 12, color: 'var(--tm-fg-2)' }}>Click any patch in the 4×4 image grid to inspect global ViT patch-to-patch attention:</span>
          <span className="rl-score-pill">Selected: Patch P{vitPatch + 1}</span>
        </div>
        <div className="rl-stage">
          <div className="vit-grid">
            {Array.from({ length: 16 }, (_, idx) => {
              const r = Math.floor(idx / 4), c = idx % 4;
              const dist = Math.hypot(r - vr, c - vc);
              const att = idx === vitPatch ? 1 : Math.exp(-dist * 0.55) * 0.78;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`vit-patch ${idx === vitPatch ? 'is-focus' : ''}`}
                  style={{ background: `rgba(52, 211, 153, ${0.12 + att * 0.58})` }}
                  onClick={() => setVitPatch(idx)}
                >
                  <b>P{idx + 1}</b>
                  <span>{Math.round(att * 100)}%</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const W = 540;
  const xOf = (i: number) => (tokens.length <= 1 ? W / 2 : 52 + (i / (tokens.length - 1)) * (W - 104));

  return (
    <div className="rl-arena" data-testid="attention-lab">
      <div className="rl-toolbar">
        <input
          type="text"
          className="mlc-search attn-input"
          value={sentence}
          onChange={(e) => { setSentence(e.target.value); setFocusIdx(0); }}
          aria-label="Edit sentence for live self-attention"
          placeholder="Type any sentence (up to 8 words)…"
        />
        <div className="rl-actions">
          {isGpt && (
            <button
              type="button"
              className="mlc-t-btn is-play"
              onClick={() => {
                const next = (gptStep + 1) % Math.max(1, tokens.length);
                setGptStep(next);
                setFocusIdx(next);
              }}
            >
              Next Token →
            </button>
          )}
          {isBert && (
            <span className="rl-score-pill">Click any word to [MASK]</span>
          )}
        </div>
      </div>

      <div className="rl-stage" style={{ flexDirection: 'column', gap: 10 }}>
        <svg viewBox={`0 0 ${W} 150`} className="attn-arc-svg" role="img" aria-label="Interactive attention arc diagram">
          {/* Glowing Attention Arcs from focused token */}
          {tokens.map((_, j) => {
            if (isGpt && j > safeFocus) return null;
            const w = row[j] ?? 0;
            const x1 = xOf(safeFocus);
            const x2 = xOf(j);
            const arcH = Math.max(24, Math.abs(x2 - x1) * 0.32 + 18);
            const d = `M ${x1} 96 Q ${(x1 + x2) / 2} ${96 - arcH} ${x2} 96`;
            return (
              <path
                key={j}
                d={d}
                fill="none"
                stroke={j === topTarget ? '#34d399' : 'var(--tm-accent)'}
                strokeWidth={Math.max(1, w * 9)}
                strokeOpacity={Math.max(0.14, w * 0.96)}
                strokeLinecap="round"
              />
            );
          })}

          {/* Token Pills */}
          {tokens.map((tok, i) => {
            const isMasked = isBert && i === maskedIdx;
            const isFocus = i === safeFocus;
            const isFuture = isGpt && i > safeFocus;
              const label = isMasked ? '[MASK]' : tok;
              return (
                <g
                  key={`${i}-${tok}`}
                  onMouseEnter={() => setFocusIdx(i)}
                  onClick={() => {
                    setFocusIdx(i);
                    if (isBert) setMaskedIdx((m) => (m === i ? null : i));
                  }}
                  style={{ cursor: 'pointer', opacity: isFuture ? 0.34 : 1 }}
                >
                  <rect
                    x={xOf(i) - 36}
                    y="98"
                    width="72"
                    height="30"
                    rx="8"
                    fill={isFocus ? 'var(--tm-tint)' : 'var(--tm-surface-2)'}
                    stroke={isMasked ? '#f87171' : isFocus ? 'var(--tm-accent)' : 'var(--tm-line)'}
                    strokeWidth={isFocus ? 2 : 1}
                  />
                  <text x={xOf(i)} y="117" textAnchor="middle" fontSize={label.length > 7 ? '9.6' : '11'} fontWeight={isFocus ? '700' : '500'} fill={isMasked ? '#f87171' : 'var(--tm-fg)'} fontFamily="var(--ex-font-mono)">
                    {label.slice(0, 10)}
                  </text>
                <text x={xOf(i)} y="143" textAnchor="middle" fontSize="9.5" fill="var(--tm-fg-3)" fontFamily="var(--ex-font-mono)">
                  {isFuture ? 'masked' : `${Math.round((row[i] ?? 0) * 100)}%`}
                </text>
              </g>
            );
          })}
        </svg>

        <p className="rl-tip" style={{ margin: 0 }}>
          {isGpt
            ? `Causal GPT mask: "${tokens[safeFocus] ?? ''}" can only attend LEFT (future tokens greyed out).`
            : isBert
              ? `Bidirectional BERT: hovers read both left AND right context — click any word to toggle [MASK].`
              : `Hover any word pill above to trace its live softmax attention arcs computed from real token dot-products.`}
        </p>
      </div>
    </div>
  );
};
