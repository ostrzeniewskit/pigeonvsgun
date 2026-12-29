// Fizyka postaci oraz komputerowi gracze.
import { clamp, damp, lerp, dirOf, yawOf, wrapAngle, turnTo, dist3 } from './util.js';
import { LIMIT, PITCH } from './city.js';

export const RULES = { lives: 3, hp: 100, peck: 40, innocent: 6, reload: 1.15, bullet: 230, respawn: 4, round: 300, peckRange: 1.9, peckGap: .55, poop: 50, assist: 5, dropGap: 3, dropG: 14 };
// Broń: 0 wiatrówka (jeden śrut, daleko), 1 strzelba (dużo śrutu, szeroko, blisko), 2 szybkostrzelna (gdy strzelców jest mniej niż gołębi).
export const WEAPONS = [
  { name: 'Wiatrówka', pellets: 1, spread: 0, range: 260, speed: 230, reload: 1.15, radius: .42, zoom: 17, kick: 1 },
  { name: 'Strzelba', pellets: 10, spread: .085, range: 30, speed: 150, reload: 1.9, radius: .3, zoom: 54, kick: 2.4 },
  { name: 'Szybkostrzelna', pellets: 1, spread: .004, range: 150, speed: 230, reload: .3, radius: .36, zoom: 32, kick: .55 },
];
// Szybkostrzelna po podniesieniu broni poległych strzelców (0, 1, 2 sztuki): śruty w wachlarzu, środkowy zawsze leci prosto.
const BEST = [{}, { pellets: 3, spread: .03, range: 220, kick: .75 }, { pellets: 5, spread: .042, range: 220, kick: .95 }].map(o => ({ ...WEAPONS[2], ...o }));
export const gunOf = (w, lvl = 0) => w === 2 ? BEST[lvl === 1 || lvl === 2 ? lvl : 0] : WEAPONS[w] || WEAPONS[0];
export const gunLvl = a => Math.min(2, a.got?.length || 0);
// Umiejętności: gołąb przyzywa chmarę, strzelec na chwilę widzi graczy. first = kiedy gotowa po starcie rundy.
export const SKILL = { g: { name: 'Chmara', gap: 45, first: 12, dur: 12 }, s: { name: 'Bystre oko', gap: 45, first: 20, dur: 10 } };
export const EYE = 1.62, EYE_LOW = 1.02;
// Kucnięcie: strzelec na dur sekund całkiem znika gołębiom z mapy. Przystanek: na krótko widzą tylko koło o promieniu r, w którym gdzieś stoi (środek najwyżej off od niego).
export const HIDE = { dur: 10, gap: 60, first: 10, speed: 2.2 }, STOP = { dur: 5, gap: 60, r: 40, off: 30 };
export const eyeOf = a => a.eye || EYE;

