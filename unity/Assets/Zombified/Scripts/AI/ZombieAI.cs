using UnityEngine;
using UnityEngine.AI;

[RequireComponent(typeof(NavMeshAgent))]
public class ZombieAI : MonoBehaviour
{
    public enum AIState { Idle, Patrol, Investigate, Chase, Attack, Flinch, Dead }

    [Header("State Machine")]
    public AIState currentState = AIState.Idle;

    [Header("Detection Settings")]
    public float lookRadius = 24f;
    [Tooltip("Sight radius when crouching in darkness (true stealth).")]
    public float stealthLookRadius = 4f;
    [Tooltip("Sight radius when crouching but lit up.")]
    public float litCrouchLookRadius = 10f;
    public float fieldOfView = 120f;
    public float hearWalk = 8f, hearSprint = 17f, hearCrouch = 2.5f, headlampHearBonus = 3f;
    public float attackRadius = 1.9f;
    public float patrolRadius = 12f;

    [Header("Combat")]
    public int attackDamage = 14;
    public float attackRate = 1.5f;
    public float attackWindup = 0.45f;

    [Header("Movement")]
    public float patrolSpeed = 0.9f;
    public float chaseSpeed = 2.7f;

    [Header("Flinch")]
    public float flinchDuration = 0.35f;
    public float flinchImmunityWindow = 0.9f;
    public float flinchMinDamage = 20f;

    [HideInInspector] public bool specialBusy;     // true while a boss special attack runs (BossSpecials): the normal chase / attack logic pauses
    [HideInInspector] public float speedMul = 1f;  // 0.7 while a boss crawls through a door

    NavMeshAgent agent; ZombieHealth health; ZombieBody body;
    Transform playerTarget; PlayerMovement playerMovement; HeadlampController lamp;
    Vector3 patrolTarget, investigatePos, lastKnownPos;
    float attackTimer, windupTimer, flinchTimer, flinchImmunity, senseTimer, groanTimer, lostTimer, investigateTimer, repathTimer;
    bool winding, sensedNow;
    static int sensePhase;

    public bool IsMoving { get { return agent != null && agent.enabled && agent.isOnNavMesh && agent.velocity.sqrMagnitude > 0.15f; } }
    public float CurrentSpeed { get { return agent != null && agent.enabled ? agent.velocity.magnitude : 0f; } }

    void Awake()
    {
        agent = GetComponent<NavMeshAgent>(); health = GetComponent<ZombieHealth>(); body = GetComponent<ZombieBody>();
    }

    void OnEnable()
    {
        float scale = 1f; float spd = 2.7f; int dmg = 14;
        var tier = health != null ? health.tier : ZombieHealth.ZombieTier.Regular;
        if (tier == ZombieHealth.ZombieTier.Strong) { scale = 1.2f; spd = 3.1f; dmg = 22; }
        else if (tier == ZombieHealth.ZombieTier.Boss) { scale = 1.6f; spd = 3.5f; dmg = 38; attackRadius = 2.4f; }
        else if (tier == ZombieHealth.ZombieTier.Crawler) { scale = 0.9f; spd = 3.45f; dmg = 11; attackRadius = 1.5f; }   // eight limbs, low, a little faster than a walker
        else attackRadius = 1.9f;
        float lvl = GameManager.Instance != null ? GameManager.Instance.currentLevel : 1;
        chaseSpeed = spd * Random.Range(0.88f, 1.18f) * (1f + 0.04f * (lvl - 1));
        attackDamage = dmg;
        agent.enabled = true;
        agent.radius = 0.38f * scale; agent.height = 1.9f * scale; agent.speed = patrolSpeed; agent.acceleration = 9f; agent.angularSpeed = 220f;
        agent.stoppingDistance = attackRadius * 0.7f; agent.avoidancePriority = Random.Range(25, 75);
        agent.obstacleAvoidanceType = ObstacleAvoidanceType.LowQualityObstacleAvoidance;

        specialBusy = false; speedMul = 1f;
        { var bs = GetComponent<BossSpecials>(); if (tier == ZombieHealth.ZombieTier.Boss) { if (bs == null) bs = gameObject.AddComponent<BossSpecials>(); bs.enabled = true; } else if (bs != null) bs.enabled = false; }
        currentState = AIState.Idle; attackTimer = 0.5f; flinchTimer = 0f; flinchImmunity = 0f; winding = false; lostTimer = 0f;
        groanTimer = Random.Range(2f, 6f); senseTimer = (sensePhase++ % 8) * 0.02f;
        FindPlayerTarget();
        if (!NoiseSystem.Listeners.Contains(this)) NoiseSystem.Listeners.Add(this);
    }

