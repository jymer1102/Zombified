// Procedural night-time street arena: geometry (merged for speed), colliders, lamps, pickups, stairs, navigation grid.
import { pbr, lightShaft } from './pbr.js';
import { Air } from './ambient.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng, clamp, TAU } from './util.js';
import { ctex, ammoLabelCanvas, barrelLabelCanvas, plaqueCanvas, billboardCanvas, medCanvas } from './textures.js';
import { RARITY, ITEM_RARITY, DROP_AMOUNT, SHOP, AMMO_PRICE, AMMO_AMOUNT, STORE_OPEN, STORE_WEAPONS, STORE_EXTRAS, GUN_LABEL } from './config.js';
import { ammoRoom } from './combat.js';
import { CarBody, restPose, qFromEuler, qSlerp, lowestRel, comOffset } from './carphys.js';
import { chunkTriangles, planChunk, stepChunk } from './shatter.js';
import { artTex } from './art.js';
import { installDecor } from './worlddecor.js';
import { LIQUID } from './art.js';
import { isTitanLevel } from './config.js';
import { installSewer, SY } from './sewer.js';
const WALL_NRM = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];   // outward normal of each of a building's four walls

export const FH = 3.3;      // floor height
export const HALF = 48;     // arena half-size
const CELL = 0.5, NAV_N = 200, NAV_O = -50;
const INNER_R = 26;   // spawn points within this distance of the map centre (square) count as the inner part of the map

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

const SURF = { concrete: 'concrete', asphalt: 'concrete', brick: 'concrete', plaster: 'concrete', roof: 'concrete', sidewalk: 'concrete', wood: 'wood', crate: 'wood', metal: 'metal', rust: 'metal', carpaint: 'metal', barrelRed: 'metal', barrelGray: 'metal', rubber: 'concrete', bulb: 'metal', dark: 'metal', glass: 'glass', tail: 'metal', head: 'metal', carRed: 'metal', carBlue: 'metal', carWhite: 'metal', carGreen: 'metal', carGray: 'metal', carYellow: 'metal', carRust: 'metal', trim: 'metal' };

