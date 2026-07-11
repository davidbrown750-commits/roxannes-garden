// Headless integration test: boots the REAL game (main.js) against stub DOM +
// canvas, drives the animation loop manually, and simulates pointer clicks.
// Catches wiring/runtime errors that pure sim tests can't see.
import test from 'node:test';
import assert from 'node:assert/strict';

// ---------------- generic infinitely-chainable proxy (for WebAudio etc.) ----------------
function anyProxy() {
  const fn = () => proxy;
  const proxy = new Proxy(fn, {
    get(t, prop) {
      if (prop === Symbol.toPrimitive) return () => 0;
      return anyProxy();
    },
    set() { return true; },
    apply() { return anyProxy(); },
    construct() { return anyProxy(); },
  });
  return proxy;
}

// ---------------- element stub ----------------
function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...c) => c.forEach((x) => set.add(x)),
    remove: (...c) => c.forEach((x) => set.delete(x)),
    toggle: (c, force) => { (force ?? !set.has(c)) ? set.add(c) : set.delete(c); },
    contains: (c) => set.has(c),
  };
}

function makeEl(id = '', initialClasses = []) {
  const el = {
    id,
    classList: makeClassList(initialClasses),
    style: {},
    dataset: {},
    children: [],
    parentEl: null,
    textContent: '',
    innerHTML: '',
    className: '',
    onclick: null,
    offsetWidth: 100,
    listeners: {},
    addEventListener(type, fn) { (el.listeners[type] ??= []).push(fn); },
    appendChild(child) { child.parentEl = el; el.children.push(child); return child; },
    remove() { if (el.parentEl) { const i = el.parentEl.children.indexOf(el); if (i >= 0) el.parentEl.children.splice(i, 1); } },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 600 }),
    getContext: () => ctx2dStub(),
    querySelectorAll: () => [],
  };
  Object.defineProperty(el, 'firstChild', { get: () => el.children[0] ?? null });
  Object.defineProperty(el, 'parentElement', { get: () => el.parentEl ?? makeEl('parent') });
  return el;
}

function ctx2dStub() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(t, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop in t) return t[prop];
      return () => {};
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
}

// ---------------- document / window / browser globals ----------------
const HIDDEN_AT_BOOT = new Set(['overlay', 'hud', 'tools', 'tutorial']);
const elements = new Map();
const toolBtns = ['auto', 'can', 'shears', 'spray'].map((tool) => {
  const b = makeEl(`tool-${tool}`);
  b.dataset.tool = tool;
  return b;
});

const doc = {
  hidden: false,
  listeners: {},
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id, HIDDEN_AT_BOOT.has(id) ? ['hidden'] : []));
    return elements.get(id);
  },
  createElement: () => makeEl(),
  querySelectorAll: (sel) => (sel === '.tool-btn' ? toolBtns : []),
  addEventListener(type, fn) { (doc.listeners[type] ??= []).push(fn); },
};

let rafCb = null;
const winListeners = {};
const storage = new Map();

globalThis.document = doc;
globalThis.window = globalThis;
globalThis.location = { search: '?autostart&fresh&seed=77', reload() {} };
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};
globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
globalThis.AudioContext = function () { return anyProxy(); };
const realSetInterval = globalThis.setInterval;
const intervals = [];
globalThis.setInterval = (fn, ms) => { const h = realSetInterval(fn, ms); h.unref?.(); intervals.push(h); return h; };
globalThis.addEventListener = (type, fn) => { (winListeners[type] ??= []).push(fn); };
// window.addEventListener === globalThis.addEventListener via window alias

// ---------------- import the real game ----------------
const sim = await import('../js/sim.js');
const layout = await import('../js/layout.js');
await import('../js/main.js'); // boots immediately (autostart + fresh + seed)

const canvas = doc.getElementById('game');
const gameState = () => currentState();

// main.js doesn't export state; recover it from the autosave it writes.
// Instead of parsing JSON copies (stale), reach the live state via a probe:
// the save key always holds a recent snapshot after we call the autosave path.
// For assertions on live behavior we use the canvas handlers + snapshots.
// ?fresh runs write to the scratch key so debug links can't clobber real saves
const SAVE_KEY = 'roxannes-garden-save-v1-scratch';
function snapshot() {
  const json = storage.get(SAVE_KEY);
  return json ? JSON.parse(json) : null;
}
function currentState() { return snapshot(); }

// drive N frames of ~16.7ms
let clock = 1000;
function frames(n) {
  for (let i = 0; i < n; i++) {
    clock += 16.7;
    const cb = rafCb; rafCb = null;
    if (!cb) throw new Error('render loop stopped re-registering rAF');
    cb(clock);
  }
}
function click(x, y) {
  for (const fn of canvas.listeners.pointerdown ?? []) fn({ clientX: x, clientY: y });
  for (const fn of winListeners.pointerup ?? []) fn({});
}
function key(k) { for (const fn of winListeners.keydown ?? []) fn({ key: k }); }
function saveNow() { for (const fn of winListeners.pagehide ?? []) fn({}); }

