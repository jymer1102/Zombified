// DOM-based HUD (health, ammo, crosshair, hitmarkers, damage numbers, screen blood, banners).
import * as THREE from 'three';
import { clamp, rand } from './util.js';
import { bloodSplatCanvas } from './textures.js';

// tiny silhouettes for the weapon bar squares
function weaponIcon(kind) {
  const c = document.createElement('canvas'); c.width = 144; c.height = 72; const g = c.getContext('2d'); g.fillStyle = '#e6e1d4'; g.strokeStyle = '#e6e1d4'; g.lineWidth = 3; g.lineJoin = 'round';
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  if (kind === 'knife') { poly([[44, 26], [124, 32], [134, 40], [44, 44]]); g.fillRect(36, 20, 8, 30); g.fillRect(8, 26, 30, 18); g.beginPath(); g.arc(8, 35, 7, 0, 7); g.fill(); g.fillStyle = '#000'; for (let i = 0; i < 4; i++) g.fillRect(14 + i * 6, 26, 2, 18); }
  else if (kind === 'pistol') { g.fillRect(24, 18, 90, 20); g.fillRect(100, 22, 22, 12); poly([[28, 38], [58, 38], [50, 68], [26, 68]]); g.fillStyle = '#000'; g.fillRect(34, 22, 40, 3); g.fillStyle = '#e6e1d4'; g.lineWidth = 4; g.beginPath(); g.moveTo(60, 38); g.lineTo(72, 38); g.quadraticCurveTo(80, 52, 60, 52); g.stroke(); g.fillRect(28, 12, 8, 6); g.fillRect(104, 12, 6, 6); }
  else { poly([[4, 30], [38, 26], [38, 46], [8, 52]]); g.fillRect(38, 26, 52, 22); g.fillRect(88, 30, 40, 12); g.fillRect(126, 33, 14, 6); g.fillRect(46, 14, 34, 12); poly([[56, 48], [74, 48], [70, 72], [52, 72]]); g.fillRect(40, 46, 10, 22); g.fillStyle = '#000'; for (let i = 0; i < 5; i++) g.fillRect(94 + i * 7, 33, 3, 6); }
  return c;
}
const SLOTS = [['knife', 'slot1'], ['pistol', 'slot2'], ['ar', 'slot3']];

