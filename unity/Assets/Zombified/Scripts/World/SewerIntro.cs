using System.Collections;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// THE GAME STARTS IN THE SEWER. On level 1 you wake up in a small sewer chamber below the street, next to a dying survivor.
/// Press E to talk to him: he struggles to get his last words out and dies at the end. Then you climb the ladder and push the heavy
/// manhole cover open (it scrapes and strains, three tries) to get out onto the street. Zombies only start to spawn once you are out.
/// (The web version has the full sewer network with tunnels and sewer zombies; this is the intro chamber of it.)
/// </summary>
public class SewerIntro : MonoBehaviour
{
    public static bool Active { get; private set; }

    // where everything is: the chamber is 10 m under the street next to the player start, the manhole is on the surface above the ladder
    static readonly Vector3 Centre = new Vector3(2f, -10f, -42f);
    static readonly Vector3 ManholePos = new Vector3(2f, 0f, -43.6f);
    const float FloorY = -10f, CeilY = -5.6f;

    GameObject player; PlayerMovement pm; CharacterController cc; Transform cam;
    Transform cover, survivor, head, torso; GameObject hole;
    bool coverOpen, coverBusy, talked, dead, climbing;
    Text subtitle; Image fade;
    float breathT;

    public static void Begin(GameObject playerGo, LevelGenerator gen)
    {
        if (playerGo == null) return;
        var go = new GameObject("SewerIntro"); var s = go.AddComponent<SewerIntro>(); s.Setup(playerGo);
    }

    // ------------------------------------------------------------------ building the chamber
    GameObject B(string name, Vector3 center, Vector3 size, string mat, bool collider = true, Transform parent = null)
    {
        var o = ProceduralMesh.MakeBox(name, parent != null ? parent : transform, Vector3.zero, size, ZMaterials.Get(mat), collider, 2f);
        o.transform.position = center; return o;
    }

