"""Bake public/map.json: the game map page (map.html).

Sources: parsed sc-gamedata datasets only.
- data/game-starmap.json: locations (name, type, parent, system, size, quantum arrival radius, position in the
  system frame or local + turnsWith for places that turn with a planet / moon, rotation, armistice / monitored /
  jammer radii, jurisdiction, amenities, description), systems.
- data/game-bodies.json: planet / moon radius, gravity, atmosphere, rotation, quantum pressure altitude.
- data/game-mining-spawns.json: harvestable providers per body / belt / field (ship, ROC, hand mineables with
  tier, deposit, signature, ores with % range, spawn share, and the ground type a rock spawns on where the
  planet's file names one) and the per-ore ranking (ores[].belts); plants and fungi per body (`harv`).
- data/game-commodities.json: ore display names.
- data/uex-terminals.json: UEX community snapshot (not game files): terminals per location. Only LIVE has one;
  the PTU bake carries the LIVE snapshot and says so.
- data/uex-item-prices.json: UEX item prices per terminal -> public/map-uex.json (shared by both channels,
  loaded by the page only when the item finder is opened).

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata) / data (LIVE) or data-ptu (PTU).

Usage:
  uv run python scripts/build_map.py                  # LIVE -> public/map.json (+ public/map-uex.json)
  uv run python scripts/build_map.py --channel ptu    # PTU  -> public/map-ptu.json
Each run also refreshes public/map-channels.json (channel -> file, build) for the page's LIVE/PTU switch.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
CHANNELS = {
    "live": ("data", "map.json", "LIVE"),
    "ptu": ("data-ptu", "map-ptu.json", "PTU"),
}
INDEX = ROOT / "public/map-channels.json"
UEX_OUT = ROOT / "public/map-uex.json"
PREFIX = "StarMapObject."
SYSTEMS = ("Stanton", "Pyro", "Nyx")
# names the records leave unresolved: never shown unless the place is on the in-game star map
BAD_NAME = {"placeholder", "unresolved", "empty"}
COMM = re.compile(r"_comm\d+$", re.I)
LPOINT = re.compile(r"_L\d$")
LPOCKET = re.compile(r"_L\d_\d+(_Ent[ea]rance)?$")
JP_GATE = re.compile(r"^RR_JP_")


def load(p: Path):
    return json.loads(p.read_text())


def sid(record: str | None) -> str | None:
    return record[len(PREFIX):] if record and record.startswith(PREFIX) else record


def kind_of(x: dict) -> str | None:
    """star map type + record name -> the page's layer kind (None: not a place to show)."""
    t, rid = x["type"], sid(x["recordName"]) or ""
    if t == "Star":
        return "star"
    if t == "Planet":
        return "planet"
    if t == "Moon":
        return "moon"
    if t == "JumpPoint" or rid.startswith("JumpPoint_"):
        return "jump"
    if JP_GATE.match(rid):
        return "gateway"
    if t == "LandingZone":
        return "lz"
    if t.startswith("Manmade"):
        return "comm" if COMM.search(rid) else "station"
    if t.startswith("Asteroid") or t == "LagrangePoint":  # LagrangePoint: its own type since PTU 5.0.204.23110, was Asteroid
        if LPOINT.search(rid):
            return "lagrange"
        if LPOCKET.search(rid):
            return "pocket"
        return "asteroid"
    if t.startswith("Outpost"):
        return "outpost"
    if t in ("PointOfInterest", "Anomaly", "NavPoint", "QuantumTracePoint"):
        return "poi"
    return None


def vec(v: dict | None) -> list[int] | None:
    return [round(v["x"]), round(v["y"]), round(v["z"])] if isinstance(v, dict) else None


def num(v, nd=2):
    if v is None:
        return None
    r = round(float(v), nd)
    return int(r) if r == int(r) else r


def pretty(name: str) -> str:
    """record-ish name with no display string -> readable words (AsteroidCluster_Pyro_RegionD -> Asteroid Cluster Pyro Region D)."""
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", name.replace("_", " "))
    return re.sub(r"\s+", " ", s).strip()


