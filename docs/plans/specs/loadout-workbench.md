---
title: Loadout workbench
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Loadout workbench

Pick a ship, swap what sits on each hardpoint, see what the ship becomes. Also the home of the shared **build**
object (ship + per-hardpoint items + power allocation) and its URL form, which the time-to-kill page and the
stealth-detection, crafting-bom and ship-ranking specs read.

Checked against sc-gamedata LIVE 4.10.201.48085 (`data/`) and PTU 5.0.203.55743 (`data-ptu/`) on 2026-12-13.

## Goal

One page (`loadout.html`) where a build is edited per hardpoint and every derived number updates at once, for LIVE
and PTU, with a link that reproduces the build exactly. The build module is a library first and a page second: other
pages import it and never re-invent ship + items + power.

## Users and jobs

- Pilot fitting a ship: "what do I gain or lose if I swap these shields / this power plant / these guns?"
- Org theorycrafter: compare two fits of one ship, or two ships, side by side; share the link in Discord.
- Stealth / hauler / racer: tune one axis (signature, quantum, speed) and see what it costs in the others.
- Other Lab pages: take a build from the URL, hand it to their own model (TTK first).

## Scope

In:
- Ship picker, hardpoint list, item picker per hardpoint for guns, missiles, shields, power plants, coolers,
  quantum drives, radars.
- Derived stats: burst and sustained DPS, missile damage, shield / armour / hull health, speeds, power budget with a
  pip (segment) allocation, coolant supply, EM / IR / cross-section, quantum speed, spool, cooldown and fuel use.
- Presets: stock, and best-in-class per stat limited to an item pool (crafted / loot / stock-on-a-ship / store).
- Share link, saved builds in localStorage, 1v1 compare (two builds, delta column).
- `src/build/`: schema, codec, resolver, stat functions; TTK reads it.

Out (phase 1):
- 3D hull view. MCsim (`~/git/sc-lab/mcsim`) has baked ship geometry; a later phase can reuse it through
  `src/ship3d/` (phase M5 of [merge-mcsim](merge-mcsim.md)).
- Armour, thrusters, flight controller, fuel tanks, life support, jump drive, countermeasure swaps (shown, locked).
  Armour and flight controller are per-ship records; the rest change nothing we can compute yet.
- Mounts and turret swaps (gimbal to fixed, bigger gun on a fixed mount), sub-items, paints, ground vehicles.
- Time to overheat, misfires, wear, atmospheric flight, fuel burn.
- Material cost and a shopping list: [crafting-bom](crafting-bom.md) owns them and takes the build from here.
  Prices (aUEC) are in no spec; the store pool below only says "sold somewhere".

## Data

All from parsed datasets, so CI can bake from a published dump, with one exception: `uex-item-prices.json` (the
store pool) is a fetched snapshot the dumps do not carry. Item counts below leave out `isTemplate` records (raw
list lengths are 89 power plants, 84 coolers, 73 shields, 63 drives, 79 radars, 244 / 248 weapons). Verified fields:

