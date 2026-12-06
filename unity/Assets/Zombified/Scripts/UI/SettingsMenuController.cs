using UnityEngine;
using UnityEngine.UI;

public class SettingsMenuController : MonoBehaviour
{
    public Slider volumeSlider, sensitivitySlider;
    public Text volumeValueLabel, sensitivityValueLabel, rayTracingLabel;
    public float minSensitivity = 0.5f, maxSensitivity = 5f;

    void OnEnable() { Refresh(); }

    public void Refresh()
    {
        var save = SaveSystem.Instance;
        if (volumeSlider != null) { volumeSlider.SetValueWithoutNotify(AudioManager.Instance != null ? AudioManager.Instance.GetMasterVolume() : 1f); UpdateLabel(volumeValueLabel, Mathf.RoundToInt(volumeSlider.value * 100) + "%"); }
        if (sensitivitySlider != null) { sensitivitySlider.minValue = minSensitivity; sensitivitySlider.maxValue = maxSensitivity; sensitivitySlider.SetValueWithoutNotify(save != null ? save.LoadSensitivity() : 2f); UpdateLabel(sensitivityValueLabel, sensitivitySlider.value.ToString("0.0")); }
        RefreshRT();
    }

    void UpdateLabel(Text t, string s) { if (t != null) t.text = s; }

    public void OnVolumeChanged(float v)
    {
        if (AudioManager.Instance != null) AudioManager.Instance.SetMasterVolume(v);
        UpdateLabel(volumeValueLabel, Mathf.RoundToInt(v * 100) + "%");
    }

    public void OnSensitivityChanged(float v)
    {
        if (SaveSystem.Instance != null) SaveSystem.Instance.SaveSettings(AudioManager.Instance != null ? AudioManager.Instance.GetMasterVolume() : 1f, v);
        var pm = FindFirstObjectByType<PlayerMovement>(); if (pm != null) pm.mouseSensitivity = v;
        UpdateLabel(sensitivityValueLabel, v.ToString("0.0"));
    }

    public void OnRayTracingClicked()
    {
        if (RayTracingManager.Instance != null) { RayTracingManager.Instance.Cycle(); RefreshRT(); }
        else if (SaveSystem.Instance != null) { int p = (SaveSystem.Instance.LoadRayTracingPreset() + 2) % 4; SaveSystem.Instance.SaveRayTracingPreset(p); UpdateLabel(rayTracingLabel, "RAY TRACING PRESET: " + (RayTracingManager.Preset)p); }
    }

    void RefreshRT()
    {
        if (rayTracingLabel == null) return;
        if (RayTracingManager.Instance != null) rayTracingLabel.text = RayTracingManager.Instance.Supported ? "GRAPHICS: " + RayTracingManager.Instance.Label(RayTracingManager.Instance.current) : "RAY TRACING UNAVAILABLE (needs DX12 + RTX)";
        else if (SaveSystem.Instance != null) rayTracingLabel.text = "RAY TRACING PRESET: " + (RayTracingManager.Preset)Mathf.Max(0, SaveSystem.Instance.LoadRayTracingPreset());
    }

    public void ResetToDefaults() { if (volumeSlider != null) volumeSlider.value = 1f; if (sensitivitySlider != null) sensitivitySlider.value = 2f; }
}
