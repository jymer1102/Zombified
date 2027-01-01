// Zombified (web) - game controller: renderer, quality (changeable live), 25-wave campaign, day / night cycle, saves, pause / death / victory, adaptive resolution.
import * as THREE from 'three';
import { buildTextures, buildSprites } from './textures.js';
import { World } from './world.js';
import { SY } from './sewer.js';
import { GameAudio } from './audio.js';
import { Gore } from './gore.js';
import { Combat, WEAPONS } from './combat.js';
import { ZombieManager } from './zombies.js';
import { BossFx } from './bossfx.js';
import { Player, GRENADE_MAX } from './player.js';
import { Hud } from './hud.js';
import { Post } from './post.js';
import { clamp, lerp, damp } from './util.js';
import { ACTIONS, Binds, codeLabel, isReserved, LOCKABLE } from './keys.js';
import { DIFFICULTY, MAX_LEVEL, DAY_SECONDS, isBossLevel, isTitanLevel, quota, bossName, UNLOCK, GUN_LABEL } from './config.js';

if (window.__ZOMBIFIED_BLOCKED) throw new Error('Embedding blocked: email dev@jymer1102.com for permission.');   // see js/guard.js

const QUALITY = {
  low: { name: 'low', shadows: false, lights: 4, particles: 0.5, decals: 70, maxZombies: 12, maxAlive: 8, post: false, bloom: false, msaa: 0, pr: 0.8, tex: 128, shadowMap: 1024 },
  medium: { name: 'medium', shadows: true, lights: 6, particles: 1, decals: 140, maxZombies: 20, maxAlive: 12, post: true, bloom: true, msaa: 0, pr: 1, tex: 256, shadowMap: 1024 },
  high: { name: 'high', shadows: true, lights: 8, particles: 1.5, decals: 220, maxZombies: 26, maxAlive: 15, post: true, bloom: true, msaa: 4, pr: 1.5, tex: 256, shadowMap: 2048 },
};
const $ = (id) => document.getElementById(id);
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const store = { get: () => { try { return JSON.parse(localStorage.getItem('zombified.v1') || '{}'); } catch { return {}; } }, set: (o) => { try { localStorage.setItem('zombified.v1', JSON.stringify(o)); } catch { /* ignore */ } } };
const track = (name, params) => { try { if (window.zTrack) window.zTrack(name, params); } catch { /* analytics must never break the game */ } };
const waveTitle = (l) => (isTitanLevel(l) ? 'WAVE 25 - THE FINAL WAVE' : isBossLevel(l) ? 'WAVE ' + l + ' - BOSS WAVE' : 'WAVE ' + l);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// the sky: a dome that blends the starry night texture into a daytime gradient (with a sun and a warm glow at sunrise / sunset)
function buildSky(tex) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { map: { value: tex }, uD: { value: 0 }, uWarm: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float uD, uWarm; uniform vec3 uSun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
        vec3 night = texture2D(map, uv).rgb; float h = clamp(d.y, 0.0, 1.0);
        vec3 day = mix(vec3(0.62, 0.78, 0.93), vec3(0.14, 0.38, 0.78), pow(h, 0.55));
        float sd = max(dot(d, normalize(uSun)), 0.0);
        vec3 col = mix(night, day, uD);
        col += vec3(1.0, 0.5, 0.2) * uWarm * (pow(sd, 3.0) * 0.9 + (1.0 - h) * 0.25 * pow(sd, 0.6));
        col += vec3(1.0, 0.93, 0.75) * pow(sd, 900.0) * 6.0 * uD;
        col += vec3(1.0, 0.85, 0.6) * pow(sd, 40.0) * 0.5 * uD;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 16), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}

