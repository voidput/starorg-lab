"""Game-version history of the missions and blueprints rows, for scripts/build_contracts.py: what CHANGED and what was
REMOVED between builds. When a record was ADDED is not decided here: that is the first-seen index of sc-gamedata-dumps
(build_contracts.py add_first_seen: row `fs` / `pt`, file `seen`), the one source of "added in" on the pages.

Versions here are the builds sc-gamedata has snapshots of ($SC_GAMEDATA/snapshots/<build>/game-*.json.gz), not every
patch. Builds are ordered by their numeric version tuple (4.10.201.48085 < 5.0.202.46035), never by snapshot date. The
table (`versions.builds`) is separate from the first-seen index's `seen.builds`; both hold build strings of the same
form, so the page compares them by version (data.ts vkey), never by index.

Per baked row (both files):
- vc: [[build index, codes], ...]: the builds where the record differs from the previous snapshot holding it, on a
  NORMALISED subset of fields every snapshot states the same way (so an extractor format change is not a game
  change; blueprint slot labels are left out). Codes (one letter each) are listed in CODES; the page spells them out.
  A field one side does not state is not compared, except the STRICT codes between two dumps of the same `_schema`
  (then "absent" is a real value: a title or time limit gained or lost).
Top level:
- versions: {"builds": [...], "first": {source: build index}, "has": {source: [build indices]}, "last": build index
  of the newest snapshot used, "live": build | null, "ptu": build | null, "from": "snapshots" | "carried",
  "unchecked": [build indices]}
  - first: the first build holding a snapshot of that source's dataset (the history starts there).
  - has: the builds holding a snapshot of that source's dataset (contracts are in fewer snapshots than broker entries
    and blueprints): between two of them nothing is known about that source. The page only claims a change / removal
    of a source between two builds of its own `has`.
  - unchecked (carried bakes only): builds whose changes were not looked for (baked without snapshots).
- removed: [[record id, name, first seen index, last seen index, gone-in index, source, back-in index?], ...]: records
  an earlier snapshot holds and a later one does not. With no back-in index the baked build lacks it too; with one, it
  is a GAP: missing from the snapshots of its source from gone-in up to (not including) back-in, then back. "first
  seen" here is the first snapshot holding it (these records are not rows: the first-seen index is not joined to them).

Only snapshots whose build is <= the build being baked are read: a PTU bake never sees a later LIVE build. The baked
data itself stands in for its own build (whether or not a snapshot of it exists).

Without a snapshots folder (CI bakes from a dumps repo that has none) the history is CARRIED OVER from the previously
baked public files (this channel's and the other channel's, builds <= the baked build only), by record id:
- vc / removed of an id in a previous file are kept (as build strings, re-indexed into the new table); every build of
  their tables is kept;
- an id a previous file had and the baked build lacks is added to removed (last seen = that file's build; first seen =
  the first table build at or after its first-seen build in that file's `seen`, else that file's build);
- no new changes (vc) are found: changes need the snapshots (the baked build is listed in `unchecked`).
A previous file's row `fs` is the first-seen index's, never read as a history index.
"""

from __future__ import annotations

import gzip
import json
import re
from pathlib import Path

# change codes per dataset (the page spells them out: src/contracts/data.ts CHANGE_NAMES)
CODES = {
    "blueprints": {"M": "materials", "A": "amounts", "Q": "minimum quality", "T": "craft time", "P": "crafted item",
                   "R": "reward pools"},
    "contracts": {"T": "title", "Y": "type", "W": "reward", "P": "reputation reward", "S": "standing needed",
                  "L": "legality", "N": "release state", "C": "time to complete", "G": "giver", "B": "blueprint rewards"},
    "missions": {"T": "title", "W": "reward", "L": "legality", "Y": "type"},
}
# codes where "not stated" vs "stated" is a change, between two dumps of the same `_schema` only
STRICT = {"T", "C", "Y", "L"}
DATASETS = {"blueprints": ("game-blueprints", "blueprints"), "missions": ("game-missions", "missions"),
            "contracts": ("game-contracts", "contracts")}


def vkey(build: str) -> tuple[int, ...]:
    return tuple(int(x) if x.isdigit() else 0 for x in re.split(r"[.\-]", build or "0"))


def _num(v, nd=2):
    if v is None:
        return None
    try:
        r = round(float(v), nd)
    except (TypeError, ValueError):
        return None
    return int(r) if r == int(r) else r


