"""Bake public/map-sites.json: the surface sites of planets whose places are not star map objects (Nyx I).

The star map (game-starmap.json, what build_map.py reads) lists no place on Nyx I. Its settlements, outposts, caves
and probes live in the planet's object container instead: sectors (named regions) > clusters > locations > tiles
(guild hall, landing pads, depots, turrets, ...), each with a position and rotation in its parent's frame. This
script composes those transforms into the planet's frame and writes, per site, its name, category, cluster and the
tiles as east / north offsets in metres.

Source: RAW extraction, not the parsed datasets: <raw>/Data/ObjectContainers/PU/system/nyx/nyx1.socpak (a zip
holding nyx1.xml) and <raw>/_build.json. The dumps CI bakes from carry no object containers, so this is a local
bake and the file is committed; the page shows the build it came from.

What the files do not give (and the page says so):
- tile footprints: only an anchor and the nominal size in the tile's name (..._080m). Tiles are drawn as squares of
  that size centred on the anchor.
- which ground / biome a harvestable spawns on, as a map: that is procedural (see build_map.py mining rows `g`).

Usage:
  uv run python scripts/build_map_sites.py --raw <raw>
  (or SC_RAW=<dir>; default <repo>/../sc-gamedata/extracted-data-ptu)
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import xml.etree.ElementTree as ET
import struct
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/map-sites.json"
# map location id (build_map.py) -> object container, relative to <raw>/Data/ObjectContainers
# bodies with a sector > cluster > site tree (the rest are read as a flat list, see FLAT)
BODIES = {"Nyx1": "PU/system/nyx/nyx1.socpak"}
MAP = ROOT / "public/map.json"
# a container location this close to a star map place (metres) is that place: the map has it already
SAME_PLACE = 1500.0
# how far from the body's mean radius a location may sit and still be on the surface (metres)
SURFACE_BAND = 20000.0
# Stanton and Pyro bodies hold no sector > cluster > site tree: a flat list of location entities with code names.
# token in the code name -> (category, name shown). First match wins; None = not a place on the ground.
FLAT = [
    (r"_orbtl_|vlk_spwn", None),
    (r"(rock|sand|acidic)\d+_(unoc|occu)_", "cave"),
    (r"drlct", ("derelict", "Derelict outpost")),
    (r"col_bnkr", ("bunker", "Bunker")),
    (r"hideout|ugf_", ("bunker", "Underground facility")),
    (r"securitypost", ("security", "Security post")),
    (r"asd_facility", ("facility", "ASD facility")),
    (r"fob_abnd", ("fob", "Abandoned forward base")),
    (r"lab(\d|_|$)", ("science", "Research lab")),
    (r"shuttlestation", ("logistics", "Shuttle station")),
    (r"depot", ("logistics", "Depot")),
    (r"platform", ("platform", "Platform")),
    (r"trdpst", ("outpost", "Trading post")),
    (r"hmstd", ("hab", "Homestead")),
    (r"_frm_", ("farm", "Farm")),
    (r"_mng_", ("mining", "Mining outpost")),
    (r"_scrp_", ("outpost", "Scrapyard")),
    (r"otpst|outpost", ("outpost", "Outpost")),
]
CAVE = {"rock": "Rock cave", "sand": "Sand cave", "acidic": "Acidic cave"}

Vec = tuple[float, float, float]
Quat = tuple[float, float, float, float]  # w, x, y, z


def vec(s: str | None) -> Vec:
    a = [float(x) for x in (s or "0,0,0").split(",")]
    return (a[0], a[1], a[2])


def quat(s: str | None) -> Quat:
    a = [float(x) for x in (s or "1,0,0,0").split(",")]
    return (a[0], a[1], a[2], a[3])


def rot(q: Quat, v: Vec) -> Vec:
    w, x, y, z = q
    cx, cy, cz = y * v[2] - z * v[1] + w * v[0], z * v[0] - x * v[2] + w * v[1], x * v[1] - y * v[0] + w * v[2]
    return (v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx))


def qmul(a: Quat, b: Quat) -> Quat:
    return (a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
            a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0])


def unit(v: Vec) -> Vec:
    d = math.hypot(*v) or 1.0
    return (v[0] / d, v[1] / d, v[2] / d)


def dot(a: Vec, b: Vec) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a: Vec, b: Vec) -> Vec:
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def frame(p: Vec) -> tuple[Vec, Vec]:
    """east and north unit vectors of the tangent plane at planet-frame point p (z = spin axis)."""
    up = unit(p)
    east = cross((0.0, 0.0, 1.0), up)
    if math.hypot(*east) < 1e-9:  # on a pole
        east = (1.0, 0.0, 0.0)
    east = unit(east)
    return east, cross(up, east)


NAME = re.compile(r"\((.*)\)\s*(?:-\d+)?$")
SIZE = re.compile(r"_(xs|s|m|l|xl)(?:_|$)")
# location template token -> category id (first match wins)
CATS = [
    ("game_logic", "empty"), ("probe", "probe"), ("campsite", "camp"), ("meteorite", "meteorite"), ("cave", "cave"),
    ("outlaw_supplycache", "cache"), ("securitypost", "security"), ("compound", "compound"), ("habitation", "hab"),
    ("extraction", "mining"), ("construction", "construction"), ("logistics", "logistics"), ("agriculture", "farm"),
    ("moisture", "farm"), ("science", "science"), ("communications", "survey"), ("surveyance", "survey"),
    ("memorial", "memorial"), ("terraformer", "terraformer"), ("shipgraveyard", "graveyard"),
]
# names for sites the files leave unnamed
UNNAMED = {"probe": "Probe", "meteorite": "Meteorite site", "cave": "Cave", "memorial": "Memorial", "terraformer": "Terraformer", "graveyard": "Ship graveyard"}
# names many sites share: not worth a search entry each
GENERIC = {"Campsite", "Unoccupied Territory", "Survey Site"}
# unnamed and few: told apart by the number in the entity name
NUMBERED = {"terraformer", "graveyard"}
# a hub itself (hub core, remote hub), not a site near one (closehub) or one of its sub-locations
HUB = re.compile(r"(?<!close)hub")
FACTION = {"criminals": "Criminals", "firstlegion": "First Legion", "moraine": "Moraine", "shatteredblade": "Shattered Blade"}
TILE = re.compile(r"^tile_(?:[a-z]+_[a-z]_|encounter_)(.+?)_(\d+)m(?:_|$)")


def cat_of(stem: str) -> str:
    for tok, c in CATS:
        if tok in stem:
            return c
    return "other"


def member(pak: Path, info: zipfile.ZipInfo) -> bytes:
    """One entry of a socpak, read by hand: zipfile refuses the nested ones (local header names use backslashes)."""
    with pak.open("rb") as f:
        f.seek(info.header_offset)
        h = f.read(30)
        n, m = struct.unpack("<HH", h[26:30])
        f.seek(n + m, 1)
        data = f.read(info.compress_size)
    if info.compress_type == zipfile.ZIP_STORED:
        return data
    if info.compress_type == zipfile.ZIP_DEFLATED:
        return zlib.decompress(data, -15)
    raise SystemExit(f"{pak.name}: {info.filename} uses compression {info.compress_type}")


def body_yaws(raw: Path) -> dict[str, float]:
    """body id (lower case) -> degrees its container is turned about z against the system's axes (the star map's frame)."""
    out: dict[str, float] = {}
    for pak in sorted((raw / "Data/ObjectContainers/PU/system").glob("*/*system.socpak")):
        with zipfile.ZipFile(pak) as z:
            inner = next((n for n in z.namelist() if n.lower() == pak.stem.lower() + ".xml"), None)
            if not inner:
                continue
            root = ET.fromstring(z.read(inner))

        def walk(node: ET.Element, Q: Quat) -> None:
            for ch in node.findall("ChildObjectContainers/Child"):
                q = qmul(Q, quat(ch.get("rot")))
                stem = (ch.get("name") or "").replace("\\", "/").rsplit("/", 1)[-1].lower().removesuffix(".socpak")
                if re.fullmatch(r"[a-z]+\d+[a-z]?", stem):
                    w, x, y, zq = q
                    out[stem] = math.degrees(math.atan2(2 * (w * zq + x * y), 1 - 2 * (y * y + zq * zq)))
                walk(ch, q)

        walk(root, (1.0, 0.0, 0.0, 0.0))
    return out


def flat_site(name: str) -> tuple[str, str] | None:
    """(category, shown name) of a code-named location entity; None when it is not a place on the ground."""
    low = name.lower()
    for pat, hit in FLAT:
        m = re.search(pat, low)
        if not m:
            continue
        if hit is None:
            return None
        if hit == "cave":
            return "cave", CAVE[m.group(1)] + (" (occupied)" if m.group(2) == "occu" else "") + (", fauna" if low.endswith("fauna") else "")
        return hit  # type: ignore[return-value]
    return "other", "Location"


def bake_flat(xml_bytes: bytes, radius: float, yaw_deg: float, known: list[Vec], green: set[str] = frozenset()) -> dict:
    """A body with a flat list of location entities (Stanton, Pyro): the ones on the ground the star map does not have.

    Positions are turned by the body's yaw into the frame the star map places (and the page) use."""
    root = ET.fromstring(xml_bytes)
    c, s = math.cos(math.radians(yaw_deg)), math.sin(math.radians(yaw_deg))
    sites: list[dict] = []
    ids: set[str] = set()
    skipped = {"known": 0, "off": 0, "none": 0}
    for ch in root.iter("Child"):
        if ch.get("class") != "RastarLocationEntity":
            continue
        p = vec(ch.get("pos"))
        if abs(math.hypot(*p) - radius) > SURFACE_BAND:
            skipped["off"] += 1
            continue
        hit = flat_site(ch.get("entityName") or "")
        if hit is None:
            skipped["none"] += 1
            continue
        q = (p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2])
        if any(math.dist(q, k) < SAME_PLACE for k in known):
            skipped["known"] += 1
            continue
        g = (ch.get("guid") or "").replace("-", "")
        sid = next((g[:n] for n in (10, 14, 32) if g[:n] and g[:n] not in ids), None)
        if not sid:
            continue
        ids.add(sid)
        e: dict = {"id": sid, "n": hit[1], "c": hit[0], "g": 1, "loc": [round(v) for v in q]}
        if (ch.get("guid") or "").lower() in green:
            e["az"] = 1
        sites.append(e)
    sites.sort(key=lambda x: (x["n"], x["id"]))
    return {"regions": [], "clusters": [], "tiles": [], "sites": sites, "_skipped": skipped}


