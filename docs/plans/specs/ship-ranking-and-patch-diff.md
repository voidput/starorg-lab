---
title: Ship ranking and patch diff
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Ship ranking and patch diff

Two data views over numbers Lab already bakes or can bake cheaply. (A) **Ship ranking**: every ship's stock build in one sortable table. (B) **Patch diff**: what changed per ship, weapon and component between game builds.

Checked against LIVE `4.10.201.48085` and PTU `5.0.203.55743` in `~/git/sc-gamedata/{data,data-ptu}`, the dumps checkout at tag `5.0.204.2578`, and Lab `public/ttk.json` (LIVE `4.10.201.48085`, 275 ships, 178 guns).

## Goal

- A: answer "which ship has the most X" without opening 275 TTK targets one by one, and jump from a row into the tools that explain the number.
- B: answer "what did this build change, and is it a buff or a nerf" per ship / weapon / component, for LIVE history, PTU history and current LIVE vs current PTU, from our own dumps.

## Users and jobs

- Pilot choosing a ship: sort by sustained DPS, shield HP, SCM speed, filter to size and role, open the winner in TTK.
- Org theorycrafter on patch day: open the newest build, read buffs and nerfs by category, follow a changed ship into TTK on the right channel.
- PTU tester: see everything that differs from LIVE right now in one list.

## Scope

In:
- `ranking.html`: one row per Lab ship (same 275-ship set as TTK, `ship_plan` in `scripts/build_fire.py`), stock loadout only, LIVE and PTU. A row is the ship's stock build in the shared build object of [loadout-workbench](loadout-workbench.md) (`{v:1, ch, ship}`), so every row can open in any build-reading page.
- `patches.html`: build list, per-build change list (added / removed / changed, per-stat before, after, delta, percent, direction), LIVE vs PTU view.
- Bakers, CI steps and tests for both.

Out:
- Custom loadouts in the ranking (that is the TTK builds section and the workbench).
- A composite "tier" or overall score. Columns only; the reader picks the sort.
- Every raw field of every record in the diff (measured below: tens of MB per build pair, mostly loadout index noise). Tracked stats only.
- FPS weapons, armour sets, missions, loot in the diff. Lab is a ship site; the extractor's `notes/<build>.md` covers those.
- Ship prices until the data gap below is closed.
- Competitor data, text or layout. Nothing is taken from any other site.

## Data

### A. Ranking: verified fields

Already baked in `public/ttk(-ptu).json` (`scripts/build_ttk.py`):

| Column | Source in `ttk.json` | Origin in sc-gamedata |
|---|---|---|
| Name, size, role, crew | `ships[].{name,size,role,crew}` | `game-ships.json` `vehicles[].{name,size,role,crewSize}` |
| Shield HP, regen | `ships[].shield.{hp,regen,faces,gens}` | `totals.shieldHealth`, `totals.shieldRegen`, `shieldEmitter.faceType` |
| Armour HP, deflection, multipliers | `ships[].armor.{hp,deflection,mult,pool}` | `armor.{health,deflection,damageMultiplier,poolResistances}` |
| Hull HP | `ships[].hull` | `hull.health` (vehicle XML; 1096 of 1104 vehicles) |
| Stock guns | `ships[].guns[]`, `ships[].stations[]` | `loadout` + gun stations |
| Gun burst / sustained DPS | `guns[].{dmg,rate,dps,sustained}` | `game-weapons.json` `shipWeapons[].{dps,sustainedDps,modes,ammo}` |
| Missiles carried | `ships[].missiles[]` | `loadout.missiles` |

Not baked yet, present in `game-ships.json` `vehicles[]` (LIVE and PTU, all 275 Lab ships matched by record id). These are baked once, by `build_loadout.py` into `public/loadout*.json` (`ships[].flight`, `totals`, `career`, `mfr`, stock slots + item catalogue; owned by loadout-workbench), not by a baker of this spec:

| Column | Field | Coverage (Lab ships, LIVE) |
|---|---|---|
| SCM speed | `flight.scmSpeed` | 275 / 275 |
| Max (nav) speed | `flight.maxSpeed` | 275 / 275 |
| Boost speed | `flight.boostSpeedForward` (`boostSpeedBackward` too) | 275 / 275 |
| Pitch / yaw / roll, deg/s | `flight.{pitch,yaw,roll}` | 275 / 275 |
| Cargo, SCU | `totals.cargoScu` | 96 / 275 non-zero |
| Quantum fuel | `totals.quantumFuel` (sum of tank `stats.standardCargoUnits`) | 246 / 275 with a stock drive |
| Stock quantum drive | `loadout.quantumDrives[0].item` joined to `game-ship-components.json` `quantumDrives[].stats.{quantumFuelRequirement,driveSpeed,spoolUpTime,cooldownTime}` | 246 / 275 |
| Career, manufacturer | `career`, `manufacturerCode` | 275 / 275 |
| Hydrogen fuel, power output, thrust | `totals.{fuel,powerOutput,thrustMain,thrustManeuver}` | optional columns |

**Flight-data caveat (review 2026-12-13, from [maneuver-trainer](maneuver-trainer.md); checked in the raw Gladius controller record).** The dataset's `flight` mixes two flight models. `scmSpeed`, `maxSpeed`, `boostSpeedForward/Backward`, `pitch`, `yaw`, `roll` are top-level (legacy) fields and safe to rank. `flight.boost.*` carries the `afterburnerNew` block while the global `enableNewModel` flag is false on LIVE and PTU; the legacy `afterburner` block differs on all 277 controllers that have both (Gladius boosted roll: 200 from the dataset block, 240 from the legacy one). `positive/negativeLinearTimeToFullSpeed` come from `speedProfile`, a new-model block. Rules for this spec:
- Time to full speed is never ranked, never labelled acceleration and never turned into `speed / time`: that figure is not the in-game acceleration (off by 25 % to 3.6 x outside the forward axis in the one comparison we have, an advisory third-party reading). No acceleration column exists until our own measurements do (thrust over mass is no substitute, and no mass is published).
- Boosted rates and every multiplier from `flight.boost` (accel, angular, linear speed) are suspect: not shown as columns and not given a buff / nerf verdict in the diff until the extractor fix lands. Boost tank fields (`boostCapacitor.*`, `idleCost`, `thresholdRatio`, ramp times) are equal in both blocks and safe.
- Boosted side speed is in no record. If a column is wanted it is `(boostSpeedForward + boostSpeedBackward) / 2`, labelled a model choice (the trainer's envelope), never game data.
- Possible derived columns, all from safe fields and each labelled model: boost duration `boostCapacitor.max / idleCost` and refill time `max / regenPerSecond`; time for a 180° pitch or yaw turn `180 / rate` (ignores angular acceleration); boosted side speed as above. Held back until the fix: boosted pitch / yaw / roll, diagonal pitch + yaw (needs the limiter type, raw only).
- Dependency: sc-gamedata extractor spec `flight-model-blocks` (`~/git/sc-gamedata/docs/plans/specs/flight-model-blocks.md`, being drafted). Corrected values arrive through `loadout*.json`; this spec bakes no flight data of its own.

`totals.cargoScu` is an extractor estimate (grid interior volume / 1.953125 m3, see `docs/datasets/game-ship-components.md` in sc-gamedata), not a stated capacity. `vehicles[].mass` does not exist (0 of 1104).

### A. Data gaps (asks for the extractor)

1. **Ship price.** Not in the game files: shop stock and prices are server side (`docs/datacore/README.md`, "What the DataCore does not hold"). `data/uex-item-prices.json` holds item prices only (24,141 rows, LIVE only, no `data-ptu` copy, not published in the dumps). Ask: a `uex-vehicle-prices` fetch dataset (vehicle id or record name, terminal, `price_buy`, `date_modified`). Until then: no price column.
2. **Quantum range unit.** `quantumFuelRequirement` and tank `standardCargoUnits` have no stated unit; the extractor docs say so (starorg-codex labels it "per Gm", unsourced). Avenger Titan: 0.6 / 0.0098 = 61.2 of an unknown distance unit. Ask: the unit, with the record or test that proves it.
3. **Cargo.** A stated SCU capacity per grid instead of the volume estimate, if a record holds one.

### B. Patch diff: verified sources

- Dumps repo `voidput/sc-gamedata-dumps`: one tag per build, files at `data/game-*.json`, record identity `recordName`. Remote today: 12 build tags (`1.0.191.28374`, `4.10.197.2878`, `4.10.200.58746`, `4.10.201.48085`, `5.0.202.35026` ... `5.0.204.47090`) plus 25 revision tags `<build>-r<n>`.
- `build.json` per tag (`build`, `channel`, `patch`, `revision`, `files[]`): only from `4.10.201.48085` / `5.0.202.35026` on. The three older tags have none.
- Datasets the diff needs: `game-ships.json` (`vehicles`), `game-weapons.json` (`shipWeapons`, `missiles`), `game-ship-components.json` (`shields`, `powerPlants`, `coolers`, `quantumDrives`, `radars`, `armor`, `thrusters`). All three are in every tag from `4.10.197.2878`; `1.0.191.28374` has no `game-weapons.json`.
- `notes/<build>.json` exists for 5 tags but is prose-shaped (sections, lines, detail strings, variants collapsed, moves under 1 % hidden). Not a field-level source.
- The extractor's `sc-gamedata changes <a> <b> --json` already produces the right shape (`items[]`: category, record, name, previousName, size, change, statsChanged, buffs, nerfs; `stats[]`: stat, before, after, delta, percent, direction) from a stat table in `crates/sc-gamedata/src/changes.rs` (`CATEGORIES`, each stat tagged higher-is-better, lower-is-better or neutral). Its output is **not published** in the dumps.

Measured with the extractor on real pairs:

| Pair | Curated `changes --json` | Raw `diff --json --detail` (ships only) |
|---|---|---|
| `4.10.200.58746` -> `4.10.201.48085` (LIVE hotfix) | 5.9 KB (0.9 KB gz) | 31 MB |
| `4.10.197.2878` -> `4.10.200.58746` (LIVE patch) | 27.6 KB (2.5 KB gz) | not run |
| `5.0.203.55743` -> `5.0.204.2578` (PTU step) | 0.1 KB, nothing tracked moved | not run |
| `4.10.201.48085` -> `5.0.204.2578` (LIVE vs PTU, major) | 1.14 MB (69 KB gz); 838 items, 3,363 stat rows | 1.9 MB |

### B. Data gaps

4. **Published changes.** Ask: `changes/<build>.json` beside `notes/` in each tag, or at least the stat table as JSON (`changes-spec.json`: category, dataset, collection, stat, path, direction). A published tag cannot be amended without a data change (extractor README: same data is refused), so history can never get the file; Lab must compute past pairs itself either way.
5. **Channel of old tags.** No `build.json` on `1.0.191.28374`, `4.10.197.2878`, `4.10.200.58746`. Lab needs a small override map (all three are LIVE) until they age out.
6. **Build date.** No game release date in a tag. Only the tag's commit date (publish date) is known; shown as "published".

## Model

### A. Game data vs model choices

Game data (shown as is): shield HP, armour HP, hull HP, speeds (SCM, max, boost forward / backward), pitch / yaw / roll, crew, size, role, per-gun DPS fields. Not shown as game data: anything from `flight.boost` multipliers or time to full speed (flight-data caveat above).

Model choices (marked on the page, each with a help text):
- **Burst DPS** = sum over stock guns of `dmgTotal(gun.dmg) * count * rate / 60`. **Sustained DPS** = sum of `gun.sustained ?? gun.dps` times count. Same formulas as the TTK Ships table (`src/ttk/ShipsTable.tsx`), so the two pages agree. From phase 2 on both come from the stat functions in `src/build/` on the stock build at the default power allocation (which must reproduce these formulas; a test pins it), so the workbench's stock numbers are the ranking's numbers. Which guns count is a switch: pilot guns / all crewed stations (default) / including AI turrets, from `ships[].stations[].control`.
- **Total HP** = shield HP + armour HP + hull HP. A plain sum of game pools, labelled as a sum, not as damage needed.
- **Effective HP (physical / energy)** = raw damage a non-deflected hit stream of that type must fire to drop the hull, from `ttkmodel` (`fresh`, `hit`) with the TTK page defaults (`ST_DEFAULT`), regen off. It inherits every hypothesis of the TTK model (absorption share, armour pool rule, hull order); the help text links to "How it's counted". Reference hit size is an open question.
- **Cargo**: extractor estimate, flagged "est.".
- **Quantum range**: `totals.quantumFuel / quantumFuelRequirement`. Held back until gap 2 is answered.
- No agility index: three rate columns, no blend.

### B. Rules

- **Identity**: `recordName` stem. A rename is a change carrying `previousName`, never a remove plus an add.
- **Scope filter**: ships = Lab's `ship_plan` set of the newer build (so every changed ship links into TTK); guns and missiles = Lab's `gun_plan` / missile set; components = records with `isTemplate != true`.
- **Stat table** (`scripts/patch_stats.py`): ported from `changes.rs` `CATEGORIES` for `ships`, `shipWeapons`, `missiles`, `shields`, `powerPlants`, `coolers`, `quantumDrives`, `radars`, `armor`, `thrusters`. Lab additions for ships: `hull.health` (up), `armor.poolResistances.{physical,energy}` (down), `flight.boostSpeedBackward` (up). Flight-data caveat: any `flight.boost.*` multiplier and `…LinearTimeToFullSpeed` in the ported table is tagged neutral (`changed`, no verdict) and labelled "dataset field, not confirmed live" until the extractor fix; a change in them is still listed.
- **A stat row exists** when both builds hold a finite number at the path and they differ. Absent on one side = not a change (older dumps lack newer fields).
- **Direction** (model choice, ours and the extractor's): buff when the value moved the better way for the item's owner, nerf the other way, `changed` for neutral stats (crew) and when the old value was 0 (no percent, no verdict).
- **Item verdict**: `buff` (only buffs), `nerf` (only nerfs), `mixed`, `changed` (name or neutral stats only), `added`, `removed`.
- **Percent** = delta / before * 100, 1 decimal. The page hides moves under 1 % by default (a filter, not a bake rule).
- Values are game data; direction and verdict are model choices and the page says so.

### B. Build pairs

- **Chain**: each build against the previous build of the same channel by version order (numeric, not tag date). First PTU build of a new line against the LIVE build current at its publish.
- **LIVE vs PTU**: newest LIVE against newest PTU, one file, rebaked when either moves.
- Revision tags (`-r<n>`) are never listed. The bare build tag points at the newest revision; a republish rebakes the pairs that touch that build.

## UI

Both pages use `PageShell`, the app-bar channel switch and footer build stamp like the other pages.

### ranking.html

- Filter bar: name search, size, role / career, manufacturer, "armed only", gun set switch (pilot / crewed / all).
- Column groups, toggled as a set: Offence (burst, sustained, missiles), Defence (shield, armour, hull, total, effective HP), Flight (SCM, boost, max, pitch, yaw, roll), Utility (cargo, crew, quantum once unblocked). Game-data and model columns are told apart by the header mark the other pages use.
- Row click opens a row menu, every link in the one form all pages share, `?ship=<ship id>[&channel=ptu]`: "Open as TTK target" -> `ttk.html` (the existing `?ship=` / `?channel=` sync in `src/ttk/persist.ts` resolves an id before a name), "Fire targets" -> `fire.html`, and once those pages exist "Workbench" -> `loadout.html`, "Signature" -> `stealth.html`, "Crafting cost" -> `crafting.html?mode=build&ship=<id>`.
- Compare: tick up to 4 rows, pinned at the top with per-column best highlighted.
- States: loading, channel not baked (PTU disabled in the switch), no rows match (EmptyState with a reset), `loadout*.json` missing or of another build than `ttk*.json` (flight / utility groups hidden with a note; TTK columns still work).
- URL: `?channel=ptu&sort=sus&dir=desc&size=2,3&role=...&q=...&cols=off,def&guns=pilot&pin=<id>,<id>`. Defaults are omitted. localStorage `lab:ranking:v1` (the prefix the new pages share) keeps column groups and gun set only; the URL wins.

### patches.html

- Left: build list from the index, grouped LIVE / PTU, each with build, patch, published date and counts (buffs, nerfs, added, removed). Top entry: "LIVE vs PTU now".
- Right: the chosen pair. Summary tiles (StatKPITile), then a table grouped by category: item, verdict tag, and per stat `before -> after (delta, percent)` coloured by direction plus an arrow glyph so colour is not the only cue.
- Filters: category, verdict, size, name search, "hide under N %" (default 1), "ships I pinned in ranking".
- Item link: ships -> `ttk.html?ship=<id>[&channel=ptu]` and `ranking.html?pin=<id>`; guns -> TTK guns table filter.
- States: loading index, loading pair (lazy fetch per pair), empty pair ("no tracked stat moved in this build"), pair file missing, categories skipped because an old dump lacks a dataset (listed from `skipped`).
- URL: `?pair=<from>_<to>` or `?pair=live-ptu`, `&cat=ships,shipWeapons&verdict=nerf&min=1&q=...`.

## Bakers and files

Diffs are computed at bake time into static JSON. Client-side diffing would mean fetching two 10 MB `game-ships.json` files per view.

- No ship-stats baker here. An earlier draft planned `scripts/build_shipstats.py` -> `public/shipstats*.json`; it baked the same per-ship fields as `scripts/build_loadout.py` (loadout-workbench), so it is dropped. The ranking reads `public/loadout(-ptu).json`: `ships[] {id, career, mfr, flight, totals {cargoScu, quantumFuel, fuel, powerOutput, thrust*}, slots}` and the quantum-drive entries of `items`. That baker reads `game-ships.json` and `game-ship-components.json` for these fields, so CI can bake it, and it already refuses a build that differs from `ttk(-ptu).json`. If the ranking is built before the workbench page, loadout-workbench phase 1's baker is built first, under that spec.
- `scripts/patch_stats.py`: the stat table (data only).
- `scripts/build_patches.py --from <dir|tag> --to <dir|tag>` and `--backfill` (all tags in a dumps clone) -> `public/patches/<from>_<to>.json`, `public/patches/live-ptu.json`, `public/patches/index.json` (`[{build, channel, patch, published, prev, file, counts}]`). Compact shape: per category a list of items `[record, name, size, verdict, previousName?, [[statIndex, before, after], ...]]` with stat names once per category; delta and percent are derived in the page. Expected: under 30 KB for a same-line pair, about 250 KB for a major-line pair.
- `data-sync.yml`: after the TTK and loadout bakes, sparse-fetch the previous build's tag (3 datasets, about 16 MB) and bake the new chain pair and `live-ptu.json`. A pair file already present for an unchanged tag commit is left alone (index stores the tag commit sha).
- `vite.config.ts` inputs `ranking`, `patches`; `src/ui/pages.ts` entries (ids, labels and home group as in the page registry of [unified-lab](unified-lab.md)); `package.json` `bake:patches`.

History and size: keep every pair. GitHub Pages allows 1 GB per site and 100 MB per file; `public/` is 7.4 MB today. At the measured sizes 200 builds cost under 10 MB. Guard: the baker fails when `public/patches/` passes 25 MB, which forces a decision instead of silent growth. `live-ptu.json` is the only file rewritten per sync (repo history grows by its size each PTU build).

## Reuse

- `src/ttkmodel.ts` (types, `dmgTotal`, `fresh`, `hit`), `src/ttk/state.ts` (`stockRows`, station crew logic, `ST_DEFAULT`).
- From phase 2: `src/build/` (`resolve`, stat functions) and `public/loadout*.json` from loadout-workbench.
- `src/ui/DataTable.tsx` + `src/ui/sort.ts`, `FilterBar`, `Select`, `TextInput`, `Tag`, `StatKPITile`, `EmptyState`, `Tooltip`, `PageShell`.
- `src/shared/channels.ts` (`useChannels` with the existing `"ttk"` base, and `"loadout"` once that exists; no base of its own), `src/shared/format.ts`, `src/shared/persist.ts`.
- `scripts/build_fire.py` (`ship_plan`, `gun_plan`, `load`, `stem`, `SKIP_SHIP`) so ids and names match every other page.
- `data-sync.yml` dump fetch, channel check and no-regress guard.

## Tests

Node checks in `tests/`, same style as `ttk_state.test.ts`:
- `ranking.test.ts`: no column or sort key reads `flight.boost` multipliers or time to full speed, and derived flight columns carry the model tag; burst / sustained equal the TTK Ships table for a fixture ship and, from phase 2, the `src/build/` stat functions on the stock build; gun set switch; sort with nulls last; URL round trip; a ship missing from `loadout.json` still renders.
- `patches.test.ts`: direction per stat kind, old value 0 gives no verdict, rename carries `previousName`, added / removed, absent-on-one-side is not a change, item verdict rules, compact shape decode, version ordering (`4.10.200` after `4.10.197`), revision tags ignored.
- Python: `build_patches.py` on two tiny fixture dataset dirs; parity check against a stored `sc-gamedata changes --json` result for one real pair (ported categories only).
- Baked-data checks: every `patches/index.json` file exists; builds match. (Ship ids of `loadout.json` against `ttk.json` are checked by the workbench's `loadout_data.test.ts`.)

## Phases

1. **Ranking v1**: page over `ttk.json` only (offence + defence columns, filters, sort, TTK link, URL state). No new baker.
2. **Ranking v2**: flight and cargo columns from `loadout*.json` (needs loadout-workbench phase 1: baker, `src/build/`), row links to the workbench, compare pins.
3. **Patch diff v1**: `patch_stats.py`, `build_patches.py`, backfill of the 12 published builds, `patches.html` with the chain view.
4. **Patch diff v2**: `live-ptu.json`, CI step, cross links ranking <-> patches <-> TTK.
5. **Later, blocked on gaps**: effective HP columns (after the reference hit is agreed), quantum range (gap 2), price (gap 1), swap the ported stat table for a published one (gap 4), boosted-rate columns and boost verdicts in the diff (extractor spec `flight-model-blocks`).

## Open questions

- Effective HP: which reference hit (damage type set, alpha above deflection, one face or all faces)? Or drop it and keep the plain pool sum only.
- Default gun set for DPS: all crewed stations (assumes a full crew) or pilot only?
- One page with two tabs, or two pages? Two is assumed here.
- (Settled in this review.) Workbench link shape: `loadout.html?ship=<id>[&channel=ptu]` for a stock build, `?b=` for an edited one (loadout-workbench).
- Ranking rows for ships whose stock loadout has no guns (many haulers): shown with "-" (assumed) or hidden by default?
- Should the diff also carry Lab-derived numbers (TTK of a reference gun before / after)? Not planned; it would make history depend on model settings.
- Stat table drift: port and parity-test (assumed), or wait for gap 4?
- Commit `public/patches/` to the repo (assumed, like all baked JSON) or build it only into the Pages artifact?
- `1.0.191.28374`: its version line predates 4.x numbering and it lacks `game-weapons.json`. Skip it in the chain?
- Is "published" date good enough, or do we want a hand-kept patch-date table?
- Flight columns: are the model-tagged derived columns (boost duration, 180° turn time, boosted side speed) wanted in ranking phase 2, or only the plain record columns until the extractor fix?
