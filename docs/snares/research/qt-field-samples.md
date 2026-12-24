---
title: Quantum travel field samples
tags: [docs, snares, research]
updated: 2026-12-23
---

# Quantum travel field samples

In-game `/showlocation` readings, checked against the baked snare data, to see whether the planner's
numbers hold in the live game. Fill in a row per reading; rerun the check when the data is re-baked.

- Baked data checked against: `public/snares/universe.json`, LIVE build `5.0.205.33738`.
- All coordinates are metres, system frame, star at the origin.
- Status: 94 rows in the log at 19:07:40 on 2026-12-23. The tables below cover the first 70 readings, 17 flights (14 in Stanton, 1 in Nyx), three hulls and three drives; U1 to U6 are at the end, and rows 79 to 94 are only summarised under "Notes for later". The planner was changed from these readings on 2026-12-23 (see "Notes for later"); nothing is committed.

## Notes for later

Where things stand at the end of 2026-12-23, so this can be picked up cold. The planner was changed that
evening (next section); nothing is committed.

### Done in the planner on 2026-12-23 (uncommitted, branch `feat/unified-shell-s1`)

- **Equatorial markers ride the body's turn** (`markers.ts`, `spin.ts`): OM-3 to OM-6 carry `rides` and `local`,
  the pole markers hold still. `lastStops` became `nearestMarker`.
- **One marker margin, 10 km, for planets and moons** (`markers.ts`); was 7,177 m for moons.
- **Stop-overs** (`routing.ts` `stopOverOf`, `plan.ts` `plotted`): a jump from outside the parent's `adoption`
  radius stops at the parent first: planet for its stations and moons, Lagrange point for its station, jump
  point for its gateway station. Lagrange and gateway stations are tied to their point by the baked `inside`
  field (sc-gamedata `containerParent`, added the same evening; in the sc-gamedata working tree only, not
  published). Without it the nearest point within 50 Mm is used; both give the same stop everywhere except two
  Pyro asteroid bases (PYAM-SUPVISR-3-4 and 3-5), which the container link routes by PYR3 L4 and L5. Unflown.
- **Arrival offset** (`plan.ts` `ARRIVAL_OFFSET` = 1,000 m), carried as spread on the drop point.
- **Ship at rest in a rotating zone** (`spin.ts` `hostOf`, `carried`).
- **`restartAt()` and `STOP_DWELL`** (`plan.ts`), added the same day **as a model**: a route that stops on a planet's
  arrival sphere restarts from where the turn carries the ship while it waits. The first window was 12 to 45 s, taken
  from the drives' cooldown and spool, not from a reading. The second pass below narrowed it to 10 to 26 s from the
  log. The carry itself (`carried`) is measured; how long a target waits is the modelled part.
- **Adoption rings drawn**: on the snare map (`components/MapView.tsx`, dash-dot violet, always on when 6 px or
  wider) and on the game map as a "Adoption (quantum routing)" zone (`src/map`, `scripts/build_map.py` bakes
  `ad`; `public/map.json` and `public/map-ptu.json` re-baked, 456 places carry it, nothing else changed).
- **`src/snares/lib/fieldSamples.json`**: 59 readings in machine-readable form, replayed by the tests: the log up to
  17:28:26 (through O4 and the first five Q rows, stored as `log-17…`), plus U1, U2, U4 and U5 added by hand in the
  second pass. The third pass (below) appended the other 35 rows, Q6 to V16; it now holds all 94.
- `docs/snares/architecture.md` updated to match. 151 planner tests pass, typecheck clean, `npm test` clean.
  The three in-app checks (hold line wording, turn panel, "catch it there" link) were read in code, not run in
  a browser.

Known gaps left in the code, found by the reviewer:

- Fixed later the same evening: `approaches()` and `flyOut()` in `plan.ts` now follow stop-overs. A jump that
  stops somewhere first is offered as the runs really flown (to the stop when the stop is hidden on the star
  map, and on from the stop's arrival point), with `via` and `after` on the result; the straight Crusader to
  HUR-L1 station line is gone. Not handled: a line that is also blocked and goes round by orbital markers is
  still skipped, as before.
- ~~The restart point after a stop-over on a planet's arrival sphere is fixed in space.~~ Fixed: `restartAt` carries
  it with the turn for the stop dwell (now 10 to 26 s, measured; see the second pass below).
- With the body's turn set from its station reading alone, marker stops land 1.3 to 2.7 km from the marker
  centre (expected about 1.4 km); the tests that pass at 2.5 km use a turn fitted to the same stops.

### Second pass on 2026-12-23, late evening (uncommitted)

Done in the planner from the replay of the log against the planner, in the order they change where the pilot sits.

1. **Gateways are caught at their jump point** (`plan.ts` `catchDest`; scout, `snareHits`). The stop-over change made
   every snare plan into a gateway infeasible (the hop from the jump point is 39 to 52 km). The scout now plans the
   jump point, weighted as the gateway, and lists it as "Stanton-Pyro Jump Point (for Pyro Gateway)". Measured: G3,
   J4 (18 km short + 1 km side), G4. A gateway picked by hand is still infeasible.
2. **Turn paste refuses jump-end readings** (`spin.ts` `turnMiss`, Route panel). More than 4 km off the station's
   circle is refused; an accepted reading shows its accuracy. F4, O2, K3 refused (15.4, 6.7, 22.5 km), G1 kept
   (2.5 km). A lower bound: a reading off only along the circle passes.
3. **The game's own stops no longer take the drift** (`plotted`). Stop-over restart: 1,000 m (or the carried arc on a
   planet's sphere); marker restart: 1,414 m (measured Q2, T2, T4). Drift stays for route changes picked by the pilot.
   U1, U2, U4, U5 were added to `src/snares/lib/fieldSamples.json` for the test of this.
4. **Two routing lines fixed.** `approaches` no longer offers a run on from a stop-over planet that heads back through
   it. A planet's or moon's orbital marker as destination takes the planet's stop-over from far off (guess: unflown).
5. **Green-zone cut-off** (game files): the bake carries `snareGreenZone` 30 km and `dampenGreenZone` 4 km per device,
   plus `activationTime` 3 s and `fireTime` 5 s. A snare's corridor never starts within 30 km of its destination's
   zone edge; the spot panel shows "Switched off" when any zone is that close; the scout drops such spots. Edge or
   centre: guess (edge).
6. **Scout and hits count the run to a stop-over** (`snareHits`, `servedWeight`).
7. **`STOP_DWELL` is [10, 26] s** (was the [12, 45] s model added earlier the same day). Fitted to the log: one pilot,
   two drives (XL-1, VK-00), times to the whole second. The restart moves 13.3 km on Hurston's sphere (was 21.1), spread
   5.9 km (was 12.2); Crusader 49.1 km (was 77.8), spread 21.8 km (was 45). A slower target leaves from outside the
   window; the spot panel says so. See the recount under "Checked by a second replay" for what the window rests on.
8. **Small fixes.** The hold window uses the focused ship's own device (`evaluateFor`). When no line out of the
   destination passes within reach, the scout and Fly in name the closest line from anywhere instead (`wayToSpot`;
   HUR-L1 Green Glade from ArcCorp + microTech: 32 km off before, under 1 km now). Ship panel wording: "an unused
   charge drains in 30 s", "3 s to activate, 5 s fire sequence (order inferred)", net-up time unknown.

### Checked by a second replay (2026-12-23, raw TSV against the changed planner)

An independent replay (`.tmp/verify/`, not committed; reads `~/Documents/sc-locations.tsv` directly, not
`fieldSamples.json`; along and sideways in exact fractions). 186 planner tests pass, typecheck clean.

| Step | Before | After | Basis |
|---|---|---|---|
| 1 Gateways | Hurston + ArcCorp + microTech into Pyro Gateway and Nyx Gateway: infeasible, cover 0, no catch group (min 62 and 44 km against max 18.3 and 14.3 km) | at the jump point: feasible, cover 1, corridor 38 to 44.9 km (Pyro) and 38 to 62.0 km (Nyx). Terra's jump point is still infeasible for those three origins (cover 0.67) but has catch groups | measured stops: G3 18,015 m and J4 18,028 m from the Pyro jump point (√(18,000² + 1,000²) = 18,028), G4 24,017 m and J5 24,021 m from Pyro Gateway, G5 18,016 m, G6 24,012 m. That a snare there pulls the target is not flown |
| 2 Turn paste | a jump-end paste (F4) puts Hurston's OM-4, OM-5 and OM-6 23.4 to 24.3 km from the logged stops F3, F2, G2 | F4, O2, O3, O4, K3 refused (15,355 m; 6,700 m three times; 22,483 m). G1 (2,456 m) and Q1 (2,564 m) accepted; with G1's turn the stops G2 and F3 are 1,021 and 1,113 m from the marker (a true stop is 1,414 m) | measured. F4 against G1 taken back 405 s: 0.967°, 17.5 km at Everus Harbor |
| 3 Automatic stops | restart spread 50 km at drift 50 km; a dampener plan from the four planets into Pyro Gateway held 0.15 of the drops (drop spreads 24 to 50 km; old spread re-created in the replay) | restart spread 1,000 m; the same plan holds all four (drop spreads 1.5 to 2.0 km) | measured: nine stop-overs at Lagrange and jump points sit 999.2 to 1,000.8 m to the side of the planner's drop point (U2, U5, G3, J4, H2, I2, J2, L1, G5). Marker stops: Q2 1,414.3 m, T2 1,414.7 m, T4 1,414.2 m |
| 4 Routing | Baijini Point by way of ArcCorp offered from microTech on a line through ArcCorp; ArcCorp to Hurston OM-4 planned straight | not offered; OM-4 by way of Hurston, same drop point as the Everus Harbor route (0 m apart); Magda to OM-4 direct | 4a is a bug fix. 4b is a guess: no far jump to a marker is in the log |
| 5 Green zone | Grim HEX snare, no stand-off: 38 km from centre | 42 km. No Stanton scout target is dropped as switched off, snare or dampener. Gateway catches in Pyro and Nyx sit 32.0 to 55.1 km from the nearest zone edge, so the closest are 2 km outside the cut-off | game files: 30,000 m and 4,000 m on all six player devices, 0 on the prototype; the two HUD strings. Edge or centre, and that it switches the device off, are read from names, not tested |
| 6 Hits | a spot 5 Mm out of Hurston on the ArcCorp line lists Hurston only | also Everus Harbor, Aberdeen, Arial, Ita, Magda, two outposts and five comm arrays, each by way of Hurston with ArcCorp at cover 1; Magda is not an origin for any of them. One call 323 ms | the stop on the sphere is measured (M2, K1, F1); the catch on that run is the same model as any other route |
| 7 Dwell | [12, 45] s, model | [10, 26] s | see below |
| 8 Fly-out line | Green Glade from ArcCorp + microTech: best line out of the station passes 68 km off the spot (default stand-off; 32 km in the planning run) | the run on from HUR L1 passes 119 m off | model against itself: no reading |

The dwell recount. Time from one logged stop to the next, less the planner's own travel time for the hop (under 1.3 s
for these hops, 4.3 s for Hurston to Magda):

- 22 prompt continuations (21 pairs of consecutive stops plus Q3 to Q5, which has a parked reading between): 10.1 to
  25.9 s, median 17.1 s. Three are under the old 12 s floor (10.1, 10.8, 11.4 s). None is outside 10 to 26 s.
- The window was fitted to these same pairs, so that none falls outside it is no test of it.
- Stops on a planet's or moon's arrival sphere, the only place the window moves anything: 15.7 s (Aberdeen), 17.7 s
  (Arial, Hurston), 19.4 s (Hurston), 20.9 s (Crusader). Five stops, all inside the window with room.
- Three continuations after a long jump come out at 26.1, 28.6 and 33.7 s (J3 to J4, G2 to G3, G4 to G5). They are left
  out because the travel-time estimate on 17 to 86 Gm is only good to a few seconds, but they do not support a hard
  26 s ceiling either.
- Readings were taken by hand, so each time is the stop plus the pilot's reaction; that is in both ends of a pair.

Where the tests are and are not evidence:

- Evidence (reading against planner): the stop-over offsets, the gateway stop distances, the turn-paste limits, the
  marker stop distances at pole markers.
- Pins of the model against itself: the 13.3 km restart, the 5.9 and 21.8 km spreads, the green-zone distances, the
  fly-out line, the hits and weights.
- Partly circular, and says so in `spin.test.ts`: the equatorial marker stops are placed with a turn fitted to those
  same stops. The G1 row in the table above is the independent version of that check.

Left open by the check:

- ~~`fleet.ts` uses the planner's built-in 30 km and 4 km for fleet ships.~~ Done: each ship's own baked range.
- ~~`snareHits` does not say when the pasted spot is itself switched off.~~ Done: a warning in the Scout panel.
- ~~A gateway picked by hand has no pointer to its jump point.~~ Done in the third pass (`catchElsewhere`).
- ~~The scout takes about 12 s for Stanton.~~ About 3.3 s of compute after the third pass; 4.5 s start to finish on
  the page.
- ~~None of the new panel lines has been looked at in a browser.~~ Looked at in the third pass, in headless Chromium
  (see there).

Log rows after the first replay (18:18 to 19:07, rows 79 to 94 of the TSV), read but not used in a test:

- Row 79 (18:18:50, `qt_end`) is an arrival at Wikelo Emporium Selo Station, 18,029 m out: arrival 18,000 m + 1,000 m
  to the side, direct (it has no stop-over in the planner either).
- Row 94 (19:07:40, `qt_end`, labelled "Nyx Gateway" by the logger) is the stop at the Stanton-Magnus jump point,
  18,028 m from it and 37.3 km from the gateway: one more gateway run stopping at its jump point.

- Row 86 (18:52:13, `qt_end`, 12,254,094,162 m, 77 s after the `qt_start` at Green Glade) is not an early drop-out: it
  sits 1,415 m from the HUR L4 point, the normal stop (1 km short + 1 km side), and row 87, 29 s later, is the same
  spot. A full jump to HUR L4 (or the stop-over of a HUR-L4 station) where the pilot then stayed. No dwell timing.
- Rows 81, 83, 88 and 92 are stops at ARC L3, HUR L1, MIC L4 and MIC L4 again, 1,410 to 1,422 m from the point. Row 90
  is a MIC-L4 Red Crossroads arrival at 24,021 m. All fit arrival + 1,000 m to the side. Rows 82 and 93 (991 and
  1,006 m from the point, minutes later) are the ship moved by hand.
