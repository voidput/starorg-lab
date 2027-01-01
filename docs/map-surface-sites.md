---
title: Map surface sites
tags: [map, data, nyx]
updated: 2026-12-26
---

# Map surface sites

The star map dataset (`game-starmap.json`, what `scripts/build_map.py` bakes) lists no place on Nyx I. Its
settlements, guild halls, outposts, caves and probes are in the planet's object container instead. The map page
reads them from a second file, `public/map-sites.json`, and shows them on the surface view. Nyx I first; the Stanton and Pyro bodies are covered further down.

## What the page shows

- Surface view of Nyx I: every site as a dot coloured by category; hubs are squares. Named regions are written
  faintly over the globe while it is zoomed out.
- Left rail, "Surface sites · Nyx I": category toggles with counts. Off by default: meteorite sites, campsites,
  probes and unoccupied territory (940 near-identical markers).
- "Guild halls" button over the map: rings the 25 sites that have a guild hall tile. Each is the hub of its cluster.
- Zoom: the globe now zooms from the whole body down to about half a metre a pixel. Past roughly 17 m a pixel the
  tiles of each site are drawn as footprints (guild hall, landing pads, habitation, depots, turrets, cover). Picking
  a site (click, search, link, or a row in a list) flies to it at a zoom that fits its tiles. A scale bar sits
  bottom left.
- Details panel for a site: category, region and biome word, cluster, lat / long, altitude, largest pad, who holds
  an outlaw stash, a north-up site plan with a tile list, and the other sites of the same cluster.
- Details panel for Nyx I: the 25 guild halls (region, largest pad), the 8 regions with site counts.
- System view: only hubs and ship graveyards are drawn (1,700 dots on one planet say nothing).
- Mining & harvesting (any body): the ground type a rock spawns on, and plants / fungi with the ground or
  vegetation they grow on, where the planet's file names one. Today only Nyx I's file does.

The view is in the URL: `sel=s:Nyx1:<id>` selects a site, `sc=` lists the categories shown when they differ from
the default, `gh=1` rings the guild halls.

## Data

`scripts/build_map_sites.py` reads the **raw** extraction (`<raw>/Data/ObjectContainers/PU/system/nyx/nyx1.socpak`,
a zip holding `nyx1.xml`), not the parsed datasets. The container nests sector > cluster > location > tile, each
with a position and a quaternion (w, x, y, z) in its parent's frame. The script composes them into the planet's
frame (z = spin axis, the frame the surface view already uses) and writes per site: id (from the entity guid),
name, category, cluster, flags (hub, guild hall count, largest pad, size, faction) and its tiles as
`[kind index, east m, north m, yaw]`.

```
uv run python scripts/build_map_sites.py --raw <raw>
```

CI does not run it: the dumps CI bakes from carry no object containers. The file is a local bake, committed, and
carries the build it came from; the page prints that build and says so when it differs from the map's build.

Names: the text in parentheses in the entity name ("location_ht_a_surveyance_l_hub_001 (O'Keeffe's Operations)").
Sites without one are named by category (Probe, Meteorite site, Cave). Category comes from the template name
(`habitation`, `securitypost`, `outlaw_supplycache`, ...).

The page merges the file into the map index (`src/map/sites.ts` `withSites`) as ordinary places that turn with
the body, so search, hover cards, links and "from your position" work on them.

## What the files do not give

- **Tile outlines.** A tile has an anchor and a nominal size in its name (`..._080m`). It is drawn as a square of
  that size centred on the anchor. The tile containers themselves are not in the extraction, so whether the anchor
  is the centre or a corner is not checked.
- **Where soil and plant cover lie.** Rocks tied to a geology set are mapped (see Ground zones below). Harvestables
  tied to a soil (`semi_arid_01`, `arid_01`, `balanced_01`) or a vegetation tag (`Stagnant Water`, `Deciduous Tree`)
  are not: the files hold no per-pixel soil id (it is picked from humidity at run time) and the vegetation chain
  (humidity / temperature map through the climate tables and object presets) is not traced. The region names carry
  a biome word (forest, swamp, desert, ...) from the sector template, shown as is.
- **What the in-game map shows.** These sites are not star map objects; which of them get a marker in game is not
  known from the files.

## Site finders

"Find sites with" in the rail rings the sites that hold a kind of tile or are of a kind: creature nests (quasi
grazer), caves, meteorite sites, scrap, missing-person spots, turrets, ship component loot, and Liberated sites (the 61 sites the game names "Liberated ...": compounds, outlaw
stashes, construction sites; matched by name). Several on = sites matching all of them; they
combine with the Guild halls and Armistice buttons. URL: `sf=nest,scrap`, `sf=lib`.