export function makeActor(id, role, name = '', ai = false) {
  return { id, role, name, ai, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, face: 0, ground: true, mode: 0, peck: 0, peckT: -9, stam: 1, hp: RULES.hp, lives: RULES.lives, score: 0, dirt: 0, dropT: -9, dead: false, safe: 0, reload: 0, w: 0, speed: 0, back: 0 };
}
export function stepPigeon(a, c, dt, city) {
  const turn = wrapAngle(c.yaw - a.yaw); a.yaw = c.yaw; a.pitch = c.pitch;
  const d = dirOf(c.yaw, c.pitch), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  if (a.ground) {
    let mx = -Math.sin(c.yaw) * c.fwd + rx * c.side, mz = -Math.cos(c.yaw) * c.fwd + rz * c.side; const l = Math.hypot(mx, mz), sp = c.boost ? 3.4 : 1.7;
    a.vx = a.vz = 0; a.roll = 0; a.mode = 0; a.stam = Math.min(1, a.stam + dt * .25); a.speed = 0;
    if (l > .15) {
      mx /= l; mz /= l; a.face = turnTo(a.face, yawOf(mx, mz), dt * 9); a.mode = 1; a.speed = sp;
      const nx = clamp(a.x + mx * sp * dt, -LIMIT, LIMIT), nz = clamp(a.z + mz * sp * dt, -LIMIT, LIMIT);
      if (city.H(nx, a.z, a.y) < a.y + .4) a.x = nx; if (city.H(a.x, nz, a.y) < a.y + .4) a.z = nz;
    }
    const h = city.H(a.x, a.z, a.y); if (h < a.y - .5) { a.ground = false; a.vx = mx * 3; a.vz = mz * 3; a.vy = 0; } else a.y = h;
    if (c.up > .2) { a.ground = false; a.vy = 5.5; a.vx = d.x * 4 * Math.max(0, c.fwd); a.vz = d.z * 4 * Math.max(0, c.fwd); a.y += .05; }
    return;
  }
  // Tryby lotu: 2 macha (słychać), 3 szybuje (cicho), 4 szybuje ze złożonymi skrzydłami: Shift w szybowaniu, szybko i cicho, ale traci wysokość.
  const pushes = c.fwd > .1 || c.fwd < -.1, tuck = !!c.boost && c.up <= .1 && c.fwd > -.1 && a.speed > (a.mode === 4 ? 5 : 7) && (pushes ? d.y < .05 && a.vy < (a.mode === 4 ? -1 : -1.6) : true);
  const boost = c.boost && c.fwd > 0 && !a.tired && !tuck; a.stam = clamp(a.stam + dt * (boost ? -.34 : .16), 0, 1); if (a.stam < .02) a.tired = true; else if (a.stam > .3) a.tired = false;
  const sp = c.fwd > .1 ? (tuck ? a.ai ? 20 : lerp(18, 27, clamp(-d.y / .6, 0, 1)) : boost ? 20 : 11.5) * lerp(.6, 1, Math.min(1, c.fwd)) : c.fwd < -.1 ? 2 : tuck ? 16 : 8;
  let wx = d.x * sp + rx * c.side * 5, wy = d.y * sp, wz = d.z * sp + rz * c.side * 5; if (c.fwd <= .1) wy = Math.min(wy, 0) - (c.fwd < -.1 ? .8 : tuck ? 3.2 : 1.3); wy += c.up * 6.5; wy = clamp(wy, tuck ? -26 : -22, 7.5);
  a.vx = damp(a.vx, wx, 2.8, dt); a.vy = damp(a.vy, wy, 3.4, dt); a.vz = damp(a.vz, wz, 2.8, dt);
  const nx = a.x + a.vx * dt, nz = a.z + a.vz * dt;
  const hx = Math.max(city.H(nx, a.z, a.y), city.H((a.x + nx) / 2, a.z, a.y)); if (Math.abs(nx) > LIMIT || hx > a.y + .7) a.vx *= -.15; else a.x = nx;
  const hz = Math.max(city.H(a.x, nz, a.y), city.H(a.x, (a.z + nz) / 2, a.y)); if (Math.abs(nz) > LIMIT || hz > a.y + .7) a.vz *= -.15; else a.z = nz;
  const y0 = a.y, top = city.ceil(a.x, y0, a.z, .66); a.y += a.vy * dt; if (a.y > top) { a.y = top; a.vy = Math.min(0, a.vy); } if (a.y > 118) { a.y = 118; a.vy = Math.min(0, a.vy); }
  const h = city.H(a.x, a.z, y0); a.speed = Math.hypot(a.vx, a.vy, a.vz);
  if (a.y <= h) { a.y = h; if (a.vy < 1) { if (a.speed < 10 || c.fwd <= .1) { a.ground = true; a.face = c.yaw; } a.vy = Math.max(0, a.vy); } }
  a.face = turnTo(a.face, c.yaw, dt * 10); a.roll = damp(a.roll, clamp(turn / Math.max(dt, .004) * .28, -.8, .8), 6, dt);
  a.mode = tuck ? 4 : a.vy < -1.6 || (c.fwd <= .1 && c.up <= .1 && c.fwd > -.1) ? 3 : 2;
}
// Bunny hop jak w CS: w powietrzu nie ma tarcia, a strafe dodaje prędkość tylko w bok od kierunku lotu (iloczyn skalarny do BHOP.cap).
// Skręcanie w stronę strafe'u rozpędza, zbyt szybkie hamuje. Skok w chwili lądowania (okno buf/late) zachowuje całą prędkość, trzymana spacja tylko część.
export const BHOP = { run: 8, accel: 40, cap: 1, max: 13, buf: .12, late: .08, keep: .65, slide: 5.2 };
export function stepHunter(a, c, dt, city) {
  a.yaw = c.yaw; a.pitch = c.pitch; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); let mx = -s * c.fwd + k * c.side, mz = -k * c.fwd - s * c.side; const l = Math.hypot(mx, mz), sp = (a.cr ? Math.min(HIDE.speed, c.aim ? 1.6 : 9) : c.boost && !c.aim ? BHOP.run : c.aim ? 2.4 : 4.8) * Math.min(1, l);
  a.eye = damp(a.eye || EYE, a.cr ? EYE_LOW : EYE, 12, dt);
  if (l > .01) { mx /= l; mz /= l; } const press = c.tapJ || c.jump && !a.jp, B = BHOP; a.jp = c.jump; a.jb = press ? B.buf : Math.max(0, (a.jb || 0) - dt); a.gt = a.ground ? (a.gt || 0) + dt : 0;
  if (a.ground && (c.jump || a.jb > 0)) {
    const v = Math.hypot(a.vx, a.vz), fresh = a.gt < B.late; let to = Math.min(v, B.max); if (fresh && a.jb <= 0 && !c.auto && v > B.run) to = B.run + (to - B.run) * B.keep;
    if (v > .01) { a.vx *= to / v; a.vz *= to / v; } a.vy = 5; a.ground = false; a.jb = 0; a.cr = false;
  }
  if (a.ground) { const fast = Math.hypot(a.vx, a.vz) > B.run + .3, g = fast ? (a.gt < .05 ? 0 : B.slide) : 12; a.vx = damp(a.vx, mx * sp, g, dt); a.vz = damp(a.vz, mz * sp, g, dt); }
  else if (l > .01) { const add = B.cap * Math.min(1, l) - (a.vx * mx + a.vz * mz); if (add > 0) { const q = Math.min(add, B.accel * dt); a.vx += mx * q; a.vz += mz * q; } }
  const v = Math.hypot(a.vx, a.vz); if (v > B.max) { a.vx *= B.max / v; a.vz *= B.max / v; } a.speed = Math.min(v, B.max);
  moveHunter(a, a.vx * dt, a.vz * dt, city);
  const h = foot(a.x, a.z, city, a.y);
  if (a.ground) { if (h < a.y - .6) a.ground = false; else a.y = Math.abs(h - a.y) < .02 ? h : damp(a.y, h, 22, dt); }
  if (!a.ground) { const top = city.ceil(a.x, a.y, a.z, 1.8); a.vy -= 14 * dt; a.y += a.vy * dt; if (a.y > top) { a.y = Math.max(h, top); a.vy = Math.min(0, a.vy); } if (a.y <= h) { a.y = h; a.vy = 0; a.ground = true; a.gt = 0; } }
}
const foot = (x, z, city, y) => { const r = .28; return Math.max(city.H(x, z, y), city.H(x + r, z, y), city.H(x - r, z, y), city.H(x, z + r, y), city.H(x, z - r, y)); };
export function moveHunter(a, dx, dz, city) { const st = a.ground ? .58 : .3; const nx = clamp(a.x + dx, -LIMIT, LIMIT); if (foot(nx, a.z, city, a.y) <= a.y + st) a.x = nx; else a.vx = 0; const nz = clamp(a.z + dz, -LIMIT, LIMIT); if (foot(a.x, nz, city, a.y) <= a.y + st) a.z = nz; else a.vz = 0; }

