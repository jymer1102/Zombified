using System.Collections;
using UnityEngine;

public class GameManager : MonoBehaviour
{
    public static GameManager Instance { get; private set; }

    [Header("Player Stats & State")]
    public int maxHealth = 100;
    public int playerHealth = 100;
    [Header("Body armor (bought at the supply station)")]
    public int armor = 0;
    public const int MaxArmor = 50;
    public int score = 0;
    public bool isGameOver = false;

    [Header("Level & Progression")]
    public int currentLevel = 1;
    public int currentKillsInLevel = 0;
    public int killsNeededPerLevel = 10;
    public const int FinalLevel = 5;

    [Header("Carried between levels")]
    public bool[] ownedWeapons = new bool[] { true, false, false };
    public int carriedGrenades = 2;

    // Matches the README: Level 1=10, 2=15, 3=25, 4=30, 5=50
    readonly int[] killQuotaByLevel = { 10, 15, 25, 30, 50 };
    bool transitioning; float regenDelay;

    public bool IsTransitioning { get { return transitioning; } }

    void Awake()
    {
        if (Instance == null) { Instance = this; DontDestroyOnLoad(gameObject); }
        else Destroy(gameObject);
    }

    int GetQuotaForLevel(int level) { return killQuotaByLevel[Mathf.Clamp(level - 1, 0, killQuotaByLevel.Length - 1)]; }

    /// <summary>Called by the scene bootstrap every time a level scene starts.</summary>
    public void BeginLevel(int level)
    {
        currentLevel = Mathf.Clamp(level, 1, FinalLevel);
        currentKillsInLevel = 0; killsNeededPerLevel = GetQuotaForLevel(currentLevel);
        isGameOver = false; transitioning = false;
        playerHealth = maxHealth;
        // README progression: the pistol arrives at level 2, the assault rifle at level 4
        if (currentLevel >= 2) ownedWeapons[1] = true;
        if (currentLevel >= 4) ownedWeapons[2] = true;
        Time.timeScale = 1f;
        RefreshHud();
    }

    void RefreshHud()
    {
        if (HorrorUIManager.Instance != null) { HorrorUIManager.Instance.UpdateHealthText(playerHealth, maxHealth); HorrorUIManager.Instance.SetArmor(armor); }
    }

    public void AddArmor(int amount) { armor = Mathf.Clamp(armor + amount, 0, MaxArmor); RefreshHud(); }
    public void RefillHealth() { playerHealth = maxHealth; RefreshHud(); }

    void Update()
    {
        // slow health regen when out of combat
        if (isGameOver || transitioning || playerHealth >= maxHealth || playerHealth <= 0) return;
        regenDelay -= Time.deltaTime;
        if (regenDelay <= 0f) { regenTick += Time.deltaTime; if (regenTick >= 0.5f) { regenTick = 0f; playerHealth = Mathf.Min(maxHealth, playerHealth + 1); RefreshHud(); } }
    }
    float regenTick;

    public void TakeDamage(int amount) { TakeDamage(amount, false); }

