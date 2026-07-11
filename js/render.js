// Canvas renderer: backgrounds, plants, fountain, gate, ladies, weather, particles.
import { SPECIES, plantStage, weatherAt, totalFlowers, C } from './sim.js';
import { W, H, plotPositions, fountainPos, gatePos, ladyPos } from './layout.js';
import { drawRoxanne } from './roxanne.js';

export const FLOWER_COLORS = {
  daisy: { petal: '#ffffff', center: '#f2c744' },
  tulip: { petal: '#e8564d', center: '#c73a32' },
  rose: { petal: '#b3244a', center: '#8c1837' },
  sunflower: { petal: '#f5c531', center: '#6d4a24' },
};

// ---------------- particles ----------------
export function makeView() {
  return { particles: [], texts: [], t: 0, hover: null };
}

export function spawnBurst(view, type, x, y, n = 8, color) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 30 + Math.random() * 70;
    view.particles.push({
      type, x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      life: 0.6 + Math.random() * 0.5, age: 0, color,
    });
  }
}

export function spawnText(view, x, y, text, color = '#fff') {
  view.texts.push({ x, y, text, color, age: 0, life: 1.4 });
}

// destination / focus marker: an expanding fading ring
export function spawnRing(view, x, y) {
  view.particles.push({ type: 'ring', x, y, vx: 0, vy: 0, life: 0.45, age: 0 });
}

function stepParticles(view, dt) {
  for (const p of view.particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.type !== 'ring') p.vy += 220 * dt;
  }
  view.particles = view.particles.filter((p) => p.age < p.life);
  for (const t of view.texts) { t.age += dt; t.y -= 26 * dt; }
  view.texts = view.texts.filter((t) => t.age < t.life);
}

function drawParticles(ctx, view) {
  for (const p of view.particles) {
    const k = 1 - p.age / p.life;
    ctx.globalAlpha = k;
    if (p.type === 'drop') {
      ctx.fillStyle = p.color || '#6ec2e8';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.4 * k + 0.6, 0, Math.PI * 2); ctx.fill();
    } else if (p.type === 'spark') {
      ctx.fillStyle = p.color || '#ffe27a';
      ctx.beginPath();
      const r = 3 * k + 0.5;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + p.age * 4;
        ctx.lineTo(p.x + Math.cos(a) * r * 2, p.y + Math.sin(a) * r * 2);
        ctx.lineTo(p.x + Math.cos(a + 0.6) * r * 0.7, p.y + Math.sin(a + 0.6) * r * 0.7);
      }
      ctx.closePath(); ctx.fill();
    } else if (p.type === 'coin') {
      ctx.fillStyle = '#f5c531';
      ctx.beginPath(); ctx.arc(p.x, p.y, 4 * k + 1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c99a17'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, (4 * k + 1) * 0.6, 0, Math.PI * 2); ctx.stroke();
    } else if (p.type === 'heart') {
      ctx.fillStyle = '#e8657a';
      const s = 3.5 * k + 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + s);
      ctx.bezierCurveTo(p.x - s * 1.4, p.y - s * 0.4, p.x - s * 0.5, p.y - s * 1.4, p.x, p.y - s * 0.4);
      ctx.bezierCurveTo(p.x + s * 0.5, p.y - s * 1.4, p.x + s * 1.4, p.y - s * 0.4, p.x, p.y + s);
      ctx.fill();
    } else if (p.type === 'ring') {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 8 + (1 - k) * 26, (8 + (1 - k) * 26) * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    } else { // poof
      ctx.fillStyle = p.color || 'rgba(160,160,160,0.9)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 5 * (1 - k) + 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const t of view.texts) {
    const k = 1 - t.age / t.life;
    ctx.globalAlpha = Math.min(1, k * 2);
    ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,30,30,0.75)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

