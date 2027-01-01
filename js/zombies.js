// Zombies: procedural model, animation, AI (vision cone, hearing, stealth), flow-field navigation incl. stairs, death/gore.
import * as THREE from 'three';
import { rand, pick, clamp, lerp, smooth as smoothstep, TAU, DEG } from './util.js';
import { rayBox, FH } from './world.js';
import * as ZM from './zmodel.js';
import { lookFor, applyLook, tickLook, makeRiotShield } from './zcostume.js';
import { installZombieExtras } from './zextra.js';
import { bossName, bossHp, isBossLevel, isTitanLevel, KNIFE_FROM, SHIELD_FROM, MAX_LEVEL, VARIANTS, MUTATION_HINTS, newVariants, spawnMix, aliveCap } from './config.js';

const TIERS = {
  regular: { hp: 100, scale: 1.0, speed: 2.6, dmg: 12, reach: 1.9, tint: [1.0, 1.0, 1.0] },
  strong: { hp: 240, scale: 1.2, speed: 3.0, dmg: 22, reach: 2.0, tint: [0.82, 0.88, 0.82] },    // the brute
  boss: { hp: 1500, scale: 1.7, speed: 3.2, dmg: 38, reach: 3.0, tint: [0.78, 0.66, 0.68] },     // waves 5 / 10 / 15 / 20 (the real hit points come from bossHp(): 1500 ... 2400)
  titan: { hp: 20000, scale: 3.3, speed: 2.55, dmg: 50, reach: 6.2, tint: [0.62, 0.5, 0.52] },     // wave 25, The Unforsaken: a huge armoured beast, always locked on to you, every hit takes 50
};
// Variants of the regular zombie (see VARIANTS in config.js). hp / speed / dmg are multipliers, scale stretches the model, tint colours the skin, eye is the colour of the glowing eyes
// (so you can tell what is coming at you in the dark).
const KINDS = {
  walker: { hp: 1, speed: 1, dmg: 1, scale: [1, 1, 1], tint: [1, 1, 1], eye: 0xff3010 },
  brute: { hp: 1, speed: 1, dmg: 1, scale: [1, 1, 1], tint: [1, 1, 1], eye: 0xff3010 },
  boss: { hp: 1, speed: 1, dmg: 1, scale: [1, 1, 1], tint: [1, 1, 1], eye: 0xff3010 },
  runner: { hp: 0.5, speed: 1.6, dmg: 0.8, scale: [0.94, 1.0, 0.94], tint: [1.1, 0.92, 0.72], eye: 0xffd62a },
  bloater: { hp: 1.1, speed: 0.9, dmg: 0.9, scale: [1, 1, 1], tint: [0.9, 0.86, 0.78], eye: 0xffa030 },   // the BOMBER: dynamite strapped to its chest and back, it blows up within 3 feet of you
  leaper: { hp: 0.8, speed: 1.0, dmg: 1, scale: [0.96, 1.04, 0.96], tint: [1.05, 0.6, 0.5], eye: 0xff8a00 },
  howler: { hp: 0.9, speed: 0.9, dmg: 0.8, scale: [1.04, 1.1, 1.04], tint: [0.8, 0.72, 1.05], eye: 0xd45cff },
  spitter: { hp: 0.8, speed: 0.85, dmg: 0.7, scale: [0.98, 1.0, 0.98], tint: [0.66, 1.05, 0.5], eye: 0x7dff3c },
  crawler: { hp: 0.7, speed: 1.28, dmg: 0.85, scale: [1, 1, 1], tint: [0.82, 0.78, 0.7], eye: 0xffe14a },   // eight limbs, low to the ground, a little faster than a walker
  sewer: { hp: 1.05, speed: 1, dmg: 1, scale: [1.0, 1.0, 1.0], tint: [0.66, 0.86, 0.62], eye: 0xb8ff40 },    // lives in the sewers: hard hat, hi-vis vest, slimed skin
};
const ENRAGE_EYE = 0xff7a00, RAGE_SPEED = 1.4;
// crawl-out keyframes: [k, height (x scale), torso, head, R arm, R arm z, L arm, L arm z, R forearm, L forearm, R thigh, R shin, L thigh, L shin]
const EMERGE_KF = [
  [0.00, -2.40, 0.2, 0, -0.6, 0.0, -0.6, 0.0, -0.3, -0.3, 0, 0, 0, 0],
  [0.05, -2.20, 0.3, 0, -1.7, 0.05, -0.6, 0.0, -0.3, -0.3, 0, 0, 0, 0],
  [0.10, -1.95, 0.3, 0, -3.15, 0.12, -0.7, 0.0, -0.2, -0.3, 0, 0, 0, 0],      // the fist is out
  [0.16, -1.95, 0.35, 0, -2.95, 0.15, -1.0, 0.0, -0.25, -0.3, 0, 0, 0, 0],
  [0.22, -1.85, 0.4, 0, -2.9, 0.4, -3.0, -0.4, -0.25, -0.25, 0, 0, 0, 0],     // the other hand
  [0.32, -1.55, 0.55, -0.2, -2.4, 0.85, -2.4, -0.85, -0.4, -0.4, -0.2, 0.3, -0.2, 0.3],   // prying the ground apart
  [0.40, -1.45, 0.85, -0.5, -2.2, 0.35, -2.2, -0.35, -0.55, -0.55, -0.4, 0.6, -0.3, 0.5], // hands plant
  [0.50, -1.2, 1.0, -0.6, -1.9, 0.25, -1.9, -0.25, -0.5, -0.5, -0.5, 0.8, -0.4, 0.7],
  [0.62, -0.95, 1.05, -0.6, -1.7, 0.25, -1.7, -0.25, -0.45, -0.45, -0.7, 1.0, -0.5, 0.9],
  [0.74, -0.62, 1.05, -0.5, -1.5, 0.2, -1.5, -0.2, -0.4, -0.4, -0.9, 1.2, -0.6, 1.0],
  [0.82, -0.38, 0.85, -0.35, -1.2, 0.2, -1.2, -0.2, -0.3, -0.3, -1.55, 1.55, -0.5, 0.9], // a knee comes up over the edge
  [0.90, -0.12, 0.55, -0.1, -1.3, 0.15, -1.3, -0.15, -0.3, -0.3, -0.7, 0.6, -0.4, 0.4],
  [1.00, 0.0, 0.3, 0.1, -1.36, 0.14, -1.36, -0.14, -0.38, -0.25, 0, 0, 0, 0],
];
const SPECIAL_STATES = ['burn', 'tsmash', 'leapwind', 'leap', 'howl', 'spit', 'recover', 'ladder', 'bthrow', 'bnet', 'bcloud', 'bdig', 'bunder', 'bpop'];
const NOFLINCH = ['burn', 'ladder', 'bunder', 'bdig', 'bpop'];   // (climbing a ladder or digging: a hit does not knock it out of it)
const MAX_ALIVE_OF = { bloater: 3, leaper: 3, howler: 2, spitter: 4 };   // so one kind can not fill the whole wave
// Hit boxes are attached to the animated skeleton (head, torso, every arm and leg segment), in the local space of each bone, so they follow the model exactly
// whether it is walking, leaning into an attack or lying on the ground. Zone names match the weapon table.
const bone = (o, zone, c, h) => ({ o, zone, b: { x0: c[0] - h[0], x1: c[0] + h[0], y0: c[1] - h[1], y1: c[1] + h[1], z0: c[2] - h[2], z1: c[2] + h[2] } });
const _o = new THREE.Vector3(), _p = new THREE.Vector3();
const STEALTH_RANGE = 3.05;   // 10 feet
const BOMB_R = 0.92;          // 3 feet: a bomber goes off this close to you

let SHARED = null;
function shared(mats) {
  if (SHARED) return SHARED;
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cap = (r, len) => { const g = new THREE.CapsuleGeometry(r, len, 3, 8); g.translate(0, -len / 2 - r, 0); return g; };
  const G = (m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); return g; };
  const SH = ZM.shoe();
  SHARED = {
    // sculpted body parts (see zmodel.js): lofted shapes with real tapers, joints, a skull and a jaw, clawed hands and boots instead of boxes, capsules and spheres
    pelvis: G(ZM.pelvis()), torso: G(ZM.torso()), skull: G(ZM.skull()), jaw: G(ZM.jaw()), mouth: G(ZM.mouthCavity()), hairGeo: G(ZM.hair(3)),
    // (parts that share a joint and a material are merged into one mesh: fewer draw calls per zombie)
    headBits: G(ZM.merge([ZM.neck(), ZM.translate(ZM.nose(), 0, 0.104, 0.106), ZM.translate(ZM.ear(), 0.097, 0.125, -0.002), ZM.translate(ZM.ear(), -0.097, 0.125, -0.002)])),
    eyes2: G(ZM.merge([ZM.translate(ZM.ellipsoid(0.017, 0.017, 0.017, 8, 6), 0.05, 0.153, 0.087), ZM.translate(ZM.ellipsoid(0.017, 0.017, 0.017, 8, 6), -0.05, 0.153, 0.087)])),
    upperArm: G(ZM.upperArm()), sleeve: G(ZM.sleeve()), foreHand: G(ZM.merge([ZM.foreArm(), ZM.translate(ZM.hand(), 0, -0.3, 0)])), thigh: G(ZM.thigh()), shin: G(ZM.shin()), shoe: G(ZM.merge([SH.upper, SH.sole])),
    ribGeo: G(ZM.merge([0, 1, 2, 3].map((i) => ZM.translate(ZM.rib(), 0, 0.16 + i * 0.047, 0.139)))),
    teethUp: G(ZM.merge(Array.from({ length: 9 }, (_, i) => { const a = -1 + i * 0.25; return ZM.translate(ZM.tooth(0.011 + 0.008 * ((i * 7) % 3) / 2), Math.sin(a) * 0.046, 0.052, 0.036 + Math.cos(a) * 0.052); }))),
    teethDown: G(ZM.merge(Array.from({ length: 8 }, (_, i) => { const a = -0.9 + i * 0.257; return ZM.translate(ZM.rotX(ZM.tooth(0.009 + 0.006 * ((i * 5) % 3) / 2, 0.01), Math.PI), Math.sin(a) * 0.05, 0.053, 0.032 + Math.cos(a) * 0.056); }))),
    patch: G(ZM.ellipsoid(0.085, 0.105, 0.03, 10, 7)),
    boot: new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.75 }),
    // knife blade: a long tapered body and a four-sided point (flat, with a real tip: it is no longer a squared-off slab). Width 0.05, thickness 0.012, pointing along -y.
    bladeBody: (() => { const g = new THREE.CylinderGeometry(0.0354, 0.03, 0.17, 4); g.rotateY(Math.PI / 4); g.scale(0.24, 1, 1); return g; })(),
    bladeTip: (() => { const g = new THREE.ConeGeometry(0.0354 * 0.85, 0.11, 4); g.rotateY(Math.PI / 4); g.scale(0.24, 1, 1); g.rotateX(Math.PI); return g; })(),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xff3010 }), rubber: mats.rubber, cloth: mats.cloth, pants: mats.pantsMat, flesh: new THREE.MeshStandardMaterial({ color: 0x5a0a0c, roughness: 0.3 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xcfc6a8, roughness: 0.6 }), tooth: new THREE.MeshStandardMaterial({ color: 0xb8ab82, roughness: 0.5 }), hairMat: [0x15110d, 0x3a2a18, 0x6a6a68, 0x0a0a0a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })),
    spike: new THREE.MeshStandardMaterial({ color: 0x2a2220, roughness: 0.5, metalness: 0.3 }), steel: new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.25, metalness: 0.95 }), grip: new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.8 }), riot: new THREE.MeshStandardMaterial({ color: 0x2c3c4c, roughness: 0.35, metalness: 0.55 }), riotGlass: new THREE.MeshStandardMaterial({ color: 0x8fb4c8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 }), rib: G(ZM.rib()), spikeGeo: new THREE.ConeGeometry(0.045, 0.28, 6), strip: G(ZM.strip()),
  };
  return SHARED;
}

