// Fully synthesised sound effects (no audio files) + simple positional audio via WebAudio.
import { clamp, TAU } from './util.js';

const lcg = (seed) => { let s = (Math.floor(seed * 7919) * 2654435761 + 12345) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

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
  constructor() { this.ctx = null; this.buffers = {}; this.volume = 1; this.ready = false; this.last = {}; this.active = 0; this.lp = { x: 0, y: 1.6, z: 0 }; this.ambient = null; this.ambTimer = null; }

  async init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' }); const c = this.ctx;
    // a gentle limiter, not a squasher: the old default compressor (12:1 from -24 dB) ducked quiet sounds - footsteps, groans - every time a gun fired
    this.master = c.createGain(); this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -8; this.comp.knee.value = 24; this.comp.ratio.value = 3.5; this.comp.attack.value = 0.004; this.comp.release.value = 0.22;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.master.gain.value = this.volume * 0.9;
    // echo for positioned sounds: one shared reverb with a generated 1.8 s decaying tail
    this.verb = c.createConvolver(); const ir = c.createBuffer(2, Math.floor(c.sampleRate * 1.8), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.5); }
    this.verb.buffer = ir; this.verb.connect(this.master);
    this.build(); this.ready = true;
    if (c.state !== 'running') c.resume();
    // the browser may suspend the context (tab switch, pointer lock, a phone call): wake it up again on anything the player does so no sound is swallowed
    const wake = () => this.resume();
    c.addEventListener('statechange', () => { if (c.state !== 'running') setTimeout(wake, 50); });
    for (const ev of ['pointerlockchange', 'visibilitychange', 'focus', 'keydown', 'mousedown', 'touchstart', 'click']) addEventListener(ev, wake, { passive: true });
  }
  /** loads and decodes a sound FILE (an mp3 that is not synthesised, e.g. the survivor's ElevenLabs recording): resolves to an AudioBuffer, or null when the file is not there */
  async loadFile(url) { try { if (!this.ctx) return null; const r = await fetch(url); if (!r.ok) return null; return await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { return null; } }
  /** plays a decoded file straight through the game's own audio engine (the same one that already plays every other sound, so the browser's autoplay rules never block it) */
  playFile(buf, vol = 1) { const c = this.ctx; if (c.state !== 'running') c.resume(); const s = c.createBufferSource(); s.buffer = buf; const g = c.createGain(); g.gain.value = vol; s.connect(g); g.connect(this.master); s.start(); return { startedAt: c.currentTime, duration: buf.duration, stop() { try { s.stop(); } catch (e) { /* already over */ } } }; }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v * 0.9; }
  resume() { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') { const r = this.ctx.resume(); if (r && r.catch) r.catch(() => {}); } }

  // ---- synthesis helpers ----
  mk(seconds, fn) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * seconds), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    fn(d, sr, n); let m = 0.0001; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const g = 0.9 / m; for (let i = 0; i < n; i++) d[i] = clamp(d[i] * g, -1, 1);
    const tp = Math.min(n, Math.floor(sr * 0.04)); for (let i = 0; i < tp; i++) d[n - 1 - i] *= i / tp;   // a soft end instead of a click
    return b;
  }
  /** stereo buffer (loops and wide ambience): fn(L, R, sr, n) fills both channels; no end taper, loops crossfade themselves */
  mk2(seconds, fn) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * seconds), b = this.ctx.createBuffer(2, n, sr), L = b.getChannelData(0), R = b.getChannelData(1);
    fn(L, R, sr, n); let m = 0.0001; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i])); const g = 0.9 / m; for (let i = 0; i < n; i++) { L[i] = clamp(L[i] * g, -1, 1); R[i] = clamp(R[i] * g, -1, 1); }
    return b;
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
  /**
   * Zombie voice: a low, throaty, wet groan. Irregular vocal-fold wobble + period-doubling (vocal fry), formants that slide like a mouth slowly
   * closing, a ragged inhale at the start, saliva clicks, a cracked pitch break, and soft distortion for menace. Lower and scarier than the old
   * smooth vowel "aaah", and every variant is different.
   */
  growl(dur, f0, f1, seed, o = {}) {
    return this.mk(dur, (d, sr, n) => {
      const rnd = lcg(seed), fs = o.fs ?? 1, breath = o.breath ?? 0.3, atk = o.atk ?? 0.2;
      const F1 = new Biquad(sr), F2 = new Biquad(sr), F3 = new Biquad(sr).set(2, 2300, 4), br = new Biquad(sr).set(2, 1500, 0.9), out = new Biquad(sr).set(0, o.lp ?? 2500, 0.7), jit = new Biquad(sr).set(0, 12, 0.7), wet = new Biquad(sr).set(2, 2600, 6), hpIn = new Biquad(sr).set(1, 1200, 0.7);
      let ph = 0, flip = false; const crackAt = rnd() < (o.crack ?? 0.5) ? (0.3 + rnd() * 0.45) * dur : -1;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = t / dur, nz = rnd() * 2 - 1;
        let f = f0 + (f1 - f0) * Math.pow(k, 0.8); f *= 1 + 0.06 * jit.p(nz) * 4 + 0.025 * Math.sin(TAU * 4.3 * t + seed);
        if (crackAt > 0 && t > crackAt && t < crackAt + 0.07) f *= 1.55;
        ph += f / sr; if (ph >= 1) { ph -= 1; flip = !flip; }
        const pulse = Math.pow(ph < 0.5 ? Math.sin(Math.PI * ph / 0.5) : 0, 2.2) * (flip ? 0.55 : 1);
        const src = pulse * 2 - 0.6 + nz * (0.35 + breath);
        if (i % 96 === 0) { const v = 0.5 + 0.5 * Math.sin(k * 5.2 + seed); F1.set(2, (430 + 170 * v) * fs, 7); F2.set(2, (850 + 380 * (1 - v)) * fs, 8); }
        let v = F1.p(src) * 1.5 + F2.p(src) + F3.p(src) * 0.35 + br.p(nz) * breath * 0.7;
        v = Math.tanh(v * (o.drive ?? 1.8));
        const inhale = hpIn.p(nz) * 0.9 * Math.sin(Math.PI * Math.min(1, t / 0.22)) * (t < 0.22 ? 1 : 0) * (o.inhale ?? 1);
        const click = k > 0.15 && rnd() < 0.0009 ? (rnd() * 2 - 1) * 5 : 0;
        const gurgle = o.gurgle ? 0.55 + 0.45 * Math.sin(TAU * (11 + 4 * Math.sin(t * 3)) * t) : 1;
        const env = clamp((t - 0.08) / atk, 0, 1) * clamp((dur - t) / 0.45, 0, 1) * (1 - 0.3 * (0.5 + 0.5 * Math.sin(TAU * (4 + (seed % 3)) * t))) * gurgle;
        d[i] = out.p(v) * env + inhale * 0.07 + wet.p(click) * 0.3 * clamp((dur - t) / 0.6, 0, 1);
      }
    });
  }
  /** one footstep: a heel strike (body), the soft contact, a scuff, then the toe coming down. Outdoors: dirt and gravel grit; indoors: harder, hollow, a little room. */
  stepSound(indoor, seed) {
    return this.mk(indoor ? 0.34 : 0.36, (d, sr, n) => {
      const rnd = lcg(seed + (indoor ? 50 : 0)), thump = indoor ? 90 + rnd() * 20 : 62 + rnd() * 16;
      const soft = new Biquad(sr).set(0, indoor ? 2800 : 1400, 0.7), scuff = new Biquad(sr).set(2, indoor ? 1500 + rnd() * 500 : 2100 + rnd() * 600, indoor ? 1.5 : 0.9), grit = new Biquad(sr).set(2, 3500 + rnd() * 900, 3), toe = new Biquad(sr).set(2, indoor ? 1100 : 1700, 1.1);
      const toeAt = 0.085 + rnd() * 0.03, grain = indoor ? 0 : 0.006 + rnd() * 0.008, creak = indoor && seed % 3 === 0; let ph = 0, cph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, nz = rnd() * 2 - 1;
        ph += TAU * thump * (1 + 0.5 * Math.exp(-t * 40)) / sr;
        let v = Math.sin(ph) * Math.exp(-t / 0.045) * 0.95;
        v += soft.p(nz) * Math.exp(-t / (indoor ? 0.018 : 0.03)) * 0.9;
        v += scuff.p(nz) * (t > 0.01 ? Math.exp(-(t - 0.01) / (indoor ? 0.03 : 0.07)) * 0.7 : 0);
        v += grit.p(!indoor && t > 0.02 && rnd() < grain * Math.exp(-t / 0.13) ? (rnd() * 2 - 1) * 6 : 0) * 1.2;
        if (t > toeAt) v += toe.p(nz) * Math.exp(-(t - toeAt) / 0.02) * 0.55;
        if (creak && t > 0.05) { cph += TAU * (150 + 70 * (t - 0.05)) / sr; v += Math.sin(cph) * Math.sin(Math.PI * Math.min(1, (t - 0.05) / 0.2)) * 0.12 * (t < 0.25 ? 1 : 0); }
        d[i] = v;
      }
      this.echo(d, sr, indoor ? 0.032 : 0.07, indoor ? 0.28 : 0.1, 2);
    });
  }
  /** wind: a stereo loop. Slow gusts swell and fade (periodic over the loop), a low body + an airy hiss + a thin whistle through wires and gaps. */
  windLoop(seconds, seed, whistleAmt, body) {
    return this.mk2(seconds, (L, R, sr, n) => {
      const ov = Math.floor(sr * 1.5), N = n + ov, out = [new Float32Array(N), new Float32Array(N)];
      for (let ch = 0; ch < 2; ch++) {
        const rnd = lcg(seed * 3 + ch), o = out[ch], lp1 = new Biquad(sr), lp2 = new Biquad(sr), wh = new Biquad(sr), air = new Biquad(sr).set(1, 1800, 0.7), air2 = new Biquad(sr).set(0, 5200, 0.7), ph = ch * 1.7 + seed;
        for (let i = 0; i < N; i++) {
          const t = i / sr, gust = Math.pow(clamp(0.5 + 0.5 * Math.sin(TAU * t / (seconds / 2) + ph) * Math.sin(TAU * t / (seconds / 3) + ph * 1.3 + 1), 0, 1), 1.4);
          if (i % 32 === 0) { const fc = (body ?? 1) * (150 + 520 * gust + 60 * Math.sin(TAU * t / (seconds / 2) + ph)); lp1.set(0, fc, 0.6); lp2.set(0, fc * 1.9, 0.5); wh.set(2, 760 + 400 * Math.sin(TAU * t / (seconds / 2) + ph) + 120 * Math.sin(TAU * t / (seconds / 7)), 14); }
          const nz = rnd() * 2 - 1;
          o[i] = (lp1.p(nz) * 1.6 + lp2.p(nz) * 0.9) * (0.35 + 0.8 * gust) + air2.p(air.p(nz)) * 0.35 * gust + wh.p(nz) * 0.9 * whistleAmt * Math.pow(gust, 2.2) * (0.5 + 0.5 * Math.sin(TAU * t / (seconds / 4) + ph));
        }
        const dst = ch ? R : L; for (let i = 0; i < n; i++) dst[i] = i < ov ? o[n + i] * (1 - i / ov) + o[i] * (i / ov) : o[i];
      }
    });
  }
  /** the urban-decay bed: a sub rumble of a dead city, an electrical transformer hum (whole cycles, so it loops perfectly), a dying streetlight's sizzle and crackle */
  decayLoop(seconds, seed) {
    return this.mk2(seconds, (L, R, sr, n) => {
      for (let ch = 0; ch < 2; ch++) {
        const rnd = lcg(seed + ch * 11), dst = ch ? R : L, rum = new Biquad(sr).set(0, 85, 0.7), rum2 = new Biquad(sr).set(0, 40, 0.7), fizz = new Biquad(sr).set(2, 3100, 2.2), crk = new Biquad(sr).set(2, 3600, 4);
        const ov = Math.floor(sr * 1.2), g = new Float32Array(n + ov);
        for (let i = 0; i < g.length; i++) {
          const t = i / sr, swell = 0.65 + 0.35 * Math.sin(TAU * t / (seconds / 2) + ch);
          const hum = Math.sin(TAU * 60 * t + ch * 0.4) + 0.5 * Math.sin(TAU * 120 * t) + 0.25 * Math.sin(TAU * 180 * t + 1) + 0.1 * Math.sin(TAU * 300 * t);
          const nz = rnd() * 2 - 1, flick = 0.55 + 0.45 * Math.sin(TAU * t / (seconds / 3) + 2 * ch);
          g[i] = rum.p(nz) * 6 * swell + rum2.p(rnd() * 2 - 1) * 5 + hum * 0.22 * (0.8 + 0.2 * Math.sin(TAU * t / seconds)) + fizz.p(nz) * 0.1 * flick + crk.p(rnd() < 0.00009 ? (rnd() * 2 - 1) * 14 : 0) * 0.7;
        }
        for (let i = 0; i < n; i++) dst[i] = i < ov ? g[n + i] * (1 - i / ov) + g[i] * (i / ov) : g[i];
      }
    });
  }
  /** a rusty hinge / sheet of metal complaining in the wind: a stick-slip pulse train ringing two resonances that slowly slide */
  creakSound(seed) {
    return this.mk(1.2 + (seed % 3) * 0.35, (d, sr, n) => {
      const rnd = lcg(seed), f1 = new Biquad(sr), f2 = new Biquad(sr), dur = n / sr; let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = t / dur, env = Math.pow(Math.sin(Math.PI * k), 1.5);
        ph += (26 + 20 * Math.sin(k * 7 + seed) * 0.5 + 14 * k) * (1 + 0.15 * Math.sin(TAU * 3.1 * t)) / sr; ph -= Math.floor(ph);
        if (i % 48 === 0) { const base = 520 + 380 * Math.sin(k * 3.1 + seed) + 240 * k; f1.set(2, base, 22); f2.set(2, base * 1.62, 18); }
        const pulse = Math.exp(-ph * 9) + (rnd() * 2 - 1) * 0.04; d[i] = (f1.p(pulse) + f2.p(pulse) * 0.55) * env;
      }
    });
  }
  rattleSound(seed) {
    return this.mk(1.5, (d, sr, n) => {
      const rnd = lcg(seed + 5), f = new Biquad(sr).set(2, 2400 + (seed % 3) * 400, 4), g = new Biquad(sr).set(2, 3700, 5), imp = new Float32Array(n); let t0 = 0.02;
      for (let k = 0; k < 9 + (seed % 3) * 2 && t0 < 1.3; k++) { imp[Math.floor(t0 * sr)] = 0.5 + rnd() * 0.8; t0 += 0.04 + rnd() * 0.16 * (1 + k * 0.18); }
      for (let i = 0; i < n; i++) d[i] = f.p(imp[i]) + g.p(imp[i]) * 0.6;
    });
  }
  dripSound(seed) {
    return this.mk(0.8, (d, sr, n) => { let ph = 0; for (let i = 0; i < n && i < sr * 0.25; i++) { const t = i / sr; ph += TAU * (1100 + seed * 170) * (0.55 + 0.45 * Math.exp(-t * 30)) / sr; d[i] = Math.sin(ph) * Math.exp(-t / 0.02); } this.echo(d, sr, 0.15, 0.32, 2); });
  }
  flapSound(seed) {
    return this.mk(1.7, (d, sr, n) => {
      const rnd = lcg(seed + 9), f = new Biquad(sr).set(2, 900, 0.8), lp = new Biquad(sr).set(0, 1500, 0.7); const rate = 9 + (seed % 3) * 2.5;
      for (let i = 0; i < n; i++) { const t = i / sr, k = t / 1.7, flap = Math.pow(0.5 + 0.5 * Math.sin(TAU * rate * t + 2 * Math.sin(TAU * 1.3 * t)), 3); d[i] = lp.p(f.p(rnd() * 2 - 1)) * flap * Math.sin(Math.PI * k) * 2; }
    });
  }
  thudSound() {
    return this.mk(1.4, (d, sr, n) => { const lp = new Biquad(sr).set(0, 170, 0.7), rnd = lcg(3); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = lp.p(rnd() * 2 - 1) * Math.exp(-t / 0.12) * 1.6 + Math.sin(TAU * (60 - 20 * t) * t) * Math.exp(-t / 0.16); } this.echo(d, sr, 0.3, 0.4, 3); });
  }
  settleSound() {
    return this.mk(3, (d, sr, n) => { let ph = 0; const lp = new Biquad(sr).set(0, 400, 0.7), rnd = lcg(8); for (let i = 0; i < n; i++) { const t = i / sr, k = t / 3, env = Math.pow(Math.sin(Math.PI * k), 2); ph += TAU * (74 - 20 * k) / sr; d[i] = (Math.tanh(Math.sin(ph) * 1.8) * 0.8 + lp.p(rnd() * 2 - 1) * 0.5 * (0.5 + 0.5 * Math.sin(TAU * 7 * t))) * env; } });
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
    // zombie voices: low, wet and throaty rather than a smooth vowel
    B.groan = [1, 2, 3, 4, 5, 6].map((s) => this.growl(1.7 + (s % 3) * 0.45, 58 + (s % 4) * 9, 38 + (s % 3) * 6, s, { fs: 0.85 + (s % 3) * 0.1, breath: 0.28, drive: 1.7, crack: 0.5, lp: 2300 }));
    B.zattack = [31, 32, 33].map((s) => this.growl(0.85, 92 + (s % 3) * 12, 160 - (s % 3) * 14, s, { fs: 1.25, breath: 0.55, drive: 3, atk: 0.05, crack: 0.25, inhale: 0.6, lp: 3000 }));
    B.zdeath = [17, 18].map((s) => this.growl(1.8, 105, 32, s, { fs: 0.8, breath: 0.45, drive: 1.5, atk: 0.04, gurgle: true, crack: 0.2, lp: 1900 }));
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
    // knife: a soft, airy whoosh, and a short, quiet metallic 'shing' (played a moment later, as the blade crosses) - never harsh
    B.knife = this.mk(0.34, (d, sr, n) => { const f = new Biquad(sr), lp = new Biquad(sr).set(0, 5000, 0.7); for (let i = 0; i < n; i++) { const k = i / n; if (i % 64 === 0) f.set(2, 600 + 2200 * Math.sin(Math.PI * k * 0.9), 1.0); d[i] = lp.p(f.p(Math.random() * 2 - 1)) * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.8)), 1.6); } });
    B.shing = this.mk(0.4, (d, sr, n) => {
      const parts = [[3150, 0.1, 1], [4720, 0.075, 0.7], [6310, 0.055, 0.5], [8250, 0.04, 0.3]], hp = new Biquad(sr).set(1, 4500, 0.7);
      for (let i = 0; i < n; i++) { const t = i / sr; let v = 0; for (const [f, tau, a] of parts) v += Math.sin(TAU * f * t * (1 - 0.03 * t)) * Math.exp(-t / tau) * a; d[i] = (v * Math.min(1, t / 0.002) + hp.p(Math.random() * 2 - 1) * Math.exp(-t / 0.012) * 0.5) * 0.8; }
    });
    // a lit fuse: hissing sparks with little pops
    B.fuse = this.mk(1.6, (d, sr, n) => { const hp = new Biquad(sr).set(1, 2500, 0.7), pop = new Biquad(sr).set(2, 3800, 3); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = hp.p(Math.random() * 2 - 1) * 0.55 * (0.7 + 0.3 * Math.sin(TAU * 31 * t)) * Math.min(1, t * 12) * clamp((1.6 - t) / 0.3, 0, 1) + pop.p(Math.random() < 0.0016 ? (Math.random() * 2 - 1) * 12 : 0) * 0.7; } });
    B.stepOut = [1, 2, 3, 4, 5, 6].map((s) => this.stepSound(false, s)); B.stepIn = [1, 2, 3, 4, 5, 6].map((s) => this.stepSound(true, s)); B.step = B.stepOut;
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
    // ambience: two layers of wind + a decaying-city bed (loops) and a set of one-shot events scattered around the player (see startAmbient)
    // the sewer: a heavy iron cover grinding across its seat, and the dying survivor (coughing, a wet sputter, the last long breath)
    B.scrape = [1, 2].map((v) => this.mk(1.7, (d, sr, n) => { const bp = new Biquad(sr), lp = new Biquad(sr).set(0, 2600, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; if (i % 32 === 0) bp.set(2, 170 + 200 * (0.5 + 0.5 * Math.sin(t * (2.4 + v))) + 120 * Math.random(), 2.4); const env = Math.min(1, t / 0.08) * Math.exp(-Math.max(0, t - 1.05) / 0.22), st = 0.55 + 0.45 * Math.sin(TAU * (6 + 3 * Math.sin(t * 2.1)) * t); d[i] = (lp.p(bp.p(Math.random() * 2 - 1)) * 2.4 + (Math.random() * 2 - 1) * 0.1) * env * st; } }));
    B.cough = [1, 2, 3].map((v) => this.mk(1.0, (d, sr, n) => { const bp = new Biquad(sr).set(2, 640 + v * 60, 1.2), lo = new Biquad(sr).set(0, 1900, 0.7); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr, b = (t0, a) => { const x = t - t0; return x > 0 ? Math.exp(-x / 0.07) * Math.min(1, x / 0.008) * a : 0; }, env = b(0.04, 1) + b(0.3, 0.6) + b(0.46, 0.35); ph += TAU * (125 - 45 * t) / sr; d[i] = lo.p(bp.p((Math.random() * 2 - 1) * 0.8 + Math.sin(ph) * 0.5)) * env * 2.6; } }));
    B.sputter = this.mk(1.3, (d, sr, n) => { const lp = new Biquad(sr).set(0, 1500, 1), hp = new Biquad(sr).set(1, 180, 0.7); for (let i = 0; i < n; i++) { const t = i / sr, env = Math.min(1, t / 0.05) * Math.exp(-t / 0.55), am = 0.5 + 0.5 * Math.sin(TAU * (28 - 12 * t) * t); d[i] = hp.p(lp.p(Math.random() * 2 - 1)) * env * am * 2.4; } });
    B.lastbreath = this.mk(2.8, (d, sr, n) => { const bp = new Biquad(sr).set(2, 650, 1.4); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr, env = Math.min(1, t / 0.3) * Math.exp(-t / 0.9); ph += TAU * (95 - 30 * t / 2.8) / sr; d[i] = (bp.p(Math.random() * 2 - 1) * (0.7 + 0.3 * Math.sin(TAU * 9 * t)) * 1.8 + Math.sin(ph) * 0.35 * Math.exp(-t / 0.6)) * env; } });
    // the sewer: a drip falling into water, with a short echo
    B.drip = [1, 2, 3].map((v) => this.mk(0.9, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, f = 1500 + v * 260 - 900 * Math.min(1, t * 12), e = Math.exp(-t * 38), e2 = t > 0.18 ? Math.exp(-(t - 0.18) * 38) * 0.32 : 0, e3 = t > 0.36 ? Math.exp(-(t - 0.36) * 38) * 0.12 : 0; d[i] = Math.sin(TAU * f * t) * (e + e2 + e3) * 0.55; } }));
    B.windA = this.windLoop(16, 1, 0.5, 1); B.windB = this.windLoop(13, 2, 0.9, 0.55); B.decayBed = this.decayLoop(12, 4);
    B.creak = [1, 2, 3].map((x) => this.creakSound(x)); B.rattle = [1, 2].map((x) => this.rattleSound(x)); B.drip = [1, 2, 3].map((x) => this.dripSound(x));
    B.flap = [1, 2].map((x) => this.flapSound(x)); B.thud = this.thudSound(); B.settle = this.settleSound();
  }

  // ---- playback ----
  setListener(cam) {
    if (!this.ready) return; const l = this.ctx.listener; const p = cam.position, e = cam.matrixWorld.elements; this.lp.x = p.x; this.lp.y = p.y; this.lp.z = p.z;
    const fx = -e[8], fy = -e[9], fz = -e[10], ux = e[4], uy = e[5], uz = e[6];
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz; }
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }
  play(name, o = {}) {
    if (!this.ready) return null; let buf = this.buffers[name]; if (!buf) return null; if (Array.isArray(buf)) buf = buf[Math.floor(Math.random() * buf.length)];
    this.resume();
    const now = this.ctx.currentTime; let delay = o.delay || 0;
    // two of the same sound too close together are spaced out a few ms - never dropped
    if (o.minGap && this.last[name] !== undefined) { const wait = this.last[name] + o.minGap - (now + delay); if (wait > 0) delay += wait; } this.last[name] = now + delay;
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = (o.rate || 1) * (o.jitter === false ? 1 : 1 + (Math.random() - 0.5) * 0.08);
    const g = this.ctx.createGain(); g.gain.value = o.vol === undefined ? 1 : o.vol; src.connect(g); let pan = null;
    if (o.pos) {
      pan = this.ctx.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = o.ref || 3; pan.maxDistance = 120; pan.rolloffFactor = o.ref ? 0.8 : 1.1;
      if (pan.positionX) { pan.positionX.value = o.pos.x; pan.positionY.value = o.pos.y; pan.positionZ.value = o.pos.z; } else pan.setPosition(o.pos.x, o.pos.y, o.pos.z);
      g.connect(pan); pan.connect(this.master);
      const wet = this.ctx.createGain(); wet.gain.value = this.lp.y < -2 ? 0.45 : 0.07; pan.connect(wet); wet.connect(this.verb);   // strong echo in the sewer, a hint in the street
    } else {
      g.connect(this.master);
      if (o.echo && this.lp.y < -2) { const tail = this.ctx.createGain(); tail.gain.value = 0.35; g.connect(tail); tail.connect(this.verb); }   // your own gunfire rings in the tunnel
    }
    src.loop = !!o.loop; this.active++;
    if (!o.loop) src.onended = () => { this.active--; try { g.disconnect(); if (pan) pan.disconnect(); } catch (e) { /* already gone */ } };   // free the nodes once it has played to the very end
    src.start(now + delay); return { src, gain: g };
  }
  /** layered wind + urban decay: three loops, plus creaks, rattles, drips, flapping plastic, far-off thuds and the building settling, at random, all around you */
  startAmbient() {
    if (this.ambient || !this.ready) return;
    this.ambient = [this.play('windA', { vol: 0.32, loop: true, jitter: false }), this.play('windB', { vol: 0.2, loop: true, jitter: false }), this.play('decayBed', { vol: 0.28, loop: true, jitter: false })];
    const events = [['creak', 0.24, 0.3, 14, 40], ['rattle', 0.16, 0.22, 12, 38], ['drip', 0.22, 0.2, 4, 14], ['flap', 0.14, 0.26, 10, 32], ['thud', 0.12, 0.38, 25, 60], ['settle', 0.12, 0.3, 8, 25]];
    const tot = events.reduce((a, e) => a + e[1], 0);
    const next = () => {
      if (!this.ready) return;
      let r = Math.random() * tot, ev = events[0]; for (const e of events) { r -= e[1]; if (r <= 0) { ev = e; break; } }
      const a = Math.random() * TAU, d = ev[3] + Math.random() * (ev[4] - ev[3]), L = this.lp;
      this.play(ev[0], { vol: ev[2] * (0.7 + Math.random() * 0.5), pos: { x: L.x + Math.cos(a) * d, y: 1 + Math.random() * 5, z: L.z + Math.sin(a) * d }, ref: 12, jitter: true });
      this.ambTimer = setTimeout(next, 3000 + Math.random() * 6500);
    };
    this.ambTimer = setTimeout(next, 2500);
  }
}