def bake(xml_bytes: bytes, green: set[str] = frozenset()) -> dict:
    root = ET.fromstring(xml_bytes)
    regions: list[dict] = []
    clusters: list[dict] = []
    sites: list[dict] = []
    tiles: list[list] = []
    tix: dict[tuple[str, int], int] = {}
    ids: set[str] = set()

    def sid(guid: str) -> str:
        g = guid.replace("-", "")
        for n in (10, 14, 32):
            if g[:n] not in ids:
                ids.add(g[:n])
                return g[:n]
        raise SystemExit(f"duplicate guid {guid}")

    def site(ch: ET.Element, P: Vec, Q: Quat, cl: int | None) -> None:
        name = ch.get("entityName") or ""
        m = NAME.search(name)
        stem = name[: m.start()].strip() if m else name
        c = cat_of(stem)
        e: dict = {"id": sid(ch.get("guid") or name), "n": m.group(1) if m else UNNAMED.get(c, stem), "c": c}
        if not m or e["n"] in GENERIC:
            e["g"] = 1
        if c in NUMBERED and (num := re.search(r"[_-](\d+)$", name)):
            e["n"] += f" {int(num.group(1))}"
        if cl is not None:
            e["cl"] = cl
        # armistice: the location's context data (hcd/<guid>.xml) carries green zone flags (no weapons, no melee ...)
        if (ch.get("guid") or "").lower() in green:
            e["az"] = 1
        if HUB.search(stem) and "sublocation" not in stem:
            e["hub"] = 1
        if sz := SIZE.search(stem):
            e["sz"] = sz.group(1)
        for tok, fac in FACTION.items():
            if stem.endswith(tok):
                e["fac"] = fac
        e["loc"] = [round(P[0]), round(P[1]), round(P[2])]
        east, north = frame(P)
        flat: list[int] = []
        for t in ch.findall("ChildObjectContainers/Child"):
            base = (t.get("name") or "").rsplit("/", 1)[-1].removesuffix(".socpak") or (t.get("entityName") or "")
            tm = TILE.match(base)
            if not tm:
                continue
            key = (tm.group(1), int(tm.group(2)))
            if key not in tix:
                tix[key] = len(tiles)
                tiles.append([key[0], key[1]])
            d = rot(Q, vec(t.get("pos")))  # offset from the site, planet frame
            x_axis = rot(qmul(Q, quat(t.get("rot"))), (1.0, 0.0, 0.0))
            yaw = math.degrees(math.atan2(dot(x_axis, north), dot(x_axis, east)))
            flat += [tix[key], round(dot(d, east)), round(dot(d, north)), round(yaw) % 90]
            if key[0] == "guildhall":
                e["gh"] = e.get("gh", 0) + 1
            if key[0] == "landing_pad":
                e["pad"] = max(e.get("pad", 0), key[1])
        if flat:
            e["t"] = flat
        sites.append(e)

    def walk(node: ET.Element, P: Vec, Q: Quat, reg: int | None, cl: int | None) -> None:
        for ch in node.findall("ChildObjectContainers/Child"):
            cls, name = ch.get("class"), ch.get("entityName") or ""
            if cls == "ObjectContainer":
                continue
            wp = tuple(a + b for a, b in zip(P, rot(Q, vec(ch.get("pos")))))
            wq = qmul(Q, quat(ch.get("rot")))
            m = NAME.search(name)
            if name.startswith("sector_"):
                biome = re.match(r"sector_[a-z]+_[a-z]_([a-z]+)", name)
                if m:  # a named region; the memorial's own sector is not one
                    regions.append({"n": m.group(1), "b": biome.group(1) if biome else "", "loc": [round(v) for v in wp]})
                walk(ch, wp, wq, len(regions) - 1 if m else None, None)  # type: ignore[arg-type]
            elif name.startswith("cluster_"):
                kind = re.sub(r"^cluster_[a-z]+_[a-z]_|_\d+[a-z]?(?=_|$)|\s*\(.*$", "", name)
                c: dict = {"k": kind, "loc": [round(v) for v in wp]}
                if m:
                    c["n"] = m.group(1)
                if reg is not None:
                    c["r"] = reg
                clusters.append(c)
                walk(ch, wp, wq, reg, len(clusters) - 1)  # type: ignore[arg-type]
            else:
                site(ch, wp, wq, cl)  # type: ignore[arg-type]

    walk(root, (0.0, 0.0, 0.0), (1.0, 0.0, 0.0, 0.0), None, None)
    sites.sort(key=lambda s: (s["n"], s["id"]))
    return {"regions": regions, "clusters": clusters, "tiles": tiles, "sites": sites}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", default=os.environ.get("SC_RAW") or str(ROOT.parent / "sc-gamedata/extracted-data-ptu"),
                    help="raw extraction directory (holds _build.json and Data/ObjectContainers)")
    args = ap.parse_args()
    raw = Path(args.raw).expanduser()
    try:
        b = json.loads((raw / "_build.json").read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        raise SystemExit(f"missing {raw / '_build.json'}: point --raw at a raw sc-gamedata extraction")
    doc: dict = {"build": b.get("build"), "channel": (b.get("channel") or "").lower(), "extracted": b.get("extracted"), "bodies": {}}
    if not doc["channel"] and OUT.exists():  # an extraction that does not say: keep what the file said
        was = json.loads(OUT.read_text())
        if was.get("build") == doc["build"]:
            doc["channel"], doc["extracted"] = was.get("channel") or "", was.get("extracted")
    # every planet and moon of the map with a container of its own; the star map places on it, to leave those out
    world = json.loads(MAP.read_text())
    if world.get("build") != doc["build"]:
        print(f"note: public/map.json is build {world.get('build')}, the extraction {doc['build']}: places may not line up", file=sys.stderr)
    yaws = body_yaws(raw)
    bodies = dict(BODIES)
    for l in world["locations"]:
        if l.get("k") in ("planet", "moon") and l["id"] not in bodies:
            bodies[l["id"]] = f"PU/system/{l['s'].lower()}/{l['id'].lower()}.socpak"
    for body, rel in sorted(bodies.items()):
        pak = raw / "Data/ObjectContainers" / rel
        if not pak.exists():
            if body in BODIES:
                print(f"{body}: no {pak}, skipped", file=sys.stderr)
            continue
        with zipfile.ZipFile(pak) as z:
            inner = next(n for n in z.namelist() if "/" not in n.replace("\\", "/") and n.endswith(".xml") and not n.endswith("_editor.xml"))
            # hcd/<entity guid>.xml: context data of a location; a GreenZoneContextData block makes it an armistice zone
            green = {i.filename.rsplit("/", 1)[-1][:-4].lower() for i in z.infolist()
                     if "/hcd/" in i.filename.lower() and i.filename.endswith(".xml") and b"greenZoneSettings" in member(pak, i)}
            xml = z.read(inner)
        if body in BODIES:
            doc["bodies"][body] = bake(xml, green)
            d = doc["bodies"][body]
            print(f"{body}: {len(d['regions'])} regions, {len(d['clusters'])} clusters, {len(d['sites'])} sites "
                  f"({sum(1 for s in d['sites'] if s.get('gh'))} with a guild hall), {sum(len(s.get('t', [])) // 4 for s in d['sites'])} tiles of {len(d['tiles'])} kinds")
            continue
        me = next(l for l in world["locations"] if l["id"] == body)
        radius = (me.get("body") or {}).get("radius") or me.get("r") or 0
        known = [tuple(l["loc"]) for l in world["locations"] if l.get("tw") == body and l.get("loc")]
        d = bake_flat(xml, radius, yaws.get(body.lower(), 0.0), known, green)
        sk = d.pop("_skipped")
        if not d["sites"]:
            continue
        doc["bodies"][body] = d
        kinds: dict[str, int] = {}
        for x in d["sites"]:
            kinds[x["c"]] = kinds.get(x["c"], 0) + 1
        print(f"{body}: {len(d['sites'])} sites {dict(sorted(kinds.items()))}; left out: {sk['known']} the star map has, {sk['off']} off the surface, {sk['none']} not places")
    if not doc["bodies"]:
        raise SystemExit("nothing baked")
    OUT.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} KB ({doc['channel'].upper()} {doc['build']})")


if __name__ == "__main__":
    main()
