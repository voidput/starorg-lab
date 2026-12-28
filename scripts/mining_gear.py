"""Mining gear for the rock calculator of the Mining and resources page: ship laser heads, laser modules, mining
gadgets and the ships that carry heads. Called by scripts/build_resources.py, which adds the result to
public/resources(-ptu).json as "gear". Tests: tests/mining_gear_test.py.

Sources (parsed sc-gamedata datasets only):
- game-weapons.json shipWeapons[type=WeaponMining]: name, size, beam power (mode 0 dps), extraction power (mode 1
  dps), optimal / maximum range (fullDamageRange / zeroDamageRange).
- game-strings-english.json item_Mining_*_Desc: the item's stat sheet as the game shows it. The only game-file source
  for a head's minimum power, module slots and % modifiers, a module's power / extraction / inert change, uses and
  duration, and every gadget modifier. Not in the published dumps (name strings only): there the gear of the
  previously baked file is carried over, see bake_gear.
- game-mining.json miningModules: a module's resistance, instability, window size / rate, overcharge rate and shatter
  modifiers as the game applies them (these win over the stat sheet; a disagreement is kept as a note).
- game-item-tags.json: module and gadget names and string keys.
- game-ships.json vehicles[].loadout.weapons[type=WeaponMining]: the head seats of each ship and its stock heads.
- game-blueprints.json: the crafting quality factors on a head's beam power (gpp_weapon_damage).

Which power a head has: its record's beam power is higher than its stat sheet's for most heads (by x1.24 for size 1,
x1.21 for size 2). The stat sheet is what the game shows and the only source of the minimum, so the calculator uses
it; the record value is kept as `rec` and the page says so.

Every % here is a signed change: +15 means x1.15. The stat sheet writes a module's laser power as a factor ("135%"
= +35) or as a change ("+15%"); both become a change.
"""

from __future__ import annotations

import re

# vehicle (ROC) heads and modules work in power transfer and throughput, not the ship heads' numbers
SKIP_RECORD = re.compile(r"(template|_test|mpuv|_s0$)", re.I)
SKIP_SHIP = re.compile(r"_(pu_ai|unmanned|ai_)|template", re.I)

# stat sheet label -> field; one field may have several labels
LABELS = {
    "mining laser power": "power",
    "extraction laser power": "ext",
    "module slots": "slots",
    "optimal range": "optR",
    "maximum range": "maxR",
    "resistance": "res",
    "laser instability": "inst",
    "instability": "inst",
    "inert material level": "inert",
    "optimal charge window size": "win",
    "optimal charge window rate": "rate",
    "optimal charge rate": "rate",
    "catastrophic charge rate": "over",
    "overcharge rate": "over",
    "shatter damage": "shat",
    "cluster modifier": "clus",
    "uses": "uses",
    "duration": "dur",
    "size": "size",
}
MODS = ("res", "inst", "inert", "win", "rate", "over", "shat", "clus")
# game-mining.json miningModules modifier -> field
RECORD_MODS = {
    "resistanceModifier": "res",
    "laserInstability": "inst",
    "optimalChargeWindowSizeModifier": "win",
    "optimalChargeWindowRateModifier": "rate",
    "catastrophicChargeWindowRateModifier": "over",
    "shatterDamageModifier": "shat",
}
NUM = r"[+-]?\d+(?:\.\d+)?"
LINE = re.compile(r"^\s*([A-Za-z][A-Za-z ]*?)\s*:\s*(.+?)\s*$")


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def num(s: str) -> float:
    v = float(s)
    return int(v) if v == int(v) else v


def parse_sheet(text: str | None, factor_power: bool = False) -> dict:
    """The stat lines of an item description: {"power": (min, max) | n, "ext": n, "slots": n, "res": -30, ...}.
    `factor_power`: a module sheet, where an unsigned "135%" laser power is a factor (+35) and "+15%" a change.
    Lines it does not know (manufacturer, item type, prose) are skipped; a known label with a value it cannot read
    raises ValueError so a changed sheet stops the bake instead of baking a wrong number."""
    out: dict = {}
    for raw in (text or "").replace("\\n", "\n").split("\n"):
        m = LINE.match(raw)
        if not m:
            continue
        key = LABELS.get(m.group(1).strip().lower())
        if not key:
            continue
        val = m.group(2).replace(" ", "")
        if key == "power" and not factor_power:
            r = re.fullmatch(rf"({NUM})-({NUM})", val)
            if r:
                out[key] = (num(r.group(1)), num(r.group(2)))
                continue
        if key in ("optR", "maxR"):
            r = re.fullmatch(rf"({NUM})m?", val)
        elif key == "dur":
            r = re.fullmatch(rf"({NUM})(?:seconds?|s)", val)
        elif key in ("slots", "uses", "size"):
            r = re.fullmatch(r"(\d+)", val)
        else:
            r = re.fullmatch(rf"({NUM})%?", val)
        if not r:
            raise ValueError(f"stat line not read: {raw.strip()!r}")
        v = num(r.group(1))
        if factor_power and key in ("power", "ext") and val.endswith("%") and not val.startswith(("+", "-")):
            v = num(round(v - 100, 4))
        out[key] = v
    return out


