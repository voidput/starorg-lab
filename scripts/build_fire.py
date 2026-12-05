"""Bake public/fire.json: what starts fires on each ship (Fire targets view, fire.html).

Sources: parsed sc-gamedata datasets only (no raw records), so CI can bake from a published
voidput/sc-gamedata-dumps tag (.github/workflows/data-sync.yml).
- data/game-fire.json
  - rules: FireHazardGlobalParams (ignition chance multipliers per damage type, oxygen limits,
    propagation, damage to players, extinguishing)
  - items[]: per component / missile record: health + damage multipliers, health-state
    `FireHazardIgniteEvent` rolls (ignite), fire misfires, death explosion, overheat and misfire
    temperatures, heat-cascade temperature params ("In a fire" column)
- ships + default loadout (+ item port name / Flags per slot when the dump has them) + armor: data/game-ships.json; self-repair / distortion (max, decay delay + rate, warning ratio): data/game-ship-components.json
- missile hit detonation damage (explosions ignite through the thermal part only) + names, ship guns: data/game-weapons.json

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata) / data (LIVE) or data-ptu (PTU).

Usage:
  uv run python scripts/build_fire.py                  # LIVE -> public/fire.json
  uv run python scripts/build_fire.py --channel ptu    # PTU  -> public/fire-ptu.json
Each run also refreshes public/fire-channels.json (channel -> file, build) for the page's LIVE/PTU switch.
"""

from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
CHANNELS = {
    "live": ("data", "fire.json", "LIVE"),
    "ptu": ("data-ptu", "fire-ptu.json", "PTU"),
}
INDEX = ROOT / "public/fire-channels.json"
SKIP_SHIP = re.compile(r"_(AI|PU_AI|EA_AI|Template|Unmanned|Fleetweek|Wreck|Derelict|NPE|Tutorial|Boarding|Hijacked|Piano|Showdown)(_|$)", re.I)
# loadout slot -> label. Everything with a health state machine that can matter for fire.
SLOTS = {
    "radars": "Radar", "powerPlants": "Power plant", "coolers": "Cooler", "shields": "Shield generator",
    "quantumDrives": "Quantum drive", "jumpDrives": "Jump drive", "lifeSupport": "Life support",
    "batteries": "Battery", "fuelTanks": "Fuel tank", "quantumFuelTanks": "Quantum fuel tank", "missiles": "Missile",
    "bombs": "Bomb",
}
PLACEHOLDER = re.compile(r"[A-Za-z0-9]+(_[A-Za-z0-9]+)+")
# Record-id suffixes of event / display / test / boarding variants: never a ship of their own when a regular sibling
# with the same display name exists (same list of tokens as the unmanned / AI ones in SKIP_SHIP, plus the leftovers
# that share a name with the player ship).
JUNK_SHIP = re.compile(r"_(Display|TEMP|TEST|Test|Boarded|BIS\d+|FW\d*|Crewless|Mission|Drug|Tier|Indestructible|Advocacy|GameMaster|Invictus|Bombless|EA)(_|$)")
GUN_STUB = re.compile(r"_(Dummy|LowPoly)$", re.I)


def load(p: Path):
    return json.loads(p.read_text())


def stem(record_name: str) -> str:
    return record_name.split(".")[-1].lower()


def rules(r: dict) -> dict:
    """game-fire rules (FireHazardGlobalParams) -> the page's rules block."""
    return {
        "tickHz": r["fixedFPS"],
        "globalChance": r["globalIgnitionChanceMultiplier"],
        "flashThresholdMult": r["globalFlashIgnitionThresholdMultiplier"],
        "explosion": r["explosionChanceMultiplier"],
        "projectile": r["projectileChanceMultiplier"],
        "collision": r["collisionChanceMultiplier"],
        "fallback": r["fallbackChanceMultiplier"],
        "damageType": r["damageTypeIgnitionModifiers"],
        "oxygen": [r["oxygenPressureRange"]["min"], r["oxygenPressureRange"]["max"]],
        "fireMassThreshold": r["fireMassThreshold"],
        "radiationRadius": r["maximumRadiationRadius"],
        "convectionDistance": r["maximumConvectionDistance"],
        "convectionTemp": r["standardConvectionTemperature"],
        "doorIgnite": r["roomConnectorIgniteThreshold"],
        "playerDamage": {"minTemp": r["damageToPlayers"]["minimumDamageTemperature"],
                         "base": r["damageToPlayers"]["baseDamage"], "refHealth": r["damageToPlayers"]["referenceHealth"]},
        "extinguisher": {"oxygenReduction": r["extinguishing"]["oxygenReduction"],
                         "heatTransfer": r["extinguishing"]["heatTransferMultiplier"]},
    }


