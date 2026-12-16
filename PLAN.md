# CRUMB · Escape the Internet: build plan

BULCATHON 2026 entry. **Read this file first** if you're picking the work up in a new session (local or cloud).
Also read `PRODUCT.md` (product truth) and `.impeccable/surfaces/index-html.md` (design direction contract).

---

## 1. The game in one paragraph

A 5-minute web escape room. **CRUMB** is a cookie-consent banner that became self-aware and trapped the player inside a fake browser: every exit leads back to the same page. The look is a **vintage Danish butter-cookie tin**, with CRUMB living inside it. There are three tabs (levels), each locked until the previous one is solved. Tab 1 gives fragment **CACHE** (where CRUMB hides). Tab 2 gives fragment **7 DAYS** (how long it has been there). In Tab 3 the player uses both fragments in the browser's "Clear browsing data" dialog to delete CRUMB and escape.

## 2. Decisions already made (don't reopen them)

| Topic | Decision | Why |
|---|---|---|
| Stack | Plain HTML + CSS + vanilla JS ES modules. No build step. | Few-hour deadline, solo builder, easy to explain, nothing to break |
| Hosting | GitHub Pages from this repo (`main` branch, root) | Free public link, no login |
| Backend | None | Brief says optional. Answers are lightly hashed in JS |
| 3D | Three.js r170 via importmap from jsDelivr. Used **only** on the intro tin and the win scene | Fast, no build. The game works if WebGL fails |
| Fonts | Self-hosted in `assets/fonts/`: Bagel Fat One (display), Atkinson Hyperlegible (body) | Distinctive, accessible, offline-safe |
| Icons | Inline SVG sprite in `index.html` (paths adapted from Lucide, ISC) | No emoji icons |
| Sound | Generated with the Web Audio API in `js/sfx.js`, no audio files | No assets to fetch |
| Design skill | Impeccable (`/impeccable`), installed globally | Avoids the generic AI look |
| Puzzle originality | History/cookie puzzles replaced (now: reverse CAPTCHA + pop-up storm) | The brief's own example is a history clue, and most teams will build it |

## 3. Visual direction (binding)

- **Tin royal blue** owns the background. A gold-foil double-rule frame with corner rosettes sits around it.
- The browser page is **pleated cool-white paper** (like a cupcake paper cup).
- Buttons are **baked-biscuit gold** with docking-hole dots.
- **Jam red** is used only for danger or CRUMB's threats, always paired with text or an icon.
- The timer is **four digit "cups"**, flipping on change and turning urgent under one minute.
- Fragments sit in two cups in the HUD ("the jar").
- CRUMB speaks through the **cookie-consent banner fixed at the bottom**. That banner is the feedback bar.
- Avoid the dark hacker or neon-terminal look, gradient text, glassmorphism, emoji icons, and side-bar accent borders.

Palette: `--tin #1d3a8f` `--tin-dark #142a6b` `--tin-light #2f55b8` `--gold #d4a84b` `--gold-dark #9c7426` `--gold-light #f0d58c` `--paper #f7f8fb` `--paper-shade #e6e9f2` `--ink #16213f` `--ink-soft #3a4670` `--biscuit #e0a955` `--biscuit-edge #b9792c` `--biscuit-light #f1c983` `--jam #c8323c`

**Palette update (user request, 2026-12-16): full candy-tin palette for a game feel.** Tin blue stays the ground and gold the ornaments. New roles: --sun #ffc93c for primary actions and the timer, --pink #ff6fae for CRUMB, ads and danger fills (error text stays --jam), --mint #2ec4a0 for success and solved states, --grape #8b5cf6 for hints and clues. Each tab has its own colour: Captcha mint, Pop-ups pink, Exit sun. Text contrast stays at 4.5:1 or better, and colour always comes with text or an icon.

## 4. Required gameplay (from the brief, and judged)

- [ ] Intro explains the goal and controls. A single 05:00 countdown starts **only** on Start and runs across all 3 levels
- [ ] Each level has a hidden clue plus a separate optional hint that doesn't reveal the answer
- [ ] Levels are locked until the current one is solved. Wrong answers get feedback and a retry, and earned fragments are kept
- [ ] Fragments stay visible in the HUD. The final puzzle needs both
- [ ] A win stops the clock and shows how the player escaped
- [ ] At 00:00 a timeout screen appears and all actions are disabled. **A late submit never wins**
- [ ] Restart after either ending resets the timer, fragments, clues, hints and locks
- [ ] At least 2 different mechanics (we have 3: select + switch perspective, discriminate + deduce, configure)
- [ ] Level and time are always shown. Touch on mobile, keyboard on desktop. Colour is always paired with text or an icon

