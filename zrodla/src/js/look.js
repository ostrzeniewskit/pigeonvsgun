// Podgląd postaci w menu: mała scena rysowana tą samą kartą w rogu głównego obrazu i od razu kopiowana do okienka.
import * as THREE from 'three';
import { Human } from './human.js';
import { PigeonRenderer } from './pigeons.js';

export class Preview {
  constructor(renderer) {
    this.R = renderer; const s = this.scene = new THREE.Scene(); s.background = new THREE.Color('#9fc0cf'); s.add(new THREE.HemisphereLight('#e8f3ff', '#a58a66', 2.1)); const sun = new THREE.DirectionalLight('#fff0d6', 2.2); sun.position.set(2, 3, 4); s.add(sun);
    this.cam = new THREE.PerspectiveCamera(30, 1, .1, 20); this.birds = new PigeonRenderer(1); this.man = new Human(0); s.add(this.birds.group, this.man.group); this.old = new THREE.Vector2();
  }
  /** Ustawia ptaka (who 'g') ze skórką n albo strzelca (who 's') w czapce n. */
  pose(who, n, t, dt) {
    const bird = who === 'g', c = this.cam; this.man.group.visible = !bird; this.birds.group.visible = bird;
    if (bird) { c.position.set(0, .75, 3.1); c.lookAt(0, .36, 0); this.birds.tint(0, 0, n); this.birds.set(0, { x: 0, y: 0, z: 0, yaw: t * .7, pitch: 0, roll: 0, mode: 0, peck: 0 }, t, dt); this.birds.flush(c, { lod: 9 }); }
    else { c.position.set(0, 1.72, 2.5); c.lookAt(0, 1.6, 0); this.man.wear(n); this.man.update({ x: 0, y: 0, z: 0, yaw: Math.PI + Math.sin(t * .8) * 1.1, pitch: -.35, w: 0, speed: 0, dirt: 0 }, dt); this.man.head.rotation.x = 0; }
  }
  /** Rysuje do okienka canvas; wywołuj przed głównym obrazem, bo zamazuje jego róg. */
  draw(canvas, who, n, t, dt) {
    const R = this.R, w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; const k = R.getPixelRatio(), W = Math.round(w * k), H = Math.round(h * k), size = R.getSize(this.old); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.pose(who, n, t, dt); R.setViewport(0, 0, w, h); R.setScissor(0, 0, w, h); R.setScissorTest(true);
    try { R.render(this.scene, this.cam); canvas.getContext('2d').drawImage(R.domElement, 0, R.domElement.height - H, W, H, 0, 0, W, H); } finally { R.setScissorTest(false); R.setViewport(0, 0, size.x, size.y); R.setScissor(0, 0, size.x, size.y); }
  }
  /** Rysuje raz oba rodzaje postaci, żeby pierwsze otwarcie zakładki nie szarpnęło. */
  warm() { const R = this.R, size = R.getSize(this.old); R.setViewport(0, 0, 8, 8); R.setScissor(0, 0, 8, 8); R.setScissorTest(true); try { for (const n of [0, 1, 2]) { this.pose('g', n, 0, .1); R.render(this.scene, this.cam); } for (const n of [0, 1, 2, 3]) { this.pose('s', n, 0, .1); R.render(this.scene, this.cam); } } finally { R.setScissorTest(false); R.setViewport(0, 0, size.x, size.y); R.setScissor(0, 0, size.x, size.y); } }
}
