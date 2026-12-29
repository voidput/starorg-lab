"""Bake public/cargo.json: the cargo grids of every ship, in grid cells (cargo grids page, cargo.html).

A cargo grid is an item on a ship's hardpoint that points at an InventoryContainer record. That record holds the
grid's inside size in metres (interiorDimensions) and the smallest and largest item it lists (minPermittedItemSize,
maxPermittedItemSize). One grid cell is 1.25 m, the side of a 1 SCU box, so a grid of 5 x 7.5 x 5 m is 4 x 6 x 4
cells and holds 96 SCU.

Sources, one build:
- public/ttk(-ptu).json (bake it first): the ship list with names and roles. Its build must equal the datasets'.
- sc-gamedata data/game-ships.json: vehicles[].loadout.cargoGrids (grid item, count, hardpoints) and
  totals.cargoScu.
- raw records (scripts/records.py, a StarBreaker dump stamped with its build): the grid item's entity record
  (SCItemInventoryContainerComponentParams.containerParams) and the InventoryContainer it names. The datasets do
  not carry grid sizes, so this is a local bake, like build_ordnance.py.

Also baked, for the page's Loading and Cargo services cards:
- sc-gamedata data/game-cargo.json `loading` and data/game-shops.json `commodities`: the auto-loading seconds and
  fee, a base value and a value per box size.
- raw records landingpadsize/*.json: the game's landing pad sizes (the largest ship each takes), and each ship's
  bounding box from game-ships.json, so the page can name the smallest size a ship fits.
- sc-gamedata data/game-starmap.json: the places whose record lists a freight elevator, a loading dock or docking,
  with their hangars and pads.
Each of the three is left out, with a line printed, when its source is missing or of another build.

Modules: a ship port that carries a Module item (the Galaxy's module bay, the Retaliator's front and rear bays)
takes any module with the same tags. A module's cargo grids are the CargoGrid items in its own loadout, however
deep (a grid on the module's lift counts). They are baked as `mods` beside the ship's own grids, one entry per
module that adds cargo and is not the one fitted as delivered; a ship whose only cargo is in modules is baked too.

Quantum drive: each ship's drive as delivered (game-ships loadout.quantumDrives, joined by record name to
game-ship-components quantumDrives[].stats) as `qd` = [drive speed m/s, stage one and stage two acceleration m/s2,
spool-up seconds, cooldown seconds] with its name `qdn`, for the trade page's round times. `drive` at the top is
the one most ships are delivered with, used for a hold typed in without a ship. Left out when the components
dataset is missing or of another build.

Checks, each fatal: a grid whose size is not whole cells, and a ship whose grids do not add up to its
totals.cargoScu. A grid item with no container record holds nothing and is listed (the Hull A's cargo plate, the
Javelin's grids); a ship left with no cargo is not baked.

Where a grid sits in the ship is in the ship's model, not in these records: the page lays the grids out side by
side.

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata).

Usage:
  uv run python scripts/records.py --channel live && uv run python scripts/build_cargo.py   # -> public/cargo.json
  uv run python scripts/records.py --channel ptu && uv run python scripts/build_cargo.py --channel ptu
Each run also refreshes public/cargo-channels.json (channel -> file, build).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from records import records_for  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
# channel -> (datasets dir, ttk file, out file, label)
CHANNELS = {
    "live": ("data", "ttk.json", "cargo.json", "LIVE"),
    "ptu": ("data-ptu", "ttk-ptu.json", "cargo-ptu.json", "PTU"),
}
INDEX = ROOT / "public/cargo-channels.json"
CELL = 1.25  # metres: the side of a 1 SCU box
RECORDS_MARK = "libs/foundry/records/"


def load(p: Path):
    return json.loads(p.read_text())


def cells(vec: dict, what: str) -> list[int]:
    """A Vec3 in metres as whole grid cells [x, y, z]; exits when it is not a whole number of cells."""
    out = []
    for axis in "xyz":
        c = vec[axis] / CELL
        if abs(c - round(c)) > 1e-6:
            raise SystemExit(f"{what}: {vec[axis]} m on {axis} is not a whole number of {CELL} m cells")
        out.append(round(c))
    return out


def grid_label(item: str) -> str:
    """'DRAK_Caterpillar_CargoGrid_Module_Walkway' -> 'Module walkway'; a grid with no suffix is 'Main'."""
    tail = re.split(r"cargo_?grid", item, flags=re.I)[-1].strip("_")
    words = [w for w in tail.split("_") if w]
    return " ".join(words).capitalize() if words else "Main"


def entity_index(rec: Path) -> dict[str, Path]:
    """Lower-case record file name -> path, for the entity records (a grid item is found by its name)."""
    out: dict[str, Path] = {}
    for dp, _, files in os.walk(rec / "entities"):
        for f in files:
            if f.endswith(".json"):
                out.setdefault(f[:-5].lower(), Path(dp) / f)
    return out


def container_of(item: str, ent: dict[str, Path], rec: Path) -> dict | None:
    """The InventoryContainer record a grid item points at, None when the item or its container is missing."""
    p = ent.get(item.lower())
    if not p:
        return None
    for c in load(p)["_RecordValue_"].get("Components") or []:
        if c.get("_Type_") == "SCItemInventoryContainerComponentParams":
            ref = c.get("containerParams")
            if not ref or RECORDS_MARK not in ref:
                return None
            q = rec / ref.split(RECORDS_MARK, 1)[1]
            return load(q)["_RecordValue_"] if q.is_file() else None
    return None


def component(value: dict, kind: str) -> dict:
    return next((c for c in value.get("Components") or [] if isinstance(c, dict) and c.get("_Type_") == kind), {})


def loadout_items(value: dict):
    """(port name, item record file name in lower case) of an entity's default loadout, nested entries too."""
    def walk(entries):
        for e in entries or []:
            ref = e.get("entityClassReference")
            name = Path(ref).stem if isinstance(ref, str) and RECORDS_MARK in ref else e.get("entityClassName") or ""
            if name:
                yield e.get("itemPortName") or "", name.lower()
            yield from walk((e.get("loadout") or {}).get("entries"))
    yield from walk((component(value, "SEntityComponentDefaultLoadoutParams").get("loadout") or {}).get("entries"))


