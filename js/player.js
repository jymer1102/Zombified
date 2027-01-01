// Player: input, movement (sprint/crouch/prone/slide/jump/stairs), weapons + first-person viewmodels, interaction.
import * as THREE from 'three';
import { clamp, lerp, damp, rand, smooth, DEG, TAU } from './util.js';
import { FH } from './world.js';
import { WEAPONS, randomCone, ammoRoom } from './combat.js';
import { SY } from './sewer.js';
import { WEAPON_ORDER, UNLOCK, STORE_OPEN, AMMO_LABEL, GUN_LABEL, ARMOR_MAX } from './config.js';
import { Binds, isReserved } from './keys.js';
import { makeGlove } from './glove.js';

const EYE = [1.62, 1.0, 0.45], HEIGHT = [1.8, 1.15, 0.6];
// Knife slash: a natural side-to-side cut. The hand pulls out and back to one side with the blade cocked over, whips across the screen at full speed
// (the edge leads, the blade rolls into the cut), follows through, then settles back to rest. `d` (+1 / -1) mirrors it so slashes alternate sides.
// Each pose is [time 0..1, px, py, pz, wipe, pitch, yaw, roll]: position offsets from the rest pose, then three rotations in VIEW space
// (wipe = swing across the screen like a windscreen wiper, pitch = lean the blade forward, yaw) and `roll` = a roll of the knife about its own blade.
// A spline runs smoothly through them (no sudden stops between poses).
const SWING_TIME = 0.46, SWING_HIT = 0.21;   // seconds for the whole slash / when the blade crosses the middle of the cut
const SWING_KEYS = [[0, 0, 0, 0, 0, 0, 0, 0], [0.30, 0.10, 0.025, 0.05, -0.85, 0.15, -0.15, -0.9], [0.46, 0, -0.005, -0.10, -0.05, -0.30, 0.05, 0.5], [0.58, -0.13, -0.01, -0.07, 0.95, -0.15, 0.20, 1.2], [0.78, -0.15, 0, -0.03, 1.05, 0, 0.2, 1.0], [1, 0, 0, 0, 0, 0, 0, 0]];
const _sw = [0, 0, 0, 0, 0, 0, 0], _qs = new THREE.Quaternion(), _es = new THREE.Euler(0, 0, 0, 'YXZ');
/** knife offsets at slash progress u (0..1): a cubic Hermite spline through SWING_KEYS; returns a shared array [px, py, pz, wipe, pitch, yaw, roll] */
function swingPose(u, d) {
  const K = SWING_KEYS; let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], h = b[0] - a[0], t = clamp((u - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
  for (let j = 0; j < 7; j++) {
    const pa = a[j + 1], pb = b[j + 1];
    const ma = i === 0 ? 0 : (pb - K[i - 1][j + 1]) / (b[0] - K[i - 1][0]), mb = i + 2 >= K.length ? 0 : (K[i + 2][j + 1] - pa) / (K[i + 2][0] - a[0]);   // slopes; zero at both ends = starts and ends at rest
    _sw[j] = h00 * pa + h10 * h * ma + h01 * pb + h11 * h * mb;
  }
  _sw[0] *= d; _sw[3] *= d; _sw[5] *= d; _sw[6] *= d;   // x, wipe, yaw and roll mirror with the slash direction
  return _sw;
}
const SLIDE_T = 1.05;                 // seconds a slide lasts (was 0.85)
const STAMINA_COOLDOWN = 2;          // seconds after the stamina runs out before it starts to refill
export const GRENADE_MAX = 8;
const START_AMMO = { pistol: { clip: 12, res: 60 }, ar: { clip: 30, res: 150 }, shotgun: { clip: 6, res: 24 }, sniper: { clip: 5, res: 2 }, minigun: { clip: 150, res: 150 }, rpg: { clip: 1, res: 2 } };

export class Player {
  constructor(game) {
    this.g = game; const cam = game.camera;
    this.x = 0; this.y = 0; this.z = -44; this.vy = 0; this.yaw = 0; this.pitch = 0; this.eyeY = 1.62; this.eye = 1.62; this.floor = 0; this.stairs = null; this.grounded = true;
    this.binds = new Binds(game.save.keys); this.jumpQ = 0; this.standReq = false; this.ctrlConsumed = false; this.lampI = 20; this.lampDist = 20; this.lampNear = 20; this.lampT = 0; this.lampE = [3.2, 1.9];
    this.stance = 0; this.sprinting = false; this.moving = false; this.sliding = 0; this.slideV = new THREE.Vector2(); this.vel = new THREE.Vector2(); this.stamina = 100; this.locked = false; this.ctrlT = 0; this.ctrlHeld = false;
    this.lampOn = true; this.light = 0.3; this.lightT = 0; this.sens = 2; this.keys = {}; this.recoilDebt = 0; this.lastShot = -9; this.bloom = 0; this.stepDist = 0; this.bobT = 0;
    this.owned = { knife: true }; this.ammo = {}; this.grenades = 2; this.cur = 'knife'; this.prev = 'pistol'; this.staminaCd = 0; this.scoped = false; this.scopeAmt = 0; this.revealT = 0; this.revealR = 0; this.spin = 0;
    this.nextFire = 0; this.nextGren = 0; this.reloading = 0; this.reloadTotal = 1; this.shakeT = 0; this.shakeA = 0; this.meleeQ = 0; this.muzzleWorld = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.pendingMelee = null;
    this.kick = 0; this.aim = 0; this.raise = 0; this.reloadAnim = 0; this.swing = 1; this.swingDir = 1; this.swayX = 0; this.swayY = 0; this.interact = null; this.lastPrompt = '';
    // viewmodel scene
    this.vmScene = new THREE.Scene(); this.vmCam = new THREE.PerspectiveCamera(62, 1, 0.02, 10);
    this.vmScene.add(new THREE.HemisphereLight(0x8899bb, 0x221a14, 1.1)); const dl = new THREE.DirectionalLight(0xbfd0ff, 1.6); dl.position.set(0.4, 1, 0.6); this.vmScene.add(dl);     try { // a tiny studio environment (dark dome + a few soft light panels) so the gun metal has something to reflect
      const es = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0x1a2030, side: THREE.BackSide })); es.add(dome);
      const panel = (w, h, x, y, z, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
      panel(8, 5, 3, 7, 3, 0xb8c8ff); panel(5, 3, -6, 2, 4, 0x8a98c0); panel(6, 2, 0, -3, -6, 0x6a4a30); panel(3, 3, 5, 1, -5, 0x707890);
      const pm = new THREE.PMREMGenerator(game.renderer); this.vmScene.environment = pm.fromScene(es, 0.03).texture; this.vmScene.environmentIntensity = 1.0; pm.dispose();
    } catch (e) { console.warn('viewmodel env failed', e); }
    this.vmLight = new THREE.PointLight(0xffb060, 0, 3, 1.5); this.vmScene.add(this.vmLight); this.vmLightT = 0;
    this.vm = {}; this.buildViewmodels();
    // flashlight
    this.lamp = new THREE.SpotLight(0xfff2da, 40, 38, 0.5, 0.55, 1); this.lamp.castShadow = game.quality.shadows; this.lamp.shadow.mapSize.set(512, 512); this.lamp.shadow.bias = -0.0005; this.lamp.shadow.normalBias = 0.02; this.lamp.shadow.camera.near = 0.1;
    this.lampTarget = new THREE.Object3D(); game.scene.add(this.lamp, this.lampTarget); this.lamp.target = this.lampTarget;
    this.muzzleLight = new THREE.PointLight(0xffb060, 0, 14, 1.8); game.scene.add(this.muzzleLight);
    // shell casings: they bounce, roll and stay on the ground (the pool is bigger on better quality settings)
    this.shells = []; const shellMat = (c, m = 1, r = 0.35) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
    this.casing = { pistol: [new THREE.CylinderGeometry(0.005, 0.005, 0.03, 6), shellMat(0xc89030)], rifle: [new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), shellMat(0xc89030)], sniper: [new THREE.CylinderGeometry(0.009, 0.009, 0.08, 6), shellMat(0xd8a840)], shell: [new THREE.CylinderGeometry(0.0095, 0.0095, 0.06, 8), shellMat(0xb82a1a, 0.1, 0.5)] };
    const nShells = game.quality.name === 'high' ? 120 : game.quality.name === 'medium' ? 56 : 18; this.shellLife = game.quality.name === 'low' ? 8 : 1e9;
    for (let i = 0; i < nShells; i++) { const m = new THREE.Mesh(this.casing.pistol[0], this.casing.pistol[1]); m.visible = false; game.scene.add(m); this.shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), age: 0, st: 0, bounces: 0, type: 'pistol' }); }
    this.bind();
  }

  // ---------------- input ----------------
  held(id) { const c = this.binds.map[id]; return !!((c[0] && this.keys[c[0]]) || (c[1] && this.keys[c[1]])); }
  // one place for every key / mouse button press, so all of it follows the keybinds menu
  press(code) {
    const g = this.g;
    for (const a of this.binds.actionsFor(code)) switch (a) {
      case 'slot1': this.equip('knife'); break; case 'slot2': this.equip('pistol'); break; case 'slot3': this.equip('shotgun'); break; case 'slot4': this.equip('ar'); break; case 'slot5': this.equip('sniper'); break; case 'slot6': this.equip('minigun'); break; case 'slot7': this.equip('rpg'); break;
      case 'skipDay': g.skipDay && g.skipDay(); break;
      case 'reload': this.reload(); break; case 'grenade': this.throwGrenade(); break; case 'interact': this.doInteract(); break;
      case 'flashlight': this.lampOn = !this.lampOn; g.audio.play('click', { vol: 0.5, jitter: false }); break;
      case 'fire': this.clicked = true; break; case 'jump': this.jumpQ = 0.18; break;
      case 'crouch': this.crouchPress(); break;
    }
  }
  release(code) { for (const a of this.binds.actionsFor(code)) if (a === 'crouch' && !this.held('crouch')) { this.ctrlHeld = false; this.ctrlConsumed = false; } }
  // Crouch key: tap = crouch and STAY crouched, hold a little longer = prone and stay, press again = stand. Sprinting + press = slide.
  crouchPress() {
    this.ctrlHeld = true; this.ctrlT = 0; this.ctrlConsumed = false;
    if (this.sprinting && this.vel.length() > 5 && this.sliding <= 0 && this.stance === 0) { this.sliding = SLIDE_T; this.slideV.copy(this.vel).setLength(8.5); this.ctrlConsumed = true; return; }
    if (this.stance > 0) { this.standReq = true; this.ctrlConsumed = true; } else this.stance = 1;
  }
  bind() {
    // While you are playing, every key except the top row (Esc, F1-F12 ...) belongs to the game: it is never allowed to do what it normally does
    // in the browser or the OS (Ctrl+S / Ctrl+P / Ctrl+F, Alt, Tab, Backspace, Space scrolling, '/' quick find ...). Fullscreen + keyboard lock (main.js) covers
    // the few that a web page can not cancel (Ctrl+W, Win key ...).
    addEventListener('keydown', (e) => {
      if (!this.locked) return; if (!isReserved(e.code)) e.preventDefault(); if (e.repeat) return;
      this.keys[e.code] = true; this.press(e.code);
    });
    addEventListener('keyup', (e) => { if (this.locked && !isReserved(e.code)) e.preventDefault(); this.keys[e.code] = false; this.release(e.code); });
    addEventListener('keypress', (e) => { if (this.locked) e.preventDefault(); });
    addEventListener('mousedown', (e) => { if (!this.locked) return; const c = 'Mouse' + e.button; e.preventDefault(); this.keys[c] = true; this.press(c); });   // also stops the side buttons from going back / forward
    addEventListener('mouseup', (e) => { if (this.locked) e.preventDefault(); const c = 'Mouse' + e.button; this.keys[c] = false; this.release(c); });
    addEventListener('auxclick', (e) => { if (this.locked) e.preventDefault(); });
    addEventListener('contextmenu', (e) => { if (this.locked) e.preventDefault(); });
    addEventListener('mousemove', (e) => { if (!this.locked) return; const s = 0.0011 * this.sens * clamp(this.g.camera.fov / 78, 0.18, 1); this.yaw -= clamp(e.movementX, -120, 120) * s; this.pitch = clamp(this.pitch - clamp(e.movementY, -120, 120) * s, -1.48, 1.48); this.lookX = e.movementX; this.lookY = e.movementY; });
    this.wheelAt = 0;
    addEventListener('wheel', (e) => { if (!this.locked) return; e.preventDefault(); if (!e.deltaY) return; const now = performance.now(); if (now < this.wheelAt) return; this.wheelAt = now + 180; this.cycle(e.deltaY > 0 ? 1 : -1); }, { passive: false });   // one slot per 0.18 s (not passive: Ctrl + wheel must not zoom the page)
    addEventListener('blur', () => { this.keys = {}; this.ctrlHeld = false; });
  }

  // ---------------- viewmodels ----------------
  buildViewmodels() {
    const T = this.g.T;
    const tex = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: o.bump ?? 0.7, color: o.c ?? 0xffffff, metalness: o.m ?? 0.6, roughness: o.r ?? 0.45 });
    const std = (c, m = 0.1, r = 0.6) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
    const steel = tex(T.gunSteel, { m: 0.5, r: 0.42 }), steelLt = tex(T.gunSteelLight, { m: 0.55, r: 0.36 }), poly = tex(T.polymer, { m: 0.08, r: 0.55, bump: 1 }), grip = tex(T.checker, { m: 0.05, r: 0.7, bump: 1.4, c: 0xdddddd });
    const blade = tex(T.blade, { m: 0.6, r: 0.25 }), cord = tex(T.cord, { m: 0, r: 0.9, bump: 1.4, c: 0xffffff }), black = std(0x15161a, 0.2, 0.5), glove = tex(T.polymer, { m: 0, r: 0.8, c: 0xaaaab2 }), sleeve = std(0x4a5440, 0, 0.92), cuff = std(0x2a2e22, 0, 0.9);
    const brass = std(0xc89a3a, 0.9, 0.3), dot = new THREE.MeshBasicMaterial({ color: 0xff2010 }), white = new THREE.MeshBasicMaterial({ color: 0xeeeedd });
    const lens = new THREE.MeshStandardMaterial({ color: 0x5a86ff, transparent: true, opacity: 0.1, metalness: 0.2, roughness: 0.05 });
    // box part; z is "forward" (negated for three.js), UVs are scaled to the box so the texture density is the same on every part
    const part = (grp, w, h, d, x, y, z, mat, rx = 0) => {
      const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * Math.max(0.15, dims[f][0] / 0.1), uv.getY(i) * Math.max(0.15, dims[f][1] / 0.1)); }
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, -z); m.rotation.x = -rx; grp.add(m); return m;
    };
    const arms = (grp, two, rh, lh, lgrp = grp) => {
      // tactical gloves coming out of rolled jacket sleeves (js/glove.js); the thumb sits on the side towards the middle of the weapon
      const put = (G, h, sl) => { const gl = makeGlove(h[0] > 0 ? -1 : 1, sl); gl.position.set(h[0], h[1], -h[2]); G.add(gl); };
      put(grp, rh, { dx: 0.025, dy: -0.06, dz: 0.2, len: 0.36 });
      if (two) put(lgrp, lh, { dx: -0.05, dy: -0.07, dz: 0.24, len: 0.4 });
    };
    // z-axis cylinder (z is forward, like part())
    const cyl = (grp, r, len, x, y, z, mat, rTop = r) => { const geo = new THREE.CylinderGeometry(rTop, r, len, 14); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, -z); grp.add(m); return m; };
    const wood = std(0x6a4524, 0.05, 0.7), olive = std(0x4a5a34, 0.4, 0.55), redM = std(0xb02a18, 0.3, 0.45);
    // hip / ads: where the weapon sits (x right, y up, z forward is negative) when held at the hip / when aiming; hipRot / adsRot: its rotation in those two poses
    const mk = (name, hip, ads, hipRot, aim, adsRot = [0, 0, 0]) => { const g = new THREE.Group(); g.visible = false; this.vmScene.add(g); this.vm[name] = { g, hip: new THREE.Vector3(...hip), ads: new THREE.Vector3(...ads), rot: new THREE.Vector3(...hipRot), adsRot: new THREE.Vector3(...adsRot), canAim: aim }; return g; };

    { // ---- PISTOL: slide with serrations, ejection port, rails, checkered grip, 3-dot sights ----
      const g = mk('pistol', [0.17, -0.17, -0.34], [0, -0.078, -0.27], [0, 0, 0], true);
      part(g, 0.034, 0.038, 0.18, 0, 0.045, 0.085, steel); part(g, 0.028, 0.006, 0.17, 0, 0.0655, 0.085, steelLt);                     // slide + flat top strip
      part(g, 0.032, 0.026, 0.15, 0, 0.012, 0.07, poly); part(g, 0.03, 0.09, 0.042, 0, -0.035, 0.012, poly, 0.2);                       // frame + grip
      for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) part(g, 0.0012, 0.026, 0.0035, sx * 0.01715, 0.047, 0.014 + i * 0.0085, black);    // rear serrations
      for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) part(g, 0.0012, 0.02, 0.0035, sx * 0.01715, 0.047, 0.15 + i * 0.0085, black);      // front serrations
      part(g, 0.0014, 0.016, 0.04, 0.0172, 0.054, 0.085, black); part(g, 0.0016, 0.006, 0.014, 0.0173, 0.052, 0.12, brass);             // ejection port + chambered round
      part(g, 0.02, 0.02, 0.022, 0, 0.0405, 0.19, steelLt);                                                                             // barrel tip
      for (const sx of [-1, 1]) part(g, 0.0022, 0.07, 0.034, sx * 0.0159, -0.035, 0.012, grip, 0.2);                                   // grip checkering
      part(g, 0.028, 0.012, 0.044, 0, -0.082, 0.0, steel, 0.2); part(g, 0.01, 0.008, 0.045, 0, -0.004, 0.062, poly); part(g, 0.003, 0.018, 0.006, 0, -0.016, 0.054, steelLt, -0.3);  // mag base, trigger guard, trigger
      for (let i = 0; i < 3; i++) part(g, 0.02, 0.003, 0.006, 0, -0.0035, 0.1 + i * 0.012, steel);                                      // under-rail
      part(g, 0.004, 0.01, 0.008, -0.007, 0.0705, 0.012, poly); part(g, 0.004, 0.01, 0.008, 0.007, 0.0705, 0.012, poly); part(g, 0.0018, 0.0018, 0.0018, -0.007, 0.0715, 0.0085, white); part(g, 0.0018, 0.0018, 0.0018, 0.007, 0.0715, 0.0085, white);  // rear sight + dots
      part(g, 0.004, 0.011, 0.007, 0, 0.0715, 0.168, poly); part(g, 0.0018, 0.0018, 0.0018, 0, 0.0735, 0.1645, white);                  // front sight + dot
      arms(g, true, [0.003, -0.04, 0.012], [-0.012, -0.075, 0.02]);
      const mz = new THREE.Object3D(); mz.position.set(0, 0.045, -0.2); g.add(mz); this.vm.pistol.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.018, 0.058, -0.07); g.add(ej); this.vm.pistol.eject = ej;
    }
    { // ---- ASSAULT RIFLE: ribbed rails, vented hand-guard, reflex sight (clear window), gas block, flash hider, stock + butt pad ----
      const g = mk('ar', [0.16, -0.2, -0.28], [0, -0.064, -0.2], [0, 0, 0], true);
      part(g, 0.048, 0.068, 0.32, 0, 0, 0.15, steel); part(g, 0.052, 0.058, 0.26, 0, -0.004, 0.44, poly); part(g, 0.02, 0.02, 0.32, 0, 0.004, 0.72, steelLt); part(g, 0.03, 0.03, 0.05, 0, 0.004, 0.88, steel);
      part(g, 0.04, 0.09, 0.22, 0, -0.02, -0.14, poly); part(g, 0.044, 0.1, 0.022, 0, -0.02, -0.262, black); part(g, 0.026, 0.026, 0.12, 0, 0.012, -0.03, steel);   // stock, butt pad, buffer tube
      part(g, 0.032, 0.16, 0.058, 0, -0.105, 0.19, poly, -0.2); part(g, 0.034, 0.012, 0.062, 0, -0.188, 0.2, steel, -0.2); part(g, 0.04, 0.03, 0.07, 0, -0.04, 0.19, steel);       // magazine + floor plate + magwell
      for (let i = 0; i < 4; i++) part(g, 0.034, 0.003, 0.05, 0, -0.07 - i * 0.03, 0.19 - i * 0.012, steel, -0.2);                                                                 // mag ribs
      part(g, 0.032, 0.09, 0.04, 0, -0.08, 0.055, grip, 0.3); part(g, 0.004, 0.012, 0.07, 0, -0.045, 0.11, steel); part(g, 0.003, 0.02, 0.006, 0, -0.03, 0.09, steelLt, -0.3);       // grip, trigger guard, trigger
      part(g, 0.02, 0.006, 0.34, 0, 0.049, 0.2, steelLt); for (let i = 0; i < 11; i++) part(g, 0.022, 0.005, 0.009, 0, 0.0535, 0.045 + i * 0.03, steel);                           // top rail with ribs
      for (let i = 0; i < 8; i++) part(g, 0.018, 0.005, 0.008, 0, 0.0325, 0.33 + i * 0.03, steel);                                                                                 // hand-guard rail
      for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) part(g, 0.0022, 0.028, 0.02, sx * 0.0262, -0.002, 0.34 + i * 0.038, black);                                              // hand-guard vents
      part(g, 0.03, 0.012, 0.04, 0, 0.04, 0.0, steel); part(g, 0.0022, 0.02, 0.05, 0.0245, 0.015, 0.15, steelLt); part(g, 0.01, 0.014, 0.02, 0.03, 0.0, 0.08, steel);               // charging handle, ejection-port cover, forward assist
      part(g, 0.028, 0.028, 0.04, 0, 0.004, 0.61, steel); part(g, 0.006, 0.03, 0.008, 0, 0.03, 0.62, steelLt);                                                                    // gas block + front sight post
      for (const sx of [-1, 1]) part(g, 0.004, 0.02, 0.03, sx * 0.0145, 0.004, 0.885, black); part(g, 0.02, 0.004, 0.03, 0, 0.0185, 0.885, black);                                 // flash-hider slots
      // reflex sight: hollow frame so the line of sight stays clear; red dot floats in the lens
      part(g, 0.034, 0.006, 0.055, 0, 0.0525, 0.115, steel); part(g, 0.034, 0.006, 0.03, 0, 0.0765, 0.105, steel); for (const sx of [-1, 1]) part(g, 0.004, 0.028, 0.055, sx * 0.015, 0.0645, 0.115, steel);
      part(g, 0.026, 0.02, 0.002, 0, 0.0645, 0.143, lens); this.vm.ar.dotMesh = part(g, 0.0035, 0.0035, 0.002, 0, 0.0645, 0.145, dot);
      arms(g, true, [0.004, -0.085, 0.05], [-0.004, -0.045, 0.43]);
      const mz = new THREE.Object3D(); mz.position.set(0, 0.004, -0.91); g.add(mz); this.vm.ar.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.028, 0.022, -0.2); g.add(ej); this.vm.ar.eject = ej;
    }
    { // ---- KNIFE: cord-wrapped grip, guard, pommel, spine serrations, fuller, bright edge ----
      const g = mk('knife', [0.17, -0.235, -0.33], [0.17, -0.235, -0.33], [1.42, -0.12, 0.1], false);   // rotated about X so the blade points up
      part(g, 0.028, 0.03, 0.115, 0, 0, 0, cord); for (let i = 0; i < 5; i++) part(g, 0.0305, 0.0325, 0.005, 0, 0, -0.045 + i * 0.022, black); part(g, 0.036, 0.036, 0.014, 0, 0, -0.064, steelLt);   // grip wraps + pommel
      part(g, 0.012, 0.055, 0.012, 0, 0, 0.065, steelLt); part(g, 0.014, 0.012, 0.014, 0, 0.0265, 0.06, steelLt);                                                                                           // guard
      part(g, 0.007, 0.036, 0.18, 0, 0, 0.16, blade); part(g, 0.006, 0.02, 0.04, 0, 0.006, 0.265, blade); part(g, 0.005, 0.012, 0.03, 0, 0.012, 0.298, blade, 0.35); part(g, 0.009, 0.007, 0.2, 0, 0.0185, 0.165, steel);   // blade, tip, spine
      part(g, 0.0074, 0.006, 0.12, 0, 0.004, 0.15, black); for (let i = 0; i < 6; i++) part(g, 0.0095, 0.004, 0.006, 0, 0.0235, 0.1 + i * 0.012, black);                                                     // fuller + spine serrations
      arms(g, false, [0, -0.005, -0.01], null);
    }
    { // ---- PUMP SHOTGUN: barrel + magazine tube, wooden stock and sliding pump grip ----
      const g = mk('shotgun', [0.16, -0.19, -0.3], [0, -0.068, -0.23], [0, 0, 0], true), pump = new THREE.Group(); g.add(pump);
      part(g, 0.046, 0.072, 0.26, 0, 0, 0.13, steel); part(g, 0.05, 0.02, 0.2, 0, 0.0, 0.13, black);                                  // receiver
      cyl(g, 0.0135, 0.66, 0, 0.022, 0.57, steelLt); cyl(g, 0.011, 0.52, 0, -0.014, 0.5, steel); part(g, 0.036, 0.006, 0.62, 0, 0.037, 0.55, steel);  // barrel, magazine tube, vent rib
      cyl(g, 0.017, 0.03, 0, -0.014, 0.76, black); part(g, 0.004, 0.012, 0.006, 0, 0.044, 0.89, white);                                   // tube cap, bead sight
      part(g, 0.04, 0.1, 0.26, 0, -0.035, -0.13, wood, 0.12); part(g, 0.044, 0.115, 0.022, 0, -0.04, -0.27, black, 0.12);                  // stock + butt pad
      part(g, 0.034, 0.09, 0.04, 0, -0.08, 0.02, wood, 0.35); part(g, 0.004, 0.012, 0.07, 0, -0.04, 0.09, steel); part(g, 0.003, 0.02, 0.006, 0, -0.026, 0.07, steelLt, -0.3);   // grip, trigger guard, trigger
      part(pump, 0.05, 0.048, 0.21, 0, -0.018, 0.48, wood); for (let i = 0; i < 6; i++) part(pump, 0.052, 0.05, 0.006, 0, -0.018, 0.4 + i * 0.03, black);     // pump grip with grooves
      arms(g, true, [0.004, -0.085, 0.04], [-0.004, -0.058, 0.48], pump);
      const mz = new THREE.Object3D(); mz.position.set(0, 0.022, -0.92); g.add(mz); this.vm.shotgun.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.026, 0.03, -0.12); g.add(ej); this.vm.shotgun.eject = ej; this.vm.shotgun.pump = pump;
    }
    { // ---- SNIPER RIFLE: long barrel with muzzle brake, scope, bolt handle, polymer stock ----
      const g = mk('sniper', [0.15, -0.19, -0.3], [0, -0.075, -0.24], [0, 0, 0], true), bolt = new THREE.Group(); g.add(bolt);
      part(g, 0.044, 0.07, 0.36, 0, 0, 0.14, steel); cyl(g, 0.0115, 0.82, 0, 0.008, 0.77, steelLt); part(g, 0.05, 0.05, 0.4, 0, -0.012, 0.42, poly);                  // receiver, barrel, fore-end
      cyl(g, 0.0175, 0.1, 0, 0.008, 1.2, black); for (let i = 0; i < 3; i++) part(g, 0.04, 0.006, 0.012, 0, 0.008, 1.16 + i * 0.03, steel);                          // muzzle brake
      part(g, 0.044, 0.11, 0.34, 0, -0.03, -0.2, poly, 0.08); part(g, 0.046, 0.12, 0.024, 0, -0.035, -0.375, black, 0.08); part(g, 0.04, 0.03, 0.14, 0, 0.032, -0.18, poly);   // stock, pad, cheek riser
      part(g, 0.032, 0.09, 0.04, 0, -0.08, 0.04, grip, 0.3); part(g, 0.03, 0.07, 0.09, 0, -0.065, 0.16, poly); part(g, 0.004, 0.012, 0.07, 0, -0.04, 0.12, steel);    // grip, magazine, trigger guard
      cyl(g, 0.019, 0.3, 0, 0.082, 0.14, black); cyl(g, 0.027, 0.07, 0, 0.082, 0.31, black, 0.022); cyl(g, 0.023, 0.05, 0, 0.082, -0.04, black, 0.021);                 // scope tube, objective bell, eyepiece
      part(g, 0.018, 0.03, 0.02, 0, 0.052, 0.06, steel); part(g, 0.018, 0.03, 0.02, 0, 0.052, 0.24, steel); part(g, 0.012, 0.014, 0.014, 0, 0.108, 0.14, steelLt);      // rings + turret
      part(bolt, 0.008, 0.008, 0.06, 0.033, 0.014, 0.09, steel); part(bolt, 0.02, 0.02, 0.02, 0.05, 0.014, 0.09, black);                                              // bolt handle + knob
      arms(g, true, [0.004, -0.085, 0.045], [0, -0.05, 0.42]);
      const mz = new THREE.Object3D(); mz.position.set(0, 0.008, -1.26); g.add(mz); this.vm.sniper.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.03, 0.02, -0.14); g.add(ej); this.vm.sniper.eject = ej; this.vm.sniper.bolt = bolt;
    }
    { // ---- RPG: olive launch tube with flared rear, grips, flip-up sight and the rocket sticking out of the front ----
      const g = mk('rpg', [0.19, -0.2, -0.28], [0.26, -0.16, -0.02], [0, 0, 0], true, [0.04, 0.08, 0]), rocket = new THREE.Group(); g.add(rocket);   // aiming: the tube lies on your right shoulder (its rear end is behind the camera), turned a little inward
      cyl(g, 0.043, 0.95, 0, 0, 0.32, olive); cyl(g, 0.065, 0.16, 0, 0, -0.2, olive, 0.043); cyl(g, 0.05, 0.03, 0, 0, 0.8, black);                                    // tube, rear flare, front band
      part(g, 0.05, 0.05, 0.05, 0, 0.012, -0.28, black); part(g, 0.03, 0.1, 0.04, 0, -0.085, 0.14, black, 0.3); part(g, 0.03, 0.09, 0.036, 0, -0.08, 0.46, black); part(g, 0.036, 0.04, 0.14, 0, -0.045, 0.3, steel);   // pad, grips, trigger group
      part(g, 0.01, 0.05, 0.03, 0.0, 0.075, 0.28, steel); part(g, 0.004, 0.02, 0.004, 0.0, 0.1, 0.28, steelLt); part(g, 0.01, 0.04, 0.03, 0.0, 0.07, 0.62, steel); part(g, 0.004, 0.018, 0.004, 0, 0.09, 0.62, steelLt);        // rear + front sights
      cyl(rocket, 0.03, 0.24, 0, 0, 0.86, olive, 0.03); cyl(rocket, 0.0, 0.12, 0, 0, 1.0, redM, 0.05); cyl(rocket, 0.056, 0.02, 0, 0, 0.9, black);                     // rocket body, red nose, band
      arms(g, true, [0.004, -0.08, 0.14], [-0.004, -0.07, 0.46]);
      const mz = new THREE.Object3D(); mz.position.set(0, 0, -1.0); g.add(mz); this.vm.rpg.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0, 0, 0.3); g.add(ej); this.vm.rpg.eject = ej; this.vm.rpg.rocket = rocket;
    }
    { // ---- MINIGUN: six rotating barrels, housing, ammo can, carry handle ----
      const g = mk('minigun', [0.17, -0.225, -0.34], [0.14, -0.205, -0.42], [0, 0, 0], true), spinG = new THREE.Group(); spinG.position.set(0, 0, -0.52); g.add(spinG);
      part(g, 0.13, 0.12, 0.34, 0, 0, 0.08, steel); part(g, 0.1, 0.03, 0.2, 0, 0.075, 0.1, black); part(g, 0.04, 0.05, 0.2, 0, 0.1, 0.1, steelLt); cyl(g, 0.045, 0.16, 0, 0, 0.35, black);
      part(g, 0.14, 0.12, 0.18, -0.12, -0.1, 0.08, olive); part(g, 0.032, 0.1, 0.04, 0, -0.1, 0.0, black, 0.25); part(g, 0.032, 0.09, 0.04, 0.0, -0.09, 0.2, black);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const b = cyl(spinG, 0.011, 0.62, Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.0, steelLt); b.position.z = 0.0; }
      cyl(spinG, 0.062, 0.025, 0, 0, -0.28, black); cyl(spinG, 0.062, 0.025, 0, 0, 0.25, black); cyl(spinG, 0.062, 0.02, 0, 0, 0.0, black);
      arms(g, true, [0.004, -0.095, 0.06], [-0.004, -0.07, 0.26]);
      const mz = new THREE.Object3D(); mz.position.set(0, 0, -0.85); g.add(mz); this.vm.minigun.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.08, -0.02, -0.1); g.add(ej); this.vm.minigun.eject = ej; this.vm.minigun.spinGroup = spinG;
    }
    // muzzle flash: a star-shaped sprite on every barrel that is guaranteed to be drawn for a few frames after EVERY shot
    const flashMat = new THREE.MeshBasicMaterial({ map: this.g.S.star, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false });
    for (const k of Object.keys(this.vm)) { if (!this.vm[k].muzzle) continue; const f = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flashMat); f.visible = false; f.renderOrder = 20; this.vm[k].muzzle.add(f); this.vm[k].flash = f; this.vm[k].flashFrames = 0; this.vm[k].flashT = 0; }
  }

  // ---------------- weapons ----------------
  equip(name) { if (!this.owned[name] || this.cur === name) return; if (this.cur !== 'knife') this.prev = this.cur; this.cur = name; this.reloading = 0; this.raise = 0; this.reloadAnim = 0; this.g.audio.play('click', { vol: 0.25, rate: 1.4 }); }
  cycle(d) { const order = WEAPON_ORDER.filter((k) => this.owned[k]); const i = order.indexOf(this.cur); this.equip(order[(i + d + order.length) % order.length]); }
  unlock(name) { if (this.owned[name]) return; this.owned[name] = true; if (START_AMMO[name]) this.ammo[name] = { ...START_AMMO[name] }; this.equip(name); }
  /** weapons come with the wave: knife 1, pistol 2, pump shotgun 5, assault rifle 10 (the rest is bought in the store). Returns the ones that were just handed out. */
  grantForLevel(level) { const got = []; for (const w of WEAPON_ORDER) if (level >= UNLOCK[w] && !this.owned[w]) { this.unlock(w); got.push(w); } if (got.length) this.cur = got[got.length - 1]; return got; }
  snapshot() { return { owned: { ...this.owned }, ammo: JSON.parse(JSON.stringify(this.ammo)), grenades: this.grenades, armor: Math.round(this.g.armor || 0) }; }
  restore(sn) { if (!sn) return; this.owned = { knife: true, ...sn.owned }; this.ammo = JSON.parse(JSON.stringify(sn.ammo || {})); for (const w of WEAPON_ORDER) if (this.owned[w] && START_AMMO[w] && !this.ammo[w]) this.ammo[w] = { ...START_AMMO[w] }; this.grenades = clamp(sn.grenades ?? 2, 0, GRENADE_MAX); this.g.armor = clamp(sn.armor || 0, 0, ARMOR_MAX); const best = WEAPON_ORDER.filter((k) => this.owned[k]).pop(); this.cur = best || 'knife'; }
  reload() {
    if (this.cur === 'knife' || this.reloading > 0) return; const W = WEAPONS[this.cur], a = this.ammo[this.cur]; if (a.clip >= W.clip || a.res <= 0) return;
    const need = Math.min(W.clip - a.clip, a.res), t = this.cur === 'shotgun' ? 0.6 + need * 0.5 : W.reload;   // the shotgun loads shell by shell
    this.reloading = this.reloadTotal = t; this.reloadAnim = 0.0001; this.g.audio.play('reload', { vol: 0.8, rate: 1.6 / t * 0.7 + 0.3 });
  }
  throwGrenade() {
    if (this.grenades <= 0 || this.g.paused || this.g.over || this.nextGren > this.g.time) return; this.grenades--; this.nextGren = this.g.time + 1; this.reveal(25);
    const cam = this.g.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const p = cam.position.clone().addScaledVector(d, 0.5); const v = d.clone().multiplyScalar(16).add(new THREE.Vector3(this.vel.x * 0.5, 3.2, this.vel.y * 0.5));
    this.g.combat.throwGrenade(p, v); this.g.audio.play('knife', { vol: 0.6, rate: 0.8 }); this.g.zombies.noise(this.x, this.z, 12);
  }

  /** an attack gives you away: zombies within `r` metres notice you and go for you for the next few seconds */
  reveal(r) { this.revealR = this.revealT > 0 ? Math.max(this.revealR, r) : r; this.revealT = 8; }
  /** the half-angle (degrees) of the cone the next shot can land in: used by shoot() and by the crosshair, so the HUD shows the real spread */
  currentSpread(W = WEAPONS[this.cur]) {
    if (!W || W.melee) return 0;
    return (W.spread + this.bloom + W.moveSpread * clamp(this.vel.length() / 7.2, 0, 1) + (this.grounded ? 0 : 3)) * (this.stance ? 0.7 : 1) * (this.keys.aim ? (this.cur === 'sniper' ? 0.08 : 0.35) : 1);
  }
  shoot(W) {
    this.reveal(W.noise);
    const g = this.g, cam = g.camera, A = this.ammo[this.cur]; A.clip--;
    cam.getWorldDirection(this.fwd); const sp = this.currentSpread(W);
    this.curSpread = sp; const vm = this.vm[this.cur]; vm.muzzle.getWorldPosition(this.muzzleWorld); this.muzzleWorld.applyMatrix4(cam.matrixWorld);
    const res = { hit: false, killed: false, head: false };
    if (W.rocket) { const dir = randomCone(this.fwd.x, this.fwd.y, this.fwd.z, sp, new THREE.Vector3()); g.combat.fireRocket(this.muzzleWorld, dir, W); const back = this.fwd.clone().multiplyScalar(-1); g.gore.smoke.burst(cam.position.x + back.x * 0.6, cam.position.y - 0.25, cam.position.z + back.z * 0.6, back, 14, 1, 5, 60, 0.4, 0.9, 0.8, 1.6); g.gore.fire.burst(cam.position.x + back.x * 0.5, cam.position.y - 0.25, cam.position.z + back.z * 0.5, back, 4, 2, 6, 40, 0.3, 0.6, 0.15, 0.3); }
    else for (let i = 0; i < (W.pellets || 1); i++) { const dir = randomCone(this.fwd.x, this.fwd.y, this.fwd.z, sp, new THREE.Vector3()), r = g.combat.fire(cam.position, dir, W); if (r.hit) res.hit = true; if (r.killed) res.killed = true; if (r.head) res.head = true; this.lastDir = dir; }
    this.bloom = Math.min(W.bloomMax, this.bloom + W.bloom); const am = this.keys.aim ? 0.6 : 1;
    this.pitch = clamp(this.pitch + W.recoilP * am * rand(0.85, 1.15) * DEG, -1.48, 1.48); this.yaw += rand(-W.recoilY, W.recoilY) * am * DEG; this.recoilDebt += W.recoilP * am * DEG; this.lastShot = g.time;
    this.kick = Math.min(1.6, this.kick + W.kick);
    // muzzle flash on EVERY shot: world sparks + light, and a sprite on the barrel that is kept visible for a minimum number of frames
    g.gore.muzzle(this.muzzleWorld, this.fwd, W.muzzle * (this.keys.aim ? 0.6 : 1)); this.muzzleLight.position.copy(this.muzzleWorld); this.muzzleLight.intensity = W.light * 6; this.muzzleLightT = 0.05;
    this.vmLight.position.copy(vm.muzzle.getWorldPosition(new THREE.Vector3())); this.vmLight.intensity = 4; this.vmLightT = 0.05;
    const f = vm.flash; if (f) { const sz = 0.16 * W.muzzle * (0.85 + Math.random() * 0.4) * (this.keys.aim ? 0.7 : 1); f.scale.set(sz, sz, 1); f.rotation.z = Math.random() * TAU; f.visible = true; vm.flashFrames = 2; vm.flashT = 0.06; }
    if (W.casing) this.ejectShell(vm, W.casing);
    g.shake(W.shakeDur || 0.08, W.shake); g.zombies.noise(this.x, this.z, W.noise);
    g.audio.play(W.snd || 'pistol', { echo: true, vol: 1, rate: rand(0.94, 1.06), jitter: false });
    if (this.cur === 'shotgun') this.pumpAt = g.time + 0.28; if (this.cur === 'sniper') this.boltAt = g.time + 0.2;
    if (res.hit) { g.hud.hitmarker(res.killed); if (res.head) g.hud.popup(res.killed ? 'HEADSHOT KILL' : 'HEADSHOT', '#ff4030'); if (!res.killed) g.addScore(10); }
  }
  ejectShell(vm, type) {
    let s = this.shells.find((x) => x.st === 0); if (!s) { s = this.shells.reduce((a, b) => (a.age > b.age ? a : b)); }   // reuse the oldest one
    const p = new THREE.Vector3(); vm.eject.getWorldPosition(p); p.applyMatrix4(this.g.camera.matrixWorld);
    const q = this.g.camera.quaternion, r = new THREE.Vector3(1, 0, 0).applyQuaternion(q), u = new THREE.Vector3(0, 1, 0).applyQuaternion(q), c = this.casing[type] || this.casing.pistol;
    s.m.geometry = c[0]; s.m.material = c[1]; s.type = type; s.m.position.copy(p); s.v.copy(r).multiplyScalar(rand(1.6, 2.8)).addScaledVector(u, rand(1.2, 2.2)).add(new THREE.Vector3(this.vel.x * 0.5, 0, this.vel.y * 0.5));
    s.w.set(rand(-20, 20), rand(-20, 20), rand(-20, 20)); s.age = 0; s.st = 1; s.bounces = 0; s.m.visible = true; s.m.rotation.set(rand(0, TAU), rand(0, TAU), 0);
  }
  /** casings fall, bounce off the floor, roll a little and then lie there */
  updateShells(dt) {
    const g = this.g, w = g.world;
    for (const s of this.shells) {
      if (s.st === 0) continue; s.age += dt;
      if (s.st === 2) { if (s.age > this.shellLife) { s.st = 0; s.m.visible = false; } continue; }
      s.v.y -= 14 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
      const gy = w.groundAt(s.m.position.x, s.m.position.z, 0.02, s.m.position.y + 0.1) + 0.006;
      if (s.m.position.y <= gy) {
        s.m.position.y = gy; s.bounces++; const spd = Math.abs(s.v.y);
        if (spd > 0.9) g.audio.play('shell', { vol: Math.min(0.3, 0.1 + spd * 0.05), pos: s.m.position, rate: s.type === 'shell' ? 0.7 : s.type === 'sniper' ? 0.8 : rand(0.9, 1.3), minGap: 0.04 });
        s.v.y = spd > 1.2 ? spd * 0.38 : 0; s.v.x *= 0.62; s.v.z *= 0.62; s.w.multiplyScalar(0.6);
        if (s.v.y === 0 && Math.hypot(s.v.x, s.v.z) < 0.35) { s.st = 2; s.age = 0; s.m.rotation.set(0, rand(0, TAU), Math.PI / 2); s.m.position.y = gy + (this.casing[s.type][0].parameters.radiusTop || 0.006) * 0.6; }   // settle: lying on its side
      }
    }
  }
  melee(W) {
    const g = this.g; this.reveal(12); g.zombies.noise(this.x, this.z, 12); this.nextFire = g.time + 1 / W.rate; this.swing = 0; this.swingDir *= -1; g.audio.play('knife', { vol: 0.55, rate: rand(0.92, 1.1) }); g.audio.play('shing', { vol: 0.2, rate: rand(0.96, 1.08), delay: 0.15 }); this.pendingMelee = g.time + SWING_HIT;
  }
  doMelee() {
    const g = this.g, W = WEAPONS.knife, cam = g.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const r = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion); let best = null;
    for (const off of [0, 0.25, -0.25]) { const o = cam.position.clone().addScaledVector(r, off); const out = []; g.zombies.rayAll(o.x, o.y, o.z, d.x, d.y, d.z, W.range + 0.3, out); for (const h of out) if (!best || h.t < best.t) { best = h; best.o = o; } }
    if (!best) return; const z = best.zombie, pt = { x: best.o.x + d.x * best.t, y: best.o.y + d.y * best.t, z: best.o.z + d.z * best.t };
    if (best.zone === 'shield') { z.hitShield(W.damage * 0.5, pt, { x: -d.x, y: -d.y, z: -d.z }); g.shake(0.1, 0.04); return; }
    const zm = best.zone === 'head' ? (z.big ? 1.3 : W.head) : best.zone === 'arm' ? 0.7 : best.zone === 'leg' ? 0.75 : 1;
    const toZ = new THREE.Vector3(z.p.x - this.x, 0, z.p.z - this.z).normalize(), face = new THREE.Vector3(Math.sin(z.yaw), 0, Math.cos(z.yaw)); const back = face.dot(toZ) > 0.5 ? 2 : 1;
    const killed = z.applyHit({ damage: W.damage * zm * back, point: pt, normal: { x: -d.x, y: -d.y, z: -d.z }, dir: { x: d.x, y: d.y, z: d.z }, zone: best.zone, force: 4, melee: true });
    g.hud.hitmarker(killed); g.shake(0.1, 0.04); if (!killed) g.addScore(10);
  }

  // ---------------- interaction (pick-ups and the stores) ----------------
  findInteractable() {
    const cam = this.g.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const w = this.g.world; let best = null, bs = 0.88;
    const test = (x, y, z, range, obj) => { const vx = x - cam.position.x, vy = y - cam.position.y, vz = z - cam.position.z, l = Math.hypot(vx, vy, vz); if (l > range || l < 0.01) return; const dot = (vx * d.x + vy * d.y + vz * d.z) / l; if (dot > bs) { bs = dot; best = obj; } };
    for (const k of w.pickups) if (k.alive) test(k.x, k.mesh.position.y, k.z, 3, { kind: 'pickup', k });
    for (const s of w.signs) if (!s.dead) test(s.ix, s.iy, s.iz, 4.5, { kind: 'shop', s });
    if (w.survivor && w.survivor.dlg && !w.survivor.dlg.done) return { kind: 'skip' };
    if (this.ladder || this.frozenT > 0 || this.netT > 0) return null;
    if (!best) {   // manholes and the survivor are "stand next to it and look its way" targets (a hole in the floor is far below the crosshair)
      const hx = d.x, hz = d.z, hl = Math.hypot(hx, hz) || 1, face = (x, z) => { const vx = x - this.x, vz = z - this.z, l = Math.hypot(vx, vz) || 1; return (vx * hx + vz * hz) / (l * hl); };
      const nm = w.manholeNear(this.x, this.z, this.y);
      if (nm && face(nm.m.x, nm.m.z) > (nm.under ? -0.2 : 0.25) && !nm.m.anim && (nm.under || this.y < 1.5)) best = { kind: 'manhole', m: nm.m, under: nm.under, flooded: w.flooded };
      const sv = w.survivorInteractable(this); if (sv && face(sv.x, sv.z) > 0.55) best = { kind: 'survivor' };
    }
    return best;
  }
  /** why this item can not be taken / bought right now (or '' if it can) */
  cannotTake(type) {
    if (type === 'health') return this.g.health >= 99.5 ? 'HEALTH FULL' : '';
    if (type === 'grenade') return this.grenades >= GRENADE_MAX ? 'GRENADES FULL (' + GRENADE_MAX + ')' : '';
    if (!this.owned[type]) return 'YOU DO NOT HAVE THE ' + GUN_LABEL[type];
    return ammoRoom(type, this.ammo[type]) <= 0 ? 'AMMO FULL' : '';
  }
  /** how much of `amount` would actually fit */
  fits(type, amount) {
    if (type === 'health') return Math.min(amount, 100 - this.g.health); if (type === 'grenade') return Math.min(amount, GRENADE_MAX - this.grenades);
    return this.owned[type] ? Math.min(amount, ammoRoom(type, this.ammo[type])) : 0;
  }
  give(type, amount) {
    const n = this.fits(type, amount); if (n <= 0) return 0;
    if (type === 'health') this.g.heal(n); else if (type === 'grenade') this.grenades += n; else this.ammo[type].res += n; return n;
  }
  promptFor(it) {
    if (!it) return ''; const key = `[${this.binds.label('interact')}]  `;
    if (it.kind === 'skip') return key + 'SKIP';
    if (it.kind === 'survivor') return key + 'TALK TO THE SURVIVOR';
    if (it.kind === 'manhole' && it.flooded) return 'THE SEWERS ARE FLOODED - YOU CAN NOT USE THEM';
    if (it.kind === 'manhole') return it.under ? key + 'CLIMB THE LADDER' : it.m.open ? key + 'CLIMB DOWN THE LADDER' : `HOLD [${this.binds.label('interact')}] TO SLIDE THE COVER OPEN` + (it.m.prog > 0.01 ? `  ${Math.round(it.m.prog * 100)}%` : '');
    if (it.kind === 'pickup') { const t = it.k.type, why = this.cannotTake(t); return why ? `${AMMO_LABEL[t]} - ${why}` : key + `PICK UP ${AMMO_LABEL[t]} (+${this.fits(t, it.k.amount)})`; }
    const s = it.s, st = this.shopState(s), W = GUN_LABEL[s.item];
    if (st === 'closed') return 'STORE OPENS AT WAVE ' + STORE_OPEN;
    if (s.extra && st === 'full') return `${W} - ${this.cannotBuyExtra(s.item)}`;
    if (st === 'buy') return key + `BUY ${W}  $${s.price.toLocaleString('en-US')}`;
    if (st === 'full') return `${W} - AMMO FULL`;
    return key + `REFILL ${AMMO_LABEL[s.item]} (+${this.fits(s.item, s.ammoAmount)})  $${this.priceFor(s).toLocaleString('en-US')}`;
  }
  /** closed (before level 15) | buy (you do not have the weapon) | refill | full (nothing to buy) */
  /** why the vest / the health refill can not be bought right now ('' = it can) */
  cannotBuyExtra(item) { return item === 'armor' ? ((this.g.armor || 0) >= ARMOR_MAX - 0.5 ? 'ARMOR FULL' : '') : this.g.health >= 99.5 ? 'HEALTH FULL' : ''; }
  shopState(s) { if (!this.g.world.storeOpen) return 'closed'; if (s.extra) return this.cannotBuyExtra(s.item) ? 'full' : 'buy'; if (!this.owned[s.item]) return 'buy'; return this.fits(s.item, s.ammoAmount) > 0 ? 'refill' : 'full'; }
  /** you only pay for what you actually receive (e.g. 1 sniper round when there is room for just one) */
  priceFor(s) { const n = this.fits(s.item, s.ammoAmount); return Math.max(10, Math.round((s.ammoPrice * n) / s.ammoAmount / 10) * 10); }
  doInteract() {
    if (this.ladder) return;   // (a press of E while you are on the ladder must not restart the climb: it sent you back down to the bottom. You climb on your own; HOLD E only at the top, under the cover)
    const it = this.interact; if (!it) return; const g = this.g, w = g.world;
    if (it.kind === 'skip') { w.skipDialogue(); return; }
    if (it.kind === 'survivor') { w.startDialogue(); return; }
    if (it.kind === 'manhole') {
      const m = it.m; if (m.anim) return;
      if (it.flooded) { g.hud.popup('THE SEWERS ARE FLOODED', '#6aa8c8'); return; }
      if (it.under) this.startLadder(m, 'up');                      // in the sewer: climb to the cover, then hold E to push it
      else if (m.open) this.startLadder(m, 'down');                 // on the street: an open manhole is climbed down with E; a shut one is opened by HOLDING E (see update)
      return;
    }
    if (it.kind === 'pickup') {
      const k = it.k; if (!k.alive) return; if (this.cannotTake(k.type)) { g.hud.popup(this.cannotTake(k.type), '#ffb040'); return; }   // full: the item stays where it is
      this.give(k.type, ['health', 'grenade', 'armor', 'medkit'].includes(k.type) ? k.amount : Math.max(1, Math.round(k.amount * (g.diff ? g.diff.ammo : 1)))); k.alive = false; k.mesh.visible = false; if (k.glow) { k.glow.on = false; k.glow.taken = false; }
      g.audio.play('pickup', { vol: 0.6, jitter: false }); return;
    }
    const s = it.s, st = this.shopState(s);
    if (st === 'closed') { g.hud.popup('THE STORE OPENS AT WAVE ' + STORE_OPEN, '#ff5030'); return; }
    if (st === 'full') { g.hud.popup(s.extra ? this.cannotBuyExtra(s.item) + ' - NOT CHARGED' : 'AMMO FULL - NOT CHARGED', '#ffb040'); return; }
    if (s.extra) {
      if (g.score < s.price) { g.hud.popup('NOT ENOUGH MONEY ($' + s.price.toLocaleString('en-US') + ')', '#ff5030'); return; }
      g.addScore(-s.price); if (s.item === 'armor') { g.armor = ARMOR_MAX; g.hud.popup('BODY ARMOR ON: +' + ARMOR_MAX + ' PROTECTION', '#9ad0ff'); g.hud.armor(g.armor); } else { g.health = 100; g.hud.health(100, 100); g.hud.popup('HEALTH REFILLED', '#6dff8a'); }
      g.audio.play('buy', { vol: 0.7, jitter: false }); g.world.refreshStores(g.level, this.owned); return;
    }   // nothing is taken from your money
    if (st === 'buy') {
      if (g.score < s.price) { g.hud.popup('NOT ENOUGH MONEY ($' + s.price.toLocaleString('en-US') + ')', '#ff5030'); return; }
      g.addScore(-s.price); this.unlock(s.item); g.audio.play('buy', { vol: 0.7, jitter: false }); g.hud.popup('BOUGHT: ' + GUN_LABEL[s.item], '#ffd24a'); g.world.refreshStores(g.level, this.owned); return;
    }
    const cost = this.priceFor(s); if (g.score < cost) { g.hud.popup('NOT ENOUGH MONEY', '#ff5030'); return; }
    g.addScore(-cost); this.give(s.item, s.ammoAmount); g.audio.play('buy', { vol: 0.6, jitter: false }); g.world.refreshStores(g.level, this.owned);
  }

  // ---------------- per-frame ----------------
  update(dt) {
    const g = this.g, w = g.world, K = this.keys; const active = !g.paused && !g.over && this.locked;
    if (this.revealT > 0) this.revealT -= dt;
    if (this.ladder) { this.ladderUpdate(dt); this.updateWeapons(dt, false); this.updateCamera(dt); this.updateLight(dt); this.updateShells(dt); return; }
    this.pushing = false;
    if (active && this.interact && this.interact.kind === 'manhole' && !this.interact.flooded && !this.interact.under && !this.interact.m.open && !this.interact.m.anim && this.isHeld('interact')) {   // heavy cast-iron cover: hold E and keep holding until it is all the way open
      const m = this.interact.m; g.world.pushManhole(m, false); this.pushing = true; this.faceTarget = { x: m.x + 0.5, z: m.z, y: 0 };
    } else if (this.faceTarget && this.faceTarget.pushFace !== false && this.frozenT <= 0 && !(g.world.survivor && g.world.survivor.dlg)) this.faceTarget = null;
    if (this.frozenT > 0) { this.frozenT -= dt; if (this.frozenT <= 0) this.faceTarget = null; }
    if (this.netT > 0) { this.netT -= dt; if (this.netT <= 0) g.hud.popup('FREE', '#cfd8c0'); }
    if (this.poisonT > 0) {   // the Reaper's death cloud: 10 damage every second while it lasts
      this.poisonT -= dt; this.poisonTick -= dt;
      if (this.poisonTick <= 0 && !g.over) { this.poisonTick = 1; g.hurtPlayer(this.poisonDps || 10, this.x, this.z, false, true); g.hud.popup('-' + (this.poisonDps || 10), '#a8d890'); g.audio.play('cough', { vol: 0.7, jitter: true, pos: null }); }
    }
    g.hud.status(this.netT > 0, this.poisonT > 0);
    if (this.faceTarget && active) { const f = this.faceTarget, dx = f.x - this.x, dz = f.z - this.z, want = Math.atan2(-dx, -dz); let dy = want - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * (1 - Math.exp(-5 * dt)); this.pitch += (clamp(Math.atan2(f.y - this.eyeY, Math.hypot(dx, dz) + 0.01), -1.3, 1.3) - this.pitch) * (1 - Math.exp(-4 * dt)); }
    for (const k in this.vm) { const v = this.vm[k]; if (v.flash && v.flash.visible) { v.flashT -= dt; if (v.flashFrames-- <= 0 && v.flashT <= 0) v.flash.visible = false; } }   // a flash stays for at least 3 frames
    K.aim = active && this.held('aim'); this.jumpQ = Math.max(0, this.jumpQ - dt);
    // stance: tap crouch = crouch and stay, keep holding (0.3 s) = prone and stay, press again = stand up (waits until there is headroom)
    if (this.ctrlHeld && active && !this.ctrlConsumed && this.stance === 1) { this.ctrlT += dt; if (this.ctrlT > 0.3 && this.sliding <= 0) this.stance = 2; }
    if (this.standReq && this.stance > 0) { if (w.ceilingAt(this.x, this.z, 0.3, this.y + 1.0) > this.y + HEIGHT[0] + 0.02) { this.stance = 0; this.standReq = false; } } else this.standReq = false;
    this.sliding = Math.max(0, this.sliding - dt);
    // movement
    let ix = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0), iz = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0); if (!active || this.frozenT > 0 || this.netT > 0 || this.pushing) { ix = iz = 0; }   // (frozen: busy with the cover / the dying survivor; netted: the Warden's net)
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const wantSprint = this.held('sprint') && iz > 0.1 && this.stance === 0 && !K.aim; if (this.sprintLock && this.stamina > 12) this.sprintLock = false;
    this.sprinting = wantSprint && !this.sprintLock && this.stamina > 0 && active; if (this.sprinting) { this.stamina -= 16 * dt; if (this.stamina <= 0) { this.stamina = 0; this.sprintLock = true; this.sprinting = false; this.staminaCd = STAMINA_COOLDOWN; } } else if (this.staminaCd > 0) this.staminaCd -= dt; else this.stamina = Math.min(100, this.stamina + 22 * dt);
    let speed = this.stance === 2 ? 1.0 : this.stance === 1 ? 2.0 : this.sprinting ? 7.2 : 4.2; if (K.aim) speed *= 0.7; if (this.cur === 'minigun') speed *= 0.72;   // the minigun is heavy
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); const wx = (-sy * iz + cy * ix) * speed, wz = (-cy * iz - sy * ix) * speed;
    if (this.sliding > 0) {   // the slide eases down to the speed you will be moving at when it ends (a full sprint if you are still holding sprint and forward): it flows straight back into the run instead of stopping dead and starting again
      const k = this.sliding / SLIDE_T, endSp = (this.held('sprint') && iz > 0.1 && this.stamina > 0) ? 7.2 : 3.2, sp = endSp + (8.5 - endSp) * k * k, L = this.slideV.length() || 1; this.vel.set(this.slideV.x / L * sp, this.slideV.y / L * sp);
    } else { this.vel.x = damp(this.vel.x, wx, 14, dt); this.vel.y = damp(this.vel.y, wz, 14, dt); }
    this.moving = this.vel.length() > 0.5;
    this.x += this.vel.x * dt; this.z += this.vel.y * dt;
    const h = HEIGHT[this.sliding > 0 ? 1 : this.stance], pos = { x: this.x, z: this.z }; w.resolve(pos, 0.35, this.y, h); this.x = pos.x; this.z = pos.z; this.x = clamp(this.x, -47, 47); this.z = clamp(this.z, -47, 47);
    // vertical
    const ground = w.groundAt(this.x, this.z, 0.3, this.y);
    if (this.y <= ground + 0.02 && this.vy <= 0) { if (!this.grounded && this.vy < -9) { const imp = clamp((-this.vy - 9) / 11, 0, 1); g.shake(0.25, 0.05 + imp * 0.1); if (imp > 0.4) g.hurtPlayer(Math.round(imp * 25), this.x, this.z, true); } this.y = ground; this.vy = 0; this.grounded = true; if (this.jumpQ > 0 && active && this.frozenT <= 0 && this.netT <= 0 && this.stance === 0 && this.sliding <= 0) { this.vy = 6.9; this.grounded = false; this.jumpQ = 0; } }
    else { this.grounded = false; this.vy -= 22 * dt; this.y += this.vy * dt; const ce = w.ceilingAt(this.x, this.z, 0.3, this.y + 1.5); if (this.y + HEIGHT[0] > ce && this.vy > 0) { this.vy = 0; this.y = ce - HEIGHT[0] - 0.01; } if (this.y < ground) { this.y = ground; } }
    // an upper floor only counts inside a building (so the roof of the hull in the plaza is still the street level)
    const inB = this.y > FH - 1 ? w.buildingAt(this.x, this.z, 0.6) : null; this.floor = inB ? 1 : this.y < -2 ? -1 : 0;
    // the stairs of the building you are standing in: zombies on the ground floor use them to come and get you (this line used to sit inside the comment above, so it never ran)
    this.stairs = inB ? (inB.stair || w.stairsAt(this.x, this.z) || null) : null; if (this.stairs) this.lastStairs = this.stairs;
    this.eye = damp(this.eye, g.over ? 0.3 : this.sliding > 0 ? 0.9 : EYE[this.stance], g.over ? 3 : 12, dt); this.eyeY = this.y + this.eye;
    // footsteps
    if (this.grounded && this.moving) { this.stepDist += this.vel.length() * dt; const iv = this.stance ? 1.3 : this.sprinting ? 2.8 : 1.9; if (this.stepDist > iv) { this.stepDist = 0; const inside = g.world.buildingAt(this.x, this.z, -0.1) || this.floor > 0; this.foot = !this.foot; g.audio.play(inside ? 'stepIn' : 'stepOut', { vol: (this.stance ? 0.2 : this.sprinting ? 0.55 : 0.38) * (this.foot ? 1 : 0.88), rate: (this.foot ? 1 : 0.94) * (this.sprinting ? 1.06 : 1), jitter: true }); } }
    // recoil recovery
    if (g.time - this.lastShot > 0.12 && this.recoilDebt > 0.0005) { const s = Math.min(this.recoilDebt, this.recoilDebt * 6 * dt + 0.0004); this.pitch -= s * 0.5; this.recoilDebt -= s; }
    this.bloom = Math.max(0, this.bloom - (WEAPONS[this.cur].bloomRec || 5) * dt);
    this.updateWeapons(dt, active && this.frozenT <= 0); this.updateCamera(dt); this.updateInteract(dt); this.updateLight(dt);
    this.updateShells(dt); g.setUnderground(this.y < -2);
    if (this.muzzleLightT > 0) { this.muzzleLightT -= Math.min(dt, 0.02); if (this.muzzleLightT <= 0) this.muzzleLight.intensity = 0; }
    if (this.vmLightT > 0) { this.vmLightT -= Math.min(dt, 0.02); if (this.vmLightT <= 0) this.vmLight.intensity = 0; }
  }

  /** a short glowing crescent behind the blade during the cut */
  updateTrail(vm, dt) {
    const parent = vm.g.parent; if (!parent) return;
    if (!this.trail) {
      const N = 14, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 6), col = new Float32Array(N * 6), idx = [];
      for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.renderOrder = 999; m.visible = false; parent.add(m); this.trail = { m, N, pts: [], pos, col };
    }
    const T = this.trail;
    if (this.cur === 'knife' && this.swing > 0.3 && this.swing < 0.74) {
      vm.g.updateMatrixWorld(true);
      const a = parent.worldToLocal(vm.g.localToWorld(new THREE.Vector3(0, 0.012, -0.31))), b = parent.worldToLocal(vm.g.localToWorld(new THREE.Vector3(0, 0.01, -0.16)));
      T.pts.unshift({ a, b, age: 0 }); if (T.pts.length > T.N) T.pts.pop();
    }
    for (const p of T.pts) p.age += dt; while (T.pts.length && T.pts[T.pts.length - 1].age > 0.2) T.pts.pop();
    T.m.visible = T.pts.length > 1 && this.cur === 'knife'; if (!T.m.visible) return;
    for (let i = 0; i < T.N; i++) {
      const p = T.pts[Math.min(i, T.pts.length - 1)], k = Math.pow(Math.max(0, 1 - p.age / 0.2), 1.6) * (i < T.pts.length ? 1 : 0);
      T.pos.set([p.a.x, p.a.y, p.a.z, p.b.x, p.b.y, p.b.z], i * 6); T.col.set([0.62 * k, 0.78 * k, 1.0 * k, 0.12 * k, 0.16 * k, 0.24 * k], i * 6);
    }
    T.m.geometry.attributes.position.needsUpdate = true; T.m.geometry.attributes.color.needsUpdate = true;
  }

  updateWeapons(dt, active) {
    const g = this.g, W = WEAPONS[this.cur]; const A = this.cur === 'knife' ? null : this.ammo[this.cur];
    if (this.reloading > 0) { this.reloading -= dt; if (this.reloading <= 0) { const fill = Math.min(W.clip - A.clip, A.res); A.clip += fill; A.res -= fill; } }
    if (this.pendingMelee && g.time >= this.pendingMelee) { this.pendingMelee = null; this.doMelee(); }
    const fireHeld = active && this.held('fire'), wants = W.auto ? fireHeld : this.clicked; this.clicked = false;
    if (W.spinup) {   // the minigun has to spin its barrels up before the first round goes off
      if (fireHeld && this.reloading <= 0 && A.clip > 0 && !this.sprinting) { if (this.spin === 0) g.audio.play('spin', { vol: 0.8, jitter: false }); this.spin = Math.min(1, this.spin + dt / W.spinup); } else this.spin = Math.max(0, this.spin - dt * 1.4);
    } else this.spin = 0;
    if (this.vm.minigun.spinGroup) this.vm.minigun.spinGroup.rotation.z += this.spin * 38 * dt;
    if (active && wants && g.time >= this.nextFire && this.reloading <= 0 && !(this.sprinting && this.cur !== 'knife') && !(W.spinup && this.spin < 1)) {
      if (W.melee) this.melee(W);
      else if (A.clip <= 0) { if (!this.emptyClick) { this.emptyClick = true; g.audio.play('click', { vol: 0.7 }); } this.nextFire = g.time + 0.2; if (A.res > 0) this.reload(); }
      else { this.emptyClick = false; this.nextFire = g.time + 1 / W.rate; this.shoot(W); }
    }
    if (!fireHeld) this.emptyClick = false;
    // viewmodel animation
    for (const k of Object.keys(this.vm)) this.vm[k].g.visible = k === this.cur;
    const vm = this.vm[this.cur]; if (this.cur === 'rpg') vm.rocket.visible = A.clip > 0 && !(this.reloadAnim > 0.15 && this.reloadAnim < 0.85);
    this.kick = damp(this.kick, 0, 13, dt); this.aim = vm.canAim && this.keys.aim && this.reloading <= 0 && !this.sprinting ? Math.min(1, this.aim + dt * 9) : Math.max(0, this.aim - dt * 9);
    this.raise = Math.min(1, this.raise + dt * 3.2); if (this.reloadAnim > 0) { this.reloadAnim += dt / this.reloadTotal; if (this.reloadAnim >= 1) this.reloadAnim = 0; } if (this.swing < 1) this.swing = Math.min(1, this.swing + dt / SWING_TIME);
    this.swayX = damp(this.swayX, clamp(-(this.lookX || 0) * 0.0035, -0.04, 0.04), 10, dt); this.swayY = damp(this.swayY, clamp((this.lookY || 0) * 0.0035, -0.04, 0.04), 10, dt); this.lookX = this.lookY = 0;
    const moving = this.grounded && this.vel.length() > 0.5; if (moving) this.bobT += dt * (this.sprinting ? 12 : 8); const bob = moving ? (1 - this.aim * 0.85) * (this.sprinting ? 1.6 : 1) : 0;
    const p = vm.hip.clone().lerp(vm.ads, this.aim); p.x += this.swayX * (1 - this.aim * 0.7) + Math.sin(this.bobT) * 0.006 * bob; p.y += this.swayY * (1 - this.aim * 0.7) - Math.abs(Math.cos(this.bobT)) * 0.008 * bob; p.z += this.kick * 0.045;
    const e = vm.rot.clone().lerp(vm.adsRot, this.aim); e.x += this.kick * 0.08 + this.swayY * 1.2; e.y += this.swayX * 1.2;
    const ra = 1 - this.raise, rs = ra * ra * (3 - 2 * ra); p.x += 0.02 * rs; p.y -= 0.22 * rs; p.z += 0.06 * rs; e.x -= 0.61 * rs; e.z += 0.2 * rs;
    if (this.reloadAnim > 0) { const s = Math.sin(this.reloadAnim * Math.PI); p.x -= 0.03 * s; p.y -= 0.13 * s; p.z += 0.03 * s; e.x -= 0.49 * s; e.y += 0.17 * s; e.z += 0.66 * s; }
    let swQ = null;
    if (this.swing < 1) { const q = swingPose(this.swing, this.swingDir); p.x += q[0]; p.y += q[1]; p.z += q[2]; e.z += q[6]; swQ = _qs.setFromEuler(_es.set(q[4], q[5], q[3], 'YXZ')); }
    if (this.sprinting && this.aim < 0.1) { p.x += 0.03; p.y -= 0.05; e.x -= 0.2; e.y += 0.38; }
    vm.g.position.copy(p); vm.g.rotation.set(e.x, e.y, e.z); if (swQ) vm.g.quaternion.premultiply(swQ);
    this.updateTrail(vm, dt);
    // pump-action: the foregrip slides after the shot (with its own sound); bolt-action: the bolt handle is worked
    const since = g.time - this.lastShot;
    if (this.cur === 'shotgun') { const k = clamp((since - 0.22) / 0.34, 0, 1); vm.pump.position.z = Math.sin(k * Math.PI) * 0.1; if (this.pumpAt && g.time >= this.pumpAt) { this.pumpAt = 0; g.audio.play('pump', { vol: 0.7, jitter: false }); } }
    if (this.cur === 'sniper') { const k = clamp((since - 0.18) / 0.5, 0, 1); vm.bolt.position.z = Math.sin(k * Math.PI) * 0.07; vm.bolt.position.y = Math.sin(k * Math.PI) * 0.012; if (this.boltAt && g.time >= this.boltAt) { this.boltAt = 0; g.audio.play('bolt', { vol: 0.7, jitter: false }); } }
    // scoped weapons (assault rifle, sniper): no crosshair while aiming, only the red dot; the sniper also gets the scope overlay
    this.scoped = !!W.scoped && this.aim > 0.55; this.scopeAmt = this.cur === 'sniper' ? clamp((this.aim - 0.7) / 0.25, 0, 1) : 0;
    if (this.vm.ar.dotMesh) this.vm.ar.dotMesh.visible = !(this.cur === 'ar' && this.aim > 0.5);   // the HUD dot takes over, so there is only ever one
    vm.g.visible = !(this.cur === 'sniper' && this.scopeAmt > 0.5);
  }

  updateCamera(dt) {
    const cam = this.g.camera, g = this.g; const moving = this.grounded && this.vel.length() > 0.5; const bob = moving ? Math.sin(this.bobT * 0.5) * 0.02 * (this.keys.aim ? 0.25 : 1) : 0;
    this.shakeT = Math.max(0, this.shakeT - dt); const sk = this.shakeT > 0 ? this.shakeA * (this.shakeT / this.shakeD) : 0; const n = performance.now() * 0.04;
    cam.position.set(this.x + Math.cos(this.yaw) * bob, this.eyeY + Math.abs(bob) * 0.7 + Math.sin(n) * sk * 0.5, this.z - Math.sin(this.yaw) * bob);
    const side = (this.vel.x * Math.cos(this.yaw) - this.vel.y * Math.sin(this.yaw)) / 7.2; this.roll = damp(this.roll || 0, -side * 0.028 + (this.dying || 0), 8, dt);
    cam.rotation.set(this.pitch + Math.sin(n * 1.3) * sk * 0.12, this.yaw, this.roll + Math.sin(n * 0.9) * sk * 0.2, 'YXZ');
    const tf = this.keys.aim && this.vm[this.cur].canAim && this.reloading <= 0 ? (WEAPONS[this.cur].zoomFov || 56) : this.sprinting ? 88 : 78; cam.fov = damp(cam.fov, tf, 9, dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // flashlight follows with lag
    const d = new THREE.Vector3(); cam.getWorldDirection(d); this.lampDir = (this.lampDir || d.clone()).lerp(d, 1 - Math.exp(-16 * dt)).normalize();
    this.lamp.position.copy(cam.position).addScaledVector(d, 0.1); this.lampTarget.position.copy(cam.position).addScaledVector(this.lampDir, 10);
    // The light is never switched with .visible (that changes the number of lights in the scene and every material in the game has to be recompiled: a visible hitch each time
    // you toggled it or the sun came up). It is simply set to zero brightness instead.
    const lit = this.lampOn && (g.dayAmt < 0.55 || g.underground);
    if (lit) {
      // How bright the beam is: what matters is how bright the surfaces INSIDE the cone get, not just the one under the centre of the beam. A wall one metre away at the edge of the
      // beam would otherwise be blown out whenever the middle of it lands on something far away (a doorway, a long street). So several rays are cast across the cone (a centre ray
      // and a ring of six) and the nearest hit sets the brightness; a zombie inside the cone counts as a surface too.
      // (spot light with decay 1: lit surface brightness E = intensity / distance, so we pick the E we want at the nearest surface and derive the intensity from it)
      this.lampT -= dt; if (this.lampT <= 0) {
        this.lampT = 0.04; const o = cam.position, ld = this.lampDir, w = g.world;
        const dc = w.rayFirst(o.x, o.y, o.z, ld.x, ld.y, ld.z, 40); let dn = dc;
        const ring = this._ring || (this._ring = { u: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3() });
        ring.u.set(Math.abs(ld.y) > 0.95 ? 1 : 0, Math.abs(ld.y) > 0.95 ? 0 : 1, 0).cross(ld).normalize(); ring.v.copy(ld).cross(ring.u).normalize();
        const ca = Math.cos(0.21), sa = Math.sin(0.21);
        for (let k = 0; k < 6; k++) {
          const th = k * Math.PI / 3 + 0.3, cx = Math.cos(th) * sa, cy = Math.sin(th) * sa; ring.r.set(ld.x * ca + ring.u.x * cx + ring.v.x * cy, ld.y * ca + ring.u.y * cx + ring.v.y * cy, ld.z * ca + ring.u.z * cx + ring.v.z * cy);
          dn = Math.min(dn, w.rayFirst(o.x, o.y, o.z, ring.r.x, ring.r.y, ring.r.z, 40) * 1.25);   // (a surface seen at an angle is lit less, so its distance counts for a bit more)
        }
        for (const z of g.zombies.list) { if (!z.alive) continue; const vx = z.p.x - o.x, vy = z.p.y + 1 * z.sc - o.y, vz = z.p.z - o.z, l = Math.hypot(vx, vy, vz); if (l > dn + 2 || l < 0.05) continue; const cosA = (vx * ld.x + vy * ld.y + vz * ld.z) / l; if (cosA > 0.86) dn = Math.min(dn, Math.max(0.3, l - 0.35 * z.sc)); }
        this.lampDist = dc; this.lampNear = dn;
      }
      const EMAX = 4.2 * (g.diff ? g.diff.flash : 1), near = clamp(this.lampNear === undefined ? 20 : this.lampNear, 0.25, 40), far = clamp(this.lampDist, 0.25, 40);
      const want = clamp(Math.min(Math.max(EMAX * near, 0.55 * far), 2.4 * EMAX * near), 0.9, 190);
      this.lampI = want < this.lampI ? want : damp(this.lampI, want, 9, dt); this.lamp.intensity = this.lampI;   // dims at once, brightens gently
    } else { this.lampI = damp(this.lampI, 0, 30, dt); this.lamp.intensity = this.lampI < 0.02 ? 0 : this.lampI; }
    g.audio.setListener(cam); this.vmCam.fov = 62; this.vmCam.aspect = cam.aspect; this.vmCam.updateProjectionMatrix();
  }
  shake(dur, amt) { if (amt * 0 + amt >= this.shakeA * (this.shakeT / (this.shakeD || 1)) || this.shakeT <= 0) { this.shakeT = this.shakeD = dur; this.shakeA = amt; } }

  /** climb a manhole ladder: walk to the foot of it, go up / down rung by rung (the camera steps with every rung), come out at the other end */
  isHeld(action) { return this.binds.codes(action).some((c) => this.keys[c]); }
  startLadder(m, dir) {
    if (dir !== 'down' && this.g.onSewerAlert) this.g.onSewerAlert();   // (going up the ladder wakes the sewer zombies)
    const down = dir === 'down', sMax = down || m.open ? 1 : (-1.78 - SY) / (0 - SY);   // going up with the cover shut: you stop just under it and have to push it open (hold E)
    this.ladder = { m, down, stage: 'walk', t: 0, s: down ? 1 : 0, sMax, x0: this.x, z0: this.z, y0: this.y, rung: -1 }; this.vel.set(0, 0); this.vy = 0; this.grounded = false; this.stance = 0; this.faceTarget = null; this.pushing = false;
    this.g.audio.play('clank', { vol: 0.5, jitter: true });
  }
  ladderUpdate(dt) {
    const L = this.ladder, m = L.m, g = this.g, w = g.world, sm = (a) => a * a * (3 - 2 * a), ox = m.x, oz = m.z + 0.12;   // (the ladder is on the north wall of the shaft: you face north, yaw 0)
    let prompt = '', done = false; const RATE = 1 / 3;
    if (L.stage === 'walk') { L.t += dt; const a = clamp(L.t / 0.7, 0, 1); this.x = L.x0 + (ox - L.x0) * sm(a); this.z = L.z0 + (oz - L.z0) * sm(a); if (a >= 1) L.stage = 'climb'; }
    else {
      this.x = ox; this.z = oz;
      if (L.stage === 'climb') {
        if (L.down) { L.s -= RATE * dt; if (L.s <= 0) { L.s = 0; done = true; } }
        else if (L.s < L.sMax) L.s = Math.min(L.sMax, L.s + RATE * dt);
        else if (!m.open) L.stage = 'push';
        else if (L.s < 1) L.s = Math.min(1, L.s + RATE * dt); else done = true;
      }
      if (L.stage === 'push') {   // right under the cover: hold E to push it, the whole way
        if (m.open) L.stage = 'climb';
        else { if (this.isHeld('interact')) w.pushManhole(m, true); prompt = `HOLD [${this.binds.label('interact')}] TO PUSH THE COVER OPEN  ${Math.round(m.prog * 100)}%`; }
      }
    }
    const rungs = 17, q = L.s * rungs, whole = Math.floor(q), step = (whole + sm(clamp((q - whole) * 1.5, 0, 1))) / rungs;   // hand over hand: one step per rung
    if (L.stage !== 'walk') this.y = SY + (0 - SY) * Math.min(1, step); else this.y = L.y0;
    if (L.stage === 'climb' && whole !== L.rung) { L.rung = whole; g.audio.play('clank', { vol: 0.22, jitter: true, rate: 1.6 }); g.shake(0.1, 0.012); }
    this.eye = EYE[0]; this.eyeY = this.y + this.eye + (L.stage === 'climb' ? Math.sin(q * Math.PI) * 0.03 : 0);
    let dy = 0 - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * (1 - Math.exp(-6 * dt)); this.pitch += ((L.stage === 'push' ? 1.25 : L.down ? -0.05 : 0.12) - this.pitch) * (1 - Math.exp(-5 * dt));
    this.floor = this.y < -0.9 ? -1 : 0; this.moving = false; this.sprinting = false; g.setUnderground(this.y < -2);   // (until you are nearly out you are still down in the sewer as far as the zombies are concerned)
    if (prompt !== this.lastPrompt) { this.lastPrompt = prompt; g.hud.prompt(prompt); }
    if (done) {
      this.ladder = null; this.vy = 0;
      if (L.down) { this.y = SY; this.x = m.x; this.z = m.z + 0.85; } else { this.y = 0; this.x = m.x - 0.15; this.z = m.z + 1.05; }
      const pos = { x: this.x, z: this.z }; w.resolve(pos, 0.35, this.y, 1.8); this.x = pos.x; this.z = pos.z; this.grounded = true; this.lastPrompt = null;
      g.audio.play('clank', { vol: 0.35, jitter: true, rate: 0.8 }); if (L.down && g.onEnterSewer) g.onEnterSewer(); if (!L.down && g.onLeaveSewer) g.onLeaveSewer(m);
    }
  }
  updateInteract(dt) {
    this.interact = this.g.paused || this.g.over ? null : this.findInteractable(); const p = this.promptFor(this.interact); if (p !== this.lastPrompt) { this.lastPrompt = p; this.g.hud.prompt(p); }
  }
  updateLight(dt) {
    this.lightT -= dt; if (this.lightT > 0) return; this.lightT = 0.25; let s = 0.06; const px = this.x, py = this.y + 1, pz = this.z;
    for (const l of this.g.world.lamps) { if (!l.on || l.f < 0.05) continue; const d = Math.hypot(l.x - px, l.y - py, l.z - pz); if (d > l.range) continue; const f = 1 - d / l.range; s += Math.min(1, l.power) * l.f * f * f; }
    if (this.lampOn) s += 0.55; this.light = clamp(s + this.g.dayAmt, 0, 1);
  }
  reset(x, y, z, yaw) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = 0; this.ladder = null; this.frozenT = 0; this.netT = 0; this.poisonT = 0; this.poisonTick = 0; this.faceTarget = null; this.vel.set(0, 0); this.vy = 0; this.stamina = 100; this.stance = 0; this.sliding = 0; this.dying = 0; this.roll = 0; this.reloading = 0; this.raise = 0; this.eye = 1.62; this.lampDir = null; this.recoilDebt = 0; this.bloom = 0;
    this.nextFire = 0; this.nextGren = 0; this.lastShot = -9; this.pendingMelee = null; this.clicked = false; this.emptyClick = false; this.jumpQ = 0; this.standReq = false; this.ctrlHeld = false; this.ctrlConsumed = false; this.ctrlT = 0; this.reloadAnim = 0; this.swing = 1; this.sprintLock = false; this.staminaCd = 0; this.lampI = 20; this.grenades = clamp(Math.max(this.grenades, 2), 0, GRENADE_MAX); }
}
