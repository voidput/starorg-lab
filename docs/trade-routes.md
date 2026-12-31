---
title: "Trade routes: UEX prices with a month's range, routes, round trips, ship limits"
tags: [docs, trade, cargo, uex, data, links]
updated: 2026-12-30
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

**Prices, time & risk** picks which one the whole page counts with: routes, round trips, My ships and
the order of the Prices tab. **Worst is the default**: buy at the month's highest, sell at its lowest, so a profit shown is
the least the month's reports support and a run that loses there is left out. What the best prices would pay stands under
it ("up to"); with another price chosen, the worst to the best. Ranked by profit, also the default, the page shows
the highest profit in the worst case. Settings saved before 2026-12-30, when the mean and Best overall were the
defaults, are moved to these once.

Worst counts on the month's lowest stock too (`stockOf`), not on the last report: small stocks are bought up between
reports. On 2026-12-30 Megumi had 6 SCU of copper where a two-day-old report said 457; the month's lowest was 3. The other
prices load what the last report had. Demand is the last report or the month's mean at every price.

## Data

Prices are not in the game files. `public/trade.json` is baked by `scripts/build_trade.py` from UEX Corp's public API
2.0 (player reports, no key): `commodities_prices_all` for the ids, then `commodities_prices?id_commodity=` once per
commodity (about 130 requests, a pause between them) for the month's lowest / mean / highest. Dev machine only; CI
never calls UEX and keeps the baked file, like `map-uex.json` and `resources-uex.json`.

    npm run bake:trade            # asks UEX
    uv run python scripts/build_trade.py --from saved.json
    uv run python scripts/build_trade.py --law   # the contraband list only, prices kept

Shape: `{source, url, fetched, range, commodities: [name], terminals: [[id, name]], rows}`, a row being
`[commodity, terminal, largest box, day, buy, buy lowest, buy mean, buy highest, stock, stock mean, sell, sell lowest,
sell mean, sell highest, demand, demand mean, stock lowest]`. Stock lowest is the month's, 0 when not known: then the
last report counts. `buy` is what a player pays there, `sell` what a player gets. `range`
is `month`, or `last` when baked from a list without the range.

`illegal` is `{commodity in lower case: [jurisdictions]}`: what a jurisdiction's own record prohibits or controls, from
`game-law.json` of sc-gamedata (`SC_GAMEDATA`). Without that dataset the baker keeps the list already in the file.

Where a terminal is comes from the map: `public/map.json` `uex.terminals` joins the UEX terminal id to a map place.
Ships (hold, grids, bounding box) and pad sizes come from `public/cargo.json`. Bake the map and the cargo file first.

**Get current prices** asks `api.uexcorp.space/2.0/commodities_prices_all` once from the browser, only on the press,
and sends nothing about the player or the page. That list has the last report and a mean only, so `fromUex` keeps the
baked lowest and highest, of price and stock, and widens them by the new report. If UEX does not answer, the baked copy stays in use.

## Routes

`routes` (`src/trade/model.ts`): every buy-here-sell-there pair of one commodity that pays at the chosen price, best
first, at most 150. The load is the hold, cut to the stock on offer, to what the buyer took, and to what the money
buys (the cut is marked). Stock is the month's lowest at the Worst price, else the last report;
demand is the last report, else the month's mean. A demand of 0 means not reported and cuts nothing. A losing pair is shown only when commodity, start and destination are all set. **Least profit** leaves out
routes that pay less at the chosen price, **Least worst profit** those that pay less at the month's worst prices.
Both are per leg: a round trip with one leg under either is left out. They are checked on the whole load, so a
small commodity can still top up a mixed one. Ranking: profit (default), best overall (below), profit per hour, profit
per Gm (a hop under 1 Gm counts as 1 Gm), or profit per aUEC spent.

Distance (`src/trade/world.ts`) is the straight line between the two map places; across systems, to the gateway of
the other system and on from that system's gateway, the jump counting as nothing. Same rule as the hauling page.

