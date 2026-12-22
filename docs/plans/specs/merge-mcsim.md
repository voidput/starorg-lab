---
title: Merge MCsim into the Lab
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Merge MCsim into the Lab

MCsim (multicrew turret sim, `~/git/sc-lab/mcsim`, https://mcsim.starorg.tools/, repo `voidput/MCsim`) becomes
`sim.html` on https://lab.starorg.tools/.

Depends on [unified-lab](unified-lab.md): the page registry row (`sim`, group Training), the Lab shell, the
handoff codec and redirect pattern, the licence / NOTICE rules and the asset policy. Phase S1 there comes first.
This is the first merge, so its phase M1 also builds the shared asset fetch step and proves the handoff.

## Goal

- The sim is served from the Lab repo, build and domain, with the Lab AppBar, page nav and Fankit footer.
- Old `?own=..&enemy=..` links and stored view settings keep working; the old domain becomes a redirect.
- The ship meshes stay out of the Lab repo, in their own asset store (owner decision), and are still served
  from the Lab origin.
- Later 3D pages import the ship loader and the ballistics maths instead of copying them.

## Users and jobs

- Returning MCsim user: an old `?own=..&enemy=..` link opens the same matchup; field of view and head offsets carry over.
- Lab visitor: find the sim from the nav / home page.
- Authors of later pages (loadout 3D view, maneuver trainer): import 3D and kinematics modules instead of copying.

## Scope

In: sim code moved into the Lab repo as `sim.html` on the Lab shell; the sim asset store and the fetch step;
localStorage handoff, old-domain redirect, "Moved" notice, archive of `voidput/MCsim`; bakers under
`scripts/sim/`; NOTICE text; code history merged without binaries; shared modules for later pages.

Out: new sim features; a full React rewrite of the HUD (optional, later); baking more sim ships; the maneuver
trainer and the loadout 3D view themselves (own specs; this spec only says what they get).

## What moves (verified in `~/git/sc-lab/mcsim` at `2c300e8`, 71 commits)

One page: the turret sim (`index.html`, 134 lines of static HUD markup; `src/main.ts`, 1648 lines of vanilla TS on
three.js; a 20-line React island `src/sim/appbar.tsx` for the top bar). Time to kill, fire targets and missiles
already moved to the Lab on 2026-12-05. Engine modules without DOM or three imports: `coverage.ts` (turret
solve), `heatmap.ts`, `kinematics.ts` (lead, line-of-sight rate, trackability, spread), `advisor.ts`. `ship.ts`
holds the three.js model prep, occluders (three-mesh-bvh) and lighting. Data: 9 ships under `public/ships/`, each
`ship.json` (11 to 26 kB: rigs, weapons, flight rates, pilot eye, palettes; all stamped build 4.10.200.58746) and
`model.glb`; `public/fire-layout/` (4 JSON, 224 kB: Idris M / P room layouts, LIVE and PTU), which no page in
either repo fetches today.

## Where the code lives

- `sim.html` (from `index.html`) -> `src/sim/main.ts`; `vite.config.ts` input `sim`; the existing `PAGES` entry
  `sim` and the home card change from the external URL to `./sim.html` and lose the arrow.
- `src/sim/`: `main.ts`, `appbar.tsx`, `hud.css`, `advisor.ts`, `heatmap.ts`, `coverage.ts`, `kinematics.ts`, `ship.ts`.
- Shell: MCsim's `src/ui/` is a copy of the Lab's; 35 of 38 files are identical, and `AppBar.tsx`, `pages.ts`,
  `theme.css` and `src/footer.ts` differ only in product-name strings and the page list. They are dropped; the
  sim mounts the Lab `AppBar` (`page="sim"`, its two actions: Random enemy, Save PNG) and `mountFooter()`. The
  sim's own UI (`hud.css`, the HUD markup) is not on `src/ui` primitives and moves unchanged.
- No LIVE / PTU switch on this page: a ship carries the one build it was baked from (shown in the source line).
- Asset path: `ships/` under `BASE_URL` (two fetches in `main.ts`) becomes `sim/ships/` behind one constant.
- Dependencies: add `three ^0.187.0`, `three-mesh-bvh ^0.9.18`, dev `@types/three ^0.187.0` and
  `@gltf-transform/cli ^4.5.1` (in MCsim today but used by no script; the meshopt bake step uses it). Every other
  dependency is in both repos at the same range. Lab-only: `vitest`, `@types/node`.
- three.js version conflict: Bindscape's `@google/model-viewer 4.3.1` requires `three ^0.183.0` (0.183.x only),
  the sim uses `^0.187.0`. Left alone, npm installs both and the site ships three twice. Rule: one three version
  in the lockfile, set together with [merge-bindscape](merge-bindscape.md) (pin the sim to the version
  `model-viewer` accepts and re-run its regression, or raise `model-viewer` if a release tracks 0.187; not checked).
- `tsconfig.json`: identical except that the Lab adds `"node"` to `types`; nothing to change.
- Bundle: MCsim's built `main.js` is 1120 kB (three, three-mesh-bvh, sim, React island); Lab page chunks are 44 to
  132 kB plus a 340 kB shared chunk. three is imported only from `src/sim/`, so other pages keep their weight as
  long as no other entry imports it statically. Guard test on the build manifest: only `sim.html` (later
  `binds.html`, `loadout.html`, `trainer.html`, through a dynamic `import()`) may reach a chunk that contains three.

## Assets: the sim asset store

Decided by the owner (2026-12-13, see unified-lab): the ship meshes are not committed in the Lab repo and not
pooled with other content. They stay in their own store and are pulled into the Lab Pages build by pinned commit.

Measured 2026-12-13 (sizes as `du` reports them):

| Item | Size |
|---|---|
| Meshes | 9 `model.glb`, 173 MB, 11.7 to 37.6 MB each, 0.57 to 1.89 M triangles, positions + vertex colours, no compression extension |
| MCsim history | `.git` 237 MB, of which 236 MB is `public/ships` blobs (2 to 3 versions of each model in 2 weeks) |
| Transfer today | Pages gzips GLB: Vanguard 12.4 MB arrives as 4.5 MB (checked on the live site); all nine 71.7 MB |
| Meshopt trial | `gltf-transform meshopt` on all nine: 173 MB -> 29 MB (17 %), 2.0 to 6.5 MB each; 17.4 MB gzipped |

- Store contents: `ships/index.json`, `ships/<id>/{model.glb,ship.json}` (mesh and rig stay together), a NOTICE
  (CIG-derived, no MIT licence). Plain git, no LFS.
- Lab side: an `assets.lock.json` entry (store repo, commit, path) and `scripts/fetch_assets.mjs` check the pinned
  commit out into the git-ignored `public/sim/ships`; `npm run assets` locally, a cached step before `npm test`
  in `pages.yml`. `data-sync.yml` does not fetch. `public/fire-layout/` is small text and stays in the Lab repo.
- Totals for this merge: published site 10 -> 183 MB with the raw meshes (M1), 39 MB after meshopt (M2). The Lab
  repo gains only code history (about 9 MB after the filter). A sim ship costs about 3.2 MB (19 MB raw).
- Store size: 173 MB if it starts with the raw meshes, 202 MB of history once the 29 MB meshopt set is added on
  top; 29 MB if the meshopt gate is passed before the store's first commit (proposed, when the store is new).
  Then +29 MB per full mesh re-bake: 1 GB guidance after about 33 re-bakes (27 if started raw; 4 if meshes stay raw).
- Which repo is the store (owner, open in unified-lab): a new asset-only repo, or `voidput/MCsim` itself. The
  existing repo is private, holds the code too and already carries 237 MB of mesh history; as the store it would
  need a read credential in the Pages build and could not be archived while new ships are added.
- Per-ship lazy loading stays the rule: one GLB per selected ship (default Perseus vs Perseus = one file), never preload.
- Lower triangle budgets (`--hull-tris` 600,000, `--part-tris` 40,000; Polaris already baked at 15,000): not
  now. The hull mesh is the occluder, so arcs move; meshopt gives 6x without removing a triangle.
- Meshopt at bake time (phase M2) is accepted only if the sim regression tests hold.

## Bakers and data-sync CI

- `scripts/sim/build_data.py`, `scripts/sim/glb.py`: need a local StarBreaker binary, `Data.p4k`, raw records from
  `sc-gamedata/extracted-data` (a hard-coded sibling path; switch to `SC_GAMEDATA`) and about 10 GB of memory
  (`systemd-run ... MemoryMax=10G`). Multi-million-triangle exports: local only, never in CI. Output goes to a
  checkout of the sim asset store; a meshopt step is added after decimation (phase M2). `--kin-only` and
  `--eye-only` rewrite `ship.json` without touching the mesh. Bakers write only files whose content changed.
- `scripts/build_fire_layout.py`: needs `Data.p4k` too, local only, has `--channel`. It reads the Lab's own
  `public/fire*.json` (today through `FIRE_DATA_DIR` or a sibling `starorg-lab` checkout); output
  `public/fire-layout/` is small text and is committed in the Lab repo.
- `scripts/records.py` exists in both repos with the same six functions; keep the Lab copy (`SC_ROOT` default differs).
- Python: the sim baker needs `fast-simplification`, `numpy`, `scipy`, `trimesh`; the Lab `pyproject.toml` has no
  dependencies and CI runs `uv run` on every sync. Add them as a dependency group (`uv run --group sim ...`).
- `package.json`: `bake:sim`, `bake:sim:index`, `bake:fire-layout`.
- `data-sync.yml`: bakes nothing for the sim. One added step compares each `ship.json` `ship.build` (from the
  pinned store) with the dump's build and prints a notice listing the ships that are behind.

## Tests

MCsim's `npm test` runs 6 node scripts in 8.4 s (`fire_layout`, `pilot`, `velocity`, `ships`, `perseus_regression`,
`solvenear`; helper `glb_occ.ts`). They move to `tests/sim_*.ts` and join the Lab `npm test` chain. Four read
baked ships, so `pages.yml` fetches assets before `npm test`; without assets they fail with "run npm run assets".
New: `sim_migrate.test.ts` (handoff rules below), a URL test (each of the 9 ids resolves from `?own` / `?enemy`,
an unknown id falls back to the default), the bundle guard, a lock test (every ship in `index.json` has both
files), the Fankit guard for `sim.html`. Meshopt gate: `perseus_regression` and `ships` must pass on the
compressed meshes, and `glb_occ.ts` must decode them. Manual: redirect page, and a WebGL smoke run.

