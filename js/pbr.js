import * as THREE from 'three';
// derives normal and roughness maps from the game's painted textures, and builds the lamp light shafts
const cache = new Map();
function derive(src, fn) {
  const img = src.image, w = img.width, h = img.height, read = document.createElement('canvas'), out = document.createElement('canvas');
  read.width = out.width = w; read.height = out.height = h;
  const r = read.getContext('2d'); r.drawImage(img, 0, 0); const d = r.getImageData(0, 0, w, h).data;
  const o = out.getContext('2d'), im = o.createImageData(w, h);
  const at = (x, y) => { const i = (((y + h) % h) * w + ((x + w) % w)) * 4; return (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; im.data.set(fn(at, x, y), i); im.data[i + 3] = 255; }
  o.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(out); t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.anisotropy = 4; t.repeat.copy(src.repeat); return t;
}
export function pbr(mat, set, strength) {
  if (!set || !set.bump || !set.map) return mat;
  if (!cache.has(set)) cache.set(set, {
    normal: derive(set.bump, (at, x, y) => { const nx = (at(x - 1, y) - at(x + 1, y)) * 2.5, ny = (at(x, y + 1) - at(x, y - 1)) * 2.5, l = Math.hypot(nx, ny, 1); return [128 + 127 * nx / l, 128 + 127 * ny / l, 128 + 127 / l]; }),
    rough: derive(set.map, (at, x, y) => { const v = 255 * Math.min(1, 0.6 + at(x, y) * 0.9); return [v, v, v]; }),   // dark patches read as damp
  });
  const c = cache.get(set);
  mat.bumpMap = null; mat.normalMap = c.normal; mat.roughnessMap = c.rough; mat.normalScale.set(strength, strength);
  mat.roughness = Math.min(1, mat.roughness * 1.12); return mat;
}
export function lightShaft(x, y, z, color) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { k: { value: 1 }, tint: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float h; varying vec3 n, v; void main(){ h = uv.y; n = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); v = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float k; uniform vec3 tint; varying float h; varying vec3 n, v; void main(){ float edge = pow(abs(dot(normalize(n), normalize(v))), 2.0); float near = smoothstep(1.0, 6.0, length(v)); gl_FragColor = vec4(tint, k * 0.085 * edge * near * h * h); }',
  });
  const m = new THREE.Mesh(new THREE.ConeGeometry(3.2, y, 28, 1, true), mat); m.position.set(x, y / 2, z); m.raycast = () => {}; return m;
}
