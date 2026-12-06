using UnityEngine;

public class WeaponPurchaseWall : MonoBehaviour, IInteractable
{
    public WeaponManager.WeaponType weaponToBuy;
    public int purchaseCost = 1000;
    public int ammoRefillCost = 250;

    public string GetPrompt(WeaponManager wm)
    {
        string n = weaponToBuy == WeaponManager.WeaponType.AR ? "ASSAULT RIFLE" : weaponToBuy.ToString().ToUpper();
        bool owned = wm != null && wm.IsWeaponOwned(weaponToBuy);
        return owned ? "[E]  REFILL " + n + " AMMO  ($" + ammoRefillCost + ")" : "[E]  BUY " + n + "  ($" + purchaseCost + ")";
    }

    public void Interact(GameObject playerObject)
    {
        var wm = playerObject.GetComponent<WeaponManager>();
        if (wm == null || GameManager.Instance == null) return;
        bool owned = wm.IsWeaponOwned(weaponToBuy);
        int cost = owned ? ammoRefillCost : purchaseCost;
        if (GameManager.Instance.score < cost)
        {
            if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("NOT ENOUGH POINTS", new Color(1f, 0.3f, 0.2f));
            return;
        }
        GameManager.Instance.AddScore(-cost);
        if (!owned) { wm.UnlockWeapon(weaponToBuy); wm.EquipWeapon(weaponToBuy); }
        else if (weaponToBuy == WeaponManager.WeaponType.Pistol) { wm.currentPistolAmmo = wm.maxPistolClip; wm.reservePistolAmmo = 60; }
        else if (weaponToBuy == WeaponManager.WeaponType.AR) { wm.currentARAmmo = wm.maxARClip; wm.reserveARAmmo = 180; }
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.purchaseSuccessClip);
    }
}
