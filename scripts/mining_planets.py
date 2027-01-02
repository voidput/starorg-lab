"""What spawns on each body and belt, by biome: the "planets" of public/resources(-ptu).json.

Used by scripts/build_resources.py. Three kinds of body:
- rules "areas": the spawn preset names areas (scripts/data/mining-areas*.json) that raise, lower or stop a spawn;
- rules "ground": the planet's own file ties each spawn to a rock, soil or vegetation type with a density (Nyx I);
- rules None: the files list what spawns on the body and say nothing about where. The page says so.
"""

from __future__ import annotations

import re

GROUP_KIND = {"SpaceShip_Mineables": "ship", "GroundVehicle_Mineables": "vehicle", "FPS_Mineables": "hand",
              "Harvestables": "plant", "Havestables": "plant"}  # the files spell it both ways
KIND_ORDER = {"ship": 0, "vehicle": 1, "hand": 2, "plant": 3}
# harvestable name -> resource of game-commodities, where the two differ
PLANTS = {"decari": "DecariPod", "degnous": "DegnousRoot", "fotia": "Fotia", "gatalafungus": "GatalaFungi", "galatafungus": "GatalaFungi",
          "heartofthewoods": "HeartOfTheWoods", "heartofwoods": "HeartOfTheWoods", "revenant": "RevenantPod", "sunsetberry": "SunsetBerry",
          "compboard": "CompBoard", "goldenmedmon": "GoldenMedmon"}
PLANT_NAMES = {"wuotan": "Wuotan Seed"}  # in the string table, but no tradable resource
TAGS = {"grass_low": "Low grass", "grass_high": "High grass", "high grass": "High grass", "looserock": "Loose rock",
        "stagnant water": "Stagnant water", "water_stagnant": "Stagnant water", "deciduous tree": "Deciduous trees",
        "tall tree": "Tall trees", "fauna sustaining": "Land that feeds animals", "bush": "Bushes"}
SCENERY_DROP = {"set", "generic", "med", "heavy", "dense", "sparse", "dead", "stanton", "harvestable", "empty", "mix", "small", "large",
                "whitebox", "stanton4rivers", "lush", "hurston", "microtech", "cluster", "fresh", "aged", "manmade"}


def words(name: str) -> str:
    """'baobab_socotra_trees_01' -> 'baobab socotra trees': the file's own words without numbers and filler."""
    parts = [p for p in re.split(r"[_\s]+", name.lower()) if p and not re.fullmatch(r"\d+|[a-z]", p) and p not in SCENERY_DROP]
    return " ".join(parts)


def uniq(xs) -> list:
    return list(dict.fromkeys(x for x in xs if x))


def landforms(body: dict) -> list[str]:
    """Terrain tiles of the planet file, grouped: 'techv4_mountain_volcanic_05' -> 'Mountain (volcanic, ...)'."""
    groups: dict[str, list[str]] = {}
    for e in body.get("ecosystems") or []:
        p = [w for w in e["name"].lower().split("_") if not re.fullmatch(r"\d+|techv\d+|large|terrain|hurston|single", w)]
        if p:
            base = {"hill": "hills", "flatland": "flatland", "mined": "mined pits"}.get(p[0], p[0]).capitalize()
            kind = "" if p[0] == "mined" else " ".join(p[1:])
            groups.setdefault(base, [])
            if kind and kind not in groups[base]:
                groups[base].append(kind)
    return [f"{b} ({', '.join(k)})" if k else b for b, k in groups.items()]


def ground_label(ground: str) -> list[str]:
    """A ground of the planet file in words: a vegetation tag list, a soil ('arid_01') or a rock ('granite_01')."""
    tags = [t.strip() for t in ground.split(",") if t.strip()]
    if len(tags) > 1 or tags[0].lower() in TAGS:
        return uniq(TAGS.get(t.lower(), t) for t in tags)
    if re.match(r"(semi_)?arid|balanced|saturated", ground):
        return [re.sub(r"_\d+$", "", ground).replace("semi_arid", "semi-arid").capitalize() + " soil"]
    return [re.sub(r"_0*(\d+)$", r" \1", ground).replace("_", " ").capitalize()]


def body_type(key: str, body: dict | None) -> str:
    if body and body.get("type"):
        return body["type"]
    m = re.fullmatch(r"(?:Stanton|Pyro|Nyx)\d+([a-z])?", key)
    return "Belt" if not m else "Moon" if m[1] else "Planet"


