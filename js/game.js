/* =====================================================================
   CRUMB · Escape the Internet: game logic
   ---------------------------------------------------------------------
   One file, plain JavaScript, no frameworks. Read top to bottom:

     1. Constants and puzzle data
     2. Game state (one object holds everything that changes)
     3. DOM references
     4. Small helpers (CRUMB talking, feedback, shake, hashing)
     5. Screens (intro / playing / won / timeout)
     6. Timer (one 5:00 clock across all three tabs)
     7. Level 1: Reverse CAPTCHA (see the page the way a robot does)
     8. Level 2: Pop-up storm (block the ads, read the receipt)
     9. Level 3: Exit (clear browsing data with both fragments)
    10. Browser chrome (tabs, hint, menu, drawers, taunts)
    11. Real-browser features (tab title, favicon, real cookies)
    12. Endings (win / timeout)
    13. Restart
    14. Init

   The golden rule: every game action starts with
       if (state.phase !== 'playing') return;
   so nothing can happen (and nobody can win) after the clock hits 00:00.
   ===================================================================== */


/* =====================================================================
   1. CONSTANTS AND PUZZLE DATA
   ===================================================================== */

const TOTAL_SECONDS = 300; // 5 minutes

// Debug: ?seconds=N (1..300) starts the clock at N seconds.
// Used for recording the timeout clip in the demo, and by the tests.
const START_SECONDS = (() => {
  const n = parseInt(new URLSearchParams(location.search).get('seconds'), 10);
  return Number.isInteger(n) && n >= 1 && n <= TOTAL_SECONDS ? n : TOTAL_SECONDS;
})();

const TIMER_TICK_MS = 250;      // how often we re-check the clock
const AUTO_ADVANCE_MS = 1200;   // pause after solving a tab before moving on
const LID_WAIT_MS = 1200;       // max wait for the 3D lid before the game starts

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Level 1: the reverse CAPTCHA ---------------------------------------
// 16 tiles in a 4x4 grid, reading order (left to right, top to bottom).
// `pic` is what a human sees (a sprite symbol #t-<pic>).
// `alt` is the description behind the picture: what a robot reads.
// A robot calls a tile a cookie when its ALT text says cookie. The five
// correct tiles' alt texts start with C, A, C, H, E in reading order.
const CAPTCHA_TILES = [
  { pic: 'cookie',   alt: 'Brown coat button' },
  { pic: 'cat',      alt: 'Chocolate chip cookie' },   // ✓ C
  { pic: 'lock',     alt: 'Padlock' },
  { pic: 'cookie',   alt: 'Round beer coaster' },
  { pic: 'cloud',    alt: 'Almond cookie' },           // ✓ A
  { pic: 'cookie',   alt: 'Full moon' },
  { pic: 'car',      alt: 'Car' },
  { pic: 'bell',     alt: 'Coconut cookie' },          // ✓ C
  { pic: 'cookie',   alt: 'Pizza, seen from above' },
  { pic: 'flower',   alt: 'Flower' },
  { pic: 'umbrella', alt: 'Hazelnut cookie' },         // ✓ H
  { pic: 'fish',     alt: 'Fish' },
  { pic: 'bike',     alt: 'Bicycle' },
  { pic: 'cookie',   alt: 'Clock face' },
  { pic: 'key',      alt: 'Key' },
  { pic: 'cursor',   alt: 'Elderflower cookie' },      // ✓ E
];
const CAPTCHA_SOLUTION = [1, 4, 7, 10, 15];   // 0-based tile indexes
const GRID_COLS = 4;

// What a human hears for each picture (aria-label in human view).
const PIC_NAMES = {
  cookie: 'a cookie', cat: 'a cat', lock: 'a padlock', cloud: 'a cloud',
  car: 'a car', bell: 'a bell', flower: 'a flower', umbrella: 'an umbrella',
  fish: 'a fish', bike: 'a bicycle', key: 'a key', cursor: 'a mouse pointer',
};

// ---- Level 2: the pop-up storm -------------------------------------------
// Real browser permission prompts: answer them (Block, Allow or close).
const REAL_POPUPS = ['show notifications', 'know your location', 'use your camera', 'remember you forever'];

// Ads: their × is fake. Clicking it (or "Claim now") spawns two more.
const ADS = [
  { title: 'You won a FREE cookie!',          body: 'Claim it in the next 30 seconds before it goes stale.' },
  { title: 'Hot single cookies in your area', body: 'They already know where you live. Cookies do that.' },
  { title: 'Your browser is 97% full',        body: 'Clean it now. Do not ask how a browser gets full.' },
  { title: 'Congratulations, visitor #4,812', body: 'You accepted the most cookies this year. Collect your prize.' },
  { title: 'Download more RAM',               body: 'Totally real. Totally free. Totally a cookie.' },
];
const MAX_ADS = 14;          // never more than this many ads on screen
const POPUP_SEED = 4812;     // fixed seed: the storm lands in the same places every run

// The padlock drawer: CRUMB's cookies. Pure flavour now, no clue in here.
const SITE_COOKIES = [
  { name: 'session_id',   value: '7f3a9c2e',     desc: 'Keeps you signed in. Forever.' },
  { name: 'theme',        value: 'tin-blue',     desc: 'Remembers your theme. You did not choose it.' },
  { name: 'consent',      value: 'accepted_all', desc: 'You clicked it. 4,812 times.' },
  { name: 'popup_budget', value: 'unlimited',    desc: 'How many ads CRUMB is allowed to show you.' },
];

// ---- Answers (hashed) ----------------------------------------------------
// Answers hashed so they aren't readable at a glance; see SOLUTION-KEY.md.
// Level 2 accepts any answer containing one of these words on its own.
const L2_ANSWER_HASHES = [400072981675547, 5556003371548276];
// Level 3 key is "range|items" with the items sorted, e.g. "day|cookies".
const L3_ANSWER_HASH = 3122410134075064;

// ---- Hints (optional nudges; they never give the answer) ----------------
const HINTS = {
  1: "Robots don't look at pictures. They read the words hidden behind them. Your browser can show you the page the way a robot does: check its menu.",
  2: 'Not every × is a real close button. Real browsers have a better way to stop pop-ups: look at the address bar.',
  3: 'Fragment 1 says WHERE. Fragment 2 says HOW LONG. Browsers have a tool for forgetting exactly that: check the menu\'s Settings.',
};

// Per-level data used when switching tabs.
const LEVELS = {
  1: { icon: '#i-robot', address: 'crumb://captcha' },
  2: { icon: '#i-popup', address: 'crumb://popups' },
  3: { icon: '#i-door',    address: 'crumb://exit' },
};

const FRAGMENTS = { 1: 'CACHE', 2: '7 DAYS' };

// ---- CRUMB's lines --------------------------------------------------------
const DEFAULT_LINE = "We value your privacy. That's why I keep it.";

const TAUNTS = {
  closeTab: ['Nice try. Tab reopened.', 'Closed. Reopened. I am very fast.', 'That button is decorative.', 'You can close me when I say so.'],
  back:     ['Back to where? This is the only page.', 'There is no back. There is only me.', 'You came from here. You are going here.'],
  forward:  ['Forward is also me.', 'The future is this tab.', 'Nowhere to go. I checked.'],
  reload:   ['Reloaded. Still me.', 'Fresh from the oven. Still here.', 'I survive refreshes. I am a cookie.'],
  exit:     ['Exit browser? I am the browser now.', 'Exit is a state of mind.', 'Nope. Accept all cookies first. Again.'],
  adTrap:   ['That × was part of the ad. Classic.', 'You clicked my ad. Have two more.', 'Fake close buttons are my favourite kind of button.', 'More ads! You really like them.'],
  // Endings for a wrong CAPTCHA answer when no picture trap was clicked.
  captcha:  [' Think like a robot.', ' A robot reads, it does not look.', ' Still very human of you.'],
};

