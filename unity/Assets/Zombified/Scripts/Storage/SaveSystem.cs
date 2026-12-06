using UnityEngine;

public class SaveSystem : MonoBehaviour
{
    public static SaveSystem Instance { get; private set; }

    const string HIGH_SCORE_KEY = "HighestLevelUnlocked";
    const string VOLUME_KEY = "GameVolume";
    const string SENSITIVITY_KEY = "MouseSensitivity";
    const string EXPOSURE_KEY = "ExposureComp";
    const string RT_KEY = "RayTracingPreset";

    void Awake()
    {
        if (Instance == null) { Instance = this; DontDestroyOnLoad(gameObject); }
        else Destroy(gameObject);
    }

    public void SaveGameProgress(int highestLevel)
    {
        if (highestLevel > PlayerPrefs.GetInt(HIGH_SCORE_KEY, 1)) { PlayerPrefs.SetInt(HIGH_SCORE_KEY, highestLevel); PlayerPrefs.Save(); }
    }
    public int LoadHighestLevel() { return PlayerPrefs.GetInt(HIGH_SCORE_KEY, 1); }

    public void SaveSettings(float volume, float sensitivity)
    {
        PlayerPrefs.SetFloat(VOLUME_KEY, volume);
        PlayerPrefs.SetFloat(SENSITIVITY_KEY, sensitivity);
        PlayerPrefs.Save();
    }
    public float LoadVolume() { return PlayerPrefs.GetFloat(VOLUME_KEY, 1.0f); }
    public float LoadSensitivity() { return PlayerPrefs.GetFloat(SENSITIVITY_KEY, 2.0f); }

    public void SaveExposure(float v) { PlayerPrefs.SetFloat(EXPOSURE_KEY, v); PlayerPrefs.Save(); }
    public float LoadExposure() { return PlayerPrefs.GetFloat(EXPOSURE_KEY, 0f); }
    public void SaveRayTracingPreset(int p) { PlayerPrefs.SetInt(RT_KEY, p); PlayerPrefs.Save(); }
    public int LoadRayTracingPreset() { return PlayerPrefs.GetInt(RT_KEY, -1); }

    public void ResetAllData() { PlayerPrefs.DeleteAll(); }
}