Each route is a row: the two places, the load by commodity, profit per hour, profit with the month's worst to best
under it, the round's time, and the best load for the way back (`wayBack`, any commodity) with what both ways loaded
pay an hour. Every leg shows its investment (what the load costs) and its margin (profit ÷ investment, the loading fee taken
off the profit): in the list for the way out and the way back, and for each leg of a round trip. An opened route has
both legs at the month's min, mean and max profit (min = buy at the month's highest, sell at its lowest), and min, mean,
max and last report of every buy and sell price. When the month has one price at both ends the three match and the page
says so. Above the list: the best overall, the most per hour, and the surest (the highest worst-price profit with
no jump, thin price or unreported demand). A cross on a commodity leaves it out of every route (on a phone:
"Never carry" in the opened route).

A row names the reasons for its risk as short marks (`riskMarks`: Pyro, 1 jump, demand ?, thin prices, prices swing, can
lose), with a list of what they mean under the routes. Only low, high and known PvP get a badge, because nearly every
route is in between.

The page is in tabs so that little needs scrolling: Routes, Round trips, Prices (any commodity, first the one filtered
by or the best route's) and About (how it is counted, the source). Routes come in pages sized to the window. There
is no side panel: the ship, hold, money, commodity and places are on a bar at the top, the rest behind **Filters** and
**Prices, time & risk**. Every filter set there shows as a chip on the bar that removes it (on a phone the commodity
and places are among the filters too). On a phone the whole bar folds into one line with the ship, hold, money and the
number of filters, and a route is a short row; the way back and the hold are in the opened route. Round trips are worked out only once their tab was opened.

What a route leaves out or marks:

- **No contraband** (on by default, `legal=0` turns it off): commodities in `illegal` are left out, unless both places
  are in Pyro, whose jurisdictions list none, or the commodity is picked by name.
- **No PvP hotspots** (on by default, `pvp=1` turns it off): `PVP_PLACES` in `model.ts`, now Chawla's Beach and Ashland,
  are avoided unless picked by name. Players' reports, kept by hand: neither the game files nor UEX say how dangerous a
  place is. When shown they are always high risk and score half. Any end in Pyro is never low risk, never the surest
  pick, and scores a fifth lower.
- **Demand not reported**: about two thirds of the buyers in UEX have a price and no figure for what they take. The
  load is not cut there, but the route is marked, never low risk, and scores lower the larger the load is (`takenShare`). `known=1` leaves them out.
- **Sold out**: a seller with no stock in its last report is skipped. UEX has a stock for every seller; 0 comes only with
  its status 1, "Out of Stock (Empty)" (checked 2026-12-30: all 7 such sellers, and no other). A buyer's 0 is different:
  it stands beside "empty" terminals that want cargo, so it means no figure.
- **Whole boxes**: a ship whose grids take one box size carries a multiple of it.

Loads between the same two places are one row, the best of them, with the others folded under it (`foldPairs`); with both
places picked every load is a row. A commodity has the same colour in every row (`tintsOf`; two of one load that share
one: the later by name takes the next free). A load for the way back is named in the list only when the round earns more
an hour with it than flying back empty; the opened route always shows it.

With no ship, money or route said yet (`untold`) the page asks for ship and money, and the list is an example: the runs
best overall, the safe ones first (`sureFirst`), until an order is picked.

Reset, ships taken off the list, and a commodity or place left out can be undone for 20 seconds (`src/ui/Undo.tsx`).

With no route left, the page lists every setting that narrows the list (`NoRoutes`), each with how many routes there would
be without it, and a button that takes it off.

## One route opened

A row, a pick or a leg of a round trip opens the route view (`RouteDetail.tsx`, worked out in `detail.ts`), in the tabs Run, Hold, Ships and Other buyers: first what to buy, where to fly and what the sale brings; then buy, fly,
sell and the way back as a timeline with each commodity's boxes, month range, stock and demand; the money and where the
time goes; what to watch for; up to four other buyers of the load (`others`); the load in the ship's grids
(`stow`, drawn by the cargo page's `Scene`); and the same run in every ship that can load there (`compare`; Wikelo's
editions are left out). A click looks at the run in that ship while the page stays on its own, until "Use this ship"; the
figures listed are those the route opens with (`sameRun`, tested). The Hold tab has its own ship picker, the player's ships first. `stow` breaks boxes that find no room into smaller ones, so the hold can
show smaller boxes than the timing counts. The opened route is in the address (`open`, `at`, `dest`), apart from the
page's own `from` and `to`: a reload keeps it, Back closes it, and the copied link opens it. If it no longer pays, the page says so. A load set by
hand is in it too (`load`, with `lost` and `other` after a plan B or in a round that carries goods past a stop).

Under each commodity in the Buy step a slider (up to the last reported stock) and a number (up to the room in the hold)
set how much is bought, for a terminal that has less or more than reported. `resize` works out cost, profit, fee, time,
the way back, the other buyers and the hold for it; the Ships tab stays with the plan. The amounts are in
the link, not in the saved settings, and go back to the plan when the plan changes (another ship, price or list).

Under the amounts, when the goods on the terminal or the player's own numbers leave room:

- **Safe load / Likely load** (worst case only): the plan counts on the month's lowest stock (safe). The likely stock is
  the last report or the month's mean, the lower of the two (`likelyOf`). In the UEX report history of
  137 sellers (2026-12-30), over the 500 reports of stocks that vary, the next visit found at least the lowest in 84 %
  and at least the likely one in 57 %. Routes are always ranked on the safe one; the likely load says how much money to bring.
- **Plan B** (`planB`): goods to fill the room with for the same buyer, and up to three other places that pay more for
  what is aboard plus what else can be bought here. Goods a place does not take are counted as lost at their price. A
  commodity of the plan is not offered again: the player has just seen how much there is.

## My ships

The tab (`Fleet.tsx`) lists up to 60 ships a player has and the best round of each (`plan.ts`) with the page's money
and filters, best ship first. Each ship uses its own hold (as delivered; a ship with no hold of its own gets its
largest modules; the ship picked on the bar keeps the modules picked), delivered quantum drive, box sizes and pads.
Every leg shows its load, investment, margin, profit and time; a leg opens with that ship picked. One ship's legs are open at a time. The list is kept in
the browser (`lab:trade:fleet:v1`) and is not in the link. The same ships are marked in a route's Ships tab.

**Profit** (the default) and **Per hour** (`bestPlan`) look for the circle of at most 2 to 6 places (default 4, kept in
`lab:trade:circle:v1`) that earns most in one round, or most per hour, at the price of the month chosen: by default the
worst case. More places give more profit in a longer round, so compare rounds of different lengths by the hour. Any leg can be flown empty when that is quicker money, so a run out
with an empty way back and a round trip with every leg loaded are measured alike, and the result is never below the
best single run. No place is passed twice, so no stock is counted twice in a round.

- **Goods carried past a stop** (`carry.ts`, `bestRound`): goods may be sold two or more stops on, in the room the other
  loads leave, when the round then earns at least 1 % more. A round starts and ends with an empty hold. For one circle of
  places the load is a linear programme (hold and money on every flight, stock of every seller, demand of every buyer),
  rounded down to whole SCU or boxes; fees and time are worked out after it. Which circles are looked at is a search
  (the best 24 at each length grow by one place, the best 16 are worked out), so this part is the best found, not proven.
  On the prices of 2026-12-30, up to four places, by profit: RAFT +29 %, Cutlass Black +17 %, Hull B +14 %, Caterpillar
  +7 %, Ironclad Assault nothing. Off with a least profit per leg, or when loads are not mixed.

- With every load sold at the next stop it is exact among the loads the page builds, not a sample: for a rate R, profit - R x seconds is added up round a
  circle, and R is raised to the best circle's own rate until no circle is above 0. The most profit is that search at R = 0. The Round trips tab instead tries
  the best-paying legs only and never flies empty.
- A leg between two places can take the best-paying load or a smaller one that is quicker to load.
- **Buy at** makes the round pass that place and buy there; **Sell at** pass that place and sell there. The start
  (**Where you are now**) picks where the round is entered and is not in its time.
- The money is the same for every leg; profit made on the way is not spent. Risk is shown but does not cut the rate:
  use the filters, or rank by Best overall.
- Flying the same round again and again empties the seller and fills the buyer. How fast either recovers is not in the
  data, so the rate holds for a first round.

**Margin, Best overall** (`shipBest`) rank single runs, flown back empty, as on the Routes tab.

Ships are worked out one after another with the page free in between, about 0.1 s each.

Ships are added by hand or come from **RSI+** (`fleet.ts`), two ways:

- **File**: *Import a file* reads the JSON of RSI+'s My ships, Export fleet (HangarXPLOR's shape; FleetView files work
  too). Only ship names and codes are read, in the browser; pledges, prices and nicknames are ignored.
