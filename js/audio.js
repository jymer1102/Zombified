// Fully synthesised sound effects (no audio files) + simple positional audio via WebAudio.
import { clamp, TAU } from './util.js';

class Biquad {
  constructor(sr) { this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(0, 1000, 0.707); }
  set(type, f, q) {
    f = clamp(f, 20, this.sr * 0.45); const w = TAU * f / this.sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (type === 0) { this.b0 = (1 - cs) / 2; this.b1 = 1 - cs; this.b2 = (1 - cs) / 2; }
    else if (type === 1) { this.b0 = (1 + cs) / 2; this.b1 = -(1 + cs); this.b2 = (1 + cs) / 2; }
    else { this.b0 = al; this.b1 = 0; this.b2 = -al; }
    this.a1 = -2 * cs / a0; this.a2 = (1 - al) / a0; this.b0 /= a0; this.b1 /= a0; this.b2 /= a0; return this;
  }
  p(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}

export class GameAudio {
  constructor() { this.ctx = null; this.buffers = {}; this.volume = 1; this.ready = false; this.last = {}; }

  async init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' }); const c = this.ctx;
    this.master = c.createGain(); this.comp = c.createDynamicsCompressor(); this.master.connect(this.comp); this.comp.connect(c.destination);
    this.master.gain.value = this.volume;
    this.build(); this.ready = true;
    if (c.state === 'suspended') c.resume();
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  // ---- synthesis helpers ----
  mk(seconds, fn) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * seconds), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    fn(d, sr, n); let m = 0.0001; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const g = 0.9 / m; for (let i = 0; i < n; i++) d[i] = clamp(d[i] * g, -1, 1); return b;
  }
  echo(d, sr, delay, gain, reps) { const dl = Math.floor(delay * sr); for (let r = 1; r <= reps; r++) for (let i = d.length - 1; i >= dl * r; i--) d[i] += d[i - dl * r] * Math.pow(gain, r); }

  gun(rifle) {
    return this.mk(rifle ? 0.8 : 1.0, (d, sr, n) => {
      const body = new Biquad(sr).set(0, rifle ? 2800 : 2000, 0.8), tail = new Biquad(sr).set(0, 900, 0.7), hp = new Biquad(sr).set(1, rifle ? 120 : 180, 0.7); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, nz = Math.random() * 2 - 1;
        const crack = nz * Math.exp(-t / 0.006), b = body.p(nz) * Math.exp(-t / (rifle ? 0.05 : 0.07));
        ph += TAU * ((rifle ? 45 : 55) + 110 * Math.exp(-t * 22)) / sr;
        d[i] = hp.p(crack * 0.9 + b + Math.sin(ph) * Math.exp(-t / 0.09) + tail.p(Math.random() * 2 - 1) * Math.exp(-t / 0.32) * 0.25);
      }
      this.echo(d, sr, rifle ? 0.07 : 0.09, 0.35, 3);
    });
  }
  explosion() {
    return this.mk(2.8, (d, sr, n) => {
      const f = new Biquad(sr); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr; if (i % 64 === 0) f.set(0, 100 + 2800 * Math.exp(-t * 3.2), 0.7);
        ph += TAU * (38 + 40 * Math.exp(-t * 3)) / sr;
        d[i] = f.p(Math.random() * 2 - 1) * Math.exp(-t / 0.9) * 1.1 + Math.sin(ph) * Math.exp(-t / 0.8) * 1.2 + (Math.random() * 2 - 1) * Math.exp(-t / 0.02) * 0.6;
      }
      this.echo(d, sr, 0.18, 0.3, 3);
    });
  }
  voice(dur, f0, f1, rough, fs, breath, seed) {
    return this.mk(dur, (d, sr, n) => {
      const a = new Biquad(sr).set(2, 600 * fs, 4), b = new Biquad(sr).set(2, 1100 * fs, 5), c = new Biquad(sr).set(2, 2500, 3), br = new Biquad(sr).set(2, 1800, 0.8); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = t / dur; const vib = 1 + 0.04 * Math.sin(TAU * 5.5 * t) + rough * 0.08 * (Math.random() * 2 - 1);
        ph += (f0 + (f1 - f0) * k) * vib / sr; ph -= Math.floor(ph);
        const src = (ph * 2 - 1) * 0.7 + (ph < 0.3 ? 1 : -1) * 0.3;
        if (i % 128 === 0) { a.set(2, (500 + 250 * Math.sin(k * 6 + seed)) * fs, 4); b.set(2, (900 + 300 * Math.sin(k * 4 + 1)) * fs, 5); }
        const v = a.p(src) * 1.2 + b.p(src) * 0.9 + c.p(src) * 0.3 + br.p(Math.random() * 2 - 1) * breath;
        d[i] = v * clamp(t / 0.12, 0, 1) * clamp((dur - t) / 0.3, 0, 1) * (0.75 + 0.25 * Math.sin(TAU * 3 * t + seed));
      }
    });
  }
  noiseHit(dur, lp, tau, thump) {
    return this.mk(dur, (d, sr, n) => { const f = new Biquad(sr).set(0, lp, 0.7); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (thump ? 140 - 270 * t : 0) / sr; d[i] = f.p(Math.random() * 2 - 1) * Math.exp(-t / tau) + (thump ? Math.sin(ph) * Math.exp(-t / 0.07) * 0.9 : 0); } });
  }
  tones(dur, list, tau) { // list of [freq, startSec, amp]
    return this.mk(dur, (d, sr, n) => { for (const [f, s, a] of list) for (let i = Math.floor(s * sr); i < n; i++) { const t = i / sr - s; d[i] += a * (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 2 * t)) * Math.exp(-t / tau); } });
  }
  clicks(dur, list) { // [startSec, freq]
    return this.mk(dur, (d, sr, n) => { for (const [s, fr] of list) { const f = new Biquad(sr).set(2, fr, 2); for (let i = Math.floor(s * sr); i < n && i < (s + 0.06) * sr; i++) { const t = i / sr - s; d[i] += f.p(Math.random() * 2 - 1) * Math.exp(-t / 0.012); } } });
  }

  build() {
    const B = this.buffers;
    B.pistol = this.gun(false); B.ar = this.gun(true); B.explosion = this.explosion();
    B.groan = [1, 2, 3, 4].map((s) => this.voice(1.5 + (s % 3) * 0.3, 78 + (s % 4) * 9, 58 + (s % 3) * 6, 0.7, 0.9 + (s % 3) * 0.08, 0.25, s));
    B.zattack = this.voice(0.7, 120, 85, 1.2, 1.2, 0.6, 91); B.zdeath = this.voice(1.4, 110, 40, 0.9, 0.85, 0.3, 17);
    B.flesh = [0, 1, 2].map(() => this.noiseHit(0.28, 1100, 0.05, true));
    B.impact = this.noiseHit(0.2, 2500, 0.035, false); B.impactWood = this.noiseHit(0.2, 1400, 0.04, false);
    // metal being hit (replaces the old ricochet whine: bullets no longer ricochet)
    B.clank = this.mk(0.4, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.sin(TAU * 1250 * t) * 0.5 + Math.sin(TAU * 1930 * t) * 0.35 + Math.sin(TAU * 3170 * t) * 0.2) * Math.exp(-t / 0.07) + (Math.random() * 2 - 1) * Math.exp(-t / 0.004); } });
    B.shotgun = this.mk(1.3, (d, sr, n) => {
      const body = new Biquad(sr).set(0, 1500, 0.8), tail = new Biquad(sr).set(0, 700, 0.7), hp = new Biquad(sr).set(1, 80, 0.7); let ph = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, nz = Math.random() * 2 - 1; ph += TAU * (36 + 95 * Math.exp(-t * 18)) / sr; d[i] = hp.p(nz * Math.exp(-t / 0.008) * 1.1 + body.p(nz) * Math.exp(-t / 0.11) * 1.2 + Math.sin(ph) * Math.exp(-t / 0.14) * 1.1 + tail.p(Math.random() * 2 - 1) * Math.exp(-t / 0.42) * 0.35); }
      this.echo(d, sr, 0.1, 0.35, 3);
    });
    B.sniper = this.mk(2.0, (d, sr, n) => {
      const body = new Biquad(sr).set(0, 3400, 0.8), tail = new Biquad(sr).set(0, 600, 0.7), hp = new Biquad(sr).set(1, 60, 0.7); let ph = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, nz = Math.random() * 2 - 1; ph += TAU * (30 + 70 * Math.exp(-t * 14)) / sr; d[i] = hp.p(nz * Math.exp(-t / 0.004) * 1.2 + body.p(nz) * Math.exp(-t / 0.05) + Math.sin(ph) * Math.exp(-t / 0.2) * 1.2 + tail.p(Math.random() * 2 - 1) * Math.exp(-t / 0.7) * 0.3); }
      this.echo(d, sr, 0.22, 0.45, 4);
    });
    B.rpg = this.mk(2.2, (d, sr, n) => {
      const bp = new Biquad(sr), lp = new Biquad(sr).set(0, 500, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; if (i % 64 === 0) bp.set(2, 400 + 2600 * Math.exp(-t * 3), 0.9); const nz = Math.random() * 2 - 1; d[i] = bp.p(nz) * Math.min(1, t * 40) * Math.exp(-t / 0.55) * 1.4 + lp.p(nz) * Math.exp(-t / 0.3) + Math.sin(TAU * 55 * t) * Math.exp(-t / 0.12) * 0.9; }
    });
    B.minigun = this.mk(0.3, (d, sr, n) => { const body = new Biquad(sr).set(0, 1900, 0.8), hp = new Biquad(sr).set(1, 90, 0.7); for (let i = 0; i < n; i++) { const t = i / sr, nz = Math.random() * 2 - 1; d[i] = hp.p(nz * Math.exp(-t / 0.006) + body.p(nz) * Math.exp(-t / 0.05) * 0.9 + Math.sin(TAU * (70 + 60 * Math.exp(-t * 30)) * t) * Math.exp(-t / 0.05)); } });
    B.spin = this.mk(0.7, (d, sr, n) => { const bp = new Biquad(sr); for (let i = 0; i < n; i++) { const t = i / sr; if (i % 64 === 0) bp.set(2, 180 + 700 * t / 0.7, 3); d[i] = (bp.p(Math.random() * 2 - 1) * 2.2 + Math.sin(TAU * (60 + 260 * t) * t) * 0.35) * Math.min(1, t * 6) * (1 - 0.3 * t); } });
    B.hiss = this.mk(1.4, (d, sr, n) => { const hp = new Biquad(sr).set(1, 2800, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = hp.p(Math.random() * 2 - 1) * Math.min(1, t * 20) * Math.exp(-t / 1.2) * 0.8; } });
    B.crash = this.mk(1.3, (d, sr, n) => { const lp = new Biquad(sr).set(0, 900, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = lp.p(Math.random() * 2 - 1) * Math.exp(-t / 0.18) * 1.3 + Math.sin(TAU * 62 * t) * Math.exp(-t / 0.2) + (Math.sin(TAU * 740 * t) + Math.sin(TAU * 1180 * t) * 0.7) * Math.exp(-t / 0.12) * 0.35 * (Math.random() > 0.5 ? 1 : 0.4); } });
    B.smash = this.mk(1.0, (d, sr, n) => { const lp = new Biquad(sr).set(0, 700, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = Math.sin(TAU * (52 - 20 * t) * t) * Math.exp(-t / 0.22) * 1.5 + lp.p(Math.random() * 2 - 1) * Math.exp(-t / 0.1) * 1.2; } });
    B.rumble = this.mk(1.1, (d, sr, n) => { const lp = new Biquad(sr).set(0, 160, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (lp.p(Math.random() * 2 - 1) * 3 + Math.sin(TAU * 48 * t) * 0.6) * Math.sin(Math.PI * t / 1.1); } });
    B.rip = this.mk(2.6, (d, sr, n) => { const lp = new Biquad(sr).set(0, 300, 0.7), bp = new Biquad(sr).set(2, 1100, 0.8); for (let i = 0; i < n; i++) { const t = i / sr, nz = Math.random() * 2 - 1; d[i] = lp.p(nz) * 3 * Math.exp(-t / 0.9) + bp.p(nz) * (Math.random() > 0.93 ? 1.8 : 0.3) * Math.exp(-t / 0.6) + Math.sin(TAU * (45 - 10 * t) * t) * Math.exp(-t / 0.5) * 1.4; } });
    B.whoosh = this.mk(0.9, (d, sr, n) => { const bp = new Biquad(sr); for (let i = 0; i < n; i++) { const t = i / sr; if (i % 64 === 0) bp.set(2, 300 + 1800 * Math.sin(Math.PI * t / 0.9), 0.8); d[i] = bp.p(Math.random() * 2 - 1) * Math.sin(Math.PI * t / 0.9) * 1.4; } });
    B.pump = this.clicks(0.5, [[0.03, 800], [0.2, 1500]]); B.bolt = this.clicks(0.6, [[0.05, 1100], [0.22, 2000], [0.4, 1500]]);
    B.shell = this.mk(0.5, (d, sr, n) => { [[0, 1], [0.09, 0.5], [0.16, 0.25]].forEach(([s, a]) => { for (let i = Math.floor(s * sr); i < n; i++) { const t = i / sr - s; d[i] += a * (Math.sin(TAU * 3300 * t) + 0.6 * Math.sin(TAU * 5100 * t) + 0.3 * Math.sin(TAU * 7200 * t)) * Math.exp(-t / 0.03); } }); });
    B.reload = this.clicks(1.1, [[0.05, 1800], [0.45, 900], [0.62, 2600], [0.95, 1400]]);
    B.click = this.clicks(0.1, [[0.005, 3000]]);
    B.knife = this.mk(0.32, (d, sr, n) => { const f = new Biquad(sr); for (let i = 0; i < n; i++) { const k = i / n; if (i % 64 === 0) f.set(2, 700 + 2800 * k, 1.2); d[i] = f.p(Math.random() * 2 - 1) * Math.sin(Math.PI * k); } });
    B.step = [0, 1, 2].map((s) => this.mk(0.16, (d, sr, n) => { const f = new Biquad(sr).set(0, 500 + s * 120, 0.7); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * 85 / sr; d[i] = (f.p(Math.random() * 2 - 1) * 0.9 + Math.sin(ph) * 0.5) * Math.exp(-t / 0.04); } }));
    B.heart = this.mk(0.9, (d, sr, n) => { [[0, 1], [0.26, 0.7]].forEach(([s, a]) => { for (let i = Math.floor(s * sr); i < n; i++) { const t = i / sr - s; d[i] += a * Math.sin(TAU * (55 - 20 * t) * t) * Math.exp(-t / 0.06); } }); });
    B.hit = this.tones(0.06, [[1500, 0, 1]], 0.015);
    B.pickup = this.tones(0.4, [[660, 0, 1], [880, 0.07, 1], [1320, 0.14, 1]], 0.08);
    B.buy = this.tones(0.7, [[1568, 0, 1], [2349, 0, 0.5]], 0.18);
    B.level = this.tones(2.4, [[261.6, 0, 1], [329.6, 0.18, 1], [392, 0.36, 1], [523.3, 0.54, 1]], 0.9);
    B.over = this.mk(3, (d, sr, n) => { let ph = 0; const lp = new Biquad(sr).set(0, 400, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (90 * Math.exp(-t * 0.6) + 25) / sr; d[i] = (Math.sin(ph) + 0.5 * Math.sin(ph * 1.5) + lp.p(Math.random() * 2 - 1) * 0.3) * Math.exp(-t / 1.6); } });
    // distant boss roar: a huge detuned growl, heavily low-passed with long echoes so it sounds far away
    B.roar = this.mk(4.2, (d, sr, n) => {
      const lp = new Biquad(sr).set(0, 520, 0.8), f1 = new Biquad(sr).set(2, 180, 5), f2 = new Biquad(sr).set(2, 420, 6); let ph = 0, ph2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, env = Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 1.4) / 1.1), f0 = 46 + 22 * Math.sin(Math.PI * Math.min(1, t / 2.2)) - 8 * (t / 4.2), trem = 0.65 + 0.35 * Math.sin(TAU * 17 * t + 2 * Math.sin(TAU * 3 * t));
        ph += TAU * f0 / sr; ph2 += TAU * f0 * 1.51 / sr; const saw = ((ph / TAU) % 1) * 2 - 1, src = saw * 0.7 + Math.sign(Math.sin(ph2)) * 0.25 + (Math.random() * 2 - 1) * 0.35;
        if (i % 64 === 0) { f1.set(2, 150 + 120 * Math.sin(t * 1.3), 5); f2.set(2, 380 + 200 * Math.sin(t * 0.9 + 1), 6); }
        d[i] = (lp.p(src) * 0.8 + f1.p(src) * 0.7 + f2.p(src) * 0.4) * env * trem;
      }
      this.echo(d, sr, 0.33, 0.42, 4);
    });
    // zombie tearing out of the ground: rumble + crumbling dirt + roots snapping
    B.dig = this.mk(2.6, (d, sr, n) => {
      const lp = new Biquad(sr).set(0, 260, 0.8), hp = new Biquad(sr).set(1, 700, 0.7); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, env = Math.min(1, t / 0.25) * Math.exp(-Math.max(0, t - 1.2) / 0.7); ph += TAU * (38 + 14 * Math.sin(t * 9)) / sr;
        const crumble = Math.random() < 0.012 + 0.02 * env ? (Math.random() * 2 - 1) * 1.6 : 0;
        d[i] = (lp.p(Math.random() * 2 - 1) * 1.4 + Math.sin(ph) * 0.8) * env + hp.p(crumble) * 0.9 * Math.exp(-Math.max(0, t - 0.4) / 1.4);
      }
    });
    B.ambient = this.mk(12, (d, sr, n) => {
      const lp = new Biquad(sr).set(0, 380, 0.7), lp2 = new Biquad(sr).set(0, 150, 0.7), ov = sr;
      const g = new Float32Array(n + ov);
      for (let i = 0; i < g.length; i++) { const t = i / sr, lfo = 0.6 + 0.4 * Math.sin(TAU * t / 6); const tone = Math.sin(TAU * 55 * t) * 0.5 + Math.sin(TAU * 82.5 * t) * 0.3 + Math.sin(TAU * 110.5 * t) * 0.2; g[i] = tone * lfo * 0.5 + (lp.p(Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(TAU * t / 4 + 1)) * 0.9 + lp2.p(Math.random() * 2 - 1) * 0.8) * 0.5; }
      for (let i = 0; i < n; i++) d[i] = i < ov ? g[n + i] * (1 - i / ov) + g[i] * (i / ov) : g[i];
    });
  }

  // ---- playback ----
  setListener(cam) {
    if (!this.ready) return; const l = this.ctx.listener; const p = cam.position, e = cam.matrixWorld.elements;
    const fx = -e[8], fy = -e[9], fz = -e[10], ux = e[4], uy = e[5], uz = e[6];
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz; }
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }
  play(name, o = {}) {
    if (!this.ready) return null; let buf = this.buffers[name]; if (!buf) return null; if (Array.isArray(buf)) buf = buf[Math.floor(Math.random() * buf.length)];
    const now = this.ctx.currentTime; if (o.minGap && this.last[name] && now - this.last[name] < o.minGap) return null; this.last[name] = now;
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = (o.rate || 1) * (o.jitter === false ? 1 : 1 + (Math.random() - 0.5) * 0.08);
    const g = this.ctx.createGain(); g.gain.value = o.vol === undefined ? 1 : o.vol; src.connect(g);
    if (o.pos) {
      const p = this.ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3; p.maxDistance = 90; p.rolloffFactor = 1.1;
      if (p.positionX) { p.positionX.value = o.pos.x; p.positionY.value = o.pos.y; p.positionZ.value = o.pos.z; } else p.setPosition(o.pos.x, o.pos.y, o.pos.z);
      g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    src.loop = !!o.loop; src.start(); return { src, gain: g };
  }
  startAmbient() { if (this.ambient || !this.ready) return; this.ambient = this.play('ambient', { vol: 0.35, loop: true, jitter: false }); }
}
