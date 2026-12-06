using UnityEngine;

/// <summary>Estimates how brightly lit the player is (0 = hidden in darkness, 1 = fully lit). Drives stealth and the darkness vignette.</summary>
public class AmbientLightDetector : MonoBehaviour
{
    public static AmbientLightDetector Instance { get; private set; }
    public float detectionRadius = 22f;
    public float rescanInterval = 0.25f;
    public float smoothingSpeed = 3f;
    public float fullLightLumens = 1400f;
    public float moonBaseline = 0.06f;
    public HeadlampController headlamp;

    float target, smoothed, timer;

    void Awake() { Instance = this; }

    void Update()
    {
        timer -= Time.deltaTime;
        if (timer <= 0f) { timer = rescanInterval; Scan(); }
        smoothed = Mathf.Lerp(smoothed, target, Time.deltaTime * smoothingSpeed);
    }

    void Scan()
    {
        float sum = moonBaseline;
        Vector3 p = transform.position + Vector3.up;
        foreach (var l in HDLights.All)
        {
            if (l == null || !l.enabled || !l.gameObject.activeInHierarchy || l.type == LightType.Directional) continue;
            if (headlamp != null && l == headlamp.headlampLight) continue;
            if (l.transform.IsChildOf(transform)) continue;
            float d = Vector3.Distance(p, l.transform.position);
            if (d > detectionRadius || d > l.range) continue;
            float fall = 1f - d / l.range; fall *= fall;
            float lum = HDLights.GetIntensity(l);
            sum += Mathf.Clamp01(lum / fullLightLumens) * fall;
        }
        if (headlamp != null && headlamp.IsHeadlampActive()) sum += 0.55f;
        target = Mathf.Clamp01(sum);
    }

    public float GetLightLevel() { return smoothed; }
}