class Game {
  constructor() {
    this.save = store.get(); this.setDifficulty(this.save.difficulty || 'normal'); const url = new URLSearchParams(location.search);
    this.qualityChoice = url.get('q') || this.save.quality || 'auto';
    this.quality = { ...QUALITY[Game.resolveQuality(this.qualityChoice)] };   // our own copy: setQuality() changes it in place, so everything that holds a reference sees the new values
    this.texRes = this.quality.tex;
    const canvas = $('c'); this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });   // antialias is a context setting that can not change later, so it stays on for every preset
    const r = this.renderer; r.shadowMap.enabled = this.quality.shadows; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = this.save.exposure || 1.15;
    this.pr = Math.min(window.devicePixelRatio || 1, this.quality.pr); this.prMax = this.pr;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.03, 300); this.scene.add(this.camera);
    this.T = buildTextures(this.quality.tex); this.S = buildSprites(); this.sky = buildSky(this.S.sky); this.scene.add(this.sky); this.scene.fog = new THREE.FogExp2(0x0a0f18, 0.014);
    this.hemi = new THREE.HemisphereLight(0x3a4a78, 0x1a1410, 0.55); this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x9db4ff, 1.4); this.moon.castShadow = this.quality.shadows; this.moon.shadow.mapSize.set(this.quality.shadowMap, this.quality.shadowMap);
    const sc = this.moon.shadow.camera; sc.left = sc.bottom = -42; sc.right = sc.top = 42; sc.near = 1; sc.far = 140; this.moon.shadow.bias = -0.0005; this.moon.shadow.normalBias = 0.04; this.scene.add(this.moon, this.moon.target);
    const sk = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t ? t.map : null, bumpMap: t ? t.bump : null, roughness: 0.8, ...o });
    const shirts = this.T.zShirt.map((t) => sk(t, { bumpScale: 0.8 })), pants = this.T.zPants.map((t) => sk(t, { bumpScale: 0.8 }));
    this.zmats = { skin: this.T.zSkin.map((t) => sk(t, { roughness: 0.5, bumpScale: 0.9 })), face: this.T.zFace.map((t) => sk(t, { roughness: 0.5, bumpScale: 0.9 })), shirts, pants, cloth: shirts[0], pantsMat: pants[0], rubber: new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.9 }) };
    this.audio = new GameAudio(); this.audio.setVolume(this.save.volume ?? 0.8); this.hud = new Hud(); this.hud.camera = this.camera;
    this.time = 0; this.tick = 0; this.level = 1; this.score = 0; this.health = 100; this.kills = 0; this.killsNeeded = quota(1); this.over = false; this.paused = true; this.transition = false; this.state = 'menu';
    this.phase = 'night'; this.cycle = null; this.dayAmt = 0; this.nightFog = 0.014; this.nightMoon = 1.4; this.supplyT = 45; this.saveT = 0;
    this.flowT = 0; this.flow0 = null; this.flow1 = null; this.flowS = null; this.sewerAlerted = false; this.armor = 0; this.underground = false; this.intro = false;
    this.player = new Player(this); this.player.sens = this.save.sens ?? 2; this.combat = new Combat(this); this.zombies = new ZombieManager(this); this.bossfx = new BossFx(this);
    this.post = new Post(r, this.scene, this.camera, this.player, this.quality); this.resize(); addEventListener('resize', () => this.resize());
    this.frameTimes = []; this.last = performance.now(); this.menuT = 0;
    this.hud.onSkip = () => this.skipDay();
  }

  /** 'auto' | 'low' | 'medium' | 'high' -> the name of a preset */
  static resolveQuality(choice) {
    if (choice === 'auto') return ((navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4) ? 'low' : 'medium';
    return QUALITY[choice] ? choice : 'medium';
  }
  /** Change the graphics preset while the game is running (no page reload). Shadows, lights, resolution, post-processing, particle amounts and the zombie limits
   *  change right away; texture detail and the car-window mirrors are rebuilt with the next wave. */
  setQuality(choice) {
    const q = QUALITY[Game.resolveQuality(choice)]; this.qualityChoice = choice; Object.assign(this.quality, q);
    const r = this.renderer; r.shadowMap.enabled = q.shadows; this.moon.castShadow = q.shadows; this.moon.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    if (this.moon.shadow.map) { this.moon.shadow.map.dispose(); this.moon.shadow.map = null; }
    this.player.lamp.castShadow = q.shadows;
    this.prMax = Math.min(window.devicePixelRatio || 1, q.pr); this.pr = this.prMax; this.frameTimes.length = 0;
    if (this.world) this.world.setLightCount(q.lights);
    this.zombies.growPool();
    this.post.rebuild(); this.resize();
    this.scene.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true; });   // shadows / light count changed: shaders are rebuilt
    this.applyDay(this.dayAmt, this.dayWarm || 0, this.dayUp !== false);   // the colour grade pass is new
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.post) this.post.setSize(w, h, this.pr);
  }
  shake(d, a) { this.player.shake(d, a); }
  addScore(n) { this.score = Math.max(0, this.score + n); }
  heal(n) { const was = this.health; this.health = Math.min(100, this.health + n); this.hud.health(this.health, 100); this.hud.popup('+' + Math.round(this.health - was) + ' HEALTH', '#6dff8a'); }

  // ---------------- campaign save: level, money and loadout (weapons + ammo) ----------------
  get campaign() { const c = this.save.campaign; if (c && c.level >= 1 && c.level <= MAX_LEVEL) return c; if ((this.save.best || 1) > 1 && !c) return { level: Math.min(this.save.best, MAX_LEVEL), money: 0, loadout: null }; return null; }
  saveCampaign(level) { this.save.campaign = { level, money: Math.round(this.score), loadout: this.player.snapshot(), at: Date.now() }; this.save.best = Math.max(this.save.best || 1, level); store.set(this.save); }
  clearCampaign() { delete this.save.campaign; this.save.best = 1; store.set(this.save); }

  // ---------------- daylight ----------------
  /** d: 0 = night, 1 = full day. warm: sunrise / sunset glow. up: sun on its way up (sunrise side) or down */
  applyDay(d, warm, up = true) {
    this.dayAmt = d; this.dayWarm = warm; this.dayUp = up; const L = (a, b) => a + (b - a) * d, c = new THREE.Color();
    this.hemi.color.setHex(0x3a4a78).lerp(c.setHex(0x9cc4ff), d); this.hemi.groundColor.setHex(0x1a1410).lerp(c.setHex(0x6a5e48), d); this.hemi.intensity = L(0.55, 1.15);
    this.moon.color.setHex(0x9db4ff).lerp(c.setHex(0xfff2dc), d).lerp(c.setHex(0xffa060), warm * 0.8); this.moon.intensity = L(this.nightMoon, 2.4);
    this.scene.fog.color.setHex(0x0a0f18).lerp(c.setHex(0xa9c0d8), d).lerp(c.setHex(0xd9915a), warm * 0.45); this.scene.fog.density = L(this.nightFog, 0.0065);
    const el = d * 1.25 + 0.05, az = up ? 1.1 : -1.1, sx = Math.cos(el) * Math.sin(az), sy = Math.sin(el), sz = Math.cos(el) * Math.cos(az);
    this.sky.material.uniforms.uD.value = d; this.sky.material.uniforms.uWarm.value = warm; this.sky.material.uniforms.uSun.value.set(sx, Math.max(0.02, sy), sz); this.sunDir = [sx, sy, sz];
    if (this.world) this.world.dayAmt = d;
    const gr = this.post && this.post.grade; if (gr) gr.uniforms.sat.value = L(0.86, 1.02);
    // the difficulty changes how dark the night is: Easy sees a lot, Nightmare nothing but the flashlight, the street lamps and the car lights
    { const D = this.diff || DIFFICULTY.normal; this.hemi.intensity *= D.ambient; this.moon.intensity *= D.ambient; this.scene.fog.density *= D.fog; if (D.ambient === 0) { this.hemi.color.setHex(0x000000); this.hemi.groundColor.setHex(0x000000); }
      const pu = this.post && this.post.grade && this.post.grade.uniforms; if (pu && pu.vig) { pu.vig.value = 0.32 * D.vignette; pu.grain.value = 0.045 * D.grain; } }
    if (this.underground) {   // down in the sewer it is always night: no sun or moon, a little cold green ambient, thick damp air
      this.hemi.color.setHex(0x4a6a58); this.hemi.groundColor.setHex(0x0c100c); this.hemi.intensity = 0.06; this.moon.intensity = 0; this.scene.fog.color.setHex(0x0b110d); this.scene.fog.density = 0.032;
    }
  }
  /** Easy / Normal / Hard / Nightmare (see DIFFICULTY in config.js). Read live by the zombies, the spawner and the lighting. */
  setDifficulty(name) { this.diffName = DIFFICULTY[name] ? name : 'normal'; this.diff = DIFFICULTY[this.diffName]; this.save.difficulty = this.diffName; if (this.world && this.scene && this.hemi) { this.applyDay(this.dayAmt || 0, this.dayWarm || 0, this.dayUp !== false); } }
  /** called every frame by the player: true while below the street */
  setUnderground(flag) { if (flag === this.underground) return; this.underground = flag; this.applyDay(this.dayAmt || 0, this.dayWarm || 0, this.dayUp !== false); if (this.world) this.world.dayAmt = this.dayAmt || 0; }
  /** the dying survivor has said his last words: show the way out */
  /** Sewer zombies are in the tunnels from the very first level, but they only come for you once you have talked to the survivor (he is dead) or started up the ladder. */
  onSewerAlert() { if (this.sewerAlerted) return; this.sewerAlerted = true; if (this.level === 1) setTimeout(() => { if (this.state === 'play' && this.player.floor < 1) this.zombies.spawnResidents(true); }, 2500); }
  onSurvivorDied() { this.onSewerAlert(); setTimeout(() => { if (this.state === 'play') this.hud.banner('CLIMB THE LADDER', 3.2, '#c9b890'); }, 2600); setTimeout(() => { if (this.state === 'play') this.hud.popup('PRESS E TO CLIMB THE LADDER, THEN HOLD E TO PUSH THE COVER OPEN', '#c9b890'); }, 4200); }
  onEnterSewer() { this.hud.popup('THE SEWERS', '#9fb090'); }
  onLeaveSewer() { if (this.intro) { this.intro = false; this.hud.banner(waveTitle(this.level), 3, '#c01818'); } }
  /** the day timeline: sunrise (0 - 7 s), full daylight, sunset (last 7 s) */
  dayStep(t) { const rise = sstep(0, 7, t), set = 1 - sstep(DAY_SECONDS - 7, DAY_SECONDS, t), d = Math.min(rise, set), up = t < DAY_SECONDS / 2; return { d, warm: Math.sin(Math.PI * clamp(d / 0.7, 0, 1)) * 0.95, up }; }

  // ---------------- level flow ----------------
  async buildWorld(level) {
    if (this.texRes !== this.quality.tex) { this.T = buildTextures(this.quality.tex); this.texRes = this.quality.tex; }   // texture detail was changed in the settings
    if (this.world) this.world.dispose();
    this.world = new World(this.scene, this.T, this.S, level, this.quality); this.world.game = this;
    if (!this.gore) this.gore = new Gore(this.scene, this.world, this.S, this.quality, this.audio); this.gore.reset(this.world);
    const t = clamp((level - 1) / (MAX_LEVEL - 1), 0, 1); this.nightFog = lerp(0.012, 0.022, t); this.nightMoon = lerp(1.5, 0.9, t); this.applyDay(0, 0);
    for (const it of this.world.interiors) this.gore.splatAround({ x: it.x, y: 1, z: it.z }, 7, 6, 0.6, 1.6);
    this.world.update(0.0001, 0, this.camera, { x: 0, y: 1, z: 0 }); this.world.bakeMirror(this.renderer, 0, 0);   // High: car windows become mirrors
    this.hud.mmDirty = true;
  }
  async startMenu() {
    await this.buildWorld(1); this.state = 'menu'; this.paused = true; this.phase = 'night'; this.cycle = null; this.player.vm.pistol.g.visible = false; $('loading').classList.add('hidden'); $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); document.body.classList.remove('in-game');
  }
  /** mode: 'new' (fresh loadout, no money) | 'continue' (loadout and money from the save) */
  async startLevel(level, mode = 'continue') {
    $('loading').classList.remove('hidden'); $('loadtext').textContent = 'Generating wave ' + level + '...'; await frame();
    this.level = level; this.state = 'play'; this.over = false; this.transition = false; this.health = 100; this.kills = 0; this.killsNeeded = Math.max(5, Math.round(quota(level) * this.diff.quota)); this.phase = 'night'; this.cycle = null;
    await this.buildWorld(level); this.zombies.reset(); this.combat.grenades.length = 0; this.combat.rockets.forEach((r) => this.scene.remove(r.m)); this.combat.rockets.length = 0;
    const P = this.player, camp = this.campaign;
    if (mode === 'new' || !camp) { this.score = 0; P.restore({ owned: { knife: true }, ammo: {}, grenades: 2 }); }
    else { this.score = camp.money || 0; P.restore(camp.loadout || { owned: { knife: true }, ammo: {}, grenades: 2 }); }
    this.sewerAlerted = false; const got = P.grantForLevel(level); this.hud.armor(this.armor); this.underground = false;
    if (level === 1 && this.world.survivor) { P.reset(2.4, SY, -43.6, 0.8); this.intro = true; this.setUnderground(true); }   // the game starts in the sewer, with the dying survivor
    else { this.intro = false; P.reset(this.world.playerStart.x, 0, this.world.playerStart.z, Math.PI); this.setUnderground(false); }
    P.updateCamera(0.0001);
    this.world.refreshStores(level, P.owned); this.world.refreshDrops(level, P.owned); this.supplyT = 45;
    this.saveCampaign(level);   // checkpoint: dying (or quitting) in this level brings you back here with this money and loadout
    this.flow0 = this.flow1 = this.flowS = null; this.flowT = 0; $('loading').classList.add('hidden'); $('hud').classList.remove('hidden'); $('menu').classList.add('hidden'); $('death').classList.add('hidden'); document.body.classList.add('in-game');
    this.hud.banner(waveTitle(level), 3, '#c01818'); this.hud.health(this.health, 100); if (isTitanLevel(level)) setTimeout(() => { if (this.state === 'play') this.hud.popup('THE SEWERS ARE FLOODED - YOU CAN NOT USE THEM', '#6aa8c8'); }, 3500);
    if (got.length) setTimeout(() => this.hud.popup('NEW WEAPON: ' + GUN_LABEL[got[got.length - 1]], '#ffd24a'), 1600);
    track('level_start', { level }); await frame(); this.lock();
    this.starting = false; if (this.player.locked) this.lockedOnce = true; if (!this.player.locked && document.pointerLockElement !== this.canvas) setTimeout(() => { if (this.state === 'play' && !this.player.locked && !this.over && $('pause').classList.contains('hidden')) $('clickplay').classList.remove('hidden'); }, 400);
  }
  lock() { try { const r = this.canvas.requestPointerLock && this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* needs a click */ } }

  /** the wave is over (quota reached / boss dead): a short pause, then sunrise */
  complete(final, boss) {
    if (this.transition || this.over) return; this.transition = true; this.audio.play('level', { vol: 0.9, jitter: false }); track(final ? 'game_complete' : 'level_complete', { level: this.level });
    if (final) { this.clearCampaign(); this.save.wins = (this.save.wins || 0) + 1; store.set(this.save); this.startVictory(boss); return; }
    this.hud.banner('WAVE ' + this.level + ' SURVIVED', 3.2, '#c01818'); setTimeout(() => { if (this.state === 'play' && !this.over) this.beginDay(); }, 3000);
  }
  /** sunrise: whatever is left of the night burns up, new supplies appear, the next weapon (if any) is handed out. About 30 seconds to get ready. */
  beginDay() {
    const P = this.player, next = this.level + 1; this.transition = false; this.phase = 'day'; this.cycle = { t: 0, fast: false }; this.zombies.dawnBurn(); this.combat.grenades.length = 0;
    const got = P.grantForLevel(next); this.world.resetBarrels(); this.world.refreshStores(next, P.owned); this.world.refreshDrops(next, P.owned); this.hud.mmDirty = true;
    this.hud.banner('DAWN BREAKS', 3, '#ffd27a'); if (got.length) setTimeout(() => this.hud.popup('NEW WEAPON: ' + GUN_LABEL[got[got.length - 1]], '#ffd24a'), 1200);
    this.saveCampaign(next); this.saveT = 3; this.audio.play('pickup', { vol: 0.5, jitter: false });
  }
  skipDay() { if (this.phase !== 'day' || !this.cycle || this.cycle.t >= DAY_SECONDS - 7) return; this.cycle.t = DAY_SECONDS - 7; this.cycle.fast = true; this.hud.popup('SKIPPING THE DAY', '#ffd27a'); }
  /** sunset is over: the next night starts */
  startNight() {
    this.level++; this.kills = 0; this.killsNeeded = Math.max(5, Math.round(quota(this.level) * this.diff.quota)); this.phase = 'night'; this.cycle = null; this.applyDay(0, 0); this.zombies.reset(); this.supplyT = 45;
    this.hud.banner(waveTitle(this.level), 3.2, '#c01818'); this.audio.play('roar', { vol: 0.35, jitter: false, rate: 1.1 });
    this.saveCampaign(this.level); track('level_start', { level: this.level });
  }
  onBossSpawn() { this.supplyT = 40; if (isTitanLevel(this.level)) this.hud.popup('SUPPLY DROPS INCOMING EVERY 45 SECONDS', '#ffd24a'); }
  /** blood on the soles: anything that walks through a puddle leaves prints (see Gore.foot) */
  updateFootprints(dt) {
    const P = this.player, G = this.gore; if (!G || !G.foot) return;
    if (this.state === 'play' && P.floor >= 0 && !P.ladder) G.foot(P, P.x, P.y, P.z, P.grounded, false, dt);
    for (const z of this.zombies.list) { if (!z.alive || z.floor !== 0 || z.state === 'emerge' || z.underground) continue; G.foot(z, z.p.x, z.p.y, z.p.z, z.p.y < 0.06 && z.walkT > 0.4, true, dt); }
  }
  hurtPlayer(dmg, x, z, fall, bypass = false) {
    if (this.over || this.transition || this.state !== 'play' || dmg <= 0) return;
    if (this.armor > 0 && !bypass) {   // the vest takes the hit first
      const a = Math.min(this.armor, dmg); this.armor -= a; dmg -= a; this.hud.armor(this.armor); this.audio.play('clank', { vol: 0.5, rate: 1.3, jitter: true }); this.shake(0.2, 0.1);
      if (this.armor <= 0) this.hud.popup('ARMOR DESTROYED', '#ff8a50'); if (dmg <= 0.01) return;
    }
    this.health -= dmg; this.shake(0.25, 0.15); this.hud.hurt(1); this.hud.splat(dmg >= 25 ? 3 : 1); this.hud.health(this.health, 100); this.audio.play('flesh', { vol: 0.9, rate: 0.7, jitter: false });
    if (this.health <= 0) this.die();
  }
  die() {
    this.over = true; this.audio.play('over', { vol: 1, jitter: false }); this.hud.banner('YOU DIED', 4, '#b01010'); this.player.dying = 1.1; track('player_death', { level: this.level }); setTimeout(() => this.toMenu(), 3800);
  }
  onKill(z, head) {
    if (this.over || this.transition) return; this.kills++; this.addScore(100 + (head ? 50 : 0) + (z.tier === 'strong' ? 100 : 0) + (z.tier === 'boss' ? 1000 + this.level * 100 : 0) + (z.tier === 'titan' ? 10000 : 0) + (z.knife || z.shieldHp > 0 ? 25 : 0));
    if (z.tier === 'titan') this.complete(true, z);                                      // wave 25 ends when The Unforsaken dies
    else if (z.tier === 'boss') this.complete(false);                                 // waves 5, 10, 15, 20: the boss comes once the quota is dead
    else if (!isBossLevel(this.level) && this.kills >= this.killsNeeded) this.complete(false);
  }

  // ---------------- the victory: The Unforsaken falls ----------------
  /** The Unforsaken is dead. A slow-motion finale (real time, about 12 s): it is blown apart by a chain of explosions, the sun comes up, whatever is left of the horde burns,
   *  fireworks go off over the street, and the banners come in one after the other. Then back to the menu. */
  startVictory(boss) {
    this.victory = { t: 0, boss: boss || null, nextBang: 0.1, nextFw: 2.2, burned: false, finale: false, b1: false, b2: false, b3: false }; this.timeScale = 0.18;
    this.audio.play('explosion', { vol: 1, jitter: false, rate: 0.6 }); this.audio.play('roar', { vol: 0.8, jitter: false, rate: 0.45 }); this.shake(2.6, 0.12);
    this.hud.banner('THE UNFORSAKEN HAS FALLEN', 4.5, '#c01818', true); this.flash('#ffffff', 0.85, 1.6);
  }
  flash(color, alpha, secs) {
    const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:60;opacity:' + alpha + ';background:' + color + ';transition:opacity ' + secs + 's ease-out';
    document.body.appendChild(f); requestAnimationFrame(() => requestAnimationFrame(() => { f.style.opacity = '0'; })); setTimeout(() => f.remove(), secs * 1000 + 200);
  }
  updateVictory(dt) {
    const V = this.victory, P = this.player, B = V.boss, U = new THREE.Vector3(0, 1, 0), G = this.gore; V.t += dt; const t = V.t;
    this.timeScale = t < 0.7 ? 0.18 : lerp(0.18, 1, clamp((t - 0.7) / 2.8, 0, 1) ** 2);                                    // slow motion, easing back to normal speed
    // sunrise: the night is over
    if (t > 1.4) { const s = this.dayStep(clamp((t - 1.4) * 0.95, 0, 7)); this.applyDay(s.d, s.warm, s.up); }
    // a chain of explosions rolls along the body
    if (B && t < 2.7 && t >= V.nextBang) {
      V.nextBang = t + 0.17 + Math.random() * 0.12; const along = (Math.random() * 6.5) * (B.fallDir || 1), fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
      const c = { x: B.p.x + fx * along + (Math.random() - 0.5) * 3, y: 0.4 + Math.random() * 2.6, z: B.p.z + fz * along + (Math.random() - 0.5) * 3 };
      G.explosion(c, 3.5); G.fire.burst(c.x, c.y, c.z, U, 8, 2, 7, 90, 1.5, 3.5, 0.8, 1.6); this.shake(1.1, 0.1);
    }
    // the last blast tears it apart
    if (B && t >= 2.7 && !V.finale) {
      V.finale = true; const cx = B.p.x + Math.sin(B.yaw) * 3 * (B.fallDir || 1), cz = B.p.z + Math.cos(B.yaw) * 3 * (B.fallDir || 1), c = { x: cx, y: 1.2, z: cz };
      B.group.visible = false; B.state = 'gone'; G.gibs(c, { x: 0, y: 9, z: 0 }, 40, 3); for (let i = 0; i < 3; i++) G.explosion({ x: cx + (Math.random() - 0.5) * 5, y: 1 + Math.random() * 2, z: cz + (Math.random() - 0.5) * 5 }, 5);
      G.fire.burst(cx, 0.5, cz, U, 60, 3, 12, 40, 2.5, 5, 1.6, 3.2); G.sparks.burst(cx, 1, cz, U, 200, 8, 30, 60, 0.02, 0.06, 1, 2.2); G.smoke.burst(cx, 1, cz, U, 40, 1, 5, 60, 3, 6, 3, 6);
      this.audio.play('explosion', { vol: 1, jitter: false, rate: 0.5 }); this.audio.play('rumble', { vol: 1, jitter: false }); this.shake(3.4, 0.14); this.flash('#ff9a40', 0.7, 1.8);
    }
    // whatever is left of the night burns off with the sunrise
    if (t >= 3.2 && !V.burned) { V.burned = true; this.zombies.dawnBurn(); this.audio.play('pickup', { vol: 0.5, jitter: false }); }
    // fireworks over the street
    if (t >= V.nextFw && t < 10) {
      V.nextFw = t + 0.32 + Math.random() * 0.4; const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 26, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, y = 24 + Math.random() * 18;
      G.sparks.burst(x, y, z, U, 90, 7, 17, 180, 0.07, 0.13, 1.3, 2.4); G.fire.burst(x, y, z, U, 6, 1, 4, 180, 1.2, 2.2, 0.5, 0.9); this.audio.play('explosion', { vol: 0.35, pos: { x, y, z }, rate: 1.5 + Math.random() * 0.5 });
    }
    if (t >= 4.2 && !V.b1) { V.b1 = true; this.hud.banner('YOU SURVIVED', 6, '#ffd27a', true); this.audio.play('level', { vol: 0.9, jitter: false }); }
    if (t >= 8.2 && !V.b2) { V.b2 = true; this.hud.popup('KILLS ' + this.kills + '   SCORE ' + this.score, '#ffd27a'); }
    if (t >= 12.5 && !V.b3) { V.b3 = true; this.victory = null; this.timeScale = 1; this.toMenu(); }
  }
  toMenu() {
    this.victory = null; this.timeScale = 1; this.state = 'menu'; if (document.pointerLockElement) document.exitPointerLock(); this.player.dying = 0; this.over = false; this.transition = false; this.score = 0; this.phase = 'night'; this.cycle = null;
    $('pause').classList.add('hidden'); $('death').classList.add('hidden'); this.zombies.reset(); this.hud.prompt(''); this.startMenu(); this.refreshMenu && this.refreshMenu();
  }

  // ---------------- frame ----------------
  updateFlow(dt) {
    this.flowT -= dt; if (this.flowT > 0) return; this.flowT = 0.35; const nav = this.world.nav, P = this.player;
    if (P.floor === 0) { this.flow0 = nav.bfs(nav.bz, nav.freeNear(nav.bz, P.x, P.z)); this.flow1 = null; this.flowS = null; }
    else if (P.floor < 0) { this.flowS = nav.bfs(nav.bS, nav.freeNear(nav.bS, P.x, P.z)); this.flow0 = this.flow1 = null; }   // you are in the sewer: the zombies down there follow this
    else { this.flow1 = nav.bfs(nav.b1, nav.freeNear(nav.b1, P.x, P.z)); this.flow0 = null; this.flowS = null; }
  }
  updateHud(dt) {
    const P = this.player, W = WEAPONS[P.cur], h = this.hud;
    if (P.cur === 'knife') h.ammo('--', 'KNIFE', false); else { const a = P.ammo[P.cur]; h.ammo(P.reloading > 0 ? 'RELOADING' : `${a.clip} <small>/ ${a.res}</small>`, W.name, a.clip === 0 && P.reloading <= 0); }
    let boss = null; const B = this.zombies.list.find((z) => z.alive && z.big), bn = bossName(this.level).toUpperCase();   // only the last boss is The Unforsaken; the four before it have their own names
    if (B) boss = bn + '  ' + Math.max(1, Math.ceil((B.hp / B.maxhp) * 100)) + '%'; else if (this.zombies.bossStarted) boss = bn;
    if (this.phase === 'day') boss = 'DAYBREAK';
    h.grenades(P.grenades, GRENADE_MAX); h.stats(this.level, this.kills, this.killsNeeded, this.score, boss); h.stamina(P.stamina / 100, P.staminaCd > 0);
    h.weaponBar(P, P.binds); h.reloadRing(P.reloading > 0 ? 1 - P.reloading / Math.max(0.01, P.reloadTotal) : 0);
    h.spread(P.currentSpread(W), P.keys.aim && P.cur !== 'knife', P.cur === 'knife', P.scoped, P.scopeAmt, P.cur);
    h.day(this.phase === 'day' && this.cycle && this.cycle.t < DAY_SECONDS - 7, this.cycle ? DAY_SECONDS - this.cycle.t : 0, P.binds.label('skipDay')); h.minimap(this); h.stealth(P.stance > 0 && !P.lampOn && !(P.revealT > 0));
    h.update(dt, this);
  }
  /** one step of the running game (everything except drawing); the loop calls it every frame */
  stepSim(dt) {
    const P = this.player;
    this.time += dt;
        if (this.phase === 'day' && this.cycle) {   // the daylight break: sunrise, ~30 s of daylight, sunset
          this.cycle.t += dt * (this.cycle.fast ? 3 : 1); const s = this.dayStep(Math.min(this.cycle.t, DAY_SECONDS)); this.applyDay(s.d, s.warm, s.up);
          this.saveT -= dt; if (this.saveT <= 0) { this.saveT = 3; this.saveCampaign(this.level + 1); }
          if (this.cycle.t >= DAY_SECONDS) this.startNight();
        }
        if (this.tick % 120 === 0) this.world.refreshStores(this.level, P.owned);   // keeps the store plaques in line with your ammo
        P.update(dt); this.world.update(dt, this.time, this.camera, { x: P.x, y: P.y + 1, z: P.z }); this.updateFlow(dt); this.zombies.update(dt); this.bossfx.update(dt); this.updateFootprints(dt); this.combat.update(dt); this.gore.update(dt, this.camera);
        if (this.zombies.boss && isTitanLevel(this.level) && !this.over) { this.supplyT -= dt; if (this.supplyT <= 0) { this.supplyT = 45; this.world.refreshDrops(this.level, P.owned); this.hud.popup('SUPPLY DROP', '#ffd24a'); } }   // the titan fight would be unwinnable without ammo
        this.updateHud(dt);
        if (this.dayAmt > 0.02 && this.sunDir) this.moon.position.set(P.x + this.sunDir[0] * 60, Math.max(8, this.sunDir[1] * 60), P.z + this.sunDir[2] * 60); else this.moon.position.set(P.x - 30, 50, P.z - 22);
        this.moon.target.position.set(P.x, 0, P.z);
  }
  loop(now) {
    requestAnimationFrame((n) => this.loop(n)); let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.tick++;
    this.frameTimes.push(dt); if (this.frameTimes.length >= 90) this.adapt();
    const P = this.player; this.sky.position.copy(this.camera.position);
    if (this.state === 'play' && this.world) {
      this.paused = !P.locked;
      if (!this.paused) {
        this.stepSim(dt * (this.timeScale || 1)); if (this.victory) this.updateVictory(dt);   // (the victory sequence runs in real time, the game around it in slow motion)
      } else { this.world.update(0.0001, this.time, this.camera, { x: P.x, y: P.y + 1, z: P.z }); P.updateCamera(0.0001); P.updateWeapons(0.0001, false); }   // the 'click to play' screen shows the real spawn view
      P.vm[P.cur].g.visible = !this.over && (P.cur !== 'sniper' || P.scopeAmt <= 0.5);
    } else if (this.world) {   // main menu: cinematic orbit
      this.menuT += dt * 0.05; this.camera.position.set(Math.cos(this.menuT) * 38, 6.5 + Math.sin(this.menuT * 1.7) * 1.5, Math.sin(this.menuT) * 38); this.camera.lookAt(0, 2.5, 0); this.camera.updateMatrixWorld();
      this.world.update(dt, this.menuT * 20, this.camera, { x: 0, y: 1, z: 0 }); this.gore.update(dt, this.camera); for (const k of Object.keys(P.vm)) P.vm[k].g.visible = false; this.moon.position.set(-30, 50, -22); this.moon.target.position.set(0, 0, 0);
    }
    this.post.render(dt, now * 0.001);
  }
  adapt() {
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length; this.frameTimes.length = 0; let pr = this.pr;
    if (avg > 0.024 && pr > 0.5) pr = Math.max(0.5, pr - 0.1); else if (avg < 0.0145 && pr < this.prMax) pr = Math.min(this.prMax, pr + 0.1);
    if (pr !== this.pr) { this.pr = pr; this.resize(); }
  }
}