## Your position on the map

A pasted `/showlocation` holds no system. The map (and Snares) reads it in the system whose placed things it is at
least 10 times nearer than any other system's (`guessSystem`, `src/shared/position/locate.ts`), else in the system on
screen. A paste, and "Centre on me", open the surface of the body the point is over and turn the globe to it. With no
turn set by the player the body's turn comes from the turn clock (`clockTurn`), which gives the longitude and places
the sites that turn with the body, so "From your position" lists the nearest sites. It also gives the local time there,
day or night, and the time to the next sunrise or sunset.

**Heading.** Each nearest place on the body you are over, and the selected one, shows the compass heading to start on
(`bearing`, `src/map/geo.ts`: the shortest way over the globe) and the distance over the ground. North is the body's +z
pole and longitude grows eastward; that this is what the in-game compass shows is assumed, not checked in game. The
heading needs your longitude, so it is only as good as the body's turn (the clock, or the turn you set). No heading
is given in open space: there is no compass to read it against.

**Standing at a site.** The clock's offset for a body can be wrong (Nyx I's was about 18 degrees out on 2026-12-27,
read on foot at Liberated Stronghold Malachi). A turn does not change latitude, so the named sites within 1.5 km of
your latitude are the only ones you can be standing at (`standingAt`, `src/shared/position/locate.ts`); the panel
offers up to four as "Standing at X?" and one click sets the body's turn from that reading. Once set, the panel says
how far the clock was off and "Copy the reading" copies `<body> turn <deg> at <ms>`: what is needed to refit
`src/snares/lib/turnOffsets.json`. "Copy link with my position" carries the reading time (`met=`) too.

## Waypoints

The pin in the map tools (on a planet or moon) places a waypoint at the next click on the ground; Enter places it at the
middle of the view, Escape cancels. It is saved at once in the browser (`starorg:map:waypoints:v1`, at most 200, the same
in every open tab) and listed under the search. The details panel renames, removes and shares it; a removal can be undone
for 20 seconds. The page's Reset leaves the waypoints alone.

Sharing: one waypoint is a link that selects it (below). The list copies a link to all of them, or to one planet's:

    map.html?channel=live&sys=Nyx&surf=Nyx1#wp=Nyx1:-842841_-350728_408189:Meet%20here,Nyx1:...

The hash is not sent to the host. Waypoints from a link are shown, and saved only when the reader presses Save; a spot
that is on the list already keeps its own name. Code: `src/map/waypoints.ts`, `useWaypoints.ts`, `WaypointList.tsx`.
Test: `tests/map_waypoints.test.ts`.

## A link to any spot

`sel=p:<body>:<x>_<y>_<z>` selects a bare spot on a planet or moon; `pn=` names it. The numbers are whole metres in the
body's own turning frame, as `loc` in `map-sites.json`:

    map.html?channel=live&sys=Nyx&sel=p:Nyx1:-842841_-350728_408189&pn=Meet%20here&surf=Nyx1

It gets a marker, a details panel with a Save button and the [Open in Codex](open-in-codex.md) buttons for as long as it is selected. A
spot on no known body, or far from its ground, is dropped.
Code: `src/map/point.ts`. Test: `tests/map_point.test.ts`.

## Loot and missions

The details panel of a Nyx I site lists its loot slots and the board contracts that can send you there. Both come from
`public/map-site-loot.json`, baked by `scripts/build_map_site_loot.py`. The map works without that file.

```
export SC_ROOT=<StarCitizen install folder>
uv run python scripts/records.py --channel live
uv run python scripts/build_map_site_loot.py
```

It needs the game install and StarBreaker, so CI cannot run it. Bake `missions.json` of the same build first: contract
titles come from it.

**Loot.** A site is built from tiles, a tile from nested modules. Each module lists `SlotSpawnPoint` objects with tags, and
the site's loot preset (`v3slotpreset_loot_generic_hcd`) maps tags to a pool. The script counts the slots of every
site through all nesting levels; reading only the tiles misses the building interiors, ship components included.

- Fixed pools (ship components, weapon racks, keycards, loose commodities) carry a chance per item: its weight over the
  weight of the pool, times the chance that the slot is filled. "At least one" is `1 - (1 - chance) ^ slots`.
