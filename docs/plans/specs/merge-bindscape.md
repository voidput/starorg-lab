---
title: Merge Bindscape into the Lab
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Merge Bindscape into the Lab

Bindscape (hardware-first keybinding editor, `~/git/scsticks`, https://bindscape.starorg.tools, repo
`voidput/scsticks`, package name `bindscape`) becomes `binds.html` on https://lab.starorg.tools/. Its live
input code also becomes the shared `src/input/` module behind a page of its own, `sticks.html`, whose design is
owned by [stick-tester](stick-tester.md); this spec only moves the code.

Depends on [unified-lab](unified-lab.md): the page registry rows (`binds`, `sticks`, group Controls), the Lab
shell, the handoff codec and redirect pattern, the licence / NOTICE rules and the asset policy. Phase S1 there
comes first. Planned right after [merge-mcsim](merge-mcsim.md), whose M1 builds the asset fetch step and with
which the one three.js version is set.

## Goal

- The editor and the stick tester are served from the Lab repo, build and domain, with the Lab AppBar and footer.
- Device profiles, button names and the open binding file survive the move; the old domain becomes a redirect.
- The VIRPIL device models stay out of the Lab repo, in their own asset store (owner decision), and are still
  served from the Lab origin.
- Later pages import the input and device modules instead of copying them.

## Users and jobs

- Returning Bindscape user: device profiles, button names and the open binding file are still there.
- Stick owner: open the stick tester alone, press a button, see what the browser hears; no file needed.
- Lab visitor: find the editor and the tester from the nav / home page.
- Author of the maneuver trainer: import input and device modules for the per-device overlay.

## Scope

In: the app moved into the Lab repo as `binds.html` and `sticks.html` on the Lab shell; the device-model store;
storage handoff, old-domain redirect, "Moved" notice, archive of `voidput/scsticks`; bakers under
`scripts/binds/`; NOTICE text; docs vault; code history merged without binaries.

Out: new Bindscape features, new game adapters, device models from other vendors; converging on `src/ui`
primitives (optional, later).

## What moves (verified read-only in `~/git/scsticks` at `bb08250`, 65 commits)

