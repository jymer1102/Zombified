// Ballistics (hitscan with penetration + ricochet + tracers), grenades, explosions, barrels.
import * as THREE from 'three';
import { rand, clamp, lerp } from './util.js';

export const WEAPONS = {
  knife: { name: 'KNIFE', damage: 60, range: 2.2, rate: 2.2, auto: false, head: 3, melee: true },
  pistol: { name: 'PISTOL', damage: 36, range: 160, rate: 5, auto: false, head: 2.6, spread: 0.12, moveSpread: 1.0, bloom: 0.55, bloomMax: 3, bloomRec: 5, recoilP: 1.7, recoilY: 0.45, kick: 0.9, pens: 1, keep: 0.6, fallS: 30, fallE: 120, fallMin: 0.55, clip: 12, reserveMax: 120, reload: 1.5, noise: 40, shake: 0.03, muzzle: 0.8, tracer: 280, light: 14, casing: 'pistol', snd: 'pistol' },
  ar: { name: 'ASSAULT RIFLE', damage: 30, range: 200, rate: 9.5, auto: true, head: 2.2, spread: 0.22, moveSpread: 1.6, bloom: 0.32, bloomMax: 4.2, bloomRec: 6, recoilP: 0.95, recoilY: 0.5, kick: 0.6, pens: 2, keep: 0.7, fallS: 40, fallE: 150, fallMin: 0.55, clip: 30, reserveMax: 300, reload: 2.5, noise: 60, shake: 0.05, muzzle: 1.2, tracer: 340, light: 20, scoped: true, casing: 'rifle', snd: 'ar' },
  // pump shotgun: 9 pellets per shell, strong up close, useless at range, pumped between shots
  shotgun: { name: 'PUMP SHOTGUN', damage: 15, pellets: 9, range: 70, rate: 1.1, auto: false, head: 1.8, spread: 2.7, moveSpread: 1.4, bloom: 0.5, bloomMax: 1.2, bloomRec: 3, recoilP: 5.2, recoilY: 1.1, kick: 1.6, pens: 0, keep: 0.5, fallS: 8, fallE: 38, fallMin: 0.2, clip: 6, reserveMax: 36, reload: 3.4, noise: 85, shake: 0.14, muzzle: 1.7, tracer: 300, light: 26, casing: 'shell', snd: 'shotgun' },
  // bolt-action sniper: you can hold 7 rounds in total (5 in the rifle + 2 spare)
  sniper: { name: 'SNIPER RIFLE', damage: 260, range: 450, rate: 0.85, auto: false, head: 2.6, spread: 0.02, moveSpread: 4.5, bloom: 1.2, bloomMax: 2, bloomRec: 3, recoilP: 3.4, recoilY: 0.6, kick: 1.4, pens: 3, keep: 0.8, fallS: 150, fallE: 400, fallMin: 0.8, clip: 5, maxTotal: 7, reserveMax: 2, reload: 3.4, noise: 110, shake: 0.16, muzzle: 1.7, tracer: 700, light: 26, scoped: true, zoomFov: 13, pierceShield: true, casing: 'sniper', snd: 'sniper' },
  // minigun: spins up for half a second, then 20 rounds a second. Heavy: you walk slower while you hold it.
  minigun: { name: 'MINIGUN', damage: 20, range: 160, rate: 20, auto: true, head: 2, spread: 0.9, moveSpread: 2.4, bloom: 0.12, bloomMax: 3, bloomRec: 5, recoilP: 0.45, recoilY: 0.35, kick: 0.35, pens: 1, keep: 0.7, fallS: 30, fallE: 120, fallMin: 0.5, clip: 150, reserveMax: 450, reload: 5.5, noise: 75, shake: 0.06, muzzle: 1.1, tracer: 300, light: 18, casing: 'rifle', snd: 'minigun', spinup: 0.5 },
  // rocket launcher: you can hold 3 rockets in total (1 loaded + 2 spare)
  rpg: { name: 'RPG', damage: 700, radius: 9.5, speed: 40, range: 300, rate: 0.5, auto: false, head: 1, rocket: true, spread: 0.4, moveSpread: 2, bloom: 0, bloomMax: 0, bloomRec: 5, recoilP: 4, recoilY: 0.8, kick: 1.8, clip: 1, maxTotal: 3, reserveMax: 2, reload: 3.0, noise: 120, shake: 0.22, muzzle: 2.2, tracer: 0, light: 30, snd: 'rpg' },
};
/** how many more rounds of this weapon the player can pick up */
export function ammoRoom(type, a) { const W = WEAPONS[type]; return W.maxTotal ? Math.max(0, W.maxTotal - a.clip - a.res) : Math.max(0, W.reserveMax - a.res); }
const PEN = { wood: 0.35, glass: 0.1, metal: 0.06, concrete: 0.12 };
const ZONE = { head: null, torso: 1, arm: 0.7, leg: 0.75 };
const Z = new THREE.Vector3(0, 0, 1);

