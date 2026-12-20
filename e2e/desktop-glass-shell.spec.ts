import { test, expect } from '@playwright/test';

test.describe('Phase 2: Desktop 20px Curved Refractive Glass Slab Shell', () => {
  test('renders ModernStudioShell cleanly inside 20px Mac-style glass slab frame with zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?desktopPreview=1');

    const shell = page.getByTestId('desktop-glass-slab-shell');
    await expect(shell).toBeVisible({ timeout: 10000 });

    const desktopApp = await page.evaluate(() =>
      document.documentElement.getAttribute('data-desktop-app')
    );
    expect(desktopApp).toBe('1');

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

    // Verify ModernStudioShell stays strictly inside desktop-slab-content at 1440x900 and 1080x700
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1080, height: 700 },
    ]) {
      await page.setViewportSize(vp);
      const studio = page.locator('.ex-studio');
      await expect(studio).toBeVisible({ timeout: 10000 });

      const contentBox = await page.locator('.desktop-slab-content').boundingBox();
      const studioBox = await studio.boundingBox();
      const statusBox = await page.locator('.ex-statusbar').boundingBox();

      expect(contentBox).toBeTruthy();
      expect(studioBox).toBeTruthy();
      expect(statusBox).toBeTruthy();

      expect(studioBox!.x).toBeGreaterThanOrEqual(contentBox!.x - 1);
      expect(studioBox!.y).toBeGreaterThanOrEqual(contentBox!.y - 1);
      expect(studioBox!.x + studioBox!.width).toBeLessThanOrEqual(contentBox!.x + contentBox!.width + 1);
      expect(studioBox!.y + studioBox!.height).toBeLessThanOrEqual(contentBox!.y + contentBox!.height + 1);
      expect(statusBox!.y + statusBox!.height).toBeLessThanOrEqual(contentBox!.y + contentBox!.height + 1);
    }

    const box = await shell.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(10);
    expect(box!.y).toBeGreaterThanOrEqual(10);
    expect(box!.width).toBeLessThanOrEqual(1420);
  });

  test('classic mode keeps IDE window, taskbar, and icon grid strictly inside 20px glass slab frame', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('exnihilo_active_theme', 'win95-classic');
      } catch {}
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?desktopPreview=1&mode=classic');

    const shell = page.getByTestId('desktop-glass-slab-shell');
    await expect(shell).toBeVisible({ timeout: 10000 });

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1080, height: 700 },
    ]) {
      await page.setViewportSize(vp);
      const ide = page.locator('#ide-window');
      await expect(ide).toBeVisible({ timeout: 10000 });

      const contentBox = await page.locator('.desktop-slab-content').boundingBox();
      const ideBox = await ide.boundingBox();
      const taskbarBox = await page.locator('.win95-taskbar').boundingBox();
      const iconGridBox = await page.locator('.win95-icon-grid').boundingBox();
      const badgeBox = await page.locator('.win95-3d-badge').boundingBox();

      expect(contentBox).toBeTruthy();
      expect(ideBox).toBeTruthy();
      expect(taskbarBox).toBeTruthy();
      expect(iconGridBox).toBeTruthy();
      expect(badgeBox).toBeTruthy();

      expect(ideBox!.x).toBeGreaterThanOrEqual(contentBox!.x - 1);
      expect(ideBox!.y).toBeGreaterThanOrEqual(contentBox!.y - 1);
      expect(ideBox!.x + ideBox!.width).toBeLessThanOrEqual(contentBox!.x + contentBox!.width + 1);
      expect(ideBox!.y + ideBox!.height).toBeLessThanOrEqual(taskbarBox!.y + 1);
      expect(taskbarBox!.x + taskbarBox!.width).toBeLessThanOrEqual(contentBox!.x + contentBox!.width + 1);
      expect(taskbarBox!.y + taskbarBox!.height).toBeLessThanOrEqual(contentBox!.y + contentBox!.height + 1);

      // Zero overlap between left desktop shortcut columns and centerpiece quick-launch card
      expect(badgeBox!.x).toBeGreaterThanOrEqual(iconGridBox!.x + iconGridBox!.width - 1);
      expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(contentBox!.x + contentBox!.width + 1);
    }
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

  test('renders Restart to Update pill cleanly in the desktop top bar when an update is ready', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?desktopPreview=1&mockUpdate=2.1.1');
    const restartBtn = page.getByTestId('desktop-btn-restart-update');
    await expect(restartBtn).toBeVisible({ timeout: 10000 });
    await expect(restartBtn).toContainText('v2.1.1 Ready');
    await expect(restartBtn).toContainText('Restart to Update');
  });
});
