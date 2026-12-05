"""Bake public/ordnance.json: missiles/torpedoes, countermeasure ammo and ship signatures for the
Missiles & countermeasures view (ordnance.html).

Sources (sc-gamedata):
- missiles: raw entity records `entities/scitem/ships/weapons/missiles/misl_*.json`
  (SCItemMissileParams.targetingParams + GCSParams + explosion damage)
- countermeasure ammo: `ammoparams/vehicle/*flare*|*chaff*` (CounterMeasureFlareParams / ChaffParams)
- ships: data/game-ships.json (size, bounding box, crossSection, armor signal multipliers, CM loadout)
  + data/game-ship-components.json (em/ir of the default power plants, coolers, shields, QD, radar,
  life support), kept per slot as emParts / irParts
- CM launchers: `entities/scitem/ships/countermeasures/<loadout item>.json` (fire action: fireRate,
  cooldownTime, shotCount, burst/single) -> ship.cml
- missile fire limits: the ship's missile controllers (maxArmedMissiles, launchCooldownTime) and the
  loadout racks' SCItemMissileRackParams.launchDelay (scripts/missile_controllers.py) -> ship.launch

Raw records come from scripts/records.py (a StarBreaker dump in .tmp/records/<channel>/, stamped with its build);
the bake stops when that build is not the datasets' build. sc-gamedata's extracted-data*/libs trees are not read: its
binary no longer refreshes them.

Usage:
  uv run python scripts/records.py --channel ptu && uv run python scripts/build_ordnance.py --channel ptu
                                                               # PTU: sc-gamedata/data-ptu + .tmp/records/ptu -> public/ordnance-ptu.json
  uv run python scripts/build_ordnance.py                       # LIVE: sc-gamedata/data + .tmp/records/live -> public/ordnance.json
  (datasets: cd ../sc-gamedata && make ptu)
Each run also refreshes public/ordnance-channels.json (channel -> file, build) for the page's LIVE/PTU switch.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from missile_controllers import rack_delay, ship_launch  # noqa: E402
from missile_fit import fit as missile_fit  # noqa: E402
from records import records_for  # noqa: E402
from build_fire import ship_plan  # noqa: E402

MIDS: list[str] = []  # baked missile ids, set in main() before ships()

ROOT = Path(__file__).resolve().parent.parent


def find_gamedata() -> Path:
    """$SC_GAMEDATA, else the first sc-gamedata/ beside the repo or any parent (git worktrees sit deeper)."""
    if os.environ.get("SC_GAMEDATA"):
        return Path(os.environ["SC_GAMEDATA"])
    for p in ROOT.parents:
        if (p / "sc-gamedata").is_dir():
            return p / "sc-gamedata"
    return ROOT.parent / "sc-gamedata"


GAMEDATA = find_gamedata()
# Per channel: parsed datasets dir, raw records dir, output file. Set in main() from --channel.
CHANNELS = {
    "live": ("data", "extracted-data", "ordnance.json"),
    "ptu": ("data-ptu", "extracted-data-ptu", "ordnance-ptu.json"),
}
DATA = GAMEDATA / "data"
REC = GAMEDATA / "extracted-data/libs/foundry/records"
OUT = ROOT / "public/ordnance.json"
INDEX = ROOT / "public/ordnance-channels.json"

# AI / template / mission variants share stats with the player ship; keep one per display name.
SKIP_SHIP = re.compile(r"_(AI|PU_AI|EA_AI|Template|Unmanned|Fleetweek|Wreck|Derelict|NPE|Tutorial|Boarding|Hijacked|Piano|Showdown)(_|$)", re.I)
EMIT_SLOTS = ["powerPlants", "coolers", "shields", "quantumDrives", "radars", "lifeSupport"]
# Optional modules that add a missile rack the stock ship does not mount: ship id -> (module name, rack record).
# Baked as that ship's ordnance (missiles / fits / rack delay) and flagged in ship.optional, so the page can say it
# is not the stock loadout. Idris nose: the P ships with an empty hardpoint_nose_railgun; the HMF-T12 "Hammerfall"
# launcher (item_NameBEHR_TorpedoLauncher_S10, 20x S12 torpedoes) is a purchasable AEGS_Idris_Nose module.
HAMMERFALL = ('HMF-T12 "Hammerfall" Torpedo Launcher', "mrck_s10_aegs_idris_nose_s12_torpedo")
OPTIONAL_RACKS: dict[str, tuple[str, str]] = {
    "AEGS_Idris_P": HAMMERFALL,
    "AEGS_Idris_P_Collector_Military": HAMMERFALL,
}


def load(p: Path):
    return json.loads(p.read_text())


def name_strings() -> dict[str, str]:
    try:
        d = load(DATA / "game-weapons.json")
    except FileNotFoundError:
        return {}
    return {m["recordName"].split(".")[-1].lower(): m["name"] for m in d.get("missiles", [])}


def missiles() -> list[dict]:
    names = name_strings()
    out = []
    for f in sorted((REC / "entities/scitem/ships/weapons/missiles").glob("misl_*.json")):
        if "template" in f.stem:
            continue
        rv = load(f)["_RecordValue_"]
        comps = rv.get("Components", [])
        mp = next((c for c in comps if c.get("_Type_") == "SCItemMissileParams"), None)
        att = next((c for c in comps if c.get("_Type_") == "SAttachableComponentParams"), None)
        if not mp or not mp.get("targetingParams"):
            continue
        t, g, ex = mp["targetingParams"], mp["GCSParams"], mp["explosionParams"]
        size = att["AttachDef"].get("Size", 0) if att else 0
        dmg = {k[6:].lower(): v for k, v in ex["damage"].items() if k.startswith("Damage") and v}
        out.append({
            "id": f.stem,
            "name": names.get(f.stem, f.stem),
            "size": size,
            "kind": "torpedo" if size >= 6 else "missile",
            "signal": t["trackingSignalType"],          # Infrared | Electromagnetic | CrossSection
            "signalMin": t["trackingSignalMin"],
            "amplifier": t["lockSignalAmplifier"],
            "minRatioForLock": t["minRatioForLock"],
            "lockTime": t["lockTime"],
            "lockAngle": t["lockingAngle"],
            "lockRangeMin": t["lockRangeMin"],
            "lockRangeMax": t["lockRangeMax"],
            "resolutionRadius": t["lockResolutionRadius"],
            "resolutionFalloff": t["lockResolutionFalloffPower"],
            "resilienceMin": t["signalResilienceMin"],
            "resilienceMax": t["signalResilienceMax"],
            "maxTimesCanMiss": t["maxTimesCanMiss"],
            "lockIncreaseRate": t.get("lockIncreaseRate"),   # meaning unconfirmed (0.6-4.0)
            "lockDecreaseRate": t.get("lockDecreaseRate"),   # 9999 on every missile: lock collapses at once
            "safetyDistance": mp.get("explosionSafetyDistance"),
            "igniteTime": mp.get("igniteTime"),
            "speed": g["linearSpeed"],
            "turnRate": g["interceptPhase"]["angularSpeed"],
            "terminalTurnRate": g["terminalPhase"]["angularSpeed"],
            "terminalTime": g["terminalPhaseEngagementTime"],
            "terminalAngle": g["terminalPhaseEngagementAngle"],
            "lifetime": mp["maxLifetime"],
            "armTime": mp["armTime"],
            "damage": dmg,
            "damageTotal": round(sum(dmg.values())),
            "blastRadius": ex["maxRadius"],
        })
    return out


def countermeasures() -> list[dict]:
    out = []
    for f in sorted((REC / "ammoparams/vehicle").glob("*.json")):
        if not re.search(r"flare|chaff", f.stem) or "vehiclecountermeasure" in f.stem:
            continue
        rv = load(f)["_RecordValue_"]
        tp = (rv.get("projectileParams") or {}).get("typeParams") or {}
        typ = tp.get("_Type_", "")
        if typ not in ("CounterMeasureFlareParams", "CounterMeasureChaffParams"):
            continue
        cid = rv.get("_RecordName_", f.stem).split(".")[-1] if "_RecordName_" in rv else f.stem.replace("ammoparams.", "")
        cid = f.stem.replace("ammoparams.", "")
        chaff = typ.endswith("ChaffParams")
        e = {
            "id": cid,
            "type": "noise" if chaff else "decoy",
            "speed": rv["speed"],
            "lifetime": rv["lifetime"],
            "inheritVelocity": rv.get("inheritVelocity", 1.0),
            "ir": [tp["StartInfrared"], tp["EndInfrared"]],
            "em": [tp["StartElectromagnetic"], tp["EndElectromagnetic"]],
            "cs": [tp["StartCrossSection"], tp["EndCrossSection"]],
        }
        # second signature set on the ammo's radar object (order IR, EM, CS); which one the seeker reads is unknown
        bs = (((rv.get("radarObjectParams") or {}).get("radarProperties") or {}).get("baseSignatureParams") or {}).get("signatures")
        if bs and len(bs) >= 3:
            e["base"] = {"ir": bs[0], "em": bs[1], "cs": bs[2]}
        if chaff:
            e["cloudRadius"] = tp["radiusRange"]["maximum"]
            e["cloudDelay"] = tp["volumeSpawnDelay"]
            e["cloudLifetime"] = tp["volumeLifetime"]
        out.append(e)
    return out


def missile_loadout(v: dict) -> list[dict]:
    """Default ordnance on the ship's racks, merged per missile id (lower-case = missile record stem)."""
    got: dict[str, int] = {}
    for m in v["loadout"].get("missiles") or []:
        mid = (m.get("item") or "").lower()
        if mid:
            got[mid] = got.get(mid, 0) + (m.get("count") or 1)
    return [{"id": k, "count": n} for k, n in got.items()]


