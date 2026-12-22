# /// script
# requires-python = ">=3.13"
# dependencies = ["numpy", "pillow"]
# ///
"""Bake public/terrain/: the global elevation map of every planet / moon that has one (map.html surface view).

Unlike the other bakers this one reads the game archive itself: the elevation textures are not in the sc-gamedata
datasets (nor in sc-gamedata-dumps), so CI cannot re-bake them. The baked files are committed.

Sources:
- Data.p4k, `Textures/planets/global/<system>/<body>/<body>[_global]_elev.dds`: 16-bit, one channel, equirectangular,
  row 0 at the north pole, column 0 at longitude 0 of the body's own frame (sc-gamedata game-bodies `surfaceMaps`).
  A `<body>*_ocean.mtl` beside it marks a body with a sea.
- Data.p4k, `ObjectContainers/PU/system/<system>/<system>system.socpak`: the rotation (`rot` quaternion, w first) of
  every container down to the body. The star map places of public/map.json are offsets in the *system's* axes, so a
  body the containers turn about z (microTech 180°, every Pyro body -85.23°) has its texture turned by that much
  against them: `yaw`. No body is tilted (checked here: a tilt aborts the bake).
- sc-gamedata data/game-bodies.json: body key -> star map record, radius, `heightScale`, `heightOffset`.
  Altitude in metres = (texel / 65535 - heightOffset) * heightScale.

- Data.p4k, `ObjectContainers/PU/system/<system>/<body>.socpak`, its root `<body>.xml`: on a body laid out by the
  settlement generator (Nyx I) the `<Child>` tree carries sectors (`locationType="1"`), clusters (2) and sites (3)
  with their name in brackets in `entityName`, a position and rotation relative to the parent, and under each site
  the tiles it is built from (a `.../landing_pad/tile_..._060m_...` tile is a 60 m landing pad). The star map
  records of those places hold no position, so this is the only place they can be read from.

Output:
- public/terrain/<StarMapRecord>.png: the texture's own size (at most 4096 px wide); the 16-bit texel, rounded to
  a multiple of 16, in two 8-bit channels (R high byte, G low byte), because a browser canvas reads PNGs back at
  8 bits per channel.
  A texture wider than 512 px is also written at 512 (`<record>.png`) with the full one beside it
  (`<record>-hi.png`, `hi` in the index): the page shows the small one at once and swaps the full one in.
- public/terrain/index.json: build, then per body {file, w, h, scale, offset, yaw, min, max, sea?, hi?: {file, w, h}}.
- public/terrain/places.json: build, then per body the sites of its container tree (see above):
  {id, n, k, loc (metres, the system's axes like map.json), t (what it is), sz?, sec?, cl?, pads? (metres each)}.

Check printed per body: correlation of the baked altitude under each surface place of public/map.json with the
altitude that place sits at (its distance from the body centre minus the radius). A wrong orientation reads ~0.3.

Usage:
  SC_ROOT=<StarCitizen install folder> uv run scripts/build_terrain.py            # LIVE
  uv run scripts/build_terrain.py --channel ptu
  uv run scripts/build_terrain.py --from <dir already extracted>                  # skip the extraction
Overrides: SC_ROOT / SC_DATA_P4K / STARBREAKER_BIN (as scripts/records.py), SC_GAMEDATA.
"""

from __future__ import annotations

import argparse
import html
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from records import build_of, p4k_of, starbreaker  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
DATA_DIR = {"live": "data", "ptu": "data-ptu"}
OUT = ROOT / "public/terrain"
TMP = ROOT / ".tmp/terrain"
PREFIX = "StarMapObject."
MAX_W = 4096
# texel values are rounded to a multiple of this before they are written: the low bits are noise to a PNG, and 16 of
# 65536 is 1 m on a body whose range is 4 km, 3 m on Nyx I (12 km), against samples kilometres apart
QUANT = 16
WANT = r"(?i)(textures.planets.global.*(_elev\.dds|_ocean\.mtl)|ObjectContainers.PU.system.[a-z0-9]+.([a-z0-9_]*system|[a-z]+\d+[a-z]?)\.socpak)$"
LOW_W = 512
BODY_PAK = re.compile(r"(?:^|[\\/])([a-z]+\d+[a-z]?)\.socpak$", re.I)


