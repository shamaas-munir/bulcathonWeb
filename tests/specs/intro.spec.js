// @ts-check
const { test, expect } = require('@playwright/test');
const { openIntro, getState, readTimerSeconds, press } = require('./helpers');

test.describe('Intro screen', () => {
  test('explains the goal and controls, and the clock does not run before Start', async ({ page }) => {
    await openIntro(page);

    await expect(page.locator('#intro-title')).toContainText('CRUMB');
    const rules = page.locator('.intro-rules');
    await expect(rules).toBeVisible();
    await expect(rules).toContainText(/5:00/);
    await expect(rules).toContainText(/locked/i);
    await expect(rules).toContainText(/fragments/i);
    await expect(rules).toContainText(/hint/i);
    await expect(rules).toContainText(/keyboard|tap|click/i);
    await expect(page.locator('#btn-start')).toContainText(/start/i);

    await page.waitForTimeout(1_500);
    await expect(page.locator('#screen-game')).toBeHidden();
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'intro');
    const state = await getState(page);
    if (state) {
      expect(state.phase).toBe('intro');
      expect(state.remaining).toBe(300);
    }
    expect(await readTimerSeconds(page)).toBe(300);
  });

  test('Start shows the game and the timer counts down from 05:00', async ({ page, isMobile }) => {
    await openIntro(page);
    await press(page.locator('#btn-start'), { tap: isMobile });
    await expect(page.locator('#screen-game')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#screen-intro')).toBeHidden();
    await expect(page.locator('#hud-level')).toHaveText('1');

    const t0 = await readTimerSeconds(page);
    expect(t0).toBeGreaterThanOrEqual(297);
    expect(t0).toBeLessThanOrEqual(300);
    await expect.poll(() => readTimerSeconds(page), { timeout: 10_000 }).toBeLessThan(t0);

    const state = await getState(page);
    if (state) {
      expect(state.phase).toBe('playing');
      expect(state.level).toBe(1);
    }
  });
});
