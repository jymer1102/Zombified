// Zombies: procedural model, animation, AI (vision cone, hearing, stealth), flow-field navigation incl. stairs, death/gore.
import * as THREE from 'three';
import { rand, pick, clamp, lerp, smooth as smoothstep, TAU, DEG } from './util.js';
import { rayBox, FH } from './world.js';

const TIERS = {
  regular: { hp: 100, scale: 1.0, speed: 2.6, dmg: 12, reach: 1.9, tint: [1.0, 1.0, 1.0] },
  strong: { hp: 240, scale: 1.2, speed: 3.0, dmg: 22, reach: 2.0, tint: [0.82, 0.88, 0.82] },
  boss: { hp: 900, scale: 1.6, speed: 3.4, dmg: 38, reach: 2.5, tint: [0.78, 0.66, 0.68] },
};
// hit boxes in model space (facing +z), zone names match the weapon table
const HB = [
  { zone: 'torso', x0: -0.23, x1: 0.23, y0: 1.08, y1: 1.7, z0: -0.15, z1: 0.15 },
  { zone: 'torso', x0: -0.19, x1: 0.19, y0: 0.87, y1: 1.13, z0: -0.12, z1: 0.12 },
  { zone: 'arm', x0: -0.36, x1: -0.19, y0: 1.38, y1: 1.7, z0: -0.1, z1: 0.7 },
  { zone: 'arm', x0: 0.19, x1: 0.36, y0: 1.38, y1: 1.7, z0: -0.1, z1: 0.7 },
  { zone: 'leg', x0: -0.2, x1: -0.01, y0: 0, y1: 0.9, z0: -0.12, z1: 0.14 },
  { zone: 'leg', x0: 0.01, x1: 0.2, y0: 0, y1: 0.9, z0: -0.12, z1: 0.14 },
];
const HEAD = { x: 0, y: 1.84, z: 0, r: 0.15 };

let SHARED = null;
function shared(mats) {
  if (SHARED) return SHARED;
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cap = (r, len) => { const g = new THREE.CapsuleGeometry(r, len, 3, 8); g.translate(0, -len / 2 - r, 0); return g; };
  SHARED = {
    pelvis: box(0.34, 0.22, 0.2), torso: box(0.42, 0.58, 0.24), head: new THREE.SphereGeometry(1, 12, 10), neck: box(0.07, 0.1, 0.07),
    upperArm: cap(0.055, 0.2), foreArm: cap(0.045, 0.2), thigh: cap(0.075, 0.3), shin: cap(0.06, 0.3), foot: box(0.1, 0.06, 0.26), hand: new THREE.SphereGeometry(1, 8, 6), eye: new THREE.SphereGeometry(0.03, 6, 6), jaw: box(0.1, 0.03, 0.1),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xff3010 }), rubber: mats.rubber, cloth: mats.cloth, pants: mats.pantsMat, flesh: new THREE.MeshStandardMaterial({ color: 0x5a0a0c, roughness: 0.3 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xcfc6a8, roughness: 0.6 }), tooth: new THREE.MeshStandardMaterial({ color: 0xb8ab82, roughness: 0.5 }), hairMat: [0x15110d, 0x3a2a18, 0x6a6a68, 0x0a0a0a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })),
    spike: new THREE.MeshStandardMaterial({ color: 0x2a2220, roughness: 0.5, metalness: 0.3 }), rib: new THREE.BoxGeometry(0.2, 0.014, 0.012), spikeGeo: new THREE.ConeGeometry(0.045, 0.28, 6), brow: box(0.2, 0.03, 0.05), nose: box(0.03, 0.06, 0.04), tooth1: box(0.012, 0.022, 0.012), strip: box(0.07, 0.2, 0.012),
  };
  return SHARED;
}

