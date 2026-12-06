using UnityEngine;

[System.Serializable]
public class WeaponProfile
{
    public string name = "Weapon";
    [Header("Damage")]
    public float damage = 30f;
    public float range = 150f;
    public float headshotMultiplier = 2.5f;
    public float falloffStart = 30f, falloffEnd = 120f, minDamageFraction = 0.55f;
    [Header("Fire")]
    public float fireRate = 5f;
    public bool fullAuto;
    public int pellets = 1;
    [Header("Accuracy (degrees)")]
    public float baseSpread = 0.2f;
    public float moveSpread = 1.2f;
    public float bloomPerShot = 0.4f;
    public float bloomMax = 3.5f;
    public float bloomRecoverPerSec = 5f;
    public float adsSpreadMultiplier = 0.35f;
    [Header("Recoil (degrees of camera kick per shot)")]
    public float recoilPitch = 1.2f;
    public float recoilYaw = 0.4f;
    public float viewKick = 0.05f;
    [Header("Ballistics")]
    public int maxPenetrations = 1;
    public float penetrationDamageKeep = 0.6f;
    public float ricochetMinAngle = 72f;
    public float tracerSpeed = 280f;
    public float tracerLength = 14f;
    [Header("Feedback")]
    public float noiseRadius = 45f;
    public float shakeAmount = 0.03f, shakeDuration = 0.08f;
    public float muzzleLumens = 25000f;
    public float muzzleFlashScale = 1f;
    public bool ejectsShells = true;

    public static WeaponProfile Pistol()
    {
        return new WeaponProfile
        {
            name = "Pistol", damage = 36f, fireRate = 5f, fullAuto = false, baseSpread = 0.12f, moveSpread = 1.0f, bloomPerShot = 0.55f, bloomMax = 3f,
            bloomRecoverPerSec = 5f, recoilPitch = 1.7f, recoilYaw = 0.45f, viewKick = 0.06f, maxPenetrations = 1, headshotMultiplier = 2.6f,
            noiseRadius = 40f, shakeAmount = 0.03f, shakeDuration = 0.08f, muzzleLumens = 20000f, muzzleFlashScale = 0.8f
        };
    }
    public static WeaponProfile AR()
    {
        return new WeaponProfile
        {
            name = "Assault Rifle", damage = 30f, fireRate = 9.5f, fullAuto = true, baseSpread = 0.22f, moveSpread = 1.6f, bloomPerShot = 0.32f, bloomMax = 4.2f,
            bloomRecoverPerSec = 6f, recoilPitch = 0.95f, recoilYaw = 0.5f, viewKick = 0.045f, maxPenetrations = 2, penetrationDamageKeep = 0.7f, headshotMultiplier = 2.2f,
            tracerSpeed = 340f, tracerLength = 18f, noiseRadius = 60f, shakeAmount = 0.05f, shakeDuration = 0.09f, muzzleLumens = 32000f, muzzleFlashScale = 1.2f, falloffStart = 40f, falloffEnd = 150f, range = 200f
        };
    }
    public static WeaponProfile Knife()
    {
        return new WeaponProfile { name = "Knife", damage = 60f, range = 2.1f, fireRate = 2.2f, headshotMultiplier = 3f, ejectsShells = false, noiseRadius = 6f };
    }
}
