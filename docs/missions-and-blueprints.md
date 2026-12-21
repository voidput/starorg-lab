---
title: "Missions and blueprints: data pipeline and files"
tags: [docs, missions, blueprints, data]
updated: 2026-12-20
---

# Missions and blueprints: data pipeline and files

Two Lab pages share one baker and one data module:

- `missions.html` (Missions): every contract the game files define, with giver, type, system, lawful flag, payout
  where the files state one, standing needed, reputation earned, items and blueprint pools awarded, and the
  contracts it needs or unlocks.
- `blueprints.html` (Blueprints): every crafting blueprint with its recipe, craft time, the contracts whose reward
  pools can award it (with odds), other sources of the crafted item, and an owned list kept in the browser.

Design and decisions: [missions-and-blueprints spec](plans/specs/missions-and-blueprints.md) (status done).

## Pipeline

```
sc-gamedata data/ (LIVE) or data-ptu/ (PTU)
  game-contracts, game-missions, game-blueprints, game-reputation, game-strings-english,
  game-item-tags, game-commodities, game-starmap, game-ships   (required)
  game-item-obtain                                             (optional: other sources of an item)
  game-manufacturers                                           (optional: maker names for bare codes)
        |
        v  scripts/build_contracts.py [--channel ptu]   (uv run; SC_GAMEDATA, default ../sc-gamedata)
        |
public/missions.json   public/missions-ptu.json   public/missions-channels.json
public/blueprints.json public/blueprints-ptu.json public/blueprints-channels.json
        |
        v  src/contracts/data.ts   (types, guards, joins, filters, award odds, cross-link hrefs; no DOM)
        |
src/missions/  (missions.html)        src/blueprints/  (blueprints.html)
```

Commands: `npm run bake:contracts` and `npm run bake:contracts:ptu`. Each run rewrites that channel's two files and
refreshes both channel indexes. A rebake of the same input is byte-identical.

The baker refuses to write (exits non-zero) when:

- a required input is missing, or the `_build` stamps of the inputs differ;
- any display string still holds a run-time token (`~name(` or `~name[`, any name), `<EM` or a leading `@` (raw loc
  keys and markup are never shipped);
- a broker chain links to an entry that is not a row;
- a legacy contract's broker entry or a pool's blueprint is not in its source file;
- an output file would be over 4 MB.

## What the baker joins

- Rows come from three sources: `c` (a contract), `l` (a legacy contract joined 1:1 with its broker entry), `b` (a
  broker entry no contract points at). The page shows `c` + `l`, released only, by default.
- Text: loc keys are resolved case-insensitively against `game-strings-english.json`, trying the `,P` variants;
  any run-time token `~name(Arg|Part)` (`~mission(`, `~serviceBeacon(`, the files' `~~mission(` typo) becomes
  `[arg words]` and markup is dropped; developer filler (`<= PLACEHOLDER =>`) counts as no text. Untitled rows show
  their record name, marked as such.
- Givers: the broker entry's `giver` / `giverKey` text, else the name of its `giverRecord` in `game-missions`
  `givers{}` (when the giver text is a run-time token). Givers that differ only in case are merged (the more frequent
  spelling wins).
- Prerequisites: `requires.completedTags` -> `pre: [[tags], requiredCount]`. `requiredCount` is a **tag total**:
  each granting contract adds its own `results.completionTags[].count` (`giv`) per completion, so one completion of a
  contract that adds 570 meets a total of 500. Broker `chain.requires` / `chain.associated` -> `ch` / `as` (row
  indices); `ch` counts in Needs / Unlocks, `as` is shown as "same broker chain".
- Reputation: stated amounts -> `rep`; `results.calculatedReputation` -> `crep: [[faction, scope]]` (no amount;
  counts for the has=rep filter). Broker requirements with no faction (NPC reliability / fired scopes) keep faction
  index -1 and show the scope.
- Added in (both pages): the baker joins `first-seen.json` of `voidput/sc-gamedata-dumps` (root of `main`;
  `$FIRST_SEEN`, else `$SC_GAMEDATA/first-seen.json`; optional, a bake without it carries no versions and says so).
  File `seen = {builds: [[build, version, channel]], base, baseV}` (builds in version order, only those used), row
  `fs` = index of the build it was first seen in, `pt` 1 = no LIVE build has had it yet. A row first seen in the
  oldest build (`fs === base`) was added at or before it: shown as `≤ 4.10`, never "added in". Builds newer than the
  baked one are ignored. `addedOf` / `addedText` / `addedVersions` in `src/contracts/data.ts`. Both pages: Added
  column (Missions: wide table only; Blueprints: when it fits), More filters "Added in" (`added=5.0`), Sort "Added
  in" (`sort=added`), a line in the detail; Missions cards tag `added 5.0`. LIVE 5.0.205.33738: 396 contracts and 87
  blueprints added in 5.0, 27 blueprints in 4.10. `data-sync.yml` fetches the index and sets `FIRST_SEEN`.
- Reputation per faction (no bake change: `rep` already holds every success entry): an entry in the `Guild` scope
  is the guild's part, the rest the company's (`MissionView.guildRep` / `ownRep` / `repParts`). The table, cards and
  ladder show `G +150 ≠ +175` (≠ when the two differ, · when they match), the detail lists each faction with a
  "guild and company amounts differ" tag. More filters has Guild (`guild=mercenary`), Sort has Guild reputation and
  Company reputation (`sort=guildrep|ownrep`). LIVE: 278 released contracts pay a guild (Industrial 111, Mercenary
  85, Transport 76, Science 6).
- Timers (contracts only; broker entries state none): `rs` respawn and `lt` offer lifetime as `[time, variation]`,
  `cd` / `cdv` personal cooldown and its variation (only with `hasPersonalCooldown`), `ra` re-accept bits (1 after
  abandoning, 2 after failing), `ab` abandon cooldown (only when it can be accepted again after abandoning). The
  detail's Timers section shows them as `time ± variation min`; the Sort select has Respawn. A folded set whose
  variants state other timers says so (39 of 309 sets on LIVE).
- Makers: the crafted item's `manufacturerCode`, else its `manufacturer` (items with source "blueprint" carry only
  that); the name from any item's `manufacturerName` for that code, else `game-manufacturers.json`, else the code.
