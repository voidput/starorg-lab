"""Ship paints for the ship pages: public/paints.json and the pictures public/hulls/<id>/{paint,bare,thumb}.webp.

  SC_GAMEDATA=~/git/sc-gamedata uv run --no-project --with pillow --with numpy python scripts/build_paints.py [--render] [--only ID ...]

Without --render only the JSON is written (seconds). --render also exports each hull from Data.p4k with StarBreaker and
renders it with Blender (scripts/render_paint.py, 10 to 30 s a hull on a GPU, JOBS at a time; BLENDER_BIN names another Blender, or a
wrapper that runs it on another machine); hulls that have both pictures are
skipped. Run scripts/records.py --channel live first, and scripts/build_hulls.py before --render.

Which paint fits which ship: game-paints (sc-gamedata). A paint's colours: the ship record's SubGeometry entry whose Tags
name the paint points at a TintPalette record with three entries, A, B and C (primary, secondary, tertiary). Which panel
takes which entry is in the hull's materials (palette_tint), so any paint can be mixed from two pictures: the light off
the painted panels, a channel an entry, and everything else. A paint whose entry also names another material adds a pattern or decal of its own, which is not drawn: `patterned`.

paints.json: { build, paints: [[name, A, B, C, patterned 0|1]], ships: { "<ship id>": [factory look, paint, ...] },
drawn: ["<hull with pictures>"] }; the numbers in `ships` index `paints`.
"""
import argparse
import json
import os
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from records import p4k_of, records_for, starbreaker

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA", ROOT.parent / "sc-gamedata"))
EXPOSURE = 1.35  # as in src/ship/art.ts
NEUTRAL = "a0a0a0"  # a hull whose factory colours are not known; as in src/ship/art.ts
JOBS = int(os.environ.get("JOBS", "2"))
PX = 720


def geometry(node):
    """The ship's own SGeometryResourceParams node: the first with a SubGeometry list."""
    if isinstance(node, dict):
        if "SubGeometry" in node and "Geometry" in node:
            return node
        node = list(node.values())
    if isinstance(node, list):
        for v in node:
            if hit := geometry(v):
                return hit
    return None


def build_json() -> dict:
    data = json.loads((GAMEDATA / "data/game-paints.json").read_text())
    rec = records_for("live", data["_build"])
    by_name = {p["className"]: p for p in data["paints"]}
    files = {f.stem: f for f in (rec / "entities/spaceships").glob("*.json")}
    ships = [s[0] for s in json.loads((ROOT / "public/ship-names.json").read_text())["ships"]]
    colours: dict[str, list[str] | None] = {}
    paints: list[list] = []
    index: dict[tuple, int] = {}

    def palette(ref):
        path = ref["Palette"]["RootRecord"]
        if not path:
            return None
        path = path.split("libs/foundry/records/")[-1]
        if path not in colours:
            root = json.loads((rec / path).read_text())["_RecordValue_"]["root"]
            cols = [root[e]["tintColor"] for e in ("entryA", "entryB", "entryC")]
            colours[path] = ["{r:02x}{g:02x}{b:02x}".format(**c) for c in cols]
        return colours[path]

    def add(name, cols, patterned):
        key = (name, *cols, patterned)
        if key not in index:
            index[key] = len(paints)
            paints.append([name, *cols, patterned])
        return index[key]

    out, lost = {}, 0
    for ship in ships:
        f = files.get(ship.lower())
        node = f and geometry(json.loads(f.read_text())["_RecordValue_"]["Components"])
        base = node and node["Geometry"]
        stock = base and palette(base)
        if not stock:
            continue
        looks = {t.lower(): s["Geometry"] for s in node["SubGeometry"] for t in s["Tags"].split()}
        rows = []
        for cls in data["byVehicle"].get(ship, []):
            own = [cls.lower(), *(t[1:].lower() for t in by_name[cls]["tags"] if t.startswith("@"))]
            look = next((looks[t] for t in own if t in looks), None)
            cols = look and palette(look)
            if not cols:
                lost += 1
                continue
            name = re.sub(r"\s+Livery\b", "", by_name[cls]["name"]).strip()
            rows.append(add(name, cols, int(look["Material"]["path"].lower() != base["Material"]["path"].lower())))
        out[ship] = [add("Factory look", stock, 0), *sorted(dict.fromkeys(rows), key=lambda i: paints[i][0])]
    drawn = sorted(p.parent.name for p in (ROOT / "public/hulls").glob("*/paint.webp"))
    # hulls no palette colours: bare.webp already shows them as they leave the factory
    fixed = [h for h in drawn if painted_share(h) < 0.05]
    doc = {"build": data["_build"], "paints": paints, "ships": out, "drawn": drawn, "fixed": fixed}
    (ROOT / "public/paints.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(out)} ships, {len(paints)} looks ({sum(p[4] for p in paints)} patterned), {len(drawn)} hulls drawn; {lost} ship and paint pairs without colours")
    return doc


