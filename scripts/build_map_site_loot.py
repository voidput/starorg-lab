"""Bake public/map-site-loot.json: what can be looted at each surface site of Nyx I, who holds it, and which
mission-board contracts can pick it.

Where each part comes from (Data.p4k, the install's own archive):
- Sites: nyx1.socpak. Every settlement carries a HarvestableComponent whose SubConfigGUID names a loot preset
  (harvestable/slotpresets), a hierarchical context preset (hcd/<guid>.xml) that names the faction holding it, and
  mission metadata (location class, size, function).
- Loot slots: a site is built from tiles, and a tile from modules (nested object containers). Their *_editor.xml lists
  `SlotSpawnPoint` objects with tags. The preset's `taggedConfigs` are tried in order; the first whose tags the slot
  all has is what spawns there. A slot is a place something can spawn, not a promise that it does.
- What a slot holds: a fixed list of items (ship components, weapon racks, loose items), or a container with a loot
  table. Tables go down to a kind of item ("Pistols") and are filtered by rarity and faction afterwards, so a container
  lists kinds, most weight first, without a chance.
- Contracts: generators with a local scope (career boards, notice boards). Each contract's `ScopedLocation` properties
  filter sites by class, size, function and the faction's default reaction to players.

Inferred, and said so on the page: "first match wins" for slot tags (checked here against the rarity and size words in
the slots' own names); a faction's `defaultReaction` as the hostility the contract filters test.

It needs the game install and StarBreaker, so CI cannot run it; the output is committed.

Usage:
  SC_ROOT=<StarCitizen install folder> uv run python scripts/build_map_site_loot.py
  (run `scripts/records.py --channel live` first: the raw records must be of the same build as Data.p4k)
"""

from __future__ import annotations

import json
import os
import re
import shutil
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from functools import lru_cache
from pathlib import Path

from build_map_sites import NAME, member
from records import build_of, p4k_of, records_for, starbreaker

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/map-site-loot.json"
TMP = ROOT / ".tmp/site-loot"
BODY, BODY_PAK = "Nyx1", "data/objectcontainers/pu/system/nyx/nyx1.socpak"
RARITIES = ("Common", "Uncommon", "Rare", "Legendary")
# the tables' own labels, where they are misspelt or say nothing to a player
KIND_FIX = {"Steriods": "Steroids", "Multitiool attachment": "Multitool attachment", "Medical multitiool attachment": "Medical multitool attachment",
            **{f"{s} stack": "Cryptokeys" for s in ("XSmall", "Small", "Medium", "Large", "XLarge", "XXLarge")}}
RACK = re.compile(r"weapon_rack_\d+_[a-z]+_([a-z]+)")
RACKS = {"smg": "SMG rack", "lmg": "LMG rack", "rifle": "Rifle rack", "sniper": "Sniper rifle rack", "shotgun": "Shotgun rack", "glauncher": "Grenade launcher rack",
         "crossbow": "Crossbow rack", "special": "Special weapon rack", "pistol": "Pistol rack"}
TYPES = {"cool": "Cooler", "powr": "Power plant", "qdrv": "Quantum drive", "shld": "Shield generator"}
GUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
SLOT = re.compile(r'<Object name="([^"]*)" type="SlotSpawnPoint"[^>]*? tags="([^"]*)"')


def cryxml(b: bytes) -> ET.Element:
    """CryXmlB (the engine's binary XML) or plain XML -> element tree."""
    if b[:7] != b"CryXmlB":
        return ET.fromstring(b)
    _, nodes, count, attrs, _, _, _, strs, _ = struct.unpack_from("<9I", b, 8)

    def text(o: int) -> str:
        return b[strs + o:b.index(b"\0", strs + o)].decode("utf-8", "replace")

    out: list[ET.Element] = []
    for i in range(count):
        tag, _, n, _, parent, first, _, _ = struct.unpack_from("<IIHHiIII", b, nodes + i * 28)
        e = ET.Element(text(tag))
        for j in range(first, first + n):
            k, v = struct.unpack_from("<II", b, attrs + j * 8)
            e.set(text(k), text(v))
        out.append(e)
        if parent >= 0:
            out[parent].append(e)
    return out[0]


# ---------------------------------------------------------------- object containers

FILES: dict[str, Path] = {}


