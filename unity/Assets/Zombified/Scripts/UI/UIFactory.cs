using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.Events;
using UnityEngine.UI;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem.UI;
#endif

/// <summary>Helpers that build uGUI elements entirely in code.</summary>
public static class UIFactory
{
    static Font font;
    public static Font DefaultFont
    {
        get
        {
            if (font != null) return font;
            try { font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch { }
            if (font == null) { try { font = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch { } }
            if (font == null) font = Font.CreateDynamicFontFromOSFont("Arial", 18);
            return font;
        }
    }

    public static readonly Color Crimson = new Color(0.78f, 0.06f, 0.07f, 1f);
    public static readonly Color Bone = new Color(0.9f, 0.88f, 0.82f, 1f);

    public static void EnsureEventSystem()
    {
        if (Object.FindFirstObjectByType<EventSystem>() != null) return;
        var go = new GameObject("EventSystem");
        go.AddComponent<EventSystem>();
#if ENABLE_INPUT_SYSTEM
        var m = go.AddComponent<InputSystemUIInputModule>();
        m.AssignDefaultActions();
#else
        go.AddComponent<StandaloneInputModule>();
#endif
    }

    public static Canvas MakeCanvas(string name, int order, bool dontDestroy = false)
    {
        var go = new GameObject(name);
        var c = go.AddComponent<Canvas>(); c.renderMode = RenderMode.ScreenSpaceOverlay; c.sortingOrder = order;
        var s = go.AddComponent<CanvasScaler>();
        s.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize; s.referenceResolution = new Vector2(1920, 1080); s.matchWidthOrHeight = 0.5f;
        go.AddComponent<GraphicRaycaster>();
        if (dontDestroy) Object.DontDestroyOnLoad(go);
        return c;
    }

    public static RectTransform Rect(string name, Transform parent)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        return go.GetComponent<RectTransform>();
    }

    public static void Place(RectTransform rt, Vector2 anchor, Vector2 pos, Vector2 size)
    {
        rt.anchorMin = anchor; rt.anchorMax = anchor; rt.pivot = anchor; rt.anchoredPosition = pos; rt.sizeDelta = size;
    }
    public static void Stretch(RectTransform rt) { rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero; }

    public static Image Img(Transform parent, string name, Color color, Sprite sprite = null, bool raycast = false)
    {
        var rt = Rect(name, parent); var i = rt.gameObject.AddComponent<Image>();
        i.color = color; i.sprite = sprite; i.raycastTarget = raycast; return i;
    }

    public static Text Txt(Transform parent, string name, string text, int size, TextAnchor anchor, Color color, FontStyle style = FontStyle.Bold, bool shadow = true)
    {
        var rt = Rect(name, parent); var t = rt.gameObject.AddComponent<Text>();
        t.font = DefaultFont; t.text = text; t.fontSize = size; t.alignment = anchor; t.color = color; t.fontStyle = style;
        t.horizontalOverflow = HorizontalWrapMode.Overflow; t.verticalOverflow = VerticalWrapMode.Overflow; t.raycastTarget = false;
        if (shadow) { var s = rt.gameObject.AddComponent<Shadow>(); s.effectColor = new Color(0, 0, 0, 0.8f); s.effectDistance = new Vector2(2, -2); }
        return t;
    }

    public static Button Btn(Transform parent, string label, Vector2 pos, Vector2 size, UnityAction onClick, int fontSize = 32)
    {
        var rt = Rect("Btn_" + label, parent); Place(rt, new Vector2(0.5f, 0.5f), pos, size); rt.pivot = new Vector2(0.5f, 0.5f);
        var img = rt.gameObject.AddComponent<Image>(); img.color = new Color(0.08f, 0.02f, 0.02f, 0.85f);
        var b = rt.gameObject.AddComponent<Button>(); b.targetGraphic = img;
        var cb = b.colors; cb.normalColor = Color.white; cb.highlightedColor = new Color(1f, 0.35f, 0.3f); cb.pressedColor = new Color(0.6f, 0.1f, 0.1f); cb.selectedColor = Color.white; cb.fadeDuration = 0.08f; b.colors = cb;
        var t = Txt(rt, "Label", label, fontSize, TextAnchor.MiddleCenter, Bone, FontStyle.Bold, false);
        Stretch(t.rectTransform);
        var ol = rt.gameObject.AddComponent<Outline>(); ol.effectColor = new Color(0.5f, 0.05f, 0.05f, 0.9f); ol.effectDistance = new Vector2(2, -2);
        if (onClick != null) b.onClick.AddListener(onClick);
        return b;
    }

    public static Slider Sld(Transform parent, string name, Vector2 pos, Vector2 size, float min, float max, float value, UnityAction<float> onChange)
    {
        var root = Rect(name, parent); Place(root, new Vector2(0.5f, 0.5f), pos, size); root.pivot = new Vector2(0.5f, 0.5f);
        var s = root.gameObject.AddComponent<Slider>();
        var bg = Img(root, "Background", new Color(0.12f, 0.12f, 0.12f, 0.9f), null, true);
        bg.rectTransform.anchorMin = new Vector2(0, 0.35f); bg.rectTransform.anchorMax = new Vector2(1, 0.65f); bg.rectTransform.offsetMin = bg.rectTransform.offsetMax = Vector2.zero;
        var fillArea = Rect("Fill Area", root); fillArea.anchorMin = new Vector2(0, 0.35f); fillArea.anchorMax = new Vector2(1, 0.65f); fillArea.offsetMin = new Vector2(6, 0); fillArea.offsetMax = new Vector2(-6, 0);
        var fill = Img(fillArea, "Fill", Crimson); fill.rectTransform.sizeDelta = Vector2.zero;
        var slide = Rect("Handle Slide Area", root); slide.anchorMin = Vector2.zero; slide.anchorMax = Vector2.one; slide.offsetMin = new Vector2(10, 0); slide.offsetMax = new Vector2(-10, 0);
        var handle = Img(slide, "Handle", Bone, null, true); handle.rectTransform.sizeDelta = new Vector2(18, 0);
        s.fillRect = fill.rectTransform; s.handleRect = handle.rectTransform; s.targetGraphic = handle; s.direction = Slider.Direction.LeftToRight;
        s.minValue = min; s.maxValue = max; s.value = value;
        if (onChange != null) s.onValueChanged.AddListener(onChange);
        return s;
    }
}
