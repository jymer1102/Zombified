import * as THREE from 'three';
// drifting ash and embers on the street, dust motes in the sewer: wind gusts, turbulence, and the player stirs them up
const BOX = 24, TALL = 7;
export class Air {
  constructor(scene, n) {
    this.n = n; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.c = new Float32Array(n * 3);
    this.ember = Array.from({ length: n }, () => Math.random() < 0.12); this.last = new THREE.Vector3(); this.under = null;
    for (let i = 0; i < n * 3; i += 3) this.p.set([(Math.random() - 0.5) * BOX, (Math.random() - 0.5) * TALL, (Math.random() - 0.5) * BOX], i);
    const dot = document.createElement('canvas'); dot.width = dot.height = 32; const g = dot.getContext('2d'), grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, '#fff'); grad.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false; this.points.raycast = () => {}; scene.add(this.points);
  }
  update(dt, t, cam) {
    const at = cam.position, p = this.p, v = this.v, under = at.y < -2;
    if (under !== this.under) {
      this.under = under;
      for (let i = 0; i < this.n; i++) this.c.set(under ? [0.16, 0.18, 0.17] : this.ember[i] ? [2.4, 0.75, 0.15] : [0.22, 0.21, 0.2], i * 3);
      this.points.geometry.attributes.color.needsUpdate = true;
    }
    const gust = under ? 0.05 : 0.6 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.57);
    const speed = dt > 0 ? Math.min(6, this.last.distanceTo(at) / dt) : 0, drag = Math.min(1, dt * 1.5);
    this.last.copy(at);
    for (let i = 0, k = 0; i < this.n; i++, k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2];
      const lift = under ? -0.03 : this.ember[i] ? 0.45 : -0.22;   // embers rise, ash settles
      v[k] += (gust + 0.35 * Math.sin(z * 0.8 + t) - v[k]) * drag;
      v[k + 1] += (lift + 0.2 * Math.sin(x * 0.9 + t * 1.3) - v[k + 1]) * drag;
      v[k + 2] += (gust * 0.35 + 0.35 * Math.cos(x * 0.7 - t * 0.8) - v[k + 2]) * drag;
      const dx = x - at.x, dy = y - at.y, dz = z - at.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 2.5 && d2 > 0.001) { const push = speed * dt * 1.2 / d2; v[k] += dx * push; v[k + 1] += dy * push; v[k + 2] += dz * push; }
      // wrap around the camera so the air is never empty
      const wrap = (q, mid, size) => mid + ((((q - mid + size / 2) % size) + size) % size) - size / 2;
      p[k] = wrap(x + v[k] * dt, at.x, BOX); p[k + 1] = wrap(y + v[k + 1] * dt, at.y + 1, TALL); p[k + 2] = wrap(z + v[k + 2] * dt, at.z, BOX);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
