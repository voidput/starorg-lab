---
title: Map surface sites (Nyx I)
tags: [map, data, nyx]
updated: 2026-12-19
---

# Map surface sites (Nyx I)

The star map dataset (`game-starmap.json`, what `scripts/build_map.py` bakes) lists no place on Nyx I. Its
settlements, guild halls, outposts, caves and probes are in the planet's object container instead. The map page
reads them from a second file, `public/map-sites.json`, and shows them on the Nyx I surface view.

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
uv run python scripts/build_map_sites.py --raw ~/git/sc-gamedata/extracted-data-ptu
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
- **Where each ground type lies.** Harvestables are tied to a ground or vegetation tag (`granite_01`,
  `Stagnant Water`, `Deciduous Tree`); the planet's terrain decides where those are, and no map of it is in the
  files. The region names carry a biome word (forest, swamp, desert, ...) from the sector template, shown as is.
- **What the in-game map shows.** These sites are not star map objects; which of them get a marker in game is not
  known from the files.
- **LIVE layout.** The only raw extraction of a 5.0 build at hand is PTU 5.0.205.26720. LIVE is 5.0.205.33738;
  the layout may have moved between them.

## Tests

`tests/map_sites.test.ts`: the merge (ids, positions on the ground, 25 guild halls at hubs, tiles resolve),
scene filters, search, hover card, URL state, harvest fields.
