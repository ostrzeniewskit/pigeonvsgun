// Strzelec i wiatrówka.
import * as THREE from 'three';
const mat = c => new THREE.MeshLambertMaterial({ color: c });
const M = {}; const m = c => M[c] ||= mat(c);
const box = (w, h, d, c, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(c)); o.position.set(x, y, z); o.castShadow = false; return o; };
const tube = (r, l, c, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 16).rotateX(Math.PI / 2), m(c)); o.position.set(x, y, z); o.castShadow = false; return o; };

// Części o wspólnym ruchu są sklejone w jedną siatkę z barwami w wierzchołkach. Siatki powstają raz, w menu, i są wspólne dla wszystkich strzelców, więc nie wolno ich zwalniać.
const FUSED = {}, PAINT = new THREE.MeshLambertMaterial({ vertexColors: true });
function fuse(key, make) {
  if (!FUSED[key]) {
    const list = make().map(o => { o.updateMatrix(); const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix); return [g, o.material.color]; }), n = list.reduce((a, [g]) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let k = 0;
    for (const [g, c] of list) { P.set(g.attributes.position.array, k); N.set(g.attributes.normal.array, k); for (let i = 0; i < g.attributes.position.count; i++, k += 3) { C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b; } }
    const g = FUSED[key] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeBoundingSphere();
  }
  const o = new THREE.Mesh(FUSED[key], PAINT); o.castShadow = false; return o;
}
/** Wszystkie siatki strzelców i broni, żeby trafiły do karty przed grą. */
export function crowd() { for (let i = 0; i < COATS.length; i++) new Human(i); HATS.forEach((_, i) => headOf(i)); const g = new THREE.Group(); for (const k in FUSED) g.add(new THREE.Mesh(FUSED[k], PAINT)); return g; }

