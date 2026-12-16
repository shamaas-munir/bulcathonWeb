// @ts-check
const { test, expect } = require('@playwright/test');
const {
  startGame, solveLevel1, solveLevel2, getState, tile, setRobotView, L1_CORRECT, L1_ALT,
  realPopups, adPopups, waitForPopupStorm, receiptIsInert, blockAds,
} = require('./helpers');

/** Toggles the hint for the current level and returns its text. */
async function toggleHint(page) {
  const btn = page.locator('#btn-hint');
  const box = page.locator('#hint-box');
  await expect(box).toBeHidden();
  await expect(btn).toHaveAttribute('aria-expanded', 'false');

  await btn.click();
  await expect(box).toBeVisible();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#hint-text')).not.toHaveText(/^\s*$/);
  const text = (await page.locator('#hint-text').textContent()) || '';

  await btn.click();
  await expect(box).toBeHidden();
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  return text;
}

test.describe('Clues and hints', () => {
  test('each level has its own hint that toggles and never gives the answer', async ({ page }) => {
    await startGame(page);
    const h1 = await toggleHint(page);
    expect(h1).not.toMatch(/CACHE/);

    await solveLevel1(page);
    const h2 = await toggleHint(page);
    expect(h2).not.toMatch(/\b(7|seven)\b/i);
    expect(h2).not.toBe(h1);

    await solveLevel2(page);
    const h3 = await toggleHint(page);
    expect(h3).toMatch(/settings/i);
    expect(h3).not.toBe(h2);

    const state = await getState(page);
    if (state) expect(state.hintsUsed).toBeGreaterThanOrEqual(3);
  });

  test('tab 1 clue: Menu > View as robot reveals the alt texts', async ({ page }) => {
    await startGame(page);
    const robot = page.locator('#menu-robot');
    await expect(robot).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#captcha')).not.toHaveClass(/\bis-robot\b/);
    const humanLabel = await tile(page, 1).getAttribute('aria-label');

    await page.locator('#btn-menu').click();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#btn-menu')).toHaveAttribute('aria-expanded', 'true');
    await expect(robot).toHaveAttribute('role', 'menuitemcheckbox');
    await robot.click();
    await expect(robot).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#captcha')).toHaveClass(/\bis-robot\b/);
    for (const i of L1_CORRECT) await expect(tile(page, i)).toHaveAttribute('aria-label', L1_ALT[i]);
    expect(await tile(page, 1).getAttribute('aria-label')).not.toBe(humanLabel);
    if (await page.locator('#menu').isVisible()) await page.keyboard.press('Escape');

    // It toggles back off.
    await setRobotView(page, false);
  });

  test('tab 2: the pop-up storm covers the receipt until it is cleared', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await waitForPopupStorm(page);
    expect(await receiptIsInert(page)).toBe(true);
  });

  test('tab 2: a fake × spawns two more ads, capped at 14', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await waitForPopupStorm(page);

    const ads = adPopups(page);
    await ads.last().locator('[data-act="fake"]').click();
    await expect(ads).toHaveCount(7);

    for (let guard = 0; guard < 10 && (await ads.count()) < 14; guard++) {
      await ads.last().locator('[data-act="fake"]').click();
    }
    await expect(ads).toHaveCount(14);
    await ads.last().locator('[data-act="fake"]').click();
    await page.waitForTimeout(400);
    await expect(ads).toHaveCount(14);
    await expect(realPopups(page)).toHaveCount(4);
  });

  test('tab 2 clue: the pop-up icon opens pop-up settings and blocking removes every ad', async ({ page }) => {
    await startGame(page);
    await expect(page.locator('#btn-popups')).toBeHidden(); // not on tab 1
    await solveLevel1(page);
    await waitForPopupStorm(page);

    const btn = page.locator('#btn-popups');
    await expect(btn).toBeVisible();
    await expect(page.locator('#popups-count')).toHaveText(/[1-9]/);
    await btn.click();
    await expect(page.locator('#drawer-popups')).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer-popups')).toBeHidden();

    await blockAds(page);
    await expect(adPopups(page)).toHaveCount(0);
    await expect(realPopups(page)).toHaveCount(4); // real dialogs still show
    await expect(btn).toBeHidden();
  });

  test('Site information drawer (padlock) opens and closes', async ({ page }) => {
    await startGame(page);
    const lock = page.locator('#btn-site-info');
    await lock.click();
    const drawer = page.locator('#drawer-site');
    await expect(drawer).toBeVisible();
    await expect(lock).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(lock).toHaveAttribute('aria-expanded', 'false');
  });

  test('Settings drawer offers Clear browsing data', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await solveLevel2(page);
    await page.locator('#btn-menu').click();
    await page.locator('#menu-settings').click();
    const drawer = page.locator('#drawer-settings');
    await expect(drawer).toBeVisible();
    await expect(page.locator('#btn-open-clear')).toContainText(/clear browsing data/i);
    await page.locator('#btn-open-clear').click();
    await expect(page.locator('#dialog-clear')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#dialog-clear')).toBeHidden();
  });

  test('Esc closes the menu and each drawer', async ({ page }) => {
    await startGame(page);

    await page.locator('#btn-menu').click();
    await expect(page.locator('#menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.locator('#btn-menu')).toHaveAttribute('aria-expanded', 'false');

    await page.locator('#btn-site-info').click();
    await expect(page.locator('#drawer-site')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer-site')).toBeHidden();

    await page.locator('#btn-menu').click();
    await page.locator('#menu-settings').click();
    await expect(page.locator('#drawer-settings')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer-settings')).toBeHidden();
  });

  test('loop buttons make CRUMB taunt instead of leaving', async ({ page }) => {
    await startGame(page);
    const says = page.locator('#crumb-says');
    for (const sel of ['#btn-close-tab', '#btn-back', '#btn-reload']) {
      const before = (await says.textContent()) || '';
      await page.locator(sel).click();
      await expect(says, `${sel} should change CRUMB's line`).not.toHaveText(before);
      await expect(page.locator('#app')).toHaveAttribute('data-phase', 'playing');
    }
    await expect(page).toHaveURL(/localhost:4173/);
  });
});
