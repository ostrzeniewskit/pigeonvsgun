// Pora dnia i pogoda: barwy, mgła, deszcz, światła miasta i latarki strzelców.
import * as THREE from 'three';
import { rng, dirOf } from './util.js';

// sight: z ilu metrów strzelec sterowany przez komputer wypatrzy gołębia
export const WEATHER = {
  dzien: { name: 'Dzień', fog: ['#efd3a6', 90, 640], hemi: ['#cfe6f5', '#a58a66', 1.75], sun: ['#ffe0ae', 3.1], sky: 'day', city: 0, sight: 75 },
  mgla: { name: 'Mgła', dim: true, flat: true, fog: ['#c9cfcf', 6, 88], hemi: ['#e4ecee', '#a39c8f', 2.3], sun: ['#fff0d8', .5], city: .25, sight: 36 },
  noc: { name: 'Noc', fog: ['#131f3d', 30, 330], hemi: ['#6f8fd0', '#20263e', .85], sun: ['#9db8ff', .75], sky: 'night', city: 1, sight: 40, torch: true },
  deszcz: { name: 'Deszcz', flat: true, fog: ['#87939c', 24, 250], hemi: ['#c3d0da', '#77736b', 1.75], sun: ['#dfe7ee', .45], city: .5, sight: 52, rain: true },
};
const N = 1500, BOX = 34, CONES = 14;

