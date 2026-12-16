// @ts-check
const { test, expect } = require('@playwright/test');
const { startGame, solveLevel1, crumbCookies } = require('./helpers');

test.describe('Locked tabs', () => {
  test('tabs 2 and 3 are locked before level 1 is solved', async ({ page, isMobile }) => {
    await startGame(page, { tap: isMobile });
    for (const n of [2, 3]) {
      await expect(page.locator(`#tab-${n}`)).toHaveAttribute('aria-disabled', 'true');
      await expect(page.locator(`#tab-${n}-state`)).toHaveText(/locked/i);
      await expect(page.locator(`#tab-${n}`)).toHaveAttribute('data-state', 'locked');
    }
    await expect(page.locator('#tab-1')).toHaveAttribute('aria-selected', 'true');
  });

  test('clicking a locked tab does not switch the panel', async ({ page, isMobile }) => {
    await startGame(page, { tap: isMobile });
    for (const n of [2, 3]) {
      // aria-disabled makes Playwright treat the tab as disabled; force the press like a real user would.
      if (isMobile) await page.locator(`#tab-${n}`).tap({ force: true });
      else await page.locator(`#tab-${n}`).click({ force: true });
      await page.waitForTimeout(300);
      await expect(page.locator(`#level-${n}`)).toBeHidden();
      await expect(page.locator(`#tab-${n}`)).toHaveAttribute('aria-selected', 'false');
      await expect(page.locator('#level-1')).toBeVisible();
      await expect(page.locator('#tab-1')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#hud-level')).toHaveText('1');
    }
  });

  test('solving level 1 unlocks tab 2, fills fragment 1 with CACHE and keeps tab 3 locked', async ({ page, context, isMobile }) => {
    await startGame(page, { tap: isMobile });
    await solveLevel1(page, { tap: isMobile });

    await expect(page.locator('#tab-2')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#tab-2-state')).not.toHaveText(/locked/i);
    await expect(page.locator('#tab-1')).toHaveAttribute('data-state', 'solved');
    await expect(page.locator('#frag-1')).toHaveAttribute('data-state', 'filled');
    await expect(page.locator('#frag-1-value')).toHaveText(/CACHE/);
    // The selected tiles reveal letters that spell CACHE.
    await expect(page.locator('#captcha')).toHaveClass(/\bis-solved\b/);
    const letters = await page.$$eval('#captcha-grid .captcha-tile', (tiles) =>
      tiles
        .filter((t) => [1, 4, 7, 10, 15].includes(Number(/** @type {HTMLElement} */ (t).dataset.i)))
        .sort((a, b) => Number(/** @type {HTMLElement} */ (a).dataset.i) - Number(/** @type {HTMLElement} */ (b).dataset.i))
        .map((t) => ((t.querySelector('.tile-letter') || {}).textContent || '').trim())
        .join('')
    );
    expect(letters.toUpperCase()).toBe('CACHE');
    await expect(page.locator('#frag-2')).toHaveAttribute('data-state', 'empty');
    await expect(page.locator('#hud-level')).toHaveText('2');

    await expect(page.locator('#tab-3')).toHaveAttribute('aria-disabled', 'true');
    if (isMobile) await page.locator('#tab-3').tap({ force: true });
    else await page.locator('#tab-3').click({ force: true });
    await expect(page.locator('#level-3')).toBeHidden();

    // Feature 2: the fragment is also a real cookie.
    const cookies = await crumbCookies(context);
    const frag = cookies.find((c) => c.name === 'crumb_fragment_1');
    expect(frag, `crumb cookies present: ${JSON.stringify(cookies.map((c) => c.name))}`).toBeTruthy();
    expect(decodeURIComponent(frag.value)).toMatch(/CACHE/);
  });
});
