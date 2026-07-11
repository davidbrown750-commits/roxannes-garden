# Roxanne's Garden — Game Design Document

A real-time gardening game. Roxanne cruises around her garden watering plants, cutting
flowers for the old ladies who line up at the gate, and (later) spraying bugs. The garden
keeps living while you're away — come back and it needs you.

## 1. What we learned from successful games (and what we borrowed)

| Game | Why it's fun | What Roxanne's Garden borrows |
|---|---|---|
| **Clash of Clans** | *Appointment mechanics*: resources accumulate in real time with a cap, pulling you back before they overflow. Absence creates anticipation, not punishment. | Plants keep growing and getting thirsty while you're away (timestamp fast-forward), but offline decay is **capped** — plants get thirsty and blooms pile up, but nothing dies while you're gone. Returning always feels like a harvest, never a funeral. |
| **Stardew Valley** | A calm, legible daily loop (water → tend → sell) that slowly layers complexity. You always know what to do next, and doing it feels wholesome. | The core water-grow-cut loop is learnable in 60 seconds. New systems (bugs, upgrades, new gardens) unlock only after the current loop is mastered. |
| **Animal Crossing** | Real-world clock, and characters with personality who want things from you. Social warmth is the reward. | The old ladies each have a name, a face, a favorite flower, and a thank-you line. Serving them earns **hearts** (reputation) as well as coins. |
| **Plants vs Zombies** | Escalating threat introduced one enemy type at a time, each countered by a specific tool. Threat forces prioritization. | Bugs appear only after ~4 minutes of play, one plant at a time, countered by the spray tool. They eat growth, creating triage decisions. |
| **Overcooked** | Fun comes from *routing*: limited carry capacity + stations to visit = constantly re-planning your path. | The watering can holds a limited number of pours and refills at the fountain. Deciding "water these three, refill, then cut the rose" IS the game. |
| **Cookie Clicker / idle games** | Numbers go up; upgrades compound; every session ends with a purchase decision. | Coins buy a bigger can, faster shoes, stronger spray, a sprinkler — and unlock the next garden. Every session ends with visible progress. |
| **"Juice it or lose it" (game-feel canon)** | The same mechanics feel 10× better with particles, sound, squash-and-stretch, floating text. | Every action has feedback: water droplets, bloom sparkles, coin pops, happy-lady hearts, generated sound effects (WebAudio, no assets). |

## 2. Core loop

1. **Sun comes out** → plants grow, water evaporates faster.
2. **Water drops** → plant droops (visible state) → Roxanne waters it (can has limited capacity → refill at fountain).
3. **Plant blooms → overgrows** → cut flowers with shears.
4. **Old ladies queue at the gate** → deliver flowers → coins + hearts.
5. **Spend coins** on upgrades and new gardens. Repeat with more plots, more ladies, and bugs.

## 3. Systems

### Plants
- Water 0–100, drains with time; sun multiplies evaporation. Below 25 the plant droops; at 0 health drains (wilting); watering restores and health regrows.
- Growth advances only when watered, faster in sun. Stages: sprout → growing → **bloom** → **overgrown** (must cut). Cut → flowers to basket → plant regrows from mid-stage.
- Species (daisy, tulip, rose, sunflower) differ in speed, thirst, and flower value.

### Weather (real-time)
- Deterministic seeded cycle of sun / clouds / occasional rain (rain waters everything — a free-relief moment). Same cycle continues while offline.

### Bugs (unlocks after ~4 min total play)
- Spawn on the juiciest plants, eat growth, multiply if ignored. Spray tool clears them. Overgrown plants attract them — another reason to keep cutting.

### Old ladies
- Queue at the gate with an order (N flowers, sometimes a favorite species) and a patience meter. Served → coins, hearts, thank-you line. Timed out → she shuffles off, small reputation hit.

### Offline (Clash-of-Clans rule)
- On load: `elapsed = now − savedAt`, fast-forward the sim with caps — water floors at 15 (thirsty, never dead), growth caps at overgrown, max 2 bug infestations. A "While you were away…" card summarizes what happened.

### Controls
- **Mouse / trackpad only.** Roxanne walks toward where you press/hold. Click a plant and she walks over and does the *contextual* right thing: dry → water, buggy → spray, bloomed/overgrown → cut. Click the fountain to refill, the gate to deliver. Tool buttons (and 1/2/3 keys) exist as an override for players who want manual control.

### Levels
1. **Small courtyard** — 6 plots, tutorial pacing.
2. **Big backyard** — 10 plots, all species, bugs regular.
3. **Church community garden** — 14 plots, chapel backdrop, pickier orders.
4. **Grand community garden** — 18 plots, people playing sports in the background, full difficulty.

Unlock = coins + minimum hearts.

### Roxanne
Code-drawn cartoon: long black flowing hair, rosy cheeks, big smile, warm olive skin,
gardening outfit + sun hat. Drawn as layered canvas vectors with a walk bounce and
directional facing, so she can be refined when the reference photograph arrives.

## 4. Difficulty ramp ("starts super slow")
- Minutes 0–2: guided tutorial, 3 plants, generous water.
- Minutes 2–4: full courtyard, ladies start arriving.
- Minute ~4+: first bug event (tutorialized), evaporation ramps gently with total hearts earned.

## 5. Tech
- Vanilla ES-module JavaScript + Canvas 2D. Zero dependencies, no build step → GitHub Pages serves it directly.
- Pure simulation core (`js/sim.js`) with no DOM/browser references → unit-tested with `node --test`.
- Save: `localStorage` (versioned schema + timestamp).
- Audio: WebAudio-synthesized (no binary assets in the repo).

## 6. Quality bar
Shipping requires ≥ 8/10 on every axis of `docs/RUBRIC.md` (gameplay, UX/UI,
platform/code, operations), scored by independent review each loop iteration,
always fixing the weakest axis first.
