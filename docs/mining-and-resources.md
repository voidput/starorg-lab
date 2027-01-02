---
title: "Mining and resources: what the page shows and where each number comes from"
tags: [docs, mining, resources, refining, calculator, data]
updated: 2026-12-28
---

# Mining and resources

`resources.html` (src/resources: App.tsx, Details.tsx, Refining.tsx, RockCalc.tsx, ScanReader.tsx, data.ts,
Planets.tsx, planets.ts, refining.ts, rockcalc.ts, scan.ts, ocr.ts, state.ts). Five tabs
over one game version (LIVE or PTU), the whole view in the URL (state.ts: defaults left out, bad values dropped).

- **Mining**: every mined mineral: where it spawns (body or belt, rock, mining kind), the quality curve it rolls
  there, the rock physics and a difficulty estimate, the hand-placed spots, what it refines into.
- **Planets**: pick a planet, moon or belt: its biomes, what spawns in each, and everything that spawns there. See
  below.
- **Resources**: every tradable resource: group, density, raw and refined forms, quality, volatility, cargo items,
  blueprints that use it, the game's refining methods.
- **Refining**: refinery yield bonuses per ore (player-reported to UEX), the game's refining methods beside UEX's
  ratings. See below.
- **Calculator**: a rock calculator: can a ship's laser setup break a rock, with how much power to spare, how the
  charge window moves, and how many kg of each ore the rock holds (with the best UEX refinery bonus beside it). The
  rock can be read from a screenshot of the scan panel, on the player's device. See below.

The Planets, Refining and Calculator tabs load on first view (`lazy()` in App.tsx): the Mining tab, the default, loads none of
their code. The detail panels' "Best refineries" block lives in `BestRefineries.tsx` for that reason.

Loading is guarded: `normalizeResourcesData` (data.ts), `normalizeRefineryData` (refining.ts) and `normalizeGear`
(rockcalc.ts) check every field the page reads, drop entries missing an id or name, and null wrong-typed numbers, so a
partly broken file shows what is sound. Each tab, the list and the detail panel sit in an error boundary
(`Boundary.tsx`): anything still wrong shows a notice for that part, not a blank page.

## Where each number comes from

| What | Source | Label on the page |
| --- | --- | --- |
| Minerals, places, quality curves, rock physics, resources, cargo, refining methods and their rating words | sc-gamedata parsed datasets (game files), baked by `scripts/build_resources.py` | game data |
| Share of rolls at 700 or more, the curve a place rolls, difficulty | worked out at bake time from the game numbers | inferred / estimate |
| Refinery yield bonus per ore, UEX method ratings 1-3 | UEX Corp API 2.0 (`refineries_yields`, `refineries_methods`), player-reported, baked by `scripts/build_refineries.py` | player-reported, with the snapshot date and each row's "last updated on UEX" date (UEX `date_modified`, else `date_added`) |
| Calculator gear: heads, modules, gadgets, ships' laser seats, crafting factors | game files (sc-gamedata), baked into `gear` by `scripts/mining_gear.py` from `build_resources.py` | game data |
| Calculator verdict, power needed, bands, quality range | SC-ORG-BOT rock calculator rules (snapshot 2026-06-19), not in the game files | estimate |
| Calculator rock: mass, resistance, instability, composition | what the player's scanner shows, typed in or read from their screenshot | "your scanner"; never filled from the game files |
| Calculator kg per ore, m³ | mass × share; m³ from the game density | estimate (no SCU, no refined amount: neither rule is in the files) |
| The rock read from a scan screenshot (mass, resistance, instability, composition) | the player's own screenshot of the game's scan panel, read in their browser (tesseract.js 7.0.0, English model `@tesseract.js-data/eng` 4.0.0_best_int); not stored, not uploaded | "your screenshot": shown for the player to check before it fills the calculator |

Not shown: prices, refinery workload (UEX `refineries_capacities`: a live value that goes stale in hours), UEX
refinery audits (they carry player names), the value of a rock.

## Planets tab (spawns by biome)

`planets` in `public/resources(-ptu).json`, built by `scripts/mining_planets.py`: 46 bodies and belts, each with its
ship, ROC and hand-mined rocks and its plants and pick-ups. Salvage is left out, and so are the two Resource Rush
presets (the files do not say which rock they spawn). How much the files say about *where* differs by body (`rules`):

