// Rigid-body physics for a car that is flying or tumbling (thrown by a boss, dropped, knocked off a roof).
// The car is a box (1.8 wide, 1.6 high, 4.3 long; its origin is at wheel level, in the middle) with a real centre of mass and real inertia.
// It falls, hits the ground on its corners, bounces a little, slides, rolls, and comes to rest on whatever is underneath, so it can never hang in the air:
// the only way a body stops moving is by resting on something. No THREE here on purpose: plain numbers, so it can be tested on its own.

export const CAR = { W: 1.8, H: 1.6, D: 4.3, COM_Y: 0.8 };
const HX = CAR.W / 2, HY = CAR.H / 2, HZ = CAR.D / 2;
const IX = (CAR.H * CAR.H + CAR.D * CAR.D) / 12, IY = (CAR.W * CAR.W + CAR.D * CAR.D) / 12, IZ = (CAR.W * CAR.W + CAR.H * CAR.H) / 12;   // mass is 1
const CORNERS = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) CORNERS.push([sx * HX, sy * HY, sz * HZ]);
const GRAVITY = 20;

// ---- tiny vector / quaternion helpers (quaternion = [x, y, z, w]) ----
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qnorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const qrot = (q, v) => {   // rotate v by q
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** quaternion from yaw (about y), pitch (about x) and roll (about z), in the order the car meshes use (three.js Euler 'YXZ': matrix = Ry * Rx * Rz) */
export function qFromEuler(pitch, yaw, roll) {
  const c1 = Math.cos(pitch / 2), s1 = Math.sin(pitch / 2), c2 = Math.cos(yaw / 2), s2 = Math.sin(yaw / 2), c3 = Math.cos(roll / 2), s3 = Math.sin(roll / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
}
/** lowest corner of the car relative to its centre of mass, and the centre-of-mass offset from the car origin, for an orientation q */
export function lowestRel(q) { let m = 1e9; for (const k of CORNERS) m = Math.min(m, qrot(q, k)[1]); return m; }
export function comOffset(q) { return qrot(q, [0, CAR.COM_Y, 0]); }
export function qSlerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const bb = d < 0 ? [-b[0], -b[1], -b[2], -b[3]] : b; d = Math.abs(d);
  if (d > 0.9995) return qnorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
  const th = Math.acos(d), s = Math.sin(th), k0 = Math.sin((1 - t) * th) / s, k1 = Math.sin(t * th) / s;
  return [a[0] * k0 + bb[0] * k1, a[1] * k0 + bb[1] * k1, a[2] * k0 + bb[2] * k1, a[3] * k0 + bb[3] * k1];
}

export class CarBody {
  /** origin = the car's x, y, z; yaw / pitch / roll as used by the game; v = velocity (m/s); w = angular velocity (rad/s, world axes) */
  constructor(x, y, z, yaw, pitch, roll, v, w) {
    this.q = qFromEuler(pitch, yaw, roll); const off = qrot(this.q, [0, CAR.COM_Y, 0]);
    this.cm = [x + off[0], y + off[1], z + off[2]]; this.v = v ? v.slice() : [0, 0, 0]; this.w = w ? w.slice() : [0, 0, 0];
    this.rest = 0; this.contacts = 0; this.impact = 0; const a = Math.random() * 6.283; this.tipX = Math.cos(a); this.tipZ = Math.sin(a);
  }
  /** the car's origin (wheel level, middle of the car) */
  origin() { const o = qrot(this.q, [0, CAR.COM_Y, 0]); return [this.cm[0] - o[0], this.cm[1] - o[1], this.cm[2] - o[2]]; }
  up() { return qrot(this.q, [0, 1, 0]); }
  forward() { return qrot(this.q, [0, 0, 1]); }
  corners() { return CORNERS.map((c) => { const r = qrot(this.q, c); return [this.cm[0] + r[0], this.cm[1] + r[1], this.cm[2] + r[2]]; }); }
  lowest() { let m = 1e9; for (const c of CORNERS) m = Math.min(m, qrot(this.q, c)[1]); return this.cm[1] + m; }
  speed() { return Math.hypot(this.v[0], this.v[1], this.v[2]); }
  spin() { return Math.hypot(this.w[0], this.w[1], this.w[2]); }

  /** inverse inertia applied to a world-space vector */
  invI(a) { const l = qrot(qinv(this.q), a); return qrot(this.q, [l[0] / IX, l[1] / IY, l[2] / IZ]); }

  /** advance by dt seconds. groundAt(x, z, y) = height of the surface under a point (0 = street). Returns the hardest impact speed of this step. */
  step(dt, groundAt) {
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; let hard = 0; this.contacts = 0;
    for (let s = 0; s < n; s++) {
      this.v[1] -= GRAVITY * h; this.cm[0] += this.v[0] * h; this.cm[1] += this.v[1] * h; this.cm[2] += this.v[2] * h;
      const dq = qmul([this.w[0] * h * 0.5, this.w[1] * h * 0.5, this.w[2] * h * 0.5, 0], this.q); this.q = qnorm([this.q[0] + dq[0], this.q[1] + dq[1], this.q[2] + dq[2], this.q[3] + dq[3]]);
      let touching = 0, pen = 0;
      for (let it = 0; it < 3; it++) {
        touching = 0; pen = 0;
        for (const c of CORNERS) {
          const r = qrot(this.q, c), px = this.cm[0] + r[0], py = this.cm[1] + r[1], pz = this.cm[2] + r[2], gy = groundAt(px, pz, py);
          if (py >= gy) continue; touching++; pen = Math.max(pen, gy - py);
          const vp = [this.v[0] + this.w[1] * r[2] - this.w[2] * r[1], this.v[1] + this.w[2] * r[0] - this.w[0] * r[2], this.v[2] + this.w[0] * r[1] - this.w[1] * r[0]];
          if (vp[1] >= 0) continue;
          const e = vp[1] < -3 ? 0.32 : 0, rn = cross(r, [0, 1, 0]), kn = 1 + dot(cross(this.invI(rn), r), [0, 1, 0]);
          const j = -(1 + e) * vp[1] / kn; hard = Math.max(hard, -vp[1]);
          this.v[1] += j; const dw = this.invI(cross(r, [0, j, 0])); this.w[0] += dw[0]; this.w[1] += dw[1]; this.w[2] += dw[2];
          // friction along the ground (Coulomb, mu 0.7)
          const vt = [this.v[0] + this.w[1] * r[2] - this.w[2] * r[1], 0, this.v[2] + this.w[0] * r[1] - this.w[1] * r[0]], vl = Math.hypot(vt[0], vt[2]);
          if (vl > 1e-5) {
            const t = [vt[0] / vl, 0, vt[2] / vl], kt = 1 + dot(cross(this.invI(cross(r, t)), r), t), jt = Math.min(0.7 * j, vl / kt);
            this.v[0] -= t[0] * jt; this.v[2] -= t[2] * jt; const dw2 = this.invI(cross(r, [-t[0] * jt, 0, -t[2] * jt])); this.w[0] += dw2[0]; this.w[1] += dw2[1]; this.w[2] += dw2[2];
          }
        }
        if (!touching) break;
      }
      if (pen > 0) this.cm[1] += pen * 0.85;                                     // never stay sunk into the ground
      this.contacts = Math.max(this.contacts, touching);
      if (touching && Math.abs(qrot(this.q, [0, 0, 1])[1]) > 0.7) { this.w[0] += this.tipX * 20 * h; this.w[2] += this.tipZ * 20 * h; }   // balanced on its nose / tail: it is tipped over
      const lin = touching ? 0.9 : 0.1, ang = touching ? 1.8 : 0.15;             // air drag is small; on the ground the metal grinds along and the car stops rolling quickly
      const kl = Math.exp(-lin * h), ka = Math.exp(-ang * h); for (let i = 0; i < 3; i++) { this.w[i] *= ka; } if (touching) { this.v[0] *= kl; this.v[2] *= kl; }
      if (touching >= 2 && this.speed() < 1.6 && this.spin() < 1.3) { const k = Math.exp(-6 * h); for (let i = 0; i < 3; i++) { this.v[i] *= k; this.w[i] *= k; } }   // nearly stopped: stop for good
    }
    this.impact = hard;
    if (this.contacts >= 3 && this.speed() < 0.5 && this.spin() < 0.45) this.rest += dt; else this.rest = 0;
    return hard;
  }
}

/** the two pose classes a parked car can be in: upright, or on its roof (the game only has these two for cars at rest) */
export function restPose(body) {
  const u = body.up(), inverted = u[1] < 0, f = body.forward(), x = qrot(body.q, [1, 0, 0]);
  let yaw = null; if (Math.hypot(f[0], f[2]) > 0.35) yaw = Math.atan2(f[0], f[2]); else if (Math.hypot(x[0], x[2]) > 0.35) yaw = Math.atan2(-x[2] * (inverted ? -1 : 1), x[0] * (inverted ? -1 : 1));
  return { inverted, yaw };
}
