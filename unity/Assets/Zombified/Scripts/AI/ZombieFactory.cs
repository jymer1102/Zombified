using UnityEngine;
using UnityEngine.AI;

/// <summary>
/// Builds the zombie from primitives so the project needs no art files. To use a real model,
/// replace the meshes under "Model" (keep the pivot hierarchy and the hitbox colliders).
/// </summary>
public static class ZombieFactory
{
    static Transform Pivot(string name, Transform parent, Vector3 pos)
    {
        var go = new GameObject(name); go.transform.SetParent(parent, false); go.transform.localPosition = pos; return go.transform;
    }
    static Renderer Mesh(Transform pivot, Mesh mesh, Vector3 center, Vector3 scale, Material mat)
    {
        var go = ProceduralMesh.MakeMesh("Mesh", pivot, mesh, center, scale, mat);
        RTUtil.SetMode(go.GetComponent<Renderer>(), "DynamicTransform");
        return go.GetComponent<Renderer>();
    }
    static Renderer Box(Transform pivot, Vector3 center, Vector3 size, Material mat)
    {
        var go = ProceduralMesh.MakeBox("Mesh", pivot, center, size, mat, false, 0.6f);
        RTUtil.SetMode(go.GetComponent<Renderer>(), "DynamicTransform");
        return go.GetComponent<Renderer>();
    }
    static Renderer Limb(Transform pivot, float length, float radius, Material mat)
    {
        return Mesh(pivot, ProceduralMesh.Capsule, new Vector3(0, -length * 0.5f, 0), new Vector3(radius * 2f, length * 0.5f, radius * 2f), mat);
    }
    static void LimbCollider(Transform pivot, float length, float radius, ZombieHealth owner, BodyZone zone)
    {
        var c = pivot.gameObject.AddComponent<CapsuleCollider>(); c.direction = 1; c.radius = radius * 1.15f; c.height = length; c.center = new Vector3(0, -length * 0.5f, 0);
        Tag(pivot, owner, zone);
    }
    static void Tag(Transform t, ZombieHealth owner, BodyZone zone) { var hb = t.gameObject.AddComponent<ZombieHitbox>(); hb.owner = owner; hb.zone = zone; }

