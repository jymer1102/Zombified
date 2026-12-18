using System.Collections;
using UnityEngine;
using UnityEngine.AI;

/// <summary>
/// The boss's four special attacks, used one after the other (the order is shuffled) every ~7 seconds:
///   CLEAVER      the Butcher's cleaver: thrown, spins, bounces off walls and comes back (can cut you twice)
///   NET          the Warden's net: if it lands you can not move for 3 seconds (you can still turn and shoot)
///   TUNNEL       the Gravedigger: sinks into the ground, tunnels, and comes up 10 feet (3.05 m) BEHIND you
///   DEATH CLOUD  the Reaper: a black cloud from the mouth, 10 damage every second for 3 seconds
/// It also crawls: when you hide inside a building the boss gets down on its hands and knees, goes through the door and keeps chasing you.
/// Added automatically to the boss by ZombieAI (see ZombieAI.OnEnable).
/// </summary>
[RequireComponent(typeof(ZombieAI))]
public class BossSpecials : MonoBehaviour
{
    public float firstDelay = 4f, cooldown = 7f;

    ZombieAI ai; NavMeshAgent agent; ZombieHealth health; ZombieBody body;
    Transform player; PlayerMovement pm;
    float timer; int next; Coroutine running;
    Renderer[] rends; Collider[] cols;
    Transform modelT; Vector3 modelScale = Vector3.one; bool crawling;

    void Awake() { ai = GetComponent<ZombieAI>(); agent = GetComponent<NavMeshAgent>(); health = GetComponent<ZombieHealth>(); body = GetComponent<ZombieBody>(); }

    void OnEnable()
    {
        timer = firstDelay; next = Random.Range(0, 4); running = null; crawling = false;
        if (body != null && body.model != null) { modelT = body.model; modelScale = modelT.localScale; }
        if (ai != null) { ai.specialBusy = false; ai.speedMul = 1f; }
    }

    void OnDisable() { StopAllCoroutines(); running = null; Restore(); }

    void FindPlayer() { var p = GameObject.FindGameObjectWithTag("Player"); if (p != null) { player = p.transform; pm = p.GetComponent<PlayerMovement>(); } }

    void Restore()
    {
        if (rends != null) foreach (var r in rends) if (r != null) r.enabled = true;
        if (cols != null) foreach (var c in cols) if (c != null) c.enabled = true;
        if (agent != null && !health.IsDead && !agent.enabled) agent.enabled = true;
        if (ai != null) { ai.specialBusy = false; ai.speedMul = 1f; }
        SetCrawl(false);
    }

    void Update()
    {
        if (health == null || health.IsDead || GameManager.Instance == null || GameManager.Instance.isGameOver) return;
        if (player == null) { FindPlayer(); return; }
        if (running != null) return;

        UpdateCrawl();
        timer -= Time.deltaTime; if (timer > 0f || crawling) return;

        float d = Vector3.Distance(transform.position, player.position);
        Vector3 eye = transform.position + Vector3.up * 2.4f, tgt = player.position + Vector3.up * 1.3f;
        bool los = !Physics.Linecast(eye, tgt, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore);
        for (int i = 0; i < 4; i++)
        {
            int kind = (next + i) % 4;
            bool ok = kind == 0 ? (d > 5f && d < 24f && los) : kind == 1 ? (d > 4f && d < 22f && los) : kind == 2 ? (d > 5f && d < 45f) : (d > 4f && d < 18f && los);
            if (!ok) continue;
            next = (kind + 1) % 4; running = StartCoroutine(Run(kind)); return;
        }
        timer = 0.5f;
    }

    IEnumerator Run(int kind)
    {
        ai.specialBusy = true;
        if (agent != null && agent.enabled && agent.isOnNavMesh) agent.isStopped = true;
        if (kind == 0) yield return Cleaver(); else if (kind == 1) yield return Net(); else if (kind == 2) yield return Tunnel(); else yield return Cloud();
        ai.specialBusy = false; running = null; timer = cooldown * Random.Range(0.9f, 1.2f);
        if (agent != null && agent.enabled && agent.isOnNavMesh) agent.isStopped = false;
    }