def fire_action(o):
    """First SWeaponActionFire{Burst,Single}Params anywhere in a launcher record."""
    if isinstance(o, dict):
        if str(o.get("_Type_", "")).startswith("SWeaponActionFire") and "fireRate" in o:
            return o
        o = list(o.values())
    if isinstance(o, list):
        for v in o:
            r = fire_action(v)
            if r:
                return r
    return None


def launcher(c: dict) -> dict | None:
    """Fire data for one loadout countermeasure launcher (entities/scitem/ships/countermeasures/<item>.json).
    Whether paired launchers fire together or alternate is not in the records."""
    f = REC / "entities/scitem/ships/countermeasures" / f"{(c.get('item') or '').lower()}.json"
    if not f.exists():
        return None
    a = fire_action(load(f)["_RecordValue_"])
    if not a:
        return None
    single = a["_Type_"] == "SWeaponActionFireSingleParams"
    sp = ((a.get("launchParams") or {}).get("spreadParams")) or {}
    return {
        "ammo": c.get("ammo"),
        "launchers": c.get("count") or 1,
        "capacity": c.get("capacity") or 0,
        "fireRate": a.get("fireRate") or 0,
        "cooldown": 0 if single else (a.get("cooldownTime") or 0),
        "shotCount": 1 if single else (a.get("shotCount") or 1),
        "mode": "single" if single else "burst",
        "spread": [sp.get("min", 0), sp.get("max", 0)],
    }


