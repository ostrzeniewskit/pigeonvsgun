// Kamera po śmierci: ogląda innych graczy z ich strony i pozwala się między nimi przełączać.
import { clamp, damp, dirOf, wrapAngle } from './util.js';

const AUTO = 1.8, LINGER = 1.6, DEAF = .5; // s: kiedy sama wybiera gracza, jak długo zostaje przy zabitym, jak długo pomija kliknięcia zaraz po śmierci
/** Nie wróci już w tej rundzie. */
export const gone = a => a.dead && (a.role === 's' || a.lives <= 0);

export class Watch {
  constructor(city) { this.city = city; this.reset(); }
  reset() { this.id = null; this.since = this.lost = 0; this.fresh = true; this.x = this.y = this.z = this.yaw = this.pitch = this.reach = this.rise = this.camYaw = 0; }
  /** Kogo wolno oglądać: kto jeszcze wróci do gry, widzi tylko swoją drużynę, żeby nie podejrzał ukrytego przeciwnika. */
  targets(me, all, keep) {
    const own = a => a.role === me.role ? 0 : 1;
    return all.filter(a => a !== me && (!gone(a) || a.id === keep) && (gone(me) || !own(a))).sort((a, b) => own(a) - own(b) || (a.id < b.id ? -1 : 1));
  }
  pick(a) { this.id = a.id; this.lost = 0; this.fresh = true; }
  hop(me, all, n) {
    const L = this.targets(me, all, this.id), k = L.length, i = L.findIndex(a => a.id === this.id); // oglądany, który właśnie odpadł, wciąż wyznacza miejsce w kolejce
    for (let j = 1; j <= k; j++) { const a = L[(i < 0 ? (n > 0 ? j - 1 : k - j) : i + n * j + k * j) % k]; if (!gone(a)) return this.pick(a); }
  }
  /** Raz na klatkę; n = żądana zmiana gracza (-1, 0, 1). Zwraca oglądanego albo null. */
  tick(me, all, n, t) {
    if (!me?.dead) { if (this.since) this.reset(); return null; }
    this.since ||= t; const age = t - this.since; if (n && age > DEAF) this.hop(me, all, n);
    let a = all.find(q => q.id === this.id);
    if (a && gone(a)) { this.lost ||= t; if (t - this.lost > LINGER) { this.hop(me, all, 1); a = all.find(q => q.id === this.id); } }
    if (!a) {
      this.id = null; if (gone(me) && age > AUTO) { const D = q => Math.hypot(q.x - me.x, q.z - me.z), L = this.targets(me, all).sort((p, q) => D(p) - D(q)); if (L.length) { a = L[0]; this.pick(a); } }
    }
    return a || null;
  }
  /** Głowa oglądanego i kierunek jego patrzenia; zabity zostaje tam, gdzie zginął. */
  follow(a, dt) {
    const g = a.role === 'g', yaw = g ? a.face : a.yaw, pitch = g ? a.ground ? 0 : a.pitch * .6 : a.pitch;
    if (!a.dead || this.fresh && a.y > -10) { if (Math.hypot(a.x - this.x, a.z - this.z) > 8) this.fresh = true; this.x = a.x; this.y = a.y + (g ? .75 : (a.eye || 1.62) + .12); this.z = a.z; }
    if (this.fresh) { this.yaw = yaw; this.pitch = pitch; } else { this.yaw += wrapAngle(yaw - this.yaw) * (1 - Math.exp(-(g ? 5 : 10) * dt)); this.pitch = damp(this.pitch, pitch, g ? 5 : 10, dt); }
  }
  /** Miejsce kamery za głową w kierunku (yaw, pitch), najwyżej far metrów, bez wchodzenia w ściany. */
  place(yaw, pitch, far, side, dt) {
    const c = this.city, d = dirOf(yaw, pitch), h = { x: this.x, y: this.y, z: this.z };
    if (side) { const x = h.x + Math.cos(yaw) * side, z = h.z - Math.sin(yaw) * side; if (c.maxH(x, z, .2) < h.y - .3) { h.x = x; h.z = z; } }
    const b = { x: -d.x, y: -d.y + .1, z: -d.z }, L = Math.max(.6, c.ray(h, b, far, .25) - .25); this.reach = this.fresh || L < this.reach ? L : damp(this.reach, L, 5, dt);
    const p = { x: h.x + b.x * this.reach, y: h.y + b.y * this.reach, z: h.z + b.z * this.reach }, low = Math.max(0, c.H(p.x, p.z, p.y) + .25 - p.y); this.rise = this.fresh || low > this.rise ? low : damp(this.rise, low, 8, dt); p.y += this.rise; return p;
  }
  /** Ekran: kamera patrzy tam, gdzie oglądany; look to obrót dodany przez widza. */
  screen(a, look, far, dt) {
    if (this.fresh) { look.yaw = 0; look.pitch = 0; } this.follow(a, dt); const g = a.role === 'g'; this.camYaw = this.yaw + look.yaw; const pitch = clamp(this.pitch + look.pitch - (g ? .1 : 0), -1.4, 1.4);
    const p = this.place(this.camYaw, pitch, far, g ? 0 : .75, dt); this.fresh = false; return { p, yaw: this.camYaw, pitch };
  }
  /** Gogle: kamera jedzie za graczem, ale nigdy sama się nie obraca, bo od tego robi się niedobrze. */
  room(a, vr, dt) {
    const first = this.fresh; this.follow(a, dt); if (first) { this.head = vr.head; vr.yaw = this.yaw - vr.head; } const p = this.place(vr.yaw + this.head, -.2, 3.4, 0, dt); this.fresh = false; return p;
  }
}