class Nav {
  // b0: what blocks the PLAYER (also used for spawn points); bz: what blocks a ZOMBIE: the same, except that crates and barriers do not (zombies climb over them)
  constructor() { this.b0 = new Uint8Array(NAV_N * NAV_N); this.bz = new Uint8Array(NAV_N * NAV_N); this.b1 = new Uint8Array(NAV_N * NAV_N).fill(1); this.bS = new Uint8Array(NAV_N * NAV_N).fill(1); }
  cell(v) { return clamp(Math.floor((v - NAV_O) / CELL), 0, NAV_N - 1); }
  center(i) { return NAV_O + (i + 0.5) * CELL; }
  centerOf(idx, out) { out.x = this.center(idx % NAV_N); out.z = this.center((idx / NAV_N) | 0); return out; }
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
    this.scene = scene; this.T = T; this.S = S; this.level = level; this.q = quality; this.game = null;
    this.rng = new Rng(1337 + 91 * 3);
    this.drng = new Rng(9100 + 53 * level);        // cosmetic randomness only (set dressing, graffiti, blood): never touches the layout above
    this.slots = []; this.decalGroups = {}; this.decorDensity = 1;            // one fixed city for the whole 25-level campaign (props are re-rolled per level)
    this.buildings = []; this.curB = null; this.carList = []; this.stores = []; this.spinners = []; this.dropLamps = []; this.billboards = []; this.storeOpen = false; this.ripping = []; this.debris = []; this.debrisFx = 0; this.debrisHurt = 0; this.debrisSnd = 0; this.debrisShake = 0; this.dayAmt = 0; this.navDirty = false;
    this.group = new THREE.Group(); scene.add(this.group);
    this.colliders = []; this.grid = new Map(); this.stamp = 0;
    this.batches = {}; this.mats = this.makeMaterials();
    this.climbables = [];   // low props (crates, barriers, low boxes) that zombies can haul themselves over, see Zombie.tryClimb()
    this.lamps = []; this.pickups = []; this.signs = []; this.barrels = []; this.spawn = []; this.stairs = []; this.slabRects = [];
    this.fixtures = []; this.manholes = []; this.drains = []; this.survivor = null; this.bloodSpots = []; this.flooded = isTitanLevel(level);   // the sewers are flooded during the final fight
    this.interiors = []; this.playerStart = { x: 0, y: 0, z: -44 };
    this.lightPool = []; this.lightTimer = 0; this.shadowBudget = 0;
    const n = quality.lights; for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 16, 1.6); l.userData.slot = i; scene.add(l); this.lightPool.push(l); }
    this.nav = new Nav(); this.build();
  }

  /** the graphics preset changed while playing: add or remove dynamic lights */
  setLightCount(n) {
    while (this.lightPool.length > n) { const l = this.lightPool.pop(); this.scene.remove(l); if (l.dispose) l.dispose(); }
    while (this.lightPool.length < n) { const l = new THREE.PointLight(0xffd9a0, 0, 16, 1.6); l.userData.slot = this.lightPool.length; this.scene.add(l); this.lightPool.push(l); }
  }

  makeMaterials() {
    const T = this.T, m = {};
    const std = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t ? t.map : null, bumpMap: t ? t.bump : null, bumpScale: o.bump ?? 1.2, roughness: o.r ?? 0.85, metalness: o.m ?? 0, color: o.c ?? 0xffffff });
    m.concrete = std(T.concrete); m.roof = std(T.concrete, { c: 0x777788 }); m.sidewalk = std(T.concrete, { c: 0xe0d8cc, r: 0.8 });
    m.asphalt = std(T.asphalt, { r: 0.42, m: 0.08, bump: 0.8 }); m.brick = std(T.brick, { bump: 2 }); m.plaster = std(T.plaster, { r: 0.95 });
    m.wood = std(T.wood); m.crate = std(T.crate, { bump: 1.8, r: 0.9 }); m.jersey = std(T.jersey, { r: 0.92, bump: 0.7 }); m.metal = std(T.metal, { r: 0.45, m: 0.7 }); m.rust = std(T.rust, { r: 0.7, m: 0.4 });
    {   // hand-made art (images/art): the brown ground and weathered boards; each fills in when its picture has loaded
      const gt = artTex('surfaces/ground.jpg', { repeat: true }), gn = artTex('surfaces/ground_n.jpg', { srgb: false, repeat: true }), pt = artTex('surfaces/plank.jpg', { repeat: true }), pn = artTex('surfaces/plank_n.jpg', { srgb: false, repeat: true });
      m.ground = new THREE.MeshStandardMaterial({ map: gt, normalMap: gn, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.92, metalness: 0 });
      const board = (c, r) => new THREE.MeshStandardMaterial({ map: pt, normalMap: pn, normalScale: new THREE.Vector2(0.9, 0.9), color: c, roughness: r, metalness: 0 });
      m.plank0 = board(0xffffff, 0.8); m.plank1 = board(0xb8aea3, 0.85); m.plank2 = board(0xffe6d0, 0.75); m.frame = board(0xffb880, 0.7);   // frame = the rust-brown painted wood
    }
    for (const [k, t, n] of [['concrete', T.concrete, 0.8], ['sidewalk', T.concrete, 0.8], ['asphalt', T.asphalt, 0.6], ['brick', T.brick, 1.3], ['plaster', T.plaster, 0.6], ['wood', T.wood, 0.8], ['crate', T.crate, 1.1], ['metal', T.metal, 0.5], ['rust', T.rust, 1.2]]) pbr(m[k], t, n);
    m.carpaint = std(T.metal, { r: 0.3, m: 0.6, c: 0x4a6d96 }); m.rubber = std(null, { c: 0x080808, r: 0.9 });
    m.barrelRed = std(T.metal, { r: 0.4, m: 0.6, c: 0xd02010 }); m.barrelGray = std(T.metal, { r: 0.5, m: 0.7, c: 0x889088 });
    m.bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe2a8).multiplyScalar(2.6) });   // HDR, so it blooms m.dark = std(null, { c: 0x111111, r: 0.6, m: 0.5 });
    // cars: metallic flaked paint in several colours, a rusted wreck, chrome-ish trim and lights
    const paint = (t, c) => std(t, { r: 0.28, m: 0.6, c, bump: 0.5 });
    m.carRed = paint(T.carPaint, 0x8a1a16); m.carBlue = paint(T.carPaint, 0x2b4a7c); m.carWhite = paint(T.carPaint, 0xc9c9c2); m.carGreen = paint(T.carPaint, 0x2c5a3c); m.carGray = paint(T.carPaint, 0x5c6066); m.carYellow = paint(T.carPaint, 0xb89a1e); m.carRust = paint(T.carRust, 0x9a7050);
    m.trim = std(T.gunSteelLight, { r: 0.3, m: 0.9, c: 0xbababa });
    m.tail = new THREE.MeshBasicMaterial({ color: 0x5a0a06 }); m.head = new THREE.MeshBasicMaterial({ color: 0xb5ad98 });
    // windows are black; on the High preset they become real mirrors (environment baked by bakeMirror)
    this.mirrorWindows = this.q.name === 'high';
    m.glass = this.mirrorWindows ? new THREE.MeshStandardMaterial({ color: 0x0b0c0e, metalness: 1, roughness: 0.025, envMapIntensity: 1.35 }) : new THREE.MeshStandardMaterial({ color: 0x030304, metalness: 0.2, roughness: 0.12 });
    // barrels
    const lab = (hz) => { const t = ctex(barrelLabelCanvas(hz)); t.wrapS = THREE.RepeatWrapping; return t; };
    m.barrelRed = new THREE.MeshStandardMaterial({ map: lab(true), roughness: 0.45, metalness: 0.55 }); m.barrelGray = new THREE.MeshStandardMaterial({ map: lab(false), roughness: 0.5, metalness: 0.6 });
    m.barrelRing = std(null, { c: 0x2a1410, r: 0.5, m: 0.7 });
    return m;
  }

  // ---------------- collision grid ----------------
  addCollider(c) {
    c.id = this.colliders.length; c.dead = false; c.stamp = -1; c.cells = []; this.colliders.push(c); this.gridInsert(c);
    if (this.curB) { this.curB.colliders.push(c); c.bid = this.curB.id; }
    return c;
  }
  gridInsert(c) {
    c.cells.length = 0; const x0 = Math.floor((c.x0 + 60) / 4), x1 = Math.floor((c.x1 + 60) / 4), z0 = Math.floor((c.z0 + 60) / 4), z1 = Math.floor((c.z1 + 60) / 4);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = z * 64 + x; let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(c); c.cells.push(a); }
  }
  moveCollider(c) { for (const a of c.cells) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } this.gridInsert(c); }
  query(x0, z0, x1, z1, fn) {
    this.stamp++;
    for (let z = Math.floor((z0 + 60) / 4); z <= Math.floor((z1 + 60) / 4); z++) for (let x = Math.floor((x0 + 60) / 4); x <= Math.floor((x1 + 60) / 4); x++) {
      const a = this.grid.get(z * 64 + x); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const c = a[i]; if (c.dead || c.stamp === this.stamp) continue; c.stamp = this.stamp; fn(c); }
    }
  }
  // push a vertical capsule (circle in XZ) out of everything that blocks it at this height
  resolve(p, r, feet, height, step = 0.38, skipCars = false) {
    let hit = false;
    this.query(p.x - r, p.z - r, p.x + r, p.z + r, (c) => {
      if (c.y1 <= feet + step || c.y0 >= feet + height || (skipCars && (c.car || c.climb))) return;
      const nx = clamp(p.x, c.x0, c.x1), nz = clamp(p.z, c.z0, c.z1); let dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) return; hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b); if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r; }
    });
    return hit;
  }
  groundAt(x, z, r, feet) {
    // (down in the sewer the street at y = 0 is not the floor: the sewer floor is)
    let g = feet < -2 ? -40 : 0; this.query(x - r, z - r, x + r, z + r, (c) => {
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
  // distance to the nearest solid thing along a ray (no allocation; used by the flashlight every frame)
  rayFirst(ox, oy, oz, dx, dy, dz, maxT) {
    let best = maxT; const cs = this.colliders;
    for (let i = 0; i < cs.length; i++) { const c = cs[i]; if (c.dead) continue; const h = rayBox(ox, oy, oz, dx, dy, dz, c); if (h && h.t < best && h.t2 > 0.02) best = h.t; }
    return best;
  }
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1, cs = this.colliders, lowY = ay < -2 || by < -2 ? -6 : 0.3;   // (underground: the sewer walls count; on the street they are ignored)
    for (let i = 0; i < cs.length; i++) { const c = cs[i]; if (c.dead || c.y1 < lowY) continue; const h = rayBox(ax, ay, az, dx / d, dy / d, dz / d, c); if (h && h.t < d - 0.2) return false; }
    return true;
  }

  // ---------------- geometry batching ----------------
  boxGeo(w, h, d, m = 2) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / m, uv.getY(i) * dims[f][1] / m); }
    return g;
  }
  /** a box whose faces show the crate picture once: the four sides use the left half of the crate texture, the top and bottom the right half */
  crateGeo(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k, lid = f === 2 || f === 3; uv.setX(i, lid ? 0.5 + uv.getX(i) * 0.5 : uv.getX(i) * 0.5); }
    return g;
  }
  // geometry is batched per material (and per building, so a whole building can be torn off later)
  batch(mat) { const k = this.curB ? mat + '#' + this.curB.id : mat; return this.batches[k] || (this.batches[k] = []); }
  decor(obj) { if (this.curB) { obj.position.x -= this.curB.cx; obj.position.z -= this.curB.cz; this.curB.pivot.add(obj); } else this.group.add(obj); }
  box(mat, cx, cy, cz, w, h, d, o = {}) {
    const g = mat === 'crate' ? this.crateGeo(w, h, d) : this.boxGeo(w, h, d, o.uv || 2);
    if (o.rx) g.rotateX(o.rx); if (o.ry) g.rotateY(o.ry); g.translate(cx, cy, cz); this.batch(mat).push(g);
    if (o.collide === false) return null;
    const ry = o.ry || 0, ex = Math.abs(Math.cos(ry)) * w / 2 + Math.abs(Math.sin(ry)) * d / 2, ez = Math.abs(Math.sin(ry)) * w / 2 + Math.abs(Math.cos(ry)) * d / 2;
    const c = this.addCollider({ x0: cx - ex, x1: cx + ex, y0: cy - h / 2, y1: cy + h / 2, z0: cz - ez, z1: cz + ez, surf: o.surf || SURF[mat] || 'concrete' });
    if (o.climb) { c.climb = true; this.climbables.push({ state: 'rest', cols: [c], prop: true }); }   // same shape as a car: Zombie.tryClimb() treats both alike
    return c;
  }
  cyl(mat, x, y, z, r, h, o = {}) {
    const g = new THREE.CylinderGeometry(r, r, h, 12); g.translate(x, y, z); this.batch(mat).push(g);
    if (o.collide === false) return null;
    return this.addCollider({ x0: x - r, x1: x + r, y0: y - h / 2, y1: y + h / 2, z0: z - r, z1: z + r, surf: SURF[mat] || 'metal' });
  }
  flush() {
    for (const k of Object.keys(this.batches)) {
      const [mk, bid] = k.split('#'), g = mergeGeometries(this.batches[k], false); const m = new THREE.Mesh(g, this.mats[mk]); m.castShadow = mk !== 'bulb'; m.receiveShadow = true;
      if (bid !== undefined) { const B = this.buildings[+bid]; m.position.set(-B.cx, 0, -B.cz); B.pivot.add(m); B.meshes.push(m); } else this.group.add(m);
      this.batches[k].forEach((x) => x.dispose());
    }
    this.batches = {};
  }

  // ---------------- lamps ----------------
  lamp(x, y, z, o = {}) {
    const l = { x, y, z, color: new THREE.Color(o.color ?? 0xffd9a0), power: o.power ?? 1, range: o.range ?? 14, flicker: o.flicker || 'none', phase: Math.random() * 100, black: 0, f: 1, ground: !!o.ground, on: o.on !== false, glow: o.glow ?? 1.2 };
    if (this.curB) { l.bid = this.curB.id; this.curB.lamps.push(l); }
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
    this.makeDropLamps();
    this.ground(); this.perimeter(); this.station();
    try { this.buildSewer(); } catch (e) { console.warn('sewer failed to build', e); this.manholes = []; this.survivor = null; }   // (the street above is complete without it)
    const g = [-30, 0, 30];   // the only store is the one at the spawn (station()); every building on the map is an ordinary building
    for (const x of g) for (const z of g) {
      if (x === 0 && z === -30) continue;
      if (x === 0 && z === 0) { this.plaza(0, 0); continue; }
      this.box('sidewalk', x, 0.05, z, 25, 0.1, 25, { uv: 3 });
      const jx = r.range(-1.5, 1.5), jz = r.range(-1.5, 1.5);
      this.building(x + jx, z + jz);
    }
    this.streetLamps(); this.cars(); this.barrelsAndClutter();
    this.decorate();   // graffiti, blood, claw marks, stains, puddles (worlddecor.js)
    this.flush(); this.makeGlow(); this.buildNav(); this.makeSpawns();
  }

  ground() {
    const g = new THREE.PlaneGeometry(HALF * 2 + 30, HALF * 2 + 30); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (HALF * 2 + 30) / 4, uv.getY(i) * (HALF * 2 + 30) / 4);   // one tile of the ground texture per 4 m
    const m = new THREE.Mesh(g, this.mats.ground); m.receiveShadow = true; this.group.add(m);
    this.addCollider({ x0: -HALF - 15, x1: HALF + 15, y0: -1, y1: 0, z0: -HALF - 15, z1: HALF + 15, surf: 'concrete' });
  }
  perimeter() {
    const h = 5, th = 1, L = HALF * 2 + 4;
    this.box('concrete', 0, h / 2, -HALF - th / 2, L, h, th, { uv: 3 }); this.box('concrete', 0, h / 2, HALF + th / 2, L, h, th, { uv: 3 });
    this.box('concrete', -HALF - th / 2, h / 2, 0, th, h, L, { uv: 3 }); this.box('concrete', HALF + th / 2, h / 2, 0, th, h, L, { uv: 3 });
    // (the lights that used to hang on the perimeter wall had no lamp post to belong to: removed. The street is lit by the lamp posts only.)
  }

  station() {
    this.box('sidewalk', 0, 0.05, -30, 25, 0.1, 25, { uv: 3 });
    this.box('concrete', 0, 1.6, -36, 14, 3.2, 0.5); this.box('roof', 0, 3.35, -36.8, 14.6, 0.2, 2.2);
    this.box('concrete', -7, 1.6, -37.2, 0.4, 3.2, 2.4); this.box('concrete', 7, 1.6, -37.2, 0.4, 3.2, 2.4);
    // the start-area store: every item on one long board facing the spawn, with the big STORE sign on the roof
    this.storeBoard({ x: 0, z: -36.28 }, { x: 0, z: -1 }, { x: 1, z: 0 }, [...STORE_WEAPONS, ...STORE_EXTRAS], 2.6, 1.85);
    this.billboard(0, 5.55, -36.7, { x: 0, z: -1 }, 9, 2.25);
    this.stores.push({ x: 0, z: -34, name: 'STORE' });
    this.lamp(0, 3.0, -37, { color: 0xb8ffc0, power: 1.4, range: 14, glow: 0 }); this.lamp(0, 3.0, -33.5, { power: 1, range: 12, flicker: 'subtle', glow: 0 });
    this.crate(-9, -34, 1.1); this.crate(-9.1, -32.8, 0.8); this.crate(9.5, -33, 1.0);
    this.barrier(-6, -26, 0); this.barrier(6, -26, 0); this.barrier(0, -24, Math.PI / 2);
  }
  // A store board: a dark panel with, for every item, a 3D model, a price plaque and a glow in the colour of its rarity.
  // c = centre on the wall, n = outward normal, t = direction along the wall.
  storeBoard(c, n, t, items, pitch, scale) {
    const k = items.length, yaw = Math.atan2(n.x, n.z), W = k * pitch + 0.3, mid = (i) => (i - (k - 1) / 2) * pitch;
    this.box('dark', c.x + n.x * 0.05, 1.95, c.z + n.z * 0.05, W, 2.35, 0.08, { collide: false, ry: yaw });
    this.box('bulb', c.x + n.x * 0.14, 3.17, c.z + n.z * 0.14, W - 0.2, 0.05, 0.1, { collide: false, ry: yaw });
    for (let i = 0; i < k; i++) {
      const item = items[i], off = mid(i), px = c.x + t.x * off, pz = c.z + t.z * off, rar = RARITY[ITEM_RARITY[item]];
      this.box('metal', px + n.x * 0.3, 1.73, pz + n.z * 0.3, pitch * 0.9, 0.05, 0.62, { collide: false, ry: yaw });
      const model = this.weaponModel(item); model.scale.setScalar(scale); model.position.set(px + n.x * 0.42, 1.76 + 0.16 * scale, pz + n.z * 0.42); model.rotation.y = yaw; this.decor(model); this.spinners.push({ m: model, base: yaw, sway: true });
      const tex = ctex(plaqueCanvas(GUN_LABEL[item], SHOP[item], rar.css, 'locked', 'OPENS WAVE ' + STORE_OPEN)), pw = Math.min(pitch * 0.92, 1.5);
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(pw, pw * 0.625), new THREE.MeshBasicMaterial({ map: tex })); pm.position.set(px + n.x * 0.1, 1.2, pz + n.z * 0.1); pm.rotation.y = yaw; this.decor(pm);
      const glow = this.lamp(px + n.x * 0.5, 2.4, pz + n.z * 0.5, { color: rar.color, power: 0.06, range: 3, glow: 1.6 * rar.glow });
      const extra = STORE_EXTRAS.includes(item), slot = { kind: 'shop', item, extra, price: SHOP[item], ammoPrice: AMMO_PRICE[item], ammoAmount: AMMO_AMOUNT[item], x: px, y: 1.8, z: pz, ix: px + n.x * 0.4, iy: 1.7, iz: pz + n.z * 0.4, tex, rarity: rar, bid: this.curB ? this.curB.id : -1, glow, dead: false, state: 'closed' };
      this.signs.push(slot);
    }
    this.lamp(c.x + n.x * 1.2, 3.0, c.z + n.z * 1.2, { color: 0xfff0d0, power: 1.1, range: 9, flicker: 'subtle', glow: 0 });
  }
  /** the big lit STORE sign on the roof (two planes back to back so the text reads from both sides) */
  billboard(x, y, z, n, w, h) {
    const tex = ctex(billboardCanvas('STORE')), mat = new THREE.MeshBasicMaterial({ map: tex }), yaw = Math.atan2(n.x, n.z), grp = new THREE.Group(); grp.position.set(x, y, z);
    const dark = new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.5, roughness: 0.6 });
    for (const sgn of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.z = 0.09 * sgn; m.rotation.y = sgn > 0 ? 0 : Math.PI; grp.add(m); }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.16), dark); grp.add(frame);
    for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), dark); post.position.set(sx * w * 0.38, -h / 2 - 1.0, 0); grp.add(post); }
    grp.rotation.y = yaw; grp.traverse((o) => { if (o.isMesh) o.castShadow = false; }); this.decor(grp);
    const bl = this.lamp(x + n.x * 2, y, z + n.z * 2, { color: 0xffc27a, power: 1.3, range: 20, flicker: 'subtle', glow: 0 }); this.billboards.push({ tex, lamp: bl, bid: this.curB ? this.curB.id : -1, key: '' });
    return grp;
  }
  /** The store opens at wave 15. Every plaque shows what you can do with that weapon right now: buy it, refill its ammo, or nothing (ammo full / store closed). */
  refreshStores(level, owned) {
    const open = level >= STORE_OPEN, P = this.game && this.game.player; if (open !== this.storeOpen) { this.storeOpen = open; if (this.game) this.game.hud.mmDirty = true; }
    for (const b of this.billboards) { const key = open ? 'STORE' : 'OPENS WAVE ' + STORE_OPEN; if (b.key !== key) { b.key = key; b.tex.image = billboardCanvas(key); b.tex.needsUpdate = true; } b.lamp.on = open && !(b.bid >= 0 && !this.buildings[b.bid].alive); }
    for (const s of this.signs) {
      if (s.kind !== 'shop') continue; let state = 'closed';
      if (open && s.extra) state = P && P.cannotBuyExtra(s.item) ? 'full' : 'buy';
      else if (open) state = !owned[s.item] ? 'buy' : P && ammoRoom(s.item, P.ammo[s.item]) <= 0 ? 'full' : 'refill';
      if (s.state === state && s.drawn) continue; s.state = state; s.drawn = true;
      const name = GUN_LABEL[s.item], css = s.rarity.css, fmt = (n) => n.toLocaleString('en-US');
      if (s.extra) { s.tex.image = state === 'closed' ? plaqueCanvas(name, fmt(s.price), css, 'locked', 'OPENS WAVE ' + STORE_OPEN) : state === 'full' ? plaqueCanvas(name, '', css, 'full') : plaqueCanvas(name, fmt(s.price), css, 'buy', s.item === 'armor' ? '[E]  BUY VEST' : '[E]  REFILL HEALTH'); s.tex.needsUpdate = true; continue; }
      s.tex.image = state === 'closed' ? plaqueCanvas(name, fmt(s.price), css, 'locked', 'OPENS WAVE ' + STORE_OPEN) : state === 'buy' ? plaqueCanvas(name, fmt(s.price), css, 'buy', '[E]  BUY WEAPON') : state === 'refill' ? plaqueCanvas(name, fmt(s.ammoPrice), css, 'buy', '[E]  REFILL AMMO') : plaqueCanvas(name, '', css, 'full');
      s.tex.needsUpdate = true;
    }
  }

  /** is this point inside something solid (a wall, a crate ...)? */
  solidAt(x, y, z) { let hit = false; this.query(x - 0.03, z - 0.03, x + 0.03, z + 0.03, (c) => { if (!hit && !c.dead && y > c.y0 - 0.01 && y < c.y1 + 0.01 && x > c.x0 - 0.01 && x < c.x1 + 0.01 && z > c.z0 - 0.01 && z < c.z1 + 0.01) hit = true; }); return hit; }
  /** A picture painted on a wall (blood, graffiti ...) must lie on solid wall over its WHOLE area: it must not hang over the end of a wall, a window, a doorway or a corner, or float in mid-air.
      p = centre of the picture on the wall surface, n = the wall's outward normal. Returns the scale (1, 0.75, 0.55) at which it fits, or 0 if it does not fit at all. */
  fitOnWall(p, n, w, h, roll = 0) {
    const nx = n.x || 0, nz = n.z || 0, rx = nz, rz = -nx, cr = Math.cos(roll), sr = Math.sin(roll);
    for (const k of [1, 0.75, 0.55]) {
      let ok = true;
      for (const [u0, v0] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const u = u0 * w * 0.5 * 0.9 * k, v = v0 * h * 0.5 * 0.9 * k, uu = u * cr - v * sr, vv = u * sr + v * cr;
        if (!this.solidAt(p.x + rx * uu - nx * 0.07, p.y + vv, p.z + rz * uu - nz * 0.07)) { ok = false; break; }
      }
      if (ok) return k;
    }
    return 0;
  }
  /** is there room for a prop with this footprint (half sizes hx, hz) here? Nothing solid within `margin` of it and no other prop already registered there. Used so that nothing overlaps. */
  propFree(x, z, hx, hz = hx, margin = 0.45, y = 0.12, ytop = 2.2) {
    if (Math.abs(x) > 45.2 || Math.abs(z) > 45.2 || this.fixtureNear(x, z, hx + margin, hz + margin)) return false; let free = true;
    this.query(x - hx - margin, z - hz - margin, x + hx + margin, z + hz + margin, (k) => {
      if (!free || k.y1 < y + 0.03 || k.y0 > y + ytop) return;
      if (k.x1 > x - hx - margin && k.x0 < x + hx + margin && k.z1 > z - hz - margin && k.z0 < z + hz + margin) free = false;
    });
    return free;
  }
  /** barrels explode in a 7 m radius: two barrels are never closer than 9 m to each other, so one bullet can never set off a whole chain */
  barrelOk(x, z) { for (const b of this.barrels) if (Math.hypot(b.x - x, b.z - z) < 9) return false; return true; }
  crate(x, z, s, y = 0, climb = y < 0.5) { this.box('crate', x, y + s / 2, z, s, s, s, { climb }); }
  /** A New Jersey concrete road barrier: wide base with a small toe, sloped faces, narrow top, two lifting-pin holes on each side. 3 m long, 0.81 m high. */
  barrier(x, z, ry = 0) {
    const L = 3.0, H = 0.81, D = 0.56;
    const half = [[0.31, 0], [0.31, 0.09], [0.19, 0.33], [0.105, 0.8], [0.09, H]];   // right-hand half of the cross-section, bottom to top
    const pts = half.map(([px, py]) => new THREE.Vector2(px, py)).concat(half.slice().reverse().map(([px, py]) => new THREE.Vector2(-px, py)));
    const place = (geo) => { geo.rotateY(Math.PI / 2 + ry); geo.translate(x, 0, z); return geo; };
    const body = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: L, bevelEnabled: false, steps: 1 }); body.translate(0, 0, -L / 2); this.batch('jersey').push(place(body));
    for (const zz of [-0.62, 0.62]) for (const side of [0, 1]) {                    // lifting-pin holes on the upper slope, both sides
      const hole = new THREE.CylinderGeometry(0.034, 0.034, 0.022, 10); hole.rotateZ(-Math.PI / 2); hole.rotateZ(0.18); hole.translate(0.146, 0.6, zz);
      if (side) hole.rotateY(Math.PI); this.batch('dark').push(place(hole));
    }
    const ex = Math.abs(Math.cos(ry)) * L / 2 + Math.abs(Math.sin(ry)) * D / 2, ez = Math.abs(Math.sin(ry)) * L / 2 + Math.abs(Math.cos(ry)) * D / 2;
    const c = this.addCollider({ x0: x - ex, x1: x + ex, y0: 0, y1: H, z0: z - ez, z1: z + ez, surf: 'concrete' });
    c.climb = true; this.climbables.push({ state: 'rest', cols: [c], prop: true });   // same shape as a car: Zombie.tryClimb() treats both alike
    return c;
  }
  barrel(x, z, explosive, y = 0) {
    // every barrel is explosive now: one bullet and it goes up. (the red / grey colour is only a label)
    explosive = true; const mat = (this.rng.chance(0.55) ? this.mats.barrelRed : this.mats.barrelGray);
    const g = new THREE.Group(); g.position.set(x, y + 0.45, z); g.rotation.y = this.rng.range(0, TAU);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16), mat), lid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.03, 16), this.mats.barrelRing); lid.position.y = 0.455;
    g.add(body, lid); for (const yy of [-0.28, 0.28]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.035, 16), this.mats.barrelRing); ring.position.y = yy; g.add(ring); }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); this.group.add(g);
    const c = this.addCollider({ x0: x - 0.3, x1: x + 0.3, y0: y, y1: y + 0.9, z0: z - 0.3, z1: z + 0.3, surf: 'metal' });
    const b = { mesh: g, c, explosive, hp: 1, x, y: y + 0.45, z, fuse: -1, leak: null, bid: this.curB ? this.curB.id : -1 }; c.barrel = b; this.barrels.push(b); if (this.curB) this.curB.barrels.push(b);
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

  building(cx, cz, storeSide = -1) {
    const r = this.rng, w = r.range(12, 17), d = r.range(10, 14), th = 0.3, store = storeSide >= 0, floors0 = r.chance(0.45) ? 2 : 1, floors = store ? 1 : floors0;
    const wallMat = r.pick(['brick', 'brick', 'concrete', 'plaster']);
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    // everything built from here on belongs to this building, so a boss can tear the whole thing off later
    const B = { id: this.buildings.length, x0, x1, z0, z1, cx, cz, floors, colliders: [], meshes: [], lamps: [], barrels: [], store, alive: true, pivot: new THREE.Group() };
    B.pivot.position.set(cx, 0, cz); this.group.add(B.pivot); this.buildings.push(B); this.curB = B;
    this.box('concrete', cx, 0.06, cz, w, 0.12, d, { uv: 2 });
    const sides = [{ ox: x0, oz: z0, dx: 1, dz: 0, len: w }, { ox: x1, oz: z0, dx: 0, dz: 1, len: d }, { ox: x1, oz: z1, dx: -1, dz: 0, len: w }, { ox: x0, oz: z1, dx: 0, dz: -1, len: d }]; B.sides = sides;
    const doorSide0 = floors === 2 ? r.int(1, 4) : r.int(0, 4), doorSide = store ? storeSide : doorSide0; let doorPos = null;   // 2-storey buildings keep their stairs on the south wall
    for (let f = 0; f < floors; f++) for (let s = 0; s < 4; s++) {
      const sd = sides[s], holes = []; let last = 0.8;
      if (f === 0 && s === doorSide) { const dc = store ? sd.len / 2 : r.range(sd.len * 0.3, sd.len * 0.7); holes.push({ a: dc - 0.85, b: dc + 0.85, y0: 0, y1: 2.4 }); doorPos = { x: sd.ox + sd.dx * dc, z: sd.oz + sd.dz * dc }; }
      const wins = store && f === 0 && s === doorSide ? (r.int(1, 3), 0) : r.int(1, 3);   // a store's front wall is left bare for its boards
      for (let k = 0; k < wins; k++) {
        const wc = r.range(last + 1.2, sd.len - 1.2); if (wc > sd.len - 1.2) break;
        if (holes.some((h) => wc + 1 > h.a - 1 && wc - 1 < h.b + 1)) continue;
        holes.push({ a: wc - 0.75, b: wc + 0.75, y0: 1.0, y1: 2.25 });
        { const boarded = r.chance(0.55), nOut = WALL_NRM[s], wx = sd.ox + sd.dx * wc, wz = sd.oz + sd.dz * wc, wy = f * FH + 1.625;   // (the same one layout random number as before)
          this.windowFrame(wx, wy, wz, nOut, 1.5, 1.25, boarded); if (boarded) this.barricade(wx, wy, wz, nOut, 1.5, 1.25); }
        last = wc + 1.8;
      }
      if (f === 0 && !store) this.addSlots(B, sd, s, holes);
      this.wall(sd.ox, sd.oz, sd.dx, sd.dz, sd.len, f * FH, FH, th, holes, wallMat, 'concrete');
      if (f === 0 && s === doorSide && doorPos && !store) this.doorDetail(doorPos.x, doorPos.z, WALL_NRM[s]);
    }
    // upper floor, stairs
    let stair = null;
    if (floors === 2) {
      const sx = x0 + 3.2, sz = z0 + 1.8, steps = 16, run = 0.28, rise = (FH - 0.12) / steps, hx0 = sx - 0.05, hx1 = sx + steps * run + 0.05, hz0 = sz - 0.7, hz1 = sz + 0.7;
      const slab = (xa, xb, za, zb) => { if (xb - xa < 0.05 || zb - za < 0.05) return; this.box('concrete', (xa + xb) / 2, FH - 0.15, (za + zb) / 2, xb - xa, 0.3, zb - za); this.slabRects.push([xa, xb, za, zb]); };
      slab(x0, hx0, z0, z1); slab(hx1, x1, z0, z1); slab(hx0, hx1, z0, hz0); slab(hx0, hx1, hz1, z1);
      for (let i = 0; i < steps; i++) { const h = rise * (i + 1); this.box('concrete', sx + run * (i + 0.5), 0.12 + h / 2, sz, run, h, 1.2, { uv: 1 }); }
      this.stairDetail(sx, sz, steps, run, rise);
      stair = { bx: sx - 1.3, bz: sz, tx: sx + steps * run + 0.8, tz: sz, x0: sx, x1: sx + steps * run, z: sz, bounds: { x0, x1, z0, z1 } }; this.stairs.push(stair);
    }
    this.box('roof', cx, floors * FH + 0.15, cz, w + 0.6, 0.3, d + 0.6, { uv: 3 });
    this.roofDetail(cx, cz, w, d, floors); this.facadeDetail(sides, floors, cx, cz, doorPos, doorSide);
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
      const kind = r.int(0, 5), hs = kind === 1 ? 0.95 : kind === 2 ? 0.75 : kind === 3 ? 0.9 : kind === 0 ? 0.65 : 0.34;
      if (!this.propFree(px, pz, hs, hs, 0.35, y, 1.8)) continue;   // never inside a wall, a stair, a lamp, or on top of another prop
      switch (kind) {
        case 0: this.crate(px, pz, r.range(0.7, 1.2), y); break;
        case 1: this.box('wood', px, y + 0.4, pz, 1.6, 0.8, 0.9, { uv: 1, ry: r.chance(0.5) ? 0 : Math.PI / 2, climb: y < 0.5 }); break;
        case 2: this.box('metal', px, y + 1, pz, 1.3, 2, 0.4, { uv: 1, ry: r.chance(0.5) ? 0 : Math.PI / 2 }); break;
        case 3: { const alongZ = r.chance(0.5); for (const k of [-0.4, 0.4]) this.crate(px + (alongZ ? 0 : k), pz + (alongZ ? k : 0), 0.8, y); break; }   // two crates side by side
        default: if (this.barrelOk(px, pz)) this.barrel(px, pz, true, y); else this.crate(px, pz, 0.8, y);
      }
    }
    B.stair = stair; this.interiors.push({ x: cx, z: cz, floors, w, d, door: doorPos, doorSide, b: B });
    if (store) {
      const NRM = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }], TAN = [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }], n = NRM[doorSide], t = TAN[doorSide], L = doorSide % 2 ? d : w;
      const lead = { x: doorPos.x + n.x * 0.22, z: doorPos.z + n.z * 0.22 }, pitch = clamp((L / 2 - 1.45) / 2, 0.95, 1.5), offL = 0.85 + 0.15 + (pitch + 0.3) / 2, offR = 0.85 + 0.15 + (2 * pitch + 0.3) / 2;
      const left = { x: lead.x - t.x * offL, z: lead.z - t.z * offL }, right = { x: lead.x + t.x * offR, z: lead.z + t.z * offR };
      this.storeBoard(left, n, t, ['sniper'], pitch, pitch / 1.5); this.storeBoard(right, n, t, ['minigun', 'rpg'], pitch, pitch / 1.5);
      this.billboard(doorPos.x + n.x * 0.1, floors * FH + 2.55, doorPos.z + n.z * 0.1, n, 8, 2); this.stores.push({ x: doorPos.x + n.x * 2, z: doorPos.z + n.z * 2, name: 'STORE', bid: B.id });
    }
    this.curB = null;
  }

  plaza(cx, cz) {
    const r = this.rng; this.box('sidewalk', cx, 0.05, cz, 25, 0.1, 25, { uv: 3 });
    this.cargoContainer(cx, cz);
    for (let i = 0; i < 3; i++) { const a = i * 2.0944 + 0.6; this.barrel(cx + Math.cos(a) * 9.8, cz + Math.sin(a) * 9.8, true); }   // (3 barrels 17 m apart)
    for (let i = 0; i < 4; i++) { const px = cx + r.range(-9, 9), pz = cz + r.range(-9, 9), s = r.range(0.8, 1.3); if (px > cx + 0.5 && px < cx + 5 && Math.abs(pz - cz) < 2) continue; if (Math.hypot(px - cx, pz - cz) < 7.2 || !this.propFree(px, pz, s / 2, s / 2, 0.5)) continue; this.crate(px, pz, s); }
  }

  // open-ended shipping container: walk straight through it (W 3.4, H 2.7, L 10.5)
  cargoContainer(cx, cz) {
    const no = { collide: false };
    for (const s of [-1, 1]) {
      this.box('rust', cx + s * 1.64, 1.4, cz, 0.12, 2.6, 10.5, { uv: 2 });
      for (let z = -4.9; z <= 4.91; z += 0.44) for (const x of [1.73, 1.55]) this.box('rust', cx + s * x, 1.4, cz + z, 0.07, 2.4, 0.2, no);   // corrugation, outside and in
      for (const y of [0.18, 2.66]) this.box('metal', cx + s * 1.67, y, cz, 0.16, 0.16, 10.6, no);   // bottom and top rails
      for (const e of [-1, 1]) {
        this.box('metal', cx + s * 1.66, 1.4, cz + e * 5.25, 0.2, 2.7, 0.2);   // corner post
        this.box('rust', cx + s * 1.82, 1.38, cz + e * 4.4, 0.08, 2.5, 1.55);   // door, swung right back against the side
        for (const dz of [-0.4, 0.05, 0.45]) this.box('metal', cx + s * 1.89, 1.38, cz + e * 4.4 + dz, 0.05, 2.55, 0.05, no);   // lock rods
        for (const y of [0.35, 1.38, 2.4]) this.box('metal', cx + s * 1.77, y, cz + e * 5.19, 0.14, 0.18, 0.08, no);   // hinges
      }
    }
    this.box('rust', cx, 2.74, cz, 3.4, 0.1, 10.5, { uv: 2, collide: false });
    for (let z = -4.8; z <= 4.81; z += 0.6) this.box('rust', cx, 2.82, cz + z, 3.2, 0.06, 0.25, no);
    for (const e of [-1, 1]) this.box('metal', cx, 2.66, cz + e * 5.25, 3.5, 0.2, 0.2, no);
    this.crate(cx - 1.15, cz - 2.6, 0.8); this.crate(cx - 1.2, cz - 1.75, 0.65); this.crate(cx + 1.15, cz + 2.2, 0.8);
  }

  streetLamps() {
    // poles stand on the sidewalk, just behind the kerb (kerbs are at |x| = 12.5 / 17.5 / 42.5), with the arm reaching out over the street
    const pts = [];
    for (const z of [-36, -18, 0, 18, 36]) { pts.push([-11.8, z, -1]); pts.push([11.8, z, 1]); }
    pts.push([-41.7, -41.7, 1], [41.7, -41.7, -1], [-41.7, 41.7, 1], [41.7, 41.7, -1]);
    for (const [x, z, dir] of pts) {
      this.cyl('metal', x, 3.5, z, 0.09, 7); this.cyl('metal', x, 0.25, z, 0.17, 0.5, { collide: false });
      this.box('metal', x + dir * 0.7, 6.9, z, 1.5, 0.1, 0.1, { collide: false }); this.box('bulb', x + dir * 1.35, 6.8, z, 0.6, 0.12, 0.3, { collide: false });
      const k = this.rng.next(); const l = this.lamp(x + dir * 1.35, 6.6, z, { power: 1.6, range: 22, color: 0xffd29a, flicker: k < 0.4 ? this.rng.pick(['unstable', 'dying']) : 'none', on: k > 0.88 ? false : true, ground: true, glow: 1.6 });
      if (l.on) { l.beam = lightShaft(l.x, l.y, l.z, l.color); this.scene.add(l.beam); }
    }
  }
  // Cars are real objects now: each one is a small group of meshes plus two collider boxes, so a boss can shove, flip, lift and throw them.
  car(x, z, ry, P) {
    const parts = {}, add = (mat, lx, ly, lz, w, h, d, rx = 0) => { const g = this.boxGeo(w, h, d, 2); if (rx) g.rotateX(rx); g.translate(lx, ly, lz); (parts[mat] || (parts[mat] = [])).push(g); };
    add(P, 0, 0.64, 0, 1.8, 0.76, 4.3); add(P, 0, 1.3, -0.3, 1.64, 0.6, 1.7);                                       // main body, cabin
    add(P, 0, 1.09, 1.45, 1.76, 0.12, 1.4); add(P, 0, 1.1, -1.72, 1.76, 0.14, 0.82);                               // hood, boot lid
    for (const [lz, ly, d] of [[0.725, 1.1, 0.35], [0.65, 1.3, 0.2], [0.585, 1.5, 0.07]]) add(P, 0, ly, lz, 1.64, 0.2, d);       // sloped windscreen / rear window over stepped fill
    for (const [lz, ly, d] of [[-1.35, 1.1, 0.4], [-1.275, 1.3, 0.25], [-1.2, 1.5, 0.1]]) add(P, 0, ly, lz, 1.64, 0.2, d);
    add('glass', 0, 1.3, 0.8, 1.5, 0.74, 0.045, -0.66); add('glass', 0, 1.3, -1.4, 1.5, 0.74, 0.045, 0.66);
    for (const sx of [-1, 1]) { add('glass', sx * 0.83, 1.33, -0.05, 0.03, 0.4, 0.62); add('glass', sx * 0.83, 1.33, -0.78, 0.03, 0.4, 0.55); add(P, sx * 0.97, 1.16, 0.45, 0.12, 0.1, 0.17); }
    add('dark', 0, 0.42, 2.2, 1.86, 0.2, 0.22); add('dark', 0, 0.42, -2.2, 1.86, 0.2, 0.22); add('dark', 0, 0.75, 2.17, 1.0, 0.2, 0.04); add('dark', 0, 0.3, 0, 1.7, 0.1, 4.0);
    add('sidewalk', 0, 0.66, -2.18, 0.5, 0.12, 0.02);
    for (const sx of [-1, 1]) {
      add('head', sx * 0.62, 0.78, 2.17, 0.36, 0.15, 0.06); add('tail', sx * 0.62, 0.8, -2.16, 0.38, 0.14, 0.05);
      for (const lz of [1.4, -1.4]) {   // wheels: the axle runs across the car (local X), so the tyre stands upright with its flat face to the side
        const t = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 20); t.rotateZ(Math.PI / 2); t.translate(sx * 0.94, 0.36, lz); (parts.rubber || (parts.rubber = [])).push(t);
        const h = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 14); h.rotateZ(Math.PI / 2); h.translate(sx * 0.94, 0.36, lz); (parts.trim || (parts.trim = [])).push(h);
      }
    }
    const grp = new THREE.Group(); grp.rotation.order = 'YXZ';
    for (const k of Object.keys(parts)) { const m = new THREE.Mesh(mergeGeometries(parts[k], false), this.mats[k]); m.castShadow = true; m.receiveShadow = true; grp.add(m); parts[k].forEach((g) => g.dispose()); }
    this.group.add(grp);
    const car = { id: this.carList.length, group: grp, x, z, y: 0, ry, pitch: 0, roll: 0, vx: 0, vz: 0, vy: 0, state: 'rest', flipped: false, cd: 0, t: 0, lights: true, lamps: [], cols: [] };
    for (const sx of [-1, 1]) {
      car.lamps.push({ l: this.lamp(x, 0.8, z, { color: 0xfff0c0, power: 0.22, range: 6, flicker: 'unstable', glow: 1.15 }), lx: sx * 0.62, ly: 0.8, lz: 2.32 });
      car.lamps.push({ l: this.lamp(x, 0.82, z, { color: 0xff2210, power: 0.2, range: 5, flicker: 'unstable', glow: 0.8 }), lx: sx * 0.62, ly: 0.82, lz: -2.3 });
    }
    for (const [w, h, d, lx, ly, lz] of [[1.8, 0.76, 4.3, 0, 0.64, 0], [1.64, 0.6, 1.7, 0, 1.3, -0.3]]) { const c = this.addCollider({ x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0, surf: 'metal' }); c.car = car; c.dim = { w, h, d, lx, ly, lz }; car.cols.push(c); }
    this.carList.push(car); this.syncCar(car); return car;
  }
  /** push the car's transform to its meshes, colliders and lamps */
  syncCar(car) {
    const g = car.group, c = Math.cos(car.ry), s = Math.sin(car.ry), flip = Math.abs(car.roll) > 1.5 || Math.abs(car.pitch) > 1.5;
    g.position.set(car.x, car.y, car.z); if (car.qa) g.quaternion.set(car.qa[0], car.qa[1], car.qa[2], car.qa[3]); else g.rotation.set(car.pitch, car.ry, car.roll); g.updateMatrixWorld(true);
    const active = car.state === 'rest' || car.state === 'slide' || car.state === 'wreck';
    for (const col of car.cols) {
      col.dead = !active; if (!active) continue;
      if (car.state === 'wreck') {   // lying at any angle: the box that holds each part of the car, turned with the car
        const d = col.dim; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; const v = this._wv || (this._wv = new THREE.Vector3());
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { v.set(d.lx + sx * d.w / 2, d.ly + sy * d.h / 2, d.lz + sz * d.d / 2).applyMatrix4(g.matrixWorld); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
        col.x0 = x0; col.x1 = x1; col.y0 = y0; col.y1 = y1; col.z0 = z0; col.z1 = z1; this.moveCollider(col); continue;
      } const d = col.dim, ex = Math.abs(c) * d.w / 2 + Math.abs(s) * d.d / 2, ez = Math.abs(s) * d.w / 2 + Math.abs(c) * d.d / 2;
      const px = car.x + d.lx * c + d.lz * s, pz = car.z - d.lx * s + d.lz * c, ly = (car.flipped ? 1.6 - d.ly : d.ly) + (car.gy || 0); // a flipped car sits on its roof; gy = height of whatever it is parked on
      col.x0 = px - ex; col.x1 = px + ex; col.z0 = pz - ez; col.z1 = pz + ez; col.y0 = ly - d.h / 2; col.y1 = ly + d.h / 2; this.moveCollider(col);
    }
    const v = this._cv || (this._cv = new THREE.Vector3());
    for (const q of car.lamps) { v.set(q.lx, q.ly, q.lz).applyMatrix4(g.matrixWorld); q.l.x = v.x; q.l.y = v.y; q.l.z = v.z; q.l.on = car.lights; }
  }
  setCarLights(car, on) { car.lights = on; for (const q of car.lamps) q.l.on = on; }
  /** something big bumped a car: it either slides away or flips over (the usual titan-vs-car business) */
  bumpCar(car, dx, dz, power = 1, flipChance = 0.55) {
    if ((car.state !== 'rest' && car.state !== 'slide') || car.cd > 0) return; car.cd = 0.8; this.setCarLights(car, false);
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const G = this.game, c = Math.cos(car.ry), s = Math.sin(car.ry);
    if (car.gy > 0.3) { this.releaseCar(car, dx * 4, 2, dz * 4); return; }
    if (Math.random() < flipChance) {
      const along = dx * s + dz * c; car.state = 'flip'; car.t = 0; car.x0 = car.x; car.z0 = car.z; car.fx = dx; car.fz = dz; car.dist = 3 + power * 1.5; car.end = Math.abs(along) > 0.7;
      car.sign = car.end ? Math.sign(along) || 1 : -(Math.sign(dx * c - dz * s) || 1); car.from = car.flipped ? Math.PI : 0; this.syncCar(car);
    } else { car.state = 'slide'; car.vx = dx * (6 + power * 2.5); car.vz = dz * (6 + power * 2.5); }
    if (G) { G.audio.play('crash', { vol: 0.9, pos: { x: car.x, y: 1, z: car.z }, rate: 1 }); G.gore.sparks.burst(car.x, 0.6, car.z, new THREE.Vector3(dx, 0.5, dz).normalize(), 10, 3, 9, 50, 0.015, 0.03, 0.2, 0.5); }
  }
  /** is the car overlapping a wall / building / another car at this spot? */
  carBlocked(car, x, z, y = 0) {
    const c = Math.cos(car.ry), s = Math.sin(car.ry), ex = Math.abs(c) * 0.9 + Math.abs(s) * 2.1, ez = Math.abs(s) * 0.9 + Math.abs(c) * 2.1; let hit = false;
    this.query(x - ex, z - ez, x + ex, z + ez, (k) => { if (hit || k.car === car || k.y0 < -0.5 || k.y1 < y + 0.3 || k.y0 > y + 1.5) return; if (k.x1 > x - ex && k.x0 < x + ex && k.z1 > z - ez && k.z0 < z + ez) hit = true; });
    return hit;
  }
  /** a car that comes down on top of something is moved to the nearest free spot, so cars never overlap */
  freeSpotFor(car) {
    if (this.carSpotFree(car.x, car.z, car.ry, car, 0.1)) return;
    for (let rad = 1.5; rad <= 12; rad += 1.5) for (let a = 0; a < 8; a++) { const x = car.x + Math.cos(a * Math.PI / 4) * rad, z = car.z + Math.sin(a * Math.PI / 4) * rad; if (this.carSpotFree(x, z, car.ry, car, 0.1)) { car.x = x; car.z = z; return; } }
  }
  landCar(car, flip) {
    car.qa = null; car.body = null; if (!(car.gy > 0.3)) { car.gy = 0; this.freeSpotFor(car); }   // a car that came to rest ON something (a roof, another car) stays there
    car.state = 'rest'; car.vx = car.vz = car.vy = 0; car.pitch = car.roll = 0; if (flip) car.flipped = !car.flipped; car.roll = car.flipped ? Math.PI : 0; car.y = (car.flipped ? 1.6 : 0) + (car.gy || 0); car.cd = 0.5; car.holder = null; this.syncCar(car); this.navDirty = true;
    const G = this.game; if (G) { G.gore.dust.burst(car.x, car.y + 0.2, car.z, new THREE.Vector3(0, 1, 0), 8, 1, 4, 70, 0.4, 0.9, 0.8, 1.6); G.gore.sparks.burst(car.x, car.y + 0.3, car.z, new THREE.Vector3(0, 1, 0), 14, 2, 8, 80, 0.015, 0.03, 0.3, 0.7); }
  }
  updateCars(dt) {
    const G = this.game; let moving = false;
    for (const car of this.carList) {
      car.cd = Math.max(0, car.cd - dt);
      if (car.state === 'slide') {
        moving = true; const sp = Math.hypot(car.vx, car.vz), nx = car.x + car.vx * dt, nz = car.z + car.vz * dt;
        if (sp < 0.4 || this.carBlocked(car, nx, nz)) { this.landCar(car, false); continue; } car.x = nx; car.z = nz; const k = Math.max(0, sp - 9 * dt) / (sp || 1); car.vx *= k; car.vz *= k; this.syncCar(car);
        if (Math.random() < dt * 14 && G) G.gore.sparks.burst(car.x, 0.1, car.z, new THREE.Vector3(0, 1, 0), 1, 1, 3, 60, 0.01, 0.02, 0.2, 0.4);
      } else if (car.state === 'flip') {
        moving = true; car.t += dt / 0.95; const t = Math.min(1, car.t), e = t * t * (3 - 2 * t), ang = e * Math.PI;
        car.x = car.x0 + car.fx * car.dist * t; car.z = car.z0 + car.fz * car.dist * t; car.y = 4 * 1.8 * t * (1 - t) + (car.from ? 1.6 * (1 - e) : 1.6 * e);
        if (car.end) { car.pitch = car.sign * ang * (car.from ? -1 : 1); car.roll = car.from ? Math.PI : 0; } else { car.pitch = 0; car.roll = car.from ? Math.PI - car.sign * ang : car.sign * ang; }
        this.syncCar(car); if (t >= 1) { car.x = car.x0 + car.fx * car.dist; car.z = car.z0 + car.fz * car.dist; if (car.end) car.ry += Math.PI; this.landCar(car, true); if (G) { G.audio.play('crash', { vol: 1, pos: { x: car.x, y: 0.5, z: car.z } }); G.shake(0.3, 0.05); } }
      } else if (car.state === 'thrown') {
        moving = true; car.age += dt; car.fxCd = Math.max(0, car.fxCd - dt); car.bounceCd = Math.max(0, car.bounceCd - dt);
        const b = car.body, px = b.cm[0], pz = b.cm[2];
        const hard = b.step(dt, this._carGround || (this._carGround = (x, z, y) => this.groundAt(x, z, 0.06, y)));   // a real rigid body: it lands on its corners, bounces, slides, rolls
        const o = b.origin(); car.x = o[0]; car.y = o[1]; car.z = o[2]; car.qa = b.q; car.vx = b.v[0]; car.vy = b.v[1]; car.vz = b.v[2]; this.syncCar(car);
        const sp = b.speed(), P = G && G.player;
        if (P && !car.hit && sp > 5 && Math.hypot(P.x - car.x, P.z - car.z) < 2.9 && Math.abs(car.y + 0.8 - (P.y + 0.9)) < 2.3) { car.hit = true; G.hurtPlayer(60, car.x, car.z); G.shake(0.6, 0.18); }
        if (G && !car.nokill && car.age > 0.15 && sp > 5) for (const z of G.zombies.list) if (z.alive && z.tier !== 'boss' && z.tier !== 'titan' && !car.zset.has(z) && Math.hypot(z.p.x - car.x, z.p.z - car.z) < 2.6 && Math.abs(z.p.y - car.y) < 3) { car.zset.add(z); z.applyHit({ damage: 520, point: { x: z.p.x, y: z.p.y + 1, z: z.p.z }, normal: { x: 0, y: 1, z: 0 }, dir: { x: car.vx * 0.1, y: 0.4, z: car.vz * 0.1 }, zone: 'torso', explosion: true, force: 7 }); }
        // walls: it bounces off buildings and props instead of passing through them
        if (car.bounceCd <= 0 && car.age > 0.12 && sp > 1 && this.carBlocked(car, car.x, car.z, car.y)) {
          car.bounceCd = 0.25; b.cm[0] = px; b.cm[2] = pz; b.v[0] *= -0.35; b.v[2] *= -0.35; b.w[0] += (Math.random() - 0.5) * 3; b.w[2] += (Math.random() - 0.5) * 3;
          if (G && car.fxCd <= 0) { car.fxCd = 0.2; G.audio.play('crash', { vol: 1, pos: { x: car.x, y: car.y, z: car.z } }); G.shake(0.4, 0.08); G.gore.rubble.burst(car.x, car.y + 1, car.z, new THREE.Vector3(0, 1, 0), 10, 2, 7, 80, 0.04, 0.09, 0.8, 1.6); }
        } else if (G && hard > 3.5 && car.fxCd <= 0) {   // it hit the ground (or something lying on it) hard
          car.fxCd = 0.22; G.audio.play('crash', { vol: Math.min(1, 0.4 + hard / 14), pos: { x: car.x, y: 0.5, z: car.z } }); const d = Math.hypot(G.player.x - car.x, G.player.z - car.z); G.shake(Math.min(0.55, hard / 30), 0.2 * Math.max(0.2, 1 - d / 40));
          const U = new THREE.Vector3(0, 1, 0); G.gore.dust.burst(car.x, car.y + 0.2, car.z, U, 5, 1, 4, 70, 0.4, 0.9, 0.8, 1.6); G.gore.sparks.burst(car.x, car.y + 0.3, car.z, U, 8, 2, 8, 80, 0.015, 0.03, 0.3, 0.7); G.gore.rubble.burst(car.x, car.y + 0.3, car.z, U, 4, 2, 6, 80, 0.04, 0.09, 0.6, 1.2);
        }
        if (b.rest > 0.3 || car.age > 14 || car.y < -8) this.wreckCar(car);
      } else if (car.state === 'settle') {   // it has stopped moving: it tips over onto its wheels or its roof (the two ways a parked car can sit) instead of snapping into place
        moving = true; const T = car.tw; T.t += dt / T.dur; const k = Math.min(1, T.t), e = k * k * (3 - 2 * k), q = qSlerp(T.q0, T.q1, e), com = comOffset(q);
        car.x = T.cx - com[0]; car.y = T.gy - lowestRel(q) - com[1]; car.z = T.cz - com[2]; car.qa = q; this.syncCar(car);
        if (k >= 1) { car.ry = T.yaw; car.flipped = false; car.gy = T.gy; this.landCar(car, T.inverted); if (G) { G.audio.play('crash', { vol: 0.6, pos: { x: car.x, y: 0.5, z: car.z }, rate: 1.1 }); const d = Math.hypot(G.player.x - car.x, G.player.z - car.z); G.shake(0.3, 0.12 * Math.max(0.2, 1 - d / 40)); } }
      } else if (car.state === 'carried') {   // safety net: a car only stays in a boss's hands while that boss is really holding it (it died, was reset, or was interrupted: the car drops)
        const h = car.holder; if (!h || !h.alive || h.state !== 'grab' || !h.grab || h.grab.car !== car) this.releaseCar(car);
      } else if (car.state === 'rest' && car.gy > 0.3) {   // safety net: a car parked on a roof / another car must still have it under it (a ripped-off building, a car that was shoved away)
        car.chk = (car.chk || 0) - dt; if (car.chk <= 0) { car.chk = 0.4; if (this.supportUnder(car) < car.gy - 0.35) this.releaseCar(car); }
      }
    }
    if (!moving && this.navDirty) { this.navDirty = false; this.rebuildNav0(); }
  }
  /** a boss grabs this car: it stops being a solid object until it lands again */
  grabCar(car, holder) { car.qa = null; car.pitch = car.roll = 0; car.state = 'carried'; car.holder = holder || null; car.gy = 0; car.flipped = false; car.roll = car.pitch = 0; car.qa = null; this.setCarLights(car, false); this.syncCar(car); this.navDirty = true; }
  /** the car leaves whatever was holding it or supporting it: from here on it is a falling rigid body */
  launchCar(car, v, w, harmless) {
    this.setCarLights(car, false); car.state = 'thrown'; car.holder = null; car.age = 0; car.hit = !!harmless; car.nokill = !!harmless; car.zset = new Set(); car.bounceCd = 0; car.fxCd = 0; car.chk = 0;
    car.body = new CarBody(car.x, car.y, car.z, car.ry, car.pitch || 0, car.roll || 0, v, w); car.gy = 0; car.vx = v[0]; car.vy = v[1]; car.vz = v[2]; this.syncCar(car); this.navDirty = true;
  }
  throwCar(car, tx, tz, ty, speed = 26) {
    const T = clamp(Math.hypot(tx - car.x, tz - car.z) / speed, 0.55, 1.9), g = 20;
    this.launchCar(car, [(tx - car.x) / T, (ty - car.y + 0.5 * g * T * T) / T, (tz - car.z) / T], [(Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5], false);
  }
  /** let go of a car (boss died, building came down under it ...): it just drops */
  releaseCar(car, vx = 0, vy = 0, vz = 0) { this.launchCar(car, [vx, vy, vz], [(Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6], true); }
  /** the highest thing under the lowest corners of a car that is parked on something (not counting the car itself); returns the LOWEST of the four, i.e. the weakest support */
  supportUnder(car) {
    const c = Math.cos(car.ry), s = Math.sin(car.ry); let low = 1e9;
    for (const [lx, lz] of [[0.8, 2], [-0.8, 2], [0.8, -2], [-0.8, -2]]) {
      const x = car.x + lx * c + lz * s, z = car.z - lx * s + lz * c; let g = 0;
      this.query(x - 0.1, z - 0.1, x + 0.1, z + 0.1, (k) => { if (k.car === car || x < k.x0 || x > k.x1 || z < k.z0 || z > k.z1) return; if (k.y1 <= car.gy + 0.45 && k.y1 > g) g = k.y1; });
      low = Math.min(low, g);
    }
    return low;
  }
  /** the body has stopped: work out how it will end up (wheels or roof, which way it faces, what it sits on) and start the tip-over */
  /** a thrown car stays exactly where it lands, however it lands (on its side, its roof, at an angle): it no longer tips back onto its wheels */
  wreckCar(car) {
    const b = car.body; if (car.y < -6) { b.cm[1] += 12; return; }   // fell out of the world: back up, it lands again
    car.state = 'wreck'; car.qa = b.q.slice(); car.body = null; car.vx = car.vy = car.vz = 0; car.cd = 0.5; car.holder = null; car.gy = 0; car.flipped = false; this.syncCar(car); this.navDirty = true;
    const G = this.game; if (G) { G.audio.play('crash', { vol: 0.6, pos: { x: car.x, y: 0.5, z: car.z }, rate: 1.1 }); G.gore.dust.burst(car.x, car.y + 0.2, car.z, new THREE.Vector3(0, 1, 0), 8, 1, 4, 70, 0.4, 0.9, 0.8, 1.6); }
  }
  settleCar(car) {
    const b = car.body; if (car.y < -6) { b.cm[1] += 12; }   // fell out of the world: back up, it lands again
    const rp = restPose(b), u = b.up()[1]; let inverted = rp.inverted; if (Math.abs(u) < 0.5) inverted = Math.random() < 0.35;   // on its side: usually it falls back on its wheels
    const yaw = rp.yaw === null ? car.ry : rp.yaw, q1 = qFromEuler(0, yaw, inverted ? Math.PI : 0), cs = Math.cos(yaw), sn = Math.sin(yaw), low = b.lowest();
    let top = 0, bot = 1e9;
    for (const [lx, lz] of [[0.9, 2.15], [-0.9, 2.15], [0.9, -2.15], [-0.9, -2.15]]) { const gh = this.groundAt(b.cm[0] + lx * cs + lz * sn, b.cm[2] - lx * sn + lz * cs, 0.1, low + 0.1); top = Math.max(top, gh); bot = Math.min(bot, gh); }
    const dotq = Math.abs(b.q[0] * q1[0] + b.q[1] * q1[1] + b.q[2] * q1[2] + b.q[3] * q1[3]), ang = 2 * Math.acos(Math.min(1, dotq));
    car.tw = { t: 0, dur: clamp(ang / 4, 0.15, 0.6), q0: b.q.slice(), q1, cx: b.cm[0], cz: b.cm[2], gy: top - bot > 0.45 ? bot : top, inverted, yaw };   // hanging over an edge: it ends up at the lower level (and is moved to a free spot)
    car.state = 'settle';
  }

  MAX_CARS = 5;
  /** is there room for a car here (nothing solid, no other car)? */
  carSpotFree(x, z, ry, self = null, margin = 0.5) {
    const c = Math.cos(ry), s = Math.sin(ry), ex = Math.abs(c) * 0.9 + Math.abs(s) * 2.2 + margin, ez = Math.abs(s) * 0.9 + Math.abs(c) * 2.2 + margin; let free = true;
    if (Math.abs(x) > 44 || Math.abs(z) > 44 || this.fixtureNear(x, z, ex, ez)) return false;
    this.query(x - ex, z - ez, x + ex, z + ez, (k) => { if (!free || (self && k.car === self) || k.y1 < 0.3 || k.y0 > 1.6) return; if (k.x1 > x - ex && k.x0 < x + ex && k.z1 > z - ez && k.z0 < z + ez) free = false; });
    return free;
  }
  // five cars at most on the whole map, parked in the streets, and never overlapping a building, a prop or each other
  cars() {
    const r = this.rng, paints = ['carRed', 'carBlue', 'carWhite', 'carGreen', 'carGray', 'carYellow', 'carRust', 'carRust'];
    for (let i = 0; i < 80 && this.carList.length < this.MAX_CARS; i++) {
      let x, z, alongX;
      if (r.chance(0.5)) { x = r.pick([-15, 15]) + r.range(-1.5, 1.5); z = r.range(-42, 42); alongX = false; } else { x = r.range(-42, 42); z = r.pick([-15, 15]) + r.range(-1.5, 1.5); alongX = true; }
      if (Math.hypot(x - this.playerStart.x, z - this.playerStart.z) < 9 || (Math.abs(x) < 14 && z < -22 && z > -40)) continue;
      const base = alongX ? Math.PI / 2 : 0, ry = base + (r.chance(0.5) ? Math.PI : 0);   // half of them face the other way
      if (!this.carSpotFree(x, z, ry, null, 1.2)) continue;
      this.car(x, z, ry, r.pick(paints));
    }
  }
  barrelsAndClutter() {
    const r = this.rng, want = 5 + Math.min(this.level, 10);   // fewer barrels than before, and far apart (see barrelOk)
    for (let i = 0, n = 0; i < 160 && n < want; i++) {
      let x = r.pick([-15, 15]) + r.range(-2.5, 2.5), z = r.range(-42, 42); if (r.chance(0.5)) { x = r.range(-42, 42); z = r.pick([-15, 15]) + r.range(-2.5, 2.5); }
      if (Math.hypot(x - this.playerStart.x, z - this.playerStart.z) < 10 || !this.barrelOk(x, z) || !this.propFree(x, z, 0.3, 0.3, 0.8, 0.12, 1.2)) continue; this.barrel(x, z, true); n++;
    }
    for (let i = 0, n = 0; i < 120 && n < 14; i++) {
      const x = r.range(-44, 44), z = r.range(-44, 44); if (Math.hypot(x - this.playerStart.x, z - this.playerStart.z) < 8) continue;
      if (Math.abs(((x + 30) % 30 + 30) % 30 - 15) > 6 && Math.abs(((z + 30) % 30 + 30) % 30 - 15) > 6) continue;
      if (r.chance(0.5)) { const ry = r.chance(0.5) ? 0 : Math.PI / 2; if (!this.propFree(x, z, ry ? 0.3 : 1.5, ry ? 1.5 : 0.3, 0.9, 0.12, 1.2)) continue; this.barrier(x, z, ry); }
      else { const sz = r.range(0.7, 1.2); if (!this.propFree(x, z, sz / 2, sz / 2, 0.8, 0.12, 1.4)) continue; this.crate(x, z, sz); }
      n++;
    }
  }
  makeDropLamps() { for (let i = 0; i < 72; i++) { const l = this.lamp(0, -50, 0, { color: 0xffffff, power: 0.05, range: 3, glow: 1, on: false }); l.pool = true; this.dropLamps.push(l); } }

  /** the weapon itself, lying along local x, about 1.4 units long (used on the store boards) */
  weaponModel(type) {
    const g = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.6, ...o }), steel = std({ color: 0x4a4e55 }), dark = std({ color: 0x1a1c20 }), olive = std({ color: 0x4a5a34, metalness: 0.4 }), poly = std({ color: 0x24262b, metalness: 0.2, roughness: 0.7 }), wood = std({ color: 0x6a4524, metalness: 0.05, roughness: 0.7 }), brass = std({ color: 0xc89a3a, metalness: 0.9, roughness: 0.3 });
    const box = (w, h, d, m, x, y, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    const cyl = (r, len, m, x, y, z = 0, rTop = r) => { const geo = new THREE.CylinderGeometry(rTop, r, len, 14); geo.rotateZ(-Math.PI / 2); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    if (type === 'armor') {   // a bulletproof vest: ballistic panels, plate pockets, shoulder straps and cummerbund
      const nylon = std({ color: 0x2c3326, roughness: 0.9, metalness: 0.05 }), plate = std({ color: 0x15171a, roughness: 0.4, metalness: 0.5 }), webbing = std({ color: 0x4a5238, roughness: 0.95, metalness: 0 });
      box(0.07, 0.62, 0.52, nylon, 0, 0, 0); box(0.075, 0.5, 0.36, plate, 0.045, -0.02, 0); box(0.075, 0.5, 0.36, plate, -0.045, -0.02, 0);
      for (const sz of [-1, 1]) { box(0.08, 0.2, 0.1, nylon, 0, 0.38, sz * 0.2); box(0.085, 0.05, 0.12, webbing, 0, 0.5, sz * 0.2); box(0.1, 0.1, 0.07, webbing, 0.055, -0.3, sz * 0.12); }
      for (let i = 0; i < 4; i++) box(0.095, 0.012, 0.5, webbing, 0.052, -0.22 + i * 0.1, 0); box(0.05, 0.1, 0.18, nylon, 0.07, 0.15, 0);
      g.scale.setScalar(1.5); g.rotation.y = -Math.PI / 2; g.position.y = 0.3; const wrap = new THREE.Group(); wrap.add(g); wrap.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return wrap;
    }
    if (type === 'medkit') { const k = this.itemModel('health'); k.scale.setScalar(3.4); k.position.y = 0.02; const wrap = new THREE.Group(); wrap.add(k); return wrap; }
    if (type === 'sniper') {
      box(0.42, 0.1, 0.06, poly, -0.36, -0.01); box(0.03, 0.13, 0.065, dark, -0.58, -0.01); box(0.36, 0.075, 0.06, steel, 0.02, 0.0); cyl(0.016, 0.8, steel, 0.55, 0.01); cyl(0.024, 0.12, dark, 0.98, 0.01);
      cyl(0.028, 0.34, dark, 0.04, 0.085); cyl(0.04, 0.09, dark, 0.2, 0.085, 0, 0.032); cyl(0.032, 0.06, dark, -0.15, 0.085); box(0.03, 0.04, 0.03, steel, -0.04, 0.05); box(0.03, 0.04, 0.03, steel, 0.14, 0.05);
      box(0.1, 0.07, 0.04, poly, 0.05, -0.065); box(0.04, 0.09, 0.04, poly, -0.2, -0.075); box(0.02, 0.02, 0.07, steel, 0.02, 0.025, 0.055);
    } else if (type === 'minigun') {
      box(0.34, 0.15, 0.14, steel, -0.12, 0.0); box(0.18, 0.05, 0.1, dark, -0.1, 0.1); box(0.05, 0.12, 0.05, poly, -0.24, -0.12); box(0.05, 0.1, 0.05, poly, 0.02, -0.11);
      const drum = cyl(0.1, 0.14, olive, -0.3, -0.03); drum.rotation.x = Math.PI / 2; drum.rotation.z = 0;
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; cyl(0.012, 0.62, steel, 0.5, Math.sin(a) * 0.05, Math.cos(a) * 0.05); }
      cyl(0.075, 0.03, dark, 0.35, 0, 0); cyl(0.075, 0.03, dark, 0.78, 0, 0); cyl(0.045, 0.2, dark, 0.14, 0, 0);
      for (let i = 0; i < 8; i++) cyl(0.012, 0.05, brass, -0.2 + i * 0.045, -0.1, 0.07);
    } else {   // rpg
      cyl(0.05, 1.0, olive, 0.05, 0.02); cyl(0.085, 0.2, olive, -0.5, 0.02, 0, 0.05); cyl(0.058, 0.04, dark, 0.52, 0.02);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 12), std({ color: 0xb02a18, metalness: 0.3 })); nose.rotation.z = -Math.PI / 2; nose.position.set(0.7, 0.02, 0); g.add(nose); cyl(0.04, 0.2, olive, 0.6, 0.02);
      box(0.04, 0.12, 0.04, poly, 0.0, -0.08); box(0.04, 0.1, 0.04, poly, 0.3, -0.07); box(0.18, 0.05, 0.05, steel, 0.12, -0.035); box(0.02, 0.07, 0.04, steel, 0.1, 0.09); box(0.02, 0.05, 0.04, steel, 0.4, 0.085);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; box(0.06, 0.1 * Math.abs(Math.cos(a)) + 0.004, 0.1 * Math.abs(Math.sin(a)) + 0.004, dark, 0.84, 0.02); }
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  /** the 3D model of a purchasable / droppable item (ammo box, rockets, medkit ...), standing on y = 0 */
  itemModel(type) {
    const g = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.35, ...o }), box = (w, h, d, mat, px = 0, py = 0, pz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(px, py, pz); g.add(m); return m; };
    const brass = std({ color: 0xc89a3a, metalness: 0.9, roughness: 0.3 }), lead = std({ color: 0x8a6a4a, metalness: 0.7, roughness: 0.4 });
    const labelTex = (a, b, col) => new THREE.MeshStandardMaterial({ map: ctex(ammoLabelCanvas(a, b, col)), roughness: 0.7 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
    if (type === 'pistol') {            // small olive box of 9mm with rounds standing on top
      box(0.3, 0.14, 0.2, std({ color: 0x4d5a2b }), 0, 0.07, 0); box(0.302, 0.05, 0.202, std({ color: 0x2b3318 }), 0, 0.115, 0); const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), labelTex('9MM', 'PISTOL', '#2f5a6a')); lb.position.set(0, 0.065, 0.1015); g.add(lb);
      for (let i = 0; i < 6; i++) { add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.035, 8), brass, -0.1 + i * 0.04, 0.175, (i % 2) * 0.05 - 0.025); add(new THREE.CylinderGeometry(0.005, 0.0095, 0.014, 8), lead, -0.1 + i * 0.04, 0.1995, (i % 2) * 0.05 - 0.025); }
    } else if (type === 'ar') {         // long wooden crate, tan lid, rifle rounds laid on top
      box(0.5, 0.2, 0.26, std({ color: 0x5a4226, roughness: 0.85 }), 0, 0.1, 0); box(0.505, 0.04, 0.265, std({ color: 0x35260f }), 0, 0.17, 0); box(0.04, 0.205, 0.265, std({ color: 0xd8b030 }), -0.17, 0.1, 0); box(0.04, 0.205, 0.265, std({ color: 0xd8b030 }), 0.17, 0.1, 0);
      const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), labelTex('5.56', 'RIFLE', '#7a5a14')); lb.position.set(0, 0.1, 0.1325); g.add(lb);
      for (let i = 0; i < 9; i++) { const x = -0.12 + (i % 3) * 0.12, z = -0.06 + ((i / 3) | 0) * 0.06; add(new THREE.CylinderGeometry(0.0105, 0.0105, 0.05, 8), brass, x, 0.218, z, Math.PI / 2); add(new THREE.CylinderGeometry(0.004, 0.0105, 0.018, 8), lead, x, 0.218, z + 0.034, Math.PI / 2); }
    } else if (type === 'shotgun') {    // red box of 12 gauge shells, a few shells standing on top
      box(0.34, 0.14, 0.22, std({ color: 0x8a1a12 }), 0, 0.07, 0); box(0.342, 0.04, 0.222, std({ color: 0x5a0e0a }), 0, 0.12, 0); const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.1), labelTex('12GA', 'SHELLS', '#222')); lb.position.set(0, 0.07, 0.1115); g.add(lb);
      const hull = std({ color: 0xc02a1c, roughness: 0.5, metalness: 0.1 });
      for (let i = 0; i < 5; i++) { const x = -0.1 + i * 0.05, z = (i % 2) * 0.05 - 0.025; add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.06, 10), hull, x, 0.22, z); add(new THREE.CylinderGeometry(0.0135, 0.0135, 0.014, 10), brass, x, 0.19, z); }
    } else if (type === 'sniper') {     // slim black case with big brass cartridges
      box(0.42, 0.11, 0.17, std({ color: 0x1a1c20, metalness: 0.6 }), 0, 0.055, 0); box(0.424, 0.02, 0.174, std({ color: 0x3a3c42, metalness: 0.7 }), 0, 0.11, 0); const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.08), labelTex('.338', 'SNIPER', '#5a2a7a')); lb.position.set(0, 0.055, 0.0865); g.add(lb);
      for (let i = 0; i < 4; i++) { const x = -0.12 + i * 0.08; add(new THREE.CylinderGeometry(0.014, 0.017, 0.1, 10), brass, x, 0.14, 0, Math.PI / 2); add(new THREE.ConeGeometry(0.0145, 0.05, 10), lead, x, 0.14, 0.073, Math.PI / 2); }
    } else if (type === 'minigun') {    // belt of brass rounds in a grey can
      box(0.36, 0.16, 0.2, std({ color: 0x4a4f55, metalness: 0.5 }), 0, 0.08, 0); box(0.362, 0.03, 0.202, std({ color: 0x2a2d31, metalness: 0.5 }), 0, 0.17, 0); const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.09), labelTex('7.62', 'MINIGUN', '#8a2a14')); lb.position.set(0, 0.08, 0.1015); g.add(lb);
      for (let i = 0; i < 8; i++) add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.045, 8), brass, -0.14 + i * 0.04, 0.215, 0, Math.PI / 2);
    } else if (type === 'rpg') {        // an olive rocket-propelled grenade lying on a little rack
      box(0.5, 0.05, 0.16, std({ color: 0x3a2e1c, roughness: 0.9 }), 0, 0.025, 0); const body = std({ color: 0x4a5a34, roughness: 0.5, metalness: 0.5 });
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 12), body, 0, 0.09, 0, 0, 0, Math.PI / 2); add(new THREE.SphereGeometry(0.06, 12, 10), std({ color: 0xb02a18, roughness: 0.4 }), 0.22, 0.09, 0);
      add(new THREE.CylinderGeometry(0.045, 0.035, 0.1, 12), body, -0.18, 0.09, 0, 0, 0, Math.PI / 2); for (const a of [0, 1.57, 3.14, 4.71]) add(new THREE.BoxGeometry(0.06, 0.004, 0.05), std({ color: 0x2a2a2a, metalness: 0.6 }), -0.22, 0.09 + Math.sin(a) * 0.045, Math.cos(a) * 0.045, a);
    } else if (type === 'health') {     // white first-aid case with a red cross
      box(0.3, 0.16, 0.2, std({ color: 0xe6e6e0, roughness: 0.6, metalness: 0.05 }), 0, 0.08, 0); box(0.1, 0.03, 0.05, std({ color: 0x9a9a94 }), 0, 0.175, 0);
      for (const f of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), new THREE.MeshStandardMaterial({ map: ctex(medCanvas()), roughness: 0.6 })); m.position.set(0, 0.085, 0.1015 * f); if (f < 0) m.rotation.y = Math.PI; g.add(m); }
    } else {                            // frag grenades in a small crate
      box(0.34, 0.1, 0.22, std({ color: 0x2d3b22 }), 0, 0.05, 0); const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), labelTex('FRAG', 'x2', '#6a2a14')); lb.position.set(0, 0.05, 0.1115); g.add(lb);
      for (const sx of [-0.08, 0.08]) { const b = add(new THREE.SphereGeometry(0.058, 12, 10), std({ color: 0x3a4a2a, roughness: 0.45, metalness: 0.5 }), sx, 0.175, 0); b.scale.y = 1.15; add(new THREE.CylinderGeometry(0.018, 0.022, 0.04, 8), std({ color: 0x8a8a8a, metalness: 0.9 }), sx, 0.25, 0); add(new THREE.BoxGeometry(0.012, 0.07, 0.02), std({ color: 0x9a9a9a, metalness: 0.9 }), sx + 0.03, 0.22, 0); }
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  /** one drop lying on the map: a model, a glow in the colour of its rarity, and a light beam for the rare stuff */
  pickup(x, y, z, type) {
    const g = this.itemModel(type), rar = RARITY[ITEM_RARITY[type]]; g.position.set(x, y, z); g.rotation.y = this.rng.range(0, TAU);
    if (rar !== RARITY.common && rar !== RARITY.uncommon) {
      const h = rar === RARITY.rare ? 1.8 : rar === RARITY.epic ? 2.6 : 3.4, beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.14, h, 10, 1, true), new THREE.MeshBasicMaterial({ color: rar.color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = h / 2; g.add(beam);
    }
    this.group.add(g);
    const glow = this.dropLamps.find((l) => !l.taken) || null; if (glow) { glow.taken = true; glow.on = true; glow.x = x; glow.y = y + 0.45; glow.z = z; glow.color.setHex(rar.color); glow.glow = rar.glow; }
    const k = { mesh: g, type, amount: DROP_AMOUNT[type], x, y, z, alive: true, seed: Math.random() * 10, glow, rarity: rar }; this.pickups.push(k); return k;
  }
  clearDrops() {
    for (const k of this.pickups) { this.group.remove(k.mesh); k.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); if (k.glow) { k.glow.on = false; k.glow.taken = false; } }
    this.pickups.length = 0;
  }
  /**
   * Fresh ammo / medkits on the map: how many of each depends on the rarity of the item (common = plenty, legendary = a rare find).
   * Only ammo for weapons the player owns is placed. Called when a level starts and again when the sun rises.
   */
  refreshDrops(level, owned) {
    this.clearDrops(); const rng = new Rng((Math.random() * 2 ** 31) | 0), plan = [];
    const roll = (n) => Math.floor(n) + (rng.chance(n - Math.floor(n)) ? 1 : 0), boost = 1 + level * 0.02;
    for (const type of ['pistol', 'shotgun', 'ar', 'sniper', 'minigun', 'rpg']) if (owned[type]) for (let i = roll(RARITY[ITEM_RARITY[type]].count * boost); i > 0; i--) plan.push(type);
    for (let i = roll(RARITY[ITEM_RARITY.grenade].count * boost); i > 0; i--) plan.push('grenade');
    for (let i = 4 + (level >= 10 ? 1 : 0) + (level % 5 === 0 ? 1 : 0); i > 0; i--) plan.push('health');   // a few medkits: they replace the old automatic regeneration
    const spots = this.spawn, upper = this.slabRects.filter((r) => (r[1] - r[0]) > 3 && (r[3] - r[2]) > 3 && this.buildingAt((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, 0));
    const placed = [], free = (x, z) => placed.every((q) => Math.hypot(q.x - x, q.z - z) > 3.2);
    for (const type of plan) {
      const rare = ['rare', 'epic', 'legendary'].includes(ITEM_RARITY[type]);
      for (let tries = 0; tries < 14; tries++) {
        let x, z, y = 0.12;
        if (rare && upper.length && rng.chance(0.4)) { const r = rng.pick(upper); x = rng.range(r[0] + 0.8, r[1] - 0.8); z = rng.range(r[2] + 0.8, r[3] - 0.8); y = FH + 0.02; } else { const c = rng.pick(spots); x = c.x; z = c.z; }
        if (!free(x, z)) continue; placed.push({ x, z }); this.pickup(x, y, z, type); break;
      }
    }
    // a few supplies down in the sewers, for the ones brave enough to go and look
    if (this.sewerSpawn && this.sewerSpawn.length) {
      const have = ['pistol', 'shotgun', 'ar', 'sniper', 'minigun', 'rpg'].filter((t) => owned[t]), pool = ['health', 'grenade', ...have, ...have];
      for (let i = 0; i < 4 && pool.length; i++) { const c = rng.pick(this.sewerSpawn); if (!placed.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 3.2)) continue; placed.push({ x: c.x, z: c.z }); this.pickup(c.x, SY + 0.12, c.z, rng.pick(pool)); }
    }
  }
  /** barrels that were shot or blown up come back at the start of every level */
  resetBarrels() { for (const b of this.barrels) { const B = b.bid >= 0 ? this.buildings[b.bid] : null; if (B && !B.alive) continue; b.c.dead = false; b.fuse = -1; b.leak = null; b.mesh.visible = true; b.mesh.position.set(b.x, b.y, b.z); } this.navDirty = true; }

  // ---------------- buildings that can be torn off ----------------
  buildingAt(x, z, pad = 0.2) { for (const B of this.buildings) if (B.alive && x > B.x0 - pad && x < B.x1 + pad && z > B.z0 - pad && z < B.z1 + pad) return B; return null; }
  /** the boss rips a whole building out of the ground and throws it; everything inside is exposed */
  ripBuilding(B, fromX, fromZ) {
    if (!B.alive) return; B.alive = false; const G = this.game;
    for (const c of B.colliders) c.dead = true;
    for (const l of B.lamps) l.on = false;
    for (const s of this.signs) if (s.bid === B.id) { s.dead = true; if (s.glow) s.glow.on = false; }
    this.stores = this.stores.filter((s) => s.bid !== B.id); this.stairs = this.stairs.filter((s) => s.bounds.x0 !== B.x0 || s.bounds.z0 !== B.z0);
    for (const b of B.barrels) if (!b.c.dead && b.fuse < 0) { b.fuse = 0.15 + Math.random() * 0.9; b.leak = null; }
    for (const k of this.pickups) if (k.alive && k.y > FH - 0.5 && k.x > B.x0 && k.x < B.x1 && k.z > B.z0 && k.z < B.z1) { k.alive = false; k.mesh.visible = false; if (k.glow) k.glow.on = false; }
    this.shatterBuilding(B, fromX, fromZ);
    this.spinners = this.spinners.filter((sp) => !B.pivot.children.includes(sp.m));   // (their pieces are removed together with the rest below)
    this.navDirty = true;
    if (G) {
      for (const z of G.zombies.list) if (z.alive && z.p.x > B.x0 - 0.5 && z.p.x < B.x1 + 0.5 && z.p.z > B.z0 - 0.5 && z.p.z < B.z1 + 0.5 && z.tier !== 'titan') { z.floor = 0; z.p.y = 0; z.climb = null; }
      const U = new THREE.Vector3(0, 1, 0), P = G.gore.q.particles;
      for (let i = 0; i < 10; i++) { const x = B.x0 + Math.random() * (B.x1 - B.x0), z = B.z0 + Math.random() * (B.z1 - B.z0); G.gore.dust.burst(x, 0.3, z, U, Math.round(7 * P) + 1, 2, 8, 80, 1.2, 2.8, 1.4, 3); G.gore.rubble.burst(x, 0.3, z, U, Math.round(10 * P) + 1, 3, 11, 80, 0.05, 0.14, 1, 2.2); }
      G.audio.play('rip', { vol: 1, pos: { x: B.cx, y: 2, z: B.cz }, jitter: false }); G.shake(1.4, 0.16); G.zombies.noise(B.cx, B.cz, 80);
      const P0 = G.player; if (P0.x > B.x0 && P0.x < B.x1 && P0.z > B.z0 && P0.z < B.z1) G.hurtPlayer(20, B.cx, B.cz);   // debris
    }
  }
  /** The building is torn apart piece by piece: its walls, floors and roof are cut into chunks (see shatter.js). The side nearest the boss breaks loose first and the
   *  roof last, each chunk is flung away from the boss, tumbles, bounces and lands as rubble; the thin foundation pad stays where it was. */
  shatterBuilding(B, fromX, fromZ) {
    for (const m of B.decals || []) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); } B.decals = [];   // the graffiti and blood just fall away with the walls
    B.pivot.position.set(B.cx, 0, B.cz); B.pivot.updateMatrixWorld(true);   // (it was shaking a little before the tear)
    this.spinners = this.spinners.filter((sp) => !B.pivot.children.includes(sp.m));   // spinning props become ordinary flying pieces
    const dx = B.cx - fromX, dz = B.cz - fromZ, l = Math.hypot(dx, dz) || 1, dir = { x: dx / l, z: dz / l };
    const info = { cx: B.cx, cz: B.cz, x0: B.x0, x1: B.x1, z0: B.z0, z1: B.z1, H: B.floors * FH + 0.3 };
    const add = (mesh, c) => {
      const plan = planChunk(c, info, dir, Math.random);
      this.debris.push(Object.assign({ mesh, hx: c.hx, hy: c.hy, hz: c.hz, px: c.cx, py: c.cy, pz: c.cz, rx: mesh.rotation.x, ry: mesh.rotation.y, rz: mesh.rotation.z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, delay: 0, state: plan ? 'wait' : 'stay', age: 0, t: 0, life: 12 + Math.random() * 8, hit: false }, plan || {}));
    };
    for (const m of B.meshes) {
      const g = m.geometry, A = g.attributes, chunks = chunkTriangles(A.position.array, A.normal.array, A.uv ? A.uv.array : null, g.index ? g.index.array : null, 3.0, 1.65, B.x0, B.z0);
      for (const c of chunks) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(c.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(c.nor, 3)); if (c.uv) geo.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2));
        const mesh = new THREE.Mesh(geo, m.material); mesh.castShadow = m.castShadow; mesh.receiveShadow = true; mesh.position.set(c.cx, c.cy, c.cz); this.group.add(mesh); add(mesh, c);
      }
      m.parent && m.parent.remove(m); g.dispose();
    }
    for (const o of B.pivot.children.slice()) {   // signs, props and the like each fly off as one piece
      this.group.attach(o); o.rotation.order = 'XYZ'; add(o, { cx: o.position.x, cy: o.position.y, cz: o.position.z, hx: 0.4, hy: 0.4, hz: 0.4 });
    }
    this.group.remove(B.pivot);
  }
  updateDebris(dt) {
    if (!this.debris.length) return;
    const G = this.game, P = G && G.player, U = new THREE.Vector3(0, 1, 0); this.debrisFx -= dt; this.debrisHurt -= dt; this.debrisSnd -= dt; this.debrisShake -= dt; let launched = 0, sx = 0, sz = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const c = this.debris[i], m = c.mesh; c.age += dt;
      if (c.state === 'stay') continue;
      if (c.state === 'wait') {
        if (c.age < c.delay) { const a = 0.03 * Math.min(1, c.age * 2); m.position.set(c.px + (Math.random() - 0.5) * a, c.py + (Math.random() - 0.5) * a, c.pz + (Math.random() - 0.5) * a); continue; }   // it strains before it gives way
        c.state = 'fly'; launched++; sx += c.px; sz += c.pz;
        if (G && Math.random() < 0.6) { G.gore.dust.burst(c.px, c.py, c.pz, U, 2, 1, 5, 80, 0.8, 1.8, 0.8, 1.6); G.gore.rubble.burst(c.px, c.py, c.pz, U, 3, 2, 8, 80, 0.04, 0.1, 0.7, 1.4); }
      }
      const hit = stepChunk(c, dt); m.position.set(c.px, c.py, c.pz); m.rotation.set(c.rx, c.ry, c.rz);
      if (c.state === 'fly') {
        if (hit > 4 && G && this.debrisFx <= 0) { this.debrisFx = 0.1; const d = Math.hypot(P.x - c.px, P.z - c.pz); G.audio.play('crash', { vol: Math.min(0.9, 0.2 + hit / 18) * Math.max(0.25, 1 - d / 60), pos: { x: c.px, y: 0.5, z: c.pz }, rate: 1 + Math.random() * 0.5 }); G.gore.dust.burst(c.px, 0.2, c.pz, U, 3, 1, 4, 70, 0.6, 1.4, 0.8, 1.6); G.gore.rubble.burst(c.px, 0.3, c.pz, U, 4, 2, 7, 80, 0.04, 0.1, 0.6, 1.2); }
        if (!c.hit && P && this.debrisHurt <= 0 && G && !G.over && Math.hypot(c.vx, c.vy, c.vz) > 8 && Math.hypot(P.x - c.px, P.z - c.pz) < 1.1 + Math.max(c.hx, c.hz) * 0.8 && Math.abs(c.py - (P.y + 0.9)) < 1.4 + c.hy) { c.hit = true; this.debrisHurt = 0.7; G.hurtPlayer(12, c.px, c.pz); }   // a flying chunk of wall hits you
      } else if (c.state === 'rest') {
        c.t += dt; if (c.t > c.life) { const k = 1 - (c.t - c.life) / 1.4; if (k <= 0) { this.group.remove(m); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.debris.splice(i, 1); continue; } m.scale.setScalar(k); }   // rubble crumbles away after a while
      }
    }
    if (launched && G) {
      if (this.debrisSnd <= 0) { this.debrisSnd = 0.3; G.audio.play('rip', { vol: 0.7, pos: { x: sx / launched, y: 2, z: sz / launched }, jitter: true, rate: 0.8 + Math.random() * 0.5 }); }
      if (this.debrisShake <= 0) { this.debrisShake = 0.22; const d = Math.hypot(P.x - sx / launched, P.z - sz / launched); G.shake(0.55 * Math.max(0.2, 1 - d / 45), 0.12); }
    }
  }
  /** blocked-cell map of the ground floor, rebuilt whenever a car moved or a building came down */
  rebuildNav0() {
    const nav = this.nav; nav.b0.fill(0); nav.bz.fill(0);
    for (const c of this.colliders) if (!c.dead && c.y1 > 0.45 && c.y0 < 1.8) { nav.markBox(nav.b0, c, 0.38, 1); if (!c.climb) nav.markBox(nav.bz, c, 0.38, 1); }   // bz: the zombies' grid, crates and barriers do not block it
    for (const s of this.stairs) s.dBottom = nav.bfs(nav.b0, s.bi);
    if (this.manholes.length) this.manholeSurface();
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
    for (const c of this.colliders) if (c.y1 > 0.45 && c.y0 < 1.8) { nav.markBox(nav.b0, c, PAD, 1); if (!c.climb) nav.markBox(nav.bz, c, PAD, 1); }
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
    if (this.manholes.length) this.manholeSurface();
  }
  // every walkable cell on a 1 m grid that the player can actually reach: zombies may now crawl out of the ground anywhere on the map
  makeSpawns() {
    const nav = this.nav, si = nav.freeNear(nav.b0, this.playerStart.x, this.playerStart.z), reach = nav.bfs(nav.b0, si); this.spawn = []; this.spawnInner = []; this.spawnOuter = [];
    for (let j = 0; j < NAV_N; j += 2) for (let i = 0; i < NAV_N; i += 2) {
      const x = nav.center(i), z = nav.center(j); if (Math.abs(x) > 45.5 || Math.abs(z) > 45.5) continue;
      const idx = j * NAV_N + i; if (nav.b0[idx] || reach[idx] === 32767) continue; const pt = { x, z }; this.spawn.push(pt);
      (Math.max(Math.abs(x), Math.abs(z)) <= INNER_R ? this.spawnInner : this.spawnOuter).push(pt);   // inner = the middle of the map (the plaza and the streets around it)
    }
  }
  // which stairs is this point inside (for upper-floor logic)
  stairsAt(x, z) { for (const s of this.stairs) { const b = s.bounds; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return s; } return null; }

  // ---------------- per-frame ----------------
  update(dt, t, cam, playerPos) {
    this.air ??= new Air(this.scene, Math.round(900 * (this.q.particles ?? 1))); this.air.update(dt, t, cam);
    for (const l of this.lamps) { this.updateLamp(l, dt, t); if (l.beam) { l.beam.visible = l.f > 0.05; l.beam.material.uniforms.k.value = l.f; } }
    LIQUID.value = t; this.updateCars(dt); this.updateDebris(dt); if (this.manholes.length) this.updateSewer(dt, t); const under = playerPos.y < -2; for (const sp of this.spinners) sp.m.rotation.y = sp.base + (sp.sway ? Math.sin(t * 0.8) * 0.4 : t * 0.9); const day = this.dayAmt, nightK = 1 - day * 0.97;
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.12; const px = playerPos.x, py = playerPos.y, pz = playerPos.z;
      for (const l of this.lamps) l.d = (l.x - px) ** 2 + (l.y - py) ** 2 + (l.z - pz) ** 2;
      const near = this.lamps.filter((l) => l.on && l.power > 0.3 && l.d < 1600 && (l.y < -2) === (py < -2)).sort((a, b) => a.d - b.d).slice(0, this.lightPool.length);
      this.lightPool.forEach((pl, i) => { pl.userData.lamp = near[i] || null; });
    }
    for (const pl of this.lightPool) {
      const l = pl.userData.lamp; if (!l) { pl.intensity = 0; continue; }
      pl.position.set(l.x, l.y, l.z); pl.color.copy(l.color); pl.distance = l.range * 1.4; pl.intensity = l.power * l.f * 38 * (l.y < -2 ? 1 : nightK);
    }
    // glow billboards
    cam.getWorldQuaternion(this.camQuat); const m = this._m, p = this._p, s = this._s, c = this._c;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i]; const d2 = (l.x - cam.position.x) ** 2 + (l.z - cam.position.z) ** 2; const vis = l.f > 0.01 && d2 < 70 * 70 && (l.y < -2) === under;
      p.set(l.x, l.y, l.z); s.setScalar(vis ? l.glow * (l.ground ? 3.5 : 1.8) : 0); m.compose(p, this.camQuat, s); this.glow.setMatrixAt(i, m);
      c.copy(l.color).multiplyScalar(l.f * 0.55 * (l.y < -2 ? 1 : l.pool ? 1 - day * 0.6 : nightK)); this.glow.setColorAt(i, c);
      if (l.puddle !== undefined) { c.copy(l.color).multiplyScalar(l.f * 0.22 * nightK); this.puddles.setColorAt(l.puddle, c); }
    }
    this.glow.instanceMatrix.needsUpdate = true; this.glow.instanceColor.needsUpdate = true; this.puddles.instanceColor.needsUpdate = true;
    for (const k of this.pickups) if (k.alive) { k.mesh.position.y = k.y + 0.2 + Math.sin(t * 2 + k.seed) * 0.04; k.mesh.rotation.y += dt * 0.6; if (k.glow) k.glow.y = k.y + 0.45; }
  }

  // High preset: render the street once into a cube map so the black car windows act as real mirrors
  bakeMirror(renderer, x = 0, z = 0) {
    if (!this.mirrorWindows) return;
    if (!this.mirrorRT) this.mirrorRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.2, 160, this.mirrorRT); cc.position.set(x, 1.6, z); this.scene.add(cc);
    try { cc.update(renderer, this.scene); this.mats.glass.envMap = this.mirrorRT.texture; this.mats.glass.needsUpdate = true; } catch (e) { console.warn('mirror bake failed', e); }
    this.scene.remove(cc);
  }

  dispose() {
    if (this.mirrorRT) this.mirrorRT.dispose();
    this.scene.remove(this.group); this.lightPool.forEach((l) => this.scene.remove(l));
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}

installDecor(World);
installSewer(World);
