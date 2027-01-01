using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Procedural zombie animation (shambling walk, outstretched arms, lunge, flinch), ragdoll on death,
/// head-pop and full gibbing. Parts are assigned by ZombieFactory.
/// </summary>
public class ZombieBody : MonoBehaviour
{
    public Transform model, pelvis, torso, head, upperArmL, foreArmL, upperArmR, foreArmR, thighL, shinL, thighR, shinR;
    public Renderer[] skinRenderers;
    public GameObject eyes;
    public GameObject extraLimbs; public Transform[] extraUpper, extraLower;   // the crawler's four extra limbs
    bool crawlerMode;

    Transform[] parts; Vector3[] restPos; Quaternion[] restRot; Vector3 headScale, modelScale;
    ZombieAI ai; ZombieHealth health; Rigidbody rootRb;
    float phase, attackT, flinch, flinchSide, idleSeed, time;
    bool ragdolled, alive = true;
    readonly List<Rigidbody> ragBodies = new List<Rigidbody>();
    MaterialPropertyBlock mpb;

    void Awake()
    {
        ai = GetComponent<ZombieAI>(); health = GetComponent<ZombieHealth>(); rootRb = GetComponent<Rigidbody>();
        parts = new[] { pelvis, torso, head, upperArmL, foreArmL, upperArmR, foreArmR, thighL, shinL, thighR, shinR };
        restPos = new Vector3[parts.Length]; restRot = new Quaternion[parts.Length];
        for (int i = 0; i < parts.Length; i++) { restPos[i] = parts[i].localPosition; restRot[i] = parts[i].localRotation; }
        headScale = head.localScale; modelScale = model.localScale; idleSeed = Random.value * 10f;
        mpb = new MaterialPropertyBlock();
    }

    void OnEnable()
    {
        if (parts == null) return;
        if (ragdolled) ResetPose();
        alive = true; attackT = 0; flinch = 0;
        float s = 1f; Color tint = Color.Lerp(new Color(0.75f, 0.8f, 0.7f), new Color(0.55f, 0.62f, 0.5f), Random.value);
        if (health != null)
        {
            if (health.tier == ZombieHealth.ZombieTier.Strong) { s = 1.2f; tint = Color.Lerp(tint, new Color(0.5f, 0.55f, 0.45f), 0.5f); }
            else if (health.tier == ZombieHealth.ZombieTier.Boss) { s = 1.6f; tint = new Color(0.55f, 0.5f, 0.5f); }
            else if (health.tier == ZombieHealth.ZombieTier.Crawler) { s = 0.9f; tint = new Color(0.72f, 0.68f, 0.6f); }
        }
        crawlerMode = health != null && health.tier == ZombieHealth.ZombieTier.Crawler;
        if (extraLimbs != null) extraLimbs.SetActive(crawlerMode);
        model.localScale = modelScale * s;
        if (health != null && health.tier == ZombieHealth.ZombieTier.Strong) model.localScale = new Vector3(modelScale.x * 1.32f, modelScale.y * 1.2f, modelScale.z * 1.25f);
        foreach (var r in skinRenderers) { if (r == null) continue; r.GetPropertyBlock(mpb); mpb.SetColor("_BaseColor", tint); r.SetPropertyBlock(mpb); }
        if (eyes != null) eyes.SetActive(true);
    }

    void Update()
    {
        if (!alive || ragdolled) return;
        float dt = Time.deltaTime; time += dt;
        float speed = ai != null ? ai.CurrentSpeed : 0f;
        float stride = Mathf.Clamp01(speed / 3.2f);
        bool moving = speed > 0.15f;
        if (moving) phase += (1.6f + speed * 1.7f) * dt;

        float sw = (Mathf.Sin(phase) + 0.22f * Mathf.Sin(phase * 2f + idleSeed)) * 34f * stride;   // uneven, dragging step
        float knee = Mathf.Max(0f, Mathf.Sin(phase + 1.2f)) * 50f * stride;
        float knee2 = Mathf.Max(0f, Mathf.Sin(phase + 1.2f + Mathf.PI)) * 50f * stride;
        Set(thighL, 7, Quaternion.Euler(sw, 0, 0)); Set(shinL, 8, Quaternion.Euler(knee, 0, 0));
        Set(thighR, 9, Quaternion.Euler(-sw, 0, 0)); Set(shinR, 10, Quaternion.Euler(knee2, 0, 0));

        // arms: outstretched, swaying; lunge when attacking
        float attack = 0f;
        if (attackT > 0f) { attackT -= dt; float k = 1f - attackT / 0.9f; attack = Mathf.Sin(Mathf.Clamp01(k) * Mathf.PI); }
        float sway = Mathf.Sin(time * 1.7f + idleSeed) * 7f;
        float armPitch = -78f - 22f * attack + sway * 0.6f;
        Set(upperArmL, 3, Quaternion.Euler(armPitch + Mathf.Sin(phase * 0.5f) * 8f * stride, 0, 8f + attack * 10f));
        Set(foreArmL, 4, Quaternion.Euler(-14f - 20f * attack, 0, 0));
        Set(upperArmR, 5, Quaternion.Euler(armPitch - Mathf.Sin(phase * 0.5f) * 8f * stride, 0, -8f - attack * 10f));
        Set(foreArmR, 6, Quaternion.Euler(-22f - 25f * attack, 0, 0));

        flinch = Mathf.MoveTowards(flinch, 0f, dt * 3.2f);
        float lean = 9f + 10f * stride + 28f * attack - 30f * flinch;
        Set(torso, 1, Quaternion.Euler(lean, Mathf.Sin(phase * 0.5f) * 8f * stride, Mathf.Sin(time * 0.8f + idleSeed) * 3f + Mathf.Sin(phase * 0.5f) * 4f * stride + flinchSide * 14f * flinch));
        Set(head, 2, Quaternion.Euler(-lean * 0.5f + 6f, Mathf.Sin(time * 0.5f + idleSeed) * 10f, 12f + Mathf.Sin(time * 0.9f + idleSeed) * 6f + flinchSide * 25f * flinch));
        pelvis.localPosition = restPos[0] + new Vector3(Mathf.Sin(phase * 0.5f) * 0.03f * stride, -Mathf.Abs(Mathf.Sin(phase)) * 0.035f * stride, 0);
        pelvis.localRotation = restRot[0] * Quaternion.Euler(0, Mathf.Sin(phase * 0.5f) * -6f * stride, Mathf.Sin(phase) * 3f * stride);
        if (crawlerMode) CrawlerPose(stride, attack);
    }

