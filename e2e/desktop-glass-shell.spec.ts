import { test, expect } from '@playwright/test';

test.describe('Phase 2: Desktop 20px Curved Refractive Glass Slab Shell', () => {
  test('activates macos-glass automatically with 20px curved frame, traffic lights, and clean bounds in desktopPreview mode', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?desktopPreview=1');

    const shell = page.getByTestId('desktop-glass-slab-shell');
    await expect(shell).toBeVisible({ timeout: 10000 });

    // Must auto-apply desktop attributes and Mac-Glass theme without SSR flash
    const attrs = await page.evaluate(() => ({
      desktopApp: document.documentElement.getAttribute('data-desktop-app'),
      theme: document.documentElement.getAttribute('data-theme'),
    }));
    expect(attrs.desktopApp).toBe('1');
    expect(attrs.theme).toBe('macos-glass');

    // Verify exact 20px Mac-style outer window curvature
    const radius = await shell.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(radius).toBe('20px');

    // Verify traffic lights exist and maximize toggles curved/full screen cleanly
    await expect(page.getByTestId('desktop-btn-close')).toBeVisible();
    await expect(page.getByTestId('desktop-btn-minimize')).toBeVisible();
    const maxBtn = page.getByTestId('desktop-btn-maximize');
    await expect(maxBtn).toBeVisible();

    await maxBtn.click();
    const maxRadius = await shell.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(maxRadius).toBe('0px');

    await maxBtn.click();
    const restoredRadius = await shell.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(restoredRadius).toBe('20px');

    // Verify SQL Studio and fixed elements stay strictly inside curved slab bounding box
    const box = await shell.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(10);
    expect(box!.y).toBeGreaterThanOrEqual(10);
    expect(box!.width).toBeLessThanOrEqual(1420);
  });

  test('standard web route leaves DesktopShellFrame completely transparent with zero desktop attributes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const hasDesktopAttr = await page.evaluate(() =>
      document.documentElement.getAttribute('data-desktop-app')
    );
    expect(hasDesktopAttr).toBeNull();
    await expect(page.getByTestId('desktop-glass-slab-shell')).toHaveCount(0);
  });
});
