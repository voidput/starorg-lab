---
title: "Cargo grids: grid sizes from the files, box placement, 3D view"
tags: [docs, cargo, ships, data, three]
updated: 2026-12-28
---

# Cargo grids

`cargo.html` (src/cargo: App.tsx, Scene.tsx, model.ts, colors.ts, main.tsx). Ships on a floor in 3D, each cargo
grid drawn as a bay of cells with the boxes that go in it. Home card group: Ships and builds. Baker:
`scripts/build_cargo.py`. Tests: `tests/cargo.test.ts`.

## What it does

- **Add a ship**: any ship with a cargo grid, up to 6 side by side. The same ship can go on twice, to compare two
  loads.
- **Boxes**: seven sizes, 1, 2, 4, 8, 16, 24 and 32 SCU. A new ship comes with a *full load*: as many boxes as fit,
  largest sizes first. Typing a count switches the ship to exactly the boxes typed; boxes that find no room are
  named under the counts ("No room for 3 × 32 SCU"). *Fill the rest* keeps the typed boxes and fills the free
  cells; *Empty* clears the ship; *Full load* goes back to the automatic load.
- **3D view** (three.js): drag to turn, right-drag or two fingers to move, wheel or pinch to zoom. *Reset view*
  puts every ship back in view, *Save picture* downloads the view as a PNG. The view is drawn only when something
  changes. A view nobody has turned yet is framed again when the page changes shape.
- **Grids table**: every grid of the ships on the floor: count, cells wide × long × high, SCU, and the largest box
  its record lists.
- **Ship panel**: under the boxes, the *auto-load* time and fee of the boxes now on the ship and the hangar or pad
  size it *sets down on*. A ship whose grids list one box size only (the Hull C: 32 SCU) says so, with a link to the
  loading docks.
- **Loading card**: per ship on the floor the boxes, SCU, auto-load and auto-unload time, the fee and the pad size;
  below it the files' values per box size.
- **Cargo services card**: the places whose star map record lists a loading dock, docking or a freight elevator, of
  one system or all, with their hangars and pads and the other services they list.
- **Link**: `?v=` holds the ships in order. `ID` is a full load, `ID:1.0.0.0.0.18.0` the boxes by size (1 to 32
  SCU), a trailing `:f` keeps to the listed box sizes (`ID::f` on a full load), a fourth part the modules in the
  ship (`ID:::0`, `ID:::0.1`). `channel=ptu` for PTU. The ships are
  also kept in localStorage `lab:cargo:v1`; the link wins when it has a `v`.

## Where the numbers come from

**Quantum drive.** `build_cargo.py` also bakes each ship's drive as delivered (`qd` = speed, both stage
accelerations, spool-up, cooldown; `qdn` its name) and the most common one as `drive`, for the trade page's round
times ([trade-routes.md](trade-routes.md)). This page does not use them.

**Modules.** A ship's own grids are those of its loadout as delivered. A ship port that carries a Module item (the
Galaxy's module bay, the Retaliator's front and rear bays) takes any module with the same tags; a module's cargo
grids are the CargoGrid items in the module's own loadout, however deep. `build_cargo.py` bakes them as the ship's
`mods` (`p` bay, `n` name, `scu`, `grids`), one entry per module that adds cargo, and a ship whose only cargo is in
modules (the Retaliator) is baked with no grids of its own. On the page a ship card lists them as checkboxes, one a
bay (`fitted`, `modsOf` in `model.ts`). The Galaxy's cargo module is 728 SCU in the records: two bays of 256 and a
216 SCU grid on the module's lift. Whether the game lets a ship fly with the lift grid loaded is not checked.

A cargo grid is an item on a ship hardpoint. Its entity record points at an `InventoryContainer` record
(`SCItemInventoryContainerComponentParams.containerParams`), which holds:

- `interiorDimensions`: the inside of the grid in metres. One cell is 1.25 m, the side of a 1 SCU box, so
  5 × 7.5 × 5 m is 4 × 6 × 4 cells, 96 SCU.
- `inventoryType.maxPermittedItemSize` and `minPermittedItemSize`: the largest and smallest item the record lists.

