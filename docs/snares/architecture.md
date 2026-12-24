---
title: Architecture
tags: [architecture, solver, data]
updated: 2026-12-23
---

# Architecture

Static single-page app (Vite, React, TypeScript). No backend. Deployed to GitHub Pages.

## Data flow

1. **sc-gamedata** reads the installed game: DataCore star map records plus the solar system object containers (`*.socpak`), which are the only source of positions. Output: `game-starmap.json` with `position` and `quantum` per location.
2. **`scripts/snares/build-data.mjs`** bakes `public/snares/universe.json`: per system the placed bodies (id, name, kind, position in metres, arrival and obstruction radii), the snare devices that project a sphere, quantum drives, global quantum rules. About 90 kB, committed.
3. The app fetches that file once and solves everything client-side.

## Modules

| Path | Role |
|------|------|
| `src/lib/solver.ts` | Corridor and coverage maths. Pure, no game knowledge. |
| `src/lib/plan.ts` | Picked locations to solved legs: spreads, route changes, obstruction, approach lines. |
| `src/lib/kinematics.ts` | Quantum travel time estimate. |
| `src/lib/share.ts` | Plan state to and from the URL hash. |
| `src/lib/plans.ts` | Saved plans: `localStorage` list, JSON export file, import with validation (`sanitizeState` runs every plan through the link codec, so a file gets the same limits as a link). |
| `src/lib/pick.ts` | What the pointer is on (`pickNearest`) and the order labels and picks follow (`mapRank`). |
| `src/lib/markers.ts` | Orbital markers (OM-1..6): `markersOf` a body, `withMarkers` for a system. Derived at load, not baked. |
| `src/lib/routing.ts` | `obstructions` on a straight line, `findPath`: the markers a blocked jump stops at, and `stopOverOf`: the parent a jump from far off stops at first. |
| `src/lib/spin.ts` | Places that turn with a body: `turned` positions for a set of turns, `nearestMarker` to a place, `hostOf` and `carried` for a ship at rest in a zone, `holdWindow`, `turnFrom` a position read in game and `turnMiss`, how far that reading can be from the place at best. |
| `src/lib/view.ts` | Depth for the flat map: `frontSpan`, the part of a line passing in front of a sphere, and `behind` for a point. |
| `src/lib/fleet.ts` | Several ships on one leg: `planFleet` gives each a role and a `Leg`; `entryPoints` and `ownHold` say where a snare leaves its catch and whether a dampener reaches it. |
| `src/components/Tabs.tsx` | `TabList` / `TabPanel`: the left rail and the result tabs. One tab stop, arrow keys move. |
| `src/lib/showlocation.ts` | Parse pasted in-game coordinates. |
| `src/lib/hits.ts` | `snareHits`: the planner in reverse. Every destination with a route crossing a snare at a given point, by traffic weight, on the last run or the run to a stop-over. Shown in Scout for a pasted position. |
| `src/components/MapView.tsx` | Canvas 2D map with an orthographic camera (pan, zoom, yaw, pitch). |
| `src/components/LocationPicker.tsx` | Type-to-filter location list. |
| `src/App.tsx` | State, layout, result panels. |

## Solver model

- A route is the straight line from an origin to the destination centre. Ships drop out at the destination's arrival radius.
- A target leaves from within `spread` of its origin, so the route is a cone narrowing to the destination: `spread * t / L` wide at distance `t` from the destination on a route of length `L`.
- A snare of radius `R` at point `S` fully covers a route when `offset + coneRadius <= R`, with `offset` the distance from `S` to the route axis.
- Both terms scale linearly with distance from the destination. So: find unit direction `u` minimising `phi(u) = max_i (sin(theta_i) + spread_i / L_i * cos(theta_i))`, then full coverage holds for distances up to `R / phi`. Minimised by a minimum-enclosing-ball iteration and a pattern-search polish.
- Near limit: `arrival + R`. If the far limit is below it, no full-coverage position exists; the solver then searches for the direction at the near limit with the highest mean coverage (area of each cone cross-section inside the snare).
- Route change legs start on the previous destination's arrival sphere, on the side the target came from, with `spread` set to the drift distance (never under the 1,000 m arrival offset). On a turning body's sphere the start is carried with the turn first (`restartAt`, see Turning places).

