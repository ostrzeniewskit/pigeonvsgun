// Miasto: siatka 9×9 kwartałów z ziarna. Geometria i kolizje powstają z tych samych brył.
import * as THREE from 'three';
import { rng, clamp } from './util.js';

export const PITCH = 58, BLOCK = 42, HALF_N = 4;
export const LIMIT = (HALF_N + 0.5) * PITCH + 6; // granica mapy
const CELL = 8, SPAN = 320, GRID = SPAN * 2 / CELL;
const CURB = 0.15, ROOF = 2.6, ROOF_T = 0.14; // wiata przystanku: spód i grubość dachu
const SIDE = 2 * HALF_N + 1, blockOf = (x, z) => clamp(Math.round(x / PITCH) + HALF_N, 0, SIDE - 1) * SIDE + clamp(Math.round(z / PITCH) + HALF_N, 0, SIDE - 1);

/* ---------- tekstury rysowane w canvasie ---------- */
function tex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const speckle = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 3); } };
function glass(g, x, y, w, h, top = '#6f8fa6', bot = '#2c3f50') {
  const k = g.createLinearGradient(x, y, x + w * .3, y + h); k.addColorStop(0, top); k.addColorStop(1, bot);
  g.fillStyle = k; g.fillRect(x, y, w, h);
}
// Każdy kafel to 2×2 przęsła, żeby okna się różniły (zasłony, uchylone, ciemne).
const four = (w, h, cell) => { for (let i = 0; i < 4; i++) cell((i & 1) * w / 2, (i >> 1) * h / 2, w / 2, h / 2, i); };
const FACADES = {
  tenement: () => tex(512, 512, (g, W, H) => {
    g.fillStyle = '#f4efe6'; g.fillRect(0, 0, W, H); speckle(g, W, H, 900, .05);
    four(W, H, (x, y, w, h, i) => {
      g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, y + h - 12, w, 12);
      g.fillStyle = '#fff'; g.fillRect(x, y + h - 18, w, 8);
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + 72, y + 46, 120, 168);
      g.fillStyle = '#fffaf0'; g.fillRect(x + 68, y + 40, 120, 168); g.fillRect(x + 56, y + 26, 144, 18); g.fillRect(x + 60, y + 206, 136, 12);
      glass(g, x + 80, y + 52, 96, 146);
      if (i % 3 === 0) { g.fillStyle = 'rgba(255,240,215,.75)'; g.fillRect(x + 80, y + 52, 26, 146); g.fillRect(x + 150, y + 52, 26, 146); }
      if (i === 1) { g.fillStyle = 'rgba(255,226,160,.55)'; g.fillRect(x + 80, y + 52, 96, 146); }
      g.fillStyle = '#fffaf0'; g.fillRect(x + 125, y + 52, 6, 146); g.fillRect(x + 80, y + 98, 96, 6);
    });
  }),
  block: () => tex(512, 512, (g, W, H) => {
    g.fillStyle = '#eeebe4'; g.fillRect(0, 0, W, H); speckle(g, W, H, 900, .05);
    four(W, H, (x, y, w, h, i) => {
      g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 4; g.strokeRect(x, y, w, h);
      g.fillStyle = '#fff'; g.fillRect(x + 30, y + 62, 112, 110); glass(g, x + 37, y + 69, 46, 96); glass(g, x + 89, y + 69, 46, 96, '#8aa6b8', '#3c5264');
      if (i & 1) { // balkon
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x + 154, y + 50, 92, 186); glass(g, x + 172, y + 62, 48, 130);
        g.fillStyle = ['#c9684a', '#4e8c86'][i >> 1]; g.fillRect(x + 150, y + 150, 100, 80);
        g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + 150, y + 150, 100, 8);
      } else { g.fillStyle = '#fff'; g.fillRect(x + 172, y + 62, 58, 110); glass(g, x + 178, y + 69, 46, 96); }
    });
  }),
  office: () => tex(256, 256, (g, W, H) => {
    g.fillStyle = '#dfe6ea'; g.fillRect(0, 0, W, H);
    four(W, H, (x, y, w, h, i) => { glass(g, x + 4, y + 6, w - 8, h - 26, ['#a9cbdc', '#9bc0d4', '#b8d6e2', '#8fb6cb'][i], '#42677f'); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(x + 14, y + 6); g.lineTo(x + 50, y + 6); g.lineTo(x + 18, y + h - 20); g.lineTo(x + 4, y + h - 20); g.fill(); });
  }),
  shop: () => tex(512, 256, (g, W, H) => {
    g.fillStyle = '#efe7da'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2; i++) {
      const x = i * 256; g.fillStyle = '#3b3431'; g.fillRect(x + 18, 60, 220, 196);
      if (i) { glass(g, x + 28, 72, 200, 140, '#9fb7bf', '#3a4a50'); g.fillStyle = 'rgba(255,214,140,.5)'; g.fillRect(x + 28, 150, 200, 62); for (let k = 0; k < 8; k++) { g.fillStyle = ['#d8553d', '#e8b23c', '#5c8f5a', '#f0e6d0'][k % 4]; g.fillRect(x + 36 + k * 24, 180 - (k * 37 % 22), 16, 32 + (k * 37 % 22)); } }
      else { glass(g, x + 28, 72, 90, 140, '#9fb7bf', '#3a4a50'); g.fillStyle = '#6b3f2a'; g.fillRect(x + 130, 72, 96, 184); glass(g, x + 146, 88, 64, 90); g.fillStyle = '#e2b13c'; g.fillRect(x + 212, 176, 8, 14); }
    }
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 250, W, 6);
  }),
  brick: () => tex(256, 256, (g, W, H) => {
    g.fillStyle = '#d9cfc6'; g.fillRect(0, 0, W, H);
    for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) { const v = 200 + Math.random() * 50 | 0; g.fillStyle = `rgb(${v},${v - 6},${v - 12})`; g.fillRect(c * 32 + (r & 1) * 16 + 1, r * 16 + 1, 30, 14); }
  }),
  roof: () => tex(256, 256, (g, W, H) => {
    g.fillStyle = '#cfc6c0'; g.fillRect(0, 0, W, H);
    for (let r = 0; r < 16; r++) for (let c = -1; c < 16; c++) { const v = 205 + Math.random() * 50 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 12})`; g.fillRect(c * 16 + (r & 1) * 8 + 1, r * 16, 14, 13); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(c * 16 + (r & 1) * 8, r * 16 + 13, 16, 3); }
  }),
};
// Świecące okna: te same miejsca co na fasadach, reszta czarna.
const lit = (w, h, list) => () => tex(w, h, g => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (const [x, y, a, b, k] of list) { g.fillStyle = `rgba(255,255,255,${k})`; g.fillRect(x, y, a, b); } });
const GLOW = {
  tenement: lit(512, 512, [[336, 52, 45, 146, .95], [387, 52, 45, 146, .95], [80, 308, 45, 146, .5], [131, 308, 45, 146, .5]]),
  block: lit(512, 512, [[37, 69, 46, 96, .9], [89, 69, 46, 96, .9], [428, 318, 48, 88, .7], [178, 325, 46, 96, .5]]),
  office: lit(256, 256, [[4, 6, 120, 102, .4], [132, 134, 120, 102, .7]]),
  shop: lit(512, 256, [[284, 72, 200, 140, .9], [28, 72, 90, 140, .55]]),
};
const SIGNS = ['PIEKARNIA', 'APTEKA', 'KWIATY', 'KEBAB', 'PIEROGI', 'KSIĄŻKI', 'FRYZJER', 'ZIARNO I SPÓŁKA', 'LODY', 'ZEGARMISTRZ', 'OPTYK', 'BAR MLECZNY', 'SZEWC', 'KAWIARNIA', 'WARZYWA', 'ŚRUT I LUFA'];
const signTexture = () => tex(1024, 512, (g) => {
  const cols = ['#a8322a', '#1f6b57', '#24466e', '#d59a1e', '#5a2f57', '#2f2b2a'];
  SIGNS.forEach((s, i) => { const x = (i & 1) * 512, y = (i >> 1) * 64; g.fillStyle = cols[i % 6]; g.fillRect(x, y, 512, 64); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, 500, 52); g.fillStyle = '#fff7e2'; g.font = '700 40px Rubik, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + 256, y + 34, 470); });
}, false);

/* ---------- składanie geometrii ---------- */
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  poly(v, uv, col, lowShade = 1) {
    const [a, b, c] = v, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1;
    const base = this.p.length / 3, minY = Math.min(...v.map(q => q[1]));
    v.forEach((q, k) => { const s = q[1] <= minY + 1e-4 ? lowShade : 1; this.p.push(...q); this.n.push(nx / l, ny / l, nz / l); this.u.push(...uv[k]); this.c.push(col.r * s, col.g * s, col.b * s); });
    for (let k = 1; k < v.length - 1; k++) this.i.push(base, base + k, base + k + 1);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i);
    return g;
  }
}
const COLS = {}; const col = h => COLS[h] ||= new THREE.Color(h);

// Horyzont zasłon: 1440 kierunków dookoła oka, w każdym najwyższa zakryta linia (nachylenie).
const BINS = 1440, TAU = Math.PI * 2, CX = new Float64Array(BINS), CZ = new Float64Array(BINS), SP = new Float64Array(3); // [od, do, odległość ściany]: stałe miejsce na wyniki, żeby nie tworzyć śmieci w każdej klatce
 for (let i = 0; i < BINS; i++) { CX[i] = Math.cos(i / BINS * TAU); CZ[i] = Math.sin(i / BINS * TAU); }
const mod = i => ((i % BINS) + BINS) % BINS;
/** Przedział kątów (w przedziałkach) prostokąta widzianego z punktu; wynik w SP. */
function span(x0, x1, z0, z1, x, z) { const m = Math.atan2((z0 + z1) / 2 - z, (x0 + x1) / 2 - x), k = BINS / TAU; let lo = 0, hi = 0; for (let i = 0; i < 4; i++) { let a = Math.atan2((i & 1 ? z1 : z0) - z, (i & 2 ? x1 : x0) - x) - m; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; if (a < lo) lo = a; if (a > hi) hi = a; } SP[0] = (m + lo) * k; SP[1] = (m + hi) * k; }
/** Odległość do wejścia (near) lub wyjścia z prostokąta w kierunku j albo null. */
function cross(w, x, z, j, near) { const dx = CX[j], dz = CZ[j]; let a = 0, b = 1e9; if (Math.abs(dx) > 1e-9) { const p = (w[0] - x) / dx, q = (w[1] - x) / dx; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } else if (x < w[0] || x > w[1]) return false; if (Math.abs(dz) > 1e-9) { const p = (w[2] - z) / dz, q = (w[3] - z) / dz; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } else if (z < w[2] || z > w[3]) return false; if (a > b) return false; SP[2] = near ? a : b; return true; }

export class City {
  constructor(seed = 7) {
    this.r = rng(seed); this.cells = Array.from({ length: GRID * GRID }, () => null);
    this.prims = []; this.geos = {}; this.trees = []; this.perches = []; this.mapRects = []; this.stops = []; this.solids = []; // solids: cienkie bryły przystanków, dla promieni
    this.group = new THREE.Group(); this.kind = {};
    this.layout(); this.busStops(); this.finish(); this.sightInit();
  }

  /* ----- kolizje: świat jest polem wysokości ----- */
  prim(x0, x1, z0, z1, h, roof = 'flat', rh = 0) {
    const p = { x0, x1, z0, z1, h, roof, rh, over: -1e9, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2 };
    this.prims.push(p);
    const i0 = Math.floor((x0 + SPAN) / CELL), i1 = Math.floor((x1 + SPAN) / CELL), j0 = Math.floor((z0 + SPAN) / CELL), j1 = Math.floor((z1 + SPAN) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (i >= 0 && j >= 0 && i < GRID && j < GRID) (this.cells[i * GRID + j] ||= []).push(p);
    return p;
  }
  /** Przestawia bryłę kolizji p pod nowe miejsce q {x, z, hw, hd}; bez q znika z mapy, ale zostaje w pamięci. p.at to pola siatki, w których leży. */
  move(p, q) {
    for (const c of p.at || []) c.splice(c.indexOf(p), 1); p.at = []; if (!q) return;
    Object.assign(p, { x0: q.x - q.hw, x1: q.x + q.hw, z0: q.z - q.hd, z1: q.z + q.hd, cx: q.x, cz: q.z, hw: q.hw, hd: q.hd }); const at = v => clamp(Math.floor((v + SPAN) / CELL), 0, GRID - 1);
    for (let i = at(p.x0); i <= at(p.x1); i++) for (let j = at(p.z0); j <= at(p.z1); j++) { const c = this.cells[i * GRID + j] ||= []; c.push(p); p.at.push(c); }
  }
  /** Wysokość najwyższej powierzchni w punkcie. Z podanym y dach wiaty liczy się tylko temu, kto jest nad nim; bez y zawsze. */
  H(x, z, y = Infinity) {
    const bx = x - Math.round(x / PITCH) * PITCH, bz = z - Math.round(z / PITCH) * PITCH;
    let h = Math.abs(bx) < BLOCK / 2 && Math.abs(bz) < BLOCK / 2 && Math.abs(x) < LIMIT - 6 && Math.abs(z) < LIMIT - 6 ? CURB : 0;
    const i = Math.floor((x + SPAN) / CELL), j = Math.floor((z + SPAN) / CELL);
    if (i < 0 || j < 0 || i >= GRID || j >= GRID) return h;
    const list = this.cells[i * GRID + j]; if (!list) return h; const from = y;
    for (const p of list) {
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1 || from < p.over) continue;
      let y = p.h;
      if (p.roof === 'x') y += p.rh * (1 - Math.abs(z - p.cz) / p.hd);
      else if (p.roof === 'z') y += p.rh * (1 - Math.abs(x - p.cx) / p.hw);
      else if (p.roof === 'p') y += p.rh * (1 - Math.max(Math.abs(x - p.cx) / p.hw, Math.abs(z - p.cz) / p.hd));
      if (y > h) h = y;
    }
    return h;
  }
  maxH(x, z, r) { return Math.max(this.H(x, z), this.H(x + r, z), this.H(x - r, z), this.H(x, z + r), this.H(x, z - r)); }
  /** Odległość do pierwszej przeszkody na półprostej albo max. */
  ray(o, d, max, step = 0.5) {
    max = this.thin(o, d, max);
    for (let t = 0; t < max; t += step) if (o.y + d.y * t < this.H(o.x + d.x * t, o.z + d.z * t, -1)) {
      let a = Math.max(0, t - step), b = t;
      for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (o.y + d.y * m < this.H(o.x + d.x * m, o.z + d.z * m, -1)) b = m; else a = m; }
      return a;
    }
    return max;
  }
  /** To samo, ale tylko dla cienkich ścian i dachów przystanków (dokładnie, bez kroków). */
  thin(o, d, max) {
    for (const s of this.solids) {
      let a = 0, b = max;
      for (let k = 0; k < 3 && a <= b; k++) { const p = k === 0 ? o.x : k === 1 ? o.y : o.z, v = k === 0 ? d.x : k === 1 ? d.y : d.z, lo = s[k * 2], hi = s[k * 2 + 1]; if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) b = -1; continue; } let t0 = (lo - p) / v, t1 = (hi - p) / v; if (t0 > t1) { const q = t0; t0 = t1; t1 = q; } if (t0 > a) a = t0; if (t1 < b) b = t1; }
      if (a <= b) max = a;
    }
    return max;
  }
  /** Przystanek, pod którego dachem jest punkt, albo null. */
  under(x, y, z) { for (const s of this.stops) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y < ROOF) return s; return null; }
  /** Najwyżej tak wysoko może być coś o wysokości h, zanim uderzy w dach wiaty. */
  ceil(x, y, z, h) { return y < ROOF - .15 && this.under(x, y, z) ? ROOF - h : Infinity; }

  /* ----- pomocnicze bryły ----- */
  geo(mat, x, z) { const k = blockOf(x, z); return ((this.geos[mat] ||= [])[k] ||= new Geo()); } // osobno dla każdego kwartału, żeby dało się go pominąć
  face(mat, f, x0, x1, y0, y1, z0, z1, c, nu = 1, nv = 1, low = 1, uv0) {
    const v = f === 's' ? [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] : f === 'n' ? [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]
      : f === 'e' ? [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] : f === 'w' ? [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]
        : f === 'b' ? [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] : [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]];
    this.geo(mat, (x0 + x1) / 2, (z0 + z1) / 2).poly(v, uv0 || [[0, 0], [nu, 0], [nu, nv], [0, nv]], c, low);
  }
  box(x0, x1, y0, y1, z0, z1, hex, solid = true, low = .75) {
    const c = col(hex); for (const f of 'snewt') this.face('plain', f, x0, x1, y0, y1, z0, z1, c, 1, 1, f === 't' ? 1 : low);
    if (solid) this.prim(x0, x1, z0, z1, y1);
  }
  roofGeo(x0, x1, z0, z1, h, rh, type, hex, wallHex) {
    const g = this.geo('roof', (x0 + x1) / 2, (z0 + z1) / 2), c = col(hex), w = col(wallHex), xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, L = (x1 - x0) / 4, D = (z1 - z0) / 4;
    const q = n => [[0, 0], [n, 0], [n, 1.5], [0, 1.5]], t = [[0, 0], [1, 0], [.5, 1]];
    if (type === 'x') {
      g.poly([[x0, h, z1], [x1, h, z1], [x1, h + rh, zm], [x0, h + rh, zm]], q(L), c); g.poly([[x1, h, z0], [x0, h, z0], [x0, h + rh, zm], [x1, h + rh, zm]], q(L), c);
      const p = this.geo('plain', xm, zm); p.poly([[x1, h, z1], [x1, h, z0], [x1, h + rh, zm]], t, w); p.poly([[x0, h, z0], [x0, h, z1], [x0, h + rh, zm]], t, w);
    } else if (type === 'z') {
      g.poly([[x1, h, z1], [x1, h, z0], [xm, h + rh, z0], [xm, h + rh, z1]], q(D), c); g.poly([[x0, h, z0], [x0, h, z1], [xm, h + rh, z1], [xm, h + rh, z0]], q(D), c);
      const p = this.geo('plain', xm, zm); p.poly([[x0, h, z1], [x1, h, z1], [xm, h + rh, z1]], t, w); p.poly([[x1, h, z0], [x0, h, z0], [xm, h + rh, z0]], t, w);
    } else {
      const a = [xm, h + rh, zm]; g.poly([[x0, h, z1], [x1, h, z1], a], t, c); g.poly([[x1, h, z1], [x1, h, z0], a], t, c); g.poly([[x1, h, z0], [x0, h, z0], a], t, c); g.poly([[x0, h, z0], [x0, h, z1], a], t, c);
    }
  }
  building(b) {
    const { x0, x1, z0, z1, h, style, color, roof = 'flat', rh = 0, roofColor = '#6d6a68', shop = '', y0 = CURB } = b, r = this.r, c = col(color);
    this.prim(x0, x1, z0, z1, h, roof, rh); this.mapRects.push([x0, z0, x1 - x0, z1 - z0, h]);
    const gh = shop ? 4 : 0, bay = style === 'office' ? 3 : style === 'brick' ? 4 : 3.3, fl = style === 'office' ? 3.4 : style === 'brick' ? 4 : 3.3;
    for (const f of 'snew') {
      const len = f === 's' || f === 'n' ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / bay)), m = Math.max(1, Math.round((h - y0 - gh) / fl));
      this.face(style, f, x0, x1, y0 + gh, h, z0, z1, c, n / 2, m / 2, .82);
      if (shop) {
        this.face('shop', f, x0, x1, y0, y0 + gh, z0, z1, c, n / 2, 1, .8);
        if (shop.includes(f) && len > 6) { // szyld
          const k = r.int(0, SIGNS.length - 1), u = (k & 1) / 2, v = 1 - ((k >> 1) + 1) / 8, w = Math.min(5.6, len - 2), o = r.range(1, len - w - 1), e = .14, y = y0 + 3.15;
          const uv = [[u, v], [u + .5, v], [u + .5, v + .125], [u, v + .125]];
          const s = f === 's' ? [x0 + o, x0 + o + w, z1, z1 + e] : f === 'n' ? [x0 + o, x0 + o + w, z0 - e, z0] : f === 'e' ? [x1, x1 + e, z0 + o, z0 + o + w] : [x0 - e, x0, z0 + o, z0 + o + w];
          this.face('sign', f, s[0], s[1], y, y + .72, s[2], s[3], col('#ffffff'), 1, 1, 1, uv);
        }
      }
    }
    if (roof === 'flat') {
      this.face('plain', 't', x0, x1, 0, h, z0, z1, col(roofColor));
      const e = .3, ph = h + .45; // attyka
      for (const s of [[x0, x1, z0, z0 + e], [x0, x1, z1 - e, z1], [x0, x0 + e, z0, z1], [x1 - e, x1, z0, z1]]) this.box(s[0], s[1], h, ph, s[2], s[3], color, true, 1);
      const n = r.int(1, 3); for (let i = 0; i < n; i++) { const w = r.range(1.2, 3), d = r.range(1.2, 3), x = r.range(x0 + 1, x1 - w - 1), z = r.range(z0 + 1, z1 - d - 1); if (x > x0 && z > z0) this.box(x, x + w, h, h + r.range(.9, 2.4), z, z + d, r.pick(['#b9b4ac', '#8f9698', '#cbbfae'])); }
      if (h > 14) { const x = r.range(x0 + 2, x1 - 2), z = r.range(z0 + 2, z1 - 2); this.box(x, x + .12, h, h + 5, z, z + .12, '#4a4a4c', false); this.box(x - 1, x + 1.1, h + 4, h + 4.08, z, z + .1, '#4a4a4c', false); }
    } else {
      this.roofGeo(x0, x1, z0, z1, h, rh, roof, roofColor, color);
      if (roof !== 'p') for (let i = r.int(1, 2); i--;) { const x = r.range(x0 + 1, x1 - 2), z = r.range(z0 + 1, z1 - 2), t = this.H(x + .4, z + .4); this.box(x, x + .8, t - 1, Math.max(t, h) + 1.3, z, z + .8, '#9a5a45'); }
    }
    this.perches.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.min(x1 - x0, z1 - z0) / 2 - 1, roof: true });
  }
  tree(x, z, s = this.r.range(.8, 1.35)) { this.trees.push([x, z, s]); this.prim(x - .22, x + .22, z - .22, z + .22, 2.2 * s); }
  grass(x0, x1, z0, z1, hex = '#7fa04f') { this.face('plain', 't', x0, x1, 0, CURB + .02, z0, z1, col(hex)); }
  bench(x, z, alongX) { alongX ? this.box(x - .9, x + .9, CURB, .6, z - .25, z + .25, '#8a5a34') : this.box(x - .25, x + .25, CURB, .6, z - .9, z + .9, '#8a5a34'); }
  lamp(x, z) { (this.lamps ||= []).push([x, z]); this.box(x - .07, x + .07, CURB, 5.2, z - .07, z + .07, '#38403f', true, 1); this.box(x - .3, x + .3, 5.2, 5.55, z - .3, z + .3, '#f7e6b0', false, 1); }
  car(x, z, alongX) {
    const c = this.r.pick(['#c8402f', '#e9e4d8', '#2d5c86', '#40474b', '#e0a52b', '#5d8a6b', '#8a8f94']), L = 2.05, W = .88;
    const b = (l0, l1, w, y0, y1, h, s) => alongX ? this.box(x + l0, x + l1, y0, y1, z - w, z + w, h, s) : this.box(x - w, x + w, y0, y1, z + l0, z + l1, h, s);
    b(-L, L, W, .3, .9, c, true); b(-1.2, 1.1, W - .1, .9, 1.42, '#27343d', true); b(-1.1, 1, W - .14, 1.42, 1.47, c, false);
    for (const l of [-1.35, 1.2]) b(l - .33, l + .33, W + .03, 0, .62, '#1f1f21', false);
  }

  /* ----- plan miasta ----- */
  layout() {
    const r = this.r, special = { '0,0': 'rynek', '1,0': 'tenement', '-1,0': 'tenement', '0,1': 'tenement', '0,-1': 'tenement', '1,1': 'church', '-2,1': 'park', '2,-2': 'park', '-3,-3': 'park', '3,3': 'park', '-1,-2': 'market', '2,2': 'market', '-3,2': 'market', '3,-1': 'market', '0,3': 'market' };
    for (let i = -HALF_N; i <= HALF_N; i++) for (let j = -HALF_N; j <= HALF_N; j++) {
      const cx = i * PITCH, cz = j * PITCH, B = BLOCK / 2, ring = Math.max(Math.abs(i), Math.abs(j));
      const k = special[i + ',' + j] || (i >= 1 && j <= -2 ? 'office' : ring <= 2 ? 'tenement' : r() < .6 ? 'estate' : 'tenement');
      this.kind[i + ',' + j] = k;
      this.box(cx - B, cx + B, 0, CURB, cz - B, cz + B, '#b7b0a5', false, 1);
      this[k](cx, cz);
      for (const s of [-1, 1]) { this.lamp(cx + s * (B - .8), cz - s * 9); this.lamp(cx - s * 9, cz + s * (B - .8)); this.perches.push({ x: cx + s * (B - 1.6), z: cz + r.range(-12, 12), r: 1.3 }, { x: cx + r.range(-12, 12), z: cz + s * (B - 1.6), r: 1.3 }); }
    }
    this.streets();
  }
  row(cx, cz, side) { // pierzeja kamienic wzdłuż ulicy
    const r = this.r, E = 18, D = 10, horiz = side === 'n' || side === 's', a0 = horiz ? -E : -E + D, a1 = -a0, palette = ['#e8c07a', '#d98f6c', '#c9d2a8', '#e9d9bd', '#b9cbd0', '#d8a5a0', '#e3b25a', '#c97f63', '#efe3cf'];
    for (let a = a0; a < a1 - .1;) {
      let w = r.range(8, 13); if (a1 - a - w < 7) w = a1 - a;
      const h = r.int(3, 5) * 3.3 + 1.5 + CURB, o = { h, style: 'tenement', color: r.pick(palette), roof: r() < .8 ? (horiz ? 'x' : 'z') : 'flat', rh: r.range(2.6, 4.2), roofColor: r.pick(['#b5533a', '#a4462f', '#8a4a3a', '#6e5a55']), shop: side };
      if (horiz) this.building({ ...o, x0: cx + a, x1: cx + a + w, z0: side === 'n' ? cz - E : cz + E - D, z1: side === 'n' ? cz - E + D : cz + E });
      else this.building({ ...o, z0: cz + a, z1: cz + a + w, x0: side === 'w' ? cx - E : cx + E - D, x1: side === 'w' ? cx - E + D : cx + E });
      a += w;
    }
  }
  tenement(cx, cz) {
    const open = this.r() < .5 ? this.r.pick(['n', 's', 'e', 'w']) : ''; // czasem brakuje jednej pierzei
    for (const s of 'nsew') if (s !== open) this.row(cx, cz, s);
    this.grass(cx - 7.5, cx + 7.5, cz - 7.5, cz + 7.5); this.tree(cx - 3, cz + 2); this.tree(cx + 4, cz - 3);
    if (open) { const h = 'ns'.includes(open), s = 'ne'.includes(open) ? 1 : 1, o = (open === 'n' || open === 'w' ? -1 : 1) * 13; for (const k of [-9, 0, 9]) this.tree(cx + (h ? k : o), cz + (h ? o : k) * s); this.perches.push({ x: cx + (h ? 4 : o), z: cz + (h ? o : 4), r: 3 }); }
  }
  estate(cx, cz) {
    const r = this.r, v = r() < .5; this.grass(cx - 19, cx + 19, cz - 19, cz + 19);
    for (const s of [-1, 1]) {
      const h = r.pick([5, 5, 8, 11]) * 3.1 + CURB, o = { h, style: 'block', color: r.pick(['#f1e3c4', '#d5e2dc', '#f0cfb4', '#dfe0e6', '#e9dd9f']), roofColor: '#77736e' }, L = r.range(12, 17);
      this.building(v ? { ...o, x0: cx + s * 11 - 5, x1: cx + s * 11 + 5, z0: cz - L, z1: cz + L } : { ...o, z0: cz + s * 11 - 5, z1: cz + s * 11 + 5, x0: cx - L, x1: cx + L });
    }
    for (const k of [-12, -4, 5, 13]) this.tree(cx + (v ? r.range(-3, 3) : k), cz + (v ? k : r.range(-3, 3)));
    this.perches.push({ x: cx, z: cz, r: 4 });
  }
  office(cx, cz) {
    const r = this.r, h = r.range(34, 78), w = r.range(9, 12), ox = r.range(-5, 5), oz = r.range(-5, 5), c = r.pick(['#cfe0e8', '#e7ddcf', '#b7cbd2', '#d9e6df']);
    this.building({ x0: cx + ox - w - 1, x1: cx + ox + w + 1, z0: cz + oz - w - 1, z1: cz + oz + w + 1, h: 8, style: 'office', color: '#e9e4da', roofColor: '#8b8a86' });
    this.building({ x0: cx + ox - w + 2, x1: cx + ox + w - 2, z0: cz + oz - w + 2, z1: cz + oz + w - 2, y0: 8, h, style: 'office', color: c, roofColor: '#77797a' });
    if (h > 50) this.building({ x0: cx + ox - 4, x1: cx + ox + 4, z0: cz + oz - 4, z1: cz + oz + 4, y0: h, h: h + 9, style: 'office', color: c });
    for (const s of [-1, 1]) { this.tree(cx + s * 17, cz - 17); this.tree(cx + s * 17, cz + 17); }
    this.perches.push({ x: cx - 17, z: cz, r: 1.5 });
  }
  park(cx, cz) {
    const r = this.r; this.grass(cx - 19, cx + 19, cz - 19, cz + 19, '#8aad55');
    this.face('plain', 't', cx - 19, cx + 19, 0, CURB + .04, cz - 1.5, cz + 1.5, col('#d8c7a2')); this.face('plain', 't', cx - 1.5, cx + 1.5, 0, CURB + .05, cz - 19, cz + 19, col('#d8c7a2'));
    this.face('plain', 't', cx + 5, cx + 15, 0, CURB + .06, cz + 5, cz + 13, col('#5f97a8'));
    for (let i = 0; i < 20; i++) { const x = r.range(-18, 18), z = r.range(-18, 18); if (Math.abs(x) > 3 && Math.abs(z) > 3 && !(x > 4 && z > 4 && x < 16 && z < 14)) this.tree(cx + x, cz + z, r.range(1, 1.7)); }
    for (const s of [-1, 1]) { this.bench(cx + s * 7, cz + 2.4, true); this.bench(cx + 2.4, cz + s * 9, false); }
    this.perches.push({ x: cx, z: cz, r: 3 }, { x: cx - 10, z: cz, r: 1.4 }, { x: cx, z: cz + 12, r: 1.4 });
  }
  market(cx, cz) { // pawilon ze schodami na dach
    const H = 6 + CURB, z0 = cz - 15, z1 = cz + 1, x0 = cx - 15, x1 = cx + 13;
    this.building({ x0, x1, z0, z1, h: H, style: 'brick', color: '#c98a5e', roofColor: '#8d8a84', shop: 's' });
    for (let i = 0; i < 20; i++) this.box(x0 + 3 + i * .42, x0 + 3 + 8.4 + .6, CURB, CURB + (i + 1) * .3, z1, z1 + 2, i & 1 ? '#a9a49a' : '#b8b3a8');
    this.box(x0 + 11.4, x0 + 13.4, CURB, H, z1, z1 + 2, '#a9a49a'); // podest: z niego przez attykę na dach
    for (const x of [2, 7, 12]) for (const z of [8, 14]) this.stall(cx + x, cz + z);
    for (const x of [-16, -10, -4]) this.tree(cx + x, cz + 16);
    this.perches.push({ x: cx - 8, z: cz + 10, r: 4 }, { x: cx + 4, z: cz + 11, r: 1.6 });
  }
  stall(x, z) {
    const c = this.r.pick(['#d8553d', '#3f7f77', '#e0a52b']); this.box(x - 1.4, x + 1.4, CURB, 1.05, z - .7, z + .7, '#9a6a3e');
    for (let i = 0; i < 6; i++) this.box(x - 1.6 + i * .533, x - 1.6 + (i + 1) * .533, 2.3, 2.42, z - 1.1, z + 1.1, i & 1 ? '#fbf3e2' : c, false, 1);
    for (const a of [-1.45, 1.45]) this.box(x + a - .04, x + a + .04, CURB, 2.3, z - .9, z - .82, '#5a4a3a', false);
  }
  rynek(cx, cz) {
    const g = this; // bruk
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if ((i + j) & 1) g.face('plain', 't', cx - 20 + i * 4, cx - 16 + i * 4, 0, CURB + .02, cz - 20 + j * 4, cz - 16 + j * 4, col('#c9bda6'));
    g.building({ x0: cx - 12, x1: cx + 6, z0: cz - 14, z1: cz - 4, h: 11, style: 'tenement', color: '#e6b66b', roof: 'x', rh: 5, roofColor: '#4f7f74', shop: '' });
    g.building({ x0: cx + 6, x1: cx + 12, z0: cz - 12, z1: cz - 6, h: 30, style: 'brick', color: '#d98f6c', roof: 'p', rh: 9, roofColor: '#4f7f74' });
    for (const [f, a, b, c, d] of [['s', cx + 7.4, cx + 10.6, cz - 6, cz - 5.9], ['e', cx + 12, cx + 12.1, cz - 10.6, cz - 7.4]]) g.face('plain', f, a, b, 24, 27.2, c, d, col('#fbf3e2'));
    g.box(cx + 8.95, cx + 9.05, 25.6, 27, cz - 5.95, cz - 5.8, '#222222', false); g.box(cx + 9, cx + 10, 25.55, 25.68, cz - 5.95, cz - 5.8, '#222222', false);
    g.box(cx - 3.5, cx + 3.5, CURB, .75, cz + 5, cz + 12, '#a79f92'); g.face('plain', 't', cx - 3, cx + 3, 0, .77, cz + 5.5, cz + 11.5, col('#6fb0bf')); g.box(cx - .5, cx + .5, .7, 2.6, cz + 8, cz + 9, '#a79f92'); g.box(cx - 1.2, cx + 1.2, 2.6, 2.85, cz + 7.3, cz + 9.7, '#b8b0a2');
    for (const s of [-1, 1]) { g.bench(cx + s * 6, cz + 8.5, false); g.stall(cx + s * 14, cz + 4); g.stall(cx + s * 14, cz + 10); g.tree(cx + s * 17, cz + 17); }
    for (let i = 0; i < 3; i++) g.perches.push({ x: cx - 8 + i * 8, z: cz + 1, r: 2.4 }, { x: cx - 9 + i * 9, z: cz + 15, r: 2.6 });
  }
  church(cx, cz) {
    this.grass(cx - 19, cx + 19, cz - 19, cz + 19);
    this.building({ x0: cx - 6, x1: cx + 6, z0: cz - 10, z1: cz + 14, h: 14, style: 'brick', color: '#c4694c', roof: 'z', rh: 8, roofColor: '#7a3f35' });
    this.building({ x0: cx - 4, x1: cx + 4, z0: cz - 18, z1: cz - 10, h: 30, style: 'brick', color: '#c4694c', roof: 'p', rh: 16, roofColor: '#4f7f74' });
    for (const s of [-1, 1]) for (const z of [-14, -5, 5, 14]) this.tree(cx + s * 14, cz + z);
    this.perches.push({ x: cx + 10, z: cz, r: 2.5 });
  }
  streets() {
    const r = this.r, B = BLOCK / 2, W = LIMIT;
    this.ground = [W, '#5f6266']; const white = col('#e8e4d6');
    const mark = (x0, x1, z0, z1) => this.face('plain', 't', x0, x1, 0, .02, z0, z1, white);
    for (let i = -HALF_N; i <= HALF_N + 1; i++) for (let j = -HALF_N; j <= HALF_N; j++) {
      const s = (i - .5) * PITCH, m = j * PITCH;
      for (let k = -4; k < 4; k++) { mark(s - .08, s + .08, m + k * 4.6 + 1, m + k * 4.6 + 3.2); mark(m + k * 4.6 + 1, m + k * 4.6 + 3.2, s - .08, s + .08); }
      for (const e of [-1, 1]) for (let k = -3; k <= 3; k++) { const q = m + e * (B - 1.6); mark(s + k * 1.8 - .45, s + k * 1.8 + .45, q - 1.4, q + 1.4); mark(q - 1.4, q + 1.4, s + k * 1.8 - .45, s + k * 1.8 + .45); }
      for (const e of [-1, 1]) for (let k = -2; k <= 2; k++) { if (r() < .33) this.car(s + e * 6.7, m + k * 6.2, false); if (r() < .33) this.car(m + k * 6.2, s + e * 6.7, true); }
    }
  }

  /* ----- przystanki: wiaty przy krawężniku, z trzech stron zasłonięte, otwarte na ulicę ----- */
  busStops() {
    const r = rng(41), B = BLOCK / 2, L = 2.7, free = [];
    for (let i = -HALF_N; i <= HALF_N; i++) for (let j = -HALF_N; j <= HALF_N; j++) for (const side of 'nsew') for (const o of [-3.5, 0, 3.5]) {
      const h = side === 'n' || side === 's', s = side === 's' || side === 'e' ? 1 : -1, cx = i * PITCH, cz = j * PITCH, at = (l, d) => h ? [cx + l, cz + s * d] : [cx + s * d, cz + l];
      if (Math.abs(h ? cz + s * 29 : cx + s * 29) > LIMIT - 20) continue; let ok = true;
      for (let l = o - L - .6; l <= o + L + .6 && ok; l += .3) for (let d = B - 2.75; d <= B && ok; d += .25) { const [x, z] = at(l, d); if (this.H(x, z) > CURB + .01) ok = false; }
      for (let l = o - L; l <= o + L && ok; l += .4) for (let d = B; d <= B + 2.6; d += .3) { const [x, z] = at(l, d); if (this.H(x, z) > CURB + .3) ok = false; } // nie za zaparkowanym autem
      if (ok && !this.perches.some(p => { const [x, z] = at(o, B - 1.6); return !p.roof && Math.hypot(p.x - x, p.z - z) < L + p.r + .4; })) free.push({ h, s, o, at, k: r(), p: at(o, B - 1.4) });
    }
    free.sort((a, b) => a.k - b.k);
    for (const gap of [95, 70]) for (const f of free) { if (this.stops.length >= 18) break; if (this.stops.every(q => Math.hypot(q.x - f.p[0], q.z - f.p[1]) > gap)) this.busStop(f, L, B); }
  }
  busStop({ s, o, at }, L, B) {
    const span = (l0, l1, d0, d1) => { const [a, b] = at(o + l0, d0), [c, d] = at(o + l1, d1); return [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)]; };
    const put = (l0, l1, d0, d1, y0, y1, hex, low = .9) => { const [x0, x1, z0, z1] = span(l0, l1, d0, d1); this.box(x0, x1, y0, y1, z0, z1, hex, false, low); };
    const wall = (l0, l1, d0, d1) => { const [x0, x1, z0, z1] = span(l0, l1, d0, d1); this.prim(x0, x1, z0, z1, ROOF + ROOF_T); this.solids.push([x0, x1, CURB, ROOF, z0, z1]); };
    const D0 = B - 2.6, D1 = B - .15, dark = '#2f3b40';
    wall(-L, L, D0, D0 + .2); wall(-L, -L + .2, D0, D1 - .45); wall(L - .2, L, D0, D1 - .45);
    put(-L, L, D0 + .02, D0 + .14, CURB, ROOF, '#8fa7ad'); put(-L, L, D0, D0 + .18, CURB, .5, dark); put(-L, L, D0 + .14, D0 + .17, 1.75, 1.95, '#1f5fa8'); // tył
    for (const k of [-1, 0, 1]) put(k * (L - .06) - .06, k * (L - .06) + .06, D0, D0 + .19, CURB, ROOF, dark);
    for (const [k, a, b] of [[-1, '#d8553d', '#f3e3c0'], [1, '#e0a52b', '#24466e']]) { const e = k * (L - .1); put(e - .09, e + .09, D0 + .1, D1 - .45, CURB, ROOF, dark); put(e - .11, e + .11, D0 + .4, D1 - .65, .55, 2.35, a); put(e - .12, e + .12, D0 + .6, D1 - .85, .9, 1.5, b); } // boki z plakatem
    put(-L + .5, L - .5, D0 + .25, D0 + .62, .5, .58, '#9a6a3e'); for (const k of [-1.7, 0, 1.7]) put(k - .05, k + .05, D0 + .3, D0 + .55, CURB, .5, dark, 1); { const [x0, x1, z0, z1] = span(-L + .5, L - .5, D0 + .25, D0 + .62); this.prim(x0, x1, z0, z1, .58); }
    { const [x0, x1, z0, z1] = span(-L - .1, L + .1, D0 - .05, D1 + .09); this.face('plain', 'b', x0, x1, ROOF, ROOF + ROOF_T, z0, z1, col('#7d9a93')); } // spód: bez niego dach od dołu jest przezroczysty
    put(-L - .1, L + .1, D0 - .05, D1 + .05, ROOF, ROOF + ROOF_T, '#2c6e63', 1); put(-L - .1, L + .1, D1 + .05, D1 + .09, ROOF - .1, ROOF + ROOF_T + .04, '#f3e3c0', 1);
    const [x0, x1, z0, z1] = span(-L - .1, L + .1, D0 - .05, D1 + .09); this.prim(x0, x1, z0, z1, ROOF + ROOF_T).over = ROOF - .15; this.solids.push([x0, x1, ROOF, ROOF + ROOF_T, z0, z1]);
    // znak: niebieska tablica z autobusem
    put(L + .32, L + .4, D1 - .1, D1 - .02, CURB, 3.1, '#6d7478', 1); for (const [a, b, c, d, y, Y, q] of [[.02, .7, -.12, 0, 2.5, 3.18, '#1f5fa8'], [.12, .6, -.14, .02, 2.72, 3.05, '#ffffff'], [.17, .55, -.15, .03, 2.86, 2.98, '#1f5fa8'], [.18, .27, -.14, .02, 2.62, 2.74, '#ffffff'], [.45, .54, -.14, .02, 2.62, 2.74, '#ffffff']]) put(L + a, L + b, D1 + c, D1 + d, y, Y, q, 1);
    const n = this.stops.length, [x, z] = at(o, B - 1.4), [fx, fz] = at(o, B + 4.5);
    this.stops.push({ n, x, z, x0, x1, z0, z1, front: { x: fx, z: fz } });
  }

  /* ----- co widać: kwartały zasłonięte bliższymi budynkami nie trafiają do karty ----- */
  sightInit() {
    this.blocks = []; const by = {}; for (const [x, z, w, d, h] of this.mapRects) (by[blockOf(x + w / 2, z + d / 2)] ||= []).push([x, x + w, z, z + d, h - .05]);
    for (let k = 0; k < SIDE * SIDE; k++) { const cx = ((k / SIDE | 0) - HALF_N) * PITCH, cz = (k % SIDE - HALF_N) * PITCH, m = PITCH / 2 + 3; this.blocks.push({ k, x0: cx - m, x1: cx + m, z0: cz - m, z1: cz + m, cx, cz, top: this.tops[k] || 1, parts: this.parts[k], trees: this.inBlock[k], walls: by[k] || [], near: 0, seen: true }); }
    this.order = [...this.blocks]; this.hor = new Float32Array(BINS); this.eye = { x: 1e9, y: 0, z: 0, far: 0, lod: 0 };
  }
  /** Ustawia widoczne kwartały i drzewa dla oka w punkcie e (w goglach także dla e2); dalej niż far jest już tylko mgła. */
  see(e, far = Infinity, lod = 1, e2 = null) {
    const E = this.eye; if (Math.abs(e.x - E.x) + Math.abs(e.y - E.y) + Math.abs(e.z - E.z) < .02 && E.far === far && E.lod === lod) return; E.x = e.x; E.y = e.y; E.z = e.z; E.far = far; E.lod = lod;
    for (const b of this.blocks) b.now = false; this.sweep(e, far); if (e2) this.sweep(e2, far); for (const b of this.blocks) this.show(b, b.now);
    this.far.visible = Math.max(Math.abs(e.x), Math.abs(e.z)) + far > LIMIT + 15;
    const T = this.treeMesh, D = 3600 * lod * lod; for (let i = 0; i < this.trees.length; i++) { const t = this.trees[i]; if (!this.blocks[t[3]].seen) continue; const dx = t[0] - e.x, dz = t[1] - e.z, far = dx * dx + dz * dz > D; if (far !== t[4]) { t[4] = far; T.setGeometryIdAt(i, far ? T.low : T.high); } }
  }
  sweep({ x, y, z }, far) {
    const hor = this.hor.fill(-1e9);
    for (const b of this.order) { const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1); b.near = dx * dx + dz * dz; }
    this.order.sort((a, b) => a.near - b.near);
    for (const b of this.order) {
      const d = Math.sqrt(b.near); if (d >= far) return; if (d < 1) b.now = true;
      if (!b.now) {
        span(b.x0, b.x1, b.z0, b.z1, x, z); const up = b.top - y, fx = Math.max(x - b.x0, b.x1 - x), fz = Math.max(z - b.z0, b.z1 - z), s = up > 0 ? up / d : up / Math.sqrt(fx * fx + fz * fz);
        for (let i = Math.floor(SP[0]), n = Math.floor(SP[1] + 1); i <= n; i++) if (s > hor[mod(i)]) { b.now = true; break; }
      }
      for (const w of b.walls) { // budynek zakrywa za sobą wszystko poniżej linii dachu
        if (x > w[0] && x < w[1] && z > w[2] && z < w[3]) continue; span(w[0], w[1], w[2], w[3], x, z); const up = w[4] - y;
        for (let i = Math.ceil(SP[0]), n = Math.floor(SP[1]); i <= n; i++) { const j = mod(i); if (cross(w, x, z, j, up > 0)) { const s = up / Math.max(SP[2], .01); if (s > hor[j]) hor[j] = s; } }
      }
    }
  }
  show(b, on) { if (b.seen === on) return; b.seen = on; for (const [m, id] of b.parts) m.setVisibleAt(id, on); for (const id of b.trees) this.treeMesh.setVisibleAt(id, on); }
  /** Czy rzecz w (x, z), sięgająca wysokości top, stoi w kwartale, którego teraz w ogóle nie widać. */
  hides(x, z, top) { const b = this.blocks[blockOf(x, z)]; return !b.seen && top <= b.top && x > b.x0 + 2 && x < b.x1 - 2 && z > b.z0 + 2 && z < b.z1 - 2; }
  /** Do liczenia cienia: wszystko widoczne. */
  seeAll() { for (const b of this.blocks) this.show(b, true); this.eye.x = 1e9; }

  /* ----- siatki ----- */
  finish() {
    const mats = { plain: new THREE.MeshLambertMaterial({ vertexColors: true }), sign: new THREE.MeshLambertMaterial({ map: signTexture(), vertexColors: true }) };
    this.lit = []; for (const k in FACADES) { mats[k] = new THREE.MeshLambertMaterial({ map: FACADES[k](), vertexColors: true }); if (GLOW[k]) { mats[k].emissive.set('#ffbe62'); mats[k].emissiveMap = GLOW[k](); mats[k].emissiveIntensity = 0; this.lit.push(mats[k]); } }
    { const [W, c] = this.ground, g = new Geo(); g.poly([[-W, 0, W], [W, 0, W], [W, 0, -W], [-W, 0, -W]], [[0, 0], [1, 0], [1, 1], [0, 1]], col(c)); const m = new THREE.Mesh(g.build(), mats.plain.clone()); m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 1; this.group.add(m); } // jezdnia na końcu: większość zasłania reszta
    this.tops = []; this.parts = Array.from({ length: SIDE * SIDE }, () => []);
    for (const mat in this.geos) { // jedno wywołanie rysowania na materiał, a w nim tylko widoczne kwartały
      const list = Object.entries(this.geos[mat]), V = list.reduce((n, [, g]) => n + g.p.length / 3, 0), I = list.reduce((n, [, g]) => n + g.i.length, 0), m = new THREE.BatchedMesh(list.length, V, I, mats[mat]);
      for (const [k, g] of list) { const id = m.addInstance(m.addGeometry(g.build())); this.parts[k].push([m, id]); let top = 0; for (let i = 1; i < g.p.length; i += 3) if (g.p[i] > top) top = g.p[i]; this.tops[k] = Math.max(this.tops[k] || 0, top); }
      m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = mats[mat].map ? -1 : 0; this.group.add(m); // najpierw fasady: zasłaniają najwięcej
    }
    this.geos = null;
    // drzewa
    const tree = detail => {
      const parts = [], push = (g, hex, j = 0) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, c = new Float32Array(p.count * 3), k = col(hex); for (let i = 0; i < p.count; i++) { const s = .72 + .28 * clamp((p.getY(i) - 1.5) / 4, 0, 1) + (j ? ((i / 3 | 0) * 7 % 5) * .02 : 0); c[i * 3] = k.r * s; c[i * 3 + 1] = k.g * s; c[i * 3 + 2] = k.b * s; } parts.push([p.array, c]); };
      push(new THREE.CylinderGeometry(.13, .2, 2.4, detail ? 5 : 3, 1, true).translate(0, 1.2, 0), '#7a5636');
      for (const [x, y, z, s] of [[0, 3.4, 0, 1.55], [.7, 4.3, .3, 1.1], [-.6, 4.1, -.5, 1.05]]) push(new THREE.IcosahedronGeometry(detail ? s : s * 1.07, detail).translate(x, y, z), '#7fa348', 1);
      const n = parts.reduce((a, p) => a + p[0].length, 0), P = new Float32Array(n), C = new Float32Array(n); let o = 0; for (const [p, c] of parts) { P.set(p, o); C.set(c, o); o += p.length; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeVertexNormals(); return g;
    }, near = tree(1), low = tree(0), N0 = this.trees.length, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    const tm = this.treeMesh = new THREE.BatchedMesh(N0, near.attributes.position.count + low.attributes.position.count, 0, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); tm.high = tm.addGeometry(near); tm.low = tm.addGeometry(low);
    const inBlock = Array.from({ length: SIDE * SIDE }, () => []);
    this.trees.forEach((t, i) => { const [x, z, s] = t, k = blockOf(x, z); tm.addInstance(tm.high); M.compose(new THREE.Vector3(x, CURB, z), Q.setFromAxisAngle(Y, i * 2.4), new THREE.Vector3(s, s * (1 + (i % 3) * .1), s)); tm.setMatrixAt(i, M); tm.setColorAt(i, new THREE.Color().setHSL(.0, 0, 1).lerp(col(['#ffffff', '#ffe2a0', '#d8ffd0', '#ffc890'][i % 4]), .55)); t[3] = k; t[4] = false; inBlock[k].push(i); this.tops[k] = Math.max(this.tops[k] || 0, 5.6 * s * 1.2 + CURB); });
    this.inBlock = inBlock; tm.castShadow = tm.receiveShadow = true; tm.frustumCulled = false; this.group.add(tm);
    // przedmieścia za granicą mapy: tylko tło
    const r = rng(99), N = 420, far = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), new THREE.MeshLambertMaterial(), N);
    for (let i = 0; i < N; i++) { const a = r() * 6.283, d = r.range(LIMIT + 40, 620), side = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); M.compose(new THREE.Vector3(Math.cos(a) * d / side, -.1, Math.sin(a) * d / side), Q.identity(), new THREE.Vector3(r.range(14, 34), r.range(8, 34) + (r() < .08 ? 40 : 0), r.range(14, 34))); far.setMatrixAt(i, M); far.setColorAt(i, col(r.pick(['#d9b48c', '#c9c2b4', '#cf9a7c', '#b9c3c4']))); }
    far.frustumCulled = false; this.far = far; this.group.add(far);
    const land = new THREE.Mesh(new THREE.CircleGeometry(900, 40).rotateX(-Math.PI / 2).translate(0, -.12, 0), new THREE.MeshLambertMaterial({ color: '#8d9a63' })); this.group.add(land);
  }
}

/** Niebo późnego popołudnia jako tło równoprostokątne. */
export function skyTexture() {
  const t = tex(2048, 1024, (g, W, H) => {
    const k = g.createLinearGradient(0, 0, 0, H * .56); k.addColorStop(0, '#2f7fb8'); k.addColorStop(.5, '#7dbbd8'); k.addColorStop(.86, '#f3dcb4'); k.addColorStop(1, '#f6cf9c');
    g.fillStyle = k; g.fillRect(0, 0, W, H); g.fillStyle = '#cbb58f'; g.fillRect(0, H * .56, W, H);
    const r = rng(5);
    for (let c = 0; c < 34; c++) { const x = r() * W, y = H * r.range(.2, .44), s = r.range(.5, 1.5) * (y / H + .35); for (let i = 0; i < 16; i++) { const px = x + r.range(-120, 120) * s, py = y + r.range(-16, 8) * s, q = r.range(18, 52) * s, a = g.createRadialGradient(px, py - q * .2, 0, px, py, q); a.addColorStop(0, 'rgba(255,250,238,.5)'); a.addColorStop(1, 'rgba(255,240,220,0)'); g.fillStyle = a; for (const o of [-W, 0, W]) { g.setTransform(1, 0, 0, 1, o, 0); g.fillRect(px - q, py - q, q * 2, q * 2); } g.setTransform(1, 0, 0, 1, 0, 0); } }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.mapping = THREE.EquirectangularReflectionMapping; return t;
}