| Need | File and fields | Note |
|---|---|---|
| Ship identity, size, role | `game-ships.json` `vehicles[]`: `recordName`, `id`, `name`, `size`, `role`, `crewSize`, `movementClass` | 1104 LIVE / 1110 PTU; Lab's `ship_plan` (build_fire.py) keeps 275 |
| Stock loadout per category | `vehicles[].loadout.{powerPlants,coolers,shields,radars,quantumDrives,weapons,missiles,lifeSupport,...}[]`: `item`, `name`, `size`, `count`, `ports[] {name, flags}` | identical entries are collapsed with `count` |
| Editable or locked | `ports[].flags` (`editable`, `$editable`, `uneditable`, ...) | absent on 89 gun, 84 missile, 17 radar ports (LIVE): treated as locked, flagged "unknown" |
| Gun station | `loadout.weapons[].stations[] {port, control, turret, controllableTags}`, `mount`, `loadout.seats[]` | `control` is a rule of thumb (dataset `_assumptions`) |
| Missile rack | `loadout.missiles[].rack`; rack ports in `public/ordnance*.json` (from `game-ordnance.json` `racks[].ports[] {minSize, maxSize, types}`) | already baked as `TtkShip.fits` |
| Hull / armour | `hull.health`, `hull.vitalHealthMin`, `armor.{health,deflection,damageMultiplier,poolResistances,signals}` | `hull.health` is an XML inference |
| Shields | `game-ship-components.json` `shields[]`: `stats.MaxShieldHealth`, `MaxShieldRegen`, `DamagedRegenDelay`, `DownedRegenDelay`, `detail.resistance/absorption`; ship `shieldEmitter.faceType` | 67 items both channels; PTU regen about 1.25x |
| Power plants | `powerPlants[]`: `stats.powerOutput` (segments), `em`, `size`, `grade` | 84 |
| Coolers | `coolers[]`: `stats.coolantOutput`, `power`, `powerMin`, `powerBands[]`, `em`, `ir` | 77 |
| Quantum drives | `quantumDrives[]`: `stats.driveSpeed`, `stageOneAccelRate`, `stageTwoAccelRate`, `spoolUpTime`, `cooldownTime`, `quantumFuelRequirement`, `power`, `em` | 58; tank size = `totals.quantumFuel` |
| Radars | `radars[]`: `detail.signatureDetectionByType.{ir,em,cs,db,rs}.{sensitivity,piercing}`, `power`, `em` | 65; slot order is inference (ordnance-sensors doc) |
| Power per consumer | coolers, shields, quantum drives, life support, radars (70 of 79), weapons: `power` (segments; standard units on guns and quantum drives), `powerMin`, `powerBands[] {band, start, modifier, registered}`, `powerPriority`, `states[]` | power plants have no `power` / `powerMin`; `powerBands` absent on power plants and guns |
| Power pools | ship `powerPools.WeaponGun` (2, 4, 6, 8, 10 or 20; absent on 7 LIVE vehicles), `dynamicPowerPools`; `game-fire.json` `network.defaultPowerDistribution`, `maxPowerToCoolantRatio` | defaults 0.5 LIVE, 0.2 PTU |
| Guns | `game-weapons.json` `shipWeapons[]`: `dps`, `sustainedDps`, `burst`, `capacitor`, `power`, `fireRate`, `ammo.damage`, `size`, `em` | already in `public/ttk*.json` `guns[]` |
| Missiles | `game-weapons.json` `missiles[]`; `public/ordnance*.json` | already in `ttk*.json` `missiles[]` |
| Flight | ship `flight`: `scmSpeed`, `maxSpeed`, `boostSpeedForward/Backward`, `pitch/yaw/roll`, `positive/negativeLinearTimeToFullSpeed`, `boost.*`, `boostCapacitor` | controller is not swappable; 35 spaceships have no `flight`. `boost.*` multipliers and time to full speed are new-model fields, see gap 8 |
| Thrust | `totals.thrustMain/Retro/Maneuver` | newtons by inference; no mass to divide by |
| Signatures | item `em`, `ir`; ship `crossSection {x,y,z}`; `armor.signals.{signalElectromagnetic,signalInfrared,signalCrossSection}`; `totals.byStateEstimate.Online.{em,ir,powerDraw}` | Gladius: item sum EM 34,329 (guns included) vs `byStateEstimate` 37,929. The 3,600 left over matches thruster records with EM (600 / 1,200 each), which the loadout lists as counts only: stealth-detection gap 4 |
| Item pool: crafted | `game-item-obtain.json` `items{}.blueprints[]` | 325 of 351 swappable components have one; the row links to `crafting.html?bp=<blueprint>` (crafting-bom owns cost and quality) |
| Item pool: loot | `items{}.loot`, `wornBy`, `contractAwards`, `wikelo` | 52 of 351 components have loot rows |
| Item pool: stock | `game-ship-components.json` `*.stockOn[]` | |
| Item pool: store | `uex-item-prices.json` `prices[] {item_uuid, price_buy, terminal_name}`, joined on component `id` | community snapshot, LIVE only, not in the published dumps; covers 41/84 power plants, 52/77 coolers, 41/67 shields, 44/58 drives, 6/65 radars, 113/237 weapons |

Data gaps (asks for the extractor):

1. **Port size and type limits on ships.** `ports[]` holds `name` and `flags` only. No `minSize` / `maxSize` /
   accepted `types` for vehicle hardpoints or for mount and turret sub-ports (the ordnance dataset has them for
   missile racks only). Ask: `ports[] {minSize, maxSize, types[] {type, subTypes}}` on every loadout entry.
   Until then: same category, same size as the stock item (a model choice, shown on the page).