## Routes round a body

The game will not plot a jump through a star, planet or moon; it plots several jumps by that body's orbital markers. `findPath` models that as the shortest chain of clear jumps over the markers of whatever is in the way (Dijkstra over a handful of points, widened up to three times when a hop is itself blocked). `plotted` in `plan.ts` then restarts the route from the last marker: `origin` becomes the marker, `spread` √2 km (the stop lands 1 km short of the marker and 1 km to the side; Q2, T2, T4 measured 1,414.2 to 1,414.7 m), and `via` and `from` keep the stops and the true start for the map and the route table. `solvePlan` and the scout both go through it, so a place behind a planet counts with the direction it really arrives from. Without markers in the body list nothing is rerouted and the route is flagged as blocked, as before.

Marker positions are derived (`markers.ts`): six per body, OM-1 and OM-2 on the body's axis over the poles, OM-3 to OM-6 round the equator (local +y, −y, +x, −x), at `√2 × obstruction radius + 10 km`. The files hold the spawn rule and the 1 km arrival radius only. The radius, the numbering and the turn are checked against jump stops logged in game at Hurston, Crusader, Arial and Aberdeen ([field samples](research/qt-field-samples.md)); the routing itself is a model, not game data.

A jump from far off also stops at the destination's parent first, with a clear line or not (`stopOverOf`): a planet's station or moon by way of the planet's arrival sphere, a Lagrange station by way of its Lagrange point, a gateway station by way of its jump point. `plotted` adds that stop when the jump starts outside the parent's `adoption` radius and goes direct from inside it. The in-game route plot shows this (Everus Harbor and Magda by way of Hurston from 1.29 Gm, Everus Harbor direct from 94 Mm, a Lagrange station by way of its point); the adoption radius as the exact switch rests on one reading each side. The star map gives a Lagrange station the star as parent, and a jump point its gateway station; the route follows the object containers instead, where the station sits inside the point. The bake carries that as `inside` (sc-gamedata `containerParent`, kept only where it differs from `parent`). Data baked without it falls back to the nearest Lagrange point within 50 Mm and the jump point whose adoption sphere holds the station, which give the same stop for every Stanton and Nyx place and all but two Pyro asteroid bases.

A planet's and its moons' orbital markers take the planet's stop-over the same way (a guess: no far jump to a marker has been read; hops from close in go direct either way). Star markers have none. So the "catch it there" link, which keeps far origins, plans a marker on the line the planner's own station route flies.

These stops are the game's, not a route change, so their restart does not take the drift setting. Off a turning body the restart's spread is the 1,000 m arrival offset; on a planet's arrival sphere it is `restartAt`'s carried arc (below). Drift is only for a route change the pilot picks (`solvePlan` between legs).

**Gateways are caught at their jump point** (`catchDest`). "Find best catch" for a gateway searches at the jump point and moves the plan there. A snare plan into a gateway picked by hand says so in the verdict (`catchElsewhere`), with one click to plan it at the jump point. The hop from the hidden jump point on to the gateway station is 39 to 52 km in Stanton, so it starts inside the band where a snare could sit outside the station's arrival sphere; a snare plan into a gateway picked by hand stays infeasible. The scout, the best-catch search and `snareHits` plan a gateway's traffic at the jump point instead (G3 and J4 stop 18,000 m short of it + 1,000 m to the side), weighted as the gateway and listed as "jump point (for gateway)". `bestCatches` into a jump point leaves out its own gateway as an origin.

A jump ends at the target's arrival radius along the route and 1,000 m to the side (`ARRIVAL_OFFSET`): 22+ logged stops at jump points, stations, Lagrange points and markers agree to a few metres, with two ships and two drives. Which side is not predictable from the route (mostly the left with system +z up), so it is carried as spread, not as a direction.

