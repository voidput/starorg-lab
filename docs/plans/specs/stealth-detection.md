---
title: Stealth and detection
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Stealth and detection

## Goal

A Lab page (`stealth.html`) that takes a build and answers three questions from the game records:

1. What are its EM, IR and cross-section (CS) signatures, per axis for CS, at this power setting?
2. Which component contributes what share of EM and IR (signature audit)?
3. How strong a contact is it for a chosen radar (passive, or pinged at a chosen focus), and at what range is it detected?

The point of difference is that every multiplier comes from the radar record, the armour record and the item
records, not from a flat per-size table. The one thing the records do not hold is the law that turns a signal into
metres (see Model). The page says so, and keeps that step as a labelled, switchable estimate with a calibration table.

## Users and jobs

- Stealth pilot: "which component do I swap or power down to get under radar X?"
- Scout / interdictor: "with my radar, at what focus do I pick up a Gladius-sized target, and how far out?"
- Fleet lead: compare two builds' signatures side by side before an op.
- Theorycrafter: see which part of the answer is record data and which is a model choice.

## Scope

In:

- Signatures of one build (A) and an optional second build (B): EM, IR, CS x / y / z and CS at a chosen aspect.
- Per-component audit table for EM and IR, with share bars and a "what if off / low power" toggle per row.
- Observer radar picker (any of the player radars, or "stock radar of ship ..."): effective signal per signature,
  passive and active, per ping focus level; contact versus blob.
- Estimated detection range per signature with the range law selectable, and a "who sees whom first" readout when
  build B has a radar.
- LIVE and PTU.

Out:

- Missile lock and countermeasures (that is `ordnance.html`; this page links to it with the same ship).
- Heat simulation (IR from component temperature), firing / thruster spikes, delta signatures (switched off in every
  game mode), ambient signatures (off for vehicle radars in the records: `applyNearbyAmbientSignatures` is false
  in the shared radar record, so leaving them out is game data, not a simplification), occlusion, FPS and ground
  radars, DB / RS / ID signatures.
