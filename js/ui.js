// DOM layer: HUD, modals, toasts, tutorial banner. main.js passes in an `api`
// with game actions; this module never touches sim state directly.
import { SPECIES, LEVELS, UPGRADES, canCapacity, totalFlowers, weatherAt } from './sim.js';

const $ = (id) => document.getElementById(id);

export function toast(msg, cls = '') {
  const el = document.createElement('div');
  el.className = `toast ${cls}`;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 3300);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}

export function showTutorial(text) {
  const el = $('tutorial');
  if (text) { el.innerHTML = text; el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}

const FLOWER_EMOJI = { daisy: '🌼', tulip: '🌷', rose: '🌹', sunflower: '🌻' };
const WEATHER_EMOJI = { sunny: '☀️', partly: '⛅', cloudy: '☁️', rain: '🌧' };

let lastCoins = -1;
let lastHearts = -1;
export function updateHUD(state) {
  $('hud-level').textContent = LEVELS[state.level].name;
  // weather silently doubles evaporation — players need to see it to plan
  const wx = weatherAt(state.seed, state.gameTime);
  const soon = wx.segmentFrac > 0.6 && wx.nextKind !== wx.kind ? ` → ${WEATHER_EMOJI[wx.nextKind]}` : '';
  $('hud-weather').textContent = `${WEATHER_EMOJI[wx.kind]} ${wx.kind}${soon}`;
  $('hud-coins').textContent = state.coins;
  $('hud-hearts').textContent = state.hearts;
  const cap = canCapacity(state);
  $('hud-can').textContent = cap > 8
    ? `${state.canWater}/${cap}`
    : `${'●'.repeat(state.canWater)}${'○'.repeat(cap - state.canWater)}`;
  const basket = Object.entries(state.flowers)
    .filter(([, n]) => n > 0)
    .map(([sp, n]) => `${FLOWER_EMOJI[sp]}${n}`)
    .join(' ');
  $('hud-flowers').textContent = basket || 'empty';
  if (state.coins !== lastCoins && lastCoins >= 0) {
    const chip = $('hud-coins').parentElement;
    chip.classList.remove('flash'); void chip.offsetWidth; chip.classList.add('flash');
  }
  if (state.hearts !== lastHearts && lastHearts >= 0) {
    const chip = $('hud-hearts').parentElement;
    chip.classList.remove('flash'); void chip.offsetWidth; chip.classList.add('flash');
  }
  lastCoins = state.coins;
  lastHearts = state.hearts;
}

export function setToolButtons(tool) {
  document.querySelectorAll('.tool-btn').forEach((b) =>
    b.classList.toggle('active', b.dataset.tool === tool));
}

// ---------------- modals ----------------
export function isModalOpen() { return !$('overlay').classList.contains('hidden'); }
export function closeModal() { $('overlay').classList.add('hidden'); }
function openModal(html) {
  $('modal').innerHTML = html;
  $('overlay').classList.remove('hidden');
  // move focus into the dialog so keyboard users land on the primary action
  $('modal').querySelector?.('.modal-btn')?.focus?.();
}

export function showWelcome(api) {
  openModal(`
    <h1>🌷 Roxanne's Garden</h1>
    <p class="sub">A real-time gardening adventure</p>
    <p>Cruise around the garden with <b>Roxanne</b>. Keep the plants watered, cut the
    flowers when they bloom, and deliver them to the sweet old ladies lining up at
    the gate. The garden keeps living even while you're away…</p>
    <p><b>Click anywhere</b> to walk. <b>Click a plant</b> and Roxanne does the right
    thing on her own — water it, cut it, or spray the bugs.</p>
    <button class="modal-btn" id="m-start">Start gardening</button>
  `);
  $('m-start').onclick = () => { closeModal(); api.begin(); };
}

export function showWelcomeBack(summary, api) {
  if (summary.paused) {
    openModal(`
      <h1>🌙 Welcome back!</h1>
      <p>Time was <b>paused</b> while you were logged off — your garden is exactly
      as you left it (${fmtAway(summary.awaySeconds)} ago).</p>
      <button class="modal-btn" id="m-resume">Start the day</button>
    `);
  } else {
    openModal(`
      <h1>🌤 While you were away…</h1>
      <p class="sub">${fmtAway(summary.awaySeconds)} passed in the garden.</p>
      <div class="summary-list">
        ${summary.readyToCut > 0 ? `✂️ <b>${summary.readyToCut}</b> plant${summary.readyToCut > 1 ? 's are' : ' is'} blooming and ready to cut<br>` : ''}
        ${summary.thirstyPlants > 0 ? `💧 <b>${summary.thirstyPlants}</b> plant${summary.thirstyPlants > 1 ? 's are' : ' is'} thirsty<br>` : ''}
        ${summary.newBugs > 0 ? `🐛 <b>${summary.newBugs}</b> new bug infestation${summary.newBugs > 1 ? 's' : ''}!<br>` : ''}
        ${summary.readyToCut === 0 && summary.thirstyPlants === 0 && summary.newBugs === 0 ? '🌱 Everything is calm and growing.' : ''}
      </div>
      <button class="modal-btn" id="m-resume">Get to work!</button>
    `);
  }
  $('m-resume').onclick = () => { closeModal(); api.begin(); };
}

function fmtAway(s) {
  if (s < 90) return `${Math.round(s)} seconds`;
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  if (s < 129600) return `${(s / 3600).toFixed(1)} hours`;
  return `${(s / 86400).toFixed(1)} days`;
}

export function showPause(api) {
  openModal(`
    <h1>⏸ Paused</h1>
    <p>The garden is holding its breath.</p>
    <button class="modal-btn" id="m-resume">Keep playing</button>
    <button class="modal-btn secondary" id="m-reset">Reset game</button>
  `);
  $('m-resume').onclick = () => { closeModal(); api.resume(); };
  $('m-reset').onclick = () => showResetConfirm(api);
}

function showResetConfirm(api) {
  openModal(`
    <h1>Start over?</h1>
    <p>This erases the whole garden, coins, hearts and upgrades. There is no undo.</p>
    <button class="modal-btn secondary" id="m-back">Keep my garden</button>
    <button class="modal-btn" style="background:#c05045" id="m-confirm">Erase everything</button>
  `);
  $('m-back').onclick = () => showPause(api);
  $('m-confirm').onclick = () => api.reset();
}

export function showLogoff(api) {
  openModal(`
    <h1>🌙 Logging off?</h1>
    <p>Normally the garden keeps living while you're away — plants grow, get thirsty,
    and blooms wait for you (nothing ever dies while you're gone).</p>
    <p>Or you can <b>pause time</b> so the garden freezes until you come back.</p>
    <button class="modal-btn" id="m-freeze">🧊 Pause time &amp; log off</button>
    <button class="modal-btn secondary" id="m-live">Keep the garden living</button>
  `);
  $('m-freeze').onclick = () => api.logoffFrozen();
  $('m-live').onclick = () => api.logoffLive();
}

export function showFrozen(api) {
  openModal(`
    <h1>🧊 Time is paused</h1>
    <p>Your garden is frozen and saved. It's safe to close this tab —
    nothing will grow, dry out, or get bugs until you return.</p>
    <button class="modal-btn secondary" id="m-unfreeze">Actually, keep playing</button>
  `);
  $('m-unfreeze').onclick = () => { closeModal(); api.unfreeze(); };
}

export function showHelp(state, api) {
  openModal(`
    <h1>How to play</h1>
    <p><b>Move:</b> click (or press and drag) anywhere — Roxanne walks there.</p>
    <p><b>Do things:</b> click a plant and Roxanne automatically waters 💧, cuts ✂️,
    or sprays 🧴 — whatever it needs. Use the tool buttons (or <kbd>1</kbd>–<kbd>4</kbd>) to force a tool.</p>
    <p><b>Water:</b> the can holds ${canCapacity(state)} pours. Click the <b>fountain</b> to refill.</p>
    <p><b>Flowers:</b> blooming plants are ready to cut — overgrown ones give a bonus flower. Click a
    <b>lady at the gate</b> to hand over her bouquet; fast service earns bigger tips. No ladies around?
    Click the <b>gate</b> to sell spare flowers for half price.</p>
    <p><b>Bugs:</b> after a while, bugs show up and eat your plants. Spray them before they multiply!</p>
    <p><b>Away:</b> the garden keeps living while you're gone (capped — nothing dies).
    Use <b>🌙 Log off</b> to pause time instead.</p>
    <p><b>Keys:</b> <kbd>Tab</kbd>/<kbd>Enter</kbd> pick a target &amp; act (full keyboard play) ·
    <kbd>1</kbd>–<kbd>4</kbd> tools · <kbd>P</kbd> pause · <kbd>L</kbd> log off · <kbd>M</kbd> mute ·
    <kbd>U</kbd> shop · <kbd>G</kbd> gardens · <kbd>H</kbd> help · <kbd>Esc</kbd> close</p>
    <button class="modal-btn" id="m-close">Back to the garden</button>
  `);
  $('m-close').onclick = () => { closeModal(); api.resume(); };
}

export function showShop(state, api) {
  const rows = Object.entries(UPGRADES).map(([key, up]) => {
    const tier = state.upgrades[key];
    const maxed = tier >= up.costs.length;
    const cost = maxed ? null : up.costs[tier];
    const dots = '★'.repeat(tier) + '☆'.repeat(up.costs.length - tier);
    return `
      <div class="shop-row">
        <div class="info">
          <div class="name">${up.label} <span class="tier-dots">${dots}</span></div>
          <div class="desc">${up.desc}</div>
        </div>
        <button class="buy-btn" data-buy="${key}" ${maxed || state.coins < cost ? 'disabled' : ''}>
          ${maxed ? 'MAXED' : `🪙 ${cost}`}
        </button>
      </div>`;
  }).join('');
  openModal(`
    <h1>🛠 Garden Shop</h1>
    <p class="sub">You have 🪙 ${state.coins}</p>
    ${rows}
    <button class="modal-btn secondary" id="m-close">Back to the garden</button>
  `);
  document.querySelectorAll('[data-buy]').forEach((b) => {
    b.onclick = () => api.buy(b.dataset.buy);
  });
  $('m-close').onclick = () => { closeModal(); api.resume(); };
}

export function showGardens(state, api) {
  const rows = LEVELS.map((lvl, i) => {
    const unlocked = state.unlocked[i];
    const current = state.level === i;
    let btn;
    if (current) btn = `<button class="buy-btn" disabled>You're here</button>`;
    else if (unlocked) btn = `<button class="buy-btn" data-travel="${i}">Go</button>`;
    else {
      const can = state.coins >= lvl.cost && state.hearts >= lvl.heartsNeeded && (i === 0 || state.unlocked[i - 1]);
      btn = `<button class="buy-btn" data-unlock="${i}" ${can ? '' : 'disabled'}>🪙 ${lvl.cost} + 💗 ${lvl.heartsNeeded}</button>`;
    }
    return `
      <div class="garden-row ${current ? 'current' : ''}">
        <div class="info">
          <div class="name">${unlocked ? '🏡' : '🔒'} ${lvl.name}</div>
          <div class="desc">${lvl.plots} plots${unlocked ? '' : ` — unlock with ${lvl.cost} coins and ${lvl.heartsNeeded} hearts`}</div>
        </div>
        ${btn}
      </div>`;
  }).join('');
  openModal(`
    <h1>🗺 Gardens</h1>
    <p class="sub">All your gardens keep living at once — travel between them!</p>
    ${rows}
    <button class="modal-btn secondary" id="m-close">Back to the garden</button>
  `);
  document.querySelectorAll('[data-travel]').forEach((b) => { b.onclick = () => api.travel(+b.dataset.travel); });
  document.querySelectorAll('[data-unlock]').forEach((b) => { b.onclick = () => api.unlock(+b.dataset.unlock); });
  $('m-close').onclick = () => { closeModal(); api.resume(); };
}