def _ws(s):
    return " ".join(s.split()) if isinstance(s, str) else s


# ---------------------------------------------------------------- normalisers: record -> {code: comparable value}

def _leaves(bp: dict) -> list[tuple]:
    """recipe leaves as (kind, material, amount, min quality), sorted. Slot labels are left out: they are display text
    whose spelling flips between extractor versions ("SIGNAL PROVESSOR" / "SIGNAL PROCESSOR", "STOCK:" / "STOCK",
    an upper-case label in older dumps, a mixed-case one plus a `slot` key in newer ones)."""
    out = []

    def walk(node: dict):
        k = node.get("kind")
        if k in ("resource", "item"):
            mat = node.get("resource") if k == "resource" else (node.get("item") or "").lower()
            amt = node.get("scu") if k == "resource" else node.get("quantity")
            out.append((k, mat or "", _num(amt, 4), _num(node.get("minQuality") or 0, 2)))
        elif k == "choice":
            for o in node.get("options") or []:
                walk(o)

    tiers = bp.get("tiers") or []
    for c in (tiers[0].get("costs") or []) if tiers else []:
        walk(c)
    return sorted(out, key=lambda x: tuple(str(v) for v in x))


def norm_blueprint(b: dict, ctx: frozenset = frozenset()) -> dict:
    """recipe leaves (material, amount, min quality), craft time, crafted item, the reward pools that award it (only
    when the dump states rewardedBy at all: there a blueprint without it is in no pool). Slot labels, quality
    modifiers, label keys, quantity multipliers and names are not compared (display text, or newer dumps only)."""
    leaves = _leaves(b)
    tiers = b.get("tiers") or []
    return {
        "R": tuple(sorted({e.get("pool") or "" for e in b.get("rewardedBy") or [] if isinstance(e, dict)}))
        if "rewardedBy" in ctx else None,
        "M": tuple(sorted((k, m) for k, m, _, _ in leaves)),
        "A": tuple((k, m, a) for k, m, a, _ in leaves),
        "Q": tuple((k, m, q) for k, m, _, q in leaves),
        "T": _num(tiers[0].get("craftTimeSeconds"), 1) if tiers else None,
        "P": (b.get("produces") or "").lower() or None,
    }


def _on_success(e: dict) -> bool:
    oc = e.get("outcomes")
    return oc is None or 0 in oc


def norm_contract(c: dict, ctx: frozenset = frozenset()) -> dict:
    res = c.get("results") or {}
    fx = res.get("fixedReward") if isinstance(res.get("fixedReward"), dict) else {}
    st = c.get("standing") or {}
    rules = [("own", st.get("faction"), st.get("scope"), st.get("minStanding"), st.get("maxStanding"), False)] \
        if st.get("faction") else []
    for r in (c.get("requires") or {}).get("reputation") or []:
        rules.append(("req", r.get("faction"), r.get("scope"), r.get("minStanding"), r.get("maxStanding"),
                      bool(r.get("exclude"))))
    return {
        "T": _ws(c.get("title")) or None,
        "Y": (c.get("missionType") or "").lower() or None,
        "W": (_num(fx.get("reward"), 0), _num(fx.get("max"), 0), fx.get("currencyType") or "UEC",
              bool(res.get("calculatedReward"))),
        "P": tuple(sorted((r.get("faction") or "", r.get("scope") or "", _num(r.get("amount"), 2) or 0)
                          for r in res.get("reputation") or [] if _on_success(r) and r.get("faction"))),
        "S": tuple(sorted(tuple(str(x) for x in r) for r in rules)),
        "L": bool(c.get("illegal")) if "illegal" in c else None,
        "N": bool(c.get("notForRelease") or c.get("workInProgress")),
        "C": _num(c.get("timeToComplete"), 2),
        "G": _ws(c.get("contractor")) or None,
        "B": tuple(sorted((p.get("pool") or "", _num(p.get("chance"), 4)) for p in res.get("blueprintPools") or []
                          if isinstance(p, dict))) if "blueprintPools" in ctx else None,
    }


def norm_broker(e: dict, ctx: frozenset = frozenset()) -> dict:
    return {
        "T": _ws(e.get("title")) or None,
        "W": (_num(e.get("reward"), 0), _num(e.get("rewardMax"), 0), e.get("currency") or "UEC"),
        "L": e.get("lawful"),
        "Y": (e.get("type") or "").lower() or None,
    }