- Containers list the kinds of item in their loot table, most weight first, without a chance. Rarity and faction filters
  apply on top of the table weights, so a percentage taken from the weights would be wrong.
- Ship components (build 5.0.205.51942) sit at 12 sites only: the L and XL "Liberated" compounds held by the First
  Legion. Each has 13 slots in the command building: 6 S1 uncommon, 4 S1 rare, 3 S2 rare.

**Missions.** Contracts of generators with a local scope (career boards, notice boards) filter sites by class, size,
function and hostility of the holder. The script tests each site against those filters. A match means the contract can
pick the site; the board still picks one of all that fit.

Not checked in game:

- That a slot takes the first pool whose tags it all has. The rarity written in slot names agrees for 648 of 652 slots
  that state one.
- That slots draw independently, and how many are filled at one time.
- That a faction's `defaultReaction` is what the hostility filter tests.
- Contracts whose location rules sit outside those filters are not listed.

## Armistice

A location is an armistice zone when its context data in the planet container (`<body>/hcd/<entity guid>.xml`)
holds a `GreenZoneContextData` block. On Nyx I that is 58 locations: every guild hall hub (25) and 33 of their
sub-locations (habitation, extraction, logistics, farms). All carry the same flags: `noFPSWeapons`, `noShipWeapons`,
`noMelee`, `noTakedown`, `noShipSelfDestruct`. The page tags those sites "armistice" and the "Armistice" button over
the map rings them (`az=1`). The files give no radius for the zone, so none is drawn.

Zones that block quantum interdiction: not found. Neither the planet container, the guild hall tile container nor the
parsed datasets hold anything that reads as one.

## Ground zones

`public/map-zones.json` + `public/map-zones/Nyx1.png` (`scripts/build_map_zones.py`), drawn under the sites:

- **Terrain relief** (on by default): the planet's height map, brighter = higher, lit from the west.
- **Geology zones**: which of the body's geology sets lies where (Nyx I: limestone 01 / 02, granite 01 / 02). The
  rail lists the share of each and the ores whose rocks spawn on it. With an ore picked in the Mining tab the
  rock it spawns on is picked out and the rest fades.
- **Wetland (stagnant water)**: the patches where the ground is saturated, which is where the harvestables tagged
  "Stagnant Water" belong (Nyx I: Sadaryx, Pouchweed). Picking Sadaryx in the Mining tab turns it on.
- The readout under the cursor adds the geology, wetland and the altitude.
- URL: `zn=relief,geo,wet` (left out at the default, `zn=none` for neither).

Source: the planet's global textures in Data.p4k (`Data/Textures/planets/global/nyx/nyx1/`), which the parsed dumps
do not carry, so this is a local bake like the sites:

```
starbreaker p4k extract --p4k <Data.p4k> --output <raw> --filter '**/planets/global/nyx/nyx1/*'
starbreaker p4k extract --p4k <Data.p4k> --output <raw> --filter '**/Libs/Planets/geology_sets/*'
starbreaker p4k extract --p4k <Data.p4k> --output <raw> --filter '**/ObjectContainers/PU/system/nyx/nyx1.socpak'
# <raw>/_build.json: {"build": "...", "channel": "LIVE"}
uv run python scripts/build_map_sites.py --raw <raw>
uv run --with numpy --with pillow python scripts/build_map_zones.py --raw <raw>
```

How sure each part is:

- Projection: measured. Equirectangular, row 0 = north pole, column 0 = longitude 0, columns run east, in the frame
  the sites use. The height map under the 1,615 ground sites follows their altitude at r = 0.998 (next best of 32
  orientations 0.57); a test repeats the check.
- Altitude: a straight-line fit of the height map to the site altitudes, about 110 m rms.
- Geology id = channel 0 of `<body>_geo_soil_type.dds` >> 6, an index into the planet's `uniqueGeologySetGUIDs`.
  Read off the value counts (four values hold 99.6 % of the pixels, the planet has four sets); no file states it.
  Not checked in game.
- Wetland = channel 1 of the same texture >= 240 (2.4 % of Nyx I, nearly all exactly 255, with an empty band below
  it). Inferred from three things that agree: 85 % of the marsh landform lies in it (0 to 7 % of any other landform),
  52 % of the swamp region's sites stand on it (under 5 % of any other region's; a test repeats this), and the one
  soil flagged for stagnant water is the saturated one. No file states it. Not checked in game: a spot or two with
  Pouchweed would settle it.