2. **Full port path and empty ports.** A gun's `stations[].port` + `ports[].name` is not unique (1,745 repeats on
   499 LIVE vehicles: multi-gun turrets); missile port names repeat per rack (6,273 repeats) and the rack's own
   vehicle port is not published; ports with nothing fitted are not listed at all. Ask: one stable path per port
   (`hardpoint_gun_nose/hardpoint_class_2`) and empty editable ports. Until then the baker numbers slots itself.
3. **Flight controller power.** `FlightController` items (2 to 10 segments per the resource-network doc) are in no
   `game-ship-components` category and `flight` carries no power fields. Ask: `flight.power`, `powerMin`,
   `powerBands`. Without it the thruster pool cannot be costed.
4. **Ship mass.** Lives in the vehicle XML, not published. Ask: `mass` on `vehicles[]` (for display). It does not
   unlock an acceleration figure: thrust over mass is not the in-game acceleration (review 2026-12-13, finding
   of [maneuver-trainer](maneuver-trainer.md)), so this page shows none from thrust, with or without mass.
5. **Heat-to-IR per item** (`EntityTemperature.signatureParams`: `minimumTemperatureForIR`, `temperatureToIR`),
   **cross-section globals** (`globalCSFactor`), **weapon and thruster signature spikes**: not in a dataset. IR today
   is coolers only.
6. **Store inventory.** `game-shops.json` holds sell-back rules only (`selling`, `buying`, `commodities`); shop
   stock is server side. Store pool rests on UEX, which has no PTU snapshot and is not in the dumps CI bakes from.
7. **Engineering buff** (`weaponCapacitorBuff`): build_ttk.py reads it; present on 0 vehicles on both channels.
8. **Flight-model blocks** (added in review 2026-12-13). The dataset's `flight.boost` carries the raw
   `afterburnerNew` block and time to full speed comes from `speedProfile`, both new-model, while the global
   `enableNewModel` flag is false on LIVE and PTU; the legacy `afterburner` block (the likely live one) differs on
   all 277 controllers that have both and is not published. Dependency: sc-gamedata extractor spec
   `flight-model-blocks` (`~/git/sc-gamedata/docs/plans/specs/flight-model-blocks.md`, being drafted). When it
   lands, `build_loadout.py` copies both blocks, the limiter types and the flag into `ships[].flight`; the
   ranking and the maneuver trainer read them from `loadout*.json`.

## Model

Game data, copied: every item stat above, pool sizes, stock loadout, flight speeds, cross section.

Model choices, each marked on the page with the same "game data / model" tags TTK uses:

- **Fit rule.** Same category and size as stock until gap 1 closes. Ports flagged `uneditable` are locked.
- **DPS.** Burst = Σ gun `dps`; sustained = Σ `sustainedDps`; guns run through `weaponPower` / `onShip`
  (`src/ttkmodel.ts`, community rule: `share = min(1, pips / draw)`) with the weapon pips of the allocation, not
  always the full pool as TTK assumes today. Missiles: Σ damage, listed apart, never folded into DPS.
- **Shields.** Pool = Σ `MaxShieldHealth`; regen = Σ `MaxShieldRegen` × band modifier (below). Faces from
  `shieldEmitter.faceType`. The 2-generators-regen rule stays a TTK option, not applied here.
- **Power.** Supply = Σ `powerOutput`. Each consumer asks for `power` segments; assigned segments pick a band:
  the highest registered `powerBands[].start` at or under the assignment, its `modifier` (0.7 / 0.85 / 1.0) scaling
  the item's output (shield regen, coolant, life support). Under `powerMin × power` the item is off. That bands
  work this way, and what the modifier multiplies, is inference in the dataset docs; the page says so.
- **Pip allocation.** State = segments per category: weapons, thrusters, shields, quantum, radar, life support,
  coolers. Default = every consumer at its full request when supply allows; else fill by `powerPriority`, then the
  pool defaults. The fill order when supply is short is not in the records: a model choice with a visible switch.
  Guns and quantum drives ask in standard units, not segments; the scale between the two is unknown (open question),
  so weapons are budgeted through `powerPools.WeaponGun` pips and the drive as `ceil(power)` segments.
- **Cooling.** Supply = Σ `coolantOutput` × band modifier. Demand is not in the records (every consumer is
  authored 0 with a dynamic override). Phase 1 shows supply, and "cooling %" as supply relative to the stock
  loadout at the same assigned power; no absolute overheat claim.
