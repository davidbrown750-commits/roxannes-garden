// Pure simulation core for Roxanne's Garden.
// No DOM, no Date.now(), no Math.random() — callers pass time in, RNG is seeded
// and stored in state, so the sim is deterministic and unit-testable in Node.

export const SAVE_VERSION = 1;

export const SPECIES = {
  daisy:     { growTime: 90,  thirst: 1.0, flowerValue: 2,  flowersPerCut: 2, label: 'Daisy' },
  tulip:     { growTime: 130, thirst: 1.2, flowerValue: 4,  flowersPerCut: 2, label: 'Tulip' },
  rose:      { growTime: 180, thirst: 1.5, flowerValue: 7,  flowersPerCut: 3, label: 'Rose' },
  sunflower: { growTime: 240, thirst: 0.8, flowerValue: 10, flowersPerCut: 1, label: 'Sunflower' },
};

export const C = {
  WATER_MAX: 100,
  WATER_DROOP: 30,          // below this the plant visibly droops
  WATER_GROW_MIN: 10,       // below this growth stops
  BASE_EVAP: 100 / 260,     // per second at thirst 1, no sun, difficulty 1
  SUN_EVAP_BONUS: 1.0,      // full sun doubles evaporation
  HEALTH_MAX: 100,
  DRY_HEALTH_DRAIN: 1.1,    // per second while water is 0
  WATERED_HEALTH_REGEN: 2.5,// per second while water > 40
  WILT_HEALTH: 55,          // below this the plant looks wilted
  BLOOM_AT: 1.0,            // growth thresholds
  OVERGROWN_AT: 1.25,
  GROWTH_CAP: 1.5,
  SPROUT_AT: 0.15,
  CUT_REGROW_TO: 0.45,      // growth after cutting
  BUG_UNLOCK_PLAYSECONDS: 240,
  BUG_EAT_GROWTH: 0.0045,   // growth eaten per bug per second
  BUG_MULTIPLY_EVERY: 45,   // seconds until an infestation adds a bug (max 3)
  BUG_MAX: 3,
  CAN_BASE_CAPACITY: 4,
  WATER_PER_POUR: 100,      // one pour fills a plant
  OFFLINE_WATER_FLOOR: 15,  // Clash-of-Clans rule: thirsty, never dead, while away
  OFFLINE_MAX_BUG_EVENTS: 2,
  OFFLINE_SIM_CAP_HOURS: 24,
  LADY_QUEUE_MAX_BASE: 2,   // + level
  LADY_SPAWN_EVERY: [40, 75],
  LADY_PATIENCE: [70, 120],
  OFFLINE_LADY_EVERY: 150,  // while away, a lady queues up every 2.5min (to queue max)
  BUG_SWARM_HEALTH_DRAIN: 0.7, // health/sec at a full 3-bug infestation (online only)
  SELL_RATE: 0.5,           // bulk-selling the basket at the gate pays half value
  REPLANT_COST: 5,
};

export const UPGRADES = {
  can:   { label: 'Bigger watering can', costs: [30, 80, 200],  desc: 'Carry more pours per refill' },
  shoes: { label: 'Speedy shoes',        costs: [40, 100, 240], desc: 'Roxanne walks faster' },
  spray: { label: 'Stronger spray',      costs: [50, 140],      desc: 'Also clears the two worst other infestations' },
  sprinkler: { label: 'Sprinkler',       costs: [320],          desc: 'Auto-waters one dry plant every 20s' },
};

export const LEVELS = [
  { key: 'courtyard', name: 'Small Courtyard',        plots: 6,  cost: 0,    heartsNeeded: 0,
    mix: ['daisy', 'daisy', 'daisy', 'tulip', 'tulip', 'daisy'] },
  { key: 'backyard',  name: 'Big Backyard',           plots: 10, cost: 150,  heartsNeeded: 10,
    mix: ['daisy', 'daisy', 'tulip', 'tulip', 'rose', 'rose', 'daisy', 'tulip', 'sunflower', 'rose'] },
  { key: 'church',    name: 'Church Garden',          plots: 14, cost: 500,  heartsNeeded: 25,
    mix: ['tulip', 'rose', 'rose', 'sunflower', 'daisy', 'tulip', 'rose', 'sunflower', 'tulip', 'daisy', 'rose', 'sunflower', 'tulip', 'rose'] },
  { key: 'community', name: 'Grand Community Garden', plots: 18, cost: 1200, heartsNeeded: 50,
    mix: ['rose', 'sunflower', 'tulip', 'rose', 'sunflower', 'daisy', 'rose', 'tulip', 'sunflower', 'rose', 'tulip', 'daisy', 'sunflower', 'rose', 'tulip', 'sunflower', 'rose', 'daisy'] },
];

