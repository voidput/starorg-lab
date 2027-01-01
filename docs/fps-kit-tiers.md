---
title: "FPS kit: armour tier list"
tags: [docs, fps, kit, armour, crafting]
updated: 2027-01-01
---

# Armour tier list

A section of `kit.html`: every armour piece of one slot in tiers S to D, as found and crafted at quality 0, 250, 500,
750 and 1000 (the best craft). It can rank by the share of each damage type blocked, cold, heat, radiation
dissipation, storage or mass, at any of those qualities. **Wear** puts the piece in the kit at the quality ranked by.

- **Damage tiers** are fixed shares of a hit blocked: S 60 %, A 40 %, B 30 %, C 20 %, D less. They are the same for
  every slot and quality, so a craft can move a piece a tier. They are this page's choice, not the game's.
- **Other tiers** split the slot's different values, best first, in five equal parts. Storage and mass do not change
  with a craft.
- Crafted values use the page's own rules (M20, M22, M23) and follow its settings. They are readings of the records,
  not checked in game. A piece that cannot be crafted is ranked as found.
- Colours of one piece with the same numbers are one row. Two colours can have different recipes; then they are two rows.
- Left out: armour only NPCs wear (`ai_exclusive`), the mannequin suit and unnamed test records.
- Three light legs (`thp_light_legs_01_01_01`, `_03`, `_12`) have a mitigation factor of 9 at quality 0, falling to 1.1
  at 1000, most likely a slip for 0.9. A factor above 2 is not applied and shows as "?".

Code: `src/kit/tiers.ts`, `src/kit/Tiers.tsx`. Test: `tests/kit_tiers.test.ts`. The choices are kept in
`lab:kit:tiers:v1`.
