"""Bake public/map-zones.json + public/map-zones/<body>.png: the geology zones and the terrain height of a body.

The surface view draws them under the sites, so "gold spawns on granite 01" becomes "gold is here".

Source (raw files out of Data.p4k, e.g. `starbreaker p4k extract`; not in the parsed dumps CI bakes from):
  <raw>/Data/Textures/planets/global/<system>/<body>/<body>_geo_soil_type.dds   2048 x 1024 RGBA8, 128-byte header
  <raw>/Data/Textures/planets/global/<system>/<body>/<body>_elev.dds            4096 x 2048 R16,   128-byte header
  <raw>/Data/ObjectContainers/PU/system/<system>/<body>.socpak  -> <body>.ale   General.uniqueGeologySetGUIDs
  <raw>/Data/Libs/Planets/geology_sets/*.geology                                GUID -> name (file stem)
  <raw>/_build.json

What is read, and how sure it is:
- geology id of a pixel = channel 0 >> 6 (values sit at 0x20 / 0x60 / 0xA0 / 0xE0; other values, on zone borders,
  are under 0.5 % of the map). The id indexes General.uniqueGeologySetGUIDs. Read off the value counts and the
  four geology sets of the planet; no file states the encoding.
- projection: plain equirectangular. column = lon / 360 (mod 1) * W, lon 0 at the left edge; row = (0.5 - lat / 180) * H,
  row 0 = north pole; lat / lon in the body frame the sites use (z = spin axis). Measured: the height map sampled
  under the surface sites correlates with their altitude at r = 0.998 (next best of 32 orientations 0.57).
- altitude = value / 65535 * span + low, a straight-line fit to the site altitudes (residual about 100 m).
- wetland = channel 1 >= 240 (2.4 % of Nyx I, nearly all exactly 255, set apart from the rest by an empty band
  192..239). Inferred, from three things that agree: 85 % of the marsh landform (splat id of techv5_flatland_marsh)
  is in it against 0..7 % of every other landform; 52 % of the sites of the swamp region stand on it against 0..2 %
  elsewhere; and saturated_01 is the one soil flagged bStagnantWater. No file states it; not checked in game.
- the other soils and the vegetation tags are not baked: no thresholds for them are known.

- wetness = channel 1 as it is (0..255). Its meaning is not stated anywhere; under the sites it reads about 35 in
  the desert region, 150 in forest, 255 in swamp, and a quarter of the body is exactly 0. Baked raw so the page can
  show it as a gradient; no soil is assigned from it.
- rivers (riverParams of the planet file, 19 on Nyx I) are not baked: their node positions do not line up with the
  height map in any axis convention clearly enough to place them (best r 0.78, next 0.77), so the frame is unknown.

Output PNG (RGB, 2048 x 1024): R = geology id + 1 (0 = none), G = height 0..255, B = wetness (>= 240 = wetland).

  uv run --with numpy --with pillow python scripts/build_map_zones.py --raw <dir>
"""
from __future__ import annotations

import argparse
import io
import json
import struct
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/map-zones.json"
IMG = ROOT / "public/map-zones"
W, H = 2048, 1024
# map location id (build_map.py) -> (system folder, body file stem)
BODIES = {"Nyx1": ("nyx", "nyx1")}


def dds(path: Path, dtype, channels: int) -> np.ndarray:
    b = path.read_bytes()
    if b[:4] != b"DDS ":
        raise SystemExit(f"{path}: not a DDS file")
    h, w = struct.unpack("<II", b[12:20])
    off = 148 if b[84:88] == b"DX10" else 128
    need = w * h * channels * np.dtype(dtype).itemsize
    if len(b) - off < need:
        raise SystemExit(f"{path}: {len(b) - off} bytes of pixels, expected {need} ({w} x {h})")
    a = np.frombuffer(b, dtype, w * h * channels, off)
    return a.reshape(h, w, channels) if channels > 1 else a.reshape(h, w)


def ale(socpak: Path, stem: str) -> dict:
    with zipfile.ZipFile(socpak) as z:
        name = next(n for n in z.namelist() if n.lower().endswith(f"{stem}.ale"))
        raw = z.read(name)
    return json.loads(raw[raw.index(b"{"):])["data"]


