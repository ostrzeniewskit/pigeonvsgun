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

/* ---------- skórki: metal z malowanym odbiciem, poświata i iskry ---------- */
export const SKINS = { gold: 1, rainbow: 2 }; // numer skórki ptaka; 0 = zwykły, +OWN = mój: słabsza poświata, żeby nie zasłaniała widoku
export const OWN = 8;
const picture = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')); return texture(c); };
function texture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const METAL = [
  { edge: '110,50,0', hot: '255,240,170', stops: [[0, '#ffe98a'], [.28, '#ffc400'], [.46, '#f0a000'], [.53, '#8f5000'], [.6, '#e09000'], [.78, '#ffc21a'], [1, '#e08e00']] },
  { edge: '60,40,90', film: ['255,120,190', '255,215,120', '130,255,190', '110,200,255', '200,130,255', '255,120,190'], stops: [[0, '#ffffff'], [.28, '#e9eff6'], [.44, '#b9c5d2'], [.52, '#3d4a59'], [.6, '#a9b7c6'], [.78, '#f4f8fc'], [1, '#a3b0bf']] }];
function metal({ edge, hot = '255,255,255', stops, film }) { // odbicie jest obrazkiem, więc złoto lśni tak samo w dzień i w nocy
  const radial = (g, x, y, r0, r, stops) => { const k = g.createRadialGradient(x, y, r0, x, y, r); for (const [a, c] of stops) k.addColorStop(a, c); g.fillStyle = k; g.fillRect(0, 0, 256, 256); };
  const matcap = picture(256, g => {
    const k = g.createLinearGradient(0, 0, 0, 256); for (const [a, c] of stops) k.addColorStop(a, c); g.fillStyle = k; g.fillRect(0, 0, 256, 256);
    if (film) { const f = g.createLinearGradient(0, 40, 256, 216); film.forEach((c, i) => f.addColorStop(i / (film.length - 1), `rgba(${c},.5)`)); g.globalCompositeOperation = 'multiply'; g.fillStyle = f; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'source-over'; }
    radial(g, 128, 128, 70, 128, [[0, `rgba(${edge},0)`], [1, `rgba(${edge},.45)`]]); for (const [x, y, r, a] of [[88, 62, 50, 1], [185, 95, 22, .7]]) radial(g, x, y, 0, r, [[0, `rgba(255,253,240,${a})`], [1, `rgba(${hot},0)`]]);
  });
  return new THREE.MeshMatcapMaterial({ matcap, vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
}
/** Ta sama bryła, ale barwy piór zamienione na jaśniejsze i ciemniejsze złoto; oczy zostają. */
function gilded(geo, part, cold) {
  const g = geo.clone(), c = g.attributes.color; for (let i = 0; i < c.count; i++) {
    const r = c.getX(i), b = c.getZ(i), L = .3 * r + .59 * c.getY(i) + .11 * b; if (part === 'head' && r > .5 && b < .1) { if (cold) c.setXYZ(i, .02, .25, .8); else c.setXYZ(i, .75, .04, .02); continue; } if (part === 'head' && L < .012) { c.setXYZ(i, .02, .01, 0); continue; }
    const k = part === 'wing' ? L < .1 ? .62 : 1 : Math.min(1, .72 + L), dark = !cold && k < .63; c.setXYZ(i, k, k * (dark ? .75 : 1), k * (dark ? .45 : 1));
  } return g;
}
/** Świecące punkty zwrócone do kamery; info = rozmiar w metrach, krycie i numer obrazka z paska cols obrazków, push = o ile bliżej kamery. */
function lights(max, [map, cols], push) {
  const g = new THREE.BufferGeometry(), at = (name, n) => { const a = new THREE.BufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }; at('position', 3); at('info', 3); g.setDrawRange(0, 0);
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: map }, high: { value: 720 }, fog: { value: new THREE.Vector2(1e6, 2e6) } },
    vertexShader: `attribute vec3 info; uniform float high; uniform vec2 fog; varying float a, col; void main(){ col = info.z; vec4 p = modelViewMatrix * vec4(position, 1.); p.z += ${push.toFixed(2)}; a = info.y * (1. - smoothstep(fog.x, fog.y, -p.z)); PUSHFADE gl_PointSize = info.x * high * .5 * projectionMatrix[1][1] / max(.1, -p.z); gl_Position = projectionMatrix * p; if (a < .012) gl_Position = vec4(2., 2., 2., 1.); }`.replace('PUSHFADE', push < 0 ? 'a *= smoothstep(.6, 2.6, -p.z);' : ''),
    fragmentShader: `uniform sampler2D map; varying float a, col; void main(){ vec4 c = texture2D(map, vec2((floor(col + .5) + gl_PointCoord.x) / ${cols}., gl_PointCoord.y)); gl_FragColor = vec4(c.rgb, c.a * a);\n#include <colorspace_fragment>\n}` }));
  m.frustumCulled = false; m.renderOrder = 3; const V = new THREE.Vector4();
  m.onBeforeRender = (R, scene) => { const u = m.material.uniforms, eye = R.xr.isPresenting && R.xr.getCamera().cameras[0]; u.high.value = eye?.viewport ? eye.viewport.w : R.getCurrentViewport(V).w; if (scene.fog) u.fog.value.set(scene.fog.near, scene.fog.far); m.material.uniformsNeedUpdate = true; };
  return m;
}
const strip = (n, list, draw) => { const c = document.createElement('canvas'); c.width = n * list.length; c.height = n; const g = c.getContext('2d'); list.forEach((q, i) => { g.save(); g.translate(i * n, 0); draw(g, q); g.restore(); }); return [texture(c), list.length]; };
const GLOW = [[[0, '255,205,60', .8], [.5, '255,180,20', .28], [1, '255,180,20', 0]],
  [[0, '255,255,255', .75], [.35, '255,190,235', .45], [.52, '255,235,170', .36], [.66, '160,255,215', .32], [.8, '150,200,255', .26], [1, '190,150,255', 0]]];
