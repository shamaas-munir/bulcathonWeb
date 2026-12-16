# CRUMB · Escape the Internet

A five-minute browser escape room, built for **BULCATHON 2026**.

You clicked "Accept all cookies" one time too many. **CRUMB**, a cookie-consent banner that became self-aware, has trapped you in a fake browser: every exit leads back to the same page. The whole thing lives inside a vintage butter-cookie tin. You get three locked tabs and one 05:00 countdown. Solve each tab to earn a fragment of the way out, then use both fragments to make the browser forget CRUMB for good. Every puzzle is built from something you already know from the real web: CAPTCHAs, image descriptions, pop-ups and permission prompts, the address bar and the settings menu.

## Play it

**https://shamaas-munir.github.io/bulcathonWeb/**

No login, no install. Works on desktop and mobile.

## How to play

- **Goal:** escape before the clock reaches 00:00.
- **The clock:** one 05:00 countdown. It starts when you press **Start the clock** and keeps running across all three tabs.
- **Three tabs, in order:** each tab stays locked until you solve the one before it.
- **Two fragments:** tabs 1 and 2 each give you a fragment, shown in the jar at the top. Tab 3 needs both.
- **Clues** hide in the browser itself: its menu, the address bar, the page. The **Hint** button gives a nudge without the answer.
- **Wrong answers** are fine: CRUMB tells you what went wrong, you keep your fragments, and you try again.
- **Controls:** tap or click on any device. On a keyboard, Tab moves focus, Enter or Space presses, and Esc closes panels.

## Features

- **Three different puzzle mechanics:**
  - **Tab 1, a reverse CAPTCHA:** "Prove you're not human." Only robots may leave, so you have to pick tiles the way a robot would. The browser has a robot view that shows the page as a machine reads it, through its image descriptions (alt text).
  - **Tab 2, a pop-up storm:** your page is buried under ads and permission prompts. Some close buttons are real and some are fakes that make things worse. Your browser's own pop-up blocker can help. Once the page is clear you still have to read what's underneath and work something out.
  - **Tab 3, the exit:** set up a real-looking "Clear browsing data" dialog using both fragments.
- **The real tab fights back:** your actual browser tab title shows the countdown and CRUMB's taunts, and the favicon is a canvas-drawn cookie that gets **bitten smaller** as time runs out.
- **Real cookies:** each fragment is written as a real `document.cookie`. Escaping deletes them all, so you can check your browser and see that CRUMB is really gone. Restart clears them too.
- **CRUMB remembers you:** it quotes your wrong answers back at you, and the ending verdict depends on how you played (hints used, wrong answers).
- **3D cookie tin** made with Three.js: drag to spin it on the intro, and watch the lid fly off when you win. The game still works fully if WebGL is unavailable.
- **Sound made with the Web Audio API:** tin taps, an error clunk, unlock chimes, a biscuit crunch on win, and ticking in the last seconds. There are no audio files.
- **Accessible:** full keyboard play, touch-friendly targets, screen-reader labels and live regions (CRUMB's banner is announced), colour always paired with text or an icon, and `prefers-reduced-motion` respected. The CAPTCHA tiles carry real alt text, so screen-reader users hear the page the way the robot does.

## How it meets the brief

| Required behaviour | How CRUMB does it |
|---|---|
| Intro explains goal and controls | Intro card lists the goal, rules and controls before anything starts |
| One countdown, starts only on Start, spans all levels | A single 05:00 timer starts on **Start the clock** and never resets between tabs |
| Hidden clue plus separate optional hint per level | Each tab has a clue hidden in the browser chrome (the menu or the address bar) and a Hint button that nudges without revealing the answer |
| Levels locked until solved | Tabs 2 and 3 show a lock and "Locked" until the previous tab is solved |
| Wrong answers: feedback, retry, fragments kept | CRUMB's cookie banner gives specific feedback; fragments in the jar are never lost |
| Fragments visible, final puzzle needs both | Fragments sit in the HUD jar and are recapped in tab 3; the exit only opens with both |
| Win stops the clock and explains the escape | The clock freezes and the win screen explains how you escaped, with stats |
| Timeout at 00:00 disables everything | Timeout screen appears, all actions are disabled; a late submit never wins |
| Restart resets everything | Timer, fragments, clues, hints, locks and real cookies all reset |
| At least 2 mechanics | 3: select tiles from a robot's point of view, tell real controls from fake ones and deduce, configure a dialog |
| Level and time always shown; touch and keyboard; colour plus text | HUD always shows tab number and time; keyboard and touch both supported; every colour cue has a label or icon |

## Run locally

The game uses ES modules, so it must be served over HTTP. Opening `index.html` directly (`file://`) will not work.

```bash
npx http-server .
```

Then open the address it prints (usually http://localhost:8080). The VS Code **Live Server** extension works too.

## Deploy

GitHub Pages: in the repo go to **Settings → Pages → Build and deployment → Deploy from a branch**, choose `main` and `/ (root)`, then save. The site appears at `https://<user>.github.io/<repo>/` within a minute or two. There is no build step.

## Testing

Automated tests use Playwright with headless Chromium:

```bash
cd tests
npm install
npx playwright test
```

The suite covers the timer, level locks, wrong answers, a full win, timeout (including "a late submit never wins"), restart, keyboard-only and touch playthroughs, screenshots at three widths, zero console errors, and an axe-core accessibility scan.

**Demo tip:** add `?seconds=20` to the URL to start the clock at 20 seconds, so you can show the timeout screen quickly.

## Tools used

- **Claude Code** with **Claude Opus 5.5** as the AI coding agent
- **Impeccable** design skill, for the visual direction and design audits
- **Playwright** for automated end-to-end and visual testing
- **Three.js** (r170) for the 3D cookie tin
- Plain HTML, CSS and JavaScript, hosted on GitHub Pages

## Credits

- [Three.js](https://threejs.org/), MIT License, loaded from jsDelivr
- Fonts: [Bagel Fat One](https://fonts.google.com/specimen/Bagel+Fat+One) and [Atkinson Hyperlegible](https://fonts.google.com/specimen/Atkinson+Hyperlegible), SIL Open Font License, via Google Fonts (self-hosted in `assets/fonts/`)
- Icon paths adapted from [Lucide](https://lucide.dev/), ISC License
- All sound is synthesized in the browser; no third-party audio

## Process evidence

One change we made, tested and kept:

| | |
|---|---|
| **Problem found** | _(to be filled in)_ |
| **Prompt / change** | _(to be filled in)_ |
| **Test that proves it** | _(to be filled in)_ |
| **Result (before → after)** | _(to be filled in: screenshot or commit link)_ |

## Team

| Member name | Registration ID |
|---|---|
| _(name)_ | _(registration ID)_ |