def fetch(names: set[str]) -> None:
    """extract these containers (lower-case paths) from Data.p4k into .tmp"""
    todo = sorted(n for n in names if n not in FILES)
    for i in range(0, len(todo), 200):
        want = "|".join(re.escape(n.removeprefix("data/")).replace("/", r"[\\/]") for n in todo[i:i + 200])
        subprocess.run([starbreaker(), "p4k", "extract", "--p4k", str(p4k_of("live")), "-o", str(TMP), "--regex", rf"(?i)({want})$"],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for p in TMP.rglob("*.socpak"):
        FILES[p.relative_to(TMP).as_posix().lower()] = p


@lru_cache(None)
def parts(name: str) -> tuple[tuple[tuple[str, frozenset], ...], tuple[str, ...]]:
    """(slots as (object name, tags), nested containers) of one container"""
    pak = FILES.get(name)
    if not pak:
        return (), ()
    slots, kids = [], []
    stem = name.rsplit("/", 1)[-1].removesuffix(".socpak")
    with zipfile.ZipFile(pak) as z:
        for i in z.infolist():
            base = i.filename.replace("\\", "/").rsplit("/", 1)[-1].lower()
            if base == f"{stem}_editor.xml":
                slots = [(m[1], frozenset(m[2].split(","))) for m in SLOT.finditer(member(pak, i).decode("utf-8", "replace"))]
            elif base == f"{stem}.xml":
                kids = [k.lower() for k in re.findall(r'<Child\b[^>]*? name="([^"]+\.socpak)"', member(pak, i).decode("utf-8", "replace"))]
    return tuple(slots), tuple(kids)


# ---------------------------------------------------------------- records


class Records:
    def __init__(self, root: Path):
        self.root = root

    def get(self, ref: str) -> dict:
        path = re.sub(r"^file://\./(\.\./)*libs/foundry/records/", "", ref)
        return json.loads((self.root / path).read_text())["_RecordValue_"]


def stem_of(ref: str | None) -> str:
    return (ref or "").rsplit("/", 1)[-1].removesuffix(".json")


def item_names(data: Path) -> dict[str, dict]:
    return {i["className"].lower(): i for i in json.loads((data / "game-item-tags.json").read_text())["items"] if i.get("className")}


def config(rec: Records, c: dict, items: dict, tables: dict, arche: dict) -> dict:
    """one tagged config of a preset -> what the page shows for it"""
    sub = c["subConfig"]
    v = sub.get("subConfigManual")
    if v is None:
        v = rec.get(sub["subConfigRef"])
        v = v.get("subConfig") or v.get("subHarvestableConfig") or v
    out: dict = {"n": c["name"].strip()}
    if r := next((r for r in RARITIES if out["n"].endswith(" " + r)), None):
        out["r"] = r
    if (p := v.get("initialSlotsProbability")) is not None and p < 1:
        out["p"] = round(p, 4)
    subs = [h for h in v.get("subHarvestables", []) if h.get("relativeProbability", 0) > 0]
    total = sum(h["relativeProbability"] for h in subs) or 1
    kinds: Counter = Counter()
    fixed = []
    for h in subs:
        share = h["relativeProbability"] / total
        lc = h.get("lootConfig") or {}
        table = tables.get(stem_of(lc.get("lootTableV3")))
        if table:
            # mission and event items only drop while something asks for them
            groups = [a for a in table["lootArchetypes"] if not re.match(r"(?i)(mission|event)\b", a["name"])]
            w = sum(a.get("weight", 0) for a in groups) or 1
            for a in groups:
                ref = a.get("archetype") or {}
                entries = ref.get("entries") or (arche.get(ref.get("lootArchetypeRecord", "")) or {}).get("entries") or []
                ew = sum(e.get("weight", 0) for e in entries) or 1
                for e in entries:
                    kinds[e["name"].strip()] += share * a.get("weight", 0) / w * e.get("weight", 0) / ew
            continue
        cls = stem_of(h.get("harvestableEntityClass") or h.get("harvestable"))
        if not cls:
            continue
        it = items.get(cls) or items.get(cls.removesuffix("_scitem")) or {}
        row: list = [it.get("name") or cls, share]
        if m := RACK.match(cls):
            row[0] = RACKS.get(m[1], m[1].capitalize())
        elif m := re.match(r"salvageablerepairable_shipdebris_[a-z]+_(.+?)(_[a-z])?$", cls):
            row[0] = m[1].replace("_", " ").capitalize() + " (ship debris)"
        elif m := re.match(r"harvestable_(?:base_)?(.+)$", cls):
            row[0] = m[1].replace("_", " ").capitalize()
        if m := re.match(r"(cool|powr|qdrv|shld)_[a-z]+_s0?(\d+)_", cls):
            row += [TYPES[m[1]], int(m[2])]
        fixed.append(row)
    if fixed:
        same: dict[tuple, list] = {}
        for r in fixed:  # skins of one weapon, parts of one wreck
            key = (r[0], *r[2:])
            same[key] = [r[0], (same[key][1] if key in same else 0) + r[1], *r[2:]]
        out["it"] = sorted(([r[0], round(r[1], 4), *r[2:]] for r in same.values()), key=lambda r: (r[2] if len(r) > 2 else "", -r[1], r[0]))
    if kinds:
        # names only: rarity and faction filters are applied on top of these weights, so a % here would be wrong
        out["k"] = list(dict.fromkeys(KIND_FIX.get(k, k) for k, _ in kinds.most_common()))
    return out


# ---------------------------------------------------------------- contracts

FIELDS = ("factionFilter", "locationClassFilter", "locationSizeFilter", "locationFunctionFilter")


def passes(cond: dict | None, value: str | None) -> bool:
    if not cond:
        return True
    t = cond["_Type_"].removeprefix("LocationCondition_")
    if t in ("RequiredFactionHostility", "ExcludedFactionHostility"):
        return (value == cond["hostility"]) == t.startswith("Required")
    refs = next(v for k, v in cond.items() if k.startswith("location"))
    ids = {r["_RecordId_"] for r in (refs if isinstance(refs, list) else [refs])}
    if not t.startswith(("Required", "Excluded")):
        raise SystemExit(f"unknown location condition {t}")
    return (value in ids) == t.startswith("Required")


def contracts(rec: Records) -> list[dict]:
    """{id, scope, spots: [ScopedLocation]} of every released contract of a local-scope generator"""
    out = []
    for f in sorted((rec.root / "contracts/contractgenerator").rglob("*.json")):
        for h in json.loads(f.read_text())["_RecordValue_"].get("generators", []):
            scope = (h.get("localGeneratorParams") or {}).get("scope")
            if not scope or h.get("notForRelease") or h.get("workInProgress"):
                continue
            base = (h.get("contractParams") or {}).get("propertyOverrides") or []
            for c in (h.get("contracts") or []) + (h.get("introContracts") or []):
                if c.get("notForRelease") or c.get("workInProgress"):
                    continue
                props: dict[str, dict] = {}
                tpl = rec.get(c["template"]).get("contractProperties") or [] if c.get("template") else []
                for p in [*tpl, *base, *((c.get("paramOverrides") or {}).get("propertyOverrides") or [])]:
                    key = p.get("missionVariableName") or p.get("extendedTextToken")
                    if key:
                        props[key] = p
                spots = [p["value"] for p in props.values()
                         if (p.get("value") or {}).get("_Type_") == "MissionPropertyValue_ScopedLocation"]
                # a property with no filter at all says nothing about where: leave it out
                spots = [v for v in spots if any(v.get(k) for k in FIELDS)]
                if spots:
                    out.append({"id": c["id"].lower(), "scope": scope, "spots": spots})
    return out


# ---------------------------------------------------------------- bake


def main() -> None:
    p4k = p4k_of("live")
    if not p4k.is_file():
        raise SystemExit(f"no Data.p4k at {p4k} (set SC_ROOT)")
    build = build_of(p4k)
    rec = Records(records_for("live", build))
    data = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata") / "data"
    loot = json.loads((data / "game-loot.json").read_text())
    if loot.get("_build") != build:
        raise SystemExit(f"game-loot.json is build {loot.get('_build')}, Data.p4k {build}")
    tables = {t["name"].lower(): t for t in loot["tables"]}
    arche = {a["name"].lower(): a for a in loot["archetypes"]}
    items = item_names(data)

    shutil.rmtree(TMP, ignore_errors=True)
    TMP.mkdir(parents=True)
    fetch({BODY_PAK})
    pak = FILES[BODY_PAK]
    preset_of: dict[str, str] = {}
    hcd: dict[str, str] = {}
    meta: dict[str, tuple] = {}
    with zipfile.ZipFile(pak) as z:
        infos = {i.filename.replace("\\", "/").lower(): i for i in z.infolist()}
        xml = ET.fromstring(member(pak, infos["nyx1.xml"]))
        for n, i in infos.items():
            if n.endswith(".entxml"):
                e = cryxml(member(pak, i))
                hc = e.find("HarvestableComponent")
                if hc is not None and hc.get("SubConfigGUID"):
                    preset_of[(e.get("EntityCryGUID") or "").lower()] = hc.get("SubConfigGUID", "")
            elif "/hcd/" in n:
                if r := cryxml(member(pak, i)).get("presetRecordName"):
                    hcd[n.rsplit("/", 1)[-1][:-4]] = r.split(".")[-1]
            elif n.endswith("entitycomponentmissionlocationmetadata.xml"):
                for e in cryxml(member(pak, i)).iter("Entity"):
                    ml = e.find("MissionLocation")
                    if ml is not None:
                        meta[(e.get("CryGUID") or "").lower()] = (ml.get("locationClass"), ml.get("locationSize"), ml.get("locationFunction"))

    # site guid -> name, the containers it is built from
    sites: dict[str, tuple[str, list[str]]] = {}
    for ch in xml.iter("Child"):
        if ch.get("locationType") == "3":
            tiles = [t.get("name", "").lower() for t in ch.findall("ChildObjectContainers/Child") if t.get("name", "").lower().endswith(".socpak")]
            sites[(ch.get("guid") or "").lower()] = (ch.get("entityName") or "", tiles)
    want = {t for _, ts in sites.values() for t in ts}
    seen: set[str] = set()
    while want - seen:  # tiles, then the modules in them, and so on down
        fetch(want - seen)
        seen |= want
        want = {k for n in seen for k in parts(n)[1]}
    absent = sorted(n for n in seen if n not in FILES)
    print(f"{len(sites)} sites, {len(seen)} containers ({len(absent)} not in the archive{': ' + ', '.join(a.rsplit('/', 1)[-1] for a in absent[:5]) if absent else ''})")

    presets: dict[str, list] = {}
    for f in (rec.root / "harvestable/slotpresets").rglob("*.json"):
        d = json.loads(f.read_text())
        if d["_RecordId_"] in set(preset_of.values()):
            presets[d["_RecordId_"]] = [(c, frozenset(t["_RecordId_"] for t in c["tagList"]["tags"])) for c in d["_RecordValue_"]["multiConfig"]["taggedConfigs"]]
    if gone := set(preset_of.values()) - set(presets):
        raise SystemExit(f"loot presets with no record: {gone}")

    cfgs: list[dict] = []
    cix: dict[tuple[str, str], int] = {}
    stats: Counter = Counter()
    rooms: dict[int, set[str]] = {}

    @lru_cache(None)
    def slots_of(name: str, preset: str) -> Counter:
        own, kids = parts(name)
        c: Counter = Counter()
        stem = name.rsplit("/", 1)[-1]
        for obj, tags in own:
            hit = next((g for g, need in presets[preset] if need and need <= tags), None)
            if hit is None:
                stats["unmatched"] += 1
                continue
            # the slot's own name often says the rarity: does the matched config agree?
            words = {w.lower() for w in re.split(r"[_\-\s]+", obj)}
            said = next((r for r in ("uncommon", "legendary", "rare", "common") if r in words), None)
            if said:
                stats["said"] += 1
                stats["agree"] += hit["name"].lower().endswith(said)
            key = (preset, hit["name"])
            if key not in cix:
                cix[key] = len(cfgs)
                cfgs.append(config(rec, hit, items, tables, arche))
            c[cix[key]] += 1
            rooms.setdefault(cix[key], set()).add(stem)
        for k in kids:
            c.update(slots_of(k, preset))
        return c

    # factions by context preset: name, and how they take to players
    fac: dict[str, dict] = {}
    strings = json.loads((data / "game-strings-english.json").read_text())
    strings = strings.get("strings") or strings
    for name in sorted(set(hcd.values())):
        f = rec.root / f"hcdgrouppreset/{name.lower()}.json"
        if not f.is_file():
            continue
        m = re.search(r'"factionIdentity": "([^"]+)"', f.read_text())
        ident = rec.get(m[1]) if m else {}
        if not ident.get("factionRef"):
            continue
        r = rec.get(ident["factionRef"])
        key = (r.get("name") or "").lstrip("@")
        label = strings.get(key) if isinstance(strings.get(key), str) else None
        fac[name] = {"n": label or re.sub(r"(?<=[a-z])(?=[A-Z])", " ", name.removeprefix("Faction_HCD_")), "h": r.get("defaultReaction")}
    flist = sorted(fac)

    cons = contracts(rec)
    missions = json.loads((ROOT / "public/missions.json").read_text())
    if missions.get("build") != build:
        print(f"note: missions.json is build {missions.get('build')}: contracts new in {build} are left out until it is baked", file=sys.stderr)
    # rows whose stated places leave Nyx out (bit 4 of `sy`) cannot use these sites
    known = {m["id"] for m in missions["rows"] if not m.get("sy") or m["sy"] & 4}
    used: dict[tuple[str, str], int] = {}
    groups: dict[tuple, int] = {}
    mlists: list[list[int]] = []
    out_sites: dict[str, dict] = {}
    totals: dict[bool, Counter] = {True: Counter(), False: Counter()}
    ids: set[str] = set()
    for guid, (name, tiles) in sites.items():
        g = guid.replace("-", "")
        sid = next(g[:n] for n in (10, 14, 32) if g[:n] not in ids)  # as build_map_sites.py
        ids.add(sid)
        e: dict = {}
        if preset := preset_of.get(guid):
            c: Counter = Counter()
            for t in tiles:
                c.update(slots_of(t, preset))
            if c:
                e["l"] = [x for k, n in sorted(c.items()) for x in (k, n)]
                m = NAME.search(name)
                totals[bool(m and m[1].startswith("Liberated"))].update(c)
        if hcd.get(guid) in fac:
            e["f"] = flist.index(hcd[guid])
        if guid in meta:
            cls, size, fn = meta[guid]
            prof = (cls, size, fn, fac.get(hcd.get(guid, ""), {}).get("h"))
            if prof not in groups:
                hits = []
                for k in cons:
                    fits = any(passes(v.get("factionFilter"), prof[3]) and passes(v.get("locationClassFilter"), cls)
                                    and passes(v.get("locationSizeFilter"), size) and passes(v.get("locationFunctionFilter"), fn) for v in k["spots"])
                    if fits and k["id"] in known:
                        hits.append(used.setdefault((k["id"], k["scope"]), len(used)))
                groups[prof] = len(mlists)
                mlists.append(hits)
            if mlists[groups[prof]]:
                e["m"] = groups[prof]
        if e:
            out_sites[sid] = e

    # ship components: name the building when every slot is in one kind of it
    for k, c in enumerate(cfgs):
        if any(len(i) > 2 for i in c.get("it", [])) and all(x.startswith("ht_a_command_") for x in rooms.get(k, [""])):
            c["w"] = "command building"
    rows = {m["id"]: m for m in missions["rows"]}

    def contract(cid: str, scope: str) -> list:
        m = rows[cid]
        return [cid, missions["titles"][m["t"]] if "t" in m else m["k"], missions["givers"][m["g"]] if "g" in m else "", scope]

    doc = {"build": build, "channel": "live",
           "bodies": {BODY: {"factions": [fac[f] for f in flist], "configs": cfgs, "contracts": [contract(*k) for k in used], "lists": mlists, "sites": out_sites}}}
    OUT.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"slot kinds with no loot config (wild plants, minerals): {stats['unmatched']}; rarity in the slot's name agrees with the config: {stats['agree']} of {stats['said']}")
    print(f"{len(cons)} board contracts with a site filter, {len({k[0] for k in used})} can pick one of {len(groups)} kinds of site; {sum(1 for k in cons if k['id'] not in known)} not in missions.json for Nyx")
    for lib in (True, False):
        print("Liberated" if lib else "Other", [(cfgs[k]["n"], n) for k, n in totals[lib].most_common(12)])
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} KB (LIVE {build})")
    if stats["said"] and stats["agree"] / stats["said"] < 0.95:
        print("WARNING: slot names and configs disagree: check the matching rule", file=sys.stderr)


if __name__ == "__main__":
    main()
