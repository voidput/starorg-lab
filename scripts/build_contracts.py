"""Bake public/missions*.json and public/blueprints*.json: the contract database (missions.html) and the blueprint
finder (blueprints.html). One baker for both pages so their ids and pool indices agree.

Sources: parsed sc-gamedata datasets only (no raw records), so CI can bake from a published dump.
- data/game-contracts.json: every contract (ContractGenerator system): giver, type, lawful flag, standing window,
  prerequisites (localities, locations, crime stat, reputation, completion tags), results (fixed / calculated
  reward, reputation, items, blueprint pools, completion tags, scenario progress), subcontracts, availability.
- data/game-missions.json: MissionBrokerEntry records: the legacy contracts' text, giver, payout, reputation and
  places (joined 1:1 through missionBrokerEntry), and the entries no contract points at (source "b").
- data/game-blueprints.json: blueprints (recipe, craft time) and reward pools. Its missions[] / rewardedBy[] are
  not read: contracts join pools through results.blueprintPools[].pool.
- data/game-reputation.json: standing records -> display name and minimum reputation.
- data/game-strings-english.json: loc keys (title, description) -> English text.
- data/game-item-tags.json, data/game-ships.json: item and vehicle names, item type / size / grade / maker.
- data/game-commodities.json: resource display names.
- data/game-starmap.json: system of a place.
- data/game-item-obtain.json (optional): other sources of a crafted item (loot, worn, Wikelo, contract award).
- data/game-manufacturers.json (optional): maker names for codes no item names.
- data/game-mission-spawns.json (optional): the ship groups a contract spawns and whether an ace pilot flies in one
  (see spawn_groups and docs/missions-and-blueprints.md, "Ace pilots"). Absent: rows carry no `sw`, the file no `spawns`.

- $FIRST_SEEN, else $SC_GAMEDATA/first-seen.json (optional): sc-gamedata-dumps' first-seen index (main branch,
  repo root): the build each contract / blueprint was first seen in -> row `fs`, `pt` and the file's `seen`.

Data dir: $SC_GAMEDATA (default <repo>/../sc-gamedata) / data (LIVE) or data-ptu (PTU).

Game versions, two sources:
- ADDED IN: the first-seen index above (row `fs` / `pt`, file `seen`). Nothing else says when a record was added.
- CHANGES and REMOVED (scripts/version_history.py): rows get `vc` (builds where it changed, as change codes; indices
  into the file's `versions.builds`), both files get `versions` (the snapshot build table, separate from `seen`) and
  `removed`. Read from $SC_GAMEDATA/snapshots/<build>/ (builds <= the baked one only: a PTU bake never reads a later
  LIVE build). Each kind of record has its own snapshot list (`versions.has`: contracts are in fewer builds than broker
  entries). NO SNAPSHOTS FOLDER (CI): `vc` and `removed` are carried over from the previously baked public files by
  record id (every build of their tables kept); an id they had and the build lacks goes to `removed`, and no new
  changes are found (the build is listed in `versions.unchecked`). See version_history.py for the exact rule.

Usage:
  uv run python scripts/build_contracts.py                  # LIVE -> public/missions.json + public/blueprints.json
  uv run python scripts/build_contracts.py --channel ptu    # PTU  -> public/missions-ptu.json + public/blueprints-ptu.json
Each run also refreshes public/missions-channels.json and public/blueprints-channels.json.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

import version_history as vh

ROOT = Path(__file__).resolve().parent.parent
GAMEDATA = Path(os.environ.get("SC_GAMEDATA") or ROOT.parent / "sc-gamedata")
CHANNELS = {
    "live": ("data", "LIVE", ""),
    "ptu": ("data-ptu", "PTU", "-ptu"),
}
PAGES = ("missions", "blueprints")
REQUIRED = ("game-contracts", "game-missions", "game-blueprints", "game-reputation", "game-strings-english",
            "game-item-tags", "game-commodities", "game-starmap", "game-ships")
OPTIONAL = ("game-item-obtain", "game-manufacturers", "game-mission-spawns")
MAX_BYTES = 4 * 1024 * 1024
SYSTEM_BIT = {"Stanton": 1, "Pyro": 2, "Nyx": 4}

# any run-time token ~name(Arg|Part) (also the files' "~~mission(" typo) -> [arg words]
TOKEN = re.compile(r"~+(\w*)\(([^)|]*)(?:\|[^)]*)?\)")
RAW_TOKEN = re.compile(r"~\w*[(\[]")
TAG = re.compile(r"</?[A-Za-z][\w-]*>|<-=MISSING=->")
LONE = re.compile(r"\[[^\]]*\]")
DEV_FILLER = re.compile(r"<\s*=.*=\s*>")  # "<= PLACEHOLDER =>", "< = TEST DESC = >": no text in the files
CATEGORY_SIZE = re.compile(r"S(\d+)$")
TYPE_LABELS = {
    "WeaponPersonal": "Weapon", "WeaponAttachment": "Attachment", "WeaponGun": "Gun", "WeaponMining": "Mining laser",
    "Char_Armor_Torso": "Torso", "Char_Armor_Arms": "Arms", "Char_Armor_Legs": "Legs", "Char_Armor_Helmet": "Helmet",
    "Char_Armor_Backpack": "Backpack", "Char_Armor_Undersuit": "Undersuit", "PowerPlant": "Power plant",
    "QuantumDrive": "Quantum drive", "TractorBeam": "Tractor beam", "SalvageModifier": "Salvage module",
    "SalvageHead": "Salvage head", "MiningModifier": "Mining module", "DockingCollar": "Fuel nozzle",
}
ARMOR_CLASSES = {"Light", "Medium", "Heavy"}
DIFFICULTY = ("mechanicalSkill", "mentalLoad", "riskOfLoss", "gameKnowledge")


def spawn_groups(doc: dict | None) -> dict[str, list[list]]:
    """game-mission-spawns.json -> contract id (lower case) -> [[role, wave, pilot skill | -1, ace 0 / 1], ...] in file
    order. The file: {"_build": ..., "contracts": {"<contract id>": [{"role": "Hostile", "wave": 2, "skill": 50,
    "ace": true, ...}]}}; other keys (ships, crewManifest, aceNpc) are not read. An ace is an NPC wearing the Ace
    Interceptor Helmet with the Ace Interceptor flight suit or a Sol-III piece; the extractor decides, this only reads
    its flag. A group without a role or with a non-whole wave is dropped."""
    out: dict[str, list[list]] = {}
    contracts = (doc or {}).get("contracts")
    if not isinstance(contracts, dict):
        return out
    for cid, groups in contracts.items():
        rows = []
        for g in groups if isinstance(groups, list) else []:
            if not isinstance(g, dict) or not isinstance(g.get("role"), str) or not g["role"].strip():
                continue
            wave = g.get("wave", 0)
            if isinstance(wave, bool) or not isinstance(wave, int) or wave < 0:
                continue
            skill = g.get("skill")
            skill = int(skill) if isinstance(skill, (int, float)) and not isinstance(skill, bool) and 0 <= skill <= 100 else -1
            rows.append([g["role"].strip(), wave, skill, 1 if g.get("ace") is True else 0])
        if rows:
            out[str(cid).lower()] = rows
    return out


def load(p: Path):
    return json.loads(p.read_text())


def short(record: str | None) -> str:
    return (record or "").split(".")[-1]


def words_of(name: str) -> str:
    """TargetName -> 'target name'."""
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", name.replace("_", " ")).lower().strip()


def clean(text: str | None) -> str | None:
    """Game text -> page text: ~mission(Name|Part) -> [name], markup dropped, literal \\n -> newline. None when empty
    or nothing but one run-time placeholder (the game fills that in)."""
    if not text:
        return None
    s = text.replace("\\n", "\n")
    s = TOKEN.sub(lambda m: f"[{words_of(m.group(2) or m.group(1))}]", s)
    s = TAG.sub("", s)
    s = "\n".join(" ".join(line.split()) for line in s.split("\n"))
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    if not s or LONE.fullmatch(s) or DEV_FILLER.fullmatch(s):
        return None
    return s


def readable(name: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"(?<=[a-z])(?=[A-Z])", " ", name.replace("_", " "))).strip()


def kind_of(category: str | None, item: dict | None) -> str:
    c = category or ""
    if c == "FPSArmours":
        return "armor"
    if c == "FPSWeapons":
        magazine = item and item.get("type") == "WeaponAttachment" and item.get("subType") == "Magazine"
        return "fps-ammo" if magazine else "fps-weapon"
    if c.startswith("VehicleWeapons"):
        return "ship-weapon"
    if c.startswith("VehicleComponent"):
        return "ship-component"
    return "mission-item" if c == "MissionItem" else "other"


def type_label(item: dict | None) -> str | None:
    t = (item or {}).get("type")
    if not t:
        return None
    return TYPE_LABELS.get(t) or re.sub(r"(?<=[a-z])(?=[A-Z])", " ", t.replace("_", " ")).capitalize()


def type_key(raw: str | None) -> str | None:
    if not raw:
        return None
    return raw.lower().removeprefix("missiontype.")


def type_name(key: str) -> str:
    s = key.replace("_", " ")
    return s[:1].upper() + s[1:]


def num(v, nd=2):
    if v is None:
        return None
    r = round(float(v), nd)
    return int(r) if r == int(r) else r


def on_success(entry: dict) -> bool:
    """A result entry with no `outcomes` is given on the first slot (read as success); with `outcomes`, only if
    slot 0 is among them."""
    oc = entry.get("outcomes")
    return oc is None or 0 in oc


class Table:
    """String / tuple table: value -> index, in first-seen order."""

    def __init__(self):
        self.items: list = []
        self.ix: dict = {}

    def add(self, key, value=None) -> int:
        if key not in self.ix:
            self.ix[key] = len(self.items)
            self.items.append(key if value is None else value)
        return self.ix[key]


class Strings:
    def __init__(self, doc: dict):
        self.s = {k.lower(): v for k, v in (doc.get("strings") or {}).items()}

    def __call__(self, key: str | None) -> str | None:
        if not key:
            return None
        k = key.lower().lstrip("@")
        for c in (k, k + ",p", k[:-2] if k.endswith(",p") else None):
            if c and self.s.get(c):
                return self.s[c]
        return None


class Places:
    """Places (localities and StarMapObject records) -> [name, system mask]."""

    def __init__(self, sm: dict, cdoc: dict, mdoc: dict):
        self.loc = {x["recordName"]: x for x in sm.get("locations") or []}
        self.mplaces = mdoc.get("places") or {}
        self.members: dict[str, list[str]] = {}
        for src in (cdoc.get("localities") or {}, mdoc.get("localities") or {}):
            for k, v in src.items():
                self.members.setdefault(k, [])
                self.members[k] += [r for r in v if r not in self.members[k]]
        self.table = Table()

    def sys_of_record(self, rec: str) -> int:
        x = self.loc.get(rec) or {}
        s = x.get("system") or (self.mplaces.get(rec) or {}).get("system")
        if s in SYSTEM_BIT:
            return SYSTEM_BIT[s]
        sh = short(rec)
        return next((b for n, b in SYSTEM_BIT.items() if sh.startswith(n)), 0)

    def sys_of_locality(self, name: str) -> int:
        mask = 0
        for r in self.members.get(name, []):
            mask |= self.sys_of_record(r)
        if not mask:  # no members listed: the name itself (Stanton1, PyroAndNyx)
            mask = sum(b for n, b in SYSTEM_BIT.items() if n in name)
        return mask

    def locality(self, name: str) -> tuple[int, int]:
        m = self.sys_of_locality(name)
        return self.table.add(("l", name), [name, m]), m

    def record(self, rec: str) -> tuple[int, int]:
        x = self.loc.get(rec) or {}
        name = x.get("displayName") or (self.mplaces.get(rec) or {}).get("name") or x.get("name") or readable(short(rec))
        m = self.sys_of_record(rec)
        return self.table.add(("r", rec), [name, m]), m


def recipe(bp: dict) -> tuple[list[tuple[str, dict, list]], int | None, bool]:
    """(slot label, leaf, the slot's quality modifiers) per recipe leaf, `pick` when fewer slots than offered are
    needed, irregular flag. The modifiers are those of the nearest choice above the leaf that states any: what the
    quality of the material put in that slot does to the crafted item."""
    tiers = bp.get("tiers") or []
    costs = tiers[0].get("costs") or [] if tiers else []
    root = costs[0] if len(costs) == 1 else None
    regular = (len(tiers) == 1 and root is not None and root.get("kind") == "choice"
               and all(o.get("kind") == "choice" and o.get("count") == 1 and len(o.get("options") or []) == 1
                       and o["options"][0].get("kind") in ("resource", "item") for o in root.get("options") or []))
    out: list[tuple[str, dict, list]] = []

    def walk(node: dict, slot: str, mods: list):
        k = node.get("kind")
        if k in ("resource", "item"):
            out.append((slot, node, mods))
        elif k == "choice":
            for o in node.get("options") or []:
                walk(o, o.get("label") or slot if o.get("kind") == "choice" else slot, o.get("modifiers") or mods if o.get("kind") == "choice" else mods)

    for c in costs:
        walk(c, c.get("label") or "", c.get("modifiers") or [])
    pick = None
    if root is not None and root.get("kind") == "choice":
        n = len(root.get("options") or [])
        if root.get("count") and root["count"] < n:
            pick = root["count"]
    return out, pick, not regular


def walk_strings(o, path="$"):
    if isinstance(o, str):
        yield path, o
    elif isinstance(o, list):
        for i, v in enumerate(o):
            yield from walk_strings(v, f"{path}[{i}]")
    elif isinstance(o, dict):
        for k, v in o.items():
            yield from walk_strings(v, f"{path}.{k}")


def check_strings(doc: dict, name: str, skip: tuple[str, ...] = ()) -> None:
    bad = []
    for p, s in walk_strings(doc):
        if any(p.startswith(x) for x in skip):
            continue
        if RAW_TOKEN.search(s) or "<EM" in s or s.startswith("@"):
            bad.append((p, s[:80]))
    if bad:
        raise SystemExit(f"{name}: {len(bad)} raw loc strings, e.g. {bad[:3]}")


def first_seen_index() -> dict | None:
    """The first-seen index of sc-gamedata-dumps ($FIRST_SEEN, else $SC_GAMEDATA/first-seen.json); None when absent."""
    path = Path(os.environ.get("FIRST_SEEN") or GAMEDATA / "first-seen.json")
    if not path.exists():
        print(f"note: no {path}: rows carry no first-seen build", file=sys.stderr)
        return None
    doc = load(path)
    if doc.get("_schema") != "first-seen@1":
        raise SystemExit(f"{path}: schema {doc.get('_schema')!r}, expected first-seen@1")
    return doc


def add_first_seen(doc: dict, rows: list[dict], index: dict, kind: str, build: str | None) -> None:
    """Row `fs` = the build a record was first seen in (index into doc["seen"]["builds"]), `pt` = 1 while no LIVE
    build has had it. Builds newer than the baked one are not used: a row first seen later has no `fs`.
    The baseline is the oldest build the index has for this kind: "first seen" there means "at or before"."""
    k = (index.get("kinds") or {}).get(kind)
    all_builds = index.get("builds") or []
    if not k or not all_builds:
        return
    own = [b["build"] for b in all_builds]
    last = own.index(build) if build in own else len(own) - 1
    kind_builds = [i for i in k.get("builds") or [] if i <= last]
    if not kind_builds:
        return
    base = k.get("baseline", kind_builds[0])
    entries = k.get("entries") or {}
    seen: dict[int, tuple[int, bool]] = {}
    for n, r in enumerate(rows):
        e = entries.get(r["id"])
        if e and e[0] <= last:
            seen[n] = (e[0], e[1] is None or e[1] > last)
    used = sorted({base, *(i for i, _ in seen.values())})  # version order, the baseline first
    for n, (i, ptu_only) in seen.items():
        rows[n]["fs"] = used.index(i)
        if ptu_only:
            rows[n]["pt"] = 1
    # the oldest published tag reads version "1.0": the version to show for "at or before" is the first real one
    versions = [all_builds[i].get("version") for i in kind_builds if all_builds[i].get("version") not in (None, "", "1.0")]
    doc["seen"] = {"builds": [[all_builds[i]["build"], all_builds[i].get("version") or "", all_builds[i].get("channel") or ""] for i in used],
                   "base": used.index(base), "baseV": versions[0] if versions else ""}


def write_index(page: str, channel: str, build: str | None) -> None:
    path = ROOT / "public" / f"{page}-channels.json"
    try:
        rows = {r["id"]: r for r in load(path)}
    except (FileNotFoundError, json.JSONDecodeError, TypeError, KeyError):
        rows = {}
    _, label, suffix = CHANNELS[channel]
    rows[channel] = {"id": channel, "label": label, "file": f"{page}{suffix}.json", "build": build}
    path.write_text(json.dumps([rows[c] for c in CHANNELS if c in rows], indent=1) + "\n")


def bake(data: Path, channel: str, history=None) -> tuple[dict, dict]:
    """history(mission_doc, blueprint_doc, docs, links) is called last, before the string checks (links: legacy row
    id -> its broker entry id)"""
    docs = {n: load(data / f"{n}.json") for n in REQUIRED}
    for n in OPTIONAL:
        if (data / f"{n}.json").exists():
            docs[n] = load(data / f"{n}.json")
    build = docs["game-contracts"].get("_build")
    for n, d in docs.items():
        if d.get("_build") != build:
            raise SystemExit(f"build mismatch: game-contracts {build} vs {n} {d.get('_build')}")
    extracted = docs["game-contracts"].get("_extracted")
    cdoc, mdoc, bdoc = docs["game-contracts"], docs["game-missions"], docs["game-blueprints"]
    loc = Strings(docs["game-strings-english"])
    redacted = docs["game-strings-english"].get("_redacted")
    places = Places(docs["game-starmap"], cdoc, mdoc)
    standings_src = {s["recordName"]: s for s in docs["game-reputation"].get("standings") or []}
    item_tags = {i["className"].lower(): i for i in docs["game-item-tags"].get("items") or [] if i.get("className")}
    vehicles = {short(v.get("recordName")).lower(): v for v in docs["game-ships"].get("vehicles") or []}
    resources = {r["name"]: r for r in docs["game-commodities"].get("resources") or []}
    spawns = spawn_groups(docs.get("game-mission-spawns")) if "game-mission-spawns" in docs else None
    obtain = (docs.get("game-item-obtain") or {}).get("items")
    obtain = {k.lower(): v for k, v in obtain.items()} if isinstance(obtain, dict) else None

    def item_name(cls: str) -> str | None:
        it = item_tags.get(cls.lower())
        if it and it.get("name") and not it.get("nameStatus"):
            return clean(it["name"])
        v = vehicles.get(cls.lower())
        return clean(v.get("displayName") or v.get("name")) if v else None

    def bp_name(b: dict) -> tuple[str, bool]:
        """(name, the blueprint states one). No display name (4 LIVE): the crafted item's name, else the record."""
        dn = clean(b.get("displayName"))
        if dn:
            return dn, True
        cls = b.get("produces")
        return (item_name(cls) if cls else None) or short(b["recordName"]), False

    # ---- blueprints and pools (both files share the pool order: sorted by name)
    bps = bdoc.get("blueprints") or []
    bp_by_short = {short(b["recordName"]).lower(): b for b in bps}
    pool_src = {p["name"].lower(): p for p in bdoc.get("rewardPools") or []}

    # ---- broker entries
    entries = {short(m["recordName"]): m for m in mdoc.get("missions") or []}
    req_sets = mdoc.get("requiresSets") or []
    rep_sets = mdoc.get("repRewardsSets") or []
    mfactions = mdoc.get("factions") or {}
    mgivers = mdoc.get("givers") or {}

    titles, descs, givers_t, types, gens, scopes, standings, items = (Table() for _ in range(8))
    factions_seen: dict[str, None] = {}
    giver_counts: Counter = Counter()
    pools_used: dict[str, None] = {}

    def standing(rec: str | None) -> int:
        if not rec:
            return -1
        s = standings_src.get(rec)
        return standings.add(rec, [s.get("displayName") if s else None, s.get("minReputation") if s else None, short(rec)])

    def faction(rec: str) -> str:
        factions_seen.setdefault(rec, None)
        return rec

    raw_rows: list[dict] = []  # rows with string payloads, indexed later

    def broker_part(row: dict, e: dict) -> None:
        """Fields a broker entry gives (legacy rows and source b)."""
        if not row.get("_title"):
            row["_title"] = clean(e.get("title")) or clean(loc(e.get("titleKey")))
        if not row.get("_desc"):
            row["_desc"] = clean(e.get("description")) or clean(loc(e.get("descriptionKey")))
        if not row.get("_giver"):
            row["_giver"] = (clean(e.get("giver")) or clean(loc(e.get("giverKey")))
                             or clean((mgivers.get(e.get("giverRecord") or "") or {}).get("name")))
        if e.get("type") and not row.get("_type"):
            row["_type"] = type_key(e["type"])
        if "lawful" in e:
            row["il"] = 0 if e["lawful"] else 1
        if e.get("notForRelease"):
            row["nr"] = 1
        if e.get("reward"):
            row["rw"] = num(e["reward"], 0)
        if e.get("rewardMax"):
            row["rwm"] = num(e["rewardMax"], 0)
        if e.get("currency") and e["currency"] != "UEC" and (e.get("reward") or e.get("rewardMax")):
            row["cur"] = e["currency"]
        if e.get("buyIn"):
            row["buy"] = num(e["buyIn"], 0)
        if e.get("difficulty") is not None:
            row["dl"] = e["difficulty"]
        wl = e.get("wantedLevel")
        if isinstance(wl, dict) and (wl.get("min") is not None or wl.get("max") is not None):
            row["cs"] = [wl.get("min"), wl.get("max")]
        rs = e.get("repRewardsSet")
        if isinstance(rs, int) and 0 <= rs < len(rep_sets) and rep_sets[rs]:
            row["_rep"] = [(faction(r["faction"]), r.get("scope"), r.get("amount")) for r in rep_sets[rs][0]
                           if r.get("faction") and r.get("amount") is not None]
        q = e.get("requiresSet")
        if isinstance(q, int) and 0 <= q < len(req_sets):
            for r in req_sets[q]:
                if not r.get("scope") and not r.get("faction"):
                    continue
                cmp, st = r.get("comparison"), standing(r.get("standing"))
                if cmp == "GreaterThan":
                    rule = [st, -1, 3]
                elif cmp == "EqualTo":
                    rule = [st, st, 1]
                elif cmp == "LessThanOrEqualTo":
                    rule = [-1, st, 1]
                else:
                    rule = [st, -1, 1]
                # no faction stated (NPC reliability / fired scopes): faction index -1, the scope says what it is
                row["_rq"].append((faction(r["faction"]) if r.get("faction") else None, r.get("scope"), *rule))
        chain = e.get("chain") or {}
        for k in ("requires", "associated"):
            for rec in chain.get(k) or []:
                if short(rec) != short(e.get("recordName")) and short(rec) not in row["_" + k]:
                    row["_" + k].append(short(rec))
        for rec in e.get("offeredAt") or []:
            i, m = places.record(rec)
            row["_pl"].append(i)
            row["_sy"] |= m
        if e.get("locality"):
            i, m = places.locality(e["locality"])
            row["_pl"].append(i)
            row["_sy"] |= m

    def new_row(id_: str, k: str, s: str) -> dict:
        return {"id": id_.lower(), "k": k, "s": s, "_pl": [], "_sy": 0, "_rq": [], "_rep": [], "_pre": [], "_ex": [],
                "_giv": [], "_bp": [], "_it": [], "_sp": [], "_requires": [], "_associated": [], "_crep": []}

    used_entries: set[str] = set()
    contractor_of: dict[str, Counter] = {}
    for c in cdoc.get("contracts") or []:
        legacy = c.get("missionBrokerEntry")
        row = new_row(c["id"], c.get("debugName") or c["id"], "l" if legacy else "c")
        row["_title"] = clean(c.get("title")) or clean(loc(c.get("titleKey")))
        row["_desc"] = clean(loc(c.get("descriptionKey")))
        row["_giver"] = clean(c.get("contractor")) or clean(loc(c.get("contractorKey")))
        row["_type"] = type_key(c.get("missionType"))
        if c.get("generator"):
            row["gn"] = gens.add(c["generator"])
        if "illegal" in c:
            row["il"] = 1 if c["illegal"] else 0
        if c.get("notForRelease") or c.get("workInProgress"):
            row["nr"] = 1
        st = c.get("standing") or {}
        if st.get("faction"):
            row["_rq"].append((faction(st["faction"]), st.get("scope"), standing(st.get("minStanding")),
                               standing(st.get("maxStanding")), 0))
            if row["_giver"]:
                contractor_of.setdefault(st["faction"], Counter())[row["_giver"]] += 1
        q = c.get("requires") or {}
        for r in q.get("reputation") or []:
            if not r.get("faction"):
                continue
            row["_rq"].append((faction(r["faction"]), r.get("scope"), standing(r.get("minStanding")),
                               standing(r.get("maxStanding")), 2 if r.get("exclude") else 1))
        cs = q.get("crimeStat")
        if isinstance(cs, dict):
            row["cs"] = [cs.get("min"), cs.get("max")]
        for t in q.get("completedTags") or []:
            if t.get("required"):
                e = (tuple(t["required"]), t.get("requiredCount") or 1)
                if e not in row["_pre"]:
                    row["_pre"].append(e)
            for x in t.get("excluded") or []:
                if x not in row["_ex"]:
                    row["_ex"].append(x)
        for n in q.get("localities") or []:
            i, m = places.locality(n)
            if i not in row["_pl"]:
                row["_pl"].append(i)
            row["_sy"] |= m
        for rec in q.get("locations") or []:
            i, m = places.record(rec)
            if i not in row["_pl"]:
                row["_pl"].append(i)
            row["_sy"] |= m
        for sc in c.get("subContracts") or []:
            sq = sc.get("requires") or {}
            for n in sq.get("localities") or []:
                row["_sy"] |= places.locality(n)[1]
            for rec in sq.get("locations") or []:
                row["_sy"] |= places.record(rec)[1]
        if c.get("subContracts"):
            row["sub"] = len(c["subContracts"])
        res = c.get("results") or {}
        fx = res.get("fixedReward")
        if isinstance(fx, dict) and fx.get("reward") is not None:
            row["rw"] = num(fx["reward"], 0)
            if fx.get("max"):
                row["rwm"] = num(fx["max"], 0)
            if fx.get("currencyType") and fx["currencyType"] != "UEC":
                row["cur"] = fx["currencyType"]
        if res.get("calculatedReward"):
            row["calc"] = 1
        if c.get("buyIn"):
            row["buy"] = num(c["buyIn"], 0)
        for r in res.get("reputation") or []:
            if on_success(r) and r.get("faction") and r.get("amount") is not None:
                row["_rep"].append((faction(r["faction"]), r.get("scope"), r["amount"]))
        for r in res.get("calculatedReputation") or []:
            if on_success(r) and r.get("faction") and (r["faction"], r.get("scope")) not in row["_crep"]:
                row["_crep"].append((faction(r["faction"]), r.get("scope")))
        for t in res.get("completionTags") or []:
            if on_success(t) and t.get("tag"):
                row["_giv"].append((t["tag"], t.get("count") or 1))
        for p in res.get("blueprintPools") or []:
            if p.get("pool", "").lower() in pool_src:
                pools_used.setdefault(pool_src[p["pool"].lower()]["name"], None)
                row["_bp"].append((pool_src[p["pool"].lower()]["name"], num(p.get("chance", 1), 4), 0 if on_success(p) else 1))
        for it in res.get("items") or []:
            if it.get("item"):
                row["_it"].append((it["item"], num(it.get("amount") or 1, 3),
                                   it["choice"] if isinstance(it.get("choice"), int) else -1,
                                   num(it.get("weighting"), 4) if isinstance(it.get("choice"), int) else 0,
                                   0 if on_success(it) else 1))
        for sp in res.get("scenarioProgress") or []:
            if sp.get("scenario"):
                row["_sp"].append((sp["scenario"], sp.get("points")))
        d = c.get("difficulty") or {}
        if any(d.get(k) for k in DIFFICULTY):
            row["df"] = [int(d[k][-1]) if isinstance(d.get(k), str) and d[k][-1:].isdigit() else 0 for k in DIFFICULTY]
        if c.get("timeToComplete") is not None:
            row["ttc"] = num(c["timeToComplete"], 2)
        av = c.get("availability") or {}
        if av.get("onceOnly"):
            row["once"] = 1
        if av.get("hasPersonalCooldown") and av.get("personalCooldownTime") is not None:
            row["cd"] = num(av["personalCooldownTime"], 2)
            if av.get("personalCooldownTimeVariation"):
                row["cdv"] = num(av["personalCooldownTimeVariation"], 2)
        # timers as the records state them (no unit stated; how a variation applies is not stated either)
        if c.get("respawnTime") is not None:
            row["rs"] = [num(c["respawnTime"], 2), num(c.get("respawnTimeVariation") or 0, 2)]
        if c.get("lifeTime") is not None:
            row["lt"] = [num(c["lifeTime"], 2), num(c.get("lifeTimeVariation") or 0, 2)]
        ra = (1 if av.get("canReacceptAfterAbandoning") else 0) | (2 if av.get("canReacceptAfterFailing") else 0)
        if ra:
            row["ra"] = ra
        # the abandon cooldown only where the contract can be taken again after abandoning
        if ra & 1 and av.get("abandonedCooldownTime") is not None:
            row["ab"] = [num(av["abandonedCooldownTime"], 2), num(av.get("abandonedCooldownTimeVariation") or 0, 2)]
        if c.get("canBeShared") is False:
            row["sh"] = 0
        mp = av.get("maxPlayersPerInstance")
        if isinstance(mp, (int, float)) and mp != 1:
            row["mp"] = mp
        if legacy:
            e = entries.get(legacy)
            if not e:
                raise SystemExit(f"legacy contract {row['k']}: broker entry {legacy} not in game-missions")
            used_entries.add(legacy)
            row["_entry"] = short(legacy)
            broker_part(row, e)
        raw_rows.append(row)

    for k, e in entries.items():
        if k in used_entries:
            continue
        row = new_row(e["id"], k, "b")
        broker_part(row, e)
        raw_rows.append(row)

    # ---- givers: one spelling per case-folded name (the most frequent)
    for r in raw_rows:
        if r.get("_giver"):
            giver_counts[r["_giver"]] += 1
    canon: dict[str, str] = {}
    for g, n in giver_counts.most_common():
        canon.setdefault(g.lower(), g)
    for r in raw_rows:
        if r.get("_giver"):
            r["_giver"] = canon[r["_giver"].lower()]

    # ---- order: released first, then giver, title, record name
    raw_rows.sort(key=lambda r: (1 if r.get("nr") else 0, (r.get("_giver") or "￿").lower(),
                                 (r.get("_title") or "￿").lower(), r["k"].lower()))

    # ---- factions
    fac_rows: list[list] = []
    fac_ix: dict[str, int] = {}
    for rec in sorted(factions_seen):
        f = mfactions.get(rec)
        if f and f.get("name"):
            name, src = clean(f["name"]) or f["name"], "game"
        elif contractor_of.get(rec):
            name, src = contractor_of[rec].most_common(1)[0][0], "contractor"
        else:
            name = readable(re.sub(r"^(FactionReputation_)?((Lawful|Unlawful)_)?", "", rec)) or rec
            src = "record"
        fac_ix[rec] = len(fac_rows)
        fac_rows.append([rec, name, src])

    # ---- pools (shared order)
    pool_names = sorted(pools_used, key=str.lower)
    pool_ix = {n: i for i, n in enumerate(pool_names)}

    def pool_entries(name: str) -> list[tuple[dict, int]]:
        agg: dict[str, list] = {}
        for e in pool_src[name.lower()].get("blueprints") or []:
            b = bp_by_short.get((e.get("blueprint") or "").lower())
            if not b:
                raise SystemExit(f"pool {name}: blueprint {e.get('blueprint')} not in game-blueprints")
            w = e.get("weight") if e.get("weight") is not None else 1
            if b["id"] in agg:
                agg[b["id"]][1] += w
            else:
                agg[b["id"]] = [b, w]
        return [(b, w) for b, w in agg.values()]

    # ---- completion tags
    tag_ix: dict[str, int] = {}

    def tag(t: str) -> int:
        return tag_ix.setdefault(t, len(tag_ix))

    rows: list[dict] = []
    for i, r in enumerate(raw_rows):
        o: dict = {"id": r["id"], "k": r["k"], "s": r["s"]}
        if r.get("_title"):
            o["t"] = titles.add(r["_title"])
        if r.get("_desc"):
            o["d"] = descs.add(r["_desc"])
        if r.get("_giver"):
            o["g"] = givers_t.add(r["_giver"])
        if r.get("_type"):
            o["ty"] = types.add(r["_type"], [r["_type"], type_name(r["_type"])])
        for k in ("gn", "il", "nr"):
            if k in r:
                o[k] = r[k]
        if r["_sy"]:
            o["sy"] = r["_sy"]
        if r["_pl"]:
            o["pl"] = list(dict.fromkeys(r["_pl"]))
        for k in ("rw", "rwm", "cur", "calc", "buy"):
            if k in r:
                o[k] = r[k]
        if r["_rep"]:
            o["rep"] = [[fac_ix[f], scopes.add(sc or ""), a] for f, sc, a in r["_rep"]]
        if r["_crep"]:
            o["crep"] = [[fac_ix[f], scopes.add(sc or "")] for f, sc in r["_crep"]]
        if r["_rq"]:
            o["rq"] = [[fac_ix[f] if f else -1, scopes.add(sc or ""), lo, hi, mode] for f, sc, lo, hi, mode in r["_rq"]]
        if "cs" in r:
            o["cs"] = r["cs"]
        if r["_pre"]:
            o["pre"] = [[[tag(t) for t in ts], n] for ts, n in r["_pre"]]
        if r["_ex"]:
            o["ex"] = [tag(t) for t in r["_ex"]]
        if r["_giv"]:
            o["giv"] = [[tag(t), n] for t, n in r["_giv"]]
        if r["_bp"]:
            o["bp"] = [[pool_ix[p], ch] + ([1] if oc else []) for p, ch, oc in r["_bp"]]
        if r["_it"]:
            o["it"] = [[items.add(cls, [cls, item_name(cls)]), a, ch, w] + ([1] if oc else []) for cls, a, ch, w, oc in r["_it"]]
        if r["_sp"]:
            o["sp"] = [[sc, p] for sc, p in r["_sp"]]
        for k in ("df", "dl", "ttc", "once", "cd", "cdv", "rs", "lt", "ra", "ab", "sh", "mp", "sub"):
            if k in r:
                o[k] = r[k]
        if spawns and r["s"] in ("c", "l") and r["id"] in spawns:
            o["sw"] = spawns[r["id"]]
        rows.append(o)

    # broker chains: record short names -> row indices (a legacy contract row carries its broker entry's name too)
    row_of_entry: dict[str, int] = {}
    for i, r in enumerate(raw_rows):
        entry = r["k"] if r["s"] == "b" else r.get("_entry")
        if entry:
            row_of_entry[entry] = i
    for i, r in enumerate(raw_rows):
        for src, key in (("_requires", "ch"), ("_associated", "as")):
            links = [row_of_entry[x] for x in r[src] if x in row_of_entry and row_of_entry[x] != i]
            if links:
                rows[i][key] = list(dict.fromkeys(links))
            missing = [x for x in r[src] if x not in row_of_entry]
            if missing:
                raise SystemExit(f"{r['k']}: chain links to {missing[:3]}, not in the rows")

    granters: list[list[int]] = [[] for _ in tag_ix]
    for i, o in enumerate(rows):
        for t, _ in o.get("giv") or []:
            if i not in granters[t]:
                granters[t].append(i)

    mpools = []
    for n in pool_names:
        ent = pool_entries(n)
        mpools.append({"n": n, "w": sum(w for _, w in ent),
                       "b": [[b["id"].lower(), bp_name(b)[0], w] for b, w in ent]})

    contracts_c = [r for r in rows if r["s"] in ("c", "l")]
    released = [r for r in contracts_c if not r.get("nr")]
    mission_doc = {
        "channel": channel, "build": build, "extracted": extracted,
        # the published dumps carry name keys only: no description text (and fewer titles) for such a build
        **({"redacted": redacted} if redacted else {}),
        "counts": {
            "contracts": len(contracts_c), "legacy": sum(1 for r in rows if r["s"] == "l"),
            "broker": sum(1 for r in rows if r["s"] == "b"), "released": len(released),
            "payout": sum(1 for r in released if max(r.get("rw") or 0, r.get("rwm") or 0) > 0), "calculated": sum(1 for r in released if r.get("calc")),
            "untitled": sum(1 for r in contracts_c if "t" not in r),
        },
        # spawn groups were read (game-mission-spawns.json present): how many contracts have them, how many an ace
        **({"spawns": {"contracts": sum(1 for r in rows if "sw" in r),
                       "ace": sum(1 for r in rows if any(g[0] == "Hostile" and g[3] for g in r.get("sw") or []))}}
           if spawns is not None else {}),
        "titles": titles.items, "descs": descs.items, "givers": givers_t.items, "types": types.items,
        "gens": gens.items, "factions": fac_rows, "scopes": scopes.items, "standings": standings.items,
        "places": places.table.items, "items": items.items, "pools": mpools, "tags": granters, "rows": rows,
    }

    # ---- blueprints.json
    btypes, makers, slots, mats, bgivers = Table(), Table(), Table(), Table(), Table()
    # crafted quality: the stats a slot's material quality changes, and the (deduplicated) value ranges
    qprops, qcurves = Table(), Table()
    prop_name = {p["property"]: p.get("name") for p in bdoc.get("properties") or [] if p.get("property") and p.get("name")}
    # maker code -> name: an item's manufacturerName, else game-manufacturers.json, else the code. Items with
    # source "blueprint" state the code as `manufacturer` (no manufacturerCode, no name).
    maker_name: dict[str, str] = {}
    for m in (docs.get("game-manufacturers") or {}).get("manufacturers") or []:
        if m.get("code") and clean(m.get("name")):
            maker_name.setdefault(m["code"], clean(m["name"]))
    for it in item_tags.values():
        if it.get("manufacturerCode") and it.get("manufacturerName"):
            maker_name[it["manufacturerCode"]] = it["manufacturerName"]
    brows: list[dict] = []
    for b in bps:
        cls = (b.get("produces") or "").lower()
        item = item_tags.get(cls)
        o: dict = {"id": b["id"].lower(), "k": short(b["recordName"])}
        o["n"], named = bp_name(b)
        if not named:
            o["nn"] = 1
        o["kd"] = kind_of(b.get("category"), item)
        tl = type_label(item)
        if tl:
            o["ty"] = btypes.add(tl)
        sub = (item or {}).get("subType")
        if o["kd"] == "armor" and sub in ARMOR_CLASSES:
            o["cl"] = sub
        m = CATEGORY_SIZE.search(b.get("category") or "")
        if m:
            o["sz"] = int(m.group(1))
        elif (item or {}).get("size") is not None:
            o["sz"] = item["size"]
        if (item or {}).get("grade") is not None:
            o["gr"] = item["grade"]
        code = (item or {}).get("manufacturerCode") or (item or {}).get("manufacturer")
        if code:
            o["mf"] = makers.add(code, [code, (item or {}).get("manufacturerName") or maker_name.get(code) or code])
        tiers = b.get("tiers") or []
        if tiers and tiers[0].get("craftTimeSeconds") is not None:
            o["ct"] = num(tiers[0]["craftTimeSeconds"], 1)
        leaves, pick, irregular = recipe(b)
        r = []
        qm = []
        for slot, leaf, mods in leaves:
            for m in mods:
                rng = [[num(x.get("startQuality"), 2), num(x.get("endQuality"), 2), num(x.get("atStart"), 4), num(x.get("atEnd"), 4)]
                       for x in m.get("ranges") or [] if None not in (x.get("startQuality"), x.get("endQuality"), x.get("atStart"), x.get("atEnd"))]
                if not rng or m.get("kind") not in ("factor", "additive"):
                    continue  # a modifier the files give no values for
                kind = 1 if m["kind"] == "additive" else 0
                pi = qprops.add(m["property"], [m["property"], prop_name.get(m["property"]) or readable(m["property"].replace("gpp_", ""))])
                qm.append([len(r), pi, qcurves.add(json.dumps([kind, rng]), [kind, rng])])
            if leaf["kind"] == "resource":
                key = leaf["resource"]
                name = (resources.get(key) or {}).get("displayName") or key
                mi = mats.add(("r", key), [name, 0, key])
                qty = num(leaf.get("scu"), 4)
            else:
                key = leaf["item"]
                mi = mats.add(("i", key.lower()), [item_name(key) or key, 1, key])
                qty = num(leaf.get("quantity"), 4)
            r.append([slots.add(slot), mi, qty, num(leaf.get("minQuality") or 0, 2)])
        o["r"] = r
        if qm:
            o["q"] = qm
        if pick:
            o["pick"] = pick
        if irregular:
            o["rx"] = 1
        if obtain is not None and cls:
            ob = obtain.get(cls) or {}
            alt = (1 if ob.get("loot") or ob.get("otherTables") else 0) | (2 if ob.get("wornBy") else 0) \
                | (4 if ob.get("wikelo") else 0) | (8 if ob.get("contractAwards") else 0)
            if alt:
                o["alt"] = alt
        brows.append(o)
    brows.sort(key=lambda o: (o["n"].lower(), o["id"]))
    brow_ix = {o["id"]: i for i, o in enumerate(brows)}

    bpools = []
    for n in pool_names:
        ent = pool_entries(n)
        bpools.append({"n": n, "w": sum(w for _, w in ent), "b": [[brow_ix[b["id"].lower()], w] for b, w in ent]})
    bmissions = []
    for o in rows:
        if not o.get("bp"):
            continue
        m = {"id": o["id"], "k": o["k"], "t": titles.items[o["t"]] if "t" in o else None}
        if "g" in o:
            m["g"] = bgivers.add(givers_t.items[o["g"]])
        for k in ("sy", "il", "nr"):
            if k in o:
                m[k] = o[k]
        m["p"] = o["bp"]
        bmissions.append(m)
    # awarded: a released contract's pool holds it; unreleased: only notForRelease / workInProgress contracts' pools do
    live_pools = {p[0] for m in bmissions if not m.get("nr") for p in m["p"]}
    dev_pools = {p[0] for m in bmissions if m.get("nr") for p in m["p"]}
    awarded = {b for i, p in enumerate(bpools) if i in live_pools for b, _ in p["b"]}
    awarded_dev = {b for i, p in enumerate(bpools) if i in dev_pools for b, _ in p["b"]} - awarded
    blueprint_doc = {
        "channel": channel, "build": build, "extracted": extracted,
        "counts": {"blueprints": len(brows), "awarded": len(awarded), "awardedUnreleased": len(awarded_dev), "pools": len(bpools), "missions": len(bmissions),
                   "obtain": obtain is not None},
        "types": btypes.items, "makers": makers.items, "slots": slots.items, "mats": mats.items,
        "props": qprops.items, "curves": qcurves.items,
        "givers": bgivers.items, "pools": bpools, "missions": bmissions, "rows": brows,
    }
    if history:
        links = {r["id"]: entries[r["_entry"]]["id"].lower() for r in raw_rows if r.get("_entry") in entries}
        history(mission_doc, blueprint_doc, docs, links)
    # record names, ids, class names and keys are not display text; everything else must be clean. Removed records'
    # names are as their (older) files give them: not checked.
    check_strings({k: v for k, v in mission_doc.items() if k not in ("rows", "gens", "items", "pools", "factions", "removed")},
                  "missions")
    check_strings([[it[1]] for it in mission_doc["items"]] + [[f[1]] for f in fac_rows]
                  + [[b[1] for b in p["b"]] for p in mpools], "missions names")
    check_strings({k: v for k, v in blueprint_doc.items() if k not in ("missions", "rows", "removed")}, "blueprints")
    check_strings([[o["n"]] for o in brows] + [[m["t"]] for m in bmissions if m["t"]], "blueprints names")
    index = first_seen_index()
    if index:
        add_first_seen(mission_doc, [r for r in rows if r["s"] != "b"], index, "contracts", build)
        add_first_seen(blueprint_doc, brows, index, "blueprints", build)
    return mission_doc, blueprint_doc


def channel_builds() -> dict[str, str | None]:
    """the LIVE / PTU build of the files: data/ and data-ptu/ _build, else the channels index already baked"""
    out = vh.channel_builds(GAMEDATA, CHANNELS)
    try:
        idx = {r["id"]: r.get("build") for r in load(ROOT / "public" / "missions-channels.json")}
    except (FileNotFoundError, json.JSONDecodeError, TypeError, KeyError):
        idx = {}
    return {c: out.get(c) or idx.get(c) for c in CHANNELS}


def history_hook(snapdir: Path | None = None, public: Path | None = None):
    """the bake() history step (changes and removed records, not "added in": that is the first-seen index): from the
    snapshots when there are any, else carried over from the previously baked public files (see version_history.py)"""
    snapdir = snapdir or GAMEDATA / "snapshots"
    public = public or ROOT / "public"

    def run(mdoc: dict, bdoc: dict, docs: dict, links: dict) -> None:
        baked = mdoc["build"]
        cb = channel_builds()
        live, ptu = cb.get("live"), cb.get("ptu")
        snaps = vh.snapshot_builds(snapdir, baked)
        if snaps:
            tracks = vh.track(snaps, baked, {"blueprints": docs["game-blueprints"], "missions": docs["game-missions"],
                                             "contracts": docs["game-contracts"]})
            vh.from_snapshots(mdoc, bdoc, links, tracks, baked, live, ptu)
            return
        for page, doc, keys in (("missions", mdoc, ("c", "l", "b")), ("blueprints", bdoc, ("bp",))):
            prevs = []
            for _, _, suffix in CHANNELS.values():
                try:
                    prevs.append(load(public / f"{page}{suffix}.json"))
                except (FileNotFoundError, json.JSONDecodeError):
                    pass
            vh.carry_over(doc, prevs, baked, live, ptu, keys)

    return run


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    data_dir, label, suffix = CHANNELS[args.channel]
    data = GAMEDATA / data_dir
    for need in REQUIRED:
        if not (data / f"{need}.json").exists():
            raise SystemExit(f"missing {data / need}.json — extract the {label} channel in sc-gamedata first")
    mdoc, bdoc = bake(data, args.channel, history_hook())
    for page, doc in (("missions", mdoc), ("blueprints", bdoc)):
        out = ROOT / "public" / f"{page}{suffix}.json"
        text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False)
        size = len(text.encode())
        if size > MAX_BYTES:
            raise SystemExit(f"{out.relative_to(ROOT)} would be {size // 1024} KB, over the {MAX_BYTES // 1024} KB budget")
        out.write_text(text)
        v = doc["versions"]
        bare = {k: x for k, x in doc.items() if k not in ("versions", "removed")}
        bare["rows"] = [{k: x for k, x in o.items() if k != "vc"} for o in doc["rows"]]
        hist = size - len(json.dumps(bare, separators=(",", ":"), ensure_ascii=False).encode())
        print(f"{out.relative_to(ROOT)}: {len(doc['rows'])} rows, {json.dumps(doc['counts'])}, {size // 1024} KB "
              f"({label} {doc['build']}); versions from {v['from']}: {len(v['builds'])} builds, "
              f"{sum(1 for o in doc['rows'] if 'vc' in o)} rows changed, {len(doc['removed'])} removed, +{hist / 1024:.1f} KB")
        write_index(page, args.channel, doc["build"])


if __name__ == "__main__":
    main()