    /// <summary>On all fours: body low, torso nearly horizontal, head raised; two arms + two legs + four extra limbs scuttle in an alternating gait.</summary>
    void CrawlerPose(float stride, float attack)
    {
        pelvis.localPosition = restPos[0] + new Vector3(0, -0.4f + attack * 0.12f, 0);
        pelvis.localRotation = restRot[0] * Quaternion.Euler(0, Mathf.Sin(phase * 0.5f) * -7f * stride, 0);
        Set(torso, 1, Quaternion.Euler(75f - attack * 40f, Mathf.Sin(phase * 0.5f) * 7f * stride, Mathf.Sin(time * 2.3f) * 2f));
        Set(head, 2, Quaternion.Euler(-69f + attack * 14f + Mathf.Sin(time * 1.1f + idleSeed) * 4f, Mathf.Sin(time * 0.9f + idleSeed) * 12f, 10f));
        float a = phase, b = phase + Mathf.PI, la = Mathf.Max(0f, Mathf.Sin(a)), lb = Mathf.Max(0f, Mathf.Sin(b));
        Set(upperArmL, 3, Quaternion.Euler(-83f + Mathf.Sin(a) * 28f * stride - attack * 50f, 0, 17f)); Set(foreArmL, 4, Quaternion.Euler(-20f - la * 32f * stride, 0, 0));
        Set(upperArmR, 5, Quaternion.Euler(-83f + Mathf.Sin(b) * 28f * stride - attack * 50f, 0, -17f)); Set(foreArmR, 6, Quaternion.Euler(-20f - lb * 32f * stride, 0, 0));
        Set(thighL, 7, Quaternion.Euler(-57f + Mathf.Sin(a + 1.6f) * 26f * stride, 0, -29f)); Set(shinL, 8, Quaternion.Euler(97f + Mathf.Max(0f, Mathf.Sin(a + 1.6f)) * 23f * stride, 0, 0));
        Set(thighR, 9, Quaternion.Euler(-57f + Mathf.Sin(b + 1.6f) * 26f * stride, 0, 29f)); Set(shinR, 10, Quaternion.Euler(97f + Mathf.Max(0f, Mathf.Sin(b + 1.6f)) * 23f * stride, 0, 0));
        if (extraUpper == null) return;
        for (int i = 0; i < extraUpper.Length; i++)
        {
            if (extraUpper[i] == null || extraLower[i] == null) continue;
            float side = (i % 2 == 0) ? -1f : 1f, fwd = (i / 2 == 1) ? 23f : -23f, sw = Mathf.Sin(phase + i * Mathf.PI * 0.5f + 0.6f), lift = Mathf.Max(0f, sw);
            extraUpper[i].localRotation = Quaternion.Euler(-74f + fwd + sw * 20f * stride - attack * 28f, 0, side * 49f);
            extraLower[i].localRotation = Quaternion.Euler(9f + lift * 40f * stride, 0, -side * 49f);
        }
    }

    void Set(Transform t, int i, Quaternion delta) { t.localRotation = restRot[i] * delta; }

    public void PlayAttack() { attackT = 0.9f; }
    public void PlayFlinch(Vector3 dir, BodyZone zone)
    {
        flinch = 1f;
        float side = Vector3.Dot(dir, transform.right); flinchSide = Mathf.Sign(side == 0 ? 1 : side);
    }