export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id); this.$ = $;
    this.e = { hp: $('hp'), ammo: $('ammo'), wname: $('wname'), gren: $('gren'), level: $('level'), kills: $('kills'), score: $('score'), stam: $('stam'), prompt: $('prompt'), banner: $('banner'), hm: $('hitmarker'), pop: $('popups'), nums: $('numbers'), blood: $('bloodv'), dark: $('darkv'), pulse: $('pulsev'), splats: $('splats'), cross: $('crosshair'), tip: $('tip') };
    this.floaters = []; this.free = []; this.camera = null; this.v = new THREE.Vector3(); this.flash = 0; this.persist = 0; this.pulse = 0; this.lastSpread = -1; this.cache = {}; this.splatImgs = []; this.splatPool = [];
    for (let i = 0; i < 4; i++) this.splatImgs.push(bloodSplatCanvas(256, 100 + i).toDataURL());
    this.bannerT = 0; this.wbar = $('wbar'); this.rring = $('rring'); this.slots = {}; this.rp = -1;
    for (const [name] of SLOTS) { const d = document.createElement('div'); d.className = 'wslot locked'; const n = document.createElement('i'), cv = weaponIcon(name), e = document.createElement('em'); d.append(n, cv, e); this.wbar.appendChild(d); this.slots[name] = { d, n, e }; }
  }
  // weapon bar: 3 squares (knife / pistol / rifle) with the key that selects each one; the selected one is highlighted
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
  grenades(n) { this.set('gren', 'GRENADES  x' + n); }
  stats(level, kills, need, score, boss) { this.set('level', 'LEVEL ' + level); this.set('kills', boss ? 'THE UNFORSAKEN' : 'KILLS  ' + kills + ' / ' + need); this.set('score', '$ ' + score); }
  stamina(p) { const v = Math.round(clamp(p, 0, 1) * 100) / 100; if (this.cache.st !== v) { this.cache.st = v; this.e.stam.style.transform = `scaleX(${v})`; } }
  spread(deg, ads, knife) { const px = Math.round(6 + deg * 22); if (px !== this.lastSpread) { this.lastSpread = px; this.e.cross.style.setProperty('--gap', px + 'px'); } this.e.cross.style.opacity = knife ? 0.5 : ads ? 0.3 : 0.9; this.e.cross.classList.toggle('knife', !!knife); }
  prompt(t) { this.e.prompt.textContent = t; this.e.prompt.style.display = t ? 'block' : 'none'; }
  banner(text, secs = 3, color = '#c01818', long = false) { const b = this.e.banner; b.textContent = text; b.style.color = color; b.classList.toggle('long', !!long); b.classList.remove('show'); void b.offsetWidth; b.style.setProperty('--dur', secs + 's'); b.classList.add('show'); }
  hitmarker(kill) { const h = this.e.hm; h.classList.remove('pop', 'kill'); void h.offsetWidth; h.classList.add('pop'); if (kill) h.classList.add('kill'); }
  popup(text, color = '#fff') { const d = document.createElement('div'); d.className = 'popup'; d.textContent = text; d.style.color = color; this.e.pop.appendChild(d); setTimeout(() => d.remove(), 1400); while (this.e.pop.children.length > 4) this.e.pop.firstChild.remove(); }
  hurt(strength = 1) { this.flash = Math.min(1, this.flash + strength); }
  damageNumber(p, dmg, head) {
    if (this.floaters.length > 28 || !this.camera) return; const el = this.free.pop() || document.createElement('div'); el.className = 'dnum' + (head ? ' head' : ''); el.textContent = Math.round(dmg); this.e.nums.appendChild(el);
    this.floaters.push({ el, p: new THREE.Vector3(p.x + rand(-0.15, 0.15), p.y + rand(-0.1, 0.1), p.z + rand(-0.15, 0.15)), t: 0 });
  }
  splat(n = 1) {
    for (let i = 0; i < n; i++) {
      let el = this.splatPool.find((s) => !s.active); if (!el) { if (this.splatPool.length > 12) return; const img = document.createElement('img'); img.className = 'splat'; el = { img, active: false, t: 0 }; this.splatPool.push(el); this.e.splats.appendChild(img); }
      el.active = true; el.t = 0; const s = img_size(); const im = el.img; im.src = this.splatImgs[(Math.random() * 4) | 0]; im.style.width = im.style.height = s + 'px'; im.style.left = rand(5, 85) + '%'; im.style.top = rand(10, 80) + '%'; im.style.transform = `translate(-50%,-50%) rotate(${rand(0, 360)}deg)`; im.style.opacity = 0.9; im.style.display = 'block';
    }
    function img_size() { return rand(260, 600) * Math.min(innerWidth, 1600) / 1600; }
  }
  update(dt, game) {
    this.flash = Math.max(0, this.flash - dt / 0.6); const a = Math.max(this.flash, this.persist); this.e.blood.style.opacity = clamp(a, 0, 1).toFixed(3);
    this.e.dark.style.opacity = clamp((1 - clamp(game.player.light * 1.2, 0, 1)) * 0.55, 0, 0.7).toFixed(3);
    const p = game.health / 100; if (p < 0.3 && p > 0 && !game.over) { this.hbT = (this.hbT || 0) - dt; if (this.hbT <= 0) { this.hbT = 0.7 + 0.8 * p / 0.3; this.pulse = 1; game.audio.play('heart', { vol: 0.8, jitter: false }); } }
    this.pulse = Math.max(0, this.pulse - dt * 2.5); this.e.pulse.style.opacity = (this.pulse * 0.5).toFixed(3);
    for (const s of this.splatPool) { if (!s.active) continue; s.t += dt; if (s.t > 5.5) { s.active = false; s.img.style.display = 'none'; continue; } s.img.style.opacity = (0.9 * (1 - s.t / 5.5)).toFixed(3); }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]; f.t += dt; if (f.t > 0.9) { f.el.remove(); this.free.push(f.el); this.floaters.splice(i, 1); continue; }
      this.v.copy(f.p); this.v.project(this.camera); if (this.v.z > 1) { f.el.style.display = 'none'; continue; } f.el.style.display = 'block';
      f.el.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * innerWidth}px, ${(-this.v.y * 0.5 + 0.5) * innerHeight - f.t * 90}px) translate(-50%,-50%)`; f.el.style.opacity = (1 - f.t / 0.9).toFixed(2);
    }
  }
}
