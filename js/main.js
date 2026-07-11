// Bootstrap + game loop + input. Owns the canvas, Roxanne's position, and the
// bridge between DOM events and the pure sim.
import {
  createGame, stepGame, weatherAt, plantStage, fastForward,
  waterPlant, refillCan, cutPlant, sprayPlant, replant, serveLady, sellBasket,
  buyUpgrade, unlockLevel, switchLevel, setVacationMode,
  serialize, deserialize, canCapacity, totalFlowers, SPECIES, LEVELS, C,
} from './sim.js';
import { W, H, plotPositions, fountainPos, gatePos, ladyPos, dist, REACH, clampWalk } from './layout.js';
import { render, makeView, spawnBurst, spawnText, spawnRing, FLOWER_COLORS } from './render.js';
import * as UI from './ui.js';
import { sfx, setMuted, isMuted } from './audio.js';

// Test/debug flags: ?fresh (ignore save) ?seed=N (deterministic) ?autostart (skip modals)
const params = new URLSearchParams(location.search);
// ?fresh plays on a scratch key so a shared debug link never clobbers a real garden
const SAVE_KEY = params.has('fresh') ? 'roxannes-garden-save-v1-scratch' : 'roxannes-garden-save-v1';

// roundRect shipped in Safari 16 / Chrome 99 / Firefox 112 — polyfill so one
// missing method can't freeze the render loop on frame 1
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(Array.isArray(r) ? r[0] : (r ?? 0), w / 2, h / 2);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
// render sharp on HiDPI displays: bigger backing store, same logical coords
const DPR = Math.min(2, window.devicePixelRatio || 1);
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

let state;
let view = makeView();
let running = false;         // sim advances only when true (no modal open)
let started = false;         // becomes true after the first Begin click
const rox = { x: 480, y: 420, target: null, facing: 1, walking: false, tool: 'can', acting: false, t: 0 };
let pending = null;          // { kind: 'plant'|'fountain'|'lady', idx }
let actTimer = 0;            // little animation delay before an action lands
let actFn = null;
let forcedTool = 'auto';
let pointerDown = false;
let lastPointer = null;      // hover recomputes each frame, not only on pointermove
let kbFocus = null;          // keyboard-selected target (Tab/Enter play)
let kbIdx = -1;
let hiddenAt = 0;
let prevRain = false;
let lastHud = 0;
let overgrownTipShown = false;
let firstBugSeen = false;
let wiltToastAt = -99;

// ---------------- boot ----------------
function boot() {
  let saved = null;
  try { saved = params.has('fresh') ? null : localStorage.getItem(SAVE_KEY); }
  catch { /* storage blocked (private mode etc.) — play sessionless */ }
  let summary = null;
  if (saved) {
    const loaded = deserialize(saved, Date.now());
    if (loaded) { state = loaded.state; summary = loaded.summary; }
    else UI.toast('Save was corrupted — starting fresh', 'bad');
  }
  if (!state) {
    const seed = params.has('seed') ? (+params.get('seed') | 0) : (Math.random() * 2 ** 31) | 0;
    state = createGame(seed, Date.now());
    if (params.has('autostart')) api.begin();
    else UI.showWelcome(api);
  } else if (params.has('autostart')) {
    firstBugSeen = state.stats.bugsSprayed > 0;
    api.begin();
  } else if (summary && (summary.paused || summary.awaySeconds > 60)) {
    firstBugSeen = state.stats.bugsSprayed > 0;
    UI.showWelcomeBack(summary, api);
  } else {
    firstBugSeen = state.stats.bugsSprayed > 0;
    api.begin();
  }
  UI.updateHUD(state);
  requestAnimationFrame(frame);
}

