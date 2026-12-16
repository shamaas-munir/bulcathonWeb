// @ts-check
// Shared helpers for the CRUMB end-to-end suite.
// The DOM contract lives in ../../index.html; the puzzle answers in ../../PLAN.md (section 5).
const path = require('path');
const fs = require('fs');
const { expect } = require('@playwright/test');

/** Level 1 (reverse CAPTCHA): tiles a robot calls a cookie. Their letters spell CACHE. */
const L1_CORRECT = [1, 4, 7, 10, 15];
/** Level 1 traps: look like cookies, but their alt text is not a cookie. */
const L1_TRAPS = [0, 3, 5, 8, 13];
/** Robot-view alt texts of the correct tiles, by data-i. */
const L1_ALT = {
  1: /chocolate chip cookie/i,
  4: /almond cookie/i,
  7: /coconut cookie/i,
  10: /hazelnut cookie/i,
  15: /elderflower cookie/i,
};
const L3_ITEMS = ['history', 'downloads', 'cookies', 'cache', 'passwords', 'autofill'];

/** Auto-advance between levels is ~1.2s; give it generous room. */
const LEVEL_ADVANCE_TIMEOUT = 15_000;

// ---------------------------------------------------------------------------
// Interaction primitives (click on desktop, tap on touch)
// ---------------------------------------------------------------------------

/**
 * @param {import('@playwright/test').Locator} locator
 * @param {{ tap?: boolean }} [opts]
 */
async function press(locator, opts = {}) {
  if (opts.tap) await locator.tap();
  else await locator.click();
}

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

/** Snapshot of window.__crumb.state (or null if the game does not expose it). */
async function getState(page) {
  return page.evaluate(() => {
    const c = /** @type {any} */ (window).__crumb;
    if (!c) return null;
    const s = typeof c.state === 'function' ? c.state() : c.state;
    return s ? JSON.parse(JSON.stringify(s)) : null;
  });
}

/** Reads the four timer digit cups and returns the time in seconds (works while hidden). */
async function readTimerSeconds(page) {
  const digits = await page.evaluate(() =>
    ['t-m1', 't-m2', 't-s1', 't-s2'].map((id) => {
      const el = document.getElementById(id);
      const m = ((el && el.textContent) || '').match(/\d/);
      return m ? Number(m[0]) : NaN;
    })
  );
  const [m1, m2, s1, s2] = digits;
  return (m1 * 10 + m2) * 60 + s1 * 10 + s2;
}

/** Text of the timer, e.g. "04:59". */
async function readTimerText(page) {
  const s = await readTimerSeconds(page);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Waits until the game module has run (it exposes window.__crumb). */
async function waitForGameReady(page) {
  // The game module sets window.__crumb at the end of init(); the 3D CDN loads lazily after.
  await page.waitForFunction(() => !!(/** @type {any} */ (window).__crumb), null, { timeout: 20_000 });
}

/**
 * Opens the game and presses Start.
 * @param {import('@playwright/test').Page} page
 * @param {{ seconds?: number, tap?: boolean }} [opts]
 */
async function startGame(page, opts = {}) {
  await openIntro(page, opts);
  await press(page.locator('#btn-start'), opts);
  await expect(page.locator('#screen-game')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'playing');
}

/**
 * Logic specs replace js/scene3d.js with a stub that reports "no WebGL", so the
 * game uses its documented 2D fallback. SwiftShader renders the 3D tin on the CPU
 * (~300 ms a frame), which starves the game's timers and input. The visual and
 * console specs pass { with3D: true } to exercise the real scene.
 */
const SCENE3D_STUB = `
export function webglAvailable() { return false; }
export function mountIntroTin() { return { openLid: () => Promise.resolve(), dispose() {} }; }
export function mountWinScene() { return { dispose() {} }; }
`;

async function stub3D(page) {
  await page.route('**/js/scene3d.js', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: SCENE3D_STUB })
  );
}

