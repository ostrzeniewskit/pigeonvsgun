// Dźwięki syntetyzowane w locie, bez plików.
let ctx, out, noise, rainG, raining = 0;
export const tap = { fn: null }; // podsłuch dla powtórki
export function rain(v) { raining = v ? .05 : 0; if (rainG) rainG.gain.setTargetAtTime(raining, ctx.currentTime, .6); }
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
  try {
    ctx = new A(); out = ctx.createGain(); out.gain.value = .7; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; n.loop = true; f.type = 'lowpass'; f.frequency.value = 240; g.gain.value = .05; n.connect(f).connect(g).connect(out); n.start(); // szum miasta
    const rn = ctx.createBufferSource(), rf = ctx.createBiquadFilter(); rainG = ctx.createGain(); rn.buffer = noise; rn.loop = true; rf.type = 'bandpass'; rf.frequency.value = 900; rf.Q.value = .35; rainG.gain.value = raining; rn.connect(rf).connect(rainG).connect(out); rn.start(0, .7); wingBuf = wingLoop();
  } catch { ctx = null; }
}
export function mute(v) { if (out) out.gain.value = v ? 0 : .7; }
let ear = [];
export function listener(p, yaw) { // ustawia tylko to, co się zmieniło
  if (!ctx) return; const L = ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw), now = [p.x, p.y, p.z, fx, fz], far = (i, d) => !(Math.abs(now[i] - ear[i]) < d); if (![0, 1, 2].some(i => far(i, .04)) && !far(3, .01) && !far(4, .01)) return;
  if (L.positionX) { if (!ear.length) { L.forwardY.value = L.upX.value = L.upZ.value = 0; L.upY.value = 1; } L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = fx; L.forwardZ.value = fz; }
  else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fx, 0, fz, 0, 1, 0); } ear = now;
}
function bus(pos, vol, ref = 6) { const g = ctx.createGain(); if (cap) { cap.vol = vol; cap.ref = ref; vol = 1; } g.gain.value = vol; if (pos) { const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); g.connect(p).connect(out); } else g.connect(out); return g; }
function hiss(to, t, dur, freq, q, vol, type = 'bandpass') { const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); n.connect(f).connect(g).connect(to); n.start(t, Math.random()); n.stop(t + dur + .02); }
function tone(to, t, dur, f0, f1, vol, type = 'sine') { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.03, dur / 4)); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + .02); }
// Skrzydła lecących gołębi: kilka zapętlonych głosów, które idą za najbliższymi ptakami. list: [{ id, x, y, z, vol, rate }], posortowane od najbliższego.
const VOICES = 8; let wingBuf; export const voices = [];
function wingLoop() { // cztery machnięcia, każde trochę inne
  const n = Math.round(ctx.sampleRate * .25), b = ctx.createBuffer(1, n * 4, ctx.sampleRate), d = b.getChannelData(0); let lo = 0, hi = 0;
  for (let i = 0; i < d.length; i++) { const u = i % n / n, w = i / n | 0, e = Math.min(1, u / .06) * Math.exp(-u * 9) + .35 * Math.max(0, Math.sin((u - .42) / .3 * Math.PI)) * (u > .42 && u < .72 ? 1 : 0), r = Math.random() * 2 - 1; lo += (r - lo) * .16; hi += (lo - hi) * .025; d[i] = (lo - hi) * e * (.85 + .15 * Math.sin(w * 2.1)) * 2.6; }
  return b;
}
let wingT = 0;
export function wings(list) { // 25 razy na sekundę wystarczy, głośność i tak zmienia się płynnie
  if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime; if (t - wingT < .04) return; wingT = t;
  if (!voices.length) { if (!list.length) return; wingBuf ||= wingLoop(); for (let i = 0; i < VOICES; i++) { const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createPanner(); s.buffer = wingBuf; s.loop = true; g.gain.value = 0; p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 6; p.rolloffFactor = 1.3; s.connect(g).connect(p).connect(out); s.start(0, i * .13); voices.push({ s, g, p, id: null, free: 0 }); } }
  const want = list.slice(0, VOICES), ids = new Set(want.map(q => q.id)); for (const v of voices) if (v.id !== null && !ids.has(v.id)) { v.id = null; v.free = t + .15; v.g.gain.setTargetAtTime(0, t, .04); }
  for (const q of want) {
    let v = voices.find(k => k.id === q.id); const fresh = !v; if (fresh) { v = voices.find(k => k.id === null && k.free <= t); if (!v) continue; v.id = q.id; }
    if (v.p.positionX) { v.p.positionX.value = q.x; v.p.positionY.value = q.y; v.p.positionZ.value = q.z; } else v.p.setPosition(q.x, q.y, q.z); v.s.playbackRate.value = q.rate; v.g.gain.setTargetAtTime(q.vol * 1.2, t, fresh ? .05 : .08);
  }
}
/* Dźwięki zdarzeń są liczone raz, w menu, i potem tylko odtwarzane: strzał w chmarę to 3 węzły dźwięku zamiast kilkunastu lub kilkudziesięciu.
   Nazwa: [długość w s, ile wersji]. Dopóki nagranie nie jest gotowe, dźwięk powstaje na żywo. */
