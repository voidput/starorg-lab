"""Checks of scripts/version_history.py (game-version history of the missions and blueprints rows).
Run: uv run python tests/build_contracts_history_test.py   (tests/contracts.test.ts runs it too when uv is there)

- normalisers: a slot label spelling change, quality modifiers and a field one snapshot lacks are no change; a craft
  time / amount / material change is;
- snapshots (a fake folder): changes, removed, and a PTU-style bake that must not read a later build; no row `fs` is
  written (added-in is the first-seen index's: build_contracts.py add_first_seen);
- carry-over (no snapshots folder, as in CI): vc / removed kept by id from a fake previous file, an id gone since goes
  to removed (first seen: from that file's first-seen `seen`, mapped onto the table), a previous file's row `fs` is
  never read as a history index, a previous file of a later build is not read, the build table keeps every build of
  the previous file (a re-bake of the same build gives the same table), the new build is "unchecked";
- per-source snapshot lists (versions.has): a build with broker entries and blueprints but no contracts is not in the
  contracts' list; a record missing from a middle snapshot is a gap (removed entry with a back-in index);
- blueprint rewards (contracts) and reward pools (blueprints) are compared; a title / time limit gained or lost counts
  between two dumps of the same _schema only.
"""

from __future__ import annotations

import copy
import gzip
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import version_history as vh  # noqa: E402

fails = 0


def ok(c: bool, m: str) -> None:
    global fails
    print(("ok   " if c else "FAIL ") + m)
    fails += 0 if c else 1


def bp(id_, ct=60, scu=1.0, label="FRAME", mods=None, slot=None, item="iron"):
    opt = {"kind": "choice", "count": 1, "label": label, "options": [{"kind": "resource", "resource": item, "scu": scu, "minQuality": 1}]}
    if mods:
        opt["modifiers"] = mods
    if slot:
        opt["slot"] = slot
    return {"id": id_, "recordName": f"CraftingBlueprintRecord.BP_{id_}", "produces": f"item_{id_}",
            "tiers": [{"craftTimeSeconds": ct, "costs": [{"kind": "choice", "count": 1, "label": "ASPECTS", "options": [opt]}]}]}


# ---- normalisers
a = vh.norm_blueprint(bp("a"))
ok(vh.diff_codes("blueprints", a, vh.norm_blueprint(bp("a", label="Frame:", slot="FRAME"))) == "", "slot label spelling / slot key: no change")
ok(vh.diff_codes("blueprints", a, vh.norm_blueprint(bp("a", mods=[{"property": "x", "kind": "factor", "ranges": []}]))) == "", "quality modifiers: not compared")
ok(vh.diff_codes("blueprints", a, vh.norm_blueprint(bp("a", ct=90))) == "T", "craft time: T")
ok(vh.diff_codes("blueprints", a, vh.norm_blueprint(bp("a", scu=2.0))) == "A", "amount: A")
ok(vh.diff_codes("blueprints", a, vh.norm_blueprint(bp("a", item="gold"))) == "M", "other material: M only")
ok(vh.diff_codes("missions", vh.norm_broker({"type": "x"}), vh.norm_broker({"type": "x", "title": "T"})) == "", "a field one side lacks: not compared")
ok(vh.diff_codes("contracts", vh.norm_contract({"notForRelease": True}), vh.norm_contract({})) == "N", "release state: N")
ok(vh.diff_codes("contracts", vh.norm_contract({"title": "A"}), vh.norm_contract({}), strict=True) == "T", "title lost, same schema: T")
ok(vh.diff_codes("contracts", vh.norm_contract({"title": "A"}), vh.norm_contract({})) == "", "title lost, other schema: not compared")
ok(vh.diff_codes("contracts", vh.norm_contract({"timeToComplete": 20}), vh.norm_contract({}), strict=True) == "C", "time limit lost, same schema: C")
_bpc = frozenset({"blueprintPools"})
ok(vh.diff_codes("contracts", vh.norm_contract({"results": {"blueprintPools": [{"pool": "P1", "chance": 1}]}}, _bpc),
                 vh.norm_contract({"results": {}}, _bpc)) == "B", "blueprint pool lost (the dump states pools): B")
ok(vh.diff_codes("contracts", vh.norm_contract({"results": {"blueprintPools": [{"pool": "P1", "chance": 1}]}}, _bpc),
                 vh.norm_contract({"results": {}})) == "", "blueprint pools: a dump that states none is not compared")
_rb = frozenset({"rewardedBy"})
ok(vh.diff_codes("blueprints", vh.norm_blueprint(dict(bp("a"), rewardedBy=[{"pool": "P1", "contract": "x"}]), _rb),
                 vh.norm_blueprint(dict(bp("a"), rewardedBy=[{"pool": "P1", "contract": "y"}, {"pool": "P2"}]), _rb)) == "R", "reward pools: R (pools, not contracts)")
