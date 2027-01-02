"""Bake public/shop-items.json: everything UEX players report a shop selling, for the Shops page (shops.html).

The game files hold no shop prices: these are player reports to UEX Corp (uexcorp.space). Dev machine only: CI never
calls UEX and keeps the baked file, like public/shops.json and public/trade.json.

  --fetch   five plain anonymous GETs of public endpoints (no key, generic User-Agent) into .tmp/uex, in the shape
            scripts/build_shops.py reads too, so one fetch refreshes both files (`npm run bake:shop-prices`).
Without it the snapshot in UEX_DATA (default .tmp/uex) is used.

Output: {source, fetched, cats: [[section, type]], shops: [[shop, map id]], places: {map id:
[name, system]}, items: [[key, name, cat, [shop, price, age in days, ...]]], links: {key: page link}}. Items by name,
offers cheapest first, three numbers each. Keys: "i<UEX item id>", "v<UEX vehicle id>" (bought), "r<id>" (rented, per day).

Usage: SC_GAMEDATA=<folder> uv run --no-project python scripts/build_shop_items.py [--fetch]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from build_shops import ALIAS, CATS, norm, records, shop_name

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA", ROOT.parent / "sc-gamedata")) / "data"
UEX = Path(os.environ.get("UEX_DATA", ROOT / ".tmp" / "uex"))
API = "https://api.uexcorp.space/2.0/"
MAX_PRICE = 1_000_000_000
# UEX category id -> section of the page; one not listed here goes to "Other"
SECTIONS = {
    "Armour": (1, 2, 3, 4, 5, 24), "Clothing": (8, 9, 10, 11, 12, 13, 14, 15), "Weapons and tools": (17, 18),
    "Medical": (16,), "Food and drink": (62, 63), "Ship parts": (19, 21, 22, 23, 25, 26, 74, 82, 83, 86),
    "Ship weapons": (32, 33, 34, 35, 70, 90), "Mining and salvage": (28, 29, 30, 31, 64, 65, 67, 109, 110),
}
SECTION_OF = {c: s for s, cs in SECTIONS.items() for c in cs}


def get(endpoint: str) -> list[dict]:
    req = urllib.request.Request(API + endpoint, headers={"User-Agent": "starorg-lab-bake", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:  # noqa: S310 (fixed https URL)
        j = json.loads(r.read().decode())
    # UEX answers HTTP 200 on errors too
    if not isinstance(j, dict) or j.get("status") != "ok" or not isinstance(j.get("data"), list):
        raise SystemExit(f"{endpoint}: {str(j)[:120]}")
    return j["data"]


def fetch() -> None:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    got = {}
    for e in ("items_prices_all", "terminals", "categories", "vehicles_purchases_prices_all", "vehicles_rentals_prices_all"):
        got[e] = get(e)
        time.sleep(1)
    if len(got["items_prices_all"]) < 10_000 or len(got["terminals"]) < 300:
        raise SystemExit("UEX sent far fewer rows than usual: snapshot not written")
    UEX.mkdir(parents=True, exist_ok=True)
    for name, doc in {
        "uex-item-prices": {"prices": got["items_prices_all"]}, "uex-terminals": {"terminals": got["terminals"]},
        "uex-categories": {"categories": got["categories"]},
        "uex-vehicle-prices": {"purchases": got["vehicles_purchases_prices_all"], "rentals": got["vehicles_rentals_prices_all"]},
    }.items():
        (UEX / f"{name}.json").write_text(json.dumps({"_source": API, "_fetched": now, **doc}), encoding="utf-8")


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[<>\x00-\x1f]", " ", s or "")).strip()[:120]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fetch", action="store_true")
    if ap.parse_args().fetch:
        fetch()
    need = [UEX / f"uex-{n}.json" for n in ("item-prices", "vehicle-prices", "terminals", "categories")]
    if missing := [str(p) for p in need if not p.exists()]:
        print(f"no UEX snapshot ({', '.join(missing)}): public/shop-items.json kept as it is")
        return 0
    prices, vehicles, terminals, categories = map(load, need)
    game_map, loadout = load(ROOT / "public/map.json"), load(ROOT / "public/loadout.json")
    fetched = min(x["_fetched"] for x in (prices, vehicles, terminals))
    end = datetime.fromisoformat(fetched).timestamp()
    term = {t["id"]: t for t in terminals["terminals"]}
    at = {t["id"]: t.get("at") for t in game_map["uex"]["terminals"]}
    where = {x["id"]: x for x in game_map["locations"]}
    cat_name = {c["id"]: clean(c["name"]) for c in categories["categories"]}

    shops, shop_ix, places, cats, cat_ix = [], {}, {}, [], {}
    lost = set()

    def shop(tid: int) -> int | None:
        t = term.get(tid)
        if not t or not t.get("is_available_live", 1) or not t.get("is_visible", 1):
            return None
        if tid not in shop_ix:
            loc = where.get(at.get(tid) or "")
            if not loc:  # no place on the map: the page could not say where it is
                lost.add(t["name"])
                return None
            name, _ = shop_name(t)
            places.setdefault(loc["id"], [loc["n"], loc["s"]])
            shop_ix[tid] = len(shops)
            shops.append([clean(name), loc["id"]])
        return shop_ix[tid]

    def cat(section: str, kind: str) -> int:
        k = (section, kind)
        if k not in cat_ix:
            cat_ix[k] = len(cats)
            cats.append([section, kind])
        return cat_ix[k]

    items: dict[str, list] = {}
    uuid_of: dict[str, str] = {}

    def offer(key: str, name: str, c: int, tid: int, price, day) -> None:
        if not isinstance(price, (int, float)) or not 0 < price <= MAX_PRICE or not clean(name):
            return
        s = shop(tid)
        if s is not None:
            age = max(0, round((end - day) / 86400)) if day else -1
            items.setdefault(key, [key, clean(name), c, []])[3].append((round(price), s, age))

    for r in prices["prices"]:
        c = r["id_category"]
        key = f"i{r['id_item']}"
        offer(key, r["item_name"], cat(SECTION_OF.get(c, "Other"), cat_name.get(c, "Other")), r["id_terminal"], r.get("price_buy"), r.get("date_modified"))
        if r.get("item_uuid"):
            uuid_of[key] = r["item_uuid"]
    for rows, pre, field, kind in ((vehicles["purchases"], "v", "price_buy", "For sale"), (vehicles["rentals"], "r", "price_rent", "For rent, per day")):
        for r in rows:
            offer(f"{pre}{r['id_vehicle']}", r["vehicle_name"], cat("Ships and vehicles", kind), r["id_terminal"], r.get(field), r.get("date_modified"))

    # links to the pages that know the thing: ships by name, parts and guns by record
    links: dict[str, str] = {}
    ship_id: dict[str, str] = {}
    for s in loadout["ships"]:
        words = s["name"].split(" ")
        ship_id[norm(s["name"])] = s["id"]
        for k in (1, 2):  # without the maker, one word or two
            if words[k:]:
                ship_id.setdefault(norm(" ".join(words[k:])), s["id"])
    rec = {o["id"]: o["recordName"].split(".")[-1] for o in records(load(GAMEDATA / "game-ship-components.json"))}
    part = {it["id"]: (c, it) for c in CATS for it in loadout["items"][c]}
    for key, it in items.items():
        if key[0] in "vr":
            if sid := ship_id.get(norm(ALIAS.get(it[1], it[1]))):
                links[key] = f"ship.html?ship={sid}"
        elif (p := part.get(rec.get(uuid_of.get(key, ""), ""))):
            links[key] = f"components.html?type={p[0]}&size={p[1].get('size', 1)}"

    out_items = []
    for it in sorted(items.values(), key=lambda x: (x[1].lower(), x[0])):
        it[3].sort(key=lambda o: (o[0], shops[o[1]][0], o[1]))
        out_items.append([it[0], it[1], it[2], [n for p, s, a in it[3] for n in (s, p, a)]])
    doc = {"source": "UEX Corp (uexcorp.space), player-reported", "fetched": fetched, "cats": cats, "shops": shops,
           "places": dict(sorted(places.items())), "items": out_items, "links": dict(sorted(links.items()))}
    out = ROOT / "public/shop-items.json"
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    out.write_text(text + "\n", encoding="utf-8")
    print(f"{out.relative_to(ROOT)}: {len(out_items)} items, {sum(len(i[3]) // 3 for i in out_items)} offers, {len(shops)} shops at "
          f"{len(places)} places, {len(links)} links, {len(text) // 1024} KB, fetched {fetched}")
    if lost:
        print(f"  left out, not on the map: {', '.join(sorted(lost))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
