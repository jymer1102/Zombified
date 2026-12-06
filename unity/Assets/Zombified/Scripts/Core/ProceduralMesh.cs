using System.Collections.Generic;
using UnityEngine;

public static class ProceduralMesh
{
    static readonly Dictionary<Vector4, Mesh> boxCache = new Dictionary<Vector4, Mesh>();
    static Mesh sphere, capsule, cylinder;

    static Mesh Builtin(PrimitiveType t)
    {
        var go = GameObject.CreatePrimitive(t);
        var m = go.GetComponent<MeshFilter>().sharedMesh;
        Object.Destroy(go);
        return m;
    }
    public static Mesh Sphere => sphere != null ? sphere : (sphere = Builtin(PrimitiveType.Sphere));
    public static Mesh Capsule => capsule != null ? capsule : (capsule = Builtin(PrimitiveType.Capsule));
    public static Mesh Cylinder => cylinder != null ? cylinder : (cylinder = Builtin(PrimitiveType.Cylinder));

    /// <summary>Box mesh whose UVs are scaled by world size so textures tile at a constant density (uvMeters = meters per texture repeat).</summary>
    public static Mesh Box(Vector3 size, float uvMeters = 2f)
    {
        var key = new Vector4(Mathf.Round(size.x * 100f), Mathf.Round(size.y * 100f), Mathf.Round(size.z * 100f), uvMeters);
        if (boxCache.TryGetValue(key, out var cached) && cached != null) return cached;

        var v = new List<Vector3>(); var n = new List<Vector3>(); var uv = new List<Vector2>(); var t = new List<Vector4>(); var tri = new List<int>();
        Vector3 h = size * 0.5f;
        Face(v, n, uv, t, tri, new Vector3(h.x, 0, 0), Vector3.forward, Vector3.up, size.z, size.y, Vector3.right, uvMeters);
        Face(v, n, uv, t, tri, new Vector3(-h.x, 0, 0), Vector3.forward, Vector3.up, size.z, size.y, Vector3.left, uvMeters);
        Face(v, n, uv, t, tri, new Vector3(0, h.y, 0), Vector3.right, Vector3.forward, size.x, size.z, Vector3.up, uvMeters);
        Face(v, n, uv, t, tri, new Vector3(0, -h.y, 0), Vector3.right, Vector3.forward, size.x, size.z, Vector3.down, uvMeters);
        Face(v, n, uv, t, tri, new Vector3(0, 0, h.z), Vector3.right, Vector3.up, size.x, size.y, Vector3.forward, uvMeters);
        Face(v, n, uv, t, tri, new Vector3(0, 0, -h.z), Vector3.right, Vector3.up, size.x, size.y, Vector3.back, uvMeters);

        var m = new Mesh { name = "Box" };
        m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetTangents(t); m.SetTriangles(tri, 0);
        m.RecalculateBounds();
        boxCache[key] = m;
        return m;
    }

    static void Face(List<Vector3> v, List<Vector3> n, List<Vector2> uv, List<Vector4> t, List<int> tri,
        Vector3 center, Vector3 uDir, Vector3 vDir, float uLen, float vLen, Vector3 normal, float uvM)
    {
        int i = v.Count;
        Vector3 hu = uDir * (uLen * 0.5f), hv = vDir * (vLen * 0.5f);
        v.Add(center - hu - hv); v.Add(center + hu - hv); v.Add(center + hu + hv); v.Add(center - hu + hv);
        uv.Add(new Vector2(0, 0)); uv.Add(new Vector2(uLen / uvM, 0)); uv.Add(new Vector2(uLen / uvM, vLen / uvM)); uv.Add(new Vector2(0, vLen / uvM));
        float w = Vector3.Dot(Vector3.Cross(normal, uDir), vDir) >= 0 ? 1f : -1f;
        for (int k = 0; k < 4; k++) { n.Add(normal); t.Add(new Vector4(uDir.x, uDir.y, uDir.z, w)); }
        if (Vector3.Dot(Vector3.Cross(uDir, vDir), normal) > 0) { tri.Add(i); tri.Add(i + 1); tri.Add(i + 2); tri.Add(i); tri.Add(i + 2); tri.Add(i + 3); }
        else { tri.Add(i); tri.Add(i + 2); tri.Add(i + 1); tri.Add(i); tri.Add(i + 3); tri.Add(i + 2); }
    }

    public static GameObject MakeBox(string name, Transform parent, Vector3 localPos, Vector3 size, Material mat, bool collider = true, float uvMeters = 2f, Quaternion? rot = null)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        go.transform.localRotation = rot ?? Quaternion.identity;
        go.AddComponent<MeshFilter>().sharedMesh = Box(size, uvMeters);
        var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = mat;
        if (collider) { var c = go.AddComponent<BoxCollider>(); c.size = size; }
        return go;
    }

    public static GameObject MakeMesh(string name, Transform parent, Mesh mesh, Vector3 localPos, Vector3 localScale, Material mat, Quaternion? rot = null)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos; go.transform.localScale = localScale;
        go.transform.localRotation = rot ?? Quaternion.identity;
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        go.AddComponent<MeshRenderer>().sharedMaterial = mat;
        return go;
    }
}
