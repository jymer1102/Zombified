using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Set dressing for the generated buildings: nailed-up window barricades (wide weathered boards at slight tilts with a
/// couple of long diagonals on top, like a real boarded-up shop), window and door frames, stair stringers / handrails /
/// nosings, roof parapets and rooftop clutter, plinths, cornices and corner pilasters.
/// None of this uses the layout RNG (see drng) so the map layout of every level is unchanged.
/// </summary>
public partial class LevelGenerator
{
    System.Random drng;   // cosmetic randomness only

    float DR(float a, float b) { return a + (float)drng.NextDouble() * (b - a); }
    bool DChance(float p) { return drng.NextDouble() < p; }
    int DInt(int a, int b) { return drng.Next(a, b); }
    T DPick<T>(params T[] a) { return a[drng.Next(a.Length)]; }

    // ------------------------------------------------------------ boards
    /// <summary>
    /// A board with its grain along its length. lengthDir runs along the board, outward is the direction its thick side faces
    /// (away from the wall), width is the other dimension.
    /// </summary>
    GameObject Timber(string name, Vector3 center, Vector3 lengthDir, Vector3 outward, float length, float width, float thick, string mat, bool collider, Transform parent)
    {
        Vector3 f = lengthDir.normalized;
        Vector3 up = Vector3.Cross(f, outward).normalized;      // local Y; with this the local X axis is exactly "outward"
        var go = new GameObject(name);
        go.transform.SetParent(parent != null ? parent : root, false);
        go.transform.position = center;
        go.transform.rotation = Quaternion.LookRotation(f, up);
        go.AddComponent<MeshFilter>().sharedMesh = ProceduralMesh.Timber(new Vector3(thick, width, length), 2.05f, drng.Next(0, 8) / 8f);
        var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = ZMaterials.Get(mat);
        if (collider) { var c = go.AddComponent<BoxCollider>(); c.size = new Vector3(thick, width, length); }
        go.AddComponent<SurfaceInfo>().type = SurfaceType.Wood;
        RTUtil.SetMode(r, "Static");
        return go;
    }

    void Nail(Vector3 pos, Vector3 dir, Transform parent)
    {
        Box("Nail", pos, new Vector3(0.02f, 0.035f, 0.035f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, Quaternion.LookRotation(dir), parent);
    }

    /// <summary>Boards nailed across a window: 6-8 wide weathered boards at slight tilts, one maybe hanging broken, plus 0-2 long diagonals.</summary>
    void Barricade(Vector3 holeC, Vector3 dir, Vector3 outward, float hw, float hh, Transform parent)
    {
        rng.NextDouble(); rng.NextDouble();   // the old two-plank barricade used two layout random numbers: keep the sequence identical
        Vector3 faceC = holeC + outward * 0.15f;
        float sgnUp = (Quaternion.AngleAxis(10f, outward) * dir).y > 0f ? 1f : -1f;    // which rotation direction tilts a board upward
        int n = DInt(6, 9);
        int broken = DChance(0.45f) ? DInt(1, n - 1) : -1;
        for (int i = 0; i < n; i++)
        {
            float t = (i + 0.5f) / n;
            float yy = Mathf.Lerp(-hh * 0.5f - 0.05f, hh * 0.5f + 0.05f, t) + DR(-0.03f, 0.03f);
            if (i != broken && i != 0 && i != n - 1 && DChance(0.1f)) continue;       // one that was already ripped off
            float len = hw + DR(0.28f, 0.6f), wid = DR(0.15f, 0.2f);
            float depth = 0.03f + (i % 3) * 0.013f;
            Vector3 center, ld;
            if (i == broken)
            {
                // hangs by one nail, sagging
                len *= 0.6f;
                ld = Quaternion.AngleAxis(-sgnUp * DR(18f, 30f), outward) * dir;
                Vector3 pivot = faceC + dir * (-(hw * 0.5f + 0.12f)) + Vector3.up * yy + outward * depth;
                center = pivot + ld * (len * 0.5f);
            }
            else
            {
                ld = Quaternion.AngleAxis(DR(-4f, 4f), outward) * dir;
                center = faceC + dir * DR(-0.1f, 0.1f) + Vector3.up * yy + outward * depth;
            }
            Timber("Plank", center, ld, outward, len, wid, 0.05f, ZMaterials.Plank(i + DInt(0, 3)), true, parent);
            Nail(center + ld * (len * 0.5f - 0.1f) + outward * 0.03f, dir, parent);
            if (i != broken) Nail(center - ld * (len * 0.5f - 0.1f) + outward * 0.03f, dir, parent);
        }
        // long diagonals on top
        int nd = DChance(0.7f) ? (DChance(0.45f) ? 2 : 1) : 0;
        float s0 = DChance(0.5f) ? 1f : -1f;
        for (int k = 0; k < nd; k++)
        {
            float ang = DR(26f, 40f) * (k == 0 ? s0 : -s0);
            Vector3 ld = Quaternion.AngleAxis(ang, outward) * dir;
            float len = Mathf.Sqrt(hw * hw + hh * hh) * DR(1.05f, 1.2f);
            Vector3 c = faceC + dir * DR(-0.12f, 0.12f) + Vector3.up * DR(-0.1f, 0.1f) + outward * (0.105f + k * 0.05f);
            Timber("PlankDiag", c, ld, outward, len, DR(0.15f, 0.19f), 0.05f, ZMaterials.Plank(k + DInt(0, 3)), true, parent);
            Nail(c + ld * (len * 0.5f - 0.1f) + outward * 0.03f, dir, parent);
            Nail(c - ld * (len * 0.5f - 0.1f) + outward * 0.03f, dir, parent);
        }
        if (DChance(0.45f)) WallBlood(faceC + dir * DR(-0.4f, 0.4f) + Vector3.up * DR(-0.35f, 0.35f), outward, DR(0.6f, 1.1f), true);
    }

    /// <summary>Rust-brown wooden frame, head board and a concrete sill ledge around a window opening.</summary>
    void WindowFrame(Vector3 holeC, Vector3 dir, Vector3 outward, float hw, float hh, Transform parent, bool boarded)
    {
        Vector3 faceC = holeC + outward * 0.15f;
        string frame = ZMaterials.Frame;
        foreach (float sx in new[] { -1f, 1f })
            Timber("FramePost", faceC + dir * (sx * (hw * 0.5f + 0.045f)) + outward * 0.03f, Vector3.up, outward, hh + 0.2f, 0.11f, 0.06f, frame, false, parent);
        Timber("FrameHead", faceC + Vector3.up * (hh * 0.5f + 0.06f) + outward * 0.035f, dir, outward, hw + 0.3f, 0.12f, 0.07f, frame, false, parent);
        Timber("FrameSill", faceC - Vector3.up * (hh * 0.5f + 0.05f) + outward * 0.05f, dir, outward, hw + 0.36f, 0.10f, 0.10f, frame, false, parent);
        Box("Ledge", faceC - Vector3.up * (hh * 0.5f + 0.13f) + outward * 0.07f, new Vector3(0.18f, 0.06f, hw + 0.44f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, Quaternion.LookRotation(dir), parent);
        if (!boarded && DChance(0.5f))
            Box("Lintel", faceC + Vector3.up * (hh * 0.5f + 0.15f) + outward * 0.03f, new Vector3(0.1f, 0.12f, hw + 0.5f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, Quaternion.LookRotation(dir), parent);
    }

    /// <summary>Door frame, lintel and a splintered door leaf hanging open inside. (doorC = doorway centre on the wall line at floor level.)</summary>
    void DoorDetail(Vector3 doorC, Vector3 dir, Vector3 outward, Transform parent)
    {
        Vector3 faceC = doorC + outward * 0.15f;
        foreach (float sx in new[] { -1f, 1f })
            Timber("DoorPost", faceC + dir * (sx * 0.91f) + Vector3.up * 1.25f + outward * 0.03f, Vector3.up, outward, 2.5f, 0.14f, 0.07f, ZMaterials.Frame, false, parent);
        Timber("DoorHead", faceC + Vector3.up * 2.47f + outward * 0.035f, dir, outward, 2.1f, 0.16f, 0.08f, ZMaterials.Frame, false, parent);
        Box("Step", faceC + outward * 0.12f + Vector3.up * 0.06f, new Vector3(0.3f, 0.12f, 2.0f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, Quaternion.LookRotation(dir), parent);

        float side = DChance(0.5f) ? 1f : -1f;
        Vector3 hinge = doorC + dir * (side * 0.8f) - outward * 0.1f;
        Vector3 closed = -dir * side;
        Vector3 leafDir = Quaternion.AngleAxis(100f, Vector3.up) * closed;
        if (Vector3.Dot(leafDir, -outward) < 0f) leafDir = Quaternion.AngleAxis(-100f, Vector3.up) * closed;
        Vector3 c = hinge + leafDir * 0.45f + Vector3.up * 1.22f;
        Box("DoorLeaf", c, new Vector3(0.05f, 2.2f, 0.9f), ZMaterials.Wood, SurfaceType.Wood, false, 1.2f, Quaternion.LookRotation(leafDir) * Quaternion.Euler(0f, 0f, DR(-4f, 4f)), parent);
    }

    // ------------------------------------------------------------ stairs
    /// <summary>Metal nosing on every tread, steel stringers on both sides and a handrail with posts on the open side.</summary>
    void StairDetail(Transform b, float sx, float sz, int steps, float run, float rise)
    {
        const float baseY = 0.12f;
        for (int i = 0; i < steps; i++)
        {
            float top = baseY + rise * (i + 1);
            Box("Nosing", new Vector3(sx + run * i + 0.035f, top + 0.012f, sz), new Vector3(0.07f, 0.025f, 1.2f), ZMaterials.Rust, SurfaceType.Metal, false, 1f, null, b);
        }
        float rl = steps * run, rh = rise * steps;
        float L = Mathf.Sqrt(rl * rl + rh * rh) + 0.1f, ang = Mathf.Atan2(rh, rl) * Mathf.Rad2Deg;
        foreach (float zs in new[] { -1f, 1f })
            Box("Stringer", new Vector3(sx + rl * 0.5f, baseY + rh * 0.5f + 0.1f, sz + zs * 0.66f), new Vector3(L, 0.36f, 0.07f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, Quaternion.Euler(0f, 0f, ang), b);
        // handrail on the +z (open) side
        float railZ = sz + 0.66f;
        Box("Handrail", new Vector3(sx + rl * 0.5f, baseY + rise + rh * 0.5f + 0.9f, railZ), new Vector3(L, 0.05f, 0.05f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, Quaternion.Euler(0f, 0f, ang), b);
        for (int i = 0; i < steps; i += 4)
        {
            float x = sx + run * i + 0.1f;
            float tread = baseY + rise * (i + 1);
            float railY = baseY + rise + (x - sx) * (rise / run) + 0.9f;
            Box("RailPost", new Vector3(x, (tread + railY) * 0.5f, railZ), new Vector3(0.05f, railY - tread, 0.05f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, null, b);
        }
    }

    // ------------------------------------------------------------ roof
    void RoofDetail(Transform b, Vector3 c, float w, float d, int floors, float fh)
    {
        float top = floors * fh + 0.3f, pw = 0.22f, ph = 0.5f;
        float hx = (w + 0.6f) * 0.5f, hz = (d + 0.6f) * 0.5f;
        Box("Parapet", new Vector3(c.x, top + ph * 0.5f, c.z - hz + pw * 0.5f), new Vector3(w + 0.6f, ph, pw), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 2f, null, b);
        Box("Parapet", new Vector3(c.x, top + ph * 0.5f, c.z + hz - pw * 0.5f), new Vector3(w + 0.6f, ph, pw), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 2f, null, b);
        Box("Parapet", new Vector3(c.x - hx + pw * 0.5f, top + ph * 0.5f, c.z), new Vector3(pw, ph, d + 0.6f - 2f * pw), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 2f, null, b);
        Box("Parapet", new Vector3(c.x + hx - pw * 0.5f, top + ph * 0.5f, c.z), new Vector3(pw, ph, d + 0.6f - 2f * pw), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 2f, null, b);
        int n = DInt(2, 5);
        for (int i = 0; i < n; i++)
        {
            Vector3 p = new Vector3(c.x + DR(-w * 0.35f, w * 0.35f), top, c.z + DR(-d * 0.3f, d * 0.3f));
            Quaternion yaw = Quaternion.Euler(0f, DR(0f, 180f), 0f);
            switch (DInt(0, 4))
            {
                case 0:   // air-conditioning unit with a fan
                    Box("AC", p + Vector3.up * 0.4f, new Vector3(1.3f, 0.8f, 0.9f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, yaw, b);
                    Cylinder("Fan", p + Vector3.up * 0.82f, 0.7f, 0.06f, ZMaterials.Rubber, SurfaceType.Metal, false, b);
                    break;
                case 1:   // vent stack with a cap
                    Cylinder("Vent", p + Vector3.up * 0.55f, 0.35f, 1.1f, ZMaterials.Rust, SurfaceType.Metal, false, b);
                    Box("VentCap", p + Vector3.up * 1.14f, new Vector3(0.55f, 0.06f, 0.55f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, yaw, b);
                    break;
                case 2:   // chimney
                    Box("Chimney", p + Vector3.up * 0.8f, new Vector3(0.7f, 1.6f, 0.7f), ZMaterials.Brick, SurfaceType.Concrete, false, 1.5f, null, b);
                    Box("ChimneyCap", p + Vector3.up * 1.64f, new Vector3(0.85f, 0.1f, 0.85f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1f, null, b);
                    break;
                default:  // antenna mast
                    Cylinder("Mast", p + Vector3.up * 1.5f, 0.05f, 3f, ZMaterials.Metal, SurfaceType.Metal, false, b);
                    Box("Yagi", p + Vector3.up * 2.6f, new Vector3(0.9f, 0.03f, 0.03f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, yaw, b);
                    Box("Yagi", p + Vector3.up * 2.25f, new Vector3(0.7f, 0.03f, 0.03f), ZMaterials.Metal, SurfaceType.Metal, false, 1f, yaw, b);
                    break;
            }
        }
    }

    // ------------------------------------------------------------ facade
    void FacadeDetail(Transform b, Vector3[] starts, Vector3[] dirs, float[] lens, int floors, float fh, Vector3 c)
    {
        for (int s = 0; s < 4; s++)
        {
            Vector3 outN = Vector3.Cross(Vector3.up, dirs[s]);
            Vector3 mid = starts[s] + dirs[s] * (lens[s] * 0.5f) + outN * 0.15f;
            Quaternion q = Quaternion.LookRotation(dirs[s]);
            Box("Plinth", mid + Vector3.up * 0.25f + outN * 0.04f, new Vector3(0.1f, 0.5f, lens[s] + 0.3f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, q, b);
            Box("Cornice", mid + Vector3.up * (floors * fh - 0.08f) + outN * 0.08f, new Vector3(0.2f, 0.16f, lens[s] + 0.4f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, q, b);
            if (floors == 2) Box("BeltCourse", mid + Vector3.up * fh + outN * 0.04f, new Vector3(0.1f, 0.2f, lens[s] + 0.2f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, q, b);
        }
        for (int k = 0; k < 4; k++)
            Box("Pilaster", starts[k] + Vector3.up * ((floors * fh + 0.1f) * 0.5f), new Vector3(0.5f, floors * fh + 0.1f, 0.5f), ZMaterials.ConcreteDark, SurfaceType.Concrete, false, 1.5f, null, b);
        // a rusty drain pipe running down one corner
        int pc = DInt(0, 4);
        Vector3 diag = new Vector3(starts[pc].x - c.x, 0f, starts[pc].z - c.z).normalized * 0.34f;
        Cylinder("Downpipe", starts[pc] + diag + Vector3.up * (floors * fh * 0.5f), 0.12f, floors * fh, ZMaterials.Rust, SurfaceType.Metal, false, b);
    }
}