- The same channel is low over the desert region (about 35) and middling over forest (about 150), so it looks like a
  wetness value the soils are picked from; the cut-offs between arid, semi-arid and balanced are not known, so the
  ores tied to those soils are still not mapped.
- **Ground wetness (raw)**: that channel as it is, orange (dry) to blue (wet), value 0 left bare. Off by default.
  It is a hint for the soil-tied ores, not a zone: no soil is assigned from it.
- Tried and dropped: tree / grass / rock cover from the planet's humidity-temperature map through its 128 x 128
  brush table (no axis order makes the forest region come out as trees: the table colours the ground, it does not
  place vegetation, and the object preset table is empty); rivers (19 in the planet file, but their coordinates fit
  the height map equally badly in several axis orders, so they cannot be placed).
- `<body>_splat.dds` (16 ids) is the landform tile (flatland, hills, mountain, marsh ...), not a harvest zone; not used.
- Only Nyx I and Nyx II have a `_geo_soil_type` texture today, and only Nyx I has resource rows.

A mining row lists what the rock holds, so an ore is shown on the geology of every rock that carries it (titanium
sits in the aslarite rock on limestone 02 as well as in its own rock on semi-arid soil).

## Stanton and Pyro bodies

The other planets and moons hold no sector > cluster > site tree: their container is a flat list of
`RastarLocationEntity` children with code names (`RL_Pyro1_rock01_unoc_001_size04_001_001`, `p2_col_bnkr_007`,
`RastarLocation_Outpost_Drlct_Sml005_Stanton1`). `build_map_sites.py` reads every planet and moon of
`public/map.json` that has a container (`PU/system/<system>/<body>.socpak`) and keeps the locations that:

- sit on the surface (within 20 km of the body's radius);
- are not within 1.5 km of a place the star map already has (those keep their star map name and data);
- are places on the ground (orbital markers and creature spawns are dropped).

The category comes from a token in the code name (the `FLAT` table in the baker): caves (rock, sand, acidic;
occupied or not), bunkers and underground facilities, derelict outposts, outposts, labs, depots. None has a name
in the files, so each is shown by kind ("Rock cave", "Bunker") and marked generic: it is drawn and can be clicked,
and is not a search entry. No tiles, clusters or regions: the details panel lists counts by kind instead.

Positions are turned by the body's yaw (the rotation its container carries in the system container) into the
frame the star map places use. Check: with the yaw, 16 of Pyro I's star map places land on a container location;
without it, none.

Not known from the files: what the xs outposts and bunkers of Pyro are in play (many stand inside a named
settlement), and whether every cave entrance is open in the current build.

The page fetches `map-sites.json` for Stanton and Pyro only once a surface (or a linked site) is open; Nyx still
loads it with the system, since its settlements have names to search.

## Height-map relief (every body)

`scripts/build_terrain.py` (`npm run bake:terrain`, needs the game install: pass `SC_ROOT`) reads each planet's and moon's
global elevation texture from `Data.p4k` and writes `public/terrain/<Record>.png` (16-bit height in two channels, at most
512 px wide), `<Record>-hi.png` (the full map, where the game has one) and `index.json` (scale, offset, yaw, sea flag).
26 bodies on LIVE 5.0.205.33738. CI cannot bake it: the files are committed.

- The surface view opens from the small copy and swaps the full map in once it has loaded (`src/map/terrainLoad.ts`).
- `src/map/terrain.ts` draws it: altitude tint, hill shading, contour lines whose interval follows the zoom, the high
  points on screen (`peaks=1` in the URL), the altitude under the cursor, and for a selected site the ground under it
  and the highest ground within 25 km.
- On Nyx I it replaces the zone map's own coarse relief; "Terrain relief" (`zn`) switches both. Geology, wetland and
  wetness draw over it.
- It shows ranges, basins and plains. The game adds finer ground on top, so the slope of one landing spot is not in it.

## Layout

The map fills the window under the header. Search, layers and finders float in a panel on the left (it can be hidden),
the system switch and a surface picker (every planet and moon with relief or sites) in a bar at the top, relief and zoom
tools on the right, and the selected place in a panel beside them (a sheet under 1280 px).

## Tests

`tests/map_sites.test.ts`: the merge (ids, positions on the ground, 25 guild halls at hubs, tiles resolve),
scene filters, search, hover card, URL state, harvest fields.
`tests/map_loot.test.ts`: the loot odds, the 12 sites with ship components, contract links.
`tests/map_zones.test.ts`: pixel maths, file checks, image vs listed shares, the projection check, ore-to-geology.