    void OnDisable() { NoiseSystem.Listeners.Remove(this); }

    void FindPlayerTarget()
    {
        var p = GameObject.FindGameObjectWithTag("Player");
        if (p != null) { playerTarget = p.transform; playerMovement = p.GetComponent<PlayerMovement>(); lamp = p.GetComponentInChildren<HeadlampController>(); }
    }

    bool CanAct() { return agent != null && agent.enabled && agent.isOnNavMesh; }
    void Go(Vector3 p, float speed) { if (!CanAct()) return; agent.isStopped = false; agent.speed = speed; agent.SetDestination(p); }
    void Halt() { if (CanAct()) { agent.isStopped = true; } }

    void Update()
    {
        if (currentState == AIState.Dead) return;
        if (GameManager.Instance != null && GameManager.Instance.isGameOver) { Halt(); return; }
        if (specialBusy) return;
        if (playerTarget == null) { FindPlayerTarget(); if (playerTarget == null) return; }

        float dt = Time.deltaTime;
        if (attackTimer > 0) attackTimer -= dt;
        if (flinchImmunity > 0) flinchImmunity -= dt;

        senseTimer -= dt;
        if (senseTimer <= 0f) { senseTimer = 0.14f; sensedNow = Sense(); if (sensedNow) lastKnownPos = playerTarget.position; }

        groanTimer -= dt;
        if (groanTimer <= 0f && (currentState == AIState.Chase || currentState == AIState.Patrol || currentState == AIState.Investigate))
        {
            groanTimer = Random.Range(4f, 9f);
            var a = AudioManager.Instance;
            if (a != null) a.Play3DSFX(AudioManager.Pick(a.zombieGroanClips), transform.position, 1f, health != null && health.tier == ZombieHealth.ZombieTier.Boss ? 0.65f : Random.Range(0.85f, 1.15f));
        }

        switch (currentState)
        {
            case AIState.Idle: Idle(); break;
            case AIState.Patrol: Patrol(); break;
            case AIState.Investigate: Investigate(dt); break;
            case AIState.Chase: Chase(dt); break;
            case AIState.Attack: Attack(dt); break;
            case AIState.Flinch: FlinchState(dt); break;
        }
    }

    // ---------- senses ----------
    float EffectiveSightRadius()
    {
        if (playerMovement == null || !playerMovement.IsCrouching) return lookRadius;
        float light = AmbientLightDetector.Instance != null ? AmbientLightDetector.Instance.GetLightLevel() : 0.5f;
        return Mathf.Lerp(stealthLookRadius, litCrouchLookRadius, light);
    }

    bool Sense()
    {
        Vector3 eye = transform.position + Vector3.up * 1.6f, tgt = playerTarget.position + Vector3.up * 1.3f;
        Vector3 to = tgt - eye; float dist = to.magnitude;

        float hear = hearWalk;
        if (playerMovement != null)
        {
            if (playerMovement.IsSprinting) hear = hearSprint;
            else if (playerMovement.IsCrouching) hear = hearCrouch;
            else if (!playerMovement.IsMoving) hear = 2.5f;
        }
        if (lamp != null && lamp.IsHeadlampActive()) hear += headlampHearBonus;
        if (dist <= hear) return true;

        if (dist > EffectiveSightRadius()) return false;
        Vector3 flat = new Vector3(to.x, 0, to.z);
        if (flat.sqrMagnitude < 0.01f) return true;
        if (Vector3.Angle(transform.forward, flat) > fieldOfView * 0.5f) return false;
        return !Physics.Linecast(eye, tgt, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore);
    }

    public void Alert(Vector3 position)
    {
        if (currentState == AIState.Dead || currentState == AIState.Chase || currentState == AIState.Attack || currentState == AIState.Flinch) return;
        investigatePos = position; investigateTimer = 0f; currentState = AIState.Investigate; Go(position, chaseSpeed * 0.75f);
    }

    /// <summary>Called when this zombie is shot - it always knows where you are.</summary>
    public void Aggro()
    {
        if (currentState == AIState.Dead) return;
        if (playerTarget != null) lastKnownPos = playerTarget.position;
        if (currentState != AIState.Attack && currentState != AIState.Flinch) currentState = AIState.Chase;
        lostTimer = 0f;
    }

    // ---------- states ----------
    void Idle()
    {
        Halt();
        if (sensedNow) { currentState = AIState.Chase; return; }
        if (Random.value < 0.4f * Time.deltaTime) { ChooseNewPatrolPoint(); currentState = AIState.Patrol; }
    }

    void Patrol()
    {
        if (sensedNow) { currentState = AIState.Chase; return; }
        if (CanAct() && !agent.pathPending && agent.remainingDistance <= agent.stoppingDistance + 0.3f) currentState = AIState.Idle;
    }

