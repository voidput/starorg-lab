---
title: Merge Hullprint into the Lab
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Merge Hullprint into the Lab

Hullprint (ship-ID trainer, `~/git/hullprint`, https://hullprint.starorg.tools, repo `voidput/hullprint` at
`0f8d13b`) becomes `hullprint.html` on https://lab.starorg.tools/.

Depends on [unified-lab](unified-lab.md): the page registry row (`hullprint`, group Training), the Lab shell, the
handoff codec and redirect pattern, the licence / NOTICE rules and the asset policy. Phase S1 there comes first;
this merge is planned after the MCsim and Bindscape merges, which build the asset fetch step and the handoff.

## Goal

- The game is served from the Lab repo, build and domain, with the Lab AppBar, page nav and Fankit footer.
- Nobody loses scores, stats or settings; the old domain keeps working as a redirect.
- Stats re-bake per game build (LIVE and PTU) with the data sync; the render pipeline is documented beside it.

## Users and jobs

- Returning player: open the old bookmark, land on the new page with high scores, per-ship stats, callsign,
  settings and today's Daily lock intact.
- Lab visitor: find the game from the nav / home page; game visitor: find the tools.

## Scope

In: game code and data moved into the Lab repo as `hullprint.html` on the Lab shell; image hosting; localStorage
handoff, old-domain redirect, "Moved" notice, archive of `voidput/hullprint`; baker moved under `scripts/`;
NOTICE, privacy and terms text carried over; code history merged without binaries.

Out: new game modes, a global / online leaderboard (no backend); a full React rewrite (phase H5, optional);
re-rendering ships, new camera angles, PTU model export (data gaps below).

## Data

Verified in `~/git/sc-gamedata` on 2026-12-13:

| Source | Fields used | Status |
|---|---|---|
| `data/game-ships.json` (LIVE `_build` 4.10.201.48085, 1104 `vehicles`) | `recordName`, `name`, `manufacturer`, `role`, `career`, `size`, `crewSize`, `boundingBox.{x,y,z}`, `crossSection.{x,y,z}`, top-level `_build` | present, read by `hullprint/scripts/build_data.py` today |
| `data-ptu/game-ships.json` (PTU `_build` 5.0.203.55743, 1110 `vehicles`) | same keys | present, same shape; not read by Hullprint today |
| `~/git/sc-ship-models/ships.tsv` (232 entities: entity, display name, movement class) | curated list of player-flyable ships and ground vehicles | local repo, not part of sc-gamedata |
| `~/git/sc-ship-models/models/{glb,stl}` | geometry for the Blender renders | local only, personal use, exported once from LIVE 4.10.196.36804 |

Current baked output (`hullprint/site/`): `data/ships.json` (`build`, 225 `ships` with `id,name,mfr,ground,role,
career,size,crew,dims,cs,family,hull`, plus `hulls`), `data/twins.json`, `ships/<entity>/<view>_<style>.webp`
(225 ships x 20 views x 2 styles = 9000 files, 512x512, 161 MB), `caps/` (1 file).

LIVE vs PTU, measured: of the 225 Hullprint ships, 7 differ in the stat fields above between the two datasets
(Javelin, Golem, Golem OX, MDC, MTC, S65 Stingray, MPUV-1T); `ANVL_Ballista_Dunestalker` and `_Snowblind` are
absent from PTU. Three ids (`AEGS_Hammerhead`, `RSI_Constellation_Andromeda`, `_Aquila`) do not match a
`recordName` directly in either dataset (the record is e.g. `AEGS_Hammerhead_GS`); `build_data.py` resolves
them today, the new baker must keep that mapping and fail loudly on an unresolved id.

Data gaps (asks for the extractor):
1. No "player-flyable" flag in `game-ships.json`. The vehicle keys (`armor, boundingBox, capabilities, career,
   crewSize, crossSection, damageModel, description, descriptionKey, displayName, dynamicPowerPools, fireParts,
   flight, hull, id, loadout, manufacturer, manufacturerCode, manufacturerName, movementClass, name, nameKey,
   powerPools, recordName, role, shieldEmitter, size, totals`) do not separate player ships from AI / boarded /
   template / paint editions; that filter lives only in `ships.tsv`. Ask: a `playable` flag or a published list.
