// Costumes: what makes a runner LOOK like a runner and the Butcher like a butcher.
// A costume is a handful of extra meshes attached to the zombie's skeleton (built the first time that look is needed, then just shown / hidden) plus a few
// modifiers on the base body (bare arms, bigger muscles, different cloth colours).
// Bone frames (all in the zombie's local space, +z forward): torso pivot at the waist, head pivot at the neck, arm pivots at the shoulders,
// fore[] at the elbows (hand about 0.4 below), thigh[] at the hips, shin[] at the knees. On a forearm, local +z points UP while the arm is held out in front,
// so a weapon built along +z there stands upright in the hand and swings down and forward when the arm does.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const MATS = {}, GEOS = {};
const mat = (key, make) => MATS[key] || (MATS[key] = make());
const geo = (key, make) => GEOS[key] || (GEOS[key] = make());
const std = (color, rough = 0.85, metal = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...o });
const basic = (color) => new THREE.MeshBasicMaterial({ color });

function canvasTex(w, h, draw) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

/** add a mesh to a parent: (geometry, material, parent, x, y, z, rx, ry, rz) */
function add(g, m, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; parent.add(o); return o; }
const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, seg = 10, open = false) => geo(`c${rt},${rb},${h},${seg},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
const sph = (r, sx = 1, sy = 1, sz = 1, seg = 10) => geo(`s${r},${sx},${sy},${sz}`, () => { const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg - 3)); g.scale(sx, sy, sz); return g; });
const tor = (r, t, seg = 14) => geo(`t${r},${t},${seg}`, () => new THREE.TorusGeometry(r, t, 6, seg));

// ----------------------------------------------------------------------------------------------------------------------------------- the base body
/** put the body back to a plain walker before a look is applied (the zombie objects are pooled and reused as any kind) */
export function resetBody(z) {
  for (const m of z.shirtMeshes.slice(1, 3)) { m.visible = true; m.scale.set(1, 1, 1); }               // sleeves
  for (const m of z.armMeshes) m.scale.set(1, 1, 1); for (const m of z.foreMeshes) m.scale.set(1, 1, 1);
  for (const m of z.thighMeshes) m.scale.set(1, 1, 1); for (const m of z.shinMeshes) m.scale.set(1, 1, 1);
  z.shirtMeshes[0].scale.set(1, 1, 1); z.pantMeshes[0].scale.set(1, 1, 1);
  for (const m of z.shoeMeshes) m.material = z.S.boot;
  z.eyes.scale.set(1, 1, 1); z.torso.scale.set(1, 1, 1);
  for (const k of Object.keys(z.cos || {})) for (const o of z.cos[k].objs) o.visible = false;
}

// ----------------------------------------------------------------------------------------------------------------------------------- variants
const BUILD = {}, APPLY = {};

BUILD.runner = (z) => {
  const objs = [], P = [[0xff6a1a, 0x16161a, 0xffe14a], [0x25c8ff, 0x1b2460, 0xffffff], [0xff3d8a, 0x121214, 0x7dff3c]][Math.floor(Math.random() * 3)];
  const tank = std(P[0], 0.8), shorts = std(P[1], 0.7), stripe = std(P[2], 0.6);
  z.cos.runner.pal = { tank, shorts };
  // a headband and sweat bands, a race number pinned to the chest
  objs.push(add(tor(0.098, 0.011), std(0xd01a1a, 0.9), z.head, 0, 0.195, -0.012, Math.PI / 2, 0, 0));
  for (const f of z.fore) objs.push(add(cyl(0.05, 0.05, 0.05), std(0xf2f2f2, 0.9), f, 0, -0.26, 0));
  const bib = canvasTex(64, 48, (c, w, h) => { c.fillStyle = '#f4f4ee'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.fillText(String(10 + Math.floor(Math.random() * 89)), w / 2, 35); c.strokeStyle = '#c22'; c.lineWidth = 3; c.strokeRect(2, 2, w - 4, h - 4); });
  objs.push(add(geo('bib', () => new THREE.PlaneGeometry(0.17, 0.13)), bib ? new THREE.MeshStandardMaterial({ map: bib, roughness: 0.9, side: THREE.DoubleSide }) : std(0xf4f4ee), z.torso, 0, 0.33, 0.143, -0.08, 0, 0.05));
  // running shorts: short wide tubes over the top of each thigh, a side stripe
  for (let i = 0; i < 2; i++) {
    objs.push(add(cyl(0.118, 0.13, 0.25, 12, true), shorts, z.thigh[i], 0, -0.13, 0));
    objs.push(add(box(0.012, 0.22, 0.05), stripe, z.thigh[i], (i ? 1 : -1) * 0.124, -0.13, 0));
    objs.push(add(cyl(0.057, 0.06, 0.12, 10), std(0xf4f4f4, 0.95), z.shin[i], 0, -0.36, 0));   // ankle socks
  }
  return objs;
};
APPLY.runner = (z) => {
  const p = z.cos.runner.pal;
  z.shirtMeshes[1].visible = z.shirtMeshes[2].visible = false;            // tank top: bare arms
  for (const m of z.shirtMeshes) if (m !== z.shirtMeshes[1] && m !== z.shirtMeshes[2]) m.material = p.tank;
  z.pantMeshes[0].material = p.shorts;
  for (const m of [z.thighMeshes[0], z.thighMeshes[1], z.shinMeshes[0], z.shinMeshes[1]]) m.material = z.skin;     // bare legs
  const shoe = mat('runShoe', () => std(0xf4f4f0, 0.5)); for (const m of z.shoeMeshes) m.material = shoe;   // running shoes
};

/** the CRAWLER: eight limbs. Two arms and two legs are the normal ones (posed on all fours, see zextra.js); these are the other four, two on each side of the ribcage. */
BUILD.crawler = (z) => {
  const objs = [], c = z.cos.crawler, skin = z.skin, claw = mat('crawlClaw', () => std(0x2a2218, 0.55, 0.25)); c.limbs = [];
  for (const row of [0, 1]) for (const s of [-1, 1]) {
    const mount = new THREE.Group(); mount.position.set(0.2 * s, row ? 0.44 : 0.14, -0.02); z.torso.add(mount); objs.push(mount);
    const up = new THREE.Group(); mount.add(up); add(cyl(0.034, 0.027, 0.4, 8), skin, up, 0, -0.2, 0); add(sph(0.036, 1, 1, 1), skin, up, 0, -0.4, 0);
    const low = new THREE.Group(); low.position.set(0, -0.4, 0); up.add(low); add(cyl(0.027, 0.012, 0.46, 8), skin, low, 0, -0.23, 0); add(cyl(0.012, 0.0, 0.11, 6), claw, low, 0, -0.5, 0.015);
    c.limbs.push({ up, low, side: s, fwd: row ? 0.4 : -0.4 });
  }
  return objs;
};
APPLY.crawler = (z) => { const torn = mat('crawlRag', () => std(0x4a4640, 0.95)); for (const m of z.shirtMeshes) m.material = torn; };

/** the SEWER zombie: yellow hard hat with a dead head-lamp, an orange hi-vis vest gone brown, rubber waders, slime all over */
BUILD.sewer = (z) => {
  // THE SEWER ZOMBIE: a city sewer worker who drowned in the tunnels and has been rotting in the water for months. Bloated, waterlogged, grey-green; a cracked hard hat with a dead lamp
  // whose lens still glows a sick yellow; a torn, filthy hi-vis vest with ribs showing through; leeches all over, fungus on the shoulders, a pale eel hanging out of its mouth,
  // bone through the flesh of one forearm and one knee, rubber waders ripped open, plastic and rope tangled round its arms, slime dripping off everything.
  const objs = [], cap = (r, l) => geo(`cap${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 8));
  const hat = mat('sewHat2', () => std(0x9c8010, 0.55, 0.1)), crack = mat('sewCrack', () => basic(0x1a1408)), lensM = mat('sewLens', () => basic(0xd8ff70)), vest = mat('sewVest2', () => std(0x7f3f14, 0.95)), tape = mat('sewTape2', () => std(0x8d8f80, 0.6, 0.2)), dirt = mat('sewDirt', () => std(0x2a2a1c, 1)),
    slime = mat('sewSlime2', () => std(0x6f8f2a, 0.15, 0, { transparent: true, opacity: 0.8 })), bone = mat('sewBone', () => std(0xd8d0b0, 0.55)), rawM = mat('sewRaw', () => std(0x5c0d10, 0.35)), leech = mat('sewLeech', () => std(0x1d1418, 0.25, 0.2)), fungus = mat('sewFungus', () => std(0xc9b98a, 0.85)), fungus2 = mat('sewFungus2', () => std(0xb9692a, 0.8)),
    eel = mat('sewEel', () => std(0xb9b39c, 0.3)), glove = mat('sewGlove', () => std(0xcaa214, 0.4)), plastic = mat('sewPlastic', () => std(0x1c2024, 0.25, 0, { transparent: true, opacity: 0.8 })), rope = mat('sewRope', () => std(0x6a5a3a, 1)), waders = mat('sewWaders2', () => std(0x2e3b27, 0.3, 0.05)), vein = mat('sewVein', () => std(0x2f2438, 0.6)), teeth = mat('sewTeeth', () => std(0xcfc79c, 0.45)), iron = mat('sewIron', () => std(0x4a4a44, 0.4, 0.8));
  // --- the head: cracked hard hat, dead lamp, rotten face
  objs.push(add(sph(0.125, 1, 0.78, 1.1, 14), hat, z.head, 0.01, 0.2, -0.005, 0, 0, 0.08)); objs.push(add(cyl(0.14, 0.14, 0.012, 14), hat, z.head, 0.01, 0.168, 0.015, 0, 0, 0.08)); objs.push(add(box(0.2, 0.012, 0.1), hat, z.head, 0.01, 0.168, 0.13, 0.12, 0, 0.08)); objs.push(add(box(0.02, 0.012, 0.2), hat, z.head, 0, 0.3, 0.0));
  objs.push(add(box(0.01, 0.09, 0.003), crack, z.head, 0.05, 0.25, 0.1, 0.5, 0, 0.7)); objs.push(add(box(0.008, 0.07, 0.003), crack, z.head, -0.03, 0.27, 0.11, 0.4, 0, -0.4));   // cracks in the hat
  objs.push(add(cyl(0.03, 0.034, 0.035, 10), iron, z.head, 0, 0.225, 0.12, Math.PI / 2, 0, 0)); objs.push(add(cyl(0.024, 0.024, 0.01, 10), lensM, z.head, 0, 0.225, 0.14, Math.PI / 2, 0, 0));    // the lamp, its lens still glowing
  objs.push(add(sph(0.034, 1, 0.8, 0.6), bone, z.head, 0.085, 0.085, 0.07)); objs.push(add(box(0.05, 0.075, 0.012), rawM, z.head, 0.092, 0.07, 0.085, 0, 0.5, 0.15));   // the cheek is torn open: bone and raw flesh
  for (const [x, y, zz, r] of [[-0.085, 0.13, 0.04, 0.5], [0.07, 0.2, -0.06, 0.2], [0.05, 0.0, 0.075, 0.6], [-0.1, 0.06, 0.0, 0.3]]) objs.push(add(cap(0.012, 0.045), leech, z.head, x, y, zz, r, 0.4, 1.0));   // leeches
  for (let i = 0; i < 5; i++) objs.push(add(cap(0.014 - i * 0.0018, 0.05), eel, z.head, 0.0 + Math.sin(i) * 0.012, -0.03 - i * 0.055, 0.09 + i * 0.006, 0.1 * i, 0, 0.12 * Math.sin(i * 1.5)));   // a pale eel hangs out of its mouth
  for (let i = 0; i < 4; i++) objs.push(add(cyl(0.003, 0.012, 0.035, 5), teeth, z.head, -0.025 + i * 0.017, 0.014, 0.108, Math.PI, 0, 0));    // bared teeth
  // --- the torso: a bloated belly, the torn vest, ribs and raw flesh showing, fungus on the shoulders
  objs.push(add(sph(0.27, 1.12, 1.0, 0.95, 14), z.skin, z.torso, 0, 0.08, 0.09));    // the bloated belly
  objs.push(add(box(0.46, 0.34, 0.31), vest, z.torso, 0, 0.4, 0.0)); objs.push(add(box(0.47, 0.03, 0.315), tape, z.torso, 0, 0.32, 0)); objs.push(add(box(0.47, 0.03, 0.315), tape, z.torso, 0, 0.5, 0));
  objs.push(add(box(0.2, 0.2, 0.012), rawM, z.torso, 0.1, 0.4, 0.158)); for (let i = 0; i < 4; i++) objs.push(add(cap(0.012, 0.15), bone, z.torso, 0.1, 0.33 + i * 0.045, 0.168, 0, 0, Math.PI / 2 + 0.15 * (i - 1.5)));   // a hole in the vest, the ribs and the raw meat behind it
  for (const s of [-1, 1]) { objs.push(add(box(0.05, 0.3, 0.315), tape, z.torso, 0.12 * s, 0.5, 0, 0.1, 0, 0)); objs.push(add(sph(0.05, 1, 0.55, 1), slime, z.torso, 0.18 * s, 0.57, 0.02)); }
  for (let i = 0; i < 3; i++) objs.push(add(box(0.07, 0.2 + i * 0.05, 0.01), vest, z.torso, -0.12 + i * 0.1, 0.18, 0.175 + i * 0.004, 0.12, 0, 0.15 * (i - 1)));   // shreds of the vest hanging over the belly
  objs.push(add(cyl(0.05, 0.06, 0.06, 8), fungus, z.torso, -0.2, 0.62, -0.02)); objs.push(add(sph(0.05, 1, 0.5, 1), fungus, z.torso, -0.2, 0.66, -0.02)); objs.push(add(sph(0.035, 1, 0.5, 1), fungus2, z.torso, -0.24, 0.64, 0.04)); objs.push(add(sph(0.04, 1, 0.5, 1), fungus, z.torso, 0.22, 0.6, -0.05));   // mushrooms growing out of the shoulders
  for (const [x, y, zz, r] of [[0.0, 0.12, 0.24, 0.3], [-0.16, 0.25, 0.2, 1.0], [0.12, 0.03, 0.26, 0.5], [0.22, 0.2, 0.0, 0.2], [-0.2, 0.1, 0.1, 1.2]]) objs.push(add(cap(0.014, 0.06), leech, z.torso, x, y, zz, r, 0.3, 0.8));   // more leeches
  objs.push(add(tor(0.075, 0.016, 10), dirt, z.torso, 0, 0.65, 0.0, Math.PI / 2, 0, 0)); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; objs.push(add(cyl(0.006, 0.008, 0.07, 5), dirt, z.torso, Math.cos(a) * 0.07, 0.6, Math.sin(a) * 0.07 + 0.03)); }   // a hose / cable wound round its neck
  objs.push(add(box(0.02, 0.2, 0.012), iron, z.pelvis, 0.22, -0.05, 0.1, 0, 0, -0.1)); objs.push(add(sph(0.03, 1.4, 0.8, 0.8), iron, z.pelvis, 0.23, 0.07, 0.1));   // a pipe wrench in its belt
  // --- arms: yellow rubber gloves, a forearm stripped to the bone, tangled in rope and plastic
  for (const s of [-1, 1]) {
    const f = z.fore[s < 0 ? 0 : 1], a = z.arm[s < 0 ? 0 : 1];
    objs.push(add(cyl(0.062, 0.07, 0.1, 10), glove, f, 0, -0.3, 0)); objs.push(add(cyl(0.07, 0.07, 0.02, 10), glove, f, 0, -0.25, 0));
    objs.push(add(sph(0.05, 1, 0.5, 1), slime, a, 0.05 * s, -0.2, 0.04)); objs.push(add(sph(0.03, 1, 1.8, 1), slime, f, 0.04 * s, -0.12, 0.05));
    for (let i = 0; i < 3; i++) objs.push(add(tor(0.058, 0.006, 8), rope, f, 0, -0.08 - i * 0.05, 0, Math.PI / 2, 0, 0));
  }
  const fR = z.fore[1]; objs.push(add(box(0.07, 0.17, 0.012), rawM, fR, 0.0, -0.14, 0.06)); objs.push(add(cap(0.014, 0.14), bone, fR, 0.0, -0.14, 0.07)); objs.push(add(sph(0.016), bone, fR, 0.0, -0.06, 0.07)); objs.push(add(sph(0.016), bone, fR, 0.0, -0.22, 0.07));   // bone through the right forearm
  objs.push(add(box(0.1, 0.2, 0.02), plastic, z.arm[0], -0.02, -0.18, 0.05, 0.1, 0, 0.1)); objs.push(add(box(0.06, 0.3, 0.015), plastic, z.fore[0], 0.03, -0.12, 0.05, 0, 0, -0.2));   // a torn black bin bag round the left arm
  // --- legs: ripped waders, a bone through the knee
  for (const s of [-1, 1]) {
    const t = z.thigh[s < 0 ? 0 : 1], sh = z.shin[s < 0 ? 0 : 1];
    objs.push(add(cyl(0.098, 0.105, 0.34, 10), waders, t, 0, -0.2, 0)); objs.push(add(cyl(0.085, 0.1, 0.4, 10), waders, sh, 0, -0.22, 0)); objs.push(add(sph(0.1, 1, 0.7, 1), waders, sh, 0, -0.02, 0.01));
    objs.push(add(box(0.06, 0.1, 0.01), dirt, sh, 0.04 * s, -0.3, 0.09, 0, 0, 0.2 * s)); for (let i = 0; i < 2; i++) objs.push(add(sph(0.03, 1, 0.5, 1), slime, sh, 0.05 * s, -0.35 + i * 0.1, 0.07));
  }
  const kn = z.shin[0]; objs.push(add(box(0.085, 0.14, 0.012), rawM, kn, 0.0, -0.04, 0.1)); objs.push(add(cap(0.018, 0.1), bone, kn, 0.0, -0.04, 0.108, 0, 0, 0.2)); objs.push(add(sph(0.026), bone, kn, 0.0, 0.03, 0.108));    // the left knee: waders torn open, bone showing
  return objs;
};
APPLY.sewer = (z) => { const dirt = mat('sewShirt2', () => std(0x4a4636, 0.95)); for (const m of z.shirtMeshes) m.material = dirt; const wd = mat('sewWaders2', () => std(0x2e3b27, 0.3, 0.05)); for (const m of [...z.thighMeshes, ...z.shinMeshes, ...z.pantMeshes]) m.material = wd; };