def extract(channel: str) -> tuple[Path, str]:
    p4k = p4k_of(channel)
    if not p4k.is_file():
        raise SystemExit(f"no Data.p4k at {p4k} (set SC_ROOT to the StarCitizen install folder, or SC_DATA_P4K)")
    build = build_of(p4k)
    if not build:
        raise SystemExit(f"no build_manifest.id beside {p4k}: cannot tell which build the textures are")
    out = TMP / channel
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    subprocess.run([starbreaker(), "p4k", "extract", "--p4k", str(p4k), "-o", str(out), "--regex", WANT], check=True, stdout=subprocess.DEVNULL)
    (out / "_build.json").write_text(json.dumps({"build": build}) + "\n")
    return out, build


def qmul(a, b):
    w1, x1, y1, z1 = a
    w2, x2, y2, z2 = b
    return (w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
            w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2)


def body_yaws(src: Path) -> dict[str, float]:
    """body key -> degrees the containers turn it about z against the system's axes."""
    out: dict[str, float] = {}
    for pak in sorted(src.rglob("*system.socpak")):
        with zipfile.ZipFile(pak) as z:
            name = next((n for n in z.namelist() if n.lower() == pak.stem.lower() + ".xml"), None)
            if not name:
                continue
            xml = z.read(name).decode("utf-8", "replace")
        stack = [(1.0, 0.0, 0.0, 0.0)]
        for m in re.finditer(r"<(/?)Child\b([^>]*?)(/?)>", xml):
            if m.group(1):
                if len(stack) > 1:
                    stack.pop()
                continue
            attrs = m.group(2)
            r = re.search(r'\brot="([^"]*)"', attrs)
            n = re.search(r'\bname="([^"]*)"', attrs)
            try:
                q = tuple(float(v) for v in r.group(1).split(",")) if r else (1.0, 0.0, 0.0, 0.0)
            except ValueError:
                q = (1.0, 0.0, 0.0, 0.0)
            cum = qmul(stack[-1], q if len(q) == 4 else (1.0, 0.0, 0.0, 0.0))
            b = BODY_PAK.search(n.group(1)) if n else None
            if b:
                w, x, y, zq = cum
                if math.hypot(x, y) > 1e-4:
                    raise SystemExit(f"{b.group(1)}: the containers tilt it ({cum}); this baker only handles a turn about z")
                out[b.group(1).lower()] = round(math.degrees(math.atan2(2 * (w * zq + x * y), 1 - 2 * (y * y + zq * zq))), 3)
            if not m.group(3):
                stack.append(cum)
    return out


def qrot(q, v):
    w, x, y, z = q
    vx, vy, vz = v
    tx, ty, tz = 2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)
    return (vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx)


# site type (the words of entityName between the set prefix and the size) -> (label, map kind)
SITE = {
    "habitation": ("Habitation", "outpost"), "compound": ("Compound", "outpost"), "logistics": ("Logistics", "outpost"),
    "agriculture": ("Agriculture", "outpost"), "extraction": ("Extraction", "outpost"), "science": ("Science", "outpost"),
    "construction": ("Construction", "outpost"), "securitypost": ("Security post", "outpost"),
    "communications": ("Communications", "outpost"), "surveyance": ("Surveyance", "outpost"), "moisture": ("Moisture farm", "outpost"),
    "cave": ("Cave", "poi"), "meteorite": ("Meteorite", "poi"), "probe": ("Probe", "poi"), "campsite": ("Campsite", "poi"),
    "outlaw_supplycache": ("Outlaw supply cache", "poi"), "game_logic": ("Unoccupied territory", "poi"),
}
SIZES = {"xs", "s", "m", "l", "xl"}
ATTR = {k: re.compile(rf'\b{k}="([^"]*)"') for k in ("pos", "rot", "locationType", "entityName", "name", "guid")}