export function randomCone(dx, dy, dz, deg, out) {
  if (deg <= 0.001) { out.set(dx, dy, dz); return out; }
  const d = new THREE.Vector3(dx, dy, dz), up = Math.abs(dy) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const r = new THREE.Vector3().crossVectors(up, d).normalize(), u = new THREE.Vector3().crossVectors(d, r), a = Math.sqrt(Math.random()) * Math.tan(deg * Math.PI / 180), b = Math.random() * Math.PI * 2;
  return out.copy(d).addScaledVector(r, Math.cos(b) * a).addScaledVector(u, Math.sin(b) * a).normalize();
}

export class Combat {
  constructor(game) {
    this.g = game; this.tracers = []; this.free = []; this.grenades = []; this.wh = []; this.zh = []; this.set = new Set();
    this.tGeo = new THREE.BoxGeometry(1, 1, 1); this.tMat = new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.gGeo = new THREE.SphereGeometry(0.07, 10, 8); this.gMat = new THREE.MeshStandardMaterial({ color: 0x28381c, roughness: 0.5, metalness: 0.4 });
    this.rockets = []; this._ro = new THREE.Vector3();
    const rb = new THREE.CylinderGeometry(0.045, 0.045, 0.7, 10); rb.rotateX(Math.PI / 2); const rn = new THREE.ConeGeometry(0.08, 0.26, 10); rn.rotateX(-Math.PI / 2); rn.translate(0, 0, -0.48);
    const rf = new THREE.BoxGeometry(0.2, 0.01, 0.12); rf.translate(0, 0, 0.3); const rf2 = rf.clone(); rf2.rotateZ(Math.PI / 2);
    this.rGeo = [rb, rn, rf, rf2]; this.rMat = [new THREE.MeshStandardMaterial({ color: 0x4a5a34, roughness: 0.5, metalness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xb02a18, roughness: 0.4, metalness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.6 }), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.6 })];
  }

  // ----- rocket launcher -----
  fireRocket(origin, dir, W) {
    const g = this.g, m = new THREE.Group(); this.rGeo.forEach((geo, i) => m.add(new THREE.Mesh(geo, this.rMat[i]))); m.position.copy(origin); m.lookAt(origin.clone().add(dir)); g.scene.add(m);
    this.rockets.push({ m, p: origin.clone(), v: dir.clone().multiplyScalar(W.speed), t: 0, W }); g.audio.play('rpg', { vol: 0.9, jitter: false });
  }
  updateRockets(dt) {
    const g = this.g, w = g.world;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t += dt; r.v.y -= 2.5 * dt; const step = r.v.length() * dt, dx = r.v.x / (step / dt), dy = r.v.y / (step / dt), dz = r.v.z / (step / dt);
      let hitT = Infinity, hitZ = null;
      this.wh.length = 0; w.rayAll(r.p.x, r.p.y, r.p.z, dx, dy, dz, step + 0.25, this.wh); for (const h of this.wh) { if (h.c.car && h.c.car.state === 'carried') continue; if (h.t < hitT) hitT = h.t; }
      this.zh.length = 0; g.zombies.rayAll(r.p.x, r.p.y, r.p.z, dx, dy, dz, step + 0.25, this.zh); for (const h of this.zh) if (h.t < hitT) { hitT = h.t; hitZ = h.zombie; }
      if (r.p.y + r.v.y * dt <= 0.05) hitT = Math.min(hitT, Math.max(0, (r.p.y - 0.05) / Math.max(1e-4, -dy)));
      if (hitT !== Infinity) { const c = { x: r.p.x + dx * hitT, y: r.p.y + dy * hitT, z: r.p.z + dz * hitT }; g.scene.remove(r.m); this.rockets.splice(i, 1); this.explode(c, r.W.radius, r.W.damage); continue; }
      r.p.addScaledVector(r.v, dt); r.m.position.copy(r.p); r.m.lookAt(this._ro.copy(r.p).add(r.v));
      g.gore.smoke.burst(r.p.x, r.p.y, r.p.z, new THREE.Vector3(-dx, -dy, -dz), 2, 0.2, 0.8, 18, 0.1, 0.2, 0.7, 1.3); g.gore.fire.burst(r.p.x - dx * 0.35, r.p.y - dy * 0.35, r.p.z - dz * 0.35, new THREE.Vector3(-dx, -dy, -dz), 1, 1, 3, 10, 0.12, 0.2, 0.12, 0.25);
      if (r.t > 6) { g.scene.remove(r.m); this.rockets.splice(i, 1); }
    }
  }

  // ----- tracer -----
  tracer(a, b, speed) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, dist = Math.hypot(dx, dy, dz); if (dist < 3) return;
    const m = this.free.pop() || new THREE.Mesh(this.tGeo, this.tMat); m.frustumCulled = false; this.g.scene.add(m);
    const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist); m.quaternion.setFromUnitVectors(Z, dir);
    this.tracers.push({ m, from: new THREE.Vector3(a.x, a.y, a.z), dir, dist, head: 0, speed, len: 16 });
  }

  /** Fires one bullet (no ricochets: a bullet either goes through thin material or stops). Returns {hit, killed, head}. */
  fire(origin, dir, W, mult = 1) {
    const g = this.g, res = { hit: false, killed: false, head: false }; this.set.clear();
    let ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z, remaining = W.range, travelled = 0, scale = mult, pens = W.pens;
    let from = g.player.muzzleWorld;
    for (let seg = 0; seg < 6 && remaining > 0.05; seg++) {
      const hits = []; this.wh.length = 0; g.world.rayAll(ox, oy, oz, dx, dy, dz, remaining, this.wh); for (const h of this.wh) hits.push(h);
      this.zh.length = 0; g.zombies.rayAll(ox, oy, oz, dx, dy, dz, remaining, this.zh); for (const h of this.zh) hits.push(h);
      hits.sort((a, b) => a.t - b.t);
      let end = { x: ox + dx * remaining, y: oy + dy * remaining, z: oz + dz * remaining }, stop = false, pass = false;
      for (const h of hits) {
        const px = ox + dx * h.t, py = oy + dy * h.t, pz = oz + dz * h.t;
        if (h.zombie) {
          const z = h.zombie; if (this.set.has(z)) continue; this.set.add(z);
          if (h.zone === 'shield') {      // a riot shield: soaks the bullet (the sniper punches through, weakened)
            z.hitShield(W.damage * scale, { x: px, y: py, z: pz }, { x: -dx, y: -dy, z: -dz }); res.hit = true; res.shield = true;
            if (W.pierceShield && pens > 0) { scale *= 0.5; pens--; continue; } end = { x: px, y: py, z: pz }; stop = true; break;
          }
          const dist = travelled + h.t, fall = lerp(1, W.fallMin, clamp((dist - W.fallS) / (W.fallE - W.fallS), 0, 1)), zm = h.zone === 'head' ? (z.big ? Math.min(W.head, 1.3) : W.head) : ZONE[h.zone];   // bosses are armoured around the head
          const dmg = W.damage * scale * fall * zm; const killed = z.applyHit({ damage: dmg, point: { x: px, y: py, z: pz }, normal: { x: -dx, y: -dy, z: -dz }, dir: { x: dx, y: dy, z: dz }, zone: h.zone, force: W.damage * 0.09 * scale });
          res.hit = true; if (killed) res.killed = true; if (h.zone === 'head') res.head = true; scale *= W.keep; pens--;
          if (pens < 0) { end = { x: px, y: py, z: pz }; stop = true; break; } continue;
        }
        const c = h.c; if (c.barrel) this.barrelHit(c.barrel, { x: px, y: py, z: pz }, { x: h.nx, y: h.ny, z: h.nz });
        const surf = c.surf;
        g.gore.impact({ x: px, y: py, z: pz }, { x: h.nx, y: h.ny, z: h.nz }, surf, { x: dx, y: dy, z: dz });
        const thick = h.t2 - h.t;
        if (pens > 0 && thick <= (PEN[surf] || 0) && !c.barrel) {
          const ex = ox + dx * h.t2, ey = oy + dy * h.t2, ez = oz + dz * h.t2; g.gore.exitHole({ x: ex, y: ey, z: ez }, { x: dx, y: dy, z: dz }, surf);
          travelled += h.t2; remaining -= h.t2; ox = ex + dx * 0.02; oy = ey + dy * 0.02; oz = ez + dz * 0.02; scale *= W.keep * 0.6; pens--; pass = true; break;
        }
        end = { x: px, y: py, z: pz }; stop = true; break;
      }
      if (pass) continue;
      this.tracer(from, end, W.tracer); break;
    }
    return res;
  }

  // One bullet opens a hole: small flames and fumes jet out of it, and 4 seconds later the barrel goes up.
  barrelHit(b, pt, n) {
    if (b.fuse >= 0 || b.c.dead) return;
    let hx = pt.x, hy = pt.y, hz = pt.z, nx = n.x, ny = n.y, nz = n.z;
    if (Math.abs(n.y) < 0.5) { const a = Math.atan2(pt.z - b.z, pt.x - b.x); nx = Math.cos(a); nz = Math.sin(a); ny = 0.2; hx = b.x + nx * 0.3; hz = b.z + nz * 0.3; hy = clamp(pt.y, b.y - 0.35, b.y + 0.35); }
    else { nx = 0; ny = Math.sign(n.y) || 1; nz = 0; const dx = hx - b.x, dz = hz - b.z, d = Math.hypot(dx, dz); if (d > 0.22) { hx = b.x + dx / d * 0.22; hz = b.z + dz / d * 0.22; } }
    const l = Math.hypot(nx, ny, nz) || 1; b.leak = { x: hx, y: hy, z: hz, n: new THREE.Vector3(nx / l, ny / l, nz / l), t: 0 }; b.fuse = b.fuseMax = 4;
    this.g.audio.play('hiss', { vol: 0.8, pos: { x: b.x, y: b.y, z: b.z }, jitter: false });
  }

  // ----- grenades & explosions -----
  throwGrenade(pos, vel) {
    const m = new THREE.Mesh(this.gGeo, this.gMat); m.castShadow = true; m.position.copy(pos); this.g.scene.add(m);
    this.grenades.push({ m, p: pos.clone(), v: vel.clone(), t: 0 });
  }
  explode(c, R, maxDmg) {
    const g = this.g; g.gore.explosion(c, R); g.shake(0.6, 0.35); g.zombies.noise(c.x, c.z, 110);
    for (const z of g.zombies.list) {
      if (!z.alive) continue; const zx = z.p.x, zy = z.p.y + (z.sc || 1), zz = z.p.z, d = Math.hypot(zx - c.x, zy - c.y, zz - c.z); if (d > R) continue;
      const k = clamp(1 - d / R, 0, 1); let dmg = maxDmg * k * k * 1.6; if (!g.world.los(c.x, c.y + 0.2, c.z, zx, zy, zz)) dmg *= 0.2; if (dmg < 5) continue;
      const l = d || 1, ux = (zx - c.x) / l, uy = (zy - c.y) / l + 0.3, uz = (zz - c.z) / l, ul = Math.hypot(ux, uy, uz);
      z.applyHit({ damage: dmg, point: { x: zx, y: zy, z: zz }, dir: { x: ux / ul, y: uy / ul, z: uz / ul }, normal: { x: 0, y: 1, z: 0 }, zone: 'torso', explosion: true, force: lerp(2, 8, k) });
    }
    for (const b of g.world.barrels) if (!b.c.dead && b.explosive && (b.fuse < 0 || b.fuse > 0.4) && Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) < R) { b.fuse = 0.12 + Math.random() * 0.2; b.leak = null; }
    const P = g.player, dp = Math.hypot(P.x - c.x, P.y + 1 - c.y, P.z - c.z);
    if (dp < R) { const k = 1 - dp / R; if (g.world.los(c.x, c.y + 0.2, c.z, P.x, P.y + 1, P.z)) g.hurtPlayer(Math.round(75 * k * k + 10 * k), c.x, c.z); }
  }

  update(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]; t.head += t.speed * dt; const tail = Math.max(0, t.head - t.len), head = Math.min(t.head, t.dist);
      if (tail >= t.dist) { this.g.scene.remove(t.m); this.free.push(t.m); this.tracers.splice(i, 1); continue; }
      const mid = (tail + head) / 2, len = Math.max(0.05, head - tail); t.m.position.copy(t.from).addScaledVector(t.dir, mid); t.m.scale.set(0.022, 0.022, len);
    }
    const w = this.g.world;
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const gr = this.grenades[i]; gr.t += dt; gr.v.y -= 20 * dt; gr.p.addScaledVector(gr.v, dt);
      const ground = w.groundAt(gr.p.x, gr.p.z, 0.08, gr.p.y + 0.2);
      if (gr.p.y < ground + 0.07) { gr.p.y = ground + 0.07; if (Math.abs(gr.v.y) > 1.5) this.g.audio.play('shell', { vol: 0.5, pos: gr.p, rate: 0.5 }); gr.v.y *= -0.35; gr.v.x *= 0.7; gr.v.z *= 0.7; }
      const tmp = { x: gr.p.x, z: gr.p.z }; if (w.resolve(tmp, 0.1, gr.p.y - 0.05, 0.15)) { gr.v.x *= -0.4; gr.v.z *= -0.4; gr.p.x = tmp.x; gr.p.z = tmp.z; }
      gr.m.position.copy(gr.p); gr.m.rotation.x += dt * 8; gr.m.rotation.z += dt * 5;
      if (gr.t >= 3) { this.g.scene.remove(gr.m); this.grenades.splice(i, 1); this.explode(gr.p, 9, 450); }
    }
    this.updateRockets(dt);
    for (const b of w.barrels) {
      if (b.c.dead || b.fuse < 0) continue;
      const L = b.leak;
      if (L) {
        const p = clamp(1 - b.fuse / (b.fuseMax || 4), 0, 1); L.t -= dt;
        if (L.t <= 0) {
          L.t = lerp(0.07, 0.022, p); const gr = this.g.gore, up = L.n;
          gr.fire.burst(L.x, L.y, L.z, up, 1, 1.0 + 2.2 * p, 2.4 + 3 * p, 14, 0.09 + 0.08 * p, 0.17 + 0.16 * p, 0.2, 0.45);
          if (Math.random() < 0.55) gr.smoke.burst(L.x + up.x * 0.1, L.y + up.y * 0.1, L.z + up.z * 0.1, up, 1, 0.5, 1.4, 24, 0.07, 0.14, 0.7, 1.3);
          if (p > 0.5 && Math.random() < 0.3) gr.sparks.burst(L.x, L.y, L.z, up, 2, 2, 6, 35, 0.01, 0.02, 0.2, 0.5);
        }
        if (b.fuse < 1) { const k = (1 - b.fuse) * 0.025; b.mesh.position.x = b.x + Math.sin(b.fuse * 90) * k; b.mesh.position.z = b.z + Math.cos(b.fuse * 77) * k; }   // it starts to shake
      } else this.g.gore.fire.burst(b.x, b.y + 0.5, b.z, new THREE.Vector3(0, 1, 0), 1, 1, 3, 20, 0.4, 0.8, 0.3, 0.5);
      b.fuse -= dt; if (b.fuse <= 0) { b.c.dead = true; b.mesh.visible = false; this.explode({ x: b.x, y: b.y, z: b.z }, 7, 380); }
    }
  }
}