def sites_fit(body: str, elev: np.ndarray) -> tuple[float, float, float] | None:
    """(low, span, r): altitude = v / 65535 * span + low, fitted on the surface sites of public/map-sites.json"""
    p = ROOT / "public/map-sites.json"
    if not p.exists():
        return None
    sites = (json.loads(p.read_text()).get("bodies") or {}).get(body, {}).get("sites") or []
    loc = np.array([s["loc"] for s in sites if s.get("c") not in ("terraformer", "graveyard")], float)
    if len(loc) < 50:
        return None
    r = np.linalg.norm(loc, axis=1)
    lat, lon = np.arcsin(loc[:, 2] / r), np.arctan2(loc[:, 1], loc[:, 0])
    h, w = elev.shape
    v = elev[np.clip(((0.5 - lat / np.pi) * h).astype(int), 0, h - 1), ((lon / (2 * np.pi)) % 1 * w).astype(int) % w].astype(float)
    alt = r
    k, c = np.polyfit(v, alt, 1)
    return float(c), float(k * 65535), float(np.corrcoef(v, alt)[0, 1])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", required=True, help="directory holding _build.json and Data/ (raw files from Data.p4k)")
    raw = Path(ap.parse_args().raw).expanduser()
    b = json.loads((raw / "_build.json").read_text())
    names = {json.loads(p.read_text())["GUID"].lower(): p.stem for p in (raw / "Data/Libs/Planets/geology_sets").glob("*.geology")}
    doc: dict = {"build": b.get("build"), "channel": (b.get("channel") or "").lower(), "bodies": {}}
    IMG.mkdir(exist_ok=True)
    for body, (system, stem) in BODIES.items():
        tex = raw / f"Data/Textures/planets/global/{system}/{stem}"
        gs = dds(tex / f"{stem}_geo_soil_type.dds", np.uint8, 4)
        g = gs[:, :, 0]
        moist = np.array(Image.fromarray(gs[:, :, 1]).resize((W, H), Image.NEAREST))
        wet = moist >= 240
        e = dds(tex / f"{stem}_elev.dds", np.uint16, 1)
        data = ale(raw / f"Data/ObjectContainers/PU/system/{system}/{stem}.socpak", stem)
        gen = data["General"]
        radius = float(gen["tSphere"]["fPlanetTerrainRadius"])
        geology = [names.get(x.lower(), x) for x in gen["uniqueGeologySetGUIDs"]]
        clean = np.isin(g, [0x20 + 0x40 * i for i in range(len(geology))])
        ids = (g >> 6).astype(np.uint8)
        if ids.max() >= len(geology):
            raise SystemExit(f"{body}: geology id {ids.max()} but the planet lists {len(geology)} sets")
        gz = np.array(Image.fromarray(ids).resize((W, H), Image.NEAREST))
        # height: mean over each output pixel, then 8 bits
        eh, ew = e.shape
        e8 = (e.reshape(H, eh // H, W, ew // W).mean(axis=(1, 3)) / 257).round().astype(np.uint8)
        fit = sites_fit(body, e)
        rgb = np.dstack([gz + 1, e8, moist])
        out = IMG / f"{body}.png"
        Image.fromarray(rgb, "RGB").save(out, optimize=True)
        share = np.bincount(ids.ravel(), minlength=len(geology)) / ids.size
        entry: dict = {"img": f"map-zones/{body}.png", "w": W, "h": H,
                       "geo": [{"k": n, "share": round(float(s), 4)} for n, s in zip(geology, share)]}
        if wet.any():
            entry["wet"] = round(float(wet.mean()), 4)
        if fit:
            low, span, r = fit
            entry["alt"] = {"low": round(low - radius), "span": round(span), "r": round(r, 4)}
        doc["bodies"][body] = entry
        print(f"{body}: geology {', '.join(f'{n} {s:.1%}' for n, s in zip(geology, share))}; "
              f"{1 - clean.mean():.2%} of pixels off the four values; {out.relative_to(ROOT)} {out.stat().st_size // 1024} KB"
              + (f"; altitude {entry['alt']}" if fit else ""))
    OUT.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    print(f"{OUT.relative_to(ROOT)} ({doc['channel'].upper()} {doc['build']})")


if __name__ == "__main__":
    main()
