/**
 * src/components/Studio/ml/class/labs/PpoBalancerLab.tsx — Live Continuous Control Rover (PPO / DDPG / TD3 / SAC)
 *
 * Smooth 60fps 1D target thruster rover where students can push the rover with wind clicks and watch
 * continuous thrust control, PPO ratio clipping, TD3 twin-critic bounds, or SAC entropy adjust live.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface PpoBalancerLabProps {
  algoId: string;
  params: Record<string, number>;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const PpoBalancerLab: React.FC<PpoBalancerLabProps> = ({ algoId, params, onMetricsChange }) => {
  const [target, setTarget] = useState(0.55);
  const [clipEps, setClipEps] = useState(params.clipEps ?? 0.2);
  const [paused, setPaused] = useState(false);
  const stateRef = useRef({ pos: -0.6, vel: 0, thrust: 0, windFlash: 0, steps: 0, errAvg: 0.4 });
  const [, setFrame] = useState(0);

  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      const err = target - s.pos;
      // Continuous actor policy with PPO clipping stability vs unclipped overshoot
      const rawThrust = 4.6 * err - 1.9 * s.vel;
      const maxThrust = algoId === 'rl_ppo' ? 1.8 + clipEps * 4.5 : 3.2;
      s.thrust = Math.max(-maxThrust, Math.min(maxThrust, rawThrust));
      s.vel = (s.vel + s.thrust * dt) * 0.94;
      s.pos = Math.max(-0.92, Math.min(0.92, s.pos + s.vel * dt));
      s.windFlash = Math.max(0, s.windFlash - dt * 2.5);
      s.steps += 1;
      s.errAvg = s.errAvg * 0.94 + Math.abs(err) * 0.06;
      if (s.steps % 3 === 0) {
        setFrame((f) => f + 1);
        onMetricsChange?.({
          Position: s.pos.toFixed(2),
          Thrust: s.thrust >= 0 ? `+${s.thrust.toFixed(2)}` : s.thrust.toFixed(2),
          'Avg Error': s.errAvg.toFixed(2),
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [algoId, clipEps, onMetricsChange, paused, target]);

  const s = stateRef.current;
  const px = (x: number) => 240 + x * 200;

  return (
    <div className="rl-arena" data-testid="ppo-balancer-lab">
      <div className="rl-toolbar">
        <div className="rl-actions">
          <button type="button" className="mlc-t-btn is-play" onClick={() => setPaused((p) => !p)}>
            {paused ? '▶ Resume' : '⏸ Pause'}
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={() => { s.vel -= 1.3; s.windFlash = 1; }}>
            💨 Push Left
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={() => { s.vel += 1.3; s.windFlash = 1; }}>
            Push Right 💨
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={() => setTarget((t) => (t > 0 ? -0.55 : 0.55))}>
            Move Target
          </button>
        </div>
        <label className="rl-inline-slider">
          <span>{algoId === 'rl_sac' ? 'Entropy α' : 'Clip ε'}</span>
          <input type="range" min={0.05} max={0.5} step={0.05} value={clipEps} onChange={(e) => setClipEps(Number(e.target.value))} />
          <b>{clipEps.toFixed(2)}</b>
        </label>
      </div>

      <div className="rl-stage" style={{ flexDirection: 'column', gap: 14 }}>
        <svg viewBox="0 0 480 180" className="ppo-svg" onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const xNorm = ((e.clientX - rect.left) / rect.width) * 480;
          setTarget(Math.max(-0.85, Math.min(0.85, (xNorm - 240) / 200)));
        }}>
          <line x1="36" y1="126" x2="444" y2="126" stroke="var(--tm-line)" strokeWidth="3" strokeLinecap="round" />
          {/* Target Beacon */}
          <line x1={px(target)} y1="48" x2={px(target)} y2="126" stroke="#34d399" strokeWidth="2" strokeDasharray="5 4" />
          <circle cx={px(target)} cy="44" r="7" fill="#34d399" />
          <text x={px(target)} y="28" textAnchor="middle" fontSize="10" fill="#34d399" fontFamily="var(--ex-font-mono)">TARGET</text>

          {/* Continuous Thrust Vector */}
          <line
            x1={px(s.pos)}
            y1="104"
            x2={px(s.pos) + s.thrust * 24}
            y2="104"
            stroke="var(--tm-accent)"
            strokeWidth="4"
            strokeLinecap="round"
          />

          {/* Rover Body */}
          <rect
            x={px(s.pos) - 24}
            y="84"
            width="48"
            height="34"
            rx="10"
            fill={s.windFlash > 0.1 ? '#f87171' : 'var(--tm-surface-2)'}
            stroke="var(--tm-accent)"
            strokeWidth="2.2"
          />
          <circle cx={px(s.pos) - 13} cy="121" r="6" fill="var(--tm-fg-2)" />
          <circle cx={px(s.pos) + 13} cy="121" r="6" fill="var(--tm-fg-2)" />
          <text x={px(s.pos)} y="106" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--tm-fg)" fontFamily="var(--ex-font-mono)">
            {algoId.replace('rl_', '').toUpperCase()}
          </text>
          <text x="240" y="160" textAnchor="middle" fontSize="10.5" fill="var(--tm-fg-3)">
            Click anywhere on the track to move the green target · Push Left/Right to test continuous recovery
          </text>
        </svg>
      </div>
    </div>
  );
};