def site_type(entity: str) -> tuple[str, str, str | None]:
    """'location_ht_a_logistics_xl_hub (Name)' -> ('Logistics', 'outpost', 'xl')"""
    words = re.sub(r"\s*\(.*$", "", entity).replace(" ", "").split("_")[1:]
    if words[:1] == ["encounter"]:
        return "Memorial", "poi", None
    if len(words) > 2 and len(words[1]) == 1:
        words = words[2:]  # the tile set: ht_a, org_a
    size = next((w for w in words if w in SIZES), None)
    head = "_".join(words[: words.index(size)] if size else words[:1]).removesuffix("_remote")
    for key, (label, kind) in SITE.items():
        if head == key or head.startswith(key + "_"):
            return label, kind, size
    return head.replace("_", " ").capitalize() or "Site", "poi", size


def body_places(pak: Path, rid: str, yaw: float) -> list[dict]:
    """sites of a body's container tree, positions turned into the system's axes (map.json's `loc`)."""
    with zipfile.ZipFile(pak) as z:
        name = next((n for n in z.namelist() if n.lower() == pak.stem.lower() + ".xml"), None)
        if not name:
            return []
        xml = z.read(name).decode("utf-8", "replace")
    if 'locationType="' not in xml:
        return []
    get = lambda k, t: (m.group(1) if (m := ATTR[k].search(t)) else None)  # noqa: E731
    floats = lambda v, n, d: (tuple(float(x) for x in v.split(",")) if v and v.count(",") == n - 1 else d)  # noqa: E731
    cy, sy = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    out: list[dict] = []
    # frame: position, rotation, sector name, cluster name, the site being built (None above a site)
    stack: list[tuple] = [((0.0, 0.0, 0.0), (1.0, 0.0, 0.0, 0.0), None, None, None)]
    for m in re.finditer(r"<(/?)Child\b([^>]*?)(/?)>", xml):
        if m.group(1):
            if len(stack) > 1:
                stack.pop()
            continue
        t = m.group(2)
        pp, pq, sec, cl, site = stack[-1]
        try:
            o = qrot(pq, floats(get("pos", t), 3, (0.0, 0.0, 0.0)))
            q = qmul(pq, floats(get("rot", t), 4, (1.0, 0.0, 0.0, 0.0)))
        except ValueError:
            o, q = (0.0, 0.0, 0.0), pq
        pos = (pp[0] + o[0], pp[1] + o[1], pp[2] + o[2])
        lt, entity = get("locationType", t), html.unescape(get("entityName", t) or "")
        label = (re.search(r"\(([^)]+)\)", entity) or [None, None])[1]
        if lt == "1":
            sec = label
            out.append({"id": f"{rid}.{(get('guid', t) or entity)[:8]}", "n": label or "Sector", "k": "poi", "t": "Region",
                        "loc": [round(pos[0] * cy - pos[1] * sy), round(pos[0] * sy + pos[1] * cy), round(pos[2])]})
        elif lt == "2":
            cl = label
        elif lt == "3":
            what, kind, size = site_type(entity)
            site = {"id": f"{rid}.{(get('guid', t) or entity)[:8]}", "n": label or what, "k": kind, "t": what,
                    "loc": [round(pos[0] * cy - pos[1] * sy), round(pos[0] * sy + pos[1] * cy), round(pos[2])]}
            if size:
                site["sz"] = size
            if sec:
                site["sec"] = sec
            if cl:
                site["cl"] = cl
            out.append(site)
        elif site is not None:
            pad = re.search(r"/landing_pad/tile_[a-z_]+?_(\d+)m_", (get("name", t) or "").lower())
            if pad:
                site.setdefault("pads", []).append(int(pad.group(1)))
        if not m.group(3):
            stack.append((pos, q, sec, cl, site))
    seen: set[str] = set()
    for i, e in enumerate(out):  # ids from the guid's first 8 digits: keep them unique whatever the file does
        if e["id"] in seen:
            e["id"] = f"{e['id']}-{i}"
        seen.add(e["id"])
        if "pads" in e:
            e["pads"].sort()
    return out


