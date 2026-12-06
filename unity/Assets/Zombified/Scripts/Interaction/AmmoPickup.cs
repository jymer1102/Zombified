using UnityEngine;

public class AmmoPickup : MonoBehaviour, IInteractable
{
    public enum PickupType { PistolAmmo, ARAmmo, Grenade }

    public PickupType type = PickupType.PistolAmmo;
    public int refillAmount = 15;
    Vector3 basePos; float seed;

    void Start() { basePos = transform.position; seed = Random.value * 10f; }

    void Update()
    {
        transform.position = basePos + Vector3.up * (Mathf.Sin(Time.time * 2f + seed) * 0.03f);
        transform.Rotate(0f, 35f * Time.deltaTime, 0f, Space.World);
    }

    public string GetPrompt(WeaponManager wm)
    {
        string n = type == PickupType.PistolAmmo ? "PISTOL AMMO" : type == PickupType.ARAmmo ? "RIFLE AMMO" : "GRENADE";
        return "[E]  PICK UP " + n + " (+" + refillAmount + ")";
    }

    public void Interact(GameObject player)
    {
        var inv = player.GetComponent<WeaponManager>(); if (inv == null) return;
        switch (type)
        {
            case PickupType.PistolAmmo: inv.PickupAmmo(WeaponManager.WeaponType.Pistol, refillAmount); break;
            case PickupType.ARAmmo: inv.PickupAmmo(WeaponManager.WeaponType.AR, refillAmount); break;
            case PickupType.Grenade: inv.PickupGrenades(refillAmount); break;
        }
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.pickupClip);
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.SetPrompt("");
        Destroy(gameObject);
    }
}