def ore_label(display: str) -> str:
    """'Agricium (Ore)' -> 'Agricium', 'Raw Silicon' -> 'Silicon', 'Hephaestanite (R)' -> 'Hephaestanite'."""
    s = re.sub(r"\s*\((Ore|Raw|R|Pure)\)\s*$", "", display or "")
    s = re.sub(r"^Raw\s+", "", s)
    return s.strip() or display


def locations(sm: dict, bodies: dict) -> tuple[list[dict], list[str], list[str]]:
    by = {x["recordName"]: x for x in sm["locations"]}
    descs: list[str] = []
    dix: dict[str, int] = {}
    amen: list[str] = []
    aix: dict[str, int] = {}
    keep: list[dict] = []
    for x in sm["locations"]:
        k = kind_of(x)
        sysn = x.get("system") or ("" if k != "star" else x["name"])
        if not k or sysn not in SYSTEMS:
            continue
        hidden = bool(x.get("hiddenInStarmap"))
        placed = "position" in x or "local" in x
        disp = x.get("displayName")
        if hidden and (not placed or (not disp and x.get("nameStatus") in BAD_NAME)):
            continue  # not on the in-game map and nowhere to draw it, or no real name
        if k == "pocket" and hidden and not disp:
            continue
        rid = sid(x["recordName"])
        e: dict = {"id": rid, "n": disp or pretty(x["name"]), "k": k, "s": sysn}
        if p := sid(x.get("parent")):
            e["p"] = p
        if pos := vec(x.get("position")):
            e["pos"] = pos
        if "local" in x:
            e["loc"] = vec(x["local"])
            e["tw"] = sid(x["turnsWith"])
        e["r"] = num(x.get("size"), 1)
        q = (x.get("quantum") or {}).get("arrivalRadius")
        if q:
            e["q"] = num(q, 0)
        ob = (x.get("quantum") or {}).get("obstructionRadius")
        if ob and k in ("star", "planet", "moon"):
            e["ob"] = num(ob, 0)
        ad = (x.get("quantum") or {}).get("adoptionRadius")
        if ad:
            e["ad"] = num(ad, 0)
        if hidden:
            e["h"] = 1
        for src, dst in (("armisticeRadius", "arm"), ("monitoredRadius", "mon"), ("jammerRadius", "jam")):
            if x.get(src):
                e[dst] = num(x[src], 0)
        if x.get("jurisdiction"):
            e["jur"] = x["jurisdiction"]
        if x.get("affiliation"):
            e["aff"] = x["affiliation"]
        if x.get("rotationHours"):
            e["rot"] = num(x["rotationHours"], 4)
        if am := x.get("amenities"):
            ids = []
            for a in am:
                if a not in aix:
                    aix[a] = len(amen)
                    amen.append(a)
                if aix[a] not in ids:  # some places list an amenity twice
                    ids.append(aix[a])
            e["am"] = ids
        d = (x.get("description") or "").replace("\\n", "\n").strip()
        if d:
            if d not in dix:
                dix[d] = len(descs)
                descs.append(d)
            e["d"] = dix[d]
        if b := bodies.get(x["recordName"]):
            e["body"] = b
        keep.append(e)
    # parents that were dropped: point the child at the nearest kept ancestor
    kept = {e["id"] for e in keep}
    for e in keep:
        p = e.get("p")
        seen = 0
        while p and p not in kept and seen < 10:
            p = sid(by.get(PREFIX + p, {}).get("parent"))
            seen += 1
        if p and p in kept:
            e["p"] = p
        else:
            e.pop("p", None)
    return keep, descs, amen


def body_info(bd: dict) -> dict[str, dict]:
    """game-bodies -> {starmap record: compact physical data}."""
    out: dict[str, dict] = {}
    for b in bd.get("bodies") or []:
        rec = b.get("starmapRecord")
        if not rec:
            continue
        a = b.get("atmosphere") or {}
        o: dict = {"radius": num(b.get("radius"), 0)}
        if b.get("gravity") is not None:
            o["g"] = num(abs(b["gravity"]), 3)
        if b.get("rotationHours"):
            o["rot"] = num(b["rotationHours"], 4)
        if a.get("height"):
            o["atmo"] = {"h": num(a["height"], 0), "p": num(a.get("pressure"), 3), "T": num(a.get("temperature"), 1)}
            qa = (a.get("model") or {}).get("quantumPressureAltitude")
            if qa is not None:
                o["atmo"]["qAlt"] = num(qa, 0)
        out[rec] = o
    return out


