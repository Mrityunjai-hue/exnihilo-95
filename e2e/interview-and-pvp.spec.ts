import { test, expect, Page } from '@playwright/test';

async function openChallengeArenaDesktop(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?mode=classic');
  await page.waitForTimeout(3200);

  const welcomeWindow = page.locator('div.win95-window').filter({ hasText: 'Welcome to ExNihilo 95' });
  if (await welcomeWindow.isVisible().catch(() => false)) {
    const actionBtn = welcomeWindow.locator('button:has-text("Launch IDE"), button.win95-btn-titlebar').first();
    await actionBtn.click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // Open SQL Challenge Arena cleanly via Tools menu
  await page.locator('span').filter({ hasText: /^Tools$/ }).first().click({ force: true });
  await page.locator('.win95-dropdown-item:has-text("SQL Challenge Arena")').first().click({ force: true });
  await expect(page.locator('#challenges-window')).toBeVisible({ timeout: 10000 });
}

test.describe('PC-Only Mock Interview & Friend PvP Arena', () => {
  test('Desktop Mock Interview persists across reload and produces Hiring Debrief', async ({ page }) => {
    await openChallengeArenaDesktop(page);

    await page.getByTestId('arena-tab-interview').click();
    await page.getByTestId('btn-start-interview').click();

    await expect(page.getByTestId('interview-countdown')).toBeVisible({ timeout: 10000 });

    // Persist open challenge window + reload page -> interview session must recover seamlessly
    await page.reload();
    await page.waitForTimeout(3000);
    if (!(await page.locator('#challenges-window').isVisible().catch(() => false))) {
      await openChallengeArenaDesktop(page);
      await page.getByTestId('arena-tab-interview').click();
    }
    await expect(page.getByTestId('interview-countdown')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('btn-finish-interview').click();
    await expect(page.getByText('Interview Complete')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Save PNG Scorecard')).toBeVisible();
  });

  test('Desktop PvP allows Custom Name + Vector Avatar and renders 3-Band Race Screen cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?pvp=XNH-999');
    await expect(page.locator('#challenges-window')).toBeVisible({ timeout: 12000 });

    const nameInput = page.getByTestId('pvp-name-input');
    await expect(nameInput).toBeVisible();
    await nameInput.fill('ElenaDB');
    await page.getByTestId('pvp-avatar-retro-wizard').click();

    await page.getByTestId('btn-pvp-rival-bot').click();
    await expect(page.getByTestId('pvp-countdown-number')).toBeVisible({ timeout: 5000 });

    // After 3s countdown, all 3 uncluttered bands appear in order
    await expect(page.getByTestId('pvp-live-match-screen')).toBeVisible({ timeout: 12000 });
    const band1 = page.getByTestId('pvp-band-1-scoreboard');
    const band2 = page.getByTestId('pvp-band-2-question');
    const band3 = page.getByTestId('pvp-band-3-editor');
    await expect(band1).toBeVisible();
    await expect(band2).toBeVisible();
    await expect(band3).toBeVisible();
    await expect(band1).toContainText('ElenaDB');
    await expect(band1).toContainText('KernelBot');

    // Verify strict vertical order: Band 1 above Band 2 above Band 3
    const b1 = await band1.boundingBox();
    const b2 = await band2.boundingBox();
    const b3 = await band3.boundingBox();
    expect(b1 && b2 && b3 && b1.y < b2.y && b2.y < b3.y).toBeTruthy();
  });

  test('Mobile screens show clean Desktop Required prompt when opening PvP link instead of cramming UI', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?pvp=XNH-999');
    await expect(page.getByText('Desktop PC Required for PvP & Interview Mode')).toBeVisible({ timeout: 10000 });
  });
});
