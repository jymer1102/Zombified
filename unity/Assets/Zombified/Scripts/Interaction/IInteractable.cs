using UnityEngine;

public interface IInteractable
{
    string GetPrompt(WeaponManager wm);
    void Interact(GameObject player);
}