# harvestable keys whose words run together or differ between planet files
PLANT_NAME = {"heartofthewoods": "Heart of the Woods", "heart_of_woods": "Heart of the Woods", "sunsetberry": "Sunset Berry",
              "goldenmedmon": "Golden Medmon", "gatalafungus": "Gatala Fungus"}
PLANT_GROUPS = ("Harvestables", "Havestables", "PlanetResources")  # "Havestables": the Pyro files' own spelling


def plant_name(key: str) -> str | None:
    """harvestable key of a plant / fungus -> display name; None for salvage, scrap and mining entries."""
    k = key.removeprefix("plant_")
    if k != key or key in PLANT_NAME or not re.match(r"(salvage|scrap|mining)", key):
        return PLANT_NAME.get(k) or k.replace("_", " ").title()
    return None


def mining(ms: dict, names: dict[str, str], kept: set[str]) -> dict:
    """game-mining-spawns -> providers (per place, per kind entries) + per-ore rankings."""
    el2ore: dict[str, str] = {}
    ores: dict[str, dict] = {}
    for key, o in ms["ores"].items():
        if not o.get("belts") and not any(s.get("place") for s in o.get("spots") or []):
            continue
        for el in o["elements"]:
            el2ore[el] = key
        disp = next((names[r] for r in o["resources"] if r in names), None) or key.capitalize()
        ores[key] = {"n": ore_label(disp), "full": disp}
    providers: list[dict] = []
    for l in ms["locations"]:
        rows = []
        harv: list[dict] = []
        for en in l["entries"]:
            kd = en.get("kind")
            if kd is None and en.get("group") in PLANT_GROUPS and (pn := plant_name(en.get("harvestable") or "")):
                h = {"n": pn}
                if en.get("ground"):
                    h["g"] = en["ground"]
                if h not in harv:
                    harv.append(h)
                continue
            if kd not in ("ship", "vehicle", "hand"):
                continue
            parts: dict[str, list[float]] = {}
            for o in en.get("ores") or []:
                ok = el2ore.get(o["element"])
                if not ok:
                    continue
                cur = parts.setdefault(ok, [o["minPercent"], o["maxPercent"]])
                cur[0], cur[1] = min(cur[0], o["minPercent"]), max(cur[1], o["maxPercent"])
            row = {"kind": kd, "dep": en.get("deposit") or pretty(en.get("rock") or ""),
                   "ores": [[ok, num(a, 2), num(b, 2)] for ok, (a, b) in parts.items()]}
            if en.get("tier"):
                row["tier"] = en["tier"]
            if en.get("spawnShare") is not None:
                row["share"] = num(en["spawnShare"], 4)
            if en.get("signature"):
                row["sig"] = num(en["signature"], 0)
            if en.get("ground"):
                row["g"] = en["ground"]
            rows.append(row)
        if not rows and not harv:
            continue
        anchor = sid(l.get("starmapRecord")) if l.get("starmapRecord") else None
        if anchor and anchor not in kept:
            anchor = None
        if not anchor and l["key"] == "Stanton2c_Belt":
            anchor = "Stanton2c"  # Yela's belt: drawn on Yela
        if not anchor and BELT_OF.get(l["key"]) in kept:
            anchor = BELT_OF[l["key"]]
        p = {"key": l["key"], "place": l.get("place") or pretty(l["key"]), "src": l.get("placeSource")}
        if l.get("system"):
            p["s"] = l["system"]
        if anchor:
            p["at"] = anchor
        p["rows"] = rows
        if harv:
            p["harv"] = sorted(harv, key=lambda h: h["n"])
        providers.append(p)
    # providers that share a place name (8 × "Lagrange points") get the key's tail: "Lagrange points (B)"
    seen: dict[str, int] = {}
    for p in providers:
        seen[p["place"]] = seen.get(p["place"], 0) + 1
    for p in providers:
        if seen[p["place"]] > 1 and "_" in p["key"]:
            p["place"] = f'{p["place"]} ({p["key"].split("_", 1)[1].replace("_", " ")})'
    # the per-ore ranking (ores[].belts) is the providers' rows summed per place: the page derives it (rankOre).
    # Curated spots the provider list does not hold (Rock Cracker, Nyx) are kept as they are.
    spots: dict[str, list] = {}
    for key, o in ms["ores"].items():
        best: dict[str, float] = {}
        for sp in o.get("spots") or []:
            if key in ores and sp.get("place"):
                best[sp["place"]] = max(best.get(sp["place"], 0), sp.get("slotShare") or 0)
        if best:
            spots[key] = [{"place": pl, "share": num(sh, 4)} for pl, sh in best.items()]
    return {"ores": ores, "providers": providers, "spots": spots}