// Taunts that sometimes replace the real tab title.
const TITLE_TAUNTS = ["Come back. I'm still here.", 'Accept all cookies?', 'CRUMB is watching this tab', 'Still loading your freedom...'];
const HIDDEN_TITLE = "Come back. I'm still here.";
const TITLE_INTRO = 'CRUMB · Escape the Internet';
const TITLE_WON = 'Escaped · CRUMB';
const TITLE_TIMEOUT = '00:00 · CRUMB keeps you';

// Real cookies we write (feature 2).
const REAL_COOKIES = ['crumb', 'crumb_fragment_1', 'crumb_fragment_2'];


/* =====================================================================
   2. GAME STATE
   Everything that changes during a run lives here, so restart is easy.
   ===================================================================== */

function freshState() {
  return {
    phase: 'intro',          // 'intro' | 'playing' | 'won' | 'timeout'
    level: 1,                // tab the player is looking at
    unlocked: 1,             // highest tab that is open
    solved: new Set(),       // tabs solved
    fragments: { 1: null, 2: null },
    endAt: 0,                // timestamp (ms) when the clock hits 0
    remaining: START_SECONDS,
    hintsSeen: new Set(),    // levels whose hint was opened (counted once each)
    cluesFound: new Set(),   // levels whose clue drawer was opened
    wrong: 0,                // number of wrong answers
    wrongLog: [],            // [{ level, value }] so CRUMB can quote you later
    // Level 1 (CAPTCHA)
    selected: new Set(),     // tile indexes the player has selected
    tileFocus: 0,            // which tile is in the Tab order (roving tabindex)
    robotView: false,        // "View as robot": pictures off, descriptions on
    robotSaid: false,        // CRUMB complained about robot view once
    // Level 2 (pop-ups)
    popupsSpawned: false,    // the storm happens once per run
    adsBlocked: false,       // pop-up blocker switched on: no more ads
    layerClearedSaid: false, // CRUMB's "read my receipt" line was said
    popupSeq: 0,             // unique ids for pop-up titles
    popupZ: 0,               // stacking order: newest on top
    adCount: 0,              // ads spawned so far (picks the next ad text)
    seed: POPUP_SEED,        // small seeded random for pop-up positions
    urgentSaid: false,       // the "under a minute" line was said
    titleTaunt: '',
    titleTauntUntil: 0,
    bites: -1,               // favicon bites last drawn
  };
}

let state = freshState();

// Things that are not "game state" but need remembering.
let timerId = null;
let starting = false;          // Start pressed, lid opening
let advanceTimer = null;       // pending auto-switch to next tab
let introTin = null;           // 3D intro handle
let winScene = null;           // 3D win handle
let openDrawerInfo = null;     // { el, opener }
let dialogOpener = null;
const lastDigits = ['', '', '', ''];
const tauntIndex = {};         // rotation counters per taunt list


/* =====================================================================
   3. DOM REFERENCES
   ===================================================================== */

const $ = (id) => document.getElementById(id);

const el = {
  app: $('app'),
  screenIntro: $('screen-intro'),
  screenGame: $('screen-game'),
  screenWin: $('screen-win'),
  screenTimeout: $('screen-timeout'),
  sceneIntro: $('scene-intro'),
  sceneWin: $('scene-win'),
  btnStart: $('btn-start'),

  hudLevel: $('hud-level'),
  timer: $('timer'),
  timerWarning: $('timer-warning'),
  digits: [$('t-m1'), $('t-m2'), $('t-s1'), $('t-s2')],
  frag: { 1: $('frag-1'), 2: $('frag-2') },
  fragValue: { 1: $('frag-1-value'), 2: $('frag-2-value') },

  browser: document.querySelector('.browser'),
  tabs: [...document.querySelectorAll('.tab[role="tab"]')],
  btnCloseTab: $('btn-close-tab'),
  btnBack: $('btn-back'),
  btnForward: $('btn-forward'),
  btnReload: $('btn-reload'),
  btnSiteInfo: $('btn-site-info'),
  addressText: $('address-text'),
  btnHint: $('btn-hint'),
  hintBox: $('hint-box'),
  hintText: $('hint-text'),
  btnMenu: $('btn-menu'),
  menu: $('menu'),
  menuRobot: $('menu-robot'),
  menuSettings: $('menu-settings'),
  menuExit: $('menu-exit'),
  btnPopups: $('btn-popups'),
  popupsCount: $('popups-count'),

  levels: { 1: $('level-1'), 2: $('level-2'), 3: $('level-3') },

  captcha: $('captcha'),
  captchaGrid: $('captcha-grid'),
  captchaMode: $('captcha-mode'),
  btnVerify: $('btn-verify'),

  receiptPage: $('receipt-page'),
  popupLayer: $('popup-layer'),
  form2: $('form-2'),
  answer2: $('answer-2'),
  answer2Feedback: $('answer-2-feedback'),

  recap1: $('recap-1'),
  recap2: $('recap-2'),

  drawerPopups: $('drawer-popups'),
  drawerSite: $('drawer-site'),
  drawerSettings: $('drawer-settings'),
  btnBlockPopups: $('btn-block-popups'),
  siteCookies: $('site-cookies'),
  btnOpenClear: $('btn-open-clear'),

  dialogClear: $('dialog-clear'),
  form3: $('form-3'),
  clearFeedback: $('clear-feedback'),
  btnClearCancel: $('btn-clear-cancel'),

  banner: document.querySelector('.banner'),
  crumbFace: $('crumb-face'),
  crumbSays: $('crumb-says'),

  winTitle: $('win-title'),
  winHow: $('win-how'),
  winVerdict: $('win-verdict'),
  winStats: $('win-stats'),
  btnRestartWin: $('btn-restart-win'),
  timeoutTitle: $('timeout-title'),
  btnRestartTimeout: $('btn-restart-timeout'),
};


/* =====================================================================
   4. HELPERS
   ===================================================================== */

/** CRUMB speaks through the cookie banner. mood: smug | angry | scared | neutral */
function say(text, mood = 'neutral') {
  el.crumbSays.textContent = text;
  el.crumbFace.classList.remove('is-smug', 'is-angry', 'is-scared');
  if (mood === 'smug' || mood === 'angry' || mood === 'scared') {
    el.crumbFace.classList.add('is-' + mood);
  }
  retrigger(el.banner, 'banner--pulse');
}

/** Restart a CSS animation class: remove it, force a reflow, add it back. */
function retrigger(node, cls) {
  if (!node) return;
  node.classList.remove(cls);
  void node.offsetWidth; // reflow so the browser notices the class came back
  node.classList.add(cls);
}

/** Shake an element briefly (wrong answer). */
function shake(node, ms = 450) {
  if (!node) return;
  retrigger(node, 'shake');
  setTimeout(() => node.classList.remove('shake'), ms);
}

/** Pick the next line from a taunt list, rotating so lines don't repeat back to back. */
function nextTaunt(key, list = TAUNTS[key]) {
  const i = tauntIndex[key] || 0;
  tauntIndex[key] = i + 1;
  return list[i % list.length];
}

/** Make a small inline SVG icon from the sprite, e.g. icon('#i-check'). */
function icon(href, cls = 'icon') {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', href);
  svg.appendChild(use);
  return svg;
}

/** Show feedback under a form. tone: 'error' | 'success'. Always icon + text, never colour alone. */
function setFeedback(node, tone, text) {
  node.dataset.tone = tone;
  node.replaceChildren(icon(tone === 'success' ? '#i-check' : '#i-alert'), document.createTextNode(' ' + text));
}

