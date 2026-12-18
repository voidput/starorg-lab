"""Bake public/kit-rules.json: the rules of the FPS kit page (kit.html) that only the raw records carry.

- speed by carried weight: actorstatuscomponent/playerstatuspu.json speedThresholds[] (inventoryWeight -> speedFactor),
  and armsLockParams minWeight / maxWeight (shown as a record value, not modelled);
- crafted quality: crafting/blueprints/crafting/fpsgear/** cost nodes with a
  CraftingCostContext_ResultGameplayPropertyModifiers context (quality 0..1000 -> factor per property), for the
  armour pieces and weapons public/kit*.json holds. Joined by the blueprint's entityClass = the item's record id.

No published dataset has either (fps-kit-lab.md gaps 3 and 11), so this is a local bake like build_ordnance.py:
raw records come from scripts/records.py and CI never runs it. The file is stamped with the records' build; when
that is not the build of public/kit*.json the bake stops unless --any-build is given, and the page then names both.

Usage:
  uv run python scripts/records.py --channel live && uv run python scripts/build_kit_rules.py
  uv run python scripts/records.py --channel ptu  && uv run python scripts/build_kit_rules.py --channel ptu [--any-build]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from build_fire import ROOT, load
from records import records_for

CHANNELS = {
    "live": ("kit.json", "kit-rules.json", "LIVE"),
    "ptu": ("kit-ptu.json", "kit-rules-ptu.json", "PTU"),
}
MODS = "CraftingCostContext_ResultGameplayPropertyModifiers"


def rnd(v: float) -> float:
    return round(float(v), 6)


def file_stem(ref: object) -> str:
    """'file://./…/gpp_armor_damagemitigation.json' -> 'gpp_armor_damagemitigation'"""
    return str(ref).replace("\\", "/").rsplit("/", 1)[-1].removesuffix(".json").lower()


def speed(status: dict) -> list[list[float]]:
    rows = [[rnd(t["inventoryWeight"]), rnd(t["speedFactor"])] for t in status.get("speedThresholds") or []]
    return sorted(rows)


def one_range(r: object) -> list[float] | None:
    """a value range as [startQuality, endQuality, atStart, atEnd]; None when it is not a dict (the records' [null])"""
    if not isinstance(r, dict):
        return None
    a = r.get("modifierAtStart", r.get("additiveModifierAtStart"))
    b = r.get("modifierAtEnd", r.get("additiveModifierAtEnd"))
    if a is None or b is None:
        return None
    return [rnd(r.get("startQuality", 0)), rnd(r.get("endQuality", 0)), rnd(a), rnd(b)]


def node_mods(node: dict) -> list[tuple[str, list[list[float]]]]:
    """the (property, ranges) pairs a cost node carries itself. ranges [] = the records' single null entry."""
    out = []
    for c in node.get("context") or []:
        if not isinstance(c, dict) or c.get("_Type_") != MODS:
            continue
        g = c.get("gameplayPropertyModifiers")
        if isinstance(g, dict):
            g = g.get("gameplayPropertyModifiers")
        for m in g or []:
            if not isinstance(m, dict):
                continue
            prop = file_stem(m.get("gameplayPropertyRecord")).removeprefix("gpp_")
            rs = [x for x in (one_range(r) for r in m.get("valueRanges") or []) if x]
            out.append((prop, sorted(rs)))
    return out


def node_name(node: dict) -> str:
    n = (node.get("nameInfo") or {}).get("debugName")
    if isinstance(n, str) and n.strip():
        return n.strip().rstrip(":").strip().title()
    res = node.get("resource")
    if isinstance(res, dict) and res.get("_RecordName_"):
        return str(res["_RecordName_"]).split(".")[-1]
    return "Slot"


def slots(node: object, out: list[tuple[str, list]]) -> None:
    """every cost node with modifiers, in record order, as (slot name, [(property, ranges)])"""
    if isinstance(node, dict):
        if str(node.get("_Type_", "")).startswith("CraftingCost_"):
            ms = node_mods(node)
            if ms:
                out.append((node_name(node), ms))
        for k, v in node.items():
            if k != "context":
                slots(v, out)
    elif isinstance(node, list):
        for v in node:
            slots(v, out)


def blueprint(doc: dict) -> tuple[str, str, list[tuple[str, list]]] | None:
    """(item id, blueprint id, slots) of one blueprint record, None when it makes no entity"""
    bp = (doc.get("_RecordValue_") or {}).get("blueprint") or {}
    cls = (bp.get("processSpecificData") or {}).get("entityClass")
    if not cls:
        return None
    out: list[tuple[str, list]] = []
    slots(bp.get("tiers"), out)
    return file_stem(cls), str(doc.get("_RecordName_", "")).split(".")[-1].lower(), out


def craft(rec: Path, ids: set[str]) -> tuple[list[str], list[list[list[float]]], dict[str, list]]:
    """props, shared range table, item id -> [blueprint id, [[slot name, [[prop index, range index], …]], …]]"""
    props: list[str] = []
    ranges: list[list[list[float]]] = []
    items: dict[str, list] = {}
    root = rec / "crafting/blueprints/crafting/fpsgear"
    for f in sorted(root.rglob("*.json")):
        b = blueprint(load(f))
        if not b or b[0] not in ids or not b[2]:
            continue
        item, bp_id, sl = b
        if item in items:
            print(f"note: {item} has a second blueprint ({bp_id}), first kept ({items[item][0]})")
            continue
        packed = []
        for name, ms in sl:
            row = []
            for prop, rs in ms:
                if prop not in props:
                    props.append(prop)
                if rs not in ranges:
                    ranges.append(rs)
                row.append([props.index(prop), ranges.index(rs)])
            packed.append([name, row])
        items[item] = [bp_id, packed]
    return props, ranges, items


def bake(channel: str, kit: dict, rec: Path, build: str | None) -> dict:
    status = load(rec / "actorstatuscomponent/playerstatuspu.json")["_RecordValue_"]
    ids = {r[0] for r in kit.get("armor", [])} | {w["id"] for w in kit.get("weapons", [])}
    props, ranges, items = craft(rec, ids)
    lock = status.get("armsLockParams") or {}
    return {
        "channel": channel, "build": build, "kitBuild": kit.get("build"),
        "speed": speed(status),
        "armsLock": {"min": lock.get("minWeight"), "max": lock.get("maxWeight")},
        "props": props, "ranges": ranges, "craft": items,
    }


def dump(doc: dict) -> str:
    return json.dumps(doc, separators=(",", ":"), ensure_ascii=False)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    ap.add_argument("--any-build", action="store_true", help="bake from records of another build than public/kit*.json (both builds are stamped)")
    args = ap.parse_args()
    kit_name, out_name, label = CHANNELS[args.channel]
    kit_path, out = ROOT / "public" / kit_name, ROOT / "public" / out_name
    if not kit_path.exists():
        raise SystemExit(f"missing {kit_path} — bake it first (npm run bake:kit{'' if args.channel == 'live' else ':' + args.channel})")
    kit = load(kit_path)
    rec = records_for(args.channel, None if args.any_build else kit.get("build"))
    build = json.loads((rec.parents[2] / "_build.json").read_text()).get("build")
    doc = bake(args.channel, kit, rec, build)
    if not doc["speed"]:
        raise SystemExit("no speedThresholds in playerstatuspu.json: the record moved or changed shape")
    out.write_text(dump(doc))
    other = "" if build == kit.get("build") else f"; ITEMS ARE BUILD {kit.get('build')}"
    print(f"{out.relative_to(ROOT)}: {len(doc['speed'])} speed steps, {len(doc['craft'])} craftable items, {len(doc['props'])} properties, "
          f"{len(doc['ranges'])} range layouts, {out.stat().st_size // 1024} KB ({label} records {build}{other})")


if __name__ == "__main__":
    main()