def explosion(e) -> dict | None:
    """game-fire explosion {damage, minRadius, maxRadius} -> {damage by type, radius [min, max]} or None when it does no damage."""
    if not isinstance(e, dict):
        return None
    dmg = {k: round(v, 2) for k, v in (e.get("damage") or {}).items() if v}
    return {"damage": dmg, "radius": [e.get("minRadius"), e.get("maxRadius")]} if dmg else None


def item_fire(it: dict) -> dict:
    """game-fire item -> fire-relevant data in the page's shape."""
    out: dict = {
        "hp": it.get("health") or 0,
        "mult": {k: round(v, 4) for k, v in (it.get("damageMultipliers") or {}).items()},
        "ignite": [{"state": g["state"], "below": g["belowHealthRatio"], "chance": g["chance"],
                    "strength": g["strength"], "radius": g["radius"]} for g in it.get("ignite") or []],
        "misfire": None,
    }
    de = explosion(it.get("deathExplosion"))
    if de:
        out["deathExplosion"] = de
    if oh := it.get("overheat"):
        out["overheat"] = {"warn": oh.get("warning"), "at": oh.get("at"), "recover": oh.get("recovery")}
    mt = it.get("misfireTemperature") or {}
    if mt.get("max"):
        out["misfireTemp"] = [mt.get("min"), mt["max"]]
    if tp := it.get("temperature"):
        # equalization law: dT/dt = eqRate * (Tenv - T) / eqDiff; heatGen = own K/s while powered (max over states).
        out["temperature"] = {"eqRate": tp["coolingEqualizationRate"], "eqDiff": tp["temperatureDifference"],
                              "heatGen": round(tp.get("heatGen") or 0, 4), "minCooling": tp.get("minCoolingTemperature"),
                              "enabled": bool(tp.get("enabled"))}
    if mf := it.get("misfire"):
        w = mf.get("window") or {}
        out["misfire"] = {"fireByLevel": mf["fireByLevel"], "trigger": mf.get("trigger") or {}, "window": [w.get("min"), w.get("max")]}
    # misfires that are not fires (misfireParams, newer dumps): stat trigger + the effects its levels can pick
    # (empty on every LIVE / PTU part today: the levels pick nothing). Fire misfires keep `misfire` above.
    if not out["misfire"] and (mp := it.get("misfireParams")) and (st := next((c for c in mp.get("conditions") or [] if c.get("type") == "SMisfireStatCondition"), None)):
        w = mp.get("window") or {}
        eff = sorted({e for lv in mp.get("levels") or [] for pick in lv for e in pick.get("effects") or []})
        out["misfireStat"] = {"trigger": {k: st[k] for k in ("degradation", "damage", "heat", "distortion") if k in st},
                              "window": [w.get("min"), w.get("max")], "effects": eff}
    return out


def fire_index(fire: dict) -> dict[str, dict]:
    return {stem(it["recordName"]): it for it in fire["items"]}


def comp_index(data: Path) -> dict[str, dict]:
    comps = load(data / "game-ship-components.json")
    idx = {}
    for v in comps.values():
        if isinstance(v, list):
            for x in v:
                if isinstance(x, dict) and "recordName" in x:
                    idx[stem(x["recordName"])] = x
    return idx


def missile_names(data: Path) -> dict[str, dict]:
    try:
        return {stem(m["recordName"]): m for m in load(data / "game-weapons.json").get("missiles", [])}
    except FileNotFoundError:
        return {}


