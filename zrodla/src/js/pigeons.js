// Stada botów (deterministyczne: ta sama chwila = ta sama pozycja u każdego) i wspólny renderer gołębi.
import * as THREE from 'three';
import { rng, hash, smooth, clamp, lerp, yawOf, wrapAngle } from './util.js';
import { LIMIT } from './city.js';

export const SCATTER = 7, RESPAWN = 25;

export class Bots {
  constructor(city, seed = 11) {
    this.city = city; this.flocks = []; this.bots = []; this.dead = new Map(); this.scares = [];
    const r = rng(seed), sizes = [9, 8, 7, 7, 6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    sizes.forEach((n, f) => { this.flocks.push(this.route(r, n)); for (let k = 0; k < n; k++) this.bots.push({ id: this.bots.length, f, k }); });
  }
  spot(r) { // miejsce, na którym stado może usiąść
    for (; ;) { const p = r.pick(this.city.perches); if (Math.abs(p.x) < LIMIT - 12 && Math.abs(p.z) < LIMIT - 12 && (!p.roof || r() < .55)) { const a = r() * 6.283, d = r() * Math.max(0, p.r - 1.2), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; return { x, z, y: this.city.H(x, z), r: Math.max(.8, Math.min(p.r, 2.6)) }; } }
  }
  leg(a, b, bulge, speed) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 3), nx = -dz / d, nz = dx / d, xs = [], need = [], ys = [];
    for (let k = 0; k <= n; k++) { const u = k / n, s = Math.sin(Math.PI * u) * bulge, x = a.x + dx * u + nx * s, z = a.z + dz * u + nz * s; xs.push([x, z]); need.push(k === 0 ? a.y : k === n ? b.y : this.city.maxH(x, z, k < 2 || k > n - 2 ? .8 : 2.6) + Math.min(3.4, Math.min(k, n - k) * 1.1)); }
    const ds = d / n, slope = 1.25;
    for (let k = 0; k <= n; k++) { let y = 0; for (let j = 0; j <= n; j++) y = Math.max(y, need[j] - slope * Math.abs(k - j) * ds); ys.push(y); }
    const bad = Math.max(ys[0] - a.y, ys[n] - b.y); ys[0] = a.y; ys[n] = b.y;
    for (let p = 0; p < 2; p++) for (let k = 1; k < n; k++) ys[k] = Math.max(ys[k], (ys[k - 1] + ys[k + 1]) / 2);
    const arch = Math.min(9, d * .07); for (let k = 1; k < n; k++) ys[k] += arch * Math.sin(Math.PI * k / n);
    return { xs, ys, n, bad, dur: d / speed + 1.5 };
  }
  route(r, size) {
    const stops = [this.spot(r)], legs = [], count = r.int(5, 7), speed = r.range(9, 11.5);
    for (let s = 0; s < count; s++) {
      const a = stops[s]; let best = null;
      for (let t = 0; t < 60; t++) {
        const b = s === count - 1 ? stops[0] : this.spot(r), d = Math.hypot(b.x - a.x, b.z - a.z);
        if (s < count - 1 && (d < 30 || d > 190)) continue; if (d < 1) break;
        const l = this.leg(a, b, r.range(-.3, .3) * d, speed); if (!best || l.bad < best.l.bad) best = { l, b }; if (l.bad < 1) break;
      }
      if (!best) { const b = { ...a, x: a.x + 6 }; b.y = this.city.H(b.x, b.z); best = { l: this.leg(a, b, 0, speed), b }; }
      legs.push(best.l); if (s < count - 1) stops.push(best.b);
    }
    let T = 0; const seg = stops.map((p, s) => { const wait = r.range(9, 30), o = { t0: T, wait, stop: p, next: stops[(s + 1) % stops.length], leg: legs[s] }; T += wait + legs[s].dur; return o; });
    return { seg, T, phase: r() * T, size, spread: size > 1 ? 1 : 0 };
  }
  /** Poza ptaka numer k ze stada f w chwili t. Liczona dla każdego ptaka w każdej klatce, więc bez tworzenia obiektów. */
  pose(f, k, t, out = {}) {
    const F = this.flocks[f], n0 = F.seg.length; let u = (t + F.phase) % F.T, cyc = Math.floor((t + F.phase) / F.T), s = n0 - 1; while (F.seg[s].t0 > u) s--;
    const S = F.seg[s], id = f * 97 + k * 13, ang = k * 2.399 + f, rad = Math.sqrt(k / Math.max(1, F.size)), lag = hash(id, 3) * 1.1; u -= S.t0 + lag * F.spread;
    const ax = S.stop.x + Math.cos(ang + s) * rad * S.stop.r, az = S.stop.z + Math.sin(ang + s) * rad * S.stop.r;
    if (u < S.wait) { // na ziemi: spacerek i dziobanie
      const step = 2.4 + hash(id, 9) * 1.6, q = Math.max(0, u) / step + hash(id, 5), n = Math.floor(q), fr = (q - n) * step, W = Math.min(1.1, S.stop.r * .5) * 2;
      const A = pick(id, n, s, cyc), B = pick(id, n + 1, s, cyc), P = pick(id, n - 1, s, cyc), Ax = (hash(id, A) - .5) * W, Az = (hash(id, A + 1) - .5) * W, dx = (hash(id, B) - .5) * W - Ax, dz = (hash(id, B + 1) - .5) * W - Az;
      const edge = Math.min(1, Math.max(0, u) / 1.5, (S.wait - u) / 1.5), w = clamp(fr / 1.3, 0, 1);
      out.x = ax + (Ax + dx * w) * edge; out.z = az + (Az + dz * w) * edge; out.y = this.city.H(out.x, out.z);
      const mv = dx * dx + dz * dz > .0025, y1 = mv ? yawOf(dx, dz) : hash(id, n) * 6.28, y0 = yawOf(Ax - (hash(id, P) - .5) * W, Az - (hash(id, P + 1) - .5) * W);
      out.yaw = y0 + wrapAngle(y1 - y0) * smooth(fr * 4); out.pitch = out.roll = 0; out.mode = mv && w < 1 ? 1 : 0; out.peck = !out.mode && hash(id, n + 77) < .7 ? Math.max(0, Math.sin(fr * 9)) : 0;
    } else {
      const L = S.leg, v = clamp((u - S.wait) / (L.dur - lag * F.spread), 0, 1), e = lerp(v, smooth(v), .35), s1 = (s + 1) % n0, mid = Math.sin(Math.PI * v);
      along(L, e, PA); along(L, Math.min(1, e + .02), PB); along(L, Math.max(0, e - .02), PC);
      const bx = Math.cos(ang + s1) * rad * S.next.r, bz = Math.sin(ang + s1) * rad * S.next.r;
      const ox = lerp(ax - S.stop.x, bx, v) + Math.cos(ang + t * .5) * rad * 2.4 * mid, oz = lerp(az - S.stop.z, bz, v) + Math.sin(ang + t * .43) * rad * 2.4 * mid;
      out.x = PA.x + ox; out.z = PA.z + oz; out.y = Math.max(PA.y + (hash(id, 8) * 1.8 + Math.sin(t * 1.3 + id) * .3) * mid, this.city.H(out.x, out.z) + .05);
      const dx = PB.x - PC.x, dz = PB.z - PC.z, y1 = yawOf(PB.x - PA.x, PB.z - PA.z), y0 = yawOf(PA.x - PC.x, PA.z - PC.z); out.yaw = yawOf(dx, dz);
      const climb = (PB.y - PC.y) / (Math.sqrt(dx * dx + dz * dz) + .01); out.pitch = clamp(Math.atan(climb) * .6, -.6, .6); out.roll = e > .03 && e < .97 ? clamp(wrapAngle(y1 - y0) * 6, -.5, .5) : 0;
      out.mode = v < .12 || v > .93 || climb > .08 || hash(id, Math.floor(t / 1.7)) < .55 ? 2 : 3; out.peck = 0;
    }
    return out;
  }
  /** Poza bota z uwzględnieniem spłoszenia; null, gdy nie żyje. */
  bot(i, t, out) {
    const d = this.dead.get(i); if (d !== undefined) { if (t < d + RESPAWN && t >= d - 1) return null; this.dead.delete(i); }
    const b = this.bots[i]; this.pose(b.f, b.k, t, out);
    for (const s of this.scares) {
      const u = (t - s.t - hash(i, 41) * .35) / SCATTER; if (u <= 0 || u >= 1) continue;
      const dx = out.x - s.x, dz = out.z - s.z; if (dx * dx + dz * dz > 1156) continue;
      const w = Math.sin(Math.PI * Math.pow(u, .7)), a = Math.atan2(dz, dx) + (hash(i, 7) - .5) * 1.6; out.x += Math.cos(a) * 13 * w; out.z += Math.sin(a) * 13 * w; out.y = Math.max(out.y + (5 + hash(i, 6) * 6) * w, this.city.H(out.x, out.z) + .4 * w);
      if (out.mode < 2) { out.yaw = yawOf(Math.cos(a), Math.sin(a)) + (u > .5 ? Math.PI : 0); out.mode = u > .04 && u < .97 ? 2 : 0; out.peck = 0; }
      break;
    }
    return out;
  }
  scare(x, z, t) { this.scares = this.scares.filter(s => t - s.t < SCATTER + 1); if (this.scares.length < 12) this.scares.push({ x, z, t }); }
  kill(i, t) { this.dead.set(i, t); }
  nearestFlock(p, t) { let best = 0, bd = 1e9; const o = {}; this.flocks.forEach((F, f) => { if (F.size < 2) return; this.pose(f, 0, t, o); const d = Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z); if (d < bd) { bd = d; best = f; } }); return best; }
}

