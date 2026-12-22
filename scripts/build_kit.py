"""Bake public/kit.json: on-foot gear for the FPS kit page (kit.html): armour pieces, personal weapons, mass tiers.

Sources: parsed sc-gamedata datasets only (no raw records), so CI can bake from a published dump tag, as build_ttk.py.
- armour: data/game-armor.json armor[] (slot, weight class, mass, resistance profile, temperature, radiation, storage).
  Rows are compact arrays in the order of `armorCols`; the resistance macros in use sit once in `profiles`.
- weapons: data/game-weapons.json fpsWeapons[] (non-template): mass, magazine, ammo damage / speed / falloff, fire modes.
- tiers: mass per armour slot and class, and per gun size (min / median / max / rows), counted from the baked rows.

What the datasets do not publish (health, zone multipliers, speed steps, attachments, magazines) is baked from raw
records by scripts/build_kit_rules.py into public/kit-rules(-ptu).json. This script warns when that file is of
another build.

Usage:
  uv run python scripts/build_kit.py                  # LIVE -> public/kit.json
  uv run python scripts/build_kit.py --channel ptu    # PTU  -> public/kit-ptu.json
Each run also refreshes public/kit-channels.json (channel -> file, build).
"""

from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path

from build_fire import GAMEDATA, ROOT, load, stem

CHANNELS = {
    "live": ("data", "kit.json", "LIVE"),
    "ptu": ("data-ptu", "kit-ptu.json", "PTU"),
}
RULES = {"live": "kit-rules.json", "ptu": "kit-rules-ptu.json"}
INDEX = ROOT / "public/kit-channels.json"
TYPES = ("physical", "energy", "distortion", "thermal", "biochemical", "stun")
SLOTS = ("Undersuit", "Helmet", "Core", "Arms", "Legs", "Backpack")
ARMOR_COLS = ["id", "name", "slot", "cls", "mass", "profile", "tMin", "tMax", "rad", "radDis", "storage", "mfr"]


def num(v):
    """ints stay ints, floats are cut to 4 decimals (file size; the game values have no more)"""
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, float):
        return int(v) if v == int(v) else round(v, 4)
    return v


def armor(data: Path) -> tuple[list[list], dict]:
    rows, profiles = [], {}
    for a in load(data / "game-armor.json").get("armor", []):
        if not a.get("name") or a.get("slot") not in SLOTS or a.get("mass") is None:
            continue
        prof = a.get("resistanceProfile")
        res = a.get("resistances")
        if prof and res:
            p = {t: {k: num(v) for k, v in (("m", (res.get(t) or {}).get("multiplier")), ("cap", (res.get(t) or {}).get("damageCap"))) if v is not None}
                 for t in TYPES if res.get(t)}
            if profiles.setdefault(prof, p) != p:
                raise SystemExit(f"resistance profile {prof} has two value sets ({a['recordName']})")
        rows.append([stem(a["recordName"]), a["name"], a["slot"], a.get("weight"), num(a["mass"]), prof if res else None,
                     num(a.get("temperatureMin")), num(a.get("temperatureMax")), num(a.get("radiationCapacity")),
                     num(a.get("radiationDissipationRate")), a.get("storageMicroScu"), a.get("manufacturer")])
    rows.sort(key=lambda r: (SLOTS.index(r[2]), r[1], r[0]))
    return rows, dict(sorted(profiles.items()))


def mode(m: dict) -> dict:
    out = {"name": m.get("name"), "kind": m.get("kind")}
    for src, dst in (("fireRate", "rate"), ("pellets", "pellets"), ("damageMultiplier", "mult"), ("shotCount", "shotCount"),
                     ("sustainedFireRate", "sustained"), ("chargeTime", "chargeTime"), ("chargedDamageMultiplier", "chargedMult"),
                     ("heatPerShot", "heat"), ("dps", "dps")):
        if m.get(src) is not None:
            out[dst] = num(m[src])
    sp = m.get("spread")
    if isinstance(sp, dict):
        out["spread"] = {k: num(sp[k]) for k in ("min", "max", "attack", "decay") if sp.get(k) is not None}
    return out


def guns(data: Path) -> list[dict]:
    out = []
    for w in load(data / "game-weapons.json").get("fpsWeapons", []):
        if w.get("isTemplate") or not w.get("name") or w.get("mass") is None:
            continue
        ammo = w.get("ammo") or {}
        g = {"id": stem(w["recordName"]), "name": w["name"], "sub": w.get("subType"), "size": w.get("size"),
             "mass": num(w["mass"]), "mfr": w.get("manufacturer"), "modes": [mode(m) for m in w.get("modes") or []]}
        dmg = {t: num(v) for t, v in (ammo.get("damage") or {}).items() if v}
        if dmg:
            g["dmg"] = dmg
        for src, dst in (("capacity", "cap"), ("magazine", "mag"), ("speed", "speed"), ("lifetime", "life")):
            if ammo.get(src) is not None:
                g[dst] = num(ammo[src])
        fall = {t: {"min": num(f.get("minDistance")), "per": num(f.get("perMeter")), "floor": num(f.get("floor"))}
                for t, f in (ammo.get("falloff") or {}).items() if f}
        if fall:
            g["falloff"] = fall
        if w.get("overheatTemperature") is not None:
            g["overheat"] = num(w["overheatTemperature"])
            g["cooling"] = num(w.get("coolingPerSecond"))
        out.append(g)
    return sorted(out, key=lambda g: (g["name"], g["id"]))


def stat(vals: list[float]) -> dict:
    return {"min": num(min(vals)), "median": num(statistics.median(vals)), "max": num(max(vals)), "rows": len(vals)}


def tiers(arm: list[list], gs: list[dict]) -> dict:
    a: dict[str, list[float]] = {}
    for r in arm:
        a.setdefault(f"{r[2]}/{r[3] or '-'}", []).append(r[4])
    g: dict[str, list[float]] = {}
    for w in gs:
        g.setdefault(f"{w['sub']}/{w['size']}", []).append(w["mass"])
    return {"armor": {k: stat(v) for k, v in sorted(a.items())}, "guns": {k: stat(v) for k, v in sorted(g.items())}}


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
    for need in ("game-armor.json", "game-weapons.json"):
        if not (data / need).exists():
            raise SystemExit(f"missing {data / need} — extract the {label} channel in sc-gamedata first")
    build = load(data / "game-armor.json").get("_build")
    if load(data / "game-weapons.json").get("_build") != build:
        raise SystemExit("build mismatch: game-armor and game-weapons are of different builds")
    arm, profiles = armor(data)
    gs = guns(data)
    rp = ROOT / "public" / RULES[args.channel]
    rules_build = load(rp).get("build") if rp.exists() else None
    if rules_build != build:
        print(f"note: {rp.name} is {'missing' if rules_build is None else 'build ' + rules_build}, datasets are {build} "
              f"(run scripts/build_kit_rules.py --channel {args.channel})")
    doc = {"channel": args.channel, "build": build, "rulesFile": RULES[args.channel], "profiles": profiles,
           "armorCols": ARMOR_COLS, "armor": arm, "guns": gs, "tiers": tiers(arm, gs)}
    out.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{out.relative_to(ROOT)}: {len(arm)} armour pieces, {len(gs)} weapons, {len(profiles)} profiles, "
          f"{out.stat().st_size // 1024} KB ({label} {build})")
    write_index(args.channel, build)


if __name__ == "__main__":
    main()
