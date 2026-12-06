using UnityEngine;

/// <summary>Bullet impact effects per surface: dust + chips on concrete, sparks on metal, splinters on wood, plus holes and sounds.</summary>
public class SurfaceImpactManager : MonoBehaviour
{
    public static SurfaceImpactManager Instance { get; private set; }
    float lastSoundTime;

    void Awake() { if (Instance == null) Instance = this; else Destroy(gameObject); }

    public void Impact(Vector3 point, Vector3 normal, SurfaceType type, Vector3 dir, float power, Transform hitTransform)
    {
        var v = VfxHub.Instance; if (v == null) return;
        Vector3 refl = Vector3.Reflect(dir, normal);
        switch (type)
        {
            case SurfaceType.Metal:
                v.Emit(v.sparks, point, refl, 14, 3f, 11f, 28, 0.012f, 0.03f, 0.2f, 0.5f);
                v.Emit(v.flash, point + normal * 0.03f, normal, 1, 0f, 0f, 0, 0.12f, 0.2f, 0.05f, 0.07f);
                BloodSystem.Instance?.BulletHole(point, normal, 0.07f);
                break;
            case SurfaceType.Wood:
                v.Emit(v.splinters, point, Vector3.Lerp(normal, refl, 0.4f), 10, 1.5f, 6f, 40, 0.012f, 0.03f, 0.4f, 0.9f);
                v.Emit(v.dust, point, normal, 2, 0.2f, 1f, 30, 0.12f, 0.25f, 0.5f, 1f);
                BloodSystem.Instance?.BulletHole(point, normal, 0.09f);
                break;
            case SurfaceType.Dirt:
                v.Emit(v.dust, point, normal, 6, 0.6f, 2.5f, 35, 0.2f, 0.45f, 0.7f, 1.4f);
                v.Emit(v.splinters, point, normal, 6, 1f, 4f, 50, 0.01f, 0.025f, 0.4f, 0.8f);
                break;
            default:
                v.Emit(v.dust, point, normal, 5, 0.4f, 2f, 35, 0.15f, 0.35f, 0.6f, 1.2f);
                v.Emit(v.sparks, point, refl, 4, 2f, 6f, 40, 0.01f, 0.02f, 0.15f, 0.4f);
                v.Emit(v.splinters, point, normal, 4, 1f, 4f, 55, 0.01f, 0.02f, 0.4f, 0.8f);
                BloodSystem.Instance?.BulletHole(point, normal, 0.11f);
                break;
        }
        PlaySound(point, type);
    }

    /// <summary>Exit hole + debris on the far side of a penetrated wall.</summary>
    public void ExitHole(Vector3 point, Vector3 normal, SurfaceType type)
    {
        var v = VfxHub.Instance; if (v == null) return;
        v.Emit(v.dust, point, normal, 4, 0.4f, 1.6f, 35, 0.15f, 0.3f, 0.6f, 1.1f);
        if (type == SurfaceType.Wood) v.Emit(v.splinters, point, normal, 8, 2f, 6f, 40, 0.012f, 0.03f, 0.4f, 0.9f);
        BloodSystem.Instance?.BulletHole(point, normal, 0.14f);
    }

    void PlaySound(Vector3 point, SurfaceType type)
    {
        var a = AudioManager.Instance; if (a == null || Time.time - lastSoundTime < 0.03f) return;
        lastSoundTime = Time.time;
        AudioClip clip = type == SurfaceType.Metal ? a.metalImpactClip : type == SurfaceType.Wood ? a.woodImpactClip : a.concreteImpactClip;
        a.Play3DSFX(clip, point, 0.7f, Random.Range(0.85f, 1.2f));
    }
}
