"""Bake public/resources*.json: the Mining and resources page (resources.html).

The rules are the StarOrg Codex app's Commodities screen (its Mining and Commodities tabs), ported from
starorg-codex crates/starorg-gamedata/src/query/{mining,quality,commodities}.rs so both show the same numbers.

Sources: parsed sc-gamedata datasets only (no raw records), so CI can bake from a published dump.
- data/game-commodities.json: every resource (name, group, density, refined form, quality curve with its place
  overrides and shown steps, volatility), the cargo items that hold one, the cargo damage settings.
- data/game-mining-spawns.json: which body or belt spawns which rock, what the rock holds (oreSpawns, rocks), and the
  hand-placed spots of an ore (ores[].spots).
- data/game-mining.json: rock physics per ore (MineableElement: resistance, instability, optimal window).
- data/game-refining.json: the refining methods and their yield / cost / speed ratings.
- the rock calculator's mining gear ("gear": ship heads, modules, gadgets, ships with head seats), from
  game-weapons, game-strings-english, game-item-tags, game-ships, game-mining and game-blueprints: see
  scripts/mining_gear.py. Left out (null) when one of them is missing.
- data/game-bodies.json and scripts/data/mining-areas*.json (scripts/build_mining_areas.py, from raw records): what
  spawns where on each planet ("planets"): see scripts/mining_planets.py.

What is worked out here (each one an estimate the page marks as such):
- share of rolls at 700 or more: integer rolls on a normal curve cut to the curve's range;
- the curve a place rolls: an override naming the place's body or key, else one naming its star system, else the
  base curve; "unknown" when the place's system is not known and a system override exists;
- difficulty: points from resistance, instability and window thinness (see difficulty()).

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata) / data (LIVE) or data-ptu (PTU).

Usage:
  uv run python scripts/build_resources.py                  # LIVE -> public/resources.json
  uv run python scripts/build_resources.py --channel ptu    # PTU  -> public/resources-ptu.json
Each run also refreshes public/resources-channels.json.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
from pathlib import Path

from mining_gear import bake_gear
from mining_planets import PLANT_NAMES, PLANTS, build_planets

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
CHANNELS = {
    "live": ("data", "LIVE", ""),
    "ptu": ("data-ptu", "PTU", "-ptu"),
}
PAGE = "resources"
REQUIRED = ("game-commodities", "game-mining-spawns")
OPTIONAL = ("game-mining", "game-refining", "game-weapons", "game-strings-english", "game-item-tags", "game-ships", "game-blueprints", "game-bodies")
MAX_BYTES = 2 * 1024 * 1024
HIGH_QUALITY = 700

ORE_PREFIXES = ("minableelement_groundvehicle_", "minableelement_fps_", "minableelement_", "mineablerock_groundvehicle_",
                "mineablerock_fps_", "harvestable_mineral_1h_")
ORE_ALIASES = {"aluminium": "aluminum", "sileron": "stileron"}
# spawn data "systems" that are groups of places, and the star system they are in when that is known
GROUP_SYSTEMS = {"aaronhalo": "Stanton", "lagrange": None, "asteroidcluster": None, "resourcerush": None,
                 "shipgraveyard": None, "spacederelict": None}
KIND_RANK = {"ship": 0, "vehicle": 1, "hand": 2}
RAW_TOKEN = re.compile(r"~\w*[(\[]")


def load(p: Path):
    return json.loads(p.read_text())


def short(record: str | None) -> str:
    return (record or "").split(".")[-1]


def ore_core(s: str) -> str:
    """'MineableElement.MinableElement_FPS_Sadaryx' -> 'sadaryx'; 'quantainium_raw' -> 'quantainium'."""
    s = short(s).lower()
    for p in ORE_PREFIXES:
        if s.startswith(p):
            s = s[len(p):]
            break
    for x in ("_ore", "_raw"):
        if s.endswith(x):
            s = s[: -len(x)]
            break
    return re.sub(r"[^a-z0-9]", "", s)


def resource_core(name: str) -> str:
    """'Raw_Quantainium', 'Ore_Gold', 'RawOuratite' -> the core ore_core gives mined ores."""
    low = name.lower()
    for p in ("raw_", "ore_", "raw"):
        if low.startswith(p) and len(low) > len(p):
            return ore_core(low[len(p):])
    return ore_core(low)


def group_label(key: str) -> str:
    """UnrefinedOres -> 'Unrefined Ores', Raw_Minerals -> 'Raw Minerals'."""
    out, prev = "", ""
    for c in key:
        if c == "_":
            if out and not out.endswith(" "):
                out += " "
        else:
            if c.isupper() and prev.islower():
                out += " "
            out += c
        prev = c
    return out.strip()


def skipped(ore: str) -> bool:
    o = ore.lower()
    return "template" in o or o.startswith("testelement")


def phi(x: float, mean: float, sd: float) -> float:
    return 0.5 * (1 + math.erf((x - mean) / (sd * math.sqrt(2))))


def share_at_least(r: dict | None, at: float) -> float | None:
    """Estimated share (0..1) of rolls at or above `at`: integer rolls on a normal curve cut to min..max."""
    if not r:
        return None
    lo, hi = r.get("min") if r.get("min") is not None else 0, r.get("max") if r.get("max") is not None else 1000
    if at > hi:
        return 0.0
    if at <= lo:
        return 1.0
    m, sd = r.get("mean"), r.get("stddev")
    if m is None or sd is None or sd <= 0:
        return None
    top = phi(hi + 0.5, m, sd)
    total = top - phi(lo - 0.5, m, sd)
    return min(1.0, max(0.0, (top - phi(at - 0.5, m, sd)) / total)) if total > 0 else None


def steps_of(bands: list, r: dict) -> list:
    """Shown values a roll in min..max reaches, lowest first, as [shown, share | None, start, end]."""
    lo, hi = r.get("min") if r.get("min") is not None else 0, r.get("max") if r.get("max") is not None else 1000
    m, sd = r.get("mean"), r.get("stddev")
    known = m is not None and sd is not None and sd > 0

    def mass(a: float, b: float) -> float | None:
        return phi(b + 0.5, m, sd) - phi(a - 0.5, m, sd) if known else None

    total = mass(lo, hi)
    out = []
    for b in sorted(bands or [], key=lambda b: b.get("start", 0)):
        start, end, shown = b.get("start"), b.get("end"), b.get("value")
        if start is None or end is None or shown is None:
            continue
        a, z = max(start, lo), min(end, hi)
        if a > z:
            continue
        out.append([shown, round(mass(a, z) / total, 6) if total and total > 0 else None, start, end])
    return out


def curve(r: dict, bands: list, loc: str | None) -> dict:
    high = share_at_least(r, HIGH_QUALITY)
    return {"loc": loc, "min": r.get("min"), "max": r.get("max"), "mean": r.get("mean"), "sd": r.get("stddev"),
            "high": None if high is None else round(high, 6), "steps": steps_of(bands, r), "places": 0}


def real_system(system: str | None) -> str | None:
    s = (system or "").strip()
    if not s:
        return None
    if s.lower() in GROUP_SYSTEMS:
        return GROUP_SYSTEMS[s.lower()]
    m = re.match(r"^([A-Za-z]+)\d", s)
    return m.group(1) if m else s


def override_match(location: str, system: str | None, body: str | None, key: str) -> int | None:
    """2: the override names the row's body or provider key; 1: '<name> System' is the row's system; None: no."""
    loc = location.strip()
    if (body and body.strip().lower() == loc.lower()) or key.lower() == loc.lower():
        return 2
    low = loc.lower()
    if not low.endswith(" system"):
        return None
    return 1 if system and system.strip().lower() == low[: -len(" system")].strip() else None


def points(v: float, easy: float, hard: float) -> int:
    return 0 if v < easy else 1 if v < hard else 2


def difficulty(e: dict | None) -> dict | None:
    """How hard an ore is to break (an estimate). Each known input scores 0-2: resistance (< 0.2 is 0, < 0.6 is 1),
    instability (< 100, < 500), window thinness (< 0.6, < 1.5). The grade is the share of the points the known inputs
    can reach: under 25 % easy, under 60 % medium, else hard. None without resistance and instability."""
    if not e or (e.get("resistance") is None and e.get("instability") is None):
        return None
    got = of = 0
    missing = []
    for name, key, easy, hard in (("resistance", "resistance", 0.2, 0.6), ("instability", "instability", 100, 500),
                                  ("window thinness", "optimalWindowThinness", 0.6, 1.5)):
        v = e.get(key)
        if v is None:
            missing.append(name)
        else:
            got += points(v, easy, hard)
            of += 2
    ratio = got / of
    out = {"g": "easy" if ratio < 0.25 else "medium" if ratio < 0.6 else "hard", "p": got, "of": of}
    if missing:
        out["missing"] = missing
    return out


def walk_strings(v, path=""):
    if isinstance(v, str):
        yield path, v
    elif isinstance(v, dict):
        for k, x in v.items():
            yield from walk_strings(x, f"{path}.{k}")
    elif isinstance(v, list):
        for i, x in enumerate(v):
            yield from walk_strings(x, f"{path}[{i}]")


def write_index(channel: str, build: str | None) -> None:
    path = ROOT / "public" / f"{PAGE}-channels.json"
    try:
        rows = {r["id"]: r for r in load(path)}
    except (FileNotFoundError, json.JSONDecodeError, TypeError, KeyError):
        rows = {}
    _, label, suffix = CHANNELS[channel]
    rows[channel] = {"id": channel, "label": label, "file": f"{PAGE}{suffix}.json", "build": build}
    path.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def bake(data: Path, channel: str, prev: dict | None = None) -> dict:
    docs = {n: load(data / f"{n}.json") for n in REQUIRED}
    for n in OPTIONAL:
        if (data / f"{n}.json").exists():
            docs[n] = load(data / f"{n}.json")
    build = docs["game-commodities"].get("_build")
    for n, d in docs.items():
        if d.get("_build") != build:
            raise SystemExit(f"build mismatch: game-commodities {build} vs {n} {d.get('_build')}")
    cdoc, sdoc = docs["game-commodities"], docs["game-mining-spawns"]
    resources = cdoc.get("resources") or []
    by_name = {r["name"].lower(): r for r in resources}
    display = lambda r: (r.get("displayName") or "").strip() or r["name"]  # noqa: E731
    ref = lambda r: {"id": r["name"], "name": display(r)}  # noqa: E731

    physics = "game-mining" in docs
    elements = {short(e.get("recordName")).lower(): e for e in (docs.get("game-mining", {}).get("mineableElements") or [])}
    rocks = {r["rock"].lower(): r for r in (sdoc.get("rocks") or [])}
    spawns = sdoc.get("oreSpawns") or []
    ore_groups = sdoc.get("ores") or {}
    body_of_key = {}
    for s in spawns:
        if s.get("body"):
            body_of_key.setdefault(s["location"].lower(), s["body"])

    def resource_for(ore: str) -> dict | None:
        e = elements.get(ore.lower())
        if e and e.get("name") and e["name"].lower() in by_name:
            return by_name[e["name"].lower()]
        core = ORE_ALIASES.get(ore_core(ore), ore_core(ore))
        cands = [r for r in resources if resource_core(r["name"]) == core and (r.get("quality") or r.get("refinesTo"))]
        return min(cands, key=lambda r: 0 if r.get("quality") else 1) if cands else None

    def ore_name(ore: str) -> str:
        r = resource_for(ore)
        return display(r) if r else ore_core(ore).capitalize()

    def place_label(body: str | None, key: str) -> str:
        if body and body.strip():
            return body
        if "_" in key:
            prefix, rest = key.split("_", 1)
            b = body_of_key.get(prefix.lower())
            if b:
                return f"{b} {group_label(rest)}"
        return group_label(key) or key

    def ore_parts(rock: str, ore: str) -> int:
        r = rocks.get(rock.lower())
        return max(1, sum(1 for o in (r or {}).get("ores", []) if o["element"].lower() == ore.lower()))

    ores: list[str] = []
    for o in [s["ore"] for s in spawns] + [o["element"] for r in rocks.values() for o in r.get("ores", [])]:
        if not skipped(o) and o.lower() not in (x.lower() for x in ores):
            ores.append(o)
    ores.sort()
    groups: dict[str, tuple[dict | None, list[str]]] = {}
    for ore in ores:
        r = resource_for(ore)
        groups.setdefault(r["name"] if r else f"ore:{ore}", (r, []))[1].append(ore)

    minerals = []
    for mid, (res, mores) in groups.items():
        q = (res or {}).get("quality") or {}
        base = q.get("distribution")
        bands = q.get("bands") or []
        overrides = q.get("locationOverrides") or []
        curves = [curve(base, bands, None)] if base else []
        curve_ix = {}
        for o in overrides:
            curve_ix[o["location"]] = len(curves)
            curves.append(curve(o, bands, o["location"]))
        lower = {o.lower() for o in mores}
        phys, phys_ix = [], {}
        for o in mores:
            e = elements.get(o.lower())
            if e:
                phys_ix[o.lower()] = len(phys)
                phys.append({"ore": o, "res": e.get("resistance"), "inst": e.get("instability"), "mid": e.get("optimalWindowMidpoint"),
                             "rand": e.get("optimalWindowRandomness"), "thin": e.get("optimalWindowThinness"),
                             "boom": e.get("explosionMultiplier"), "d": difficulty(e)})

        places: list[dict] = []
        seen: dict[tuple, dict] = {}
        for s in spawns:
            if s["ore"].lower() not in lower:
                continue
            key = (s["ore"], s["location"], s["rock"])
            p = seen.get(key)
            qs = s.get("qualityScale")
            if p:
                if s.get("spawnShare") is not None:
                    p["share"] = (p["share"] or 0) + s["spawnShare"]
                for k, f, src in (("min", min, "minPercent"), ("max", max, "maxPercent")):
                    if s.get(src) is not None:
                        p[k] = s[src] if p[k] is None else f(p[k], s[src])
                if qs is not None and qs not in p["qs"]:
                    p["qs"].append(qs)
                continue
            system = real_system(s.get("system"))
            ranked = [(rank, o) for o in overrides
                      if (rank := override_match(o["location"], system, s.get("body"), s["location"])) is not None]
            over = max(ranked, key=lambda x: x[0])[1] if ranked else None
            maybe = system is None and any(o["location"].strip().lower().endswith(" system") for o in overrides)
            c = curve_ix[over["location"]] if over else 0 if base else -1
            rock = rocks.get(s["rock"].lower())
            companions: list[str] = []
            for o in (rock or {}).get("ores", []):
                if o["element"].lower() == s["ore"].lower() or skipped(o["element"]):
                    continue
                n = ore_name(o["element"])
                if n not in companions:
                    companions.append(n)
            p = {"ore": s["ore"], "loc": s["location"], "place": place_label(s.get("body"), s["location"]), "sys": system,
                 "rock": s["rock"], "kind": s.get("kind"), "tier": s.get("tier"),
                 "sig": s.get("signature") if s.get("signature") is not None else (rock or {}).get("signature"),
                 "share": s.get("spawnShare"), "min": s.get("minPercent"), "max": s.get("maxPercent"),
                 "qs": [qs] if qs is not None else [], "with": companions, "c": c,
                 "src": "override" if over else "unknown" if maybe else "base", "el": phys_ix.get(s["ore"].lower(), -1)}
            seen[key] = p
            places.append(p)
        for p in places:
            if p["share"] is not None:
                p["share"] = round(p["share"] / ore_parts(p["rock"], p["ore"]), 6)
            if p["c"] >= 0 and p["src"] == "override":
                curves[p["c"]]["places"] += 1
        places.sort(key=lambda p: (KIND_RANK.get(p["kind"], 3), -(p["share"] or 0), p["loc"].lower()))

        spots, spot_keys = [], set()
        for o in mores:
            for s in (ore_groups.get(ore_core(o)) or {}).get("spots") or []:
                k = (s["area"], s["rock"])
                if k in spot_keys:
                    continue
                spot_keys.add(k)
                row = {"area": s["area"], "rock": s["rock"], "share": s.get("slotShare"), "configs": s.get("configs") or []}
                if s.get("place"):
                    row["place"] = s["place"]
                spots.append(row)
        spots.sort(key=lambda s: (-(s["share"] or 0), s["area"]))

        kinds = [k for k in ("hand", "vehicle", "ship")
                 if any(p["kind"] == k for p in places) or any((rocks.get(s["rock"].lower()) or {}).get("kind") == k for s in spots)]
        # an ore with no body, belt or spot says nothing (a test or template element)
        if not places and not spots:
            continue
        refined = None
        if res and res.get("refinesTo"):
            t = by_name.get(res["refinesTo"].lower())
            refined = ref(t) if t else {"id": res["refinesTo"], "name": group_label(res["refinesTo"])}
        minerals.append({
            "id": mid, "name": display(res) if res else ore_core(mores[0]).capitalize(), "res": res["name"] if res else None,
            "refined": refined, "ores": mores, "map": sorted({ore_core(o) for o in mores if ore_core(o) in ore_groups}),
            "kinds": kinds, "tier": q.get("tier"), "curves": curves, "elements": phys, "places": places, "spots": spots,
        })
    minerals.sort(key=lambda m: (m["name"].lower(), m["id"]))

    # ---- resources (the Codex Commodities tab): every tradable resource
    mineral_of = {m["res"].lower(): m["id"] for m in minerals if m["res"]}
    items = cdoc.get("items") or []
    rows = []
    for r in resources:
        if (r.get("group") or "").lower().endswith("placeholder"):
            continue
        q = r.get("quality") or {}
        raw_from = sorted((x for x in resources if (x.get("refinesTo") or "").lower() == r["name"].lower()), key=lambda x: display(x).lower())
        refined = None
        if r.get("refinesTo"):
            t = by_name.get(r["refinesTo"].lower())
            refined = ref(t) if t else {"id": r["refinesTo"], "name": group_label(r["refinesTo"])}
        cargo = sorted(({"name": i.get("displayName") or i["name"], "cls": i["name"], "kind": i.get("type"), "scu": i.get("capacityScu")}
                        for i in items if (i.get("resource") or "").lower() == r["name"].lower()), key=lambda c: c["name"].lower())
        vol = r.get("volatility") or {}
        row = {"id": r["name"], "name": display(r), "group": group_label(r.get("group") or "") or "Other",
               "sub": " > ".join(group_label(g) for g in r.get("subgroups") or []) or None,
               "desc": (r.get("description") or "").strip() or None,
               "density": None if r.get("densityIsDefault") or r.get("densityGramsPerCc") == 1 else r.get("densityGramsPerCc"),
               "refined": refined, "rawFrom": [ref(x) for x in raw_from],
               "curves": ([curve(q["distribution"], q.get("bands") or [], None)] if q.get("distribution") else [])
               + [curve(o, q.get("bands") or [], o["location"]) for o in q.get("locationOverrides") or []],
               "tier": q.get("tier"), "vol": vol.get("volatility"), "decay": vol.get("healthDecayPerSecond"), "cargo": cargo,
               "bps": (r.get("usedByBlueprints") or {}).get("count") or 0,
               # the mineral that is this resource, else (a refined form) the first raw source that is mined
               "mineral": mineral_of.get(r["name"].lower()) or next((mineral_of[x["name"].lower()] for x in raw_from if x["name"].lower() in mineral_of), None)}
        for c in row["curves"]:
            del c["places"]
        rows.append({k: v for k, v in row.items() if v not in (None, [], 0) or k in ("id", "name", "group")})
    rows.sort(key=lambda r: (r["group"].lower(), 0 if "sub" not in r else 1, (r.get("sub") or "").lower(), r["name"].lower()))

    damage = [{"configs": g.get("configs") or [], "minSpeed": g.get("minimumSpeed"), "grace": g.get("gracePeriod"),
               "boom": g.get("explosionDamage"), "rMin": g.get("explosionMinRadius"), "rMax": g.get("explosionMaxRadius")}
              for g in cdoc.get("damageGroups") or []]
    rdoc = docs.get("game-refining") or {}
    methods = [{"name": p.get("displayName") or p["name"], "speed": p.get("speed"), "quality": p.get("quality"),
                "yield": (p.get("ratings") or {}).get("yield"), "cost": (p.get("ratings") or {}).get("cost"),
                "time": (p.get("ratings") or {}).get("speed"), "ranks": [(p.get("ratings") or {}).get(k) for k in ("yieldRank", "costRank", "speedRank")]}
               for p in rdoc.get("processes") or []]
    methods.sort(key=lambda p: (-(p["ranks"][0] or 0), p["ranks"][1] or 0, p["name"]))

    # ---- planets: what spawns on each body and belt, by biome
    def plant_of(name: str) -> tuple[str, str | None]:
        r = by_name.get(PLANTS.get(name, name).lower())
        return (display(r), r["name"]) if r else (PLANT_NAMES.get(name, name.capitalize()), None)

    areas_file = ROOT / "scripts" / "data" / f"mining-areas{CHANNELS[channel][2]}.json"
    areas = load(areas_file) if areas_file.exists() else None
    planets = build_planets(sdoc, docs.get("game-bodies"), areas, minerals, plant_of,
                            lambda o: ORE_ALIASES.get(ore_core(o), ore_core(o)), place_label)

    doc = {
        "channel": channel, "build": build, "extracted": cdoc.get("_extracted"),
        "counts": {"minerals": len(minerals), "places": sum(len(m["places"]) for m in minerals), "spots": sum(len(m["spots"]) for m in minerals),
                   "resources": len(rows), "physics": physics, "refining": "game-refining" in docs},
        "minerals": minerals, "resources": rows, "damage": damage, "methods": methods,
        "gear": bake_gear(docs, prev),
        "planets": planets, "areasBuild": (areas or {}).get("build"),
    }
    bad = [(p, s[:80]) for p, s in walk_strings(doc) if RAW_TOKEN.search(s) or "<EM" in s or s.startswith("@")]
    if bad:
        raise SystemExit(f"resources: {len(bad)} raw loc strings, e.g. {bad[:3]}")
    return doc


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    ap.add_argument("--planets-only", action="store_true", help="change only the planets of the file as it is (a dev machine's "
                    "datasets carry item descriptions the published dumps leave out)")
    args = ap.parse_args()
    data_dir, label, suffix = CHANNELS[args.channel]
    data = GAMEDATA / data_dir
    for need in REQUIRED:
        if not (data / f"{need}.json").exists():
            raise SystemExit(f"missing {data / need}.json — extract the {label} channel in sc-gamedata first")
    out = ROOT / "public" / f"{PAGE}{suffix}.json"
    # the file as it is now: its gear is kept when the datasets carry no stat sheets (mining_gear.bake_gear)
    try:
        prev = json.loads(out.read_text())
    except (OSError, ValueError):
        prev = None
    doc = bake(data, args.channel, prev)
    if args.planets_only:
        if not prev or prev.get("build") != doc["build"] or prev.get("minerals") != doc["minerals"]:
            raise SystemExit(f"{out.relative_to(ROOT)} is another build or has other minerals: bake it whole")
        doc = {**prev, "planets": doc["planets"], "areasBuild": doc["areasBuild"]}
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False)
    size = len(text.encode())
    if size > MAX_BYTES:
        raise SystemExit(f"{out.relative_to(ROOT)} would be {size // 1024} KB, over the {MAX_BYTES // 1024} KB budget")
    out.write_text(text)
    print(f"{out.relative_to(ROOT)}: {json.dumps(doc['counts'])}, {size // 1024} KB ({label} {doc['build']})")
    g = doc["gear"]
    if g and g.get("sheets"):
        print(f"  gear: kept from build {g['sheets']} (these datasets carry no stat sheets): {len(g['lasers'])} heads, {len(g['modules'])} modules")
    elif g:
        print(f"  gear: {len(g['lasers'])} heads, {len(g['modules'])} modules, {len(g['gadgets'])} gadgets, {len(g['ships'])} ships")
        for n in g["notes"]:
            print(f"  note: {n}")
    else:
        print("  gear: not baked (a mining gear dataset is missing, or no stat sheets and no earlier gear to keep)")
    write_index(args.channel, doc["build"])


if __name__ == "__main__":
    main()
