---
title: Maneuver trainer
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Maneuver trainer

> **On hold (owner decision, 2026-12-13).** Do not build or publish this as a Lab app yet. The owner wants to talk with the author of Speedwall Lab about partnering first; the outcome may change scope, ownership and where this lives. The spec stays as a draft for that conversation. Unaffected: the extractor fix `flight-model-blocks` and our own in-game measurements.

An animated dogfight drill player for Star Citizen ship combat: page `trainer.html` of https://lab.starorg.tools/. A library of short scripted maneuvers, each played back in 3D for a chosen ship against an opponent, with the pip, the held inputs and a timeline. Drills are data run through a flight model fed by game-file flight records and our own in-game measurements.

## Goal

- Show a maneuver so a pilot can copy it: what the ship does, what the hands do, what the pip does, when.
- Motion is computed, not drawn: the same drill replays with another ship and changes with that ship's numbers.
- Every number on screen is traceable to a game record or to our own dated measurement, or marked as a model choice.
- Light enough for GitHub Pages: kilobytes of drill data and a small set of low-detail meshes.

Users: a new combat pilot (pick a drill, watch at half speed, read three notes, fly it in Arena Commander); a pilot changing ship or controls (replay a drill with the new ship, on HOSAS, with their own binds); a squadron trainer (share a link to one drill, ship pair, camera, time stamp); the drill author (a small JSON file, tests say what breaks).

## Depends on

- [unified-lab](unified-lab.md) phase S1: registry row `trainer` / `trainer.html`, nav label "Maneuver trainer", home group Training. This spec defines no group or label of its own.
- [loadout-workbench](loadout-workbench.md) phase 1: `public/loadout*.json` `ships[].flight`, the one per-ship stats bake. The trainer bakes no second copy of it.
- [merge-mcsim](merge-mcsim.md) M5 (`src/ship3d/`, `src/shared/ballistics.ts`, three in the lockfile) and M4 (`scripts/sim/glb.py`, `_simplify` in `scripts/sim/build_data.py`, the `sim` uv group); M1 for the asset fetch.
- [stick-tester](stick-tester.md) ST1 (the same work as merge-bindscape BS2): the shared `src/input/` module, of which the trainer takes the device views (`src/input/view/`) and the naming helpers, not the pad source.
- [merge-bindscape](merge-bindscape.md) BS1: `src/binds/devices/`, the Star Citizen `actionmaps` adapter, the baked default binds (`public/binds/data/games/star-citizen/actions(-ptu).json`).
- sc-gamedata extractor spec `flight-model-blocks` (`~/git/sc-gamedata/docs/plans/specs/flight-model-blocks.md`, being drafted): publishes both boost blocks, both limiter sets and the model flag. Corrected boost data reaches this page through `loadout*.json`. Until then see Fallback under Phases.

## Scope

In:
- Drill library; 3D playback of own ship and opponent with range, closure, velocity vectors; cameras orbit, chase, top, side; cockpit-style pip view with lead and lag modes.
- Input overlay for mouse + keyboard, dual stick (HOSAS), stick + throttle (HOTAS), optional pedals, showing the default binds or the player's own from their `actionmaps` file.
- Timeline: play, pause, scrub, slow motion, single step. "Correct" and "common mistake" versions of one drill.
- Three short texts per drill (thrust, nose / roll, how to practise in game); ship choice for both sides (ships with a measured acceleration set only, see Model); LIVE / PTU channel.

Out:
- Flying the ship yourself (live input), scoring the user, accounts, leaderboards; atmosphere, gravity, damage, power-triangle effects on thrust, missiles, multi-ship fights, turrets; NAV-mode drills in the first phases; a drill editor UI (authoring is a JSON file + dev server); editing binds (that is `binds.html`).
- Any third-party code, data, drill content, text, assets, layout or video (see Third-party research).

## Data