export const LADY_NAMES = ['Agnes', 'Mabel', 'Dot', 'Pearl', 'Gladys', 'Ethel', 'Vera', 'Marjorie', 'Betty', 'Iris'];
const LADY_THANKS = [
  'Oh, they smell divine!', 'Just like my wedding day!', 'You are a treasure, dear.',
  'These will brighten my whole week!', 'My sister will be so jealous.', 'Bless your green thumb!',
];

// ---------- seeded RNG (mulberry32), counter lives in state so saves stay deterministic ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rand(state) {
  state.rngCounter = (state.rngCounter + 1) | 0;
  return mulberry32(state.seed ^ Math.imul(state.rngCounter, 0x9E3779B9))();
}
function randRange(state, [lo, hi]) { return lo + rand(state) * (hi - lo); }
function pick(state, arr) { return arr[Math.floor(rand(state) * arr.length) % arr.length]; }

// ---------- weather: deterministic function of absolute game time ----------
const WEATHER_SEGMENT = 55; // seconds
const WEATHER_KINDS = [
  { kind: 'sunny',  sun: 1.0,  rain: false, w: 46 },
  { kind: 'partly', sun: 0.6,  rain: false, w: 26 },
  { kind: 'cloudy', sun: 0.25, rain: false, w: 18 },
  { kind: 'rain',   sun: 0.1,  rain: true,  w: 10 },
];
function segmentWeather(seed, idx) {
  const r = mulberry32(seed ^ Math.imul(idx + 1, 0x85EBCA6B))() * 100;
  let acc = 0;
  for (const k of WEATHER_KINDS) { acc += k.w; if (r < acc) return k; }
  return WEATHER_KINDS[0];
}
export function weatherAt(seed, t) {
  const idx = Math.floor(t / WEATHER_SEGMENT);
  const frac = (t - idx * WEATHER_SEGMENT) / WEATHER_SEGMENT;
  const cur = segmentWeather(seed, idx);
  const next = segmentWeather(seed, idx + 1);
  // blend sun across the last 20% of a segment so light changes feel gradual
  const blend = frac > 0.8 ? (frac - 0.8) / 0.2 : 0;
  return {
    kind: cur.kind,
    rain: cur.rain,
    sun: cur.sun * (1 - blend) + next.sun * blend,
    nextKind: next.kind,
    segmentFrac: frac,
  };
}

// ---------- construction ----------
export function createPlant(species) {
  return {
    species,
    growth: 0.05, // fresh sprout
    water: 55,    // thirsty soon — the tutorial's first click should matter
    health: C.HEALTH_MAX,
    bugs: 0,
    bugTimer: 0,
    alive: true,
  };
}

export function createGarden(levelIdx) {
  const garden = { plants: LEVELS[levelIdx].mix.map((sp) => createPlant(sp)) };
  // one plant starts nearly blooming so a fresh garden pays off inside a minute
  garden.plants[garden.plants.length - 1].growth = 0.9;
  return garden;
}

export function createGame(seed, now) {
  return {
    version: SAVE_VERSION,
    seed: seed | 0,
    rngCounter: 0,
    createdAt: now,
    savedAt: now,
    gameTime: 0,           // seconds since createdAt, advanced by the sim
    playSeconds: 0,        // active (online) play time — gates bug unlock & difficulty
    coins: 0,
    hearts: 0,
    flowers: { daisy: 0, tulip: 0, rose: 0, sunflower: 0 },
    level: 0,
    unlocked: [true, false, false, false],
    upgrades: { can: 0, shoes: 0, spray: 0, sprinkler: 0 },
    canWater: C.CAN_BASE_CAPACITY,
    gardens: { 0: createGarden(0) },
    ladies: [],
    ladyTimer: 25,         // first lady arrives quickly once flowers exist
    sprinklerTimer: 0,
    vacationMode: false,   // when true, time is frozen while logged off
    tutorialStep: 0,
    stats: { flowersCut: 0, ladiesServed: 0, ladiesLost: 0, plantsLost: 0, bugsSprayed: 0, coinsEarned: 0 },
  };
}