    void Setup(GameObject playerGo)
    {
        player = playerGo; pm = player.GetComponent<PlayerMovement>(); cc = player.GetComponent<CharacterController>();
        cam = pm != null && pm.cameraPivot != null ? pm.cameraPivot : player.transform;
        Active = true;
        float cx = Centre.x, cz = Centre.z, h = CeilY - FloorY;
        B("SewerFloor", new Vector3(cx, FloorY - 0.2f, cz), new Vector3(12f, 0.4f, 10f), ZMaterials.ConcreteDark);
        B("SewerWallN", new Vector3(cx, FloorY + h / 2, cz - 5.2f), new Vector3(12.8f, h, 0.4f), ZMaterials.Brick);
        B("SewerWallS", new Vector3(cx, FloorY + h / 2, cz + 5.2f), new Vector3(12.8f, h, 0.4f), ZMaterials.Brick);
        B("SewerWallW", new Vector3(cx - 6.2f, FloorY + h / 2, cz), new Vector3(0.4f, h, 10f), ZMaterials.Brick);
        B("SewerWallE", new Vector3(cx + 6.2f, FloorY + h / 2, cz), new Vector3(0.4f, h, 10f), ZMaterials.Brick);
        // ceiling with a square hole under the manhole
        Vector3 m = new Vector3(ManholePos.x, 0, ManholePos.z); float hs = 0.45f, ty = CeilY + 0.2f;
        B("SewerCeilW", new Vector3((cx - 6f + m.x - hs) / 2, ty, cz), new Vector3(m.x - hs - (cx - 6f), 0.4f, 10f), ZMaterials.ConcreteDark);
        B("SewerCeilE", new Vector3((m.x + hs + cx + 6f) / 2, ty, cz), new Vector3(cx + 6f - (m.x + hs), 0.4f, 10f), ZMaterials.ConcreteDark);
        B("SewerCeilN", new Vector3(m.x, ty, (cz - 5f + m.z - hs) / 2), new Vector3(hs * 2, 0.4f, m.z - hs - (cz - 5f)), ZMaterials.ConcreteDark);
        B("SewerCeilS", new Vector3(m.x, ty, (m.z + hs + cz + 5f) / 2), new Vector3(hs * 2, 0.4f, cz + 5f - (m.z + hs)), ZMaterials.ConcreteDark);
        // the shaft up to the street and the ladder on its north wall
        float sh = 0f - CeilY + 0.4f, sy = CeilY - 0.4f + sh / 2;
        B("ShaftN", new Vector3(m.x, sy, m.z - hs - 0.1f), new Vector3(hs * 2 + 0.4f, sh, 0.2f), ZMaterials.Brick, false);
        B("ShaftS", new Vector3(m.x, sy, m.z + hs + 0.1f), new Vector3(hs * 2 + 0.4f, sh, 0.2f), ZMaterials.Brick, false);
        B("ShaftW", new Vector3(m.x - hs - 0.1f, sy, m.z), new Vector3(0.2f, sh, hs * 2), ZMaterials.Brick, false);
        B("ShaftE", new Vector3(m.x + hs + 0.1f, sy, m.z), new Vector3(0.2f, sh, hs * 2), ZMaterials.Brick, false);
        float lz = m.z - hs + 0.05f;
        foreach (float dx in new[] { -0.2f, 0.2f }) B("Rail", new Vector3(m.x + dx, (FloorY + 0.1f + 0f) / 2f, lz), new Vector3(0.04f, -FloorY - 0.1f, 0.05f), ZMaterials.Metal, false);
        for (float y = FloorY + 0.4f; y < -0.1f; y += 0.3f) B("Rung", new Vector3(m.x, y, lz + 0.01f), new Vector3(0.44f, 0.035f, 0.04f), ZMaterials.Metal, false);
        var ladder = new GameObject("LadderUse"); ladder.transform.SetParent(transform, false); ladder.transform.position = new Vector3(m.x, FloorY + 1f, m.z + 0.5f);
        var lc = ladder.AddComponent<BoxCollider>(); lc.size = new Vector3(1.6f, 2f, 1.6f); lc.isTrigger = true; ladder.AddComponent<SewerLadder>().owner = this;
        // lights: two caged bulbs and a dim lantern by the survivor
        HDLights.Create("SewerLampA", LightType.Point, transform, new Vector3(cx - 2f, CeilY - 0.4f, cz + 2f), new Color(1f, 0.74f, 0.42f), 1400f, 12f, false);
        HDLights.Create("SewerLampB", LightType.Point, transform, new Vector3(cx + 2.5f, CeilY - 0.4f, cz - 1f), new Color(1f, 0.74f, 0.42f), 1100f, 12f, false);
        B("BulbA", new Vector3(cx - 2f, CeilY - 0.1f, cz + 2f), new Vector3(0.22f, 0.07f, 0.22f), ZMaterials.BulbWarm, false);
        B("BulbB", new Vector3(cx + 2.5f, CeilY - 0.1f, cz - 1f), new Vector3(0.22f, 0.07f, 0.22f), ZMaterials.BulbWarm, false);
        // pipes along the ceiling and some rubble so the room is not empty
        var pipe = ProceduralMesh.MakeMesh("Pipe", transform, ProceduralMesh.Cylinder, new Vector3(cx, CeilY - 0.45f, cz - 4.5f), new Vector3(0.25f, 6f, 0.25f), ZMaterials.Get(ZMaterials.Rust), Quaternion.Euler(0, 0, 90));
        B("Crate", new Vector3(cx + 4.6f, FloorY + 0.4f, cz + 3.8f), new Vector3(0.9f, 0.8f, 0.9f), ZMaterials.Crate);
        B("Barrel", new Vector3(cx - 5.2f, FloorY + 0.45f, cz + 3.6f), new Vector3(0.6f, 0.9f, 0.6f), ZMaterials.BarrelGray);

        BuildSurvivor(); BuildManhole();

        // start position: a few metres from him, facing him
        Vector3 start = new Vector3(cx + 2.2f, FloorY + 0.05f, cz + 1.4f);
        Teleport(start); player.transform.rotation = Quaternion.LookRotation(Vector3.Scale(survivor.position - start, new Vector3(1, 0, 1)).normalized);
        BuildUi();
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner("THE SEWERS", 3f, new Color(0.6f, 0.7f, 0.55f));
    }