def attach_of(key: str, ent: dict[str, Path]) -> tuple[dict, dict]:
    """(the entity record's value, its AttachDef), two empty dicts when there is no such record."""
    p = ent.get(key)
    value = load(p).get("_RecordValue_") if p else None
    if not isinstance(value, dict):
        return {}, {}
    return value, component(value, "SAttachableComponentParams").get("AttachDef") or {}


def grid_row(item: str, box: dict, count: int, what: str) -> dict:
    kind = box.get("inventoryType") or {}
    row = {"n": grid_label(item), "d": cells(box["interiorDimensions"], what), "c": count}
    # the smallest and largest item the record lists, in cells, kept only when it could change what fits
    mx, mn = kind.get("maxPermittedItemSize"), kind.get("minPermittedItemSize")
    if mx:
        row["max"] = [round(mx[a] / CELL, 3) for a in "xyz"]
    if mn and any(mn[a] / CELL > 1 + 1e-6 for a in "xyz"):
        row["min"] = [round(mn[a] / CELL, 3) for a in "xyz"]
    return row


def module_grids(key: str, ent: dict[str, Path], rec: Path, what: str, depth: int = 0) -> list[dict]:
    """The cargo grids in a module's own loadout, the same grid item counted once per port it sits on."""
    found: dict[str, int] = {}

    def walk(k: str, d: int) -> None:
        value, a = attach_of(k, ent)
        if not value or d > 5:
            return
        if a.get("Type") == "CargoGrid":
            found[k] = found.get(k, 0) + 1
        for _, item in loadout_items(value):
            walk(item, d + 1)

    walk(key, depth)
    rows = []
    for k, count in found.items():
        box = container_of(k, ent, rec)
        if box:
            rows.append(grid_row(ent[k].stem, box, count, f"{what} {k}"))
    return rows


