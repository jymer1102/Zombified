// The player's hands on the weapons: a tactical glove (knit stretch-fabric back, hard TPU knuckle guard with ridges, segmented fingers that curl a little,
// a thumb, a hook-and-loop wrist strap, a neoprene cuff) coming out of a rolled olive jacket sleeve. Replaces the old block hands.
// Local frame (same as the weapon viewmodels): +x right, +y up, forward is -z, so the sleeve runs back along +z towards the player. The origin is the middle of the palm.
import * as THREE from 'three';

let CACHE = null;

function canvasTex(size, draw, repeat = 1) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4; return t;
}

function materials() {
  if (CACHE) return CACHE;
  const knit = canvasTex(128, (x, s) => {   // stretch knit: a fine diagonal weave with small random fibres
    x.fillStyle = '#2b2e31'; x.fillRect(0, 0, s, s);
    for (let i = -s; i < s * 2; i += 4) { x.strokeStyle = 'rgba(255,255,255,0.075)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + s, s); x.stroke(); x.strokeStyle = 'rgba(0,0,0,0.22)'; x.beginPath(); x.moveTo(i + 2, 0); x.lineTo(i + 2 - s, s); x.stroke(); }
    for (let i = 0; i < 260; i++) { x.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.07) + ')'; x.fillRect(Math.random() * s, Math.random() * s, 1, 2); }
  }, 3);
  const cloth = canvasTex(128, (x, s) => {   // jacket sleeve: ripstop grid + soft wrinkles
    x.fillStyle = '#464d3a'; x.fillRect(0, 0, s, s);
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 1; for (let i = 0; i < s; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, s); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(s, i); x.stroke(); }
    for (let i = 0; i < 14; i++) { x.strokeStyle = 'rgba(0,0,0,' + (0.1 + Math.random() * 0.12) + ')'; x.lineWidth = 2 + Math.random() * 3; x.beginPath(); const y = Math.random() * s; x.moveTo(0, y); x.bezierCurveTo(s * 0.3, y + 10, s * 0.6, y - 10, s, y + 4); x.stroke(); }
  }, 2);
  const std = (c, m, r, map, bump) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, map: map || null, bumpMap: bump || null, bumpScale: bump ? 0.8 : 0 });
  CACHE = {
    fabric: std(0xffffff, 0, 0.9, knit, knit), palm: std(0x16171a, 0, 0.55), tpu: std(0x1d1f23, 0.3, 0.32), pad: std(0x0e0f10, 0, 0.8),
    strap: std(0x6e6046, 0, 0.85), cuff: std(0x131517, 0, 0.9), sleeve: std(0xffffff, 0, 0.95, cloth, cloth), hem: std(0x2a2f22, 0, 0.92), stitch: std(0x8c8266, 0, 0.9),
  };
  return CACHE;
}

/** one tapered finger of 3 segments that curls a little; returns the group (its origin is the knuckle, it points along -z) */
function finger(M, lens, radius, curl) {
  const root = new THREE.Group(); let parent = root;
  for (let i = 0; i < lens.length; i++) {
    const j = new THREE.Group(); j.rotation.x = -curl[i]; parent.add(j);
    const r = radius * (1 - i * 0.14), geo = new THREE.CapsuleGeometry(r, lens[i] - r * 1.4, 4, 12); geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, i === lens.length - 1 ? M.fabric : M.fabric); m.position.z = -lens[i] / 2; j.add(m);
    if (i === 0) { const sl = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.55, radius * 0.5, lens[i] * 0.62), M.tpu); sl.position.set(0, radius * 0.92, -lens[i] * 0.5); j.add(sl); }   // hard knuckle slider
    if (i === lens.length - 1) { const tp = new THREE.Mesh(new THREE.SphereGeometry(r * 0.95, 8, 6), M.pad); tp.scale.set(1, 0.7, 1); tp.position.set(0, -r * 0.35, -lens[i] + r * 0.15); j.add(tp); }   // rubber finger pad
    const nx = new THREE.Group(); nx.position.z = -lens[i]; j.add(nx); parent = nx;
  }
  return root;
}

/**
 * @param thumbX   +1 / -1: the side the thumb is on (towards the middle of the weapon)
 * @param sleeve   { dx, dy, dz, len } where the jacket sleeve goes from the wrist (dz is positive: back towards the player)
 */
