---
title: "Wikelo trades: what he makes, what it costs, what you can afford"
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Wikelo trades: what he makes, what it costs, what you can afford

A Lab page (`wikelo.html`) for the Wikelo Emporium: every barter trade with its required items and counts, where
each required item comes from, a local "what I have" list that marks trades as completable, and one shopping list
over several chosen trades.

Checked on 2026-12-13 against sc-gamedata `data/` (LIVE 4.10.201.48085) and `data-ptu/` (PTU 5.0.203.55743), and
against the raw DataCore dumps Lab keeps in `.tmp/records/{live,ptu}/` (LIVE 4.10.201.48085, PTU 5.0.204.35660:
one PTU build newer than the datasets). No other site was read; nothing here comes from community lists.
Reconciled the same day with the extractor spec `sc-gamedata/docs/plans/specs/wikelo-trades-data.md` ("the
extractor spec" below), written without sight of this one; its field names are used here.

PTU build caveat (stated once, applies to every PTU count below): the published `data-ptu/` is 5.0.203.55743, Lab's
raw PTU records are 5.0.204.35660, and no DataCore dump of the published PTU build is on disk. PTU counts taken from
the datasets are 5.0.203; PTU counts taken from raw records are 5.0.204 and need a re-extract of the published
build before they are trusted for it. The contract counts in the first table below are the same in both
(`game-contracts.json` 5.0.203: 40 / 7 / 47).

## Goal

- Answer four questions from the game files: what can I get, what exactly does it cost, where does each required
  item come from, what can I complete with what I hold.
- Show only what the records state. Where a required item has no source in our data, say "no source in the game
  files" instead of filling it in.
- Reuse the map (ore finder, Wikelo stations) and hand rewards on to the ship and FPS pages; no second map, no
  second item sheet.

## Users and jobs

- **Collector:** "I want the Wikelo Polaris. What do I bring, and how many of each?"
- **Hoarder:** "I have 40 favours, 60 Carinite and a box of scrip. Which trades can I finish today?"
- **Planner:** "Three ships and an armour set: one combined list, minus what I already own."
- **Farmer:** "Where does Saldynium ore come from? Which trades also want it?" (item to trades, reverse lookup)
- **PTU tester:** "What is new or changed in 5.0?"

## Scope

In:

- Trade list with search and filter by reward type, required item, prerequisite, "completable".
- Trade detail: required items and counts, rewards, reputation gained, prerequisites, repeat rule, stations.
- Sources per required item, as far as the datasets state them; map links where a source has a location.
- Local inventory (localStorage only), completable / missing per trade, combined shopping list.
- Intermediate steps the records define: favours bought with scrip / Carinite / pearls, crafted collector materials.
- Reward links to ship pages, the loadout workbench and the FPS kit lab. LIVE / PTU switch and a diff view.

Out:

- Drop rates beyond the dataset's own estimates, "best farming spot", creature spawn locations, mission walk-throughs:
  none of it is in the records (see data gaps). Not filled in from community knowledge.
- Prices and aUEC value of a trade (no price data in the game files; the UEX snapshot stays on the map page).
- Accounts, sync, org-shared inventories (no backend). Reading the player's real inventory (not possible).
- Wikelo's dialogue and lore text beyond the trade title.

## Data

### What a trade is (verified)

Internally Wikelo is "TheCollector". One DataCore record, `contracts/contractgenerator/thecollector.json`
(`ContractGenerator.TheCollector`), holds three lists of `Contract`s; each contract runs a `ContractTemplate`.

| Generator list (the extractor's `handler`) | LIVE | PTU | Holds |
|---|---|---|---|
| `TheCollector_Small_Items` | 40 | 40 | FPS weapons and armour; 18 flagged `notForRelease` on both channels |
| `TheCollector_Standard` | 7 | 7 | intro, food order, five "favour" conversions |
| `TheCollector_Vehicles` | 42 | 47 | ships, ground vehicles, ATLS suits |
| Contracts | 89 | 94 | |

- **Required items:** a template's `HaulingOrder_EntityClass` list (template trades), or the contract's
  `paramOverrides.propertyOverrides[]` named `HaulingOverride` with `HaulingOrderContent_EntityClass` /
  `HaulingOrderContent_Resource` (contract trades). Counts are `minAmount` / `minSCU`.
- **Reward:** `contractResults[]`: `ContractResult_Item`, or `ContractResult_ItemsWeighting` with one
  `ItemAwardWeightings{weighting, awards[]}` group (exactly one group on all 39 such results, both channels).
  Also `ContractResult_LegacyReputation` (61) and `BlueprintRewards` (15 LIVE, 26 PTU).
- **Where:** generator property `DropoffLocation_BP` searches the tag `/Missions/LocationType/TheCollectorsAsteriod`
  (`Tag.4c3973cc-ba93-9870-b123-b6fa9afbfcba`; min 3, max 3 locations). The tag sits on five
  `missiondata/pu_locations/templates/system/asteroidbase/` records on both channels: `thecollectorsasteriod`
  and `thecollectorsasteriod_stanton`, `_stanton1`, `_stanton2`, `_stanton4` (re-counted in the raw records;
  this spec first said four). `game-starmap.json` has four matching objects, all in Stanton: Wikelo Emporium
  Dasi, Selo and Kinga Station (`StarMapObject.TheCollectorAsteroid_Stanton1` / `2` / `4`) plus one unnamed
  parent. Lab's `map.json` already has the three as `station` rows. The join tag-record to star-map object is by
  name; no link field checked, and what min 3 / max 3 means when five templates match is not established.

### Published dataset: `game-wikelo-trades.json` (`_schema: game-wikelo-trades@1`)

Doc: `sc-gamedata/docs/datasets/game-wikelo-trades.md`. Extractor: `crates/sc-gamedata/src/domains/wikelo.rs`.

| | LIVE 4.10.201.48085 | PTU 5.0.203.55743 |
|---|---|---|
| `trades[]` | 90 (53 template, 37 contract) | 95 (53 template, 42 contract) |
| Trades with at least one contract not `notForRelease` (joined to `game-contracts`, see G1) | 71 | 76 |
| Hand-in rows / distinct hand-in items (`totalDemand` keys) | 387 / 120 | 398 / 122 |
| Reward rows | 167 | 172 |
| Trades with `repRewards[]` / `blueprintRewards[]` | 61 / 8 | 61 / 13 |

- PTU only: `TheCollector_Vehicle_IroncladAssault`, `_IroncladBase`, `_Pitbull`, `_Starlite`, `_Tiburon`. No trade is
  LIVE only. Two trades differ: `_DrakeClipper` and `_L22_Wolf` swap their crafted hand-in (collector material 001
  and 002) and the matching blueprint pool. The recipe of collector material 001 also differs between channels.
- Fields used: `id` (unique key; `name` is not unique), `name`, `category`, `title`, `titleKey`, `descriptionKey`,
  `handIns[]{item, amount, kind?}` (`kind: "resource"` = SCU of a resource type: `Savrilium` 48, `Quantanium` 24),
  `rewards[]{item, amount?, weighting?, source}`, `repRewards[]{faction, scope, amount}`, `blueprintRewards[]{pool,
  chance}`, `maxPerPlayer`, `source`, `template`, `contracts[]`, `notForRelease` (contract trades only: 3 rows).
- Reward kinds over all 90 LIVE trades (Lab join by lowercase record stem): ship or vehicle in `game-ships`
  36 trades (41 PTU), FPS weapon plus magazines 23, armour set 17, favour item 5, unresolved 8 (five ATLS classes
  `argo_atls_*`, and the name-inferred `foodorder`, `intro`), mixed (armour + weapon + ship) 1. **No trade awards a
  ship component** on either channel.
- 3 trades have only a name-inferred reward (`source: "inferred"`): two food orders and the intro.
- Reputation amounts 10 to 1000 per trade. `game-reputation.json` has the ladder (`byOrganisation.Wikelo`):
  `ReputationStanding_Wikelo_000` New Customer 0, `_001` Very Good Customer 340, `_002` Very Best Customer 999,
  and a fourth `_003` with no display name, also at 999. Prerequisites name standings by record name
  (`SReputationStandingParams.ReputationStanding_Wikelo_002`), which joins the ladder's `recordName`.
- Titles are Wikelo's own wording ("Red Fight Apollo"); the page needs the reward's item name as the main label.

### Not in `game-wikelo-trades` today (in `game-contracts.json`, or in raw records only)

This section was first headed "raw records only". That was wrong for the first three items: `game-contracts.json`
(`_schema: game-contracts@1`) already publishes them for all 89 LIVE / 94 PTU collector contracts (`generator:
"TheCollector"`), in the fields named below, on the same build as the trades. The join works today: every
contract trade (37 LIVE, 42 PTU) matches a `game-contracts` row by `id`, and 52 of the 53 template trades match
through `contracts[]` against `debugName` (the template trade `TheCollector_FoodOrder` has no `contracts[]`).

- **Released or not:** `Contract.notForRelease` / `workInProgress` (`game-contracts` `contracts[].notForRelease`,
  `.workInProgress`). 18 contracts in `Small_Items` are flagged: 17 whose names end `(DO_NOT_USE_NOW_LOOT)` or
  `(DO_NOT_USE_STORE_EXCLUSIVE)`, and `CollectorBlueprintFlowTest`, the only one also flagged `workInProgress`.
  That makes 18 trades effectively unreleased on both channels (every contract that runs them is flagged; no
  trade is partly flagged), but `game-wikelo-trades` carries the flag on only 3 of them, the contract trades.
  The 15 template trades look released there.
- **Prerequisites:** generator `defaultAvailability.prerequisites[]` and contract `additionalPrerequisites[]`
  (`game-contracts` `contracts[].requires{crimeStat, completedTags, reputation}`, handler defaults merged in):
  - `ContractPrerequisite_CompletedContractTags` = `/Missions/CompletionTags/TheCollector/IntroDone` on every trade
    but the intro (which awards that tag through `ContractResult_CompletionTags`). Published as the bare tag GUID
    `87e124b5-79d4-438d-9be4-64c6c9f755f9`; no dataset resolves it to a name yet.
  - `ContractPrerequisite_CrimeStat` `minCrimeStat` 0, `maxCrimeStat` 2 on all three lists.
  - `ContractPrerequisite_Reputation` on two: `_Small_Kruger_Wolf_Unique` (standing `wikelo_001` to `wikelo_002`,
    Very Good Customer to Very Best Customer) and `_Super_Idris` (`wikelo_002` only, Very Best Customer).
- **Repeat rule** (`game-contracts` `contracts[].availability{…}`, `.respawnTime`, `.lifeTime`,
  `.lifeTimeVariation`): `onceOnly` false, `hasPersonalCooldown` false, `canReacceptAfterFailing` false,
  `canReacceptAfterAbandoning` true on all lists; bool override `OnceOnly: true` on the intro and the Wolf Unique
  (published as `availability.onceOnly: true` on those two). `generationParams.maxInstancesPerPlayer` 1 on every
  contract but `CollectorBlueprintFlowTest` (-1); in the trades dataset as `maxPerPlayer`. `respawnTime` is 0 on
  62 LIVE / 67 PTU contracts, 5 on 25 and 1 on 2 (the intro and the food order); `contractLifeTime.
  instanceLifeTime` is 5, 10, 15, 20 or 60, and null on 22. Units not stated (the `game-contracts` note says the
  values fit minutes). By its name `maxInstancesPerPlayer` limits instances at a time, not lifetime completions.
- **Reward grouping** (raw records only): the dataset flattens the `ItemAwardWeightings` group into
  `rewards[].weighting`. Counted in the dataset on both channels: 37 trades carry a `weighting`, 33 at 1, 3 at
  0.25 and 1 at 0.15.
- No previous-trade chain other than the intro was found; `subContracts` is empty on every contract.

### Where required items come from (LIVE released trades: 99 item classes + 2 resources)

Joined from `game-item-obtain.json` `items{}` (keys in original case; match lowercase), `game-mining-spawns.json`
`ores{}`, `game-blueprints.json` `produces`:

| Source | Field | Items (LIVE / PTU) |
|---|---|---|
| Random or fixed loot | `loot[]`, `otherTables[]` (estimated odds, capped to top 12 areas) | 67 / 68 |
| Craftable | `blueprints[]` | 52 / 54 |
| Worn by NPCs | `wornBy[]` | 8 / 12 |
| Mission reward | `contractAwards[]` | 5 / 5 |
| Hand or ROC mining | class suffix to `ores{}` key (Carinite, pure Carinite, Jaclium, Saldynium, Sadaryx) | 5 / 5 |
| Another Wikelo trade | `wikelo[]` (the two favour items) | 2 / 2 |
| **No source at all** | | **22 / 21** |

- Any source: 77 of 99 item classes on LIVE, 80 of 101 on PTU. Trades with every hand-in sourced: 35 of 71 LIVE,
  41 of 76 PTU. Half the trades have at least one hand-in we cannot place.
- The extractor spec counts over all trades, unreleased included, and by `game-item-obtain` row alone: 120
  distinct hand-in items on LIVE (122 PTU), 104 (106) with a row, 16 without. The two counts have different
  bases and do not contradict each other; the table above is the one the page uses.
- The unsourced ones are the ones players ask about: creature parts (Kopion horns, Valakkar fangs and pearls,
  Yormandi eye and tongue), the nine `RCMBNT-*` ASD rewards, the DCHS-05 comp-board, Bluemoon Fungus, and
  `argo_atls` (a vehicle, no `game-item-tags` row). The raw DataCore records name them only in their own item
  record (plus a harvestable preset for the pearl and an item spawner for the comp-board).
- Loot rows point at areas whose `place` is a category (`{label: "Caves", kind: "cave"}`, 151 of 167 areas
  `placeSource: "heuristic"`), not a star-map location. So only mining (ore finder) and the Wikelo stations link
  to the map today.
- Both resource hand-ins resolve in `game-commodities.json` `resources[]` with `refinedBy[].raw`.
- Shops: no hand-in was found in `game-shops.json` (sell-back rules only) or by name in `uex-item-prices.json`.
- Display names: `game-item-tags.json` `items[].name` covers every hand-in but `argo_atls`. The collector
  materials are named "Metamaterial Test #146" and the like; shown as the files have them.

### Data gaps (asks for the extractor, by priority)

Each ask is mapped onto the extractor spec (`sc-gamedata/docs/plans/specs/wikelo-trades-data.md`, "W" below) or
its sibling `crafting-data.md` ("C"), which owns item provenance for both. W extends `game-wikelo-trades` with
optional fields and keeps it at `game-wikelo-trades@1`. Where W's shape differs from what this spec first asked
for, W's is used.

1. **G1 (blocks a correct list): W phase 1.** `workInProgress`, and `notForRelease` on template trades too, taken
   from the contracts that run them (true only when every one is flagged, which is W1's rule). Today 15 of the
   18 unreleased trades carry no flag in `game-wikelo-trades`; the flag is in `game-contracts`.
2. **G2: W phase 1 and W phase 2.** `requires{crimeStat{min, max}, completedTags[]{required[], requiredCount},
   reputation[]{faction, scope, minStanding, maxStanding}}`, the same object `game-contracts` publishes (handler
   defaults merged), not the `requires[]` list of `{kind, …}` first asked for. Tags stay GUIDs in `requires`;
   phase 2 adds a top-level `tags{<guid>: {name, parent, grantedBy[]}}`, which replaces both the resolved tag
   path and `grantsTags[]` asked for here (`grantedBy` lists the contracts that grant the tag: `IntroDone` from
   `TheCollector_Intro`).
3. **G3: W phase 1.** `handler` (this spec's `generator`: the list name), `missionType` (`wikelo_smallitems` /
   `wikelo_ships`), `availability{onceOnly, hasPersonalCooldown, canReacceptAfterAbandoning,
   canReacceptAfterFailing, …}` in the `game-contracts` shape (which also holds `personalCooldownTime`),
   `respawnTime`, `respawnTimeVariation`, `lifeTime`, `lifeTimeVariation`. A template trade run by several
   contracts takes them from its first contract. Units: not in the records, so not published. No `repeatable`
   field: that stays W7 here.
4. **G4: W phase 2, in part.** `locations[]{record, tag}` are the five location template record stems, not
   star-map record names. The join to `game-starmap` is W's "later" phase 5 and only if the templates name a
   body. Until then the three stations stay a Lab list checked against `map*.json`.
5. **G5: not covered.** W keeps the flat `rewards[].weighting` (share = weight / sum is left to the consumer) and
   adds neither `rewardGroups[]` nor a reward `kind`. Since every weighted result has exactly one group, the
   group is recoverable from the flat rows; `kind` stays W3 here. Names for the five ATLS reward classes: see G10.
6. **G6: C phase 4, in part.** `mined` rows in `game-item-obtain` (item to `resource` through the item's
   `ResourceContainer`, widened to every item with a one-entry `defaultComposition`, then to `game-commodities`
   `minedAs` / `minedAt` and `game-mining-spawns` `ores`). That covers mined and hand-harvested hand-ins such as
   `harvestable_mineral_1h_carinite`. Not covered, and said so by both extractor specs: creature drops (creature
   to trophy), mission-only carryables (the ASD rewards), the comp-board spawner, and the harvestable entity to
   item class join (`harvestable_base_armillaria` spawns exist in `game-item-sources` but do not join
   `harvestable_armillaria`). They stay unlinked "until someone surveys those records".
7. **G7: C phase 2 and C phase 4.** No field is added to `handIns[]` (W adds no provenance field; a consumer joins
   `handIns[].item` to `game-item-obtain.items`). The item to resource link comes from C phase 2 (`resource` on
   `game-blueprints` item cost nodes) and, for hand-ins, from the `mined` rows of C phase 4. Until then the
   name-suffix match stays.
8. **G8: not covered** by either extractor spec. Loot areas keep their category `place`.
9. **G9: W phase 1, in part.** `handler` is the field to group by (three values) and `missionType` splits small
   items from ships. `category` stays as it is for back-compat; no cleaned finer category is planned.
10. **G10: C phase 4.** Vehicle classes as rows in `game-item-obtain` (key and name from `game-ships`), so ship
    rewards get a `wikelo[]` row. The gap is 42 of 153 awarded reward classes on LIVE and 47 of 158 on PTU
    (recounted from the datasets; this spec first said 44). The five ATLS classes are among them but are not in
    `game-ships`, so whether rows keyed from `game-ships` reach them is not stated.

Not asked here but planned in W: display names on `handIns[]` and `rewards[]` (its phase 5, only if this page wants
them baked there; the baker joins `game-item-tags` today). W publishes in its phase 4, C in its phase 5.

Interim, until W phases 1 and 2 are published: the baker reads `game-contracts.json` for G1 to G3 (flags,
`requires`, `availability`, timers; joined by `id` and by `contracts[]` to `debugName`), which is a published
dataset on the same build, so phase 1 is CI-bakeable with correct release flags. Raw records
(`.tmp/records/`, the ordnance pattern: hand-baked, build-checked, not CI) are needed only for what no dataset
has: the tag name behind the `IntroDone` GUID, the drop-off tag and its location templates, and the reward
group structure.

## Model

Game data (shown as is): hand-ins and counts, rewards and amounts, reputation amounts, standing thresholds,
prerequisite records, flags, blueprint pools, mining keys, loot rows with their `Estimate` fields labelled as the
dataset's estimates.

Model choices (labelled on the page):

| # | Choice | Default | Why it is a choice |
|---|---|---|---|
| W1 | Which trades are listed | those with at least one contract not `notForRelease` (the extractor's trade-level `notForRelease` false); "show unreleased" switch | flag semantics are read from the name |
| W2 | Reward of a weighted result | every item of the single group is awarded; `weighting` shown raw | no record says what a weight under 1 on one group does |
| W3 | Reward type | join of the reward class to ships / FPS weapons / armour; magazines ignored for the type | no `kind` in the data (G5) |
| W4 | Completable | every hand-in: held >= amount (resources in SCU); prerequisites shown, never blocking | the page cannot know rank or history unless the user says |
| W5 | Shopping list | sum over chosen trades x quantity, minus held, floor 0; one shared stock for all trades | order of completion is the user's |
| W6 | Favours and crafted materials as steps | off: listed as items. On: replaced by the chosen conversion trade or blueprint inputs | four ways to a favour; the user picks one |
| W7 | Repeatable | yes unless `availability.onceOnly`; no cooldown shown | derived from several flags; the extractor publishes the flags and no verdict; units of `respawnTime` unknown; needs one in-game check |
| W8 | Reputation to a rank | sum of `repRewards[].amount` against `minReputation` | assumes amounts add linearly, no decay |
| W9 | Blueprint grant | "this trade also grants blueprint pool X" | when it is granted is not stated (`blueprintRewards[].missionResults` sets the second flag, never the first; the dataset's `_assumptions`) |

```text
missing[i]     = max(0, SUM over chosen trades (qty_t * amount[t][i]) - have[i])
completable(t) = ALL i in handIns(t): have[i] >= amount[t][i]
```

## UI

Decision: **own page**, not a tab of `crafting.html`. Crafting is about blueprints, slots and material quality;
this page is about barter contracts, a held-items list and ships as rewards (36 of 90 LIVE trades). Only the
collector materials (2 hand-in classes on LIVE, 4 on PTU) have to be crafted (the other hand-ins with a
blueprint also have loot rows, bar one helmet on LIVE), and no trade awards a component, so the overlap is small.
They link both ways: crafting's Sources card names Wikelo trades (already planned there), this page opens a
crafted hand-in's blueprint in `crafting.html?bp=`.

Proposed registry row (the registry in [unified-lab](unified-lab.md) is edited by its owner, not by this spec):
id `wikelo`, file `wikelo.html`, nav label "Wikelo", home group "Ships and builds", after `crafting`. Blurb:
"What Wikelo makes, what he wants for it, and what you can already afford".

Layout on `PageShell` with the channel switch (desktop: list left, detail right; mobile: list, detail in a `Sheet`):

1. **Trades.** Search (reward name, title, required item). Filters: reward type (ship / vehicle, FPS weapon,
   armour, favour, other), "needs item", "completable now", "needs rank", "PTU only / changed". Rows: reward
   name, type, number of hand-ins, progress bar (held / needed), add-to-plan checkbox.
2. **Trade detail.**
   - Header: reward name, Wikelo's title as subtitle, type, "game data" tag, PTU-only / changed badge.
   - Required items: name, count (or SCU), held (editable inline), missing, source chips (mining, loot, craft,
     mission, NPC, Wikelo, none). A chip opens the source list for that item.
   - Rewards: items with amounts; "Open in workbench" / "Open ship" / "Open in kit lab" where the page knows the
     id; reputation gained; blueprint pools granted (W9).
   - Requirements: intro done, CrimeStat 0 to 2, rank where set; repeat rule (W7). Marked with its source
     (`game-contracts`; raw records for the tag name).
   - Where: the three stations, each `map.html?channel=<ch>&sys=Stanton&sel=TheCollectorAsteroid_Stanton1` (`2`, `4`).
3. **Item view** (from a chip or the search): sources with the dataset's fields, "Find on map"
   (`map.html?channel=<ch>&tab=mining&ore=<key>`) for mined items, every trade that asks for the item and how many
   in total (`totalDemand`). Empty state: "No source in the game files" with a one-line reason (G6).
4. **My stock.** The held-items list: add by search, number fields, "clear", export / import as a JSON file.
   A note states that it is stored in this browser only.
5. **Plan.** Chosen trades with a quantity each; combined list (needed, held, missing), grouped by source type;
   W6 switch; copy as text; share link (trades only, never the stock).
6. **LIVE vs PTU.** Added, removed and changed trades between the two baked channels (hand-ins, rewards).

States: loading; channel not baked; unreleased shown (banner); bake without contract data (requirements and repeat
rule hidden, an `Alert` says why); trade id unknown on this channel (dropped from the plan and listed);
storage blocked (stock works for the session, a note says it will not be kept).

URL state (defaults left out; `channel` always written): `channel`, `t` (trade `id`), `item` (item class),
`plan` (`<id>[*qty]`, comma-separated), `f` (filters), `x=1` (W6), `nr=1` (show unreleased), `view=diff`.
The stock is never in the URL. localStorage through `src/shared/persist.ts`: `lab:wikelo:v1` = `{channel, f,
plan, stock: {<item class or resource>: number}, rank?, introDone?}`. A URL wins over storage, as on the map
page. Trade ids are record GUIDs (36 characters in a link per trade is accepted; a short index would break
across builds).

## Bakers and files

- `scripts/build_wikelo.py [--channel ptu] [--no-records]` to `public/wikelo.json`, `public/wikelo-ptu.json`,
  `public/wikelo-channels.json`. Inputs: `game-wikelo-trades`, `game-item-obtain`, `game-item-tags`,
  `game-ships`, `game-armor`, `game-weapons`, `game-blueprints`, `game-commodities`, `game-mining-spawns`,
  `game-reputation`, `game-starmap`, and `game-contracts` (flags, `requires`, `availability`, timers) until the
  extractor publishes them on the trade itself; the raw generator record through `scripts/records.py` only for
  the tag name, location templates and reward groups (`--no-records` bakes without them).
- Output (short keys): `build`, `recordsBuild?`, `stations[]`, `ranks[]`, `items{cls: {n, src{...}, ore?, bp?}}`,
  `trades[]{id, n, title, gen?, rel?, type, in[]{i, a, res?}, out[]{i, a, w?, k, ref?}, rep?, bp[]?, req?, once?}`
  (`gen` from `handler`, `rel` from `notForRelease`, `req` from `requires`, `once` from `availability.onceOnly`).
  Loot rows keep at most 3 areas per item. Budget: under 300 kB minified per channel (source is 145 kB plus
  sources); the baker prints the size and fails above it.
- Asserts: every hand-in and reward resolves to a name or is listed as unresolved; every `ore` exists in the same
  channel's `map*.json`; the three station ids exist in `map*.json`; datasets share one `_build`; raw records'
  build equals it unless `--allow-build-skew` (named in the output as `recordsBuild`).
- `package.json`: `bake:wikelo`, `bake:wikelo:ptu`. `vite.config.ts`: `wikelo` input. `src/shared/channels.ts`:
  add `"wikelo"` to `ChannelBase`. `src/ui/pages.ts`: the registry row above, added by the registry owner.
- New: `wikelo.html`, `src/wikelomodel.ts` (pure), `src/wikelo/{main.tsx, App.tsx, state.ts, panels/}`.
- `.github/workflows/data-sync.yml`: add the bake once it needs no raw records.

## Reuse

- `src/ui/`: `PageShell`, `DataTable`, `FilterBar`, `Combobox`, `NumberField`, `Checkbox`, `Tag`, `Badge`, `Sheet`,
  `Alert`, `EmptyState`, `SegmentedControl`, `Switch`.
- `src/shared/channels.ts`, `src/shared/persist.ts`, `src/shared/format.ts`.
- Map URL contract in `src/map/state.ts` (`sel`, `tab=mining&ore=`); `src/map/mining.ts` `rankOre` for top places inline.
- Reward hand-off: `?ship=<id>` (valid on every build-reading page, per
  [loadout-workbench](loadout-workbench.md)); `ttk.json` `ships[].id` already has 31 of the 35 LIVE reward
  vehicles (missing: the Wikelo Polaris and three ATLS GEO). FPS rewards: a kit `?k=` with that weapon or armour
  set, built with the kit codec of [fps-kit-lab](fps-kit-lab.md) once it exists; ids are record short names there too.
- Crafted hand-ins: `crafting.html?bp=<blueprint>` from [crafting-bom](crafting-bom.md).

## Tests

Node tests in `tests/`, added to `npm test`:

- `wikelo.test.ts` (model): completable with exact, short and surplus stock; resource hand-ins in SCU; shopping
  list over two trades sharing an item, with quantities; floor at 0; W6 expansion through a favour conversion and
  through a blueprint; unknown ids dropped; reputation sum to a rank.
- `wikelo_state.test.ts`: URL round trip, defaults left out, bad values dropped, stock never serialised to the
  URL, stock cleaner (negative, NaN, huge numbers, unknown classes kept but flagged).
- `wikelo_data.test.ts` (baked files, both channels): trade ids unique; counts match the dataset `summary`;
  spot checks: `TheCollector_Vehicle_Apollo_Triage` = 30 favours + 48 SCU Savrilium for `rsi_apollo_triage_collector_stealth`;
  `TheCollector_Favours_MercScrip` = 50 merc scrip for 1 favour; Tiburon is PTU only; station ids exist in the map file.
- Baker `--check`: build mismatch, size budget, unresolved names list unchanged.

## Phases

1. **Trade list and detail (datasets only, CI-bakeable).** List, filters, hand-ins, rewards, reputation, the three
   stations with map links, mining links, LIVE + PTU. Unreleased trades are hidden by the `notForRelease` flag
   read from `game-contracts` (no name rule needed), and from the trade itself once G1 is published. Smallest
   shippable page.
2. **My stock and plan.** Inventory, completable filter, progress, combined shopping list, export / import.
3. **Sources.** Item view with loot, craft, mission, NPC rows and "no source" states; reverse lookup; W6 steps.
4. **Requirements and diff.** Prerequisites, ranks, repeat rule from `game-contracts` or G2 / G3 (extractor
   phases 1 and 2; the tag name needs phase 2 or a raw record); LIVE vs PTU view.
5. **Hand-offs.** Reward links into the workbench, ship pages and kit lab as those pages ship; crafting links.

## Open questions for the owner

- Page id and group: `wikelo` under "Ships and builds", or a new group (with crafting) such as "Economy"?
- Ship PTU-first like crafting, or default LIVE as the other pages do?
- (Answered in this reconciliation.) No name rule is needed for unreleased trades in phase 1: `game-contracts`
  already publishes `notForRelease` for every collector contract.
- Does a weight of 0.25 or 0.15 on the only reward group (4 trades) mean a chance, or nothing (W2)? Needs an
  in-game check.
- Is a finished trade offered again (W7)? The extractor spec publishes no verdict and asks for the same check:
  finish one cheap trade and see if it is offered again.
- When is a trade's blueprint granted: on accepting, or on completion (W9)?
- Are `respawnTime` and `instanceLifeTime` minutes? Is there any real cooldown between repeats?
- The 22 unsourced items: accept "no source in the game files" on the page, or allow a small hand-written note
  per item, clearly marked as community knowledge? (Default here: no notes.)
- Should the stock list be shared with a later "what I own" on crafting (one `lab:stock:v1` key), which crafting
  currently rules out of scope?
- Do the star-map objects really equal the tagged mission locations (joined by name), and why is there a fourth,
  unnamed `TheCollectorAsteroid_Stanton` object? Five location templates carry the tag against four star-map
  objects; what the fifth (`thecollectorsasteriod`, no system suffix) resolves to, and what min 3 / max 3 picks,
  is open in the extractor spec too.
- `TheCollector_FoodOrder` exists as a template trade and as a contract trade with different hand-ins. Which one
  the game offers is not established (listed in the extractor spec as well); the page shows both.
- Should trade ids in links be GUIDs (stable, long) or `name` plus a disambiguator (readable; `name` repeats once)?
