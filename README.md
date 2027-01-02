# StarOrg Lab

Star Citizen tools built on numbers read from the game files, for LIVE and PTU: https://lab.starorg.tools/

| Page | Answers |
|---|---|
| Time to kill (`ttk.html`) | Ship guns and missiles against a ship's shields, armour and hull; up to 8 builds side by side. |
| Fire targets (`fire.html`) | Which components start fires when destroyed, and the cheapest kill order to set a ship burning. |
| Missiles & countermeasures (`ordnance.html`) | Will a missile lock, can a decoy pull it, how many flares / noise per salvo. |
| Loadout (`loadout.html`) | Swap a ship's parts and guns for anything that fits, deal out its power pips by hand or from a preset, and read DPS, shields, cooling, EM, IR and how far off it is noticed; builds shared as `?b=` links and opened in Time to kill ([docs/loadout.md](docs/loadout.md)). |
| Ships (`ship.html`) | A page for every ship: guns, shields, speed, cargo and upkeep, how each figure places among ships of its size, and the closest rivals, with holograms and its paints |
| Ranking (`ranking.html`) | Every ship in one sortable table: stock burst and sustained DPS, shields, hull and effective hit points (model numbers are marked). |
| Components (`components.html`) | Power plants, coolers, shields, quantum drives, radars and guns of one size in tiers S to D by any stat, as found and crafted across the quality range ([docs/component-tiers.md](docs/component-tiers.md)). |
| Repair costs (`repair.html`) | What a field repair takes per ship, fighters first: hull, armour and component health, and the RMC canisters, aUEC and beam time a hand repair tool needs. Health is game data; the RMC figures are a model estimate, marked on the page. |
| RRR calculator (`rrr.html`) | Repair, rearm, refuel: pick a carrier with the vehicle service and a fleet, set hull damage, fuel burned and ordnance spent, and read what the hold has to carry per supply line (RMC, hydrogen and quantum fuel, decoys, noise, ballistic ammo by size, plus an even stock of S1 to S4 missiles you set) and how many whole services it covers. Or type the SCU of each line you put aboard and read how many services that lasts and what runs out first. Model choices are marked on the page. |
| Cargo grids (`cargo.html`) | A ship's cargo grids in 3D, each a bay of 1.25 m cells sized from the game files, with the boxes that go in it: a full load (largest boxes first) or the boxes you type per size from 1 to 32 SCU, what finds no room, up to six ships side by side, a link and a PNG of the view; the auto-load time and fee of a load, the hangar or pad size a ship fits, and the places with a loading dock, docking or a freight elevator. Where the grids stand on the floor and how boxes are placed are the page's choices ([docs/cargo-grids.md](docs/cargo-grids.md)) |
| FPS kit (`kit.html`) | An on-foot armour kit: share of each damage type let through per body zone, temperature range, radiation, storage and mass; kits shared as `?k=` links. Weight tiers, the speed-by-weight steps with the distance to the next one, and crafted quality sliders per item. Time to kill and the belt come later. |
| Missions (`missions.html`) | Every contract in the game files: giver, type, system, lawful or illegal, payout where the files state one, standing needed, reputation earned, items and blueprints awarded, and the contracts it needs or unlocks. Search (also by the blueprints and items a contract awards), chip filters with counts, group by giver / type / system / faction / standing / chain with folds, variants folded into one row, Table, Cards and Ladder (a giver's contracts by standing rank, and its chains) views. Shared as URL links; `?bp=<id>` lists the contracts that award a blueprint. |
| Blueprints (`blueprints.html`) | Every crafting blueprint: recipe (materials, amounts, minimum quality), craft time, the contracts that award it with their odds, other ways to get the item, and an owned list kept in this browser (export / import as JSON). Table, Collection and Plan views with one filter row (mode, search over blueprints and the contracts that award them, category, where from, sort, grouping with folds, more filters); the Plan lists contracts by what you still miss. `?m=<id>` lists what one contract awards. |
| Snares (`snares.html`) | Where to park a quantum snare or dampener so every route into a destination passes through it. Was snare.starorg.tools; details in [docs/snares/overview.md](docs/snares/overview.md). |
| Map (`map.html`) | Stanton, Pyro and Nyx: places by type on a full-window map with a surface view per planet / moon (relief from the game's own height maps: altitude tint, hill shading, contours, high points), an amenity finder (quick picks for refinery, freight elevator, loading dock, clinic; "only matches" hides the rest), a hover card per place (amenities, ores, terminals), mining resources and an ore finder, armistice / monitored zones, trade terminals and item prices (UEX community snapshot). |
| Daylight (`daylight.html`) | Which places are in light right now, how long it lasts and the next sunrise and sunset, per planet and moon; search over all of them ([docs/daylight-and-cz-timers.md](docs/daylight-and-cz-timers.md)) |
| Contested zone timers (`cz.html`) | Executive hangar cycle with its five lights, keycard printer countdowns, Ruin Station vault door; the cycle is read from cztimer.com |
| Hauling route (`hauling.html`) | Hauling contracts read off your screenshots in the browser (tesseract.js; the pictures are never uploaded) or typed in, checked and fixed before they are added, and the order to fly their pickups and drop-offs in for your ship's hold: stops, straight-line distance from the game map, peak load, reward per Gm, a tickable checklist kept in this browser, and the deliveries left out with the reason. Export / import as JSON (the StarOrg portal's cargo optimizer export imports). Details in [docs/hauling-route.md](docs/hauling-route.md). |
| Shops (`shops.html`) | Which shops sell an item and for how much, what each city and station sells, a shopping list with the fewest stops or the lowest price (kept in the browser, shared by link), and the best refinery for an ore. Player-reported prices ([docs/shops.md](docs/shops.md)) |
| Trade routes (`trade.html`) | What to buy where and sell where with no contract: one-way routes and round trips over 2 to 8 places for a ship's hold and your money, each with the profit at the last month's worst, mean and best prices (a terminal's price moves with its stock, so one number misleads), cut to the stock, the demand and the money; kept to where the ship can load (a Hull C: loading docks and 32 SCU boxes only; other ships: a hangar or pad of their size); one commodity's prices at every terminal; filters by commodity, start, destination and system, in the link. Prices are player reports from UEX Corp, baked with their day, renewed from UEX when the player presses a button ([docs/trade-routes.md](docs/trade-routes.md)) |
| Quick wheel (`wheel.html`) | A prize wheel for org events: a list of names and a prize, spin to win, elimination or round robin, a winners log. The pick is made with the browser's secure random numbers before the wheel turns. Names stay in the browser: the address keeps them after a `#`, which is never sent to the web host; they leave only in a link you copy and share. Details in [docs/quick-wheel.md](docs/quick-wheel.md). |

The multicrew turret sim lives on its own site: https://mcsim.starorg.tools/

Record values are game data. The rules that combine them (shield / armour / deflection order, decoy pull, fire
spread) are partly inferred; each page marks what is game data and what is a model choice. How the time to kill is
counted, claim by claim with its evidence: [docs/research/ttk-how-its-counted.md](docs/research/ttk-how-its-counted.md).

## Run

```bash
npm install
npm run dev        # open the printed URL
npm test           # model checks (node, no browser)
npm run build      # static site in dist/
```

### Home page previews

Each home card shows a screenshot of its page (`public/previews/<id>.webp`, 800x500) and a mark (lucide icon on a
chart-colour tile; the StarOrg Tools, StarOrg Codex and RSI+ cards use those apps' own logos from `public/marks/`). Icon, tint,
logo and preview are fields of the page registry, `src/ui/pages.ts`. Refresh the screenshots after a UI change:

```bash
npm run dev                    # or any server; PREVIEW_BASE=http://host:port overrides http://localhost:5199
npm run previews               # all cards; `npm run previews -- map ttk` for some
```

`scripts/capture_previews.mjs` opens each page in Chromium (playwright-core, `CHROMIUM` overrides `/usr/bin/chromium`)
at 1280x800, puts it in a state worth showing (two builds in Time to kill, a kit loaded, a contract and a blueprint
open, refineries ringed on the map), crops below the app bar and encodes WebP with ImageMagick (`magick`). Hullprint,
Turret sim and Bindings are shot from their live sites; a page that does not load keeps its old preview and the
script exits 1.

## Data

`public/{ttk,fire,ordnance}.json` (LIVE) and `*-ptu.json` (PTU), with a `*-channels.json` index each, are baked
from the parsed datasets of [sc-gamedata](https://github.com/voidput/sc-gamedata-extractor) (`game-ships.json`,
`game-weapons.json`, `game-ship-components.json`, `game-fire.json`, …). Every file carries the game build it was
baked from.

```bash
export SC_GAMEDATA=~/git/sc-gamedata   # holds data/ (LIVE) and data-ptu/ (PTU)
npm run bake:fire && npm run bake:ordnance && npm run bake:ttk          # LIVE; order matters (ttk reads fire)
npm run bake:fire:ptu && npm run bake:ordnance:ptu && npm run bake:ttk:ptu
npm run bake:snares && npm run bake:snares:ptu   # public/snares/universe*.json
npm run bake:map && npm run bake:map:ptu         # public/map*.json (+ map-uex.json from the LIVE UEX snapshot)
npm run bake:kit && npm run bake:kit:ptu         # public/kit*.json (game-armor.json + game-weapons.json)
npm run bake:contracts && npm run bake:contracts:ptu   # public/{missions,blueprints}*.json (contracts, broker entries, blueprints, reward pools)
npm run bake:kit-rules && npm run bake:kit-rules:ptu   # public/kit-rules*.json (speed steps, crafting modifiers; raw records, local bake like ordnance)
npm run bake:hauling                             # public/hauling.json (ships' cargo grids, commodity names; bake ttk first)
uv run python scripts/records.py && npm run bake:cargo   # public/cargo.json (cargo grid sizes; raw records, local bake like ordnance; bake ttk first)
npm run bake:trade                               # public/trade.json (UEX commodity prices with the month's range; asks UEX, dev machine only, bake map and cargo first)
npm run bake:shop-prices                         # public/shop-items.json and public/shops.json from a fresh UEX copy (asks UEX, dev machine only, bake map and loadout first)
npm run bake:shops                               # public/shops.json (who sells parts and ships, UEX snapshot files in UEX_DATA; dev machine only, bake map and loadout first)
npm run test:bake                                # baker checks: fixture always; determinism + committed files only with $SC_GAMEDATA
                                                 # (says "real datasets NOT checked" without it; KIT_TEST_REQUIRE_DATA=1 makes that fail)
```

The ordnance baker also reads raw DataCore records (missile controllers, racks). `scripts/records.py` dumps them
from a local install with [StarBreaker](https://github.com/diogotr7/StarBreaker) into `.tmp/records/<channel>/`,
stamped with the game build; the baker refuses records whose build differs from the datasets'.

```bash
uv run python scripts/records.py --channel live   # SC_ROOT (install folder) / SC_DATA_P4K / STARBREAKER_BIN override paths
```

CI (`.github/workflows/data-sync.yml`) re-bakes fire, time-to-kill, loadout, snares, map, FPS kit, missions and blueprints data when a new dump is published to
[sc-gamedata-dumps](https://github.com/voidput/sc-gamedata-dumps) and deploys the site (`pages.yml`).

## Crawlers

`public/robots.txt` (allow all), `public/sitemap.xml` and `public/llms.txt` (a summary for language models:
pages, data files, what is game data and what is a model) are hand-written. Add a page to both the sitemap and
`llms.txt`; `tests/pages.test.ts` fails when either falls behind `src/ui/pages.ts`.

## Code map

- `src/ttkmodel.ts`: time-to-kill model (shields, armour, deflection, fire cycle); page in `src/ttk/`.
- `src/firemodel.ts`: fire kill-order model; page in `src/fire/`.
- `src/cm.ts`: missile lock / decoy model; page in `src/ordnance/`.
- `src/snares/`: snare planner (`lib/` solver and planner, `usePlanner.ts` state, `panels/`); `scripts/snares/build-data.mjs`: its baker.
- `src/map/`: game map (system and surface canvases, mining, trade); `scripts/build_map.py`: its baker; `scripts/build_terrain.py` (`npm run bake:terrain`): the relief height maps in `public/terrain/`, `scripts/build_globe.py` (`npm run bake:globe`): the planet pictures, cloud maps and weather settings in `public/globe/`; both read from the game install.
- `src/kitmodel.ts`: FPS kit model (protection by zone, environment, mass); page in `src/kit/` (kit object and `?k=` codec in `schema.ts`); `scripts/build_kit.py`: its baker.
- `src/contracts/data.ts`: missions and blueprints schema, filters, award odds and the cross-links; pages in `src/missions/` and `src/blueprints/`; `scripts/build_contracts.py`: their baker. Pipeline and files: [docs/missions-and-blueprints.md](docs/missions-and-blueprints.md).
- `src/daylight/`, `src/cz/`: daylight page and contested zone timers; the maths of each is in its `model.ts`.
- `src/hauling/`: hauling route page; contract parser and saved state in `model.ts`, the route in `route.ts` ([docs/hauling-route.md](docs/hauling-route.md)); `scripts/build_hauling.py`: its baker.
- `src/ship/`: ship pages; the joined record, ranks and link state in `model.ts` ([docs/ship-pages.md](docs/ship-pages.md)); pictures and paints from `npm run bake:hulls` and `npm run bake:paints`. `npm run bake:ship-names` after a new `loadout.json` rewrites `public/ship-names.json`, the list RSI+ reads.
- `src/cargo/`: cargo grids page; boxes, placement, floor plan and link state in `model.ts`, the three.js view in `Scene.tsx` ([docs/cargo-grids.md](docs/cargo-grids.md)); `scripts/build_cargo.py`: its baker.
- `src/shops/`: shops page; search, the shopping list's stops and link state in `model.ts` ([docs/shops.md](docs/shops.md)); `scripts/build_shop_items.py`: its baker.
- `src/trade/`: trade routes page; prices, routes, round trips, ship limits and link state in `model.ts`, places and distances in `world.ts` ([docs/trade-routes.md](docs/trade-routes.md)); `scripts/build_trade.py`: its baker.
- `src/wheel/`: quick wheel page; pick, stop rotation, mode rules and link state in `wheel.ts` ([docs/quick-wheel.md](docs/quick-wheel.md)).
- `src/shared/`: channels index, localStorage, number formats, share-link codec (`share.ts`).
- `src/ui/`: shared React shell and primitives (React 19, Tailwind v4, Radix, cmdk); `src/footer.ts`: site footer.
- `scripts/build_{fire,ttk,ordnance}.py`: bakers; `scripts/missile_{controllers,fit}.py`: salvo limits and missile fit.
- `src/home/`: home page (`main.tsx`, card marks in `marks.tsx`); `scripts/capture_previews.mjs`: its card screenshots.
- `tests/`: node checks of the models and page state.

## Licence

Code: MIT, see [LICENSE](LICENSE). Game data and the Made by the Community mark belong to Cloud Imperium Games; this is
an unofficial fan project, not endorsed by or affiliated with Cloud Imperium Games.
