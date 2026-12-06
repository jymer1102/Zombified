using UnityEngine;

/// <summary>Flickers an HDRP light by driving its dimmer. minIntensity/maxIntensity are multipliers of the light's authored intensity.</summary>
public class FlickeringLight : MonoBehaviour
{
    public enum FlickerStyle { Subtle, Unstable, Dying, Strobe }
    public FlickerStyle style = FlickerStyle.Unstable;
    public Light lightSource;
    public float minIntensity = 0.25f, maxIntensity = 1f, flickerSpeed = 8f;
    public float blackoutChance = 0.02f, blackoutDuration = 0.15f;
    public AudioClip flickerBuzzClip;
    public float buzzCooldown = 4f;
    public Renderer bulbRenderer; Material bulbMat;

    float blackoutTimer, seed, buzzTimer;

    void Awake() { if (lightSource == null) lightSource = GetComponent<Light>(); seed = Random.value * 100f; }

    void Update()
    {
        if (lightSource == null) return;
        float n = Mathf.PerlinNoise(Time.time * flickerSpeed, seed);
        float level;
        switch (style)
        {
            case FlickerStyle.Subtle: level = Mathf.Lerp(0.8f, 1f, n); break;
            case FlickerStyle.Dying: level = n < 0.45f ? Mathf.Lerp(minIntensity, 0.1f, 0.5f) : Mathf.Lerp(minIntensity, maxIntensity, n); break;
            case FlickerStyle.Strobe: level = Mathf.PerlinNoise(Time.time * flickerSpeed * 3f, seed) > 0.5f ? maxIntensity : minIntensity * 0.2f; break;
            default: level = Mathf.Lerp(minIntensity, maxIntensity, n); break;
        }
        if (blackoutTimer > 0f) { blackoutTimer -= Time.deltaTime; level = 0f; }
        else if (style != FlickerStyle.Subtle && Random.value < blackoutChance * Time.deltaTime * 10f)
        {
            blackoutTimer = blackoutDuration * Random.Range(0.5f, 1.8f);
            buzzTimer -= 1f;
            if (flickerBuzzClip != null && buzzTimer <= 0f && AudioManager.Instance != null) { buzzTimer = buzzCooldown; AudioManager.Instance.Play3DSFX(flickerBuzzClip, transform.position, 0.4f); }
        }
        HDLights.SetDimmer(lightSource, level);
    }
}