- Editing the loadout itself. The build (`BuildV1`, defined in [loadout-workbench](loadout-workbench.md)) comes
  from the workbench or is a ship's stock build; this page only toggles power (a row off, or its power band) and
  master mode, and writes those toggles back into the same build object (`off`, `x.stealth`), never into a format
  of its own. There is no per-state toggle (a quantum drive's `Travelling`, an `Idle` state): the records carry
  no item whose states differ in EM or IR (see Data).

## Data

Verified against `~/git/sc-gamedata/data/` (LIVE 4.10.201.48085) and `data-ptu/` (PTU 5.0.203.55743) on 2026-12-13.
Reconciled the same day with the extractor spec `sc-gamedata/docs/plans/specs/stealth-signature-data.md` ("the
extractor spec" below), which checked this spec's gaps 1 to 9 against full DataCore dumps.

PTU build caveat (stated once, applies to every PTU count below): the published `data-ptu/` is 5.0.203.55743, Lab's
raw PTU records are 5.0.204.35660, the extractor's own PTU dump is 5.0.202.46035, and no dump of the published PTU
build is on disk. PTU counts from the datasets are 5.0.203; PTU counts from raw records are from the two builds
that bracket it (they agree on every count used here except the number of vehicles) and need a re-extract of the
published build before they are trusted for it.

### In the datasets today

| Need | File and field | Checked |
|---|---|---|
| CS per axis | `game-ships.json` `vehicles[].crossSection {x, y, z}` | 1053 of 1104 LIVE, 1060 of 1110 PTU; never all-zero |
| Armour signal multipliers | `game-ships.json` `vehicles[].armor.signals {signalInfrared, signalElectromagnetic, signalCrossSection}` | 1074 LIVE, 1080 PTU; Gladius 1.13 each |
| Stock loadout per slot | `game-ships.json` `vehicles[].loadout.{powerPlants, coolers, shields, quantumDrives, radars, lifeSupport, weapons, ...}[] {item, name, size, count, ports[] {name, flags}}` | present on 1088 LIVE |
| Ground or space target | `game-ships.json` `vehicles[].movementClass` (`Spaceship`, `ArcadeWheeled`) | all vehicles |
| Item EM / IR | `game-ship-components.json` `<category>[].em`, `.ir` (Online-state `nominalSignature`) | EM > 0: power plants 88 of 89, quantum drives 63, shields 73, coolers 84, radars 79, life support 12, weapons 160 of 244, thrusters 10 of 1485, quantum enforcement 1. IR > 0: coolers only (84) |
| Power bands | `game-ship-components.json` `<category>[].power`, `.powerMin`, `.powerBands[] {band, start, modifier, registered}` | on coolers, shields, radars, quantum drives, life support (0.7 / 0.85 / 1.0) |
| Radar sensitivity | `game-ship-components.json` `radars[].detail.signatureDetectionByType.{ir, em, cs} {sensitivity, piercing, passive, active}` | 79 of 79, identical LIVE and PTU; 5 distinct (ir, em, cs) triples: 0.75/0.75/0.5, 0.8 ×3, 0.9 ×3, 0.95/0.95/1.0, 1.0 ×3. CS is `passive: false` on all |
| Radar ping cooldown | `game-ship-components.json` `radars[].stats.cooldownTime` | 79 |
| Radar identity | `radars[].name, size, grade, subType, isTemplate, nameStatus` | 14 of 79 are templates / placeholder names (AI, turret, fake) and are filtered out |
| Signature slot names | `game-ordnance.json` `rules.signatureTypes[] {index, key}` | both channels |
| Stock totals cross-check | `game-ships.json` `vehicles[].totals.byStateEstimate.Online {em, ir}` | 1088 LIVE; only the `Online` key exists on any vehicle |

### Found in the records by the extractor spec

Record facts this page depends on and that are in no dataset yet. All counts hold on LIVE and on both PTU dumps.

- **Vehicle base signature block (unexplained).** `radarProperties.baseSignatureParams.signatures[8]` is set on
  90 vehicles. 70 of them carry a fractional IR / EM / CS triple: Eclipse 0.75 / 0.75 / 0.5, Sabre 0.8 / 0.8 /
  0.5, Sabre Raven, Firebird and Peregrine 0.83 / 0.83 / 0.75, Prowler 0.76 / 0.76 / 0.8, Talon 0.6 / 0.6 / 0.8,
  Razor EX 0.55 / 0.55 / 0.75, Mustang Delta 0.7 × 3, Nox and Dragonfly 0.5 / 0.5 / 0. The other 20 are 16
  sentries with an ID value (8000 or 3750) and 4 probes (3000). The triples are not the armour `signals`
  (Eclipse armour is 0.6 × 3). By struct name they are added signatures; by size they look like multipliers.
  **Meaning not established: it needs an in-game reading** (HUD signature of an Eclipse or Sabre against its item
  sum × armour). Until then the page shows the triple as a record value on those ships, labelled "base signature
  (record value, effect unknown)", and never applies it to a total. These are the stealth ships, so the
  page's EM / IR for them may be off by exactly this factor; the label says so.
- **The thruster EM gap is fully explained.** On 67 vehicles in each channel `totals.byStateEstimate.Online.em` is
  above the sum of listed loadout items by 1200 (23 vehicles), 3600 (23), 6000 (6) or 10800 (15), and on all 67
  the gap equals the EM of the thruster items in the vehicle's loadout record (10 thruster records carry EM:
  1200 on 8 main thrusters, 600 on 2 retro; Avenger, Gladius and Starlifter families). Gladius: 2 ×
  `AEGS_Gladius_Thruster_Main` + 2 × `AEGS_Gladius_Thruster_Retro` = 3,600. The row is thrusters, not an unknown.
- **No per-state signature differences.** `ItemResourceState.signatureParams` exists on every state, but of the
  106 ship items with more than one state (63 quantum drives, 12 jump drives, 31 external fuel tanks) none
  differs in EM or IR between states, on any build. That is why only the `Online` key exists in the totals. A
  per-state toggle would have no data behind it.
- **Lifetimes are min / max pairs.** `pingParams.contactLifeTime` and `blobLifeTime` are each `{lifeTimeMin 5,
  lifeTimeMax 15}`, not one number. All 79 ship radars point at the one shared record.
- **Nearby-ambient is off for vehicles.** `applyNearbyAmbientSignatures` is false in the shared vehicle radar
  record; the per-signature `nearbyAmbientMultiplier` (1, 1, 0, 0, 0, 0, 0, 0) therefore does not apply.
- **Group modifier values.** One `sensitivityModifiers[]` entry on each of the 79 radars, contact group
  `GroundVehicle`: `sensitivityAddition` −0.65 on 21, −0.55 on 20, −0.7 on 17, −0.75 on 8, 0 on 13. The group
  holds 40 LIVE vehicles by `contactType`, the same number as have `movementClass` `ArcadeWheeled`.
- **Not answerable from records** (confirmed): whether a power band's `modifier` scales signature
  (`functionalityCurve` is null on all 9,220 signature entries), whether the armour multiplier applies to the
  sum, which signature a spike adds to (the struct has no signature index), and any signal to metres law.
- **Ordnance baker.** Every field `scripts/build_ordnance.py` reads from raw missile, countermeasure, rack and
  controller records is already in `game-ordnance.json` at `game-ordnance@1`, so that baker can move off raw
  records with no extractor work. A consumer-side switch, not part of this page.

### Data gaps (asks for the extractor)

Each gap names the extractor spec's phase and field. Its additions are all optional keys: `game-ship-components@1`
and `game-ships@1` both stay, and it is not tied to the `game-ships@2` change of `flight-model-blocks`.

1. **Radar rules block.** `radarsystem/vehicleradarsystemsharedparams.json`: `focusAngles[8]`,
   `pingParams...detectionLevelParams[8].{contactSensitivityFactors, blobSensitivityFactors, pierceFactors}`,
   `radarParams.maxPassiveDistance`, `...maxActiveDistance`, `pingParams.contactLifeTime` / `blobLifeTime`. Not in any
   dataset (sc-gamedata backlog, ordnance-sensors gap 11, still open). **Extractor phase 1:**
   `game-ship-components.rules.radar {focusAngles, maxPassiveDistance, applyNearbyAmbientSignatures, scan, ping
   {maxActiveDistance, cooldownRate, contactLifeTime {min, max}, blobLifeTime {min, max}, detectionLevels {<signature
   key>: {contactSensitivityFactors[8], blobSensitivityFactors[8], pierceFactors[8]}}}}` (this spec first asked for
   a `radarRules` block; the name is `rules.radar`).
2. **Cross-section globals.** `radarsystem/radarsystemglobalparams.json`
   `signatureSystemParams.crossSectionParams {globalCSFactor (10,10,10), maxDistance 10000, lineOfSightAngle 45}`
   and `signatureTypeParams[].nearbyAmbientMultiplier`. Not in any dataset. **Extractor phase 1:**
   `game-ship-components.rules.signature {crossSection {globalCSFactor {x, y, z}, maxDistance, lineOfSightAngle},
   globalDBFactor, globalAmbientIRFactor, dBSignaturePeakHoldTime, types[] {index, key, nearbyAmbientMultiplier, …}}`.
3. **Radar group modifier.** `SCItemRadarComponentParams.sensitivityModifiers[] {contactGroups, sensitivityAddition}`
   (ground vehicles, −0.55 to −0.75, or 0). Not in the dataset (gap 11). **Extractor phase 1:**
   `radars[].detail.sensitivityModifiers[] {contactGroups[], sensitivityAddition}` (not `{group, addition}`). Its
   phase 2 adds `radarContact {type, groups[]}` per vehicle in `game-ships`, so the addition is applied by contact
   group and not by `movementClass`.
4. **Thruster items per ship.** `loadout.thrusters` is counts only (`{main, retro, maneuver}`), but 10 thruster
   records carry EM (600 / 1200). On 67 vehicles in each channel `totals.byStateEstimate.Online.em` is larger than the
   sum over the listed loadout items (Gladius 37,929 against 34,329; largest gap 10,800). The audit cannot name those
   rows item by item, but the gap is explained exactly (above). **Extractor phase 2:** `game-ships`
   `loadout.thrusters.items[] {item, role, count}` (every thruster, EM joined from `thrusters[]`);
   `byStateEstimate` itself is unchanged.
5. **Per-state signature per item.** Items publish one `em` / `ir` (Online). `states[]` carries deltas only. Answered:
   no multi-state item differs in EM or IR between states. **Extractor phase 3** writes `states[].signature {em, ir}`
   only on a state whose pair differs from the item's (zero rows today) and adds the statement to `_assumptions`
   ("an item's `em` / `ir` hold for every state unless that state carries `signature`"). Closed as data; nothing
   for this page to show.
6. **Heat to IR.** `EntityTemperature.signatureParams {enable, minimumTemperatureForIR, temperatureToIR}` (enabled on
   328 items: 325 under `entities/scitem/ships/` (power plants, radars, shields, quantum drives, life support,
   batteries, gravity generators) and 3 elsewhere; Regulus 333 K / 6.0). Not in the dataset (gap 12). **Extractor
   phase 3:** `irFromHeat {minTemperature, perKelvin}` per item (322 items in published categories), with
   `signatureDecay {em?, ir?}` beside it. Even with it, operating temperature is a simulation result.
7. **Signature spikes.** `SSCSignatureEmitterParams {activeSignature, fullDecayTime}` on 7 guns and 13 thrusters
   (gap 13). **Extractor phase 3:** `signatureEmitters[] {fireAction?, activeSignature, fullDecayTime}` on `weapons[]`
   (7) and `thrusters[]` (12 published rows of the 13). Which signature a spike adds to is not in the struct. Low
   value; listed for completeness.
8. **Ships without a CS vector.** 51 vehicles on LIVE and 50 on PTU have no `crossSection` (the SDF cross-section
   type has no fields; Intrepid, Golem, Syulen, Starlancer MAX and TAC, Hull A among flyable ships). The value does
   not exist. **Extractor phase 2** adds `crossSectionType` (`"manual"` or `"sdf"`), so the page can say "computed
   by the game from geometry" and not "no cross-section record".
9. **Detection range law.** No record maps signal to distance; `maxPassiveDistance` and `maxActiveDistance` are 0 for
   vehicles. Not an extractor ask, and the extractor spec confirms it cannot close it. It needs in-game readings
   (see Model, Open questions).

Not one of this spec's gaps: the extractor's phase 2 also publishes `baseSignature` per vehicle (the block above,
keyed by signature, non-zero slots only, no meaning attached). Its phase 4 publishes; whether it republishes after
phase 1 or waits for phase 2 is its open question.

Interim path for gaps 1 to 3 (until the extractor's phase 1 is published): the Lab already dumps raw records
(`scripts/records.py` into `.tmp/records/<channel>/`), and the three source files are there on both channels with the
values above. The baker can read them the way `build_ordnance.py` reads missile records. The bakers refuse
mismatched builds, and on the check date the PTU builds do not match (caveat at the top), so the interim path is
fragile and CI (`data-sync.yml`) has no raw records at all. The dataset ask is the real fix.

## Model

Marked on the page with the same "game data" / "model choice" tags the other pages use.

The signature sum itself (item emission, ship EM / IR, CS per axis) is not a second implementation: it is
`signature(resolved, opts)` in `src/build/stats.ts`, the function the workbench's Signature tiles call. This spec
adds the per-item breakdown that function returns, master mode, and everything from "CS at aspect" down.

Game data (copied): item `em` / `ir`, `powerBands`, armour `signals`, `crossSection`, radar `sensitivity`, `passive`,
`active`, `piercing`, group `sensitivityAddition`, ping factors, `focusAngles`, CS `maxDistance`, contact and blob
lifetimes (each a min / max pair, 5 and 15; never shown as one number), and the vehicle base signature triple
(shown as a record value, not used in any formula below).

Model choices (each a switch in a `StealthModel` object, default first):

| Step | Formula | Status |
|---|---|---|
| Item emission | `e_i = nominal_i × count_i × band_i × on_i` | Summing is inferred (records give no rule). `band_i` is the `powerBands` modifier for the segments assigned (0.7 / 0.85 / 1.0); that the modifier scales signature is an assumption (`cm.ts` already uses 0.7 as `emFloor`). Switch: `bandScalesSignature` off / on. Off is the default because it is the workbench's default and the two pages must show one number for one build; with it off a band select only matters at "off" |
| Ship EM, IR | `EM = armor.signalElectromagnetic × Σ e_i(em)`, `IR = armor.signalInfrared × Σ e_i(ir)` | Multiplier is game data; applying it to the sum is inferred |
| Vehicle base signature | not applied. Shown beside the totals on the 70 vehicles that carry a fractional triple (Eclipse 0.75 / 0.75 / 0.5) | **Unexplained record value.** Added signature by struct name, multiplier by size; needs an in-game reading. No switch until one exists: a switch would present a guess as an option |
| Master mode | SCM drops the quantum drive, NAV drops shields, "all" keeps both | Inferred; same rule and names as `cm.ts` `Pose.mode` |
| CS per axis | `CS_a = crossSection.a × armor.signalCrossSection`, a in x, y, z | Game data × game data |
| CS at aspect | `|dx|·X + |dy|·Y + |dz|·Z` (box projection, X side, Y nose / tail, Z top) | Model; reuse `cm.ts` `shipSignal` |
| `globalCSFactor` 10 | not applied by default; switch `csFactor` 1 / 10 | Unknown where the game applies it |
| Effective signal, passive | `S = sig × (sensitivity + groupAddition)` if `passive`, else none. `groupAddition` is the radar's `sensitivityAddition` when the target is in the listed contact group (`GroundVehicle`), else 0; the target's group comes from `radarContact.groups` once published, from `movementClass` `ArcadeWheeled` until then | Fields are game data; the product is the reading in ordnance-sensors.md |
| Effective signal, pinged | `S = sig × (sensitivity + groupAddition) × factor[focus]`, `factor` from `contactSensitivityFactors` (1.01 to 2.0) or `blobSensitivityFactors` (2.0 to 5.0) | Same |
| Detection range | `R = k_sig × S`, default `k = 1` m per unit; CS capped at `maxDistance` (10 km) | **Estimate.** Hypothesis from ordnance-sensors.md ("compatible with range in metres equal to effective signal"). Switch `rangeLaw`: `linear` (default) or `off` (show signal only) |
| Piercing | not used | Meaning not established |

Audit share: `share_i = e_i / Σ e_j` per signature, computed before the armour multiplier (it cancels). Rows the data
cannot name yet (gap 4) appear as one row "thrusters (not itemised)" = `byStateEstimate.Online.em − Σ listed`, stock
loadout only. The value is game data: it equals the EM of the loadout's thruster items on all 67 vehicles that
have it. Once `loadout.thrusters.items` is published the row splits into named thruster rows. (`loadout*.json`
keeps the field name `signature.unattributed` for this value; that file is owned by loadout-workbench.)

Calibration: a `RANGE_CALIBRATIONS` table like `cm.ts` `CALIBRATIONS` (signature, radar, target signal on the HUD,
observed range, channel, build, source). `k_sig` = observed range ÷ computed S. Empty at launch; the page shows
"uncalibrated estimate" on every range until a row exists for that signature.

Outputs that do not depend on the range law (safe to headline): signatures, audit shares, effective-signal ratio
between two radars or two builds, and "who detects whom first" ordering (any monotonic law gives the same order).

## UI

Shared shell (`PageShell`, `AppBar`, channel switch). Three sections with `SectionNav`:

1. **Build.** Ship combobox (stock loadout) or "from workbench" chip when a build was passed in. Master mode
   segmented control (SCM / NAV / all). Optional build B.
2. **Signature.** `StatKPITile` row: EM, IR, CS x / y / z, CS at aspect (az / el sliders, as on the ordnance page).
   Audit `DataTable`: component, slot, count, power band select (off / low / medium / high, only bands the item
   registers), EM, EM share bar, IR, IR share bar. Sort by share. Footer row with totals and the armour multiplier.
   On a ship with a base signature triple, an `Alert` under the tiles: "This ship's record carries a base
   signature of IR 0.75, EM 0.75, CS 0.5. What the game does with it is not known; it is not applied here."
   No state selector on any row (states do not differ in the records).
3. **Detection.** Observer radar `Combobox` (grouped by size, shows the three sensitivities), target-type note when
   the build is a ground vehicle, focus `SegmentedControl` (360 to 2.8125 degrees), passive / ping toggle. Table: one
   row per signature (IR, EM, CS) with signal, effective signal, contact range, blob range, and a tag for "passive
   not permitted" (CS). A small range-versus-focus chart (reuse `src/ordnance/charts/common.tsx` axes).
   `Glossary` and a "what is game data" panel as on the ordnance page.

States: loading; channel not baked (disabled switch, as today); ship with no CS record (CS tiles show "no record",
IR / EM still work); ship with no radar (B has no "sees first" readout); rules block missing in the baked file
(detection section shows the signal only, with an `Alert`).

URL state (query string; the URL beats localStorage, as on the ordnance page): `channel` (left out for LIVE, as
TTK and fire do; a link without it means LIVE on every page) and `ship` (ship id = stock build) exactly as TTK,
fire and ordnance use them; `b` = encoded `BuildV1` (codec and
shape owned by loadout-workbench), repeated once more for build B (`?b=<A>&b=<B>`; no `b2`, `s2`). What this page
changes about a build lives inside it: a row switched off is the build's `off[]` (slot keys), the master mode and
per-row power band are `x.stealth = {mode, bands: {<slot key>: 0|1|2}}`, so "open in workbench" and back loses
nothing. Page-only view state stays in short query keys: `az`, `el`, `r` observer radar id, `f` focus index, `pg`
ping on / off, model switches only when non-default. localStorage key `lab:stealth:v1` for the last view.

## Bakers and files

- Ships, slots, per-item `em` / `ir` / `power` / `powerMin` / `bands`, `signature {cs, mult, unattributed}` and
  `movementClass` are **not baked here**: the page loads `public/loadout*.json` (baker `build_loadout.py`, owned
  by loadout-workbench, which widens its slot list to every emitting category: power plants, coolers, shields,
  quantum drives, radars, life support, weapons, quantum enforcement). One catalogue, one set of slot keys.
- `scripts/build_stealth.py` (new) → `public/stealth.json`, `public/stealth-ptu.json`, `public/stealth-channels.json`,
  detection data only. Reuses `load` / `stem` from `build_fire.py`, `find_gamedata` and the `--channel` pattern
  from `build_ordnance.py`. Contents: `build`; `radars[] {id, name, size, grade, sens {ir, em, cs: {s, passive,
  active}}, piercing, groupAdd?, cooldown}` (ids = the item ids `loadout*.json` uses; `groupAdd` from
  `detail.sensitivityModifiers[].sensitivityAddition`); `rules {focusAngles, contact[], blob[], lifetimes {contact:
  [min, max], blob: [min, max]}, cs {factor, maxDistance, losAngle}} | null` (from `rules.radar` and
  `rules.signature` once published; `detectionLevels` is keyed by signature there, so `contact[]` / `blob[]` are
  read per signature key and not as one shared row: the `ir` row is 1.01 to 2 and 2 to 5, the `rs` row differs).
  The baker refuses to write when its build differs from `loadout*.json`'s. The vehicle base signature triple is
  needed per ship, so it belongs in `loadout*.json` beside `signature` (an ask to loadout-workbench, from
  `game-ships` `baseSignature` once published, from raw records until then).
- `package.json`: `bake:stealth`, `bake:stealth:ptu`; `.github/workflows/data-sync.yml` runs them after
  `bake:loadout` from phase 2 on with `rules: null` (datasets only), and with rules once they no longer need raw
  records.
- `stealth.html`, `src/stealth/` (`main.tsx`, `App.tsx`, `state.ts`, `persist.ts`, panels), `src/stealthmodel.ts`
  (pure model, no React).
- Touch points: `vite.config.ts` input `stealth`, `src/ui/pages.ts` `PAGES` (id, label and home group as in the page
  registry of [unified-lab](unified-lab.md)), `src/shared/channels.ts` `ChannelBase`, home page
  card, `README.md` table and code map.

## Reuse

- `src/cm.ts`: `Sig`, `SIG_SHORT`, `Slot`, `Pose`, `shipSignal` (CS projection, mode split), `emFloor`, the
  `CALIBRATIONS` pattern. If the CS projection is lifted into its own exported helper, grep every `shipSignal` caller
  first (`src/ordnance/`, `tests/cm.test.ts`) and keep `shipSignal`'s results byte-identical.
- `scripts/build_ordnance.py`: the six `EMIT_SLOTS` and the `emParts` / `irParts` sums are the precedent. Its raw
  missile, countermeasure, rack and controller reads are all in `game-ordnance@1` already (see Data), so it is
  not a model for reading raw records here once the rules block is published.
  `build_loadout.py` covers a wider slot list (adds weapons, quantum enforcement) and keeps items instead of
  subtotals; the ordnance bake is unchanged.
- `src/shared/channels.ts`, `src/shared/persist.ts`, `src/shared/format.ts`, `src/ui/*`, `src/ordnance/charts/common.tsx`,
  `src/ordnance/Glossary.tsx` pattern.
- Loadout-workbench spec: `src/build/` (`BuildV1`, codec, `resolve`, `signature`) and `public/loadout*.json`. This
  page never changes which item sits in a slot; it falls back to the stock build of `?ship=` when no `b` is given.

## Tests

`tests/stealth.test.ts` (node, reads `public/stealth.json` and `public/loadout.json`, same style as
`tests/cm.test.ts`) and `tests/stealth_state.test.ts`:

- Baked files populated; every ship's `Σ item em + signature.unattributed.em` equals the dataset's
  `totals.byStateEstimate.Online.em` (±1; this check lives with the loadout data test, listed here because the
  audit depends on it).
- Gladius stock: EM parts 34,329 + 3,600 thrusters (2 main at 1200, 2 retro at 600), IR 14,520 (two Bracer
  coolers), × 1.13 armour.
- Eclipse stock: the base signature triple 0.75 / 0.75 / 0.5 is present in the data and the totals equal the
  workbench's `signature()` with no factor from it applied.
- Audit shares sum to 1; turning a row off removes exactly its share; band low = 0.7 × nominal when the switch is
  on and nominal when it is off (default); totals equal the workbench's `signature()` for the same build.
- CS: nose / beam / top return y / x / z × armour multiplier; equals `cm.ts` `shipSignal` for the same pose.
- Effective signal: Ecouter (0.8) passive on EM = sig × 0.8; pinged at focus 0 = × 1.01, focus 7 = × 2.0; CS passive
  returns "not permitted"; ground target subtracts the group addition.
- Range: linear law returns S; CS clamps at 10,000; `rangeLaw: off` returns null.
- Ordering: "sees first" is unchanged when `k` is scaled.
- URL round trip (`off` and `x.stealth` survive a decode / encode through `src/build/`); unknown ship or radar id
  falls back without throwing; `rules: null` hides ranges.
- LIVE and PTU files both parse and pass the invariants.

## Phases

Depends on loadout-workbench phase 1 (`build_loadout.py`, `src/build/` with `resolve` and `signature`). No
stealth phase needs item swaps, so nothing later in the workbench blocks this page.

1. **Signature audit (smallest shippable).** No baker of its own: `loadout*.json` + `src/build/`. Page sections
   Build and Signature for a stock build (`?ship=`), master mode, per-row power band / off. LIVE and PTU.
2. **Effective signal.** `build_stealth.py` with `radars[]` from the dataset (CI-safe, `rules: null`). Observer
   radar picker, passive effective signal per signature from dataset fields alone (`sensitivity`, `passive`,
   `active`). Ratio and ordering readouts.
3. **Ping and range estimate.** `rules` block (interim from raw records, then from the dataset once gaps 1 to 3
   land with the extractor's phase 1), focus levels, contact / blob, linear range law marked uncalibrated,
   calibration table.
4. **Workbench builds.** Swapped builds arriving as `b` (needs workbench phase 2), second build, "open in
   workbench" both ways. Stock builds and the share link already work from phase 1, since a stock build is a
   `BuildV1` too.
5. **Later, data permitting.** Thruster rows named and `crossSectionType` (extractor phase 2); heat-to-IR and
   spikes (extractor phase 3). Per-state signatures are dropped from this list: the records hold none. The base
   signature moves from "record value" to a model step only after an in-game reading.

## Open questions

- The range law. Is `R = S` right, and is it the same constant for IR, EM and CS? Needs in-game readings: target
  HUD signature, observer radar, focus, range at first contact. Who collects them, and on which channel?
- Does a `powerBands` modifier scale the item's signature, its output, or both? One reading with a cooler at low
  power would settle it.
- Does the armour multiplier apply to the whole sum or only to hull-mounted items?
- Where does `globalCSFactor` 10 enter, and does `lineOfSightAngle` 45 change how the three axes blend?
- What `piercing` does (0.25 everywhere, 1.0 for RS).
- Do weapons emit their nominal EM whenever powered or only when firing? The ordnance baker leaves weapons out;
  this page includes them, so the two pages will show different stock EM totals unless one changes.
- (Settled in this review.) The workbench bakes the one item catalogue (`loadout*.json`) and owns the build object
  and its `b` encoding; `stealth.json` carries radar detection and rules only.
- Should the ordnance page's ship totals move to the wider slot list later, so both pages agree?
- Is the thruster EM (3,600 on a Gladius) always on, or only under thrust? One HUD reading at rest and under
  thrust.
- What does the vehicle base signature do (Eclipse 0.75 / 0.75 / 0.5, Sabre 0.8 / 0.8 / 0.5)? One HUD reading of
  an Eclipse or Sabre against its item sum × armour. Until then the stealth ships' numbers on this page carry
  the "not applied" alert.
- The extractor spec lists seven in-game readings (range at first contact, band scaling, armour on the sum, base
  signature, thrust, CS by aspect, the ground-vehicle group addition). They are the same questions as above;
  who takes them, and on which channel, is open there too.