## 5. Puzzle design

### Tab 1 · Captcha, "Prove you're not human" (mechanic: tile selection + perspective switch)
A reverse CAPTCHA: "Only robots may leave. Select every square a robot would call a cookie." A 4×4 grid of picture tiles, then **Verify**. Robots don't see pictures, they read alt text.
- **Clue:** Menu ⋮ → **View as robot** (images off, descriptions on) shows each tile's description instead of its picture
- Grid in reading order (picture / description): 1 cookie / Brown coat button, 2 cat / Chocolate chip cookie, 3 padlock / Padlock, 4 cookie / Round beer coaster, 5 cloud / Almond cookie, 6 cookie / Full moon, 7 car / Car, 8 bell / Coconut cookie, 9 cookie / Pizza seen from above, 10 flower / Flower, 11 umbrella / Hazelnut cookie, 12 fish / Fish, 13 bicycle / Bicycle, 14 cookie / Clock face, 15 key / Key, 16 mouse pointer / Elderflower cookie
- The 5 cookie **pictures** are traps: their descriptions are not cookies
- **Solution:** select tiles 2, 5, 8, 11, 16 and Verify. The first letters of their descriptions (in grid order) spell **CACHE**, which is fragment 1
- Wrong-answer feedback: "You selected N squares. K of them are what a robot would call a cookie." Plus a taunt when any cookie picture is selected
- **Hint:** "Robots don't look at pictures. They read the words hidden behind them. Your browser can show you the page the way a robot does: check its menu."
- Accessibility: the alt text is real, so screen-reader users effectively play as the robot from the start

### Tab 2 · Pop-ups, "Pop-up storm" (mechanic: tell real controls from fake, use a real browser feature, then read + deduce)
Opening the tab buries CRUMB's bakery receipt under pop-ups:
- 4 **real browser permission dialogs** ("crumb:// says … wants to show notifications / know your location / use your camera / remember you forever"). Block, Allow and the close button all dismiss them
- 5 **ads with fake × buttons**. Clicking the fake × or "Claim" spawns two more ads (capped)
- **Clue:** the pop-ups-blocked icon in the address bar (with a count badge) → **Always block pop-ups from crumb://** removes every ad
- Close the real dialogs, then read: the receipt says "Baked on Tuesday 9 December" and the page says "Today is Tuesday 16 December"
- **Question:** "How many days old is CRUMB?" Accept a standalone `7` or `seven`. Specials: `9` → that's the bake date; `16` → that's today; anything else → "compare the day I was baked with today"
- Fragment 2 = **7 DAYS**
- **Hint:** "Not every × is a real close button. Real browsers have a better way to stop pop-ups: look at the address bar."

### Tab 3 · Exit (mechanic: configure using both fragments)
- **Clue:** Menu → Settings → Privacy → "Clear browsing data" (also the shortcut Ctrl+Shift+Delete). A sticky note says "Browsers can forget things on purpose. Somewhere in its settings."
- Dialog: time range (hour / 24h / **7 days** / All time, which is disabled and "Locked by CRUMB") plus items (history, downloads, cookies, **cache**, passwords, autofill)
- **Solution:** range = Last 7 days and items = **only** Cached images and files
- Feedback: hour or 24h → "I'm older than that". Cookies without cache → "I moved out of the cookie jar". Cache plus extra items → "that wipes your own stuff too"
- **Hint:** "Fragment 1 says WHERE. Fragment 2 says HOW LONG. Browsers have a tool for forgetting exactly that: check the menu's Settings."

### Endings
- **Win:** the clock stops, the 3D tin lid flies off and CRUMB crumbles. The screen says how they escaped, gives a verdict that depends on hints and wrong answers, and shows stats: time left, wrong answers, hints used, clues found.
- **Timeout:** "00:00. CRUMB keeps you." Everything is disabled and inert.
- **Restart** returns to the intro. The clock starts again only on Start.

### The loop (flavour)
The close-tab ×, Back, Forward, Reload and Menu → Exit buttons all make CRUMB taunt you instead. "Nice try. Tab reopened."

## 6. Standout features (user approved 1–5)

1. **The real tab fights back:** the real `document.title` shows the countdown and taunts. The real favicon is a canvas-drawn cookie that gets **bitten smaller** as time runs out.
2. **Real cookies:** each fragment is written as a real `document.cookie` (`crumb_fragment_1=CACHE`, `crumb_fragment_2=7DAYS`, `crumb=alive`). Winning deletes them all, and the ending says "Check your real cookies: CRUMB is gone." Restart clears them too.
3. **CRUMB remembers you:** it quotes your wrong answers back at you ("You typed 16. Adorable.") and the ending verdict reflects how you played.
4. **3D cookie tin** (Three.js): on the intro you drag to spin it, and Start opens the lid. On a win, the lid comes off and CRUMB bursts into crumbs.
5. **Sound** made with Web Audio: clicks, error clunk, unlock chime, a crunch on win, ticking in the last 10 seconds.

