/**
 * OcrExtractPanel.tsx — Local OCR / Document Extract → SQLite (Tesseract.js v5 CDN WASM)
 *
 * Strictly reuses existing CV Lab / Teachable Machine classes and Under the hood layout.
 * Zero fake text: errors surface transparently when offline or unreadable.
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  buildOcrSqliteSql,
  parseOcrLinesToTable,
  runLocalOcr,
  type OcrExtractResult,
  type OcrLang,
} from '../../../engine/ml/cv/ocrEngine';
import { sqlWorkerClient } from '../../../engine/worker/SQLWorkerClient';
import { InlineWebcamSnap } from './InlineWebcamSnap';
import { DonutGauge, SmoothAreaChart } from './HoodCharts';
import { emitCdoEvent } from '../../../engine/cdo/cdoBus';

function makeSampleReceiptDataUrl(): string {
  const cv = document.createElement('canvas');
  cv.width = 520;
  cv.height = 420;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 520, 420);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('EXNIHILO ROASTERS', 42, 54);
  ctx.font = '18px monospace';
  ctx.fillText('-------------------------', 42, 86);
  const rows = [
    ['Espresso Double', '$4.50'],
    ['Almond Croissant', '$5.25'],
    ['Oat Flat White', '$5.75'],
    ['Matcha Cookie', '$3.50'],
    ['Subtotal', '$19.00'],
    ['Tax', '$1.52'],
    ['Total', '$20.52'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 126 + i * 38;
    if (i === rows.length - 1) ctx.font = 'bold 19px monospace';
    else ctx.font = '18px monospace';
    ctx.fillText(k, 42, y);
    ctx.fillText(v, 360, y);
  });
  return cv.toDataURL('image/png');
}

function downloadText(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const OcrExtractColumns: React.FC<{
  leftCardRef: React.RefObject<HTMLDivElement | null>;
  midCardRef: React.RefObject<HTMLElement | null>;
  rightCardRef: React.RefObject<HTMLElement | null>;
  onToggleHood: () => void;
  onRefreshCatalog?: () => Promise<void> | void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
  onStateForHood: (node: React.ReactNode) => void;
}> = ({ leftCardRef, midCardRef, rightCardRef, onToggleHood, onRefreshCatalog, onNotice, onStateForHood }) => {
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [lang, setLang] = useState<OcrLang>('eng');
  const [tableName, setTableName] = useState('ocr_receipt');
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<OcrExtractResult | null>(null);
  const [outTab, setOutTab] = useState<'text' | 'lines' | 'table'>('table');

  const parsedTable = useMemo(() => (result ? parseOcrLinesToTable(result.lines) : null), [result]);

  const handleExtract = async (urlOverride?: string) => {
    const target = urlOverride ?? srcUrl;
    if (!target) {
      onNotice('Snap a document, upload an image, or click Sample Receipt first.', 'neutral');
      return;
    }
    setRunning(true);
    setErrorMsg(null);
    setProgress(0.05);
    setStatus('Initializing Tesseract.js v5 OCR…');
    try {
      const res = await runLocalOcr(target, lang, (msg, p) => {
        setStatus(msg);
        if (typeof p === 'number') setProgress(Math.max(0.05, Math.min(1, p)));
      });
      setResult(res);
      if (res.avgConfidence < 65) {
        emitCdoEvent({ surface: 'cv', kind: 'cv_issue', code: 'ocr_low_conf', title: `Low OCR confidence (${res.avgConfidence.toFixed(0)}%)`, message: 'Retake closer with flat bright lighting before sending to SQLite.', severity: 'warn' });
      }
      onNotice(`Extracted ${res.words.length} words (${res.avgConfidence.toFixed(0)}% avg confidence).`, res.avgConfidence >= 65 ? 'success' : 'neutral');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR failed.';
      setErrorMsg(msg);
      emitCdoEvent({ surface: 'cv', kind: 'cv_issue', code: 'ocr_error', title: 'OCR extraction failed', message: msg, severity: 'critical' });
      onNotice(msg, 'danger');
    } finally {
      setRunning(false);
      setStatus(null);
    }
  };

  const handleSendToSql = async () => {
    if (!parsedTable || parsedTable.rows.length === 0) {
      onNotice('Extract non-empty text first.', 'neutral');
      return;
    }
    try {
      const { tableName: safeName, statements } = buildOcrSqliteSql(tableName, parsedTable);
      for (const sql of statements) {
        const res = await sqlWorkerClient.execute(sql, 'SQLite');
        if (!res.ok) throw new Error(res.message);
      }
      await onRefreshCatalog?.();
      onNotice(`Saved ${parsedTable.rows.length} rows into SQLite table "${safeName}"!`, 'success');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'SQLite write failed.', 'danger');
    }
  };

  useEffect(() => {
    if (!result) {
      onStateForHood(<p className="tm-empty-note">Run OCR on a receipt, note, or screenshot to inspect confidence distribution, low-confidence words, and table parsing mode.</p>);
      return;
    }
    onStateForHood(
      <div className="tm-stack">
        {result.avgConfidence < 65 && (
          <div className="tm-imbalance-note">
            <strong>Low confidence ({result.avgConfidence.toFixed(0)}%):</strong> Try better lighting, steadier focus, or a closer crop before saving to SQLite.
          </div>
        )}
        <div className="tm-kpis is-6">
          <div><small>Words</small><b>{result.words.length}</b></div>
          <div><small>Lines</small><b>{result.lines.length}</b></div>
          <div><small>Avg Conf</small><b>{result.avgConfidence.toFixed(0)}%</b></div>
          <div><small>Low Conf</small><b>{result.lowConfWordCount}</b></div>
          <div><small>Time</small><b>{(result.elapsedMs / 1000).toFixed(1)}s</b></div>
          <div><small>Lang</small><b>{result.lang.toUpperCase()}</b></div>
        </div>
        <div className="tm-hood-box">
          <div className="tm-hood-box-head"><strong>Extraction Quality</strong><span>{parsedTable?.mode ?? 'lines'}</span></div>
          <DonutGauge
            centerValue={`${result.avgConfidence.toFixed(0)}%`}
            centerLabel="avg conf"
            segments={[
              { label: 'High conf (≥65%)', value: Math.max(0, result.words.length - result.lowConfWordCount), color: 'var(--tm-ok)' },
              { label: 'Low conf (<65%)', value: result.lowConfWordCount, color: '#f59e0b' },
            ]}
          />
        </div>
        <div className="tm-hood-box">
          <div className="tm-hood-box-head"><strong>Word Confidence Curve</strong><span>10 bins</span></div>
          <SmoothAreaChart
            height={116}
            yTickFmt={(v) => v.toFixed(0)}
            xLabels={['0%', '50%', '100%']}
            markerPct={65}
            markerLabel="65%"
            markerColor="#f59e0b"
            series={[
              { label: 'Words', color: result.avgConfidence >= 65 ? 'var(--tm-ok)' : '#f59e0b', values: result.wordConfBins, fillOpacity: 0.24 },
            ]}
          />
        </div>
        {result.lines.length > 0 && (
          <div className="tm-hood-box">
            <div className="tm-hood-box-head"><strong>Line Confidence</strong><span>top {Math.min(8, result.lines.length)}</span></div>
            <div className="tm-stack" style={{ gap: 5 }}>
              {result.lines.slice(0, 8).map((l, idx) => (
                <div key={idx} className="tm-bar-row" style={{ gridTemplateColumns: 'minmax(100px, 1fr) 82px 36px' }}>
                  <span className="tm-ellipsis" title={l.text}>{l.text}</span>
                  <div className="tm-bar-track"><i style={{ width: `${Math.round(l.confidence)}%`, background: l.confidence >= 65 ? 'var(--tm-ok)' : '#f59e0b' }} /></div>
                  <span className="tm-mono">{l.confidence.toFixed(0)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }, [result, parsedTable, onStateForHood]);

  return (
    <>
      <div className="tm-col-left" ref={leftCardRef}>
        <article className="tm-card tm-class-card">
          <div className="tm-class-head">
            <div className="tm-class-title">
              <h3>Local OCR / Extract</h3>
              <span className="tm-pill-muted">Tesseract v5</span>
            </div>
            <button
              type="button"
              className="tm-mini-link"
              data-testid="ocr-sample-btn"
              onClick={() => {
                const u = makeSampleReceiptDataUrl();
                setSrcUrl(u);
                setResult(null);
                setErrorMsg(null);
              }}
            >
              Sample Receipt
            </button>
          </div>
          <div className="tm-class-body">
            <p className="tm-adv-note">
              Reads receipts, notes &amp; tables <strong>100% locally in WASM</strong> (first run downloads ~12 MB language pack from jsDelivr) and sends clean rows straight to SQLite.
            </p>
            {camOpen && (
              <InlineWebcamSnap
                title="Webcam · Document Snap"
                snapLabel="Snap Document"
                onCaptureDataUrl={(u) => {
                  setSrcUrl(u);
                  setResult(null);
                  setErrorMsg(null);
                  setCamOpen(false);
                }}
                onClose={() => setCamOpen(false)}
                onNotice={onNotice}
              />
            )}
            <div className="tm-tile-row">
              <button type="button" className={`tm-source-tile is-wide ${camOpen ? 'is-on' : ''}`} data-testid="ocr-cam-btn" onClick={() => setCamOpen((v) => !v)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3" /></svg>
                <span>Webcam</span>
              </button>
              <label className="tm-source-tile is-wide">
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => {
                      setSrcUrl(String(r.result));
                      setResult(null);
                      setErrorMsg(null);
                    };
                    r.readAsDataURL(f);
                  }}
                />
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                <span>Upload Image</span>
              </label>
            </div>
            {srcUrl && (
              <img src={srcUrl} alt="Document preview" className="tm-cvlab-edge-cv" style={{ objectFit: 'contain', background: '#fff' }} />
            )}
          </div>
        </article>
      </div>

      <div className="tm-col-mid">
        <section className="tm-card tm-train-card" ref={midCardRef}>
          <div className="tm-train-top">
            <h3>OCR Controls</h3>
            <button type="button" className="tm-btn-train" data-testid="ocr-run-btn" disabled={!srcUrl || running} onClick={() => void handleExtract()}>
              {running ? 'Extracting…' : 'Extract Text (OCR)'}
            </button>
            {running && (
              <>
                <div className="tm-progress"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                {status && <p className="tm-tune-note">{status}</p>}
              </>
            )}
            {errorMsg && <p className="tm-burst-warn" data-testid="ocr-error">{errorMsg}</p>}
            <label className="tm-adv-row is-stacked">
              <span>Language</span>
              <select value={lang} onChange={(e) => setLang(e.target.value as OcrLang)}>
                <option value="eng">English (eng)</option>
                <option value="hin">Hindi (hin)</option>
                <option value="spa">Spanish (spa)</option>
                <option value="fra">French (fra)</option>
                <option value="deu">German (deu)</option>
              </select>
            </label>
            <label className="tm-adv-row is-stacked">
              <span>SQLite Table Name</span>
              <input value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="ocr_receipt" />
            </label>
            <button type="button" className="tm-btn-soft" disabled={!parsedTable || parsedTable.rows.length === 0} onClick={() => void handleSendToSql()}>
              Send Table → SQLite
            </button>
          </div>
          <div className="tm-adv-wrap">
            <button type="button" className="tm-hood-btn" data-testid="cvlab-hood-btn" onClick={onToggleHood}>
              <span>Under the hood</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 20V10M12 20V4M19 20v-7" />
              </svg>
            </button>
          </div>
        </section>
      </div>

      <div className="tm-col-right">
        <section className="tm-card tm-preview-card" ref={rightCardRef}>
          <div className="tm-preview-head">
            <h3>Extracted</h3>
            {result && (
              <button
                type="button"
                className="tm-btn-export"
                onClick={() => {
                  if (outTab === 'table' && parsedTable) {
                    const csv = [parsedTable.columns.join(','), ...parsedTable.rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(','))].join('\n');
                    downloadText(`${tableName || 'ocr'}.csv`, csv, 'text/csv');
                  } else {
                    downloadText(`${tableName || 'ocr'}.txt`, result.fullText);
                  }
                }}
              >
                Export
              </button>
            )}
          </div>
          <div className="tm-preview-body">
            {!result ? (
              <p className="tm-muted-sm">Click <strong>Sample Receipt</strong> or upload/snap a document, then run <strong>Extract Text (OCR)</strong>.</p>
            ) : (
              <>
                <div className="tm-track-toggle" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                  <button type="button" className={outTab === 'table' ? 'is-on' : ''} onClick={() => setOutTab('table')}>SQL Table</button>
                  <button type="button" className={outTab === 'lines' ? 'is-on' : ''} onClick={() => setOutTab('lines')}>Lines</button>
                  <button type="button" className={outTab === 'text' ? 'is-on' : ''} onClick={() => setOutTab('text')}>Raw Text</button>
                </div>
                {outTab === 'text' && (
                  <pre className="tm-code" style={{ maxHeight: 280 }}>{result.fullText || '(No text detected)'}</pre>
                )}
                {outTab === 'lines' && (
                  <table className="tm-perclass-tbl">
                    <thead><tr><th>Line</th><th>Conf</th></tr></thead>
                    <tbody>
                      {result.lines.map((l, i) => (
                        <tr key={i}>
                          <td style={{ maxWidth: 180 }}>{l.text}</td>
                          <td>{l.confidence.toFixed(0)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {outTab === 'table' && parsedTable && (
                  <table className="tm-perclass-tbl">
                    <thead><tr>{parsedTable.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>
                      {parsedTable.rows.map((r, i) => (
                        <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
};