const api = {
  begin() {
    if (state.vacationMode) setVacationMode(state, false); // playing again = time flows
    started = true; running = true;
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('tools').classList.remove('hidden');
    save();
  },
  resume() { if (started) running = true; },
  buy(key) {
    const r = buyUpgrade(state, key);
    if (r.ok) { sfx.upgrade(); UI.toast('Upgrade purchased!', 'good'); UI.showShop(state, api); }
    else { sfx.error(); UI.toast(r.reason, 'bad'); }
    UI.updateHUD(state);
  },
  unlock(lvl) {
    const r = unlockLevel(state, lvl);
    if (r.ok) {
      sfx.unlock();
      UI.toast(`🎉 ${LEVELS[lvl].name} unlocked!`, 'good');
      switchLevel(state, lvl);
      resetRoxanne();
      UI.closeModal(); api.resume();
    } else { sfx.error(); UI.toast(r.reason, 'bad'); }
    UI.updateHUD(state);
  },
  travel(lvl) {
    const r = switchLevel(state, lvl);
    if (r.ok) {
      sfx.click(); resetRoxanne(); UI.closeModal(); api.resume();
      if (r.abandoned > 0) UI.toast(`💔 ${r.abandoned} waiting lad${r.abandoned > 1 ? 'ies' : 'y'} left disappointed…`, 'bad');
    }
    UI.updateHUD(state);
  },
  logoffFrozen() {
    setVacationMode(state, true);
    save();
    running = false;
    UI.showFrozen(api);
  },
  logoffLive() {
    setVacationMode(state, false);
    save();
    UI.closeModal();
    UI.toast('Saved! The garden keeps living while you are away 🌱', 'good');
    api.resume();
  },
  unfreeze() { setVacationMode(state, false); save(); api.resume(); },
  reset() {
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  },
};

const REDUCE_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
view.reduceMotion = REDUCE_MOTION;

function resetRoxanne() {
  rox.x = 480; rox.y = 420; rox.target = null; pending = null;
  actFn = null; actTimer = 0; rox.acting = false;
  kbFocus = null; kbIdx = -1;
  wiltToastAt = -99; // view.t restarts at 0 — a stale stamp would mute alarms
  view = makeView();
  view.reduceMotion = REDUCE_MOTION;
}

function save() {
  if (!state) return;
  try { localStorage.setItem(SAVE_KEY, serialize(state, Date.now())); } catch { /* storage full/blocked */ }
}
// never autosave while hidden: each save bumps savedAt, which would shrink the
// offline catch-up to nothing after a long stretch in another tab
setInterval(() => { if (!document.hidden) save(); }, 5000);

// ---------------- offline catch-up when the tab was hidden ----------------
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); save(); }
  else if (hiddenAt && started) {
    const paused = !running || UI.isModalOpen() || state.vacationMode;
    const away = (Date.now() - hiddenAt) / 1000;
    if (!paused && away > 10) {
      const summary = fastForward(state, Date.now());
      if (summary.readyToCut > 0 || summary.thirstyPlants > 0 || summary.newBugs > 0) {
        UI.toast(`While you were away: ${summary.readyToCut} blooming, ${summary.thirstyPlants} thirsty${summary.newBugs ? `, ${summary.newBugs} bug attack!` : ''}`);
      }
    } else if (paused) {
      save(); // paused means paused: refresh savedAt so the span is never replayed
    }
    hiddenAt = 0;
  }
});
window.addEventListener('pagehide', save);

// ---------------- canvas scaling ----------------
function fit() {
  // reserve room for the fixed HUD (top) and tool bar (bottom) so they never
  // sit on top of the bottom plot row at small window sizes
  const s = Math.min(window.innerWidth / (W + 16), (window.innerHeight - 112) / H);
  document.getElementById('stage').style.transform = `translate(-50%, -50%) scale(${Math.max(0.2, s)})`;
}
window.addEventListener('resize', fit);
fit();

function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}

