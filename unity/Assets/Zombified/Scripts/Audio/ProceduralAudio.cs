using System;
using UnityEngine;

/// <summary>
/// Synthesises all sound effects at startup so the game has full audio without any audio files.
/// Drop real clips into the AudioManager fields to override any of these.
/// </summary>
public static class ProceduralAudio
{
    const int SR = 44100;

    class Biquad
    {
        float b0, b1, b2, a1, a2, x1, x2, y1, y2;
        public static Biquad LowPass(float f, float q = 0.707f) { var b = new Biquad(); b.Set(0, f, q); return b; }
        public static Biquad HighPass(float f, float q = 0.707f) { var b = new Biquad(); b.Set(1, f, q); return b; }
        public static Biquad BandPass(float f, float q = 2f) { var b = new Biquad(); b.Set(2, f, q); return b; }
        public void Set(int type, float f, float q)
        {
            f = Mathf.Clamp(f, 20f, SR * 0.45f);
            float w = 2f * Mathf.PI * f / SR, cos = Mathf.Cos(w), alpha = Mathf.Sin(w) / (2f * q);
            float a0 = 1f + alpha;
            if (type == 0) { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2; }
            else if (type == 1) { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2; }
            else { b0 = alpha; b1 = 0; b2 = -alpha; }
            a1 = -2f * cos / a0; a2 = (1f - alpha) / a0; b0 /= a0; b1 /= a0; b2 /= a0;
        }
        public float Process(float x)
        {
            float y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            return y;
        }
    }

    static float Noise(System.Random r) { return (float)(r.NextDouble() * 2.0 - 1.0); }
    static AudioClip Make(string name, float[] d, float peak = 0.9f, bool loop = false)
    {
        float max = 0.0001f;
        for (int i = 0; i < d.Length; i++) max = Mathf.Max(max, Mathf.Abs(d[i]));
        float g = peak / max;
        for (int i = 0; i < d.Length; i++) d[i] = Mathf.Clamp(d[i] * g, -1f, 1f);
        var c = AudioClip.Create(name, d.Length, 1, SR, false);
        c.SetData(d, 0);
        return c;
    }
    static void Echo(float[] d, float delaySec, float gain, int repeats)
    {
        int dl = (int)(delaySec * SR);
        for (int r = 1; r <= repeats; r++)
            for (int i = d.Length - 1; i >= dl * r; i--) d[i] += d[i - dl * r] * Mathf.Pow(gain, r);
    }

    public static AudioClip Gunshot(bool rifle, int seed)
    {
        var r = new System.Random(seed);
        int n = (int)(SR * (rifle ? 0.9f : 1.1f)); var d = new float[n];
        var body = Biquad.LowPass(rifle ? 2800 : 2000, 0.8f); var tail = Biquad.LowPass(900, 0.7f); var hp = Biquad.HighPass(rifle ? 120 : 180);
        float phase = 0;
        for (int i = 0; i < n; i++)
        {
            float t = i / (float)SR; float nz = Noise(r);
            float crack = nz * Mathf.Exp(-t / 0.006f);
            float b = body.Process(nz) * Mathf.Exp(-t / (rifle ? 0.05f : 0.07f));
            float freq = (rifle ? 45f : 55f) + 110f * Mathf.Exp(-t * 22f); phase += 2f * Mathf.PI * freq / SR;
            float thump = Mathf.Sin(phase) * Mathf.Exp(-t / 0.09f);
            float tl = tail.Process(Noise(r)) * Mathf.Exp(-t / 0.32f) * 0.25f;
            d[i] = hp.Process(crack * 0.9f + b * 1.0f + thump * 1.0f + tl);
        }
        Echo(d, rifle ? 0.07f : 0.09f, 0.35f, 3);
        return Make(rifle ? "ar_shot" : "pistol_shot", d, 0.95f);
    }

    public static AudioClip Explosion()
    {
        var r = new System.Random(77); int n = SR * 3; var d = new float[n]; var f = Biquad.LowPass(3000); float phase = 0;
        for (int i = 0; i < n; i++)
        {
            float t = i / (float)SR;
            if (i % 64 == 0) f.Set(0, 100f + 2800f * Mathf.Exp(-t * 3.2f), 0.7f);
            float nz = f.Process(Noise(r)) * Mathf.Exp(-t / 0.9f);
            phase += 2f * Mathf.PI * (38f + 40f * Mathf.Exp(-t * 3f)) / SR;
            float sub = Mathf.Sin(phase) * Mathf.Exp(-t / 0.8f);
            float crack = Noise(r) * Mathf.Exp(-t / 0.02f);
            d[i] = nz * 1.1f + sub * 1.2f + crack * 0.6f;
        }
        Echo(d, 0.18f, 0.3f, 3);
        return Make("explosion", d, 0.98f);
    }

