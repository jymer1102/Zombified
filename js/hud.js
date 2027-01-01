// DOM-based HUD (health, ammo, crosshair, hitmarkers, damage numbers, screen blood, banners).
import * as THREE from 'three';
import { clamp, rand } from './util.js';
import { bloodSplatCanvas } from './textures.js';
import { WEAPON_ORDER } from './config.js';

// tiny silhouettes for the weapon bar squares
function weaponIcon(kind) {
  const c = document.createElement('canvas'); c.width = 144; c.height = 72; const g = c.getContext('2d'); g.fillStyle = '#e6e1d4'; g.strokeStyle = '#e6e1d4'; g.lineWidth = 3; g.lineJoin = 'round';
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  if (kind === 'knife') { poly([[44, 26], [124, 32], [134, 40], [44, 44]]); g.fillRect(36, 20, 8, 30); g.fillRect(8, 26, 30, 18); g.beginPath(); g.arc(8, 35, 7, 0, 7); g.fill(); g.fillStyle = '#000'; for (let i = 0; i < 4; i++) g.fillRect(14 + i * 6, 26, 2, 18); }
  else if (kind === 'pistol') { g.fillRect(24, 18, 90, 20); g.fillRect(100, 22, 22, 12); poly([[28, 38], [58, 38], [50, 68], [26, 68]]); g.fillStyle = '#000'; g.fillRect(34, 22, 40, 3); g.fillStyle = '#e6e1d4'; g.lineWidth = 4; g.beginPath(); g.moveTo(60, 38); g.lineTo(72, 38); g.quadraticCurveTo(80, 52, 60, 52); g.stroke(); g.fillRect(28, 12, 8, 6); g.fillRect(104, 12, 6, 6); }
  else if (kind === 'shotgun') { poly([[2, 30], [36, 26], [40, 48], [6, 54]]); g.fillRect(36, 28, 36, 18); g.fillRect(70, 30, 66, 6); g.fillRect(70, 38, 54, 5); g.fillStyle = '#9a8a70'; g.fillRect(78, 36, 24, 10); g.fillStyle = '#e6e1d4'; poly([[44, 46], [58, 46], [54, 66], [42, 66]]); g.fillRect(134, 28, 5, 6); }
  else if (kind === 'sniper') { poly([[2, 34], [34, 30], [38, 50], [6, 56]]); g.fillRect(34, 32, 40, 16); g.fillRect(72, 36, 66, 5); g.fillRect(132, 33, 10, 11); g.fillRect(40, 18, 40, 9); g.fillRect(36, 22, 6, 12); g.fillRect(70, 22, 6, 12); g.fillRect(78, 15, 8, 15); poly([[46, 48], [60, 48], [56, 66], [44, 66]]); }
  else if (kind === 'minigun') { g.fillRect(36, 28, 38, 22); for (let i = 0; i < 4; i++) g.fillRect(72, 28 + i * 6, 66, 3); g.fillRect(70, 26, 6, 28); g.fillRect(134, 26, 6, 28); poly([[42, 50], [58, 50], [54, 68], [40, 68]]); g.fillRect(14, 34, 24, 18); g.fillRect(14, 30, 6, 6); }
  else if (kind === 'rpg') { g.fillRect(14, 30, 92, 12); poly([[2, 24], [22, 30], [22, 42], [2, 48]]); poly([[104, 32], [126, 36], [104, 40]]); g.fillRect(96, 28, 8, 16); g.fillStyle = '#b02a18'; poly([[106, 33], [140, 36], [106, 39]]); g.fillStyle = '#e6e1d4'; poly([[44, 42], [56, 42], [52, 62], [42, 62]]); g.fillRect(66, 42, 8, 14); g.fillRect(40, 22, 4, 8); }
  else { poly([[4, 30], [38, 26], [38, 46], [8, 52]]); g.fillRect(38, 26, 52, 22); g.fillRect(88, 30, 40, 12); g.fillRect(126, 33, 14, 6); g.fillRect(46, 14, 34, 12); poly([[56, 48], [74, 48], [70, 72], [52, 72]]); g.fillRect(40, 46, 10, 22); g.fillStyle = '#000'; for (let i = 0; i < 5; i++) g.fillRect(94 + i * 7, 33, 3, 6); }
  return c;
}
const SLOTS = WEAPON_ORDER.map((w, i) => [w, 'slot' + (i + 1)]);