function clearFeedback(node) {
  delete node.dataset.tone;
  node.replaceChildren();
}

/** Format seconds as m:ss (for titles and stats). */
function mss(sec) {
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

/** Format seconds as mm:ss. */
function mmss(sec) {
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}

/** cyrb53: a small, fast string hash. Not security, just "not readable at a glance". */
function hash(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** Record a wrong answer (counts for the stats and CRUMB's memory). */
function logWrong(level, value) {
  state.wrong += 1;
  state.wrongLog.push({ level, value });
}

/** Earlier wrong answers for a level (not counting the one just logged). */
function earlierWrong(level) {
  return state.wrongLog.filter((w) => w.level === level).slice(0, -1);
}

// ---- Optional modules: 3D and sound. The game must work without them. ----

let scene3dPromise = null;
function loadScene3d() {
  if (!scene3dPromise) scene3dPromise = import('./scene3d.js').catch(() => null);
  return scene3dPromise;
}

let sfx = null;
import('./sfx.js')
  .then((mod) => { sfx = mod.sfx || mod.default || null; })
  .catch(() => { sfx = null; });

/** Play a sound if the sound module loaded. Never throws. */
function play(name) {
  try { if (sfx && typeof sfx[name] === 'function') sfx[name](); } catch { /* sound is optional */ }
}


/* =====================================================================
   5. SCREENS
   ===================================================================== */

function showScreen(phase) {
  el.app.dataset.phase = phase;
  el.screenIntro.hidden = phase !== 'intro';
  el.screenGame.hidden = phase !== 'playing';
  el.screenWin.hidden = phase !== 'won';
  el.screenTimeout.hidden = phase !== 'timeout';
  // inert = nothing inside can be clicked, focused or typed into.
  el.screenGame.inert = phase !== 'playing';
}

/** Start button: open the 3D lid (max 1.2s), then start the clock. */
async function onStart() {
  if (state.phase !== 'intro' || starting) return;
  starting = true;
  play('click');
  if (introTin) {
    try {
      await Promise.race([introTin.openLid(), new Promise((r) => setTimeout(r, LID_WAIT_MS))]);
    } catch { /* 3D failed: start anyway */ }
  }
  starting = false;
  if (state.phase !== 'intro') return;
  startGame();
}

function startGame() {
  state.phase = 'playing';
  state.endAt = Date.now() + START_SECONDS * 1000;
  state.remaining = START_SECONDS;
  setCookie('crumb', 'alive');

  showScreen('playing');
  switchLevel(1, { quiet: true });
  renderTimer(START_SECONDS, false);
  updateTitle();
  drawFavicon(0);
  say('Welcome back. You never left. Only robots may leave. Are you a robot?', 'smug');
  el.tabs[0].focus();

  clearInterval(timerId);
  timerId = setInterval(tick, TIMER_TICK_MS);
}


/* =====================================================================
   6. TIMER
   We store the end timestamp and re-check it every 250ms. That way the
   clock stays correct even if the browser throttles timers.
   ===================================================================== */

function tick() {
  if (state.phase !== 'playing') return;
  const remaining = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
  if (remaining === state.remaining) return; // nothing changed yet
  state.remaining = remaining;

  renderTimer(remaining, true);

  // Last 10 seconds: tick sound.
  if (remaining > 0 && remaining <= 10) play('tick');

  // Under a minute: urgent styling, warning text, one nervous line.
  if (remaining <= 60 && !state.urgentSaid) {
    state.urgentSaid = true;
    el.timer.classList.add('is-urgent');
    el.timerWarning.hidden = false;
    say("Under a minute. Not that I'm counting. I'm counting.", 'scared');
  }

  // Every 20 seconds the real tab title shows a taunt for a moment.
  if (remaining > 0 && remaining % 20 === 0 && remaining !== START_SECONDS) {
    state.titleTaunt = nextTaunt('title', TITLE_TAUNTS);
    state.titleTauntUntil = Date.now() + 3000;
  }
  updateTitle();
  updateFaviconBites();

  if (remaining === 0) timeout();
}

/** Write the four digit cups. Only changed digits get new text and a flip. */
function renderTimer(sec, animate) {
  const text = mmss(sec).replace(':', '');
  for (let i = 0; i < 4; i++) {
    if (text[i] !== lastDigits[i]) {
      lastDigits[i] = text[i];
      el.digits[i].textContent = text[i];
      if (animate) retrigger(el.digits[i], 'digit--flip');
    }
  }
  const m = Math.floor(sec / 60), s = sec % 60;
  el.timer.setAttribute('aria-label', `Time remaining ${m} minutes ${s} seconds`);
}


/* =====================================================================
   7. LEVEL 1: REVERSE CAPTCHA
   "Select every square a robot would call a cookie." Humans see pictures;
   robots read the alt text behind them. The browser menu's "View as robot"
   switches the pictures off and shows the descriptions instead.
   ===================================================================== */

const captchaTiles = () => [...el.captchaGrid.querySelectorAll('.captcha-tile')];

/** Build the 16 tiles from scratch (used at start-up and on restart). */
function renderCaptcha() {
  const buttons = CAPTCHA_TILES.map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'captcha-tile';
    b.dataset.i = String(i);
    b.setAttribute('aria-pressed', 'false');
    b.tabIndex = i === state.tileFocus ? 0 : -1; // roving tabindex

    const alt = document.createElement('span');
    alt.className = 'tile-alt';
    alt.textContent = t.alt;

    const letter = document.createElement('span');
    letter.className = 'tile-letter';
    letter.setAttribute('aria-hidden', 'true');

    b.append(icon('#t-' + t.pic, 'tile-pic'), alt, letter, icon('#i-check', 'icon tile-check'));
    return b;
  });
  el.captchaGrid.replaceChildren(...buttons);
  el.captcha.classList.remove('is-solved');
  el.btnVerify.disabled = false;
  renderRobotView();
}

/** Apply human/robot view: class, mode text, menu checkbox, tile labels. */
function renderRobotView() {
  const robot = state.robotView;
  el.captcha.classList.toggle('is-robot', robot);
  el.captchaMode.textContent = robot ? 'Robot view: images off, descriptions on' : 'Human view';
  el.menuRobot.setAttribute('aria-checked', String(robot));
  captchaTiles().forEach((b, i) => {
    const t = CAPTCHA_TILES[i];
    b.setAttribute('aria-label', robot ? t.alt : 'Picture: ' + PIC_NAMES[t.pic]);
  });
}

/** Menu → "View as robot". Turning it on counts as finding Tab 1's clue. */
function onRobotToggle() {
  if (state.phase !== 'playing') return;
  state.robotView = !state.robotView;
  renderRobotView();
  if (state.robotView) state.cluesFound.add(1);
  play('click');
  closeMenu(true);
  if (state.robotView && !state.robotSaid) {
    state.robotSaid = true;
    say('Hey! Who turned the pictures off?', 'angry');
  }
}

/** Select or deselect one tile. */
function toggleTile(i) {
  if (state.phase !== 'playing' || state.solved.has(1)) return;
  const b = captchaTiles()[i];
  if (state.selected.has(i)) state.selected.delete(i);
  else state.selected.add(i);
  const on = state.selected.has(i);
  b.setAttribute('aria-pressed', String(on));
  b.classList.toggle('is-selected', on);
  play('click');
}

/** Move keyboard focus to tile i (only that tile is in the Tab order). */
function focusTile(i) {
  state.tileFocus = i;
  captchaTiles().forEach((b, j) => { b.tabIndex = j === i ? 0 : -1; });
  captchaTiles()[i].focus();
}

function onCaptchaClick(e) {
  if (state.phase !== 'playing') return;
  const b = e.target.closest('.captcha-tile');
  if (!b) return;
  const i = Number(b.dataset.i);
  focusTile(i);
  toggleTile(i); // Enter and Space also arrive here as clicks (native buttons)
}

/** Arrow keys move around the 4x4 grid; Home/End jump to the first/last tile. */
function onCaptchaKey(e) {
  if (state.phase !== 'playing') return;
  const b = e.target.closest('.captcha-tile');
  if (!b) return;
  const i = Number(b.dataset.i);
  const last = CAPTCHA_TILES.length - 1;
  let next = null;
  if (e.key === 'ArrowRight') next = Math.min(last, i + 1);
  if (e.key === 'ArrowLeft') next = Math.max(0, i - 1);
  if (e.key === 'ArrowDown') next = i + GRID_COLS <= last ? i + GRID_COLS : i;
  if (e.key === 'ArrowUp') next = i - GRID_COLS >= 0 ? i - GRID_COLS : i;
  if (e.key === 'Home') next = 0;
  if (e.key === 'End') next = last;
  if (next === null) return;
  e.preventDefault();
  focusTile(next);
}

function onVerify() {
  if (state.phase !== 'playing' || state.solved.has(1)) return;
  const picked = [...state.selected].sort((a, b) => a - b);

  if (picked.length === 0) {
    play('error');
    shake(el.captchaGrid);
    say('Select something first. Even a robot knows that.', 'smug');
    return;
  }

  const right = picked.length === CAPTCHA_SOLUTION.length &&
    picked.every((i, k) => i === CAPTCHA_SOLUTION[k]);

  if (!right) {
    const key = picked.join(',');
    const triedBefore = state.wrongLog.some((w) => w.level === 1 && w.key === key);
    const robotCookies = picked.filter((i) => CAPTCHA_SOLUTION.includes(i)).length;
    const trap = picked.some((i) => CAPTCHA_TILES[i].pic === 'cookie');

    // Log what they picked, as they saw it (alt text in robot view, picture otherwise).
    state.wrong += 1;
    state.wrongLog.push({
      level: 1,
      key,
      trap,
      value: picked.map((i) => state.robotView ? CAPTCHA_TILES[i].alt : CAPTCHA_TILES[i].pic).join(', '),
    });

    play('error');
    shake(el.captchaGrid);
    let line;
    if (triedBefore) {
      line = 'You tried exactly that already. I remember everything.';
    } else {
      const n = picked.length;
      line = `You selected ${n} square${n === 1 ? '' : 's'}. ${robotCookies} of them ${robotCookies === 1 ? 'is' : 'are'} what a robot would call a cookie.`;
      line += trap ? " Pictures of cookies? A robot doesn't look at pictures." : nextTaunt('captcha');
    }
    say(line, 'smug');
    return;
  }

  // Solved: show the letters, lock the grid, give fragment 1, open tab 2.
  state.solved.add(1);
  el.captcha.classList.add('is-solved');
  const tiles = captchaTiles();
  CAPTCHA_SOLUTION.forEach((i) => {
    tiles[i].querySelector('.tile-letter').textContent = CAPTCHA_TILES[i].alt[0];
  });
  tiles.forEach((b) => { b.disabled = true; });
  el.btnVerify.disabled = true;
  giveFragment(1);
  setCookie('crumb_fragment_1', 'CACHE');
  unlockLevel(2);
  play('unlock');
  say('C-A-C-H-E. Fine, robot. You found where I keep my memories.', 'angry');
  scheduleAdvance(2);
}


/* =====================================================================
   8. LEVEL 2: POP-UP STORM
   Opening Tab 2 buries CRUMB's receipt under pop-ups. Ads have a fake ×
   that only spawns more ads; the address bar's pop-up blocker removes them
   all. The four real browser dialogs must be answered one by one. Then the
   receipt can be read: baked 9 December, today is 16 December = 7 days.
   ===================================================================== */

/** Small seeded random (mulberry32), so the storm looks the same every run. */
function rand() {
  state.seed = (state.seed + 0x6D2B79F5) | 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const adsAlive = () => el.popupLayer.querySelectorAll('.popup--ad').length;

/** Scatter a pop-up over the receipt (CSS reads --x/--y as % and --z as stacking). */
function placePopup(node) {
  node.style.setProperty('--x', Math.round(rand() * 60) + '%');
  node.style.setProperty('--y', Math.round(rand() * 60) + '%');
  node.style.setProperty('--z', String(++state.popupZ)); // newest on top
  el.popupLayer.appendChild(node);
}

/** Start a pop-up: <div class="popup ..." role="dialog"> with a title. */
function makePopupShell(kind) {
  const id = `pu-${++state.popupSeq}-t`;
  const box = document.createElement('div');
  box.className = 'popup popup--' + kind;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-labelledby', id);
  const title = document.createElement('p');
  title.className = 'popup-title';
  title.id = id;
  return { box, title };
}

function makeButton(cls, act, text) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.dataset.act = act;
  if (text) b.textContent = text;
  return b;
}

/** A real browser permission prompt. Block, Allow or × all dismiss it. */
function spawnRealPopup(what) {
  const { box, title } = makePopupShell('real');
  const origin = document.createElement('p');
  origin.className = 'popup-origin';
  origin.append(icon('#i-lock'), document.createTextNode('crumb:// says'));
  title.textContent = `crumb:// wants to ${what}`;
  const actions = document.createElement('div');
  actions.className = 'popup-actions';
  actions.append(makeButton('btn popup-btn', 'block', 'Block'), makeButton('btn popup-btn', 'allow', 'Allow'));
  const x = makeButton('icon-btn popup-x', 'close');
  x.setAttribute('aria-label', 'Close dialog');
  x.appendChild(icon('#i-x'));
  box.append(origin, title, actions, x);
  placePopup(box);
}

/** An ad. Its "×" is just a text character and part of the ad. */
function spawnAd() {
  const ad = ADS[state.adCount++ % ADS.length];
  const { box, title } = makePopupShell('ad');
  const tag = document.createElement('span');
  tag.className = 'popup-adtag';
  tag.textContent = 'Ad';
  title.textContent = ad.title;
  const body = document.createElement('p');
  body.className = 'popup-body';
  body.textContent = ad.body;
  const fake = makeButton('popup-x popup-x--fake', 'fake', '×');
  fake.setAttribute('aria-label', 'Close ad');
  box.append(tag, title, body, makeButton('btn btn-primary popup-btn', 'claim', 'Claim now'), fake);
  placePopup(box);
}

/** First visit to Tab 2: ads and real dialogs, interleaved so they overlap. */
function spawnStorm() {
  state.popupsSpawned = true;
  for (let i = 0; i < 5; i++) {
    spawnAd();
    if (i < REAL_POPUPS.length) spawnRealPopup(REAL_POPUPS[i]);
  }
  updatePopupUI();
  say('Pop-ups! I made them all myself.', 'smug');
}

/** Keep the address-bar blocker icon, its count and the receipt's inert in sync. */
function updatePopupUI() {
  const ads = adsAlive();
  el.popupsCount.textContent = String(ads);
  const showBlocker = state.phase === 'playing' && state.level === 2 && ads > 0;
  el.btnPopups.hidden = !showBlocker;
  if (!showBlocker && openDrawerInfo && openDrawerInfo.el === el.drawerPopups) closeDrawer(false);
  // While any pop-up remains, the receipt underneath can't be used.
  el.receiptPage.inert = el.popupLayer.children.length > 0;
}

/** After pop-ups disappear: move focus somewhere sensible. */
function focusAfterPopups() {
  const popups = [...el.popupLayer.querySelectorAll('.popup')];
  if (popups.length) {
    const top = popups.reduce((a, b) => (Number(b.style.getPropertyValue('--z')) > Number(a.style.getPropertyValue('--z')) ? b : a));
    top.querySelector('button').focus();
  } else if (!el.answer2.disabled) {
    el.answer2.focus();
  }
}

/** Say `line`, unless the layer just became empty: then CRUMB gives up instead. */
function sayAfterPopups(line, mood) {
  if (el.popupLayer.children.length === 0 && !state.layerClearedSaid) {
    state.layerClearedSaid = true;
    say((line ? line + ' ' : '') + 'Fine. Read my receipt. See if I care.', 'smug');
  } else if (line) {
    say(line, mood);
  }
}

function onPopupLayerClick(e) {
  if (state.phase !== 'playing') return;
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const popup = btn.closest('.popup');
  const act = btn.dataset.act;

  // Ad trap: the fake × and "Claim now" both make more ads.
  if (act === 'fake' || act === 'claim') {
    play('error');
    for (let k = 0; k < 2 && !state.adsBlocked && adsAlive() < MAX_ADS; k++) spawnAd();
    updatePopupUI();
    say(nextTaunt('adTrap'), 'smug');
    return;
  }

  // Real dialog: any answer dismisses it.
  popup.remove();
  play('click');
  updatePopupUI();
  focusAfterPopups();
  if (act === 'allow') sayAfterPopups('Allowed. Noted. Forever.', 'smug');
  else if (act === 'block') sayAfterPopups('Blocked. I have other ways in.', 'neutral');
  else sayAfterPopups('Closing it is not a no. I heard yes.', 'neutral');
}

/** The pop-up icon in the address bar opens the blocker drawer (Tab 2's clue). */
function onPopupsButton() {
  if (state.phase !== 'playing') return;
  if (openDrawerInfo && openDrawerInfo.el === el.drawerPopups) closeDrawer(true);
  else openDrawer(el.drawerPopups, el.btnPopups);
}

/** "Always block pop-ups": every ad goes and no new ones appear. */
function onBlockPopups() {
  if (state.phase !== 'playing') return;
  state.adsBlocked = true;
  el.popupLayer.querySelectorAll('.popup--ad').forEach((ad) => ad.remove());
  closeDrawer(false);
  updatePopupUI();
  play('success');
  focusAfterPopups();
  if (el.popupLayer.children.length === 0 && !state.layerClearedSaid) {
    sayAfterPopups('You blocked my ads?! Those were my best work.', 'angry');
  } else {
    say('You blocked my ads?! Those were my best work.', 'angry');
  }
}

function onSubmit2(e) {
  e.preventDefault();
  if (state.phase !== 'playing' || state.solved.has(2)) return;

  const raw = el.answer2.value.trim();
  if (!raw) {
    setFeedback(el.answer2Feedback, 'error', 'Type a number of days first.');
    play('error');
    shake(el.form2);
    el.answer2.focus();
    return;
  }

  // Split into words and check each one on its own ("7", "7 days", "seven").
  const words = raw.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const correct = words.some((w) => L2_ANSWER_HASHES.includes(hash(w)));

  if (!correct) {
    logWrong(2, raw);
    play('error');
    shake(el.form2);
    el.answer2.select();
    const earlier = earlierWrong(2);
    const typed = (re) => earlier.find((w) => re.test(w.value.toLowerCase()));
    const NINE = /\b(9|nine)\b/;
    const SIXTEEN = /\b(16|sixteen)\b/;
    let line;
    if (NINE.test(raw.toLowerCase())) {
      setFeedback(el.answer2Feedback, 'error', "That's the day I was baked, not my age.");
      line = typed(NINE) ? 'You typed 9. Again. Still a date.' : 'Nine? That was my baking day. Not my age.';
    } else if (SIXTEEN.test(raw.toLowerCase())) {
      setFeedback(el.answer2Feedback, 'error', "That's today's date. Not my age.");
      line = typed(SIXTEEN) ? 'You typed 16 again. Still today.' : 'Sixteen is today. I am not today. I am forever.';
    } else {
      setFeedback(el.answer2Feedback, 'error', 'Not my age. Compare the day I was baked with today.');
      if (typed(NINE)) line = `You typed 9 earlier. Still a date. Now "${raw}"?`;
      else if (earlier.length) line = `First "${earlier[earlier.length - 1].value}", now "${raw}". Keep guessing.`;
      else line = 'Wrong. I am older than that. Or younger. Not telling.';
    }
    say(line, 'smug');
    return;
  }

  // Solved: give fragment 2, open tab 3.
  state.solved.add(2);
  setFeedback(el.answer2Feedback, 'success', 'Correct. CRUMB is 7 days old. Fragment 2 collected.');
  el.answer2.disabled = true;
  el.form2.querySelector('button[type="submit"]').disabled = true;
  giveFragment(2);
  setCookie('crumb_fragment_2', '7DAYS');
  unlockLevel(3);
  play('unlock');
  say('A cookie never tells its age. Who let you read my receipt?', 'angry');
  scheduleAdvance(3);
}


/* =====================================================================
   9. LEVEL 3: EXIT (configure using both fragments)
   ===================================================================== */

function openClearDialog(opener) {
  if (state.phase !== 'playing') return;
  if (state.unlocked < 3) {
    play('error');
    say("Clear what? You haven't even found me yet.", 'smug');
    return;
  }
  if (state.level !== 3) switchLevel(3, { quiet: true });
  state.cluesFound.add(3);
  dialogOpener = opener || el.btnMenu;
  clearFeedback(el.clearFeedback);
  play('click');
  if (!el.dialogClear.open) el.dialogClear.showModal();
  say('Careful. Clear the wrong thing and you lose your own stuff.', 'scared');
}

function closeClearDialog() {
  if (el.dialogClear.open) el.dialogClear.close();
}

function onSubmit3(e) {
  e.preventDefault(); // the form has method="dialog"; we decide when it closes
  if (state.phase !== 'playing') return;

  const data = new FormData(el.form3);
  const range = data.get('range');
  const items = data.getAll('item').sort();
  const key = `${range}|${items.join(',')}`;
  const triedBefore = state.wrongLog.some((w) => w.level === 3 && w.value === key);

  // Checks run in this order; the first problem found is the one CRUMB mentions.
  let problem = null;   // text shown in the dialog
  let line = null;      // what CRUMB says in the banner
  if (!range) {
    problem = 'Pick a time range first.';
    line = 'No time range? Bold. Useless, but bold.';
  } else if (items.length === 0) {
    problem = 'Pick at least one thing to clear.';
    line = 'Clearing nothing. My favourite.';
  } else if (range === 'hour' || range === 'day') {
    problem = "Too short. CRUMB says: I'm older than that.";
    line = "I'm older than that.";
  } else if (items.includes('cookies') && !items.includes('cache')) {
    problem = 'CRUMB says: I moved out of the cookie jar.';
    const triedCookies = state.wrongLog.some((w) => w.level === 3 && w.value.includes('cookies') && !w.value.includes('cache'));
    line = triedCookies ? 'Cookies again? You tried that. I moved out.' : 'I moved out of the cookie jar. Keep up.';
  } else if (!items.includes('cache')) {
    problem = 'Nothing of CRUMB in there. Wrong place.';
    line = 'You cleared nothing of mine. Thanks for the tidy-up.';
  } else if (items.length > 1) {
    problem = 'That wipes your own stuff too. Clear only where CRUMB hides.';
    line = 'Go on, delete your passwords too. I dare you.';
  } else if (hash(`${range}|${items.join('|')}`) !== L3_ANSWER_HASH) {
    problem = 'Not quite. Check both fragments.';
    line = 'Close. Not close enough.';
  }

  if (problem) {
    logWrong(3, key);
    if (triedBefore) line = 'You tried exactly that already. I remember everything.';
    setFeedback(el.clearFeedback, 'error', problem);
    play('error');
    shake(el.form3);
    say(line, 'smug');
    return;
  }

  win();
}

function onClearCancel() {
  if (state.phase !== 'playing') return;
  closeClearDialog();
  play('click');
  say('Cancelled. Good. Leave me in peace.', 'smug');
}

/** Ctrl+Shift+Delete (Cmd+Shift+Backspace on Mac) opens the dialog on tab 3. */
function onGlobalShortcut(e) {
  const isShortcut = e.shiftKey && ((e.ctrlKey && e.key === 'Delete') || (e.metaKey && e.key === 'Backspace'));
  if (!isShortcut || state.phase !== 'playing' || state.level !== 3) return;
  e.preventDefault();
  openClearDialog(document.activeElement);
}


/* =====================================================================
   10. BROWSER CHROME (tabs, fragments, hint, menu, drawers, taunts)
   ===================================================================== */

/** Show the tab's state: icon, text, attributes. Called whenever anything changes. */
function renderTabs() {
  el.tabs.forEach((tab) => {
    const n = Number(tab.dataset.level);
    const tabState = state.solved.has(n) ? 'solved' : n > state.unlocked ? 'locked' : 'open';
    tab.dataset.state = tabState;
    tab.querySelector('use').setAttribute('href',
      tabState === 'locked' ? '#i-lock' : tabState === 'solved' ? '#i-check' : LEVELS[n].icon);
    tab.querySelector('.tab-state').textContent =
      tabState === 'locked' ? 'Locked' : tabState === 'solved' ? 'Solved' : 'Open';
    if (tabState === 'locked') tab.setAttribute('aria-disabled', 'true');
    else tab.removeAttribute('aria-disabled');
    const selected = n === state.level;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1; // roving tabindex: only the current tab is in the Tab order
  });
}

/** Switch the visible tab (level). */
function switchLevel(n, { quiet = false } = {}) {
  if (n > state.unlocked) return;
  state.level = n;
  [1, 2, 3].forEach((i) => { el.levels[i].hidden = i !== n; });
  el.hudLevel.textContent = String(n);
  el.addressText.textContent = LEVELS[n].address;
  hideHint();
  renderTabs();
  // First visit to Tab 2 in this run: the pop-up storm starts.
  if (n === 2 && state.phase === 'playing' && !state.popupsSpawned) spawnStorm();
  updatePopupUI(); // the blocker icon only shows on Tab 2
  retrigger(el.levels[n], 'level-enter');
  if (!quiet) play('click');
}

function onTabClick(e) {
  if (state.phase !== 'playing') return;
  const n = Number(e.currentTarget.dataset.level);
  if (n > state.unlocked) {
    play('error');
    say('Locked. Finish this tab first.', 'angry');
    return;
  }
  if (n !== state.level) switchLevel(n);
}

/** Left/Right/Home/End move between tabs (standard tablist keys). */
function onTabKey(e) {
  if (state.phase !== 'playing') return;
  const i = el.tabs.indexOf(e.currentTarget);
  let next = null;
  if (e.key === 'ArrowRight') next = (i + 1) % el.tabs.length;
  if (e.key === 'ArrowLeft') next = (i - 1 + el.tabs.length) % el.tabs.length;
  if (e.key === 'Home') next = 0;
  if (e.key === 'End') next = el.tabs.length - 1;
  if (next === null) return;
  e.preventDefault();
  const target = el.tabs[next];
  const n = Number(target.dataset.level);
  if (n <= state.unlocked) switchLevel(n);
  // Locked tabs can still receive focus so screen readers hear "Locked".
  el.tabs.forEach((t) => { t.tabIndex = t === target ? 0 : -1; });
  target.focus();
}

function unlockLevel(n) {
  state.unlocked = Math.max(state.unlocked, n);
  if (n === 3) {
    el.recap1.textContent = 'CACHE · where CRUMB hides';
    el.recap2.textContent = '7 DAYS · how long it has been there';
  }
  renderTabs();
}

/** After solving, move to the next tab once the player has seen the success. */
function scheduleAdvance(n) {
  clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    if (state.phase === 'playing' && state.unlocked >= n) {
      switchLevel(n);
      el.tabs[n - 1].focus();
    }
  }, AUTO_ADVANCE_MS);
}