- **My ships button**: the list every page shares, loaded from RSI+ on a click ([My ships](my-ships.md)).

An empty list is filled at once; a list with ships in it is only changed by *Add new* or *Replace my list*. Names are matched to `cargo.json` with the known differences between the RSI site
and the game (`ALSO`, `loose`); a ship with no cargo grid, or not in the game yet, is listed as left out.

## Avoid, buffer, leg time

- **Stay in one system** (`stay=1`, on the bar): no route, round-trip leg or empty flight goes to another system; any
  system can win. With a system picked it is that one; with **Where you are now** set, that place's system.
- **Avoid a place** (`avoid`, up to 12 place ids): no route buys or sells there, no round trip passes it.
- **Stations only** (`stations=1`): only places where the star map lists a hangar or a loading dock (`Spot.hub`).
  In the baked data that is every station, gateway and city (50 trade places) and no outpost (60).
- **Stock buffer** (`buffer`, percent, default none): that much of the reported stock and demand is not counted on,
  since another player may get there first. A commodity with nothing reported is not cut.
- **Longest flight** (`leg`, minutes): leaves out routes, and round trips with a leg, whose quantum flight one way
  takes longer; a leg with no known time goes too.
- **Different good each leg** (`diff=1`, round trips): no commodity twice in a trip.

