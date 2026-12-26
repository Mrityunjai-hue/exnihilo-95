/**
 * src/components/Studio/ml/class/labs/SeqGateLab.tsx — Interactive Sequence Gate & Vanishing Gradient Lab
 *
 * Powers RNN, LSTM, and GRU: toggle a clue spike at any time step t=1..12 and watch how long
 * memory survives along the timeline comparing plain RNN vs Gated LSTM / GRU!
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';

export interface SeqGateLabProps {
  algoId: string;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const SeqGateLab: React.FC<SeqGateLabProps> = ({ algoId, onMetricsChange }) => {
  const [clueStep, setClueStep] = useState(1);
  const [forgetGate, setForgetGate] = useState(algoId === 'dl_rnn' ? 0.52 : 0.91);
  const T = 12;

  const series = useMemo(() => {
    const rnn: number[] = [];
    const gated: number[] = [];
    let hR = 0, cG = 0;
    for (let t = 0; t < T; t++) {
      const inp = t === clueStep ? 1.0 : 0.0;
      hR = Math.tanh(0.48 * hR + 1.1 * inp);
      cG = forgetGate * cG + inp;
      rnn.push(hR);
      gated.push(Math.min(1, cG));
    }
    return { rnn, gated };
  }, [clueStep, forgetGate]);

  useEffect(() => {
    const ratio = series.gated[T - 1] / Math.max(0.01, series.rnn[T - 1]);
    onMetricsChange?.({
      'RNN @ end': `${Math.round(series.rnn[T - 1] * 100)}%`,
      'Gated @ end': `${Math.round(series.gated[T - 1] * 100)}%`,
      'Keep Gate': forgetGate.toFixed(2),
      'Clue Step': `t=${clueStep + 1}`,
      Distance: `${T - 1 - clueStep} steps`,
      'Gain Ratio': `${Math.min(99, ratio).toFixed(1)}×`,
    });
  }, [clueStep, forgetGate, onMetricsChange, series.gated, series.rnn]);

  return (
    <div className="rl-arena" data-testid="seq-gate-lab">
      <div className="rl-toolbar">
        <span style={{ fontSize: 12, color: 'var(--tm-fg-2)' }}>Click any step <b>t</b> to plant a clue signal:</span>
        <label className="rl-inline-slider">
          <span>Forget/Keep Gate</span>
          <input type="range" min={0.4} max={0.98} step={0.02} value={forgetGate} onChange={(e) => setForgetGate(Number(e.target.value))} />
          <b>{forgetGate.toFixed(2)}</b>
        </label>
      </div>
      <div className="rl-stage" style={{ flexDirection: 'column', gap: 16 }}>
        <div className="seq-strip">
          {Array.from({ length: T }, (_, t) => (
            <button key={t} type="button" className={`seq-tok ${t === clueStep ? 'is-clue' : ''}`} onClick={() => setClueStep(t)}>
              <span>t={t + 1}</span>
              <em>{t === clueStep ? '★' : '·'}</em>
            </button>
          ))}
        </div>

        <div className="seq-bars-wrap">
          <div className="seq-row">
            <span>Plain RNN</span>
            <div className="seq-bars">
              {series.rnn.map((v, i) => (
                <div key={i} className="seq-bar" title={`t=${i + 1}: ${v.toFixed(2)}`}>
                  <i style={{ height: `${Math.round(Math.max(4, v * 100))}%`, background: '#f87171' }} />
                </div>
              ))}
            </div>
          </div>
          <div className="seq-row">
            <span>{algoId === 'dl_gru' ? 'GRU Update' : 'LSTM Cell'}</span>
            <div className="seq-bars">
              {series.gated.map((v, i) => (
                <div key={i} className="seq-bar" title={`t=${i + 1}: ${v.toFixed(2)}`}>
                  <i style={{ height: `${Math.round(Math.max(4, v * 100))}%`, background: '#34d399' }} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <p className="rl-tip" style={{ margin: 0 }}>
          Watch how Plain RNN fades away rapidly after a few steps (vanishing gradient), while the gated cell-state highway preserves your clue all the way to <b>t = 12</b>.
        </p>
      </div>
    </div>
  );
};