def nested_grids(ship_id: str, ent: dict[str, Path]) -> dict[str, int]:
    """Every cargo grid item in a ship's default loadout, however deep (behind a door, a lift, a cargo bay), with
    how many ports hold it. The grids inside a swappable module are not the ship's own: modules_of counts those."""
    found: dict[str, int] = {}

    def walk(k: str, d: int) -> None:
        value, a = attach_of(k, ent)
        if not value or d > 6 or (d and a.get("Type") == "Module"):
            return
        if a.get("Type") == "CargoGrid":
            found[k] = found.get(k, 0) + 1
        for _, item in loadout_items(value):
            walk(item, d + 1)

    walk(ship_id.lower(), 0)
    return found


def module_index(ent: dict[str, Path]) -> dict[str, list[str]]:
    """Module tags -> the module record keys that carry them (a module fits the ports its tags name)."""
    out: dict[str, list[str]] = {}
    for key, path in ent.items():
        if "module" not in key:
            continue
        _, a = attach_of(key, ent)
        if a.get("Type") == "Module" and a.get("Tags"):
            out.setdefault(a["Tags"], []).append(key)
    return out


def words(text: str) -> str:
    return " ".join(w for w in text.split("_") if w).capitalize()


def modules_of(ship_id: str, ent: dict[str, Path], rec: Path, by_tags: dict[str, list[str]], name: str) -> list[dict]:
    """The modules a ship can swap in that add cargo: `p` the bay, `n` the module, its grids and SCU."""
    value, _ = attach_of(ship_id.lower(), ent)
    out = []
    for port, fitted in loadout_items(value) if value else []:
        _, a = attach_of(fitted, ent)
        if a.get("Type") != "Module" or not a.get("Tags"):
            continue
        bay = words(re.sub(r"^hardpoint_", "", port))
        for key in sorted(by_tags.get(a["Tags"], [])):
            grids = [] if key == fitted else module_grids(key, ent, rec, name)
            scu = sum(g["d"][0] * g["d"][1] * g["d"][2] * g["c"] for g in grids)
            if scu:
                label = words(re.split(r"_module_", ent[key].stem, flags=re.I)[-1])
                out.append({"p": bay, "n": label, "scu": scu, "grids": grids})
    return out


SIZES = (1, 2, 4, 8, 16, 24, 32)  # box sizes in SCU
PAD_LETTER = {"Small": "S", "Medium": "M", "Large": "L", "XLarge": "XL"}  # as the starmap's amenities name them
SERVICES = (("fe", "freight elevator"), ("ld", "loading dock"), ("dk", "docking"))


def dataset(ddir: str, name: str, build: str) -> dict | None:
    """A sc-gamedata dataset of this build, None when it is missing or of another build."""
    p = GAMEDATA / ddir / name
    if not p.is_file():
        return None
    d = load(p)
    return d if d.get("_build") == build else None


def loading_rules(ddir: str, build: str) -> dict | None:
    """Auto-loading: base seconds to load and unload, base fee, and per box size [load s, unload s, aUEC]."""
    cargo, shops = dataset(ddir, "game-cargo.json", build), dataset(ddir, "game-shops.json", build)
    if not cargo or not shops:
        return None
    ld, pr = cargo.get("loading") or {}, shops.get("commodities") or {}

    def per_box(rows) -> dict[float, float]:
        return {r["scu"]: r["value"] for r in rows or [] if isinstance(r, dict) and "scu" in r and "value" in r}

    load_s, unload_s, fee = per_box(ld.get("autoLoadingBoxLoadingTime")), per_box(ld.get("autoLoadingBoxUnloadingTime")), per_box(pr.get("autoLoadingBoxPrices"))
    base = [ld.get("autoLoadingBaseLoadingTime"), ld.get("autoLoadingBaseUnloadingTime"), pr.get("autoLoadingBasePrice")]
    if any(not isinstance(b, (int, float)) for b in base) or any(s not in m for s in SIZES for m in (load_s, unload_s, fee)):
        return None
    return {"load": base[0], "unload": base[1], "fee": base[2], "box": {str(s): [load_s[s], unload_s[s], fee[s]] for s in SIZES}}