    static AudioClip Voice(string name, int seed, float dur, float f0, float f0End, float roughness, float formantShift, float breath)
    {
        var r = new System.Random(seed); int n = (int)(SR * dur); var d = new float[n];
        var f1 = Biquad.BandPass(600 * formantShift, 4); var f2 = Biquad.BandPass(1100 * formantShift, 5); var f3 = Biquad.BandPass(2500, 3); var br = Biquad.BandPass(1800, 0.8f);
        float phase = 0;
        for (int i = 0; i < n; i++)
        {
            float t = i / (float)SR, k = t / dur;
            float vib = 1f + 0.04f * Mathf.Sin(2 * Mathf.PI * 5.5f * t) + roughness * 0.08f * Noise(r);
            float f = Mathf.Lerp(f0, f0End, k) * vib; phase += f / SR; phase -= Mathf.Floor(phase);
            float saw = phase * 2f - 1f; float pulse = phase < 0.3f ? 1f : -1f;
            float src = saw * 0.7f + pulse * 0.3f;
            if (i % 128 == 0) { f1.Set(2, (500 + 250 * Mathf.Sin(k * 6f + seed)) * formantShift, 4); f2.Set(2, (900 + 300 * Mathf.Sin(k * 4f + 1f)) * formantShift, 5); }
            float v = f1.Process(src) * 1.2f + f2.Process(src) * 0.9f + f3.Process(src) * 0.3f + br.Process(Noise(r)) * breath;
            float env = Mathf.Clamp01(t / 0.12f) * Mathf.Clamp01((dur - t) / 0.3f) * (0.75f + 0.25f * Mathf.Sin(2 * Mathf.PI * 3f * t + seed));
            d[i] = v * env;
        }
        return Make(name, d, 0.8f);
    }
    public static AudioClip ZombieGroan(int seed) { return Voice("groan" + seed, seed, 1.5f + (seed % 3) * 0.3f, 78f + seed % 4 * 9f, 58f + seed % 3 * 6f, 0.7f, 0.9f + (seed % 3) * 0.08f, 0.25f); }
    public static AudioClip ZombieAttack() { return Voice("zattack", 91, 0.7f, 120f, 85f, 1.2f, 1.2f, 0.6f); }
    public static AudioClip ZombieDeath() { return Voice("zdeath", 17, 1.4f, 110f, 40f, 0.9f, 0.85f, 0.3f); }

