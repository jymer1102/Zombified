// Ballistics (hitscan with penetration + ricochet + tracers), grenades, explosions, barrels.
import * as THREE from 'three';
import { rand, clamp, lerp } from './util.js';

export const WEAPONS = {
  knife: { name: 'KNIFE', damage: 60, range: 2.2, rate: 2.2, auto: false, head: 3, melee: true },
  pistol: { name: 'PISTOL', damage: 36, range: 160, rate: 5, auto: false, head: 2.6, spread: 0.12, moveSpread: 1.0, bloom: 0.55, bloomMax: 3, bloomRec: 5, recoilP: 1.7, recoilY: 0.45, kick: 0.9, pens: 1, keep: 0.6, fallS: 30, fallE: 120, fallMin: 0.55, clip: 12, reserveMax: 120, reload: 1.5, noise: 40, shake: 0.03, muzzle: 0.8, tracer: 280, light: 14 },
  ar: { name: 'ASSAULT RIFLE', damage: 30, range: 200, rate: 9.5, auto: true, head: 2.2, spread: 0.22, moveSpread: 1.6, bloom: 0.32, bloomMax: 4.2, bloomRec: 6, recoilP: 0.95, recoilY: 0.5, kick: 0.6, pens: 2, keep: 0.7, fallS: 40, fallE: 150, fallMin: 0.55, clip: 30, reserveMax: 300, reload: 2.5, noise: 60, shake: 0.05, muzzle: 1.2, tracer: 340, light: 20 },
};
const PEN = { wood: 0.35, glass: 0.1, metal: 0.06, concrete: 0.12 };
const RICO = { metal: 0.55, concrete: 0.22, wood: 0.04 };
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
  }

  // ----- tracer -----
  tracer(a, b, speed) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, dist = Math.hypot(dx, dy, dz); if (dist < 3) return;
    const m = this.free.pop() || new THREE.Mesh(this.tGeo, this.tMat); m.frustumCulled = false; this.g.scene.add(m);
    const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist); m.quaternion.setFromUnitVectors(Z, dir);
    this.tracers.push({ m, from: new THREE.Vector3(a.x, a.y, a.z), dir, dist, head: 0, speed, len: 16 });
  }

  /** Fires one bullet. Returns {hit, killed, head}. */
  fire(origin, dir, W, mult = 1) {
    const g = this.g, res = { hit: false, killed: false, head: false }; this.set.clear();
    let ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z, remaining = W.range, travelled = 0, scale = mult, pens = W.pens;
    let from = g.player.muzzleWorld;
    for (let seg = 0; seg < 6 && remaining > 0.05; seg++) {
      const hits = []; this.wh.length = 0; g.world.rayAll(ox, oy, oz, dx, dy, dz, remaining, this.wh); for (const h of this.wh) hits.push(h);
      this.zh.length = 0; g.zombies.rayAll(ox, oy, oz, dx, dy, dz, remaining, this.zh); for (const h of this.zh) hits.push(h);
      hits.sort((a, b) => a.t - b.t);
      let end = { x: ox + dx * remaining, y: oy + dy * remaining, z: oz + dz * remaining }, stop = false, redirect = false, pass = false;
      for (const h of hits) {
        const px = ox + dx * h.t, py = oy + dy * h.t, pz = oz + dz * h.t;
        if (h.zombie) {
          const z = h.zombie; if (this.set.has(z)) continue; this.set.add(z);
          const dist = travelled + h.t, fall = lerp(1, W.fallMin, clamp((dist - W.fallS) / (W.fallE - W.fallS), 0, 1)), zm = h.zone === 'head' ? W.head : ZONE[h.zone];
          const dmg = W.damage * scale * fall * zm; const killed = z.applyHit({ damage: dmg, point: { x: px, y: py, z: pz }, normal: { x: -dx, y: -dy, z: -dz }, dir: { x: dx, y: dy, z: dz }, zone: h.zone, force: W.damage * 0.09 * scale });
          res.hit = true; if (killed) res.killed = true; if (h.zone === 'head') res.head = true; scale *= W.keep; pens--;
          if (pens < 0) { end = { x: px, y: py, z: pz }; stop = true; break; } continue;
        }
        const c = h.c; if (c.barrel) { this.barrelHit(c.barrel, W.damage * scale); }
        const surf = c.surf, cosA = -(dx * h.nx + dy * h.ny + dz * h.nz), angle = Math.acos(clamp(cosA, -1, 1)) * 180 / Math.PI;
        g.gore.impact({ x: px, y: py, z: pz }, { x: h.nx, y: h.ny, z: h.nz }, surf, { x: dx, y: dy, z: dz });
        if (angle > 72 && Math.random() < (RICO[surf] || 0)) {
          let rx = dx - 2 * (dx * h.nx + dy * h.ny + dz * h.nz) * h.nx + rand(-0.06, 0.06), ry = dy - 2 * (dx * h.nx + dy * h.ny + dz * h.nz) * h.ny + rand(-0.06, 0.06), rz = dz - 2 * (dx * h.nx + dy * h.ny + dz * h.nz) * h.nz + rand(-0.06, 0.06); const l = Math.hypot(rx, ry, rz); rx /= l; ry /= l; rz /= l;
          this.tracer(from, { x: px, y: py, z: pz }, W.tracer); from = { x: px, y: py, z: pz }; travelled += h.t; remaining = (remaining - h.t) * 0.6;
          ox = px + h.nx * 0.03; oy = py + h.ny * 0.03; oz = pz + h.nz * 0.03; dx = rx; dy = ry; dz = rz; scale *= 0.45; g.audio.play('ricochet', { vol: 0.9, pos: { x: px, y: py, z: pz }, rate: rand(0.9, 1.3) }); redirect = true; break;
        }
        const thick = h.t2 - h.t;
        if (pens > 0 && thick <= (PEN[surf] || 0) && !c.barrel) {
          const ex = ox + dx * h.t2, ey = oy + dy * h.t2, ez = oz + dz * h.t2; g.gore.exitHole({ x: ex, y: ey, z: ez }, { x: dx, y: dy, z: dz }, surf);
          travelled += h.t2; remaining -= h.t2; ox = ex + dx * 0.02; oy = ey + dy * 0.02; oz = ez + dz * 0.02; scale *= W.keep * 0.6; pens--; pass = true; break;
        }
        end = { x: px, y: py, z: pz }; stop = true; break;
      }
      if (redirect || pass) continue;
      this.tracer(from, end, W.tracer); break;
    }
    return res;
  }

  barrelHit(b, dmg) { if (b.fuse >= 0 || b.c.dead) return; b.hp -= dmg; if (b.hp <= 0 && b.explosive) b.fuse = 0.05; else if (b.hp <= 0) { /* plain barrel just takes bullets */ } }

  // ----- grenades & explosions -----
  throwGrenade(pos, vel) {
    const m = new THREE.Mesh(this.gGeo, this.gMat); m.castShadow = true; m.position.copy(pos); this.g.scene.add(m);
    this.grenades.push({ m, p: pos.clone(), v: vel.clone(), t: 0 });
  }
  explode(c, R, maxDmg) {
    const g = this.g; g.gore.explosion(c, R); g.shake(0.6, 0.35); g.zombies.noise(c.x, c.z, 110);
    for (const z of g.zombies.list) {
      if (!z.alive) continue; const zx = z.p.x, zy = z.p.y + 1, zz = z.p.z, d = Math.hypot(zx - c.x, zy - c.y, zz - c.z); if (d > R) continue;
      const k = clamp(1 - d / R, 0, 1); let dmg = maxDmg * k * k * 1.6; if (!g.world.los(c.x, c.y + 0.2, c.z, zx, zy, zz)) dmg *= 0.2; if (dmg < 5) continue;
      const l = d || 1, ux = (zx - c.x) / l, uy = (zy - c.y) / l + 0.3, uz = (zz - c.z) / l, ul = Math.hypot(ux, uy, uz);
      z.applyHit({ damage: dmg, point: { x: zx, y: zy, z: zz }, dir: { x: ux / ul, y: uy / ul, z: uz / ul }, normal: { x: 0, y: 1, z: 0 }, zone: 'torso', explosion: true, force: lerp(2, 8, k) });
    }
    for (const b of g.world.barrels) if (!b.c.dead && b.explosive && b.fuse < 0 && Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) < R) b.fuse = 0.12 + Math.random() * 0.2;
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
    for (const b of w.barrels) {
      if (b.c.dead || b.fuse < 0) continue;
      this.g.gore.fire.burst(b.x, b.y + 0.5, b.z, new THREE.Vector3(0, 1, 0), 1, 1, 3, 20, 0.4, 0.8, 0.3, 0.5);
      b.fuse -= dt; if (b.fuse <= 0) { b.c.dead = true; b.mesh.visible = false; this.explode({ x: b.x, y: b.y, z: b.z }, 7, 380); }
    }
  }
}
