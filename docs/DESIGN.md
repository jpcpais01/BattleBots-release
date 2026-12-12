# BATTLEBOTS — Design Document

> Bot-vs-bot prize fighting. Build your machine from manufacturer parts, take it around the world's cups, and punch other machines until bits fall off. Losers always go home on a floating stretcher, still flashing a peace sign.

Status: v1 design. This document is the source of truth for the Builder. When the code and this doc disagree, fix one of them on purpose.

---

## 1. Pillars (in priority order)

1. **Motion that feels great.** Weight, anticipation, follow-through, impact. Every punch must read clearly and land with hit-stop, shake, sparks and a physical reaction on the victim. No floaty sliding, no foot skating, no T-poses, no snapping between poses.
2. **Looks expensive.** PBR hard-surface robots, moody arena lighting, bloom on emissives, sparks, smoke, scorch, believable damage. Cohesive art direction over raw feature count.
3. **Runs at 60 fps on a mid-range Android phone** (target: Adreno 6xx / Mali-G7x class, 2021+). Hard budgets, quality tiers, dynamic resolution.
4. **AAA UI flow.** Fast, punchy, animated menus. Zero dead clicks. Every screen transition is choreographed.
5. **Fun and charm.** Mechanical comedy: detached limbs, bobbleheads, the stretcher exit.

---

## 2. Engine and toolchain

**Choice: TypeScript + Three.js (WebGLRenderer, WebGL2) + Vite, shipped as a native Android app with Capacitor. iOS ships later from the same code with Capacitor's iOS target.**

Why:
- Everything in this game is generated in code (models, textures, animation, audio). A code-first engine with no editor dependency is the most productive route, and Three.js is the most mature, best-documented code-first 3D engine.
- WebGL2 is universally supported on Android System WebView and iOS WKWebView. Three's WebGPURenderer is the future, but in 2026 it is still measurably slower than WebGLRenderer on many-mesh scenes and has shadow regressions, so we stay on WebGL2 and keep materials TSL-portable where cheap.
- The same build runs in a desktop/mobile browser, which gives us an instant shareable web preview and lets automated review (Playwright) actually play the game.
- Capacitor gives a real APK/AAB (Play Store) and IPA from one codebase; native plugins (haptics, status bar, keep-awake, preferences) are available.
- Godot 4 Mobile was the runner-up (native Vulkan, slightly better raw perf ceiling). It lost on: no in-container toolchain for us, weaker automated-play/review loop, and our content is 100 % procedural anyway, so an editor buys little.

Performance discipline makes up for the WebView cost (see §11): very few draw calls, merged geometry, one shadow map, a single merged post pass, zero per-frame allocations, fixed-step sim.

Libraries (keep it small):
- `three` (r18x), `postprocessing` (pmndrs; merges effects into one pass), `@fontsource/*` for UI fonts (OFL), `@capacitor/core`, `@capacitor/android`, `@capacitor/haptics`, `@capacitor/preferences`, `@capacitor/screen-orientation`.
- No physics engine. Fighters use our own kinematic/procedural system; debris uses a tiny custom rigid-body integrator (spheres/boxes vs floor and ring walls). This is cheaper and gives us full art control.
- No UI framework. Plain DOM + CSS for UI/HUD (crisp at any DPI, cheap), a tiny reactive helper of our own.

Build/deploy:
- `npm run dev` (Vite), `npm run build` → `dist/`.
- GitHub Actions: build web → deploy to GitHub Pages (web preview); build Android debug APK via Capacitor + Gradle → upload as workflow artifact (and attach to a GitHub Release on tags).
- Landscape-only, fullscreen immersive, keep screen on.

---

## 3. Code architecture

```
src/
  main.ts                 boot, loading screen, shader pre-compile, scene router
  core/                   loop (fixed 60 Hz sim + interpolated render), time scale (hit-stop/slow-mo),
                          input (touch joystick/buttons, keyboard, gamepad), audio (WebAudio synth), save, rng, events, pools
  render/                 renderer setup, quality tiers, dynamic resolution, post stack, environment (PMREM),
                          material library (shared hard-surface shader w/ damage), lights, camera rigs
  bots/
    data/                 manufacturers.ts, parts.ts (catalog), stats.ts
    geo/                  hard-surface geometry kit (rounded box, bevel cyl, lathe, extrusions, greebles), part builders per manufacturer
    rig.ts                joint hierarchy + proportions from parts
    assemble.ts           BotBuild → Bot instance (meshes merged per part, hurtboxes, sockets)
  anim/                   pose library, pose blender, two-bone IK, foot planting/stepping, spring-damper secondaries,
                          hit-reaction physics, move definitions (attacks/taunts/emotes) as data
  combat/                 Fighter (state machine), moves runtime, hitbox sweeps, damage model, detachment, match rules, AI
  fx/                     GPU particle system (sparks, smoke, oil, confetti, debris chips), decals, screen FX, debris rigid bodies
  scenes/                 arena, garage, worldmap, victory, stretcher, menu backdrop
  ui/                     screens (title, home, garage, shop, map, cup bracket, pre-fight VS, HUD, pause, results), components, styles
debug/                    window.__bb test API (see §13)
```

Conventions: no per-frame `new` in hot paths (reuse scratch vectors/quaternions), all tunables in typed constant tables, sim and render decoupled (sim state → render interpolation), deterministic sim with seeded RNG (helps AI tests and replays).

---

## 4. Bots: parts, manufacturers, stats

### 4.1 Slots

A bot is 6 slot choices. Paired slots are always symmetric (left and right use the same part).

| Slot | Contains | Primary stats |
|------|----------|---------------|
| **Head** | sensors, optics, neck | Accuracy (crit chance), Reaction (AI/auto-block window), HP |
| **Chest** | torso shell, shoulder mounts, reactor bay | HP (largest), Armor, Energy capacity |
| **Core** | waist/pelvis, gyro, battery | Stability (knockdown/stagger resist), Energy regen, turn speed |
| **Arms** | shoulders, upper arms, forearms | Punch speed, Reach, HP |
| **Fists** | hands with articulated fingers + special device | Power, Special ability |
| **Legs** | hips, thighs, shins, feet | Move speed, Dodge, Load capacity, Kick power |

Bot **height** comes from the parts (legs + core + chest + head dimensions; ~1.9 m to 2.8 m). **Weight** is the sum of part masses (~250 kg to 900 kg). Heavier = hits harder and resists stagger, but slower and burns more energy.