| `rules` | Bodies | What the files give |
| --- | --- | --- |
| `areas` | Hurston (6), microTech (4), Monox (2), Arial, Pyro I, Bloom (1 each) | named areas in the spawn preset record, each with the scenery it is made of, one multiplier for everything and one per spawn |
| `ground` | Nyx I | each spawn tied to a rock, soil or vegetation type in the planet's own file, with a density |
| none | every other moon and planet, all belts | what spawns, not where; the tab says so |

- The multipliers are not explained in the files. Read as 0 = does not spawn, 1 = as elsewhere, 2 = twice the chance,
  and the area's own multiplier times the spawn's. Hurston's Polluted area has 0 for everything.
- Names follow the files. Odd entries are kept: Hurston's Trash area stops every rock but Beradom.
- "Look for" is the scenery preset file names in words. Landforms are the planet file's terrain tiles; nothing links
  them to spawns, and the PTU dataset may lack them.
- Share is within one mining kind on one body. Kinds do not compare with each other.
- The search also takes a scanner number: a rock matches when 1 to 30 of it add up to the number (the Codex app's rule).
  That a cluster shows the sum is how the scanner behaves, not a record.

The areas are only in the raw records, so a dev machine reads them into `scripts/data/mining-areas(-ptu).json`; the
CI bake joins that file. `areasBuild` names its build, and the tab says so when the page's build is newer. After a
patch:

```sh
SC_RECORDS=/path/to/records npm run bake:mining-areas -- --build 5.0.205.51942   # add --channel ptu for PTU
npm run bake:planets          # only the planets of public/resources.json; bake:planets:ptu for PTU
```

`--planets-only` keeps the rest of the published file as it is: a full bake from a dev machine would add the item
descriptions the published dumps leave out. Test: `tests/planets.test.ts`.

## Refining tab (refinery bonuses)

The bonus a refinery gives one ore (the extra or lost refined yield, in percent) is set by the game servers; it is
not in the game files. The page shows what players report to UEX Corp (uexcorp.space):

- A prominent notice on the tab: source, snapshot date (UTC), the span of the rows' confirmation dates, "set by the
  game servers, not in the game files". On PTU it adds that the reports are from the LIVE servers.
- **All**: the matrix, one row per refinery (by system, then name), one column per ore; gains green, losses red, not
  reported as a dash. Each cell's tooltip has the date it was last confirmed. A column head opens **By ore**, a
  refinery name opens **By refinery**.
- **By ore** (pick an ore): its refineries best bonus first, the best one tagged, each with its system and the date
  last confirmed, a Map link where the refinery resolved to a map location, links back to the ore on Mining and on
  Resources.
- **By refinery** (pick a refinery): its ores best bonus first with dates, an "On the map" link.
- **Refining methods**: the game's nine methods with their rating words (the authority), UEX's yield / cost / speed
  ratings beside them, tagged "Differs" where UEX's yield or cost does not match the game's word (Low / Moderate /
  High as 1 / 2 / 3). Speed is not compared: the game ranks the nine times 1–9 and UEX rates speed 1–3, and no
  source states how one maps onto the other. Names match exactly, else by the first word when only one UEX method
  has it (the game's "Cormack Method" is UEX's "Cormack"). On the 2026-12-21 snapshot two methods differ:
  Thermonatic Deposition and Kazen Winnowing (cost Low in the game, 2 on UEX).
- A link with an ore or refinery UEX has not reported (`ore=`, `ref=`) shows a notice naming it and what is shown
  instead.
- UEX ore names that match no resource of the shown game version are listed under the views (never dropped).

In the details: a **Best refineries** block (top three, best first, with system and the date last updated on UEX) in a
mineral that refines and in a raw or refined resource, with a link to the ore on the Refining tab.

URL: `tab=refining`, `rv=ore|ref` (default the matrix), `ore=<resource id or UEX name>`, `ref=<refinery slug>`.

### File: public/resources-uex.json

One file for both channels (UEX reports the LIVE servers only), loaded once by the page:
`{source, url, fetched, matched: {file, build}, span: [first, last confirmation date], stations: [{k, n, s, at}],
ores: [{u, r, rows: [[station index, bonus %, date]]}], unmatched: [UEX names], methods: [{name, code, y, c, s}]}`.
Rows are sorted best first. `r` is the raw resource id of `public/resources.json` (null when nothing matched), `at`
a `public/map.json` location id (null when the name did not resolve).

Joins made by the baker (listed on stderr, never dropped): UEX ore name to a raw resource by exact display name,
else by the core word (`Ice (Raw)` is `Raw Ice`, `Construction Material Rubble` is `Construction Rubble`,
`Hephaestanite (Raw)` is `Hephaestanite (R)`); refinery station or city to a map location by name within its system
(the `(System)` suffix and a trailing "Station" dropped). Bonuses beyond ±30 % are dropped as typos and counted.

### Bake

```sh
npm run bake:refineries                                          # fetch the two public UEX endpoints now
uv run python scripts/build_refineries.py --from snapshot.json   # from a saved snapshot (sc-gamedata uex-refinery)
uv run python scripts/build_refineries.py                        # $SC_GAMEDATA/data/uex-refinery.json if present
```

The fetch is an anonymous GET (no key, generic User-Agent) on a dev machine only. With no snapshot, or when the
fetch fails, the baked file is kept as it is. CI (data-sync.yml) never calls UEX: its dumps carry no UEX snapshot,
so `public/resources-uex.json` changes only when it is baked by hand, like the map's `public/map-uex.json`. Bake the
resources first: the ore join reads `public/resources.json`. The snapshot's `_fetched` must be an ISO UTC time
(`YYYY-MM-DDTHH:MM:SSZ`); anything else is reported and baked as null (the page then says "date not known").

## Calculator tab (rock calculator)

Ported from the SC-ORG-BOT rock calculator (`frontend/src/lib/rockcalc/calculator.ts`: `calcMulti`,
`calculateFleetOutput`, `getStationStats`, `evaluateCrackability`) line for line into `src/resources/rockcalc.ts`, so
both give the same answers; `tests/rockcalc.test.ts` holds the bot's own cases (15 000 kg at 45 % needs 5,455; the
analyzer's defaults are Difficult and Unstable; the bands). The bot read a hand-kept UEX table (`gameData.ts`); the
Lab reads the gear baked from the game files instead. An earlier version showed "SCU (est.)" at 0.01 SCU per kg and a
"refined" amount: the 0.01 is not in the bot's calculator (only one bot test applies it, to made-up RSIG output) and
disagreed with the game density by about 200×, and the refined amount ignored the method's yield; both were removed.

What a player does: pick a ship (up to four; MOLE has three size-2 seats, Prospector, Golem and Gatac Hyun one
size-1 seat, from the ship loadouts, with their stock heads), each seat's head (sized to the seat), up to the head's
module slots, a crafted quality bonus (±40 %), whether someone is on it, and one gadget. Enter the rock as the scanner
shows it (mass kg, resistance %, instability, "scanned with the gadget on"). Picking a mineral sets only the mineral
(for the charge window and the links): its ore's own resistance and instability from `MineableElement` (resistance ×
100) are shown beside the fields as "this ore's own values, not the rock's reading" and never written into them, and
values already typed are kept. A ship rock holds two or more ores (`game-mining-spawns.json`: minimumDistinctElements
2, each ore 20–70 %), and how the game combines the ores' values into the scanner's reading is not in the files.
Optionally list the ores it holds with their share. An ore id in the link that this build lacks is named in a notice
and left out of the amounts.

