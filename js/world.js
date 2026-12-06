// Procedural night-time street arena: geometry (merged for speed), colliders, lamps, pickups, stairs, navigation grid.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng, clamp, TAU } from './util.js';
import { signCanvas, ctex } from './textures.js';

export const FH = 3.3;      // floor height
export const HALF = 48;     // arena half-size
const CELL = 0.5, NAV_N = 200, NAV_O = -50;

// ---------------- ray / box ----------------
const _hit = { t: 0, t2: 0, nx: 0, ny: 0, nz: 0 };
export function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity, nx = 0, ny = 0, nz = 0;
  if (dx !== 0) { const i = 1 / dx; let t1 = (b.x0 - ox) * i, t2 = (b.x1 - ox) * i, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > tmin) { tmin = t1; nx = s; ny = 0; nz = 0; } if (t2 < tmax) tmax = t2; }
  else if (ox < b.x0 || ox > b.x1) return null;
  if (dy !== 0) { const i = 1 / dy; let t1 = (b.y0 - oy) * i, t2 = (b.y1 - oy) * i, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > tmin) { tmin = t1; nx = 0; ny = s; nz = 0; } if (t2 < tmax) tmax = t2; }
  else if (oy < b.y0 || oy > b.y1) return null;
  if (dz !== 0) { const i = 1 / dz; let t1 = (b.z0 - oz) * i, t2 = (b.z1 - oz) * i, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = s; } if (t2 < tmax) tmax = t2; }
  else if (oz < b.z0 || oz > b.z1) return null;
  if (tmax < 0 || tmin > tmax) return null;
  _hit.t = tmin < 0 ? 0 : tmin; _hit.t2 = tmax; _hit.nx = nx; _hit.ny = ny; _hit.nz = nz; return _hit;
}

const SURF = { concrete: 'concrete', asphalt: 'concrete', brick: 'concrete', plaster: 'concrete', roof: 'concrete', sidewalk: 'concrete', wood: 'wood', crate: 'wood', metal: 'metal', rust: 'metal', carpaint: 'metal', barrelRed: 'metal', barrelGray: 'metal', rubber: 'concrete', bulb: 'metal', dark: 'metal' };

class Nav {
  constructor() { this.b0 = new Uint8Array(NAV_N * NAV_N); this.b1 = new Uint8Array(NAV_N * NAV_N).fill(1); }
  cell(v) { return clamp(Math.floor((v - NAV_O) / CELL), 0, NAV_N - 1); }
  center(i) { return NAV_O + (i + 0.5) * CELL; }
  idx(x, z) { return this.cell(z) * NAV_N + this.cell(x); }
  // block every cell whose centre lies inside the box grown by pad (zombie radius)
  markBox(arr, c, pad, val) {
    const lo = (v) => Math.ceil((v - NAV_O) / CELL - 0.5), hi = (v) => Math.floor((v - NAV_O) / CELL - 0.5);
    const x0 = clamp(lo(c.x0 - pad), 0, NAV_N - 1), x1 = clamp(hi(c.x1 + pad), 0, NAV_N - 1), z0 = clamp(lo(c.z0 - pad), 0, NAV_N - 1), z1 = clamp(hi(c.z1 + pad), 0, NAV_N - 1);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) arr[z * NAV_N + x] = val;
  }
  freeNear(arr, x, z) {
    const ci = this.cell(x), cj = this.cell(z);
    for (let r = 0; r <= 8; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; const i = ci + dx, j = cj + dz; if (i < 0 || j < 0 || i >= NAV_N || j >= NAV_N) continue; if (!arr[j * NAV_N + i]) return j * NAV_N + i;
    }
    return -1;
  }
  bfs(blocked, src) {
    const dist = new Int16Array(NAV_N * NAV_N).fill(32767); if (src < 0) return dist;
    const q = new Int32Array(NAV_N * NAV_N); let h = 0, t = 0; dist[src] = 0; q[t++] = src;
    while (h < t) {
      const cur = q[h++], cx = cur % NAV_N, cz = (cur / NAV_N) | 0, d = dist[cur] + 1;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= NAV_N || nz >= NAV_N) continue;
        const ni = nz * NAV_N + nx; if (blocked[ni] || dist[ni] <= d) continue;
        if (dx && dz && (blocked[cz * NAV_N + nx] || blocked[nz * NAV_N + cx])) continue;
        dist[ni] = d; q[t++] = ni;
      }
    }
    return dist;
  }
  // direction toward the neighbouring cell with the smallest distance value; false if none is better
  dir(dist, x, z, out) {
    const cx = this.cell(x), cz = this.cell(z); let best = dist[cz * NAV_N + cx], bx = 0, bz = 0, found = false;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue; const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= NAV_N || nz >= NAV_N) continue;
      const d = dist[nz * NAV_N + nx]; if (d < best) { best = d; bx = dx; bz = dz; found = true; }
    }
    if (!found) return false;
    const tx = this.center(cx + bx), tz = this.center(cz + bz); const vx = tx - x, vz = tz - z, l = Math.hypot(vx, vz) || 1; out.x = vx / l; out.z = vz / l; return true;
  }
}

