using UnityEngine;

/// <summary>Ejected brass casings that bounce and tinkle on the floor.</summary>
public static class ShellEjector
{
    static GameObjectPool pool;
    static Transform poolRoot;

    public static void Eject(Transform port, Vector3 playerVelocity)
    {
        if (port == null) return;
        if (pool == null || poolRoot == null) Build();
        var go = pool.GetTimed(port.position, Random.rotation, 5f);
        if (go == null) return;
        var rb = go.GetComponent<Rigidbody>();
        rb.linearVelocity = port.right * Random.Range(1.6f, 2.8f) + port.up * Random.Range(1.2f, 2.2f) - port.forward * Random.Range(0f, 0.5f) + playerVelocity * 0.5f;
        rb.angularVelocity = Random.insideUnitSphere * 40f;
        go.GetComponent<ShellCasing>().ResetShell();
    }

    static void Build()
    {
        var root = new GameObject("Shells").transform; poolRoot = root;
        var t = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        t.name = "Shell"; t.transform.SetParent(root, false); t.transform.localScale = new Vector3(0.011f, 0.02f, 0.011f);
        var mr = t.GetComponent<MeshRenderer>(); mr.sharedMaterial = ZMaterials.Get(ZMaterials.Brass);
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        Object.Destroy(t.GetComponent<Collider>());
        var c = t.AddComponent<CapsuleCollider>(); c.radius = 0.5f; c.height = 2f;
        var rb = t.AddComponent<Rigidbody>(); rb.mass = 0.004f; rb.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;
        t.AddComponent<ShellCasing>();
        if (LayerUtil.Corpse != 0) t.layer = LayerUtil.Corpse;
        pool = new GameObjectPool(t, root, 60);
    }
}

public class ShellCasing : MonoBehaviour
{
    bool played;
    public void ResetShell() { played = false; }
    void OnCollisionEnter(Collision c)
    {
        if (played || AudioManager.Instance == null) return;
        played = true;
        AudioManager.Instance.Play3DSFX(AudioManager.Instance.shellDropClip, transform.position, 0.35f, Random.Range(0.9f, 1.3f));
    }
}
