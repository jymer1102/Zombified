using UnityEngine;

public class AudioManager : MonoBehaviour
{
    public static AudioManager Instance { get; private set; }

    [Header("Audio Sources")]
    public AudioSource musicSource;
    public AudioSource sfxSource;
    public AudioSource ambienceSource;

    [Header("Weapon Audio Clips")]
    public AudioClip pistolShotClip;
    public AudioClip arShotClip;
    public AudioClip knifeSlashClip;
    public AudioClip reloadClip;
    public AudioClip emptyClickClip;
    public AudioClip shellDropClip;

    [Header("Grenade Audio Clips")]
    public AudioClip grenadeThrowClip;
    public AudioClip explosionClip;

    [Header("Zombie Audio Clips")]
    public AudioClip zombieGroanClip;
    public AudioClip[] zombieGroanClips;
    public AudioClip zombieDeathClip;
    public AudioClip zombieAttackClip;

    [Header("Impact Clips")]
    public AudioClip[] fleshImpactClips;
    public AudioClip concreteImpactClip;
    public AudioClip metalImpactClip;
    public AudioClip woodImpactClip;

    [Header("Player")]
    public AudioClip[] footstepClips;

    [Header("Interaction Audio Clips")]
    public AudioClip pickupClip;
    public AudioClip purchaseSuccessClip;

    [Header("UI / Feedback Audio Clips")]
    public AudioClip hitMarkerClip;
    public AudioClip lowHealthHeartbeatClip;
    public AudioClip levelCompleteClip;
    public AudioClip gameOverClip;

    [Header("Ambient Horror Layer")]
    public AudioClip ambientHorrorLoop;

    float masterVolume = 1.0f;
    AudioSource[] pool2D, pool3D;
    int next2D, next3D;

    void Awake()
    {
        if (Instance == null) { Instance = this; DontDestroyOnLoad(gameObject); }
        else { Destroy(gameObject); return; }

        pool2D = new AudioSource[8];
        for (int i = 0; i < pool2D.Length; i++) pool2D[i] = MakeSource("SFX2D_" + i, 0f);
        pool3D = new AudioSource[24];
        for (int i = 0; i < pool3D.Length; i++) pool3D[i] = MakeSource("SFX3D_" + i, 1f);

        if (sfxSource == null) sfxSource = MakeSource("SFX", 0f);
        if (musicSource == null) musicSource = MakeSource("Music", 0f);
        if (ambienceSource == null) ambienceSource = MakeSource("Ambience", 0f);

        ProceduralAudio.Populate(this);
        LoadSavedVolume();
    }

    AudioSource MakeSource(string n, float spatial)
    {
        var go = new GameObject(n); go.transform.SetParent(transform, false);
        var s = go.AddComponent<AudioSource>();
        s.playOnAwake = false; s.spatialBlend = spatial;
        if (spatial > 0.5f) { s.rolloffMode = AudioRolloffMode.Logarithmic; s.minDistance = 2f; s.maxDistance = 70f; s.dopplerLevel = 0.2f; }
        return s;
    }

    void Start() { StartAmbience(); }

    public void StartAmbience()
    {
        if (ambienceSource != null && ambientHorrorLoop != null && !ambienceSource.isPlaying)
        {
            ambienceSource.clip = ambientHorrorLoop; ambienceSource.loop = true;
            ambienceSource.volume = masterVolume * 0.35f; ambienceSource.Play();
        }
    }

    void LoadSavedVolume()
    {
        if (SaveSystem.Instance != null) masterVolume = SaveSystem.Instance.LoadVolume();
        ApplyVolume(masterVolume);
    }

    public void SetMasterVolume(float volume)
    {
        masterVolume = Mathf.Clamp01(volume);
        ApplyVolume(masterVolume);
        if (SaveSystem.Instance != null) SaveSystem.Instance.SaveSettings(masterVolume, SaveSystem.Instance.LoadSensitivity());
    }

    void ApplyVolume(float v)
    {
        if (musicSource != null) musicSource.volume = v;
        if (ambienceSource != null) ambienceSource.volume = v * 0.35f;
        AudioListener.volume = 1f;
    }

    public float GetMasterVolume() { return masterVolume; }

    public void PlayMusic(AudioClip clip, bool loop = true)
    {
        if (musicSource == null || clip == null) return;
        musicSource.clip = clip; musicSource.loop = loop; musicSource.Play();
    }

    public void Play2DSFX(AudioClip clip, float volume = 1f, float pitch = 1f)
    {
        if (clip == null || pool2D == null) return;
        var s = pool2D[next2D]; next2D = (next2D + 1) % pool2D.Length;
        s.pitch = pitch; s.PlayOneShot(clip, volume * masterVolume);
    }

    public void Play3DSFX(AudioClip clip, Vector3 position, float volume = 1f, float pitch = 1f)
    {
        if (clip == null || pool3D == null) return;
        var s = pool3D[next3D]; next3D = (next3D + 1) % pool3D.Length;
        s.transform.position = position; s.pitch = pitch;
        s.Stop(); s.clip = clip; s.volume = volume * masterVolume; s.Play();
    }

    public static AudioClip Pick(AudioClip[] arr) { return (arr == null || arr.Length == 0) ? null : arr[Random.Range(0, arr.Length)]; }
}
