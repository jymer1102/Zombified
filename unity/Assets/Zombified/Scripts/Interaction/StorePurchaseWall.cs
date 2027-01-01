using UnityEngine;

/// <summary>
/// The two non-weapon things the supply station sells: BODY ARMOR (a bulletproof vest: +50 protection that soaks up damage
/// before your health does) and a HEALTH REFILL ($250). Works exactly like WeaponPurchaseWall.
/// </summary>
public class StorePurchaseWall : MonoBehaviour, IInteractable
{
    public enum Kind { BodyArmor, HealthRefill }

    public Kind kind = Kind.BodyArmor;
    public int cost = 1500;

    public string GetPrompt(WeaponManager wm)
    {
        var gm = GameManager.Instance;
        if (kind == Kind.BodyArmor)
            return gm != null && gm.armor >= GameManager.MaxArmor ? "BODY ARMOR - ALREADY FULL" : "[E]  BUY BODY ARMOR  (+" + GameManager.MaxArmor + ")  ($" + cost + ")";
        return gm != null && gm.playerHealth >= gm.maxHealth ? "HEALTH IS ALREADY FULL" : "[E]  HEALTH REFILL  ($" + cost + ")";
    }

    public void Interact(GameObject player)
    {
        var gm = GameManager.Instance; if (gm == null) return;
        if (kind == Kind.BodyArmor && gm.armor >= GameManager.MaxArmor) return;      // nothing is charged when it is not needed
        if (kind == Kind.HealthRefill && gm.playerHealth >= gm.maxHealth) return;
        if (gm.score < cost)
        {
            if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("NOT ENOUGH POINTS", new Color(1f, 0.3f, 0.2f));
            return;
        }
        gm.AddScore(-cost);
        if (kind == Kind.BodyArmor) { gm.AddArmor(GameManager.MaxArmor); if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("BODY ARMOR ON: +" + GameManager.MaxArmor, new Color(0.6f, 0.8f, 1f)); }
        else { gm.RefillHealth(); if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("HEALTH REFILLED", new Color(0.4f, 1f, 0.5f)); }
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.purchaseSuccessClip);
    }
}