def _mods(sheet: dict) -> dict:
    return {k: sheet[k] for k in MODS if sheet.get(k)}


def lasers(weapons: list, strings: dict) -> tuple[list, list]:
    """Ship heads (size 1 and 2) by stat sheet, one per sheet: the record mounted on a ship, else the first one.
    Returns (heads, notes)."""
    by_desc: dict[str, list] = {}
    for w in weapons:
        if w.get("type") != "WeaponMining" or not w.get("descriptionKey") or SKIP_RECORD.search(w.get("recordName") or ""):
            continue
        if (w.get("size") or 0) < 1 or w.get("name", "").startswith("Mining_Laser_"):
            continue
        by_desc.setdefault(w["descriptionKey"], []).append(w)
    out, notes = [], []
    for key, ws in by_desc.items():
        w = next((x for x in ws if x.get("mountedOn")), ws[0])
        sheet = parse_sheet(strings.get(key))
        p = sheet.get("power")
        if p is None:
            notes.append(f"{w['name']}: no laser power on its stat sheet, left out")
            continue
        lo, hi = p if isinstance(p, tuple) else (None, p)
        beams = [m for m in w.get("modes") or [] if m.get("kind") == "beam"]
        rec = beams[0].get("dps") if beams else None
        ext = sheet.get("ext") if sheet.get("ext") is not None else (beams[1].get("dps") if len(beams) > 1 else None)
        name = re.sub(r"\s+Mining Laser$", "", w["name"])
        row = {"k": slug(name), "name": name, "cls": (w.get("recordName") or "").split(".")[-1], "size": sheet.get("size", w.get("size")),
               "min": lo, "max": hi, "ext": ext, "slots": sheet.get("slots", 0),
               "optR": sheet.get("optR", beams[0].get("fullDamageRange") if beams else None),
               "maxR": sheet.get("maxR", beams[0].get("zeroDamageRange") if beams else None), **_mods(sheet)}
        if rec is not None and rec != hi:
            row["rec"] = rec
        if sheet.get("size") is not None and sheet["size"] != w.get("size"):
            notes.append(f"{name}: stat sheet says size {sheet['size']}, record {w.get('size')}")
        out.append(row)
    out.sort(key=lambda r: (r["size"], r["name"]))
    return out, notes


def modules(records: list, tags: list, strings: dict) -> tuple[list, list]:
    """Ship laser modules: the game-mining record's modifiers, the stat sheet's power / extraction / inert / cluster,
    uses and duration. Vehicle modules are left out. Returns (modules, notes on record vs sheet)."""
    tag = {t.get("className"): t for t in tags if (t.get("className") or "").startswith("Mining_Modules_")}
    out, notes = [], []
    for r in records:
        cls = (r.get("recordName") or r.get("name") or "").split(".")[-1]
        if "VehicleMod" in cls:
            continue
        t = tag.get(cls) or {}
        dkey = t.get("descriptionKey") or ""
        if dkey.endswith("_Name"):  # a few tag rows point at the name string for both
            dkey = dkey[: -len("_Name")] + "_Desc"
        sheet = parse_sheet(strings.get(dkey), factor_power=True)
        rec = {RECORD_MODS[k]: v["value"] for k, v in (r.get("modifiers") or {}).items() if k in RECORD_MODS and isinstance(v, dict) and v.get("value")}
        name = t.get("name") or cls
        row = {"k": slug(re.sub(r"\s+Module$", "", name)), "name": name, "cls": cls, "active": "_Active_" in cls}
        for f in ("power", "ext", "inert", "clus"):
            if sheet.get(f):
                row[f] = sheet[f]
        row.update(rec)
        for f in RECORD_MODS.values():
            a, b = rec.get(f), sheet.get(f)
            if (a or b) and (a is None or b is None or abs(a - b) > 1):
                notes.append(f"{name}: {f} record {a if a is not None else 'none'}, stat sheet {b if b is not None else 'none'}")
        for f in ("uses", "dur"):
            if sheet.get(f) is not None:
                row[f] = sheet[f]
        out.append(row)
    out.sort(key=lambda m: (m["active"], m["name"]))
    return out, notes