`game-ships.json` lists only the grids on a ship's own ports. Many ships hold theirs a level down, on a door, a
lift or a cargo bay item (Prowler Utility, Constellations, 400i, Auroras, Starlancer MAX's belly grids), so
`nested_grids` also walks the ship's default loadout in the raw records and adds every `CargoGrid` item it finds
(not inside a swappable module, and not one that permits no item). The bake stops when the grids add up to less
than `totals.cargoScu`; more is expected for those ships.

`build_cargo.py` reads the grid list and the ship's cargo total from sc-gamedata's `game-ships.json`
(`loadout.cargoGrids`, `totals.cargoScu`) and the sizes from the raw records (`scripts/records.py`). The datasets do
not carry grid sizes, so this is a local bake like ordnance; it is not in the Data Sync workflow. The bake stops
if a grid is not a whole number of cells or if a ship's grids add up to less than its cargo total. In LIVE
5.0.205.51942 all 134 ships with cargo pass both checks. A grid item with no container record holds nothing and is
skipped (the Hull A's cargo plate, the Javelin's grids).

`public/cargo.json`: `{ channel, build, cell, ships: [{ id, name, role, scu, bb?, grids: [{ n, d: [x, y, z], c, max?, min? }] }], loading?, pads?, places? }`.
`d` is cells wide, long, high; `c` how many of that grid the ship has; `max` / `min` in cells (`min` only when it
is above one cell); `bb` the ship's bounding box in metres as `game-ships.json` gives it.

- `loading`: `{ load, unload, fee, box: { "1": [load s, unload s, aUEC], ... "32": [...] } }`. Seconds from
  `game-cargo.json` `loading` (`autoLoadingBaseLoadingTime`, `autoLoadingBaseUnloadingTime`,
  `autoLoadingBoxLoadingTime`, `autoLoadingBoxUnloadingTime`), fees from `game-shops.json` `commodities`
  (`autoLoadingBasePrice`, `autoLoadingBoxPrices`).
- `pads`: the game's landing pad sizes, smallest first, from the raw `landingpadsize/*.json` records:
  `{ n, s: [wide, long, high] in metres, l? }`. `l` is the letter the star map's amenities use (S, M, L, XL; Tiny
  and XSmall have none).
- `places`: from `game-starmap.json`, every location with a system whose amenities name a freight elevator (`fe`),
  a loading dock (`ld`) or docking (`dk`): `{ n, sys, at?, fe?, ld?, dk?, land? }`. `at` is the last step of its
  path when that is not the system; `land` its "Hangar ..." and "Landing Pad ..." amenities. Template records (no
  system) are left out. LIVE 5.0.205.51942: 227 places, 28 with a loading dock.

Each of the three is left out, with a line printed, when its dataset is missing or of another build than the ships;
the page then hides what needs it.

## Model choices

These are the page's rules, not read from the game:

- **Placement** (`pack`): sizes largest first, bays in the files' order, first free place with the lowest layer
  first. A box stands on the floor or wholly on other boxes, lies along the bay or across it, and never stands on
  end. A full load therefore fills every cell of every ship (the 1 SCU box fits anywhere), which the tests check.
- **Listed box sizes are off by default.** A box is *listed* by a grid when its three sides, sorted, fit the
  record's largest item and are not under its smallest (sorted, because the records give the sides in no fixed
  order: 2 × 2 × 8 on the Zeus CL means the 32 SCU box). On most ships that agrees with the grid's shape. On 35 of
  95 it is smaller than what plainly fits: Cutlass Black 2 SCU on a 4 × 5 × 2 grid, Ironclad 1 SCU. Whether the game
  enforces the value there has not been checked in game, so a full load goes by shape and the ship's
  *Only the box sizes the files list* box turns the listed sizes on. The Hull C's grids list 32 SCU boxes only.
- **Auto-load time and fee** (`autoLoad`): the files' base value plus their value for every box. The files give the
  base and the per-box values, not how they combine; the sum is the page's reading and is not checked in game. LIVE:
  2 min and 150 aUEC base, 2 s and 30 aUEC for a 1 SCU box up to 18 s and 680 aUEC for a 32 SCU box, so the same SCU
  in larger boxes is quicker and cheaper.
- **Sets down on** (`padOf`): the smallest landing pad size whose ship size holds the bounding box, width, length
  and height in the record's order. A record whose longest side is z has its length there (the Caterpillar) and is
  read that way. The ship is not turned to fit (a C2 is 94 m wide: XLarge). No record ties a ship to a pad size, so
  this is worked out; a ship near a limit may be let into the smaller size in game (the Carrack is 74 m wide against
  Large's 72).
- **One box size only** (`onlySize`): every grid has a smallest item and exactly one standard box is listed by all
  of them. In LIVE that is the Hull C. That such a ship loads at a station, by auto-loading where a terminal offers
  it or by hand at a loading dock (the slower way), is from play, not from the files; which terminals auto-load is
  not in the files either.
- **Floor plan** (`planOf`): where a grid sits in the hull is in the ship's model, not in these records. The page
  puts a ship's grids side by side in the files' order and starts a new row when a row is full.

## 3D view notes

- One unit is one cell. Floor x is three's x, floor depth is three's −z, up is y.
- Boxes are one `InstancedMesh` with a colour per size (`colors.ts`, the theme's chart colours); edges are one
  `LineSegments`; the size on each lid is an instanced plane per size.
- The floor's cell grid is a tiled texture on a plane, not lines: software renderers drop long lines that pass
  behind the camera, and the texture's mip levels fade the grid with distance.
- No WebGL: the view says so and the Grids table still has the numbers.
