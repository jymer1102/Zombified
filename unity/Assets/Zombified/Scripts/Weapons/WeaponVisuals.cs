using UnityEngine;

/// <summary>Animates the first-person weapon model: aim-down-sights, recoil, sway, bob, reload, raise and knife swing.</summary>
public class WeaponVisuals : MonoBehaviour
{
    public Transform muzzle, ejectPort;
    public MuzzleFlash muzzleFlash;
    public Vector3 hipPos = new Vector3(0.16f, -0.18f, 0.32f);
    public Vector3 adsPos = new Vector3(0f, -0.08f, 0.26f);
    public Vector3 hipEuler = Vector3.zero;
    public bool canAim = true;

    float kick, aimBlend, raiseT = 1f, reloadT, reloadDur, swingT = 1f, swayX, swayY, bobT;
    float swingDir = 1f;
    PlayerMovement pm;

    void Awake() { pm = GetComponentInParent<PlayerMovement>(); }
    void OnEnable() { PlayRaise(); }

    public void Kick(float amount) { kick = Mathf.Clamp(kick + amount, 0f, 1.6f); }
    public void PlayRaise() { raiseT = 0f; reloadT = 0f; }
    public void PlayReload(float duration) { reloadDur = Mathf.Max(0.3f, duration); reloadT = 0.0001f; }
    public void PlayKnifeSwing() { swingT = 0f; swingDir = -swingDir; }
    public bool IsAiming { get { return aimBlend > 0.5f; } }

    void LateUpdate()
    {
        float dt = Time.deltaTime;
        bool aim = canAim && GameInput.Aim && reloadT <= 0f && (pm == null || !pm.IsSprinting);
        aimBlend = Mathf.MoveTowards(aimBlend, aim ? 1f : 0f, dt * 9f);
        kick = Mathf.Lerp(kick, 0f, dt * 13f);
        if (raiseT < 1f) raiseT = Mathf.Min(1f, raiseT + dt * 3.2f);
        if (reloadT > 0f) { reloadT += dt / reloadDur; if (reloadT >= 1f) reloadT = 0f; }
        if (swingT < 1f) swingT = Mathf.Min(1f, swingT + dt * 4.5f);

        Vector2 look = GameInput.LookDelta;
        swayX = Mathf.Lerp(swayX, Mathf.Clamp(-look.x * 0.004f, -0.04f, 0.04f), dt * 10f);
        swayY = Mathf.Lerp(swayY, Mathf.Clamp(-look.y * 0.004f, -0.04f, 0.04f), dt * 10f);

        float speed = pm != null ? pm.Velocity.magnitude : 0f;
        bool moving = pm != null && pm.IsGrounded && speed > 0.5f;
        if (moving) bobT += dt * (pm.IsSprinting ? 12f : 8f);
        float bobAmt = moving ? (1f - aimBlend * 0.85f) * (pm.IsSprinting ? 1.6f : 1f) : 0f;

        Vector3 pos = Vector3.Lerp(hipPos, adsPos, aimBlend);
        pos += new Vector3(swayX, swayY, 0f) * (1f - aimBlend * 0.7f);
        pos += new Vector3(Mathf.Sin(bobT) * 0.006f, -Mathf.Abs(Mathf.Cos(bobT)) * 0.008f, 0f) * bobAmt;
        pos += new Vector3(0, 0, -kick * 0.045f);
        Vector3 euler = hipEuler + new Vector3(-kick * 4.5f + swayY * 80f, swayX * 80f, 0f);

        float ra = 1f - Mathf.SmoothStep(0f, 1f, raiseT);
        pos += new Vector3(0.02f, -0.22f, -0.06f) * ra; euler += new Vector3(35f, 0f, 12f) * ra;

        if (reloadT > 0f)
        {
            float s = Mathf.Sin(reloadT * Mathf.PI);
            pos += new Vector3(-0.03f, -0.13f, -0.03f) * s; euler += new Vector3(28f * s, 10f * s, 38f * s * (reloadT < 0.5f ? 1f : 0.6f));
        }
        if (swingT < 1f)
        {
            float s = Mathf.Sin(swingT * Mathf.PI);
            pos += new Vector3(swingDir * 0.12f * (swingT - 0.5f) * -2f, 0.02f * s, 0.14f * s);
            euler += new Vector3(-20f * s, swingDir * 70f * (swingT - 0.5f) * 2f, swingDir * 50f * s);
        }
        if (pm != null && pm.IsSprinting && aimBlend < 0.1f) { pos += new Vector3(0.03f, -0.05f, 0f); euler += new Vector3(12f, -22f, 0f); }

        transform.localPosition = pos;
        transform.localRotation = Quaternion.Euler(euler);
    }
}
