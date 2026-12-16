# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: plain HTML, CSS and vanilla JavaScript, no build step, hosted on GitHub Pages from the `shamaas-munir/bulcathonWeb` repo. Chosen because the build window is a few hours, the builder is solo and relies on AI for code, there is nothing to install or break, and the public link comes free from the repo the judges already receive.

## Users

- **Players (judges and other participants):** open a public link on a desktop or phone, with no login, and get five minutes to escape a fictional browser. They arrive cold, at a hackathon judging session, often on mobile, and must understand the goal within seconds.
- **Judges as evaluators:** score the game against a fixed 100-mark rubric during a 3–5 minute live demo, and review the repo and a private solution key.

## Product Purpose

A web escape room for BULCATHON 2026, "Escape the Internet". The last tab will not close: every exit inside a fictional browser leads back to the same page. The player has one 05:00 countdown to clear three linked levels. Levels 1 and 2 each reveal a fragment of the final solution, and level 3 requires both fragments to escape.

Success means every required behaviour works without fail during the live demo: start, clock, level locks, answer checks, both endings, and restart.

## Positioning

The puzzles are made from familiar browser and web elements (tabs, history, address bar, cookies, pop-ups, error pages), so the setting itself is the puzzle.

## Operating Context

- A live 3–5 minute demo: enter a wrong answer, recover, escape, restart, explain one rule and one tested improvement, then show the timeout, either from a second run started earlier or from a recorded clip.
- Submission: a public playable URL, the Git repo with setup notes, tools used and asset credits, a private solution key (clue locations, answers, steps, how both fragments unlock the exit), and evidence of one tested change.

## Capabilities and Constraints

- One 05:00 countdown. It starts only when the player selects Start and runs across all three levels.
- Each level has one or more hidden clues and a separate optional hint that guides the player without revealing the answer.
- Levels are locked until the current puzzle is solved. Wrong answers get useful feedback and a retry, and earned fragments are kept.
- Fragments stay visible or retrievable. The final puzzle requires both.
- A win stops the clock and shows how the player escaped.
- At 00:00 a timeout screen appears and every puzzle action is disabled. A late submit must never trigger a win.
- Restart after either ending resets the timer, clears the fragments, hides the clues and hints, and relocks levels 2 and 3.
- At least two different puzzle mechanics (for example, arranging objects and decoding a message).
- Every puzzle is solvable from in-game evidence alone: no searching online, no reading source code, no random guessing.
- The current level and the remaining time are always shown.
- Touch support on mobile and keyboard controls on desktop.
- Must be built during the competition. Libraries and permitted assets are allowed. No prebuilt games, no earlier projects, no outside help.
- Build window: a few hours, same day. Solo builder who relies on AI for code and must be able to explain the game rules to the judges.
- **Open decision:** story and theme (to be chosen with the user).

## Evidence on Hand

- Brief: `E:/Users/shamaas/Downloads/BULCATHON_2026_Escape_the_Internet_Question_Paper.pdf`.
- There are no existing assets, art or copy. Do not invent testimonials or credits.

## Product Principles

1. Working mechanics before visual polish: half the marks are gameplay (25) plus UI and accessibility (25).
2. Fair over clever: every answer can be deduced from what is on screen.
3. The browser is the puzzle: each mechanic grows out of a real web element.
4. Always obvious what to do next: the level, the time and the next action stay visible.
5. Simple enough to explain: the builder can walk judges through any rule.

## Accessibility & Inclusion

- Colour cues are always paired with text or symbols.
- Full keyboard play on desktop and touch-friendly targets on mobile.
- Reduced-motion users are respected.