export const ctl = () => ({ yaw: 0, pitch: 0, fwd: 0, side: 0, up: 0, boost: false, jump: false, aim: false, fire: false, peck: false, drop: false, skill: false, tapJ: false, tapC: false });

/** Gdzie spadnie kupa zrzucona teraz: tor z prędkością ptaka i grawitacją. */
export function dropPoint(a, city, floor = -1) {
  const vx = a.vx * .85, vz = a.vz * .85; let x = a.x, y = a.y + .1, z = a.z, vy = Math.min(0, a.vy * .5), t = 0;
  for (; t < 6; t += .04) { vy -= RULES.dropG * .04; const was = y; x += vx * .04; y += vy * .04; z += vz * .04; if (y <= Math.max(floor, city.H(x, z, was))) break; }
  return { x, y, z, t };
}

/** Lot do punktu z omijaniem budynków; zwraca odległość. */
export function flyTo(a, c, T, dt, city, rate = 3) {
  const dx = T.x - a.x, dz = T.z - a.z, dy = T.y - a.y, h = Math.hypot(dx, dz), D = Math.hypot(h, dy);
  c.yaw = turnTo(c.yaw, yawOf(dx, dz), rate * dt); c.fwd = h > .6 || Math.abs(dy) > 2 ? 1 : 0; c.side = 0; let p = Math.atan2(dy, h + .01), up = 0;
  const f = dirOf(c.yaw, 0); let need = -1; for (const q of [2.5, 5, 9, 14]) if (q < h + 1.5) need = Math.max(need, city.H(a.x + f.x * q, a.z + f.z * q, a.y) + (a.y < 2.4 ? .6 : 1.6) - a.y);
  if (need > 0) { p = 1.0; up = 1; if (need > 5) c.fwd = -1; } c.pitch = clamp(p, -1.2, 1.2); c.up = a.ground ? 1 : up; if (D < 5 && need <= 0) c.fwd = Math.min(c.fwd, .3); return D;
}

