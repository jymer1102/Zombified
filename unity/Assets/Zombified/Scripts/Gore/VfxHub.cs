using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Owns one persistent, always-running particle system per effect type. Everything else
/// just calls Emit(...) with a position/direction - no per-effect object spawning (fast, no GC).
/// Fade-out is baked into flipbook textures because HDRP stock shaders ignore particle vertex colour.
/// </summary>
public class VfxHub : MonoBehaviour
{
    public static VfxHub Instance { get; private set; }
    public ParticleSystem drops, mist, chunks, dust, smoke, sparks, splinters, flash, fire;

    void Awake()
    {
        if (Instance != null) { Destroy(gameObject); return; }
        Instance = this;
        var shrink = new AnimationCurve(new Keyframe(0, 1), new Keyframe(0.7f, 0.9f), new Keyframe(1, 0.2f));
        var grow = new AnimationCurve(new Keyframe(0, 0.4f), new Keyframe(1, 1.4f));
        var growBig = new AnimationCurve(new Keyframe(0, 0.3f), new Keyframe(0.35f, 1f), new Keyframe(1, 1.5f));
        var flat = AnimationCurve.Linear(0, 1, 1, 1);

        drops = Make("Blood_Drops", ZMaterials.PBlood, 4000, 1.3f, true, flat, true, 0.0f, 1f, true, 0.0f, 0.05f, 2.2f);
        drops.gameObject.AddComponent<BloodParticleCollision>().Setup(0.28f, 0.1f, 0.3f);
        mist = Make("Blood_Mist", ZMaterials.PMist, 800, 0.05f, false, grow, false, 0, 0, false, 1.2f);
        chunks = Make("Blood_Chunks", ZMaterials.PBlood, 600, 1.8f, true, flat, true, 0.15f, 0.35f, true, 0.1f, 0.03f, 1.4f);
        chunks.gameObject.AddComponent<BloodParticleCollision>().Setup(0.5f, 0.15f, 0.4f);
        dust = Make("Dust", ZMaterials.PDust, 800, -0.02f, false, grow, false, 0, 0, false, 1.5f);
        smoke = Make("Smoke", ZMaterials.PSmoke, 600, -0.04f, false, growBig, false, 0, 0, false, 0.8f);
        sparks = Make("Sparks", ZMaterials.PSpark, 1500, 1.0f, true, shrink, true, 0.45f, 0.4f, false, 0.0f, 0.03f, 3f);
        splinters = Make("Splinters", ZMaterials.PSplinter, 600, 1.2f, true, shrink, true, 0.2f, 0.4f, false, 0.0f, 0.04f, 2f);
        flash = Make("Flash", ZMaterials.PFlash, 200, 0f, false, flat, false, 0, 0, false, 0f);
        fire = Make("Fire", ZMaterials.PFire, 400, -0.15f, false, growBig, false, 0, 0, false, 1.0f);
    }

    ParticleSystem Make(string name, string mat, int max, float gravity, bool stretch, AnimationCurve size,
        bool collide, float bounce, float lifeLoss, bool sendMsgs, float drag, float velScale = 0.05f, float lenScale = 2f)
    {
        var go = new GameObject(name);
        go.transform.SetParent(transform, false);
        var ps = go.AddComponent<ParticleSystem>();
        ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

        var main = ps.main;
        main.loop = true; main.playOnAwake = true; main.duration = 5f;
        main.simulationSpace = ParticleSystemSimulationSpace.World;
        main.maxParticles = max; main.gravityModifier = gravity;
        main.startLifetime = 1f; main.startSpeed = 0f; main.startSize = 0.1f;
        main.scalingMode = ParticleSystemScalingMode.Hierarchy;

        var em = ps.emission; em.enabled = false;
        var sh = ps.shape; sh.enabled = false;

        var sol = ps.sizeOverLifetime; sol.enabled = true; sol.size = new ParticleSystem.MinMaxCurve(1f, size);
        if (drag > 0f) { var lim = ps.limitVelocityOverLifetime; lim.enabled = true; lim.dampen = Mathf.Clamp01(drag * 0.05f); lim.limit = 100f; }

        var tsa = ps.textureSheetAnimation;
        tsa.enabled = true; tsa.mode = ParticleSystemAnimationMode.Grid; tsa.numTilesX = 16; tsa.numTilesY = 1;
        tsa.animation = ParticleSystemAnimationType.WholeSheet;
        tsa.frameOverTime = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 0f, 1f, 1f));
        tsa.cycleCount = 1;

        if (collide)
        {
            var c = ps.collision; c.enabled = true; c.type = ParticleSystemCollisionType.World; c.mode = ParticleSystemCollisionMode.Collision3D;
            c.dampen = 0.2f; c.bounce = bounce; c.lifetimeLoss = lifeLoss; c.minKillSpeed = 0.01f; c.radiusScale = 0.5f;
            c.quality = ParticleSystemCollisionQuality.Medium; c.collidesWith = LayerUtil.ParticleWorldMask();
            c.sendCollisionMessages = sendMsgs;
        }

        var r = go.GetComponent<ParticleSystemRenderer>();
        r.sharedMaterial = ZMaterials.Get(mat);
        r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false;
        r.renderMode = stretch ? ParticleSystemRenderMode.Stretch : ParticleSystemRenderMode.Billboard;
        if (stretch) { r.velocityScale = velScale; r.lengthScale = lenScale; }
        r.maxParticleSize = 5f;
        ps.Play();
        return ps;
    }

    public void Emit(ParticleSystem ps, Vector3 pos, Vector3 dir, int count, float speedMin, float speedMax, float cone,
        float sizeMin, float sizeMax, float lifeMin, float lifeMax)
    {
        if (ps == null || count <= 0) return;
        var ep = new ParticleSystem.EmitParams();
        for (int i = 0; i < count; i++)
        {
            ep.position = pos + Random.insideUnitSphere * 0.015f;
            ep.velocity = RandomUtil.InCone(dir, cone) * Random.Range(speedMin, speedMax);
            ep.startSize = Random.Range(sizeMin, sizeMax);
            ep.startLifetime = Random.Range(lifeMin, lifeMax);
            ep.rotation = Random.Range(0f, 360f);
            ep.angularVelocity = Random.Range(-40f, 40f);
            ps.Emit(ep, 1);
        }
    }
}

/// <summary>Spawns blood decals where blood particles land.</summary>
public class BloodParticleCollision : MonoBehaviour
{
    ParticleSystem ps; float chance, minSize, maxSize;
    readonly System.Collections.Generic.List<ParticleCollisionEvent> events = new System.Collections.Generic.List<ParticleCollisionEvent>();
    public void Setup(float chance, float minSize, float maxSize) { this.chance = chance; this.minSize = minSize; this.maxSize = maxSize; }
    void Awake() { ps = GetComponent<ParticleSystem>(); }
    void OnParticleCollision(GameObject other)
    {
        if (BloodSystem.Instance == null || ps == null) return;
        int n = ParticlePhysicsExtensions.GetCollisionEvents(ps, other, events);
        for (int i = 0; i < n && i < 6; i++)
            if (Random.value < chance) BloodSystem.Instance.SpawnSplatDecal(events[i].intersection, events[i].normal, Random.Range(minSize, maxSize));
    }
}
