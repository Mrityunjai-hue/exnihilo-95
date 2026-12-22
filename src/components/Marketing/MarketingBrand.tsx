'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';

/** Pure official ExNihilo interlocking blue/emerald ribbon "N" monogram (no background box). */
export function ExNihiloBrandMark({ size = 24 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blueId = `exmBlue-${uid}`;
  const emId = `exmEm-${uid}`;
  return (
    <svg width={size} height={size} viewBox="88 88 336 336" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <linearGradient id={blueId} x1="112" y1="120" x2="300" y2="392" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="48%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id={emId} x1="212" y1="120" x2="400" y2="392" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="52%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <path d="M312 178 L376 134 V378 L210 264" fill="none" stroke={`url(#${emId})`} strokeWidth="46" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M200 334 L136 378 V134 L302 248" fill="none" stroke={`url(#${blueId})`} strokeWidth="46" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Ambient soft floating color blobs layered behind the pure white hero / 404 canvas. */
export function FloatingBlobs() {
  return (
    <div className="exm-blobs" aria-hidden="true">
      <div className="exm-blob b1" />
      <div className="exm-blob b2" />
      <div className="exm-blob b3" />
      <div className="exm-blob b4" />
      <div className="exm-blob b5" />
    </div>
  );
}

/** Hero centerpiece: pure bare official ExNihilo ribbon "N" floating as a glowing light source (no black box). */
export function ExNihiloLightLogo({
  replayToken = 0,
  compact = false,
}: {
  replayToken?: number;
  compact?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blueId = `exmHeroBlue-${uid}`;
  const emId = `exmHeroEm-${uid}`;
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [animKey, setAnimKey] = useState(0);

  useEffect(() => {
    if (replayToken > 0) setAnimKey((k) => k + 1);
  }, [replayToken]);

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.animation = 'none';
    el.style.transform = `rotateY(${x * 26}deg) rotateX(${-y * 26}deg) scale(1.08)`;
  };

  const handleLeave = () => {
    const el = btnRef.current;
    if (!el) return;
    el.style.transform = '';
    el.style.animation = '';
  };

  const stageStyle = compact ? { width: 138, height: 138, marginBottom: 6 } : undefined;
  const svgSize = compact ? 74 : 112;

  return (
    <div className="exm-logo-stage" style={stageStyle}>
      <div className="exm-light-rays" aria-hidden="true" />
      <div className="exm-light-core" aria-hidden="true" />
      {!compact && (
        <>
          <div className="exm-logo-orbit" aria-hidden="true" />
          <div className="exm-logo-orbit outer" aria-hidden="true" />
        </>
      )}
      <button
        key={animKey}
        ref={btnRef}
        type="button"
        className="exm-logo-bare exm-logo-animate"
        title="Hover to tilt • Click to replay light burst"
        aria-label="Replay ExNihilo logo light animation"
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        onClick={() => setAnimKey((k) => k + 1)}
      >
        <svg width={svgSize} height={svgSize} viewBox="88 88 336 336" aria-hidden="true">
          <defs>
            <linearGradient id={blueId} x1="112" y1="120" x2="300" y2="392" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="48%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#4f46e5" />
            </linearGradient>
            <linearGradient id={emId} x1="212" y1="120" x2="400" y2="392" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="52%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>

          {/* Official bare interlocking ribbons with draw-on animation */}
          <path
            className="exm-path-draw exm-path-emerald"
            d="M312 178 L376 134 V378 L210 264"
            fill="none"
            stroke={`url(#${emId})`}
            strokeWidth="46"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="exm-path-draw exm-path-blue"
            d="M200 334 L136 378 V134 L302 248"
            fill="none"
            stroke={`url(#${blueId})`}
            strokeWidth="46"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Continuous luminous light pulses racing through the ribbons */}
          <path
            className="exm-photon-beam"
            d="M312 178 L376 134 V378 L210 264"
            fill="none"
            stroke="rgba(236, 253, 245, 0.95)"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="exm-photon-beam blue"
            d="M200 334 L136 378 V134 L302 248"
            fill="none"
            stroke="rgba(224, 242, 254, 0.96)"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}

/** Dense interactive particle constellation with soft cursor/touch repulsion and proximity lines. */
export function ConstellationCanvas({
  hostRef,
  reduceMotion,
}: {
  hostRef: React.RefObject<HTMLElement | null>;
  reduceMotion: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      reduceMotion || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const palette = ['#38bdf8', '#3b82f6', '#4f46e5', '#10b981', '#34d399', '#818cf8', '#06b6d4'];
    let particles: Array<{
      x: number; y: number; bx: number; by: number; r: number; color: string; phase: number; speed: number; alpha: number;
    }> = [];
    const pointer = { x: -999, y: -999 };
    let rafId = 0;

    const init = () => {
      const cw = canvas.offsetWidth || 1200;
      const ch = canvas.offsetHeight || 720;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const isMob = cw < 640;
      const count = isMob ? 74 : 155;
      particles = Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.14;
        const ring = (isMob ? 72 : 112) + (i % 7) * (isMob ? 34 : 74) + Math.random() * 44;
        const bx = cw / 2 + Math.cos(angle) * ring * (isMob ? 0.92 : 1.52);
        const by = (isMob ? 118 : 150) + Math.sin(angle) * ring * 0.68;
        return {
          x: bx,
          y: by,
          bx,
          by,
          r: 1.5 + Math.random() * 3.1,
          color: palette[i % palette.length],
          phase: Math.random() * Math.PI * 2,
          speed: 0.35 + Math.random() * 0.65,
          alpha: 0.28 + Math.random() * 0.45,
        };
      });
    };

    const setPt = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = clientX - rect.left;
      pointer.y = clientY - rect.top;
    };
    const onMove = (e: MouseEvent) => setPt(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => {
      if (e.touches[0]) setPt(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onLeave = () => {
      pointer.x = -999;
      pointer.y = -999;
    };

    const t0 = performance.now();
    const draw = (now: number) => {
      const cw = canvas.offsetWidth;
      const ch = canvas.offsetHeight;
      ctx.clearRect(0, 0, cw, ch);
      const t = (now - t0) * 0.001;

      for (const p of particles) {
        let tx = p.bx + (prefersReduced ? 0 : Math.cos(t * p.speed + p.phase) * 14);
        let ty = p.by + (prefersReduced ? 0 : Math.sin(t * p.speed * 0.9 + p.phase) * 11);
        if (!prefersReduced) {
          const dx = tx - pointer.x;
          const dy = ty - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < 150 && d > 0.1) {
            const push = (1 - d / 150) * 34;
            tx += (dx / d) * push;
            ty += (dy / d) * push;
          }
        }
        p.x += (tx - p.x) * 0.09;
        p.y += (ty - p.y) * 0.09;
      }

      // Soft tether lines near pointer for live interactive energy
      if (!prefersReduced && pointer.x > -200) {
        ctx.lineWidth = 1;
        for (const p of particles) {
          const d = Math.hypot(p.x - pointer.x, p.y - pointer.y);
          if (d < 155) {
            ctx.globalAlpha = (1 - d / 155) * 0.28;
            ctx.strokeStyle = p.color;
            ctx.beginPath();
            ctx.moveTo(pointer.x, pointer.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
        }
      }

      for (const p of particles) {
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!prefersReduced) rafId = requestAnimationFrame(draw);
    };

    init();
    draw(performance.now());
    if (!prefersReduced) rafId = requestAnimationFrame(draw);
    host.addEventListener('mousemove', onMove);
    host.addEventListener('touchmove', onTouch, { passive: true });
    host.addEventListener('mouseleave', onLeave);
    host.addEventListener('touchend', onLeave);
    window.addEventListener('resize', init);

    return () => {
      cancelAnimationFrame(rafId);
      host.removeEventListener('mousemove', onMove);
      host.removeEventListener('touchmove', onTouch);
      host.removeEventListener('mouseleave', onLeave);
      host.removeEventListener('touchend', onLeave);
      window.removeEventListener('resize', init);
    };
  }, [hostRef, reduceMotion]);

  return <canvas ref={canvasRef} className="exm-constellation" aria-hidden="true" />;
}

export type MarketingTab = 'overview' | 'architecture' | 'compare' | 'download';

export function MarketingHeader({
  activeTab,
  onSelectTab,
  scrollProgress = 0,
}: {
  activeTab: MarketingTab;
  onSelectTab?: (tab: 'overview' | 'architecture' | 'compare') => void;
  scrollProgress?: number;
}) {
  const pillsRef = useRef<HTMLDivElement | null>(null);
  const [slider, setSlider] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  useEffect(() => {
    const sync = () => {
      const container = pillsRef.current;
      if (!container) return;
      const activeEl = container.querySelector('.exm-nav-tab.active') as HTMLElement | null;
      if (!activeEl) return;
      setSlider({ left: activeEl.offsetLeft - 4, width: activeEl.offsetWidth });
    };
    const id = requestAnimationFrame(sync);
    window.addEventListener('resize', sync);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', sync);
    };
  }, [activeTab]);

  return (
    <header className="exm-nav-wrap">
      <nav className="exm-nav" aria-label="Primary navigation">
        {onSelectTab ? (
          <button type="button" className="exm-brand" onClick={() => onSelectTab('overview')}>
            <ExNihiloBrandMark size={24} />
            <span>ExNihilo</span>
          </button>
        ) : (
          <Link href="/landing" className="exm-brand">
            <ExNihiloBrandMark size={24} />
            <span>ExNihilo</span>
          </Link>
        )}

        <div className="exm-nav-pills" ref={pillsRef}>
          {slider.width > 0 && (
            <div className="exm-nav-slider" style={{ width: slider.width, transform: `translateX(${slider.left}px)` }} />
          )}
          {onSelectTab ? (
            <>
              <button type="button" className={`exm-nav-tab ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => onSelectTab('overview')}>Overview</button>
              <button type="button" className={`exm-nav-tab ${activeTab === 'architecture' ? 'active' : ''}`} onClick={() => onSelectTab('architecture')}>Architecture</button>
              <button type="button" className={`exm-nav-tab ${activeTab === 'compare' ? 'active' : ''}`} onClick={() => onSelectTab('compare')}>Compare</button>
            </>
          ) : (
            <>
              <Link href="/landing" className={`exm-nav-tab ${activeTab === 'overview' ? 'active' : ''}`}>Overview</Link>
              <Link href="/landing#architecture" className={`exm-nav-tab ${activeTab === 'architecture' ? 'active' : ''}`}>Architecture</Link>
              <Link href="/landing#compare" className={`exm-nav-tab ${activeTab === 'compare' ? 'active' : ''}`}>Compare</Link>
            </>
          )}
          <Link href="/download" className={`exm-nav-tab ${activeTab === 'download' ? 'active' : ''}`}>Download</Link>
        </div>

        <div className="exm-nav-actions">
          <Link href="/download" className="exm-btn exm-btn-secondary">Download</Link>
          <Link href="/" className="exm-btn exm-btn-primary">
            <span>Open Studio</span>
            <span className="exm-arrow">→</span>
          </Link>
        </div>
      </nav>
      <div className="exm-scroll-bar" style={{ width: `${Math.min(100, Math.max(0, scrollProgress))}%` }} />
    </header>
  );
}

export function MarketingFooter({
  onReplayLogo,
  reduceMotion,
  onToggleMotion,
}: {
  onReplayLogo?: () => void;
  reduceMotion?: boolean;
  onToggleMotion?: () => void;
}) {
  return (
    <footer className="exm-footer">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--exm-ink)', fontWeight: 600 }}>
        <ExNihiloBrandMark size={18} />
        <span>ExNihilo SQL Studio</span>
      </div>
      <div className="exm-footer-links">
        <Link href="/landing">Overview</Link>
        <Link href="/landing#architecture">Architecture</Link>
        <Link href="/landing#compare">Compare</Link>
        <Link href="/download">Download</Link>
        <Link href="/">Open Studio (/)</Link>
        <a href="https://github.com/Mrityunjai-hue/exnihilo-95" target="_blank" rel="noreferrer">GitHub</a>
      </div>
      {(onReplayLogo || onToggleMotion) && (
        <div className="exm-motion-inline">
          <span>Motion</span>
          {onReplayLogo && <button type="button" onClick={onReplayLogo}>↻ Replay Logo</button>}
          {onToggleMotion && <button type="button" onClick={onToggleMotion}>Reduce: {reduceMotion ? 'On' : 'Off'}</button>}
        </div>
      )}
    </footer>
  );
}
