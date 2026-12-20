// The special attacks of the four smaller bosses (see BOSS_SPECIAL in config.js). The bosses decide WHEN to use them (zextra.js); this file is what flies through the air.
//   The Butcher    throws his cleaver: it spins, bounces off walls, and comes back to him, so it can cut you on the way out and again on the way home
//   The Warden     throws a net: if it lands, you can not move for 3 seconds (you can still turn and shoot)
//   The Reaper     breathes a black death cloud: if it reaches you, 10 damage every second for 3 seconds
//   (The Gravedigger's tunnelling is an animation of the boss itself, see zextra.js.)
import * as THREE from 'three';
import { clamp, TAU } from './util.js';
import { BOSS_SPECIAL } from './config.js';

const UP = new THREE.Vector3(0, 1, 0);

function netTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(214,200,160,0.95)'; g.lineWidth = 2.2;
  for (let i = -128; i <= 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
  g.fillStyle = 'rgba(170,150,110,1)'; for (let i = 0; i <= 128; i += 16) for (let j = 0; j <= 128; j += 16) if (((i + j) / 16) % 2 === 0) { g.beginPath(); g.arc(i, j, 2.4, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class BossFx {
  constructor(game) {
    this.g = game; this.list = []; this.out = [];
        this.netTex = netTexture(); this.netMat = new THREE.MeshBasicMaterial({ map: this.netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: true });
    this.netGeo = new THREE.PlaneGeometry(1, 1);
  }
  clear() { for (const p of this.list) { this.g.scene.remove(p.m); if (p.hand) p.hand.visible = true; } this.list.length = 0; }
  /** where in the world is the boss's right hand / its mouth */
  handPos(z, out) { z.fore[1].getWorldPosition(out); return out; }
  mouthPos(z, out) { z.head.getWorldPosition(out); out.y += 0.02 * z.sc; return out; }

  // ------------------------------------------------------------ The Butcher: the cleaver
  cleaver(z) {
    const g = this.g, P = g.player, o = new THREE.Vector3(), hand = z.cos.butcher && z.cos.butcher.cleaver; this.handPos(z, o); o.y += 0.2;
    const tx = P.x, ty = P.y + 1.15, tz = P.z, dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, l = Math.hypot(dx, dy, dz) || 1;
    // the thrown cleaver is an exact copy of the one in his hand (same model, same size) and the one in his hand is hidden while it is in the air
    const m = new THREE.Group(); if (hand) { const c = hand.clone(true); c.position.set(0, 0.37, -0.265); c.rotation.set(0, 0, 0); const ws = new THREE.Vector3(); hand.getWorldScale(ws); m.add(c); m.scale.copy(ws); hand.visible = false; }
    m.position.copy(o); g.scene.add(m); const SP = 19;
    this.list.push({ kind: 'cleaver', m, hand, v: new THREE.Vector3(dx / l * SP, dy / l * SP, dz / l * SP), t: 0, dist: 0, bounces: 0, back: false, hit: false, boss: z, spin: 0, SP });
    g.audio.play('whoosh', { vol: 1, pos: { x: o.x, y: o.y, z: o.z }, rate: 0.7 });
  }
  // ------------------------------------------------------------ The Unforsaken: the ground smash
  /** a crack runs across the ground from his fists to you, ripples and rubble flying along it; 30 damage if it catches you on the ground */
  shockwave(z) {
    const g = this.g, P = g.player, dx = P.x - z.p.x, dz = P.z - z.p.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l;
    const ox = z.p.x + fx * 4.2 * z.sc / 3.3, oz = z.p.z + fz * 4.2 * z.sc / 3.3;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.15, 28), new THREE.MeshBasicMaterial({ color: 0xc2ad8c, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(ox, 0.07, oz); ring.scale.set(2.4, 1.2, 1); ring.rotation.z = Math.atan2(fx, fz); g.scene.add(ring);
    this.list.push({ kind: 'wave', m: ring, ox, oz, fx, fz, d: 0, v: 17, maxD: Math.min(52, l + 14), hit: false, step: 0, t: 0, boss: z });
    g.audio.play('crash', { vol: 1, pos: { x: ox, y: 0.3, z: oz }, rate: 0.5 }); g.audio.play('smash', { vol: 1, pos: { x: ox, y: 0.3, z: oz }, rate: 0.4 }); g.shake(1.6, 0.1);
    g.gore.emerge(ox, oz, 2.4, true); g.gore.crackAt(ox, oz, 4.5);
  }
  updateWave(f, dt, P) {
    const g = this.g, U = UP; f.t += dt; f.d += f.v * dt; const x = f.ox + f.fx * f.d, z = f.oz + f.fz * f.d, px = -f.fz, pz = f.fx;
    f.m.position.set(x, 0.07, z); f.m.material.opacity = 0.5 * Math.max(0, 1 - f.d / f.maxD);
    while (f.step * 1.5 < f.d) {   // a new crack in the ground every 1.5 m, with a bigger one now and then, rubble and dust thrown up across the width of the wave
      f.step++; const cx = f.ox + f.fx * f.step * 1.5, cz = f.oz + f.fz * f.step * 1.5; g.gore.crackAt(cx + px * (Math.random() - 0.5) * 1.4, cz + pz * (Math.random() - 0.5) * 1.4, 2.2 + Math.random() * 2.2);
      for (let j = -2; j <= 2; j++) { const wx = cx + px * j * 0.9, wz = cz + pz * j * 0.9; g.gore.dust.burst(wx, 0.1, wz, U, 1, 1, 4, 70, 0.6, 1.4, 0.6, 1.3); if (Math.random() < 0.6) g.gore.rubble.burst(wx, 0.1, wz, U, 3, 3, 8, 60, 0.04, 0.11, 0.7, 1.4); }
      const dd = Math.hypot(P.x - cx, P.z - cz); g.shake(0.35 * Math.max(0, 1 - dd / 26), 0.08); if (f.step % 2 === 0) g.audio.play('rumble', { vol: 0.5, pos: { x: cx, y: 0.3, z: cz }, rate: 0.9, jitter: true });
    }
    const along = (P.x - f.ox) * f.fx + (P.z - f.oz) * f.fz, perp = Math.abs((P.x - f.ox) * px + (P.z - f.oz) * pz);
    if (!f.hit && !g.over && perp < 2.4 && Math.abs(along - f.d) < 1.9 && P.y < 0.9) { f.hit = true; g.hurtPlayer(30, x, z); g.shake(1.2, 0.15); g.hud.popup('THE GROUND SHOOK: -30', '#ffb070'); P.vy = Math.max(P.vy || 0, 5.5); P.grounded = false; }   // (jump when it reaches you and it passes under you)
    return f.d > f.maxD;
  }
  // ------------------------------------------------------------ The Warden: the net
  net(z) {
    const g = this.g, P = g.player, o = new THREE.Vector3(); this.handPos(z, o); o.y += 0.2;
    const SP = 15, dist = Math.hypot(P.x - o.x, P.z - o.z), t = dist / SP, tx = P.x + P.vel.x * t * 0.55, tz = P.z + P.vel.y * t * 0.55, ty = P.y + 1.0 + t * t, dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, l = Math.hypot(dx, dy, dz) || 1;
    const m = new THREE.Mesh(this.netGeo, this.netMat); m.position.copy(o); m.scale.setScalar(0.4); g.scene.add(m);
    this.list.push({ kind: 'net', m, v: new THREE.Vector3(dx / l * SP, dy / l * SP, dz / l * SP), t: 0, boss: z, grow: 0 });
    g.audio.play('whoosh', { vol: 0.9, pos: { x: o.x, y: o.y, z: o.z }, rate: 1.2 });
  }
  // ------------------------------------------------------------ The Reaper: the death cloud
  cloud(z) {
    const g = this.g, P = g.player, o = new THREE.Vector3(); this.mouthPos(z, o); const dx = P.x - o.x, dy = P.y + 1.0 - o.y, dz = P.z - o.z, l = Math.hypot(dx, dy, dz) || 1, SP = 10;
    this.list.push({ kind: 'cloud', m: null, p: o.clone(), v: new THREE.Vector3(dx / l * SP, dy / l * SP * 0.6, dz / l * SP), t: 0, r: 0.5, hit: false, boss: z });
    g.audio.play('hiss', { vol: 1, pos: { x: o.x, y: o.y, z: o.z }, rate: 0.5 });
  }

  update(dt) {
    const g = this.g, P = g.player, w = g.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]; f.t += dt; let dead = false;
      if (f.kind === 'wave') dead = this.updateWave(f, dt, P); else if (f.kind === 'cleaver') dead = this.updateCleaver(f, dt, P, w);
      else if (f.kind === 'net') dead = this.updateNet(f, dt, P, w);
      else dead = this.updateCloud(f, dt, P, w);
      if (dead) { if (f.m) g.scene.remove(f.m); if (f.hand) f.hand.visible = true; this.list.splice(i, 1); }   // (the cleaver is back in his hand)
    }
  }
  /** is the player's body (a vertical capsule) within r of this point? */
  touches(p, r, P) { return !this.g.over && (P.x - p.x) ** 2 + (P.z - p.z) ** 2 < r * r && p.y > P.y - 0.15 && p.y < P.eyeY + 0.25; }

  updateCleaver(f, dt, P, w) {
    const g = this.g, m = f.m, p = m.position, step = f.SP * dt; f.spin += dt * 20; m.lookAt(p.x + f.v.x, p.y + f.v.y, p.z + f.v.z); m.rotateX(f.spin);
    if (f.back) {   // on its way home: it homes in on the Butcher's hand
      const b = f.boss, h = this.handPos(b, new THREE.Vector3()); const dx = h.x - p.x, dy = h.y - p.y, dz = h.z - p.z, l = Math.hypot(dx, dy, dz) || 1;
      if (l < 1.0 || !b.alive) return true; f.v.set(dx / l * f.SP, dy / l * f.SP, dz / l * f.SP);
    }
    const out = this.out; w.rayAll(p.x, p.y, p.z, f.v.x / f.SP, f.v.y / f.SP, f.v.z / f.SP, step + 0.1, out);
    if (out.length && out[0].t < step + 0.05 && !f.back) {   // it hits a wall, a car, the ground: it bounces
      const h = out[0], n = new THREE.Vector3(h.nx, h.ny, h.nz), d = f.v.dot(n); f.v.addScaledVector(n, -2 * d); f.v.multiplyScalar(0.92); f.bounces++; p.addScaledVector(n, 0.12);
      g.gore.sparks.burst(p.x, p.y, p.z, n, 10, 3, 9, 70, 0.012, 0.03, 0.2, 0.5); g.audio.play('clank', { vol: 0.85, pos: { x: p.x, y: p.y, z: p.z }, rate: 1.1 + Math.random() * 0.3 }); f.SP = Math.hypot(f.v.x, f.v.y, f.v.z);
      if (f.bounces >= 3) { f.back = true; f.hit = false; }
    } else { p.x += f.v.x * dt; p.y += f.v.y * dt; p.z += f.v.z * dt; f.dist += step; }
    if (p.y < 0.12) { p.y = 0.12; f.v.y = Math.abs(f.v.y) * 0.8; }
    if (!f.back && f.dist > 24) { f.back = true; f.hit = false; }   // out of range: it comes back
    if (!f.hit && this.touches(p, 0.6, P)) { f.hit = true; g.hurtPlayer(BOSS_SPECIAL.butcher.dmg, p.x - f.v.x, p.z - f.v.z); g.gore.splat({ x: P.x, y: 0.03, z: P.z }, UP, 0.8, true); g.audio.play('flesh', { vol: 0.9, jitter: true }); }
    return f.t > 9;
  }
  updateNet(f, dt, P, w) {
    const g = this.g, m = f.m, p = m.position; f.grow = Math.min(1, f.t / 0.5); m.scale.setScalar(0.4 + 2.1 * f.grow); m.rotation.z += dt * 3; m.lookAt(p.x + f.v.x, p.y + f.v.y, p.z + f.v.z); m.rotateZ(f.t * 3);
    const ox = p.x, oy = p.y, oz = p.z; p.x += f.v.x * dt; p.y += f.v.y * dt - 0.0; p.z += f.v.z * dt; f.v.y -= 2.0 * dt;
    if (!g.over && (P.x - p.x) ** 2 + (P.z - p.z) ** 2 < 1.25 * 1.25 && p.y > P.y - 0.4 && p.y < P.eyeY + 0.6) {   // it wraps around you
      P.netT = BOSS_SPECIAL.warden.trap; g.hud.popup('NETTED! YOU CAN NOT MOVE', '#e8dcc0', 2.4); g.audio.play('clank', { vol: 0.6, rate: 0.6, jitter: true }); g.audio.play('flesh', { vol: 0.5, rate: 1.4 }); g.shake(0.5, 0.1); return true;
    }
    if (f.t > 3 || p.y < 0.05 || !w.los(ox, oy, oz, p.x, p.y, p.z)) { g.gore.dust.burst(p.x, Math.max(0.05, p.y), p.z, UP, 5, 0.5, 2, 70, 0.2, 0.5, 0.5, 1); return true; }   // a miss: it flops to the ground
    return false;
  }
  updateCloud(f, dt, P, w) {
    const g = this.g, p = f.p, ox = p.x, oy = p.y, oz = p.z; f.r = Math.min(2.0, 0.5 + f.t * 1.2); p.x += f.v.x * dt; p.y += f.v.y * dt; p.z += f.v.z * dt; f.v.multiplyScalar(1 - 0.18 * dt); f.v.y *= 1 - 0.8 * dt; if (p.y < 0.5) { p.y = 0.5; f.v.y = Math.abs(f.v.y); }
    // the cloud: a lot of black puffs along its length
    const q = g.gore.q.particles; if (g.gore.cloud) g.gore.cloud.burst(p.x, p.y, p.z, UP, Math.max(2, Math.round(7 * q)), 0, 1.2, 180, f.r * 0.9, f.r * 1.7, 0.9, 1.7);
    if (!f.hit && !g.over && (P.x - p.x) ** 2 + (P.z - p.z) ** 2 < (f.r + 0.4) ** 2 && p.y > P.y - 1.2 && p.y < P.eyeY + 1.2) {
      f.hit = true; P.poisonT = BOSS_SPECIAL.reaper.secs + 0.02; P.poisonDps = BOSS_SPECIAL.reaper.dps; P.poisonTick = 1; g.audio.play('cough', { vol: 0.8 }); g.shake(0.4, 0.08);
    }
    return f.t > 2.8 || !w.los(ox, oy, oz, p.x, p.y, p.z);
  }
}