ok(vh.diff_codes("blueprints", vh.norm_blueprint(dict(bp("a"), rewardedBy=[{"pool": "P1", "contract": "x"}]), _rb),
                 vh.norm_blueprint(dict(bp("a"), rewardedBy=[{"pool": "P1", "contract": "y"}]), _rb)) == "", "reward pools: another contract of the same pool is no change")
ok(vh.vkey("5.0.202.46035") > vh.vkey("4.10.201.48085") and vh.vkey("4.10.201.48085") > vh.vkey("4.9.999.1"), "builds order numerically")


# ---- a fake snapshots folder
def write_snap(root: Path, build: str, blueprints=None, missions=None, contracts=None, schema=None):
    d = root / build
    d.mkdir(parents=True)
    (d / "_snapshot.json").write_text(json.dumps({"build": build, "saved": "2026-01-01T00:00:00Z"}))
    for name, key, recs in (("game-blueprints", "blueprints", blueprints), ("game-missions", "missions", missions),
                            ("game-contracts", "contracts", contracts)):
        if recs is not None:
            with gzip.open(d / f"{name}.json.gz", "wt") as f:
                json.dump({"_build": build, "_schema": schema and f"{name}@{schema}", key: recs}, f)


B1, B2, B3, B4 = "4.10.196.1", "4.10.201.2", "5.0.203.3", "5.0.205.4"
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    write_snap(root, B1, blueprints=[bp("a"), bp("gone")], missions=[{"id": "m1", "title": "x"}])
    write_snap(root, B2, blueprints=[bp("a"), bp("b")], missions=[{"id": "m1", "title": "x"}], contracts=[{"id": "c1"}, {"id": "cg", "title": "Old"}])
    write_snap(root, B3, blueprints=[bp("a", ct=90), bp("b")], missions=[{"id": "m1", "title": "x"}], contracts=[{"id": "c1"}, {"id": "c2"}])
    write_snap(root, B4, blueprints=[bp("a", ct=90), bp("b"), bp("late")], missions=[{"id": "m1", "title": "x"}], contracts=[{"id": "c1"}, {"id": "c2"}])
    write_snap(root, "5.0.202.9", )  # a snapshot holding none of the datasets
    ok([b for b, _ in vh.snapshot_builds(root, B3)] == [B1, B2, "5.0.202.9", B3], "snapshot_builds: numeric order, builds <= the baked one only")

    # a PTU-style bake of B3 (B4 exists and is later: it must not be read)
    data = {"blueprints": {"blueprints": [bp("a", ct=90), bp("b")]}, "missions": {"missions": [{"id": "m1", "title": "x"}]},
            "contracts": {"contracts": [{"id": "c1"}, {"id": "c2"}]}}
    tr = vh.track(vh.snapshot_builds(root, B3), B3, data)
    ok(tr["blueprints"].builds == [B1, B2, B3] and "late" not in tr["blueprints"].first, "PTU-style bake: no later build read")
    mdoc = {"build": B3, "rows": [{"id": "c1", "s": "c"}, {"id": "c2", "s": "c"}, {"id": "m1", "s": "b"}]}
    bdoc = {"build": B3, "rows": [{"id": "a"}, {"id": "b"}]}
    vh.from_snapshots(mdoc, bdoc, {}, tr, B3, "LIVEB", B3)
    v = bdoc["versions"]
    ok(v["builds"] == [B1, B2, B3] and v["last"] == 2 and v["first"] == {"bp": 0} and v["ptu"] == B3, f"blueprint versions table {v}")
    ra, rb = bdoc["rows"]
    ok("fs" not in ra and ra.get("vc") == [[2, "T"]], f"a: craft time changed in B3, no fs written {ra}")
    ok("fs" not in rb and "vc" not in rb, f"b: no change, no fs written {rb}")
    ok(bdoc["removed"] == [["gone", "BP_gone", 0, 0, 1, "bp"]], f"removed: gone after B1 {bdoc['removed']}")
    ok(v["has"] == {"bp": [0, 1, 2]}, f"blueprints: a snapshot in every build {v.get('has')}")
    mv = mdoc["versions"]
    ok(mv["first"] == {"c": 1, "l": 0, "b": 0}, f"missions first per source {mv['first']}")
    c1, c2, m1 = mdoc["rows"]
    ok(all("fs" not in r for r in (c1, c2, m1)), "contracts and broker entries: no fs written (added-in is the index's)")
    ok(mdoc["removed"] == [["cg", "Old", 1, 1, 2, "c"]], f"removed contract {mdoc['removed']}")
    ok(mv["has"] == {"c": [1, 2], "l": [1, 2], "b": [0, 1, 2]}, f"missions: contracts only where they have snapshots {mv.get('has')}")