// ---------------- hit testing & input ----------------
function hitTest(p) {
  for (let i = 0; i < state.ladies.length; i++) {
    const lp = ladyPos(i);
    if (Math.abs(p.x - lp.x) < 46 && p.y > lp.y - 78 && p.y < lp.y + 10) return { kind: 'lady', idx: i };
  }
  const f = fountainPos();
  if (dist(p, f) < 58) return { kind: 'fountain' };
  const g = gatePos();
  if (dist(p, { x: g.x, y: g.y - 20 }) < 52) return { kind: 'gate' };
  const plots = plotPositions(state.level);
  let best = null, bestD = 46;
  plots.forEach((pp, i) => {
    const d = dist(p, { x: pp.x, y: pp.y - 18 });
    const d2 = dist(p, pp);
    const m = Math.min(d, d2);
    if (m < bestD) { bestD = m; best = { kind: 'plant', idx: i }; }
  });
  return best;
}

// walk to a target and queue the right action there (shared by pointer + keyboard)
function engage(hit) {
  // no walk-then-fail: an empty can means the trip should go to the fountain
  if (hit?.kind === 'plant' && state.canWater === 0) {
    const plant = state.gardens[state.level].plants[hit.idx];
    const stage = plantStage(plant);
    const wouldWater = plant.alive && (forcedTool === 'can' ||
      (forcedTool === 'auto' && plant.bugs === 0 && stage !== 'bloom' && stage !== 'overgrown' && plant.water < 75));
    if (wouldWater) {
      UI.toast('💧 Can is empty — off to the fountain first!');
      hit = { kind: 'fountain' };
    }
  }
  // remember the lady herself, not her spot in a queue that can shift
  if (hit?.kind === 'lady') hit = { kind: 'lady', lady: state.ladies[hit.idx] };
  if (!hit) return false;
  pending = hit;
  const tp = pendingTargetPos(hit);
  rox.target = clampWalk({ x: tp.x + (rox.x < tp.x ? -34 : 34), y: tp.y + 14 });
  return true;
}

canvas.addEventListener('pointerdown', (e) => {
  if (!running || UI.isModalOpen()) return;
  pointerDown = true;
  kbFocus = null;
  const p = canvasPoint(e);
  if (!engage(hitTest(p))) {
    pending = null;
    rox.target = clampWalk(p);
    spawnRing(view, rox.target.x, rox.target.y); // destination feedback
  }
});
canvas.addEventListener('pointermove', (e) => {
  lastPointer = canvasPoint(e);
  kbFocus = null;
  if (pointerDown && !pending) rox.target = clampWalk(lastPointer); // drag to cruise around
});

// keyboard play: Tab cycles plants → fountain → gate → ladies, Enter acts
function cycleTarget(dir) {
  const plots = plotPositions(state.level);
  const targets = [
    ...plots.map((pp, i) => ({ kind: 'plant', idx: i, x: pp.x, y: pp.y })),
    { kind: 'fountain', ...fountainPos() },
    { kind: 'gate', ...gatePos() },
    ...state.ladies.map((l, i) => ({ kind: 'lady', idx: i, lady: l, ...ladyPos(i) })),
  ];
  kbIdx = ((kbIdx + dir) % targets.length + targets.length) % targets.length;
  kbFocus = targets[kbIdx];
  spawnRing(view, kbFocus.x, kbFocus.y); // visible focus feedback on canvas
}
window.addEventListener('pointerup', () => { pointerDown = false; });

function pendingTargetPos(pend) {
  if (pend.kind === 'fountain') return fountainPos();
  if (pend.kind === 'lady' || pend.kind === 'gate') return gatePos();
  return plotPositions(state.level)[pend.idx];
}