- Unreleased contracts (`notForRelease` / `workInProgress`) stay in both files, flagged `nr`. On Blueprints they do
  not count towards the Contracts column, its award tag, the source / giver filters or `counts.awarded`
  (`counts.awardedUnreleased` = blueprints only unreleased contracts can award); the table adds "+N unreleased".
- Payout filter / `counts.payout`: a stated reward or stated maximum above 0.
- Blueprints: contract `results.blueprintPools` -> `game-blueprints` reward pools -> blueprint. Only pools a
  contract names are baked, sorted by name, and `pools[i]` is the same pool in both files of a channel.
- Systems: a bit mask per row (Stanton 1, Pyro 2, Nyx 4) from its places and those of its subcontracts; 0 means
  the files state no place.

## Files (as baked from LIVE 5.0.205.33738 and PTU 5.0.205.26720)

LIVE comes from the published dump (`voidput/sc-gamedata-dumps` tag `5.0.205.33738-r1`, the build the other pages
use). Its `game-strings-english.json` is limited to name keys (`_redacted`), so LIVE has no description text and more
rows fall back to their record name; the baker copies that note into `missions.json` as `redacted` and the page says
so instead of "the files give no description". PTU comes from a full local extract. The PTU build is older than LIVE,
so `useChannels` treats it as stale and hides the switch until a newer PTU is baked.

| File | LIVE | PTU |
| --- | --- | --- |
| `missions*.json` rows | 5,559 (3,394 contracts, 419 legacy, 2,165 broker; 2,497 released; 525 untitled) | 5,559 (3,394 / 419 / 2,165; 2,497 released; 234 untitled) |
| `missions*.json` size | 1.5 MB (no descriptions) | 2.4 MB |
| `blueprints*.json` rows | 1,721 (762 awarded by a released contract, 38 more only by unreleased ones, 166 pools) | same counts |
| `blueprints*.json` size | 0.52 MB | 0.52 MB |

Channel index (`*-channels.json`): `[{id, label, file, build}]`, read by `useChannels("missions" | "blueprints")`.
The full field list of both files is in the spec, sections `missions.json` and `blueprints.json`.

## Pages, state and links

- URL holds the whole view (defaults left out, `channel` left out for LIVE). localStorage holds the last view
  (`lab:missions:v1`, `lab:blueprints:v1`) without the link-only parts (Missions: `m`, `bp`; Blueprints: `bp`, `m`).
  A URL that only opens a row (`?m=` on Missions, `?bp=` on Blueprints, with or without `channel`) opens it on top
  of the saved view; any other parameter makes it a shared view that wins outright. A shared view is not written to
  localStorage until the user changes something, so following a link never overwrites the saved view.
  Owned blueprints: `lab:blueprints:owned:v1`, one list for both channels.