const BAKE = { shot: [.3, 3], rapid: [.2, 3], reload: [.42, 1], coo: [1.15, 1], flap: [.15, 3], peck: [.12, 1], ouch: [.3, 1], hit: [.35, 1], bad: [.36, 1], poof: [.36, 4], boom: [.5, 3], drop: [.18, 1], splat: [.2, 3], swarm: [1.15, 2], reveal: [.8, 1], yuck: [1.3, 3], munch: [.7, 1], win: [.75, 1] }, baked = {}; let cap = null;
export async function bake() {
  const O = window.OfflineAudioContext; if (!O) return; const R = 44100, live = [ctx, out, noise], hush = new AudioBuffer({ length: R * 2, sampleRate: R }), d = hush.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const jobs = [];
  try { for (const name in BAKE) for (let v = 0; v < BAKE[name][1]; v++) { const o = new O(1, Math.ceil(BAKE[name][0] * R), R), q = cap = {}; ctx = o; out = o.destination; noise = hush; synth(name, null, 0); jobs.push(o.startRendering().then(buf => { (baked[name] ||= []).push({ buf, vol: q.vol, ref: q.ref }); })); } } finally { [ctx, out, noise] = live; cap = null; }
  await Promise.all(jobs).catch(() => { });
}
export function play(name, pos) {
  tap.fn?.(name, pos && { x: pos.x, y: pos.y, z: pos.z });
  if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime, L = baked[name]; if (!L) return synth(name, pos, t);
  const q = L[Math.random() * L.length | 0], n = ctx.createBufferSource(); n.buffer = q.buf; n.connect(bus(pos, q.vol, q.ref)); n.start(t);
}
function synth(name, pos, t) {
  if (name === 'shot') { const b = bus(pos, .9, 14); hiss(b, t, .16, 1900, .7, 1); hiss(b, t, .05, 500, .6, 1.2, 'lowpass'); tone(b, t, .09, 210, 60, .7, 'triangle'); }
  else if (name === 'rapid') { const b = bus(pos, .7, 14); hiss(b, t, .08, 2600, .8, 1); hiss(b, t, .03, 700, .6, 1, 'lowpass'); tone(b, t, .05, 320, 110, .5, 'triangle'); }
  else if (name === 'reload') { const b = bus(pos, .5); hiss(b, t, .04, 3200, 3, .8); tone(b, t + .02, .05, 900, 500, .25, 'square'); hiss(b, t + .28, .05, 2400, 3, 1); }
  else if (name === 'coo') { const b = bus(pos, .6, 7); for (const [d, l, a, c] of [[0, .22, 300, 340], [.28, .5, 340, 270], [.85, .2, 290, 320]]) { tone(b, t + d, l, a, c, .5); tone(b, t + d, l, a * 1.01, c * 1.03, .3, 'triangle'); } }
  else if (name === 'flap') { const b = bus(pos, .3, 4); hiss(b, t, .09, 700, .8, .8); }
  else if (name === 'peck') { const b = bus(pos, .9, 8); tone(b, t, .06, 1300, 400, .6, 'square'); hiss(b, t, .05, 2600, 1, .7); }
  else if (name === 'ouch') { const b = bus(pos, .8, 10); tone(b, t, .22, 260, 150, .6, 'sawtooth'); }
  else if (name === 'hit') { const b = bus(null, .5); tone(b, t, .1, 880, 1320, .5); tone(b, t + .09, .2, 1320, 1760, .4); }
  else if (name === 'bad') { const b = bus(null, .5); tone(b, t, .3, 240, 120, .5, 'square'); }
  else if (name === 'poof') { const b = bus(pos, .8, 10); hiss(b, t, .3, 900, .5, .9); }
  else if (name === 'boom') { const b = bus(pos, 1.2, 24); hiss(b, t, .45, 700, .4, 1.4, 'lowpass'); hiss(b, t, .1, 2400, .5, .9); tone(b, t, .22, 130, 38, 1, 'triangle'); }
  else if (name === 'drop') { const b = bus(pos, .5, 6); tone(b, t, .12, 420, 190, .5, 'triangle'); }
  else if (name === 'splat') { const b = bus(pos, .9, 8); hiss(b, t, .14, 520, 1.2, 1.1, 'lowpass'); tone(b, t, .1, 170, 70, .6); }
  else if (name === 'swarm') { const b = bus(pos, 1, 16); for (let i = 0; i < 14; i++) hiss(b, t + i * .07 + Math.random() * .04, .08, 500 + Math.random() * 500, .8, .9); tone(b, t, .5, 300, 420, .4, 'triangle'); }
  else if (name === 'reveal') { const b = bus(null, .5); tone(b, t, .5, 520, 1040, .4); tone(b, t + .12, .6, 780, 1560, .25); }
  else if (name === 'yuck') { // „bleee… tfu!”: głos z piły przez dwa formanty i splunięcie
    const b = bus(pos, 1.3, 12), k = .9 + Math.random() * .25, o = ctx.createOscillator(), lfo = ctx.createOscillator(), dep = ctx.createGain(), env = ctx.createGain(); o.type = 'sawtooth'; const f = o.frequency; f.setValueAtTime(150 * k, t); f.linearRampToValueAtTime(215 * k, t + .16); f.linearRampToValueAtTime(105 * k, t + .85); lfo.frequency.value = 17; dep.gain.value = 13; lfo.connect(dep).connect(f);
    env.gain.setValueAtTime(.0001, t); env.gain.linearRampToValueAtTime(1, t + .07); env.gain.setValueAtTime(1, t + .55); env.gain.exponentialRampToValueAtTime(.001, t + .9); env.connect(b);
    for (const [g, q, pts] of [[1.5, 6, [380, 640, 520]], [1.1, 9, [900, 1850, 1250]], [.4, 10, [2300, 2600, 2300]]]) { const bp = ctx.createBiquadFilter(), a = ctx.createGain(); bp.type = 'bandpass'; bp.Q.value = q; a.gain.value = g; bp.frequency.setValueAtTime(pts[0], t); bp.frequency.linearRampToValueAtTime(pts[1], t + .2); bp.frequency.linearRampToValueAtTime(pts[2], t + .85); o.connect(bp).connect(a).connect(env); }
    o.start(t); lfo.start(t); o.stop(t + .95); lfo.stop(t + .95); hiss(b, t + 1.02, .05, 3800, 1.2, .9); hiss(b, t + 1.07, .16, 1300, .8, .8);
  }
  else if (name === 'munch') { const b = bus(pos, .9, 6); for (let i = 0; i < 4; i++) { hiss(b, t + i * .17, .07, 1500 + i % 2 * 700, 1, .8); hiss(b, t + i * .17 + .04, .06, 500, .8, .8, 'lowpass'); } }
  else if (name === 'win') { const b = bus(null, .4); [523, 659, 784, 1046].forEach((f, i) => tone(b, t + i * .13, .28, f, f, .5, 'triangle')); }
}

