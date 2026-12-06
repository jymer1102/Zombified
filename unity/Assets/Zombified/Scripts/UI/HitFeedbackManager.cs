using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

/// <summary>Hitmarkers, floating damage numbers, headshot popups and the low-health heartbeat pulse.</summary>
public class HitFeedbackManager : MonoBehaviour
{
    public static HitFeedbackManager Instance { get; private set; }

    [Header("Hitmarker")]
    public Image hitmarkerImage;
    public float hitmarkerDuration = 0.18f;
    public Color normalHitColor = Color.white;
    public Color killHitColor = new Color(1f, 0.15f, 0.1f);

    [Header("Damage Numbers / Popups")]
    public RectTransform numberContainer;
    public float damageNumberLifetime = 0.9f;
    public float damageNumberFloatSpeed = 90f;

    [Header("Low Health")]
    public float lowHealthThreshold = 0.3f;
    public Image lowHealthPulseOverlay;

    class Floater { public Text text; public Vector3 world; public float t, life; public bool worldSpace; public float rise; public Vector2 screenOffset; }
    readonly List<Floater> active = new List<Floater>(); readonly Stack<Text> free = new Stack<Text>();
    float hitTimer; bool hitKill; float heartTimer; Camera cam;

    void Awake() { Instance = this; }
    void OnDestroy() { if (Instance == this) Instance = null; }

    void Update()
    {
        if (cam == null) cam = Camera.main;
        float dt = Time.unscaledDeltaTime;

        if (hitmarkerImage != null)
        {
            if (hitTimer > 0f)
            {
                hitTimer -= dt; float k = Mathf.Clamp01(hitTimer / hitmarkerDuration);
                var c = hitKill ? killHitColor : normalHitColor; c.a = k; hitmarkerImage.color = c;
                hitmarkerImage.rectTransform.localScale = Vector3.one * (hitKill ? 1.4f : 1f) * Mathf.Lerp(0.8f, 1.2f, k);
            }
            else if (hitmarkerImage.color.a > 0) { var c = hitmarkerImage.color; c.a = 0; hitmarkerImage.color = c; }
        }

        for (int i = active.Count - 1; i >= 0; i--)
        {
            var f = active[i]; f.t += dt;
            float k = f.t / f.life;
            if (k >= 1f || f.text == null) { Release(f); active.RemoveAt(i); continue; }
            Vector2 sp;
            if (f.worldSpace && cam != null)
            {
                Vector3 s = cam.WorldToScreenPoint(f.world);
                if (s.z < 0) { f.text.enabled = false; continue; }
                f.text.enabled = true; sp = new Vector2(s.x, s.y);
            }
            else sp = new Vector2(Screen.width * 0.5f, Screen.height * 0.5f) + f.screenOffset;
            sp.y += f.rise * k;
            f.text.rectTransform.position = sp;
            var col = f.text.color; col.a = 1f - k * k; f.text.color = col;
        }

        UpdateLowHealth(dt);
    }

    void UpdateLowHealth(float dt)
    {
        var gm = GameManager.Instance; if (gm == null || gm.isGameOver) return;
        float p = (float)gm.playerHealth / gm.maxHealth;
        if (p < lowHealthThreshold && p > 0f)
        {
            float rate = Mathf.Lerp(1.5f, 0.7f, 1f - p / lowHealthThreshold);
            heartTimer -= dt;
            if (heartTimer <= 0f)
            {
                heartTimer = rate;
                if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.lowHealthHeartbeatClip, 0.8f);
                pulse = 1f;
            }
        }
        pulse = Mathf.MoveTowards(pulse, 0f, dt * 2.5f);
        if (lowHealthPulseOverlay != null) { var c = lowHealthPulseOverlay.color; c.a = pulse * 0.5f * (p < lowHealthThreshold ? 1f : 0f); lowHealthPulseOverlay.color = c; }
    }
    float pulse;

    public void ShowHitmarker(bool wasKill) { hitTimer = hitmarkerDuration; hitKill = wasKill; }

    Text Get()
    {
        if (free.Count > 0) { var t = free.Pop(); t.gameObject.SetActive(true); return t; }
        return UIFactory.Txt(numberContainer, "Floater", "", 30, TextAnchor.MiddleCenter, Color.white);
    }
    void Release(Floater f) { if (f.text != null) { f.text.gameObject.SetActive(false); free.Push(f.text); } }

    public void SpawnDamageNumber(Vector3 worldPosition, float damageAmount, bool headshot = false)
    {
        if (numberContainer == null || active.Count > 30) return;
        var t = Get(); t.text = Mathf.RoundToInt(damageAmount).ToString(); t.fontSize = headshot ? 40 : 28;
        t.color = headshot ? new Color(1f, 0.3f, 0.2f) : new Color(1f, 0.92f, 0.7f);
        active.Add(new Floater { text = t, world = worldPosition + Random.insideUnitSphere * 0.15f, life = damageNumberLifetime, worldSpace = true, rise = damageNumberFloatSpeed });
    }

    public void ShowPopup(string msg, Color color)
    {
        if (numberContainer == null) return;
        var t = Get(); t.text = msg; t.fontSize = 34; t.color = color;
        active.Add(new Floater { text = t, life = 1.4f, worldSpace = false, rise = 40f, screenOffset = new Vector2(0, 110f + 38f * active.Count % 5) });
    }
}
