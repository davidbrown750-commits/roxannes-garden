// Synthesized sound effects — no audio files, everything is WebAudio.
const MUTE_KEY = 'roxannes-garden-muted';
let ctx = null;
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* storage blocked */ }

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setMuted(m) {
  muted = m;
  try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* storage blocked */ }
}
export function isMuted() { return muted; }

function env(node, t0, a, peak, d) {
  node.gain.setValueAtTime(0, t0);
  node.gain.linearRampToValueAtTime(peak, t0 + a);
  node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function tone(freq, { type = 'sine', dur = 0.15, vol = 0.2, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const a = ac();
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  env(g, t0, 0.01, vol, dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise({ dur = 0.3, vol = 0.15, freq = 1200, q = 1, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const a = ac();
  const t0 = a.currentTime + delay;
  const len = Math.ceil(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t0);
  if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(60, freq + slide), t0 + dur);
  const g = a.createGain();
  env(g, t0, 0.02, vol, dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  water() { noise({ dur: 0.45, vol: 0.22, freq: 900, q: 0.8, slide: -500 }); tone(320, { dur: 0.2, vol: 0.05, slide: -80 }); },
  refill() { noise({ dur: 0.5, vol: 0.2, freq: 600, q: 1, slide: 700 }); tone(240, { dur: 0.35, vol: 0.08, slide: 180 }); },
  snip() { noise({ dur: 0.06, vol: 0.25, freq: 3200, q: 3 }); noise({ dur: 0.06, vol: 0.22, freq: 2600, q: 3, delay: 0.09 }); },
  bloom() { [523, 659, 784].forEach((f, i) => tone(f, { dur: 0.25, vol: 0.12, delay: i * 0.07 })); },
  coin() { tone(880, { type: 'square', dur: 0.08, vol: 0.08 }); tone(1318, { type: 'square', dur: 0.18, vol: 0.08, delay: 0.08 }); },
  heart() { tone(660, { dur: 0.18, vol: 0.1 }); tone(990, { dur: 0.24, vol: 0.1, delay: 0.1 }); },
  spray() { noise({ dur: 0.28, vol: 0.25, freq: 4500, q: 0.6, slide: -1500 }); },
  bug() { tone(180, { type: 'sawtooth', dur: 0.3, vol: 0.07, slide: 60 }); tone(185, { type: 'sawtooth', dur: 0.3, vol: 0.07, slide: -40, delay: 0.05 }); },
  sad() { tone(392, { dur: 0.22, vol: 0.1, slide: -60 }); tone(311, { dur: 0.3, vol: 0.1, slide: -50, delay: 0.18 }); },
  died() { tone(220, { type: 'triangle', dur: 0.4, vol: 0.12, slide: -120 }); },
  error() { tone(160, { type: 'square', dur: 0.12, vol: 0.07 }); },
  unlock() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, { dur: 0.22, vol: 0.11, delay: i * 0.09 })); },
  upgrade() { [440, 554, 659].forEach((f, i) => tone(f, { dur: 0.2, vol: 0.1, delay: i * 0.08 })); },
  rain() { noise({ dur: 1.2, vol: 0.05, freq: 2000, q: 0.4 }); },
  click() { tone(700, { type: 'triangle', dur: 0.05, vol: 0.06 }); },
};
