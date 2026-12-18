using UnityEngine;

public class ZombieSpawner : MonoBehaviour
{
    [Header("Spawning Coordinates")]
    public Transform[] spawnPoints;

    [Header("Timing")]
    public float spawnInterval = 3.0f;
    float spawnTimer;

    [Header("Tier Spawn Weights (README level design)")]
    public float strongSpawnChance = 0.28f;
    public int strongUnlockLevel = 3;
    public float crawlerSpawnChance = 0.2f;     // the eight-limbed crawler
    public int crawlerUnlockLevel = 2;          // (a little earlier than the strong ones)
    public int bossLevel = 5;
    public float minSpawnDistance = 24f;

    bool bossSpawned;
    Transform player;

    void OnEnable() { bossSpawned = false; spawnTimer = 1.5f; }

    void Update()
    {
        var gm = GameManager.Instance;
        if (gm == null || gm.isGameOver || ObjectPooler.Instance == null) return;
        if (SewerIntro.Active) return;   // nothing spawns while you are still down in the sewer with the survivor
        if (player == null) { var p = GameObject.FindGameObjectWithTag("Player"); if (p != null) player = p.transform; else return; }

        int level = gm.currentLevel;
        int maxAlive = Mathf.Min(5 + level * 2, 15);
        int alive = ObjectPooler.Instance.AliveCount;

        if (level >= bossLevel && !bossSpawned) { if (Spawn(ZombieHealth.ZombieTier.Boss)) bossSpawned = true; return; }

        // don't spawn more than the level still needs (boss level keeps the horde coming)
        if (level < bossLevel && gm.currentKillsInLevel + alive >= gm.killsNeededPerLevel) return;
        if (alive >= maxAlive) return;

        spawnTimer -= Time.deltaTime;
        if (spawnTimer <= 0f)
        {
            spawnTimer = Mathf.Lerp(3.2f, 1.3f, Mathf.Clamp01((level - 1) / 4f)) * Random.Range(0.8f, 1.2f);
            Spawn(ChooseTier(level));
        }
    }

    ZombieHealth.ZombieTier ChooseTier(int level)
    {
        if (level >= strongUnlockLevel && Random.value < strongSpawnChance) return ZombieHealth.ZombieTier.Strong;
        if (level >= crawlerUnlockLevel && Random.value < crawlerSpawnChance) return ZombieHealth.ZombieTier.Crawler;
        return ZombieHealth.ZombieTier.Regular;
    }

    bool Spawn(ZombieHealth.ZombieTier tier)
    {
        if (spawnPoints == null || spawnPoints.Length == 0) return false;
        Transform best = null; float bestScore = -1f;
        for (int tries = 0; tries < 8; tries++)
        {
            var t = spawnPoints[Random.Range(0, spawnPoints.Length)];
            float d = Vector3.Distance(t.position, player.position);
            float score = d;
            Vector3 to = (t.position - player.position); to.y = 0;
            if (Vector3.Angle(player.forward, to) < 70f && d < 60f) score *= 0.5f; // prefer spawning out of view
            if (d < minSpawnDistance) score *= 0.2f;
            if (score > bestScore) { bestScore = score; best = t; }
        }
        if (best == null) return false;
        Vector3 toPlayer = player.position - best.position; toPlayer.y = 0;
        var z = ObjectPooler.Instance.GetPooledZombie(best.position, Quaternion.LookRotation(toPlayer.sqrMagnitude > 0.01f ? toPlayer : Vector3.forward), tier);
        if (z == null) return false;
        // spawned zombies already know roughly where the player is - they shamble toward them
        var ai = z.GetComponent<ZombieAI>(); if (ai != null) ai.Alert(player.position);
        return true;
    }
}
