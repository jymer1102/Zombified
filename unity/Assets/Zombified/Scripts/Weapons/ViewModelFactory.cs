using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Builds first-person weapon models from primitives. To use real models: put prefabs named
/// "Pistol", "AR", "Knife" in Assets/Zombified/Resources/Zombified/Models, each with child transforms named "Muzzle" and "EjectPort".
/// </summary>
public static class ViewModelFactory
{
    static GameObject B(Transform p, string n, Vector3 pos, Vector3 size, string mat, Vector3? euler = null)
    {
        var go = ProceduralMesh.MakeBox(n, p, pos, size, ZMaterials.Get(mat), false, 0.3f, euler.HasValue ? Quaternion.Euler(euler.Value) : (Quaternion?)null);
        Prep(go); return go;
    }
    static GameObject Cyl(Transform p, string n, Vector3 pos, float dia, float len, string mat)
    {
        var go = ProceduralMesh.MakeMesh(n, p, ProceduralMesh.Cylinder, pos, new Vector3(dia, len * 0.5f, dia), ZMaterials.Get(mat), Quaternion.Euler(90, 0, 0));
        Prep(go); return go;
    }
    static void Prep(GameObject go)
    {
        var r = go.GetComponent<Renderer>(); r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; RTUtil.SetMode(r, "Off");
    }
    static void Arms(Transform root, bool both, Vector3 rightHand, Vector3 leftHand)
    {
        B(root, "RightHand", rightHand, new Vector3(0.05f, 0.075f, 0.075f), ZMaterials.Hand);
        B(root, "RightForearm", rightHand + new Vector3(0.025f, -0.06f, -0.2f), new Vector3(0.065f, 0.065f, 0.36f), ZMaterials.Cloth, new Vector3(-12, 0, 0));
        if (both)
        {
            B(root, "LeftHand", leftHand, new Vector3(0.055f, 0.06f, 0.09f), ZMaterials.Hand);
            B(root, "LeftForearm", leftHand + new Vector3(-0.05f, -0.07f, -0.24f), new Vector3(0.065f, 0.065f, 0.4f), ZMaterials.Cloth, new Vector3(-12, 8, 0));
        }
    }