// ---------------- main render ----------------
export function render(ctx, state, view, rox, dt) {
  view.t += dt;
  stepParticles(view, dt);
  const wx = weatherAt(state.seed, state.gameTime);
  // prefers-reduced-motion freezes decorative animation; feedback fx stay
  const ta = view.reduceMotion ? 0 : view.t;

  drawSky(ctx, wx, ta, state.level);
  drawGround(ctx, state.level);
  drawBackdrop(ctx, state.level, ta);
  drawGate(ctx);
  drawFountain(ctx, ta);

  // ladies queue (behind plants, at left)
  state.ladies.forEach((lady, i) => {
    const servable = lady.species === 'any'
      ? totalFlowers(state) >= lady.count
      : state.flowers[lady.species] >= lady.count;
    drawLady(ctx, lady, i, ta, view.hover?.kind === 'lady' && view.hover.idx === i, servable);
  });

  // plants + Roxanne, y-sorted for depth
  const plots = plotPositions(state.level);
  const drawables = state.gardens[state.level].plants.map((p, i) => ({
    y: plots[i].y, draw: () => drawPlant(ctx, p, plots[i], view, i),
  }));
  drawables.push({ y: rox.y, draw: () => drawRoxanne(ctx, rox.x, rox.y, rox) });
  drawables.sort((a, b) => a.y - b.y).forEach((d) => d.draw());

  // persistent focus/hover ring for targets without their own highlight
  if (view.hover && (view.hover.kind === 'fountain' || view.hover.kind === 'gate')) {
    const pos = view.hover.kind === 'fountain' ? fountainPos() : gatePos();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.ellipse(pos.x, pos.y + 14, 50, 20, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  if (wx.rain) drawRain(ctx, view.t);
  drawParticles(ctx, view);
}

// ---------------- sky & weather ----------------
function drawSky(ctx, wx, t, level) {
  const dayness = 0.35 + wx.sun * 0.65;
  const top = lerpColor([120, 175, 224], [70, 96, 128], 1 - dayness);
  const bot = lerpColor([190, 224, 245], [130, 150, 170], 1 - dayness);
  const g = ctx.createLinearGradient(0, 0, 0, 230);
  g.addColorStop(0, top); g.addColorStop(1, bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 230);

  if (wx.sun > 0.45) {
    // sun with soft rays
    const sx = 830, sy = 62;
    ctx.fillStyle = `rgba(255,230,120,${0.25 * wx.sun})`;
    ctx.beginPath(); ctx.arc(sx, sy, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,217,77,${0.7 * wx.sun})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.15;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * 34, sy + Math.sin(a) * 34);
      ctx.lineTo(sx + Math.cos(a) * 42, sy + Math.sin(a) * 42);
      ctx.stroke();
    }
  }
  // clouds — more/darker when sun is low
  const cloudiness = 1 - wx.sun;
  for (let i = 0; i < 4; i++) {
    const cx = ((t * (8 + i * 3) + i * 260) % (W + 220)) - 110;
    const cy = 40 + i * 28;
    const a = Math.min(0.9, 0.15 + cloudiness * 0.75);
    drawCloud(ctx, cx, cy, 1 + i * 0.18, wx.rain ? `rgba(110,118,130,${a})` : `rgba(255,255,255,${a})`);
  }
}

function drawCloud(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 16 * s, 0, Math.PI * 2);
  ctx.arc(x + 20 * s, y - 6 * s, 13 * s, 0, Math.PI * 2);
  ctx.arc(x + 40 * s, y, 15 * s, 0, Math.PI * 2);
  ctx.arc(x + 20 * s, y + 7 * s, 14 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawRain(ctx, t) {
  ctx.strokeStyle = 'rgba(140,180,220,0.5)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 70; i++) {
    const x = (i * 137 + t * 380) % W;
    const y = (i * 211 + t * 560) % H;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(60,80,110,0.10)';
  ctx.fillRect(0, 0, W, H);
}

function lerpColor(a, b, k) {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
}

// ---------------- grounds & backdrops per level ----------------
const GROUND = ['#9caf6e', '#8fb35e', '#93b06a', '#86ab5c'];
function drawGround(ctx, level) {
  ctx.fillStyle = GROUND[level];
  ctx.fillRect(0, 215, W, H - 215);
  // mowing stripes
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 6; i++) ctx.fillRect(0, 215 + i * 64, W, 32);
  // path from gate into the garden
  ctx.fillStyle = level === 0 ? '#c9bfa8' : '#cfc3a4';
  ctx.beginPath();
  ctx.moveTo(30, 320); ctx.quadraticCurveTo(150, 330, 200, 360);
  ctx.lineTo(200, 400); ctx.quadraticCurveTo(140, 370, 30, 364);
  ctx.closePath(); ctx.fill();
}

