// Pilnuje 60 klatek na sekundę: sam obniża i podnosi dokładność obrazu. Przy „Najlepszej grafice” nie schodzi poniżej 80% ostrości ekranu i nie skraca detali.
const GOAL = 1000 / 60, KEY = 'golab.jakosc2', BEST = 'golab.najlepsza';
// r: piksele obrazu na piksel ekranu, lod: jak daleko sięgają dokładne gołębie i drzewa
const STEPS = [[1.75, 1], [1.5, 1], [1.3, 1], [1.15, 1], [1, 1], [.88, .85], [.77, .7], [.67, .6]];
const FINE = 5; // stopnie między najwyższą a najniższą dokładnością przy najlepszej grafice
export class Quality {
  /** best(): [najwyższa, najniższa] dokładność przy wymuszonej najlepszej grafice. */
  constructor(renderer, max, apply, best = () => [max, max]) {
    this.top = best; this.forced = false; this.k = 0; this.bad = 0; try { this.forced = localStorage.getItem(BEST) === '1'; } catch { }
    this.renderer = renderer; this.apply = apply; this.steps = [[max, 1], ...STEPS.filter(s => s[0] < max * .95)]; this.times = new Float32Array(240); this.wait = 6; this.best = 0; this.stuck = 0;
    let i = 0; try { const r = +localStorage.getItem(KEY); if (r) i = Math.max(0, this.steps.findIndex(s => s[0] <= r + .01)); } catch { } if (i > 0) this.wait = 40; this.set(i); this.pause();
  }
  get ratio() { if (!this.forced) return this.steps[this.i][0]; const [a, b] = this.top(); return a + (b - a) * this.k / FINE; }
  get lod() { return this.forced ? 2.5 : this.steps[this.i][1]; }
  /** Najlepszy obraz: pełne detale i cienie, a pod 60 klatek zmienia się tylko nadmiarowa ostrość; po wyłączeniu wraca poziom dobrany automatycznie. */
  force(on) { this.forced = on; this.k = 0; this.wait = 6; this.hold = this.rose = this.trial = 0; try { localStorage.setItem(BEST, on ? '1' : '0'); } catch { } this.fit(); this.pause(); }
  fit() { this.renderer.setPixelRatio(this.ratio); this.apply(); }
  get level() { return this.forced ? this.k : this.i; }
  get last() { return this.forced ? FINE : this.steps.length - 1; }
  move(i) { if (!this.forced) return this.set(i); i = Math.min(FINE, Math.max(0, i)); this.clear(); this.skip = 12; if (i !== this.k) { this.k = i; this.fit(); } }
  set(i) {
    i = Math.min(this.steps.length - 1, Math.max(0, i)); this.clear(); this.skip = 12; if (i === this.i) return; // pierwsze klatki po zmianie nic nie mówią
    this.i = i; this.fit(); try { localStorage.setItem(KEY, this.steps[i][0]); } catch { }
  }
  clear() { this.n = 0; this.sum = 0; this.good = 0; this.bad = 0; }
  pause() { this.clear(); this.skip = 30; }
  /** ms: czas od poprzedniej klatki. */
  tick(ms) {
    if (this.skip > 0) { this.skip--; return; } if (ms > 250) return this.pause(); // karta była w tle
    this.times[this.n++] = ms; this.sum += ms; if (this.n < 20 || this.sum < 600) { if (this.n < this.times.length) return; }
    // pojedyncze szarpnięcie (np. karta przygotowuje nowy efekt) to nie powód, żeby psuć ostrość: 1/8 najdłuższych klatek pomijamy
    const all = this.times.subarray(0, this.n).sort(), m = this.n - Math.ceil(this.n / 8); let late = 0, s = 0; for (let k = 0; k < m; k++) { s += all[k]; if (all[k] > GOAL * 1.35) late++; } const avg = s / m, share = late / m, sum = this.sum; this.n = this.sum = 0;
    if (avg > GOAL * 1.1 || avg > GOAL * 1.05 && share > .06) { this.good = 0; if (++this.bad >= 2) { this.bad = 0; this.slower(avg); } } // dopiero dwa wolne odcinki pod rząd
    else if (share < .03) { this.bad = 0; this.good += sum / 1000; this.trial = 0; if (this.good > this.wait && this.level > 0) { this.rose = performance.now(); this.move(this.level - 1); } }
    else this.good = this.bad = 0;
  }
  slower(avg) {
    if (this.hold > performance.now()) return;
    // zaraz po podniesieniu znowu wolno: ten poziom jest za wysoki, następna próba dużo później
    if (this.rose && performance.now() - this.rose < 8000) { this.rose = 0; this.wait = Math.min(240, this.wait * 2.5); return this.move(this.level + 1); }
    // dwa obniżenia nic nie dały: ogranicza coś innego niż karta (np. oszczędzanie baterii), więc nie psuj obrazu dalej
    if (this.trial && avg > this.trial.avg * .94) { if (++this.stuck >= 2) { const back = this.trial.from; this.trial = 0; this.stuck = 0; this.holdFor = Math.min(600, (this.holdFor || 7.5) * 4); this.hold = performance.now() + this.holdFor * 1000; return this.move(back); } }
    else { this.stuck = 0; this.trial = { avg, from: this.level }; }
    if (this.level >= this.last) return; if (this.forced) return this.move(this.k + (avg > GOAL * 1.6 ? 2 : 1));
    const want = this.ratio * Math.sqrt(Math.max(.3, GOAL * .95 / avg)); let j = this.i + 1; while (j < this.steps.length - 1 && this.steps[j][0] > want) j++; this.set(j);
  }
}
