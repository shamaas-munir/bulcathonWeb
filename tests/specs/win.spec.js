// @ts-check
const { test, expect } = require('@playwright/test');
const { playToWin, getState, readTimerSeconds, crumbCookies } = require('./helpers');

test.describe('Win', () => {
  test('full win shows how you escaped, stats, stops the clock and deletes real cookies', async ({ page, context, isMobile }) => {
    await playToWin(page, { tap: isMobile });

    await expect(page.locator('#screen-win')).toBeVisible();
    await expect(page.locator('#screen-game')).toBeHidden();
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'won');
    await expect(page.locator('#win-title')).toBeVisible();

    const how = page.locator('#win-how');
    await expect(how).toContainText(/7 days/i);
    await expect(how).toContainText(/cache/i);
    await expect(page.locator('#win-verdict')).not.toHaveText(/^\s*$/);

    const stats = page.locator('#win-stats');
    await expect(stats).toBeVisible();
    await expect(stats).toContainText(/time/i);
    await expect(stats).toContainText(/wrong/i);
    await expect(stats).toContainText(/hint/i);
    await expect(stats).toContainText(/\d/);

    // Clock stopped.
    const s1 = await getState(page);
    const t1 = await readTimerSeconds(page);
    await page.waitForTimeout(1_500);
    const s2 = await getState(page);
    expect(await readTimerSeconds(page)).toBe(t1);
    if (s1 && s2) {
      expect(s2.phase).toBe('won');
      expect(s2.remaining).toBe(s1.remaining);
      expect(s2.remaining).toBeGreaterThan(0);
    }

    // Real cookies named crumb* are gone.
    expect((await crumbCookies(context)).map((c) => c.name)).toEqual([]);
    await expect(page.locator('#btn-restart-win')).toBeVisible();
  });
});
