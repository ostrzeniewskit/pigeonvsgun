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
export function listener(p, yaw) {
  if (!ctx) return; const L = ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
}
function bus(pos, vol, ref = 6) { const g = ctx.createGain(); g.gain.value = vol; if (pos) { const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); g.connect(p).connect(out); } else g.connect(out); return g; }
function hiss(to, t, dur, freq, q, vol, type = 'bandpass') { const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); n.connect(f).connect(g).connect(to); n.start(t, Math.random()); n.stop(t + dur + .02); }
function tone(to, t, dur, f0, f1, vol, type = 'sine') { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.03, dur / 4)); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + .02); }
// Skrzydła lecących gołębi: kilka zapętlonych głosów, które idą za najbliższymi ptakami. list: [{ id, x, y, z, vol, rate }], posortowane od najbliższego.
const VOICES = 8; let wingBuf; export const voices = [];
function wingLoop() { // cztery machnięcia, każde trochę inne
  const n = Math.round(ctx.sampleRate * .25), b = ctx.createBuffer(1, n * 4, ctx.sampleRate), d = b.getChannelData(0); let lo = 0, hi = 0;
  for (let i = 0; i < d.length; i++) { const u = i % n / n, w = i / n | 0, e = Math.min(1, u / .06) * Math.exp(-u * 9) + .35 * Math.max(0, Math.sin((u - .42) / .3 * Math.PI)) * (u > .42 && u < .72 ? 1 : 0), r = Math.random() * 2 - 1; lo += (r - lo) * .16; hi += (lo - hi) * .025; d[i] = (lo - hi) * e * (.85 + .15 * Math.sin(w * 2.1)) * 2.6; }
  return b;
}
export function wings(list) {
  if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime;
  if (!voices.length) { if (!list.length) return; wingBuf ||= wingLoop(); for (let i = 0; i < VOICES; i++) { const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createPanner(); s.buffer = wingBuf; s.loop = true; g.gain.value = 0; p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 6; p.rolloffFactor = 1.3; s.connect(g).connect(p).connect(out); s.start(0, i * .13); voices.push({ s, g, p, id: null, free: 0 }); } }
  const want = list.slice(0, VOICES), ids = new Set(want.map(q => q.id)); for (const v of voices) if (v.id !== null && !ids.has(v.id)) { v.id = null; v.free = t + .15; v.g.gain.setTargetAtTime(0, t, .04); }
  for (const q of want) {
    let v = voices.find(k => k.id === q.id); const fresh = !v; if (fresh) { v = voices.find(k => k.id === null && k.free <= t); if (!v) continue; v.id = q.id; }
    if (v.p.positionX) { v.p.positionX.value = q.x; v.p.positionY.value = q.y; v.p.positionZ.value = q.z; } else v.p.setPosition(q.x, q.y, q.z); v.s.playbackRate.value = q.rate; v.g.gain.setTargetAtTime(q.vol * 1.2, t, fresh ? .05 : .08);
  }
}
export function play(name, pos) {
  tap.fn?.(name, pos && { x: pos.x, y: pos.y, z: pos.z });
  if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime;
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
  else if (name === 'win') { const b = bus(null, .4); [523, 659, 784, 1046].forEach((f, i) => tone(b, t + i * .13, .28, f, f, .5, 'triangle')); }
}