function giveFragment(n) {
  state.fragments[n] = FRAGMENTS[n];
  el.frag[n].dataset.state = 'filled';
  el.fragValue[n].textContent = FRAGMENTS[n];
  retrigger(el.frag[n], 'just-filled');
  setTimeout(() => el.frag[n].classList.remove('just-filled'), 1500);
}

// ---- Hint ----------------------------------------------------------------

function onHint() {
  if (state.phase !== 'playing') return;
  if (!el.hintBox.hidden) { hideHint(); return; }
  el.hintText.textContent = HINTS[state.level];
  el.hintBox.hidden = false;
  el.btnHint.setAttribute('aria-expanded', 'true');
  state.hintsSeen.add(state.level); // a Set: each level's hint counts once
  play('click');
}

function hideHint() {
  el.hintBox.hidden = true;
  el.btnHint.setAttribute('aria-expanded', 'false');
}

// ---- Taunt buttons: every exit leads back here --------------------------

function taunt(key, extra) {
  return () => {
    if (state.phase !== 'playing') return;
    play('error');
    say(nextTaunt(key), 'smug');
    if (extra) extra();
  };
}

// ---- Browser menu (⋮) ----------------------------------------------------

// Includes role="menuitemcheckbox" ("View as robot").
const menuItems = () => [...el.menu.querySelectorAll('[role^="menuitem"]')];