- Row 83 (manual, at the HUR L1 stop) is 6 s before row 84 (`qt_end` at Green Glade): the run on took 6 s or less
  after that reading, but the stop's own arrival time is not logged, so it gives no dwell.
- No row gives a new stop-over dwell (a `qt_end` at a stop followed by the `qt_start` of the run on).

Still unknown, and the flight that settles each (most useful first):

1. **Where a pulled ship stops** relative to the Mantis (entry point, closest approach or centre). Two players, 6 pulls,
   both read `/showlocation` at the pull. Decides `entryPoints`, Hold and `ownHold`. Not started.
2. **A snare at a gateway's jump point**: does it pull a target bound for the gateway on its run into the point? Step 1
   rests on this. One pull at the Stanton-Pyro jump point.
3. **Green zone**: creep a Mantis toward Grim HEX (zone 12 km) and note where the HUD shows "Q SNARE DEACTIVATED (GREEN
   ZONE)". 42 km from centre means the range counts from the edge (what the planner assumes); 30 km means the centre.
   The same with a dampener (16 km or 4 km).
4. **Whether a route that ends or starts inside the snare sphere is caught.** Mantis 30 km from a station centre (sphere
   over the 24 km arrival), target jumps in; then the target spools from inside the sphere.
5. **Stop dwell for other pilots, slower drives and NPCs**: the logger's `qt_end` at a stop-over and the `qt_start` of
   the run on, on a planet's arrival sphere, with three other drives and sub-second times. This is what the 10 to 26 s
   window needs; the log has no such pair yet.
6. **A far jump to an orbital marker** (ArcCorp to Hurston OM-4): one jump, or a stop on Hurston's sphere first?
7. **Moon-level stop-over**: jump ArcCorp to Grim HEX and read every stop. Does it stop on Yela's sphere? The same for
   a Crusader moon's comm array.
8. **How long the net stays up**, and the real order of the 3 s activation and 5 s fire sequence. Stopwatch from
   "Q SNARE INITIATE" to "ACTIVATED" to the end, at full power.
9. **Hour-scale turn drift**: park 30 to 60 min at an equatorial marker stop (not a pole stop: 715 m off the axis,
   2 m of drift is 0.2°) at Hurston and at Aberdeen, one logger throughout, a reading every 5 min, sub-second times.
   The planner's turn now runs on a clock; this says whether the clock's rate holds, and with one reading at each of
   the 24 unchecked bodies (ArcCorp, microTech, the other moons, Pyro, Nyx) whether their offsets do.
10. **Which side the 1,000 m falls on**: the same jump twice, the second time rolled 180° before spool.
11. **Straight line or spline** for the catch: a snare 15 to 19 km to the side of a long route's straight line, at
    mid-route and near the end. A catch at both supports the straight-line model.
12. **Marker margin** at Crusader's moons, microTech, ArcCorp, Pyro and Nyx (one equatorial OM hop each, start logged),
    Aberdeen's turn (two answers 576 m apart), and **MIC-L1** (station 5.5 km from its point: direct or by the point).
13. **A jump into a low-orbit station from outside its planet's rotating zone** (Magda or Aberdeen to Everus Harbor,
    three times, `qt_end` logged): O2 ended 18.6 km from where the turn clock puts the station, not 24.0 km. Is the
    end point where the station was some seconds before arrival?
14. **Log times to a tenth of a second**, or the logger's own delay measured once: every clock miss but Aberdeen's
    equals a logged time 1 to 3 s late, which whole seconds cannot tell from an offset error.

### Third pass on 2026-12-23, night (uncommitted)

1. **The turn runs on a clock** (`spin.ts` `clockTurn`, `lib/turnOffsets.json`, 28 bodies): offset per body plus
   360° per baked period since 2020-01-01 00:00 UTC. `usePlanner` re-reads it every 10 s. A turn set by hand or from a
   pasted reading is kept as degrees off the clock (`PlanState.turnFix`, link key `tf=`), so a link or saved plan
   opened later still turns. Angles in links and saved plans from before (`t=`, `turns`) are not read: those bodies
   follow the clock.
2. **All 94 rows are in `fieldSamples.json`** (first 59 unchanged) and replayed by the tests: V1 direct, V9 to V12 by
   way of MIC L4, V13 to V14 station to its own point, V15 to V16 the Stanton-Magnus jump point stop, V4 to V6 by way
   of HUR L1; the clock against the Arial laps and Aberdeen OM-6.
3. **A gateway picked by hand points at its jump point** (`plan.ts` `catchElsewhere`, verdict panel), one click to
   plan it there.
4. **`approaches`**: the run on from a stop-over starts at `restartAt`, as `plotted` does; from a chosen start a
   blocked jump is offered as its last clear run from the orbital marker, with the stops named. Over every start a
   blocked jump is still skipped.
5. **Scan cost**: the hot loops of `bestDirection` and `enclosingBall` rewritten by component; Stanton snare scan
   9.6 s to 3.3 s of compute. The hold window and the hits for a pasted position are redone once a minute, not on
   every 10 s tick.
6. **Per-device green-zone range in the fleet; a switched-off warning for a pasted position in Scout.**

### Checked by a third replay (2026-12-23, raw TSV against the clock)

An independent replay (`.tmp/verify2/clock.py`, not committed; reads the TSV, the baked data and `turnOffsets.json`;
along and sideways in exact fractions). For each stop that depends on the turn: the turn that best gives the stop's
arrival radius short and 1,000 m to the side on the line from the previous reading, against `clockTurn` at the logged
second. 205 planner tests pass, typecheck clean.

| Reading | Body | Stop | Best fit minus clock | In metres | With the clock: along / side / from the place |
|---|---|---|---|---|---|
| F2 | Hurston | OM-5 | −0.074° | 1,856 | −272 / 1,119 / 1,152 |
| F3 | Hurston | OM-4 | −0.082° | 2,056 | −455 / 1,569 / 1,634 |
| G2 | Hurston | OM-6 | −0.066° | 1,643 | −69 / 602 / 606 |
| F4 | Hurston | Everus Harbor, hop from OM-4 | −0.099° | 1,782 | 22,589 / 1,962 / 22,674 |
| O2 | Hurston | Everus Harbor, jump from Magda | −0.311° | 5,625 | 18,506 / 2,196 / 18,636 |
| K2 | Crusader | OM-5 | −0.023° | 4,191 | −2,025 / 1,858 / 2,749 |
| K3 | Crusader | Seraphim Station | −0.016° | 1,633 | 23,466 / 1,175 / 23,495 |
| Q5 | Arial | OM-6 | −0.043° | 374 | 699 / 968 / 1,194 |
| Q7 | Arial | OM-3 | −0.047° | 414 | 708 / 817 / 1,081 |
| R2 | Arial | OM-5 | −0.048° | 423 | 703 / 813 / 1,075 |
| R4 | Arial | OM-4 | −0.048° | 418 | 706 / 1,037 / 1,255 |
| R6 | Arial | OM-6 | −0.037° | 326 | 771 / 773 / 1,092 |
| S1 | Arial | OM-3 | −0.051° | 445 | 688 / 794 / 1,051 |
| S2 | Arial | OM-5 | −0.036° | 317 | 775 / 943 / 1,221 |
| S3 | Arial | OM-4 | −0.042° | 370 | 740 / 1,026 / 1,265 |
| S4 | Arial | OM-6 | −0.052° | 453 | 678 / 688 / 966 |
| T3 | Aberdeen | OM-6 | +0.003° | 18 | 1,000 / 995 / 1,411 |

- All measured readings against the clock's offsets; nothing here is fitted to the stops.
- Sixteen of the seventeen are within 0.10°. In metres the worst is K2, 4.2 km on Crusader's 10,673 km ring (1 s of
  Crusader's turn is 3.7 km there). 1 s of turn is 0.040° at Hurston, 0.020° at Crusader, 0.018° at Arial, 0.038° at
  Aberdeen, so every miss is 0 to 3 s of log time, all on the late side.
- O2 does not fit a stop 24,000 m short and 1,000 m to the side at any turn (118 m left over; under 35 m for the
  rest). Parked at the station, G1 (16:18) and Q1 (17:27) read 0.05° and 0.04° behind the clock, and O3 and O4 stayed
  where O2 left them. So the clock was right at 17:15 and the jump ended 5.6 km along the station's track from where
  the model puts it. One reading; see item 13 above.
- Magda has no stop that depends on its turn; only its rate is checked.

Parked readings, the same place minutes apart: angle moved about the body's axis against the clock's rate.

| Pair | Body | Seconds | Measured | Clock | Difference |
|---|---|---|---|---|---|
| O2 to O3 | Hurston | 93 | 3.710° | 3.750° | −0.040° (1.0 s) |
| O3 to O4 | Hurston | 248 | 10.017° | 10.000° | +0.017° (0.4 s) |
| O2 to O4 | Hurston | 341 | 13.726° | 13.750° | −0.024° (0.6 s) |
| Q3 to Q4 | Arial | 11 | 0.206° | 0.200° | +0.007° (0.4 s) |
| Q5 to Q6 | Arial | 35 | 0.642° | 0.635° | +0.007° (0.4 s) |
| Q7 to R1 | Arial | 36 | 0.665° | 0.653° | +0.011° (0.6 s) |
| R2 to R3 | Arial | 12 | 0.225° | 0.218° | +0.007° (0.4 s) |
| R4 to R5 | Arial | 11 | 0.212° | 0.200° | +0.012° (0.7 s) |
| T4 to T5 | Aberdeen | 278 | 10.726° | 10.692° | +0.034° (0.9 s) |
| T5 to U1 | Aberdeen | 1,667 | 64.288° | 64.115° | +0.172° (4.5 s) |
| T4 to U1 | Aberdeen | 1,945 | 75.014° | 74.808° | +0.206° (5.4 s) |
| M3 to O1 | Magda | 129 | 6.634° | 6.649° | −0.015° (0.3 s) |

- The rate matches to within a second of log time on every span up to 6 minutes. O4 to Q1 is left out: the ship was
  flown in between (4.5 km nearer the axis).
- Aberdeen over 28 and 32 minutes runs 0.17° and 0.21° ahead of the clock. That stop is 715 m from the axis, where
  0.2° is 2.6 m, so it is as likely the ship creeping as the baked 2.60 h being 0.27 % long. Not settled.
- Hurston over 76 minutes: the marker stops at 16:11 to 16:19 and Q1 parked at the station at 17:27 sit 0.07° and
  0.04° behind the clock, so the rate holds to about 0.03° over half a turn.

Found and fixed in this pass:

- A pasted reading was taken off the clock as of the planner's last 10 s tick, so the turn stayed up to 10 s ahead for
  good (seen on the page: 0.04 to 0.15° on three pastes; up to 0.4° at Hurston, 7 km at Everus Harbor). It is now
  taken off the clock at the instant of the paste (`RouteTab.tsx`); the same three pastes give 0.00°.
- The solver rewrite was compared with the committed `solver.ts`: `bestDirection` and `enclosingBall` on 3,000 random
  route sets, the same numbers to the last bit.

Seen on the real page (dev server, headless Chromium driven by a script; the Chrome extension was not connected):

- Loads with no console errors or warnings, through the whole run.
- Crusader + ArcCorp into HUR-L1 Green Glade Station: both routes "› HUR L1, stops at HUR L1 first", 100 %.
- Into Everus Harbor: "Crusader › Hurston › Hurston OM-6" and "ArcCorp › Hurston"; the "Hurston turns" panel says the
  turn is taken from the clock; the value went 29° to 30° in 32 s untouched.
- The slider pins it ("set by hand, 6.33° ahead of the clock", `tf=Stanton1:6.33` in the link, still turning);
  "Follow the clock again" removes it.
- Dash-dot adoption ring round Hurston on the map at the 20,000 km scale; under 6 px at system scale it is not drawn.
- Pyro Gateway picked by hand: 0 %, "Traffic to Pyro Gateway stops at Stanton-Pyro Jump Point first (39.2 km away,
  hidden on the star map)…" and "Plan the catch at Stanton-Pyro Jump Point", which swaps the destination.
- Scout scan of Stanton ran and finished in 4.5 s with 8 spots.
- Fly in: "The jump stops at HUR L1 first. From there, drop out with 757 km to go…"; the same with Hurston.

Left open:

- The 10 s tick: what is shown lags the game by up to 10 s (7 km at Everus Harbor, 20 km at Seraphim), more than
  the clock's own miss. The hold window and the hits lag by up to a minute.
- The planned spot moves with every tick for a plan with turning places; the hold window is for the spot at the
  last minute's re-plan.
- The Fly-in time counts a stop-over hop to the stop's centre.
- V8 is a full jump to HUR L4 or the stop-over of a HUR-L4 station; the log cannot say which.
- In the location picker a pointer resting on the list takes the Enter key's pick from the top match.

### What the game files say (sc-gamedata, read 2026-12-23)

- Spin: `planetRotationSpeed` on the body's container, with `planetAxis="0,0,1"` on every body checked. No
  starting angle anywhere, so one reading per body is still needed to set the turn.
- Rotating zone: the container's `gridRadius`, 2 × body radius. Every arrival sphere and marker ring measured
  lies inside it. The Planet and Moon star map types carry `rotateNearbyObjectiveMarkers = true`.
- Orbital markers: spawned from the `CardinalPoint` record (arrival 1,000 m). The only radius field is
  `subPointRadiusMultiplier` (1.5; Crusader 1.512; stars 2.62 to 11.71) and no simple product with it gives the
  measured rings, so √2 × obstruction + 10 km stays a fit.
- Adoption: `quantumTravelData.adoptionRadius`. Nothing in the files says what it does; the routing rule is
  from flight.
- Lagrange stations: the star map record's parent is the star, but the object container of the station is a
  child of the Lagrange point's container. That hierarchy is what the route follows. sc-gamedata holds it
  (`PlacedContainer.parent_record`). Exported since 2026-12-23 as `containerParent`, with `rotationAxis`
  (0,0,1 on all 28 rotating bodies). All seven gateway stations sit inside their jump point's container, the
  reverse of the star map parent.
- The 1,000 m sideways offset: no field. `QuantumDriveGlobalParams.scatterScale = 1.0` is the only lead.
  `arrivalRadiusScalar` 1.1 belongs to spline traversal, not ordinary jumps.