/** Wiatrówka z lufą w stronę -Z; uchwyt w punkcie 0,0,0. */
export function rifle(scope = true) {
  const g = new THREE.Group(); g.add(fuse('rifle' + scope, () => { const list = [];
  const s = new THREE.Shape(); s.moveTo(.3, -.13); s.lineTo(.31, .02); s.lineTo(.06, .045); s.lineTo(-.42, .035); s.lineTo(-.42, -.01); s.lineTo(-.08, -.025); s.lineTo(-.02, -.1); s.lineTo(.05, -.1); s.lineTo(.07, -.03); s.closePath();
  const st = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .036, bevelSize: .006, bevelThickness: .006, bevelSegments: 2 }).translate(0, 0, -.018).rotateY(-Math.PI / 2), m('#8a4f2a')); st.castShadow = false; list.push(st);
  list.push(tube(.013, .72, '#26282c', 0, .065, -.5), tube(.022, .3, '#33363b', 0, .062, -.03), tube(.017, .07, '#1b1c1f', 0, .065, -.87), box(.012, .05, .012, '#26282c', 0, -.06, -.02));
  if (scope) list.push(tube(.021, .24, '#1b1c1f', 0, .118, -.04), tube(.029, .06, '#1b1c1f', 0, .118, -.17), tube(.026, .05, '#1b1c1f', 0, .118, .09), box(.014, .035, .02, '#1b1c1f', 0, .095, -.1), box(.014, .035, .02, '#1b1c1f', 0, .095, .03));
    return list; }));
  g.muzzle = new THREE.Object3D(); g.muzzle.position.set(0, .065, -.92); g.add(g.muzzle); return g;
}
/** Strzelba dwulufowa, ten sam układ co wiatrówka. */
export function shotgun() {
  const g = new THREE.Group(); g.add(fuse('shotgun', () => { const list = [];
  const s = new THREE.Shape(); s.moveTo(.3, -.15); s.lineTo(.31, .01); s.lineTo(.06, .04); s.lineTo(-.06, .04); s.lineTo(-.06, -.03); s.lineTo(-.02, -.1); s.lineTo(.04, -.1); s.lineTo(.07, -.03); s.closePath();
  const st = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .04, bevelSize: .007, bevelThickness: .007, bevelSegments: 2 }).translate(0, 0, -.02).rotateY(-Math.PI / 2), m('#5a2f1c')); st.castShadow = false;
  list.push(st, box(.062, .07, .17, '#8d9094', 0, .045, -.13), box(.06, .045, .26, '#5a2f1c', 0, .02, -.36), box(.012, .05, .012, '#26282c', 0, -.05, -.05), box(.008, .012, .012, '#e2b13c', 0, .098, -.72));
  for (const x of [-.018, .018]) list.push(tube(.018, .56, '#2b2d31', x, .068, -.48));
    return list; }));
  g.muzzle = new THREE.Object3D(); g.muzzle.position.set(0, .068, -.78); g.add(g.muzzle); return g;
}
/** Szybkostrzelna wiatrówka: krótka, z bębnem i butlą na powietrze. */
export function repeater() {
  const g = new THREE.Group(); g.add(fuse('repeater', () => { const list = [];
    list.push(box(.05, .075, .34, '#2f5a7a', 0, .045, -.12), box(.035, .11, .05, '#26282c', 0, -.04, .02), box(.03, .03, .2, '#26282c', 0, .04, .15), box(.04, .12, .03, '#26282c', 0, .02, .26), tube(.05, .09, '#e2b13c', 0, .02, -.2), tube(.024, .3, '#8d9094', 0, .01, -.42), tube(.015, .3, '#26282c', 0, .068, -.42), tube(.024, .1, '#1b1c1f', 0, .068, -.6), box(.008, .022, .012, '#e2b13c', 0, .1, -.58), box(.03, .018, .02, '#1b1c1f', 0, .092, .02));
    return list; }));
  g.muzzle = new THREE.Object3D(); g.muzzle.position.set(0, .068, -.67); g.add(g.muzzle); return g;
}
/** Wszystkie bronie w jednym uchwycie; pick(0|1|2) pokazuje jedną. */
export function armory() { const g = new THREE.Group(), a = [rifle(), shotgun(), repeater()]; g.add(...a); g.pick = w => { a.forEach((x, i) => x.visible = i === w); g.muzzle = a[w].muzzle; }; g.pick(0); return g; }
const COATS = ['#4d6b3c', '#a5452f', '#2f5a7a', '#c08a2b', '#6a4a7a', '#3f7f77'];
const SPOTS = [[.02, .34, .02, .1], [-.09, .26, -.1, .06], [.2, .02, .02, .1], [-.22, -.02, -.05, .09], [.06, -.12, -.15, .08], [.1, .3, -.12, .05]];
const shape = (g, c, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m(c)); o.position.set(x, y, z); return o; };
const star = r => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 2, q = i % 2 ? r * .4 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } return new THREE.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false }).rotateY(Math.PI); };
/** Czapki strzelca; numer to `hat` gracza. Przód głowy to -Z. */
const HATS = [
  () => [box(.27, .1, .28, '#5a4a38', 0, .25, .01), box(.24, .025, .14, '#4a3c2e', 0, .215, -.19)], // kaszkiet
  () => [shape(new THREE.CylinderGeometry(.115, .15, .2, 18), '#c5221c', 0, .31, .01), shape(new THREE.CylinderGeometry(.151, .152, .018, 18), '#97150f', 0, .222, .01), shape(new THREE.CylinderGeometry(.014, .014, .02, 8), '#17171a', 0, .42, .01), // fez z chwostem
    box(.13, .012, .014, '#17171a', .065, .415, .01), box(.013, .13, .013, '#17171a', .137, .355, .01), shape(new THREE.CylinderGeometry(.014, .028, .1, 8), '#17171a', .137, .25, .01)],
  () => [box(.31, .16, .33, '#26262b', 0, .285, .01), box(.27, .05, .29, '#1b1b1f', 0, .385, .01), box(.32, .13, .06, '#34343b', 0, .275, -.165), box(.06, .27, .22, '#34343b', -.15, .09, .03), box(.06, .27, .22, '#34343b', .15, .09, .03), box(.27, .2, .05, '#34343b', 0, .13, .165), // uszanka
    box(.012, .12, .012, '#1b1b1f', -.15, -.1, .03), box(.012, .12, .012, '#1b1b1f', .15, -.1, .03), shape(new THREE.CylinderGeometry(.048, .048, .014, 16).rotateX(Math.PI / 2), '#e2b13c', 0, .285, -.2), shape(star(.043), '#d3121b', 0, .285, -.206)],
  () => [shape(new THREE.SphereGeometry(1, 14, 10).scale(.19, .17, .2), '#5b6b85', 0, .37, .0), shape(new THREE.CylinderGeometry(.155, .175, .09, 14), '#2f7a63', 0, .255, .01), shape(new THREE.CylinderGeometry(.176, .18, .035, 14), '#7a4a86', 0, .2, .01), // głowa gołębia
    shape(new THREE.ConeGeometry(.042, .17, 8).rotateX(-Math.PI / 2 - .25), '#3a3634', 0, .345, -.255), shape(new THREE.SphereGeometry(1, 8, 6).scale(.05, .03, .042), '#f4f0ea', 0, .385, -.19),
    ...[-1, 1].flatMap(k => [shape(new THREE.SphereGeometry(.042, 10, 8), '#f08a24', k * .155, .41, -.085), shape(new THREE.SphereGeometry(.024, 8, 6), '#111111', k * .184, .415, -.1)])]];
