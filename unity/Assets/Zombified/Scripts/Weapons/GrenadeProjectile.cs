using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

public class GrenadeProjectile : MonoBehaviour
{
    public float fuseTime = 3f;
    public float blastRadius = 9f;
    public float maxDamage = 450f;

    float timer; Rigidbody rb; Light blink; float lastClink;
    Renderer led;

    public static GrenadeProjectile Create(Vector3 pos, Vector3 velocity)
    {
        var go = new GameObject("Grenade"); go.transform.position = pos; go.transform.rotation = Random.rotation;
        var body = ProceduralMesh.MakeMesh("Body", go.transform, ProceduralMesh.Sphere, Vector3.zero, new Vector3(0.065f, 0.085f, 0.065f), ZMaterials.Get(ZMaterials.GrenadeBody));
        ProceduralMesh.MakeBox("Cap", go.transform, new Vector3(0, 0.05f, 0), new Vector3(0.022f, 0.02f, 0.03f), ZMaterials.Get(ZMaterials.GunMetal), false, 0.1f);
        var ledGo = ProceduralMesh.MakeBox("Led", go.transform, new Vector3(0, 0.02f, 0.034f), new Vector3(0.008f, 0.008f, 0.004f), ZMaterials.Get(ZMaterials.LedRed), false, 0.1f);
        foreach (var r in go.GetComponentsInChildren<Renderer>()) RTUtil.SetMode(r, "DynamicTransform");
        var col = go.AddComponent<SphereCollider>(); col.radius = 0.5f; col.center = Vector3.zero;
        col.radius = 0.05f;
        col.material = new PhysicsMaterial { bounciness = 0.35f, dynamicFriction = 0.5f, staticFriction = 0.5f, bounceCombine = PhysicsMaterialCombine.Maximum };
        var rb = go.AddComponent<Rigidbody>(); rb.mass = 0.4f; rb.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic; rb.linearVelocity = velocity; rb.angularVelocity = Random.insideUnitSphere * 12f;
        if (LayerUtil.Corpse != 0) go.layer = LayerUtil.Corpse;
        var g = go.AddComponent<GrenadeProjectile>(); g.rb = rb; g.led = ledGo.GetComponent<Renderer>();
        g.blink = HDLights.Create("Blink", LightType.Point, go.transform, new Vector3(0, 0.03f, 0.05f), Color.red, 25f, 1.5f, false);
        return g;
    }

    void Update()
    {
        timer += Time.deltaTime;
        float rate = Mathf.Lerp(2f, 14f, timer / fuseTime);
        bool on = Mathf.Sin(timer * rate * Mathf.PI) > 0f;
        if (blink != null) blink.enabled = on;
        if (led != null) led.enabled = true;
        if (timer >= fuseTime) Explode();
    }

    void OnCollisionEnter(Collision c)
    {
        if (Time.time - lastClink < 0.12f || c.relativeVelocity.magnitude < 1.5f) return;
        lastClink = Time.time;
        if (AudioManager.Instance != null) AudioManager.Instance.Play3DSFX(AudioManager.Instance.shellDropClip, transform.position, 0.8f, 0.5f);
    }

    void Explode()
    {
        Detonate(transform.position, blastRadius, maxDamage);
        HDLights.All.Remove(blink);
        Destroy(gameObject);
    }

    /// <summary>Shared explosion used by grenades and explosive barrels.</summary>
    public static void Detonate(Vector3 center, float radius, float maxDamage)
    {
        var v = VfxHub.Instance;
        if (v != null)
        {
            v.Emit(v.fire, center + Vector3.up * 0.4f, Vector3.up, 16, 1.5f, 7f, 180, 1.6f, 3.4f, 0.5f, 0.95f);
            v.Emit(v.smoke, center + Vector3.up * 0.6f, Vector3.up, 22, 1f, 5f, 90, 2f, 4.4f, 2.2f, 4.2f);
            v.Emit(v.dust, center, Vector3.up, 24, 5f, 14f, 85, 1.2f, 2.8f, 1.2f, 2.4f);
            v.Emit(v.sparks, center + Vector3.up * 0.3f, Vector3.up, 90, 7f, 28f, 180, 0.015f, 0.04f, 0.4f, 1.1f);
            v.Emit(v.splinters, center, Vector3.up, 30, 4f, 16f, 180, 0.02f, 0.05f, 0.7f, 1.4f);
        }
        HDLights.Flash(center + Vector3.up, new Color(1f, 0.6f, 0.25f), 700000f, 45f, 0.45f);
        if (Physics.Raycast(center + Vector3.up * 0.3f, Vector3.down, out RaycastHit gh, 3f, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore) && BloodSystem.Instance != null)
            BloodSystem.Instance.Scorch(gh.point, gh.normal, radius * 0.9f);
        if (AudioManager.Instance != null) AudioManager.Instance.Play3DSFX(AudioManager.Instance.explosionClip, center, 1f, Random.Range(0.9f, 1.05f));
        NoiseSystem.Emit(center, 110f);

        var cols = Physics.OverlapSphere(center, radius, ~0, QueryTriggerInteraction.Ignore);
        var seen = new HashSet<ZombieHealth>(); var barrels = new HashSet<ExplosiveBarrel>();
        int occl = LayerUtil.ParticleWorldMask();
        foreach (var c in cols)
        {
            var hb = c.GetComponent<ZombieHitbox>();
            if (hb != null && hb.owner != null)
            {
                if (hb.owner.IsDead)
                {
                    if (hb.body != null) hb.body.AddExplosionForce(30f, center, radius, 1.2f, ForceMode.Impulse);
                    continue;
                }
                if (!seen.Add(hb.owner)) continue;
                Vector3 zp = hb.owner.transform.position + Vector3.up * 1f;
                float d = Vector3.Distance(center, zp); float k = Mathf.Clamp01(1f - d / radius);
                float dmg = maxDamage * k * k * 1.6f;
                if (Physics.Linecast(center + Vector3.up * 0.2f, zp, occl, QueryTriggerInteraction.Ignore)) dmg *= 0.2f;
                if (dmg < 5f) continue;
                Vector3 dir = (zp - center).normalized + Vector3.up * 0.3f;
                hb.owner.ApplyHit(new HitInfo { damage = dmg, point = zp, normal = -dir, direction = dir.normalized, zone = BodyZone.Torso, explosion = true, force = Mathf.Lerp(2f, 8f, k) });
                continue;
            }
            var barrel = c.GetComponentInParent<ExplosiveBarrel>();
            if (barrel != null && barrels.Add(barrel)) barrel.Ignite(0.12f + Random.value * 0.2f);
            if (c.attachedRigidbody != null && !c.attachedRigidbody.isKinematic && c.GetComponentInParent<ZombieHealth>() == null)
                c.attachedRigidbody.AddExplosionForce(14f, center, radius, 1.0f, ForceMode.Impulse);
        }

        var player = GameObject.FindGameObjectWithTag("Player");
        if (player != null)
        {
            Vector3 pp = player.transform.position + Vector3.up;
            float d = Vector3.Distance(center, pp);
            if (d < radius)
            {
                float k = 1f - d / radius;
                if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.6f, 0.12f + 0.3f * k);
                if (!Physics.Linecast(center + Vector3.up * 0.2f, pp, occl, QueryTriggerInteraction.Ignore) && GameManager.Instance != null)
                    GameManager.Instance.TakeDamage(Mathf.RoundToInt(75f * k * k + 10f * k));
            }
            else if (d < radius * 3f && CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.4f, 0.05f);
        }
    }
}
