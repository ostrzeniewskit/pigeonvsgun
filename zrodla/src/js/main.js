// Gołąb kontra wiatrówka: pętla gry, sterowanie, zasady rundy.
import * as THREE from 'three';
import { Kebab, KEBAB, VENDOR, eaters } from './kebab.js';
import { Preview } from './look.js';
import { Watch, gone } from './watch.js';
import { City, skyTexture, LIMIT, PITCH, BLOCK, HALF_N } from './city.js';
import { Bots, PigeonRenderer, OWN, SIZE, wingGeometry, mirrored } from './pigeons.js';
import { Human, crowd, armory, repeater } from './human.js';
import * as sfx from './audio.js';
import { Solo, openRoom, newCode, cleanCode } from './net.js';
import { RULES, WEAPONS, gunOf, gunLvl, SKILL, EYE, HIDE, STOP, eyeOf, makeActor, stepPigeon, stepHunter, BHOP, moveHunter, PigeonAI, HunterAI, ctl, flyTo, dropPoint } from './actors.js';
import { Weather, WEATHER } from './weather.js';
import { Replay } from './replay.js';
import { Quality, MODES } from './quality.js';
import { clamp, lerp, damp, dirOf, yawOf, wrapAngle, hash, strHash, dist3 } from './util.js';

