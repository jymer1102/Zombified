# ZOMBIFIED - Unity 6 HDRP zombie shooter (ray tracing, ballistics, gore)

## Requirements
* **Unity 6 (6000.x)** with the **3D (HDRP)** template  (HDRP is the only Unity pipeline with ray tracing)
* **Windows + DirectX 12 + DXR GPU** (RTX 20-series+, RX 6000+) for ray tracing. Any other GPU runs fine with ray tracing OFF (screen-space fallback).
* Mono scripting backend (the volume tuning uses reflection)
* NOT possible: WebGL / browser (your old index.html prototype) or macOS ray tracing.

## 5-minute setup
1. Unity Hub -> New project -> **3D (HDRP)** (Unity 6).
2. Copy the `Assets/Zombified` folder from this zip into your project's `Assets/`.
3. Menu **Zombified > 0 - Install Required Packages**  (AI Navigation + Input System). Wait for import / restart if asked.
4. Menu **Zombified > 1 - Setup Project**. This:
   * adds layers Player / Zombie / Corpse
   * bakes ~40 procedural textures + HDRP materials (concrete, brick, blood decals, flipbook particles...)
   * turns on HDRP ray tracing, decals, SSR/SSAO/SSGI, volumetrics in your HDRP asset(s)
   * switches Windows graphics API to DirectX 12 and colour space to Linear
   * creates scenes MainMenu + Map_Level_1..5 and adds them to Build Settings
5. **Window > Rendering > HDRP Wizard > "HDRP + DXR" tab > Fix All** (or menu *Zombified > 2*). Restart the editor if prompted.
6. **Zombified > Play From Main Menu**.

If something is pink, run step 4 again. If the editor logs "AI Navigation package missing", repeat step 3.

## Controls
WASD move | Shift sprint (stamina) | Ctrl crouch (stealth) | LMB fire | RMB aim | R reload | Q grenade | F flashlight | E interact | 1-3 / wheel weapons | Esc pause
**F10** cycle ray tracing preset (Off / Ray Traced / +GI / Path Tracing) | **F11** path tracing on/off | **[ ]** brightness

## What was built
* **Ray tracing** - HDRP ray-traced reflections, AO, shadows, GI and path tracing via `RayTracingManager`; graceful fallback on unsupported GPUs. Wet asphalt + glossy blood decals are tuned to show off RT reflections.
* **Bullets** (`Ballistics.cs`) - hitscan with falloff, hit zones (head x2.5), penetration through flesh and thin walls, ricochets at shallow angles off metal/concrete, exit wounds and exit holes, visible travelling tracers, spread bloom + recoil, muzzle flash with a real light, ejected brass, noise that alerts zombies.
* **Blood** (`BloodSystem.cs`, `VfxHub.cs`) - entry splash + exit spray + mist + chunks; droplets leave HDRP decals where they land; wall/floor splatter; spreading pools; arterial fountain on head pops; flying gibs; blood trail from wounded zombies; blood on the player's screen; pre-splattered levels.
* **Zombies** - procedural humanoid with animated shamble/lunge, hit zones, ragdoll (CharacterJoints), head pop, full gibbing from explosions, vision cone + hearing + line of sight, stealth (crouch in the dark), 3 tiers (regular / strong / boss).
* **World** - seeded procedural night street: buildings with doors, windows, boarded windows, stairs, 2nd floors, interiors, flickering lights, wrecked cars, a bus, explosive barrels, street lamps, supply station, runtime NavMesh.
* **Everything else** - full HUD (dynamic crosshair, hitmarkers, damage numbers), pause/settings, main menu, procedurally synthesised audio, save system, README level progression (kill quotas 10/15/25/30/50, pistol at L2, rifle at L4, boss at L5).

## Fixes to the original scripts
* `agent.hasRemainingDistance` does not exist on NavMeshAgent (compile error)
* lowercase filenames did not match class names (Unity needs `ZombieAI.cs` for `class ZombieAI`)
* CameraEffects overwrote the pitch PlayerMovement set (camera could not look up/down)
* Level 5 spawned only the boss but required 50 kills (unwinnable) - now boss kill wins the game
* Game over teleported straight to the menu - now a death sequence
* Legacy `Input.*` calls broke in Unity 6 default projects - replaced by `GameInput` (works with both input systems)
* Light intensity logic assumed built-in units - now HDRP lumens/lux

## Honest limitations
* **Untested**: written without a Unity Editor available. Expect to fix a few compile/API mismatches (HDRP property names move between versions). Volume/HDRP-asset tweaks are done by reflection and log a warning instead of failing.
* Characters and weapons are primitive-built placeholders. For AAA looks, import real models: weapons via `Resources/Zombified/Models/` (see README there); zombies by replacing the meshes under `Model` in `ZombieFactory.cs` and keeping the pivots/hitboxes.
* Ladders are not implemented (stairs are). No animation clips (animation is procedural).
* Exposure assumes a night scene; use `[` `]` to adjust brightness if too dark/bright.

## What is new in this version (see also the web version README)

- The game now **starts in a sewer chamber** (level 1) next to a dying survivor (press E). Climb the ladder and push the manhole cover open (E) to get out: `World/SewerIntro.cs`.
- The boss uses four **special attacks** (rebounding cleaver, net that roots you for 3 s, tunnelling to 10 feet behind you, death cloud 10 damage/s for 3 s) and **crawls through doors** after you: `AI/BossSpecials.cs`.
- New **crawler** zombie (eight limbs, from level 2), body armor (+50) and a $250 health refill at the supply station (`Interaction/StorePurchaseWall.cs`), explosive barrels at least 9 m apart, no more floating light above the bus, props never overlap.
- Not in this version (it only has 5 levels, three weapons and one boss): howlers at wave 23, the full sewer tunnel network with sewer zombies, storm drains and bloody footprints, and the other named bosses as separate fights. These exist in the web version.
- Nothing here could be compiled or run on my side (no Unity editor): please open the project once and tell me about any compile error in the Console.
- The manhole cover is opened by **holding E** (about 6.5 s, three heavy pushes). The manhole cover picture is `Assets/Zombified/Resources/Zombified/Textures/manhole_cover.png` (the sewer water and storm grate pictures are next to it for later use).
- The survivor speaks if you save the ElevenLabs recording as `Assets/Zombified/Resources/Zombified/Audio/survivor.mp3`.
- Difficulty modes, the Unforsaken and burning zombies are web-only for now (the Unity project has no final boss, no day/night burn, and no menu for it).
