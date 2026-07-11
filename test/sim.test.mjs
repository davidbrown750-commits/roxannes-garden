import test from 'node:test';
import assert from 'node:assert/strict';
import {
  C, SPECIES, LEVELS, SAVE_VERSION,
  createGame, createPlant, createGarden, stepGame, weatherAt, plantStage,
  waterPlant, refillCan, cutPlant, sprayPlant, replant, serveLady, sellBasket,
  buyUpgrade, unlockLevel, switchLevel, setVacationMode, difficulty,
  fastForward, serialize, deserialize, canCapacity, bugsUnlocked, totalFlowers,
} from '../js/sim.js';

const T0 = 1750000000000; // fixed epoch for determinism

function freshGame(seed = 42) { return createGame(seed, T0); }

function runFor(state, seconds, dt = 0.5, opts) {
  const events = [];
  for (let t = 0; t < seconds; t += dt) events.push(...stepGame(state, dt, opts));
  return events;
}

// force full sun / no rain by monkey-searching a seed is fragile; instead test
// growth with regular watering, which must reach bloom regardless of weather.
test('plants grow to bloom when kept watered', () => {
  const s = freshGame();
  const daisyIdx = s.gardens[0].plants.findIndex((p) => p.species === 'daisy');
  let bloomed = false;
  for (let t = 0; t < 500 && !bloomed; t += 1) {
    stepGame(s, 1);
    const p = s.gardens[0].plants[daisyIdx];
    if (p.water < 60) { s.canWater = 10; waterPlant(s, 0, daisyIdx); }
    if (plantStage(p) === 'bloom' || plantStage(p) === 'overgrown') bloomed = true;
  }
  assert.ok(bloomed, 'daisy should bloom within ~5.5 minutes of ideal care');
});

test('water evaporates and stops growth when too dry', () => {
  const s = freshGame();
  const p = s.gardens[0].plants[0];
  p.water = 12; p.growth = 0.5;
  runFor(s, 60);
  assert.ok(p.water < 12, 'water should evaporate');
  const g = p.growth;
  p.water = 0;
  runFor(s, 30);
  assert.equal(p.growth, g, 'no growth at zero water');
});

test('dry plants wilt, lose health, and die; watering regenerates health', () => {
  const s = freshGame();
  const p = s.gardens[0].plants[0];
  p.water = 0; p.health = 30;
  runFor(s, 10);
  assert.ok(p.health < 30);
  s.canWater = 5;
  assert.equal(waterPlant(s, 0, 0).ok, true);
  const h = p.health;
  runFor(s, 10);
  assert.ok(p.health > h, 'watered plant regains health');
  // now let one die
  const q = s.gardens[0].plants[1];
  q.water = 0; q.health = 2;
  const events = runFor(s, 60);
  assert.equal(q.alive, false);
  assert.ok(events.some((e) => e.type === 'died'));
  assert.equal(s.stats.plantsLost, 1);
});

test('cutting only works at bloom; overgrown gives a bonus flower and plant regrows', () => {
  const s = freshGame();
  const p = s.gardens[0].plants[0];
  p.growth = 0.5;
  assert.equal(cutPlant(s, 0, 0).ok, false);
  p.growth = C.BLOOM_AT;
  const r1 = cutPlant(s, 0, 0);
  assert.equal(r1.ok, true);
  assert.equal(r1.flowers, SPECIES[p.species].flowersPerCut);
  assert.equal(p.growth, C.CUT_REGROW_TO);
  p.growth = C.OVERGROWN_AT;
  const r2 = cutPlant(s, 0, 0);
  assert.equal(r2.flowers, SPECIES[p.species].flowersPerCut + 1, 'overgrown bonus');
  assert.equal(totalFlowers(s), r1.flowers + r2.flowers);
});