const $ = id => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ================= scena ================= */
// Cień miasta: blisko oka cztery próbki, a dziewięć tylko na krawędzi cienia, daleko jedna (zamiast kilkunastu wszędzie).
// Ściana odwrócona od słońca i tak jest w cieniu, więc nie czytamy dla niej mapy cienia (obraz ten sam, mniej pracy karty).
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap/, '( receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( directionalShadowMap');
// Okna świecą tylko o zmroku i w nocy; w dzień nie czytamy obrazka świateł.
THREE.ShaderChunk.emissivemap_fragment = '#ifdef USE_EMISSIVEMAP\nif ( emissive.r > 0. ) totalEmissiveRadiance *= texture2D( emissiveMap, vEmissiveMapUv ).rgb;\n#endif';
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(#else[^\n]*\s*)shadow = texture2DCompare\( shadowMap, shadowCoord\.xy, shadowCoord\.z \);/, `$1
			if ( gl_FragCoord.w > .006 ) {
				vec2 sp = shadowCoord.xy * shadowMapSize, sf = fract( sp ), st = 1. / shadowMapSize, sb = ( floor( sp ) + .5 ) * st; float sz = shadowCoord.z;
				float s00 = texture2DCompare( shadowMap, sb - st, sz ), s20 = texture2DCompare( shadowMap, sb + vec2( st.x, - st.y ), sz ), s02 = texture2DCompare( shadowMap, sb + vec2( - st.x, st.y ), sz ), s22 = texture2DCompare( shadowMap, sb + st, sz ), sum = s00 + s20 + s02 + s22;
				if ( sum < .5 || sum > 3.5 ) shadow = sum * .25;
				else {
					float s10 = texture2DCompare( shadowMap, sb - vec2( 0., st.y ), sz ), s01 = texture2DCompare( shadowMap, sb - vec2( st.x, 0. ), sz ), s11 = texture2DCompare( shadowMap, sb, sz ), s21 = texture2DCompare( shadowMap, sb + vec2( st.x, 0. ), sz ), s12 = texture2DCompare( shadowMap, sb + vec2( 0., st.y ), sz );
					vec3 wx = vec3( 1. - sf.x, 1., sf.x ) * .5; shadow = dot( vec3( dot( vec3( s00, s10, s20 ), wx ), dot( vec3( s01, s11, s21 ), wx ), dot( vec3( s02, s12, s22 ), wx ) ), vec3( 1. - sf.y, 1., sf.y ) * .5 );
				}
			} else shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );`);
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
const coarse = matchMedia('(pointer:coarse)').matches;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.xr.enabled = true; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, .05, 950), rig = new THREE.Group();
rig.add(camera); scene.add(rig);  scene.fog = new THREE.Fog('#efd3a6', 90, 640);
const hemi = new THREE.HemisphereLight('#cfe6f5', '#a58a66', 1.75); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffe0ae', 3.1), SUN = V(.62, .68, .4).normalize(); sun.castShadow = true; sun.shadow.bias = -.0006; sun.shadow.normalBias = .1;
// Cień całego miasta liczony raz przy wczytaniu; ptaki i ludzie mają pod sobą miękkie plamy (blobs).
Object.assign(sun.shadow.camera, { left: -385, right: 385, top: 310, bottom: -310, near: 1, far: 900 }); sun.position.copy(SUN).multiplyScalar(450); scene.add(sun, sun.target); renderer.shadowMap.needsUpdate = true;
renderer.domElement.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; weather.paintSkies(); });
const city = new City(7); scene.add(city.group);
const weather = new Weather(scene, sun, hemi, city, skyTexture(), renderer);
const bots = new Bots(city, 11), NB = bots.bots.length, SLOT_P = NB, SLOT_C = NB + 24, SLOT_D = NB + 34, SWARM = 22, SWARMS = 4, birds = new PigeonRenderer(SLOT_D + SWARM * SWARMS); birds.flock = SLOT_D; scene.add(birds.group);
const blobs = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), k = g.createRadialGradient(32, 32, 4, 32, 32, 31); k.addColorStop(0, 'rgba(20,28,50,.6)'); k.addColorStop(.5, 'rgba(20,28,50,.42)'); k.addColorStop(1, 'rgba(20,28,50,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; const N = 160, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), N), M = new THREE.Matrix4(); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); let n = 0;
  return {
    begin() { n = 0; },
    add(x, y, z, r, eye) { if (n >= N || Math.abs(x - eye.x) > 90 || Math.abs(z - eye.z) > 90) return; const h = city.H(x, z, y), k = 1 - (y - h) / 26; if (k <= .05) return; M.makeScale(r * k, 1, r * k); M.setPosition(x, h + .05, z); m.setMatrixAt(n++, M); },
    end() { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; } }
  };
})();
const botPos = Array.from({ length: NB }, () => ({ x: 0, y: -99, z: 0, live: false }));
const resize = () => { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
resize();
// Najlepsza grafika: na komputerze do 2 pikseli obrazu na piksel ekranu (limit 14 mln), a gdy karta nie nadąża, nie mniej niż 80% ostrości ekranu.
const finest = () => { const d = devicePixelRatio, r = coarse ? Math.min(d, 2) : Math.max(2, Math.min(d, 2.5)); return [Math.max(Math.min(d, r), Math.min(r, Math.sqrt(14e6 / Math.max(1, innerWidth * innerHeight)))), d * .8]; };
const quality = new Quality(renderer, Math.min(devicePixelRatio, coarse ? 1.3 : 1.75), resize, finest, coarse ? 'mid' : 'top');
addEventListener('resize', () => { if (quality.forced && !renderer.xr.isPresenting) quality.fit(); else resize(); });
/** Dokładność cienia miasta: zależy od urządzenia, gogli i wymuszonej grafiki. */
function shade() {
  const m = sun.shadow.mapSize, [w, h] = vr.on ? quality.forced ? [2048, 2048] : [1024, 1024] : quality.mode === 'low' ? [2048, 1664] : coarse ? [3072, 2560] : quality.forced && renderer.capabilities.maxTextureSize >= 8192 ? [8192, 6656] : [4096, 3328];
  if (m.x === w && m.y === h) return; m.set(w, h); sun.shadow.map?.dispose(); sun.shadow.map = null; renderer.shadowMap.needsUpdate = true;
}
for (const box of document.querySelectorAll('[data-gfx]')) for (const [k, name] of Object.entries(MODES)) { const b = document.createElement('button'), t = document.createElement('b'); b.type = 'button'; b.dataset.mode = k; t.textContent = name[0].toUpperCase() + name.slice(1); b.append(t, { low: 'Słaby sprzęt.', mid: 'Zwykły sprzęt.', top: 'Pełne detale i cienie.' }[k]); b.onclick = () => { quality.choose(k); shade(); calibrate(); showGfx(); }; box.append(b); }
function showGfx() { for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === quality.mode); for (const q of document.querySelectorAll('[data-gfxname]')) q.textContent = MODES[quality.mode]; }
showGfx(); $('fps').hidden = coarse; 

/* ================= stan ================= */
const store = { get: k => { try { return localStorage.getItem('golab.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('golab.' + k, v); } catch { } } };
let net = null, me = null, offset = 0, synced = false, seq = 0, ring = [], sendT = 0;
let pref = 'g', nick = '', locals = new Map(), remotes = new Map(), brains = new Map();
let match = fresh(), round = -1, wasHost = false, lostMsg = '';
let sens = +(store.get('sens') || 1), muted = false;
function fresh() { return { ph: 'menu', rd: 0, end: 0, win: '', as: {}, rot: true, ai: true, bg: 0, bs: 0, wx: 'dzien', kb: [0, -1, 1e9, -1] }; } // bg, bs: ile gołębi i strzelców prowadzi komputer
let frameT = 0; const now = () => (frameT || performance.now()) / 1000 + offset; // w trakcie klatki czas stoi, więc ruch jest równy
const isHost = () => !!net && net.isHost();
// Lista postaci liczona raz na klatkę (stale() po każdej zmianie składu); nie wolno jej modyfikować.
let cast = null; const stale = () => { cast = null; };
const lists = () => { if (!cast) { const all = [...locals.values()]; for (const r of remotes.values()) all.push(...r.views.values()); cast = { all, g: all.filter(a => a.role === 'g'), s: all.filter(a => a.role === 's') }; } return cast; };
const views = () => lists().all, byRole = r => lists()[r];
const nameOf = id => { if (id === VENDOR.id) return VENDOR.name; const a = views().find(v => v.id === id); return a ? a.name || 'Ktoś' : 'Ktoś'; };
const ROLE = { g: 'gołąb', s: 'strzelec' };

/* ================= efekty ================= */
const feathers = (() => {
  const N = 160, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(.07, .2), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), N), p = Array.from({ length: N }, () => ({ life: 0 })), D = new THREE.Object3D(); let k = 0; m.frustumCulled = false; scene.add(m);
  for (let i = 0; i < N; i++) m.setColorAt(i, new THREE.Color(['#cdd2dc', '#8f96a5', '#ffffff', '#4a4e58'][i % 4]));
  let busy = 1, fresh = true; return { burst(x, y, z, n, dust) { busy = 6; m.visible = true; for (let i = 0; i < n; i++) { const q = p[k++ % N], a = Math.random() * 6.28, s = 1 + Math.random() * 3; Object.assign(q, { x, y, z, vx: Math.cos(a) * s, vy: 1 + Math.random() * 3, vz: Math.sin(a) * s, life: dust ? .5 : 3 + Math.random() * 2, on: true, low: -1e9, look: i % 5, r: Math.random() * 6, s: dust ? .3 : 1 }); } },
    clear() { busy = 1; for (const q of p) q.life = 0; },
    step(dt, t) { if (busy < 0) { m.visible = false; return; } busy -= dt; let lo = N, hi = -1; for (let i = 0; i < N; i++) { const q = p[i]; if (q.life <= 0 && !q.on && !fresh) continue; lo = Math.min(lo, i); hi = i; q.on = q.life > 0; if (q.on) { q.life -= dt; q.vx *= 1 - 2 * dt; q.vz *= 1 - 2 * dt; q.vy = Math.max(-.8, q.vy - 7 * dt); q.x += (q.vx + Math.sin(t * 3 + q.r) * .5) * dt; if (q.look-- <= 0) { q.look = 4; q.low = city.H(q.x, q.z, q.y) + .03; } q.y = Math.max(q.low, q.y + q.vy * dt); q.z += q.vz * dt; D.position.set(q.x, q.y, q.z); D.rotation.set(t * 2 + q.r, q.r, t + q.r); D.scale.setScalar(q.s * Math.min(1, q.life)); } else D.scale.setScalar(0); D.updateMatrix(); m.setMatrixAt(i, D.matrix); } fresh = false; if (hi < 0) return; const M = m.instanceMatrix; M.clearUpdateRanges(); M.addUpdateRange(lo * 16, (hi - lo + 1) * 16); M.needsUpdate = true; } };
})();
const corpses = Array.from({ length: 10 }, () => ({ t: -99 })); let corpseK = 0;
const drop = (x, y, z, yaw, gold = false) => { birds.tint(SLOT_C + corpseK % 10, corpseK % 10 + SLOT_C, gold); return Object.assign(corpses[corpseK++ % 10], { x, y, z, yaw, vy: 1.5, t: now(), spin: 0 }); };
const pelletG = new THREE.BoxGeometry(.03, .03, 1.6), pelletM = new THREE.MeshBasicMaterial({ color: '#fff3c4' }), pellets = Array.from({ length: 72 }, () => { const m = new THREE.Mesh(pelletG, pelletM); m.visible = false; scene.add(m); return { m, on: false }; });
// kupy: spadające kulki i plamy (wspólne dla graczy i botów, żeby zrzut nie zdradzał gracza)
const WHITE = new THREE.MeshLambertMaterial({ color: '#f4f2e6' }), dropG = new THREE.SphereGeometry(.075, 8, 6), drops = Array.from({ length: 30 }, () => { const m = new THREE.Mesh(dropG, WHITE); m.visible = false; scene.add(m); return { m, on: false }; });
const replay = new Replay({ scene, renderer, city, birds, blobs, weather, pellets, drops, feathers, play: sfx.play, eye: EYE, cull: cam => cull(cam) });
{ const burst = feathers.burst; feathers.burst = (...a) => { replay.log('f', a, now()); burst(...a); }; const skip = new Set(['hit', 'bad', 'reveal', 'reload', 'win', 'flap', 'coo']); sfx.tap.fn = (n, p) => { if (!skip.has(n)) replay.log('s', [n, p], now()); }; }
const splats = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2), WHITE.clone(), 120); splats.frustumCulled = false; splats.receiveShadow = true; scene.add(splats); let splatK = 0;
{ const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 120; i++) splats.setMatrixAt(i, z); }
function splat(x, y, z) { const M = new THREE.Matrix4(); for (const [dx, dz, r] of [[0, 0, .2], [.2, .07, .08], [-.13, .19, .07]]) { M.makeScale(r, 1, r * .85).setPosition(x + dx, city.H(x + dx, z + dz, y + .1) + .035, z + dz); if (Math.abs(M.elements[13] - y) < .5) splats.setMatrixAt(splatK++ % 120, M); } splats.instanceMatrix.needsUpdate = true; sfx.play('splat', { x, y, z }); }
/** Wspomaganie zrzutu: strzelec, w którego kupa trafi po lekkiej korekcie toru, albo null. */
// Strzał z siadu: kupa leci tam, gdzie gołąb patrzy, a startuje tuż za krawędzią dachu.
function perchShot(a) {
  const f = dirOf(look.yaw, look.pitch), yaw = vr.on ? mine.yaw : look.yaw, d = vr.on ? dirOf(mine.yaw, mine.pitch) : f, o = dirOf(yaw, 0), V0 = 11; let edge = 0; for (let q = .2; q <= 2.4; q += .2) { const h = city.H(a.x + o.x * q, a.z + o.z * q); if (h > a.y + .7) break; if (h < a.y - 2.5) { edge = q + .2; break; } }
  return { x: a.x + o.x * edge, y: a.y + .3, z: a.z + o.z * edge, vx: d.x * V0 / .85, vy: Math.min(0, d.y) * V0 / .5, vz: d.z * V0 / .85, edge };
}
function assist(a) {
  let best = null, bd = RULES.assist; for (const s of byRole('s')) {
    if (s.dead || a.y < s.y + 2.2) continue; const q = dropPoint(a, city, s.y + 1.6); if (q.y > s.y + 2 || q.t < .1) continue;
    const tx = s.x + (s.vx || 0) * q.t, tz = s.z + (s.vz || 0) * q.t, d = Math.hypot(tx - q.x, tz - q.z); if (d < bd) { bd = d; best = { s, x: tx, z: tz, t: q.t, vx: (tx - q.x) / q.t / .85, vz: (tz - q.z) / q.t / .85 }; }
  } return best;
}
function launch(o, vx, vy, vz, own) { const d = drops.find(q => !q.on) || drops[0]; Object.assign(d, { on: true, x: o.x, y: o.y + .1, z: o.z, vx: vx * .85, vy: Math.min(0, vy * .5), vz: vz * .85, own, life: 6 }); d.m.visible = true; d.m.position.set(d.x, d.y, d.z); }
function stepDrops(dt) {
  for (const d of drops) {
    if (!d.on) continue; const n = Math.ceil(dt / .012), h = dt / n; let end = (d.life -= dt) <= 0;
    for (let i = 0; i < n && !end; i++) {
      const was = d.y; d.vy -= RULES.dropG * h; d.x += d.vx * h; d.y += d.vy * h; d.z += d.vz * h;
      if (d.own && match.ph === 'play') for (const s of byRole('s')) if (!s.dead && d.y > s.y + .2 && d.y < s.y + 1.95 && Math.hypot(d.x - s.x, d.z - s.z) < (d.own.ai ? .55 : .9)) { emit('O', d.own.id, s.id, d.x, d.y, d.z); end = true; break; }
      const floor = city.H(d.x, d.z, was); if (!end && d.y <= floor) { splat(d.x, floor, d.z); end = true; }
    }
    d.m.position.set(d.x, d.y, d.z); if (end) d.on = d.m.visible = false;
  }
}
const mark = new THREE.Mesh(new THREE.RingGeometry(.42, .6, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .85, depthTest: false, fog: false })); mark.renderOrder = 4; mark.visible = false; scene.add(mark);
const ARC = 22, arc = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC * 3), 3)), new THREE.PointsMaterial({ color: '#ffffff', size: 5, sizeAttenuation: false, depthTest: false, transparent: true, opacity: .9, fog: false })); arc.frustumCulled = false; arc.renderOrder = 4; arc.visible = false; scene.add(arc);
function dropMark() {
  const b = me; mark.visible = !!b && b.role === 'g' && !b.dead && (!b.ground || b.squat) && playing() && !paused; arc.visible = mark.visible && !!b.squat; if (!mark.visible) return; const a = b.squat ? { ...perchShot(b), dropT: b.dropT } : b; let p = dropPoint(a, city); const hit = assist(a);
  if (arc.visible) { const P = arc.geometry.attributes.position, T = hit ? hit.t : p.t, vx = (a.vx + (hit ? hit.vx : 0)) * .85, vz = (a.vz + (hit ? hit.vz : 0)) * .85, vy = Math.min(0, a.vy * .5); for (let i = 0; i < ARC; i++) { const u = T * (i + 1) / (ARC + 1); P.setXYZ(i, a.x + vx * u, a.y + .1 + vy * u - RULES.dropG * u * u / 2, a.z + vz * u); } P.needsUpdate = true; arc.material.color.set(hit ? '#ff3b20' : '#ffffff'); }
  if (hit) p = { x: hit.x, y: hit.s.y, z: hit.z };
  const k = clamp(camera.getWorldPosition(V(0, 0, 0)).distanceTo(V(p.x, p.y, p.z)) * .035, .8, 3); mark.position.set(p.x, p.y + .06, p.z); mark.scale.setScalar(k); mark.material.color.set(hit ? '#ff3b20' : now() - a.dropT < RULES.dropGap ? '#8a8f94' : '#ffffff');
}
// Chmara: ptaki w barwach przyzywającego; część leci w szyku razem z nim, część krąży dookoła.
const swarms = Array.from({ length: SWARMS }, (_, n) => ({ on: false, base: SLOT_D + n * SWARM, pos: Array.from({ length: SWARM }, () => ({ x: 0, y: 0, z: 0, live: false })) }));
const swarmOf = id => swarms.find(s => s.on && s.id === id);
function summon(id, x, y, z, seed) {
  const s = swarms.find(q => !q.on) || swarms.reduce((a, b) => a.t0 < b.t0 ? a : b), a = views().find(v => v.id === id), tint = strHash(id + (a?.name || '')) % 999;
  Object.assign(s, { on: true, id, seed, t0: now(), c: { x, y, z }, yaw: a?.face || 0, dead: new Set() }); for (let k = 0; k < SWARM; k++) { birds.tint(s.base + k, tint, a?.gold); s.pos[k].live = false; }
}
function drawSwarms(dt, t, eye) {
  for (const s of swarms) {
    if (!s.on) continue; const u = t - s.t0, D = SKILL.g.dur; if (u > D || !playing()) { s.on = false; for (let k = 0; k < SWARM; k++) { birds.hide(s.base + k); s.pos[k].live = false; } continue; }
    const a = views().find(v => v.id === s.id && !v.dead), c = s.c; if (a) { const w = 1 - Math.exp(-9 * dt); c.x += (a.x - c.x) * w; c.y += (a.y - c.y) * w; c.z += (a.z - c.z) * w; s.yaw = a.face; } const land = a && a.mode < 2, come = 1 - clamp(u / 1.6, 0, 1), go = clamp((u - D + 1.6) / 1.6, 0, 1);
    for (let k = 0; k < SWARM; k++) {
      const p = s.pos[k], h = i => hash(s.seed + k, i); if (s.dead.has(k)) { p.live = false; birds.hide(s.base + k); continue; }
      const form = k % 2 === 0, r = form ? 1 + h(1) * 3.6 : 3 + h(1) * 5, an = h(2) * 6.283 + (form ? Math.sin(u * .8 + k) * .5 : (k % 4 === 1 ? 1 : -1) * u * 9.5 / r), out = h(3) * 6.283, far = 34 * come * come + 38 * go * go, sit = land && form && !come && !go;
      const x = c.x + Math.cos(an) * r + Math.cos(out) * far, z = c.z + Math.sin(an) * r + Math.sin(out) * far, g = city.H(x, z); let y = c.y + (sit ? 0 : (form ? (h(4) - .45) * 2.2 : h(4) * 4) + Math.sin(u * 2 + k) * .3 + 10 * come + 15 * go); y = sit ? g : Math.max(g + .3, y);
      const vx = x - p.x, vz = z - p.z, mv = Math.hypot(vx, vz), was = p.live; if (sit) p.yaw = was ? p.yaw : s.yaw; else if (!was) p.yaw = s.yaw; else if (mv > .01) p.yaw += wrapAngle(yawOf(vx, vz) - p.yaw) * Math.min(1, dt * 12);
      Object.assign(p, { x, y, z, live: true, pitch: 0, roll: form || sit ? 0 : (k % 4 === 1 ? -.45 : .45), mode: sit ? 0 : hash(s.seed + k, Math.floor(t / 1.3)) < .75 ? 2 : 3, peck: sit ? Math.max(0, Math.sin(t * 5 + k * 2)) * (h(5) < .6 ? 1 : 0) : 0 }); birds.set(s.base + k, p, t, dt); blobs.add(x, y, z, .42, eye);
    }
  }
}
// Co słyszy strzelec: każdy lecący ptak szumi skrzydłami, milczy tylko gracz (także bot-gracz), który szybuje.
const HEAR = 30; let heard = [];
function wingNoise(e) {
  heard = []; if (me?.role !== 's' || me.dead || !playing()) return heard;
  const add = (id, p, vol, rate) => { const d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z); if (d < HEAR) heard.push({ id, x: p.x, y: p.y, z: p.z, d, vol: vol * clamp((HEAR - d) / 14, 0, 1), rate }); };
  botPos.forEach((b, i) => { if (b.live && b.mode >= 2) add(i, b, b.mode === 2 ? .8 : .45, .94 + (i % 7) * .02); });
  swarms.forEach((s, n) => { if (s.on) s.pos.forEach((p, k) => { if (p.live && p.mode >= 2) add(`c${n}.${k}`, p, .7, .94 + k % 7 * .02); }); });
  for (const a of byRole('g')) if (!a.dead && a.mode === 2) add(a.id, a, a.speed > 14 ? 1.2 : .8, a.speed > 14 ? 1.2 : 1);
  return heard.sort((a, b) => a.d - b.d);
}
// Bystre oko: znaczniki nad gołębiami-graczami, widoczne przez ściany tylko dla tego strzelca
let revealT = -99; const eyes = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.ConeGeometry(.5, 1, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ff2fa0', depthTest: false, transparent: true, opacity: .95, fog: false })); m.renderOrder = 6; m.visible = false; scene.add(m); return m; });
const seeing = () => me?.role === 's' && !me.dead && playing() && now() - revealT < SKILL.s.dur;
// Napastnik: gołąb, który dziobnął lub osrał tego strzelca, świeci mu przez 3 sekundy.
const LIT = 3, lit = new Map(), litNow = a => (lit.get(a.id) ?? -99) > now(), light = (id, sec) => lit.set(id, Math.max(lit.get(id) ?? -99, now() + sec)); // id -> do kiedy świeci
// Latarka: gracz-gołąb w snopie światła, niezasłonięty, po chwili zaczyna świecić; zwykłe ptaki nie.
const BEAM = { angle: .25, range: 42, hold: .2, glow: 1.5 }, beamT = new Map();
// Czy latarka strzelca s świeci na gołębia a (z wysokości oczu, bez przeszkód po drodze).
function beamOn(s, a) {
  if (s.dead || s.dark || a.dead) return false; const o = { x: s.x, y: s.y + eyeOf(s) - .12, z: s.z }, f = dirOf(s.yaw, s.pitch), dx = a.x - o.x, dy = a.y + .3 - o.y, dz = a.z - o.z, D = Math.hypot(dx, dy, dz) || .01, d = { x: dx / D, y: dy / D, z: dz / D };
  return D < BEAM.range && d.x * f.x + d.y * f.y + d.z * f.z > Math.cos(BEAM.angle) && city.ray(o, d, D) >= D - .6;
}
function torchSpot(dt) {
  if (!weather.now.torch || me?.role !== 's' || me.dead || me.dark || match.ph !== 'play') return beamT.clear();
  for (const a of byRole('g')) { const T = beamOn(me, a) ? (beamT.get(a.id) || 0) + dt : 0; beamT.set(a.id, T); if (T >= BEAM.hold) light(a.id, BEAM.glow); }
}
const halos = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), k = g.createRadialGradient(32, 32, 2, 32, 32, 32); k.addColorStop(0, 'rgba(255,60,30,.12)'); k.addColorStop(.5, 'rgba(255,60,30,.3)'); k.addColorStop(.72, 'rgba(255,50,25,.95)'); k.addColorStop(.82, 'rgba(255,50,25,.9)'); k.addColorStop(1, 'rgba(255,50,25,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; return Array.from({ length: 6 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false })); m.renderOrder = 19; m.visible = false; scene.add(m); return m; }); })(); // nad plamą kupy na ekranie
for (const m of eyes) m.renderOrder = 20;
const spotted = () => me?.role === 's' && !me.dead && playing() ? byRole('g').filter(a => !a.dead && (seeing() || litNow(a))) : [];
function drawEyes(t) { const g = spotted(), e = camera.getWorldPosition(V(0, 0, 0)); eyes.forEach((m, i) => { const a = g[i]; m.visible = !!a; if (!a) return; const s = clamp(e.distanceTo(V(a.x, a.y, a.z)) * .03, .25, 7) * (camera.fov / 72); m.scale.setScalar(s); m.position.set(a.x, a.y + 1 + s * .7 + Math.sin(t * 5) * s * .15, a.z); m.rotation.y = t * 3; });
  const L = g.filter(litNow); halos.forEach((m, i) => { const a = L[i]; m.visible = !!a; if (!a) return; m.position.set(a.x, a.y + .35, a.z); m.scale.setScalar(Math.max(2.8, e.distanceTo(m.position) * .11 * (camera.fov / 72)) * (1 + .12 * Math.sin(t * 9))); }); }
const skillText = t => { const k = SKILL[me.role], left = Math.ceil(me.skillAt - t); return `${k.name}: ${left > 0 ? left + ' s' : vr.on ? 'gotowe, wciśnij prawą gałkę' : touch.on ? 'gotowe' : 'gotowe, klawisz R'}`; };
function label(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = '700 34px Rubik, Arial'; g.textAlign = 'center'; g.lineWidth = 7; g.strokeStyle = 'rgba(20,25,30,.8)'; g.strokeText(text, 128, 42, 240); g.fillStyle = color; g.fillText(text, 128, 42, 240);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true, fog: false })); s.renderOrder = 5; scene.add(s); return s;
}
let foeHid = 0; // jakiś strzelec jest ukryty: 1 całkiem, 2 pod przystankiem, wtedy gołąb widzi jego obszar na mapce
const beacon = new THREE.Mesh(new THREE.ConeGeometry(.5, 1, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ff4a2e', depthTest: false, transparent: true, opacity: .9, fog: false })); beacon.renderOrder = 6; beacon.visible = false; scene.add(beacon);

/* ================= obraz postaci ================= */
const bodies = new Map(); // id -> {human,label,slot,role}
const freeSlots = Array.from({ length: 24 }, (_, i) => SLOT_P + i);
function bodyFor(a) {
  const key = a.role + '|' + a.name + '|z' + (a.gold || 0); let b = bodies.get(a.id); if (b && b.key === key) return b; if (b) dropBody(a.id);
  b = { key, role: a.role }; const h = strHash(a.id + a.name);
  if (a.role === 's') { b.human = new Human(h); scene.add(b.human.group); } else { b.slot = freeSlots.shift(); if (b.slot !== undefined) birds.tint(b.slot, h % 999, a.gold); }
  b.label = label(a.name || 'Gracz', a.role === 's' ? '#ffd9a8' : '#bfe8ff'); bodies.set(a.id, b); return b;
}
function dropBody(id) { const b = bodies.get(id); if (!b) return; if (b.human) scene.remove(b.human.group); if (b.slot !== undefined) { birds.hide(b.slot); freeSlots.push(b.slot); } scene.remove(b.label); b.label.material.map.dispose(); b.label.material.dispose(); bodies.delete(id); }

/* ================= zdarzenia ================= */
const n3 = v => Math.round(v * 1000) / 1000;
function emit(...e) { const q = [++seq, ...e.map(v => typeof v === 'number' ? n3(v) : v)]; q.at = performance.now(); ring.push(q); if (ring.length > 14) ring.shift(); apply(e); }
/** Wypuszcza śruty jednego strzału. own: postać tego gracza, który liczy trafienia; u innych śruty tylko lecą. */
function spray(o, D, W, seed, own, id, from, hits) {
  const A = V(0, 1, 0).cross(D).normalize(), B = D.clone().cross(A);
  for (let i = 0; i < W.pellets; i++) {
    const a = i * 2.4 + hash(seed, i) * .8, r = Math.tan(W.spread) * Math.sqrt(W.pellets > 1 ? i / W.pellets : hash(seed, 77)), d = D.clone().addScaledVector(A, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r).normalize(), max = city.ray(o, d, W.range), p = pellets.find(q => !q.on) || pellets[0];
    Object.assign(p, { on: true, o, d, own, id, W, hits, s: 0, max, wall: max < W.range - .01, from }); p.m.visible = true; p.m.position.copy(from); p.m.lookAt(o.x + d.x * 60, o.y + d.y * 60, o.z + d.z * 60);
  }
}
function apply(e) {
  const t = now(), [k] = e; if (k === 'H' && e[1] === VENDOR.id) replay.key = replay.clip = null; else if (match.ph === 'play' && 'HPO'.includes(k)) replay.mark(t, k === 'H' ? e[2] : e[1], k === 'H' ? e[1] : e[2]); // możliwa akcja decydująca
  if (k === 'S') {
    const [, id, x, y, z, dx, dy, dz, wi, seed, lvl] = e, o = { x, y, z }, w = wi === 1 || wi === 2 ? wi : 0, W = gunOf(w, lvl), own = locals.get(id); if (![x, y, z, dx, dy, dz].every(Number.isFinite)) return;
    const from = V(x, y, z), hits = new Set(), D = V(dx, dy, dz).normalize(); if (own === me && gunMuzzle) gunMuzzle.getWorldPosition(from);
    spray(o, D, W, num(seed), own, id, from, hits);
    if (w === 1) feathers.burst(from.x + D.x * .3, from.y + D.y * .3, from.z + D.z * .3, 5, true); sfx.play(['shot', 'boom', 'rapid'][w], o); bots.scare(x, z, t);
  } else if (k === 'H') {
    const [, by, id, x, y, z] = e, v = locals.get(id); feathers.burst(x, y, z, 26); drop(x, y, z, 0, views().find(a => a.id === id)?.gold); sfx.play('poof', { x, y, z });
    if (locals.has(by)) locals.get(by).score++; if (by === me?.id) { toast('Trafiony! To był gracz.'); sfx.play('hit'); earn('ustrzelone'); }
    if (v && !v.dead) { v.lives--; v.dead = true; v.back = t + RULES.respawn; v.act = null; if (v === me) toast(v.lives > 0 ? `Zestrzelony! Zostały życia: ${v.lives}` : 'Zestrzelony! Koniec żyć, oglądasz do końca rundy.'); }
    feed(`${nameOf(by)} ustrzelił(a) gołębia: ${nameOf(id)}`);
  } else if (k === 'B') {
    const [, by, i, x, y, z] = e; if (!(i >= 0 && i < NB)) return; bots.kill(i, t); feathers.burst(x, y, z, 20); drop(x, y, z, 0); sfx.play('poof', { x, y, z });
    const h = locals.get(by); if (h) { h.hp = Math.max(1, h.hp - RULES.innocent); if (h === me) { toast(`Niewinny gołąb! −${RULES.innocent} zdrowia`); sfx.play('bad'); } }
  } else if (k === 'P') {
    const [, by, id] = e, v = locals.get(id), w = views().find(a => a.id === id); if (w) { sfx.play('peck', w); sfx.play('ouch', w); feathers.burst(w.x, w.y + 1.6, w.z, 3); }
    if (locals.has(by)) locals.get(by).score++; if (by === me?.id) toast('Dziab!');
    if (v && !v.dead && match.ph === 'play') { if (v === me) light(by, LIT); v.hp -= damage(RULES.peck); if (v === me) { hurt = 1; if (vr.on) pulse(1, 150); } if (v.hp <= 0) { v.hp = 0; v.dead = true; v.back = Infinity; if (v === me) toast('Zadziobany! Oglądasz do końca rundy.'); feed(`${nameOf(id)} został(a) zadziobany(a)`); } }
  } else if (k === 'D') {
    const [, id, x, y, z, vx, vy, vz] = e; if (![x, y, z, vx, vy, vz].every(Number.isFinite)) return; launch({ x, y, z }, vx, vy, vz, locals.get(id)); sfx.play('drop', { x, y, z });
  } else if (k === 'R') {
    const [, id, x, y, z, seed] = e; if (![x, y, z].every(Number.isFinite)) return; summon(id, x, y, z, num(seed)); sfx.play('swarm', { x, y, z }); if (id === me?.id) toast('Chmara! Zmieszaj się z nią.');
  } else if (k === 'X') {
    const [, , id, i, x, y, z] = e; swarmOf(id)?.dead.add(i); if ([x, y, z].every(Number.isFinite)) { feathers.burst(x, y, z, 16); drop(x, y, z, 0, views().find(a => a.id === id)?.gold); sfx.play('poof', { x, y, z }); }
  } else if (k === 'K') {
    const [, id, n] = e; if (n !== match.kb[0] || ateN === n) return; ateN = n; const a = views().find(q => q.id === id), v = locals.get(id); if (a) sfx.play('munch', a); feed(`${nameOf(id)} zjadł(a) kebaba`);
    if (v && !v.dead) { v.hp = Math.min(RULES.hp, v.hp + KEBAB.heal); v.keb = now() + KEBAB.hide; if (v === me) { toast(`Smacznego! +${KEBAB.heal} zdrowia i ${KEBAB.hide} s poza mapą`); if (vr.on) pulse(.4, 200); earn('kebaby'); } } if (isHost()) match.kb = [n + 1, -1, now() + KEBAB.next, match.kb[1]];
  } else if (k === 'V') { // sprzedawca z budki: ['V', gołąb] = ostrzeżenie, z kierunkiem i ziarnem = strzał; trafienia liczy właściciel gołębia
    const [, id, dx, dy, dz, seed] = e; if (!kebab.site) return; const shot = [dx, dy, dz].every(Number.isFinite), q = kebab.muzzle(), v = locals.get(id); if (vendor.id !== id || t > vendor.end) sfx.play('reload', q); vendor.id = id; vendor.end = t + VENDOR.gap + 1.2;
    if (shot) { const D = V(dx, dy, dz).normalize(), o = { x: q.x, y: q.y, z: q.z }; vendor.shotT = t; kebab.over(() => spray(o, D, { ...WEAPONS[0], range: VENDOR.range + 3 }, num(seed), v ? keeper : null, VENDOR.id, V(q.x + D.x * .9, q.y + D.y * .9, q.z + D.z * .9), new Set())); sfx.play('shot', o); bots.scare(q.x, q.z, t); }
    else if (v && v === me) { toast('Pan od kebaba wyciąga wiatrówkę! Uciekaj od budki'); if (vr.on) pulse(.5, 200); }
  } else if (k === 'G') {
    feed(`${nameOf(e[1])} zabrał(a) broń: ${nameOf(e[2])}`);
  } else if (k === 'W') {
    if (e[1] === me?.id) { revealT = t; sfx.play('reveal'); toast('Bystre oko: to są gracze!'); }
  } else if (k === 'O') {
    const [, by, id, x, y, z] = e, v = locals.get(id); if ([x, y, z].every(Number.isFinite)) { sfx.play('splat', { x, y, z }); sfx.play('yuck', { x, y, z }); } if (locals.has(by)) locals.get(by).score++; if (by === me?.id) { toast('Prosto w strzelca!'); earn('osrane'); }
    if (v && !v.dead && match.ph === 'play') { if (v === me) light(by, LIT); v.dirt = Math.min(99, v.dirt + 18); const hp = RULES.poop; v.hp = Math.max(0, v.hp - hp); if (v === me) { smear = 1; if (vr.on) pulse(.8, 200); toast(`Fuuuj! −${hp} zdrowia`); } if (v.hp <= 0) { v.dirt = 100; v.dead = true; v.back = Infinity; if (v === me) toast('Osrany po uszy! Oglądasz do końca rundy.'); feed(`${nameOf(id)} został(a) doszczętnie osrany(a)`); } }
  } else if (k === 'C') { const [, , x, y, z] = e; if ([x, y, z].every(Number.isFinite)) sfx.play('coo', { x, y, z }); }
}
// Im więcej gołębi na jednego strzelca, tym słabsze pojedyncze dziabnięcie; przy przewadze strzelców gołębie mają więcej żyć.
const count = r => Math.max(1, byRole(r).length), damage = full => Math.max(4, Math.round(full / clamp(Math.sqrt(count('g') / count('s')), 1, 2)));
// Wygląd postaci: skórki gołębia i czapki strzelca. Pozycja: [nazwa, za co, ile]. Liczniki są w tej przeglądarce, wybrany wygląd widzą wszyscy.
const GEAR = { g: [['Zwykły'], ['Złoty', 'osrane', 10], ['Tęczowa platyna', 'osrane', 50]], s: [['Kaszkiet'], ['Fez', 'kebaby', 10], ['Uszanka', 'ustrzelone', 10], ['Głowa gołębia', 'ustrzelone', 50]] };
const DEED = { osrane: ['osrań', 'Osraj strzelców'], kebaby: ['kebabów', 'Zjedz kebaby z budki'], ustrzelone: ['gołębi', 'Ustrzel gołębie-graczy'] }, tally = {}; for (const k in DEED) tally[k] = Math.max(0, Math.round(+store.get(k)) || 0);
/* dawne numery platyny (3 i 4) wskazują teraz jedyną, tęczową (2) */
const isOpen = (r, i) => { const q = GEAR[r][i]; return !!q && (!q[1] || tally[q[1]] >= q[2]); }, WORN = { g: 'skorka', s: 'czapka' }, worn = { g: Math.min(2, Math.round(+(store.get('skorka') ?? (store.get('zloty') === '1' ? 1 : 0))) || 0), s: Math.round(+store.get('czapka')) || 0 }; for (const r in worn) if (!isOpen(r, worn[r])) worn[r] = 0;
let lookWho = 'g', lookAt = null; // co pokazuje zakładka: rola i oglądana pozycja (null = założona)
function wearGear() { if (me) { me.gold = me.role === 'g' ? worn.g : 0; me.hat = me.role === 's' ? worn.s : 0; } }
function putOn(r, i) { if (isOpen(r, i)) { worn[r] = i; store.set(WORN[r], i); wearGear(); } showGear(); }
function showGear() {
  for (const q of document.querySelectorAll('[data-gear]')) { const r = q.dataset.gear; q.replaceChildren(...GEAR[r].map(([name, k, n], i) => { const o = new Option(isOpen(r, i) ? name : `${name}: ${tally[k]} z ${n} ${DEED[k][0]}`, i); o.disabled = !isOpen(r, i); return o; })); q.value = worn[r]; }
  for (const b of document.querySelectorAll('[data-who]')) b.setAttribute('aria-pressed', b.dataset.who === lookWho); const r = lookWho, at = lookAt ?? worn[r];
  $('lookList').replaceChildren(...GEAR[r].map(([name, k, n], i) => { const b = document.createElement('button'), open = isOpen(r, i); b.textContent = name; b.setAttribute('aria-pressed', i === at); if (!open) { const s = document.createElement('small'); s.textContent = `${tally[k]} z ${n}`; b.append(s); b.className = 'shut'; } b.onclick = () => { lookAt = i; putOn(r, i); }; return b; }));
  const [name, k, n] = GEAR[r][at]; $('lookInfo').textContent = isOpen(r, at) ? `Założone: ${name.toLowerCase()}` : `${DEED[k][1]}: ${tally[k]} z ${n}`;
}
for (const q of document.querySelectorAll('[data-gear]')) q.onchange = () => { lookAt = null; putOn(q.dataset.gear, +q.value); };
for (const b of document.querySelectorAll('[data-who]')) b.onclick = () => { lookWho = b.dataset.who; lookAt = null; showGear(); };
/** Kolejne osranie, kebab albo ustrzelony gołąb: odblokowuje wygląd albo pokazuje postęp. */
function earn(k) {
  store.set(k, ++tally[k]); showGear(); const all = Object.values(GEAR).flat().filter(q => q[1] === k), fresh = all.filter(q => q[2] === tally[k]), next = all.find(q => q[2] > tally[k]);
  if (fresh.length) { toast(`Odblokowane: ${fresh[0][0] === 'Złoty' ? 'złoty gołąb' : fresh[0][0].toLowerCase()}! Wybierzesz w przerwie lub w menu`); sfx.play('reveal'); } else if (next) feed(`${next[0] === 'Złoty' ? 'Złoty gołąb' : next[0]}: ${tally[k]} z ${next[2]} ${DEED[k][0]}`);
}
const preview = new Preview(renderer); function drawLook(dt, t) { if (phase === 'menu' && !vr.on && !document.querySelector('[data-pane=look]').hidden) preview.draw($('lookView'), lookWho, lookAt ?? worn[lookWho], t, dt); }
function feed(text) { const p = document.createElement('p'); p.textContent = text; $('feed').prepend(p); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => p.remove(), 7000); }
let toastT = 0, toastText = ''; function toast(s) { toastText = s; toastT = 2.6; $('toast').textContent = s; $('toast').classList.add('on'); }

/* ================= sieć ================= */
const num = (v, d = 0) => Number.isFinite(v) ? v : d, str = (v, n) => String(v ?? '').slice(0, n);
const slim = o => { for (const k in o) if (o[k] === 0 || o[k] === '') delete o[k]; return o; }; // zera i puste pola odbiorca uzupełnia sam
const n2 = v => Math.round(v * 100) / 100;
// Ruch leci w każdym pakiecie, reszta (imię, zdrowie, broń…) tylko po zmianie i co pół sekundy na wypadek zgubionego pakietu.
const packMove = (a, t) => slim({ i: a.id, p: [n2(a.x), n2(a.y), n2(a.z)], y: n3(a.role === 'g' ? a.face : a.yaw), q: n2(a.role === 'g' && a.ground ? 0 : a.pitch), l: n2(a.roll), m: a.mode, k: t - a.peckT < .35 ? 1 : 0, sp: Math.round(a.speed * 10) / 10 });
const packShort = q => [q.i, ...q.p, q.y || 0, q.q || 0, q.l || 0, q.m || 0, q.k || 0, q.sp || 0], unShort = a => ({ i: a[0], p: [a[1], a[2], a[3]], y: a[4], q: a[5], l: a[6], m: a[7], k: a[8], sp: a[9] });
const packRest = a => slim({ n: a.ai ? '' : a.name, r: a.role, h: a.hp, v: a.lives, s: a.score, d: a.dead ? 1 : 0, o: a.dirt, w: a.w, f: a.dark ? 1 : 0, c: a.cr ? 1 : 0, j: a.hid || a.keb ? 1 : a.bus ? [Math.round(a.bus.x), Math.round(a.bus.z)] : 0, u: a.got?.length ? a.got.join(' ') : 0, g: a.gold || 0, q: a.hat || 0 });
let sendN = 0, sendKey = '', sendHot = 0;
function send() {
  if (!net || !net.online) return; const keep = net.whole ? 2500 : 900; while (ring.length && performance.now() - ring[0].at > keep) ring.shift();
  const t = now(), mine = match.ph === 'menu' ? [] : [...locals.values()], rest = mine.map(packRest), head = { w: pref, n: nick }; if (isHost()) head.m = { ph: match.ph, rd: match.rd, end: n3(match.end), win: match.win, why: match.why, kb: match.kb.map(n3), as: match.as, rot: match.rot, ai: match.ai, bg: match.bg, bs: match.bs, wx: match.wx };
  const key = JSON.stringify([head, rest]); if (key !== sendKey) { sendKey = key; sendHot = 3; } const full = net.whole || sendHot > 0 || sendN % 10 === 0; sendN++; sendHot--;
  const s = { t: n3(t), a: mine.map((a, i) => { const q = packMove(a, t); return full ? Object.assign(q, rest[i]) : packShort(q); }) }; if (ring.length) s.e = ring; if (full) Object.assign(s, head); else s.z = 1; net.send(s);
}
function onState(from, s) {
  if (!s || typeof s !== 'object' || remotes.size > 16) return; let r = remotes.get(from), T = num(s.t);
  if (!r) { r = { id: from, views: new Map(), buf: new Map(), seq: Math.max(0, ...(Array.isArray(s.e) ? s.e.map(e => num(e?.[0])) : [])) }; remotes.set(from, r); if (match.ph === 'play') feed(`${str(s.n, 14) || 'Ktoś'} dołącza`); }
  if (T < r.T && r.T - T < 2) return; r.T = T; // starszy pakiet niż już znany
  const full = !s.z; r.seen = performance.now(); if (full) { r.pref = s.w === 's' ? 's' : 'g'; r.name = str(s.n, 14); r.host = !!s.m; } // z: skrócony pakiet, tylko ruch
  if (r.host && !isHost()) {
    const o = T - performance.now() / 1000; offset = !synced || Math.abs(o - offset) > 1 ? o : Math.max(offset - .0003, o); synced = true; const m = s.m;
    if (m) match = { ph: ['lobby', 'play', 'over'].includes(m.ph) ? m.ph : 'lobby', rd: num(m.rd), end: num(m.end), win: m.win === 'g' ? 'g' : m.win === 's' ? 's' : '', why: m.why === 'ai' ? 'ai' : '', kb: kbOf(m.kb), as: m.as && typeof m.as === 'object' ? m.as : {}, rot: !!m.rot, ai: !!m.ai, bg: botN(m.bg), bs: botN(m.bs), wx: Object.hasOwn(WEATHER, m.wx) ? m.wx : 'dzien' };
  }
  const late = clamp(now() - T, 0, .6); r.late = r.late === undefined ? late : Math.max(late, r.late * .985 + late * .015); // ile spóźniają się pakiety tego gracza
  const have = new Set(); stale();
  for (const raw of (Array.isArray(s.a) ? s.a : []).slice(0, 2 * MAXBOT + 1)) {
    const a = Array.isArray(raw) ? unShort(raw) : raw; if (!a || !Array.isArray(a.p)) continue; const id = a.i === from || String(a.i).startsWith('ai') ? str(a.i, 40) : from; have.add(id);
    let v = r.views.get(id); if (!v && !full) continue; if (!v) { v = makeActor(id, 'g'); v.remote = true; r.views.set(id, v); r.buf.set(id, []); }
    if (full) Object.assign(v, { role: a.r === 's' ? 's' : 'g', gold: a.g > 0 && a.g < GEAR.g.length ? Math.round(a.g) : 0, hat: a.q > 0 && a.q < GEAR.s.length ? Math.round(a.q) : 0, name: str(a.n, 14) || botName(id), hp: num(a.h), lives: num(a.v), score: num(a.s), dirt: num(a.o), w: a.w === 1 || a.w === 2 ? a.w : 0, dark: !!a.f, dead: !!a.d, cr: !!a.c, eye: a.c ? 1.02 : EYE, hid: a.j === 1 ? {} : null, bus: Array.isArray(a.j) ? { x: num(a.j[0]), z: num(a.j[1]) } : null, got: typeof a.u === 'string' ? a.u.slice(0, 700).split(' ').slice(0, 16) : [] });
    const b = r.buf.get(id), q = { t: T, x: num(a.p[0]), y: num(a.p[1]), z: num(a.p[2]), yaw: num(a.y), pitch: num(a.q), roll: num(a.l), mode: num(a.m), k: a.k ? 1 : 0, sp: num(a.sp) }; if (!b.length || T > b[b.length - 1].t) b.push(q); if (b.length > 24) b.shift();
  }
  for (const id of r.views.keys()) if (!have.has(id)) { r.views.delete(id); r.buf.delete(id); dropBody(id); }
  for (const e of Array.isArray(s.e) ? s.e : []) if (Array.isArray(e) && num(e[0]) > r.seq) { r.seq = e[0]; apply(e.slice(1)); }
}
function onLeave(from) { const r = remotes.get(from); if (!r) return; for (const id of r.views.keys()) dropBody(id); remotes.delete(from); stale(); feed(`${r.name || 'Ktoś'} wychodzi`); }
function interpolate(dt) {
  for (const r of remotes.values()) { const want = clamp((r.late || 0) + .07, .11, .4); r.dly = r.dly === undefined ? want : r.dly + clamp(want - r.dly, -.06 * dt, .3 * dt); const t = now() - r.dly; // opóźnienie zmienia się płynnie, więc postacie nie cofają się po spóźnionym pakiecie
    for (const [id, v] of r.views) {
    const b = r.buf.get(id); if (!b.length) continue; let i = b.length - 1; while (i > 0 && b[i].t > t) i--; const A = b[i], B = b[i + 1] || A, h = B.t - A.t, u = h > 0 ? clamp((t - A.t) / h, 0, 1) : 0, jump = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) > 14, w = jump ? 1 : u;
    v.x = lerp(A.x, B.x, w); v.y = lerp(A.y, B.y, w); v.z = lerp(A.z, B.z, w); if (h > 0 && !jump) { v.vx = (B.x - A.x) / h; v.vy = (B.y - A.y) / h; v.vz = (B.z - A.z) / h; }
    v.yaw = v.face = A.yaw + wrapAngle(B.yaw - A.yaw) * w; v.pitch = lerp(A.pitch, B.pitch, w); v.roll = lerp(A.roll, B.roll, w); v.mode = B.mode; v.speed = B.sp; v.ground = v.mode < 2; if (B.k && now() - v.peckT > .35) v.peckT = now();
    if (B === A && b.length > 1 && !v.dead && !jump) { const o = b[b.length - 2], g = A.t - o.t, x = Math.min(.18, t - A.t); if (g > .01 && x > 0 && Math.hypot(A.x - o.x, A.z - o.z) < 3) { v.x += (A.x - o.x) / g * x; v.y = Math.max(v.y + (A.y - o.y) / g * x, city.H(v.x, v.z, v.y)); v.z += (A.z - o.z) / g * x; } } // brak świeżego pakietu: krótko prowadź dalej tym samym torem
  } }
}

/* ================= rundy ================= */
function spawn(a) {
  const foes = byRole(a.role === 's' ? 'g' : 's').filter(f => f !== a && !f.dead); let best = null, bs = -1e9;
  for (let i = 0; i < 40; i++) {
    let x, z; if (a.role === 's') { x = (Math.floor(Math.random() * 5) - 2 + .5) * PITCH - 9.6; z = (Math.floor(Math.random() * 5) - 2 + .5) * PITCH - 9.6; if (city.maxH(x, z, .4) > .2) continue; }
    else { const p = city.perches[Math.random() * city.perches.length | 0]; x = p.x; z = p.z; if (city.H(x, z) > 40) continue; }
    const d = Math.min(400, ...foes.map(f => Math.hypot(f.x - x, f.z - z))), s = a.role === 's' ? Math.random() : -Math.abs(d - 140); if (s > bs) { bs = s; best = [x, z]; }
  }
  [a.x, a.z] = best || [0, 30]; a.y = city.H(a.x, a.z); a.vx = a.vy = a.vz = 0; a.ground = true; a.dead = false; a.safe = now() + 2; a.act = null; a.squat = false; a.fresh = true; a.skillAt ??= now() + SKILL[a.role].first; a.hideAt ??= now() + HIDE.first; a.cr = false; a.hid = a.bus = null; a.keb = 0; a.loaf = a.warned = 0; a.stam = 1; a.yaw = a.face = yawOf((foes[0]?.x ?? 0) - a.x, (foes[0]?.z ?? 0) - a.z); a.pitch = 0;
  if (a.role === 's') { const free = [0, 1, 2, 3].map(k => a.yaw + wrapAngle(k * Math.PI / 2 - a.yaw)).filter(y => city.ray({ x: a.x, y: a.y + EYE, z: a.z }, dirOf(y, 0), 40) > 25); if (free.length) a.yaw = a.face = free.sort((p, q) => Math.abs(p - a.yaw) - Math.abs(q - a.yaw))[0]; }
  if (a === me) { look.yaw = a.yaw; look.pitch = a.role === 'g' ? -.1 : .12; vr.yaw = a.yaw - vr.head; }
}
function startRound() {
  const list = [{ id: net.id, w: pref }, ...[...remotes.values()].map(r => ({ id: r.id, w: r.pref }))].sort((a, b) => a.id < b.id ? -1 : 1), as = {};
  if (match.rot && match.rd > 0 && list.length > 1 && list.some(p => match.as[p.id] === 's') && list.some(p => match.as[p.id] === 'g')) { const roles = list.map(p => match.as[p.id] || p.w); list.forEach((p, i) => as[p.id] = roles[(i + 1) % roles.length]); }
  else list.forEach(p => as[p.id] = p.w);
  match = { ...match, ph: 'play', rd: match.rd + 1, as, win: '', why: '', kb: [match.kb[0] + 1, -1, now(), -1], wx: wxPick === 'los' ? Object.keys(WEATHER).filter(k => k !== match.wx || !match.rd)[Math.random() * (match.rd ? 3 : 4) | 0] : wxPick, end: now() + RULES.round }; roundT = now(); enterRound(true);
}
let roundT = 0, overT = 0;
function enterRound(hosting) {
  round = match.rd; aloneT = 0; lit.clear(); roundT = now(); vendor.end = 0; replay.reset(); revealT = -99; for (const s of swarms) if (s.on) s.t0 = -99; const role = match.as[net.id] || pref; for (const id of [...locals.keys()]) { locals.delete(id); dropBody(id); } brains.clear(); stale();
  watch.reset(); seen = null; me = makeActor(net.id, role, nick); me.w = myW = myW === 2 ? 0 : myW; fast = false; fastT = 0; locals.set(me.id, me); wearGear(); stale(); keys.clear(); $('app').dataset.role = role; hurt = 0; zoom = 0;
  if (hosting) fillAI(true); for (const a of locals.values()) if (a !== me) spawn(a); spawn(me); if (me.role === 'g') me.lives = birdLives();
  setPhase('play'); feed(`Pogoda: ${(WEATHER[match.wx] || WEATHER.dzien).name.toLowerCase()}`); hint(); toast(role === 'g' ? 'Jesteś gołębiem. Dopadnij strzelca!' : 'Jesteś strzelcem. Znajdź fałszywego gołębia!');
}
const MAXBOT = 6, BOTS = { g: ['Gruchacz', 'Okruszek', 'Pan Gołąb', 'Siwek', 'Dziobak', 'Balkon'], s: ['Pan Janusz', 'Pani Grażyna', 'Dozorca', 'Pan Zenek', 'Sąsiadka', 'Emeryt'] };
const botN = v => clamp(Math.round(num(v)), 0, MAXBOT), botName = id => { const m = /^ai-([gs])(\d)$/.exec(id); return m ? BOTS[m[1]][m[2] - 1] || '' : ''; };
/** Ilu graczy komputera ma być w drużynie: tylu, ilu wybrano, a pusta drużyna dostaje jednego. */
const wantBots = r => Math.max(botN(r === 'g' ? match.bg : match.bs), match.ai && !Object.values(match.as).includes(r) ? 1 : 0);
/** Dorównuje liczbę graczy komputera do ustawień; działa też w trakcie rundy. */
function fillAI(start) {
  for (const r of ['g', 's']) { const n = wantBots(r); for (let i = 1; i <= MAXBOT; i++) { const id = `ai-${r}${i}`, on = locals.has(id); if (i <= n && !on) { const a = makeActor(id, r, botName(id), true); if (r === 'g') a.lives = birdLives(); locals.set(id, a); stale(); brains.set(id, r === 'g' ? new PigeonAI() : new HunterAI()); if (!start) spawn(a); } else if (i > n && on) { locals.delete(id); brains.delete(id); dropBody(id); stale(); } } }
}
/** Przy przewadze strzelców gołębie mają więcej żyć. */
function birdLives() { const c = r => Object.values(match.as).filter(q => q === r).length + wantBots(r), ns = c('s'), ng = c('g'); return RULES.lives + (ns > ng && ng ? Math.ceil(ns / ng) - 1 : 0); }
// Budka z kebabem: gospodarz trzyma w stanie rundy kb = [numer, miejsce albo -1, kiedy się pojawi, poprzednie miejsce].
const kebab = new Kebab(city, scene); let ateN = 0;
const kbOf = v => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite) ? v : [0, -1, 1e9, -1];
/** Stojąca budka zostaje na miejscu, dopóki ktoś nie zje kebaba. */
function hostKebab(t) { const k = match.kb; if (k[1] < 0 && t > k[2]) { const i = kebab.pick(k[3], views()); if (i >= 0) match.kb = [k[0], i, t, k[3]]; } }
/** Pierwsza budka rundy: od razu, a w sieci chwilę później, gdy strzelcy zdążą podać nowe miejsca startu (najdłużej 3 s). */
function firstKebab(t) { if (match.kb[1] >= 0 || match.kb[3] >= 0) return; const u = t - roundT, V = views(), ok = id => match.as[id] !== 's' || V.some(a => a.id === id && a.role === 's' && !a.dead); if (u > 3 || !remotes.size || u > .6 && [...remotes.keys()].every(ok)) hostKebab(t + .001); }
/** Strzelec je, gdy stoi przy ladzie i brakuje mu zdrowia. Liczy to właściciel postaci, więc działa też dla botów gospodarza. */
function snack(a, dt) {
  const k = match.kb, open = match.ph === 'play' && k[1] >= 0 && ateN !== k[0] && kebab.at(a); if (!open) { a.eat = 0; a.full = false; return; }
  if (a.hp >= RULES.hp) { a.eat = 0; if (a === me && !a.full) toast('Masz pełne zdrowie, kebab poczeka'); a.full = true; return; }
  a.eat = (a.eat || 0) + dt; if (a.eat >= KEBAB.time) { a.eat = 0; emit('K', a.id, k[0]); }
}
const keeper = { id: VENDOR.id, ai: true }, vendor = { id: null, end: 0, shotT: -9 }; // keeper: strzelec bez postaci; vendor: w kogo teraz celuje
/** Gołąb, który za długo kręci się przy budce, dostaje ostrzeżenie, a potem strzały. Liczy to właściciel gołębia (także botów gospodarza). */
function loiter(a, dt, t) {
  const s = kebab.site; if (!s || match.ph !== 'play' || match.kb[0] === ateN) { a.loaf = a.warned = 0; return; }
  const D = Math.hypot(a.x - s.x, a.y - 1.5, a.z - s.z); if (D > VENDOR.range + 4 || byRole('s').some(h => !h.dead && Math.hypot(h.x - s.x, h.z - s.z) < VENDOR.guard)) { a.loaf = a.warned = 0; return; } // jest strzelec: pilnowanie zostawia jemu
  a.loaf = clamp((a.loaf || 0) + (D < VENDOR.near ? dt : -dt * VENDOR.calm), 0, VENDOR.patience + 3); if (a.warned && a.loaf < VENDOR.patience / 2) a.warned = 0;
  if (a.warned ? t < a.warned || t - vendor.shotT < 1 || D > VENDOR.range : a.loaf < VENDOR.patience || a.safe > t) return;
  const q = kebab.muzzle(), lead = D / WEAPONS[0].speed + .04, d = V(a.x + (a.vx || 0) * lead - q.x, a.y + .3 + (a.vy || 0) * lead - q.y, a.z + (a.vz || 0) * lead - q.z), L = d.length(); d.divideScalar(L || 1);
  if (!kebab.sees(d) || kebab.over(() => city.ray(q, d, L)) < L - .4) return; if (!a.warned) { a.warned = t + VENDOR.warn; emit('V', a.id); return; }
  const m = VENDOR.miss[0] + VENDOR.miss[1] * (a.speed || 0), off = () => (Math.random() + Math.random() - 1) * m; a.warned = t + VENDOR.gap; emit('V', a.id, d.x + off(), d.y + off(), d.z + off(), Math.random() * 9999 | 0);
}
function drawVendor(dt, t) { const a = playing() && t < vendor.end ? views().find(v => v.id === vendor.id && !v.dead) : null; kebab.serve(a && { x: a.x, y: a.y + .3, z: a.z }, dt, Math.max(0, 1 - (t - vendor.shotT) * 4)); }
function drawKebab(dt, t) {
  drawVendor(dt, t);
  if (!playing()) { kebab.place(-1, t); sfx.music(null); kebab.stage(STALL, t); blobs.add(STALL.x, BASE_Y, STALL.z, 2.5, camera.position); return; }
  const i = playing() && match.kb[0] !== ateN ? match.kb[1] : -1; if (kebab.place(i, t) && now() - roundT > 4) feed('Budka z kebabem jest na mapie'); kebab.draw(dt, t); const s = kebab.site; sfx.music(s && !paused ? s : null); if (s) blobs.add(s.x, BASE_Y, s.z, 2.5, camera.position);
}
const BASE_Y = .15, ALONE = 3; let aloneT = 0; // tyle sekund gra jeszcze trwa, gdy odpadł ostatni człowiek
/** Drużyna, której zostało więcej z początkowych sił: strzelcom zdrowia, gołębiom żyć. Przy równych siłach strzelcy, tak jak na koniec czasu. */
function ahead() {
  const s = byRole('s'), g = byRole('g'), sum = (L, f) => L.reduce((n, a) => n + f(a), 0);
  return sum(g, a => Math.max(0, a.lives)) / (g.length * birdLives()) > sum(s, a => a.dead ? 0 : a.hp) / (s.length * RULES.hp) + 1e-6 ? 'g' : 's';
}
function hostTick() {
  const t = now(); if (!wasHost) { wasHost = true; if (match.ph === 'play' && match.rd) { roundT = t; fillAI(false); } }
  if (match.ph === 'play') {
    fillAI(false); for (const r of remotes.values()) if (!match.as[r.id]) match.as[r.id] = r.pref; firstKebab(t); if (t - roundT < 4) return; hostKebab(t);
    const s = byRole('s'), g = byRole('g'); let win = ''; if (s.length && s.every(a => a.dead)) win = 'g'; else if (g.length && g.every(a => a.dead && a.lives <= 0)) win = 's'; else if (t > match.end || !s.length && !g.length) win = 's'; else if (!s.length) win = 'g'; else if (!g.length) win = 's';
    const people = views().filter(a => !a.id.startsWith('ai-')); if (!people.length || !people.every(gone)) aloneT = 0; else aloneT ||= t;
    let why = ''; if (!win && aloneT && t - aloneT > ALONE) { win = ahead(); why = 'ai'; }
    if (win) { aloneT = 0; match = { ...match, ph: 'over', win, why, end: t + 14 }; }
  } else if (match.ph === 'over' && t > match.end) startRound();
}

/* ================= sterowanie ================= */
const keys = new Set(), look = { yaw: 0, pitch: 0 }; let mouseL = false, mouseR = false, clickL = false, tapF = false, tapE = false, tapQ = false, tapR = false, tapJ = false, tapC = false, ctrlT = -9e9, tapW = -1, zoom = 0, hurt = 0, smear = 0, camD = 3.2;
const playing = () => match.ph === 'play' || match.ph === 'over', locked = () => document.pointerLockElement === renderer.domElement;
let paused = false, noLock = false;
function torch() { if (me?.role !== 's' || me.dead) return; if (!weather.now.torch) return toast('Latarka działa tylko w nocy'); me.dark = !me.dark; toast(me.dark ? 'Latarka zgaszona' : 'Latarka świeci'); sfx.play('reload', me); }
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter' && e.target.id === 'code') $('join').click(); return; }
  if (!playing()) return; if (e.code === 'Escape' && !locked()) return setPause(!paused); if (e.code === 'Tab') { $('board').hidden = false; } if (paused) return;
  if (replay.on && /^(Space|Enter)$/.test(e.code)) { replay.stop(); return; }
  if (!e.repeat && me?.dead) { if (/^(KeyD|Space)$/.test(e.code)) hop = 1; if (e.code === 'KeyA') hop = -1; }
  if (!e.repeat) { if (e.code === 'KeyT' || e.code === 'KeyF') torch(); if (e.code === 'Space') tapJ = true; if (/^(ControlLeft|ControlRight|KeyC)$/.test(e.code) && me?.role === 's') tapC = true; if (e.code === 'KeyF') tapF = true; if (e.code === 'KeyE') tapE = true; if (e.code === 'KeyQ') tapQ = true; if (e.code === 'KeyR') tapR = true; if (e.code === 'Digit1') tapW = 0; if (e.code === 'Digit2') tapW = 1; if (e.code === 'Digit3') tapW = 2; if (e.code === 'KeyM') { muted = !muted; sfx.mute(muted); } } keys.add(e.code); if (/^(Space|Tab|Arrow|Key|Control|Alt)/.test(e.code) && !e.metaKey) e.preventDefault();
});
// Ctrl+W zamyka kartę i nie da się tego zablokować: jeśli Ctrl był przed chwilą wciśnięty w grze, przeglądarka najpierw zapyta.
addEventListener('keydown', e => { if (e.ctrlKey) ctrlT = performance.now(); }, true);
addEventListener('beforeunload', e => { if (playing() && me?.role === 's' && performance.now() - ctrlT < 1200) e.preventDefault(); });
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') $('board').hidden = true; }); addEventListener('blur', () => { if (me) me.squat = false; keys.clear(); mouseL = mouseR = false; });
async function lock() { if (vr.on || noLock || touch.on) return; try { await renderer.domElement.requestPointerLock(); } catch { lockFailed(); } }
let everLocked = false, edge = 0;
function lockFailed() { if (locked() || noLock || touch.on) return; if (everLocked) return void setTimeout(() => { if (!locked() && playing() && !paused) setPause(true); }, 100); noLock = true; toast('Ruszaj myszą; krawędź ekranu obraca dalej'); }
document.addEventListener('pointerlockchange', () => { if (locked()) everLocked = true; if (!locked() && playing() && !vr.on && !noLock) setPause(true); });
document.addEventListener('pointerlockerror', lockFailed);
renderer.domElement.addEventListener('mousedown', e => { sfx.unlock(); if (touch.on || !playing()) return; if (!locked() && !noLock) { setPause(false); return; } if (me?.dead) { if (!paused && (e.button === 0 || e.button === 2)) hop = e.button ? -1 : 1; return; } if (e.button === 0) { mouseL = clickL = true; } if (e.button === 2) mouseR = tapQ = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
addEventListener('contextmenu', e => { if (e.target === renderer.domElement) e.preventDefault(); });
addEventListener('mousemove', e => { if (touch.on || !playing() || paused || !(locked() || noLock)) return; edge = noLock ? Math.sign(e.clientX / innerWidth - .5) * Math.max(0, Math.abs(e.clientX / innerWidth - .5) - .36) * 14 : 0; const k = .0021 * sens * (camera.fov / 72) * (noLock ? 1.8 : 1), dx = clamp(e.movementX, -300, 300), dy = clamp(e.movementY, -300, 300); look.yaw -= dx * k; look.pitch = clamp(look.pitch - dy * k, -1.45, 1.45); });
addEventListener('wheel', e => { if (playing() && !paused && me?.role === 's' && !me.dead) { const n = performance.now(); if (n - (swap.t || 0) > 250) { swap.t = n; tapW = nextW(); } } else if (playing()) camD = clamp(camD + e.deltaY * .003, 1.8, 7); }, { passive: true });
function setPause(p) { if (!playing()) p = false; if (me) me.squat = false; paused = p; $('pause').hidden = !p; showCrew(); keys.clear(); mouseL = mouseR = false; touch.reset(); if (p) document.exitPointerLock?.(); else lock(); }

/* ---------- telefon: lewy kciuk = ruch, prawy = rozglądanie, przyciski = akcje ---------- */
const touch = { on: false, x: 0, y: 0, up: false, fire: false, aim: false, ptr: new Map(), reset() { this.x = this.y = 0; this.up = this.fire = this.aim = this.drop = false; this.ptr.clear(); $('stick').hidden = true; document.querySelectorAll('#keys button').forEach(b => b.classList.remove('on')); } };
const setTouch = v => { if (touch.on === v) return; touch.on = v; v ? $('app').dataset.touch = '1' : delete $('app').dataset.touch; edge = 0; if (me && playing()) hint(); };
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouch(true); else if (e.pointerType === 'mouse') setTouch(false); }, true);
const STICK = 56, pad = $('pad'), nib = $('nib');
const swipe = (p, e) => { const k = .0052 * sens * (camera.fov / 72); look.yaw -= (e.clientX - p.x) * k; look.pitch = clamp(look.pitch - (e.clientY - p.y) * k, -1.45, 1.45); p.x = e.clientX; p.y = e.clientY; };
pad.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return; e.preventDefault(); sfx.unlock(); try { pad.setPointerCapture(e.pointerId); } catch { }
  const left = e.clientX < innerWidth * .45 && ![...touch.ptr.values()].some(p => p.left); touch.ptr.set(e.pointerId, { left, x: e.clientX, y: e.clientY }); if (left) { const s = $('stick'); s.hidden = false; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; nib.style.transform = ''; }
});
pad.addEventListener('pointermove', e => {
  const p = touch.ptr.get(e.pointerId); if (!p) return; if (!p.left) return swipe(p, e); let dx = (e.clientX - p.x) / STICK, dy = (e.clientY - p.y) / STICK; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  touch.x = Math.abs(dx) < .12 ? 0 : dx; touch.y = Math.abs(dy) < .12 ? 0 : -dy; touch.run = l > 1.25; nib.style.transform = `translate(${dx * STICK}px,${dy * STICK}px)`; $('stick').classList.toggle('run', touch.run);
});
const lift = e => { const p = touch.ptr.get(e.pointerId); if (!p) return; touch.ptr.delete(e.pointerId); if (p.left) { touch.x = touch.y = 0; touch.run = false; $('stick').hidden = true; } }; for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, lift);
const TOUCH_KEYS = { s: [['fire', 'Strzał'], ['aim', 'Celuj'], ['jump', 'Skok'], ['swap', 'Broń'], ['skill', 'Oko'], ['crouch', 'Kucnij'], ['torch', 'Latarka']], g: [['fire', 'Dziób'], ['up', 'W górę'], ['drop', 'Kupa'], ['act', 'Udawaj'], ['skill', 'Chmara']], w: [['next', '▶', 'Następny gracz'], ['prev', '◀', 'Poprzedni gracz']] };
let keySet = '';
const keySetOf = () => me.dead ? watch.targets(me, views()).length ? 'w' : '' : me.role;
function touchKeys() {
  keySet = keySetOf(); touch.up = touch.fire = touch.aim = touch.drop = false; // zniknięty przycisk nie zgłosi puszczenia palca
  $('keys').replaceChildren(...(TOUCH_KEYS[keySet] || []).filter(([k]) => k !== 'torch' || WEATHER[match.wx]?.torch).map(([k, text, name]) => {
    const b = document.createElement('button'); b.textContent = text; if (name) b.setAttribute('aria-label', name); b.dataset.k = k; let p = null;
    b.onpointerdown = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { } if (paused) return; p = { x: e.clientX, y: e.clientY }; if (k !== 'aim') b.classList.add('on'); if (k === 'next' || k === 'prev') hop = k === 'next' ? 1 : -1; else if (k === 'fire') touch.fire = clickL = true; else if (k === 'up' || k === 'jump') touch.up = tapJ = true; else if (k === 'aim') { touch.aim = !touch.aim; b.classList.toggle('on', touch.aim); } else if (k === 'swap') tapW = nextW(); else if (k === 'drop') tapQ = touch.drop = true; else if (k === 'act') tapF = true; else if (k === 'crouch') tapC = true; else if (k === 'torch') torch(); else tapR = true; };
    b.onpointermove = e => { if (p && (k === 'fire' || k === 'drop' || k === 'jump')) swipe(p, e); }; // palec na spuście może też celować
    b.onpointerup = b.onpointercancel = () => { p = null; if (k !== 'aim') b.classList.remove('on'); if (k === 'fire') touch.fire = false; if (k === 'drop') touch.drop = false; if (k === 'up' || k === 'jump') touch.up = false; }; b.oncontextmenu = e => e.preventDefault(); return b;
  }));
}
$('halt').onclick = () => setPause(true);
const mine = ctl(); let turnV = .25;
function readDesktop(dt) {
  if (tapW >= 0) { if (!paused) swap(tapW); tapW = -1; }
  const k = (...a) => a.some(c => keys.has(c)) ? 1 : 0, c = mine; if (noLock && !paused) look.yaw -= edge * dt; if (paused) { Object.assign(c, ctl(), { yaw: look.yaw, pitch: look.pitch }); clickL = tapF = tapE = tapQ = tapR = tapJ = tapC = false; return c; }
  // strzałki obracają widok jak mysz; rozpędzają się, żeby krótkie stuknięcie dało małą poprawkę celu
  const ax = k('ArrowRight') - k('ArrowLeft'), ay = k('ArrowUp') - k('ArrowDown'); turnV = ax || ay ? Math.min(1, turnV + dt * 3) : .25; if (ax || ay) { const q = turnV * sens * (camera.fov / 72) * dt; look.yaw -= ax * 2.6 * q; look.pitch = clamp(look.pitch + ay * 1.7 * q, -1.45, 1.45); }
  c.fwd = k('KeyW') - k('KeyS'); c.side = k('KeyD') - k('KeyA'); c.up = k('Space') - k('KeyC', 'ControlLeft'); c.jump = !!k('Space'); c.tapJ = tapJ; c.tapC = tapC; c.auto = false; c.boost = !!k('ShiftLeft', 'ShiftRight'); c.aim = mouseR; c.fire = mouseL || clickL; c.peck = clickL; c.act = tapF; c.coo = tapE; c.drop = tapQ; c.hold = (keys.has('KeyQ') || touch.drop || mouseR && me?.role === 'g') && me?.role === 'g'; c.skill = tapR; c.yaw = look.yaw; c.pitch = look.pitch; if (touch.on) { c.fwd = clamp(c.fwd + touch.y, -1, 1); c.side = clamp(c.side + touch.x, -1, 1); if (touch.up) { c.up = 1; c.jump = c.auto = true; } c.boost ||= !!touch.run; c.aim ||= touch.aim; c.fire ||= touch.fire; } clickL = tapF = tapE = tapQ = tapR = tapJ = tapC = false; return c;
}

/* ================= VR ================= */
const vr = { on: false, yaw: 0, head: 0, ref: null, last: null, snap: 0, flap: 0, hands: {}, prev: {}, btn: {} };
shade();
let gunMuzzle = null;
const viewGun = armory(); viewGun.traverse(o => o.castShadow = false); viewGun.scale.setScalar(.62); camera.add(viewGun);
const vrGun = armory(); vrGun.visible = false; rig.add(vrGun); const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3b20', fog: false })); dot.visible = false; scene.add(dot);
const wingMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), vrWings = [new THREE.Mesh(mirrored(wingGeometry()), wingMat), new THREE.Mesh(wingGeometry(), wingMat)]; vrWings.forEach(w => { w.visible = false; w.scale.setScalar(1.1); rig.add(w); });
const smearMat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, fog: false, toneMapped: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = 'rgba(244,242,230,.94)'; for (let i = 0; i < 26; i++) { const a = hash(i, 1) * 6.28, d = Math.pow(hash(i, 2), .6) * 190, r = 12 + hash(i, 3) * 46, x = 256 + Math.cos(a) * d, y = 220 + Math.sin(a) * d * .8; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); if (i % 3 === 0) { g.beginPath(); g.roundRect(x - 6, y, 12, 40 + hash(i, 4) * 110, 6); g.fill(); } } g.fillStyle = 'rgba(92,98,70,.8)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(256 + (hash(i, 6) - .5) * 240, 220 + (hash(i, 7) - .5) * 200, 5 + hash(i, 8) * 12, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() });
// Winiety gołębia: ciemna przy szybkim szybowaniu, biała w świetle latarki. Na ekranie warstwy #rush i #glare, w goglach płaszczyzny przed oczami.
const vignette = (rgb, from, a, order) => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), k = g.createRadialGradient(128, 128, 0, 128, 128, 128); k.addColorStop(0, `rgba(${rgb},0)`); k.addColorStop(from, `rgba(${rgb},0)`); k.addColorStop(1, `rgba(${rgb},${a})`); g.fillStyle = k; g.fillRect(0, 0, 256, 256); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); m.position.z = -.6; m.renderOrder = order; m.visible = false; camera.add(m); return m;
};
const rushM = vignette('8,16,26', .42, .7, 17), glareM = vignette('255,250,232', .3, .8, 18); let rush = 0, glare = 0;
function drawRush(dt) {
  const live = me?.role === 'g' && !me.dead && match.ph === 'play', fastGlide = live && me.mode === 4, lit = live && weather.now.torch && byRole('s').some(s => beamOn(s, me));
  rush = damp(rush, fastGlide ? clamp((me.speed - 6) / 17, 0, 1) : 0, fastGlide ? 4 : 7, dt); glare = damp(glare, lit ? 1 : 0, lit ? 9 : 3, dt); if (rush < .004) rush = 0; if (glare < .004) glare = 0;
  for (const [id, m, v] of [['rush', rushM, rush], ['glare', glareM, glare]]) { $(id).style.opacity = vr.on ? 0 : v.toFixed(3); m.visible = vr.on && v > 0; m.material.opacity = v; }
}
const smearM = new THREE.Mesh(new THREE.PlaneGeometry(.62, .62), smearMat); smearM.position.set(-.08, .1, -.6); smearM.renderOrder = 18; smearM.visible = false; camera.add(smearM);
const panelC = document.createElement('canvas'); panelC.width = 768; panelC.height = 200; const panelT = new THREE.CanvasTexture(panelC); panelT.colorSpace = THREE.SRGBColorSpace;
const panel = new THREE.Mesh(new THREE.PlaneGeometry(.78, .203), new THREE.MeshBasicMaterial({ map: panelT, transparent: true, depthTest: false, fog: false, toneMapped: false })); panel.position.set(0, -.36, -1.05); panel.rotation.x = -.3; panel.renderOrder = 20; panel.visible = false; camera.add(panel);
const grips = [0, 1].map(i => { const c = renderer.xr.getController(i); c.addEventListener('connected', e => { c.userData.src = e.data; }); c.addEventListener('disconnected', () => { c.userData.src = null; }); rig.add(c); return c; });
const pulse = (v, ms) => { for (const c of grips) c.userData.src?.gamepad?.hapticActuators?.[0]?.pulse?.(v, ms)?.catch?.(() => { }); };
async function enterVR() {
  sfx.unlock(); try {
    const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] }); renderer.xr.setFramebufferScaleFactor(quality.forced ? 1.3 : 1); await renderer.xr.setSession(s); renderer.xr.setFoveation?.(quality.forced ? 0 : 1); vr.on = true; vr.ref = null; vr.yaw = me ? me.yaw : 0; setPause(false); document.exitPointerLock?.(); shade(); $('app').dataset.vr = '1';
    s.addEventListener('end', () => { vr.on = false; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.scale.setScalar(1); vrGun.visible = dot.visible = panel.visible = false; vrWings.forEach(w => w.visible = false); delete $('app').dataset.vr; quality.fit(); shade(); if (playing()) setPause(true); });
  } catch (e) { say('Nie udało się uruchomić VR: ' + (e.message || e.name)); }
}
navigator.xr?.isSessionSupported?.('immersive-vr').then(ok => { if (ok) document.querySelectorAll('.vr').forEach(b => { b.hidden = false; b.onclick = enterVR; }); }).catch(() => { });
const Q = new THREE.Quaternion(), F = V(0, 0, 0), Y = V(0, 1, 0);
function readVR(dt) {
  const c = mine; Object.assign(c, ctl()); const L = grips.find(g => g.userData.src?.handedness === 'left'), R = grips.find(g => g.userData.src?.handedness === 'right') || grips.find(g => g.userData.src && g !== L); vr.L = L; vr.R = R;
  const gp = g => g?.userData.src?.gamepad, ax = (g, i) => { const v = gp(g)?.axes[i] || 0; return Math.abs(v) < .15 ? 0 : v; }, b = (g, i) => (gp(g)?.buttons[i]?.value || 0) > .5, tap = (id, v) => { const p = vr.btn[id]; vr.btn[id] = v; return v && !p; };
  const sx = ax(R, 2); if (Math.abs(sx) > .6 && !vr.snap) { vr.yaw -= Math.sign(sx) * Math.PI / 6; vr.snap = 1; } else if (Math.abs(sx) < .3) vr.snap = 0;
  F.set(0, 0, -1).applyQuaternion(camera.quaternion); vr.head = yawOf(F.x, F.z); c.yaw = vr.yaw + vr.head; c.pitch = Math.asin(clamp(F.y, -1, 1)); c.fwd = -ax(L, 3); c.side = ax(L, 2); c.fire = b(R, 0); c.start = tap('start', b(R, 0)); c.skill = tap('skill', b(R, 3)); const back = tap('back', b(L, 0)); if (me?.dead && (c.start || back)) hop = c.start ? 1 : -1;
  if (me?.role === 's') { c.jump = b(R, 4); c.boost = b(L, 3) || b(L, 0); c.tapC = tap('crouch', b(L, 4)); if (tap('torch', b(L, 5))) torch(); if (tap('swap', b(R, 5))) swap(nextW()); }
  else {
    let v = 0; for (const [k, g] of [['l', L], ['r', R]]) if (g) { const y = g.position.y - camera.position.y; if (vr.prev[k] !== undefined) v += clamp((vr.prev[k] - y) / Math.max(dt, .005), 0, 4) / 2; vr.prev[k] = y; } // machanie rękami
    vr.flap = Math.max(vr.flap - dt * 1.6, v > 1 ? Math.min(1, v * .5) : 0); if (b(L, 0)) c.fwd = 1; if (vr.flap > .05) { c.fwd = Math.max(c.fwd, .6 + vr.flap * .4); c.up = vr.flap * .85; } if (b(R, 4)) c.up = 1;
    c.boost = b(L, 1) || b(R, 1); c.peck = tap('peck', b(R, 0)); c.coo = tap('coo', b(R, 5)); c.act = tap('act', b(L, 4)); c.drop = tap('drop', b(L, 5)); c.hold = !!b(L, 5) && me?.role === 'g';
  }
  return c;
}
function roomscale() { // krok w pokoju = krok w grze
  const p = camera.position; if (vr.last && me && me.role === 's' && !me.dead) { const dx = p.x - vr.last.x, dz = p.z - vr.last.z, s = Math.sin(vr.yaw), k = Math.cos(vr.yaw); if (Math.hypot(dx, dz) < .5) moveHunter(me, dx * k + dz * s, -dx * s + dz * k, city); } vr.last = p.clone();
}
function placeRig(dt) {
  const p = camera.position; rig.rotation.set(0, vr.yaw, 0); if (!vr.ref || vr.ref.distanceTo(p) > 1.2) vr.ref = p.clone(); const a = me;
  if (!a || match.ph === 'lobby' || match.ph === 'menu') { rig.scale.setScalar(1); rig.position.set(0, 14, 36); }
  else if (seen) { rig.scale.setScalar(1); const q = watch.room(seen, vr, dt); rig.rotation.y = vr.yaw; F.copy(vr.ref).applyAxisAngle(Y, vr.yaw); rig.position.set(q.x - F.x, q.y - F.y, q.z - F.z); }
  else if (a.role === 's') { rig.scale.setScalar(1); F.set(p.x, 0, p.z).applyAxisAngle(Y, vr.yaw); rig.position.set(a.x - F.x, a.y - (a.dead ? .9 : EYE - eyeOf(a)), a.z - F.z); }
  else { const S = .4; rig.scale.setScalar(S); vr.ref.lerp(p, 1 - Math.exp(-.6 * dt)); F.copy(vr.ref).multiplyScalar(S).applyAxisAngle(Y, vr.yaw); rig.position.set(a.x - F.x, a.y + .5 - F.y, a.z - F.z); }
}
function vrProps() {
  const hunter = me?.role === 's' && !me.dead && playing(), R = vr.R, L = vr.L; vrGun.visible = hunter && !!R; if (me) vrGun.pick(me.w); viewGun.visible = false;
  if (vrGun.visible) { vrGun.position.copy(R.position); vrGun.quaternion.copy(R.quaternion); if (L && (L.userData.src?.gamepad?.buttons[1]?.value || 0) > .5) { F.copy(L.position).sub(R.position); if (F.length() > .12) { Q.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), F, Y)); vrGun.quaternion.copy(Q); } } rig.updateMatrixWorld(true); }
  const bird = me?.role === 'g' && playing() && !seen; vrWings.forEach((w, i) => { const g = i ? R : L; w.visible = bird && !!g; if (w.visible) { w.position.copy(g.position); w.quaternion.copy(g.quaternion); } });
}
const aimOf = () => { const o = V(0, 0, 0), d = V(0, 0, -1); if (vr.on && vrGun.visible) { vrGun.muzzle.getWorldPosition(o); d.applyQuaternion(vrGun.getWorldQuaternion(Q)); } else { o.set(me.x, me.y + eyeOf(me), me.z); const q = dirOf(me.yaw, me.pitch); d.set(q.x, q.y, q.z); } return { o, d }; };

/* ================= krok gry ================= */
// Kucanie to umiejętność: HIDE.dur s, raz na HIDE.gap s, potem postać sama wstaje. Można wstać wcześniej.
function crouch(a, t) {
  if (a.cr) { a.cr = false; return; } if (match.ph !== 'play') return; const left = Math.ceil(a.hideAt - t);
  if (left > 0) { if (a === me) toast(`Kucniesz znów za ${left} s`); return; }
  a.cr = true; a.hid = { end: t + HIDE.dur }; a.hideAt = t + HIDE.gap; if (a === me) { toast('Ukryty! Nie ma Cię na mapie gołębi'); sfx.play('reveal'); }
}
const hideText = t => { const n = Math.ceil((me.hid ? me.hid.end : me.hideAt) - t); return me.hid ? `Ukryty: ${Math.max(0, n)} s` : `Kucanie: ${n > 0 ? n + ' s' : vr.on ? 'gotowe, X' : touch.on ? 'gotowe' : 'gotowe, Ctrl'}`; };
// Przystanek: wejście pod wiatę samo ukrywa strzelca na STOP.dur s, raz na STOP.gap s (wspólnie dla wszystkich wiat). Kto już tam stoi, musi wyjść i wejść ponownie.
function busHide(a, t) {
  const s = city.under(a.x, a.y + 1, a.z), came = s && a.at !== s; a.at = s; if (a.bus && (!s || t > a.bus.end)) { a.bus = null; if (a === me && !hideout(a)) toast('Gołębie znów widzą Cię na mapie'); }
  if (!came || match.ph !== 'play') return; const left = Math.ceil((a.busAt || 0) - t); if (left > 0) { if (a === me) toast(`Przystanek ukryje Cię znów za ${left} s`); return; }
  const an = Math.random() * 6.283, d = Math.sqrt(Math.random()) * STOP.off; a.bus = { x: a.x + Math.cos(an) * d, z: a.z + Math.sin(an) * d, end: t + STOP.dur }; a.busAt = t + STOP.gap; if (a === me) { toast(`Przystanek ukrywa Cię na ${STOP.dur} s`); sfx.play('reveal'); }
}
const busText = t => { const n = Math.ceil((me.bus ? me.bus.end : me.busAt || 0) - t); return me.bus ? `Pod wiatą: ukryty ${Math.max(0, n)} s` : `Przystanek: ${n > 0 ? n + ' s' : 'gotowy'}`; };
/** Czy gołębie nie widzą znacznika strzelca: false, albo true (kucnął albo zjadł kebaba: nic nie widać), albo koło {x, z} (przystanek). */
const hideout = a => a.dead ? false : a.hid || a.keb ? true : a.bus || false;
// Co o strzelcach wie bot-gołąb: ukrytego z daleka szuka w środku koła albo tam, gdzie widział go ostatnio.
const seenBy = a => byRole('s').map(h => { const o = hideout(h); if (!o) h.last = { x: h.x, z: h.z }; const q = o === true ? h.last : o; return q && Math.hypot(h.x - a.x, h.z - a.z) > 15 ? { ...h, x: q.x, z: q.z, y: city.H(q.x, q.z) } : h; });
function control(a, c, dt, t) {
  a.reload = Math.max(0, a.reload - dt);
  if (a.dead) { a.speed = 0; a.cr = false; a.hid = a.bus = null; a.keb = 0; if (a.role === 'g' && a.lives > 0 && t > a.back) spawn(a); return; }
  if (c.skill && match.ph === 'play') { if (t >= a.skillAt) { a.skillAt = t + SKILL[a.role].gap; if (a.role === 's') emit('W', a.id); else emit('R', a.id, a.x, a.y, a.z, Math.random() * 9999 | 0); } else if (a === me) toast(skillText(t)); }
  if (a.role === 's') {
    if (c.tapC) crouch(a, t); stepHunter(a, c, dt, city); if (a.hid && (t > a.hid.end || !a.cr)) { a.hid = null; a.cr = false; if (a === me && !hideout(a)) toast('Gołębie znów widzą Cię na mapie'); } if (a.keb && t > a.keb) { a.keb = 0; if (a === me && !hideout(a)) toast('Gołębie znów widzą Cię na mapie'); } busHide(a, t); snack(a, dt);
    if (c.fire && a.reload <= 0 && match.ph === 'play') {
      let o, d; if (a === me) ({ o, d } = aimOf()); else { o = { x: a.x, y: a.y + eyeOf(a), z: a.z }; d = dirOf(a.yaw, a.pitch); }
      const W = gunOf(a.w, gunLvl(a)); a.reload = W.reload; if (a === me) { gunMuzzle = vr.on ? vrGun.muzzle : viewGun.muzzle; kick = W.kick; if (vr.on) pulse([.7, 1, .45][a.w], [50, 120, 30][a.w]); if (a.w !== 2) setTimeout(() => sfx.play('reload', me), 380); } emit('S', a.id, o.x, o.y, o.z, d.x, d.y, d.z, a.w, Math.random() * 9999 | 0, gunLvl(a));
    }
    return;
  }
  loiter(a, dt, t);
  // gołąb
  if (c.drop && !a.ground && match.ph === 'play' && t - a.dropT > RULES.dropGap) { a.dropT = t; const h = a.ai ? null : assist(a); emit('D', a.id, a.x, a.y, a.z, a.vx + (h ? h.vx : 0), a.vy, a.vz + (h ? h.vz : 0)); }
  if (a === me) { // przytrzymanie na krawędzi dachu: celowanie, puszczenie: strzał
    const ready = a.ground && !a.act && match.ph === 'play' && (c.hold || a.squat) && perchShot(a).edge > 0; // tylko z krawędzi budynku, patrząc na zewnątrz
    if (c.hold && !a.held && a.ground && !a.act && !ready && match.ph === 'play') toast('Kupę z siadu zrzucisz tylko z krawędzi dachu'); a.held = c.hold;
    if (!ready) a.squat = false; else if (c.hold) a.squat = true;
    else { a.squat = false; if (t - a.dropT > RULES.dropGap) { a.dropT = t; const q = perchShot(a), h = assist(q); emit('D', a.id, q.x, q.y, q.z, q.vx + (h ? h.vx : 0), q.vy, q.vz + (h ? h.vz : 0)); } else toast('Kupa jeszcze się zbiera'); }
  }
  if (a === me && c.act) { if (a.act) a.act = null; else { const f = bots.nearestFlock(a, t); a.act = { f, k: bots.flocks[f].size, lock: false }; toast('Udajesz: lecisz ze stadem. Ruch przerywa.'); } }
  if (a.act && (c.fwd || c.side || c.up > .2 || c.peck)) { a.act = null; }
  if (a.act) {
    const p = bots.pose(a.act.f, a.act.k, t, {}), D = dist3(p, a);
    if (D < 1.2 || a.act.lock) { a.act.lock = true; const ox = a.x, oy = a.y, oz = a.z, w = 1 - Math.exp(-6 * dt); a.x = lerp(a.x, p.x, w); a.y = Math.max(lerp(a.y, p.y, w), city.H(a.x, a.z)); a.z = lerp(a.z, p.z, w); a.vx = (a.x - ox) / dt; a.vy = (a.y - oy) / dt; a.vz = (a.z - oz) / dt; a.speed = Math.hypot(a.vx, a.vy, a.vz); a.face = p.yaw; a.yaw = c.yaw; a.pitch = p.pitch; a.roll = p.roll; a.mode = p.mode; a.ground = p.mode < 2; a.botPeck = p.peck; if (D > 8) a.act.lock = false; return; }
    const k = a.act.c ||= { ...ctl(), yaw: a.face }; k.peck = false; flyTo(a, k, p, dt, city, 3.5); k.boost = D > 40; const f = dirOf(a.face, 0); stepPigeon(a, k, dt, city); a.yaw = c.yaw; a.botPeck = 0; return;
  }
  a.botPeck = 0; stepPigeon(a, c, dt, city);
  if (c.coo && t - (a.cooT || 0) > 1.6) { a.cooT = t; emit('C', a.id, a.x, a.y, a.z); }
  if (c.peck && t - a.peckT > RULES.peckGap) {
    a.peckT = t; if (match.ph !== 'play') return;
    for (const h of byRole('s')) { if (h.dead) continue; const py = clamp(a.y + .3, h.y + .3, h.y + 1.75); const gap = Math.hypot(a.x - h.x, a.y + .3 - py, a.z - h.z) || .01; if (gap < RULES.peckRange && city.thin({ x: a.x, y: a.y + .3, z: a.z }, { x: (h.x - a.x) / gap, y: (py - a.y - .3) / gap, z: (h.z - a.z) / gap }, gap) >= gap) { emit('P', a.id, h.id); if (vr.on && a === me) pulse(.6, 60); const d = Math.hypot(a.x - h.x, a.z - h.z) || 1; if (!a.ground) { a.vx = (a.x - h.x) / d * 6; a.vz = (a.z - h.z) / d * 6; a.vy = 4; } break; } }
  }
}
let kick = 0, myW = 0;
// Szybkostrzelna jest dostępna, gdy strzelców jest mniej niż gołębi (gracze i boty-gracze, bez zwykłych ptaków).
let fast = false, fastT = 0; const nextW = () => (me.w + 1) % (fast ? 3 : 2);
// Broń poległych: leży przy strzelcu bez zdrowia, podnosi ją strzelec, który podejdzie. Kto co zabrał, wynika ze stanu graczy (`got`), bez osobnych zdarzeń.
const glowMap = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), k = g.createRadialGradient(32, 32, 2, 32, 32, 32); k.addColorStop(0, 'rgba(255,214,70,.6)'); k.addColorStop(.6, 'rgba(255,205,50,.3)'); k.addColorStop(1, 'rgba(255,200,40,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; return m; })();
const LOOT = Array.from({ length: 10 }, () => { const g = new THREE.Group(), m = repeater(), h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, fog: false })); m.scale.setScalar(1.5); h.scale.setScalar(1.9); g.add(m, h); g.gun = m; g.visible = false; scene.add(g); return g; });
const loot = () => { if (match.ph !== 'play') return []; const all = views(), took = new Set(all.flatMap(a => a.got || [])); return all.filter(a => a.role === 's' && a.dead && !took.has(a.id)); };
let lootNow = [];
function drawLoot(t) {
  lootNow = loot(); LOOT.forEach((g, i) => { const a = lootNow[i]; g.visible = !!a; if (!a) return; g.position.set(a.x, a.y + 1.05 + Math.sin(t * 2.4) * .1, a.z); g.gun.rotation.y = t * 1.6; });
  if (me?.role !== 's' || me.dead) return;
  for (const a of lootNow) if (Math.hypot(a.x - me.x, a.z - me.z) < 1.9 && Math.abs(a.y - me.y) < 2) {
    (me.got ||= []).push(a.id); const n = gunLvl(me); fast = true; fastT = 0; swap(2); sfx.play('reveal'); if (vr.on) pulse(1, 120); emit('G', me.id, a.id); toast(me.got.length > 2 ? 'Broń zebrana, masz już najlepszą' : `Szybkostrzelna ulepszona: ${n > 1 ? '5 śrutów' : '3 śruty'} naraz!`); break;
  }
}
function checkFast(dt) {
  if (me?.role !== 's' || match.ph !== 'play') { fast = false; fastT = 0; return; }
  const want = me.got?.length > 0 || byRole('s').length < byRole('g').length; fastT = want === fast ? 0 : fastT + dt; if (fastT < 1) return; // sekunda zwłoki, żeby wejścia i wyjścia graczy nie migały bronią
  fast = want; fastT = 0; if (fast) toast(vr.on || touch.on ? 'Odblokowana szybkostrzelna!' : 'Odblokowana szybkostrzelna! Klawisz 3'); else { if (me.w === 2) { me.w = myW = 0; me.reload = Math.max(me.reload, .45); } toast('Szybkostrzelna zablokowana: strzelców nie jest mniej'); }
}
function swap(w) { if (!me || me.role !== 's' || me.dead || w === me.w) return; if (w === 2 && !fast) return toast('Szybkostrzelna działa, gdy strzelców jest mniej niż gołębi'); me.w = myW = w; me.reload = Math.max(me.reload, .45); toast(WEAPONS[w].name); sfx.play('reload', me); }
function stepPellets(dt) {
  for (const p of pellets) {
    if (!p.on || p.on === 'menu') continue; const s0 = p.s, s1 = Math.min(p.max, s0 + p.W.speed * dt); p.s = s1; const at = s => V(p.o.x + p.d.x * s, p.o.y + p.d.y * s, p.o.z + p.d.z * s), { x: OX, y: OY, z: OZ } = p.o, { x: DX, y: DY, z: DZ } = p.d; let hitS = Infinity, hit = null;
    if (p.own) {
      const test = (x, y, z, r, h) => { const ax = x - OX, ay = y - OY, az = z - OZ, m = ax * DX + ay * DY + az * DZ, s = m < s0 ? s0 : m > s1 ? s1 : m, ex = ax - DX * s, ey = ay - DY * s, ez = az - DZ * s; if (ex * ex + ey * ey + ez * ez < r * r && s < hitS) { hitS = s; hit = h; } }, R = p.own.ai ? .36 : p.W.radius + (vr.on ? .08 : 0);
      for (let i = 0; i < NB; i++) { const b = botPos[i]; if (b.live && !p.hits.has(i)) test(b.x, b.y + .3, b.z, R, { i }); } for (const g of byRole('g')) if (!g.dead && !(g.safe > now()) && !p.hits.has(g.id)) test(g.x, g.y + .3, g.z, R, { g });
      for (const s of swarms) if (s.on) s.pos.forEach((q, k) => { if (q.live && !p.hits.has(s.base + k)) test(q.x, q.y + .3, q.z, R, { s, k }); });
    }
    if (hit) { const q = at(hitS); p.hits.add(hit.g ? hit.g.id : hit.s ? hit.s.base + hit.k : hit.i); if (hit.g) emit('H', p.own.id, hit.g.id, q.x, q.y, q.z); else if (hit.s) emit('X', p.own.id, hit.s.id, hit.k, q.x, q.y, q.z); else emit('B', p.own.id, hit.i, q.x, q.y, q.z); p.on = false; p.m.visible = false; continue; }
    const q = at(s1), w = clamp(s1 / 25, 0, 1); p.m.position.copy(p.from).addScaledVector(V(p.d.x, p.d.y, p.d.z), s1).lerp(q, w); if (s1 >= p.max) { p.on = false; p.m.visible = false; if (p.wall) feathers.burst(q.x, q.y, q.z, 3, true); }
  }
}

/* ================= kamera i obraz ================= */
const camP = V(0, 20, 40);
// Po śmierci: seen = oglądany gracz albo null, hop = prośba o zmianę gracza z klawiatury, ekranu lub kontrolera.
const watch = new Watch(city), viewYaw = () => vr.on ? mine.yaw : seen ? watch.camYaw : look.yaw; let seen = null, hop = 0;
const follow = V(0, -999, 0); let reach = 3.2, rise = 0, squatK = 0;
function viewDesktop(dt, t) {
  rig.position.set(0, 0, 0); let fov = 72; viewGun.visible = false; $('scope').hidden = true;
  if (!playing() || !me) { const a = t * .05; menuCam(a, dt); fov = 60; }
  else if (seen) { const q = watch.screen(seen, look, camD * 1.1, dt); camera.position.set(q.p.x, q.p.y, q.p.z); camera.rotation.set(q.pitch, q.yaw, 0, 'YXZ'); camP.copy(camera.position); follow.set(0, -99, 0); }
  else if (me.role === 's') {
    zoom = damp(zoom, mine.aim && !me.dead && !paused ? 1 : 0, 14, dt); fov = lerp(72, WEAPONS[me.w].zoom, zoom); camera.position.set(me.x, me.y + (me.dead ? .4 : eyeOf(me) + (me.ground ? Math.sin(t * 11) * Math.min(.035, me.speed * .007) : 0)), me.z); camera.rotation.set(look.pitch, look.yaw, me.dead ? .9 : 0, 'YXZ'); camP.copy(camera.position);
    viewGun.pick(me.w); const sc = zoom > .75 && !me.w; $('scope').hidden = !sc; viewGun.visible = !sc && !me.dead; kick = damp(kick, 0, 9, dt); const rl = Math.sin(Math.PI * clamp(1 - me.reload / WEAPONS[me.w].reload, 0, 1)) * (me.reload > 0 ? 1 : 0), b = Math.min(1, me.speed / 5);
    viewGun.position.set(lerp(.12, 0, zoom) + Math.sin(t * 5.5) * .006 * b, lerp(-.14, me.w ? -.085 : -.073, zoom) + Math.sin(t * 11) * .006 * b - rl * (me.w === 2 ? .008 : .05), -.27 + kick * .05); viewGun.rotation.set(kick * .06 - rl * (me.w === 2 ? .03 : .3), 0, rl * (me.w === 2 ? .02 : .25));
  } else {
    const d = dirOf(look.yaw, look.pitch), head = { x: me.x, y: me.y + .75, z: me.z }, b = { x: -d.x, y: -d.y + .12, z: -d.z }, L = Math.max(.7, city.ray(head, b, camD + clamp(me.speed - 11, 0, 9) * .08, .25) - .25), at = V(head.x, head.y, head.z);
    // kamera jedzie z prędkością gołębia i tylko dogania różnicę, więc nie szarpie przy nierównych klatkach
    if (follow.distanceTo(at) > 6) { follow.copy(at); reach = L; rise = 0; } else { if (!me.ground) { follow.x += me.vx * dt; follow.y += me.vy * dt; follow.z += me.vz * dt; } follow.lerp(at, 1 - Math.exp(-12 * dt)); }
    reach = L < reach ? damp(reach, L, 30, dt) : damp(reach, L, 5, dt); camP.set(follow.x + b.x * reach, follow.y + b.y * reach, follow.z + b.z * reach); const low = Math.max(0, city.H(camP.x, camP.z, camP.y) + .25 - camP.y); rise = low > rise ? low : damp(rise, low, 8, dt); camP.y += rise;
    squatK = damp(squatK, me.squat ? 1 : 0, 11, dt); if (squatK > .01) { const q = perchShot(me); camP.lerp(V(q.x, q.y + .45, q.z), squatK); } camera.position.copy(camP); camera.rotation.set(look.pitch - .04, look.yaw, 0, 'YXZ'); fov = 72 + clamp(me.speed - 11, 0, 13) * 1.4;
  }
  const near = me?.role === 's' ? .05 : .1; if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); } // dalej od oka = dokładniejsza głębia, dalekie szyldy i okna nie migoczą
  if (Math.abs(camera.fov - fov) > .05) { camera.fov = damp(camera.fov, fov, 12, dt); camera.updateProjectionMatrix(); }
}
// Menu: strzelcy chodzą po rynku i celują do krążących ptaków. Strzały są nieme i nikogo nie trafiają.
const STAGE = { x: -22, z: 30, y: 4.4, yaw: -.785 }, SF = dirOf(STAGE.yaw, 0), stageAt = (d, s) => ({ x: STAGE.x + SF.x * d - SF.z * s, z: STAGE.z + SF.z * d + SF.x * s });
const CAST = [[11, 1.5, 6, .8, 0], [17, -4, 2, -.8, 2]].map(([d, lo, hi, v, w], i) => ({ i, d, lo, hi, v, w, s: (lo + hi) / 2, next: .8 + i * .9, yaw: STAGE.yaw, pitch: 0, h: null })), FLOCK = 9, SLOT_G = SLOT_P + FLOCK, PERCH = { ...stageAt(43.3, -12), y: 0 };
const LOOP = Array.from({ length: FLOCK }, (_, i) => ({ w: i * 2.1, v: 10 + i % 3 * 1.5, rd: 7 + i % 3 * 1.5, rs: 12 + i % 4 * 2, y: 8.2 + i % 5 * .8 })); // elipsy nad placem, prędkość jak w grze (m/s)
const STALL = { ...stageAt(19, 5.6), yaw: STAGE.yaw + .2 }; // budka z kebabem w tle menu: tylko do oglądania, bez muzyki
let coverT = 0, coverX = 0, coverY = 0;
function menuCam(a, dt) { // środek kadru wypada tam, gdzie miasta nie zasłania panel
  if ((coverT -= dt) < 0) { coverT = .5; const q = $(phase === 'lobby' ? 'lobby' : 'menu'), r = q.getBoundingClientRect(); coverX = r.width < innerWidth * .9 ? r.width / innerWidth : 0; coverY = r.top > 40 ? 1 - r.top / innerHeight : 0; }
  const ty = Math.tan(30 * Math.PI / 180), k = camera.aspect; camera.position.set(STAGE.x + Math.sin(a * 2) * .8, STAGE.y + Math.sin(a * 3) * .25, STAGE.z + Math.sin(a * 2) * .8); camera.rotation.set(-.02 - Math.atan(ty * coverY) * 1.25, STAGE.yaw + Math.sin(a * 2) * .07 + Math.atan(ty * k * coverX), 0, 'YXZ');
}
function drawCast(dt, t, eye) {
  const on = !playing(), flock = [];
  if (on !== !!CAST.on) for (let i = 0; i <= FLOCK; i++) if (on) birds.tint(SLOT_P + i, i * 37 + 5, i === FLOCK); else birds.hide(SLOT_P + i);
  CAST.on = on;
  if (on) {
    LOOP.forEach((f, i) => {
      const dw = Math.hypot(f.rd * Math.sin(f.w), f.rs * Math.cos(f.w)); f.w += f.v * dt / dw; const cs = Math.cos(f.w), sn = Math.sin(f.w), q = { ...stageAt(22 + f.rd * cs, 2 + f.rs * sn), y: f.y + Math.sin(f.w * 2 + i) * .6 }, n = stageAt(22 + f.rd * cs - f.rd * sn * .01, 2 + f.rs * sn + f.rs * cs * .01);
      flock.push(q); birds.set(SLOT_P + i, { ...q, yaw: yawOf(n.x - q.x, n.z - q.z), pitch: 0, roll: -.45, mode: Math.sin(f.w * 2 + i) > .35 ? 3 : 2, peck: 0 }, t, dt);
    });
    PERCH.y ||= city.H(PERCH.x, PERCH.z); const look = Math.floor(t / 2.5); // złoty gołąb siedzi na kalenicy ratusza i się rozgląda
    birds.set(SLOT_G, { x: PERCH.x, y: PERCH.y + .1, z: PERCH.z, yaw: STAGE.yaw + 1.9 + (hash(look, 3) - .5) * .9, pitch: 0, roll: 0, mode: 0, peck: Math.max(0, Math.sin(t * 5)) * (hash(look, 8) > .7 ? .5 : 0) }, t, dt);
  }
  for (const c of CAST) {
    if (!on) { if (c.h) c.h.group.visible = false; continue; } if (!c.h) { c.h = new Human(c.i * 7 + 1); scene.add(c.h.group); } c.h.group.visible = true;
    const p0 = stageAt(c.d, c.s); let speed = 0, yaw, pitch = 0; const b = flock[(c.i * 2 + Math.floor(t / 7)) % FLOCK], D = Math.hypot(b.x - p0.x, b.z - p0.z); c.next -= dt;
    if (c.next < 1.8) { yaw = yawOf(b.x - p0.x, b.z - p0.z); pitch = Math.atan2(b.y - 1.5, D); if (c.next <= 0) { c.next = 4 + hash(c.i, Math.floor(t)) * 4; const d = dirOf(c.yaw + .03, c.pitch + .03), p = pellets.find(q => !q.on); if (p) silent(p, new THREE.Vector3(p0.x + d.x, CURB_Y + 1.45 + d.y, p0.z + d.z), d); } }
    else { c.s += c.v * dt * 1.5; if (c.s > c.hi) c.v = -Math.abs(c.v); if (c.s < c.lo) c.v = Math.abs(c.v); const n = stageAt(c.d, c.s + Math.sign(c.v)); yaw = yawOf(n.x - p0.x, n.z - p0.z); speed = 1.5; }
    c.yaw += wrapAngle(yaw - c.yaw) * Math.min(1, dt * 7); c.pitch = damp(c.pitch, pitch, 7, dt); const y = city.H(p0.x, p0.z, 1); c.h.update({ x: p0.x, y, z: p0.z, yaw: c.yaw, pitch: c.pitch, speed, w: c.w, dirt: 0 }, dt); blobs.add(p0.x, y, p0.z, .75, eye);
  }
}
const CURB_Y = .15; function silent(p, o, d) { p.on = 'menu'; p.m.visible = true; p.m.position.copy(o); p.m.lookAt(o.x + d.x, o.y + d.y, o.z + d.z); p.dir = new THREE.Vector3(d.x, d.y, d.z); p.age = 0; }
function drawSilent(dt) { for (const p of pellets) if (p.on === 'menu') { p.age += dt; p.m.position.addScaledVector(p.dir, 90 * dt); if (p.age > .45 || playing()) { p.on = false; p.m.visible = false; } } }
const tmp = {};
function drawBirds(dt, t) {
  const eye = camera.getWorldPosition(V(0, 0, 0)); blobs.begin();
  for (let i = 0; i < NB; i++) { const p = bots.bot(i, t, tmp), b = botPos[i]; if (!p) { b.live = false; birds.hide(i); continue; } b.live = true; b.x = p.x; b.y = p.y; b.z = p.z; b.mode = p.mode; birds.set(i, p, t, dt); blobs.add(p.x, p.y, p.z, .42, eye); }
  const all = playing() ? views() : [], ids = new Set(all.map(a => a.id)); for (const id of bodies.keys()) if (!ids.has(id)) dropBody(id); const asBird = me?.role === 'g';
  let foe = null, fd = 1e9;
  for (const a of all) {
    const b = bodyFor(a), self = a === me;
    if (a.role === 's') { const show = !self || !!seen; b.human.group.visible = show; if (show) b.human.update(a, dt); } else if (b.slot !== undefined) { if (a.dead || self && (vr.on || (squatK > .5 || camP.distanceTo(V(a.x, a.y + .5, a.z)) < .6))) birds.hide(b.slot); else { if (a.gold) birds.gold[b.slot] = a.gold + (self ? OWN : 0); const pk = t - a.peckT; birds.set(b.slot, { x: a.x, y: a.y, z: a.z, yaw: a.face, pitch: a.ground ? 0 : a.pitch * .8, roll: a.ground ? 0 : a.roll, mode: a.mode, peck: pk < .35 ? Math.sin(pk / .35 * Math.PI) : a.botPeck || 0 }, t, dt); } }
    if (!a.dead) blobs.add(a.x, a.y, a.z, a.role === 's' ? .75 : .42, eye);
    const D = eye.distanceTo(V(a.x, a.y, a.z)), mate = a.role === 's' ? !asBird : asBird; b.label.visible = !self && a !== seen && !a.dead && mate; if (b.label.visible) { const s = Math.max(.8, D * .045); b.label.position.set(a.x, a.y + (a.role === 's' ? 2.1 : 1) + s * .3, a.z); b.label.scale.set(s * 2.4, s * .6, 1); }
    if (a.role === 's' && !a.dead && !hideout(a) && D < fd) { fd = D; foe = a; }
  }
  beacon.visible = !!(asBird && foe && foe !== seen && playing()); if (beacon.visible) { const s = clamp(fd * .022, .25, 6); beacon.scale.setScalar(s); beacon.position.set(foe.x, foe.y + 2.3 + s * .7 + Math.sin(t * 4) * s * .15, foe.z); beacon.rotation.y = t * 2; } foeNow = foe; foeD = fd; foeHid = 0; if (asBird && playing()) for (const a of all) if (a.role === 's') { const q = hideout(a); if (q) foeHid = Math.max(foeHid, q === true ? 1 : 2); }
  corpses.forEach((c, i) => { const u = t - c.t; if (u > 9 || u < 0) return birds.hide(SLOT_C + i); const h = city.H(c.x, c.z, c.y); c.vy -= 11 * dt; c.y = Math.max(h, c.y + c.vy * dt); const down = c.y <= h; if (!down) c.spin += dt * 9; birds.set(SLOT_C + i, { x: c.x, y: c.y - (down ? .12 : 0), z: c.z, yaw: c.spin, pitch: down ? 0 : c.spin, roll: down ? 2.9 : c.spin * .7, mode: down ? 0 : 3, peck: 0 }, t, dt); });
  drawCast(dt, t, eye); drawSilent(dt); drawSwarms(dt, t, eye); checkFast(dt); drawLoot(t); drawKebab(dt, t); torchSpot(dt); drawEyes(t);
  blobs.end();
}
/** Pomija wszystko, czego z tej kamery nie widać: zasłonięte kwartały, drzewa i ptaki poza kadrem oraz to, co całkiem ginie we mgle. */
const eyeA = V(0, 0, 0), eyeB = V(0, 0, 0);
function cull(cam) {
  const fog = weather.now.sky ? Infinity : scene.fog.far + 2, far = vr.on ? fog * 2 : fog * Math.hypot(1, Math.tan(cam.fov * Math.PI / 360) * Math.hypot(1, cam.aspect)), lod = quality.lod; cam.updateWorldMatrix(true, false); cam.getWorldPosition(eyeA); let e2 = null;
  if (vr.on) { e2 = eyeB.set(1, 0, 0).transformDirection(cam.matrixWorld).multiplyScalar(.035); eyeA.sub(e2); e2.multiplyScalar(2).add(eyeA); }
  if (renderer.shadowMap.needsUpdate && sun.castShadow) city.seeAll(); else city.see(eyeA, far, lod, e2); birds.flush(cam, { wide: vr.on, far: fog, lod, hides });
  // budka, strzelcy i broń na ziemi: karta nie dostaje ich wcale, gdy zasłania je miasto
  const box = kebab.group, G = box.position; box.visible = kebab.shown && !hides(G.x, G.z, 3.2); for (const b of bodies.values()) if (b.human?.group.visible) { const p = b.human.group.position; if (hides(p.x, p.z, p.y + 2.4)) b.human.group.visible = false; } for (const g of LOOT) if (g.visible && hides(g.position.x, g.position.z, g.position.y + 1.6)) g.visible = false;
}
const hides = (x, z, top) => city.hides(x, z, top);
let foeNow = null, foeD = 0;
/* ================= HUD ================= */
const mapImg = (() => { const c = document.createElement('canvas'), S = 2; c.width = c.height = LIMIT * 2 * S; const g = c.getContext('2d'); g.fillStyle = '#6a6e70'; g.fillRect(0, 0, c.width, c.height); g.scale(S, S); g.translate(LIMIT, LIMIT); for (let i = -HALF_N; i <= HALF_N; i++) for (let j = -HALF_N; j <= HALF_N; j++) { const k = city.kind[i + ',' + j]; g.fillStyle = k === 'park' ? '#9bbd62' : k === 'rynek' ? '#dccba6' : k === 'estate' || k === 'church' ? '#a9b97c' : '#c9c1b2'; g.fillRect(i * PITCH - BLOCK / 2, j * PITCH - BLOCK / 2, BLOCK, BLOCK); } for (const [x, z, w, d, h] of city.mapRects) { g.fillStyle = h > 30 ? '#6b4a42' : '#a86f55'; g.fillRect(x, z, w, d); }
  for (const { x, z } of city.stops) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 9, z - 9, 18, 18, 4); g.fill(); g.fillStyle = '#1f5fa8'; g.beginPath(); g.roundRect(x - 7.6, z - 7.6, 15.2, 15.2, 3); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 5, z - 4.6, 10, 8, 1.6); g.fill(); g.fillRect(x - 4, z + 3, 2.4, 2); g.fillRect(x + 1.6, z + 3, 2.4, 2); g.fillStyle = '#1f5fa8'; g.fillRect(x - 3.8, z - 3, 7.6, 3.2); } // przystanki
  return c; })();
const mg = $('map').getContext('2d'); let hudT = 0;
const clock = s => { s = Math.max(0, Math.ceil(s)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
const roman = a => a.role === 'g' ? `życia ${Math.max(0, a.lives)}` : `zdrowie ${Math.max(0, a.hp)}`;
function overText() { const won = match.win === me?.role; return [won ? 'Wygrana!' : 'Przegrana!', match.why === 'ai' ? `Zostały same boty, a przewagę ${match.win === 'g' ? 'miały gołębie' : 'mieli strzelcy'}.` : match.win === 'g' ? byRole('s').some(a => a.dirt >= 100) ? 'Gołębie osrały strzelców.' : 'Gołębie zadziobały strzelców.' : byRole('g').every(a => a.lives <= 0) ? 'Wszystkie gołębie zestrzelone.' : 'Strzelcy przetrwali do końca czasu.']; }
const lines = new Map(), T$ = id => { let q = lines.get(id); if (!q) { let was = null; const e = $(id); lines.set(id, q = { set textContent(v) { if (v !== was) e.textContent = was = v; } }); } return q; }; // napis zmieniamy tylko wtedy, gdy jest inny, bo każda zmiana to nowy układ strony
function hud(dt, t) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on'); hurt = Math.max(0, hurt - dt * 1.6); $('hurt').style.opacity = hurt; if ((hudT -= dt) > 0) return; hudT = .1; if (!playing() || !me) return;
  const left = match.ph === 'play' ? clock(match.end - t) : 'Koniec'; T$('time').textContent = left; const g = me.role === 'g';
  $('bar').style.width = (g ? me.stam * 100 : me.hp) + '%'; T$('barName').textContent = g ? 'Siły na sprint' : `Zdrowie ${Math.max(0, me.hp)}`; T$('lives').textContent = g ? 'Życia: ' + Math.max(0, me.lives) : `${WEAPONS[me.w].name}${me.w === 2 && gunLvl(me) ? ` ×${gunOf(2, gunLvl(me)).pellets}` : ''}: ${me.reload > 0 ? 'ładowanie' : 'gotowa'}`; T$('score').textContent = g ? `${t - me.dropT < RULES.dropGap ? 'Kupa: zbiera się' : 'Kupa: gotowa'} · Punkty: ${me.score}` : `Trafieni gracze: ${me.score}`;
  T$('skill').textContent = skillText(t) + (g ? '' : '\n' + hideText(t) + '\n' + busText(t)); if (touch.on) { const b = $('keys').querySelector('[data-k=skill]'), n = Math.ceil(me.skillAt - t); if (b) { b.textContent = (g ? 'Chmara' : 'Oko') + (n > 0 ? ' ' + n : ''); b.classList.toggle('wait', n > 0); } const q = $('keys').querySelector('[data-k=crouch]'); if (q) { const h = Math.ceil((me.hid ? me.hid.end : me.hideAt) - t); q.textContent = (me.hid ? 'Ukryty' : 'Kucnij') + (h > 0 ? ' ' + h : ''); q.classList.toggle('on', !!me.hid); q.classList.toggle('wait', !me.hid && h > 0); } } T$('dist').textContent = me.dead ? '' : me.eat > 0 ? `Jesz kebaba: ${Math.max(.1, KEBAB.time - me.eat).toFixed(1).replace('.', ',')} s` : g && foeNow ? `Strzelec ${Math.round(foeD)} m${me.act ? ', udajesz bota' : ''}${me.mode === 4 ? ', złożone skrzydła, cicho' : me.mode === 3 ? ', szybujesz cicho' : ''}` : g && foeHid ? foeHid > 1 ? 'Strzelec na przystanku, szukaj w kole na mapie' : 'Strzelec zniknął z mapy' : !g && me.hid ? `${hideText(t)}${me.keb ? '' : ', wstanie Cię odkryje'}` : !g && me.keb ? `Po kebabie: poza mapą jeszcze ${Math.max(0, Math.ceil(me.keb - t))} s` : !g && me.bus ? `${busText(t)}, gołębie widzą tylko koło` : !g && !me.dead && me.speed > 8.4 ? `Bunny hop: ${me.speed.toFixed(1).replace('.', ',')} m/s` : !g && fast && me.w !== 2 && !me.dead ? (vr.on || touch.on ? 'Szybkostrzelna odblokowana' : '3: szybkostrzelna odblokowana') : ''; $('cross').hidden = g || zoom > .75 && !me.w || me.dead; $('cross').classList.toggle('wide', gunOf(me.w, gunLvl(me)).pellets > 1); $('cross').style.setProperty('--d', 100 * Math.tan(gunOf(me.w, gunLvl(me)).spread) / Math.tan(camera.fov * Math.PI / 360) + 'vh'); $('app').classList.toggle('near', g && foeD < 3);
  if (match.ph === 'over') { const [a, b] = overText(); $('overTitle').textContent = a; $('overText').textContent = b; $('overNext').textContent = `Następna runda za ${Math.max(0, Math.ceil(match.end - t))} s`; } $('over').hidden = match.ph !== 'over'; if (!$('board').hidden || match.ph === 'over') table($('board')), table($('overTable'));
  hudWatch(t); const w = seen || me, all = gone(me);
  mg.save(); mg.clearRect(0, 0, 170, 170); mg.beginPath(); mg.arc(85, 85, 83, 0, 7); mg.clip(); mg.fillStyle = '#8d9a63'; mg.fillRect(0, 0, 170, 170); const Z = .62; mg.translate(85, 85); mg.drawImage(mapImg, (-LIMIT - w.x) * Z, (-LIMIT - w.z) * Z, LIMIT * 2 * Z, LIMIT * 2 * Z);
  if (g) for (const a of byRole('s')) { const q = hideout(a); if (!q || q === true) continue; let x = (q.x - w.x) * Z, y = (q.z - w.z) * Z; const l = Math.hypot(x, y); if (l > 72) { x *= 72 / l; y *= 72 / l; } mg.fillStyle = 'rgba(230,58,30,.38)'; mg.strokeStyle = '#e63a1e'; mg.lineWidth = 2; mg.beginPath(); mg.arc(x, y, STOP.r * Z, 0, 7); mg.fill(); mg.stroke(); }
  for (const a of views()) { if (a === w || a.dead || !all && (g ? a.role === 's' && hideout(a) : a.role === 'g' && !seeing() && !litNow(a))) continue; let x = (a.x - w.x) * Z, y = (a.z - w.z) * Z; const l = Math.hypot(x, y); if (l > 76) { x *= 76 / l; y *= 76 / l; } mg.fillStyle = a.role === 's' ? '#e63a1e' : '#1f6fb0'; mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.beginPath(); mg.arc(x, y, 5, 0, 7); mg.fill(); mg.stroke(); }
  if (!g && !me.dead) for (const a of lootNow) { let x = (a.x - w.x) * Z, y = (a.z - w.z) * Z; const l = Math.hypot(x, y); if (l > 74) { x *= 74 / l; y *= 74 / l; } mg.fillStyle = '#ffd23c'; mg.strokeStyle = '#1c2a33'; mg.lineWidth = 2; mg.fillRect(x - 5, y - 5, 10, 10); mg.strokeRect(x - 5, y - 5, 10, 10); }
  if (kebab.site) { let x = (kebab.site.x - w.x) * Z, y = (kebab.site.z - w.z) * Z; const l = Math.hypot(x, y); if (l > 71) { x *= 71 / l; y *= 71 / l; } mg.fillStyle = '#ff8a1f'; mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.beginPath(); mg.roundRect(x - 9, y - 9, 18, 18, 5); mg.fill(); mg.stroke(); mg.fillStyle = '#fff'; mg.font = '700 14px Rubik, Arial'; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText('K', x, y + 1); }
  mg.rotate(-viewYaw()); mg.fillStyle = '#fff'; mg.strokeStyle = '#1c2a33'; mg.lineWidth = 2; mg.beginPath(); mg.moveTo(0, -9); mg.lineTo(6, 7); mg.lineTo(0, 3); mg.lineTo(-6, 7); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
  if (vr.on) vrPanel(left);
}
/** Pasek po śmierci: kogo widać, jak zmienić gracza i kiedy wraca się do gry. */
function hudWatch(t) {
  const on = me.dead && match.ph === 'play', n = on ? watch.targets(me, views()).length : 0; $('watch').hidden = !on; $('stat').hidden = me.dead; if (touch.on && keySet !== keySetOf()) touchKeys(); if (!on) return;
  const back = gone(me) ? '' : `Wrócisz za ${Math.max(1, Math.ceil(me.back - t))} s`, how = touch.on ? '◀ ▶' : 'A / D lub przyciski myszy';
  $('watchName').textContent = seen ? `Oglądasz: ${seen.name || 'Gracz'}` : back || 'Koniec Twojej rundy'; $('watchInfo').textContent = seen ? `${ROLE[seen.role]}, ${seen.dead ? gone(seen) ? 'odpada' : 'zaraz wróci' : roman(seen)}${seen.role === 's' && !seen.dead ? ', ' + WEAPONS[seen.w].name.toLowerCase() : ''}${back ? `. ${back}` : ''}` : '';
  $('watchKeys').textContent = seen ? n > 1 ? `${how}: inny gracz` : '' : n && back ? `${how}: obejrzyj swoją drużynę` : '';
}
function vrPanel(left) {
  const g = panelC.getContext('2d'); g.clearRect(0, 0, 768, 200); g.fillStyle = 'rgba(24,38,48,.72)'; g.beginPath(); g.roundRect(0, 0, 768, 200, 28); g.fill(); g.fillStyle = '#fff'; g.font = '700 44px Rubik, Arial'; g.textAlign = 'left'; const b = me?.role === 'g';
  g.fillText(b ? `Życia ${Math.max(0, me.lives)}` : `Zdrowie ${me.hp}`, 28, 62); g.textAlign = 'center'; g.fillText(left, 384, 62); g.textAlign = 'right'; g.fillText(b ? foeNow ? `${Math.round(foeD)} m` : foeHid ? 'Ukryty' : '' : me.reload > 0 ? 'Ładowanie' : 'Gotowa', 740, 62);
  g.textAlign = 'center'; g.font = '500 36px Rubik, Arial'; g.fillStyle = '#ffd98a'; const m = match.ph === 'over' ? overText().join(' ') : seen ? `Oglądasz: ${seen.name || 'Gracz'}. Spusty: inny gracz` : toastT > 0 ? toastText : t0Hint() || skillText(now()); g.fillText(m, 384, 142, 720); panelT.needsUpdate = true;
}
const t0Hint = () => now() - roundT > 25 ? '' : me.role === 'g' ? 'Machaj rękami, patrz tam, gdzie lecisz. Prawy spust: dziób. Y: kupa' : 'Prawy spust: strzał. Lewy uchwyt: druga ręka. B: broń. X: kucnij. Y: latarka';
function table(el) { el.replaceChildren(...[...views()].sort((a, b) => a.role < b.role ? 1 : a.role > b.role ? -1 : b.score - a.score).map(a => { const r = document.createElement('div'); for (const s of [a.name || 'Gracz', ROLE[a.role], match.ph === 'over' || a.role === me.role ? roman(a) : '', String(a.score)]) { const c = document.createElement('span'); c.textContent = s; r.append(c); } if (a === me) r.className = 'me'; return r; })); }
function hint() { const g = me.role === 'g'; touch.reset(); touchKeys(); $('hint').replaceChildren(...(touch.on ? [['Lewy kciuk', g ? 'leć lub idź' : 'chodź'], ['Wychyl dalej', g ? 'sprint' : 'biegnij'], ['Prawy kciuk', 'rozglądaj się']] : g ? [['W', 'leć'], ['Spacja', 'w górę, start'], ['S', 'hamuj'], ['Mysz / strzałki', 'skręcaj'], ['Shift', 'sprint'], ['Shift w szybowaniu', 'złóż skrzydła'], ['Lewy przycisk', 'dziób'], ['Q', 'zrzuć kupę'], ['Przytrzymaj Q na krawędzi dachu', 'celuj, puść: strzał'], ['R', 'chmara'], ['F', 'udawaj bota'], ['E', 'gruchaj']] : [['WSAD', 'chodź'], ['Mysz / strzałki', 'rozglądaj się'], ['Shift', 'biegnij'], ['Spacja', 'skok'], ['Skoki + A/D + skręt', 'bunny hop'], ['Lewy przycisk', 'strzał'], ['Prawy przycisk', 'celuj'], ['1 / 2 / 3', 'zmień broń'], ['R', 'bystre oko'], ['Ctrl / C', 'kucnij: 10 s poza mapą'], ['Przystanek', 'ukrycie na 5 s'], ...(WEATHER[match.wx]?.torch ? [['F', 'latarka']] : []), ['Tab', 'wyniki']]).map(([k, v]) => { const s = document.createElement('span'), b = document.createElement('kbd'); b.textContent = k; s.append(b, ' ' + v); return s; })); $('hint').classList.remove('gone'); clearTimeout(hint.t); hint.t = setTimeout(() => $('hint').classList.add('gone'), 16000); }

/* ================= menu ================= */
let phase = 'menu';
// Film z rozgrywki leci w menu bez dźwięku i staje po wejściu do pokoju lub gry; w wersji jednoplikowej go nie ma.
function film(on) { const v = $('film'); if (!v || !v.offsetWidth) return v?.pause(); if (on && !matchMedia('(prefers-reduced-motion:reduce)').matches) v.play().catch(() => { v.muted = true; v.play().catch(() => { }); }); else v.pause(); }
function setPhase(p) { phase = p; $('app').dataset.phase = p; $('menu').hidden = p !== 'menu'; $('lobby').hidden = p !== 'lobby'; $('hud').hidden = p !== 'play'; film(p === 'menu'); showCrew(); if (p !== 'play') { $('pause').hidden = true; paused = false; document.exitPointerLock?.(); } }
function say(s) { $('msg').textContent = s; $('msgLobby').textContent = s; }
function takeForm() { nick = $('nick').value.trim().slice(0, 14) || (pref === 'g' ? 'Gołąb' : 'Strzelec'); store.set('nick', $('nick').value.trim()); store.set('role', pref); sfx.unlock(); say(''); }
// Suwaki botów: w menu dotyczą treningu, w pokoju i w przerwie ustawia je gospodarz.
const crew = { bg: botN(+store.get('bg')), bs: botN(+store.get('bs')) }, room = { bg: 0, bs: 0 };
// Pogoda: „Losowo” losuje co rundę; gospodarz może ją zmienić także w przerwie.
let wxPick = store.get('wx'); if (wxPick !== 'los' && !Object.hasOwn(WEATHER, wxPick || '')) wxPick = 'los';
for (const q of document.querySelectorAll('[data-wx]')) { q.append(...[['los', 'Losowo'], ...Object.entries(WEATHER).map(([k, w]) => [k, w.name])].map(([v, n]) => new Option(n, v))); q.onchange = () => { wxPick = q.value; store.set('wx', wxPick); if (playing() && isHost() && wxPick !== 'los') match.wx = wxPick; showCrew(); }; }
const crewOf = () => phase === 'menu' ? crew : phase === 'lobby' ? room : match;
function showCrew() {
  for (const q of document.querySelectorAll('[data-wx]')) q.value = wxPick;
  const c = crewOf(); for (const b of document.querySelectorAll('[data-bot]')) { const k = b.dataset.bot, low = phase === 'menu' && k !== 'b' + pref ? 1 : 0; b.querySelector('output').textContent = c[k]; const [less, more] = b.querySelectorAll('button'); less.disabled = c[k] <= low; more.disabled = c[k] >= MAXBOT; }
  $('pauseBots').hidden = !net || !isHost();
}
// Akcje specjalne: [nazwa, kto, klawisz na PC, na telefonie, w goglach, opis]. Liczby są z ustawień gry, więc opis zawsze się zgadza.
const MOVES = [
  ['Bystre oko', 'strzelec', 'R', 'Oko', 'prawa gałka', `Przez ${SKILL.s.dur} s widzisz, które gołębie to gracze. Potem czekasz, aż minie ${SKILL.s.gap} s od użycia.`],
  ['Kucanie', 'strzelec', 'Ctrl lub C', 'Kucnij', 'X', `Znikasz z mapy gołębi na ${HIDE.dur} s, raz na ${HIDE.gap} s. Wstanie lub skok od razu Cię odkrywa.`],
  ['Przystanek', 'strzelec', '', '', '', `Wejdź pod wiatę, a na ${STOP.dur} s gołębie zobaczą na mapie tylko koło, w którym możesz być. Działa raz na ${STOP.gap} s. Wiaty to niebieskie ikony na mapie.`],
  ['Kebab', 'strzelec', '', '', '', `Stań przy ladzie na ${String(KEBAB.time).replace('.', ',')} s: +${KEBAB.heal} zdrowia i ${KEBAB.hide} s poza mapą gołębi. Przy pełnym zdrowiu kebab poczeka. Budkę pokazuje „K” na mapie. Gołębia, który kręci się przy niej ${VENDOR.patience} s, sprzedawca ostrzela, chyba że strzelec jest bliżej niż ${VENDOR.guard} m.`],
  ['Chmara', 'gołąb', 'R', 'Chmara', 'prawa gałka', `Przywołujesz ${SWARM} podobne gołębie na ${SKILL.g.dur} s, żeby zmylić strzelca. Potem czekasz, aż minie ${SKILL.g.gap} s od użycia.`],
  ['Udawanie bota', 'gołąb', 'F', 'Udawaj', 'X', 'Lecisz sam z najbliższym stadem, jak zwykły gołąb. Każdy ruch przerywa udawanie.']];
function showMove(n) {
  const [name, who, pc, tel, xr, text] = MOVES[n], b = document.createElement('b'), key = !pc ? 'działa samo' : coarse ? `przycisk „${tel}”` : `klawisz ${pc}, gogle: ${xr}`; b.textContent = `${name}: ${who}, ${key}`; $('moveText').replaceChildren(b, text);
  $('moveList').replaceChildren(...MOVES.map(([t], i) => { const q = document.createElement('button'); q.textContent = t; q.setAttribute('aria-pressed', i === n); q.onclick = () => { showMove(i); $('moveList').children[i].focus(); }; return q; }));
}
showMove(0);
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { for (const q of document.querySelectorAll('[data-tab]')) q.setAttribute('aria-selected', q === b); for (const q of document.querySelectorAll('[data-pane]')) q.hidden = q.dataset.pane !== b.dataset.tab; };
document.querySelectorAll('[data-bot]').forEach(b => b.querySelectorAll('button').forEach((q, i) => q.onclick = () => { const c = crewOf(), k = b.dataset.bot; c[k] = botN(c[k] + (i ? 1 : -1)); if (c === crew) store.set(k, c[k]); if (c === match && net instanceof Solo) { crew[k] = c[k]; } showCrew(); }));
function setPref(r) { pref = r; lookWho = r; lookAt = null; showGear(); if (phase === 'menu') { const k = r === 'g' ? 'bs' : 'bg'; crew[k] = Math.max(1, crew[k]); showCrew(); } document.querySelectorAll('[data-pick]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pick === r)); }
document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { setPref(b.dataset.pick); store.set('role', pref); if (me && playing()) toast('Nowa rola od następnej rundy'); });
function quit(msg = '') { net?.close(); net = null; me = null; wasHost = false; synced = false; offset = 0; for (const id of [...bodies.keys()]) dropBody(id); locals.clear(); remotes.clear(); brains.clear(); stale(); bots.dead.clear(); for (const d of drops) d.on = d.m.visible = false; smear = 0; revealT = -99; for (const s of swarms) if (s.on) s.t0 = -99; match = fresh(); round = -1; ring = []; setPhase('menu'); say(msg); }
$('solo').onclick = () => { takeForm(); net = new Solo(); match = { ...fresh(), rot: false, ...crew }; startRound(); lock(); };
async function connect(code, host) {
  takeForm(); $('host').disabled = $('join').disabled = true; say('Łączenie…');
  try { const n = await openRoom(code, host); net = n; n.onState = onState; n.onLeave = onLeave; n.lost = m => quit(m); if (n.isHost()) offset = strHash(code) % 5000; match = { ...fresh(), ph: 'lobby', rot: $('rot').checked, ai: $('ai').checked }; $('roomCode').textContent = code; say(''); setPhase('lobby'); }
  catch (e) { say(e.message || 'Nie udało się połączyć.'); } $('host').disabled = $('join').disabled = false;
}
$('host').onclick = () => connect(newCode(), true);
$('join').onclick = () => { const c = cleanCode($('code').value); if (c.length < 4) return say('Wpisz kod pokoju od osoby, która go założyła.'); connect(c, false); };
$('start').onclick = () => { match.rot = $('rot').checked; match.ai = $('ai').checked; Object.assign(match, room); startRound(); lock(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('roomCode').textContent); $('copy').textContent = 'Skopiowano'; } catch { $('copy').textContent = 'Zaznacz kod ręcznie'; } setTimeout(() => $('copy').textContent = 'Kopiuj kod', 1600); };
$('leave').onclick = $('quit').onclick = () => quit(); $('resume').onclick = () => setPause(false); $('sens').value = sens; $('sens').oninput = e => { sens = +e.target.value; store.set('sens', sens); };
$('nick').value = store.get('nick') || ''; setPref(store.get('role') === 's' ? 's' : 'g'); $('where').textContent = 'Gogle VR: otwórz tę samą stronę w przeglądarce gogli i wciśnij „Włącz gogle VR”.';
let lobbyT = 0;
function lobby(dt) {
  if ((lobbyT -= dt) > 0) return; lobbyT = .3; const h = isHost(), list = [{ name: nick + ' (Ty)', role: pref, host: h }, ...[...remotes.values()].map(r => ({ name: r.name || 'Gracz', role: r.pref, host: r.host }))];
  $('players').replaceChildren(...list.map(p => { const li = document.createElement('li'), a = document.createElement('b'), b = document.createElement('span'); a.textContent = p.name; b.textContent = ROLE[p.role] + (p.host ? ', gospodarz' : ''); li.append(a, b); return li; }));
  $('start').hidden = !h; $('hostOpts').hidden = !h; $('waiting').hidden = h; const g = list.filter(p => p.role === 'g').length; $('teams').textContent = `Gołębie: ${g}, strzelcy: ${list.length - g}`;
}

/* ================= pętla ================= */
let last = performance.now();
function step(dt) {
  const t = now(); stale(); if (weather.set(match.wx)) sfx.rain(weather.now.rain);
  if (net) {
    if (isHost()) hostTick(); else wasHost = false;
    if (!isHost() && match.rd !== round && match.ph === 'play' && synced) { enterRound(false); }
    if (phase === 'lobby') lobby(dt);
    for (const [k, r] of remotes) if (net.online && performance.now() - r.seen > 15000) onLeave(k);
    if ((sendT -= dt) <= 0) { sendT = .05; send(); }
  }
  interpolate(dt); seen = playing() ? watch.tick(me, views(), hop, t) : null; hop = 0; const c = vr.on ? readVR(dt) : readDesktop(dt);
  if (vr.on && match.ph === 'lobby' && isHost() && c.start) startRound();
  if (me && playing()) {
    if (vr.on) roomscale(); const world = { t, city, foes: null, sight: weather.now.sight, hidden: id => !!swarmOf(id), kebab: match.kb[1] >= 0 && kebab.site ? kebab.site.front : null };
    for (const [id, a] of [...locals]) { if (a.ai) { world.foes = a.role === 's' ? byRole('g') : seenBy(a); const q = a.dead ? brains.get(id).c : brains.get(id).think(a, world, dt); control(a, q, dt, t); if (a.role === 'g' && a.lives <= 0 && a.dead) a.y = -50; } else control(a, c, dt, t); }
    stepPellets(dt);
  }
  stepDrops(dt);
  return t;
}
function frame(T) {
  try { draw(T); } finally { frameT = 0; }
}
function draw(T) {
  const n = frameT = T ?? performance.now(), raw = n - last, dt = clamp(raw / 1000, .001, .05); last = n; const t = step(dt);
  if (vr.on) { placeRig(dt); vrProps(); if (me?.role === 's' && vrGun.visible) { const { o, d } = aimOf(), D = city.ray(o, d, 120); me.yaw = yawOf(d.x, d.z); me.pitch = Math.asin(clamp(d.y, -1, 1)); dot.visible = true; dot.position.copy(o).addScaledVector(d, D - .05); dot.scale.setScalar(.004 + D * .0022); } else dot.visible = false; panel.visible = playing() && !!me; } else viewDesktop(dt, t);
  drawBirds(dt, t); if (playing()) replay.record(t, views()); feathers.step(dt, t); hud(dt, t); const e = camera.getWorldPosition(V(0, 0, 0)); sfx.listener(e, viewYaw()); sfx.wings(wingNoise(e));
  const wing = seen || me; if (wing && wing.role === 'g' && !wing.dead && wing.mode === 2 && playing() && t - (wing.flapS || 0) > .25) { wing.flapS = t; sfx.play('flap', wing); } if (t - cooT > 2.5) { cooT = t; const b = botPos.find((b, i) => b.live && Math.hypot(b.x - e.x, b.z - e.z) < 30 && Math.random() < .2); if (b) sfx.play('coo', b); const f = botPos.find(q => q.live && q.y > city.H(q.x, q.z) + 4 && Math.hypot(q.x - e.x, q.z - e.z) < 60 && Math.random() < .3); if (f) launch(f, 0, 0, 0, null); } dropMark(); drawRush(dt); smearMat.opacity = Math.min(1, smear * 1.4); smearM.visible = smear > 0 && me?.role === 's' && playing() && !seen; smear = Math.max(0, smear - dt / 7);
  if (match.ph === 'over') { if (!overAt) overAt = t; else if (!replayed && t - overAt > 2) { replayed = true; if (!vr.on && replay.start()) { const [g, s] = replay.names(); $('repG').textContent = g || 'Gołąb'; $('repS').textContent = s || 'Strzelec'; } } } else { overAt = 0; replayed = false; }
  if (replay.on && (vr.on || !playing())) replay.stop();
  if (!replay.on || !replay.draw(dt, hideMarks)) { weather.torches(byRole('s'), vr.on || !me || me.role !== 's' ? null : me, e); weather.frame(e, t); cull(camera); drawLook(dt, t); renderer.render(scene, camera); }
  $('app').toggleAttribute('data-replay', !!replay.on);
  if (!vr.on && !replay.on && !document.hidden) quality.tick(raw, match.ph !== 'play' || paused); else quality.pause(); showFps(n);
}
let overAt = 0, replayed = false; $('repSkip').onclick = () => replay.stop();
function hideMarks() { viewGun.visible = rushM.visible = glareM.visible = smearM.visible = beacon.visible = mark.visible = arc.visible = false; for (const m of [...eyes, ...halos, ...LOOT]) m.visible = false; for (const b of bodies.values()) { b.label.visible = false; if (b.human) b.human.group.visible = false; } for (const q of [...pellets, ...drops]) if (q.m.visible) { q.m.visible = false; } }
// Przygotowanie gry: zanim da się zacząć, do karty trafiają wszystkie obrazki, siatki, cień miasta i programy wszystkich pogód.
// W trakcie rozgrywki sieć przenosi już tylko ruch graczy, a karta nie dostaje po raz pierwszy niczego nowego.
const warmLabel = label('.', '#fff'), pause = ms => new Promise(r => setTimeout(r, ms));
function loading(p) { const on = p < 1; $('load').hidden = !on; $('load').firstElementChild.value = p; for (const id of ['solo', 'host', 'join']) $(id).disabled = on; }
async function warm() {
  const men = crowd(); men.visible = false; scene.add(men); warmLabel.visible = false; let done = 0; const tick = () => loading(++done / 10);
  const state = (shade, spot, f) => { const a = sun.castShadow, b = weather.spot.visible; sun.castShadow = shade; weather.spot.visible = spot; try { return f(); } catch { } finally { sun.castShadow = a; weather.spot.visible = b; } };
  const compile = async (shade, spot) => { await Promise.race([state(shade, spot, () => renderer.compileAsync(scene, camera))?.catch?.(() => { }), pause(4000)]); tick(); };
  const all = [[true, false], [true, true], [false, false]]; try {
    await compile(...all[0]); quality.screen(await refresh()); renderer.setAnimationLoop(frame); await Promise.race([Promise.all(['400', '500', '700'].map(w => document.fonts.load(w + ' 20px Rubik', 'Gołąb')).concat(document.fonts.load('20px "Titan One"'))).catch(() => { }), pause(1500)]); tick();
    for (const q of all.slice(1)) { await compile(...q); await pause(20); }
    const maps = new Set(); scene.traverse(o => { for (const m of [o.material].flat()) if (m) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u?.value)]) if (v?.isTexture && !v.isRenderTargetTexture && v.image) maps.add(v); });
    for (const t of maps) renderer.initTexture(t); tick(); await pause(20);
    for (const q of all) { state(...q, showAll); tick(); await pause(20); }
    sfx.compose(); await sfx.bake(); preview.warm(); calibrate(); tick();
  } finally { scene.remove(men); tick(); loading(1); }
}
/** Odstęp między odświeżeniami ekranu w ms, mierzony, zanim gra zacznie rysować. */
const refresh = () => Promise.race([pause(1200).then(() => 0), new Promise(ok => { const a = []; const f = t => { a.push(t); if (a.length < 26) requestAnimationFrame(f); else { const d = a.slice(1).map((v, i) => v - a[i]).sort((x, y) => x - y); ok(d[d.length >> 1]); } }; requestAnimationFrame(f); })]);
/** Mierzy kartę na ciężkim widoku miasta i od razu wybiera ostrość, żeby nie zmieniała się w czasie gry. */
function calibrate() {
  if (vr.on || document.hidden) return; const cam = new THREE.PerspectiveCamera(75, innerWidth / Math.max(1, innerHeight), .1, 950), gl = renderer.getContext(), px = new Uint8Array(4); cam.position.set(29, 9, 60); cam.rotation.set(-.12, .5, 0, 'YXZ');
  const draw = () => { const a = performance.now(); renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
  try { cam.updateMatrixWorld(); cull(cam); quality.plan(() => { draw(); let best = draw(); if (best < 60) for (let i = 0; i < 4; i++) best = Math.min(best, draw()); return best; }); cull(camera); renderer.render(scene, camera); } catch { }
}
let fpsN = 0, fpsT = 0; function showFps(n) { fpsN++; if (n - fpsT < 500) return; if (fpsT && n - fpsT < 2000) $('fps').textContent = Math.round(fpsN * 1000 / (n - fpsT)) + ' FPS'; fpsT = n; fpsN = 0; }
/** Rysuje raz wszystko, także to, co teraz ukryte lub puste, w rogu 8×8 pikseli, i od razu zwykły obraz, więc nic nie mignie. */
function showAll() {
  const was = [], size = renderer.getSize(new THREE.Vector2());
  scene.traverse(o => { const g = o.isPoints && o.geometry.drawRange; was.push([o, o.visible, o.frustumCulled, o.isInstancedMesh ? o.count : -1, g ? g.count : -1]); if (!o.isLight) o.visible = true; o.frustumCulled = false; if (o.isInstancedMesh && !o.count) o.count = 1; if (g && !g.count) g.count = 1; });
  try { renderer.setViewport(0, 0, 8, 8); renderer.setScissor(0, 0, 8, 8); renderer.setScissorTest(true); renderer.render(scene, camera); }
  finally { renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y); for (const [o, v, f, c, g] of was) { o.visible = v; o.frustumCulled = f; if (c >= 0) o.count = c; if (g >= 0) o.geometry.drawRange.count = g; } }
  renderer.render(scene, camera);
}
let cooT = 0; showGear(); setPhase('menu'); loading(0); const ready = warm();
document.addEventListener('visibilitychange', () => { last = performance.now(); quality.pause(); });
// W ukrytej karcie przeglądarka nie rysuje klatek. Gra online liczy się wtedy dalej w rytmie osobnego zegara, więc boty gospodarza i ruch graczy nie stają u innych.
let beat = 0; const behind = () => { const n = performance.now(); if (!document.hidden || !net?.online || vr.on) { beat = n; return; } let left = Math.min(1, (n - beat) / 1000); beat = n; for (; left > .001; left -= .05) step(Math.min(.05, left)); last = n; };
try { const u = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })), w = new Worker(u); w.onmessage = behind; w.onerror = () => setInterval(behind, 50); } catch { setInterval(behind, 50); }
// uchwyt do testów
window.__gra = { ready, earn, tally, worn, preview, kebab, vendor, KEBAB, watch, get seen() { return seen; }, set hop(v) { hop = v; }, quality, hideout, STOP, torch, cull, sun, weather, replay, WEATHER, set wxPick(v) { wxPick = v; }, get me() { return me; }, get match() { return match; }, get net() { return net; }, get remotes() { return remotes; }, locals, bots, city, views, brains, PigeonAI, HunterAI, hud, look, keys, vr, renderer, scene, camera, frame, step, now, emit, botPos, quit, set clickL(v) { clickL = v; }, set mouseR(v) { mouseR = v; }, set tapF(v) { tapF = v; }, swap, WEAPONS, get fast() { return fast; }, LOOT, get lootNow() { return lootNow; }, get heard() { return heard; }, get foeHid() { return foeHid; }, HIDE, set tapC(v) { tapC = v; }, voices: sfx.voices, birds, stepPigeon, gunOf, stepHunter, BHOP, fillAI, swarms, eyes, halos, set tapR(v) { tapR = v; }, touch, set tapQ(v) { tapQ = v; }, drops, set noLock(v) { noLock = v; }, RULES };