export class Zombie {
  constructor(game) {
    this.g = game; const S = shared(game.zmats); this.S = S;
    this.group = new THREE.Group(); this.model = new THREE.Group(); this.group.add(this.model);
    this.skin = game.zmats.skin[0].clone(); this.shirtMeshes = []; this.pantMeshes = []; const M = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; (parent || this.model).add(m); return m; };
    const piv = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
    this.pelvis = piv(this.model, 0, 1.0, 0); this.pantMeshes.push(M(S.pelvis, S.pants, 0, 0, 0, this.pelvis));
    this.torso = piv(this.pelvis, 0, 0.1, 0); this.shirtMeshes.push(M(S.torso, S.cloth, 0, 0.29, 0, this.torso));
    this.head = piv(this.torso, 0, 0.62, 0); const hm = M(S.head, this.skin, 0, 0.12, 0, this.head); hm.scale.set(0.1, 0.125, 0.115); M(S.neck, this.skin, 0, 0, 0.02, this.head); this.jaw = M(S.jaw, S.flesh, 0, 0.03, 0.05, this.head);
    M(S.brow, this.skin, 0, 0.17, 0.085, this.head); M(S.nose, this.skin, 0, 0.115, 0.115, this.head);   // brow ridge + nose
    for (let i = 0; i < 5; i++) M(S.tooth1, S.tooth, -0.032 + i * 0.016, 0.052, 0.095 + (i % 2) * 0.004, this.head);   // teeth
    this.hair = M(S.head, S.hairMat[0], 0, 0.145, -0.012, this.head); this.hair.scale.set(0.108, 0.1, 0.118); this.hair.castShadow = false;
    this.eyes = piv(this.head, 0, 0, 0); for (const s of [-1, 1]) M(S.eye, S.eyeMat, 0.05 * s, 0.15, 0.095, this.eyes);
    this.arm = []; this.fore = []; this.thigh = []; this.shin = [];
    for (const s of [-1, 1]) {
      const ua = piv(this.torso, 0.27 * s, 0.52, 0); this.shirtMeshes.push(M(S.upperArm, S.cloth, 0, 0, 0, ua)); const fa = piv(ua, 0, -0.3, 0); M(S.foreArm, this.skin, 0, 0, 0, fa); const h = M(S.hand, this.skin, 0, -0.34, 0, fa); h.scale.set(0.035, 0.045, 0.03);
      this.arm.push(ua); this.fore.push(fa);
      const th = piv(this.pelvis, 0.1 * s, -0.08, 0); this.pantMeshes.push(M(S.thigh, S.pants, 0, 0, 0, th)); const sh = piv(th, 0, -0.45, 0); this.pantMeshes.push(M(S.shin, S.pants, 0, 0, 0, sh)); M(S.foot, S.rubber, 0, -0.46, 0.05, sh);
      this.thigh.push(th); this.shin.push(sh);
    }
    // exposed ribs through a torn shirt, ragged shirt strips, boss spikes
    this.ribs = new THREE.Group(); this.torso.add(this.ribs); M(S.torso, S.flesh, 0, 0.22, 0.012, this.ribs).scale.set(0.5, 0.45, 1);
    for (let i = 0; i < 4; i++) M(S.rib, S.bone, 0.0, 0.11 + i * 0.045, 0.128, this.ribs);
    this.ribs.position.set(0.07, 0, 0.0); this.strips = [];
    for (let i = 0; i < 4; i++) { const st = M(S.strip, S.cloth, -0.15 + i * 0.1, -0.1, 0.13, this.torso); st.rotation.x = 0.15 + (i % 2) * 0.12; this.strips.push(st); this.shirtMeshes.push(st); }
    this.spikes = new THREE.Group(); this.torso.add(this.spikes); for (let i = 0; i < 5; i++) { const sp = M(S.spikeGeo, S.spike, (i - 2) * 0.1, 0.55 - Math.abs(i - 2) * 0.03, -0.17, this.spikes); sp.rotation.x = -1.2 - (i % 2) * 0.2; sp.rotation.z = (i - 2) * 0.2; }
    for (const sx of [-1, 1]) { const sp = M(S.spikeGeo, S.spike, 0.3 * sx, 0.62, 0, this.spikes); sp.rotation.z = -sx * 1.1; sp.scale.set(1.4, 1.2, 1.4); }
    game.scene.add(this.group); this.group.visible = false; this.state = 'gone'; this.p = { x: 0, y: 0, z: 0 };
  }

  reset(tier, x, z) {
    const T = TIERS[tier]; this.tier = tier; this.T = T; this.hp = this.maxhp = T.hp; this.state = 'idle'; this.p.x = x; this.p.z = z; this.p.y = 0; this.floor = 0; this.climb = null;
    this.yaw = rand(0, TAU); this.speed = T.speed * rand(0.88, 1.18) * (1 + 0.04 * (this.g.level - 1)); this.dmg = T.dmg; this.reach = T.reach;
    const sc = T.scale; this.model.scale.set(tier === 'strong' ? 1.32 : sc, tier === 'strong' ? 1.2 : sc, tier === 'strong' ? 1.25 : sc); this.sc = sc;
    const k = rand(0, 1); this.skin.color.setRGB(T.tint[0] * (0.8 + 0.3 * k), T.tint[1] * (0.85 + 0.2 * k), T.tint[2] * (0.8 + 0.3 * k));
    this.model.rotation.set(0, 0, 0); this.model.position.set(0, 0, 0); this.head.visible = true; this.model.visible = true; this.eyes.visible = true;
    // random look: skin tone, shirt, jeans, hair, wounds. Everything is a shared material so this is free.
    const gm = this.g.zmats, sk = Math.floor(rand(0, gm.skin.length)), sh = Math.floor(rand(0, gm.shirts.length)), pa = Math.floor(rand(0, gm.pants.length));
    if (this.skin.map !== gm.skin[sk].map) { this.skin.map = gm.skin[sk].map; this.skin.bumpMap = gm.skin[sk].bump; }
    for (const m of this.shirtMeshes) m.material = gm.shirts[sh]; for (const m of this.pantMeshes) m.material = gm.pants[pa];
    this.hair.visible = tier !== 'boss' && Math.random() < 0.6; this.hair.material = this.S.hairMat[Math.floor(rand(0, 4))]; this.ribs.visible = Math.random() < 0.55 || tier === 'boss'; this.spikes.visible = tier === 'boss';
    for (const st of this.strips) st.visible = Math.random() < 0.7; this.jaw.position.y = 0.03 - (Math.random() < 0.3 ? 0.035 : 0);
    this.phase = rand(0, 10); this.walkT = 0; this.attackT = 0; this.flinch = 0; this.flinchSide = 1; this.flinchStun = 0; this.flinchImmune = 0;
    this.senseT = rand(0, 0.15); this.sensed = false; this.groanT = rand(2, 6); this.atkCd = 0.5; this.winding = false; this.windT = 0; this.lost = 0; this.invT = 0; this.last = { x, z };
    this.emerge = 0; this.emergeT = 0; this.deadT = 0; this.fall = 0; this.fallDir = 1; this.bleedT = 0; this.wander = { x, z }; this.noiseT = 0; this.path = { x: 0, z: 0 };
    this.group.visible = true; this.syncTransform();
  }
  get alive() { return this.state !== 'dead' && this.state !== 'gone'; }
  syncTransform() { this.group.position.set(this.p.x, this.p.y, this.p.z); this.group.rotation.y = this.yaw; }

  // ---------- hit detection (ray in world space) ----------
  rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    if (this.state === 'gone') return null;
    const s = this.model.scale, c = Math.cos(-this.yaw), si = Math.sin(-this.yaw);
    let lx = ox - this.p.x, ly = oy - this.p.y, lz = oz - this.p.z; const rx = lx * c + lz * si, rz = -lx * si + lz * c, rdx = dx * c + dz * si, rdz = -dx * si + dz * c;
    const sx = 1 / s.x, sy = 1 / s.y, sz = 1 / s.z; const O = [rx * sx, ly * sy, rz * sz]; const Dv = [rdx * sx, dy * sy, rdz * sz]; const dl = Math.hypot(Dv[0], Dv[1], Dv[2]) || 1; const D = [Dv[0] / dl, Dv[1] / dl, Dv[2] / dl];
    let best = null, bz = '';
    for (const b of HB) { const h = rayBox(O[0], O[1], O[2], D[0], D[1], D[2], b); if (h && (best === null || h.t < best)) { best = h.t; bz = b.zone; } }
    if (this.head.visible) {   // head sphere
      const mx = O[0] - HEAD.x, my = O[1] - HEAD.y, mz = O[2] - HEAD.z, bq = mx * D[0] + my * D[1] + mz * D[2], cq = mx * mx + my * my + mz * mz - HEAD.r * HEAD.r, disc = bq * bq - cq;
      if (disc >= 0) { const t = -bq - Math.sqrt(disc); if (t >= 0 && (best === null || t < best)) { best = t; bz = 'head'; } }
    }
    if (best === null) return null; const tw = best / dl; if (tw > maxT) return null; return { t: tw, zone: bz };
  }

  applyHit(h) {
    if (!this.alive) return false;
    this.hp -= h.damage; const killed = this.hp <= 0; const g = this.g;
    if (!h.explosion) g.gore.hit(h.point, h.normal || { x: -h.dir.x, y: -h.dir.y, z: -h.dir.z }, h.dir, h.damage, h.zone, killed);
    g.hud.damageNumber(h.point, h.damage, h.zone === 'head');
    this.aggro();
    if (killed) this.die(h);
    else { this.flinch = 1; this.flinchSide = Math.sign(h.dir.x * Math.cos(this.yaw) - h.dir.z * Math.sin(this.yaw)) || 1; if (h.damage >= 20 && this.flinchImmune <= 0 && !(this.tier === 'boss' && h.damage < 60) && this.state !== 'attack' && this.state !== 'emerge') { this.state = 'flinch'; this.flinchStun = 0.32; this.flinchImmune = 1.2; } }
    return killed;
  }
  aggro() { if (!this.alive || this.state === 'emerge') return; if (this.state !== 'attack' && this.state !== 'flinch') this.state = 'chase'; this.lost = 0; }
  alert(x, z) { if (this.state === 'idle' || this.state === 'patrol' || this.state === 'investigate') { this.state = 'investigate'; this.wander.x = x; this.wander.z = z; this.noiseT = 0; } }

  die(h) {
    const g = this.g; this.sinkFlag = this.state === 'emerge'; this.state = 'dead'; this.deadT = 0; this.climb = null; this.eyes.visible = false; this.winding = false;
    const head = h.zone === 'head' && !h.explosion; g.onKill(this, head);
    g.audio.play('zdeath', { vol: 0.9, pos: { x: this.p.x, y: 1.2, z: this.p.z }, rate: this.tier === 'boss' ? 0.7 : 1 });
    const fwd = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; const dot = h.dir.x * fwd.x + h.dir.z * fwd.z; this.fallDir = dot < 0 ? -1 : 1; this.fallRoll = rand(-0.4, 0.4);
    this.gibbed = h.explosion && h.damage >= this.maxhp * 0.65 && this.tier !== 'boss';
    if (this.gibbed) { const c = { x: this.p.x, y: this.p.y + 1.1, z: this.p.z }; g.gore.gibs(c, { x: h.dir.x * 7, y: 3, z: h.dir.z * 7 }, 14, 1.4); this.model.visible = false; this.deadT = 99; return; }
    this.poolT = 1.0;
    if (head && h.damage >= 45 && this.tier !== 'boss') { this.head.visible = false; g.gore.fountain(this.head, 2.4); const wp = new THREE.Vector3(); this.head.getWorldPosition(wp); g.gore.gibs(wp, { x: h.dir.x * 4, y: 2, z: h.dir.z * 4 }, 5, 0.55); }
    this.shove = { x: h.dir.x * Math.min(h.force || 3, 8) * 0.6, z: h.dir.z * Math.min(h.force || 3, 8) * 0.6 };
  }

  // ---------- senses ----------
  senses() {
    const g = this.g, P = g.player; const ex = this.p.x, ey = this.p.y + 1.6, ez = this.p.z; const dx = P.x - ex, dz = P.z - ez, dist = Math.hypot(dx, dz);
    if (Math.abs(P.y - this.p.y) > 4.5 && dist < 6) { /* different floor but close: still hears you */ }
    let hear = 8; if (P.sprinting) hear = 17; else if (P.stance > 0) hear = 2.5; else if (!P.moving) hear = 2.5; if (P.lampOn) hear += 3;
    if (dist <= hear) return true;
    let sight = 24; if (P.stance > 0) sight = lerp(4, 10, clamp(P.light, 0, 1));
    if (dist > sight) return false;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); const ang = Math.acos(clamp((dx * fx + dz * fz) / (dist || 1), -1, 1)); if (ang > 60 * DEG) return false;
    return g.world.los(ex, ey, ez, P.x, P.eyeY, P.z);
  }

  // ---------- movement ----------
  steer(tx, tz, speed, dt, useNav) {
    let dx = tx - this.p.x, dz = tz - this.p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; const out = this.path;
    if (useNav) { const dist = useNav; if (this.g.world.nav.dir(dist, this.p.x, this.p.z, out)) { dx = out.x; dz = out.z; } }
    this.moveDir(dx, dz, speed, dt);
  }
  moveDir(dx, dz, speed, dt) {
    const want = Math.atan2(dx, dz); let da = want - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); this.yaw += clamp(da, -6 * dt, 6 * dt);
    const f = clamp(1 - Math.abs(da) / 2, 0.2, 1); this.p.x += dx * speed * f * dt; this.p.z += dz * speed * f * dt; this.walkT = speed * f;
  }
  faceTo(x, z, dt) { const want = Math.atan2(x - this.p.x, z - this.p.z); let da = want - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); this.yaw += clamp(da, -8 * dt, 8 * dt); }

  // ---------- update ----------
  update(dt) {
    if (this.state === 'gone') return; const g = this.g, P = g.player;
    this.flinchImmune -= dt; this.last.x = this.p.x; this.last.z = this.p.z; this.walkT = 0;
    if (this.state === 'dead') return this.updateDead(dt);
    if (this.state === 'emerge') { this.updateEmerge(dt); return; }
    if (g.over) { this.animate(dt); return; }
    this.atkCd -= dt; this.senseT -= dt; this.groanT -= dt;
    if (this.senseT <= 0) { this.senseT = 0.14; this.sensed = this.senses(); if (this.sensed) { this.lk = this.lk || {}; this.lk.x = P.x; this.lk.z = P.z; } }
    if (this.groanT <= 0 && ['chase', 'patrol', 'investigate'].includes(this.state)) { this.groanT = rand(4, 9); g.audio.play('groan', { vol: 0.9, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: this.tier === 'boss' ? 0.65 : rand(0.85, 1.15) }); }

    if (this.climb) this.updateClimb(dt);
    else switch (this.state) {
      case 'idle': if (this.sensed) this.state = 'chase'; else if (Math.random() < 0.4 * dt) { this.pickWander(); this.state = 'patrol'; } break;
      case 'patrol': if (this.sensed) { this.state = 'chase'; break; } this.steer(this.wander.x, this.wander.z, 0.9, dt, null); if (Math.hypot(this.wander.x - this.p.x, this.wander.z - this.p.z) < 1) this.state = 'idle'; break;
      case 'investigate': if (this.sensed) { this.state = 'chase'; break; }
        if (Math.hypot(this.wander.x - this.p.x, this.wander.z - this.p.z) > 1.6) this.chaseTo(this.wander.x, this.wander.z, this.speed * 0.75, dt, false);
        else { this.noiseT += dt; this.yaw += 0.7 * dt; if (this.noiseT > 3.5) { this.pickWander(); this.state = 'patrol'; } } break;
      case 'chase': this.updateChase(dt); break;
      case 'attack': this.updateAttack(dt); break;
      case 'flinch': this.flinchStun -= dt; if (this.flinchStun <= 0) this.state = 'chase'; break;
    }
    // collisions, separation, floor
    const r = 0.38 * this.sc; if (!this.climb) { g.world.resolve(this.p, r, this.p.y, 1.9 * this.sc); }
    this.p.x = clamp(this.p.x, -47, 47); this.p.z = clamp(this.p.z, -47, 47);
    this.bleedT -= dt; if (this.hp < this.maxhp * 0.55 && this.walkT > 0.3 && this.bleedT <= 0) { this.bleedT = rand(0.6, 1.1); g.gore.splat({ x: this.p.x, y: this.p.y, z: this.p.z }, { x: 0, y: 1, z: 0 }, rand(0.15, 0.35), true); }
    this.animate(dt); this.syncTransform();
  }
  pickWander() { const a = rand(0, TAU), d = rand(3, 12); this.wander.x = clamp(this.p.x + Math.cos(a) * d, -45, 45); this.wander.z = clamp(this.p.z + Math.sin(a) * d, -45, 45); }

  // chase target considering floors and stairs
  chaseTo(tx, tz, speed, dt, isPlayer) {
    const g = this.g, P = g.player, w = g.world;
    if (isPlayer && this.floor !== P.floor) {
      if (this.floor === 0) { const s = P.stairs; if (s) { this.goStairs(s, true, speed, dt); return; } }
      else { const s = this.stairRef; if (s) { this.goStairs(s, false, speed, dt); return; } }
    }
    const near = Math.hypot(tx - this.p.x, tz - this.p.z);
    if (near < 14 && w.los(this.p.x, this.p.y + 1, this.p.z, tx, this.p.y + 1, tz)) { this.steer(tx, tz, speed, dt, null); return; }
    const dist = this.floor === 0 ? g.flow0 : g.flow1;
    if (isPlayer && dist) this.steer(tx, tz, speed, dt, dist); else this.steer(tx, tz, speed, dt, this.floor === 0 ? g.flow0 : null);
  }
  goStairs(s, up, speed, dt) {
    const px = up ? s.bx : s.tx, pz = up ? s.bz : s.tz; const d = Math.hypot(px - this.p.x, pz - this.p.z);
    if (d < 0.9) { this.climb = { s, up, t: 0 }; this.stairRef = s; return; }
    this.steer(px, pz, speed, dt, up ? s.dBottom : s.dTop);
  }
  updateClimb(dt) {
    const c = this.climb, s = c.s; c.t += dt * 1.5 * (this.speed / 2.6) / 4.7; const t = clamp(c.t, 0, 1), k = c.up ? t : 1 - t;
    this.p.x = lerp(s.x0 - 0.3, s.x1 + 0.5, k); this.p.z = s.z; this.p.y = lerp(0, FH, k);
    this.yaw = c.up ? Math.PI / 2 : -Math.PI / 2; this.walkT = this.speed * 0.6;
    if (c.t >= 1) { this.climb = null; this.floor = c.up ? 1 : 0; this.p.y = this.floor ? FH : 0; this.p.x = c.up ? s.x1 + 0.9 : s.x0 - 0.9; }
  }
  // ---------- climbing out of the ground ----------
  beginEmerge() {
    const g = this.g, big = this.tier === 'boss'; this.state = 'emerge'; this.emergeT = 0; this.emergeDur = big ? 4.4 : 2.7; this.emergeDepth = 2.4 * this.sc; this.p.y = -this.emergeDepth; this.floor = 0; this.puffT = 0; this.broke = false;
    this.eyes.visible = false; this.syncTransform();
    g.gore.emerge(this.p.x, this.p.z, big ? 2 : 1, false); g.audio.play('dig', { vol: big ? 1 : 0.85, pos: { x: this.p.x, y: 0.4, z: this.p.z }, rate: big ? 0.65 : rand(0.9, 1.15) });
    if (big) g.shake(1.6, 0.05);
  }
  updateEmerge(dt) {
    const g = this.g, big = this.tier === 'boss'; this.emergeT += dt; const k = clamp(this.emergeT / this.emergeDur, 0, 1);
    // phase 1 (0 - 25%): the ground heaves and a hand pokes out. phase 2: the ground breaks, the body drags itself up. phase 3: stands.
    const rise = smoothstep(0.22, 1, k), py = lerp(-this.emergeDepth, 0, rise); this.p.y = k >= 1 ? 0 : py;
    this.puffT -= dt; if (this.puffT <= 0 && k < 0.95) { this.puffT = big ? 0.16 : 0.22; g.gore.emergeDust(this.p.x + rand(-0.35, 0.35), this.p.z + rand(-0.35, 0.35), big ? 1.6 : 1); }
    if (!this.broke && k > 0.2) { this.broke = true; g.gore.emerge(this.p.x, this.p.z, big ? 2.4 : 1.4, true); g.audio.play('impact', { vol: 0.8, pos: { x: this.p.x, y: 0.2, z: this.p.z }, rate: 0.55 }); if (big) g.shake(1.2, 0.07); }
    if (k > 0.45) this.eyes.visible = true;
    this.walkT = 0; this.animate(dt);
    // reaching pose, blended out as the zombie gets to its feet
    const up = 1 - smoothstep(0.35, 0.95, k), wig = Math.sin(this.emergeT * 7) * 0.16;
    this.arm[0].rotation.set(-2.9 * up + this.arm[0].rotation.x * (1 - up) + wig * up, 0, -0.25 * up + this.arm[0].rotation.z * (1 - up)); this.arm[1].rotation.set(-2.6 * up + this.arm[1].rotation.x * (1 - up) - wig * up, 0, 0.3 * up + this.arm[1].rotation.z * (1 - up));
    this.torso.rotation.x = lerp(this.torso.rotation.x, 0.95, up * 0.9); this.torso.rotation.z += Math.sin(this.emergeT * 4) * 0.08 * up; this.head.rotation.x = lerp(this.head.rotation.x, -0.7, up * 0.8);
    for (let i = 0; i < 2; i++) { this.thigh[i].rotation.x = lerp(this.thigh[i].rotation.x, i ? -0.9 : -0.4, up); this.shin[i].rotation.x = lerp(this.shin[i].rotation.x, i ? 1.2 : 0.6, up); }
    if (k >= 1) { this.p.y = 0; this.state = 'chase'; this.lost = 0; this.lk = { x: g.player.x, z: g.player.z }; this.sensed = true; if (big) g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: 0.5 }); }
    this.syncTransform();
  }
  updateChase(dt) {
    const g = this.g, P = g.player; if (this.sensed) this.lost = 0; else this.lost += dt;
    const tx = this.sensed ? P.x : (this.lk ? this.lk.x : P.x), tz = this.sensed ? P.z : (this.lk ? this.lk.z : P.z);
    this.chaseTo(tx, tz, this.speed, dt, true);
    const d = Math.hypot(P.x - this.p.x, P.z - this.p.z);
    if (d <= this.reach && this.sensed && Math.abs(P.y - this.p.y) < 1.6) { this.state = 'attack'; this.winding = false; return; }
    if (this.lost > 6) { this.state = 'investigate'; this.wander.x = tx; this.wander.z = tz; this.noiseT = 0; }
  }
  updateAttack(dt) {
    const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt); const d = Math.hypot(P.x - this.p.x, P.z - this.p.z);
    if (this.winding) { this.windT -= dt; if (this.windT <= 0) { this.winding = false; if (d <= this.reach * 1.3 && Math.abs(P.y - this.p.y) < 1.8) g.hurtPlayer(this.dmg, this.p.x, this.p.z); } return; }
    if (d > this.reach * 1.25) { this.state = 'chase'; return; }
    if (this.atkCd <= 0) { this.atkCd = 1.5; this.winding = true; this.windT = 0.45; this.attackT = 0.9; g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 1.5, z: this.p.z } }); }
  }

  updateDead(dt) {
    this.deadT += dt; const g = this.g;
    if (this.sinkFlag) { this.p.y = Math.max(-2.6, this.p.y - 1.1 * dt); if (this.p.y <= -2.5) { this.state = 'gone'; this.group.visible = false; return; } }
    if (this.gibbed) { if (this.deadT > 0.4) { this.state = 'gone'; this.group.visible = false; } return; }
    this.fall = Math.min(1, this.fall + dt / 0.65); const k = this.fall, e = k * k; let a = (Math.PI / 2) * e; if (k >= 1) a = Math.PI / 2 + Math.sin(this.deadT * 18) * 0.03 * Math.exp(-(this.deadT - 0.65) * 5);
    this.model.rotation.x = this.fallDir * a; this.model.rotation.z = this.fallRoll * e; this.model.position.y = 0.16 * e;
    if (this.shove && this.fall < 1) { this.p.x += this.shove.x * dt * (1 - k); this.p.z += this.shove.z * dt * (1 - k); this.g.world.resolve(this.p, 0.4, 0, 1); }
    this.arm[0].rotation.x = lerp(this.arm[0].rotation.x, -2.3, dt * 6); this.arm[1].rotation.x = lerp(this.arm[1].rotation.x, -1.2, dt * 6); this.arm[0].rotation.z = -0.5; this.arm[1].rotation.z = 0.7;
    this.thigh[0].rotation.x = lerp(this.thigh[0].rotation.x, 0.3, dt * 5); this.thigh[1].rotation.x = lerp(this.thigh[1].rotation.x, -0.2, dt * 5);
    if (this.poolT !== undefined) { this.poolT -= dt; if (this.poolT <= 0) { this.poolT = undefined; g.gore.poolAt(this.p.x, this.p.z, this.tier === 'boss' ? 2.4 : 1.5); } }
    if (this.deadT > 20) { this.state = 'gone'; this.group.visible = false; }
    this.syncTransform();
  }

  animate(dt) {
    this.attackT = Math.max(0, this.attackT - dt); this.flinch = Math.max(0, this.flinch - dt * 3.2);
    const sp = this.walkT, stride = clamp(sp / 3.2, 0, 1); if (sp > 0.15) this.phase += (1.6 + sp * 1.7) * dt; this.idleT = (this.idleT || 0) + dt; const it = this.idleT;
    const sw = Math.sin(this.phase) * 0.66 * stride, k1 = Math.max(0, Math.sin(this.phase + 1.2)) * 0.87 * stride, k2 = Math.max(0, Math.sin(this.phase + 1.2 + Math.PI)) * 0.87 * stride;
    this.thigh[0].rotation.x = sw; this.shin[0].rotation.x = k1; this.thigh[1].rotation.x = -sw; this.shin[1].rotation.x = k2;
    const atk = this.attackT > 0 ? Math.sin((1 - this.attackT / 0.9) * Math.PI) : 0, sway = Math.sin(it * 1.7 + this.phase) * 0.12;
    const ap = -1.36 - 0.38 * atk + sway * 0.6;
    this.arm[0].rotation.set(ap + Math.sin(this.phase * 0.5) * 0.14 * stride, 0, -0.14 - atk * 0.17); this.arm[1].rotation.set(ap - Math.sin(this.phase * 0.5) * 0.14 * stride, 0, 0.14 + atk * 0.17);
    this.fore[0].rotation.x = -0.25 - 0.35 * atk; this.fore[1].rotation.x = -0.38 - 0.44 * atk;
    const lean = 0.16 + 0.17 * stride + 0.49 * atk - 0.52 * this.flinch;
    this.torso.rotation.set(lean, Math.sin(this.phase * 0.5) * 0.14 * stride, Math.sin(it * 0.8 + this.phase) * 0.05 + this.flinchSide * 0.24 * this.flinch);
    this.head.rotation.set(-lean * 0.5 + 0.1, Math.sin(it * 0.5 + this.phase) * 0.17, 0.2 + Math.sin(it * 0.9 + this.phase) * 0.1 + this.flinchSide * 0.4 * this.flinch);
    this.pelvis.position.y = 1.0 - Math.abs(Math.sin(this.phase)) * 0.035 * stride; this.pelvis.rotation.y = -Math.sin(this.phase * 0.5) * 0.1 * stride;
  }
}

