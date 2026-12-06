using UnityEngine;

/// <summary>Attached to a weapon's muzzle transform. Plays flash, sparks, smoke and a short-lived real light.</summary>
public class MuzzleFlash : MonoBehaviour
{
    public Light flashLight;
    public float duration = 0.045f;
    float t;

    public void Play(float scale, float lumens)
    {
        var v = VfxHub.Instance;
        if (v != null)
        {
            Vector3 p = transform.position, f = transform.forward;
            v.Emit(v.flash, p + f * 0.02f, f, 2, 0f, 0f, 0, 0.14f * scale, 0.28f * scale, 0.06f, 0.08f);
            v.Emit(v.sparks, p, f, 5, 5f, 14f, 16, 0.01f, 0.022f, 0.12f, 0.3f);
            v.Emit(v.smoke, p + f * 0.05f, f, 1, 0.3f, 1.2f, 25, 0.06f, 0.14f, 0.8f, 1.5f);
        }
        if (flashLight != null)
        {
            HDLights.SetIntensity(flashLight, lumens);
            flashLight.enabled = true; t = duration;
        }
    }

    void Update()
    {
        if (t > 0f) { t -= Time.deltaTime; if (t <= 0f && flashLight != null) flashLight.enabled = false; }
    }
}