    void Teleport(Vector3 p) { if (cc != null) cc.enabled = false; player.transform.position = p; if (cc != null) cc.enabled = true; }

    void BuildSurvivor()
    {
        var root = new GameObject("DyingSurvivor"); root.transform.SetParent(transform, false);
        Vector3 pos = new Vector3(Centre.x - 3.2f, FloorY, Centre.z - 4.5f);   // sitting against the north wall
        root.transform.position = pos; survivor = root.transform;
        var jacket = ZMaterials.Get(ZMaterials.Cloth); var pants = ZMaterials.Get(ZMaterials.Pants); var skin = ZMaterials.Get(ZMaterials.Skin); var boot = ZMaterials.Get(ZMaterials.Rubber);
        ProceduralMesh.MakeBox("Hips", root.transform, new Vector3(0, 0.16f, 0.2f), new Vector3(0.46f, 0.2f, 0.3f), pants, false, 0.6f);
        foreach (float s in new[] { -1f, 1f })
        {
            ProceduralMesh.MakeBox("Thigh", root.transform, new Vector3(0.12f * s, 0.1f, 0.58f), new Vector3(0.17f, 0.17f, 0.52f), pants, false, 0.6f);
            ProceduralMesh.MakeBox("Shin", root.transform, new Vector3(0.14f * s, 0.09f, 1.06f), new Vector3(0.15f, 0.15f, 0.5f), pants, false, 0.6f);
            ProceduralMesh.MakeBox("Boot", root.transform, new Vector3(0.15f * s, 0.08f, 1.4f), new Vector3(0.17f, 0.12f, 0.3f), boot, false, 0.6f);
        }
        var tp = new GameObject("Torso").transform; tp.SetParent(root.transform, false); tp.localPosition = new Vector3(0, 0.26f, 0.12f); tp.localRotation = Quaternion.Euler(-7f, 0, 0); torso = tp;
        ProceduralMesh.MakeBox("Chest", tp, new Vector3(0, 0.3f, 0), new Vector3(0.5f, 0.6f, 0.28f), jacket, false, 0.6f);
        ProceduralMesh.MakeBox("Rig", tp, new Vector3(0, 0.34f, 0.16f), new Vector3(0.46f, 0.34f, 0.06f), ZMaterials.Get(ZMaterials.GunPolymer), false, 0.6f);
        var hp = new GameObject("Head").transform; hp.SetParent(tp, false); hp.localPosition = new Vector3(0, 0.72f, 0.02f); hp.localRotation = Quaternion.Euler(6f, 0, 20f); head = hp;
        ProceduralMesh.MakeMesh("Skull", hp, ProceduralMesh.Sphere, new Vector3(0, 0.1f, 0), new Vector3(0.23f, 0.26f, 0.25f), skin);
        foreach (float s in new[] { -1f, 1f })
        {
            var arm = new GameObject("Arm").transform; arm.SetParent(tp, false); arm.localPosition = new Vector3(0.3f * s, 0.52f, 0);
            arm.localRotation = s < 0 ? Quaternion.Euler(-40f, 0, 12f) : Quaternion.Euler(6f, 0, -20f);
            ProceduralMesh.MakeMesh("Upper", arm, ProceduralMesh.Capsule, new Vector3(0, -0.18f, 0), new Vector3(0.12f, 0.18f, 0.12f), jacket);
            ProceduralMesh.MakeMesh("Hand", arm, ProceduralMesh.Sphere, new Vector3(0, s < 0 ? -0.42f : -0.5f, s < 0 ? 0.1f : 0.04f), new Vector3(0.09f, 0.1f, 0.08f), skin);
        }
        // he is bleeding badly: a pool that keeps growing, and smears on the floor where he dragged himself to the wall
        if (BloodSystem.Instance != null)
        {
            BloodSystem.Instance.PoolAt(pos + new Vector3(0.1f, 0.05f, 0.55f), 2.6f);
            for (int i = 0; i < 5; i++) BloodSystem.Instance.SpawnSplatDecal(pos + new Vector3(Random.Range(-0.5f, 1.8f), 0.05f, Random.Range(0.2f, 2.8f)), Vector3.up, Random.Range(0.3f, 0.7f), true);
        }
        var lamp = HDLights.Create("Lantern", LightType.Point, root.transform, new Vector3(0.9f, 0.4f, 1.0f), new Color(1f, 0.7f, 0.4f), 500f, 7f, false);
        var fl = lamp.gameObject.AddComponent<FlickeringLight>(); fl.lightSource = lamp; fl.style = FlickeringLight.FlickerStyle.Dying;
        var col = root.AddComponent<BoxCollider>(); col.center = new Vector3(0, 0.6f, 0.4f); col.size = new Vector3(1.4f, 1.2f, 1.8f);
        root.AddComponent<DyingSurvivor>().owner = this;
    }

