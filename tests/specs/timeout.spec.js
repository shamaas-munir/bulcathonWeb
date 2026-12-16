// @ts-check
const { test, expect } = require('@playwright/test');
const {
  startGame, solveLevel1, solveLevel2, openClearDialog, getState, isHiddenOrInert,
} = require('./helpers');

/** Fires every "win-ish" action programmatically, bypassing the UI. */
async function attemptLateActions(page) {
  return page.evaluate(() => {
    const log = [];
    const tryIt = (name, fn) => { try { fn(); log.push(`${name}: ok`); } catch (e) { log.push(`${name}: ${e}`); } };
    const $ = (s) => /** @type {any} */ (document.querySelector(s));

    tryIt('captcha select + verify', () => {
      [1, 4, 7, 10, 15].forEach((i) => $(`#captcha-grid .captcha-tile[data-i="${i}"]`).click());
      $('#btn-verify').click();
    });
    tryIt('block pop-ups click', () => $('#btn-block-popups').click());
    tryIt('answer-2 submit', () => { $('#answer-2').value = '7'; $('#form-2').requestSubmit(); });
    tryIt('set week + cache', () => {
      const w = $('#form-3 input[value="week"]'); w.disabled = false; w.checked = true;
      document.querySelectorAll('#form-3 input[name="item"]').forEach((b) => { /** @type {any} */ (b).checked = false; });
      const c = $('#form-3 input[value="cache"]'); c.disabled = false; c.checked = true;
    });
    tryIt('form-3 requestSubmit', () => $('#form-3').requestSubmit($('#btn-clear-submit')));
    tryIt('btn-clear-submit click', () => $('#btn-clear-submit').click());
    tryIt('form-3 dispatch submit', () => $('#form-3').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    tryIt('tab-3 click', () => $('#tab-3').click());
    return log;
  });
}

async function expectStillTimedOut(page) {
  await page.waitForTimeout(1_500);
  await expect(page.locator('#screen-win')).toBeHidden();
  await expect(page.locator('#screen-timeout')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'timeout');
  const state = await getState(page);
  if (state) expect(state.phase).toBe('timeout');
}

test.describe('Timeout', () => {
  test('?seconds=3 ends in the timeout screen with the game disabled', async ({ page }) => {
    await startGame(page, { seconds: 3 });
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#timeout-title')).toContainText('00:00');
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'timeout');
    await expect(page.locator('#btn-restart-timeout')).toBeVisible();

    for (const sel of ['#btn-verify', '#captcha-grid', '#answer-2', '#btn-menu', '#btn-hint', '#tab-1', '#btn-clear-submit']) {
      expect(await isHiddenOrInert(page, sel), `${sel} should be hidden or inert after timeout`).toBe(true);
    }
    // A real user click cannot reach the game.
    await page.locator('#btn-verify').click({ timeout: 1_500 }).catch(() => {});
    await expect(page.locator('#screen-timeout')).toBeVisible();
  });

  test('programmatic submits after timeout never win', async ({ page }) => {
    await startGame(page, { seconds: 3 });
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 20_000 });
    const log = await attemptLateActions(page);
    test.info().annotations.push({ type: 'late-actions', description: log.join(' | ') });
    await expectStillTimedOut(page);
  });

  test('a late submit with the correct answer ready in level 3 never wins', async ({ page }) => {
    test.slow();
    await startGame(page, { seconds: 25 });
    await solveLevel1(page);
    await solveLevel2(page);
    await openClearDialog(page);
    await page.locator('#form-3 input[name="range"][value="week"]').check();
    await page.locator('#form-3 input[name="item"][value="cache"]').check();

    // Do NOT submit: wait for the clock to run out with the answer ready.
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 35_000 });

    // Try the real submit button (forced), then everything programmatically.
    await page.locator('#btn-clear-submit').click({ force: true, timeout: 2_000 }).catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
    await attemptLateActions(page);
    await expectStillTimedOut(page);
  });
});
