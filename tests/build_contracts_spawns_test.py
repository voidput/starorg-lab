"""Checks of build_contracts.spawn_groups: game-mission-spawns.json -> the rows' `sw` ([role, wave, skill | -1, ace]).
Run: uv run python tests/build_contracts_spawns_test.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from build_contracts import spawn_groups  # noqa: E402

fails = 0


def ok(c: bool, m: str) -> None:
    global fails
    print(("ok   " if c else "FAIL ") + m)
    fails += 0 if c else 1


doc = {"_build": "x", "contracts": {
    "AB-12": [
        {"role": "Hostile", "wave": 1, "skill": 50, "ships": ["Arrow"], "crewManifest": "AI/CrewManifest/X"},
        {"role": "Hostile", "wave": 2, "skill": 85.0, "ace": True, "aceNpc": ["PU_Human_..._AcePilot"]},
        {"role": "Target", "wave": 0, "ace": "yes"},
    ],
    "cd-34": [{"role": "", "wave": 1}, {"role": "Hostile", "wave": 1.5}, {"role": "Hostile", "wave": True}, "junk"],
    "ef-56": [{"role": " Escort ", "skill": 140}],
}}
g = spawn_groups(doc)
ok(g.get("ab-12") == [["Hostile", 1, 50, 0], ["Hostile", 2, 85, 1], ["Target", 0, -1, 0]], "ids lower case; skill whole; ace only when true")
ok("cd-34" not in g, "groups with no role or a bad wave are dropped; a contract left with none has no entry")
ok(g.get("ef-56") == [["Escort", 0, -1, 0]], "role trimmed, wave defaults to 0, skill out of 0..100 reads as none")
ok(spawn_groups(None) == {} and spawn_groups({"contracts": []}) == {}, "no file or a bad shape: nothing")

sys.exit(1 if fails else 0)
