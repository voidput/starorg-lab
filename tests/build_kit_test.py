"""Checks of scripts/build_kit.py. Run: uv run python tests/build_kit_test.py

- fixture (always): templates and nameless rows dropped, shared profile table, compact rows, deterministic output,
  a profile whose rows disagree stops the bake, a build mismatch between the two datasets stops it;
- real datasets (when $SC_GAMEDATA has them): baking twice gives the same bytes, and the committed public/kit*.json
  equals a fresh bake when it is of the same build.

A channel without datasets is skipped and the last line says so ("real datasets NOT checked"); set
KIT_TEST_REQUIRE_DATA=1 to make such a skip a failure.
"""

from __future__ import annotations

import copy
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from build_kit import CHANNELS, GAMEDATA, ROOT, bake, dump, load  # noqa: E402

fails = 0


def ok(c: bool, m: str) -> None:
    global fails
    print(("ok   " if c else "FAIL ") + m)
    fails += 0 if c else 1


def verdict(fails: int, no_data: list[str], other_build: list[str], require: bool) -> tuple[str, int]:
    """last line and exit code: never 'all ok' when part of the real-data check did not run"""
    if fails:
        return f"build_kit: {fails} failed", 1
    if no_data and require:
        return f"build_kit: FAIL real datasets missing for {', '.join(no_data)} (KIT_TEST_REQUIRE_DATA=1)", 1
    if no_data:
        return f"build_kit: fixture ok, real datasets NOT checked for {', '.join(no_data)} (set SC_GAMEDATA)", 0
    if other_build:
        return f"build_kit: all ok; committed file not compared for {', '.join(other_build)} (other build)", 0
    return "build_kit: all ok", 0


ok(verdict(0, [], [], False) == ("build_kit: all ok", 0), "verdict: everything ran -> all ok")
ok(verdict(0, ["LIVE"], [], False)[1] == 0 and "NOT checked" in verdict(0, ["LIVE"], [], False)[0], "verdict: a skipped channel is named, not 'all ok'")
ok(verdict(0, ["LIVE"], [], True)[1] == 1, "verdict: KIT_TEST_REQUIRE_DATA turns a skip into a failure")
ok("all ok" not in verdict(0, [], ["PTU"], False)[0].split(";")[1], "verdict: an uncompared committed file is named")
ok(verdict(2, [], [], False)[1] == 1, "verdict: failures fail")


def res(m: float, cap: float | None = None) -> dict:
    return {t: ({"multiplier": m, "damageCap": cap} if cap else {"multiplier": m}) for t in ("physical", "energy", "stun")}


ARMOR = {"_build": "1.0", "armor": [
    {"name": "Heavy Helm", "recordName": "EntityClassDefinition.A_Helm", "slot": "Helmet", "weight": "Heavy", "mass": 5,
     "resistanceProfile": "HeavyArmor", "resistances": res(0.6), "temperatureMin": -70, "temperatureMax": 100},
    {"name": "Big Helm", "recordName": "EntityClassDefinition.b_helm", "slot": "Helmet", "weight": "Heavy", "mass": 9,
     "resistanceProfile": "SuperHeavyArmor", "resistances": res(0.125, 45)},
    {"name": "Suit", "recordName": "EntityClassDefinition.suit", "slot": "Undersuit", "mass": 1,
     "resistanceProfile": "UndersuitArmor", "resistances": res(0.95)},
    {"name": "Pack", "recordName": "EntityClassDefinition.pack", "slot": "Backpack", "mass": 3, "storageMicroScu": 90000},
    {"name": "", "recordName": "EntityClassDefinition.nameless", "slot": "Core", "mass": 3},
    {"name": "@item_key", "recordName": "EntityClassDefinition.keyname", "slot": "Core", "mass": 3},
    {"name": "Gloves", "recordName": "EntityClassDefinition.gloves", "slot": "Hands", "mass": 1},
]}
WEAPONS = {"_build": "1.0", "fpsWeapons": [
    {"name": "Rifle", "recordName": "EntityClassDefinition.Rifle_01", "subType": "Medium", "size": 3, "mass": 2.65, "fireRate": 810,
     "ammoCapacity": 60, "modes": [{"name": "Auto", "kind": "rapid", "fireRate": 810, "pellets": 1, "damageMultiplier": 1, "spread": {}, "alpha": 12, "dps": 162}],
     "ammo": {"recordName": "AmmoParams.x", "magazine": "rifle_mag", "speed": 900, "range": 1000, "capacity": 60, "damage": {"physical": 12, "energy": 0},
              "falloff": {"physical": {"minDistance": 50, "perMeter": 0.1, "floor": 6}}, "pierce": {}}},
    {"name": "Rifle", "recordName": "EntityClassDefinition.rifle_template", "isTemplate": True, "mass": 2, "modes": []},
    {"name": "Tool", "recordName": "EntityClassDefinition.tool", "subType": "Gadget", "mass": 1.2, "modes": [{"name": "Use", "kind": "other"}]},
]}