    void BuildManhole()
    {
        var holeMesh = ProceduralMesh.MakeMesh("ManholeHole", transform, ProceduralMesh.Cylinder, ManholePos + Vector3.up * 0.012f, new Vector3(0.84f, 0.004f, 0.84f), ZMaterials.Get(ZMaterials.Rubber)); hole = holeMesh;
        ProceduralMesh.MakeMesh("ManholeRim", transform, ProceduralMesh.Cylinder, ManholePos + Vector3.up * 0.008f, new Vector3(1.05f, 0.004f, 1.05f), ZMaterials.Get(ZMaterials.Metal));
        var c = ProceduralMesh.MakeMesh("ManholeCover", transform, ProceduralMesh.Cylinder, ManholePos + Vector3.up * 0.04f, new Vector3(0.92f, 0.035f, 0.92f), ZMaterials.Get(ZMaterials.Metal)); cover = c.transform;
        hole.SetActive(true);
    }

    void BuildUi()
    {
        Transform parent = HorrorUIManager.Instance != null && HorrorUIManager.Instance.bannerLabel != null ? HorrorUIManager.Instance.bannerLabel.transform.parent : null;
        if (parent == null) return;
        fade = UIFactory.Img(parent, "SewerFade", new Color(0, 0, 0, 0)); UIFactory.Stretch(fade.rectTransform); fade.gameObject.SetActive(false);
        subtitle = UIFactory.Txt(parent, "SurvivorSubtitle", "", 34, TextAnchor.MiddleCenter, UIFactory.Bone);
        UIFactory.Place(subtitle.rectTransform, new Vector2(0.5f, 0.2f), Vector2.zero, new Vector2(1500, 190)); subtitle.supportRichText = true; subtitle.gameObject.SetActive(false);
    }

    // ------------------------------------------------------------------ the conversation
    public string SurvivorPrompt() { return talked ? "" : "[E]  TALK TO THE SURVIVOR"; }
    public void Talk() { if (!talked) { talked = true; StartCoroutine(Dialogue()); } }

