'use client';

import React, { useEffect, useState } from 'react';

/* 1. Interactive Insights Widget: live animated Donut SVG / Bars / Logical Stepper / Screenshot */
const INSIGHT_ROWS = [
  { label: 'Singapore Airlines', value: 1248, pct: 31, color: '#3b82f6' },
  { label: 'Emirates', value: 1094, pct: 27, color: '#10b981' },
  { label: 'Air France', value: 892, pct: 22, color: '#4f46e5' },
  { label: 'Lufthansa', value: 810, pct: 20, color: '#38bdf8' },
];
const LOGIC_STEPS = [
  { clause: 'FROM', detail: 'Load 24 synthesized flights rows', rows: '24 rows' },
  { clause: 'WHERE', detail: "Filter status = 'ON_TIME'", rows: '16 rows' },
  { clause: 'GROUP BY', detail: 'Aggregate avg ticket_price by airline', rows: '4 groups' },
  { clause: 'ORDER BY', detail: 'Sort descending by avg_fare', rows: '4 groups' },
  { clause: 'LIMIT', detail: 'Return top ranked results', rows: '4 rows' },
];

export function InteractiveInsightsWidget() {
  const [mode, setMode] = useState<'donut' | 'bars' | 'steps' | 'shot'>('donut');
  const [activeStep, setActiveStep] = useState(0);
  const [hoveredSlice, setHoveredSlice] = useState<number | null>(null);

  const circumference = 2 * Math.PI * 56;
  let runningOffset = 0;

  return (
    <div className="exm-widget-card">
      <div className="exm-widget-bar">
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--exm-ink)' }}>Live Results Explorer</span>
        <div className="exm-widget-tabs">
          {([
            ['donut', 'Donut'],
            ['bars', 'Bars'],
            ['steps', 'Steps'],
            ['shot', 'Screenshot'],
          ] as const).map(([k, lbl]) => (
            <button key={k} type="button" className={`exm-wtab ${mode === k ? 'active' : ''}`} onClick={() => setMode(k)}>
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="exm-widget-body">
        {mode === 'donut' && (
          <div className="exm-donut-wrap">
            <svg viewBox="0 0 160 160" width="168" height="168" aria-label="Interactive airline fare donut chart">
              {INSIGHT_ROWS.map((item, idx) => {
                const dash = (item.pct / 100) * circumference;
                const offset = -runningOffset;
                runningOffset += dash;
                const isHov = hoveredSlice === idx;
                return (
                  <circle
                    key={item.label}
                    cx="80"
                    cy="80"
                    r="56"
                    fill="none"
                    stroke={item.color}
                    strokeWidth={isHov ? 24 : 18}
                    strokeDasharray={`${dash - 3} ${circumference}`}
                    strokeDashoffset={offset}
                    transform="rotate(-90 80 80)"
                    style={{ transition: 'stroke-width 0.22s ease, opacity 0.22s ease', cursor: 'pointer', opacity: hoveredSlice !== null && !isHov ? 0.45 : 1 }}
                    onMouseEnter={() => setHoveredSlice(idx)}
                    onMouseLeave={() => setHoveredSlice(null)}
                  />
                );
              })}
              <text x="80" y="76" textAnchor="middle" fontSize="18" fontWeight="700" fill="#111315">
                {hoveredSlice !== null ? `$${INSIGHT_ROWS[hoveredSlice].value}` : '$4,044'}
              </text>
              <text x="80" y="95" textAnchor="middle" fontSize="10.5" fill="#6b7280">
                {hoveredSlice !== null ? `${INSIGHT_ROWS[hoveredSlice].pct}% share` : 'Total avg index'}
              </text>
            </svg>
            <div style={{ display: 'grid', gap: 10 }}>
              {INSIGHT_ROWS.map((r, i) => (
                <button
                  key={r.label}
                  type="button"
                  onMouseEnter={() => setHoveredSlice(i)}
                  onMouseLeave={() => setHoveredSlice(null)}
                  style={{
                    border: '1px solid var(--exm-line)',
                    background: hoveredSlice === i ? 'var(--exm-surface)' : '#fff',
                    borderRadius: 12,
                    padding: '9px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#111315' }}>
                    <i style={{ width: 9, height: 9, borderRadius: '50%', background: r.color, display: 'inline-block' }} />
                    {r.label}
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 12, color: '#4b5563' }}>
                    ${r.value} ({r.pct}%)
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'bars' && (
          <div style={{ display: 'grid', gap: 14 }}>
            {INSIGHT_ROWS.map((r) => (
              <div key={r.label} className="exm-bar-row" style={{ marginBottom: 0 }}>
                <div className="exm-bar-head">
                  <span>{r.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 12 }}>${r.value}</span>
                </div>
                <div className="exm-bar-track" style={{ height: 14 }}>
                  <div className="exm-bar-fill" style={{ width: `${Math.round((r.value / 1248) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {mode === 'steps' && (
          <div className="exm-step-flow">
            {LOGIC_STEPS.map((s, idx) => (
              <button
                key={s.clause}
                type="button"
                className={`exm-step-pill ${activeStep === idx ? 'active' : ''}`}
                onClick={() => setActiveStep(idx)}
                style={{ fontFamily: 'inherit' }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <span className="exm-tag">{s.clause}</span>
                  <span style={{ color: '#111315', fontWeight: 500 }}>{s.detail}</span>
                </span>
                <span style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 11.5, color: '#059669', fontWeight: 600 }}>
                  {s.rows}
                </span>
              </button>
            ))}
          </div>
        )}

        {mode === 'shot' && (
          <img className="exm-widget-shot" src="/showcase/polish_out_04_chart_donut.png" alt="Real Chart Donut screenshot" />
        )}
      </div>
    </div>
  );
}

/* 2. Interactive SQL Noir Case Dossier Widget */
export const NOIR_CASES = [
  {
    id: 'blackwood',
    title: 'The Midnight Cyanide at Blackwood Manor',
    sub: 'Toxicology logs, estate keycards & toll records',
    badge: 'Case 01',
    tone: 'rose' as const,
    tables: ['guests', 'keycard_logs', 'toxicology_records', 'phone_calls'],
    clue: 'Check who entered the East Wing Study between 21:40 and 22:10 after signing out cyanogenic compound.',
    sql: `SELECT g.name, k.door, k.swiped_at\nFROM guests g\nJOIN keycard_logs k ON g.id = k.guest_id\nWHERE k.door = 'East Wing Study'\n  AND k.swiped_at BETWEEN '21:40' AND '22:10';`,
  },
  {
    id: 'clyde',
    title: 'The Midnight Sabotage at Clyde Naval Shipyard',
    sub: 'Dry-dock manifests, badge audits & radio logs',
    badge: 'Case 02',
    tone: 'amber' as const,
    tables: ['dock_workers', 'badge_audits', 'radio_logs', 'vessel_manifests'],
    clue: 'Cross-reference radio silence windows with unscheduled gantry crane overrides in Dry Dock #3.',
    sql: `SELECT w.name, b.zone, b.checked_in_at\nFROM dock_workers w\nJOIN badge_audits b ON w.id = b.worker_id\nWHERE b.zone = 'Dry Dock #3'\n  AND b.override_flag = 1;`,
  },
  {
    id: 'wallstreet',
    title: 'The Wall Street Phantom',
    sub: 'Ledger trades, clearinghouse timestamps & wire trails',
    badge: 'Case 03',
    tone: '' as const,
    tables: ['accounts', 'ledger_trades', 'wire_transfers', 'desk_logs'],
    clue: 'Flag split wire transfers executed within 90 seconds of the closing bell across shell accounts.',
    sql: `SELECT a.holder, COUNT(*) AS bursts, SUM(w.amount) AS total\nFROM accounts a\nJOIN wire_transfers w ON a.id = w.account_id\nWHERE w.sent_at >= '15:58:30'\nGROUP BY a.holder\nHAVING COUNT(*) >= 3;`,
  },
];

export function InteractiveNoirWidget({ selectedId }: { selectedId: string }) {
  const [view, setView] = useState<'dossier' | 'shot'>('dossier');
  const [revealed, setRevealed] = useState(false);
  const c = NOIR_CASES.find((x) => x.id === selectedId) ?? NOIR_CASES[0];

  useEffect(() => { setRevealed(false); }, [selectedId]);

  return (
    <div className="exm-widget-card">
      <div className="exm-widget-bar">
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--exm-ink)' }}>Forensic Dossier · {c.badge}</span>
        <div className="exm-widget-tabs">
          <button type="button" className={`exm-wtab ${view === 'dossier' ? 'active' : ''}`} onClick={() => setView('dossier')}>Interactive</button>
          <button type="button" className={`exm-wtab ${view === 'shot' ? 'active' : ''}`} onClick={() => setView('shot')}>Screenshot</button>
        </div>
      </div>

      <div className="exm-widget-body" style={{ background: view === 'dossier' ? '#0d1117' : '#fff', color: '#e6edf3' }}>
        {view === 'shot' ? (
          <img className="exm-widget-shot" src="/showcase/polish_noir_dark.png" alt="Real SQL Noir screenshot" />
        ) : (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 15.5, color: '#f9fafb' }}>{c.title}</strong>
              <span className="exm-tag emerald">Active Inquiry</span>
            </div>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#9ca3af' }}>{c.clue}</p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {c.tables.map((t) => (
                <span key={t} style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 11, padding: '4px 9px', borderRadius: 8, background: 'rgba(255,255,255,0.08)', color: '#7dd3fc' }}>
                  {t}
                </span>
              ))}
            </div>
            {revealed ? (
              <pre style={{ margin: 0, padding: 12, borderRadius: 12, background: '#161b22', border: '1px solid rgba(56,189,248,0.28)', fontSize: 12, color: '#e6edf3', overflowX: 'auto', lineHeight: 1.6 }}>
                {c.sql}
              </pre>
            ) : (
              <button
                type="button"
                className="exm-run-btn"
                style={{ width: 'fit-content' }}
                onClick={() => setRevealed(true)}
              >
                Reveal Forensic SQL Clue →
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* 3. Interactive Arena Widget: Live PvP Duel Race Simulator + 130 Challenge Tier Picker */
const TIERS = [
  { key: 'easy', label: 'Easy', count: 77, prompt: 'Find all active users who signed up in the last 30 days ordered newest first.' },
  { key: 'medium', label: 'Medium', count: 50, prompt: 'Compute monthly revenue retention per cohort using LAG() and conditional aggregation.' },
  { key: 'hard', label: 'Hard', count: 3, prompt: 'Identify the longest consecutive login streak per customer using gaps-and-islands CTEs.' },
];

export function InteractiveArenaWidget() {
  const [view, setView] = useState<'duel' | 'challenges' | 'shot'>('duel');
  const [racing, setRacing] = useState(false);
  const [youPct, setYouPct] = useState(72);
  const [rivalPct, setRivalPct] = useState(58);
  const [winner, setWinner] = useState<string | null>(null);
  const [tierIdx, setTierIdx] = useState(1);

  useEffect(() => {
    if (!racing) return;
    const id = window.setInterval(() => {
      setYouPct((y) => {
        const nextY = Math.min(100, y + 6 + Math.random() * 10);
        if (nextY >= 100) {
          setRacing(false);
          setWinner((w) => w ?? 'You solved it first! (+25 Elo)');
        }
        return nextY;
      });
      setRivalPct((r) => {
        const nextR = Math.min(100, r + 4 + Math.random() * 11);
        if (nextR >= 100) {
          setRacing(false);
          setWinner((w) => w ?? 'Rival finished first — rematch!');
        }
        return nextR;
      });
    }, 260);
    return () => window.clearInterval(id);
  }, [racing]);

  const startRace = () => {
    setWinner(null);
    setYouPct(6);
    setRivalPct(6);
    setRacing(true);
  };

  return (
    <div className="exm-widget-card">
      <div className="exm-widget-bar">
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--exm-ink)' }}>Competitive Arena</span>
        <div className="exm-widget-tabs">
          <button type="button" className={`exm-wtab ${view === 'duel' ? 'active' : ''}`} onClick={() => setView('duel')}>PvP Race</button>
          <button type="button" className={`exm-wtab ${view === 'challenges' ? 'active' : ''}`} onClick={() => setView('challenges')}>130 Challenges</button>
          <button type="button" className={`exm-wtab ${view === 'shot' ? 'active' : ''}`} onClick={() => setView('shot')}>Screenshot</button>
        </div>
      </div>

      <div className="exm-widget-body">
        {view === 'shot' && (
          <img className="exm-widget-shot" src="/showcase/polish_pvp_dark.png" alt="Real PvP Duels screenshot" />
        )}

        {view === 'duel' && (
          <div style={{ display: 'grid', gap: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#111315' }}>Room #XNH-482 · Score Race</div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>Prompt: Top 3 products per category by margin</div>
              </div>
              <button type="button" className="exm-btn exm-btn-primary exm-btn-sm" onClick={startRace} disabled={racing}>
                {racing ? 'Racing…' : 'Simulate Duel →'}
              </button>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600 }}>
                <span>You · Cipher Fox</span>
                <span style={{ fontFamily: 'var(--font-mono), monospace', color: '#2563eb' }}>{Math.round(youPct)}%</span>
              </div>
              <div className="exm-race-track"><div className="exm-race-fill you" style={{ width: `${youPct}%` }} /></div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600 }}>
                <span>Rival · Schema Owl</span>
                <span style={{ fontFamily: 'var(--font-mono), monospace', color: '#059669' }}>{Math.round(rivalPct)}%</span>
              </div>
              <div className="exm-race-track"><div className="exm-race-fill rival" style={{ width: `${rivalPct}%` }} /></div>
            </div>

            <div style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--exm-surface)', border: '1px solid var(--exm-line)', fontSize: 12.5, color: winner ? '#047857' : '#4b5563', fontWeight: winner ? 600 : 400 }}>
              {winner ?? 'Share a live room code to race friends head-to-head — graded deterministically in WASM.'}
            </div>
          </div>
        )}

        {view === 'challenges' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {TIERS.map((t, i) => (
                <button
                  key={t.key}
                  type="button"
                  className={`exm-preset-pill ${tierIdx === i ? 'active' : ''}`}
                  onClick={() => setTierIdx(i)}
                >
                  {t.label} ({t.count})
                </button>
              ))}
            </div>
            <div style={{ padding: 16, borderRadius: 14, background: 'var(--exm-surface)', border: '1px solid var(--exm-line)' }}>
              <div style={{ fontSize: 11.5, fontFamily: 'var(--font-mono), monospace', color: '#2563eb', fontWeight: 700, marginBottom: 6 }}>
                SAMPLE · {TIERS[tierIdx].label.toUpperCase()} TIER
              </div>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#111315' }}>{TIERS[tierIdx].prompt}</p>
            </div>
            <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', gap: 2 }}>
              <span style={{ flex: 77, background: '#10b981' }} title="Easy: 77" />
              <span style={{ flex: 50, background: '#3b82f6' }} title="Medium: 50" />
              <span style={{ flex: 3, background: '#f43f5e' }} title="Hard: 3" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* 4. Interactive Theme Switcher Live Mini-Workbench */
const THEMES = [
  { key: 'dark', label: 'Calm Dark', bg: '#0e1116', bar: '#161b22', side: '#11151b', fg: '#e6edf3', kw: '#60a5fa', str: '#6ee7b7', border: 'rgba(255,255,255,0.1)' },
  { key: 'light', label: 'Light Precision', bg: '#ffffff', bar: '#f7f8fa', side: '#f3f4f6', fg: '#111315', kw: '#2563eb', str: '#059669', border: 'rgba(17,19,21,0.1)' },
  { key: 'dracula', label: 'Dracula', bg: '#282a36', bar: '#21222c', side: '#1e1f29', fg: '#f8f8f2', kw: '#ff79c6', str: '#f1fa8c', border: 'rgba(255,255,255,0.12)' },
  { key: 'win95', label: 'Win95 Classic', bg: '#ffffff', bar: '#000080', side: '#c0c0c0', fg: '#000000', kw: '#000080', str: '#008000', border: '#808080' },
];

export function InteractiveThemeWidget() {
  const [themeKey, setThemeKey] = useState('dark');
  const [showShot, setShowShot] = useState(false);
  const t = THEMES.find((x) => x.key === themeKey) ?? THEMES[0];

  return (
    <div className="exm-widget-card">
      <div className="exm-widget-bar">
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--exm-ink)' }}>Live Theme Preview</span>
        <div className="exm-widget-tabs">
          {THEMES.map((th) => (
            <button
              key={th.key}
              type="button"
              className={`exm-wtab ${!showShot && themeKey === th.key ? 'active' : ''}`}
              onClick={() => { setShowShot(false); setThemeKey(th.key); }}
            >
              {th.label}
            </button>
          ))}
          <button type="button" className={`exm-wtab ${showShot ? 'active' : ''}`} onClick={() => setShowShot(true)}>
            Screenshot
          </button>
        </div>
      </div>

      <div className="exm-widget-body">
        {showShot ? (
          <img className="exm-widget-shot" src="/showcase/settings_03_appearance_light.png" alt="Real Settings & Theme Marketplace screenshot" />
        ) : (
          <div className="exm-mini-ide" style={{ background: t.bg, color: t.fg, borderColor: t.border }}>
            <div className="exm-mini-ide-bar" style={{ background: t.bar, color: t.key === 'win95' ? '#fff' : t.fg }}>
              <span>ExNihilo · {t.label}</span>
              <span style={{ opacity: 0.72 }}>query_1.sql · Ctrl+\</span>
            </div>
            <div className="exm-mini-ide-grid">
              <div className="exm-mini-ide-side" style={{ background: t.side, color: t.fg, opacity: 0.9 }}>
                <div style={{ fontWeight: 700, opacity: 0.6, marginBottom: 6, fontSize: 10 }}>TABLES</div>
                <div>▸ flights</div>
                <div>▸ customers</div>
                <div>▸ orders</div>
                <div>▸ clues</div>
              </div>
              <div className="exm-mini-ide-code">
                <span style={{ color: t.kw, fontWeight: 700 }}>SELECT</span> airline, <span style={{ color: t.kw, fontWeight: 700 }}>AVG</span>(ticket_price){'\n'}
                <span style={{ color: t.kw, fontWeight: 700 }}>FROM</span> flights{'\n'}
                <span style={{ color: t.kw, fontWeight: 700 }}>WHERE</span> status = <span style={{ color: t.str }}>&apos;ON_TIME&apos;</span>{'\n'}
                <span style={{ color: t.kw, fontWeight: 700 }}>GROUP BY</span> airline{'\n'}
                <span style={{ color: t.kw, fontWeight: 700 }}>ORDER BY</span> 2 <span style={{ color: t.kw, fontWeight: 700 }}>DESC LIMIT</span> 5;
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