// ---------- derived values ----------
export function canCapacity(state) { return [4, 6, 9, 14][state.upgrades.can]; }
export function walkSpeed(state) { return 150 * (1 + 0.18 * state.upgrades.shoes); } // px/s, used by UI
export function difficulty(state) {
  return 0.55 + 0.15 * state.level + Math.min(0.3, (state.playSeconds / 1800) * 0.3);
}
export function bugsUnlocked(state) { return state.playSeconds >= C.BUG_UNLOCK_PLAYSECONDS; }
export function plantStage(p) {
  if (!p.alive) return 'dead';
  if (p.growth >= C.OVERGROWN_AT) return 'overgrown';
  if (p.growth >= C.BLOOM_AT) return 'bloom';
  if (p.growth >= C.SPROUT_AT) return 'growing';
  return 'sprout';
}
export function totalFlowers(state) {
  return Object.values(state.flowers).reduce((a, b) => a + b, 0);
}

// ---------- core step ----------
// Advances the whole game by dt seconds. Returns an array of events the UI can
// turn into particles/sounds: {type, ...}. opts.offline applies the away-caps.
export function stepGame(state, dt, opts = {}) {
  const events = [];
  const offline = !!opts.offline;
  const diff = difficulty(state);
  state.gameTime += dt;
  if (!offline) state.playSeconds += dt;

  const wx = weatherAt(state.seed, state.gameTime);

  for (const [lvlStr, garden] of Object.entries(state.gardens)) {
    const lvl = Number(lvlStr);
    // caretaker rule: a garden you're not standing in (offline OR another level)
    // gets thirsty but never dies — unlocking gardens must never create a chore-trap
    const away = offline || lvl !== state.level;
    for (let i = 0; i < garden.plants.length; i++) {
      const p = garden.plants[i];
      if (!p.alive) continue;
      const sp = SPECIES[p.species];
      const stageBefore = plantStage(p);
      const healthBefore = p.health;

      // rain waters everything for free — but only the garden you're playing in;
      // elsewhere it would randomly cancel the come-back-to-a-thirsty-garden hook
      if (wx.rain && !away) p.water = Math.min(C.WATER_MAX, p.water + 12 * dt);

      // evaporation
      const evap = C.BASE_EVAP * sp.thirst * (1 + C.SUN_EVAP_BONUS * wx.sun) * diff;
      p.water = Math.max(0, p.water - evap * dt);
      if (away && p.water < C.OFFLINE_WATER_FLOOR) p.water = C.OFFLINE_WATER_FLOOR;

      // health
      if (p.water <= 0) {
        p.health -= C.DRY_HEALTH_DRAIN * dt;
      } else if (p.water > 40 && p.bugs === 0 && p.health < C.HEALTH_MAX) {
        // no recovery while infested — spraying is the only cure
        p.health = Math.min(C.HEALTH_MAX, p.health + C.WATERED_HEALTH_REGEN * dt);
      }
      if (p.health <= 0) {
        p.alive = false;
        state.stats.plantsLost++;
        events.push({ type: 'died', level: lvl, plant: i });
        continue;
      }

      // growth (only while watered enough; bugs eat it)
      if (p.water > C.WATER_GROW_MIN && p.health > C.WILT_HEALTH) {
        const rate = (1 / sp.growTime) * (0.35 + 0.65 * wx.sun);
        p.growth = Math.min(C.GROWTH_CAP, p.growth + rate * dt);
      }
      if (p.bugs > 0) {
        p.growth = Math.max(0.05, p.growth - C.BUG_EAT_GROWTH * p.bugs * dt);
        p.bugTimer += dt;
        if (p.bugTimer >= C.BUG_MULTIPLY_EVERY) {
          p.bugTimer = 0;
          if (p.bugs < C.BUG_MAX) {
            p.bugs++;
            events.push({ type: 'bugMultiply', level: lvl, plant: i });
          } else if (!away) {
            // a full swarm sends scouts to a neighbour — delay has a price
            const free = garden.plants.filter((q) => q.alive && q.bugs === 0 && q.growth > 0.3);
            if (free.length) {
              const target = free[Math.floor(rand(state) * free.length) % free.length];
              target.bugs = 1; target.bugTimer = 0;
              events.push({ type: 'bugSpread', level: lvl, plant: garden.plants.indexOf(target) });
            }
          }
        }
        // a full swarm starts killing the plant — ignoring bugs must cost you
        // (only in the garden you're tending: nothing dies while away)
        if (!away && p.bugs >= C.BUG_MAX) {
          p.health -= C.BUG_SWARM_HEALTH_DRAIN * dt;
          if (p.health <= 0) {
            p.alive = false;
            state.stats.plantsLost++;
            events.push({ type: 'died', level: lvl, plant: i });
            continue;
          }
        }
      }

      const stageAfter = plantStage(p);
      if (stageBefore !== 'bloom' && stageAfter === 'bloom') events.push({ type: 'bloom', level: lvl, plant: i });
      if (stageBefore !== 'overgrown' && stageAfter === 'overgrown') events.push({ type: 'overgrown', level: lvl, plant: i });
      // fire only on the downward crossing — a recovering plant is not news
      if (healthBefore >= C.WILT_HEALTH && p.health < C.WILT_HEALTH) {
        events.push({ type: 'wilting', level: lvl, plant: i });
      }
    }
  }

  // bug spawning
  if (bugsUnlocked(state)) {
    const budget = offline ? (opts.bugBudget ?? { left: 0 }) : null;
    const chance = 0.008 * (1 + state.level * 0.5) * dt;
    if ((!offline || budget.left > 0) && rand(state) < chance) {
      const garden = state.gardens[state.level];
      const targets = garden.plants
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => p.alive && p.bugs === 0 && p.growth > 0.5)
        .sort((a, b) => b.p.growth - a.p.growth);
      if (targets.length) {
        const t = targets[Math.floor(rand(state) * Math.min(3, targets.length))];
        t.p.bugs = 1; t.p.bugTimer = 0;
        if (offline) budget.left--;
        events.push({ type: 'bugSpawn', level: state.level, plant: t.i });
      }
    }
  }

  // sprinkler (upgrade): waters the driest plant in the active garden every 20s
  if (state.upgrades.sprinkler > 0) {
    state.sprinklerTimer += dt;
    if (state.sprinklerTimer >= 20) {
      state.sprinklerTimer = 0;
      const garden = state.gardens[state.level];
      const dry = garden.plants.filter((p) => p.alive && p.water < 50)
        .sort((a, b) => a.water - b.water)[0];
      if (dry) { dry.water = C.WATER_MAX; events.push({ type: 'sprinkler' }); }
    }
  }

  // old ladies (online only — they arrive while you're playing)
  if (!offline) stepLadies(state, dt, events);

  return events;
}

