using UnityEngine;

/// Adds a sewer echo while the listener is underground. Creates itself; nothing to set up in the scene.
public class SewerEcho : MonoBehaviour
{
    AudioListener listener; AudioReverbFilter echo;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Create() { DontDestroyOnLoad(new GameObject("SewerEcho", typeof(SewerEcho))); }

    void Update()
    {
        if (!listener)
        {
            listener = FindFirstObjectByType<AudioListener>(); if (!listener) return;
            echo = listener.gameObject.AddComponent<AudioReverbFilter>(); echo.reverbPreset = AudioReverbPreset.SewerPipe; echo.enabled = false;
        }
        echo.enabled = listener.transform.position.y < -2f;
    }
}
