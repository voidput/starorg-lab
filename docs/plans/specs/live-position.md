---
title: Live position (your in-game position on the map and in the snare planner)
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Live position (your in-game position on the map and in the snare planner)

Put the player's current position on the Lab map and feed it to the snare planner. Everything runs in the
browser; no position, log line or file is uploaded.

## Goal

One shared "my position" for the whole site. The player gives it once (paste, or a watched `Game.log`), then:

- the map (`map.html`) shows a "you are here" marker, the nearest places and the zones the player is inside;
- the snare planner (`snares.html`) answers "what does a snare right here catch", "am I in position" and "where is
  the nearest good spot from here" without a second paste.

## Users and jobs

- **Interdictor pilot on station.** "Am I on the planned spot? How far off, which way?" (exists on Snares → Verify;
  this spec makes it one click from anywhere and keeps it fresh.)
- **Opportunist.** "I am floating here. What traffic crosses this point, and what is the nearest spot worth moving
  to?" (Snares → Scout has the first half today.)
- **Navigator / miner / trader.** "Where am I relative to that outpost, that belt, that comm array's coverage?"
- **Org lead.** Sends a link with a position in it so others see the rally point. Opt-in only.

## Scope

In:

- Shared position module and a `Position` control in the shell of the two pages that use it, `map.html` and
  `snares.html` (paste box, copy-command button, clear). No new page and no nav entry (see the page registry in
  [unified-lab](unified-lab.md)).
- Map: marker in the system view, nearest-places list, zone membership, distance from the selection to the player.
- Snares: prefill Scout and Verify from the shared position; new "nearest spot from here" ranking.
- `Game.log` watcher through the File System Access API, limited to what the log really holds (see Data).
- Privacy text for the whole site, not only Snares.

Out:

- Any upload, account, org sharing server or live multi-player map.
- Reading the game's memory, the gRPC telemetry stream or the screen. (`sc-telemetry` states the gRPC API has no
  location data at all: `docs/telemetry/api-spec.md:214`.)
- A companion exe. If continuous position turns out to need one, that is a separate spec.
- Heading / velocity. `/showlocation` gives a point only.
- Using any third-party site's data, constants or layout.

## Data

### Verified in sc-gamedata (LIVE 4.10.201.48085, PTU 5.0.203.55743)

`data/game-starmap.json` and `data-ptu/game-starmap.json`, `locations[]` (doc: `docs/datasets/game-starmap.md`):

