"""Bake public/hauling.json: the ships with a cargo grid and the commodity names (hauling route page, hauling.html).

Sources, sc-gamedata datasets of one build:
- data/game-ships.json: vehicles[].totals.cargoScu, with the names of public/ttk.json (bake it first).
- data/game-commodities.json: resources[].displayName, the names a hauling contract can ask for.
Places and distances are not baked here: the page reads public/map.json (scripts/build_map.py).

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata).

Usage:
  uv run python scripts/build_hauling.py     # LIVE -> public/hauling.json
"""

from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
OUT = ROOT / "public/hauling.json"


def load(p: Path):
    return json.loads(p.read_text())


def main() -> None:
    ships_ds = load(GAMEDATA / "data/game-ships.json")
    com = load(GAMEDATA / "data/game-commodities.json")
    ttk = load(ROOT / "public/ttk.json")
    build = ships_ds["_build"]
    for name, b in (("public/ttk.json", ttk.get("build")), ("game-commodities.json", com.get("_build"))):
        if b != build:
            raise SystemExit(f"{name} is build {b}, game-ships is {build}: parse and bake them together")
    by_id = {v["recordName"].split(".")[-1]: v for v in ships_ds["vehicles"]}
    ships = []
    for s in ttk["ships"]:
        cargo = ((by_id.get(s["id"]) or {}).get("totals") or {}).get("cargoScu") or 0
        if cargo > 0:
            ships.append({"id": s["id"], "name": s["name"], "cargo": cargo})
    ships.sort(key=lambda r: r["name"])
    names = sorted({(r.get("displayName") or "").strip() for r in com.get("resources") or []} - {""})
    out = {"channel": "live", "build": build, "ships": ships, "commodities": names}
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"{OUT.relative_to(ROOT)}: {len(ships)} ships with a cargo grid, {len(names)} commodities, build {build}")


if __name__ == "__main__":
    main()