- Jump tunnel exits: no fixed position; exits are spawned at run time.

### Which side the 1,000 m falls on

Always at right angles to the route, 989 to 1,001 m, and on the left half of the ring round the route in 19 of
20 stops (left with system +z up). No rule tested predicts the angle: not a fixed world vector, not a fixed
angle to route and up, not the direction to the star or parent, not the target's own frame. The same ship on
the same route twice gave angles 26° and 57° apart. What survives is an offset in the ship's own frame (its
port side) or scatter over the left half-ring. One test splits them: fly the same short leg twice, the second
time rolled 180° before spool and held. Right of the route means ship frame; still left means scatter. The
planner treats it as 1,000 m of spread.

**The bigger sideways figures at planets were the ship being carried, not a bigger offset.** F1 8.9 km, K1
6.6 km, M2 2.8 km are the body's turn speed times the few seconds between dropping out and reading the
position (739 m/s at Hurston's arrival sphere, 2,728 m/s at Crusader's). At the drop instant a planet arrival
follows the same 1,000 m rule.

### What the readings established

- **Stop distance is the baked arrival radius.** Along the route a jump ends at the baked `arrival` of its
  target, to within 12 m, for Lagrange points (1,000 m), jump points (18,000 m), stations (24,000 m) and planets
  (Hurston 1,050,000 m, Crusader 7,972,500 m). 24 arrivals, two hulls (M80, L-22 Alpha Wolf), two drives (XL-1
  size 2, VK-00 size 1), Stanton and Nyx. The planner's raw `arrivalOf` (`src/snares/lib/plan.ts`) is right.
  `rules.arrivalRadiusScalar` (1.1) is not what the game applies here.
- **Plus 1,000 m to the side.** Every stop at a point, station or jump point is 1,000 m off the straight line
  from start to target. Planets are 6.6 to 8.9 km off instead.
- **The drive does not move the stop.** VK-00 against XL-1 differ by 9 to 12 m. B and C2 from the first day
  (903 m out, 1,543 m in) are treated as readings taken after the ship moved.
- **Orbital markers turn with their planet.** Radius from `markerRadius` is right (12 m at Hurston, 50 m at
  Crusader). The equatorial markers sit in the body's rotating frame at the same turn as its low-orbit station,
  OM-5 on local +x.
- **Stations come second.** A Lagrange station is reached by way of its Lagrange point (1 to 4 Mm away), and a
  planet's station by way of the planet, then an OM point if the planet is in the way.

### Planner changes these pointed to (1 and 2 done, 3 partly, 4 not)

1. **Markers on the turning frame.** `src/snares/lib/markers.ts` (`markersOf`) places OM-3 to OM-6 on fixed
   system axes, and `src/snares/lib/spin.ts` says markers hold still. Give the equatorial markers a `local`
   position and `rides` so `turned()` moves them with the body's turn. Tests in `spin.test.ts` and
   `routing.test.ts` assert the fixed positions and will need to change. Wait for one moon reading first if
   possible.
2. **Route by way of the parent.** `findPath` in `src/snares/lib/routing.ts` only adds stops for a blocked line.
   A jump to a Lagrange station should end at the Lagrange point first; a jump to a planet's station or moon
   should end on the planet's arrival sphere first, even with a clear straight line. Starmap checks put the
   switch to a direct jump between 93.6 Mm and 1.289 Gm from Hurston; the unused baked `adoption` radius
   (128 Mm) is the only baked figure in that gap. Lagrange points have their own `adoption` to check the same way.
3. **The 1,000 m sideways offset.** Not modelled. It matters for a snare parked close to an arrival point and
   for 1 km targets (41 % further out than the baked radius). Which side it falls on is not worked out.
4. **Tunnel exits.** Not in the data. Two readings on the Stanton side of the Nyx jump point, 26.5 and 41.9 km
   from it and 28 km apart, so not one fixed point.

### The logging script (`~/Documents/sc-locations.tsv`)

- Columns: time, system, place, ship, x, y, z. System, place and ship were empty for the first 16 rows and
  filled from 16:48:22 on.
- No drive and no target column: both were taken from what the pilot said. Add them.
- No mark for the start or end of a jump: legs are inferred from row order and distance.
- Place lookup is wrong at least once: the Crusader arrival (17:01:12) was labelled
  "AsteroidClusterBase Nyx Social Keeger 00" in the Stanton system.
- Ship name format changed mid-run ("KRIG L22 AlphaWolf", then "Kruger L-22 Alpha Wolf").
- The file has been read to its last row so far, row 94 (19:07:40). From 18:08:26 it carries `event`, `heading_to`, `dest_id`, `distance_m` and `jump`; rows 79 on have no notes. `src/snares/lib/fieldSamples.json` stops at 17:28:26 (plus U1, U2, U4, U5): see above for what it lacks. A `qt_start` is logged only once (row 85), so the new columns have not yet given a stop dwell.

### How the checks were done

- Distances and angles from the baked positions in `public/snares/universe.json`.
- "Along the route" and "sideways" are the two parts of the stop's offset from the target, measured against the
  line from the previous reading to the target's baked centre. On 100 Gm legs this must be done in exact
  arithmetic (Python `fractions`); plain floating point gave false 0 m and 1,448 m sideways figures at first.
- Turning places: take the body's baked `spin` (hours per turn) out of each reading's angle using the log times.

### Flying still worth doing

- OM hops at a moon, naming the OM picked.
- ~~One moon arrival.~~ Done: M3, Magda, 507,876 m against 507,874.7 m baked.
- One Scorpius jump to a jump point, read the moment it ends (closes out C2).
- From far off and from close in: can a planet's station or a Lagrange station be picked directly in the starmap.
- The snare pulls (two players): where a pulled ship lands relative to the Mantis. Not started.
- Tunnel exits whenever passing through; the Nyx side has none.

### Related documents outside the repo

- Shared handout: "Quantum travel readings: how to collect them" (Claude Doc). Still carries the T1 to T19 run
  codes and the old paste template; not yet trimmed to match the form.
- Google Form "Quantum Travel Reading Submission": drive dropdown, coordinate validation. No response Sheet
  linked or checked yet.
- The test plan below (T1 to T19) predates these results. Tier 1 and most of Tier 2 are answered by the
  readings above; Tiers 3 and 4 still stand.

## How to take a reading

A reading is only usable if all of these are known. Missing ones go in as `?`.

1. `/showlocation` **before** spooling (the true start of the jump).
2. The quantum target picked (station, jump point, planet, OM marker).
3. `/showlocation` the moment the jump ends, before any manual flying. Say so if the ship was flown after.
4. Ship and quantum drive.
5. For an interdiction: who did it (NPC or player), their ship, and whether the reading was taken at the
   pull-out or after a fight.

## Readings

| # | Date | What | x | y | z | Start known | Target known | Raw exit | Ship / drive |
|---|---|---|---|---|---|---|---|---|---|
| P1 | 2026-12-22 | Interdicted, "Crusader / Orison" to Terra Gateway | 16599225489.322506 | -4008786826.816360 | -2202800447.065262 | no | no | ? | ? |
| P2 | 2026-12-22 | At Terra Gateway, end of the same flight | 51118075394.137672 | -5269975102.446440 | -4339543125.468710 | no | no | ? | ? |
| A | 2026-12-22 | Jump tunnel exit, Stanton side of the Nyx jump point | -62284324612.156784 | 23467601510.486107 | 20198399590.160183 | n/a | n/a | yes | Mantis, stock drive (Beacon) |
| B | 2026-12-22 | Arrival, Nyx Gateway to Terra Gateway | 51118203634.989525 | -5269976654.376991 | -4339548084.186388 | no | no | ? | Mantis, stock drive (Beacon) |

