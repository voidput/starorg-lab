"""Bake public/shops.json: which shops sell each ship component and gun, and which sell or rent each ship.

The game files hold no shop prices. These are what players report to UEX Corp (uexcorp.space). Dev machine only: CI
never calls UEX and keeps the baked file, like public/trade.json.

Inputs, all in one folder (UEX_DATA, default SC_GAMEDATA/data, written by sc-gamedata's UEX export; the StarOrg Codex
app keeps the same files): uex-item-prices.json, uex-vehicle-prices.json, uex-terminals.json. Also
SC_GAMEDATA/data/game-ship-components.json (record name -> uuid), public/loadout.json and public/map.json.

Output: {source, fetched, shops: [[shop, place, system, map place id]], items: {record id: [[shop index, aUEC,
YYYY-MM-DD of the last report], ...]}, ships: {record id: {buy: [...], rent: [...]}}}, every list cheapest first.

Usage: UEX_DATA=<folder> SC_GAMEDATA=<folder> uv run python scripts/build_shops.py
"""
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA", ROOT.parent / "sc-gamedata")) / "data"
UEX = Path(os.environ.get("UEX_DATA", GAMEDATA))
CATS = ("pp", "cool", "shd", "qd", "rad", "gun")
# UEX name -> the game's, where leaving out the maker is not enough
ALIAS = {"85X": "Origin 85X Limited", "M50": "Origin M50 Interceptor", "Dragonfly Black": "Drake Dragonfly", "600i Explorer": "Origin 600i"}


def load(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def records(o):
    """Every {recordName, id} in the component dataset."""
    if isinstance(o, dict):
        if "recordName" in o and "id" in o:
            yield o
        o = list(o.values())
    if isinstance(o, list):
        for x in o:
            yield from records(x)


def shop_name(t: dict) -> tuple[str, str]:
    """A UEX terminal's shop name without its place, and the place."""
    place = next((t[k] for k in ("city_name", "displayname", "space_station_name", "outpost_name") if t.get(k)), t["name"])
    name = t["name"]
    # "Clothing Shop - ARC-L2": the place stands in its own column
    short = [place, t.get("displayname") or "", place.replace(" ", ""), place.split(" ")[0]]
    for s in short:
        if s and name.lower().endswith(f" - {s}".lower()):
            name = name[: -len(s) - 3]
            break
    # "Platinum Bay - Pyro Gateway (Nyx)": place and system are known
    return re.sub(rf" - {re.escape(place)} \([^)]*\)$", "", name), place


def main() -> int:
    need = [UEX / f"uex-{n}.json" for n in ("item-prices", "vehicle-prices", "terminals")]
    missing = [str(p) for p in need if not p.exists()]
    if missing:
        print(f"no UEX snapshot ({', '.join(missing)}): public/shops.json kept as it is")
        return 0
    items, vehicles, terminals = map(load, need)
    loadout, game_map = load(ROOT / "public/loadout.json"), load(ROOT / "public/map.json")
    term = {t["id"]: t for t in terminals["terminals"]}
    at = {t["id"]: t.get("at") for t in game_map["uex"]["terminals"]}
    shops: list[list] = []
    index: dict[int, int] = {}

    def shop(tid: int) -> int:
        if tid not in index:
            t = term[tid]
            name, place = shop_name(t)
            index[tid] = len(shops)
            shops.append([name, place, t["star_system_name"], at.get(tid)])
        return index[tid]

    def rows(found: list[dict], key: str) -> list[list]:
        out = []
        for r in found:
            t = term.get(r["id_terminal"])
            if not (r.get(key) or 0) > 0 or not t or not t.get("is_available_live", 1):
                continue
            day = datetime.fromtimestamp(r["date_modified"], timezone.utc).strftime("%Y-%m-%d") if r.get("date_modified") else ""
            out.append([shop(r["id_terminal"]), r[key], day])
        return sorted(out, key=lambda x: (x[1], shops[x[0]][1]))

    uuid = {o["recordName"].split(".")[-1]: o["id"] for o in records(load(GAMEDATA / "game-ship-components.json"))}
    by_uuid: dict[str, list[dict]] = {}
    for r in items["prices"]:
        by_uuid.setdefault(r.get("item_uuid") or "", []).append(r)
    sold = {}
    for cat in CATS:
        for it in loadout["items"][cat]:
            if (u := uuid.get(it["id"])) and (x := rows(by_uuid.get(u, []), "price_buy")):
                sold[it["id"]] = x

    names: dict[str, str] = {}
    for s in loadout["ships"]:
        words = s["name"].split(" ")
        names[norm(s["name"])] = s["id"]
        for k in (1, 2):  # without the maker, one word or two
            if words[k:]:
                names.setdefault(norm(" ".join(words[k:])), s["id"])
    ships: dict[str, dict] = {}
    unknown = set()
    for kind, rs, key in (("buy", vehicles["purchases"], "price_buy"), ("rent", vehicles["rentals"], "price_rent")):
        by_ship: dict[str, list[dict]] = {}
        for r in rs:
            sid = names.get(norm(ALIAS.get(r["vehicle_name"], r["vehicle_name"])))
            if sid:
                by_ship.setdefault(sid, []).append(r)
            else:
                unknown.add(r["vehicle_name"])
        for sid, found in by_ship.items():
            if x := rows(found, key):
                ships.setdefault(sid, {})[kind] = x
    doc = {"source": "UEX Corp (uexcorp.space), player-reported", "fetched": min(x["_fetched"] for x in (items, vehicles))[:10],
           "shops": shops, "items": dict(sorted(sold.items())), "ships": dict(sorted(ships.items()))}
    (ROOT / "public/shops.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(shops)} shops, {len(sold)} parts, {len(ships)} ships; no page for: {', '.join(sorted(unknown))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