function drawBackdrop(ctx, level, t) {
  if (level === 0) { // courtyard: brick walls + planters
    ctx.fillStyle = '#b56a4f';
    ctx.fillRect(0, 150, W, 68);
    ctx.strokeStyle = 'rgba(120,55,38,0.55)'; ctx.lineWidth = 1.5;
    for (let r = 0; r < 4; r++) {
      const y = 150 + r * 17;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      for (let cIdx = 0; cIdx < 20; cIdx++) {
        const x = ((cIdx * 48) + (r % 2) * 24) % W;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 17); ctx.stroke();
      }
    }
    ctx.fillStyle = '#8a4a35';
    ctx.fillRect(0, 146, W, 6);
    drawPlanterBox(ctx, 300, 160, t); drawPlanterBox(ctx, 560, 160, t);
  } else if (level === 1) { // backyard: wooden fence + big tree + doghouse
    ctx.fillStyle = '#c8a165';
    for (let x = 0; x < W; x += 34) {
      ctx.fillRect(x + 2, 152, 26, 64);
      ctx.beginPath(); ctx.moveTo(x + 2, 152); ctx.lineTo(x + 15, 142); ctx.lineTo(x + 28, 152); ctx.fill();
    }
    ctx.fillStyle = '#b08a50';
    ctx.fillRect(0, 168, W, 7); ctx.fillRect(0, 196, W, 7);
    drawTree(ctx, 120, 214, 1.15, t);
    drawTree(ctx, 900, 210, 0.9, t);
  } else if (level === 2) { // church garden
    drawChapel(ctx, 430, 216);
    ctx.fillStyle = '#5d7a46'; // hedges
    for (let x = 0; x < W; x += 90) {
      if (Math.abs(x - 450) < 160) continue;
      ctx.beginPath(); ctx.roundRect(x, 178, 80, 40, 12); ctx.fill();
      ctx.fillStyle = x % 180 === 0 ? '#547040' : '#5d7a46';
    }
    drawTree(ctx, 70, 212, 0.85, t);
  } else { // grand community garden with sports in the background
    ctx.fillStyle = '#7fa653';
    ctx.fillRect(0, 150, W, 68); // far field
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
    ctx.strokeRect(340, 158, 300, 52); // pitch
    ctx.beginPath(); ctx.moveTo(490, 158); ctx.lineTo(490, 210); ctx.stroke();
    ctx.beginPath(); ctx.arc(490, 184, 14, 0, Math.PI * 2); ctx.stroke();
    drawGoal(ctx, 348, 168); drawGoal(ctx, 632, 168);
    drawPlayer(ctx, 430 + Math.sin(t * 0.9) * 60, 190, '#e0564d', t);
    drawPlayer(ctx, 520 + Math.cos(t * 0.7) * 55, 178, '#4d7de0', t + 2);
    drawPlayer(ctx, 480 + Math.sin(t * 1.2 + 1) * 40, 200, '#e0564d', t + 4);
    // the ball they chase
    const bx = 480 + Math.sin(t * 1.1) * 70;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, 207, 3.5, 0, Math.PI * 2); ctx.fill();
    drawTree(ctx, 60, 212, 0.9, t); drawTree(ctx, 905, 214, 1.0, t);
    drawBench(ctx, 210, 200); drawBench(ctx, 760, 200);
  }
}

