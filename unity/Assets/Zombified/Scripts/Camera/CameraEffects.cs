using UnityEngine;

/// <summary>Head bob, strafe tilt, FOV kick (sprint / aim) applied to the camera itself.</summary>
public class CameraEffects : MonoBehaviour
{
    public Camera cam;
    public PlayerMovement movement;
    public float baseFOV = 78f, sprintFOV = 86f, adsFOV = 58f, fovSpeed = 9f;
    public float bobAmount = 0.035f, bobSpeed = 9f;
    public float tiltAmount = 1.6f;

    float bobT, tilt, fov, bobBlend;
    Vector3 restPos;

    void Start() { fov = baseFOV; if (cam != null) restPos = cam.transform.localPosition; }

    void LateUpdate()
    {
        if (cam == null || movement == null) return;
        float dt = Time.deltaTime;
        float speed = movement.Velocity.magnitude;
        bool moving = movement.IsGrounded && speed > 0.5f;
        bobBlend = Mathf.MoveTowards(bobBlend, moving ? 1f : 0f, dt * 6f);
        if (moving) bobT += dt * bobSpeed * (movement.IsSprinting ? 1.35f : movement.IsCrouching ? 0.6f : 1f);
        float aimDamp = GameInput.Aim ? 0.25f : 1f;
        Vector3 bob = new Vector3(Mathf.Sin(bobT * 0.5f) * bobAmount * 0.7f, Mathf.Abs(Mathf.Sin(bobT * 0.5f)) * bobAmount, 0f) * bobBlend * aimDamp;
        cam.transform.localPosition = restPos + bob;

        float side = Vector3.Dot(movement.Velocity, movement.transform.right) / Mathf.Max(1f, movement.sprintSpeed);
        tilt = Mathf.Lerp(tilt, -side * tiltAmount, dt * 8f);
        cam.transform.localRotation = Quaternion.Euler(0, 0, tilt);

        float target = GameInput.Aim ? adsFOV : (movement.IsSprinting ? sprintFOV : baseFOV);
        fov = Mathf.Lerp(fov, target, dt * fovSpeed);
        cam.fieldOfView = fov;
    }
}
