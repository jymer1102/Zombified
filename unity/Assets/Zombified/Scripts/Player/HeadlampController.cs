using UnityEngine;

public class HeadlampController : MonoBehaviour
{
    public Light headlampLight;
    public Transform followTarget;
    public float followSpeed = 16f;
    public float lumens = 1800f;
    bool on = true;
    float flickerT;

    void Start() { Apply(); }

    void Update()
    {
        if ((PauseMenuController.Instance == null || !PauseMenuController.Instance.IsPaused) && GameInput.FlashlightDown)
        {
            on = !on; Apply();
            if (AudioManager.Instance != null) AudioManager.Instance.Play2DSFX(AudioManager.Instance.emptyClickClip, 0.5f, on ? 1.1f : 0.9f);
        }
        if (on && headlampLight != null)
        {
            flickerT -= Time.deltaTime;
            float d = 1f;
            if (flickerT < 0.05f && flickerT > 0f) d = Random.Range(0.4f, 0.8f);
            if (flickerT <= 0f) flickerT = Random.Range(8f, 25f);
            HDLights.SetDimmer(headlampLight, d);
        }
    }

    void LateUpdate()
    {
        if (headlampLight == null || followTarget == null) return;
        var t = headlampLight.transform;
        t.position = followTarget.position;
        t.rotation = Quaternion.Slerp(t.rotation, followTarget.rotation, 1f - Mathf.Exp(-followSpeed * Time.deltaTime));
    }

    void Apply() { if (headlampLight != null) headlampLight.enabled = on; }
    public bool IsHeadlampActive() { return on && headlampLight != null; }
}