const SKIN = '#e6b48e', headOf = n => fuse('head' + n, () => [box(.23, .26, .24, SKIN, 0, .1, 0), box(.05, .06, .05, '#d99c78', 0, .08, -.14), box(.16, .045, .04, '#6b4a33', 0, .02, -.13), ...[-.055, .055].map(x => box(.03, .035, .01, '#1d1d1f', x, .13, -.122)), ...HATS[n]()]);
export class Human {
  constructor(seed = 0, hat = 0) {
    const g = this.group = new THREE.Group(), coat = COATS[seed % COATS.length], skin = SKIN;
    this.hips = new THREE.Group(); g.add(this.hips);
    const leg = x => { const p = fuse('leg', () => [box(.17, .8, .2, '#3a4150', 0, -.4, 0), box(.18, .12, .32, '#2a2320', 0, -.8, -.05)]); p.position.set(x, .86, 0); this.hips.add(p); return p; };
    this.l = leg(-.12); this.r = leg(.12);
    this.torso = fuse('torso' + coat, () => [box(.48, .6, .28, coat, 0, .3, 0), box(.5, .1, .3, '#2f2a26', 0, .02, 0), box(.13, .14, .05, '#d9c79a', -.13, .4, -.15), box(.13, .14, .05, '#d9c79a', .13, .4, -.15)]); this.torso.position.y = .86; g.add(this.torso);
    const h = this.head = headOf(0); this.hat = 0; h.position.y = .72; this.torso.add(h);
    const arm = (x, tx, ty, tz) => { const a = new THREE.Vector3(x, 0, 0), b = new THREE.Vector3(tx, ty, tz), d = b.clone().sub(a), o = box(.12, .12, d.length(), coat); o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()); return [o, box(.1, .1, .1, skin, tx, ty, tz)]; };
    this.aim = fuse('arms' + coat, () => [...arm(.27, .13, -.03, -.27), ...arm(-.27, .1, .0, -.6)]); this.aim.position.set(0, .5, 0); this.torso.add(this.aim);
    this.gun = armory(); this.gun.position.set(.13, .02, -.3); this.aim.add(this.gun);
    // plamy: gotowy zestaw na każdy stopień zabrudzenia
    const spot = ([x, y, z, r]) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6).scale(1, .55, 1), m('#f4f2e6')); o.position.set(x, y, z); return o; };
    this.spots = SPOTS.map((_, i) => { const o = fuse('spots' + i, () => SPOTS.slice(0, i + 1).map(spot)); o.visible = false; h.add(o); return o; }); this.ph = 0; this.wear(hat);
  }
  /** Zmienia czapkę: głowa z czapką to jedna siatka, więc nie przybywa rysowania. */
  wear(n) { n = HATS[n] ? n : 0; if (n !== this.hat) { this.hat = n; this.head.geometry = headOf(n).geometry; } }
  update(s, dt) {
    const g = this.group; if (s.hat !== undefined) this.wear(s.hat); g.position.set(s.x, s.y, s.z); g.rotation.y = s.yaw; this.aim.rotation.x = s.pitch; this.head.rotation.x = s.pitch * .7;
    this.cr = (this.cr || 0) + ((s.cr && !s.dead ? 1 : 0) - (this.cr || 0)) * Math.min(1, dt * 11); this.hips.scale.y = 1 - this.cr * .62; this.torso.position.y = .86 - this.cr * .54; this.torso.rotation.x = -this.cr * .12; // kucanie
    this.gun.pick(s.w || 0);
    const dirt = Math.min(SPOTS.length, Math.ceil((s.dirt || 0) / 17)); this.spots.forEach((o, i) => { o.visible = i === dirt - 1; });
    this.ph += (s.speed || 0) * dt * 2.1; const a = Math.sin(this.ph) * Math.min(.7, (s.speed || 0) * .14); this.l.rotation.x = a; this.r.rotation.x = -a;
    const k = s.dead ? 1.45 : 0; g.rotation.x += (k - g.rotation.x) * Math.min(1, dt * 6); g.rotation.order = 'YXZ';
  }
}