export class ZombieManager {
  constructor(game) { this.g = game; this.list = []; this.spawnT = 2; this.boss = false; this.bossStarted = false; this.bossT = -1; for (let i = 0; i < game.quality.maxZombies; i++) this.list.push(new Zombie(game)); }
  get aliveCount() { let n = 0; for (const z of this.list) if (z.alive) n++; return n; }
  rayAll(ox, oy, oz, dx, dy, dz, maxT, out) {
    for (const z of this.list) { if (!z.alive) continue; const h = z.rayHit(ox, oy, oz, dx, dy, dz, maxT); if (h) out.push({ t: h.t, zombie: z, zone: h.zone }); }
  }
  noise(x, z, radius) { const r2 = radius * radius; for (const q of this.list) if (q.alive && (q.p.x - x) ** 2 + (q.p.z - z) ** 2 <= r2) q.alert(x, z); }
  update(dt) {
    const g = this.g; if (!g.over && !g.transition) this.spawner(dt);
    for (const z of this.list) z.update(dt);
    // simple separation
    for (let i = 0; i < this.list.length; i++) { const a = this.list[i]; if (!a.alive) continue; for (let j = i + 1; j < this.list.length; j++) { const b = this.list[j]; if (!b.alive || a.floor !== b.floor) continue; const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, d2 = dx * dx + dz * dz; if (d2 < 0.49 && d2 > 1e-6) { const d = Math.sqrt(d2), k = (0.7 - d) * 0.5 / d; a.p.x -= dx * k; a.p.z -= dz * k; b.p.x += dx * k; b.p.z += dz * k; } } }
  }
  reset() { for (const z of this.list) { z.state = 'gone'; z.group.visible = false; } this.boss = false; this.bossStarted = false; this.bossT = -1; this.spawnT = 2; }
  spawner(dt) {
    const g = this.g, lvl = g.level, maxAlive = Math.min(5 + lvl * 2, g.quality.maxAlive), alive = this.aliveCount;
    // level 5: the boss only comes once every other zombie has been killed, announced by a message and a far-off roar
    if (lvl >= 5 && this.bossStarted) {
      if (!this.boss) { this.bossT -= dt; if (this.bossT <= 0) { if (this.spawn('boss')) this.boss = true; else this.bossT = 0.5; } }
      return;
    }
    if (g.kills + alive >= g.killsNeeded) { if (lvl >= 5 && alive === 0) this.startBoss(); return; }
    if (alive >= maxAlive) return;
    this.spawnT -= dt; if (this.spawnT > 0) return; this.spawnT = lerp(3.2, 1.3, clamp((lvl - 1) / 4, 0, 1)) * rand(0.8, 1.2);
    this.spawn(lvl >= 3 && Math.random() < 0.28 ? 'strong' : 'regular');
  }
  startBoss() {
    const g = this.g; this.bossStarted = true; this.bossT = 5.2;
    g.hud.banner('The unforsaken is coming...', 5, '#9a0c0c', true); g.audio.play('roar', { vol: 0.85, jitter: false, rate: 0.95 }); g.shake(4, 0.03);
  }
  // pick a spot anywhere on the walkable map: not close to the player, and (unless it is far away) not in their line of sight
  spawn(tier) {
    const g = this.g, pts = g.world.spawn, P = g.player; if (!pts.length) return false; const z = this.list.find((q) => q.state === 'gone'); if (!z) return false;
    const minD = tier === 'boss' ? 26 : g.level >= 4 ? 12 : 15; let best = null, bs = -1;
    for (let t = 0; t < 18; t++) {
      const c = pick(pts), d = Math.hypot(c.x - P.x, c.z - P.z); if (d < minD) continue; let sc = Math.min(d, 55) * rand(0.6, 1);
      if (d < 30 && g.world.los(P.x, P.eyeY, P.z, c.x, 1.0, c.z)) sc *= 0.15;          // right in front of the player is allowed only if it is far
      if (tier === 'boss') sc = d;                                                       // boss: as far away as possible
      if (sc > bs) { bs = sc; best = c; }
    }
    if (!best) best = pick(pts);
    z.reset(tier, best.x, best.z); z.yaw = Math.atan2(P.x - best.x, P.z - best.z); z.beginEmerge(); return true;
  }
}
