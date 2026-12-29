// Budka z kebabem: stoi w losowym miejscu przy krawężniku, a strzelec, który chwilę przy niej postoi, odzyskuje zdrowie.
import * as THREE from 'three';
import { hash, damp, wrapAngle } from './util.js';
import { PITCH, BLOCK, HALF_N, LIMIT } from './city.js';

// Sprzedawca pilnuje budki przed gołębiami: near m = kręci się przy budce; po patience s ostrzeżenie, po warn s pierwszy strzał, potem co gap s, najdalej na range m;
// strzela zza lady, więc tylko do przodu: side i high to największy kąt w bok i w górę (radiany); guard: gdy żywy strzelec jest bliżej niż tyle m, pilnowanie zostawia jemu;
// calm = ile razy szybciej zapomina, niż się denerwuje; miss = rozrzut celowania w radianach dla siedzącego i dodatek na każdy m/s lotu.
export const VENDOR = { id: 'kebab', name: 'Pan od kebaba', near: 15, patience: 6, warn: 1.6, gap: 2.2, range: 15, side: 1.25, high: .75, guard: 50, calm: 1.5, miss: [.16, .015] };
export const KEBAB = { heal: 50, hide: 10, time: 1.5, reach: 1.9, near: [40, 90], far: 70, next: 10 }; // zdrowie; na ile s znika z mapy; s przy ladzie; zasięg lady w m; jak daleko od strzelca staje; najmniejszy odstęp od poprzedniej budki w m; po ilu s od zniknięcia staje następna (pierwsza stoi od startu rundy)
const W = 1.6, D = 1.05, TOP = 2.65, BASE = .15, MAN = 1.02, LEAN = .7; // MAN: pas sprzedawcy, LEAN: o tyle podchodzi do lady, gdy strzela
// pół szerokości, pół głębokości, wysokość, poziom chodnika

/** Wolne miejsca na chodniku, frontem do ulicy. U każdego gracza lista jest taka sama, bo miasto też jest takie samo. */
function sites(city) {
  const B = BLOCK / 2, out = [];
  for (let i = -HALF_N; i <= HALF_N; i++) for (let j = -HALF_N; j <= HALF_N; j++) for (const side of 'nsew') for (const o of [-12, -7, 0, 7, 12]) {
    const h = side === 'n' || side === 's', s = side === 's' || side === 'e' ? 1 : -1, cx = i * PITCH, cz = j * PITCH, at = (l, d) => h ? [cx + l, cz + s * d] : [cx + s * d, cz + l];
    if (Math.abs(h ? cz + s * 29 : cx + s * 29) > LIMIT - 20) continue; const [x, z] = at(o, B - 1.35), [fx, fz] = at(o, B + .55); let ok = true;
    for (let l = o - W - .5; l <= o + W + .5 && ok; l += .3) for (let d = B - 2.6; d <= B - .05; d += .25) if (city.H(...at(l, d)) > BASE + .01) { ok = false; break; }
    for (let l = o - W; l <= o + W && ok; l += .4) for (let d = B; d <= B + 2.6; d += .3) if (city.H(...at(l, d)) > BASE + .3) { ok = false; break; } // front nie może być zastawiony autem
    const near = (q, r) => Math.hypot(q.x - x, q.z - z) < r; if (!ok || city.stops.some(q => near(q, 9)) || city.trees.some(([a, b]) => near({ x: a, z: b }, 3.4)) || city.perches.some(p => !p.roof && near(p, W + p.r + .4))) continue;
    out.push({ x, z, front: { x: fx, z: fz }, yaw: Math.atan2(fx - x, fz - z), hw: h ? W : D, hd: h ? D : W });
  }
  return out;
}

