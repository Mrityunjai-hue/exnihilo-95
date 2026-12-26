/**
 * src/components/Studio/ml/class/MlClassTreeHome.tsx — Option 1: Interactive Node Tree Map
 *
 * Glowing left-to-right Bézier taxonomy tree on a calm dot-grid canvas:
 *   Root ("Machine Learning · 102") → 6 Family nodes → Categories → clickable Algorithm leaves.
 * Includes live search highlighting, drag-to-pan, Reset View, and studied progress checkmarks.
 */

'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ALL_ML_CLASS_ALGOS,
  ML_CLASS_TREE,
} from '../../../../engine/ml/class/catalog';

export interface MlClassTreeHomeProps {
  doneIds: Set<string>;
  onSelectAlgo: (id: string, openDocs?: boolean) => void;
}

export const MlClassTreeHome: React.FC<MlClassTreeHomeProps> = ({ doneIds, onSelectAlgo }) => {
  const [activeFam, setActiveFam] = useState('supervised');
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const q = query.trim().toLowerCase();

  const matchingIds = useMemo(() => {
    if (!q) return null;
    const s = new Set<string>();
    for (const a of ALL_ML_CLASS_ALGOS) {
      if (
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        (a.realWorld ?? []).some((r) => r.toLowerCase().includes(q))
      ) {
        s.add(a.id);
      }
    }
    return s;
  }, [q]);

  const matchingFamilies = useMemo(() => {
    if (!matchingIds) return null;
    const fams = new Set<string>();
    for (const a of ALL_ML_CLASS_ALGOS) {
      if (matchingIds.has(a.id)) fams.add(a.family);
    }
    return fams;
  }, [matchingIds]);

  const visibleFam = ML_CLASS_TREE.find((f) => f.id === activeFam) ?? ML_CLASS_TREE[0];

  // Deterministic clean geometry for glowing SVG Bézier wires
  const famYs = [72, 146, 220, 294, 368, 442];
  const rootY = 257;
  const activeFamIdx = ML_CLASS_TREE.indexOf(visibleFam);
  const activeFamY = famYs[Math.max(0, activeFamIdx)];

  const cats = visibleFam.categories;
  const catYs = useMemo(() => {
    const n = cats.length;
    if (n === 1) return [257];
    if (n === 2) return [168, 346];
    if (n === 3) return [106, 257, 408];
    if (n === 4) return [76, 198, 320, 442];
    const step = 416 / Math.max(1, n - 1);
    return cats.map((_, i) => Math.round(52 + i * step));
  }, [cats]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.px + (e.clientX - dragRef.current.x),
      y: dragRef.current.py + (e.clientY - dragRef.current.y),
    });
  };
  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="mlc-nodemap" data-testid="mlc-tree-home">
      {/* Slim Top Control Bar */}
      <div className="mlc-nm-bar">
        <div className="mlc-nm-bar-l">
          <strong>Interactive Algorithm Tree</strong>
          <span>Click any branch to expand · Click any leaf to launch live lab</span>
        </div>
        <div className="mlc-nm-bar-r">
          <input
            type="text"
            className="mlc-search mlc-nm-search"
            placeholder="Search 102 algorithms…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search algorithms"
          />
          <button type="button" className="mlc-ghost-btn" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Tree Map' : 'All 6 Expanded'}
          </button>
          <button type="button" className="mlc-ghost-btn" onClick={() => setPan({ x: 0, y: 0 })}>
            Reset View
          </button>
          <span className="mlc-nm-prog">{doneIds.size}/{ALL_ML_CLASS_ALGOS.length} studied</span>
        </div>
      </div>

      {showAll || (matchingIds && matchingIds.size > 0 && matchingIds.size <= 18) ? (
        <div className="mlc-nm-all">
          {ML_CLASS_TREE.map((fam) => {
            const famCats = fam.categories
              .map((cat) => ({
                ...cat,
                algos: matchingIds ? cat.algos.filter((a) => matchingIds.has(a.id)) : cat.algos,
              }))
              .filter((c) => c.algos.length > 0);
            if (famCats.length === 0) return null;
            return (
              <section key={fam.id} className="mlc-nm-all-fam">
                <div className="mlc-nm-all-head">
                  <h3>{fam.title}</h3>
                  <span>{fam.subtitle}</span>
                </div>
                <div className="mlc-nm-all-cats">
                  {famCats.map((cat) => (
                    <div key={cat.name} className="mlc-nm-all-cat">
                      <div className="mlc-cat-lbl">{cat.name}</div>
                      <div className="mlc-nm-leaf-list">
                        {cat.algos.map((a) => {
                          const dotCls = a.tier === 'Exact TS' ? 'd-exact' : a.tier === 'Edu Core' ? 'd-edu' : 'd-micro';
                          return (
                            <button key={a.id} type="button" className="mlc-nm-leaf-row" onClick={() => onSelectAlgo(a.id, false)}>
                              <span><i className={`mlc-dot ${dotCls}`} /> {doneIds.has(a.id) ? `✓ ${a.name}` : a.name}</span>
                              <em>{a.tier === 'Exact TS' ? 'Exact' : a.tier === 'Edu Core' ? 'Edu' : 'Micro'}</em>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div
          className="mlc-nm-viewport"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <div
            className="mlc-nm-stage"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
          >
            {/* Glowing SVG Bézier Wire Network */}
            <svg className="mlc-nm-wires" viewBox="0 0 1120 520" aria-hidden="true">
              {/* Root -> 6 Families */}
              {ML_CLASS_TREE.map((fam, i) => {
                const isOn = fam.id === visibleFam.id || Boolean(matchingFamilies?.has(fam.id));
                const x1 = 212;
                const x2 = 296;
                const y2 = famYs[i];
                return (
                  <path
                    key={fam.id}
                    d={`M ${x1} ${rootY} C ${x1 + 48} ${rootY}, ${x2 - 48} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={isOn ? 'var(--tm-accent)' : 'var(--tm-line)'}
                    strokeWidth={isOn ? 2.2 : 1.3}
                    strokeOpacity={isOn ? 0.92 : 0.7}
                  />
                );
              })}

              {/* Active Family -> Category Branches */}
              {cats.map((cat, i) => {
                const x1 = 524;
                const x2 = 610;
                const y2 = catYs[i];
                return (
                  <path
                    key={cat.name}
                    d={`M ${x1} ${activeFamY} C ${x1 + 46} ${activeFamY}, ${x2 - 46} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="var(--tm-accent)"
                    strokeWidth="1.9"
                    strokeOpacity="0.72"
                  />
                );
              })}
            </svg>

            {/* Root Node */}
            <div className="mlc-nm-root" style={{ top: rootY - 34 }}>
              <strong>Machine Learning</strong>
              <span>{ALL_ML_CLASS_ALGOS.length} interactive algorithms</span>
            </div>

            {/* 6 Family Pillar Nodes */}
            {ML_CLASS_TREE.map((fam, i) => {
              const count = fam.categories.reduce((s, c) => s + c.algos.length, 0);
              const isActive = fam.id === visibleFam.id;
              const dimmed = matchingFamilies && !matchingFamilies.has(fam.id);
              return (
                <button
                  key={fam.id}
                  type="button"
                  className={`mlc-nm-fam ${isActive ? 'is-active' : ''} ${dimmed ? 'is-dim' : ''}`}
                  style={{ top: famYs[i] - 25 }}
                  onClick={() => setActiveFam(fam.id)}
                >
                  <div>
                    <strong>{fam.title}</strong>
                    <span>{fam.subtitle}</span>
                  </div>
                  <em>{count}</em>
                </button>
              );
            })}

            {/* Active Family Expanded Category + Leaf Nodes */}
            {cats.map((cat, i) => (
              <div
                key={cat.name}
                className="mlc-nm-cat-node"
                style={{ top: catYs[i] }}
              >
                <div className="mlc-nm-cat-head">
                  <strong>{cat.name}</strong>
                  <em>{cat.algos.length}</em>
                </div>
                <div className="mlc-nm-leaves">
                  {cat.algos.map((a) => {
                    const dotCls = a.tier === 'Exact TS' ? 'd-exact' : a.tier === 'Edu Core' ? 'd-edu' : 'd-micro';
                    const isMatch = !matchingIds || matchingIds.has(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className={`mlc-nm-leaf ${!isMatch ? 'is-dim' : ''} ${doneIds.has(a.id) ? 'is-done' : ''}`}
                        onClick={() => onSelectAlgo(a.id, false)}
                        title={a.summary}
                      >
                        <i className={`mlc-dot ${dotCls}`} />
                        <span>{doneIds.has(a.id) ? `✓ ${a.name}` : a.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mlc-nm-legend">
            <span><i className="mlc-dot d-exact" /> Exact TS</span>
            <span><i className="mlc-dot d-edu" /> Edu Core</span>
            <span><i className="mlc-dot d-micro" /> Micro-Scale</span>
            <em>Drag canvas to pan · Click any algorithm leaf to launch its live lab</em>
          </div>
        </div>
      )}
    </div>
  );
};