/** the riot shield: a curved clear polycarbonate panel in a black frame, with a grip on the back that the zombie's left hand is on (see extraPose in zextra.js). Built once, by the Zombie constructor. */
export function makeRiotShield(torso) {
  const grp = new THREE.Group(), R = 0.62, A = 0.55, glass = mat('riotPane', () => std(0xa9c9da, 0.08, 0.1, { transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })), black = mat('riotFrame', () => std(0x121416, 0.5, 0.2, { side: THREE.DoubleSide })), scratch = mat('riotScratch', () => basic(0xdfeaf0));
  const arc = (h, r, thick = false) => { const g = new THREE.CylinderGeometry(r, r, h, 18, 1, true, -A, 2 * A); g.translate(0, 0, -R); return g; };
  const pane = new THREE.Mesh(arc(0.9, R), glass); pane.castShadow = false; grp.add(pane);
  for (const y of [-0.46, 0.46]) { const rail = new THREE.Mesh(arc(0.085, R + 0.014), black); rail.position.y = y; rail.castShadow = true; grp.add(rail); const lip = new THREE.Mesh(arc(0.02, R + 0.03), black); lip.position.y = y + (y > 0 ? -0.045 : 0.045); grp.add(lip); }
  for (const s of [-1, 1]) { const edge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.0, 0.045), black); edge.position.set(s * R * Math.sin(A), 0, R * Math.cos(A) - R); edge.rotation.y = -s * A; edge.castShadow = true; grp.add(edge); }
  const mid = new THREE.Mesh(arc(0.03, R + 0.012), black); mid.position.y = 0.05; grp.add(mid);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.15, 8), black); grip.position.set(0, -0.02, -0.075); grp.add(grip);
  for (const y of [-0.1, 0.06]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.075), black); br.position.set(0, y, -0.035); grp.add(br); }
  for (const [x, y, w, r] of [[-0.14, 0.18, 0.2, 0.5], [0.1, 0.12, 0.14, -0.7], [0.0, -0.22, 0.24, 0.2], [0.17, -0.12, 0.12, 1.1]]) { const sc = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, 0.002), scratch); sc.position.set(x, y, 0.004 + (R - Math.sqrt(R * R - x * x)) * -1 + 0.0); sc.position.z = -(R - Math.sqrt(R * R - x * x)) + 0.006; sc.rotation.z = r; grp.add(sc); }
  grp.position.set(-0.1, 0.3, 0.66); torso.add(grp); grp.visible = false; return grp;
}
BUILD.brute = (z) => {
  const objs = [], sk = z.skin;
  for (const s of [-1, 1]) {
    objs.push(add(sph(0.1, 1, 1.15, 1), sk, z.arm[s < 0 ? 0 : 1], 0, -0.04, 0));                      // delts
    objs.push(add(sph(0.1, 1.2, 0.7, 1), sk, z.torso, 0.13 * s, 0.575, -0.015));                      // traps
  }
  const torn = std(0x6c6a68, 0.95);
  for (let i = 0; i < 3; i++) { const st = add(box(0.05, 0.2 + i * 0.05, 0.012), torn, z.torso, -0.1 + i * 0.1, 0.12, 0.15, 0.2 + i * 0.1, 0, (i - 1) * 0.15); objs.push(st); }
  return objs;
};
APPLY.brute = (z) => {
  z.shirtMeshes[1].visible = z.shirtMeshes[2].visible = false;        // torn tank top: no sleeves
  for (const m of z.armMeshes) m.scale.set(1.5, 1, 1.5); for (const m of z.foreMeshes) m.scale.set(1.35, 1, 1.35);
  for (const m of z.thighMeshes) m.scale.set(1.2, 1, 1.2);
  z.shirtMeshes[0].scale.set(1.14, 1, 1.2);
  for (const st of z.strips) st.visible = true;
};