NORM = {"blueprints": norm_blueprint, "contracts": norm_contract, "missions": norm_broker}


def dataset_ctx(records: list[dict]) -> frozenset:
    """the optional fields a dump states at all (on any record): where it does, a record without one has none"""
    out = set()
    for r in records:
        if "rewardedBy" in r:
            out.add("rewardedBy")
        if isinstance(r.get("results"), dict) and "blueprintPools" in r["results"]:
            out.add("blueprintPools")
    return frozenset(out)


def name_of(dataset: str, r: dict) -> str:
    """a removed record's name: as the files give it (no lookups: the strings of that build are gone)"""
    short = (r.get("recordName") or "").split(".")[-1]
    if dataset == "blueprints":
        return r.get("displayName") or short or r.get("name") or r.get("id")
    if dataset == "contracts":
        return r.get("title") or r.get("debugName") or r.get("id")
    t = r.get("title") or ""
    return (t if t and "~" not in t else "") or short or r.get("id")


def diff_codes(dataset: str, a: dict, b: dict, strict: bool = False) -> str:
    """codes of the fields that differ; a field one side does not state (None) is not compared, except a STRICT code
    when `strict` (both dumps of the same schema)"""
    codes = [k for k in a if a[k] != b.get(k) and (
        (a[k] is not None and b.get(k) is not None) or (strict and k in STRICT and k in CODES[dataset]))]
    if dataset == "blueprints" and "M" in codes:
        # other materials: amounts / qualities of the old ones are not comparable; keep only shared ones' changes
        sa = {x[:2]: x[2] for x in a["A"]}
        sb = {x[:2]: x[2] for x in b["A"]}
        qa = {x[:2]: x[2] for x in a["Q"]}
        qb = {x[:2]: x[2] for x in b["Q"]}
        shared = sa.keys() & sb.keys()
        codes = [c for c in codes if c not in ("A", "Q")]
        if any(sa[k] != sb[k] for k in shared):
            codes.append("A")
        if any(qa[k] != qb[k] for k in shared):
            codes.append("Q")
    order = list(CODES[dataset])
    return "".join(sorted(codes, key=order.index))


# ---------------------------------------------------------------- snapshots

def snapshot_builds(snapdir: Path, upto: str) -> list[tuple[str, Path]]:
    """(build, folder) of every snapshot whose build <= `upto`, oldest first"""
    if not snapdir.is_dir():
        return []
    out = []
    for p in snapdir.iterdir():
        meta = p / "_snapshot.json"
        if not meta.is_file():
            continue
        try:
            b = json.loads(meta.read_text()).get("build") or p.name
        except (json.JSONDecodeError, OSError):
            b = p.name
        if vkey(b) <= vkey(upto):
            out.append((b, p))
    return sorted(out, key=lambda x: vkey(x[0]))


def _load_gz(p: Path) -> dict:
    with gzip.open(p, "rt", encoding="utf-8") as f:
        return json.load(f)


class Track:
    """one dataset across builds: first seen, change list, last seen, records"""

    def __init__(self, name: str):
        self.name = name
        self.builds: list[str] = []  # builds holding the dataset, oldest first
        self.first: dict[str, str] = {}
        self.last: dict[str, str] = {}
        self.changes: dict[str, list[tuple[str, str]]] = {}
        self.norm: dict[str, dict] = {}
        self.names: dict[str, str] = {}
        self.present: set[str] = set()
        self.schema: str | None = None
        self.gone_at: dict[str, str] = {}  # id -> first build without it (while it is missing)
        self.gaps: dict[str, list[tuple[str, str, str]]] = {}  # id -> [(last seen, gone in, back in)]

    def add(self, build: str, records: list[dict], schema: str | None = None) -> None:
        strict = schema is not None and schema == self.schema
        self.builds.append(build)
        self.schema = schema
        norm = NORM[self.name]
        ctx = dataset_ctx(records)
        now: set[str] = set()
        for r in records:
            rid = (r.get("id") or "").lower()
            if not rid or rid in now:
                continue
            now.add(rid)
            n = norm(r, ctx)
            self.first.setdefault(rid, build)
            prev = self.norm.get(rid)
            if prev is not None:
                codes = diff_codes(self.name, prev, n, strict)
                if codes:
                    self.changes.setdefault(rid, []).append((build, codes))
            if rid in self.gone_at:
                self.gaps.setdefault(rid, []).append((self.last[rid], self.gone_at.pop(rid), build))
            self.norm[rid] = n
            self.last[rid] = build
            self.names[rid] = name_of(self.name, r)
        for rid in self.present - now:
            self.gone_at[rid] = build
        self.present = now


