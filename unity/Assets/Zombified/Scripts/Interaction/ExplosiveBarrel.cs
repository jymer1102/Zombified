using UnityEngine;

/// <summary>Red barrels: shoot them (or blow them up with a grenade) to take out a group of zombies.</summary>
public class ExplosiveBarrel : MonoBehaviour, IHitReceiver
{
    public float health = 60f, radius = 7f, damage = 380f;
    bool lit; float fuse; bool exploded;

    public bool ApplyHit(HitInfo hit)
    {
        health -= hit.damage; if (health <= 0f) Ignite(0.05f);
        else if (VfxHub.Instance != null) VfxHub.Instance.Emit(VfxHub.Instance.sparks, hit.point, hit.normal, 6, 2f, 7f, 40, 0.01f, 0.025f, 0.2f, 0.4f);
        return false;
    }

    public void Ignite(float delay) { if (lit) return; lit = true; fuse = delay; }

    void Update()
    {
        if (!lit || exploded) return;
        fuse -= Time.deltaTime;
        if (VfxHub.Instance != null) VfxHub.Instance.Emit(VfxHub.Instance.fire, transform.position + Vector3.up * 0.95f, Vector3.up, 1, 1f, 3f, 20, 0.4f, 0.8f, 0.3f, 0.5f);
        if (fuse <= 0f)
        {
            exploded = true;
            GrenadeProjectile.Detonate(transform.position + Vector3.up * 0.5f, radius, damage);
            Destroy(gameObject);
        }
    }
}