export class Zombie {
  constructor(game) {
    this.g = game; const S = shared(game.zmats); this.S = S;
    this.group = new THREE.Group(); this.model = new THREE.Group(); this.group.add(this.model);
    this.skin = game.zmats.skin[0].clone(); this.face = game.zmats.face[0].clone(); this.shirtMeshes = []; this.pantMeshes = []; const M = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; (parent || this.model).add(m); return m; };
    const piv = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
    this.pelvis = piv(this.model, 0, 1.0, 0); this.pantMeshes.push(M(S.pelvis, S.pants, 0, 0, 0, this.pelvis));
    this.torso = piv(this.pelvis, 0, 0.1, 0); this.shirtMeshes.push(M(S.torso, S.cloth, 0, 0, 0, this.torso));
    // the head: a skull with a painted face, a separate lower jaw that hangs open on some zombies (with teeth in both), the dark inside of the mouth, nose, ears, hair
    this.head = piv(this.torso, 0, 0.62, 0); M(S.skull, this.face, 0, 0, 0, this.head); M(S.headBits, this.skin, 0, 0, 0, this.head); M(S.mouth, S.flesh, 0, 0.05, 0.05, this.head);
    this.jaw = M(S.jaw, this.skin, 0, 0, 0, this.head); M(S.teethDown, S.tooth, 0, 0, 0, this.jaw); M(S.teethUp, S.tooth, 0, 0, 0, this.head);
    this.hair = M(S.hairGeo, S.hairMat[0], 0, 0, 0, this.head); this.hair.castShadow = false;
    this.eyes = piv(this.head, 0, 0, 0); this.eyeMat = S.eyeMat.clone(); M(S.eyes2, this.eyeMat, 0, 0, 0, this.eyes);   // own eye material: the colour tells the variant, and flashes when it is about to leap
    this.arm = []; this.fore = []; this.thigh = []; this.shin = []; this.armMeshes = []; this.foreMeshes = []; this.shoeMeshes = []; this.cos = {}; this.look = null;
    for (const s of [-1, 1]) {
      const ua = piv(this.torso, 0.27 * s, 0.52, 0); this.armMeshes.push(M(S.upperArm, this.skin, 0, 0, 0, ua)); this.shirtMeshes.push(M(S.sleeve, S.cloth, 0, 0, 0, ua)); const fa = piv(ua, 0, -0.3, 0); this.foreMeshes.push(M(S.foreHand, this.skin, 0, 0, 0, fa));
      this.arm.push(ua); this.fore.push(fa);
      const th = piv(this.pelvis, 0.1 * s, -0.08, 0); this.pantMeshes.push(M(S.thigh, S.pants, 0, 0, 0, th)); const sh = piv(th, 0, -0.45, 0); this.pantMeshes.push(M(S.shin, S.pants, 0, 0, 0, sh)); this.shoeMeshes.push(M(S.shoe, S.boot, 0, -0.42, 0, sh));
      this.thigh.push(th); this.shin.push(sh);
    }
    this.thighMeshes = [this.pantMeshes[1], this.pantMeshes[3]]; this.shinMeshes = [this.pantMeshes[2], this.pantMeshes[4]];
    // exposed ribs through a torn shirt (a raw wound with bone showing), ragged shirt strips, boss spikes
    this.ribs = new THREE.Group(); this.torso.add(this.ribs); M(S.patch, S.flesh, 0, 0.23, 0.113, this.ribs);
    M(S.ribGeo, S.bone, 0, 0, 0, this.ribs);
    this.ribs.position.set(0.07, 0, 0.0); this.strips = [];
    for (let i = 0; i < 4; i++) { const st = M(S.strip, S.cloth, -0.13 + i * 0.087, 0.01, 0.112, this.torso); st.rotation.x = 0.12 + (i % 2) * 0.12; this.strips.push(st); this.shirtMeshes.push(st); }
    this.spikes = new THREE.Group(); this.torso.add(this.spikes); for (let i = 0; i < 5; i++) { const sp = M(S.spikeGeo, S.spike, (i - 2) * 0.1, 0.55 - Math.abs(i - 2) * 0.03, -0.13, this.spikes); sp.rotation.x = -1.2 - (i % 2) * 0.2; sp.rotation.z = (i - 2) * 0.2; }
    for (const sx of [-1, 1]) { const sp = M(S.spikeGeo, S.spike, 0.3 * sx, 0.62, 0, this.spikes); sp.rotation.z = -sx * 1.1; sp.scale.set(1.4, 1.2, 1.4); }
    // mutations (later levels): a knife in the right hand, a riot shield strapped in front of the chest
    this.knifeMesh = new THREE.Group(); { const hd = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.035), S.grip), gd = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.09), S.steel), bl = new THREE.Mesh(S.bladeBody, S.steel), tip = new THREE.Mesh(S.bladeTip, S.steel); hd.position.y = -0.4; gd.position.y = -0.46; bl.position.y = -0.56; tip.position.y = -0.695; for (const m of [hd, gd, bl, tip]) { m.castShadow = true; this.knifeMesh.add(m); } }
    this.fore[1].add(this.knifeMesh); this.knifeMesh.visible = false;
    this.shieldMesh = makeRiotShield(this.torso);   // (curved clear panel in a frame, held out in front: zcostume.js)
    this.parts = [bone(this.head, 'head', [0, 0.13, 0.01], [0.16, 0.16, 0.16]), bone(this.torso, 'torso', [0, 0.29, 0], [0.25, 0.32, 0.16]), bone(this.pelvis, 'torso', [0, 0, 0], [0.19, 0.13, 0.13]), bone(this.torso, 'shield', [-0.1, 0.3, 0.64], [0.32, 0.46, 0.06])];
    for (let i = 0; i < 2; i++) this.parts.push(bone(this.arm[i], 'arm', [0, -0.16, 0], [0.085, 0.18, 0.085]), bone(this.fore[i], 'arm', [0, -0.2, 0], [0.075, 0.24, 0.075]), bone(this.thigh[i], 'leg', [0, -0.22, 0], [0.105, 0.24, 0.105]), bone(this.shin[i], 'leg', [0, -0.24, 0.02], [0.09, 0.27, 0.13]));
    this.inv = this.parts.map(() => new THREE.Matrix4()); this.invTick = -1;
    game.scene.add(this.group); this.group.visible = false; this.state = 'gone'; this.p = { x: 0, y: 0, z: 0 };
  }
  get big() { return this.tier === 'boss' || this.tier === 'titan'; }
  /** mutations: knife (hits harder, faster) and shield (soaks frontal bullets) */
  equip(knife, shield) {
    this.knife = knife; this.knifeMesh.visible = knife; this.shieldHp = shield ? 220 : 0; this.shieldMesh.visible = shield;
    if (knife) { this.dmg = Math.round(this.baseDmg * 1.35); this.reach = this.T.reach + 0.15; }
  }
  hitShield(dmg, pt, nrm) {
    const g = this.g; if (this.shieldHp <= 0) return; this.shieldHp -= dmg; this.aggro();
    g.gore.sparks.burst(pt.x, pt.y, pt.z, new THREE.Vector3(nrm.x, nrm.y, nrm.z), 8, 3, 9, 40, 0.012, 0.025, 0.2, 0.45); g.audio.play('clank', { vol: 0.8, pos: pt });
    if (this.shieldHp <= 0) { this.shieldMesh.visible = false; const wp = new THREE.Vector3(); this.shieldMesh.getWorldPosition(wp); g.gore.rubble.burst(wp.x, wp.y, wp.z, new THREE.Vector3(0, 1, 0), 10, 2, 6, 80, 0.03, 0.07, 0.8, 1.4); g.audio.play('clank', { vol: 1, pos: pt, rate: 0.6 }); }
  }

  reset(tier, x, z, kind = 'walker') {
    const T = TIERS[tier], lv = this.g.level; this.tier = tier; this.T = T; this.kind = tier === 'strong' ? 'brute' : (tier === 'boss' || tier === 'titan') ? 'boss' : (KINDS[kind] ? kind : 'walker'); const K = KINDS[this.kind]; this.K = K;
    this.hp = this.maxhp = tier === 'boss' ? bossHp(lv) : tier === 'titan' ? bossHp(MAX_LEVEL) : Math.max(20, Math.round(T.hp * K.hp * (1 + 0.02 * (lv - 1)))); this.state = 'idle'; this.p.x = x; this.p.z = z; this.p.y = 0; this.floor = 0; this.climb = null;
    // the difficulty rises a little with every wave (speed +1.2 % per wave, at most +30 %); the real ramp is in WHAT spawns, see spawnMix() in config.js
    this.yaw = rand(0, TAU); this.baseSpeed = T.speed * K.speed * (this.tier === 'titan' ? 1 : rand(0.88, 1.18) * (1 + Math.min(0.3, 0.012 * (lv - 1)))); this.speed = this.baseSpeed; this.baseDmg = this.dmg = Math.round(T.dmg * K.dmg); this.reach = T.reach;
    this.rage = 0; this.enraged = false; this.wdT = 0; this.wdX = this.p.x; this.wdZ = this.p.z; this.stuck = 0; this.unstick = 0; this.unstickSide = 1; this.clearT = 0; this.clearOk = false; this.abCd = rand(0.3, 1.2);   // abilities are ready soon after it has climbed out of the ground
    this.poseLast = ''; this.stateT = 0; this.poseType = ''; this.poseK = 0; this.leapV = null; this.eyeBase = K.eye; this.eyeMat.color.setHex(K.eye); this.knife = false; this.shieldHp = 0; this.knifeMesh.visible = false; this.shieldMesh.visible = false; this.smashing = false; this.smashT = 0; this.carCd = 5; this.grab = null; this.ripT = 0; this.stuckT = 0; this.carClimb = null; this.carChk = rand(0, 0.3);
    { const D = this.g.diff; if (D) { this.hp = this.maxhp = Math.max(1, Math.round(this.hp * D.hp)); this.baseSpeed *= D.speed; this.speed = this.baseSpeed; this.baseDmg = this.dmg = Math.max(1, Math.round(this.baseDmg * D.dmg)); this.skin.emissive.setHex(D.glow ? 0x5a2018 : 0x000000); this.skin.emissiveIntensity = D.glow ? 0.55 : 0; } }   // (difficulty: Easy / Normal / Hard / Nightmare)
    const sc = T.scale, ks = K.scale; this.model.scale.set((tier === 'strong' ? 1.32 : sc) * ks[0], (tier === 'strong' ? 1.2 : sc) * ks[1], (tier === 'strong' ? 1.25 : sc) * ks[2]); this.sc = sc * Math.max(ks[0], ks[2]) ** 0.5;
    if (tier === 'titan') { this.model.scale.set(sc * 1.5, sc * 0.88, sc * 1.45); this.sc = sc * 1.2; }   // a big bulky beast, wide and heavy, not a tall zombie
    const k = rand(0, 1); this.skin.color.setRGB(T.tint[0] * K.tint[0] * (0.8 + 0.3 * k), T.tint[1] * K.tint[1] * (0.85 + 0.2 * k), T.tint[2] * K.tint[2] * (0.8 + 0.3 * k));
    this.model.rotation.set(0, 0, 0); this.model.position.set(0, 0, 0); this.head.visible = true; this.model.visible = true; this.eyes.visible = true;
    // random look: skin tone, shirt, jeans, hair, wounds. Everything is a shared material so this is free.
    const gm = this.g.zmats, sk = Math.floor(rand(0, gm.skin.length)), sh = Math.floor(rand(0, gm.shirts.length)), pa = Math.floor(rand(0, gm.pants.length));
    if (this.skin.map !== gm.skin[sk].map) { this.skin.map = gm.skin[sk].map; this.skin.bumpMap = gm.skin[sk].bump; }
    this.face.color.copy(this.skin.color); if (this.face.map !== gm.face[sk].map) { this.face.map = gm.face[sk].map; this.face.bumpMap = gm.face[sk].bump; }
    for (const m of this.shirtMeshes) m.material = gm.shirts[sh]; for (const m of this.pantMeshes) m.material = gm.pants[pa];
    this.hair.visible = !(tier === 'boss' || tier === 'titan') && Math.random() < 0.6; this.hair.material = this.S.hairMat[Math.floor(rand(0, 4))]; this.ribs.visible = Math.random() < 0.55 || tier === 'boss' || tier === 'titan'; this.spikes.visible = tier === 'boss' || tier === 'titan';
    for (const st of this.strips) st.visible = Math.random() < 0.7; this.jaw.position.y = -(Math.random() < 0.3 ? 0.035 : 0);
    applyLook(this, lookFor(tier, this.kind, lv)); this.fused = false; if (this.look === 'reaper') this.reach = 3.7; else if (this.look === 'gravedigger') this.reach = 3.3;   // costume: runner shorts, brute muscles, the Butcher's cleaver... (zcostume.js)
    this.initExtra(); this.phase = rand(0, 10); this.walkT = 0; this.attackT = 0; this.flinch = 0; this.flinchSide = 1; this.flinchStun = 0; this.flinchImmune = 0;
    this.senseT = rand(0, 0.15); this.sensed = false; this.groanT = rand(2, 6); this.atkCd = 0.5; this.winding = false; this.windT = 0; this.lost = 0; this.invT = 0; this.last = { x, z };
    this.emerge = 0; this.emergeT = 0; this.deadT = 0; this.fall = 0; this.fallDir = 1; this.bleedT = 0; this.wander = { x, z }; this.noiseT = 0; this.path = { x: 0, z: 0 };
    this.group.visible = true; this.syncTransform();
  }
  get alive() { return this.state !== 'dead' && this.state !== 'gone'; }
  syncTransform() { this.group.position.set(this.p.x, this.p.y, this.p.z); this.group.rotation.y = this.yaw; }

  // ---------- hit detection (ray in world space) ----------
  rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    if (this.state === 'gone') return null;
    // quick reject: the ray must pass near this zombie at all
    const R = 1.7 * this.sc, cx = this.p.x - ox, cy = this.p.y + 0.95 * this.sc - oy, cz = this.p.z - oz, tp = clamp(cx * dx + cy * dy + cz * dz, 0, maxT), qx = cx - dx * tp, qy = cy - dy * tp, qz = cz - dz * tp;
    if (qx * qx + qy * qy + qz * qz > R * R) return null;
    if (this.invTick !== this.g.tick) { this.invTick = this.g.tick; this.group.updateMatrixWorld(true); for (let i = 0; i < this.parts.length; i++) this.inv[i].copy(this.parts[i].o.matrixWorld).invert(); }
    let best = Infinity, zone = '';
    for (let i = 0; i < this.parts.length; i++) {
      const pt = this.parts[i]; if (pt.zone === 'shield' && this.shieldHp <= 0) continue;
      _o.set(ox, oy, oz).applyMatrix4(this.inv[i]); _p.set(ox + dx, oy + dy, oz + dz).applyMatrix4(this.inv[i]); _p.sub(_o);   // ray in bone space, t stays in world units
      let t = Infinity;
      if (pt.zone === 'head') {   // a sphere around the head
        const mx = _o.x - 0, my = _o.y - 0.13, mz = _o.z - 0.01, a2 = _p.x * _p.x + _p.y * _p.y + _p.z * _p.z, b2 = mx * _p.x + my * _p.y + mz * _p.z, c2 = mx * mx + my * my + mz * mz - 0.16 * 0.16, disc = b2 * b2 - a2 * c2;
        if (disc >= 0) t = (-b2 - Math.sqrt(disc)) / a2;
      } else { const h = rayBox(_o.x, _o.y, _o.z, _p.x, _p.y, _p.z, pt.b); if (h) t = h.t; }
      if (t >= 0 && t < best) { best = t; zone = pt.zone; }
    }
    if (best === Infinity || best > maxT) return null; return { t: best, zone };
  }

  applyHit(h) {
    if (!this.alive) return false;
    this.hp -= h.damage; const killed = this.hp <= 0; const g = this.g;
    if (!h.explosion) g.gore.hit(h.point, h.normal || { x: -h.dir.x, y: -h.dir.y, z: -h.dir.z }, h.dir, h.damage, h.zone, killed);
    g.hud.damageNumber(h.point, h.damage, h.zone === 'head');
    this.aggro();
    if (killed) this.die(h);
    else { this.flinch = 1; this.flinchSide = Math.sign(h.dir.x * Math.cos(this.yaw) - h.dir.z * Math.sin(this.yaw)) || 1; if (h.damage >= 20 && this.flinchImmune <= 0 && !(this.big && h.damage < 140) && !(this.tier === 'titan') && this.state !== 'attack' && this.state !== 'emerge' && this.state !== 'leap' && !NOFLINCH.includes(this.state)) { if (SPECIAL_STATES.includes(this.state)) { this.abCd = Math.max(this.abCd, 2.5); this.eyeMat.color.setHex(this.rage > 0 ? ENRAGE_EYE : this.eyeBase); } this.state = 'flinch'; this.flinchStun = 0.32; this.flinchImmune = 1.2; } }   // a hit interrupts a leap wind-up, a howl or a spit
    return killed;
  }
  aggro() { if (!this.alive || this.state === 'emerge') return; if (this.state !== 'attack' && this.state !== 'flinch' && !SPECIAL_STATES.includes(this.state)) this.state = 'chase'; this.lost = 0; }
  alert(x, z) { if (this.state === 'idle' || this.state === 'patrol' || this.state === 'investigate') { this.state = 'investigate'; this.wander.x = x; this.wander.z = z; this.noiseT = 0; } }

  die(h) {
    const g = this.g; this.sinkFlag = this.state === 'emerge'; this.carClimb = null; this.state = 'dead'; this.deadT = 0; this.climb = null; this.eyes.visible = false; this.winding = false;
    const head = h.zone === 'head' && !h.explosion; if (!this.burned) g.onKill(this, head);   // (a zombie that burns up in the sunrise is not a kill)
    g.audio.play('zdeath', { vol: 0.9, pos: { x: this.p.x, y: 1.2, z: this.p.z }, rate: this.tier === 'titan' ? 0.45 : this.tier === 'boss' ? 0.7 : 1 });
    if (this.grab && this.grab.car && this.grab.car.state === 'carried') { g.world.releaseCar(this.grab.car); } this.grab = null; this.smashing = false;
    if (this.tier === 'titan') { g.shake(2.2, 0.05); g.gore.dust.burst(this.p.x, 0.3, this.p.z, new THREE.Vector3(0, 1, 0), 18, 2, 9, 80, 1, 2.4, 1.2, 2.4); }
    const fwd = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; const dot = h.dir.x * fwd.x + h.dir.z * fwd.z; this.fallDir = dot < 0 ? -1 : 1; this.fallRoll = rand(-0.4, 0.4);
    this.gibbed = h.explosion && h.damage >= this.maxhp * 0.65 && !this.big;
    if (this.kind === 'bloater') { this.gibbed = true; this.burst(); }   // a bloater always bursts, and hurts everything around it
    if (this.gibbed) { const c = { x: this.p.x, y: this.p.y + 1.1, z: this.p.z }; g.gore.gibs(c, { x: h.dir.x * 7, y: 3, z: h.dir.z * 7 }, 14, 1.4); this.model.visible = false; this.deadT = 99; return; }
    this.poolT = 1.0;
    if (head && h.damage >= 45 && !this.big) { this.head.visible = false; g.gore.fountain(this.head, 2.4); const wp = new THREE.Vector3(); this.head.getWorldPosition(wp); g.gore.gibs(wp, { x: h.dir.x * 4, y: 2, z: h.dir.z * 4 }, 5, 0.55); }
    this.shove = { x: h.dir.x * Math.min(h.force || 3, 8) * 0.6, z: h.dir.z * Math.min(h.force || 3, 8) * 0.6 };
  }

  // ---------- senses ----------
  senses() {
    const g = this.g, P = g.player; const ex = this.p.x, ey = this.p.y + 1.6, ez = this.p.z; const dx = P.x - ex, dz = P.z - ez, dist = Math.hypot(dx, dz);
    if (Math.abs(P.y - this.p.y) > 4.5 && dist < 6) { /* different floor but close: still hears you */ }
    // you made noise (shot, stabbed, threw a grenade): every zombie within earshot knows exactly where you are and comes for you
    if (P.revealT > 0 && dist <= P.revealR) return true;
    // crouched (or prone) with the flashlight off: nobody notices you unless they are within 10 feet (3.05 m) and can see you
    if (P.stance > 0 && !P.lampOn) return dist <= STEALTH_RANGE && (dist < 1.2 || g.world.los(ex, ey, ez, P.x, P.eyeY, P.z));
    const DS = g.diff ? g.diff.sense : 1;
    let hear = 8; if (P.sprinting) hear = 17; else if (P.stance > 0) hear = 2.5; else if (!P.moving) hear = 2.5; if (P.lampOn) hear += 3; hear *= DS;
    if (dist <= hear) return true;
    let sight = 24; if (P.stance > 0) sight = lerp(4, 10, clamp(P.light, 0, 1)); sight *= DS;
    if (dist > sight) return false;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); const ang = Math.acos(clamp((dx * fx + dz * fz) / (dist || 1), -1, 1)); if (ang > 60 * DEG) return false;
    return g.world.los(ex, ey, ez, P.x, P.eyeY, P.z);
  }

  /** a swing only counts if nothing solid is between the zombie and the player */
  canHit() { const P = this.g.player; return this.g.world.los(this.p.x, this.p.y + 1.2 * this.sc, this.p.z, P.x, P.y + 1.1, P.z); }

  // ---------- movement ----------
  steer(tx, tz, speed, dt, useNav) {
    let dx = tx - this.p.x, dz = tz - this.p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; const out = this.path;
    if (useNav) { const dist = useNav; if (this.g.world.nav.dir(dist, this.p.x, this.p.z, out)) { dx = out.x; dz = out.z; } }
    if (this.unstick > 0) { const s = this.unstickSide, px = -dz * s, pz = dx * s; dx = dx * 0.4 + px * 0.9; dz = dz * 0.4 + pz * 0.9; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }   // pressed against a frame: slide out sideways
    this.moveDir(dx, dz, speed, dt);
  }
  moveDir(dx, dz, speed, dt) {
    const want = Math.atan2(dx, dz); let da = want - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); this.yaw += clamp(da, -6 * dt, 6 * dt);
    const f = clamp(1 - Math.abs(da) / 2, 0.2, 1); this.p.x += dx * speed * f * dt; this.p.z += dz * speed * f * dt; this.walkT = speed * f;
  }
  faceTo(x, z, dt) { const want = Math.atan2(x - this.p.x, z - this.p.z); let da = want - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); this.yaw += clamp(da, -8 * dt, 8 * dt); }

  // ---------- update ----------
  update(dt) {
    if (this.state === 'gone') return; const g = this.g, P = g.player;
    this.flinchImmune -= dt; this.last.x = this.p.x; this.last.z = this.p.z; this.walkT = 0;
    if (this.state === 'dead') return this.updateDead(dt);
    if (this.state === 'emerge') { this.updateEmerge(dt); return; }
    if (g.over) { this.animate(dt); return; }
    this.atkCd -= dt; this.senseT -= dt; this.groanT -= dt; this.abCd -= dt; this.poseType = '';
    // rage (a howler's scream, or a brute that is nearly dead): faster, orange eyes
    if (this.kind === 'brute' && !this.enraged && this.hp <= this.maxhp * 0.5) { this.enraged = true; this.rage = 1e9; this.eyeMat.color.setHex(ENRAGE_EYE); g.audio.play('roar', { vol: 0.6, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: 1.25 }); }
    if (this.rage > 0) { this.rage -= dt; if (this.rage <= 0) this.eyeMat.color.setHex(this.eyeBase); }
    this.speed = this.baseSpeed * (this.rage > 0 ? RAGE_SPEED : 1) * (this.crawling ? 0.65 : 1);
    if (this.senseT <= 0) { this.senseT = 0.14; this.sensed = this.senses(); if (this.sensed) { this.lk = this.lk || {}; this.lk.x = P.x; this.lk.z = P.z; } }
    if (this.groanT <= 0 && ['chase', 'patrol', 'investigate', 'rip', 'grab'].includes(this.state)) { this.groanT = rand(5.5, 12); g.audio.play('groan', { vol: 0.75, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: this.tier === 'titan' ? 0.4 : this.tier === 'boss' ? 0.65 : rand(0.85, 1.15) }); }

    if (this.climb) this.updateClimb(dt);
    else if (this.carClimb) this.updateCarClimb(dt);
    else switch (this.state) {
      case 'idle': if (this.sensed) this.state = 'chase'; else if (Math.random() < 0.4 * dt) { this.pickWander(); this.state = 'patrol'; } break;
      case 'patrol': if (this.sensed) { this.state = 'chase'; break; } this.steer(this.wander.x, this.wander.z, 0.9, dt, null); if (Math.hypot(this.wander.x - this.p.x, this.wander.z - this.p.z) < 1) this.state = 'idle'; break;
      case 'investigate': if (this.sensed) { this.state = 'chase'; break; }
        if (Math.hypot(this.wander.x - this.p.x, this.wander.z - this.p.z) > 1.6) this.chaseTo(this.wander.x, this.wander.z, this.speed * 0.75, dt, false);
        else { this.noiseT += dt; this.yaw += 0.7 * dt; if (this.noiseT > 3.5) { this.pickWander(); this.state = 'patrol'; } } break;
      case 'chase': this.updateChase(dt); break;
      case 'attack': this.updateAttack(dt); break;
      case 'rip': this.updateRip(dt); break;
      case 'grab': this.updateGrab(dt); break;
      case 'flinch': this.flinchStun -= dt; if (this.flinchStun <= 0) this.state = 'chase'; break;
      case 'leapwind': this.updateLeapWind(dt); break;
      case 'leap': this.updateLeap(dt); break;
      case 'recover': this.stateT -= dt; if (this.stateT <= 0) this.state = 'chase'; break;
      case 'howl': this.updateHowl(dt); break;
      case 'spit': this.updateSpit(dt); break;
      case 'bthrow': this.updateBThrow(dt); break; case 'bnet': this.updateBNet(dt); break; case 'bcloud': this.updateBCloud(dt); break;
      case 'bdig': this.updateBDig(dt); break; case 'bunder': this.updateBUnder(dt); break; case 'bpop': this.updateBPop(dt); break;
      case 'ladder': this.updateLadder(dt); break; case 'burn': this.updateBurn(dt); break; case 'tsmash': this.updateTSmash(dt); break;
    }
    // collisions, separation, floor
    if (!this.climb && this.state !== 'bunder' && this.state !== 'ladder' && !(this.p.y < -0.3 && this.floor >= 0)) {   // (underground on the street: the sewer walls must not push it around, that is what sent the Gravedigger to the same far corner every time)
    if (this.tier === 'titan') g.world.resolve(this.p, 1.0, this.p.y, 3.0, 1.7, true); else g.world.resolve(this.p, Math.min(0.38 * this.sc, 0.4), this.p.y, (this.crawling ? 0.95 : 1.9) * this.sc, 0.38, !!this.carClimb); }   // (a boss on its hands and knees fits under the lintel of a door)   // the titan steps over props and ignores cars (it bumps them instead)
    if (this.tier === 'titan') this.bumpCars();
    this.p.x = clamp(this.p.x, -47, 47); this.p.z = clamp(this.p.z, -47, 47);
    this.bleedT -= dt; if (this.hp < this.maxhp * 0.55 && this.walkT > 0.3 && this.bleedT <= 0) { this.bleedT = rand(0.6, 1.1); g.gore.splat({ x: this.p.x, y: this.p.y, z: this.p.z }, { x: 0, y: 1, z: 0 }, rand(0.15, 0.35), true); }
    // stuck watchdog: trying to walk but going nowhere (and not simply standing next to you)? sidestep, and if that fails hop to free ground
    if (!this.climb && !this.carClimb && (this.state === 'chase' || this.state === 'investigate' || this.state === 'patrol')) {
      this.wdT += dt; if (this.unstick > 0) this.unstick -= dt;
      if (this.wdT >= 0.6) {
        const moved = Math.hypot(this.p.x - this.wdX, this.p.z - this.wdZ), want = this.speed * this.wdT * 0.35, closeIn = this.state === 'chase' && Math.hypot(P.x - this.p.x, P.z - this.p.z) < 2.4 * this.sc;
        if (moved < want && !closeIn) { this.stuck++; this.unstick = 0.9; this.unstickSide = Math.random() < 0.5 ? -1 : 1; if (this.stuck >= 2) this.unjam(); } else this.stuck = Math.max(0, this.stuck - 1);
        this.wdT = 0; this.wdX = this.p.x; this.wdZ = this.p.z;
      }
    } else { this.wdT = 0; this.stuck = 0; this.wdX = this.p.x; this.wdZ = this.p.z; }
    this.animate(dt); this.syncTransform();
  }
  pickWander() { const a = rand(0, TAU), d = rand(3, 12); this.wander.x = clamp(this.p.x + Math.cos(a) * d, -45, 45); this.wander.z = clamp(this.p.z + Math.sin(a) * d, -45, 45); }

  // chase target considering floors and stairs
  chaseTo(tx, tz, speed, dt, isPlayer) {
    const g = this.g, P = g.player, w = g.world;
    if (isPlayer && this.floor !== P.floor) {
      if (this.floor === 0) { const s = P.stairs; if (s) { this.goStairs(s, true, speed, dt); return; } }
      else { const s = this.stairRef; if (s) { this.goStairs(s, false, speed, dt); return; } }
    }
    const near = Math.hypot(tx - this.p.x, tz - this.p.z);
    if (near < 14 && this.unstick <= 0) { this.clearT -= dt; if (this.clearT <= 0) { this.clearT = 0.16 + Math.random() * 0.1; this.clearOk = this.corridorClear(tx, tz); } if (this.clearOk) { this.steer(tx, tz, speed, dt, null); return; } }
    const dist = this.floor === 0 ? g.flow0 : g.flow1;
    if (isPlayer && dist) this.steer(tx, tz, speed, dt, dist); else this.steer(tx, tz, speed, dt, this.floor === 0 ? g.flow0 : null);
  }
  /** is the straight line to (tx, tz) free for a whole body, at knee and chest height? (a window or a door frame does not count) */
  corridorClear(tx, tz) {
    const w = this.g.world, x = this.p.x, z = this.p.z, y = this.p.y; let dx = tx - x, dz = tz - z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const r = Math.min(0.38 * this.sc, 0.4) + 0.1, nx = -dz * r, nz = dx * r;
    for (const h of [0.45, 1.5]) for (const s of [-1, 0, 1]) if (!w.los(x + nx * s, y + h, z + nz * s, tx + nx * s, y + h, tz + nz * s)) return false;
    return true;
  }
  /** wedged in a door frame or a corner: hop to the nearest cell the path grid says is free */
  unjam() {
    const nav = this.g.world.nav, arr = this.floor === 0 ? nav.bz : nav.b1, idx = nav.freeNear(arr, this.p.x, this.p.z); this.stuck = 0;
    if (idx < 0) return; const c = nav.centerOf(idx, this.jamC || (this.jamC = { x: 0, z: 0 })); let dx = c.x - this.p.x, dz = c.z - this.p.z; const d = Math.hypot(dx, dz);
    if (d > 1.2) { dx *= 1.2 / d; dz *= 1.2 / d; } this.p.x += dx; this.p.z += dz;
  }
  goStairs(s, up, speed, dt) {
    const px = up ? s.bx : s.tx, pz = up ? s.bz : s.tz; const d = Math.hypot(px - this.p.x, pz - this.p.z);
    if (d < 0.9) { this.climb = { s, up, t: 0 }; this.stairRef = s; return; }
    this.steer(px, pz, speed, dt, up ? s.dBottom : s.dTop);
  }
  updateClimb(dt) {
    const c = this.climb, s = c.s; c.t += dt * 1.5 * (this.speed / 2.6) / 4.7; const t = clamp(c.t, 0, 1), k = c.up ? t : 1 - t;
    this.p.x = lerp(s.x0 - 0.3, s.x1 + 0.5, k); this.p.z = s.z; this.p.y = lerp(0, FH, k);
    this.yaw = c.up ? Math.PI / 2 : -Math.PI / 2; this.walkT = this.speed * 0.6;
    if (c.t >= 1) { this.climb = null; this.floor = c.up ? 1 : 0; this.p.y = this.floor ? FH : 0; this.p.x = c.up ? s.x1 + 0.9 : s.x0 - 0.9; }
  }
  // ---------- climbing on top of cars ----------
  /** height of the roof / bonnet of this car at (x, z) */
  carTop(car, x, z) { const cab = car.cols[1], body = car.cols[0]; if (cab && !car.flipped && x > cab.x0 && x < cab.x1 && z > cab.z0 && z < cab.z1) return cab.y1; return body.y1; }   // (a crate or a barrier has no cab)
  /** A zombie that is up against a car, a crate or a barrier, with the player on the other side (or on top of it), hauls itself on top and walks across.
   *  Crates and barriers (world.climbables) do not block a zombie's path at all (see Nav.bz), so they simply run at the player and go over whatever is in the way.
   *  Bosses climb crates and barriers too, but they shove cars aside instead of climbing them; the titan steps over everything. */
  tryClimb() {
    const g = this.g, P = g.player, w = g.world; if (this.tier === 'titan' || this.climb || this.p.y > 0.3) return;
    const gx0 = this.sensed ? P.x : (this.lk ? this.lk.x : P.x), gz0 = this.sensed ? P.z : (this.lk ? this.lk.z : P.z);
    const tx = gx0 - this.p.x, tz = gz0 - this.p.z, td = Math.hypot(tx, tz) || 1;
    for (const list of [this.big ? null : w.carList, w.climbables]) {
      if (!list) continue;
      for (const car of list) {
        if (car.state !== 'rest') continue; const col = car.cols[0]; if (col.dead) continue; const dx = Math.max(col.x0 - this.p.x, 0, this.p.x - col.x1), dz = Math.max(col.z0 - this.p.z, 0, this.p.z - col.z1);
        if (Math.hypot(dx, dz) > 0.9) continue;
        const cx = (col.x0 + col.x1) / 2, cz = (col.z0 + col.z1) / 2, cd = Math.hypot(cx - this.p.x, cz - this.p.z) || 1, toward = (tx * (cx - this.p.x) + tz * (cz - this.p.z)) / (td * cd);
        const over = P.x > col.x0 - 0.4 && P.x < col.x1 + 0.4 && P.z > col.z0 - 0.4 && P.z < col.z1 + 0.4;
        if (toward < 0.25 && !over) continue;
        const gx = clamp(this.p.x, col.x0 + 0.4, Math.max(col.x0 + 0.4, col.x1 - 0.4)), gz = clamp(this.p.z, col.z0 + 0.4, Math.max(col.z0 + 0.4, col.z1 - 0.4));
        this.carClimb = { car, phase: 'up', t: 0, sx: this.p.x, sz: this.p.z, gx, gz, top: col.y1, age: 0, vy: 0 }; this.state = 'chase'; this.winding = false; return;
      }
    }
  }
  updateCarClimb(dt) {
    const g = this.g, P = g.player, C = this.carClimb, car = C.car, col = car.cols[0]; C.age += dt;
    if ((car.state !== 'rest' || col.dead) && C.phase !== 'fall') { C.phase = 'fall'; C.vy = 0; }   // the car moved (a boss shoved it) or the building was torn away: down we go
    if (C.phase === 'up') {
      C.t += dt / 0.6; const k = smoothstep(0, 1, clamp(C.t, 0, 1)); this.p.x = lerp(C.sx, C.gx, k); this.p.z = lerp(C.sz, C.gz, k); this.p.y = lerp(0, C.top, k) + Math.sin(k * Math.PI) * 0.25; this.faceTo(P.x, P.z, dt); this.walkT = 1.2;
      if (C.t >= 1) { C.phase = 'top'; C.t = 0; this.p.y = C.top; }
    } else if (C.phase === 'top') {
      const dx = P.x - this.p.x, dz = P.z - this.p.z, d = Math.hypot(dx, dz) || 1, ty = this.carTop(car, this.p.x, this.p.z); this.p.y += (ty - this.p.y) * (1 - Math.exp(-14 * dt));
      this.atkCd -= 0;   // (cooldown is ticked in update)
      if (d <= this.reach * 1.1 && Math.abs(P.y - this.p.y) < 1.7) { this.updateAttack(dt); }
      else { this.winding = false; this.moveDir(dx / d, dz / d, this.speed * 0.65, dt); }
      const off = this.p.x < col.x0 - 0.05 || this.p.x > col.x1 + 0.05 || this.p.z < col.z0 - 0.05 || this.p.z > col.z1 + 0.05;
      if (off || C.age > 10) { C.phase = 'down'; C.t = 0; C.y0 = this.p.y; }
    } else if (C.phase === 'down') {
      C.t += dt / 0.4; const k = clamp(C.t, 0, 1); this.p.y = lerp(C.y0, 0, k * k); this.walkT = 1.5; this.p.x += Math.sin(this.yaw) * 1.6 * dt; this.p.z += Math.cos(this.yaw) * 1.6 * dt;
      if (C.t >= 1) { this.p.y = 0; this.carClimb = null; this.state = 'chase'; }
    } else {   // fall
      C.vy -= 22 * dt; this.p.y += C.vy * dt; if (this.p.y <= 0) { this.p.y = 0; this.carClimb = null; this.state = 'chase'; }
    }
  }
  // ---------- climbing out of the ground ----------
  beginEmerge() {
    const g = this.g, big = this.big; this.state = 'emerge'; this.emergeT = 0; this.emergeDur = this.tier === 'titan' ? 7.5 : big ? 5.6 : 3.9; this.emergeDepth = 2.4 * this.sc; this.p.y = -this.emergeDepth; this.floor = 0; this.puffT = 0; this.broke = false; this.cracked = false; this.pullK = -1;
    this.eyes.visible = false; this.syncTransform();
    g.gore.emerge(this.p.x, this.p.z, big ? 1.4 : 0.8, false); g.audio.play('dig', { vol: big ? 1 : 0.85, pos: { x: this.p.x, y: 0.4, z: this.p.z }, rate: big ? 0.65 : rand(0.9, 1.15) });
    if (big) g.shake(this.tier === 'titan' ? 2.6 : 1.6, 0.05);
  }
  /**
   * The crawl-out, in stages (k = 0..1 over emergeDur):
   *  0.00 - 0.16  the ground heaves and ONE FIST punches up through it
   *  0.16 - 0.34  the second hand comes up, both pry the ground open: it cracks, dirt and rubble fly
   *  0.34 - 0.74  both hands grab the edge and haul the body up, in three pulls (dust at every one)
   *  0.74 - 0.90  a knee comes up over the edge, the other leg pushes
   *  0.90 - 1.00  it gets to its feet
   * Keyframes: [k, height (x scale), torso, head, right arm, right arm z, left arm, left arm z, right forearm, left forearm, right thigh, right shin, left thigh, left shin]
   */
  updateEmerge(dt) {
    const g = this.g, big = this.big, sc = this.sc; this.emergeT += dt; const k = clamp(this.emergeT / this.emergeDur, 0, 1), U = new THREE.Vector3(0, 1, 0), ex = this.p.x, ez = this.p.z;
    const KF = EMERGE_KF; let i = 0; while (i < KF.length - 2 && k > KF[i + 1][0]) i++;
    const A = KF[i], B = KF[i + 1], f = clamp((k - A[0]) / (B[0] - A[0]), 0, 1), e = f * f * (3 - 2 * f), v = (j) => A[j] + (B[j] - A[j]) * e;
    // the pulls (while it hauls itself up): three heaves, each throws up a puff of dust where the hands dig in
    const hk = clamp((k - 0.4) / 0.34, 0, 1), pull = hk > 0 && hk < 1 ? Math.sin(hk * TAU * 3) : 0, pi = Math.floor(hk * 3 + 0.25);
    if (hk > 0 && hk < 1 && pi !== this.pullK) { this.pullK = pi; const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); g.gore.emergeDust(ex + fx * 0.6 * sc, ez + fz * 0.6 * sc, big ? 1.7 : 1.1); g.gore.rubble.burst(ex + fx * 0.6 * sc, 0.05, ez + fz * 0.6 * sc, U, 4, 1.5, 4, 70, 0.03, 0.08, 0.5, 1.0); g.audio.play(big ? 'smash' : 'impact', { vol: big ? 0.5 : 0.45, pos: { x: ex, y: 0.2, z: ez }, rate: big ? 0.9 : rand(0.6, 0.8) }); if (pi === 0) g.audio.play('groan', { vol: 0.55, pos: { x: ex, y: 0.5, z: ez }, rate: big ? 0.65 : rand(0.85, 1.1) }); }
    this.p.y = k >= 1 ? 0 : (v(1) + 0.05 * pull) * sc;
    this.puffT -= dt; if (this.puffT <= 0 && k < 0.95) { this.puffT = big ? 0.14 : 0.2; g.gore.emergeDust(ex + rand(-0.35, 0.35), ez + rand(-0.35, 0.35), big ? 1.6 : 1); }
    // the fist breaks the surface
    if (!this.broke && k > 0.085) { this.broke = true; g.gore.emerge(ex, ez, big ? 1.8 : 1.1, true); g.audio.play('impact', { vol: 0.85, pos: { x: ex, y: 0.2, z: ez }, rate: 0.55 }); g.gore.rubble.burst(ex, 0.1, ez, U, 6, 2, 6, 80, 0.03, 0.09, 0.6, 1.2); if (big) g.shake(1.0, 0.06); }
    // the second hand and both of them prying the ground open: it cracks
    if (!this.cracked && k > 0.26) { this.cracked = true; g.gore.crackAt && g.gore.crackAt(ex, ez, big ? 3.2 : 1.8); g.gore.emerge(ex, ez, big ? 2.6 : 1.6, true); g.gore.rubble.burst(ex, 0.1, ez, U, 12, 3, 8, 80, 0.04, 0.12, 0.8, 1.5); g.gore.dust.burst(ex, 0.2, ez, U, 8, 1, 4, 80, 0.8, 1.6, 0.8, 1.6); g.audio.play(big ? 'smash' : 'impact', { vol: 0.9, pos: { x: ex, y: 0.2, z: ez }, rate: big ? 0.7 : 0.45 }); if (big) g.shake(1.5, 0.07); }
    if (k > 0.45) this.eyes.visible = true;
    this.walkT = 0; this.animate(dt);
    // blend the keyframed pose over the normal animation, fading out as it gets to its feet
    const w = 1 - smoothstep(0.9, 1, k), wig = Math.sin(this.emergeT * 9) * 0.1 * (k < 0.34 ? 1 : 0.4), L = (cur, tgt) => lerp(cur, tgt, w);
    this.torso.rotation.x = L(this.torso.rotation.x, v(2)); this.head.rotation.x = L(this.head.rotation.x, v(3)); this.torso.rotation.z += Math.sin(this.emergeT * 4) * 0.07 * w * (k < 0.74 ? 1 : 0.3);
    const pa = 0.3 * pull * (hk > 0 && hk < 1 ? 1 : 0);
    this.arm[1].rotation.set(L(this.arm[1].rotation.x, v(4) + pa + wig), 0, L(this.arm[1].rotation.z, v(5))); this.arm[0].rotation.set(L(this.arm[0].rotation.x, v(6) + pa - wig), 0, L(this.arm[0].rotation.z, v(7)));
    this.fore[1].rotation.x = L(this.fore[1].rotation.x, v(8)); this.fore[0].rotation.x = L(this.fore[0].rotation.x, v(9));
    this.thigh[1].rotation.x = L(this.thigh[1].rotation.x, v(10)); this.shin[1].rotation.x = L(this.shin[1].rotation.x, v(11)); this.thigh[0].rotation.x = L(this.thigh[0].rotation.x, v(12)); this.shin[0].rotation.x = L(this.shin[0].rotation.x, v(13));
    if (k >= 1) { this.p.y = 0; this.state = 'chase'; this.lost = 0; this.lk = { x: g.player.x, z: g.player.z }; this.sensed = true; if (big) g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 1.6, z: this.p.z }, rate: this.tier === 'titan' ? 0.35 : 0.5 }); }
    this.syncTransform();
  }
  updateChase(dt) {
    if (this.tier === 'titan') return this.updateTitan(dt);
    const g = this.g, P = g.player; if (this.sensed) this.lost = 0; else this.lost += dt;
    // Once a zombie is on your trail it STAYS on it: through doors, up and down the stairs, round corners. It follows your scent / the noise you make for
    // about 14 seconds after it last saw or heard you. Only a player who goes quiet (crouched, flashlight off) can shake it off.
    const stealthy = P.stance > 0 && !P.lampOn, tracking = !this.sensed && !stealthy && this.lost < 14 && Math.hypot(P.x - this.p.x, P.z - this.p.z) < 45;
    if (tracking) this.lk = { x: P.x, z: P.z };
    const tx = this.sensed || tracking ? P.x : (this.lk ? this.lk.x : P.x), tz = this.sensed || tracking ? P.z : (this.lk ? this.lk.z : P.z);
    if (this.tier === 'boss' && this.hunker(dt)) return;   // a small boss crawls through the door after you
    this.chaseTo(tx, tz, this.speed, dt, true);
    const d = Math.hypot(P.x - this.p.x, P.z - this.p.z);
    if (this.kind === 'bloater') {   // the BOMBER: it does not attack, it blows itself up within 3 feet of you
      if (this.sensed && !this.fused) { this.fused = true; g.audio.play('fuse', { vol: 0.6, pos: { x: this.p.x, y: 1.2, z: this.p.z }, rate: rand(0.95, 1.1) }); }
      if (d <= BOMB_R && Math.abs(P.y - this.p.y) < 1.6 && !g.over) { this.applyHit({ damage: 1e6, point: { x: this.p.x, y: this.p.y + 1, z: this.p.z }, normal: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: 0.3, z: 0 }, zone: 'torso', explosion: true, force: 0 }); return; }
    } else if (d <= this.reach && this.sensed && Math.abs(P.y - this.p.y) < 1.6 && this.canHit()) { this.state = 'attack'; this.winding = false; return; }
    if (this.abCd <= 0 && this.ability(d)) return;
    this.carChk -= dt; if (this.carChk <= 0 && this.floor === 0) { this.carChk = 0.2; this.tryClimb(); }
    if (this.lost > (stealthy ? 6 : 16) * (g.diff ? g.diff.lose : 1)) { this.state = 'investigate'; this.wander.x = tx; this.wander.z = tz; this.noiseT = 0; }
  }
  updateAttack(dt) {
    if (this.kind === 'bloater') { this.state = 'chase'; this.winding = false; return; }   // a bomber never attacks: it goes off
    const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt); const d = Math.hypot(P.x - this.p.x, P.z - this.p.z), big = this.big;
    if (this.winding) {
      this.windT -= dt; if (big) this.smashT += dt;
      if (this.windT <= 0) { this.winding = false; if (big) this.smashImpact(); else if (d <= this.reach * 1.3 && Math.abs(P.y - this.p.y) < 1.8 && this.canHit()) g.hurtPlayer(this.dmg, this.p.x, this.p.z); }
      return;
    }
    if (big) { this.smashT += dt; if (this.smashT > this.smashDur) { this.smashing = false; this.smashT = 0; } }
    if (d > this.reach * 1.25 || !this.canHit()) { this.winding = false; this.state = 'chase'; return; }
    if (this.atkCd <= 0) {
      if (big) { const wind = this.tier === 'titan' ? 1.15 : 0.8; this.atkCd = this.tier === 'titan' ? 3 : 2.2; this.winding = true; this.windT = wind + 0.1; this.smashing = true; this.smashT = 0; this.smashWind = wind; this.smashDur = wind + 0.65; g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 1.5, z: this.p.z }, rate: this.tier === 'titan' ? 0.4 : 0.6 }); }
      else { this.atkCd = this.knife ? 1.1 : 1.5; this.winding = true; this.windT = this.knife ? 0.36 : 0.45; this.attackT = 0.9; g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 1.5, z: this.p.z } }); }
    }
  }
  /** the slam of a two-arm smash: an area in front of the boss */
  smashImpact() {
    const g = this.g, P = g.player, T = this.tier === 'titan', fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), reach = T ? 5.2 : this.look === 'reaper' ? 2.9 : 2.2, cx = this.p.x + fx * reach, cz = this.p.z + fz * reach, rad = T ? 6 : this.look === 'reaper' ? 3.5 : 2.7;
    if (Math.hypot(P.x - cx, P.z - cz) <= rad && Math.abs(P.y - this.p.y) < (T ? 4 : 2.2) && g.world.los(this.p.x, this.p.y + (T ? 3 : 1.5), this.p.z, P.x, P.y + 1.1, P.z)) g.hurtPlayer(this.dmg, this.p.x, this.p.z);   // walls stop the slam
    const U = new THREE.Vector3(0, 1, 0), q = g.gore.q.particles; g.gore.dust.burst(cx, 0.2, cz, U, Math.round((T ? 16 : 8) * q) + 2, 2, T ? 9 : 6, 90, 0.7, T ? 2.6 : 1.5, 0.9, 1.8); g.gore.rubble.burst(cx, 0.2, cz, U, Math.round((T ? 22 : 10) * q) + 2, 3, 9, 80, 0.04, 0.12, 0.8, 1.6);
    g.gore.crackAt && g.gore.crackAt(cx, cz, T ? 4 : 2.2);
    if (this.look === 'butcher') { g.gore.splat({ x: cx, y: 0.05, z: cz }, { x: 0, y: 1, z: 0 }, 1.0, true); g.gore.splat({ x: cx + fx * 0.6, y: 0.05, z: cz + fz * 0.6 }, { x: 0, y: 1, z: 0 }, 0.6, true); g.audio.play('flesh', { vol: 0.9, pos: { x: cx, y: 0.3, z: cz }, rate: 0.7 }); }   // the cleaver chops
    else if (this.look === 'warden') g.gore.sparks.burst(cx, 0.3, cz, U, 14, 3, 9, 70, 0.012, 0.03, 0.2, 0.5);                       // the baton crackles
    else if (this.look === 'gravedigger') { g.gore.rubble.burst(cx, 0.2, cz, U, 18, 3, 8, 80, 0.05, 0.14, 0.8, 1.6); g.gore.dust.burst(cx, 0.2, cz, U, 10, 2, 6, 90, 0.8, 1.8, 0.9, 1.9); }   // the shovel throws up dirt
    g.audio.play('smash', { vol: 1, pos: { x: cx, y: 0.3, z: cz }, rate: T ? 0.6 : 0.9 }); const dd = Math.hypot(P.x - cx, P.z - cz); g.shake((T ? 1.6 : 0.8) * Math.max(0.25, 1 - dd / 30), 0.12); g.zombies.noise(cx, cz, 30);
    if (T) for (const c of g.world.carList) if ((c.state === 'rest') && Math.hypot(c.x - cx, c.z - cz) < rad) g.world.bumpCar(c, c.x - cx, c.z - cz, 2, 0.8);
  }

  // ---------- the titan ----------
  /** it bumps into parked cars: they either get shoved aside or flipped over */
  bumpCars() {
    const w = this.g.world; for (const c of w.carList) { if (c.state !== 'rest' || c.cd > 0) continue; const dx = c.x - this.p.x, dz = c.z - this.p.z; if (dx * dx + dz * dz < 3.3 * 3.3) w.bumpCar(c, dx, dz, 1, 0.55); }
  }
  updateTitan(dt) {
    const g = this.g, P = g.player, w = g.world;
    // THE UNFORSAKEN IS ALWAYS LOCKED ON TO YOU: it never loses you, never wanders, never goes to investigate a noise
    this.sensed = true; this.lost = 0; this.lk = { x: P.x, z: P.z };
    const f = this.hp / this.maxhp, ph = f < 0.33 ? 3 : f < 0.66 ? 2 : 1;   // three phases: it gets faster and uses its attacks more often as it is hurt
    if (ph !== this.tPhase) { if (this.tPhase) this.titanEnrage(ph); this.tPhase = ph; }
    this.speed = this.baseSpeed * (ph === 1 ? 1 : ph === 2 ? 1.12 : 1.25);
    this.carCd -= dt; this.smashCd = (this.smashCd === undefined ? 5 : this.smashCd) - dt; const dP = Math.hypot(P.x - this.p.x, P.z - this.p.z), tx = P.x, tz = P.z;
    // 1) the player hides in a building: walk up to its wall, roar for 5 seconds, then rip the whole thing off
    const B = P.alive !== false ? w.buildingAt(P.x, P.z, -0.2) : null;
    if (B) {
      const qx = clamp(this.p.x, B.x0, B.x1), qz = clamp(this.p.z, B.z0, B.z1), dB = Math.hypot(qx - this.p.x, qz - this.p.z);
      if (dB <= 4.6) { this.state = 'rip'; this.ripT = 5; this.ripB = B; this.ripPuff = 0; g.hud.banner('IT IS TEARING THE BUILDING APART - GET OUT!', 4.8, '#ff6a2a', true); g.audio.play('roar', { vol: 1, jitter: false, rate: 0.6 }); return; }
      this.chaseTo(tx, tz, this.speed, dt, true); return;
    }
    // 2) THE GROUND SMASH: it slams both fists into the ground and a crack runs across the street to you (30 damage unless you are in the air when it reaches you)
    if (this.smashCd <= 0 && dP > 5 && dP < 38 && P.floor === 0) { this.state = 'tsmash'; this.smashing = true; this.smashT = 0; this.smashWind = 1.1; this.fired = false; this.smashCd = [7.5, 5.5, 4][ph - 1] + Math.random() * 2; g.audio.play('roar', { vol: 1, jitter: false, rate: 0.5, pos: { x: this.p.x, y: 4, z: this.p.z } }); return; }
    // 3) throw a car at a player who is out in the open (any car, also the wrecks lying around: it never runs out)
    if (this.carCd <= 0 && dP > 8 && dP < 44) {
      let best = null, bd = 1e9; for (const c of w.carList) { if (c.state !== 'rest' && c.state !== 'wreck') continue; const d = Math.hypot(c.x - this.p.x, c.z - this.p.z) + (c.state === 'wreck' ? 6 : 0); if (d < 30 && d < bd) { bd = d; best = c; } }
      if (best) { this.grab = { car: best, phase: 'walk', t: 0 }; this.state = 'grab'; return; } this.carCd = 2;
    }
    this.chaseTo(tx, tz, this.speed, dt, true);
    if (dP <= this.reach && Math.abs(P.y - this.p.y) < 3 && this.canHit()) { this.state = 'attack'; this.winding = false; return; }
  }
  /** the Unforsaken is enraged (at 2/3 and 1/3 of its life): a roar, and zombies crawl out of the ground around you */
  titanEnrage(ph) {
    const g = this.g; g.hud.banner(ph === 2 ? 'THE UNFORSAKEN IS ENRAGED' : 'THE UNFORSAKEN IS FURIOUS', 3.5, '#ff3a1a', true); g.audio.play('roar', { vol: 1, jitter: false, rate: 0.45 }); g.shake(1.8, 0.1);
    this.carCd = Math.min(this.carCd, 1.5); this.smashCd = Math.min(this.smashCd, 2.5); this.flinchImmune = 99;
    for (let i = 0; i < 3 + ph * 2; i++) g.zombies.spawn('regular');
  }
  /** the ground smash: wind up (the arms go up), slam (a shockwave runs along the ground at you), recover */
  updateTSmash(dt) {
    const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt * 2); this.smashT += dt; this.walkT = 0; this.smashing = true;
    if (!this.fired && this.smashT >= this.smashWind + 0.12) { this.fired = true; g.bossfx.shockwave(this); }
    if (this.smashT >= this.smashWind + 1.0) { this.smashing = false; this.state = 'chase'; this.atkCd = 1; }
  }
  updateRip(dt) {
    const g = this.g, P = g.player, B = this.ripB; this.faceTo(B.cx, B.cz, dt);
    if (!B.alive || !g.world.buildingAt(P.x, P.z, 0.6) || g.world.buildingAt(P.x, P.z, 0.6) !== B) { if (B.alive) B.pivot.position.set(B.cx, 0, B.cz); this.state = 'chase'; return; }   // the player ran out: it gives up on the building   // the player ran out: it gives up on the building
    this.ripT -= dt; this.ripPuff -= dt;
    { const s = 0.015 + 0.09 * Math.max(0, 1 - this.ripT / 5) ** 2; B.pivot.position.set(B.cx + (Math.random() - 0.5) * s, 0, B.cz + (Math.random() - 0.5) * s); }   // the whole building trembles, more and more
    if (this.ripPuff <= 0) { this.ripPuff = 0.28; const U = new THREE.Vector3(0, 1, 0); const qx = clamp(this.p.x, B.x0, B.x1), qz = clamp(this.p.z, B.z0, B.z1); g.gore.dust.burst(qx, 0.3, qz, U, 3, 1, 4, 80, 0.8, 1.6, 0.8, 1.5); g.gore.rubble.burst(qx, 0.4, qz, U, 4, 2, 6, 80, 0.04, 0.1, 0.7, 1.4); g.shake(0.5, 0.1); g.audio.play('rumble', { vol: 0.7, pos: { x: B.cx, y: 1, z: B.cz }, jitter: false }); }
    if (this.ripT <= 0) { g.world.ripBuilding(B, this.p.x, this.p.z); this.state = 'chase'; this.carCd = Math.min(this.carCd, 2); }
  }
  updateGrab(dt) {
    const g = this.g, P = g.player, w = g.world, G = this.grab; if (!G || !G.car || (G.car.state !== 'rest' && G.car.state !== 'wreck' && G.car.state !== 'carried')) { this.grab = null; this.state = 'chase'; this.carCd = 4; return; }
    const c = G.car, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (G.phase === 'walk') { this.steer(c.x, c.z, this.speed * 1.2, dt, null); this.faceTo(c.x, c.z, dt); G.t += dt; if (Math.hypot(c.x - this.p.x, c.z - this.p.z) < 3.8 || G.t > 9) { if (G.t > 9) { this.grab = null; this.state = 'chase'; this.carCd = 5; return; } G.phase = 'lift'; G.t = 0; G.x0 = c.x; G.z0 = c.z; w.grabCar(c, this); g.audio.play('crash', { vol: 0.7, pos: { x: c.x, y: 1, z: c.z }, rate: 0.7 }); } return; }
    this.faceTo(P.x, P.z, dt); G.t += dt;
    const hx = this.p.x + fx * 1.6, hz = this.p.z + fz * 1.6;
    if (G.phase === 'lift') {
      const k = smoothstep(0, 1, clamp(G.t / 1.2, 0, 1)); c.x = lerp(G.x0, hx, k); c.z = lerp(G.z0, hz, k); c.y = lerp(0, 6.4, k); c.roll = Math.sin(G.t * 9) * 0.08; c.ry += dt * 0.3; w.syncCar(c);
      if (G.t >= 1.2) { G.phase = 'throw'; G.t = 0; g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 3, z: this.p.z }, rate: 0.35 }); }
    } else if (G.phase === 'throw') {
      if (!G.thrown) { c.x = hx; c.z = hz; c.y = 6.4; w.syncCar(c); }
      if (G.t >= 0.3 && !G.thrown) { G.thrown = true; const lead = 0.5; w.throwCar(c, P.x + (P.vx || 0) * lead, P.z + (P.vz || 0) * lead, P.y + 0.8, 27); g.audio.play('whoosh', { vol: 1, pos: { x: c.x, y: 6, z: c.z } }); g.shake(0.5, 0.1); }
      if (G.t >= 0.85) { this.grab = null; this.state = 'chase'; this.carCd = (this.tPhase === 3 ? 2.5 : this.tPhase === 2 ? 3.5 : 5) + Math.random() * 2; }
    }
  }
  updateDead(dt) {
    this.deadT += dt; const g = this.g;
    if (this.sinkFlag) { this.p.y = Math.max(-2.6, this.p.y - 1.1 * dt); if (this.p.y <= -2.5) { this.state = 'gone'; this.group.visible = false; return; } }
    if (this.gibbed) { if (this.deadT > 0.4) { this.state = 'gone'; this.group.visible = false; } return; }
    if (this.p.y > 0.02) { const gy = g.world.groundAt(this.p.x, this.p.z, 0.3, this.p.y); if (this.p.y > gy + 0.01) this.p.y = Math.max(gy, this.p.y - 12 * dt); }   // killed in mid-air
    this.fall = Math.min(1, this.fall + dt / 0.65); const k = this.fall, e = k * k; let a = (Math.PI / 2) * e; if (k >= 1) a = Math.PI / 2 + Math.sin(this.deadT * 18) * 0.03 * Math.exp(-(this.deadT - 0.65) * 5);
    this.model.rotation.x = this.fallDir * a; this.model.rotation.z = this.fallRoll * e; this.model.position.y = 0.16 * e;
    if (this.shove && this.fall < 1) { this.p.x += this.shove.x * dt * (1 - k); this.p.z += this.shove.z * dt * (1 - k); this.g.world.resolve(this.p, 0.4, 0, 1); }
    this.arm[0].rotation.x = lerp(this.arm[0].rotation.x, -2.3, dt * 6); this.arm[1].rotation.x = lerp(this.arm[1].rotation.x, -1.2, dt * 6); this.arm[0].rotation.z = -0.5; this.arm[1].rotation.z = 0.7;
    this.thigh[0].rotation.x = lerp(this.thigh[0].rotation.x, 0.3, dt * 5); this.thigh[1].rotation.x = lerp(this.thigh[1].rotation.x, -0.2, dt * 5);
    if (this.poolT !== undefined) { this.poolT -= dt; if (this.poolT <= 0) { this.poolT = undefined; g.gore.poolAt(this.p.x, this.p.z, this.tier === 'titan' ? 6 : this.tier === 'boss' ? 2.4 : 1.5); } }
    if (this.deadT > 20) { this.state = 'gone'; this.group.visible = false; }
    this.syncTransform();
  }

  animate(dt) {
    this.attackT = Math.max(0, this.attackT - dt); this.flinch = Math.max(0, this.flinch - dt * 3.2);
    const sp = this.walkT, stride = clamp(sp / 3.2, 0, 1); if (sp > 0.15) this.phase += (1.6 + sp * 1.7) * dt; this.idleT = (this.idleT || 0) + dt; const it = this.idleT;
    const sw = Math.sin(this.phase) * 0.5 * stride, k1 = Math.max(0, Math.sin(this.phase + 1.2)) * 0.8 * stride, k2 = Math.max(0, Math.sin(this.phase + 1.2 + Math.PI)) * 0.8 * stride;   // (a shorter stride: at 0.66 the legs went far too wide apart)
    this.thigh[0].rotation.x = sw; this.shin[0].rotation.x = k1; this.thigh[1].rotation.x = -sw; this.shin[1].rotation.x = k2;
    const atk = this.attackT > 0 ? Math.sin((1 - this.attackT / 0.9) * Math.PI) : 0, sway = Math.sin(it * 1.7 + this.phase) * 0.12;
    const ap = -1.36 - 0.38 * atk + sway * 0.6;
    this.arm[0].rotation.set(ap + Math.sin(this.phase * 0.5) * 0.14 * stride, 0, -0.14 - atk * 0.17); this.arm[1].rotation.set(ap - Math.sin(this.phase * 0.5) * 0.14 * stride, 0, 0.14 + atk * 0.17);
    this.fore[0].rotation.x = -0.25 - 0.35 * atk; this.fore[1].rotation.x = -0.38 - 0.44 * atk;
    const lean = 0.16 + 0.17 * stride + 0.49 * atk - 0.52 * this.flinch;
    this.torso.rotation.set(lean, Math.sin(this.phase * 0.5) * 0.14 * stride, Math.sin(it * 0.8 + this.phase) * 0.05 + this.flinchSide * 0.24 * this.flinch);
    this.head.rotation.set(-lean * 0.5 + 0.1, Math.sin(it * 0.5 + this.phase) * 0.17, 0.2 + Math.sin(it * 0.9 + this.phase) * 0.1 + this.flinchSide * 0.4 * this.flinch);
    this.pelvis.position.y = 1.0 - Math.abs(Math.sin(this.phase)) * 0.035 * stride; this.pelvis.rotation.y = -Math.sin(this.phase * 0.5) * 0.1 * stride;
    if (this.carClimb && this.carClimb.phase === 'up') {   // reaching up and over
      const k = Math.sin(clamp(this.carClimb.t, 0, 1) * Math.PI); this.arm[0].rotation.x = -2.6 * k + this.arm[0].rotation.x * (1 - k); this.arm[1].rotation.x = -2.3 * k + this.arm[1].rotation.x * (1 - k); this.torso.rotation.x = 0.35 + 0.5 * k; this.thigh[0].rotation.x = -1.2 * k; this.shin[0].rotation.x = 1.3 * k;
    }
    if (this.big && this.smashing) this.bossSwing();
    tickLook(this, it);
    // ability poses: a leaper crouches and then flings itself, a howler throws its head back, a spitter rears back
    this.poseK += ((this.poseType ? 1 : 0) - this.poseK) * (1 - Math.exp(-14 * dt)); if (this.poseType) this.poseLast = this.poseType;
    const pk = this.poseK;
    if (pk > 0.01) switch (this.poseLast) {
      case 'crouch':
        this.torso.rotation.x += 0.7 * pk; this.pelvis.position.y -= 0.34 * pk;
        for (let i = 0; i < 2; i++) { this.thigh[i].rotation.x = lerp(this.thigh[i].rotation.x, -1.15, pk); this.shin[i].rotation.x = lerp(this.shin[i].rotation.x, 1.7, pk); this.arm[i].rotation.x = lerp(this.arm[i].rotation.x, -0.7, pk); }
        break;
      case 'leap':
        this.torso.rotation.x = lerp(this.torso.rotation.x, 0.75, pk);
        this.thigh[0].rotation.x = lerp(this.thigh[0].rotation.x, -0.7, pk); this.thigh[1].rotation.x = lerp(this.thigh[1].rotation.x, 0.25, pk); this.shin[0].rotation.x = lerp(this.shin[0].rotation.x, 0.9, pk); this.shin[1].rotation.x = lerp(this.shin[1].rotation.x, 0.5, pk);
        for (let i = 0; i < 2; i++) this.arm[i].rotation.x = lerp(this.arm[i].rotation.x, -2.5, pk);
        break;
      case 'howl':
        this.torso.rotation.x -= 0.55 * pk; this.head.rotation.x -= 0.95 * pk;
        for (let i = 0; i < 2; i++) { this.arm[i].rotation.x = lerp(this.arm[i].rotation.x, -2.7, pk); this.arm[i].rotation.z += (i ? 0.6 : -0.6) * pk; }
        break;
      case 'spit':
        this.torso.rotation.x -= 0.4 * pk; this.head.rotation.x -= 0.45 * pk;
        for (let i = 0; i < 2; i++) this.arm[i].rotation.x = lerp(this.arm[i].rotation.x, -0.5, pk);
        break;
    }
  }

  /** the boss attack: wind up, a fast strike, recover. The weapon rides in the right hand; its motion depends on who it is. */
  bossSwing() {
    const t = this.smashT, w = this.smashWind || 0.8, k = clamp(t / w, 0, 1), up = k * k * (3 - 2 * k), s = clamp((t - w) / 0.2, 0, 1), strike = s * s * (3 - 2 * s), rec = clamp((t - w - 0.25) / 0.4, 0, 1), back = rec * rec * (3 - 2 * rec);
    let a = up; if (t >= w) a = 1 - 1.35 * strike; if (t >= w + 0.25) a = lerp(-0.35, 0, back);      // 1 = weapon cocked right back, -0.35 = driven through
    if (this.look === 'gravedigger' && a < 0) a *= 2;      // the spade is driven right down into the ground
    if (this.look === 'reaper') {   // a wide horizontal sweep: the whole body twists
      this.torso.rotation.y = a > 0 ? 0.9 * a : 2.0 * a; this.torso.rotation.x = 0.2; this.arm[1].rotation.x = -1.5; this.arm[0].rotation.x = -1.3; this.fore[1].rotation.x = -0.35;
    } else if (this.look === 'warden') {   // a one-armed overhead blow with the baton
      this.arm[1].rotation.x = -1.36 - 1.3 * a; this.fore[1].rotation.x = -0.4 - 0.5 * Math.max(0, a); this.torso.rotation.x = 0.2 - 0.3 * a; this.arm[0].rotation.x = -1.2 - 0.4 * a;
    } else {   // titan, butcher, gravedigger: both arms up and slammed down (the weapon in the right hand)
      const th = -1.36 - 1.64 * a; this.arm[1].rotation.x = th; this.arm[0].rotation.x = this.tier === 'titan' ? th : -1.36 - 1.1 * a; this.fore[1].rotation.x = -0.35; this.torso.rotation.x = 0.16 - 0.5 * a;
      if (this.tier === 'titan') { this.arm[0].rotation.z = -0.14 - 0.3 * Math.max(0, a); this.arm[1].rotation.z = 0.14 + 0.3 * Math.max(0, a); }
    }
  }

  // ---------- special abilities of the variants ----------
  /** called from updateChase when the ability is ready: returns true if an ability started */
  ability(d) {
    if (this.tier === 'boss') return this.bossAbility(d);   // the boss specials (zextra.js)
    const g = this.g, P = g.player, w = g.world, k = this.kind; if (k !== 'leaper' && k !== 'howler' && k !== 'spitter') return false;
    if (!this.sensed || this.floor !== P.floor || this.p.y > 0.3 || this.carClimb) return false;
    if (k === 'leaper') {   // crouch (the eyes flash: your cue to move), then lunge in a straight line at where you WERE
      if (d < 5 || d > 11 || !w.los(this.p.x, this.p.y + 1.1, this.p.z, P.x, P.y + 1.1, P.z)) return false;
      this.state = 'leapwind'; this.stateT = 0.75; this.winding = false; g.audio.play('hiss', { vol: 0.9, pos: { x: this.p.x, y: 1, z: this.p.z }, rate: 1.1 }); return true;
    }
    if (k === 'howler') {   // a scream that sends every zombie around it into a rage
      if (d > 24) return false;
      this.state = 'howl'; this.stateT = 1.5; this.howled = false; this.winding = false; return true;
    }
    if (d < 5 || d > 20 || !w.los(this.p.x, this.p.y + 1.5, this.p.z, P.x, P.eyeY - 0.2, P.z)) return false;   // spitter
    this.state = 'spit'; this.stateT = 0.85; this.fired = false; this.winding = false; return true;
  }
  updateLeapWind(dt) {
    const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt * 1.5); this.stateT -= dt; this.poseType = 'crouch'; this.walkT = 0;
    this.eyeMat.color.setHex(Math.sin(this.stateT * 38) > 0 ? 0xffffff : 0xff8a00);
    if (this.stateT <= 0) {
      const dx = P.x - this.p.x, dz = P.z - this.p.z, l = Math.hypot(dx, dz) || 1; this.leapV = { x: dx / l * 13, z: dz / l * 13 }; this.yaw = Math.atan2(dx, dz);
      this.leapT = 0; this.leapHit = false; this.state = 'leap'; this.eyeMat.color.setHex(this.rage > 0 ? ENRAGE_EYE : this.eyeBase); g.audio.play('zattack', { vol: 1, pos: { x: this.p.x, y: 1.4, z: this.p.z }, rate: 1.35 });
    }
  }
  updateLeap(dt) {
    const g = this.g, P = g.player, LEAP_T = 0.55; this.leapT += dt; this.poseType = 'leap'; this.walkT = 0;
    this.p.x += this.leapV.x * dt; this.p.z += this.leapV.z * dt; this.p.y = Math.sin(clamp(this.leapT / LEAP_T, 0, 1) * Math.PI) * 1.1;
    if (!this.leapHit && Math.hypot(P.x - this.p.x, P.z - this.p.z) < 1.3 && Math.abs(P.y - this.p.y) < 1.8 && this.canHit()) { this.leapHit = true; g.hurtPlayer(Math.round(this.baseDmg * 1.6), this.p.x, this.p.z); }
    if (this.leapT >= LEAP_T || this.leapHit) { this.p.y = 0; this.state = 'recover'; this.stateT = this.leapHit ? 0.5 : 1.0; this.abCd = rand(3.5, 5.5); }   // a miss leaves it sprawled for a second: punish it
  }
  updateHowl(dt) {
    const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt); this.stateT -= dt; this.poseType = 'howl'; this.walkT = 0;
    if (!this.howled && this.stateT < 0.9) { this.howled = true; g.audio.play('roar', { vol: 1, pos: { x: this.p.x, y: 1.7, z: this.p.z }, rate: 1.5 }); g.zombies.rally(this, 26); }
    if (this.stateT <= 0) { this.state = 'chase'; this.abCd = rand(9, 12); }
  }
  updateSpit(dt) {
    const g = this.g, P = g.player; this.faceTo(P.x, P.z, dt * 1.4); this.stateT -= dt; this.poseType = 'spit'; this.walkT = 0;
    if (!this.fired && this.stateT < 0.25) { this.fired = true; g.zombies.spit(this); g.audio.play('hiss', { vol: 0.9, pos: { x: this.p.x, y: 1.5, z: this.p.z }, rate: 0.8 }); }
    if (this.stateT <= 0) { this.state = 'chase'; this.abCd = rand(3.2, 5); }
  }
  /** a bomber dies (shot, or it reached you): its dynamite goes off. Fire, shock wave and damage to you, to zombies close by, to cars and barrels (chain reactions!) */
  burst() {
    const g = this.g, c = { x: this.p.x, y: this.p.y + 1.0, z: this.p.z };
    g.gore.gibs(c, { x: 0, y: 4, z: 0 }, 12, 1.7); g.audio.play('explosion', { vol: 1, pos: c, rate: 1.3, jitter: true });
    g.combat.explode(c, 4.8, 190);
  }
}