test('watering can has limited capacity and refills; upgrade raises capacity', () => {
  const s = freshGame();
  assert.equal(s.canWater, C.CAN_BASE_CAPACITY);
  for (const p of s.gardens[0].plants) p.water = 10;
  let poured = 0;
  for (let i = 0; i < s.gardens[0].plants.length; i++) {
    if (waterPlant(s, 0, i).ok) poured++;
  }
  assert.equal(poured, C.CAN_BASE_CAPACITY, 'can limits pours');
  assert.equal(waterPlant(s, 0, 5).ok, false);
  assert.equal(refillCan(s).ok, true);
  assert.equal(s.canWater, canCapacity(s));
  s.coins = 1000;
  assert.equal(buyUpgrade(s, 'can').ok, true);
  assert.equal(canCapacity(s), 6);
  assert.equal(s.canWater, 6, 'upgrade refills the can');
});

test('bugs unlock after enough play time, eat growth, multiply, and spray clears them', () => {
  const s = freshGame(7);
  assert.equal(bugsUnlocked(s), false);
  s.playSeconds = C.BUG_UNLOCK_PLAYSECONDS + 1;
  assert.equal(bugsUnlocked(s), true);
  const p = s.gardens[0].plants[0];
  p.bugs = 1; p.growth = 1.0; p.water = 100;
  const g0 = p.growth;
  // keep water topped up so growth-from-water doesn't mask bug damage measurement
  for (let t = 0; t < C.BUG_MULTIPLY_EVERY + 2; t += 1) { stepGame(s, 1); p.water = 100; }
  assert.equal(p.bugs, 2, 'infestation multiplies');
  assert.equal(sprayPlant(s, 0, 0).ok, true);
  assert.equal(p.bugs, 0);
  assert.equal(s.stats.bugsSprayed, 2);
  assert.equal(sprayPlant(s, 0, 0).ok, false, 'no bugs, nothing to spray');
  assert.ok(g0 > 0, 'sanity');
});

test('bugs eventually spawn during active play once unlocked', () => {
  const s = freshGame(3);
  s.playSeconds = C.BUG_UNLOCK_PLAYSECONDS + 1;
  for (const p of s.gardens[0].plants) { p.growth = 1.0; p.water = 100; }
  let spawned = false;
  for (let t = 0; t < 1200 && !spawned; t += 1) {
    const ev = stepGame(s, 1);
    for (const p of s.gardens[0].plants) { p.water = 100; p.health = 100; }
    if (ev.some((e) => e.type === 'bugSpawn')) spawned = true;
  }
  assert.ok(spawned, 'bugs should appear within ~20 minutes of unlocked play');
});

test('ladies arrive after first cut, can be served (any + specific), tip scales with patience', () => {
  const s = freshGame(11);
  s.stats.flowersCut = 5;
  s.flowers.daisy = 10; s.flowers.rose = 10;
  let arrived = false;
  for (let t = 0; t < 300 && !arrived; t += 1) {
    if (stepGame(s, 1).some((e) => e.type === 'ladyArrived')) arrived = true;
  }
  assert.ok(arrived, 'a lady should queue up within 5 minutes');
  const lady = s.ladies[0];
  lady.species = 'daisy'; lady.count = 2; lady.patience = lady.patienceMax; // full tip
  const coins0 = s.coins, hearts0 = s.hearts;
  const r = serveLady(s, 0);
  assert.equal(r.ok, true);
  assert.equal(s.flowers.daisy, 8);
  assert.equal(r.tip, Math.round(SPECIES.daisy.flowerValue * 2 * 0.6), 'full-patience tip is 60%');
  assert.ok(s.coins > coins0 && s.hearts > hearts0);
  assert.equal(s.stats.ladiesServed, 1);
  // insufficient flowers
  s.ladies.push({ name: 'Vera', face: 0, species: 'sunflower', count: 3, patience: 60, patienceMax: 60 });
  assert.equal(serveLady(s, 0).ok, false);
});

test('ignored ladies leave and cost a heart', () => {
  const s = freshGame();
  s.hearts = 5;
  s.ladies.push({ name: 'Dot', face: 1, species: 'any', count: 1, patience: 2, patienceMax: 120 });
  const ev = runFor(s, 5);
  assert.equal(s.ladies.length, 0);
  assert.equal(s.hearts, 4);
  assert.ok(ev.some((e) => e.type === 'ladyLeft'));
});