    void Face(float speed)
    {
        Vector3 dir = player.position - transform.position; dir.y = 0f;
        if (dir.sqrMagnitude > 0.001f) transform.rotation = Quaternion.Slerp(transform.rotation, Quaternion.LookRotation(dir), Time.deltaTime * speed);
    }
    IEnumerator FaceFor(float seconds) { float t = 0f; while (t < seconds) { t += Time.deltaTime; Face(6f); yield return null; } }
    Vector3 HandPos() { return transform.position + Vector3.up * 2.3f + transform.forward * 0.7f; }
    void Say(float pitch) { var a = AudioManager.Instance; if (a != null) a.Play3DSFX(a.zombieAttackClip, transform.position, 1f, pitch); }

    // ------------------------------------------------------------------ the Butcher: rebounding cleaver
    IEnumerator Cleaver()
    {
        Say(0.55f); if (body != null) body.PlayAttack();
        yield return FaceFor(0.6f);
        var go = new GameObject("BossCleaver");
        var blade = ProceduralMesh.MakeBox("Blade", go.transform, Vector3.zero, new Vector3(0.38f, 0.2f, 0.03f), ZMaterials.Get(ZMaterials.Blade), false, 1f);
        ProceduralMesh.MakeBox("Handle", go.transform, new Vector3(-0.27f, 0f, 0f), new Vector3(0.18f, 0.04f, 0.04f), ZMaterials.Get(ZMaterials.Wood), false, 1f);
        Vector3 pos = HandPos(); go.transform.position = pos;
        Vector3 vel = ((player.position + Vector3.up * 1.1f) - pos).normalized * 19f;
        int bounces = 0; bool back = false, hit = false; float dist = 0f, t = 0f;
        while (t < 9f && !health.IsDead)
        {
            float dt = Time.deltaTime; t += dt; float step = vel.magnitude * dt;
            if (back)
            {
                Vector3 to = HandPos() - pos; if (to.magnitude < 1f) break; vel = to.normalized * 19f;
            }
            if (!back && Physics.Raycast(pos, vel.normalized, out RaycastHit h, step + 0.1f, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore))
            {
                vel = Vector3.Reflect(vel, h.normal) * 0.92f; pos = h.point + h.normal * 0.12f; bounces++;
                if (VfxHub.Instance != null) VfxHub.Instance.Emit(VfxHub.Instance.sparks, h.point, h.normal, 10, 3f, 9f, 70, 0.012f, 0.03f, 0.2f, 0.5f);
                var a = AudioManager.Instance; if (a != null && a.fleshImpactClips != null && a.fleshImpactClips.Length > 0) a.Play3DSFX(AudioManager.Pick(a.fleshImpactClips), pos, 0.8f, 1.8f);
                if (bounces >= 3) { back = true; hit = false; }
            }
            else { pos += vel * dt; dist += step; }
            if (pos.y < 0.15f) { pos.y = 0.15f; vel.y = Mathf.Abs(vel.y) * 0.8f; }
            if (!back && dist > 24f) { back = true; hit = false; }
            go.transform.position = pos; go.transform.rotation = Quaternion.LookRotation(vel.sqrMagnitude > 0.01f ? vel.normalized : Vector3.forward) * Quaternion.Euler(0, 0, t * 900f);
            Vector3 pp = player.position; Vector2 flat = new Vector2(pp.x - pos.x, pp.z - pos.z);
            if (!hit && flat.magnitude < 0.6f && pos.y > pp.y - 0.1f && pos.y < pp.y + 1.9f)
            {
                hit = true; if (GameManager.Instance != null) GameManager.Instance.TakeDamage(28);
                if (BloodSystem.Instance != null) BloodSystem.Instance.SpawnSplatDecal(new Vector3(pp.x, pp.y + 0.03f, pp.z), Vector3.up, 0.8f, true);
            }
            yield return null;
        }
        Destroy(go);
    }

