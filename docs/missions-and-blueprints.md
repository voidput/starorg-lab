---
title: "Missions and blueprints: data pipeline and files"
tags: [docs, missions, blueprints, data]
updated: 2026-12-19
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
| `missions*.json` size | 1.4 MB (no descriptions) | 2.4 MB |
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
- A row opened from a link is mounted (the page limit grows to reach it), shown selected and scrolled into view.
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