## Turning places

A planet's or moon's container gives `planetRotationSpeed` (hours a turn, baked as `spin`) and `gridRadius` (baked as `grid`): the rotating zone. A place the container puts inside the zone is baked with `rides` (the body) and `local` (its offset from the body's centre, unturned); its `pos` is that same unturned instant. Outside the zone a place holds still. The files do not say where the turn is at any moment. The turn runs on a clock: `clockTurn` in `spin.ts` gives `offset + 360 × (hours since 2020-01-01 00:00 UTC / hours per turn)`, with a fitted offset per body in `lib/turnOffsets.json` (28 bodies, all three systems). Replayed against the raw log of 2026-12-23 (16 jump stops at equatorial markers and low-orbit stations of Hurston, Crusader, Arial and Aberdeen, the turn that best gives the stop's 1,000 m short and 1,000 m to the side against the clock's): 0.003° to 0.10°, which is 18 m at Aberdeen's ring, 0.3 to 0.5 km at Arial's, 1.6 to 2.1 km at Hurston's and 4.2 km at Crusader's. Every miss but Aberdeen's has the same sign and equals a logged time 1 to 3 s late; the log keeps whole seconds, so offset error and logging delay cannot be told apart. One reading stands out: the jump from Magda into Everus Harbor (O2) ended 18.6 km from where the clock puts the station, not 24.0 km (0.31°, 5.6 km, if it were the clock; the clock was 0.07° off an hour before and 0.04° twelve minutes after, so it reads as the jump's end point lagging the station, not the clock). Parked pairs give the clock's rate to within a second of timing on spans up to 6 minutes at Hurston, Arial, Aberdeen and Magda, and Hurston's absolute turn holds over 76 minutes. The other 24 offsets are unchecked, and whether an offset survives a game patch is not known. `usePlanner` re-reads the clock every 10 s, so what is shown lags the game by up to 10 s: 0.4° at Hurston (7 km at Everus Harbor), 20 km at Seraphim. `PlanState.turnFix` holds a fix per body only when the pilot sets one by hand or from a pasted reading, kept as degrees off the clock (`withFix`), so a link (`tf=`) or saved plan opened later still turns with the body; it holds until "Follow the clock again". The slider sets the turn shown (the last tick's); a pasted reading is taken off the clock as it stands that instant, not the last tick, which would leave it up to 10 s of turn ahead for good. Angles pinned by links and saved plans from before the clock (`t=`, `turns`) are not read. The hold window and the hits for a pasted position are redone once a minute rather than on every 10 s tick (about 170 ms and 400 ms in Stanton). `turned` moves the riders before the planner sees them. The four equatorial orbital markers are derived with `rides` and `local` too and turn with the body; the two on the axis hold still.

Surface places keep standing for their body (`on`): a city is planned as its planet. Their `local` is used for what does not depend on the moment: `nearestMarker` gives the marker nearest a place, which no longer changes with the turn now that the markers ride it.

`holdWindow` scans time either side of now, re-plotting the routes with every involved body turned on, and reports how long the planned spot keeps its cover. A spot inside a body's zone is turned with it, on the assumption that a ship at rest there rides the zone.

The rule that the zone decides what turns, the direction of the turn and the parked-ship assumption are not stated in the files, but all three are now measured: a ship parked at an arrival sphere or a marker stop is carried round at the baked rate (Hurston 2.484 h measured against 2.48 h baked, Aberdeen 2.592 h against 2.60 h; Magda and Arial to within a second's timing error), anticlockwise seen from +z. A route that stops over on a planet's arrival sphere restarts from where the turn has carried it (`restartAt`): the middle of `STOP_DWELL`, 10 to 26 s, with half the arc as spread (restart 13.3 km round and spread 5.9 km at Hurston, 49.1 km and 21.8 km at Crusader). `restartAt` and `STOP_DWELL` were added on 2026-12-23 as a model, first with 12 to 45 s from the drives' cooldown and spool; the same day the window was fitted to the log instead: 22 prompt continuations, one pilot, VK-00 and XL-1, whole-second times, 10.1 to 25.9 s from stop to stop less the planner's travel time, median 17 s, three of them under the old 12 s floor. Five of those are stops on a planet's or moon's sphere, 15.7 to 20.9 s. The carry is measured; the wait is a fit to one pilot with no independent check, and three continuations after long jumps (26 to 34 s, travel time uncertain by seconds) hint the ceiling may be low. A slower target leaves from farther round; the spot panel says so.

The turn is set by pasting `/showlocation` at a turning station. A reading more than 4 km off the station's circle (`turnMiss`, a lower bound) is refused: a jump to a station ends 24 km out, and a reading there set the turn 0.97 to 1.03° wrong at Everus Harbor (16 to 25 km at Hurston's markers). An accepted reading shows how far it can be off.

## What rests on what

| Part of the model | Basis |
|---|---|
| Stop distance = baked arrival radius; 1,000 m to the side | Measured: 30+ stops, two drives, to a few metres. Which side: unknown, carried as spread |
| Marker ring `√2 × obstruction + 10 km`, stop √2 km from the marker | Measured at Hurston, Crusader, Arial, Aberdeen (pole stops 1,414.2 to 1,414.7 m). Other bodies, Pyro, Nyx: a fit carried over |
| Stop-overs (planet, Lagrange point, jump point) | Measured: three stops on a planet's sphere (F1, K1, M2, bound for a station or a moon), six or more Lagrange runs, six or more gateway runs. The `adoption` radius as the switch: bracketed only. Markers as destinations and moon-level stops: guess, unflown |
| Restart spread of a game-made stop (1,000 m, 1,414 m at a marker) | Measured end points; drift no longer applied |
| Ship at rest carried by the turn; baked spin | Measured on parked pairs to a second. Turn angle: a clock with a fitted offset per body, checked at four bodies to 0.003 to 0.10° (16 stops; whole-second log times, 1 s is 0.02 to 0.04°); the other 24 unchecked. A jump into a low-orbit station from outside the rotating zone: one reading, 5.6 km short of the model |
| Turn paste limit 4 km | Measured: jump-end pastes put Hurston's markers 23 to 24 km off the logged stops; a paste 2.5 km out puts them 1.0 to 1.1 km from the stops, where a true stop is 1.4 km |
| Stop dwell 10 to 26 s | Fit to one pilot's log; no independent check |
| Gateway traffic caught at the jump point | The stop there is measured; that a snare pulls on that run is not flown |
| Green-zone cut-off 30 km / 4 km | Game files for the numbers; "switches off" and "from the edge" are read from names. Not tested in game |
| Activation 3 s, fire 5 s, charge and drain | Game files; order inferred; net-up time in no file |
| Catch test: straight line, cone from `spread`, snare sphere clear of the arrival sphere | Model. No pull has been logged |
| Where a pulled ship ends up (`entryPoints`, Hold) | Assumption |
| Traffic weights, `servedWeight` | Hand-set judgment, not data |

The flights that would settle the open rows are listed in [field samples](research/qt-field-samples.md), "Still unknown".

## Dampen mode

A dampener pulls nothing out of quantum; it stops ships in range from spooling. Each route drops out at one point on the destination's arrival sphere, so the plan is the centre of the smallest ball enclosing those points, feasible when its radius is within the dampener range. When it is not, the candidate (the centre, each point, each close pair's midpoint) holding the most is used. `solver.ts: dampenPosition`.