BUILD.bomber = (z) => {
  const objs = [], red = std(0xb31414, 0.7), paper = std(0xc9a46a, 0.9), tape = std(0x101010, 0.8), strap = std(0x4a3320, 0.9), copper = std(0xc8782a, 0.5, 0.8);
  const fuseTips = []; z.cos.bomber.tips = fuseTips; const tipMat = basic(0xffc040); z.cos.bomber.tipMat = tipMat;
  const bundle = (zc, dir) => {
    const g = new THREE.Group(); g.position.set(0, 0, zc); z.torso.add(g); objs.push(g);
    for (let i = 0; i < 5; i++) { add(cyl(0.021, 0.021, 0.22, 8), i % 2 ? red : paper, g, -0.09 + i * 0.045, 0.37, 0); }
    for (let i = 0; i < 4; i++) { add(cyl(0.021, 0.021, 0.22, 8), i % 2 ? paper : red, g, -0.067 + i * 0.045, 0.37, dir * 0.036); }
    for (const y of [0.29, 0.45]) add(box(0.25, 0.03, 0.1), tape, g, 0, y, dir * 0.016);
    // a fuse curling up from the middle stick, glowing at the tip
    const fz = add(cyl(0.004, 0.004, 0.13, 5), std(0x2a2a22, 0.9), g, 0, 0.545, 0, 0, 0, 0.25 * dir);
    const tip = add(sph(0.014), tipMat, g, 0.03, 0.605, 0); fuseTips.push(tip);
    return g;
  };
  bundle(0.15, 1); bundle(-0.15, -1);
  // bandolier straps crossing over the shoulders, and the wiring
  for (const s of [-1, 1]) { objs.push(add(box(0.045, 0.62, 0.016), strap, z.torso, 0.0, 0.3, 0.165, 0, 0, s * 0.72)); objs.push(add(box(0.045, 0.62, 0.016), strap, z.torso, 0.0, 0.3, -0.165, 0, 0, -s * 0.72)); }
  const det = add(box(0.1, 0.07, 0.03), std(0x1a1d22, 0.5, 0.4), z.torso, 0, 0.19, 0.215); objs.push(det);
  const led = add(sph(0.011), basic(0xff1a1a), z.torso, 0.03, 0.2, 0.235); objs.push(led); z.cos.bomber.led = led;
  for (const [x, c] of [[-0.05, 0xd8c020], [0.0, 0x2060d0], [0.05, 0xd02020]]) objs.push(add(cyl(0.004, 0.004, 0.14, 4), std(c, 0.6), z.torso, x, 0.265, 0.2, 0, 0, (x * 4)));
  for (const s of [-1, 1]) objs.push(add(cyl(0.004, 0.004, 0.46, 4), std(0xd8c020, 0.6), z.torso, 0.205 * s, 0.34, 0, 0, 0, 0));   // a wire round the side to the back
  objs.push(add(tor(0.2, 0.012, 16), copper, z.torso, 0, 0.12, 0, Math.PI / 2, 0, 0));    // a copper-wired belt
  return objs;
};
APPLY.bomber = (z) => { z.torso.scale.set(1, 1, 1); };