What it shows:

- **Can it break it?**: Can break it / Difficult / Too much power / Cannot break it, the power needed (mass ÷ (1 −
  resistance after the changes) ÷ 5), the setup's power range, the margin (top power over power needed) and the
  instability after the changes with its band (stable under 101, unstable under 301; a dash until an instability is
  entered). Estimate: the bot's rules. When an active module is on, the note under the verdict says it is counted as
  on the whole time.
- **Charge window**: where the optimal window sits on the bar (midpoint ± randomness, thinness, explosion multiplier:
  game files) and the setup's window size, charge rate, overcharge rate, shatter and cluster changes (multiplied).
- **Ore in the rock**: per ore kg (mass × share) and m³ (kg ÷ the game density), and the best UEX-reported refinery
  bonus for that ore (the bonus only, with a link to all refineries: no refined amount, since the method's own yield is
  not in the files); the inert rest and how much the extracting seat (the first seat on) takes in after its inert
  change. No SCU: how a rock's kilograms become cargo SCU is not in the files. All estimates.
- **Setup totals**: resistance and instability changes, seats on, gadget.

The bot's stacking, kept as is: a seat's module power changes and its quality are ADDED and applied to the head's min
and max power; every head's and module's resistance and instability changes are multiplied fleet-wide; window, charge
rate, overcharge, shatter and cluster are summed over a seat's modules, times the head's, then multiplied fleet-wide
with the gadget's. Active modules count as always on.