The spot also stays outside the 4 km cut-off round every nearby armistice zone (`greenZones`, Law below). The ball's centre can lie deeper than the drop points: at Grim HEX, 14.6 km out where the cut-off ends at 16 km. The spot is then the best one on the surface of that cut-off (`holdAll`), or, when none there holds everything, the candidates moved straight out to it. `bestCatches` in dampen mode grows its groups with the same test.

## Best catch

Given only a destination, `plan.ts: bestCatches` grows groups of origins one snare position covers in full: greedy from each candidate, adding the route nearest the group's centre line while the group stays coverable. Ranked by the summed traffic weight of a group's origins. Heuristic, not a proven optimum. A group also has to work where the plan will sit (`placement`): an origin that would move the spot inside another place's 30 km cut-off is left out (`corridorDisabledBy`). This matters at gateways, whose zone is beside the jump point the catch sits at.

"Big places only" (on by default) narrows both the origins and the scout's targets to `isBig`: planets, Lagrange points, gateways and jump points, anything that trades or refines, a moon with such a place on its surface, and the Wikelo Emporium stations (by name, the files list no amenity there). A place given a priority of 1 or more by hand counts too, and a priority on a surface place counts for its body (`countsAsBig`).

The scout ranks a destination by `servedWeight`: its own weight plus that of every place whose jumps stop at it first (Hurston carries its stations and moons, HUR L1 its station). `snareHits` likewise credits a net on the run to a stop-over to the places beyond it (a net on the ArcCorp line into Hurston lists Everus Harbor, Magda and Aberdeen), but not for a start inside the stop-over's adoption radius, which goes direct.

