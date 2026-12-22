---
title: FPS kit lab
tags: [docs, plans, specs]
updated: 2026-12-20
status: active
---

# FPS kit lab

Build an on-foot loadout (armour, weapons, attachments, belt) and see what it protects against, what it weighs and
how fast a chosen weapon kills through it. Also the home of the **kit** object and its URL form, the on-foot
counterpart of the ship build in [loadout-workbench](loadout-workbench.md), kept separate from it.

Checked on 2026-12-13 against sc-gamedata datasets LIVE 4.10.201.48085 (`data/`) and PTU 5.0.203.55743
(`data-ptu/`), and against raw DataCore records dumped by `scripts/records.py` into `.tmp/records/` (LIVE
4.10.201.48085, PTU 5.0.204.35660). "Raw only" below means: present in the records, in no published dataset.
Weight tiers, breakpoints and crafted quality were added on 2026-12-18 from the same datasets and dumps.
Attachments and the weapon sheet calculations were added on 2026-12-20 from LIVE 5.0.205.33738 and PTU
5.0.205.26720, datasets and record dumps of the same build on each channel. Every count in those two parts is
from these builds; the older sections keep their 4.10.201 / 5.0.203 counts and were not recounted (question 16).

## Goal

One page (`kit.html`) where a kit is picked slot by slot and every derived number updates at once, for LIVE and
PTU, with a link that reproduces the kit. Every number is a record value or a labelled model choice.

## Users and jobs

- FPS player before a bunker or PvP session: "what does heavy cost me in speed, what does it buy in shots survived?"
- Org quartermaster: one standard kit per role, shared as a link in Discord.
- Theorycrafter: "how many body shots does rifle X need against medium armour at 60 m, with this barrel?"
- Explorer: "does this suit survive the temperature and radiation I am heading into, and how much does it carry?"

## Scope

In:
- Pickers: undersuit, helmet, core, arms, legs, backpack; primary, secondary, sidearm; optics / barrel /
  underbarrel per weapon; belt counts (magazines, grenades, medpens, oxypens).
- Protection: damage let through per damage type and per body zone (head, torso, arms, legs).
- Environment: temperature range, radiation capacity and dissipation, storage.
- Carried mass with a per-item breakdown, speed factor and stamina figures.
- Weight tiers and breakpoints: the mass class of every armour piece and gun, the kit's place on the speed
  ladder, how far it is from the next step either way, and which single swap crosses a step.
- Crafted quality sliders: one slider (0 to 1000) per craftable kit item, feeding protection, environment and
  time to kill. Quality never changes mass (no crafting property for it, see Data).
- Time-to-kill matrix: chosen weapon and fire mode vs unarmoured / light / medium / heavy / the built kit,
  shots and seconds, head and body, at a chosen range.
- Attachments: per weapon only what its ports accept (type, size, tag), the weapon's default attachment when
  nothing is picked, and every weapon stat an attachment changes: damage, fire rate, projectile speed, pellets,
  burst length, ammo per shot, charge time, heat, sound radius, spread, zoom, aim time, zeroing.
- Weapon sheet: stock and as-fitted figures side by side for each carried weapon (damage per shot, rate, damage
  per second, magazine damage and time to empty, kills per magazine, damage at range, flight time, reach, spread
  cone and group size, sound radius, zoom, aim time), and a table ranking every fitting barrel by time to kill.
- Carried ammunition: rounds, damage and kills carried against the chosen target.
- Kit share link, saved kits in localStorage, LIVE / PTU switch.

Out:
- Melee, grenade and explosion damage to a target, healing, bleed and injury tiers.
- A hit-chance model: spread is shown as a cone and a group size (M31), it does not feed time to kill (M8).
- Multitool heads (`Utility`, 6 records) and the 14 flashlight `Light` records: not weapon stats.
- Clothing (the 1,874 `clothing[]` rows), paints, where to buy or loot.
- Blueprint cost, materials, craft time and blueprint sources: [crafting-bom](crafting-bom.md) owns them. This
  page only applies the quality modifiers to a kit (stored in `x.craft`) and links each item to its blueprint.
- Recoil: the three crafted recoil modifiers and the attachment recoil multipliers are shown as percentages,
  nothing is computed from them (M36).
- Gravity effects (no record supports them, see Open questions). NPC targets (phase 4).

## Data

### Verified in published datasets (both channels, CI can bake from a dump tag)

| Need | File and fields | Notes |
|---|---|---|
| Armour pieces | `game-armor.json` `armor[]`: `name`, `recordName`, `id`, `slot` (Undersuit / Helmet / Core / Arms / Legs / Backpack), `weight`, `manufacturer`, `mass` | LIVE 2,497 rows, PTU 2,741. `weight` also holds `Helmet`, `Personal`, `LightArmor` (not weight classes) and is absent on 193 rows |
| Resistance | `armor[].resistanceProfile`, `armor[].resistances.{physical,energy,distortion,thermal,biochemical,stun}.{multiplier,threshold?,damageCap?}` | LIVE 2,340 rows (all but the 157 backpacks). Multiplier = share that gets through. `damageCap` only on `SuperHeavyArmor` (45; biochemical 10); `threshold` never set |
| Environment | `armor[].temperatureMin/Max`, `radiationCapacity`, `radiationDissipationRate`, `storageMicroScu` | absent on 153 LIVE backpacks; storage on 1,150 rows. Temperature unit not stated |
| Weapons | `game-weapons.json` `fpsWeapons[]`: `name`, `recordName`, `id`, `isTemplate`, `subType`, `size`, `mass`, `fireRate`, `ammoCapacity`, `modes[].{name,kind,fireRate,pellets,damageMultiplier,shotCount,sustainedFireRate,chargeTime,chargedDamageMultiplier,fullDamageRange,zeroDamageRange,alpha,dps}` | LIVE 492 rows, 416 non-template, all 416 with `mass`, 294 with `alpha`. `game-fps-weapons.json` adds nothing needed (thin catalogue; its `ammoCapacity` / `heatPerShot` are never set) |
| Ammo | `fpsWeapons[].ammo.{recordName,magazine,damage{type},speed,range,capacity,falloff{type:{minDistance,perMeter,floor}}}` | falloff on 209 of 416 LIVE rows. Types in use: energy, physical, stun, distortion, thermal |
| Attachment names | `game-item-tags.json` `items[]` with `type: "WeaponAttachment"`: `name`, `className`, `subType` | names only, no stats |
| Body gravity | `game-bodies.json` `bodies[].gravity` | 32 bodies; nothing links it to carried weight |

### Weight tiers (datasets, counted 2026-12-18)

Armour `mass` is one value per slot and weight class, with few exceptions. Rows in brackets.

