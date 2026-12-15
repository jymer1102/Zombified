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

    // ------------------------------------------------------------------ boards, quads, gore chunks
    static readonly Dictionary<Vector4, Mesh> timberCache = new Dictionary<Vector4, Mesh>();

    /// <summary>
    /// A board: x = thickness, y = width, z = length. The two big faces (+-x) show the whole plank texture across their width
    /// (v 0..1) and run the grain along the length (u), starting at uOffset so no two boards look alike.
    /// </summary>
    public static Mesh Timber(Vector3 size, float uvLength, float uOffset)
    {
        var key = new Vector4(Mathf.Round(size.x * 100f), Mathf.Round(size.y * 100f), Mathf.Round(size.z * 100f), Mathf.Round(uOffset * 8f) + uvLength * 1000f);
        if (timberCache.TryGetValue(key, out var cached) && cached != null) return cached;
        var v = new List<Vector3>(); var n = new List<Vector3>(); var uv = new List<Vector2>(); var t = new List<Vector4>(); var tri = new List<int>();
        Vector3 h = size * 0.5f;
        float u0 = uOffset, u1 = uOffset + size.z / uvLength;
        // big faces
        FaceUV(v, n, uv, t, tri, new Vector3(h.x, 0, 0), Vector3.forward, Vector3.up, size.z, size.y, Vector3.right, u0, u1, 0f, 1f);
        FaceUV(v, n, uv, t, tri, new Vector3(-h.x, 0, 0), Vector3.forward, Vector3.up, size.z, size.y, Vector3.left, u0, u1, 0f, 1f);
        // long edges (top / bottom): a thin strip from the middle of the texture
        FaceUV(v, n, uv, t, tri, new Vector3(0, h.y, 0), Vector3.forward, Vector3.right, size.z, size.x, Vector3.up, u0, u1, 0.45f, 0.55f);
        FaceUV(v, n, uv, t, tri, new Vector3(0, -h.y, 0), Vector3.forward, Vector3.right, size.z, size.x, Vector3.down, u0, u1, 0.45f, 0.55f);
        // end grain
        FaceUV(v, n, uv, t, tri, new Vector3(0, 0, h.z), Vector3.right, Vector3.up, size.x, size.y, Vector3.forward, u0, u0 + 0.03f, 0.1f, 0.9f);
        FaceUV(v, n, uv, t, tri, new Vector3(0, 0, -h.z), Vector3.right, Vector3.up, size.x, size.y, Vector3.back, u0, u0 + 0.03f, 0.1f, 0.9f);
        var m = new Mesh { name = "Timber" };
        m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetTangents(t); m.SetTriangles(tri, 0);
        m.RecalculateBounds();
        timberCache[key] = m;
        return m;
    }

    static void FaceUV(List<Vector3> v, List<Vector3> n, List<Vector2> uv, List<Vector4> t, List<int> tri,
        Vector3 center, Vector3 uDir, Vector3 vDir, float uLen, float vLen, Vector3 normal, float ua, float ub, float va, float vb)
    {
        int i = v.Count;
        Vector3 hu = uDir * (uLen * 0.5f), hv = vDir * (vLen * 0.5f);
        v.Add(center - hu - hv); v.Add(center + hu - hv); v.Add(center + hu + hv); v.Add(center - hu + hv);
        uv.Add(new Vector2(ua, va)); uv.Add(new Vector2(ub, va)); uv.Add(new Vector2(ub, vb)); uv.Add(new Vector2(ua, vb));
        float w = Vector3.Dot(Vector3.Cross(normal, uDir), vDir) >= 0 ? 1f : -1f;
        for (int k = 0; k < 4; k++) { n.Add(normal); t.Add(new Vector4(uDir.x, uDir.y, uDir.z, w)); }
        if (Vector3.Dot(Vector3.Cross(uDir, vDir), normal) > 0) { tri.Add(i); tri.Add(i + 1); tri.Add(i + 2); tri.Add(i); tri.Add(i + 2); tri.Add(i + 3); }
        else { tri.Add(i); tri.Add(i + 2); tri.Add(i + 1); tri.Add(i); tri.Add(i + 3); tri.Add(i + 2); }
    }

    static readonly Dictionary<Vector2, Mesh> quadCache = new Dictionary<Vector2, Mesh>();
    /// <summary>A w x h quad that faces local -Z (the same way Unity's Quad does); u runs to the right, v up, so text reads correctly seen from -Z.</summary>
    public static Mesh Quad(float w, float h)
    {
        var key = new Vector2(Mathf.Round(w * 1000f), Mathf.Round(h * 1000f));
        if (quadCache.TryGetValue(key, out var cached) && cached != null) return cached;
        var m = new Mesh { name = "Quad" };
        m.SetVertices(new[] { new Vector3(-w / 2, -h / 2, 0), new Vector3(w / 2, -h / 2, 0), new Vector3(w / 2, h / 2, 0), new Vector3(-w / 2, h / 2, 0) });
        m.SetNormals(new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back });
        m.SetUVs(0, new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) });
        m.SetTangents(new[] { new Vector4(1, 0, 0, 1), new Vector4(1, 0, 0, 1), new Vector4(1, 0, 0, 1), new Vector4(1, 0, 0, 1) });
        m.SetTriangles(new[] { 0, 2, 1, 0, 3, 2 }, 0);
        m.RecalculateBounds();
        quadCache[key] = m;
        return m;
    }

    static readonly Mesh[] chunks = new Mesh[4];
    /// <summary>Lumpy, squashed blob of meat (four variants) - replaces the cubes that used to fly out of exploded zombies.</summary>
    public static Mesh Chunk(int variant)
    {
        variant = Mathf.Abs(variant) % chunks.Length;
        if (chunks[variant] != null) return chunks[variant];
        var src = Sphere;
        var verts = src.vertices; var norms = src.normals;
        float seed = 11.3f + variant * 7.7f;
        Vector3 squash = new Vector3(1f + 0.25f * (variant % 2), 0.7f + 0.15f * variant, 1.1f - 0.1f * (variant % 3));
        for (int i = 0; i < verts.Length; i++)
        {
            Vector3 d = verts[i].normalized;
            float nz = Mathf.PerlinNoise(d.x * 2.4f + seed, d.y * 2.4f + d.z * 1.7f + seed) * 0.6f + Mathf.PerlinNoise(d.z * 5.1f + seed, d.x * 5.1f - seed) * 0.4f;
            verts[i] = Vector3.Scale(d * (0.34f + nz * 0.32f), squash);
        }
        var m = new Mesh { name = "Chunk" + variant };
        m.vertices = verts; m.uv = src.uv; m.triangles = src.triangles;
        m.RecalculateNormals(); m.RecalculateTangents(); m.RecalculateBounds();
        chunks[variant] = m;
        return m;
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