def pad_sizes(rec: Path) -> list[dict]:
    """The game's landing pad sizes, smallest first: name, the amenity letter, the largest ship in metres."""
    rows = []
    for p in sorted((rec / "landingpadsize").glob("*.json")):
        d = load(p)
        v, name = d["_RecordValue_"], d["_RecordName_"].split(".")[-1]
        row = {"n": name, "s": [v["shipSize"][a] for a in "xyz"]}
        if name in PAD_LETTER:
            row["l"] = PAD_LETTER[name]
        rows.append((v["id"], row))
    return [r for _, r in sorted(rows, key=lambda x: x[0])]


def service_places(ddir: str, build: str) -> list[dict] | None:
    """Places whose starmap record lists a cargo service: flags, the body or station they are at, hangars and pads."""
    sm = dataset(ddir, "game-starmap.json", build)
    if not sm:
        return None
    out = []
    for loc in sm.get("locations") or []:
        am = [a for a in loc.get("amenities") or [] if isinstance(a, str)]
        flags = {k: 1 for k, word in SERVICES if any(word in a.lower() for a in am)}
        # a record with no system is a template, not a place
        if not flags or not loc.get("system"):
            continue
        path = loc.get("path") or []
        row = {"n": loc.get("displayName") or loc["name"], "sys": loc.get("system") or "", **flags}
        if path and path[-1] != row["sys"]:
            row["at"] = path[-1]
        land = [a for a in am if a.startswith(("Hangar", "Landing Pad"))]
        if land:
            row["land"] = land
        out.append(row)
    out.sort(key=lambda r: (r["sys"], r["n"]))
    return out


