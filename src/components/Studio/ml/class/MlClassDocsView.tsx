/**
 * src/components/Studio/ml/class/MlClassDocsView.tsx — Premium 3-Zone Python-Style Student Docs
 *
 * Calm docs.python.org × Stripe Docs × Distill.pub layout covering ALL 102 algorithms:
 *   Left (240px):   Full 6-family searchable Curriculum Browser (jump directly between docs!)
 *   Center (740px): Airy, readable editorial column with 10 real plain-English sections:
 *                   Simple Summary · Everyday Analogy · Signature · Step-by-Step Story ·
 *                   How to Read the Graph · Mini Worked Example · Formula & Symbol Decoder ·
 *                   Parameters Table (Too Low / Too High) · Metrics Guide ·
 *                   When to Use / Avoid / Real-World / Common Mistakes · Code · See Also · Prev/Next
 *   Right (190px):  Sticky "On This Page" TOC + Quick Facts card
 */

'use client';

import React, { useMemo, useState } from 'react';
import {
  ALL_ML_CLASS_ALGOS,
  ML_CLASS_TREE,
} from '../../../../engine/ml/class/catalog';
import { METRIC_GUIDE, getAlgoDoc } from '../../../../engine/ml/class/docs';
import type { MlAlgoSpec, MlStepSnapshot } from '../../../../engine/ml/class/types';
import { downloadNotebook, renderHighlightedLine } from './MlClassCodePane';

function buildModuleSignature(spec: MlAlgoSpec): string {
  const fam = spec.family.replace(/_/g, '.');
  const clsName = spec.name.replace(/[^A-Za-z0-9]+/g, '');
  const args = spec.params
    .slice(0, 4)
    .map((p) => `${p.key}=${p.defaultVal}`)
    .join(', ');
  return `exnihilo.ml.${fam}.${clsName}(${args})`;
}

