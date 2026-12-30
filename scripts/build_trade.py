"""Bake public/trade.json: commodity prices per terminal for the trade route planner (trade.html).

The game files hold no market prices. These are what players report to UEX Corp (uexcorp.space, API 2.0): a snapshot
with its day, not the price in the game right now. A terminal's price moves with its stock, so one number is not
enough: a full Hull C of carbon sold at the month's lowest price pays half of what the highest pays. Every price is
therefore baked as last report, and lowest / mean / highest of the last month.

Sources, first that is there:
1. --from FILE: a saved answer ({"data": [...]}, or the bare list) of `commodities_prices` (with the lowest / mean /
   highest) or of `commodities_prices_all` (last and mean only: lowest and highest are then taken from those two).
2. --fetch: plain anonymous GETs of the public endpoints (no key, generic User-Agent): `commodities_prices_all` for
   the commodity ids, then `commodities_prices?id_commodity=` once per commodity, a pause between them. Only on a dev
   machine. --save FILE keeps the rows fetched, to bake again with --from.
With neither, or when the fetch fails, the file already baked is kept as it is (CI never calls UEX, exactly like
public/map-uex.json and public/resources-uex.json).

Where a terminal is comes from the map (public/map.json `uex.terminals`, joined on the terminal id by the page), so
this file carries prices only. The page can ask UEX for the current list itself (`commodities_prices_all`, one
request) when the player presses a button: that renews the last report and the mean, and keeps the baked range.

Output: {source, url, fetched, range, commodities: [name], terminals: [[id, name]], rows: [[
  0 commodity index, 1 terminal index, 2 largest box, 3 day,
  4 buy, 5 buy lowest, 6 buy mean, 7 buy highest, 8 stock, 9 stock mean,
  10 sell, 11 sell lowest, 12 sell mean, 13 sell highest, 14 demand, 15 demand mean, 16 stock lowest]]}
- buy: aUEC per SCU a player pays there (0 = not sold there); stock: SCU on offer.
- stock lowest: the least SCU on offer in the last month, never above the last report; 0 = not known (UEX has a 0 there
  for sellers whose month it has no stock figures for, beside a stock in the last report).
- sell: aUEC per SCU a player gets there (0 = not bought there); demand: SCU the terminal takes (0 = not reported).
- largest box: the largest container (SCU) the terminal trades the commodity in, 0 when not reported.
- day: YYYY-MM-DD of the last report. range: "month" (lowest / mean / highest of the last month) or "last".

Usage:
  uv run python scripts/build_trade.py --fetch
  uv run python scripts/build_trade.py --from prices.json
  uv run python scripts/build_trade.py --law          # only the contraband list again, prices kept

illegal: {commodity name in lower case: [jurisdictions]}: what a jurisdiction prohibits or controls, from sc-gamedata's
game-law.json (SC_GAMEDATA, default <repo>/../sc-gamedata). Without that dataset the list of the baked file is kept.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "trade.json"
API = "https://api.uexcorp.space/2.0/"
# seconds between two requests of a fetch
PAUSE = 0.4
SOURCE = "UEX Corp API 2.0 (uexcorp.space), player-reported"
# a price or an amount above this is a typo in a report
MAX_PRICE, MAX_SCU = 10_000_000, 10_000_000


def get(endpoint: str) -> list:
    req = urllib.request.Request(API + endpoint, headers={"User-Agent": "starorg-lab-bake", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310 (fixed https URL)
        j = json.loads(r.read().decode())
    # UEX answers HTTP 200 on errors too
    if not isinstance(j, dict) or j.get("status") != "ok" or not isinstance(j.get("data"), list):
        raise ValueError(f"{endpoint}: {str(j)[:120]}")
    return j["data"]


def fetch() -> list:
    """Every commodity's rows with their lowest / mean / highest. A commodity whose request fails keeps its row of
    the full list (last and mean only); more than a few failing stops the bake."""
    base = get("commodities_prices_all")
    ids = sorted({r["id_commodity"] for r in base if isinstance(r, dict) and isinstance(r.get("id_commodity"), int)})
    rows, failed = [], []
    for i, cid in enumerate(ids):
        time.sleep(PAUSE)
        try:
            rows += [r for r in get(f"commodities_prices?id_commodity={cid}") if isinstance(r, dict) and r.get("id_commodity") == cid]
        except Exception as e:  # noqa: BLE001
            failed.append(cid)
            rows += [r for r in base if isinstance(r, dict) and r.get("id_commodity") == cid]
            print(f"commodity {cid}: {e}", file=sys.stderr)
            if len(failed) > 5:
                raise ValueError(f"{len(failed)} commodity requests failed") from e
        if (i + 1) % 25 == 0:
            print(f"  {i + 1} / {len(ids)} commodities", file=sys.stderr)
    return rows


def num(v, top: int) -> int:
    try:
        n = round(float(v))
    except (TypeError, ValueError):
        return 0
    return n if 0 < n <= top else 0


def largest(sizes) -> int:
    best = 0
    for part in str(sizes or "").split(","):
        part = part.strip()
        if part.isdigit():
            best = max(best, int(part))
    return best if best <= 32 else 0


def day(ts) -> str:
    try:
        return datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
    except (TypeError, ValueError, OSError, OverflowError):
        return ""


def spread(r: dict, key: str, top: int) -> list[int]:
    """[last, lowest, mean, highest] of `key`: the last month's where UEX has it, else all it has, else the last
    report and the mean. 0 everywhere = not traded. Kept in order (lowest <= mean <= highest)."""
    last, mean = num(r.get(key), top), 0
    lo = hi = 0
    for tail in ("_month", ""):
        lo, mean, hi = (num(r.get(f"{key}_{k}{tail}"), top) for k in ("min", "avg", "max"))
        if lo and hi:
            break
    mean = mean or num(r.get(f"{key}_avg"), top) or last
    seen = [v for v in (last, lo, mean, hi) if v]
    if not seen:
        return [0, 0, 0, 0]
    lo, hi = min(seen), max(seen)
    return [last or mean, lo, min(max(mean, lo), hi), hi]


def compact(data: list, fetched: str) -> dict:
    """The same shape the page builds from a live answer (src/trade/model.ts `fromUex`); keep the two alike."""
    com: dict[str, int] = {}
    term: dict[int, int] = {}
    terminals: list[list] = []
    rows = []
    ranged = False
    for r in data:
        if not isinstance(r, dict):
            continue
        name, tid, tname = r.get("commodity_name"), r.get("id_terminal"), r.get("terminal_name")
        if not isinstance(name, str) or not name.strip() or not isinstance(tid, int) or not isinstance(tname, str):
            continue
        buy, sell = spread(r, "price_buy", MAX_PRICE), spread(r, "price_sell", MAX_PRICE)
        if not buy[0] and not sell[0]:
            continue
        ranged = ranged or "price_sell_min_month" in r
        name = name.strip()
        com.setdefault(name, len(com))
        if tid not in term:
            term[tid] = len(terminals)
            terminals.append([tid, tname.strip()])
        stock = [num(r.get("scu_buy"), MAX_SCU), num(r.get("scu_buy_avg_month") or r.get("scu_buy_avg"), MAX_SCU)] if buy[0] else [0, 0]
        demand = [num(r.get("scu_sell"), MAX_SCU), num(r.get("scu_sell_avg_month") or r.get("scu_sell_avg"), MAX_SCU)] if sell[0] else [0, 0]
        low = min(num(r.get("scu_buy_min_month"), MAX_SCU), stock[0])
        rows.append([com[name], term[tid], largest(r.get("container_sizes")), day(r.get("date_modified") or r.get("date_added")),
                     *buy, *stock, *sell, *demand, low])
    # commodities by name, rows by commodity then terminal: a stable file for the same answer
    order = sorted(com, key=str.lower)
    remap = {com[n]: i for i, n in enumerate(order)}
    rows = sorted(([remap[r[0]], *r[1:]] for r in rows), key=lambda r: (r[0], terminals[r[1]][0]))
    return {"source": SOURCE, "url": "https://uexcorp.space", "fetched": fetched, "range": "month" if ranged else "last",
            "commodities": order, "terminals": terminals, "rows": rows}


def key(name: str) -> str:
    """A commodity's name and its class name in the law records alike: "Redfin Energy Modulators" = "redfinenergymodulator"."""
    return re.sub(r"[^a-z0-9]", "", name.lower()).rstrip("s")