Verified by opening the files on 2026-12-13: `~/git/sc-gamedata` datasets (LIVE `_build` 4.10.201.48085, PTU
5.0.203.55743) and raw records (`extracted-data/`, same LIVE build; the Lab's `.tmp/records/{live,ptu}`, PTU 5.0.204.35660).

| Source | Fields (verified present) | Notes |
|---|---|---|
| `data/game-ships.json` `vehicles[].flight` | `scmSpeed`, `maxSpeed`, `boostSpeedForward`, `boostSpeedBackward`, `pitch`, `yaw`, `roll` (deg/s), `positive/negativeLinearTimeToFullSpeed` (s), `positive/negativeLinearScale`, `positive/negativeAngularScale`, `linearAccelDecay`, `angularAccelDecay`, `stunThresholdGs`, `controller` | Non-null on 1029 of 1104 LIVE vehicles. Gladius: SCM 226, NAV 1193, boost 520 / 268, 68 / 52 / 200 deg/s, linear scale z +1.036 / -0.518 |
| same, `flight.boost` | `accelMultiplierPositive/Negative`, `linSpeedMultiplierPositive/Negative`, `angAccelMultiplier`, `angVelocityMultiplier`, `rampUpTime`, `rampDownTime`, `idleCost`, `linearCost`, `angularCost`, `thresholdRatio` | **Carries the `afterburnerNew` values** (checked field by field). Gladius: accel + 1.3 / 1.55 / 1.3, - 1.3 / 1.2 / 1.3; lin speed + 1.2 / 1.35 / 1.2; angular 1.15 / 1.0 / 1.15 |
| same, `flight.boostCapacitor` | `max`, `regenPerSecond`, `regenDelay` | Gladius 20, 0.75, 0.2. Equal in both boost blocks, as are ramp times, costs and `thresholdRatio` |
| raw `entities/scitem/ships/controller/controller_flight_aegs_gladius.json` (`IFCSParams`) | legacy `afterburner` block (accel - 1.3 / 1.4 / 1.35, angular 1.2 / 1.2 / 1.2, lin speed 1.0) beside `afterburnerNew`; top-level `maxAngularVelocity` 68 / 200 / 52, `pitchYawLimiterType` Ellipsoid, `linearLimiterType` NormalizedUniformWithMaxRadius; `speedProfile` (`angularVelocity` 77 / 200 / 55, both `…TimeToFullSpeed`), `accelerationData`, `jerkProfile`; `ifcsCoreParams.spoolUpTime` 3 s | Not in the dataset. 277 of 493 controller records carry both boost blocks and the two differ on all 277 (angular velocity multiplier included) |
| raw `ifcs/ifcsgamemodeparams_default.json` | `enableNewModel` false | False on LIVE 4.10.201.48085 and on PTU 5.0.204.35660. In the Lab dumps and `extracted-data-full`, absent from the pruned `extracted-data` |
| `game-ships.json` `totals` | `thrustMain` 4,648,004, `thrustRetro` 192,000, `thrustManeuver` 10,500,000 (N, unit inferred) | Sums only; no direction per maneuver thruster; no `mass` on any vehicle |
| same | `boundingBox {x,y,z}` (Gladius 17.5 x 21 x 5.5), `name`, `recordName`, `loadout.weapons[].stations[].control` | Target size for the pip view; pilot guns |
| `data-ptu/game-ships.json` | same keys | `flight` differs from LIVE on 9 records (7 F8C variants, 2 S65 Stingray) |
| `data/game-weapons.json`; Lab `public/ttk.json` | `speed`, `range`, `spread`, `ammo.lifetime`; `guns[]`, `ships[].guns[]` | CF-337 Panther: 1480 m/s, 1924 m. Stock pilot guns per ship |
| `data/game-keybinds.json` `actionmaps[].actions[]` | `name`, `label`, `defaults.{keyboard,mouse,gamepad,joystick}` | `spaceship_movement`: `v_strafe_*` (w a s d space lctrl), `v_roll_*` q / e, `v_pitch_mouse` / `v_yaw_mouse`, `v_afterburner` lshift, `v_space_brake` x, `v_ifcs_vector_decoupling_toggle` c. `v_strafe_forward` / `_back` are labelled "Throttle - Increase / Decrease" and a separate cruise mode exists (`v_ifcs_throttle_swap_mode`). `spaceship_weapons`: `v_weapon_pip_set_lead` / `_set_lag` |
| `~/git/sc-ship-models/models/glb` | 232 StarBreaker exports | Local only, LIVE 4.10.196.36804. The 9 baked sim ships are large ships (no Gladius) |

The dataset mixes the two flight models: rates and linear scales come from the top-level (legacy) fields, time to full speed from `speedProfile` and boost from `afterburnerNew` (both new-model), while the global flag says the new model is off. Axis convention in the records: linear x right, y forward, z up; `maxAngularVelocity` x pitch, y roll, z yaw. The page converts to the `src/ship3d/` / glTF frame (+X right, +Y up, -Z forward).

Data gaps. E = extractor (`flight-model-blocks`), M = in-game measurement by us (protocol in Tests). Until filled, a gap is a model choice shown as such, never a borrowed number.
1. Linear acceleration per body direction (5 values per ship, SCM): in no dataset. `…LinearTimeToFullSpeed` is a new-model field and `speed / time` is not the in-game acceleration (comparison below): unused. Thrust over mass would not fix it either (no mass published; third-party check in the comparison). M per ship.
2. Which block is live: `afterburner` or `afterburnerNew`, `maxAngularVelocity` or `speedProfile.angularVelocity`. Our records point to the legacy set (flag false). E: publish the legacy block, both limiter sets and `enableNewModel`. M: boosted roll rate (200 x 1.2 = 240 deg/s legacy, 200 new) on each build.
3. Boosted speed limit off the nose axis: not in the records (`linSpeedMultiplier*` does not give it). M: boosted side, up and down settle speeds and two diagonal points.
4. At and beyond the limit: bleed rate after a boosted turn and after boost release, side acceleration available at the limit, spacebrake deceleration. M.
5. Coupled mode: how a velocity command is followed and damped. No record, no third-party measurement. M.
6. Angular acceleration: only unitless `positive/negativeAngularScale`; `jerkProfile` not in the dataset. E, M.
7. Pilot g effects: only `stunThresholdGs` (50 on every controller). Onset per direction, thrust cut, recovery: M.
8. SCM / NAV switching (`ifcsCoreParams.spoolUpTime` is raw only). E.
9. `ammo.inheritVelocity` (raw `ammoparams`, 1.0 today): E. HUD pip rules (target acceleration in the lead pip, lag pip placement, gimbal assist): M with two pilots.
10. Device layouts: game defaults cover keyboard, mouse, gamepad and a sparse single joystick (roll on `rotz`, strafe on hat and buttons); no dual-stick, throttle or pedal layout. Whether the forward axis behaves as a strafe or as a throttle that keeps its setting by default (cruise mode off): M. No meshes in sc-gamedata, none for PTU.

## Model

### Drills as data

A drill is an input script run through the flight model, not a hand-keyframed path: the ship cannot beat its record, the script is the input overlay, another ship re-runs the same file, a new game build re-bakes and tests name the drills that broke, and a drill is 1 to 3 KB. The cost is exact choreography, because open-loop inputs drift. So a segment is either raw inputs or an intent (`aim: "lead"`, `holdRange`) that a small controller turns into stick inputs within the ship's rates; the overlay shows the inputs it produced. Keyframes only for cameras.

### Flight model

Rigid body, 6 degrees of freedom, no torque model. Fixed step 1/120 s, semi-implicit Euler, deterministic. A drill (30 s or less) is integrated once on load into a sample table, so scrub, step and reverse are table lookups. Inputs per step: `strafe [x,y,z]` and `rot [pitch,yaw,roll]` in -1..1, `boost`, `coupled`, `brake`, `fire`. Tags: G game data in the dataset, R raw record (needs gap 2), M our measurement, C model choice.

- Speed envelope (C shape, G parameters): the limit is a surface around the ship in its own frame, not one number. Unboosted: a sphere of radius `scmSpeed`. Boosted: `r(θ) = A + C·cos θ`, θ the angle between velocity and nose, `A = (boostSpeedForward + boostSpeedBackward) / 2`, `C = (boostSpeedForward - boostSpeedBackward) / 2` (Gladius 394 sideways). The envelope turns with the ship while velocity stays in space, so a boosted turn puts the velocity outside it. Blends between sphere and boosted shape over `rampUpTime` / `rampDownTime` (G).
- Linear thrust (M): acceleration per body direction from our measured set (forward, back, lateral, up, down), x boost multiplier per direction (R, legacy block). Combined strafes do not add: thrust points along the input and its size is capped by the strongest requested axis (C, gap 4). Onset ramp per axis: C until gap 6.
- At the envelope (C, rates M): outward thrust fades as the velocity nears the surface, so the velocity slides along it until it points along the thrust. Outside the surface (after a turn or boost release) the model decelerates toward it at a finite rate limited by the thrust available in that direction. No instant clamp.
- Decoupled: inputs are acceleration, velocity persists. Coupled: commanded velocity = input x envelope radius in the body frame, error removed with the same thrust limits (C, gap 5). Decoupled is built and checked first.
- Rotation: rate = input x `pitch` / `yaw` / `roll` (G), x angular boost multiplier (R). Pitch and yaw share an ellipse (R `pitchYawLimiterType`): a full diagonal stick gives 60.5 deg/s on the Gladius, slower than pitch alone. Roll with pitch or yaw: independent (C). Rate onset: first-order lag (C, gap 6).
- Boost (G): drains `idleCost` per second from `boostCapacitor.max` (Gladius 5 % / s, 20 s), regen `regenPerSecond` (3.75 % / s) after `regenDelay`. Run empty, boost stays off until the tank passes `thresholdRatio`; whether a release above empty also locks it is M.
- G load: shown as |acceleration| / 9.81. Blackout and its thrust cut are not simulated (gap 7).

Findings from Speedwall Lab's research (see Third-party research), concept only, each re-derived from our data:

| Finding (their status) | Decision | Reason |
|---|---|---|
| SCM limit is a sphere, boosted limit an egg through forward / side / back (measured, 9 headings) | Adopt the shape | Parameters come from our two boost speeds; replaces "strafe x `linSpeedMultiplier`", which gives 271 not 394 |
| Velocity settles along the thrust at the limit; overspeed bleeds over seconds (measured, fitted constants) | Adopt the behaviour, not the constants | Replaces our hard clamp; rates are gap 4 |
| Combined strafes capped at the strongest axis (measured) | Adopt as C | Consistent with the raw limiter name; our own check in protocol |
| Diagonal pitch + yaw slower than pitch (measured) | Adopt from R | Our record's ellipse limiter gives 60.5 |
| Boost tank drain, refill, lockout at a quarter (measured) | Already G | Our capacitor fields |
| Legacy boost block matches the game | Adopt as gap 2 | Our flag says the new model is off; our dataset reads the other block |
| Per-direction accelerations (measured); wall constants, release curve, soft-wall gain (fitted) | Reject as inputs | Owner rule: model numbers are ours, M per ship; the fits are for one ship and build |
| Blackout by direction, thrust and boost cut (measured; their dose model is flagged by them) | Concept noted, not modelled | Gap 7 |
| Human shooter as delay + finite correction rate (assumed by them, never measured) | Adopt the idea for intents | Answers the "aimbot" question; parameters ours, labelled C |
| Forward axis is a throttle that keeps its setting; spacebrake no faster than release | Not adopted, gap 10 | Our keybind labels say "Throttle" but also list a separate cruise mode; their brake result was withdrawn by them |
| Coupled mode | Nothing to adopt | They measured decoupled only |

Game-file values against their published Gladius readings (decoupled, "4.x LIVE", 2026-10-06 to 10-08; their `research/gladius-v1-fixture.json` and `docs/flight-model-findings.md`). Advisory only: the right-hand column is never a default, an input or a baked value.

| Quantity | Ours (LIVE 4.10.201) | Theirs | Verdict |
|---|---|---|---|
| SCM / boost forward / back, m/s | 226 / 520 / 268 | 225-226 / 519-520 / 267-268 | Agree |
| Boosted side, up, down | none (`linSpeedMultiplier` 1.2 → 271); model (F + B) / 2 = 394 | 394 each; 331 at 120°, 285 at 150° | Our field is another quantity; the model choice fits (331, 285 at those angles) |
| Pitch / yaw / roll, deg/s | 68 / 52 / 200 | 68.0 / 52.1 / 199.9 | Agree |
| Boosted rates | dataset 78.2 / 59.8 / 200; legacy 81.6 / 62.4 / 240 | 81.6 / 62.7 / 240 | Dataset block does not match |
| Boost accel multiplier fwd / lat / up | 1.55 / 1.3 / 1.3 | 1.55 / 1.30 / 1.30 (ratios) | Agree |
| same, back / down | dataset 1.2 / 1.3; legacy 1.4 / 1.35 | 1.41 / 1.37 | Legacy block; not a patch (both blocks are in today's record) |
| Forward accel from `speed / time`, m/s² | 137.8 (226 / 1.64) | 134.4 | + 3 %, likely chance |
| Lateral / up / down / back, same derivation | 122.2 / 122.2 / 122.2 / 150.7 | 97.6 / 98.3 / 48.7 / 41.6 | + 25 %, + 24 %, x 2.5, x 3.6: derivation wrong |
| Thrust sums over the hull mass they quote | not computable from our data (no mass) | about 30 % under forward, one tenth of backward | Mass would not replace measurement |
| Up : down ratio | 0.500 (`LinearScale` z) | 0.496 | Agree: the top-level scales are live |
| Tank drain / regen / re-engage | 5.0 % / s, 3.75 % / s, 0.25 | 5.00, 3.73-3.75, about 25 % | Agree |
| Diagonal pitch + yaw | 60.5 (ellipse) | 62.6 | Within 4 % |
| `regenDelay`, ramp times, NAV, decay values | 0.2 s, 0.6 / 0.3 s, 1193, 6 / 12 | not measured | Open |

Stated on the page: game data for speeds, rates, envelope parameters and boost tank; our measurement for accelerations and bleed; model choice for envelope shape, limit behaviour, onset, coupled controller and intents. Not modelled: IFCS internals, thruster placement, atmosphere, damage, blackout, NAV. Claim: plausible and rate-correct, not frame-accurate. The third-party readings cover one ship in one mode, so they check the model's structure only; every ship needs our own acceleration set before it is selectable.

### Pip maths

Fixed guns on the nose, first pilot gun group of the stock loadout; projectile speed `v` from `ttk.json`, inherit factor `k` = 1 (gap 9), life = `range / speed`.

- Lead pip: `interceptLead(shooterPos, shooterVel, targetPos, targetVel, v, k)` from `src/shared/ballistics.ts` solves `|T + Vt·t - S - k·Vs·t| = v·t`, target velocity held constant. On target when boresight is on the pip.
- Lag pip: with the same time of flight `t` and boresight `b`: `L = S + (v·b + k·Vs - Vt)·t`. On target when the pip covers the target. Both are one solution drawn two ways (held consistent by a test).
- No target-acceleration term (C, gap 9). Miss of a perfectly led shot = `½·a⊥·t²`; with `t` near 0.4 to 0.5 s this is of the order of the hull's half-width, so results depend on the hull outline. The hit test uses the `boundingBox` rectangle turned with the target's roll (over-counts; the hull is thin top to bottom).
- Opponent aim: intent output passes through a reaction delay and a limited correction rate (C, both shown in "About the numbers"); with both at zero the shooter is ideal. Tracers and a "would have hit" marker per burst.

## Drill format

One JSON file per drill in `src/trainer/drills/`, validated by a TypeScript type and a test. Times in seconds. A track is a list of segments; a segment ends at `t[1]` or earlier when `until` becomes true. Unset fields are 0.

```json
{
  "id": "up-strafe-orbit-roll", "version": 1, "title": "Up-strafe orbit with roll",
  "tags": ["defence", "decoupled", "scm"], "duration": 16,
  "defaults": { "own": "AEGS_Gladius", "opp": "AEGS_Gladius", "pip": "lead" },
  "setup": { "range": 800, "ownHeading": [0, 0, 0], "oppAspect": [180, 0, 0], "ownSpeed": 0, "oppSpeed": 0 },
  "opp": [ { "t": [0, 16], "aim": "lead", "holdRange": [600, 900], "fire": true } ],
  "variants": {
    "correct": { "own": [
      { "t": [0, 2],  "aim": "lead", "strafe": [0, 0.3, 1] },
      { "t": [2, 6],  "aim": "lead", "strafe": [0, 0.3, 1], "rot": [0, 0, 0.5], "cue": "roll: the orbit plane turns" },
      { "t": [6, 8],  "aim": "lead", "strafe": [0, 0.3, 1], "boost": true, "until": { "boostBelow": 0.4 } },
      { "t": [8, 16], "aim": "lead", "strafe": [0, 0.3, 1], "rot": [0, 0, -0.5] } ] },
    "mistake": { "label": "Strafe released", "own": [
      { "t": [0, 2],  "aim": "lead", "strafe": [0, 0.3, 1] },
      { "t": [2, 16], "aim": "lead", "strafe": [0, 0.3, 0], "cue": "no strafe: constant velocity, his lead is right" } ] } },
  "checks": [ { "variant": "correct", "metric": "oppHitFraction", "max": 0.1 },
              { "variant": "mistake", "metric": "oppHitFraction", "min": 0.5 } ],
  "text": { "thrust": "Hold strafe up the whole time; add a little forward; boost in short pulses.",
            "nose": "Pip on him. Roll slowly so 'up' keeps changing direction.",
            "practise": "Arena Commander with a friend or one AI: start at 800 m, no firing, hold the orbit 30 s." }
}
```

- `aim`: `free` (raw `rot` only), `target`, `lead`, `away`; the controller owns pitch and yaw, roll stays raw. `until`: `rangeBelow`, `rangeAbove`, `boostBelow`, `aspectBelow` (deg), `closureBelow`, `speedAbove`.
- `checks` run in tests for the default ships and every ship in the drill's optional `ships` allow-list; a failing check for a user-picked ship shows a notice, not an error.
- Metrics: `range`, `closure`, `oppHitFraction`, `ownOnPipFraction`, `maxG`, `boostMin`, `sideRoom` (envelope radius across the velocity minus sideways speed), `speedLost`, `timeToNoseOn`. Text: plain English strings.
- Drills start from rest or a stated steady state so the viewer sees the speed build; each ends with a result line (model value, and our in-game value where one exists). Every figure in a text carries its tag (G, M, C). All setup numbers (ranges, speeds) are ours; none is taken from the third-party lessons.
- Drill ideas the envelope makes possible (our wording, our numbers once measured): dodge at the forward limit against mid-envelope (side room); ease off forward to make room; boosted turn that loses speed against the same turn unboosted; fastest reversal (pitch only, not diagonal); roll the target overhead then pull; flip and burn against braking; orbit a point at radius `r` (speed ceiling = min of rate x `r`, `√(a·r)`, envelope side); boost budget (never below the lockout threshold); corkscrew with a G budget.

## UI

Desktop: drill list and ship pickers left; centre 3D viewport with a HUD strip (range, closure, both speeds, G, boost bar with its lockout zone) and a camera switch; right column pip view above the input overlay; timeline across the bottom; texts and "About the numbers" below. Mobile: one column, viewport first, list in a `Sheet`.

- Viewport: both ships, velocity vectors (own blue, opponent orange), line of sight, 3 s trails, opponent tracers; optional envelope overlay (the speed surface around the own ship with the velocity point in it). Split mode renders correct and mistake side by side from one renderer (scissor), cameras linked.
- Pip view: a 2D canvas: target box from `boundingBox` projected from the pilot eye, boresight cross, lead or lag pip, range and closure.
- Input overlay: one canonical input state drawn by a device skin (mouse + keyboard key caps and a mouse-offset dot; HOSAS two stick pads with twist; HOTAS stick pad and throttle bar with hat; pedals one bar). The stick, throttle, pedal and hat widgets are the ones of `src/input/view/` (stick-tester), fed scripted values. Labels come from the baked default binds, or from the player's own `actionmaps`: the file Bindscape keeps on this origin (`bindscape_saved_file_star-citizen`) is read through its adapter, read-only, with a "your binds" badge and a link to `binds.html`; device and button names from `src/binds/devices/` and `src/input/gamepads.ts`. Without a file the stick skins are our convention and labelled so (gap 10). An action the player has not bound shows as unbound.
- Timeline: play / pause, scrub, speed 1 / 0.5 / 0.25 / 0.1, step ±1 frame (1/60 s), cue markers, variant toggle correct / mistake / split. Keys: space, arrows, `,` `.` step.
- States: loading; no mesh for the ship (box-and-arrow proxy from `boundingBox`); no measured acceleration set (listed, not selectable, "not measured"); drill check fails for the chosen ship (notice naming the check); no WebGL (message, texts readable); reduced motion (no autoplay); saved bind file unreadable (default binds, note).
- "About the numbers": the game data / measured / model choice list from Model, build stamp, measurement dates.

URL state: `?d=<drill>&own=<ship id>&opp=<ship id>&v=correct|mistake|split&cam=orbit|chase|top|side&pip=lead|lag` `&t=<s>&spd=<x>&dev=mkb|hosas|hotas&ped=1&channel=ptu` (`channel` left out for LIVE, as on every Lab page; ship ids as in `ttk.json`). `t` is written on pause only. localStorage `lab:trainer:v1` (device, pedals, speed, camera, pip mode, use-my-binds) through `src/shared/persist.ts`; the URL wins over stored prefs.

## Bakers and files

- `trainer.html`; `vite.config.ts` input `trainer`; `src/ui/pages.ts` entry (id, label and home group as in the page registry of [unified-lab](unified-lab.md)); `ChannelBase` gains `"trainer"`.
- Flight fields: read from `public/loadout*.json` `ships[].flight` (baker `build_loadout.py`, owned by loadout-workbench; it gains the legacy block and flags when `flight-model-blocks` lands). Not baked here.
- `scripts/build_trainer.py --channel live|ptu` writes `public/trainer.json` / `trainer-ptu.json` / `trainer-channels.json`: `build`, per ship `id`, `box`, `measured` (or null). Ship list = ids in `ttk.json` with non-null `flight`. Reads `game-ships.json` and `data/trainer-measured.json`; CI-safe, in `data-sync.yml` after `bake:loadout`; refuses a build that differs from `loadout*.json`.
- `data/trainer-measured.json` (ours, in the Lab repo): per ship and build, the measured accelerations, settle speeds and traces with date, pilot, mode and method. No third-party value is stored here or in any baked file.
- Meshes (asset policy of unified-lab: CIG-derived meshes are never committed in the Lab repo). Light meshes are baked locally with `scripts/sim/glb.py` and `_simplify` (one merged mesh, decimated, quantized, meshopt-compressed, no textures), written to a checkout of the sim asset store under a folder of their own (`trainer/ships/<id>.glb` + `index.json` with the pilot eye), pinned by a second `assets.lock.json` entry on that store and fetched into the git-ignored `public/trainer/ships`. Budget by test: 20,000 triangles and 400 KB per ship, 10 MB for the set of 6 to 8 fighters. The sim's own meshes are not reused (large ships only).
- `src/trainer/`: `main.tsx`, `App.tsx`, `state.ts`, `model/flight.ts`, `model/envelope.ts`, `model/intents.ts`, `model/pip.ts`, `model/run.ts`, `model/metrics.ts`, `drills/*.json`, `drills/schema.ts`, `view/Scene.tsx`, `view/PipView.tsx`, `view/InputOverlay.tsx`, `view/Timeline.tsx`, `view/About.tsx`, `devices.ts`.
- `package.json`: `bake:trainer`, `bake:trainer:ptu` (three is already in the lockfile from the merges). Truth notes at closeout: `docs/trainer/overview.md`, `docs/trainer/calibration.md`.

## Reuse

- `src/shared/ballistics.ts` (merge-mcsim M5): `interceptLead`, `losRate`, `spreadHitChance`, imported, not copied.
- `src/ship3d/` (M5), through a dynamic `import()` so the bundle guard holds: `prepareModel`, `setupLighting`, the loader with its asset base constant pointed at `trainer/ships/`. No turret logic, no three-mesh-bvh.
- `src/input/` (created by stick-tester ST1): `view/` (`StickPad`, `ThrottleBar`, `PedalBars`, `HatCompass`, `AxisBar`) and `gamepads.ts` (`buttonName`, `axisName`). The trainer reads no live input, so it never touches `source.ts`; its tests feed the views numbers. No copy of any of these lives under `src/trainer/`.
- merge-bindscape BS1: `src/binds/devices/` (button labels), `src/binds/games/star-citizen/adapter.js` (`detect`, `parse`), and the baked `actions(-ptu).json` for default binds (no second keybind bake).
- Lab `src/ui/` shell and primitives; `src/shared/channels.ts`, `persist.ts`; `src/footer.ts`; `public/ttk.json` and `src/ttkmodel.ts`; `src/ttk/HowCounted.tsx` as the "About" pattern; `scripts/fetch_assets.mjs`.

## Third-party research and licensing

Speedwall Lab by AdobeWan (https://github.com/Adobe-Wan/speedwall-lab, read at commit 15a39cb, 2026-11-20): a teaching tool built on automated Arena Commander runs (virtual joystick holding exact inputs, HUD speed / G / boost read from screen capture), Gladius only, decoupled only, G-safe off, flown 2026-10-06 to 10-08. Its model passes 610 of 656 checks against its own readings; its owner warns it may be behind the current build.

Owner decision (2026-12-13): we take concepts, not code and not data.
- Not used: their code, tools, harness, site, fixture file, fitted constants, lesson text, meshes or fonts. Their readings are never model inputs, defaults or baked values; they appear only in the comparison table above and as a short list of published values typed into the advisory comparison test (Tests), each cited to file and section.
- What their licences say: code and project docs MIT (`LICENSE`, copyright 2026 AdobeWan). Measured data in `research/` CC BY 4.0 (`LICENSE-DATA.md`) with the attribution "Gladius flight measurements by AdobeWan (Speedwall Lab)". `NOTICE.md`: spviewer figures quoted in `docs/RESEARCH.md` "may not be reused under MIT or CC BY"; their projectile speed is Star Citizen Wiki data (CC BY-SA 4.0) and their ship mesh is a third-party derivative, both outside their grants.
- What we owe: quoting even a handful of their readings as test expectations is use of CC BY data, so the test file header, this spec's table and the Lab credits carry the attribution string, a link, the licence name and "values quoted for comparison, not modified". We quote nothing from `docs/RESEARCH.md`, no spviewer figure, and take hull size and projectile speed from our own game files.
- Owner decisions still open: wording and place of an acknowledgement for the ideas (envelope view, limit behaviour, lesson structure, measurement method); whether to contact the author before launch; whether we build our own input-automation rig or measure by hand from recordings (the game's terms on automated input are ours to check).

## Tests

Node checks in `tests/trainer_*.test.ts`, same style as the other pages:
- Flight model: settles on the envelope radius for the thrust direction (sphere unboosted, `A + C·cos θ` boosted); never leaves the envelope by more than the bleed allows; reaches each measured acceleration within one step; decoupled keeps velocity, coupled release returns to rest; an unboosted turn loses no speed, a boosted 90° turn ends on the side radius; boost empties in `max / idleCost` s, regens after `regenDelay`, locks out below `thresholdRatio`; diagonal pitch + yaw follows the ellipse; same input gives the same sample table (hash).
- Pip: a round fired at the lead pip passes within the target box for a constant-velocity target; lag pip on target exactly when boresight is on the lead pip; miss grows as `½·a·t²` under constant acceleration.
- Drills: schema valid; every `checks` entry passes for default and allow-listed ships, on LIVE and PTU. Browser smoke (playwright-core): page loads, a drill plays, scrub changes the readouts, URL round-trips.
- Inputs and bake: every canonical input has a glyph in every device skin; keyboard glyphs match the baked binds; a fixture `actionmaps` file relabels the overlay and an unbound action shows as unbound; every selectable ship has all `flight` fields and a `measured` set; no baked file holds a third-party value; mesh budget (after `npm run assets`); `trainer.html` reaches three only through `import()`.
- Third-party comparison (`trainer_thirdparty.test.ts`, advisory, never a gate and never a calibration): the Gladius model, driven only by our data, against about 15 Speedwall readings: settle speeds forward, back, side, up and at 120° / 150° (±1 % or 3 m/s); rates and boosted rates (±1 %); diagonal pitch + yaw (±5 %); tank drain and refill (±2 %); accelerations and boost ratios per direction (±5 %, once ours exist); release from the forward limit to SCM speed (±1 s). Labelled third-party, decoupled, 4.x LIVE, 2026-10-06 to 10-08, with the attribution. A miss is a prompt to re-measure; where it disagrees with our own reading, ours wins and the row is retired.
- Calibration (ours, `docs/trainer/calibration.md`, per ship and build; Arena Commander free flight, fixed resolution and FOV, decoupled then coupled, G-safe off, inputs logged): direction check; from rest, full input on each of 5 directions, unboosted and boosted (settle speed; acceleration from the steady slope, not the first frames); boosted roll rate (gap 2); pitch, yaw and diagonal rates; forward + strafe (combination rule, settle angle); boosted 90° turn and boost release (bleed); tank cycle through empty; spacebrake; forward-axis behaviour with cruise mode off and on (gap 10). A run counts only if the log shows the commanded input was sent.

## Phases

1. Flight spike (no UI, needs none of the merges): `build_trainer.py`, `flight.ts`, `envelope.ts`, tests, our Gladius calibration on the current LIVE build. Gate: (a) our five accelerations and the boosted-roll reading exist; (b) the model driven by them passes the calibration checks. The third-party comparison is read here as a list of things to look at; accelerations, bleed rates, the live boost block and everything coupled must be ours.
2. Smallest page (after M5): one decoupled drill (up-strafe orbit), Gladius vs Gladius, orbit camera, play / pause / scrub, HUD strip, texts, mouse + keyboard overlay from the baked default binds, correct version only, box proxy or one mesh.
3. Teaching core: mistake variant with toggle and split, pip view, envelope overlay, other cameras, slow motion and step, opponent tracers and hit metric with the delayed shooter.
4. Ships and devices (after M4, BS1, ST1): coupled model after its own calibration; two more measured ships; pickers, light meshes in the sim asset store, drill checks per ship, HOSAS / HOTAS / pedals, the player's own binds, PTU.
5. Library: 6 to 8 drills from the Drill format list, "measured on build X" badges. Later: NAV drills, blackout, gimbals, a drill editor, bigger ships.

Fallback, only if the owner starts the page before those phases ship: phases 2 and 3 create `src/shared/ballistics.ts` at its final path by moving the three functions out of MCsim's `kinematics.ts` (M5 then only re-points the sim), draw box proxies instead of meshes and add three under the one-version rule; the overlay shows default binds from `game-keybinds.json` until BS1 and waits for ST1 for the stick skins; `build_trainer.py` reads `flight` from `game-ships.json` until `loadout.json` exists and the legacy boost block from raw records through `scripts/records.py` (hand-baked, build-stamped, as ordnance does) until `flight-model-blocks` is published. Nothing is copied twice, and no mesh is committed in the Lab repo under either path.

## Open questions

Closed: `speedLimit / timeToFullSpeed` is not the in-game acceleration (close forward, 25 % to 3.6 x high elsewhere), and mass would not replace measurement. Closed: the MCsim and Bindscape merges are decided, so the trainer imports their modules. Narrowed: the aimbot question (delayed shooter, parameters open); which boost block is live (legacy by our flag, pending our roll test); `enableNewModel` is still false in PTU 5.0.204.35660.
- Start order: wait for M5 / ST1 / BS1 (assumed, backlog) or start phases 2 and 3 on the fallback?
- Who authors drills and who validates each against the real game; does a drill need a named reviewer and a "validated on build X" stamp before it ships?
- Measurement effort: one session per ship per build. Who flies it, by hand or with our own rig, for how many ships? Is an estimate ever acceptable for an unmeasured ship, or does the picker stay limited?
- Coupled or decoupled as the default for drills? Only decoupled has outside evidence to check against.
- Engagement range and boost use in the default drills: our example starts at 800 m unboosted. Which convention, and is it per weapon?
- Does the in-game pip ignore target acceleration, how do gimbals and aim assist change it, do rounds inherit the shooter's velocity? All need two pilots. Shooter delay: fixed, slider, or hidden?
- Bleed and limit behaviour: one rate per ship, or per heading?
- If a later build sets `enableNewModel`, the envelope, the live blocks and time to full speed all change meaning and the calibration restarts. Who watches the flag (a `data-sync.yml` notice is cheap)?
- HOSAS / HOTAS / pedal skins when no bind file is loaded: whose convention do we draw?
- Meshes: which ships first; re-export per build or keep the 4.10.196 exports; publishable under the Fankit notice (same question as the sim's meshes in merge-mcsim)?
- Spelling of the nav label: "Maneuver trainer" (registry) or "Manoeuvre trainer"?
