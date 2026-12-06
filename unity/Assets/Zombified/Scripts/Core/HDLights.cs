using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

/// <summary>Creates HDRP lights with physical units (lumens for point/spot, lux for directional).</summary>
public static class HDLights
{
    public static readonly List<Light> All = new List<Light>();

    public static Light Create(string name, LightType type, Transform parent, Vector3 localPos, Color color, float intensity, float range, bool shadows, float spotAngle = 60f)
    {
        var go = new GameObject(name);
        if (parent != null) go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        var l = go.AddComponent<Light>();
        l.type = type; l.color = color; l.range = range;
        if (type == LightType.Spot) { l.spotAngle = spotAngle; l.innerSpotAngle = spotAngle * 0.65f; }
        l.shadows = shadows ? LightShadows.Soft : LightShadows.None;
        var hd = go.AddComponent<HDAdditionalLightData>();
        hd.SetIntensity(intensity, type == LightType.Directional ? LightUnit.Lux : LightUnit.Lumen);
        if (shadows) hd.EnableShadows(true);
        All.Add(l);
        return l;
    }

    public static void SetDimmer(Light l, float dimmer)
    {
        if (l == null) return;
        var hd = l.GetComponent<HDAdditionalLightData>();
        if (hd != null) hd.lightDimmer = dimmer;
    }

    public static void SetIntensity(Light l, float intensity, bool lux = false)
    {
        if (l == null) return;
        var hd = l.GetComponent<HDAdditionalLightData>();
        if (hd != null) hd.SetIntensity(intensity, lux ? LightUnit.Lux : LightUnit.Lumen);
    }

    public static float GetIntensity(Light l)
    {
        if (l == null) return 0f;
        var hd = l.GetComponent<HDAdditionalLightData>();
        return hd != null ? hd.intensity * hd.lightDimmer : l.intensity;
    }

    /// <summary>Temporary flash light (explosions, muzzle flashes) that decays and destroys itself.</summary>
    public static void Flash(Vector3 pos, Color color, float lumens, float range, float duration)
    {
        var l = Create("FlashLight", LightType.Point, null, Vector3.zero, color, lumens, range, false);
        l.transform.position = pos;
        var f = l.gameObject.AddComponent<FlashDecay>(); f.duration = duration; f.light = l;
    }
}

public class FlashDecay : MonoBehaviour
{
    public float duration = 0.2f; public Light light; float t;
    void Update()
    {
        t += Time.deltaTime;
        float k = 1f - Mathf.Clamp01(t / duration);
        HDLights.SetDimmer(light, k * k);
        if (t >= duration) { HDLights.All.Remove(light); Destroy(gameObject); }
    }
}