    /// <param name="bypassArmor">true for poison gas (the Reaper's death cloud): the vest does not help against it</param>
    public void TakeDamage(int amount, bool bypassArmor)
    {
        if (isGameOver || transitioning || amount <= 0) return;
        if (PauseMenuController.Instance != null && PauseMenuController.Instance.IsPaused) return;
        if (armor > 0 && !bypassArmor)   // the vest takes the hit first
        {
            int soak = Mathf.Min(armor, amount); armor -= soak; amount -= soak; regenDelay = 8f;
            if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.SetArmor(armor);
            if (armor <= 0 && HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("ARMOR DESTROYED", new Color(1f, 0.55f, 0.3f));
            if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.2f, 0.1f);
            if (amount <= 0) return;
        }

        playerHealth -= amount; regenDelay = 8f;
        if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.25f, 0.15f);
        if (HorrorUIManager.Instance != null)
        {
            HorrorUIManager.Instance.UpdateHealthText(playerHealth, maxHealth);
            HorrorUIManager.Instance.TriggerDamageFlash(Mathf.Max(0f, (float)playerHealth / maxHealth));
            HorrorUIManager.Instance.AddScreenSplat(amount >= 25 ? 3 : 1);
        }
        if (AudioManager.Instance != null && AudioManager.Instance.fleshImpactClips != null)
            AudioManager.Instance.Play2DSFX(AudioManager.Pick(AudioManager.Instance.fleshImpactClips), 0.9f, 0.7f);
        if (playerHealth <= 0) TriggerGameOver();
    }

    public void AddScore(int points)
    {
        score = Mathf.Max(0, score + points);
    }

    public void RegisterKill() { RegisterKill(ZombieHealth.ZombieTier.Regular, false); }

    public void RegisterKill(ZombieHealth.ZombieTier tier, bool headshot)
    {
        if (isGameOver || transitioning) return;
        currentKillsInLevel++;
        AddScore(100 + (headshot ? 50 : 0) + (tier == ZombieHealth.ZombieTier.Strong ? 100 : 0) + (tier == ZombieHealth.ZombieTier.Boss ? 1000 : 0));
        if (tier == ZombieHealth.ZombieTier.Boss && currentLevel >= FinalLevel) { StartCoroutine(LevelCompleteRoutine()); return; }
        if (currentKillsInLevel >= killsNeededPerLevel) StartCoroutine(LevelCompleteRoutine());
    }

    IEnumerator LevelCompleteRoutine()
    {
        transitioning = true;
        bool finalLevel = currentLevel >= FinalLevel;
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.levelCompleteClip, 0.9f);
        if (SaveSystem.Instance != null) SaveSystem.Instance.SaveGameProgress(Mathf.Min(currentLevel + 1, FinalLevel));
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner(finalLevel ? "YOU SURVIVED" : "LEVEL " + currentLevel + " COMPLETE", 4f, finalLevel ? new Color(0.9f, 0.9f, 0.9f) : new Color(0.85f, 0.1f, 0.1f));
        var wm = FindFirstObjectByType<WeaponManager>();
        if (wm != null) { carriedGrenades = wm.grenadeCount; ownedWeapons = (bool[])wm.ownedWeapons.Clone(); }
        yield return new WaitForSecondsRealtime(finalLevel ? 5f : 3.5f);

        if (finalLevel) { if (LevelSceneManager.Instance != null) LevelSceneManager.Instance.LoadMainMenu(); yield break; }
        currentLevel++;
        if (LevelSceneManager.Instance != null) LevelSceneManager.Instance.LoadMapForLevel(currentLevel);
    }

    void TriggerGameOver()
    {
        isGameOver = true;
        StartCoroutine(DeathRoutine());
    }

    IEnumerator DeathRoutine()
    {
        if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.gameOverClip, 1f);
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner("YOU DIED", 4f, new Color(0.75f, 0.02f, 0.02f));
        var pm = FindFirstObjectByType<PlayerMovement>();
        Time.timeScale = 0.35f;
        float t = 0f;
        while (t < 3.2f)
        {
            t += Time.unscaledDeltaTime;
            if (pm != null && pm.cameraPivot != null)
            {
                float k = Mathf.SmoothStep(0, 1, t / 1.2f);
                pm.cameraPivot.localPosition = Vector3.Lerp(new Vector3(0, 1.6f, 0), new Vector3(0, 0.25f, 0), k);
                pm.cameraPivot.localRotation = Quaternion.Euler(Mathf.Lerp(0, -10, k), 0, Mathf.Lerp(0, 65f, k));
            }
            yield return null;
        }
        Time.timeScale = 1f;
        if (LevelSceneManager.Instance != null) LevelSceneManager.Instance.LoadMainMenu();
    }

    public void ResetForNewGame()
    {
        currentLevel = 1; currentKillsInLevel = 0; killsNeededPerLevel = GetQuotaForLevel(1);
        playerHealth = maxHealth; score = 0; isGameOver = false; transitioning = false;
        ownedWeapons = new bool[] { true, false, false }; carriedGrenades = 2; armor = 0;
    }
}
