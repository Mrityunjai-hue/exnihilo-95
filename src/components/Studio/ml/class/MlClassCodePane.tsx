/**
 * src/components/Studio/ml/class/MlClassCodePane.tsx — Atlas Editorial Syntax-Highlighted Code Strip
 *
 * Clean multi-color syntax tokens (zero stray pill borders!), active-line highlight paired with
 * an inline plain-English callout explaining what just executed, Copy, and runnable .ipynb export.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getRequiredPipPackages } from '../../../../engine/ml/class/code';
import type { MlAlgoSpec } from '../../../../engine/ml/class/types';

const PY_KEYWORDS = new Set([
  'from', 'import', 'for', 'in', 'if', 'else', 'elif', 'return', 'def', 'class',
  'while', 'not', 'and', 'or', 'True', 'False', 'None', 'as', 'with',
]);
const TS_KEYWORDS = new Set([
  'const', 'let', 'var', 'for', 'if', 'else', 'return', 'function', 'new', 'of', 'true', 'false', 'null',
]);

export function renderHighlightedLine(line: string, lang: 'py' | 'ts'): React.ReactNode {
  const commentChar = lang === 'py' ? '#' : '//';
  const cmtIdx = line.indexOf(commentChar);
  const codePart = cmtIdx >= 0 ? line.slice(0, cmtIdx) : line;
  const cmtPart = cmtIdx >= 0 ? line.slice(cmtIdx) : '';
  const kwSet = lang === 'py' ? PY_KEYWORDS : TS_KEYWORDS;

  const tokens = codePart.match(/("[^"]*"|'[^']*'|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b(?=\s*\()|\b[A-Za-z_]\w*\b|\s+|.)/g) ?? [];

  return (
    <>
      {tokens.map((tok, i) => {
        if (/^["'`]/.test(tok)) return <span key={i} className="mlc-tk-str">{tok}</span>;
        if (/^\d/.test(tok)) return <span key={i} className="mlc-tk-num">{tok}</span>;
        if (kwSet.has(tok)) return <span key={i} className="mlc-tk-kw">{tok}</span>;
        if (/^[A-Za-z_]\w*$/.test(tok)) {
          const next = tokens[i + 1] ?? '';
          if (next.trim().startsWith('(') || /^[A-Z][A-Za-z0-9]*$/.test(tok)) {
            return <span key={i} className="mlc-tk-fn">{tok}</span>;
          }
        }
        return <React.Fragment key={i}>{tok}</React.Fragment>;
      })}
      {cmtPart && <span className="mlc-tk-cmt">{cmtPart}</span>}
    </>
  );
}

export function downloadNotebook(spec: MlAlgoSpec) {
  const pipPkgs = getRequiredPipPackages(spec.pythonCode);
  const cells: Array<Record<string, unknown>> = [
    {
      cell_type: 'markdown',
      metadata: {},
      source: [
        `# ${spec.name}\n\n`,
        `${spec.summary}\n\n`,
        `**Formula:** \`${spec.formula}\`  \n`,
        `**Complexity:** \`${spec.complexity}\`  \n`,
        `**Real-world:** ${(spec.realWorld ?? []).join(', ')}\n`,
      ],
    },
  ];
  if (pipPkgs.length > 0) {
    cells.push({
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: [`# Install optional packages needed for this notebook\n`, `!pip install -q ${pipPkgs.join(' ')}`],
    });
  }
  cells.push({
    cell_type: 'code',
    execution_count: null,
    metadata: {},
    outputs: [],
    source: spec.pythonCode.split('\n').map((l, i, arr) => (i < arr.length - 1 ? `${l}\n` : l)),
  });
  const nb = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python' },
    },
    cells,
  };
  const blob = new Blob([JSON.stringify(nb, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${spec.id}.ipynb`;
  a.click();
  URL.revokeObjectURL(url);
}

export interface MlClassCodePaneProps {
  spec: MlAlgoSpec;
  activePyLine: number;
  activeTsLine: number;
  stepNote?: string;
  stepIndex?: number;
  totalSteps?: number;
  metrics?: Record<string, string | number>;
  onNotice?: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

export interface LiveOutputLine {
  label?: string;
  text: string;
}

/**
 * Formats live stdout lines mirroring print()/console.log() statements using the
 * real computed step metrics & note (never hardcoded placeholder numbers).
 */