// ---------------- action resolution ----------------
function arriveAndAct() {
  if (!pending || actFn) return;
  const target = pendingTargetPos(pending);
  if (dist(rox, target) > REACH) return;
  const pend = pending; pending = null;
  rox.target = null;

  if (pend.kind === 'fountain') return queueAct('can', () => {
    const r = refillCan(state);
    if (r.ok) {
      sfx.refill();
      spawnBurst(view, 'drop', rox.x + 14, rox.y - 30, 12);
      spawnText(view, rox.x, rox.y - 70, 'Refilled!', '#bfe6ff');
      if (state.tutorialStep === 1) state.tutorialStep = 2;
    } else UI.toast(r.reason);
  });

  if (pend.kind === 'gate') return queueAct('basket', () => {
    const r = sellBasket(state); // reserves what queued ladies are waiting for
    if (r.ok) {
      sfx.coin();
      const gp = gatePos();
      spawnBurst(view, 'coin', gp.x, gp.y - 50, 10);
      spawnText(view, gp.x + 30, gp.y - 80, `+${r.coins}c`, '#ffe27a');
      UI.toast(`🧺 Sold ${r.count} flowers at the gate for ${r.coins} coins`, 'good');
    } else { sfx.error(); UI.toast(r.reason, 'bad'); }
  });

  if (pend.kind === 'lady') return queueAct('basket', () => {
    // the queue may have shifted while Roxanne walked over — find *her*
    const idx = state.ladies.indexOf(pend.lady);
    if (idx < 0) { UI.toast('She already shuffled off…'); return; }
    const r = serveLady(state, idx);
    if (r.ok) {
      sfx.coin(); sfx.heart();
      const gp = gatePos();
      spawnBurst(view, 'coin', gp.x, gp.y - 50, 10);
      spawnBurst(view, 'heart', gp.x + 20, gp.y - 66, 6);
      spawnText(view, gp.x + 30, gp.y - 80, `+${r.coins}c`, '#ffe27a');
      UI.toast(`👵 ${r.name}: "${r.line}" ${r.tip > 0 ? `(+${r.tip} tip!)` : ''}`, 'good');
      if (state.tutorialStep === 3) state.tutorialStep = 4;
    } else { sfx.error(); UI.toast(r.reason, 'bad'); }
  });

  // plant
  const plant = state.gardens[state.level].plants[pend.idx];
  const pos = plotPositions(state.level)[pend.idx];
  if (!plant.alive) return queueAct('can', () => {
    const r = replant(state, state.level, pend.idx);
    if (r.ok) { sfx.bloom(); spawnBurst(view, 'spark', pos.x, pos.y - 10, 8, '#a8e07a'); spawnText(view, pos.x, pos.y - 40, 'Replanted!', '#c0f0a8'); }
    else { sfx.error(); UI.toast(r.reason, 'bad'); }
  });

  const stage = plantStage(plant);
  let action = forcedTool;
  if (action === 'auto') {
    if (plant.bugs > 0) action = 'spray';
    else if (stage === 'bloom' || stage === 'overgrown') action = 'shears';
    else if (plant.water < 75) action = 'can';
    else action = 'none';
  }

  if (action === 'can') return queueAct('can', () => {
    const r = waterPlant(state, state.level, pend.idx);
    if (r.ok) {
      sfx.water();
      spawnBurst(view, 'drop', pos.x, pos.y - 24, 14);
      if (state.tutorialStep === 0) state.tutorialStep = 1;
    } else {
      sfx.error();
      UI.toast(r.reason === 'can is empty' ? '💧 Can is empty — click the fountain to refill!' : r.reason, 'bad');
    }
  });

  if (action === 'shears') return queueAct('shears', () => {
    const r = cutPlant(state, state.level, pend.idx);
    if (r.ok) {
      sfx.snip(); sfx.bloom();
      spawnBurst(view, 'spark', pos.x, pos.y - 40, 10, FLOWER_COLORS[r.species].petal);
      spawnText(view, pos.x, pos.y - 55, `+${r.flowers} ${SPECIES[r.species].label.toLowerCase()}${r.flowers > 1 ? 's' : ''}`, '#ffd9e8');
      if (state.tutorialStep === 2) state.tutorialStep = 3;
    } else { sfx.error(); UI.toast(r.reason, 'bad'); }
  });

  if (action === 'spray') return queueAct('spray', () => {
    const r = sprayPlant(state, state.level, pend.idx);
    if (r.ok) {
      sfx.spray();
      spawnBurst(view, 'poof', pos.x, pos.y - 30, 9, 'rgba(190,230,150,0.85)');
      spawnText(view, pos.x, pos.y - 50, `${r.cleared} bug${r.cleared > 1 ? 's' : ''} gone!`, '#d0f0a0');
    } else { sfx.error(); UI.toast(r.reason, 'bad'); }
  });

  spawnText(view, pos.x, pos.y - 46, 'Looking good! 🌱', '#e8f5d8');
}