def read_elev(p: Path) -> np.ndarray:
    b = p.read_bytes()
    if b[:4] != b"DDS " or len(b) < 128:
        raise SystemExit(f"{p}: not a DDS file")
    h, w = struct.unpack_from("<II", b, 12)
    bits = struct.unpack_from("<I", b, 88)[0]
    if b[84:88] != b"\0\0\0\0" or bits != 16 or len(b) < 128 + w * h * 2:
        raise SystemExit(f"{p}: expected an uncompressed 16-bit texture, got fourcc {b[84:88]!r}, {bits} bits")
    return np.frombuffer(b, dtype="<u2", offset=128, count=w * h).reshape(h, w)


def shrink(e: np.ndarray, max_w: int = MAX_W) -> np.ndarray:
    """halve (2 x 2 mean) until no wider than max_w"""
    while e.shape[1] > max_w and e.shape[0] % 2 == 0 and e.shape[1] % 2 == 0:
        e = np.rint(e.astype(np.float64).reshape(e.shape[0] // 2, 2, e.shape[1] // 2, 2).mean(axis=(1, 3))).astype(np.uint16)
    return e


def site_check(e: np.ndarray, rec: str, radius: float, scale: float, offset: float, yaw: float, locs: list[dict]) -> str:
    alt, tex = [], []
    h, w = e.shape
    for l in locs:
        if l.get("tw") != rec or not l.get("loc"):
            continue
        x, y, z = l["loc"]
        d = math.sqrt(x * x + y * y + z * z)
        if d <= 0 or abs(d - radius) > max(scale, 1000) * 1.5:
            continue
        lon = math.degrees(math.atan2(y, x)) - yaw
        u = (lon / 360.0) % 1.0
        v = 0.5 - math.asin(max(-1.0, min(1.0, z / d))) / math.pi
        tex.append((float(e[min(h - 1, int(v * h)), min(w - 1, int(u * w))]) / 65535 - offset) * scale)
        alt.append(d - radius)
    if len(alt) < 8:
        return f"{len(alt)} places (too few to check)"
    a, t = np.array(alt), np.array(tex)
    r = float(np.corrcoef(a, t)[0, 1]) if t.std() > 0 and a.std() > 0 else 0.0
    return f"{len(alt)} places, r = {r:.2f}, rms {float(np.sqrt(np.mean((a - t) ** 2))):.0f} m" + ("  <-- LOW: check the orientation" if r < 0.6 else "")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(DATA_DIR), default="live")
    ap.add_argument("--places", action="store_true", help="also write public/terrain/places.json (the map page does not read it: its sites come from build_map_sites.py)")
    ap.add_argument("--from", dest="src", help="directory already extracted by this script (holds _build.json)")
    args = ap.parse_args()
    if args.src:
        src = Path(args.src)
        try:
            build = json.loads((src / "_build.json").read_text())["build"]
        except (OSError, ValueError, KeyError):
            raise SystemExit(f"{src}/_build.json: no build stamp")
    else:
        src, build = extract(args.channel)
    bd = json.loads((GAMEDATA / DATA_DIR[args.channel] / "game-bodies.json").read_text())
    if bd.get("_build") != build:
        raise SystemExit(f"build mismatch: Data.p4k {build} vs game-bodies {bd.get('_build')} — extract that channel in sc-gamedata first")
    try:
        locs = json.loads((ROOT / "public" / ("map.json" if args.channel == "live" else "map-ptu.json")).read_text())["locations"]
    except (OSError, ValueError, KeyError):
        locs = []
    yaws = body_yaws(src)
    files = {p.as_posix().lower(): p for p in src.rglob("*") if p.is_file()}
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    index: dict[str, dict] = {}
    places: dict[str, list] = {}
    total = 0

    def write(e: np.ndarray, name: str) -> int:
        e = np.minimum(65535 - (65535 % QUANT), (e.astype(np.uint32) + QUANT // 2) // QUANT * QUANT).astype(np.uint16)
        rgb = np.zeros((*e.shape, 3), dtype=np.uint8)
        rgb[..., 0], rgb[..., 1] = e >> 8, e & 255
        Image.fromarray(rgb, "RGB").save(OUT / name, optimize=True)
        return (OUT / name).stat().st_size
    for b in bd["bodies"]:
        key, rec = b["key"], (b.get("starmapRecord") or "")
        stem = (b.get("terrainMaterial") or "").lower().removesuffix(".mtl")
        scale = b.get("heightScale") or 0
        if not rec.startswith(PREFIX) or not stem or b.get("gasGiant") or scale <= 1:
            continue
        folder = "/" + stem.rsplit("/", 1)[0] + "/"
        elev = sorted(p for k, p in files.items() if folder in k and re.search(rf"/{re.escape(key)}(_global)?_elev\.dds$", k))
        if not elev:
            print(f"{key}: no elevation texture", file=sys.stderr)
            continue
        if key not in yaws:
            print(f"{key}: in no system container (not in the game world): skipped", file=sys.stderr)
            continue
        rid, offset, yaw = rec[len(PREFIX):], b.get("heightOffset") or 0, yaws[key]
        full = shrink(read_elev(elev[0]))
        e = shrink(full, LOW_W)
        h, w = e.shape
        out = OUT / f"{rid}.png"
        total += write(e, out.name)
        pak = next((p for k, p in files.items() if k.endswith(f"/{key}.socpak")), None)
        found = body_places(pak, rid, yaw) if pak else []
        if found:
            places[rid] = found
        check = locs + [{"tw": rid, "loc": p["loc"]} for p in found if p["t"] != "Region"]
        m = {"file": out.name, "w": w, "h": h, "scale": scale, "offset": offset, "yaw": yaw,
             "min": round((float(e.min()) / 65535 - offset) * scale), "max": round((float(e.max()) / 65535 - offset) * scale)}
        if any(folder in k and re.search(rf"/{re.escape(key)}[a-z_]*_ocean\.mtl$", k) for k in files):
            m["sea"] = 1
        if full.shape[1] > w:
            total += write(full, f"{rid}-hi.png")
            m["hi"] = {"file": f"{rid}-hi.png", "w": full.shape[1], "h": full.shape[0]}
            e = full
        index[rid] = m
        print(f"{rid:10s} {b.get('name', ''):10s} {w}x{h} {m['min']:6d}..{m['max']:5d} m  yaw {yaw:7.2f}  {'sea ' if m.get('sea') else '    '}"
              f"{out.stat().st_size // 1024:5d} KB{'+hi' if 'hi' in m else '   '}  {site_check(e, rid, b.get('radius') or 0, scale, offset, yaw, check)}"
              + (f"  [{len(found)} container places, {sum(1 for p in found if p.get('pads'))} with landing pads]" if found else ""))
    (OUT / "index.json").write_text(json.dumps({"build": build, "channel": args.channel, "bodies": index}, separators=(",", ":")) + "\n")
    if args.places:
        (OUT / "places.json").write_text(json.dumps({"build": build, "channel": args.channel, "bodies": places}, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"public/terrain: {len(index)} bodies, {total // 1024} KB ({args.channel.upper()} {build})")


if __name__ == "__main__":
    main()