BUILD.leaper = (z) => {
  const objs = [], pad = std(0x1a1a1c, 0.6, 0.2), wrap = std(0xd9d2bc, 0.95);
  for (let i = 0; i < 2; i++) {
    objs.push(add(box(0.14, 0.14, 0.07), pad, z.shin[i], 0, -0.02, 0.075));      // knee pads
    objs.push(add(box(0.115, 0.1, 0.1), pad, z.fore[i], 0, -0.03, -0.055));       // elbow pads
    objs.push(add(cyl(0.056, 0.056, 0.09, 10), wrap, z.fore[i], 0, -0.24, 0));    // wrapped wrists
    objs.push(add(cyl(0.062, 0.058, 0.1, 10), wrap, z.shin[i], 0, -0.33, 0));     // taped ankles
  }
  return objs;
};
APPLY.leaper = (z) => { for (const m of z.armMeshes) m.scale.set(1, 1.1, 1); for (const m of z.thighMeshes) m.scale.set(1, 1.08, 1); for (const m of z.shinMeshes) m.scale.set(1, 1.08, 1); };

BUILD.howler = (z) => {
  const objs = [], gown = std(0xa9bccb, 0.95, 0, { side: THREE.DoubleSide }), sac = std(0xc9a0a0, 0.55);
  z.cos.howler.gown = gown;
  const skirt = add(cyl(0.215, 0.29, 0.62, 14, true), gown, z.pelvis, 0, -0.3, 0); objs.push(skirt);
  objs.push(add(sph(0.085, 1.25, 1.4, 1.05), sac, z.head, 0, -0.04, 0.075));      // the swollen throat
  for (let i = 0; i < 3; i++) objs.push(add(cyl(0.003, 0.003, 0.1, 4), std(0x7a2a3a, 0.7), z.head, -0.03 + i * 0.03, -0.035, 0.145, 0.1, 0, 0));   // veins
  return objs;
};
APPLY.howler = (z) => { z.jaw.position.y = -0.085; z.eyes.scale.set(1.25, 1.25, 1.25); z.shirtMeshes[0].material = z.cos.howler.gown; };

BUILD.spitter = (z) => {
  const objs = [], hz = std(0xc9b21a, 0.85), acid = new THREE.MeshStandardMaterial({ color: 0x7dff3c, emissive: 0x3fb010, emissiveIntensity: 1.2, roughness: 0.3, transparent: true, opacity: 0.85 });
  z.cos.spitter.hz = hz;
  for (const s of [-1, 1]) objs.push(add(sph(0.052, 1, 1.4, 1), acid, z.head, 0.075 * s, -0.025, 0.06));          // acid sacs in the neck
  objs.push(add(cyl(0.012, 0.007, 0.17, 6), acid, z.head, 0, -0.07, 0.1));                                          // a string of acid drool
  objs.push(add(sph(0.016), acid, z.head, 0, -0.165, 0.1));
  objs.push(add(tor(0.105, 0.03, 14), hz, z.torso, 0, 0.58, 0, Math.PI / 2, 0, 0));                                 // collar of a hood hanging down
  objs.push(add(cyl(0.05, 0.05, 0.07, 10), std(0x303338, 0.6), z.torso, 0.05, 0.47, 0.13, Math.PI / 2, 0, 0));      // respirator on the chest
  objs.push(add(box(0.12, 0.07, 0.05), std(0x44484f, 0.7), z.torso, -0.02, 0.47, 0.14));
  return objs;
};
APPLY.spitter = (z) => { const hz = z.cos.spitter.hz; for (const m of z.shirtMeshes) m.material = hz; for (const m of z.pantMeshes) m.material = hz; for (const m of z.shoeMeshes) m.material = mat('rubberBoot', () => std(0x1f1f1c, 0.6)); };

