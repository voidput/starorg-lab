"""Bake public/rrr.json: what a repair / rearm / refuel (RRR) of each ship takes in cargo space, and the ships
that offer those services to ships landed on them (RRR calculator, rrr.html).

Sources, all sc-gamedata datasets of one build (no raw records):
- public/ttk(-ptu).json (bake it first): the ship list with size and role. Its build must equal the datasets'.
- data/game-ships.json: services (ShipServicesProviderParams, the carriers), totals.cargoScu / fuel / quantumFuel,
  repair.hullHealth, loadout.missiles / countermeasures / weapons.
- data/game-salvage.json repairServices: commodityToHitPoints of the carriers' repair service (RMC).
- data/game-ammo.json: resource + conversionMicroScu of every round (decoys, noise, ballistic ammo). Ballistic
  rounds are kept per resource (ShipAmmoSize1..N, the "Ship Ammunition - Size N" commodities).
- data/game-ordnance.json missiles / bombs: volumeMicroScu, the item's storage volume (missiles have no
  conversion rate).
- data/game-weapons.json shipWeapons: ammoCapacity and the round each gun fires.

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata).

Usage:
  uv run python scripts/build_rrr.py                  # LIVE -> public/rrr.json
  uv run python scripts/build_rrr.py --channel ptu    # PTU  -> public/rrr-ptu.json
Each run also refreshes public/rrr-channels.json (channel -> file, build).
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
# channel -> (datasets dir, ttk file, out file, label)
CHANNELS = {
    "live": ("data", "ttk.json", "rrr.json", "LIVE"),
    "ptu": ("data-ptu", "ttk-ptu.json", "rrr-ptu.json", "PTU"),
}
INDEX = ROOT / "public/rrr-channels.json"
MICRO = 1_000_000  # micro-SCU per SCU


def load(p: Path):
    return json.loads(p.read_text())


def short(record_name: str) -> str:
    return record_name.split(".")[-1]


def supplies(v: dict, ammo: dict, ordnance: dict, guns: dict) -> dict:
    """What one full restock of a vehicle's stock loadout holds: rounds / items and their micro-SCU."""
    lo = v.get("loadout") or {}
    decoys = noise = 0
    cm_micro = {"decoy": 0.0, "noise": 0.0}
    for c in lo.get("countermeasures") or []:
        a = ammo.get((c.get("ammo") or "").lower())
        n = (c.get("capacity") or 0) * (c.get("count") or 1)
        if not a or not n:
            continue
        kind = "noise" if "Noise" in (a.get("resource") or "") else "decoy"
        cm_micro[kind] += n * (a.get("conversionMicroScu") or 0)
        if kind == "noise":
            noise += n
        else:
            decoys += n
    # missiles and bombs by size: [size, count, micro-SCU of all of them]
    by_size: dict[int, list[float]] = {}
    for m in (lo.get("missiles") or []) + (lo.get("bombs") or []):
        o = ordnance.get((m.get("item") or "").lower())
        n = m.get("count") or 1
        row = by_size.setdefault(int(m.get("size") or 0), [0, 0.0])
        row[0] += n
        row[1] += n * ((o or {}).get("volumeMicroScu") or 0)
    rounds = 0
    gun_micro = 0.0
    # ballistic rounds by the commodity that restocks them ("Ship Ammunition - Size N", the round's resource;
    # not always the gun's size): size -> [rounds, micro-SCU]
    by_ammo: dict[int, list[float]] = {}
    for w in lo.get("weapons") or []:
        g = guns.get((w.get("item") or "").lower())
        # ballistic only: energy and distortion guns carry the same resource in the files, but fire from a
        # capacitor that recharges, so a rearm has nothing to restock
        if not g or not g.get("ammoCapacity") or g.get("capacitor") or g.get("damageType") != "physical":
            continue
        a = ammo.get(short((g.get("ammo") or {}).get("recordName") or "").lower())
        if not a or not (a.get("resource") or "").startswith("ShipAmmoSize"):
            continue
        n = g["ammoCapacity"] * (w.get("count") or 1)
        rounds += n
        gun_micro += n * (a.get("conversionMicroScu") or 0)
        row = by_ammo.setdefault(int(a["resource"][len("ShipAmmoSize"):] or 0), [0, 0.0])
        row[0] += n
        row[1] += n * (a.get("conversionMicroScu") or 0)
    return {
        "decoys": decoys, "noise": noise,
        "decoyScu": round(cm_micro["decoy"] / MICRO, 4), "noiseScu": round(cm_micro["noise"] / MICRO, 4),
        "missiles": [[z, int(c), round(mic / MICRO, 4)] for z, (c, mic) in sorted(by_size.items())],
        "rounds": int(rounds), "roundsScu": round(gun_micro / MICRO, 4),
        "ammo": [[z, int(c), round(mic / MICRO, 4)] for z, (c, mic) in sorted(by_ammo.items())],
    }


