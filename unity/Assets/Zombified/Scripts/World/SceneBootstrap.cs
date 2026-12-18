using UnityEngine;
using UnityEngine.UI;

public static class Persistent
{
    public static void Ensure()
    {
        if (GameManager.Instance != null) return;
        var go = new GameObject("Zombified_Persistent");
        Object.DontDestroyOnLoad(go);
        go.AddComponent<SaveSystem>();
        go.AddComponent<GameManager>();
        go.AddComponent<LevelSceneManager>();
        go.AddComponent<AudioManager>();
    }
}

/// <summary>
/// The only object a Zombified scene needs. Builds the whole game at runtime:
/// persistent managers, environment, level, player, HUD, zombies, effects.
/// </summary>
public class SceneBootstrap : MonoBehaviour
{
    public enum Kind { MainMenu, Level }
    public Kind kind = Kind.Level;
    public int level = 1;

    LevelGenerator gen;

    void Awake()
    {
        HDLights.All.RemoveAll(l => l == null);
        NoiseSystem.Listeners.Clear();
        LayerUtil.SetupCollisionMatrix();
        Persistent.Ensure();
        Time.timeScale = 1f; AudioListener.pause = false;
        QualitySettings.vSyncCount = 1;
        if (kind == Kind.MainMenu) BuildMenu(); else BuildLevel();
    }

    T Make<T>(string name) where T : Component { return new GameObject(name).AddComponent<T>(); }

    void BuildLevel()
    {
        GameManager.Instance.BeginLevel(level);
        Make<VfxHub>("VFX"); Make<BloodSystem>("Blood"); Make<SurfaceImpactManager>("Impacts"); Make<RayTracingManager>("RayTracing");
        EnvironmentBuilder.Build(GameManager.Instance.currentLevel);

        gen = Make<LevelGenerator>("Level"); gen.level = GameManager.Instance.currentLevel; gen.Generate(true);

        var player = PlayerFactory.Build(gen.playerStart, 0f, out Camera cam);
        HudBuilder.Build(player, cam);
        if (GameManager.Instance.currentLevel == 1) SewerIntro.Begin(player, gen);   // the game starts in the sewer, next to a dying survivor

        var pooler = Make<ObjectPooler>("ZombiePool");
        var spawner = Make<ZombieSpawner>("ZombieSpawner"); spawner.spawnPoints = gen.spawnPoints.ToArray();

        // pre-existing carnage so the world already feels lived-in (and dead-in)
        if (BloodSystem.Instance != null)
            foreach (var p in gen.interiorPoints) BloodSystem.Instance.SplatterAround(p, 7f, 6, 0.6f, 1.6f);

        if (AudioManager.Instance != null) AudioManager.Instance.StartAmbience();
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner("LEVEL " + GameManager.Instance.currentLevel, 3f, new Color(0.8f, 0.1f, 0.1f));
    }