    // ------------------------------------------------------------------ the Warden: the net
    IEnumerator Net()
    {
        Say(0.6f); if (body != null) body.PlayAttack();
        yield return FaceFor(0.7f);
        var go = new GameObject("BossNet"); var rope = ZMaterials.Get(ZMaterials.Wood);
        for (int i = -3; i <= 3; i++)   // a square net made of rope: 7 strands each way
        {
            ProceduralMesh.MakeBox("RopeV", go.transform, new Vector3(i * 0.16f, 0f, 0f), new Vector3(0.025f, 1f, 0.02f), rope, false, 1f);
            ProceduralMesh.MakeBox("RopeH", go.transform, new Vector3(0f, i * 0.16f, 0f), new Vector3(1f, 0.025f, 0.02f), rope, false, 1f);
        }
        Vector3 pos = HandPos(); go.transform.position = pos;
        float flat = Vector3.Distance(new Vector3(pos.x, 0, pos.z), new Vector3(player.position.x, 0, player.position.z));
        Vector3 aim = player.position + (pm != null ? pm.Velocity * (flat / 15f) * 0.55f : Vector3.zero) + Vector3.up * 1.0f;
        Vector3 vel = (aim - pos).normalized * 15f; float t = 0f;
        while (t < 3f && !health.IsDead)
        {
            float dt = Time.deltaTime; t += dt; Vector3 prev = pos; pos += vel * dt; vel.y -= 2f * dt;
            go.transform.position = pos; go.transform.localScale = Vector3.one * Mathf.Lerp(0.4f, 2.4f, Mathf.Clamp01(t / 0.5f));
            go.transform.rotation = Quaternion.LookRotation(vel.normalized) * Quaternion.Euler(0, 0, t * 170f);
            Vector3 pp = player.position;
            if (new Vector2(pp.x - pos.x, pp.z - pos.z).magnitude < 1.25f && pos.y > pp.y - 0.4f && pos.y < pp.y + 2.2f)
            {
                if (pm != null) pm.Root(3f);
                if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("NETTED! YOU CAN NOT MOVE", new Color(0.9f, 0.85f, 0.7f));
                if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner("TRAPPED", 3f, new Color(0.9f, 0.85f, 0.7f));
                if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.5f, 0.1f);
                break;
            }
            if (pos.y < 0.05f || Physics.Linecast(prev, pos, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore)) break;   // a miss: it flops to the ground
            yield return null;
        }
        Destroy(go);
    }

    // ------------------------------------------------------------------ the Gravedigger: tunnels and pops up behind you
    Vector3 PopSpot()
    {
        Vector3 behind = player.position - player.forward * 3.05f; behind.y = player.position.y;   // 10 feet behind
        if (NavMesh.SamplePosition(behind, out NavMeshHit hit, 3f, NavMesh.AllAreas)) return hit.position;
        return behind;
    }

    IEnumerator Tunnel()
    {
        Say(0.5f);
        if (rends == null) rends = GetComponentsInChildren<Renderer>(true);
        if (cols == null) cols = GetComponentsInChildren<Collider>(true);
        Vector3 start = transform.position; float t = 0f;
        if (agent != null) agent.enabled = false;
        while (t < 0.9f)   // sinks into the ground
        {
            t += Time.deltaTime; transform.position = start + Vector3.down * 2.6f * Mathf.SmoothStep(0f, 1f, t / 0.9f);
            if (VfxHub.Instance != null && Random.value < 0.5f) VfxHub.Instance.Emit(VfxHub.Instance.dust, new Vector3(start.x, 0.1f, start.z), Vector3.up, 3, 0.5f, 2.5f, 80, 0.3f, 0.8f, 0.6f, 1.2f);
            yield return null;
        }
        foreach (var r in rends) if (r != null) r.enabled = false;     // underground: you can not see it or shoot it
        foreach (var c in cols) if (c != null) c.enabled = false;
        Vector3 p = transform.position; float ut = 0f;
        while (ut < 3.2f && !health.IsDead)
        {
            ut += Time.deltaTime; Vector3 tgt = PopSpot(); tgt.y = p.y;
            Vector3 to = tgt - p; to.y = 0f; float l = to.magnitude;
            p += to.normalized * Mathf.Min(l, 12f * Time.deltaTime); transform.position = p;
            if (VfxHub.Instance != null && Random.value < 0.4f) VfxHub.Instance.Emit(VfxHub.Instance.dust, new Vector3(p.x, 0.1f, p.z), Vector3.up, 2, 0.4f, 1.6f, 70, 0.25f, 0.6f, 0.5f, 1f);   // the ground heaves above it
            if (ut > 1.4f && l < 0.5f) break;
            yield return null;
        }
        Vector3 pop = PopSpot(); transform.position = new Vector3(pop.x, p.y, pop.z);
        foreach (var r in rends) if (r != null) r.enabled = true;
        foreach (var c in cols) if (c != null) c.enabled = true;
        Vector3 dirToPlayer = player.position - transform.position; dirToPlayer.y = 0f; if (dirToPlayer.sqrMagnitude > 0.01f) transform.rotation = Quaternion.LookRotation(dirToPlayer);
        if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(1.0f, 0.08f);
        if (VfxHub.Instance != null) VfxHub.Instance.Emit(VfxHub.Instance.dust, new Vector3(pop.x, 0.2f, pop.z), Vector3.up, 14, 1f, 4f, 80, 0.8f, 1.7f, 0.8f, 1.6f);
        Say(0.55f);
        t = 0f; Vector3 low = transform.position; Vector3 top = new Vector3(pop.x, pop.y, pop.z); bool hurt = false;
        while (t < 0.55f)   // bursts out of the ground
        {
            t += Time.deltaTime; transform.position = Vector3.Lerp(low, top, Mathf.Sqrt(Mathf.Clamp01(t / 0.55f)));
            if (!hurt && t > 0.22f) { hurt = true; if (Vector3.Distance(new Vector3(player.position.x, 0, player.position.z), new Vector3(pop.x, 0, pop.z)) < 2.6f && GameManager.Instance != null) GameManager.Instance.TakeDamage(Mathf.RoundToInt(ai.attackDamage * 0.8f)); }
            yield return null;
        }
        if (agent != null) { agent.enabled = true; if (NavMesh.SamplePosition(top, out NavMeshHit hit, 3f, NavMesh.AllAreas)) agent.Warp(hit.position); }
        ai.Aggro();
    }

    // ------------------------------------------------------------------ the Reaper: death cloud
    IEnumerator Cloud()
    {
        Say(0.5f); yield return FaceFor(0.9f);
        Vector3 pos = transform.position + Vector3.up * 2.6f + transform.forward * 0.5f;
        Vector3 vel = ((player.position + Vector3.up * 1.0f) - pos).normalized * 10f; float t = 0f; bool hit = false;
        while (t < 2.8f && !health.IsDead)
        {
            float dt = Time.deltaTime; t += dt; Vector3 prev = pos; float r = Mathf.Min(2f, 0.5f + t * 1.2f);
            pos += vel * dt; vel *= 1f - 0.18f * dt; if (pos.y < 0.5f) { pos.y = 0.5f; vel.y = Mathf.Abs(vel.y); }
            if (VfxHub.Instance != null) VfxHub.Instance.Emit(VfxHub.Instance.smoke, pos, Vector3.up, 8, 0f, 1.2f, 180, r * 0.9f, r * 1.7f, 0.9f, 1.7f);
            Vector3 pp = player.position;
            if (!hit && new Vector2(pp.x - pos.x, pp.z - pos.z).magnitude < r + 0.4f && pos.y > pp.y - 1.2f && pos.y < pp.y + 3.2f) { hit = true; StartCoroutine(Poison()); break; }
            if (Physics.Linecast(prev, pos, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore)) break;
            yield return null;
        }
    }

    /// <summary>10 damage every second for 3 seconds (armor does not help against gas)</summary>
    IEnumerator Poison()
    {
        if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("DEATH CLOUD: 10 DAMAGE A SECOND", new Color(0.6f, 0.7f, 0.5f));
        for (int i = 0; i < 3; i++)
        {
            yield return new WaitForSeconds(1f);
            if (GameManager.Instance == null || GameManager.Instance.isGameOver) yield break;
            GameManager.Instance.TakeDamage(10, true);
        }
    }

    // ------------------------------------------------------------------ crawling through the door after you
    bool PlayerInsideBuilding()
    {
        // a roof (or an upper floor) above the player's head within 7 m = inside a building
        return Physics.Raycast(player.position + Vector3.up * 1.6f, Vector3.up, 7f, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore);
    }

    void UpdateCrawl()
    {
        float d = Vector3.Distance(transform.position, player.position);
        bool want = d < 40f && PlayerInsideBuilding();
        if (!want)
        {
            // stay down until it is back out in the open: no roof above the boss either
            if (crawling && !Physics.Raycast(transform.position + Vector3.up * 1.2f, Vector3.up, 6f, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore)) SetCrawl(false);
            return;
        }
        if (!crawling) SetCrawl(true);
    }

    void SetCrawl(bool on)
    {
        if (crawling == on) return; crawling = on;
        if (modelT != null) modelT.localScale = on ? new Vector3(modelScale.x * 1.1f, modelScale.y * 0.55f, modelScale.z * 1.15f) : modelScale;   // down on its hands and knees: it fits through the door
        if (ai != null) ai.speedMul = on ? 0.7f : 1f;
        if (on && HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.ShowPopup("IT IS CRAWLING IN AFTER YOU", new Color(0.9f, 0.4f, 0.3f));
    }
}