# ---- a build with broker entries and blueprints but no contracts (as 5.0.202.46035 / 5.0.203.25460), a gap
C1, C2, C3, C4 = "4.10.201.1", "5.0.202.2", "5.0.203.3", "5.0.203.4"
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    write_snap(root, C1, blueprints=[bp("a"), bp("gap")], missions=[{"id": "m1", "title": "x"}], contracts=[{"id": "c1"}], schema=1)
    write_snap(root, C2, blueprints=[bp("a")], missions=[{"id": "m1", "title": "x"}], schema=1)
    write_snap(root, C3, blueprints=[bp("a"), bp("gap")], missions=[{"id": "m1", "title": "x"}], schema=1)
    data = {"blueprints": {"_schema": "game-blueprints@1", "blueprints": [bp("a"), bp("gap")]},
            "missions": {"_schema": "game-missions@1", "missions": [{"id": "m1"}]},
            "contracts": {"_schema": "game-contracts@1", "contracts": [{"id": "c1"}, {"id": "c2"}]}}
    tr = vh.track(vh.snapshot_builds(root, C4), C4, data)
    mdoc = {"build": C4, "rows": [{"id": "c1", "s": "c"}, {"id": "c2", "s": "c"}, {"id": "m1", "s": "b"}]}
    bdoc = {"build": C4, "rows": [{"id": "a"}, {"id": "gap"}]}
    vh.from_snapshots(mdoc, bdoc, {}, tr, C4, C4, None)
    mv = mdoc["versions"]
    ok(mv["builds"] == [C1, C2, C3, C4] and mv["has"]["c"] == [0, 3] and mv["has"]["b"] == [0, 1, 2, 3],
       f"contracts are not in the broker-only builds {mv}")
    ok(mdoc["rows"][2].get("vc") == [[3, "T"]], f"broker title lost between two dumps of the same schema: T {mdoc['rows'][2]}")
    ok(bdoc["removed"] == [["gap", "BP_gap", 0, 0, 1, "bp", 2]], f"blueprint missing from C2 only: a gap {bdoc['removed']}")
    gap_prev = {"build": C4, "versions": bdoc["versions"], "removed": bdoc["removed"], "rows": bdoc["rows"]}

# ---- carry-over (no snapshots)
# row fs = the first-seen index's (into `seen`): z first seen in B2 by the index; y's fs 0 is NOT a history index
prev = {"build": B2, "versions": {"builds": [B1, B2], "first": {"bp": 0}, "last": 1, "from": "snapshots"},
        "seen": {"builds": [["1.0.1.1", "1.0", ""], [B2, "4.10", "LIVE"]], "base": 0, "baseV": "4.10"},
        "removed": [["w", "W", 0, 0, 1]],
        "rows": [{"id": "x", "n": "X"}, {"id": "y", "n": "Y", "fs": 0, "vc": [[1, "T"]]}, {"id": "z", "n": "Z", "fs": 1}]}
later = {"build": "9.9.9.9", "versions": {"builds": ["9.9.9.9"], "first": {"bp": 0}, "last": 0},
         "rows": [{"id": "n", "n": "N"}]}
doc = {"build": B3, "rows": [{"id": "x"}, {"id": "y"}, {"id": "n"}]}
vh.carry_over(doc, [copy.deepcopy(prev), later], B3, None, None, ("bp",))
v = doc["versions"]
b = v["builds"]
x, y, n = doc["rows"]
ok(b == [B1, B2, B3] and v["from"] == "carried" and v["first"] == {"bp": 0} and v["last"] == 2, f"carried table {v}")
ok(y.get("vc") == [[1, "T"]] and all("fs" not in r for r in (x, y, n)), "carried: vc kept by id, no fs written")
ok("9.9.9.9" not in b, "carried: the later file is not read")
rem = {r[0]: r for r in doc["removed"]}
ok(rem.get("w") == ["w", "W", 0, 0, 1, "bp"] and rem.get("z") == ["z", "Z", 1, 1, 2, "bp"],
   f"carried: removed kept, z gone in B3, first seen B2 by the previous file's index {doc['removed']}")
# no first-seen index in the previous file: a gone record's first is the oldest previous file holding it
noidx = {k: x for k, x in copy.deepcopy(prev).items() if k != "seen"}
docn = {"build": B3, "rows": [{"id": "x"}]}
vh.carry_over(docn, [noidx], B3, None, None, ("bp",))
ok({r[0]: r for r in docn["removed"]}.get("z") == ["z", "Z", 1, 1, 2, "bp"], f"carried without an index: z first = its file's build {docn['removed']}")
ok(v["unchecked"] == [2], "carried: the new build is unchecked (its changes are not looked for)")
# a previous file baked before game versions: its rows are "since its build or earlier"
old = {"build": B2, "rows": [{"id": "x", "n": "X"}]}
doc2 = {"build": B3, "rows": [{"id": "x"}, {"id": "n"}]}
vh.carry_over(doc2, [old], B3, None, None, ("bp",))
ok(doc2["versions"]["builds"] == [B2, B3] and doc2["versions"]["first"] == {"bp": 0} and all("fs" not in r for r in doc2["rows"]),
   f"carried from a file without versions {doc2}")
