using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

/// <summary>
/// Everything painted onto the world: graffiti, blood scenes, claw marks, rain stains, cracks and puddles.
/// Graffiti are alpha-blended quads (so the text can never come out mirrored); blood and grime are HDRP decal projectors
/// (so they wrap brick relief and pick up gloss / ray-traced reflections).
/// Exactly one JYMER1102 logo and exactly one Claude asterisk are placed in every level.
/// </summary>
public partial class LevelGenerator
{
    struct WallSlot { public Vector3 point, dir, outward; public float width; public Transform parent; }

    class BuildingInfo
    {
        public Transform tr; public Vector3 c; public float w, d, fh; public int floors;
        public Vector3[] starts, dirs; public float[] lens;
        public int doorSide; public float doorT;
        public bool hasStairs; public float stairX, stairZ, run, rise; public int steps;
    }

    struct Graf { public string id; public float aspect, width; public int max; public Graf(string id, float aspect, float width, int max) { this.id = id; this.aspect = aspect; this.width = width; this.max = max; } }

    // aspect = width / height of the image in Art/Graffiti, width = how wide it is painted (metres)
    static readonly Graf[] Catalog =
    {
        new Graf("run", 1.812f, 2.6f, 2), new Graf("theyre_here", 2.207f, 3.0f, 2), new Graf("dont_open", 1.332f, 1.9f, 2),
        new Graf("skull", 0.831f, 1.5f, 2), new Graf("radiation", 0.976f, 1.5f, 2), new Graf("tally", 1.724f, 2.0f, 2),
        new Graf("smiley", 1.012f, 1.3f, 1), new Graf("no_safe_zone", 2.0f, 2.6f, 2), new Graf("help_us", 1.796f, 2.4f, 2),
        new Graf("zombified_tag", 2.821f, 3.2f, 1),
    };
    const float JymerAspect = 3.160f;

    readonly List<WallSlot> slots = new List<WallSlot>();
    readonly List<BuildingInfo> infos = new List<BuildingInfo>();

    // ------------------------------------------------------------ slots (free stretches of exterior wall on the ground floor)
    void AddSlots(BuildingInfo info, int floor, int side, float length, List<Hole> holes)
    {
        if (floor != 0) return;
        Vector3 outN = Vector3.Cross(Vector3.up, info.dirs[side]);
        float cur = 0.4f;
        foreach (var h in holes) { AddGap(info, side, outN, cur, h.x0 - 0.35f); cur = h.x1 + 0.35f; }
        AddGap(info, side, outN, cur, length - 0.4f);
    }

    void AddGap(BuildingInfo info, int side, Vector3 outN, float a, float b)
    {
        if (b - a < 1.4f) return;
        slots.Add(new WallSlot { point = info.starts[side] + info.dirs[side] * ((a + b) * 0.5f) + outN * 0.15f, dir = info.dirs[side], outward = outN, width = b - a, parent = info.tr });
    }

    // ------------------------------------------------------------ primitives
    GameObject GraffitiQuad(string id, Vector3 pos, Vector3 outward, float w, float h, float roll, Transform parent)
    {
        var mat = ZMaterials.TryGet(ZMaterials.Graffiti(id));
        if (mat == null) return null;
        var go = new GameObject("Graffiti_" + id);
        go.transform.SetParent(parent != null ? parent : root, false);
        go.transform.position = pos + outward * 0.012f;
        go.transform.rotation = Quaternion.LookRotation(-outward, Vector3.up) * Quaternion.Euler(0f, 0f, roll);
        go.AddComponent<MeshFilter>().sharedMesh = ProceduralMesh.Quad(w, h);
        var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = mat;
        r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        RTUtil.SetMode(r, "Off");
        return go;
    }

    DecalProjector Decal(Vector3 p, Vector3 n, Vector3 upHint, float w, float h, Material mat, float fade = 1f, float depth = 0.24f)
    {
        if (mat == null) return null;
        var go = new GameObject("Decal"); go.transform.SetParent(root, false);
        go.transform.SetPositionAndRotation(p + n * 0.1f, Quaternion.LookRotation(-n, upHint));
        var dp = go.AddComponent<DecalProjector>();
        dp.material = mat; dp.size = new Vector3(w, h, depth); dp.pivot = new Vector3(0f, 0f, depth * 0.5f);
        dp.drawDistance = 75f; dp.fadeFactor = fade;
        return dp;
    }

