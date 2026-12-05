"""Raw DataCore records for the bakers that still need them (build_ordnance.py and its missile helpers).

sc-gamedata no longer writes raw records: its binary reads Data.p4k itself and only rewrites the _build.json marker in
extracted-data{,-ptu}/, so the libs/ trees there are leftovers of an older pipeline and can be any age. This module
dumps the records with StarBreaker into this repo's .tmp/records/<channel>/ (ignored), stamped with the game build
read from the install's build_manifest.id, and hands them out only when that stamp matches the datasets they are
paired with.

Usage:
  uv run python scripts/records.py --channel ptu      # dump PTU records -> .tmp/records/ptu/ (about 5 s, ~66k files)
  uv run python scripts/records.py --channel live

Overrides: SC_ROOT (the StarCitizen install folder), SC_DATA_P4K (one Data.p4k), STARBREAKER_BIN, SC_RECORDS (a dump
root of your own: <root>/libs/foundry/records, with <root>/_build.json {"build": ...}).
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DUMPS = ROOT / ".tmp/records"
SC_ROOT = Path(os.environ.get("SC_ROOT", str(Path.home() / "StarCitizen")))  # install folder holding LIVE/ and PTU/
CHANNEL_DIR = {"live": "LIVE", "ptu": "PTU"}


def p4k_of(channel: str) -> Path:
    return Path(os.environ["SC_DATA_P4K"]) if os.environ.get("SC_DATA_P4K") else SC_ROOT / CHANNEL_DIR[channel] / "Data.p4k"


def build_of(p4k: Path) -> str | None:
    """Game version from the build_manifest.id beside Data.p4k (Data.Version), None when there is none."""
    try:
        return json.loads((p4k.parent / "build_manifest.id").read_text())["Data"]["Version"]
    except (OSError, KeyError, ValueError):
        return None


def starbreaker() -> str:
    for c in (os.environ.get("STARBREAKER_BIN"), str(Path.home() / "git/StarBreaker/target/release/starbreaker"), shutil.which("starbreaker")):
        if c and Path(c).is_file():
            return c
    raise SystemExit("no StarBreaker binary: set STARBREAKER_BIN, or build it (sc-gamedata: make starbreaker)")


def dump(channel: str) -> Path:
    """Dump every record of the channel's Data.p4k into .tmp/records/<channel>/ and stamp it with the build."""
    p4k = p4k_of(channel)
    if not p4k.is_file():
        raise SystemExit(f"no Data.p4k at {p4k} (install the {channel.upper()} channel, or set SC_ROOT / SC_DATA_P4K)")
    build = build_of(p4k)
    if not build:
        raise SystemExit(f"no build_manifest.id beside {p4k}: cannot tell which build the records are")
    out, tmp = DUMPS / channel, DUMPS / f"{channel}.partial"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    subprocess.run([starbreaker(), "dcb", "extract", "--p4k", str(p4k), "-o", str(tmp), "--format", "json"], check=True)
    if not (tmp / "libs/foundry/records").is_dir():
        raise SystemExit(f"StarBreaker wrote no libs/foundry/records under {tmp}")
    (tmp / "_build.json").write_text(json.dumps({"build": build, "channel": channel.upper(), "p4k": str(p4k)}, indent=1) + "\n")
    shutil.rmtree(out, ignore_errors=True)
    tmp.rename(out)
    return out


def records_for(channel: str, want: str | None) -> Path:
    """libs/foundry/records of the dump for this channel. Exits unless the dump's stamped build equals `want` (the
    build of the datasets the records are paired with): stale records are never used silently."""
    root = Path(os.environ["SC_RECORDS"]) if os.environ.get("SC_RECORDS") else DUMPS / channel
    rec = root / "libs/foundry/records"
    hint = f"run: uv run python scripts/records.py --channel {channel}"
    if not rec.is_dir():
        raise SystemExit(f"no raw records at {rec} — {hint}")
    try:
        have = json.loads((root / "_build.json").read_text()).get("build")
    except (OSError, ValueError):
        have = None
    if not have:
        raise SystemExit(f"{root} has no _build.json build stamp, so its age is unknown — {hint}")
    if want and have != want:
        raise SystemExit(f"raw records at {root} are build {have}, the datasets are {want} — {hint}")
    return rec


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNEL_DIR), default="live")
    args = ap.parse_args()
    out = dump(args.channel)
    n = sum(len(fs) for _, _, fs in os.walk(out / "libs"))
    print(f"{out.relative_to(ROOT)}: {n} records ({args.channel.upper()} {json.loads((out / '_build.json').read_text())['build']})", file=sys.stderr)


if __name__ == "__main__":
    main()
