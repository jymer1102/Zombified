// Player: input, movement (sprint/crouch/prone/slide/jump/stairs), weapons + first-person viewmodels, interaction.
import * as THREE from 'three';
import { clamp, lerp, damp, rand, DEG, TAU } from './util.js';
import { FH } from './world.js';
import { WEAPONS, randomCone } from './combat.js';

const EYE = [1.62, 1.0, 0.45], HEIGHT = [1.8, 1.15, 0.6];

export class Player {
  constructor(game) {
    this.g = game; const cam = game.camera;
    this.x = 0; this.y = 0; this.z = -44; this.vy = 0; this.yaw = 0; this.pitch = 0; this.eyeY = 1.62; this.eye = 1.62; this.floor = 0; this.stairs = null; this.grounded = true;
    this.stance = 0; this.sprinting = false; this.moving = false; this.sliding = 0; this.slideV = new THREE.Vector2(); this.vel = new THREE.Vector2(); this.stamina = 100; this.locked = false; this.ctrlT = 0; this.ctrlHeld = false;
    this.lampOn = true; this.light = 0.3; this.lightT = 0; this.sens = 2; this.keys = {}; this.mouseDown = false; this.recoilDebt = 0; this.lastShot = -9; this.bloom = 0; this.stepDist = 0; this.bobT = 0;
    this.owned = { knife: true, pistol: false, ar: false }; this.ammo = { pistol: { clip: 12, res: 60 }, ar: { clip: 30, res: 180 } }; this.grenades = 2; this.cur = 'knife'; this.prev = 'pistol';
    this.nextFire = 0; this.reloading = 0; this.reloadTotal = 1; this.shakeT = 0; this.shakeA = 0; this.meleeQ = 0; this.muzzleWorld = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.pendingMelee = null;
    this.kick = 0; this.aim = 0; this.raise = 0; this.reloadAnim = 0; this.swing = 1; this.swingDir = 1; this.swayX = 0; this.swayY = 0; this.interact = null; this.lastPrompt = '';
    // viewmodel scene
    this.vmScene = new THREE.Scene(); this.vmCam = new THREE.PerspectiveCamera(62, 1, 0.02, 10);
    this.vmScene.add(new THREE.HemisphereLight(0x8899bb, 0x221a14, 1.1)); const dl = new THREE.DirectionalLight(0xbfd0ff, 1.6); dl.position.set(0.4, 1, 0.6); this.vmScene.add(dl);
    this.vmLight = new THREE.PointLight(0xffb060, 0, 3, 1.5); this.vmScene.add(this.vmLight); this.vmLightT = 0;
    this.vm = {}; this.buildViewmodels();
    // flashlight
    this.lamp = new THREE.SpotLight(0xfff2da, 700, 38, 0.5, 0.55, 2); this.lamp.castShadow = game.quality.shadows; this.lamp.shadow.mapSize.set(512, 512); this.lamp.shadow.bias = -0.0004;
    this.lampTarget = new THREE.Object3D(); game.scene.add(this.lamp, this.lampTarget); this.lamp.target = this.lampTarget;
    this.muzzleLight = new THREE.PointLight(0xffb060, 0, 14, 1.8); game.scene.add(this.muzzleLight);
    // shells
    this.shells = []; const sg = new THREE.CylinderGeometry(0.006, 0.006, 0.04, 6), sm = new THREE.MeshStandardMaterial({ color: 0xc89030, metalness: 1, roughness: 0.35 });
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(sg, sm); m.visible = false; game.scene.add(m); this.shells.push({ m, v: new THREE.Vector3(), t: 0, snd: false }); }
    this.bind();
  }

  // ---------------- input ----------------
  bind() {
    const g = this.g;
    addEventListener('keydown', (e) => {
      if (!this.locked) return; if (e.code === 'Tab' || e.code.startsWith('Control') || e.code === 'Space') e.preventDefault(); if (e.repeat) return; this.keys[e.code] = true;
      switch (e.code) {
        case 'KeyR': this.equip('knife'); break; case 'KeyZ': this.equip(this.cur === 'pistol' ? 'ar' : 'pistol'); break;
        case 'Digit1': this.equip('knife'); break; case 'Digit2': this.equip('pistol'); break; case 'Digit3': this.equip('ar'); break;
        case 'KeyT': this.reload(); break; case 'KeyQ': this.throwGrenade(); break; case 'KeyF': this.lampOn = !this.lampOn; g.audio.play('click', { vol: 0.5, jitter: false }); break; case 'KeyE': this.doInteract(); break;
        case 'ControlLeft': case 'ControlRight': case 'KeyC': this.ctrlHeld = true; this.ctrlT = 0; if (this.sprinting && this.vel.length() > 5 && this.sliding <= 0) { this.sliding = 0.85; this.slideV.copy(this.vel).setLength(8.5); } break;
      }
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; if (e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'KeyC') this.ctrlHeld = false; });
    addEventListener('mousedown', (e) => { if (!this.locked) return; if (e.button === 0) { this.mouseDown = true; this.clicked = true; } if (e.button === 2) this.keys.aim = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDown = false; if (e.button === 2) this.keys.aim = false; });
    addEventListener('contextmenu', (e) => { if (this.locked) e.preventDefault(); });
    addEventListener('mousemove', (e) => { if (!this.locked) return; const s = 0.0011 * this.sens; this.yaw -= clamp(e.movementX, -120, 120) * s; this.pitch = clamp(this.pitch - clamp(e.movementY, -120, 120) * s, -1.48, 1.48); this.lookX = e.movementX; this.lookY = e.movementY; });
    addEventListener('wheel', (e) => { if (!this.locked) return; this.cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    addEventListener('blur', () => { this.keys = {}; this.mouseDown = false; });
  }

  // ---------------- viewmodels ----------------
  buildViewmodels() {
    const std = (c, m = 0.7, r = 0.4) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
    const metal = std(0x555a62, 0.9, 0.35), poly = std(0x0a0a0c, 0.1, 0.5), hand = std(0xc09a86, 0, 0.7), sleeve = std(0x2c3026, 0, 0.9), blade = std(0xcfd3d8, 1, 0.2), dot = new THREE.MeshBasicMaterial({ color: 0xff2010 });
    const part = (grp, w, h, d, x, y, z, mat, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, -z); m.rotation.x = -rx; grp.add(m); return m; };
    const arms = (grp, two, rh, lh) => { part(grp, 0.05, 0.075, 0.075, rh[0], rh[1], rh[2], hand); part(grp, 0.065, 0.065, 0.36, rh[0] + 0.025, rh[1] - 0.06, rh[2] - 0.2, sleeve, 0.2); if (two) { part(grp, 0.055, 0.06, 0.09, lh[0], lh[1], lh[2], hand); part(grp, 0.065, 0.065, 0.4, lh[0] - 0.05, lh[1] - 0.07, lh[2] - 0.24, sleeve, 0.2); } };
    const mk = (name, hip, ads, hipRot, aim) => { const g = new THREE.Group(); g.visible = false; this.vmScene.add(g); this.vm[name] = { g, hip: new THREE.Vector3(...hip), ads: new THREE.Vector3(...ads), rot: new THREE.Vector3(...hipRot), canAim: aim }; return g; };
    { const g = mk('pistol', [0.17, -0.17, -0.34], [0, -0.078, -0.27], [0, 0, 0], true);
      part(g, 0.034, 0.038, 0.18, 0, 0.045, 0.085, metal); part(g, 0.032, 0.026, 0.15, 0, 0.012, 0.07, poly); part(g, 0.03, 0.09, 0.042, 0, -0.035, 0.012, poly, 0.2); part(g, 0.01, 0.008, 0.045, 0, -0.004, 0.062, poly);
      part(g, 0.016, 0.008, 0.008, 0, 0.067, 0.012, poly); part(g, 0.004, 0.01, 0.006, 0, 0.067, 0.165, poly); arms(g, true, [0.003, -0.04, 0.012], [-0.012, -0.075, 0.02]);
      const mz = new THREE.Object3D(); mz.position.set(0, 0.045, -0.2); g.add(mz); this.vm.pistol.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.018, 0.058, -0.07); g.add(ej); this.vm.pistol.eject = ej; }
    { const g = mk('ar', [0.16, -0.2, -0.28], [0, -0.064, -0.2], [0, 0, 0], true);
      part(g, 0.048, 0.068, 0.32, 0, 0, 0.15, metal); part(g, 0.052, 0.058, 0.26, 0, -0.004, 0.44, poly); const bar = part(g, 0.02, 0.02, 0.32, 0, 0.004, 0.72, metal); part(g, 0.03, 0.03, 0.05, 0, 0.004, 0.88, poly); part(g, 0.04, 0.09, 0.22, 0, -0.02, -0.14, poly);
      part(g, 0.032, 0.16, 0.058, 0, -0.105, 0.19, metal, -0.2); part(g, 0.032, 0.09, 0.04, 0, -0.08, 0.055, poly, 0.3); part(g, 0.02, 0.012, 0.34, 0, 0.04, 0.2, metal); part(g, 0.032, 0.03, 0.055, 0, 0.062, 0.1, poly); part(g, 0.005, 0.005, 0.003, 0, 0.064, 0.073, dot); part(g, 0.006, 0.03, 0.008, 0, 0.03, 0.58, metal);
      arms(g, true, [0.004, -0.085, 0.05], [-0.004, -0.045, 0.43]); const mz = new THREE.Object3D(); mz.position.set(0, 0.004, -0.91); g.add(mz); this.vm.ar.muzzle = mz; const ej = new THREE.Object3D(); ej.position.set(0.028, 0.022, -0.2); g.add(ej); this.vm.ar.eject = ej; }
    { const g = mk('knife', [0.2, -0.2, -0.36], [0.2, -0.2, -0.36], [-0.44, -0.2, 0.17], false);
      part(g, 0.028, 0.03, 0.115, 0, 0, 0, poly); part(g, 0.012, 0.055, 0.012, 0, 0, 0.065, metal); part(g, 0.007, 0.036, 0.18, 0, 0, 0.16, blade); part(g, 0.006, 0.02, 0.04, 0, 0.006, 0.265, blade); arms(g, false, [0, -0.005, -0.01], null); }
  }

  // ---------------- weapons ----------------
  equip(name) { if (!this.owned[name] || this.cur === name) return; if (this.cur !== 'knife') this.prev = this.cur; this.cur = name; this.reloading = 0; this.raise = 0; this.reloadAnim = 0; this.g.audio.play('click', { vol: 0.25, rate: 1.4 }); }
  cycle(d) { const order = ['knife', 'pistol', 'ar'].filter((k) => this.owned[k]); const i = order.indexOf(this.cur); this.equip(order[(i + d + order.length) % order.length]); }
  unlock(name) { this.owned[name] = true; this.equip(name); }
  reload() {
    if (this.cur === 'knife' || this.reloading > 0) return; const W = WEAPONS[this.cur], a = this.ammo[this.cur]; if (a.clip >= W.clip || a.res <= 0) return;
    this.reloading = this.reloadTotal = W.reload; this.reloadAnim = 0.0001; this.g.audio.play('reload', { vol: 0.8, rate: 1.6 / W.reload * 0.7 + 0.3 });
  }
  throwGrenade() {
    if (this.grenades <= 0 || this.g.paused || this.g.over || this.nextGren > this.g.time) return; this.grenades--; this.nextGren = this.g.time + 1;
    const cam = this.g.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const p = cam.position.clone().addScaledVector(d, 0.5); const v = d.clone().multiplyScalar(16).add(new THREE.Vector3(this.vel.x * 0.5, 3.2, this.vel.y * 0.5));
    this.g.combat.throwGrenade(p, v); this.g.audio.play('knife', { vol: 0.6, rate: 0.8 }); this.g.zombies.noise(this.x, this.z, 12);
  }

  shoot(W) {
    const g = this.g, cam = g.camera, A = this.ammo[this.cur]; A.clip--;
    cam.getWorldDirection(this.fwd); const sp = (W.spread + this.bloom + W.moveSpread * clamp(this.vel.length() / 7.2, 0, 1) + (this.grounded ? 0 : 3)) * (this.stance ? 0.7 : 1) * (this.keys.aim ? 0.35 : 1);
    this.curSpread = sp; const dir = randomCone(this.fwd.x, this.fwd.y, this.fwd.z, sp, new THREE.Vector3());
    const vm = this.vm[this.cur]; vm.muzzle.getWorldPosition(this.muzzleWorld); this.muzzleWorld.applyMatrix4(cam.matrixWorld);
    const res = g.combat.fire(cam.position, dir, W);
    this.bloom = Math.min(W.bloomMax, this.bloom + W.bloom); const am = this.keys.aim ? 0.6 : 1;
    this.pitch = clamp(this.pitch + W.recoilP * am * rand(0.85, 1.15) * DEG, -1.48, 1.48); this.yaw += rand(-W.recoilY, W.recoilY) * am * DEG; this.recoilDebt += W.recoilP * am * DEG; this.lastShot = g.time;
    this.kick = Math.min(1.6, this.kick + W.kick); g.gore.muzzle(this.muzzleWorld, dir, W.muzzle * (this.keys.aim ? 0.6 : 1)); this.muzzleLight.position.copy(this.muzzleWorld); this.muzzleLight.intensity = W.light * 6; this.muzzleLightT = 0.05;
    this.vmLight.position.copy(vm.muzzle.getWorldPosition(new THREE.Vector3())); this.vmLight.intensity = 4; this.vmLightT = 0.05;
    this.ejectShell(vm); g.shake(W.shakeDur || 0.08, W.shake); g.zombies.noise(this.x, this.z, W.noise);
    g.audio.play(this.cur === 'ar' ? 'ar' : 'pistol', { vol: 1, rate: rand(0.94, 1.06), jitter: false });
    if (res.hit) { g.hud.hitmarker(res.killed); if (res.head) g.hud.popup(res.killed ? 'HEADSHOT KILL' : 'HEADSHOT', '#ff4030'); g.audio.play('hit', { vol: res.killed ? 0.7 : 0.45, rate: res.killed ? 0.8 : 1, jitter: false }); if (!res.killed) g.addScore(10); }
  }
  ejectShell(vm) {
    const s = this.shells.find((x) => x.t <= 0); if (!s) return; const p = new THREE.Vector3(); vm.eject.getWorldPosition(p); p.applyMatrix4(this.g.camera.matrixWorld);
    const q = this.g.camera.quaternion, r = new THREE.Vector3(1, 0, 0).applyQuaternion(q), u = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    s.m.position.copy(p); s.v.copy(r).multiplyScalar(rand(1.6, 2.8)).addScaledVector(u, rand(1.2, 2.2)).add(new THREE.Vector3(this.vel.x * 0.5, 0, this.vel.y * 0.5)); s.t = 4; s.snd = false; s.m.visible = true; s.m.rotation.set(rand(0, TAU), rand(0, TAU), 0);
  }
  melee(W) {
    const g = this.g; this.nextFire = g.time + 1 / W.rate; this.swing = 0; this.swingDir *= -1; g.audio.play('knife', { vol: 0.7, rate: rand(0.9, 1.15) }); this.pendingMelee = g.time + 0.12;
  }
  doMelee() {
    const g = this.g, W = WEAPONS.knife, cam = g.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const r = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion); let best = null;
    for (const off of [0, 0.25, -0.25]) { const o = cam.position.clone().addScaledVector(r, off); const out = []; g.zombies.rayAll(o.x, o.y, o.z, d.x, d.y, d.z, W.range + 0.3, out); for (const h of out) if (!best || h.t < best.t) { best = h; best.o = o; } }
    if (!best) return; const z = best.zombie, zm = best.zone === 'head' ? W.head : best.zone === 'arm' ? 0.7 : best.zone === 'leg' ? 0.75 : 1;
    const toZ = new THREE.Vector3(z.p.x - this.x, 0, z.p.z - this.z).normalize(), face = new THREE.Vector3(Math.sin(z.yaw), 0, Math.cos(z.yaw)); const back = face.dot(toZ) > 0.5 ? 2 : 1;
    const pt = { x: best.o.x + d.x * best.t, y: best.o.y + d.y * best.t, z: best.o.z + d.z * best.t };
    const killed = z.applyHit({ damage: W.damage * zm * back, point: pt, normal: { x: -d.x, y: -d.y, z: -d.z }, dir: { x: d.x, y: d.y, z: d.z }, zone: best.zone, force: 4, melee: true });
    g.hud.hitmarker(killed); g.shake(0.1, 0.04); g.audio.play('hit', { vol: 0.6, rate: 0.7, jitter: false }); if (!killed) g.addScore(10);
  }

  // ---------------- interaction ----------------
  findInteractable() {
    const cam = this.g.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const w = this.g.world; let best = null, bs = 0.86;
    const test = (x, y, z, range, obj) => { const vx = x - cam.position.x, vy = y - cam.position.y, vz = z - cam.position.z, l = Math.hypot(vx, vy, vz); if (l > range || l < 0.01) return; const dot = (vx * d.x + vy * d.y + vz * d.z) / l; if (dot > bs) { bs = dot; best = obj; } };
    for (const k of w.pickups) if (k.alive) test(k.x, k.mesh.position.y, k.z, 3, { kind: 'pickup', k });
    for (const s of w.signs) test(s.x, s.y, s.z + 0.5, 4, { kind: 'sign', s });
    return best;
  }
  promptFor(it) {
    if (!it) return ''; if (it.kind === 'pickup') return `[E]  PICK UP ${it.k.type === 'ar' ? 'RIFLE AMMO' : it.k.type === 'pistol' ? 'PISTOL AMMO' : 'GRENADES'} (+${it.k.amount})`;
    const s = it.s, owned = this.owned[s.weapon]; return owned ? `[E]  REFILL ${s.label} AMMO  ($${s.refill})` : `[E]  BUY ${s.label}  ($${s.cost})`;
  }
  doInteract() {
    const it = this.interact; if (!it) return; const g = this.g;
    if (it.kind === 'pickup') {
      const k = it.k; if (!k.alive) return; k.alive = false; k.mesh.visible = false;
      if (k.type === 'grenade') this.grenades = Math.min(5, this.grenades + k.amount); else this.ammo[k.type].res = Math.min(WEAPONS[k.type].reserveMax, this.ammo[k.type].res + k.amount);
      g.audio.play('pickup', { vol: 0.6, jitter: false }); return;
    }
    const s = it.s, owned = this.owned[s.weapon], cost = owned ? s.refill : s.cost;
    if (g.score < cost) { g.hud.popup('NOT ENOUGH POINTS', '#ff5030'); return; }
    g.addScore(-cost); if (!owned) this.unlock(s.weapon); else { const A = this.ammo[s.weapon]; A.clip = WEAPONS[s.weapon].clip; A.res = WEAPONS[s.weapon].reserveMax / 2 | 0; } g.audio.play('buy', { vol: 0.6, jitter: false });
  }

  // ---------------- per-frame ----------------
  update(dt) {
    const g = this.g, w = g.world, K = this.keys; const active = !g.paused && !g.over && this.locked;
    // stance
    if (this.ctrlHeld && active) { this.ctrlT += dt; this.stance = this.ctrlT > 0.8 && this.sliding <= 0 ? 2 : 1; } else if (this.stance > 0) { if (w.ceilingAt(this.x, this.z, 0.3, this.y + 1.0) > this.y + HEIGHT[0] + 0.02) this.stance = 0; }
    this.sliding = Math.max(0, this.sliding - dt);
    // movement
    let ix = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0), iz = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0); if (!active) { ix = iz = 0; }
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const wantSprint = K.ShiftLeft && iz > 0.1 && this.stance === 0 && !K.aim; if (this.sprintLock && this.stamina > 12) this.sprintLock = false;
    this.sprinting = wantSprint && !this.sprintLock && this.stamina > 0 && active; if (this.sprinting) { this.stamina -= 22 * dt; if (this.stamina <= 0) { this.stamina = 0; this.sprintLock = true; this.sprinting = false; } } else this.stamina = Math.min(100, this.stamina + 16 * dt);
    let speed = this.stance === 2 ? 1.0 : this.stance === 1 ? 2.0 : this.sprinting ? 7.2 : 4.2; if (K.aim) speed *= 0.7;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); const wx = (-sy * iz + cy * ix) * speed, wz = (-cy * iz - sy * ix) * speed;
    if (this.sliding > 0) { const k = this.sliding / 0.85; this.vel.set(this.slideV.x * k, this.slideV.y * k); } else { this.vel.x = damp(this.vel.x, wx, 14, dt); this.vel.y = damp(this.vel.y, wz, 14, dt); }
    this.moving = this.vel.length() > 0.5;
    this.x += this.vel.x * dt; this.z += this.vel.y * dt;
    const h = HEIGHT[this.sliding > 0 ? 1 : this.stance], pos = { x: this.x, z: this.z }; w.resolve(pos, 0.35, this.y, h); this.x = pos.x; this.z = pos.z; this.x = clamp(this.x, -47, 47); this.z = clamp(this.z, -47, 47);
    // vertical
    const ground = w.groundAt(this.x, this.z, 0.3, this.y);
    if (this.y <= ground + 0.02 && this.vy <= 0) { if (!this.grounded && this.vy < -9) { const imp = clamp((-this.vy - 9) / 11, 0, 1); g.shake(0.25, 0.05 + imp * 0.1); if (imp > 0.4) g.hurtPlayer(Math.round(imp * 25), this.x, this.z, true); } this.y = ground; this.vy = 0; this.grounded = true; if (K.Space && active && this.stance === 0) { this.vy = 6.9; this.grounded = false; K.Space = false; } }
    else { this.grounded = false; this.vy -= 22 * dt; this.y += this.vy * dt; const ce = w.ceilingAt(this.x, this.z, 0.3, this.y + 1.5); if (this.y + HEIGHT[0] > ce && this.vy > 0) { this.vy = 0; this.y = ce - HEIGHT[0] - 0.01; } if (this.y < ground) { this.y = ground; } }
    this.floor = this.y > FH - 1 ? 1 : 0; this.stairs = this.floor ? w.stairsAt(this.x, this.z) : null; if (this.floor && !this.stairs) this.stairs = this.lastStairs || null; else if (this.stairs) this.lastStairs = this.stairs;
    this.eye = damp(this.eye, g.over ? 0.3 : this.sliding > 0 ? 0.9 : EYE[this.stance], g.over ? 3 : 12, dt); this.eyeY = this.y + this.eye;
    // footsteps
    if (this.grounded && this.moving) { this.stepDist += this.vel.length() * dt; const iv = this.stance ? 1.3 : this.sprinting ? 2.8 : 1.9; if (this.stepDist > iv) { this.stepDist = 0; g.audio.play('step', { vol: this.stance ? 0.18 : this.sprinting ? 0.5 : 0.35, jitter: true }); } }
    // recoil recovery
    if (g.time - this.lastShot > 0.12 && this.recoilDebt > 0.0005) { const s = Math.min(this.recoilDebt, this.recoilDebt * 6 * dt + 0.0004); this.pitch -= s * 0.5; this.recoilDebt -= s; }
    this.bloom = Math.max(0, this.bloom - (WEAPONS[this.cur].bloomRec || 5) * dt);
    this.updateWeapons(dt, active); this.updateCamera(dt); this.updateInteract(dt); this.updateLight(dt);
    // shells
    for (const s of this.shells) { if (s.t <= 0) continue; s.t -= dt; s.v.y -= 14 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += 14 * dt; if (s.m.position.y < 0.01) { s.m.position.y = 0.01; if (!s.snd) { s.snd = true; g.audio.play('shell', { vol: 0.25, pos: s.m.position, rate: rand(0.9, 1.3), minGap: 0.04 }); } s.v.y *= -0.4; s.v.x *= 0.6; s.v.z *= 0.6; } if (s.t <= 0) s.m.visible = false; }
    if (this.muzzleLightT > 0) { this.muzzleLightT -= dt; if (this.muzzleLightT <= 0) this.muzzleLight.intensity = 0; }
    if (this.vmLightT > 0) { this.vmLightT -= dt; if (this.vmLightT <= 0) this.vmLight.intensity = 0; }
  }

  updateWeapons(dt, active) {
    const g = this.g, W = WEAPONS[this.cur]; const A = this.cur === 'knife' ? null : this.ammo[this.cur];
    if (this.reloading > 0) { this.reloading -= dt; if (this.reloading <= 0) { const fill = Math.min(W.clip - A.clip, A.res); A.clip += fill; A.res -= fill; } }
    if (this.pendingMelee && g.time >= this.pendingMelee) { this.pendingMelee = null; this.doMelee(); }
    const wants = W.auto ? this.mouseDown : this.clicked; this.clicked = false;
    if (active && wants && g.time >= this.nextFire && this.reloading <= 0 && !(this.sprinting && this.cur !== 'knife')) {
      if (W.melee) this.melee(W);
      else if (A.clip <= 0) { if (!this.emptyClick) { this.emptyClick = true; g.audio.play('click', { vol: 0.7 }); } this.nextFire = g.time + 0.2; if (A.res > 0) this.reload(); }
      else { this.emptyClick = false; this.nextFire = g.time + 1 / W.rate; this.shoot(W); }
    }
    if (!this.mouseDown) this.emptyClick = false;
    // viewmodel animation
    for (const k of Object.keys(this.vm)) this.vm[k].g.visible = k === this.cur;
    const vm = this.vm[this.cur]; this.kick = damp(this.kick, 0, 13, dt); this.aim = vm.canAim && this.keys.aim && this.reloading <= 0 && !this.sprinting ? Math.min(1, this.aim + dt * 9) : Math.max(0, this.aim - dt * 9);
    this.raise = Math.min(1, this.raise + dt * 3.2); if (this.reloadAnim > 0) { this.reloadAnim += dt / this.reloadTotal; if (this.reloadAnim >= 1) this.reloadAnim = 0; } if (this.swing < 1) this.swing = Math.min(1, this.swing + dt * 4.5);
    this.swayX = damp(this.swayX, clamp(-(this.lookX || 0) * 0.0035, -0.04, 0.04), 10, dt); this.swayY = damp(this.swayY, clamp((this.lookY || 0) * 0.0035, -0.04, 0.04), 10, dt); this.lookX = this.lookY = 0;
    const moving = this.grounded && this.vel.length() > 0.5; if (moving) this.bobT += dt * (this.sprinting ? 12 : 8); const bob = moving ? (1 - this.aim * 0.85) * (this.sprinting ? 1.6 : 1) : 0;
    const p = vm.hip.clone().lerp(vm.ads, this.aim); p.x += this.swayX * (1 - this.aim * 0.7) + Math.sin(this.bobT) * 0.006 * bob; p.y += this.swayY * (1 - this.aim * 0.7) - Math.abs(Math.cos(this.bobT)) * 0.008 * bob; p.z += this.kick * 0.045;
    const e = vm.rot.clone().multiplyScalar(1 - this.aim); e.x += this.kick * 0.08 + this.swayY * 1.2; e.y += this.swayX * 1.2;
    const ra = 1 - this.raise, rs = ra * ra * (3 - 2 * ra); p.x += 0.02 * rs; p.y -= 0.22 * rs; p.z += 0.06 * rs; e.x -= 0.61 * rs; e.z += 0.2 * rs;
    if (this.reloadAnim > 0) { const s = Math.sin(this.reloadAnim * Math.PI); p.x -= 0.03 * s; p.y -= 0.13 * s; p.z += 0.03 * s; e.x -= 0.49 * s; e.y += 0.17 * s; e.z += 0.66 * s; }
    if (this.swing < 1) { const s = Math.sin(this.swing * Math.PI); p.x += this.swingDir * 0.12 * (this.swing - 0.5) * -2; p.y += 0.02 * s; p.z -= 0.14 * s; e.x += 0.35 * s; e.y += this.swingDir * 1.2 * (this.swing - 0.5) * 2; e.z += this.swingDir * 0.87 * s; }
    if (this.sprinting && this.aim < 0.1) { p.x += 0.03; p.y -= 0.05; e.x -= 0.2; e.y += 0.38; }
    vm.g.position.copy(p); vm.g.rotation.set(e.x, e.y, e.z);
  }

  updateCamera(dt) {
    const cam = this.g.camera, g = this.g; const moving = this.grounded && this.vel.length() > 0.5; const bob = moving ? Math.sin(this.bobT * 0.5) * 0.02 * (this.keys.aim ? 0.25 : 1) : 0;
    this.shakeT = Math.max(0, this.shakeT - dt); const sk = this.shakeT > 0 ? this.shakeA * (this.shakeT / this.shakeD) : 0; const n = performance.now() * 0.04;
    cam.position.set(this.x + Math.cos(this.yaw) * bob, this.eyeY + Math.abs(bob) * 0.7 + Math.sin(n) * sk * 0.5, this.z - Math.sin(this.yaw) * bob);
    const side = (this.vel.x * Math.cos(this.yaw) - this.vel.y * Math.sin(this.yaw)) / 7.2; this.roll = damp(this.roll || 0, -side * 0.028 + (this.dying || 0), 8, dt);
    cam.rotation.set(this.pitch + Math.sin(n * 1.3) * sk * 0.12, this.yaw, this.roll + Math.sin(n * 0.9) * sk * 0.2, 'YXZ');
    const tf = this.keys.aim && this.vm[this.cur].canAim ? 56 : this.sprinting ? 88 : 78; cam.fov = damp(cam.fov, tf, 9, dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // flashlight follows with lag
    const d = new THREE.Vector3(); cam.getWorldDirection(d); this.lampDir = (this.lampDir || d.clone()).lerp(d, 1 - Math.exp(-16 * dt)).normalize();
    this.lamp.position.copy(cam.position).addScaledVector(d, 0.1); this.lampTarget.position.copy(cam.position).addScaledVector(this.lampDir, 10); this.lamp.visible = this.lampOn;
    g.audio.setListener(cam); this.vmCam.fov = 62; this.vmCam.aspect = cam.aspect; this.vmCam.updateProjectionMatrix();
  }
  shake(dur, amt) { if (amt * 0 + amt >= this.shakeA * (this.shakeT / (this.shakeD || 1)) || this.shakeT <= 0) { this.shakeT = this.shakeD = dur; this.shakeA = amt; } }

  updateInteract(dt) {
    this.interact = this.g.paused || this.g.over ? null : this.findInteractable(); const p = this.promptFor(this.interact); if (p !== this.lastPrompt) { this.lastPrompt = p; this.g.hud.prompt(p); }
  }
  updateLight(dt) {
    this.lightT -= dt; if (this.lightT > 0) return; this.lightT = 0.25; let s = 0.06; const px = this.x, py = this.y + 1, pz = this.z;
    for (const l of this.g.world.lamps) { if (!l.on || l.f < 0.05) continue; const d = Math.hypot(l.x - px, l.y - py, l.z - pz); if (d > l.range) continue; const f = 1 - d / l.range; s += Math.min(1, l.power) * l.f * f * f; }
    if (this.lampOn) s += 0.55; this.light = clamp(s, 0, 1);
  }
  reset(x, y, z, yaw) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = 0; this.vel.set(0, 0); this.vy = 0; this.stamina = 100; this.stance = 0; this.sliding = 0; this.dying = 0; this.roll = 0; this.reloading = 0; this.raise = 0; this.eye = 1.62; this.lampDir = null; this.recoilDebt = 0; this.bloom = 0; this.grenades = Math.max(this.grenades, 2); }
}
