# ZOMBIFIED

An 3D zombie shooter. Dodge waves of zombies in an arena directly in your browser.

A zombie shooter in two editions, one repository.

| Edition | Where | What |
|---|---|---|
| **Browser** | https://zombified.jymer1102.com (this repo's root) | Plays instantly, no install, runs on school PCs. Three.js, everything generated in code. |
| **PC (ray-traced)** | `unity/` | Unity 6 HDRP project: real ray-traced reflections / shadows / AO / GI + path tracing, decal blood, ragdolls. Download button on the site menu. |

## Layout
```
index.html  404.html  download.html  privacy.html terms.html cookies.html licenses.html  css/  js/  images/    the browser game + legal pages
unity/                                                    the Unity project (copy unity/Assets/Zombified into an HDRP project)
.github/workflows/pages.yml                               builds the site + the PC download zip, deploys to GitHub Pages
CNAME                                                     zombified.jymer1102.com
```
The **DOWNLOAD PC EDITION** button on the menu serves `downloads/Zombified-Unity-Project.zip`. That zip is *not* committed: the workflow rebuilds it from `unity/` on every push to `main`, so it is always current.

## Deploy (one time)
1. Repo **Settings > Pages > Build and deployment > Source: GitHub Actions**.
2. Same page: **Custom domain** `zombified.jymer1102.com`, then **Enforce HTTPS**.
3. DNS for jymer1102.com: CNAME record `zombified` -> `jymer1102.github.io`.
4. Push to `main` (or run the workflow from the Actions tab).

## Browser edition
**25 waves** on one city map. A boss every 5 waves (The Butcher with his bloody apron and cleaver, The Warden with his baton and ring of keys, The Gravedigger with his shovel and lantern, The Reaper with his scythe, on waves 5, 10, 15 and 20) and, on wave 25, the giant final boss **The Unforsaken**, who throws and flips cars and tears buildings apart when you hide in them. Between waves there is a 30 second day to get ready (the **N** key skips it).

Waves are about skill, not numbers: a wave never has more than 25 zombies (10 on wave 1, growing slowly to 25; the boss comes on top). The difficulty comes from what is in the wave. A new kind of enemy arrives every 5 waves, right after each boss, and the old ones keep coming:
- **Wave 6**: *brutes* (slow, tough, rage when nearly dead) and *runners* (fast but fragile).
- **Wave 11**: *bombers* (dynamite strapped to the chest and back: they blow up within 3 feet of you, or when shot: kill them from far away, or use one as a bomb) and zombies with knives.
- **Wave 16**: *leapers* (the eyes flash when they crouch: move, then punish them while they are sprawled) and zombies with riot shields.
- **Wave 21**: *spitters* (slow acid balls: keep moving or take cover).
- **Wave 23**: *howlers* (their scream enrages the horde: kill them first). **Wave 25** is the last boss.
- **Wave 3**: *crawlers* (eight limbs, low to the ground, a little faster). **Wave 4**: *sewer zombies* (hard hat and hi-vis vest; they climb out of the manholes).

Zombies climb over crates, barriers and low boxes (and parked cars); bosses climb over crates and barriers too. Some of them come out of the ground in the middle of the map, not only at its edges. The eye colour tells the kind in the dark.

Weapons: knife (wave 1), pistol (2), pump shotgun (5), assault rifle (10). The **one store, at the spawn, opens at wave 15** and sells only the sniper rifle ($15,000), RPG ($30,000) and minigun ($45,000) plus ammo refills for them. Max carried: sniper 7, RPG 3, grenades 8. Health only comes from medkits.

Stealth: crouch (and turn the flashlight off) and zombies only notice you within 10 feet; shooting or attacking gives you away. Zombies cannot hit you through walls.

Controls are listed under **CONTROLS** on the main menu and the pause menu, and can all be changed in Settings > Keybinds: any key or mouse button works except the top row (**Esc**, **F1-F12**, PrintScreen ...). While you play, the keys never trigger browser or device shortcuts (Alt, Tab, Ctrl+S, Backspace ...; in fullscreen on Chrome / Edge even the Windows key and Ctrl+W). Graphics and all other settings apply instantly, no reload. On a phone, tablet or console the game shows "Zombified needs a keyboard and mouse. Open it on a computer." instead of loading. Crouch / prone / slide share one key (**Ctrl** by default). Mouse wheel switches weapons (one slot per 0.18 s).
URL options: `?q=low|medium|high`, `?wave=1..25` (the old `?level=` still works).
Three.js loads from the jsDelivr CDN; if a school filter blocks it, vendor it (see "Vendoring Three.js" below).

