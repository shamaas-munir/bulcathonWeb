// @ts-check
const { test, expect } = require('@playwright/test');
const {
  openIntro, startGame, solveLevel1, solveLevel2, solveLevel3, openClearDialog, horizontalOverflow,
  setRobotView, waitForPopupStorm,
} = require('./helpers');

test.skip(({ isMobile }) => !isMobile, 'Touch playthrough is mobile only');

const TAP = { tap: true };

async function expectNoHorizontalOverflow(page, where) {
  const overflow = await horizontalOverflow(page);
  expect(overflow, `${where}: page is ${overflow}px wider than the viewport`).toBeLessThanOrEqual(1);
}

/** Every visible .btn / .icon-btn must be at least 40x40 CSS px. */
async function expectTapTargets(page, where) {
  const small = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('.btn, .icon-btn').forEach((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || el.closest('[hidden]')) return;
      if (r.width < 40 || r.height < 40) {
        out.push(`${el.id ? '#' + el.id : el.className} (${el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30)}): ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    });
    return out;
  });
  expect(small, `${where}: tap targets smaller than 40x40:\n  ${small.join('\n  ')}`).toEqual([]);
}

test.describe('Mobile touch (360x740)', () => {
  test('full playthrough with taps, no horizontal overflow, big tap targets', async ({ page }) => {
    test.slow();
    await openIntro(page);
    await expectNoHorizontalOverflow(page, 'intro');
    await expectTapTargets(page, 'intro');

    await page.locator('#btn-start').tap();
    await expect(page.locator('#screen-game')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'level 1');
    await expectTapTargets(page, 'level 1');

    await setRobotView(page, true, TAP);
    await expectNoHorizontalOverflow(page, 'level 1 robot view');

    await solveLevel1(page, TAP);
    await waitForPopupStorm(page);
    await expectNoHorizontalOverflow(page, 'level 2 pop-up storm');
    await expectTapTargets(page, 'level 2 pop-up storm');

    await page.locator('#btn-popups').tap();
    await expect(page.locator('#drawer-popups')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'pop-ups drawer');
    await page.locator('#drawer-popups [data-close]').tap();
    await expect(page.locator('#drawer-popups')).toBeHidden();

    await solveLevel2(page, TAP);
    await expectNoHorizontalOverflow(page, 'level 3');
    await expectTapTargets(page, 'level 3');

    await openClearDialog(page, TAP);
    await expectNoHorizontalOverflow(page, 'clear dialog');
    await expectTapTargets(page, 'clear dialog');

    await solveLevel3(page, TAP);
    await expectNoHorizontalOverflow(page, 'win');
    await expectTapTargets(page, 'win');

    await page.locator('#btn-restart-win').tap();
    await expect(page.locator('#screen-intro')).toBeVisible();
  });

  test('timeout screen fits the viewport', async ({ page }) => {
    await startGame(page, { seconds: 3, tap: true });
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 20_000 });
    await expectNoHorizontalOverflow(page, 'timeout');
    await expectTapTargets(page, 'timeout');
  });

  test('level and time are visible in the HUD on a phone', async ({ page }) => {
    await startGame(page, TAP);
    for (const sel of ['#hud-level', '#timer', '#frag-1', '#frag-2']) {
      await expect(page.locator(sel)).toBeInViewport();
    }
  });
});
