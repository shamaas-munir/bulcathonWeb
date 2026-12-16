// @ts-check
const { test, expect } = require('@playwright/test');
const {
  startGame, solveLevel1, solveLevel2, solveLevel3, readTimerSeconds, getState,
  crumbCookies, selectedTiles, L3_ITEMS,
} = require('./helpers');

/** Everything that Restart must put back (checked on the hidden game DOM too). */
async function expectFreshGameDom(page) {
  for (const n of [1, 2]) {
    await expect(page.locator(`#frag-${n}`)).toHaveAttribute('data-state', 'empty');
    await expect(page.locator(`#frag-${n}-value`)).toHaveText('empty');
  }
  for (const n of [2, 3]) {
    await expect(page.locator(`#tab-${n}`)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator(`#tab-${n}-state`)).toHaveText(/locked/i);
  }
  await expect(page.locator('#tab-1')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#hint-box')).toBeHidden();
  await expect(page.locator('#btn-hint')).toHaveAttribute('aria-expanded', 'false');
  // Tab 1: robot view off, no tile selected, not solved.
  await expect(page.locator('#menu-robot')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#captcha')).not.toHaveClass(/\bis-robot\b/);
  await expect(page.locator('#captcha')).not.toHaveClass(/\bis-solved\b/);
  expect(await selectedTiles(page)).toEqual([]);
  // Tab 2: no pop-ups, pop-up icon hidden.
  await expect(page.locator('#popup-layer > *')).toHaveCount(0);
  await expect(page.locator('#btn-popups')).toBeHidden();
  await expect(page.locator('#answer-2')).toHaveValue('');
  await expect(page.locator('#answer-2-feedback')).toHaveText(/^\s*$/);
  await expect(page.locator('#clear-feedback')).toHaveText(/^\s*$/);
  for (const item of L3_ITEMS) {
    await expect(page.locator(`#form-3 input[name="item"][value="${item}"]`)).not.toBeChecked();
  }
  await expect(page.locator('#form-3 input[name="range"]:checked')).toHaveCount(0);
  await expect(page.locator('#dialog-clear')).toBeHidden();
  for (const d of ['#drawer-popups', '#drawer-site', '#drawer-settings', '#menu']) {
    await expect(page.locator(d)).toBeHidden();
  }
}

test.describe('Restart', () => {
  test('after a win, restart returns to the intro and resets everything', async ({ page, context }) => {
    await startGame(page);
    await page.locator('#btn-hint').click(); // use a hint so there is something to reset
    await expect(page.locator('#hint-box')).toBeVisible();
    await solveLevel1(page);
    await solveLevel2(page);
    await solveLevel3(page);

    await page.locator('#btn-restart-win').click();
    await expect(page.locator('#screen-intro')).toBeVisible();
    await expect(page.locator('#screen-win')).toBeHidden();
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'intro');

    // The clock must not restart until Start.
    await page.waitForTimeout(1_200);
    await expect(page.locator('#screen-game')).toBeHidden();
    expect((await crumbCookies(context)).map((c) => c.name)).toEqual([]);

    await page.locator('#btn-start').click();
    await expect(page.locator('#screen-game')).toBeVisible();
    const t = await readTimerSeconds(page);
    expect(t).toBeGreaterThanOrEqual(297);
    expect(t).toBeLessThanOrEqual(300);
    await expect(page.locator('#hud-level')).toHaveText('1');
    await expect(page.locator('#level-1')).toBeVisible();
    await expectFreshGameDom(page);

    const state = await getState(page);
    if (state) {
      expect(state.phase).toBe('playing');
      expect(state.level).toBe(1);
      expect(state.hintsUsed).toBe(0);
      expect(state.wrong).toBe(0);
      const frags = state.fragments && typeof state.fragments === 'object' ? Object.values(state.fragments) : [];
      expect(frags.filter(Boolean), 'fragments in state after restart').toEqual([]);
    }
  });

  test('after a timeout, restart returns to the intro and resets everything', async ({ page, context }) => {
    const SECONDS = 10;
    await startGame(page, { seconds: SECONDS });
    await solveLevel1(page); // earn a fragment so we can see it reset
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: SECONDS * 1000 + 5_000 });

    await page.locator('#btn-restart-timeout').click();
    await expect(page.locator('#screen-intro')).toBeVisible();
    await expect(page.locator('#screen-timeout')).toBeHidden();
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'intro');
    await page.waitForTimeout(1_200);
    await expect(page.locator('#screen-game')).toBeHidden();
    expect((await crumbCookies(context)).map((c) => c.name)).toEqual([]);

    // Resets happen on Restart, so check the (hidden) game DOM before Start.
    await expectFreshGameDom(page);

    await page.locator('#btn-start').click();
    await expect(page.locator('#screen-game')).toBeVisible();
    // With the debug param the clock may reset to N seconds instead of 05:00; either way it is fresh.
    const t = await readTimerSeconds(page);
    expect([300, SECONDS].some((v) => t <= v && t >= v - 2), `timer after restart was ${t}s`).toBe(true);
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'playing');
  });
});