    public static GameObject Build(WeaponManager.WeaponType type, Transform parent)
    {
        string res = type == WeaponManager.WeaponType.Pistol ? "Pistol" : type == WeaponManager.WeaponType.AR ? "AR" : "Knife";
        var custom = Resources.Load<GameObject>("Zombified/Models/" + res);
        var root = new GameObject(res); root.transform.SetParent(parent, false);
        var vis = root.AddComponent<WeaponVisuals>();
        Transform muzzle = null, eject = null;

        if (custom != null)
        {
            var inst = Object.Instantiate(custom, root.transform); inst.transform.localPosition = Vector3.zero;
            muzzle = inst.transform.Find("Muzzle"); eject = inst.transform.Find("EjectPort");
        }
        else if (type == WeaponManager.WeaponType.Pistol)
        {
            B(root.transform, "Slide", new Vector3(0, 0.045f, 0.085f), new Vector3(0.034f, 0.038f, 0.18f), ZMaterials.GunMetal);
            B(root.transform, "Frame", new Vector3(0, 0.012f, 0.07f), new Vector3(0.032f, 0.026f, 0.15f), ZMaterials.GunPolymer);
            B(root.transform, "Grip", new Vector3(0, -0.035f, 0.012f), new Vector3(0.03f, 0.09f, 0.042f), ZMaterials.GunPolymer, new Vector3(-12, 0, 0));
            B(root.transform, "Guard", new Vector3(0, -0.004f, 0.062f), new Vector3(0.01f, 0.008f, 0.045f), ZMaterials.GunPolymer);
            Cyl(root.transform, "Barrel", new Vector3(0, 0.045f, 0.185f), 0.014f, 0.02f, ZMaterials.GunMetal);
            B(root.transform, "RearSight", new Vector3(0, 0.067f, 0.012f), new Vector3(0.016f, 0.008f, 0.008f), ZMaterials.GunPolymer);
            B(root.transform, "FrontSight", new Vector3(0, 0.067f, 0.165f), new Vector3(0.004f, 0.01f, 0.006f), ZMaterials.GunPolymer);
            Arms(root.transform, true, new Vector3(0.003f, -0.04f, 0.012f), new Vector3(-0.012f, -0.075f, 0.02f));
            muzzle = new GameObject("Muzzle").transform; muzzle.SetParent(root.transform, false); muzzle.localPosition = new Vector3(0, 0.045f, 0.2f);
            eject = new GameObject("EjectPort").transform; eject.SetParent(root.transform, false); eject.localPosition = new Vector3(0.018f, 0.058f, 0.07f);
            vis.hipPos = new Vector3(0.17f, -0.17f, 0.34f); vis.adsPos = new Vector3(0f, -0.078f, 0.27f);
        }
        else if (type == WeaponManager.WeaponType.AR)
        {
            B(root.transform, "Receiver", new Vector3(0, 0.0f, 0.15f), new Vector3(0.048f, 0.068f, 0.32f), ZMaterials.GunMetal);
            B(root.transform, "Handguard", new Vector3(0, -0.004f, 0.44f), new Vector3(0.052f, 0.058f, 0.26f), ZMaterials.GunPolymer);
            Cyl(root.transform, "Barrel", new Vector3(0, 0.004f, 0.72f), 0.02f, 0.32f, ZMaterials.GunMetal);
            Cyl(root.transform, "Brake", new Vector3(0, 0.004f, 0.88f), 0.03f, 0.05f, ZMaterials.GunPolymer);
            B(root.transform, "Stock", new Vector3(0, -0.02f, -0.14f), new Vector3(0.04f, 0.09f, 0.22f), ZMaterials.GunPolymer);
            B(root.transform, "Mag", new Vector3(0, -0.105f, 0.19f), new Vector3(0.032f, 0.16f, 0.058f), ZMaterials.GunMetal, new Vector3(12, 0, 0));
            B(root.transform, "Grip", new Vector3(0, -0.08f, 0.055f), new Vector3(0.032f, 0.09f, 0.04f), ZMaterials.GunPolymer, new Vector3(-18, 0, 0));
            B(root.transform, "Rail", new Vector3(0, 0.04f, 0.2f), new Vector3(0.02f, 0.012f, 0.34f), ZMaterials.GunMetal);
            B(root.transform, "Optic", new Vector3(0, 0.062f, 0.1f), new Vector3(0.032f, 0.03f, 0.055f), ZMaterials.GunPolymer);
            B(root.transform, "Dot", new Vector3(0, 0.064f, 0.073f), new Vector3(0.005f, 0.005f, 0.003f), ZMaterials.LedRed);
            B(root.transform, "FrontPost", new Vector3(0, 0.03f, 0.58f), new Vector3(0.006f, 0.03f, 0.008f), ZMaterials.GunMetal);
            Arms(root.transform, true, new Vector3(0.004f, -0.085f, 0.05f), new Vector3(-0.004f, -0.045f, 0.43f));
            muzzle = new GameObject("Muzzle").transform; muzzle.SetParent(root.transform, false); muzzle.localPosition = new Vector3(0, 0.004f, 0.91f);
            eject = new GameObject("EjectPort").transform; eject.SetParent(root.transform, false); eject.localPosition = new Vector3(0.028f, 0.022f, 0.2f);
            vis.hipPos = new Vector3(0.16f, -0.2f, 0.28f); vis.adsPos = new Vector3(0f, -0.064f, 0.2f);
        }
        else
        {
            B(root.transform, "Handle", new Vector3(0, 0, 0), new Vector3(0.028f, 0.03f, 0.115f), ZMaterials.GunPolymer);
            B(root.transform, "Guard", new Vector3(0, 0, 0.065f), new Vector3(0.012f, 0.055f, 0.012f), ZMaterials.GunMetal);
            B(root.transform, "Blade", new Vector3(0, 0, 0.16f), new Vector3(0.007f, 0.036f, 0.18f), ZMaterials.Blade);
            B(root.transform, "Tip", new Vector3(0, 0.006f, 0.265f), new Vector3(0.006f, 0.02f, 0.04f), ZMaterials.Blade, new Vector3(0, 0, 0));
            Arms(root.transform, false, new Vector3(0.0f, -0.005f, -0.01f), Vector3.zero);
            vis.canAim = false; vis.hipPos = new Vector3(0.2f, -0.2f, 0.36f); vis.hipEuler = new Vector3(-25f, -12f, 10f);
        }

        vis.muzzle = muzzle; vis.ejectPort = eject;
        if (muzzle != null)
        {
            var l = HDLights.Create("MuzzleLight", LightType.Point, muzzle, new Vector3(0, 0, 0.06f), new Color(1f, 0.72f, 0.38f), 1f, 14f, false);
            l.enabled = false;
            var mf = muzzle.gameObject.AddComponent<MuzzleFlash>(); mf.flashLight = l; vis.muzzleFlash = mf;
        }
        root.SetActive(false);
        return root;
    }
}
