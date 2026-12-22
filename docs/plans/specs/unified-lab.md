---
title: "Unified Lab: shared shell, page registry and merge policy"
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Unified Lab: shared shell, page registry and merge policy

One Lab site with the tools, the game, the turret sim and the keybinding editor under one shell, nav and home
page. Three sites fold into https://lab.starorg.tools/ the way Snares did (`98a90e4`..`3b0c3ef`, `docs/snares/`).
This spec holds only what they share; each merge has its own spec:

| Merge | From | Becomes | Spec | Phases |
|---|---|---|---|---|
| Hullprint (ship-ID trainer) | `~/git/hullprint`, https://hullprint.starorg.tools | `hullprint.html` | [merge-hullprint](merge-hullprint.md) | H1 to H5 |
| MCsim (multicrew turret sim) | `~/git/sc-lab/mcsim`, https://mcsim.starorg.tools/ | `sim.html` | [merge-mcsim](merge-mcsim.md) | M1 to M5 |
| Bindscape (hardware-first keybinding editor) | `~/git/scsticks`, https://bindscape.starorg.tools | `binds.html`, and its live input view as `sticks.html` | [merge-bindscape](merge-bindscape.md) | BS1 to BS4 |

## Goal

- Hullprint, MCsim and Bindscape are served from the Lab repo, build and domain, with the Lab AppBar, page nav and Fankit footer.
- The home page groups tools, the game, the sim and the editor so a visitor sees all of them; no external nav entry is left.
- Nobody loses scores, stats or settings in the move; old domains and shared links keep working as redirects.
- One place to re-bake per game build (LIVE and PTU), with the render and mesh pipelines documented beside it.
- One policy for the heavy binary assets of the three merges (161 MB of images, 173 MB of ship meshes, 45 MB of
  device models): none of them bloats the Lab repo, and the published site stays one origin.

## Users and jobs

- Lab visitor: find the game and the sim from the nav / home page; game visitor: find the tools.
- Maintainer: one repo, one deploy, one footer to keep Fankit-compliant; ship stats refresh with the data sync.
- Authors of later pages (loadout 3D view, maneuver trainer, stick tester): import 3D, kinematics and input modules instead of copying.
- Returning users of the three old sites: see the merge specs.

## Scope

In:
- Home page information architecture (groups), `PAGES` nav entries, the page registry for every draft spec.
- The shared pieces the merges use: the handoff codec `src/shared/handoff.ts` and the redirect page pattern, the
  asset policy and its fetch step, the licence / NOTICE / Fankit rules, the order across the merges.

Out:
- Everything specific to one merge (code layout, data, bakers, tests, history import): the three merge specs.
- New game modes or sim features, a global / online leaderboard (no backend), new Bindscape features.
- The maneuver trainer, the FPS kit lab, the stick tester's page design and the loadout 3D view themselves (own
  specs; this spec gives them a registry row, the merge specs say which modules they get).

## Home page and nav