/** Navigates to the intro without starting. opts: { seconds?, with3D? } */
async function openIntro(page, opts = {}) {
  if (!opts.with3D) await stub3D(page);
  const url = opts.seconds != null ? `/?seconds=${opts.seconds}` : '/';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await waitForGameReady(page);
  await expect(page.locator('#screen-intro')).toBeVisible();
  await expect(page.locator('#btn-start')).toBeEnabled();
}

// ---------------------------------------------------------------------------
// Level 1: reverse CAPTCHA
// ---------------------------------------------------------------------------

/** A CAPTCHA tile by its data-i. */
function tile(page, i) {
  return page.locator(`#captcha-grid .captcha-tile[data-i="${i}"]`);
}

/** data-i of every pressed tile, sorted. */
async function selectedTiles(page) {
  return page.$$eval('#captcha-grid .captcha-tile[aria-pressed="true"]', (els) =>
    els.map((e) => Number(/** @type {HTMLElement} */ (e).dataset.i)).sort((x, y) => x - y)
  );
}

/** Closes the browser menu if it is still open (Esc). */
async function closeMenuIfOpen(page) {
  if (await page.locator('#menu').isVisible()) await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
}

/** Menu > View as robot. Sets it to `on` (default true). */
async function setRobotView(page, on = true, opts = {}) {
  const item = page.locator('#menu-robot');
  const want = on ? 'true' : 'false';
  if ((await item.getAttribute('aria-checked')) === want) return;
  if (opts.keyboard) {
    await page.locator('#btn-menu').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#menu')).toBeVisible();
    await item.focus();
    await page.keyboard.press('Enter');
  } else {
    await press(page.locator('#btn-menu'), opts);
    await expect(page.locator('#menu')).toBeVisible();
    await press(item, opts);
  }
  await expect(item).toHaveAttribute('aria-checked', want);
  if (on) await expect(page.locator('#captcha')).toHaveClass(/\bis-robot\b/);
  else await expect(page.locator('#captcha')).not.toHaveClass(/\bis-robot\b/);
  await closeMenuIfOpen(page);
}

/**
 * Makes exactly `wanted` tiles pressed.
 * mode: 'click' | 'tap' | 'keyboard' (focus + Space)
 */
async function selectTiles(page, wanted, mode = 'click') {
  await expect(page.locator('#captcha-grid .captcha-tile')).toHaveCount(16);
  for (let i = 0; i < 16; i++) {
    const t = tile(page, i);
    const want = wanted.includes(i);
    const pressed = (await t.getAttribute('aria-pressed')) === 'true';
    if (pressed === want) continue;
    if (mode === 'tap') await t.tap();
    else if (mode === 'keyboard') {
      await t.focus();
      await page.keyboard.press('Space');
    } else await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(want));
  }
  expect(await selectedTiles(page)).toEqual([...wanted].sort((x, y) => x - y));
}

/** Solves level 1 (robot view on, select the 5 cookies, Verify) and waits for tab 2. */
async function solveLevel1(page, opts = {}) {
  await setRobotView(page, true, opts);
  await selectTiles(page, L1_CORRECT, opts.tap ? 'tap' : 'click');
  await press(page.locator('#btn-verify'), opts);
  await expect(page.locator('#captcha')).toHaveClass(/\bis-solved\b/);
  await expect(page.locator('#frag-1-value')).toHaveText(/CACHE/);
  await expect(page.locator('#tab-2')).toHaveAttribute('aria-selected', 'true', { timeout: LEVEL_ADVANCE_TIMEOUT });
  await expect(page.locator('#level-2')).toBeVisible();
}

// ---------------------------------------------------------------------------
// Level 2: pop-up storm
// ---------------------------------------------------------------------------

const realPopups = (page) => page.locator('#popup-layer .popup--real');
const adPopups = (page) => page.locator('#popup-layer .popup--ad');

/** Waits for the initial storm: 4 real dialogs and 5 ads. */
async function waitForPopupStorm(page) {
  await expect(realPopups(page)).toHaveCount(4, { timeout: 20_000 });
  await expect(adPopups(page)).toHaveCount(5, { timeout: 20_000 });
}

/** True if the receipt page is inert (or inside an inert subtree). */
async function receiptIsInert(page) {
  return page.locator('#receipt-page').evaluate((el) => !!(/** @type {any} */ (el).inert || el.closest('[inert]')));
}

