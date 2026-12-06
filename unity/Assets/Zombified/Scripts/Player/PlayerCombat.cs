using UnityEngine;

[RequireComponent(typeof(WeaponManager))]
public class PlayerCombat : MonoBehaviour
{
    [Header("References")]
    public Camera playerCamera;
    public Transform throwOrigin;

    [Header("Weapon Profiles")]
    public WeaponProfile pistol = WeaponProfile.Pistol();
    public WeaponProfile ar = WeaponProfile.AR();
    public WeaponProfile knife = WeaponProfile.Knife();

    [Header("Grenade")]
    public float grenadeThrowForce = 16f;
    public float grenadeCooldown = 1.0f;

    WeaponManager wm; PlayerMovement movement; CameraEffects camFx;
    float nextFireTime, bloom, nextGrenadeTime;
    bool emptyClicked;

    /// <summary>0..1 value for the crosshair.</summary>
    public float CurrentSpreadDeg { get; private set; }

    void Awake() { wm = GetComponent<WeaponManager>(); movement = GetComponent<PlayerMovement>(); }

    WeaponProfile GetProfile(WeaponManager.WeaponType t) { return t == WeaponManager.WeaponType.Pistol ? pistol : t == WeaponManager.WeaponType.AR ? ar : knife; }

    bool Blocked()
    {
        return (PauseMenuController.Instance != null && PauseMenuController.Instance.IsPaused) || (GameManager.Instance != null && GameManager.Instance.isGameOver);
    }

    float ComputeSpread(WeaponProfile p)
    {
        float s = p.baseSpread + bloom;
        if (movement != null) s += p.moveSpread * Mathf.Clamp01(movement.Velocity.magnitude / movement.sprintSpeed) + (movement.IsGrounded ? 0f : 3f);
        if (movement != null && movement.IsCrouching) s *= 0.7f;
        if (GameInput.Aim) s *= p.adsSpreadMultiplier;
        return s;
    }

    void Update()
    {
        if (Blocked()) return;
        var prof = GetProfile(wm.currentWeapon);
        bloom = Mathf.Max(0f, bloom - prof.bloomRecoverPerSec * Time.deltaTime);
        CurrentSpreadDeg = ComputeSpread(prof);

        HandleFiring(prof);
        HandleGrenade();
    }