export class Weather {
  constructor(scene, sun, hemi, city, sky, renderer) {
    Object.assign(this, { scene, sun, hemi, city, kind: '', skies: { day: sky, night: nightSky() }, renderer });
    this.dome = dome(); scene.add(this.dome); this.paintSkies();
    // deszcz: kreski zawijane w pudełku wokół oka, więc działa też w goglach
    const p = new Float32Array(N * 6), r = rng(3); for (let i = 0; i < N; i++) { const x = r() * BOX, y = r() * BOX, z = r() * BOX; p.set([x, y, z, x, y, z], i * 6); }
    const end = new Float32Array(N * 2); for (let i = 0; i < N; i++) end[i * 2 + 1] = 1; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { eye: { value: new THREE.Vector3() }, time: { value: 0 } },
      vertexShader: `attribute float end; uniform vec3 eye; uniform float time; varying float v; void main(){ vec3 p = position; p.y -= time * 19.; p.x += time * 1.5; vec3 q = eye + mod(p - eye, ${BOX}.) - ${(BOX / 2).toFixed(2)}; q.y += end * .75; q.x -= end * .06; v = 1. - smoothstep(${(BOX * .3).toFixed(2)}, ${(BOX * .5).toFixed(2)}, length(q - eye)); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); vec3 c = q; c.y -= end * .75; if (length(c - eye) > ${(BOX * .5).toFixed(2)}) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'varying float v; void main(){ gl_FragColor = vec4(.82, .89, .95, .8 * v); }' })); this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    // plamy światła pod latarniami i poświata lamp
    const glow = soft(), L = city.lamps, add = { map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffc56b', fog: false }, M = new THREE.Matrix4();
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...add, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), L.length); L.forEach(([x, z], i) => this.pools.setMatrixAt(i, M.makeTranslation(x, .19, z))); this.pools.frustumCulled = false;
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.flatMap(([x, z]) => [x, 5.4, z])), 3)); this.halos = new THREE.Points(h, new THREE.PointsMaterial({ ...add, size: 3.6 })); this.halos.frustumCulled = false; scene.add(this.pools, this.halos);
    // latarki: jedno prawdziwe światło dla strzelca, którego oczami patrzymy, reszta to smugi
    this.spot = new THREE.SpotLight('#fff0cf', 60, 75, .3, .55, 1); this.spot.visible = false; scene.add(this.spot, this.spot.target);
    const cone = new THREE.ConeGeometry(3.4, 15, 20, 1, true).translate(0, -7.5, 0).rotateX(Math.PI / 2), c = [], P = cone.attributes.position; for (let i = 0; i < P.count; i++) { const k = Math.max(0, 1 + P.getZ(i) / 15); c.push(k, k * .92, k * .7); } cone.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); this.cones = Array.from({ length: CONES }, () => { const m = new THREE.Mesh(cone, mat); m.visible = false; m.rotation.order = 'YXZ'; scene.add(m); return m; });
    this.set('dzien');
  }
  /** Oba nieba od razu trafiają do karty jako sześciany. */
  paintSkies() { const old = this.cubes; this.cubes = {}; for (const k in this.skies) { old?.[k].dispose(); this.cubes[k] = new THREE.WebGLCubeRenderTarget(this.skies[k].image.height).fromEquirectangularTexture(this.renderer, this.skies[k]); } if (this.now?.sky) this.dome.material.uniforms.sky.value = this.cubes[this.now.sky].texture; }
  get now() { return WEATHER[this.kind]; }
  set(kind) {
    if (!WEATHER[kind] || kind === this.kind) return false; this.kind = kind; const w = WEATHER[kind], { scene, sun, hemi } = this;
    scene.fog.color.set(w.fog[0]); scene.fog.near = w.fog[1]; scene.fog.far = w.fog[2]; scene.background = w.sky ? null : new THREE.Color(w.fog[0]); this.dome.visible = !!w.sky; if (w.sky) this.dome.material.uniforms.sky.value = this.cubes[w.sky].texture;
    hemi.color.set(w.hemi[0]); hemi.groundColor.set(w.hemi[1]); hemi.intensity = w.hemi[2]; sun.color.set(w.sun[0]); sun.intensity = w.sun[1]; sun.castShadow = !w.flat; // przy zachmurzonym niebie słońce nie rzuca cieni
   
    for (const m of this.city.lit) m.emissiveIntensity = w.city; this.rain.visible = !!w.rain; this.pools.visible = this.halos.visible = w.city > 0 && !w.dim; this.pools.material.opacity = w.city * .42; this.halos.material.opacity = Math.min(1, w.city * .9); return true;
  }
  frame(eye, t) { if (this.rain.visible) { this.rain.material.uniforms.eye.value.copy(eye); this.rain.material.uniforms.time.value = t % 3400; } }
  /** men: strzelcy; own: ten, którego oczami patrzymy (bez smugi przed kamerą); eye: skąd patrzymy. */
  torches(men, own, eye) {
    let n = 0, main = null, bd = 1e9; const on = WEATHER[this.kind].torch;
    if (on) for (const a of men) { if (a.dead || a.dark) continue; const d = a === own ? -1 : Math.hypot(a.x - eye.x, a.y - eye.y, a.z - eye.z); if (d < bd) { bd = d; main = a; } if (a !== own && n < CONES) { const m = this.cones[n++], f = dirOf(a.yaw, a.pitch); m.visible = true; m.position.set(a.x + f.x * .5, a.y + 1.45, a.z + f.z * .5); m.rotation.set(a.pitch, a.yaw, 0); } }
    for (; n < CONES; n++) this.cones[n].visible = false;
    this.spot.visible = !!main; if (main) { const f = dirOf(main.yaw, main.pitch); this.spot.position.set(main.x, main.y + 1.5, main.z); this.spot.target.position.set(main.x + f.x * 10, main.y + 1.5 + f.y * 10, main.z + f.z * 10); this.spot.target.updateMatrixWorld(); }
  }
}
/** Niebo rysowane po mieście i tylko tam, gdzie nic go nie zasłania (zwykłe tło three.js najpierw maluje cały ekran). */
function dome() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { sky: { value: null } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w; }',
    fragmentShader: 'uniform samplerCube sky; varying vec3 v; void main(){ gl_FragColor = vec4(textureCube(sky, v).rgb, 1.);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 9; return m;
}
function soft() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), k = g.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, '#fff'); k.addColorStop(.25, '#999'); k.addColorStop(.6, '#2a2a2a'); k.addColorStop(1, '#000'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
function nightSky() {
  const c = document.createElement('canvas'), W = c.width = 2048, H = c.height = 1024, g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 0, H * .56), r = rng(8); k.addColorStop(0, '#070d22'); k.addColorStop(.6, '#14234a'); k.addColorStop(1, '#2b3a63'); g.fillStyle = k; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,250,235,${.25 + r() * .7})`; const s = r() < .08 ? 3 : 1.6; g.fillRect(r() * W, Math.pow(r(), .8) * H * .47, s, s); }
  const x = 560, y = 300, q = g.createRadialGradient(x, y, 20, x, y, 90); q.addColorStop(0, 'rgba(220,230,255,.3)'); q.addColorStop(1, 'rgba(220,230,255,0)'); g.fillStyle = q; g.fillRect(x - 150, y - 150, 300, 300); g.fillStyle = '#f4f1e2'; g.beginPath(); g.arc(x, y, 27, 0, 7); g.fill(); g.fillStyle = 'rgba(170,170,165,.5)'; for (const [a, b, s] of [[-8, -6, 7], [9, 4, 5], [-3, 11, 4]]) { g.beginPath(); g.arc(x + a, y + b, s, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
}
