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
  /** Poza ptaka numer k ze stada f w chwili t. */
  pose(f, k, t, out = {}) {
    const F = this.flocks[f]; let u = (t + F.phase) % F.T, cyc = Math.floor((t + F.phase) / F.T), s = F.seg.length - 1; while (F.seg[s].t0 > u) s--;
    const S = F.seg[s], id = f * 97 + k * 13, ang = k * 2.399 + f, rad = Math.sqrt(k / Math.max(1, F.size)), lag = hash(id, 3) * 1.1; u -= S.t0 + lag * F.spread;
    const land = (stop, sd) => ({ x: stop.x + Math.cos(ang + sd) * rad * stop.r, z: stop.z + Math.sin(ang + sd) * rad * stop.r });
    if (u < S.wait) { // na ziemi: spacerek i dziobanie
      const base = land(S.stop, s), step = 2.4 + hash(id, 9) * 1.6, q = Math.max(0, u) / step + hash(id, 5), n = Math.floor(q), fr = (q - n) * step;
      const pt = i => { while (hash(id, i * 3 + s) < .3) i--; const g = i * 31 + cyc * 7 + s, w = Math.min(1.1, S.stop.r * .5); return [(hash(id, g) - .5) * 2 * w, (hash(id, g + 1) - .5) * 2 * w]; };
      const A = pt(n), B = pt(n + 1);
      const edge = Math.min(1, Math.max(0, u) / 1.5, (S.wait - u) / 1.5), w = clamp(fr / 1.3, 0, 1);
      out.x = base.x + lerp(A[0], B[0], w) * edge; out.z = base.z + lerp(A[1], B[1], w) * edge; out.y = this.city.H(out.x, out.z);
      const P = pt(n - 1), mv = Math.hypot(B[0] - A[0], B[1] - A[1]) > .05, y1 = mv ? yawOf(B[0] - A[0], B[1] - A[1]) : hash(id, n) * 6.28, y0 = yawOf(A[0] - P[0], A[1] - P[1]);
      out.yaw = y0 + wrapAngle(y1 - y0) * smooth(fr * 4); out.pitch = out.roll = 0; out.mode = mv && w < 1 ? 1 : 0; out.peck = !out.mode && hash(id, n + 77) < .7 ? Math.max(0, Math.sin(fr * 9)) : 0;
    } else {
      const L = S.leg, v = clamp((u - S.wait) / (L.dur - lag * F.spread), 0, 1), e = lerp(v, smooth(v), .35), at = q => { const i = Math.min(L.n - 1, Math.floor(q * L.n)), h = q * L.n - i, a = L.xs[i], b = L.xs[i + 1]; return [lerp(a[0], b[0], h), lerp(L.ys[i], L.ys[i + 1], h), lerp(a[1], b[1], h)]; };
      const p = at(e), q = at(Math.min(1, e + .02)), g = at(Math.max(0, e - .02)), a = land(S.stop, s), b = land(S.next, (s + 1) % F.seg.length), mid = Math.sin(Math.PI * v);
      const ox = lerp(a.x - S.stop.x, b.x - S.next.x, v) + Math.cos(ang + t * .5) * rad * 2.4 * mid, oz = lerp(a.z - S.stop.z, b.z - S.next.z, v) + Math.sin(ang + t * .43) * rad * 2.4 * mid;
      out.x = p[0] + ox; out.z = p[2] + oz; out.y = Math.max(p[1] + (hash(id, 8) * 1.8 + Math.sin(t * 1.3 + id) * .3) * mid, this.city.H(out.x, out.z) + .05);
      const dx = q[0] - g[0], dz = q[2] - g[2], y1 = yawOf(q[0] - p[0], q[2] - p[2]), y0 = yawOf(p[0] - g[0], p[2] - g[2]); out.yaw = yawOf(dx, dz);
      const climb = (q[1] - g[1]) / (Math.hypot(dx, dz) + .01); out.pitch = clamp(Math.atan(climb) * .6, -.6, .6); out.roll = e > .03 && e < .97 ? clamp(wrapAngle(y1 - y0) * 6, -.5, .5) : 0;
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
      const dx = out.x - s.x, dz = out.z - s.z, D = Math.hypot(dx, dz); if (D > 34) continue;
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
function parts() {
  const tail = new THREE.BoxGeometry(.17, .025, .24).translate(0, .02, .34); { const p = tail.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > .3) p.setX(i, p.getX(i) * 1.5); }
  const body = paint([[ball(0, 0, 0, .135, .13, .25, 12, 9), (x, y, z) => z < -.12 ? '#7d7f98' : z > .16 ? '#e6e8ee' : '#a9afbd'], [tail, (x, y, z) => z > .4 ? '#2f323b' : '#8d94a4']]);
  const head = paint([[ball(0, .05, -.03, .078, .13, .085), (x, y) => y > .1 ? '#5c6f8a' : y > .02 ? '#2f7a63' : '#7a4a86'], [ball(0, .185, -.06, .068, .066, .078), '#5b6b85'], [new THREE.ConeGeometry(.02, .09, 5).rotateX(-Math.PI / 2 - .25).translate(0, .172, -.165), '#3a3634'], [ball(0, .192, -.137, .022, .014, .018, 6, 4), '#f4f0ea'], [ball(.06, .2, -.085, .016, .019, .019, 6, 5), '#f08a24'], [ball(-.06, .2, -.085, .016, .019, .019, 6, 5), '#f08a24'], [ball(.071, .2, -.088, .009, .01, .01, 5, 4), '#111111'], [ball(-.071, .2, -.088, .009, .01, .01, 5, 4), '#111111']]);
  const L = x => [[new THREE.CylinderGeometry(.013, .013, .15, 4).translate(x, -.17, .02), '#e0604f'], [new THREE.BoxGeometry(.06, .012, .11).translate(x, -.24, -.01), '#e0604f']];
  return { body, head, legs: paint([...L(.055), ...L(-.055)]), wing: wingGeometry(), wingL: mirrored(wingGeometry()) };
}
const TINT = ['#ffffff', '#ffffff', '#e8ecf6', '#c9cfdd', '#9096a6', '#fff4e6', '#d9b9a0', '#f7f7ff', '#70747f'];
export const SIZE = 1.25; // trochę większe niż w naturze, żeby dało się je trafić

export class PigeonRenderer {
  constructor(max = 240) {
    const g = parts(), m = new THREE.MeshLambertMaterial({ vertexColors: true }), w = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.group = new THREE.Group(); this.max = max; const mk = (geo, mat) => { const i = new THREE.InstancedMesh(geo, mat, max); i.frustumCulled = false; i.castShadow = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(i); return i; };
    this.body = mk(g.body, m); this.head = mk(g.head, m); this.legs = mk(g.legs, m); this.wl = mk(g.wingL, w); this.wr = mk(g.wing, w); this.all = [this.body, this.head, this.legs, this.wl, this.wr];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < max; i++) { this.all.forEach(k => k.setMatrixAt(i, zero)); this.tint(i, i); }
    this.zero = zero; this.R = new THREE.Matrix4(); this.M = new THREE.Matrix4(); this.X = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.fold = new Float32Array(max).fill(1); this.vis = new Uint8Array(max); this.beat = new Float32Array(max); this.tuck = new Float32Array(max); this.S = new Float32Array(max * F);
  }
  tint(i, seed) { const c = new THREE.Color(TINT[Math.floor(hash(seed, 2) * TINT.length)]); for (const k of this.all) if (k !== this.legs) k.setColorAt(i, c); }
  hide(i) { if (!this.vis[i]) return; this.vis[i] = 0; this.all.forEach(k => k.setMatrixAt(i, this.zero)); }
  /** Kopia wszystkiego, co widać: do powtórki. */
  snap() { for (let i = 0, o = 0; i < this.max; i++, o += F) { this.S[o] = this.vis[i]; this.S[o + 10] = this.fold[i]; this.S[o + 11] = this.beat[i]; this.S[o + 12] = this.tuck[i]; } return this.S.slice(); }
  /** Ustawia ptaki między dwiema kopiami. */
  show(A, B, k) {
    const p = P0; for (let i = 0, o = 0; i < this.max; i++, o += F) {
      if (!A[o]) { this.hide(i); continue; } const w = B[o] && Math.hypot(A[o + 1] - B[o + 1], A[o + 2] - B[o + 2], A[o + 3] - B[o + 3]) < 3 ? k : 0, v = j => A[o + j] + (B[o + j] - A[o + j]) * w, a = j => A[o + j] + wrapAngle(B[o + j] - A[o + j]) * w;
      p.x = v(1); p.y = v(2); p.z = v(3); p.yaw = a(4); p.pitch = a(5); p.roll = a(6); p.mode = A[o + 7]; p.peck = v(8); this.fold[i] = v(10); this.beat[i] = v(11); this.tuck[i] = v(12); this.set(i, p, v(9), 0);
    }
  }
  *spots() { for (let i = 0, o = 0; i < this.max; i++, o += F) if (this.vis[i]) yield [this.S[o + 1], this.S[o + 2], this.S[o + 3]]; }
  set(i, p, t, dt) {
    this.vis[i] = 1; { const S = this.S, o = i * F; S[o + 1] = p.x; S[o + 2] = p.y; S[o + 3] = p.z; S[o + 4] = p.yaw; S[o + 5] = p.pitch; S[o + 6] = p.roll; S[o + 7] = p.mode; S[o + 8] = p.peck || 0; S[o + 9] = t % T0; } const { R, M, X, e } = this, fly = p.mode >= 2, ph = (t % T0) * 25 + hash(i, 1) * 6.28;
    this.fold[i] += ((fly ? 0 : 1) - this.fold[i]) * Math.min(1, dt * 9); const f = this.fold[i]; this.tuck[i] += ((p.mode === 4 ? 1 : 0) - this.tuck[i]) * Math.min(1, dt * 7); const tk = this.tuck[i] * (1 - f);
    e.set(p.pitch, p.yaw, p.roll); R.makeRotationFromEuler(e); R.scale(X0.setScalar(SIZE)); this.beat[i] += ((p.mode === 2 ? 1 : 0) - this.beat[i]) * Math.min(1, dt * 7); const flap = fly ? lerp(.12, Math.sin(ph), this.beat[i]) : .12; // machanie płynnie przechodzi w szybowanie
    R.setPosition(p.x, p.y + .3 - (fly ? flap * .05 : 0), p.z); this.body.setMatrixAt(i, R);
    const bob = p.mode === 1 ? Math.sin(t * 16 + i) * .035 : 0, peck = p.peck || 0;
    X.makeRotationX(fly ? -.75 : -peck * 1.9); X.setPosition(0, .06 - peck * .07, -.17 - bob - peck * .06 - (fly ? .05 : 0)); this.head.setMatrixAt(i, M.multiplyMatrices(R, X));
    if (f > .5) { X.makeRotationX(p.mode === 1 ? Math.sin(t * 16 + i) * .25 : 0); this.legs.setMatrixAt(i, M.multiplyMatrices(R, X)); } else this.legs.setMatrixAt(i, this.zero);
    for (const s of [1, -1]) { // złożone skrzydło przylega do boku
      const up = lerp(flap * .95 + .1, -1.35, f) - tk * .12, sweep = lerp(0, -.35, f) - tk * .8, len = lerp(1, .38, f) * (1 - tk * .2); X.identity(); e2.set(0, sweep * s, up * s, 'YZX'); X.makeRotationFromEuler(e2); X.scale(X0.set(len, 1, lerp(1, 1.05, f))); X.setPosition(.09 * s, .07, lerp(-.03, -.02, f)); (s > 0 ? this.wr : this.wl).setMatrixAt(i, M.multiplyMatrices(R, X));
    }
  }
  flush() { // rysuj i wysyłaj do karty tylko do ostatniego widocznego ptaka
    let n = this.max; while (n > 1 && !this.vis[n - 1]) n--; for (const k of this.all) { k.count = n; k.instanceMatrix.clearUpdateRanges(); k.instanceMatrix.addUpdateRange(0, n * 16); k.instanceMatrix.needsUpdate = true; }
  }
}
const F = 13, T0 = 6.283185307 * 64, P0 = {}; // T0: pełna liczba machnięć, żeby czas mieścił się dokładnie w Float32
const X0 = new THREE.Vector3(), e2 = new THREE.Euler();