test('game boots with autostart and the loop runs clean for 10 seconds', () => {
  assert.ok(rafCb, 'boot registered a frame');
  frames(600);
  saveNow();
  const s = snapshot();
  assert.ok(s, 'autosave written');
  assert.ok(s.gameTime > 9, `sim advanced (gameTime=${s.gameTime})`);
  assert.equal(s.seed, 77, 'seed honored');
  assert.equal(doc.getElementById('hud').classList.contains('hidden'), false, 'HUD visible');
  assert.ok(!globalThis.__rgErrors, `no frame errors (saw ${globalThis.__rgErrors ?? 0})`);
});

test('clicking a plant makes Roxanne walk over and water it', () => {
  const plots = layout.plotPositions(0);
  // dry out plot 0 via time — instead click and verify canWater drops
  saveNow();
  const before = snapshot();
  const target = plots[0];
  click(target.x, target.y);
  frames(400); // walk + 0.5s act delay
  saveNow();
  const after = snapshot();
  assert.equal(after.canWater, before.canWater - 1, 'one pour used');
  assert.ok(after.gardens[0].plants[0].water > 90, 'plant watered to (nearly) full');
});

test('empty can + fountain click = refill', () => {
  const plots = layout.plotPositions(0);
  // drain the can by watering plants (evaporation keeps them below full)
  for (let i = 0; i < 6; i++) {
    saveNow();
    if (snapshot().canWater === 0) break;
    click(plots[i % plots.length].x, plots[i % plots.length].y);
    frames(300);
  }
  const f = layout.fountainPos();
  click(f.x, f.y);
  frames(500);
  saveNow();
  const s = snapshot();
  assert.equal(s.canWater, sim.canCapacity(s), 'can refilled at fountain');
});

test('a blooming plant can be cut and flowers land in the basket', () => {
  // force a bloom through the live pointer path: manipulate saved state is not
  // possible (main owns it), so wait for real growth with regular watering.
  // To keep the test fast we water plot 1 and fast-drive many frames.
  const plots = layout.plotPositions(0);
  let cutDone = false;
  for (let round = 0; round < 40 && !cutDone; round++) {
    saveNow();
    const s = snapshot();
    const p = s.gardens[0].plants[1];
    const stage = sim.plantStage(p);
    if (stage === 'bloom' || stage === 'overgrown') {
      const flowersBefore = sim.totalFlowers(s);
      click(plots[1].x, plots[1].y); // auto tool → shears
      frames(400);
      saveNow();
      assert.ok(sim.totalFlowers(snapshot()) > flowersBefore, 'flowers gained');
      cutDone = true;
      break;
    }
    if (p.water < 60) {
      if (s.canWater === 0) { const f = layout.fountainPos(); click(f.x, f.y); frames(300); }
      click(plots[1].x, plots[1].y);
      frames(320);
    } else {
      frames(600); // let it grow ~10s
    }
  }
  assert.ok(cutDone, 'plant bloomed and was cut within the drive window');
});

test('escape closes modals and the sim resumes', () => {
  doc.getElementById('btn-shop').onclick();
  assert.equal(doc.getElementById('overlay').classList.contains('hidden'), false, 'shop opened');
  saveNow();
  const t0 = snapshot().gameTime;
  frames(60);
  saveNow();
  assert.ok(snapshot().gameTime - t0 < 0.5, 'sim paused while modal open');
  key('Escape');
  assert.equal(doc.getElementById('overlay').classList.contains('hidden'), true, 'modal closed');
  frames(60);
  saveNow();
  assert.ok(snapshot().gameTime - t0 > 0.5, 'sim resumed');
});

test('log off with pause freezes time in the save', () => {
  doc.getElementById('btn-logoff').onclick();
  const freezeBtn = elements.get('m-freeze');
  assert.ok(freezeBtn?.onclick, 'freeze option offered');
  freezeBtn.onclick();
  const s = snapshot();
  assert.equal(s.vacationMode, true, 'save is frozen');
  // and coming back: deserialize far in the future — garden untouched
  const later = Date.now() + 12 * 3600 * 1000;
  const loaded = sim.deserialize(storage.get(SAVE_KEY), later);
  assert.equal(loaded.summary.paused, true);
  assert.equal(loaded.state.gameTime, s.gameTime, 'no time passed');
  // unfreeze via the modal and keep playing
  elements.get('m-unfreeze').onclick();
  frames(30);
  saveNow();
  assert.equal(snapshot().vacationMode, false);
});

test('tool override buttons switch the forced tool without errors', () => {
  for (const b of toolBtns) b.onclick();
  toolBtns[0].onclick(); // back to auto
  frames(30);
});

test('keyboard play: Tab cycles targets and Enter engages without errors', () => {
  key('Tab');
  key('Enter'); // Roxanne walks to the focused plot and acts contextually
  frames(400);
  key('Tab'); key('Tab'); key('Enter');
  frames(400);
  assert.ok(!globalThis.__rgErrors, 'keyboard path is error-free');
  saveNow();
  assert.ok(snapshot(), 'game still saves after keyboard play');
});

process.on('exit', () => intervals.forEach(clearInterval));