const glowStrip = () => strip(128, GLOW, (g, stops) => { const k = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [p, c, a] of stops) k.addColorStop(p, `rgba(${c},${a})`); g.fillStyle = k; g.fillRect(0, 0, 128, 128); });
const STAR = ['#fffbe0', '#ffd0ec', '#fff0b8', '#c4ffe2', '#c8e4ff'], STAR_AT = [[0, 1], [1, 4]]; // kolory iskier i które z nich ma dana skórka: [od, ile]
const starStrip = () => strip(64, STAR, (g, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 4 : 31; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.fill(); });
const STARS = 9, GOLDS = 128; // iskry na ptaka, najwięcej złotych ptaków naraz

const F = 13, T0 = 6.283185307 * 64; // T0: pełna liczba machnięć, żeby czas mieścił się dokładnie w Float32
/** Stan wszystkich gołębi (S) i rysowanie: do karty trafiają tylko ptaki przed kamerą, z bliska dokładne, z daleka proste. */
export class PigeonRenderer {
  constructor(max = 240) {
    const g = parts(), f = farParts(), m = new THREE.MeshLambertMaterial({ vertexColors: true }), w = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.group = new THREE.Group(); this.max = max; this.flock = max; // od tego numeru ptaki chmary: lecą blisko siebie, więc wystarczy im wspólna poświata co trzeciego i mniej iskier
    const mk = (geo, mat, tinted = true) => { const i = new THREE.InstancedMesh(geo, mat, max); i.frustumCulled = false; i.castShadow = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (tinted) { i.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); i.instanceColor.setUsage(THREE.DynamicDrawUsage); } this.group.add(i); return i; };
    this.body = mk(g.body, m); this.head = mk(g.head, m); this.legs = mk(g.legs, m.clone(), false); this.wl = mk(g.wingL, w); this.wr = mk(g.wing, w); this.near = [this.body, this.head, this.wl, this.wr];
    this.farBody = mk(f.body, w); this.farL = mk(f.wingL, w); this.farR = mk(f.wing, w); this.away = [this.farBody, this.farL, this.farR]; 
    const shiny = (geo, mat) => { const k = mk(geo, mat, false); k.visible = false; return k; }, sets = [false, true].map(cold => [[g.body, 'body'], [g.head, 'head'], [g.wingL, 'wing'], [g.wing, 'wing'], [g.legs, 'legs']].map(([geo, part]) => gilded(geo, part, cold)));
    this.shine = METAL.map((q, i) => { const mat = metal(q); return sets[i ? 1 : 0].map(geo => shiny(geo, mat)); }); this.gold = new Uint8Array(max); // [tułów, głowa, lewe, prawe skrzydło, nogi] każdej skórki
    this.glow = lights(GOLDS, glowStrip(), -.45); this.stars = lights(GOLDS * STARS, starStrip(), .35); this.group.add(this.glow, this.stars);
    this.all = [...this.near, this.legs, ...this.away, ...this.shine.flat()];
    this.color = new Float32Array(max * 3); this.vis = new Uint8Array(max); this.fold = new Float32Array(max).fill(1); this.beat = new Float32Array(max); this.tuck = new Float32Array(max); this.S = new Float32Array(max * F); this.stats = { near: 0, far: 0, skip: 0 }; this.free = [];
    this.R = new THREE.Matrix4(); this.M = new THREE.Matrix4(); this.X = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); for (let i = 0; i < max; i++) this.tint(i, i);
  }
  tint(i, seed, gold = false) { this.gold[i] = +gold || 0; (new THREE.Color(TINT[Math.floor(hash(seed, 2) * TINT.length)])).toArray(this.color, i * 3); }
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
  flush(cam, { wide = false, far = Infinity, lod = 1, hides = null } = {}) {
    cam.updateWorldMatrix(true, false); const E = cam.matrixWorld.elements, zl = Math.sqrt(E[8] * E[8] + E[9] * E[9] + E[10] * E[10]), ex = E[12], ey = E[13], ez = E[14], fx = -E[8] / zl, fy = -E[9] / zl, fz = -E[10] / zl;
    const tan = Math.tan(cam.fov * Math.PI / 360), cone = wide ? .2 : 1 / Math.sqrt(1 + tan * tan * (1 + cam.aspect * cam.aspect)), sharp = (wide ? 20 : 26 * .7265 / tan) * lod, { R, M, X, S, e, color } = this; const fl = Math.sqrt(fx * fx + fz * fz) || 1, rx = -fz / fl, rz = fx / fl; let n = 0, m = 0, l = 0, skip = 0, zb = 0, zn = 0, zs = 0; const zc = [0, 0], zk = [0, 0]; const P = this.glow.geometry.attributes, Q = this.stars.geometry.attributes;
    for (let i = 0, o = 0; i < this.max; i++, o += F) {
      if (!this.vis[i]) continue; const x = S[o + 1], y = S[o + 2], z = S[o + 3], dx = x - ex, dy = y + .3 - ey, dz = z - ez, D = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const deep = dx * fx + dy * fy + dz * fz; if (deep > far || deep < cone * D - 1.2 || hides && D > 30 && hides(x, z, y + 1.6)) { skip++; continue; }
      const mode = S[o + 7], peck = S[o + 8], t = S[o + 9], fly = mode >= 2, f = this.fold[i], tk = this.tuck[i] * (1 - f), flap = fly ? lerp(.12, Math.sin(t * 25 + hash(i, 1) * 6.28), this.beat[i]) : .12; // machanie płynnie przechodzi w szybowanie
      e.set(S[o + 5], S[o + 4], S[o + 6]); R.makeRotationFromEuler(e); R.scale(X0.setScalar(SIZE)); R.setPosition(x, y + .3 - (fly ? flap * .05 : 0), z);
      const skin = zb < GOLDS ? this.gold[i] : 0, sk = skin % OWN - 1, shiny = sk >= 0, set = shiny ? this.shine[sk] : null, near = D < sharp || shiny, k = shiny ? zc[sk]++ : near ? n++ : m++, c = i * 3, body = shiny ? set[0] : this.body, head = shiny ? set[1] : this.head, legs = shiny ? set[4] : this.legs;
      if (near) {
        R.toArray(body.instanceMatrix.array, k * 16); const bob = mode === 1 ? Math.sin(t * 16 + i) * .035 : 0;
        X.makeRotationX(fly ? -.75 : -peck * 1.9); X.setPosition(0, .06 - peck * .07, -.17 - bob - peck * .06 - (fly ? .05 : 0)); M.multiplyMatrices(R, X).toArray(head.instanceMatrix.array, k * 16);
        if (f > .5) { X.makeRotationX(mode === 1 ? Math.sin(t * 16 + i) * .25 : 0); M.multiplyMatrices(R, X).toArray(legs.instanceMatrix.array, (shiny ? zk[sk]++ : l++) * 16); }
      } else R.toArray(this.farBody.instanceMatrix.array, k * 16);
      for (let s = 1; s > -2; s -= 2) { // złożone skrzydło przylega do boku
        const up = lerp(flap * .95 + .1, -1.35, f) - tk * .12, sweep = lerp(0, -.35, f) - tk * .8, len = lerp(1, .38, f) * (1 - tk * .2); e2.set(0, sweep * s, up * s, 'YZX'); X.makeRotationFromEuler(e2); X.scale(X0.set(len, 1, lerp(1, 1.05, f))); X.setPosition(.09 * s, .07, lerp(-.03, -.02, f));
        M.multiplyMatrices(R, X).toArray((shiny ? set[s > 0 ? 3 : 2] : near ? s > 0 ? this.wr : this.wl : s > 0 ? this.farR : this.farL).instanceMatrix.array, k * 16);
      }
      if (shiny) {
        const many = i >= this.flock; zb++; if (!many || i % 3 === 0) { P.position.setXYZ(zn, x, y + .35, z); P.info.setXYZ(zn++, (sk ? 2.05 : 1.75) * (many ? 1.25 : 1), skin >= OWN ? .4 : 1, sk); }
        if (D < 70) for (let q = 0; q < (many ? 3 : STARS); q++) { const w = t * .9 + hash(i * 31 + q, 5) * 9, a = hash(i * 31 + q, Math.floor(w)) * 6.283, r = .3 + .5 * hash(q + i, Math.floor(w) + 50), u = Math.sin((w - Math.floor(w)) * Math.PI), up = y + .35 + Math.sin(a) * r * .8; Q.position.setXYZ(zs, x + Math.cos(a) * r * rx, up, z + Math.cos(a) * r * rz); Q.info.setXYZ(zs++, (.12 + .16 * hash(q, i)) * u, u, STAR_AT[sk][0] + q % STAR_AT[sk][1]); }
        continue;
      }
      const plain = near ? this.near : this.away; for (let q = 0; q < plain.length; q++) { const a = plain[q].instanceColor.array; a[k * 3] = color[c]; a[k * 3 + 1] = color[c + 1]; a[k * 3 + 2] = color[c + 2]; }
    }
    this.stats.near = n; this.stats.far = m; this.stats.skip = skip;
    const shown = new Map(); this.shine.forEach((L, i) => L.forEach((k, j) => shown.set(k, j === 4 ? zk[i] : zc[i])));
    for (const k of this.all) { const c = shown.has(k) ? shown.get(k) : k === this.legs ? l : this.away.includes(k) ? m : n; k.count = c; k.visible = c > 0; if (!c) continue; k.instanceMatrix.clearUpdateRanges(); k.instanceMatrix.addUpdateRange(0, c * 16); k.instanceMatrix.needsUpdate = true; if (k.instanceColor) { k.instanceColor.clearUpdateRanges(); k.instanceColor.addUpdateRange(0, c * 3); k.instanceColor.needsUpdate = true; } }
    for (const [q, c] of [[this.glow, zn], [this.stars, zs]]) { q.visible = c > 0; q.geometry.setDrawRange(0, c); if (c) for (const a of Object.values(q.geometry.attributes)) { a.clearUpdateRanges(); a.addUpdateRange(0, c * a.itemSize); a.needsUpdate = true; } }
  }
}
const X0 = new THREE.Vector3(), e2 = new THREE.Euler();