| C1 | 2026-12-22 | Start of a jump, near Terra Gateway, heading for Nyx Gateway | 51118067725.122261 | -5269977251.678893 | -4339532900.718910 | yes (this is it) | no | n/a | Scorpius, VK-00 |
| C2 | 2026-12-22 | End of that jump, at Nyx Gateway | -62284267388.815544 | 23467597686.785011 | 20198393718.125565 | yes (C1) | no | ? | Scorpius, VK-00 |
| D1 | 2026-12-23 | Start of a hop near the Nyx jump point, Stanton side (reads as the tunnel exit after the N flight) | -62284302580.818253 | 23467618695.541698 | 20198404079.651829 | yes (this is it) | no | ? | M80, XL-1 (assumed, same session as N) |
| D2 | 2026-12-23 | End of that hop, and start of the next jump | -62284253864.289680 | 23467606594.770798 | 20198396903.213188 | yes (D1) | no | ? | M80, XL-1 (assumed) |
| D3 | 2026-12-23 | End of the jump from D2, at Terra Gateway | 51118204417.793739 | -5269976694.907461 | -4339548876.381742 | yes (D2) | no | ? | M80, XL-1 (assumed) |
| D4 | 2026-12-23 | End of a hop from D3 to the Terra Gateway station | 51118195278.301498 | -5269982646.430120 | -4339548168.156257 | yes (D3) | no | ? | M80, XL-1 (assumed) |
| E1 | 2026-12-23 | Start of a jump, 3,203 m from the Terra Gateway station | 51118171414.268890 | -5269991520.161378 | -4339545896.404205 | yes (this is it) | no | n/a | M80, XL-1 (assumed) |
| E2 | 2026-12-23 | End of that jump, at the Nyx jump point | -62284265699.214989 | 23467597884.669353 | 20198393836.176968 | yes (E1) | no | ? | M80, XL-1 (assumed) |
| F1 | 2026-12-23 16:11:15 | End of a jump from E2 (Nyx jump point) to Hurston. First row of `sc-locations.tsv` | 12849483605.989683 | 294691.718291 | 260682.42328 | yes (E2) | no | ? | not logged (M80, XL-1 assumed) |
| F2 | 2026-12-23 16:11:35 | 20 s later, 979 km from F1 | 12849690402.30747 | 1215130.941022 | 875.069985 | yes (F1) | no | ? | not logged |
| F3 | 2026-12-23 16:11:56 | 21 s later, 2,017 km from F2 | 12851660552.338036 | 783895.343457 | -966.047989 | yes (F2) | no | ? | not logged |
| F4 | 2026-12-23 16:12:08 | 12 s later, 858 km from F3 | 12851495944.115475 | 94434.770165 | 482707.556209 | yes (F3) | no | ? | not logged |
| G1 | 2026-12-23 16:18:53 | Near Hurston, 279 km from F4, 6 min 45 s later | 12851429215.260344 | 364573.876105 | 494900.805343 | no | no | ? | not logged |
| G2 | 2026-12-23 16:19:07 | 14 s later, 1,378 km from G1 | 12851565350.739704 | -913807.047383 | -337.156168 | yes (G1) | no | ? | not logged |
| G3 | 2026-12-23 16:21:54 | End of a jump from G2, at the Pyro jump point | 3310497391.301978 | -27979391160.108532 | -2676285050.307677 | yes (G2) | no | ? | not logged |
| G4 | 2026-12-23 16:22:17 | End of a hop from G3, at the Pyro Gateway station | 3310481889.429703 | -27979390910.07569 | -2676288428.20697 | yes (G3) | no | ? | not logged |
| G5 | 2026-12-23 16:28:44 | End of a jump from G4, at the Nyx jump point | -62284269203.32017 | 23467591491.587498 | 20198392769.56938 | yes (G4) | no | ? | not logged |
| G6 | 2026-12-23 16:29:10 | End of a hop from G5, at the Nyx Gateway station | -62284254672.40236 | 23467595580.659645 | 20198393462.66403 | yes (G5) | no | ? | not logged |
| H1 | 2026-12-23 16:33:50 | Start of a jump, 7,600 m from the Nyx Gateway station (flown 17.9 km from G6) | -62284237264.06074 | 23467596280.574707 | 20198397567.609936 | yes (this is it) | no | n/a | not logged |
| H2 | 2026-12-23 16:40:04 | End of that jump, "CRU L1". Pilot: "it dropped me out 2.2 Mm away for some reason" | -17065958309.943827 | -2398463089.543415 | -523.939619 | yes (H1) | no | ? | not logged |
| H3 | 2026-12-23 16:40:29 | End of a hop from H2, at CRU-L1 Ambitious Dream Station | -17068730877.938648 | -2399474879.624432 | -20365.585119 | yes (H2) | no | ? | not logged |
| I1 | 2026-12-23 16:42:13 | Start of a jump, 22,461 m from CRU-L1 Ambitious Dream Station (1,552 m from H3) | -17068732334.109245 | -2399475417.800347 | -20373.483471 | yes (this is it) | no | n/a | not logged |
| I2 | 2026-12-23 16:44:38 | End of that jump, "HUR L1". Pilot: "dropped out 4 Mm away for some reason, then QT closer" | 11565410279.200941 | 684.944679 | -638.651699 | yes (I1) | no | ? | not logged |
| I3 | 2026-12-23 16:44:57 | End of a hop from I2, at HUR-L1 Green Glade Station | 11561436208.869442 | -261452.236527 | -480747.423672 | yes (I2) | no | ? | not logged |
| J1 | 2026-12-23 16:52:15 | Start of a jump, 2,921 m from HUR-L1 Green Glade Station (two identical rows, 16:51:57 and 16:52:15) | 11561413321.326689 | -264031.61254 | -482021.700296 | yes (this is it) | "HUR L5" | n/a | L-22 Alpha Wolf, VK-00 |
| J2 | 2026-12-23 16:53:52 | End of that jump, at the HUR L5 Lagrange point | 6425228918.126367 | -11128823233.410627 | -604.310712 | yes (J1) | "HUR L5" | ? | L-22 Alpha Wolf, VK-00 |
| J3 | 2026-12-23 16:54:59 | End of a hop from J2, at HUR-L5 High Course Station | 6425711142.550166 | -11128372060.42169 | -823663.673529 | yes (J2) | "HUR L5" | ? | L-22 Alpha Wolf, VK-00 |
| J4 | 2026-12-23 16:56:58 | End of a jump from J3, at the Pyro jump point | 3310494954.688388 | -27979390591.283398 | -2676283889.546221 | yes (J3) | "Pyro Gateway" | ? | L-22 Alpha Wolf, VK-00 |
| J5 | 2026-12-23 16:57:13 | End of a hop from J4, at the Pyro Gateway station | 3310481546.879499 | -27979390521.160767 | -2676287276.233866 | yes (J4) | "Pyro Gateway" | ? | L-22 Alpha Wolf, VK-00 |
| K1 | 2026-12-23 17:01:12 | End of a jump from J5 (Pyro Gateway) to Crusader, on the way to Seraphim Station | -18956921212.62674 | -2670922450.397861 | -630204.255553 | yes (J5) | Seraphim, via Crusader | ? | L-22 Alpha Wolf, VK-00 |
| K2 | 2026-12-23 17:01:34 | End of a hop from K1 to Crusader OM-5 (named by the pilot) | -18960411008.241016 | -2675486272.921539 | -61.795573 | yes (K1) | OM-5 | ? | L-22 Alpha Wolf, VK-00 |
| K3 | 2026-12-23 17:01:55 | End of a hop from K2, at Seraphim Station | -18962518602.34387 | -2671001672.900095 | 5548655.221154 | yes (K2) | Seraphim Station | ? | L-22 Alpha Wolf, VK-00 |
| L1 | 2026-12-23 17:06:44 | End of a jump from K3 (Seraphim Station) to "HUR L1" | 11565410246.646578 | 882.051842 | -233.398863 | yes (K3) | HUR L1 | ? | L-22 Alpha Wolf, VK-00 |
| L2 | 2026-12-23 17:07:02 | End of a hop from L1, at HUR-L1 Green Glade Station | 11561436333.719341 | -262241.911506 | -481273.656245 | yes (L1) | HUR-L1 Green Glade Station | ? | L-22 Alpha Wolf, VK-00 |
| M1 | 2026-12-23 17:11:46 | Start of a jump to Magda, 24,022 m from HUR-L1 Green Glade Station (same spot as L2) | 11561436335.25045 | -262241.45946 | -481273.415226 | yes (this is it) | Magda, plotted by way of Hurston | n/a | L-22 Alpha Wolf, VK-00 |
| M2 | 2026-12-23 17:12:11 | End of the first leg, at Hurston | 12849407096.667418 | -2885.741562 | -1044.562316 | yes (M1) | Hurston (stop the game inserted) | ? | L-22 Alpha Wolf, VK-00 |
| M3 | 2026-12-23 17:12:33 | End of the second leg, at Magda | 12792993184.234137 | -74059863.08581 | 46.345742 | yes (M2) | Magda | ? | L-22 Alpha Wolf, VK-00 |
| O1 | 2026-12-23 17:14:42 | Start of a jump to Everus Harbor, at Magda. 129 s after M3, ship not flown | 12792944371.189178 | -74027124.733679 | 46.345742 | yes (this is it) | Everus Harbor, one leg | n/a | L-22 Alpha Wolf, VK-00 |
| O2 | 2026-12-23 17:15:06 | End of that jump, at Everus Harbor | 12849492929.726416 | 397954.619618 | 496593.266649 | yes (O1) | Everus Harbor | ? | L-22 Alpha Wolf, VK-00 |
| O3 | 2026-12-23 17:16:39 | Same spot as O2, 93 s later, ship not moved (pilot's check) | 12849469202.504341 | 334740.296231 | 496593.266568 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| O4 | 2026-12-23 17:20:47 | Same spot as O2 and O3, 341 s after O2, ship not moved | 12849426037.200298 | 157805.135861 | 496593.295186 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| Q1 | 2026-12-23 17:27:32 | Start of a hop to Hurston OM-1, at Everus Harbor's arrival point (drifted with the planet since O4). Pilot's note: "to om1" | 12849425500.211138 | -120432.611658 | 495232.732543 | yes (this is it) | Hurston OM-1 | n/a | L-22 Alpha Wolf, VK-00 |
| Q2 | 2026-12-23 17:27:54 | End of that hop, at Hurston OM-1 | 12850456989.395039 | 168.593898 | 1435399.694214 | yes (Q1) | Hurston OM-1 | ? | L-22 Alpha Wolf, VK-00 |
| Q3 | 2026-12-23 17:28:08 | End of a jump from Q2 to Arial | 12892262767.910181 | -31170920.49038 | 12954.30724 | yes (Q2) | Arial | ? | L-22 Alpha Wolf, VK-00 |
| Q4 | 2026-12-23 17:28:19 | Same spot 11 s later, not flown | 12892261671.827223 | -31172399.748322 | 12954.315067 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| Q5 | 2026-12-23 17:28:26 | End of a hop to Arial OM-6. Pilot's note: "om6" | 12892851253.912981 | -31004687.859039 | -953.476795 | yes (Q4) | Arial OM-6 | ? | L-22 Alpha Wolf, VK-00 |
| Q6 | 2026-12-23 17:29:01 | Same spot 35 s later, not flown | 12892845957.948624 | -31002723.917696 | -953.459403 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| Q7 | 2026-12-23 17:29:08 | End of a hop to another equatorial Arial marker (not named) | 12893147367.796164 | -31647655.835758 | -700.909275 | yes (Q6) | Arial OM, a quarter turn from OM-6 | ? | L-22 Alpha Wolf, VK-00 |
| R1 | 2026-12-23 17:29:44 | Same spot as Q7, 36 s later, not flown | 12893149325.02829 | -31642143.454558 | -700.946672 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| R2 | 2026-12-23 17:29:51 | End of a hop to the next equatorial Arial marker | 12892508252.033176 | -31952482.022567 | 694.375027 | yes (R1) | Arial OM (not named) | ? | L-22 Alpha Wolf, VK-00 |
| R3 | 2026-12-23 17:30:03 | Same spot 12 s later | 12892510120.254063 | -31953124.035083 | 694.372583 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| R4 | 2026-12-23 17:30:11 | End of a hop to the next equatorial Arial marker | 12892196543.899939 | -31313787.541639 | 1001.44754 | yes (R3) | Arial OM (not named) | ? | L-22 Alpha Wolf, VK-00 |
| R5 | 2026-12-23 17:30:22 | Same spot 11 s later | 12892195947.39988 | -31315553.57262 | 1001.435793 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |
| R6 | 2026-12-23 17:30:29 | End of a hop back to the first marker (OM-6) | 12892832408.465403 | -30997549.774893 | 136.266246 | yes (R5) | Arial OM-6 | ? | L-22 Alpha Wolf, VK-00 |
| S1 | 2026-12-23 17:32:14 | Second lap of Arial's markers: OM-3 | 12893156663.32572 | -31619456.060886 | -667.022255 | yes (R6, after drift) | Arial OM-3 | ? | L-22 Alpha Wolf, VK-00 |
| S2 | 2026-12-23 17:32:28 | OM-5 | 12892532060.34043 | -31959809.580816 | 933.446327 | yes (S1) | Arial OM-5 | ? | L-22 Alpha Wolf, VK-00 |
| S3 | 2026-12-23 17:32:42 | OM-4 | 12892189303.79727 | -31336820.177535 | 1001.47496 | yes (S2) | Arial OM-4 | ? | L-22 Alpha Wolf, VK-00 |
| S4 | 2026-12-23 17:32:58 | OM-6 | 12892809784.498446 | -30990624.168384 | -210.428354 | yes (S3) | Arial OM-6 | ? | L-22 Alpha Wolf, VK-00 |
| T1 | 2026-12-23 17:35:12 | End of a jump from Arial (S4, after drift) to Aberdeen, one leg | 12905680155.951876 | 40524761.855043 | 675.171866 | yes (S4, drifted) | Aberdeen | ? | L-22 Alpha Wolf, VK-00 |
| T2 | 2026-12-23 17:35:28 | End of a hop to Aberdeen OM-2 (named by the pilot) | 12905756920.381157 | 40955429.11824 | -403419.210858 | yes (T1) | Aberdeen OM-2 | ? | L-22 Alpha Wolf, VK-00 |
| T3 | 2026-12-23 17:35:45 | End of a hop to Aberdeen OM-6 (named by the pilot) | 12905465692.485638 | 41233722.07582 | -29.494568 | yes (T2) | Aberdeen OM-6 | ? | L-22 Alpha Wolf, VK-00 |
| T4 | 2026-12-23 17:36:01 | End of a hop to Aberdeen OM-1 (named by the pilot) | 12905757965.201815 | 40956185.247234 | 403413.11333 | yes (T3) | Aberdeen OM-1 | ? | L-22 Alpha Wolf, VK-00 |
| T5 | 2026-12-23 17:40:39 | Same spot as T4 (Aberdeen OM-1), 278 s later, ship not moved | 12905757841.37335 | 40956235.321176 | 403413.114459 | n/a | n/a | n/a | L-22 Alpha Wolf, VK-00 |

The script labelled T1's place "AsteroidClusterBase Nyx Social Keeger 00" again (same wrong label as K1).

The pilot gave the order of the first lap as OM-6, 3, 5, 4, 6 (Q5, Q7, R2, R4, R6). The second lap's names are
taken from where each stop falls, not stated.

The script logged K1's place as "AsteroidClusterBase Nyx Social Keeger 00" in the Stanton system, which is wrong
(that is a Nyx station; K1 is at Crusader).

The J rows are the first with the script's system, place and ship columns filled (ship logged as "KRIG L22
AlphaWolf", then "Kruger L-22 Alpha Wolf"); the drive is as the pilot gave it. One more row at 16:48:22, ship
"ORIG m80", is the M80 parked 5,948 m from HUR-L1 Green Glade Station after I3 and is not a jump end.

F1 to F4, G1 to G6, H1 to H3 and I1 to I3 come from the user's logging script (`~/Documents/sc-locations.tsv`, columns time, system, place, ship,
x, y, z). The system, place and ship columns were empty in all sixteen rows. The G, H and I rows are taken as the same M80 and XL-1.

Nyx system (its own frame, Nyx star at the origin):

