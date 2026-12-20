// Set dressing for the web city, the same as the Unity edition: nailed-up window barricades, window and door frames, stair stringers / handrails / nosings,
// roof parapets and rooftop clutter, plinths, cornices and pilasters, graffiti (exactly one JYMER1102 logo and one Claude asterisk per level), and blood,
// claw marks, rain stains, cracks and puddles painted onto walls and floors.
// None of it uses the layout RNG (this.rng): it has its own (this.drng), so the city layout is exactly what it was before.
// Everything is batched: geometry is merged per material (and per building, so a boss can still tear a building off), decals are merged per picture.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, clamp, lerp } from './util.js';
import { GRAFFITI, JYMER, CLAUDE, decalMaterial } from './art.js';

const FH = 3.3;
const NRM = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];   // outward normal of the four walls of a building

export function installDecor(World) {
  Object.assign(World.prototype, {
    // ---------------------------------------------------------------- boards
    /** a board: length along x, width along y, thickness along z; the grain of plank.jpg runs along its length and one board shows the whole picture across its width */
    plankGeo(len, wid, thick, uOff) {
      const g = new THREE.BoxGeometry(len, wid, thick), uv = g.attributes.uv;
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
        const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
        if (f >= 4) uv.setXY(i, uOff + u * len / 2.05, v);                 // the two big faces
        else if (f >= 2) uv.setXY(i, uOff + u * len / 2.05, 0.45 + v * 0.1);   // the long edges: a strip from the middle
        else uv.setXY(i, uOff + u * 0.03, 0.1 + v * 0.8);                   // the end grain
      }
      return g;
    },
    /** a board lying on a wall with outward normal n; tilt = rotation in the plane of the wall (radians) */
    plank(mat, cx, cy, cz, n, len, wid, thick, tilt = 0) {
      const g = this.plankGeo(len, wid, thick, this.drng.int(0, 8) / 8);
      if (tilt) g.rotateZ(tilt); g.rotateY(Math.atan2(n.x, n.z)); g.translate(cx, cy, cz); this.batch(mat).push(g);
    },
    nail(x, y, z) { this.box('metal', x, y, z, 0.035, 0.035, 0.035, { collide: false, uv: 1 }); },

    /** the window barricade from the reference picture: 6-8 wide weathered boards at slight tilts, one maybe hanging broken, 0-2 long diagonals on top */
    barricade(wx, wy, wz, n, hw = 1.5, hh = 1.25) {
      const d = this.drng, a = Math.atan2(n.x, n.z), T = { x: Math.cos(a), z: -Math.sin(a) }, fx = wx + n.x * 0.15, fz = wz + n.z * 0.15;
      const count = d.int(6, 9), broken = d.chance(0.45) ? d.int(1, count - 1) : -1;
      const nails = (cx, cy, cz, tilt, len, both) => {
        const c = Math.cos(tilt) * (len / 2 - 0.1), s = Math.sin(tilt) * (len / 2 - 0.1);
        this.nail(cx + T.x * c + n.x * 0.04, cy + s, cz + T.z * c + n.z * 0.04); if (both) this.nail(cx - T.x * c + n.x * 0.04, cy - s, cz - T.z * c + n.z * 0.04);
      };
      for (let i = 0; i < count; i++) {
        const yy = lerp(-hh * 0.5 - 0.05, hh * 0.5 + 0.05, (i + 0.5) / count) + d.range(-0.03, 0.03);
        if (i !== broken && i !== 0 && i !== count - 1 && d.chance(0.1)) continue;             // one that was ripped off already
        let len = hw + d.range(0.28, 0.6); const wid = d.range(0.15, 0.2), depth = 0.03 + (i % 3) * 0.013; let cx, cy, cz, tilt;
        if (i === broken) {   // hangs by one nail, sagging
          len *= 0.6; tilt = -d.range(0.31, 0.52);
          const px = fx - T.x * (hw / 2 + 0.12) + n.x * depth, pz = fz - T.z * (hw / 2 + 0.12) + n.z * depth, py = wy + yy;
          cx = px + T.x * Math.cos(tilt) * len / 2; cz = pz + T.z * Math.cos(tilt) * len / 2; cy = py + Math.sin(tilt) * len / 2;
        } else { tilt = d.range(-0.07, 0.07); const xo = d.range(-0.1, 0.1); cx = fx + T.x * xo + n.x * depth; cz = fz + T.z * xo + n.z * depth; cy = wy + yy; }
        this.plank('plank' + ((i + d.int(0, 3)) % 3), cx, cy, cz, n, len, wid, 0.05, tilt); nails(cx, cy, cz, tilt, len, i !== broken);
      }
      const nd = d.chance(0.7) ? (d.chance(0.45) ? 2 : 1) : 0, s0 = d.chance(0.5) ? 1 : -1;
      for (let k = 0; k < nd; k++) {
        const tilt = d.range(0.45, 0.7) * (k === 0 ? s0 : -s0), len = Math.hypot(hw, hh) * d.range(1.05, 1.2), o = 0.105 + k * 0.05, xo = d.range(-0.12, 0.12), yo = d.range(-0.1, 0.1);
        const cx = fx + T.x * xo + n.x * o, cz = fz + T.z * xo + n.z * o, cy = wy + yo;
        this.plank('plank' + ((k + d.int(0, 3)) % 3), cx, cy, cz, n, len, d.range(0.15, 0.19), 0.05, tilt); nails(cx, cy, cz, tilt, len, true);
      }
      if (d.chance(0.45)) this.wallBlood(fx + T.x * d.range(-0.4, 0.4), wy + d.range(-0.35, 0.35), fz + T.z * d.range(-0.4, 0.4), n, d.range(0.6, 1.1), true);
    },
    /** a rust-brown wooden frame, a head board and a concrete sill ledge around a window opening */
    windowFrame(wx, wy, wz, n, hw = 1.5, hh = 1.25, boarded = false) {
      const a = Math.atan2(n.x, n.z), T = { x: Math.cos(a), z: -Math.sin(a) }, fx = wx + n.x * 0.15, fz = wz + n.z * 0.15, d = this.drng;
      for (const s of [-1, 1]) this.plank('frame', fx + T.x * s * (hw / 2 + 0.045) + n.x * 0.03, wy, fz + T.z * s * (hw / 2 + 0.045) + n.z * 0.03, n, hh + 0.2, 0.11, 0.06, Math.PI / 2);
      this.plank('frame', fx + n.x * 0.035, wy + hh / 2 + 0.06, fz + n.z * 0.035, n, hw + 0.3, 0.12, 0.07, 0);
      this.plank('frame', fx + n.x * 0.05, wy - hh / 2 - 0.05, fz + n.z * 0.05, n, hw + 0.36, 0.1, 0.1, 0);
      const alongX = Math.abs(n.z) > 0.5, W = hw + 0.44, D = 0.18;
      this.box('concrete', fx + n.x * 0.07, wy - hh / 2 - 0.13, fz + n.z * 0.07, alongX ? W : D, 0.06, alongX ? D : W, { collide: false, uv: 1.5 });
      if (!boarded && d.chance(0.5)) this.box('concrete', fx + n.x * 0.03, wy + hh / 2 + 0.15, fz + n.z * 0.03, alongX ? hw + 0.5 : 0.1, 0.12, alongX ? 0.1 : hw + 0.5, { collide: false, uv: 1.5 });
    },
    /** door frame, head board, a step, and a splintered door leaf hanging open inside. (dx, dz = middle of the doorway on the wall line, at floor level) */
    doorDetail(dx, dz, n) {
      const d = this.drng, a = Math.atan2(n.x, n.z), T = { x: Math.cos(a), z: -Math.sin(a) }, fx = dx + n.x * 0.15, fz = dz + n.z * 0.15;
      for (const s of [-1, 1]) this.plank('frame', fx + T.x * s * 0.91 + n.x * 0.03, 1.25, fz + T.z * s * 0.91 + n.z * 0.03, n, 2.5, 0.14, 0.07, Math.PI / 2);
      this.plank('frame', fx + n.x * 0.035, 2.47, fz + n.z * 0.035, n, 2.1, 0.16, 0.08, 0);
      const alongX = Math.abs(n.z) > 0.5; this.box('concrete', fx + n.x * 0.12, 0.06, fz + n.z * 0.12, alongX ? 2.0 : 0.3, 0.12, alongX ? 0.3 : 2.0, { collide: false, uv: 1.5 });
      const side = d.chance(0.5) ? 1 : -1, hx = dx + T.x * side * 0.8 - n.x * 0.1, hz = dz + T.z * side * 0.8 - n.z * 0.1, cx0 = -T.x * side, cz0 = -T.z * side;
      const rot = (th) => ({ x: cx0 * Math.cos(th) + cz0 * Math.sin(th), z: -cx0 * Math.sin(th) + cz0 * Math.cos(th) });
      let L = rot(1.745); if (L.x * -n.x + L.z * -n.z < 0) L = rot(-1.745);
      this.box('wood', hx + L.x * 0.45, 1.22, hz + L.z * 0.45, 0.9, 2.2, 0.05, { collide: false, uv: 1.2, ry: Math.atan2(-L.z, L.x) });
    },

    // ---------------------------------------------------------------- stairs, roof, facade
    /** metal nosing on every tread, steel stringers on both sides, a handrail with posts on the open side */
    stairDetail(sx, sz, steps, run, rise) {
      const base = 0.12;
      for (let i = 0; i < steps; i++) this.box('rust', sx + run * i + 0.035, base + rise * (i + 1) + 0.012, sz, 0.07, 0.025, 1.2, { collide: false, uv: 1 });
      const rl = steps * run, rh = rise * steps, L = Math.hypot(rl, rh) + 0.1, ang = Math.atan2(rh, rl);
      const slanted = (mat, cx, cy, cz, w, h, dd) => { const g = this.boxGeo(w, h, dd, 1); g.rotateZ(ang); g.translate(cx, cy, cz); this.batch(mat).push(g); };
      for (const zs of [-1, 1]) slanted('metal', sx + rl * 0.5, base + rh * 0.5 + 0.1, sz + zs * 0.66, L, 0.36, 0.07);
      const railZ = sz + 0.66; slanted('metal', sx + rl * 0.5, base + rise + rh * 0.5 + 0.9, railZ, L, 0.05, 0.05);
      for (let i = 0; i < steps; i += 4) {
        const x = sx + run * i + 0.1, tread = base + rise * (i + 1), railY = base + rise + (x - sx) * (rise / run) + 0.9;
        this.box('metal', x, (tread + railY) * 0.5, railZ, 0.05, railY - tread, 0.05, { collide: false, uv: 1 });
      }
    },
    /** a parapet round the roof edge and some rooftop clutter: air conditioners, vent stacks, chimneys, antennas */
    roofDetail(cx, cz, w, d, floors) {
      const r = this.drng, top = floors * FH + 0.3, pw = 0.22, ph = 0.5, hx = (w + 0.6) / 2, hz = (d + 0.6) / 2, c = { collide: false, uv: 2 };
      this.box('concrete', cx, top + ph / 2, cz - hz + pw / 2, w + 0.6, ph, pw, c); this.box('concrete', cx, top + ph / 2, cz + hz - pw / 2, w + 0.6, ph, pw, c);
      this.box('concrete', cx - hx + pw / 2, top + ph / 2, cz, pw, ph, d + 0.6 - 2 * pw, c); this.box('concrete', cx + hx - pw / 2, top + ph / 2, cz, pw, ph, d + 0.6 - 2 * pw, c);
      const n = r.int(2, 5);
      for (let i = 0; i < n; i++) {
        const px = cx + r.range(-w * 0.35, w * 0.35), pz = cz + r.range(-d * 0.3, d * 0.3), ry = r.range(0, Math.PI);
        switch (r.int(0, 4)) {
          case 0: this.box('metal', px, top + 0.4, pz, 1.3, 0.8, 0.9, { collide: false, uv: 1, ry }); this.cyl('dark', px, top + 0.83, pz, 0.35, 0.06, { collide: false }); break;
          case 1: this.cyl('rust', px, top + 0.55, pz, 0.17, 1.1, { collide: false }); this.box('metal', px, top + 1.14, pz, 0.55, 0.06, 0.55, { collide: false, uv: 1, ry }); break;
          case 2: this.box('brick', px, top + 0.8, pz, 0.7, 1.6, 0.7, { collide: false, uv: 1.5 }); this.box('concrete', px, top + 1.64, pz, 0.85, 0.1, 0.85, { collide: false, uv: 1 }); break;
          default: this.cyl('metal', px, top + 1.5, pz, 0.025, 3, { collide: false }); this.box('metal', px, top + 2.6, pz, 0.9, 0.03, 0.03, { collide: false, uv: 1, ry }); this.box('metal', px, top + 2.25, pz, 0.7, 0.03, 0.03, { collide: false, uv: 1, ry });
        }
      }
    },
    /** plinth, cornice, a belt course between floors, corner pilasters and a drain pipe */
    facadeDetail(sides, floors, cx, cz, door = null, doorSide = -1) {
      const c = { collide: false, uv: 1.5 };
      for (let s = 0; s < 4; s++) {
        const sd = sides[s], n = NRM[s], alongX = sd.dx !== 0, mx = sd.ox + sd.dx * sd.len / 2 + n.x * 0.15, mz = sd.oz + sd.dz * sd.len / 2 + n.z * 0.15, L = sd.len;
        // a strip along the wall from t0 to t1 (metres from the start of the wall, may stick out a little past both ends)
        const stripAt = (y, h, dep, t0, t1, off) => { const m = (t0 + t1) / 2 - L / 2, len = t1 - t0; this.box('concrete', mx + sd.dx * m + n.x * off, y, mz + sd.dz * m + n.z * off, alongX ? len : dep, h, alongX ? dep : len, c); };
        const strip = (y, h, dep, len, off) => stripAt(y, h, dep, -(len - L) / 2, L + (len - L) / 2, off);
        // the base course must not run across the doorway (it used to cover the bottom of the door opening): it stops 0.12 m short of the frame on both sides
        if (door && s === doorSide) {
          const dt = (door.x - sd.ox) * sd.dx + (door.z - sd.oz) * sd.dz, gap = 1.05;
          if (dt - gap > -0.15) stripAt(0.25, 0.42, 0.06, -0.15, dt - gap, 0.025); if (dt + gap < L + 0.15) stripAt(0.25, 0.42, 0.06, dt + gap, L + 0.15, 0.025);
        } else strip(0.25, 0.42, 0.06, L + 0.3, 0.025);
        strip(floors * FH - 0.08, 0.16, 0.2, L + 0.4, 0.08); if (floors === 2) strip(FH, 0.13, 0.06, L + 0.2, 0.025);
      }
      for (const sd of sides) this.box('concrete', sd.ox, (floors * FH + 0.1) / 2, sd.oz, 0.5, floors * FH + 0.1, 0.5, c);
      const k = this.drng.int(0, 4), sd = sides[k], dx = sd.ox - cx, dz = sd.oz - cz, l = Math.hypot(dx, dz) || 1;
      this.cyl('rust', sd.ox + dx / l * 0.34, floors * FH * 0.5, sd.oz + dz / l * 0.34, 0.06, floors * FH, { collide: false });
    },

    // ---------------------------------------------------------------- decals
    /** a decal (picture lying on a surface with normal n); decals with the same picture in the same building are merged into one mesh in flushDecals() */
    addDecal(key, x, y, z, n, w, h, roll = 0, yaw = null, B = this.curB) {
      // (the wall normals the building code passes around, NRM / WALL_NRM, only have x and z: a missing y used to turn the whole decal into NaN, which is why the graffiti, hand prints and claw marks outside never showed up)
      const nx = n.x || 0, ny = n.y || 0, nz = n.z || 0;
      if (Math.abs(ny) < 0.3) {   // on a wall: it has to lie flat on solid wall over its whole area, or it is shrunk / left out (no more pictures hanging half off a wall)
        const f = this.fitOnWall({ x, y, z }, { x: nx, z: nz }, w, h, roll); if (f === 0) return; w *= f; h *= f;
      } else if (ny > 0.85 && key.startsWith('blood') && !key.startsWith('blood_hand') && w * h > 0.06) this.bloodSpots.push({ x, y, z, r: Math.max(w, h) * 0.3 });   // blood on the ground: stepping in it leaves footprints (Gore.wetAt)
      const g = new THREE.PlaneGeometry(w, h); if (roll) g.rotateZ(roll);
      if (ny > 0.85) { g.rotateX(-Math.PI / 2); g.rotateY(yaw === null ? this.drng.range(0, TAU) : yaw); } else if (ny < -0.85) g.rotateX(Math.PI / 2); else g.rotateY(Math.atan2(nx, nz));
      const o = 0.014 + ((this.decalN = ((this.decalN || 0) + 1) % 8)) * 0.0007;
      g.translate(x + nx * o, y + ny * o, z + nz * o);
      const k = key + '#' + (B ? B.id : 'g'); (this.decalGroups[k] || (this.decalGroups[k] = [])).push(g);
    },
    flushDecals() {
      for (const k of Object.keys(this.decalGroups)) {
        const [key, bid] = k.split('#'), g = mergeGeometries(this.decalGroups[k], false), m = new THREE.Mesh(g, decalMaterial(key)); m.receiveShadow = true; m.castShadow = false; m.renderOrder = key.startsWith('g_') ? 3 : 1;
        if (bid !== 'g') { const B = this.buildings[+bid]; m.position.set(-B.cx, 0, -B.cz); B.pivot.add(m); (B.decals || (B.decals = [])).push(m); } else this.group.add(m);
        this.decalGroups[k].forEach((x) => x.dispose());
      }
      this.decalGroups = {};
    },
    wallBlood(x, y, z, n, size, extras = true) {
      const d = this.drng; this.addDecal('blood_wall_' + d.int(0, 3), x, y, z, n, size * d.range(0.9, 1.2), size, d.range(-0.25, 0.25));
      if (!extras) return;
      if (d.chance(0.5)) { const len = d.range(0.8, 1.8); this.addDecal('blood_drip_' + d.int(0, 2), x, y - len / 2 - 0.1, z, n, len * 0.25, len); }
      if (d.chance(0.18)) this.hand(x, y - d.range(0.2, 0.5), z, n);
    },
    hand(x, y, z, n) { const s = this.drng.range(0.34, 0.46); this.addDecal('blood_hand_' + this.drng.int(0, 2), x, y, z, n, s, s, this.drng.range(-0.6, 0.6)); },
    claws(x, y, z, n, size) { this.addDecal('claw_' + this.drng.int(0, 2), x, y, z, n, size, size, this.drng.range(-0.4, 0.4)); },
    floorBlood(x, y, z, size, pool) { this.addDecal(pool ? 'blood_pool' : 'blood_' + this.drng.int(0, 5), x, y, z, { x: 0, y: 1, z: 0 }, size, size); },
    /** a drag mark lying along (dx, dz); the pooled end is where it starts */
    smear(x, y, z, dx, dz, len) { this.addDecal('blood_smear_' + this.drng.int(0, 2), x, y, z, { x: 0, y: 1, z: 0 }, len, len * 0.5, 0, Math.atan2(-dz, dx)); },

    /** free stretches of exterior wall on the ground floor, where graffiti can go (called from building()) */
    addSlots(B, sd, s, holes) {
      const n = NRM[s]; let cur = 0.4; const gap = (a, b) => { if (b - a >= 1.4) this.slots.push({ B, x: sd.ox + sd.dx * (a + b) / 2 + n.x * 0.15, z: sd.oz + sd.dz * (a + b) / 2 + n.z * 0.15, n, tx: sd.dx, tz: sd.dz, width: b - a, used: false }); };
      for (const h of holes.slice().sort((p, q) => p.a - q.a)) { gap(cur, h.a - 0.35); cur = h.b + 0.35; } gap(cur, sd.len - 0.4);
    },
    graffitiAt(id, slot, w, h, y, shift, roll) {
      const x = slot.x + slot.tx * shift, z = slot.z + slot.tz * shift, B = slot.B; this.curB = B; this.addDecal('g_' + id, x, y, z, slot.n, w, h, roll, null, B); this.curB = null;
    },
    placeGraffiti() {
      const d = this.drng, S = this.slots, ps = this.playerStart;
      // how well a wall is seen from the spawn: close, and straight ahead (the player starts facing north)
      const score = (sl) => { const dx = sl.x - ps.x, dz = sl.z - ps.z, l = Math.hypot(dx, dz) || 1, facing = (sl.n.x * -dx + sl.n.z * -dz) / l; if (facing < 0.25) return 1e9; return l + 22 * Math.abs(Math.atan2(dx, dz)); };
      const pick = (minW) => { let best = null, bs = 1e8; for (const sl of S) if (!sl.used && sl.width >= minW) { const sc = score(sl); if (sc < bs) { bs = sc; best = sl; } } return best; };
      // 1. JYMER1102: the best-seen wall that is wide enough. Exactly one per level.
      let j = null; for (const mw of [3.9, 3.0, 2.2, 1.6]) if ((j = pick(mw))) break;      // (a narrower wall if no wide one is free: it is always placed)
      if (j) { j.used = true; const w = Math.min(3.8, j.width - 0.2); this.graffitiAt(JYMER.id, j, w, w / JYMER.aspect, 1.9, 0, 0); }
      // 2. the Claude asterisk on the next-best wall. Exactly one per level.
      let c = null; for (const mw of [2.4, 1.8, 1.4]) if ((c = pick(mw))) break;
      if (c) { c.used = true; const s = Math.min(2.2, c.width - 0.4); this.graffitiAt(CLAUDE.id, c, s, s, 0.5 + s / 2 + 0.5, 0, d.range(-0.09, 0.09)); }
      // 3. everything else, in the remaining free stretches of wall
      const counts = {}, dens = this.decorDensity; let placed = 0;
      for (const sl of S.slice().sort(() => d.range(-1, 1))) {
        if (sl.used) continue; if (!d.chance(0.6 * dens + (placed < 5 ? 0.3 : 0))) continue;
        for (let t = 0; t < 8; t++) {
          const g = d.pick(GRAFFITI), used = counts[g.id] || 0; if (used >= g.max) continue;
          let w = Math.min(g.width * d.range(0.85, 1.2), sl.width - 0.3), h = w / g.aspect; if (h > 2.4) { h = 2.4; w = h * g.aspect; } if (w < 0.9) continue;
          const y = Math.min(Math.max(0.3 + h / 2, d.range(0.9, 1.9)), 3.0 - h / 2);
          this.graffitiAt(g.id, sl, w, h, y, d.range(-1, 1) * (sl.width - w) / 2, d.range(-0.07, 0.07)); counts[g.id] = used + 1; placed++; sl.used = true; break;
        }
      }
    },

    // ---------------------------------------------------------------- blood scenes
    decorateBuilding(I) {
      const B = I.b, d = this.drng, dens = this.decorDensity, sides = B.sides; this.curB = B;
      const dn = (a, b) => Math.max(1, Math.round(d.int(a, b) * dens));
      for (let f = 0; f < B.floors; f++) {
        const fy = f === 0 ? 0.121 : FH + 0.002, st = B.stair;
        for (let k = 0; k < dn(1, 3); k++) {
          const px = I.x + d.range(-I.w * 0.33, I.w * 0.33), pz = I.z + d.range(-I.d * 0.3, I.d * 0.3);
          if (st && f === 1 && px < st.x1 + 0.8 && Math.abs(pz - st.z) < 1.4) continue;       // do not paint the stair hole
          this.floorBlood(px, fy, pz, d.range(1.6, 3.4), d.chance(0.5));
          for (let j = 0; j < d.int(1, 4); j++) this.floorBlood(px + d.range(-2, 2), fy, pz + d.range(-2, 2), d.range(0.5, 1.3), false);
        }
        if (f === 0 && I.door) { const n = NRM[I.doorSide]; for (let k = 0; k < 4; k++) this.smear(I.door.x - n.x * (3.2 - k * 1.6), 0.122, I.door.z - n.z * (3.2 - k * 1.6), n.x, n.z, d.range(1.4, 2)); }   // something was dragged out of the door
        for (let k = 0; k < dn(3, 6); k++) {
          const s = d.int(0, 4), sd = sides[s], n = NRM[s], t = d.range(1, sd.len - 1);
          if (f === 0 && s === I.doorSide && I.door && Math.hypot(sd.ox + sd.dx * t - I.door.x, sd.oz + sd.dz * t - I.door.z) < 1.3) continue;
          this.wallBlood(sd.ox + sd.dx * t - n.x * 0.15, f * FH + d.range(0.7, 2.5), sd.oz + sd.dz * t - n.z * 0.15, { x: -n.x, y: 0, z: -n.z }, d.range(0.8, 1.7), true);
        }
        if (d.chance(0.7)) { const s = d.int(0, 4), sd = sides[s], n = NRM[s], t = d.range(1, sd.len - 1); this.claws(sd.ox + sd.dx * t - n.x * 0.15, f * FH + d.range(1, 2), sd.oz + sd.dz * t - n.z * 0.15, { x: -n.x, y: 0, z: -n.z }, d.range(1, 1.5)); }
      }
      // outside: hand prints and claw marks round the door
      if (I.door) {
        const n = NRM[I.doorSide], tx = -n.z, tz = n.x, p = { x: I.door.x + n.x * 0.15, z: I.door.z + n.z * 0.15 };
        this.hand(p.x + tx * 1.15, d.range(1.1, 1.7), p.z + tz * 1.15, n); this.hand(p.x - tx * 1.15, d.range(0.8, 1.5), p.z - tz * 1.15, n);
        const o = d.range(1.4, 2.2); this.claws(p.x + tx * o, 1.4, p.z + tz * o, n, d.range(1, 1.4)); const q = d.range(1.4, 2.2); this.wallBlood(p.x - tx * q, d.range(0.8, 1.8), p.z - tz * q, n, d.range(0.9, 1.5), true);
      }
      // rain stains from the roof edge, a crack in the wall now and then
      for (let s = 0; s < 4; s++) {
        const sd = sides[s], n = NRM[s];
        for (let k = 0; k < dn(1, 4); k++) { const t = d.range(0.8, sd.len - 0.8), h = d.range(2.2, 3.4); this.addDecal('grime_streak_' + d.int(0, 3), sd.ox + sd.dx * t + n.x * 0.15, B.floors * FH - h / 2, sd.oz + sd.dz * t + n.z * 0.15, n, h * 0.28, h, 0); }
        if (d.chance(0.5 * dens)) { const t = d.range(0.8, sd.len - 0.8), s2 = d.range(1.4, 2.4); this.addDecal('crack_0', sd.ox + sd.dx * t + n.x * 0.15, d.range(0.5, 2.2), sd.oz + sd.dz * t + n.z * 0.15, n, s2, s2, d.range(-3, 3)); }
      }
      if (B.stair) {   // the staircase saw some of the worst of it
        const st = B.stair, run = (st.x1 - st.x0) / 16, rise = (FH - 0.12) / 16;
        for (let k = 0; k < Math.max(2, Math.round(6 * dens)); k++) { const i = d.int(1, 16), sz = d.range(0.6, 1.2); this.addDecal('blood_' + d.int(0, 5), st.x0 + run * (i + 0.5), 0.12 + rise * (i + 1), st.z + d.range(-0.3, 0.3), { x: 0, y: 1, z: 0 }, sz, sz); }
        this.floorBlood(st.x0 - 0.9, 0.122, st.z, d.range(1.6, 2.4), true);
      }
      this.curB = null;
    },
    roadPoint() {
      const d = this.drng; for (let t = 0; t < 12; t++) {
        const p = d.chance(0.5) ? { x: d.pick([-15, 15]) + d.range(-2.2, 2.2), z: d.range(-44, 44) } : { x: d.range(-44, 44), z: d.pick([-15, 15]) + d.range(-2.2, 2.2) };
        if (Math.hypot(p.x - this.playerStart.x, p.z - this.playerStart.z) > 7) return p;
      }
      return { x: 14, z: 14 };
    },
    decorateGround() {
      const d = this.drng, dens = this.decorDensity, U = { x: 0, y: 1, z: 0 }; this.curB = null;
      // soft stains break up the repeat of the ground texture; puddles, cracks, and blood in the street
      for (let i = 0; i < Math.round(46 * dens); i++) { const p = this.roadPoint(), s = d.range(4, 11); this.addDecal('grime_blotch_' + d.int(0, 2), p.x, 0, p.z, U, s, s, 0, null); }
      for (let i = 0; i < Math.round(12 * dens); i++) { const p = this.roadPoint(), s = d.range(1.6, 4.2); this.addDecal('puddle_0', p.x, 0.003, p.z, U, s * d.range(0.9, 1.4), s); }
      for (let i = 0; i < Math.round(16 * dens); i++) { const p = this.roadPoint(), s = d.range(2, 4.5); this.addDecal('crack_0', p.x, 0, p.z, U, s, s); }
      for (let i = 0; i < Math.round(20 * dens); i++) { const p = this.roadPoint(); this.floorBlood(p.x, 0.002, p.z, d.range(1.4, 3.4), d.chance(0.3)); }
      for (let i = 0; i < Math.round(10 * dens); i++) {
        const p = this.roadPoint(), dx = d.chance(0.5) ? 1 : 0, dz = 1 - dx, sg = d.chance(0.5) ? 1 : -1;
        for (let k = 0; k < 3; k++) this.smear(p.x + dx * sg * k * 1.7, 0.002, p.z + dz * sg * k * 1.7, dx * sg, dz * sg, d.range(1.6, 2.2));
        this.floorBlood(p.x - dx * sg * 1.2, 0.002, p.z - dz * sg * 1.2, d.range(1.2, 2.2), true);
      }
    },
    decorate() {
      this.decorDensity = { low: 0.4, medium: 0.75, high: 1 }[this.q.name] ?? 0.75;
      this.placeGraffiti(); for (const I of this.interiors) this.decorateBuilding(I); this.decorateGround(); this.flushDecals();
    },
  });
}
