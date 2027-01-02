"""Bake scripts/data/loadout-ports(-ptu).json: the slot size limits and the engine power request the parsed sc-gamedata
datasets do not publish. build_loadout.py merges the file into public/loadout(-ptu).json when its build matches.

Sources, all of one game build (checked against public/loadout*.json):
- raw DataCore records (scripts/records.py): SItemPortContainerComponentParams of ships, gun mounts and missile racks
  (MinSize, MaxSize, Types, RequiredPortTags), and the ItemResourceComponentParams of each ship's flight controller
  (Power segments asked for and the smallest share of them it runs on)
- the vehicle definition XML (Data/Scripts/Entities/Vehicles/Implementations/Xml, CryXmlB) read from Data.p4k with
  StarBreaker: the ItemPort elements of the component slots (power plant, coolers, shields, quantum drive, radar)

Output: {build, bespoke: [item ids], fits: [[item ids], ...], ships: {<ship id>: {engine: [max, min] | absent, slots:
{<slot key>: {lim: [min, max], fit: <index in fits>}}}}}. `lim` is there only when it is not [stock size, stock size]. `bespoke` = items whose record
asks for port tags (RequiredTags): they fit no slot by size alone. `fit` = the exact list for a gun or missile slot whose
types and tags make it differ from the plain rule "an item of the category, in the size range, not bespoke".
A slot found in neither source is left out; the page then keeps to the stock item's size.

Usage (after scripts/build_loadout.py, then run build_loadout.py again to merge):
  uv run python scripts/records.py --channel live      # or point SC_RECORDS at a dump of the same build
  uv run python scripts/build_ports.py [--channel ptu]
"""

from __future__ import annotations

import argparse
import json
import struct
import subprocess
import tempfile
from collections import Counter
from pathlib import Path
from typing import NamedTuple

from records import ROOT, build_of, p4k_of, records_for, starbreaker

OUT = {"live": "loadout-ports.json", "ptu": "loadout-ports-ptu.json"}
LOADOUT = {"live": "loadout.json", "ptu": "loadout-ptu.json"}
TTK = {"live": "ttk.json", "ptu": "ttk-ptu.json"}
XML_DIR = "Data/Scripts/Entities/Vehicles/Implementations/Xml"
RECORD_DIRS = ("entities/spaceships", "entities/groundvehicles", "entities/scitem/ships")


def cryxml(raw: bytes) -> list[dict]:
    """Nodes of a CryXmlB file as {tag, attrs, parent}, in file order (parent = index, -1 for the root)."""
    if raw[:8] != b"CryXmlB\0":
        raise ValueError("not a CryXmlB file")
    _, nodes, n_nodes, attrs, n_attrs, _, _, strings, _ = struct.unpack_from("<9i", raw, 8)

    def text(off: int) -> str:
        a = strings + off
        return raw[a:raw.index(b"\0", a)].decode("utf-8", "replace")

    pairs = [struct.unpack_from("<2i", raw, attrs + 8 * i) for i in range(n_attrs)]
    out = []
    for i in range(n_nodes):
        tag, _, n_attr, _, parent, first, _, _ = struct.unpack_from("<iiHHiiii", raw, nodes + 28 * i)
        out.append({"tag": text(tag), "attrs": {text(k): text(v) for k, v in pairs[first:first + n_attr]}, "parent": parent})
    return out


def num(v: object) -> int | None:
    try:
        return int(float(str(v)))
    except ValueError:
        return None


class Port(NamedTuple):
    lo: int
    hi: int
    needs: frozenset[str]  # tags the item must carry
    tags: frozenset[str]  # tags the port offers to items that ask for them
    types: frozenset[tuple[str, str]]  # (type, sub type), sub type "" = any


def tagset(v: object) -> frozenset[str]:
    # "$" marks a tag the game only sets on that hull; the item side spells it without
    return frozenset(t.lstrip("$") for t in str(v or "").replace(",", " ").split())


