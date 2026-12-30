"""Ship pictures for the ship pages: public/hulls/<id>/{hero,side,top,front,thumb}.webp public/hulls.json and
public/hull-sheet.webp.

Source: the 2D hologram renders of Hullprint (../hullprint/site/ships, the StarOrg ship-ID trainer; how they are made:
its README). This only trims, colours and shrinks them. No 3D model is read or published.

  uv run --no-project --with pillow --with numpy python scripts/build_hulls.py [--src ~/git/hullprint/site/ships]

hulls.json: { "<ship id>": ["<picture folder>", side width / height] } for every ship of public/ship-names.json that has a
picture. A paint, reward or event version without its own renders shows the hull its id starts with.
"""
import argparse, json, shutil
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
# name -> (Hullprint view, longest side in px, WebP quality)
VIEWS = {"hero": ("fq_lo", 512, 72), "side": ("side", 440, 66), "top": ("top", 400, 60), "front": ("front", 360, 60), "thumb": ("iso", 220, 62)}
# luminance -> colour of the hologram: deep blue, accent, chart cyan, near white (src/ui/theme.css)
STOPS = [(0.0, (18, 48, 122)), (0.42, (52, 128, 246)), (0.78, (120, 212, 255)), (1.0, (240, 251, 255))]
# hulls whose id does not start with the id of the render that shows them
SAME = {"ANVL_Hornet_F7_Mk2_Collector_Mod": "ANVL_Hornet_F7A_Mk2", "ORIG_600i_Executive_Edition": "ORIG_600i_Touring"}


def tone(im: Image.Image) -> Image.Image:
    a = np.asarray(im.convert("RGBA")).astype(float) / 255
    alpha, lum = a[..., 3], a[..., :3].mean(-1)
    on = alpha > 0.1
    lo, hi = np.percentile(lum[on], [1, 99.3])
    t = np.clip((lum - lo) / max(hi - lo, 1e-3), 0, 1) ** 1.15
    xs = [s[0] for s in STOPS]
    rgb = np.stack([np.interp(t, xs, [s[1][c] for s in STOPS]) for c in range(3)], -1)
    # darker parts let the stage behind show through
    out = np.dstack([rgb, alpha * (0.5 + 0.5 * t) * 255])
    return Image.fromarray(out.round().astype("uint8"), "RGBA")


def one(job: tuple[str, str, str]) -> tuple[str, float]:
    src, dst, _ = job
    ratio = 1.0
    Path(dst).mkdir(parents=True, exist_ok=True)
    for name, (view, px, q) in VIEWS.items():
        im = Image.open(Path(src) / f"{view}_holo.webp").convert("RGBA")
        im = tone(im.crop(im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()))
        if name == "side":
            ratio = im.width / im.height
        im.thumbnail((px, px), Image.LANCZOS)
        im.save(Path(dst) / f"{name}.webp", quality=q, alpha_quality=70, method=6)
    return Path(dst).name, round(ratio, 3)


def sheet() -> None:
    """public/hull-sheet.webp: the small picture of every hull in one file, in the order of the folder names. The "my ships"
    filter shows these, so that the browser does not ask for the pictures of exactly the ships a player has."""
    index = json.loads((ROOT / "public/hulls.json").read_text())
    dirs = sorted({d for d, _ in index.values()})
    w, h, cols = 160, 96, 14  # SHEET in src/ship/art.ts
    out = Image.new("RGBA", (w * cols, h * -(-len(dirs) // cols)))
    for i, d in enumerate(dirs):
        im = Image.open(ROOT / f"public/hulls/{d}/thumb.webp").convert("RGBA")
        im.thumbnail((w - 8, h - 4), Image.LANCZOS)
        out.paste(im, (i % cols * w + (w - im.width) // 2, i // cols * h + (h - im.height) // 2))
    path = ROOT / "public/hull-sheet.webp"
    out.save(path, quality=58, alpha_quality=60, method=6)
    print(f"{path.name}: {len(dirs)} hulls, {out.width}x{out.height}, {path.stat().st_size / 1e3:.0f} KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, default=Path.home() / "git/hullprint/site/ships")
    ap.add_argument("--sheet", action="store_true", help="only write hull-sheet.webp from the pictures that are there")
    args = ap.parse_args()
    if args.sheet:
        return sheet()
    src = args.src
    have = {p.name for p in src.iterdir() if (p / "fq_lo_holo.webp").exists()}
    ships = [s[0] for s in json.loads((ROOT / "public/ship-names.json").read_text())["ships"]]
    art = {}
    for s in ships:
        parts = s.split("_")
        art[s] = next((c for c in [SAME.get(s), *("_".join(parts[:n]) for n in range(len(parts), 1, -1))] if c in have), None)
    out = ROOT / "public/hulls"
    shutil.rmtree(out, ignore_errors=True)
    used = sorted({a for a in art.values() if a})
    with ProcessPoolExecutor() as ex:
        ratio = dict(ex.map(one, [(str(src / a), str(out / a), a) for a in used]))
    index = {s: [a, ratio[a]] for s, a in art.items() if a}
    (ROOT / "public/hulls.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    sheet()
    size = sum(f.stat().st_size for f in out.rglob("*.webp"))
    print(f"{len(index)} ships on {len(used)} hulls, {size / 1e6:.1f} MB; without a picture: {', '.join(s for s in ships if s not in index)}")


if __name__ == "__main__":
    main()