`approaches` offers the runs as `plotted` flies them: the run on from a stop-over starts where the turn has carried the ship (`restartAt`), and, from a chosen start, a jump with a body in the way is offered as its last clear run from the orbital marker, with the stops named. Over every start a blocked jump is still skipped: its last run is the marker's own entry (bar the star's hidden markers), and routing every pair costs about 1 s in Stanton.

The "how to get there" line (`wayToSpot`) is the no-timing line out of the destination when it passes within the device's reach, else the closest quantum line from anywhere: a Lagrange station's markers can all pass 30 km off a spot that the run on from its point passes within metres of.

## Fleet

`planFleet(base, lead, members, ctx)` takes the leg solved for one ship and returns one `Leg` per ship, in the order ships were added. Because every ship is a leg, nothing downstream knows about fleets: the UI swaps the focused ship's leg in for `leg`.

- **Split**: greedy. The lead takes the largest group of routes it covers in full, the next net the largest group of what is left, and so on. Not proven optimal. A group must have a spot where the device works, so a lead that is switched off with every route can be fixed by splitting them.
- **Hold**: a dampen-mode leg whose drop points are the snare's entry points, the first point each route's line meets the snare sphere. Assumes a pulled ship stops where it enters the sphere.
- **Backstop**: same routes as the ship ahead, one snare width plus 2 km nearer the destination, clamped to its corridor.

A net that is switched off where it sits counts for nothing in the fleet's coverage, a holder paired with one stands by, and the verdict names the ship.

## Law

`armistice` and `monitored` radii per body come from sc-gamedata: armistice from `GreenZone` entities in a station's own container, monitored from `MonitoredZone` objects, whose reach is the entity record's default (50,000 km). `plan.ts: effectiveArrival` pushes the planning radius out to `armistice + standoff`; `Leg.security` reports the nearest armistice gap and who monitors the spot. Planets and moons are excluded: their containers hold surface zones only.

The device itself is switched off near an armistice zone (`GREEN_ZONE`, `disabledBy`). The bake carries `snareGreenZone` (`pulseGreenZoneCheckRange`, 30,000 m) and `dampenGreenZone` (`jammerGreenZoneCheckRange`, 4,000 m) per device, the same on every player device, and the HUD has "Q SNARE DEACTIVATED (GREEN ZONE)". That the range switches it off is read from those names; whether it counts from the zone's edge or centre is not in the files, and the planner takes the edge. Unlike the stand-off this is not a preference: a snare's corridor never starts closer than `armistice + 30 km` to its destination (`snareArrival`), the spot panel shows a "Switched off" line whatever the armistice setting, and the scout drops a spot that is switched off. The corridor does not avoid a neighbour's zone, so a plan can still land in one: a lone ship there reads 0%, with no fly-in, no hold time and no cover in the route table, and the verdict says whether moving along the corridor clears it (`clearElsewhere`). The position check tests the pasted position itself against the cut-off. With the default 30 km stand-off no plan moves; with none, Grim HEX goes from 38 to 42 km. Every Stanton zone ends 6 km or more inside its arrival sphere, so the drop points themselves are outside a dampener's cut-off, and the dampener is placed outside it too (Dampen mode above). With Big places only on, the scout drops no target for this in any of the three systems, in either mode (checked at one turn of the clock). Each fleet ship uses its own device's baked cut-off, 30 km and 4 km when the bake has none. `snareHits` does not check the pasted spot against the cut-off; `usePlanner` does (`hitsOff`).

