// Sculpted zombie body parts. Plain numbers only (no THREE), so the shapes can be tested and previewed on their own; zombies.js wraps them into BufferGeometry.
// Every part is built by lofting elliptical rings along an axis (a skull, a ribcage, a calf muscle ...), so limbs taper, bulge and have joints instead of being boxes and capsules.
// Geometry format: { pos: Float32Array, nor: Float32Array, uv: Float32Array, idx: Uint16Array }. Y is up, +Z is the front of the zombie.
const TAU = Math.PI * 2;
const spow = (v, p) => Math.sign(v) * Math.abs(v) ** p;
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Loft a closed ring (ellipse / super-ellipse) along the y axis. rings: [{ y, rx, rz, cx, cz, n (2 = ellipse, higher = squarer), v (uv v) }].
 *  u runs around the part (0 = +x, 0.25 = the front, +z), v runs from the first ring to the last. o: { cap: 'both' | 'top' | 'bottom' | 'none', bump(x, y, z, nx, nz) -> radial displacement } */
export function loft(rings, seg = 14, o = {}) {
  if (rings.length > 1 && rings[0].y > rings[rings.length - 1].y) rings = rings.slice().reverse();   // always build from the bottom up (so faces point outwards, v runs up the part, and 'bottom' / 'top' mean what they say)
  const R = rings.length, pos = [], uv = [], idx = [], cap = o.cap || 'both';
  for (let r = 0; r < R; r++) {
    const g = rings[r], n = g.n || 2, p = 2 / n;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a); let x = (g.cx || 0) + g.rx * spow(c, p), z = (g.cz || 0) + g.rz * spow(s, p);
      if (o.bump) { const d = o.bump(x, g.y, z, c, s); x += c * d; z += s * d; }
      pos.push(x, g.y, z); uv.push(j / seg, g.v !== undefined ? g.v : r / (R - 1));
    }
  }
  for (let r = 0; r < R - 1; r++) for (let j = 0; j < seg; j++) { const a = r * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const nor = new Float32Array(pos.length), P = pos;
  for (let i = 0; i < idx.length; i += 3) {   // smooth normals
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const k of [a, b, c]) { nor[k] += nx; nor[k + 1] += ny; nor[k + 2] += nz; }
  }
  for (let r = 0; r < R; r++) { const a = r * (seg + 1) * 3, b = (r * (seg + 1) + seg) * 3; for (let k = 0; k < 3; k++) { const m = nor[a + k] + nor[b + k]; nor[a + k] = nor[b + k] = m; } }   // the seam is shaded as one
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  const g = { pos: Float32Array.from(pos), nor, uv: Float32Array.from(uv), idx };
  const addCap = (ring, up) => {
    const base = g.pos.length / 3, cxm = ring.cx || 0, czm = ring.cz || 0, ps = Array.from(g.pos), ns = Array.from(g.nor), us = Array.from(g.uv), ix = Array.from(g.idx);
    ps.push(cxm, ring.y, czm); ns.push(0, up ? 1 : -1, 0); us.push(0.5, up ? 1 : 0);
    const r0 = (up ? R - 1 : 0) * (seg + 1);
    for (let j = 0; j <= seg; j++) { const k = (r0 + j) * 3; ps.push(P[k], P[k + 1], P[k + 2]); ns.push(0, up ? 1 : -1, 0); us.push(j / seg, up ? 1 : 0); }
    for (let j = 0; j < seg; j++) { const c = base, a = base + 1 + j, b = base + 2 + j; if (up) ix.push(c, b, a); else ix.push(c, a, b); }
    g.pos = Float32Array.from(ps); g.nor = Float32Array.from(ns); g.uv = Float32Array.from(us); g.idx = ix;
  };
  if (cap === 'both' || cap === 'bottom') addCap(rings[0], false);
  if (cap === 'both' || cap === 'top') addCap(rings[R - 1], true);
  g.idx = Uint16Array.from(g.idx); return g;
}

