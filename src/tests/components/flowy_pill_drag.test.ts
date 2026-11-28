import { describe, expect, it } from 'vitest';
import { computeSnappedPillIndex } from '../../hooks/useFlowyPillDrag';

describe('Flowy Pill Drag Physics Helpers', () => {
  it('stays on current tab on zero-velocity micro jitter', () => {
    // stepPx=80, currentPx near index 1 (80px)
    expect(computeSnappedPillIndex(86, 0.01, 80, 4)).toBe(1);
    expect(computeSnappedPillIndex(74, -0.02, 80, 4)).toBe(1);
  });

  it('flicks cleanly to next or previous item when swipe velocity exceeds threshold', () => {
    // currentPx=20, velocity=0.8px/ms -> projected 20+72=92 -> snaps from 0 to 1
    expect(computeSnappedPillIndex(20, 0.8, 80, 4)).toBe(1);
    // currentPx=220 (near 3*80=240), velocity=-0.8px/ms -> projected 220-72=148 -> snaps to 2
    expect(computeSnappedPillIndex(220, -0.8, 80, 4)).toBe(2);
  });

  it('snaps to nearest pill stop when released mid-track and clamps bounds', () => {
    expect(computeSnappedPillIndex(210, 0.0, 80, 4)).toBe(3);
    expect(computeSnappedPillIndex(420, 1.0, 80, 4)).toBe(3);
    expect(computeSnappedPillIndex(-40, -1.0, 80, 4)).toBe(0);
  });
});
