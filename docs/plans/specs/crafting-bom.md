---
title: "Crafting: bill of materials and quality"
tags: [docs, plans, specs]
updated: 2026-12-18
status: draft
---

# Crafting: bill of materials and quality

A Lab page (`crafting.html`) that answers, for one item or a whole ship build: what the blueprint costs, how long it
takes and on which fabricator, what input material quality (0 to 1000) does to the crafted item's stats, where each
raw material is mined, and where the blueprint itself comes from.

Checked against sc-gamedata `data/` (LIVE 4.10.201.48085) and `data-ptu/` (PTU 5.0.203.55743), and against the raw
DataCore dumps Lab keeps in `.tmp/records/{live,ptu}/` (PTU dump: 5.0.204.35660), on 2026-12-13. Reconciled the
same day with the extractor spec `sc-gamedata/docs/plans/specs/crafting-data.md` ("the extractor spec" below), which
re-read the records and answers this spec's gaps G1 to G7.

PTU build caveat (stated once, applies to every PTU count below): the published `data-ptu/` is 5.0.203.55743, Lab's
raw PTU records are 5.0.204.35660, and no DataCore dump of the published PTU build is on disk anywhere. PTU numbers
taken from the datasets are 5.0.203; PTU numbers taken from raw records are 5.0.204 and are not trusted for the
published build until the extractor's first run on it (its phase 1) or a re-extract gives that build's counts.

## Goal

- One page that turns the game's blueprint records into a shopping list and a quality calculator.
- Show stock vs crafted stats side by side, per item and summed over a ship's components.
- Link every mined input to the existing map ore finder; no second mining view.
- Not PTU-only in practice: LIVE 4.10 already has 1,634 blueprints with the same record shape. The page ships for
  both channels at once; PTU (5.0) is the default channel while 5.0 is in testing.

## Users and jobs

- **Crafter:** "I have the blueprint for this shield. What do I need, in what amounts, and how long will it take?"
- **Min-maxer:** "If I bring quality 900 Corundum instead of 500, how much shield HP do I gain? Which slot matters?"
- **Miner / logistics:** "Which ores do I need for the whole loadout, how much of each, and where do I mine them?"
- **Blueprint hunter:** "Which missions can award this blueprint, and at what odds?"
- **Fleet planner:** "What is my Gladius worth with every craftable component at quality 1000 vs stock?"

## Scope

In:

- Blueprint browser: search and filter by category, product type, size, resource used.
- Per blueprint: cost tree (slots, resources in SCU, items by count, minimum quality), craft time, fabricators.
- Quality sliders per slot, with the resulting stat modifiers and crafted stat values.
- Build mode: the components and guns of a build (the shared `BuildV1` object of
  [loadout-workbench](loadout-workbench.md): a ship's stock build, or a swapped one from the workbench), each
  craftable one with its own quality, a summed material list and a ship-stat delta (shield HP, gun damage, power,
  cooling, quantum speed and fuel).
- Mining links per raw material; blueprint sources (missions, scenario progress, starter set, Wikelo).
- LIVE and PTU via the shared channel switch.

Out (for this spec):

- Prices, profit, buy-vs-craft (no price data from the game files; the UEX snapshot stays on the map page).
- Refining yield and refinery method choice (`game-refining` has no record that ties a method to a resource).
- Dismantle returns (factor 0.5 is stated, how it applies per node is not).
- Feeding crafted stats into the TTK model (follow-up once this page's numbers are trusted).
- FPS armour and weapon stat deltas beyond the modifier percentages (Lab bakes no FPS item base stats today).
  Hook for later: [fps-kit-lab](fps-kit-lab.md) reserves `x.craft` on its kit object (`?k=`) with the shape used
  here, keyed by kit slot, and its `kit*.json` will hold the FPS base stats. The kit page applies the FPS
  modifiers itself (its phase 4: quality sliders, its model choices M20 to M25, reusing M1 to M3 and M6 here).
  A kit mode on this page (materials for a whole kit) is a follow-up (phase 4), after fps-kit-lab phase 1;
  nothing in phases 1 to 3 reads a kit.
- An inventory tracker ("what I own"). State stays URL + localStorage, no accounts.

## Data

### Verified: published datasets (both channels)

`game-blueprints.json` (`_schema: game-blueprints@1`), doc `sc-gamedata/docs/datasets/game-blueprints.md`:

| Field | Use | PTU 5.0.203.55743 | LIVE 4.10.201.48085 |
|---|---|---|---|
| `blueprints[]` | one row per blueprint | 1,704 | 1,634 |
| `.recordName`, `.id`, `.name`, `.displayName` | identity, label | 1,700 named | 1,630 named |
| `.category` | filter, fabricator match | 15 values | 14 values |
| `.produces` | product entity class (lowercase file stem) | 1,703 present | 1,633 present |
| `.tiers[].craftTimeSeconds` | craft time | 10 to 9,060 s, 1 tier each | same |
| `.tiers[].costs[]` | cost tree: `choice` (`count`, `label`, `options[]`), `resource` (`resource`, `scu`, `minQuality`), `item` (`item`, `quantity`, `minQuality`) | 6,221 choice nodes | 5,991 |
| `.rewardedBy[]` | `mission`, `contract`, `generator`, `pool`, `chance`, `weight`, `poolWeight` | 788 blueprints | 703 |
| `rewardPools[]`, `missions[]` | pool contents, mission to pools | 221 / 861 | 176 / 794 |
| `resourceUse{}`, `byCategory{}` | filter counts | 29 resources | 26 |

- Only 4 choice nodes on PTU (3 on LIVE) offer more options than their `count`, so a blueprint's material total is
  a fact for all but those; for those the page asks the user to pick.
- Vehicle categories on PTU: `VehicleComponentS0`..`S4` 381, `VehicleWeaponsS1`..`S6` 99; `FPSArmours` 942,
  `FPSWeapons` 265, `Utility` 7, `MissionItem` 10.

`game-commodities.json`:

- `resources[]` by `name` matches every blueprint `resource` value (29 of 29 on PTU).
- Refined to raw: `resources[Iron].refinedBy[].raw` = `Ore_Iron`. `RMC`, `Widow`, `Elespo` have `refinedBy: null`
  (not mined: no map link, labelled "not from mining").
- Raw to ore finder: `resources[Ore_Iron].minedAt[].oreKey` = `iron`; hand / ROC minerals carry
  `minedAs[].oreKey` (`Glacosite` to `glacosite`).
- Quality: `resources[].quality.distribution{min,max,mean,stddev}`, `.steps[]{start,end,shown,shareEstimate}`,
  `.locationOverrides[]`. The two channels differ: on PTU the refined resource carries it too (absent only on
  `Silicon`, `Ouratite`, `RMC`, `Widow`, `Elespo`); on LIVE no refined resource a blueprint names has `quality`
  (0 of 26), only the raw `Ore_*` / mineral record does. The baker therefore always reads quality from the raw
  record reached through `refinedBy[].raw` (or the resource itself when it is mined directly), which works on
  both; `refinedBy[].rawQuality` repeats the distribution but not the steps.

`game-mining-spawns.json`: `ores{}` keys (41 on PTU) are the same keys `scripts/build_map.py` writes to
`map*.json` `mining.ores`, and that `map.html?tab=mining&ore=<key>` reads (`src/map/state.ts`).

`game-ship-components.json` and `game-weapons.json`: the product join is
`produces == recordName.split('.').pop().toLowerCase()`. On PTU it matches 128 `weapons`, 75 `powerPlants`,
74 `coolers`, 62 `shields`, 60 `radars`, 57 `quantumDrives`; 23 vehicle products match nothing (mining pods and
modules, fuel nozzles, salvage scraper modifiers). Base stats found: `shields[].stats.MaxShieldHealth`,
`powerPlants[].stats.powerOutput`, `coolers[].stats.coolantOutput`, `quantumDrives[].stats.driveSpeed` and
`.quantumFuelRequirement`, every component's `health`.

`game-item-obtain.json`: `items[<class, original case>].blueprints[]{recordName, rewardContracts}`.
`game-wikelo-trades.json`: 13 of 95 PTU trades carry `blueprintRewards[]`.
`game-refining.json`: `settings.defaultCompositionQuality` 500, `refiningQualityUnitMultiplier` 2,
`dismantleBlacklistResources`.

### Verified: raw records only (not in any published dataset)

Read from `.tmp/records/<channel>/libs/foundry/records/` (dumped by `scripts/records.py`):

- **Quality to stat modifiers.** `crafting/blueprints/**`: each cost node's `context[]` may hold a
  `CraftingCostContext_ResultGameplayPropertyModifiers` with `gameplayPropertyModifiers[]` of
  `{gameplayPropertyRecord, valueRanges[]}`. PTU: 4,325 contexts, 5,936 modifiers; 4,315 sit on a slot
  (`CraftingCost_Select`), 10 on a leaf resource / item.
  - `CraftingGameplayPropertyModifierValueRange_Linear`: `startQuality`, `endQuality`, `modifierAtStart`,
    `modifierAtEnd` (a multiplier; e.g. 0 to 1000 maps to 0.8 to 1.2, or two ranges 0-500 and 501-1000).
  - `..._LinearIntegerAdditive`: `additiveModifierAtStart`, `additiveModifierAtEnd`. 598 on both channels, all on
    `gpp_itemresource_powergeneration` ("Power Pips"); coolant output is a `_Linear` factor (0.85 to 1.15), not
    additive. Every one of the 598 has the same value at both ends, so they are step bands, not slopes: three
    bands -1 / 0 / +1 (0-399, 400-899, 900-1000), five bands -2 to +2 (0-249, 250-499, 500-699, 700-899,
    900-1000), or seven bands -3 to +3. No modifier mixes the two range types.
  - 490 modifiers (both channels) hold `valueRanges: [null]`, a single null entry and not an empty array: 484 on
    `gpp_armor_damagemitigation`, 4 on `gpp_weapon_damage`, 1 each on the two temperature properties. No effect is
    stated; whether it is a real null or a range type the dump tools cannot print is the extractor spec's open
    question. 37 `context` arrays also hold a single `null` (all `FPSArmours`) and must be skipped, not treated
    as a missing node.
  - Range layouts (LIVE / PTU 5.0.204): one range 0-1000 on 4,033 / 4,180 modifiers; 0-500 and 501-1000 on
    845 / 845; 0-499 and 500-1000 on 12 / 16; 500-1000 only on 253 / 255 (nothing stated below 500).
  - Factor bounds: 0.8 to 1.2 for most properties, 0.6 to 1.4 for the three recoil properties. Three records
    (`bp_craft_thp_light_legs_01_01_01`, `_03`, `_12`) have `gpp_armor_damagemitigation` 9.0 at the start and 1.1
    at the end, probably 0.9 mistyped; shown as recorded.
  - Nothing on the modifier, its list or the context says how several slots combine, or what happens outside
    every range.
- **Property names.** `crafting/craftedproperties/*.json`, 29 `CraftingGameplayPropertyDef`: `propertyName`
  (string key), `unitFormat`, `displayTransformation`, `nameOverrides[]` (one: weapon damage reads "Laser Power"
  for item type `WeaponMining`). 24 of the 29 are used by a recipe. Used on vehicle blueprints: `gpp_health_maxhealth`,
  `gpp_shield_maxhealth`, `gpp_weapon_damage`, `gpp_itemresource_powergeneration`,
  `gpp_itemresource_coolantgeneration`, `gpp_quantum_speed`, `gpp_quantum_fuelrequirement`,
  `gpp_radar_min/maxaimassistdistance`, `gpp_weapon_tractor_*`, `gpp_weapon_hullscraping_*`. No record outside
  `crafting/blueprints/` references a `craftedproperties` file on either channel, so the property to stat link
  (G6) is not in the records.
- **Fabricators.** `entities/basebuilding/interactables/basebuilding_interactables_itemfabricator_*.json`,
  component `CrafterComponentParams`: `queues[]{debugName, blueprintCategoryAvailability.categories[],
  maxJobsInProgress, maxJobsWaiting}`; PTU adds `baseCraftingTime` and `modifiers[]`
  (`CraftingModifierType_Time.timeMultiplier` with `CraftingModifierCondition_BlueprintCategory.categories`).
  - The count differs by build: LIVE 2 (standard, Alliance Aid, both "RediMake Item Fabricator"); PTU
    5.0.202.46035 4 (adds the ship-mounted Carrack and Kit 01 machines); PTU 5.0.204.35660 6 (adds Auxilia and
    MFC). The count on the published PTU build is not known (see the caveat at the top).
  - Each machine has two queues with separate category whitelists: "Create/Repair/Upgrade/Refine" (2 running +
    4 waiting) and "Dismantle" (4 + 4). The create whitelist has 17 distinct categories on every fabricator; on
    the two station machines they are the 15 a blueprint uses plus `FuseBattery` and `Medical`, which no
    blueprint uses (the four vehicle lists were counted by the extractor spec, not compared name by name). So
    "can this machine make it" is read from the create queue's list, never from the dismantle list.
  - PTU time modifiers: 0.7 on `FPSArmours` (Auxilia, Carrack, Kit 01), 0.7 on `FPSWeapons` (MFC);
    `baseCraftingTime` 1.0 everywhere. LIVE has neither field.
  - Which ship carries a machine is in the records: the vehicle's default loadout has an entry with
    `itemPortName: "hardpoint_fabricator"` that references the fabricator entity. PTU 5.0.204: Auxilia
    (`anvl_auxilia`), Carrack and its variants, Clipper and Ironclad Assault and their variants (Kit 01), MFC
    (`grin_mfc`). No LIVE vehicle references one.
  - Not found: where the two station machines stand (placement is in object containers), any size or output
    limit per machine, and how `craftTime`, `baseCraftingTime` and `timeMultiplier` combine.
- **Starter blueprints.** `crafting/globalparams/craftingglobalparams.json`
  `defaultBlueprintSelection.blueprintRecords[]`: the dismantle record plus 8 craft blueprints
  (`bp_craft_behr_pistol_ballistic_01`, `bp_craft_behr_rifle_ballistic_01`, their two magazines, and the four
  `bp_craft_cds_armor_light_*_01_01_01` pieces), the same on both channels.
- **Item cost to resource.** Every item a recipe asks for (11 on LIVE, 15 on PTU) has a `ResourceContainer`
  component: `defaultComposition[].entry` names the resource (`ResourceType.Glacosite` for
  `harvestable_mineral_1h_glacosite`, `ResourceType.Ore_Saldynium` for `harvestable_ore_1h_saldyniumore`),
  with `capacity` (1,000 microSCU for most) and `generateRandomQuality`. The link is data, not a name match.
- **Scenario-progress blueprints.** `contracts/contractscenarios/rox_scenarioprogress.json`
  (`factionRewardTiers[].tierProgressions[].tierRewards[]{minPoints, blueprintPool[]}`) names 25 pools with 25
  blueprints on both channels, none of which has another source. It is a plain path list, not a
  `BlueprintRewards` object, so `rewardedBy` does not have them.
- **Blueprint sources, all of them.** Mission reward 703 blueprints LIVE / 788 PTU 5.0.203; scenario progress 25 /
  25; starter 8 / 8 (on PTU 1 is also a mission reward); in a pool nothing references 26 / 30; no source in any
  record 872 / 854. No loot table, shop or reputation record references a blueprint or a pool on either channel.
- Carry nothing: `tiers[].research` is non-null on 942 PTU tiers and every one is `CraftingResearch
  {unlockRequirements: null, researchCosts: null}`; `recipe.results` is non-null on 71 and every one is
  `{results: []}`. Nothing to decode (G7).
- Read, meaning not established: `CraftingCostContext_ResultCompositionInclusion` (on the root node only, 1,695
  on PTU, 68 of them `Exclude`; LIVE 1,624 and 37) and `CraftingCostContext_QuantityMultiplier` (value 1.15 on 3
  resource leaves of `BP_CRAFT_slaver_armor_medium_arms_01_01_01`, `_13`, `_15`).

### Data gaps (asks for the extractor)

Each ask is answered in the extractor spec (`sc-gamedata/docs/plans/specs/crafting-data.md`), which extends
`game-blueprints` and keeps it at `game-blueprints@1` (added optional fields and top-level keys only). Field names
below are the extractor spec's; where this spec's first draft asked for other names, those names are dropped.

1. **G1, blocking the quality feature: extractor phase 1.** `modifiers[]{property, kind, ranges[]{startQuality,
   endQuality, atStart, atEnd}, rangesNull?}` on any cost node that has the context (slot or leaf), in record
   order. `kind` is `factor` (`_Linear`) or `additive` (`_LinearIntegerAdditive`); a `[null]` range list is
   written as `ranges: []` with `rangesNull: true`. The same phase adds `slot` (the node's `debugName`) and
   `labelKey` on choice nodes, which this page uses as its slot key in URL state, plus `composition: "Exclude"`
   on a blueprint and `quantityMultiplier` on the 3 leaves. The dataset doc already lists the modifiers under
   "Derivable data".
2. **G2: extractor phase 1.** `properties[]{property, recordName, name, nameKey, unitKey, unitFormat, display[],
   nameOverrides[]{name, nameKey, itemTypes[]}, used}`, all 29. `display[]` is the transformation chain as type
   names with their scalar fields (this spec asked for `unit` and `displayTransformation`).
3. **G3: extractor phase 3.** `fabricators[]{class, name, nameKey, baseCraftingTime?, timeModifiers[]{multiplier,
   categories[]}?, queues[]{name, processTypes[], maxJobsInProgress, maxJobsWaiting, categories[]},
   carriedBy[]}`. Categories and job limits are per queue, not per machine as first asked. `carriedBy[]` lists
   the vehicles whose default loadout holds the machine. `baseCraftingTime` and `timeModifiers` are absent on
   LIVE, never zero-filled.
4. **G4: extractor phase 2.** `starter: true` on the 8 blueprints, and the list in `rules.starterBlueprints`.
   `rules` also carries `defaultCompositionQuality`, `refiningQualityUnitMultiplier` and `dismantle{efficiency,
   timeSeconds, blacklistResources[], blacklistItems[]}`.
5. **G5: extractor phase 2.** `resource`, `containerMicroScu`, `randomQuality` on `item` cost nodes, from the
   item's `ResourceContainer`. The value is a resource name (`Glacosite`), not an ore key; the ore key is then
   the `game-commodities` join verified above (`minedAs[].oreKey` / `minedAt[].oreKey`). Until it is published
   the baker keeps the name-suffix match (`harvestable_mineral_1h_glacosite` to `glacosite`,
   `harvestable_ore_1h_saldyniumore` to `saldynium`).
6. **G6: not closable by the extractor.** No record links a `gpp_*` property to a stat field. It stays the Lab
   table M5; `properties[].display[]` and the unit are the only data hints.
7. **G7: closed as empty.** `tiers[].research` and `recipe.results` carry nothing. The extractor guards it with a
   test (its test 7), so a build that starts filling them fails there by name.

Not one of this spec's asks, but found by the extractor spec and used here: scenario-progress rewards as
`scenarioRewards[]{scenario, minPoints, pool}` (its phase 2; whether they fold into `rewardedBy` is its open
question), and `mined` rows, vehicle rows and `blueprints[].sources` in `game-item-obtain` (its phase 4). The
new shape is published in its phase 5.

Until the extractor's phases 1 to 3 are published (which closes G1 to G5), Phase 2 reads the raw records the way
`build_ordnance.py` does. Cost: raw records are not available in CI, so those parts are baked by hand (like
ordnance) and refuse a build mismatch. On the check date that mismatch is real for PTU (see the caveat at the top).

## Model

Game data (shown as is):

- Cost tree, SCU and counts, `minQuality`, craft time, category.
- Modifier ranges per slot and property; fabricator whitelists, queue sizes, time multipliers.
- Reward rows: pool, `chance`, `weight`, `poolWeight`.
- Resource quality distribution and bands.

Model choices (each labelled on the page, with a switch where there is a real alternative):

| # | Choice | Default | Why it is a choice |
|---|---|---|---|
| M1 | Modifier at quality `q` | linear interpolation inside the range that contains `q`; an additive band gives its recorded step | the struct name says Linear. No rounding rule is needed: every integer-additive range has equal ends on both channels, so the step is game data (the extractor guards this; a sloped additive range would re-open the choice) |
| M2 | `q` outside every range (the 500 to 501 gap, ranges starting at 500) and modifiers with `rangesNull` | nearest range end; `rangesNull` = x1.0 | records state nothing; needs a craft test |
| M3 | Same property on more than one slot (953 of 1,634 craft blueprints on LIVE; 959 of the 1,712 in the raw PTU dump 5.0.204.35660; the 5.0.203.55743 dataset has 1,704) | multiply the slot multipliers; add the additive ones | records do not state how they combine; alternative: average; needs a craft test |
| M4 | Which slot's quality drives a slot's modifier | the quality of the material placed in that slot | the context sits on the slot node; the 10 leaf-level cases use the leaf |
| M5 | Property to stat field | Lab table (below) | no record links them (G6, confirmed by the extractor spec on both channels) |
| M6 | Stock item quality | no modifier (x1.0) | `defaultCompositionQuality` 500 exists, but whether shop items are "quality 500" is not stated; at 500 most ranges give x1.0 anyway |
| M7 | Craft time on a fabricator | `craftTimeSeconds` x `baseCraftingTime` x matching `timeMultiplier` | how the three combine is not stated |
| M8 | Blueprint chance per mission completion | `chance` x `weight` / `poolWeight` | assumes one draw per awarded pool |
| M9 | Share of mined material at or above `q` | sum of `steps[].shareEstimate` at or above `q` | already an estimate in the dataset (normal distribution assumed) |
| M10 | Refined quality = raw quality | yes | `refiningQualityUnitMultiplier` 2.0 is unexplained |

Formulas:

```text
m_slot(q)      = atStart + (atEnd - atStart) * (q - start) / (end - start)      (M1, M2)
stat_crafted   = stat_stock * PRODUCT(m_slot(q_slot)) + SUM(add_slot(q_slot))   (M3)
time_on_fab    = craftTimeSeconds * baseCraftingTime * timeMultiplier           (M7)
total_scu[r]   = SUM over chosen resource leaves of scu                          (fact, except 4 real choices)
ship_delta     = SUM over crafted components (stat_crafted - stat_stock)         (per stat)
```

The extractor publishes the recorded numbers and none of these choices: no combined value, no `combine` field, no
product of the time fields. In-game craft tests that would settle them (the extractor spec lists the same five):
one two-slot shield with a known quality on each slot, read the stat (M3); a slot fed at 500 and at 501, and below
a range that starts at 500 (M2); one power plant per band edge, 249 / 250 (the pip steps); a craft at 500 against
the shop item (M6); one job on a Carrack fabricator against a station one (M7). Results are recorded here.

M5 table (property to base stat; rows without a verified field show the percentage only):

| Property | Base stat | Source |
|---|---|---|
| `gpp_shield_maxhealth` | `shields[].stats.MaxShieldHealth` | `game-ship-components` |
| `gpp_health_maxhealth` | component `health` | `game-ship-components` |
| `gpp_weapon_damage` | damage per shot (all types) | `game-weapons` `shipWeapons[].modes` |
| `gpp_itemresource_powergeneration` | `powerPlants[].stats.powerOutput` | `game-ship-components` |
| `gpp_itemresource_coolantgeneration` | `coolers[].stats.coolantOutput` | `game-ship-components` |
| `gpp_quantum_speed`, `gpp_quantum_fuelrequirement` | `quantumDrives[].stats.driveSpeed`, `.quantumFuelRequirement` | `game-ship-components` |
| radar aim assist, tractor, hull scraping, all FPS properties | none verified | percentage only |

## UI

Page: `crafting.html`, entry "Crafting" in `src/ui/pages.ts`, on the shared `PageShell` with the channel switch.

Layout (desktop: list left, detail right; mobile: list, then detail as a sheet):

1. **Finder.** Search by name; filters: mode (Item / Build), category group (ship components, ship weapons,
   FPS weapons, FPS armour, other), type, size, "uses resource". Table: name, type, size, craft time, slots, sources.
2. **Blueprint detail.**
   - Header: product name, category, craft time, "game data" tag.
   - Slots table: slot label, material, amount (SCU or count), minimum quality, quality slider (0 to 1000, clamped
     to `minQuality`), modifiers at that quality. One "all slots" slider on top.
   - Stats card: stock vs crafted per property, delta in value and percent, marked "model" with a link to
     "How it is counted".
   - Materials card: per raw material the amount, the share of mined material at or above the chosen quality
     (M9), and "Find on map" (`map.html?channel=<ch>&tab=mining&ore=<oreKey>`). Not-mined inputs say so.
   - Fabricators card: which machines can make it (create queue whitelist), the time on each, and for a
     ship-mounted machine the ships that carry it.
   - Sources card: starter / missions (title, giver chain as `generator`, chance per completion, M8) / scenario
     progress (scenario, points needed) / Wikelo.
     Empty state: "No source in the game files". 916 of 1,704 PTU blueprints have no mission reward; with scenario
     progress and the starter set counted, 854 have no source in any record (872 of 1,634 on LIVE), and 30 more
     (26 on LIVE) sit only in a pool nothing references, shown as such.
3. **Build mode.** Pick a ship (its stock build) or arrive with a build from the workbench ("from workbench"
   chip, "open in workbench" back). Rows: one per slot of the resolved build (`resolve` in `src/build/`),
   craftable or not, with its quality. Totals: materials by resource, total craft time (serial and with 2 jobs
   in parallel), ship-stat delta table (shield HP, gun alpha, power, cooling, quantum speed / fuel). The delta is
   computed with the workbench's stat functions on the same build with crafted item stats substituted, not with
   sums of this page's own, so "stock" here equals the workbench's numbers.
4. **How it is counted.** The game-data / model-choice table above, with the switch for M3.

States: loading; channel not baked (switch disabled, as on other pages); no blueprint for this item; no modifiers
in this bake (Phase 1, or raw records missing: sliders hidden, an alert says why); real choice slot needs a pick.

URL state (defaults left out; channel always written, as on the map page):

- Item mode: `channel`, `bp` (blueprint record short name), `q` (one number, or `slot:q` pairs; the slot key is
  the node's `slot` name, which does not change with the string table), `pick` (real choices), `m3` (model
  switch), `f` (filters).
- Build mode: `mode=build` plus `ship` (ship id = stock build) or `b` (encoded `BuildV1`, codec owned by
  loadout-workbench), the same two keys every build-reading page uses. Per-row quality is stored in the build as
  `x.craft = {q: {<slot key>: 0..1000}, all?: n}`, so the link survives a trip through the workbench; no `bq` key.
- localStorage (via `src/shared/persist.ts`), key `lab:crafting:v1`: last channel, filters, model switches. A
  URL wins over storage.

## Bakers and files

- `scripts/build_crafting.py [--channel ptu]` to `public/crafting.json`, `public/crafting-ptu.json`,
  `public/crafting-channels.json`. Inputs: `game-blueprints`, `game-commodities`, `game-mining-spawns`,
  `game-ship-components`, `game-weapons`, `game-wikelo-trades`; raw records through
  `scripts/records.py` only until the extractor's phases 1 to 3 are published (`--no-records` bakes without
  modifiers and fabricators). The raw-record reader writes the same intermediate shape the dataset will have
  (`modifiers[]` with `kind` and `rangesNull`, `properties[]`, `fabricators[].queues[]` and `carriedBy[]`,
  `starter`, item-node `resource`), so the switch to the dataset is a change of input, not of the bake.
- Output shape (short keys, like the other bakes): `build`, `recordsBuild?`, `props{}`, `fabs[]`,
  `mats{name: {n, ore?, raw?, q?}}`, `bps[]{id, n, cat, cls, t, slots[]{l, opts[], mods[]}, base{}, src}`,
  `pools{}`, `missions[]` (reward rows deduplicated by pool: 8,000+ `rewardedBy` rows must not be copied per
  blueprint). No `ships[]`: Build mode loads `public/loadout*.json` (ships, slots, item catalogue; baker owned by
  loadout-workbench) and `ttk*.json` for guns. `bps[].cls` is the product's item record id in lowercase (the
  `produces` value); the join to a build slot is `slot.item.toLowerCase() == cls`, the same join verified above.
  `base{}` stays for item mode, so phases 1 and 2 need nothing from the workbench.
- Size budget: under 1.5 MB minified per channel (source dataset is 6.2 MB); the baker prints the size and fails
  above the budget.
- The baker asserts: every `resource` resolves in commodities; every ore key exists in `map*.json` of the same
  channel; datasets share one `_build`.
- `package.json`: `bake:crafting`, `bake:crafting:ptu`. `vite.config.ts`: `crafting` input. `src/ui/pages.ts`
  entry: id, label and home group as in the page registry of [unified-lab](unified-lab.md).
  `src/shared/channels.ts`: add `"crafting"` to `ChannelBase`.
- `.github/workflows/data-sync.yml`: add the crafting bake once it needs no raw records (after the extractor
  publishes its phases 1 to 3).

## Reuse

- `src/ui/` shell and primitives: `PageShell`, `DataTable`, `FilterBar`, `Combobox`, `Slider`, `StatKPITile`,
  `Sheet`, `Alert`, `Tag`, `SegmentedControl`.
- `src/shared/channels.ts` (`useChannels`), `src/shared/persist.ts`, `src/shared/format.ts`.
- `src/map/state.ts` URL contract (`tab=mining&ore=`) and `src/map/mining.ts` `rankOre` (top places inline).
- `scripts/records.py` (build-stamped raw records), and the baker conventions of `scripts/build_map.py`.
- `src/build/` (`BuildV1`, codec, `resolve`, stat functions) and `public/loadout*.json` from loadout-workbench,
  for Build mode. This baker reads no ship loadouts.
- State / model split as on TTK: `src/craftmodel.ts` (pure), `src/crafting/state.ts`, `src/crafting/*.tsx`.

## Tests

Node tests in `tests/`, added to `npm test`:

- `craft.test.ts` (model): interpolation at range ends and middle; two-range 500 / 501 gap; `q` below a range that
  starts at 500; `rangesNull` = no change; multiply vs average switch; integer additive bands (the step, no
  rounding; a band edge at 249 / 250); the create queue's whitelist decides the machine list; totals with nested
  choices; time on a fabricator with and without a matching modifier; mission chance.
- `craft_state.test.ts`: URL round trip, defaults left out, bad values dropped, `minQuality` clamp.
- `craft_data.test.ts` (against the baked files, both channels): every material resolves; every `ore` exists in
  the same channel's map file; known record spot checks (shield `BP_CRAFT_SHLD_BEHR_S03_5CA_SCItem`: 780 s,
  1.2 SCU Iron, 1.9 SCU Corundum, 170 Glacosite; shield HP x1.0 at 500 on both shield slots).