/* ---------- wygląd: jedna sklejona bryła, świecące części, szyld i kręcące się mięso ---------- */
function solid(list) {
  const P = [], N = [], C = [], c = new THREE.Color();
  for (const [w, h, d, x, y, z, k, rx = 0] of list) { const g = new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z).toNonIndexed(); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); c.set(k); for (let i = 0; i < 36; i++) C.push(c.r, c.g, c.b); }
  const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return g;
}
function meat() { // plastry na rożnie: nierówne i przypieczone, żeby było widać obrót
  const R = 14, L = 15, P = [], C = [], c = new THREE.Color(), pt = (i, j) => { const u = j / L, a = i % R / R * 6.2832, r = (.13 + .17 * Math.sin(Math.min(1, u * 1.15 + .12) * 2.2)) * (j % 2 ? .9 : 1.05) * (.86 + .28 * hash(i % R, 3)); return [Math.cos(a) * r, u * .98, Math.sin(a) * r]; };
  for (let j = 0; j < L; j++) for (let i = 0; i < R; i++) { const q = hash(i * 7 + j, 11); c.set(i % 7 === 0 ? '#5a2a12' : q < .3 ? '#7c3d1b' : q < .75 ? '#a8602c' : '#c98544'); for (const v of [pt(i, j), pt(i, j + 1), pt(i + 1, j), pt(i + 1, j), pt(i, j + 1), pt(i + 1, j + 1)]) { P.push(...v); C.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return g;
}
function signMap() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 192; const g = c.getContext('2d'); g.fillStyle = '#c8281e'; g.fillRect(0, 0, 1024, 192); g.strokeStyle = '#ffd23c'; g.lineWidth = 12; g.strokeRect(12, 12, 1000, 168);
  g.fillStyle = '#fff4d8'; g.font = '900 132px "Arial Black", Impact, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KEBAB', 512, 102, 620);
  for (const x of [120, 904]) { g.fillStyle = '#ffd23c'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 24 : 58; g.lineTo(x + Math.cos(a) * r, 98 + Math.sin(a) * r); } g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Sprzedawca w fartuchu. Środek układu to jego pas na wysokości lady; z wiatrówką albo bez. */
function seller() {
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true }), g = new THREE.Group(), arm = '#f4f1ea', skin = '#e0a27c', gun = new THREE.Group();
  g.add(new THREE.Mesh(solid([[.46, .56, .26, 0, .28, 0, arm], [.24, .27, .24, 0, .71, 0, skin], [.2, .045, .04, 0, .67, .135, '#2a1c14'], [.27, .13, .27, 0, .9, 0, '#ffffff'], [.05, .04, .02, -.06, .75, .125, '#181818'], [.05, .04, .02, .06, .75, .125, '#181818']]), lit));
  const calm = new THREE.Mesh(solid([[.13, .13, .5, -.31, .34, .23, arm, .25], [.13, .13, .5, .31, .34, .23, arm, .25]]), lit); // ręce przy pracy
  gun.add(new THREE.Mesh(solid([[.13, .13, .42, -.24, -.06, .16, arm], [.13, .13, .62, .2, -.08, .3, arm], [.07, .11, .42, 0, 0, .1, '#6b3f1f'], [.09, .07, .3, 0, -.03, .52, '#6b3f1f'], [.045, .045, .8, 0, .03, .72, '#2b2f33']]), lit)); gun.position.set(0, .5, .06); gun.visible = false;
  g.add(calm, gun); g.calm = calm; g.gun = gun; g.position.set(-.55, MAN, -.35); return g;
}
function model() {
  const red = '#c8281e', cream = '#f6ead0', steel = '#b9c0c4', dark = '#3a2a22', list = [
    [3.2, 1, 2.1, 0, .5, 0, red], [3.22, .16, 2.12, 0, .1, 0, dark], [3.22, .1, 2.12, 0, .62, 0, cream], [3.34, .07, .5, 0, 1.03, .95, steel], // lada
    [3.2, 1.6, .08, 0, 1.75, -1.01, cream], [.08, 1.6, 1.5, -1.56, 1.75, -.3, cream], [.08, 1.6, 1.5, 1.56, 1.75, -.3, cream], [.1, 1.6, .1, -1.55, 1.75, 1, red], [.1, 1.6, .1, 1.55, 1.75, 1, red], [3.36, .1, 2.26, 0, 2.6, 0, red], // ściany i dach
    [.5, 1.06, .1, .8, 1.56, -.42, steel], [.62, .05, .62, .8, 1.03, 0, steel], [.04, 1.35, .04, .8, 1.7, 0, '#e8e8e8'], // opiekacz i rożen
    [.09, .24, .09, -1.3, 1.18, .95, '#c9281e'], [.09, .24, .09, -1.17, 1.18, .95, '#f4c430'], [.09, .24, .09, -1.04, 1.18, .95, '#fbfbf5'], [.5, .1, .34, .1, 1.11, .95, '#e6c48a'], [.44, .05, .28, .1, 1.18, .95, '#5f9a3c'], [.7, .9, .04, -1.62, 1.6, -.1, dark]];
  for (let i = 0; i < 8; i++) list.push([.42, .035, .86, -1.47 + i * .42, 2.02, 1.42, i % 2 ? cream : red, .34]); // markiza
  const g = new THREE.Group(), lit = new THREE.MeshLambertMaterial({ vertexColors: true }), body = new THREE.Mesh(solid(list), lit), glow = new THREE.Mesh(solid([[.36, .9, .03, .8, 1.56, -.355, '#ff7a1c'], [2.9, .04, .05, 0, 2.5, .7, '#ffe9b0'], [.5, .5, .02, -.55, 1.95, -.96, '#ffd98a']]), new THREE.MeshBasicMaterial({ vertexColors: true }));
  const map = signMap(), sign = new THREE.Mesh(new THREE.PlaneGeometry(3.3, .62), new THREE.MeshBasicMaterial({ map })), back = sign.clone(); sign.position.set(0, 2.62, 1.16); back.position.set(0, 2.62, -1.16); back.rotation.y = Math.PI;
  const spit = new THREE.Mesh(meat(), lit); spit.position.set(.8, 1.07, 0); const man = seller(); g.add(body, glow, sign, back, spit, man); g.man = man; g.spit = spit; g.visible = false; return g;
}

