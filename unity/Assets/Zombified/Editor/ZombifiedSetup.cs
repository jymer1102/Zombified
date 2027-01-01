#if UNITY_EDITOR
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// One-click project setup for Zombified:  Zombified > 1 - Setup Project
/// Creates layers, bakes procedural textures + HDRP materials, enables HDRP ray tracing / decals, sets DX12, builds the scenes.
/// </summary>
public static class ZombifiedSetup
{
    const string Root = "Assets/Zombified/Resources/Zombified";
    const string TexDir = Root + "/Textures";
    const string MatDir = Root + "/Materials";
    const string SceneDir = "Assets/Zombified/Scenes";

    [MenuItem("Zombified/0 - Install Required Packages")]
    public static void InstallPackages()
    {
        UnityEditor.PackageManager.Client.Add("com.unity.ai.navigation");
        UnityEditor.PackageManager.Client.Add("com.unity.inputsystem");
        EditorUtility.DisplayDialog("Zombified", "Installing AI Navigation + Input System packages.\n\nWait for the import to finish (a restart prompt may appear), then run:\nZombified > 1 - Setup Project", "OK");
    }

    [MenuItem("Zombified/1 - Setup Project (HDRP + Ray Tracing + Scenes)")]
    public static void SetupProject()
    {
        if (GraphicsSettings.currentRenderPipeline == null || !GraphicsSettings.currentRenderPipeline.GetType().Name.Contains("HDRenderPipelineAsset"))
        {
            if (!EditorUtility.DisplayDialog("Zombified", "This project does not seem to use HDRP.\nCreate a new project with the '3D (HDRP)' template and copy Assets/Zombified into it.\n\nContinue anyway?", "Continue", "Cancel")) return;
        }
        try
        {
            EditorUtility.DisplayProgressBar("Zombified", "Layers", 0.05f); EnsureLayers();
            EditorUtility.DisplayProgressBar("Zombified", "Textures & materials", 0.15f); BuildAssets();
            EditorUtility.DisplayProgressBar("Zombified", "HDRP settings", 0.7f); ConfigureHdrp();
            EditorUtility.DisplayProgressBar("Zombified", "Player settings", 0.8f); ConfigurePlayer();
            EditorUtility.DisplayProgressBar("Zombified", "Scenes", 0.9f); BuildScenes();
        }
        finally { EditorUtility.ClearProgressBar(); }
        AssetDatabase.SaveAssets(); AssetDatabase.Refresh();
        EditorUtility.DisplayDialog("Zombified", "Setup complete.\n\nNEXT STEPS:\n1) Window > Rendering > HDRP Wizard > 'HDRP + DXR' tab > Fix All  (finishes ray tracing setup)\n2) Restart the editor if Unity asks (DirectX 12 switch)\n3) Menu: Zombified > Play From Main Menu", "OK");
    }

    [MenuItem("Zombified/2 - Open HDRP Wizard (fix ray tracing)")]
    public static void OpenWizard() { EditorApplication.ExecuteMenuItem("Window/Rendering/HDRP Wizard"); }

    [MenuItem("Zombified/Play From Main Menu")]
    public static void PlayMenu() { PlayScene("MainMenu"); }
    [MenuItem("Zombified/Quick Test - Level 1")]
    public static void PlayLevel1() { PlayScene("Map_Level_1"); }
    [MenuItem("Zombified/Quick Test - Level 5 (Boss)")]
    public static void PlayLevel5() { PlayScene("Map_Level_5"); }

    static void PlayScene(string name)
    {
        string path = SceneDir + "/" + name + ".unity";
        if (!File.Exists(path)) { EditorUtility.DisplayDialog("Zombified", "Run 'Zombified > 1 - Setup Project' first.", "OK"); return; }
        if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        EditorSceneManager.OpenScene(path); EditorApplication.isPlaying = true;
    }