    // ---------------- death ----------------
    void AddBody(Transform t, Rigidbody parent, float mass, float swing1, float swing2, float twist, Vector3 axis, Vector3 swingAxis)
    {
        var rb = t.gameObject.AddComponent<Rigidbody>();
        rb.mass = mass; rb.linearDamping = 0.2f; rb.angularDamping = 0.5f; rb.maxDepenetrationVelocity = 2.5f;
        rb.solverIterations = 10; rb.solverVelocityIterations = 4;
        if (parent != null)
        {
            var j = t.gameObject.AddComponent<CharacterJoint>();
            j.connectedBody = parent; j.axis = axis; j.swingAxis = swingAxis; j.enablePreprocessing = false;
            j.lowTwistLimit = new SoftJointLimit { limit = -twist };
            j.highTwistLimit = new SoftJointLimit { limit = twist };
            j.swing1Limit = new SoftJointLimit { limit = swing1 };
            j.swing2Limit = new SoftJointLimit { limit = swing2 };
        }
        ragBodies.Add(rb);
        var hb = t.GetComponent<ZombieHitbox>(); if (hb != null) hb.body = rb;
    }

    public void EnterRagdoll(HitInfo hit)
    {
        if (ragdolled) return;
        ragdolled = true; alive = false;
        if (rootRb != null) Destroy(rootRb);
        if (eyes != null) eyes.SetActive(false);
        LayerUtil.SetLayerRecursive(gameObject, LayerUtil.Corpse);

        AddBody(pelvis, null, 12f, 0, 0, 0, Vector3.up, Vector3.right);
        var pelvisRb = pelvis.GetComponent<Rigidbody>();
        AddBody(torso, pelvisRb, 22f, 35f, 30f, 25f, Vector3.up, Vector3.right);
        var torsoRb = torso.GetComponent<Rigidbody>();
        AddBody(head, torsoRb, 5f, 45f, 40f, 40f, Vector3.up, Vector3.right);
        AddBody(upperArmL, torsoRb, 3f, 75f, 60f, 35f, Vector3.down, Vector3.forward);
        AddBody(upperArmR, torsoRb, 3f, 75f, 60f, 35f, Vector3.down, Vector3.forward);
        AddBody(foreArmL, upperArmL.GetComponent<Rigidbody>(), 2f, 70f, 8f, 15f, Vector3.down, Vector3.right);
        AddBody(foreArmR, upperArmR.GetComponent<Rigidbody>(), 2f, 70f, 8f, 15f, Vector3.down, Vector3.right);
        AddBody(thighL, pelvisRb, 7f, 70f, 30f, 25f, Vector3.down, Vector3.right);
        AddBody(thighR, pelvisRb, 7f, 70f, 30f, 25f, Vector3.down, Vector3.right);
        AddBody(shinL, thighL.GetComponent<Rigidbody>(), 4f, 75f, 8f, 10f, Vector3.down, Vector3.right);
        AddBody(shinR, thighR.GetComponent<Rigidbody>(), 4f, 75f, 8f, 10f, Vector3.down, Vector3.right);

        Vector3 dir = hit.direction.sqrMagnitude > 0.01f ? hit.direction.normalized : -transform.forward;
        float impulse = Mathf.Clamp(hit.force, 1f, 40f) * 40f;
        if (hit.explosion) dir = (dir + Vector3.up * 0.6f).normalized;
        torsoRb.AddForceAtPosition(dir * impulse, hit.point == Vector3.zero ? torso.position : hit.point, ForceMode.Impulse);
        foreach (var rb in ragBodies) rb.AddForce(dir * impulse * 0.12f, ForceMode.Impulse);
    }

    public void PopHead(HitInfo hit)
    {
        if (BloodSystem.Instance == null) return;
        BloodSystem.Instance.Fountain(head, 2.2f);
        BloodSystem.Instance.Gibs(head.position, hit.direction * 4f, 5, 0.55f);
        head.localScale = Vector3.zero;
    }

    public void Gib(HitInfo hit)
    {
        alive = false; ragdolled = true;
        if (rootRb != null) Destroy(rootRb);
        Vector3 c = torso != null ? torso.position : transform.position + Vector3.up;
        Vector3 f = hit.direction.sqrMagnitude > 0.01f ? hit.direction.normalized * 7f : Vector3.up * 5f;
        if (BloodSystem.Instance != null) BloodSystem.Instance.Gibs(c, f, 14, 1.4f);
        model.gameObject.SetActive(false);
    }

    void ResetPose()
    {
        foreach (var rb in ragBodies) if (rb != null) { var j = rb.GetComponent<CharacterJoint>(); if (j != null) Destroy(j); Destroy(rb); }
        ragBodies.Clear();
        model.gameObject.SetActive(true);
        for (int i = 0; i < parts.Length; i++) { parts[i].localPosition = restPos[i]; parts[i].localRotation = restRot[i]; }
        head.localScale = headScale;
        LayerUtil.SetLayerRecursive(gameObject, LayerUtil.Zombie);
        if (GetComponent<Rigidbody>() == null) { rootRb = gameObject.AddComponent<Rigidbody>(); rootRb.isKinematic = true; }
        else rootRb = GetComponent<Rigidbody>();
        ragdolled = false;
    }
}