    void HandleFiring(WeaponProfile p)
    {
        if (wm.IsReloading) return;
        bool wants = p.fullAuto ? GameInput.Fire : GameInput.FireDown;
        if (!GameInput.Fire) emptyClicked = false;
        if (!wants || Time.time < nextFireTime) return;
        if (movement != null && movement.IsSprinting && wm.currentWeapon != WeaponManager.WeaponType.Knife) return;

        if (wm.currentWeapon == WeaponManager.WeaponType.Knife) { Melee(p); return; }

        if (!wm.TryConsumeAmmo(wm.currentWeapon))
        {
            if (!emptyClicked) { emptyClicked = true; if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.emptyClickClip, 0.7f); }
            nextFireTime = Time.time + 0.2f;
            if (wm.GetReserve(wm.currentWeapon) > 0) wm.AttemptReload();
            return;
        }
        nextFireTime = Time.time + 1f / p.fireRate;
        Shoot(p);
    }

    void Shoot(WeaponProfile p)
    {
        var cam = playerCamera.transform;
        var vis = wm.GetVisuals();
        Vector3 muzzle = vis != null && vis.muzzle != null ? vis.muzzle.position : cam.position + cam.forward * 0.5f;
        float spread = ComputeSpread(p);
        bool anyHit = false, anyKill = false, head = false;
        Vector3 hitPoint = Vector3.zero;

        for (int i = 0; i < p.pellets; i++)
        {
            Vector3 dir = RandomUtil.InCone(cam.forward, spread);
            var res = Ballistics.Fire(cam.position, dir, p, gameObject, muzzle);
            if (res.hitZombie) { anyHit = true; head |= res.headshot; anyKill |= res.killed; }
        }

        bloom = Mathf.Min(p.bloomMax, bloom + p.bloomPerShot);
        float aimMul = GameInput.Aim ? 0.6f : 1f;
        if (movement != null) movement.AddRecoil(p.recoilPitch * aimMul * Random.Range(0.85f, 1.15f), Random.Range(-p.recoilYaw, p.recoilYaw) * aimMul);
        if (vis != null)
        {
            vis.Kick(p.viewKick * 14f);
            if (vis.muzzleFlash != null) vis.muzzleFlash.Play(p.muzzleFlashScale * (GameInput.Aim ? 0.6f : 1f), p.muzzleLumens);
            if (p.ejectsShells && vis.ejectPort != null) ShellEjector.Eject(vis.ejectPort, movement != null ? movement.Velocity : Vector3.zero);
        }
        if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(p.shakeDuration, p.shakeAmount);
        NoiseSystem.Emit(transform.position, p.noiseRadius);

        var a = AudioManager.Instance;
        if (a != null) a.Play2DSFX(wm.currentWeapon == WeaponManager.WeaponType.AR ? a.arShotClip : a.pistolShotClip, 1f, Random.Range(0.94f, 1.06f));
        if (anyHit) OnHit(anyKill, head);
    }

    void OnHit(bool killed, bool headshot)
    {
        if (HitFeedbackManager.Instance != null)
        {
            HitFeedbackManager.Instance.ShowHitmarker(killed);
            if (headshot) HitFeedbackManager.Instance.ShowPopup(killed ? "HEADSHOT KILL" : "HEADSHOT", new Color(1f, 0.25f, 0.2f));
        }
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.hitMarkerClip, killed ? 0.8f : 0.5f, killed ? 0.8f : 1f);
        if (GameManager.Instance != null) GameManager.Instance.AddScore(killed ? 0 : 10);
    }

    void Melee(WeaponProfile p)
    {
        nextFireTime = Time.time + 1f / p.fireRate;
        var vis = wm.GetVisuals(); if (vis != null) vis.PlayKnifeSwing();
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.knifeSlashClip, 0.8f, Random.Range(0.9f, 1.15f));
        StartCoroutine(MeleeHit(p));
    }

    System.Collections.IEnumerator MeleeHit(WeaponProfile p)
    {
        yield return new WaitForSeconds(0.12f);
        var cam = playerCamera.transform;
        var hits = Physics.SphereCastAll(cam.position, 0.35f, cam.forward, p.range, LayerUtil.WorldMask(), QueryTriggerInteraction.Ignore);
        System.Array.Sort(hits, (a, b) => a.distance.CompareTo(b.distance));
        var done = new System.Collections.Generic.HashSet<ZombieHealth>();
        bool hit = false, kill = false;
        foreach (var h in hits)
        {
            if (h.collider.transform.IsChildOf(transform)) continue;
            var hb = h.collider.GetComponent<ZombieHitbox>();
            if (hb == null || hb.owner == null || hb.owner.IsDead || !done.Add(hb.owner)) continue;
            Vector3 pt = h.point == Vector3.zero ? hb.transform.position : h.point;
            // backstab bonus: hitting a zombie that is facing away
            float dmg = p.damage * Ballistics.ZoneMultiplier(hb.zone, p);
            Vector3 toZ = (hb.owner.transform.position - transform.position).normalized;
            if (Vector3.Dot(hb.owner.transform.forward, toZ) > 0.5f) dmg *= 2f;
            bool k = hb.owner.ApplyHit(new HitInfo { damage = dmg, point = pt, normal = -cam.forward, direction = cam.forward, zone = hb.zone, melee = true, force = 4f });
            hit = true; kill |= k;
            if (BloodSystem.Instance != null) BloodSystem.Instance.Hit(pt, -cam.forward, cam.forward, 60f, hb.zone, k);
            break;
        }
        if (hit) { OnHit(kill, false); if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.1f, 0.04f); }
    }

    void HandleGrenade()
    {
        if (!GameInput.GrenadeDown || Time.time < nextGrenadeTime) return;
        if (!wm.TryUseGrenade()) return;
        nextGrenadeTime = Time.time + grenadeCooldown;
        var cam = playerCamera.transform;
        Vector3 origin = cam.position + cam.forward * 0.5f + cam.right * 0.2f - cam.up * 0.15f;
        Vector3 vel = cam.forward * grenadeThrowForce + Vector3.up * 3.2f + (movement != null ? movement.Velocity * 0.5f : Vector3.zero);
        GrenadeProjectile.Create(origin, vel);
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.grenadeThrowClip, 0.8f);
        NoiseSystem.Emit(transform.position, 12f);
    }
}