- **Signatures.** EM = Σ item `em` of powered items × `armor.signals.signalElectromagnetic`; IR = Σ item `ir`
  × `signalInfrared`; CS = `crossSection` per axis × `signalCrossSection`. That the game sums items and multiplies
  by armour is inference. Scaling EM with assigned power is offered as an option, off by default. One function,
  `signature(resolved, opts)` in `src/build/stats.ts`, with the same defaults on both pages: this page shows the
  three totals, [stealth-detection](stealth-detection.md) calls the same function for its per-item audit and owns
  everything after it (master mode, radar, effective signal, range). No detection range here.
- **Speeds.** SCM, NAV, boost forward / backward speeds and rotation rates copied. No acceleration figure: not
  from thrust and mass (gap 4), not as `speed / time`. "Time to full speed" is shown per axis only as the
  dataset field, tagged "new-model field, not in-game acceleration". Boosted rates and the `boost.*`
  multipliers are tagged "dataset block not confirmed live" until gap 8 closes; the boost tank fields are the
  same in both blocks and shown plain. Thruster pips do not change any number until their effect is known.
- **Quantum.** Speed, spool, cooldown copied. Trip time for a typed distance d: `d/v + v/a` when `d > v²/a`,
  else `2·√(d/a)`, a = `stageTwoAccelRate` (the dataset doc's estimate). Range = tank ÷ `quantumFuelRequirement`,
  shown as a relative figure between drives until the distance unit is settled.

## The build object

```ts
// src/build/schema.ts
export interface BuildV1 {
  v: 1;
  ch: string;                       // "live" | "ptu": the channel the ids were picked in
  ship: string;                     // ship record id as in ttk.json ships[].id, e.g. "AEGS_Gladius"
  slots?: Record<string, string | null>; // slot key -> item record id; ONLY slots that differ from stock; null = emptied
  power?: Partial<Record<PowerCat, number>>; // assigned segments; absent category = model default
  off?: string[];                   // slot keys switched off
  name?: string;                    // label, max 40 chars
}
export type PowerCat = "wpn" | "thr" | "shd" | "qd" | "rad" | "ls" | "cool";
```

- **Ids, not names.** Ship and item ids are record short names (`ttk.json` already uses them as `id`). TTK builds
  store display names and repair renames by id (`shipNameIn`, `gunIn2`); ids remove that step.
- **Slots cover every category that draws power or emits**, swappable or not (life support, quantum
  enforcement and locked ports included, marked `locked`), because the stealth audit lists them all.
- **Slot keys** come from the baker: `<category>:<port name>` for components (port names are unique per ship on
  both channels: 0 repeats in 7,680 ports), `gun:<station port>#<n>` and `msl:<rack>#<n>` in loadout order until
  gap 2 gives real paths. Keys are baked into `loadout*.json`, so a link never depends on client-side ordering.
- **Diff against stock.** A stock build is `{v:1, ch:"live", ship:"AEGS_Gladius"}`. An id the channel lacks falls
  back to stock for that slot and the page lists what was dropped (as `missingGuns` does in TTK).
- **URL.** `?b=<base64url(JSON)>`, same codec as TTK's `?s=` (`b64u` / `readShare` in `src/ttk/persist.ts`, moved
  to `src/shared/`). More than one build = the `b` parameter repeated, in order (`?b=<A>&b=<B>`): two on this page
  and on stealth (compare), up to 8 on TTK. No `b2`. `?ship=<id>[&channel=ptu]` stays valid on every page as the
  short form of one stock build (`channel` is left out for LIVE, as TTK and fire do today; ordnance always writes it). A stock link
  is about 60 characters, a fully swapped fighter under 600.
- **Unknown fields are kept** on decode and re-encode. Page-specific data rides in the build under `x.<page id>`
  and nowhere else, so a link opened on another page loses nothing and no version bump is needed. Reserved:
  `x.stealth` (master mode, per-slot power band, keyed by slot key) and `x.craft` (per-slot material quality,
  keyed by slot key). `v` bumps only on a breaking change.

Contract for the pages that read a build (stealth-detection, crafting-bom, ship-ranking-and-patch-diff, TTK):

- They import `src/build/` (`decode`, `encode`, `resolve(channelData, build)`, the stat functions) and never parse
  `b` or re-derive stock loadouts themselves.
- `resolve` returns one row per slot: `{key, cat, port, size, item (record id), stock, locked, on, count}`. Slot
  keys and item ids are the only join keys between pages; display names are never stored.