def bake(channel: str) -> tuple[dict, list[str]]:
    ddir, ttk_file, _, _ = CHANNELS[channel]
    ships_ds = load(GAMEDATA / ddir / "game-ships.json")
    build = ships_ds["_build"]
    ttk = load(ROOT / "public" / ttk_file)
    if ttk.get("build") != build:
        raise SystemExit(f"public/{ttk_file} is build {ttk.get('build')}, datasets are {build}: bake ttk first")
    rec = records_for(channel, build)
    ent = entity_index(rec)
    by_id = {v["recordName"].split(".")[-1]: v for v in ships_ds["vehicles"]}
    by_tags = module_index(ent)
    comps = dataset(ddir, "game-ship-components.json", build) or {}
    drives = {d["recordName"].split(".")[-1]: d for d in comps.get("quantumDrives") or [] if d.get("stats")}
    QD = ("driveSpeed", "stageOneAccelRate", "stageTwoAccelRate", "spoolUpTime", "cooldownTime")
    fitted_drives: dict[str, int] = {}

    ships, left_out = [], []
    for s in ttk["ships"]:
        v = by_id.get(s["id"]) or {}
        # game-ships lists only the grids on the ship's own ports; the records also give those a level down
        listed = [{"item": g["item"], "count": g.get("count") or 1} for g in (v.get("loadout") or {}).get("cargoGrids") or []]
        total = (v.get("totals") or {}).get("cargoScu") or 0
        have = {g["item"].lower(): g["count"] for g in listed}
        for k, count in nested_grids(s["id"], ent).items():
            if k not in have:
                # a nested "grid" that permits no item (a fitted gadget's own storage) is no cargo space
                mx = ((container_of(k, ent, rec) or {}).get("inventoryType") or {}).get("maxPermittedItemSize")
                if mx and not any(mx[a] for a in "xyz"):
                    continue
                listed.append({"item": ent[k].stem, "count": count})
            elif have[k] != count:
                raise SystemExit(f"{s['name']}: {k} is on {count} ports in the records, game-ships says {have[k]}")
        mods = modules_of(s["id"], ent, rec, by_tags, s["name"])
        if not listed and not mods:
            continue
        grids, missing = [], []
        for g in listed:
            box = container_of(g["item"], ent, rec)
            if not box:
                missing.append(g["item"])
                continue
            grids.append(grid_row(g["item"], box, g.get("count") or 1, f"{s['name']} {g['item']}"))
        # an item with no container holds nothing (the Hull A's cargo plate, the Javelin's grids): the total decides
        if missing:
            left_out.append(f"{s['name']}: no container record for {', '.join(missing)}")
        scu = sum(g["d"][0] * g["d"][1] * g["d"][2] * g["c"] for g in grids)
        if scu < total:
            raise SystemExit(f"{s['name']}: grids add up to {scu} SCU, game-ships says {total}")
        if scu > 0 or mods:
            row = {"id": s["id"], "name": s["name"], "role": s.get("role") or "", "scu": scu, "grids": grids}
            if mods:
                row["mods"] = mods
            d = next((drives[q["item"]] for q in (v.get("loadout") or {}).get("quantumDrives") or [] if q.get("item") in drives), None)
            if d and all(isinstance(d["stats"].get(k), (int, float)) and d["stats"][k] > 0 for k in QD):
                row["qd"], row["qdn"] = [d["stats"][k] for k in QD], d["name"]
                fitted_drives[d["recordName"].split(".")[-1]] = fitted_drives.get(d["recordName"].split(".")[-1], 0) + 1
            bb = v.get("boundingBox") or {}
            if all(isinstance(bb.get(a), (int, float)) and bb[a] > 0 for a in "xyz"):
                row["bb"] = [bb[a] for a in "xyz"]
            ships.append(row)
    ships.sort(key=lambda r: r["name"])
    doc = {"channel": channel, "build": build, "cell": CELL, "ships": ships}
    if fitted_drives:
        common = drives[min(fitted_drives, key=lambda k: (-fitted_drives[k], k))]
        doc["drive"] = {"n": common["name"], "v": [common["stats"][k] for k in QD]}
    else:
        left_out.append(f"quantum drives: no game-ship-components of build {build}, left out")
    extras = {"loading": loading_rules(ddir, build), "pads": pad_sizes(rec) or None, "places": service_places(ddir, build)}
    for key, value in extras.items():
        if value:
            doc[key] = value
        else:
            left_out.append(f"{key}: no source of build {build}, left out")
    return doc, left_out


def write_index() -> None:
    rows = {}
    for ch, (_, _, fn, label) in CHANNELS.items():
        p = ROOT / "public" / fn
        if p.exists():
            rows[ch] = {"id": ch, "label": label, "file": fn, "build": load(p).get("build")}
    INDEX.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    doc, left_out = bake(args.channel)
    out = ROOT / "public" / CHANNELS[args.channel][2]
    out.write_text(json.dumps(doc, separators=(",", ":")))
    write_index()
    grids = sum(g["c"] for s in doc["ships"] for g in s["grids"])
    print(f"{out.name}: build {doc['build']}, {len(doc['ships'])} ships, {grids} grids, {out.stat().st_size} bytes")
    for line in left_out:
        print(f"  left out: {line}")
    if doc.get("loading"):
        print(f"  auto-loading: {doc['loading']}")
    print(f"  pad sizes: {[p['n'] for p in doc.get('pads') or []]}, places with a cargo service: {len(doc.get('places') or [])}")
    cat = next((s for s in doc["ships"] if s["id"] == "DRAK_Caterpillar"), None)
    if cat:
        print(f"  Caterpillar: {cat['scu']} SCU, {cat['grids']}")


if __name__ == "__main__":
    main()