A React 19 + Vite single-page app: load a game's exported binding file, see every binding grouped by physical
device and button, re-assign, export. `src/App.tsx` (617 lines) over `src/features/` (12 folders: hardware,
actions, compare, essentials, settings, tuning, history, updates, picker, devices, sections, live),
`src/components/ui/` (13 own primitives), `src/devices/` (VIRPIL button and model maps), `src/lib/`, and
`src/games/` (one adapter per game: Star Citizen `actionmaps` XML works; Elite Dangerous, DCS World and MSFS 2024
are `planned` stubs in `registry.js`). 3D: `<model-viewer>` (`@google/model-viewer ^4.3.1`), loaded on first use
in a 1024 kB chunk; no file imports three directly. Data: `public/data/games/star-citizen/` (8 JSON, 564 kB:
actions, attributes, settings, presets, essentials, LIVE and PTU, `changelog.json`), 2 sample XML files.
The stick tester is `src/features/live/` (325 lines): `gamepads.ts` (Gamepad API index to the game's `buttonN` /
axis names, USB vendor / product matching), `usePadInput.ts` (polling, controller-to-slot pairing),
`LiveInput.tsx` (a panel inside the editor that needs an open file and the hardware view's context).

## Where the code lives

- `binds.html` -> `src/binds/main.tsx`; the app tree moves as it is under `src/binds/` (`App.tsx`, `features/`,
  `components/`, `devices/`, `games/`, `lib/`, `state.js`). Runtime files move to `public/binds/` (`data/`,
  `samples/`, `Assets/`); the app already resolves them against `BASE_URL`, so one base constant changes.
- `sticks.html`: `gamepads.ts` and `usePadInput.ts` move to `src/input/` (they import only a type from the
  editor). What the page shows, the `PadSource` interface with its test fake, the storage key and the page's
  phases are in [stick-tester](stick-tester.md), not here. The panel inside the editor stays and imports the
  same module (one import path changes).
- Shell: phase BS1 mounts the Lab `AppBar` and `mountFooter()` around `App` and drops the app's own
  `FankitNotice` footer; its VIRPIL trademark line moves into the page (About dialog). Its `SectionBar`, game
  picker and `components/ui/` stay. Tokens in `src/index.css` come from the same source as the Lab `theme.css`
  (both say so); converging on `src/ui` primitives is a later, optional phase.
- State: `src/state.js` (96 lines, plain JS with a `.d.ts`) is a thin localStorage layer, not a store; it moves
  unchanged. It is the model for nothing else in the Lab, which uses `src/shared/persist.ts`; new code uses the latter.
- Channel: the app has its own LIVE / PTU switch (`lib/channel.ts`, `-ptu.json` suffix, as the Lab does); it is
  wired to the AppBar version switch in BS1.
- Dependencies added to the Lab: `@google/model-viewer`, `motion`, `@radix-ui/react-collapsible`,
  `@radix-ui/react-slot`; dev `@testing-library/{react,jest-dom,user-event}`, `jsdom`, `@xmldom/xmldom`. The
  e2e scripts use `puppeteer-core`; the Lab has `playwright-core`, so they are ported or left behind (open item).
  Version gaps to close in BS1: TypeScript `^5.7` -> Lab `^7.0.2`, vitest `^3.0.5` -> `^5.1.2`, Vite 8 in both.
- `tsconfig`: Bindscape is stricter (`noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`) and needs
  `allowJs` and `resolveJsonModule`; the Lab config gains the last two, the strict flags are not imposed on Lab code.
- three.js version conflict: `model-viewer 4.3.1` requires `three ^0.183.0` (0.183.x only); MCsim uses `^0.187.0`.
  Left alone, npm installs both and the site ships three twice. Rule: one three version in the lockfile, the one
  the installed `model-viewer` accepts (pin the sim to it and re-run its regression, or raise `model-viewer` if a
  release tracks 0.187; not checked). Then three is one shared chunk, reached only from `sim.html`, `binds.html`
  and later `trainer.html` / `loadout.html`, each through `import()`; the bundle guard in merge-mcsim covers it.
  `sticks.html` loads no 3D.

## Assets: the device-model store

Decided by the owner (2026-12-13, see unified-lab): the device models are not committed in the Lab repo and not
pooled with other content. They stay in their own store and are pulled into the Lab Pages build by pinned commit.

- Measured 2026-12-13: 22 tracked `.glb` under `public/Assets/DeviceModels/`, 45 MB, 0.14 to 4.1 MB each;
  VIRPIL's files, served unmodified. `public/` is 57 MB on disk only because 7 unused models and 61
  `.vpcprofile` files sit there untracked and are never published.
- Store contents: `DeviceModels/**.glb`, unmodified and not meshopt-compressed (the NOTICE promises unmodified
  files), plus that NOTICE. Plain git, no LFS, no MIT licence.
- Lab side: an `assets.lock.json` entry (store repo, commit, path); `scripts/fetch_assets.mjs` checks the pinned
  commit out into the git-ignored `public/binds/Assets/DeviceModels`. The Lab repo commits only the text data
  (`public/binds/data/`, 564 kB, and the 2 samples).
- Totals for this merge: published site +45 MB (39 -> 84 MB after the sim with meshopt); the store is 45 MB and
  grows about 2 MB per added device model. No re-bake churn: files are never rewritten.
- Rights: the models are VIRPIL's property and no licence grants redistribution. They are served as a declared
  temporary exception and removed on request (`docs/decisions/no-vendor-assets-in-git.md` in the old repo). The
  merge must not turn that exception into a permanent fixture of the Lab repo; a store of their own means a
  withdrawal deletes one store or one pin and touches neither Lab history nor the CIG-derived ship meshes.
- Which repo is the store (owner, open in unified-lab): a new asset-only repo, or `voidput/scsticks` itself. The
  existing repo is private, holds the code too and tracks the models in its history; as the store it would need
  a read credential in the Pages build.
- `<model-viewer>` loads one model on first use; never preload.

## Tests, bakers, CI

- Tests: 25 vitest files, 214 tests, 2.0 s (`tests/*.test.{mjs,ts,tsx}`; node by default, jsdom per file by
  docblock, `tests/setup.ts`). The Lab's `npm test` is a chain of node scripts that ends in `vitest run src/snares`
  and has no vitest config. The files move to `tests/binds/`; a `vitest.config.mjs` is added (include
  `src/snares/**` and `tests/binds/**`, the setup file) and the chain ends in one `vitest run`. Node tests are
  not rewritten. The 9 puppeteer e2e scripts are not in CI today and stay manual.
- New: handoff test (small keys round trip, saved file takes the download path, import only where nothing is
  set), Fankit guard for both pages, the bundle guard (`sticks.html` reaches no three chunk).
- Bakers: `scripts/binds/` (`import_sc_keybinds.js`, `import_sc_attributes.js`, `data_changelog.mjs`; the
  `parse_vpc*.js` / `generate_profiles.js` helpers need a local VPC install and stay local).
- CI: Bindscape's `data-sync.yml` already rebakes `actions*.json` / `attributes*.json` from an sc-gamedata dump on
  the same `gamedata-published` dispatch the Lab listens to; it becomes one more step in the Lab's
  `data-sync.yml`, with its files added to the commit list. `runner-probe.yml` / `runner-switch.yml` are not moved.

## History, licence, notice

- History: fresh clone; `git filter-repo --invert-paths --path public/Assets --path Assets` (also drops the
  early import of vendor files, firmware included), moved under `src/binds/_import/`; merge with
  `--allow-unrelated-histories`; one placing commit. The 22 models go to the device-model store (nothing to
  move if the existing repo stays the store).
- Licence: code is MIT already (its copyright line names the author, not voidput). The repo is private today, so
  the merge makes the code public.
- `docs/binds/NOTICE.md` keeps the VIRPIL section (rights paragraph above).
- Fankit: the app shows the Fankit mark only while Star Citizen is selected; the Lab footer shows it always
  (open question below).

## Redirect, storage, URLs

Mechanism in unified-lab.
- Redirect: old repo publishes `redirect/` with `CNAME` `bindscape.starorg.tools` -> `binds.html`.
- Storage (`app: "bindscape"`): localStorage `bindscape_device_profiles`, `bindscape_custom_names`,
  `bindscape_view_prefs`, `bindscape_gamepad_slots`, `bindscape_scroll_<game>`, `bindscape_saved_file_<game>`
  (the open files, e.g. a 28 kB `actionmaps` XML plus attributes and USER.cfg), and the pre-rebrand `scsticks_*`
  keys; IndexedDB `bindscape` (undo history).
- The small keys travel in the fragment. The saved binding files are too large for it (28 kB against the 16 kB
  cap), so this app takes the download path by design: "Download my files" on the redirect page, import on the
  new one. Undo history is not carried. Merge: import only where nothing is set.
- Shareable URLs: none. The app keeps no state in the query or hash (checked); only the root URL exists.

## Docs

The vault (`Home.md`, `README.md`, `architecture.md`, `data-formats.md`, `tooling.md`, `changelog.md`,
`decisions/` 2 notes, `plans/` with 7 specs, `research/`) moves to `docs/binds/` as a nested vault, as
`docs/snares/` is. Basenames collide with existing notes (`Home`, `README`, `changelog`, `architecture`,
`star-citizen-fankit-compliance`), so index links stay path-qualified. The old repo has uncommitted doc edits
(`docs/Home.md`, `docs/plans/next/backlog.md`, a new spec `player-library.md`): commit them there first.

## What later pages get

- [stick-tester](stick-tester.md): `src/input/` itself (ST1), then from BS1 `src/binds/devices/` and the adapter (ST3).
- [maneuver-trainer](maneuver-trainer.md): the device views of `src/input/view/` (created by stick-tester ST1)
  for its input overlay, `src/binds/devices/` for button labels, and the Star Citizen adapter (`src/binds/games/star-citizen/adapter.js`) to read a player's
  `actionmaps`, so the overlay shows their real binds; after the merge the saved file is on the same origin and
  needs no second upload.
- The FPS kit and ship pages take nothing from Bindscape.

## Reuse

`src/ui/AppBar.tsx`, `src/footer.ts` (`mountFooter`), `src/shared/handoff.ts` and `scripts/fetch_assets.mjs`
(new, unified-lab / merge-mcsim M1), `src/snares/About.tsx` (dialog pattern), `docs/snares/` (nested vault
precedent), `~/git/sc-lab/snares/redirect/index.html` (redirect pattern), `.github/workflows/data-sync.yml`.

## Phases

- BS1. Lift and shift: app under `src/binds/`, `binds.html`, Lab shell and footer, dependency and version
  alignment, one three version, models through the device-model store, vitest config, data step in `data-sync.yml`.
- BS2. The same work as phase ST1 of [stick-tester](stick-tester.md): `src/input/`, `sticks.html`, nav and home
  entries. Done once, under that spec; it needs only S1 and the two input files, so it may ship before BS1, in
  which case BS1 finds `src/input/` in place and only re-points the editor's imports.
- BS3. Handoff and redirect in the old repo, "Moved" notice, archive. Only after BS1 has been live and checked.
- BS4. Docs vault under `docs/binds/`, NOTICE, README section. Optional later: `src/ui` primitives.

## To measure before building

- Whether a `model-viewer` release tracks three 0.187, or the sim passes its regression on 0.183.x.
- Whether the 9 puppeteer e2e scripts port to `playwright-core` cheaply or stay behind.

## Open questions (owner decisions)

- Scope: Bindscape is a multi-game editor (Elite Dangerous, DCS World, MSFS 2024 planned) and the Lab is a Star
  Citizen site. Does the whole editor move, or only the Star Citizen parts and the stick tester? What happens to
  the planned adapters: dropped, kept dormant in `src/binds/games/`, or left in the old repo as a separate
  product? This also decides whether the Fankit mark may show on a page that can hold another game. Blocks BS1.
- VIRPIL models: keep serving them (a declared temporary exception with no redistribution licence) from the
  Lab's domain, ask VIRPIL first, or ship the editor without 3D? Blocks the 3D part of BS1.
- Going public: `voidput/scsticks` is private. The merge publishes its code (already MIT). Agreed?
- Store: a new asset-only repo for the device models, or does `voidput/scsticks` itself remain the store (unified-lab)?
- Names: "Bindings" or "Bindscape"; the new "Controls" group; is the stick tester a nav entry or only a home card?
- Stick tester ahead of the merge (ST1 = BS2 before BS1)? Asked in [stick-tester](stick-tester.md).
- e2e scripts: port to `playwright-core` or leave behind?
- Does the maneuver trainer wait for ST1 and BS1 (assumed), or start on its fallback?
- Shared with the other merges (unified-lab): keep the `bindscape_*` prefix or rename during the handoff;
  redirect `bindscape.starorg.tools` for good or retire it after a period.