def track(snaps: list[tuple[str, Path]], baked: str, data_docs: dict[str, dict]) -> dict[str, Track]:
    """per dataset: a Track over every snapshot < baked build, then the baked data itself"""
    out = {k: Track(k) for k in DATASETS}
    for ds, (fname, key) in DATASETS.items():
        for b, p in snaps:
            if vkey(b) >= vkey(baked):
                continue
            f = p / f"{fname}.json.gz"
            if f.is_file():
                d = _load_gz(f)
                out[ds].add(b, d.get(key) or [], d.get("_schema"))
        out[ds].add(baked, data_docs[ds].get(key) or [], data_docs[ds].get("_schema"))
    return out


# ---------------------------------------------------------------- attach to the baked docs

class BuildTable:
    def __init__(self, builds):
        self.items = sorted(set(builds), key=vkey)
        self.ix = {b: i for i, b in enumerate(self.items)}

    def __call__(self, b: str) -> int:
        return self.ix[b]


def _merge_changes(*lists) -> list[tuple[str, str]]:
    by: dict[str, str] = {}
    for lst in lists:
        for b, c in lst or []:
            by[b] = "".join(dict.fromkeys(by.get(b, "") + c))
    return sorted(by.items(), key=lambda x: vkey(x[0]))


def from_snapshots(mdoc: dict, bdoc: dict, links: dict[str, str], tracks: dict[str, Track], baked: str,
                   live: str | None, ptu: str | None) -> None:
    """write vc / removed / versions into both baked docs. links: legacy row id -> its broker entry id."""
    bt, ct, mt = tracks["blueprints"], tracks["contracts"], tracks["missions"]

    # ---- missions file. A legacy row's record is a contract: it is known in full only where contracts are
    tab = BuildTable(ct.builds + mt.builds)
    first = {"c": ct.builds[0], "l": mt.builds[0], "b": mt.builds[0]}
    has = {"c": ct.builds, "l": ct.builds, "b": mt.builds}
    for o in mdoc["rows"]:
        rid = o["id"]
        if o["s"] == "b":
            ch = mt.changes.get(rid)
        else:
            ch = ct.changes.get(rid)
            entry = links.get(rid)
            if o["s"] == "l" and entry and entry in mt.first:
                # a legacy contract needs its broker entry: its title, payout and legality are the entry's
                ch = _merge_changes(ch, mt.changes.get(entry))
        _put(o, tab, ch)
    removed = _removed(ct, tab, "c") + _removed(mt, tab, "b")
    mdoc["versions"] = _versions(tab, first, baked, live, ptu, "snapshots", has)
    mdoc["removed"] = sorted(removed, key=_rkey)

    # ---- blueprints file
    tab = BuildTable(bt.builds)
    for o in bdoc["rows"]:
        _put(o, tab, bt.changes.get(o["id"]))
    bdoc["versions"] = _versions(tab, {"bp": bt.builds[0]}, baked, live, ptu, "snapshots", {"bp": bt.builds})
    bdoc["removed"] = sorted(_removed(bt, tab, "bp"), key=_rkey)


def _rkey(x: list) -> tuple:
    return (x[4], str(x[1]).lower(), x[0])


def _removed(t: Track, tab: BuildTable, src: str) -> list[list]:
    """gone for good (the baked build lacks it) and gaps (missing from some middle snapshots, then back)"""
    out = [[rid, t.names[rid], tab(t.first[rid]), tab(t.last[rid]), tab(_after(t.builds, t.last[rid])), src]
           for rid in t.last if rid not in t.present]
    for rid, gs in t.gaps.items():
        out += [[rid, t.names[rid], tab(t.first[rid]), tab(last), tab(gone), src, tab(back)] for last, gone, back in gs]
    return out


def _after(builds: list[str], b: str) -> str:
    return builds[builds.index(b) + 1]


def _put(o: dict, tab: BuildTable, ch) -> None:
    """a row's changes (`vc`); its `fs` is the first-seen index's (build_contracts.py add_first_seen), never set here"""
    o.pop("vc", None)
    if ch:
        o["vc"] = [[tab(b), c] for b, c in ch]