    IEnumerator Dialogue()
    {
        if (pm != null) pm.enabled = false;
        // turn to face him
        float t0 = 0f; Quaternion q0 = player.transform.rotation; Vector3 flat = survivor.position - player.transform.position; flat.y = 0f; Quaternion q1 = Quaternion.LookRotation(flat.normalized);
        while (t0 < 0.8f) { t0 += Time.deltaTime; player.transform.rotation = Quaternion.Slerp(q0, q1, Mathf.SmoothStep(0, 1, t0 / 0.8f)); yield return null; }
        if (subtitle != null) subtitle.gameObject.SetActive(true);
        string html = "";
        string[] tokens = { "The zombies...", "|1.0", " they ", "*cough*", " killed us all...", "|1.2", " I was the last survivor...", "|1.3", " Make me ", "*sputter*", " proud and kill them all...", "|1.3", " I believe in you." };
        yield return new WaitForSeconds(0.6f);
        for (int i = 0; i < tokens.Length; i++)
        {
            string tk = tokens[i];
            if (tk[0] == '|') { yield return new WaitForSeconds(float.Parse(tk.Substring(1), System.Globalization.CultureInfo.InvariantCulture)); continue; }
            if (tk[0] == '*')
            {
                html += "<i><color=#9a8a6a>" + tk + "</color></i>"; SetSub(html);
                PlaySynth(tk == "*cough*" ? Synth.Cough() : Synth.Sputter(), 0.9f);
                if (torso != null) torso.localRotation = Quaternion.Euler(-18f, 0, 0);
                yield return new WaitForSeconds(tk == "*cough*" ? 1.3f : 1.5f); continue;
            }
            foreach (char ch in tk)
            {
                html += ch; SetSub(html);
                float wait = (0.05f + Random.value * 0.07f) * (i > 9 ? 1.5f : 1f) * (ch == '.' ? 3f : ch == ' ' ? 0.6f : 1f);
                yield return new WaitForSeconds(wait);
            }
            if (torso != null) torso.localRotation = Quaternion.Euler(-7f, 0, 0);
        }
        yield return new WaitForSeconds(1.2f);
        // the last breath: he sags, the head drops, the hand falls
        PlaySynth(Synth.LastBreath(), 0.8f); dead = true;
        SetSub("<i><color=#9a8a6a>He is gone.</color></i>");
        float d = 0f; while (d < 2.2f) { d += Time.deltaTime; head.localRotation = Quaternion.Slerp(head.localRotation, Quaternion.Euler(32f, 0, 42f), Time.deltaTime * 1.5f); torso.localRotation = Quaternion.Slerp(torso.localRotation, Quaternion.Euler(-2f, 0, 0), Time.deltaTime * 1.2f); yield return null; }
        yield return new WaitForSeconds(1f);
        if (subtitle != null) subtitle.gameObject.SetActive(false);
        if (pm != null) pm.enabled = true;
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner("CLIMB THE LADDER", 3.2f, new Color(0.8f, 0.72f, 0.55f));
    }
    void SetSub(string s) { if (subtitle != null) subtitle.text = s; }
    void PlaySynth(AudioClip clip, float vol) { var a = AudioManager.Instance; if (a != null && clip != null) a.Play3DSFX(clip, survivor.position + Vector3.up * 0.8f, vol, 1f); }

    void Update()
    {
        // he is still breathing until he dies: a slow, ragged rise and fall of the chest
        if (torso != null && !dead && !climbing) { breathT += Time.deltaTime; float br = Mathf.Sin(breathT * 2.2f) * 0.5f + 0.5f; torso.localScale = new Vector3(1f, 1f + br * 0.025f, 1f + br * 0.03f); }
    }

    // ------------------------------------------------------------------ the ladder and the heavy manhole cover
    public string LadderPrompt() { return climbing || coverBusy ? "" : coverOpen ? "[E]  CLIMB UP THE LADDER" : "[E]  PUSH THE MANHOLE COVER OPEN"; }
    public void UseLadder()
    {
        if (climbing || coverBusy) return;
        if (!coverOpen) StartCoroutine(PushCover()); else StartCoroutine(Climb());
    }

