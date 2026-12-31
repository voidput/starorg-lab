---
title: "Ship pages: one page per ship, where its figures come from, how to link to it"
tags: [docs, ships, links, rsi-plus]
updated: 2026-12-30
---

# Ship pages

`ship.html` (src/ship: `App.tsx`, `List.tsx`, `Detail.tsx`, `Shape.tsx`, `Art.tsx`, `bits.tsx`, `model.ts`, `art.ts`). Without a ship it lists every
ship; with one it shows that ship in tabs: Overview, Combat, Loadout, Cargo, Upkeep, Paints, Compare. Tests: `tests/ship.test.ts`.

## Where the figures come from

The page bakes no figures of its own. It joins `loadout`, `ttk`, `cargo`, `repair` and `rrr` by record id, and uses the
functions of the pages that own each number, so a figure here equals the one there: DPS and effective HP from
`src/ranking/model.ts`, power, signature and quantum from `src/build/stats.ts`, repairs from `src/repair/model.ts` at that
page's defaults, a full load from `src/cargo/model.ts`. A file that is missing or from another game build is left out with
its part of the page; only `loadout` is required.

Satellites, sentries and mission props are in the same records and are left out (`notShip`).

## Places

Each figure has its place among ships of the same size, or among all ships. Ties share a place. A ship without the figure
(no guns, no hold) is not counted. Special editions (Wikelo, PYAM and similar versions of a hull) are not counted either:
they would count one hull several times. Less is better for signature and repair cost.

Strong and weak points are the figures in the top and bottom quarter, one per kind of figure, among at least 8 ships.

Compare lists the ship's line (ids that share the first two parts, like `DRAK_Cutlass_*`), then up to 8 ships of the same
size with a role in common, closest in crew DPS, shield, cargo and SCM speed first.

The radar shows seven counts (`AXES` in `model.ts`). Each is the mean of the shares of its figures: the share of the
other ships this one equals or beats. A gun, hold or drive the ship lacks counts as 0.

## Pictures

Every picture shows the ship in its factory paint. They are drawn by `scripts/build_paints.py --render`, see Paints:
`paint.webp` and `bare.webp` make the big picture, `thumb.webp` is the small one for lists.

`public/hulls.json` names the hull each ship shows (`npm run bake:hulls`). A special edition without a hull of its own shows
the one its id starts with, and the page says so. A ship without a hull gets "No picture of this ship yet".

`public/hull-sheet.webp` has the small picture of every hull in one file, for the "my ships" filter
([why](my-ships.md)). `build_hulls.py --sheet` writes only that file.

Only flat pictures of at most 720 px are published, so nobody can take a ship model from the site. No 3D model may go into
this repository or `public/`; `tests/ship.test.ts` fails if one does. Exports are made in `.tmp/` and deleted after each render.

## Paints

`public/paints.json` comes from `scripts/build_paints.py` (`npm run bake:paints`, seconds). It needs raw LIVE records
of the same build as the datasets: `uv run python scripts/records.py --channel live` first.

- Which paints fit a ship: `game-paints` in sc-gamedata.
- A paint's three colours: the ship record's `SubGeometry` entry whose `Tags` name the paint points at a `TintPalette`.
- Which panel takes which colour: `palette_tint` in the hull's materials.

`npm run bake:paints -- --render` also draws the hulls: StarBreaker exports each one with its textures from `Data.p4k` and
Blender ray traces two pictures in the same light (`scripts/render_paint.py`, 10 to 30 s a hull on an NVIDIA card):
`paint.webp`, the light off the painted panels (red = what the primary colour gets, green = secondary, blue = tertiary), and
`bare.webp`, all other light (unpainted parts, glass, reflections on the paint). The browser adds them up with a paint's
colours in linear light (`paintPixels` in `src/ship/art.ts`), so panel edges mix right and a black ship keeps its shape.
Textures give light and dark only: on some materials they are blend masks, not colours.
It skips hulls that are already drawn, so it
can be stopped and started again; `JOBS` sets how many run at once (default 2, each takes a few GB of memory). `drawn` in `paints.json` lists the hulls
that have both pictures. The others show their paints as colour swatches.

A ship's page opens with the factory look. `fixed` in `paints.json` lists drawn hulls with no panels a paint
could colour; they show the colours of the picture itself. A ship whose factory colours are not known is shown in
grey, and the page says so.

A paint marked "with a pattern" swaps the hull's material for one of its own: camouflage, stripes, decals, or colours on
other panels. The picture shows its three colours on the standard panels, not the pattern. PTU pages show LIVE paints.

## Links in

`ship.html?ship=<ship>[&code=<ship_code>][&channel=ptu][&tab=<tab>][&paint=<name>]` is a contract with RSI+. Do not rename the keys.

- `ship`: the record id, or the name the RSI site uses, URL-encoded. Matching: the id, then `RSI_NAMES` in
  `src/ship/model.ts`, then `matchFleet` in `src/trade/fleet.ts`.
- The same keys work after `#`: `ship.html#ship=<ship>`. The browser does not send that part to the server, and the page keeps
  the ship there. The pictures the page then loads still carry the hull's id in their address.
- `code`: optional ship code, tried when the name is unknown.
- `tab`: `combat`, `loadout`, `cargo`, `upkeep`, `paints` or `compare`.
- `paint`: the name of a paint as the Paints tab has it, without "Livery".

Once the ship is found the address changes to its record id. A ship the data lacks shows "No page for ..." and the
list, never another ship. Ground vehicles have no page.

`public/ship-names.json` lists the ships that have a page: `{ "build": "...", "ships": [[id, name], ...] }`, with the
game's names. Rewrite it with `npm run bake:ship-names` after a new `loadout.json`; the test fails when it is behind.

Other Lab pages link here through `src/shared/shipPage.ts`.
