// @ts-check
// Saves review screenshots to tests/screenshots/<project>/NN-name.png.
// These are not compared automatically: open them and check them by eye.
const { test, expect } = require('@playwright/test');
const {
  openIntro, startGame, solveLevel1, setRobotView, selectTiles, waitForPopupStorm, blockAds,
  closeRealPopups, submitAnswer2, openClearDialog, solveLevel3, screenshotPath, L1_CORRECT,
} = require('./helpers');

const RENDER_WAIT = 1_200; // 3D tin + level-enter animations

async function snap(page, testInfo, name) {
  await page.waitForTimeout(RENDER_WAIT);
  await page.screenshot({ path: screenshotPath(testInfo, name), fullPage: true });
}

test.describe('Visual review screenshots', () => {
  test('intro through win', async ({ page }, testInfo) => {
    test.slow();
    await openIntro(page, { with3D: true });
    await snap(page, testInfo, '01-intro');

    await page.locator('#btn-start').click();
    await expect(page.locator('#screen-game')).toBeVisible();
    await snap(page, testInfo, '02-level1-captcha');

    await page.locator('#btn-menu').click();
    await expect(page.locator('#menu')).toBeVisible();
    await snap(page, testInfo, '03-level1-menu');
    await page.keyboard.press('Escape');

    await setRobotView(page, true);
    await selectTiles(page, L1_CORRECT.slice(0, 3));
    await snap(page, testInfo, '04-level1-robot-view');

    await solveLevel1(page);
    await waitForPopupStorm(page);
    await snap(page, testInfo, '05-level2-popup-storm');

    await page.locator('#btn-popups').click();
    await expect(page.locator('#drawer-popups')).toBeVisible();
    await snap(page, testInfo, '06-level2-popups-drawer');
    await page.keyboard.press('Escape');

    await blockAds(page);
    await snap(page, testInfo, '07-level2-real-dialogs');
    await closeRealPopups(page);
    await snap(page, testInfo, '08-level2-receipt');

    await submitAnswer2(page, '7');
    await expect(page.locator('#tab-3')).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
    await snap(page, testInfo, '09-level3');
    await openClearDialog(page);
    await snap(page, testInfo, '10-level3-dialog');

    await solveLevel3(page);
    await snap(page, testInfo, '11-win');
  });

  test('timeout', async ({ page }, testInfo) => {
    await startGame(page, { seconds: 3, with3D: true });
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 20_000 });
    await snap(page, testInfo, '12-timeout');
  });
});