| # | Date | What | x | y | z | Start known | Target known | Raw exit | Ship / drive |
|---|---|---|---|---|---|---|---|---|---|
| N1 | 2026-12-23 | Start, reported as "nyx" (3,854 m from People's Service Station Theta) | 40472700983.227486 | -25806229085.927055 | 38052.061300 | yes (this is it) | no | n/a | M80, XL-1 |
| N2 | 2026-12-23 | End of the first leg | -13499917720.520908 | -23382716833.461239 | 457.499866 | yes (N1) | no | ? | M80, XL-1 |
| N3 | 2026-12-23 | End of the second leg | -13499924461.518459 | -23382709893.634178 | -15153.765355 | yes (N2) | no | ? | M80, XL-1 |

Drive on the N flight, from the baked data: XL-1 (`QDRV_WETK_S02_XL1_SCItem`), size 2, grade A, 264,152,600 m/s,
accelerations 8,588,171 and 11,693,310 m/s², spool 5.4 s. Faster than the VK-00 and the Beacon, but it brakes
at about half their rate. First size 2 drive in the set. The ship was given as "m80"; the ship data lists an
Origin M80.

Drive on the C flight, from the baked data: VK-00 (`QDRV_WETK_S01_VK00_SCItem`), size 1, grade A, 209,834,200 m/s,
accelerations 12,210,900 and 28,659,150 m/s², spool 3.6 s. It is the fastest and hardest-braking size 1 drive in
the data. Ship and drive for P1 and P2 are not known (asked, not remembered), so that flight cannot be used for H2.

Drive on A and B: the Mantis's stock Beacon (`QDRV_WETK_S01_Beacon_SCItem`), size 1, grade C, 161,410,900 m/s,
accelerations 9,393,000 and 22,045,500 m/s², spool 4.4 s. B was sent twice, once as "Nyx gateway to Terra gateway"
and once as "Nyx gateway station to Terra gateway", with the same coordinates.

Readings A and B are from CyberBully-Actual [DCAY]. The "Levski hole dropout" reading was sent with the same
coordinates as A, so the Nyx-side tunnel exit is still missing.

## What each reading measures

Baked positions used: Terra Gateway station `RR_JP_StantonTerra`, Terra jump point `JumpPoint_Stanton_Terra`,
Nyx Gateway station `RR_JP_StantonMagnus`, Nyx jump point `JumpPoint_Stanton_Magnus`, Crusader `Stanton2`.

| # | Measured against | Observed | Baked | Fits |
|---|---|---|---|---|
| B | Distance short of the Terra jump point, on the line from Nyx Gateway | 18,903 m, 364 m sideways (18,907 m straight-line) | arrival 18,000 m | 1.050 × baked |
| B | Same, taking the Terra Gateway station as the target | 24,591 m past it, 23,663 m sideways | arrival 24,000 m | no |
| A | Distance from the Nyx jump point | 41,864 m, on the station-to-jump-point axis, far side from the station, about 3.8 km sideways | none | new figure |
| A | Distance from the Nyx Gateway station | 93,732 m | none | new figure |
| C2 | Distance short of the Nyx jump point, on the line from C1 (119.533 Gm) | 16,457 m, 1,071 m sideways (16,491 m straight-line) | arrival 18,000 m | 0.914 × baked |
| C2 | Same, taking the Nyx Gateway station as the target | 33,838 m past it, 13,273 m sideways | arrival 24,000 m | no |
| C2 | Distance from reading A (tunnel exit, same jump point) | 57,651 m | n/a | n/a |
| C1 | Distance from the Terra Gateway station / jump point | 108,115 m / 155,079 m | n/a | n/a |
| C1 | Distance from P2 | 12,961 m | n/a | same area |
| N2 | Distance short of the Nyx-Stanton jump point `JumpPoint_Nyx_Castra`, on the line from N1 (54.027 Gm) | 17,987 m, 1,000 m sideways (18,015 m straight-line) | arrival 18,000 m | 0.999 × baked |
| N2 | Same, taking the Stanton Gateway station `RR_JP_NyxCastra` as the target | 14,543 m short, 39,758 m sideways | arrival 24,000 m | no |
| N3 | Distance short of the Stanton Gateway station, on the line from N2 (42,331 m) | 23,991 m, 996 m sideways (24,012 m straight-line) | arrival 24,000 m | 1.000 × baked |
| N3 | Same, taking the jump point as the target | 10,257 m short, 16,647 m sideways | arrival 18,000 m | no |
| N1 | Distance from People's Service Station Theta `AsteroidClusterBase_Nyx_Social_Keeger_003` | 3,854 m | arrival 30,000 m | n/a (parked) |
| D2 | Distance short of the Nyx Gateway station, on the line from D1 (74,655 m) | 23,962 m, 1,220 m sideways (23,993 m straight-line) | arrival 24,000 m | 1.000 × baked |
| D2 | Same, taking the Nyx jump point as the target | 19,033 m past it, 22,251 m sideways | arrival 18,000 m | no |
| D3 | Distance short of the Terra jump point, on the line from D2 (119.533 Gm) | 17,988 m, 1,000 m sideways (18,016 m straight-line) | arrival 18,000 m | 1.001 × baked |
| D3 | Same, taking the Terra Gateway station as the target | 25,506 m past it, 23,752 m sideways | arrival 24,000 m | no |
| D3 | Distance from B (same jump point, same route, Beacon) | 1,114 m | n/a | n/a |
| D4 | Distance short of the Terra Gateway station, on the line from D3 (34,876 m) | 23,992 m, 996 m sideways (24,012 m straight-line) | arrival 24,000 m | 1.000 × baked |
| D4 | Same, taking the Terra jump point as the target | 25,327 m past it, 8,124 m sideways | arrival 18,000 m | no |
| E2 | Distance short of the Nyx jump point, on the line from E1 (119.533 Gm) | 17,988 m, 1,001 m sideways (18,016 m straight-line) | arrival 18,000 m | 1.001 × baked |
| E2 | Same, taking the Nyx Gateway station as the target | 32,306 m past it, 12,731 m sideways | arrival 24,000 m | no |
| E2 | Distance from C2 (same jump point, same route, VK-00) | 1,705 m | n/a | n/a |
| F1 | Distance from Hurston's centre `Stanton1`, end of an 81.264 Gm leg from E2 | 1,049,988 m (1,049,950 m along the route, 8,946 m sideways) | arrival 1,050,000 m | 1.000 × baked |
| F2 | Distance from Hurston's centre | 1,436,788 m, 0.9 km off the equatorial plane | none (no orbital markers in the data) | new figure |
| F3 | Distance from Hurston's centre | 1,436,248 m, 1.0 km off the equatorial plane | none | new figure |
| F4 | Distance from Hurston's centre | 1,149,407 m | Everus Harbor orbits at 1,149,152 m, but its baked position is 1,841 km from F4 | unclear |
| G3 | Distance short of the Pyro jump point `JumpPoint_Stanton_Pyro`, on the line from G2 (29.681 Gm) | 17,987 m, 999 m sideways (18,015 m straight-line) | arrival 18,000 m | 1.001 × baked |
| G4 | Distance short of the Pyro Gateway station `RR_JP_StantonPyro`, on the line from G3 (39,833 m) | 23,996 m, 989 m sideways (24,017 m straight-line) | arrival 24,000 m | 1.001 × baked |
| G5 | Distance short of the Nyx jump point, on the line from G4 (86.445 Gm) | 17,988 m, 1,001 m sideways (18,016 m straight-line) | arrival 18,000 m | 1.001 × baked |
| G6 | Distance short of the Nyx Gateway station, on the line from G5 (39,070 m) | 23,992 m, 995 m sideways (24,012 m straight-line) | arrival 24,000 m | 1.000 × baked |
| G1 | Distance from Hurston's centre | 1,150,158 m | Everus Harbor orbits at 1,149,152 m; its baked position is 1,949 km from G1 | unclear |
| G2 | Distance from Hurston's centre | 1,436,412 m, 0.3 km off the equatorial plane | none | same ring as F2 and F3 |
| H2 | Distance short of the CRU L1 Lagrange point `Stanton2_L1`, on the line from H1 (55.872 Gm) | 988 m, 1,000 m sideways (1,406 m straight-line) | arrival 1,000 m | on the pattern (see below) |
| H2 | Distance from CRU-L1 Ambitious Dream Station `RR_CRU_L1` | 2,975,473 m | arrival 24,000 m | not the target |
| H3 | Distance short of CRU-L1 Ambitious Dream Station, on the line from H2 (2,975 km) | 23,991 m, 1,001 m sideways (24,012 m straight-line) | arrival 24,000 m | 1.000 × baked |
| I2 | Distance short of the HUR L1 Lagrange point `Stanton1_L1`, on the line from I1 (28.735 Gm) | 988 m, 1,000 m sideways (1,406 m straight-line) | arrival 1,000 m | on the pattern |
| I2 | Distance from HUR-L1 Green Glade Station `RR_HUR_L1` | 4,035,531 m | arrival 24,000 m | not the target |
| I3 | Distance short of HUR-L1 Green Glade Station, on the line from I2 (4,036 km) | 23,991 m, 1,000 m sideways (24,012 m straight-line) | arrival 24,000 m | 1.000 × baked |
| J2 | Distance short of the HUR L5 Lagrange point `Stanton1_L5`, on the line from J1 (12.257 Gm) | 1,000 m, 1,000 m sideways (1,414 m straight-line) | arrival 1,000 m | 1.000 × baked along the route |
| J2 | Distance from HUR-L5 High Course Station `RR_HUR_L5` | 1,079,236 m | arrival 24,000 m | not the target |
| J3 | Distance short of HUR-L5 High Course Station, on the line from J2 (1,079 km) | 24,000 m, 1,000 m sideways (24,021 m straight-line) | arrival 24,000 m | 1.000 × baked along the route |
| J4 | Distance short of the Pyro jump point, on the line from J3 (17.344 Gm) | 18,000 m, 1,001 m sideways (18,028 m straight-line) | arrival 18,000 m | 1.000 × baked along the route |
| J5 | Distance short of the Pyro Gateway station, on the line from J4 (37,793 m) | 24,000 m, 999 m sideways (24,021 m straight-line) | arrival 24,000 m | 1.000 × baked along the route |
| K1 | Distance from Crusader's centre `Stanton2`, end of a 33.824 Gm leg from J5 | 7,972,500 m (7,972,498 m along the route, 6,623 m sideways) | arrival 7,972,500 m | 1.000 × baked |
| K2 | Distance from Crusader's centre | 10,673,220 m, 62 m off the equatorial plane | planner's marker radius √2 × 7,540,000 + 10,000 = 10,673,170 m | 50 m off the model |
| K2 | Angle round Crusader | −80.48° (279.52°) | planner puts OM-5 at 0° | turned 279.52° |
| K3 | Distance from Seraphim Station `RR_CRU_LEO` with Crusader turned 280.0° | 22,483 m at closest; 24 km within 0.1° either side | arrival 24,000 m | fits, turn 280.0° |
| L1 | Distance short of the HUR L1 Lagrange point, on the line from K3 (30.645 Gm) | 1,000 m, 1,001 m sideways (1,415 m straight-line) | arrival 1,000 m | 1.000 × baked along the route |
| L2 | Distance short of HUR-L1 Green Glade Station, on the line from L1 (4,036 km) | 24,000 m, 1,000 m sideways (24,021 m straight-line) | arrival 24,000 m | 1.000 × baked along the route |
| L1, L2 | Against I2, I3 (same two targets, M80 with XL-1) | Wolf 1,000 m and 24,000 m; M80 988 m and 23,991 m | n/a | 12 m and 9 m apart |
| M2 | Distance from Hurston's centre, end of a 1.289 Gm leg from M1 | 1,050,001 m (1,049,997 m along the route, 2,751 m sideways) | arrival 1,050,000 m | 1.000 × baked |
| M3 | Distance from Magda's centre `Stanton1c`, end of a 93.6 Mm leg from M2 | 507,876 m (507,875 m along the route, 1,167 m sideways) | arrival 507,874.7 m | 1.000 × baked |
| M2 to M3 | Length of the second leg | 93,096,538 m | the starmap plotted 93.09 Mm | matches |
| O1 | Against M3: same ship, parked 129 s | moved 58,775 m; distance from Magda's centre 507,876 m both times; z identical; angle round Magda 52.83° to 59.47° | Magda's baked spin 1.94 h gives 6.65° in 129 s | carried with the moon's turn |
| O2 | Distance from Everus Harbor, station placed by the turn fitted at 16:11 (121.43°) plus the baked spin for 3,831 s | 19,373 m | arrival 24,000 m (24,021 m expected for this ship) | within 4.6 km after 154° of turn |
| O2 | Leg length from O1 | 93,472,341 m | the starmap plotted 93.50 Mm | matches |
| O3 | Against O2: same ship, parked 93 s at Everus Harbor | moved 67,521 m; 1,155,241.8 m from Hurston's centre both times; z identical; angle 157.572° to 161.281° (3.710°) | Hurston's baked spin 2.48 h gives 3.750° in 93 s | carried with the planet's turn; rate 1.1 % under baked, inside the ±1 s timing error |
| O4 | Against O2: same ship, parked 341 s at Everus Harbor | 1,155,241.7 m from Hurston's centre, z within 3 cm; angle 157.572° to 171.298° (13.727°) | baked spin 2.48 h gives 13.750° in 341 s | measured spin 2.484 h ± 0.007 h; baked 2.48 h |
| Q2 | Position against Hurston OM-1 as the planner places it (centre + 1,436,800 m on +z) | 1,400 m below it, 198 m off the axis: 1,414 m from the marker | marker arrival 1,000 m | 1,000 m short and 1,000 m to the side, the Lagrange-point pattern |
| Q3 | Distance from Arial's centre `Stanton1a`, end of a 52.7 Mm leg from Q2 | 511,727 m (511,725 m along the route, 1,220 m sideways) | arrival 511,725 m | 1.000 × baked |
| Q4 | Against Q3: parked 11 s | moved 1,841 m, same radius and height, 0.21° round Arial | baked spin 5.51 h gives 0.20° | carried with the moon |
| Q5 | Distance from Arial's centre at OM-6 | 503,907 m, 953 m below the equatorial plane | planner's marker radius √2 × 349,550 + 7,177 = 501,515 m | 2,392 m outside the model |
| Q6 | Against Q5: parked 35 s at OM-6 | moved 5,648 m, same radius, 0.64° round Arial | baked spin gives 0.64° | the marker's stop point turns with the moon |
| Q7 | Distance from Arial's centre; angle against Q6 carried forward 7 s | 504,137 m; 89.98° from OM-6 | 90° | a quarter turn apart on the turning frame |
| Q5 to R6 | Angle round Arial in the moon's turning frame (baked spin 5.51 h taken out, OM-6 set to 180°) | Q5 180.00°, Q6 180.01°, Q7 90.03°, R1 90.04°, R2 0.03°, R3 0.03°, R4 269.97°, R5 269.98°, R6 180.06° | markers at 0°, 90°, 180°, 270° | all nine within 0.06° |
| Q5 to R6 | Distance from Arial's centre at the five marker stops | 503,907; 504,137; 504,139; 503,647; 504,332 m | planner 501,515 m; with a 10,000 m margin 504,338 m | 2.1 to 2.8 km outside the planner; 6 to 691 m inside the 10,000 m figure |
| T1 | Distance from Aberdeen's centre `Stanton1b`, end of a 72.66 Mm leg | 437,702 m (437,701 m along the route, 678 m sideways) | arrival 437,700 m | 1.000 × baked |
| T1 | Leg length against the starmap plot from Arial (screenshot) | 72,664,275 m, one leg, no stop at Hurston | plotted 72.66 Mm, one leg | matches |
| T2 | Distance from a marker on Aberdeen's −z axis | 1,415 m if the ring is √2 × 279,048 + 10,000 = 404,633 m; 1,765 m if it is the planner's 401,810 m | 1,414 m (1,000 m short and 1,000 m to the side) | fits the 10,000 m margin to 1 m |
| T4 | Distance from a marker on Aberdeen's +z axis | 1,414 m at 404,633 m; 1,755 m at 401,810 m | 1,414 m | fits the 10,000 m margin exactly |
| T5 | Against T4: parked 278 s at the OM-1 stop | moved 134 m on a circle 714.5 m from Aberdeen's axis, height unchanged to 1 mm; 10.726° round the axis | baked spin 2.60 h gives 10.692° | measured spin 2.592 h ± 0.009 h |
| T3 | Distance from Aberdeen's centre at OM-6 | 403,250 m, 29 m off the equatorial plane | 404,633 m ring less up to 1.4 km | fits |
| D1 | Distance from the Nyx jump point / Nyx Gateway station | 26,531 m / 74,655 m | none | new figure |
| D1 | Distance from A (the other tunnel exit reading here) | 28,299 m | n/a | not the same spot |
| P2 | Distance from the Terra Gateway station | 100,003 m | arrival 24,000 m | no |
| P2 | Distance from the Terra jump point | 146,601 m | arrival 18,000 m | no |
| P2 | Sideways offset from the line P1 to the station, 98,947 m short of it | 14,491 m | 0 expected for a straight-in arrival | no |
| P1 | Position along Crusader centre to Terra Gateway (70.263 Gm) | 35.655 Gm, 50.7 % | n/a | n/a |
| P1 | Sideways offset from that line | 21,938 km | at most about 3,700 km if the jump began anywhere at Orison's distance from Crusader's centre (7,450 km) | no |
| P1 | Line from the station back through P1, closest pass to Crusader's centre | about 44,500 km | n/a | not Orison |
| P1 | Same line, closest pass to Comm Array ST2-28 | 91 km | n/a | candidate start |
| P1 | Same line, closest pass to Cellin's centre | 448 km | Cellin arrival 423 km | candidate start |

## Does it make sense

**B makes sense.** It lies 364 m off the straight line from the Nyx Gateway to the Terra jump point, so the
jump was aimed at the jump point, not the station, and the game dropped the ship 18.9 km out. The baked arrival
radius for that jump point is 18,000 m. The planner uses that figure as is (`arrivalOf` in
`src/snares/lib/plan.ts`), so it is 903 m short for this reading. The start cannot be told apart: over 119.5 Gm
the Nyx station and the Nyx jump point give the same line.

**C2 makes sense as a jump, and breaks the simple reading of B.** It lies 1,071 m off the line from C1 to the Nyx
jump point, so again the jump point was the target, not the station. But it stops 16,457 m out, not 18,903 m.
Both jump points carry the same baked arrival radius, 18,000 m. So one reading is 903 m outside the baked
sphere and the other 1,543 m inside it: a 2,446 m spread around a mean of 17,680 m. A single multiplier on the
baked radius cannot give both.

**C1 says the area about 100 km from the Terra Gateway station is where the ship was sitting**, 13 km from P2.
That makes P2 a parked position, not a jump exit.

**N2 and N3 make sense, and match the baked data almost exactly.** Two legs: station Theta to the Nyx-Stanton
jump point, stopping 18,015 m from it (baked 18,000 m), then a 42 km hop from there to the Stanton Gateway
station, stopping 24,012 m from it (baked 24,000 m). Both are within 15 m of the baked radius measured straight
to the target, and within 13 m measured along the route. This is the first arrival with a station as the target
and the first with a size 2 drive. Both stops sit about 1 km to the side of the straight line (see the correction below).

**The N flight does not fit "faster drive stops closer".** The XL-1 is the fastest of the three drives and
stopped at the baked radius, between the Beacon (903 m outside) and the VK-00 (1,543 m inside). By braking
rate the order is XL-1 (11.7 Mm/s²), Beacon (22.0), VK-00 (28.7), and the stop distances run 18,015, 18,903,
16,457 m, so it does not follow braking rate either. Three readings at three different jump points.

**D2 and D3 repeat the N flight in Stanton.** A 75 km hop to the Nyx Gateway station stopped 23,993 m from it
(baked 24,000 m), then the jump to Terra stopped 18,016 m from the Terra jump point (baked 18,000 m). With N2
and N3 that is four XL-1 stops, all within 16 m of the baked radius: 18,015 and 18,016 m at two jump points,
24,012 and 23,993 m at two stations. D4, a 35 km hop from D3 to the Terra Gateway station, makes a fifth:
24,012 m. A hop of only 10.9 km still ended on the arrival sphere. All five sit 1.0 to 1.2 km to the side of the straight line.

**E2 is the second same-place, different-drive pair, and it agrees with the first.** Terra Gateway to the Nyx
jump point, the route C flew: the XL-1 stopped 18,016 m out, the VK-00 (C2) 16,491 m. With D3 against B that
is two jump points where the place is fixed and the stop distance changes with the ship: at Terra, Beacon
18,907 m and XL-1 18,016 m; at Nyx, VK-00 16,491 m and XL-1 18,016 m. The XL-1 has now stopped at 18,015 to
18,016 m at three jump points, in both directions.

**F1 is the first planet arrival, and it matches.** The jump from the Nyx jump point to Hurston ended
1,049,988 m from Hurston's centre; the baked arrival radius is 1,050,000 m. That is 12 m off across a target
58 times larger than a jump point, so the planner's radius is the stop distance and not a multiple of it (H1
stays dead: 1.05 × would be 1,102,500 m). The stop is 8.9 km to the side of the line to the centre, not the
1 km seen at jump points and stations; the target picked is not known (the centre, Lorville or a marker all
bake to the same point).