| Field | Used for | LIVE / PTU count |
|---|---|---|
| `recordName`, `name`, `displayName`, `type`, `parent`, `system`, `hiddenInStarmap` | naming the nearest place | 2132 / 2132 |
| `position {x,y,z}` | system frame, metres, star at origin | 459 / 459 |
| `local {x,y,z}` + `turnsWith` | places inside a body's rotating zone, body frame | 548 / 567 |
| `rotationHours`, `gridRadius` | turn rate and rotating-zone radius of planets / moons | 27 / 28 |
| `size` | body radius (snares' reading, see `_assumptions`) | all |
| `quantum.arrivalRadius`, `obstructionRadius`, `adoptionRadius` | snare maths, "inside arrival sphere" | 1638 / 1641 |
| `armisticeRadius`, `monitoredRadius`, `jammerRadius` | zone membership at the player's point | 26 / 28, 101 / 103, 1 / 1 |

`data*/game-bodies.json`: `radius`, `rotationHours`, `gridRadius` per planet / moon (already baked into `map.json`).
`systems[]`: Stanton, Pyro, Nyx on both channels.

Both bakers already carry all of this: `public/map*.json` (`Loc.pos`, `loc`, `tw`, `r`, `q`, `ob`, `arm`, `mon`,
`jam`, `body.radius`, `rot`) and `public/snares/universe*.json` (`Body.pos`, `local`, `rides`, `spin`, `grid`,
`radius`, `arrival`, `obstruction`, `armistice`, `monitored`, `jammer`). **Phase 1 and 2 need no new baked field.**

### Coordinate frames (checked in code)

- `scripts/build_map.py` and `scripts/snares/build-data.mjs` both copy `position` unchanged: one frame, metres,
  star at the origin, per system. Body-fixed offsets stay separate (`loc` / `local`).
- `src/snares/lib/showlocation.ts` + `usePlanner.ts` already treat pasted `/showlocation` numbers as that same
  system frame in metres (`evaluateLeg(leg, player)`, `snareHits(player, …)`, `turnFrom(position, place, body)`).
  This has shipped; it has **not** been re-verified against a fresh in-game capture for this spec (Open questions).
- Nothing in the data says which system a pasted position belongs to. Each system has its own origin.

### What Game.log really contains (checked in sc-telemetry / sc-ttk-logger)

Source: `sc-telemetry/docs/telemetry/gamelog-catalog.md`, a catalogue of about 290 logs / 6.06M lines across LIVE,
HOTFIX and PTU, plus the two parsers (`sctelemetry/gamelog.py`, `sc_ttk_logger/gamelog.py`).

- **No continuous player position is logged.** Neither parser reads coordinates, and the catalogue lists none as a
  usable signal.
- Coordinates appear only incidentally: `<FatalCollision>` (`Pos:`, on a crash, 55 lines in 27 files),
  `<Boundary Violation>` (`pos` / `vel`, 2 files), objective-marker DataBank lines (`ZonePos`, a mission marker's
  zone-relative position, and it names other players), `Trying to QT when not in Idle`. All are marked "drop" for
  privacy in the catalogue, and the frame of each is not established.
- **`/showlocation` output in Game.log: not in the catalogue.** The catalogue lists chat text as not logged. No
  search for the command's output was recorded, so this is "no evidence", not "proven absent".
- What the log does give, reliably:
  - channel: `Executable:` path and `<Join PU> … shard[pub_… | ptu_…]`;
  - system: `Loading screen for <system> : <rules> closed after`, and `<Calculate Route> … Projected Start
    Location is <location> for route to destination <dest>` (system, gateway, planet, moon or station name);
  - coarse place: `<Show Location Inventory> … location [<loc_code>]`, jurisdiction and armistice HUD toasts,
    `<Quantum Drive Arrived …>` paired with `<Player Selected Quantum Target - Local> … point <dest>`.
  - Destination codes are internal (`MISSION_QT_*`, station / outpost codes); the log carries no display name.
- Tail mechanics are known (`sc_ttk_logger/gamelog.py` `Tail`): poll, keep a byte offset, and treat a changed
  first 64 bytes or a shorter file as a new game launch.

Consequence: the watcher can give **system, channel and "you are at / near <place>"**, not x/y/z. Exact position
comes from `/showlocation` only. The spec is built on that; it does not promise a moving dot from the log.

### Data gaps (asks for the extractor / research)

1. **Log location codes → starmap records.** A table mapping inventory location codes and QT destination codes
   seen in Game.log to `StarMapObject.recordName`. Not in `game-starmap.json` today (no such field in the 28 keys).
   Needed for watcher phase 3. First check whether the codes equal object-container or record names.
2. **Rotation phase of planets / moons.** The containers carry `planetRotationSpeed` only (checked in a raw
   `stanton1.xml` container and in `socpak.rs`); no start angle or epoch. Without it, longitude on a turning body
   cannot be derived from one pasted position. Ask: scan container / DataCore for any phase, offset or epoch field.
3. **`/showlocation` in the log corpus.** Grep the 290-log corpus for the command's output shape. If present, the
   watcher can read exact position after each command, which changes phase 3 a lot.
4. **Nyx I, II, III** have `size` 1,000,000 and no `rotationHours` / `quantum` (starmap doc, parse gaps): altitude
   and "inside rotating zone" are unreliable there.
5. **`monitoredRadius`** is always the 50,000 km default (extractor note): "monitored here" is a default, not a
   per-array value. Already true on the map; say so next to the result.

## Model

Game data: every position, radius, turn rate and zone radius above. Model choices, each labelled on the page:

- **Frame.** A pasted position is read as system frame, metres. (Assumption, see Open questions.)
- **System.** Not in the paste. Default = the system the page shows; the player can switch. Sanity hint, not a
  block: warn when the point is farther from the star than the system's farthest positioned place × 1.5.
- **Nearest place.** Euclidean distance to `pos`; for a place with `loc` / `tw`, to its body centre plus the turned
  offset when the turn is known, else to the body centre with the note "turns with <body>".
- **Zones.** Inside when `|p − centre| < radius` for armistice, monitored, jammer; inside a body's rotating zone
  when `|p − body| < gridRadius`; inside an arrival sphere when `< quantum.arrivalRadius`.
- **On / over a body.** With `d = |p − body|`: altitude `d − radius` and latitude `asin(z / d)` need no turn
  (the turn is about the body's z axis; same maths as `latLon` in `src/map/geo.ts` and `perchOf` in `spin.ts`).
  **Longitude needs the turn**: `local = rotateZ(p − body, −turn)`. Turn sources, in order: (a) calibrated by a
  paste taken at a known place (`turnFrom`, exists), advanced by `turnIn(body, seconds since)`; (b) unknown → the
  surface view draws the player's latitude ring, not a point.
- **Age.** A position is a fix at a time. Show its age; mark it stale after 10 minutes (constant, model choice).
  Inside a rotating zone a parked ship turns with the body: advance the point with `turnIn` and say so.
- **Nearest snare spot from here.** For each candidate destination, take the planner's solved spot
  (`solveLeg` / `bestCatches`) and rank by `score / (1 + flyTime)`, where `flyTime` comes from `flyOut` /
  `approaches` and the chosen drive (`kinematics.ts`). The ranking formula is a model choice with the existing
  `ease` control (`easeFactor`) reused rather than a new knob.
- **Coarse fix from the log.** A place name, shown as "at / near <place> (from Game.log, hh:mm)". Never turned
  into coordinates except the place's own centre, drawn as a ring of the arrival radius, not a point.

## UI

Shared `Position` control (site shell, both pages):

- Empty: "Type `/showlocation` in game chat, paste the result" + copy-command button + paste box + system select.
- Set: `Stanton · 2.1 Gm from Hurston · 3 min ago`, source badge (`pasted` / `Game.log`), Clear.
- Bad paste: "No coordinates found in that text." (existing wording.)
- Watcher (Chromium only): "Watch Game.log" → file picker → `Watching LIVE/Game.log` + Stop. Hidden where
  `window.showOpenFilePicker` is missing; the paste path is always present.

Map page:

- System view: "you" marker (own colour and shape, not a layer kind), label with age; ring instead of a dot for a
  coarse fix. `Centre on me` button. Camera unchanged unless pressed.
- Details panel, new "From your position" block: nearest 5 places (name, kind, distance via `fmtDist`), zones the
  point is inside, altitude / latitude when inside a rotating zone, distance from the selected place.
- Surface view of the body the player is over: point when the turn is known, latitude ring otherwise, with a
  "set the turn: paste while standing at a known place" hint.
- `Plan a snare from here` → opens `snares.html` Scout with the position.

Snares page:

- Scout and Verify read the shared position; their own paste boxes become the shared control.
- Scout gains "Nearest spots from here": top 5 with destination, catch score, distance, fly time; pick loads it.

States: no position · fix (fresh) · fix (stale) · coarse fix · wrong-system warning · watcher permission lost ·
watcher file replaced (new game launch) · PTU / LIVE mismatch (log channel differs from the page channel: offer to
switch).

URL and storage:

- **Not in the URL by default.** The map keeps state in the query string, which is sent to the host; a position
  must never go there.
- Page-to-page hand-off and refresh: `sessionStorage` key `lab:me:v1` = `{sys, pos, t, src, channel}`. Gone when
  the tab closes. No `localStorage` copy unless the player ticks "remember on this device".
- Opt-in share: `Copy link with my position` adds `me=<x>,<y>,<z>` to the **hash** (`#…`), rounded to 100 m, on
  both pages. Snares already keeps its state in the hash; the map gains hash parsing for this one key.
- The file handle for the watcher is kept in memory only (phase 3); persisting it in IndexedDB is an open question.

### Browser support

| Input | Chromium desktop (Chrome, Edge, Brave, Opera) | Firefox | Safari | Mobile |
|---|---|---|---|---|
| Paste | yes | yes | yes | yes |
| Watch Game.log (`showOpenFilePicker`) | yes, HTTPS, needs a click each session | no | no | no |

Watcher notes: re-read with `handle.getFile()` + `slice(offset)` on a timer (2 s); permission is per tab session;
Chromium refuses some system folders, and the default install path is under `C:\Program Files` (Open questions).
Linux / Proton: the log sits in the Wine prefix; the picker works the same.

### Privacy statement (site-wide, replaces the Snares-only wording)

- A pasted position and anything read from Game.log are used in the page and are not sent anywhere. The site
  has no server to send them to.
- Game.log holds your handle, account ids, server addresses and other players' names. The page reads the lines
  it needs (listed in the page) and discards the rest; it stores no log text. It never writes to the file.
- Your position is kept for this tab only, unless you tick "remember" or copy a link that contains it. A link
  with a position shows it to anyone who has the link.
- The clipboard is written only when you press a copy button and is never read.

Update `docs/snares/PRIVACY.md` and `src/snares/components/Policies.tsx` together when this ships.

## Bakers and files

- Phase 1 and 2: **no baker change**. Both `map*.json` and `snares/universe*.json` already hold what is needed,
  per channel.
- Phase 3, only if data gap 1 is filled: `scripts/build_map.py` adds `logCodes` (code → location id) to
  `map.json` / `map-ptu.json`. One table, read by both pages.
- New code: `src/shared/position/` — `parse.ts` (moved from `src/snares/lib/showlocation.ts`), `store.ts`
  (sessionStorage + subscribe), `locate.ts` (nearest, zones, altitude / latitude), `gamelog.ts` (pure line
  parser), `watch.ts` (File System Access tail), `PositionControl.tsx`.
- Touched: `src/map/{App,SystemCanvas,SurfaceCanvas,Details,state}.tsx|ts`, `src/snares/usePlanner.ts`,
  `src/snares/panels/{ScoutTab,ResultTabs}.tsx`, `src/snares/bits.tsx`, privacy texts.

## Reuse

- `src/snares/lib/showlocation.ts` `parseShowLocation` (lenient x/y/z parser, tested in `plan.test.ts`).
- `src/snares/lib/hits.ts` `snareHits` (what a snare here catches), `plan.ts` `evaluateLeg`, `approaches`,
  `flyOut`, `bestCatches`, `monitoredAt`, `jammedAt`, `nearestArmistice`, `easeFactor`.
- `src/snares/lib/spin.ts` `turnFrom`, `turnIn`, `rotateZ`, `turned`, `perchOf`; `kinematics.ts` for fly time.
- `src/map/geo.ts` `project`, `fit`, `latLon`, `fmtLatLon`, `fmtDist`; `src/map/data.ts` index.
- `src/snares/bits.tsx` `PasteBox`, `ShowLocationCommand`; `src/shared/persist.ts` storage helpers.
- Tail logic and line shapes from `sc-ttk-logger` `Tail` and the `sc-telemetry` catalogue (re-implemented in TS;
  no code import across repos).

## Tests

Vitest, like the snares model checks, with the test files beside the code in `src/shared/position/`. `npm test`
today runs `vitest run src/snares` only, so the script gains that folder:

- `parse`: labelled, bare triple, scientific notation, extra chat text around it, garbage → undefined.
- `locate`: nearest place on a hand-built system; zone membership at radius ± 1 m; altitude / latitude of a known
  `local` offset; longitude equals `latLon(local)` once the turn is set by `turnFrom`.
- `store`: round trip, stale flag by age, hash `me=` encode / decode with rounding, nothing written to the query.
- `gamelog`: each line shape from synthetic lines (placeholders only, per the catalogue's privacy rule); a new
  launch resets the offset; lines carrying names or coordinates are never retained.
- Planner: "nearest spots from here" is stable for a fixed universe fixture and never ranks a blocked route.
- Both channels: `locate` runs against `public/map.json` and `public/map-ptu.json` without a missing field.

Manual: the in-game checks in Open questions; watcher on Windows default path, a custom path, and Linux.

## Phases

1. **Shared paste position.** `src/shared/position/` (parse, store, locate), the control in the shell, Snares
   Scout / Verify reading it, map marker + "From your position" block. Smallest shippable; no new data.
2. **Planner from here.** `Plan a snare from here` hand-off, "Nearest spots from here", surface view with
   latitude ring and turn calibration, opt-in share link, site-wide privacy text.
3. **Game.log watcher (coarse).** File picker, tail, channel / system / place name; needs data gap 1 for places,
   works for channel and system without it.
4. **Exact position from the log.** Only if data gap 3 finds `/showlocation` output in Game.log.

## Open questions

1. **Frame of `/showlocation`.** Is the output always system frame in metres, including inside a planet's
   rotating zone and on foot inside a station? Test: paste at a non-turning place with a baked `position` (a
   Lagrange station), at a turning station (Everus Harbor) twice a few minutes apart, and on a surface.
2. **Exact output text** on LIVE and PTU 5.0 (label names, units, extra fields such as a zone or system name).
   The parser is lenient, but a system name in the text would remove the system select.
3. **Does `/showlocation` also copy to the clipboard, or write to Game.log?** Not verified here. Either would
   change the input design (a "read clipboard" button would also contradict the current "never reads" promise).
4. **File picker and `C:\Program Files`.** Does Chromium let a user pick `Game.log` under the default install
   folder, and can it re-read the file while the game holds it open? If not, the watcher only helps custom
   install paths and phase 3 may not be worth building.
5. **Rotation phase** (data gap 2): is one calibration paste per body acceptable, or is longitude dropped?
6. **Staleness limit** (10 min) and share rounding (100 m): confirm or change.
7. **Coarse fix value.** Is "at / near <place>" from the log useful enough for a snare crew, given a snare spot
   is usually far from any place?
8. **Pyro / Nyx system detection** when the page shows another system and no log is watched: warn only, or try
   every system and pick the one where the point is nearest a place?
