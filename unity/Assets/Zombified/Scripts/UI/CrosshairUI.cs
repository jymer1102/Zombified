using UnityEngine;
using UnityEngine.UI;

/// <summary>A dynamic crosshair whose gap reflects the weapon's actual current bullet spread.</summary>
public class CrosshairUI : MonoBehaviour
{
    public RectTransform top, bottom, left, right;
    public Image[] parts;
    public Image dot;
    public PlayerCombat combat;
    public WeaponManager weapons;
    public float pixelsPerDegree = 22f, minGap = 6f;
    float gap = 8f;

    void Update()
    {
        if (combat == null || weapons == null) return;
        bool knife = weapons.currentWeapon == WeaponManager.WeaponType.Knife;
        bool aim = GameInput.Aim && !knife;
        float target = minGap + combat.CurrentSpreadDeg * pixelsPerDegree;
        gap = Mathf.Lerp(gap, target, Time.deltaTime * 20f);
        top.anchoredPosition = new Vector2(0, gap + 9); bottom.anchoredPosition = new Vector2(0, -gap - 9);
        left.anchoredPosition = new Vector2(-gap - 9, 0); right.anchoredPosition = new Vector2(gap + 9, 0);
        float a = knife ? 0.5f : aim ? 0.25f : 0.9f;
        foreach (var p in parts) { var c = p.color; c.a = a; p.color = c; }
        if (dot != null) { var c = dot.color; c.a = a; dot.color = c; }
        foreach (var p in parts) p.enabled = !knife;
    }
}