function queueAct(tool, fn) {
  rox.tool = tool;
  rox.acting = true;
  actTimer = 0.5;
  actFn = fn;
}

// ---------------- sim events → feedback ----------------
function handleEvents(events) {
  const plots = plotPositions(state.level);
  for (const ev of events) {
    const here = ev.level === state.level;
    const pos = here && ev.plant != null ? plots[ev.plant] : null;
    switch (ev.type) {
      case 'bloom':
        if (pos) { sfx.bloom(); spawnBurst(view, 'spark', pos.x, pos.y - 36, 8); }
        break;
      case 'overgrown':
        if (pos && !overgrownTipShown) {
          overgrownTipShown = true;
          UI.toast('🌿 Overgrown! Cut it for a bonus flower', 'good');
        }
        break;
      case 'wilting':
        if (view.t - wiltToastAt > 12) { wiltToastAt = view.t; sfx.sad(); UI.toast('🥀 A plant is wilting — water it, quick!', 'bad'); }
        break;
      case 'died':
        sfx.died();
        UI.toast(`💀 A ${here ? '' : LEVELS[ev.level].name + ' '}plant died…`, 'bad');
        break;
      case 'bugSpawn':
        sfx.bug();
        if (!firstBugSeen) {
          firstBugSeen = true;
          UI.toast('🐛 BUGS! They eat your plants — click the plant to spray them!', 'bad');
        } else UI.toast('🐛 Bugs on a plant!', 'bad');
        break;
      case 'bugMultiply': sfx.bug(); break;
      case 'ladyArrived': sfx.click(); UI.toast(`👵 ${ev.name} is at the gate for flowers`); break;
      case 'ladyLeft': sfx.sad(); UI.toast(`💔 ${ev.name} left without her flowers…`, 'bad'); break;
      case 'sprinkler': if (running) sfx.water(); break;
    }
  }
}

// ---------------- tutorial ----------------
function tutorialText() {
  switch (state.tutorialStep) {
    case 0: return '💧 Plants get thirsty — <b>click a plant</b> and Roxanne waters it';
    case 1: return `Your can holds ${canCapacity(state)} pours — when it runs out, <b>click the fountain</b> to refill`;
    case 2: return '✂️ When a plant shows the <b>cut badge</b>, click it to snip the flowers';
    case 3: return state.ladies.length
      ? '👵 A lady is waiting at the <b>gate</b> — click her to deliver flowers!'
      : '🧺 Nice! Keep cutting — sweet old ladies will come for your flowers…';
    case 4: return '🪙 Coins buy <b>Shop upgrades</b> and unlock <b>new gardens</b>. Watch out for bugs later… you\'re on your own now!';
    default: return null;
  }
}
let tutorialDoneTimer = 0;

// ---------------- main loop ----------------
// the loop self-heals: one bad frame must never freeze the game, and a save
// that poisons every frame gets cleared so a reload recovers
let lastT = 0;
let frameErrors = 0;
function frame(now) {
  try {
    frameTick(now);
    frameErrors = 0;
  } catch (err) {
    frameErrors++;
    window.__rgErrors = (window.__rgErrors || 0) + 1;
    console.error('frame failed', err);
    if (frameErrors > 120) { // ~2s continuously broken — assume a poisoned save
      try { localStorage.removeItem(SAVE_KEY); } catch { /* storage blocked */ }
      location.reload();
      return;
    }
  }
  requestAnimationFrame(frame);
}