- A row opened from a link is shown selected and scrolled into view (Missions: the windowed list scrolls to it).
- Missions filter options count the rows under the current source / unreleased settings and leave out values with
  none; a value from a link that the view lacks is offered first, marked "not in this view" (Blueprints: "not in
  this build").
- A failed channel switch keeps the shown channel's data, puts the switch back and shows a dismissible alert (both
  pages); labels and links follow the data shown.
- Cross-links (built by `missionsHref` / `blueprintsHref` in `src/contracts/data.ts`, channel carried along):
  - `missions.html?bp=<blueprint id>`: contracts whose pools hold that blueprint (with `dev=1` when unreleased
    contracts hold it too, so the list matches the blueprint's detail).
  - `missions.html?m=<row id>`: that contract's detail.
  - `blueprints.html?bp=<blueprint id>`: that blueprint's detail.
  - `blueprints.html?m=<row id>`: the blueprints that contract can award.
- An unknown `m` / `bp` on the loaded channel shows an alert, not a detail.

### Missions page

Built like the Codex app's Blueprints screen from the [list kit](ui-kit.md); logic in `src/missions/model.ts`
(row views with their search text, filters and chip counts, sorts, variant sets, groupings, chains and steps, the
ladder, card rows), state in `state.ts`, views in `TableView.tsx`, `CardsView.tsx`, `LadderView.tsx`, finder bar in
`Controls.tsx`, detail in `Details.tsx`.

- Search (`/` focuses, Escape clears, Down moves into the list): every word must be in the contract's title, record,
  giver, factions, type, places, systems, or the names of the blueprints and items it awards. Matches are marked.
- One filter row for every view: Type chips (the six biggest with a count, `+N more` for the rest; types with a
  zero count come after every non-zero one, dimmed: `typeChips`), System, Law and Rewards
  (Blueprints / Items / Reputation / States a payout, all must hold) chips with counts; each chip counts what it
  gives with the other chip groups applied. Then Group by (None, Giver, Type, System, Faction, Standing needed,
  Chain), Sort (Contract, Giver, Type, System, Payout, Reputation, Standing needed, Blueprints, Difficulty, Est.
  time) and its direction, More filters (giver, faction, most reputation needed, no standing needed, minimum payout,
  source, unreleased) and Clear filters (always shown, disabled when nothing is set; keeps the search, sort,
  grouping, view, variant folding, open contract). The tools row has the same order on both pages: Group, Sort,
  Collapse all, More filters, Clear filters. With nothing listed the empty state offers Clear search and / or Clear
  filters. Below 640 px the finder is the search, the view picker and one "Filters (n)" button that opens every
  chip row, Fold variants, Group, Sort and the More filters fields in a Sheet, so the list starts near the top.
- Fold variants (`vars=0` turns it off): contracts with the same title, giver and type that also need the same
  standing, pay the same reputation, award the same blueprints and items and have the same prerequisites and chain
  step (`MissionView.vsig`) become one entry (×N), so a set differs only by system, place, record or payout (the
  row shows the payout range; when est. time or difficulty differ across the set, the row's title, the detail facts
  and each variant line show the range and each variant's own values: `varRange`, `diffRanges`); a set never spans
  two groups. 2,497 released LIVE contracts fold into 1,477 entries.
  The ladder's ranks therefore hold exactly the contracts that need that standing, and a rank's reputation is its
  standing's.
- Groups fold per grouping (`lab:missions:fold:<group>` in localStorage), Collapse all / Expand all; while searching,
  a notice counts matches in folded groups. The column the grouping names is left out of the table.
- Views (`view=table|cards|ladder`): a windowed grouped table (compact columns with the detail open or below
  1440 px, so 1280 px needs no sideways scroll; payout ranges in full, `≤max` in compact columns with the range in
  the title; below 640 px only Contract and Rewards, the title taking the width left and wrapping to two lines;
  ×N lists the variants under their row, its button 44 px tall on touch); every list fills the
  window below the finder bar (`src/ui/useFillHeight.ts`); windowed cards; a ladder for
  one giver (or the faction filter): no-standing contracts, then one scale per faction and reputation scope with its
  ranks by reputation, then the giver's chains as steps. Reputation scopes read as words
  ("Bounty Hunters Guild · Bounty Hunter", not the record's `BountyHunter_...`).
- A contract with no title shows a name derived from its record (`src/contracts/names.ts readableRecord`: split on
  `_` and camelCase, the giver's prefix dropped, title case, parts joined with " · "), in italics with a tooltip
  saying so; the detail shows the raw record and search still matches it. Nothing is invented: only the record's
  own words are used. With no giver picked the ladder lists givers to pick.
- Detail (kit DetailPanel): facts (giver, type, payout or "calculated", reputation, standing needed, law, systems and
  places, difficulty, est. time, cooldown, once only), description, variants, requirements, unlocks, rewards with the
  Blueprints page's award tags (Guaranteed / From a pool / By chance), odds and pool size, each blueprint linking to
  Blueprints, items, records. The title is shown once and wraps. A filter change that hides an open contract the
  list showed closes it (`state.ts closesOpen`); a link may open a hidden one, which says so and offers to clear
  what hides it (search and / or filters). Focus stays in the list when a row opens.
- URL: the old parameters still parse (`type=` takes one or several keys, comma separated; `sort=law|items` still
  sort); new ones: `group` (`none` for no grouping), `view`, `vars`, `maxrep`, `sort=diff|time`. A shared link
  keeps the visitor's saved view (Table / Cards / Ladder) unless it sets one.

### Blueprints page

Built like the Codex app's Blueprints screen from the [list kit](ui-kit.md); logic in `src/blueprints/model.ts`
(rows, scan, facet counts, sorts, groupings, contract list), state in `state.ts`, owned list and its file in
`owned.ts`.

- One filter row for every view: mode (All / Owned / Not owned, with counts), search, Category and Where from chips
  (Guaranteed / From a pool / By chance / No known mission, from the surest released award; "other outcome" counts
  as by chance), Group by (None, Category, Type, Maker, Where from), Sort, Collapse all, More filters (type, maker,
  size, material, giver, system), Clear filters (keeps mode, search, sort, grouping, view). Below 640 px the toolbar
  is the search, one "Filters (n)" button (mode, chips, Group, Sort, More filters fields, export / import in a
  Sheet), the owned count and the view picker. Each chip counts the
  rows that every other filter lets through; zero chips stay, dimmed. Award badges: "Pool · 1 of N", and for a
  chance award the odds per run for that blueprint ("Chance · ≈2.8 %" = pool chance x its share).
- Search: every word must match the blueprint (name, record, type, maker, materials) or one released contract that
  awards it (title, record, giver, system and, once the missions file is in, factions and type). A row found via a
  contract names it ("via ..."). `/` focuses, Escape clears, Down moves into the list.
- Views (`view=table|collection|plan`): a windowed grouped table whose columns fit the measured room
  (`model.ts tableFit`: Best way to get it is the flexible column, at least 340 px; optional columns Size, Type,
  Maker, Craft time, Materials join in that order while they fit; "Contr." below 760 px; name + award badge and
  Owned below 600 px: never a sideways scroll from 360 to 1600 px, with or without the detail); a collection of tiles with overall and per-category progress; a plan with a list
  (`list=bp|missions`) beside a detail pane. Every list fills the window below the toolbar, and keyboard moves keep
  the focused row on screen. The Missions list holds the released contracts that award a listed blueprint, most
  still missing first, contracts with the same title, giver and blueprints folded into one entry (×N, their
  systems; `foldContracts`); entries that still read alike get a note line with what differs (standing needed,
  or "with <first blueprint> +N more": `setNotes`), titles wrap to two lines, and with nothing listed the empty
  state offers Clear search / Clear filters / Show all; picking one (`pc=`) shows Still missing / Already owned with odds and its variants,
  and a blueprint opened from it offers "Back to" the contract. While it is shown Group, Sort and Collapse all are
  disabled (it has its own order). The Plan's blueprint pane adds "Rest of <type>" (owned ticks, a click opens
  it). Escape in the Plan closes the blueprint (back to the contract), then the contract.
- The selection is scrolled into view after an "Also awards" jump (also when it had to clear a filter), a link
  and a view switch (Table / Collection / Plan, Open in Plan, Show in Table). Opening a row keeps focus in the list.
- Groups fold; folds are kept per grouping (`lab:blueprints:fold:<group>`), and matches hidden in folded groups
  are counted with an Expand button. Opening a blueprint from "Also awards" clears only the filters that hide it.
- URL params added: `from` (comma list of where-from ids; old `from=mission` reads as the three award classes),
  `sys`, `group` (`none` for no grouping), `view`, `list`, `pc` (link-only, like `bp` and `m`).
- Owned list export / import: `{"kind":"starorg-lab/blueprints-owned","v":1,"exported":...,"ids":[...]}`; import
  refuses an object without that exact `kind` (a bare `{"ids":[...]}` included) or with another `v`, saying which,
  also takes a bare array of ids, skips non-ids, keeps ids unknown to the loaded version and shows a preview (new,
  already owned, owned but not in the file) before Add or Replace.
- Contract factions, standing and type come from the same channel's missions file, fetched after the blueprints
  file; until it loads (or if it fails) those lines are left out.

### Crafted stats by material quality

The recipe detail lists, per slot, the stat the quality of that slot's material changes and its value by quality tier
(`CraftingCost` modifiers: `property`, `kind` factor or additive, value ranges `startQuality..endQuality` from
`atStart` to `atEnd`). Baked by `build_contracts.py` as `rows[].q` = `[recipe row, props index, curves index]` with
the tables `props` (`[key, name]`, names from the dataset's `properties`) and `curves` (`[0 factor | 1 additive,
[[from, to, atFrom, atTo]]]`, deduplicated). LIVE 5.0.205.33738: 1,604 of 1,721 blueprints state at least one.

- A factor is shown as a % change of the stock stat, an additive value as a plain number (Power Pips, Coolant Rating
  step at 250 / 500 / 700 / 900 and similar bounds).
- "All materials at quality" (0 to 1000, tier buttons 0 / 250 / 500 / 700 / 900 / 1000) shows every stat at that
  quality. Where several slots change one stat the page multiplies the factors or adds the numbers and marks the
  line with "≈": the files do not say how slots combine.
- A modifier the files give no ranges for is left out. A dump made before the extractor read modifiers (PTU
  5.0.205.26720) bakes none and the section is not shown.
- Model: `curveAt`, `curveTiers`, `craftStats`, `craftTotals` in `src/contracts/data.ts`; tests in
  `tests/contracts.test.ts` compare every baked modifier with the source.

A recipe material links to Mining and resources (`resources.html?m=` for a mined mineral, `?r=` for a resource).

### Links with the FPS kit

The kit page (`kit.html`) and these two pages read as one app. The join is the record name: a crafting blueprint
is `BP_CRAFT_<item record>`, the kit keys its pieces by the item record in lower case (`src/contracts/kitlink.ts`,
`tests/kitlink.test.ts`). On 5.0.205 that names a kit piece for 937 of 942 armour blueprints and 209 of 238 FPS weapon
blueprints (the rest are clothes and weapon attachments, which the kit does not hold).

- Blueprints to kit: a blueprint of an armour piece or FPS weapon shows "Try it in the FPS kit", a link to
  `kit.html?add=<item id>[,<item id>...]` (at most 12). The kit page puts each item into the kit this browser has
  open (armour in its slot, a weapon in the first free slot it fits), says what it added, names ids it does not
  have, and drops `add` from the address bar.
- Kit to Blueprints and Missions: the kit's "Blueprints and contracts" section loads `blueprints(-ptu).json` for
  the same channel and lists, per kit slot, the blueprint (link `blueprints.html?bp=`), craft time, recipe, the surest
  released contract (link `missions.html?m=`) and all of them (`missions.html?bp=`). Under it: materials and craft
  time for the whole kit, and the blueprints still to win with one link to the contracts awarding any of them.
- `missions.html?bp=` takes one blueprint id or several joined by a comma (any of them, at most 12).
- Owned ticks in the kit are the same `lab:blueprints:owned:v1` list; a tick on either page shows on the other.
- Missions has no direct link into the kit: its pools carry blueprint ids and names, not the record name.

## Gaps the pages state instead of guessing

Payouts: most contracts carry no amount (`calculated` by the game at run time) and the page says so. Award odds
are the pool chance times the blueprint's share of the pool weight; outcomes tied to another result are shown as
"other outcome". Time units, standing names and place names are shown as the files write them. Each page lists
these in its "How to read this" card, marked game data or inferred.

## CI and tests

- `.github/workflows/data-sync.yml` step "Bake missions and blueprints data": skips with a notice when the dump
  lacks a required input; if the baker fails it warns and restores the committed files so the other bakes still
  ship; the six files are in the commit step's `git add`.
- `tests/contracts.test.ts` (schema, joins, filters, both channels; compares recipes against the source when
  `SC_GAMEDATA` is set), `tests/missions_state.test.ts`, `tests/blueprints_state.test.ts`; all in `npm test`.

## See also

- [List kit](ui-kit.md): the shared UI parts (facets, grouping, windowed table, sort, search, detail panel) both pages are built from.
