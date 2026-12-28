"""Checks of scripts/mining_gear.py (the rock calculator's gear). Run: uv run python tests/mining_gear_test.py

- fixture (always): the stat sheet parser on the game's own line shapes (power range, single power, "115%" factor vs
  "+15%" change, "-20" without %, "30m" and "30", seconds, uses), a stat line it cannot read stops the bake, module
  records win over the sheet and a disagreement is noted, vehicle modules and test heads are left out;
- real datasets (when $SC_GAMEDATA has them): the LIVE gear holds the ships and heads the page needs.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from mining_gear import bake_gear, lasers, modules, parse_sheet, ships  # noqa: E402

fails = 0


def ok(c: bool, m: str) -> None:
    global fails
    print(("ok   " if c else "FAIL ") + m)
    fails += 0 if c else 1


HEAD = ("Manufacturer: Thermyte Concern\\nItem Type: Mining Laser \\nSize: 1\\n\\nOptimal Range: 15m\\nMaximum Range: 45m\\n\\n"
        "Mining Laser Power: 630 - 3150\\nExtraction Laser Power: 1850\\n\\nModule Slots: 2\\n\\nResistance: -30%\\n"
        "Inert Material Level: -30%\\n\\nOptimal Charge Window Size: -40%\\n\\nTo some, the effective use: of prose.")
s = parse_sheet(HEAD)
ok(s == {"size": 1, "optR": 15, "maxR": 45, "power": (630, 3150), "ext": 1850, "slots": 2, "res": -30, "inert": -30, "win": -40}, f"head sheet: {s}")
ok(parse_sheet("Mining Laser Power: 3150\nResistance: +25 %\nLaser Instability: +35 %\nOptimal Range: 30")
   == {"power": 3150, "res": 25, "inst": 35, "optR": 30}, "single power, spaced %, range without m")
m = parse_sheet("Mining Laser Power: 135%\nExtraction Laser Power: 85%\nLaser Instability: -20\nCluster Modifier: 30%\nDuration: 60 seconds\nUses: 5", factor_power=True)
ok(m == {"power": 35, "ext": -15, "inst": -20, "clus": 30, "dur": 60, "uses": 5}, f"module sheet: factors become changes, cluster stays a change: {m}")
ok(parse_sheet("Mining Laser Power: +15%\nExtraction Laser Power: -15%", factor_power=True) == {"power": 15, "ext": -15}, "module sheet: a signed % is a change")
try:
    parse_sheet("Mining Laser Power: lots")
    ok(False, "an unreadable stat line stops the bake")
except ValueError:
    ok(True, "an unreadable stat line stops the bake")

W = [
    {"name": "Helix I Mining Laser", "recordName": "E.Mining_Laser_THCN_Helix_S1", "type": "WeaponMining", "size": 1, "descriptionKey": "d_helix",
     "modes": [{"kind": "beam", "dps": 3900, "fullDamageRange": 15, "zeroDamageRange": 45}, {"kind": "beam", "dps": 1850}], "mountedOn": ["E.Ship"]},
    {"name": "Helix I Mining Laser", "recordName": "E.Mining_Laser_S1_Template", "type": "WeaponMining", "size": 1, "descriptionKey": "d_helix", "modes": []},
    {"name": "Impact II Mining Laser", "recordName": "E.Mining_Laser_TEST", "type": "WeaponMining", "size": 2, "descriptionKey": "d_imp", "modes": []},
    {"name": "Arbor MHV Mining Laser", "recordName": "E.Mining_Laser_GRIN_Arbor_S0", "type": "WeaponMining", "size": 0, "descriptionKey": "d_mhv", "modes": []},
]
heads, notes = lasers(W, {"d_helix": HEAD, "d_imp": "Mining Laser Power: 1 - 2", "d_mhv": "Power Transfer: 1400"})
ok(len(heads) == 1 and heads[0]["k"] == "helix-i" and heads[0]["min"] == 630 and heads[0]["max"] == 3150 and heads[0]["rec"] == 3900 and heads[0]["slots"] == 2,
   f"heads: one per sheet, test / template / vehicle heads out, sheet power with the record kept: {heads}")

R = [{"recordName": "E.Mining_Modules_Active_Clearcut", "modifiers": {"optimalChargeWindowSizeModifier": {"value": 30, "kind": "multiplicative"}}},
     {"recordName": "E.Mining_Modules_Passive_Deluge", "modifiers": {"resistanceModifier": {"value": -15.5, "kind": "multiplicative"}}},
     {"recordName": "E.Mining_Modules_VehicleMod_ROCds", "modifiers": {"optimalChargeWindowRateModifier": {"value": 20}}}]
T = [{"className": "Mining_Modules_Active_Clearcut", "name": "Clearcut Module", "descriptionKey": "cc_Name"},
     {"className": "Mining_Modules_Passive_Deluge", "name": "Deluge Module", "descriptionKey": "dl_Desc"}]
mods, mnotes = modules(R, T, {"cc_Desc": "Mining Laser Power: +15%\nOptimal Charge Rate: +30%\nDuration: 30 seconds\nUses: 6",
                              "dl_Desc": "Resistance: -15%\nMining Laser Power: +15%\nExtraction Laser Power: -15%"})
cc = next(x for x in mods if x["k"] == "clearcut")
dl = next(x for x in mods if x["k"] == "deluge")
ok(len(mods) == 2 and cc["active"] and cc["power"] == 15 and cc["win"] == 30 and "rate" not in cc and cc["uses"] == 6 and cc["dur"] == 30,
   f"modules: record modifiers win (no doubled rate), the sheet gives power, uses, duration; vehicle module out: {mods}")
ok(dl["res"] == -15.5 and dl["power"] == 15 and dl["ext"] == -15 and not dl["active"], "a passive module: record resistance, sheet power and extraction")
ok(any("Clearcut" in n and "rate" in n for n in mnotes) and not any("Deluge" in n for n in mnotes), f"record vs sheet: a real disagreement noted, rounding not: {mnotes}")

V = [{"recordName": "E.MISC_Prospector", "displayName": "MISC Prospector", "loadout": {"weapons": [{"type": "WeaponMining", "size": 1, "item": "Mining_Laser_THCN_Helix_S1"}]}},
     {"recordName": "E.MISC_Prospector_PU_AI_CIV", "displayName": "MISC Prospector", "loadout": {"weapons": [{"type": "WeaponMining", "size": 1, "item": "x"}]}},
     {"recordName": "E.GRIN_ROC", "displayName": "Greycat ROC", "loadout": {"weapons": [{"type": "WeaponMining", "size": 0, "item": "x"}]}}]
sh = ships(V, heads)
ok(sh == [{"k": "misc-prospector", "name": "MISC Prospector", "cls": "MISC_Prospector", "seats": [1], "stock": ["helix-i"]}], f"ships: AI and vehicle seats out, stock head by key: {sh}")

# ---- datasets without stat sheets (the published dumps): the previous file's gear is kept and marked
RED = {"game-weapons": {"shipWeapons": []}, "game-strings-english": {"_redacted": "name keys only", "strings": {}},
       "game-item-tags": {"items": []}, "game-ships": {"vehicles": []}, "game-mining": {"miningModules": []}}
PREV = {"build": "1.0", "gear": {"lasers": [{"k": "helix-i"}], "modules": [], "gadgets": [], "ships": [{"k": "argo-mole"}], "notes": ["n"]}}
kept = bake_gear(RED, PREV)
ok(kept == {**PREV["gear"], "sheets": "1.0"} and "sheets" not in PREV["gear"], "no stat sheets: previous gear kept, marked with its build")
ok(bake_gear(RED, {"build": "2.0", "gear": kept})["sheets"] == "1.0", "no stat sheets: a second carry keeps the build the sheets were read from")
ok(bake_gear(RED) is None and bake_gear(RED, {"build": "1.0", "gear": None}) is None
   and bake_gear(RED, {"build": "1.0", "gear": {**PREV["gear"], "lasers": []}}) is None, "no stat sheets and no usable earlier gear: no gear")
full = bake_gear({**RED, "game-strings-english": {"strings": {}}}, PREV)
ok(full is not None and "sheets" not in full and full["lasers"] == [], "full strings: baked anew, the previous gear is not used")

# ---- real datasets
data = Path(os.environ.get("SC_GAMEDATA") or Path(__file__).resolve().parent.parent.parent / "sc-gamedata") / "data"
names = ("game-weapons", "game-strings-english", "game-item-tags", "game-ships", "game-mining", "game-blueprints")
if all((data / f"{n}.json").exists() for n in names):
    g = bake_gear({n: json.loads((data / f"{n}.json").read_text()) for n in names})
    by = {s["k"]: s for s in g["ships"]}
    ok(by.get("argo-mole", {}).get("seats") == [2, 2, 2] and by.get("misc-prospector", {}).get("seats") == [1] and by.get("drake-golem", {}).get("stock") == ["pitman"],
       "LIVE: MOLE 3 size-2 seats, Prospector 1 size-1 seat, Golem stock Pitman")
    ok(len(g["lasers"]) >= 10 and all(h["max"] > 0 and h["ext"] for h in g["lasers"]) and all(s in (1, 2) for h in g["lasers"] for s in [h["size"]]), "LIVE: ship heads with power and extraction")
    ok(len(g["modules"]) >= 20 and len(g["gadgets"]) >= 5 and all(h.get("craft") for h in g["lasers"]), "LIVE: modules, gadgets, crafting factors")
    last = "mining_gear: all ok" if not fails else f"mining_gear: {fails} failed"
else:
    last = f"mining_gear: fixture ok, real datasets NOT checked (set SC_GAMEDATA)" if not fails else f"mining_gear: {fails} failed"
print(last)
sys.exit(1 if fails else 0)