Groups instead of one flat grid. Today the cards are a separate `TOOLS` array in `src/home/main.tsx` (href, title,
body) and the nav is `PAGES` in `src/ui/pages.ts` (id, label, href); the two lists are merged: `PAGES` gains `group`
and `blurb`, and the home page renders from it.
- Combat numbers: Time to kill, Fire targets, Missiles & countermeasures.
- Navigation: Snares, Map.
- Training: Hullprint ("Name the ship from its silhouette or target hologram"), Turret sim ("Multicrew turret
  firing arcs and coverage on 3D ships"). Until phase M1 ships, Turret sim stays an external link in this group.
- Controls: Bindings ("See and edit your binds per stick and button"), Stick tester ("Press a button, see what
  the browser and the game call it").
Intro line changes from "combat numbers" to tools and trainers. AppBar nav stays one flat scrolling row; grouping
in the nav only if the row gets too long (open question).

## Page registry (all draft specs)

This spec owns the nav and home layout, so it also holds the one list of page ids for the pages the other draft
specs add. Each of those specs uses the id, file and label below and adds its `PAGES` entry, `vite.config.ts` input
and home card in its own first phase; none of them defines a group of its own.

| Nav order | `PAGES` id | File | Nav label | Home group | Owning spec |
|---|---|---|---|---|---|
| 1 | `home` | `index.html` | Lab | n/a | exists |
| 2 | `ttk` | `ttk.html` | Time to kill | Combat numbers | exists |
| 3 | `fire` | `fire.html` | Fire targets | Combat numbers | exists |
| 4 | `ordnance` | `ordnance.html` | Missiles & CM | Combat numbers | exists |
| 5 | `stealth` | `stealth.html` | Stealth | Combat numbers | [stealth-detection](stealth-detection.md) |
| 6 | `loadout` | `loadout.html` | Loadout | Ships and builds | [loadout-workbench](loadout-workbench.md) |
| 7 | `ranking` | `ranking.html` | Ranking | Ships and builds | [ship-ranking-and-patch-diff](ship-ranking-and-patch-diff.md) |
| 8 | `patches` | `patches.html` | Patches | Ships and builds | same |
| 9 | `crafting` | `crafting.html` | Crafting | Ships and builds | [crafting-bom](crafting-bom.md) |
| 10 | `kit` | `kit.html` | FPS kit | On foot (proposed, new) | [fps-kit-lab](fps-kit-lab.md) |
| 11 | `snares` | `snares.html` | Snares | Navigation | exists |
| 12 | `map` | `map.html` | Map | Navigation | exists |
| 13 | `hullprint` | `hullprint.html` | Hullprint | Training | [merge-hullprint](merge-hullprint.md) |
| 14 | `sim` | `sim.html` (external until M1) | Turret sim | Training | [merge-mcsim](merge-mcsim.md) |
| 15 | `trainer` | `trainer.html` | Maneuver trainer | Training | [maneuver-trainer](maneuver-trainer.md) |
| 16 | `binds` | `binds.html` | Bindings | Controls | [merge-bindscape](merge-bindscape.md) |
| 17 | `sticks` | `sticks.html` | Stick tester | Controls | [stick-tester](stick-tester.md) (page design; [merge-bindscape](merge-bindscape.md) moves the code) |
| 18 | `wikelo` | `wikelo.html` | Wikelo | Ships and builds (proposed; shown after `crafting`) | [wikelo-trades](wikelo-trades.md) |

Row 15 is reserved, not built: the maneuver trainer is on hold (owner, 2026-12-13) until the owner has talked with the Speedwall Lab author about partnering. S1 adds no nav entry or home card for it.

- [live-position](live-position.md) adds no page: it is a control in the shell of `map.html` and `snares.html`.
- The "Ships and builds" group appears with the first of its pages. Labels and order are proposals (open question).
- `kit`: id, file and the nav label "FPS kit" are the ones fps-kit-lab names. That spec names no group; "On foot"
  is a proposal of this registry (the page is the only on-foot one), "Combat numbers" is the alternative.
- `trainer`: maneuver-trainer uses this row as written (id, file, label, group Training). Only the spelling of
  the label ("Maneuver" or "Manoeuvre") is left to the owner (Names, below).
- Conventions every page in this table follows. Channel in the URL: the query key `channel` (`?channel=ptu`),
  the key `src/ttk`, `src/fire`, `src/ordnance` and `src/map` use in code today; TTK and fire leave it out for
  LIVE, ordnance and map always write it. No spec uses `ch` as a URL key; the one existing exception is the
  Snares hash state (`ch` in `src/snares/lib/share.ts`), which is not renamed. `ch` inside the build and kit
  objects is a field of the object, not a URL key. Shared objects: one ship build, `?b=` (owned by
  [loadout-workbench](loadout-workbench.md)), and one on-foot kit, `?k=` (owned by [fps-kit-lab](fps-kit-lab.md));
  both repeatable for compare, never mixed. Storage: new pages use `lab:<page id>:v1`.

## Asset policy (summary)

Decided by the owner (2026-12-13): "MCsim and scsticks (Bindscape) assets keep separate." Applied as:
1. The MCsim ship meshes and the Bindscape device models are not committed in the Lab repo and are not pooled
   with each other or with any other content. Each stays in its own asset store, apart from Lab code.
2. Written as one store per tool: a **sim asset store** (9 `model.glb` + `ship.json` + `index.json`; mesh and rig
   stay together) and a **device-model store** (22 VIRPIL `.glb`, unmodified). Which repos these are is the one
   open question left on this topic (below).
3. Both are pulled into the Lab Pages build by pinned reference, so the published site stays one origin: the
   share-card canvas stays untainted and the "nothing off-origin" test holds.
4. Hullprint's 161 MB of images were not covered by the decision. Their hosting is still open; the
   recommendation is a third store of their own on the same mechanism (analysis in [merge-hullprint](merge-hullprint.md)).

Mechanism (built once, in the first merge phase that needs it, M1):
- `assets.lock.json` in the Lab repo: one entry per store, `{ repo, commit, path, dest }`. `path` is the folder
  inside the store, so the entry works whether a store is a new asset-only repo or an existing repo.
- `scripts/fetch_assets.mjs` checks each pinned commit out into its git-ignored `dest`: `public/sim/ships`,
  `public/binds/Assets/DeviceModels`, and `public/hullprint/{ships,caps}` if the recommendation is accepted.
  A store may have more than one entry: the maneuver trainer's light fighter meshes (at most 10 MB, CIG-derived)
  sit in the sim asset store under `trainer/ships` and get their own entry with `dest` `public/trainer/ships`.
  `npm run assets` locally; in `pages.yml` a step before `npm test`, cached per store on its pinned commit.
  `data-sync.yml` does not fetch.
- The Lab repo commits text only: code, baked JSON (`public/hullprint*.json`, `public/hullprint/twins.json`,
  `public/fire-layout/`, `public/binds/data/`) and the lock file.
- Each store is plain git, no LFS, no MIT licence, with its own NOTICE naming its rights holder.

What lands where (measured 2026-12-13, sizes as `du` reports them; detail in each merge spec):

| Content | Lands in | Size in its store | In the published site | Status |
|---|---|---|---|---|
| Lab code, baked JSON, lock file | Lab repo | `.git` 7.5 MB today, plus imported code history (about 9 MB from MCsim, less from the others) | 10 MB (`dist/` today) | exists |
| MCsim meshes and rigs, 9 ships | sim asset store | 173 MB raw (11.7 to 37.6 MB each); 29 MB after meshopt (17 %) | 29 MB (173 MB if meshopt is refused) | decided |
| Bindscape device models, 22 files | device-model store | 45 MB (0.14 to 4.1 MB each), never recompressed | 45 MB | decided |
| Hullprint images, 9000 WebP | open; recommended: Hullprint image store | 161 MB (123 MB hologram, 38 MB silhouette) | 161 MB | open |
| Total | Lab repo holds 0 MB of these binaries | 235 MB over three stores (379 MB raw) | 245 MB, 24 % of the 1 GB cap (389 MB, 38 %, raw) | |

- Site size by planned order: after M1 183 MB (raw meshes), after M2 39 MB, after BS1 84 MB, after H1 245 MB.
- A deploy fetches 29 + 45 + 161 = 235 MB from the three stores (379 MB raw), from cache when the pins are unchanged.
- Growth: a sim ship costs about 3.2 MB (19 MB raw), a device model about 2 MB, a Hullprint ship 0.7 MB. The
  779 MB left under the cap hold about 240 more sim ships (33 raw).
- Store growth against the 1 GB repo guidance, each store counted alone: sim store +29 MB per full mesh re-bake,
  about 33 re-bakes (+173 MB raw, 4 re-bakes); Hullprint store +161 MB per full re-render, 5 re-renders;
  device-model store grows only when a model is added.
- If Hullprint's images were committed in the Lab repo instead: Lab `.git` 7.5 -> about 169 MB at once and
  +161 MB per full re-render; the two decided stores are unaffected.

GitHub limits (docs, read 2026-12-13): published Pages site at most 1 GB; source repo 1 GB recommended, under 5 GB
strongly recommended; 100 GB / month soft bandwidth; deployments time out after 10 minutes; a file over 100 MiB is
refused; "Git LFS cannot be used with GitHub Pages sites"; release assets have no total-size or bandwidth limit.

Options weighed (numbers are for all three merges together, as first measured):

| Option | Published site | Repo cost | Verdict |
|---|---|---|---|
| Commit all three in the Lab repo | 389 MB (38 % of 1 GB) | `.git` 7.5 -> about 386 MB at once; +173 MB per full mesh re-bake, +161 MB per full re-render; 1 GB guidance after 3 to 4 mesh re-bakes; every CI checkout pulls 379 MB; CIG-derived and VIRPIL-owned binaries inside the public MIT repo, and a removal request would mean rewriting the Lab's history | Ruled out for meshes and device models by the decision; not recommended for the images |
| Git LFS in the Lab repo | same | Pages does not serve LFS; an Actions build can check out with `lfs: true`, but then every deploy (each data sync, per channel) downloads 379 MB against a metered LFS quota (numbers not checked), and clones without LFS get pointer files | Rejected |
| Release assets fetched by the browser | n/a | none | Rejected: a release download is not a web origin (cross-origin, CORS not promised; not tested). Fine as a build-time source only |
| Asset store with its own Pages origin | own 1 GB cap | Lab repo stays small | Kept as the escape hatch. Pages sends `access-control-allow-origin: *` (checked on mcsim.starorg.tools), so fetch works; costs a second origin in the privacy text, `crossOrigin` on every share-card image, a second deploy and DNS name |
| One combined assets repo (`starorg-lab-assets`), copied into the Pages artifact at build time | 389 MB, or 245 MB with meshopt | Lab repo stays small; the combined repo would start at 379 MB (235 MB with meshopt) | Was the recommendation; replaced by the decision (meshes and device models are not pooled) |
| One asset store per tool, copied into the Pages artifact at build time by pinned commit | same | Lab repo stays small; a vendor's files can be withdrawn in their own store without touching Lab history or the other stores | **Decided** for meshes and device models; recommended for the images |
| Per-ship lazy loading | no change | no change | Already true: the sim fetches one GLB per selected ship (default Perseus vs Perseus = one file), the game one image per question. Rule: never preload |
| Lower triangle budgets (`--hull-tris` 600,000, `--part-tris` 40,000; Polaris already baked at 15,000) | roughly linear | roughly linear | Not now: the hull mesh is the occluder, so arcs move. Meshopt gives 6x without removing a triangle |

Guardrails: bakers write only files whose content changed; a test fails when `dist/` passes 700 MB, at which point
a store's asset base URL (one constant per store) moves to the own-origin option. Deploy time is measured in the
first merge phase against the 10 minute limit (183 MB artifact at M1, 245 MB at the end).

Remaining owner question on this topic: one shared assets repo or one per tool, and whether the existing MCsim /
scsticks repos themselves remain the stores or new asset-only repos are created.
- Both existing repos are private and hold code too: as stores they need a read credential in the Pages build,
  cannot be archived while they still take new assets, and MCsim's keeps its 237 MB of history. New asset-only
  repos start clean (29 to 173 MB and 45 MB) and can be public like the site that serves the files anyway.
- VIRPIL-owned models and CIG-derived meshes have different rights holders. That argues for keeping them apart:
  each store has one NOTICE, and a withdrawal request from one party touches one store.
- One shared repo would be one pin and one fetch, but pools the two, which the decision reads against.

## Old-domain redirect and localStorage handoff (one mechanism)

Data is per-origin, so the redirect page (old origin) is the only place that can read it. All three merges use the same
codec, `src/shared/handoff.ts`, and the same redirect page pattern (`~/git/sc-lab/snares/redirect/index.html`).

1. The old repo publishes only `redirect/index.html` + `redirect/404.html` + `redirect/CNAME`. The page reads the
   app's keys. Nothing stored, or the app's `moved` marker set: `location.replace` to the new page at once,
   keeping the path's query string.
2. Otherwise build `{app,v:1,exported,data:{...}}`, base64url it into the fragment `<new page>?<query>#import=<payload>`,
   set the marker, navigate. Fragments are not sent to any server. If the payload exceeds a cap (proposed 16 kB)
   or encoding fails, fall back to the Snares pattern: a "Download my data" button (JSON file) and a link, with
   Import on the new page.
3. New page, before first render: parse `#import`, check `app`, validate every field through that page's own
   cleaners, merge, strip the fragment with `history.replaceState`, toast the result.
4. Old repo: README "Moved" notice, then archive. DNS for the old name stays.

Per merge: keys, marker, payload size and merge rules are in each merge spec. Bindscape's saved binding files
exceed the cap, so that merge takes the download path by design. New pages store under the `lab:*` prefix; the
imported keys keep their names (`wts:`, `mcsim.*`, `mcsim:*`, `bindscape_*`) and collide with nothing on the Lab
origin (`mcsim:*`, `starorg:map:v1`, `snares.*`).

## Licence, NOTICE and Fankit

- The mark is byte-identical in all four repos (`cmp` clean); pages use `src/brand/MadeByTheCommunity_White.png`
  through the Lab footer. Extend the Fankit guard test (`src/snares/fankit.test.ts` pattern) to every new page.
- Code: Lab is MIT (`LICENSE`, copyright 2026 voidput). Hullprint has no LICENSE file. MCsim has none either, only
  the npm-default `"license": "ISC"` in `package.json`, and its GitHub repo is private. Bindscape is already MIT
  (its copyright line names the author, not voidput) and private. All four have a single human author, so
  relicensing needs nobody else: imported code becomes MIT, said in each history-merge commit.
- Assets: renders and ship meshes are CIG-derived, device models are VIRPIL's; none is MIT material. Each lives
  in its own store under that store's NOTICE; the Lab README and LICENSE note say so explicitly.
- Per-page notices: `docs/hullprint/NOTICE.md`, `docs/sim/NOTICE.md`, `docs/binds/NOTICE.md` (merge specs). The
  Hullprint sentence "only 2D renders and stats are published, no 3D models" is true for Hullprint only: the sim
  publishes decimated 3D meshes, so the site-wide text must not repeat "no 3D models".
- Non-commercial terms are unchanged (the Lab footer already carries the same support links).
- The Fankit agreement asks the publisher to supply the public URL to CIG; whether new paths on an already
  supplied domain need a fresh notice is an open question.

## Order

- S1 first: page registry, `PAGES` + `TOOLS` merge, home groups; no data (formerly phase 4a). The only phase this spec owns.
- Then M1 to M3 before H1 to H3: the sim is already on the Lab stack and proves the asset fetch and the handoff
  with 9 files instead of 9000.
- BS2 is the same work as phase ST1 of [stick-tester](stick-tester.md) (`src/input/` and the first tester page).
  It needs only S1, so it can ship before BS1; ST3 (binds on the tester) needs BS1. BS3 follows BS1.
- H4, H5, BS4 come last. M4 and M5 move up ahead of the trainer (it needs the bakers under `scripts/sim/` and
  the shared modules); M5 alone moves up if only the 3D hull view starts.
- [fps-kit-lab](fps-kit-lab.md) needs only S1. [maneuver-trainer](maneuver-trainer.md) comes after M4 / M5
  (mesh baker, shared 3D and ballistics modules), ST1 (`src/input/`) and BS1 (device labels, `actionmaps`
  adapter), and after loadout-workbench phase 1 (`loadout*.json` flight fields).

## Reuse

`src/ui/AppBar.tsx`, `src/ui/pages.ts`, `src/ui/theme.css`, `src/ui/fonts.ts`, `src/footer.ts` (`mountFooter`),
`src/shared/channels.ts` (`parseChannels`, channel index shape), `src/shared/persist.ts` (try/catch storage
pattern), `src/snares/About.tsx` (legal dialog pattern), `~/git/sc-lab/snares/redirect/index.html` (redirect page
pattern; it lives in the old snares repo, not in the Lab repo), `.github/workflows/{pages,data-sync}.yml`.

## Tests (shell)

`PAGES` and the registry table agree (id, file, group); every page in `PAGES` has a `vite.config.ts` input and
a home card; handoff codec round trip, oversize fallback and hostile payload; Fankit guard on every page;
`assets.lock.json` entries resolve and every `dest` is git-ignored; `dist/` size guard; no page writes a URL
channel key other than `channel`.

## To measure before building

- Deploy time against the 10 minute limit with a 183 MB (M1) and a 245 MB artifact; cache hit rate of the fetch step.
- Per-merge measurements are in the merge specs (image weight and render stability; meshopt and arcs; the three.js version).

## Open questions (owner decisions)

- Going public: `voidput/MCsim` and `voidput/scsticks` are private; MCsim is unlicensed and Hullprint has no
  licence file. The merges publish all three codebases as MIT. Agreed, including Hullprint's game code?
- Asset stores: one shared assets repo or one per tool (written here as one per tool), and do the existing MCsim /
  scsticks repos remain the stores or are new asset-only repos created? Trade-offs under Asset policy.
- Hullprint image hosting (not covered by the asset decision): own store (recommended) or the Lab repo? Detail
  in [merge-hullprint](merge-hullprint.md).
- Handoff: automatic fragment carry (proposed) or the Snares-style explicit download for consistency? The
  fragment is one step for the user but puts the callsign and scores in a URL for one navigation.
- Old domains (`hullprint.starorg.tools`, `mcsim.starorg.tools`, `bindscape.starorg.tools`): redirect for good,
  or retire after a period?
- Storage prefixes: keep `wts:`, `mcsim.*` and `bindscape_*`, or rename during the handoff while every key is rewritten anyway?
- Fankit: does CIG need a notice for the new URLs?
- Names: keep "Hullprint" and its red wordmark, or "Ship ID"? "Turret sim" or "MCsim"; `sim.html`; group Training?
  "Bindings" or "Bindscape"; the new "Controls" group; is the stick tester a nav entry or only a home card?
  "On foot" for the FPS kit page, or "Combat numbers"?
- Nav: seventeen entries once every draft page exists. Flat scrolling row, or grouped menus from the `group`
  field? Are the proposed labels, order and the "Ships and builds" group right?
- Order: sim, then editor, then the game (proposed), with the stick tester's ST1 free to ship any time after S1?
  Does the maneuver trainer wait for M5, ST1 and BS1 (assumed), or start on the fallback its spec describes?
- Names, added: "Maneuver trainer" or "Manoeuvre trainer".
