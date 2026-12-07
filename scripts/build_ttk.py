"""Bake public/ttk.json: time-to-kill inputs (TTK view, ttk.html): ship shields + armour, ship guns, missiles.

Sources: parsed sc-gamedata datasets only (no raw records), so CI can bake from a published
voidput/sc-gamedata-dumps tag (.github/workflows/data-sync.yml), same as build_fire.py.
- ships: data/game-ships.json (armor, totals.shieldHealth / shieldRegen, shieldEmitter.faceType,
  hull.damageNormalization, hull.health, stock loadout guns / missiles, gun stations: pilot / manned / remote / ai)
- shield generators: data/game-ship-components.json shields[] (regen delays; absorption / resistance,
  identical on every generator so it is baked once in `shieldRules`)
- guns + missiles: data/game-weapons.json shipWeapons (WeaponGun) / missiles
- salvo limits + rack fits + missile arm / lock times: public/ordnance(-ptu).json (scripts/build_ordnance.py, a local
  bake from raw records; committed, so CI reads it too). Missing file / ship = no salvo data (page uses 4 armed, 4 s).
- components (health, damage multipliers per stock component): public/fire(-ptu).json (scripts/build_fire.py, baked
  just before this one in CI); ship damageModel.componentPenetrationDamageMultiplier and gun penetration from the dumps

Hull health is game-ships hull.health: the vehicle XML part whose death destroys the ship (sc-gamedata reads the XML
since the hull pass). Older dumps do not carry it; the page then takes it as an input.

Usage:
  uv run python scripts/build_ttk.py                  # LIVE -> public/ttk.json
  uv run python scripts/build_ttk.py --channel ptu    # PTU  -> public/ttk-ptu.json
Each run also refreshes public/ttk-channels.json (channel -> file, build).
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from build_fire import GAMEDATA, ROOT, SKIP_SHIP, gun_plan, load, ship_plan, stem

CHANNELS = {
    "live": ("data", "ttk.json", "LIVE"),
    "ptu": ("data-ptu", "ttk-ptu.json", "PTU"),
}
ORDNANCE = {"live": "ordnance.json", "ptu": "ordnance-ptu.json"}
# components (health, damage multipliers) come from the fire bake, which runs before this one
FIRE = {"live": "fire.json", "ptu": "fire-ptu.json"}
MIS_KEYS = ("kind", "armTime", "lockTime", "lifetime", "speed")
INDEX = ROOT / "public/ttk-channels.json"
TYPES = ("physical", "energy", "distortion", "thermal", "biochemical", "stun")
PLACEHOLDER = re.compile(r"[A-Za-z0-9]+(_[A-Za-z0-9]+)+")


def nz(d: dict | None) -> dict:
    return {k: round(v, 3) for k, v in (d or {}).items() if v}


def guns(data: Path) -> tuple[list[dict], dict[str, str]]:
    """Ship guns: per-hit damage by type, fire rate, burst / sustained DPS (capacitor / heat). Returns the
    list plus record stem -> kept id (same-name records with the same stats collapse to one, build_fire.gun_plan;
    same-name records with different stats stay separate guns with a tagged display name)."""
    ws = load(data / "game-weapons.json").get("shipWeapons", [])
    alias, names = gun_plan(ws)
    out: list[dict] = []
    for w in ws:
        if w["recordName"].split(".")[-1] not in names:
            continue
        ammo = w.get("ammo") or {}
        dmg = nz(ammo.get("damage"))
        per = ammo.get("damagePerShot") or sum(dmg.values())
        mode = (w.get("modes") or [{}])[0] or {}
        alpha = mode.get("alpha") or w.get("alpha") or per
        rate = mode.get("fireRate") or w.get("fireRate")
        beam = mode.get("kind") == "beam" and (mode.get("dps") or w.get("dps"))
        if beam and not dmg:
            # Beam guns (Exodus-10, Supremacy-10T, Vanduul beams) deal damage per second, not per shot, and the dump has
            # no type for it: every beam record's damagePerSecond is DamageEnergy. Baked as BEAM_HZ energy ticks a second.
            per = alpha = beam / BEAM_HZ
            dmg, rate = {"energy": per}, BEAM_HZ * 60
        if not dmg or not per or not alpha or not rate:
            continue
        rid = w["recordName"].split(".")[-1]
        name = names[rid]
        scale = alpha / per
        b = w.get("burst") or {}
        e = {"id": rid, "name": name, "size": w["size"], "mfr": w.get("manufacturer"),
             "dmg": {k: round(v * scale, 3) for k, v in dmg.items()}, "rate": rate,
             "dps": w.get("dps"), "sustained": w.get("sustainedDps"),
             **({"burst": {"shots": b.get("shots"), "seconds": b.get("seconds"), "limit": b.get("limit")}} if b.get("shots") else {}),
             # weapon power the gun draws from the ship's pool, and its own capacitor before the ship scales it
             **({"power": w["power"]} if w.get("power") else {}),
             **({"cap": {"shots": c["shots"], "regen": c["regenPerSecond"], "cool": c.get("regenCooldown") or 0}}
                if (c := w.get("capacitor") or {}).get("shots") and c.get("regenPerSecond") else {}),
             "range": w.get("range"), "speed": w.get("speed"), **({"beam": True} if beam else {}),
             # scatterguns: dmg is the whole shot (alpha); each of its pellets is a hit of its own against deflection
             **({"pellets": mode["pellets"]} if (mode.get("pellets") or 1) > 1 else {}),
             # ammo penetrationParams: basePenetrationDistance (m), radius of the penetration volume (m)
             "pen": w.get("penetration"), "penR": ((w.get("ammo") or {}).get("penetrationRadius") or {}).get("near")}
        out.append(e)
    return sorted(out, key=lambda g: (g["size"], g["name"])), alias


# Guns that come as an optional module of a ship rather than in its stock loadout (same idea as
# build_ordnance.OPTIONAL_RACKS): gun record -> ships it fits. Exodus-10 = the Idris-K kit's nose beam (AEGS_Idris_Nose).
OPTIONAL_GUNS = {"HRST_LaserBeam_Bespoke": ["Aegis Idris-M", "Aegis Idris-P"]}
BEAM_HZ = 10  # ticks per second a beam's damage per second is cut into (the game applies it continuously)

# Where a gun can be had, from the datasets that name it (all optional: older dumps lack some).
SOURCE_SETS = {"craft": ["game-blueprints.json"], "loot": ["game-item-sources.json", "game-loot.json", "game-missions.json", "game-wikelo-trades.json"]}


def gun_sources(data: Path, gun_list: list[dict], ship_list: list[dict]) -> None:
    """Set g["src"] on every gun: {craft, loot, ships[]} with only what applies; {} = no known source.
    craft = a blueprint names the record; loot = a loot / mission-reward / Wikelo dataset names it; ships = stock on
    these ships. All from the dumps, so a CI bake gives the same answer as a local one. Shop stock is not in the
    dumps and is not used."""
    text = {k: " ".join((data / f).read_text().lower() for f in fs if (data / f).exists()) for k, fs in SOURCE_SETS.items()}
    stock: dict[str, list[str]] = {}
    for s in ship_list:
        for g in s["guns"]:
            stock.setdefault(g["id"], []).append(s["name"])
    for g in gun_list:
        named = re.compile(r"(?<![a-z0-9_])" + re.escape(g["id"].lower()) + r"(?![a-z0-9_])")
        src: dict = {}
        for k, t in text.items():
            if t and named.search(t):
                src[k] = True
        if g["id"] in OPTIONAL_GUNS:
            stock[g["id"]] = stock.get(g["id"], []) + [n for n in OPTIONAL_GUNS[g["id"]] if any(s["name"] == n for s in ship_list)]
        if stock.get(g["id"]):
            src["ships"] = sorted(stock[g["id"]])[:4]
            src["shipCount"] = len(stock[g["id"]])
        g["src"] = src


def missiles(data: Path, ordn: dict) -> tuple[list[dict], dict[str, str]]:
    ms = load(data / "game-weapons.json").get("missiles", [])
    om = {m["id"].lower(): m for m in ordn.get("missiles", [])}
    out, alias = [], {}
    for m in ms:
        rid = m["recordName"].split(".")[-1]
        dmg = nz(m.get("damage"))
        if not dmg or "template" in rid.lower():
            continue
        name = m.get("name") or rid
        out.append({"id": rid, "name": name if not PLACEHOLDER.fullmatch(name) else rid, "size": m.get("size") or 0,
                    "dmg": dmg, "radius": m.get("explosionRadius"), "speed": m.get("speed"),
                    "signal": m.get("trackingSignal"),
                    **{k: o[k] for k in MIS_KEYS if (o := om.get(rid.lower())) and o.get(k) is not None}})
        alias[stem(m["recordName"])] = rid
    return sorted(out, key=lambda m: (m["size"], -sum(m["dmg"].values()), m["name"])), alias


def shield_rules(data: Path) -> tuple[dict, dict[str, dict]]:
    """Shield absorption / resistance (one set on every generator; the first non-empty one is kept and
    any generator that differs is reported) + per-generator stats by record stem."""
    gens = load(data / "game-ship-components.json").get("shields", [])
    rules, by = None, {}
    for g in gens:
        det = g.get("detail") or {}
        if det.get("absorption"):
            r = {"absorption": {t: [det["absorption"][t]["min"], det["absorption"][t]["max"]] for t in TYPES if t in det["absorption"]},
                 "resistance": {t: [det["resistance"][t]["min"], det["resistance"][t]["max"]] for t in TYPES if t in det.get("resistance", {})}}
            if rules is None:
                rules = r
            elif r != rules:
                print(f"warning: {g['recordName']} shield absorption / resistance differs from the first generator")
        st = g.get("stats") or {}
        by[stem(g["recordName"])] = {"hp": st.get("MaxShieldHealth") or 0, "regen": st.get("MaxShieldRegen") or 0,
                                     "damagedDelay": st.get("DamagedRegenDelay") or 0, "downedDelay": st.get("DownedRegenDelay") or 0}
    return rules or {"absorption": {}, "resistance": {}}, by


def hull_fields(v: dict, hull_defs: dict) -> dict:
    """hull = health of the main vital part of the vehicle XML, hullMin = the weakest vital part, hullPart = the main
    part's name (game-ships hull.health / vitalHealthMin / hullDefinitions; absent in older dumps)."""
    h = v.get("hull") or {}
    if not h.get("health"):
        return {}
    parts = hull_defs.get(h.get("definition") or "") or h.get("parts") or []
    name = next((p["name"] for p in parts if p.get("vital") and p.get("health") == h["health"]), None)
    weakest = next((p["name"] for p in parts if p.get("vital") and p.get("health") == h.get("vitalHealthMin")), None)
    out = {"hull": h["health"], "hullPart": name}
    if h.get("vitalHealthMin") and h["vitalHealthMin"] < h["health"]:
        out |= {"hullMin": h["vitalHealthMin"], "hullMinPart": weakest}
    return out


