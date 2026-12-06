using UnityEngine;
using UnityEngine.UI;

public class UIManager : MonoBehaviour
{
    public static UIManager Instance { get; private set; }

    public Text ammoText, weaponNameText, grenadeText, levelText, progressText, scoreText;
    public RectTransform staminaBar;
    public WeaponManager weapons;
    public PlayerMovement movement;

    void Awake() { Instance = this; }
    void OnDestroy() { if (Instance == this) Instance = null; }

    void Update()
    {
        var gm = GameManager.Instance;
        if (weapons != null)
        {
            var t = weapons.currentWeapon;
            if (weaponNameText != null) weaponNameText.text = t == WeaponManager.WeaponType.AR ? "ASSAULT RIFLE" : t.ToString().ToUpper();
            if (ammoText != null)
            {
                if (t == WeaponManager.WeaponType.Knife) ammoText.text = "--";
                else if (weapons.IsReloading) ammoText.text = "RELOADING";
                else ammoText.text = weapons.GetClip(t) + " <size=34>/ " + weapons.GetReserve(t) + "</size>";
                ammoText.color = (t != WeaponManager.WeaponType.Knife && weapons.GetClip(t) == 0) ? new Color(0.9f, 0.15f, 0.1f) : UIFactory.Bone;
            }
            if (grenadeText != null) grenadeText.text = "GRENADES  x" + weapons.grenadeCount;
        }
        if (gm != null)
        {
            if (levelText != null) levelText.text = "LEVEL " + gm.currentLevel;
            if (progressText != null) progressText.text = "KILLS  " + gm.currentKillsInLevel + " / " + gm.killsNeededPerLevel;
            if (scoreText != null) scoreText.text = "$ " + gm.score;
        }
        if (staminaBar != null && movement != null) staminaBar.localScale = new Vector3(Mathf.Clamp01(movement.StaminaPercent), 1, 1);
    }
}
