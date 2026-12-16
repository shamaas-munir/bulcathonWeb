// @ts-check
const { test, expect } = require('@playwright/test');
const {
  startGame, solveLevel1, solveLevel2, submitAnswer2, submitClear, solveLevel3, openClearDialog,
  setRobotView, selectTiles, clearPopups, getState, L1_CORRECT, L1_TRAPS,
} = require('./helpers');

test.describe('Wrong answers give feedback, allow retry and keep fragments', () => {
  test('level 1: verifying a selection with a trap tile is rejected, then retry works', async ({ page }) => {
    await startGame(page);
    await setRobotView(page, true);

    // All five cookies plus one trap.
    await selectTiles(page, [...L1_CORRECT, L1_TRAPS[0]]);
    await page.locator('#btn-verify').click();
    await expect(page.locator('#crumb-says')).toContainText(/You selected/i);
    await expect(page.locator('#captcha')).not.toHaveClass(/\bis-solved\b/);
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'playing');
    await expect(page.locator('#tab-2')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#frag-1-value')).toHaveText('empty');

    // Only the traps (what a human would pick).
    await selectTiles(page, L1_TRAPS);
    await page.locator('#btn-verify').click();
    await expect(page.locator('#crumb-says')).toContainText(/You selected/i);
    await expect(page.locator('#frag-1-value')).toHaveText('empty');

    const state = await getState(page);
    if (state) expect(state.wrong).toBeGreaterThanOrEqual(2);

    await solveLevel1(page);
  });

  test('level 2: empty, 9 (bake date), 16 (today), 12 and 17 are rejected; fragment 1 is kept', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await clearPopups(page);
    const feedback = page.locator('#answer-2-feedback');
    const texts = {};

    for (const value of ['', '12', '9', '16', '17']) {
      await submitAnswer2(page, value);
      await expect(feedback, `answer "${value}"`).toHaveAttribute('data-tone', 'error');
      await expect(feedback, `answer "${value}"`).not.toHaveText(/^\s*$/);
      texts[value] = (await feedback.textContent()) || '';
      await expect(page.locator('#app')).toHaveAttribute('data-phase', 'playing');
      await expect(page.locator('#frag-1-value')).toHaveText(/CACHE/);
      await expect(page.locator('#frag-2-value')).toHaveText('empty');
      await expect(page.locator('#tab-3')).toHaveAttribute('aria-disabled', 'true');
    }
    // 9 and 16 get their own, special replies.
    expect(texts['9'], 'feedback for 9 should differ from a generic wrong answer').not.toBe(texts['12']);
    expect(texts['16'], 'feedback for 16 should differ from a generic wrong answer').not.toBe(texts['12']);
    expect(texts['9']).not.toBe(texts['16']);

    await submitAnswer2(page, '7');
    await expect(page.locator('#frag-2-value')).toHaveText(/7\s*DAYS/i);
    await expect(page.locator('#tab-3')).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
    await expect(page.locator('#frag-1-value')).toHaveText(/CACHE/);
  });

  test('level 3: wrong combinations are rejected with feedback, then the right one wins', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await solveLevel2(page);
    const feedback = page.locator('#clear-feedback');

    /** @type {Array<{label: string, range: string|null, items: string[], says?: RegExp}>} */
    const combos = [
      { label: 'no range, cache', range: null, items: ['cache'] },
      { label: 'hour + cache', range: 'hour', items: ['cache'], says: /older/i },
      { label: '24h + cache', range: 'day', items: ['cache'], says: /older/i },
      { label: 'week + cookies', range: 'week', items: ['cookies'], says: /cookie jar/i },
      { label: 'week + cache + passwords', range: 'week', items: ['cache', 'passwords'], says: /own stuff/i },
      { label: 'week, nothing ticked', range: 'week', items: [] },
    ];

    for (const c of combos) {
      await submitClear(page, c);
      await expect(feedback, c.label).toHaveAttribute('data-tone', 'error');
      await expect(feedback, c.label).not.toHaveText(/^\s*$/);
      if (c.says) await expect(feedback, c.label).toContainText(c.says);
      await expect(page.locator('#screen-win'), c.label).toBeHidden();
      await expect(page.locator('#app'), c.label).toHaveAttribute('data-phase', 'playing');
      await expect(page.locator('#frag-1-value')).toHaveText(/CACHE/);
      await expect(page.locator('#frag-2-value')).toHaveText(/7\s*DAYS/i);
    }

    await solveLevel3(page);
    const state = await getState(page);
    if (state) expect(state.wrong).toBeGreaterThanOrEqual(combos.length);
  });

  test('level 3: "All time" is locked by CRUMB', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await solveLevel2(page);
    await openClearDialog(page);
    await expect(page.locator('#form-3 input[name="range"][value="all"]')).toBeDisabled();
    await expect(page.locator('#dialog-clear')).toContainText(/locked by crumb/i);
  });
});
