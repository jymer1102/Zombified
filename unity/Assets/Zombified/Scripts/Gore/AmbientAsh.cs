using UnityEngine;

/// Ash drifting around the camera (dust motes in the sewer). Creates itself; nothing to set up.
public class AmbientAsh : MonoBehaviour
{
    ParticleSystem ps;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Create() { DontDestroyOnLoad(new GameObject("AmbientAsh", typeof(ParticleSystem), typeof(AmbientAsh))); }

    void Start()
    {
        ps = GetComponent<ParticleSystem>(); ps.Stop();
        var m = ps.main; m.loop = true; m.prewarm = true; m.startLifetime = 9f; m.startSpeed = 0f; m.maxParticles = 800;
        m.startSize = new ParticleSystem.MinMaxCurve(0.015f, 0.05f); m.gravityModifier = 0.015f; m.simulationSpace = ParticleSystemSimulationSpace.World;
        var e = ps.emission; e.rateOverTime = 80f;
        var s = ps.shape; s.shapeType = ParticleSystemShapeType.Box; s.scale = new Vector3(24f, 7f, 24f);
        var n = ps.noise; n.enabled = true; n.strength = 0.5f; n.frequency = 0.25f; n.scrollSpeed = 0.3f;
        GetComponent<ParticleSystemRenderer>().sharedMaterial = ZMaterials.Get("PDust");
        ps.Play();
    }

    void LateUpdate() { var cam = Camera.main; if (cam) transform.position = cam.transform.position + Vector3.up; }
}