export class World {
  constructor(scene, T, S, level, quality) {
    this.scene = scene; this.T = T; this.S = S; this.level = level; this.q = quality;
    this.rng = new Rng(1337 + level * 91);
    this.group = new THREE.Group(); scene.add(this.group);
    this.colliders = []; this.grid = new Map(); this.stamp = 0;
    this.batches = {}; this.mats = this.makeMaterials();
    this.lamps = []; this.pickups = []; this.signs = []; this.barrels = []; this.spawn = []; this.stairs = []; this.slabRects = [];
    this.interiors = []; this.playerStart = { x: 0, y: 0, z: -44 };
    this.lightPool = []; this.lightTimer = 0; this.shadowBudget = 0;
    const n = quality.lights; for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 16, 1.6); l.userData.slot = i; scene.add(l); this.lightPool.push(l); }
    this.nav = new Nav(); this.build();
  }

  makeMaterials() {
    const T = this.T, m = {};
    const std = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t ? t.map : null, bumpMap: t ? t.bump : null, bumpScale: o.bump ?? 1.2, roughness: o.r ?? 0.85, metalness: o.m ?? 0, color: o.c ?? 0xffffff });
    m.concrete = std(T.concrete); m.roof = std(T.concrete, { c: 0x777788 }); m.sidewalk = std(T.concrete, { c: 0xe0d8cc, r: 0.8 });
    m.asphalt = std(T.asphalt, { r: 0.42, m: 0.08, bump: 0.8 }); m.brick = std(T.brick, { bump: 2 }); m.plaster = std(T.plaster, { r: 0.95 });
    m.wood = std(T.wood); m.crate = std(T.crate); m.metal = std(T.metal, { r: 0.45, m: 0.7 }); m.rust = std(T.rust, { r: 0.7, m: 0.4 });
    m.carpaint = std(T.metal, { r: 0.3, m: 0.6, c: 0x4a6d96 }); m.rubber = std(null, { c: 0x080808, r: 0.9 });
    m.barrelRed = std(T.metal, { r: 0.4, m: 0.6, c: 0xd02010 }); m.barrelGray = std(T.metal, { r: 0.5, m: 0.7, c: 0x889088 });
    m.bulb = new THREE.MeshBasicMaterial({ color: 0xffe2a8 }); m.dark = std(null, { c: 0x111111, r: 0.6, m: 0.5 });
    return m;
  }

  // ---------------- collision grid ----------------
  addCollider(c) {
    c.id = this.colliders.length; c.dead = false; c.stamp = -1; this.colliders.push(c);
    const x0 = Math.floor((c.x0 + 60) / 4), x1 = Math.floor((c.x1 + 60) / 4), z0 = Math.floor((c.z0 + 60) / 4), z1 = Math.floor((c.z1 + 60) / 4);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = z * 64 + x; let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(c); }
    return c;
  }
  query(x0, z0, x1, z1, fn) {
    this.stamp++;
    for (let z = Math.floor((z0 + 60) / 4); z <= Math.floor((z1 + 60) / 4); z++) for (let x = Math.floor((x0 + 60) / 4); x <= Math.floor((x1 + 60) / 4); x++) {
      const a = this.grid.get(z * 64 + x); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const c = a[i]; if (c.dead || c.stamp === this.stamp) continue; c.stamp = this.stamp; fn(c); }
    }
  }
  // push a vertical capsule (circle in XZ) out of everything that blocks it at this height
  resolve(p, r, feet, height) {
    let hit = false;
    this.query(p.x - r, p.z - r, p.x + r, p.z + r, (c) => {
      if (c.y1 <= feet + 0.38 || c.y0 >= feet + height) return;
      const nx = clamp(p.x, c.x0, c.x1), nz = clamp(p.z, c.z0, c.z1); let dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) return; hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b); if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r; }
    });
    return hit;
  }
  groundAt(x, z, r, feet) {
    let g = 0; this.query(x - r, z - r, x + r, z + r, (c) => {
      if (c.y1 > g && c.y1 <= feet + 0.42) { const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1); if ((x - nx) * (x - nx) + (z - nz) * (z - nz) < r * r) g = c.y1; }
    });
    return g;
  }
  ceilingAt(x, z, r, head) {
    let ce = 1e9; this.query(x - r, z - r, x + r, z + r, (c) => {
      if (c.y0 >= head - 0.05 && c.y0 < ce) { const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1); if ((x - nx) * (x - nx) + (z - nz) * (z - nz) < r * r) ce = c.y0; }
    });
    return ce;
  }
  // all collider hits along a ray, sorted by distance
  rayAll(ox, oy, oz, dx, dy, dz, maxT, out) {
    out.length = 0; const cs = this.colliders;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]; if (c.dead) continue; const h = rayBox(ox, oy, oz, dx, dy, dz, c); if (!h || h.t > maxT) continue;
      out.push({ t: h.t, t2: Math.min(h.t2, maxT + 5), c, nx: h.nx, ny: h.ny, nz: h.nz });
    }
    out.sort((a, b) => a.t - b.t); return out;
  }
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1, cs = this.colliders;
    for (let i = 0; i < cs.length; i++) { const c = cs[i]; if (c.dead || c.y1 < 0.3) continue; const h = rayBox(ax, ay, az, dx / d, dy / d, dz / d, c); if (h && h.t < d - 0.2) return false; }
    return true;
  }

  // ---------------- geometry batching ----------------
  box(mat, cx, cy, cz, w, h, d, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, m = o.uv || 2;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / m, uv.getY(i) * dims[f][1] / m); }
    if (o.ry) g.rotateY(o.ry); g.translate(cx, cy, cz); (this.batches[mat] || (this.batches[mat] = [])).push(g);
    if (o.collide === false) return null;
    const ry = o.ry || 0, ex = Math.abs(Math.cos(ry)) * w / 2 + Math.abs(Math.sin(ry)) * d / 2, ez = Math.abs(Math.sin(ry)) * w / 2 + Math.abs(Math.cos(ry)) * d / 2;
    return this.addCollider({ x0: cx - ex, x1: cx + ex, y0: cy - h / 2, y1: cy + h / 2, z0: cz - ez, z1: cz + ez, surf: o.surf || SURF[mat] || 'concrete' });
  }
  cyl(mat, x, y, z, r, h, o = {}) {
    const g = new THREE.CylinderGeometry(r, r, h, 12); g.translate(x, y, z); (this.batches[mat] || (this.batches[mat] = [])).push(g);
    if (o.collide === false) return null;
    return this.addCollider({ x0: x - r, x1: x + r, y0: y - h / 2, y1: y + h / 2, z0: z - r, z1: z + r, surf: SURF[mat] || 'metal' });
  }
  flush() {
    for (const k of Object.keys(this.batches)) {
      const g = mergeGeometries(this.batches[k], false); const m = new THREE.Mesh(g, this.mats[k]); m.castShadow = k !== 'bulb'; m.receiveShadow = true; this.group.add(m);
      this.batches[k].forEach((x) => x.dispose());
    }
    this.batches = {};
  }

  // ---------------- lamps ----------------
  lamp(x, y, z, o = {}) {
    const l = { x, y, z, color: new THREE.Color(o.color ?? 0xffd9a0), power: o.power ?? 1, range: o.range ?? 14, flicker: o.flicker || 'none', phase: Math.random() * 100, black: 0, f: 1, ground: !!o.ground, on: o.on !== false, glow: o.glow ?? 1.2 };
    this.lamps.push(l); return l;
  }
  updateLamp(l, dt, t) {
    if (!l.on) { l.f = 0; return; }
    let f = 1;
    if (l.flicker !== 'none') {
      if (l.black > 0) { l.black -= dt; f = 0; }
      else {
        const n = 0.5 + 0.5 * Math.sin(t * 9.1 + l.phase) * Math.sin(t * 3.7 + l.phase * 1.3);
        if (l.flicker === 'strobe') f = Math.sin(t * 22 + l.phase) > 0 ? 1 : 0.1;
        else if (l.flicker === 'dying') f = n < 0.45 ? 0.15 : 0.55 + n * 0.5;
        else if (l.flicker === 'subtle') f = 0.85 + n * 0.15;
        else f = 0.5 + n * 0.5;
        if (l.flicker !== 'subtle' && Math.random() < dt * 0.35) l.black = 0.05 + Math.random() * 0.22;
      }
    }
    l.f = f;
  }

  // ---------------- build ----------------
  build() {
    const r = this.rng;
    this.ground(); this.perimeter(); this.station();
    const g = [-30, 0, 30];
    for (const x of g) for (const z of g) {
      if (x === 0 && z === -30) continue;
      if (x === 0 && z === 0) { this.plaza(0, 0); continue; }
      this.box('sidewalk', x, 0.05, z, 25, 0.1, 25, { uv: 3 });
      this.building(x + r.range(-1.5, 1.5), z + r.range(-1.5, 1.5));
    }
    this.streetLamps(); this.cars(); this.barrelsAndClutter(); this.pickupsPass();
    this.flush(); this.makeGlow(); this.buildNav(); this.makeSpawns();
  }

  ground() {
    const g = new THREE.PlaneGeometry(HALF * 2 + 30, HALF * 2 + 30); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (HALF * 2 + 30) / 3, uv.getY(i) * (HALF * 2 + 30) / 3);
    const m = new THREE.Mesh(g, this.mats.asphalt); m.receiveShadow = true; this.group.add(m);
    this.addCollider({ x0: -HALF - 15, x1: HALF + 15, y0: -1, y1: 0, z0: -HALF - 15, z1: HALF + 15, surf: 'concrete' });
  }
  perimeter() {
    const h = 5, th = 1, L = HALF * 2 + 4;
    this.box('concrete', 0, h / 2, -HALF - th / 2, L, h, th, { uv: 3 }); this.box('concrete', 0, h / 2, HALF + th / 2, L, h, th, { uv: 3 });
    this.box('concrete', -HALF - th / 2, h / 2, 0, th, h, L, { uv: 3 }); this.box('concrete', HALF + th / 2, h / 2, 0, th, h, L, { uv: 3 });
    for (const [x, z] of [[-30, -47], [30, -47], [-47, 0], [47, 0], [0, 47], [-30, 47], [30, 47]]) this.lamp(x, 5.2, z, { color: 0xcfe0ff, power: 1.4, range: 26, flicker: this.rng.chance(0.4) ? 'dying' : 'none', ground: true });
  }

  station() {
    this.box('sidewalk', 0, 0.05, -30, 25, 0.1, 25, { uv: 3 });
    this.box('concrete', 0, 1.6, -36, 14, 3.2, 0.5); this.box('roof', 0, 3.35, -36.8, 14.6, 0.2, 2.2);
    this.box('concrete', -7, 1.6, -37.2, 0.4, 3.2, 2.4); this.box('concrete', 7, 1.6, -37.2, 0.4, 3.2, 2.4);
    this.sign(-3.2, 1.7, -35.72, 'PISTOL', 'pistol', 1000, 250); this.sign(3.2, 1.7, -35.72, 'ASSAULT RIFLE', 'ar', 2500, 400);
    this.lamp(0, 3.0, -37, { color: 0xb8ffc0, power: 1.4, range: 14, glow: 1.5 }); this.lamp(0, 3.0, -33.5, { power: 1, range: 12, flicker: 'subtle' });
    this.crate(-9, -34, 1.1); this.crate(-9.1, -32.8, 0.8); this.crate(9.5, -33, 1.0);
    this.barrier(-6, -26, 0); this.barrier(6, -26, 0); this.barrier(0, -24, Math.PI / 2);
  }
  sign(x, y, z, label, weapon, cost, refill) {
    const mat = new THREE.MeshStandardMaterial({ map: ctex(signCanvas(label, '$' + cost + '  [E]')), roughness: 0.6, emissive: 0x111111, emissiveMap: null });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), mat); m.position.set(x, y, z); m.rotation.y = Math.PI; this.group.add(m);
    this.box('dark', x, y, z + 0.08, 2.7, 1.4, 0.1, { collide: false });
    this.signs.push({ x, y, z, weapon, cost, refill, label, mesh: m });
    this.lamp(x + 1.1, y + 0.62, z - 0.15, { color: 0x30ff60, power: 0.12, range: 3, glow: 0.8 });
  }

  crate(x, z, s, y = 0) { this.box('crate', x, y + s / 2, z, s, s, s, { uv: 1 }); }
  barrier(x, z, ry) { this.box('concrete', x, 0.4, z, 2.6, 0.8, 0.55, { uv: 1.5, ry }); }
  barrel(x, z, explosive, y = 0) {
    const mat = explosive ? this.mats.barrelRed : this.mats.barrelGray;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14), mat); m.position.set(x, y + 0.45, z); m.castShadow = m.receiveShadow = true; this.group.add(m);
    const c = this.addCollider({ x0: x - 0.3, x1: x + 0.3, y0: y, y1: y + 0.9, z0: z - 0.3, z1: z + 0.3, surf: 'metal' });
    const b = { mesh: m, c, explosive, hp: 55, x, y: y + 0.45, z, fuse: -1 }; c.barrel = b; this.barrels.push(b);
  }

  // wall along axis direction (dx,dz) in {(±1,0),(0,±1)} with holes [{a,b,y0,y1}]
  wall(ox, oz, dx, dz, len, yBase, height, th, holes, mat, surf) {
    holes.sort((p, q) => p.a - q.a); let cur = 0;
    const piece = (a, b, y0, y1) => {
      if (b - a < 0.02 || y1 - y0 < 0.02) return; const m = (a + b) / 2, cx = ox + dx * m, cz = oz + dz * m;
      if (dx !== 0) this.box(mat, cx, yBase + (y0 + y1) / 2, cz, b - a, y1 - y0, th, { uv: 2.5, surf }); else this.box(mat, cx, yBase + (y0 + y1) / 2, cz, th, y1 - y0, b - a, { uv: 2.5, surf });
    };
    for (const h of holes) { piece(cur, h.a, 0, height); piece(h.a, h.b, 0, h.y0); piece(h.a, h.b, h.y1, height); cur = h.b; }
    piece(cur, len, 0, height);
  }

  building(cx, cz) {
    const r = this.rng, w = r.range(12, 17), d = r.range(10, 14), th = 0.3, floors = r.chance(0.45) ? 2 : 1;
    const wallMat = r.pick(['brick', 'brick', 'concrete', 'plaster']);
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    this.box('concrete', cx, 0.06, cz, w, 0.12, d, { uv: 2 });
    const sides = [{ ox: x0, oz: z0, dx: 1, dz: 0, len: w }, { ox: x1, oz: z0, dx: 0, dz: 1, len: d }, { ox: x1, oz: z1, dx: -1, dz: 0, len: w }, { ox: x0, oz: z1, dx: 0, dz: -1, len: d }];
    const doorSide = floors === 2 ? r.int(1, 4) : r.int(0, 4); let doorPos = null;   // 2-storey buildings keep their stairs on the south wall
    for (let f = 0; f < floors; f++) for (let s = 0; s < 4; s++) {
      const sd = sides[s], holes = []; let last = 0.8;
      if (f === 0 && s === doorSide) { const dc = r.range(sd.len * 0.3, sd.len * 0.7); holes.push({ a: dc - 0.85, b: dc + 0.85, y0: 0, y1: 2.4 }); doorPos = { x: sd.ox + sd.dx * dc, z: sd.oz + sd.dz * dc }; }
      const wins = r.int(1, 3);
      for (let k = 0; k < wins; k++) {
        const wc = r.range(last + 1.2, sd.len - 1.2); if (wc > sd.len - 1.2) break;
        if (holes.some((h) => wc + 1 > h.a - 1 && wc - 1 < h.b + 1)) continue;
        holes.push({ a: wc - 0.75, b: wc + 0.75, y0: 1.0, y1: 2.25 });
        if (r.chance(0.55)) { const px = sd.ox + sd.dx * wc, pz = sd.oz + sd.dz * wc, y = f * FH + 1.6; const alongX = sd.dx !== 0; this.box('wood', px, y + 0.25, pz, alongX ? 1.7 : 0.05, 0.18, alongX ? 0.05 : 1.7, { collide: false, uv: 1 }); this.box('wood', px, y - 0.15, pz, alongX ? 1.7 : 0.05, 0.18, alongX ? 0.05 : 1.7, { collide: false, uv: 1 }); }
        last = wc + 1.8;
      }
      this.wall(sd.ox, sd.oz, sd.dx, sd.dz, sd.len, f * FH, FH, th, holes, wallMat, 'concrete');
    }
    // upper floor, stairs
    let stair = null;
    if (floors === 2) {
      const sx = x0 + 3.2, sz = z0 + 1.8, steps = 16, run = 0.28, rise = (FH - 0.12) / steps, hx0 = sx - 0.05, hx1 = sx + steps * run + 0.05, hz0 = sz - 0.7, hz1 = sz + 0.7;
      const slab = (xa, xb, za, zb) => { if (xb - xa < 0.05 || zb - za < 0.05) return; this.box('concrete', (xa + xb) / 2, FH - 0.15, (za + zb) / 2, xb - xa, 0.3, zb - za); this.slabRects.push([xa, xb, za, zb]); };
      slab(x0, hx0, z0, z1); slab(hx1, x1, z0, z1); slab(hx0, hx1, z0, hz0); slab(hx0, hx1, hz1, z1);
      for (let i = 0; i < steps; i++) { const h = rise * (i + 1); this.box('concrete', sx + run * (i + 0.5), 0.12 + h / 2, sz, run, h, 1.2, { uv: 1 }); }
      stair = { bx: sx - 1.3, bz: sz, tx: sx + steps * run + 0.8, tz: sz, x0: sx, x1: sx + steps * run, z: sz, bounds: { x0, x1, z0, z1 } }; this.stairs.push(stair);
      this.lamp(sx + 5, FH - 0.0 + 2.9, sz + 0.3, { color: 0xffd9a0, power: 0.9, range: 12, flicker: r.chance(0.5) ? 'unstable' : 'none' });
    }
    this.box('roof', cx, floors * FH + 0.15, cz, w + 0.6, 0.3, d + 0.6, { uv: 3 });
    { const holes = []; const dc = r.range(2, w - 2); holes.push({ a: dc - 0.65, b: dc + 0.65, y0: 0, y1: 2.3 }); let pz = cz + r.range(-0.5, 1);
      if (doorPos && Math.abs(pz - doorPos.z) < 2.2 && (doorSide === 1 || doorSide === 3)) pz = clamp(doorPos.z + (doorPos.z > cz ? -2.6 : 2.6), z0 + 3.6, z1 - 2);   // never wall off a side door
      this.partitionZ = pz; this.wall(x0, pz, 1, 0, w, 0, FH, 0.2, holes, 'plaster', 'wood'); }
    // lamps + bulbs
    for (let f = 0; f < floors; f++) for (let k = 0; k < 2; k++) {
      const lx = cx + (k ? 1 : -1) * w * 0.22, lz = cz + r.range(-3, 3), ly = f * FH + FH - 0.2;
      this.box('bulb', lx, ly + 0.1, lz, 0.3, 0.06, 0.3, { collide: false });
      this.lamp(lx, ly - 0.15, lz, { color: new THREE.Color(1, r.range(0.75, 0.9), r.range(0.5, 0.7)), power: r.range(0.8, 1.2), range: 13, flicker: r.chance(0.55) ? r.pick(['unstable', 'unstable', 'dying', 'subtle']) : 'none', glow: 0.9 });
    }
    // props
    const nProps = r.int(5, 9);
    for (let i = 0; i < nProps; i++) {
      const f = floors === 2 ? r.int(0, 2) : 0, px = r.range(x0 + 1.2, x1 - 1.2), pz = r.range(z0 + 1.2, z1 - 1.2), y = f === 0 ? 0.12 : FH;
      if (stair && px < stair.x1 + 2.2 && px > x0 && pz > stair.z - 1.6 && pz < stair.z + 1.6) continue;
      if (Math.abs(pz - this.partitionZ) < 1.2) continue;
      if (doorPos && Math.hypot(px - doorPos.x, pz - doorPos.z) < 2.7) continue;   // keep the doorway clear
      switch (r.int(0, 5)) {
        case 0: this.crate(px, pz, r.range(0.7, 1.2), y); break;
        case 1: this.box('wood', px, y + 0.4, pz, 1.6, 0.8, 0.9, { uv: 1, ry: r.chance(0.5) ? 0 : Math.PI / 2 }); break;
        case 2: this.box('metal', px, y + 1, pz, 1.3, 2, 0.4, { uv: 1, ry: r.chance(0.5) ? 0 : Math.PI / 2 }); break;
        case 3: this.box('crate', px, y + 0.4, pz, 2, 0.8, 0.9, { uv: 1, ry: r.chance(0.5) ? 0 : Math.PI / 2 }); break;
        default: this.barrel(px, pz, r.chance(0.3), y);
      }
    }
    this.interiors.push({ x: cx, z: cz, floors, w, d, door: doorPos, doorSide });
    if (r.chance(0.8)) this.pickup(r.range(x0 + 1.5, x1 - 1.5), 0.12, r.range(z0 + 1.5, z1 - 1.5));
  }

  plaza(cx, cz) {
    const r = this.rng; this.box('sidewalk', cx, 0.05, cz, 25, 0.1, 25, { uv: 3 });
    this.box('rust', cx, 1.4, cz, 2.6, 2.4, 10.5, { uv: 2 }); this.box('metal', cx, 2.7, cz, 2.5, 0.1, 10.3, { collide: false });
    for (const zz of [-3.6, 3.6]) for (const xx of [-1.3, 1.3]) this.cyl('rubber', cx + xx, 0.5, cz + zz, 0.5, 0.4, { collide: false });
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3; this.barrel(cx + Math.cos(a) * 7.5, cz + Math.sin(a) * 7.5, i % 2 === 0); }
    for (let i = 0; i < 4; i++) this.crate(cx + r.range(-9, 9), cz + r.range(-9, 9), r.range(0.8, 1.3));
    this.lamp(cx, 6.5, cz, { power: 2, range: 20, flicker: 'dying', color: 0xffcf9a, ground: true });
  }

  streetLamps() {
    const pts = [];
    for (const z of [-36, -18, 0, 18, 36]) { pts.push([-13.5, z]); pts.push([13.5, z]); }
    pts.push([-44, -44], [44, -44], [-44, 44], [44, 44]);
    for (const [x, z] of pts) {
      this.cyl('metal', x, 3.5, z, 0.09, 7); const dir = x > 0 ? -1 : 1;
      this.box('metal', x + dir * 0.7, 6.9, z, 1.5, 0.1, 0.1, { collide: false }); this.box('bulb', x + dir * 1.35, 6.8, z, 0.6, 0.12, 0.3, { collide: false });
      const k = this.rng.next(); this.lamp(x + dir * 1.35, 6.6, z, { power: 1.6, range: 22, color: 0xffd29a, flicker: k < 0.4 ? this.rng.pick(['unstable', 'dying']) : 'none', on: k > 0.88 ? false : true, ground: true, glow: 1.6 });
    }
  }
  cars() {
    const r = this.rng, n = 8 + this.level;
    for (let i = 0; i < n; i++) {
      let x, z, alongX;
      if (r.chance(0.5)) { x = r.pick([-15, 15]) + r.range(-1.5, 1.5); z = r.range(-42, 42); alongX = false; } else { x = r.range(-42, 42); z = r.pick([-15, 15]) + r.range(-1.5, 1.5); alongX = true; }
      if (Math.hypot(x - this.playerStart.x, z - this.playerStart.z) < 9 || (Math.abs(x) < 14 && z < -22 && z > -40)) continue;
      const paint = r.pick(['carpaint', 'rust', 'carpaint']), L = 4.3, W = 1.8, ry = alongX ? Math.PI / 2 : 0;
      this.box(paint, x, 0.65, z, W, 0.8, L, { uv: 2, ry }); this.box(paint, x, 1.3, z, 1.65, 0.6, 2.2, { uv: 2, ry });
      for (const zz of [-1.4, 1.4]) for (const xx of [-0.9, 0.9]) { const px = alongX ? x + zz : x + xx, pz = alongX ? z + xx : z + zz; this.cyl('rubber', px, 0.33, pz, 0.33, 0.25, { collide: false }); }
      if (r.chance(0.25)) this.lamp(x, 0.7, z + (alongX ? 0 : 2.2), { color: 0xff2010, power: 0.5, range: 7, flicker: 'strobe', glow: 0.8 });
    }
  }
  barrelsAndClutter() {
    const r = this.rng;
    for (let i = 0; i < 6 + this.level * 2; i++) {
      let x = r.pick([-15, 15]) + r.range(-2.5, 2.5), z = r.range(-42, 42); if (r.chance(0.5)) { x = r.range(-42, 42); z = r.pick([-15, 15]) + r.range(-2.5, 2.5); }
      if (Math.hypot(x - this.playerStart.x, z - this.playerStart.z) < 8) continue; this.barrel(x, z, r.chance(0.45));
    }
    for (let i = 0; i < 14; i++) {
      const x = r.range(-44, 44), z = r.range(-44, 44); if (Math.hypot(x - this.playerStart.x, z - this.playerStart.z) < 8) continue;
      if (Math.abs(((x + 30) % 30 + 30) % 30 - 15) > 6 && Math.abs(((z + 30) % 30 + 30) % 30 - 15) > 6) continue;
      if (r.chance(0.5)) this.barrier(x, z, r.chance(0.5) ? 0 : Math.PI / 2); else this.crate(x, z, r.range(0.7, 1.2));
    }
  }
  pickupsPass() {
    const r = this.rng; this.pickup(-8, 0.1, -41, 'pistol'); this.pickup(8, 0.1, -41, 'grenade');
    for (let i = 0; i < 5 + this.level; i++) { let x = r.pick([-15, 15]) + r.range(-2, 2), z = r.range(-40, 40); if (r.chance(0.5)) { x = r.range(-40, 40); z = r.pick([-15, 15]) + r.range(-2, 2); } this.pickup(x, 0.1, z); }
  }
  pickup(x, y, z, type) {
    type = type || this.rng.pick(['pistol', 'ar', 'ar', 'grenade']);
    const g = new THREE.Group(); const col = type === 'grenade' ? 0x2d3b22 : 0x4c5632;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.24), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, metalness: 0.4 }));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: type === 'ar' ? 0xffd040 : 0x40ff60 }));
    g.add(body, strip); g.position.set(x, y + 0.2, z); g.castShadow = true; this.group.add(g);
    const amt = type === 'pistol' ? 24 : type === 'ar' ? 60 : 2;
    this.pickups.push({ mesh: g, type, amount: amt, x, y: y + 0.2, z, alive: true, seed: Math.random() * 10 });
    this.lamp(x, y + 0.4, z, { color: type === 'ar' ? 0xffd040 : 0x40ff60, power: 0.05, range: 3, glow: 0.7 });
  }

  // ---------------- glow sprites (instanced additive quads for every lamp) ----------------
  makeGlow() {
    const n = this.lamps.length;
    const mk = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mk(this.S.softWarm), n); this.glow.frustumCulled = false; this.glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const grounds = this.lamps.filter((l) => l.ground);
    this.puddles = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mk(this.S.softWarm), Math.max(1, grounds.length)); this.puddles.frustumCulled = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), p = new THREE.Vector3(), s = new THREE.Vector3();
    grounds.forEach((l, i) => { p.set(l.x, 0.03, l.z); s.setScalar(10); m.compose(p, q, s); this.puddles.setMatrixAt(i, m); l.puddle = i; this.puddles.setColorAt(i, l.color); });
    this.group.add(this.glow, this.puddles); this.camQuat = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    for (let i = 0; i < n; i++) this.glow.setColorAt(i, this.lamps[i].color);
  }

  // ---------------- navigation ----------------
  buildNav() {
    const nav = this.nav, PAD = 0.38;
    for (const c of this.colliders) if (c.y1 > 0.45 && c.y0 < 1.8) nav.markBox(nav.b0, c, PAD, 1);
    // upper floor: walkable where a slab exists (shrunk a little from its edge)
    for (const s of this.slabRects) {
      const x0 = Math.ceil((s[0] + 0.3 - NAV_O) / CELL - 0.5), x1 = Math.floor((s[1] - 0.3 - NAV_O) / CELL - 0.5), z0 = Math.ceil((s[2] + 0.3 - NAV_O) / CELL - 0.5), z1 = Math.floor((s[3] - 0.3 - NAV_O) / CELL - 0.5);
      for (let z = Math.max(0, z0); z <= Math.min(NAV_N - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(NAV_N - 1, x1); x++) nav.b1[z * NAV_N + x] = 0;
    }
    for (const c of this.colliders) if (c.y0 >= FH - 0.2 && c.y1 > FH + 0.45 && c.y0 < FH + 1.8) nav.markBox(nav.b1, c, PAD, 1);
    for (const s of this.stairs) {
      s.bi = nav.freeNear(nav.b0, s.bx, s.bz); s.ti = nav.freeNear(nav.b1, s.tx, s.tz);
      s.dBottom = nav.bfs(nav.b0, s.bi); s.dTop = nav.bfs(nav.b1, s.ti);
    }
  }
  makeSpawns() {
    const raw = [[-44, -20], [44, -20], [-44, 0], [44, 0], [-44, 22], [44, 22], [-22, 44], [22, 44], [0, 44], [-15, 44], [15, 44], [-15, 20], [15, -10], [-15, -10]];
    for (const [x, z] of raw) { const i = this.nav.freeNear(this.nav.b0, x, z); if (i >= 0) this.spawn.push({ x: this.nav.center(i % NAV_N), z: this.nav.center((i / NAV_N) | 0) }); }
  }
  // which stairs is this point inside (for upper-floor logic)
  stairsAt(x, z) { for (const s of this.stairs) { const b = s.bounds; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return s; } return null; }

  // ---------------- per-frame ----------------
  update(dt, t, cam, playerPos) {
    for (const l of this.lamps) this.updateLamp(l, dt, t);
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.12; const px = playerPos.x, py = playerPos.y, pz = playerPos.z;
      for (const l of this.lamps) l.d = (l.x - px) ** 2 + (l.y - py) ** 2 + (l.z - pz) ** 2;
      const near = this.lamps.filter((l) => l.on && l.power > 0.3 && l.d < 1600).sort((a, b) => a.d - b.d).slice(0, this.lightPool.length);
      this.lightPool.forEach((pl, i) => { pl.userData.lamp = near[i] || null; });
    }
    for (const pl of this.lightPool) {
      const l = pl.userData.lamp; if (!l) { pl.intensity = 0; continue; }
      pl.position.set(l.x, l.y, l.z); pl.color.copy(l.color); pl.distance = l.range * 1.4; pl.intensity = l.power * l.f * 38;
    }
    // glow billboards
    cam.getWorldQuaternion(this.camQuat); const m = this._m, p = this._p, s = this._s, c = this._c;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i]; const d2 = (l.x - cam.position.x) ** 2 + (l.z - cam.position.z) ** 2; const vis = l.f > 0.01 && d2 < 70 * 70;
      p.set(l.x, l.y, l.z); s.setScalar(vis ? l.glow * (l.ground ? 3.5 : 1.8) : 0); m.compose(p, this.camQuat, s); this.glow.setMatrixAt(i, m);
      c.copy(l.color).multiplyScalar(l.f * 0.55); this.glow.setColorAt(i, c);
      if (l.puddle !== undefined) { c.copy(l.color).multiplyScalar(l.f * 0.22); this.puddles.setColorAt(l.puddle, c); }
    }
    this.glow.instanceMatrix.needsUpdate = true; this.glow.instanceColor.needsUpdate = true; this.puddles.instanceColor.needsUpdate = true;
    for (const k of this.pickups) if (k.alive) { k.mesh.position.y = k.y + Math.sin(t * 2 + k.seed) * 0.04; k.mesh.rotation.y += dt * 0.6; }
  }

  dispose() {
    this.scene.remove(this.group); this.lightPool.forEach((l) => this.scene.remove(l));
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}