- Ships, slots and the item catalogue (every stat a page needs per item: `em`, `ir`, `power`, `powerMin`,
  `bands`, `health`, category stats) come from `loadout*.json` only. Another baker may add its own rules (radar
  detection, blueprints) keyed by the same ship and item ids, but does not re-bake ships, slots or item stats.
- A ship's stock row in the ranking is `resolve` of `{v:1, ch, ship}` through the same stat functions, so the
  ranking, the workbench and TTK cannot disagree on a stock number.

Convergence with TTK (today: `?s=` = base64url JSON of `Saved`, `builds: Build[]` with
`{ch, stock, rows[{gun, count, who, seat, at, mult, by, lock}], salvo, n, gunners, pilot}`, max 8, localStorage
`mcsim:ttk:v2`):

1. `toTtkBuild(DS, b: BuildV1): Build` in `src/build/ttk.ts`: resolve the build's guns per station, then the same
   grouping as `stockRows` (pilot / gunner seats / auto). `BuildV1.ch` maps to `Build.ch` (same values), the ship
   id to `Build.stock` (display name, through `ships[].id`), gun ids to `Row.gun` names. TTK accepts `?b=`
   (repeatable, up to `MAXB` = 8) beside `?s=`; when both are present `?s=` supplies the model settings and `b`
   the builds.
2. TTK `Build` gains optional `ref?: BuildV1`; crew fields (`n`, `gunners`, `pilot`, `salvo`, `mult`) stay TTK's
   own, they are fight settings, not loadout. `?s=` links keep working unchanged, forever.
3. Later: the TTK target can be a build too (swapped shields change `TtkShip.shield`): `applyBuild(ship, b)`.

## UI

`loadout.html`, `src/loadout/`. `PageShell` with the channel switch; left: ship `Combobox`, preset row, hardpoint
list grouped by category (`Card` per group, one row per slot: stock badge, size, item `Select` opening a `Sheet`
with a sortable `DataTable` of candidates and pool `FilterBar`). Right: `StatKPITile` grid in sections (Offence,
Defence, Power and cooling, Signature, Flight, Quantum), each tile with its delta against stock and a game-data /
model tag. Power section: one row of segment pips per category (`Slider` or click-to-set), supply bar, unpowered
items greyed. Compare mode adds a second build column and a delta column. "Open in TTK" and "Copy link"
(`ActionButton`).

States: loading; ship without `flight` or loadout (stat sections show "not in the game data"); locked slot
(tooltip with the flag); item missing on this channel (`Alert` listing fallbacks); power deficit (`Alert`, items
off in priority order); empty candidate list.

URL state: `b` (once, or twice in compare mode), `ship`, `channel`. localStorage `lab:loadout:v1` (new pages use
the `lab:` prefix; existing keys `mcsim:*`, `starorg:map:v1`, `snares.*` are not renamed): last build, saved
builds (max 20), table sort, pool filter. A share link wins over saved state and is applied once, as on TTK.

## Bakers and files

- `scripts/build_loadout.py` (+ `--channel ptu`), reads `game-ships.json`, `game-ship-components.json`,
  `game-item-obtain.json`, `game-fire.json` (`network`), `uex-item-prices.json` (LIVE), and reuses `ship_plan`,
  `gun_plan`, `load`, `stem` from `build_fire.py` so ship and gun ids match `ttk.json`. When the UEX file is
  missing (CI: the dumps carry none) it keeps the store pool already baked, as `build_map.py` does for
  `map-uex.json`.
- Output `public/loadout.json`, `public/loadout-ptu.json`, `public/loadout-channels.json`:
  `{channel, build, network, items: {<category>: [...]}, ships: [{id, career, mfr, movementClass, slots: [{key, cat, port, size, stock, count, locked, flagsKnown}], pools, flight, signature: {cs, mult, unattributed}, totals}]}`.
  `totals` keeps `cargoScu`, `quantumFuel`, `fuel`, `powerOutput` and thrust; `signature.unattributed` is
  `byStateEstimate.Online` minus the listed items (thruster EM, stealth-detection gap 4). This is the only
  per-ship and per-item stats bake: the stealth, crafting and ranking pages read it instead of baking their own
  copies (it replaces the `shipstats*.json` an earlier draft of the ranking spec planned).
  Guns and missiles are not duplicated: the page also loads `ttk*.json`. The baker refuses to write when its
  `_build` differs from `ttk*.json`'s. Note: the committed `ttk-ptu.json` is 5.0.204.35660 (baked by CI from the
  dumps) while local `data-ptu` was 5.0.203.55743 on the check date, so a local PTU bake needs a fresh extract.
