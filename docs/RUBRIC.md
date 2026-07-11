# Ship Rubric — every axis must score ≥ 8/10

Scored 0–10 against how an enterprise-grade casual game would do it. Each loop
iteration: score all four axes → fix the **lowest** axis first → re-score.

## 1. Gameplay / Fun
- Core loop is clear within 60 seconds without reading anything.
- Meaningful decisions under pressure (routing, triage, can capacity).
- Difficulty ramps: slow start, bugs arrive later, ladies get pickier.
- Return-visit hook works (offline growth + "while you were away" payoff).
- Progression: upgrades and level unlocks always give a next goal.

## 2. UX / UI
- Every plant state readable at a glance (thirst, bloom, bugs, wilt).
- One-input (mouse/trackpad) play actually works; contextual actions never guess wrong.
- Feedback juice: particles, floating text, sound on every meaningful event.
- HUD: coins, hearts, can level, orders, weather — visible, uncluttered.
- Tutorial teaches by doing; no walls of text. Pause, mute, reset available.

## 3. Platform / Code
- Zero-dependency static site; loads fast; works in Chrome/Safari/Firefox.
- Pure sim core with unit tests passing (`node --test`).
- Versioned save schema; corrupt/legacy saves handled without crashing.
- Offline fast-forward correct and capped (no dead garden on return).
- 60 fps target with delta-time stepping (no frame-rate-dependent logic).

## 4. Operations
- GitHub repo with clean history, README (play link, dev setup, controls).
- GitHub Pages auto-deploy from main; pushing = shipping.
- Tests runnable in one command; CI workflow runs them on every push.
- Save-schema version documented for future migrations.

## Score log
| Iteration | Gameplay | UX/UI | Platform | Ops | Weakest link fixed |
|---|---|---|---|---|---|
| 3 | **8** | **8** | **8** | **8** | Ship gate met. Post-gate polish from the reviewers' punch lists: hostile-save clamps (bugs/water/growth), unlocked↔garden consistency, wilt-toast reset on travel, identity-tracked keyboard serving, picky orders weighted to stock/blooms, any-orders & gate-sell respect reserved stock, travel abandonment costs hearts, tier-2 spray bounded, L key + focus rings + dialog a11y + hearts flash. |
| 2 | 7 | 7 | 7 | 8 | Gameplay: caretaker rule for unattended gardens, swarms spread if ignored, quadratic speed-tip, order values shown. Platform: full save normalization (no bricked pages), self-healing render loop, downward-only wilt alarm, ?fresh scratch key, act-state reset on travel. UX: unscaled fixed UI layer, keyboard play (Tab/Enter), walk-target ring, per-frame hover, reduced-motion, can-chip fraction. Ops: job-scoped permissions/concurrency, Pages setup documented. |
| 1 | 6 | 7 | 6 | 7 | Gameplay: reputation-scaled lady spawns, gate bulk-sell sink, offline lady orders, value-first bouquets, tighter patience, lethal ignored swarms, seeded first bloom. Platform: roundRect polyfill, hidden-tab autosave guard, paused-tab catch-up guard, lady identity tracking, hardened deserialize, HiDPI canvas. UX: weather HUD chip, empty-can reroute, servable bubble tint, persisted mute, aria-live. Ops: CI-gated Pages deploy, LICENSE. |