def rack_default_missiles(rack: str) -> list[dict]:
    """Missiles a rack record carries by default (its SEntityComponentDefaultLoadoutParams), merged per missile id."""
    hits = list((REC / "entities/scitem/ships/missile_racks").rglob(f"{rack.lower()}.json"))
    got: dict[str, int] = {}
    for ref in re.findall(r"weapons/missiles/(misl_[a-z0-9_]+)\.json", hits[0].read_text() if hits else "", re.I):
        got[ref.lower()] = got.get(ref.lower(), 0) + 1
    return [{"id": k, "count": n} for k, n in got.items() if k in MIDS]


def optional_rack(rid: str, e: dict) -> None:
    """Add an OPTIONAL_RACKS module to a baked ship: its default missiles, what its slots accept, its launch delay."""
    name, rack = OPTIONAL_RACKS[rid]
    load_ = rack_default_missiles(rack)
    if not load_:
        print(f"warning: {rid}: optional rack {rack} not found or empty in this channel; skipped", file=sys.stderr)
        return
    own = {x["id"]: x["count"] for x in e["missiles"]}
    fits = {f["id"]: f["slots"] for f in e["fits"]}
    for x in load_:
        own[x["id"]] = own.get(x["id"], 0) + x["count"]
    for f in missile_fit(REC, "", MIDS, [rack]):
        fits[f["id"]] = fits.get(f["id"], 0) + f["slots"]
    for k, n in own.items():
        fits[k] = max(fits.get(k, 0), n)
    e["missiles"] = [{"id": k, "count": n} for k, n in own.items()]
    e["fits"] = [{"id": k, "slots": n} for k, n in fits.items()]
    d = rack_delay(REC, rack)
    if e.get("launch") and d is not None:
        e["launch"]["rackDelay"] = d if e["launch"]["rackDelay"] is None else min(d, e["launch"]["rackDelay"])
    e["optional"] = {"name": name, "rack": rack}


