// Dobiera ostrość obrazu do karty: raz w menu, pomiarem, a w grze tylko obniża ją, gdy długo jest za wolno.
// Cel: tyle klatek, ile pokazuje ekran (do ok. 165), dopóki obraz ma pełną ostrość ekranu; poniżej niej już tylko 60 na sekundę.
const SLOW = 1000 / 60, FASTEST = 1000 / 170, KEY = 'golab.grafika';
export const MODES = { low: 'niska', mid: 'średnia', top: 'najlepsza' };
// poziomy od najostrzejszego: [piksele obrazu na piksel ekranu, jak daleko sięgają dokładne gołębie i drzewa]
const MID = [[1.75, 1], [1.5, 1], [1.3, 1], [1.15, 1], [1, 1], [.88, .85], [.77, .7], [.67, .6]], LOW = [[.85, .6], [.75, .55], [.65, .5], [.55, .4]], FINE = 6;
export class Quality {
  /** max: górna ostrość przy średniej grafice; best(): [najwyższa, najniższa] ostrość przy najlepszej; first: wybór na start. */
  constructor(renderer, max, apply, best = () => [max, max], first = 'top') {
    this.max = max; this.top = best; this.base = Math.min(1, max); this.fast = SLOW; this.i = -1; this.mode = first;
    this.table = { low: LOW.map(([r, l]) => [r * this.base, l]), mid: [[max, 1], ...MID.filter(s => s[0] < max * .95)] };
    try { const m = localStorage.getItem(KEY); if (Object.hasOwn(MODES, m || '')) this.mode = m; } catch { }
    this.renderer = renderer; this.apply = apply; this.times = new Float32Array(240); this.wait = 6; this.stuck = 0; this.set(0); this.pause();
  }
  get forced() { return this.mode === 'top'; }
  /** Ostrość, poniżej której schodzimy już tylko dla 60 klatek. */
  get sharp() { return this.mode === 'low' ? this.base * .85 : this.mode === 'mid' ? this.base : this.max; }
  at(i) { if (!this.forced) return this.table[this.mode][i][0]; const [a, b] = this.top(); return a + (b - a) * i / FINE; }
  get level() { return this.i; }
  get last() { return this.forced ? FINE : this.table[this.mode].length - 1; }
  get ratio() { return this.at(this.i); }
  get lod() { return this.forced ? 2.5 : this.table[this.mode][this.i][1]; }
  /** ms: odstęp między odświeżeniami ekranu. */
  screen(ms) { if (!(ms > 2 && ms < 40)) return; let p = ms; while (p < FASTEST) p += ms; this.fast = Math.min(SLOW, p); }
  /** Ile może trwać klatka na poziomie i. Poziom poniżej ostrości ekranu wybieramy tylko po to, żeby mieć 60 klatek. */
  goal(i) { return this.at(Math.max(0, i)) > this.sharp * 1.01 ? this.fast : SLOW; }
  choose(mode) { this.mode = mode; this.i = 0; this.wait = 6; this.hold = this.rose = this.trial = this.stuck = 0; try { localStorage.setItem(KEY, mode); } catch { } this.fit(); this.pause(); }
  fit() { this.renderer.setPixelRatio(this.ratio); this.apply(); }
  set(i) { i = Math.min(this.last, Math.max(0, i)); this.clear(); this.skip = 12; if (i === this.i) return; this.i = i; this.fit(); } // pierwsze klatki po zmianie nic nie mówią
  /** measure() rysuje ciężki widok i zwraca jego czas w ms. Dwa pomiary dają koszt stały i koszt piksela, a z nich poziom. */
  plan(measure) {
    const time = i => { this.set(i); return measure(); }, last = this.last, t1 = time(last); let i = last;
    if (t1 < SLOW * 1.5 && last) { const t0 = time(0), p0 = this.at(0) ** 2, p1 = this.at(last) ** 2, b = Math.max(0, (t0 - t1) / Math.max(.01, p0 - p1)), a = Math.max(0, t1 - b * p1), cost = k => (a + b * this.at(k) ** 2) * 1.2 + 1; // zapas na postacie, efekty i resztę gry
      const first = ok => { for (let k = 0; k <= last; k++) if (ok(k)) return k; return -1; };
      i = first(k => this.at(k) >= this.sharp * .87 && cost(k) <= this.fast); if (i < 0) i = first(k => this.at(k) <= this.sharp * 1.01 && cost(k) <= SLOW); if (i < 0) i = last; }
    this.set(i); this.pause(); return i;
  }
  clear() { this.n = 0; this.sum = 0; this.good = 0; this.bad = 0; }
  pause() { this.clear(); this.skip = 30; }
  /** ms: czas od poprzedniej klatki; calm: teraz nikt nie gra (menu, przerwa, wynik), więc wolno podnieść ostrość. */
  tick(ms, calm = true) {
    if (this.skip > 0) { this.skip--; return; } if (ms > 250) return this.pause(); // karta była w tle
    this.times[this.n++] = ms; this.sum += ms; if (this.n < 20 || this.sum < 600) { if (this.n < this.times.length) return; }
    // pojedyncze szarpnięcie (np. karta przygotowuje nowy efekt) to nie powód, żeby psuć ostrość: 1/8 najdłuższych klatek pomijamy
    const goal = this.goal(this.level), all = this.times.subarray(0, this.n).sort(), m = this.n - Math.ceil(this.n / 8); let late = 0, s = 0; for (let k = 0; k < m; k++) { s += all[k]; if (all[k] > goal * 1.35) late++; } const avg = s / m, share = late / m, sum = this.sum; this.n = this.sum = 0;
    if (avg > goal * 1.1 || avg > goal * 1.05 && share > .06) { this.good = 0; if (++this.bad >= 3) { this.bad = 0; this.slower(avg, goal); } } // dopiero trzy wolne odcinki pod rząd
    else if (share < .03 && avg < this.goal(this.level - 1) * 1.05) { this.bad = 0; this.good += sum / 1000; this.trial = 0; if (calm && this.good > this.wait && this.level > 0) { this.rose = performance.now(); this.set(this.level - 1); } }
    else this.good = this.bad = 0;
  }
  slower(avg, goal) {
    if (this.hold > performance.now()) return;
    // zaraz po podniesieniu znowu wolno: ten poziom jest za wysoki, następna próba dużo później
    if (this.rose && performance.now() - this.rose < 9000) { this.rose = 0; this.wait = Math.min(240, this.wait * 2.5); return this.set(this.level + 1); }
    // dwa obniżenia nic nie dały: ogranicza coś innego niż karta (np. oszczędzanie baterii), więc nie psuj obrazu dalej
    if (this.trial && avg > this.trial.avg * .94) { if (++this.stuck >= 2) { const back = this.trial.from; this.trial = 0; this.stuck = 0; this.holdFor = Math.min(600, (this.holdFor || 7.5) * 4); this.hold = performance.now() + this.holdFor * 1000; return this.set(back); } }
    else { this.stuck = 0; this.trial = { avg, from: this.level }; }
    if (this.level >= this.last) return; // jeden większy krok zamiast kilku małych: każda zmiana to krótka przerwa
    const want = this.ratio * Math.sqrt(Math.max(.3, goal * .95 / avg)); let j = this.level + 1; while (j < this.last && this.at(j) > want && this.goal(j - 1) === goal) j++; this.set(j);
  }
}