// ----------------------------------------------------------------------------------------------------------------------------------- bosses
function apronTex() {
  return canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = '#e9e4d6'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(150,130,90,${Math.random() * 0.06})`; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 24, 0, TAU); c.fill(); }
    const g = c.createLinearGradient(0, h * 0.5, 0, h); g.addColorStop(0, 'rgba(120,20,15,0)'); g.addColorStop(1, 'rgba(90,10,10,0.55)'); c.fillStyle = g; c.fillRect(0, h * 0.4, w, h * 0.6);   // soaked at the bottom
    for (let i = 0; i < 90; i++) { const x = Math.random() * w, y = h * (0.15 + Math.random() * 0.85), r = 2 + Math.random() * 14; c.fillStyle = `rgba(${110 + Math.random() * 60},8,10,${0.55 + Math.random() * 0.4})`; c.beginPath(); c.ellipse(x, y, r, r * (0.7 + Math.random() * 0.5), Math.random() * 3, 0, TAU); c.fill(); if (Math.random() < 0.35) { c.fillRect(x - 1.5, y, 3, 12 + Math.random() * 50); } }   // splatters and runs
    c.strokeStyle = 'rgba(70,6,6,0.5)'; c.lineWidth = 6; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(Math.random() * w, h * 0.5); c.lineTo(Math.random() * w, h); c.stroke(); }   // wiped hands
  });
}

BUILD.butcher = (z) => {
  const objs = [], white = std(0xe4dfd0, 0.95), steel = std(0x9ca2aa, 0.25, 0.95), blood = std(0x5a0606, 0.3, 0.1), wood = std(0x3a2616, 0.8);
  // the apron: curved round the body, flaring below the waist, soaked in blood
  const tex = apronTex(), apGeo = geo('apron', () => { const g = new THREE.PlaneGeometry(0.52, 1.0, 8, 10); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.152 - 1.7 * x * x + Math.max(0, 0.2 - (y + 0.5)) * 0.0 + Math.max(0, -y) * 0.13); } g.computeVertexNormals(); return g; });
  objs.push(add(apGeo, tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide }) : std(0xd8d0c0, 0.95, 0, { side: THREE.DoubleSide }), z.torso, 0, -0.0, 0.0));
  objs[0].position.y = 0.02; objs[0].scale.set(1, 1.0, 1);
  objs.push(add(tor(0.085, 0.014), std(0x8a7350, 0.9), z.torso, 0, 0.6, 0.0, Math.PI / 2, 0, 0));                 // neck loop
  objs.push(add(box(0.44, 0.05, 0.31), std(0x7a6a4a, 0.9), z.torso, 0, 0.04, 0.0));                              // apron strings round the waist
  for (const s of [-1, 1]) objs.push(add(box(0.03, 0.3, 0.012), white, z.torso, 0.1 * s, -0.06, -0.15, 0.2, 0, s * 0.15));   // ties hanging at the back
  // butcher's hat, white rubber boots, a meat hook on the belt
  objs.push(add(cyl(0.108, 0.118, 0.13, 14), white, z.head, 0, 0.275, -0.005)); objs.push(add(cyl(0.12, 0.12, 0.02, 14), white, z.head, 0, 0.215, -0.005));
  objs.push(add(sph(0.016, 1, 1, 1), blood, z.head, 0.06, 0.28, 0.1));
  for (let i = 0; i < 2; i++) objs.push(add(cyl(0.075, 0.085, 0.36, 10), std(0xdcdcd2, 0.45), z.shin[i], 0, -0.22, 0));
  objs.push(add(tor(0.035, 0.007, 10), steel, z.torso, 0.2, 0.02, 0.06, 0, Math.PI / 2, 0)); objs.push(add(cyl(0.006, 0.006, 0.17, 5), steel, z.torso, 0.2, -0.08, 0.06));
  // THE CLEAVER, upright in the right hand: heavy rectangular blade, a hole near the spine, an edge dark with blood
  const cl = new THREE.Group(); z.fore[1].add(cl); objs.push(cl); z.cos.butcher.cleaver = cl;   // (bossfx.js copies this one when he throws it, and hides it while it is in the air)
  add(box(0.036, 0.036, 0.17), wood, cl, 0, -0.36, 0.0);
  add(box(0.04, 0.04, 0.014), steel, cl, 0, -0.36, 0.088); add(box(0.04, 0.04, 0.014), steel, cl, 0, -0.36, -0.088);
  add(box(0.012, 0.19, 0.34), steel, cl, 0, -0.37, 0.265);
  add(box(0.014, 0.012, 0.34), std(0xe6eaee, 0.15, 1), cl, 0, -0.465, 0.265);                                   // the honed edge
  add(cyl(0.022, 0.022, 0.016, 10), std(0x15161a, 0.9), cl, 0, -0.31, 0.38, 0, 0, Math.PI / 2);                    // the hole
  add(box(0.0135, 0.075, 0.24), blood, cl, 0, -0.43, 0.27); add(box(0.0135, 0.1, 0.07), blood, cl, 0, -0.4, 0.4);   // blood on the edge and the tip
  add(box(0.0135, 0.03, 0.12), blood, cl, 0, -0.33, 0.16);
  const drip = add(cyl(0.005, 0.005, 0.08, 4), blood, cl, 0, -0.52, 0.34); drip.visible = true;
  return objs;
};
APPLY.butcher = (z) => {
  const tee = mat('butcherTee', () => std(0xe0dccf, 0.95)); z.shirtMeshes[0].material = tee; for (const m of z.strips) m.material = tee;
  z.shirtMeshes[1].material = z.shirtMeshes[2].material = tee; z.shirtMeshes[1].scale.set(1, 0.6, 1); z.shirtMeshes[2].scale.set(1, 0.6, 1);   // rolled-up short sleeves
  const pants = mat('butcherPants', () => std(0x2b2a2a, 0.9)); for (const m of z.pantMeshes) m.material = pants;
  for (const m of z.armMeshes) m.scale.set(1.18, 1, 1.18); for (const m of z.foreMeshes) m.scale.set(1.12, 1, 1.12);
  const boot = mat('butcherShoe', () => std(0xdcdcd2, 0.45)); for (const m of z.shoeMeshes) m.material = boot;
  z.spikes.visible = false; z.ribs.visible = false; z.hair.visible = false;
};

BUILD.warden = (z) => {
  const objs = [], navy = std(0x1b2433, 0.7), gold = std(0xc9a13a, 0.3, 0.9), black = std(0x101012, 0.6, 0.2), steel = std(0xb8bec6, 0.3, 0.9);
  // peaked guard cap with a badge
  objs.push(add(cyl(0.13, 0.125, 0.075, 14), navy, z.head, 0, 0.245, 0.005)); objs.push(add(cyl(0.118, 0.135, 0.06, 14), navy, z.head, 0, 0.29, 0.0)); objs.push(add(cyl(0.135, 0.135, 0.018, 14), black, z.head, 0, 0.222, 0.005));
  objs.push(add(box(0.21, 0.01, 0.1), black, z.head, 0, 0.222, 0.135, 0.2, 0, 0)); objs.push(add(cyl(0.02, 0.02, 0.01, 5), gold, z.head, 0, 0.275, 0.128, Math.PI / 2, 0, 0));
  // badge, epaulettes, belt and the ring of keys
  objs.push(add(cyl(0.036, 0.036, 0.01, 5), gold, z.torso, 0.11, 0.43, 0.147, Math.PI / 2, 0, 0.3));
  for (const s of [-1, 1]) { objs.push(add(box(0.11, 0.015, 0.075), gold, z.torso, 0.25 * s, 0.57, 0)); objs.push(add(box(0.11, 0.012, 0.07), navy, z.torso, 0.25 * s, 0.56, 0)); }
  objs.push(add(box(0.47, 0.055, 0.3), black, z.torso, 0, 0.02, 0)); objs.push(add(box(0.06, 0.05, 0.012), gold, z.torso, 0, 0.02, 0.155));
  objs.push(add(tor(0.052, 0.008, 12), steel, z.torso, 0.19, -0.04, 0.1, 0.3, 0.6, 0));
  for (let i = 0; i < 5; i++) { const a = i * 1.2; objs.push(add(box(0.014, 0.075, 0.006), i % 2 ? gold : steel, z.torso, 0.19 + Math.cos(a) * 0.03, -0.1, 0.1 + Math.sin(a) * 0.03, 0, a, 0)); }
  // a shackle chain slung across the chest
  for (let i = 0; i < 9; i++) { const t = i / 8; objs.push(add(tor(0.026, 0.0065, 8), steel, z.torso, -0.2 + t * 0.4, 0.55 - t * 0.4, 0.15 - 0.018 * Math.sin(t * Math.PI), 0, i % 2 ? 0 : Math.PI / 2, 0.8)); }
  // a classic police baton, the straight nightstick: turned black hardwood, a slim grip with a flared collar and a round knob at the butt, a thick rounded shaft, a leather wrist strap
  const bt = new THREE.Group(); z.fore[1].add(bt); objs.push(bt);
  const prof = [[0.0, 0], [0.022, 0.004], [0.03, 0.018], [0.031, 0.034], [0.022, 0.05], [0.017, 0.07], [0.017, 0.15], [0.02, 0.18], [0.026, 0.205], [0.03, 0.235], [0.031, 0.4], [0.032, 0.52], [0.03, 0.58], [0.022, 0.61], [0.01, 0.625], [0, 0.63]];
  const nstick = geo('nightstick', () => { const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14); g.rotateX(Math.PI / 2); g.translate(0, 0, -0.1); return g; });
  const lacquer = mat('nightstickMat', () => std(0x17120f, 0.28, 0.15)); add(nstick, lacquer, bt, 0, -0.36, 0, 0, 0, 0);
  const leather = mat('batonStrap', () => std(0x3a2414, 0.85));
  add(tor(0.03, 0.006, 10), leather, bt, 0, -0.36, -0.02, 0, 0, 0); add(tor(0.034, 0.006, 10), steel, bt, 0, -0.36, 0.1, 0, 0, 0);   // wrist strap loop and a ferrule ring
  add(cyl(0.004, 0.004, 0.16, 5), leather, bt, 0.0, -0.37, -0.1, 0.3, 0, 0);   // the strap hanging from the butt
  return objs;
};
APPLY.warden = (z) => {
  const u = mat('wardenShirt', () => std(0x4b5b6e, 0.8)); for (const m of z.shirtMeshes) m.material = u;
  const p = mat('wardenPants', () => std(0x1d2430, 0.8)); for (const m of z.pantMeshes) m.material = p;
  const b = mat('wardenBoot', () => std(0x0e0e10, 0.5)); for (const m of z.shoeMeshes) m.material = b;
  for (const m of z.armMeshes) m.scale.set(1.12, 1, 1.12); z.spikes.visible = false; z.ribs.visible = false; z.hair.visible = false;
};

BUILD.gravedigger = (z) => {
  const objs = [], hat = std(0x1d1814, 0.95), brown = std(0x3a2d20, 0.95), steel = std(0x77726a, 0.5, 0.7), wood = std(0x6a4a2a, 0.85), dirt = std(0x4a3626, 1);
  // wide-brimmed slouch hat that shadows the eyes
  objs.push(add(cyl(0.1, 0.112, 0.12, 12), hat, z.head, 0, 0.26, 0)); objs.push(add(cyl(0.245, 0.245, 0.014, 18), hat, z.head, 0, 0.21, 0)); objs.push(add(cyl(0.115, 0.115, 0.03, 12), std(0x4a3a24, 0.9), z.head, 0, 0.225, 0));
  // suspenders and a rope over the shoulder
  for (const s of [-1, 1]) objs.push(add(box(0.03, 0.62, 0.012), std(0x151210, 0.9), z.torso, 0.085 * s, 0.3, 0.122));
  objs.push(add(tor(0.23, 0.02, 16), std(0x9a8456, 0.95), z.torso, 0, 0.36, 0, 0.5, 0, 0.7));
  // a lantern on the belt
  objs.push(add(cyl(0.04, 0.04, 0.1, 8), basic(0xffb040), z.torso, -0.2, -0.06, 0.1)); objs.push(add(tor(0.04, 0.006, 8), steel, z.torso, -0.2, 0.0, 0.1, 0, 0, 0)); objs.push(add(cyl(0.045, 0.045, 0.012, 8), std(0x222222, 0.6, 0.6), z.torso, -0.2, -0.115, 0.1));
  // THE SHOVEL: a proper grave-digger's spade. Built along +z with the middle of the shaft at the origin, so the hand holds it halfway up the shaft; the group is
  // then tilted so the blade end leads forward and the long back end swings clear of his arm. Ash shaft, D-grip, steel ferrule, a dished blade with a turned
  // step for the boot, rust and clumps of grave dirt.
  const sv = new THREE.Group(); sv.position.set(0, -0.37, 0); sv.rotation.x = 1.08; z.fore[1].add(sv); objs.push(sv);
  const ash = std(0x8a6a42, 0.8), steelW = std(0x5f5c57, 0.45, 0.85), rust = std(0x6a3a1c, 0.95, 0.3), edgeM = std(0xb9bcc0, 0.25, 1);
  add(cyl(0.0185, 0.0215, 1.02, 10), ash, sv, 0, 0, 0.01, Math.PI / 2, 0, 0);                                    // shaft (thicker at the blade end)
  add(box(0.155, 0.03, 0.032), ash, sv, 0, 0, -0.56); for (const sx of [-1, 1]) add(box(0.026, 0.03, 0.085), ash, sv, 0.066 * sx, 0, -0.518);   // the D-grip
  add(cyl(0.0225, 0.03, 0.14, 10), steelW, sv, 0, 0, 0.575, Math.PI / 2, 0, 0); for (const sx of [-1, 1]) add(sph(0.007), edgeM, sv, 0.026 * sx, 0, 0.56);   // ferrule + rivets
  const spade = geo('spade', () => {
    const sh = new THREE.Shape(); sh.moveTo(-0.1, 0); sh.lineTo(0.1, 0); sh.lineTo(0.094, 0.12); sh.quadraticCurveTo(0.088, 0.27, 0, 0.35); sh.quadraticCurveTo(-0.088, 0.27, -0.094, 0.12); sh.lineTo(-0.1, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false }); g.translate(0, 0, -0.004); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.62); return g;   // shape y -> +z, thickness -> y
  });
  add(spade, steelW, sv, 0, 0, 0);
  add(box(0.2, 0.013, 0.03), steelW, sv, 0, 0.006, 0.634);                  // the turned-over step you put your boot on
  add(box(0.03, 0.01, 0.2), steelW, sv, 0, 0.006, 0.74);                     // the centre rib
  add(box(0.012, 0.004, 0.085), edgeM, sv, 0, 0.0, 0.962);                   // worn, sharp tip
  for (const [px, pz, w, l] of [[-0.05, 0.7, 0.06, 0.09], [0.06, 0.82, 0.05, 0.07], [-0.02, 0.9, 0.05, 0.05]]) add(box(w, 0.003, l), rust, sv, px, -0.005, pz);   // rust patches
  add(sph(0.05, 1.5, 0.4, 1.1), dirt, sv, 0.025, 0.012, 0.74); add(sph(0.035, 1.2, 0.35, 1), dirt, sv, -0.05, 0.012, 0.86); add(sph(0.022, 1, 0.5, 1), dirt, sv, 0.04, 0.0, 0.93);   // grave dirt caked on
  return objs;
};
APPLY.gravedigger = (z) => {
  const shirt = mat('gdShirt', () => std(0x4a3b2a, 0.95)); for (const m of z.shirtMeshes) m.material = shirt;
  const pants = mat('gdPants', () => std(0x2c251d, 0.95)); for (const m of z.pantMeshes) m.material = pants;
  const mud = mat('gdBoot', () => std(0x2a1f16, 1)); for (const m of z.shoeMeshes) m.material = mud;
  for (const m of z.armMeshes) m.scale.set(1.15, 1, 1.15); z.spikes.visible = false; z.hair.visible = false;
};

BUILD.reaper = (z) => {
  const objs = [], black = std(0x0b0b0f, 0.95, 0, { side: THREE.DoubleSide }), edge = std(0x1c2230, 0.9, 0, { side: THREE.DoubleSide }), steel = std(0xa9b3be, 0.2, 1), bone = std(0xcfc6a8, 0.6), shaft = std(0x2a2118, 0.8);
  // hood: an open dome with the face showing; a long ragged robe that hides the legs; wide bell sleeves
  const hood = geo('hood', () => { const g = new THREE.SphereGeometry(0.2, 16, 12, Math.PI / 2 + 0.75, TAU - 1.5, 0, Math.PI * 0.72); g.scale(1, 1.2, 1.15); return g; });
  objs.push(add(hood, black, z.head, 0, 0.13, -0.03));
  const robe = geo('robe', () => { const g = new THREE.CylinderGeometry(0.28, 0.52, 1.5, 18, 6, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -0.72) p.setY(i, y - Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.18); } g.computeVertexNormals(); return g; });
  objs.push(add(robe, black, z.torso, 0, -0.1, -0.01));
  objs.push(add(tor(0.285, 0.05, 18), edge, z.torso, 0, 0.62, 0, Math.PI / 2, 0, 0));
  for (let i = 0; i < 2; i++) {
    objs.push(add(cyl(0.075, 0.17, 0.42, 12, true), black, z.arm[i], 0, -0.2, 0)); objs.push(add(cyl(0.12, 0.2, 0.4, 12, true), black, z.fore[i], 0, -0.16, 0));
    objs.push(add(sph(0.17, 1.1, 0.7, 1.1), black, z.arm[i], 0, 0.03, 0));
  }
  // THE SCYTHE: a tall dark snath held upright, and the long curved blade at the top
  const sc = new THREE.Group(); z.fore[1].add(sc); objs.push(sc);
  add(cyl(0.021, 0.024, 2.1, 8), shaft, sc, 0, -0.36, 0.5, Math.PI / 2, 0, 0); add(box(0.04, 0.12, 0.04), shaft, sc, 0, -0.36, 0.55);
  const blade = geo('scytheBlade', () => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0.04); sh.quadraticCurveTo(0.42, 0.2, 0.9, -0.22); sh.quadraticCurveTo(0.45, 0.02, 0, -0.06); sh.lineTo(0, 0.04);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false }); g.translate(0, 0, -0.007);
    // shape x -> forward (-y of the forearm), shape y -> along the snath (+z), thickness -> x
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0))); return g;
  });
  add(blade, steel, sc, 0, -0.36, 1.52); add(box(0.03, 0.05, 0.1), shaft, sc, 0, -0.36, 1.5);
  return objs;
};
APPLY.reaper = (z) => {
  const robe = mat('reaperShirt', () => std(0x0b0b0f, 0.95)); for (const m of z.shirtMeshes) m.material = robe; for (const m of z.pantMeshes) m.material = robe;
  z.face.map = null; z.face.bumpMap = null; z.face.color.setRGB(0.82, 0.8, 0.7);           // a bare skull
  z.skin.color.setRGB(0.8, 0.77, 0.66);                                                       // bony hands
  z.spikes.visible = false; z.ribs.visible = false; z.hair.visible = false; z.jaw.position.y = -0.045;
  z.eyeBase = 0x8ae8ff; z.eyeMat.color.setHex(0x8ae8ff);
};

BUILD.titan = (z) => {
  // THE UNFORSAKEN: a hulking beast in black iron war armour. Horned, spiked helm over a glowing, burning face; a massive ridged breastplate with a molten crack down it;
  // huge spiked shoulder plates; chains, a skull belt and a torn cloak; riveted gauntlets and greaves with knee spikes; the whole thing scarred and rusted.
  const objs = [], horn = std(0x2a2420, 0.5, 0.3), iron = std(0x1b1d21, 0.42, 0.9), rust = std(0x4a2a18, 0.7, 0.5), steel = std(0x555a62, 0.3, 0.95), cloth = std(0x3a0d0d, 0.95, 0, { side: THREE.DoubleSide }), bone = std(0xcfc6a8, 0.6), lava = std(0xff3a10, 0.4, 0, { emissive: 0xff2a00, emissiveIntensity: 1.6 });
  const spike = (r, h, seg = 7) => geo(`spk${r},${h}`, () => { const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, h / 2, 0); return g; });
  // --- the helm: a heavy iron dome with a brow, a crest of spikes and two great curved horns
  objs.push(add(sph(0.215, 1.05, 0.8, 1.12, 14), iron, z.head, 0, 0.17, -0.015)); objs.push(add(box(0.3, 0.05, 0.1), iron, z.head, 0, 0.12, 0.17)); objs.push(add(box(0.04, 0.16, 0.05), iron, z.head, 0, 0.06, 0.2));   // dome, brow ridge, nose guard
  for (let i = 0; i < 5; i++) objs.push(add(spike(0.03, 0.2 - Math.abs(i - 2) * 0.03), steel, z.head, 0, 0.3 - Math.abs(i - 2) * 0.01, -0.17 + i * 0.075, 0.2 * (i - 2) * 0.3, 0, 0));
  for (const s of [-1, 1]) {
    objs.push(add(geo('horn2', () => { const g = new THREE.ConeGeometry(0.075, 0.62, 10); g.translate(0, 0.31, 0); return g; }), horn, z.head, 0.18 * s, 0.2, -0.02, 0.25, 0, -s * 1.0));
    objs.push(add(geo('hornT', () => { const g = new THREE.ConeGeometry(0.045, 0.34, 8); g.translate(0, 0.17, 0); return g; }), horn, z.head, 0.5 * s, 0.34, -0.04, 0.15, 0, -s * 0.25));
    objs.push(add(box(0.025, 0.1, 0.06), iron, z.head, 0.2 * s, 0.02, 0.19));   // cheek guards
  }
  // --- the gorget (a spiked collar) and the breastplate with ridges, rivets, a glowing crack, and a skull in the middle
  objs.push(add(tor(0.24, 0.05, 16), iron, z.torso, 0, 0.62, 0.0, Math.PI / 2, 0, 0)); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; objs.push(add(spike(0.022, 0.14), steel, z.torso, Math.cos(a) * 0.25, 0.66, Math.sin(a) * 0.25, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9)); }
  objs.push(add(box(0.62, 0.52, 0.36), iron, z.torso, 0, 0.3, 0.01)); objs.push(add(box(0.5, 0.18, 0.38), rust, z.torso, 0, 0.5, 0.012)); objs.push(add(box(0.08, 0.5, 0.4), steel, z.torso, 0, 0.3, 0.012));   // plate, upper lame, centre ridge
  for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) objs.push(add(box(0.28, 0.05, 0.395), steel, z.torso, 0.17 * s, 0.17 + i * 0.12, 0.012, 0, 0, s * 0.06)); for (let i = 0; i < 5; i++) objs.push(add(sph(0.016), steel, z.torso, 0.27 * s, 0.1 + i * 0.1, 0.2)); }   // ribbed side lames, rivets
  objs.push(add(box(0.015, 0.42, 0.41), lava, z.torso, 0.12, 0.3, 0.012, 0, 0, 0.12)); objs.push(add(box(0.012, 0.28, 0.41), lava, z.torso, -0.16, 0.34, 0.012, 0, 0, -0.2));   // the molten cracks
  objs.push(add(sph(0.075, 0.9, 1.05, 0.75), bone, z.torso, 0, 0.32, 0.205)); objs.push(add(box(0.07, 0.03, 0.02), iron, z.torso, 0, 0.29, 0.255)); objs.push(add(spike(0.012, 0.045), bone, z.torso, 0.02, 0.255, 0.23, Math.PI, 0, 0));   // the skull on the chest
  for (let i = 0; i < 6; i++) objs.push(add(spike(0.03, 0.22), steel, z.torso, (i - 2.5) * 0.11, 0.56 - Math.abs(i - 2.5) * 0.02, -0.19, -1.2, 0, 0));   // spikes down the back
  // --- the pauldrons: huge spiked domes with an edge ring, and a chain across the chest
  for (const s of [-1, 1]) {
    const a = z.arm[s < 0 ? 0 : 1];
    objs.push(add(sph(0.23, 1.15, 0.78, 1.15, 14), iron, a, 0.04 * s, 0.07, 0)); objs.push(add(tor(0.235, 0.035, 16), rust, a, 0.04 * s, -0.02, 0, Math.PI / 2, 0, 0.12 * s));
    for (let i = 0; i < 3; i++) objs.push(add(spike(0.04, 0.26 - i * 0.04), steel, a, (0.08 + 0.03 * i) * s, 0.2 + i * 0.01, (i - 1) * 0.13, 0.15 * (i - 1), 0, -s * 0.45));
    objs.push(add(cyl(0.12, 0.1, 0.07, 10), iron, a, 0, -0.45, 0));   // elbow cop
    const f = z.fore[s < 0 ? 0 : 1];
    objs.push(add(cyl(0.13, 0.15, 0.3, 10), iron, f, 0, -0.17, 0)); objs.push(add(cyl(0.145, 0.145, 0.04, 10), rust, f, 0, -0.04, 0)); objs.push(add(cyl(0.15, 0.15, 0.04, 10), rust, f, 0, -0.3, 0));   // gauntlet
    for (let i = 0; i < 3; i++) objs.push(add(spike(0.022, 0.15), steel, f, 0.06 * s, -0.12 - i * 0.07, 0.1, 0, 0, -s * 1.25));
    objs.push(add(sph(0.14, 1, 0.9, 1.05), iron, f, 0, -0.42, 0)); for (let i = 0; i < 4; i++) objs.push(add(spike(0.02, 0.07), steel, f, (i - 1.5) * 0.045, -0.43, 0.13, Math.PI / 2, 0, 0));   // armoured fist with knuckle spikes
    for (let i = 0; i < 4; i++) objs.push(add(tor(0.035, 0.009, 8), steel, f, 0.04 * s, -0.5 - i * 0.045, -0.02 * i, 0, i % 2 ? 0 : Math.PI / 2, 0));   // chain hanging from the wrist
    // legs: thigh plates, big knee caps with a spike, greaves
    const t = z.thigh[s < 0 ? 0 : 1], sh = z.shin[s < 0 ? 0 : 1];
    objs.push(add(box(0.22, 0.34, 0.2), iron, t, 0, -0.2, 0.0)); objs.push(add(sph(0.12, 1, 0.9, 1), steel, sh, 0, 0.0, 0.07)); objs.push(add(spike(0.04, 0.16), steel, sh, 0, 0.0, 0.17, Math.PI / 2, 0, 0));
    objs.push(add(cyl(0.12, 0.14, 0.4, 10), iron, sh, 0, -0.22, 0)); objs.push(add(box(0.2, 0.1, 0.3), iron, sh, 0, -0.42, 0.06)); objs.push(add(cyl(0.135, 0.135, 0.04, 10), rust, sh, 0, -0.1, 0));
  }
  // --- belt: a wide iron belt with a big skull buckle, hanging chains and strips of torn red cloth, and a tattered cloak down the back
  objs.push(add(box(0.6, 0.12, 0.34), iron, z.pelvis, 0, 0.12, 0.0)); objs.push(add(sph(0.1, 1, 1.1, 0.7), bone, z.pelvis, 0, 0.12, 0.19)); for (const s of [-1, 1]) objs.push(add(spike(0.02, 0.07), bone, z.pelvis, 0.035 * s, 0.07, 0.22, Math.PI, 0, 0));
  for (let i = 0; i < 4; i++) { objs.push(add(box(0.1, 0.34 - (i % 2) * 0.08, 0.012), cloth, z.pelvis, (i - 1.5) * 0.14, -0.08, 0.19, 0.08, 0, (i % 2 ? 0.05 : -0.05))); objs.push(add(box(0.1, 0.4, 0.012), cloth, z.pelvis, (i - 1.5) * 0.14, -0.1, -0.19, -0.08, 0, 0.04 * (i - 1.5))); }
  for (let i = 0; i < 5; i++) objs.push(add(tor(0.04, 0.01, 8), steel, z.pelvis, -0.25, 0.04 - i * 0.05, 0.19, 0, i % 2 ? 0 : Math.PI / 2, 0));
  objs.push(add(box(0.7, 0.85, 0.015), cloth, z.torso, 0, 0.1, -0.205, 0.15, 0, 0));
  return objs;
};
APPLY.titan = (z) => { z.spikes.visible = true; z.ribs.visible = false; z.eyeBase = 0xff3010; z.eyeMat.color.setHex(0xff3010); };

// ----------------------------------------------------------------------------------------------------------------------------------- entry point
/** which look does this zombie get? (kind: walker / brute / runner / bloater [the bomber] / leaper / howler / spitter / boss) */
export function lookFor(tier, kind, level) {
  if (tier === 'titan') return 'titan';
  if (tier === 'boss') return { 5: 'butcher', 10: 'warden', 15: 'gravedigger', 20: 'reaper' }[level] || 'warden';
  return { brute: 'brute', runner: 'runner', bloater: 'bomber', leaper: 'leaper', howler: 'howler', spitter: 'spitter', crawler: 'crawler', sewer: 'sewer' }[kind] || null;
}

/** call from Zombie.reset(), after the random shirt / pants / skin have been picked */
export function applyLook(z, name) {
  z.cos = z.cos || {}; resetBody(z); z.look = name;
  if (!name) return;
  if (!z.cos[name]) { z.cos[name] = { objs: [] }; z.cos[name].objs = BUILD[name](z) || []; for (const o of z.cos[name].objs) o.visible = false; }
  for (const o of z.cos[name].objs) o.visible = true;
  if (APPLY[name]) APPLY[name](z);
}

/** per-frame life for the looks that have some: a bomber's fuse sparks and blinking detonator, a warden's baton crackle */
export function tickLook(z, t) {
  const c = z.cos && z.look && z.cos[z.look]; if (!c) return;
  if (z.look === 'bomber') { if (c.tipMat) c.tipMat.color.setHex(Math.random() < 0.5 ? 0xffd060 : 0xff6a20); if (c.led) c.led.visible = Math.sin(t * (z.state === 'chase' ? 14 : 5)) > -0.2; if (c.tips) for (const tp of c.tips) tp.scale.setScalar(0.8 + Math.random() * 0.8); }
  else if (z.look === 'warden' && c.glow) c.glow.emissiveIntensity = 1.6 + Math.random() * 1.8;
}