def _versions(tab: BuildTable, first: dict[str, str], baked: str, live, ptu, src: str,
              has: dict[str, list[str]] | None = None, unchecked: set[str] | None = None) -> dict:
    out = {"builds": tab.items, "first": {k: tab(v) for k, v in first.items()}, "last": tab(baked),
           "live": live, "ptu": ptu, "from": src}
    if has is not None:
        out["has"] = {k: sorted({tab(b) for b in bs}) for k, bs in has.items()}
    if unchecked:
        out["unchecked"] = sorted(tab(b) for b in unchecked)
    return out


# ---------------------------------------------------------------- carry-over (no snapshots)

def _src(o: dict, keys: tuple[str, ...]) -> str:
    """the versions.first key of a row: its source letter (missions file), else the file's one key ("bp")"""
    return o["s"] if o.get("s") in keys else keys[0]


def _prev_history(doc: dict, keys: tuple[str, ...]) -> tuple[dict, list, dict] | None:
    """(id -> [(build, codes)], removed as build strings, first) of a previously baked file. Removed entries: [id, name,
    first, last, gone, source, back-in or None] (an old entry without a source: the file's first). Row `fs` is the
    first-seen index's (into `seen`): not read here."""
    v = doc.get("versions") if isinstance(doc, dict) else None
    if not isinstance(v, dict) or not isinstance(v.get("builds"), list):
        return None
    bs = v["builds"]

    def b(i):
        return bs[i] if isinstance(i, int) and 0 <= i < len(bs) else None

    first = {k: b(i) for k, i in (v.get("first") or {}).items() if b(i)}
    vc = {}
    for o in doc.get("rows") or []:
        if o.get("vc"):
            vc[o["id"]] = [(b(i), c) for i, c in o["vc"] if b(i)]
    rem = [[r[0], r[1], b(r[2]), b(r[3]), b(r[4]), r[5] if len(r) > 5 and r[5] in keys else keys[0],
            b(r[6]) if len(r) > 6 else None] for r in doc.get("removed") or [] if len(r) >= 5]
    return vc, rem, first


def _seen_build(doc: dict, o: dict) -> str | None:
    """the build a row of a previously baked file was first seen in, by that file's first-seen index (`seen`)"""
    s = doc.get("seen") if isinstance(doc.get("seen"), dict) else None
    i = o.get("fs")
    bs = s.get("builds") if s else None
    if not isinstance(bs, list) or not isinstance(i, int) or not 0 <= i < len(bs):
        return None
    e = bs[i]
    return e[0] if isinstance(e, list) and e and isinstance(e[0], str) else None


def _prev_table(doc: dict, keys: tuple[str, ...], baked: str) -> tuple[list[str], dict[str, set[str]], set[str]]:
    """(builds <= baked, source -> builds holding it, unchecked builds) of a previously baked file. No `has` (an older
    file): every build from the source's first one; a file without versions: its own build"""
    v = doc.get("versions") if isinstance(doc.get("versions"), dict) else None
    if v is None or not isinstance(v.get("builds"), list):
        own = [doc["build"]] if vkey(doc["build"]) <= vkey(baked) else []
        return own, {k: set(own) for k in keys}, set()
    bs = [x for x in v["builds"] if isinstance(x, str)]

    def b(i):
        return bs[i] if isinstance(i, int) and 0 <= i < len(bs) else None

    ok = [x for x in bs if vkey(x) <= vkey(baked)]
    has: dict[str, set[str]] = {}
    for k in keys:
        if isinstance(v.get("has"), dict) and isinstance(v["has"].get(k), list):
            has[k] = {b(i) for i in v["has"][k] if b(i)}
        else:
            f = b((v.get("first") or {}).get(k))
            has[k] = {x for x in bs if f and vkey(x) >= vkey(f)}
        has[k] = {x for x in has[k] if vkey(x) <= vkey(baked)}
    unchecked = {b(i) for i in v.get("unchecked") or [] if b(i) and vkey(b(i)) <= vkey(baked)}
    return ok, has, unchecked