Gear (`gear` in `public/resources(-ptu).json`, null when a dataset is missing; the page then says so):

- heads: `game-weapons.json` WeaponMining records of size 1 and 2 (test, template, MPUV and vehicle heads left out),
  one per stat sheet; power range, extraction, slots, ranges and % changes from the stat sheet
  (`game-strings-english.json` `item_Mining_*_Desc`), the text the game shows. Most heads' records carry a higher beam
  power (×1.24 size 1, ×1.21 size 2): the sheet's is used, the record's kept as `rec` and shown. The Pitman's sheet
  gives one power, no minimum: the page says the setup's minimum leaves it out.
- modules: `game-mining.json` miningModules for resistance, instability, window size and rate, overcharge and
  shatter (these win over the sheet); power, extraction, inert, cluster, uses and duration from the sheet ("135%" is
  +35, "+15%" is +15). Disagreements are printed by the baker and kept in `gear.notes` (Clearcut: record window size
  +30, sheet charge rate +30; Torrent III: record rate +45, sheet +40); the Calculator lists them under the setup and
  tags each affected module "sheet differs".
- gadgets: `game-item-tags.json` `Mining_Gadget_*` with changes from their sheets.
- ships: `game-ships.json` loadouts with WeaponMining of size 1 or more (AI and unmanned records left out).
- crafting: `game-blueprints.json` `gpp_weapon_damage` factors per head (two parts, ×0.8 at quality 0 to ×1.2 at
  1000); how the parts combine is not in the files, so the bot's ±40 % bonus is kept.

URL: `tab=calc`, `ships=<keys>`, `seats=<seat>,<seat>,...` (one per seat in ship order, empty = stock head; a seat is
`head[.module...][_q<quality>][_off]`, `none` = no head), `gad=<key>`, `mass`, `rres`, `rinst`, `sg=1`,
`rm=<mineral id>`, `comp=<mineral id>:<%>,...`. A head that does not fit its seat, an unknown module or one over the
head's slots is dropped and named in a notice. The mineral details link in ("Check a … rock in the Calculator": sets
`tab=calc&rm=<id>` and closes the Mining detail, so `m=` leaves the link; switching to Refining or Calculator also
clears `m` and `r`), and the calculator links back to the mineral and to an ore on the Refining tab. Module selects are
named "Seat N module M" (with "Ship N" when there are several ships); in-text links are at least 24 px on touch
screens.

### Read a scan screenshot

A card at the top of the rock column. The player drops, pastes (Ctrl+V anywhere on the tab; text pastes are left
alone) or picks a screenshot of the ship's scan panel. The SC-ORG-BOT has no rock-scan reader (its two tesseract.js
readers are for cargo contracts and loot manifests, and its `RSIG` "decode" makes up purity), so this one is new.

- **Where it runs**: all in the browser. `ScanReader.tsx` (the card, lazy: loads with the Calculator tab) imports
  `ocr.ts` only when a picture is given, and `ocr.ts` imports `tesseract.js` (pinned 7.0.0, the one OCR dependency).
  Neither is in the page's first load. The picture is drawn to a canvas (scaled ×1–3 for small snips, grey, turned to
  dark text on light when it is mostly dark, contrast stretched: `scan.ts` `cleanPixels`, `scaleFor`) and handed to the
  tesseract web worker. It is never uploaded, stored or put in the URL; only the values the player confirms are.
- **Where the reader's files come from**: `vite.config.ts` (`starorg-ocr-assets`) copies `worker.min.js` and the three
  LSTM engines (`tesseract-core{,-simd,-relaxedsimd}-lstm.wasm.js`, about 3.9 MB each; the browser fetches one) from
  node_modules to `dist/ocr/<tesseract.js version>/` at build time and serves them from there in `vite dev`. Nothing is
  committed. The English model (`eng.traineddata.gz`, 2.95 MB) comes from the library's documented CDN, pinned:
  `https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/`, a static file GET (no picture, no
  text sent); tesseract.js keeps it in IndexedDB afterwards. The card says so before the first read. Self-hosting the
  model too would mean a second npm package or a 3 MB binary in the repo.
- **When the model host cannot be reached**: `ocr.ts` passes tesseract.js an `errorHandler` and races the start-up
  against it and a 60 s timeout (`LOAD_TIMEOUT_MS`), so the card shows "Could not read the picture … the reader's
  files did not load" instead of waiting for ever (tesseract.js on its own never settles a failed language download and
  throws it uncaught). It keeps the Web Worker's handle from the moment it is made, so Cancel, leaving the tab or a
  failure terminates it even before it is ready; the next read starts a fresh one.