- `package.json`: `bake:loadout`, `bake:loadout:ptu`; `.github/workflows/data-sync.yml` runs them after `bake:ttk`.
- `vite.config.ts` input `loadout`, `src/ui/pages.ts` entry (id, label and home group as in the page registry of
  [unified-lab](unified-lab.md)), `ChannelBase` gains `"loadout"`.

## Reuse

- `src/ttkmodel.ts`: `weaponPower`, `onShip`, `gunOnShip`, `cycleOf`, `dmgTotal`, types `TtkGun` / `TtkShip`.
- `src/ttk/state.ts`: `stockRows`, `shipNameIn`, `gunIn2`, `optionsFor`; `src/ttk/persist.ts` codec (to be shared).
- `src/shared/{channels,persist,format}.ts`; `src/ui/*` primitives; `scripts/build_fire.py` planners.
- `docs/research/ttk-how-its-counted.md` as the pattern for the page's claim-by-claim "how it's counted" note.

## Tests

Node checks in `tests/`, same style as `ttk_state.test.ts`:

- `build_codec.test.ts`: encode / decode round trip; unknown keys survive; garbage and oversize input give null;
  stock build encodes to ship + channel only.
- `build_resolve.test.ts`: stock resolve equals the ship's baked slots; an item absent on PTU falls back and is
  reported; a wrong-size or locked-slot override is rejected.
- `build_ttk.test.ts`: `toTtkBuild(stock build)` deep-equals `stockRows` output for every ship on both channels.
- `loadout_stats.test.ts`: stock Gladius reproduces `totals` (shield 6,336, regen 1,204, power 16, armour 3,300);
  band lookup on AllStop (1 → 0.7, 2 → 0.85, 3 → 1.0, 0 → off); EM / IR against `byStateEstimate` with the
  known residual pinned; quantum trip-time branches.
- `loadout_data.test.ts`: every slot key unique per ship; every stock id resolves; both channel files share a
  build with `ttk*.json`.

## Phases

1. **Build module + stock viewer.** Baker, `src/build/` (schema, codec, resolver, stat functions including
   `signature`), page showing a ship's stock slots and stock stats, share link, `?b=` accepted by TTK through
   `toTtkBuild`. Smallest shippable: no swaps. This phase is what stealth-detection (all phases), crafting-bom
   (phase 3) and the ranking (phase 2) wait for, so the baker's output shape and the slot keys are frozen here.
2. **Component swaps.** Shields, power plants, coolers, quantum drives, radars; stat deltas; pool filter.
3. **Guns and missiles.** Per-slot swaps using `ttk*.json` and rack fits; "Open in TTK".
4. **Power allocation.** Pips, bands, deficit handling, weapon pips feeding `weaponPower`.
5. **Presets and compare.** Best-in-class per stat and pool; a second `b` side by side.
6. **After the extractor asks land.** Real port limits and paths (bump slot keys with a migration table),
   flight-controller power, both boost blocks from gap 8 (no acceleration figure, see Speeds), heat IR. 3D hull view from MCsim geometry
   (`src/ship3d/` and `ship.json` `turrets[]`, see [merge-mcsim](merge-mcsim.md); only ships with a bake show it).

## Open questions

- Scale between power segments and the standard units guns and quantum drives ask in.
- How segments are divided when supply is short, and what a band `modifier` multiplies per item type.
- Coolant demand formula: can "cooling %" ever be absolute?
- Do EM and IR scale with assigned power (the default must be the same here and on the stealth page); is the
  thruster EM that explains the Gladius' extra 3,600 always on or only under thrust.
- Distance unit of `quantumFuelRequirement`; which accel stage applies when; `thrustCapacity` vs `thrustCapacityNew`.
- What thruster and radar pips change in game (no field read here moves with them).
- Slot keys before gap 2 closes: are baker ordinals stable enough across game builds, or should links carry the
  stock item id per slot as a check?
- TTK's own share link: keep `?s=` (settings + name-based builds) for good and only add `b`, or move its builds
  to repeated `b` and leave `?s=` for settings? Old `?s=` links keep working either way.
- Store pool on PTU (no UEX snapshot): hide the filter, or reuse LIVE prices with a warning?
- Ships filtered out by `ship_plan` (AI, wrecks, ground vehicles): keep them out of the workbench too?