# asteroid belts the star map has no object for: provider key -> (belt id, system, name, mission marker that
# sits on the ring, if any). The ring radius is that marker's distance from the star (not a number the records
# give for the belt itself); Aaron Halo has no such marker, so it is listed but not drawn.
BELTS = {
    "AaronHalo": ("belt_AaronHalo", "Stanton", "Aaron Halo", None),
    "Nyx_GlaciemRing": ("belt_GlaciemRing", "Nyx", "Glaciem Ring", "GlaciemRing_MissionLocation"),
    "Nyx_KeegerBelt": ("belt_KeegerBelt", "Nyx", "Keeger Belt", "KeegerBelt_MissionLocation"),
}
BELT_OF = {k: v[0] for k, v in BELTS.items()}


def belts(sm: dict) -> list[dict]:
    by = {sid(x["recordName"]): x for x in sm["locations"]}
    out = []
    for bid, sysn, name, marker in BELTS.values():
        e: dict = {"id": bid, "n": name, "k": "belt", "s": sysn, "p": f"{sysn}Star", "r": 0}
        m = by.get(marker) if marker else None
        if m and m.get("position"):
            p = m["position"]
            e["ring"] = round((p["x"] ** 2 + p["y"] ** 2 + p["z"] ** 2) ** 0.5)
            e["ringFrom"] = marker
        out.append(e)
    return out


NORM = re.compile(r"[^a-z0-9]")


def uex_terminals(path: Path, locs: list[dict]) -> dict | None:
    if not path.exists():
        return None
    u = load(path)
    idx: dict[tuple[str, str], list[str]] = {}
    for e in locs:
        idx.setdefault((e["s"], NORM.sub("", e["n"].lower())), []).append(e["id"])
    terms = []
    unplaced = 0
    for t in u.get("terminals") or []:
        sysn = t.get("star_system_name")
        at = None
        for f in ("space_station_name", "outpost_name", "city_name", "displayname", "moon_name", "planet_name"):
            v = t.get(f)
            if not v:
                continue
            v = re.sub(r"\s*\((Stanton|Pyro|Nyx)\)\s*$", "", v)
            # UEX's "Checkmate Station" is the game's "Checkmate"
            ids = idx.get((sysn, NORM.sub("", v.lower()))) or idx.get((sysn, NORM.sub("", re.sub(r" Station$", "", v).lower())))
            if ids:
                at = ids[0]
                break
        if not at:
            unplaced += 1
        r = {"id": t["id"], "n": t.get("displayname") or t.get("name"), "t": t.get("type"), "s": sysn}
        if t.get("name") and t.get("name") != r["n"]:
            r["shop"] = t["name"]
        if at:
            r["at"] = at
        if not t.get("is_available_live"):
            r["off"] = 1
        terms.append(r)
    return {"fetched": u.get("_fetched"), "source": u.get("_source"), "terminals": terms, "unplaced": unplaced}


def uex_items(path: Path) -> dict | None:
    """uex-item-prices -> {fetched, items: [[name, [[terminal id, buy, sell?], ...]], ...]} sorted by name."""
    if not path.exists():
        return None
    u = load(path)
    items: dict[str, list] = {}
    for p in u.get("prices") or []:
        if not p.get("price_buy") and not p.get("price_sell"):
            continue
        row = [p["id_terminal"], num(p.get("price_buy") or 0, 0)]
        if p.get("price_sell"):
            row.append(num(p["price_sell"], 0))
        items.setdefault(p["item_name"], []).append(row)
    out = [[n, sorted(rows, key=lambda r: (r[1] or 1e18))] for n, rows in sorted(items.items())]
    return {"fetched": u.get("_fetched"), "source": u.get("_source"), "items": out}