def bake(channel: str) -> dict:
    ddir, ttk_file, _, _ = CHANNELS[channel]
    data = GAMEDATA / ddir
    ships_ds = load(data / "game-ships.json")
    build = ships_ds["_build"]
    ttk = load(ROOT / "public" / ttk_file)
    if ttk.get("build") != build:
        raise SystemExit(f"public/{ttk_file} is build {ttk.get('build')}, datasets are {build}: bake ttk first")
    others = {n: load(data / f"game-{n}.json") for n in ("salvage", "ammo", "ordnance", "weapons")}
    for n, d in others.items():
        if d.get("_build") != build:
            raise SystemExit(f"game-{n}.json is build {d.get('_build')}, game-ships is {build}: parse them together")

    service = next((s for s in others["salvage"].get("repairServices") or []
                    if s.get("type") == "RepairShipServiceDef" and s.get("commodityToHitPoints")), None)
    if not service:
        raise SystemExit("game-salvage.json has no RepairShipServiceDef: update sc-gamedata and parse salvage")
    ammo = {a["name"].lower(): a for a in others["ammo"]["ammo"]}
    ordnance = {short(m["recordName"]).lower(): m
                for k in ("missiles", "bombs") for m in others["ordnance"].get(k) or []}
    guns = {short(w["recordName"]).lower(): w for w in others["weapons"].get("shipWeapons") or []}
    by_id = {short(v["recordName"]): v for v in ships_ds["vehicles"]}

    ships, carriers = [], []
    for s in ttk["ships"]:
        v = by_id.get(s["id"])
        if not v:
            continue
        t = v.get("totals") or {}
        row = {
            "id": s["id"], "name": s["name"], "size": s.get("size"), "role": s.get("role") or "",
            "hp": (v.get("repair") or {}).get("hullHealth") or 0,
            # bounding box in metres (width, length, height): what the page checks against the carrier's own box
            "dim": [(v.get("boundingBox") or {}).get(k) or 0 for k in ("x", "y", "z")],
            "fuel": t.get("fuel") or 0, "qt": t.get("quantumFuel") or 0,
            **supplies(v, ammo, ordnance, guns),
        }
        ships.append(row)
        sv = v.get("services")
        if sv and sv.get("repairAvailable"):
            carriers.append({"id": s["id"], "name": s["name"], "cargo": t.get("cargoScu") or 0,
                             "landed": bool(sv.get("usingRequireBeingLanded")), "hostile": bool(sv.get("allowHostile"))})

    def per_scu(resource: str) -> float | None:
        rates = {a["conversionMicroScu"] for a in ammo.values()
                 if a.get("resource") == resource and a.get("conversionMicroScu")}
        return MICRO / rates.pop() if len(rates) == 1 else None

    sizes: dict[int, set] = {}
    for m in others["ordnance"].get("missiles") or []:
        if m.get("volumeMicroScu"):
            sizes.setdefault(int(m.get("size") or 0), set()).add(m["volumeMicroScu"])
    return {
        "channel": channel, "build": build,
        "rules": {
            "service": service["area"], "commodity": service.get("commodity"),
            "hpPerUnit": service["commodityToHitPoints"],
            "decoysPerScu": per_scu("ShipCountermeasuresDecoy"), "noisePerScu": per_scu("ShipCountermeasuresNoise"),
            # missile size -> SCU of one missile (the most common volume of that size)
            "missileScu": {str(z): round(sorted(v)[len(v) // 2] / MICRO, 4) for z, v in sorted(sizes.items())},
        },
        "carriers": carriers, "ships": ships,
    }


def write_index() -> None:
    rows = {}
    for ch, (_, _, fn, label) in CHANNELS.items():
        p = ROOT / "public" / fn
        if p.exists():
            rows[ch] = {"id": ch, "label": label, "file": fn, "build": load(p).get("build")}
    INDEX.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    doc = bake(args.channel)
    out = ROOT / "public" / CHANNELS[args.channel][2]
    out.write_text(json.dumps(doc, separators=(",", ":")))
    write_index()
    print(f"{out.name}: build {doc['build']}, {len(doc['ships'])} ships, {len(doc['carriers'])} carriers")
    print(f"  rules: {doc['rules']}")
    for c in doc["carriers"]:
        print(f"  carrier {c['name']}: {c['cargo']} SCU")
    g = next((s for s in doc["ships"] if s["id"] == "AEGS_Gladius"), None)
    if g:
        print(f"  Gladius: {g}")


if __name__ == "__main__":
    main()