function ladyQueueMax(state) { return C.LADY_QUEUE_MAX_BASE + state.level; }

function stepLadies(state, dt, events) {
  // patience ticks
  for (let i = state.ladies.length - 1; i >= 0; i--) {
    const lady = state.ladies[i];
    lady.patience -= dt;
    if (lady.patience <= 0) {
      state.ladies.splice(i, 1);
      state.stats.ladiesLost++;
      state.hearts = Math.max(0, state.hearts - 1);
      events.push({ type: 'ladyLeft', name: lady.name });
    }
  }
  // spawning: once the player has cut at least one flower ever
  if (state.stats.flowersCut === 0) return;
  state.ladyTimer -= dt;
  if (state.ladyTimer <= 0 && state.ladies.length < ladyQueueMax(state)) {
    // word spreads: the better your reputation, the faster ladies show up,
    // so income scales with progress instead of being spawn-timer-capped
    const reputation = Math.max(0.45, 1 - state.hearts / 150);
    state.ladyTimer = randRange(state, C.LADY_SPAWN_EVERY) * reputation;
    state.ladies.push(makeLady(state));
    events.push({ type: 'ladyArrived', name: state.ladies[state.ladies.length - 1].name });
  }
}

function makeLady(state) {
  const grown = [...new Set(LEVELS[state.level].mix)];
  const wantsSpecific = state.level >= 1 && rand(state) < 0.35 + 0.15 * state.level;
  let species = 'any';
  if (wantsSpecific) {
    // picky orders lean toward what's in the basket or blooming right now —
    // a rose demand with no roses anywhere reads as unfair, not challenging
    const stocked = grown.filter((sp) => state.flowers[sp] > 0);
    const blooming = grown.filter((sp) => state.gardens[state.level].plants.some(
      (p) => p.species === sp && p.alive && p.growth >= C.BLOOM_AT));
    const pool = [...stocked, ...blooming];
    species = pool.length ? pick(state, pool) : pick(state, grown);
  }
  const count = 1 + Math.floor(rand(state) * (2 + state.level));
  const patienceMax = randRange(state, C.LADY_PATIENCE);
  return {
    name: pick(state, LADY_NAMES),
    face: Math.floor(rand(state) * 6),
    species, count,
    patience: patienceMax, patienceMax,
  };
}