function frameTick(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000 || 0.016);
  lastT = now;

  if (running && !UI.isModalOpen()) {
    // hover tracks the world even when the pointer sits still
    view.hover = kbFocus ?? (lastPointer ? hitTest(lastPointer) : null);
    canvas.style.cursor = view.hover ? 'pointer' : 'crosshair';
    const events = stepGame(state, dt);
    handleEvents(events);

    // rain start/stop feedback
    const wx = weatherAt(state.seed, state.gameTime);
    if (wx.rain && !prevRain) { sfx.rain(); UI.toast('🌧 Rain! Free watering for everyone'); }
    prevRain = wx.rain;

    // Roxanne movement
    if (rox.target) {
      const d = dist(rox, rox.target);
      const speed = 150 * (1 + 0.18 * state.upgrades.shoes);
      if (d > 4) {
        const step = Math.min(d, speed * dt);
        rox.facing = rox.target.x >= rox.x ? 1 : -1;
        rox.x += ((rox.target.x - rox.x) / d) * step;
        rox.y += ((rox.target.y - rox.y) / d) * step;
        rox.walking = true;
      } else { rox.walking = false; if (!pending) rox.target = null; }
    } else rox.walking = false;
    rox.t += dt;

    if (pending) arriveAndAct();
    if (actFn) {
      actTimer -= dt;
      if (actTimer <= 0) { const fn = actFn; actFn = null; rox.acting = false; fn(); UI.updateHUD(state); }
    }

    // tutorial banner
    if (state.tutorialStep <= 4) {
      UI.showTutorial(tutorialText());
      if (state.tutorialStep === 4) {
        tutorialDoneTimer += dt;
        if (tutorialDoneTimer > 12) { state.tutorialStep = 5; UI.showTutorial(null); }
      }
    }

    if (now - lastHud > 200) { lastHud = now; UI.updateHUD(state); }
  }

  render(ctx, state, view, rox, dt);
}

// ---------------- buttons & keys ----------------
document.getElementById('btn-shop').onclick = () => { running = false; UI.showShop(state, api); };
document.getElementById('btn-gardens').onclick = () => { running = false; UI.showGardens(state, api); };
document.getElementById('btn-help').onclick = () => { running = false; UI.showHelp(state, api); };
document.getElementById('btn-pause').onclick = () => { running = false; UI.showPause(api); };
document.getElementById('btn-logoff').onclick = () => { running = false; UI.showLogoff(api); };
document.getElementById('btn-sound').textContent = isMuted() ? '🔇' : '🔊';
document.getElementById('btn-sound').onclick = (e) => {
  setMuted(!isMuted());
  e.target.textContent = isMuted() ? '🔇' : '🔊';
};

document.querySelectorAll('.tool-btn').forEach((b) => {
  b.onclick = () => { forcedTool = b.dataset.tool; UI.setToolButtons(forcedTool); sfx.click(); };
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && UI.isModalOpen() && started) {
    UI.closeModal();
    if (state.vacationMode) api.unfreeze(); // escaping the frozen modal = keep playing
    else api.resume();
    return;
  }
  if (UI.isModalOpen()) return;
  const tools = { 1: 'auto', 2: 'can', 3: 'shears', 4: 'spray' };
  if (e.key === 'Tab' && started) { e.preventDefault?.(); cycleTarget(e.shiftKey ? -1 : 1); }
  else if (e.key === 'Enter' && kbFocus) {
    const hit = { kind: kbFocus.kind, idx: kbFocus.idx };
    if (kbFocus.kind === 'lady') {
      hit.idx = state.ladies.indexOf(kbFocus.lady); // queue may have shifted
      if (hit.idx < 0) { kbFocus = null; return; }
    }
    engage(hit);
  }
  else if (tools[e.key]) { forcedTool = tools[e.key]; UI.setToolButtons(forcedTool); }
  else if (e.key === 'l' || e.key === 'L') { running = false; UI.showLogoff(api); }
  else if (e.key === 'p' || e.key === 'P') { running = false; UI.showPause(api); }
  else if (e.key === 'm' || e.key === 'M') document.getElementById('btn-sound').click();
  else if (e.key === 'u' || e.key === 'U') { running = false; UI.showShop(state, api); }
  else if (e.key === 'g' || e.key === 'G') { running = false; UI.showGardens(state, api); }
  else if (e.key === 'h' || e.key === 'H') { running = false; UI.showHelp(state, api); }
});

boot();
