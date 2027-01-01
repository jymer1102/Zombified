using UnityEngine;
using UnityEngine.Rendering;

/// <summary>Creates the moonlit night: global volume (sky, fog, exposure, post-processing, RT-ready effects) and the moon.</summary>
public static class EnvironmentBuilder
{
    public static Volume Build(int level)
    {
        float t = Mathf.Clamp01((level - 1) / 4f);

        var go = new GameObject("GlobalVolume");
        var vol = go.AddComponent<Volume>(); vol.isGlobal = true; vol.priority = 10;
        var prof = ScriptableObject.CreateInstance<VolumeProfile>();
        vol.sharedProfile = prof;

        var env = VolumeUtil.GetOrAdd(prof, "VisualEnvironment");
        VolumeUtil.Set(env, "skyType", 2);                         // Gradient sky
        VolumeUtil.Set(env, "skyAmbientMode", "Dynamic");
        var sky = VolumeUtil.GetOrAdd(prof, "GradientSky");
        VolumeUtil.Set(sky, "top", new Color(0.03f, 0.05f, 0.11f));
        VolumeUtil.Set(sky, "middle", new Color(0.06f, 0.075f, 0.12f));
        VolumeUtil.Set(sky, "bottom", new Color(0.05f, 0.045f, 0.055f));
        VolumeUtil.Set(sky, "gradientDiffusion", 0.3f);

        var exp = VolumeUtil.GetOrAdd(prof, "Exposure");
        VolumeUtil.Set(exp, "mode", "Fixed");
        VolumeUtil.Set(exp, "fixedExposure", 1.8f);

        var fog = VolumeUtil.GetOrAdd(prof, "Fog");
        VolumeUtil.SetAny(fog, true, "enabled", "enable");
        VolumeUtil.Set(fog, "colorMode", "ConstantColor");
        VolumeUtil.Set(fog, "color", new Color(0.07f, 0.09f, 0.13f));
        VolumeUtil.Set(fog, "maxFogDistance", 320f);
        VolumeUtil.Set(fog, "meanFreePath", Mathf.Lerp(70f, 26f, t));
        VolumeUtil.Set(fog, "baseHeight", 0f);
        VolumeUtil.Set(fog, "maximumHeight", Mathf.Lerp(18f, 40f, t));
        VolumeUtil.Set(fog, "enableVolumetricFog", true);
        VolumeUtil.Set(fog, "albedo", new Color(0.5f, 0.55f, 0.65f));
        VolumeUtil.Set(fog, "anisotropy", 0.45f);
        VolumeUtil.Set(fog, "depthExtent", 100f);

        var shadows = VolumeUtil.GetOrAdd(prof, "HDShadowSettings");
        VolumeUtil.Set(shadows, "maxShadowDistance", 110f);

        var tone = VolumeUtil.GetOrAdd(prof, "Tonemapping"); VolumeUtil.Set(tone, "mode", "ACES");
        var bloom = VolumeUtil.GetOrAdd(prof, "Bloom");
        VolumeUtil.Set(bloom, "intensity", 0.42f); VolumeUtil.Set(bloom, "scatter", 0.7f); VolumeUtil.Set(bloom, "threshold", 0.9f);
        var vig = VolumeUtil.GetOrAdd(prof, "Vignette"); VolumeUtil.Set(vig, "intensity", 0.3f); VolumeUtil.Set(vig, "smoothness", 0.45f);
        var grain = VolumeUtil.GetOrAdd(prof, "FilmGrain"); VolumeUtil.Set(grain, "type", "Thin2"); VolumeUtil.Set(grain, "intensity", 0.28f); VolumeUtil.Set(grain, "response", 0.8f);
        var ca = VolumeUtil.GetOrAdd(prof, "ChromaticAberration"); VolumeUtil.Set(ca, "intensity", 0.07f);
        var mb = VolumeUtil.GetOrAdd(prof, "MotionBlur"); VolumeUtil.Set(mb, "intensity", 0.22f);
        var ca2 = VolumeUtil.GetOrAdd(prof, "ColorAdjustments");
        VolumeUtil.Set(ca2, "saturation", -16f); VolumeUtil.Set(ca2, "contrast", 14f); VolumeUtil.Set(ca2, "colorFilter", new Color(0.88f, 0.95f, 1f));
        var lgg = VolumeUtil.GetOrAdd(prof, "LiftGammaGain"); VolumeUtil.Set(lgg, "lift", new Vector4(0.96f, 1f, 1.06f, -0.03f));

        var ssr = VolumeUtil.GetOrAdd(prof, "ScreenSpaceReflection"); VolumeUtil.SetAny(ssr, true, "enabled", "enable");
        var ao = VolumeUtil.GetOrAdd(prof, "ScreenSpaceAmbientOcclusion", "AmbientOcclusion"); VolumeUtil.Set(ao, "intensity", 0.9f);
        var gi = VolumeUtil.GetOrAdd(prof, "GlobalIllumination"); VolumeUtil.SetAny(gi, true, "enable", "enabled");
        var cs = VolumeUtil.GetOrAdd(prof, "ContactShadows"); VolumeUtil.SetAny(cs, true, "enable", "enabled"); VolumeUtil.Set(cs, "length", 0.25f);
        VolumeUtil.GetOrAdd(prof, "PathTracing");   // present but disabled until the user toggles it

        // moonlight
        float lux = Mathf.Lerp(1.2f, 0.5f, t);
        var moon = HDLights.Create("Moon", LightType.Directional, null, Vector3.zero, new Color(0.55f, 0.66f, 1f), lux, 0, true);
        moon.transform.rotation = Quaternion.Euler(52f, -35f, 0f);

        var rt = Object.FindFirstObjectByType<RayTracingManager>();
        if (rt != null) { rt.volume = vol; }
        return vol;
    }
}
