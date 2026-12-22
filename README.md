# StarOrg Lab

Star Citizen tools built on numbers read from the game files, for LIVE and PTU: https://lab.starorg.tools/

| Page | Answers |
|---|---|
| Time to kill (`ttk.html`) | Ship guns and missiles against a ship's shields, armour and hull; up to 8 builds side by side. |
| Fire targets (`fire.html`) | Which components start fires when destroyed, and the cheapest kill order to set a ship burning. |
| Missiles & countermeasures (`ordnance.html`) | Will a missile lock, can a decoy pull it, how many flares / noise per salvo. |
| Repair costs (`repair.html`) | What a field repair takes per ship, fighters first: hull, armour and component health, and the RMC canisters, aUEC and beam time a Cambio SRT or multitool needs. Health is game data; the RMC figures are a model estimate, marked as such. |
| RRR calculator (`rrr.html`) | Repair, rearm, refuel: pick a carrier with the vehicle service and a fleet, set hull damage, fuel burned and ordnance spent, and read what the hold has to carry per supply line (RMC, hydrogen and quantum fuel, decoys, noise, missiles by size, ballistic ammo by size), the share of the hold, and how many whole services it covers. Counts, tanks, health and conversion rates are game data; the RMC unit, cargo-grid supply and missile volume are model choices, tagged on the page. |
| FPS kit (`kit.html`) | An on-foot loadout slot by slot: damage let through per body zone, carried mass and speed step, attachments and what they change, shots and seconds to kill through light, medium, heavy or the built kit. |
| Snares (`snares.html`) | Where to park a quantum snare or dampener so every route into a destination passes through it. Was snare.starorg.tools; details in [docs/snares/overview.md](docs/snares/overview.md). |
| Map (`map.html`) | Stanton, Pyro and Nyx: places by type with a surface view per planet / moon (relief from the game's own global height maps: altitude tint, hill shading, contours, high points, ground altitude under the cursor and the highest ground near a selected place), an amenity finder (freight elevator, loading dock, refinery, hangars, shops), mining resources and an ore finder, armistice / monitored zones, trade terminals and item prices (UEX community snapshot). |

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
```

The map's relief (`public/terrain/`: one PNG per planet / moon + `index.json`; a map wider than 512 px also as
`<body>-hi.png`, which the page swaps in after showing the small one) and Nyx I's 1,600 settlements, camps, caves and
regions with their landing pads (`public/terrain/places.json`) are the one bake that reads the game archive itself:
the `*_elev.dds` global height maps, each body's rotation in its system container and the places inside a planet's
own container are in no sc-gamedata dataset. It needs a local install and StarBreaker, prints a per-body check against the altitude of every
surface place, and its output is committed (CI cannot re-bake it; re-run it when a patch reshapes a planet).

```bash
SC_ROOT=<StarCitizen install folder> npm run bake:terrain   # after bake:map, whose places it checks against
```

The repair baker (`npm run bake:repair`, `bake:repair:ptu`, after `bake:ttk`) reads the hand repair tools and their canisters from
sc-gamedata's raw records (`extracted-data`, `extracted-data-ptu`), so it is a local bake too.

The ordnance baker also reads raw DataCore records (missile controllers, racks). `scripts/records.py` dumps them
from a local install with [StarBreaker](https://github.com/diogotr7/StarBreaker) into `.tmp/records/<channel>/`,
stamped with the game build; the baker refuses records whose build differs from the datasets'.

```bash
uv run python scripts/records.py --channel live   # SC_ROOT (install folder) / SC_DATA_P4K / STARBREAKER_BIN override paths
```

CI (`.github/workflows/data-sync.yml`) re-bakes fire, time-to-kill, snares and map data when a new dump is published to
[sc-gamedata-dumps](https://github.com/voidput/sc-gamedata-dumps) and deploys the site (`pages.yml`).

## Code map

- `src/ttkmodel.ts`: time-to-kill model (shields, armour, deflection, fire cycle); page in `src/ttk/`.
- `src/firemodel.ts`: fire kill-order model; page in `src/fire/`.
- `src/cm.ts`: missile lock / decoy model; page in `src/ordnance/`.
- `src/repair/`: repair costs (`model.ts`: cost model, rows, URL state); `scripts/build_repair.py`: its baker.
- `src/rrr/`: RRR calculator (`model.ts`: supply lines, plan against a hold, URL state); `scripts/build_rrr.py`: its baker (`npm run bake:rrr`, `bake:rrr:ptu`; reads sc-gamedata datasets).
- `src/snares/`: snare planner (`lib/` solver and planner, `usePlanner.ts` state, `panels/`); `scripts/snares/build-data.mjs`: its baker.
- `src/map/`: game map (system and surface canvases, mining, trade; `terrain.ts`: surface relief); `scripts/build_map.py`: its baker, `scripts/build_terrain.py`: the relief's.
- `src/ui/`: shared React shell and primitives (React 19, Tailwind v4, Radix, cmdk); `src/footer.ts`: site footer.
- `scripts/build_{fire,ttk,ordnance}.py`: bakers; `scripts/missile_{controllers,fit}.py`: salvo limits and missile fit.
- `tests/`: node checks of the models and page state.

## Licence

Code: MIT, see [LICENSE](LICENSE). Game data and the Made by the Community mark belong to Cloud Imperium Games; this is
an unofficial fan project, not endorsed by or affiliated with Cloud Imperium Games.
