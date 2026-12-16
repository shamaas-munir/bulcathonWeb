// @ts-check
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const {
  openIntro, startGame, solveLevel1, solveLevel2, solveLevel3, openClearDialog,
  setRobotView, waitForPopupStorm,
} = require('./helpers');

const BLOCKING = ['serious', 'critical'];

/** Runs axe and fails with a readable list of serious/critical violations. */
async function expectNoSeriousViolations(page, label) {
  await page.waitForTimeout(1_300); // let level-enter / flip animations settle
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter((v) => BLOCKING.includes(v.impact || ''));
  const report = blocking
    .map((v) => {
      const nodes = v.nodes.slice(0, 6).map((n) => `      - ${n.target.join(' ')}\n        ${(n.failureSummary || '').replace(/\n/g, '\n        ')}`).join('\n');
      return `  [${v.impact}] ${v.id}: ${v.help}\n    ${v.helpUrl}\n${nodes}`;
    })
    .join('\n');
  expect(blocking.map((v) => v.id), `axe (${label}) found serious/critical violations:\n${report}`).toEqual([]);
}

test.describe('Accessibility (axe-core)', () => {
  test('intro', async ({ page }) => {
    await openIntro(page);
    await expectNoSeriousViolations(page, 'intro');
  });

  // Split per level so each test stays well inside the 5-minute game clock on a slow CPU.
  test('level 1: grid, menu, robot view, hint', async ({ page }) => {
    test.slow();
    await startGame(page);
    await expectNoSeriousViolations(page, 'level 1');

    await page.locator('#btn-menu').click();
    await expect(page.locator('#menu')).toBeVisible();
    await expectNoSeriousViolations(page, 'menu open');
    await page.keyboard.press('Escape');
    await setRobotView(page, true);
    await expectNoSeriousViolations(page, 'level 1 robot view');

    await page.locator('#btn-hint').click();
    await expect(page.locator('#hint-box')).toBeVisible();
    await expectNoSeriousViolations(page, 'level 1 with hint');
  });

  test('level 2: pop-up storm and drawers', async ({ page }) => {
    test.slow();
    await startGame(page);
    await solveLevel1(page);
    await waitForPopupStorm(page);
    await expectNoSeriousViolations(page, 'level 2 pop-up storm');
    await page.locator('#btn-popups').click();
    await expect(page.locator('#drawer-popups')).toBeVisible();
    await expectNoSeriousViolations(page, 'pop-ups drawer');
    await page.keyboard.press('Escape');
    await page.locator('#btn-site-info').click();
    await expect(page.locator('#drawer-site')).toBeVisible();
    await expectNoSeriousViolations(page, 'site drawer');
  });

  test('level 3 and the clear dialog', async ({ page }) => {
    test.slow();
    await startGame(page);
    await solveLevel1(page);
    await solveLevel2(page);
    await expectNoSeriousViolations(page, 'level 3');
    await openClearDialog(page);
    await expectNoSeriousViolations(page, 'clear dialog');
  });

  test('win', async ({ page }) => {
    await startGame(page);
    await solveLevel1(page);
    await solveLevel2(page);
    await solveLevel3(page);
    await expectNoSeriousViolations(page, 'win');
  });

  test('timeout', async ({ page }) => {
    await startGame(page, { seconds: 3 });
    await expect(page.locator('#screen-timeout')).toBeVisible({ timeout: 20_000 });
    await expectNoSeriousViolations(page, 'timeout');
  });
});
