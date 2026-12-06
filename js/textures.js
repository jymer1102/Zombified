// All textures are generated on a canvas at start-up: no image files to download.
import * as THREE from 'three';
import { tfbm, tnoise, smooth, clamp, Rng, TAU } from './util.js';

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

export function buildTextures(size = 256) {
  const T = {};
  T.concrete = grunge(size, 1, [0.26, 0.26, 0.27], [0.5, 0.5, 0.5], 4, 0.35, 0.55, [0.07, 0.07, 0.065]);
  T.asphalt = grunge(size, 2, [0.06, 0.06, 0.07], [0.17, 0.17, 0.18], 6, 0.65, 0.45, [0.02, 0.02, 0.025]);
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
    T.crate = { map: toTex(make(15, [0.3, 0.2, 0.1], [0.55, 0.38, 0.2])), bump: T.wood.bump };
  }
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
  S.soft = ctex(softCanvas(64)); S.softWarm = ctex(softCanvas(64, '255,190,110')); S.puff = ctex(puffCanvas(128, 1)); S.star = ctex(starCanvas(128));
  S.sky = ctex(skyCanvas()); S.sky.mapping = THREE.EquirectangularReflectionMapping;
  return S;
}
export { ctex };
