using UnityEngine;

public class PlayerInteraction : MonoBehaviour
{
    public Camera playerCamera;
    public float interactRange = 3f;
    WeaponManager wm;
    IInteractable current;

    void Start() { wm = GetComponent<WeaponManager>(); }

    void Update()
    {
        if (playerCamera == null) return;
        current = null;
        if ((PauseMenuController.Instance == null || !PauseMenuController.Instance.IsPaused) && (GameManager.Instance == null || !GameManager.Instance.isGameOver))
        {
            var t = playerCamera.transform;
            if (Physics.SphereCast(t.position, 0.15f, t.forward, out RaycastHit hit, interactRange, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Collide))
                current = hit.collider.GetComponentInParent<IInteractable>();
        }
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.SetPrompt(current != null ? current.GetPrompt(wm) : "");
        if (current != null && GameInput.InteractDown) current.Interact(gameObject);
    }
}
