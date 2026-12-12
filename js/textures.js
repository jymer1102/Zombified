// All textures are generated on a canvas at start-up: no image files to download.
import * as THREE from 'three';
import { tfbm, tnoise, noise2, smooth, clamp, Rng, TAU } from './util.js';

function paint(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const im = g.createImageData(size, size); const d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const col = fn(x / size, y / size); const i = (y * size + x) * 4;
    d[i] = clamp(col[0], 0, 1) * 255; d[i + 1] = clamp(col[1], 0, 1) * 255; d[i + 2] = clamp(col[2], 0, 1) * 255; d[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); return c;
}
function toTex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function bumpFrom(h, size) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); const im = g.createImageData(size, size);
  for (let i = 0; i < h.length; i++) { const v = h[i] * 255; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return toTex(c, true, false);
}
// returns {map, bump}
function grunge(size, seed, lo, hi, freq, detail, stain, stainCol) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const big = tfbm(u, v, freq, seed, 5), fine = tnoise(u, v, 96, seed + 5);
    const t = clamp(big * (1 - detail) + fine * detail, 0, 1);
    const st = smooth(0.55, 0.85, tfbm(u, v, 3, seed + 40, 3)) * stain;
    h[(v * size | 0) * size + (u * size | 0)] = t;
    return mix(mix(lo, hi, t), stainCol, st);
  });
  return { map: toTex(c), bump: bumpFrom(h, size) };
}