| Slot | Class (`weight`) | LIVE 4.10.201 | PTU 5.0.203 |
|---|---|---|---|
| Undersuit | absent | 1 (186) | 2 (177) |
| Undersuit | Light | none | 1 (25) |
| Undersuit | Heavy | 21 (27), 160 (4) | 38.5 (24), 100 (4) |
| Helmet | Helmet / Light / Medium | 5 / 5 / 5 | 1 / 1.5 / 3 |
| Helmet | Heavy | 5 (187), 8 (4) | 6 (202), 7 (4) |
| Core | Light / Medium / Heavy | 3 / 5 / 7 | 7.4 (2 rows at 3) / 18.5 / 28.5 |
| Arms | Light / Medium / Heavy | 2 / 4 / 6 | 1.3 / 3 / 5 |
| Legs | Light / Medium / Heavy | 3 / 6 / 8 | 1.3 / 3 / 5 |
| Backpack | Personal, LightArmor, Medium | 6 (153), 8 (4) | 2 to 8, most at 5.6 (47), 6.6 (40), 2.8 (25), 4.7 (23) |

- Full set without backpack (undersuit 1 or 2 + helmet + core + arms + legs): LIVE light 14, medium 21, heavy 27;
  PTU light 13.5, medium 29.5, heavy 46.5. On LIVE the helmet weighs the same in every class; on PTU the core is
  61 to 64 percent of the set.
- 5.0 re-weighs every piece, so tiers are per channel and never shared.

Guns (`fpsWeapons[]`, non-template, `mass` on every row; LIVE 416, PTU 458):

| `subType` / `size` | LIVE rows | Mass min / median / max | PTU rows |
|---|---|---|---|
| Small / 1 (sidearms) | 75 | 0.1 / 1.15 / 1.6 | 85 (median 1.1) |
| Medium / 2 | 138 | 1.55 / 2.6 / 4.99 | 155 (median 2.65) |
| Medium / 3 | 101 | 2.15 / 3.91 / 9.08 | 105 |
| Medium / 4 | 40 | 5.31 / 7.5 / 12.2 | 50 |
| Large / 5 | 19 | 11.56 / 16.83 / 18 | 20 |
| Gun / 1 | 4 | 24 | 4 |
| Gadget / 1, 2, 5 | 28, 9, 2 | 1.5; 3.75 to 4.44; 3.2 | same |

Gun mass does not follow a class: sizes overlap (a size 3 runs from 2.15 to 9.08), so the gun tier is the size
with the mass shown next to it, and the page ranks guns of one size by mass.

### Verified raw only (records exist on LIVE and PTU; no dataset publishes them)

| Need | Record and fields | Values seen |
|---|---|---|
| Zone multipliers | `actorhealthcomponent/healthconfig/healthconfig_player.json` `bodyPartConfigs[].{bodyParts[],damageMultiplier,nakedDamageMultiplier,stunMultiplier,isHeadShot,damageCap}` | head 1.5 / naked 4.0; torso 1.0 / 2.0; arms and legs 0.8 / 1.5; `damageCap` -1 everywhere. Same on PTU. `healthconfig_ai.json`: head 2.4 / 7.0, torso 1.8, limbs 1.5 |
| Health pools | `actorstatuscomponent/playerstatuspu.json` `actorStats[]` (`statType`, `maximumStatValue`, `linkedStats`) | `HealthPool` 100, `HealthHead` 30, `HealthTorso` 60, arms 36, legs 48, `DownedDamage` 70. Part stats link to `HealthPool` through a pass-full-value preset (multiplier 1.0) |
| Piece coverage | worn-item `SCItemSuitArmorParams.protectedBodyParts[]` | LIVE: head 713, torso 492, legs 487, arms 469, torso+arms+legs 228 (undersuits), torso+arms 14, empty list 2. PTU has 14 with an empty list. `wearMovementMultipliers` is null on every record (2,405 LIVE, 2,778 PTU; recount 2026-12-13) |
| Speed vs weight | `playerstatuspu.json` `speedThresholds[].{inventoryWeight,speedFactor}` | LIVE 10 steps, 15 → 0.95 … 80 → 0.5. **PTU differs**: 39 steps, 10 → 0.9808 … 200 → 0.25. Full tables under Breakpoints |
| Arms lock | `playerstatuspu.json` `armsLockParams.{minWeight,maxWeight,baseMinDuration,baseMaxDuration,heavyItemDropDelay}` | 0 / 35 / 5 s / 10 s / 0.7 s, same on PTU. Which weight it reads is not stated; shown as a record value, not modelled |
| Stamina | `actorstaminacomponent/actorstaminacomponent.playerstamina.json` `staminaCostParams.{staminaRegenerationBase,costPerWeight,abilityStaminaStates[].{ability,lastingStaminaCost.flatCost,instantStaminaCost.flatCost,staminaToStart,staminaToInterrupt}}` | regen 0.07, `costPerWeight` 0.005, Sprint 0.0768 (start 0.25, interrupt 0.15), Run 0.06, Jump 0.0745 instant |
| Base speeds | `actor/stanceinfo/speeds/stand.json` `speeds.{walkFastSpeed,runFastSpeed,sprintSpeed,aimDownSightSpeed}` | 2.25 / 5.58 / 7.2 / 2.25; `crouch.json` 2.3. Unit not stated |
| Attachments | `entities/scitem/weapons/weapon_modifier/**` `SWeaponModifierComponentParams.modifier.weaponStats.{damageMultiplier,fireRateMultiplier,projectileSpeedMultiplier,pellets,burstShots,chargeTimeMultiplier,ammoCostMultiplier,heatGenerationMultiplier,soundRadiusMultiplier,aimModifier.zoomScale}`; `AttachDef.SubType`, `Size`; `PhysType.Mass` | 111 records: IronSight 57, Barrel 36, BottomAttachment 12, Utility 6. `damageMultiplier` ≠ 1 on 12 (0.9..1.175), `fireRateMultiplier` on 9 (0.8..1.3). Mass 0.1 on 107 |
| Weapon ports | weapon `SItemPortContainerComponentParams.Ports[].{Name,MinSize,MaxSize}` | `magazine_attach` 479, `optics_attach` 415, `underbarrel_attach` 398, `barrel_attach` 268 |
| Magazines | `weapons/magazines/**` `SAmmoContainerComponentParams.maxAmmoCount`, `PhysType.Mass` | 67 magazines on LIVE, mass 0.11..10 |
| Grenades, pens | `weapons/throwable/*.json` `PhysType.Mass` (0.4); `consumables/**` `PhysType.Mass` (MedPen, OxyPen 0.1) | 2 grenades on LIVE |
| Carry slots | worn-item `Ports[]`: `magazine_attach_n`, `grenade_attach_n`, `medPen_attach_n`, `oxyPen_attach_n`, `wep_stocked_n`, `wep_sidearm`, `backpack` (`MaxSize`) | ADP heavy core: 8 magazine, 4 grenade, 2 stocked weapons, backpack up to size 3 |

### Breakpoints (raw only, `speedThresholds`, read 2026-12-18)