    public static GameObject CreateTemplate()
    {
        var root = new GameObject("Zombie");
        root.SetActive(false);
        int zl = LayerUtil.Zombie; if (zl != 0) root.layer = zl;

        var agent = root.AddComponent<NavMeshAgent>(); agent.enabled = false;
        var rb = root.AddComponent<Rigidbody>(); rb.isKinematic = true;
        var health = root.AddComponent<ZombieHealth>();
        root.AddComponent<ZombieAI>();
        var body = root.AddComponent<ZombieBody>();

        var skin = ZMaterials.Get(ZMaterials.SkinRot); var cloth = ZMaterials.Get(ZMaterials.Cloth); var pants = ZMaterials.Get(ZMaterials.Pants);
        var skins = new System.Collections.Generic.List<Renderer>();

        var model = Pivot("Model", root.transform, Vector3.zero);
        var pelvis = Pivot("Pelvis", model, new Vector3(0, 1.0f, 0));
        Box(pelvis, Vector3.zero, new Vector3(0.34f, 0.22f, 0.2f), pants);
        var pc = pelvis.gameObject.AddComponent<BoxCollider>(); pc.size = new Vector3(0.34f, 0.24f, 0.22f); Tag(pelvis, health, BodyZone.Torso);

        var torso = Pivot("Torso", pelvis, new Vector3(0, 0.1f, 0));
        Box(torso, new Vector3(0, 0.29f, 0), new Vector3(0.42f, 0.58f, 0.24f), cloth);
        var tc = torso.gameObject.AddComponent<BoxCollider>(); tc.center = new Vector3(0, 0.29f, 0); tc.size = new Vector3(0.44f, 0.6f, 0.26f); Tag(torso, health, BodyZone.Torso);

        var head = Pivot("Head", torso, new Vector3(0, 0.62f, 0));
        skins.Add(Mesh(head, ProceduralMesh.Sphere, new Vector3(0, 0.12f, 0), new Vector3(0.2f, 0.25f, 0.23f), skin));
        Box(head, new Vector3(0, 0.0f, 0.02f), new Vector3(0.07f, 0.1f, 0.07f), skin); // neck
        var hc = head.gameObject.AddComponent<SphereCollider>(); hc.center = new Vector3(0, 0.12f, 0); hc.radius = 0.135f; Tag(head, health, BodyZone.Head);
        var eyes = new GameObject("Eyes"); eyes.transform.SetParent(head, false);
        for (int s = -1; s <= 1; s += 2)
        {
            var e = ProceduralMesh.MakeMesh("Eye", eyes.transform, ProceduralMesh.Sphere, new Vector3(0.05f * s, 0.15f, 0.095f), Vector3.one * 0.035f, ZMaterials.Get(ZMaterials.EyeGlow));
            e.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            RTUtil.SetMode(e.GetComponent<Renderer>(), "DynamicTransform");
        }
        var jaw = ProceduralMesh.MakeBox("Jaw", head, new Vector3(0, 0.03f, 0.05f), new Vector3(0.1f, 0.03f, 0.1f), ZMaterials.Get(ZMaterials.Flesh), false, 0.3f);

        Transform[] upperArm = new Transform[2], foreArm = new Transform[2];
        for (int i = 0; i < 2; i++)
        {
            float sgn = i == 0 ? -1f : 1f;
            upperArm[i] = Pivot(i == 0 ? "UpperArmL" : "UpperArmR", torso, new Vector3(0.27f * sgn, 0.52f, 0));
            Limb(upperArm[i], 0.3f, 0.055f, cloth); LimbCollider(upperArm[i], 0.3f, 0.055f, health, BodyZone.Arm);
            foreArm[i] = Pivot(i == 0 ? "ForeArmL" : "ForeArmR", upperArm[i], new Vector3(0, -0.3f, 0));
            skins.Add(Limb(foreArm[i], 0.28f, 0.045f, skin)); LimbCollider(foreArm[i], 0.28f, 0.045f, health, BodyZone.Arm);
            skins.Add(Mesh(foreArm[i], ProceduralMesh.Sphere, new Vector3(0, -0.3f, 0), new Vector3(0.07f, 0.09f, 0.05f), skin)); // hand
        }
        Transform[] thigh = new Transform[2], shin = new Transform[2];
        for (int i = 0; i < 2; i++)
        {
            float sgn = i == 0 ? -1f : 1f;
            thigh[i] = Pivot(i == 0 ? "ThighL" : "ThighR", pelvis, new Vector3(0.1f * sgn, -0.08f, 0));
            Limb(thigh[i], 0.45f, 0.075f, pants); LimbCollider(thigh[i], 0.45f, 0.075f, health, BodyZone.Leg);
            shin[i] = Pivot(i == 0 ? "ShinL" : "ShinR", thigh[i], new Vector3(0, -0.45f, 0));
            Limb(shin[i], 0.45f, 0.06f, pants); LimbCollider(shin[i], 0.45f, 0.06f, health, BodyZone.Leg);
            Box(shin[i], new Vector3(0, -0.46f, 0.05f), new Vector3(0.1f, 0.06f, 0.26f), ZMaterials.Get(ZMaterials.Rubber));
        }

        // the CRAWLER has eight limbs: the usual two arms and two legs plus these four extra ones on the ribcage (hidden for every other zombie, see ZombieBody)
        var extraRoot = Pivot("CrawlerLimbs", torso, Vector3.zero);
        Transform[] extraUp = new Transform[4], extraLow = new Transform[4]; int li = 0;
        for (int row = 0; row < 2; row++) for (int s = -1; s <= 1; s += 2)
        {
            var mount = Pivot("ExtraMount", extraRoot, new Vector3(0.2f * s, row == 1 ? 0.44f : 0.14f, -0.02f));
            var up = Pivot("ExtraUpper", mount, Vector3.zero); skins.Add(Limb(up, 0.4f, 0.034f, skin));
            var low = Pivot("ExtraLower", up, new Vector3(0, -0.4f, 0)); skins.Add(Limb(low, 0.46f, 0.027f, skin));
            extraUp[li] = up; extraLow[li] = low; li++;
        }
        extraRoot.gameObject.SetActive(false);
        body.extraLimbs = extraRoot.gameObject; body.extraUpper = extraUp; body.extraLower = extraLow;

        body.model = model; body.pelvis = pelvis; body.torso = torso; body.head = head;
        body.upperArmL = upperArm[0]; body.upperArmR = upperArm[1]; body.foreArmL = foreArm[0]; body.foreArmR = foreArm[1];
        body.thighL = thigh[0]; body.thighR = thigh[1]; body.shinL = shin[0]; body.shinR = shin[1];
        body.skinRenderers = skins.ToArray(); body.eyes = eyes;
        if (zl != 0) LayerUtil.SetLayerRecursive(root, zl);
        return root;
    }
}
