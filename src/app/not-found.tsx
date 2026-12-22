'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import '../styles/marketing.css';
import { ExNihiloLightLogo, FloatingBlobs, MarketingFooter, MarketingHeader } from '../components/Marketing/MarketingBrand';

export default function NotFound() {
  const [currentPath, setCurrentPath] = useState<string>('');
  const [replayToken, setReplayToken] = useState(0);

  useEffect(() => {
    if (typeof window !== 'undefined') setCurrentPath(window.location.pathname);
  }, []);

  return (
    <div className="exm-root">
      <MarketingHeader activeTab="overview" />
      <main className="exm-nf-wrap exm-page-enter">
        <FloatingBlobs />
        <div style={{ position: 'relative', zIndex: 2 }}>
          <ExNihiloLightLogo compact replayToken={replayToken} />
          <div className="exm-nf-code">404</div>
          <h1 className="exm-sec-title" style={{ fontSize: 'clamp(24px, 4vw, 32px)' }}>
            Table or route not found.
          </h1>
          <p className="exm-sec-sub" style={{ margin: '0 auto 14px' }}>
            Even our zero-schema synthesizer couldn&apos;t locate this route. Jump straight back into Studio or browse the product overview.
          </p>
          {currentPath && (
            <div style={{ marginBottom: 24 }}>
              <code>{currentPath}</code>
            </div>
          )}
          <div className="exm-hero-ctas" style={{ marginBottom: 0 }}>
            <Link href="/landing" className="exm-btn exm-btn-primary exm-btn-lg">
              Back to /landing <span className="exm-arrow">→</span>
            </Link>
            <Link href="/" className="exm-btn exm-btn-secondary exm-btn-lg">
              Open Studio (/)
            </Link>
            <Link href="/download" className="exm-btn exm-btn-secondary exm-btn-lg">
              Download App
            </Link>
          </div>
        </div>
      </main>
      <MarketingFooter onReplayLogo={() => setReplayToken((n) => n + 1)} />
    </div>
  );
}