export class ZombieManager {
  constructor(game) {
    this.g = game; this.list = []; this.spawnT = 2; this.boss = false; this.bossStarted = false; this.bossT = -1; this.introFor = -1; this.introQ = [];
    this.growPool();
    this.spits = []; this.spitFree = []; this.spitGeo = new THREE.SphereGeometry(0.13, 8, 6); this.spitMat = new THREE.MeshBasicMaterial({ color: 0x8dff3c, fog: false });   // a spitter's acid
  }
  /** (also called when the graphics preset changes) */
  growPool() { while (this.list.length < this.g.quality.maxZombies) this.list.push(new Zombie(this.g)); }
  get aliveCount() { let n = 0; for (const z of this.list) if (z.alive && !z.resident) n++; return n; }   // (zombies that live in the sewer do not count towards the wave)
  rayAll(ox, oy, oz, dx, dy, dz, maxT, out) {
    for (const z of this.list) { if (!z.alive) continue; const h = z.rayHit(ox, oy, oz, dx, dy, dz, maxT); if (h) out.push({ t: h.t, zombie: z, zone: h.zone }); }
  }
  noise(x, z, radius) { const r2 = radius * radius; for (const q of this.list) if (q.alive && (q.p.x - x) ** 2 + (q.p.z - z) ** 2 <= r2) q.alert(x, z); }
  update(dt) {
    const g = this.g; if (!g.over && !g.transition) this.spawner(dt);
    for (const z of this.list) z.update(dt);
    this.updateSpits(dt);
    // simple separation
    for (let i = 0; i < this.list.length; i++) { const a = this.list[i]; if (!a.alive) continue; for (let j = i + 1; j < this.list.length; j++) { const b = this.list[j]; if (!b.alive || a.floor !== b.floor) continue; const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, d2 = dx * dx + dz * dz; if (d2 < 0.49 && d2 > 1e-6) { const d = Math.sqrt(d2), k = (0.7 - d) * 0.5 / d; a.p.x -= dx * k; a.p.z -= dz * k; b.p.x += dx * k; b.p.z += dz * k; } } }
  }
  reset() { const g = this.g; for (const z of this.list) { z.state = 'gone'; z.group.visible = false; } this.boss = false; this.bossStarted = false; this.bossT = -1; this.spawnT = 2; this.introFor = -1; this.introQ = []; this.clearSpits(); if (g.bossfx) g.bossfx.clear(); this.spawnResidents(); }
  countKind(k) { let n = 0; for (const z of this.list) if (z.alive && z.kind === k) n++; return n; }
  /** which variant spawns next: the unlocked ones by weight (spawnMix), but never more than a few of the nasty ones alive at once */
  pickKind(lvl) {
    const mix = spawnMix(lvl), w = {}; let tot = 0;
    for (const k in mix) { const cap = MAX_ALIVE_OF[k]; w[k] = cap && this.countKind(k) >= cap ? 0 : mix[k]; tot += w[k]; }
    let r = Math.random() * tot; for (const k in w) { r -= w[k]; if (r <= 0) return k; } return 'walker';
  }
  /** start of a wave: new variants are announced and the first zombies of the wave are of that kind, so you meet them straight away */
  beginWave(lvl) {
    const g = this.g; this.introFor = lvl; this.introQ = []; const nv = newVariants(lvl);
    for (let i = 0; i < 2; i++) for (const k of nv) this.introQ.push(k);
    const hints = nv.map((k) => VARIANTS[k].hint); if (MUTATION_HINTS[lvl]) hints.push(MUTATION_HINTS[lvl]);
    hints.forEach((h, i) => setTimeout(() => { if (g.state === 'play' && g.level === lvl && g.phase === 'night' && !g.over) g.hud.popup('NEW: ' + h, '#ff9a40', 3.2); }, 2800 + i * 2000));
  }
  spawner(dt) {
    const g = this.g, lvl = g.level, maxAlive = Math.min(Math.round(aliveCap(lvl) * (g.diff ? g.diff.cap : 1)), g.quality.maxAlive), alive = this.aliveCount;
    if (g.phase !== 'night' || g.intro) return;   // (nothing spawns while you are still down in the sewer with the survivor)
    // every 5th wave: once the quota is dead the boss comes, announced by a message and a far-off roar (wave 25: The Unforsaken)
    if (isBossLevel(lvl) && this.bossStarted) {
      if (!this.boss) { this.bossT -= dt; if (this.bossT <= 0) { if (this.spawn(isTitanLevel(lvl) ? 'titan' : 'boss')) { this.boss = true; g.onBossSpawn && g.onBossSpawn(); } else this.bossT = 0.5; } }
      return;
    }
    if (g.kills + alive >= g.killsNeeded) { if (isBossLevel(lvl) && alive === 0) this.startBoss(); return; }
    if (this.introFor !== lvl) this.beginWave(lvl);
    if (alive >= maxAlive) return;
    this.spawnT -= dt; if (this.spawnT > 0) return; this.spawnT = lerp(3.0, 1.2, clamp((lvl - 1) / 24, 0, 1)) * rand(0.8, 1.2);
    const kind = this.introQ.length ? this.introQ[0] : this.pickKind(lvl);
    const z = this.spawn(kind === 'brute' ? 'strong' : 'regular', true, kind);
    if (!z) { this.spawnT = 0.4; return; }                                   // no free slot right now: try again soon, and keep the queued new variant
    if (this.introQ.length) this.introQ.shift();
    if (kind === 'walker' || kind === 'brute') {   // mutations: knives from wave 11, riot shields from wave 16
      const kn = lvl >= KNIFE_FROM ? clamp(0.2 + (lvl - KNIFE_FROM) * 0.02, 0, 0.45) : 0, sh = lvl >= SHIELD_FROM ? clamp(0.15 + (lvl - SHIELD_FROM) * 0.02, 0, 0.35) : 0;
      z.equip(Math.random() < kn, Math.random() < sh);
    }
  }
  startBoss() {
    const g = this.g, T = isTitanLevel(g.level); this.bossStarted = true; this.bossT = T ? 6.5 : 5.2;
    g.hud.banner(bossName(g.level) + ' is coming...', T ? 6 : 5, '#9a0c0c', true);   // only the last boss is The Unforsaken g.audio.play('roar', { vol: 0.9, jitter: false, rate: T ? 0.6 : 0.95 }); g.shake(T ? 6 : 4, 0.03);
  }
  /** morning: whatever is left of the night burns up in the sunlight */
  dawnBurn() {
    // morning: whatever is left of the night catches fire in the sunlight, runs around in a panic, blackens, and collapses (no more poof)
    for (const z of this.list) { if (!z.alive) continue; if (z.state === 'emerge') { z.state = 'gone'; z.group.visible = false; continue; } z.startBurning(); }
    this.boss = false; this.bossStarted = false; this.clearSpits();
  }
  /** a howler's scream: every zombie within range is enraged (faster for a while) and knows where you are */
  rally(from, radius) {
    const g = this.g, P = g.player; let n = 0;
    for (const z of this.list) {
      if (z === from || !z.alive || z.big || z.state === 'emerge' || Math.hypot(z.p.x - from.p.x, z.p.z - from.p.z) > radius) continue;
      z.rage = Math.max(z.rage, 7); z.eyeMat.color.setHex(ENRAGE_EYE); z.lk = z.lk || {}; z.lk.x = P.x; z.lk.z = P.z; if (z.state === 'idle' || z.state === 'patrol' || z.state === 'investigate') { z.state = 'chase'; z.lost = 0; } n++;
    }
    if (n) g.hud.popup('THE HORDE IS ENRAGED!', '#d45cff');
  }
  // ---------- a spitter's acid: a slow glowing ball you can dodge or hide from ----------
  spit(z) {
    const g = this.g, P = g.player, o = new THREE.Vector3(); z.head.getWorldPosition(o);
    const SPEED = 15, t = Math.hypot(P.x - o.x, P.z - o.z) / SPEED, lead = 0.5;   // it only half leads a moving target, so keep moving
    const tx = P.x + P.vel.x * t * lead, tz = P.z + P.vel.y * t * lead, ty = P.eyeY - 0.45, dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, l = Math.hypot(dx, dy, dz) || 1;
    const m = this.spitFree.pop() || (() => { const q = new THREE.Mesh(this.spitGeo, this.spitMat); g.scene.add(q); return q; })();
    m.position.copy(o); m.visible = true; this.spits.push({ m, vx: dx / l * SPEED, vy: dy / l * SPEED, vz: dz / l * SPEED, t: 0, fx: z.p.x, fz: z.p.z });
  }
  updateSpits(dt) {
    const g = this.g, P = g.player, w = g.world;
    for (let i = this.spits.length - 1; i >= 0; i--) {
      const s = this.spits[i], p = s.m.position, ox = p.x, oy = p.y, oz = p.z; s.t += dt; p.x += s.vx * dt; p.y += s.vy * dt; p.z += s.vz * dt;
      let done = false;
      if (!g.over && (P.x - p.x) ** 2 + (P.z - p.z) ** 2 < 0.55 * 0.55 && p.y > P.y - 0.1 && p.y < P.eyeY + 0.25) { g.hurtPlayer(14, s.fx, s.fz); g.audio.play('flesh', { vol: 0.8, jitter: true }); done = true; }
      else if (s.t > 3.5 || p.y < 0.05 || !w.los(ox, oy, oz, p.x, p.y, p.z)) { g.gore.dust.burst(p.x, Math.max(0.05, p.y), p.z, new THREE.Vector3(0, 1, 0), 4, 0.5, 2, 70, 0.15, 0.35, 0.5, 1); done = true; }
      if (done) { s.m.visible = false; this.spitFree.push(s.m); this.spits.splice(i, 1); }
    }
  }
  clearSpits() { for (const s of this.spits) { s.m.visible = false; this.spitFree.push(s.m); } this.spits.length = 0; }
  // Pick a spot anywhere on the walkable map: not close to the player, and (unless it is far away) not in their line of sight.
  // Some zombies come out of the ground in the middle of the map (the plaza and the streets around it), the rest at the outer edge: that share grows from 35 % to 50 % over the campaign.
  spawn(tier, ret = false, kind = 'walker') {
    const g = this.g, w = g.world, pts = w.spawn, P = g.player; if (!pts.length) return false;
    if (kind === 'sewer' && w.manholes.length && tier === 'regular') { const r = this.spawnFromManhole(ret); if (r) return r; kind = 'walker'; }   // sewer zombies come up out of the manholes
    let z = this.list.find((q) => q.state === 'gone');
    if (!z) { for (const q of this.list) if (q.state === 'dead' && q.deadT > 1.5 && (!z || q.deadT > z.deadT)) z = q; }   // no free slot: recycle the oldest corpse
    if (!z) return false;
    const big = tier === 'boss' || tier === 'titan', minD = big ? 26 : g.level >= 4 ? 12 : 15; let best = null, bs = -1, bucket = pts;
    if (!big && w.spawnInner && w.spawnInner.length && w.spawnOuter.length) bucket = Math.random() < 0.35 + 0.15 * clamp((g.level - 1) / 24, 0, 1) ? w.spawnInner : w.spawnOuter;
    for (let t = 0; t < 18; t++) {
      const c = pick(bucket), d = Math.hypot(c.x - P.x, c.z - P.z); if (d < minD || (big && w.buildingAt(c.x, c.z, 2.5))) continue; let sc = Math.min(d, 55) * rand(0.6, 1);
      if (d < 30 && w.los(P.x, P.eyeY, P.z, c.x, 1.0, c.z)) sc *= 0.15;          // right in front of the player is allowed only if it is far
      if (big) sc = d;                                                                   // boss: as far away as possible
      if (sc > bs) { bs = sc; best = c; }
    }
    if (!best) best = pick(bucket);
    z.reset(tier, best.x, best.z, kind); z.yaw = Math.atan2(P.x - best.x, P.z - best.z); z.beginEmerge(); return ret ? z : true;
  }
}

installZombieExtras(Zombie, ZombieManager);