A run can also be too short with no zone involved (Stanton's Nyx and Terra gateways to their jump points, whose stations have no armistice zone in the bake): the snare would reach into the area the ships leave from. The routes may all cross it, but the plan is not feasible, and the verdict names those runs (`tooShort`).

A jammer (`jammer` on a body, metres) is a dead zone: `monitoredAt` returns nothing inside one, and `jammedAt` names it. The data comes from `MonitorZoneJammer` entities in a station's container, a monitored zone of negative strength.

## Layout

Left is what you set, right is what you get. A rail picks one setup panel (Scout, Route, Ship and law, Plans). The result panel keeps the verdict visible and tabs the rest (Spot, Fly in, Verify, Timing), so editing a route never hides the answer. 

`useLayoutMode` in `src/App.tsx` picks the arrangement from two media queries and sets `layout-wide`, `layout-docked` or `layout-stacked` on `.app`:

| Mode | Width | Arrangement |
|---|---|---|
| wide | 1600px and up | Rail, setup panel, map, result panel. Panel widths grow with the screen. |
| docked | 821 to 1599px | One sidebar. The rail carries setup and result tabs; the verdict stays pinned above whichever is open. |
| stacked | 820px and under | Column: map, result, setup. |

The same three blocks (`setupContent`, `verdictHead`, `resultContent`) are arranged by each mode, so no content is written twice.

The Route panel folds the turning-body cards away while the clock sets them, and opens them when the destination itself turns. Every `/showlocation` paste box on the page shares one text, kept in memory only.

## Design language

Tokens and conventions follow SC-ORG-BOT (Deep Space surfaces, Orbitron labels, JetBrains Mono numerics, glow, tactical grid, chamfered primary action, status colours for status only) and rsi-plus (cyan accent, hairline borders, dense 13px controls). Fonts are self-hosted through `@fontsource`. See the comment at the top of `src/styles.css`.

## Map

Canvas 2D rather than WebGL: the scene spans 20 km to 60 Gm, which doubles handle and 32-bit GPU floats do not. The camera is orthographic with yaw and pitch, so top-down is the 2D view and rotating gives 3D.

Depth without a 3D renderer: the view is orthographic, so a body is a disc and a line stays straight. Lines that matter (the active routes, marker hops, turn paths, equators) are drawn under the bodies and collected as strokes; after the bodies, `frontSpan` gives the part of each stroke that lies over a disc and nearer the viewer than its centre, and that part is drawn again on top. `Tilt` sets a fixed lean; cues that only make sense leaned (equators, drop lines to the equator plane) are off in the top-down view.

Labels and picks share one order (`placeRank`): a place the game hides, such as a bare Lagrange point or a jump point, comes after the station beside it. Adoption rings are drawn only on places some jump stops at (`hostsOf`). The map key (`MapKey.tsx`) lists the marks; a red dashed route is one a star, planet or moon blocks, not one the snare misses.

## Decisions

- **Positions extracted in sc-gamedata, not here.** Keeps one tool responsible for reading game files; this repo only consumes its JSON.
- **Baked JSON committed.** Pages CI needs no game install.
- **Plan state in the URL hash.** Shareable without a server; `replaceState` so it does not flood history.