export function makeGlove(thumbX, sleeve) {
  const M = materials(), g = new THREE.Group();
  const add = (geo, mat, x, y, z, p = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
  // palm block + domed back of the hand
  const palm = add(new THREE.CapsuleGeometry(0.0235, 0.04, 4, 10), M.palm, 0, -0.004, 0.0); palm.rotation.x = Math.PI / 2; palm.scale.set(1.12, 1, 1);
  const back = add(new THREE.SphereGeometry(1, 16, 12), M.fabric, 0, 0.007, 0.0); back.scale.set(0.0275, 0.027, 0.043);
  // hard TPU knuckle guard: a plate over the knuckles with three ridges and small side wings
  const guard = new THREE.Group(); guard.position.set(0, 0.0245, -0.028); guard.rotation.x = -0.28; g.add(guard);
  add(new THREE.BoxGeometry(0.056, 0.008, 0.032), M.tpu, 0, 0, 0, guard);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.052, 0.0042, 0.0045), M.tpu, 0, 0.0055, -0.009 + i * 0.009, guard);
  add(new THREE.BoxGeometry(0.006, 0.014, 0.028), M.tpu, 0.0295, -0.004, 0, guard); add(new THREE.BoxGeometry(0.006, 0.014, 0.028), M.tpu, -0.0295, -0.004, 0, guard);
  // fingers (a relaxed grip: a slight curl that grows towards the tips)
  const xs = [-0.0205, -0.0068, 0.0068, 0.0205], L = [[0.0205, 0.0165, 0.0135], [0.0235, 0.0185, 0.015], [0.0245, 0.019, 0.0155], [0.0185, 0.0145, 0.012]];
  for (let i = 0; i < 4; i++) { const f = finger(M, L[i], 0.0068, [0.22, 0.46, 0.6]); f.position.set(xs[i], 0.001, -0.0385); g.add(f); }
  // thumb on the inner side
  const th = new THREE.Group(); th.position.set(thumbX * 0.0245, -0.006, -0.012); th.rotation.y = thumbX * 0.55; th.rotation.z = thumbX * -0.25; g.add(th);
  { const t1 = finger(M, [0.022, 0.0175], 0.0078, [0.1, 0.25]); th.add(t1); }
  // wrist: neoprene cuff, hook-and-loop strap, a tab
  const cuff = new THREE.CylinderGeometry(0.0315, 0.0325, 0.05, 14); cuff.rotateX(Math.PI / 2); add(cuff, M.cuff, 0, -0.002, 0.062);
  add(new THREE.BoxGeometry(0.068, 0.0095, 0.022), M.strap, 0, 0.0225, 0.058); add(new THREE.BoxGeometry(0.012, 0.0075, 0.012), M.strap, thumbX * -0.036, 0.0225, 0.07);
  add(new THREE.BoxGeometry(0.058, 0.0016, 0.003), M.stitch, 0, 0.0278, 0.049); add(new THREE.BoxGeometry(0.058, 0.0016, 0.003), M.stitch, 0, 0.0278, 0.067);
  // jacket sleeve: tapered, a rolled hem at the wrist end
  if (sleeve) {
    const sg = new THREE.Group(); sg.position.set(sleeve.dx, sleeve.dy, 0.08 + sleeve.len / 2); sg.rotation.x = -0.2; g.add(sg);
    const cyl = new THREE.CylinderGeometry(0.0395, 0.0355, sleeve.len, 24, 6, true); cyl.rotateX(Math.PI / 2); const sl = new THREE.Mesh(cyl, M.sleeve); sl.material.side = THREE.DoubleSide; sg.add(sl);
    const hem = new THREE.TorusGeometry(0.0375, 0.0075, 8, 28); add(hem, M.hem, 0, 0, -sleeve.len / 2, sg);
    // the sleeve is not a smooth tube: fabric bunches up in a few soft creases towards the wrist, and a webbing cuff strap with a buckle holds it in
    for (let i = 0; i < 4; i++) { const cr = new THREE.TorusGeometry(0.0378 + i * 0.0004, 0.0022, 6, 28); const m = add(cr, M.hem, 0, 0.001 * (i % 2), -sleeve.len / 2 + 0.014 + i * 0.011, sg); m.scale.set(1, 0.92 + (i % 2) * 0.06, 1); }
    add(new THREE.TorusGeometry(0.0398, 0.0048, 6, 28), M.strap, 0, 0, -sleeve.len / 2 + 0.07, sg); add(new THREE.BoxGeometry(0.014, 0.0095, 0.012), M.tpu, 0, 0.04, -sleeve.len / 2 + 0.07, sg);
    for (let i = 0; i < 3; i++) { const fold = add(new THREE.BoxGeometry(0.0016, 0.0016, sleeve.len * 0.5), M.hem, 0.026 * Math.cos(i * 2.1 + 0.5), 0.026 * Math.sin(i * 2.1 + 0.5) + 0.002, sleeve.len * 0.12, sg); fold.rotation.z = i * 2.1 + 0.5; }   // seam lines running down the sleeve
  }
  // palm pads and finger seams, and (left hand) a rubber-strapped digital watch on the wrist
  add(new THREE.BoxGeometry(0.034, 0.003, 0.02), M.pad, 0, -0.0245, 0.004); add(new THREE.BoxGeometry(0.02, 0.003, 0.014), M.pad, thumbX * 0.012, -0.0245, 0.026);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.0012, 0.0012, 0.034), M.stitch, -0.0137 + i * 0.0137, 0.0176, -0.058).rotation.x = -0.28;
  if (thumbX > 0) {
    const band = new THREE.CylinderGeometry(0.0345, 0.0345, 0.014, 20); band.rotateX(Math.PI / 2); add(band, M.cuff, 0, -0.002, 0.092);
    add(new THREE.BoxGeometry(0.03, 0.007, 0.03), M.tpu, 0, 0.0345, 0.092); const face = add(new THREE.BoxGeometry(0.022, 0.0016, 0.021), new THREE.MeshBasicMaterial({ color: 0x6ad37e }), 0, 0.0386, 0.092); face.material.color.multiplyScalar(0.55);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}