def contraband(names: list[str]) -> dict[str, list[str]]:
    """Commodity -> the jurisdictions whose own record prohibits or controls it."""
    path = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata") / "data" / "game-law.json"
    if not path.exists():
        print(f"no {path}: the baked contraband list is kept", file=sys.stderr)
        return json.loads(OUT.read_text()).get("illegal", {}) if OUT.exists() else {}
    listed: dict[str, list[str]] = {}
    for j in json.loads(path.read_text())["jurisdictions"]:
        goods = [*(j.get("prohibitedGoods") or []), *(c for k in j.get("controlledSubstanceClasses") or [] for c in k.get("commodities") or [])]
        for g in sorted({key(g) for g in goods}):
            listed.setdefault(g, []).append(j["displayName"])
    return {n.lower(): listed[key(n)] for n in names if key(n) in listed}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from", dest="src", type=Path, help="a saved answer of commodities_prices or commodities_prices_all")
    ap.add_argument("--fetch", action="store_true", help="GET the public UEX endpoints now")
    ap.add_argument("--save", type=Path, help="with --fetch: keep the rows fetched in this file")
    ap.add_argument("--law", action="store_true", help="bake the contraband list again and keep the prices")
    args = ap.parse_args()

    if args.law:
        out = json.loads(OUT.read_text())
        out["illegal"] = contraband(out["commodities"])
        OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
        print(f"{len(out['illegal'])} contraband commodities: {', '.join(sorted(out['illegal']))}")
        return 0

    data, fetched = None, datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if args.src:
        j = json.loads(args.src.read_text())
        data = j.get("data") if isinstance(j, dict) else j
        fetched = datetime.fromtimestamp(args.src.stat().st_mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    elif args.fetch:
        try:
            data = fetch()
            if args.save:
                args.save.write_text(json.dumps({"data": data}, separators=(",", ":")))
        except Exception as e:  # noqa: BLE001 (any failure keeps the baked file)
            print(f"UEX fetch failed ({e}); kept {OUT.relative_to(ROOT)}", file=sys.stderr)
    if not isinstance(data, list):
        if OUT.exists():
            print(f"no UEX answer; kept {OUT.relative_to(ROOT)}", file=sys.stderr)
            return 0
        print("no UEX answer and no baked file: run with --fetch or --from", file=sys.stderr)
        return 1

    out = compact(data, fetched)
    if len(out["rows"]) < 100:
        print(f"only {len(out['rows'])} price rows: not a full list, kept the baked file", file=sys.stderr)
        return 1
    out["illegal"] = contraband(out["commodities"])
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{OUT.relative_to(ROOT)}: {len(out['commodities'])} commodities, {len(out['terminals'])} terminals, "
          f"{len(out['rows'])} rows, {OUT.stat().st_size // 1024} KB (UEX {fetched})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