const PA = { x: 0, y: 0, z: 0 }, PB = { x: 0, y: 0, z: 0 }, PC = { x: 0, y: 0, z: 0 };
const pick = (id, i, s, cyc) => { while (hash(id, i * 3 + s) < .3) i--; return i * 31 + cyc * 7 + s; }; // numer punktu spaceru
function along(L, q, o) { const i = Math.min(L.n - 1, Math.floor(q * L.n)), h = q * L.n - i, a = L.xs[i], b = L.xs[i + 1]; o.x = lerp(a[0], b[0], h); o.y = lerp(L.ys[i], L.ys[i + 1], h); o.z = lerp(a[1], b[1], h); }

/* ---------- wygląd ---------- */
function paint(list) { // [geometria, kolor lub funkcja(x,y,z)] -> jedna geometria z kolorami
  const P = [], N = [], C = [], c = new THREE.Color();
  for (let [g, k] of list) { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); c.set(typeof k === 'function' ? k(p.getX(i), p.getY(i), p.getZ(i)) : k); C.push(c.r, c.g, c.b); } }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return o;
}
const ball = (x, y, z, sx, sy, sz, w = 10, h = 8) => new THREE.SphereGeometry(1, w, h).scale(sx, sy, sz).translate(x, y, z);
export function wingGeometry() { // skrzydło w stronę +X, dwa ciemne paski jak u gołębia skalnego
  const pts = [[0, -.13, .17], [.2, -.17, .17], [.4, -.13, .15], [.56, -.02, .11], [.66, .1, .07]], P = [], C = [], c = new THREE.Color();
  const S = 8, at = (i, j) => { const [x, z, w] = pts[i], q = j / S; return [x, .03 * Math.sin(x * 3), z + q * (w * 1.9)]; };
  for (let i = 0; i < 4; i++) for (let j = 0; j < S; j++) { const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1), k = i === 3 ? '#4a4e58' : j === S - 3 || j === S - 1 ? '#3b3f49' : '#c3c8d2'; c.set(k); for (const v of [a, d, b, b, d, e]) { P.push(...v); C.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return g;
}
export function mirrored(g) { g.scale(-1, 1, 1); g.computeVertexNormals(); return g; }
/** Prosty gołąb do oglądania z daleka: te same barwy, kilkanaście razy mniej trójkątów. */
function farParts() {
  const body = paint([[ball(0, 0, 0, .135, .13, .25, 6, 4), (x, y, z) => z < -.12 ? '#7d7f98' : z > .12 ? '#e6e8ee' : '#a9afbd'], [new THREE.PlaneGeometry(.24, .24).rotateX(-Math.PI / 2).translate(0, .035, .34), '#5c616e'], [ball(0, .13, -.21, .07, .13, .08, 5, 4), (x, y) => y > .16 ? '#5b6b85' : '#4a6a72']]);
  const wing = () => { const P = [], C = [], c = new THREE.Color(), q = [[0, .17, 0], [.4, .15, .012], [.66, .07, .028]], z0 = [-.13, -.13, .1]; const quad = (i, a, b, k) => { const v = (j, u) => [q[j][0], q[j][2], z0[j] + q[j][1] * 1.9 * u]; c.set(k); for (const p of [v(i, a), v(i, b), v(i + 1, a), v(i + 1, a), v(i, b), v(i + 1, b)]) { P.push(...p); C.push(c.r, c.g, c.b); } }; quad(0, 0, .6, '#c3c8d2'); quad(0, .6, 1, '#6b7079'); quad(1, 0, 1, '#565a64'); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return g; };
  return { body, wing: wing(), wingL: mirrored(wing()) };
}
function parts() {
  const tail = new THREE.BoxGeometry(.17, .025, .24).translate(0, .02, .34); { const p = tail.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > .3) p.setX(i, p.getX(i) * 1.5); }
  const body = paint([[ball(0, 0, 0, .135, .13, .25, 12, 9), (x, y, z) => z < -.12 ? '#7d7f98' : z > .16 ? '#e6e8ee' : '#a9afbd'], [tail, (x, y, z) => z > .4 ? '#2f323b' : '#8d94a4']]);
  const head = paint([[ball(0, .05, -.03, .078, .13, .085), (x, y) => y > .1 ? '#5c6f8a' : y > .02 ? '#2f7a63' : '#7a4a86'], [ball(0, .185, -.06, .068, .066, .078), '#5b6b85'], [new THREE.ConeGeometry(.02, .09, 5).rotateX(-Math.PI / 2 - .25).translate(0, .172, -.165), '#3a3634'], [ball(0, .192, -.137, .022, .014, .018, 6, 4), '#f4f0ea'], [ball(.06, .2, -.085, .016, .019, .019, 6, 5), '#f08a24'], [ball(-.06, .2, -.085, .016, .019, .019, 6, 5), '#f08a24'], [ball(.071, .2, -.088, .009, .01, .01, 5, 4), '#111111'], [ball(-.071, .2, -.088, .009, .01, .01, 5, 4), '#111111']]);
  const L = x => [[new THREE.CylinderGeometry(.013, .013, .15, 4).translate(x, -.17, .02), '#e0604f'], [new THREE.BoxGeometry(.06, .012, .11).translate(x, -.24, -.01), '#e0604f']];
  return { body, head, legs: paint([...L(.055), ...L(-.055)]), wing: wingGeometry(), wingL: mirrored(wingGeometry()) };
}
const TINT = ['#ffffff', '#ffffff', '#e8ecf6', '#c9cfdd', '#9096a6', '#fff4e6', '#d9b9a0', '#f7f7ff', '#70747f'];
export const SIZE = 1.25; // trochę większe niż w naturze, żeby dało się je trafić

