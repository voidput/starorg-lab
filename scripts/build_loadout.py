"""Bake public/loadout.json: ships, their slots and the item catalogue for the loadout workbench (loadout.html) and
every page that reads a build (src/build/: TTK, stealth, crafting, ranking). The only per-ship and per-item stats bake:
other pages read it instead of baking their own copies (docs/plans/specs/loadout-workbench.md).

Sources: parsed sc-gamedata datasets only, so CI can bake from a published voidput/sc-gamedata-dumps tag, plus one
fetched snapshot the dumps do not carry:
- data/game-ships.json: vehicles (identity, stock loadout per category with ports[] {name, flags}, gun stations,
  missile racks), armour signals, cross section, totals (byStateEstimate), flight, power pools
- data/game-ship-components.json: power plants, coolers, shields, quantum drives, radars, life support, quantum
  enforcement, jump drives, fuel tanks; weapons (signature + power fields only: gun stats are in ttk.json)
- data/game-item-obtain.json: crafting blueprints and loot rows per item (pool filters)
- data/game-fire.json: network (default power distribution, max power-to-coolant ratio)
- data/uex-item-prices.json (LIVE, optional): "sold somewhere" per item. Missing (CI: the dumps carry none) = the
  store pool already baked in public/loadout.json is kept, as build_map.py keeps map-uex.json.
- scripts/data/loadout-ports(-ptu).json (scripts/build_ports.py, needs the installed game, so CI uses the
  committed file): slot size limits, the items a gun or missile slot takes, and each ship's engine segments. When it is
  from another build the doc says so in portsBuild.
Ship and gun ids come from build_fire.ship_plan / gun_plan so they match ttk.json; missile ids are ttk.json's.

Slot keys (frozen: links and other pages join on them):
- components: `<cat>:<port name>`, port name lower case (unique per ship: one port per entry, 0 repeats)
- guns: `gun:<station port>#<n>`, n = 1.. per station port in loadout order (a multi-gun turret shares a port)
- other station weapons (tractor beams, mining lasers, EMP): `tool:<station port>#<n>`
- missiles: `msl:<rack record id>#<n>`, n = 1.. per rack record in loadout order
until the extractor publishes one path per port (spec data gap 2).

Flight: the dataset's flight.boost block (afterburnerNew) and the times to full speed (speedProfile) are new-model
fields while the game's enableNewModel flag is false; they are carried under flight.unconfirmed only (spec gap 8).

Usage:
  uv run python scripts/build_loadout.py                  # LIVE -> public/loadout.json
  uv run python scripts/build_loadout.py --channel ptu    # PTU  -> public/loadout-ptu.json
Refuses to write when the dumps' build differs from public/ttk(-ptu).json's (the page loads both).
Each run also refreshes public/loadout-channels.json.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from build_fire import GAMEDATA, ROOT, gun_plan, load, ship_plan, stem

CHANNELS = {
    "live": ("data", "loadout.json", "LIVE"),
    "ptu": ("data-ptu", "loadout-ptu.json", "PTU"),
}
TTK = {"live": "ttk.json", "ptu": "ttk-ptu.json"}
PORTS = {"live": "loadout-ports.json", "ptu": "loadout-ports-ptu.json"}
INDEX = ROOT / "public/loadout-channels.json"

# slot category -> (game-ships loadout key, game-ship-components key, swappable in the workbench at all)
COMPONENTS = {
    "pp": ("powerPlants", "powerPlants", True),
    "cool": ("coolers", "coolers", True),
    "shd": ("shields", "shields", True),
    "qd": ("quantumDrives", "quantumDrives", True),
    "rad": ("radars", "radars", True),
    "ls": ("lifeSupport", "lifeSupport", False),
    "qe": ("quantumEnforcement", "quantumEnforcement", False),
    "jd": ("jumpDrives", "jumpDrives", False),
    "ft": ("fuelTanks", "fuelTanks", False),
    "qft": ("quantumFuelTanks", "quantumFuelTanks", False),
}
# categories whose whole catalogue is baked (swap candidates); the rest carry only the items some ship has as stock
FULL_CATALOGUE = {"pp", "cool", "shd", "qd", "rad", "ls", "qe", "jd"}
# category stats copied as the dataset names them
STATS = {
    "pp": ("powerOutput",),
    "cool": ("coolantOutput",),
    "shd": ("MaxShieldHealth", "MaxShieldRegen", "DamagedRegenDelay", "DownedRegenDelay"),
    "qd": ("driveSpeed", "stageOneAccelRate", "stageTwoAccelRate", "spoolUpTime", "cooldownTime", "quantumFuelRequirement"),
    "rad": ("cooldownTime",),
    "ls": ("lifeSupportOutput",),
    "qe": ("radiusMeters", "jammerRange", "chargeTimeSecs", "cooldownTimeSecs"),
    "jd": ("tunnelMaxSpeed", "fuelUsageEfficiencyMultiplier"),
    "ft": ("standardCargoUnits",),
    "qft": ("standardCargoUnits",),
}
DETECT = ("ir", "em", "cs", "db", "rs")
FLIGHT_PLAIN = ("scmSpeed", "maxSpeed", "boostSpeedForward", "boostSpeedBackward", "pitch", "yaw", "roll")
TOTALS = ("cargoScu", "quantumFuel", "fuel", "powerOutput", "thrustMain", "thrustRetro", "thrustManeuver",
          "shieldHealth", "shieldRegen", "armorHealth")


def flags_locked(flags) -> tuple[bool, bool]:
    """(locked, flagsKnown) from a port's flags: no flags at all = locked and unknown (spec); any *uneditable* flag =
    locked; an edit token (editable, $editable, £editable, swaponly, a typo like eneditable) = editable. Flags with no
    edit token at all (only invisible, left, ...) say nothing about editability either: locked and unknown, like none."""
    fl = [str(f).lower() for f in flags] if isinstance(flags, list) else []
    if any("uneditable" in f for f in fl):
        return True, True
    if any("editable" in f or "swaponly" in f for f in fl):
        return False, True
    return True, False


def bands(x: dict) -> list[dict] | None:
    b = x.get("powerBands")
    return [{"start": y["start"], "mod": y["modifier"], **({} if y.get("registered") else {"unreg": True})} for y in b] if b else None


def base_item(x: dict, iid: str) -> dict:
    """Fields every catalogue item carries: identity, signature, power and health."""
    out = {"id": iid, "name": x.get("name") or iid, "size": x.get("size"), "grade": x.get("grade"), "mfr": x.get("manufacturer"),
           "em": x.get("em") or 0, "ir": x.get("ir") or 0}
    if x.get("health"):
        out["health"] = x["health"]
    if x.get("power") is not None:
        out["power"] = x["power"]
    if x.get("powerMin") is not None:
        out["powerMin"] = round(x["powerMin"], 4)
    if b := bands(x):
        out["bands"] = b
    if x.get("powerPriority") is not None:
        out["prio"] = x["powerPriority"]
    return out


def comp_item(cat: str, x: dict) -> dict:
    out = base_item(x, x["recordName"].split(".")[-1])
    st = x.get("stats") or {}
    if s := {k: st[k] for k in STATS.get(cat, ()) if st.get(k) is not None}:
        out["stats"] = s
    if cat == "rad":
        by = (x.get("detail") or {}).get("signatureDetectionByType") or {}
        out["detect"] = {t: {"s": by[t].get("sensitivity"), "p": by[t].get("piercing")} for t in DETECT if t in by}
    if cat == "qe" and x.get("kind"):
        out["kind"] = x["kind"]
    return out


def pools(obtain: dict, item_id: str) -> dict:
    """Pool flags from game-item-obtain: craft = blueprint record id, loot = a loot / worn-by / contract / Wikelo row."""
    o = obtain.get(item_id) or obtain.get(item_id.lower()) or {}
    out: dict = {}
    if bp := o.get("blueprints"):
        out["craft"] = (bp[0].get("recordName") or "").split(".")[-1]
    if any(o.get(k) for k in ("loot", "wornBy", "contractAwards", "wikelo")):
        out["loot"] = True
    return out


def store_ids(data: Path, comps: dict[str, dict], prev: dict) -> tuple[set[str], str]:
    """Item ids sold somewhere (UEX snapshot, price_buy > 0, joined on the component's uuid). No snapshot = the ids the
    previous bake marked, so a CI bake from the dumps keeps them."""
    p = data / "uex-item-prices.json"
    if not p.exists():
        kept = {it["id"] for xs in (prev.get("items") or {}).values() for it in xs if (it.get("pool") or {}).get("store")}
        return kept, prev.get("storeSource") or ""
    u = load(p)
    uuids = {r["item_uuid"] for r in u.get("prices") or [] if r.get("item_uuid") and (r.get("price_buy") or 0) > 0}
    return {iid for iid, x in comps.items() if x.get("id") in uuids}, f"{u.get('_source', 'UEX')} {u.get('_fetched', '')}".strip()


def flight(v: dict) -> dict | None:
    f = v.get("flight")
    if not f:
        return None
    out: dict = {k: f[k] for k in FLIGHT_PLAIN if f.get(k) is not None}
    if bc := f.get("boostCapacitor"):
        out["boostTank"] = {"max": bc.get("max"), "regen": bc.get("regenPerSecond"), "regenDelay": bc.get("regenDelay")}
    # new-model blocks (afterburnerNew, speedProfile): enableNewModel is false on LIVE and PTU; the legacy afterburner
    # block is not published (spec gap 8). Carried apart so no page shows them as plain game data.
    unc: dict = {"source": "afterburnerNew + speedProfile (new flight model; enableNewModel false)"}
    if b := f.get("boost"):
        unc["boost"] = b
    for k in ("positiveLinearTimeToFullSpeed", "negativeLinearTimeToFullSpeed"):
        if f.get(k):
            unc[k] = f[k]
    if len(unc) > 1:
        out["unconfirmed"] = unc
    return out


def ships(vehicles: list[dict], comps: dict[str, tuple[str, dict]], galias: dict[str, str], malias: dict[str, str]) -> list[dict]:
    plan = ship_plan(vehicles)
    out: list[dict] = []
    for v in vehicles:
        rid = v["recordName"].split(".")[-1]
        if rid not in plan:
            continue
        lo = v.get("loadout") or {}
        slots: list[dict] = []
        for cat, (lkey, _, swappable) in COMPONENTS.items():
            for e in lo.get(lkey) or []:
                item = e.get("item") or ""
                c = comps.get(item.lower())
                iid = c[1]["recordName"].split(".")[-1] if c else item
                for p in e.get("ports") or [{"name": f"{item.lower()}#{i + 1}"} for i in range(e.get("count") or 1)]:
                    locked, known = flags_locked(p.get("flags"))
                    slots.append({"key": f"{cat}:{p['name'].lower()}", "cat": cat, "port": p["name"], "size": e.get("size"),
                                  "stock": iid, "count": 1, "locked": locked or not swappable, "flagsKnown": known,
                                  **({"flags": p["flags"]} if p.get("flags") else {})})
        n: dict[str, int] = {}
        for e in lo.get("weapons") or []:
            item = e.get("item") or ""
            gid = galias.get(item.lower())
            cat = "gun" if gid else "tool"
            ports, stns = e.get("ports") or [], e.get("stations") or []
            for i in range(e.get("count") or 1):
                stn = stns[i] if i < len(stns) else {}
                sp = (stn.get("port") or "unknown").lower()
                n[f"{cat}:{sp}"] = n.get(f"{cat}:{sp}", 0) + 1
                p = ports[i] if i < len(ports) else {}
                locked, known = flags_locked(p.get("flags"))
                slots.append({"key": f"{cat}:{sp}#{n[f'{cat}:{sp}']}", "cat": cat, "port": p.get("name"), "size": e.get("size"),
                              "stock": gid or item, "count": 1, "locked": locked or cat == "tool", "flagsKnown": known,
                              "station": stn.get("port"), "control": stn.get("control"),
                              **({"flags": p["flags"]} if p.get("flags") else {}), **({"mount": e["mount"]} if e.get("mount") else {})})
        for e in lo.get("missiles") or []:
            item, rack = e.get("item") or "", e.get("rack") or "unknown"
            ports = e.get("ports") or []
            for i in range(e.get("count") or 1):
                k = f"msl:{rack.lower()}"
                n[k] = n.get(k, 0) + 1
                p = ports[i] if i < len(ports) else {}
                locked, known = flags_locked(p.get("flags"))
                slots.append({"key": f"{k}#{n[k]}", "cat": "msl", "port": p.get("name"), "size": e.get("size"),
                              "stock": malias.get(item.lower(), item), "count": 1, "locked": locked, "flagsKnown": known,
                              "rack": rack, **({"flags": p["flags"]} if p.get("flags") else {})})
        a, tot = v.get("armor") or {}, v.get("totals") or {}
        sig = a.get("signals") or {}
        online = (tot.get("byStateEstimate") or {}).get("Online") or {}
        # what the listed items do not explain (thruster EM: stealth-detection gap 4)
        listed = {"em": 0.0, "ir": 0.0, "powerDraw": 0.0}
        for s in slots:
            c = comps.get(str(s["stock"]).lower())
            if c:
                listed["em"] += c[1].get("em") or 0
                listed["ir"] += c[1].get("ir") or 0
                listed["powerDraw"] += c[1].get("power") or 0
        e = {
            "id": rid, "name": plan[rid], "size": v.get("size"), "role": v.get("role"), "career": v.get("career"),
            "mfr": v.get("manufacturer"), "movementClass": v.get("movementClass"), "crew": v.get("crewSize"),
            "slots": slots,
            "pools": {**({"WeaponGun": pp} if (pp := (v.get("powerPools") or {}).get("WeaponGun")) else {}),
                      **({"dynamic": d} if (d := v.get("dynamicPowerPools")) else {})},
            "flight": flight(v),
            "signature": {"cs": v.get("crossSection"),
                          "mult": {"em": sig.get("signalElectromagnetic", 1), "ir": sig.get("signalInfrared", 1), "cs": sig.get("signalCrossSection", 1)},
                          "online": {k: online[k] for k in ("em", "ir", "powerDraw") if k in online} or None,
                          "unattributed": {k: round(online[k] - listed[k], 3) for k in ("em", "ir", "powerDraw") if k in online} or None},
            "armor": {"health": a.get("health") or 0},
            "hull": {"health": (v.get("hull") or {}).get("health"), "vitalMin": (v.get("hull") or {}).get("vitalHealthMin")},
            "shieldFaces": (v.get("shieldEmitter") or {}).get("faceType"),
            "totals": {k: tot[k] for k in TOTALS if tot.get(k) is not None},
        }
        out.append(e)
    return sorted(out, key=lambda s: s["name"])


def catalogue(comp_doc: dict, ship_list: list[dict], galias: dict[str, str], obtain: dict, store: set[str]) -> dict[str, list[dict]]:
    stock_n: dict[str, int] = {}
    for s in ship_list:
        for iid in {x["stock"] for x in s["slots"]}:
            stock_n[iid] = stock_n.get(iid, 0) + 1
    items: dict[str, list[dict]] = {}
    for cat, (_, ckey, _) in COMPONENTS.items():
        rows = []
        for x in comp_doc.get(ckey) or []:
            iid = x["recordName"].split(".")[-1]
            if not (stock_n.get(iid) or (cat in FULL_CATALOGUE and not x.get("isTemplate"))):
                continue
            it = comp_item(cat, x)
            it["pool"] = {**pools(obtain, iid), **({"stock": stock_n[iid]} if stock_n.get(iid) else {}), **({"store": True} if iid in store else {})}
            rows.append(it)
        items[cat] = sorted(rows, key=lambda r: (r["size"] or 0, r["name"], r["id"]))
    # guns and tools (tractor beams, mining lasers, EMP devices): signature / power only (damage, DPS and capacitors of
    # guns are in ttk.json under the same ids)
    weapons = {}
    for x in (comp_doc.get("weapons") or []) + (comp_doc.get("emp") or []):
        rid = x["recordName"].split(".")[-1]
        iid = galias.get(stem(x["recordName"]), rid)
        if iid in weapons and iid != rid:
            continue  # a collapsed duplicate of a kept gun record
        if x.get("isTemplate") and not stock_n.get(iid):
            continue
        w = base_item(x, iid)
        w["pool"] = {**pools(obtain, iid), **({"stock": stock_n[iid]} if stock_n.get(iid) else {}), **({"store": True} if iid in store else {})}
        weapons[iid] = w
    items["gun"] = sorted(weapons.values(), key=lambda r: (r["size"] or 0, r["name"], r["id"]))
    return items


def network(fire: dict) -> dict:
    n = fire.get("network") or {}
    return {k: n[k] for k in ("defaultPowerDistribution", "maxPowerToCoolantRatio", "powerModifiers") if k in n}


def merge_ports(channel: str, doc: dict) -> int:
    """Add scripts/build_ports.py's limits, item lists and engine segments to the doc; ships with engine segments."""
    p = ROOT / "scripts/data" / PORTS[channel]
    extra = load(p) if p.exists() else {}
    if not extra:
        print(f"  note: no {p.name}: no slot limits or engine segments baked")
        return 0
    if extra["build"] != doc["build"]:
        # limits rarely move between builds: the last known ones beat none, and the page names their build
        print(f"  note: {p.name} is {extra['build']}, not {doc['build']}: run scripts/build_ports.py on a machine with the game")
        doc["portsBuild"] = extra["build"]
    doc["fits"] = extra["fits"]
    bespoke = set(extra["bespoke"])
    for xs in doc["items"].values():
        for x in xs:
            if x["id"] in bespoke:
                x["bespoke"] = True
    n = 0
    for s in doc["ships"]:
        e = extra["ships"].get(s["id"]) or {}
        if e.get("engine"):
            s["pools"]["engine"] = e["engine"]
            n += 1
        for x in s["slots"]:
            x.update((e.get("slots") or {}).get(x["key"]) or {})
    return n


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
    for need in ("game-ships.json", "game-ship-components.json", "game-weapons.json", "game-item-obtain.json", "game-fire.json"):
        if not (data / need).exists():
            raise SystemExit(f"missing {data / need} — extract the {label} channel in sc-gamedata first")
    sdoc = load(data / "game-ships.json")
    build = sdoc.get("_build")
    tp = ROOT / "public" / TTK[args.channel]
    ttk = load(tp) if tp.exists() else {}
    if ttk.get("build") != build:
        raise SystemExit(f"build mismatch: dumps {build} vs {tp.name} {ttk.get('build')} — bake ttk from the same dumps first "
                         "(the page loads both and joins guns and missiles on their ids)")
    comp_doc = load(data / "game-ship-components.json")
    comps: dict[str, tuple[str, dict]] = {}
    for k, xs in comp_doc.items():
        if isinstance(xs, list):
            for x in xs:
                if isinstance(x, dict) and "recordName" in x:
                    comps[stem(x["recordName"])] = (k, x)
    galias, _ = gun_plan(load(data / "game-weapons.json").get("shipWeapons", []))
    malias = {m["id"].lower(): m["id"] for m in ttk.get("missiles") or []}
    sh = ships(sdoc["vehicles"], comps, galias, malias)
    prev = load(out) if out.exists() else {}
    store, store_src = store_ids(data, {x["recordName"].split(".")[-1]: x for _, x in comps.values()}, prev)
    obtain = load(data / "game-item-obtain.json").get("items") or {}
    items = catalogue(comp_doc, sh, galias, obtain, store)
    doc = {"channel": args.channel, "build": build, "storeSource": store_src or None, "network": network(load(data / "game-fire.json")),
           "items": items, "ships": sh}
    engines = merge_ports(args.channel, doc)
    text = json.dumps(doc, separators=(",", ":"))
    if not out.exists() or out.read_text() != text:
        out.write_text(text)
    n_slots = sum(len(s["slots"]) for s in sh)
    print(f"{out.relative_to(ROOT)}: {len(sh)} ships, {n_slots} slots, "
          f"{', '.join(f'{len(v)} {k}' for k, v in items.items())}; store pool {sum(1 for v in items.values() for x in v if x['pool'].get('store'))}, "
          f"{engines} with engine segments, {out.stat().st_size // 1024} KB ({label} {build})")
    write_index(args.channel, build)


if __name__ == "__main__":
    main()