2. No ship geometry or renders in sc-gamedata or sc-gamedata-dumps. Renders cannot be rebuilt in CI.
3. No PTU model export. New or reshaped PTU hulls have no image until someone exports and renders them locally.
4. Model export build (4.10.196.36804) differs from the stats build (4.10.201.48085); nothing records which
   build each render came from. Ask: stamp the export build into `ships.tsv` or a sidecar.

## Image hosting (open, with a recommendation)

The owner's asset decision ("MCsim and scsticks (Bindscape) assets keep separate", see unified-lab) names the
ship meshes and the device models. It does not cover these images, so their hosting is still open.

Measured 2026-12-13: 9000 WebP, 161 MB (123 MB hologram, 38 MB silhouette), 512x512; already compressed, so git
cannot delta them: a full re-render adds the full 161 MB to whichever repo holds them. A Hullprint ship costs
about 0.7 MB (40 images). Lab today: `dist/` 10 MB, `.git` 7.5 MB. Pages limits and the full option table
(LFS, release assets, own origin) are in unified-lab; the two live options for the images:

| Option | Lab repo | Site | Notes |
|---|---|---|---|
| Commit the images in the Lab repo | `.git` 7.5 -> about 169 MB at once; +161 MB per full re-render, 1 GB guidance after 5 re-renders; every clone and CI checkout pulls them | 161 MB | Simplest (the earlier choice). CIG-derived binaries inside the public MIT repo; a removal request would mean rewriting the Lab's history |
| Own store, a Hullprint image store, pulled in at build time by pinned commit | text only | 161 MB, same origin | **Recommended.** Same mechanism as the two decided stores (`assets.lock.json`, `scripts/fetch_assets.mjs`); store starts at 161 MB, 1 GB guidance after 5 full re-renders; withdrawal touches one store |

Not proposed: putting the images in the sim asset store. Same rights holder (CIG-derived), but the decision
keeps that store unpooled. If the recommendation is accepted the image store holds `ships/**.webp` and
`caps/*.webp` under a NOTICE (no MIT licence), fetched into the git-ignored `public/hullprint/{ships,caps}`.
The share card draws these images on a canvas, so they must stay same-origin under either option.

## Model

Game data: ship name, manufacturer, role, career, size, crew, bounding box, cross-section; the outline itself
(a 2D render of the game mesh, gear down, exterior only).

Model choices (keep marked as such on the page, in an "About the numbers" block):
- Hull grouping (`assign_lines`: family word + mark, 100/300 and Greycat M series merged, Hull A/B/C separate).
- Twins: silhouette IoU over 4 views, hologram diff at 160 px, 0.015 "same image" cut-off (`shape_sim.py`).
- The hologram look is our Blender shader, not the in-game target hologram (real captures are the `cap` style).
- Scoring: modifier multipliers (1.3 / 1.5), lookalike 1.3 / 1.6, choices 1.15 / 1.3, tricky x1.5, hint -20 %,
  speed bonus up to +50 %, Endless ramp (level every 5 hits, timer 20 s to 5 s). Unchanged by this spec.

Channel rule (new): the LIVE / PTU switch changes stats and the ship pool, never the images. A channel's
`ships` list = entities with renders on disk that resolve in that channel's `game-ships.json`. Daily stays
seeded from the LIVE build (`todayUTC() + "|" + BUILD`) on both channels so everyone gets the same ten.

## UI

Page: `hullprint.html` -> `src/hullprint/main.ts`. Layout top to bottom: Lab `AppBar` (page nav, LIVE/PTU
version switch with the baked build), the game's own view tabs (Play, Study, Scores, Settings) as AppBar
sections, the game views, the Lab footer from `mountFooter()`. The game's own header, footer and referral
block go away (the Lab footer carries the same mark, notice, referral and support links).

States: loading; data failed (message plus retry); channel not baked (PTU disabled in the switch, as on
other pages); storage blocked (game plays, nothing persists, as today); "imported N scores" toast after a
handoff. About / Privacy / Terms from the old footer panel move to an About dialog (pattern: `src/snares/About.tsx`).