    public static AudioClip FleshImpact(int seed)
    {
        var r = new System.Random(seed); int n = (int)(SR * 0.28f); var d = new float[n]; var lp = Biquad.LowPass(1100); float phase = 0;
        for (int i = 0; i < n; i++)
        {
            float t = i / (float)SR; phase += 2 * Mathf.PI * (140f - 90f * t * 3f) / SR;
            d[i] = lp.Process(Noise(r)) * Mathf.Exp(-t / 0.05f) + Mathf.Sin(phase) * Mathf.Exp(-t / 0.07f) * 0.9f;
        }
        return Make("flesh", d, 0.8f);
    }
    public static AudioClip Ricochet()
    {
        var r = new System.Random(5); int n = (int)(SR * 0.55f); var d = new float[n]; float ph = 0, ph2 = 0;
        for (int i = 0; i < n; i++)
        {
            float t = i / (float)SR; float f = 3600f * Mathf.Exp(-t * 2.2f) + 900f; ph += 2 * Mathf.PI * f / SR; ph2 += 2 * Mathf.PI * f * 1.51f / SR;
            d[i] = (Mathf.Sin(ph) + 0.4f * Mathf.Sin(ph2)) * Mathf.Exp(-t / 0.18f) * 0.6f + Noise(r) * Mathf.Exp(-t / 0.01f);
        }
        return Make("ricochet", d, 0.7f);
    }
    public static AudioClip Impact(int seed, float lowpass)
    {
        var r = new System.Random(seed); int n = (int)(SR * 0.2f); var d = new float[n]; var lp = Biquad.LowPass(lowpass);
        for (int i = 0; i < n; i++) { float t = i / (float)SR; d[i] = lp.Process(Noise(r)) * Mathf.Exp(-t / 0.035f); }
        return Make("impact", d, 0.6f);
    }
    public static AudioClip ShellDrop()
    {
        int n = (int)(SR * 0.5f); var d = new float[n];
        float[] times = { 0f, 0.09f, 0.16f }; float[] amps = { 1f, 0.5f, 0.25f };
        for (int b = 0; b < 3; b++)
            for (int i = (int)(times[b] * SR); i < n; i++)
            {
                float t = (i / (float)SR) - times[b];
                d[i] += amps[b] * (Mathf.Sin(2 * Mathf.PI * 3300 * t) + 0.6f * Mathf.Sin(2 * Mathf.PI * 5100 * t) + 0.3f * Mathf.Sin(2 * Mathf.PI * 7200 * t)) * Mathf.Exp(-t / 0.03f);
            }
        return Make("shell", d, 0.35f);
    }
    public static AudioClip Reload()
    {
        var r = new System.Random(3); int n = (int)(SR * 1.1f); var d = new float[n]; var bp = Biquad.BandPass(2200, 1.5f);
        float[] clicks = { 0.05f, 0.45f, 0.62f, 0.95f }; float[] f = { 1800, 900, 2600, 1400 };
        for (int c = 0; c < clicks.Length; c++)
        {
            var b = Biquad.BandPass(f[c], 2f);
            for (int i = (int)(clicks[c] * SR); i < n && i < (int)((clicks[c] + 0.06f) * SR); i++)
            { float t = (i / (float)SR) - clicks[c]; d[i] += b.Process(Noise(r)) * Mathf.Exp(-t / 0.012f); }
        }
        return Make("reload", d, 0.7f);
    }
    public static AudioClip EmptyClick()
    {
        var r = new System.Random(8); int n = (int)(SR * 0.08f); var d = new float[n]; var b = Biquad.BandPass(3000, 2);
        for (int i = 0; i < n; i++) d[i] = b.Process(Noise(r)) * Mathf.Exp(-(i / (float)SR) / 0.01f);
        return Make("click", d, 0.6f);
    }
    public static AudioClip KnifeSlash()
    {
        var r = new System.Random(9); int n = (int)(SR * 0.32f); var d = new float[n]; var bp = Biquad.BandPass(900, 1.2f);
        for (int i = 0; i < n; i++)
        {
            float t = i / (float)SR, k = t / 0.32f; if (i % 64 == 0) bp.Set(2, 700f + 2800f * k, 1.2f);
            d[i] = bp.Process(Noise(r)) * Mathf.Sin(Mathf.PI * k);
        }
        return Make("knife", d, 0.6f);
    }
    public static AudioClip GrenadeThrow() { return KnifeSlash(); }
    public static AudioClip Footstep(int seed)
    {
        var r = new System.Random(seed); int n = (int)(SR * 0.16f); var d = new float[n]; var lp = Biquad.LowPass(500 + seed % 3 * 120);
        float ph = 0;
        for (int i = 0; i < n; i++) { float t = i / (float)SR; ph += 2 * Mathf.PI * 85f / SR; d[i] = (lp.Process(Noise(r)) * 0.9f + Mathf.Sin(ph) * 0.5f) * Mathf.Exp(-t / 0.04f); }
        return Make("step" + seed, d, 0.45f);
    }
    public static AudioClip Heartbeat()
    {
        int n = (int)(SR * 0.9f); var d = new float[n];
        float[] times = { 0f, 0.26f }; float[] amps = { 1f, 0.7f };
        for (int b = 0; b < 2; b++)
            for (int i = (int)(times[b] * SR); i < n; i++) { float t = (i / (float)SR) - times[b]; d[i] += amps[b] * Mathf.Sin(2 * Mathf.PI * (55f - 20f * t) * t) * Mathf.Exp(-t / 0.06f); }
        return Make("heartbeat", d, 0.9f);
    }
    public static AudioClip HitMarker()
    {
        int n = (int)(SR * 0.06f); var d = new float[n];
        for (int i = 0; i < n; i++) { float t = i / (float)SR; d[i] = Mathf.Sin(2 * Mathf.PI * 1500 * t) * Mathf.Exp(-t / 0.015f); }
        return Make("hitmarker", d, 0.5f);
    }
    public static AudioClip Pickup()
    {
        int n = (int)(SR * 0.4f); var d = new float[n]; float[] fr = { 660, 880, 1320 };
        for (int k = 0; k < 3; k++) for (int i = (int)(k * 0.07f * SR); i < n; i++) { float t = i / (float)SR - k * 0.07f; d[i] += Mathf.Sin(2 * Mathf.PI * fr[k] * t) * Mathf.Exp(-t / 0.08f); }
        return Make("pickup", d, 0.5f);
    }
    public static AudioClip Purchase()
    {
        int n = (int)(SR * 0.7f); var d = new float[n];
        for (int i = 0; i < n; i++) { float t = i / (float)SR; d[i] = (Mathf.Sin(2 * Mathf.PI * 1568 * t) + 0.5f * Mathf.Sin(2 * Mathf.PI * 2349 * t)) * Mathf.Exp(-t / 0.18f); }
        return Make("purchase", d, 0.5f);
    }
    public static AudioClip LevelComplete()
    {
        int n = (int)(SR * 2.4f); var d = new float[n]; float[] fr = { 261.6f, 329.6f, 392f, 523.3f };
        for (int k = 0; k < fr.Length; k++) for (int i = (int)(k * 0.18f * SR); i < n; i++) { float t = i / (float)SR - k * 0.18f; d[i] += (Mathf.Sin(2 * Mathf.PI * fr[k] * t) + 0.3f * Mathf.Sin(2 * Mathf.PI * fr[k] * 2f * t)) * Mathf.Exp(-t / 0.9f); }
        return Make("levelcomplete", d, 0.6f);
    }
    public static AudioClip GameOver()
    {
        var r = new System.Random(4); int n = SR * 3; var d = new float[n]; float ph = 0; var lp = Biquad.LowPass(400);
        for (int i = 0; i < n; i++) { float t = i / (float)SR; ph += 2 * Mathf.PI * (90f * Mathf.Exp(-t * 0.6f) + 25f) / SR; d[i] = (Mathf.Sin(ph) + 0.5f * Mathf.Sin(ph * 1.5f) + lp.Process(Noise(r)) * 0.3f) * Mathf.Exp(-t / 1.6f); }
        return Make("gameover", d, 0.8f);
    }
    public static AudioClip AmbientDrone()
    {
        var r = new System.Random(21); int N = SR * 12, ov = SR; var g = new float[N + ov]; var lp = Biquad.LowPass(380, 0.7f); var lp2 = Biquad.LowPass(150, 0.7f);
        for (int i = 0; i < g.Length; i++)
        {
            float t = i / (float)SR; float lfo = 0.6f + 0.4f * Mathf.Sin(2 * Mathf.PI * t / 12f * 2);
            float tone = Mathf.Sin(2 * Mathf.PI * 55f * t) * 0.5f + Mathf.Sin(2 * Mathf.PI * 82.5f * t) * 0.3f + Mathf.Sin(2 * Mathf.PI * (110f + 0.5f) * t) * 0.2f;
            float wind = lp.Process(Noise(r)) * (0.5f + 0.5f * Mathf.Sin(2 * Mathf.PI * t / 12f * 3 + 1f)) * 0.9f + lp2.Process(Noise(r)) * 0.8f;
            g[i] = tone * lfo * 0.5f + wind * 0.5f;
        }
        var d = new float[N];
        for (int i = 0; i < N; i++) d[i] = i < ov ? Mathf.Lerp(g[N + i], g[i], i / (float)ov) : g[i];
        return Make("ambient", d, 0.6f);
    }