    void BuildMenu()
    {
        Make<RayTracingManager>("RayTracing");
        EnvironmentBuilder.Build(2);
        gen = Make<LevelGenerator>("Level"); gen.level = 2; gen.Generate(false);
        var orbit = Make<MenuCameraOrbit>("MenuCamera");

        UIFactory.EnsureEventSystem();
        var canvas = UIFactory.MakeCanvas("Menu", 5); var root = canvas.transform;
        var mc = canvas.gameObject.AddComponent<MainMenuController>();
        var dark = UIFactory.Img(root, "Vignette", new Color(0, 0, 0, 0.6f), ProceduralTextures.ToSprite(ProceduralTextures.RadialDark(256))); UIFactory.Stretch(dark.rectTransform);

        var main = UIFactory.Rect("MainPanel", root); UIFactory.Stretch(main); mc.mainTitlePanel = main.gameObject;
        var title = UIFactory.Txt(main, "Title", "ZOMBIFIED", 190, TextAnchor.MiddleCenter, UIFactory.Crimson); UIFactory.Place(title.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, 260), new Vector2(1500, 230)); title.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        var sub = UIFactory.Txt(main, "Sub", "SURVIVE THE NIGHT", 34, TextAnchor.MiddleCenter, new Color(0.75f, 0.75f, 0.75f)); UIFactory.Place(sub.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, 150), new Vector2(800, 50)); sub.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        UIFactory.Btn(main, "NEW GAME", new Vector2(0, 40), new Vector2(460, 74), mc.StartNewGame);
        int hi = SaveSystem.Instance != null ? SaveSystem.Instance.LoadHighestLevel() : 1;
        var cont = UIFactory.Btn(main, hi > 1 ? "CONTINUE  (LEVEL " + hi + ")" : "CONTINUE", new Vector2(0, -50), new Vector2(460, 74), mc.ContinueGame); cont.interactable = hi > 1;
        UIFactory.Btn(main, "SETTINGS", new Vector2(0, -140), new Vector2(460, 74), mc.OpenSettingsMenu);
        UIFactory.Btn(main, "QUIT", new Vector2(0, -230), new Vector2(460, 74), mc.QuitGame);
        var ctl = UIFactory.Txt(main, "Controls", "WASD move  |  SHIFT sprint  |  CTRL crouch  |  LMB fire  |  RMB aim  |  R reload  |  Q grenade  |  F flashlight  |  E interact", 22, TextAnchor.MiddleCenter, new Color(0.7f, 0.7f, 0.7f, 0.8f)); UIFactory.Place(ctl.rectTransform, new Vector2(0.5f, 0), new Vector2(0, 30), new Vector2(1800, 36)); ctl.rectTransform.pivot = new Vector2(0.5f, 0);

        var set = UIFactory.Rect("SettingsPanel", root); UIFactory.Stretch(set); mc.settingsPanel = set.gameObject;
        var back = UIFactory.Img(set, "Back", new Color(0, 0, 0, 0.7f)); UIFactory.Stretch(back.rectTransform);
        var sc = set.gameObject.AddComponent<SettingsMenuController>();
        var st = UIFactory.Txt(set, "T", "SETTINGS", 90, TextAnchor.MiddleCenter, UIFactory.Crimson); UIFactory.Place(st.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, 280), new Vector2(900, 110)); st.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        var vl = UIFactory.Txt(set, "VL", "VOLUME", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(vl.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(-400, 130), new Vector2(200, 36)); vl.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        sc.volumeSlider = UIFactory.Sld(set, "Volume", new Vector2(0, 130), new Vector2(420, 36), 0f, 1f, 1f, sc.OnVolumeChanged);
        sc.volumeValueLabel = UIFactory.Txt(set, "VV", "100%", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(sc.volumeValueLabel.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(260, 130), new Vector2(120, 36)); sc.volumeValueLabel.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        var sl = UIFactory.Txt(set, "SL", "SENSITIVITY", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(sl.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(-400, 50), new Vector2(240, 36)); sl.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        sc.sensitivitySlider = UIFactory.Sld(set, "Sens", new Vector2(0, 50), new Vector2(420, 36), 0.5f, 5f, 2f, sc.OnSensitivityChanged);
        sc.sensitivityValueLabel = UIFactory.Txt(set, "SV", "2.0", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(sc.sensitivityValueLabel.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(260, 50), new Vector2(120, 36)); sc.sensitivityValueLabel.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        var rtb = UIFactory.Btn(set, "GRAPHICS", new Vector2(0, -50), new Vector2(900, 64), sc.OnRayTracingClicked, 26); sc.rayTracingLabel = rtb.GetComponentInChildren<Text>();
        UIFactory.Btn(set, "BACK", new Vector2(0, -150), new Vector2(460, 70), mc.ShowMainTitleScreen);
        set.gameObject.SetActive(false);
        PlayerMovement.LockCursor(false);
        if (AudioManager.Instance != null) AudioManager.Instance.StartAmbience();
    }
}

/// <summary>Slow cinematic camera drifting around the arena behind the main menu.</summary>
public class MenuCameraOrbit : MonoBehaviour
{
    Camera cam; float t;
    void Awake()
    {
        tag = "MainCamera";
        cam = gameObject.AddComponent<Camera>(); cam.fieldOfView = 60f; cam.nearClipPlane = 0.1f; cam.farClipPlane = 400f;
        gameObject.AddComponent<AudioListener>();
        var hd = gameObject.AddComponent<UnityEngine.Rendering.HighDefinition.HDAdditionalCameraData>();
        hd.antialiasing = UnityEngine.Rendering.HighDefinition.HDAdditionalCameraData.AntialiasingMode.TemporalAntialiasing;
        t = Random.value * 10f;
    }
    void Update()
    {
        t += Time.deltaTime * 0.05f;
        transform.position = new Vector3(Mathf.Cos(t) * 38f, 6.5f + Mathf.Sin(t * 1.7f) * 1.5f, Mathf.Sin(t) * 38f);
        transform.rotation = Quaternion.LookRotation(new Vector3(0, 2.5f, 0) - transform.position);
    }
}
