---
title: Hauling route
tags: [hauling, ocr, map, data]
updated: 2026-12-22
---

# Hauling route

`hauling.html` takes a set of hauling contracts and gives the order to fly their pickups and drop-offs in with the
hold you have. It is a port of the StarOrg portal's cargo optimizer, without a server.

## What the page does

- Rail: ship (sets the hold to its cargo grid), hold in SCU (editable), start place (empty = start at the first
  pickup), "Loading dock only" (deliveries to or from a place without a loading dock are left out).
- Contracts card:
  - Screenshot reader: drop, paste (Ctrl+V) or pick up to 12 pictures (PNG, JPEG, WebP, BMP, 30 MB each). Drag a box
    over the contract panel (or set it by numbers, in % of the picture: the keyboard path), or read the whole
    picture. The box is kept in localStorage (`lab:hauling:crop:v1`) once read, cleared with it, and used for every
    picture of a batch. A picture whose read finds no contract is read once more after picking the text out by local
    contrast (`localInk` in `src/hauling/crop.ts`): the shared clean-up's global contrast stretch can lose the text of
    a flat dark panel on a flat darker ground. One picture that fails does not stop the batch; Cancel keeps the
    pictures not read yet. Each picture is read by `src/resources/ocr.ts` (the Mining page's reader,
    tesseract.js in a web worker) and the text goes through `parseContract` (`src/hauling/model.ts`). Every result
    is shown as editable fields with the raw text under it; nothing is added until the player presses Add (a result
    stays when the list is full). A picture with no "Deliver … SCU of … to …" line says so and offers manual entry.
  - Parsing: one delivery per Deliver line; its pickup is the Collect line of the same commodity (the k-th Deliver
    of a commodity takes its k-th Collect), else the Collect before it when the lines interleave, else the one in
    the same place in order. A place ends at "at", "above", "on" or a rank word; a line wrapped after "to" / "of" /
    "from" is joined to the next; names are matched with the reader's look-alikes (l / I / 1, O / 0) as one.
  - Manual entry: pickup, drop-off, commodity, SCU per delivery, and the reward. Names come from the map's places
    and the commodity list; any other name can be typed ("Use …").
  - The list: every contract editable in place, deliveries added or removed, contracts removed. Places the map does
    not know are marked; they still route, with an unknown distance.
  - Export / import a JSON file. Export writes the portal's shape (a bare list, `source_file`), so files go both
    ways; import goes through `cleanContracts`. "Clear all" asks first, inline.
- Route card: computed on every change by `planRoute` (`src/hauling/route.ts`). Tiles: stops, distance (with the
  count of legs the map cannot measure), peak load against the hold, reward of the contracts flown in full and
  reward per Gm. Then the checklist grouped by place (where it is, leg distance, load / unload steps, hold after),
  each step tickable, and the deliveries left out with the reason.
- State (contracts, ship, hold, start, dock, ticks) is kept in localStorage under `lab:hauling:v1` through
  `cleanState`. Nothing goes in the URL. Ticks of deliveries that no longer exist are dropped.

## Data

- `public/hauling.json` (`scripts/build_hauling.py`): ships with a cargo grid (id, name, SCU) and the commodity
  names, LIVE only, with the build.
- `public/map.json` (`scripts/build_map.py`): places (stations, outposts, landing zones, points of interest,
  gateways, Lagrange points), their positions and amenities ("Loading Dock"). `atlasOf` builds the place list and
  the distance between two places from it.
- Model: straight lines between positions; a place without a position of its own counts from its planet or moon;
  another system is reached through its gateway and the jump counts as nothing. Every place of a shared name is kept
  ("Pyro Gateway" is in Stanton and Nyx, "Outpost 54" on Aberdeen and on microTech): a distance takes the nearest pair, the
  pickers show the one with a loading dock, then Stanton's, then Pyro's. Names are also found spelled without spaces
  or punctuation ("Area 18"). The order: for up to 8 deliveries the shortest one (an exact search over what is
  aboard and where the ship is, a few ms); past that a greedy walk (the nearest allowed step next; at equal distance
  a drop-off first), good but not proven best.
- The English model for the reader comes from cdn.jsdelivr.net (see `src/resources/ocr.ts`); the pictures never
  leave the browser.

## Differences from the portal

- No server: the portal sent the read text to its API to parse; here `parseContract` runs in the page.
- No UEX: places and distances come from the game map, not a UEX distance table; no terminal or price data.
- Own crop tool: a drag-to-select box over the preview (pointer events, works with touch; number fields as the
  keyboard path) instead of react-image-crop. The box is cut out on a canvas and read as a PNG.
- Ship cargo grids from the game files instead of a hand list.

## Re-bake

```bash
npm run bake:ttk          # hauling.json takes ship names from public/ttk.json
npm run bake:hauling      # public/hauling.json
npm run bake:map          # places and positions (public/map.json)
```

Preview image: `PREVIEW_BASE=http://localhost:<port> node scripts/capture_previews.mjs hauling` (seeds three
contracts in localStorage first). Tests: `tests/hauling.test.ts` (parser, state, route).