def seat_of(tag: str | None, seats: list[dict]) -> dict:
    """Who the vehicle XML says runs a gun port: {tag, seat, pilot}. The port's controllableTags is matched (case
    blind) with the seats' own tags; `seat` is the seat port that shares it (a port named *seat* first), `pilot` true
    when that is the pilot's seat. Nothing when the port has no tag; tag only when no seat shares it."""
    if not tag:
        return {}
    mine = [s["port"] for s in seats if (s.get("controllableTags") or "").lower() == tag.lower()]
    if not mine:
        return {"tag": tag}
    port = next((p for p in mine if "seat" in p.lower()), mine[0])
    low = port.lower()
    pilot = "pilot" in low and "copilot" not in low and "co_pilot" not in low
    return {"tag": tag, "seat": port, **({"pilot": True} if pilot else {})}


def ships(data: Path, gens: dict[str, dict], galias: dict[str, str], malias: dict[str, str], ordn: dict, fire: dict) -> list[dict]:
    out: list[dict] = []
    vehicles = load(data / "game-ships.json")["vehicles"]
    plan = ship_plan(vehicles)  # record id -> display name of every ship that gets an entry (shared with fire / ordnance)
    hull_defs = load(data / "game-ships.json").get("hullDefinitions") or {}
    osh = {x["id"].lower(): x for x in ordn.get("ships", [])}
    fsh = {x["id"].lower(): x for x in fire.get("ships", [])}
    for v in vehicles:
        rid = v["recordName"].split(".")[-1]
        name = plan.get(rid)
        if not name:
            continue
        lo, tot, a = v.get("loadout") or {}, v.get("totals") or {}, v.get("armor") or {}
        if not a.get("health") and not tot.get("shieldHealth"):
            continue
        sg = [(gens.get((s.get("item") or "").lower()), s.get("count") or 1) for s in lo.get("shields") or []]
        sg = [(g, n) for g, n in sg if g]
        def pick(key: str) -> float:
            return max((g[key] for g, _ in sg), default=0)
        stock_guns: dict[str, int] = {}
        # stations: who fires which guns. One per vehicle hardpoint: the pilot's hull guns, each manned / remote
        # gunner turret, AI and point-defence turrets (game-ships loadout.weapons[].stations; absent in older dumps)
        stations: dict[str, dict] = {}
        for w in lo.get("weapons") or []:
            gid = galias.get((w.get("item") or "").lower())
            if gid:
                stock_guns[gid] = stock_guns.get(gid, 0) + (w.get("count") or 1)
                for stn in w.get("stations") or []:
                    x = stations.setdefault(stn["port"], {"port": stn["port"], "control": stn["control"], "guns": {},
                                                          "tag": stn.get("controllableTags")})
                    x["guns"][gid] = x["guns"].get(gid, 0) + 1
        stock_ms: dict[str, int] = {}
        for m in lo.get("missiles") or []:
            mid = malias.get((m.get("item") or "").lower())
            if mid:
                stock_ms[mid] = stock_ms.get(mid, 0) + (m.get("count") or 1)
        e = {
            "id": rid, "name": name, "size": v.get("size"), "role": v.get("role"),
            "shield": {"hp": round(tot.get("shieldHealth") or 0), "regen": round(tot.get("shieldRegen") or 0, 1),
                       "damagedDelay": pick("damagedDelay"), "downedDelay": pick("downedDelay"),
                       "faces": 4 if (v.get("shieldEmitter") or {}).get("faceType") == "Quadrant" else 1,
                       "gens": sum(n for _, n in sg)},
            "armor": {"hp": a.get("health") or 0,
                      "deflection": {k: (a.get("deflection") or {}).get(k, 0) for k in TYPES if (a.get("deflection") or {}).get(k)},
                      "mult": {k: (a.get("damageMultiplier") or {}).get(k, 1) for k in TYPES},
                      "pool": {k: (a.get("poolResistances") or {}).get(k, 1) for k in TYPES}},
            "hullNorm": (v.get("hull") or {}).get("damageNormalization"),
            # vehicle XML: health of the part whose death destroys the ship (game-ships hull.health; absent in older dumps)
            **hull_fields(v, hull_defs),
            "crew": v.get("crewSize"),
            "guns": [{"id": k, "count": n} for k, n in stock_guns.items()],
            "missiles": [{"id": k, "count": n} for k, n in stock_ms.items()],
        }
        # weapon power pips, and the ship's engineering-buff multipliers on its guns' capacitors (game-ships; buff absent in older dumps)
        if pips := (v.get("powerPools") or {}).get("WeaponGun"):
            e["wpn"] = {"pips": pips, **{k: x for k, x in (v.get("weaponCapacitorBuff") or {}).items() if x != 1}}
        if stations:
            seats = lo.get("seats") or []
            e["stations"] = [{"port": x["port"], "control": x["control"], **seat_of(x.get("tag"), seats),
                              "guns": [{"id": k, "count": n} for k, n in x["guns"].items()]} for x in stations.values()]
        if (cp := (v.get("damageModel") or {}).get("componentPenetrationDamageMultiplier")) is not None:
            e["compPen"] = cp
        # stock components with health, from the fire bake (missiles on racks are ordnance, not components)
        parts = [{"slot": p["slot"], "type": p["type"], "name": p["name"], "size": p.get("size"), "count": p["count"], "hp": p["hp"],
                  "mult": {k: x for k in TYPES if (x := (p.get("mult") or {}).get(k, 1)) != 1}}
                 for p in (fsh.get(rid.lower()) or {}).get("parts") or [] if p["slot"] not in ("missiles", "bombs") and p.get("hp")]
        if parts:
            e["parts"] = parts
        if o := osh.get(rid.lower()):
            if L := o.get("launch"):
                e["launch"] = {"missile": {k: L["missile"][k] for k in ("maxArmed", "cooldown")},
                               "torpedo": {k: L["torpedo"][k] for k in ("maxArmed", "cooldown")}, "rackDelay": L.get("rackDelay")}
            fits = {}
            for f in o.get("fits") or []:
                if mid := malias.get(f["id"].lower()):
                    fits[mid] = max(fits.get(mid, 0), f["slots"])
            if fits:
                e["fits"] = [{"id": k, "slots": n} for k, n in fits.items()]
        out.append(e)
    return sorted(out, key=lambda s: s["name"])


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
    for need in ("game-ships.json", "game-ship-components.json", "game-weapons.json"):
        if not (data / need).exists():
            raise SystemExit(f"missing {data / need} — extract the {label} channel in sc-gamedata first")
    build = load(data / "game-ships.json").get("_build")
    g, galias = guns(data)
    op = ROOT / "public" / ORDNANCE[args.channel]
    ordn = load(op) if op.exists() else {}
    if ordn.get("build") and ordn["build"] != build:
        print(f"note: {op.name} is build {ordn['build']}, dumps are {build} (salvo limits / fits from the older bake)")
    fp = ROOT / "public" / FIRE[args.channel]
    fire = load(fp) if fp.exists() else {}
    if fire.get("build") and fire["build"] != build:
        print(f"note: {fp.name} is build {fire['build']}, dumps are {build} (components from the older bake)")
    m, malias = missiles(data, ordn)
    rules, gens = shield_rules(data)
    sh = ships(data, gens, galias, malias, ordn, fire)
    gun_sources(data, g, sh)
    doc = {"channel": args.channel, "build": build, "ordnanceBuild": ordn.get("build"), "shieldRules": rules, "guns": g, "missiles": m,
           "ships": sh}
    out.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"{out.relative_to(ROOT)}: {len(doc['ships'])} ships, {len(g)} guns, {len(m)} missiles, "
          f"{out.stat().st_size // 1024} KB ({label} {build})")
    write_index(args.channel, build)


if __name__ == "__main__":
    main()