    void Investigate(float dt)
    {
        if (sensedNow) { currentState = AIState.Chase; return; }
        if (CanAct() && !agent.pathPending && agent.remainingDistance <= 1.5f)
        {
            Halt(); investigateTimer += dt;
            transform.Rotate(0f, 40f * dt, 0f);
            if (investigateTimer > 3.5f) { ChooseNewPatrolPoint(); currentState = AIState.Patrol; }
        }
    }

    void Chase(float dt)
    {
        if (sensedNow) lostTimer = 0f; else lostTimer += dt;
        // Once a zombie is on your trail it stays on it - through doors and up and down stairs - for ~14 s after it last saw or heard you.
        // Only a player who goes quiet (crouched, headlamp off) can shake it off.
        bool stealthy = playerMovement != null && playerMovement.IsCrouching && (lamp == null || !lamp.IsHeadlampActive());
        bool tracking = !sensedNow && !stealthy && lostTimer < 14f && Vector3.Distance(transform.position, playerTarget.position) < 45f;
        if (tracking) lastKnownPos = playerTarget.position;
        Vector3 target = (sensedNow || tracking) ? playerTarget.position : lastKnownPos;

        repathTimer -= dt;
        if (repathTimer <= 0f) { repathTimer = 0.18f; Go(target, chaseSpeed * speedMul); }

        float d = Vector3.Distance(transform.position, playerTarget.position);
        if (d <= attackRadius && sensedNow) { currentState = AIState.Attack; winding = false; return; }
        if (lostTimer > (stealthy ? 6f : 16f)) { investigatePos = lastKnownPos; investigateTimer = 0f; currentState = AIState.Investigate; Go(investigatePos, chaseSpeed * 0.7f); }
    }

    void Attack(float dt)
    {
        Halt();
        Vector3 dir = playerTarget.position - transform.position; dir.y = 0f;
        if (dir.sqrMagnitude > 0.001f) transform.rotation = Quaternion.Slerp(transform.rotation, Quaternion.LookRotation(dir), dt * 8f);
        float d = Vector3.Distance(transform.position, playerTarget.position);

        if (winding)
        {
            windupTimer -= dt;
            if (windupTimer <= 0f)
            {
                winding = false;
                if (d <= attackRadius * 1.3f) DealDamage();
            }
            return;
        }
        if (d > attackRadius * 1.25f) { currentState = AIState.Chase; return; }
        if (attackTimer <= 0f)
        {
            attackTimer = attackRate; winding = true; windupTimer = attackWindup;
            if (body != null) body.PlayAttack();
            var a = AudioManager.Instance;
            if (a != null) a.Play3DSFX(a.zombieAttackClip, transform.position, 1f, Random.Range(0.85f, 1.1f));
        }
    }

    void DealDamage()
    {
        if (GameManager.Instance != null) GameManager.Instance.TakeDamage(attackDamage);
        if (BloodSystem.Instance != null && playerTarget != null)
            VfxHub.Instance?.Emit(VfxHub.Instance.mist, playerTarget.position + Vector3.up * 1.2f, -transform.forward, 3, 0.2f, 0.8f, 40, 0.2f, 0.4f, 0.4f, 0.8f);
    }

    public void TriggerFlinch(float damage)
    {
        if (currentState == AIState.Dead || currentState == AIState.Flinch || flinchImmunity > 0f) return;
        if (health != null && health.tier == ZombieHealth.ZombieTier.Boss && damage < 60f) return;
        if (damage < flinchMinDamage) return;
        if (currentState == AIState.Attack && winding) { winding = false; attackTimer = Mathf.Max(attackTimer, 0.6f); }
        currentState = AIState.Flinch; flinchTimer = flinchDuration; Halt();
    }

    void FlinchState(float dt)
    {
        flinchTimer -= dt;
        if (flinchTimer <= 0f) { flinchImmunity = flinchImmunityWindow; currentState = AIState.Chase; lastKnownPos = playerTarget.position; }
    }

    public void OnDeath()
    {
        currentState = AIState.Dead; winding = false;
        if (agent != null && agent.enabled) { if (agent.isOnNavMesh) agent.isStopped = true; agent.enabled = false; }
        NoiseSystem.Listeners.Remove(this);
    }

    void ChooseNewPatrolPoint()
    {
        Vector3 random = transform.position + Random.insideUnitSphere * patrolRadius; random.y = transform.position.y;
        if (NavMesh.SamplePosition(random, out NavMeshHit hit, patrolRadius, NavMesh.AllAreas)) { patrolTarget = hit.position; Go(patrolTarget, patrolSpeed); }
    }
}