const F = 13, T0 = 6.283185307 * 64; // T0: pełna liczba machnięć, żeby czas mieścił się dokładnie w Float32
/** Stan wszystkich gołębi (S) i rysowanie: do karty trafiają tylko ptaki przed kamerą, z bliska dokładne, z daleka proste. */
export class PigeonRenderer {
  constructor(max = 240) {
    const g = parts(), f = farParts(), m = new THREE.MeshLambertMaterial({ vertexColors: true }), w = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.group = new THREE.Group(); this.max = max; const mk = (geo, mat, tinted = true) => { const i = new THREE.InstancedMesh(geo, mat, max); i.frustumCulled = false; i.castShadow = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (tinted) { i.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); i.instanceColor.setUsage(THREE.DynamicDrawUsage); } this.group.add(i); return i; };
    this.body = mk(g.body, m); this.head = mk(g.head, m); this.legs = mk(g.legs, m.clone(), false); this.wl = mk(g.wingL, w); this.wr = mk(g.wing, w); this.near = [this.body, this.head, this.wl, this.wr];
    this.farBody = mk(f.body, w); this.farL = mk(f.wingL, w); this.farR = mk(f.wing, w); this.away = [this.farBody, this.farL, this.farR]; this.all = [...this.near, this.legs, ...this.away];
    this.color = new Float32Array(max * 3); this.vis = new Uint8Array(max); this.fold = new Float32Array(max).fill(1); this.beat = new Float32Array(max); this.tuck = new Float32Array(max); this.S = new Float32Array(max * F); this.stats = { near: 0, far: 0, skip: 0 }; this.free = [];
    this.R = new THREE.Matrix4(); this.M = new THREE.Matrix4(); this.X = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); for (let i = 0; i < max; i++) this.tint(i, i);
  }
  tint(i, seed, gold = false) { (gold ? new THREE.Color().setRGB(2.1, 1.15, .16) : new THREE.Color(TINT[Math.floor(hash(seed, 2) * TINT.length)])).toArray(this.color, i * 3); }
  hide(i) { this.vis[i] = 0; }
  /** Kopia wszystkiego, co widać: do powtórki. Zużyte kopie wracają przez recycle(). */
  snap() { for (let i = 0, o = 0; i < this.max; i++, o += F) { this.S[o] = this.vis[i]; this.S[o + 10] = this.fold[i]; this.S[o + 11] = this.beat[i]; this.S[o + 12] = this.tuck[i]; } const c = this.free.pop() || new Float32Array(this.S.length); c.set(this.S); return c; }
  recycle(c) { if (this.free.length < 8) this.free.push(c); }
  /** Ustawia ptaki między dwiema kopiami. */
  show(A, B, k) {
    const S = this.S; for (let i = 0, o = 0; i < this.max; i++, o += F) {
      if (!A[o]) { this.vis[i] = 0; continue; } const dx = A[o + 1] - B[o + 1], dy = A[o + 2] - B[o + 2], dz = A[o + 3] - B[o + 3], w = B[o] && dx * dx + dy * dy + dz * dz < 9 ? k : 0;
      this.vis[i] = 1; for (let j = 1; j < F; j++) S[o + j] = j === 7 ? A[o + 7] : j > 3 && j < 7 ? A[o + j] + wrapAngle(B[o + j] - A[o + j]) * w : A[o + j] + (B[o + j] - A[o + j]) * w;
      this.fold[i] = S[o + 10]; this.beat[i] = S[o + 11]; this.tuck[i] = S[o + 12];
    }
  }
  *spots() { for (let i = 0, o = 0; i < this.max; i++, o += F) if (this.vis[i]) yield [this.S[o + 1], this.S[o + 2], this.S[o + 3]]; }
  set(i, p, t, dt) {
    const S = this.S, o = i * F, fly = p.mode >= 2, soft = Math.min(1, dt * 7); this.vis[i] = 1; S[o + 1] = p.x; S[o + 2] = p.y; S[o + 3] = p.z; S[o + 4] = p.yaw; S[o + 5] = p.pitch; S[o + 6] = p.roll; S[o + 7] = p.mode; S[o + 8] = p.peck || 0; S[o + 9] = t % T0;
    this.fold[i] += ((fly ? 0 : 1) - this.fold[i]) * Math.min(1, dt * 9); this.tuck[i] += ((p.mode === 4 ? 1 : 0) - this.tuck[i]) * soft; this.beat[i] += ((p.mode === 2 ? 1 : 0) - this.beat[i]) * soft;
  }
  /** Przygotowuje rysowanie dla kamery: wide = w goglach, odrzuca tylko to, co z tyłu; far = dalej nic nie widać (mgła). */
  flush(cam, { wide = false, far = Infinity, lod = 1 } = {}) {
    cam.updateWorldMatrix(true, false); const E = cam.matrixWorld.elements, zl = Math.sqrt(E[8] * E[8] + E[9] * E[9] + E[10] * E[10]), ex = E[12], ey = E[13], ez = E[14], fx = -E[8] / zl, fy = -E[9] / zl, fz = -E[10] / zl;
    const tan = Math.tan(cam.fov * Math.PI / 360), cone = wide ? .2 : 1 / Math.sqrt(1 + tan * tan * (1 + cam.aspect * cam.aspect)), sharp = (wide ? 20 : 26 * .7265 / tan) * lod, { R, M, X, S, e, color } = this; let n = 0, m = 0, l = 0, skip = 0;
    for (let i = 0, o = 0; i < this.max; i++, o += F) {
      if (!this.vis[i]) continue; const x = S[o + 1], y = S[o + 2], z = S[o + 3], dx = x - ex, dy = y + .3 - ey, dz = z - ez, D = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const deep = dx * fx + dy * fy + dz * fz; if (deep > far || deep < cone * D - 1.2) { skip++; continue; }
      const mode = S[o + 7], peck = S[o + 8], t = S[o + 9], fly = mode >= 2, f = this.fold[i], tk = this.tuck[i] * (1 - f), flap = fly ? lerp(.12, Math.sin(t * 25 + hash(i, 1) * 6.28), this.beat[i]) : .12; // machanie płynnie przechodzi w szybowanie
      e.set(S[o + 5], S[o + 4], S[o + 6]); R.makeRotationFromEuler(e); R.scale(X0.setScalar(SIZE)); R.setPosition(x, y + .3 - (fly ? flap * .05 : 0), z);
      const near = D < sharp, k = near ? n++ : m++, c = i * 3;
      if (near) {
        R.toArray(this.body.instanceMatrix.array, k * 16); const bob = mode === 1 ? Math.sin(t * 16 + i) * .035 : 0;
        X.makeRotationX(fly ? -.75 : -peck * 1.9); X.setPosition(0, .06 - peck * .07, -.17 - bob - peck * .06 - (fly ? .05 : 0)); M.multiplyMatrices(R, X).toArray(this.head.instanceMatrix.array, k * 16);
        if (f > .5) { X.makeRotationX(mode === 1 ? Math.sin(t * 16 + i) * .25 : 0); M.multiplyMatrices(R, X).toArray(this.legs.instanceMatrix.array, l++ * 16); }
      } else R.toArray(this.farBody.instanceMatrix.array, k * 16);
      for (let s = 1; s > -2; s -= 2) { // złożone skrzydło przylega do boku
        const up = lerp(flap * .95 + .1, -1.35, f) - tk * .12, sweep = lerp(0, -.35, f) - tk * .8, len = lerp(1, .38, f) * (1 - tk * .2); e2.set(0, sweep * s, up * s, 'YZX'); X.makeRotationFromEuler(e2); X.scale(X0.set(len, 1, lerp(1, 1.05, f))); X.setPosition(.09 * s, .07, lerp(-.03, -.02, f));
        M.multiplyMatrices(R, X).toArray((near ? s > 0 ? this.wr : this.wl : s > 0 ? this.farR : this.farL).instanceMatrix.array, k * 16);
      }
      const set = near ? this.near : this.away; for (let q = 0; q < set.length; q++) { const a = set[q].instanceColor.array; a[k * 3] = color[c]; a[k * 3 + 1] = color[c + 1]; a[k * 3 + 2] = color[c + 2]; }
    }
    this.stats.near = n; this.stats.far = m; this.stats.skip = skip;
    for (const k of this.all) { const c = k === this.legs ? l : this.away.includes(k) ? m : n; k.count = c; k.visible = c > 0; if (!c) continue; k.instanceMatrix.clearUpdateRanges(); k.instanceMatrix.addUpdateRange(0, c * 16); k.instanceMatrix.needsUpdate = true; if (k.instanceColor) { k.instanceColor.clearUpdateRanges(); k.instanceColor.addUpdateRange(0, c * 3); k.instanceColor.needsUpdate = true; } }
  }
}
const X0 = new THREE.Vector3(), e2 = new THREE.Euler();