// ---------- player actions (all validate; return {ok, ...} or {ok:false, reason}) ----------
export function waterPlant(state, level, idx) {
  const p = state.gardens[level]?.plants[idx];
  if (!p || !p.alive) return { ok: false, reason: 'nothing to water' };
  if (state.canWater <= 0) return { ok: false, reason: 'can is empty' };
  if (p.water >= C.WATER_MAX - 5) return { ok: false, reason: 'already watered' };
  state.canWater--;
  p.water = C.WATER_MAX;
  return { ok: true };
}

export function refillCan(state) {
  if (state.canWater >= canCapacity(state)) return { ok: false, reason: 'can is full' };
  state.canWater = canCapacity(state);
  return { ok: true };
}

export function cutPlant(state, level, idx) {
  const p = state.gardens[level]?.plants[idx];
  if (!p || !p.alive) return { ok: false, reason: 'nothing to cut' };
  const stage = plantStage(p);
  if (stage !== 'bloom' && stage !== 'overgrown') return { ok: false, reason: 'not blooming yet' };
  const sp = SPECIES[p.species];
  const bonus = stage === 'overgrown' ? 1 : 0; // overgrown yields one extra flower
  const n = sp.flowersPerCut + bonus;
  state.flowers[p.species] += n;
  state.stats.flowersCut += n;
  p.growth = C.CUT_REGROW_TO;
  return { ok: true, flowers: n, species: p.species };
}

export function sprayPlant(state, level, idx) {
  const garden = state.gardens[level];
  const p = garden?.plants[idx];
  if (!p || p.bugs === 0) return { ok: false, reason: 'no bugs here' };
  let cleared = p.bugs;
  p.bugs = 0; p.bugTimer = 0;
  if (state.upgrades.spray >= 2) {
    // strongest spray also hits the two worst other infestations — helpful,
    // but never a whole-garden reset that would end bug triage forever
    const worst = garden.plants
      .filter((q) => q !== p && q.bugs > 0)
      .sort((a, b) => b.bugs - a.bugs)
      .slice(0, 2);
    for (const q of worst) { cleared += q.bugs; q.bugs = 0; q.bugTimer = 0; }
  }
  state.stats.bugsSprayed += cleared;
  return { ok: true, cleared };
}

export function replant(state, level, idx) {
  const garden = state.gardens[level];
  const p = garden?.plants[idx];
  if (!p || p.alive) return { ok: false, reason: 'plant is fine' };
  if (state.coins < C.REPLANT_COST) return { ok: false, reason: `need ${C.REPLANT_COST} coins` };
  state.coins -= C.REPLANT_COST;
  garden.plants[idx] = createPlant(p.species);
  return { ok: true };
}

