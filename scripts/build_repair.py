"""Bake public/repair.json: hull, armour and component health per ship and the hand repair tools' numbers
(Repair costs view, repair.html).

Sources:
- public/ttk(-ptu).json (bake it first): the ship list with size, role, armour pool, main hull part and stock
  component health. Its build must equal the datasets' build.
- data/game-ships.json hullDefinitions: every hull part of the vehicle XML with its health (the TTK file keeps
  only the part whose death destroys the ship).
- data/game-salvage.json repairBeam: ammoToMaterialFactor, hullThicknessMeters, materialResource.
- raw DataCore records (extracted-data / extracted-data-ptu, not in any dataset, so this is a local bake like
  ordnance): the Repair fire action (SWeaponActionFireSalvageRepairParams, salvageRepairMode Repair) of the
  Cambio SRT and the multitool's Cambio-Lite attachment, and their canisters (SAmmoContainerComponentParams).
  The baker refuses raw records whose build differs from the datasets'.
- data/uex-item-prices.json (LIVE snapshot, player-reported, not game files): what a canister costs in a shop.

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata).

Usage:
  uv run python scripts/build_repair.py                  # LIVE -> public/repair.json
  uv run python scripts/build_repair.py --channel ptu    # PTU  -> public/repair-ptu.json
Each run also refreshes public/repair-channels.json (channel -> file, build).
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
# channel -> (datasets dir, raw records dir, ttk file, out file, label)
CHANNELS = {
    "live": ("data", "extracted-data", "ttk.json", "repair.json", "LIVE"),
    "ptu": ("data-ptu", "extracted-data-ptu", "ttk-ptu.json", "repair-ptu.json", "PTU"),
}
INDEX = ROOT / "public/repair-channels.json"
RECORDS = "libs/foundry/records/entities/scitem/weapons"
# id, shown name, tool record, canister record, canister's UEX item name
TOOLS = [
    ("srt", "Cambio SRT", "fps_weapons/grin_salvage_repair_01.json",
     "magazines/grin_tool_resource_salvage_repair_01_filled.json", "Cambio SRT Canister"),
    ("lite", "Multitool + Cambio-Lite SRT", "fps_weapons/grin_multitool_01_default_salvage_repair.json",
     "magazines/grin_multitool_resource_salvage_repair_01_filled.json", "Cambio-Lite SRT Canister"),
]


def load(p: Path):
    return json.loads(p.read_text())


def find(o, ty: str, out: list) -> list:
    """every object of DataCore type `ty` under o"""
    if isinstance(o, dict):
        if o.get("_Type_") == ty:
            out.append(o)
        for v in o.values():
            find(v, ty, out)
    elif isinstance(o, list):
        for v in o:
            find(v, ty, out)
    return out


def tool(raw: Path, rec: str, can: str) -> dict:
    """Repair-mode numbers of one tool and the size of its canister, as the records state them."""
    acts = [a for a in find(load(raw / RECORDS / rec), "SWeaponActionFireSalvageRepairParams", [])
            if a.get("salvageRepairMode") == "Repair"]
    if len(acts) != 1:
        raise SystemExit(f"{rec}: expected one Repair fire action, found {len(acts)}")
    a = acts[0]
    cans = find(load(raw / RECORDS / can), "SAmmoContainerComponentParams", [])
    if len(cans) != 1 or cans[0].get("ammoContainerType") != "Salvage":
        raise SystemExit(f"{can}: expected one Salvage ammo container")
    return {
        "healthToAmmo": a["healthToAmmoRatio"],
        "rate": a["maxHealthRepairRate"],
        "efficiency": a["materialEfficiency"],
        "maxRepair": a["maxRepairRatio"]["x"],
        "range": a["rangeParams"]["maxBeamDistance"],
        "canister": cans[0]["maxAmmoCount"],
    }


def canister_prices(path: Path) -> tuple[dict, str | None]:
    """UEX item name -> {min, median, shops} of the buy prices; (prices, snapshot date)."""
    if not path.exists():
        return {}, None
    u = load(path)
    by: dict[str, list[float]] = {}
    for p in u.get("prices") or []:
        if p.get("price_buy"):
            by.setdefault(p.get("item_name"), []).append(p["price_buy"])
    return ({n: {"min": min(v), "median": statistics.median(v), "shops": len(v)} for n, v in by.items()},
            (u.get("_fetched") or "")[:10] or None)


def bake(channel: str) -> dict:
    ddir, rdir, ttk_file, _, _ = CHANNELS[channel]
    data, raw = GAMEDATA / ddir, GAMEDATA / rdir
    ships_ds, salvage = load(data / "game-ships.json"), load(data / "game-salvage.json")
    build = ships_ds["_build"]
    ttk = load(ROOT / "public" / ttk_file)
    if ttk.get("build") != build:
        raise SystemExit(f"public/{ttk_file} is build {ttk.get('build')}, datasets are {build}: bake ttk first")
    raw_build = load(raw / "_build.json").get("build")
    if raw_build != build:
        raise SystemExit(f"{rdir} is build {raw_build}, datasets are {build}: extract the raw records of this build")

    # UEX has a LIVE snapshot only; PTU shows LIVE's shop prices, flagged by uexChannel
    prices, fetched = canister_prices(data / "uex-item-prices.json")
    uex_ch = channel
    if not prices:
        prices, fetched = canister_prices(GAMEDATA / CHANNELS["live"][0] / "uex-item-prices.json")
        uex_ch = "live"

    tools = []
    for tid, name, rec, can, uex_name in TOOLS:
        t = {"id": tid, "name": name, "canisterName": uex_name, **tool(raw, rec, can)}
        if uex_name in prices:
            t["price"] = prices[uex_name]
        tools.append(t)

    by_id = {v["recordName"].split(".")[-1]: v for v in ships_ds["vehicles"]}
    defs = ships_ds.get("hullDefinitions") or {}
    ships = []
    for s in ttk["ships"]:
        v = by_id.get(s["id"]) or {}
        parts = defs.get((v.get("hull") or {}).get("definition")) or []
        hp = [p["health"] for p in parts if p.get("health")]
        row = {
            "id": s["id"], "name": s["name"], "size": s.get("size"), "role": s.get("role") or "",
            "hull": s.get("hull"), "hullPart": s.get("hullPart"),
            # every hull part of the vehicle XML added up (wings, tail, nose ...), and how many there are
            "hullAll": sum(hp) or None, "hullParts": len(hp),
            "armor": (s.get("armor") or {}).get("hp") or 0,
            # stock components with a health pool (count x health), missiles and bombs left out: they are not repaired
            "comps": [{"type": p["type"], "name": p["name"], "count": p["count"], "hp": p["hp"]}
                      for p in s.get("parts") or [] if p.get("hp") and p.get("slot") not in ("missiles", "bombs")],
        }
        ships.append(row)

    rb = salvage["repairBeam"]
    return {
        "channel": channel, "build": build,
        "rules": {"ammoToMaterial": rb["ammoToMaterialFactor"], "hullThickness": rb["hullThicknessMeters"],
                  "material": rb["materialResource"]},
        "uex": {"fetched": fetched, "channel": uex_ch} if fetched else None,
        "tools": tools, "ships": ships,
    }


def write_index() -> None:
    rows = {}
    for ch, (_, _, _, fn, label) in CHANNELS.items():
        p = ROOT / "public" / fn
        if p.exists():
            rows[ch] = {"id": ch, "label": label, "file": fn, "build": load(p).get("build")}
    INDEX.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    doc = bake(args.channel)
    out = ROOT / "public" / CHANNELS[args.channel][3]
    out.write_text(json.dumps(doc, separators=(",", ":")))
    write_index()
    g = next((s for s in doc["ships"] if s["id"] == "AEGS_Gladius"), None)
    print(f"{out.name}: build {doc['build']}, {len(doc['ships'])} ships, {len(doc['tools'])} tools")
    for t in doc["tools"]:
        print(f"  {t['name']}: {t['healthToAmmo']} health/ammo ratio, {t['rate']} HP/s, canister {t['canister']}, price {t.get('price')}")
    if g:
        print(f"  Gladius: hull {g['hull']} ({g['hullPart']}), all {g['hullParts']} parts {g['hullAll']}, armour {g['armor']}, "
              f"components {sum(c['count'] * c['hp'] for c in g['comps'])}")


if __name__ == "__main__":
    main()
