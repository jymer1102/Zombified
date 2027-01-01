using UnityEngine;
using Project.Interfaces;

public class ZombieHealth : MonoBehaviour, IDamageable, IHitReceiver
{
    public enum ZombieTier { Regular, Strong, Boss, Crawler }

    [Header("Tier Settings")]
    public ZombieTier tier = ZombieTier.Regular;
    public float regularHealth = 100f;
    public float strongHealth = 240f;
    public float bossHealth = 900f;
    public float corpseLifetime = 20f;

    float maxHealth, currentHealth, bleedTimer;
    ZombieAI ai; ZombieBody body;
    public bool IsDead { get; private set; }

    void Awake() { ai = GetComponent<ZombieAI>(); body = GetComponent<ZombieBody>(); }

    void OnEnable()
    {
        CancelInvoke();
        maxHealth = tier == ZombieTier.Boss ? bossHealth : tier == ZombieTier.Strong ? strongHealth : tier == ZombieTier.Crawler ? regularHealth * 0.7f : regularHealth;
        currentHealth = maxHealth; IsDead = false; bleedTimer = 0f;
    }

    public bool WouldDie(float incomingDamage) { return !IsDead && currentHealth - incomingDamage <= 0f; }
    public float GetHealthPercentage() { return maxHealth > 0 ? currentHealth / maxHealth : 0f; }

    public void TakeDamage(float damageAmount)
    {
        ApplyHit(new HitInfo { damage = damageAmount, point = transform.position + Vector3.up * 1.2f, normal = Vector3.up, direction = Vector3.up, zone = BodyZone.Torso, force = 2f });
    }

    public bool ApplyHit(HitInfo hit)
    {
        if (IsDead) return false;
        currentHealth -= hit.damage;
        bool killed = currentHealth <= 0f;

        if (!hit.explosion && BloodSystem.Instance != null)
            BloodSystem.Instance.Hit(hit.point, hit.normal, hit.direction, hit.damage, hit.zone, killed);

        if (HitFeedbackManager.Instance != null) HitFeedbackManager.Instance.SpawnDamageNumber(hit.point, hit.damage, hit.zone == BodyZone.Head);
        if (ai != null) ai.Aggro();
        if (killed) Die(hit);
        else
        {
            if (ai != null) ai.TriggerFlinch(hit.damage);
            if (body != null) body.PlayFlinch(hit.direction, hit.zone);
        }
        return killed;
    }

    void Die(HitInfo hit)
    {
        IsDead = true;
        bool headshot = hit.zone == BodyZone.Head && !hit.explosion;
        if (GameManager.Instance != null) GameManager.Instance.RegisterKill(tier, headshot);
        if (AudioManager.Instance != null) AudioManager.Instance.Play3DSFX(AudioManager.Instance.zombieDeathClip, transform.position, 1f, tier == ZombieTier.Boss ? 0.7f : Random.Range(0.9f, 1.1f));
        if (ai != null) ai.OnDeath();

        bool gib = hit.explosion && hit.damage >= maxHealth * 0.65f && tier != ZombieTier.Boss;
        if (gib && body != null)
        {
            body.Gib(hit);
            Invoke(nameof(Despawn), 0.3f);
        }
        else
        {
            if (body != null)
            {
                body.EnterRagdoll(hit);
                if (headshot && hit.damage >= 45f && tier != ZombieTier.Boss) body.PopHead(hit);
            }
            Invoke(nameof(MakePool), 1.0f);
            Invoke(nameof(Despawn), corpseLifetime);
        }
    }

    void MakePool()
    {
        if (BloodSystem.Instance == null) return;
        Vector3 p = body != null && body.torso != null ? body.torso.position : transform.position;
        BloodSystem.Instance.PoolAt(p, tier == ZombieTier.Boss ? 2.4f : 1.5f);
    }

    void Despawn() { gameObject.SetActive(false); }

    void Update()
    {
        // wounded zombies leave a blood trail
        if (IsDead || currentHealth > maxHealth * 0.55f || ai == null || !ai.IsMoving) return;
        bleedTimer -= Time.deltaTime;
        if (bleedTimer <= 0f && BloodSystem.Instance != null)
        {
            bleedTimer = Random.Range(0.6f, 1.1f);
            if (Physics.Raycast(transform.position + Vector3.up * 0.5f, Vector3.down, out RaycastHit h, 2f, LayerUtil.ParticleWorldMask(), QueryTriggerInteraction.Ignore))
                BloodSystem.Instance.SpawnSplatDecal(h.point, h.normal, Random.Range(0.15f, 0.35f), true);
        }
    }
}