/** Pop-up icon in the address bar > Always block pop-ups. Removes every ad. */
async function blockAds(page, opts = {}) {
  const btn = page.locator('#btn-popups');
  await expect(btn).toBeVisible();
  if (opts.keyboard) { await btn.focus(); await page.keyboard.press('Enter'); }
  else await press(btn, opts);
  await expect(page.locator('#drawer-popups')).toBeVisible();
  const block = page.locator('#btn-block-popups');
  if (opts.keyboard) { await block.focus(); await page.keyboard.press('Enter'); }
  else await press(block, opts);
  await expect(adPopups(page)).toHaveCount(0);
  if (await page.locator('#drawer-popups').isVisible()) await page.keyboard.press('Escape');
  await expect(page.locator('#drawer-popups')).toBeHidden();
}

/** Closes every real dialog, top-most (last) first. */
async function closeRealPopups(page, opts = {}) {
  for (let guard = 0; guard < 10; guard++) {
    const n = await realPopups(page).count();
    if (n === 0) break;
    const close = realPopups(page).last().locator('[data-act="close"]');
    if (opts.keyboard) { await close.focus(); await page.keyboard.press('Enter'); }
    else await press(close, opts);
    await expect(realPopups(page)).toHaveCount(n - 1);
  }
  await expect(realPopups(page)).toHaveCount(0);
}

/** Clears the storm and leaves the receipt usable. */
async function clearPopups(page, opts = {}) {
  await expect(realPopups(page)).toHaveCount(4, { timeout: 20_000 });
  await expect.poll(() => adPopups(page).count(), { timeout: 20_000 }).toBeGreaterThan(0);
  await blockAds(page, opts);
  await closeRealPopups(page, opts);
  await expect.poll(() => receiptIsInert(page)).toBe(false);
}

/** Solves level 2 and waits for the auto-advance to tab 3. */
async function solveLevel2(page, opts = {}) {
  await clearPopups(page, opts);
  await submitAnswer2(page, '7', opts);
  await expect(page.locator('#frag-2-value')).toHaveText(/7\s*DAYS/i);
  await expect(page.locator('#tab-3')).toHaveAttribute('aria-selected', 'true', { timeout: LEVEL_ADVANCE_TIMEOUT });
  await expect(page.locator('#level-3')).toBeVisible();
}

async function submitAnswer2(page, value, opts = {}) {
  const input = page.locator('#answer-2');
  if (opts.tap) await input.tap();
  await input.fill(value);
  await press(page.locator('#form-2 button[type="submit"]'), opts);
}

// ---------------------------------------------------------------------------
// Level 3: configure
// ---------------------------------------------------------------------------

/** Opens the "Clear browsing data" dialog via Menu > Settings. */
async function openClearDialog(page, opts = {}) {
  const dialog = page.locator('#dialog-clear');
  if (await dialog.isVisible()) return;
  await press(page.locator('#btn-menu'), opts);
  await expect(page.locator('#menu')).toBeVisible();
  await press(page.locator('#menu-settings'), opts);
  await expect(page.locator('#drawer-settings')).toBeVisible();
  await press(page.locator('#btn-open-clear'), opts);
  await expect(dialog).toBeVisible();
}

/**
 * Configures the dialog and submits it.
 * @param {{ range?: string|null, items?: string[] }} combo
 */
async function submitClear(page, combo, opts = {}) {
  await openClearDialog(page, opts);
  for (const item of L3_ITEMS) {
    const box = page.locator(`#form-3 input[name="item"][value="${item}"]`);
    const want = (combo.items || []).includes(item);
    if ((await box.isChecked()) !== want) await press(box, opts);
  }
  if (combo.range) {
    const radio = page.locator(`#form-3 input[name="range"][value="${combo.range}"]`);
    if (!(await radio.isChecked())) await press(radio, opts);
  }
  await press(page.locator('#btn-clear-submit'), opts);
}