## History, licence, notice

- History: fresh clone of `voidput/MCsim`; `git filter-repo --invert-paths --path public/ships` (drops 236 MB of
  237 MB), paths moved under `src/sim/_import/`; merge with `--allow-unrelated-histories` ("Merge MCsim history
  (from voidput/MCsim 2c300e8)"); one commit placing files. The current 9 ships go to the sim asset store in one
  commit (nothing to move if the existing repo stays the store).
- Licence: MCsim has no LICENSE file, only the npm-default `"license": "ISC"` in `package.json`, and its GitHub
  repo is private. Single author, so the code becomes MIT with the import; the merge also makes this code public.
- Notice contradictions to settle: the Hullprint notice says "only 2D renders and stats are published, no 3D
  models", while the sim publishes decimated 3D meshes (0.57 to 1.89 M triangles) on the same site. So
  `docs/sim/NOTICE.md` must say what the sim ships, and the site-wide text must not repeat "no 3D models". The
  sim's own `build_data.py` still says "gitignored, never commit or publish" about the meshes while `.gitignore`
  and the README publish them; the merge settles which is meant.
- The Fankit mark is byte-identical to the Lab's (`cmp` clean); the page uses the Lab footer.

## Redirect, storage, URLs

Mechanism in unified-lab.
- Redirect: the old repo publishes `redirect/` with `CNAME` `mcsim.starorg.tools`. `/` goes to
  `https://lab.starorg.tools/sim.html`; `404.html` sends `/ttk.html`, `/fire.html`, `/ordnance.html` to the same
  file names on the Lab with their query, which repairs links broken since the split (`/ttk.html` is a 404 today).
- Storage (`app: "mcsim"`, marker `mcsim.moved`): keys `mcsim.fov` (54 to 84) and every
  `mcsim.head.<ship>@<eye>`; also `mcsim:ttk:v2`, `mcsim:fire:v1`, `mcsim:ordnance:v1`, stranded on the old
  origin by the split. Merge: each key is imported only if the Lab origin has none, numbers clamped, the three
  page states parsed by their own loaders. Keys keep their names.
- Shareable URLs: `https://mcsim.starorg.tools/?own=<id>&enemy=<id>` is the only state in a URL. It must open
  `sim.html?own=<id>&enemy=<id>`; baked ids (`AEGS_Hammerhead_GS`, ...) are never renamed, a re-export under
  another entity name gets an alias. Direct asset URLs on the old domain (`/ships/...`, `/fire-layout/...`) stop.

## Shared modules for later pages

- `src/ship3d/` (three, loaded with `import()`): `loadShip(id)` lifted out of `sim/main.ts`, `prepareModel`,
  `setupLighting`, palette materials, the ship index, the asset base constant, the `ShipData` type. No turret
  logic and no three-mesh-bvh.
- `src/shared/ballistics.ts` (pure tuples): `interceptLead`, `losRate`, `spreadHitChance`, split from the
  turret-rig half of `kinematics.ts` (`trackability`, `kinEval`), which stays in `src/sim/`.
- [loadout-workbench](loadout-workbench.md) defers its 3D hull view to its last phase: it takes `src/ship3d/` and
  `ship.json` `turrets[]` (hardpoint names and pivots). Only 9 ships are baked against the 275 its baker keeps,
  so the view shows where a bake exists.
- [maneuver-trainer](maneuver-trainer.md) imports both modules after M5 (no copy) and bakes its light fighter
  meshes with `scripts/sim/glb.py` and `_simplify` (so it also needs M4). Those meshes are CIG-derived like the
  sim's: they live in the sim asset store under a folder of their own (`trainer/ships`), with a second
  `assets.lock.json` entry, never in the Lab repo. If the owner starts the trainer early, its fallback creates
  `src/shared/ballistics.ts` at this path and M5 only re-points the sim.

## Reuse

`src/ui/AppBar.tsx`, `src/footer.ts` (`mountFooter`), `src/shared/handoff.ts` (new, unified-lab),
`scripts/records.py` (Lab copy), `~/git/sc-lab/snares/redirect/index.html` (redirect pattern),
`.github/workflows/{pages,data-sync}.yml`.

## Phases

- M1. Lift and shift: code to `src/sim/`, `sim.html`, dependencies, Lab shell in place of the copies; the sim
  asset store, `assets.lock.json` and the fetch step with the 9 meshes; tests in `npm test`; nav and home entry
  internal. Old site untouched.
- M2. Meshopt at bake time and in both loaders; republish the 9 ships (173 -> 29 MB) if the regression holds.
- M3. Handoff and redirect in the old repo, "Moved" notice, archive. Only after M1 has been live and checked.
- M4. Bakers under `scripts/sim/`, dependency group, fire-layout baker and data, build notice in `data-sync.yml`,
  docs under `docs/sim/` (`overview.md` from the README, `NOTICE.md`).
- M5. Extract `src/ship3d/` and `src/shared/ballistics.ts`. Optional later: HUD on `src/ui` primitives.
  M4 and M5 are scheduled together ahead of the maneuver trainer (backlog).

## To measure before building

- How far meshopt quantization moves the sim's arcs (the M2 gate).
- Deploy time with a 183 MB artifact (M1, raw meshes) against the 10 minute Pages limit.
- Whether the sim passes its regression on the three version `model-viewer` needs, or `model-viewer` can move up.

## Open questions (owner decisions)

- Going public: `voidput/MCsim` is private and unlicensed. The merge publishes its code as MIT and the meshes on
  a public site (and in a public store, if a new asset-only repo is created). Agreed? Blocks M1.
- 3D meshes: may decimated ship meshes (0.57 to 1.89 M triangles) be published under the Fankit terms on the same
  site whose Hullprint NOTICE says "no 3D models"? Which statement wins: the baker's "never publish" or today's
  practice? Blocks M1.
- Store: a new asset-only repo for the meshes, or does `voidput/MCsim` itself remain the store (unified-lab)?
- How many sim ships are planned? It sets the budget (3.2 MB each with meshopt, 19 MB raw).
- Names: "Turret sim" or "MCsim"; `sim.html`; group Training?
- Does the maneuver trainer wait for M4 / M5 (assumed), or start on its fallback?
- Shared with the other merges (unified-lab): fragment handoff or explicit download; keep the `mcsim.*` prefix or
  rename during the handoff; redirect `mcsim.starorg.tools` for good or retire it after a period.
