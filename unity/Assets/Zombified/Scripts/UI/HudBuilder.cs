using UnityEngine;
using UnityEngine.UI;

/// <summary>Builds the entire in-game HUD and pause menu in code and wires up every UI component.</summary>
public static class HudBuilder
{
    public static void Build(GameObject player, Camera cam)
    {
        UIFactory.EnsureEventSystem();
        var canvas = UIFactory.MakeCanvas("HUD", 5);
        var root = canvas.transform;
        var wm = player.GetComponent<WeaponManager>(); var combat = player.GetComponent<PlayerCombat>(); var pm = player.GetComponent<PlayerMovement>();

        var darkSprite = ProceduralTextures.ToSprite(ProceduralTextures.RadialDark(256));
        var bloodSprite = ProceduralTextures.ToSprite(ProceduralTextures.EdgeBloodVignette(256));

        var dark = UIFactory.Img(root, "DarknessVignette", new Color(0, 0, 0, 0), darkSprite); UIFactory.Stretch(dark.rectTransform);
        var blood = UIFactory.Img(root, "BloodVignette", new Color(1, 1, 1, 0), bloodSprite); UIFactory.Stretch(blood.rectTransform);
        var pulse = UIFactory.Img(root, "LowHealthPulse", new Color(1, 0.1f, 0.1f, 0), bloodSprite); UIFactory.Stretch(pulse.rectTransform);
        var splats = UIFactory.Rect("Splats", root); UIFactory.Stretch(splats);

        // crosshair
        var ch = UIFactory.Rect("Crosshair", root); UIFactory.Place(ch, new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
        var parts = new Image[4]; var rts = new RectTransform[4];
        Vector2[] sizes = { new Vector2(3, 16), new Vector2(3, 16), new Vector2(16, 3), new Vector2(16, 3) };
        for (int i = 0; i < 4; i++)
        {
            parts[i] = UIFactory.Img(ch, "Bar" + i, new Color(1, 1, 1, 0.9f)); rts[i] = parts[i].rectTransform;
            UIFactory.Place(rts[i], new Vector2(0.5f, 0.5f), Vector2.zero, sizes[i]); rts[i].pivot = new Vector2(0.5f, 0.5f);
            var o = parts[i].gameObject.AddComponent<Outline>(); o.effectColor = new Color(0, 0, 0, 0.7f); o.effectDistance = new Vector2(1, -1);
        }
        var dot = UIFactory.Img(ch, "Dot", new Color(1, 1, 1, 0.9f)); UIFactory.Place(dot.rectTransform, new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(3, 3)); dot.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        var cu = ch.gameObject.AddComponent<CrosshairUI>(); cu.top = rts[0]; cu.bottom = rts[1]; cu.left = rts[2]; cu.right = rts[3]; cu.parts = parts; cu.dot = dot; cu.combat = combat; cu.weapons = wm;

        var hm = UIFactory.Img(root, "Hitmarker", new Color(1, 1, 1, 0), ProceduralTextures.ToSprite(ProceduralTextures.HitMarker(64)));
        UIFactory.Place(hm.rectTransform, new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(56, 56)); hm.rectTransform.pivot = new Vector2(0.5f, 0.5f);

        // health (bottom-left)
        var hLabel = UIFactory.Txt(root, "HealthCaption", "HEALTH", 22, TextAnchor.LowerLeft, new Color(0.7f, 0.2f, 0.2f)); UIFactory.Place(hLabel.rectTransform, new Vector2(0, 0), new Vector2(60, 125), new Vector2(300, 30));
        var health = UIFactory.Txt(root, "Health", "100", 86, TextAnchor.LowerLeft, UIFactory.Bone); UIFactory.Place(health.rectTransform, new Vector2(0, 0), new Vector2(60, 40), new Vector2(300, 90));
        var stBg = UIFactory.Img(root, "StaminaBg", new Color(0, 0, 0, 0.5f)); UIFactory.Place(stBg.rectTransform, new Vector2(0, 0), new Vector2(64, 30), new Vector2(240, 6));
        var stFill = UIFactory.Img(stBg.transform, "Fill", new Color(0.85f, 0.8f, 0.55f, 0.9f)); UIFactory.Stretch(stFill.rectTransform); stFill.rectTransform.pivot = new Vector2(0, 0.5f);

        // ammo (bottom-right)
        var wName = UIFactory.Txt(root, "WeaponName", "KNIFE", 26, TextAnchor.LowerRight, new Color(0.7f, 0.2f, 0.2f)); UIFactory.Place(wName.rectTransform, new Vector2(1, 0), new Vector2(-60, 130), new Vector2(500, 32)); wName.rectTransform.pivot = new Vector2(1, 0);
        var ammo = UIFactory.Txt(root, "Ammo", "--", 78, TextAnchor.LowerRight, UIFactory.Bone); UIFactory.Place(ammo.rectTransform, new Vector2(1, 0), new Vector2(-60, 50), new Vector2(560, 84)); ammo.rectTransform.pivot = new Vector2(1, 0);
        var gren = UIFactory.Txt(root, "Grenades", "GRENADES  x2", 24, TextAnchor.LowerRight, UIFactory.Bone); UIFactory.Place(gren.rectTransform, new Vector2(1, 0), new Vector2(-60, 18), new Vector2(400, 30)); gren.rectTransform.pivot = new Vector2(1, 0);

        // top bar
        var lvl = UIFactory.Txt(root, "Level", "LEVEL 1", 40, TextAnchor.UpperLeft, UIFactory.Crimson); UIFactory.Place(lvl.rectTransform, new Vector2(0, 1), new Vector2(50, -36), new Vector2(400, 50)); lvl.rectTransform.pivot = new Vector2(0, 1);
        var prog = UIFactory.Txt(root, "Progress", "KILLS 0 / 10", 28, TextAnchor.UpperLeft, UIFactory.Bone); UIFactory.Place(prog.rectTransform, new Vector2(0, 1), new Vector2(52, -84), new Vector2(400, 36)); prog.rectTransform.pivot = new Vector2(0, 1);
        var score = UIFactory.Txt(root, "Score", "$ 0", 44, TextAnchor.UpperRight, UIFactory.Bone); UIFactory.Place(score.rectTransform, new Vector2(1, 1), new Vector2(-50, -36), new Vector2(400, 54)); score.rectTransform.pivot = new Vector2(1, 1);

        var prompt = UIFactory.Txt(root, "Prompt", "", 30, TextAnchor.MiddleCenter, UIFactory.Bone); UIFactory.Place(prompt.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, -150), new Vector2(900, 50)); prompt.rectTransform.pivot = new Vector2(0.5f, 0.5f); prompt.gameObject.SetActive(false);
        var banner = UIFactory.Txt(root, "Banner", "", 120, TextAnchor.MiddleCenter, UIFactory.Crimson); UIFactory.Place(banner.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, 160), new Vector2(1600, 160)); banner.rectTransform.pivot = new Vector2(0.5f, 0.5f); banner.gameObject.SetActive(false);
        var tip = UIFactory.Txt(root, "Tip", "F10 Ray Tracing    F11 Path Tracing    [ ] Brightness    F Flashlight    Q Grenade    E Interact", 20, TextAnchor.LowerCenter, new Color(0.7f, 0.7f, 0.7f, 0.7f)); UIFactory.Place(tip.rectTransform, new Vector2(0.5f, 0), new Vector2(0, 8), new Vector2(1400, 28)); tip.rectTransform.pivot = new Vector2(0.5f, 0);
        Object.Destroy(tip.gameObject, 18f);
        var floaters = UIFactory.Rect("Floaters", root); UIFactory.Stretch(floaters);

