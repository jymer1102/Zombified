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
**25 levels (nights)** on one city map. A boss every 5 levels (5, 10, 15, 20) and a giant titan on level 25 that throws and flips cars and tears buildings apart when you hide in them. Between nights there is a 30 second day to get ready (the **N** key skips it). Zombies get knives after level 10 and riot shields after level 15.

Weapons: knife (level 1), pistol (2), pump shotgun (5), assault rifle (10). **Stores open at level 15** and sell only the sniper rifle ($15,000), RPG ($30,000) and minigun ($45,000) plus ammo refills for them. Max carried: sniper 7, RPG 3, grenades 8. Health only comes from medkits.

Stealth: crouch (and turn the flashlight off) and zombies only notice you within 10 feet; shooting or attacking gives you away. Zombies cannot hit you through walls.

Controls are listed under **CONTROLS** on the main menu and the pause menu, and can all be changed in Settings > Keybinds. Crouch / prone / slide share one key (**Ctrl** by default). Mouse wheel switches weapons (one slot per 0.18 s).
URL options: `?q=low|medium|high`, `?level=1..25`.
Three.js loads from the jsDelivr CDN; if a school filter blocks it, vendor it (see "Vendoring Three.js" below).

### Analytics (optional) and legal pages
`js/consent.js` shows the cookie banner. Analytics is off until the player accepts, and nothing loads at all until you paste a Google Analytics 4 Measurement ID into `GA_MEASUREMENT_ID` at the top of that file. Legal pages: `privacy.html`, `terms.html`, `cookies.html`, `licenses.html`, `LICENSE`. The copyright year in every footer updates itself each year. `js/guard.js` blocks unapproved embedding (approved sites go in its `ALLOWED` list); `robots.txt`, `sitemap.xml`, `llms.txt` and `.well-known/security.txt` are served from the site root.

Ray tracing is impossible in browsers (WebGL / WebGPU have no hardware ray-tracing API), so the browser edition fakes reflections; the PC edition has the real thing.

## PC edition
See `unity/SETUP.md`. Short version: new Unity 6 **3D (HDRP)** project -> copy `unity/Assets/Zombified` into its `Assets/` -> menu `Zombified > 0 - Install Required Packages` -> `Zombified > 1 - Setup Project` -> HDRP Wizard "HDRP + DXR" > Fix All -> `Zombified > Play From Main Menu`. Needs Windows + DirectX 12 + an RTX-class GPU for ray tracing (runs without it too).

## Vendoring Three.js (blocked CDN)
Copy `build/three.module.js` and the `examples/jsm/` folder of `three@0.169.0` into `vendor/three/`, then in `index.html` point the import map at `./vendor/three/build/three.module.js` and `./vendor/three/examples/jsm/`.

## Status
Written without a browser or Unity Editor available. The browser game's logic was smoke-tested headlessly (levels 1-5, AI, ballistics, gore, navigation); rendering and the Unity project have not been seen running, so expect small fixes on first run.
