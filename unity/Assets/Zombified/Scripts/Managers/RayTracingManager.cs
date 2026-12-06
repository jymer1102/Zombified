using System.Reflection;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Controls HDRP ray tracing at runtime. Presets:
///  Off          - screen-space reflections / AO / GI (works on any GPU)
///  Ray Traced   - ray-traced reflections, AO and shadows
///  Ultra        - + ray-traced global illumination, quality reflections
///  Path Tracing - full path tracer (very heavy; screenshots / RTX 4080+)
/// Hotkeys: F10 cycle preset, F11 path tracing, F9 shadow/quality toggle, [ and ] brightness.
/// Requires: Windows, DirectX 12, DXR-capable GPU (RTX / RX 6000+), HDRP with Ray Tracing enabled (done by the Setup menu).
/// </summary>
public class RayTracingManager : MonoBehaviour
{
    public static RayTracingManager Instance { get; private set; }
    public enum Preset { Off, RayTraced, Ultra, PathTracing }

    public Volume volume;
    public Preset current = Preset.Off;
    public float baseExposureEV = 1.8f;
    public bool Supported { get; private set; }
    float brightness; // positive = brighter

    void Awake()
    {
        Instance = this;
        Supported = SystemInfo.supportsRayTracing && SystemInfo.graphicsDeviceType == GraphicsDeviceType.Direct3D12;
    }

    void Start()
    {
        var save = SaveSystem.Instance;
        brightness = save != null ? save.LoadExposure() : 0f;
        int saved = save != null ? save.LoadRayTracingPreset() : -1;
        current = saved >= 0 ? (Preset)saved : (Supported ? Preset.RayTraced : Preset.Off);
        if (!Supported) current = Preset.Off;
        Apply(current, false);
        ApplyExposure();
    }

    void Update()
    {
        if (PauseMenuController.Instance != null && PauseMenuController.Instance.IsPaused) return;
        if (GameInput.ToggleRayTracingDown) Cycle();
        if (GameInput.PathTracingDown) Apply(current == Preset.PathTracing ? Preset.RayTraced : Preset.PathTracing, true);
        if (GameInput.ExposureUpDown) { brightness += 0.4f; ApplyExposure(); Notify("Brightness " + brightness.ToString("+0.0;-0.0;0.0")); }
        if (GameInput.ExposureDownDown) { brightness -= 0.4f; ApplyExposure(); Notify("Brightness " + brightness.ToString("+0.0;-0.0;0.0")); }
    }

    public void Cycle()
    {
        Preset next = current == Preset.PathTracing ? Preset.Off : (Preset)(((int)current + 1) % 3);
        Apply(next, true);
    }

    public string Label(Preset p)
    {
        switch (p) { case Preset.Off: return "Ray Tracing OFF (screen-space)"; case Preset.RayTraced: return "Ray Traced reflections / AO / shadows"; case Preset.Ultra: return "Ray Traced + Global Illumination"; default: return "PATH TRACING"; }
    }

    void Notify(string msg) { if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup(msg, new Color(0.8f, 0.85f, 1f)); }

    public void ApplyExposure()
    {
        if (volume == null) return;
        var exp = VolumeUtil.Get(volume.sharedProfile, "Exposure");
        VolumeUtil.Set(exp, "fixedExposure", baseExposureEV - brightness);
        if (SaveSystem.Instance != null) SaveSystem.Instance.SaveExposure(brightness);
    }

    public void Apply(Preset p, bool notify)
    {
        if (p != Preset.Off && !Supported)
        {
            if (notify) Notify("Ray tracing needs DirectX 12 + an RTX / DXR GPU");
            p = Preset.Off;
        }
        current = p;
        if (SaveSystem.Instance != null) SaveSystem.Instance.SaveRayTracingPreset((int)p);
        if (volume != null)
        {
            var prof = volume.sharedProfile;
            bool rt = p != Preset.Off;
            var ssr = VolumeUtil.Get(prof, "ScreenSpaceReflection");
            VolumeUtil.SetAny(ssr, true, "enabled", "enable");
            VolumeUtil.Set(ssr, "tracing", rt ? "RayTracing" : "RayMarching");
            VolumeUtil.Set(ssr, "mode", p == Preset.Ultra || p == Preset.PathTracing ? "Quality" : "Performance");
            var ao = VolumeUtil.Get(prof, "ScreenSpaceAmbientOcclusion", "AmbientOcclusion");
            VolumeUtil.Set(ao, "rayTracing", rt);
            var gi = VolumeUtil.Get(prof, "GlobalIllumination");
            VolumeUtil.SetAny(gi, true, "enable", "enabled");
            VolumeUtil.Set(gi, "tracing", (p == Preset.Ultra || p == Preset.PathTracing) ? "RayTracing" : "RayMarching");
            VolumeUtil.Set(gi, "mode", p == Preset.Ultra ? "Quality" : "Performance");
            var pt = VolumeUtil.Get(prof, "PathTracing");
            VolumeUtil.Set(pt, "enable", p == Preset.PathTracing);
            VolumeUtil.Set(pt, "maximumSamples", 96);
            VolumeUtil.Set(pt, "maximumDepth", 6);
        }
        SetRayTracedShadows(p != Preset.Off);
        if (notify) Notify(Label(p));
    }

    static readonly PropertyInfo rtShadowProp = System.Type.GetType("UnityEngine.Rendering.HighDefinition.HDAdditionalLightData, Unity.RenderPipelines.HighDefinition.Runtime")?.GetProperty("useRayTracedShadows");

    void SetRayTracedShadows(bool on)
    {
        if (rtShadowProp == null) return;
        foreach (var l in HDLights.All)
        {
            if (l == null || l.shadows == LightShadows.None) continue;
            var hd = l.GetComponent(rtShadowProp.DeclaringType);
            if (hd != null) { try { rtShadowProp.SetValue(hd, on); } catch { } }
        }
    }
}
