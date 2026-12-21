---
title: "Missions and blueprints: contract database and blueprint finder"
tags: [docs, plans, specs]
updated: 2026-12-19
status: done
---

# Missions and blueprints: contract database and blueprint finder

Two Lab pages fed by one baker:

- `missions.html` ("Missions"): every contract the game files define, with giver, type, system, lawful flag,
  payout where the files state one, reputation needed and gained, items and blueprint pools awarded, and the
  contracts it needs or unlocks.
- `blueprints.html` ("Blueprints"): every crafting blueprint with its recipe (slots, materials, amounts, craft
  time) and the contracts whose reward pools can award it.

The two pages link to each other through URL parameters. The functional inspiration is scmdb.net (a mission and
blueprint database); only the list of player jobs was taken from it (its page is script-rendered and was not
readable, so the list below comes from the task brief and the data). Layout, wording, branding and assets are this
repo's own.

Checked on 2026-12-18 against sc-gamedata `data/` (LIVE 4.10.201.48085) and `data-ptu/` (PTU 5.0.205.26720). Both
channels carry the same files with the same shapes (`game-contracts@1`, `game-missions@1`, `game-blueprints@1`,
`game-reputation@1`). Counts below are LIVE / PTU.

Related specs (plain links, not on this branch yet; read at `sc-lab/starorg-lab/docs/plans/specs/`):

- [crafting-bom](crafting-bom.md): quality sliders, crafted stats, build mode, mining links (`crafting.html`). This
  spec does none of that: Blueprints here is the browser plus "where does it come from". When `crafting.html`
  ships, a blueprint row links to it; until then the recipe table here is the only recipe view.
- [wikelo-trades](wikelo-trades.md): hand-ins, inventory, shopping list (`wikelo.html`). Wikelo contracts appear
  here as ordinary rows (giver "Wikelo") with their rewards; their hand-in lists stay in that spec.
- [unified-lab](unified-lab.md): page registry. This spec adds two rows to it: `missions` and `blueprints`.

## Player jobs

- Find a contract by giver, faction, type, system, lawful or illegal, payout, reputation requirement.
- See what it gives: aUEC, reputation, items, blueprint pools.
- See what it needs (standing, crime stat, earlier contracts) and what it unlocks.
- Find a blueprint by name, kind, type, size, maker or material.
- See its recipe and which contracts can award it, at what odds.

## Decision: what a "mission" row is

A merge, keyed on the contract system, in three sources (`s` in the baked row):

| `s` | What | LIVE | PTU | Why |
| --- | --- | --- | --- | --- |
| `c` | `game-contracts` row that is not a legacy wrapper | 2,582 | 2,975 | The current `ContractGenerator` system: what mobiGlas offers now. The only place with blueprint pools, prerequisites, completion tags. |
| `l` | `game-contracts` legacy row merged 1:1 with its `game-missions` entry (`missionBrokerEntry` = entry short name; all 419 resolve) | 419 | 419 | The contract row carries only timers; title, giver, type, payout, reputation and places come from the broker entry. All are Covalex hauling. |
| `b` | `game-missions` entry no contract points at | 2,165 | 2,165 | Older `MissionBrokerEntry` records. The files do not state whether they are still offered. Kept because they hold most stated payouts; hidden by default. |

Counts behind it (LIVE): 3,001 contracts, 2,273 released (not `notForRelease`, not `workInProgress`; the baked
`counts.released` is 2,257 LIVE / 2,497 PTU because a legacy row also counts as unreleased when its broker entry is
`notForRelease`, which drops 16 legacy rows and their payouts: baked `counts.payout` 393 LIVE / 391 PTU). Of the
released ones 409 state a payout (402 legacy rows through their broker entry, 7 `fixedReward`), 1,722 are
`calculatedReward` (no amount in the files), 709 award blueprint pools, 1,612 give reputation. `game-missions` has
2,584 entries, 1,978 not flagged `notForRelease`; 419 are reached by a legacy contract, 2,165 are not (1,576 of them
unflagged). Contracts only would leave a payout on 14 % of rows; broker entries only would have no blueprints at
all (0 of 794 blueprint contracts are legacy). Hence the merge, with the source visible and filterable.

`game-blueprints` `missions[]` and `rewardedBy[]` are not read: `contract` there is a `debugName` (not unique: 16
shared) and `generator` is the handler name. The baker joins on the contract rows themselves:
`contracts[].results.blueprintPools[].pool` = `rewardPools[].name` (1,054 / 1,105 references, all resolve) and
`rewardPools[].blueprints[].blueprint` = blueprint record short name, case-insensitive (838 entries, all resolve).
Only the pools a contract names are baked (127 of 176 LIVE, 166 PTU), sorted by name, and both files carry them in
the same order: `missions.json` `pools[i]` and `blueprints.json` `pools[i]` are the same pool.

## Scope

### Missions page

Must have:

- M1 Table of rows, one per contract (no grouping by title). Default view: sources `c` + `l`, released only.
- M2 Search over title, giver, record name.
- M3 Filters: giver, faction (any faction the row needs or pays reputation to), type, system (Stanton / Pyro /
  Nyx, any-of), lawful / illegal, "states a payout" and minimum payout, "no standing needed", has blueprint / item
  / reputation reward, source (contracts / broker entries / all), include unreleased.
- M4 Columns: title, giver, type, systems, law, payout, reputation gain, standing needed, blueprints, items. Sort
  on any.
- M5 Detail sheet: description, offer, requirements, rewards (aUEC, reputation, items, blueprint pools with every
  blueprint and its odds), needs / unlocks (completion tags), record names.
- M6 Cross-links: each blueprint in a pool opens `blueprints.html?bp=<id>`; "blueprints this contract awards"
  opens `blueprints.html?m=<id>`. Incoming `?bp=<id>` filters to contracts awarding that blueprint, `?m=<id>` opens
  a detail.
- M7 LIVE / PTU switch, state in the URL, copy link, reset.
- M8 Caveats printed on the page (see Data caveats).