def write_index(channel: str, build: str | None) -> None:
    try:
        rows = {r["id"]: r for r in load(INDEX)}
    except (FileNotFoundError, json.JSONDecodeError, TypeError, KeyError):
        rows = {}
    rows[channel] = {"id": channel, "label": CHANNELS[channel][2], "file": CHANNELS[channel][1], "build": build}
    INDEX.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    data_dir, out_name, label = CHANNELS[args.channel]
    data, out = GAMEDATA / data_dir, ROOT / "public" / out_name
    for need in ("game-starmap.json", "game-bodies.json", "game-mining-spawns.json", "game-commodities.json"):
        if not (data / need).exists():
            raise SystemExit(f"missing {data / need} — extract the {label} channel in sc-gamedata first")
    sm = load(data / "game-starmap.json")
    build = sm.get("_build")
    bd, ms, cm = load(data / "game-bodies.json"), load(data / "game-mining-spawns.json"), load(data / "game-commodities.json")
    for nm, d in (("game-bodies", bd), ("game-mining-spawns", ms), ("game-commodities", cm)):
        if d.get("_build") != build:
            raise SystemExit(f"build mismatch: game-starmap {build} vs {nm} {d.get('_build')}")
    locs, descs, amen = locations(sm, body_info(bd))
    locs += belts(sm)
    names = {r["name"]: r.get("displayName") or r["name"] for r in cm.get("resources") or []}
    mine = mining(ms, names, {e["id"] for e in locs})
    systems = [{"id": s["name"], "gal": [num((s.get("galacticPosition") or {}).get(a), 3) for a in "xyz"]}
               for s in sm.get("systems") or [] if s["name"] in SYSTEMS]
    # UEX: the channel's own snapshot, else LIVE's (PTU has none) flagged as such
    uex_from = data / "uex-terminals.json"
    uex_ch = args.channel
    if not uex_from.exists():
        uex_from, uex_ch = GAMEDATA / CHANNELS["live"][0] / "uex-terminals.json", "live"
    uex = uex_terminals(uex_from, locs)
    if uex:
        uex["channel"] = uex_ch
    else:
        # CI bakes from sc-gamedata-dumps, which carries no UEX snapshot: keep the block already baked.
        prev = out if out.exists() else ROOT / "public" / CHANNELS["live"][1]
        try:
            uex = load(prev).get("uex")
        except (FileNotFoundError, json.JSONDecodeError):
            uex = None
        if uex:
            ids = {e["id"] for e in locs}
            for t in uex["terminals"]:
                if t.get("at") and t["at"] not in ids:
                    del t["at"]
            print(f"no uex-terminals.json for {label}; kept the UEX snapshot from {prev.relative_to(ROOT)}", file=sys.stderr)
    doc = {"channel": args.channel, "build": build, "extracted": sm.get("_extracted"),
           "systems": sorted(systems, key=lambda s: SYSTEMS.index(s["id"])),
           "locations": locs, "descs": descs, "amenities": amen, "mining": mine, "uex": uex}
    out.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{out.relative_to(ROOT)}: {len(locs)} locations, {len(descs)} descriptions, {len(mine['providers'])} mining places, "
          f"{len(mine['ores'])} ores, {len(uex['terminals']) if uex else 0} UEX terminals "
          f"({uex['unplaced'] if uex else 0} unplaced, {uex_ch if uex else '-'}), {out.stat().st_size // 1024} KB ({label} {build})")
    if args.channel == "live":
        items = uex_items(data / "uex-item-prices.json")
        if items:
            UEX_OUT.write_text(json.dumps(items, separators=(",", ":"), ensure_ascii=False))
            print(f"{UEX_OUT.relative_to(ROOT)}: {len(items['items'])} items, {UEX_OUT.stat().st_size // 1024} KB (UEX {items['fetched']})")
    write_index(args.channel, build)


if __name__ == "__main__":
    main()