function openMenu() {
  closeDrawer(false);
  el.menu.hidden = false;
  el.btnMenu.setAttribute('aria-expanded', 'true');
  menuItems()[0].focus();
}

function closeMenu(refocus) {
  if (el.menu.hidden) return;
  el.menu.hidden = true;
  el.btnMenu.setAttribute('aria-expanded', 'false');
  if (refocus) el.btnMenu.focus();
}

function onMenuButton() {
  if (state.phase !== 'playing') return;
  play('click');
  if (el.menu.hidden) openMenu(); else closeMenu(true);
}

function onMenuKey(e) {
  const items = menuItems();
  const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
  if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
  if (e.key === 'Tab') closeMenu(false);
}

// ---- Drawers (Pop-ups blocked, Site data, Settings) ---------------------

// Which level's clue lives in which drawer. (Tab 1's clue is the robot view.)
const DRAWER_CLUE = new Map([[el.drawerPopups, 2], [el.drawerSettings, 3]]);
// Address-bar buttons that report their drawer with aria-expanded.
const DRAWER_TOGGLE = new Map([[el.drawerSite, el.btnSiteInfo], [el.drawerPopups, el.btnPopups]]);

function openDrawer(drawer, opener) {
  if (state.phase !== 'playing') return;
  closeMenu(false);
  closeDrawer(false); // one drawer at a time
  drawer.hidden = false;
  openDrawerInfo = { el: drawer, opener };
  if (DRAWER_TOGGLE.has(drawer)) DRAWER_TOGGLE.get(drawer).setAttribute('aria-expanded', 'true');

  // Opening the clue drawer for an unlocked level counts as finding its clue.
  const clueLevel = DRAWER_CLUE.get(drawer);
  if (clueLevel && clueLevel <= state.unlocked) state.cluesFound.add(clueLevel);

  play('click');
  drawer.querySelector('[data-close]').focus();
}