**Compatibility (keep it simple):** Legs have a `loadCapacity`. If total mass above the legs exceeds it, the build is "Overloaded": allowed, but −25 % move speed and the garage shows a warning. Two exotic parts (see catalog) need a matching manufacturer partner part ("requires VOLTA Core"). That's it.

**Manufacturer set bonus:** 3+ parts from the same manufacturer gives a small bonus (listed per manufacturer); 6/6 gives the full bonus plus a unique livery.

### 4.2 Manufacturers (5)

Each has a clear design language so silhouettes are readable at a glance.

| Maker | Focus | Design language | Palette | Set bonus |
|-------|-------|-----------------|---------|-----------|
| **KODIAK Heavy Industries** | Armor, raw power, mass | Slab armor, thick chamfers, exposed hydraulics, hazard stripes, rivets | Industrial yellow, gunmetal, black | +10 % armor, +stagger resist |
| **ZEPHYR Motion** | Speed, dodge, combos | Slim, aerodynamic, swept fins, thin limbs, carbon fiber | White, cyan, carbon black | +8 % speed, faster dodge recovery |
| **TALON Combat Systems** | Offense, crits, aggression | Angular, blade-like plates, forward-raked, mean visor | Crimson, black, brushed steel | +10 % crit chance |
| **VOLTA Electrodynamics** | Energy, specials | Rounded capsules, glowing coils, transparent energy cells | Deep purple/navy, electric violet/teal emissives | +20 % energy regen |
| **AEGIS Defense** | Balance, blocking, counters | Clean military, layered plates, shield geometry, panel lines | Olive/sand, orange accents, matte | Block chip damage −30 % |

Each manufacturer makes one part per slot → **30 parts**. Plus 1 starter "Scrapyard" set (bolted-together look, rust, mismatched) for the player's first bot → **36 parts**. Each part has: id, maker, slot, name, tier (1–3), price, mass, HP, armor, and slot-specific stats, plus `geoSeed` for procedural variation.

### 4.3 Fists and specials

Fists have articulated fingers (thumb, index, middle, ring+pinky group; 2 segments each) so they can close into a fist, open, point, thumbs-up and **peace sign**. Each fist's special (Special button, costs energy, cooldown):

| Fist | Special | Effect |
|------|---------|--------|
| Scrapyard | **Haymaker** | Big wind-up overhead, high damage |
| KODIAK | **Piston Punch** | Hydraulic piston fires on impact: huge knockback + stagger |
| ZEPHYR | **Jet Fist** | Wrist thrusters: dash 3 m forward into a punch |
| TALON | **Buzzsaw** | Spinning knuckle blades: multi-hit + bleed (damage over time on hit part) |
| VOLTA | **Tesla Knuckle** | Electric arc: stun 1.2 s, extra damage to Head |
| AEGIS | **Bulwark Parry** | 0.4 s perfect-parry stance; on parry auto-counter for 2× damage |

### 4.4 Derived fight stats

`maxHP[part]`, `armor` (flat %), `power`, `speed` (walk m/s, attack speed mult), `reach`, `stability`, `energyMax`, `energyRegen`, `critChance`, `dodge` (i-frames length), `mass`. Single function `deriveStats(build)` → used by garage UI and combat.

---

## 5. Procedural models

**Goal:** these must look like real game assets, not primitive soup.

- **Hard-surface kit** (`bots/geo/kit.ts`): rounded/chamfered boxes (with bevel segments so speculars catch edges), beveled cylinders, capsules, lathe profiles, extruded 2D shapes with bevel (for plates, fins, visor shapes), tubes/cables along curves, pistons, bolts, vents/grilles, panel-line insets. All produce indexed BufferGeometry with good normals (smooth within bevels, sharp across hard edges).
- **Per-part builder** per maker & slot, parameterized by `geoSeed` + dimensions. Layered construction: inner frame (dark metal, mechanical: pistons, cables, joints) + outer armor shells (painted) + accents (emissive strips, lights, decals).
- **Material IDs in vertex attribute** (`aMat`: paint-primary, paint-secondary, bare metal, dark rubber/frame, emissive, glass/visor) so each part is **one merged mesh and one draw call** with one shared bot shader. Palette from maker livery (overridable later by player paint jobs).
- **Joints** are visually real: ball/hinge joints with housings so limbs rotate convincingly with no visible gaps.
- **Detail:** a shared tileable detail texture set generated at boot into a small atlas (procedural canvas/shader: panel lines, scratches, edge wear, grime, hex vents), sampled with triplanar or box mapping in the bot shader. Edge wear driven by a baked per-vertex curvature/edge attribute.
- Every part has defined **sockets** (attach points) and **hurtbox capsules**.

