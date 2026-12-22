---
title: Repair costs
tags: [docs, plans, specs]
updated: 2026-12-21
status: active
---

# Repair costs

What a field repair takes per ship (`repair.html`): the health a hand repair tool has to put back, and what that costs in RMC canister charge, canisters, aUEC and beam time. Fighters shown first; every ship is in the table.

Checked against LIVE `5.0.205.33738` and PTU `5.0.205.26720`.

## What the game files hold

- Health pools per ship: armour pool, main hull part and every hull part of the vehicle XML (`game-ships.json` `hull`, `hullDefinitions`), stock component health (already in `public/ttk.json` `parts`).
- `SGlobalSalvageRepairBeamParams.materialParams`: `ammoToMaterialFactor` 100, `hullThicknessMeters` 0.009, material RMC (`game-salvage.json` `repairBeam`).
- `SWeaponActionFireSalvageRepairParams` with `salvageRepairMode` Repair, raw records only:
  - Cambio SRT (`grin_salvage_repair_01`): `healthToAmmoRatio` 0.1, `maxHealthRepairRate` 160, range 10 m; canister `maxAmmoCount` 750.
  - Multitool with Cambio-Lite (`grin_multitool_01_default_salvage_repair`): 0.08, 95, 5 m; canister 250.
  - Ship salvage heads carry a Salvage action only, no Repair action.
- Not in the files: any station or pad repair price (server side), and RMC used by a carrier's repair pad.

## Model choice

Health per unit of canister charge = `healthToAmmoRatio` × `ammoToMaterialFactor` (SRT 10, multitool 8), so a full SRT canister restores 7,500 health and a multitool canister 2,000.

Why this reading: applied to the same tools' Salvage action (health scraped ÷ ratio ÷ factor = charge gained) it fills a multitool canister in about 3 minutes. The two other readings (ratio alone, either direction) empty or fill a canister in under a second. Confidence medium; not measured in game.

Open questions, each a column or switch on the page rather than a silent assumption:

- Whether the beam restores the armour pool (switch, off by default).
- Whether repair cost follows part health or damage-map area × `hullThicknessMeters`.
- In-flight component repair does not reach full health and works once per component (developers' engineering guide); the table shows the upper bound.
- One community report of a carrier pad repair (F8C, 13.25 SCU of RMC against 1,100 aUEC at a station) is a different mechanism and is not used.

## Built

- `scripts/build_repair.py` → `public/repair(-ptu).json`, `repair-channels.json`. Reads `public/ttk*.json`, `game-ships`, `game-salvage`, raw tool and canister records, UEX canister prices. Local bake (raw records), like ordnance; refuses mixed builds.
- `src/repair/model.ts` (rows, cost model, filters, URL state), `src/repair/App.tsx`, `tests/repair.test.ts`.

## Later

- Read tool and canister numbers from a dataset once sc-gamedata publishes them (then CI can bake).
- One in-game measurement (health restored per canister on a known hull part) to confirm or replace the model.
- Per-ship detail: hull part list with health, cost per part.