export function serveLady(state, ladyIdx) {
  const lady = state.ladies[ladyIdx];
  if (!lady) return { ok: false, reason: 'no one there' };
  // figure out which flowers satisfy the order
  const need = lady.count;
  const bouquet = {};
  if (lady.species === 'any') {
    let remaining = need;
    // most valuable flowers first — an "any" bouquet should never silently
    // pay out in daisies while roses sit in the basket…
    const byValue = Object.keys(state.flowers)
      .sort((a, b) => SPECIES[b].flowerValue - SPECIES[a].flowerValue);
    // …but never raid stock another queued lady is explicitly waiting for
    const reserved = {};
    for (const other of state.ladies) {
      if (other !== lady && other.species !== 'any') {
        reserved[other.species] = (reserved[other.species] || 0) + other.count;
      }
    }
    for (const pass of ['spare', 'reserved']) {
      for (const sp of byValue) {
        const held = pass === 'spare'
          ? Math.max(0, state.flowers[sp] - (bouquet[sp] || 0) - (reserved[sp] || 0))
          : state.flowers[sp] - (bouquet[sp] || 0);
        const take = Math.min(remaining, held);
        if (take > 0) { bouquet[sp] = (bouquet[sp] || 0) + take; remaining -= take; }
      }
      if (remaining === 0) break;
    }
    if (remaining > 0) return { ok: false, reason: `need ${need} flowers (any kind)` };
  } else {
    if (state.flowers[lady.species] < need) {
      return { ok: false, reason: `need ${need} ${SPECIES[lady.species].label.toLowerCase()}s` };
    }
    bouquet[lady.species] = need;
  }
  let value = 0;
  for (const [sp, n] of Object.entries(bouquet)) {
    state.flowers[sp] -= n;
    value += SPECIES[sp].flowerValue * n;
  }
  // quadratic so speed actually differentiates: dawdling costs most of the tip
  const ratio = Math.max(0, lady.patience / lady.patienceMax);
  const tip = Math.round(value * 0.6 * ratio * ratio);
  const coins = value + tip;
  const hearts = lady.species === 'any' ? 1 : 2;
  state.coins += coins;
  state.stats.coinsEarned += coins;
  state.hearts += hearts;
  state.stats.ladiesServed++;
  state.ladies.splice(ladyIdx, 1);
  return { ok: true, coins, tip, hearts, name: lady.name, line: pick(state, LADY_THANKS) };
}

// Bulk-sell the basket at the gate for half value — surplus flowers always
// convert to coins, so cutting is never busywork. Stock that queued ladies
// are explicitly waiting for stays in the basket.
export function sellBasket(state) {
  const reserved = {};
  for (const lady of state.ladies) {
    if (lady.species !== 'any') reserved[lady.species] = (reserved[lady.species] || 0) + lady.count;
  }
  let value = 0, count = 0;
  for (const [sp, n] of Object.entries(state.flowers)) {
    const sellable = Math.max(0, n - (reserved[sp] || 0));
    value += SPECIES[sp].flowerValue * sellable;
    count += sellable;
    state.flowers[sp] = n - sellable;
  }
  if (count === 0) return { ok: false, reason: totalFlowers(state) > 0 ? 'the rest is spoken for' : 'basket is empty' };
  const coins = Math.max(1, Math.floor(value * C.SELL_RATE));
  state.coins += coins;
  state.stats.coinsEarned += coins;
  return { ok: true, coins, count };
}

export function buyUpgrade(state, key) {
  const up = UPGRADES[key];
  if (!up) return { ok: false, reason: 'unknown upgrade' };
  const tier = state.upgrades[key];
  if (tier >= up.costs.length) return { ok: false, reason: 'maxed out' };
  const cost = up.costs[tier];
  if (state.coins < cost) return { ok: false, reason: `need ${cost} coins` };
  state.coins -= cost;
  state.upgrades[key] = tier + 1;
  if (key === 'can') state.canWater = canCapacity(state); // free fill on upgrade
  return { ok: true, tier: tier + 1 };
}

