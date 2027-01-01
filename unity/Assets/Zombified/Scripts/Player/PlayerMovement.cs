using UnityEngine;

[RequireComponent(typeof(CharacterController))]
public class PlayerMovement : MonoBehaviour
{
    [Header("References")]
    public Transform cameraPivot;

    [Header("Movement")]
    public float walkSpeed = 4.2f;
    public float sprintSpeed = 7.2f;
    public float crouchSpeed = 2.0f;
    public float jumpHeight = 1.1f;
    public float gravity = -22f;

    [Header("Stamina")]
    public float maxStamina = 100f;
    public float sprintDrain = 22f;
    public float staminaRegen = 16f;
    public float minStaminaToSprint = 12f;

    [Header("Look")]
    public float mouseSensitivity = 2f;
    public float maxLookAngle = 85f;

    [Header("Posture")]
    public float standHeight = 1.8f, crouchHeight = 1.15f;
    public float standEye = 1.62f, crouchEye = 1.0f;

    CharacterController cc;
    float pitch, yVelocity, stamina, eyeHeight, recoilDebt, lastShotTime, stepDist, lastGroundedVel;
    bool sprinting, crouching, sprintLocked, wasGrounded = true;
    float rootTimer;   // > 0 while the Warden's net holds you: you can look and shoot but not move
    Vector3 planarVelocity;

    public bool IsSprinting { get { return sprinting; } }
    public bool IsCrouching { get { return crouching; } }
    public bool IsMoving { get { return planarVelocity.sqrMagnitude > 0.2f; } }
    public bool IsGrounded { get { return cc != null && cc.isGrounded; } }
    public float StaminaPercent { get { return stamina / maxStamina; } }
    public Vector3 Velocity { get { return planarVelocity; } }
    public bool IsRooted { get { return rootTimer > 0f; } }
    /// <summary>Hold the player in place (the Warden's net traps you for 3 seconds).</summary>
    public void Root(float seconds) { rootTimer = Mathf.Max(rootTimer, seconds); }

    void Awake()
    {
        cc = GetComponent<CharacterController>();
        stamina = maxStamina; eyeHeight = standEye;
    }

    void Start()
    {
        if (SaveSystem.Instance != null) mouseSensitivity = SaveSystem.Instance.LoadSensitivity();
        LockCursor(true);
    }

    public static void LockCursor(bool locked)
    {
        Cursor.lockState = locked ? CursorLockMode.Locked : CursorLockMode.None;
        Cursor.visible = !locked;
    }

    bool Blocked()
    {
        return (PauseMenuController.Instance != null && PauseMenuController.Instance.IsPaused) || (GameManager.Instance != null && GameManager.Instance.isGameOver);
    }

    void Update()
    {
        if (Blocked()) return;
        Look(); Move(); Posture(); StepSounds();
    }

    void Look()
    {
        Vector2 d = GameInput.LookDelta * mouseSensitivity;
        transform.Rotate(0f, d.x, 0f);
        pitch = Mathf.Clamp(pitch - d.y, -maxLookAngle, maxLookAngle);
        // recover part of the vertical recoil when you stop shooting
        if (Time.time - lastShotTime > 0.12f && recoilDebt > 0.001f)
        {
            float step = Mathf.Min(recoilDebt, recoilDebt * 6f * Time.deltaTime + 0.02f);
            pitch += step * 0.5f; recoilDebt -= step;
        }
        if (cameraPivot != null) cameraPivot.localRotation = Quaternion.Euler(pitch, 0f, 0f);
    }

    public void AddRecoil(float pitchKick, float yawKick)
    {
        pitch = Mathf.Clamp(pitch - pitchKick, -maxLookAngle, maxLookAngle);
        transform.Rotate(0f, yawKick, 0f);
        recoilDebt += pitchKick; lastShotTime = Time.time;
    }

    void Move()
    {
        Vector2 input = GameInput.Move;
        if (rootTimer > 0f) { rootTimer -= Time.deltaTime; input = Vector2.zero; }
        bool wantsSprint = GameInput.Sprint && input.y > 0.1f && !crouching;
        if (sprintLocked && stamina > minStaminaToSprint) sprintLocked = false;
        sprinting = wantsSprint && !sprintLocked && stamina > 0f;
        if (sprinting) { stamina -= sprintDrain * Time.deltaTime; if (stamina <= 0f) { stamina = 0f; sprintLocked = true; sprinting = false; } }
        else stamina = Mathf.Min(maxStamina, stamina + staminaRegen * Time.deltaTime);

        float speed = crouching ? crouchSpeed : sprinting ? sprintSpeed : walkSpeed;
        if (GameInput.Aim) speed *= 0.7f;
        Vector3 wish = (transform.right * input.x + transform.forward * input.y) * speed;
        planarVelocity = Vector3.Lerp(planarVelocity, wish, 1f - Mathf.Exp(-14f * Time.deltaTime));

        if (cc.isGrounded)
        {
            if (!wasGrounded && lastGroundedVel < -9f)
            {
                float impact = Mathf.InverseLerp(9f, 20f, -lastGroundedVel);
                if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.25f, 0.05f + impact * 0.1f);
                if (impact > 0.4f && GameManager.Instance != null) GameManager.Instance.TakeDamage(Mathf.RoundToInt(impact * 25f));
            }
            yVelocity = -2f;
            if (GameInput.JumpDown && !crouching && rootTimer <= 0f) yVelocity = Mathf.Sqrt(jumpHeight * -2f * gravity);
        }
        else yVelocity += gravity * Time.deltaTime;
        wasGrounded = cc.isGrounded; lastGroundedVel = yVelocity;

        Vector3 motion = planarVelocity; motion.y = yVelocity;
        cc.Move(motion * Time.deltaTime);

    }

    void Posture()
    {
        bool want = GameInput.CrouchHeld;
        if (!want && crouching && Physics.SphereCast(transform.position + Vector3.up * crouchHeight * 0.5f, cc.radius * 0.9f, Vector3.up, out _, standHeight - crouchHeight * 0.5f, ~0, QueryTriggerInteraction.Ignore)) want = true;
        crouching = want;
        float h = crouching ? crouchHeight : standHeight;
        cc.height = Mathf.Lerp(cc.height, h, Time.deltaTime * 12f);
        cc.center = new Vector3(0, cc.height * 0.5f, 0);
        eyeHeight = Mathf.Lerp(eyeHeight, crouching ? crouchEye : standEye, Time.deltaTime * 12f);
        if (cameraPivot != null) cameraPivot.localPosition = new Vector3(0, eyeHeight, 0);
    }

    void StepSounds()
    {
        if (!cc.isGrounded || planarVelocity.magnitude < 0.5f) return;
        stepDist += planarVelocity.magnitude * Time.deltaTime;
        float interval = crouching ? 1.3f : sprinting ? 2.8f : 1.9f;
        if (stepDist >= interval)
        {
            stepDist = 0f;
            var a = AudioManager.Instance;
            if (a != null) a.Play2DSFX(AudioManager.Pick(a.footstepClips), crouching ? 0.25f : sprinting ? 0.7f : 0.5f, Random.Range(0.85f, 1.1f));
        }
    }
}
