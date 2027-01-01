using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.UI;

/// <summary>
/// Generates the whole night-time street arena at runtime: buildings (doors, windows, stairs, interiors, lamps),
/// street props, cars, barrels, ammo, supply station, perimeter, and bakes the NavMesh.
/// Seeded by level number so every level has its own layout.
/// </summary>
public partial class LevelGenerator : MonoBehaviour
{
    public int level = 1;
    public Vector3 playerStart = new Vector3(0, 0.1f, -44f);
    public List<Transform> spawnPoints = new List<Transform>();
    public List<Vector3> interiorPoints = new List<Vector3>();

    const float Half = 48f;
    System.Random rng; Transform root; int shadowBudget = 8; int buildingIndex;

    struct Hole { public float x0, x1, y0, y1; }

    float R(float a, float b) { return a + (float)rng.NextDouble() * (b - a); }
    bool Chance(float p) { return rng.NextDouble() < p; }
    T Pick<T>(params T[] a) { return a[rng.Next(a.Length)]; }

    public void Generate(bool bakeNav = true)
    {
        rng = new System.Random(1337 + level * 91);
        drng = new System.Random(9100 + level * 53);   // cosmetic randomness only, so the map layout stays exactly what it was
        slots.Clear(); infos.Clear(); explosivePos.Clear();
        root = new GameObject("World").transform;
        Ground(); Perimeter(); SupplyStation();
        float[] g = { -30f, 0f, 30f };
        foreach (float x in g) foreach (float z in g)
        {
            if (x == 0 && z == -30) continue;
            if (x == 0 && z == 0) { Plaza(new Vector3(x, 0, z)); continue; }
            Slab(new Vector3(x, 0.05f, z), new Vector3(25f, 0.1f, 25f), ZMaterials.Sidewalk);
            Building(new Vector3(x + R(-1.5f, 1.5f), 0, z + R(-1.5f, 1.5f)));
        }
        StreetLamps(); Cars(); Barrels(); Clutter(); Pickups();
        Decorate();
        Physics.SyncTransforms();
        if (bakeNav) { BakeNavMesh(); MakeSpawnPoints(); }
    }

    // ------------------------------------------------------------ primitives
    GameObject Box(string name, Vector3 center, Vector3 size, string mat, SurfaceType st, bool collider = true, float uv = 2f, Quaternion? rot = null, Transform parent = null)
    {
        var go = ProceduralMesh.MakeBox(name, parent != null ? parent : root, Vector3.zero, size, ZMaterials.Get(mat), collider, uv, rot);
        go.transform.position = center;
        go.AddComponent<SurfaceInfo>().type = st;
        RTUtil.SetMode(go.GetComponent<Renderer>(), "Static");
        return go;
    }
    GameObject Slab(Vector3 center, Vector3 size, string mat) { return Box("Slab", center, size, mat, SurfaceType.Concrete, true, 3f); }

    GameObject Cylinder(string name, Vector3 center, float dia, float height, string mat, SurfaceType st, bool collider, Transform parent = null)
    {
        var go = ProceduralMesh.MakeMesh(name, parent != null ? parent : root, ProceduralMesh.Cylinder, center, new Vector3(dia, height * 0.5f, dia), ZMaterials.Get(mat));
        go.transform.position = center;
        go.AddComponent<SurfaceInfo>().type = st;
        if (collider) { var c = go.AddComponent<CapsuleCollider>(); c.direction = 1; c.height = 2f; c.radius = 0.5f; }
        RTUtil.SetMode(go.GetComponent<Renderer>(), "Static");
        return go;
    }

    Light Lamp(Vector3 pos, Transform parent, float lumens, float range, Color color, bool flicker, FlickeringLight.FlickerStyle style = FlickeringLight.FlickerStyle.Unstable)
    {
        bool sh = shadowBudget > 0 && lumens > 800f; if (sh) shadowBudget--;
        var l = HDLights.Create("Lamp", LightType.Point, parent, Vector3.zero, color, lumens, range, sh);
        l.transform.position = pos;
        if (flicker) { var f = l.gameObject.AddComponent<FlickeringLight>(); f.lightSource = l; f.style = style; f.flickerSpeed = R(5f, 11f); f.blackoutChance = R(0.01f, 0.05f); }
        return l;
    }

