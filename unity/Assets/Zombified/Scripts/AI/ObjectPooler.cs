using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

public class ObjectPooler : MonoBehaviour
{
    public static ObjectPooler Instance { get; private set; }

    [Header("Pool Settings")]
    public GameObject zombiePrefab;
    public int poolSize = 16;
    public int maxPoolSize = 40;

    readonly List<GameObject> pooled = new List<GameObject>();

    void Awake() { if (Instance == null) Instance = this; else Destroy(gameObject); }

    void Start()
    {
        if (zombiePrefab == null) zombiePrefab = ZombieFactory.CreateTemplate();
        zombiePrefab.transform.SetParent(transform, false);
        for (int i = 0; i < poolSize; i++) pooled.Add(Spawn());
    }

    GameObject Spawn() { var o = Instantiate(zombiePrefab, transform); o.name = "Zombie_" + pooled.Count; o.SetActive(false); return o; }

    public int AliveCount
    {
        get { int c = 0; foreach (var z in pooled) if (z != null && z.activeInHierarchy) { var h = z.GetComponent<ZombieHealth>(); if (h != null && !h.IsDead) c++; } return c; }
    }

    public GameObject GetPooledZombie(Vector3 pos, Quaternion rot) { return GetPooledZombie(pos, rot, ZombieHealth.ZombieTier.Regular); }

    public GameObject GetPooledZombie(Vector3 pos, Quaternion rot, ZombieHealth.ZombieTier tier)
    {
        GameObject z = null;
        foreach (var o in pooled) if (o != null && !o.activeSelf) { z = o; break; }
        if (z == null && pooled.Count < maxPoolSize) { z = Spawn(); pooled.Add(z); }
        if (z == null)
        {   // recycle the oldest corpse
            foreach (var o in pooled) { var h = o.GetComponent<ZombieHealth>(); if (o.activeSelf && h != null && h.IsDead) { o.SetActive(false); z = o; break; } }
        }
        if (z == null) return null;

        z.GetComponent<ZombieHealth>().tier = tier;
        if (NavMesh.SamplePosition(pos, out NavMeshHit hit, 3f, NavMesh.AllAreas)) pos = hit.position;
        z.transform.SetPositionAndRotation(pos, rot);
        z.SetActive(true);
        var agent = z.GetComponent<NavMeshAgent>();
        if (agent != null && agent.enabled) agent.Warp(pos);
        return z;
    }
}