function closeDrawer(restoreFocus = true) {
  if (!openDrawerInfo) return;
  const { el: drawer, opener } = openDrawerInfo;
  drawer.hidden = true;
  if (DRAWER_TOGGLE.has(drawer)) DRAWER_TOGGLE.get(drawer).setAttribute('aria-expanded', 'false');
  openDrawerInfo = null;
  if (restoreFocus && opener && !opener.hidden && state.phase === 'playing') opener.focus();
}

function onSiteInfo() {
  if (state.phase !== 'playing') return;
  if (openDrawerInfo && openDrawerInfo.el === el.drawerSite) closeDrawer(true);
  else openDrawer(el.drawerSite, el.btnSiteInfo);
}

/** Fill the padlock drawer with CRUMB's (flavour) cookies. */
function renderSiteCookies() {
  el.siteCookies.replaceChildren(...SITE_COOKIES.map((c) => {
    const li = document.createElement('li');
    li.className = 'site-cookie';
    const name = document.createElement('code');
    name.className = 'site-cookie-name';
    name.textContent = c.name;
    const eq = document.createElement('span');
    eq.className = 'site-cookie-eq';
    eq.textContent = '=';
    const value = document.createElement('code');
    value.className = 'site-cookie-value';
    value.textContent = c.value;
    const desc = document.createElement('span');
    desc.className = 'site-cookie-desc';
    desc.textContent = c.desc;
    li.append(name, eq, value, desc);
    return li;
  }));
}

