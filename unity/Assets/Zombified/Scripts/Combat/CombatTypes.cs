using UnityEngine;
using Project.Interfaces;

public enum BodyZone { Torso, Head, Arm, Leg }
public enum SurfaceType { Concrete, Metal, Wood, Dirt, Glass, Flesh }

public struct HitInfo
{
    public float damage;
    public Vector3 point;
    public Vector3 normal;
    public Vector3 direction;   // direction the bullet / blast was travelling
    public BodyZone zone;
    public bool explosion;
    public bool melee;
    public float force;         // impulse applied to ragdolls
}

/// <summary>Anything that can be hit with full hit information (bullets, blasts, knife).</summary>
public interface IHitReceiver
{
    /// <summary>Applies the hit. Returns true if it killed the target.</summary>
    bool ApplyHit(HitInfo hit);
}

/// <summary>Tag a collider's object (or a parent) to control how bullets interact with it.</summary>
public class SurfaceInfo : MonoBehaviour
{
    public SurfaceType type = SurfaceType.Concrete;

    public static float RicochetChance(SurfaceType t)
    {
        switch (t) { case SurfaceType.Metal: return 0.55f; case SurfaceType.Concrete: return 0.22f; case SurfaceType.Wood: return 0.04f; case SurfaceType.Glass: return 0f; default: return 0f; }
    }
    /// <summary>Max thickness (m) a bullet can punch through. 0 = never.</summary>
    public static float PenetrationThickness(SurfaceType t)
    {
        switch (t) { case SurfaceType.Wood: return 0.35f; case SurfaceType.Glass: return 0.1f; case SurfaceType.Metal: return 0.06f; case SurfaceType.Concrete: return 0.12f; default: return 0f; }
    }
    public static SurfaceType Lookup(Collider c)
    {
        if (c == null) return SurfaceType.Concrete;
        var s = c.GetComponentInParent<SurfaceInfo>();
        return s != null ? s.type : SurfaceType.Concrete;
    }
}

/// <summary>Hit zone collider on a zombie body part.</summary>
public class ZombieHitbox : MonoBehaviour
{
    public ZombieHealth owner;
    public BodyZone zone;
    public Rigidbody body;
}
