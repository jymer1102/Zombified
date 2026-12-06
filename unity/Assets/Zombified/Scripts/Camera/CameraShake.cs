using UnityEngine;

/// <summary>Sits on a ShakeRoot transform between the pitch pivot and the camera; adds positional + rotational shake.</summary>
public class CameraShake : MonoBehaviour
{
    public static CameraShake Instance { get; private set; }
    float duration, amount, t, seed;

    void Awake() { Instance = this; seed = Random.value * 100f; }

    public void TriggerShake(float dur, float amt)
    {
        if (amt >= amount * Mathf.Clamp01(1f - t / Mathf.Max(duration, 0.01f)) || t >= duration) { duration = dur; amount = amt; t = 0f; }
    }

    public Vector3 GetCurrentOffset() { return transform.localPosition; }

    void LateUpdate()
    {
        if (t >= duration) { transform.localPosition = Vector3.zero; transform.localRotation = Quaternion.identity; return; }
        t += Time.deltaTime;
        float k = 1f - Mathf.Clamp01(t / duration); k *= k;
        float n = Time.time * 38f;
        Vector3 p = new Vector3(Mathf.PerlinNoise(n, seed) - 0.5f, Mathf.PerlinNoise(n, seed + 7f) - 0.5f, 0f) * (2f * amount * k);
        float roll = (Mathf.PerlinNoise(n, seed + 13f) - 0.5f) * 2f * amount * 25f * k;
        float pit = (Mathf.PerlinNoise(n, seed + 21f) - 0.5f) * 2f * amount * 15f * k;
        transform.localPosition = p;
        transform.localRotation = Quaternion.Euler(pit, 0f, roll);
    }
}
