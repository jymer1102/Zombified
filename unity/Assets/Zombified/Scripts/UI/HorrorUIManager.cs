using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

public class HorrorUIManager : MonoBehaviour
{
    public static HorrorUIManager Instance { get; private set; }

    [Header("Damage Blood Vignette")]
    public Image bloodVignetteOverlay;
    public float flashDuration = 0.6f;

    [Header("Darkness Vignette")]
    public Image darknessVignetteOverlay;
    public float maxDarknessAlpha = 0.6f;
    public float darknessTransitionSpeed = 2f;

    [Header("Labels")]
    public Text healthDisplayLabel;
    public Text waveStatusLabel;
    public Text promptLabel;
    public Text bannerLabel;
    public RectTransform splatContainer;

    float flash, persistent, darkAlpha;
    int armorShown, lastHp = 100, lastMaxHp = 100;
    readonly List<Image> splats = new List<Image>(); readonly List<float> splatT = new List<float>();
    Sprite[] splatSprites;
    Coroutine bannerRoutine;

    void Awake() { Instance = this; }
    void OnDestroy() { if (Instance == this) Instance = null; }

    void Update()
    {
        flash = Mathf.MoveTowards(flash, 0f, Time.unscaledDeltaTime / Mathf.Max(0.05f, flashDuration));
        if (bloodVignetteOverlay != null)
        {
            var c = bloodVignetteOverlay.color; c.a = Mathf.Clamp01(Mathf.Max(flash, persistent)); bloodVignetteOverlay.color = c;
        }
        if (darknessVignetteOverlay != null)
        {
            float light = AmbientLightDetector.Instance != null ? AmbientLightDetector.Instance.GetLightLevel() : 0.5f;
            float target = (1f - Mathf.Clamp01(light * 1.2f)) * maxDarknessAlpha;
            darkAlpha = Mathf.Lerp(darkAlpha, target, Time.deltaTime * darknessTransitionSpeed);
            var c = darknessVignetteOverlay.color; c.a = darkAlpha; darknessVignetteOverlay.color = c;
        }
        for (int i = splats.Count - 1; i >= 0; i--)
        {
            if (!splats[i].gameObject.activeSelf) continue;
            splatT[i] += Time.unscaledDeltaTime;
            float k = splatT[i] / 5.5f;
            var col = splats[i].color; col.a = Mathf.Clamp01(1f - k) * 0.85f; splats[i].color = col;
            splats[i].rectTransform.anchoredPosition += new Vector2(0, -6f * Time.unscaledDeltaTime * (0.5f + k)); // slowly drips
            if (k >= 1f) splats[i].gameObject.SetActive(false);
        }
    }

    public void TriggerDamageFlash(float playerHealthPercent)
    {
        flash = 1f;
        persistent = playerHealthPercent < 0.5f ? Mathf.Lerp(0.55f, 0f, playerHealthPercent / 0.5f) : 0f;
    }

    /// <summary>Shows the body armor next to the health number ("100  +50").</summary>
    public void SetArmor(int armor) { armorShown = Mathf.Max(0, armor); UpdateHealthText(lastHp, lastMaxHp); }

    public void UpdateHealthText(int currentHealth, int maxHealth)
    {
        lastHp = currentHealth; lastMaxHp = maxHealth;
        if (healthDisplayLabel != null)
        {
            healthDisplayLabel.text = Mathf.Max(0, currentHealth).ToString() + (armorShown > 0 ? "  +" + armorShown : "");
            float p = maxHealth > 0 ? (float)currentHealth / maxHealth : 0f;
            healthDisplayLabel.color = Color.Lerp(new Color(0.9f, 0.1f, 0.1f), UIFactory.Bone, Mathf.Clamp01((p - 0.3f) / 0.7f));
        }
        float hp = maxHealth > 0 ? (float)currentHealth / maxHealth : 1f;
        persistent = hp < 0.5f ? Mathf.Lerp(0.55f, 0f, hp / 0.5f) : 0f;
    }

    public void SetPrompt(string text)
    {
        if (promptLabel == null) return;
        promptLabel.text = text; promptLabel.gameObject.SetActive(!string.IsNullOrEmpty(text));
    }

    public void ShowBanner(string text, float seconds, Color color)
    {
        if (bannerLabel == null) return;
        if (bannerRoutine != null) StopCoroutine(bannerRoutine);
        bannerRoutine = StartCoroutine(BannerRoutine(text, seconds, color));
    }

    IEnumerator BannerRoutine(string text, float seconds, Color color)
    {
        bannerLabel.text = text; bannerLabel.gameObject.SetActive(true);
        float t = 0f;
        while (t < seconds)
        {
            t += Time.unscaledDeltaTime;
            float a = Mathf.Clamp01(t / 0.4f) * Mathf.Clamp01((seconds - t) / 0.8f);
            bannerLabel.color = new Color(color.r, color.g, color.b, a);
            bannerLabel.rectTransform.localScale = Vector3.one * (1f + 0.08f * (1f - Mathf.Clamp01(t / 1.2f)));
            yield return null;
        }
        bannerLabel.gameObject.SetActive(false);
    }

    /// <summary>Blood splatters on the camera lens when you get hurt.</summary>
    public void AddScreenSplat(int count)
    {
        if (splatContainer == null) return;
        if (splatSprites == null)
        {
            splatSprites = new Sprite[4];
            for (int i = 0; i < 4; i++) { float[] a; splatSprites[i] = ProceduralTextures.ToSprite(ProceduralTextures.BloodSplat(256, 100 + i, out a)); }
        }
        for (int n = 0; n < count; n++)
        {
            int idx = -1;
            for (int i = 0; i < splats.Count; i++) if (!splats[i].gameObject.activeSelf) { idx = i; break; }
            if (idx < 0 && splats.Count < 14)
            {
                var img = UIFactory.Img(splatContainer, "Splat", Color.white); splats.Add(img); splatT.Add(0f); idx = splats.Count - 1;
            }
            if (idx < 0) return;
            var s = splats[idx]; s.sprite = splatSprites[Random.Range(0, splatSprites.Length)];
            float size = Random.Range(260f, 620f);
            s.rectTransform.sizeDelta = new Vector2(size, size);
            s.rectTransform.anchorMin = s.rectTransform.anchorMax = new Vector2(Random.Range(0.1f, 0.9f), Random.Range(0.2f, 0.9f));
            s.rectTransform.anchoredPosition = Vector2.zero; s.rectTransform.localRotation = Quaternion.Euler(0, 0, Random.Range(0f, 360f));
            s.color = new Color(1, 1, 1, 0.85f); splatT[idx] = 0f; s.gameObject.SetActive(true);
        }
    }
}