| Channel | Steps (`inventoryWeight` → `speedFactor`) |
|---|---|
| LIVE 4.10.201 | 15 → 0.95, 25 → 0.90, 35 → 0.85, 45 → 0.80, 55 → 0.75, 60 → 0.70, 65 → 0.65, 70 → 0.60, 75 → 0.55, 80 → 0.50 |
| PTU 5.0.204 | every 5 from 10 to 200, each step −1/52: 10 → 0.9808, 15 → 0.9615, 20 → 0.9423 … 135 → 0.50 … 200 → 0.25 |

- LIVE: steps are 10 apart up to 55, then 5 apart; every step costs 0.05. No row above 80.
- PTU: all 39 rows sit on the line `1 − (w − 5) ÷ 260`.
- Nothing is recorded below the first row (15 on LIVE, 10 on PTU) or above the last.
- Armour-only sets on the ladder (M11 step, M12 everything counts): LIVE light 14 → 1.00, one unit under the
  first step; medium 21 → 0.95; heavy 27 → 0.90; a 6-unit backpack moves light to 0.95 and medium to 0.90.
  PTU light 13.5 → 0.9808, medium 29.5 → 0.9231, heavy 46.5 → 0.8462 (5.0.203 masses on 5.0.204 steps: two
  builds, indicative until a matching pair is baked).

### Crafted quality (raw only, `crafting/blueprints/crafting/fpsgear/**`, read 2026-12-18)

Record shape, range types and the null cases are described in [crafting-bom](crafting-bom.md). FPS gear: 1,150
blueprints on LIVE, 1,222 on PTU 5.0.204. Counts are modifiers, LIVE / PTU.

| Property | On | Count | Ranges (quality → factor) | Crafting slot |
|---|---|---|---|---|
| `gpp_armor_damagemitigation` | armour | 1,368 / 1,372 | 0-1000: 0.9 → 1.1 (465), 0.85 → 1.15 (384 / 386), 0.925 → 1.075 (15), 0.85 → 1.1 (9), 0.975 → 1.025 (4); `[null]` on 484 | Armoured Carapace, Support Structure, Casing, Protective Sheathing, Sheathing Coating, Panel Covering |
| `gpp_armor_temperaturemin`, `…max` | armour, undersuit | 915 / 920 each | 0-1000: 0.8 → 1.2 (most), 0.8 → 1.12 (7); 500-1000: 1.0 → 1.2 (117 to 135); `[null]` on 1 | Insulative Liner, Suit Underlay |
| `gpp_armor_radiationdissipation` | armour | 3 / 3 | 0-1000: 0.8 → 1.2 | Filter |
| `gpp_weapon_damage` | guns | 241 / 269 | 0-1000: 0.925 → 1.075 (120 / 144), 0.9 → 1.1 (62), 0.9625 → 1.0375 (30), 0.94 → 1.06 (5), 0.96 → 1.04 (5); two ranges 0-499 and 500-1000: 0.95 → 1.0 → 1.05 (6 / 8), 0.85 → 1.0 → 1.15 (6 / 8) | Barrel, Lenses, Precision Parts, Regulator, Cabling |
| `gpp_weapon_firerate` | guns | 135 / 159 | 0-1000: 0.88 → 1.12 (all) | Barrel, Wiring, Conduit |
| `gpp_weapon_recoil_handling`, `_kick`, `_smoothness` | guns | 248 / 275 each | 0-1000: 1.2 → 0.8 (156 / 162), 1.4 → 0.6 (92 / 113) | Frame, Stock, Grip |

- None of the 29 crafting properties is a mass. A crafted item weighs what the stock item weighs.
- `gpp_armor_radiationcapacity`, `gpp_weapon_reloadspeed`, `gpp_weapon_spread` exist and no FPS blueprint uses them.
- The three LIVE records with damage mitigation 9.0 → 1.1 read 0.8 → 1.15 in the PTU 5.0.204 dump.
- One property on two crafting slots of one item is common: damage mitigation twice on 88 of 98 light combat
  pieces, 65 of 188 medium, 44 of 182 heavy; weapon damage twice on all 31 sniper blueprints.
- Ammo blueprints (37 LIVE, 41 PTU) and the 27 PTU attachment blueprints carry no modifier: no slider.
- Coverage (blueprint product = dataset row): LIVE helmet 224 of 690, core 220 of 486, arms 217 of 469, legs
  217 of 478, undersuit 26 of 217, backpack 29 of 157, guns 176 of 416. PTU (5.0.204 blueprints on 5.0.203 rows):
  helmet 225 of 737, core 221 of 537, arms 218 of 524, legs 218 of 533, undersuit 27 of 230, backpack 29 of
  180, guns 201 of 458. An item without a blueprint gets no slider.

### Attachments (raw only, `weapon_modifier/**` and weapon ports, counted 2026-12-20)

125 records, 111 with `SWeaponModifierComponentParams`; the other 14 are flashlight `Light` entities. LIVE
5.0.205.33738 and PTU 5.0.205.26720 give the same counts and values in every row below.

| Kind (`AttachDef.SubType`) | Records | Sizes | Mass | What changes |
|---|---|---|---|---|
| `Barrel` | 36 (1 template) | 1: 12, 2: 13, 3: 10 | 0.1 | everything in the next table |
| `IronSight` (optics) | 57 (1 template) | 1: 23, 2: 9, 3: 21, 4: 3 | 0.1 | zoom, aim time, zeroing; recoil on 12 |
| `BottomAttachment` | 12 (1 template) | 1: 11 | 0.1 | 3 lasers: spread ×0.885; 8 flashlights: nothing |
| `Utility` | 6 (1 template) | 1: 5 | 0.1 to 0.375 | multitool heads, out of scope |

Barrels by family (file name): compensator `comp` 15, stabilizer `stab` 8, suppressor `supp` 9, flash hider
`flhd` 3. A family is not a stat line: 02 / 03 / 04 and reward variants differ, so every figure is read per record.

| `weaponStats` field | Records ≠ neutral | Values | On |
|---|---|---|---|
| `damageMultiplier` | 12 | 0.9 (3), 0.92 (3), 0.95, 1.05, 1.075, 1.1, 1.125, 1.175 | barrels |
| `fireRateMultiplier` | 9 | 0.8, 0.95, 1.06, 1.075, 1.1, 1.125, 1.15 (2), 1.3 | barrels |
| `projectileSpeedMultiplier` | 5 | 0.85, 0.875 (2), 1.075, 1.35 | barrels |
| `pellets` (added) | 1 | −3 (`arma_barrel_comp_s3_03`; fits 6 guns, 5 of them fire 8 pellets) | barrel |
| `burstShots` (added) | 1 | +1 (`arma_barrel_stab_s1_02`) | barrel |
| `ammoCostMultiplier` | 2 | 2.0 | barrels |
| `chargeTimeMultiplier` | 2 | 0.5, 0.7 | barrels |
| `heatGenerationMultiplier` | 3 | 0.2, 0.75, 1.1 | barrels |
| `soundRadiusMultiplier` | 23 | 1.2 (14), 0.66 (7), 0.4 (2) | barrels |
| `spreadModifier.{min,max,firstAttack,attack,decay}Multiplier` | 22 | 0.65 to 1.4 | 19 barrels, 3 lasers |
| `recoilModifier.**` (about 60 multipliers) | 42 | 0.3 to 4.0, most 0.7 or 0.85 | 30 barrels, 12 optics |
| `aimModifier.zoomScale` | 45 | 1.5, 2, 3, 4, 6, 8, 10, 16 | optics |
| `aimModifier.secondZoomScale` | 30 | 1.5 to 12 | optics (second zoom step) |
| `aimModifier.zoomTimeScale` | 45 | 0.65 to 1.25 | optics and 8 barrels |