def launch_limits(rid: str, v: dict) -> dict | None:
    """{missile, torpedo, rackDelay}: missile / torpedo controller limits (maxArmed per volley, cooldown s) and the
    shortest launchDelay among the loadout's missile racks (s between missiles inside one volley)."""
    ctl = ship_launch(REC, rid)
    if not ctl:
        return None
    racks = {m.get("rack") for m in v["loadout"].get("missiles") or [] if m.get("rack")}
    delays = [d for d in (rack_delay(REC, r) for r in racks) if d is not None]
    return {**ctl, "rackDelay": min(delays) if delays else None}


def fits_for(rid: str, loadout: list[dict]) -> list[dict]:
    got = {f["id"]: f["slots"] for f in missile_fit(REC, rid, MIDS)}
    for x in loadout:
        got[x["id"]] = max(got.get(x["id"], 0), x["count"])
    return [{"id": i, "slots": n} for i, n in got.items()]


def ships() -> list[dict]:
    vs = load(DATA / "game-ships.json")["vehicles"]
    comps = load(DATA / "game-ship-components.json")
    idx = {}
    for v in comps.values():
        if isinstance(v, list):
            for x in v:
                if isinstance(x, dict) and "recordName" in x:
                    idx[x["recordName"].split(".")[-1]] = x
    plan = ship_plan(vs)  # record id -> display name, shared with build_fire / build_ttk
    out: list[dict] = []
    for v in vs:
        rid = v["recordName"].split(".")[-1]
        if rid not in plan or not v.get("loadout"):  # no loadout = a probe / sentry record, not a ship
            continue
        if not v.get("crossSection"):
            if not ((v.get("armor") or {}).get("health") or (v.get("totals") or {}).get("shieldHealth")):
                continue  # no signature and nothing to shoot at: a mission prop / sentry, not a flyable ship
            # no signature box in the dump (Intrepid, Golem, Syulen, Starlancer, Hull A ...): still baked, cs null, so the
            # launch limits / fits reach the TTK page; the missile lock model has no cross section for it
            print(f"warning: {rid}: no crossSection in the dump; baked with cs null", file=sys.stderr)
        em = ir = 0.0
        em_parts = {k: 0.0 for k in EMIT_SLOTS}
        ir_parts = {k: 0.0 for k in EMIT_SLOTS}
        for slot in EMIT_SLOTS:
            for it in v["loadout"].get(slot) or []:
                x = idx.get(it["item"])
                if x:
                    n = it.get("count") or 1
                    em_parts[slot] += (x.get("em") or 0) * n
                    ir_parts[slot] += (x.get("ir") or 0) * n
        em, ir = sum(em_parts.values()), sum(ir_parts.values())
        fl = v.get("flight") or {}
        cml = [x for x in (launcher(c) for c in v["loadout"].get("countermeasures") or [] if c.get("ammo")) if x]
        sig = (v.get("armor") or {}).get("signals") or {}
        cms = [{"ammo": c.get("ammo"), "count": (c.get("capacity") or 0) * (c.get("count") or 1)}
               for c in v["loadout"].get("countermeasures") or [] if c.get("ammo")]
        e = {
            "id": rid,
            "name": plan[rid],
            "size": v.get("size"),
            "role": v.get("role"),
            "bbox": v.get("boundingBox"),
            "cs": v.get("crossSection") or None,
            "em": round(em),
            "ir": round(ir),
            "mult": {"ir": sig.get("signalInfrared", 1), "em": sig.get("signalElectromagnetic", 1),
                     "cs": sig.get("signalCrossSection", 1)},
            "cm": cms,
            # per-slot subtotals (sum = em / ir); lets the model drop the QD in SCM, shields in NAV
            "emParts": {k: round(x, 2) for k, x in em_parts.items()},
            "irParts": {k: round(x, 2) for k, x in ir_parts.items()},
            "cml": cml,
            "launch": launch_limits(rid, v),
            "turn": {"pitch": fl.get("pitch"), "yaw": fl.get("yaw"), "roll": fl.get("roll")},
            "scm": (v.get("flight") or {}).get("scmSpeed"),
            "shield": round((v.get("totals") or {}).get("shieldHealth") or 0),
            "armor": round((v.get("totals") or {}).get("armorHealth") or 0),
            "missiles": missile_loadout(v),
            # missiles the default racks accept (sub-type + size per slot), with slot counts; default loadout always included
            "fits": fits_for(rid, missile_loadout(v)),
        }
        if rid in OPTIONAL_RACKS:
            optional_rack(rid, e)
        out.append(e)
    return sorted(out, key=lambda s: s["name"])