    // ------------------------------------------------------------------ layers
    static void EnsureLayers()
    {
        var tm = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/TagManager.asset")[0]);
        var layers = tm.FindProperty("layers");
        foreach (var n in new[] { "Player", "Zombie", "Corpse" })
        {
            bool exists = false;
            for (int i = 0; i < layers.arraySize; i++) if (layers.GetArrayElementAtIndex(i).stringValue == n) exists = true;
            if (exists) continue;
            for (int i = 8; i < layers.arraySize; i++)
                if (string.IsNullOrEmpty(layers.GetArrayElementAtIndex(i).stringValue)) { layers.GetArrayElementAtIndex(i).stringValue = n; break; }
        }
        tm.ApplyModifiedProperties();
    }

    // ------------------------------------------------------------------ textures & materials
    static Texture2D Save(Texture2D tex, string name, bool normal = false, bool srgb = true, bool clamp = false, bool alpha = false)
    {
        Directory.CreateDirectory(TexDir);
        string path = TexDir + "/" + name + ".png";
        File.WriteAllBytes(path, tex.EncodeToPNG());
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
        var imp = (TextureImporter)AssetImporter.GetAtPath(path);
        imp.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
        imp.sRGBTexture = srgb && !normal;
        imp.wrapMode = clamp ? TextureWrapMode.Clamp : TextureWrapMode.Repeat;
        imp.mipmapEnabled = true; imp.anisoLevel = 8; imp.maxTextureSize = 2048;
        imp.alphaIsTransparency = alpha; imp.alphaSource = alpha ? TextureImporterAlphaSource.FromInput : TextureImporterAlphaSource.None;
        imp.SaveAndReimport();
        Object.DestroyImmediate(tex);
        return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    }

    static Shader Lit => Shader.Find("HDRP/Lit");
    static Shader Unlit => Shader.Find("HDRP/Unlit");
    static Shader DecalShader => Shader.Find("HDRP/Decal");

    static void ResetKeywords(Material m)
    {
        var t = System.Type.GetType("UnityEditor.Rendering.HighDefinition.HDShaderUtils, Unity.RenderPipelines.HighDefinition.Editor");
        if (t == null) return;
        foreach (var mi in t.GetMethods(BindingFlags.Public | BindingFlags.Static))
        {
            if (mi.Name != "ResetMaterialKeywords") continue;
            var ps = mi.GetParameters(); if (ps.Length == 0 || ps[0].ParameterType != typeof(Material)) continue;
            var args = new object[ps.Length]; args[0] = m;
            for (int i = 1; i < ps.Length; i++) args[i] = ps[i].HasDefaultValue ? ps[i].DefaultValue : null;
            try { mi.Invoke(null, args); } catch { }
            return;
        }
    }

    static Material Create(string name, Shader sh)
    {
        Directory.CreateDirectory(MatDir);
        string path = MatDir + "/" + name + ".mat";
        var old = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (old != null) AssetDatabase.DeleteAsset(path);
        var m = new Material(sh); AssetDatabase.CreateAsset(m, path); return m;
    }

    static Material MakeLit(string name, Texture2D albedo, Texture2D normal, Color tint, float metallic, float smooth, float normalScale = 1f)
    {
        var m = Create(name, Lit);
        m.SetColor("_BaseColor", tint); if (albedo != null) m.SetTexture("_BaseColorMap", albedo);
        if (normal != null) { m.SetTexture("_NormalMap", normal); m.SetFloat("_NormalScale", normalScale); m.EnableKeyword("_NORMALMAP"); m.EnableKeyword("_NORMALMAP_TANGENT_SPACE"); }
        m.SetFloat("_Metallic", metallic); m.SetFloat("_Smoothness", smooth);
        ResetKeywords(m); EditorUtility.SetDirty(m); return m;
    }

    static Material MakeEmissive(string name, Color color, float nits)
    {
        var m = MakeLit(name, null, null, new Color(color.r * 0.2f, color.g * 0.2f, color.b * 0.2f), 0f, 0.3f);
        m.SetColor("_EmissiveColorLDR", color); m.SetFloat("_UseEmissiveIntensity", 1f); m.SetFloat("_EmissiveIntensity", nits); m.SetFloat("_EmissiveIntensityUnit", 0f);
        m.SetColor("_EmissiveColor", color * nits); m.SetFloat("_EmissiveExposureWeight", 1f);
        m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
        EditorUtility.SetDirty(m); return m;
    }