### 5.1 Bot shader (`render/materials/botMaterial.ts`)
MeshStandardMaterial extended via `onBeforeCompile` (or a thin custom ShaderMaterial using three's PBR chunks):
- Per-material-ID albedo/metalness/roughness from a small palette uniform array.
- Procedural detail: panel lines, scratches, edge wear revealing bare metal, grime in cavities.
- **Damage uniform per part (0..1)** + hit-point uniforms (last N hit positions in part space): dents (vertex displacement toward inside around hit points), scorch/darkening, scratches increase, cracks emitting orange-hot glow at high damage, flickering emissives when damaged.
- Hit flash (white-orange fresnel pulse, 80 ms).
- Rim light term for silhouette readability.

---

## 6. Rig and animation (top priority)

### 6.1 Rig
Rigid mechanical parts on an Object3D joint hierarchy (no skinning — robots are rigid and this makes detachment trivial):
`root → pelvis(core) → spine → chest → neck → head`, `chest → clavicle.L/R → upperArm → forearm → hand → fingers`, `pelvis → thigh.L/R → shin → foot (→ toe)`.
Segment lengths come from the part dimensions, so tall/short/wide bots all animate correctly.

### 6.2 Animation system
Layered, procedural, data-driven:
1. **Pose library**: poses authored in code as joint rotations relative to a neutral fight stance, normalized so they work on any proportions (guard, jab extend, hook, uppercut, front kick, block, stagger, knockdown, taunts, victory poses, stretcher lying, peace sign hand, etc.).
2. **Moves** as data: phases `anticipation → active → recovery`, each with key poses, durations, easing curves (custom cubic beziers / overshoot), root motion, hitbox source (`fist.R`, `foot.L`, ...), damage/knockback, cancel windows, sounds, FX cues.
3. **Pose blender**: per-joint quaternion slerp with weights and per-body-region masks (upper body attack over lower body locomotion).
4. **Locomotion**: velocity-driven procedural stepping. Feet are planted in world space; a step triggers when the foot drifts beyond a threshold from its ideal spot; steps are arcs with heel-lift, alternating feet, step rate scales with speed and mass. Two-bone IK places legs; pelvis bobs and sways with weight transfer; chest counter-rotates. **No foot sliding.**
5. **Secondary motion**: spring-damper on head, antennae, cables, loose damaged parts; torso lean into acceleration; servo jitter at high damage.
6. **Hit reactions**: impulses applied to a spring layer on spine/chest/head/arm joints in the hit direction (scaled by force/stability), plus root knockback with ground friction; big hits trigger stagger or knockdown moves blended with the physical layer. Head snaps, then springs back.
7. **IK for attacks**: punch end-effector aims at the target's hurtbox (bounded), so hits visibly connect instead of whiffing past.
8. **Timing feel**: hit-stop (60–120 ms by force, both fighters freeze, slight vibration of the victim), camera shake (trauma-based, Perlin), brief slow-mo on KO and on part detachment, haptics on phone.

Anticipation must be visible but short (light jab 80 ms, heavy 250–350 ms), recovery leaves openings. Animations should be smooth at 60 fps and look weighty.

---

## 7. Combat

### 7.1 Spectator fights (no direct control)  — REVISED 2026-12-12
**The player never controls the bot during a fight.** The player's game is the build (garage) and the career (cups). Fights are AI vs AI and are watched like a televised prize fight. Everything in the fight exists to be *great to watch*: fluid, dynamic, readable, realistic, with drama.

- **Player input:** the build before the fight (no predefined styles), and **coach yells** during it. The HUD coach panel emits `coach:yell` `{ side, cmd }` (attack, defend, head, body, arms, legs, special) on the event bus; the combat side answers with `coach:ack` `{ cmd, until }`, and the panel shows the active order with a countdown ring and a short cooldown. Orders only bias the AI's utility weights for a few seconds. Each opponent has its own personality.
- **Input during the fight:** only spectator controls: playback speed (1x / 2x), Skip to result, Pause. Optionally a "cheer" tap that adds a crowd swell and a tiny momentum boost (cosmetic-first; keep it subtle).
- **Both fighters use the same AI**, parameterized by style, difficulty and bot stats. Difficulty now means "skill" of the opponent bot (reaction time, decision quality), and the player's bot skill comes from its parts (Head = reaction/accuracy) and career level.

### 7.1b Fight choreography (what makes it watchable)
A director layer above the two AIs shapes pacing so fights have structure, not a 90 s button-mash:
- **Phases / rhythm:** feeling-out (circling, feints, range-finding jabs) → exchanges (2–5 strike flurries with real responses: block, slip/dodge, counter, trade) → resets (step back, circle, taunt, shake off) → momentum swings (a big hit gives the hitter a pressure window; the hurt bot covers up, retreats, clinches or desperately counters) → finish (hurt bot staggers, finisher sequence).
- **Interactions, not isolated moves:** counters timed to the opponent's recovery, slips under hooks, parries with push-off, blocks that visibly absorb force (slide back), trades where both land, clinch/shove to break range, corner pressure against the ring wall, knockdown + count + get-up.
- **Footwork:** constant circling and angle changes, in-and-out bouncing at range, lateral steps, pivots; bots never stand still or stand toe-to-toe idling.
- **Readability:** every strike has clear anticipation; the defender's reaction is visible (head snap, torso twist, knee buckle, stumble steps); damage accumulates visibly.
- **No dead time, no loops:** the director prevents repetitive patterns (move-variety memory), breaks stalemates, and keeps average action density high.

### 7.1c Broadcast presentation
- **Camera director:** a set of shot types (wide master, side tracking, low hero angle, over-the-shoulder, ringside handheld, overhead, tight close-up on impact, slow-mo replay cam), chosen by fight events and shot-length rules (no cut faster than ~1.5 s except impact punch-ins; avoid crossing the 180° line within a cut sequence; always keep both bots in frame except deliberate close-ups).
- **Instant replays:** big moments (part detached, knockdown, chest explosion, KO, big crit) are recorded in a ring buffer of sim snapshots and replayed in slow-mo from a dramatic angle with a REPLAY bug, then cut back to live.
- **On-screen graphics:** broadcast HUD (names, makers, HP/part damage silhouettes, round timer), event callouts, a commentary ticker with short generated lines ("KODIAK lands a crushing hook!", "That arm is hanging by a wire…"), stat cards (strikes landed %, damage) during resets.
- **Rounds:** 3 rounds of 60 s with a 5 s between-round break (bots in corners, drone medics spray sparks, stats card, replay of the round's best moment). KO ends immediately; otherwise decision on damage.

### 7.1d Spectator fights: as built (2026-12-12)
- **Code map:** `combat/styles.ts` (six style weight tables, maker defaults), `combat/brain.ts` (per-fighter footwork, strike plans, reaction roll, defenses block/slip/duck/deflect/back/side/cover, counters, hurt modes cover/retreat/desperate/clinch, taunts), `combat/director.ts` (beats, who initiates, feel/exchange/reset/pressure/finish/clinch/knockdown/recover/break phases, momentum, stalemate breaker after 3.2 s, telemetry), `combat/commentary.ts` (ticker lines with variety memory), `combat/replay.ts` (pose ring buffer), `render/broadcast.ts` (camera director), `anim/moveLib3.ts` (slips, duck, deflect, cover, clinch, shove, feint, taunts).
- **Styles:** Balanced, Aggressor, Counter-puncher, Out-boxer, Brawler, Limb Hunter. `MatchOptions.playerStyle` / `enemyStyle` (no autoplay). The player's style is saved (`save.playerStyle`, SAVE_VERSION 3) and picked on the VS screen; each cup opponent has a `styleId` (`meta/cups.ts`); quick matches default to the maker's style (`MAKER_STYLE`).
- **Match flow:** 3 rounds x 60 s, 5 s corner break (bots walk to corners, stat card, replay of the round's best moment before the card), referee count after a knockdown (0.62 s per number, a badly hurt or often-floored bot can stay down for the ten: `KO_COUNT`, "COUNTED OUT"), KO ends the fight immediately, otherwise a decision on damage. Clinches are broken by the fresher bot's shove (1-2 s, hard cap 3.4 s).
- **Replays:** ring buffer of 660 frames of both rigs; clips of 66 frames before and 54 after the event; live replays need a score of 70+, at least 9 s apart and at most 5 per match; the KO is always replayed before the victory scene; replays play at 0.3x around the impact; the sim waits while a replay runs. Detached parts are re-attached to the body for the pre-event frames.
- **Camera (as built, Round 2; extended and partly superseded by 7.1g):** `render/broadcast.ts`. Shots: master (side-on medium from just outside / above the ring), side (closer tracking), corner (high 3/4), low (inside the ring at chest height, long lens), impact (same camera, telephoto punch-in, 1.1-1.5 s), knock (frames the downed bot), replay (corner orbit / low push-in / side dolly, always on the live camera's side). Every candidate position is tested against an analytic occlusion model (the eight padded wall slabs, the barrier sheet, the corner-post cylinders, the other fighter's feet-to-head capsule) for head / chest / hip rays with +/-0.3 m lateral offsets, for the current AND the predicted (0.22 s ahead) body positions; the solver sweeps azimuth / distance / height around the nominal shot and keeps the last solution first so the camera does not flip. Motion: low-passed fighter axis, azimuth follow limited to 1 rad/s, a slew-limited command position (0.75 rad/s) chased by critically damped springs, FOV fitted from the real smoothed pose (widens fast, narrows slow), rotation-only shake. The camera stays on one side of the fighters' line (180 degree rule; a blocked camera that cannot recover flips as a hard cut). Cut length >= 1.5 s except impact punch-ins. Regions: outside 6.35..7.4 m from the centre at 2.5..5.3 m, inside <= 4.35 m at 0.5..2.1 m. `tools/camcheck.mjs` replays whole matches and ray-casts the real arena meshes every 3rd sim frame (arena-blocked 0 / 1240 samples on seeds 1-5, other-bot-blocked 3-4 %, out-of-frame <0.5 %).
- **Tunables that changed:** `dmgScale` 1.25, `chestHpMul` 1.7 (fewer reactor explosions), get-up odds raised for hurt bots, 60 Hz joint rate limiter 36 deg/step (nothing above 40).
- **`window.__bb`:** `quickMatch({a, b, styleA, styleB, difficulty, seed})`, `getState()` (round, phase, director phase and momentum, current shot, replay active, per-part HP, per-fighter strike stats, commentary lines), `skipTo('fight'|'victory'|'stretcher')`, `setTimeScale`, `step(n)`, `freeze(true)`, `setSpeed(1|2)`, `skipResult()`. URL: `?scene=fight&a=..&b=..&styleA=..&styleB=..&seed=..`.

### 7.1e Motion pass 1 (as built, 2026-12-12)
- **No limiter reliance:** every move now plays at <= 40 deg/frame (60 Hz) with `Animator.rateLimit = false` (`tools/motionprobe.mjs --raw 1`; the 36 deg safety limiter never fires). Generic causes fixed in `anim/`: the two-bone IK has a minimum fold (`solveTwoBone`: hinge never closes past ~145 deg) and a soft lock-out warp (arms only, legs keep planted feet exact); hand targets obey a servo speed (`HAND_SLEW`) and a turn-rate limit around the shoulder (`HAND_TURN`, a hand dragged across the body no longer whips the arm); pose-owned foot targets obey `FOOT_SLEW`; crossfades are adaptive (`transitionTime`: bigger pose gaps take longer, up to 0.24 s); arm pose channels `ax` are shoulder-relative (broad shoulders keep the arm shape). Reaction poses (`hitHeavyA/B`, `stagger`, `flinch`, falls) throw the arms wide and low (hands >= 0.4 arm lengths from the shoulder) instead of folding them onto the chest.
- **Locomotion:** a dodge or lunge faster than any run (`Locomotion.air`) is an airborne hop: both feet leave the floor together and touch down with a mass-scaled landing thump (`Animator.footfall`); feet taken over by a kick or a fall glide to their spot instead of snapping.
- **Stance per style (`anim/stylePose.ts`):** knee bounce, heel lift (`hl0/hl1` channels), weight shift, shoulder weave, head movement, crouch, lean, hand height / width and chin, per style, scaled by mass (heavy bots bounce slower and smaller). Out-boxer bounces on its toes at ~10 rad/s with a long high guard; brawler sits low and hunched with a wide slow sway; counter-puncher hangs back with low hands and a weaving head. `Animator.setStyle` is called by the director. Strikes lift the rear / pivoting heel (`hl`), whiffs over-extend (chest and shoulder springs, pelvis lurch) and landed hits recoil the attacker (`Fighter.update`, `World.resolveHit`).
- **Defence amplitude** (`tools/defmeasure.mjs`): slips move the head ~0.4 m sideways and 0.3 m down with a 30+ deg torso roll, the duck drops the head ~0.7 m, deflect and cover are twice as big as before, the dodge-back leans 0.4 rad.
- **Clinch:** both hands are IK-aimed at the partner (`Fighter.twoHandAim`: one on the neck side, one on the shoulder top, elbows flared), bodies lean in (knees bent, hips back), the two fighters play mirrored 1.2 s struggle loops (`clinchHold` / `clinchHoldB`: one drives while the other braces, the pair rocks along its axis in `World.updateClinch`), the break is a two-palm shove aimed at the chest plate.
- **Referee count:** the get-up is gated by the count (`holdAfter` on every fall: the body lies until `getUpAt`), so a badly hurt bot really can be counted out (`KO_COUNT`); heavy machines haul themselves up slower (`runner.speed`).
- **Replays:** live replays wait for a calm ring (no bot down, stunned, staggering, clinched, attacking or about to explode; one second of calm; the clip is dropped after 14 s) so they never start during the referee count.
- **Ending mix tuning** (`combat/tuning.ts`): `dmgScale` 1.3, `chestHpMul` 1.85, `coreHpMul` 0.85, `limbDetachMul` 0.92, count-out odds `(0.5 - hp) * 1.1`; body shots (`aimPref` core) are allowed for punches. 96 matches: see README / the motion report.
- **Tools:** `tools/matchstats.mjs` (endings, activity, per-style behaviour), `tools/motionprobe.mjs` (per-move raw deg/frame, foot slide), `tools/spiketrace.mjs`, `tools/animsheet.mjs` (close-up contact sheets, `--live 1 --hit k` follows a real fight), `tools/defmeasure.mjs`.

### 7.1f Motion pass 2: flow, one-arm fix, grappling (as built, 2026-12-12)
- **Inertialized transitions** (`Animator.composePose`): a new move / state no longer crossfades from a frozen pose; the offset between the current output and the new pose decays as a critically damped spring that carries the current channel velocity (Bollo-style, `x(t) = (x0 + (v0 + w x0) t) e^(-wt)`), with `w` scaled by mass (heavy bots settle slower). Pelvis angles wrap by 2 pi so a fall never spins the long way. Free-body / foot-owned transitions keep the legacy crossfade.
- **Continuous life layer:** idle breathing, weight shift, head and hand wander are phase accumulators with noise-modulated rates (never a loop seam), scaled by fatigue (`Animator.tired`: lower crouch, sagging hands, heavier breathing) and damage (`hurtK`); the layer keeps running at 40-55 % under strikes so a punch rides on a living body instead of replacing it.
- **Kinetic chain** (`moves.ts` `LEAD_BY_NAME`): for strikes and specials each channel samples its track a few ms ahead or behind (pelvis +45 ms .. spine .. arm .. wrist .. head -16 ms), so the hips fire first and the fist follows; kicks use 0.18x of it (a leg is already a chain). Each strike gets +-7 % speed and +-14 % amplitude jitter (`runner.amp`) so no two jabs are identical.
- **One-arm fix (root cause):** `Fighter.substitute` turned every punch of a missing arm into a short shoulder bump even when the other arm was fine. Now `anim/moveLib4.ts` builds mirrored moves (`jab~`, `cross~`, `hook~`, `uppercut~`, `haymaker~`, `piston~`, `jet~`, `buzzsaw~`, `tesla~`: arm channels swapped, twist rescaled for the lead/rear asymmetry, hit source swapped) and the remaining arm throws them; the shoulder check is only used when BOTH arms are gone. `tools/strikeprobe.mjs` audits every strike on a stationary target with both / left / right arm gone (hit, contact gap, arm extension, elbow flex).
- **Contact:** punches and kicks aim so the fist / foot stops a few cm inside the target surface instead of burying itself (kick sink -15 cm -> -3 cm); kick hit-sphere multipliers 1.7 / 1.9 / 1.8 -> 1.5 / 1.7 / 1.6 (no "hit without contact" at long range).
- **Grappling** (`combat/grapple.ts`, `combat/grappleLib.ts`): a grapple reuses the fighter state `clinch` (so the brains, the director's `clinch` phase, the camera's clinch shots and the replay calm test all work unchanged). `GrappleSystem` runs a paired choreography: both bots play a matching move (built per stance mirror and throw direction, `GrappleDef.atk / vic`), the world places the victim along monotone-cubic key curves in the attacker's start frame (`place`, attacker root motion `root`), hands are pinned to anchors on the partner's body by a SECOND arm pass after both bodies are posed (`Animator.resolveArms`, full aim weight, 120 ms blend in/out), and a feedback term draws the victim in when a hand cannot reach (`pull`). Events deal damage through `World.grappleHit` (hit sink events with `knockdown` for slams, so shake / hit-stop / replay / commentary / callout fire as for a knockdown); a throw ends by handing the victim to `Fighter.finishThrow` (the landed segment of `knockBack`) so the referee count, get-up and KO hold are the normal ones. Grapples: `plumKnee` (collar tie, two knees, shove-off, victim staggers), `hipThrow` (spin in, flip over the hip, victim lands on its back), `slam` (body lock, lift flat across the arms, drive into the floor). The sink gets `grapple(id, atk, vic)` and the director emits `grapple` (+ commentary, callout with the grapple name).
- **Who grapples:** the director turns a clinch into a grapple when it would have shoved (`FightDirector.pickGrapple`: needs a working arm and both legs; probability `0.25 + style.grapple`; heavier bots slam, lighter ones hip-throw), and a quiet-moment "grab beat" sends a grappler in for the tie-up. `style.grapple`: brawler 0.65, balanced / aggressor 0.3, limb 0.2, counter 0.18, out-boxer 0.08.
- **Tools:** `tools/grappleprobe.mjs` (hand-to-anchor error per grapple across maker pairs, end state, ring bounds), `tools/strikeprobe.mjs`, `tools/animsheet.mjs --c0 "0:!grapple:hipThrow" --follow 1` (close-up grapple sheets), matchstats prints grapples per match / style and hand error.

### 7.1g Camera pass 3: premium broadcast coverage (as built, 2026-12-12)
- **Shots** (`render/broadcast.ts`, `ShotId`): `master` (side-on medium, 6.6 m, eye 3.5 m, 21-46 deg lens), `side` (closer tracking, 5.2 m), `close` (upper-body crop, long lens 11-30 deg, 6.2 m), `high` (true overhead / high-wide boom over the ring: 5.5-7.3 m up, 40-55 deg elevation, never inside the hanging jumbotron box), `corner` (3/4 high), `low` (inside the ring at the knees-to-chest, long lens), `impact` (same camera, telephoto punch-in), `knock` (frames the downed bot), `replay`. Tool pins (`bc.pin`): hero -> low, ringside -> side, overhead / highwide -> high, ots / tele -> close, impact -> master; a pin is a strong preference, never a licence to film through a post (the director covers with another shot while the pinned one has no clear placement).
- **HUD-safe headroom:** the scorebug and the bottom controls are measured from the DOM layout boxes every 0.5 s (`FightScene.measureSafeBand` -> `bctx.hudTop / hudBot`, NDC; about 0.71 / -0.76 at 844x390, 0.71 at 780x360, 0.71 at 915x412, 0.76 at 1280x720). The aim height is solved (`frameAim`) so the fighters' vertical extent is centred in the window [-0.78, hudTop - 0.085] and the lens is fitted (`fitFov`: full bodies, upper bodies for `close`, victim + contact point for `impact`) so both head tops stay under the scorebug and the feet above the bottom bar. The lens widens fast and narrows slowly. KO and victory cameras use the same window (`Broadcast.frameBoth`, `titleSafe` for the victory card).
- **Occlusion** (analytic, runs every frame for the camera on air and for every candidate): the eight padded wall slabs, the see-through energy barrier (up to 2.36 m), the eight corner-post cylinders (r 0.3, to 2.55 m, at radius 5.36 m), the hanging jumbotron box and the other fighter's feet-to-head capsule; rays to head, chest and hips with +-lateral offsets, for the current AND the predicted (0.22 s) positions. Strictness is graded (`RELAX_W`): strict with prediction first, then looser, so there is almost always a shot; a camera that would sit within 1 m of a post or frame a post beside a head (angular test) is rejected. The solver sweeps azimuth / distance / height around the nominal shot; an urgent slew (2.4 rad/s) is used only when the camera on air is, or is about to be, blocked. A fully hidden head (3 lateral rays blocked) cuts after 70 ms to another clear shot (`pick(relaxed)`); an unplaceable shot cuts after 250 ms.
- **Rhythm:** weights per director phase (master in calm phases, side / close in exchanges, close / low in finish and pressure, side / corner / high in clinches, master when recovering); no cut is repeated within the last shots; two coverage cuts then back to the master; a cut must be a real change (>= 24 deg azimuth, or >= 15 deg elevation, or a lens ratio > 1.5, or a distance ratio > 1.5: no jump cuts), minimum 1.5 s except forced rescues; measured average 2.3-3.4 s, a handful of forced short cuts per minute only when a bot walks into the sight line.
- **Impact punch-in:** same camera, lens 9-40 deg, aimed between the contact point and the action; the pair is framed while it fits in <= 33 deg (checked every frame, hysteresis to 38 deg), else the victim; if a head would leave the safe window the lens widens to the pair and the punch-in ends. Never a cut.
- **Hit-stop and camera kick:** one hit-stop path (`FightScene.impactFeel` -> `requestHitStop`, `loop.hitStop = max(freeze, now + ms)`, never stacks): 40-90 ms scaled by force (`TUNE.hitStopBase 40` + `hitStopForce 50` x force), none below force 0.4, +10 ms on a crit; parry / block / detach / specials 40-90 ms. Each of them also calls `cam.kick(dx, dz, force, dy)`: an underdamped spring (w 34, zeta 0.3) on the image shift and zoom (lens ROTATION only, the camera never moves; the image only drops, never rises into the HUD; zoom <= 9 %) that keeps ringing through the freeze.
- **Replays:** five styles (0 corner orbit, 1 low push-in, 2 side dolly, 3 close tele, 4 high boom orbit), side-on to the blow on the live camera's side, wide azimuth search so they stay clear of posts; the KO replay uses them too. Replays hide the top HUD (`.bb-fight.replaying`).
- **Victory / stretcher:** the victory camera sits above the barrier in front of the winner, slid to the nearest azimuth with a clear sight line (head, chest, hips) and no post within 1.7 m, the robot fitted under the VICTORY card (slow push-in); the stretcher camera is a tracking shot outside the ring (6.9 m, 3.8 m up) orbiting with the stretcher and choosing a post-free azimuth; the gag close-up cuts in 0.4 s later so the first frame is never the black underside.
- **Measuring** (`tools/camcheck.mjs`, `tools/camsheet.py`): per sampled frame it ray-casts head / chest / hips of both bots against the REAL arena triangles and the other bot (hidden head / body / fully hidden), counts heads inside the real HUD band, feet below the bottom bar, out-of-frame, cut lengths, camera acceleration (cuts excluded), compute cost, forced-cut reasons (`tele.cutWhy`, `tele.shortLog`), per-shot breakdowns and the rejection counters of the solver (`bc.dbg`). Flags: `--w --h --scale --dpr --sheet N --win a,b --pin <shot> --skipTo victory|stretcher --koAt <s>`; the layout runs at the real viewport while `--scale` shrinks only the render resolution. Baseline -> now (3 seeds x 62 s, 844x390, 3720 samples): fully hidden frames 0 -> 0, head hidden 8 -> 12 (0.3 %; the new `high` / `close` shots are harder than the old ones), heads in the HUD band 136 -> 1 (they were every impact punch-in), average cut 2.2-2.8 s with 8 forced cuts under 1.5 s in the 3 minutes; pinned `low` (hero) fully hidden frames 199 -> 1, `side` head hidden 7 -> 1, `overhead` elevation 25 -> 48 deg. Known gaps: a bot overlapping the other in a clinch still hides part of the picture for a moment (anyRay 47 / 3720, almost all bot-on-bot, head hidden 0.3 %); the victory camera does not try to see the loser lying at the wall; the stretcher gag close-up (`scenes/stretcher.ts`) is not occlusion-tested.

### 7.2 Hitboxes
- **Hurtboxes**: capsules per part, attached to joints (head, chest, core, upperArm/forearm L/R, thigh/shin L/R). Hit part = which capsule got hit.
- **Hitboxes**: spheres on the striking fist/foot active during `active` phase; tested with **swept sphere vs capsule** from last-sim-frame position to current (no tunneling). One hit per target per move-activation.
- **Body collision**: fighters' torso capsules push apart (mass-weighted) so they never interpenetrate. Ring is a circle/octagon boundary with soft push.
- Blocking: if blocking and hit comes from the front ±70°, arms take reduced (chip) damage, attacker gets pushback; blocks drain energy.

### 7.3 Damage model
- Every part has HP. Damage = movePower × fighterPower × (1 − armor) × crit × random(0.9–1.1). Hits to a detached part's area go to the parent (chest).
- Part damage state (0–1) drives visuals continuously; thresholds add effects: 40 % smoke wisps, 65 % sparks and flicker, 85 % heavy smoke, hot cracks, loose wobble.
- **Detachment:** when a limb/head part is ≥ 70 % damaged and receives a hit with force ≥ threshold, roll `p = clamp((damage−0.7)/0.3, 0, 1) × forceFactor × 0.6`. On detach: part becomes debris rigid body with the hit impulse + spin, spark fountain + oil spray from the stump, slow-mo 0.4 s, camera punch-in, stump keeps sparking. Rare but possible; tuned so a typical fight sees 0–2 detachments.
  - One arm lost: fights one-armed (moves using that arm are replaced by shoulder-check).
  - One leg lost: drops to a hop/limp locomotion mode (slow, comedic, still dangerous).
  - **Loss conditions**: both arms detached; both legs detached; head detached; **Chest destroyed** (Chest HP 0 → reactor overload: flicker, beeping 1 s, **explosion**, chest blows open, bot collapses). Core HP 0 → collapse KO.
- **Time-out (90 s)**: winner is the one with the higher remaining total HP %. Draw → the player wins ties (keep it feel-good).

### 7.4 Energy
Energy bar regen over time; spent by Special, Block (per hit absorbed), Dodge. Low energy = slower attacks.

### 7.5 AI
Utility-based state machine: spacing (in/out of range), attack selection (weighted by range, opponent state, combo chances), blocking/dodging reactions with reaction-time from Head stats + difficulty, punishing whiffs, retreating when hurt, using specials smartly, targeting damaged parts at higher difficulty. Difficulty tiers per cup. Must look like it is fighting, not twitching: commit to plans for 0.5–1.5 s, add idle feints and stance shifts.

### 7.6 Match flow
Pre-fight intro (camera flyby, both bots walk in, name cards "VS") → "3, 2, 1, FIGHT!" → fight (3 × 60 s rounds, spectator view) → KO/decision → slow-mo final hit replay angle → **Victory scene** → **Stretcher scene** → Results (rewards, XP, parts won).

---

## 8. Scenes

### 8.1 Arena
Octagon ring with low walls and glowing LED edge strips; dark concrete/steel floor with roughness variation, painted center logo, scuffs; overhead truss with 4 spotlights (fake volumetric cones, additive), big screens with emissive content, crowd as instanced low-poly silhouettes with phone-light sparkles and wave animation in a vertex shader; haze via fog + gradient backdrop. One main shadow-casting light tightly fit to the ring. Each cup has an arena **theme variant** (colors, logo, backdrop).

**Look (as built, Round 2):** a dark hall with a brightly lit ring. The venue (stands, crowd, back wall, screens' surroundings) is near-black and only picks up spill from the ring, the LED boards and phone lights; the ring is lit by one physical `SpotLight` key (650 cd, neutral white, penumbra 0.62, shadow-casting, aimed at the centre from above), two narrow non-shadow rim spots (themed, 40 % toward white) and a crisp gobo light pool per truss lamp on the canvas, with white beams over the ring. The base grade is neutral-to-cool (charcoal walls and floors, shadow tint slightly blue); each theme (Rust Belt amber, Neon Circuit magenta/cyan, Sandstorm gold, Glacier Crown ice blue) only tints LEDs, screens, the see-through barrier and the rim. Structure uses a trace of the environment map (`envMapIntensity` 0.28) and 12 % fresnel rim (`Livery.rim`), bots the full environment so they pop. The ring LED strips stay bright, strips beyond the ring radius dim towards the stands.

**Graphics pass (arena, as built):** the crowd is two draw calls: the first rows (budget 240 / 170 / 120 per tier) are ~170-triangle 3D people, everything behind them is a **one-quad impostor** whose figure (head with hair or cap, neck, shoulders, sleeves, hands, phone, hand-held sign) is evaluated as a 2D signed-distance shape in the fragment shader, with the same palette, prints (hoops, chest logo, zip) and the same per-person behaviour state as the 3D people (`BEHAVE` GLSL chunk: idle sway, clap, phone, arms-up, wave, gasp, camera-flash pops, sitters). Impostors are cylindrical billboards (60 % towards the camera) so the flat figures never turn edge-on; they cost 2 triangles each, so the crowd went from ~125k to ~20k triangles. Placement is jittered (row, depth, yaw), has empty seats, kids and tall people. Lighting per person is evaluated in the vertex shader: the ring's spill, three slow sweeping house lights (white + the two theme colours) and a depth falloff. Signage: the sponsor strip now only packs as many logos as fit without overlapping (it used to overprint twelve names into 2048 px). Also: dust motes drifting in the key cone (`motes.ts`, one `Points` draw, high 520 / med 300 / low off), red and blue glowing bands on the four ring posts behind the fighters (LED kinds 4 / 5), canvas lettering ("BATTLEBOTS" along both long sides, worn by the scuffs), a calmer energy barrier, per-theme grade a little punchier (bloom 1.08, vignette 1.2, contrast 1.13 for Rust Belt).

### 8.2 Victory scene
In-arena, after KO: confetti + pyro jets + spotlight on winner, camera orbits low; winner plays a maker-specific victory pose (KODIAK chest pound, ZEPHYR backflip-lite spin, TALON blade-wipe, VOLTA arc-charge, AEGIS salute). Title card "VICTORY" / "DEFEAT" (from the player's view).

### 8.3 Stretcher exit (signature gag)
A sleek **floating futuristic stretcher** (hover pads with blue glow, small thrusters, bobbing) glides in pulled by two tiny drone medics. The loser lies on it **with all its current damage** (missing parts placed on the stretcher next to it; detached head lies on its side next to the body). As it floats off toward a glowing **"REPAIR BAY"** door, the loser's remaining hand pops up into a **peace sign** (or thumbs-up / little wave / finger-guns; random). If the head is detached, the head turns and winks/blinks its optics at the camera. A small caption pops: *"Relax. They're always fine."* (rotating gag captions). Camera tracks it, then cut to results.

### 8.4 Garage (bot builder)
Dark studio with a turntable, soft key + rim + floor reflection. Bot rotates (drag to rotate, pinch zoom). Slot tabs around the bot; selecting a slot zooms the camera to that slot. Part list as cards (maker logo color, tier stars, stat deltas green/red vs equipped, owned/price). Stats panel with radar chart: Power, Speed, Armor, Energy, Stability, Reach. Height & weight readout, overload warning, set bonus indicator. Live preview swaps part with a satisfying assembly animation (part flies in, clicks, sparks).

### 8.5 World map and cups
A stylized holographic globe (dark sphere with glowing continent dots/lines generated procedurally from a low-res land mask, atmosphere fresnel) the player can spin; cup locations are pins with glow. Cups (unlock in order, increasing difficulty and rewards):

1. **Rust Belt Open** — Detroit (intro cup, 3 fights)
2. **Neon Circuit** — Tokyo (3 fights)
3. **Iron Canal Classic** — Rotterdam (4 fights)
4. **Carnival of Steel** — Rio de Janeiro (4 fights)
5. **Sandstorm Grand Prix** — Dubai (4 fights)
6. **Glacier Crown** — Reykjavik (4 fights)
7. **Orbital Championship** — Lunar Dome (final, 5 fights, boss bot)

Cup screen shows a bracket; opponents are pre-built bots with names and personalities ("Grandma Gearbox", "Tin Lizzie", "Kilowatt Kid"...). Winning gives credits; winning a cup unlocks the next and awards a part. Losing a fight in a cup = cup lost, retry (no harsh penalty, just pay repairs? No: keep it free and positive).

### 8.6 Menus / UI
- Visual style: dark graphite surfaces with ONE strong accent (signal amber `#ffb020`; maker / cup colours are small identity marks only), condensed italic display type, clean UI type, tabular numerals, crisp inline-SVG icons (no emoji), generous spacing on an 8 px-style grid, panels with a single soft edge. Avoid backdrop-filter and big blurred shadows (phones).
- **As built (UI overhaul)**: fonts are bundled Latin subsets of Barlow Condensed (display, 700 / 800-900 italic), Barlow (UI text) and Oxanium (numerals, canvas text in the arenas). One fluid unit `--u` (about 4 px at 844x390, clamped 3.6-6 px) sizes everything, so a 48 px touch target is `12u`. Tokens, buttons, chips, stat rows, toasts and dialogs live in `src/ui/styles.ts` + `kit.ts`; per-screen layout in `src/ui/screens/css.ts`; the icon set in `src/ui/icons.ts`. Motion is transform / opacity only (staggered `.st` entrances, press feedback, count-ups, an emblem wipe between screens). The fight HUD (`src/combat/hud`) uses the same unit and palette: top scorebug (two fighter plates around the round clock), lower-third commentary at bottom left, spectator controls (speed, Skip, Pause) at bottom right. Settings > Resolution (Auto / Performance / Balanced / Sharp) drives `GameRenderer.setResolutionMode`.
- Motion: every element enters with staggered slide+fade (cubic-bezier .2,.8,.2,1), buttons have press depth + haptic tick + click sound, focus glow. Screen transitions with a diagonal wipe.
- **Phone-scale pass (round 2 feedback)**: `--u` is about 3 px on an 844x390 phone (`clamp(2.7px, min(.8vh, .37vw), 5px)`), body text 11-12 px (`--t-s` / `--t-m`), kickers 9.5 px, headings 17-21 px, every tap target at least 44 px (`--tap`). Less decoration: no kicker lines, no sheen / pulse, flat panels, thin dividers; home is three icon buttons plus one Up Next card (NEXT FIGHT and QUICK BATTLE). Screen changes are a 220 ms dark fade out and a 280 ms fade in with a 1 percent scale settle (no wipe bars, no emblem, nothing high-contrast). The fight HUD is a slim scorebug: a thin health bar per fighter along the top edge, name + percent + mini part-damage silhouette under it, a small round clock in the middle, a one-line commentary strip bottom left and three small round spectator buttons (1x/2x, skip, pause; 44 px hit areas) bottom right.
- **Testing build**: `TEST_UNLOCK_ALL` (`src/meta/flags.ts`) owns every part and opens every cup on load, also for existing saves (applied in `Game.ensureCups`). The economy (prices, rewards, salvage, cup unlocks) is untouched; flip the flag to `false` to bring it back.
- **Quick Battle** (Home): the current bot against a random opponent (`meta/quick.ts`: random part per slot from any maker, random name and style, difficulty from the mean part tier of the player's build, random arena theme) in a synthetic one-fight cup (`QUICK_CUP_ID`). Flow: VS (tale of the tape) -> fight -> results with a small flat payout (`Game.settleQuick`, no cup progress, no part drops) and REMATCH / NEW OPPONENT / HOME.
- Screens: Title (bot idling in garage light, "TAP TO START"), Home hub (Play / Garage / Shop / World Map / Settings), Garage, Shop, World Map, Cup Bracket, Pre-fight VS screen, HUD, Pause, Results, Settings (quality tier, sound, haptics, show FPS).
- **HUD**: top left/right: bot name, maker icons, total HP bar (segmented, with delayed "damage trail"), energy bar; **body damage silhouette** per fighter (head/chest/core/arms/legs, each colored green→yellow→red→flashing, X when detached); center top: timer. Combo counter and damage numbers pop near the target. Big hit text ("CRITICAL!", "PART DESTROYED!", "ARM OFF!"). Controls are semi-transparent, large, and react to press.

---

## 9. Progression and economy
- Start with a full Scrapyard bot and 1,000 credits.
- Fights pay 300–2,000 credits by cup tier (+bonus for detachments, flawless). Parts cost 400–6,000.
- Save in Capacitor Preferences (localStorage on web). Versioned save schema.

---

## 10. Audio
Procedural WebAudio, no external assets: impact thuds (filtered noise + low sine thump + metallic ringing via inharmonic partials), clanks, servo whines tied to joint velocity (quiet), footstep stomps scaled by mass, sparks crackle, explosion, crowd bed (filtered noise swells, cheers on big hits), UI clicks/whooshes, a simple driving synth music loop for menus and fights (built from a small sequencer). Master/music/SFX volume, ducking on big hits.

---

## 11. Performance budgets and tiers

Targets: **60 fps on mid-range Android**, stable 30+ on low-end, < 300 MB RAM, cold start to title < 4 s.

- Draw calls in fight: **< 120**. Each bot part is one merged mesh (≈ 15 draw calls per bot). Arena merged by material; crowd is 1–2 InstancedMeshes; all particles in 1–2 draw calls (instanced/points with shared atlas).
- Triangles: bot ≤ 40 k, arena ≤ 80 k.
- Lighting: 1 shadow-casting directional/spot (shadow map 2048 high / 1024 med / 512 low, tight frustum, updated every frame only around the fighters), + 2–3 non-shadow lights + PMREM env map from a procedurally built arena environment (computed once). No real-time GI.
- Post: one `EffectPass` merging bloom (mip-chain, threshold on emissives), tonemapping (AgX or ACES), vignette, subtle chromatic aberration pulse on hits, color grade per arena; FXAA/SMAA on high only; MSAA off on mobile.
- **Dynamic resolution**: render scale adapts (0.6–1.0 of device-pixel-ratio-capped size) to hold frame time; DPR capped at 2 (1.5 on medium).
- Quality tiers Low/Medium/High auto-picked by GPU string + first-seconds benchmark, overridable in Settings.
- Fixed 60 Hz sim, render interpolation, no allocations in hot loops, object pools, shader pre-compile at boot (`renderer.compile` on a scene with every material variant) to avoid in-fight hitches.

---

## 12. Milestones
- **M1 Core**: scaffold, renderer/post/quality, arena, hard-surface kit, all part builders, rig, garage turntable preview.
- **M2 Fight**: animation system, locomotion, moves, hitboxes, damage + visuals, detachment, AI, HUD, match flow, victory + stretcher.
- **M3 Meta**: menus, garage UI, shop, world map, cups, saves, audio, settings.
- **M4 Ship**: Capacitor Android, GitHub Actions APK + Pages preview, perf pass on device, polish.

## 13. Testability (for automated review)
- `?debug=1` shows FPS/draw calls/triangles overlay.
- `window.__bb` API: `quickMatch(playerBuild?, enemyBuild?, opts)`, `setAutoPlay(true)` (player bot driven by AI), `getState()` (scene, timer, part HP per fighter, detached parts, fps), `goto(screen)`, `forceDetach(fighter, part)`, `setTimeScale(x)`, `skipTo('victory'|'stretcher')`.
- URL params: `?scene=arena&autoplay=1&seed=123&quality=high`.
- No console errors or warnings in a normal session.