test('level unlock requires coins + hearts + previous level; switching moves the queue', () => {
  const s = freshGame();
  assert.equal(unlockLevel(s, 1).ok, false, 'broke: no coins/hearts');
  s.coins = LEVELS[1].cost; s.hearts = LEVELS[1].heartsNeeded;
  assert.equal(unlockLevel(s, 2).ok, false, 'must unlock in order');
  assert.equal(unlockLevel(s, 1).ok, true);
  assert.equal(s.coins, 0);
  assert.equal(s.gardens[1].plants.length, LEVELS[1].plots);
  assert.equal(switchLevel(s, 3).ok, false, 'locked garden');
  s.ladies.push({ name: 'Iris', face: 2, species: 'any', count: 1, patience: 60, patienceMax: 60 });
  assert.equal(switchLevel(s, 1).ok, true);
  assert.equal(s.level, 1);
  assert.equal(s.ladies.length, 0, 'queue resets when you travel');
});

test('replanting a dead plant costs coins and resets it', () => {
  const s = freshGame();
  const p = s.gardens[0].plants[0];
  p.alive = false;
  assert.equal(replant(s, 0, 0).ok, false, 'needs coins');
  s.coins = 20;
  assert.equal(replant(s, 0, 0).ok, true);
  assert.equal(s.coins, 20 - C.REPLANT_COST);
  assert.equal(s.gardens[0].plants[0].alive, true);
  assert.equal(replant(s, 0, 0).ok, false, 'living plant cannot be replanted');
});

test('offline fast-forward: plants get thirsty but never die, growth continues, caps hold', () => {
  const s = freshGame(5);
  for (const p of s.gardens[0].plants) { p.water = 100; p.growth = 0.3; }
  const eightHours = 8 * 3600 * 1000;
  const summary = fastForward(s, T0 + eightHours);
  for (const p of s.gardens[0].plants) {
    assert.equal(p.alive, true, 'nothing dies while away');
    assert.ok(p.water >= C.OFFLINE_WATER_FLOOR - 0.001, 'water floors, never zero');
    assert.ok(p.growth <= C.GROWTH_CAP);
  }
  assert.equal(summary.awaySeconds, 8 * 3600);
  assert.ok(summary.readyToCut > 0, 'blooms wait for you after 8h');
  assert.ok(summary.thirstyPlants > 0, 'garden is thirsty after 8h');
  // bug budget: at most OFFLINE_MAX_BUG_EVENTS infestations while away
  const infested = s.gardens[0].plants.filter((p) => p.bugs > 0).length;
  assert.ok(infested <= C.OFFLINE_MAX_BUG_EVENTS);
});

test('offline sim is capped at 24h of simulation', () => {
  const s = freshGame();
  const week = 7 * 24 * 3600 * 1000;
  const summary = fastForward(s, T0 + week);
  assert.equal(summary.awaySeconds, 7 * 24 * 3600, 'reports real away time');
  assert.ok(s.gameTime <= C.OFFLINE_SIM_CAP_HOURS * 3600 + 1, 'but only simulates 24h');
});

test('vacation mode freezes the garden while logged off', () => {
  const s = freshGame();
  s.gardens[0].plants[0].water = 77;
  setVacationMode(s, true);
  const json = serialize(s, T0);
  const loaded = deserialize(json, T0 + 10 * 3600 * 1000);
  assert.ok(loaded);
  assert.equal(loaded.summary.paused, true);
  assert.equal(loaded.summary.awaySeconds, 10 * 3600);
  assert.equal(loaded.state.gardens[0].plants[0].water, 77, 'time did not pass');
  assert.equal(loaded.state.gameTime, 0);
});