// ---------------- boot + UI ----------------
function fail(msg) { const l = $('loading'); l.classList.remove('hidden'); $('loadtext').textContent = msg; $('loadbar').style.display = 'none'; }

async function boot() {
  if (window.__ZOMBIFIED_NO_KBM) return fail(window.ZDevice.message);   // phones, tablets, consoles: see js/device.js (same message as before)
  const test = document.createElement('canvas'); if (!(test.getContext('webgl2') || test.getContext('webgl'))) return fail('WebGL is not available in this browser.');
  let game; try { await frame(); game = new Game(); } catch (e) { console.error(e); return fail('Could not start the game: ' + e.message); }
  window.__game = game; const S = game.save, url = new URLSearchParams(location.search);

  // pointer lock handling. While a game is starting (fullscreen switch + level build) a dropped lock is NOT a pause: we just take it again.
  const showPause = () => { if (game.state === 'play' && !game.player.locked && !game.over && !game.transition && !game.starting && $('controls-screen').classList.contains('hidden') && $('settings').classList.contains('hidden')) { if (!game.lockedOnce) $('clickplay').classList.remove('hidden'); else $('pause').classList.remove('hidden'); } else if (game.player.locked) $('pause').classList.add('hidden'); };
  // (until the player has really been locked into the game once, a lost lock while joining is NOT a pause: it shows the CLICK TO PLAY screen, not the pause menu)
  document.addEventListener('pointerlockchange', () => {
    game.player.locked = document.pointerLockElement === game.canvas; if (game.player.locked) { $('clickplay').classList.add('hidden'); if (!game.starting) game.lockedOnce = true; } syncKeyboardLock();
    if (game.state === 'play' && !game.player.locked && game.starting) { setTimeout(() => { if (game.starting) game.lock(); }, 60); return; }
    showPause();
  });
  document.addEventListener('pointerlockerror', () => { if (game.state === 'play' && !game.starting) { /* wait for a click */ } });
  document.addEventListener('fullscreenchange', () => { if (game.state === 'play' && !game.player.locked && game.starting) game.lock(); syncKeyboardLock(); });
  // fallback: if the browser refused the automatic lock, any click on the game takes it (no menu in between)
  addEventListener('mousedown', () => { if (game.state === 'play' && !game.player.locked && !game.over && !game.transition && ['pause', 'settings', 'controls-screen'].every((i) => $(i).classList.contains('hidden'))) game.lock(); });

  // Ctrl is the stance key (crouch / prone / slide): in fullscreen the browser lets the game keep Ctrl+W & co., otherwise a stray Ctrl+W asks before closing the tab
  // Keyboard lock (fullscreen, Chromium): while you are playing, every key except the top row goes to the game, so Alt, the Windows key, Ctrl+W & co. do nothing else.
  // It is released whenever the game is paused, so menus, the keybind editor and F11 / F12 / Esc behave normally.
  const lockKeyboard = () => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(game.player.binds.keyboardCodes()).catch(() => {}); };
  const unlockKeyboard = () => { try { if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock(); } catch { /* optional */ } };
  const syncKeyboardLock = () => { if (document.fullscreenElement && (game.player.locked || game.starting)) lockKeyboard(); else unlockKeyboard(); };
  const play = async (level, mode) => {
    // Everything that needs the click (fullscreen, then pointer lock) happens first, before any loading, so the game opens straight into play.
    game.starting = true; game.lockedOnce = false; $('clickplay').classList.add('hidden'); $('pause').classList.add('hidden'); $('confirm').classList.add('hidden');
    try { if (!document.fullscreenElement && S.fullscreen !== false) { await document.documentElement.requestFullscreen(); lockKeyboard(); } } catch { /* optional */ }
    game.lock(); setTimeout(() => { if (game.starting && !game.player.locked) game.lock(); }, 250);
    await game.audio.init(); game.audio.resume(); game.audio.startAmbient();
    await game.startLevel(level, mode);
  };
  addEventListener('beforeunload', (e) => { if (game.state === 'play' && !game.over) { e.preventDefault(); e.returnValue = ''; } });   // safety net for a stray Ctrl+W

  // ---- menu: new game (asks first when a saved campaign would be erased) / continue ----
  const cont = $('btn-cont');
  game.refreshMenu = () => {
    const c = game.campaign; if (c) { cont.disabled = false; cont.textContent = 'CONTINUE  (WAVE ' + c.level + ' - $' + (c.money || 0) + ')'; cont.onclick = () => play(c.level, 'continue'); } else { cont.disabled = true; cont.textContent = 'CONTINUE'; cont.onclick = null; }
  };
  $('btn-new').onclick = () => {
    const c = game.campaign; if (!c || c.level <= 1 && !(c.money > 0)) { game.clearCampaign(); return play(1, 'new'); }
    $('confirm-text').textContent = 'You have a saved campaign: wave ' + c.level + ' of ' + MAX_LEVEL + ', $' + (c.money || 0) + '. Starting a new game erases it.'; $('menu').classList.add('hidden'); $('confirm').classList.remove('hidden');
  };
  $('btn-confirm-yes').onclick = () => { game.clearCampaign(); play(1, 'new'); };
  $('btn-confirm-no').onclick = () => { $('confirm').classList.add('hidden'); $('menu').classList.remove('hidden'); };
  { const sel = $('s-diff'), note = $('diff-note'), show = () => { note.textContent = game.diff.info; }; sel.value = game.diffName; show(); sel.onchange = () => { game.setDifficulty(sel.value); store.set(game.save); show(); }; }
  game.refreshMenu();
  $('btn-resume').onclick = () => { $('pause').classList.add('hidden'); game.lock(); };
  $('btn-quit').onclick = () => game.toMenu();
  let from = 'menu'; const open = (a, b) => { $(a).classList.add('hidden'); $(b).classList.remove('hidden'); from = a; };
  $('btn-settings').onclick = () => open('menu', 'settings'); $('btn-settings2').onclick = () => open('pause', 'settings'); $('btn-back').onclick = () => { $('settings').classList.add('hidden'); $(from).classList.remove('hidden'); };
  $('btn-controls').onclick = () => { renderControls(); open('menu', 'controls-screen'); }; $('btn-controls2').onclick = () => { renderControls(); open('pause', 'controls-screen'); };
  $('btn-controls-back').onclick = () => { $('controls-screen').classList.add('hidden'); $(from).classList.remove('hidden'); };
  $('btn-controls-keys').onclick = () => { $('controls-screen').classList.add('hidden'); $('settings').classList.remove('hidden'); };
  const qualityNote = () => 'Graphics: ' + game.quality.name.toUpperCase() + (game.qualityChoice === 'auto' ? ' (auto-detected)' : '');
  const vol = $('s-vol'), sens = $('s-sens'), qual = $('s-quality'), bright = $('s-bright'), fs = $('s-fs'); vol.value = S.volume ?? 0.8; sens.value = S.sens ?? 2; qual.value = game.qualityChoice; bright.value = game.renderer.toneMappingExposure; fs.checked = S.fullscreen !== false;
  const persist = () => { S.volume = +vol.value; S.sens = +sens.value; S.exposure = +bright.value; S.fullscreen = fs.checked; S.quality = qual.value; store.set(S); };
  vol.oninput = () => { game.audio.setVolume(+vol.value); persist(); }; sens.oninput = () => { game.player.sens = +sens.value; persist(); }; bright.oninput = () => { game.renderer.toneMappingExposure = +bright.value; persist(); }; fs.onchange = persist;
  qual.onchange = () => { persist(); game.setQuality(qual.value); $('quality-note').textContent = qualityNote(); };   // applied on the spot, no reload
  addEventListener('keydown', (e) => { if (game.state !== 'play' || !game.player.locked) return; const acts = game.player.binds.actionsFor(e.code); if (acts.includes('brightUp') || acts.includes('brightDown')) { game.renderer.toneMappingExposure = clamp(game.renderer.toneMappingExposure + (acts.includes('brightUp') ? 0.1 : -0.1), 0.4, 3); bright.value = game.renderer.toneMappingExposure; persist(); game.hud.popup('BRIGHTNESS ' + game.renderer.toneMappingExposure.toFixed(1), '#cfd8ff'); } });
  // ---- controls screen (reachable from the main menu and the pause menu; it replaces the hint lines that used to sit at the bottom of the screen) ----
  const binds = game.player.binds, kbEl = $('keybinds'); let listening = null;
  const GROUPS = [['MOVE', ['forward', 'back', 'left', 'right', 'sprint', 'crouch', 'jump']], ['COMBAT', ['fire', 'aim', 'reload', 'grenade', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7']], ['OTHER', ['interact', 'flashlight', 'skipDay', 'brightUp', 'brightDown']]];
  const renderControls = () => {
    const lab = Object.fromEntries(ACTIONS.map((a) => [a.id, a.label])); let h = '';
    for (const [title, ids] of GROUPS) { h += `<h3>${title}</h3>`; for (const id of ids) h += `<div class="crow"><span>${lab[id]}</span><b>${binds.labels(id)}</b></div>`; }
    h += `<h3>TIPS</h3><div class="crow"><span>Pause</span><b>Esc</b></div><div class="note">Crouch / prone / slide all use one key: tap it to crouch, hold it to go prone, press again to stand, press it while sprinting to slide. Ctrl is the default; change it in Settings > Keybinds. Playing in fullscreen keeps Ctrl+W from closing the tab.</div>`;
    $('controls-list').innerHTML = h;
  };
  // ---- keybinds editor ----
  const saveBinds = () => { S.keys = binds.toJSON(); store.set(S); renderControls(); lockKeyboard(); };
  const renderBinds = () => {
    kbEl.innerHTML = '<span class="h">ACTION</span><span class="h">PRIMARY</span><span class="h">SECONDARY</span>';
    for (const a of ACTIONS) {
      const lab = document.createElement('span'); lab.textContent = a.label; kbEl.appendChild(lab);
      for (let slot = 0; slot < 2; slot++) {
        const b = document.createElement('button'), c = binds.map[a.id][slot]; b.className = 'kb' + (c ? '' : ' empty'); b.textContent = c ? codeLabel(c) : '—';
        b.onclick = () => { stopListen(); listening = { id: a.id, slot, b }; b.classList.add('listen'); b.textContent = 'press a key...'; listening.t = performance.now(); };
        kbEl.appendChild(b);
      }
    }
  };
  const stopListen = () => { if (listening) { listening = null; renderBinds(); } };
  const assign = (code) => {
    if (!listening) return; if (code === 'Escape') return stopListen();
    if (code === 'Backspace' || code === 'Delete') binds.set(listening.id, listening.slot, null);
    else if (isReserved(code)) { listening.b.textContent = 'not allowed'; setTimeout(() => { if (listening && listening.b.textContent === 'not allowed') listening.b.textContent = 'press a key...'; }, 900); return; }   // the top row (F1-F12 ...) can not be bound
    else binds.set(listening.id, listening.slot, code);
    listening = null; saveBinds(); renderBinds();
  };
  addEventListener('keydown', (e) => { if (!listening) return; e.preventDefault(); e.stopPropagation(); assign(e.code); }, true);
  addEventListener('mousedown', (e) => { if (!listening || performance.now() - listening.t < 150) return; e.preventDefault(); e.stopPropagation(); assign('Mouse' + e.button); }, true);
  addEventListener('contextmenu', (e) => { if (listening) e.preventDefault(); });
  $('btn-keyreset').onclick = () => { binds.reset(); listening = null; saveBinds(); renderBinds(); };
  $('btn-back').addEventListener('click', stopListen); renderBinds(); renderControls();
  $('quality-note').textContent = qualityNote();
  const dl = $('btn-dl'); if (dl) fetch(dl.getAttribute('href'), { method: 'HEAD' }).then((r) => { if (!r.ok) throw new Error('missing'); }).catch(() => { dl.href = 'https://github.com/jymer1102/Zombified/archive/refs/heads/main.zip'; dl.textContent = 'DOWNLOAD PC EDITION (repo zip)'; dl.removeAttribute('download'); });
  await game.startMenu(); requestAnimationFrame((n) => { game.last = n; game.loop(n); });
  const startAt = url.get('wave') || url.get('level');   // ?wave=7 (the old ?level=7 still works)
  if (startAt) play(clamp(+startAt, 1, MAX_LEVEL), 'new');
}
boot();