Look: Lab tokens and bundled fonts (`src/ui/theme.css`, `@fontsource` Orbitron / Inter / JetBrains Mono).
Oxanium from Google Fonts is dropped, which removes the page's only third-party request; the privacy text
must be edited to match (it currently names Google Fonts). The tint filter and hologram styling stay.

URL state: none today (the game has no shareable state). Add only `?channel=ptu` for the channel (the key TTK,
fire, ordnance and map already use; LIVE leaves it out), and `#import=...` consumed once by the handoff.
localStorage keys keep the `wts:` prefix (`settings`, `stats`, `scores`, `callsign`, `daily`, `boardTab`); no
collision with the keys already on the Lab origin (`mcsim:*`, `starorg:map:v1`, `snares.*`), with the sim's
`mcsim.fov` / `mcsim.head.*`, or with the `lab:*` prefix the new pages use.

## Where the game lives (decision)

| Option | Verdict |
|---|---|
| Copied static dir (`public/hullprint/index.html`) | Rejected. No shared shell, a second footer to keep Fankit-compliant, Google Fonts stays, no typecheck or tests. |
| Vite page, vanilla game code under `src/hullprint/`, Lab shell mounted around it | Chosen for phase H1. `mountFooter()` is already vanilla DOM; `AppBar` renders into its own small React root. Game logic moves unchanged, so behaviour risk is low. |
| Port to React on `src/ui` primitives | Later, optional. 753 lines of imperative DOM in `app.js`; worth it only when the game next gets real feature work. |

## Bakers and files

- `hullprint.html`; `vite.config.ts` input `hullprint`; `src/ui/pages.ts` entry `{ id: "hullprint", ... }`.
- `src/hullprint/`: `main.ts`, `app.ts` (from `site/js/app.js`), `scores.ts`, `share.ts` (`SITE_URL` ->
  `https://lab.starorg.tools/hullprint.html`), `migrate.ts` (merge rules on `src/shared/handoff.ts`), `style.css`, `About.ts`.
- Lab repo (text): `public/hullprint/twins.json`, `public/hullprint.json`, `public/hullprint-ptu.json`,
  `public/hullprint-channels.json` (same index shape as `ttk-channels.json`; add `"hullprint"` to `ChannelBase`
  in `src/shared/channels.ts`). Images: `public/hullprint/ships/**.webp`, `public/hullprint/caps/*.webp`, from
  the image store or committed (Image hosting above).
- `scripts/build_hullprint.py` (from `build_data.py`): `--channel live|ptu`, `SC_GAMEDATA` env like the other
  bakers. Split in two steps: stats (needs only `game-ships.json` and the committed entity list, CI-safe) and
  images (`--images`, needs `.tmp/renders`, ImageMagick; local only; writes into a checkout of wherever the
  images live). Writes only image files whose pixels changed.
- `scripts/hullprint/`: `render_all.sh`, `render_ships.py`, `reexport_glb.py`, `shape_sim.py`, `ships.tsv`
  (committed copy of the entity list), `caps/` sources. `SC_SHIP_MODELS` env replaces the `../sc-ship-models` path.
- `package.json`: `bake:hullprint`, `bake:hullprint:ptu`. `.github/workflows/data-sync.yml`: add the stats bake.
- `docs/hullprint/`: `overview.md` (old README), `NOTICE.md`, `changelog.md`.

## History, licence, notice