def build_planets(spawns: dict, bodies: dict | None, areas: dict | None, minerals: list[dict], plant_of, core, place_label) -> list[dict]:
    by_core = {o.lower(): m for m in minerals for x in m["ores"] for o in (core(x), x)}
    body_of = {b["key"].lower(): b for b in (bodies or {}).get("bodies") or []}
    area_of = (areas or {}).get("areas") or {}
    out = []
    for loc in spawns.get("locations") or []:
        key, rows, grounds = loc["key"], {}, {}
        body = body_of.get(key.lower())
        on_ground = loc.get("source") == "planetFile"
        for e in loc["entries"]:
            kind = e.get("kind") if on_ground else GROUP_KIND.get(e["group"])
            if on_ground and not e.get("rock"):
                kind = "plant"
            # salvage, and presets whose rock the files do not resolve (the Resource Rush event)
            if kind is None or (kind != "plant" and not e.get("rock")):
                continue
            h = e["harvestable"].lower()
            row = rows.get(h)
            if row is None:
                tail = re.sub(r"^(plant|fruit|scrap|fpsmining|groundvehiclemining|mining)_", "", h)
                tail = re.sub(r"^(common|uncommon|rare|epic|legendary)_", "", tail)
                row = {"h": h, "k": kind}
                if kind == "plant":
                    row["n"], rid = plant_of(re.sub(r"[^a-z]", "", tail))
                    if rid:
                        row["r"] = rid
                else:
                    ores = sorted(e.get("ores") or [], key=lambda o: -(o.get("maxPercent") or 0))
                    m = by_core.get(core(tail)) or next((by_core[core(o["element"])] for o in ores if core(o["element"]) in by_core), None)
                    row["n"] = m["name"] if m else tail.replace("_", " ").capitalize()
                    if m:
                        row["m"] = m["id"]
                    row["with"] = uniq(by_core[c]["id"] for o in ores if (c := core(o["element"])) in by_core and by_core[c] is not m)
                    if e.get("tier"):
                        row["tier"] = e["tier"]
                    if e.get("signature"):
                        row["sig"] = e["signature"]
                    size = (e.get("cluster") or {}).get("meanSize")
                    if size:
                        row["patch"] = round(size, 1)
                row["w"] = 0
                rows[h] = row
            row["w"] += e.get("relativeProbability") or 0
            if on_ground:
                for g in ground_label(e["ground"]):
                    cell = grounds.setdefault(g, {})
                    cell[h] = max(cell.get(h, 0), e.get("density") or 0)
        if not rows:
            continue
        order = sorted(rows.values(), key=lambda r: (KIND_ORDER[r["k"]], -r["w"], r["n"]))
        at = {r["h"]: i for i, r in enumerate(order)}
        total = {k: sum(r["w"] for r in order if r["k"] == k) for k in KIND_ORDER}
        p = {"id": key, "name": place_label(loc.get("body"), key), "sys": loc.get("system"), "type": body_type(key, body)}
        if (land := landforms(body or {})):
            p["land"] = land
        if on_ground:
            p["rules"] = "ground"
            p["biomes"] = [{"n": g, "d": [[at[h], d] for h, d in sorted(c.items(), key=lambda x: at[x[0]])]} for g, c in grounds.items()]
        elif area_of.get(key.lower()):
            p["rules"] = "areas"
            p["biomes"] = []
            for a in area_of[key.lower()]:
                unknown = [h for h in a["mods"] if h not in at]
                if unknown:  # a newer dump than the areas file (CI): the page names the build the areas are from
                    print(f"  note: {key} area {a['name']}: {', '.join(unknown)} no longer spawn there; run build_mining_areas.py")
                p["biomes"].append({"n": "Savannah (dead)" if a["name"] == "DeadSavannah" else a["name"], "all": a["all"],
                                    "look": uniq(words(s) for s in a["scenery"]),
                                    "x": sorted([at[h], v] for h, v in a["mods"].items() if h in at)})
        for r in order:
            w = r.pop("w")
            del r["h"]
            if not on_ground and total[r["k"]]:
                r["share"] = round(w / total[r["k"]], 4)
        p["rows"] = [{k: v for k, v in r.items() if v != []} for r in order]
        out.append(p)
    sys_rank = {"Stanton": 0, "Pyro": 1, "Nyx": 2}
    out.sort(key=lambda p: (sys_rank.get(p["sys"], 3), p["type"] == "Belt", p["id"].lower()))
    return out