- Baker: a `--check` run that fails on build mismatch and on the size budget.

## Phases

1. **BOM (datasets only, CI-bakeable).** Finder, cost tree, craft time, totals, mining links, mission sources,
   LIVE + PTU. No quality sliders. Smallest shippable page.
2. **Quality and fabricators (item mode).** Modifiers, property names, fabricators with their carriers, starter
   set and scenario-progress sources from raw records (hand-baked) or from the dataset if the extractor's
   phases 1 to 3 are published first; sliders, stock vs crafted stats, "How it is counted".
3. **Build mode.** Needs loadout-workbench phase 1 (stock builds: `build_loadout.py`, `src/build/`) and, for
   swapped builds, its phase 2. Resolved build rows, summed materials and time, ship-stat delta.
4. **Follow-ups.** Kit mode (an on-foot kit from `?k=`, quality in `x.craft`, base stats from `kit*.json`;
   needs fps-kit-lab phase 1). Material-quality odds per location (`locationOverrides`), Wikelo sources, "open in TTK with
   crafted stats", dismantle returns once the rule is known.

## Open questions

Answered by the extractor spec and removed from this list: rounding of the integer-additive ranges (none: equal
ends), whether blueprints drop as loot (no loot, shop or reputation record references one), what
`tiers[].research` holds (nothing), and which ship carries which fabricator (the `hardpoint_fabricator` port).

