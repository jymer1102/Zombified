# ZOMBIFIED

An 3D zombie shooter. Dodge waves of zombies in an arena directly in your browser.

A zombie shooter in two editions, one repository.

| Edition | Where | What |
|---|---|---|
| **Browser** | https://zombified.jymer1102.com (this repo's root) | Plays instantly, no install, runs on school PCs. Three.js, everything generated in code. |
| **PC (ray-traced)** | `unity/` | Unity 6 HDRP project: real ray-traced reflections / shadows / AO / GI + path tracing, decal blood, ragdolls. Download button on the site menu. |

## Layout
```
index.html  404.html  download.html  css/  js/  images/    the browser game (served as-is)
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
Controls (all of them can be changed in Settings > Keybinds): WASD move - Shift sprint - Ctrl or C crouch (tap = crouch and stay, hold = prone and stay, press again = stand, while sprinting = slide) - Space jump - LMB fire - RMB aim - R reload - 1/2/3 (or wheel) knife/pistol/rifle - Q grenade - F flashlight - E interact - `[` `]` brightness - Esc pause.
URL options: `?q=low|medium|high`, `?level=1..5`.
Three.js loads from the jsDelivr CDN; if a school filter blocks it, vendor it (see "Vendoring Three.js" below).

Ray tracing is impossible in browsers (WebGL / WebGPU have no hardware ray-tracing API), so the browser edition fakes reflections; the PC edition has the real thing.

## PC edition
See `unity/SETUP.md`. Short version: new Unity 6 **3D (HDRP)** project -> copy `unity/Assets/Zombified` into its `Assets/` -> menu `Zombified > 0 - Install Required Packages` -> `Zombified > 1 - Setup Project` -> HDRP Wizard "HDRP + DXR" > Fix All -> `Zombified > Play From Main Menu`. Needs Windows + DirectX 12 + an RTX-class GPU for ray tracing (runs without it too).

## Vendoring Three.js (blocked CDN)
Copy `build/three.module.js` and the `examples/jsm/` folder of `three@0.169.0` into `vendor/three/`, then in `index.html` point the import map at `./vendor/three/build/three.module.js` and `./vendor/three/examples/jsm/`.

## Status
Written without a browser or Unity Editor available. The browser game's logic was smoke-tested headlessly (levels 1-5, AI, ballistics, gore, navigation); rendering and the Unity project have not been seen running, so expect small fixes on first run.