function drawPlanterBox(ctx, x, y, t) {
  ctx.fillStyle = '#7a4a2b'; ctx.fillRect(x, y, 90, 20);
  for (let i = 0; i < 4; i++) {
    const fx = x + 12 + i * 22;
    ctx.strokeStyle = '#4c7a3d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx, y + 2); ctx.quadraticCurveTo(fx + Math.sin(t + i) * 2, y - 8, fx, y - 14); ctx.stroke();
    ctx.fillStyle = ['#e8564d', '#f2c744', '#d873c9', '#fff'][i];
    ctx.beginPath(); ctx.arc(fx, y - 16, 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTree(ctx, x, y, s, t) {
  ctx.fillStyle = '#6d4a2b';
  ctx.fillRect(x - 7 * s, y - 66 * s, 14 * s, 66 * s);
  const sway = Math.sin(t * 0.8 + x) * 2 * s;
  ctx.fillStyle = '#4f7a3a';
  ctx.beginPath();
  ctx.arc(x + sway, y - 88 * s, 34 * s, 0, Math.PI * 2);
  ctx.arc(x - 26 * s + sway, y - 68 * s, 26 * s, 0, Math.PI * 2);
  ctx.arc(x + 26 * s + sway, y - 68 * s, 26 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.arc(x - 10 * s + sway, y - 95 * s, 16 * s, 0, Math.PI * 2); ctx.fill();
}

function drawChapel(ctx, x, baseY) {
  ctx.fillStyle = '#e8e0d0';
  ctx.fillRect(x - 90, baseY - 90, 180, 90);
  ctx.beginPath(); ctx.moveTo(x - 96, baseY - 90); ctx.lineTo(x, baseY - 130); ctx.lineTo(x + 96, baseY - 90); ctx.closePath();
  ctx.fillStyle = '#a35a43'; ctx.fill();
  // tower + cross
  ctx.fillStyle = '#e8e0d0'; ctx.fillRect(x - 18, baseY - 168, 36, 80);
  ctx.beginPath(); ctx.moveTo(x - 22, baseY - 168); ctx.lineTo(x, baseY - 198); ctx.lineTo(x + 22, baseY - 168); ctx.closePath();
  ctx.fillStyle = '#a35a43'; ctx.fill();
  ctx.strokeStyle = '#8a7a55'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, baseY - 212); ctx.lineTo(x, baseY - 198); ctx.moveTo(x - 5, baseY - 207); ctx.lineTo(x + 5, baseY - 207); ctx.stroke();
  // rose window + door
  const g = ctx.createRadialGradient(x, baseY - 55, 2, x, baseY - 55, 14);
  g.addColorStop(0, '#f2c744'); g.addColorStop(0.5, '#c95f9e'); g.addColorStop(1, '#4d6fb0');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, baseY - 55, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6d4a2b';
  ctx.beginPath(); ctx.moveTo(x - 14, baseY); ctx.lineTo(x - 14, baseY - 26); ctx.arc(x, baseY - 26, 14, Math.PI, 0); ctx.lineTo(x + 14, baseY); ctx.closePath(); ctx.fill();
}

function drawGoal(ctx, x, y) {
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  ctx.strokeRect(x - 8, y, 16, 34);
}

function drawPlayer(ctx, x, y, shirt, t) {
  const run = Math.sin(t * 6);
  ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4 * run, y + 9); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 4 * run, y + 9); ctx.stroke();
  ctx.fillStyle = shirt;
  ctx.fillRect(x - 4, y - 12, 8, 12);
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(x, y - 16, 4.5, 0, Math.PI * 2); ctx.fill();
}

function drawBench(ctx, x, y) {
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(x - 26, y - 10, 52, 5);
  ctx.fillRect(x - 26, y - 22, 52, 5);
  ctx.fillRect(x - 24, y - 10, 4, 12); ctx.fillRect(x + 20, y - 10, 4, 12);
}

// ---------------- gate & fountain ----------------
function drawGate(ctx) {
  const { x, y } = gatePos();
  ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 34, y + 26); ctx.lineTo(x - 34, y - 44); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 34, y + 26); ctx.lineTo(x + 34, y - 44); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 38, y - 44); ctx.quadraticCurveTo(x, y - 72, x + 38, y - 44); ctx.stroke();
  ctx.lineWidth = 3;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath(); ctx.moveTo(x + i * 16, y + 24); ctx.lineTo(x + i * 16, y - 26 + Math.abs(i) * 6); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(x - 30, y - 2); ctx.lineTo(x + 30, y - 2); ctx.stroke();
  // climbing roses on the arch
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (i / 4) * Math.PI;
    const fx = x + Math.cos(a) * 37, fy = y - 44 + Math.sin(a) * -26;
    ctx.fillStyle = '#c94b6a';
    ctx.beginPath(); ctx.arc(fx, fy, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(60,40,20,0.85)';
  ctx.textAlign = 'center';
  ctx.fillText('GATE', x, y + 42);
  ctx.textAlign = 'left';
}