def xml_ports(raw: bytes) -> dict[str, Port]:
    """port name (lower case) -> Port: an ItemPort's name sits on its Part element."""
    nodes = cryxml(raw)
    out = {}
    for x in nodes:
        if x["tag"] != "ItemPort" or x["parent"] < 0:
            continue
        a = {k.lower(): v for k, v in x["attrs"].items()}
        name = {k.lower(): v for k, v in nodes[x["parent"]]["attrs"].items()}.get("name")
        lo, hi = num(a.get("minsize")), num(a.get("maxsize"))
        if name and lo is not None and hi is not None:
            out[name.lower()] = Port(lo, hi, tagset(a.get("requiredporttags") or a.get("requiredtags")), tagset(a.get("porttags")), frozenset())
    return out


class Records:
    def __init__(self, root: Path):
        self.paths: dict[str, Path] = {}
        for d in RECORD_DIRS:
            for p in (root / d).rglob("*.json"):
                self.paths.setdefault(p.stem.lower(), p)
        self.cache: dict[str, list[dict]] = {}

    def comps(self, name: str) -> list[dict]:
        k = name.lower()
        if k not in self.cache:
            p = self.paths.get(k)
            rec = (json.loads(p.read_text()).get("_RecordValue_") or {}) if p else {}
            self.cache[k] = [c for c in rec.get("Components") or [] if c]
        return self.cache[k]

    def comp(self, name: str, kind: str) -> dict:
        return next((c for c in self.comps(name) if c.get("_Type_") == kind), {})

    def attach(self, name: str | None) -> dict:
        return (self.comp(name, "SAttachableComponentParams").get("AttachDef") or {}) if name else {}

    def ports(self, name: str | None) -> dict[str, Port]:
        if not name:
            return {}
        ps = self.comp(name, "SItemPortContainerComponentParams").get("Ports") or []
        return {p["Name"].lower(): Port(p["MinSize"], p["MaxSize"], tagset(p.get("RequiredPortTags")), tagset(p.get("PortTags")),
                                        frozenset((t["Type"], u) for t in p.get("Types") or [] for u in (t.get("SubTypes") or [""])))
                for p in ps if p}

    def engine(self, ship: str) -> list[int] | None:
        """[segments asked for, fewest it runs on] of the ship's stock flight controller."""
        entries = (self.comp(ship, "SEntityComponentDefaultLoadoutParams").get("loadout") or {}).get("entries") or []
        for e in entries:
            item = (e or {}).get("entityClassName") or ""
            if not item:
                item = Path(str((e or {}).get("entityClassReference") or "")).stem
            if "controller_flight" not in item.lower():
                continue
            for st in self.comp(item, "ItemResourceComponentParams").get("states") or []:
                for d in st.get("deltas") or []:
                    c = d.get("consumption") or {}
                    units = (c.get("resourceAmountPerSecond") or {}).get("units")
                    if c.get("resource") == "Power" and units:
                        return [units, max(1, round(units * (d.get("minimumConsumptionFraction") or 0)))]
        return None