    /// <summary>Fills any empty clip fields on the AudioManager with synthesised sounds.</summary>
    public static void Populate(AudioManager a)
    {
        if (a.pistolShotClip == null) a.pistolShotClip = Gunshot(false, 1);
        if (a.arShotClip == null) a.arShotClip = Gunshot(true, 2);
        if (a.knifeSlashClip == null) a.knifeSlashClip = KnifeSlash();
        if (a.reloadClip == null) a.reloadClip = Reload();
        if (a.emptyClickClip == null) a.emptyClickClip = EmptyClick();
        if (a.grenadeThrowClip == null) a.grenadeThrowClip = GrenadeThrow();
        if (a.explosionClip == null) a.explosionClip = Explosion();
        if (a.zombieGroanClips == null || a.zombieGroanClips.Length == 0) a.zombieGroanClips = new[] { ZombieGroan(1), ZombieGroan(2), ZombieGroan(3), ZombieGroan(4) };
        if (a.zombieGroanClip == null) a.zombieGroanClip = a.zombieGroanClips[0];
        if (a.zombieDeathClip == null) a.zombieDeathClip = ZombieDeath();
        if (a.zombieAttackClip == null) a.zombieAttackClip = ZombieAttack();
        if (a.fleshImpactClips == null || a.fleshImpactClips.Length == 0) a.fleshImpactClips = new[] { FleshImpact(1), FleshImpact(2), FleshImpact(3) };
        if (a.concreteImpactClip == null) a.concreteImpactClip = Impact(1, 2500);
        if (a.metalImpactClip == null) a.metalImpactClip = Ricochet();
        if (a.woodImpactClip == null) a.woodImpactClip = Impact(2, 1400);
        if (a.shellDropClip == null) a.shellDropClip = ShellDrop();
        if (a.footstepClips == null || a.footstepClips.Length == 0) a.footstepClips = new[] { Footstep(1), Footstep(2), Footstep(3) };
        if (a.pickupClip == null) a.pickupClip = Pickup();
        if (a.purchaseSuccessClip == null) a.purchaseSuccessClip = Purchase();
        if (a.hitMarkerClip == null) a.hitMarkerClip = HitMarker();
        if (a.lowHealthHeartbeatClip == null) a.lowHealthHeartbeatClip = Heartbeat();
        if (a.levelCompleteClip == null) a.levelCompleteClip = LevelComplete();
        if (a.gameOverClip == null) a.gameOverClip = GameOver();
        if (a.ambientHorrorLoop == null) a.ambientHorrorLoop = AmbientDrone();
    }
}