/** Gołąb sterowany przez komputer: krąży, siada niedaleko, udaje, a potem nurkuje. */
export class PigeonAI {
  constructor() { this.c = ctl(); this.st = 'roam'; this.until = 0; this.goal = null; }
  think(a, W, dt) {
    const { t, city, foes } = W, c = this.c; c.peck = c.drop = c.skill = false; c.boost = false; c.up = 0;
    const H = foes.filter(f => !f.dead).sort((p, q) => dist3(p, a) - dist3(q, a))[0];
    if (a.fresh) { a.fresh = false; this.st = 'roam'; this.goal = null; c.yaw = a.yaw; }
    if (!H) { c.fwd = 0; return c; }
    const near = (lo, hi) => { let g; for (let i = 0; i < 20; i++) { const an = Math.random() * 6.283, d = lerp(lo, hi, Math.random()), x = clamp(H.x + Math.cos(an) * d, -LIMIT + 9, LIMIT - 9), z = clamp(H.z + Math.sin(an) * d, -LIMIT + 9, LIMIT - 9); g = { x, z, y: city.H(x, z) }; if (g.y < 26) break; } return g; };
    if (this.st === 'roam') {
      this.goal ||= near(28, 55); const D = flyTo(a, c, { ...this.goal, y: this.goal.y + (Math.hypot(this.goal.x - a.x, this.goal.z - a.z) > 6 ? 5 : -.5) }, dt, city);
      if (a.ground && D < 9) { c.up = 0; this.st = 'sit'; this.until = t + 6 + Math.random() * 12; } else if (t > (this.stuck ||= t + 40)) { this.goal = near(28, 55); this.stuck = 0; }
    } else if (this.st === 'sit') {
      this.stuck = 0; const w = Math.floor(t / 1.6 + a.x); c.fwd = w % 3 === 0 ? 1 : 0; if (w !== this.w) { this.w = w; c.yaw += (Math.random() - .5) * 3; } if (w % 3 === 1 && Math.random() < dt * 2) c.peck = true;
      if (t > this.until) { this.goal = null; if (Math.random() < .2) { this.st = 'bomb'; this.until = t + 13; } else if (Math.random() < .6 || dist3(H, a) < 20) { this.st = 'dive'; this.via = null; this.until = t + 14; this.n = 1 + (Math.random() * 2 | 0); c.skill = Math.random() < .3; } else this.st = 'roam'; }
    } else if (this.st === 'bomb') { // nalot: przelot nad głową strzelca i zrzut
      flyTo(a, c, { x: H.x, y: H.y + 10, z: H.z }, dt, city, 3); if (!a.ground) c.fwd = Math.max(c.fwd, .8); const p = dropPoint(a, city, H.y + 1.6);
      if (!a.ground && a.y > H.y + 4 && Math.hypot(p.x - H.x - (H.vx || 0) * p.t * .6, p.z - H.z - (H.vz || 0) * p.t * .6) < .9 && t - a.dropT > RULES.dropGap) { c.drop = true; this.st = 'flee'; this.goal = near(45, 75); this.until = t + 7; }
      if (t > this.until) { this.st = 'flee'; this.goal = near(45, 75); this.until = t + 6; }
    } else if (this.st === 'dive') {
      // strzelec pod wiatą: najpierw nisko od strony ulicy, dopiero potem pod dach
      const s = city.under(H.x, H.y + 1, H.z), out = s && !(a.y < 2.2 && (city.under(a.x, a.y, a.z) === s || Math.hypot(a.x - s.front.x, a.z - s.front.z) < 3)) && this.via !== s; if (s && !out) this.via = s; else if (!s) this.via = null;
      const dist = flyTo(a, c, out ? { x: s.front.x, y: 1.3, z: s.front.z } : { x: H.x, y: H.y + (s ? 1 : 1.5), z: H.z }, dt, city, 4), D = out ? 99 : dist; c.boost = D < 26 && D > 5; if (a.ground && D > 2.5) c.up = 1;
      if (D < RULES.peckRange && t - a.peckT > .8) { c.peck = true; if (--this.n <= 0) { this.st = 'flee'; this.goal = near(45, 75); this.until = t + 7; } } if (t > this.until) { this.st = 'flee'; this.goal = near(45, 75); this.until = t + 6; }
    } else { c.boost = true; const D = flyTo(a, c, { ...this.goal, y: this.goal.y + 9 }, dt, city); c.boost = D > 12; if (D < 8 || t > this.until) { this.st = 'roam'; this.goal = null; } }
    return c;
  }
}
/** Strzelec sterowany przez komputer: patroluje, podejrzewa tych, którzy lecą prosto na niego. */
export class HunterAI {
  constructor() { this.c = ctl(); this.sus = new Map(); this.goal = null; this.look = 0; this.wait = 0; }
  think(a, W, dt) {
    const { t, city, foes } = W, c = this.c, eye = { x: a.x, y: a.y + eyeOf(a), z: a.z }; c.fire = c.jump = c.aim = c.skill = c.tapC = false; let best = null, bs = 1;
    if (a.cr ? !a.hid : !!this.wait && t > (a.hideAt ?? Infinity) && Math.random() < dt * .15) c.tapC = true;
    if (a.fresh) { a.fresh = false; this.sus.clear(); this.goal = null; c.yaw = a.yaw; }
    for (const f of foes) {
      const D = Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z); let s = this.sus.get(f.id) || 0;
      if (f.dead || D > (W.sight || 75)) s = 0; else {
        const d = { x: (f.x - eye.x) / D, y: (f.y + .3 - eye.y) / D, z: (f.z - eye.z) / D }, see = city.ray(eye, d, D) >= D - .5, front = Math.abs(wrapAngle(yawOf(d.x, d.z) - c.yaw)) < 1.25;
        const fv = -(f.vx * d.x + f.vy * d.y + f.vz * d.z), fly = f.mode >= 2;
        if (see && (front || D < 5)) s += dt * .8 * ((fly && fv > 5 ? .55 : .02) * (D < 35 ? 1.5 : .7) + (D < 9 ? 1.1 : 0)) * (W.hidden(f.id) ? .55 : 1) + dt * .8 * ( + (f.speed > 15 ? .6 : 0) - (!fly && D > 9 ? .1 : 0) - .06); else s -= dt * .25;
      }
      s = clamp(s, 0, 2); this.sus.set(f.id, s); if (s > bs) { bs = s; best = f; }
    }
    c.boost = false; if (!best && t > a.skillAt && foes.some(f => !f.dead && dist3(f, a) < 60)) { c.skill = true; for (const f of foes) if (dist3(f, a) < 60) this.sus.set(f.id, 1.25); }
    if (best) {
      const D = dist3(best, eye), lead = D / RULES.bullet + .05, dx = best.x + best.vx * lead - eye.x, dy = best.y + .3 + best.vy * lead - eye.y, dz = best.z + best.vz * lead - eye.z, wob = (W.hidden(best.id) ? .02 : 0) + .012 + Math.min(.05, best.speed * .0022);
      const ty = yawOf(dx, dz) + Math.sin(t * 2.3) * wob, tp = Math.atan2(dy, Math.hypot(dx, dz)) + Math.cos(t * 1.9) * wob; c.yaw = turnTo(c.yaw, ty, 2.6 * dt); c.pitch = turnTo(c.pitch, tp, 2.2 * dt);
      c.fwd = D < 8 ? -1 : 0; c.side = Math.sin(t * .9) * .5; if (Math.abs(wrapAngle(c.yaw - ty)) < .02 && Math.abs(c.pitch - tp) < .025) { this.hold = (this.hold || 0) + dt; if (this.hold > .3) { c.fire = true; if (a.reload <= 0) this.hold = -.25; } } return c;
    }
    this.hold = 0; if (!this.goal || Math.hypot(this.goal.x - a.x, this.goal.z - a.z) < 1.5 || t > this.goal.until) {
      if (W.kebab && a.hp <= 50 && t > (this.snackT || 0) && !(this.goal?.eat && this.wait)) { const q = W.kebab, L = Math.hypot(q.x - a.x, q.z - a.z), d = { x: (q.x - a.x) / (L || 1), y: 0, z: (q.z - a.z) / (L || 1) }; if (L < 70 && city.ray({ x: a.x, y: a.y + 1, z: a.z }, d, L) >= L - .6) { this.snackT = t + 20; this.wait = 0; this.goal = { x: q.x, z: q.z, until: t + 15, eat: true }; return c; } }
      if (this.goal && !this.wait) this.wait = t + 2 + Math.random() * 5;
      if (!this.wait || t > this.wait) { this.wait = 0; const i = Math.round(a.x / PITCH - .5), j = Math.round(a.z / PITCH - .5), o = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.random() * 4 | 0]; this.goal = { x: (clamp(i + o[0], -3, 2) + .5) * PITCH + 4.4, z: (clamp(j + o[1], -3, 2) + .5) * PITCH + 4.4, until: t + 25 }; }
    }
    if (this.wait) { c.fwd = c.side = 0; if (Math.random() < dt * .6) this.look = c.yaw + (Math.random() - .5) * 4; c.yaw = turnTo(c.yaw, this.look, 1.3 * dt); c.pitch = damp(c.pitch, .25, 1.5, dt); }
    else { const y = yawOf(this.goal.x - a.x, this.goal.z - a.z); c.yaw = turnTo(c.yaw, y + Math.sin(t * .5) * .8, 1.6 * dt); const r = y - c.yaw; c.fwd = Math.cos(r); c.side = -Math.sin(r); c.pitch = damp(c.pitch, .15 + Math.sin(t * .35) * .2, 1.5, dt); if (a.speed < .4) c.jump = Math.random() < dt * 2; }
    return c;
  }
}