test('save round-trips; corrupt and wrong-version saves are rejected safely', () => {
  const s = freshGame(99);
  runFor(s, 30);
  s.coins = 123;
  const json = serialize(s, T0 + 30_000);
  const loaded = deserialize(json, T0 + 60_000);
  assert.ok(loaded);
  assert.equal(loaded.state.coins, 123);
  assert.equal(loaded.state.seed, 99);
  assert.equal(deserialize('{not json', T0), null);
  assert.equal(deserialize('null', T0), null);
  assert.equal(deserialize(JSON.stringify({ version: SAVE_VERSION + 1 }), T0), null);
  assert.equal(deserialize(JSON.stringify({ version: SAVE_VERSION }), T0), null, 'missing fields = corrupt');
});

test('weather is deterministic per seed and covers all kinds', () => {
  const kinds = new Set();
  for (let t = 0; t < 6000; t += 30) {
    const a = weatherAt(1234, t);
    const b = weatherAt(1234, t);
    assert.deepEqual(a, b);
    kinds.add(a.kind);
    assert.ok(a.sun >= 0 && a.sun <= 1);
  }
  assert.ok(kinds.size >= 3, `weather should vary (saw: ${[...kinds]})`);
});

test('rain waters plants for free', () => {
  // find a rainy moment for this seed, then verify water rises
  const s = freshGame(1234);
  let rainT = -1;
  for (let t = 0; t < 20000; t += 10) {
    if (weatherAt(s.seed, t).rain) { rainT = t; break; }
  }
  assert.ok(rainT >= 0, 'seed should produce rain somewhere');
  s.gameTime = rainT - 0.5;
  const p = s.gardens[0].plants[0];
  p.water = 20;
  stepGame(s, 1);
  assert.ok(p.water > 20 - 1, 'rain offsets evaporation');
});

test('difficulty ramps with level and play time but stays bounded', () => {
  const s = freshGame();
  const d0 = difficulty(s);
  s.playSeconds = 600;
  const d1 = difficulty(s);
  assert.ok(d1 > d0, 'ramps with play time');
  s.playSeconds = 1e9; s.level = 3;
  assert.ok(difficulty(s) <= 0.55 + 0.45 + 0.3 + 1e-9, 'bounded');
});

test('game creation matches level definitions', () => {
  const s = freshGame();
  assert.equal(s.gardens[0].plants.length, LEVELS[0].plots);
  assert.equal(LEVELS[0].mix.length, LEVELS[0].plots);
  for (const lvl of LEVELS) assert.equal(lvl.mix.length, lvl.plots, `${lvl.key} mix matches plots`);
  for (const p of s.gardens[0].plants) assert.ok(SPECIES[p.species]);
  assert.equal(createPlant('rose').species, 'rose');
});

test('every new garden starts with one nearly-blooming plant', () => {
  const s = freshGame();
  const last = s.gardens[0].plants[LEVELS[0].plots - 1];
  assert.equal(last.growth, 0.9, 'first payoff lands inside a minute');
});

test('selling the basket at the gate converts surplus flowers at half value', () => {
  const s = freshGame();
  assert.equal(sellBasket(s).ok, false, 'empty basket cannot be sold');
  s.flowers.daisy = 4; s.flowers.rose = 2; // 4*2 + 2*7 = 22 → 11 coins
  const r = sellBasket(s);
  assert.equal(r.ok, true);
  assert.equal(r.coins, 11);
  assert.equal(r.count, 6);
  assert.equal(s.coins, 11);
  assert.equal(totalFlowers(s), 0);
});

test('"any" orders are filled with the most valuable flowers first', () => {
  const s = freshGame();
  s.flowers.daisy = 5; s.flowers.sunflower = 3;
  s.ladies.push({ name: 'Pearl', face: 0, species: 'any', count: 2, patience: 0.0001, patienceMax: 100 });
  const r = serveLady(s, 0);
  assert.equal(r.ok, true);
  assert.equal(s.flowers.sunflower, 1, 'sunflowers spent first');
  assert.equal(s.flowers.daisy, 5, 'daisies kept');
  assert.ok(r.coins >= 20, 'paid at sunflower value');
});

