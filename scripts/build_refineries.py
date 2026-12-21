"""Bake public/resources-uex.json: refinery yield bonuses for the Refining tab of resources.html.

None of this is in the game files: the bonus a refinery gives one ore is worked out on the game servers. The numbers
are what players report to UEX Corp (uexcorp.space, API 2.0 `refineries_yields` and `refineries_methods`), each row
with the date it was last confirmed. The page says so next to every number.

Sources, first one that gives rows:
1. --from FILE: a sc-gamedata `uex-refinery` snapshot (`sc-gamedata fetch uex-refinery`) or any file with the same
   `yields` / `methods` rows and `_fetched`.
2. --fetch: a plain anonymous GET of the two public UEX endpoints (no key, generic User-Agent). Only on a dev machine.
3. $SC_GAMEDATA/data/uex-refinery.json (LIVE; UEX reports only the live servers).
With none of them, or when the fetch fails, the file already baked is kept as it is (CI never calls UEX: its dumps
carry no UEX snapshot, exactly like the map's public/map-uex.json).

Joins (reported on stderr, never dropped silently):
- UEX ore name -> a raw resource of public/resources.json (exact display name, else the core word: 'Ice (Raw)' is
  'Raw Ice', 'Construction Material Rubble' is 'Construction Rubble'). Names that match nothing are kept with
  `r: null` and listed in `unmatched`.
- UEX station / city -> a location id of public/map.json (same normalising as build_map.uex_terminals), for links.
Audits (they carry player names) and capacities (a live workload that goes stale in hours) are not baked.

Usage:
  uv run python scripts/build_refineries.py --fetch          # fetch from UEX now
  uv run python scripts/build_refineries.py --from snap.json  # from a saved snapshot
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
OUT = ROOT / "public" / "resources-uex.json"
RESOURCES = ROOT / "public" / "resources.json"
MAP = ROOT / "public" / "map.json"
API = "https://api.uexcorp.space/2.0/"
SOURCE = "UEX Corp API 2.0 (uexcorp.space), player-reported"
SYSTEMS = ("Stanton", "Pyro", "Nyx")
NORM = re.compile(r"[^a-z0-9]")
# a yield bonus outside this is a typo in a report, not a refinery
SANE = 30


def load(p: Path):
    return json.loads(p.read_text())


def fetch(endpoint: str) -> list:
    req = urllib.request.Request(API + endpoint, headers={"User-Agent": "starorg-lab-bake", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 (fixed https URL)
        j = json.loads(r.read().decode())
    # UEX answers HTTP 200 on errors too
    if not isinstance(j, dict) or j.get("status") != "ok" or not isinstance(j.get("data"), list):
        raise ValueError(f"{endpoint}: {str(j)[:120]}")
    return j["data"]


def ore_key(name: str) -> str:
    """'Ice (Raw)', 'Raw Ice' -> 'ice'; 'Construction Material Rubble' -> 'constructionrubble'; 'Hephaestanite (R)'."""
    s = re.sub(r"\([^)]*\)", " ", name.lower())
    s = re.sub(r"\b(raw|ore|material)\b", " ", s)
    return NORM.sub("", s)


def unslug(s: str) -> str:
    return re.sub(r"-+", "-", NORM.sub("-", s.lower())).strip("-")


def station_name(row: dict) -> str:
    """'Refinement Center - Nyx Gateway (Pyro)' in Pyro -> 'Nyx Gateway'; 'Refinement Processing - ARC-L1' -> 'ARC-L1'."""
    t = (row.get("terminal_name") or "").split(" - ", 1)[-1].strip()
    t = re.sub(rf"\s*\({re.escape(row.get('star_system_name') or '')}\)\s*$", "", t) if row.get("star_system_name") else t
    return t or (row.get("space_station_name") or row.get("city_name") or "?")


def map_index() -> dict:
    try:
        locs = load(MAP).get("locations") or []
    except (FileNotFoundError, json.JSONDecodeError):
        return {}
    idx: dict = {}
    for e in locs:
        idx.setdefault((e.get("s"), NORM.sub("", e["n"].lower())), e["id"])
    return idx


def place(row: dict, idx: dict) -> str | None:
    sysn = row.get("star_system_name")
    for f in ("space_station_name", "city_name", "outpost_name", "moon_name", "planet_name"):
        v = row.get(f)
        if not v:
            continue
        v = re.sub(r"\s*\((Stanton|Pyro|Nyx)\)\s*$", "", v)
        for cand in (v, re.sub(r"\s+station$", "", v, flags=re.I)):
            at = idx.get((sysn, NORM.sub("", cand.lower())))
            if at:
                return at
    return None


def day(ts) -> str | None:
    try:
        return datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
    except (TypeError, ValueError, OSError):
        return None


FETCHED = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def fetched_of(snap: dict) -> str | None:
    """The snapshot's `_fetched` time, only as an ISO UTC stamp ("2026-12-21T00:39:11Z"); anything else (missing, a
    number, another format) is reported and baked as null, so the page shows "date not known" instead of breaking."""
    v = snap.get("_fetched")
    if isinstance(v, str) and FETCHED.match(v):
        return v
    print(f"snapshot _fetched {v!r} is not an ISO UTC time (YYYY-MM-DDTHH:MM:SSZ); baked as null", file=sys.stderr)
    return None


def bake(snap: dict) -> dict:
    res = load(RESOURCES)
    raws = [r for r in res.get("resources") or [] if r.get("refined")]
    by_name = {r["name"].lower(): r["id"] for r in raws}
    by_core: dict[str, list[str]] = {}
    for r in raws:
        by_core.setdefault(ore_key(r["name"]), []).append(r["id"])
    idx = map_index()

    stations: list[dict] = []
    st_ix: dict[str, int] = {}
    ores: dict[str, dict] = {}
    bad = 0
    for y in snap.get("yields") or []:
        name, v = (y.get("commodity_name") or "").strip(), y.get("value")
        term = (y.get("terminal_name") or "").strip()
        if not name or not term or not isinstance(v, (int, float)) or abs(v) > SANE or y.get("star_system_name") not in SYSTEMS:
            bad += 1
            continue
        if term not in st_ix:
            st_ix[term] = len(stations)
            n, s = station_name(y), y["star_system_name"]
            stations.append({"k": unslug(f"{n} {s}" if n.lower().endswith("gateway") else n), "n": n, "s": s, "at": place(y, idx), "t": term})
        o = ores.get(name)
        if not o:
            rid = by_name.get(name.lower())
            if not rid:
                c = by_core.get(ore_key(name)) or []
                rid = c[0] if len(c) == 1 else None
            o = ores[name] = {"u": name, "r": rid, "rows": []}
        o["rows"].append([st_ix[term], int(round(v)), day(y.get("date_modified") or y.get("date_added"))])
    # slugs must be unique (a ref in a link)
    seen: dict[str, int] = {}
    for st in stations:
        seen[st["k"]] = seen.get(st["k"], 0) + 1
    for st in stations:
        if seen[st["k"]] > 1:
            st["k"] = unslug(f"{st['n']} {st['s']}")
    for o in ores.values():
        o["rows"].sort(key=lambda r: (-r[1], stations[r[0]]["n"].lower()))
    out_ores = sorted(ores.values(), key=lambda o: o["u"].lower())
    methods = [{"name": m.get("name"), "code": m.get("code"), "y": m.get("rating_yield"), "c": m.get("rating_cost"), "s": m.get("rating_speed")}
               for m in snap.get("methods") or [] if m.get("name")]
    unmatched = [o["u"] for o in out_ores if not o["r"]]
    dates = sorted(r[2] for o in out_ores for r in o["rows"] if r[2])
    return {
        "source": SOURCE, "url": "https://uexcorp.space", "fetched": fetched_of(snap),
        "matched": {"file": RESOURCES.name, "build": res.get("build")},
        "span": [dates[0], dates[-1]] if dates else None,
        "stations": stations, "ores": out_ores, "unmatched": unmatched, "methods": methods,
        "dropped": bad,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--from", dest="src", type=Path, help="a uex-refinery.json snapshot")
    ap.add_argument("--fetch", action="store_true", help="fetch the public UEX endpoints now (dev machine only)")
    args = ap.parse_args()
    keep = f"kept {OUT.relative_to(ROOT)} as baked" if OUT.exists() else f"no {OUT.relative_to(ROOT)} written"
    snap = None
    default = GAMEDATA / "data" / "uex-refinery.json"
    if args.src:
        snap = load(args.src)
    elif args.fetch:
        try:
            snap = {"_source": API, "_fetched": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "yields": fetch("refineries_yields"), "methods": fetch("refineries_methods")}
        except (OSError, ValueError) as e:
            print(f"UEX fetch failed ({e})", file=sys.stderr)
    if not snap and default.exists():
        snap = load(default)
    if not snap:
        print(f"no UEX refinery rows (no --from, {'the fetch failed' if args.fetch else 'no --fetch'}, no {default}); {keep}", file=sys.stderr)
        return
    doc = bake(snap)
    if not doc["ores"]:
        print(f"the snapshot has no yield rows; {keep}", file=sys.stderr)
        return
    if doc["unmatched"]:
        print(f"UEX ores matching no raw resource of {RESOURCES.name} (kept, listed on the page): {', '.join(doc['unmatched'])}", file=sys.stderr)
    unplaced = [s["t"] for s in doc["stations"] if not s["at"]]
    if unplaced:
        print(f"refineries with no map location (no map link): {', '.join(unplaced)}", file=sys.stderr)
    if doc["dropped"]:
        print(f"{doc['dropped']} yield rows dropped (no name, no system, or a bonus beyond ±{SANE} %)", file=sys.stderr)
    for s in doc["stations"]:
        del s["t"]
    OUT.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{OUT.relative_to(ROOT)}: {len(doc['stations'])} refineries, {len(doc['ores'])} ores, "
          f"{sum(len(o['rows']) for o in doc['ores'])} bonuses, {len(doc['unmatched'])} unmatched, "
          f"{OUT.stat().st_size // 1024} KB (UEX {doc['fetched']})")


if __name__ == "__main__":
    main()
