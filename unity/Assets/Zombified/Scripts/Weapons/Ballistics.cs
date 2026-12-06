using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Hitscan ballistics with: distance falloff, hit zones, penetration through flesh and thin surfaces,
/// ricochets off hard surfaces at shallow angles, exit wounds/holes, and visible travelling tracers.
/// </summary>
public static class Ballistics
{
    public struct ShotResult { public bool hitZombie, killed, headshot; public int zombiesHit; public float totalDamage; }

    class DistanceComparer : IComparer<RaycastHit> { public int Compare(RaycastHit a, RaycastHit b) { return a.distance.CompareTo(b.distance); } }
    static readonly DistanceComparer comparer = new DistanceComparer();
    static readonly RaycastHit[] buf = new RaycastHit[48];
    static readonly HashSet<ZombieHealth> hitSet = new HashSet<ZombieHealth>();

    public static float ZoneMultiplier(BodyZone z, WeaponProfile p)
    {
        switch (z) { case BodyZone.Head: return p.headshotMultiplier; case BodyZone.Arm: return 0.7f; case BodyZone.Leg: return 0.75f; default: return 1f; }
    }

    public static ShotResult Fire(Vector3 origin, Vector3 dir, WeaponProfile p, GameObject shooter, Vector3 muzzle)
    {
        var res = new ShotResult();
        hitSet.Clear();
        int mask = LayerUtil.WorldMask();
        Vector3 pos = origin, d = dir.normalized;
        float remaining = p.range, travelled = 0f, scale = 1f; int pens = p.maxPenetrations;
        Vector3 tracerFrom = muzzle;

        for (int seg = 0; seg < 6 && remaining > 0.05f; seg++)
        {
            int n = Physics.RaycastNonAlloc(pos, d, buf, remaining, mask, QueryTriggerInteraction.Ignore);
            System.Array.Sort(buf, 0, n, comparer);
            Vector3 end = pos + d * remaining;
            bool stop = false, ricocheted = false, penetrated = false;

            for (int i = 0; i < n; i++)
            {
                RaycastHit h = buf[i];
                if (h.collider == null) continue;
                if (shooter != null && h.collider.transform.IsChildOf(shooter.transform)) continue;

                var hb = h.collider.GetComponent<ZombieHitbox>();
                if (hb != null && hb.owner != null)
                {
                    var owner = hb.owner;
                    if (owner.IsDead)
                    {
                        if (hb.body != null) hb.body.AddForceAtPosition(d * (p.damage * 0.1f), h.point, ForceMode.Impulse);
                        if (BloodSystem.Instance != null) BloodSystem.Instance.Hit(h.point, h.normal, d, 12f, hb.zone, false);
                        end = h.point; stop = true; break;
                    }
                    if (!hitSet.Add(owner)) continue;

                    float dist = travelled + h.distance;
                    float fall = Mathf.Lerp(1f, p.minDamageFraction, Mathf.InverseLerp(p.falloffStart, p.falloffEnd, dist));
                    float dmg = p.damage * scale * fall * ZoneMultiplier(hb.zone, p);
                    var info = new HitInfo { damage = dmg, point = h.point, normal = h.normal, direction = d, zone = hb.zone, force = p.damage * 0.09f * scale };
                    bool killed = owner.ApplyHit(info);
                    res.hitZombie = true; res.zombiesHit++; res.totalDamage += dmg;
                    if (killed) res.killed = true;
                    if (hb.zone == BodyZone.Head) res.headshot = true;
                    scale *= p.penetrationDamageKeep; pens--;
                    if (pens < 0) { end = h.point; stop = true; break; }
                    continue;
                }

                // ----- world surface -----
                var barrel = h.collider.GetComponentInParent<ExplosiveBarrel>();
                if (barrel != null) barrel.ApplyHit(new HitInfo { damage = p.damage * scale, point = h.point, normal = h.normal, direction = d });
                SurfaceType type = SurfaceInfo.Lookup(h.collider);
                float angle = Vector3.Angle(-d, h.normal);
                if (SurfaceImpactManager.Instance != null) SurfaceImpactManager.Instance.Impact(h.point, h.normal, type, d, scale, h.collider.transform);

                if (angle > p.ricochetMinAngle && Random.value < SurfaceInfo.RicochetChance(type))
                {
                    Vector3 r = (Vector3.Reflect(d, h.normal) + Random.insideUnitSphere * 0.06f).normalized;
                    SpawnTracer(tracerFrom, h.point, p);
                    tracerFrom = h.point;
                    travelled += h.distance; remaining = (remaining - h.distance) * 0.6f;
                    pos = h.point + h.normal * 0.03f; d = r; scale *= 0.45f;
                    if (AudioManager.Instance != null) AudioManager.Instance.Play3DSFX(AudioManager.Instance.metalImpactClip, h.point, 0.9f, Random.Range(0.9f, 1.3f));
                    ricocheted = true; break;
                }

                float thick = SurfaceInfo.PenetrationThickness(type);
                if (pens > 0 && thick > 0.001f)
                {
                    Vector3 probe = h.point + d * thick;
                    if (Physics.Raycast(probe, -d, out RaycastHit back, thick, mask, QueryTriggerInteraction.Ignore) && back.collider == h.collider)
                    {
                        float actual = thick - back.distance;
                        if (SurfaceImpactManager.Instance != null) SurfaceImpactManager.Instance.ExitHole(back.point, back.normal, type);
                        travelled += h.distance + actual; remaining -= h.distance + actual;
                        pos = back.point + d * 0.02f; scale *= p.penetrationDamageKeep * 0.6f; pens--;
                        penetrated = true; break;
                    }
                }
                end = h.point; stop = true; break;
            }

            if (ricocheted || penetrated) continue;
            SpawnTracer(tracerFrom, end, p);
            break;
        }
        return res;
    }

    static GameObjectPool tracerPool;
    static void SpawnTracer(Vector3 from, Vector3 to, WeaponProfile p)
    {
        if ((to - from).sqrMagnitude < 2.5f * 2.5f) return;
        if (tracerPool == null || BulletTracer.Template == null) tracerPool = BulletTracer.CreatePool();
        var go = tracerPool.Get(from, Quaternion.identity);
        if (go != null) go.GetComponent<BulletTracer>().Init(tracerPool, from, to, p.tracerSpeed, p.tracerLength);
    }
}