// ---- Global keys and clicks ---------------------------------------------

function onGlobalKey(e) {
  onGlobalShortcut(e);
  if (e.key !== 'Escape' || state.phase !== 'playing') return;
  if (el.dialogClear.open) return; // the dialog closes itself on Esc
  if (!el.menu.hidden) { closeMenu(true); return; }
  if (openDrawerInfo) closeDrawer(true);
}

function onDocumentClick(e) {
  // Clicking outside the menu closes it.
  if (!el.menu.hidden && !e.target.closest('.menu-wrap')) closeMenu(false);
}


/* =====================================================================
   11. REAL-BROWSER FEATURES
   ===================================================================== */

// ---- Feature 1a: the real tab title -------------------------------------

function updateTitle() {
  if (state.phase !== 'playing') return;
  if (document.hidden) document.title = HIDDEN_TITLE;
  else if (Date.now() < state.titleTauntUntil) document.title = state.titleTaunt;
  else document.title = `${mss(state.remaining)} left · CRUMB`;
}

// ---- Feature 1b: the favicon is a cookie that gets bitten ---------------

const favCanvas = document.createElement('canvas');
favCanvas.width = favCanvas.height = 64;

// Where bites land around the edge (angles in radians), in order.
const BITE_ANGLES = [-0.7, 0.9, 2.4, 3.7, 5.0];
const MAX_BITES = BITE_ANGLES.length;