    IEnumerator PushCover()
    {
        coverBusy = true; if (pm != null) pm.enabled = false;
        float dur = 3.6f, t = 0f; int lastPush = -1; Vector3 baseP = ManholePos + Vector3.up * 0.04f;
        // progress against time: three heavy pushes with the cover stuck in between
        float[,] K = { { 0f, 0f }, { 0.1f, 0f }, { 0.22f, 0.08f }, { 0.3f, 0.08f }, { 0.45f, 0.27f }, { 0.56f, 0.27f }, { 0.62f, 0.28f }, { 0.8f, 0.64f }, { 0.88f, 0.64f }, { 1f, 1f } };
        Quaternion pitchStart = cam.localRotation;
        while (t < dur)
        {
            t += Time.deltaTime; float k = Mathf.Clamp01(t / dur); int i = 0; while (i < K.GetLength(0) - 2 && k > K[i + 1, 0]) i++;
            float f = Mathf.Clamp01((k - K[i, 0]) / (K[i + 1, 0] - K[i, 0])), e = f * f * (3f - 2f * f), p = K[i, 1] + (K[i + 1, 1] - K[i, 1]) * e;
            bool moving = K[i + 1, 1] > K[i, 1] + 0.001f && f < 1f; float sh = moving || k > 0.95f ? 0f : (Random.value - 0.5f) * 0.012f;
            cover.position = baseP + new Vector3(p * 1.05f + sh, moving ? 0.012f : 0f, sh * 0.6f); cover.rotation = Quaternion.Euler(sh * 100f, p * 30f, sh * 100f);
            int push = k < 0.1f ? 0 : k < 0.3f ? 1 : k < 0.56f ? 2 : k < 0.88f ? 3 : 4;
            if (push != lastPush) { lastPush = push; if (push > 0) { PlaySynth2(Synth.Scrape(), 0.85f); if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.35f, 0.04f); } }
            if (moving && VfxHub.Instance != null && Random.value < Time.deltaTime * 14f) VfxHub.Instance.Emit(VfxHub.Instance.dust, new Vector3(cover.position.x - 0.3f, 0.05f, cover.position.z), Vector3.up, 2, 0.3f, 1.4f, 70, 0.12f, 0.3f, 0.5f, 1.1f);
            cam.localRotation = Quaternion.Slerp(cam.localRotation, Quaternion.Euler(-62f, 0, 0), Time.deltaTime * 4f);   // looking up at the cover, shoving it with both hands
            yield return null;
        }
        cover.position = baseP + new Vector3(1.05f, 0f, 0f); coverOpen = true; coverBusy = false;
        PlaySynth2(Synth.Scrape(), 0.5f); if (CameraShake.Instance != null) CameraShake.Instance.TriggerShake(0.6f, 0.06f);
        cam.localRotation = pitchStart; if (pm != null) pm.enabled = true;
    }
    void PlaySynth2(AudioClip clip, float vol) { var a = AudioManager.Instance; if (a != null && clip != null) a.Play3DSFX(clip, ManholePos + Vector3.down * 2f, vol, Random.Range(0.9f, 1.1f)); }

    IEnumerator Climb()
    {
        climbing = true; if (pm != null) pm.enabled = false;
        Vector3 from = player.transform.position, foot = new Vector3(ManholePos.x, FloorY + 0.05f, ManholePos.z + 0.15f), top = new Vector3(ManholePos.x - 0.1f, 0.1f, ManholePos.z + 1.1f);
        float dur = 3.4f, t = 0f; Quaternion yaw0 = player.transform.rotation;
        if (fade != null) { fade.gameObject.SetActive(true); }
        while (t < dur)
        {
            t += Time.deltaTime; float k = Mathf.Clamp01(t / dur), a = Mathf.Clamp01(k / 0.2f), b = Mathf.Clamp01((k - 0.2f) / 0.72f);
            // hand over hand: the camera rises in steps, one per rung
            float q = b * 17f, step = (Mathf.Floor(q) + Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((q - Mathf.Floor(q)) * 1.5f))) / 17f;
            Vector3 pos = Vector3.Lerp(from, foot, Mathf.SmoothStep(0, 1, a)); pos.y = k < 0.2f ? from.y : Mathf.Lerp(FloorY + 0.05f, 0.1f, step);
            if (k > 0.92f) pos = Vector3.Lerp(new Vector3(foot.x, 0.1f, foot.z), top, Mathf.SmoothStep(0, 1, (k - 0.92f) / 0.08f));
            Teleport(pos); player.transform.rotation = Quaternion.Slerp(yaw0, Quaternion.identity, Mathf.SmoothStep(0, 1, a));
            if (Mathf.Floor(q) != Mathf.Floor((t - Time.deltaTime) / dur / 0.72f * 17f) && AudioManager.Instance != null && AudioManager.Instance.fleshImpactClips != null) AudioManager.Instance.Play2DSFX(AudioManager.Pick(AudioManager.Instance.fleshImpactClips), 0.12f, 2f);
            // the camera passes through the street: a short fade to black hides the underside of the ground
            if (fade != null) { float f = Mathf.Clamp01(1f - Mathf.Abs(k - 0.78f) / 0.07f); fade.color = new Color(0, 0, 0, f); }
            yield return null;
        }
        if (fade != null) fade.gameObject.SetActive(false);
        Teleport(top); climbing = false; Active = false; if (pm != null) pm.enabled = true;
        if (HorrorUIManager.Instance != null) HorrorUIManager.Instance.ShowBanner("LEVEL " + (GameManager.Instance != null ? GameManager.Instance.currentLevel : 1), 3f, new Color(0.8f, 0.1f, 0.1f));
    }

    void OnDestroy() { Active = false; }
}

