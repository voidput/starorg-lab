"""Per-ship missile fire limits from DataCore records, for build_ordnance.py.

A ship's default loadout references one or more missile controller items
(`entities/scitem/ships/controller/controller_missile*.json`). Each carries
SCItemMissileControllerParams:
  maxArmedMissiles    missiles that can be armed (= fired) in one volley
  launchCooldownTime  seconds before the next volley
  lockAngleAtMin/Max  lock cone (deg)
Missile racks (`entities/scitem/ships/missile_racks/**`) carry SCItemMissileRackParams.launchDelay
(seconds between missiles leaving one rack).

Polaris example: controller_missile (4 armed, 4 s) for the Arrester/Ignite racks and
controller_missile_polaris_torpedo (8 armed, 4 s) for the torpedo racks.

Which controller governs which missile is not linked in the records. Rule used here: a controller
whose record name contains "torpedo" governs torpedoes (size >= 6); otherwise the ship's
largest-capacity non-turret controller governs everything.

Usage (standalone check): uv run python scripts/missile_controllers.py RSI_Polaris AEGS_Idris_M
"""

from __future__ import annotations

import json
import re
import sys
from functools import lru_cache
from pathlib import Path

# referenced either by record path (.../controller/controller_missile_x.json) or by class name ("Controller_Missile_X")
CTL_RE = re.compile(r'(?:entities/scitem/ships/controller/|")(controller_missile[a-z0-9_]*)(?:\.json|")', re.I)


def _find(o, typ: str):
    if isinstance(o, dict):
        if o.get("_Type_") == typ:
            yield o
        for v in o.values():
            yield from _find(v, typ)
    elif isinstance(o, list):
        for v in o:
            yield from _find(v, typ)


@lru_cache(maxsize=None)
def controller(rec: Path, name: str) -> dict | None:
    f = rec / "entities/scitem/ships/controller" / f"{name}.json"
    if not f.exists():
        return None
    p = next(_find(json.loads(f.read_text()), "SCItemMissileControllerParams"), None)
    if not p:
        return None
    return {
        "id": name,
        "maxArmed": int(p.get("maxArmedMissiles", 0)),
        "cooldown": float(p.get("launchCooldownTime", 0)),
        "lockAngleMin": float(p.get("lockAngleAtMin", 0)),
        "lockAngleMax": float(p.get("lockAngleAtMax", 0)),
    }


@lru_cache(maxsize=None)
def rack_delay(rec: Path, rack: str) -> float | None:
    hits = list((rec / "entities/scitem/ships/missile_racks").rglob(f"{rack.lower()}.json"))
    if not hits:
        return None
    p = next(_find(json.loads(hits[0].read_text()), "SCItemMissileRackParams"), None)
    return float(p["launchDelay"]) if p and "launchDelay" in p else None


def ship_launch(rec: Path, ship_id: str) -> dict | None:
    """{missile: ctl, torpedo: ctl} for a ship entity id (e.g. RSI_Polaris), or None if no record/controller."""
    f = rec / "entities/spaceships" / f"{ship_id.lower()}.json"
    if not f.exists():
        return None
    names = sorted({m.lower() for m in CTL_RE.findall(f.read_text())})
    ctls = [c for c in (controller(rec, n) for n in names) if c]
    if not ctls:
        return None
    torp = [c for c in ctls if "torpedo" in c["id"]]
    general = [c for c in ctls if "torpedo" not in c["id"]] or ctls
    main = max(general, key=lambda c: c["maxArmed"])
    return {"missile": main, "torpedo": max(torp, key=lambda c: c["maxArmed"]) if torp else main}


if __name__ == "__main__":
    from records import records_for

    REC = records_for("live", None)  # scripts/records.py dump; any build, this is a look-up tool
    for sid in sys.argv[1:] or ["RSI_Polaris", "RSI_Perseus", "AEGS_Idris_M", "AEGS_Gladius", "ANVL_Hornet_F7CM_Mk2"]:
        print(sid, json.dumps(ship_launch(REC, sid)))
    print("polaris torpedo rack delay", rack_delay(REC, "MRCK_S10_RSI_Polaris_Torpedo_lt"))