export function unlockLevel(state, lvl) {
  const def = LEVELS[lvl];
  if (!def) return { ok: false, reason: 'no such garden' };
  if (state.unlocked[lvl]) return { ok: false, reason: 'already unlocked' };
  if (lvl > 0 && !state.unlocked[lvl - 1]) return { ok: false, reason: 'unlock the previous garden first' };
  if (state.hearts < def.heartsNeeded) return { ok: false, reason: `need ${def.heartsNeeded} hearts` };
  if (state.coins < def.cost) return { ok: false, reason: `need ${def.cost} coins` };
  state.coins -= def.cost;
  state.unlocked[lvl] = true;
  state.gardens[lvl] = createGarden(lvl);
  return { ok: true };
}

export function switchLevel(state, lvl) {
  if (!state.unlocked[lvl]) return { ok: false, reason: 'locked' };
  if (lvl === state.level) return { ok: false, reason: 'already here' };
  // walking out on waiting ladies costs reputation — travel is a decision
  const abandoned = state.ladies.length;
  if (abandoned > 0) {
    state.hearts = Math.max(0, state.hearts - abandoned);
    state.stats.ladiesLost += abandoned;
  }
  state.level = lvl;
  state.ladies = []; // ladies queue at the garden you're in
  state.ladyTimer = Math.min(state.ladyTimer, 20);
  return { ok: true, abandoned };
}

// Pause time while logged off: with vacation mode on, the garden is frozen
// between sessions — no growth, no evaporation, no bugs — until you return.
export function setVacationMode(state, on) {
  state.vacationMode = !!on;
  return { ok: true, vacationMode: state.vacationMode };
}

// ---------- offline fast-forward (the Clash of Clans moment) ----------
export function fastForward(state, now) {
  let elapsed = Math.max(0, (now - state.savedAt) / 1000);
  const capped = Math.min(elapsed, C.OFFLINE_SIM_CAP_HOURS * 3600);
  const before = snapshotForSummary(state);
  const bugBudget = { left: C.OFFLINE_MAX_BUG_EVENTS };
  // coarse steps are fine offline: caps make the sim insensitive to step size
  let remaining = capped;
  while (remaining > 0) {
    const dt = Math.min(remaining, 5);
    stepGame(state, dt, { offline: true, bugBudget });
    remaining -= dt;
  }
  // ladies heard about your garden while you were away — return to customers,
  // not just to flowers you can't spend (capped at the queue max, full patience)
  if (state.stats.flowersCut > 0) {
    const room = ladyQueueMax(state) - state.ladies.length;
    const arrivals = Math.min(room, Math.floor(capped / C.OFFLINE_LADY_EVERY));
    for (let i = 0; i < arrivals; i++) state.ladies.push(makeLady(state));
  }
  state.savedAt = now;
  return summarize(state, before, elapsed);
}

function snapshotForSummary(state) {
  let blooms = 0, bugs = 0;
  for (const g of Object.values(state.gardens)) {
    for (const p of g.plants) {
      const s = plantStage(p);
      if (s === 'bloom' || s === 'overgrown') blooms++;
      if (p.bugs > 0) bugs++;
    }
  }
  return { blooms, bugs };
}

function summarize(state, before, elapsedSeconds) {
  const after = snapshotForSummary(state);
  let thirsty = 0;
  for (const g of Object.values(state.gardens)) {
    for (const p of g.plants) if (p.alive && p.water <= C.WATER_DROOP) thirsty++;
  }
  return {
    awaySeconds: Math.round(elapsedSeconds),
    newBlooms: Math.max(0, after.blooms - before.blooms),
    readyToCut: after.blooms,
    thirstyPlants: thirsty,
    newBugs: Math.max(0, after.bugs - before.bugs),
    ladiesWaiting: state.ladies.length,
  };
}

