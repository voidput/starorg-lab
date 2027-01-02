---
title: "Loadout: parts, pips and detection"
tags: [loadout, power, signature]
updated: 2027-01-01
---

# Loadout: parts, pips and detection

`loadout.html` shows what a ship's parts add up to. Swap parts, deal out the power pips, and share the result as a link.

## Parts

- Every slot without a padlock has a picker with only the parts that fit, best first. Guns of one mount and missiles of
  one rack change together. Gun mounts, racks and turrets themselves cannot be swapped.
- A slot takes its port's size range and, for guns and missiles, the types and tags the port asks for: Vanguard nose guns
  only go on a Vanguard, and so on. A slot whose limits are in neither source keeps to the stock part's size.
- Parts with no known source (not sold, looted, crafted or fitted to a ship) are not offered. Missiles have no source data.

## Power pips

- From the game files: segments each plant makes, what each part asks for and its minimum, the weapon pool, the engine
  request (the stock flight controller's) and how many shield generators run at once (two). Further generators are
  spares: they get no power and are not counted here, while ship pages and Time to kill still add up all of them.
- Our choice: inside a group every part gets its minimum first and the rest is shared evenly. When a wish exceeds the
  supply, other groups are trimmed to their minimum, then switched off.
- The page opens on the Balanced preset. Time to kill uses the swapped guns, not the pips.

## Signature and detection: estimates

- A part's EM and IR are scaled by the share of its segments it gets, in a straight line. No item in the files has a curve.
- IR comes from coolers only. Other calculators also lower IR with weapon pips; check the number in your cockpit.
- "Noticed" = the strongest of EM, IR and cross section, each times the radar's sensitivity (game data), read as metres.
  That is a rule players measured.
- Firing, boosting and engine heat have no figure in the files. Engine pips change no flight number.

## Data

`npm run bake:ports` reads slot limits and engine segments from the installed game (raw records plus the vehicle XML)
into `scripts/data/loadout-ports.json`; `npm run bake:loadout` merges it. CI has no game files and uses the committed
copy; when that is from an older build the page says so. After a patch: `records.py`, `bake:loadout`, `bake:ports`,
`bake:loadout`.

Code: `src/build/` (`pips.ts`, `resolve.ts`, `stats.ts`), `src/loadout/`, `scripts/build_ports.py`.
Tests: `tests/loadout_pips.test.ts`, `tests/loadout_stats.test.ts`, `tests/build_resolve.test.ts`.
