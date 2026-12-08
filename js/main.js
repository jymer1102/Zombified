// Zombified (web) - game controller: renderer, quality, level flow, pause / death / victory, adaptive resolution.
import * as THREE from 'three';
import { buildTextures, buildSprites } from './textures.js';
import { World } from './world.js';
import { GameAudio } from './audio.js';
import { Gore } from './gore.js';
import { Combat, WEAPONS } from './combat.js';
import { ZombieManager } from './zombies.js';
import { Player } from './player.js';
import { Hud } from './hud.js';
import { Post } from './post.js';
import { clamp, lerp, damp } from './util.js';
import { ACTIONS, Binds, codeLabel, RESERVED } from './keys.js';

const QUOTA = [10, 15, 25, 30, 50];
const QUALITY = {
  low: { name: 'low', shadows: false, lights: 4, particles: 0.5, decals: 70, maxZombies: 12, maxAlive: 8, post: false, bloom: false, msaa: 0, pr: 0.8, tex: 128, shadowMap: 1024 },
  medium: { name: 'medium', shadows: true, lights: 6, particles: 1, decals: 140, maxZombies: 20, maxAlive: 12, post: true, bloom: true, msaa: 0, pr: 1, tex: 256, shadowMap: 1024 },
  high: { name: 'high', shadows: true, lights: 8, particles: 1.5, decals: 220, maxZombies: 26, maxAlive: 15, post: true, bloom: true, msaa: 4, pr: 1.5, tex: 256, shadowMap: 2048 },
};
const $ = (id) => document.getElementById(id);
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const store = { get: () => { try { return JSON.parse(localStorage.getItem('zombified.v1') || '{}'); } catch { return {}; } }, set: (o) => { try { localStorage.setItem('zombified.v1', JSON.stringify(o)); } catch { /* ignore */ } } };

