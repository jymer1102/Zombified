// DOM-based HUD (health, ammo, crosshair, hitmarkers, damage numbers, screen blood, banners).
import * as THREE from 'three';
import { clamp, rand } from './util.js';
import { bloodSplatCanvas } from './textures.js';

export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id); this.$ = $;
    this.e = { hp: $('hp'), ammo: $('ammo'), wname: $('wname'), gren: $('gren'), level: $('level'), kills: $('kills'), score: $('score'), stam: $('stam'), prompt: $('prompt'), banner: $('banner'), hm: $('hitmarker'), pop: $('popups'), nums: $('numbers'), blood: $('bloodv'), dark: $('darkv'), pulse: $('pulsev'), splats: $('splats'), cross: $('crosshair'), tip: $('tip') };
    this.floaters = []; this.free = []; this.camera = null; this.v = new THREE.Vector3(); this.flash = 0; this.persist = 0; this.pulse = 0; this.lastSpread = -1; this.cache = {}; this.splatImgs = []; this.splatPool = [];
    for (let i = 0; i < 4; i++) this.splatImgs.push(bloodSplatCanvas(256, 100 + i).toDataURL());
    this.bannerT = 0;
  }
  set(k, v, prop = 'textContent') { if (this.cache[k] !== v) { this.cache[k] = v; this.e[k][prop] = v; } }
  health(hp, max) { this.set('hp', String(Math.max(0, Math.round(hp)))); const p = hp / max; this.e.hp.style.color = p < 0.3 ? '#e02020' : ''; this.persist = p < 0.5 ? (0.55 * (1 - p / 0.5)) : 0; }
  ammo(a, sub, empty) { this.set('ammo', a, 'innerHTML'); this.set('wname', sub); this.e.ammo.style.color = empty ? '#e02020' : ''; }
  grenades(n) { this.set('gren', 'GRENADES  x' + n); }
  stats(level, kills, need, score) { this.set('level', 'LEVEL ' + level); this.set('kills', 'KILLS  ' + kills + ' / ' + need); this.set('score', '$ ' + score); }
  stamina(p) { const v = Math.round(clamp(p, 0, 1) * 100) / 100; if (this.cache.st !== v) { this.cache.st = v; this.e.stam.style.transform = `scaleX(${v})`; } }
  spread(deg, ads, knife) { const px = Math.round(6 + deg * 22); if (px !== this.lastSpread) { this.lastSpread = px; this.e.cross.style.setProperty('--gap', px + 'px'); } this.e.cross.style.opacity = knife ? 0.5 : ads ? 0.3 : 0.9; this.e.cross.classList.toggle('knife', !!knife); }
  prompt(t) { this.e.prompt.textContent = t; this.e.prompt.style.display = t ? 'block' : 'none'; }
  banner(text, secs = 3, color = '#c01818') { const b = this.e.banner; b.textContent = text; b.style.color = color; b.classList.remove('show'); void b.offsetWidth; b.style.setProperty('--dur', secs + 's'); b.classList.add('show'); }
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
