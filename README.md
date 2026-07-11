# 🌷 Roxanne's Garden

A real-time gardening game. Cruise around the garden with Roxanne — water the
plants when the sun dries them out, cut the flowers when they bloom, and keep
the sweet old ladies lining up at the gate smiling. Later on… bugs. 🐛

**▶ Play:** https://pulse-bnc.github.io/roxannes-garden/

The garden keeps living while you're away (Clash-of-Clans style): plants grow,
get thirsty, and blooms pile up — but nothing ever dies while you're gone.
Prefer a frozen garden? Hit **🌙 Log off** in-game to pause time until you return.

## How to play

- **Move** — click (or press and drag) anywhere; Roxanne walks there. Mouse or trackpad only.
- **Act** — click a plant and Roxanne does the right thing automatically:
  water 💧 a thirsty plant, cut ✂️ a blooming one (overgrown = bonus flower),
  spray 🧴 the bugs. Force a tool with the buttons or keys <kbd>1</kbd>–<kbd>4</kbd>.
- **Refill** — the watering can holds a few pours; click the **fountain**.
- **Deliver** — click a lady at the gate to hand over her bouquet. Fast service = bigger tip.
- **Grow** — coins buy upgrades (bigger can, speedy shoes, stronger spray, a
  sprinkler) and unlock bigger gardens: courtyard → backyard → church garden →
  grand community garden.

Keys: <kbd>P</kbd> pause · <kbd>M</kbd> mute · <kbd>U</kbd> shop · <kbd>G</kbd> gardens · <kbd>H</kbd> help

## Development

Zero dependencies — vanilla ES modules + Canvas 2D. No build step.

```bash
npm start      # serve locally at http://localhost:8765 (any static server works)
npm test       # unit tests (pure sim) + headless integration playthrough
```

Debug URL flags: `?fresh` (ignore save) · `?seed=N` (deterministic weather/RNG) · `?autostart` (skip menus)

### Architecture

| File | Role |
|---|---|
| `js/sim.js` | Pure simulation core — plants, weather, ladies, economy, offline fast-forward. No DOM, no `Date.now()`, seeded RNG. Fully unit-tested. |
| `js/layout.js` | World geometry (plot/fountain/gate positions) shared by renderer + input |
| `js/render.js` | Canvas renderer: level backdrops, plants, ladies, weather, particles |
| `js/roxanne.js` | Code-drawn cartoon Roxanne (to be refined from the reference photo) |
| `js/ui.js` | DOM HUD, modals, toasts, tutorial banner |
| `js/audio.js` | WebAudio-synthesized sound effects (no audio assets) |
| `js/main.js` | Boot, game loop, input, save/load wiring |

**Save format:** versioned JSON in `localStorage` (`roxannes-garden-save-v1`),
timestamped for the away-time fast-forward. Corrupt or old-version saves are
rejected safely (fresh start) — bump `SAVE_VERSION` and add a migration in
`deserialize()` when the schema changes.

**Deploy:** push to `main` → GitHub Actions runs the tests and, only if green,
deploys to GitHub Pages. Pushing is shipping. One-time setup on a brand-new
repo: Settings → Pages → Source = **GitHub Actions** (the first run fails at
`configure-pages` until that's set — re-run the workflow after).

Design docs: [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) ·
[`docs/RUBRIC.md`](docs/RUBRIC.md)
