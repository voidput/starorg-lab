# /// script
# requires-python = ">=3.13"
# dependencies = ["numpy", "pillow"]
# ///
"""Bake public/globe/: planet pictures, cloud maps and weather settings for the map's globe (map.html surface view).

Like build_terrain.py this reads the game archive itself, so CI cannot re-bake it and the output is committed.

Sources (Data.p4k):
- `Textures/planets/global/<system>/<body>/<body>[_global]_starmap_diff.dds`: the colour picture the in-game star map
  wraps round a body. Same layout as the elevation map (equirectangular, row 0 north, stored square on most). Checked
  against the elevation map on Arial, Clio, Euterpe, Calliope and Daymar: best match at no shift and no flip. No Pyro
  body has one and Nyx I's is black; those keep the altitude colours.
- `ObjectContainers/PU/system/<system>/<body>.socpak`:
  - `<body>.ale` (planet definition): `volCloudParams` (clouds on or off, their map, rain settings) and
    `atmoParams.Rayleigh.Beta` (the colour the air scatters).
  - `<body>/pivot.entxml`: `Weather` (top wind speed, wind map), `Room` (temperature and humidity range) and the
    atmosphere behaviour record.
- sc-gamedata extracted-data (raw records): atmosphere behaviours (which weather effects a body has: snow, rain).
- sc-gamedata data/game-bodies.json: mean temperature, humidity, class defaults filled in.

Output:
- public/globe/<StarMapRecord>.webp: picture, 2:1.  public/globe/<StarMapRecord>-clouds.webp: red channel of the cloud map
  (read as cover; inferred from how it looks, the shader that uses it was not read).
- public/globe/index.json: {build, bodies: {<record>: {yaw, img?, clouds?, air, wx}}}, wx:
  {T, dT (kelvin), hum, dHum, wind (top wind speed, m/s), drift? (the cloud map moves), rain?, snow?,
   bands: [[mean, max] % of the top wind speed, 36 rows of 5 degrees from the north pole]}.
  The bands are the length of the wind map's vectors. The map turns about the axis in game and the files do not say
  where it is now, so only the share per latitude holds at any time.

Usage: SC_ROOT=<StarCitizen install folder> uv run scripts/build_globe.py [--channel ptu]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import struct
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_terrain import DATA_DIR, GAMEDATA, PREFIX, ROOT, body_yaws  # noqa: E402
from records import build_of, p4k_of, starbreaker  # noqa: E402

OUT = ROOT / "public/globe"
TMP = ROOT / ".tmp/globe"
RAW_DIR = {"live": "extracted-data", "ptu": "extracted-data-ptu"}
WANT = (r"(?i)^Data.(textures.planets.global.(stanton|pyro|nyx).*(_starmap_diff|_clouds?_global(_property)?|_wind)\.dds(\.\d+)?"
        r"|ObjectContainers.PU.system.(stanton|pyro|nyx).[a-z0-9]+\.socpak)$")
BODY = re.compile(r"^(stanton|pyro|nyx)\d+[a-z]?$")
BANDS = 36


def read_entry(pak: Path, suffix: str) -> bytes | None:
    """A zip entry by the end of its name. zipfile refuses these: directory and header differ in their slashes."""
    with zipfile.ZipFile(pak) as z, pak.open("rb") as f:
        for i in z.infolist():
            if not i.filename.replace("\\", "/").lower().endswith(suffix):
                continue
            f.seek(i.header_offset)
            name_len, extra_len = struct.unpack_from("<HH", f.read(30), 26)
            f.seek(i.header_offset + 30 + name_len + extra_len)
            data = f.read(i.compress_size)
            if i.compress_type == 8:
                return zlib.decompress(data, -15)
            if i.compress_type == 0:
                return data
            raise SystemExit(f"{pak.name}: {i.filename} uses compression {i.compress_type}")
    return None


def planet_of(ale: bytes) -> dict | None:
    count, table = struct.unpack_from("<II", ale, 8)
    for i in range(count):
        kind, _, _, size, at = struct.unpack_from("<HHIII", ale, table + 16 * i)
        if kind == 0x11:
            raw = ale[at:at + size]
            return json.loads(raw[raw.index(b"{"):raw.rindex(b"}") + 1])["data"]
    return None


def entity_xml(pak: Path, key: str) -> str:
    raw = read_entry(pak, "pivot.entxml")
    if raw is None:
        return ""
    f = TMP / f"{key}.entxml"
    f.write_bytes(raw)
    # writes <key>.xml beside its input
    subprocess.run([starbreaker(), "cryxml", "convert", str(f)], check=True, stdout=subprocess.DEVNULL)
    return f.with_suffix(".xml").read_text()


def effects(raw: Path) -> dict[str, set[str]]:
    """Atmosphere behaviour record id -> the weather effects it lists."""
    out: dict[str, set[str]] = {}
    for f in (raw / "libs/foundry/records/roomsystem/atmospherebehaviors").glob("*.json"):
        d = json.loads(f.read_text())
        fx = (d["_RecordValue_"].get("weather") or {}).get("effects") or []
        out[d["_RecordId_"]] = {e["_Type_"].removeprefix("WeatherEffects_Atmosphere_") for e in fx if e}
    return out


def picture(tex: Path, name: str) -> Image.Image | None:
    f = next((p for p in tex.rglob("*.dds") if p.name.lower() == name), None)
    if not f:
        return None
    png = TMP / (name + ".png")
    subprocess.run([starbreaker(), "dds", "to-png", str(f), str(png)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return Image.open(png)


def wind_bands(f: Path) -> list[list[int]]:
    """Per 5 degrees of latitude: mean and top length of the map's vectors (two 16-bit channels about their middle), %."""
    b = f.read_bytes()
    h, w = struct.unpack_from("<II", b, 12)
    if len(b) - 128 != w * h * 4:
        raise SystemExit(f"{f.name}: not a two-channel 16-bit map")
    v = np.frombuffer(b, "<u2", w * h * 2, 128).reshape(h, w, 2) / 32767.5 - 1
    m = np.minimum(1, np.hypot(v[..., 0], v[..., 1]))
    return [[round(float(r.mean()) * 100), round(float(r.max()) * 100)] for r in np.array_split(m, BANDS)]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=list(DATA_DIR), default="live")
    channel = ap.parse_args().channel
    p4k = p4k_of(channel)
    build = build_of(p4k) if p4k.is_file() else None
    if not build:
        raise SystemExit(f"no Data.p4k with a build manifest at {p4k} (set SC_ROOT to the StarCitizen install folder)")
    shutil.rmtree(TMP, ignore_errors=True)
    src = TMP / "p4k"
    src.mkdir(parents=True)
    subprocess.run([starbreaker(), "p4k", "extract", "--p4k", str(p4k), "-o", str(src), "--regex", WANT], check=True, stdout=subprocess.DEVNULL)
    game = json.loads((GAMEDATA / DATA_DIR[channel] / "game-bodies.json").read_text())
    if game.get("_build") != build:
        print(f"note: game-bodies.json is {game.get('_build')}, the archive {build}")
    facts = {b["key"]: b for b in game["bodies"]}
    behaviours, yaws = effects(GAMEDATA / RAW_DIR[channel]), body_yaws(src)
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    bodies: dict[str, dict] = {}
    for pak in sorted(src.rglob("*.socpak")):
        key = pak.stem.lower()
        fact = facts.get(key)
        ale = read_entry(pak, ".ale") if BODY.match(key) and fact else None
        planet = planet_of(ale) if ale else None
        if not planet or not fact.get("starmapRecord"):
            continue
        rec = fact["starmapRecord"].removeprefix(PREFIX)
        row: dict = {"yaw": yaws.get(key, 0.0)}
        im = picture(src, f"{key}_global_starmap_diff.dds") or picture(src, f"{key}_starmap_diff.dds")
        if im and np.asarray(im.convert("L")).max() > 8:
            w = max(1024, im.width)
            im.convert("RGB").resize((w, w // 2), Image.LANCZOS).save(OUT / f"{rec}.webp", quality=84, method=6)
            row["img"] = f"{rec}.webp"
        vol = planet["volCloudParams"]
        if vol["General"]["Enabled"]:
            name = Path(vol["Textures"]["GlobalPropertyMap"]).stem.lower() + ".dds"
            cl = picture(src, name)
            if cl:
                cl.convert("RGB").getchannel("R").resize((2048, 1024), Image.LANCZOS).save(OUT / f"{rec}-clouds.webp", quality=72, method=6)
                row["clouds"] = f"{rec}-clouds.webp"
        beta = planet["atmoParams"]["Rayleigh"]["Beta"]
        row["air"] = [round(b / max(beta), 3) for b in beta]

        xml, atmo, wx = entity_xml(pak, key), fact["atmosphere"], fact.get("weather") or {}
        ids = [i for i in re.findall(r'behaviou?r="([0-9a-f-]{36})"', xml) if i in behaviours]
        fx = behaviours[ids[0]] if ids else set()
        falls = vol["General"]["Enabled"] and vol["WeatherMap"]["General"]["Enabled"]
        out = {"T": atmo.get("temperature"), "dT": wx.get("temperatureRange"), "hum": atmo.get("humidity"),
               "dHum": wx.get("humidityRange"), "wind": wx.get("maxWindSpeed")}
        if row.get("clouds") and vol["Animation"].get("EnableDynamicGlobalPropertyMap"):
            out["drift"] = 1
        if falls and "PlanetRain" in fx:
            out["rain"] = 1
        if falls and "PlanetSnow" in fx:
            out["snow"] = 1
        m = re.search(r'windMapOverride="([^"]+)"', xml)
        wind = next((p for p in src.rglob("*_wind.dds") if m and p.name.lower() == Path(m.group(1)).name.lower()), None)
        if wind and out["wind"]:
            out["bands"] = wind_bands(wind)
        row["wx"] = {k: v for k, v in out.items() if v is not None}
        bodies[rec] = row
        print(f"{rec:10} {'picture' if 'img' in row else '-':8} {'clouds' if 'clouds' in row else '-':7} yaw {row['yaw']:7} wind {out['wind']} {'rain' if 'rain' in out else ''} {'snow' if 'snow' in out else ''}")
    (OUT / "index.json").write_text(json.dumps({"build": build, "channel": channel, "bodies": bodies}, separators=(",", ":")) + "\n")
    print(f"{len(bodies)} bodies, {sum(f.stat().st_size for f in OUT.iterdir()) / 1e6:.1f} MB, {build}")


if __name__ == "__main__":
    main()