    // ------------------------------------------------------------ ground & boundaries
    void Ground()
    {
        string gm = ZMaterials.TryGet(ZMaterials.Ground) != null ? ZMaterials.Ground : ZMaterials.Asphalt;   // the brown ground texture (Art/Surfaces) once Setup has been re-run
        Box("Ground", new Vector3(0, -0.5f, 0), new Vector3(Half * 2 + 30f, 1f, Half * 2 + 30f), gm, SurfaceType.Dirt, true, 4f);
    }

    void Perimeter()
    {
        float h = 5f, th = 1f, L = Half * 2 + 4f;
        Box("WallS", new Vector3(0, h / 2, -Half - th / 2), new Vector3(L, h, th), ZMaterials.ConcreteDark, SurfaceType.Concrete, true, 3f);
        Box("WallN", new Vector3(0, h / 2, Half + th / 2), new Vector3(L, h, th), ZMaterials.ConcreteDark, SurfaceType.Concrete, true, 3f);
        Box("WallW", new Vector3(-Half - th / 2, h / 2, 0), new Vector3(th, h, L), ZMaterials.ConcreteDark, SurfaceType.Concrete, true, 3f);
        Box("WallE", new Vector3(Half + th / 2, h / 2, 0), new Vector3(th, h, L), ZMaterials.ConcreteDark, SurfaceType.Concrete, true, 3f);
        // floodlights on the perimeter
        Vector3[] fl = { new Vector3(-30, 5.2f, -47), new Vector3(30, 5.2f, -47), new Vector3(-47, 5.2f, 0), new Vector3(47, 5.2f, 0), new Vector3(0, 5.2f, 47), new Vector3(-30, 5.2f, 47), new Vector3(30, 5.2f, 47) };
        foreach (var p in fl)
        {
            Box("FloodHousing", p, new Vector3(0.8f, 0.4f, 0.5f), ZMaterials.Metal, SurfaceType.Metal, false, 1f);
            var l = HDLights.Create("Flood", LightType.Spot, root, Vector3.zero, new Color(0.8f, 0.9f, 1f), 9000f, 40f, false, 110f);
            l.transform.position = p + Vector3.down * 0.3f; l.transform.rotation = Quaternion.LookRotation(new Vector3(-p.x, -6f, -p.z).normalized);
            if (Chance(0.5f)) { var f = l.gameObject.AddComponent<FlickeringLight>(); f.lightSource = l; f.style = FlickeringLight.FlickerStyle.Dying; f.blackoutChance = 0.04f; }
        }
    }

    // ------------------------------------------------------------ supply station (player start courtyard)
    void SupplyStation()
    {
        Slab(new Vector3(0, 0.05f, -30), new Vector3(25f, 0.1f, 25f), ZMaterials.Sidewalk);
        Box("StationWall", new Vector3(0, 1.6f, -36f), new Vector3(14f, 3.2f, 0.5f), ZMaterials.Concrete, SurfaceType.Concrete, true, 2.5f);
        Box("StationRoof", new Vector3(0, 3.35f, -36.8f), new Vector3(14.6f, 0.2f, 2.2f), ZMaterials.Roof, SurfaceType.Metal, true, 2.5f);
        Box("StationWingL", new Vector3(-7f, 1.6f, -37.2f), new Vector3(0.4f, 3.2f, 2.4f), ZMaterials.Concrete, SurfaceType.Concrete, true, 2.5f);
        Box("StationWingR", new Vector3(7f, 1.6f, -37.2f), new Vector3(0.4f, 3.2f, 2.4f), ZMaterials.Concrete, SurfaceType.Concrete, true, 2.5f);
        Sign(new Vector3(-5.1f, 1.7f, -35.7f), "PISTOL", WeaponManager.WeaponType.Pistol, 1000, 250);
        Sign(new Vector3(-1.7f, 1.7f, -35.7f), "ASSAULT RIFLE", WeaponManager.WeaponType.AR, 2500, 400);
        Sign(new Vector3(1.7f, 1.7f, -35.7f), "BODY ARMOR +50", WeaponManager.WeaponType.Pistol, 1500, 0, StorePurchaseWall.Kind.BodyArmor);
        Sign(new Vector3(5.1f, 1.7f, -35.7f), "HEALTH REFILL", WeaponManager.WeaponType.Pistol, 250, 0, StorePurchaseWall.Kind.HealthRefill);
        var l = Lamp(new Vector3(0, 3.0f, -37f), root, 3500f, 12f, new Color(0.7f, 1f, 0.75f), false);
        var l2 = Lamp(new Vector3(0, 3.0f, -33.5f), root, 1800f, 10f, new Color(1f, 0.85f, 0.6f), true, FlickeringLight.FlickerStyle.Subtle);
        // a few supply crates in the courtyard
        Crate(new Vector3(-9f, 0, -34f), 1.1f); Crate(new Vector3(-9.1f, 0, -32.8f), 0.8f); Crate(new Vector3(9.5f, 0, -33f), 1.0f);
        Barrier(new Vector3(-6f, 0, -26f), 0f); Barrier(new Vector3(6f, 0, -26f), 0f); Barrier(new Vector3(0, 0, -24f), 90f);
    }