def write_index(channel: str, build: str | None) -> None:
    """public/ordnance-channels.json: [{id, label, file, build}], one row per baked channel."""
    try:
        rows = {r["id"]: r for r in load(INDEX)}
    except (FileNotFoundError, json.JSONDecodeError, TypeError, KeyError):
        rows = {}
    rows[channel] = {"id": channel, "label": channel.upper(), "file": CHANNELS[channel][2], "build": build}
    INDEX.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def main() -> None:
    global DATA, REC, OUT
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    data_dir, _, out_name = CHANNELS[args.channel]
    DATA = GAMEDATA / data_dir
    OUT = ROOT / "public" / out_name
    for need in (DATA / "game-ships.json", DATA / "game-ship-components.json"):
        if not need.exists():
            raise SystemExit(f"missing {need} — extract the {args.channel.upper()} channel first (see --help)")
    build = load(DATA / "game-ships.json").get("_build")
    # raw records of the same build as the datasets (scripts/records.py), never sc-gamedata's leftover libs/ trees
    REC = records_for(args.channel, build)
    global MIDS
    mis = missiles()
    MIDS = [x["id"] for x in mis]
    data = {"channel": args.channel, "build": build, "missiles": mis, "countermeasures": countermeasures(), "ships": ships()}
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    print(f"{OUT.relative_to(ROOT)}: {len(data['missiles'])} missiles, {len(data['countermeasures'])} CM ammo, "
          f"{len(data['ships'])} ships, {OUT.stat().st_size // 1024} KB ({args.channel.upper()} {build})")
    write_index(args.channel, build)


if __name__ == "__main__":
    main()