function drawFountain(ctx, t) {
  const { x, y } = fountainPos();
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath(); ctx.ellipse(x, y + 22, 44, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a8a49a';
  ctx.beginPath(); ctx.ellipse(x, y + 14, 42, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8d897f';
  ctx.beginPath(); ctx.ellipse(x, y + 10, 42, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6ec2e8';
  ctx.beginPath(); ctx.ellipse(x, y + 10, 35, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 3; i++) {
    const px = x - 22 + ((t * 30 + i * 25) % 48);
    ctx.beginPath(); ctx.ellipse(px, y + 9 + Math.sin(t * 3 + i) * 2, 5, 1.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  // center spout
  ctx.fillStyle = '#8d897f';
  ctx.fillRect(x - 4, y - 26, 8, 34);
  ctx.beginPath(); ctx.ellipse(x, y - 26, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(150,215,240,0.85)'; ctx.lineWidth = 2.5;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y - 26);
    ctx.quadraticCurveTo(x + i * 18, y - 40 + Math.sin(t * 6 + i) * 2, x + i * 24, y + 4);
    ctx.stroke();
  }
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(60,60,70,0.85)';
  ctx.textAlign = 'center';
  ctx.fillText('FOUNTAIN — refill', x, y + 46);
  ctx.textAlign = 'left';
}

// ---------------- plants ----------------
export function drawPlant(ctx, p, pos, view, idx) {
  const { x, y } = pos;
  const t = view.reduceMotion ? 0 : view.t;
  const stage = plantStage(p);
  const colors = FLOWER_COLORS[p.species];
  const thirsty = p.water < C.WATER_DROOP;
  const wilted = p.health < C.WILT_HEALTH;

  // soil mound — darker when watered
  const wet = Math.min(1, p.water / 100);
  ctx.fillStyle = lerpColor([150, 110, 75], [92, 62, 40], wet);
  ctx.beginPath(); ctx.ellipse(x, y, 26, 10, 0, 0, Math.PI * 2); ctx.fill();

  if (stage === 'dead') {
    ctx.strokeStyle = '#8a7a62'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - 2); ctx.lineTo(x - 3, y - 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 2, y - 10); ctx.lineTo(x + 5, y - 15); ctx.stroke();
    ctx.font = '11px "Trebuchet MS", sans-serif';
    ctx.fillStyle = 'rgba(60,40,20,0.8)';
    ctx.textAlign = 'center';
    ctx.fillText(`replant ${C.REPLANT_COST}c`, x, y + 22);
    ctx.textAlign = 'left';
    return;
  }

  const size = 0.35 + Math.min(p.growth, 1.35) * 0.85; // visual scale
  const droop = (thirsty ? 0.5 : 0) + (wilted ? 0.4 : 0);
  const sway = Math.sin(t * 1.6 + idx * 1.3) * 2 * (1 - droop);
  const stemH = 34 * size;
  const green = wilted ? '#9a8a4a' : thirsty ? '#7a9a4e' : '#4c8a3d';

  // stem (bends over when drooping)
  ctx.strokeStyle = green; ctx.lineWidth = 3 * Math.min(1.4, size + 0.3); ctx.lineCap = 'round';
  const topX = x + sway + droop * 13;
  const topY = y - stemH * (1 - droop * 0.35);
  ctx.beginPath();
  ctx.moveTo(x, y - 2);
  ctx.quadraticCurveTo(x + droop * 4, y - stemH * 0.6, topX, topY);
  ctx.stroke();
  // leaves
  ctx.fillStyle = green;
  leaf(ctx, x - 1, y - stemH * 0.35, -1, size, droop);
  leaf(ctx, x + 1, y - stemH * 0.55, 1, size, droop);

  if (stage === 'bloom' || stage === 'overgrown') {
    const heads = stage === 'overgrown' ? 3 : 1;
    for (let h = 0; h < heads; h++) {
      const hx = topX + (h === 0 ? 0 : (h === 1 ? -12 : 11)) * size;
      const hy = topY + (h === 0 ? 0 : 7);
      drawFlowerHead(ctx, hx, hy, p.species, (stage === 'overgrown' ? 1.2 : 1) * size, colors, t + h);
    }
    if (stage === 'overgrown') { // scraggly weeds signal "cut me!"
      ctx.strokeStyle = '#6d8a3d'; ctx.lineWidth = 1.6;
      for (let wI = 0; wI < 4; wI++) {
        const wxr = x - 18 + wI * 12;
        ctx.beginPath(); ctx.moveTo(wxr, y);
        ctx.quadraticCurveTo(wxr + 3, y - 10 - (wI % 2) * 5, wxr - 2 + Math.sin(t * 2 + wI) * 1.5, y - 16 - (wI % 2) * 6);
        ctx.stroke();
      }
    }
  } else if (stage === 'growing' && p.growth > 0.6) {
    // bud
    ctx.fillStyle = colors.center;
    ctx.beginPath(); ctx.ellipse(topX, topY, 4 * size, 5.5 * size, 0.2, 0, Math.PI * 2); ctx.fill();
  }

  // bugs crawling
  for (let b = 0; b < p.bugs; b++) {
    const a = t * 2.4 + b * 2.1;
    const bx = topX + Math.cos(a) * 10;
    const by = topY + 8 + Math.sin(a * 1.3) * 9;
    ctx.fillStyle = '#3a2e18';
    ctx.beginPath(); ctx.ellipse(bx, by, 3.2, 2.3, a, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9482e';
    ctx.beginPath(); ctx.ellipse(bx - Math.cos(a) * 1.5, by - Math.sin(a) * 1.2, 1.8, 1.5, a, 0, Math.PI * 2); ctx.fill();
  }

  // status badges above the plant
  let badgeY = topY - 20 - 6 * size;
  if (p.bugs > 0) { badge(ctx, x, badgeY, '#c9482e', 'bug', t); badgeY -= 20; }
  if (stage === 'bloom' || stage === 'overgrown') { badge(ctx, x, badgeY, stage === 'overgrown' ? '#e08a1e' : '#4c8a3d', 'cut', t); badgeY -= 20; }
  if (thirsty) badge(ctx, x, badgeY, '#3f8fc4', 'water', t);

  // hover ring
  if (view.hover?.kind === 'plant' && view.hover.idx === idx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.ellipse(x, y, 30, 12, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function leaf(ctx, x, y, dir, size, droop) {
  ctx.beginPath();
  ctx.ellipse(x + dir * 7 * size, y + droop * 4, 7 * size, 3 * size, dir * (0.5 + droop * 0.5), 0, Math.PI * 2);
  ctx.fill();
}

function badge(ctx, x, y, color, kind, t) {
  const pulse = 1 + Math.sin(t * 5) * 0.08;
  ctx.save();
  ctx.translate(x, y); ctx.scale(pulse, pulse);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.stroke();
  if (kind === 'water') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.bezierCurveTo(4.5, 0, 4, 4, 0, 4.5);
    ctx.bezierCurveTo(-4, 4, -4.5, 0, 0, -5);
    ctx.fill();
  } else if (kind === 'cut') {
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(4, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(-4, 4); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(-4.5, 3, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-3, 4.6, 1.8, 0, Math.PI * 2); ctx.fill();
  } else { // bug
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, 0.5, 3.4, 4.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.2;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * 3, -1); ctx.lineTo(s * 6, -3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 3, 2); ctx.lineTo(s * 6, 4); ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawFlowerHead(ctx, x, y, species, size, colors, t) {
  const wobble = Math.sin(t * 1.8) * 0.05;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(wobble); ctx.scale(size, size);
  if (species === 'daisy') {
    ctx.fillStyle = colors.petal;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath(); ctx.ellipse(Math.cos(a) * 7, Math.sin(a) * 7, 5.5, 2.6, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = colors.center;
    ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
  } else if (species === 'tulip') {
    ctx.fillStyle = colors.petal;
    ctx.beginPath();
    ctx.moveTo(-7, 2);
    ctx.quadraticCurveTo(-8, -9, -3, -9);
    ctx.lineTo(-2, -4); ctx.lineTo(0, -10); ctx.lineTo(2, -4); ctx.lineTo(3, -9);
    ctx.quadraticCurveTo(8, -9, 7, 2);
    ctx.quadraticCurveTo(4, 7, 0, 7);
    ctx.quadraticCurveTo(-4, 7, -7, 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = colors.center;
    ctx.beginPath(); ctx.ellipse(0, 2, 3, 4, 0, 0, Math.PI * 2); ctx.fill();
  } else if (species === 'rose') {
    for (let r = 9; r > 1.5; r -= 2.2) {
      ctx.fillStyle = r % 4.4 < 2.2 ? colors.petal : colors.center;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 5.5, 0.4, 2.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 3, 2.6, 4.6); ctx.stroke();
  } else { // sunflower
    ctx.fillStyle = colors.petal;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath(); ctx.ellipse(Math.cos(a) * 9, Math.sin(a) * 9, 6.5, 2.4, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = colors.center;
    ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 3, Math.sin(a) * 3, 1, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------- old ladies ----------------
const LADY_DRESSES = ['#9a6bb0', '#c46a8a', '#6a8ac4', '#7aa86a', '#c49a5a', '#b06b6b'];
export function drawLady(ctx, lady, i, t, hovered, servable = true) {
  const { x, y } = ladyPos(i);
  const sway = Math.sin(t * 1.5 + i * 2) * 1.2;
  ctx.save();
  ctx.translate(x, y + sway * 0.3);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath(); ctx.ellipse(0, 2, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
  // dress
  ctx.fillStyle = LADY_DRESSES[lady.face % LADY_DRESSES.length];
  ctx.beginPath();
  ctx.moveTo(-6, -36); ctx.quadraticCurveTo(-13, -12, -10, -1);
  ctx.lineTo(10, -1); ctx.quadraticCurveTo(13, -12, 6, -36);
  ctx.closePath(); ctx.fill();
  // polka dots
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  for (let d = 0; d < 5; d++) {
    ctx.beginPath(); ctx.arc(-6 + (d * 7) % 13, -8 - d * 6, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  // cane for some
  if (lady.face % 2 === 0) {
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, -22); ctx.lineTo(15, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(11, -22, 3, Math.PI * 1.2, Math.PI * 2.2); ctx.stroke();
  }
  // head
  ctx.fillStyle = '#e8c4a4';
  ctx.beginPath(); ctx.arc(0, -43, 8.5, 0, Math.PI * 2); ctx.fill();
  // gray bun
  ctx.fillStyle = '#cfcfd4';
  ctx.beginPath(); ctx.arc(0, -49, 7, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -53, 4, 0, Math.PI * 2); ctx.fill();
  // glasses
  ctx.strokeStyle = '#5a5a66'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(-3.2, -43.5, 2.6, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(3.2, -43.5, 2.6, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-0.7, -43.5); ctx.lineTo(0.7, -43.5); ctx.stroke();
  // smile + cheeks
  ctx.fillStyle = 'rgba(240,110,110,0.4)';
  ctx.beginPath(); ctx.arc(-4.5, -40.5, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(4.5, -40.5, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8c5a4e'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, -40.5, 3, 0.3, Math.PI - 0.3); ctx.stroke();

  // patience ring — thickness pulses when nearly out, so it's not color-only
  const k = Math.max(0, lady.patience / lady.patienceMax);
  ctx.strokeStyle = k > 0.5 ? '#69b05e' : k > 0.25 ? '#e0a23a' : '#d05045';
  ctx.lineWidth = k > 0.25 ? 3 : 3.5 + Math.sin(t * 8) * 1.5;
  ctx.beginPath(); ctx.arc(0, -43, 13, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();

  // order bubble — green tint when the basket can fill it, red when it can't
  const specific = lady.species !== 'any';
  const bw = 46, bx = 20, by = -66, bh = specific ? 37 : 26;
  ctx.fillStyle = hovered ? '#fff8e0' : servable ? 'rgba(232,248,224,0.96)' : 'rgba(250,228,228,0.94)';
  ctx.strokeStyle = servable ? 'rgba(90,140,60,0.55)' : 'rgba(170,80,70,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bx + 4, by + 20); ctx.lineTo(bx - 5, by + 30); ctx.lineTo(bx + 12, by + 26); ctx.closePath(); ctx.fill();
  if (lady.species === 'any') {
    drawFlowerHead(ctx, bx + 12, by + 13, 'daisy', 0.6, FLOWER_COLORS.daisy, t);
  } else {
    drawFlowerHead(ctx, bx + 12, by + 13, lady.species, 0.6, FLOWER_COLORS[lady.species], t);
  }
  ctx.fillStyle = '#3a2e20';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.fillText(`×${lady.count}`, bx + 24, by + 18);
  if (specific) {
    // show what a picky order is worth so serving becomes a priority decision
    ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#8a6a30';
    ctx.fillText(`≈${SPECIES[lady.species].flowerValue * lady.count}c`, bx + 8, by + 31);
  }
  ctx.restore();
}