// ---------- save / load ----------
export function serialize(state, now) {
  state.savedAt = now;
  return JSON.stringify(state);
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function deserialize(json, now) {
  let raw;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!raw || typeof raw !== 'object' || raw.version !== SAVE_VERSION) return null;
  // sanity: required shape and valid plants, else treat as corrupt
  if (!raw.gardens || !raw.flowers || typeof raw.seed !== 'number' || !Array.isArray(raw.ladies)) return null;
  for (const k of Object.keys(raw.gardens)) {
    if (!(Number(k) >= 0 && Number(k) < LEVELS.length)) { delete raw.gardens[k]; continue; }
    const g = raw.gardens[k];
    if (!g || !Array.isArray(g.plants)) return null;
    // clamp every plant field — NaN/1e9 in a tampered save must not hang the tab
    g.plants = g.plants.slice(0, LEVELS[k].plots);
    for (const p of g.plants) {
      if (!p || !SPECIES[p.species]) return null;
      p.growth = Math.max(0, Math.min(C.GROWTH_CAP, num(p.growth, 0.05)));
      p.water = Math.max(0, Math.min(C.WATER_MAX, num(p.water, 50)));
      p.health = Math.max(0, Math.min(C.HEALTH_MAX, num(p.health, C.HEALTH_MAX)));
      p.bugs = Math.max(0, Math.min(C.BUG_MAX, num(p.bugs, 0) | 0));
      p.bugTimer = Math.max(0, num(p.bugTimer, 0));
      p.alive = p.alive !== false;
    }
    while (g.plants.length < LEVELS[k].plots) g.plants.push(createPlant(LEVELS[k].mix[g.plants.length]));
  }
  // normalize the rest: a save must load as a playable game or not at all
  if (!Number.isInteger(raw.level) || raw.level < 0 || raw.level >= LEVELS.length || !raw.gardens[raw.level]) return null;
  const fresh = createGame(raw.seed | 0, now);
  raw.stats = { ...fresh.stats, ...(raw.stats && typeof raw.stats === 'object' ? raw.stats : {}) };
  raw.upgrades = { ...fresh.upgrades, ...(raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {}) };
  for (const k of Object.keys(UPGRADES)) {
    const t = raw.upgrades[k];
    raw.upgrades[k] = Number.isInteger(t) ? Math.max(0, Math.min(UPGRADES[k].costs.length, t)) : 0;
  }
  const savedFlowers = raw.flowers;
  raw.flowers = {};
  for (const sp of Object.keys(fresh.flowers)) {
    raw.flowers[sp] = Math.max(0, num(savedFlowers[sp], 0) | 0);
  }
  raw.coins = Math.max(0, num(raw.coins, 0));
  raw.hearts = Math.max(0, num(raw.hearts, 0));
  raw.gameTime = Math.max(0, num(raw.gameTime, 0));
  raw.playSeconds = Math.max(0, num(raw.playSeconds, 0));
  raw.rngCounter = num(raw.rngCounter, 0) | 0;
  raw.ladyTimer = num(raw.ladyTimer, 25);
  raw.sprinklerTimer = num(raw.sprinklerTimer, 0);
  raw.tutorialStep = num(raw.tutorialStep, 5);
  raw.savedAt = num(raw.savedAt, now);
  if (!Array.isArray(raw.unlocked) || raw.unlocked.length !== LEVELS.length) raw.unlocked = fresh.unlocked;
  for (let i = 1; i < LEVELS.length; i++) raw.unlocked[i] = !!raw.unlocked[i] && !!raw.gardens[i];
  raw.unlocked[0] = true;
  raw.canWater = Math.max(0, Math.min(canCapacity(raw), num(raw.canWater, 0) | 0));
  raw.ladies = raw.ladies.filter((l) => l && typeof l === 'object'
    && (l.species === 'any' || SPECIES[l.species])
    && Number.isFinite(l.count) && Number.isFinite(l.patience) && Number.isFinite(l.patienceMax) && l.patienceMax > 0);
  for (const l of raw.ladies) {
    l.count = Math.max(1, Math.min(6, l.count | 0));
    l.patience = Math.min(l.patience, l.patienceMax);
  }
  if (raw.vacationMode) {
    // time was paused while logged off — no fast-forward, garden untouched
    const awaySeconds = Math.round(Math.max(0, (now - raw.savedAt) / 1000));
    raw.savedAt = now;
    return { state: raw, summary: { paused: true, awaySeconds } };
  }
  // a semi-corrupt save must degrade to a fresh start, never a dead page
  try {
    const summary = fastForward(raw, now);
    return { state: raw, summary };
  } catch {
    return null;
  }
}
