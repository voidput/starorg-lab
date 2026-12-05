"""Which missiles/torpedoes a ship can actually carry, from its default missile racks.

A ship entity record references its racks (`mrck_*`, by record path or class name). Each rack's
SItemPortContainerComponentParams.Ports are slots with MinSize/MaxSize and accepted Types
(Missile with SubTypes Missile and/or Torpedo). A missile (SAttachableComponentParams.AttachDef:
Type Missile, SubType Missile|Torpedo, Size) fits a slot when its SubType is accepted and
MinSize <= Size <= MaxSize. Racks themselves are treated as fixed (default loadout).

fit(rec, ship_id, missiles) -> [{id, slots}] : missiles (baked ids, e.g. misl_s10_ir_behr_torpedo) the ship
can load, with how many slots accept each.

Usage (standalone check): uv run python scripts/missile_fit.py RSI_Polaris AEGS_Gladius
"""

from __future__ import annotations

import json
import re
import sys
from functools import lru_cache
from pathlib import Path

RACK_RE = re.compile(r'(?:/|")(mrck_[a-z0-9_]+)(?:\.json|")', re.I)


def _comp(rv: dict, typ: str) -> dict | None:
    return next((c for c in rv.get("Components", []) if c.get("_Type_") == typ), None)


@lru_cache(maxsize=None)
def _rack_index(rec: Path) -> dict[str, Path]:
    return {p.stem.lower(): p for p in (rec / "entities/scitem/ships/missile_racks").rglob("*.json")}


@lru_cache(maxsize=None)
def rack_slots(rec: Path, rack: str) -> tuple[tuple[int, int, frozenset[str]], ...]:
    """((minSize, maxSize, {subtypes}), ...) per slot of a rack record; () if unknown."""
    f = _rack_index(rec).get(rack.lower())
    if not f:
        return ()
    pc = _comp(json.loads(f.read_text())["_RecordValue_"], "SItemPortContainerComponentParams")
    out = []
    for p in (pc or {}).get("Ports", []) or []:
        subs = frozenset(s for t in p.get("Types", []) or [] if t.get("Type") == "Missile" for s in (t.get("SubTypes") or ["Missile"]))
        if subs:
            out.append((int(p.get("MinSize", 0)), int(p.get("MaxSize", 0)), subs))
    return tuple(out)


@lru_cache(maxsize=None)
def missile_kind(rec: Path, mid: str) -> tuple[str, int] | None:
    f = rec / "entities/scitem/ships/weapons/missiles" / f"{mid.lower()}.json"
    if not f.exists():
        return None
    a = _comp(json.loads(f.read_text())["_RecordValue_"], "SAttachableComponentParams")
    if not a:
        return None
    d = a["AttachDef"]
    return (d.get("SubType") or "Missile", int(d.get("Size", 0)))


def ship_racks(rec: Path, ship_id: str) -> list[str]:
    f = rec / "entities/spaceships" / f"{ship_id.lower()}.json"
    if not f.exists():
        return []
    # one entry per reference = per mounted rack (a ship can carry the same rack several times)
    return [m.lower() for m in RACK_RE.findall(f.read_text())]


def fit(rec: Path, ship_id: str, missile_ids: list[str], extra_racks: list[str] | None = None) -> list[dict]:
    racks = ship_racks(rec, ship_id) or [r.lower() for r in (extra_racks or [])]
    slots = [s for r in racks for s in rack_slots(rec, r)]
    out = []
    for mid in missile_ids:
        k = missile_kind(rec, mid)
        if not k:
            continue
        sub, size = k
        n = sum(1 for lo, hi, subs in slots if sub in subs and lo <= size <= hi)
        if n:
            out.append({"id": mid, "slots": n})
    return out


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from records import records_for

    REC = records_for("live", None)  # scripts/records.py dump; any build, this is a look-up tool
    mids = sorted(p.stem for p in (REC / "entities/scitem/ships/weapons/missiles").glob("misl_*.json") if "template" not in p.stem)
    for sid in sys.argv[1:] or ["RSI_Polaris", "RSI_Perseus", "AEGS_Gladius", "ANVL_Hornet_F7CM_Mk2"]:
        print(sid, len(ship_racks(REC, sid)), "racks:", [(f["id"], f["slots"]) for f in fit(REC, sid, mids)])