def vehicle_xml(channel: str) -> dict[str, bytes]:
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([starbreaker(), "p4k", "extract", "--p4k", str(p4k_of(channel)), "-o", tmp, "--filter", f"{XML_DIR}/**"],
                       check=True, capture_output=True)
        return {p.relative_to(Path(tmp) / XML_DIR).as_posix().lower(): p.read_bytes() for p in (Path(tmp) / XML_DIR).rglob("*.xml")}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(OUT), default="live")
    ch = ap.parse_args().channel
    doc = json.loads((ROOT / "public" / LOADOUT[ch]).read_text())
    build = doc["build"]
    if (have := build_of(p4k_of(ch))) != build:
        raise SystemExit(f"installed game is {have}, {LOADOUT[ch]} is {build}: bake the loadout data of the installed build first")
    rec = Records(records_for(ch, build))
    xmls = vehicle_xml(ch)
    ttk = json.loads((ROOT / "public" / TTK[ch]).read_text())
    if ttk.get("build") != build:
        raise SystemExit(f"{TTK[ch]} is {ttk.get('build')}, {LOADOUT[ch]} is {build}")
    # every item a slot may be offered: {category: {id: (size, type, tags, tags it asks for)}}
    cats = {c: [x["id"] for x in doc["items"][c]] for c in ("pp", "cool", "shd", "qd", "rad")}
    cats |= {"gun": [x["id"] for x in ttk["guns"]], "msl": [x["id"] for x in ttk["missiles"]]}
    items = {c: {i: (a.get("Size"), (a.get("Type"), a.get("SubType")), tagset(a.get("Tags")), tagset(a.get("RequiredTags")))
                 for i in ids if (a := rec.attach(i))} for c, ids in cats.items()}
    bespoke = {i for xs in items.values() for i, x in xs.items() if x[3]}
    parsed: dict[str, dict] = {}
    found, total, other, only = Counter(), Counter(), Counter(), Counter()
    ships: dict[str, dict] = {}
    lists: dict[tuple[str, ...], int] = {}
    for s in doc["ships"]:
        sid = s["id"]
        v = rec.comp(sid, "VehicleComponentParams")
        ports: dict[str, Port] = {}
        base = (v.get("vehicleDefinition") or "").lower().split("implementations/xml/")[-1]
        mod = v.get("modification") or ""
        # a modification may ship its own full definition; its ports win over the base file's
        for f in (base, f"modifications/{base.removesuffix('.xml')}_{mod.lower()}.xml" if mod else ""):
            if f in xmls:
                if f not in parsed:
                    parsed[f] = xml_ports(xmls[f])
                ports |= parsed[f]
        ports |= rec.ports(sid)
        slots = {}
        for x in s["slots"]:
            if x["locked"]:
                continue
            port, cat = (x.get("port") or "").lower(), x["cat"]
            total[cat] += 1
            holder = x.get("rack") if cat == "msl" else x.get("mount") if cat == "gun" else None
            p = rec.ports(holder).get(port) or (None if cat == "msl" else ports.get(port))
            if not p:
                continue
            found[cat] += 1
            row: dict = {}
            if (p.lo, p.hi) != (x["size"], x["size"]):
                other[cat] += 1
                row["lim"] = [p.lo, p.hi]
            # tags an item may ask for: the port's own, the hardpoint's that carries the mount, the mount's and the hull's
            station = ports.get((x.get("station") or "").lower())
            offered = p.tags | (station.tags if station else frozenset()) | tagset(rec.attach(holder).get("Tags")) | tagset(rec.attach(sid).get("Tags"))
            needs = p.needs | (station.needs if station and not holder else frozenset())
            sized = {i: y for i, y in items[cat].items() if y[0] is not None and p.lo <= y[0] <= p.hi}
            plain = {i for i in sized if i not in bespoke}
            fits = {i for i, (_, ty, tags, asks) in sized.items()
                    if (not p.types or ty in p.types or (ty[0], "") in p.types) and needs <= tags and asks <= offered}
            if cat in ("gun", "msl") and fits != plain:
                only[cat] += 1
                row["fit"] = lists.setdefault(tuple(sorted(fits)), len(lists))
            if row:
                slots[x["key"]] = row
        eng = rec.engine(sid)
        ships[sid] = {**({"engine": eng} if eng else {}), **({"slots": slots} if slots else {})}
    out = ROOT / "scripts/data" / OUT[ch]
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"build": build, "bespoke": sorted(bespoke), "fits": [list(x) for x in lists], "ships": ships}, separators=(",", ":"), sort_keys=True) + "\n")
    print(f"{out.relative_to(ROOT)}: {sum('engine' in v for v in ships.values())} of {len(ships)} ships with engine segments; limits for "
          + ", ".join(f"{found[c]}/{total[c]} {c}" for c in total) + f"; limits other than the stock size: {dict(other)}; own item list: {dict(only)} ({len(lists)} lists); {len(bespoke)} bespoke items; "
          f"{out.stat().st_size // 1024} KB ({build})")


if __name__ == "__main__":
    main()
