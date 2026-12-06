using UnityEngine;
using UnityEngine.Rendering;

/// <summary>A glowing streak that visibly travels from the muzzle to the impact point.</summary>
public class BulletTracer : MonoBehaviour
{
    public static GameObject Template;
    LineRenderer lr; GameObjectPool pool;
    Vector3 from, dir; float dist, speed, length, head;

    public static GameObjectPool CreatePool()
    {
        var root = new GameObject("Tracers").transform;
        Template = new GameObject("TracerTemplate");
        Template.transform.SetParent(root, false);
        var l = Template.AddComponent<LineRenderer>();
        l.positionCount = 2; l.useWorldSpace = true; l.alignment = LineAlignment.View;
        l.sharedMaterial = ZMaterials.Get(ZMaterials.PTracer);
        l.shadowCastingMode = ShadowCastingMode.Off; l.receiveShadows = false;
        l.widthMultiplier = 0.035f;
        l.widthCurve = new AnimationCurve(new Keyframe(0, 0.05f), new Keyframe(1, 1f));
        Template.AddComponent<BulletTracer>();
        return new GameObjectPool(Template, root, 40);
    }

    public void Init(GameObjectPool p, Vector3 a, Vector3 b, float spd, float len)
    {
        pool = p; from = a; dist = (b - a).magnitude; dir = (b - a) / Mathf.Max(dist, 0.001f); speed = spd; length = len; head = 0f;
        if (lr == null) lr = GetComponent<LineRenderer>();
        Apply();
    }

    void Update()
    {
        head += speed * Time.deltaTime;
        if (head - length >= dist) { pool.Return(gameObject); return; }
        Apply();
    }

    void Apply()
    {
        float tail = Mathf.Max(0f, head - length), h = Mathf.Min(head, dist);
        lr.SetPosition(0, from + dir * tail);
        lr.SetPosition(1, from + dir * h);
    }
}