/* Muzyka z budki z kebabem: własna melodia w skali hidżaz, rytm 9/8 (2+2+2+3), saz, darbuka i obój. Liczona raz, przed grą. */
const SR = 22050, BEAT = .175, BARS = ['7 - 8 7 5 4 5 7 -', '7 5 4 5 4 1 4 - 5', '4 - 5 4 1 0 1 4 1', '0 - 1 0 -2 0 0 - -', '12 - 10 8 10 8 7 - 8', '10 8 7 8 7 5 7 5 4', '5 - 7 5 4 1 4 5 4', '1 4 1 0 -2 1 0 - -'].map(b => b.split(' ')); let tune = null, song = null;
export function compose() {
  if (tune) return tune; const step = Math.round(BEAT * SR), N = step * 9 * BARS.length * 2, out = new Float32Array(N); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1, add = (i, v) => { out[(i % N + N) % N] += v; };
  const pluck = (at, f, len, vol) => { // struna Karplusa-Stronga, po dwie lekko rozstrojone; ułamek próbki trzyma strój
    for (const cents of [0, 7]) {
      const P = SR / (f * 2 ** (cents / 1200)) - .48, n = Math.floor(P), c = P - n, L = Math.round(len * SR), y = new Float32Array(L + n + 3); let lp = 0; for (let i = 0; i < n + 3; i++) { lp += (rnd() - lp) * .6; y[i] = lp; }
      for (let i = n + 3; i < y.length; i++) { const a = y[i - n] * (1 - c) + y[i - n - 1] * c, b = y[i - n - 1] * (1 - c) + y[i - n - 2] * c; y[i] = .997 * (.52 * a + .48 * b); add(at + i - n - 3, y[i] * vol * Math.min(1, (y.length - i) / 600)); }
    }
  };
  const reed = (at, f, len, vol) => { const L = Math.round(len * SR); let ph = 0; for (let i = 0; i < L; i++) { const s = i / SR; ph += f * (1 + .008 * Math.sin(s * 36) * Math.min(1, s * 5)) / SR; const x = ph * 6.28318, e = Math.min(1, i / 500, (L - i) / 700); add(at + i, vol * e * (Math.sin(x) * .5 + Math.sin(x * 2) * .42 + Math.sin(x * 3) * .3 + Math.sin(x * 4) * .16 + Math.sin(x * 5) * .1)); } };
  const drum = (at, low, vol) => { const L = low ? 4400 : 1500; let ph = 0; for (let i = 0; i < L; i++) { const s = i / SR; ph += (low ? 78 + 70 * Math.exp(-s * 40) : 420) / SR; add(at + i, vol * (low ? Math.sin(ph * 6.28318) * Math.exp(-s * 16) : (rnd() * .7 + Math.sin(ph * 6.28318) * .5) * Math.exp(-s * 75))); } };
  const hz = k => 293.66 * 2 ** (k / 12);
  for (let turn = 0; turn < 2; turn++) BARS.forEach((bar, b) => {
    const o = (turn * BARS.length + b) * 9; bar.forEach((n, i) => { if (n === '-') return; let len = 1; while (bar[i + len] === '-') len++; const at = (o + i) * step, f = hz(+n); pluck(at, f, len * BEAT + .22, .3); if (len > 1) for (let k = 1; k < len * 2; k++) pluck(at + k * step / 2 | 0, f, .16, .13); if (turn) reed(at, f, len * BEAT * .96, .11); });
    for (const i of [0, 2, 4, 6]) pluck((o + i) * step, hz(i === 4 && b % 4 === 1 ? -14 : -12), .5, .2); for (const [i, low, v] of [[0, 1, .75], [2, 0, .3], [3, 0, .16], [4, 1, .5], [6, 0, .34], [7, 0, .16], [8, 0, .3], [8.5, 0, .18]]) drum((o + i) * step | 0, low, v);
  });
  let pk = 0; for (const v of out) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < N; i++) out[i] *= .9 / pk; return tune = out;
}
/** Muzyka w punkcie pos, słyszalna do około 45 m; null wycisza. */
export function music(pos) {
  if (!ctx || ctx.state !== 'running') return; if (!song) { if (!pos && !tune) return; const d = compose(), b = ctx.createBuffer(1, d.length, SR), s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createPanner(); b.copyToChannel(d, 0); s.buffer = b; s.loop = true; g.gain.value = 0; p.panningModel = 'equalpower'; p.distanceModel = 'linear'; p.refDistance = 4; p.maxDistance = 45; p.rolloffFactor = 1; s.connect(g).connect(p).connect(out); s.start(); song = { g, p, on: false }; }
  if (pos && (song.x !== pos.x || song.z !== pos.z)) { song.x = pos.x; song.z = pos.z; if (song.p.positionX) { song.p.positionX.value = pos.x; song.p.positionY.value = 1.8; song.p.positionZ.value = pos.z; } else song.p.setPosition(pos.x, 1.8, pos.z); }
  if (song.on !== !!pos) { song.on = !!pos; song.g.gain.setTargetAtTime(pos ? .38 : 0, ctx.currentTime, pos ? .4 : .25); }
}