def carry_over(doc: dict, prevs: list[dict], baked: str, live, ptu, first_keys: tuple[str, ...]) -> None:
    """history for a doc baked without snapshots, from previously baked files (see the module doc)"""
    usable = [p for p in prevs if isinstance(p, dict) and isinstance(p.get("build"), str)
              and vkey(p["build"]) <= vkey(baked)]
    table: set[str] = {baked}
    has: dict[str, set[str]] = {k: {baked} for k in first_keys}
    unchecked: set[str] = set()
    known: set[str] = set()  # builds some previous file has a table entry for
    for p in usable:
        pb, ph, pu = _prev_table(p, first_keys, baked)
        table |= set(pb)
        known |= set(pb)
        for k in first_keys:
            has[k] |= ph[k]
        unchecked |= pu
    if baked not in known:  # a new build: its changes are not looked for
        unchecked.add(baked)
    vc: dict[str, list] = {}
    removed: dict[tuple, list] = {}
    first: dict[str, str] = {}
    # id -> (name, newest previous file's build holding it, source); the oldest previous file's build holding it; the
    # first-seen index's build for it (the oldest any previous file states)
    last_ids: dict[str, tuple[str, str, str]] = {}
    oldest: dict[str, str] = {}
    seen_at: dict[str, str] = {}
    for p in usable:
        h = _prev_history(p, first_keys)
        if h:
            pvc, prem, pfirst = h
            for k, lst in pvc.items():
                vc[k] = _merge_changes(vc.get(k), lst)
            for r in prem:
                key = (r[0], r[6])
                if key not in removed or vkey(r[4] or "0") > vkey(removed[key][4] or "0"):
                    removed[key] = r
            for k, b in pfirst.items():
                if k not in first or vkey(b) < vkey(first[k]):
                    first[k] = b
        for o in p.get("rows") or []:
            rid = o["id"]
            name = o.get("n") or (p["titles"][o["t"]] if "t" in o and "titles" in p else None) or o.get("k") or rid
            if rid not in last_ids or vkey(p["build"]) > vkey(last_ids[rid][1]):
                last_ids[rid] = (name, p["build"], "c" if o.get("s") == "l" else _src(o, first_keys))
            if rid not in oldest or vkey(p["build"]) < vkey(oldest[rid]):
                oldest[rid] = p["build"]
            sb = _seen_build(p, o)
            if sb and (rid not in seen_at or vkey(sb) < vkey(seen_at[rid])):
                seen_at[rid] = sb
    builds = table | {b for lst in vc.values() for b, _ in lst} | set(first.values()) \
        | {x for r in removed.values() for x in r[2:5] + r[6:] if x}
    for k in first_keys:  # a previous file without versions: the history starts at the oldest build known
        if k not in first:
            first[k] = min(builds, key=vkey)
    builds |= set(first.values())

    def first_of(rid: str, last: str) -> str:
        """a newly gone record's first build in the table: the first table build at or after its first-seen build,
        else the oldest previous file holding it (it was there; earlier is not known)"""
        sb = seen_at.get(rid)
        if sb:
            at = [x for x in builds if vkey(sb) <= vkey(x) <= vkey(last)]
            if at:
                return min(at, key=vkey)
        return oldest.get(rid) or last

    now = {o["id"] for o in doc["rows"]}
    for k, (name, b, src) in last_ids.items():
        if k not in now and (k, None) not in removed and b != baked:
            removed[(k, None)] = [k, name, first_of(k, b), b, baked, src, None]
    for k in list(removed):
        if k[1] is None and k[0] in now:  # back again: a gap from its gone-in build up to this one
            r = removed.pop(k)
            removed[(k[0], baked)] = r[:6] + [baked]
    builds |= {x for r in removed.values() for x in r[2:5] + r[6:] if x}
    tab = BuildTable(builds)
    for o in doc["rows"]:
        _put(o, tab, vc.get(o["id"]))
    doc["versions"] = _versions(tab, first, baked, live, ptu, "carried", has, unchecked)
    doc["removed"] = sorted(([r[0], r[1], tab(r[2] or r[3]), tab(r[3]), tab(r[4]), r[5]] + ([tab(r[6])] if r[6] else [])
                             for r in removed.values()), key=_rkey)


def channel_builds(gamedata: Path, channels: dict) -> dict[str, str | None]:
    """{"live": build, "ptu": build} from data/ and data-ptu/ game-contracts.json `_build` (None when absent)"""
    out = {}
    for ch, (d, _, _) in channels.items():
        p = gamedata / d / "game-contracts.json"
        b = None
        if p.is_file():
            with p.open(encoding="utf-8") as f:
                m = re.search(r'"_build"\s*:\s*"([^"]+)"', f.read(4096))
                b = m.group(1) if m else None
        out[ch] = b
    return out