class Game {
  constructor() {
    this.save = store.get(); const url = new URLSearchParams(location.search);
    let qn = url.get('q') || this.save.quality || 'auto';
    if (qn === 'auto') qn = ((navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4) ? 'low' : 'medium';
    this.quality = QUALITY[qn] || QUALITY.medium; this.qualityChoice = url.get('q') || this.save.quality || 'auto';
    const canvas = $('c'); this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.quality.post, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer; r.shadowMap.enabled = this.quality.shadows; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = this.save.exposure || 1.15;
    this.pr = Math.min(window.devicePixelRatio || 1, this.quality.pr); this.prMax = this.pr;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.03, 300); this.scene.add(this.camera);
    this.T = buildTextures(this.quality.tex); this.S = buildSprites(); this.scene.background = this.S.sky; this.scene.fog = new THREE.FogExp2(0x0a0f18, 0.014);
    this.scene.add(new THREE.HemisphereLight(0x3a4a78, 0x1a1410, 0.55));
    this.moon = new THREE.DirectionalLight(0x9db4ff, 1.4); this.moon.castShadow = this.quality.shadows; this.moon.shadow.mapSize.set(this.quality.shadowMap, this.quality.shadowMap);
    const sc = this.moon.shadow.camera; sc.left = sc.bottom = -42; sc.right = sc.top = 42; sc.near = 1; sc.far = 140; this.moon.shadow.bias = -0.0005; this.moon.shadow.normalBias = 0.04; this.scene.add(this.moon, this.moon.target);
    const sk = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t ? t.map : null, bumpMap: t ? t.bump : null, roughness: 0.8, ...o });
    const shirts = this.T.zShirt.map((t) => sk(t, { bumpScale: 0.8 })), pants = this.T.zPants.map((t) => sk(t, { bumpScale: 0.8 }));
    this.zmats = { skin: this.T.zSkin.map((t) => sk(t, { roughness: 0.5, bumpScale: 0.9 })), shirts, pants, cloth: shirts[0], pantsMat: pants[0], rubber: new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.9 }) };
    this.audio = new GameAudio(); this.audio.setVolume(this.save.volume ?? 0.8); this.hud = new Hud(); this.hud.camera = this.camera;
    this.time = 0; this.level = 1; this.score = 0; this.health = 100; this.kills = 0; this.killsNeeded = 10; this.over = false; this.paused = true; this.transition = false; this.state = 'menu';
    this.regenT = 0; this.flowT = 0; this.flow0 = null; this.flow1 = null; this.carry = { owned: { knife: true, pistol: false, ar: false }, grenades: 2 };
    this.player = new Player(this); this.player.sens = this.save.sens ?? 2; this.combat = new Combat(this); this.zombies = new ZombieManager(this);
    this.post = new Post(r, this.scene, this.camera, this.player, this.quality); this.resize(); addEventListener('resize', () => this.resize());
    this.frameTimes = []; this.last = performance.now(); this.menuT = 0;
  }

  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.post) this.post.setSize(w, h, this.pr);
  }
  shake(d, a) { this.player.shake(d, a); }
  addScore(n) { this.score = Math.max(0, this.score + n); }

  // ---------------- level flow ----------------
  async buildWorld(level) {
    if (this.world) this.world.dispose();
    this.world = new World(this.scene, this.T, this.S, level, this.quality);
    if (!this.gore) this.gore = new Gore(this.scene, this.world, this.S, this.quality, this.audio); this.gore.reset(this.world);
    const t = clamp((level - 1) / 4, 0, 1); this.scene.fog.density = lerp(0.012, 0.024, t); this.moon.intensity = lerp(1.5, 0.85, t);
    for (const it of this.world.interiors) this.gore.splatAround({ x: it.x, y: 1, z: it.z }, 7, 6, 0.6, 1.6);
    this.world.update(0.0001, 0, this.camera, { x: 0, y: 1, z: 0 }); this.world.bakeMirror(this.renderer, 0, 0);   // High: car windows become mirrors
  }
  async startMenu() {
    await this.buildWorld(2); this.state = 'menu'; this.paused = true; this.player.vm.pistol.g.visible = false; $('loading').classList.add('hidden'); $('menu').classList.remove('hidden'); $('hud').classList.add('hidden');
  }
  async startLevel(level) {
    $('loading').classList.remove('hidden'); $('loadtext').textContent = 'Generating level ' + level + '...'; await frame();
    this.level = level; this.state = 'play'; this.over = false; this.transition = false; this.health = 100; this.kills = 0; this.killsNeeded = QUOTA[level - 1];
    await this.buildWorld(level); this.zombies.reset(); this.combat.grenades.length = 0;
    const P = this.player; P.owned = { ...this.carry.owned }; if (level >= 2) P.owned.pistol = true; if (level >= 4) P.owned.ar = true; this.carry.owned = { ...P.owned };
    P.grenades = Math.max(this.carry.grenades, 2); P.ammo.pistol.clip = 12; P.ammo.pistol.res = Math.max(P.ammo.pistol.res, 60); P.ammo.ar.clip = 30; P.ammo.ar.res = Math.max(P.ammo.ar.res, 180);
    P.cur = P.owned.ar ? 'ar' : P.owned.pistol ? 'pistol' : 'knife'; P.reset(this.world.playerStart.x, 0, this.world.playerStart.z, 0);
    this.flow0 = this.flow1 = null; this.flowT = 0; $('loading').classList.add('hidden'); $('hud').classList.remove('hidden'); $('menu').classList.add('hidden'); $('death').classList.add('hidden');
    this.hud.banner('LEVEL ' + level, 3, '#c01818'); this.hud.health(this.health, 100); await frame(); this.lock();
    this.starting = false; if (!this.player.locked && document.pointerLockElement !== this.canvas) setTimeout(() => { if (this.state === 'play' && !this.player.locked && !this.over && $('pause').classList.contains('hidden')) $('clickplay').classList.remove('hidden'); }, 400);
  }
  lock() { try { const r = this.canvas.requestPointerLock && this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* needs a click */ } }
  complete(final) {
    if (this.transition || this.over) return; this.transition = true; this.audio.play('level', { vol: 0.9, jitter: false });
    this.carry.owned = { ...this.player.owned }; this.carry.grenades = this.player.grenades; const hi = Math.max(this.save.best || 1, Math.min(this.level + 1, 5)); this.save.best = hi; store.set(this.save);
    this.hud.banner(final ? 'YOU SURVIVED' : 'LEVEL ' + this.level + ' COMPLETE', 4, final ? '#e8e8e8' : '#c01818');
    setTimeout(() => { if (final) this.toMenu(); else this.startLevel(this.level + 1); }, final ? 5000 : 3500);
  }
  hurtPlayer(dmg, x, z, fall) {
    if (this.over || this.transition || this.state !== 'play' || dmg <= 0) return;
    this.health -= dmg; this.regenT = 8; this.shake(0.25, 0.15); this.hud.hurt(1); this.hud.splat(dmg >= 25 ? 3 : 1); this.hud.health(this.health, 100); this.audio.play('flesh', { vol: 0.9, rate: 0.7, jitter: false });
    if (this.health <= 0) this.die();
  }
  die() {
    this.over = true; this.audio.play('over', { vol: 1, jitter: false }); this.hud.banner('YOU DIED', 4, '#b01010'); this.player.dying = 1.1; setTimeout(() => this.toMenu(), 3800);
  }
  onKill(z, head) {
    if (this.over || this.transition) return; this.kills++; this.addScore(100 + (head ? 50 : 0) + (z.tier === 'strong' ? 100 : 0) + (z.tier === 'boss' ? 1000 : 0));
    if (z.tier === 'boss') this.complete(true);                                    // level 5 ends when the boss dies (he only arrives once everything else is dead)
    else if (this.level < 5 && this.kills >= this.killsNeeded) this.complete(false);
  }
  toMenu() {
    this.state = 'menu'; if (document.pointerLockElement) document.exitPointerLock(); this.player.dying = 0; this.over = false; this.transition = false; this.carry = { owned: { knife: true, pistol: false, ar: false }, grenades: 2 }; this.score = 0;
    $('pause').classList.add('hidden'); $('death').classList.add('hidden'); this.zombies.reset(); this.hud.prompt(''); this.startMenu();
  }

  // ---------------- frame ----------------
  updateFlow(dt) {
    this.flowT -= dt; if (this.flowT > 0) return; this.flowT = 0.35; const nav = this.world.nav, P = this.player;
    if (P.floor === 0) { this.flow0 = nav.bfs(nav.b0, nav.freeNear(nav.b0, P.x, P.z)); this.flow1 = null; } else { this.flow1 = nav.bfs(nav.b1, nav.freeNear(nav.b1, P.x, P.z)); this.flow0 = null; }
  }
  updateHud(dt) {
    const P = this.player, W = WEAPONS[P.cur], h = this.hud;
    if (P.cur === 'knife') h.ammo('--', 'KNIFE', false); else { const a = P.ammo[P.cur]; h.ammo(P.reloading > 0 ? 'RELOADING' : `${a.clip} <small>/ ${a.res}</small>`, W.name, a.clip === 0 && P.reloading <= 0); }
    h.grenades(P.grenades); h.stats(this.level, this.kills, this.killsNeeded, this.score, this.zombies.bossStarted); h.stamina(P.stamina / 100);
    h.weaponBar(P, P.binds); h.reloadRing(P.reloading > 0 ? 1 - P.reloading / Math.max(0.01, P.reloadTotal) : 0);
    const sp = ((W.spread || 0) + P.bloom + (W.moveSpread || 0) * clamp(P.vel.length() / 7.2, 0, 1)) * (P.keys.aim ? 0.35 : 1); h.spread(sp, P.keys.aim && P.cur !== 'knife', P.cur === 'knife');
    h.update(dt, this);
  }
  loop(now) {
    requestAnimationFrame((n) => this.loop(n)); let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.frameTimes.push(dt); if (this.frameTimes.length >= 90) this.adapt();
    const P = this.player;
    if (this.state === 'play' && this.world) {
      this.paused = !P.locked;
      if (!this.paused) {
        this.time += dt; P.update(dt); this.world.update(dt, this.time, this.camera, { x: P.x, y: P.y + 1, z: P.z }); this.updateFlow(dt); this.zombies.update(dt); this.combat.update(dt); this.gore.update(dt, this.camera);
        if (!this.over && !this.transition) { this.regenT -= dt; if (this.regenT <= 0 && this.health < 100) { this.health = Math.min(100, this.health + 2 * dt); this.hud.health(this.health, 100); } }
        this.updateHud(dt); this.moon.position.set(P.x - 30, 50, P.z - 22); this.moon.target.position.set(P.x, 0, P.z);
      } else { this.world.update(0.0001, this.time, this.camera, { x: P.x, y: P.y + 1, z: P.z }); }
      P.vm[P.cur].g.visible = !this.over;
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
  const touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches; if (touch) return fail('Zombified needs a keyboard and mouse. Open it on a computer.');
  const test = document.createElement('canvas'); if (!(test.getContext('webgl2') || test.getContext('webgl'))) return fail('WebGL is not available in this browser.');
  let game; try { await frame(); game = new Game(); } catch (e) { console.error(e); return fail('Could not start the game: ' + e.message); }
  window.__game = game; const S = game.save, url = new URLSearchParams(location.search);

  // pointer lock handling. While a game is starting (fullscreen switch + level build) a dropped lock is NOT a pause: we just take it again.
  const showPause = () => { if (game.state === 'play' && !game.player.locked && !game.over && !game.transition && !game.starting) $('pause').classList.remove('hidden'); else $('pause').classList.add('hidden'); };
  document.addEventListener('pointerlockchange', () => {
    game.player.locked = document.pointerLockElement === game.canvas; if (game.player.locked) $('clickplay').classList.add('hidden');
    if (game.state === 'play' && !game.player.locked && game.starting) { setTimeout(() => { if (game.starting) game.lock(); }, 60); return; }
    showPause();
  });
  document.addEventListener('pointerlockerror', () => { if (game.state === 'play' && !game.starting) { /* wait for a click */ } });
  document.addEventListener('fullscreenchange', () => { if (game.state === 'play' && !game.player.locked && game.starting) game.lock(); });
  // fallback: if the browser refused the automatic lock, any click on the game takes it (no menu in between)
  addEventListener('mousedown', () => { if (game.state === 'play' && !game.player.locked && !game.over && !game.transition && $('pause').classList.contains('hidden') && $('settings').classList.contains('hidden')) game.lock(); });

  const lockKeyboard = () => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock([...game.player.binds.keyboardCodes(), 'KeyW', 'ControlLeft', 'ControlRight', 'Tab']).catch(() => {}); };
  const play = async (level) => {
    // Everything that needs the click (fullscreen, then pointer lock) happens first, before any loading, so the game opens straight into play.
    game.starting = true; $('clickplay').classList.add('hidden'); $('pause').classList.add('hidden');
    try { if (!document.fullscreenElement && S.fullscreen !== false) { await document.documentElement.requestFullscreen(); lockKeyboard(); } } catch { /* optional */ }
    game.lock(); setTimeout(() => { if (game.starting && !game.player.locked) game.lock(); }, 250);
    await game.audio.init(); game.audio.resume(); game.audio.startAmbient();
    await game.startLevel(level);
  };
  addEventListener('beforeunload', (e) => { if (game.state === 'play' && !game.over) { e.preventDefault(); e.returnValue = ''; } });   // safety net for a stray Ctrl+W
  $('btn-new').onclick = () => play(1);
  const best = clamp(S.best || 1, 1, 5); const cont = $('btn-cont'); if (best > 1) { cont.textContent = 'CONTINUE  (LEVEL ' + best + ')'; cont.onclick = () => play(best); } else cont.disabled = true;
  $('btn-resume').onclick = () => { $('pause').classList.add('hidden'); game.lock(); };
  $('btn-quit').onclick = () => game.toMenu();
  const open = (a, b) => { $(a).classList.add('hidden'); $(b).classList.remove('hidden'); };
  $('btn-settings').onclick = () => open('menu', 'settings'); $('btn-settings2').onclick = () => open('pause', 'settings'); $('btn-back').onclick = () => { $('settings').classList.add('hidden'); (game.state === 'play' ? $('pause') : $('menu')).classList.remove('hidden'); };
  const vol = $('s-vol'), sens = $('s-sens'), qual = $('s-quality'), bright = $('s-bright'), fs = $('s-fs'); vol.value = S.volume ?? 0.8; sens.value = S.sens ?? 2; qual.value = game.qualityChoice; bright.value = game.renderer.toneMappingExposure; fs.checked = S.fullscreen !== false;
  const persist = () => { S.volume = +vol.value; S.sens = +sens.value; S.exposure = +bright.value; S.fullscreen = fs.checked; S.quality = qual.value; store.set(S); };
  vol.oninput = () => { game.audio.setVolume(+vol.value); persist(); }; sens.oninput = () => { game.player.sens = +sens.value; persist(); }; bright.oninput = () => { game.renderer.toneMappingExposure = +bright.value; persist(); }; fs.onchange = persist;
  qual.onchange = () => { persist(); location.reload(); };
  addEventListener('keydown', (e) => { if (game.state !== 'play' || !game.player.locked) return; const acts = game.player.binds.actionsFor(e.code); if (acts.includes('brightUp') || acts.includes('brightDown')) { game.renderer.toneMappingExposure = clamp(game.renderer.toneMappingExposure + (acts.includes('brightUp') ? 0.1 : -0.1), 0.4, 3); bright.value = game.renderer.toneMappingExposure; persist(); game.hud.popup('BRIGHTNESS ' + game.renderer.toneMappingExposure.toFixed(1), '#cfd8ff'); } });
  // ---- keybinds editor ----
  const binds = game.player.binds, kbEl = $('keybinds'); let listening = null;
  const saveBinds = () => { S.keys = binds.toJSON(); store.set(S); renderHints(); lockKeyboard(); };
  const renderHints = () => {
    const L = (id) => `<b>${binds.labels(id)}</b>`;
    $('controls').innerHTML = `${L('forward')}/${L('left')}/${L('back')}/${L('right')} move &nbsp; ${L('sprint')} sprint &nbsp; ${L('crouch')} crouch (tap) · prone (hold) · press again to stand · slide while sprinting &nbsp; ${L('jump')} jump<br>${L('fire')} fire &nbsp; ${L('aim')} aim &nbsp; ${L('reload')} reload &nbsp; ${L('slot1')} knife &nbsp; ${L('slot2')} pistol &nbsp; ${L('slot3')} rifle &nbsp; ${L('grenade')} grenade &nbsp; ${L('flashlight')} flashlight &nbsp; ${L('interact')} interact`;
    $('tip').textContent = `${binds.label('forward')}${binds.label('left')}${binds.label('back')}${binds.label('right')} move · ${binds.label('sprint')} sprint · ${binds.label('crouch')} crouch/prone · ${binds.label('fire')} fire · ${binds.label('aim')} aim · ${binds.label('reload')} reload · ${binds.label('slot1')}-${binds.label('slot3')} weapons · ${binds.label('grenade')} grenade · ${binds.label('flashlight')} flashlight · ${binds.label('interact')} interact`;
  };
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
  const assign = (code) => { if (!listening) return; if (code === 'Escape') return stopListen(); if (code === 'Backspace' || code === 'Delete') binds.set(listening.id, listening.slot, null); else if (!RESERVED.has(code)) binds.set(listening.id, listening.slot, code); else return; listening = null; saveBinds(); renderBinds(); };
  addEventListener('keydown', (e) => { if (!listening) return; e.preventDefault(); e.stopPropagation(); assign(e.code); }, true);
  addEventListener('mousedown', (e) => { if (!listening || performance.now() - listening.t < 150) return; e.preventDefault(); e.stopPropagation(); assign('Mouse' + e.button); }, true);
  addEventListener('contextmenu', (e) => { if (listening) e.preventDefault(); });
  $('btn-keyreset').onclick = () => { binds.reset(); listening = null; saveBinds(); renderBinds(); };
  $('btn-back').addEventListener('click', stopListen); renderBinds(); renderHints();
  $('quality-note').textContent = 'Graphics: ' + game.quality.name.toUpperCase() + (game.qualityChoice === 'auto' ? ' (auto-detected)' : '');
  const dl = $('btn-dl'); if (dl) fetch(dl.getAttribute('href'), { method: 'HEAD' }).then((r) => { if (!r.ok) throw new Error('missing'); }).catch(() => { dl.href = 'https://github.com/jymer1102/Zombified/archive/refs/heads/main.zip'; dl.textContent = 'DOWNLOAD PC EDITION (repo zip)'; dl.removeAttribute('download'); });
  await game.startMenu(); requestAnimationFrame((n) => { game.last = n; game.loop(n); });
  if (url.get('level')) play(clamp(+url.get('level'), 1, 5));
}
boot();
