using System;
using UnityEngine;

/// <summary>
/// Generates every texture the game needs from code (no art files required).
/// The Setup step bakes these to PNG assets; UI textures are generated at runtime.
/// </summary>
public static class ProceduralTextures
{
    // ---------- helpers ----------
    static float N(float u, float v, float scale, float seed)
    {
        // tileable perlin: blend 4 samples so the texture wraps seamlessly
        float s = Mathf.Max(1f, Mathf.Round(scale));
        float a = Mathf.PerlinNoise(u * s + seed, v * s + seed);
        float b = Mathf.PerlinNoise((u - 1f) * s + seed, v * s + seed);
        float c = Mathf.PerlinNoise(u * s + seed, (v - 1f) * s + seed);
        float d = Mathf.PerlinNoise((u - 1f) * s + seed, (v - 1f) * s + seed);
        return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
    }
    static float Fbm(float u, float v, float scale, float seed, int oct = 4)
    {
        float sum = 0, amp = 0.5f, norm = 0, s = scale;
        for (int i = 0; i < oct; i++) { sum += N(u, v, s, seed + i * 17.3f) * amp; norm += amp; amp *= 0.5f; s *= 2f; }
        return sum / norm;
    }
    static Texture2D Make(int w, int h, Func<float, float, Color> f, bool linear, bool mips, TextureWrapMode wrap)
    {
        var tex = new Texture2D(w, h, TextureFormat.RGBA32, mips, linear);
        var px = new Color32[w * h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                px[y * w + x] = (Color32)f((x + 0.5f) / w, (y + 0.5f) / h);
        tex.SetPixels32(px);
        tex.wrapMode = wrap; tex.filterMode = FilterMode.Bilinear;
        tex.Apply(mips);
        return tex;
    }
    static float SmoothStep(float a, float b, float x) { x = Mathf.Clamp01((x - a) / (b - a)); return x * x * (3 - 2 * x); }

    public static Texture2D NormalFromHeight(float[] h, int size, float strength)
    {
        var tex = new Texture2D(size, size, TextureFormat.RGBA32, true, true);
        var px = new Color32[size * size];
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                float l = h[y * size + (x + size - 1) % size], r = h[y * size + (x + 1) % size];
                float d = h[((y + size - 1) % size) * size + x], u = h[((y + 1) % size) * size + x];
                Vector3 n = new Vector3((l - r) * strength, (d - u) * strength, 1f).normalized;
                px[y * size + x] = new Color32((byte)((n.x * 0.5f + 0.5f) * 255), (byte)((n.y * 0.5f + 0.5f) * 255), (byte)((n.z * 0.5f + 0.5f) * 255), 255);
            }
        tex.SetPixels32(px); tex.wrapMode = TextureWrapMode.Repeat; tex.Apply(true);
        return tex;
    }