- How does the game combine two slots that modify the same property (M3)? Needs an in-game test: craft one
  item with known slot qualities and read the stat.
- What is the "quality" of a slot fed with mixed-quality material, and does amount weigh it? (M4)
- Does `gpp_weapon_damage` scale every damage type, and does `gpp_health_maxhealth` scale the item's health or
  something else? (M5 is a Lab guess per property.)
- What happens in the 500 to 501 gap, below a range that starts at 500, and on the 490 modifiers with
  `rangesNull`? (M2; a craft at 500 and at 501.) Do the pip steps change exactly at the band edges?
- Are shop-bought ("stock") items equal to a craft at quality 500, or unmodified? (M6)
- How do `craftTimeSeconds`, `baseCraftingTime` and a matching `timeMultiplier` combine? (M7; one job on a
  Carrack machine against a station one.)
- 854 of 1,704 PTU blueprints (872 of 1,634 on LIVE) have no source in any record: not a mission, not scenario
  progress, not the starter set, not even an unreferenced pool. Where do they come from? Open in the extractor
  spec too (candidates nobody has checked: armour colour variants unlocked with their base piece, entitlements,
  server-side grants).
- Is a fabricator's create whitelist really the only limit? No size or output limit per machine was found, and
  where the two station machines stand is not in the records.
- Show the three 9.0 damage-mitigation values as recorded, or flag them as a probable typo of 0.9?
- Meaning of `ResultCompositionInclusion` (`Exclude` on 68 PTU blueprints), `QuantityMultiplier` 1.15,
  `refiningQualityUnitMultiplier` 2.0. Not established by the extractor spec either.
- (Settled in this review.) Build mode source of truth is the workbench's `BuildV1` + `loadout*.json`; this baker
  reads no ship loadouts.
- Should the page default to PTU while 5.0 is in testing, unlike the other pages (default LIVE)?