- Constant on all 111: `fireRate` 0, `ammoCost` 0, `damageOverTimeMultiplier` 1.0, `spreadModifier.additiveModifier` 0.
- Optics also carry `scopeAttachmentParams.scopeType` (`Zoom` 23, `Nightvision` 9, `None` 3) and, on 32 records,
  `zeroingParams.{defaultRange,maxRange,rangeIncrement}`: default 0, maximum 300 to 2000, increment 100 to 500.
- Fit data. Attachment: `AttachDef.SubType`, `Size`, `Tags`. Barrel tags: `FPS_Barrel ballistic_attach` 15,
  `FPS_Barrel energy_attach` 8, both 12. Optics and underbarrels carry no tag. Weapon port (`Ports[]`):
  `Types[].SubTypes`, `MinSize`, `MaxSize`, `RequiredPortTags`. Barrel ports are one size and one tag
  (`FPS_Barrel ballistic_attach` or `FPS_Barrel energy_attach`), or 1 to 3 with `FPS_Barrel` alone (44 weapon
  records). Optics ports: 1-1, 1-2, 1-3, 4-4. Underbarrel ports: 1-1, 1-2, 1-3, and every underbarrel is size 1.
- Ports on the 458 non-template dataset rows (454 have a record under `fps_weapons/`; the 4 mounted gatlings do
  not): all three ports 230, optics and underbarrel 132, optics only 20, none 72. Attachments that fit one weapon
  under M26: optics 3 to 53 (median 32), barrels 6 to 10 (median 9), underbarrels always 11.
- Default attachments (`SEntityComponentDefaultLoadoutParams.loadout.entries[]`, `itemPortName` →
  `entityClassName`): optics on 51 rows, barrel on 5, underbarrel on 4; 31 distinct attachments. All 60 pass M26.
- The dataset figures are the bare weapon: on the 5 rows with a default barrel, `alpha` and `fireRate` equal the
  ammo damage and the mode rate with no multiplier applied (one of them ships a ×0.9 barrel and reads 12, not 10.8).
- Weapon base values the multipliers act on, raw only: `fireActions[].launchParams.soundRadius` (150 on 348 fire
  actions, 50.56 on 11, 35 on 7), `aimAction.zoomScale` (1.1 to 5.0; 1.2 on 194 weapons, 1.4 on 193),
  `aimAction.zoomTime` (0.125 to 0.55), `launchParams.spreadParams.firstAttack`, `launchParams.ammoCost`.
- Published since the first read of this spec and used below: `fpsWeapons[].modes[].spread.{min,max,attack,decay}`
  (474 modes), `heatPerShot` (498 modes), `fpsWeapons[].burst.{shots,seconds,damage,limit}`, `sustainedDps`,
  `overheatTemperature`, `coolingPerSecond`, `overheatSeconds`, `ammo.lifetime`, `ammo.capacity`.

### Data gaps (asks for the extractor)

1. **Actor health dataset**: `bodyPartConfigs` (player and AI), health pools, `DownedDamage`, part-to-pool links.
2. **`protectedBodyParts` on `game-armor` rows** (deduplicated; the component is already kept by the prune).
3. **Encumbrance and stamina**: `speedThresholds`, `staminaCostParams`, stance speeds. Per channel (PTU differs).
4. **FPS attachments dataset**: every field of the Attachments tables (`weaponStats` core fields, the five
   spread multipliers, `aimModifier`, `scopeType`, `zeroingParams`, one recoil summary pair), `subType`, `size`,
   `tags`, `mass`; on weapon rows `ports[].{name,minSize,maxSize,requiredTags}`, `defaultAttachments`, and per mode
   `soundRadius`, `ammoCost`, `spread.firstAttack`; per weapon `aimZoomScale`, `aimZoomTime`.
5. **Magazines**: `mass`, `maxAmmoCount`, volume, keyed by the `ammo.magazine` name `fpsWeapons` already carries.
6. **Grenades / throwables**: mass, explosion damage and radius.
7. **`mass` on `game-consumables` rows.**
8. **Carry ports on armour rows** (needs the prune widened to `SItemPortContainerComponentParams`).
9. **Impact vs explosion damage** in `game-ammo` (documented parse gap): `damage` is the explosion on 26 records,
   among them the FPS grenade launcher, plasma pistol, rocket and spewgun ammo. Their matrix rows are wrong until fixed.
10. **Mass unit** is stated nowhere; kg is our reading of `inventoryWeight` (15..80 against piece masses 1..160).
11. **FPS quality modifiers**: already asked as G1 in [crafting-bom](crafting-bom.md) (`modifiers[]` on
    `game-blueprints` cost nodes, extractor spec `crafting-data` phase 1). No second ask; this page needs the same
    field for the `FPSArmours` and `FPSWeapons` categories.

