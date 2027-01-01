---
title: Open in Codex
tags: [codex, map, daylight, links]
updated: 2027-01-01
---

# Open in Codex

Places on a planet or moon carry two buttons: **Open in Codex** hands the place to the StarOrg Codex app, **Copy** copies
the same link to paste on Codex's Navigation page. They are in the map's details panel (places and regions) and on each
row of the Daylight page. Places in orbit or open space have none. A bare spot has them too: see
[A link to any spot](map-surface-sites.md#a-link-to-any-spot).

    starorg-codex://nav/go?v=1&body=Nyx1&loc=-861870,164967,488168&n=Western%20Expanse

| Key | Meaning |
| --- | --- |
| `v` | always 1 |
| `body` | map id of the planet or moon |
| `loc` | x,y,z in whole metres in the body's own turning frame (`loc` in `map.json` / `map-sites.json`) |
| `n` | name, at most 80 characters; optional |
| `ch` | `live` or `ptu`; optional |
| `sel` | Lab place id, for a link back; optional, changes between builds |

Codex refuses any other key and links over 2048 characters. Values are encoded with `encodeURIComponent` (a space is
`%20`, not `+`). It needs Codex 2.1.0 (2026-12-28) or newer with the Navigation plugin on,
which is off until the user switches it on: the pages say so (`CODEX_NEEDS`). A browser cannot tell whether an app took the
link, so the page never says that it opened.

Code: `src/shared/codexLink.ts`, `src/ui/CodexLink.tsx`. Test: `tests/codex_link.test.ts`.
