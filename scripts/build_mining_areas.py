"""Bake scripts/data/mining-areas(-ptu).json: the biome rules of each planet's spawn preset.

A planet's HarvestableProviderPreset record (HPP_Stanton1 = Hurston) lists what spawns on it, and for some planets also
"areas": a name ("Savanna"), the scenery presets that make up the area, one multiplier for everything in it, and a
multiplier per spawn. The parsed sc-gamedata datasets leave the areas out, so they are read here from the raw records
on a dev machine. scripts/build_resources.py (which CI can run from a published dump) joins them to the rest.

The records do not explain the numbers. Read here as: 0 = does not spawn there, 1 = as elsewhere, 2 = twice the chance.

Records dir: $SC_RECORDS/<live|ptu>, holding libs/foundry/records (a `dcb extract` of the build). The records carry no
build number, so it is given by hand.

Usage:
  SC_RECORDS=... uv run --no-project python scripts/build_mining_areas.py --build 5.0.205.51942
  SC_RECORDS=... uv run --no-project python scripts/build_mining_areas.py --channel ptu --build 5.0.205.26720
"""

from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
PRESETS = "libs/foundry/records/harvestable/providerpresets"


def stem(path: str | None) -> str:
    return PurePosixPath((path or "").replace("\\", "/")).stem.lower()


def read_preset(value: dict) -> list[dict]:
    """The areas of one preset: {name, all, scenery[], mods{spawn: multiplier}} (multipliers of 1 left out)."""
    spawn_at = {}
    for g in value.get("harvestableGroups") or []:
        for h in g.get("harvestables") or []:
            if h.get("_Pointer_"):
                spawn_at[h["_Pointer_"]] = stem(h.get("harvestable") or h.get("harvestableEntityClass"))
    out = []
    for a in value.get("areas") or []:
        mods: dict[str, float] = {}
        for m in a.get("modifiers") or []:
            target = str(m.get("harvestableElement") or "").removeprefix("_PointsTo_:")
            if target not in spawn_at:
                raise SystemExit(f"area {a.get('debugGroupName')}: modifier points at unknown spawn {target!r}")
            name, v = spawn_at[target], m.get("harvestableModifier")
            if mods.get(name, v) != v:
                raise SystemExit(f"area {a.get('debugGroupName')}: two multipliers for {name}")
            mods[name] = v
        out.append({
            "name": a.get("debugGroupName") or "",
            "all": a.get("globalModifier", 1),
            "scenery": [stem(p) for p in (a.get("areaType") or {}).get("objectPresetPaths") or []],
            "mods": {k: v for k, v in mods.items() if v != 1},
        })
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=("live", "ptu"), default="live")
    ap.add_argument("--build", required=True, help="game build the records were extracted from")
    args = ap.parse_args()
    if not re.fullmatch(r"\d+(\.\d+){2,5}", args.build):
        raise SystemExit("--build: want dotted numbers, e.g. 5.0.205.51942")
    base = os.environ.get("SC_RECORDS")
    if not base:
        raise SystemExit("set SC_RECORDS to the folder holding live/ and ptu/ record dumps")
    files = sorted((Path(base) / args.channel).glob(f"{PRESETS}/**/hpp_*.json"))
    if len(files) < 20:
        raise SystemExit(f"only {len(files)} spawn presets found under {base}/{args.channel}/{PRESETS}")
    areas = {}
    for f in files:
        rows = read_preset(json.loads(f.read_text())["_RecordValue_"])
        if rows:
            areas[f.stem.removeprefix("hpp_")] = rows
    out = ROOT / "scripts" / "data" / f"mining-areas{'-ptu' if args.channel == 'ptu' else ''}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"build": args.build, "presets": len(files), "areas": areas}, indent=1) + "\n")
    print(f"{out.relative_to(ROOT)}: {sum(map(len, areas.values()))} areas on {len(areas)} of {len(files)} presets")


if __name__ == "__main__":
    main()
