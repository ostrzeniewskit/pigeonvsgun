// Powtórka decydującej akcji: ostatnie sekundy nagrywane u każdego gracza, potem odtwarzane oczami gołębia i strzelca.
import * as THREE from 'three';
import { clamp, lerp, damp, dirOf, wrapAngle, strHash } from './util.js';
import { Human, armory } from './human.js';

const BEFORE = 3, AFTER = 1.1, SLOW = .35, KEEP = BEFORE + AFTER + .6;
export class Replay {
  constructor({ scene, renderer, city, birds, blobs, weather, pellets, drops, feathers, play, eye, cull }) {
    Object.assign(this, { scene, renderer, city, birds, blobs, weather, pellets, drops, feathers, play, eye, cull }); this.cam = new THREE.PerspectiveCamera(72, 1, .05, 950); this.cam.rotation.order = 'YXZ'; this.gun = armory(); this.gun.scale.setScalar(.62); this.gun.visible = false; this.cam.add(this.gun); scene.add(this.cam);
    const pool = (n, m) => Array.from({ length: n }, () => { const q = new THREE.Mesh(m.geometry, m.material); q.visible = false; scene.add(q); return q; }); this.shots = pool(18, pellets[0].m); this.falls = pool(10, drops[0].m); this.reset();
  }
  reset() { this.stop(); this.ring = []; this.fx = []; this.key = this.clip = null; }
  /** Zapis jednej klatki, najwyżej 30 razy na sekundę: przy odtwarzaniu i tak wygładza się ruch między nimi. */
  record(t, actors) {
    const R = this.ring, last = R[R.length - 1]; if (last && t - last.t < .03) return; if (last && t < last.t) R.length = 0;
    R.push({ t, b: this.birds.snap(), men: actors.filter(a => a.role === 's').map(a => ({ id: a.id, name: a.name, x: a.x, y: a.y, z: a.z, yaw: a.yaw, pitch: a.pitch, speed: a.speed || 0, w: a.w, dirt: a.dirt, dead: a.dead, cr: a.cr, eye: a.eye, dark: a.dark })), gs: actors.filter(a => a.role === 'g' && !a.dead).map(a => ({ id: a.id, name: a.name, x: a.x, y: a.y, z: a.z, yaw: a.face, pitch: a.ground ? 0 : a.pitch })),
      p: this.pellets.map((q, i) => q.on ? [i, q.m.position.clone(), q.m.quaternion.clone()] : 0).filter(Boolean), d: this.drops.map((q, i) => q.on ? [i, q.m.position.clone()] : 0).filter(Boolean) });
    while (R.length && R[0].t < t - KEEP) { const f = R.shift(); if (!this.clip?.frames.includes(f) && !this.on?.frames.includes(f)) this.birds.recycle(f.b); } while (this.fx.length && this.fx[0].t < t - KEEP) this.fx.shift();
    const k = this.key; if (k && t > k.t + AFTER) { this.key = null; const from = Math.max(R[0].t, k.t - BEFORE); this.clip = { ...k, from, to: k.t + AFTER, frames: R.filter(f => f.t >= from - .05), fx: this.fx.filter(f => f.t >= from) }; }
  }
  log(kind, args, t) { if (!this.on) this.fx.push({ t, kind, args }); }
  mark(t, g, s) { this.key = { t, g, s }; }
  start() {
    const c = this.clip; if (!c || c.frames.length < 8) return false; this.clip = null; this.on = c; this.t = c.from; this.i = this.e = 0; this.men = new Map(); this.feathers.clear(); this.pose = null;
    for (const f of c.frames) for (const m of f.men) if (!this.men.has(m.id)) { const h = new Human(strHash(m.id + m.name)); h.group.visible = false; this.scene.add(h.group); this.men.set(m.id, h); } return true;
  }
  stop() { if (this.men) for (const h of this.men.values()) { this.scene.remove(h.group); h.group.traverse(o => o.geometry?.dispose()); } this.men = null; this.on = null; if (this.shots) for (const m of [...this.shots, ...this.falls]) m.visible = false; if (this.gun) this.gun.visible = false; }
  names() { const c = this.on, f = c.frames; const n = (k, id) => f.map(q => q[k].find(a => a.id === id)).find(Boolean)?.name || ''; return [n('gs', c.g), n('men', c.s)]; }
  /** Rysuje oba widoki; zwraca false po końcu nagrania. */
  draw(dt, hide) {
    const c = this.on, F = c.frames; this.t += dt * (this.t > c.t - .45 && this.t < c.t + .3 ? SLOW : 1); if (this.t >= c.to) { this.stop(); return false; }
    const t = this.t; while (this.i < F.length - 2 && F[this.i + 1].t <= t) this.i++; const A = F[this.i], B = F[this.i + 1], k = clamp((t - A.t) / Math.max(.001, B.t - A.t), 0, 1);
    while (this.e < c.fx.length && c.fx[this.e].t <= t) { const { kind, args } = c.fx[this.e++]; if (kind === 'f') this.feathers.burst(...args); else this.play(...args); }
    const mix = (key, id) => { const a = A[key].find(q => q.id === id), b = B[key].find(q => q.id === id) || a; if (!a) return null; const far = Math.hypot(a.x - b.x, a.z - b.z) > 4 ? 0 : k; return { ...a, x: lerp(a.x, b.x, far), y: lerp(a.y, b.y, far), z: lerp(a.z, b.z, far), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k, pitch: lerp(a.pitch, b.pitch, k) }; };
    const men = A.men.map(m => mix('men', m.id)), S = men.find(m => m.id === c.s), G = mix('gs', c.g), step = dt * (this.t > c.t - .45 && this.t < c.t + .3 ? SLOW : 1);
    // gołąb: kamera za ptakiem; po trafieniu zostaje tam, gdzie był
    if (G) { const P = this.pose ||= { yaw: G.yaw, pitch: G.pitch }; P.yaw += wrapAngle(G.yaw - P.yaw) * (1 - Math.exp(-7 * step)); P.pitch = damp(P.pitch, G.pitch, 7, step); Object.assign(P, { x: G.x, y: G.y, z: G.z }); }
    const live = this.birds.snap(); this.birds.show(A.b, B.b, k); const P = this.pose || S, put = (pool, a, b) => pool.forEach((m, i) => { const q = a[i], r = q && b.find(z => z[0] === q[0]); m.visible = !!q; if (q) { m.position.copy(q[1]); if (r) m.position.lerp(r[1], k); if (q[2]) m.quaternion.copy(q[2]); } }); put(this.shots, A.p, B.p); put(this.falls, A.d, B.d);
    this.blobs.begin(); for (const [x, y, z] of this.birds.spots()) this.blobs.add(x, y, z, .42, P); for (const m of men) { this.men.get(m.id)?.update(m, step); if (!m.dead) this.blobs.add(m.x, m.y, m.z, .75, P); } this.blobs.end(); hide();
    const R = this.renderer, size = R.getSize(new THREE.Vector2()), tall = size.x < size.y, W = tall ? size.x : size.x / 2, H = tall ? size.y / 2 : size.y, cam = this.cam; cam.aspect = W / H; R.setScissorTest(true);
    const view = (x, y, self) => { for (const [id, h] of this.men) h.group.visible = men.some(m => m.id === id) && id !== self; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); this.cull(cam); this.weather.torches(men, men.find(m => m.id === self), cam.position); this.weather.frame(cam.position, t); R.setViewport(x, y, W, H); R.setScissor(x, y, W, H); R.render(this.scene, cam); };
    if (P) { const pitch = clamp(P.pitch * .6 - .14, -1.2, .8), d = dirOf(P.yaw, pitch), h = { x: P.x, y: P.y + .75, z: P.z }, b = { x: -d.x, y: -d.y + .12, z: -d.z }, L = Math.max(.7, this.city.ray(h, b, 3.4, .25) - .25); cam.position.set(h.x + b.x * L, h.y + b.y * L, h.z + b.z * L); cam.position.y = Math.max(cam.position.y, this.city.H(cam.position.x, cam.position.z, cam.position.y) + .25); cam.rotation.set(pitch - .04, P.yaw, 0); this.gun.visible = false; view(0, tall ? H : 0, ''); }
    if (S) { cam.position.set(S.x, S.y + (S.dead ? .4 : S.eye || this.eye), S.z); cam.rotation.set(S.pitch, S.yaw, S.dead ? .9 : 0); this.gun.visible = !S.dead; this.gun.pick(S.w || 0); this.gun.position.set(.12, -.14, -.27); view(tall ? 0 : W, 0, S.id); this.gun.visible = false; }
    R.setScissorTest(false); R.setViewport(0, 0, size.x, size.y); for (const h of this.men.values()) h.group.visible = false; for (const m of [...this.shots, ...this.falls]) m.visible = false; this.birds.show(live, live, 0); this.birds.recycle(live); return true;
  }
}