# rebaking the same build keeps everything as it was
doc3 = {"build": B2, "rows": [{"id": "x"}, {"id": "y"}, {"id": "z"}]}
vh.carry_over(doc3, [copy.deepcopy(prev)], B2, None, None, ("bp",))
ok([r.get("vc") for r in doc3["rows"]] == [None, [[1, "T"]], None] and [r[0] for r in doc3["removed"]] == ["w"], "carried: rebaking the same build changes nothing")
ok(doc3["versions"]["builds"] == prev["versions"]["builds"] and "unchecked" not in doc3["versions"], f"carried: same build table, nothing unchecked {doc3['versions']}")
# a previous table with builds no row / change / removed entry points at: kept (pickers and shared links)
wide = {"build": B3, "versions": {"builds": [B1, "4.10.199.7", B2, "5.0.202.8", B3], "first": {"bp": 0}, "last": 4,
                                  "has": {"bp": [0, 1, 2, 3, 4]}, "from": "snapshots"}, "removed": [], "rows": [{"id": "x", "n": "X"}]}
doc4 = {"build": B3, "rows": [{"id": "x"}]}
vh.carry_over(doc4, [copy.deepcopy(wide)], B3, None, None, ("bp",))
ok(doc4["versions"]["builds"] == wide["versions"]["builds"] and doc4["versions"]["has"] == wide["versions"]["has"], f"carried re-bake: same versions.builds / has {doc4['versions']}")
doc5 = {"build": B4, "rows": [{"id": "x"}]}
vh.carry_over(doc5, [copy.deepcopy(wide)], B4, None, None, ("bp",))
ok(doc5["versions"]["builds"] == wide["versions"]["builds"] + [B4] and doc5["versions"]["unchecked"] == [5], f"carried new build: every old build kept, the new one unchecked {doc5['versions']}")
# a gap survives a carried bake; a carried id back after being removed becomes a gap
doc6 = {"build": "5.0.205.9", "rows": [{"id": "a"}, {"id": "gap"}]}
vh.carry_over(doc6, [copy.deepcopy(gap_prev)], "5.0.205.9", None, None, ("bp",))
ok([r for r in doc6["removed"] if r[0] == "gap"] == [["gap", "BP_gap", 0, 0, 1, "bp", 2]], f"carried: gap kept {doc6['removed']}")
back = {"build": B2, "versions": {"builds": [B1, B2], "first": {"bp": 0}, "last": 1}, "removed": [["r", "R", 0, 0, 1]],
        "rows": [{"id": "x", "n": "X"}]}
doc7 = {"build": B3, "rows": [{"id": "x"}, {"id": "r"}]}
vh.carry_over(doc7, [back], B3, None, None, ("bp",))
ok(doc7["removed"] == [["r", "R", 0, 0, 1, "bp", 2]], f"carried: a removed id back again is a gap {doc7['removed']}")

# the CI case on the real baked files: a carried re-bake of the same build keeps the build table, the per-kind snapshot
# lists, every row's history and the removed list
PUB = Path(__file__).resolve().parent.parent / "public"
for page, keys in (("missions", ("c", "l", "b")), ("blueprints", ("bp",))):
    files = [PUB / f"{page}{sfx}.json" for sfx in ("", "-ptu")]
    if not all(f.is_file() for f in files):
        print(f"skip {page}: no baked public files")
        continue
    prevs = [json.loads(f.read_text()) for f in files]
    for cur in prevs:
        if "versions" not in cur:
            continue
        # rows as the baker has them when the history runs: no vc yet (fs / pt are the first-seen index's: kept, not read)
        doc = {"build": cur["build"], "rows": [{k: x for k, x in o.items() if k != "vc"} for o in cur["rows"]]}
        vh.carry_over(doc, copy.deepcopy(prevs), cur["build"], None, None, keys)
        v, w = doc["versions"], cur["versions"]
        same_rows = all(a.get("vc") == b.get("vc") for a, b in zip(doc["rows"], cur["rows"]))
        ok(v["builds"] == w["builds"] and v.get("has") == w.get("has") and v["first"] == w["first"] and "unchecked" not in v
           and same_rows and doc["removed"] == cur["removed"],
           f"{page} {cur['build']}: carried re-bake (no snapshots) = the snapshot bake ({len(v['builds'])} builds, rows {'same' if same_rows else 'DIFFER'})")

print(f"build_contracts_history: {fails} failed" if fails else "build_contracts_history: all ok")
sys.exit(1 if fails else 0)