Until 1 to 8 are published, phase 2 and 3 read them from raw records (the ordnance page's pattern, see Bakers).
The published PTU datasets (5.0.203.55743) and the local PTU record dump (5.0.204.35660) are different builds
today; `scripts/records.py` refuses that pairing, so the PTU rules bake waits for a matching pair.

## Model

Game data: every field in the tables above. Model choices, each shown on the page as a labelled setting or note:

| # | Choice | Default | Alternatives | Why it is a choice |
|---|---|---|---|---|
| M1 | Piece → zone | `protectedBodyParts`; before gap 2: slot map (Helmet head, Core torso, Arms, Legs, Undersuit torso+arms+legs) | none | slot map matches the record counts but is not the record |
| M2 | Undersuit under armour on one zone | multipliers multiply (0.95 × 0.6) | outer piece only | records do not say how layers combine |
| M3 | Zone multiplier | `damageMultiplier` when a piece covers the zone, `nakedDamageMultiplier` when none | always `damageMultiplier` | "naked" is read from the field name |
| M4 | `damageCap` | caps one hit's damage per type after the multiplier | ignore | only SuperHeavy has it; rule not in records |
| M5 | Kill | `HealthPool` 100 reaches 0 (downed) | 170 (plus `DownedDamage` 70 = dead) | downed vs dead is the user's question |
| M6 | Part pool at 0 | damage keeps passing to `HealthPool` in full | stop at the part's pool | the link preset passes full value; overflow not stated |
| M7 | Falloff | `max(floor, d − perMeter × max(0, range − minDistance))` per type | off | reading of the three field names |
| M8 | Hits | every shot and pellet hits the chosen zone; a hit-share slider scales it | | no spread model |
| M9 | Time | `(shots − 1) × 60 / rate`; burst uses `sustainedFireRate`; charged adds `chargeTime` per shot; beams use `HP ÷ dps` | | reload time not baked: a kill needing more than one magazine is flagged, not timed |
| M10 | Attachments | `damageMultiplier` on damage, `fireRateMultiplier` on rate, `pellets` added | | how several attachments stack (multiply) is assumed; detailed in M26 to M38 |
| M11 | Speed factor | step: last threshold with `inventoryWeight ≤ mass` | linear between steps | PTU's 39 near-linear steps suggest steps; not stated |
| M12 | What counts as `inventoryWeight` | everything worn and carried | carried only (weapons, belt, backpack contents) | not in the records; largest unknown of the page |
| M13 | Stamina | cost per second × `(1 + costPerWeight × mass)`; sprint time = `(1 − staminaToInterrupt) ÷ cost` | | form inferred from the field name |
| M14 | Kit temperature range | lowest `temperatureMax` and highest `temperatureMin` over worn pieces (weakest piece) | widest envelope | `bodyResistanceWeights` (head 0.25, body 0.35, arms 0.125, legs 0.2 …) hints at a weighted mean; not confirmed |
| M15 | Radiation capacity, storage | sum over pieces | | `SuitRadiation` max is 55,000; summing heavy pieces can exceed it, shown as a note |
| M16 | Reference targets | undersuit (`UndersuitArmor`) plus one profile (`LightArmor` / `MediumArmor` / `HeavyArmor`) on all four zones; "unarmoured" = nothing worn | without undersuit | a reference, not a real set |
| M17 | Load tier of a kit | the speed step it stands on, named by its factor (`0.90`), with the mass to the next step down and up | named bands (light / medium / heavy load) | the records name no tiers, only steps |
| M18 | Piece and gun tier | armour: `weight` class of the row; gun: `size`; both with the mass beside it | mass terciles per slot | `weight` is a class only for Light / Medium / Heavy rows; guns have no class |
| M19 | Swap that crosses a step | per slot, the lightest same-class item and the next class down; listed when the swap alone changes the step | | arithmetic on M11 and M12, inherits both |
| M20 | Crafted modifier at quality `q`, several crafting slots, `q` outside every range, `[null]` ranges | as crafting-bom M1, M2, M3 (interpolate; nearest end; multiply; null = ×1.0) | average instead of multiply | same records, same unknowns; one switch shared with that page |
| M21 | One slider per kit item | the item's quality is used for every crafting slot of its blueprint | a slider per crafting slot (expand the row) | the game takes a quality per slot; one number is the short form |
| M22 | Damage mitigation → resistance | scales the blocked share: `through = 1 − (1 − multiplier) × m`, all damage types, floor 0 | divide the multiplier: `through = multiplier ÷ m` | the property is named mitigation, the record stores the share let through; no record links them (crafting-bom G6) |
| M23 | Temperature modifiers | widen the range: `min` and `max` move away from the midpoint of the stock range by the factor | multiply each bound by the factor | a factor on a negative minimum and a positive maximum is not explained by the records; unit not stated |
| M24 | Weapon damage and fire rate → time to kill | damage factor on `hit[t]` for every type, fire-rate factor on the rate, both after attachments | | whether damage scales every type is crafting-bom's open question |
| M25 | Stock item | no modifier (×1.0), slider off | quality 500 | crafting-bom M6 |

Attachments and the weapon sheet (added 2026-12-20):

| # | Choice | Default | Alternatives | Why it is a choice |
|---|---|---|---|---|
| M26 | Does an attachment fit a port | port `SubTypes` holds its `SubType`, `MinSize ≤ Size ≤ MaxSize`, every word of `RequiredPortTags` is in its `Tags` | size and type only | read from the field names; holds for all 60 default attachments, proven by none |
| M27 | Nothing picked on a port | the weapon's default attachment; none on most weapons | always empty | a bought gun comes with its default loadout; the dataset figures leave it out |
| M28 | Order and stacking | mode × every fitted attachment × crafted factor, multipliers multiply; `pellets` and `burstShots` add, floor 1 | | only one port (barrel) changes damage today, so stacking is untested |
| M29 | Damage multiplier and falloff | multiplier on the hit before falloff; `perMeter` and `floor` unchanged | scale `perMeter` and `floor` too | the falloff record is on the ammo, the multiplier on the weapon |
| M30 | Projectile speed | `ammo.speed × Π projectileSpeedMultiplier`; reach = speed × `ammo.lifetime`; flight time = range ÷ speed | reach unchanged | no drag or drop in the records read; lifetime assumed fixed |
| M31 | Spread | each of min / max / firstAttack / attack / decay × its multiplier; cone after `n` shots = `min(max, min + firstAttack + (n − 1) × attack)`; group diameter = `2 × range × tan(spread)` | value as full angle (`tan(spread ÷ 2)`); subtract `decay × time between shots` per shot | unit (degrees) and half or full angle are not stated; decay per second is read from the name |
| M32 | Sound radius | `launchParams.soundRadius × Π soundRadiusMultiplier`, shown in metres | | unit and who hears it (AI, players, both) not stated |
| M33 | Zoom with an optic | `aimAction.zoomScale × optic zoomScale` | the optic's value replaces the weapon's | two zoom factors, no record says how they join |
| M34 | Aim time | `aimAction.zoomTime × Π zoomTimeScale` (optic and barrel) | | read from the names; unit seconds assumed |
| M35 | Ammo per shot, charge, heat | rounds per shot = `ammoCost × Π ammoCostMultiplier`, shots per magazine = `floor(capacity ÷ rounds per shot)`; `chargeTime × Π chargeTimeMultiplier`; `heatPerShot × Π heatGenerationMultiplier`, shots to overheat = `ceil(overheatTemperature ÷ (heat per shot − coolingPerSecond × 60 ÷ rate))` | no cooling while firing | field names only; the heat model is not in the records read |
| M36 | Recoil | not computed; two record values per attachment as percent: `fireRecoilStrengthMultiplier` (hip) and `aimRecoilModifier.shotKickMultiplier` (aimed) | | about 60 recoil multipliers per record, no recoil model on this page |
| M37 | Laser and flashlight | laser spread multiplier counts while the "laser on" switch is set (default on) | always on | `activateOnAttach` exists; whether an unlit laser still tightens spread is not stated |
| M38 | Carried ammunition | rounds = `(magazines + 1 loaded) × shots per magazine`; kills carried = `floor(rounds ÷ shots to kill)` on the chosen target and zone | without the loaded magazine | arithmetic on M8, M9 and M35 |

Weapon sheet, per weapon and fire mode, stock (bare weapon) and fitted (M27, M28), with the difference:

```
dmgMul    = Π attachment.damageMultiplier × craftDmg                                     (M28, M24)
pellets   = max(1, mode.pellets + Σ attachment.pellets)                                  (M28)
alpha     = Σt ammo.damage[t] × mode.damageMultiplier × dmgMul × pellets
rate      = mode.fireRate × Π attachment.fireRateMultiplier × craftRate
dps       = alpha × rate ÷ 60                       (burst modes: sustainedFireRate; beams: mode.dps × dmgMul)
perMag    = floor(capacity ÷ (ammoCost × Π ammoCostMultiplier))                          (M35)
magDamage = alpha × perMag
magTime   = perMag × 60 ÷ rate                      (the convention of the dataset's burst.seconds)
killsMag  = floor(perMag ÷ shots)                   (shots from the time-to-kill formula below)
atRange   = Σt falloff(hit[t], range) × pellets                                          (M7, M29)
floorAt   = minDistance + (hit[t] − floor) ÷ perMeter     (range where type t reaches its floor)
speed     = ammo.speed × Π projectileSpeedMultiplier;  flight = range ÷ speed;  reach = speed × lifetime   (M30)
cone(n)   = min(max', min' + firstAttack' + (n − 1) × attack')     (primed = × its multiplier, M31)
group     = 2 × range × tan(cone)                                                        (M31)
sound     = soundRadius × Π soundRadiusMultiplier                                        (M32)
zoom      = aimAction.zoomScale × optic.zoomScale;  aimTime = zoomTime × Π zoomTimeScale (M33, M34)
gunMass   = weapon.mass + Σ attachment mass + loaded magazine mass      (feeds the mass breakdown, M12)
```

Barrel table: for the weapon under test, every barrel that fits (M26) plus "none", one row each, with shots and
seconds to kill on the chosen target, zone and range, damage per second, sound radius, spread minimum and the
two recoil percentages; sorted by seconds, the fitted barrel marked. Same rule as the swap list (M19): a table of
single changes, nothing optimised across ports.

Attachment checks (LIVE 5.0.205, P4-AR `behr_rifle_ballistic_01`: 12 physical, 810 rpm, 40 rounds, 550 m/s,
falloff from 40 m at 0.05 per metre to a floor of 10, sound radius 150, barrel port size 2 `ballistic_attach`;
target heavy torso over an undersuit, 0.6 × 0.95):

- Stock: 15 shots, 1.04 s; 162 damage per second; magazine 480 damage in 2.96 s, 2 kills; floor reached at 80 m;
  0.109 s to 60 m.
- `arma_barrel_comp_s2_02` (rate ×1.06): 12 per shot at 858.6 rpm = 171.7 per second; still 15 shots, 0.98 s;
  magazine 480 damage in 2.80 s; sound radius 150. (`arma_barrel_stab_s2_02`, damage ×0.95 and rate ×1.1, is
  `energy_attach` only: M26 refuses it on this rifle.)
- `arma_barrel_supp_s2` (damage ×0.92, sound ×0.4): 11.04 × 0.57 = 6.293 → 16 shots, 1.11 s; sound radius 60.
- `arma_barrel_comp_s2_03` (damage ×1.05, speed ×1.35, spread ×1.225): 12.6 × 0.57 = 7.182 → 14 shots, 0.96 s;
  742.5 m/s, 0.081 s to 60 m, reach 1,485 m; spread minimum 0.18 → 0.2205, group at 60 m 0.38 → 0.46 m.
- Carried: 4 magazines and the loaded one = 200 rounds, 2,400 damage, 13 kills on that target; 5 magazines at
  mass 1.0 each and three attachments at 0.1 put 5.3 on the kit beside the rifle's 2.65.

Per shot, zone `z`, damage type `t`:

```
hit[t]   = ammo.damage[t] × mode.damageMultiplier × Π attachment.damageMultiplier × craftDmg   (M10, M24)
at[t]    = falloff(hit[t], range)                                                        (M7)
resist   = 1 − (1 − multiplier) × craftMit        per crafted piece, else multiplier     (M22)
taken[t] = min(cap_z[t], at[t] × Π resist_z[t]) × zoneMult_z                             (M2, M3, M4)
rate     = mode.fireRate × Π attachment.fireRateMultiplier × craftRate                   (M10, M24)
perShot  = Σt taken[t] × pellets × hitShare        (stun and distortion excluded from health damage, shown apart)
shots    = ceil(pool ÷ perShot)                    (M5)
```

Worked check (LIVE): 12 physical at 810 rpm (`behr_rifle_ballistic_01_ammo_5mm`) into a heavy torso over an
undersuit: 12 × 0.6 × 0.95 × 1.0 = 6.84 → 15 shots, 1.04 s. Heavy helmet: 12 × 0.6 × 1.5 = 10.8 → 10 shots, 0.67 s.
Nothing worn, head: 12 × 4.0 = 48 → 3 shots, 0.15 s.

Crafted check (LIVE, same rifle and target): a heavy core with one damage-mitigation slot 0.9 → 1.1 at quality
1000: 1 − 0.4 × 1.1 = 0.56 → 12 × 0.56 × 0.95 = 6.384 → 16 shots, 1.11 s. At quality 0: 1 − 0.4 × 0.9 = 0.64 →
7.296 → 14 shots, 0.96 s. Rifle crafted at 1000 with damage 0.925 → 1.075 against the stock core: 12.9 × 0.6 ×
0.95 = 7.353 → 14 shots.

Load tier: `step = last threshold with inventoryWeight ≤ mass` (M11); `toNextDown = next threshold − mass`;
`toNextUp = mass − step threshold` (mass to shed to climb one step is `toNextUp` plus anything, shown as "drop
more than x"). Below the first threshold the factor is 1.0; above the last it stays at the last (assumed, no row).

Whether stun and distortion reach `HealthPool` at all is not established (the health config ignores zero-damage
distortion hit events only); the default leaves them out and says so.

## The kit object

```ts
// src/kit/schema.ts
export interface KitV1 {
  v: 1;
  ch: string;                                   // "live" | "ptu"
  armor?: Partial<Record<ArmorSlot, string>>;   // record short name, lower case
  guns?: Partial<Record<GunSlot, KitGun>>;
  belt?: { mags?: Partial<Record<GunSlot, number>>; items?: Record<string, number> }; // items: grenade / pen id -> count
  extra?: number;                               // free mass (backpack contents), game mass units
  name?: string;                                // max 40 chars
  x?: Record<string, unknown>;                  // page extensions; x.craft reserved for crafting-bom
}
export type ArmorSlot = "undersuit" | "helmet" | "core" | "arms" | "legs" | "backpack";
export type GunSlot = "primary" | "secondary" | "sidearm";
export interface KitGun { id: string; att?: Partial<Record<"optics" | "barrel" | "underbarrel", string>> }
```

- Ids are record short names (as the ship build), never display names; an id the channel lacks is dropped and listed.
- `att`: a key left out means the weapon's default attachment on that port (M27); `""` means the port is emptied;
  an id that does not fit the port (M26) is dropped and listed like an unknown id. Optics key `optics`, barrel
  `barrel`, underbarrel `underbarrel`, matching the ports `optics_attach`, `barrel_attach`, `underbarrel_attach`.
- URL: `?k=<base64url(JSON)>` using the shared `b64u` / `readShare` codec; repeated `k` = compare (max 2). `k` never
  mixes with the ship build's `b`. Page state that is not kit (weapon under test, mode, range, zone, model
  settings, target) rides in `?s=` as on TTK, so a kit link stays reusable by other pages.
- Unknown fields survive decode and re-encode. `v` bumps only on a breaking change.
- Channel: the query key `channel` (`?channel=ptu`, left out for LIVE), as on every Lab page; `ch` inside the
  kit says which channel its ids were picked in. A kit link opened on another channel resolves there and lists what dropped.
- `x.craft` has the shape crafting-bom gives it on the ship build, keyed by kit slot instead of ship slot key:
  `{q: {<ArmorSlot | GunSlot>: 0..1000}, all?: n}`. A slot missing from `q` (and no `all`) is a stock item (M25).
  Per crafting slot (M21 alternative) adds `qs: {<kit slot>: {<crafting slot name>: 0..1000}}`, which wins over
  `q` for that crafting slot; pages that do not know `qs` keep it. Read from phase 4 on, never dropped before.
- localStorage: `lab:kit:v1` (settings, last kit, saved kits), through `src/shared/persist.ts`; new pages use
  the `lab:` prefix, the existing `mcsim:*` keys are not a pattern to copy.

## UI

- `PageShell` with the channel switch; left column: kit card (6 armour rows, 3 weapon rows with attachment
  sub-rows, belt counters, free mass), each row a `Combobox` filtered by slot, weight class and port size.
  Each armour and gun row shows its tier (`Tag`: Light / Medium / Heavy, or the gun size) and its mass; the
  picker list sorts by mass inside a class.
- Attachment sub-rows: one per port the weapon has (a weapon without the port shows no row; 72 guns show none).
  Each `Combobox` lists only what fits (M26), grouped by family for barrels and by zoom for optics, with "default"
  and "none" on top; every option shows its changes as short tags (`damage −8%`, `sound −60%`, `4×`), so a barrel
  is chosen by effect, not by name. A row with a non-default pick shows the same tags under it.
- Crafted quality on the kit card: a "Crafted" `Switch` per craftable row opens a `Slider` (0 to 1000, step 1,
  with a `NumberField`), one "all crafted items" slider on top, and the modifiers at that quality under the row
  (`mitigation ×1.06`, `damage ×1.04`, `fire rate ×1.07`, recoil as percent). The row expands to one slider per
  crafting slot. A row without a blueprint shows "no blueprint" instead of the switch; each crafted row links to
  `crafting.html?bp=<blueprint>`.
- Right column, `SectionNav` sections: **Protection** (zone × damage type table, percent let through, layers on
  hover), **Environment** (`StatKPITile`: temperature range, radiation, storage), **Weight and movement** (mass
  breakdown `DataTable` with a tier column, speed factor, walk / run / sprint speed, sprint seconds; a breakpoint
  ruler: the channel's steps as ticks, the kit as a marker, "x to the next step down, drop more than y to go
  up one", the three reference sets (M16) as faint markers, and a swap list (M19) of single changes that cross a
  step), **Weapons** (one card per carried gun: the weapon sheet as a `DataTable` with stock, fitted and
  difference columns, a mode `SegmentedControl`, the range `Slider` shared with time to kill, the laser switch
  (M37), carried ammunition; under it the barrel table for the weapon under test), **Time to kill** (weapon and
  mode pickers, range `Slider`, 5 target rows × head / body, shots and seconds), **How it is counted** (data vs
  model list, M1..M25 settings, as `HowCounted.tsx` on TTK).
- States: loading; channel not baked (switch entry disabled); empty kit (stock example kit offered); dropped ids
  (`Alert` listing them); no modifiers in this bake (sliders hidden, an alert says why); kit above the last
  step or below the first (ruler pins the marker, note says no row exists); rules file missing (TTK and movement sections show `EmptyState` naming the gap); weapon
  without damage (`modes[].kind` `other`: row greyed); kill needs more than one magazine (flag).
- Every figure that depends on a model choice carries the same marker TTK uses; record values do not. Every
  figure changed by a quality slider carries a "crafted" marker and shows the stock value on hover.

## Bakers and files

- `scripts/build_kit.py` → `public/kit.json`, `kit-ptu.json`, `kit-channels.json`. Datasets only, so CI
  (`data-sync.yml`) can run it. Armour rows as compact arrays with a shared `profiles` table (the resistance
  macros in use, 8 on LIVE), templates and nameless rows dropped; weapons trimmed to the fields above. Budget: under 600 KB raw.
  It also writes `tiers` (mass per slot and class, per gun size: min, median, max, row count), counted from the
  rows it bakes, so the tier tables above are regenerated on every data sync and never hand-typed.
- `scripts/build_kit_rules.py` → `public/kit-rules.json`, `kit-rules-ptu.json`: actor health, zone
  multipliers, coverage per armour id, speed thresholds, stamina, stance speeds, attachments (per id: kind, size,
  tags, mass, family, the non-neutral `weaponStats` fields only, spread and aim multipliers, scope type, zeroing,
  the two recoil percentages), weapon ports with their size range and required tags, default attachments per
  weapon, per-mode `soundRadius` / `ammoCost` / `firstAttack`, per-weapon `aimZoomScale` / `aimZoomTime`,
  magazine / grenade / pen masses, carry slots, `armsLock`, and `craft`: per item id the blueprint id and its
  crafting slots with their modifiers, ranges deduplicated into a shared table (about 20 distinct layouts), in the
  `modifiers[]` shape crafting-bom's G1 names. Once `game-blueprints` publishes `modifiers[]`, `craft` moves to
  `build_kit.py` and CI. Raw records through `scripts/records.py`, baked locally and
  committed, stamped with the build; `build_kit.py` warns when the stamp differs from the datasets' `_build`
  (as `build_ttk.py` treats `ordnance.json`). Deleted gap by gap as the extractor publishes 1 to 8.
- New: `kit.html`, `src/kit/` (`main.tsx`, `App.tsx`, `state.ts`, `persist.ts`, `schema.ts`, panels),
  `src/kitmodel.ts` (pure, no DOM), `tests/kit.test.ts`, `tests/kit_state.test.ts`.
- Touched: `vite.config.ts` (input), `src/ui/pages.ts` (nav entry "FPS kit"; id and home group as in the
  page registry of [unified-lab](unified-lab.md): `kit`, group "On foot" as proposed there), `src/shared/channels.ts`
  (`ChannelBase` gains `"kit"`), `package.json` (`bake:kit`, `bake:kit:ptu`, `bake:kit-rules[:ptu]`), README table.

## Reuse

- `src/shared/channels.ts`, `src/shared/persist.ts`, `src/shared/format.ts`; `b64u` / `readShare` from
  `src/ttk/persist.ts`. The move to `src/shared/` belongs to loadout-workbench phase 1 (backlog step 3, ahead of
  this page); if this page were pulled earlier it makes the same move to the same path, once.
- `DmgType` / `Dmg` from `src/ttkmodel.ts`; the page-state pattern of `src/ttk/state.ts` + `persist.ts`
  (`SETTINGS_REV` bump when model defaults change).
- `src/ui/`: `PageShell`, `Combobox`, `DataTable`, `SegmentedControl`, `Slider`, `StatKPITile`, `SectionNav`,
  `Alert`, `EmptyState`, `Tooltip`.
- `scripts/build_fire.py` helpers (`GAMEDATA`, `ROOT`, `load`), `scripts/records.py`.

## Tests

- Tiers and breakpoints: tier table equals a recount of the baked rows; a kit at 14 / 15 / 24.9 / 25 on LIVE
  gives 1.0 / 0.95 / 0.95 / 0.90 with the right distances to the next step; PTU 9.9 / 10 / 200 / 250; the swap
  list names a swap only when it alone crosses a step.
- Crafted: the three crafted checks above; quality 500 gives ×1.0 on a 0-1000 symmetric range; two mitigation
  slots multiply (and average with the switch); a 500-1000 range below 500; `[null]` ranges = ×1.0; mass
  unchanged at any quality; `x.craft` with `q`, `all` and `qs` round trips; an item without a blueprint ignores
  its `q`.
- `kitmodel`: the three worked checks above; layer combine M2 both ways; `damageCap` 45 on SuperHeavy; falloff
  at, before and far past `minDistance` (never under `floor`); pellets; charged and burst timing; beam weapons.
- Mass and speed: sum equals the breakdown; step lookup at 14.9 / 15 / 80+ on LIVE thresholds and on PTU's 39.
- Attachments: the attachment checks above to the printed digits; fit rule (size below, inside and above the
  port range; an energy barrel on a ballistic port refused; any barrel on an `FPS_Barrel` 1-3 port accepted);
  every default attachment in the bake fits its port; left-out key = default, `""` = empty; pellets never below
  1; `ammoCostMultiplier` 2.0 halves shots per magazine; neutral attachment leaves every sheet figure unchanged;
  two damage multipliers multiply; laser switch off = spread ×1.0; barrel table has one row per fitting barrel
  plus "none" and is sorted by seconds.
- Weapon sheet: `dps = alpha × rate ÷ 60` equals the dataset `dps` on every rapid and single mode (294 on LIVE); `magTime`
  equals `burst.seconds` where `burst.limit` is `magazine` (216 weapons); floor distance never below `minDistance`.
- Kit codec: round trip, unknown fields kept, unknown ids dropped and reported, `k` repeated twice.
- Data: every armour row resolves a profile or is a backpack; every non-template weapon with `alpha` has ammo
  damage; rules build equals data build; LIVE and PTU files both parse.
- Bakers: `build_kit.py` output is deterministic (same input, same bytes).

## Phases

1. **Armour sheet** (datasets only, CI-baked): six armour pickers, protection table by zone through the slot map
   (M1), environment, armour + weapon mass, kit URL and saved kits. No extractor work needed.
2. **Time-to-kill matrix**: `kit-rules` bake (health, zone multipliers, coverage), weapon pickers, matrix, settings.
3. **Belt, attachments, movement**: attachments and ports (fit rule, defaults, option tags), the weapon sheet,
   the barrel table and carried ammunition; magazines / grenades / pens, speed and stamina. Attachment damage and
   fire rate reach the time-to-kill matrix here; before it the matrix reads the bare weapon and says so.
4. **Crafted quality**: `craft` in the rules bake, per-item sliders, `x.craft` read and written, crafted markers
   on protection, environment and time to kill. Needs phase 2 for the time-to-kill part; the armour part needs
   only phase 1 plus the `craft` bake.
5. **Later**: compare two kits, NPC targets (`healthconfig_ai`), gravity if a rule is found, extractor datasets
   replacing `kit-rules`.

Tiers land with the phase that has their data: tier tags, mass column and the `tiers` table in phase 1
(datasets); the breakpoint ruler and swap list in phase 3 (`speedThresholds` come from the rules bake).

## Open questions

1. Does `inventoryWeight` count worn armour and holstered weapons, or only carried items (M12)? Needs an in-game test.
2. How do undersuit and armour multipliers combine on one zone (M2), and when does `nakedDamageMultiplier` apply (M3)?
3. Is the step or the interpolated speed factor right (M11)? What does `costPerWeight` multiply (M13)?
4. Gravity: no record found ties carried weight, speed or stamina to gravity (only `movementSlideMinGravity`).
   Drop the feature, or show weight under each body's `gravity` as arithmetic with no movement claim?
5. Do stun and distortion damage reach `HealthPool`? Does damage past an empty part pool still pass (M6)?
6. Reload time: not looked for in the records yet. Bake it (weapon animation data?) or keep the one-magazine flag?
7. How does the game combine temperature ranges of mixed pieces (M14) and radiation capacity (M15)?
8. Is mass in kg (gap 10)? All speed figures assume m/s.
9. Armour integrity / wear (`integrityMilestoneToBreak` 0.1, `Wear*` stats 350..800): does worn armour lose
   resistance? Not modelled.
10. Should the kit page offer a named default kit, and which one?
11. PTU record dump and PTU datasets are different builds today; who re-syncs before the first rules bake?
12. Does damage mitigation scale the blocked share or the share let through (M22)? One crafted core at quality
    1000 and a known rifle settle it. Same test answers how two mitigation slots combine (M20).
13. What do the temperature factors multiply (M23)?
14. Does the arms-lock weight range (0 to 35) read carried mass, the held item's mass, or something else?
15. Are the LIVE steps really steps (M11)? PTU's line `1 − (w − 5) ÷ 260` reads like a sampled linear rule.
16. LIVE is now 5.0.205. The weight tiers, breakpoints, crafted counts and the "PTU differs" notes above were
    read on 4.10.201 / 5.0.203 / 5.0.204: recount them on 5.0.205 before phase 1, or at the first bake?
17. Does the fit rule hold in game (M26)? One energy barrel offered to a ballistic rifle settles the tag part.
18. Does an optic's `zoomScale` multiply the weapon's `aimAction.zoomScale` or replace it (M33)?
19. Is spread in degrees, and a half angle or a full one (M31)? Does a laser tighten spread only while lit (M37)?
20. Does a barrel's damage multiplier also move the falloff floor (M29)? One shot past 80 m with a ×1.05 barrel.
21. What does `soundRadius` drive (AI hearing, the player's audio, both), and is it metres (M32)?
22. `secondZoomScale`: the second zoom step of a variable optic, or something else? Shown as a record value only.