    // ---------- surface materials (albedo + normal) ----------
    public static Texture2D Grunge(int size, int seed, Color lo, Color hi, float freq, float detail, float stain, Color stainColor, float normalStrength, out Texture2D normal)
    {
        float s = seed * 13.7f;
        var height = new float[size * size];
        var albedo = Make(size, size, (u, v) =>
        {
            float big = Fbm(u, v, freq, s, 5);
            float fine = N(u, v, 96f, s + 5f);
            float h = Mathf.Clamp01(big * (1f - detail) + fine * detail);
            float st = SmoothStep(0.55f, 0.85f, Fbm(u, v, 3f, s + 40f, 3)) * stain;
            Color c = Color.Lerp(lo, hi, h);
            c = Color.Lerp(c, stainColor, st);
            height[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = h;
            return c;
        }, false, true, TextureWrapMode.Repeat);
        normal = NormalFromHeight(height, size, normalStrength);
        return albedo;
    }

    public static Texture2D Brick(int size, int seed, out Texture2D normal)
    {
        float s = seed * 7.1f;
        var height = new float[size * size];
        int rows = 8, cols = 4;
        var albedo = Make(size, size, (u, v) =>
        {
            float rv = v * rows; int row = (int)rv; float fv = rv - row;
            float uu = u * cols + (row % 2 == 0 ? 0f : 0.5f); int col = (int)Mathf.Floor(uu); float fu = uu - col;
            float mortar = (fu < 0.045f || fu > 0.955f || fv < 0.09f || fv > 0.91f) ? 1f : 0f;
            float id = Mathf.PerlinNoise(col * 3.1f + s, row * 5.7f + s);
            Color brick = Color.Lerp(new Color(0.34f, 0.12f, 0.09f), new Color(0.5f, 0.22f, 0.15f), id);
            brick *= 0.8f + 0.4f * Fbm(u, v, 24f, s, 3);
            Color m = new Color(0.45f, 0.43f, 0.4f) * (0.8f + 0.3f * N(u, v, 60f, s));
            height[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = mortar > 0.5f ? 0f : 0.6f + 0.4f * N(u, v, 40f, s);
            float grime = SmoothStep(0.5f, 0.9f, Fbm(u, v, 3f, s + 9f, 3)) * 0.6f;
            return Color.Lerp(mortar > 0.5f ? m : brick, new Color(0.05f, 0.05f, 0.045f), grime);
        }, false, true, TextureWrapMode.Repeat);
        normal = NormalFromHeight(height, size, 4f);
        return albedo;
    }

    public static Texture2D Wood(int size, int seed, Color lo, Color hi, out Texture2D normal)
    {
        float s = seed * 3.3f;
        var height = new float[size * size];
        int planks = 6;
        var albedo = Make(size, size, (u, v) =>
        {
            float pu = u * planks; int pi = (int)pu; float fu = pu - pi;
            float grain = Mathf.PerlinNoise(fu * 6f + pi * 11f + s, v * 2.5f + pi * 3f);
            float rings = Mathf.Sin((grain * 14f + v * 3f) * Mathf.PI) * 0.5f + 0.5f;
            float gap = (fu < 0.02f || fu > 0.98f) ? 1f : 0f;
            Color c = Color.Lerp(lo, hi, grain * 0.6f + rings * 0.4f);
            c *= 0.85f + 0.3f * Mathf.PerlinNoise(pi * 5.5f, s);
            height[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = gap > 0.5f ? 0f : 0.5f + rings * 0.5f;
            return gap > 0.5f ? c * 0.25f : c;
        }, false, true, TextureWrapMode.Repeat);
        normal = NormalFromHeight(height, size, 3f);
        return albedo;
    }

    public static Texture2D Skin(int size, int seed, Color lo, Color hi, Color vein, out Texture2D normal)
    {
        float s = seed * 5.9f;
        var height = new float[size * size];
        var albedo = Make(size, size, (u, v) =>
        {
            float m = Fbm(u, v, 6f, s, 5);
            float veins = 1f - Mathf.Abs(Fbm(u, v, 10f, s + 4f, 3) - 0.5f) * 8f; veins = Mathf.Clamp01(veins);
            float blotch = SmoothStep(0.55f, 0.8f, Fbm(u, v, 4f, s + 30f, 3));
            Color c = Color.Lerp(lo, hi, m);
            c = Color.Lerp(c, vein, veins * 0.35f);
            c = Color.Lerp(c, new Color(0.14f, 0.02f, 0.02f), blotch * 0.55f);
            height[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = m * 0.6f + N(u, v, 80f, s) * 0.4f;
            return c;
        }, false, true, TextureWrapMode.Repeat);
        normal = NormalFromHeight(height, size, 2.5f);
        return albedo;
    }

    public static Texture2D Cloth(int size, int seed, Color baseColor, out Texture2D normal)
    {
        float s = seed * 2.9f;
        var height = new float[size * size];
        var albedo = Make(size, size, (u, v) =>
        {
            float weave = (Mathf.Sin(u * size * 0.8f) * Mathf.Sin(v * size * 0.8f)) * 0.5f + 0.5f;
            float dirt = Fbm(u, v, 5f, s, 4);
            float blood = SmoothStep(0.62f, 0.78f, Fbm(u, v, 3f, s + 21f, 3));
            float tear = SmoothStep(0.8f, 0.86f, Fbm(u, v, 7f, s + 55f, 3));
            Color c = baseColor * (0.65f + 0.35f * dirt) * (0.9f + 0.1f * weave);
            c = Color.Lerp(c, new Color(0.18f, 0.02f, 0.02f), blood * 0.8f);
            c = Color.Lerp(c, new Color(0.02f, 0.02f, 0.02f), tear * 0.6f);
            height[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = weave * 0.5f + dirt * 0.5f;
            return c;
        }, false, true, TextureWrapMode.Repeat);
        normal = NormalFromHeight(height, size, 2f);
        return albedo;
    }

    // ---------- decals ----------
    /// <summary>Blood splat: irregular blob + satellite droplets + drips. RGB is blood colour, A is coverage.</summary>
    public static Texture2D BloodSplat(int size, int seed, out float[] alphaOut)
    {
        var rng = new System.Random(seed * 977 + 13);
        float F() { return (float)rng.NextDouble(); }
        float cx = 0.5f + (F() - 0.5f) * 0.1f, cy = 0.62f + (F() - 0.5f) * 0.1f, radius = 0.15f + F() * 0.08f;
        int drops = 18 + rng.Next(14);
        var dp = new Vector4[drops];
        for (int i = 0; i < drops; i++)
        {
            float a = F() * Mathf.PI * 2f, d = radius * (1.2f + F() * 2.2f);
            dp[i] = new Vector4(cx + Mathf.Cos(a) * d, cy + Mathf.Sin(a) * d * 0.9f, 0.006f + F() * F() * 0.03f, a);
        }
        int drips = 2 + rng.Next(3);
        var dr = new Vector4[drips];
        for (int i = 0; i < drips; i++) dr[i] = new Vector4(cx + (F() - 0.5f) * radius * 1.4f, cy - radius * 0.4f, 0.006f + F() * 0.008f, 0.12f + F() * 0.3f);
        float s = seed * 3.7f;
        var alpha = new float[size * size];
        var tex = Make(size, size, (u, v) =>
        {
            float dx = u - cx, dy = v - cy;
            float d = Mathf.Sqrt(dx * dx + dy * dy);
            float ang = Mathf.Atan2(dy, dx);
            float edge = radius * (1f + 0.55f * (Mathf.PerlinNoise(Mathf.Cos(ang) * 2.2f + s, Mathf.Sin(ang) * 2.2f + s) - 0.5f) * 2f + 0.15f * (N(u, v, 40f, s) - 0.5f));
            float a = 1f - SmoothStep(edge * 0.8f, edge, d);
            for (int i = 0; i < drops; i++)
            {
                float ex = u - dp[i].x, ey = v - dp[i].y;
                float r = dp[i].z; float along = ex * Mathf.Cos(dp[i].w) + ey * Mathf.Sin(dp[i].w); float across = -ex * Mathf.Sin(dp[i].w) + ey * Mathf.Cos(dp[i].w);
                float q = (along * along) / (r * r * 3.5f) + (across * across) / (r * r);
                if (q < 1.4f) a = Mathf.Max(a, 1f - SmoothStep(0.5f, 1f, q));
            }
            for (int i = 0; i < drips; i++)
            {
                float lenv = dr[i].w;
                if (v < dr[i].y && v > dr[i].y - lenv)
                {
                    float t = (dr[i].y - v) / lenv; float w = dr[i].z * (1f - t * 0.5f);
                    float ax = Mathf.Abs(u - dr[i].x - Mathf.Sin(v * 40f + i) * 0.002f);
                    a = Mathf.Max(a, (1f - SmoothStep(w * 0.6f, w, ax)) * (1f - t * 0.3f));
                }
                if (Vector2.Distance(new Vector2(u, v), new Vector2(dr[i].x, dr[i].y - lenv)) < dr[i].z * 1.6f) a = Mathf.Max(a, 1f);
            }
            a = Mathf.Clamp01(a);
            alpha[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = a;
            float thick = Mathf.Clamp01(1f - d / (radius * 1.1f));
            Color c = Color.Lerp(new Color(0.42f, 0.03f, 0.04f), new Color(0.16f, 0.0f, 0.01f), thick * 0.8f + 0.2f * N(u, v, 20f, s));
            return new Color(c.r, c.g, c.b, a * 0.97f);
        }, false, true, TextureWrapMode.Clamp);
        alphaOut = alpha;
        return tex;
    }

    /// <summary>HDRP decal mask: R metal, G AO, B opacity-for-mask, A smoothness (wet blood = very glossy).</summary>
    public static Texture2D DecalMask(float[] alpha, int size, float smoothness)
    {
        var tex = new Texture2D(size, size, TextureFormat.RGBA32, true, true);
        var px = new Color32[size * size];
        for (int i = 0; i < px.Length; i++) { byte a = (byte)(Mathf.Clamp01(alpha[i]) * 255f); px[i] = new Color32(0, 255, a, (byte)(smoothness * a)); }
        tex.SetPixels32(px); tex.wrapMode = TextureWrapMode.Clamp; tex.Apply(true);
        return tex;
    }
    public static Texture2D DecalNormal(float[] alpha, int size, float strength)
    {
        // blur then derive normals so thick blood bulges slightly
        var b = new float[alpha.Length];
        for (int pass = 0; pass < 2; pass++)
        {
            var src = pass == 0 ? alpha : b; var dst = new float[alpha.Length];
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    float sum = 0; int c = 0;
                    for (int oy = -2; oy <= 2; oy++) for (int ox = -2; ox <= 2; ox++) { int xx = Mathf.Clamp(x + ox, 0, size - 1), yy = Mathf.Clamp(y + oy, 0, size - 1); sum += src[yy * size + xx]; c++; }
                    dst[y * size + x] = sum / c;
                }
            b = dst;
        }
        var t = NormalFromHeight(b, size, strength);
        t.wrapMode = TextureWrapMode.Clamp;
        return t;
    }

    public static Texture2D BulletHole(int size, int seed, out Texture2D normal)
    {
        float s = seed * 1.7f;
        var height = new float[size * size];
        var tex = Make(size, size, (u, v) =>
        {
            float dx = u - 0.5f, dy = v - 0.5f; float d = Mathf.Sqrt(dx * dx + dy * dy); float ang = Mathf.Atan2(dy, dx);
            float rim = 0.1f * (0.8f + 0.5f * Mathf.PerlinNoise(Mathf.Cos(ang) * 3f + s, Mathf.Sin(ang) * 3f + s));
            float hole = 1f - SmoothStep(rim * 0.8f, rim, d);
            float crater = 1f - SmoothStep(rim * 1.6f, rim * 3.6f, d);
            float crack = 0f;
            for (int i = 0; i < 7; i++)
            {
                float a0 = i * 0.9f + s; float da = Mathf.Abs(Mathf.DeltaAngle(ang * Mathf.Rad2Deg, a0 * Mathf.Rad2Deg)) * Mathf.Deg2Rad;
                float w = 0.012f + 0.01f * Mathf.PerlinNoise(d * 20f, i + s);
                float len = 0.22f + 0.2f * Mathf.PerlinNoise(i * 3.1f, s);
                if (d < len) crack = Mathf.Max(crack, (1f - SmoothStep(0f, w / Mathf.Max(d, 0.02f), da)) * (1f - d / len));
            }
            float soot = 1f - SmoothStep(0.1f, 0.3f, d);
            float a = Mathf.Clamp01(Mathf.Max(hole, Mathf.Max(crater * 0.7f, Mathf.Max(crack * 0.6f, soot * 0.35f))));
            height[Mathf.Clamp((int)(v * size), 0, size - 1) * size + Mathf.Clamp((int)(u * size), 0, size - 1)] = 1f - hole - crater * 0.4f - crack * 0.2f + 0.2f;
            float shade = Mathf.Lerp(0.18f, 0.02f, hole);
            return new Color(shade, shade * 0.95f, shade * 0.9f, a);
        }, false, true, TextureWrapMode.Clamp);
        normal = NormalFromHeight(height, size, 6f);
        normal.wrapMode = TextureWrapMode.Clamp;
        return tex;
    }

    public static Texture2D Scorch(int size, int seed)
    {
        float s = seed * 4.1f;
        return Make(size, size, (u, v) =>
        {
            float dx = u - 0.5f, dy = v - 0.5f; float d = Mathf.Sqrt(dx * dx + dy * dy) * 2f;
            float n = Fbm(u, v, 8f, s, 4);
            float a = (1f - SmoothStep(0.25f + n * 0.4f, 0.9f, d)) * 0.92f;
            float streak = Mathf.PerlinNoise(Mathf.Atan2(dy, dx) * 6f + s, d * 3f) * (1f - d);
            return new Color(0.02f, 0.02f, 0.02f, Mathf.Clamp01(a * (0.7f + streak * 0.5f)));
        }, false, true, TextureWrapMode.Clamp);
    }

    // ---------- particle flipbooks (16 frames in one row; alpha fades across frames) ----------
    // The HDRP stock shaders ignore per-particle colour, so fade-out is baked into the texture sheet.
    const int Frames = 16;
    static float Env(float t) { return t < 0.08f ? t / 0.08f : Mathf.Pow(Mathf.Clamp01((1f - t) / 0.92f), 1.3f); }

    static Texture2D Flipbook(int cell, Func<float, float, int, float> shape, Color tint, bool additiveBright)
    {
        int w = cell * Frames;
        return Make(w, cell, (u, v) =>
        {
            int f = Mathf.Clamp((int)(u * Frames), 0, Frames - 1);
            float lu = u * Frames - f; float t = f / (float)(Frames - 1);
            float a = shape(lu, v, f) * Env(t);
            float edge = Mathf.Min(Mathf.Min(lu, 1f - lu), Mathf.Min(v, 1f - v));
            a *= SmoothStep(0f, 0.03f, edge);
            return additiveBright ? new Color(tint.r * a, tint.g * a, tint.b * a, a) : new Color(tint.r, tint.g, tint.b, a);
        }, false, true, TextureWrapMode.Clamp);
    }
    public static Texture2D FlipSoft(int cell = 64, bool additive = false)
    {
        return Flipbook(cell, (u, v, f) => { float d = Vector2.Distance(new Vector2(u, v), new Vector2(0.5f, 0.5f)) * 2f; return Mathf.Pow(1f - Mathf.Clamp01(d), 1.6f); }, Color.white, additive);
    }
    /// <summary>A crisp liquid droplet (hard edge, a touch thinner at the rim) - stretched along its velocity it becomes a believable streak of blood.</summary>
    public static Texture2D FlipDrop(int cell = 64)
    {
        return Flipbook(cell, (u, v, f) =>
        {
            float d = Vector2.Distance(new Vector2(u, v), new Vector2(0.5f, 0.5f)) * 2f;
            float body = 1f - SmoothStep(0.72f, 0.9f, d);
            float rim = SmoothStep(0.45f, 0.85f, d) * 0.25f;
            return Mathf.Clamp01(body * (0.98f - rim));
        }, Color.white, false);
    }
    public static Texture2D FlipPuff(int cell = 128, int seed = 1, bool additive = false)
    {
        return Flipbook(cell, (u, v, f) =>
        {
            float d = Vector2.Distance(new Vector2(u, v), new Vector2(0.5f, 0.5f)) * 2f;
            float n = Fbm(u, v, 4f, seed * 9.1f + f * 0.07f, 5);
            return Mathf.Clamp01((1f - d) * 1.6f) * Mathf.Lerp(0.35f, 1.2f, n) * (1f - SmoothStep(0.6f, 1f, d));
        }, Color.white, additive);
    }
    public static Texture2D FlipStar(int cell = 128)
    {
        return Flipbook(cell, (u, v, f) =>
        {
            float dx = u - 0.5f, dy = v - 0.5f; float d = Mathf.Sqrt(dx * dx + dy * dy) * 2f; float ang = Mathf.Atan2(dy, dx);
            float spikes = Mathf.Pow(Mathf.Abs(Mathf.Cos(ang * 2.5f + 0.4f)), 12f) + 0.5f * Mathf.Pow(Mathf.Abs(Mathf.Cos(ang * 5f)), 24f);
            float core = Mathf.Pow(1f - Mathf.Clamp01(d), 3f);
            float arms = spikes * Mathf.Pow(1f - Mathf.Clamp01(d), 1.5f);
            return Mathf.Clamp01(core * 1.2f + arms);
        }, Color.white, true);
    }
    public static Texture2D SolidWhite() { var t = new Texture2D(4, 4); var px = new Color[16]; for (int i = 0; i < 16; i++) px[i] = Color.white; t.SetPixels(px); t.Apply(); return t; }

    // ---------- UI ----------
    public static Texture2D EdgeBloodVignette(int size = 256)
    {
        return Make(size, size, (u, v) =>
        {
            float dx = u - 0.5f, dy = v - 0.5f; float d = Mathf.Sqrt(dx * dx + dy * dy) * 2f;
            float n = Fbm(u, v, 5f, 3.3f, 4);
            float a = SmoothStep(0.55f + n * 0.15f, 1.15f, d + (n - 0.5f) * 0.35f);
            return new Color(0.5f, 0.02f, 0.03f, Mathf.Clamp01(a));
        }, false, false, TextureWrapMode.Clamp);
    }
    public static Texture2D RadialDark(int size = 256, Color? color = null)
    {
        Color c0 = color ?? Color.black;
        return Make(size, size, (u, v) =>
        {
            float dx = u - 0.5f, dy = v - 0.5f; float d = Mathf.Sqrt(dx * dx + dy * dy) * 2f;
            return new Color(c0.r, c0.g, c0.b, Mathf.Clamp01(SmoothStep(0.35f, 1.1f, d)));
        }, false, false, TextureWrapMode.Clamp);
    }
    public static Texture2D HitMarker(int size = 64)
    {
        return Make(size, size, (u, v) =>
        {
            float x = (u - 0.5f) * 2f, y = (v - 0.5f) * 2f;
            float d1 = Mathf.Abs(x - y) / 1.4142f, d2 = Mathf.Abs(x + y) / 1.4142f; float r = Mathf.Sqrt(x * x + y * y);
            float on = ((d1 < 0.08f || d2 < 0.08f) && r > 0.28f && r < 0.95f) ? 1f : 0f;
            return new Color(1, 1, 1, on);
        }, false, false, TextureWrapMode.Clamp);
    }
    public static Texture2D BloodSplatUI(int size, int seed)
    {
        float[] a; var t = BloodSplat(size, seed, out a);
        return t;
    }
    public static Sprite ToSprite(Texture2D t) { return Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f), 100f); }
}