// ---- small helpers ----
export function transform(g, fn) { const p = g.pos, n = g.nor; for (let i = 0; i < p.length; i += 3) { const r = fn(p[i], p[i + 1], p[i + 2]); p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2]; } return g; }
export const translate = (g, x, y, z) => transform(g, (a, b, c) => [a + x, b + y, c + z]);
export const scale = (g, x, y = x, z = x) => { transform(g, (a, b, c) => [a * x, b * y, c * z]); const n = g.nor; for (let i = 0; i < n.length; i += 3) { n[i] /= x; n[i + 1] /= y; n[i + 2] /= z; const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return g; };
function rot(g, ax, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), f = (a, b, d) => (ax === 'x' ? [a, b * c - d * s, b * s + d * c] : ax === 'y' ? [a * c + d * s, b, -a * s + d * c] : [a * c - b * s, a * s + b * c, d]);
  transform(g, f); const n = g.nor; for (let i = 0; i < n.length; i += 3) { const r = f(n[i], n[i + 1], n[i + 2]); n[i] = r[0]; n[i + 1] = r[1]; n[i + 2] = r[2]; } return g;
}
export const rotX = (g, a) => rot(g, 'x', a), rotY = (g, a) => rot(g, 'y', a), rotZ = (g, a) => rot(g, 'z', a);
export function merge(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.pos.length / 3; ni += g.idx.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint16Array(ni); let vo = 0, io = 0;
  for (const g of list) { pos.set(g.pos, vo * 3); nor.set(g.nor, vo * 3); uv.set(g.uv, vo * 2); for (let i = 0; i < g.idx.length; i++) idx[io + i] = g.idx[i] + vo; vo += g.pos.length / 3; io += g.idx.length; }
  return { pos, nor, uv, idx };
}
/** an ellipsoid (the pole rings are tiny, so it closes itself) */
export function ellipsoid(rx, ry, rz, seg = 10, rings = 7) { const r = []; for (let i = 0; i <= rings; i++) { const t = (i / rings) * Math.PI; r.push({ y: -Math.cos(t) * ry, rx: Math.max(0.0008, Math.sin(t) * rx), rz: Math.max(0.0008, Math.sin(t) * rz) }); } return loft(r, seg, { cap: 'none' }); }
/** a tapering tube from y = 0 down to y = -len */
export const tube = (len, r0, r1, seg = 6) => loft([{ y: 0, rx: r0, rz: r0 }, { y: -len, rx: r1, rz: r1 }], seg, { cap: 'bottom' });
export const box = (w, h, d) => {
  const hx = w / 2, hy = h / 2, hz = d / 2, P = [], N = [], U = [], I = [];
  for (const [n, a, b] of [[[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]]]) {
    const o = P.length / 3; for (const [s, t] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { P.push((n[0] + a[0] * s + b[0] * t) * hx, (n[1] + a[1] * s + b[1] * t) * hy, (n[2] + a[2] * s + b[2] * t) * hz); N.push(...n); U.push((s + 1) / 2, (t + 1) / 2); }
    I.push(o, o + 2, o + 1, o + 2, o + 3, o + 1);
  }
  return { pos: Float32Array.from(P), nor: Float32Array.from(N), uv: Float32Array.from(U), idx: Uint16Array.from(I) };
};

// ================= the parts =================
// torso: waist (y 0) up to the base of the neck (y 0.6). The ribcage barrels out, the shoulders are broad, the back slumps a little.
export function torso() {
  return loft([
    { y: 0.0, rx: 0.152, rz: 0.1, cz: 0.0, n: 2.4 }, { y: 0.07, rx: 0.16, rz: 0.102, cz: 0.0, n: 2.4 }, { y: 0.18, rx: 0.18, rz: 0.115, cz: 0.005, n: 2.5 }, { y: 0.3, rx: 0.205, rz: 0.128, cz: 0.01, n: 2.6 },
    { y: 0.4, rx: 0.218, rz: 0.125, cz: 0.005, n: 2.7 }, { y: 0.49, rx: 0.225, rz: 0.11, cz: -0.005, n: 2.6 }, { y: 0.54, rx: 0.19, rz: 0.095, cz: -0.012, n: 2.3 }, { y: 0.575, rx: 0.12, rz: 0.075, cz: -0.012 }, { y: 0.605, rx: 0.062, rz: 0.058, cz: 0.0 },
  ], 18, { cap: 'both' });
}
/** hips: y -0.12 .. 0.11 */
export function pelvis() {
  return loft([{ y: -0.12, rx: 0.15, rz: 0.1, n: 2.3 }, { y: -0.06, rx: 0.172, rz: 0.108, n: 2.3 }, { y: 0.02, rx: 0.172, rz: 0.108, n: 2.3 }, { y: 0.07, rx: 0.16, rz: 0.102, n: 2.3 }, { y: 0.115, rx: 0.152, rz: 0.1, n: 2.4 }], 16, { cap: 'both' });
}
/** neck (head-pivot space): y -0.1 .. 0.045, a little forward, with the tendons standing out */
export function neck() {
  return loft([{ y: -0.1, rx: 0.062, rz: 0.058, cz: -0.012 }, { y: -0.05, rx: 0.052, rz: 0.05, cz: -0.004 }, { y: 0.0, rx: 0.047, rz: 0.048, cz: 0.006 }, { y: 0.045, rx: 0.05, rz: 0.054, cz: 0.012 }], 10, { cap: 'none' });
}
/** the skull and upper face (head-pivot space, the pivot is at the top of the neck): y 0.04 .. 0.262. u = 0.25 is the front. */
export function skull() {
  const R = [
    { y: 0.044, rx: 0.054, rz: 0.06, cz: 0.036 }, { y: 0.07, rx: 0.074, rz: 0.08, cz: 0.028 }, { y: 0.1, rx: 0.09, rz: 0.098, cz: 0.018 }, { y: 0.125, rx: 0.095, rz: 0.106, cz: 0.014 },   // cheekbones
    { y: 0.15, rx: 0.097, rz: 0.108, cz: 0.006 }, { y: 0.175, rx: 0.099, rz: 0.114, cz: 0.012 },                                                                                        // the brow ridge pushes forward
    { y: 0.195, rx: 0.099, rz: 0.112, cz: -0.004 }, { y: 0.225, rx: 0.09, rz: 0.108, cz: -0.01 }, { y: 0.248, rx: 0.066, rz: 0.086, cz: -0.014 }, { y: 0.26, rx: 0.03, rz: 0.048, cz: -0.016 }, { y: 0.264, rx: 0.002, rz: 0.003, cz: -0.016 },
  ];
  return loft(R.map((g) => ({ ...g, v: (g.y - 0.04) / 0.224 })), 24, { cap: 'bottom' });
}
/** lower jaw (own pivot at the chin line, y 0 = bottom of the chin): it hangs open on some zombies */
export function jaw() {
  return loft([{ y: 0.0, rx: 0.026, rz: 0.03, cz: 0.074 }, { y: 0.012, rx: 0.046, rz: 0.05, cz: 0.062 }, { y: 0.03, rx: 0.062, rz: 0.068, cz: 0.046 }, { y: 0.048, rx: 0.066, rz: 0.074, cz: 0.034 }, { y: 0.053, rx: 0.06, rz: 0.068, cz: 0.032 }], 18, { cap: 'bottom' });
}
/** the dark inside of the mouth (head-pivot space) */
export function mouthCavity() { return scale(ellipsoid(0.06, 0.035, 0.07, 10, 6), 1, 1, 1); }
export const nose = () => rotX(scale(ellipsoid(0.017, 0.032, 0.022, 8, 6), 1, 1, 1), -0.35);
export const brow = () => loft([{ y: -0.012, rx: 0.088, rz: 0.03, cz: 0 }, { y: 0.0, rx: 0.096, rz: 0.04, cz: 0.004 }, { y: 0.014, rx: 0.088, rz: 0.03, cz: 0 }], 14, { cap: 'none' });
export const ear = () => scale(ellipsoid(0.01, 0.034, 0.024, 8, 6), 1, 1, 1);
export const tooth = (h = 0.016, w = 0.011) => { const g = loft([{ y: 0, rx: w / 2, rz: w * 0.35 }, { y: -h, rx: w * 0.3, rz: w * 0.2 }], 5, { cap: 'bottom' }); return g; };
/** shaggy hair covering the top / back of the skull (head-pivot space) */
export function hair(seed = 1) {
  const b = (x, y, z) => (z > 0.03 && y < 0.218 ? -0.045 : 0.004 + 0.012 * hash(Math.round(x * 90) + seed, Math.round(y * 90), Math.round(z * 90)) + (z < -0.04 ? 0.01 : 0));   // hairline: none on the front of the face, shaggy at the back
  const g = loft([{ y: 0.15, rx: 0.108, rz: 0.112, cz: -0.014 }, { y: 0.18, rx: 0.108, rz: 0.114, cz: -0.012 }, { y: 0.21, rx: 0.104, rz: 0.112, cz: -0.012 }, { y: 0.238, rx: 0.092, rz: 0.104, cz: -0.012 }, { y: 0.26, rx: 0.068, rz: 0.086, cz: -0.016 }, { y: 0.275, rx: 0.036, rz: 0.05, cz: -0.018 }, { y: 0.279, rx: 0.002, rz: 0.003, cz: -0.018 }], 18, { cap: 'bottom', bump: (x, y, z) => b(x, y, z) });
  for (let j = 0; j <= 18; j++) { const a = (j / 18) * TAU, z = Math.sin(a); if (z < 0.4) g.pos[j * 3 + 1] -= 0.012 + 0.05 * hash(j, seed, 5) * (z < -0.3 ? 1.4 : 0.6); }   // ragged, uneven lower edge (sides and back)
  return g;
}

// ---- arms (pivot at the shoulder / elbow, hanging down) ----
export function upperArm() {
  return loft([{ y: 0.02, rx: 0.056, rz: 0.054 }, { y: -0.03, rx: 0.062, rz: 0.06 }, { y: -0.1, rx: 0.056, rz: 0.057 }, { y: -0.17, rx: 0.046, rz: 0.048 }, { y: -0.25, rx: 0.041, rz: 0.042 }, { y: -0.305, rx: 0.04, rz: 0.04 }], 10, { cap: 'both' });
}
/** the torn shirt sleeve over the upper arm (ragged lower edge) */
export function sleeve() {
  const b = (x, y, z, c, s) => (y < -0.1 ? 0.002 * hash(Math.round(x * 200), Math.round(y * 200), 1) : 0);
  const g = loft([{ y: 0.03, rx: 0.065, rz: 0.063 }, { y: -0.03, rx: 0.069, rz: 0.066 }, { y: -0.1, rx: 0.063, rz: 0.061 }, { y: -0.17, rx: 0.055, rz: 0.053 }], 10, { cap: 'top', bump: b });
  // ragged hem: lift some vertices of the last ring
  const seg = 10, last = 3 * (seg + 1); for (let j = 0; j <= seg; j++) g.pos[(last + j) * 3 + 1] += (hash(j % seg, 3, 7) - 0.6) * 0.07; return g;
}
/** forearm with a wrist: y 0 .. -0.3 */
export function foreArm() {
  return loft([{ y: 0.01, rx: 0.042, rz: 0.043 }, { y: -0.04, rx: 0.044, rz: 0.045 }, { y: -0.11, rx: 0.039, rz: 0.04 }, { y: -0.2, rx: 0.031, rz: 0.033 }, { y: -0.27, rx: 0.026, rz: 0.028 }, { y: -0.3, rx: 0.027, rz: 0.03 }], 10, { cap: 'bottom' });
}
/** a clawed hand (palm + 4 curled fingers + thumb) that hangs from the wrist (origin = wrist, fingers hang down along -y) */
export function hand() {
  const parts = [translate(scale(ellipsoid(0.032, 0.04, 0.014, 8, 6), 1, 1, 1), 0, -0.042, 0)];
  for (let k = 0; k < 4; k++) {
    const x = -0.0225 + k * 0.015, len1 = 0.03 + (k === 1 || k === 2 ? 0.006 : 0), len2 = 0.026;
    const f1 = translate(tube(len1, 0.0068, 0.0058, 5), 0, 0, 0), f2 = rotX(translate(tube(len2, 0.0056, 0.0012, 5), 0, 0, 0), -0.8);   // second joint curls forward, ends in a point
    translate(f2, 0, -len1, 0); parts.push(translate(rotX(merge([f1, f2]), -0.25), x, -0.075, 0.004));
  }
  const th = merge([tube(0.026, 0.008, 0.0065, 5), translate(rotX(tube(0.022, 0.0062, 0.0012, 5), -0.7), 0, -0.026, 0)]);
  parts.push(translate(rotZ(rotX(th, -0.2), 0.9), 0.034, -0.035, 0.008));
  return merge(parts);
}

// ---- legs ----
export function thigh() {
  return loft([{ y: 0.03, rx: 0.088, rz: 0.088 }, { y: -0.05, rx: 0.085, rz: 0.087 }, { y: -0.17, rx: 0.075, rz: 0.078 }, { y: -0.3, rx: 0.064, rz: 0.066 }, { y: -0.4, rx: 0.055, rz: 0.058 }, { y: -0.455, rx: 0.054, rz: 0.056 }], 12, { cap: 'top' });
}
export function shin() {
  return loft([{ y: 0.02, rx: 0.054, rz: 0.056 }, { y: -0.06, rx: 0.06, rz: 0.066, cz: -0.006 }, { y: -0.14, rx: 0.058, rz: 0.066, cz: -0.008 }, { y: -0.26, rx: 0.045, rz: 0.048 }, { y: -0.37, rx: 0.037, rz: 0.04 }, { y: -0.43, rx: 0.04, rz: 0.044 }], 12, { cap: 'both' });
}
/** a worn boot: origin at the ankle, the sole is at y = -0.05; the toe points to +z */
export function shoe() {
  const upper = translate(scale(ellipsoid(0.05, 0.04, 0.125, 10, 7), 1, 1, 1), 0, -0.012, 0.055), cuff = translate(loft([{ y: 0.0, rx: 0.052, rz: 0.054 }, { y: 0.03, rx: 0.05, rz: 0.052 }], 10, { cap: 'none' }), 0, -0.005, -0.004);
  const sole = translate(scale(box(0.104, 0.02, 0.29), 1, 1, 1), 0, -0.043, 0.06), heel = translate(box(0.09, 0.03, 0.07), 0, -0.036, -0.06);
  return { upper: merge([upper, cuff]), sole: merge([sole, heel]) };
}

// ---- clothing detail ----
/** a ragged strip of torn shirt hanging off the hem (double sided) */
export function strip() {
  const P = [-0.035, 0, 0, 0.035, 0, 0, -0.03, -0.12, 0.012, 0.03, -0.1, 0.014, -0.004, -0.2, 0.03], I = [0, 2, 1, 1, 2, 3, 2, 4, 3];
  const pos = [], idx = [], nor = [], uv = []; for (const side of [1, -1]) { const o = pos.length / 3; for (let i = 0; i < 5; i++) { pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nor.push(0, 0, side); uv.push((P[i * 3] + 0.035) / 0.07, -P[i * 3 + 1] / 0.2); } for (let i = 0; i < I.length; i += 3) side > 0 ? idx.push(o + I[i], o + I[i + 1], o + I[i + 2]) : idx.push(o + I[i], o + I[i + 2], o + I[i + 1]); }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), idx: Uint16Array.from(idx) };
}
/** one rib: a short arc across the front of the chest, curving away at both ends (torso-pivot space, x = -0.085 .. 0.085) */
export function rib() {
  const N = 8, seg = 5, tr = 0.0072, P = [], N2 = [], U = [], I = [];
  for (let i = 0; i <= N; i++) { const t = (i / N) * 2 - 1, cx = t * 0.085, cz = -0.032 * t * t, ang = Math.atan2(0.064 * t, 1); for (let j = 0; j <= seg; j++) { const a = (j / seg) * TAU; P.push(cx - Math.sin(ang) * Math.cos(a) * tr * 0, Math.sin(a) * tr, cz + Math.cos(a) * tr); N2.push(0, Math.sin(a), Math.cos(a)); U.push(j / seg, i / N); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; I.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2); }
  return { pos: Float32Array.from(P), nor: Float32Array.from(N2), uv: Float32Array.from(U), idx: Uint16Array.from(I) };
}