**F2 to F4 cannot be scored without their targets.** The gaps (979, 2,017 and 858 km in 12 to 21 s) are far too
fast for normal flight, so they are quantum hops around Hurston. F2 and F3 both sit 1,436 km from the centre
within 1 km of the equatorial plane, which reads as orbital markers; the data holds none. F4 is at Everus
Harbor's orbital distance but 1,841 km from its baked position.

**G3 to G6 repeat the pattern at a fourth jump point.** Hurston to the Pyro jump point, hop to the Pyro Gateway,
jump to the Nyx jump point, hop to the Nyx Gateway. Every XL-1 stop so far:

| Target kind | Along the route, short of the centre | Sideways | Straight-line | Readings |
|---|---|---|---|---|
| Jump point (baked 18,000 m) | 17,987 to 17,988 m | 999 to 1,001 m | 18,015 to 18,016 m | N2, D3, E2, G3, G5 |
| Gateway station (baked 24,000 m) | 23,962 to 23,996 m | 989 to 1,220 m | 23,993 to 24,017 m | N3, D2, D4, G4, G6 |
| Planet (baked 1,050,000 m) | 1,049,950 m | 8,946 m | 1,049,988 m | F1 |

Five jump point stops across four jump points and two systems agree to 1 m. G5 repeats E2 at the Nyx jump point
from a different direction (from Pyro, not Terra) and gives the same 17,988 m and 1,001 m, so the result does
not depend on the approach. The stop is about 12 m inside the baked radius along the route and 1,000 m to the
side of it. G1 and G2 are more hops around Hurston with no target on record; G2 is on the same 1,436 km
equatorial ring as F2 and F3.

**The Hurston hops are orbital-marker hops (confirmed by the pilot).** A target behind the planet cannot be
jumped to directly, so the route goes by an OM point first. That accounts for F2, F3 and G2 on the 1,436 km
ring. The baked file holds no OM points, but the planner derives them at load (`src/snares/lib/markers.ts`):
see the next paragraph. The pilot also notes that
stations and planets rotate. That accounts for F4 and G1 sitting at Everus Harbor's orbital distance but
1,800 to 1,900 km from its baked position: the baked position is one fixed spot on an orbit the station moves
round. Two consequences for the planner: a route to or from a body near a planet may have an OM leg the planner
does not draw, and a baked position for anything orbiting a planet is only good for its orbital radius, not
where it is at a given time. It may also bear on F1's 8.9 km sideways offset.

**The OM radius in the planner is right; "markers hold still" is not.** `markerRadius` gives Hurston
√2 × 1,008,900 + 10,000 = 1,436,800 m. F2 is 1,436,788 m from the centre, F3 1,436,248 m, G2 1,436,412 m, all
within 1 km of the equatorial plane (a marker's own arrival radius is 1,000 m, so a stop can be up to 1 km
inside the ring). But the stops are not on the x and y axes where `markersOf` puts OM-3 to OM-6: they are at
122.25°, 33.08° and −39.51° round Hurston. Taking Hurston's baked spin (2.48 h, 0.0403°/s) back out to the time
of the first row puts them at 121.44°, 31.43° and −58.54°, which is 31.44°, 31.43° and 31.46° past a quarter
turn. So the three stops are three markers exactly 90° apart on a frame that turns with the planet at the baked
rate, over 7.5 minutes. `src/snares/lib/spin.ts` says orbital markers hold still; these three readings say they
turn with the body. Each stop is 730 to 1,170 m from a marker placed on that turning frame at the model radius.

**Crusader confirms it, and gives the phase: the markers are on the same turning frame as the stations.** The
pilot named K2 as OM-5, which `markersOf` puts on the body's +x axis. K2 is at 279.52° round Crusader, at the
model radius to 50 m. Twenty-one seconds later K3 is a stop for Seraphim Station, and Seraphim's baked local
position has to be turned 280.0° to sit there. Crusader turns 0.41° in those 21 s, so the marker frame was at
279.93° when the station frame was at 280.0°. Hurston says the same: the three OM stops put the marker frame at
31.44° past a quarter turn, that is 121.44°, and Everus Harbor needed a turn of 121.43°. Two planets, and at both
the orbital markers turn by exactly the angle the low-orbit station does. So OM-3 to OM-6 belong in the body's
rotating frame with the same turn as its stations (`Turns` in `src/snares/lib/spin.ts`), with OM-5 on local +x
as `markersOf` already has it. One angle per body then places both.

**K1 is the second planet arrival and matches to the metre.** Pyro Gateway to Crusader ended 7,972,500 m from
the centre; baked arrival 7,972,500 m. It is 6,623 m to the side of the line to the centre (Hurston was 8,946 m),
so planets do not show the 1,000 m sideways offset that points, stations and jump points do. The K flight is
also the second "planet first, then its station" route: Crusader, one OM, Seraphim.

**Arial: a moon's markers turn with it too, and the moon marker radius in the planner is about 2.5 km short.**
Parked at Arial OM-6 the ship was carried 0.64° round the moon in 35 s, exactly the baked 5.51 h spin, and the
next marker stop was 89.98° from it once that drift is allowed for. So equatorial markers ride the body's turn
at a moon as at Hurston and Crusader. The two stops are 503,907 m and 504,137 m from Arial's centre.
`markerRadius` gives 501,515 m (√2 × obstruction + 7,177 m for a moon). A marker stop is at most about 1.4 km
from its marker, so the marker cannot be at 501,515 m. With the planet margin of 10,000 m the radius would be
504,338 m and the stops would sit 201 m and 431 m inside it, the same way the Hurston stops sit 12 to 552 m
inside its ring. One moon only: the planner's comment says the 7,177 m margin fits measured distances at most
moons, so Arial may be an exception or the measured figures were stop distances, not marker distances.
With OM-6 on local −x, Arial's turn at 17:28:26 was 249.3°; the unnamed second marker then falls on local +y,
which the planner calls OM-3.

**A full lap of Arial's equatorial markers (Q5 to R6) settles it.** OM-6, three more markers and back to OM-6 in
123 s, with a parked reading at each. Taking Arial's baked spin out, the nine readings sit at 180°, 90°, 0° and
270° in the moon's frame to within 0.06°, and the return to OM-6 lands 0.06° from where it started. Each parked
pair shows the drift at the baked rate. The hops are 711 to 712 km, which is √2 × 504 km: a quarter turn of a
504 km ring. All five stops are 503,647 to 504,332 m from the centre, so the ring is at about 504.3 km, not the
planner's 501.5 km. The order flown ran OM-6 (local −x), then local +y, local +x, local −y, which the planner
numbers OM-3, OM-5, OM-4. The pilot confirmed the order flown as OM-6, 3, 5, 4, 6, so the planner's numbering
and axes are right: OM-3 local +y, OM-4 local −y, OM-5 local +x, OM-6 local −x. A second lap two minutes later
(S1 to S4) lands at 90.0°, 0.0°, 270.0° and 180.0° in the same frame, 503,656 to 504,322 m out.

**Aberdeen fixes the moon marker radius: √2 × obstruction + 10,000 m, the same margin as a planet.** The pilot
flew Aberdeen OM-2, OM-6 and OM-1. A polar marker does not turn, so its position depends only on the radius,
and a marker stop sits √2 × 1,000 = 1,414 m from its marker (1,000 m short, 1,000 m to the side). With the
planner's moon margin of 7,177 m the two polar stops would be 1,765 m and 1,755 m from their markers. With
10,000 m they are 1,415 m and 1,414 m. That is two independent stops agreeing to a metre, and it is the same
figure Arial's ring pointed to (504,338 m). So `MOON_MARGIN` in `src/snares/lib/markers.ts` should be 10,000,
not 7,177, at least for Hurston's moons. The tests in `routing.test.ts` pin Daymar, Yela and microTech to the
old figures; the player-measured distances behind them may have been stop distances. OM-2 is on −z and OM-1 on
+z, as the planner has them.

