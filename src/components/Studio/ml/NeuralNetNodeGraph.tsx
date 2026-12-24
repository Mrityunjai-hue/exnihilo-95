/**
 * NeuralNetNodeGraph.tsx — Live Animated Neural Network Graph
 *
 * Renders actual layer topology, weight magnitudes/signs, forward activations,
 * and smooth animated data pulses strictly during active training (zero blur
 * filters so Chromium/WebView2 stay locked at 60fps).
 */

'use client';

import React, { useMemo } from 'react';
import type { EpochSnapshot } from '../../../types/ml';

export interface NeuralNetNodeGraphProps {
  layers: number[];
  inputLabels?: string[];
  outputLabels?: string[];
  snapshot?: EpochSnapshot | null;
  isTraining: boolean;
  outputProbs?: number[];
  height?: number;
}

export const NeuralNetNodeGraph: React.FC<NeuralNetNodeGraphProps> = React.memo(({
  layers,
  inputLabels = [],
  outputLabels = [],
  snapshot,
  isTraining,
  outputProbs,
  height = 228,
}) => {
  const layerKey = layers.map((n, li) => Math.max(1, Math.min(li === 0 ? 6 : 8, n))).join(',');
  const safeLayers = useMemo(() => layerKey.split(',').map(Number), [layerKey]);
  const W = 444;
  const H = 228;
  const padX = 64;
  const topY = 28;
  const usableH = H - topY - 18;
  const layerStep = safeLayers.length > 1 ? (W - padX * 2) / (safeLayers.length - 1) : 0;

  const nodes = useMemo(
    () =>
      safeLayers.map((count, li) => {
        const x = padX + li * layerStep;
        return Array.from({ length: count }, (_, ni) => {
          const y = count === 1 ? topY + usableH / 2 : topY + (ni / (count - 1)) * usableH;
          const act = snapshot?.activations?.[li]?.[ni] ?? (isTraining ? 0.45 : 0.25);
          return { x, y, act };
        });
      }),
    [safeLayers, layerStep, snapshot?.activations, isTraining, usableH]
  );

  return (
    <div className={`ex-ml-nn-stage ${isTraining ? 'is-training' : ''}`}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={height} role="img" aria-label="Neural network architecture graph">
        {/* Layer Captions */}
        {safeLayers.map((_, li) => {
          const x = padX + li * layerStep;
          const label =
            li === 0
              ? `INPUT (${layers[li]})`
              : li === safeLayers.length - 1
                ? `OUTPUT (${layers[li]})`
                : `DENSE (${layers[li]})`;
          return (
            <text key={`lh-${li}`} x={x} y={13} textAnchor="middle" className="ex-ml-nn-lh">
              {label}
            </text>
          );
        })}

        {/* Weighted Edges */}
        {nodes.slice(0, -1).map((layerA, li) =>
          layerA.flatMap((a, ai) =>
            nodes[li + 1].map((b, bi) => {
              const rawW = snapshot?.weights?.[li]?.[bi]?.[ai];
              const w = Number.isFinite(rawW) ? rawW! : Math.sin((ai + 1) * (bi + 2) * (li + 1.3)) * 0.45;
              const mag = Math.min(1, Math.abs(w));
              const isPos = w >= 0;
              const stroke = isPos
                ? `rgba(216, 169, 123, ${(0.14 + mag * 0.7).toFixed(2)})`
                : `rgba(142, 192, 154, ${(0.14 + mag * 0.7).toFixed(2)})`;
              const pulse = isTraining && mag > 0.32 && (ai + bi) % 2 === 0;
              return (
                <g key={`e-${li}-${ai}-${bi}`}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={stroke}
                    strokeWidth={0.65 + mag * 1.85}
                  />
                  {pulse && (
                    <circle r="2.4" fill={isPos ? '#f3d4b1' : '#b7e3c0'}>
                      <animateMotion
                        dur={`${(1.0 + (bi % 3) * 0.25).toFixed(2)}s`}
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

        {/* Neuron Nodes */}
        {nodes.map((layer, li) =>
          layer.map((n, ni) => {
            const isIn = li === 0;
            const isOut = li === nodes.length - 1;
            const intensity = Math.max(0.16, Math.min(0.92, Math.abs(n.act)));
            const prob = isOut && outputProbs?.[ni] !== undefined ? `${Math.round(outputProbs[ni] * 100)}%` : null;
            const rawInLbl = isIn ? (inputLabels[ni] || `f${ni + 1}`) : null;
            const inLbl = rawInLbl
              ? (rawInLbl.includes('=') ? rawInLbl.split('=').slice(1).join('=') : rawInLbl).slice(0, 11)
              : null;
            const outLbl = isOut ? (outputLabels[ni] || `c${ni}`).slice(0, 7) : null;

            return (
              <g key={`n-${li}-${ni}`}>
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={isOut ? 11.5 : 9.2}
                  className={isIn ? 'ex-ml-nn-in' : isOut ? 'ex-ml-nn-out' : 'ex-ml-nn-h'}
                  fillOpacity={isIn ? 1 : intensity}
                />
                {inLbl && (
                  <text x={n.x - 15} y={n.y + 3} textAnchor="end" className="ex-ml-nn-lbl">
                    {inLbl}
                  </text>
                )}
                {prob && (
                  <text x={n.x} y={n.y + 3} textAnchor="middle" className="ex-ml-nn-prob">
                    {prob}
                  </text>
                )}
                {outLbl && (
                  <text x={n.x + 17} y={n.y + 3} textAnchor="start" className="ex-ml-nn-lbl is-out">
                    {outLbl}
                  </text>
                )}
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
});

NeuralNetNodeGraph.displayName = 'NeuralNetNodeGraph';