- **Parsing** (`scan.ts`, pure, `tests/scan.test.ts`): labels MASS, RESISTANCE, INSTABILITY, COMPOSITION are matched
  fuzzily (digit-for-letter slips undone, at least 75 % alike, a label split in two joined), the value on the same line
  or the line under it; composition rows are a name and a share, either order ("AGRICIUM (ORE) 12.45%" or "12.45%
  AGRICIUM (ORE)"), the share being the token with a `%` when there is one, else the last number. Inside numbers O/D/Q→0, l/I/|→1, S→5, B→8, Z→2; a
  `%` read as `°/o` is taken; a comma before exactly three digits is a thousands mark, else a decimal mark; a mass
  split by spaces ("15 000") is joined. Bounds: mass 1–100 000 000 kg, resistance 0–100 %, instability 0–10 000,
  each share 0–100 %. A value outside its bounds is left empty and named ("Resistance read as "229" … A % sign read
  as a 9 does this."), never clamped; the shares must add up to 100 ± 2 %. Ore names are reduced to their core
  ("AGRICIUM (ORE)" → AGRICIUM, "Raw Ice" → ICE, aliases Aluminium, Beradon, Caranite from the bot, Quantanium) and
  matched to the page's minerals by normalised Levenshtein, at least 80 % alike (the bot's cargo reader used 50 %);
  ship-mined minerals win ties; anything else is kept as an unknown row for the player to pick. Lines and tokens are
  capped and no regex can backtrack badly (OCR text is untrusted).
- **The form**: every value is shown in an editable field, with what was read beside a field left empty, the matched
  mineral per row (a "close" tag under 100 %), "not ship" for a hand or ROC mineral, the shares' total, and the raw
  text. "Fill the calculator" sets mass, resistance, instability, the composition (matched ship ores) and the main ore
  as the mineral (for the charge window); values not read keep what was there. Each matched mineral links to its
  details on the Mining tab; the details link back to the calculator. Cancel stops the worker; leaving the tab too.
- **Accuracy, honestly**: checked in Chromium on a synthetic panel (light HUD text on dark, 520 × 330 px), which reads
  exactly. Not checked on a set of real game screenshots: none were available. Expect misreads with small or blurred
  captures, unusual HUD colours or UI scales, and busy backgrounds behind a full-screen capture (snip the panel).
  Decimal points and % signs are the usual losses. The panel's labels are the game's; a patch that renames them breaks
  the label match until `scan.ts` is updated.

Not ported: the bot's Python `calculate_crackability` (mass × resistance × 0.5, inconsistent with the web formula),
its fake RSIG purity decoding, the hand price and refining-method tables (undated), payout shares (need the bot's
backend), and the composition rule that folds every secondary ore into inert.

## Bake the game data

```sh
export SC_GAMEDATA=/path/to/sc-gamedata
npm run bake:resources        # LIVE -> public/resources.json
npm run bake:resources:ptu    # PTU  -> public/resources-ptu.json
```

The baker refuses datasets of different builds, gear datasets included, and stops on a stat line it cannot read.
The published dumps carry name strings only (`_redacted` in `game-strings-english.json`), so a CI bake has no stat
sheets: the baker then keeps the `gear` of the file already in `public/` and sets `gear.sheets` to the build it was read
from; the Calculator tab says so when that build is not the file's. New heads, modules or changed stat sheets reach
the page from a dev machine bake with the full strings (`npm run bake:resources`).
It prints the gear counts and every record vs stat sheet disagreement. Tests: `tests/resources.test.ts` (pure parts
and the baked files), `tests/rockcalc.test.ts` (the calculator math, the bot's cases, seat links, the baked gear),
`tests/mining_gear_test.py` (`npm run test:bake`: the stat sheet parser on fixtures, and the LIVE gear when
`$SC_GAMEDATA` is set),
`tests/scan.test.ts` (the screenshot reader's parser on clean, garbled, value-under-label, out-of-range and junk OCR
text, ore-name matching against `public/resources.json`, the pixel clean-up),
`tests/refining.test.ts` (the Refining tab's pure parts, its URL state, and `public/resources-uex.json`: whole
numbers within ±20 %, rows best first, every matched ore a raw resource, no reporter names).
