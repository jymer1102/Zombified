// The hand-made art (images/art/): ground and board textures, graffiti, blood and grime decals.
// Textures load in the background; a material that already holds one simply fills in when the picture arrives.
import * as THREE from 'three';

const BASE = 'images/art/', cache = new Map();

/** load (and cache) a texture from images/art/. o.srgb=false for normal maps, o.repeat for tiling surfaces */
export function artTex(path, o = {}) {
  const key = path + (o.srgb === false ? '#lin' : '') + (o.repeat ? '#r' : '');
  if (cache.has(key)) return cache.get(key);
  const t = new THREE.TextureLoader().load(BASE + path);
  t.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set(key, t); return t;
}

// the graffiti: aspect = width / height of the picture, width = how wide it is painted (metres), max = how many of it per level
export const GRAFFITI = [
  { id: 'run', aspect: 1.812, width: 2.6, max: 2 }, { id: 'theyre_here', aspect: 2.207, width: 3.0, max: 2 }, { id: 'dont_open', aspect: 1.332, width: 1.9, max: 2 },
  { id: 'skull', aspect: 0.831, width: 1.5, max: 2 }, { id: 'radiation', aspect: 0.976, width: 1.5, max: 2 }, { id: 'tally', aspect: 1.724, width: 2.0, max: 2 },
  { id: 'smiley', aspect: 1.012, width: 1.3, max: 1 }, { id: 'no_safe_zone', aspect: 2.0, width: 2.6, max: 2 }, { id: 'help_us', aspect: 1.796, width: 2.4, max: 2 },
  { id: 'zombified_tag', aspect: 2.821, width: 3.2, max: 1 },
];
export const JYMER = { id: 'jymer1102', aspect: 3.160 }, CLAUDE = { id: 'claude', aspect: 1.0 };

// decals that come with a normal map (the wet-looking blood)
const NORMALS = new Set(['blood_0', 'blood_1', 'blood_2', 'blood_3', 'blood_4', 'blood_wall_0', 'blood_wall_1', 'blood_wall_2', 'blood_pool']);
const DECAL_MATS = new Map();
/** time for the liquid look of puddles of blood (World.update sets it every frame) */
export const LIQUID = { value: 0 };
/** Makes a blood material look like a liquid: the surface slowly ripples (the picture and its normal map wobble) and the highlights shimmer, so a puddle is not a flat sticker. */
export function liquefy(mat, amount = 1) {
  if (mat.userData.liquid) return mat; mat.userData.liquid = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = LIQUID;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `vec2 wob = ${(0.0045 * amount).toFixed(4)} * vec2(sin(vMapUv.y * 31.0 + uTime * 1.6) + 0.5 * sin(vMapUv.y * 67.0 - uTime * 2.3), cos(vMapUv.x * 27.0 + uTime * 1.3) + 0.5 * cos(vMapUv.x * 59.0 + uTime * 2.1));
        vec4 sampledDiffuseColor = texture2D(map, vMapUv + wob); diffuseColor *= sampledDiffuseColor;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + ' + (0.05 * amount).toFixed(3) + ' * vec3(sin(vMapUv.x * 90.0 + uTime * 2.2), cos(vMapUv.y * 83.0 - uTime * 1.9), 0.0));');
  };
  mat.needsUpdate = true; return mat;
}
/** a decal material by key: 'g_<id>' = graffiti, anything else = a file in images/art/decals (without .png) */
export function decalMaterial(key) {
  if (DECAL_MATS.has(key)) return DECAL_MATS.get(key);
  const graf = key.startsWith('g_'), stem = graf ? 'graffiti_' + key.slice(2) : key, map = artTex((graf ? 'graffiti/' : 'decals/') + stem + '.webp');
  const blood = key.startsWith('blood_') && !key.startsWith('blood_hand') && !key.startsWith('blood_arc'), puddle = key.startsWith('puddle');
  const m = new THREE.MeshStandardMaterial({
    map, normalMap: NORMALS.has(key) ? artTex('decals/' + key + '_n.jpg', { srgb: false }) : null, normalScale: new THREE.Vector2(0.9, 0.9),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    roughness: puddle ? 0.04 : blood ? 0.2 : graf ? 0.6 : 0.8, metalness: puddle ? 0.15 : 0, color: 0xffffff,
  });
  if (blood && !key.startsWith('blood_wall') && !key.startsWith('blood_drip') && !key.startsWith('blood_smear')) liquefy(m); else if (key === 'blood_pool') liquefy(m, 1.4);
  DECAL_MATS.set(key, m); return m;
}
