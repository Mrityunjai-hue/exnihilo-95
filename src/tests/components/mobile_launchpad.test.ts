/**
 * Unit checks for Mobile Observatory Launchpad hit-zones & scene preference persistence.
 */
import { describe, expect, it } from 'vitest';
import {
  computeCoverRect,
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
});
