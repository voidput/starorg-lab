"""Which hull picture each ship shows: public/hulls.json. Also public/hull-sheet.webp, all small pictures in one file.

  uv run --no-project --with pillow python scripts/build_hulls.py [--src ~/git/hullprint/site/ships] [--sheet]

hulls.json: { "<ship id>": "<picture folder>" } for every ship of public/ship-names.json whose hull Hullprint (the StarOrg
ship-ID trainer, --src) has. A paint, reward or event version without a hull of its own shows the one its id starts with.
Only folder names are read there. The pictures in public/hulls come from scripts/build_paints.py --render.
"""
import argparse, json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
# hulls whose id does not start with the id of the hull that shows them
SAME = {"ANVL_Hornet_F7_Mk2_Collector_Mod": "ANVL_Hornet_F7A_Mk2", "ORIG_600i_Executive_Edition": "ORIG_600i_Touring"}


def sheet() -> None:
    """public/hull-sheet.webp: the small picture of every hull in one file, in the order of the folder names. The "my ships"
    filter shows these, so that the browser does not ask for the pictures of exactly the ships a player has."""
    index = json.loads((ROOT / "public/hulls.json").read_text())
    dirs = sorted(set(index.values()))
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
    have = {p.name for p in args.src.iterdir() if (p / "fq_lo_holo.webp").exists()}
    ships = [s[0] for s in json.loads((ROOT / "public/ship-names.json").read_text())["ships"]]
    index = {}
    for s in ships:
        parts = s.split("_")
        hull = next((c for c in [SAME.get(s), *("_".join(parts[:n]) for n in range(len(parts), 1, -1))] if c in have), None)
        if hull:
            index[s] = hull
    (ROOT / "public/hulls.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    print(f"{len(index)} ships on {len(set(index.values()))} hulls; without a picture: {', '.join(s for s in ships if s not in index)}")


if __name__ == "__main__":
    main()
