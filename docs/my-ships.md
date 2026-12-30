---
title: "My ships: the player's ship list, loaded from RSI+ or a file"
tags: [docs, ships, rsi-plus, privacy]
updated: 2026-12-30
---

# My ships

The "My ships" button in the top bar loads the ships a player has. Every page with the button shares one list
(`src/shared/myShips.ts`, `src/ui/MyShips.tsx`).

| Page | What the list does |
|---|---|
| Ships, Ship ranking, Repair costs | a "my ships" filter |
| Trade routes | the cargo ships go to its My ships tab, which ranks the best round for each |
| Cargo grids, RRR calculator, Loadout | own ships first in the ship pickers |

## Least data

The list holds ship names, nothing else: no counts, prices, pledges or codes. It stays in the browser
(`localStorage`, `lab:myships:v1`). Never put it in an address, a request, a log or a copied link; for the same reason
the "my ships" filter is not part of a page's address. Do not load a file per ship on the list
either, a picture for example: the requests would name the fleet. The filtered ship list takes its pictures from
`public/hull-sheet.webp`, one file with every hull. A ship the player picks on a page is in that page's link, as
before. The trade page keeps its own list of cargo ships beside this one, also in the browser only.

## Messages with RSI+

`window.postMessage` in the page's own window, with `location.origin` as target. This is a contract with RSI+; do not
change it on one side.

- The page asks, inside the click and before any `await`: `{ to: 'rsi-plus', type: 'ships' }`
- RSI+ answers: `{ from: 'rsi-plus', type: 'ships', v: 1, status, ships: ['Arrow', 'Cutlass Black'] }`

| `status` | The page |
|---|---|
| `ok` | replaces the list |
| `partial` | adds to the list: RSI+ had not read the whole hangar |
| `empty` | asks to load the hangar in RSI+ first |
| `error` | asks to reload the page |
| no answer within a second | shows how to switch it on in RSI+, and the file import |

RSI+ stays silent until a real click, so a page cannot tell beforehand whether it is there. It only runs on
https://lab.starorg.tools; to try the button elsewhere, answer the message with a small script in the console.

Answers from another window or origin are ignored, and names are treated as untrusted text. `idOfName` in
`src/shared/rsiNames.ts` turns a name into a record id. It is the matcher the ship pages use for links. RSI+ sends only
names on `public/ship-names.json`, so ground vehicles never arrive.

Tests: `tests/myships.test.ts`.