def explosives(fidx: dict[str, dict], missiles: dict[str, dict]) -> list[dict]:
    """Every missile / torpedo / bomb: thermal on the hit detonation (game-weapons) vs on its own death
    explosion (game-fire; what goes off when it is destroyed, e.g. shot on the rack)."""
    out = []
    for iid in sorted(fidx):
        if "template" in iid or not re.match(r"(misl|bomb|gmisl)_", iid):
            continue
        it, m = fidx[iid], missiles.get(iid) or {}
        # game-fire hitExplosion (covers bombs) when present, else the game-weapons missile damage
        he = explosion(it.get("hitExplosion"))
        hit = he["damage"] if he else {k: v for k, v in (m.get("damage") or {}).items() if v}
        death = explosion(it.get("deathExplosion")) or {"damage": {}, "radius": [0, 0]}
        out.append({"id": iid, "name": m.get("name", iid),
                    "size": it.get("size") or 0,
                    "hitThermal": hit.get("thermal", 0), "hitTotal": round(sum(hit.values())),
                    "deathThermal": death["damage"].get("thermal", 0), "deathTotal": round(sum(death["damage"].values())),
                    "deathRadius": death["radius"][1]})
    return out


def ships(data: Path, fidx: dict[str, dict]) -> list[dict]:
    vs = load(data / "game-ships.json")["vehicles"]
    cidx, mnames = comp_index(data), missile_names(data)
    cache: dict[str, dict] = {}
    plan = ship_plan(vs)
    out: list[dict] = []
    for v in vs:
        rid = v["recordName"].split(".")[-1]
        if rid not in plan:
            continue
        parts = []
        for slot, label in SLOTS.items():
            got: dict[str, int] = {}
            gports: dict[str, list[dict] | None] = {}
            for it in (v.get("loadout") or {}).get(slot) or []:
                iid = (it.get("item") or "").lower()
                if iid:
                    got[iid] = got.get(iid, 0) + (it.get("count") or 1)
                    # ports[{name, flags?}] per port (sc-gamedata game-ships, newer dumps); None once any entry lacks it
                    ps = it.get("ports")
                    prev = gports.get(iid, [])
                    gports[iid] = None if prev is None or not isinstance(ps, list) else prev + [
                        {"port": (x.get("name") or "").lower(), "flags": x["flags"] if isinstance(x.get("flags"), list) else None} for x in ps]
            for iid, n in got.items():
                rec = fidx.get(iid)
                if not rec:
                    continue
                if iid not in cache:
                    cache[iid] = item_fire(rec)
                fi = cache[iid]
                if not fi.get("hp"):
                    continue
                cx = cidx.get(iid) or {}
                dur = cx.get("durability") or {}
                sr = dur.get("selfRepair") or {}
                name = cx.get("name") or (mnames.get(iid) or {}).get("name") or ""
                if not name or re.fullmatch(r"[A-Za-z0-9]+(_[A-Za-z0-9]+)+", name):  # placeholder = record id
                    name = pretty(iid)
                parts.append({
                    "id": iid, "slot": slot, "type": label, "name": name, "size": cx.get("size") or (mnames.get(iid) or {}).get("size"),
                    "count": n, "hp": fi["hp"], "mult": fi.get("mult", {}),
                    "ignite": fi["ignite"], "misfire": fi["misfire"],
                    **({"misfireStat": fi["misfireStat"]} if fi.get("misfireStat") else {}),
                    "deathExplosion": fi.get("deathExplosion"),
                    "overheat": fi.get("overheat"), "misfireTemp": fi.get("misfireTemp"), "temperature": fi.get("temperature"),
                    "distortionMax": cx.get("distortionMax"),
                    **({"distortion": {k: dz[k] for k in ("max", "decayDelay", "decayRate", "warningRatio", "powerOnlyAtMax") if k in dz}}
                       if (dz := cx.get("distortion") or {}).get("max") else {}),
                    "selfRepair": {"count": sr["count"], "seconds": sr.get("seconds"), "ratio": sr.get("healthRatio")} if sr.get("count") else None,
                    **({"ports": gports[iid]} if gports.get(iid) else {}),
                })
        if not parts:
            continue
        a = v.get("armor") or {}
        e = {
            "id": rid, "name": plan[rid], "size": v.get("size"), "role": v.get("role"),
            "armor": {"hp": a.get("health") or 0, "deflection": {k: a.get("deflection", {}).get(k, 0) for k in ("physical", "energy")},
                      "mult": {k: a.get("damageMultiplier", {}).get(k, 1) for k in ("physical", "energy")}},
            "shield": round((v.get("totals") or {}).get("shieldHealth") or 0),
            "parts": parts,
        }
        out.append(e)
    return sorted(out, key=lambda s: s["name"])