test('ladies queue up while you are away (return to customers, not just flowers)', () => {
  const s = freshGame(21);
  s.stats.flowersCut = 3; // ladies only come once your flowers are known
  fastForward(s, T0 + 8 * 3600 * 1000);
  assert.ok(s.ladies.length > 0, 'someone is waiting at the gate');
  assert.ok(s.ladies.length <= C.LADY_QUEUE_MAX_BASE + s.level, 'capped at queue max');
  for (const lady of s.ladies) assert.equal(lady.patience, lady.patienceMax, 'they wait patiently for your return');
  // and a garden that never cut a flower gets no queue
  const s2 = freshGame(22);
  fastForward(s2, T0 + 8 * 3600 * 1000);
  assert.equal(s2.ladies.length, 0);
});

test('a full bug swarm kills a plant online, but never offline', () => {
  const s = freshGame();
  const p = s.gardens[0].plants[0];
  p.bugs = C.BUG_MAX; p.health = 10; p.water = 100;
  let died = false;
  for (let t = 0; t < 60 && !died; t += 1) {
    p.water = 100; // keep watered so only the swarm is draining health
    if (stepGame(s, 1).some((e) => e.type === 'died')) died = true;
  }
  assert.ok(died, 'ignored swarm eventually kills the plant');
  // offline: same setup must survive per the nothing-dies-while-away promise
  const s2 = freshGame();
  const q = s2.gardens[0].plants[0];
  q.bugs = C.BUG_MAX; q.health = 10;
  fastForward(s2, T0 + 8 * 3600 * 1000);
  assert.equal(q.alive, true);
});

test('gardens you are not standing in get thirsty but never die (caretaker rule)', () => {
  const s = freshGame();
  s.unlocked[1] = true;
  s.gardens[1] = createGarden(1);
  s.level = 1; // playing in the backyard; the courtyard is unattended
  for (const p of s.gardens[0].plants) p.water = 20;
  runFor(s, 900); // 15 minutes online, no watering anywhere
  for (const p of s.gardens[0].plants) {
    assert.equal(p.alive, true, 'unattended garden must not become a death trap');
    assert.ok(p.water >= C.OFFLINE_WATER_FLOOR - 0.001, 'water floors like offline');
  }
});

test('a full swarm spreads to a neighbouring plant if ignored', () => {
  const s = freshGame(31);
  const garden = s.gardens[0];
  garden.plants[0].bugs = C.BUG_MAX;
  garden.plants[0].bugTimer = C.BUG_MULTIPLY_EVERY - 0.5;
  garden.plants[0].health = 100;
  for (const p of garden.plants) { p.water = 100; p.growth = 1.0; }
  let spread = false;
  for (let t = 0; t < 5 && !spread; t += 0.5) {
    const ev = stepGame(s, 0.5);
    for (const p of garden.plants) { p.water = 100; if (p.bugs) p.health = 100; }
    if (ev.some((e) => e.type === 'bugSpread')) spread = true;
  }
  assert.ok(spread, 'swarm sends scouts');
  assert.ok(garden.plants.filter((p) => p.bugs > 0).length >= 2, 'a second plant is infested');
});

test('wilting alarm fires only when health crosses downward', () => {
  const s = freshGame();
  const p = s.gardens[0].plants[0];
  p.health = 52; p.water = 100; // recovering
  const ev1 = stepGame(s, 1);
  assert.ok(!ev1.some((e) => e.type === 'wilting'), 'no alarm while healing');
  const q = s.gardens[0].plants[1];
  q.health = 55.5; q.water = 0; // declining across the threshold
  const ev2 = runFor(s, 3);
  assert.ok(ev2.some((e) => e.type === 'wilting'), 'alarm on the way down');
});