doc = bake("live", copy.deepcopy(ARMOR), copy.deepcopy(WEAPONS))
ok(dump(doc) == dump(bake("live", copy.deepcopy(ARMOR), copy.deepcopy(WEAPONS))), "fixture: same input, same bytes")
ok([r[0] for r in doc["armor"]] == ["suit", "b_helm", "a_helm", "pack"], "fixture: nameless, key-named and unknown-slot rows dropped; slot then name order, ids lower case")
ok([p["id"] for p in doc["profiles"]] == ["HeavyArmor", "SuperHeavyArmor", "UndersuitArmor"], "fixture: one shared profile per name, sorted")
cols = doc["armorCols"]
helm = dict(zip(cols, doc["armor"][2]))
ok(doc["profiles"][helm["profile"]]["res"]["physical"] == [0.6] and helm["tMin"] == -70 and helm["storage"] is None, "fixture: row points at its profile; absent fields are null")
ok(doc["profiles"][1]["res"]["physical"] == [0.125, 45], "fixture: damageCap kept as [multiplier, cap]")
ok(dict(zip(cols, doc["armor"][3]))["profile"] is None, "fixture: a backpack has no profile")
ok([w["id"] for w in doc["weapons"]] == ["tool", "rifle_01"], "fixture: templates dropped, sorted by type then name")
r = doc["weapons"][1]
ok(r["ammo"]["damage"] == {"physical": 12} and "recordName" not in r["ammo"] and "spread" not in r["modes"][0] and r["ammo"]["falloff"]["physical"]["floor"] == 6,
   "fixture: weapons trimmed (zero damage, ammo record name and spread dropped; falloff kept)")

bad = copy.deepcopy(ARMOR)
bad["armor"].append({"name": "Odd", "recordName": "EntityClassDefinition.odd", "slot": "Arms", "resistanceProfile": "HeavyArmor", "resistances": res(0.5)})
try:
    bake("live", bad, copy.deepcopy(WEAPONS))
    ok(False, "fixture: a profile whose rows disagree stops the bake")
except SystemExit:
    ok(True, "fixture: a profile whose rows disagree stops the bake")
try:
    bake("live", copy.deepcopy(ARMOR), {**WEAPONS, "_build": "2.0"})
    ok(False, "fixture: a build mismatch stops the bake")
except SystemExit:
    ok(True, "fixture: a build mismatch stops the bake")

no_data: list[str] = []
other_build: list[str] = []
for ch, (data_dir, out_name, label) in CHANNELS.items():
    data = GAMEDATA / data_dir
    if not (data / "game-armor.json").exists() or not (data / "game-weapons.json").exists():
        print(f"skip {label}: no datasets under {data}")
        no_data.append(label)
        continue
    a, w = load(data / "game-armor.json"), load(data / "game-weapons.json")
    one, two = dump(bake(ch, copy.deepcopy(a), copy.deepcopy(w))), dump(bake(ch, a, w))
    ok(one == two, f"{label}: baking twice gives the same bytes")
    out = ROOT / "public" / out_name
    if out.exists() and load(out).get("build") == a.get("_build"):
        ok(out.read_text() == one, f"{label}: committed {out_name} equals a fresh bake of build {a.get('_build')}")
    else:
        print(f"skip {label}: {out_name} is of another build than the datasets")
        other_build.append(label)

line, code = verdict(fails, no_data, other_build, os.environ.get("KIT_TEST_REQUIRE_DATA") == "1")
print(line)
sys.exit(code)
