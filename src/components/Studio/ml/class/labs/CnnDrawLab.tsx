/**
 * src/components/Studio/ml/class/labs/CnnDrawLab.tsx — Interactive 16×16 Drawable CNN + Sliding 3×3 Kernel
 *
 * Paint digits/shapes directly on a 16×16 grid, choose a real convolution kernel (Vertical, Horizontal,
 * Edge/Laplacian, Sharpen), watch the glowing 3×3 window physically slide across pixels with live
 * dot-product math + ReLU feature map, and toggle ResNet skip-connection gradient bars!
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';

const N = 12;
const PRESETS: Record<string, number[]> = {
  Zero: [
    0,0,0,0,1,1,1,1,0,0,0,0,
    0,0,0,1,1,0,0,1,1,0,0,0,
    0,0,1,1,0,0,0,0,1,1,0,0,
    0,0,1,0,0,0,0,0,0,1,0,0,
    0,0,1,0,0,0,0,0,0,1,0,0,
    0,0,1,0,0,0,0,0,0,1,0,0,
    0,0,1,0,0,0,0,0,0,1,0,0,
    0,0,1,0,0,0,0,0,0,1,0,0,
    0,0,1,1,0,0,0,0,1,1,0,0,
    0,0,0,1,1,0,0,1,1,0,0,0,
    0,0,0,0,1,1,1,1,0,0,0,0,
    0,0,0,0,0,0,0,0,0,0,0,0,
  ],
  Cross: Array.from({ length: N * N }, (_, i) => {
    const r = Math.floor(i / N), c = i % N;
    return (Math.abs(r - 5.5) < 1.2 || Math.abs(c - 5.5) < 1.2) && r >= 1 && r <= 10 && c >= 1 && c <= 10 ? 1 : 0;
  }),
  Seven: Array.from({ length: N * N }, (_, i) => {
    const r = Math.floor(i / N), c = i % N;
    return (r === 2 && c >= 2 && c <= 9) || (r >= 2 && r <= 10 && Math.abs(c - (9 - Math.round((r - 2) * 0.7))) === 0) ? 1 : 0;
  }),
  Clear: Array(N * N).fill(0),
};

const KERNELS: Record<string, number[]> = {
  'Vert Edge': [-1, 0, 1, -2, 0, 2, -1, 0, 1],
  'Horiz Edge': [-1, -2, -1, 0, 0, 0, 1, 2, 1],
  'Laplacian': [0, -1, 0, -1, 4, -1, 0, -1, 0],
  'Blur': [0.11, 0.11, 0.11, 0.11, 0.11, 0.11, 0.11, 0.11, 0.11],
};

export interface CnnDrawLabProps {
  algoId: string;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const CnnDrawLab: React.FC<CnnDrawLabProps> = ({ algoId, onMetricsChange }) => {
  const [grid, setGrid] = useState<number[]>(() => [...PRESETS.Seven]);
  const [drawing, setDrawing] = useState(false);
  const [kName, setKName] = useState<string>('Vert Edge');
  const [scanIdx, setScanIdx] = useState(14);
  const [scanning, setScanning] = useState(true);
  const [useSkip, setUseSkip] = useState(algoId === 'dl_resnet');

  const kernel = KERNELS[kName];
  const outN = N - 2; // 10×10 valid feature map

  const featMap = useMemo(() => {
    const out: number[] = [];
    for (let r = 0; r < outN; r++) {
      for (let c = 0; c < outN; c++) {
        let s = 0;
        for (let kr = 0; kr < 3; kr++) {
          for (let kc = 0; kc < 3; kc++) {
            s += grid[(r + kr) * N + (c + kc)] * kernel[kr * 3 + kc];
          }
        }
        out.push(Math.max(0, s)); // ReLU
      }
    }
    return out;
  }, [grid, kernel, outN]);

  useEffect(() => {
    if (!scanning) return;
    const id = window.setInterval(() => {
      setScanIdx((i) => (i + 1) % (outN * outN));
    }, 95);
    return () => window.clearInterval(id);
  }, [outN, scanning]);

  const sr = Math.floor(scanIdx / outN);
  const sc = scanIdx % outN;
  const maxAct = Math.max(1, ...featMap);
  const curVal = featMap[scanIdx] ?? 0;

  useEffect(() => {
    const activePx = grid.filter((v) => v > 0).length;
    const meanMap = featMap.reduce((a, b) => a + b, 0) / Math.max(1, featMap.length);
    onMetricsChange?.({
      Kernel: kName,
      'ReLU Out': curVal.toFixed(2),
      'Peak Map': maxAct.toFixed(2),
      'Avg Map': meanMap.toFixed(2),
      'Ink Pixels': `${activePx}/${N * N}`,
      'Window': `(${sr},${sc})`,
    });
  }, [curVal, featMap, grid, kName, maxAct, onMetricsChange, sc, sr]);

  const paint = (idx: number) => setGrid((prev) => prev.map((v, i) => (i === idx ? 1 : v)));

  return (
    <div className="rl-arena" data-testid="cnn-draw-lab" onPointerUp={() => setDrawing(false)}>
      <div className="rl-toolbar">
        <div className="rl-actions">
          <button type="button" className="mlc-t-btn is-play" onClick={() => setScanning((s) => !s)}>
            {scanning ? '⏸ Pause Scan' : '▶ Slide 3×3'}
          </button>
          <div className="mlc-seg">
            {Object.keys(PRESETS).map((name) => (
              <button key={name} type="button" onClick={() => setGrid([...PRESETS[name]])}>{name}</button>
            ))}
          </div>
        </div>
        <div className="mlc-seg">
          {Object.keys(KERNELS).map((name) => (
            <button key={name} type="button" className={kName === name ? 'is-on' : ''} onClick={() => setKName(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="rl-stage" style={{ flexDirection: 'column', gap: 12 }}>
        <div className="cnn-triple">
          <div>
            <div className="mlc-section-lbl" style={{ marginBottom: 6 }}>1. Draw Input (12×12)</div>
            <div className="cnn-grid" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}>
              {grid.map((v, idx) => {
                const r = Math.floor(idx / N), c = idx % N;
                const inWin = r >= sr && r < sr + 3 && c >= sc && c < sc + 3;
                return (
                  <div
                    key={idx}
                    className={`cnn-px ${v > 0 ? 'is-on' : ''} ${inWin ? 'is-win' : ''}`}
                    onPointerDown={() => { setDrawing(true); paint(idx); }}
                    onPointerEnter={() => { if (drawing) paint(idx); }}
                  />
                );
              })}
            </div>
          </div>

          <div className="cnn-kernel-col">
            <div className="mlc-section-lbl" style={{ marginBottom: 6 }}>2. 3×3 Kernel</div>
            <div className="cnn-k-grid">
              {kernel.map((w, i) => (
                <div key={i} className={`cnn-k-cell ${w > 0 ? 'is-pos' : w < 0 ? 'is-neg' : ''}`}>
                  {w.toFixed(w === Math.round(w) ? 0 : 1)}
                </div>
              ))}
            </div>
            <div className="cnn-eq">ReLU(Σ x·w) = <b>{curVal.toFixed(2)}</b></div>
          </div>

          <div>
            <div className="mlc-section-lbl" style={{ marginBottom: 6 }}>3. Feature Map ({outN}×{outN})</div>
            <div className="cnn-grid" style={{ gridTemplateColumns: `repeat(${outN}, 1fr)` }}>
              {featMap.map((v, idx) => (
                <div
                  key={idx}
                  className={`cnn-out-px ${idx === scanIdx ? 'is-cur' : ''}`}
                  style={{ background: `rgba(52, 211, 153, ${Math.min(0.95, v / maxAct)})` }}
                  onClick={() => { setScanning(false); setScanIdx(idx); }}
                />
              ))}
            </div>
          </div>
        </div>

        {algoId === 'dl_resnet' && (
          <div className="resnet-bar">
            <label className="rl-heat-chk">
              <input type="checkbox" checked={useSkip} onChange={(e) => setUseSkip(e.target.checked)} />
              ResNet Skip Connection (x + F(x))
            </label>
            <div className="resnet-grads">
              {Array.from({ length: 8 }, (_, l) => {
                const mag = useSkip ? Math.max(0.58, 1 - l * 0.04) : Math.pow(0.62, l);
                return <div key={l} className="resnet-col"><div style={{ height: `${Math.round(mag * 100)}%`, background: useSkip ? '#34d399' : '#f87171' }} /><span>L{l + 1}</span></div>;
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