def painted_share(hull: str) -> float:
    """share of the hull's picture that takes a paint's colours"""
    import numpy as np
    from PIL import Image

    d = ROOT / "public/hulls" / hull
    on = np.asarray(Image.open(d / "bare.webp").convert("RGBA"))[..., 3] > 60
    return float((np.asarray(Image.open(d / "paint.webp").convert("RGB")).max(-1) > 24)[on].mean())


def thumbs(doc: dict) -> None:
    """public/hulls/<id>/thumb.webp: the small list pictures, in the factory paint (paintPixels of src/ship/art.ts), and
    the sheet of all of them"""
    import numpy as np
    from PIL import Image
    from build_hulls import sheet

    def linear(s):
        return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)

    for hull in doc["drawn"]:
        d = ROOT / "public/hulls" / hull
        bare = np.asarray(Image.open(d / "bare.webp").convert("RGBA")) / 255
        light = np.asarray(Image.open(d / "paint.webp").convert("RGB")) / 255
        looks = doc["ships"].get(hull)
        cols = np.array([[int(c[i : i + 2], 16) / 255 for i in (0, 2, 4)] for c in (doc["paints"][looks[0]][1:4] if looks else [NEUTRAL] * 3)])
        v = (linear(light) @ linear(cols) + linear(bare[..., :3])) * EXPOSURE
        v = 1.25 * v * (1 + v / 6) / (1 + v)
        rgb = np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055).clip(0, 1)
        im = Image.fromarray((np.dstack([rgb, bare[..., 3]]) * 255).round().astype("uint8"), "RGBA")
        im.thumbnail((220, 220), Image.LANCZOS)
        im.save(d / "thumb.webp", quality=80, alpha_quality=85, method=6)
    sheet()


def render(hull: str) -> str:
    from PIL import Image

    out = ROOT / "public/hulls" / hull
    if (out / "paint.webp").exists():
        return ""
    with tempfile.TemporaryDirectory(prefix="paint-", dir=ROOT / ".tmp") as tmp:
        glb = Path(tmp) / "hull.glb"
        for lod in "012":  # the finest model that stays inside the memory cap
            run = subprocess.run([starbreaker(), "entity", "export", f"EntityClassDefinition.{hull}", str(glb), "--materials", "textures", "--mip", "3", "--no-interior",
                                  "--no-lights", "--lod", lod, "--threads", "4", "--mem-cap", "5000", "--p4k", str(p4k_of("live"))], capture_output=True, text=True)
            if glb.exists() and glb.stat().st_size < 600e6:
                break
        if not glb.exists():
            return f"{hull}: no export, {(run.stderr or run.stdout).strip().splitlines()[-1:]}"
        run = subprocess.run([os.environ.get("BLENDER_BIN", "blender"), "-b", "-P", str(ROOT / "scripts/render_paint.py"), "--", str(glb), tmp, "1440"], capture_output=True, text=True)
        if "RENDER_OK" not in run.stdout:
            tail = [x for x in (run.stdout + run.stderr).splitlines() if "RENDER_FAIL" in x or "Error" in x]
            return f"{hull}: {tail[-1:] or 'render failed'}"
        bare, light = (Image.open(Path(tmp) / f"{n}.png").convert("RGBA") for n in ("bare", "paint"))
        box = bare.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
        bare, light = bare.crop(box), light.crop(box)
        k = PX / max(bare.size)
        size = (max(1, round(bare.width * k)), max(1, round(bare.height * k)))
        bare.resize(size, Image.LANCZOS).save(out / "bare.webp", quality=84, alpha_quality=90, method=6)
        light.resize(size, Image.LANCZOS).convert("RGB").save(out / "paint.webp", quality=88, method=6)
    return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--render", action="store_true")
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args()
    if args.render:
        art = json.loads((ROOT / "public/hulls.json").read_text())
        hulls = args.only or sorted(set(art.values()))
        with ThreadPoolExecutor(JOBS) as ex:
            for line in filter(None, ex.map(render, hulls)):
                print(line, flush=True)
    thumbs(build_json())


if __name__ == "__main__":
    main()