/** Draw the butter cookie with `bites` bites taken. crumbsOnly = it's gone. */
function drawFavicon(bites, crumbsOnly = false) {
  const ctx = favCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, 64, 64);
  ctx.globalCompositeOperation = 'source-over';

  if (crumbsOnly) {
    // A few crumbs where the cookie used to be.
    const crumbs = [[18, 44, 5], [30, 50, 4], [44, 42, 6], [38, 54, 3], [24, 54, 3], [50, 52, 3]];
    for (const [x, y, r] of crumbs) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#e0a955';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#b9792c';
      ctx.stroke();
    }
  } else {
    // Biscuit body with a darker baked edge.
    ctx.beginPath();
    ctx.arc(32, 32, 27, 0, Math.PI * 2);
    ctx.fillStyle = '#e0a955';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#b9792c';
    ctx.stroke();

    // Docking holes.
    ctx.fillStyle = '#b9792c';
    for (const [x, y] of [[32, 13], [16, 38], [48, 38], [32, 50], [22, 18], [42, 18]]) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Two eyes: it's CRUMB.
    ctx.fillStyle = '#16213f';
    for (const x of [25, 39]) {
      ctx.beginPath();
      ctx.arc(x, 30, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bites: cut circles out of the edge.
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < Math.min(bites, MAX_BITES); i++) {
      const a = BITE_ANGLES[i];
      ctx.beginPath();
      ctx.arc(32 + Math.cos(a) * 29, 32 + Math.sin(a) * 29, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  setFavicon(favCanvas.toDataURL('image/png'));
}

function setFavicon(url) {
  let link = document.querySelector('link[rel~="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = 'image/png';
  link.href = url;
}

/** More time gone = more bites. Redraw only when the bite count changes. */
function updateFaviconBites() {
  const elapsed = 1 - state.remaining / START_SECONDS;
  const bites = Math.min(MAX_BITES, Math.floor(elapsed * (MAX_BITES + 0.5)));
  if (bites === state.bites) return;
  state.bites = bites;
  try { drawFavicon(bites); } catch { /* favicon is decoration */ }
}

// ---- Feature 2: real cookies ---------------------------------------------
// file:// pages may block cookies, so every call is wrapped in try/catch.

function setCookie(name, value) {
  try { document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=86400; SameSite=Lax`; } catch { /* ignore */ }
}

function deleteCookie(name) {
  try { document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`; } catch { /* ignore */ }
}

function deleteAllCrumbCookies() {
  REAL_COOKIES.forEach(deleteCookie);
}

function onVisibilityChange() {
  // When the player looks away, the real tab title begs them to come back.
  updateTitle();
}


/* =====================================================================
   12. ENDINGS
   ===================================================================== */

/** Close any open dialog, drawer, menu and hint (used by both endings). */
function closeEverything() {
  closeClearDialog();
  closeMenu(false);
  closeDrawer(false);
  hideHint();
  clearTimeout(advanceTimer);
}

function win() {
  if (state.phase !== 'playing') return;
  // Freeze the clock at its exact current value.
  const remaining = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
  if (remaining <= 0) { timeout(); return; } // a late submit never wins
  state.remaining = remaining;
  state.phase = 'won';
  clearInterval(timerId);
  state.solved.add(3);
  renderTabs();
  closeEverything();
  play('win');

  deleteAllCrumbCookies();
  document.title = TITLE_WON;
  try { drawFavicon(0, true); } catch { /* decoration */ }

  // How they escaped.
  el.winHow.textContent =
    'You switched your browser to robot view and picked the five real cookies (C, A, C, H, E: CRUMB hides in the CACHE). ' +
    "You blocked CRUMB's ads, read its bakery receipt and worked out it was baked 7 DAYS ago. Then you cleared only " +
    'cached images and files from the last 7 days, and your browser forgot CRUMB for good.' +
    ' Check your real browser cookies for this site: CRUMB is gone.';

  // Verdict, based on how they played.
  const hints = state.hintsSeen.size;
  let verdict;
  if (hints === 0 && state.wrong === 0) verdict = 'Clean escape. CRUMB never saw it coming.';
  else if (hints === 0) verdict = 'No hints. CRUMB is impressed, which is a new feeling for a cookie.';
  else verdict = 'You had help. CRUMB will remember that. Oh wait, it won\'t.';
  const lastWords = funniestWrongAnswer();
  if (lastWords) verdict += ' ' + lastWords;
  el.winVerdict.textContent = verdict;

  // Stats.
  const stats = [
    ['Time left', mss(remaining)],
    ['Wrong answers', String(state.wrong)],
    ['Hints used', `${hints} of 3`],
    ['Clues found', `${state.cluesFound.size} of 3`],
  ];
  el.winStats.replaceChildren(...stats.flatMap(([label, value]) => {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    return [dt, dd];
  }));

  showScreen('won');
  mountWin();
  el.winTitle.focus();
}

/** Pick one wrong answer for CRUMB's last words (feature 3). */
function funniestWrongAnswer() {
  const log = state.wrongLog;
  if (!log.length) return '';
  if (log.some((w) => w.level === 2 && /\b(9|nine)\b/i.test(w.value))) return "Its last words: 'you typed 9, the day I was baked.'";
  if (log.some((w) => w.level === 1 && w.trap)) return "Its last words: 'you picked the pictures of cookies, adorable.'";
  if (log.some((w) => w.level === 3 && w.value.includes('cookies') && !w.value.includes('cache'))) return "Its last words: 'cookies? really? I moved out.'";
  const l2 = log.filter((w) => w.level === 2).pop();
  if (l2) return `Its last words: 'you typed ${l2.value.slice(0, 12)}, adorable.'`;
  if (log.some((w) => w.level === 3)) return "Its last words: 'you almost deleted your passwords for me.'";
  return "Its last words: 'you couldn't even pass my CAPTCHA on the first go.'";
}

function timeout() {
  if (state.phase !== 'playing') return;
  state.phase = 'timeout';
  state.remaining = 0;
  clearInterval(timerId);
  closeEverything();
  renderTimer(0, false);
  play('lose');
  document.title = TITLE_TIMEOUT;
  try { drawFavicon(MAX_BITES); } catch { /* decoration */ }
  showScreen('timeout');
  el.timeoutTitle.focus();
}

// ---- 3D (optional) --------------------------------------------------------

async function mountIntro() {
  try { if (introTin) introTin.dispose(); } catch { /* ignore */ }
  introTin = null;
  el.sceneIntro.classList.remove('scene3d--fallback');
  const mod = await loadScene3d();
  try {
    if (mod && mod.webglAvailable() && state.phase === 'intro') {
      introTin = mod.mountIntroTin(el.sceneIntro, { reducedMotion });
      return;
    }
  } catch { introTin = null; }
  el.sceneIntro.classList.add('scene3d--fallback');
}

async function mountWin() {
  const mod = await loadScene3d();
  try {
    if (mod && mod.webglAvailable() && state.phase === 'won') {
      winScene = mod.mountWinScene(el.sceneWin, { reducedMotion });
      return;
    }
  } catch { winScene = null; }
  el.sceneWin.classList.add('scene3d--fallback');
}


/* =====================================================================
   13. RESTART
   Puts every piece back: timer, fragments, clues, hints, locks, inputs.
   ===================================================================== */

function restart() {
  if (state.phase !== 'won' && state.phase !== 'timeout') return;
  clearInterval(timerId);
  clearTimeout(advanceTimer);
  closeEverything();
  state = freshState();

  // Timer.
  lastDigits.fill('');
  renderTimer(START_SECONDS, false);
  el.timer.classList.remove('is-urgent');
  el.timerWarning.hidden = true;

  // Fragments.
  [1, 2].forEach((n) => {
    el.frag[n].dataset.state = 'empty';
    el.frag[n].classList.remove('just-filled');
    el.fragValue[n].textContent = 'empty';
  });
  el.recap1.textContent = '';
  el.recap2.textContent = '';

  // Level 1: fresh tiles (no selection, no letters, enabled), robot view off.
  renderCaptcha();

  // Level 2: no pop-ups, blocker hidden, receipt usable again.
  el.popupLayer.replaceChildren();
  el.receiptPage.inert = false;
  el.btnPopups.hidden = true;
  el.btnPopups.setAttribute('aria-expanded', 'false');
  el.popupsCount.textContent = '0';
  el.answer2.value = '';
  el.answer2.disabled = false;
  el.form2.querySelector('button[type="submit"]').disabled = false;
  clearFeedback(el.answer2Feedback);

  // Level 3.
  el.form3.reset();
  clearFeedback(el.clearFeedback);

  // Chrome.
  switchLevel(1, { quiet: true });
  el.crumbSays.textContent = DEFAULT_LINE;
  el.crumbFace.classList.remove('is-smug', 'is-angry', 'is-scared');

  // Real-browser features.
  deleteAllCrumbCookies();
  document.title = TITLE_INTRO;
  try { drawFavicon(0); } catch { /* decoration */ }

  // 3D.
  try { if (winScene) winScene.dispose(); } catch { /* ignore */ }
  winScene = null;
  el.sceneWin.classList.remove('scene3d--fallback');

  showScreen('intro');
  mountIntro();
  el.btnStart.focus();
}


/* =====================================================================
   14. INIT
   ===================================================================== */

function init() {
  // Static content.
  renderSiteCookies();
  renderCaptcha();
  renderTabs();
  renderTimer(START_SECONDS, false);
  const meta = el.btnStart.querySelector('.btn-meta');
  if (meta) meta.textContent = mmss(START_SECONDS);
  document.title = TITLE_INTRO;
  try { drawFavicon(0); } catch { /* decoration */ }
  showScreen('intro');

  // Intro and endings.
  el.btnStart.addEventListener('click', onStart);
  el.btnRestartWin.addEventListener('click', restart);
  el.btnRestartTimeout.addEventListener('click', restart);

  // Tabs.
  el.tabs.forEach((tab) => {
    tab.addEventListener('click', onTabClick);
    tab.addEventListener('keydown', onTabKey);
  });

  // Toolbar and taunts.
  el.btnCloseTab.addEventListener('click', taunt('closeTab', () => shake(el.browser)));
  el.btnBack.addEventListener('click', taunt('back'));
  el.btnForward.addEventListener('click', taunt('forward'));
  el.btnReload.addEventListener('click', taunt('reload'));
  el.menuExit.addEventListener('click', taunt('exit', () => closeMenu(true)));
  el.btnHint.addEventListener('click', onHint);
  el.btnSiteInfo.addEventListener('click', onSiteInfo);

  // Menu.
  el.btnMenu.addEventListener('click', onMenuButton);
  el.menu.addEventListener('keydown', onMenuKey);
  el.menuRobot.addEventListener('click', onRobotToggle);
  el.menuSettings.addEventListener('click', () => openDrawer(el.drawerSettings, el.btnMenu));

  // Drawers: every [data-close] button closes its drawer.
  document.querySelectorAll('.drawer [data-close]').forEach((b) =>
    b.addEventListener('click', () => closeDrawer(true)));
  el.btnOpenClear.addEventListener('click', () => {
    if (state.phase !== 'playing') return;
    closeDrawer(false);
    openClearDialog(el.btnMenu);
  });

  // Level 1.
  el.captchaGrid.addEventListener('click', onCaptchaClick);
  el.captchaGrid.addEventListener('keydown', onCaptchaKey);
  el.btnVerify.addEventListener('click', onVerify);

  // Level 2.
  el.popupLayer.addEventListener('click', onPopupLayerClick);
  el.btnPopups.addEventListener('click', onPopupsButton);
  el.btnBlockPopups.addEventListener('click', onBlockPopups);
  el.form2.addEventListener('submit', onSubmit2);

  // Level 3.
  el.form3.addEventListener('submit', onSubmit3);
  el.btnClearCancel.addEventListener('click', onClearCancel);
  el.dialogClear.addEventListener('close', () => {
    // Return focus to whatever opened the dialog (if it's still visible).
    if (state.phase === 'playing' && dialogOpener && dialogOpener.isConnected && dialogOpener.offsetParent) {
      dialogOpener.focus();
    }
  });

  // Global.
  document.addEventListener('keydown', onGlobalKey);
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Optional 3D tin on the intro.
  mountIntro();

  // Read-only debug hook for the tests. Contains no answers.
  window.__crumb = {
    get state() {
      return {
        phase: state.phase,
        level: state.level,
        unlocked: state.unlocked,
        fragments: { ...state.fragments },
        remaining: state.remaining,
        hintsUsed: state.hintsSeen.size,
        wrong: state.wrong,
        robotView: state.robotView,
        adsBlocked: state.adsBlocked,
        cluesFound: state.cluesFound.size,
      };
    },
  };
}

init();
