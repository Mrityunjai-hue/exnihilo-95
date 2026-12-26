/**
 * src/components/Studio/ml/class/labs/MarketBasketLab.tsx — Editable Shopping Baskets (Apriori / FP-Growth / Eclat)
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';

const ITEMS = ['Bread', 'Milk', 'Butter', 'Eggs', 'Diapers', 'Beer', 'Coffee'];
const INIT_BASKETS: string[][] = [
  ['Bread', 'Milk', 'Butter'],
  ['Bread', 'Milk', 'Eggs'],
  ['Milk', 'Diapers', 'Beer'],
  ['Bread', 'Milk', 'Diapers', 'Beer'],
  ['Bread', 'Butter', 'Coffee'],
  ['Bread', 'Milk', 'Coffee'],
  ['Diapers', 'Beer'],
  ['Bread', 'Milk', 'Butter', 'Eggs'],
];

export interface MarketBasketLabProps {
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const MarketBasketLab: React.FC<MarketBasketLabProps> = ({ onMetricsChange }) => {
  const [baskets, setBaskets] = useState<string[][]>(INIT_BASKETS);
  const [minSup, setMinSup] = useState(0.3);
  const [minConf, setMinConf] = useState(0.5);

  const rules = useMemo(() => {
    const N = Math.max(1, baskets.length);
    const supOf = (a: string, b?: string) =>
      baskets.filter((bs) => bs.includes(a) && (!b || bs.includes(b))).length / N;
    const out: Array<{ lhs: string; rhs: string; sup: number; conf: number; lift: number }> = [];
    for (let i = 0; i < ITEMS.length; i++) {
      for (let j = i + 1; j < ITEMS.length; j++) {
        const A = ITEMS[i], B = ITEMS[j];
        const sAB = supOf(A, B);
        if (sAB < minSup) continue;
        const sA = supOf(A), sB = supOf(B);
        if (sA > 0 && sAB / sA >= minConf) out.push({ lhs: A, rhs: B, sup: sAB, conf: sAB / sA, lift: (sAB / sA) / Math.max(0.01, sB) });
        if (sB > 0 && sAB / sB >= minConf) out.push({ lhs: B, rhs: A, sup: sAB, conf: sAB / sB, lift: (sAB / sB) / Math.max(0.01, sA) });
      }
    }
    return out.sort((a, b) => b.lift - a.lift);
  }, [baskets, minConf, minSup]);

  useEffect(() => {
    const avgItems = baskets.reduce((s, b) => s + b.length, 0) / Math.max(1, baskets.length);
    const topConf = rules.length > 0 ? `${Math.round(Math.max(...rules.map((r) => r.conf)) * 100)}%` : '—';
    onMetricsChange?.({
      Baskets: baskets.length,
      Rules: rules.length,
      'Top Lift': rules[0] ? rules[0].lift.toFixed(2) : '—',
      'Max Conf': topConf,
      'Avg Size': avgItems.toFixed(1),
      'Min Sup': `${Math.round(minSup * 100)}%`,
    });
  }, [baskets, minSup, onMetricsChange, rules]);

  const toggleItem = (bi: number, item: string) => {
    setBaskets((prev) => prev.map((b, i) => (i !== bi ? b : b.includes(item) ? b.filter((x) => x !== item) : [...b, item])));
  };

  return (
    <div className="rl-arena" data-testid="market-basket-lab">
      <div className="rl-toolbar">
        <div className="rl-actions">
          <label className="rl-inline-slider">
            <span>Min Sup</span>
            <input type="range" min={0.15} max={0.75} step={0.05} value={minSup} onChange={(e) => setMinSup(Number(e.target.value))} />
            <b>{Math.round(minSup * 100)}%</b>
          </label>
          <label className="rl-inline-slider">
            <span>Min Conf</span>
            <input type="range" min={0.25} max={0.95} step={0.05} value={minConf} onChange={(e) => setMinConf(Number(e.target.value))} />
            <b>{Math.round(minConf * 100)}%</b>
          </label>
        </div>
        <button type="button" className="mlc-ghost-btn" onClick={() => setBaskets((prev) => [...prev, ['Bread', 'Milk']])}>+ Add Basket</button>
      </div>
      <div className="rl-stage" style={{ flexDirection: 'column', gap: 12 }}>
        <div className="basket-list">
          {baskets.map((b, bi) => (
            <div key={bi} className="basket-row">
              <em>T{bi + 1}</em>
              <div className="basket-chips">
                {ITEMS.map((it) => (
                  <button key={it} type="button" className={`basket-chip ${b.includes(it) ? 'is-in' : ''}`} onClick={() => toggleItem(bi, it)}>
                    {it}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="basket-rules">
          {rules.length === 0 ? (
            <span style={{ fontSize: 12, color: 'var(--tm-fg-3)' }}>No rules match thresholds — lower Min Sup or click items into baskets above!</span>
          ) : (
            rules.slice(0, 6).map((r, i) => (
              <div key={i} className="basket-rule">
                <b>{r.lhs} → {r.rhs}</b>
                <span>sup {Math.round(r.sup * 100)}% · conf {Math.round(r.conf * 100)}% · lift {r.lift.toFixed(2)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