/** Dla kogo staje budka: żywi strzelcy-ludzie, a gdy ich nie ma, strzelcy-boty (ich numery zaczynają się od „ai”). */
export function eaters(people) { const s = people.filter(a => a.role === 's' && !a.dead), men = s.filter(a => !String(a.id).startsWith('ai')); return men.length ? men : s; }

/** Jedna budka na całą grę: powstaje przy wczytywaniu, jeszcze w menu, a potem jest tylko przestawiana i chowana. */
export class Kebab {
  constructor(city, scene) { this.city = city; this.sites = sites(city); this.group = model(); scene.add(this.group); this.site = null; this.prim = { h: TOP + BASE, roof: 'flat', rh: 0, over: -1e9, at: [] }; this.size = 0; this.goneT = 0; }
  /** Losowe miejsce w pobliżu losowego żywego strzelca (najpierw ludzie, potem boty), ale nie tuż przy poprzedniej budce i nie na głowie gracza. */
  pick(prev, people) {
    const P = this.sites[prev], men = eaters(people), m = men[Math.random() * men.length | 0], [lo, hi] = KEBAB.near, D = (q, i) => Math.hypot(q.x - this.sites[i].x, q.z - this.sites[i].z), all = this.sites.map((_, i) => i).filter(i => people.every(a => D(a, i) > 12));
    const L = [[lo, hi, KEBAB.far], [lo / 2, hi * 1.5, KEBAB.far], [0, 1e9, 40]].map(([a, b, far]) => all.filter(i => (!m || D(m, i) >= a && D(m, i) <= b) && (!P || D(P, i) > far))).find(l => l.length); return L ? L[Math.random() * L.length | 0] : -1;
  }
  /** Ustawia budkę zgodnie ze stanem rundy; i = numer miejsca albo -1. Kolizja znika od razu, bryła chwilę później. */
  place(i, t) {
    const s = this.sites[i] || null; if (s === this.site) return false;
    this.city.move(this.prim, s);
    this.site = s; if (!s) { this.goneT = t; return false; }
    this.group.position.set(s.x, BASE, s.z); this.group.rotation.y = s.yaw; this.size = this.staged ? 1 : .01; return true;
  }
  /** W menu: sama bryła w podanym miejscu, bez kolizji i leczenia. */
  stage(q, t) { const g = this.group; this.staged = true; g.position.set(q.x, BASE, q.z); g.rotation.y = q.yaw; g.scale.setScalar(1); g.visible = this.shown = true; g.spit.rotation.y = t * 1.5; }
  draw(dt, t) { if (this.staged) { this.staged = false; if (!this.site) this.size = 0; } // pierwsza budka rundy stoi od razu cała
    const g = this.group; this.size = this.site ? damp(this.size, 1, 6, dt) : t - this.goneT > 1.2 ? damp(this.size, 0, 9, dt) : this.size; g.visible = this.shown = this.size > .02; if (g.visible) { g.scale.setScalar(this.size > .995 ? 1 : this.size); g.spit.rotation.y = t * 1.5; } }
  /** Skąd sprzedawca strzela: zza lady, przez okno budki. */
  muzzle() { const s = this.site, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return { x: s.x - .55 * c + (LEAN - .35) * n, y: BASE + MAN + .53, z: s.z + .55 * n + (LEAN - .35) * c }; }
  /** Czy przez okno budki da się wycelować w kierunku d (długość 1). */
  sees(d) { return Math.abs(wrapAngle(Math.atan2(d.x, d.z) - this.site.yaw)) < VENDOR.side && Math.asin(d.y) < VENDOR.high; }
  /** Liczy f tak, jakby budki nie było: lada i daszek nie zatrzymują śrutu. */
  over(f) { this.city.move(this.prim, null); try { return f(); } finally { this.city.move(this.prim, this.site); } }
  /** aim: punkt, w który celuje, albo null, gdy wraca do pracy; back: odrzut 0–1. */
  serve(aim, dt, back = 0) {
    const m = this.group.man, on = !!aim && !!this.site; this.up = damp(this.up || 0, on ? 1 : 0, on ? 7 : 4, dt); const u = this.up > .995 ? 1 : this.up < .005 ? 0 : this.up; m.position.z = -.35 + LEAN * u; m.gun.visible = u > .25; m.calm.visible = !m.gun.visible;
    if (on) { const q = this.muzzle(), w = Math.max(-VENDOR.side, Math.min(VENDOR.side, wrapAngle(Math.atan2(aim.x - q.x, aim.z - q.z) - this.site.yaw))), D = Math.hypot(aim.x - q.x, aim.z - q.z); m.rotation.y += wrapAngle(w - m.rotation.y) * Math.min(1, dt * 10); m.gun.rotation.x = -Math.min(.22, Math.atan2(aim.y - q.y, D)) - back * .12; } else { m.rotation.y += wrapAngle(-m.rotation.y) * Math.min(1, dt * 5); m.gun.rotation.x = damp(m.gun.rotation.x, 0, 6, dt); }
  }
  /** Czy (x, y, z) jest przy ladzie. */
  at(a) { const s = this.site; return !!s && Math.hypot(a.x - s.front.x, a.z - s.front.z) < KEBAB.reach && a.y < 1.6; }
}
