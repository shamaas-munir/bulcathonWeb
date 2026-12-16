// @ts-check
const { test, expect } = require('@playwright/test');
const {
  openIntro, startGame, solveLevel1, solveLevel2, setRobotView, selectTiles, tile,
  blockAds, closeRealPopups, receiptIsInert, L1_CORRECT,
} = require('./helpers');

test.skip(({ isMobile }) => isMobile, 'Keyboard playthrough is desktop only');

/** Presses Tab until `selector` has focus (bounded). */
async function tabTo(page, selector, max = 40) {
  for (let i = 0; i < max; i++) {
    if (await page.locator(selector).evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Could not reach ${selector} with Tab in ${max} presses`);
}

const activeTileIndex = (page) =>
  page.evaluate(() => {
    const a = /** @type {HTMLElement|null} */ (document.activeElement);
    return a && a.matches('.captcha-tile') ? Number(a.dataset.i) : null;
  });

test.describe('Keyboard only', () => {
  test('full playthrough with Tab / Enter / Space / Esc', async ({ page }) => {
    test.slow();
    await openIntro(page);

    // Intro: reach Start by tabbing.
    await tabTo(page, '#btn-start');
    await page.keyboard.press('Enter');
    await expect(page.locator('#screen-game')).toBeVisible();

    // Level 1: clue via the menu, then toggle tiles with Space and verify with Enter.
    await tabTo(page, '#btn-menu');
    await setRobotView(page, true, { keyboard: true });
    await selectTiles(page, L1_CORRECT, 'keyboard');
    await page.locator('#btn-verify').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#frag-1-value')).toHaveText(/CACHE/);
    await expect(page.locator('#tab-2')).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

    // Level 2: block the ads from the address bar, close each real dialog, answer.
    await expect(page.locator('#popup-layer .popup--real')).toHaveCount(4, { timeout: 20_000 });
    await blockAds(page, { keyboard: true });
    await closeRealPopups(page, { keyboard: true });
    await expect.poll(() => receiptIsInert(page)).toBe(false);
    await page.locator('#answer-2').focus();
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await expect(page.locator('#frag-2-value')).toHaveText(/7\s*DAYS/i);
    await expect(page.locator('#tab-3')).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

    // Level 3: Menu > Settings > Clear browsing data, then configure with Space.
    await page.locator('#btn-menu').focus();
    await page.keyboard.press('Enter');
    await page.locator('#menu-settings').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#drawer-settings')).toBeVisible();
    await page.locator('#btn-open-clear').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#dialog-clear')).toBeVisible();

    await page.locator('#form-3 input[value="week"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#form-3 input[value="week"]')).toBeChecked();
    await page.locator('#form-3 input[value="cache"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#form-3 input[value="cache"]')).toBeChecked();
    await page.locator('#btn-clear-submit').focus();
    await page.keyboard.press('Enter');

    await expect(page.locator('#screen-win')).toBeVisible({ timeout: 20_000 });
    await tabTo(page, '#btn-restart-win');
    await page.keyboard.press('Enter');
    await expect(page.locator('#screen-intro')).toBeVisible();
  });

  test('arrow keys move focus within the CAPTCHA grid; Space and Enter toggle a tile', async ({ page }) => {
    await startGame(page);
    await tile(page, 0).focus();
    expect(await activeTileIndex(page)).toBe(0);

    await page.keyboard.press('ArrowRight');
    expect(await activeTileIndex(page)).toBe(1);
    await page.keyboard.press('ArrowLeft');
    expect(await activeTileIndex(page)).toBe(0);
    await page.keyboard.press('ArrowDown');
    const below = await activeTileIndex(page);
    expect(below, 'ArrowDown should move to a tile in the next row').not.toBeNull();
    expect(/** @type {number} */ (below)).toBeGreaterThan(1);
    await page.keyboard.press('ArrowUp');
    expect(await activeTileIndex(page)).toBe(0);

    await page.keyboard.press('Space');
    await expect(tile(page, 0)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(tile(page, 0)).toHaveAttribute('aria-pressed', 'false');
  });

  test('Ctrl+Shift+Delete opens Clear browsing data on tab 3', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await solveLevel2(page);
    await page.keyboard.press('Control+Shift+Delete');
    await expect(page.locator('#dialog-clear')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#dialog-clear')).toBeHidden();
  });

  test('focus is visible on interactive controls', async ({ page }) => {
    await openIntro(page);
    await tabTo(page, '#btn-start');
    const outline = await page.locator('#btn-start').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), shadow: cs.boxShadow };
    });
    expect((outline.style !== 'none' && outline.width > 0) || outline.shadow !== 'none', JSON.stringify(outline)).toBe(true);
  });
});