## Mixed loads

`mixed` (on by default, `mix=0` turns it off, off with a commodity picked): every route whose commodity does not
fill the hold because its stock or the buyer's demand is short is filled up with the other commodities between the
same two places, best-paying first (profit per SCU at the chosen price), however little they pay as long as they
pay, each cut to its own stock and demand and to the money left, at most six in all. The route becomes a mixed load
with SCU, investment and profits summed and every commodity's SCU listed. A short route that went whole into
another's mixed load is not listed again. Round trips use mixed legs too. Loading time counts every commodity's
boxes.

## Round time, per hour, best overall

A round is one full turn of a route: auto-load, quantum out, unload, quantum back empty, with a stop at each end.

- **Quantum** (`flight`): per hop the drive's spool-up plus `travelTime` of `src/snares/lib/kinematics.ts`
  (accelerate at the mean of the two stage rates, cruise, brake), a cooldown between hops, and the jump time per jump
  point. Same system = one hop; another system = a hop to the gateway, the jump, a hop on (`hops` in `world.ts`).
  A planet in the way that forces an extra hop is not modelled.
- **Drive**: the ship's as delivered (`qd`, `qdn` of `cargo.json`, from game-ships and game-ship-components). With a
  hold typed in and no ship: the drive most ships are delivered with (`drive` of `cargo.json`), named on the page.
- **Loading** (`handling`): the game's auto-loading seconds of `cargo.json` `loading`, base plus a time per box, in
  the largest box that both terminals trade the commodity in and the ship's grids take, at both ends. `unload=0` leaves
  the unloading out. The auto-loading fee (base plus per box, same record) is taken off every profit, and a route that
  no longer pays is dropped. Fuel and landing are not counted.
- **Not in the game files, so editable** ("Prices, time & risk"): seconds at each stop (landing or docking, terminal,
  take-off, atmosphere; default 300) and seconds per jump point (default 240, about what players time a jump at). Links carry them as `stop`, `tunnel`.
- **Per hour** = profit at the chosen price / round seconds x 3600.
- **Best overall** (`scoreOf`), in the order of what counts: profit, then jumps, then distance and stops.
  Score = worst-price profit x (worst-price profit / investment) x trust / (round hours)^0.1. Time is little more
  than a tie-break (ten times the time costs a fifth). A route that loses at the month's worst prices ranks below
  every one that does not; a route whose distance the map cannot give has no time and ranks last, under this and
  under per hour.
- **Trust**: x (1 - jump risk) for every jump to another system (field "Jump risk", default 40 %, link key
  `jump`), x 0.9 for every quantum hop of a flight after its first, x 0.8 for **thin** prices, and `takenShare` when a buyer
  has no demand reported: the share of a load that size that the buyers with a demand would take (88 % of 64 SCU, 47 % of
  1,440 on 2026-12-30; 0.8 when fewer than 30 buyers report one). The jump cut is a
  chosen setting: piracy and how dangerous a system is are not in the data. Thin = one price all month at both ends,
  or a report older than 30 days. UEX's report counts (`*_users_rows`) are 0 on nearly every row, so one report
  cannot be told from a steady price; the page says so.
