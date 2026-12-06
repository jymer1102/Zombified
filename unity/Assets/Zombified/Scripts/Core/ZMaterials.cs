using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Looks up materials created by the Zombified setup step (Assets/Zombified/Resources/Zombified/Materials).
/// If setup hasn't been run it falls back to plain HDRP/Lit materials so the game still starts.
/// </summary>
public static class ZMaterials
{
    // World
    public const string Concrete = "M_Concrete", ConcreteDark = "M_ConcreteDark", Asphalt = "M_Asphalt", Brick = "M_Brick",
        Plaster = "M_Plaster", Metal = "M_Metal", Rust = "M_Rust", Wood = "M_Wood", Roof = "M_Roof", CarPaint = "M_CarPaint",
        Rubber = "M_Rubber", BarrelRed = "M_BarrelRed", BarrelGray = "M_BarrelGray", Crate = "M_Crate", Sidewalk = "M_Sidewalk";
    // Characters / weapons
    public const string Skin = "M_Skin", SkinRot = "M_SkinRot", Cloth = "M_Cloth", Pants = "M_Pants", Hand = "M_Hand",
        GunMetal = "M_GunMetal", GunPolymer = "M_GunPolymer", Brass = "M_Brass", Blade = "M_Blade", GrenadeBody = "M_Grenade",
        Flesh = "M_Flesh", EyeGlow = "M_EyeGlow";
    // Emissive
    public const string BulbWarm = "M_BulbWarm", LedRed = "M_LedRed", LedGreen = "M_LedGreen", AmmoGreen = "M_AmmoGreen", AmmoOlive = "M_AmmoOlive", Sign = "M_Sign";
    // Decals
    public const string DecalBullet = "D_BulletHole", DecalScorch = "D_Scorch", DecalPool = "D_BloodPool";
    public static string DecalBlood(int i) { return "D_Blood" + i; }
    public const int BloodVariants = 6;
    // Particles
    public const string PBlood = "P_Blood", PMist = "P_BloodMist", PDust = "P_Dust", PSmoke = "P_Smoke", PSpark = "P_Spark",
        PFlash = "P_Flash", PFire = "P_Fire", PTracer = "P_Tracer", PSplinter = "P_Splinter";

    static readonly Dictionary<string, Material> cache = new Dictionary<string, Material>();
    static bool warned;

    public static Material Get(string name)
    {
        if (cache.TryGetValue(name, out var m) && m != null) return m;
        m = Resources.Load<Material>("Zombified/Materials/" + name);
        if (m == null) m = Fallback(name);
        cache[name] = m;
        return m;
    }

    static Material Fallback(string name)
    {
        if (!warned) { warned = true; Debug.LogWarning("[Zombified] Materials not found. Run the menu 'Zombified > 1 - Setup Project' once. Using plain fallback materials."); }
        Shader s = Shader.Find("HDRP/Lit");
        if (s == null) s = Shader.Find("Universal Render Pipeline/Lit");
        if (s == null) s = Shader.Find("Standard");
        var m = new Material(s) { name = name };
        Random.State old = Random.state; Random.InitState(name.GetHashCode());
        Color c = Color.HSVToRGB(Random.value, 0.2f, 0.45f);
        Random.state = old;
        if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
        if (m.HasProperty("_Color")) m.SetColor("_Color", c);
        return m;
    }
}