def ship_name(v: dict) -> str:
    """Display name of a game-ships vehicle. When the record points at a name string the game does not have
    (displayName null but a nameKey, e.g. PTU 5.0.203 ARGO_MPUV_1T -> vehicle_NameARGO_MPUV_Base), a name made from
    the record id ("Argo MPUV 1T") instead of dropping the ship. No nameKey at all = a template / test record: its
    record id comes back, which the callers skip as a placeholder."""
    if v.get("displayName"):
        return v["displayName"]
    rid = v["recordName"].split(".")[-1]
    if not v.get("nameKey"):
        return v.get("name") or rid
    w = rid.split("_")
    return " ".join([w[0].capitalize(), *w[1:]])


def _words(tok: str) -> str:
    """'StealthIndustrial' -> 'Stealth Industrial'."""
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", tok)


def _unique_tags(tags: dict[str, str], full: dict[str, str], keep_empty: bool = False) -> dict[str, str]:
    """Colliding tags (and empty ones, unless keep_empty: the base record, which takes the plain name) fall back to the
    whole record id so every display name stays unique."""
    seen: dict[str, int] = {}
    for t in tags.values():
        seen[t] = seen.get(t, 0) + 1
    return {k: (t if (t or keep_empty) and seen[t] == 1 else full[k]) for k, t in tags.items()}


def ship_fingerprint(v: dict) -> str:
    """Stats that make two same-named ship records different ships: shield / armour / hull, signature, and what is
    fitted (weapons, missiles, bombs, components)."""
    lo, tot = v.get("loadout") or {}, v.get("totals") or {}
    items = {s: sorted(f"{x.get('item')}x{x.get('count') or 1}" for x in lo.get(s) or [])
             for s in ("weapons", "missiles", "bombs", "shields", "powerPlants", "coolers", "quantumDrives", "radars")}
    return json.dumps([tot.get("shieldHealth"), tot.get("shieldRegen"), tot.get("armorHealth"), (v.get("armor") or {}).get("health"),
                       (v.get("hull") or {}).get("health"), v.get("crossSection"), v.get("size"), items], sort_keys=True)


def ship_plan(vehicles: list[dict]) -> dict[str, str]:
    """record id -> display name for every ship record that gets an entry; the three ship bakers (fire, ttk, ordnance)
    share it so a ship has the same name on every page. Records with one display name are grouped by stats
    (ship_fingerprint): identical ones collapse to one (the shortest id), and when the stats differ each variant is kept
    and named after its id suffix, e.g. 'Corsair PYAM Exec (Stealth Industrial)'. Event / display / test records
    (JUNK_SHIP) never get a name of their own when a regular sibling exists."""
    groups: dict[str, list[dict]] = {}
    for v in vehicles:
        rid = v["recordName"].split(".")[-1]
        if v.get("movementClass") != "Spaceship" or SKIP_SHIP.search(rid):
            continue
        name = ship_name(v)
        if not PLACEHOLDER.fullmatch(name):
            groups.setdefault(name, []).append(v)
    plan: dict[str, str] = {}
    for name, vs in groups.items():
        pool = [v for v in vs if not JUNK_SHIP.search(v["recordName"].split(".")[-1])] or vs
        clusters: dict[str, list[str]] = {}
        for v in pool:
            clusters.setdefault(ship_fingerprint(v), []).append(v["recordName"].split(".")[-1])
        reps = sorted((min(ids, key=lambda i: (len(i), i)) for ids in clusters.values()), key=lambda i: (len(i), i))
        if len(reps) == 1:
            plan[reps[0]] = name
            continue
        toks = {r: r.split("_") for r in reps}
        n = 0  # shared leading tokens (case blind)
        while all(len(t) > n for t in toks.values()) and len({t[n].lower() for t in toks.values()}) == 1:
            n += 1
        tags = _unique_tags({r: " ".join(_words(x) for x in t[n:]) for r, t in toks.items()}, {r: r for r in reps}, keep_empty=True)
        for r in reps:
            plan[r] = f"{name} ({tags[r]})" if tags[r] else name  # an empty tag = the base record, the plain name
    return plan