    void Sign(Vector3 pos, string label, WeaponManager.WeaponType wt, int cost, int refill, StorePurchaseWall.Kind? extra = null)
    {
        var plate = Box("Sign_" + label, pos, new Vector3(2.6f, 1.5f, 0.12f), ZMaterials.Sign, SurfaceType.Metal, true, 1f);
        if (extra.HasValue) { var sw = plate.AddComponent<StorePurchaseWall>(); sw.kind = extra.Value; sw.cost = cost; }   // body armor / health refill
        else { var wall = plate.AddComponent<WeaponPurchaseWall>(); wall.weaponToBuy = wt; wall.purchaseCost = cost; wall.ammoRefillCost = refill; }
        var cgo = new GameObject("SignText"); cgo.transform.SetParent(plate.transform, false);
        cgo.transform.localPosition = new Vector3(0, 0, -0.07f); cgo.transform.localScale = Vector3.one * 0.005f;
        var c = cgo.AddComponent<Canvas>(); c.renderMode = RenderMode.WorldSpace; c.GetComponent<RectTransform>().sizeDelta = new Vector2(480, 280);
        var t1 = UIFactory.Txt(cgo.transform, "Name", label, 56, TextAnchor.MiddleCenter, new Color(0.9f, 0.9f, 0.85f)); UIFactory.Place(t1.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, 55), new Vector2(480, 90)); t1.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        var t2 = UIFactory.Txt(cgo.transform, "Cost", "$" + cost + "   [E]", 48, TextAnchor.MiddleCenter, new Color(0.75f, 0.1f, 0.1f)); UIFactory.Place(t2.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0, -40), new Vector2(480, 80)); t2.rectTransform.pivot = new Vector2(0.5f, 0.5f);
        Box("SignLed", pos + new Vector3(1.1f, 0.62f, -0.07f), new Vector3(0.08f, 0.08f, 0.03f), ZMaterials.LedGreen, SurfaceType.Metal, false, 1f);
    }

    // ------------------------------------------------------------ buildings
    void Wall(Transform parent, Vector3 start, Vector3 dir, float length, float yBase, float height, float thick, List<Hole> holes, string mat)
    {
        holes.Sort((a, b) => a.x0.CompareTo(b.x0));
        float cur = 0f;
        foreach (var h in holes)
        {
            if (h.x0 > cur) Piece(parent, start, dir, cur, h.x0, yBase, 0f, height, thick, mat);
            if (h.y0 > 0.01f) Piece(parent, start, dir, h.x0, h.x1, yBase, 0f, h.y0, thick, mat);
            if (h.y1 < height - 0.01f) Piece(parent, start, dir, h.x0, h.x1, yBase, h.y1, height, thick, mat);
            cur = h.x1;
        }
        if (cur < length) Piece(parent, start, dir, cur, length, yBase, 0f, height, thick, mat);
    }
    void Piece(Transform parent, Vector3 start, Vector3 dir, float a, float b, float yBase, float y0, float y1, float thick, string mat)
    {
        Vector3 c = start + dir * ((a + b) * 0.5f) + Vector3.up * (yBase + (y0 + y1) * 0.5f);
        Box("Wall", c, new Vector3(thick, y1 - y0, b - a), mat, SurfaceType.Concrete, true, 2.5f, Quaternion.LookRotation(dir), parent);
    }

    void Building(Vector3 c)
    {
        buildingIndex++;
        float w = R(12f, 17f), d = R(10f, 14f), fh = 3.3f, th = 0.3f;
        int floors = Chance(0.45f) ? 2 : 1;
        string wallMat = Pick(ZMaterials.Brick, ZMaterials.Brick, ZMaterials.Concrete, ZMaterials.Plaster);
        var b = new GameObject("Building" + buildingIndex).transform; b.SetParent(root, false);
        float x0 = c.x - w / 2, x1 = c.x + w / 2, z0 = c.z - d / 2, z1 = c.z + d / 2;

        Box("Foundation", new Vector3(c.x, 0.06f, c.z), new Vector3(w, 0.12f, d), ZMaterials.Concrete, SurfaceType.Concrete, true, 2f, null, b);
        Vector3[] starts = { new Vector3(x0, 0, z0), new Vector3(x1, 0, z0), new Vector3(x1, 0, z1), new Vector3(x0, 0, z1) };
        Vector3[] dirs = { Vector3.right, Vector3.forward, Vector3.left, Vector3.back };
        float[] lens = { w, d, w, d };
        int doorSide = rng.Next(4);
        var info = new BuildingInfo { tr = b, c = c, w = w, d = d, floors = floors, fh = fh, starts = starts, dirs = dirs, lens = lens, doorSide = doorSide, doorT = -1f };

        for (int f = 0; f < floors; f++)
            for (int s = 0; s < 4; s++)
            {
                var holes = new List<Hole>();
                float L = lens[s];
                if (f == 0 && s == doorSide) { float dc = R(L * 0.3f, L * 0.7f); holes.Add(new Hole { x0 = dc - 0.85f, x1 = dc + 0.85f, y0 = 0f, y1 = 2.4f }); info.doorT = dc; }
                int wins = rng.Next(1, 3); float last = 0.8f;
                for (int k = 0; k < wins; k++)
                {
                    float wc = R(last + 1.2f, L - 1.2f); if (wc > L - 1.2f) break;
                    bool clash = false; foreach (var h in holes) if (wc + 1f > h.x0 - 1f && wc - 1f < h.x1 + 1f) clash = true;
                    if (clash) continue;
                    holes.Add(new Hole { x0 = wc - 0.75f, x1 = wc + 0.75f, y0 = 1.0f, y1 = 2.25f });
                    Vector3 winC = starts[s] + dirs[s] * wc + Vector3.up * (f * fh + 1.625f), winOut = Vector3.Cross(Vector3.up, dirs[s]);
                    bool boarded = Chance(0.55f);
                    WindowFrame(winC, dirs[s], winOut, 1.5f, 1.25f, b, boarded);
                    if (boarded) Barricade(winC, dirs[s], winOut, 1.5f, 1.25f, b);
                    last = wc + 1.8f;
                }
                holes.Sort((ha, hb) => ha.x0.CompareTo(hb.x0));
                AddSlots(info, f, s, L, holes);
                Wall(b, starts[s], dirs[s], L, f * fh, fh, th, holes, wallMat);
                if (f == 0 && s == doorSide && info.doorT >= 0f) DoorDetail(starts[s] + dirs[s] * info.doorT, dirs[s], Vector3.Cross(Vector3.up, dirs[s]), b);
            }
        FacadeDetail(b, starts, dirs, lens, floors, fh, c);

        // upper slab with stair hole, roof
        float stairX = x0 + 0.6f, stairZ = z0 + 1.65f; const int steps = 16; float run = 0.28f, rise = (fh - 0.12f) / steps;
        if (floors == 2)
        {
            float hx0 = stairX - 0.1f, hx1 = stairX + steps * run + 0.1f, hz0 = stairZ - 0.7f, hz1 = stairZ + 0.7f;
            SlabRect(b, x0, hx0, z0, z1, fh); SlabRect(b, hx1, x1, z0, z1, fh);
            SlabRect(b, hx0, hx1, z0, hz0, fh); SlabRect(b, hx0, hx1, hz1, z1, fh);
            for (int i = 0; i < steps; i++)
            {
                float hgt = rise * (i + 1);
                Box("Step", new Vector3(stairX + run * (i + 0.5f), 0.12f + hgt / 2, stairZ), new Vector3(run, hgt, 1.2f), ZMaterials.Concrete, SurfaceType.Concrete, true, 1f, null, b);
            }
            StairDetail(b, stairX, stairZ, steps, run, rise);
            info.hasStairs = true; info.stairX = stairX; info.stairZ = stairZ; info.steps = steps; info.run = run; info.rise = rise;
        }
        Box("Roof", new Vector3(c.x, floors * fh + 0.15f, c.z), new Vector3(w + 0.6f, 0.3f, d + 0.6f), ZMaterials.Roof, SurfaceType.Concrete, true, 3f, null, b);
        RoofDetail(b, c, w, d, floors, fh);

        // interior partition with a doorway
        { var holes = new List<Hole>(); float dc = R(2f, w - 2f); holes.Add(new Hole { x0 = dc - 0.65f, x1 = dc + 0.65f, y0 = 0, y1 = 2.3f });
          Wall(b, new Vector3(x0, 0, c.z + R(-0.5f, 1f)), Vector3.right, w, 0f, fh, 0.2f, holes, ZMaterials.Plaster); }

        // lights & props
        for (int f = 0; f < floors; f++)
            for (int k = 0; k < 2; k++)
            {
                Vector3 p = new Vector3(c.x + (k == 0 ? -1 : 1) * w * 0.22f, f * fh + fh - 0.2f, c.z + R(-3f, 3f));
                Box("Bulb", p + Vector3.up * 0.1f, new Vector3(0.3f, 0.06f, 0.3f), ZMaterials.BulbWarm, SurfaceType.Metal, false, 1f, null, b);
                Lamp(p - Vector3.up * 0.15f, b, R(900f, 1500f), 13f, new Color(1f, R(0.75f, 0.9f), R(0.5f, 0.7f)), Chance(0.55f));
            }
        int props = rng.Next(5, 9);
        for (int i = 0; i < props; i++)
        {
            int f = floors == 2 ? rng.Next(2) : 0;
            float px = R(x0 + 1.2f, x1 - 1.2f), pz = R(z0 + 1.2f, z1 - 1.2f);
            if (floors == 2 && px < stairX + steps * run + 1f && pz < stairZ + 1.5f && pz > stairZ - 1.5f) continue; // keep the stairs clear
            if (Mathf.Abs(pz - (c.z)) < 1f) continue;                                                                // keep the partition doorway clear
            Vector3 pos = new Vector3(px, f == 0 ? 0.12f : fh, pz);
            switch (rng.Next(5))
            {
                case 0: Crate(pos, R(0.7f, 1.2f), b); break;
                case 1: Box("Table", pos + Vector3.up * 0.4f, new Vector3(1.6f, 0.8f, 0.9f), ZMaterials.Wood, SurfaceType.Wood, true, 1f, Quaternion.Euler(0, R(0, 180), 0), b); break;
                case 2: Box("Shelf", pos + Vector3.up * 1f, new Vector3(1.3f, 2f, 0.4f), ZMaterials.Metal, SurfaceType.Metal, true, 1f, Quaternion.Euler(0, Pick(0, 90), 0), b); break;
                case 3: Box("Couch", pos + Vector3.up * 0.4f, new Vector3(2f, 0.8f, 0.9f), ZMaterials.Cloth, SurfaceType.Wood, true, 1f, Quaternion.Euler(0, R(0, 360), 0), b); break;
                default: Barrel(pos, Chance(0.3f), b); break;
            }
        }
        interiorPoints.Add(new Vector3(c.x, 1f, c.z));
        infos.Add(info);
        if (Chance(0.8f)) PickupAt(new Vector3(R(x0 + 1.5f, x1 - 1.5f), 0.12f, R(z0 + 1.5f, z1 - 1.5f)));
    }

    void SlabRect(Transform parent, float xa, float xb, float za, float zb, float topY)
    {
        if (xb - xa < 0.05f || zb - za < 0.05f) return;
        Box("UpperSlab", new Vector3((xa + xb) / 2, topY - 0.15f, (za + zb) / 2), new Vector3(xb - xa, 0.3f, zb - za), ZMaterials.Concrete, SurfaceType.Concrete, true, 2f, null, parent);
    }

    // ------------------------------------------------------------ props
    void Crate(Vector3 pos, float s, Transform parent = null)
    {
        Box("Crate", pos + Vector3.up * (s / 2), Vector3.one * s, ZMaterials.Crate, SurfaceType.Wood, true, 1f, Quaternion.Euler(0, R(0, 90), 0), parent);
    }

    // explosive barrels blow up in a 7 m radius: no two are ever closer than 9 m, so one shot can not set off a whole chain
    readonly List<Vector3> explosivePos = new List<Vector3>();
    bool TooCloseToExplosive(Vector3 p) { foreach (var q in explosivePos) if (Vector2.Distance(new Vector2(p.x, p.z), new Vector2(q.x, q.z)) < 9f) return true; return false; }
    /// <summary>true when nothing solid is within r of this spot (so props never overlap anything). Needs Physics.SyncTransforms() first.</summary>
    bool SpotFree(Vector3 p, float r) { return !Physics.CheckSphere(new Vector3(p.x, 0.2f + r, p.z), r, ~0, QueryTriggerInteraction.Ignore); }

    void Barrel(Vector3 pos, bool explosive, Transform parent = null)
    {
        if (explosive && TooCloseToExplosive(pos)) explosive = false;
        if (explosive) explosivePos.Add(pos);
        var go = Cylinder(explosive ? "BarrelExplosive" : "Barrel", pos + Vector3.up * 0.45f, 0.6f, 0.9f, explosive ? ZMaterials.BarrelRed : ZMaterials.BarrelGray, SurfaceType.Metal, true, parent);
        if (explosive) go.AddComponent<ExplosiveBarrel>();
    }

    void Barrier(Vector3 pos, float yaw) { Box("Barrier", pos + Vector3.up * 0.4f, new Vector3(2.6f, 0.8f, 0.55f), ZMaterials.Concrete, SurfaceType.Concrete, true, 1.5f, Quaternion.Euler(0, yaw, 0)); }

    void Plaza(Vector3 c)
    {
        Slab(new Vector3(c.x, 0.05f, c.z), new Vector3(25f, 0.1f, 25f), ZMaterials.Sidewalk);
        // open-ended rusty cargo container: walk straight through it
        var box = new GameObject("CargoContainer").transform; box.SetParent(root, false); box.position = c; box.rotation = Quaternion.Euler(0, R(-20, 20), 0);
        void P(float x, float y, float z, float w, float h, float d, bool rust = true, bool solid = false) =>
            Box("Container", c + box.rotation * new Vector3(x, y, z), new Vector3(w, h, d), rust ? ZMaterials.Rust : ZMaterials.Metal, SurfaceType.Metal, solid, 2f, box.rotation, box);
        foreach (float s in new[] { -1f, 1f })
        {
            P(s * 1.64f, 1.4f, 0, 0.12f, 2.6f, 10.5f, true, true);
            for (float z = -4.9f; z <= 4.91f; z += 0.44f) { P(s * 1.73f, 1.4f, z, 0.07f, 2.4f, 0.2f); P(s * 1.55f, 1.4f, z, 0.07f, 2.4f, 0.2f); }
            foreach (float y in new[] { 0.18f, 2.66f }) P(s * 1.67f, y, 0, 0.16f, 0.16f, 10.6f, false);
            foreach (float e in new[] { -1f, 1f })
            {
                P(s * 1.66f, 1.4f, e * 5.25f, 0.2f, 2.7f, 0.2f, false, true);
                P(s * 1.82f, 1.38f, e * 4.4f, 0.08f, 2.5f, 1.55f, true, true);
                foreach (float dz in new[] { -0.4f, 0.05f, 0.45f }) P(s * 1.89f, 1.38f, e * 4.4f + dz, 0.05f, 2.55f, 0.05f, false);
            }
        }
        P(0, 2.74f, 0, 3.4f, 0.1f, 10.5f);
        for (float z = -4.8f; z <= 4.81f; z += 0.6f) P(0, 2.82f, z, 3.2f, 0.06f, 0.25f);
        foreach (float e in new[] { -1f, 1f }) P(0, 2.66f, e * 5.25f, 3.5f, 0.2f, 0.2f, false);
        foreach (var k in new[] { new Vector3(-1.15f, 0.8f, -2.6f), new Vector3(1.15f, 0.8f, 2.2f) }) Crate(c + box.rotation * new Vector3(k.x, 0, k.z), k.y, box);

        for (int i = 0; i < 3; i++) { float a = i * 120f * Mathf.Deg2Rad + 0.6f; Barrel(c + new Vector3(Mathf.Cos(a) * 9.8f, 0, Mathf.Sin(a) * 9.8f), true); }   // 3 barrels, 17 m apart
        for (int i = 0; i < 4; i++) Crate(c + new Vector3(R(-9, 9), 0, R(-9, 9)), R(0.8f, 1.3f));
        // (the light that used to hang in mid-air above the bus is gone: every light in the street is on a lamp post, a car or a building)
    }

    void StreetLamps()
    {
        var pts = new List<Vector3>();
        foreach (float z in new[] { -36f, -18f, 0f, 18f, 36f }) { pts.Add(new Vector3(-13.5f, 0, z)); pts.Add(new Vector3(13.5f, 0, z)); }
        pts.Add(new Vector3(-44, 0, -44)); pts.Add(new Vector3(44, 0, -44)); pts.Add(new Vector3(-44, 0, 44)); pts.Add(new Vector3(44, 0, 44));
        foreach (var p in pts)
        {
            Cylinder("Pole", p + Vector3.up * 3.5f, 0.18f, 7f, ZMaterials.Metal, SurfaceType.Metal, true);
            float dir = p.x > 0 ? -1f : 1f;
            Box("Arm", p + new Vector3(dir * 0.7f, 6.9f, 0), new Vector3(1.5f, 0.1f, 0.1f), ZMaterials.Metal, SurfaceType.Metal, false, 1f);
            Box("Head", p + new Vector3(dir * 1.35f, 6.8f, 0), new Vector3(0.6f, 0.12f, 0.3f), ZMaterials.BulbWarm, SurfaceType.Metal, false, 1f);
            var l = HDLights.Create("StreetLamp", LightType.Spot, root, Vector3.zero, new Color(1f, 0.82f, 0.55f), R(3500f, 5000f), 22f, shadowBudget-- > 0, 105f);
            l.transform.position = p + new Vector3(dir * 1.35f, 6.7f, 0); l.transform.rotation = Quaternion.Euler(90, 0, 0);
            if (Chance(0.4f)) { var f = l.gameObject.AddComponent<FlickeringLight>(); f.lightSource = l; f.style = Pick(FlickeringLight.FlickerStyle.Unstable, FlickeringLight.FlickerStyle.Dying); f.blackoutChance = 0.04f; }
            else if (Chance(0.15f)) l.enabled = false;
        }
    }

    void Cars()
    {
        int n = 8 + level;
        for (int i = 0; i < n; i++)
        {
            Vector3 pos; float yaw;
            if (Chance(0.5f)) { pos = new Vector3(Pick(-15f, 15f) + R(-1.5f, 1.5f), 0, R(-42f, 42f)); yaw = 90f + R(-12, 12); }
            else { pos = new Vector3(R(-42f, 42f), 0, Pick(-15f, 15f) + R(-1.5f, 1.5f)); yaw = R(-12, 12) + (Chance(0.5f) ? 0 : 180); }
            if (Vector3.Distance(pos, playerStart) < 9f || (Mathf.Abs(pos.x) < 14f && pos.z < -22f && pos.z > -40f)) continue;
            Car(pos, yaw);
        }
    }

    void Car(Vector3 p, float yaw)
    {
        var car = new GameObject("Car").transform; car.SetParent(root, false); car.position = p; car.rotation = Quaternion.Euler(0, yaw, 0);
        string paint = Pick(ZMaterials.CarPaint, ZMaterials.Rust, ZMaterials.CarPaint);
        var q = car.rotation;
        Box("Body", p + q * new Vector3(0, 0.65f, 0), new Vector3(1.8f, 0.8f, 4.3f), paint, SurfaceType.Metal, true, 2f, q, car);
        Box("Cabin", p + q * new Vector3(0, 1.3f, -0.2f), new Vector3(1.65f, 0.6f, 2.2f), paint, SurfaceType.Metal, true, 2f, q, car);
        foreach (float zz in new[] { -1.4f, 1.4f }) foreach (float xx in new[] { -0.9f, 0.9f })
        {
            var w = Cylinder("Wheel", p + q * new Vector3(xx, 0.33f, zz), 0.66f, 0.25f, ZMaterials.Rubber, SurfaceType.Concrete, false, car);
            w.transform.rotation = q * Quaternion.Euler(0, 0, 90);
        }
        if (Chance(0.25f)) Lamp(p + q * new Vector3(0, 0.6f, 2.2f), car, 900f, 8f, new Color(1f, 0.2f, 0.1f), true, FlickeringLight.FlickerStyle.Strobe);
    }

    void Barrels()
    {
        int n = 5 + level;
        Physics.SyncTransforms();
        for (int i = 0; i < n * 3; i++)
        {
            if (explosivePos.Count >= n) break;
            Vector3 p = new Vector3(Pick(-15f, 15f) + R(-2.5f, 2.5f), 0, R(-42f, 42f)); if (Chance(0.5f)) p = new Vector3(R(-42f, 42f), 0, Pick(-15f, 15f) + R(-2.5f, 2.5f));
            if (Vector3.Distance(p, playerStart) < 8f || TooCloseToExplosive(p) || !SpotFree(p, 0.8f)) continue;
            Barrel(p, true);
        }
    }

    void Clutter()
    {
        Physics.SyncTransforms();
        for (int i = 0; i < 14; i++)
        {
            Vector3 p = new Vector3(R(-44f, 44f), 0, R(-44f, 44f));
            if (Vector3.Distance(p, playerStart) < 8f || !SpotFree(p, 1.0f)) continue;
            if (Mathf.Abs(Mathf.Repeat(p.x + 30f, 30f) - 15f) > 6f && Mathf.Abs(Mathf.Repeat(p.z + 30f, 30f) - 15f) > 6f) continue; // only on roads
            if (Chance(0.5f)) Barrier(p, R(0, 180)); else Crate(p, R(0.7f, 1.2f));
        }
    }

    void Pickups()
    {
        PickupAt(new Vector3(-8f, 0.1f, -41f), AmmoPickup.PickupType.PistolAmmo);
        PickupAt(new Vector3(8f, 0.1f, -41f), AmmoPickup.PickupType.Grenade);
        for (int i = 0; i < 5 + level; i++)
        {
            Vector3 p = new Vector3(Pick(-15f, 15f) + R(-2f, 2f), 0.1f, R(-40f, 40f)); if (Chance(0.5f)) p = new Vector3(R(-40f, 40f), 0.1f, Pick(-15f, 15f) + R(-2f, 2f));
            PickupAt(p);
        }
    }

    void PickupAt(Vector3 pos, AmmoPickup.PickupType? forced = null)
    {
        var type = forced ?? Pick(AmmoPickup.PickupType.PistolAmmo, AmmoPickup.PickupType.ARAmmo, AmmoPickup.PickupType.ARAmmo, AmmoPickup.PickupType.Grenade);
        var go = Box("Pickup_" + type, pos + Vector3.up * 0.12f, type == AmmoPickup.PickupType.Grenade ? new Vector3(0.3f, 0.2f, 0.3f) : new Vector3(0.4f, 0.24f, 0.24f), type == AmmoPickup.PickupType.Grenade ? ZMaterials.GrenadeBody : ZMaterials.AmmoOlive, SurfaceType.Metal, true, 0.5f);
        var strip = Box("Strip", pos + Vector3.up * 0.12f, new Vector3(0.1f, 0.25f, 0.25f), ZMaterials.AmmoGreen, SurfaceType.Metal, false, 0.5f, null, go.transform);
        strip.transform.localPosition = Vector3.zero; strip.transform.localScale = Vector3.one;
        var pk = go.AddComponent<AmmoPickup>(); pk.type = type; pk.refillAmount = type == AmmoPickup.PickupType.PistolAmmo ? 24 : type == AmmoPickup.PickupType.ARAmmo ? 60 : 2;
        var l = HDLights.Create("PickupGlow", LightType.Point, go.transform, Vector3.up * 0.3f, new Color(0.4f, 1f, 0.5f), 60f, 2.5f, false); l.transform.localPosition = Vector3.up * 0.3f;
    }

    // ------------------------------------------------------------ navmesh & spawns
    void BakeNavMesh()
    {
        // Reflection keeps the project compiling even before the AI Navigation package is installed.
        var type = System.Type.GetType("Unity.AI.Navigation.NavMeshSurface, Unity.AI.Navigation");
        if (type == null) { Debug.LogError("[Zombified] AI Navigation package missing. Use menu Zombified > 0 - Install Required Packages."); return; }
        var go = new GameObject("NavMesh"); go.transform.SetParent(root, false);
        var surf = go.AddComponent(type);
        type.GetProperty("collectObjects").SetValue(surf, System.Enum.Parse(type.GetProperty("collectObjects").PropertyType, "All"));
        type.GetProperty("useGeometry").SetValue(surf, System.Enum.Parse(type.GetProperty("useGeometry").PropertyType, "PhysicsColliders"));
        type.GetProperty("layerMask").SetValue(surf, (LayerMask)(~0));
        type.GetMethod("BuildNavMesh", System.Type.EmptyTypes).Invoke(surf, null);
    }

    void MakeSpawnPoints()
    {
        var holder = new GameObject("SpawnPoints").transform; holder.SetParent(root, false);
        Vector3[] raw = { new Vector3(-44, 0, -20), new Vector3(44, 0, -20), new Vector3(-44, 0, 0), new Vector3(44, 0, 0), new Vector3(-44, 0, 22), new Vector3(44, 0, 22),
            new Vector3(-22, 0, 44), new Vector3(22, 0, 44), new Vector3(0, 0, 44), new Vector3(-15, 0, 44), new Vector3(15, 0, 44), new Vector3(-15, 0, 20), new Vector3(15, 0, -10) };
        foreach (var p in raw)
            if (NavMesh.SamplePosition(p, out NavMeshHit hit, 4f, NavMesh.AllAreas) && hit.position.y < 0.5f)
            { var t = new GameObject("Spawn").transform; t.SetParent(holder, false); t.position = hit.position; spawnPoints.Add(t); }
        if (spawnPoints.Count == 0) Debug.LogWarning("[Zombified] No valid zombie spawn points on the NavMesh. Is the AI Navigation package installed?");
    }
}
