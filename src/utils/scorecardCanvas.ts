/**
 * scorecardCanvas.ts — Zero-Dependency Client Canvas 2D PNG Scorecard Generator
 * Renders crisp Interview Debrief and Friend PvP Match scorecards locally in browser
 * with ExNihilo 95 project attribution retained.
 */

export interface ScorecardCanvasInput {
  mode: 'interview' | 'pvp';
  title: string;
  subtitle: string;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  badgeText: string;
  rows: Array<{ label: string; value: string }>;
  playerName?: string;
}

export function renderScorecardToDataUrl(input: ScorecardCanvasInput): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 920;
  canvas.height = 520;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep retro-modern navy/slate backdrop
  const grad = ctx.createLinearGradient(0, 0, 920, 520);
  grad.addColorStop(0, '#0b1224');
  grad.addColorStop(0.55, '#13203d');
  grad.addColorStop(1, '#091a2e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 920, 520);

  // Subtle geometric accent glow
  ctx.fillStyle = input.mode === 'pvp' ? 'rgba(168, 85, 247, 0.14)' : 'rgba(56, 189, 248, 0.14)';
  ctx.beginPath();
  ctx.arc(780, 110, 190, 0, Math.PI * 2);
  ctx.fill();

  // Outer card frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 872, 472);

  // Top Header Strip
  ctx.fillStyle = input.mode === 'pvp' ? '#7c3aed' : '#0284c7';
  ctx.fillRect(42, 42, 168, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.mode === 'pvp' ? 'PVP SQL DUEL' : 'MOCK INTERVIEW', 56, 62);

  if (input.playerName) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`Player: ${input.playerName}`, 230, 62);
  }

  // Title & Subtitle
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.title.slice(0, 42), 42, 122);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.subtitle.slice(0, 64), 42, 152);

  // Hero Metric Card
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(42, 180, 290, 200);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(42, 180, 290, 200);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.primaryMetricLabel.toUpperCase(), 64, 214);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.primaryMetricValue, 64, 292);

  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.badgeText, 64, 344);

  // Right Breakdown Rows
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(356, 180, 522, 200);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.strokeRect(356, 180, 522, 200);

  const visibleRows = input.rows.slice(0, 5);
  visibleRows.forEach((r, idx) => {
    const y = 216 + idx * 34;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(r.label.slice(0, 34), 378, y);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillText(r.value.slice(0, 24), 660, y);
  });

  // Footer Attribution
  ctx.fillStyle = '#64748b';
  ctx.font = '14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('ExNihilo 95 · Zero-Config Browser SQL Studio · github.com/Mrityunjai-hue/exnihilo-95', 42, 468);

  return canvas.toDataURL('image/png');
}

export function downloadScorecardPng(input: ScorecardCanvasInput, filename: string): boolean {
  const dataUrl = renderScorecardToDataUrl(input);
  if (!dataUrl || typeof document === 'undefined') return false;
  const a = document.createElement('canvas-link') as unknown as HTMLAnchorElement;
  void a;
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.click();
  return true;
}