// ---------------- detailed generators: car paint, gun steel / polymer, zombie skin + clothing ----------------
const ridge = (n) => 1 - Math.abs(n * 2 - 1);                         // 1 on the noise "crest" line, 0 away from it
function scratches(c, seed, count, len, alpha, col = '255,255,255') {
  const g = c.getContext('2d'), r = new Rng(seed * 313 + 7), s = c.width; g.lineCap = 'round';
  for (let i = 0; i < count; i++) { const x = r.range(0, s), y = r.range(0, s), a = r.range(-0.5, 0.5) + (r.chance(0.5) ? 0 : Math.PI / 2), l = s * r.range(0.02, len); g.strokeStyle = `rgba(${col},${r.range(0.05, alpha)})`; g.lineWidth = r.range(0.4, 1.3); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}
function stains(c, seed, count, col, maxR, alpha = 0.7) {
  const g = c.getContext('2d'), r = new Rng(seed * 719 + 3), s = c.width;
  for (let i = 0; i < count; i++) {
    const x = r.range(0, s), y = r.range(0, s), R = s * r.range(0.02, maxR); g.fillStyle = `rgba(${col},${r.range(0.3, alpha)})`; g.beginPath();
    for (let k = 0; k <= 14; k++) { const a = k / 14 * TAU, rr = R * r.range(0.6, 1.25); g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8); } g.fill();
    if (r.chance(0.5)) g.fillRect(x - 1, y, 2, s * r.range(0.04, 0.2));   // a drip
  }
}
// near-white metallic car paint with flakes, clear-coat swirl, dirt, chips and rust bleeding through (tinted by the material colour)
function carPaintTex(size, seed, rusty) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const flake = tnoise(u, v, 110, seed), swirl = tfbm(u, v, 5, seed + 3, 4), dirt = smooth(0.42, 0.85, tfbm(u, v, 3, seed + 9, 4)), streak = smooth(0.6, 0.9, tnoise(u * 0.1, v, 40, seed + 12) * 0.8 + 0.2 * tnoise(u, v, 90, seed + 5));
    const rust = smooth(rusty ? 0.45 : 0.68, rusty ? 0.7 : 0.9, tfbm(u, v, 7, seed + 21, 5));
    let col = [0.82 + 0.1 * flake - 0.1 * swirl, 0.82 + 0.1 * flake - 0.1 * swirl, 0.84 + 0.1 * flake - 0.08 * swirl];
    col = mix(col, [0.2, 0.17, 0.14], dirt * 0.55 + streak * 0.35); col = mix(col, [0.55, 0.22, 0.08], rust * (rusty ? 0.9 : 0.7));
    h[(v * size | 0) * size + (u * size | 0)] = 0.55 + 0.25 * flake - 0.4 * rust * tnoise(u, v, 60, seed + 2);
    return col;
  });
  scratches(c, seed, size / 3, 0.2, 0.35, '230,230,235'); scratches(c, seed + 1, size / 6, 0.12, 0.5, '25,20,18'); stains(c, seed, 8, '40,6,6', 0.07, 0.5);
  return { map: toTex(c), bump: bumpFrom(h, size) };
}
// blued gun steel: brushed along one axis, edge wear, oil sheen blotches
function gunSteelTex(size, seed, light) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const brush = tnoise(u * 0.05, v, 160, seed) * 0.6 + tnoise(u * 0.08, v, 240, seed + 4) * 0.4, big = tfbm(u, v, 4, seed + 2, 4), wear = smooth(0.62, 0.9, tfbm(u, v, 9, seed + 7, 4));
    const base = light ? [0.58, 0.6, 0.64] : [0.36, 0.38, 0.42]; let col = [base[0] + 0.1 * brush + 0.06 * big, base[1] + 0.1 * brush + 0.06 * big, base[2] + 0.11 * brush + 0.07 * big];
    col = mix(col, [0.52, 0.53, 0.55], wear * 0.65); col = mix(col, [0.2, 0.1, 0.05], smooth(0.75, 0.95, tfbm(u, v, 5, seed + 19, 3)) * 0.35);
    h[(v * size | 0) * size + (u * size | 0)] = 0.5 + 0.3 * brush - 0.2 * wear; return col;
  });
  scratches(c, seed, size / 2, 0.25, 0.28, '200,205,210'); return { map: toTex(c), bump: bumpFrom(h, size) };
}
// stippled black polymer with a faint dust of grey where it is handled
function polymerTex(size, seed) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const dot = tnoise(u, v, 200, seed), dot2 = tnoise(u, v, 90, seed + 1), worn = smooth(0.55, 0.9, tfbm(u, v, 5, seed + 5, 4)); const k = 0.26 + 0.1 * dot + 0.05 * dot2 + 0.12 * worn;
    h[(v * size | 0) * size + (u * size | 0)] = 0.3 + 0.7 * dot; return [k, k, k * 1.05];
  });
  scratches(c, seed, size / 5, 0.15, 0.2, '120,120,125'); return { map: toTex(c), bump: bumpFrom(h, size) };
}
// diamond checkering for pistol grips and the rifle hand-guard
function checkerTex(size) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => { const n = 18, a = Math.abs(((u + v) * n) % 1 - 0.5), b = Math.abs(((u - v) * n + 1000) % 1 - 0.5), t = Math.min(a, b) * 2; h[(v * size | 0) * size + (u * size | 0)] = t; const k = 0.2 + 0.16 * t; return [k, k, k * 1.05]; });
  return { map: toTex(c), bump: bumpFrom(h, size) };
}
// knife: satin blade with a bright cutting edge + blood tarnish, and a wrapped para-cord grip
function bladeTex(size) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => { const edge = smooth(0.82, 1, v), spine = 1 - smooth(0.0, 0.1, v), brush = tnoise(u * 0.05, v, 180, 3); let col = [0.55 + 0.15 * brush + 0.25 * edge, 0.57 + 0.15 * brush + 0.25 * edge, 0.6 + 0.15 * brush + 0.25 * edge]; col = mix(col, [0.2, 0.2, 0.22], spine * 0.5); col = mix(col, [0.28, 0.04, 0.04], smooth(0.5, 0.8, tfbm(u, v, 5, 8, 3)) * 0.55); h[(v * size | 0) * size + (u * size | 0)] = 0.5 + 0.3 * brush; return col; });
  return { map: toTex(c), bump: bumpFrom(h, size) };
}
function cordTex(size) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => { const w = Math.abs(((v * 26) + Math.sin(u * 30) * 0.15) % 1 - 0.5) * 2, n = tnoise(u, v, 60, 4); h[(v * size | 0) * size + (u * size | 0)] = 1 - w; const k = (0.07 + 0.2 * (1 - w)) * (0.8 + 0.4 * n); return [k * 0.9, k * 1.1, k * 0.8]; });
  return { map: toTex(c), bump: bumpFrom(h, size) };
}
// zombie skin: grey-green rot, bruise blotches, dark veins, split wounds with raw flesh, grave dirt
function zombieSkinTex(size, seed, tone) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const mott = tfbm(u, v, 5, seed, 5), fine = tnoise(u, v, 120, seed + 3), bruise = smooth(0.55, 0.85, tfbm(u, v, 3, seed + 11, 4)), vein = smooth(0.84, 0.97, ridge(tfbm(u, v, 7, seed + 17, 3))) * smooth(0.3, 0.6, tfbm(u, v, 2, seed + 4, 2));
    const wn = tfbm(u, v, 4, seed + 31, 4), wound = smooth(0.7, 0.74, wn) * (1 - smooth(0.8, 0.86, wn)), rawc = smooth(0.8, 0.9, wn);
    let col = mix(tone[0], tone[1], mott * 0.9 + fine * 0.15); col = mix(col, [0.3, 0.17, 0.3], bruise * 0.5); col = mix(col, [0.12, 0.1, 0.22], vein * 0.8);
    col = mix(col, [0.12, 0.02, 0.03], wound); col = mix(col, [0.45, 0.04, 0.05], rawc * 0.9); col = mix(col, [0.17, 0.12, 0.08], smooth(0.6, 0.9, tfbm(u, v, 4, seed + 41, 4)) * 0.5);
    h[(v * size | 0) * size + (u * size | 0)] = 0.55 + 0.2 * fine - 0.35 * wound - 0.15 * vein + 0.1 * rawc; return col;
  });
  return { map: toTex(c), bump: bumpFrom(h, size) };
}
// shirts: kind 0 = red flannel, 1 = filthy grey tee, 2 = hi-vis work shirt. All torn, blood-soaked, dirty at the hem.
function shirtTex(size, seed, kind) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const weave = 0.9 + 0.1 * Math.sin(u * size * 1.2) * Math.sin(v * size * 1.2), grime = smooth(0.4, 0.85, tfbm(u, v, 4, seed, 4)), hem = smooth(0.55, 1, v) * 0.6; let col;
    if (kind === 0) { const a = Math.sin(u * TAU * 5) * 0.5 + 0.5, b = Math.sin(v * TAU * 5) * 0.5 + 0.5, p = Math.max(a, b) > 0.8 ? 1 : 0; col = mix([0.38, 0.05, 0.05], [0.09, 0.07, 0.07], p * 0.8 + (a * b) * 0.3); }
    else if (kind === 1) col = mix([0.3, 0.3, 0.28], [0.44, 0.43, 0.4], tfbm(u, v, 6, seed + 2, 3));
    else { const band = Math.abs((v * 4) % 1 - 0.5) < 0.07 ? 1 : 0; col = band ? [0.75, 0.75, 0.68] : mix([0.55, 0.32, 0.05], [0.7, 0.45, 0.08], tfbm(u, v, 5, seed + 2, 3)); }
    col = mix(col.map((x) => x * weave), [0.07, 0.05, 0.04], grime * 0.5 + hem);
    const bl = smooth(0.6, 0.75, tfbm(u, v, 3, seed + 29, 4)); col = mix(col, [0.28, 0.02, 0.03], bl * 0.85);
    const tear = smooth(0.8, 0.85, tfbm(u, v, 6, seed + 51, 4)); col = mix(col, [0.13, 0.1, 0.1], tear);
    h[(v * size | 0) * size + (u * size | 0)] = 0.5 * weave - 0.4 * tear; return col;
  });
  stains(c, seed, 5, '70,5,6', 0.09, 0.65); return { map: toTex(c), bump: bumpFrom(h, size) };
}
function jeansTex(size, seed, dark) {
  const h = new Float32Array(size * size);
  const c = paint(size, (u, v) => {
    const twill = 0.8 + 0.2 * Math.sin((u + v) * size * 1.6), fade = tfbm(u, v, 3, seed, 5), knee = smooth(0.35, 0.5, v) * (1 - smooth(0.5, 0.65, v)), grime = smooth(0.45, 0.9, tfbm(u, v, 4, seed + 7, 4));
    const base = dark ? [0.07, 0.09, 0.16] : [0.14, 0.2, 0.34]; let col = mix(base, [0.32, 0.4, 0.52], fade * 0.5 + knee * 0.35); col = col.map((x) => x * twill);
    col = mix(col, [0.1, 0.07, 0.05], grime * 0.55 + smooth(0.7, 1, v) * 0.5); const tear = smooth(0.8, 0.86, tfbm(u, v, 5, seed + 61, 4)); col = mix(col, [0.4, 0.28, 0.24], tear * 0.7);
    h[(v * size | 0) * size + (u * size | 0)] = 0.5 * twill - 0.3 * tear; return col;
  });
  stains(c, seed, 6, '55,5,6', 0.08, 0.6); return { map: toTex(c), bump: bumpFrom(h, size) };
}
// a printed label for the ammo crates: big text on a coloured stencil box
export function ammoLabelCanvas(text, sub, color) {
  const [c, g] = canvas(256, 128); g.fillStyle = color; g.fillRect(0, 0, 256, 128); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 118);
  g.fillStyle = '#f2ecd0'; g.font = 'bold 54px Impact, sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 64); g.font = 'bold 26px Impact, sans-serif'; g.fillText(sub, 128, 104);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; g.fillRect(Math.random() * 256, Math.random() * 128, Math.random() * 6, Math.random() * 2); }
  return c;
}
export function barrelLabelCanvas(hazard) {
  const [c, g] = canvas(256, 256); g.fillStyle = hazard ? '#a8180c' : '#59606a'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 28) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, y, 256, 4); }
  g.fillStyle = '#f2c230'; g.beginPath(); g.moveTo(128, 70); g.lineTo(188, 170); g.lineTo(68, 170); g.closePath(); g.fill(); g.fillStyle = '#111'; g.font = 'bold 76px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('!', 128, 156);
  g.font = 'bold 30px Impact, sans-serif'; g.fillStyle = '#f2ecd0'; g.fillText(hazard ? 'EXPLOSIVE' : 'FLAMMABLE', 128, 214);
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(30,12,4,${Math.random() * 0.25})`; g.fillRect(Math.random() * 256, Math.random() * 256, Math.random() * 14, Math.random() * 3); }
  return c;
}
export function crackCanvas(size = 256) {
  const [c, g] = canvas(size), r = new Rng(404), m = size / 2;
  const gr = g.createRadialGradient(m, m, 0, m, m, m); gr.addColorStop(0, 'rgba(8,5,3,0.96)'); gr.addColorStop(0.45, 'rgba(14,10,7,0.7)'); gr.addColorStop(1, 'rgba(14,10,7,0)'); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  g.lineCap = 'round'; for (let i = 0; i < 26; i++) { let a = r.range(0, TAU), x = m, y = m, w = r.range(2, 5); g.strokeStyle = 'rgba(2,1,1,0.9)'; for (let k = 0; k < 7; k++) { const l = size * r.range(0.04, 0.09); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); x += Math.cos(a) * l; y += Math.sin(a) * l; g.lineTo(x, y); g.stroke(); a += r.range(-0.6, 0.6); w *= 0.8; } }
  g.fillStyle = 'rgba(1,1,1,0.97)'; g.beginPath(); for (let k = 0; k <= 16; k++) { const a = k / 16 * TAU, rr = size * 0.1 * r.range(0.7, 1.2); g[k ? 'lineTo' : 'moveTo'](m + Math.cos(a) * rr, m + Math.sin(a) * rr); } g.fill();
  return c;
}


// A real wooden shipping crate, drawn once on a 2:1 canvas. Left half = a SIDE: thick frame beams, horizontal planks inset between them
// and one diagonal brace, with nails in the beams. Right half = the LID / bottom: frame beams with the planks laid the other way.
// World.crateGeo() maps every face of a crate onto exactly one of the halves, so a crate looks like a crate and not a plank-textured cube.
function crateAtlas(size) {
  const W = size * 2, H = size, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const cv = mk(), bv = mk(), g = cv.getContext('2d'), bg = bv.getContext('2d'), im = g.createImageData(W, H), bm = bg.createImageData(W, H);
  const FB = 0.12, BR = 0.07;                                   // frame beam width, brace half width (fractions of the face)
  const NAILS = [[0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94], [0.06, 0.5], [0.94, 0.5], [0.5, 0.06], [0.5, 0.94]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lid = x >= size, u = (lid ? x - size : x) / size, v = y / H;
    const edge = Math.min(u, 1 - u, v, 1 - v), bd = lid ? 9 : Math.abs(u - v) * 0.7071;
    let col, ht;
    if (edge < FB || bd < BR) {                                  // a beam
      const fr = edge < FB; let along, across;
      if (fr) { if (Math.min(v, 1 - v) < Math.min(u, 1 - u)) { along = u; across = v; } else { along = v; across = u; } } else { along = (u + v) * 0.7071; across = (u - v) * 0.7071; }
      const gr = noise2(along * 5, across * 90, 3) * 0.6 + noise2(along * 20, across * 220, 9) * 0.4;
      col = mix([0.17, 0.1, 0.055], [0.37, 0.24, 0.13], gr);
      const bev = smooth(0, 0.016, fr ? Math.min(edge, FB - edge) : BR - bd); col = [col[0] * (0.55 + 0.45 * bev), col[1] * (0.55 + 0.45 * bev), col[2] * (0.55 + 0.45 * bev)];
      ht = 0.7 + 0.3 * bev + gr * 0.08;
    } else {                                                     // inset planks
      const pp = (lid ? u : v) * 5, pi = Math.floor(pp), fp = pp - pi, along = lid ? v : u;
      const gap = fp < 0.035 || fp > 0.965, k = 0.8 + 0.4 * noise2(pi * 7.31 + 0.5, 3.7, 5);
      const gr = noise2(along * 3 + pi * 9.3, fp * 16, 21) * 0.55 + noise2(along * 14 + pi * 5, fp * 60, 22) * 0.45;
      col = mix([0.28, 0.17, 0.09], [0.55, 0.38, 0.2], gr * 0.7 + 0.15);
      const ao = smooth(FB, FB + 0.07, edge) * smooth(BR, BR + 0.07, bd), f = k * (0.5 + 0.5 * ao) * (gap ? 0.22 : 1);
      col = [col[0] * f, col[1] * f, col[2] * f]; ht = gap ? 0 : 0.3 + gr * 0.15 + 0.1 * ao;
    }
    for (let n = 0; n < NAILS.length; n++) if (Math.hypot(u - NAILS[n][0], v - NAILS[n][1]) < 0.014) { col = [0.5, 0.5, 0.52]; ht = 1; }
    const dirt = smooth(0.55, 0.9, tfbm(u * 0.5 + (lid ? 0.5 : 0), v, 3, 31, 3)) * 0.4, edgeDark = smooth(0, 0.012, edge) * 0.35 + 0.65, f2 = (1 - dirt) * edgeDark;
    const i = (y * W + x) * 4;
    im.data[i] = clamp(col[0] * f2, 0, 1) * 255; im.data[i + 1] = clamp(col[1] * f2, 0, 1) * 255; im.data[i + 2] = clamp(col[2] * f2, 0, 1) * 255; im.data[i + 3] = 255;
    bm.data[i] = bm.data[i + 1] = bm.data[i + 2] = clamp(ht, 0, 1) * 255; bm.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); bg.putImageData(bm, 0, 0);
  return { map: toTex(cv, false), bump: toTex(bv, false, false) };
}

export function buildTextures(size = 256) {
  const T = {};
  T.concrete = grunge(size, 1, [0.26, 0.26, 0.27], [0.5, 0.5, 0.5], 4, 0.35, 0.55, [0.07, 0.07, 0.065]);
  T.asphalt = grunge(size, 2, [0.06, 0.06, 0.07], [0.17, 0.17, 0.18], 6, 0.65, 0.45, [0.02, 0.02, 0.025]);
  T.jersey = grunge(size, 21, [0.5, 0.5, 0.49], [0.77, 0.77, 0.75], 4, 0.4, 0.4, [0.34, 0.34, 0.32]);   // pale, new-ish concrete for the road barriers
  T.plaster = grunge(size, 4, [0.4, 0.37, 0.32], [0.62, 0.59, 0.53], 5, 0.3, 0.7, [0.14, 0.1, 0.06]);
  T.metal = grunge(size, 6, [0.22, 0.24, 0.27], [0.46, 0.48, 0.52], 10, 0.2, 0.35, [0.34, 0.17, 0.08]);
  T.rust = grunge(size, 7, [0.22, 0.1, 0.06], [0.5, 0.26, 0.12], 8, 0.4, 0.7, [0.07, 0.03, 0.02]);
  T.skin = grunge(size, 8, [0.38, 0.45, 0.34], [0.62, 0.66, 0.55], 6, 0.25, 0.5, [0.2, 0.06, 0.07]);
  T.cloth = grunge(size, 10, [0.18, 0.2, 0.16], [0.36, 0.38, 0.32], 7, 0.3, 0.6, [0.2, 0.02, 0.02]);
  T.pants = grunge(size, 11, [0.1, 0.11, 0.17], [0.2, 0.22, 0.3], 7, 0.3, 0.5, [0.12, 0.02, 0.02]);
  { // brick
    const h = new Float32Array(size * size); const rows = 8, cols = 4;
    const c = paint(size, (u, v) => {
      const rv = v * rows, row = Math.floor(rv), fv = rv - row; const uu = u * cols + (row % 2 ? 0.5 : 0), col = Math.floor(uu), fu = uu - col;
      const mortar = fu < 0.045 || fu > 0.955 || fv < 0.09 || fv > 0.91;
      const id = tnoise((col * 0.13 + 0.1) % 1, (row * 0.21 + 0.1) % 1, 3, 9);
      let b = mix([0.34, 0.12, 0.09], [0.5, 0.22, 0.15], id); const n = 0.8 + 0.4 * tfbm(u, v, 24, 3, 3);
      b = [b[0] * n, b[1] * n, b[2] * n];
      const grime = smooth(0.5, 0.9, tfbm(u, v, 3, 5, 3)) * 0.6;
      h[(v * size | 0) * size + (u * size | 0)] = mortar ? 0 : 0.6 + 0.4 * tnoise(u, v, 40, 4);
      return mix(mortar ? [0.45, 0.43, 0.4] : b, [0.05, 0.05, 0.045], grime);
    });
    T.brick = { map: toTex(c), bump: bumpFrom(h, size) };
  }
  { // wood planks
    const h = new Float32Array(size * size);
    const make = (seed, lo, hi) => paint(size, (u, v) => {
      const pu = u * 6, pi = Math.floor(pu), fu = pu - pi;
      const grain = tnoise(fu * 0.99, v, 6, pi * 11 + seed), rings = Math.sin((grain * 14 + v * 3) * Math.PI) * 0.5 + 0.5;
      const gap = fu < 0.02 || fu > 0.98; const k = 0.85 + 0.3 * tnoise(pi / 6, 0.2, 2, seed);
      const col = mix(lo, hi, grain * 0.6 + rings * 0.4);
      h[(v * size | 0) * size + (u * size | 0)] = gap ? 0 : 0.5 + rings * 0.5;
      return gap ? [col[0] * 0.2, col[1] * 0.2, col[2] * 0.2] : [col[0] * k, col[1] * k, col[2] * k];
    });
    T.wood = { map: toTex(make(5, [0.18, 0.1, 0.06], [0.42, 0.27, 0.15])), bump: bumpFrom(h, size) };
    T.crate = crateAtlas(size);   // (one real crate picture: frame, planks, brace, nails; see crateAtlas)
  }
  // detailed sets (small, so they are cheap even on the low preset)
  const sm = Math.min(size, 192), tiny = Math.min(size, 128);
  T.carPaint = carPaintTex(size, 31, false); T.carRust = carPaintTex(size, 37, true);
  T.gunSteel = gunSteelTex(tiny, 41, false); T.gunSteelLight = gunSteelTex(tiny, 43, true); T.polymer = polymerTex(tiny, 47); T.checker = checkerTex(tiny); T.blade = bladeTex(tiny); T.cord = cordTex(tiny);
  T.zSkin = [zombieSkinTex(sm, 51, [[0.3, 0.38, 0.28], [0.55, 0.6, 0.48]]), zombieSkinTex(sm, 53, [[0.38, 0.35, 0.25], [0.62, 0.55, 0.42]]), zombieSkinTex(sm, 57, [[0.28, 0.33, 0.36], [0.5, 0.56, 0.58]])];
  T.zShirt = [shirtTex(sm, 61, 0), shirtTex(sm, 63, 1), shirtTex(sm, 67, 2)]; T.zPants = [jeansTex(sm, 71, true), jeansTex(sm, 73, false)];
  return T;
}

// ---------------- decals & sprites (RGBA, no tiling) ----------------
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function ctex(c, srgb = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; }

export function bloodSplatCanvas(size, seed) {
  const r = new Rng(seed * 977 + 13); const [c, g] = canvas(size); const cx = size * 0.5, cy = size * 0.55, R = size * (0.15 + r.range(0, 0.08));
  g.fillStyle = 'rgb(105,6,9)';
  g.beginPath(); const N = 36;
  for (let i = 0; i <= N; i++) { const a = i / N * TAU, rr = R * (0.75 + r.range(0, 0.6)); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.closePath(); g.fill();
  g.fillStyle = 'rgb(60,2,5)'; g.beginPath(); g.arc(cx, cy, R * 0.55, 0, TAU); g.fill();
  g.fillStyle = 'rgb(105,6,9)';
  const drops = 18 + r.int(0, 14);
  for (let i = 0; i < drops; i++) { const a = r.range(0, TAU), d = R * r.range(1.2, 3.2), s = size * (0.004 + r.range(0, 1) * r.range(0, 1) * 0.03); g.save(); g.translate(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.9); g.rotate(a); g.beginPath(); g.ellipse(0, 0, s * 1.8, s, 0, 0, TAU); g.fill(); g.restore(); }
  const drips = 2 + r.int(0, 3);
  for (let i = 0; i < drips; i++) { const x = cx + r.range(-R, R) * 0.8, len = size * r.range(0.1, 0.3), w = size * r.range(0.006, 0.014); g.fillStyle = 'rgb(95,5,8)'; g.fillRect(x - w / 2, cy, w, len); g.beginPath(); g.arc(x, cy + len, w * 0.9, 0, TAU); g.fill(); }
  return c;
}
export function bulletHoleCanvas(size = 64) {
  const [c, g] = canvas(size); const m = size / 2;
  const gr = g.createRadialGradient(m, m, 0, m, m, m); gr.addColorStop(0, 'rgba(10,10,10,0.9)'); gr.addColorStop(0.5, 'rgba(25,22,20,0.35)'); gr.addColorStop(1, 'rgba(25,22,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  g.fillStyle = '#000'; g.beginPath(); g.arc(m, m, size * 0.07, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; for (let i = 0; i < 7; i++) { const a = i * 0.9, l = size * (0.15 + 0.15 * ((i * 37) % 10) / 10); g.beginPath(); g.moveTo(m, m); g.lineTo(m + Math.cos(a) * l, m + Math.sin(a) * l); g.stroke(); }
  return c;
}
export function scorchCanvas(size = 128) {
  const [c, g] = canvas(size); const m = size / 2; const gr = g.createRadialGradient(m, m, 0, m, m, m);
  gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.6, 'rgba(5,5,5,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, size, size); return c;
}
export function softCanvas(size = 64, color = '255,255,255') {
  const [c, g] = canvas(size); const m = size / 2; const gr = g.createRadialGradient(m, m, 0, m, m, m);
  gr.addColorStop(0, `rgba(${color},1)`); gr.addColorStop(0.4, `rgba(${color},0.45)`); gr.addColorStop(1, `rgba(${color},0)`); g.fillStyle = gr; g.fillRect(0, 0, size, size); return c;
}
export function puffCanvas(size = 128, seed = 1) {
  const [c, g] = canvas(size); const im = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, d = Math.hypot(u - 0.5, v - 0.5) * 2; const n = tfbm(u, v, 4, seed, 4);
    const a = clamp((1 - d) * 1.6, 0, 1) * (0.35 + n * 0.85) * (1 - smooth(0.6, 1, d)); const i = (y * size + x) * 4;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = clamp(a, 0, 1) * 255;
  }
  g.putImageData(im, 0, 0); return c;
}
export function starCanvas(size = 128) {
  const [c, g] = canvas(size); const m = size / 2; g.translate(m, m);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, m * 0.6); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.fillRect(-m, -m, size, size);
  g.fillStyle = 'rgba(255,230,170,0.95)';
  for (let i = 0; i < 6; i++) { g.save(); g.rotate(i * Math.PI / 3 + 0.2); g.beginPath(); g.moveTo(0, -size * 0.03); g.lineTo(m * (0.55 + (i % 2) * 0.4), 0); g.lineTo(0, size * 0.03); g.fill(); g.restore(); }
  return c;
}
export function signCanvas(title, line2, color = '#c01818') {
  const [c, g] = canvas(512, 256);
  g.fillStyle = '#10130f'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#444'; g.lineWidth = 8; g.strokeRect(6, 6, 500, 244);
  g.fillStyle = '#e8e6dc'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.fillText(title, 256, 110);
  g.fillStyle = color; g.font = 'bold 54px sans-serif'; g.fillText(line2, 256, 190); return c;
}

// ---- stores ----
/** Price plaque under an item on a store board. state: 'buy' | 'locked' | 'full' */
export function plaqueCanvas(name, price, rarityCss, state = 'buy', note = '') {
  const [c, g] = canvas(256, 160);
  g.fillStyle = '#0b0d0a'; g.fillRect(0, 0, 256, 160); g.fillStyle = rarityCss; g.fillRect(0, 0, 256, 10); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 152);
  g.textAlign = 'center'; g.fillStyle = '#ece8da'; g.font = 'bold 30px Impact, sans-serif'; g.fillText(name, 128, 50);
  if (state === 'locked') { g.fillStyle = '#ff5a40'; g.font = 'bold 38px Impact, sans-serif'; g.fillText('LOCKED', 128, 100); g.font = 'bold 24px sans-serif'; g.fillStyle = '#c9c4b0'; g.fillText(note, 128, 138); }
  else { if (state === 'full') { g.fillStyle = '#9fe08a'; g.font = 'bold 40px Impact, sans-serif'; g.fillText('AMMO', 128, 92); g.fillText('FULL', 128, 128); } else { g.fillStyle = '#ffd24a'; g.font = 'bold ' + (String(price).length > 5 ? 46 : 58) + 'px Impact, sans-serif'; g.fillText('$' + price, 128, 108); } g.font = 'bold 24px sans-serif'; g.fillStyle = '#9fe08a'; if (state !== 'full') g.fillText(note || '[E]  BUY', 128, 146); }
  return c;
}
/** The big lit sign on top of every store */
export function billboardCanvas(text = 'STORE') {
  const [c, g] = canvas(1024, 256);
  g.fillStyle = '#090607'; g.fillRect(0, 0, 1024, 256);
  g.lineWidth = 12; g.strokeStyle = '#ff3a2a'; g.shadowColor = '#ff2a1a'; g.shadowBlur = 24; g.strokeRect(14, 14, 996, 228); g.shadowBlur = 0;
  g.textAlign = 'center'; let fs = 190; g.font = 'bold ' + fs + 'px Impact, sans-serif'; while (g.measureText(text).width > 840 && fs > 60) { fs -= 6; g.font = 'bold ' + fs + 'px Impact, sans-serif'; } g.shadowColor = '#ffb040'; g.shadowBlur = 36; g.fillStyle = '#ffe9a8'; g.fillText(text, 512, 128 + fs * 0.34); g.shadowBlur = 0;
  g.fillStyle = '#ffcf5a'; for (const x of [78, 946]) { g.beginPath(); g.arc(x, 128, 22, 0, 6.3); g.fill(); }
  return c;
}
export function medCanvas() {
  const [c, g] = canvas(256, 128); g.fillStyle = '#e8e8e2'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#d01818'; g.fillRect(104, 20, 48, 88); g.fillRect(84, 40, 88, 48);
  g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 122); return c;
}
export function skyCanvas() {
  const [c, g] = canvas(512, 512); const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#02030a'); gr.addColorStop(0.55, '#0a1020'); gr.addColorStop(0.85, '#16202f'); gr.addColorStop(1, '#1d2430'); g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  const r = new Rng(5); for (let i = 0; i < 260; i++) { const y = r.range(0, 330); g.fillStyle = `rgba(255,255,255,${r.range(0.15, 0.8) * (1 - y / 360)})`; g.fillRect(r.range(0, 512), y, r.chance(0.1) ? 2 : 1, r.chance(0.1) ? 2 : 1); }
  return c;
}

export function buildSprites() {
  const S = {};
  S.blood = [];
  for (let i = 0; i < 6; i++) S.blood.push(ctex(bloodSplatCanvas(256, i + 1)));
  S.pool = ctex(bloodSplatCanvas(256, 77));
  S.hole = ctex(bulletHoleCanvas(64)); S.scorch = ctex(scorchCanvas(128));
  S.crack = ctex(crackCanvas(256)); S.soft = ctex(softCanvas(64)); S.softWarm = ctex(softCanvas(64, '255,190,110')); S.puff = ctex(puffCanvas(128, 1)); S.star = ctex(starCanvas(128));
  S.sky = ctex(skyCanvas()); S.sky.mapping = THREE.EquirectangularReflectionMapping;
  return S;
}
export { ctex };
