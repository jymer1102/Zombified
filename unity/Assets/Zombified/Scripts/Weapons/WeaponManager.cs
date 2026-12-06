using System;
using System.Collections;
using UnityEngine;

public class WeaponManager : MonoBehaviour
{
    public enum WeaponType { Knife, Pistol, AR }

    [Header("Current Active Weapon")]
    public WeaponType currentWeapon = WeaponType.Knife;

    [Header("Weapon Ownership")]
    public bool[] ownedWeapons = new bool[] { true, false, false };

    [Header("Pistol Ammunition")]
    public int currentPistolAmmo = 12, maxPistolClip = 12, reservePistolAmmo = 60;

    [Header("AR Ammunition")]
    public int currentARAmmo = 30, maxARClip = 30, reserveARAmmo = 180;

    [Header("Grenades")]
    public const int MAX_GRENADES = 5;
    public int grenadeCount = 2;

    [Header("Reload Timing")]
    public float pistolReloadTime = 1.5f, arReloadTime = 2.5f;

    [Header("Weapon Models")]
    public GameObject knifeModel, pistolModel, arModel;

    public bool IsReloading { get; private set; }
    public float ReloadProgress { get; private set; }
    public event Action<WeaponType> OnWeaponChanged;

    void Start()
    {
        // inventory persists between levels via the GameManager
        if (GameManager.Instance != null)
        {
            if (GameManager.Instance.ownedWeapons != null && GameManager.Instance.ownedWeapons.Length == ownedWeapons.Length)
                ownedWeapons = (bool[])GameManager.Instance.ownedWeapons.Clone();
            grenadeCount = Mathf.Max(grenadeCount, GameManager.Instance.carriedGrenades);
        }
        // start with the best owned weapon
        currentWeapon = ownedWeapons[2] ? WeaponType.AR : ownedWeapons[1] ? WeaponType.Pistol : WeaponType.Knife;
        UpdateWeaponVisuals();
    }

    void Update()
    {
        if (PauseMenuController.Instance != null && PauseMenuController.Instance.IsPaused) return;
        if (GameManager.Instance != null && GameManager.Instance.isGameOver) return;
        if (IsReloading) return;
        if (GameInput.Weapon1Down) TryEquipWeapon(WeaponType.Knife);
        if (GameInput.Weapon2Down) TryEquipWeapon(WeaponType.Pistol);
        if (GameInput.Weapon3Down) TryEquipWeapon(WeaponType.AR);
        float scroll = GameInput.Scroll;
        if (scroll > 0f) CycleWeapon(1); else if (scroll < 0f) CycleWeapon(-1);
        if (GameInput.ReloadDown) AttemptReload();
    }

    void TryEquipWeapon(WeaponType t) { if (IsWeaponOwned(t)) EquipWeapon(t); }

    public void EquipWeapon(WeaponType t)
    {
        if (currentWeapon == t || !IsWeaponOwned(t)) return;
        currentWeapon = t; UpdateWeaponVisuals();
    }

    void CycleWeapon(int dir)
    {
        int total = Enum.GetValues(typeof(WeaponType)).Length, idx = (int)currentWeapon;
        for (int i = 0; i < total; i++)
        {
            idx = (idx + dir + total) % total;
            if (IsWeaponOwned((WeaponType)idx)) { EquipWeapon((WeaponType)idx); return; }
        }
    }

    public bool IsWeaponOwned(WeaponType t) { int i = (int)t; return i >= 0 && i < ownedWeapons.Length && ownedWeapons[i]; }

    public void UnlockWeapon(WeaponType t)
    {
        int i = (int)t; if (i < 0 || i >= ownedWeapons.Length) return;
        ownedWeapons[i] = true;
        if (GameManager.Instance != null) GameManager.Instance.ownedWeapons = (bool[])ownedWeapons.Clone();
    }

    public int GetClip(WeaponType t) { return t == WeaponType.Pistol ? currentPistolAmmo : t == WeaponType.AR ? currentARAmmo : 0; }
    public int GetReserve(WeaponType t) { return t == WeaponType.Pistol ? reservePistolAmmo : t == WeaponType.AR ? reserveARAmmo : 0; }
    public int GetMaxClip(WeaponType t) { return t == WeaponType.Pistol ? maxPistolClip : t == WeaponType.AR ? maxARClip : 0; }

    public void AttemptReload()
    {
        if (IsReloading || currentWeapon == WeaponType.Knife) return;
        if (currentWeapon == WeaponType.Pistol && currentPistolAmmo < maxPistolClip && reservePistolAmmo > 0)
            StartCoroutine(ReloadRoutine(pistolReloadTime, WeaponType.Pistol));
        else if (currentWeapon == WeaponType.AR && currentARAmmo < maxARClip && reserveARAmmo > 0)
            StartCoroutine(ReloadRoutine(arReloadTime, WeaponType.AR));
    }

    IEnumerator ReloadRoutine(float delay, WeaponType type)
    {
        IsReloading = true; ReloadProgress = 0f;
        var vis = GetVisuals(); if (vis != null) vis.PlayReload(delay);
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.reloadClip, 0.8f, 1.8f / Mathf.Max(delay, 0.5f) * 0.7f + 0.3f);
        float t = 0f;
        while (t < delay) { t += Time.deltaTime; ReloadProgress = t / delay; yield return null; }
        if (type == WeaponType.Pistol)
        {
            int fill = Mathf.Min(maxPistolClip - currentPistolAmmo, reservePistolAmmo); currentPistolAmmo += fill; reservePistolAmmo -= fill;
        }
        else
        {
            int fill = Mathf.Min(maxARClip - currentARAmmo, reserveARAmmo); currentARAmmo += fill; reserveARAmmo -= fill;
        }
        IsReloading = false; ReloadProgress = 1f;
    }

    public bool TryConsumeAmmo(WeaponType t)
    {
        if (t == WeaponType.Pistol) { if (currentPistolAmmo <= 0) return false; currentPistolAmmo--; return true; }
        if (t == WeaponType.AR) { if (currentARAmmo <= 0) return false; currentARAmmo--; return true; }
        return true;
    }

    public void PickupAmmo(WeaponType t, int amount)
    {
        if (t == WeaponType.Pistol) reservePistolAmmo = Mathf.Min(reservePistolAmmo + amount, 999);
        else if (t == WeaponType.AR) reserveARAmmo = Mathf.Min(reserveARAmmo + amount, 999);
    }

    public void PickupGrenades(int amount) { grenadeCount = Mathf.Min(grenadeCount + amount, MAX_GRENADES); }
    public bool TryUseGrenade() { if (grenadeCount <= 0) return false; grenadeCount--; return true; }

    public void ResetForNewLevel()
    {
        currentPistolAmmo = maxPistolClip; reservePistolAmmo = 60;
        currentARAmmo = maxARClip; reserveARAmmo = 180;
        grenadeCount = Mathf.Min(Mathf.Max(grenadeCount, 2), MAX_GRENADES);
    }

    public WeaponVisuals GetVisuals()
    {
        GameObject m = currentWeapon == WeaponType.Pistol ? pistolModel : currentWeapon == WeaponType.AR ? arModel : knifeModel;
        return m != null ? m.GetComponent<WeaponVisuals>() : null;
    }

    void UpdateWeaponVisuals()
    {
        if (knifeModel != null) knifeModel.SetActive(currentWeapon == WeaponType.Knife);
        if (pistolModel != null) pistolModel.SetActive(currentWeapon == WeaponType.Pistol);
        if (arModel != null) arModel.SetActive(currentWeapon == WeaponType.AR);
        OnWeaponChanged?.Invoke(currentWeapon);
    }
}
