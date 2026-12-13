// Tearing a building apart, piece by piece. Plain numbers only (no THREE), so it can be tested on its own.
//  1. chunkTriangles(): cuts a merged building mesh into many chunks (a 3D grid of cells; big triangles are subdivided first so that even a flat roof or a long wall breaks into pieces).
//  2. planChunk(): decides when each chunk breaks loose (the side nearest the boss goes first, the roof last) and how it flies.
//  3. stepChunk(): flies / tumbles / bounces / settles a chunk.

/** Split a triangle mesh into chunks.
 *  pos / nor: Float32Array (xyz per vertex), uv: Float32Array (uv per vertex) or null, index: Uint16/32Array or null.
 *  cs = cell width (x, z), csy = cell height, ox / oz = grid origin. Returns [{ cx, cy, cz, pos, nor, uv, hx, hy, hz, tris }] with pos relative to (cx, cy, cz). */
export function chunkTriangles(pos, nor, uv, index, cs, csy, ox, oz) {
  const cells = new Map(), n = index ? index.length : pos.length / 3, vert = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0];
  const mid = (a, b) => a.map((v, k) => (v + b[k]) / 2), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const emit = (a, b, c) => {
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3, key = Math.floor((cx - ox) / cs) + ',' + Math.floor(cy / csy) + ',' + Math.floor((cz - oz) / cs);
    let cell = cells.get(key); if (!cell) { cell = []; cells.set(key, cell); } cell.push(a, b, c);
  };
  for (let t = 0; t < n; t += 3) {
    const stack = [[vert(index ? index[t] : t), vert(index ? index[t + 1] : t + 1), vert(index ? index[t + 2] : t + 2)]];
    while (stack.length) {
      const [a, b, c] = stack.pop(), ab = dist(a, b), bc = dist(b, c), ca = dist(c, a), m = Math.max(ab, bc, ca);
      if (m <= cs * 1.05) { emit(a, b, c); continue; }
      if (m === ab) { const d = mid(a, b); stack.push([a, d, c], [d, b, c]); } else if (m === bc) { const d = mid(b, c); stack.push([a, b, d], [a, d, c]); } else { const d = mid(c, a); stack.push([a, b, d], [d, b, c]); }
    }
  }
  const out = [];
  for (const verts of cells.values()) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const v of verts) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, P = new Float32Array(verts.length * 3), N = new Float32Array(verts.length * 3), U = uv ? new Float32Array(verts.length * 2) : null;
    verts.forEach((v, i) => { P[i * 3] = v[0] - cx; P[i * 3 + 1] = v[1] - cy; P[i * 3 + 2] = v[2] - cz; N[i * 3] = v[3]; N[i * 3 + 1] = v[4]; N[i * 3 + 2] = v[5]; if (U) { U[i * 2] = v[6]; U[i * 2 + 1] = v[7]; } });
    out.push({ cx, cy, cz, pos: P, nor: N, uv: U, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, hz: (z1 - z0) / 2, tris: verts.length / 3 });
  }
  return out;
}

/** Decide what happens to one piece. B = { cx, cz, x0, x1, z0, z1, H (height of the roof) }, dir = unit vector (x, z) the boss is tearing towards, rnd() = random 0..1.
 *  Returns null for pieces that stay (the foundation slab), otherwise the starting state. */
export function planChunk(c, B, dir, rnd) {
  const size = Math.max(c.hx, c.hy, c.hz);
  if (c.cy + c.hy < 0.4) return null;                                                     // the thin concrete pad at the foot of the building stays
  const half = Math.abs(dir.x) * (B.x1 - B.x0) / 2 + Math.abs(dir.z) * (B.z1 - B.z0) / 2 || 1;
  const p = ((c.cx - B.cx) * dir.x + (c.cz - B.cz) * dir.z) / half;                       // -1 = the side the boss is on, +1 = the far side
  const roof = c.cy > B.H - 0.9;
  const delay = (p + 1) * 0.5 * 1.5 + (1 - Math.min(1, c.cy / B.H)) * 0.35 + (roof ? 0.45 : 0) + rnd() * 0.35;   // the near wall peels first, the roof lifts off after the walls
  const heft = Math.max(0.45, Math.min(1.25, 1.35 - size * 0.32)), swat = (p < -0.3 ? 1.3 : p > 0.4 ? 0.75 : 1) * (5 + rnd() * 7) * heft;
  const lat = (rnd() - 0.5) * 0.9, sp = (1.6 + rnd() * 3.4) / Math.max(0.6, size);
  return {
    delay, vx: (dir.x - dir.z * lat) * swat, vy: (4 + rnd() * 8 + (roof ? 3 : 0)) * (0.7 + heft * 0.4), vz: (dir.z + dir.x * lat) * swat,
    wx: (rnd() - 0.5) * 2 * sp, wy: (rnd() - 0.5) * 2 * sp, wz: (rnd() - 0.5) * 2 * sp,
  };
}

/** y of the lowest corner of the chunk's box relative to its centre, for Euler XYZ angles */
export function lowest(c) {
  const sx = Math.sin(c.rx), cx = Math.cos(c.rx), sy = Math.sin(c.ry), cy = Math.cos(c.ry), sz = Math.sin(c.rz), cz = Math.cos(c.rz);
  return -(Math.abs(cx * sz + sx * sy * cz) * c.hx + Math.abs(cx * cz - sx * sy * sz) * c.hy + Math.abs(sx * cy) * c.hz);
}

/** one physics step. The chunk fields: px py pz (centre), rx ry rz (angles), vx vy vz, wx wy wz, hx hy hz (half extents), state: 'fly' | 'rest'.
 *  Returns the impact speed if it hit the ground this step, else 0. */
export function stepChunk(c, dt) {
  if (c.state === 'rest') {
    // tip over onto a flat side (the nearest right angle), then lie still
    const k = Math.min(1, dt * 9), snap = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
    c.rx += (snap(c.rx) - c.rx) * k; c.rz += (snap(c.rz) - c.rz) * k; c.py = -lowest(c) - 0.01; return 0;
  }
  c.vy -= 18 * dt; c.px += c.vx * dt; c.py += c.vy * dt; c.pz += c.vz * dt; c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
  let hit = 0; const low = lowest(c);
  if (c.py + low < 0) {
    c.py = -low; hit = Math.max(0, -c.vy);
    if (hit > 2.2) { c.vy = hit * 0.28; c.vx *= 0.7; c.vz *= 0.7; c.wx *= 0.55; c.wy *= 0.7; c.wz *= 0.55; }   // bounces, loses speed and spin
    else { c.vy = 0; const f = Math.exp(-5 * dt); c.vx *= f; c.vz *= f; c.wx *= f; c.wy *= f; c.wz *= f; }
    if (Math.hypot(c.vx, c.vz) < 0.9 && Math.abs(c.vy) < 0.6 && Math.hypot(c.wx, c.wy, c.wz) < 1.6) { c.state = 'rest'; c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; }
  }
  return hit;
}