        // managers
        var hui = canvas.gameObject.AddComponent<HorrorUIManager>();
        hui.bloodVignetteOverlay = blood; hui.darknessVignetteOverlay = dark; hui.healthDisplayLabel = health; hui.promptLabel = prompt; hui.bannerLabel = banner; hui.splatContainer = splats.GetComponent<RectTransform>();
        var ui = canvas.gameObject.AddComponent<UIManager>();
        ui.ammoText = ammo; ui.weaponNameText = wName; ui.grenadeText = gren; ui.levelText = lvl; ui.progressText = prog; ui.scoreText = score; ui.staminaBar = stFill.rectTransform; ui.weapons = wm; ui.movement = pm;
        var hf = canvas.gameObject.AddComponent<HitFeedbackManager>();
        hf.hitmarkerImage = hm; hf.numberContainer = floaters; hf.lowHealthPulseOverlay = pulse;

        BuildPause(canvas.transform);
        if (GameManager.Instance != null) hui.UpdateHealthText(GameManager.Instance.playerHealth, GameManager.Instance.maxHealth);
    }

    static void BuildPause(Transform root)
    {
        var panel = UIFactory.Img(root, "PausePanel", new Color(0, 0, 0, 0.82f), null, true); UIFactory.Stretch(panel.rectTransform);
        var pc = root.gameObject.AddComponent<PauseMenuController>(); pc.pausePanel = panel.gameObject;
        var sc = panel.gameObject.AddComponent<SettingsMenuController>();

        var title = UIFactory.Txt(panel.transform, "Title", "PAUSED", 90, TextAnchor.MiddleCenter, UIFactory.Crimson); UIFactory.Place(title.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, 330), new Vector2(800, 110)); title.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        UIFactory.Btn(panel.transform, "RESUME", new Vector2(0, 210), new Vector2(520, 70), pc.ResumeGame);

        var vl = UIFactory.Txt(panel.transform, "VolLabel", "VOLUME", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(vl.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(-400, 110), new Vector2(200, 36)); vl.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        sc.volumeSlider = UIFactory.Sld(panel.transform, "Volume", new Vector2(0, 110), new Vector2(420, 36), 0f, 1f, 1f, sc.OnVolumeChanged);
        sc.volumeValueLabel = UIFactory.Txt(panel.transform, "VolVal", "100%", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(sc.volumeValueLabel.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(260, 110), new Vector2(120, 36)); sc.volumeValueLabel.rectTransform.pivot = new Vector2(0.5f, 0.5f);

        var sl = UIFactory.Txt(panel.transform, "SensLabel", "SENSITIVITY", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(sl.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(-400, 40), new Vector2(240, 36)); sl.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        sc.sensitivitySlider = UIFactory.Sld(panel.transform, "Sensitivity", new Vector2(0, 40), new Vector2(420, 36), 0.5f, 5f, 2f, sc.OnSensitivityChanged);
        sc.sensitivityValueLabel = UIFactory.Txt(panel.transform, "SensVal", "2.0", 26, TextAnchor.MiddleLeft, UIFactory.Bone); UIFactory.Place(sc.sensitivityValueLabel.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(260, 40), new Vector2(120, 36)); sc.sensitivityValueLabel.rectTransform.pivot = new Vector2(0.5f, 0.5f);

        var rtBtn = UIFactory.Btn(panel.transform, "GRAPHICS", new Vector2(0, -50), new Vector2(900, 64), sc.OnRayTracingClicked, 26);
        sc.rayTracingLabel = rtBtn.GetComponentInChildren<Text>();
        UIFactory.Btn(panel.transform, "QUIT TO MENU", new Vector2(0, -150), new Vector2(520, 70), pc.QuitToMainMenu);
        var help = UIFactory.Txt(panel.transform, "Help", "WASD move   SHIFT sprint   CTRL crouch (stealth)   LMB fire   RMB aim   R reload   Q grenade   F flashlight   E interact   1-3 / wheel weapons", 22, TextAnchor.MiddleCenter, new Color(0.7f, 0.7f, 0.7f)); UIFactory.Place(help.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, -260), new Vector2(1700, 40)); help.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        panel.gameObject.SetActive(false);
    }
}