def gadgets(tags: list, strings: dict) -> list:
    out = []
    for t in tags:
        cls = t.get("className") or ""
        if not cls.startswith("Mining_Gadget_") or not t.get("descriptionKey"):
            continue
        sheet = parse_sheet(strings.get(t["descriptionKey"]))
        name = t.get("name") or cls
        out.append({"k": slug(name), "name": name, "cls": cls, **_mods(sheet)})
    out.sort(key=lambda g: g["name"])
    return out


def ships(vehicles: list, heads: list) -> list:
    """Ships with ship-head seats (size 1 or 2): their seat sizes and stock head keys. AI and template records out;
    a variant whose seats and stock heads match an earlier ship of the same name is dropped."""
    by_cls = {h["cls"].lower(): h["k"] for h in heads}
    out, seen = [], set()
    for v in vehicles:
        rec = (v.get("recordName") or "").split(".")[-1]
        if SKIP_SHIP.search(rec):
            continue
        ws = [w for w in ((v.get("loadout") or {}).get("weapons") or []) if w.get("type") == "WeaponMining" and (w.get("size") or 0) >= 1]
        if not ws:
            continue
        name = (v.get("displayName") or v.get("name") or rec).strip()
        seats = [w["size"] for w in ws]
        stock = [by_cls.get((w.get("item") or "").lower()) for w in ws]
        key = (name, tuple(seats), tuple(stock))
        if key in seen:
            continue
        seen.add(key)
        out.append({"k": slug(name), "name": name, "cls": rec, "seats": seats, "stock": stock})
    out.sort(key=lambda s: (s["name"].lower()))
    # one key per ship
    keys: dict[str, int] = {}
    for s in out:
        n = keys.get(s["k"], 0)
        keys[s["k"]] = n + 1
        if n:
            s["k"] = f"{s['k']}-{n + 1}"
    return out


def quality(blueprints: list, heads: list) -> dict:
    """Crafting: per head key, the beam power factors of its blueprint parts ([[at quality 0, at 1000], ...])."""
    want = {h["cls"].lower(): h["k"] for h in heads}
    out: dict[str, list] = {}

    def walk(o, acc):
        if isinstance(o, dict):
            for m in o.get("modifiers") or []:
                if m.get("property") == "gpp_weapon_damage" and m.get("kind") == "factor":
                    for r in m.get("ranges") or []:
                        acc.append([r.get("atStart"), r.get("atEnd")])
            for v in o.values():
                walk(v, acc)
        elif isinstance(o, list):
            for v in o:
                walk(v, acc)

    for b in blueprints:
        k = want.get((b.get("produces") or "").lower())
        if not k or k in out:
            continue
        acc: list = []
        walk(b.get("tiers") or [], acc)
        if acc:
            out[k] = acc
    return out


def carry_gear(prev: dict | None) -> dict | None:
    """The previously baked file's gear, marked with the build whose stat sheets it was read from (`sheets`), or None
    when that file has no usable gear. For a dataset set without stat sheets: see bake_gear."""
    gear = (prev or {}).get("gear")
    if not isinstance(gear, dict) or not gear.get("lasers") or not gear.get("ships"):
        return None
    return {**gear, "sheets": gear.get("sheets") or prev.get("build")}


def bake_gear(docs: dict, prev: dict | None = None) -> dict | None:
    """The "gear" block, or None when a dataset it needs is missing.
    `prev`: the previously baked file. The published dumps carry name strings only (game-strings-english has
    `_redacted`), so the stat sheets every head, module and gadget is read from are not there: the gear of `prev` is
    kept as it is and marked with the build it came from, instead of baking heads with no power. A dev machine with the
    full strings bakes it anew."""
    need = ("game-weapons", "game-strings-english", "game-item-tags", "game-ships", "game-mining")
    if any(n not in docs for n in need):
        return None
    if docs["game-strings-english"].get("_redacted"):
        return carry_gear(prev)
    strings = docs["game-strings-english"].get("strings") or {}
    tags = docs["game-item-tags"].get("items") or []
    heads, n1 = lasers(docs["game-weapons"].get("shipWeapons") or [], strings)
    mods, n2 = modules(docs["game-mining"].get("miningModules") or [], tags, strings)
    gear = {"lasers": heads, "modules": mods, "gadgets": gadgets(tags, strings),
            "ships": ships(docs["game-ships"].get("vehicles") or [], heads), "notes": n1 + n2}
    if "game-blueprints" in docs:
        q = quality(docs["game-blueprints"].get("blueprints") or [], heads)
        for h in heads:
            if h["k"] in q:
                h["craft"] = q[h["k"]]
    for kind in ("lasers", "modules", "gadgets", "ships"):
        ks = [x["k"] for x in gear[kind]]
        if len(set(ks)) != len(ks):
            raise SystemExit(f"gear: duplicate {kind} keys {sorted(k for k in ks if ks.count(k) > 1)}")
    return gear