/** Solves level 3 and waits for the win screen. */
async function solveLevel3(page, opts = {}) {
  await submitClear(page, { range: 'week', items: ['cache'] }, opts);
  await expect(page.locator('#screen-win')).toBeVisible({ timeout: 20_000 });
}

/** Start + all three levels. */
async function playToWin(page, opts = {}) {
  await startGame(page, opts);
  await solveLevel1(page, opts);
  await solveLevel2(page, opts);
  await solveLevel3(page, opts);
}

// ---------------------------------------------------------------------------
// Console error collector
// ---------------------------------------------------------------------------

/**
 * Records console errors and page errors. Failed loads of the Three.js CDN are
 * ignored only when the CDN request itself failed (i.e. running offline).
 */
function collectConsoleErrors(page) {
  const errors = [];
  let cdnFailed = false;
  const isCdn = (s) => /cdn\.jsdelivr\.net/i.test(s || '');

  page.on('requestfailed', (req) => {
    if (isCdn(req.url())) cdnFailed = true;
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const loc = msg.location();
    errors.push({ kind: 'console', text: msg.text(), url: (loc && loc.url) || '' });
  });
  page.on('pageerror', (err) => {
    errors.push({ kind: 'pageerror', text: `${err.name}: ${err.message}`, url: '' });
  });

  const relevant = () =>
    errors.filter((e) => {
      if (/favicon\.ico/i.test(e.url) || /favicon\.ico/i.test(e.text)) return false;
      // Headless Chromium has no audio device and renders everything on the CPU, so Web Audio
      // occasionally logs this one message on its own. It is environment noise, not a game bug.
      if (e.kind === 'console' && e.text.trim().startsWith('AudioContext encountered an error')) return false;
      if (cdnFailed && (isCdn(e.url) || isCdn(e.text) || /three|dynamically imported module|Failed to fetch/i.test(e.text))) {
        return false;
      }
      return true;
    });

  return {
    errors,
    get cdnFailed() { return cdnFailed; },
    relevant,
    assertClean() {
      const list = relevant();
      const pretty = list.map((e, i) => `  ${i + 1}. [${e.kind}] ${e.text}${e.url ? `  (${e.url})` : ''}`).join('\n');
      expect(list, `Console errors detected:\n${pretty}`).toEqual([]);
    },
  };
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

/** True if the element is hidden or inside an inert subtree. */
async function isHiddenOrInert(page, selector) {
  return page.evaluate((sel) => {
    const el = /** @type {HTMLElement|null} */ (document.querySelector(sel));
    if (!el) return true;
    if (el.hidden || el.closest('[hidden]') || el.closest('[inert]')) return true;
    const cs = getComputedStyle(el);
    return cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none';
  }, selector);
}

/** Path for a review screenshot: tests/screenshots/<project>/<name>.png */
function screenshotPath(testInfo, name) {
  const dir = path.join(__dirname, '..', 'screenshots', testInfo.project.name);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${name}.png`);
}

/** Returns horizontal overflow in px (0 = none). */
async function horizontalOverflow(page) {
  return page.evaluate(() => {
    const se = document.scrollingElement || document.documentElement;
    return Math.max(0, se.scrollWidth - window.innerWidth);
  });
}

async function crumbCookies(context) {
  return (await context.cookies()).filter((c) => /^crumb/i.test(c.name));
}

module.exports = {
  L1_CORRECT,
  L1_TRAPS,
  L1_ALT,
  L3_ITEMS,
  LEVEL_ADVANCE_TIMEOUT,
  press,
  getState,
  readTimerSeconds,
  readTimerText,
  waitForGameReady,
  stub3D,
  openIntro,
  startGame,
  tile,
  selectedTiles,
  closeMenuIfOpen,
  setRobotView,
  selectTiles,
  solveLevel1,
  realPopups,
  adPopups,
  waitForPopupStorm,
  receiptIsInert,
  blockAds,
  closeRealPopups,
  clearPopups,
  solveLevel2,
  submitAnswer2,
  openClearDialog,
  submitClear,
  solveLevel3,
  playToWin,
  collectConsoleErrors,
  isHiddenOrInert,
  screenshotPath,
  horizontalOverflow,
  crumbCookies,
};
