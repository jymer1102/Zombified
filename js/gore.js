// Blood, gore, bullet impacts, explosions. Uses instanced shader particles + pooled decals.
import * as THREE from 'three';
import { rand, pick, clamp, TAU } from './util.js';
import { artTex } from './art.js';

const VERT = `
uniform vec3 camRight; uniform vec3 camUp; uniform float stretch;
attribute vec3 offset; attribute vec3 vel; attribute vec3 sar;
varying vec2 vUv; varying float vA;
void main(){
  vUv = uv; vA = sar.y; vec3 right = camRight; vec3 up = camUp; float s = sar.x;
  float c = cos(sar.z), sn = sin(sar.z); vec2 pp = vec2(position.x * c - position.y * sn, position.x * sn + position.y * c);
  float len = 1.0;
  if (stretch > 0.0) { float sp = length(vel); if (sp > 0.05) { vec3 ax = vel / sp; vec3 vd = normalize(cameraPosition - offset); right = normalize(cross(ax, vd)); up = ax; pp = position.xy; len = 1.0 + sp * stretch; } }
  vec3 p = offset + right * pp.x * s + up * pp.y * s * len;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = `
uniform sampler2D map; uniform vec3 color; varying vec2 vUv; varying float vA;
void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(color * t.rgb, t.a * vA); if (gl_FragColor.a < 0.003) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Particles {
  constructor(scene, o) {
    this.max = o.max; this.o = o; this.world = o.world;
    this.pos = new Float32Array(o.max * 3); this.vel = new Float32Array(o.max * 3); this.life = new Float32Array(o.max); this.maxLife = new Float32Array(o.max);
    this.s0 = new Float32Array(o.max); this.s1 = new Float32Array(o.max); this.rot = new Float32Array(o.max); this.a0 = new Float32Array(o.max);
    this.next = 0;
    const base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.setIndex(base.index); g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    this.aOff = new THREE.InstancedBufferAttribute(new Float32Array(o.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(o.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSar = new THREE.InstancedBufferAttribute(new Float32Array(o.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('offset', this.aOff); g.setAttribute('vel', this.aVel); g.setAttribute('sar', this.aSar); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: o.texture }, color: { value: new THREE.Color(o.color) }, camRight: { value: new THREE.Vector3(1, 0, 0) }, camUp: { value: new THREE.Vector3(0, 1, 0) }, stretch: { value: o.stretch || 0 } } });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
    this._probe = (c) => {
      const x = this._x, y = this._y, z = this._z; if (y < c.y0 || y > c.y1 || x < c.x0 || x > c.x1 || z < c.z0 || z > c.z1 || c.y1 < 0.2) return;
      const px = this._px, pz = this._pz, py = this._py; let nx = 0, ny = 0, nz = 0;
      if (px <= c.x0 || px >= c.x1) nx = px <= c.x0 ? -1 : 1; else if (pz <= c.z0 || pz >= c.z1) nz = pz <= c.z0 ? -1 : 1; else if (py >= c.y1) ny = 1; else nx = x - (c.x0 + c.x1) / 2 > 0 ? 1 : -1;
      this._hit = true; this._nx = nx; this._ny = ny; this._nz = nz;
    };
  }
  emit(x, y, z, vx, vy, vz, size, life, size1) {
    const i = this.next; this.next = (this.next + 1) % this.max; const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.s0[i] = size; this.s1[i] = size1 === undefined ? size * (this.o.grow ?? 1) : size1; this.life[i] = this.maxLife[i] = life; this.rot[i] = rand(0, TAU); this.a0[i] = this.o.alpha ?? 1;
  }
  burst(x, y, z, dir, n, smin, smax, cone, zmin, zmax, lmin, lmax) {
    for (let i = 0; i < n; i++) {
      const v = coneDir(dir, cone), sp = rand(smin, smax); this.emit(x + rand(-0.02, 0.02), y + rand(-0.02, 0.02), z + rand(-0.02, 0.02), v.x * sp, v.y * sp, v.z * sp, rand(zmin, zmax), rand(lmin, lmax));
    }
  }
  update(dt, cam) {
    const o = this.o, u = this.mat.uniforms, M = cam.matrixWorld.elements; u.camRight.value.set(M[0], M[1], M[2]); u.camUp.value.set(M[4], M[5], M[6]);
    let n = 0; const drag = Math.exp(-(o.drag || 0) * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue; this.life[i] -= (o.dtMax ? Math.min(dt, o.dtMax) : dt); const k = i * 3;
      if (this.life[i] <= 0) continue;
      this._px = this.pos[k]; this._py = this.pos[k + 1]; this._pz = this.pos[k + 2];
      this.vel[k + 1] -= (o.gravity || 0) * dt; if (drag !== 1) { this.vel[k] *= drag; this.vel[k + 1] *= drag; this.vel[k + 2] *= drag; }
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      if (o.collide) {
        let hit = false, nx = 0, ny = 0, nz = 0;
        if (this.pos[k + 1] <= 0.02) { hit = true; ny = 1; this.pos[k + 1] = 0.02; }
        else if (this.world) { this._x = this.pos[k]; this._y = this.pos[k + 1]; this._z = this.pos[k + 2]; this._hit = false; this.world.query(this._x - 0.05, this._z - 0.05, this._x + 0.05, this._z + 0.05, this._probe); if (this._hit) { hit = true; nx = this._nx; ny = this._ny; nz = this._nz; } }
        if (hit) {
          if (o.onHit) o.onHit(this.pos[k], this.pos[k + 1], this.pos[k + 2], nx, ny, nz);
          if (o.bounce) { const vn = this.vel[k] * nx + this.vel[k + 1] * ny + this.vel[k + 2] * nz; this.vel[k] -= (1 + o.bounce) * vn * nx; this.vel[k + 1] -= (1 + o.bounce) * vn * ny; this.vel[k + 2] -= (1 + o.bounce) * vn * nz; this.pos[k] += nx * 0.05; this.pos[k + 2] += nz * 0.05; this.life[i] *= 0.7; }
          else { this.life[i] = 0; continue; }
        }
      }
      const t = 1 - this.life[i] / this.maxLife[i], sz = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const a = this.a0[i] * Math.pow(1 - t, o.fadePow || 1) * Math.min(1, t * 12 + 0.15);
      this.aOff.array[n * 3] = this.pos[k]; this.aOff.array[n * 3 + 1] = this.pos[k + 1]; this.aOff.array[n * 3 + 2] = this.pos[k + 2];
      this.aVel.array[n * 3] = this.vel[k]; this.aVel.array[n * 3 + 1] = this.vel[k + 1]; this.aVel.array[n * 3 + 2] = this.vel[k + 2];
      this.aSar.array[n * 3] = sz; this.aSar.array[n * 3 + 1] = a; this.aSar.array[n * 3 + 2] = this.rot[i] + t * (o.spin || 0); n++;
    }
    this.mesh.geometry.instanceCount = n; this.aOff.needsUpdate = this.aVel.needsUpdate = this.aSar.needsUpdate = true;
  }
}
const _v = new THREE.Vector3();
function coneDir(d, deg) {
  const a = rand(0, Math.tan(deg * Math.PI / 180)), b = rand(0, TAU); const up = Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const r = new THREE.Vector3().crossVectors(up, d).normalize(), u = new THREE.Vector3().crossVectors(d, r);
  return new THREE.Vector3().copy(d).addScaledVector(r, Math.cos(b) * a).addScaledVector(u, Math.sin(b) * a).normalize();
}
export { coneDir };

class DecalRing {
  constructor(scene, cap, mats) { this.cap = cap; this.mats = mats; this.items = []; this.next = 0; this.scene = scene; this.geo = new THREE.PlaneGeometry(1, 1); }
  spawn(p, n, w, h, variant, roll, opacity = 1) {
    let m;
    if (this.items.length < this.cap) { m = new THREE.Mesh(this.geo, this.mats[variant % this.mats.length]); m.renderOrder = 2; this.scene.add(m); this.items.push(m); }
    else { m = this.items[this.next]; this.next = (this.next + 1) % this.cap; m.material = this.mats[variant % this.mats.length]; }
    const z = _z.set(n.x, n.y, n.z), x = _x, y = _y;
    if (Math.abs(z.y) > 0.85) { const a = rand(0, TAU); x.set(Math.cos(a), 0, Math.sin(a)); x.addScaledVector(z, -x.dot(z)).normalize(); } else { x.crossVectors(UP, z).normalize(); }
    y.crossVectors(z, x); _m.makeBasis(x, y, z); m.quaternion.setFromRotationMatrix(_m); m.rotateZ(roll);
    m.position.set(p.x, p.y, p.z).addScaledVector(z, 0.012 + (this.counter = ((this.counter || 0) + 1) % 8) * 0.0009); m.scale.set(w, h, 1); m.visible = true; return m;
  }
}
const UP = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Gore {
  constructor(scene, world, S, q, audio) {
    this.scene = scene; this.world = world; this.S = S; this.q = q; this.audio = audio; this.budget = 10; this.hits = []; this.fountains = []; this.pools = []; this.gibList = [];
    const dm = (tex, rough) => new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: rough, metalness: 0, color: 0xffffff });
    // blood: wet-looking splats with normal maps (5 for floors, 3 for walls that have runs painted in), pools, drips, arterial arcs. Pictures from images/art/decals.
    const art = (name, rough, normal) => { const m = dm(artTex('decals/' + name + '.webp'), rough); if (normal) { m.normalMap = artTex('decals/' + name + '_n.jpg', { srgb: false }); m.normalScale = new THREE.Vector2(0.9, 0.9); } return m; };
    const bloodMats = []; for (let i = 0; i < 5; i++) bloodMats.push(art('blood_' + i, 0.2, true)); for (let i = 0; i < 3; i++) bloodMats.push(art('blood_wall_' + i, 0.2, true));
    this.blood = new DecalRing(scene, q.decals, bloodMats); this.holes = new DecalRing(scene, 90, [dm(S.hole, 0.9)]);
    this.scorches = new DecalRing(scene, 10, [dm(S.scorch, 1)]); this.poolRing = new DecalRing(scene, 18, [art('blood_pool', 0.1, true)]); this.cracks = new DecalRing(scene, 28, [art('crack_0', 1, false)]);
    this.runsRing = new DecalRing(scene, 36, [art('blood_drip_0', 0.4, false), art('blood_drip_1', 0.4, false)]); this.arcs = new DecalRing(scene, 14, [art('blood_arc_0', 0.4, false)]); this.runs = [];
    const dropCv = document.createElement('canvas'); dropCv.width = dropCv.height = 64; { const c = dropCv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.72, 'rgba(255,255,255,0.97)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); }
    const dropTex = new THREE.CanvasTexture(dropCv); dropTex.colorSpace = THREE.SRGBColorSpace;
    const P = q.particles, splash = (x, y, z, nx, ny, nz) => this.splat({ x, y, z }, { x: nx, y: ny, z: nz }, rand(0.1, 0.32));
    const mk = (o) => new Particles(scene, Object.assign({ world }, o));
    this.drops = mk({ max: Math.floor(1800 * P), texture: dropTex, color: 0x5a0407, gravity: 16, stretch: 0.045, collide: true, onHit: (x, y, z, nx, ny, nz) => { if (Math.random() < 0.3) splash(x, y, z, nx, ny, nz); } });
    this.mist = mk({ max: Math.floor(500 * P), texture: S.puff, color: 0x5a0306, alpha: 0.5, grow: 4, fadePow: 1.4, drag: 2.5, gravity: -0.1, spin: 0.6 });
    this.chunks = mk({ max: Math.floor(400 * P), texture: dropTex, color: 0x4a0205, gravity: 14, collide: true, bounce: 0.25, onHit: (x, y, z, nx, ny, nz) => { if (Math.random() < 0.5) splash(x, y, z, nx, ny, nz); } });
    this.dust = mk({ max: Math.floor(500 * P), texture: S.puff, color: 0x8a8780, alpha: 0.5, grow: 3.5, fadePow: 1.3, drag: 3, gravity: -0.05, spin: 0.4 });
    this.smoke = mk({ max: Math.floor(400 * P), texture: S.puff, color: 0x3c3c40, alpha: 0.65, grow: 4, fadePow: 1.2, drag: 1.2, gravity: -0.8, spin: 0.3 });
    this.sparks = mk({ max: Math.floor(900 * P), texture: S.soft, color: 0xffa040, additive: true, gravity: 9, stretch: 0.03, collide: true, bounce: 0.4, fadePow: 0.7 });
    this.splinters = mk({ max: Math.floor(300 * P), texture: S.soft, color: 0x5a3a1a, gravity: 10, stretch: 0.04, collide: true, bounce: 0.3 });
    this.flash = mk({ max: 80, dtMax: 1 / 60, texture: S.star, color: 0xffd9a0, additive: true, fadePow: 1.5, spin: 2 });
    this.fire = mk({ max: Math.floor(200 * P), texture: S.puff, color: 0xff7a22, additive: true, alpha: 1.3, grow: 3, gravity: -2, drag: 1.5, fadePow: 1.1, spin: 1 });
    this.rubble = mk({ max: Math.floor(320 * P), texture: S.soft, color: 0x5a554c, gravity: 12, stretch: 0.012, collide: true, bounce: 0.35, fadePow: 0.8 });
    this.all = [this.drops, this.mist, this.chunks, this.dust, this.smoke, this.sparks, this.splinters, this.flash, this.fire, this.rubble];
    // gib pool
    this.gibGeos = [0, 1, 2, 3].map((v) => {   // four lumpy, squashed chunks of meat
      const ge = new THREE.IcosahedronGeometry(0.5, 2), p = ge.attributes.position, sq = [1 + 0.25 * (v % 2), 0.7 + 0.15 * v, 1.1 - 0.1 * (v % 3)];
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z) || 1, n = 0.55 + 0.45 * Math.sin(x * 9 + v * 3.1) * Math.cos(y * 8 - v) * Math.sin(z * 7 + v * 1.7) + 0.2 * Math.sin((x + y) * 17 + v); p.setXYZ(i, x / l * 0.5 * n * sq[0], y / l * 0.5 * n * sq[1], z / l * 0.5 * n * sq[2]); }
      ge.computeVertexNormals(); return ge;
    });
    this.gibGeo = this.gibGeos[0]; this.gibMat = new THREE.MeshStandardMaterial({ color: 0x5a0a0c, roughness: 0.25 });
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(this.gibGeo, this.gibMat); m.visible = false; m.castShadow = true; scene.add(m); this.gibList.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0, bounced: 0 }); }
    this.flashLight = new THREE.PointLight(0xffa860, 0, 40, 1.5); scene.add(this.flashLight); this.flashT = 0; this.flashPow = 0;
    this.shock = null;
  }

  // ---------- decals ----------
  splat(p, n, size, force) {
    if (!force && this.budget <= 0) return; this.budget--;
    const wall = Math.abs(n.y) < 0.5, v = wall ? 5 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 5);
    this.blood.spawn(p, n, size * rand(0.85, 1.2), size, v, Math.abs(n.y) > 0.85 ? rand(0, TAU) : rand(-0.3, 0.3));
    if (wall && size > 0.5 && Math.random() < 0.5) this.startRun(p, n, size);
  }
  startRun(p, n, size) {
    const len = clamp(size * rand(1.2, 2.4), 0.5, 1.8), w = len * 0.25;
    const m = this.runsRing.spawn({ x: p.x, y: p.y - size * 0.12, z: p.z }, n, w, 0.08, Math.floor(Math.random() * 2), 0);
    this.runs = this.runs.filter((r) => r.m !== m); this.runs.push({ m, top: m.position.y, w, len, t: 0, dur: rand(7, 16) });
  }
  bulletHole(p, n, size) { this.holes.spawn(p, n, size, size, 0, rand(0, TAU)); }
  scorch(p, n, size) { this.scorches.spawn(p, n, size, size, 0, rand(0, TAU)); }
  poolAt(x, z, size) {
    const m = this.poolRing.spawn({ x, y: 0, z }, { x: 0, y: 1, z: 0 }, 0.2, 0.2, 0, rand(0, TAU)); this.pools.push({ m, t: 0, dur: rand(5, 9), size });
  }
  splatAround(c, radius, count, smin, smax) {
    const out = this.hits; for (let i = 0; i < count; i++) {
      let dx = rand(-1, 1), dy = rand(-1, 0.3), dz = rand(-1, 1); const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const r = this.world.rayAll(c.x, c.y, c.z, dx, dy, dz, radius, out); if (r.length) { const h = r[0]; this.splat({ x: c.x + dx * h.t, y: c.y + dy * h.t, z: c.z + dz * h.t }, { x: h.nx, y: h.ny, z: h.nz }, rand(smin, smax), true); }
      else if (dy < -0.2) { const t = -c.y / dy; if (t < radius) this.splat({ x: c.x + dx * t, y: 0, z: c.z + dz * t }, { x: 0, y: 1, z: 0 }, rand(smin, smax), true); }
    }
  }

  // ---------- flesh hits ----------
  hit(p, n, dir, damage, zone, killed) {
    const k = clamp(damage / 120, 0, 1), c = Math.round(10 + 45 * k) * this.q.particles;
    const nn = new THREE.Vector3(n.x, n.y, n.z), d = new THREE.Vector3(dir.x, dir.y, dir.z);
    this.drops.burst(p.x, p.y, p.z, nn, c / 3 | 0, 1.5, 5, 45, 0.02, 0.06, 0.5, 1.1);
    this.drops.burst(p.x, p.y, p.z, d, c | 0, 3, 10, 22, 0.02, 0.08, 0.6, 1.5);
    this.mist.burst(p.x, p.y, p.z, d, 2 + c / 10 | 0, 0.3, 1.6, 40, 0.2, 0.4, 0.4, 0.9);
    if (zone === 'head' || killed) this.chunks.burst(p.x, p.y, p.z, d, 4 + c / 8 | 0, 2, 7, 38, 0.05, 0.1, 0.8, 1.6);
    const r = this.world.rayAll(p.x, p.y, p.z, dir.x, dir.y, dir.z, 6, this.hits);
    if (r.length) { const h = r[0]; this.splat({ x: p.x + dir.x * h.t, y: p.y + dir.y * h.t, z: p.z + dir.z * h.t }, { x: h.nx, y: h.ny, z: h.nz }, rand(0.4, 0.95) * (0.7 + 0.6 * k), true); if ((zone === 'head' || killed) && Math.abs(h.ny) < 0.6 && Math.random() < 0.5) { const s = rand(1.1, 2); this.arcs.spawn({ x: p.x + dir.x * h.t, y: p.y + dir.y * h.t, z: p.z + dir.z * h.t }, { x: h.nx, y: h.ny, z: h.nz }, s, s, 0, rand(-0.9, 0.9)); } }
    if (Math.random() < 0.7 && p.y > 0.05) this.splat({ x: p.x, y: 0, z: p.z }, { x: 0, y: 1, z: 0 }, rand(0.25, 0.7), true);
    if (this.audio) this.audio.play('flesh', { vol: 0.7, pos: p, minGap: 0.02 });
  }
  fountain(obj, seconds) { this.fountains.push({ obj, t: 0, dur: seconds }); }
  gibs(c, force, count, scale) {
    for (let i = 0; i < count; i++) {
      const g = this.gibList.find((x) => x.life <= 0); if (!g) break;
      const s = rand(0.07, 0.2) * scale; g.m.scale.set(s, s * rand(0.6, 1.4), s * rand(0.8, 1.8)); g.m.position.set(c.x + rand(-0.25, 0.25), c.y + rand(-0.2, 0.3), c.z + rand(-0.25, 0.25)); g.m.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
      const k = rand(0.4, 1.1); g.v.set(force.x * k + rand(-3, 3), force.y * k + rand(1, 5), force.z * k + rand(-3, 3)); g.w.set(rand(-8, 8), rand(-8, 8), rand(-8, 8)); g.life = rand(12, 20); g.bounced = 0; g.dripT = 0; g.m.geometry = this.gibGeos[(Math.random() * 4) | 0]; g.m.visible = true;
    }
    this.drops.burst(c.x, c.y, c.z, UP, 60 * this.q.particles | 0, 2, 9, 80, 0.02, 0.07, 0.7, 1.6);
    this.mist.burst(c.x, c.y, c.z, UP, 12, 0.5, 3, 70, 0.4, 0.9, 0.5, 1.1);
    this.chunks.burst(c.x, c.y, c.z, UP, 14, 2, 8, 80, 0.06, 0.12, 1, 1.8);
    this.splatAround({ x: c.x, y: c.y + 0.3, z: c.z }, 5, 10, 0.5, 1.4);
  }

  // ---------- impacts ----------
  impact(p, n, surf, dir) {
    const nn = new THREE.Vector3(n.x, n.y, n.z), d = new THREE.Vector3(dir.x, dir.y, dir.z), refl = d.clone().addScaledVector(nn, -2 * d.dot(nn));
    if (surf === 'metal') { this.sparks.burst(p.x, p.y, p.z, refl, 14, 3, 11, 28, 0.015, 0.03, 0.2, 0.5); this.flash.burst(p.x + n.x * 0.03, p.y + n.y * 0.03, p.z + n.z * 0.03, nn, 1, 0, 0, 0, 0.14, 0.2, 0.05, 0.07); this.bulletHole(p, n, 0.07); }
    else if (surf === 'wood') { this.splinters.burst(p.x, p.y, p.z, nn.clone().lerp(refl, 0.4), 10, 1.5, 6, 40, 0.012, 0.03, 0.4, 0.9); this.dust.burst(p.x, p.y, p.z, nn, 2, 0.2, 1, 30, 0.12, 0.25, 0.5, 1); this.bulletHole(p, n, 0.09); }
    else { this.dust.burst(p.x, p.y, p.z, nn, 5, 0.4, 2, 35, 0.15, 0.35, 0.6, 1.2); this.sparks.burst(p.x, p.y, p.z, refl, 4, 2, 6, 40, 0.01, 0.02, 0.15, 0.4); this.splinters.burst(p.x, p.y, p.z, nn, 4, 1, 4, 55, 0.01, 0.02, 0.4, 0.8); this.bulletHole(p, n, 0.11); }
    if (this.audio) this.audio.play(surf === 'metal' ? 'clank' : surf === 'wood' ? 'impactWood' : 'impact', { vol: surf === 'metal' ? 0.35 : 0.5, pos: p, minGap: 0.03 });
  }
  // a zombie tearing out of the ground: cracked earth decal, dirt cloud, flying rubble
  emerge(x, z, k = 1, burst = false) {
    const U = new THREE.Vector3(0, 1, 0), P = this.q.particles;
    if (!burst) this.cracks.spawn({ x, y: 0, z }, { x: 0, y: 1, z: 0 }, 1.5 * k, 1.5 * k, 0, rand(0, TAU));
    this.dust.burst(x, 0.05, z, U, Math.round((burst ? 18 : 8) * k * P), 1, burst ? 5 : 2.5, burst ? 75 : 55, 0.3, 0.8, 0.9, 1.9);
    this.rubble.burst(x, 0.05, z, U, Math.round((burst ? 26 : 8) * k * P), 2, burst ? 8 : 4, burst ? 60 : 40, 0.035, 0.085, 0.9, 1.8);
    if (burst) this.chunks.burst(x, 0.05, z, U, Math.round(5 * P), 1, 3, 50, 0.04, 0.08, 0.8, 1.4);
  }
  /** a big crack in the ground (a boss slam, a zombie prying its way out) */
  crackAt(x, z, size = 2) { this.cracks.spawn({ x, y: 0, z }, { x: 0, y: 1, z: 0 }, size, size, 0, rand(0, TAU)); }
  emergeDust(x, z, k = 1) { const U = new THREE.Vector3(0, 1, 0), P = this.q.particles; this.dust.burst(x, 0.05, z, U, Math.max(1, Math.round(3 * k * P)), 0.5, 2, 50, 0.25, 0.6, 0.8, 1.5); this.rubble.burst(x, 0.05, z, U, Math.max(1, Math.round(3 * k * P)), 1, 3.2, 45, 0.03, 0.06, 0.6, 1.2); }
  exitHole(p, n, surf) { this.dust.burst(p.x, p.y, p.z, new THREE.Vector3(n.x, n.y, n.z), 4, 0.4, 1.6, 35, 0.15, 0.3, 0.6, 1.1); if (surf === 'wood') this.splinters.burst(p.x, p.y, p.z, new THREE.Vector3(n.x, n.y, n.z), 8, 2, 6, 40, 0.012, 0.03, 0.4, 0.9); this.bulletHole(p, n, 0.14); }

  muzzle(p, dir, scale) {
    this.flash.burst(p.x + dir.x * 0.03, p.y + dir.y * 0.03, p.z + dir.z * 0.03, dir, 2, 0, 0, 0, 0.18 * scale, 0.32 * scale, 0.05, 0.08);
    this.sparks.burst(p.x, p.y, p.z, dir, 5, 5, 14, 16, 0.01, 0.022, 0.12, 0.3);
    this.smoke.burst(p.x + dir.x * 0.05, p.y + dir.y * 0.05, p.z + dir.z * 0.05, dir, 1, 0.3, 1.2, 25, 0.06, 0.14, 0.8, 1.5);
  }

  explosion(c, radius) {
    const U = new THREE.Vector3(0, 1, 0), P = this.q.particles;
    this.fire.burst(c.x, c.y + 0.4, c.z, U, 16 * P | 0, 1.5, 7, 180, 1.6, 3.4, 0.5, 0.95);
    this.smoke.burst(c.x, c.y + 0.6, c.z, U, 22 * P | 0, 1, 5, 90, 2, 4.4, 2.2, 4.2);
    this.dust.burst(c.x, c.y + 0.2, c.z, U, 24 * P | 0, 5, 14, 85, 1.2, 2.8, 1.2, 2.4);
    this.sparks.burst(c.x, c.y + 0.3, c.z, U, 90 * P | 0, 7, 28, 180, 0.015, 0.04, 0.4, 1.1);
    this.splinters.burst(c.x, c.y, c.z, U, 30 * P | 0, 4, 16, 180, 0.02, 0.05, 0.7, 1.4);
    this.flashLight.position.set(c.x, c.y + 1, c.z); this.flashT = 0.5; this.flashPow = 900;
    const r = this.world.rayAll(c.x, c.y + 0.3, c.z, 0, -1, 0, 3, this.hits); if (r.length) this.scorch({ x: c.x, y: c.y + 0.3 - r[0].t, z: c.z }, { x: 0, y: 1, z: 0 }, radius * 0.9);
    else this.scorch({ x: c.x, y: 0, z: c.z }, { x: 0, y: 1, z: 0 }, radius * 0.9);
    if (this.audio) this.audio.play('explosion', { vol: 1, pos: c, jitter: true });
  }

  reset(world) {
    this.world = world; for (const p of this.all) { p.world = world; p.life.fill(0); }
    for (const r of [this.blood, this.holes, this.scorches, this.poolRing, this.cracks, this.runsRing, this.arcs]) { r.items.forEach((m) => { m.visible = false; }); r.next = 0; }
    this.pools.length = 0; this.runs.length = 0; this.fountains.length = 0; this.gibList.forEach((g) => { g.life = 0; g.m.visible = false; }); this.flashLight.intensity = 0; this.flashT = 0;
  }

  update(dt, cam) {
    this.budget = 10;
    for (const p of this.all) p.update(dt, cam);
    if (this.flashT > 0) { this.flashT -= dt; const k = Math.max(0, this.flashT / 0.5); this.flashLight.intensity = this.flashPow * k * k; } else this.flashLight.intensity = 0;
    for (let i = this.pools.length - 1; i >= 0; i--) { const g = this.pools[i]; g.t += dt; const k = clamp(g.t / g.dur, 0, 1), e = 1 - (1 - k) * (1 - k), s = 0.15 + (g.size - 0.15) * e; g.m.scale.set(s, s, 1); if (g.t >= g.dur) this.pools.splice(i, 1); }
    for (let i = this.fountains.length - 1; i >= 0; i--) {
      const f = this.fountains[i]; f.t += dt; if (f.t >= f.dur || !f.obj.parent) { this.fountains.splice(i, 1); continue; }
      const k = 1 - f.t / f.dur, pulse = 0.5 + 0.5 * Math.sin(f.t * 14); f.obj.getWorldPosition(_w); const up = _u.set(0, 1, 0).applyQuaternion(f.obj.getWorldQuaternion(_q));
      this.drops.burst(_w.x, _w.y, _w.z, up, Math.round(1 + 5 * k * pulse), 2 + 3 * k, 4.5 + 4 * k, 12, 0.02, 0.06, 0.7, 1.3);
    }
    for (const g of this.gibList) {
      if (g.life <= 0) continue; g.life -= dt; g.v.y -= 14 * dt; const m = g.m; m.position.addScaledVector(g.v, dt); m.rotation.x += g.w.x * dt; m.rotation.y += g.w.y * dt; m.rotation.z += g.w.z * dt;
      if (m.position.y < 0.06) { m.position.y = 0.06; if (Math.abs(g.v.y) > 1.5) { if (g.bounced < 2) this.splat({ x: m.position.x, y: 0, z: m.position.z }, { x: 0, y: 1, z: 0 }, rand(0.25, 0.55), true); g.bounced++; } g.v.y *= -0.3; g.v.x *= 0.6; g.v.z *= 0.6; g.w.multiplyScalar(0.6); }
      if (g.life <= 0) m.visible = false;
      g.dripT -= dt; if (g.dripT <= 0 && m.visible && g.v.lengthSq() > 9) { g.dripT = 0.05; this.drops.emit(m.position.x, m.position.y, m.position.z, rand(-0.5, 0.5), rand(-1, 0), rand(-0.5, 0.5), rand(0.025, 0.05), rand(0.6, 1.1)); }   // a flying chunk trails drops of blood
    }
    // rivulets creeping down walls from a fresh splatter: the top stays put, the run slowly lengthens
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const r = this.runs[i]; r.t += dt; const k = clamp(r.t / r.dur, 0, 1), e = 1 - (1 - k) * (1 - k) * (1 - k), h = 0.08 + (r.len - 0.08) * e;
      r.m.scale.set(r.w, h, 1); r.m.position.y = r.top - h / 2; if (r.t >= r.dur) this.runs.splice(i, 1);
    }
  }
}
const _w = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion();