export interface MlClassDocsViewProps {
  spec: MlAlgoSpec;
  steps: MlStepSnapshot[];
  onSelectAlgo: (id: string) => void;
  onBackToLab: () => void;
  onNotice?: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

export const MlClassDocsView: React.FC<MlClassDocsViewProps> = ({
  spec,
  steps,
  onSelectAlgo,
  onBackToLab,
  onNotice,
}) => {
  const [lang, setLang] = useState<'py' | 'ts'>('py');
  const [search, setSearch] = useState('');
  const [openFams, setOpenFams] = useState<Set<string>>(() => new Set([spec.family]));

  const doc = useMemo(() => getAlgoDoc(spec.id), [spec.id]);
  const famTitle = useMemo(
    () => ML_CLASS_TREE.find((f) => f.id === spec.family)?.title ?? spec.family,
    [spec.family]
  );

  const curIdx = ALL_ML_CLASS_ALGOS.findIndex((a) => a.id === spec.id);
  const prevAlgo = curIdx > 0 ? ALL_ML_CLASS_ALGOS[curIdx - 1] : null;
  const nextAlgo = curIdx >= 0 && curIdx < ALL_ML_CLASS_ALGOS.length - 1 ? ALL_ML_CLASS_ALGOS[curIdx + 1] : null;

  const signature = useMemo(() => buildModuleSignature(spec), [spec]);
  const metricKeys = useMemo(() => Object.keys(steps[steps.length - 1]?.metrics ?? {}).slice(0, 4), [steps]);

  const q = search.trim().toLowerCase();
  const filteredTree = useMemo(() => {
    if (!q) return ML_CLASS_TREE;
    return ML_CLASS_TREE.map((fam) => ({
      ...fam,
      categories: fam.categories
        .map((cat) => ({
          ...cat,
          algos: cat.algos.filter(
            (a) =>
              a.name.toLowerCase().includes(q) ||
              a.category.toLowerCase().includes(q) ||
              (a.realWorld ?? []).some((rw) => rw.toLowerCase().includes(q))
          ),
        }))
        .filter((cat) => cat.algos.length > 0),
    })).filter((fam) => fam.categories.length > 0);
  }, [q]);

  const selectAndScrollTop = (id: string) => {
    onSelectAlgo(id);
    const nextSpec = ALL_ML_CLASS_ALGOS.find((a) => a.id === id);
    if (nextSpec) setOpenFams((prev) => new Set(prev).add(nextSpec.family));
    document.getElementById('mlc-docs-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const code = lang === 'py' ? spec.pythonCode : spec.tsCode;
  const codeLines = code.split('\n');

  return (
    <div className="mlc-docs-3">
      {/* ZONE 1: Left 6-Family Searchable Docs Browser */}
      <aside className="mlc-docs-nav">
        <button type="button" className="mlc-docs-back" onClick={onBackToLab}>
          ← Back to Live Lab
        </button>
        <input
          type="text"
          className="mlc-search"
          placeholder="Browse 102 docs…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Browse all algorithm docs"
        />
        <div className="mlc-docs-nav-scroll">
          {filteredTree.map((fam) => {
            const isOpen = q.length > 0 || openFams.has(fam.id);
            return (
              <div key={fam.id} className="mlc-fam">
                <button
                  type="button"
                  className="mlc-fam-btn"
                  onClick={() =>
                    setOpenFams((prev) => {
                      const next = new Set(prev);
                      if (next.has(fam.id)) next.delete(fam.id);
                      else next.add(fam.id);
                      return next;
                    })
                  }
                >
                  <span>{fam.title}</span>
                  <span className="mlc-caret">{isOpen ? '⌄' : '›'}</span>
                </button>
                {isOpen && fam.categories.map((cat) => (
                  <div key={cat.name} className="mlc-cat">
                    <div className="mlc-cat-lbl">{cat.name}</div>
                    {cat.algos.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        className={`mlc-algo-item ${a.id === spec.id ? 'is-active' : ''}`}
                        onClick={() => selectAndScrollTop(a.id)}
                      >
                        <span className="mlc-algo-label">{a.name}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </aside>

      {/* ZONE 2: Centered Calm Editorial Reading Column */}
      <main id="mlc-docs-scroll" className="mlc-docs-main">
        <article className="mlc-docs-col">
          <div className="mlc-docs-crumb">
            <span>ML Class Docs</span><span>»</span>
            <span>{famTitle.replace(/^\d+\.\s*/, '')}</span><span>»</span>
            <span>{spec.category}</span><span>»</span>
            <strong>{spec.name}</strong>
          </div>

          <header id="doc-overview" className="mlc-docs-header">
            <h1>{spec.name}</h1>
            <p className="mlc-docs-lead">{doc?.plainSummary ?? spec.summary}</p>

            <div className="mlc-docs-sig">
              <span className="mlc-docs-sig-kw">class</span>
              <span className="mlc-docs-sig-text">{signature}</span>
              <button
                type="button"
                className="mlc-ghost-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(signature);
                    onNotice?.('Copied signature', 'success');
                  } catch {
                    onNotice?.('Clipboard unavailable', 'danger');
                  }
                }}
              >
                Copy
              </button>
            </div>

            {doc?.analogy && (
              <div className="mlc-docs-callout is-analogy">
                <div className="mlc-docs-callout-lbl">Everyday Analogy</div>
                <p>{doc.analogy}</p>
              </div>
            )}
          </header>

          {doc && (
            <section id="doc-how" className="mlc-docs-sec">
              <h2>How It Works (Step by Step)</h2>
              <ol className="mlc-docs-steps">
                {doc.storySteps.map((st, i) => (
                  <li key={i}>{st}</li>
                ))}
              </ol>
            </section>
          )}

          {doc?.howToReadGraph && (
            <section id="doc-graph" className="mlc-docs-sec">
              <h2>How to Read the Interactive Graph</h2>
              <p className="mlc-docs-p">{doc.howToReadGraph}</p>
              <button type="button" className="mlc-inline-link" onClick={onBackToLab}>
                Open {spec.name} in the Interactive Lab →
              </button>
            </section>
          )}

          {doc?.workedExample && (
            <section id="doc-example" className="mlc-docs-sec">
              <h2>Mini Worked Example</h2>
              <div className="mlc-docs-worked">
                <div className="mlc-docs-worked-title">{doc.workedExample.title}</div>
                <div className="mlc-docs-worked-lines">
                  {doc.workedExample.lines.map((ln, i) => (
                    <div key={i}>{ln}</div>
                  ))}
                </div>
                <div className="mlc-docs-worked-takeaway">
                  <strong>Takeaway:</strong> {doc.workedExample.takeaway}
                </div>
              </div>
            </section>
          )}

          <section id="doc-formula" className="mlc-docs-sec">
            <h2>Formula &amp; What Each Symbol Means</h2>
            <div className="mlc-docs-formula-expr-wrap">
              <div className="mlc-docs-formula-expr">{spec.formula}</div>
              <div className="mlc-docs-formula-sub">Complexity: <b>{spec.complexity}</b> · Engine: <b>{spec.tier}</b></div>
            </div>
            {doc && doc.formulaSymbols.length > 0 && (
              <div className="mlc-docs-table-wrap">
                <table className="mlc-docs-table">
                  <thead>
                    <tr>
                      <th style={{ width: 140 }}>Symbol</th>
                      <th>Plain-English Meaning</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.formulaSymbols.map((fs, i) => (
                      <tr key={i}>
                        <td className="mlc-docs-param-name">{fs.sym}</td>
                        <td>{fs.meaning}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section id="doc-params" className="mlc-docs-sec">
            <h2>Parameters Reference</h2>
            {spec.params.length === 0 ? (
              <p className="mlc-docs-p">This demo runs with clean fixed educational defaults. Check the code section below to customize hyperparameters in Python.</p>
            ) : (
              <div className="mlc-docs-table-wrap">
                <table className="mlc-docs-table">
                  <thead>
                    <tr>
                      <th>Parameter</th>
                      <th>Default</th>
                      <th>If Too Low</th>
                      <th>If Too High</th>
                    </tr>
                  </thead>
                  <tbody>
                    {spec.params.map((pm) => {
                      const eff = doc?.paramEffects?.[pm.key];
                      return (
                        <tr key={pm.key}>
                          <td>
                            <div className="mlc-docs-param-name">{pm.key}</div>
                            <small className="mlc-docs-sub">{pm.tip}</small>
                          </td>
                          <td className="mlc-docs-mono">{pm.defaultVal}</td>
                          <td>{eff?.low ?? 'Stronger smoothing / simpler fit.'}</td>
                          <td>{eff?.high ?? 'Tighter fit / watch for overfitting.'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section id="doc-metrics" className="mlc-docs-sec">
            <h2>Metrics Explained (What Counts as Good?)</h2>
            <div className="mlc-docs-table-wrap">
              <table className="mlc-docs-table">
                <thead>
                  <tr>
                    <th style={{ width: 120 }}>Metric</th>
                    <th>What It Measures</th>
                    <th>Good vs. Weak</th>
                  </tr>
                </thead>
                <tbody>
                  {metricKeys.map((k) => {
                    const mg = METRIC_GUIDE[k];
                    return (
                      <tr key={k}>
                        <td className="mlc-docs-param-name">{k}</td>
                        <td>{mg?.what ?? `Live computed ${k} value updated every step.`}</td>
                        <td>{mg?.good ?? 'Compare trend direction as parameters change.'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section id="doc-use" className="mlc-docs-sec">
            <h2>When to Use, Avoid &amp; Real-World Scenarios</h2>
            <div className="mlc-docs-tri">
              <div>
                <h3>Best When</h3>
                <ul className="mlc-docs-ul is-ok">{spec.whenToUse.map((u, i) => <li key={i}>{u}</li>)}</ul>
              </div>
              <div>
                <h3>Avoid When</h3>
                <ul className="mlc-docs-ul is-warn">{spec.avoidWhen.map((u, i) => <li key={i}>{u}</li>)}</ul>
              </div>
              <div>
                <h3>Real-World Uses</h3>
                <ul className="mlc-docs-ul is-rw">{(spec.realWorld ?? []).map((u, i) => <li key={i}>{u}</li>)}</ul>
              </div>
            </div>

            {doc && doc.mistakes.length > 0 && (
              <div className="mlc-docs-callout is-mistake" style={{ marginTop: 18 }}>
                <div className="mlc-docs-callout-lbl">Common Beginner Mistakes</div>
                <ul className="mlc-docs-ul is-warn">
                  {doc.mistakes.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </div>
            )}
          </section>

          <section id="doc-code" className="mlc-docs-sec">
            <div className="mlc-docs-code-head">
              <h2 style={{ margin: 0, borderBottom: 0, paddingBottom: 0 }}>Complete Runnable Example</h2>
              <div className="mlc-code-actions">
                <div className="mlc-seg">
                  <button type="button" className={lang === 'py' ? 'is-on' : ''} onClick={() => setLang('py')}>Python</button>
                  <button type="button" className={lang === 'ts' ? 'is-on' : ''} onClick={() => setLang('ts')}>TypeScript</button>
                </div>
                <button
                  type="button"
                  className="mlc-ghost-btn"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(code);
                      onNotice?.(`Copied ${lang === 'py' ? 'Python' : 'TypeScript'} example`, 'success');
                    } catch {
                      onNotice?.('Clipboard unavailable', 'danger');
                    }
                  }}
                >
                  Copy
                </button>
                <button
                  type="button"
                  className="mlc-ghost-btn"
                  onClick={() => {
                    downloadNotebook(spec);
                    onNotice?.(`Exported ${spec.id}.ipynb`, 'success');
                  }}
                >
                  Export .ipynb
                </button>
              </div>
            </div>
            <div className="mlc-docs-code-box">
              {codeLines.map((line, i) => (
                <div key={i} className="mlc-code-line">
                  <span className="mlc-code-ln">{i + 1}</span>
                  <span className="mlc-code-src">{line ? renderHighlightedLine(line, lang) : ' '}</span>
                </div>
              ))}
            </div>
          </section>

          {spec.compareWith.length > 0 && (
            <section id="doc-also" className="mlc-docs-sec">
              <h2>See Also</h2>
              <div className="mlc-docs-also-grid">
                {spec.compareWith.map((cid) => {
                  const target = ALL_ML_CLASS_ALGOS.find((a) => a.id === cid);
                  if (!target) return null;
                  return (
                    <button key={cid} type="button" className="mlc-docs-also-card" onClick={() => selectAndScrollTop(cid)}>
                      <strong>{target.name}</strong>
                      <span>{target.category} · {target.tier}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <footer className="mlc-docs-pager">
            <div>
              {prevAlgo && (
                <button type="button" className="mlc-ghost-btn" onClick={() => selectAndScrollTop(prevAlgo.id)}>
                  « {prevAlgo.name}
                </button>
              )}
            </div>
            <div>
              {nextAlgo && (
                <button type="button" className="mlc-ghost-btn" onClick={() => selectAndScrollTop(nextAlgo.id)}>
                  {nextAlgo.name} »
                </button>
              )}
            </div>
          </footer>
        </article>
      </main>

      {/* ZONE 3: Sticky Right "On This Page" TOC + Quick Facts */}
      <aside className="mlc-docs-toc-rail">
        <div className="mlc-section-lbl">On This Page</div>
        <nav className="mlc-docs-toc" aria-label="On this page">
          <button type="button" onClick={() => scrollTo('doc-overview')}>Overview &amp; Analogy</button>
          <button type="button" onClick={() => scrollTo('doc-how')}>How It Works</button>
          <button type="button" onClick={() => scrollTo('doc-graph')}>Reading the Graph</button>
          <button type="button" onClick={() => scrollTo('doc-example')}>Worked Example</button>
          <button type="button" onClick={() => scrollTo('doc-formula')}>Formula &amp; Symbols</button>
          <button type="button" onClick={() => scrollTo('doc-params')}>Parameters</button>
          <button type="button" onClick={() => scrollTo('doc-metrics')}>Metrics Guide</button>
          <button type="button" onClick={() => scrollTo('doc-use')}>Uses &amp; Mistakes</button>
          <button type="button" onClick={() => scrollTo('doc-code')}>Runnable Code</button>
          <button type="button" onClick={() => scrollTo('doc-also')}>See Also</button>
        </nav>
        <div className="mlc-docs-facts">
          <div><span>Needs Labels</span><b>{doc?.needsLabels ?? 'Yes'}</b></div>
          <div><span>Family</span><b>{famTitle.replace(/^\d+\.\s*/, '')}</b></div>
          <div><span>Tier</span><b>{spec.tier}</b></div>
          <div><span>Speed</span><b>{spec.complexity}</b></div>
        </div>
      </aside>
    </div>
  );
};