export function buildLiveCodeOutput(
  code: string,
  metrics: Record<string, string | number> | undefined,
  stepNote: string | undefined,
  stepIndex: number | undefined,
  totalSteps: number | undefined,
  lang: 'py' | 'ts'
): { hasPrint: boolean; lines: LiveOutputLine[] } {
  const printRe = lang === 'py' ? /\bprint\s*\(/ : /\bconsole\.log\s*\(/;
  const hasPrint = printRe.test(code);
  const entries = Object.entries(metrics ?? {});
  const lines: LiveOutputLine[] = [];

  if (entries.length > 0) {
    // Emit live metric readout directly from the computed step snapshot
    for (let i = 0; i < entries.length; i += 2) {
      const pair = entries.slice(i, i + 2).map(([k, v]) => `${k}: ${String(v)}`).join('  |  ');
      lines.push({ text: pair });
    }
  }
  if (stepNote) {
    const tag = stepIndex !== undefined && totalSteps !== undefined
      ? `[${stepIndex + 1}/${totalSteps}]`
      : '[step]';
    lines.push({ label: tag, text: stepNote });
  }
  return { hasPrint, lines };
}

const NON_EXEC_PY = /^(?:import\s+|from\s+\S+\s+import\s+|#|class\s+|def\s+|[\])},]+\s*$)/;
const NON_EXEC_TS = /^(?:import\s+|export\s+|\/\/|\/\*|\*|[\])},;]+\s*$)/;
const SETUP_PY_RE = /(?:torch\.manual_seed|np\.random|default_rng|make_(?:moons|blobs|regression|classification|circles)|load_(?:iris|digits)|np\.linspace|StandardScaler\(\)\.fit_transform|TransactionEncoder|^\s*(?:rng|seed|baskets|tokens|edges|feats|history|PITS|WALLS|WINS|adj|vocab_size|clip_eps|T,\s*D|B,\s*P,\s*D)\s*=|^\s*A\s*=\s*np\.array|^\s*img\[|^\s*\[.*\]\s*,?\s*$|^\s*return\b)/;
const CORE_PY_RE = /(?:(?:model|clf|reg|est|km|gmm|db|opt|iso|oc|lof|ica|nmf|pca|svd|tsne|umap|net|mlp)\w*\.fit(?:_transform|_predict)?\s*\(|(?:apriori|fpgrowth|association_rules)\s*\(|np\.clip\(|Q\[[^\]]+\]\s*(?:\+?=|-=)|\.backward\s*\(|opt(?:_[a-z])?\.step\s*\(|^\s*(?:for\s+(?:epoch|ep|step|round|episode|it|_)\b|while\s+)|criterion\(|loss\s*=|F\.cross_entropy|F\.softmax\(|softmax\(|np\.linalg)/i;
const CORE_PY_FALLBACK_RE = /(?:\.(?:fit|fit_transform|fit_predict|predict|transform|score)\s*\(|FastICA|NMF|PCA|TSNE|UMAP|IsolationForest|OneClassSVM|LocalOutlierFactor|KMeans|DBSCAN|GaussianMixture|SpectralClustering|@|dot\(|matmul|mean_squared_error|accuracy_score|silhouette_score|kl_div)/i;
const CORE_TS_RE = /(?:fit|step|update|softmax|grad|loss|Q\[|centroids|medoids|alpha|return|const\s+\w+\s*=)/i;

// Redirect legacy hardcoded line numbers off imports, blanks, comments, seeds, and dataset setup onto the real execution line.
export function resolveActiveCodeLine(lines: string[], rawLine: number, lang: 'py' | 'ts'): number {
  if (lines.length === 0) return 1;
  const clamped = Math.max(1, Math.min(lines.length, rawLine));
  const nonExecRe = lang === 'py' ? NON_EXEC_PY : NON_EXEC_TS;
  const isExec = (ln: number) => {
    const t = (lines[ln - 1] ?? '').trim();
    return t.length > 0 && !nonExecRe.test(t);
  };
  if (lang === 'py') {
    const rawTrim = (lines[clamped - 1] ?? '').trim();
    const isSetup = !rawTrim || nonExecRe.test(rawTrim) || SETUP_PY_RE.test(rawTrim);
    if (!isSetup && (CORE_PY_RE.test(rawTrim) || CORE_PY_FALLBACK_RE.test(rawTrim))) return clamped;
    const coreIdx = lines.findIndex((l, i) => isExec(i + 1) && !SETUP_PY_RE.test(l.trim()) && CORE_PY_RE.test(l));
    if (coreIdx >= 0) return coreIdx + 1;
    const fbIdx = lines.findIndex((l, i) => isExec(i + 1) && !SETUP_PY_RE.test(l.trim()) && CORE_PY_FALLBACK_RE.test(l));
    if (fbIdx >= 0) return fbIdx + 1;
    if (!isSetup) return clamped;
    for (let i = clamped; i <= lines.length; i++) {
      if (isExec(i) && !SETUP_PY_RE.test(lines[i - 1].trim())) return i;
    }
    return clamped;
  }
  if (isExec(clamped)) return clamped;
  const tsCore = lines.findIndex((l, i) => isExec(i + 1) && CORE_TS_RE.test(l));
  if (tsCore >= 0) return tsCore + 1;
  for (let i = lines.length; i >= 1; i--) {
    if (isExec(i)) return i;
  }
  return clamped;
}

export const MlClassCodePane: React.FC<MlClassCodePaneProps> = ({
  spec,
  activePyLine,
  activeTsLine,
  stepNote,
  stepIndex,
  totalSteps,
  metrics,
  onNotice,
}) => {
  const [lang, setLang] = useState<'py' | 'ts'>('py');
  const [outOpen, setOutOpen] = useState(true);
  const activeRowRef = useRef<HTMLDivElement>(null);
  const code = lang === 'py' ? spec.pythonCode : spec.tsCode;
  const activeLine = lang === 'py' ? activePyLine : activeTsLine;
  const lines = code.split('\n');
  const clampedLine = resolveActiveCodeLine(lines, activeLine, lang);
  const output = buildLiveCodeOutput(code, metrics, stepNote, stepIndex, totalSteps, lang);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView?.({ block: 'center' });
  }, [spec.id, lang, clampedLine]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onNotice?.(`Copied ${lang === 'py' ? 'Python' : 'TypeScript'} snippet`, 'success');
    } catch {
      onNotice?.('Clipboard unavailable', 'danger');
    }
  };

  const handleCopyOutput = async () => {
    const txt = output.lines.map((l) => (l.label ? `${l.label} ${l.text}` : l.text)).join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      onNotice?.('Copied live output', 'success');
    } catch {
      onNotice?.('Clipboard unavailable', 'danger');
    }
  };

  return (
    <section className="mlc-code-strip">
      <div className="mlc-code-head">
        <span className="mlc-section-lbl">Live Code Strip</span>
        <div className="mlc-code-actions">
          <div className="mlc-seg">
            <button type="button" className={lang === 'py' ? 'is-on' : ''} onClick={() => setLang('py')}>Python</button>
            <button type="button" className={lang === 'ts' ? 'is-on' : ''} onClick={() => setLang('ts')}>TS</button>
          </div>
          <button type="button" className="mlc-ghost-btn" onClick={handleCopy}>Copy</button>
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
      <div className="mlc-code-body">
        {lines.map((line, i) => {
          const ln = i + 1;
          const hit = ln === clampedLine;
          return (
            <div key={ln} ref={hit ? activeRowRef : undefined} className={`mlc-code-line ${hit ? 'is-active' : ''}`}>
              <span className="mlc-code-ln">{ln}</span>
              <span className="mlc-code-src">{line ? renderHighlightedLine(line, lang) : ' '}</span>
              {hit && stepNote && (
                <span className="mlc-code-callout" title={stepNote}>— {stepNote}</span>
              )}
            </div>
          );
        })}
      </div>
      {output.lines.length > 0 && (
        <div className="mlc-output-panel" data-testid="mlc-output-panel">
          <div className="mlc-output-head">
            <button
              type="button"
              className="mlc-output-toggle"
              onClick={() => setOutOpen((v) => !v)}
              aria-expanded={outOpen}
            >
              <span className="mlc-out-dot" aria-hidden="true" />
              <span>{output.hasPrint ? 'Live Output' : 'Step Console'}</span>
              <span className="mlc-out-meta">
                {stepIndex !== undefined && totalSteps !== undefined ? `Step ${stepIndex + 1}/${totalSteps}` : 'Live'}
                {' · '}local engine
              </span>
              <span className="mlc-out-caret">{outOpen ? '▾' : '▸'}</span>
            </button>
            <button type="button" className="mlc-out-copy" onClick={handleCopyOutput}>
              Copy
            </button>
          </div>
          {outOpen && (
            <div className="mlc-output-body" role="log" aria-live="polite">
              {output.lines.map((l, idx) => (
                <div key={idx} className="mlc-out-line">
                  <span className="mlc-out-prompt" aria-hidden="true">{l.label ?? '>'}</span>
                  <span>{l.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
