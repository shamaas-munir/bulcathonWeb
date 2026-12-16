// @ts-check
const { test, expect } = require('@playwright/test');
const { collectConsoleErrors, playToWin, startGame } = require('./helpers');

test.describe('Console', () => {
  test('no console errors or page errors through a full playthrough and restart', async ({ page, isMobile }) => {
    const consoleErrors = collectConsoleErrors(page);
    await playToWin(page, { tap: isMobile, with3D: true });
    await page.waitForTimeout(1_500); // win scene renders
    await page.locator('#btn-restart-win').click();
    await expect(page.locator('#screen-intro')).toBeVisible();
    await page.waitForTimeout(800);
    if (consoleErrors.cdnFailed) test.info().annotations.push({ type: 'note', description: 'Three.js CDN unreachable (offline); CDN errors ignored.' });
    consoleErrors.assertClean();
  });

  test('no console errors on timeout', async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page);
    await startGame(page, { seconds: 3, with3D: true });
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    consoleErrors.assertClean();
  });
});