def gun_fingerprint(w: dict) -> str:
    a, m = w.get("ammo") or {}, (w.get("modes") or [{}])[0] or {}
    return json.dumps([w.get("size"), sorted((a.get("damage") or {}).items()), a.get("damagePerShot"), m.get("alpha") or w.get("alpha"),
                       m.get("fireRate") or w.get("fireRate"), m.get("pellets"), m.get("kind"), m.get("dps") or w.get("dps"),
                       w.get("sustainedDps"), w.get("burst"), a.get("penetration"), (a.get("penetrationRadius") or {}).get("near"),
                       w.get("speed"), w.get("range")], sort_keys=True, default=str)


def player_mounts(w: dict) -> int:
    """Ships a gun record is mounted on, counting only records ship_plan can keep (no AI / NPC / unmanned / junk variants)."""
    n = 0
    for m in w.get("mountedOn") or []:
        rid = m.split(".")[-1]
        if not SKIP_SHIP.search(rid) and not JUNK_SHIP.search(rid):
            n += 1
    return n


def gun_plan(ws: list[dict]) -> tuple[dict[str, str], dict[str, str]]:
    """Ship guns (game-weapons shipWeapons) that share a display name: (record stem -> id of the record kept,
    kept record id -> display name). Same name + same stats = one gun (a record mounted on a ship first, then the
    shortest id); same name but different stats = separate guns, the one mounted on most ships keeps the plain name and
    the others get a tag from what differs in their ids ('M9A Cannon (S8)'). *_Dummy / *_LowPoly records are
    stand-ins for their base record. Used by build_fire and build_ttk so a ship's stock guns point at the right record."""
    groups: dict[str, list[dict]] = {}
    for w in ws:
        if w.get("type") != "WeaponGun" or not (w.get("size") or 0) >= 1:
            continue
        rid = w["recordName"].split(".")[-1]
        name = w.get("name") or ""
        if not name or PLACEHOLDER.fullmatch(name) or SKIP_SHIP.search(rid):
            continue
        ammo = w.get("ammo") or {}
        m = (w.get("modes") or [{}])[0] or {}
        beam = m.get("kind") == "beam" and (m.get("dps") or w.get("dps"))
        if not (beam or ((ammo.get("damage") or {}) and (ammo.get("damagePerShot") or sum((ammo.get("damage") or {}).values())))):
            continue
        groups.setdefault(name, []).append(w)
    alias: dict[str, str] = {}
    names: dict[str, str] = {}
    for name, g in groups.items():
        ids = {x["recordName"].split(".")[-1].lower() for x in g}
        stubs = {x["recordName"].split(".")[-1]: GUN_STUB.sub("", x["recordName"].split(".")[-1]).lower() for x in g
                 if GUN_STUB.search(x["recordName"].split(".")[-1]) and GUN_STUB.sub("", x["recordName"].split(".")[-1]).lower() in ids}
        pool = [x for x in g if x["recordName"].split(".")[-1] not in stubs]
        clusters: dict[str, list[dict]] = {}
        for x in pool:
            clusters.setdefault(gun_fingerprint(x), []).append(x)
        reps: list[tuple[dict, list[dict]]] = []
        for members in clusters.values():
            rep = min(members, key=lambda x: (-player_mounts(x), len(x["recordName"]), x["recordName"]))
            reps.append((rep, members))
        reps.sort(key=lambda t: (-player_mounts(t[0]), len(t[0]["recordName"]), t[0]["recordName"]))
        rid_of = lambda x: x["recordName"].split(".")[-1]
        main = rid_of(reps[0][0])
        mtok = {t.lower() for t in main.split("_")}
        tags = {}
        for rep, _ in reps[1:]:
            r = rid_of(rep)
            t = r.split("_")
            uniq = [x for x in t if x.lower() not in mtok]
            if len(uniq) > 1 and uniq[0] == t[0]:
                uniq = uniq[1:]  # drop the manufacturer prefix
            tags[r] = " ".join(_words(x) for x in uniq)
        tags = _unique_tags(tags, {rid_of(rep): rid_of(rep) for rep, _ in reps[1:]})
        for rep, members in reps:
            r = rid_of(rep)
            names[r] = name if r == main else f"{name} ({tags[r]})"
            for x in members:
                alias[stem(x["recordName"])] = r
    # stubs follow their base record
    for g in groups.values():
        for x in g:
            r = x["recordName"].split(".")[-1]
            if stem(x["recordName"]) not in alias and GUN_STUB.search(r):
                base = GUN_STUB.sub("", r).lower()
                if base in alias:
                    alias[stem(x["recordName"])] = alias[base]
    return alias, names