/// <summary>Interaction component on the dying survivor.</summary>
public class DyingSurvivor : MonoBehaviour, IInteractable
{
    [HideInInspector] public SewerIntro owner;
    public string GetPrompt(WeaponManager wm) { return owner != null ? owner.SurvivorPrompt() : ""; }
    public void Interact(GameObject player) { if (owner != null) owner.Talk(); }
}

/// <summary>Interaction component at the foot of the ladder: pushes the manhole cover open, then climbs.</summary>
public class SewerLadder : MonoBehaviour, IInteractable
{
    [HideInInspector] public SewerIntro owner;
    public string GetPrompt(WeaponManager wm) { return owner != null ? owner.LadderPrompt() : ""; }
    public void Interact(GameObject player) { if (owner != null) owner.UseLadder(); }
}

/// <summary>Tiny procedural sound effects for the sewer (no audio files needed).</summary>
public static class Synth
{
    const int Rate = 44100;
    static AudioClip Make(string name, float seconds, System.Func<float, float> f)
    {
        int n = (int)(seconds * Rate); var d = new float[n];
        for (int i = 0; i < n; i++) d[i] = Mathf.Clamp(f(i / (float)Rate), -1f, 1f);
        var c = AudioClip.Create(name, n, 1, Rate, false); c.SetData(d, 0); return c;
    }
    static float Noise() { return Random.value * 2f - 1f; }

    /// <summary>iron grinding across its seat: stuttering low noise</summary>
    public static AudioClip Scrape()
    {
        float lp = 0f;
        return Make("Scrape", 1.7f, t => { lp += (Noise() - lp) * (0.04f + 0.05f * Mathf.Sin(t * 3f)); float env = Mathf.Min(1f, t / 0.08f) * Mathf.Exp(-Mathf.Max(0f, t - 1.05f) / 0.22f), st = 0.55f + 0.45f * Mathf.Sin(6.283f * (6f + 3f * Mathf.Sin(t * 2.1f)) * t); return lp * 3.2f * env * st; });
    }
    public static AudioClip Cough()
    {
        float lp = 0f, ph = 0f;
        return Make("Cough", 1f, t => { Func(t, out float env); ph += 6.283f * (125f - 45f * t) / Rate; lp += ((Noise() * 0.8f + Mathf.Sin(ph) * 0.5f) - lp) * 0.25f; return lp * env * 2.4f; });
    }
    static void Func(float t, out float env)
    {
        float B(float t0, float a) { float x = t - t0; return x > 0f ? Mathf.Exp(-x / 0.07f) * Mathf.Min(1f, x / 0.008f) * a : 0f; }
        env = B(0.04f, 1f) + B(0.3f, 0.6f) + B(0.46f, 0.35f);
    }
    public static AudioClip Sputter()
    {
        float lp = 0f;
        return Make("Sputter", 1.3f, t => { lp += (Noise() - lp) * 0.12f; float env = Mathf.Min(1f, t / 0.05f) * Mathf.Exp(-t / 0.55f), am = 0.5f + 0.5f * Mathf.Sin(6.283f * (28f - 12f * t) * t); return lp * env * am * 3f; });
    }
    public static AudioClip LastBreath()
    {
        float lp = 0f, ph = 0f;
        return Make("LastBreath", 2.8f, t => { float env = Mathf.Min(1f, t / 0.3f) * Mathf.Exp(-t / 0.9f); ph += 6.283f * (95f - 30f * t / 2.8f) / Rate; lp += (Noise() - lp) * 0.2f; return (lp * (0.7f + 0.3f * Mathf.Sin(6.283f * 9f * t)) * 2.2f + Mathf.Sin(ph) * 0.35f * Mathf.Exp(-t / 0.6f)) * env; });
    }
}