    Vector3 WallUp(Vector3 n, float maxRoll) { return Quaternion.AngleAxis(DR(-maxRoll, maxRoll), n) * Vector3.up; }
    Vector3 FlatUp() { float a = DR(0f, Mathf.PI * 2f); return new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a)); }

    /// <summary>Blood on a vertical surface: a splatter, usually with a run dripping down from it, sometimes a hand print.</summary>
    void WallBlood(Vector3 p, Vector3 n, float size, bool extras)
    {
        Decal(p, n, WallUp(n, 14f), size * DR(0.9f, 1.2f), size, ZMaterials.TryGet(ZMaterials.DecalBloodWall(DInt(0, ZMaterials.BloodWallVariants))), DR(0.85f, 1f));
        if (!extras) return;
        if (DChance(0.5f))
        {
            float len = DR(0.8f, 1.8f);
            Decal(p + Vector3.down * (len * 0.5f + 0.1f), n, Vector3.up, len * 0.25f, len, ZMaterials.TryGet(ZMaterials.DecalDrip(DInt(0, ZMaterials.DripVariants))), DR(0.8f, 1f));
        }
        if (DChance(0.18f)) Hand(p + Vector3.down * DR(0.2f, 0.5f), n);
    }

    void Hand(Vector3 p, Vector3 n)
    {
        float s = DR(0.34f, 0.46f);
        Decal(p, n, WallUp(n, 35f), s, s, ZMaterials.TryGet(ZMaterials.DecalHand(DInt(0, ZMaterials.HandVariants))), DR(0.8f, 1f));
    }

    void Claws(Vector3 p, Vector3 n, float size)
    {
        Decal(p, n, WallUp(n, 25f), size, size, ZMaterials.TryGet(ZMaterials.DecalClaw(DInt(0, ZMaterials.ClawVariants))), DR(0.8f, 1f));
    }

    void FloorBlood(Vector3 p, float size, bool pool)
    {
        var mat = pool ? ZMaterials.TryGet(ZMaterials.DecalPool) : ZMaterials.TryGet(ZMaterials.DecalBlood(DInt(0, ZMaterials.BloodVariants)));
        Decal(p, Vector3.up, FlatUp(), size, size, mat, DR(0.85f, 1f), 0.3f);
    }

    /// <summary>A drag mark lying along dir (the pooled end is where it starts).</summary>
    void Smear(Vector3 p, Vector3 dir, float length)
    {
        dir.y = 0f; if (dir.sqrMagnitude < 0.001f) dir = Vector3.right; dir.Normalize();
        var mat = ZMaterials.TryGet(ZMaterials.DecalSmear(DInt(0, ZMaterials.SmearVariants)));
        Decal(p, Vector3.up, Vector3.Cross(Vector3.down, dir), length, length * 0.5f, mat, DR(0.85f, 1f), 0.3f);
    }

    // ------------------------------------------------------------ the whole pass
    void Decorate()
    {
        PlaceGraffiti();
        DecorateBuildings();
        DecorateGround();
    }

    void PlaceGraffiti()
    {
        // 1. JYMER1102 on the supply-station wall that faces the player's spawn: the first thing you see. Once per level.
        GraffitiQuad("jymer1102", new Vector3(0f, 1.8f, -36.25f), Vector3.back, 3.4f, 3.4f / JymerAspect, 0f, root);

        // 2. the Claude asterisk on the wall nearest the spawn that actually faces it. Once per level.
        int best = -1; float bestScore = float.MaxValue;
        for (int i = 0; i < slots.Count; i++)
        {
            var sl = slots[i];
            if (sl.width < 2.4f) continue;
            Vector3 toStart = playerStart - sl.point;
            float score = toStart.magnitude + (Vector3.Dot(sl.outward, toStart.normalized) < 0.2f ? 25f : 0f);
            if (score < bestScore) { bestScore = score; best = i; }
        }
        if (best >= 0)
        {
            var sl = slots[best]; slots.RemoveAt(best);
            float size = Mathf.Min(2.2f, sl.width - 0.4f);
            GraffitiQuad("claude", sl.point + Vector3.up * (0.5f + size * 0.5f + 0.5f), sl.outward, size, size, DR(-5f, 5f), sl.parent);
        }

        // 3. everything else, in the free stretches of wall
        var counts = new Dictionary<string, int>();
        for (int i = slots.Count - 1; i > 0; i--) { int j = drng.Next(i + 1); var t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
        int placed = 0;
        for (int pass = 0; pass < 2; pass++)
            for (int i = 0; i < slots.Count; i++)
            {
                if (pass == 0 ? !DChance(0.6f) : (placed >= 7 || !DChance(0.8f))) continue;
                if (slots[i].parent == null) continue;
                var sl = slots[i];
                for (int tries = 0; tries < 8; tries++)
                {
                    var g = Catalog[DInt(0, Catalog.Length)];
                    counts.TryGetValue(g.id, out int used); if (used >= g.max) continue;
                    float w = Mathf.Min(g.width * DR(0.85f, 1.2f), sl.width - 0.3f);
                    float h = w / g.aspect;
                    if (h > 2.4f) { h = 2.4f; w = h * g.aspect; }
                    if (w < 0.9f) continue;
                    float y = Mathf.Min(Mathf.Max(0.3f + h * 0.5f, DR(0.9f, 1.9f)), 3.0f - h * 0.5f);
                    Vector3 pos = sl.point + sl.dir * (DR(-1f, 1f) * (sl.width - w) * 0.5f) + Vector3.up * y;
                    if (GraffitiQuad(g.id, pos, sl.outward, w, h, DR(-4f, 4f), sl.parent) == null) continue;
                    counts[g.id] = used + 1; placed++;
                    var used_ = slots[i]; used_.parent = null; slots[i] = used_;     // slot taken
                    break;
                }
            }
    }

    void DecorateBuildings()
    {
        foreach (var bi in infos)
        {
            // pools, spatter and trails on every floor
            for (int f = 0; f < bi.floors; f++)
            {
                float fy = f == 0 ? 0.121f : bi.fh + 0.002f;
                int pools = DInt(1, 3);
                for (int k = 0; k < pools; k++)
                {
                    Vector3 p = new Vector3(bi.c.x + DR(-bi.w * 0.33f, bi.w * 0.33f), fy, bi.c.z + DR(-bi.d * 0.3f, bi.d * 0.3f));
                    if (bi.hasStairs && f == 1 && p.x < bi.stairX + bi.steps * bi.run + 0.8f && Mathf.Abs(p.z - bi.stairZ) < 1.4f) continue;   // do not paint the stair hole
                    FloorBlood(p, DR(1.6f, 3.4f), DChance(0.5f));
                    for (int j = 0; j < DInt(1, 4); j++) FloorBlood(p + new Vector3(DR(-2f, 2f), 0f, DR(-2f, 2f)), DR(0.5f, 1.3f), false);
                }
                if (f == 0 && bi.doorT >= 0f)        // something was dragged out through the door
                {
                    Vector3 outN = Vector3.Cross(Vector3.up, bi.dirs[bi.doorSide]);
                    Vector3 door = bi.starts[bi.doorSide] + bi.dirs[bi.doorSide] * bi.doorT;
                    for (int k = 0; k < 4; k++) Smear(door - outN * (3.2f - k * 1.6f) + new Vector3(0f, 0.122f, 0f), outN, DR(1.4f, 2.0f));
                }
                int walls = DInt(3, 6);
                for (int k = 0; k < walls; k++)      // splatter on the inside of the walls
                {
                    int s = DInt(0, 4); float L = bi.lens[s]; float t = DR(1f, L - 1f);
                    if (f == 0 && s == bi.doorSide && bi.doorT >= 0f && Mathf.Abs(t - bi.doorT) < 1.3f) continue;
                    Vector3 outN = Vector3.Cross(Vector3.up, bi.dirs[s]);
                    WallBlood(bi.starts[s] + bi.dirs[s] * t + Vector3.up * (f * bi.fh + DR(0.7f, 2.5f)) - outN * 0.15f, -outN, DR(0.8f, 1.7f), true);
                }
                if (DChance(0.7f))
                {
                    int s = DInt(0, 4); float t = DR(1f, bi.lens[s] - 1f); Vector3 outN = Vector3.Cross(Vector3.up, bi.dirs[s]);
                    Claws(bi.starts[s] + bi.dirs[s] * t + Vector3.up * (f * bi.fh + DR(1.0f, 2.0f)) - outN * 0.15f, -outN, DR(1.0f, 1.5f));
                }
            }

            // outside: hand prints and claw marks around the door, rain stains, scrapes
            if (bi.doorT >= 0f)
            {
                Vector3 dir = bi.dirs[bi.doorSide], outN = Vector3.Cross(Vector3.up, dir);
                Vector3 door = bi.starts[bi.doorSide] + dir * bi.doorT + outN * 0.15f;
                Hand(door + dir * 1.15f + Vector3.up * DR(1.1f, 1.7f), outN);
                Hand(door - dir * 1.15f + Vector3.up * DR(0.8f, 1.5f), outN);
                Claws(door + dir * DR(1.4f, 2.2f) + Vector3.up * 1.4f, outN, DR(1.0f, 1.4f));
                WallBlood(door - dir * DR(1.4f, 2.2f) + Vector3.up * DR(0.8f, 1.8f), outN, DR(0.9f, 1.5f), true);
            }
            for (int s = 0; s < 4; s++)
            {
                Vector3 outN = Vector3.Cross(Vector3.up, bi.dirs[s]);
                int streaks = DInt(1, 4);
                for (int k = 0; k < streaks; k++)
                {
                    float t = DR(0.8f, bi.lens[s] - 0.8f);
                    float top = bi.floors * bi.fh;
                    float hgt = DR(2.2f, 3.4f);
                    Decal(bi.starts[s] + bi.dirs[s] * t + outN * 0.15f + Vector3.up * (top - hgt * 0.5f), outN, Vector3.up, hgt * 0.28f, hgt, ZMaterials.TryGet(ZMaterials.DecalStreak(DInt(0, ZMaterials.StreakVariants))), DR(0.6f, 1f));
                }
                if (DChance(0.5f))
                    Decal(bi.starts[s] + bi.dirs[s] * DR(0.8f, bi.lens[s] - 0.8f) + outN * 0.15f + Vector3.up * DR(0.5f, 2.2f), outN, WallUp(outN, 180f), DR(1.4f, 2.4f), DR(1.4f, 2.4f), ZMaterials.TryGet(ZMaterials.DecalCrack(0)), DR(0.7f, 1f));
            }

            // the staircase: it clearly saw some of the worst of it
            if (bi.hasStairs)
            {
                for (int k = 0; k < 6; k++)
                {
                    int i = DInt(1, bi.steps);
                    Vector3 p = new Vector3(bi.stairX + bi.run * (i + 0.5f), 0.12f + bi.rise * (i + 1) + 0.002f, bi.stairZ + DR(-0.3f, 0.3f));
                    Decal(p, Vector3.up, FlatUp(), DR(0.6f, 1.2f), DR(0.6f, 1.2f), ZMaterials.TryGet(ZMaterials.DecalBlood(DInt(0, ZMaterials.BloodVariants))), DR(0.85f, 1f), 0.3f);
                }
                FloorBlood(new Vector3(bi.stairX - 0.9f, 0.122f, bi.stairZ), DR(1.6f, 2.4f), true);
                Hand(new Vector3(bi.stairX + 1.0f, 1.0f, bi.stairZ - 0.66f), Vector3.back);
            }
        }
    }

    Vector3 RoadPoint()
    {
        Vector3 p;
        for (int tries = 0; tries < 12; tries++)
        {
            p = DChance(0.5f) ? new Vector3(DPick(-15f, 15f) + DR(-2.2f, 2.2f), 0f, DR(-44f, 44f)) : new Vector3(DR(-44f, 44f), 0f, DPick(-15f, 15f) + DR(-2.2f, 2.2f));
            if (Vector3.Distance(p, playerStart) > 7f) return p;
        }
        return new Vector3(14f, 0f, 14f);
    }

    void DecorateGround()
    {
        // big soft stains break up the repeat of the ground texture
        for (int i = 0; i < 46; i++)
            Decal(RoadPoint(), Vector3.up, FlatUp(), DR(4f, 11f), DR(4f, 11f), ZMaterials.TryGet(ZMaterials.DecalBlotch(DInt(0, ZMaterials.BlotchVariants))), DR(0.35f, 0.85f), 0.4f);
        for (int i = 0; i < 12; i++)
        {
            float s = DR(1.6f, 4.2f);
            Decal(RoadPoint() + new Vector3(0f, 0.002f, 0f), Vector3.up, FlatUp(), s * DR(0.9f, 1.4f), s, ZMaterials.TryGet(ZMaterials.DecalPuddle(0)), 1f, 0.4f);
        }
        for (int i = 0; i < 16; i++)
            Decal(RoadPoint(), Vector3.up, FlatUp(), DR(2f, 4.5f), DR(2f, 4.5f), ZMaterials.TryGet(ZMaterials.DecalCrack(0)), DR(0.7f, 1f), 0.4f);
        // blood in the street: pools, spatter and long drag marks
        for (int i = 0; i < 20; i++) FloorBlood(RoadPoint() + new Vector3(0f, 0.002f, 0f), DR(1.4f, 3.4f), DChance(0.3f));
        for (int i = 0; i < 10; i++)
        {
            Vector3 p = RoadPoint(); Vector3 d = DChance(0.5f) ? Vector3.right : Vector3.forward; if (DChance(0.5f)) d = -d;
            for (int k = 0; k < 3; k++) Smear(p + d * (k * 1.7f) + new Vector3(0f, 0.002f, 0f), d, DR(1.6f, 2.2f));
            FloorBlood(p - d * 1.2f + new Vector3(0f, 0.002f, 0f), DR(1.2f, 2.2f), true);
        }
    }
}