## 7. File map and ownership

| File | Owner (parallel agent) | Contract |
|---|---|---|
| `index.html` | done (orchestrator) | The fixed DOM contract: all IDs live here |
| `css/style.css` | Styling agent | Styles every class and state listed in this plan |
| `js/game.js` | Game-logic agent | State machine, timer, 3 levels, chrome, endings, features 1–3 |
| `js/scene3d.js` | 3D agent | `webglAvailable()`, `mountIntroTin(el,{reducedMotion}) → {openLid():Promise, dispose()}`, `mountWinScene(el,{reducedMotion}) → {dispose()}` |
| `js/sfx.js` | Sound and docs agent | `sfx.click/error/success/unlock/tick/win/lose()`, unlocked on first gesture |
| `README.md` | Sound and docs agent | Setup, how to play, tools used, credits, deploy steps, demo script |
| `SOLUTION-KEY.md` | Sound and docs agent | **Private, gitignored.** Sent to judges separately |
| `tests/` | Test agent | Playwright suite (see section 8) |

The DOM state hooks that JS toggles and CSS styles: `#app[data-phase=intro|playing|won|timeout]`, `.tab[data-state=locked|open|solved]`, `#timer.is-urgent`, `.digit--flip`, `.jar-cup[data-state=empty|filled]`, `.just-filled`, the captcha grid and robot view (`#captcha`, `#captcha-grid`, `#captcha-mode`, `#menu-robot[aria-checked]`), the pop-up storm (`#popup-layer`, `#btn-popups` with `#popups-count`, `#drawer-popups`, `#btn-block-popups`), `.feedback[data-tone=error|success]`, `.shake`, `.level-enter`, `#crumb-face.is-smug|is-angry|is-scared`, `.banner--pulse`, `.scene3d--fallback`.

Debug parameter: `?seconds=N` starts the clock at N seconds, for recording the timeout clip in the demo.

## 8. Testing (required at every stage)

Use Playwright with headless Chromium (browsers are cached in `%LOCALAPPDATA%/ms-playwright`). Run it from `tests/`: `npm install` then `npx playwright test`. A phase isn't done until this suite passes **and** its screenshots have been opened and checked.

- **Logic:** the timer starts only on Start. The timer keeps running across levels. Locked tabs can't be opened. Wrong answers show feedback and keep fragments. A full win works. Timeout works via `?seconds=3`. **A submit after timeout never wins.** Restart resets everything.
- **Playthroughs:** keyboard only (desktop), and touch-emulated mobile (360×740).
- **Visual:** screenshots at 360, 768 and 1280 pixels wide for intro, each level, drawers, dialog, win and timeout, saved to `tests/screenshots/` (gitignored) and opened for review. Also run `impeccable detect` (the anti-slop detector).
- **Quality:** zero console errors, and an axe-core accessibility scan with no serious or critical violations.

## 9. Phases and status

| Phase | Work | Status |
|---|---|---|
| 0 | Decide story, puzzles and answers, write PRODUCT.md and the design contract | ✅ done |
| 1 | `index.html` skeleton (DOM contract), fonts downloaded | ✅ done |
| 2 | Parallel build: game.js, style.css, scene3d.js, sfx.js and docs, tests | ⏳ in progress |
| 2b | Puzzle redesign: tab 1 History → reverse CAPTCHA (robot view), tab 2 Cookie cipher → pop-up storm. Fastest walkthrough is now longer, about 2–3 min | ⏳ in progress |
| 3 | Integrate, run Playwright, fix every logic and visual bug | ☐ |
| 4 | Impeccable `audit` and finish review, mobile and accessibility pass | ☐ |
| 5 | Deploy to GitHub Pages, test the live link on a phone, record the timeout clip | ☐ |
| 6 | Demo prep: wrong answer → recover → escape → restart. Explain one rule and one tested change | ☐ |

If time runs short, cut polish from phases 4 and 6, never from 3 or 5.

## 10. Submission checklist

- [ ] Public playable URL (GitHub Pages, no login)
- [ ] Repo access for judges, with README setup notes, tools used and credits
- [ ] Private solution key (SOLUTION-KEY.md) sent to judges, **not committed**
- [ ] Evidence of one tested change: a prompt and its result, a screenshot, or a commit diff
- [ ] Member name and registration ID