### Analytics (optional) and legal pages
`js/consent.js` shows the cookie banner. Analytics is off until the player accepts, and nothing loads at all until you paste a Google Analytics 4 Measurement ID into `GA_MEASUREMENT_ID` at the top of that file. Legal pages: `privacy.html`, `terms.html`, `cookies.html`, `licenses.html`, `LICENSE`. The copyright year in every footer updates itself each year. `js/guard.js` blocks unapproved embedding (approved sites go in its `ALLOWED` list); `robots.txt`, `sitemap.xml`, `llms.txt` and `.well-known/security.txt` are served from the site root.

Ray tracing is impossible in browsers (WebGL / WebGPU have no hardware ray-tracing API), so the browser edition fakes reflections; the PC edition has the real thing.

## PC edition
See `unity/SETUP.md`. Short version: new Unity 6 **3D (HDRP)** project -> copy `unity/Assets/Zombified` into its `Assets/` -> menu `Zombified > 0 - Install Required Packages` -> `Zombified > 1 - Setup Project` -> HDRP Wizard "HDRP + DXR" > Fix All -> `Zombified > Play From Main Menu`. Needs Windows + DirectX 12 + an RTX-class GPU for ray tracing (runs without it too).

## Vendoring Three.js (blocked CDN)
Copy `build/three.module.js` and the `examples/jsm/` folder of `three@0.169.0` into `vendor/three/`, then in `index.html` point the import map at `./vendor/three/build/three.module.js` and `./vendor/three/examples/jsm/`.

## Status
Written without a browser or Unity Editor available. The browser game's logic was smoke-tested headlessly (waves 1-5, AI, ballistics, gore, navigation); rendering and the Unity project have not been seen running, so expect small fixes on first run.

## The sewers, the bosses' special attacks, and other new things

- **You start in the sewer.** A dying survivor lies in the chamber (press **E** next to him). Afterwards climb the ladder: press **E** to push the heavy manhole cover open (it scrapes and strains, three tries), **E** again to climb. Nothing spawns until you are on the street.
- **Manholes** (11 of them, also in the street) open with **E** and lead down a ladder to the tunnels under the streets. Sewer zombies live down there and climb out of the manholes (and follow you down or up the ladders). A few supplies are lying around in the tunnels.
- **Storm drains** along the kerbs: blood that runs along the ground finds them. Blood on stairs and edges drips and runs down, and anything that walks through a puddle (you, the zombies) leaves bloody footprints.
- **Boss special attacks**: the Butcher throws a rebounding cleaver, the Warden throws a net (you can not move for 3 s), the Gravedigger tunnels and comes up 10 feet behind you, the Reaper breathes a black death cloud (10 damage a second for 3 s). The small bosses crawl through a door after you when you hide in a building.
- **Store** (opens at wave 15): sniper $5,000, RPG $9,000, minigun $14,000 (everything can be bought before wave 25), **body armor** $3,500 (+50 protection, soaks damage before your health) and a **health refill** $250.
- Barrels are always at least 9 m apart (their blast is 7 m) so one shot can not set off a chain, nothing is placed on top of anything else, and the only lights in the street are on lamp posts, cars or buildings.

## Difficulty modes, the Unforsaken, the survivor's voice

- **Difficulty** (menu, above NEW GAME): **Easy** (weaker, slower zombies that notice you late; a brighter night and the zombies glow a little), **Normal**, **Hard** (tougher, faster, see and hear you from further, darker, less ammo), **Nightmare** (no light at all except your flashlight, the street lamps and car lights; tough, fast, hard-hitting zombies that **always know where you are**, so you are never hidden; little ammo). See `DIFFICULTY` in `js/config.js`.
- **The Unforsaken** (wave 25) is now a hulking armoured beast (20,000 HP, a bit faster, hunched and stomping), **always locked on to you**, in three phases (it gets faster and more dangerous at 2/3 and 1/3 of its health, roaring and calling zombies out of the ground). New **ground smash**: it slams the ground and a crack runs across the street at you (30 damage; jump when it reaches you). It throws cars far more often (it can also pick up the wrecks), and a car it throws **stays where it lands**. **The sewers are flooded** during the fight: you can not use them.
- **Manholes**: hold **E** until the cover is all the way open (about 6.5 seconds with three heavy pushes), from the street and from the top of the ladder in the sewer.
- **Zombies burn** in the morning sun (they run around in flames, blacken and collapse) instead of vanishing.
- **The dying survivor speaks.** The line was recorded with ElevenLabs (voice "Rich"). Save the take you like as **`audio/survivor.mp3`** (a new folder `audio` next to `index.html`; web) or as **`Assets/Zombified/Resources/Zombified/Audio/survivor.mp3`** (Unity) and he speaks it for real, with the subtitles following the recording. Without the file he coughs through the typed lines.
