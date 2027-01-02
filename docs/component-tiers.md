---
title: "Component tier list"
tags: [docs, components, loadout, crafting]
updated: 2027-01-01
---

# Component tier list

`components.html`: every power plant, cooler, shield, quantum drive, radar and gun of one size in tiers S to D by one
stat, as found and crafted at quality 0, 250, 500, 750 and 1000 (the best craft). The part's other stats stand beside
it at the quality ranked by, with the best of the size in green. The address holds the whole view.

- **Tiers** split the different values of the size, best first, in five equal parts. That is this page's choice, not
  the game's, and it ranks one stat, not the whole part. Equal
  parts are listed by lowest EM. Where all values are the same there are no tiers.
- **Crafted values** put every material at the same quality. Two recipe slots on one stat are multiplied (factors) or
  summed (power pips): a reading, the game files do not say how they combine. Recipes change health on every part,
  plus pips, cooling, shield strength, quantum speed and fuel, or gun damage. No recipe changes EM or IR.
- A part that cannot be crafted is ranked as found.
- **Gun damage** adds up all damage types. Burst, sustained and per-shot damage all follow the recipe's damage factor.
- An EM of 0 on a gun is read as a gap in the records: those guns are left out of the EM ranking, and counted below it.
- Crafted radars also get other aim assist distances. The baked data has no base value for them, so they are not shown.
- Left out: parts with no known source (not sold, looted, crafted or fitted to a ship), records with a raw id as name,
  and mining, salvage, tractor and EMP devices. Paints of one gun with the same numbers are one row.

## Where to buy

Opening a part lists the shops that sell it, cheapest first, each linked to the map; **Shop price** is also a stat to
rank by, and **Sold in shops** hides the rest. Ship pages have the same list for buying and renting, and the ship list
can be ordered by price.

- Prices are in no game file. `public/shops.json` holds what players reported to UEX for LIVE, baked by
  `npm run bake:shops` (or `npm run bake:shop-prices`, with a fresh copy) from a UEX snapshot (folder in `UEX_DATA`). CI keeps the baked file. The page names its date.
- A report more than 90 days older than the snapshot is marked old.
- Parts join on the record's uuid, ships on their name without the maker (four aliases in the script). Ground vehicles
  have no ship page, so their prices are not in the file.

Data: `loadout.json`, `ttk.json` (guns), `blueprints.json` (recipes), LIVE and PTU; `shops.json`.
Code: `src/components/`, `src/shared/shops.ts`, `src/ui/ShopList.tsx`.
Test: `tests/components.test.ts`.
