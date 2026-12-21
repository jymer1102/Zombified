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

const U = new THREE.Vector3(0, 1, 0), CHAR = new THREE.Color(0x0b0807);
const NRM = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];   // outward normal of each wall of a building (the door side index)
const sm = (a) => a * a * (3 - 2 * a);

export function installZombieExtras(Zombie, ZombieManager) {
  const Z = Zombie.prototype, old = { chaseTo: Z.chaseTo, senses: Z.senses, animate: Z.animate, rayHit: Z.rayHit, pickWander: Z.pickWander, unjam: Z.unjam, update: Z.update };

  Object.assign(Z, {
    initExtra() {
      this.crawling = false; this.crawlK = 0; this.hunkB = null; this.doorDist = null; this.doorT = 0; this.doorB = -1; this.resident = false;
      this.ladderM = null; this.ladderT = 0; this.ladderDir = ''; this.waitT = 0; this.underground = false; this.digT = 0; this.fired = false;
      this.hideMound(); this.tPhase = 0; this.smashCd = undefined; this.stompSign = 0; this.spCd = 0; this.abCd = this.tier === 'boss' ? rand(3.5, 5.5) : this.abCd;   // a boss uses its first special attack a few seconds after it appears
      if (this.look === 'crawler') this.reach = 1.55;
      this.model.visible = true;
    },

    // ------------------------------------------------------------------ burning in the morning sun
    startBurning() {
      const g = this.g; if (this.grab && this.grab.car && this.grab.car.state === 'carried') g.world.releaseCar(this.grab.car); this.grab = null; this.carClimb = null; this.climb = null; this.winding = false; this.smashing = false; this.underground = false; this.model.visible = true; if (this.p.y < 0) this.p.y = 0;
      this.state = 'burn'; this.burnT = this.burnDur = rand(2.8, 5.6) * (this.big ? 1.6 : 1); this.burnDir = rand(0, TAU); this.burnChange = 0; this.burned = true; this.fxT = 0; this.sizzle = rand(0, 1);
      g.audio.play('groan', { vol: 0.8, pos: { x: this.p.x, y: 1.2, z: this.p.z }, rate: rand(1.5, 1.9) });
    },
    updateBurn(dt) {
      const g = this.g, sc = this.sc; this.burnT -= dt; const k = clamp(1 - this.burnT / this.burnDur, 0, 1);
      this.burnChange -= dt; if (this.burnChange <= 0) { this.burnChange = rand(0.45, 1.1); this.burnDir += rand(-2.4, 2.4); }   // it runs in a panic, in no particular direction, slowing down as it burns
      const sp = this.baseSpeed * (1.35 - 0.95 * k) * (this.big ? 0.6 : 1), dx = Math.sin(this.burnDir), dz = Math.cos(this.burnDir); this.p.x += dx * sp * dt; this.p.z += dz * sp * dt; this.yaw = Math.atan2(dx, dz); this.walkT = sp * 2.6; this.poseType = 'burn';
      this.fxT -= dt; if (this.fxT <= 0) {   // flames all over its body, black smoke, and the skin chars
        this.fxT = 0.07; const U2 = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i < 2; i++) g.gore.fire.burst(this.p.x + rand(-0.3, 0.3) * sc, this.p.y + rand(0.15, 1.7) * sc, this.p.z + rand(-0.3, 0.3) * sc, U2, 1, 0.4, 1.8, 25, 0.28 * sc, 0.6 * sc, 0.35, 0.8);
        if (Math.random() < 0.5) g.gore.smoke.burst(this.p.x, this.p.y + 1.6 * sc, this.p.z, U2, 1, 0.4, 1.4, 30, 0.3 * sc, 0.8 * sc, 0.9, 1.8);
        if (Math.random() < 0.12) g.gore.sparks.burst(this.p.x, this.p.y + 1.2 * sc, this.p.z, U2, 2, 1, 3, 80, 0.01, 0.025, 0.4, 0.9);
      }
      this.skin.color.lerp(CHAR, Math.min(1, dt * 0.9)); this.skin.emissive.setHex(Math.random() < 0.5 ? 0xff5a10 : 0xa02a08); this.skin.emissiveIntensity = 0.7 * (1 - 0.5 * k);
      this.sizzle -= dt; if (this.sizzle <= 0) { this.sizzle = rand(0.5, 1.2); g.audio.play(Math.random() < 0.5 ? 'groan' : 'zattack', { vol: 0.5, pos: { x: this.p.x, y: 1.2, z: this.p.z }, rate: rand(1.5, 2.0) }); }
      if (this.burnT <= 0) { this.die({ zone: 'torso', explosion: false, damage: 1, dir: { x: dx, z: dz, y: 0 }, force: 2 }); this.poolT = 0; this.skin.emissive.setHex(0x000000); this.skin.emissiveIntensity = 0; }   // collapses, charred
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
    /** the Gravedigger: he DIGS himself into the ground with both hands (dirt flying, the ground cracking and rumbling), tunnels under the street as a moving heap of earth with cracks opening
        along his path, and CLAWS HIS WAY BACK OUT 10 feet behind you, hand over hand. No more appearing and disappearing. */
    updateBDig(dt) {
      const g = this.g, P = g.player; this.stateT -= dt; this.walkT = 0; this.poseType = 'bdig'; const k = clamp(1 - this.stateT / 1.7, 0, 1); this.digK = k;
      this.p.y = -2.7 * this.sc * sm(Math.max(0, (k - 0.22) / 0.78));   // first he kneels and digs, then he goes down head first
      this.dugFx -= dt; if (this.dugFx <= 0) {
        this.dugFx = 0.06; const fx = Math.sin(this.yaw) * 0.9 * this.sc, fz = Math.cos(this.yaw) * 0.9 * this.sc; g.gore.dust.burst(this.p.x + fx, 0.1, this.p.z + fz, U, 2, 0.6, 3, 80, 0.3, 0.8, 0.6, 1.2); g.gore.rubble.burst(this.p.x + fx, 0.15, this.p.z + fz, U, 3, 2, 6, 75, 0.03, 0.09, 0.7, 1.3);   // earth thrown up by his hands
        if (Math.random() < 0.25) g.gore.crackAt(this.p.x + (Math.random() - 0.5) * 3, this.p.z + (Math.random() - 0.5) * 3, 1.5 + k * 3);
      }
      this.rumbleT = (this.rumbleT || 0) - dt; if (this.rumbleT <= 0) { this.rumbleT = 0.45; g.audio.play('rumble', { vol: 0.8, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 1.0 }); g.audio.play('dig', { vol: 0.9, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.7 + Math.random() * 0.2 }); }
      g.shake(0.3 * Math.max(0, 1 - Math.hypot(P.x - this.p.x, P.z - this.p.z) / 30), 0.05);
      if (this.stateT <= 0) { this.state = 'bunder'; this.digT = 0; this.underground = true; this.model.visible = false; this.p.y = -2.7 * this.sc; this.trailStep = 0; g.zombies.noise(this.p.x, this.p.z, 12); g.gore.crackAt(this.p.x, this.p.z, 4); g.gore.emerge(this.p.x, this.p.z, 1.8, true); }
    },
    moundMesh() {
      if (!this.mound) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 })); m.castShadow = true; this.g.scene.add(m); this.mound = m; }
      return this.mound;
    },
    hideMound() { if (this.mound) { this.g.scene.remove(this.mound); this.mound = null; } },
    updateBUnder(dt) {
      const g = this.g, P = g.player, w = g.world; this.digT += dt; this.walkT = 0; this.poseType = 'bdig';
      const tgt = this.popSpot(), dx = tgt.x - this.p.x, dz = tgt.z - this.p.z, l = Math.hypot(dx, dz) || 1, SP = 11, step = Math.min(l, SP * dt);
      this.p.x += dx / l * step; this.p.z += dz / l * step; this.yaw = Math.atan2(dx, dz);   // (no collisions underground: it goes under the cars, the walls, anything)
      // a heap of earth moves along the street above him, the ground splits open behind it, rubble jumps, the whole area rumbles
      const m = this.moundMesh(), near = clamp(1 - l / 6, 0, 1), swell = 1 + 0.35 * Math.sin(this.digT * 14) * 0.5 + near * 0.8; m.position.set(this.p.x, 0, this.p.z); m.scale.set(1.35 * swell, 0.55 * swell, 1.35 * swell); m.rotation.y = this.digT * 2;
      this.trailStep += step; if (this.trailStep > 1.1) { this.trailStep = 0; g.gore.crackAt(this.p.x + (Math.random() - 0.5) * 0.8, this.p.z + (Math.random() - 0.5) * 0.8, 2.2 + Math.random() * 1.8); }
      this.trailT = (this.trailT || 0) - dt; if (this.trailT <= 0) {
        this.trailT = 0.05; g.gore.dust.burst(this.p.x, 0.15, this.p.z, U, 2, 0.5, 2, 75, 0.3, 0.8, 0.5, 1.1); g.gore.rubble.burst(this.p.x + (Math.random() - 0.5), 0.3, this.p.z + (Math.random() - 0.5), U, 2, 2, 6, 70, 0.03, 0.09, 0.6, 1.2);
        if (Math.random() < 0.35) g.audio.play('rumble', { vol: 0.9, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.8 + Math.random() * 0.3 });
      }
      g.shake((0.35 + near * 0.9) * Math.max(0, 1 - Math.hypot(P.x - this.p.x, P.z - this.p.z) / 34), 0.06);   // the ground rumbles under you, harder the closer it gets
      if ((this.digT > 1.5 && l < 0.5) || this.digT > 3.4) {
        this.p.x = tgt.x; this.p.z = tgt.z; this.state = 'bpop'; this.stateT = 1.5; this.underground = false; this.model.visible = true; this.popHit = false; this.yaw = Math.atan2(P.x - this.p.x, P.z - this.p.z);
        g.gore.crackAt(this.p.x, this.p.z, 5); g.gore.emerge(this.p.x, this.p.z, 2.4, true); g.audio.play('smash', { vol: 1, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.7 }); g.shake(1.4, 0.08);
      }
    },
    updateBPop(dt) {   // he claws his way up out of the hole, hand over hand
      const g = this.g, P = g.player; this.stateT -= dt; this.walkT = 0; this.poseType = 'bclimb'; const k = clamp(1 - this.stateT / 1.5, 0, 1); this.climbK = k;
      this.p.y = -2.7 * this.sc * (1 - sm(clamp(k / 0.85, 0, 1))); this.faceTo(P.x, P.z, dt * 3);
      const m = this.mound; if (m) { const sw = Math.max(0, 1 - k * 1.6); if (sw <= 0) this.hideMound(); else m.scale.set(1.8 * sw + 0.4, 0.7 * sw + 0.05, 1.8 * sw + 0.4); }   // the heap of earth sinks as he comes out of it
      this.dugFx -= dt; if (this.dugFx <= 0) { this.dugFx = 0.09; g.gore.dust.burst(this.p.x, 0.1, this.p.z, U, 2, 0.5, 2.5, 80, 0.4, 1, 0.6, 1.3); g.gore.rubble.burst(this.p.x, 0.2, this.p.z, U, 3, 2, 6, 80, 0.03, 0.1, 0.7, 1.4); if (Math.random() < 0.3) g.gore.crackAt(this.p.x + (Math.random() - 0.5) * 3, this.p.z + (Math.random() - 0.5) * 3, 2 + Math.random() * 2); }
      if (Math.floor(k * 4) !== Math.floor((k - dt / 1.5) * 4)) g.audio.play('dig', { vol: 0.8, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.8 + Math.random() * 0.3 });   // each pull
      if (!this.popHit && k > 0.45) { this.popHit = true; g.shake(1.2, 0.08); g.audio.play('roar', { vol: 0.9, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: 0.55 }); if (Math.hypot(P.x - this.p.x, P.z - this.p.z) < 2.8 && Math.abs(P.y - 0) < 2) g.hurtPlayer(Math.round(this.dmg * 0.8), this.p.x, this.p.z); }   // right behind you: his hands grab at you as he comes up
      if (this.stateT <= 0) { this.p.y = 0; this.hideMound(); this.state = 'chase'; this.abCd = BOSS_SPECIAL.gravedigger.cd * rand(0.9, 1.2); this.atkCd = 0.4; }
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
      // The boss is far wider than the doorway is empty: it has to be lined up on the middle of the door BEFORE it goes in (before this it turned for the door from up to a metre off
      // to the side and walked straight into the door post, which is why it crouched in front of the door and never came in).
      const tx = -n.z, tz = n.x, ax = (this.p.x - I.door.x) * n.x + (this.p.z - I.door.z) * n.z, lat = (this.p.x - I.door.x) * tx + (this.p.z - I.door.z) * tz;
      const lined = Math.abs(lat) < 0.28 || ax < -0.2;   // lined up on the door (or already in the doorway / through it)
      if (!lined || ax > 2.2 || (ax > 1.4 && dA > 0.45 && !this.doorGo)) { this.doorGo = false; if (ax < 1.3 && !lined) { this.steer(A.x, A.z, this.speed * 0.6, dt, null); } else this.steer(A.x, A.z, this.speed * (this.crawling ? 0.75 : 1), dt, this.doorDist); }
      else { this.doorGo = true; this.steer(I.door.x - n.x * 2.6 + tx * 0, I.door.z - n.z * 2.6, this.speed * 0.6, dt, null); }   // straight through on its hands and knees
      return true;
    },

    // ------------------------------------------------------------------ the sewers: ladders
    /** the player is on the other side of the ground from this zombie: go to a manhole and climb. Returns false if there is nothing it can do. */
    goLadder(speed, dt) {
      const g = this.g, P = g.player, w = g.world; if (!w.manholes.length || w.flooded) return false;   // (flooded during the final fight)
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
    const P = this.g.player; if (this.g.diff && this.g.diff.seen) return true;   // Nightmare: you are never hidden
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
    if (this.state === 'dead' && (this.underground || this.mound)) { this.underground = false; this.model.visible = true; this.p.y = Math.max(this.p.y, 0); this.hideMound(); }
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
    // THE UNFORSAKEN walks like a big bulky beast: hunched far forward, head low between huge shoulders, long arms swinging heavily, a wide rolling stomp that shakes the ground at every step
    if (this.tier === 'titan' && !this.smashing && this.state !== 'rip' && this.state !== 'grab' && this.state !== 'emerge' && this.state !== 'dead') {
      const k = Math.max(0.35, stride), sn = Math.sin(ph) >= 0 ? 1 : -1;
      this.pelvis.position.y = lerp(this.pelvis.position.y, 0.8 - Math.abs(Math.sin(ph)) * 0.09 * k, 0.9); this.pelvis.rotation.z = Math.sin(ph) * 0.1 * k; this.pelvis.rotation.y = Math.sin(ph * 0.5) * 0.16 * k;
      this.torso.rotation.x = 0.55 + Math.sin(ph * 2) * 0.04 * k; this.torso.rotation.z = -Math.sin(ph) * 0.1 * k; this.torso.rotation.y = Math.sin(ph) * 0.14 * k; this.head.rotation.x = -0.2 + Math.abs(Math.sin(ph)) * 0.08 * k; this.head.rotation.z = Math.sin(ph) * 0.06 * k;
      for (let i = 0; i < 2; i++) { const o = i ? Math.PI : 0, s0 = i ? 1 : -1; this.arm[i].rotation.set(-0.35 + Math.sin(ph + o) * 0.42 * k, 0, s0 * 0.42); this.fore[i].rotation.x = -0.25 - Math.max(0, Math.sin(ph + o)) * 0.3 * k; this.thigh[i].rotation.z = s0 * 0.16; }
      if (this.stride !== undefined && this.state === 'chase' && sn !== this.stompSign && stride > 0.2) {   // a foot comes down: the ground shakes, dust, and a thud you can feel
        this.stompSign = sn; const g = this.g, d = Math.hypot(g.player.x - this.p.x, g.player.z - this.p.z); g.shake(0.45 * Math.max(0, 1 - d / 38), 0.1); g.audio.play('smash', { vol: 0.5, pos: { x: this.p.x, y: 0.3, z: this.p.z }, rate: 0.5, jitter: true });
        g.gore.dust.burst(this.p.x + Math.sin(this.yaw) * 1.2, 0.1, this.p.z + Math.cos(this.yaw) * 1.2, U, 3, 0.5, 2, 70, 0.6, 1.2, 0.6, 1.1);
      }
      this.stride = stride;
    }
    // boss special attack poses
    switch (this.poseType) {
      case 'burn': { const t = it * 16; for (let i = 0; i < 2; i++) { this.arm[i].rotation.x = -2.5 + Math.sin(t + i * 2.1) * 0.65; this.arm[i].rotation.z += Math.sin(t * 0.7 + i) * 0.5; this.fore[i].rotation.x = -0.5 - Math.abs(Math.sin(t + i)) * 0.8; } this.torso.rotation.x = 0.35 + Math.sin(t * 0.6) * 0.2; this.torso.rotation.z = Math.sin(t * 0.5) * 0.15; this.head.rotation.x = -0.5 + Math.sin(t * 1.1) * 0.35; this.head.rotation.z = Math.sin(t * 0.8) * 0.3; this.jaw.rotation.x = 0.7; break; }
      case 'bthrow': { const k = clamp(1 - this.stateT / 1.15, 0, 1), cock = k < 0.52 ? sm(k / 0.52) : 1 - clamp((k - 0.52) / 0.12, 0, 1); this.arm[1].rotation.x = -1.4 - 1.5 * cock; this.fore[1].rotation.x = -0.4 - 0.9 * cock; this.torso.rotation.x = 0.2 - 0.35 * cock; this.torso.rotation.y = 0.5 * cock; this.arm[0].rotation.x = -1.0; break; }
      case 'bnet': { const k = clamp(1 - this.stateT / 1.3, 0, 1), up = k < 0.5 ? sm(k / 0.5) : 1 - clamp((k - 0.5) / 0.14, 0, 1); for (let i = 0; i < 2; i++) { this.arm[i].rotation.x = -1.4 - 1.5 * up; this.arm[i].rotation.z += (i ? 0.7 : -0.7) * up; } this.torso.rotation.x = 0.2 - 0.3 * up; break; }
      case 'bcloud': { const k = clamp(1 - this.stateT / 1.7, 0, 1), inh = k < 0.45 ? sm(k / 0.45) : 1; this.torso.rotation.x = 0.2 - 0.6 * inh + (k > 0.45 ? 0.5 * sm((k - 0.45) / 0.2) : 0); this.head.rotation.x = -0.4 - 0.8 * inh + (k > 0.45 ? 1.0 * sm((k - 0.45) / 0.2) : 0); this.jaw.rotation.x = 0.8 * inh; for (let i = 0; i < 2; i++) { this.arm[i].rotation.x = -2.0 * inh - 0.3; this.arm[i].rotation.z += (i ? 0.5 : -0.5) * inh; } break; }
      case 'bdig': { const k = this.digK || 0, dive = sm(clamp((k - 0.22) / 0.78, 0, 1)); this.pelvis.position.y = lerp(this.pelvis.position.y, 0.45, clamp(k * 2, 0, 1)); this.torso.rotation.x = 0.9 + 0.7 * dive; this.head.rotation.x = -0.5; for (let i = 0; i < 2; i++) { const sw = Math.sin(it * 15 + i * Math.PI); this.arm[i].rotation.x = -1.8 + sw * 0.7; this.arm[i].rotation.z += (i ? 0.25 : -0.25); this.fore[i].rotation.x = -0.5 + Math.max(0, sw) * 0.5; this.thigh[i].rotation.x = -0.9; this.shin[i].rotation.x = 1.4; } break; }   // kneeling, digging down with both hands, then diving in
      case 'bclimb': { const k = this.climbK || 0, up = sm(clamp((k - 0.6) / 0.4, 0, 1)); this.torso.rotation.x = lerp(1.2, 0.25, up); this.head.rotation.x = lerp(-0.9, -0.1, up); this.pelvis.position.y = lerp(this.pelvis.position.y, lerp(0.5, 1.0, up), 0.5); for (let i = 0; i < 2; i++) { const sw = Math.sin(it * 9 + i * Math.PI) * (1 - up); this.arm[i].rotation.x = lerp(-2.6 + sw * 0.5, -0.1, up); this.fore[i].rotation.x = -0.4 + Math.max(0, sw) * 0.6; this.thigh[i].rotation.x = lerp(-0.6, 0, up); this.shin[i].rotation.x = lerp(0.9, 0, up); } break; }   // pulling himself out of the hole, hand over hand, then standing up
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
      this.thigh[i].rotation.set(-1.0 + Math.sin(ph + o + 1.6) * 0.4 * stride, 0, s * 0.28); this.shin[i].rotation.x = 1.7 + Math.max(0, Math.sin(ph + o + 1.6)) * 0.4 * stride;
    }
    const c = this.cos.crawler; if (c && c.limbs) c.limbs.forEach((L, i) => {
      const off = i * Math.PI / 2 + 0.6, sw = Math.sin(ph * 1.0 + off), lf = Math.max(0, sw);
      L.up.rotation.set(-1.3 + L.fwd + sw * 0.3 * stride - atk * 0.5, 0, L.side * 0.62); L.low.rotation.set(0.15 + lf * 0.6 * stride, 0, -L.side * 0.62);
    });
  };
  // ------------------------------------------------------------------ manager
  Object.assign(ZombieManager.prototype, {
    /** a sewer zombie climbs out of a manhole: the cover is pushed off from below, then it comes up the ladder */
    spawnFromManhole(ret) {
      const g = this.g, w = g.world, P = g.player; if (w.flooded) return false; let z = this.list.find((q) => q.state === 'gone'); if (!z) return false;
      const cands = w.manholes.filter((m) => Math.hypot(m.x - P.x, m.z - P.z) > 12 && !m.anim); if (!cands.length) return false;
      const m = cands[(Math.random() * cands.length) | 0];
      z.reset('regular', m.x, m.z, 'sewer'); z.floor = -1; z.p.y = SY; z.p.z = m.z + 0.3; z.state = 'ladder'; z.ladderM = m; z.ladderDir = 'wait'; z.ladderT = 0; z.yaw = 0; z.syncTransform();
      if (!m.open) w.openManhole(m, true, true); return ret ? z : true;
    },
    /** zombies that live in the tunnels (they do not count towards the wave: you can ignore them, or go down and hunt them) */
    spawnResidents(force = false) {   // force = level 1: they are woken up by the survivor's death or by the ladder, and come straight for you
      const g = this.g, w = g.world, P = g.player; if (!w || !w.sewerSpawn || !w.sewerSpawn.length || (g.level < 2 && !force) || w.flooded) return;
      const n = force && g.level < 2 ? 3 : Math.min(2 + Math.floor(g.level / 4), 6), pts = w.sewerSpawn.filter((p) => !force || (Math.hypot(p.x - P.x, p.z - P.z) > 13 && Math.hypot(p.x - P.x, p.z - P.z) < 45)).sort(() => Math.random() - 0.5);
      for (let i = 0; i < n && i < pts.length; i++) { const z = this.list.find((q) => q.state === 'gone'); if (!z) return; z.reset('regular', pts[i].x, pts[i].z, 'sewer'); z.floor = -1; z.p.y = SY; z.state = force ? 'chase' : 'idle'; z.resident = true; if (force) { z.sensed = true; z.lost = 0; z.lk = { x: P.x, z: P.z }; } z.syncTransform(); }
    },
  });
}