- History: merge code history the way Snares did, but without image blobs. On a fresh clone of
  `voidput/hullprint`: `git filter-repo` keeping `site/js`, `site/css`, `site/index.html`, `scripts`, `README.md`,
  `NOTICE.md`, moved under `src/hullprint/_import/`; merge with `--allow-unrelated-histories` ("Merge hullprint
  history (from voidput/hullprint 0f8d13b)"); then one commit placing files. The images go to their home in one commit.
- Licence: Hullprint has no LICENSE file. Single author, so the imported code becomes MIT, said in the
  history-merge commit (open question in unified-lab). The images are CIG-derived, not MIT material.
- `docs/hullprint/NOTICE.md` carries what is specific to the game: ship designs are copyright Cloud Imperium;
  only 2D renders and stats are published, no 3D models, game code or audio; Lucide icons (ISC) if still used.
  That sentence is true for Hullprint only. The sim publishes decimated 3D meshes on the same site, so the
  site-wide text must not repeat "no 3D models" ([merge-mcsim](merge-mcsim.md) holds that contradiction).
- The Fankit mark is byte-identical to the Lab's (`cmp` clean); the page uses the Lab footer.

## Handoff and redirect

Mechanism in unified-lab. Old repo: redirect pages with `CNAME` `hullprint.starorg.tools`, README "Moved" notice,
then archive.

Keys read by the redirect page: `wts:settings|stats|scores|callsign|daily|boardTab`; marker `wts:moved`; payload
`app: "hullprint"`; target `https://lab.starorg.tools/hullprint.html#import=<payload>`. Expected payload is a few
kB (225 x `{seen,right}`, 5 boards x 10 rows), under the 16 kB cap. Validation through the existing cleaners
(`clean` / `sanitizeName` in `scores`, settings whitelisted against `DEFAULTS`).

Merge rules (new origin may already hold data): scores = union per mode, de-duplicated by entry id, re-sorted,
top 10; stats = per ship, keep the record with the larger `seen`; settings and callsign = imported only if
none set locally; daily = keep the later date, and a finished or started Daily for today stays locked.
Settings also gains Export / Import of the same JSON file (useful beyond the move: new browser, new machine).

## Tests

Node tests under `tests/` (the game has none today):
- `hullprint_scores.test.ts`: top-10 insert and rank, tie order, `sanitizeName`, broken stored data.
- `hullprint_migrate.test.ts`: codec round trip, oversize fallback, each merge rule, hostile payload
  (wrong types, huge strings, unknown modes) leaves storage valid.
- `hullprint_daily.test.ts`: same date and build give the same ten; PTU channel does not change the seed.
- `hullprint_data.test.ts`: both channel files parse; every ship has all 40 images on disk (after `npm run
  assets` if the images are in a store); every `hulls.rep` and twins id exists; channel index lists builds.
- Fankit guard for the page; a check that `hullprint.html` requests nothing off-origin.
- Baker: unresolved entity id fails the bake; stats-only bake touches no image.
- Manual: redirect page in a real browser with seeded old-origin storage (cannot be covered in node).

## Reuse

`src/ui/AppBar.tsx`, `src/footer.ts` (`mountFooter`), `src/ui/theme.css`, `src/ui/fonts.ts`,
`src/shared/channels.ts`, `src/shared/persist.ts`, `src/shared/handoff.ts` (new, unified-lab),
`src/snares/About.tsx` (dialog pattern), `~/git/sc-lab/snares/redirect/index.html` (redirect pattern).

## Phases

- H1. Lift and shift: data and game code into the Lab repo as `hullprint.html` with AppBar and Lab footer, images
  from their decided home, own stylesheet kept, LIVE only. Nav entry and home card. Old site untouched. Shippable alone.
- H2. Handoff and redirect: `migrate.ts`, Settings Export / Import, redirect pages in the old repo, "Moved"
  notice, `SITE_URL` change, archive. Ship only after H1 has been live and checked.
- H3. Data: `build_hullprint.py --channel`, PTU file and channel switch, stats bake in `data-sync.yml`, data tests.
- H4. Lab fonts and tokens across the game, About dialog, docs under `docs/hullprint/`.
- H5. Optional: React port on `src/ui` primitives.

## To measure before building

- Can the image weight be cut (384 px, fewer than 20 views, silhouettes derived at runtime)? Would change difficulty.
- Are Blender renders byte-stable between runs? If not, "only changed images" needs a pixel compare.
- Deploy time once the 161 MB join the artifact (245 MB in all) against the 10 minute Pages limit.

## Open questions (owner decisions)

- Image hosting: own Hullprint image store pulled in by pinned commit (recommended), or commit the 161 MB in the
  Lab repo? Blocks H1.
- Should Hullprint's game code become MIT with the import (it has no licence file today)?
- Should PTU show ships that exist in PTU but have no render (as "no image yet" in Study), or hide them?
- Name: keep "Hullprint" and its red wordmark, or "Ship ID"? Group Training?
- Shared with the other merges (unified-lab): fragment handoff or explicit download; keep the `wts:` prefix or
  rename during the handoff; redirect `hullprint.starorg.tools` for good or retire it after a period.