- **Risk** (`riskOf`): low when the worst prices still pay 75 % of the mean profit, high under 40 % or at a loss,
  medium between; never low with a jump, thin prices or an unreported demand.
- **Where you are now** (`start`, any map place with a position, not a filter): the one flight to the buy place is
  shown under the round's time; its time is added once to the score's time and its jumps take the jump cut. A round trip is
  entered at the place quickest to reach (every place of a loop is a buy place). Unknown position: shown as unknown.
  Each round trip then opens with a "Get there" line: that flight, and when the start sells something the
  first place buys, the best such load (`approach`), which is not in the trip's totals.
- A round trip's time is every leg flown once and loaded, plus a stop at every place.

Check value: Hull C (Kama), 22.88 Gm in one hop comes to about 2.5 min here; the Codex `travel` tool gives 156 s
using stage-one acceleration only.

## Round trips

`loops`: the best loops found over 2 to 8 places (2 = there and back), or over every length at once ("Any length",
`stops=any`), with their own sort (`lsort`, same choices as the routes, profit by default). Up to five places
7 legs are tried from each place, then 5, 4 and 3 for six, seven and eight: eight is the most the search does while
the page stays quick (about 1.6 s for every length), so longer loops are the best found, not proven best. A loop's
return is its profit over the most money tied up at once (the dearest leg). Best overall scores a trip on its whole
worst-price profit x return / its legs: one more good leg lifts it, a weak one does not. The loop tables follow the fields a
moment behind (`useDeferredValue`). At each place the hold is sold and filled again with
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
| `stay` | `1` = never change system, whichever it is |
| `price` | `low` (default, the worst case), `mean`, `high`, `last`. A link made before 2026-12-30 without it meant the mean |
| `sort` | `profit` (default), `score` (best overall), `hour`, `gm`, `margin`. A link made before 2026-12-30 without it meant `score` |
| `mix` | `0` = one commodity a route, no mixed loads |
| `min` | least profit of a route in aUEC |
| `minworst` | least profit at the month's worst prices in aUEC |
| `stop`, `tunnel` | seconds at each stop (default 300) and per jump point (default 240) |
| `avoid` | place ids to keep away from, comma separated |
| `stations` | `1` = only places with a hangar or a loading dock |
| `buffer` | percent of reported stock and demand not counted on |
| `leg` | longest quantum flight of a leg in minutes |
| `diff` | `1` = no commodity twice in a round trip |
| `stops` | places of a round trip, 2 to 8 (default 3), or `any` |
| `lsort` | sort of the round trips, same values as `sort` |
| `jump` | percent off the score per jump to another system (default 40) |
| `start` | where the ship is now, a map place id; not a filter |
| `fit` | `0` = ignore the ship's limits |
| `skip` | commodities left out, comma separated |
| `legal` | `0` = show contraband too |
| `known` | `1` = only buyers with a reported demand |
| `unload` | `0` = do not count the unloading time |
| `pvp` | `1` = show the known PvP spots too |
| `load` | with `open`, `at`, `dest`: the load set by hand, `200.Copper,14.Waste` in SCU |
| `lost`, `other` | with `load`: aUEC of goods aboard that find no buyer; SCU of the hold that carries goods for other places |
| `tab` | `ships`, `trips`, `prices` or `about`; absent = routes. Alone it keeps the saved settings |
| `open` | opens a route: its first commodity's name. Kept while the route is open |
| `at`, `dest` | with `open`: the route's buy and sell place ids. Without them `open` takes the first match in the list, so older links with `from` and `to` still work |

Every key is optional. A link with any of them is a whole view: what it leaves out is the default, the saved view
(`localStorage` `lab:trade:v1`) is not mixed in. StarOrg Codex's MCP answers and gamehail's Open Lab Page build these
links.

Code: `src/trade/` (`model.ts`, `detail.ts`, `plan.ts`, `fleet.ts`, `world.ts`, `App.tsx`, `RouteList.tsx`, `RouteDetail.tsx`, `Fleet.tsx`). Tests: `tests/trade.test.ts`, `tests/trade_plan.test.ts`.
