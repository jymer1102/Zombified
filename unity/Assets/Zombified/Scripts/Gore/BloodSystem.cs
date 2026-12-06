using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

/// <summary>
/// Blood and gore: bullet hit sprays (entry + exit), mist, chunks, wall/floor splatter decals,
/// growing blood pools, head fountains, flying gibs, bullet holes and scorch marks.
/// Decals are HDRP Decal Projectors (they receive ray-traced reflections, so wet blood looks glossy).
/// </summary>
public class BloodSystem : MonoBehaviour
{
    public static BloodSystem Instance { get; private set; }

    class DecalRing
    {
        readonly List<DecalProjector> items = new List<DecalProjector>();
        int next; readonly Transform root; readonly int cap;
        public DecalRing(Transform root, int cap) { this.root = root; this.cap = cap; }

        public DecalProjector Spawn(Vector3 point, Vector3 normal, float width, float height, Material mat, float roll, float fade = 1f, bool lockUp = true)
        {
            DecalProjector dp;
            if (items.Count < cap)
            {
                var go = new GameObject("Decal"); go.transform.SetParent(root, false);
                dp = go.AddComponent<DecalProjector>(); dp.drawDistance = 60f; items.Add(dp);
            }
            else { dp = items[next]; next = (next + 1) % cap; }

            Vector3 up;
            if (Mathf.Abs(normal.y) > 0.85f) { float a = Random.Range(0f, Mathf.PI * 2f); up = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); }
            else up = lockUp ? Vector3.up : Random.onUnitSphere;
            var rot = Quaternion.LookRotation(-normal, up) * Quaternion.Euler(0, 0, roll);
            dp.transform.SetPositionAndRotation(point + normal * 0.08f, rot);
            dp.gameObject.SetActive(true);
            dp.material = mat;
            dp.size = new Vector3(width, height, 0.25f);
            dp.pivot = new Vector3(0, 0, 0.125f);
            dp.fadeFactor = fade;
            return dp;
        }
    }

    class GrowingPool { public DecalProjector dp; public float t, dur, size; }

    DecalRing blood, holes, pools, scorches;
    readonly List<GrowingPool> growing = new List<GrowingPool>();
    GameObjectPool gibPool;
    int budget;
    LayerMask mask;

    void Awake()
    {
        if (Instance != null) { Destroy(gameObject); return; }
        Instance = this;
        blood = new DecalRing(Sub("BloodDecals"), 150);
        holes = new DecalRing(Sub("BulletHoles"), 100);
        pools = new DecalRing(Sub("BloodPools"), 24);
        scorches = new DecalRing(Sub("Scorch"), 14);
        mask = LayerUtil.ParticleWorldMask();

        var t = GameObject.CreatePrimitive(PrimitiveType.Cube);
        t.name = "GibTemplate"; t.transform.SetParent(Sub("Gibs"), false);
        t.GetComponent<MeshRenderer>().sharedMaterial = ZMaterials.Get(ZMaterials.Flesh);
        t.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
        var rb = t.AddComponent<Rigidbody>(); rb.mass = 0.4f; rb.linearDamping = 0.1f; rb.angularDamping = 0.1f;
        t.AddComponent<GibChunk>();
        if (LayerUtil.Corpse != 0) t.layer = LayerUtil.Corpse;
        gibPool = new GameObjectPool(t, Sub("Gibs"), 70);
    }

    Transform Sub(string n) { var g = new GameObject(n); g.transform.SetParent(transform, false); return g.transform; }

    void Update()
    {
        budget = 10;
        for (int i = growing.Count - 1; i >= 0; i--)
        {
            var g = growing[i]; g.t += Time.deltaTime;
            float k = Mathf.Clamp01(g.t / g.dur); k = 1f - (1f - k) * (1f - k);
            float s = Mathf.Lerp(0.15f, g.size, k);
            if (g.dp != null) g.dp.size = new Vector3(s, s, 0.25f);
            if (g.t >= g.dur) growing.RemoveAt(i);
        }
    }

    // ---------------- public API ----------------

    /// <summary>A bullet or blade hit living flesh.</summary>
    public void Hit(Vector3 point, Vector3 normal, Vector3 dir, float damage, BodyZone zone, bool killed)
    {
        var v = VfxHub.Instance; if (v == null) return;
        float k = Mathf.Clamp01(damage / 120f);
        int n = Mathf.RoundToInt(Mathf.Lerp(10f, 55f, k));
        v.Emit(v.drops, point, normal, n / 3, 1.5f, 5f, 45, 0.012f, 0.035f, 0.5f, 1.1f);           // entry splash
        v.Emit(v.drops, point, dir, n, 3f, 10f, 22, 0.012f, 0.05f, 0.6f, 1.5f);                      // exit spray
        v.Emit(v.mist, point, dir, 2 + n / 10, 0.3f, 1.6f, 40, 0.2f, 0.45f, 0.4f, 0.9f);
        if (zone == BodyZone.Head || killed) v.Emit(v.chunks, point, dir, 4 + n / 8, 2f, 7f, 38, 0.03f, 0.075f, 0.8f, 1.6f);

        if (Physics.Raycast(point, dir, out RaycastHit h, 6f, mask, QueryTriggerInteraction.Ignore))
            SpawnSplatDecal(h.point, h.normal, Random.Range(0.4f, 0.95f) * Mathf.Lerp(0.7f, 1.35f, k), true);
        if (Random.value < 0.7f && Physics.Raycast(point, Vector3.down, out h, 3f, mask, QueryTriggerInteraction.Ignore))
            SpawnSplatDecal(h.point, h.normal, Random.Range(0.25f, 0.7f), true);

        if (AudioManager.Instance != null) AudioManager.Instance.Play3DSFX(AudioManager.Pick(AudioManager.Instance.fleshImpactClips), point, 0.8f, Random.Range(0.85f, 1.15f));
    }

    public void SpawnSplatDecal(Vector3 point, Vector3 normal, float size, bool ignoreBudget = false)
    {
        if (!ignoreBudget) { if (budget <= 0) return; budget--; }
        int variant = Random.Range(0, ZMaterials.BloodVariants);
        float aspect = Random.Range(0.85f, 1.2f);
        blood.Spawn(point, normal, size * aspect, size, ZMaterials.Get(ZMaterials.DecalBlood(variant)), Random.Range(-18f, 18f), Random.Range(0.8f, 1f));
    }

    public void SplatterAround(Vector3 center, float radius, int count, float sizeMin, float sizeMax)
    {
        for (int i = 0; i < count; i++)
        {
            Vector3 dir = Random.onUnitSphere; if (dir.y > 0.6f) dir.y = -dir.y * 0.3f;
            if (Physics.Raycast(center, dir, out RaycastHit h, radius, mask, QueryTriggerInteraction.Ignore))
                SpawnSplatDecal(h.point, h.normal, Random.Range(sizeMin, sizeMax), true);
        }
    }

    public void BulletHole(Vector3 point, Vector3 normal, float size)
    {
        holes.Spawn(point, normal, size, size, ZMaterials.Get(ZMaterials.DecalBullet), Random.Range(0f, 360f), 1f, false);
    }
    public void Scorch(Vector3 point, Vector3 normal, float size)
    {
        scorches.Spawn(point, normal, size, size, ZMaterials.Get(ZMaterials.DecalScorch), Random.Range(0f, 360f), 1f, false);
    }

    /// <summary>Slowly spreading pool of blood under a corpse.</summary>
    public void PoolAt(Vector3 pos, float finalSize)
    {
        if (!Physics.Raycast(pos + Vector3.up * 0.5f, Vector3.down, out RaycastHit h, 3f, mask, QueryTriggerInteraction.Ignore)) return;
        var dp = pools.Spawn(h.point, h.normal, 0.15f, 0.15f, ZMaterials.Get(ZMaterials.DecalPool), Random.Range(0f, 360f), 1f, false);
        growing.Add(new GrowingPool { dp = dp, dur = Random.Range(5f, 9f), size = finalSize });
    }

    /// <summary>Arterial spray from a severed neck.</summary>
    public void Fountain(Transform source, float seconds) { StartCoroutine(FountainRoutine(source, seconds)); }
    IEnumerator FountainRoutine(Transform t, float seconds)
    {
        float e = 0f; var v = VfxHub.Instance;
        while (e < seconds && t != null && v != null)
        {
            float k = 1f - e / seconds;
            float pulse = 0.5f + 0.5f * Mathf.Sin(e * 14f);
            int n = Mathf.RoundToInt(Mathf.Lerp(1f, 6f, k * pulse));
            v.Emit(v.drops, t.position, t.up + Random.insideUnitSphere * 0.15f, n, 2f + 3f * k, 4.5f + 4f * k, 12, 0.015f, 0.045f, 0.7f, 1.3f);
            e += Time.deltaTime; yield return null;
        }
    }

    /// <summary>Flying chunks of flesh (grenade kills, head pops).</summary>
    public void Gibs(Vector3 center, Vector3 force, int count, float scale)
    {
        for (int i = 0; i < count; i++)
        {
            var go = gibPool.GetTimed(center + Random.insideUnitSphere * 0.25f, Random.rotation, Random.Range(12f, 20f));
            if (go == null) break;
            float s = Random.Range(0.07f, 0.2f) * scale;
            go.transform.localScale = new Vector3(s, s * Random.Range(0.6f, 1.4f), s * Random.Range(0.8f, 1.8f));
            var rb = go.GetComponent<Rigidbody>();
            rb.linearVelocity = Vector3.zero; rb.angularVelocity = Vector3.zero;
            rb.AddForce(force * Random.Range(0.4f, 1.1f) + Random.insideUnitSphere * 3f + Vector3.up * Random.Range(1f, 4f), ForceMode.VelocityChange);
            rb.AddTorque(Random.insideUnitSphere * 6f, ForceMode.VelocityChange);
            go.GetComponent<GibChunk>().ResetChunk();
        }
        var v = VfxHub.Instance;
        if (v != null)
        {
            v.Emit(v.drops, center, Vector3.up, 60, 2f, 9f, 80, 0.015f, 0.05f, 0.7f, 1.6f);
            v.Emit(v.mist, center, Vector3.up, 12, 0.5f, 3f, 70, 0.4f, 0.9f, 0.5f, 1.1f);
            v.Emit(v.chunks, center, Vector3.up, 14, 2f, 8f, 80, 0.04f, 0.09f, 1f, 1.8f);
        }
        SplatterAround(center + Vector3.up * 0.5f, 5f, 10, 0.5f, 1.4f);
    }
}

public class GibChunk : MonoBehaviour
{
    int decals;
    public void ResetChunk() { decals = 0; }
    void OnCollisionEnter(Collision c)
    {
        if (decals >= 2 || BloodSystem.Instance == null || c.contactCount == 0) return;
        if (c.relativeVelocity.magnitude < 1.5f) return;
        decals++;
        var cp = c.GetContact(0);
        BloodSystem.Instance.SpawnSplatDecal(cp.point, cp.normal, Random.Range(0.2f, 0.5f), true);
    }
}