export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id); this.$ = $;
    this.e = { hp: $('hp'), ammo: $('ammo'), wname: $('wname'), gren: $('gren'), level: $('level'), kills: $('kills'), score: $('score'), stam: $('stam'), prompt: $('prompt'), banner: $('banner'), hm: $('hitmarker'), pop: $('popups'), nums: $('numbers'), blood: $('bloodv'), dark: $('darkv'), pulse: $('pulsev'), splats: $('splats'), cross: $('crosshair'), dot: $('reddot'), scope: $('scope'), stamb: $('stambg'), daybox: $('daybox'), daytime: $('daytime'), skip: $('skipday'), mm: $('minimap'), hid: $('stealth') };
    this.mmCtx = this.e.mm.getContext('2d'); this.mmStatic = document.createElement('canvas'); this.mmStatic.width = this.mmStatic.height = 170; this.mmDirty = true; this.onSkip = null; this.e.skip.addEventListener('click', () => this.onSkip && this.onSkip());
    this.floaters = []; this.free = []; this.camera = null; this.v = new THREE.Vector3(); this.flash = 0; this.persist = 0; this.pulse = 0; this.lastSpread = -1; this.cache = {}; this.splatImgs = []; this.splatPool = [];
    // the same wet blood pictures as the blood on the ground and walls (images/art/decals), not flat painted blobs
    for (const n of ['blood_0', 'blood_1', 'blood_2', 'blood_3', 'blood_4', 'blood_wall_0', 'blood_wall_1', 'blood_wall_2']) this.splatImgs.push('images/art/decals/' + n + '.webp');
    this.initExtras();
    this.bannerT = 0; this.wbar = $('wbar'); this.rring = $('rring'); this.slots = {}; this.rp = -1;
    for (const [name] of SLOTS) { const d = document.createElement('div'); d.className = 'wslot locked'; const n = document.createElement('i'), cv = weaponIcon(name), e = document.createElement('em'); d.append(n, cv, e); this.wbar.appendChild(d); this.slots[name] = { d, n, e }; }
  }
  /** armor readout, the dialogue box (the dying survivor), and the screen overlays for a net and a death cloud */
  initExtras() {
    const root = document.getElementById('hud'); if (!root) return;
    const mk = (id, css, html = '') => { const d = document.createElement('div'); d.id = id; d.style.cssText = css; d.innerHTML = html; root.appendChild(d); return d; };
    this.armorEl = mk('armorbox', "position:absolute;left:46px;bottom:178px;font-family:var(--typed,monospace);color:#9ad0ff;letter-spacing:3px;font-size:20px;display:none;text-shadow:0 2px 4px #000;", 'ARMOR <b id="armorv" style="font-size:30px">0</b><div style="width:150px;height:6px;background:#0007;margin-top:2px"><i id="armorbar" style="display:block;height:100%;width:0;background:#6fb4ff"></i></div>');
    this.subEl = mk('subtitle', "position:absolute;left:50%;bottom:17%;transform:translateX(-50%);width:min(900px,86vw);text-align:center;font-family:var(--typed,monospace);font-size:30px;line-height:1.3;color:#f0ece0;text-shadow:0 2px 6px #000,0 0 14px #000;display:none;pointer-events:none;");
    this.netEl = mk('netv', "position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .15s;background:repeating-linear-gradient(45deg,transparent 0 22px,rgba(210,200,170,.55) 22px 25px),repeating-linear-gradient(-45deg,transparent 0 22px,rgba(210,200,170,.55) 22px 25px),radial-gradient(ellipse at center,transparent 25%,rgba(0,0,0,.65) 120%);", '<div style="position:absolute;top:30%;width:100%;text-align:center;font-family:var(--horror,serif);font-size:64px;color:#e8dcc0;text-shadow:0 0 12px #000">TRAPPED</div>');
    this.gasEl = mk('gasv', "position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .2s;background:radial-gradient(ellipse at center,rgba(0,0,0,.25) 15%,rgba(2,6,2,.95) 110%);");
  }
  armor(a) { if (!this.armorEl) return; const v = Math.max(0, Math.round(a)); if (this.cache.arm === v) return; this.cache.arm = v; this.armorEl.style.display = v > 0 ? 'block' : 'none'; document.getElementById('armorv').textContent = v; document.getElementById('armorbar').style.width = Math.min(100, v * 2) + '%'; }
  /** dialogue / subtitle text ('' hides it); `who` is the speaker's name; html allowed for the *cough* style notes */
  subtitle(who, html) { if (!this.subEl) return; const key = who + '|' + html; if (this.cache.sub === key) return; this.cache.sub = key; if (!html) { this.subEl.style.display = 'none'; return; } this.subEl.style.display = 'block'; this.subEl.innerHTML = (who ? '<div style="font-size:18px;letter-spacing:4px;color:#c9a14a;margin-bottom:4px">' + who + '</div>' : '') + html; }
  status(net, gas) { if (!this.netEl) return; const n = net ? 1 : 0, g = gas ? 1 : 0; if (this.cache.net !== n) { this.cache.net = n; this.netEl.style.opacity = n; } if (this.cache.gas !== g) { this.cache.gas = g; this.gasEl.style.opacity = g; } }
  // weapon bar: one square per weapon (knife / pistol / rifle / shotgun / sniper / RPG) with the key that selects each one; the selected one is highlighted
  weaponBar(P, binds) {
    for (const [name, act] of SLOTS) {
      const sl = this.slots[name], owned = !!P.owned[name], sel = P.cur === name, key = 'k' + name + binds.label(act), cls = 'wslot' + (owned ? '' : ' locked') + (sel ? ' sel' : '') + (owned && name !== 'knife' && P.ammo[name].clip === 0 ? ' empty' : '');
      if (this.cache['c' + name] !== cls) { this.cache['c' + name] = cls; sl.d.className = cls; } if (this.cache[key] === undefined) { this.cache[key] = 1; sl.n.textContent = binds.label(act); }
      const t = name === 'knife' || !owned ? '' : P.ammo[name].clip + '/' + P.ammo[name].res; if (this.cache['t' + name] !== t) { this.cache['t' + name] = t; sl.e.textContent = t; }
    }
  }
  // reload status circle around the crosshair (0 = hidden, otherwise 0..1 progress)
  reloadRing(p) { const v = p > 0 ? Math.round(clamp(p, 0, 1) * 100) / 100 : -1; if (v === this.rp) return; this.rp = v; this.rring.classList.toggle('on', v >= 0); if (v >= 0) this.rring.style.setProperty('--p', v); }
  set(k, v, prop = 'textContent') { if (this.cache[k] !== v) { this.cache[k] = v; this.e[k][prop] = v; } }
  health(hp, max) { this.set('hp', String(Math.max(0, Math.round(hp)))); const p = hp / max; this.e.hp.style.color = p < 0.3 ? '#e02020' : ''; this.persist = p < 0.5 ? (0.55 * (1 - p / 0.5)) : 0; }
  ammo(a, sub, empty) { this.set('ammo', a, 'innerHTML'); this.set('wname', sub); this.e.ammo.style.color = empty ? '#e02020' : ''; }
  grenades(n, max = 8) { this.set('gren', 'GRENADES  x' + n + ' / ' + max); }
  stats(level, kills, need, score, boss) { this.set('level', 'WAVE ' + level + ' / 25'); this.set('kills', boss || 'KILLS  ' + kills + ' / ' + need); this.set('score', '$ ' + score); }
  stealth(on) { if (this.cache.hid !== on) { this.cache.hid = on; this.e.hid.classList.toggle('hidden', !on); } }
  stamina(p, cooling = false) { const v = Math.round(clamp(p, 0, 1) * 100) / 100; if (this.cache.st !== v) { this.cache.st = v; this.e.stam.style.transform = `scaleX(${v})`; } if (this.cache.cool !== cooling) { this.cache.cool = cooling; this.e.stamb.classList.toggle('cool', cooling); } }
  // Crosshair. The four arrows sit a bit further apart than they used to and open up with the weapon's spread.
  // Pump shotgun: a ring shows the real pellet cone (the spread angle projected onto the screen), and the arrows sit on that ring.
  // Scoped weapons (assault rifle, sniper): while aiming down the sights the crosshair is gone; the rifle shows a red dot, the sniper the scope overlay.
  spread(deg, ads, knife, scoped = false, scopeAmt = 0, cur = '') {
    const shotgun = cur === 'shotgun' && !knife; let gap;
    if (shotgun && this.camera) { const fov = this.camera.fov * Math.PI / 180, r = Math.tan(deg * Math.PI / 180) / Math.tan(fov / 2) * innerHeight / 2; gap = Math.max(14, Math.round(r)); this.e.cross.style.setProperty('--ring', gap + 'px'); }
    else gap = Math.round(10 + deg * 26);
    if (gap !== this.lastSpread) { this.lastSpread = gap; this.e.cross.style.setProperty('--gap', gap + 'px'); }
    this.e.cross.style.opacity = scoped ? 0 : knife ? 0.5 : ads && !shotgun ? 0.3 : 0.9; this.e.cross.classList.toggle('knife', !!knife); this.e.cross.classList.toggle('shotgun', shotgun);
    const dot = scoped && cur !== 'sniper'; if (this.cache.dot !== dot) { this.cache.dot = dot; this.e.dot.style.display = dot ? 'block' : 'none'; }
    const sa = Math.round(scopeAmt * 20) / 20; if (this.cache.scope !== sa) { this.cache.scope = sa; this.e.scope.style.opacity = sa; }
  }
  /** the daylight break between two waves */
  day(on, secs, label) { if (this.cache.dayOn !== on) { this.cache.dayOn = on; this.e.daybox.classList.toggle('hidden', !on); } if (on) { const t = 'NEXT WAVE IN ' + Math.max(0, Math.ceil(secs)) + 's'; if (this.cache.dayT !== t) { this.cache.dayT = t; this.e.daytime.textContent = t; } if (this.cache.dayK !== label) { this.cache.dayK = label; this.e.skip.textContent = 'SKIP DAY  [' + label + ']'; } } }
  // ---- minimap (top right): the streets and buildings, the stores, you, and the boss when it is out ----
  minimapStatic(world) {
    const c = this.mmStatic.getContext('2d'), S = 1.7, X = (x) => 85 - x * S, Z = (z) => 85 - z * S; c.clearRect(0, 0, 170, 170);
    c.fillStyle = 'rgba(6,8,10,0.78)'; c.fillRect(0, 0, 170, 170); c.fillStyle = 'rgba(70,74,80,0.55)';
    for (const x of [-30, 0, 30]) for (const z of [-30, 0, 30]) c.fillRect(X(x + 12.5), Z(z + 12.5), 25 * S, 25 * S);   // sidewalk blocks
    for (const b of world.buildings) { if (!b.alive) continue; c.fillStyle = b.store ? (world.storeOpen ? '#c98a22' : '#6b5a38') : '#59606a'; c.fillRect(X(b.x1), Z(b.z1), (b.x1 - b.x0) * S, (b.z1 - b.z0) * S); }
    c.fillStyle = world.storeOpen ? '#c98a22' : '#6b5a38'; c.fillRect(X(7), Z(-34), 14 * S, 3.5 * S);   // the start store
    c.fillStyle = '#ffe9a8'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const st of world.stores) c.fillText('$', X(st.x), Z(st.z));
    c.strokeStyle = 'rgba(200,200,200,0.6)'; c.lineWidth = 2; c.strokeRect(1, 1, 168, 168); this.mmDirty = false;
  }
  minimap(game) {
    const w = game.world, c = this.mmCtx, P = game.player, S = 1.7; if (!w) return; if (this.mmDirty || this.mmBuildings !== w.buildings.filter((b) => b.alive).length) { this.mmBuildings = w.buildings.filter((b) => b.alive).length; this.minimapStatic(w); }
    c.clearRect(0, 0, 170, 170); c.drawImage(this.mmStatic, 0, 0);
    for (const z of game.zombies.list) if (z.alive && z.big) { const x = 85 - z.p.x * S, y = 85 - z.p.z * S, r = 5 + Math.sin(game.time * 6) * 1.5; c.fillStyle = '#ff2a1a'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); }
    const px = 85 - P.x * S, py = 85 - P.z * S, a = Math.atan2(Math.cos(P.yaw), Math.sin(P.yaw)); c.save(); c.translate(px, py); c.rotate(a);
    c.fillStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 26, -0.6, 0.6); c.closePath(); c.fill();   // where you are looking
    c.fillStyle = '#3df06a'; c.strokeStyle = '#052'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, 5); c.lineTo(-2, 0); c.lineTo(-5, -5); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
  prompt(t) { this.e.prompt.textContent = t; this.e.prompt.style.display = t ? 'block' : 'none'; }
  banner(text, secs = 3, color = '#c01818', long = false) { const b = this.e.banner; b.textContent = text; b.style.color = color; b.classList.toggle('long', !!long); b.classList.remove('show'); void b.offsetWidth; b.style.setProperty('--dur', secs + 's'); b.classList.add('show'); }
  hitmarker(kill) { const h = this.e.hm; h.classList.remove('pop', 'kill'); void h.offsetWidth; h.classList.add('pop'); if (kill) h.classList.add('kill'); }
  popup(text, color = '#fff', secs = 2.2) { const d = document.createElement('div'); d.className = 'popup'; d.textContent = text; d.style.color = color; d.style.animationDuration = secs + 's'; this.e.pop.appendChild(d); setTimeout(() => d.remove(), secs * 1000); while (this.e.pop.children.length > 4) this.e.pop.firstChild.remove(); }
  hurt(strength = 1) { this.flash = Math.min(1, this.flash + strength); }
  damageNumber(p, dmg, head) {
    if (this.floaters.length > 28 || !this.camera) return; const el = this.free.pop() || document.createElement('div'); el.className = 'dnum' + (head ? ' head' : ''); el.textContent = Math.round(dmg); this.e.nums.appendChild(el);
    this.floaters.push({ el, p: new THREE.Vector3(p.x + rand(-0.15, 0.15), p.y + rand(-0.1, 0.1), p.z + rand(-0.15, 0.15)), t: 0 });
  }
  splat(n = 1) {
    for (let i = 0; i < n; i++) {
      let el = this.splatPool.find((s) => !s.active); if (!el) { if (this.splatPool.length > 12) return; const img = document.createElement('img'); img.className = 'splat'; el = { img, active: false, t: 0, rot: 0, slide: 0 }; this.splatPool.push(el); this.e.splats.appendChild(img); }
      el.active = true; el.t = 0; const s = img_size(); const im = el.img; im.src = this.splatImgs[(Math.random() * this.splatImgs.length) | 0]; im.style.width = im.style.height = s + 'px'; im.style.left = rand(5, 85) + '%'; im.style.top = rand(10, 75) + '%'; el.rot = rand(-35, 35); el.slide = rand(14, 34); im.style.transform = `translate(-50%,-50%) rotate(${el.rot}deg)`; im.style.opacity = 0.95; im.style.display = 'block';
    }
    function img_size() { return rand(260, 600) * Math.min(innerWidth, 1600) / 1600; }
  }
  update(dt, game) {
    this.flash = Math.max(0, this.flash - dt / 0.6); const a = Math.max(this.flash, this.persist); this.e.blood.style.opacity = clamp(a, 0, 1).toFixed(3);
    this.e.dark.style.opacity = clamp((1 - clamp(game.player.light * 1.2, 0, 1)) * 0.55, 0, 0.7).toFixed(3);
    const p = game.health / 100; if (p < 0.3 && p > 0 && !game.over) { this.hbT = (this.hbT || 0) - dt; if (this.hbT <= 0) { this.hbT = 0.7 + 0.8 * p / 0.3; this.pulse = 1; game.audio.play('heart', { vol: 0.8, jitter: false }); } }
    this.pulse = Math.max(0, this.pulse - dt * 2.5); this.e.pulse.style.opacity = (this.pulse * 0.5).toFixed(3);
    for (const s of this.splatPool) { if (!s.active) continue; s.t += dt; if (s.t > 5.5) { s.active = false; s.img.style.display = 'none'; continue; } s.img.style.opacity = (0.95 * Math.min(1, (1 - s.t / 5.5) * 1.6)).toFixed(3); s.img.style.transform = `translate(-50%, calc(-50% + ${(s.t * s.slide).toFixed(1)}px)) rotate(${s.rot}deg) scaleY(${(1 + s.t * 0.035).toFixed(3)})`; }   // it runs slowly down the glass
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]; f.t += dt; if (f.t > 0.9) { f.el.remove(); this.free.push(f.el); this.floaters.splice(i, 1); continue; }
      this.v.copy(f.p); this.v.project(this.camera); if (this.v.z > 1) { f.el.style.display = 'none'; continue; } f.el.style.display = 'block';
      f.el.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * innerWidth}px, ${(-this.v.y * 0.5 + 0.5) * innerHeight - f.t * 90}px) translate(-50%,-50%)`; f.el.style.opacity = (1 - f.t / 0.9).toFixed(2);
    }
  }
}