**T5: the rotating zone reaches the pole.** Parked at the OM-1 stop for 278 s the ship turned 10.726° about
Aberdeen's axis, staying 714.5 m from it at the same height: a 134 m move. That gives a spin of 2.592 h ± 0.009 h
against 2.60 h baked. The marker itself is on the axis and so does not move, but a ship stopped beside it does,
slowly (2.9 m/s here against 270 m/s at Aberdeen's equatorial ring). A snare parked at a polar marker stop is
the one place near a turning body where the planner's fixed coordinates stay good.

**Moon to moon is direct inside the planet's adoption radius.** From Arial the starmap plotted Aberdeen as one
72.66 Mm leg (screenshot), and the jump flew 72,664,275 m with no stop at Hurston, ending 437,702 m from
Aberdeen's centre (baked arrival 437,700 m).

**Polar markers are where the planner puts them.** Q2, the stop for Hurston OM-1, is 1,400 m below the point
1,436,800 m up Hurston's +z axis and 198 m off the axis, 1,414 m from it in all: 1,000 m short and 1,000 m to
the side, the same as a Lagrange point (a marker's baked arrival radius is 1,000 m). So the planet marker
radius is right to within a few metres, and OM-1 is on +z and does not turn.

**Everus Harbor turns at the same rate, as the planner already models.** F4 and G1 are 405 s apart and 279 km
apart. Turning the station's baked local position by 121.43° at the first row, plus the baked rate, puts it
2,457 m from G1 (parked at the station) and 23,259 m from F4, a stop for a station whose baked arrival radius is
24,000 m. One turn angle and the baked spin rate fit both.

**H2 is not a bad drop-out: the jump went to the Lagrange point, not the station.** The pilot reported being
dropped about 2.2 Mm from CRU L1. H2 is 1,406 m from the baked Lagrange point `Stanton2_L1` (988 m short of it
along the route, 1,000 m to the side; its baked arrival radius is 1,000 m). The station, CRU-L1 Ambitious Dream,
is baked 2,952 km from that point, and H2 is 2,975 km from the station. The next hop (H3) went to the station
and stopped 24,012 m out. So "CRU L1" in the starmap picked the Lagrange point, which is a separate target
about 3 Mm from the station, and the data agrees with the game on both. The measured gap is 2.98 Mm, not 2.2 Mm.

**The J flight (Alpha Wolf, VK-00) lands on the baked radius exactly, and takes the drive out of the picture.**
Along the route the Wolf stopped 1,000 m, 24,000 m, 18,000 m and 24,000 m short of four targets baked at exactly
those figures, each time 1,000 m to the side. The M80 on the XL-1 stopped 988 m, 23,991 m and 17,988 m short of
the same kinds of target, with the same 1,000 m to the side. So between a size 1 VK-00 in a Wolf and a size 2
XL-1 in an M80 the difference is 9 to 12 m, not kilometres. J4 against G3 is the same jump point (Pyro): 18,000 m
and 17,987 m.

| Target kind | Baked | M80, XL-1 (along, side) | Alpha Wolf, VK-00 (along, side) |
|---|---|---|---|
| Lagrange point | 1,000 m | 988 m, 1,000 m | 1,000 m, 1,000 m |
| Jump point | 18,000 m | 17,987 to 17,988 m, 1,000 m | 18,000 m, 1,001 m |
| Station | 24,000 m | 23,991 to 23,996 m, 1,000 m | 24,000 m, 1,000 m |

**L1 and L2 repeat I2 and I3 in the other ship.** Seraphim Station to HUR L1, then the hop to Green Glade: the
Wolf stopped 1,000 m and 24,000 m short, the M80 had stopped 988 m and 23,991 m short of the same two targets.
That is the cleanest same-place pair in the set, and it puts the whole ship and drive difference at 9 to 12 m.
The jump left Seraphim in one straight leg to the Lagrange point (1,001 m sideways from the line K3 to HUR L1),
so leaving a planet's station needs no OM stop when the planet is not in the way. Fourth Lagrange pair showing
point first, station second.

**That leaves C2 and B as the odd ones, and the drive does not explain them.** C2 was also a VK-00 (in a
Scorpius) and stopped 16,457 m short of a jump point; the Wolf's VK-00 stopped 18,000 m short of one. B (Mantis,
Beacon) stopped 18,903 m short. Both are from 2026-12-22, before the routine of reading the moment the jump
ends, and whether either was a raw exit was never known. The likeliest reading now is that the ship had been
moved before the reading was taken. A real 1.5 km hull effect (Scorpius against Wolf, same drive) is the other
possibility and one Scorpius jump would rule it in or out.

**J2 and J3 are the third Lagrange pair.** "HUR L5" as the target ended at the Lagrange point, 1,079 km from
HUR-L5 High Course Station (baked gap 1,056 km), and the station was a second hop.

**I2 and I3 are the same thing at HUR L1.** The pilot reported a drop-out 4 Mm short, then a second jump closer.
I2 is 1,406 m from the baked HUR L1 Lagrange point (988 m along the route, 1,000 m to the side, identical to
H2) and 4,036 km from HUR-L1 Green Glade Station; the baked gap between point and station is 4,013 km. I3 is
24,012 m from the station. So this is a rule, seen twice: a jump to a Lagrange station from far off ends at the
Lagrange point, 3 to 4 Mm from the station, and the station is a second hop. It is the same shape as "planet
first, then its station" below. The planner draws one jump straight to the station. For a snare, the long leg
ends at the Lagrange point and the last leg is a fixed 3 to 4 Mm line from the point to the station.

**H2 is the smallest target yet and settles multiplier against offset.** Along the route the XL-1 stops 12 m
inside the baked radius at every size: 988 m for 1,000 m, 17,988 m for 18,000 m, 23,992 m for 24,000 m. A
multiplier would scale with the target. On top of that sits a constant 1,000 m sideways, so the straight-line
distance is √(arrival² + 1,000²) less a few metres: 1,406 m, 18,016 m, 24,012 m. For a 1 km target that is 41 %
over the baked radius; for anything 18 km and up it is under 0.1 %. Hurston (F1) is the exception at 8.9 km
sideways.

**Planet first, then its station (pilot's report).** Everus Harbor and other stations that orbit a planet cannot
be picked as a target from across the system: the jump goes to the planet, and the station is picked from
there. The F rows show it: Nyx jump point to Hurston (F1, stopped on Hurston's 1,050 km arrival sphere), two OM
hops (F2, F3), then Everus Harbor (F4). The planner does not model this. `findPath` in
`src/snares/lib/routing.ts` only adds stops when a body blocks the straight line, so with a clear line it draws
one jump straight to the station from anywhere. For a snare that matters: the long leg ends at the planet's
arrival sphere, not at the station, and the last leg to the station is a short hop from the planet or an OM
point. Each body carries a baked `adoption` radius (Hurston 128,354,900 m, Everus Harbor 25,000 m) that nothing
in `src/snares/lib` reads; whether that is the range inside which a planet's children can be targeted has not
been tested.

**Starmap check from HUR-L1 Green Glade Station (screenshot, 2026-12-23).** Everus Harbor can be picked as the
destination from 1.28 Gm away. The game then plots two legs itself: Current Location to Hurston (1.28 Gm, 17 s,
6.43 SCU), then Hurston to Everus Harbor (769.63 km, 0 s, 0.00 SCU). So "planet first" is not a limit on what
can be picked; it is the route the game builds, with the planet as a stop it inserts. The planner should do the
same: keep the station as the destination and add the planet's arrival point as a stop. 1.28 Gm is well outside
Hurston's baked `adoption` radius (128 Mm), so this fits "outside the parent's adoption radius, route by way of
the parent" but does not prove it; a check from inside 128 Mm would. The second leg is 769.63 km on this plot;
where the game puts the station at that moment sets it.

**Same check for Magda: moons route by way of their planet too, with nothing in the way.** From the same spot the
plot to Magda is Current Location to Hurston (1.28 Gm, 17 s, 6.43 SCU), then Hurston to Magda (93.09 Mm, 5 s,
0.46 SCU), 1.38 Gm in all. The straight line from the station to Magda is 1.233 Gm and passes 94,247 km from
Hurston's centre, nowhere near its 1,009 km obstruction sphere. So the stop at the planet is not about a body
blocking the line: a target that belongs to a planet is routed through that planet when the ship starts outside
the planet's neighbourhood. `findPath` models only the blocked-line case. Baked Hurston to Magda is 94.25 Mm
centre to centre; the plotted 93.09 Mm is that less roughly the two arrival radii.

**M2 and M3: the plotted route was flown as plotted, and the first moon arrival matches.** The jump to Magda
stopped at Hurston 1,050,001 m from its centre (baked 1,050,000 m), then at Magda 507,876 m from its centre
(baked 507,874.7 m). The second leg was 93,096,538 m; the starmap had said 93.09 Mm. Sideways offsets were
2,751 m at Hurston and 1,167 m at Magda. Three planet arrivals now give 8,946 m, 6,623 m and 2,751 m sideways,
so at a planet the offset is not a constant. The planner gives Magda's orbital markers a radius of 496,283 m,
which is inside Magda's 507,875 m arrival sphere; the OM hops next will show whether that holds.

**Starmap check from Magda: one leg to Everus Harbor.** From the Magda arrival point (M3, 93.6 Mm from Hurston's
centre) Everus Harbor plots as a single leg: Current Location to Everus Harbor, 93.50 Mm, 5 s, 0.46 SCU. No stop
at Hurston. From HUR-L1 (1.289 Gm out) the same destination plotted by way of Hurston. Hurston's baked
`adoption` radius is 128,354,900 m: the ship was inside it at Magda and outside it at HUR-L1. One point each
side, so the threshold is somewhere between 93.6 Mm and 1.289 Gm and the adoption radius is the only baked
figure in that gap. Working rule for the planner: starting outside a planet's `adoption` radius, a jump to
anything that belongs to the planet stops at the planet's arrival sphere first; starting inside it, the jump is
direct (subject to the blocked-line rule). A check from just outside 128 Mm would pin it.

**O1: a ship stopped at a moon's arrival sphere is carried round with the moon.** Between M3 and O1 the Wolf sat
still for 129 s. Its `/showlocation` moved 58,775 m: same 507,876 m from Magda's centre, same z to the
micrometre, but 6.64° further round. Magda's baked spin (1.94 h) gives 6.65° in 129 s. So the arrival sphere is
inside the body's rotating zone and a parked ship turns with it, at 456 m/s here. For a snare parked at an
arrival sphere this is good news (it stays put relative to the body's frame) but the planner's fixed system
coordinates for that spot go stale at the body's turn rate. It also means a reading taken some time after a
stop near a body is not where the ship stopped; B and C2 were at jump points, which do not turn, so this does
not explain them.

**O3 repeats it at a planet.** Parked at Everus Harbor's arrival point for 93 s, the ship's reading moved
67,521 m round Hurston (726 m/s) at a fixed 1,155,241.8 m from the centre and a fixed z. That is 3.710°, against
3.750° from the baked 2.48 h spin; the 1.1 % shortfall is what a one-second error in a 93 s gap gives, so it is
not a measured difference. A second reading from the same parked spot ten minutes or more apart would measure
the spin rate to about 0.2 %.

**O4 measures Hurston's spin: 2.484 h ± 0.007 h, against 2.48 h baked.** A third reading from the same parked
spot, 341 s after O2, is 13.727° further round at the same radius and height. The ±0.007 h is a one-second
timing error on each end. The baked spin is right to within 0.3 %, so a turn angle set from one reading stays
good to about 0.5° (9 km at Everus Harbor's orbit) for an hour.

**O2: the one-leg jump to Everus Harbor was flown as plotted, and the baked spin rate holds over an hour.** The
leg was 93.47 Mm (plotted 93.50 Mm) with no stop at Hurston. Placing the station with the turn fitted from the
16:11 readings (121.43°) and the baked spin for the 64 minutes since (154° of turn) puts it 19,373 m from O2,
against the 24,021 m this ship stops at. That is 4.6 km of error at a 1,036 km orbit radius, about 0.25°,
which is within what the first fit could carry (it was set from a ship parked 2.5 km from the station). So
Hurston's baked spin is good to roughly 0.2 % over an hour.

**Starmap check: a Lagrange station is plotted by way of its Lagrange point (screenshot, from Aberdeen).** With
HUR-L1 Green Glade Station itself picked as the destination, 1.34 Gm away, the plot is Current Location to
HUR L1 (1.34 Gm, 17 s, 6.70 SCU), then HUR L1 to the station (4.01 Mm, 1 s, 0.02 SCU). So the earlier
drop-outs at CRU L1, HUR L1 and HUR L5 were stops the game inserted, not a wrong target, and the station
behaves as a child of the Lagrange point exactly as Everus Harbor behaves as a child of Hurston. One rule then
covers every case seen: **a jump to a place is routed through that place's parent, stopping at the parent's
arrival radius, unless the ship starts inside the parent's `adoption` radius.** Hurston 128 Mm (Everus Harbor,
Magda: by way of Hurston from 1.29 Gm, direct from 94 Mm; Arial to Aberdeen direct). Lagrange points 600 km
(station by way of the point from anywhere further out; the second hop starts 1.4 km from the point, inside
600 km, and is direct). The baked data gives the Lagrange stations `parent: StantonStar`, not the Lagrange
point, so the planner needs the station tied to its point (the point's children already name it as parent, for
example `Stanton1_L1_01`). Not yet seen: whether the rule chains (far away to a moon's surface outpost:
planet, then moon, then outpost).

**Correction to the sideways figures (2026-12-23).** The first version of this note gave B and C2 as 0 m off the
line and D3 as 1,448 m. Those came from a subtraction that loses precision on 100 Gm legs; redone with exact
arithmetic they are B 364 m, C2 1,071 m, N2 1,000 m, D3 1,000 m, E2 1,001 m. Short hops were not affected
(N3 996 m, D2 1,220 m, D4 996 m). So the sideways offset is about 1,000 m on every XL-1 and VK-00 stop, in two
systems and in both directions along the same route. That rules out a baked centre being off; it reads as the
game putting the exit 1 km to the side of the route. The XL-1 long jumps all give 17,988 m along the route and
1,000 m to the side. B at 364 m is the odd one, and it is the reading whose start is not known.

**D3 against B is the first same-place, different-drive pair.** Same route (Nyx Gateway to Terra), same jump
point: the Beacon stopped 18,903 m out, the XL-1 18,016 m. The two points are 1,114 m apart. The place is the
same, so the 887 m difference is the ship or drive, or how the reading was taken (B's start and whether it was a
raw exit are not known).

**D1, if it is the tunnel exit, says the exit point is not fixed.** It is 26.5 km from the jump point; A was
41.9 km from it, and the two are 28.3 km apart. D1 is also 16 km off the station-to-jump-point axis that A sat on.

**A is new information, not a check.** The data holds no tunnel exit point. This one sits 41.9 km from the jump
point, in line with the station and the jump point, on the far side from the station.

**P1 and P2 do not make sense yet**, and both for the same reason: the start, the target and how the readings
were taken are unknown. P1 is about 18,000 km further from the direct Orison route than any start at Orison
allows. P2 is on neither arrival sphere at the Terra Gateway and is 128 km from B.

## Hypotheses

Each has what would confirm or kill it. None is tested beyond the readings above.

| # | Hypothesis | For | Against | Test |
|---|---|---|---|---|
| H1 | A jump ends at 1.05 × the baked arrival radius, not 1.0 × (planner) and not 1.1 × (`rules.arrivalRadiusScalar`, baked but unused). | B: 18,903 / 18,000 = 1.050. | **C2: 16,457 / 18,000 = 0.914, same baked radius. Dead as a plain multiplier.** | Arrive at targets with different arrival radii: a station (24,000 m), a planet (Hurston 1,050,000 m). A multiplier gives 25,200 m and 1,102,500 m; a fixed offset gives 24,900 m and 1,050,900 m. |
| H2 | Arrival distance depends on the ship or drive (where it finishes braking), around the baked radius. | B and C2 differ by 2,446 m at jump points with the same baked radius. Fits if they were flown in different ships (B is CyberBully's, C is ours). | Different ships and drives: B was a Mantis on a Beacon (161 Mm/s) and stopped 18,903 m out; C2 was a Scorpius on a VK-00 (210 Mm/s) and stopped 16,457 m out. The faster, harder-braking drive stopped closer. Two readings at two different jump points, so H9 is not ruled out. **N2: an M80 on an XL-1 (264 Mm/s, the fastest, and the weakest braking) stopped 18,015 m out, between the other two. Stop distance follows neither speed nor braking rate across the three.** **D3 against B: same jump point, same route, XL-1 18,016 m, Beacon 18,903 m. The XL-1 gave 18,015 and 18,016 m at two different jump points, so for that drive the place does not matter. E2 against C2: same jump point, same route, XL-1 18,016 m, VK-00 16,491 m. Two same-place pairs, both showing a drive or ship difference of 0.9 to 1.5 km.** What is left open is ship against drive (three hulls, three drives, never crossed), and why the order is VK-00, XL-1, Beacon. **J flight: a VK-00 in an Alpha Wolf stopped at exactly the baked radius four times (1,000, 18,000, 24,000, 24,000 m along the route), 9 to 12 m from the XL-1's figures. The drive does not move the stop by more than about 12 m. Dead as an explanation for B and C2.** | Same route, same target, two different drives. |
| H3 | The interdicted jump did not start at Orison. It started near Cellin or Comm Array ST2-28. | The back-traced line passes 448 km from Cellin's centre (its arrival sphere is 423 km) and 91 km from ST2-28, and 44,500 km from Crusader. | "Coming from Crusader / Orison" as reported. | Record `/showlocation` before spooling on the next run. |
| H4 | The interdiction moved the ship far off its route (an NPC interdiction placing the ship at an encounter site, not a snare bubble on the line). | P1 is 18,000 km or more off the Orison route. A Mantis bubble is 20 km, which cannot explain it. | H3 explains the same offset without it. | A reading with a known start and a known interdictor. If the start is on record and P1 is still off the line, H4 holds. |
| H5 | The route was plotted around something, so it was not one straight leg. | Nothing yet. | Nothing sits between Crusader and the Terra Gateway that the data marks as blocking. | Note in each reading whether the route showed more than one leg. |
| H6 | P2 is not a raw jump exit: the ship was flown or resumed after the interdiction. | It is on neither arrival sphere and 14.5 km off a straight-in line. C1, a known pre-spool position, is 13 km from it. | 100,003 m from the station is very close to a round 100 km. | Ask how P2 was taken. |
| H7 | A jump resumed after an interdiction, or aimed at the station, ends 100 km out. | P2 is 100,003 m from the station. | The baked station arrival is 24,000 m. **N3: a jump aimed at a gateway station ended 24,012 m out, not 100 km. Dead for a clean station arrival; a resumed jump after an interdiction is still untested.** | One clean arrival with the Terra Gateway station as the target. Also kills or keeps H6. |
| H8 | A jump tunnel drops ships about 42 km beyond the jump point, on the station-to-jump-point axis. | A. | One reading, one jump point. **D1 (if a tunnel exit) is 26.5 km from the same jump point, 28.3 km from A and 16 km off the axis: no fixed exit point.** | The Nyx-side exit, and exits at the Pyro and Terra jump points. If the distance repeats, it is worth baking as a place to snare. |

| H9 | The two jump points do not have the same real arrival radius, or their baked positions are off by a kilometre or two along the Terra-Nyx line. | B and C2 stop at different distances. | Both are baked at 18,000 m from the same kind of record. N2 at a third jump point lands on 18,000 m, so the three places give three figures with three drives: still cannot split place from drive. **Now weak: the XL-1 stopped at 18,015 m (Nyx side) and 18,016 m (Terra), and at Terra the Beacon stopped 887 m further out than the XL-1. E2 at the Nyx jump point is 1,525 m further out than C2. Unlikely.** | Same ship, same drive, both directions. If the spread stays, it is the places; if it goes, it is the ship (H2). |
| H10 | The planner's raw arrival radius is good to within about ±10 %. | B +5.0 %, C2 −8.6 %, N2 +0.1 %, N3 +0.1 % (first station), D2 0.0 %, D3 +0.1 %, D4 +0.1 %, E2 +0.1 %, F1 0.0 % (first planet), G3 +0.1 %, G4 +0.1 %, G5 +0.1 %, G6 +0.1 %, H3 +0.1 %, I3 +0.1 %; H2 and I2 at 1 km Lagrange points are each +41 % straight-line (406 m) because of the 1 km sideways offset. Against a 20 km Mantis bubble a 2.4 km spread matters only for a snare parked right on the arrival sphere. | Twenty-nine readings: eight at jump points, eleven at stations, three planet arrivals (two planets), three moons, four Lagrange points. Nineteen of them (M80 with XL-1, Alpha Wolf with VK-00) are within 12 m along the route; the two that are not are B and C2 from the first day. No moon yet. Eleven of them are one drive (XL-1); the two off the radius are the only Beacon and VK-00 readings. | More arrivals at stations and planets. |

## Test plan

Every jump: `/showlocation` before spooling, the exact target picked, `/showlocation` at the exit before touching
the controls, ship and drive. Tick the box when the reading is pasted into the table above.

Routes are short on purpose (Hurston area, 1 to 30 Gm) so a set of three takes minutes. Arrival radii are the
baked ones. "Pyro JP" is the Stanton-Pyro jump point, 18,000 m, the same baked radius as the Terra and Nyx ones.

### Tier 1: needed before anything else means anything (12 jumps, one ship, two drives)

| # | Ship / drive | From | To (target) | Times | Answers |
|---|---|---|---|---|---|
| T1 | Scorpius, VK-00 | Everus Harbor | Pyro JP | 3 | Noise floor: how much the stop distance moves with nothing changed. |
| T2 | Scorpius, VK-00 | Nyx Gateway | Terra JP | 2 | H2 against H9. About 16.5 km means the drive sets it; about 18.9 km means the place does. |
| T3 | Scorpius, VK-00 | Terra Gateway | Nyx JP | 1 | Repeats C2 (16,457 m). |
| T4 | Scorpius, Beacon | Everus Harbor | Pyro JP | 3 | Drive effect, slowest size 1 (161 Mm/s) against T1. |
| T5 | Scorpius, fastest size 1 to hand (FoxFire 263, Atlas 259 or LightFire 239 Mm/s) | Everus Harbor | Pyro JP | 3 | Drive effect, third point. Two drives give a line through anything; three show whether it tracks speed or braking. |

- [ ] T1 ×3
- [ ] T2 ×2
- [ ] T3 ×1
- [ ] T4 ×3
- [ ] T5 ×3

### Tier 2: what the planner needs (17 jumps)

| # | Ship / drive | From | To (target) | Baked arrival | Times | Answers |
|---|---|---|---|---|---|---|
| T6 | Mantis, Beacon | Everus Harbor | Pyro JP | 18,000 m | 3 | Ship against drive: same drive as T4 in another hull. |
| T7 | Scorpius, VK-00 | Everus Harbor | HUR L1 (the Lagrange point, not the station) | 1,000 m | 2 | H1 revisited: multiplier or fixed offset, smallest target. |
| T8 | Scorpius, VK-00 | Everus Harbor | Any Comm Array ST1 | 20,000 m | 2 | Same, small target. |
| T9 | Scorpius, VK-00 | Everus Harbor | HUR-L1 Green Glade Station | 24,000 m | 2 | Same, station. Also H7 (does a station arrival end 100 km out). Short jump, 1.3 Gm. |
| T10 | Scorpius, VK-00 | Seraphim Station | HUR-L1 Green Glade Station | 24,000 m | 2 | Jump length: same target as T9 from about 30 Gm. |
| T11 | Scorpius, VK-00 | Everus Harbor | Arial | 511,725 m | 2 | Same, moon. |
| T12 | Scorpius, VK-00 | HUR-L1 Green Glade Station | Hurston | 1,050,000 m | 2 | Same, planet. |
| T13 | Scorpius, VK-00 | Seraphim Station | Hurston | 1,050,000 m | 2 | Jump length at a planet. |

- [ ] T6 ×3
- [ ] T7 ×2
- [ ] T8 ×2
- [ ] T9 ×2
- [ ] T10 ×2
- [ ] T11 ×2
- [ ] T12 ×2
- [ ] T13 ×2

### Tier 3: tunnel exits (9 jumps through, any ship)

Reading taken the moment the tunnel drops the ship, before flying.

| # | Exit | Times | Have |
|---|---|---|---|
| T14 | Stanton side of the Nyx jump point | 2 more | A |
| T15 | Nyx side of the same tunnel | 3 | none (the Levski reading was a copy of A) |
| T16 | Stanton side of the Pyro jump point | 2 | none |
| T17 | Pyro side of the same tunnel | 2 | none |

- [ ] T14 ×2
- [ ] T15 ×3
- [ ] T16 ×2
- [ ] T17 ×2

### Tier 4: the snare itself (two players, 6 pulls)

The Mantis parks with the snare on and reads `/showlocation`. The other ship reads before spooling and again the
moment it is pulled out.

| # | Mantis parked | Victim route | Times | Answers |
|---|---|---|---|---|
| T18 | On the line, about halfway | Everus Harbor to HUR-L1 Green Glade Station | 3 | Where a pulled ship lands relative to the snare: at the edge of the bubble, or at the Mantis. |
| T19 | 10 to 15 km off the same line | Same | 3 | Whether a route that only clips the 20 km bubble is still caught, and where the ship lands then. |

- [ ] T18 ×3
- [ ] T19 ×3

### Whenever it happens

- [ ] Any NPC interdiction: the pre-spool reading is already on record if the routine above is kept, so add the
      pull-out reading, taken at once, and what spawned (H3 against H4).

### Drives

Three drives in one hull is the minimum (T1, T4, T5). One drive in a second hull (T6) tells ship from drive. More
drives are only worth it if T1, T4 and T5 disagree with both speed and braking. Whether the Scorpius takes each of
these size 1 drives in game has not been checked; the baked data lists its stock drive as size 1.

## Still needed

- Nyx-side tunnel exit (the Levski reading, with its own coordinates).
- ~~One arrival with a station as the target (H1, H7).~~ Done: N3, 24,012 m against 24,000 m baked.
- Whether D1 was the tunnel exit, and the ship and drive for the D flight (taken as M80, XL-1).
- Which side of the route the 1 km sideways offset falls on, and whether it is the same every time.
- One Scorpius jump to a jump point, read the moment it ends (was C2's 16,457 m the hull or a moved ship).
- Where the 9 to 12 m between the M80 and the Wolf comes from (drive, or where each hull's position is measured from).
- ~~One arrival at a planet (H1: multiplier or fixed offset).~~ Done: F1, 1,049,988 m against 1,050,000 m baked.
- Which OM point each of F2, F3 and G2 was (they are 90° apart, but which is OM-3 to OM-6 is not known).
- Orbital markers turning with their body is now seen at two planets (Hurston, Crusader), each matching its station's turn to under 0.1°. `spin.ts` and `markersOf` need the equatorial markers on the turning frame; the polar ones (OM-1, OM-2) are unaffected. No code changed yet.
- ~~OM stops at a moon.~~ Done at Arial (Q5 to Q7): they turn with the moon. The moon marker radius is √2 × obstruction + 10,000 m at Arial and Aberdeen (polar stops fit to 1 m). Open: one OM stop at Daymar or Yela, which the planner's tests pin at the 7,177 m margin.
- Why planet arrivals sit 6.6 to 8.9 km to the side when everything else sits 1,000 m.
- ~~Whether a Lagrange station comes via its Lagrange point.~~ Yes: the starmap plots it that way with the station picked. Open: a plot from inside 600 km of the point (expected direct), and whether routing by way of the parent chains through two levels.
- A planet's station can be picked from 1.28 Gm, and the game inserts the planet as a stop. From inside the planet's `adoption` radius (Magda, 93.6 Mm from Hurston) the plot is one leg. Still open: a check just outside 128 Mm to pin the threshold, and does the same hold for surface places and Lagrange stations. Moons: yes (Magda from HUR-L1 plots by way of Hurston with a clear straight line).
- Start position, target, ship and drive for every reading from here on.
- How P1 was taken (H3, H4). P2 now reads as a parked position (H6 likely, H7 unlikely).
- The same ship and drive flown Terra to Nyx and back, jump point as target both ways (H2 against H9).

## Added 2026-12-23 evening: U1 to U6 (L-22 Alpha Wolf, VK-00)

Log rows 18:08:26 to 18:14:43. The logging script now writes `event`, `heading_to`, `dest_id`, `distance_m` and
`jump` columns; these rows have `event = manual` and the rest blank.

| ID | Time | Where | Result |
|----|------|-------|--------|
| U1 | 18:08:26 | Aberdeen OM-1 stop, still parked | 761 m from the 17:40:39 reading, same height |
| U2 | 18:08:50 | HUR L1, on the way to Green Glade | 1,000 m short + 1,001 m side (1,415 m); leg 1.341 Gm |
| U3 | 18:09:01 | HUR-L1 Green Glade Station | 24,000 m short + 1,001 m side (24,021 m); leg 4.04 Mm |
| U4 | 18:11:50 | Flown by hand to 12.9 km from the station | start of the next jump |
| U5 | 18:14:25 | CRU L1, on the way to Ambitious Dream | 1,000 m short + 1,001 m side (1,415 m); leg 28.73 Gm |
| U6 | 18:14:43 | CRU-L1 Ambitious Dream Station | 24,000 m short + 1,000 m side (24,021 m); leg 2.95 Mm |

The route plot for U5 and U6 (screenshot, taken after the jump had started) reads "Current Location, CRU L1
27.46 Gm, CRU-L1 Ambitious Dream Station 2.95 Mm". Second Lagrange station seen plotted by way of its point;
the 2.95 Mm second leg matches the logged 2,952,853 m.

Two more stop-overs at exactly arrival radius plus 1,000 m to the side. U2 and U3 leave from inside Hurston's
adoption radius (Aberdeen) for a Lagrange station and still stop at the point: the switch for a Lagrange
stop-over is the point's own adoption radius, not the planet's, as modelled.

## Cross-check against community-fitted values (2026-12-23)

Community-measured values for the planets and moons (rotation offset, marker radius, grid radius) were compared
with ours. The rotation offsets are in the planner (`src/snares/lib/turnOffsets.json`, 28 bodies); they are
fitted outside this project, not taken from the game files and not measured by us beyond the four bodies below.

**The turn has a clock.** `turn = offset + 360 × frac(hours since 2020-01-01 00:00 UTC / rotation hours)`
predicts every turn-dependent reading in the log:

| Body | Readings | Error |
|------|----------|-------|
| Hurston | OM-5, OM-4, OM-6 stops (16:11 to 16:19) | 0.02° to 0.06° |
| Hurston | Everus Harbor stops, 16:12 to 17:27 | at the station's baked local angle, within the 1 km arrival offset |
| Crusader | OM-5 stop and Seraphim stop (17:01) | 0.01° and 0.06° |
| Arial | 13 marker stops, two laps (17:28 to 17:32) | 0.06° to 0.14° |
| Aberdeen | OM-6 stop (17:35) | 0.04° |

0.1° is 2.5 km at Hurston's marker ring and 0.9 km at Arial's. So the turn of a body can be worked out from the
time alone; no reading per body is needed. This also confirms the marker numbering (OM-3 +y, OM-4 −y, OM-5 +x,
OM-6 −x in the body's frame) at Hurston, where the pilot had not named them.

Offsets used (degrees): Hurston 117.48148217, Crusader 242.31134234, Arial 23.73834708, Aberdeen 288.98119758.
The offsets are community-fitted; the game files hold none. Unknown: whether an offset survives a
patch, and whether the 0.1° at Arial is the offset or the rotation hours.

**Marker radius.** The community figure equals `√2 × obstruction + 10 km` to within 4 m on 13 of 16 bodies (Daymar 432,850,
Yela 458,310, Crusader, microTech, Hurston, ...), which backs dropping the old 7,177 m moon margin. On Arial,
Aberdeen and Magda it is about 1,490 m smaller (502,850 / 403,150 / 497,600). Our own stops say otherwise
for two of them: Aberdeen's pole stops are 1,414 to 1,415 m from a marker at 404,633 m, and Arial's ring
measures about 504.3 km. Ours is kept.

Grid radius, body radius and rotation hours agree with the game files (Crusader's grid is 15,000,000 there
against 14,900,000 in the files).