def pretty(iid: str) -> str:
    """radr_gnrp_s03_idris_temp -> 'GNRP S03 Idris' (records without a display name)."""
    w = [x for x in iid.split("_")[1:] if x not in ("temp", "scitem")]
    return " ".join(x.upper() if len(x) <= 4 and not x.isdigit() and x[0] != "s" else x.capitalize() for x in w) or iid


def write_index(channel: str, build: str | None) -> None:
    try:
        rows = {r["id"]: r for r in load(INDEX)}
    except (FileNotFoundError, json.JSONDecodeError, TypeError, KeyError):
        rows = {}
    rows[channel] = {"id": channel, "label": CHANNELS[channel][2], "file": CHANNELS[channel][1], "build": build}
    INDEX.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def guns(data: Path) -> list[dict]:
    """Ship guns (data/game-weapons.json shipWeapons, type WeaponGun): per-hit damage by type for the
    hits-to-kill column. Per hit = ammo damage scaled to the first fire mode's alpha (pellets, multipliers)."""
    try:
        ws = load(data / "game-weapons.json").get("shipWeapons", [])
    except FileNotFoundError:
        return []
    _, names = gun_plan(ws)
    out: list[dict] = []
    for w in ws:
        if w["recordName"].split(".")[-1] not in names:
            continue  # not a gun, or a variant that collapses into one that is kept (gun_plan)
        ammo = w.get("ammo") or {}
        dmg = {k: v for k, v in (ammo.get("damage") or {}).items() if v}
        per = ammo.get("damagePerShot") or sum(dmg.values())
        alpha = ((w.get("modes") or [{}])[0] or {}).get("alpha") or w.get("alpha") or per
        if not dmg or not per or not alpha:
            continue
        scale = alpha / per
        rid = w["recordName"].split(".")[-1]
        e = {"id": rid, "name": names[rid], "size": w["size"], "mfr": w.get("manufacturer"),
             "dmg": {k: round(v * scale, 2) for k, v in dmg.items()},
             "rate": w.get("fireRate"), "pen": ammo.get("penetration"),
             # scatterguns: dmg is the whole shot; each pellet meets the armour deflection on its own
             **({"pellets": p} if (p := ((w.get("modes") or [{}])[0] or {}).get("pellets") or 1) > 1 else {})}
        out.append(e)
    return sorted(out, key=lambda g: (g["size"], g["name"]))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    data_dir, out_name, label = CHANNELS[args.channel]
    data, out = GAMEDATA / data_dir, ROOT / "public" / out_name
    for need in ("game-ships.json", "game-ship-components.json", "game-fire.json", "game-weapons.json"):
        if not (data / need).exists():
            raise SystemExit(f"missing {data / need} — extract the {label} channel in sc-gamedata first")
    build = load(data / "game-ships.json").get("_build")
    fire = load(data / "game-fire.json")
    if fire.get("_build") != build:
        raise SystemExit(f"build mismatch: game-ships {build} vs game-fire {fire.get('_build')}")
    fidx = fire_index(fire)
    doc = {"channel": args.channel, "build": build, "rules": rules(fire["rules"]),
           "explosives": explosives(fidx, missile_names(data)), "guns": guns(data), "ships": ships(data, fidx)}
    out.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"{out.relative_to(ROOT)}: {len(doc['ships'])} ships, {len(doc['explosives'])} explosives, {len(doc['guns'])} guns, "
          f"{out.stat().st_size // 1024} KB ({label} {build})")
    write_index(args.channel, build)


if __name__ == "__main__":
    main()