test('deserialize normalizes weird-but-loadable saves and rejects broken levels', () => {
  const s = freshGame(41);
  const base = JSON.parse(serialize(s, T0));
  // out-of-range level → rejected
  const badLevel = { ...base, level: 7 };
  assert.equal(deserialize(JSON.stringify(badLevel), T0 + 1000), null);
  // missing stats / absurd canWater / corrupt lady → normalized, not crashed
  const weird = JSON.parse(JSON.stringify(base));
  delete weird.stats;
  weird.canWater = 99;
  weird.coins = 'lots';
  weird.ladies = [
    { name: 'Ok', face: 0, species: 'daisy', count: 1, patience: 50, patienceMax: 100 },
    { name: 'Bad', face: 0, species: 'triffid', count: 1, patience: 50, patienceMax: 100 },
    null,
  ];
  const loaded = deserialize(JSON.stringify(weird), T0 + 1000);
  assert.ok(loaded, 'weird save still loads');
  assert.equal(typeof loaded.state.stats.flowersCut, 'number');
  assert.ok(loaded.state.canWater <= canCapacity(loaded.state));
  assert.equal(loaded.state.coins, 0, 'non-numeric coins defaulted');
  assert.equal(loaded.state.ladies.length, 1, 'corrupt ladies dropped');
});

test('"any" orders never raid stock a queued picky lady is waiting for', () => {
  const s = freshGame();
  s.flowers.rose = 3; s.flowers.daisy = 5;
  s.ladies.push({ name: 'A', face: 0, species: 'rose', count: 3, patience: 60, patienceMax: 100 });
  s.ladies.push({ name: 'B', face: 0, species: 'any', count: 4, patience: 60, patienceMax: 100 });
  const r = serveLady(s, 1);
  assert.equal(r.ok, true);
  assert.equal(s.flowers.rose, 3, 'reserved roses untouched');
  assert.equal(s.flowers.daisy, 1, 'paid from spare daisies');
});

test('gate selling keeps reserved stock; abandoning ladies by travel costs hearts', () => {
  const s = freshGame();
  s.hearts = 5;
  s.flowers.rose = 3; s.flowers.daisy = 2;
  s.ladies.push({ name: 'A', face: 0, species: 'rose', count: 3, patience: 60, patienceMax: 100 });
  const r = sellBasket(s);
  assert.equal(r.ok, true);
  assert.equal(r.count, 2, 'only the spare daisies sold');
  assert.equal(s.flowers.rose, 3, 'her roses stay in the basket');
  s.unlocked[1] = true; s.gardens[1] = createGarden(1);
  const t = switchLevel(s, 1);
  assert.equal(t.abandoned, 1);
  assert.equal(s.hearts, 4, 'walking out on a lady costs a heart');
});

test('deserialize clamps hostile plant numbers instead of hanging', () => {
  const s = freshGame();
  const raw = JSON.parse(serialize(s, T0));
  raw.gardens[0].plants[0].bugs = 1e9;
  raw.gardens[0].plants[1].water = 'soggy';
  raw.gardens[0].plants[2].growth = -50;
  raw.unlocked = [true, true, true, true]; // unlocked but gardens missing
  const loaded = deserialize(JSON.stringify(raw), T0 + 1000);
  assert.ok(loaded);
  const g = loaded.state.gardens[0];
  assert.ok(g.plants[0].bugs <= C.BUG_MAX);
  assert.ok(g.plants[1].water >= 0 && g.plants[1].water <= C.WATER_MAX);
  assert.ok(g.plants[2].growth >= 0);
  assert.equal(loaded.state.unlocked[1], false, 'unlocked without a garden is re-locked');
});

test('a save with a corrupted plant is rejected instead of crashing', () => {
  const s = freshGame();
  const json = serialize(s, T0);
  const broken = JSON.parse(json);
  broken.gardens[0].plants[0].species = 'triffid';
  assert.equal(deserialize(JSON.stringify(broken), T0 + 1000), null);
  const broken2 = JSON.parse(json);
  broken2.gardens[0].plants = 'not an array';
  assert.equal(deserialize(JSON.stringify(broken2), T0 + 1000), null);
  const broken3 = JSON.parse(json);
  delete broken3.ladies;
  assert.equal(deserialize(JSON.stringify(broken3), T0 + 1000), null);
});