    static void Transparent(Material m, bool additive, bool lit)
    {
        m.SetFloat("_SurfaceType", 1f); m.SetFloat("_BlendMode", additive ? 1f : 0f);
        m.SetFloat("_SrcBlend", additive ? (lit ? 5f : 1f) : 5f); m.SetFloat("_DstBlend", additive ? 1f : 10f);
        m.SetFloat("_AlphaSrcBlend", 1f); m.SetFloat("_AlphaDstBlend", additive ? 1f : 10f);
        m.SetFloat("_ZWrite", 0f); m.SetFloat("_TransparentZWrite", 0f);
        m.SetFloat("_CullMode", 0f); m.SetFloat("_CullModeForward", 0f); m.SetFloat("_DoubleSidedEnable", 1f);
        m.SetFloat("_AlphaCutoffEnable", 0f); m.SetFloat("_EnableFogOnTransparent", 1f); m.SetFloat("_RenderQueueType", 5f);
        m.SetFloat("_ReceivesSSRTransparent", 0f);
        m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); m.EnableKeyword("_ENABLE_FOG_ON_TRANSPARENT");
        m.SetOverrideTag("RenderType", "Transparent");
        ResetKeywords(m);
        m.renderQueue = 3000;
        EditorUtility.SetDirty(m);
    }

    static Material MakeParticleLit(string name, Texture2D sheet, Color color, float smooth)
    {
        var m = MakeLit(name, sheet, null, color, 0f, smooth); Transparent(m, false, true); return m;
    }
    static Material MakeParticleUnlit(string name, Texture2D sheet, Color hdr, bool additive)
    {
        var m = Create(name, Unlit);
        m.SetColor("_UnlitColor", hdr); if (sheet != null) m.SetTexture("_UnlitColorMap", sheet);
        Transparent(m, additive, false); return m;
    }

    static Material MakeDecal(string name, Texture2D albedo, Texture2D mask)
    {
        var m = Create(name, DecalShader);
        m.SetTexture("_BaseColorMap", albedo); m.SetColor("_BaseColor", Color.white);
        m.SetFloat("_AffectAlbedo", 1f); m.SetFloat("_AffectNormal", 0f); m.SetFloat("_AffectMetal", 0f); m.SetFloat("_AffectAO", 0f); m.SetFloat("_AffectEmission", 0f);
        if (mask != null) { m.SetTexture("_MaskMap", mask); m.SetFloat("_AffectSmoothness", 1f); m.EnableKeyword("_MASKMAP"); } else m.SetFloat("_AffectSmoothness", 0f);
        ResetKeywords(m); EditorUtility.SetDirty(m); return m;
    }

    static void BuildAssets()
    {
        Texture2D n;
        // ---- world surfaces
        var concrete = ProceduralTextures.Grunge(512, 1, new Color(0.26f, 0.26f, 0.27f), new Color(0.5f, 0.5f, 0.5f), 4, 0.35f, 0.55f, new Color(0.07f, 0.07f, 0.065f), 3f, out n);
        var concreteN = n; concrete = Save(concrete, "concrete", false); concreteN = Save(concreteN, "concrete_n", true);
        MakeLit(ZMaterials.Concrete, concrete, concreteN, Color.white, 0f, 0.25f);
        MakeLit(ZMaterials.ConcreteDark, concrete, concreteN, new Color(0.55f, 0.55f, 0.58f), 0f, 0.2f);
        MakeLit(ZMaterials.Roof, concrete, concreteN, new Color(0.4f, 0.4f, 0.42f), 0f, 0.3f);
        MakeLit(ZMaterials.Sidewalk, concrete, concreteN, new Color(0.9f, 0.88f, 0.84f), 0f, 0.3f);
        var asph = ProceduralTextures.Grunge(512, 2, new Color(0.07f, 0.07f, 0.075f), new Color(0.17f, 0.17f, 0.18f), 6, 0.65f, 0.45f, new Color(0.02f, 0.02f, 0.025f), 2.5f, out n);
        asph = Save(asph, "asphalt"); var asphN = Save(n, "asphalt_n", true);
        MakeLit(ZMaterials.Asphalt, asph, asphN, Color.white, 0f, 0.55f);   // wet-ish: great with ray traced reflections
        var brick = ProceduralTextures.Brick(512, 3, out n); brick = Save(brick, "brick"); var brickN = Save(n, "brick_n", true);
        MakeLit(ZMaterials.Brick, brick, brickN, Color.white, 0f, 0.2f, 1.2f);
        var plaster = ProceduralTextures.Grunge(512, 4, new Color(0.4f, 0.37f, 0.32f), new Color(0.62f, 0.59f, 0.53f), 5, 0.3f, 0.7f, new Color(0.14f, 0.1f, 0.06f), 2f, out n);
        plaster = Save(plaster, "plaster"); var plasterN = Save(n, "plaster_n", true);
        MakeLit(ZMaterials.Plaster, plaster, plasterN, Color.white, 0f, 0.15f);
        var wood = ProceduralTextures.Wood(512, 5, new Color(0.18f, 0.1f, 0.06f), new Color(0.42f, 0.27f, 0.15f), out n);
        wood = Save(wood, "wood"); var woodN = Save(n, "wood_n", true);
        MakeLit(ZMaterials.Wood, wood, woodN, Color.white, 0f, 0.25f);
        MakeLit(ZMaterials.Crate, wood, woodN, new Color(0.85f, 0.75f, 0.6f), 0f, 0.2f);
        var metal = ProceduralTextures.Grunge(512, 6, new Color(0.22f, 0.24f, 0.27f), new Color(0.46f, 0.48f, 0.52f), 10, 0.2f, 0.35f, new Color(0.34f, 0.17f, 0.08f), 2f, out n);
        metal = Save(metal, "metal"); var metalN = Save(n, "metal_n", true);
        MakeLit(ZMaterials.Metal, metal, metalN, Color.white, 0.85f, 0.55f);
        MakeLit(ZMaterials.CarPaint, metal, metalN, new Color(0.25f, 0.33f, 0.45f), 0.75f, 0.75f);
        MakeLit(ZMaterials.BarrelGray, metal, metalN, new Color(0.5f, 0.55f, 0.5f), 0.8f, 0.5f);
        MakeLit(ZMaterials.BarrelRed, metal, metalN, new Color(0.85f, 0.12f, 0.08f), 0.7f, 0.6f);
        var rust = ProceduralTextures.Grunge(512, 7, new Color(0.22f, 0.1f, 0.06f), new Color(0.5f, 0.26f, 0.12f), 8, 0.4f, 0.7f, new Color(0.07f, 0.03f, 0.02f), 3f, out n);
        rust = Save(rust, "rust"); var rustN = Save(n, "rust_n", true);
        MakeLit(ZMaterials.Rust, rust, rustN, Color.white, 0.55f, 0.3f);
        MakeLit(ZMaterials.Rubber, null, null, new Color(0.03f, 0.03f, 0.03f), 0f, 0.35f);
        MakeLit(ZMaterials.Sign, metal, metalN, new Color(0.12f, 0.14f, 0.12f), 0.6f, 0.5f);

        // ---- characters & weapons
        var skin = ProceduralTextures.Skin(512, 8, new Color(0.38f, 0.45f, 0.34f), new Color(0.62f, 0.66f, 0.55f), new Color(0.2f, 0.1f, 0.18f), out n);
        skin = Save(skin, "skin"); var skinN = Save(n, "skin_n", true);
        MakeLit(ZMaterials.SkinRot, skin, skinN, Color.white, 0f, 0.35f);
        MakeLit(ZMaterials.Skin, skin, skinN, Color.white, 0f, 0.35f);
        var flesh = ProceduralTextures.Skin(256, 9, new Color(0.3f, 0.03f, 0.04f), new Color(0.55f, 0.08f, 0.07f), new Color(0.15f, 0f, 0.02f), out n);
        flesh = Save(flesh, "flesh"); var fleshN = Save(n, "flesh_n", true);
        MakeLit(ZMaterials.Flesh, flesh, fleshN, Color.white, 0f, 0.85f);                 // glossy wet meat
        var cloth = ProceduralTextures.Cloth(512, 10, new Color(0.3f, 0.32f, 0.27f), out n); cloth = Save(cloth, "cloth"); var clothN = Save(n, "cloth_n", true);
        MakeLit(ZMaterials.Cloth, cloth, clothN, Color.white, 0f, 0.1f);
        var pants = ProceduralTextures.Cloth(512, 11, new Color(0.16f, 0.18f, 0.25f), out n); pants = Save(pants, "pants"); var pantsN = Save(n, "pants_n", true);
        MakeLit(ZMaterials.Pants, pants, pantsN, Color.white, 0f, 0.1f);
        MakeLit(ZMaterials.Hand, skin, skinN, new Color(0.85f, 0.7f, 0.62f), 0f, 0.3f);
        MakeLit(ZMaterials.GunMetal, metal, metalN, new Color(0.5f, 0.5f, 0.55f), 1f, 0.7f);
        MakeLit(ZMaterials.GunPolymer, null, null, new Color(0.04f, 0.04f, 0.045f), 0f, 0.4f);
        MakeLit(ZMaterials.Brass, null, null, new Color(0.8f, 0.55f, 0.18f), 1f, 0.75f);
        MakeLit(ZMaterials.Blade, metal, metalN, new Color(0.85f, 0.87f, 0.9f), 1f, 0.85f);
        MakeLit(ZMaterials.GrenadeBody, null, null, new Color(0.15f, 0.22f, 0.12f), 0.3f, 0.45f);
        MakeLit(ZMaterials.AmmoOlive, metal, metalN, new Color(0.3f, 0.34f, 0.2f), 0.4f, 0.4f);

        // ---- emissive (nits; exposure ~EV1.8 so ~40 nits is bright)
        MakeEmissive(ZMaterials.BulbWarm, new Color(1f, 0.8f, 0.5f), 45f);
        MakeEmissive(ZMaterials.LedRed, new Color(1f, 0.05f, 0.03f), 14f);
        MakeEmissive(ZMaterials.LedGreen, new Color(0.1f, 1f, 0.2f), 12f);
        MakeEmissive(ZMaterials.AmmoGreen, new Color(0.2f, 1f, 0.35f), 6f);
        MakeEmissive(ZMaterials.EyeGlow, new Color(1f, 0.2f, 0.05f), 18f);

        // ---- decals (blood variants share a glossy mask so wet blood reflects in ray tracing)
        for (int i = 0; i < ZMaterials.BloodVariants; i++)
        {
            float[] a; var tex = ProceduralTextures.BloodSplat(256, i + 1, out a);
            var mask = ProceduralTextures.DecalMask(a, 256, 0.92f);
            MakeDecal(ZMaterials.DecalBlood(i), Save(tex, "blood_" + i, false, true, true, true), Save(mask, "blood_mask_" + i, false, false, true));
        }
        { float[] a; var tex = ProceduralTextures.BloodSplat(256, 77, out a); var mask = ProceduralTextures.DecalMask(a, 256, 0.97f);
          MakeDecal(ZMaterials.DecalPool, Save(tex, "pool", false, true, true, true), Save(mask, "pool_mask", false, false, true)); }
        var hole = ProceduralTextures.BulletHole(128, 1, out n); Object.DestroyImmediate(n);
        MakeDecal(ZMaterials.DecalBullet, Save(hole, "bullethole", false, true, true, true), null);
        MakeDecal(ZMaterials.DecalScorch, Save(ProceduralTextures.Scorch(256, 3), "scorch", false, true, true, true), null);

        // ---- particles (flipbooks bake the fade-out)
        var soft = Save(ProceduralTextures.FlipSoft(64, false), "fb_soft", false, true, true, true);
        var softAdd = Save(ProceduralTextures.FlipSoft(64, true), "fb_soft_add", false, true, true, true);
        var puff = Save(ProceduralTextures.FlipPuff(128, 1, false), "fb_puff", false, true, true, true);
        var puffAdd = Save(ProceduralTextures.FlipPuff(128, 2, true), "fb_puff_add", false, true, true, true);
        var star = Save(ProceduralTextures.FlipStar(128), "fb_star", false, true, true, true);
        var drop = Save(ProceduralTextures.FlipDrop(64), "fb_drop", false, true, true, true);     // crisp droplets (the soft dots looked like fuzzy red dots)
        MakeParticleLit(ZMaterials.PBlood, drop, new Color(0.28f, 0.005f, 0.012f, 1f), 0.95f);
        MakeParticleLit(ZMaterials.PMist, puff, new Color(0.3f, 0.01f, 0.02f, 0.55f), 0.2f);
        MakeParticleLit(ZMaterials.PDust, puff, new Color(0.5f, 0.48f, 0.44f, 0.6f), 0f);
        MakeParticleLit(ZMaterials.PSmoke, puff, new Color(0.2f, 0.2f, 0.22f, 0.75f), 0f);
        MakeParticleLit(ZMaterials.PSplinter, soft, new Color(0.3f, 0.19f, 0.09f, 1f), 0.1f);
        MakeParticleUnlit(ZMaterials.PSpark, softAdd, new Color(7f, 3.2f, 0.9f, 1f), true);
        MakeParticleUnlit(ZMaterials.PFlash, star, new Color(12f, 8f, 3.5f, 1f), true);
        MakeParticleUnlit(ZMaterials.PFire, puffAdd, new Color(5f, 1.8f, 0.4f, 1f), true);
        var white = Save(ProceduralTextures.SolidWhite(), "white");
        MakeParticleUnlit(ZMaterials.PTracer, white, new Color(10f, 7f, 3f, 1f), true);

        BuildArt();
        AssetDatabase.SaveAssets();
    }

    // ------------------------------------------------------------------ hand-made art (Assets/Zombified/Art)
    const string ArtRoot = "Assets/Zombified/Art";

    /// <summary>Configure the importer for one of the art PNGs and return it. Returns null if the file is not there.</summary>
    static Texture2D ArtTex(string rel, bool normal, bool srgb, bool clamp, bool alpha, int maxSize = 2048)
    {
        string path = ArtRoot + "/" + rel;
        if (!File.Exists(path)) return null;
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
        var imp = AssetImporter.GetAtPath(path) as TextureImporter;
        if (imp == null) return null;
        imp.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
        imp.sRGBTexture = srgb && !normal;
        imp.wrapMode = clamp ? TextureWrapMode.Clamp : TextureWrapMode.Repeat;
        imp.mipmapEnabled = true; imp.anisoLevel = 8; imp.maxTextureSize = maxSize;
        imp.alphaSource = alpha ? TextureImporterAlphaSource.FromInput : TextureImporterAlphaSource.None;
        imp.alphaIsTransparency = alpha;
        imp.isReadable = false;
        imp.SaveAndReimport();
        return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    }

    static Material MakeArtDecal(string matName, string stem, bool withNormal, bool withMask)
    {
        var albedo = ArtTex("Decals/" + stem + ".png", false, true, true, true, 1024);
        if (albedo == null) return null;
        var normal = withNormal ? ArtTex("Decals/" + stem + "_n.png", true, false, true, false, 1024) : null;
        var mask = withMask ? ArtTex("Decals/" + stem + "_mask.png", false, false, true, false, 1024) : null;
        var m = Create(matName, DecalShader);
        m.SetTexture("_BaseColorMap", albedo); m.SetColor("_BaseColor", Color.white);
        m.SetFloat("_AffectAlbedo", 1f); m.SetFloat("_AffectMetal", 0f); m.SetFloat("_AffectAO", 0f); m.SetFloat("_AffectEmission", 0f);
        if (normal != null) { m.SetTexture("_NormalMap", normal); m.SetFloat("_AffectNormal", 1f); m.EnableKeyword("_NORMALMAP"); } else m.SetFloat("_AffectNormal", 0f);
        if (mask != null) { m.SetTexture("_MaskMap", mask); m.SetFloat("_AffectSmoothness", 1f); m.EnableKeyword("_MASKMAP"); } else m.SetFloat("_AffectSmoothness", 0f);
        ResetKeywords(m); EditorUtility.SetDirty(m); return m;
    }

    static void BuildArt()
    {
        if (!Directory.Exists(ArtRoot)) { Debug.Log("[Zombified] Assets/Zombified/Art not found - skipping hand-made art."); return; }

        // ground (the brown texture) and weathered boards
        var g = ArtTex("Surfaces/ground.png", false, true, false, false); var gn = ArtTex("Surfaces/ground_n.png", true, false, false, false);
        if (g != null) MakeLit(ZMaterials.Ground, g, gn, Color.white, 0f, 0.2f, 1f);
        var p = ArtTex("Surfaces/plank.png", false, true, false, false); var pn = ArtTex("Surfaces/plank_n.png", true, false, false, false);
        if (p != null)
        {
            MakeLit(ZMaterials.Plank0, p, pn, Color.white, 0f, 0.22f, 1f);
            MakeLit(ZMaterials.Plank1, p, pn, new Color(0.72f, 0.68f, 0.64f), 0f, 0.2f, 1f);
            MakeLit(ZMaterials.Plank2, p, pn, new Color(1f, 0.9f, 0.82f), 0f, 0.24f, 1f);
            MakeLit(ZMaterials.Frame, p, pn, new Color(1f, 0.72f, 0.5f), 0f, 0.3f, 1f);     // rust-brown painted frame
        }

        // graffiti: one alpha-blended material per image
        if (Directory.Exists(ArtRoot + "/Graffiti"))
            foreach (var f in Directory.GetFiles(ArtRoot + "/Graffiti", "graffiti_*.png"))
            {
                string name = Path.GetFileNameWithoutExtension(f); string id = name.Substring("graffiti_".Length);
                var t = ArtTex("Graffiti/" + name + ".png", false, true, true, true, 2048);
                if (t == null) continue;
                var m = MakeLit(ZMaterials.Graffiti(id), t, null, Color.white, 0f, 0.3f);
                Transparent(m, false, true);
            }

        // blood, grime and friends (these replace the old procedural decals of the same name)
        for (int i = 0; i < ZMaterials.BloodVariants; i++) MakeArtDecal(ZMaterials.DecalBlood(i), "blood_" + i, true, true);
        for (int i = 0; i < ZMaterials.BloodWallVariants; i++) MakeArtDecal(ZMaterials.DecalBloodWall(i), "blood_wall_" + i, true, true);
        MakeArtDecal(ZMaterials.DecalPool, "blood_pool", true, true);
        for (int i = 0; i < ZMaterials.DripVariants; i++) MakeArtDecal(ZMaterials.DecalDrip(i), "blood_drip_" + i, false, false);
        for (int i = 0; i < ZMaterials.SmearVariants; i++) MakeArtDecal(ZMaterials.DecalSmear(i), "blood_smear_" + i, false, false);
        for (int i = 0; i < ZMaterials.HandVariants; i++) MakeArtDecal(ZMaterials.DecalHand(i), "blood_hand_" + i, false, false);
        MakeArtDecal(ZMaterials.DecalArc(0), "blood_arc_0", false, false);
        for (int i = 0; i < ZMaterials.ClawVariants; i++) MakeArtDecal(ZMaterials.DecalClaw(i), "claw_" + i, false, false);
        MakeArtDecal(ZMaterials.DecalCrack(0), "crack_0", false, false);
        for (int i = 0; i < ZMaterials.BlotchVariants; i++) MakeArtDecal(ZMaterials.DecalBlotch(i), "grime_blotch_" + i, false, false);
        for (int i = 0; i < ZMaterials.StreakVariants; i++) MakeArtDecal(ZMaterials.DecalStreak(i), "grime_streak_" + i, false, false);
        MakeArtDecal(ZMaterials.DecalPuddle(0), "puddle_0", false, true);       // glossy: reflects in ray tracing
        Debug.Log("[Zombified] Hand-made art imported (ground, boards, graffiti, blood, grime).");
    }

    // ------------------------------------------------------------------ HDRP asset
    static void ConfigureHdrp()
    {
        int count = 0, ok = 0;
        foreach (var guid in AssetDatabase.FindAssets("t:HDRenderPipelineAsset"))
        {
            var asset = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>(AssetDatabase.GUIDToAssetPath(guid));
            if (asset == null) continue;
            var so = new SerializedObject(asset); count++;
            ok += SetBool(so, "supportRayTracing", true) + SetBool(so, "supportDecals", true) + SetBool(so, "supportSSR", true) + SetBool(so, "supportSSAO", true)
                + SetBool(so, "supportSSGI", true) + SetBool(so, "supportVolumetrics", true) + SetBool(so, "supportMotionVectors", true) + SetBool(so, "supportContactShadows", true);
            ok += SetInt(so, "supportedRayTracingMode", 3) + SetInt(so, "supportedLitShaderMode", 3);
            ok += SetInt(so, "decalSettings.atlasWidth", 4096) + SetInt(so, "decalSettings.atlasHeight", 4096) + SetInt(so, "decalSettings.drawDistance", 200);
            so.ApplyModifiedPropertiesWithoutUndo(); EditorUtility.SetDirty(asset);
        }
        Debug.Log("[Zombified] Configured " + count + " HDRP asset(s), " + ok + " settings applied. Anything not applied can be set in the asset inspector or the HDRP Wizard.");
    }
    static int SetBool(SerializedObject so, string name, bool v) { var p = so.FindProperty("m_RenderPipelineSettings." + name); if (p == null) return 0; p.boolValue = v; return 1; }
    static int SetInt(SerializedObject so, string name, int v) { var p = so.FindProperty("m_RenderPipelineSettings." + name); if (p == null) return 0; p.intValue = v; return 1; }

    static void ConfigurePlayer()
    {
        PlayerSettings.productName = "Zombified";
        PlayerSettings.colorSpace = ColorSpace.Linear;
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneWindows64, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneWindows64, new[] { UnityEngine.Rendering.GraphicsDeviceType.Direct3D12, UnityEngine.Rendering.GraphicsDeviceType.Direct3D11 });
        PlayerSettings.defaultScreenWidth = 1920; PlayerSettings.defaultScreenHeight = 1080;
        PlayerSettings.fullScreenMode = FullScreenMode.FullScreenWindow;
    }

    // ------------------------------------------------------------------ scenes
    static void BuildScenes()
    {
        Directory.CreateDirectory(SceneDir);
        var list = new System.Collections.Generic.List<EditorBuildSettingsScene>();
        MakeScene("MainMenu", SceneBootstrap.Kind.MainMenu, 1, list);
        for (int i = 1; i <= 5; i++) MakeScene("Map_Level_" + i, SceneBootstrap.Kind.Level, i, list);
        EditorBuildSettings.scenes = list.ToArray();
        EditorSceneManager.OpenScene(SceneDir + "/MainMenu.unity");
    }

    static void MakeScene(string name, SceneBootstrap.Kind kind, int level, System.Collections.Generic.List<EditorBuildSettingsScene> list)
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var go = new GameObject("Bootstrap"); var sb = go.AddComponent<SceneBootstrap>(); sb.kind = kind; sb.level = level;
        string path = SceneDir + "/" + name + ".unity";
        EditorSceneManager.SaveScene(scene, path);
        list.Add(new EditorBuildSettingsScene(path, true));
    }
}
#endif