Later:

- Group rows by title (difficulty and location variants as one mission).
- Hauling cargo lists (`haulingItems`), items a mission spawns (`spawnsItems`), partial payout bands.
- Subcontract detail (today: only their places are merged in and their count is shown).
- Scenario progress as a reward track; badges; Wikelo hand-ins (wikelo-trades).
- LIVE vs PTU diff. Map links for places.

### Blueprints page

Must have:

- B1 Table of every blueprint. Search over name, record name, material names.
- B2 Filters: kind, type, size, maker, material, source (any / awarded by a contract / no contract awards it),
  giver (blueprints a giver's contracts award), owned (all / owned / missing).
- B3 Columns: owned, name, kind, type, size, maker, craft time, materials, contracts. Sort on any. As built: Name
  (sticky, opens the detail) comes first and Owned second (a checkbox inside the row's name button would be a nested
  control), and Contracts sits before Materials so it stays visible next to the side panel; Owned is not sortable.
- B4 Detail sheet: recipe table (slot, material, amount, minimum quality), craft time, the contracts that award it
  grouped by giver with award class and odds, other sources of the crafted item as flags.
- B5 Cross-links: each contract opens `missions.html?m=<id>`; "all contracts awarding this" opens
  `missions.html?bp=<id>`. Incoming `?m=<id>` filters to that contract's blueprints, `?bp=<id>` opens a detail.
- B6 Owned list: a checkbox per row, kept in localStorage only, never sent anywhere.
- B7 LIVE / PTU switch, state in the URL, copy link, reset. B8 Caveats printed on the page.

Later:

- Import / export of the owned list (port `readExport` / `writeExport` from the prior art's `owned.ts`).
- Group by mission, "maybe owned" name matching (prior art `finder.ts`).
- Material links to the map ore finder (map ore ids differ from resource names: `aluminium` vs `Aluminum`).
- Quality, crafted stats, fabricators, starter and scenario sources: crafting-bom.

## Prior art

`/home/zedwil/git/worktrees/starorg-lab-blueprints` (uncommitted, base 60a658b; read only, never edited):

| File | Keep | How |
| --- | --- | --- |
| `scripts/build_blueprints.py` | `readable_title` (token and markup handling), `kind_of`, `type_label` + `TYPE_LABELS`, `ARMOR_CLASSES`, `CATEGORY_SIZE`, `write_index`, the award classes | Port into `build_contracts.py`. Drop `contracts_of` / `earns` (they read `missions[]` by title, and its `factions`, `systems`, `requires` were left empty: the dumps now carry all of it through `game-contracts`). |
| `src/blueprints/types.ts` | `BlueprintKind`, `BlueprintAward` idea | Re-declared in `src/contracts/data.ts` with the new compact shapes. The codex-shaped `BlueprintFinder*`, `BlueprintOwner`, characters and channels-per-row are dropped. |
| `src/blueprints/finder.ts` | `fold`, word matching, `KINDS` + `kindLabel`, `sizeId` / `sizeLabel` | Ported to `src/contracts/data.ts` (`fold`, `words`, `matches`, `KINDS`, `kindLabel`); size labels in `src/blueprints/model.ts`. The 627-line facet / group engine is not ported. |
| `src/blueprints/owned.ts`, `persist.ts` | `ownedOf` idea, the localStorage key discipline | New `src/blueprints/owned.ts` keyed by blueprint id. Import / export is "later". |
| `BlueprintTable.tsx`, `Controls.tsx`, `App.tsx` | Nothing structural | Rebuilt on `src/ui` `DataTable` + `FilterBar` like `src/ranking/App.tsx`. |
| `tests/blueprints.test.ts` | The invariants (unique keys, surest reward first, readable titles) | Rewritten against the new schema. |
| `package.json`, `vite.config.ts`, `channels.ts`, `pages.ts`, `data-sync.yml` edits | The pattern | Redone by the integrator on the current files. |

## Baker and files

One script bakes both pages so their ids agree: `scripts/build_contracts.py [--channel ptu]`, run with uv, written
like `scripts/build_map.py` (own `ROOT`, `GAMEDATA = $SC_GAMEDATA or ../sc-gamedata`, `CHANNELS`, `load`,
`write_index`, compact `json.dumps(separators=(",", ":"), ensure_ascii=False)`).

| Output | Content |
| --- | --- |
| `public/missions.json`, `public/missions-ptu.json` | Missions page data |
| `public/missions-channels.json` | `[{id, label, file, build}]`, same shape as `map-channels.json` |
| `public/blueprints.json`, `public/blueprints-ptu.json` | Blueprints page data |
| `public/blueprints-channels.json` | Channel index |

Inputs under `$SC_GAMEDATA/data` or `data-ptu`: `game-contracts`, `game-missions`, `game-blueprints`,
`game-reputation`, `game-strings-english`, `game-item-tags`, `game-commodities`, `game-starmap`, `game-ships`
(required; exit with the `missing ... extract the channel first` message), `game-item-obtain` (optional: without
it `alt` is left out). All `_build` stamps must be equal or the baker exits.

Size budget: under 4 MB raw per file. Measured prototype (LIVE, descriptions included): missions about 2.2 MB,
of which descriptions 0.84 MB; blueprints is well under 1 MB. The baker prints sizes and exits above 4 MB.

`package.json` scripts: `bake:contracts`, `bake:contracts:ptu`.

### Text rules (baker)

- String lookup `loc(key)`: case-insensitive on `game-strings-english.strings`; strip a leading `@`; try the key,
  then the key with `,P` appended, then with a trailing `,P` removed (the table has keys such as
  `Adagio_Industrial_Salvage_Universal_Intro_Desc_001,P`).
- Title of a contract: `title`, else `loc(titleKey)`, else (legacy) the broker entry's `title`. Description:
  `loc(descriptionKey)`, else the broker entry's `description`. Giver: `contractor`, else the broker `giver`.
- `clean(text)`: any run-time token `~name(Arg|Part)` (`~mission(`, `~serviceBeacon(`, the files' `~~mission(` typo;
  repeated tildes eaten) becomes `[arg]` (first part only, camel case split into lower-case words:
  `~mission(TargetName|Last)` reads `[target name]`); markup `<EM4>`, `</EM4>`, `<EM>`, `<None>` and any other
  tag `<Word>` / `</Word>` (no spaces inside) and `<-=MISSING=->` dropped, so text such as `> About the job <` stays;
  literal `\n` becomes a newline; spaces collapsed per line, at most one blank line; trimmed.
- Developer filler `<= PLACEHOLDER =>`, `< = TEST DESC = >` (any `<= ... =>`) counts as no text.
- A title, description or giver that is nothing but one placeholder after `clean` is left out (the game fills it in
  at run time: 161 contract titles on LIVE). The page then shows the record name, marked as such.
- No output string may contain a token `~name(` / `~name[`, `<EM`, or start with `@`: the baker exits if one does.
- Broker giver: `giver` / `giverKey` text, else `game-missions` `givers[giverRecord].name` (the giver text can be a
  run-time token such as `~mission(Contractor|AssassinSyncFrom)`).
- Givers are deduplicated case-insensitively (the more frequent spelling wins: "Citizens for Prosperity" 433 vs
  "Citizens For Prosperity" 24). Nothing else is merged ("Covalex" and "Covalex Independent Contractors" stay two).
- Type key: the `missionType` / broker `type` lower case without `missiontype.` (`missiontype.delivery` and
  `delivery` are one key, `delivery`). Label: the key with `_` as space, first letter upper case
  (`hauling_planetary` reads "Hauling planetary"). The strings table has no label for these keys.
- Faction name, first hit: `game-missions.factions[record].name` (`src` `game`); else the most frequent
  `contractor` of contracts whose own `standing.faction` is that record (`src` `contractor`, 12 factions on LIVE);
  else the record name without `FactionReputation_`, `Lawful_`, `Unlawful_`, split on capitals (`src` `record`,
  1 on LIVE: Wikelo).
- Item name: `game-item-tags.items[className].name`; else `game-ships.vehicles[]` by record short name
  (`displayName`); else null (5 ATLS suit variants on LIVE) and the page shows the class name, marked.
- Material name: resource -> `game-commodities.resources[name].displayName`; item -> item-tags name.

### Systems and places

- A place is a locality name (`requires.localities`: `Stanton1`, `RegionA`, `StantonAndNyx` ...) or a
  `StarMapObject` record (`requires.locations`, broker `offeredAt`).
- System of a record: `game-starmap.locations[].system`; when absent (stars, `*SolarSystem` objects) the one of
  Stanton / Pyro / Nyx its short name starts with. System of a locality: the union over its members
  (`game-contracts.localities`, broker rows `game-missions.localities`).
- Row `sy` = union over its own places and those of its subcontracts, as a bit mask: Stanton 1, Pyro 2, Nyx 4.
  0 or absent = the files state no place (656 contracts on LIVE).
- `places` table name: starmap `displayName` or `name` for records; the locality name as is for localities.

### `missions.json`

```jsonc
{
  "channel": "live", "build": "4.10.201.48085", "extracted": "2026-12-07T01:51:19.963Z",
  "counts": { "contracts": 3001, "legacy": 419, "broker": 2165, "released": 2257, "payout": 393, "calculated": 1722, "untitled": 161 },
  // string tables: rows refer to them by index
  "titles": ["Adagio Holdings in Need of Salvagers"],
  "descs": ["Following the brutal attack on Pyro ..."],
  "givers": ["Adagio Holdings"],
  "types": [["salvage", "Salvage"]],                    // [key, label]
  "gens": ["Adagio_ResourceGathering_ShipSalvage"],     // generator record names
  "factions": [["FactionReputation_Lawful_AdagioHoldings", "Adagio Holdings", "contractor"]], // [record, name, src]
  "scopes": ["FactionReputation", "Affinity"],
  "standings": [["Jr. Contractor", 800, "ReputationStanding_FactionRep_Rank1"]], // [displayName|null, minReputation|null, record short name]
  "places": [["Stanton1", 1], ["Rustville", 2]],        // [name, system bit mask]
  "items": [["carryable_1h_cy_physical_currency_scrip_merc_1", "MG Scrip"]], // [class, name|null]
  "pools": [{ "n": "BP_REWARDS_StantonHeadhuntersEasy", "w": 13,
              "b": [["6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", "5CA 'Akura'", 1]] }], // [blueprint id, name, weight]; same order as blueprints.json pools
  "tags": [[12, 40]],                                   // per completion tag: indices of the rows that grant it
  "rows": [ /* MissionRow */ ]
}
```

`MissionRow` (every key but `id`, `k`, `s` is left out when empty, false or not stated):

| Key | Type | Meaning | Source |
| --- | --- | --- | --- |
| `id` | string | Record GUID, lower case; the URL key | `contracts[].id`; `b`: `missions[].id` |
| `k` | string | Record name: `debugName`; `b`: entry short name | |
| `s` | `"c"`, `"l"`, `"b"` | Source, see the decision table | |
| `t`, `d`, `g`, `ty`, `gn` | number | Index into `titles`, `descs`, `givers`, `types`, `gens` | Text rules |
| `il` | 0 or 1 | 1 illegal, 0 lawful; absent = not stated | `illegal`; `l`, `b`: `!lawful` |
| `nr` | 1 | `notForRelease` or `workInProgress` (on `l`: either record) | |
| `sy` | number | System bit mask | Systems and places |
| `pl` | number[] | `places` indices, own places only | |
| `rw` | number | Stated payout | `results.fixedReward.reward`; `l`, `b`: `reward` |
| `rwm` | number | Stated maximum, when above 0 | `fixedReward.max`, `rewardMax` |
| `cur` | string | Currency when not `UEC` (`MER`) | `currencyType`, `currency` |
| `calc` | 1 | Calculated reward: no amount in the files | `results.calculatedReward` |
| `buy` | number | Buy-in | `buyIn` |
| `rep` | `[f, sc, amount][]` | Reputation on success | `results.reputation` without `outcomes`; `l`, `b`: first list of `repRewardsSets[repRewardsSet]` |
| `crep` | `[f, sc][]` | Calculated reputation on success: faction and scope, no amount | `results.calculatedReputation` without `outcomes` |
| `rq` | `[f, sc, lo, hi, mode][]` | Standing rules; `f` -1 = the rule names no faction (NPC reliability / fired scopes); `lo`, `hi` index `standings`, -1 = none | below |
| `cs` | `[min, max]` | Crime stat window | `requires.crimeStat`; `l`, `b`: `wantedLevel` |
| `pre` | `[tags[], count][]` | Completion tags needed: a **tag total** of `count` over `tags`; each granting row adds its own `giv` count per completion (an entry can list up to 8 tags) | `requires.completedTags[].required` + `requiredCount`, duplicates dropped |
| `ex` | number[] | Completion tags that must be absent | `completedTags[].excluded` |
| `giv` | `[tag, count][]` | Completion tags granted on success, with the count each completion adds | `results.completionTags` without `outcomes` |
| `ch` | number[] | Broker chain: rows listed under `chain.requires` (needs; their unlocks list this row) | `l`, `b`: `chain.requires` |
| `as` | number[] | Broker chain: rows listed under `chain.associated`, self left out | `l`, `b`: `chain.associated` |
| `bp` | `[pool, chance, oc?][]` | Blueprint pools; `oc` 1 = on an outcome slot other than success | `results.blueprintPools` |
| `it` | `[item, amount, choice, w, oc?][]` | Item rewards; `choice` -1 = always, else the choice group; `w` = `weighting` inside the group (0 when no group); `oc` as in `bp` | `results.items` |
| `sp` | `[scenario, points][]` | Scenario progress; `scenario` is the record name string | `results.scenarioProgress` |
| `df` | number[4] | Difficulty digits: mechanical skill, mental load, risk of loss, game knowledge | trailing digit of each `difficulty.*`; 0 when absent |
| `dl` | number | Broker difficulty | `l`, `b`: `difficulty` |
| `ttc` | number | Time to complete | `timeToComplete` |
| `once` | 1 | Once only | `availability.onceOnly` |
| `cd` | number | Personal cooldown, only when `hasPersonalCooldown` | `availability.personalCooldownTime` |
| `cdv` | number | Variation of `cd`, when above 0 | `availability.personalCooldownTimeVariation` |
| `rs` | `[time, variation]` | Generator respawn; on every `c` and `l` row, zeros kept | `respawnTime`, `respawnTimeVariation` |
| `lt` | `[time, variation]` | Offer (instance) lifetime, when stated | `lifeTime`, `lifeTimeVariation` |
| `ra` | 1, 2 or 3 | Can be accepted again: bit 1 after abandoning, bit 2 after failing; absent = neither | `availability.canReacceptAfterAbandoning`, `canReacceptAfterFailing` |
| `ab` | `[time, variation]` | Cooldown after abandoning, only when `ra` has bit 1 | `availability.abandonedCooldownTime`, `abandonedCooldownTimeVariation` |
| `sh` | 0 | Cannot be shared (absent = shareable or not stated) | `canBeShared === false` |
| `mp` | number | Max players per instance when not 1 | `availability.maxPlayersPerInstance` |
| `sub` | number | Number of subcontracts | `subContracts.length` |
| `fs` | number | Index into the file's `seen.builds`: the build it was first seen in (`c`, `l` rows in the index) | `first-seen.json` `kinds.contracts.entries[id][0]` |
| `pt` | 1 | No LIVE build has had it yet | `entries[id][1]` null or newer than the baked build |
| `vc` | [[number, string]] | Builds (index into the file's `versions.builds`, the snapshot table) where it changed, as change codes (blueprint rows too) | `$SC_GAMEDATA/snapshots`, `scripts/version_history.py`; carried over in CI |

Success rule for `rep`, `giv`, `bp`, `it`: an entry with no `outcomes`, or with slot 0 among its `outcomes`, is
read as given on success. `rep` and `giv` keep only those; `bp` and `it` keep the rest with `oc` 1 (an empty
`outcomes` list, "no slot on", is also `oc` 1).

`rq` modes: 0 = the contract's own standing window (`standing.minStanding` .. `maxStanding`); 1 = an additional
required window (`requires.reputation[]`); 2 = an excluded window (`requires.reputation[]` with `exclude`: the
player must not be inside it); 3 = strictly above `lo` (broker `GreaterThan`). Broker `requiresSets` map as:
`GreaterThanOrEqualTo` -> mode 1 with `lo`; `EqualTo` -> mode 1 with `lo` = `hi`; `LessThanOrEqualTo` -> mode 1
with `hi`; `GreaterThan` -> mode 3. Read every optional field with `.get`: one PTU `standing` has no
`maxStanding`, some `requires.reputation` rows have neither.

`tags`: completion tags are unnamed GUIDs. The baker numbers every tag that appears in `pre`, `ex` or `giv` and
writes, per tag, the indices of the rows whose `giv` has it (LIVE: 136 tags, 88 of the 91 needed ones have a
granter, median 2 granters, up to 25).

Row order: released first, then by giver, title, `k` (stable; the page sorts anyway). `tags` and nothing else
refers to rows by index.

### `blueprints.json`

```jsonc
{
  "channel": "live", "build": "4.10.201.48085", "extracted": "...",
  "counts": { "blueprints": 1634, "awarded": 703, "pools": 127, "missions": 794, "obtain": true }, // obtain: game-item-obtain was read (alt present)
  "types": ["Shield", "Torso"],                  // product type labels
  "makers": [["BEHR", "Behring"]],               // [code, name]
  "slots": ["Shell", "Field Array"],             // recipe slot labels
  "mats": [["Iron", 0, "Iron"], ["Glacosite", 1, "harvestable_mineral_1h_glacosite"]], // [name, 0 resource | 1 item, key]
  "givers": ["Headhunters"],
  "pools": [{ "n": "BP_REWARDS_StantonHeadhuntersEasy", "w": 13, "b": [[0, 1]] }],   // [row index, weight]
  "missions": [{ "id": "63550989-f035-4dc6-a8f6-c6f5c8482c33", "k": "Adagio_Salvage_Nyx_Intro",
                 "t": "Adagio Holdings in Need of Salvagers", "g": 0, "sy": 4, "il": 0,
                 "p": [[88, 1]] }],               // [pool index, chance, oc?]; il / nr / g / sy left out when empty
  "rows": [ /* BlueprintRow */ ]
}
```

`missions[]` holds only the contracts with at least one blueprint pool (794 / 839), `t` inline (null when
untitled), same `id` as in `missions.json`, `p` equal to that row's `bp`. A blueprint listed twice in a pool (2 pools) is one entry with the
weights added. `pools[].w` is the sum of weights.

`BlueprintRow`:

| Key | Type | Meaning | Source |
| --- | --- | --- | --- |
| `id` | string | Blueprint record GUID, lower case; URL key and owned-list key | `blueprints[].id` |
| `k` | string | Record short name (`BP_CRAFT_SHLD_BEHR_S03_5CA_SCItem`) | `recordName` |
| `n` | string | Name | `displayName`, else `name` |
| `nn` | 1 | The blueprint gives no display name (4 LIVE): `n` is the crafted item's name, else the record name (all 4 today) | |
| `kd` | string | `ship-component`, `ship-weapon`, `fps-weapon`, `fps-ammo`, `armor`, `mission-item`, `other` | prior art `kind_of` on `category` + item-tags (PTU category `Utility` -> `other`) |
| `ty` | number | `types` index | prior art `type_label` on item-tags `type` |
| `cl` | string | Armour class `Light`, `Medium`, `Heavy` | item-tags `subType`, armour only |
| `sz` | number | Size | `category` suffix `S<n>`, else item-tags `size` |
| `gr` | number | Grade | item-tags `grade` (214 rows) |
| `mf` | number | `makers` index | item-tags `manufacturerCode`, else `manufacturer` (items with source "blueprint"); name from any item's `manufacturerName` for the code, else `game-manufacturers.json`, else the code. Absent only when the item states no maker (44 on 5.0.205) |
| `ct` | number | Craft time, seconds | `tiers[0].craftTimeSeconds` |
| `r` | `[slot, mat, qty, minQ][]` | Recipe: one entry per slot (with `rx`: per leaf, entries sharing a slot are alternatives); `qty` SCU for a resource, units for an item; `minQ` 0 = none stated | `tiers[0].costs[0].options[]` |
| `pick` | number | Choose this many of the slots (3 rows LIVE, 4 PTU: 2 of 3) | root `count` when below the option count |
| `rx` | 1 | Recipe tree is not the regular shape (1 PTU row): `r` lists every leaf, the page says alternatives are not expanded | |
| `alt` | number | Other sources of the crafted item, bit mask: 1 loot, 2 worn by an NPC, 4 Wikelo trade, 8 contract item award | `game-item-obtain.items[produces]` keys `loot` or `otherTables` (1), `wornBy`, `wikelo`, `contractAwards` |

Regular recipe shape (1,634 of 1,634 LIVE, 1,720 of 1,721 PTU): exactly one tier; its `costs` is one `choice`
labelled `ASPECTS`; each option is a `choice` with `count` 1 and one option, a `resource` (`scu`) or an `item`
(`quantity`). Unknown keys on cost nodes (`slot`, `modifiers`) are ignored. Rows sorted by name, then id.

## TypeScript layout

`src/shared/channels.ts`: `ChannelBase` gains `"missions" | "blueprints"` (integrator).

`src/contracts/data.ts` (shared by both pages; no DOM, no React; node tests import it). As built:

- Types: `SystemName`, `MissionSource`, `FactionEntry`, `StandingEntry`, `PlaceEntry`, `ItemEntry`, `MissionRow`,
  `MissionPool`, `MissionsData`, `BlueprintKind`, `BlueprintRow`, `BlueprintPool`, `BlueprintMission`,
  `BlueprintsData`, `AwardClass` (`"sure" | "pool" | "chance" | "other"`), `Award` (`{ cls, chance, share, size }`),
  `HasKind`, `MissionFilter`, `MissionIndex`, `BlueprintSource`, `BlueprintIndex`, `BlueprintFilter`, `SortDir`.
- Guards: `isMissionsData(j)`, `isBlueprintsData(j)` (arrays checked with `Array.isArray`; used after fetch).
- Text: `fold(s)`, `words(q)`, `matches(haystack, words)` (ported from prior art `finder.ts`; no separate `text.ts`).
- Systems: `SYSTEMS`, `SYSTEM_BIT`, `systemsOf(mask)`, `systemMask(names)`. `RQ_MODE` names the `rq` modes.
- Awards: `award(chance, weight, poolWeight, size, oc?)` (`other` when `oc`; `sure` when chance >= 1 and size 1;
  `pool` when chance >= 1; else `chance`; `share` = weight / poolWeight), `awardRank(a)` (0..3), `awardOdds(a)`
  (chance x share), `oddsText(a)` ("Guaranteed", "1 of 13", "25 % x 1 of 6", "other outcome").
- Cross-links: `missionsHref({ m?, bp?, giver?, channel? })`, `blueprintsHref({ bp?, m?, giver?, channel? })`
  (`channel` left out for `live`).
- Missions decode: `missionTitle(d, r)` (`{ text, untitled }`, record name when untitled), `missionGiver`,
  `missionType`, `factionSlug(record)`, `missionFactions(r)`, `repGain(r)`, `minRep(d, r)`, `needsStanding(d, r)`,
  `standingLabel(d, lo, hi, mode)`, `missionBlueprintIds(d, r)`, `poolAwards(d, r)`, `missionSearchText(d, r)`.
- Missions joins: `indexMissions(d)` -> `{ d, byId, bpIds, byBlueprint, needs, unlocks }` (`needs[row][preEntry]` =
  granting rows; `unlocks[row]` = rows needing a tag it grants).
- Missions filter: `MISSION_FILTER` (defaults = the URL defaults), `missionMatches(ix, i, f)`,
  `filterMissions(ix, f)` -> row indices.
- Blueprints decode: `KINDS`, `kindLabel`, `ALT_SOURCES`, `altSources(mask)`, `recipeText(d, r)`,
  `craftTime(seconds)`, `blueprintSearchText(d, r)`.
- Blueprints joins: `indexBlueprints(d)` -> `{ d, byId, missionById, sources, missionRows, givers }` (`sources[row]`
  sorted surest first, then odds, then title); `bestAward(ix, i)`.
- Blueprints filter: `BLUEPRINT_FILTER`, `blueprintMatches(ix, i, f, owned)`, `filterBlueprints(ix, f, owned)`.
- Table helpers: `sortBy(rows, key, dir)` (stable, empty values last both ways), `pageOf(rows, limit)` ->
  `{ rows, more }`.

The page `model.ts` files below build their views, columns and facets on these and do not re-implement them.

`src/missions/`:

- `model.ts`: `MissionView` (decoded row: title, untitled flag, giver, type, systems, payout, repGain, minRep,
  standing label, blueprint and item counts) and `buildRows(ix)`; `COLS`, `colDef`, `sortRows` (on `sortBy`);
  `facets` (givers, factions, types present). Index, filter, paging and odds come from `src/contracts/data.ts`.
- `state.ts`: `MissionsState`, `DEFAULT`, `LS_KEY = "lab:missions:v1"`, `Saved`, `parseState(search, saved)`,
  `toQuery(st)`.
- `App.tsx`, `Controls.tsx`, `Details.tsx`, `main.tsx`.

`src/blueprints/`:

- `model.ts`: `BlueprintView`, `buildRows(ix, owned)`; `COLS`, `colDef`, `sortRows`; `facets(rows)`. `KINDS`,
  `kindLabel`, the index, filters, `recipeText`, `craftTime` come from `src/contracts/data.ts`.
- `owned.ts`: `OWNED_KEY = "lab:blueprints:owned:v1"`, `loadOwned(): Set<string>`, `saveOwned(set)`,
  `toggleOwned(set, id): Set<string>` (ids are record GUIDs, the same on LIVE and PTU, so one list serves both).
- `state.ts`: `BlueprintsState`, `DEFAULT`, `LS_KEY = "lab:blueprints:v1"`, `Saved`, `parseState`, `toQuery`.
- `App.tsx`, `Controls.tsx`, `Details.tsx`, `main.tsx`.

Entry files `missions.html`, `blueprints.html` copy `map.html` (title, description, `/src/<page>/main.tsx`);
`main.tsx` copies `src/ranking/main.tsx`.

## URL state

Defaults are left out of the query; `channel` is left out for `live`. Lists are comma separated.

`missions.html`:

| Param | Values | Default |
| --- | --- | --- |
| `channel` | `live`, `ptu` | `live` |
| `q` | search text | "" |
| `giver` | giver name | "" |
| `faction` | faction record without `FactionReputation_` | "" |
| `type` | type key | "" |
| `sys` | `Stanton`, `Pyro`, `Nyx` (any of) | none |
| `law` | `lawful`, `illegal` | any |
| `pay` | minimum stated payout, integer; implies stated payout only | 0 |
| `paid` | `1`: rows that state a payout | off |
| `norep` | `1`: rows with no standing rule above 0 reputation | off |
| `has` | any of `bp`, `item`, `rep` (all must hold) | none |
| `src` | `c` (contracts, `c` + `l`), `b` (broker entries), `all` | `c` |
| `dev` | `1`: include unreleased | off |
| `bp` | blueprint id: only rows whose pools hold it | "" |
| `m` | row id: detail sheet open | "" |
| `sort`, `dir` | column key; `asc`, `desc` | `giver`, `asc` |

`blueprints.html`:

| Param | Values | Default |
| --- | --- | --- |
| `channel`, `q`, `sort`, `dir` | as above | sort `name`, `asc` |
| `kind` | any of the `BlueprintKind` values | none |
| `type` | type label | "" |
| `size` | sizes | none |
| `mfr` | maker code | "" |
| `mat` | material name | "" |
| `from` | `mission` (a contract awards it), `none` (no contract does) | any |
| `giver` | giver name: blueprints its contracts award | "" |
| `own` | `owned`, `missing` | all |
| `m` | mission id: only blueprints that contract awards | "" |
| `bp` | blueprint id: detail sheet open | "" |

As built, both pages keep the whole view in localStorage (`lab:missions:v1`, `lab:blueprints:v1`) except the
link-only parts (`m` and `bp` on both pages). A URL that only opens a row (`m` on Missions, `bp` on Blueprints, with
or without `channel`) opens it on top of the saved view. A URL that sets anything else is a whole shared view: saved
filters are not mixed in, and it is not written to localStorage until the user changes something, so following a
link never overwrites the saved view. A bare URL restores the saved view. The owned list is its own key,
`lab:blueprints:owned:v1` (`{v: 1, ids: [...]}`, lower-case GUIDs, shared by LIVE and PTU). An unknown `m` / `bp` on the loaded channel shows an `Alert` ("not in this
build") and no sheet.

## Layout

As built (differs from the plan below in placement, not in content): filters sit in a left rail (a `Sheet` opened
from the AppBar below 900px) instead of `FilterBar` rows; from 1280px the detail is a right-hand panel, below that a
right-side `Sheet`. Missions shows 200 rows first then "Show 300 more"; Blueprints 300. Both have a load-error
`Alert` with Retry, an alert for an unknown `m` / `bp`, and the "How to read this" caveats card.

Both pages follow `src/ranking/App.tsx`: `TooltipProvider` > `AppBar` (page id, title, `version` from
`useChannels`, `summary` "N of M", actions Copy link + Reset) > `PageShell` (banner `Alert` on a failed load) >
`Card`s. Fetch in `useEffect` with `AbortController`, primitive deps (`file`), a per-file cache in a ref,
`isMissionsData` / `isBlueprintsData` before use. Filter state through `useDeferredValue`. Tables render
`pageOf(rows, limit)` with a "Show 300 more" `Button` under the table (2,000+ rows otherwise).

Missions:

- `Card` "Contracts": `FilterBar` 1: `TextInput` search, `Combobox` giver, `Combobox` faction, `Combobox` type,
  system `Button` toggles, `SegmentedControl` law (any / lawful / illegal). `FilterBar` 2: `Checkbox` states a
  payout, `NumberField` minimum payout, `Checkbox` no standing needed, `Checkbox` blueprints / items / reputation,
  `SegmentedControl` source, `Checkbox` include unreleased; summary slot: Clear filters. An active `bp` filter shows
  as a removable `Tag` row ("awards: <blueprint name>").
- `DataTable`, `presorted`, `onRowClick` opens the sheet. Columns: Title (sticky; untitled rows show `k` in mono
  with a dashed `Tag` "record name"; `Tag` "unreleased", `Tag` "broker"), Giver, Type, System (`Tag` per system,
  `Dash` when none), Law (`Tag` nominal "lawful" / critical "illegal"), Payout (number + aUEC; "calculated" in
  muted text with the caveat as help; `Dash` when nothing is stated), Rep (sum of positive `rep` amounts, title
  lists each), Standing (lowest standing name of mode 0, else mode 1), Blueprints (distinct count; `Tag` "sure" when
  any award is `sure`), Items (count). `empty`: `EmptyState` with Clear filters.
- `Sheet` (side right, title = row title): description; `SectionHeading` Offer (giver, type, law, places, source,
  shareable, once only, cooldown, time to complete, max players, difficulty digits); Requirements (standing rules
  per mode, crime stat, buy-in, needed contracts as buttons that switch `m`, "must not have completed"); Rewards
  (payout, reputation rows faction / scope / amount, items with choice groups, per pool: chance and each blueprint
  as a link with `oddsText`); Unlocks (rows from `unlocks`); Records (`k`, generator, id in mono).
- `Card` "How to read this": `DefList` of the caveats, `tag: "data"` or `"hypothesis"` as in the TTK glossary.

Blueprints:

- `Card` "Blueprints": `FilterBar` 1: search, kind `Button` toggles, `Combobox` type, size `Button` toggles,
  `Combobox` maker, `Combobox` material. `FilterBar` 2: `SegmentedControl` source (any / from a contract / no
  contract), `Combobox` giver, `SegmentedControl` owned (all / owned / missing), Clear filters. An active `m`
  filter shows as a removable `Tag` row ("awarded by: <contract title>").
- `DataTable`: Owned (`Checkbox`, not sortable), Name (sticky, opens the sheet), Kind, Type, Size, Maker, Craft
  time, Materials (`recipeText`: "Iron 1.2 SCU · Corundum 1.9 SCU · Glacosite x170"), Contracts (count + best
  award: `Tag` nominal "sure", info "pool", warning "chance"; `Dash` when none).
- `Sheet`: recipe table (`Table` primitives: slot, material, amount, min quality; a line "choose 2 of 3" for
  `pick`); craft time; Sources: per giver a list of contracts (title link to `missionsHref({ m })`, systems,
  `oddsText`), "Open all in Missions" (`missionsHref({ bp })`); other sources from `alt` as `Tag`s; record names.
- `Card` "How to read this": `DefList` of the caveats.

No new primitives and no new colours: only `src/ui` components and their existing tones.

## Data caveats printed on the page

Missions ("How to read this"):

1. Payout: most contracts use a calculated reward. The game files carry no amount for it, so the column says
   "calculated". Amounts shown are stated ones only (fixed rewards and broker entries).
2. Broker entries are older mission records no contract generator points at. The files do not say whether the
   game still offers them. Hidden unless the source filter includes them.
3. Rewards are those on the first outcome slot of a result, read as success. The five outcome slots are not named
   in the files; a pool or item on another slot is marked "other outcome".
4. Times (time to complete, respawn, cooldowns, offer lifetime) are the files' numbers. No unit is stated; the
   values fit minutes. How a variation is applied and what starts the respawn clock are not stated; the page writes
   `time ± variation` and reads respawn as the wait before the board offers the contract again.
5. Places: when a contract lists several localities or locations the files do not say whether all or any apply.
   The system filter matches any; places of location variants (subcontracts) count. A row with no system states
   no place.
6. Needed contracts come from completion tags, which have no names. `requiredCount` is a tag total, and each
   granting contract adds its own count per completion: the page says "Needs a completion count of N" and shows
   "+count" beside each granter ("one completion" only when the total is 1 and every granter adds 1). Broker
   `chain.requires` entries are listed as "required first"; whether all or any is needed is not stated.
7. Text in square brackets is filled in by the game at run time. A row shown by its record name has a title the
   game builds entirely at run time.
8. Blueprint odds are chance x weight / pool weight. That assumes one draw per award, which the files do not
   state.
9. Faction names marked "from contractor" or "from record" are not stated as faction names in the files.
10. Standing rules: the contract's own window, extra required standings and excluded ones are shown as stated;
    which layer wins when a handler and a contract disagree is an assumption of the dataset (contract first).
11. Unreleased rows (`notForRelease`, `workInProgress`) are developer or test content, hidden by default.

Blueprints ("How to read this"):

1. Recipes: every record has one tier. Amounts are SCU for refined resources and units for items; minimum quality
   is shown where the files state one.
2. "No contract awards it" means no contract in the files names a pool with this blueprint. Other sources
   (starter set, scenario rewards) are not in the published data.
3. Odds as caveat 8 above. "Sure" = the pool is awarded at 100 % and holds only this blueprint; "pool" = awarded at
   100 %, one of several.
4. Three blueprints on LIVE need 2 of their 3 slots; the page says so. A recipe with alternatives is marked, not
   expanded.
5. What material quality does to the crafted item is not on this page.
6. The owned list stays in this browser.

Both pages show the channel label and build in the AppBar note and the card description.

## Tests

Plain node scripts with the `ok()` helper, added to the `test` chain in `package.json`:

- `tests/contracts.test.ts` (built; both channels, baked files; also checks every regular recipe against the source
  `game-blueprints.json` when `SC_GAMEDATA` or `../sc-gamedata` is there, the mission and blueprint filters
  against hand counts, and the blueprint <-> contract join both ways): build stamp format and equal builds across the two
  files of a channel; row ids unique; every index in every row is inside its table; no string contains
  `~mission(`, `<EM` or starts with `@`; no title is a lone `[placeholder]`; `counts` match the rows; every `bp`
  pool index resolves and every blueprint id in `missions.json` pools exists in `blueprints.json` rows; every
  `blueprints.json` `missions[].id` exists in `missions.json` rows with `s` `c`; pool `w` equals the sum of
  weights; `sy` within 0..7; `l` rows all have `rw`; file sizes under 4 MB; `systemsOf` / `systemMask` round trip;
  `award` classes (`sure` needs size 1 and chance 1, `other` on `oc`); `missionsHref` / `blueprintsHref` shapes.
As built the page tests are `tests/missions_state.test.ts` (state and model, 64 checks) and
`tests/blueprints_state.test.ts` (state, owned, model, 97 checks); the needs / unlocks inverse check lives in
`tests/contracts.test.ts`. The planned names were:

- `tests/missions.test.ts`: `buildRows` length equals rows; default filters give only released `c` + `l` rows;
  each filter (giver, faction, type, sys, law, pay, paid, norep, has, src, dev, bp) against a hand count from the
  raw rows; `sortRows` nulls last; `needs` / `unlocks` are inverse; `parseState(toQuery(st))` round trip and
  defaults give an empty query; `pageOf` limits.
- `tests/blueprints.test.ts`: sources sorted surest first; `from=none` count equals `blueprints - awarded`; `m`
  filter equals the pool union of that contract; material and kind filters against hand counts; `recipeText` of
  a known row; `toggleOwned` and the owned filter; state round trip.
- `tests/pages.test.ts`, `tests/channels.test.ts` keep passing (integrator adds the registry rows, the html files
  and the vite inputs together).

Gates: `npx tsc --noEmit` clean; the three tests pass on both channels' baked files.

Baked sizes (2026-12-19): `missions.json` 2,146 KB, `missions-ptu.json` 2,348 KB, `blueprints.json` 498 KB,
`blueprints-ptu.json` 526 KB.

## Integration (integrator only)

Done as listed. The registry blurbs, `tests/pages.test.ts` checks (group after "On foot", entries after `kit`, both on
the nav row), README page list, bake commands and code map, and the truth note
[missions-and-blueprints](../../missions-and-blueprints.md) came with it. Page-id and channel casts the builders left
in the two `App.tsx` files are gone.

- `src/ui/pages.ts`: new group `"Missions and crafting"` in `GROUPS` after `"On foot"`; entries
  `{ id: "missions", label: "Missions", href: "./missions.html", group: "Missions and crafting", blurb: ... }` and
  `{ id: "blueprints", label: "Blueprints", href: "./blueprints.html", group: "Missions and crafting", blurb: ... }`
  after `kit`.
- `vite.config.ts` inputs `missions`, `blueprints`; `src/shared/channels.ts` `ChannelBase`; `package.json` scripts
  and test chain; `README.md` page list.
- `.github/workflows/data-sync.yml`: one step "Bake missions and blueprints data" running
  `build_contracts.py --channel "$CH"`, skipped with a notice when the dump lacks a required input, then the build
  check on `public/missions*.json`; add the six files to `git add`. As built the step also falls back like the kit
  step: if the baker exits non-zero it warns, restores the six committed files and lets the other bakes ship; a
  build stamp that differs from the dump's is a warning, not a failure.

## Review fixes (2026-12-19)

Two reviews of the built pages; what changed in behaviour:

- Baker: completion counts worded as tag totals (above); broker `chain` baked (`ch`, `as`); broker giver from
  `giverRecord`; `calculatedReputation` baked (`crep`, counts for has=rep, shown as "calculated"); faction-less
  broker requirements kept (`f` -1); maker from `manufacturer` too; any `~token(` resolved; payout filter and
  `counts.payout` = a stated reward or maximum above 0.
- Blueprints: unreleased contracts no longer count towards the Contracts column, award tag, source / giver filters
  or `counts.awarded`; they show as "+N unreleased" and `counts.awardedUnreleased`. "Open all in Missions" carries
  `dev=1` when unreleased contracts hold the blueprint. Contracts column moved after Owned. A failed channel switch
  keeps the shown data (same pattern as Missions). The owned tick's sr-only label stays inside the table frame (it
  used to stretch the page by thousands of pixels).
- Missions: filter option counts follow the source / unreleased settings; the side panel only shows with a
  selection, has a Close button, closes on Escape and returns focus to the row (the Sheet too).
- Both: link-only parameters are not saved; a shared link is not saved until changed; a linked row is mounted,
  selected and scrolled into view; filter values from a link the view lacks are offered and marked; duplicate
  titles in contract lists carry their record name.
- Data: LIVE rebaked from the published 5.0.205.33738 dump (the build the other pages use); its strings are name
  keys only, so LIVE has no descriptions and the page says so (`missions.json` `redacted`).

## Open questions

- Is the group "Missions and crafting" right, and should `crafting` and `wikelo` (unified-lab rows 9 and 18,
  today "Ships and builds") move into it?
- Default channel: LIVE, as on every other page. crafting-bom proposes PTU as default while 5.0 is in testing.
- Broker entries: keep them behind the source filter, or drop them once it is known whether the game still
  offers them?
