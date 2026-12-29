/**
 * Unit checks for Mobile Observatory Launchpad hit-zones & scene preference persistence.
 */
import { describe, expect, it } from 'vitest';
import {
  computeCoverRect,
  generateSkyStars,
  isPointInLake,
  isPointNearTower,
  isPointNearUfo,
  loadMobileSceneMode,
} from '../../components/Mobile/MobileLiveCanvas';

describe('Mobile Observatory Live Canvas helpers', () => {
  it('projects artwork coordinates identically to CSS object-fit cover center-bottom', () => {
    const r = computeCoverRect(756, 1344, 390, 844);
    expect(r.dh).toBeCloseTo(844, 1);
    expect(r.dy).toBeCloseTo(0, 1);
    expect(r.dw).toBeGreaterThan(390);
    expect(r.dx).toBeCloseTo((390 - r.dw) / 2, 1);
  });

  it('detects lake, observatory tower, and pixel UFO interactive hit zones accurately', () => {
    expect(isPointInLake(0.35, 0.84)).toBe(true);
    expect(isPointInLake(0.5, 0.2)).toBe(false);

    expect(isPointNearTower(0.8, 0.72)).toBe(true);
    expect(isPointNearTower(0.2, 0.72)).toBe(false);

    expect(isPointNearUfo(310, 130, 320, 135)).toBe(true);
    expect(isPointNearUfo(100, 130, 320, 135)).toBe(false);
  });

  it('defaults scene mode cleanly to live in non-browser SSR environments', () => {
    expect(loadMobileSceneMode()).toBe('live');
  });

  it('generates evenly scattered, mostly fixed dim stars clear of Moon & UFO', () => {
    const stars = generateSkyStars();
    expect(stars.length).toBeGreaterThanOrEqual(70);
    const fixedCount = stars.filter((s) => !s.animated).length;
    expect(fixedCount / stars.length).toBeGreaterThan(0.75);

    // Ensure no diagonal linear correlation between nx and ny
    const meanX = stars.reduce((a, s) => a + s.nx, 0) / stars.length;
    const meanY = stars.reduce((a, s) => a + s.ny, 0) / stars.length;
    let num = 0;
    let dx2 = 0;
    let dy2 = 0;
    for (const s of stars) {
      const dx = s.nx - meanX;
      const dy = s.ny - meanY;
      num += dx * dy;
      dx2 += dx * dx;
      dy2 += dy * dy;
    }
    const corr = Math.abs(num / Math.sqrt(dx2 * dy2));
    expect(corr).toBeLessThan(0.25);

    // Ensure sky anchors (Moon & UFO) stay clear
    for (const s of stars) {
      expect(Math.hypot(s.nx - 0.11, s.ny - 0.125)).toBeGreaterThanOrEqual(0.088);
      expect(Math.hypot((s.nx - 0.5) * 1.1, (s.ny - 0.145) * 1.7)).toBeGreaterThanOrEqual(0.16);
    }
  });
});
