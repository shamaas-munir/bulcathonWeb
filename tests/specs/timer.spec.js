// @ts-check
const { test, expect } = require('@playwright/test');
const { startGame, solveLevel1, readTimerSeconds, getState } = require('./helpers');

test.describe('Timer', () => {
  test('keeps running across level switches', async ({ page, isMobile }) => {
    await startGame(page, { tap: isMobile });
    const beforeSolve = await readTimerSeconds(page);

    await solveLevel1(page, { tap: isMobile });
    const afterSwitch = await readTimerSeconds(page);
    expect(afterSwitch).toBeLessThan(beforeSolve);

    // Sample on level 2: it must keep decreasing, never jump back up.
    const samples = [afterSwitch];
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(1_100);
      samples.push(await readTimerSeconds(page));
    }
    for (let i = 1; i < samples.length; i++) expect(samples[i]).toBeLessThanOrEqual(samples[i - 1]);
    expect(samples[samples.length - 1]).toBeLessThan(samples[0]);
    await expect(page.locator('#hud-level')).toHaveText('2');
  });

  test('turns urgent under one minute (?seconds=62)', async ({ page }) => {
    await startGame(page, { seconds: 62 });
    const timer = page.locator('#timer');
    const state = await getState(page);
    const now = state ? state.remaining : await readTimerSeconds(page);
    if (now > 60) await expect(timer).not.toHaveClass(/\bis-urgent\b/);

    await expect(timer).toHaveClass(/\bis-urgent\b/, { timeout: 15_000 });
    await expect(page.locator('#timer-warning')).toBeVisible();
    await expect(page.locator('#timer-warning')).toContainText(/minute/i);
  });

  test('document.title shows the remaining time while playing', async ({ page }) => {
    await startGame(page);
    await expect(page).toHaveTitle(/\d{1,2}:\d{2}/);
  });
});
