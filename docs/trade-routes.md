---
title: "Trade routes: UEX prices with a month's range, routes, round trips, ship limits"
tags: [docs, trade, cargo, uex, data, links]
updated: 2026-12-28
---

# Trade routes

`trade.html` answers "what do I buy where and sell where" with no contract: the hold, the money, and the commodity
prices players report. The hauling page (`hauling.html`) is for contracts; this one is for trading on your own account.

## Why three prices

A terminal's price moves with its stock: it pays less as it fills up and asks more as it empties. One number misleads.
A full Hull C (4,608 SCU) of carbon from Everus Harbor (269 aUEC) to Terra Gateway paid 325,000 aUEC in game on
2026-12-28, while the last report said 430 aUEC per SCU, which would be 741,888. The month's range there was 330 to
430, mean 409: the run was sold close to the lowest price. So every price is kept as **last report, lowest, mean,
highest** (of the last month), and every route shows its profit three ways:

| Price of the month | Buying | Selling |
| --- | --- | --- |
| Worst | the highest price | the lowest price |
| Mean | the mean | the mean |
| Best | the lowest price | the highest price |
| Last report | the last report | the last report |

The rail picks which one ranks the routes (mean by default); worst and best are always shown beside it.

## Data

Prices are not in the game files. `public/trade.json` is baked by `scripts/build_trade.py` from UEX Corp's public API
2.0 (player reports, no key): `commodities_prices_all` for the ids, then `commodities_prices?id_commodity=` once per
commodity (about 130 requests, a pause between them) for the month's lowest / mean / highest. Dev machine only; CI
never calls UEX and keeps the baked file, like `map-uex.json` and `resources-uex.json`.

    npm run bake:trade            # asks UEX
    uv run python scripts/build_trade.py --from saved.json

Shape: `{source, url, fetched, range, commodities: [name], terminals: [[id, name]], rows}`, a row being
`[commodity, terminal, largest box, day, buy, buy lowest, buy mean, buy highest, stock, stock mean, sell, sell lowest,
sell mean, sell highest, demand, demand mean]`. `buy` is what a player pays there, `sell` what a player gets. `range`
is `month`, or `last` when baked from a list without the range.

Where a terminal is comes from the map: `public/map.json` `uex.terminals` joins the UEX terminal id to a map place.
Ships (hold, grids, bounding box) and pad sizes come from `public/cargo.json`. Bake the map and the cargo file first.

**Get current prices** asks `api.uexcorp.space/2.0/commodities_prices_all` once from the browser, only on the press,
and sends nothing about the player or the page. That list has the last report and a mean only, so `fromUex` keeps the
baked lowest and highest and widens them by the new report. If UEX does not answer, the baked copy stays in use.

## Routes

`routes` (`src/trade/model.ts`): every buy-here-sell-there pair of one commodity that pays at the chosen price, best
first, at most 150. The load is the hold, cut to the stock on offer, to what the buyer took, and to what the money
buys (the cut is marked). Stock and demand are the last report, else the month's mean; 0 means not reported and cuts
nothing. A losing pair is shown only when commodity, start and destination are all set. Ranking: profit, profit per
Gm (a hop under 1 Gm counts as 1 Gm), or profit per aUEC spent.

Distance (`src/trade/world.ts`) is the straight line between the two map places; across systems, to the gateway of
the other system and on from that system's gateway, the jump counting as nothing. Same rule as the hauling page.

The table gives, per route: SCU carried, **investment** (what the load costs to buy at the chosen price), profit at
the month's worst, mean and best prices as three columns (plus the last report when that is the price chosen), and
the return (profit per aUEC invested).

## Round trips

`loops`: the best loops over 2 to 5 places (2 = there and back). At each place the hold is sold and filled again with
what pays best to the next place; the last leg ends where the first began; every leg carries cargo; no place is passed
twice. A leg is the best pair between its two places under the same hold, money, price and ship limits. Limits of the
search, said on the page: the money is the same for every leg (profit made on the way is not spent), and from each
place only its 7 best legs are tried, so a better loop through a weak leg can be missed. A start is where the loop
begins; a destination is a place it must pass. One loop is listed once, whichever place it is entered at.

## What the ship can use

With a ship picked, **Only where the ship can load** (on by default, `fit=0` in the link turns it off) leaves out
places and boxes the ship cannot use (`unfit`):

- A ship whose every grid takes one box size (today the Hull C, 32 SCU): only places whose star map record lists a
  **loading dock**, and only terminals that trade the commodity in boxes of that size. This is a model rule drawn
  from the grid records, not a flag read from the files.
- Any other ship: the smallest landing pad size that holds its bounding box (`padOf`, cargo page) against the largest
  hangar or pad the star map lists at the place. A place that lists no hangar or pad is let through.
- A terminal the map does not place is left out.

**Modules.** A ship with a module bay (the Galaxy, the Retaliator) lists the modules that add cargo under the ship
field (`mods` of `cargo.json`, see [cargo-grids.md](cargo-grids.md)). Ticking one sets the hold to the ship's own
grids plus the module's (Galaxy 64 SCU, 792 with the cargo module) and the limits above are worked out for the ship
with the module in. One module a bay. `mod` in the link holds them.

## Link

    trade.html?ship=MISC_Hull_C&scu=4608&c=Carbon&from=RR_HUR_LEO&to=RR_JP_StantonTerra

| Key | Meaning |
| --- | --- |
| `ship` | ship id (`cargo.json`); sets the limits above. Send `scu` with it |
| `mod` | with `ship`: the modules in it, as places in the ship's `mods` list of `cargo.json` (`0`, or `0.1` for two bays). Send the matching `scu` |
| `scu` | hold in SCU |
| `budget` | aUEC to spend, absent = no limit |
| `c` | commodity name as UEX spells it |
| `from`, `to` | map place ids (`map.json` locations) |
| `sys` | both ends inside `Stanton`, `Pyro` or `Nyx` |
| `price` | `low`, `mean` (default), `high`, `last` |
| `sort` | `profit` (default), `gm`, `margin` |
| `stops` | places of a round trip, 2 to 5 (default 3) |
| `fit` | `0` = ignore the ship's limits |

Every key is optional. A link with any of them is a whole view: what it leaves out is the default, the saved view
(`localStorage` `lab:trade:v1`) is not mixed in. StarOrg Codex's MCP answers and gamehail's Open Lab Page build these
links.

Code: `src/trade/` (`model.ts`, `world.ts`, `App.tsx`). Tests: `tests/trade.test.ts`.
