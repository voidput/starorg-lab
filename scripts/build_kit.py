"""Bake public/kit.json: armour pieces and FPS weapons for the FPS kit page (kit.html), phase 1 (armour sheet).

Sources: parsed sc-gamedata datasets only (no raw records), so CI can bake from a published
voidput/sc-gamedata-dumps tag (.github/workflows/data-sync.yml).
- data/game-armor.json armor[]: slot, weight, manufacturer, mass, resistance profile + per-type multiplier / damageCap,
  temperature range, radiation capacity / dissipation, storage. Clothing (clothing[]) is out of scope.
- data/game-weapons.json fpsWeapons[]: non-template rows, trimmed to mass, fire rate, magazine, modes and ammo
  (the fields fps-kit-lab.md lists; the page shows mass in phase 1, the rest feeds the time-to-kill matrix later).

Armour rows are compact arrays (column names in `armorCols`) with a shared `profiles` table: every row of one
resistance profile carries the same multipliers in both channels (the baker checks it and stops if not).

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata) / data (LIVE) or data-ptu (PTU).

Usage:
  uv run python scripts/build_kit.py                  # LIVE -> public/kit.json
  uv run python scripts/build_kit.py --channel ptu    # PTU  -> public/kit-ptu.json
Each run also refreshes public/kit-channels.json (channel -> file, build) for the page's LIVE/PTU switch.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from build_fire import GAMEDATA, ROOT, load, stem

CHANNELS = {
    "live": ("data", "kit.json", "LIVE"),
    "ptu": ("data-ptu", "kit-ptu.json", "PTU"),
}
INDEX = ROOT / "public/kit-channels.json"
TYPES = ("physical", "energy", "distortion", "thermal", "biochemical", "stun")
SLOTS = ("Undersuit", "Helmet", "Core", "Arms", "Legs", "Backpack")
ARMOR_COLS = ["id", "name", "slot", "weight", "mfr", "mass", "profile", "tMin", "tMax", "radCap", "radDiss", "storage"]
MODE_KEYS = ("name", "kind", "fireRate", "pellets", "damageMultiplier", "shotCount", "sustainedFireRate", "chargeTime",
             "chargedDamageMultiplier", "fullDamageRange", "zeroDamageRange", "alpha", "dps")
AMMO_KEYS = ("magazine", "speed", "range", "capacity")
# a display name that is really a key or a placeholder (none in 4.10 / 5.0, kept as a guard)
BAD_NAME = re.compile(r"^@|placeholder|^<=", re.I)


def named(r: dict) -> bool:
    n = r.get("name")
    return isinstance(n, str) and bool(n.strip()) and not BAD_NAME.search(n)


def profiles(rows: list[dict]) -> tuple[list[dict], dict[str, int]]:
    """resistance profile name -> {id, res: {type: [multiplier] or [multiplier, damageCap]}}; one entry per name."""
    seen: dict[str, dict] = {}
    for r in rows:
        p = r.get("resistanceProfile")
        if not p:
            continue
        res = {}
        for t in TYPES:
            v = (r.get("resistances") or {}).get(t) or {}
            if "multiplier" not in v:
                continue
            res[t] = [v["multiplier"], v["damageCap"]] if v.get("damageCap") is not None else [v["multiplier"]]
        if p in seen and seen[p]["res"] != res:
            raise SystemExit(f"resistance profile {p} differs between rows ({r['recordName']}); the shared table would be wrong")
        seen.setdefault(p, {"id": p, "res": res})
    out = [seen[k] for k in sorted(seen)]
    return out, {p["id"]: i for i, p in enumerate(out)}


def armor(doc: dict) -> tuple[list[dict], list[list]]:
    rows = [r for r in doc.get("armor", []) if named(r) and r.get("slot") in SLOTS]
    prof, pidx = profiles(rows)
    out, ids = [], set()
    for r in rows:
        rid = stem(r["recordName"])
        if rid in ids:
            print(f"note: duplicate armour record {rid} skipped")
            continue
        ids.add(rid)
        p = r.get("resistanceProfile")
        out.append([rid, r["name"], r["slot"].lower(), r.get("weight"), r.get("manufacturer"), r.get("mass"),
                    pidx[p] if p else None, r.get("temperatureMin"), r.get("temperatureMax"),
                    r.get("radiationCapacity"), r.get("radiationDissipationRate"), r.get("storageMicroScu")])
    out.sort(key=lambda a: (SLOTS.index(a[2].capitalize()), a[1], a[0]))
    return prof, out


def drop_none(d: dict) -> dict:
    return {k: v for k, v in d.items() if v is not None}


def weapons(doc: dict) -> list[dict]:
    out, ids = [], set()
    for w in doc.get("fpsWeapons", []):
        if w.get("isTemplate") or not named(w):
            continue
        rid = stem(w["recordName"])
        if rid in ids:
            print(f"note: duplicate weapon record {rid} skipped")
            continue
        ids.add(rid)
        a = w.get("ammo") or {}
        ammo = drop_none({k: a.get(k) for k in AMMO_KEYS})
        if dmg := {k: v for k, v in (a.get("damage") or {}).items() if v}:
            ammo["damage"] = dmg
        if a.get("falloff"):
            ammo["falloff"] = a["falloff"]
        out.append(drop_none({
            "id": rid, "name": w["name"], "subType": w.get("subType"), "size": w.get("size"), "mfr": w.get("manufacturer"),
            "mass": w.get("mass"), "fireRate": w.get("fireRate"), "ammoCapacity": w.get("ammoCapacity"),
            "modes": [drop_none({k: m.get(k) for k in MODE_KEYS}) for m in w.get("modes") or []],
            "ammo": ammo or None,
        }))
    return sorted(out, key=lambda w: (w.get("subType") or "", w["name"], w["id"]))


def bake(channel: str, armor_doc: dict, weapons_doc: dict) -> dict:
    """the page file for one channel (pure: same input, same output)"""
    build = armor_doc.get("_build")
    if weapons_doc.get("_build") != build:
        raise SystemExit(f"build mismatch: game-armor {build} vs game-weapons {weapons_doc.get('_build')}")
    prof, rows = armor(armor_doc)
    return {"channel": channel, "build": build, "profiles": prof, "armorCols": ARMOR_COLS, "armor": rows,
            "weapons": weapons(weapons_doc)}


def dump(doc: dict) -> str:
    return json.dumps(doc, separators=(",", ":"), ensure_ascii=False)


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
    doc = bake(args.channel, load(data / "game-armor.json"), load(data / "game-weapons.json"))
    out.write_text(dump(doc))
    by_slot = {s.lower(): sum(1 for r in doc["armor"] if r[2] == s.lower()) for s in SLOTS}
    print(f"{out.relative_to(ROOT)}: {len(doc['armor'])} armour pieces ({', '.join(f'{k} {v}' for k, v in by_slot.items())}), "
          f"{len(doc['profiles'])} profiles, {len(doc['weapons'])} weapons, {out.stat().st_size // 1024} KB ({label} {doc['build']})")
    write_index(args.channel, doc["build"])


if __name__ == "__main__":
    main()
