using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

public static class PlayerFactory
{
    public static GameObject Build(Vector3 position, float yaw, out Camera cam)
    {
        var root = new GameObject("Player");
        root.tag = "Player";
        if (LayerUtil.Player != 0) root.layer = LayerUtil.Player;
        root.transform.SetPositionAndRotation(position, Quaternion.Euler(0, yaw, 0));

        var cc = root.AddComponent<CharacterController>();
        cc.height = 1.8f; cc.radius = 0.35f; cc.center = new Vector3(0, 0.9f, 0); cc.slopeLimit = 50f; cc.stepOffset = 0.42f; cc.skinWidth = 0.04f; cc.minMoveDistance = 0f;

        var pivot = new GameObject("CameraPivot").transform; pivot.SetParent(root.transform, false); pivot.localPosition = new Vector3(0, 1.62f, 0);
        var shakeRoot = new GameObject("ShakeRoot").transform; shakeRoot.SetParent(pivot, false);
        shakeRoot.gameObject.AddComponent<CameraShake>();

        var camGo = new GameObject("PlayerCamera"); camGo.tag = "MainCamera"; camGo.transform.SetParent(shakeRoot, false);
        cam = camGo.AddComponent<Camera>();
        cam.nearClipPlane = 0.03f; cam.farClipPlane = 450f; cam.fieldOfView = 78f;
        camGo.AddComponent<AudioListener>();
        var hd = camGo.AddComponent<HDAdditionalCameraData>();
        hd.antialiasing = HDAdditionalCameraData.AntialiasingMode.TemporalAntialiasing;

        // flashlight (follows the camera with a little lag)
        var lamp = HDLights.Create("Headlamp", LightType.Spot, null, Vector3.zero, new Color(1f, 0.95f, 0.85f), 1800f, 34f, true, 58f);
        var lampCtl = root.AddComponent<HeadlampController>(); lampCtl.headlampLight = lamp; lampCtl.followTarget = camGo.transform;

        var vm = new GameObject("ViewModel").transform; vm.SetParent(camGo.transform, false);

        var pm = root.AddComponent<PlayerMovement>(); pm.cameraPivot = pivot;
        var wm = root.AddComponent<WeaponManager>();
        wm.knifeModel = ViewModelFactory.Build(WeaponManager.WeaponType.Knife, vm);
        wm.pistolModel = ViewModelFactory.Build(WeaponManager.WeaponType.Pistol, vm);
        wm.arModel = ViewModelFactory.Build(WeaponManager.WeaponType.AR, vm);
        var combat = root.AddComponent<PlayerCombat>(); combat.playerCamera = cam;
        var inter = root.AddComponent<PlayerInteraction>(); inter.playerCamera = cam;
        var ald = root.AddComponent<AmbientLightDetector>(); ald.headlamp = lampCtl;
        var fx = root.AddComponent<CameraEffects>(); fx.cam = cam; fx.movement = pm;
        return root;
    }
}
