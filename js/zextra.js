// Extra zombie behaviour, added to the Zombie / ZombieManager classes (see the end of zombies.js):
//   * the CRAWLER: eight limbs, low to the ground, a little faster (the pose; the extra legs are built in zcostume.js)
//   * the SEWER zombie: lives under the street, climbs the ladders and comes out of the manholes, follows you down again
//   * boss special attacks: Butcher (cleaver), Warden (net), Gravedigger (tunnels and pops up behind you), Reaper (death cloud)
//   * small bosses crawl through a door and hunt you inside a building
//   * the riot shield is held out in front with the left hand on its handle
import * as THREE from 'three';
import { rand, clamp, lerp, TAU } from './util.js';
import { BOSS_SPECIAL } from './config.js';
import { SY } from './sewer.js';

const U = new THREE.Vector3(0, 1, 0);
const NRM = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];   // outward normal of each wall of a building (the door side index)
const sm = (a) => a * a * (3 - 2 * a);

export function installZombieExtras(Zombie, ZombieManager) {
  const Z = Zombie.prototype, old = { chaseTo: Z.chaseTo, senses: Z.senses, animate: Z.animate, rayHit: Z.rayHit, pickWander: Z.pickWander, unjam: Z.unjam, update: Z.update };

  Object.assign(Z, {
    initExtra() {
      this.crawling = false; this.crawlK = 0; this.hunkB = null; this.doorDist = null; this.doorT = 0; this.doorB = -1; this.resident = false;
      this.ladderM = null; this.ladderT = 0; this.ladderDir = ''; this.waitT = 0; this.underground = false; this.digT = 0; this.fired = false;
      this.spCd = 0; this.abCd = this.tier === 'boss' ? rand(3.5, 5.5) : this.abCd;   // a boss uses its first special attack a few seconds after it appears
      if (this.look === 'crawler') this.reach = 1.55;
      this.model.visible = true;
    },

    // ------------------------------------------------------------------ boss special attacks
    bossAbility(d) {
      const g = this.g, P = g.player, w = g.world, sp = BOSS_SPECIAL[this.look]; if (!sp) return false;
      if (!this.sensed || this.floor !== P.floor || P.floor !== 0 || this.carClimb || this.crawling || this.p.y > 0.3 || g.over) return false;
      const los = w.los(this.p.x, this.p.y + 1.7 * this.sc, this.p.z, P.x, P.eyeY - 0.2, P.z), pos = { x: this.p.x, y: 1.8, z: this.p.z };
      this.fired = false; this.winding = false;
      switch (this.look) {
        case 'butcher': if (d < 5 || d > 24 || !los) return false; this.state = 'bthrow'; this.stateT = 1.15; g.audio.play('zattack', { vol: 1, pos, rate: 0.55 }); return true;
        case 'warden': if (d < 4 || d > 22 || !los) return false; this.state = 'bnet'; this.stateT = 1.3; g.audio.play('zattack', { vol: 1, pos, rate: 0.6 }); return true;
        case 'reaper': if (d < 4 || d > 18 || !los) return false; this.state = 'bcloud'; this.stateT = 1.7; g.audio.play('roar', { vol: 0.9, pos, rate: 0.6 }); return true;
        case 'gravedigger': if (d < 5 || d > 45) return false; this.state = 'bdig'; this.stateT = 0.95; this.dugFx = 0; g.audio.play('dig', { vol: 1, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.6 }); return true;
      }
      return false;
    },
    endSpecial() { this.state = 'chase'; this.poseType = ''; this.abCd = BOSS_SPECIAL[this.look].cd * rand(0.9, 1.2); },
    updateBThrow(dt) {   // the cleaver: wind up, throw it, watch it go
      const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt * 2); this.stateT -= dt; this.walkT = 0; this.poseType = 'bthrow';
      if (!this.fired && this.stateT < 0.55) { this.fired = true; g.bossfx.cleaver(this); }
      if (this.stateT <= 0) this.endSpecial();
    },
    updateBNet(dt) {
      const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt * 2); this.stateT -= dt; this.walkT = 0; this.poseType = 'bnet';
      if (!this.fired && this.stateT < 0.6) { this.fired = true; g.bossfx.net(this); }
      if (this.stateT <= 0) this.endSpecial();
    },
    updateBCloud(dt) {   // the Reaper rears back, then breathes out the cloud
      const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt * 1.5); this.stateT -= dt; this.walkT = 0; this.poseType = 'bcloud';
      if (!this.fired && this.stateT < 0.95) { this.fired = true; g.bossfx.cloud(this); }
      if (this.stateT < 0.95 && g.gore.cloud) { const o = new THREE.Vector3(); g.bossfx.mouthPos(this, o); const f = new THREE.Vector3(Math.sin(this.yaw), -0.1, Math.cos(this.yaw)); g.gore.cloud.burst(o.x + f.x * 0.2, o.y, o.z + f.z * 0.2, f, Math.max(1, Math.round(5 * g.gore.q.particles)), 3, 8, 28, 0.25, 0.7, 0.6, 1.1); }
      if (this.stateT <= 0) this.endSpecial();
    },
    /** the Gravedigger: sink into the ground ... tunnel (you only see the dirt heave) ... come up 10 feet behind you */
    updateBDig(dt) {
      const g = this.g, P = g.player; this.stateT -= dt; this.walkT = 0; this.poseType = 'bdig'; const k = clamp(1 - this.stateT / 0.95, 0, 1);
      this.p.y = -2.6 * this.sc * sm(k); this.dugFx -= dt; if (this.dugFx <= 0) { this.dugFx = 0.1; g.gore.dust.burst(this.p.x, 0.1, this.p.z, U, 3, 0.5, 2.5, 80, 0.3, 0.8, 0.6, 1.2); g.gore.rubble.burst(this.p.x, 0.1, this.p.z, U, 2, 1, 4, 70, 0.03, 0.08, 0.6, 1.1); }
      if (this.stateT <= 0) { this.state = 'bunder'; this.digT = 0; this.underground = true; this.model.visible = false; this.p.y = -2.6; g.zombies.noise(this.p.x, this.p.z, 12); }
    },
    updateBUnder(dt) {
      const g = this.g, P = g.player, w = g.world; this.digT += dt; this.walkT = 0; this.poseType = 'bdig';
      const tgt = this.popSpot(), dx = tgt.x - this.p.x, dz = tgt.z - this.p.z, l = Math.hypot(dx, dz) || 1, SP = 12, step = Math.min(l, SP * dt);
      this.p.x += dx / l * step; this.p.z += dz / l * step; this.yaw = Math.atan2(dx, dz);   // (no collisions underground: it goes under the cars, the walls, anything)
      this.trailT = (this.trailT || 0) - dt; if (this.trailT <= 0) { this.trailT = 0.05; g.gore.dust.burst(this.p.x, 0.05, this.p.z, U, 2, 0.4, 1.6, 70, 0.25, 0.6, 0.5, 1); if (Math.random() < 0.35) { g.gore.crackAt && g.gore.crackAt(this.p.x, this.p.z, 1.2); g.audio.play('dig', { vol: 0.5, pos: { x: this.p.x, y: 0.2, z: this.p.z }, rate: 1.1 + Math.random() * 0.2 }); } }
      if ((this.digT > 1.4 && l < 0.5) || this.digT > 3.2) { this.p.x = tgt.x; this.p.z = tgt.z; this.state = 'bpop'; this.stateT = 0.55; this.underground = false; this.model.visible = true; this.popHit = false; this.yaw = Math.atan2(P.x - this.p.x, P.z - this.p.z); g.audio.play('smash', { vol: 1, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.8 }); g.shake(1.2, 0.08); g.gore.emerge(this.p.x, this.p.z, 2.2, true); g.gore.rubble.burst(this.p.x, 0.1, this.p.z, U, 14, 3, 8, 80, 0.04, 0.12, 0.8, 1.5); g.gore.dust.burst(this.p.x, 0.2, this.p.z, U, 10, 1, 4, 80, 0.8, 1.7, 0.8, 1.6); g.audio.play('roar', { vol: 0.9, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: 0.55 }); }
    },
    updateBPop(dt) {
      const g = this.g, P = g.player; this.stateT -= dt; this.walkT = 0; this.poseType = ''; const k = clamp(1 - this.stateT / 0.55, 0, 1);
      this.p.y = -2.6 * this.sc * (1 - Math.sqrt(k)); this.faceTo(P.x, P.z, dt * 4);
      if (!this.popHit && k > 0.4) { this.popHit = true; if (Math.hypot(P.x - this.p.x, P.z - this.p.z) < 2.6 && Math.abs(P.y - 0) < 2) g.hurtPlayer(Math.round(this.dmg * 0.8), this.p.x, this.p.z); }   // right behind you: it comes up under you, so do not stand there
      if (this.stateT <= 0) { this.p.y = 0; this.state = 'chase'; this.abCd = BOSS_SPECIAL.gravedigger.cd * rand(0.9, 1.2); this.atkCd = 0.4; }
    },
    /** where it comes up: 10 feet (3.05 m) BEHIND the player (opposite to where you are looking), on free ground, with nothing solid in between */
    popSpot() {
      const g = this.g, P = g.player, w = g.world, nav = w.nav, D = BOSS_SPECIAL.gravedigger.popDist, bx = Math.sin(P.yaw), bz = Math.cos(P.yaw);   // forward = (-sin, -cos): behind = (sin, cos)
      for (const a of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
        const c = Math.cos(a), s = Math.sin(a), dx = bx * c - bz * s, dz = bx * s + bz * c, x = P.x + dx * D, z = P.z + dz * D;
        if (Math.abs(x) > 46 || Math.abs(z) > 46 || nav.bz[nav.idx(x, z)]) continue; if (!w.los(P.x, P.y + 0.6, P.z, x, 0.6, z)) continue;
        return { x, z };
      }
      return { x: P.x + bx * D, z: P.z + bz * D };
    },

    // ------------------------------------------------------------------ small bosses crawl through the door and hunt you in the building
    /** returns true if it handled the movement this frame (it is going for the door) */
    hunker(dt) {
      const g = this.g, P = g.player, w = g.world;
      const B = P.floor >= 0 && P.y > -0.5 ? w.buildingAt(P.x, P.z, -0.2) : null, meB = w.buildingAt(this.p.x, this.p.z, -0.3);
      if (!B && !meB) { this.crawling = false; return false; }
      if (meB) { this.crawling = true; return false; }   // inside a building (or in the doorway): it stays down on all fours, the ordinary chase takes it to you
      const I = w.interiors.find((i) => i.b === B); if (!I || !I.door) return false;
      const n = NRM[I.doorSide], A = { x: I.door.x + n.x * 1.7, z: I.door.z + n.z * 1.7 }, dA = Math.hypot(A.x - this.p.x, A.z - this.p.z), d = Math.hypot(P.x - this.p.x, P.z - this.p.z);
      if (d <= this.reach && this.sensed && this.canHit()) return false;   // within reach of you: hit you
      this.crawling = dA < 6;   // it hunkers down as it gets to the door
      if (this.doorB !== B.id || (this.doorT -= dt) <= 0) { this.doorB = B.id; this.doorT = 1; const nav = w.nav; this.doorDist = nav.bfs(nav.bz, nav.freeNear(nav.bz, A.x, A.z)); }
      if (dA > 1.1) this.steer(A.x, A.z, this.speed * (this.crawling ? 0.75 : 1), dt, this.doorDist);
      else this.steer(I.door.x - n.x * 2.6, I.door.z - n.z * 2.6, this.speed * 0.6, dt, null);   // down on its hands and knees through the doorway
      return true;
    },

    // ------------------------------------------------------------------ the sewers: ladders
    /** the player is on the other side of the ground from this zombie: go to a manhole and climb. Returns false if there is nothing it can do. */
    goLadder(speed, dt) {
      const g = this.g, P = g.player, w = g.world; if (!w.manholes.length) return false;
      if (this.floor === 0) {   // I am on the street, you are below: the nearest manhole that is open
        const m = w.nearestOpenManhole(this.p.x, this.p.z, true); if (!m) return false;
        if (Math.hypot(m.x - this.p.x, m.z - this.p.z) < 0.8) { this.state = 'ladder'; this.ladderM = m; this.ladderDir = 'down'; this.ladderT = 0; this.p.x = m.x; this.p.z = m.z; return true; }
        this.steer(m.x, m.z, speed, dt, m.dSurf); return true;
      }
      if (this.floor < 0) {   // I am in the sewer, you are above: to the manhole nearest to YOU, and push it open if it is shut
        if (!this.ladderM || this.waitT <= 0) { let best = null, bd = 1e9; for (const m of w.manholes) { const d = Math.hypot(m.x - P.x, m.z - P.z) + (m.open ? -6 : 0); if (d < bd) { bd = d; best = m; } } this.ladderM = best; this.waitT = 2; } this.waitT -= dt;
        const m = this.ladderM; if (!m) return false;
        if (Math.hypot(m.x - this.p.x, m.z - (this.p.z - 0.5)) < 1.3) { if (!m.open) { w.openManhole(m, true, true); this.walkT = 0; this.faceTo(m.x, m.z, dt); return true; } this.state = 'ladder'; this.ladderDir = 'up'; this.ladderT = 0; this.p.x = m.x; this.p.z = m.z + 0.3; return true; }
        this.steer(m.x, m.z + 0.8, speed, dt, m.dSew); return true;
      }
      return false;
    },
    updateLadder(dt) {
      const g = this.g, m = this.ladderM; if (!m) { this.state = 'chase'; return; }
      if (this.ladderDir === 'wait') { if (!m.open) { this.walkT = 0; return; } this.ladderDir = 'up'; this.ladderT = 0; }
      this.ladderT += dt; const k = clamp(this.ladderT / 2.4, 0, 1), up = this.ladderDir === 'up'; this.walkT = 0;
      this.p.x = m.x; this.p.z = m.z + (up ? 0.3 : 0.3); this.p.y = up ? lerp(SY, 0, k) : lerp(0, SY, k); this.yaw = 0; this.poseType = 'ladder'; this.model.visible = true;
      if (Math.floor(this.ladderT * 3) !== Math.floor((this.ladderT - dt) * 3)) g.audio.play('clank', { vol: 0.25, pos: { x: m.x, y: this.p.y + 1, z: m.z }, rate: 1.5, jitter: true });
      if (k >= 1) {
        if (up) { this.floor = 0; this.p.y = 0; this.p.x = m.x - 0.1; this.p.z = m.z + 1.0; this.state = 'chase'; this.lost = 0; this.sensed = true; this.lk = { x: g.player.x, z: g.player.z }; this.resident = false; g.gore.dust.burst(m.x, 0.1, m.z, U, 4, 0.5, 2, 80, 0.3, 0.7, 0.6, 1.2); }
        else { this.floor = -1; this.p.y = SY; this.p.x = m.x; this.p.z = m.z + 0.9; this.state = 'chase'; this.lost = 0; }
      }
    },
  });

  // ------------------------------------------------------------------ wrapped methods
  Z.chaseTo = function (tx, tz, speed, dt, isPlayer) {
    const g = this.g, P = g.player;
    if (isPlayer && this.floor !== P.floor && (this.floor < 0 || P.floor < 0) && this.goLadder(speed, dt)) return;
    if (this.floor < 0) {   // a zombie in the sewer (and you are down here too, or it has nothing else to do)
      const near = Math.hypot(tx - this.p.x, tz - this.p.z);
      if (near < 9 && this.unstick <= 0) { this.clearT -= dt; if (this.clearT <= 0) { this.clearT = 0.2; this.clearOk = this.corridorClear(tx, tz); } if (this.clearOk) { this.steer(tx, tz, speed, dt, null); return; } }
      this.steer(tx, tz, speed, dt, isPlayer && P.floor < 0 ? g.flowS : null); return;
    }
    return old.chaseTo.call(this, tx, tz, speed, dt, isPlayer);
  };
  Z.senses = function () {
    const P = this.g.player;
    if ((this.floor < 0) !== (P.floor < 0)) {   // one of you is under the street: it can only hear you, and not far
      const dist = Math.hypot(P.x - this.p.x, P.z - this.p.z); if (P.revealT > 0 && dist <= P.revealR * 0.7) return true; return dist <= (P.sprinting ? 9 : P.moving ? 5 : 1.5) && !(P.stance > 0 && !P.lampOn);
    }
    return old.senses.call(this);
  };
  Z.rayHit = function (...a) { if (this.underground) return null; return old.rayHit.apply(this, a); };
  Z.pickWander = function () {
    const w = this.g.world; if (this.floor < 0 && w.sewerSpawn.length) { let best = null, bd = 1e9; for (let i = 0; i < 4; i++) { const c = w.sewerSpawn[(Math.random() * w.sewerSpawn.length) | 0], d = Math.hypot(c.x - this.p.x, c.z - this.p.z); if (d > 3 && d < bd) { bd = d; best = c; } } if (best) { this.wander.x = best.x; this.wander.z = best.z; return; } }
    return old.pickWander.call(this);
  };
  Z.unjam = function () {
    if (this.floor >= 0) return old.unjam.call(this);
    const nav = this.g.world.nav, idx = nav.freeNear(nav.bS, this.p.x, this.p.z); this.stuck = 0; if (idx < 0) return;
    const c = nav.centerOf(idx, this.jamC || (this.jamC = { x: 0, z: 0 })); let dx = c.x - this.p.x, dz = c.z - this.p.z; const d = Math.hypot(dx, dz); if (d > 1.2) { dx *= 1.2 / d; dz *= 1.2 / d; } this.p.x += dx; this.p.z += dz;
  };
  Z.update = function (dt) {
    if (this.state === 'dead' && this.underground) { this.underground = false; this.model.visible = true; this.p.y = Math.max(this.p.y, 0); }
    // a wandering sewer zombie: a patrol / idle zombie has no flow field, it just bumps along the tunnel
    return old.update.call(this, dt);
  };

  // ------------------------------------------------------------------ poses
  Z.animate = function (dt) {
    old.animate.call(this, dt); this.extraPose(dt);
  };
  Z.extraPose = function (dt) {
    const it = this.idleT || 0, stride = clamp(this.walkT / 3.2, 0, 1), ph = this.phase;
    // a riot shield: held out in front at arm's length, left hand on the handle behind it
    if (this.shieldHp > 0 && this.shieldMesh.visible && this.look !== 'crawler') { this.arm[0].rotation.set(-1.05 + Math.sin(it * 1.3) * 0.03 + Math.sin(ph * 0.5) * 0.05 * stride, 0, 0.25); this.fore[0].rotation.x = -0.2; }
    if (this.look === 'crawler') this.crawlerPose(dt, it, stride, ph);
    // a boss on its hands and knees (through a door, inside a building)
    this.crawlK += ((this.crawling ? 1 : 0) - this.crawlK) * (1 - Math.exp(-5 * dt)); const ck = this.crawlK;
    if (ck > 0.02 && this.tier === 'boss') {
      const bob = Math.abs(Math.sin(ph)) * 0.03 * stride;
      this.pelvis.position.y = lerp(this.pelvis.position.y, 0.62 - bob, ck); this.torso.rotation.x = lerp(this.torso.rotation.x, 1.3, ck); this.head.rotation.x = lerp(this.head.rotation.x, -1.0, ck);
      for (let i = 0; i < 2; i++) { const o = i ? Math.PI : 0; this.arm[i].rotation.x = lerp(this.arm[i].rotation.x, -1.5 + Math.sin(ph + o) * 0.4 * stride, ck); this.thigh[i].rotation.x = lerp(this.thigh[i].rotation.x, -1.0 + Math.sin(ph + o + 1.5) * 0.4 * stride, ck); this.shin[i].rotation.x = lerp(this.shin[i].rotation.x, 1.7, ck); }
    }
    // boss special attack poses
    switch (this.poseType) {
      case 'bthrow': { const k = clamp(1 - this.stateT / 1.15, 0, 1), cock = k < 0.52 ? sm(k / 0.52) : 1 - clamp((k - 0.52) / 0.12, 0, 1); this.arm[1].rotation.x = -1.4 - 1.5 * cock; this.fore[1].rotation.x = -0.4 - 0.9 * cock; this.torso.rotation.x = 0.2 - 0.35 * cock; this.torso.rotation.y = 0.5 * cock; this.arm[0].rotation.x = -1.0; break; }
      case 'bnet': { const k = clamp(1 - this.stateT / 1.3, 0, 1), up = k < 0.5 ? sm(k / 0.5) : 1 - clamp((k - 0.5) / 0.14, 0, 1); for (let i = 0; i < 2; i++) { this.arm[i].rotation.x = -1.4 - 1.5 * up; this.arm[i].rotation.z += (i ? 0.7 : -0.7) * up; } this.torso.rotation.x = 0.2 - 0.3 * up; break; }
      case 'bcloud': { const k = clamp(1 - this.stateT / 1.7, 0, 1), inh = k < 0.45 ? sm(k / 0.45) : 1; this.torso.rotation.x = 0.2 - 0.6 * inh + (k > 0.45 ? 0.5 * sm((k - 0.45) / 0.2) : 0); this.head.rotation.x = -0.4 - 0.8 * inh + (k > 0.45 ? 1.0 * sm((k - 0.45) / 0.2) : 0); this.jaw.rotation.x = 0.8 * inh; for (let i = 0; i < 2; i++) { this.arm[i].rotation.x = -2.0 * inh - 0.3; this.arm[i].rotation.z += (i ? 0.5 : -0.5) * inh; } break; }
      case 'bdig': { this.torso.rotation.x = 0.8; this.head.rotation.x = -0.2; for (let i = 0; i < 2; i++) this.arm[i].rotation.x = -2.6 + Math.sin(it * 14 + i) * 0.35; break; }   // digging down with both hands
      case 'ladder': { const t = this.ladderT * 3.2, up = this.ladderDir === 'up'; this.torso.rotation.x = 0.05; this.arm[0].rotation.x = -2.6 + Math.sin(t) * 0.5; this.arm[1].rotation.x = -2.6 - Math.sin(t) * 0.5; this.fore[0].rotation.x = -0.3; this.fore[1].rotation.x = -0.3; this.thigh[0].rotation.x = -0.6 + Math.sin(t) * 0.7; this.thigh[1].rotation.x = -0.6 - Math.sin(t) * 0.7; this.shin[0].rotation.x = 0.9; this.shin[1].rotation.x = 0.9; if (!up) this.torso.rotation.x = -0.05; break; }
    }
    if (this.state !== 'bcloud' && this.jaw.rotation.x > 0) this.jaw.rotation.x *= 0.9;
  };
  /** eight limbs: four are the usual two arms and two legs, the other four are built in zcostume.js */
  Z.crawlerPose = function (dt, it, stride, ph) {
    const atk = this.attackT > 0 ? Math.sin((1 - this.attackT / 0.9) * Math.PI) : 0;
    this.pelvis.position.y = 0.6 - Math.abs(Math.sin(ph)) * 0.03 * stride + atk * 0.12; this.pelvis.rotation.y = Math.sin(ph * 0.5) * 0.12 * stride;
    this.torso.rotation.set(1.3 - atk * 0.7, Math.sin(ph) * 0.12 * stride, Math.sin(it * 2.3) * 0.04); this.head.rotation.set(-1.2 + atk * 0.25 + Math.sin(it * 1.1) * 0.08, Math.sin(it * 0.9 + 1) * 0.22, 0.18);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, o = i ? Math.PI : 0, lift = Math.max(0, Math.sin(ph + o));
      this.arm[i].rotation.set(-1.45 + Math.sin(ph + o) * 0.5 * stride - atk * 0.9, 0, s * 0.3); this.fore[i].rotation.x = -0.35 - lift * 0.55 * stride;
      this.thigh[i].rotation.set(-1.0 + Math.sin(ph + o + 1.6) * 0.45 * stride, 0, s * 0.5); this.shin[i].rotation.x = 1.7 + Math.max(0, Math.sin(ph + o + 1.6)) * 0.4 * stride;
    }
    const c = this.cos.crawler; if (c && c.limbs) c.limbs.forEach((L, i) => {
      const off = i * Math.PI / 2 + 0.6, sw = Math.sin(ph * 1.0 + off), lf = Math.max(0, sw);
      L.up.rotation.set(-1.3 + L.fwd + sw * 0.35 * stride - atk * 0.5, 0, L.side * 0.85); L.low.rotation.set(0.15 + lf * 0.7 * stride, 0, -L.side * 0.85);
    });
  };
  // ------------------------------------------------------------------ manager
  Object.assign(ZombieManager.prototype, {
    /** a sewer zombie climbs out of a manhole: the cover is pushed off from below, then it comes up the ladder */
    spawnFromManhole(ret) {
      const g = this.g, w = g.world, P = g.player; let z = this.list.find((q) => q.state === 'gone'); if (!z) return false;
      const cands = w.manholes.filter((m) => Math.hypot(m.x - P.x, m.z - P.z) > 12 && !m.anim); if (!cands.length) return false;
      const m = cands[(Math.random() * cands.length) | 0];
      z.reset('regular', m.x, m.z, 'sewer'); z.floor = -1; z.p.y = SY; z.p.z = m.z + 0.3; z.state = 'ladder'; z.ladderM = m; z.ladderDir = 'wait'; z.ladderT = 0; z.yaw = 0; z.syncTransform();
      if (!m.open) w.openManhole(m, true, true); return ret ? z : true;
    },
    /** zombies that live in the tunnels (they do not count towards the wave: you can ignore them, or go down and hunt them) */
    spawnResidents() {
      const g = this.g, w = g.world; if (!w || !w.sewerSpawn || !w.sewerSpawn.length || g.level < 2) return;
      const n = Math.min(2 + Math.floor(g.level / 4), 6), pts = w.sewerSpawn.slice().sort(() => Math.random() - 0.5);
      for (let i = 0; i < n && i < pts.length; i++) { const z = this.list.find((q) => q.state === 'gone'); if (!z) return; z.reset('regular', pts[i].x, pts[i].z, 'sewer'); z.floor = -1; z.p.y = SY; z.state = 'idle'; z.resident = true; z.syncTransform(); }
    },
  });
}
