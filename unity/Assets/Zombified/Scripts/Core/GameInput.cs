using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

/// <summary>
/// Single place that reads player input. Works with the new Input System package
/// AND the legacy Input Manager (whichever the project has enabled).
/// </summary>
public static class GameInput
{
#if ENABLE_INPUT_SYSTEM
    static bool Held(Key k) { var kb = Keyboard.current; return kb != null && kb[k].isPressed; }
    static bool Down(Key k) { var kb = Keyboard.current; return kb != null && kb[k].wasPressedThisFrame; }

    public static Vector2 Move
    {
        get
        {
            Vector2 v = new Vector2((Held(Key.D) ? 1 : 0) - (Held(Key.A) ? 1 : 0), (Held(Key.W) ? 1 : 0) - (Held(Key.S) ? 1 : 0));
            return v.sqrMagnitude > 1f ? v.normalized : v;
        }
    }
    public static Vector2 LookDelta { get { var m = Mouse.current; return m == null ? Vector2.zero : m.delta.ReadValue() * 0.1f; } }
    public static bool Fire { get { var m = Mouse.current; return m != null && m.leftButton.isPressed; } }
    public static bool FireDown { get { var m = Mouse.current; return m != null && m.leftButton.wasPressedThisFrame; } }
    public static bool Aim { get { var m = Mouse.current; return m != null && m.rightButton.isPressed; } }
    public static float Scroll { get { var m = Mouse.current; if (m == null) return 0f; float y = m.scroll.ReadValue().y; return Mathf.Abs(y) > 0.01f ? Mathf.Sign(y) : 0f; } }
    public static bool Sprint => Held(Key.LeftShift);
    public static bool CrouchHeld => Held(Key.LeftCtrl);
    public static bool CrouchDown => Down(Key.LeftCtrl);
    public static bool JumpDown => Down(Key.Space);
    public static bool ReloadDown => Down(Key.R);
    public static bool GrenadeDown => Down(Key.Q);
    public static bool FlashlightDown => Down(Key.F);
    public static bool InteractDown => Down(Key.E);
    public static bool InteractHeld => Held(Key.E);
    public static bool PauseDown => Down(Key.Escape);
    public static bool Weapon1Down => Down(Key.Digit1);
    public static bool Weapon2Down => Down(Key.Digit2);
    public static bool Weapon3Down => Down(Key.Digit3);
    public static bool ExposureUpDown => Down(Key.RightBracket);
    public static bool ExposureDownDown => Down(Key.LeftBracket);
    public static bool ToggleRayTracingDown => Down(Key.F10);
    public static bool PathTracingDown => Down(Key.F11);
    public static bool QualityDown => Down(Key.F9);
#else
    public static Vector2 Move { get { Vector2 v = new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical")); return v.sqrMagnitude > 1f ? v.normalized : v; } }
    public static Vector2 LookDelta => new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y"));
    public static bool Fire => Input.GetMouseButton(0);
    public static bool FireDown => Input.GetMouseButtonDown(0);
    public static bool Aim => Input.GetMouseButton(1);
    public static float Scroll { get { float y = Input.GetAxis("Mouse ScrollWheel"); return Mathf.Abs(y) > 0.001f ? Mathf.Sign(y) : 0f; } }
    public static bool Sprint => Input.GetKey(KeyCode.LeftShift);
    public static bool CrouchHeld => Input.GetKey(KeyCode.LeftControl);
    public static bool CrouchDown => Input.GetKeyDown(KeyCode.LeftControl);
    public static bool JumpDown => Input.GetKeyDown(KeyCode.Space);
    public static bool ReloadDown => Input.GetKeyDown(KeyCode.R);
    public static bool GrenadeDown => Input.GetKeyDown(KeyCode.Q);
    public static bool FlashlightDown => Input.GetKeyDown(KeyCode.F);
    public static bool InteractDown => Input.GetKeyDown(KeyCode.E);
    public static bool InteractHeld => Input.GetKey(KeyCode.E);
    public static bool PauseDown => Input.GetKeyDown(KeyCode.Escape);
    public static bool Weapon1Down => Input.GetKeyDown(KeyCode.Alpha1);
    public static bool Weapon2Down => Input.GetKeyDown(KeyCode.Alpha2);
    public static bool Weapon3Down => Input.GetKeyDown(KeyCode.Alpha3);
    public static bool ExposureUpDown => Input.GetKeyDown(KeyCode.RightBracket);
    public static bool ExposureDownDown => Input.GetKeyDown(KeyCode.LeftBracket);
    public static bool ToggleRayTracingDown => Input.GetKeyDown(KeyCode.F10);
    public static bool PathTracingDown => Input.GetKeyDown(KeyCode.F11);
    public static bool QualityDown => Input.GetKeyDown(KeyCode.F9);
#endif
}
