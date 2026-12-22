"""Bake public/kit-rules.json: what the FPS kit page (kit.html) needs and no sc-gamedata dataset publishes yet.

Raw DataCore records through scripts/records.py (a local bake, committed and stamped with the build; see the Data gaps
list of docs/plans/specs/fps-kit-lab.md, each part goes when the extractor publishes it):
- health: actorstatuscomponent/playerstatuspu.json (pools) and healthconfig_player.json (zone multipliers)
- cover: worn-item SCItemSuitArmorParams.protectedBodyParts, only for pieces whose zones differ from their slot's usual
  (none on 5.0.205: helmet head, core torso, arms, legs, undersuit torso + arms + legs)
- move: speedThresholds, armsLockParams, stamina costs, stance speeds
- att: entities/scitem/weapons/weapon_modifier/** (barrels, optics, underbarrels): size, tags, mass, the weaponStats
  fields that differ from neutral, spread and aim multipliers, scope type, zeroing, two recoil multipliers
- guns: per weapon its attachment ports (size range, required tags), default attachments, aim zoom, and per fire mode
  sound radius / ammo per shot / first-shot spread attack
- mags: magazines (mass, rounds); items: grenades and pens (mass)

Names come from the datasets (game-item-tags, game-consumables), which must be of the same build as the records.

Usage:
  uv run python scripts/build_kit_rules.py                  # LIVE -> public/kit-rules.json
  uv run python scripts/build_kit_rules.py --channel ptu    # PTU  -> public/kit-rules-ptu.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from build_fire import GAMEDATA, ROOT, load, stem
from build_kit import num
from records import records_for

CHANNELS = {"live": ("data", "kit-rules.json", "LIVE"), "ptu": ("data-ptu", "kit-rules-ptu.json", "PTU")}
ZONES = {"head": "head", "torso": "torso", "leftarm": "arms", "rightarm": "arms", "leftleg": "legs", "rightleg": "legs"}
SLOT_COVER = {"Helmet": ["head"], "Core": ["torso"], "Arms": ["arms"], "Legs": ["legs"], "Undersuit": ["torso", "arms", "legs"], "Backpack": []}
PORTS = {"optics_attach": ("optics", "IronSight"), "barrel_attach": ("barrel", "Barrel"), "underbarrel_attach": ("underbarrel", "BottomAttachment")}
KIND = {sub: kind for kind, sub in PORTS.values()}
FAMILY = {"comp": "Compensator", "stab": "Stabilizer", "supp": "Suppressor", "flhd": "Flash hider", "flsh": "Flashlight", "lasr": "Laser"}
# weaponStats field -> baked key, with the neutral value that is left out
STATS = (("damageMultiplier", "dmg", 1.0), ("fireRateMultiplier", "rate", 1.0), ("projectileSpeedMultiplier", "speed", 1.0),
         ("pellets", "pellets", 0), ("burstShots", "burst", 0), ("ammoCostMultiplier", "ammoCost", 1.0),
         ("chargeTimeMultiplier", "charge", 1.0), ("heatGenerationMultiplier", "heat", 1.0), ("soundRadiusMultiplier", "sound", 1.0))
SPREAD = (("minMultiplier", "min"), ("maxMultiplier", "max"), ("firstAttackMultiplier", "first"), ("attackMultiplier", "attack"), ("decayMultiplier", "decay"))


def value(p: Path) -> dict:
    return load(p)["_RecordValue_"]


def comps(p: Path) -> dict[str, dict]:
    return {c["_Type_"]: c for c in (value(p).get("Components") or []) if c}


def find(o, key):
    """first value under `key`, depth first"""
    if isinstance(o, dict):
        if key in o:
            return o[key]
        for v in o.values():
            r = find(v, key)
            if r is not None:
                return r
    elif isinstance(o, list):
        for v in o:
            r = find(v, key)
            if r is not None:
                return r
    return None


def mass_of(c: dict[str, dict]) -> float | None:
    return num(((c.get("SEntityPhysicsControllerParams") or {}).get("PhysType") or {}).get("Mass"))


def zone_of(ref: str) -> str | None:
    return ZONES.get(Path(ref).stem)


def health(rec: Path) -> dict:
    ps = value(rec / "actorstatuscomponent/playerstatuspu.json")
    pools = {s["statType"]: s["maximumStatValue"] for s in ps["actorStats"] if isinstance(s.get("statType"), str)}
    zones = {}
    for b in find(value(rec / "actorhealthcomponent/healthconfig/healthconfig_player.json"), "bodyPartConfigs"):
        for z in {zone_of(p) for p in b["bodyParts"]} - {None}:
            zones[z] = {"mult": num(b["damageMultiplier"]), "naked": num(b["nakedDamageMultiplier"])}
    return {"pool": num(pools["HealthPool"]), "downed": num(pools["DownedDamage"]),
            "parts": {"head": num(pools["HealthHead"]), "torso": num(pools["HealthTorso"]), "arms": num(pools["HealthLeftArm"]), "legs": num(pools["HealthLeftLeg"])},
            "zones": {z: zones[z] for z in ("head", "torso", "arms", "legs")}}


def move(rec: Path) -> dict:
    ps = value(rec / "actorstatuscomponent/playerstatuspu.json")
    al = ps["armsLockParams"]
    sc = find(value(rec / "actorstaminacomponent/actorstaminacomponent.playerstamina.json"), "staminaCostParams")
    ab: dict[str, dict] = {}
    for a in sc["abilityStaminaStates"]:
        ab.setdefault(a["ability"], a)  # Walk has three rows (slow / mid / fast); the page uses Sprint, Run, Jump
    sprint, run, jump = ab["Sprint"], ab["Run"], ab["Jump"]
    stand = find(value(rec / "actor/stanceinfo/speeds/stand.json"), "speeds")
    crouch = find(value(rec / "actor/stanceinfo/speeds/crouch.json"), "speeds")
    return {
        "steps": [[num(t["inventoryWeight"]), num(t["speedFactor"])] for t in sorted(ps["speedThresholds"], key=lambda t: t["inventoryWeight"])],
        "armsLock": {k: num(al[k]) for k in ("minWeight", "maxWeight", "baseMinDuration", "baseMaxDuration", "heavyItemDropDelay")},
        "stamina": {"regen": num(sc["staminaRegenerationBase"]), "costPerWeight": num(sc["costPerWeight"]),
                    "sprint": num(sprint["lastingStaminaCost"]["flatCost"]), "sprintStart": num(sprint["staminaToStart"]),
                    "sprintStop": num(sprint["staminaToInterrupt"]), "run": num(run["lastingStaminaCost"]["flatCost"]),
                    "jump": num(jump["instantStaminaCost"]["flatCost"])},
        "speeds": {"walk": num(stand["walkFastSpeed"]), "run": num(stand["runFastSpeed"]), "sprint": num(stand["sprintSpeed"]),
                   "ads": num(stand["aimDownSightSpeed"]), "crouch": num(crouch["walkFastSpeed"])},
    }


def cover(rec: Path, armor_rows: list[list]) -> dict[str, list[str]]:
    """armour id -> zones, only where the record differs from its slot's usual zones (keeps the file small)"""
    index = {p.stem: p for p in (rec / "entities/scitem").rglob("*.json")}
    out = {}
    for r in armor_rows:
        p = index.get(r[0])
        if not p or r[2] == "Backpack":
            continue
        sa = comps(p).get("SCItemSuitArmorParams")
        if not sa:
            continue
        zs = sorted({z for z in (zone_of(x) for x in sa.get("protectedBodyParts") or []) if z}, key=["head", "torso", "arms", "legs"].index)
        if zs != SLOT_COVER[r[2]]:
            out[r[0]] = zs
    return out


def attachments(rec: Path, names: dict[str, str]) -> dict[str, dict]:
    out = {}
    for p in sorted((rec / "entities/scitem/weapons/weapon_modifier").rglob("*.json")):
        c = comps(p)
        ad = (c.get("SAttachableComponentParams") or {}).get("AttachDef") or {}
        mod = c.get("SWeaponModifierComponentParams")
        kind = KIND.get(ad.get("SubType"))
        if not mod or not kind or not ad.get("Size") or p.stem not in names:
            continue  # templates (size 0), flashlight Light entities, multitool heads, unnamed
        ws = mod["modifier"]["weaponStats"]
        a: dict = {"name": names[p.stem], "kind": kind, "size": ad["Size"], "mass": mass_of(c)}
        if tags := (ad.get("Tags") or "").split():
            a["tags"] = tags
        parts = p.stem.split("_")
        if fam := next((FAMILY[x] for x in parts if x in FAMILY), None):
            a["family"] = fam
        for src, dst, neutral in STATS:
            if ws.get(src) != neutral:
                a[dst] = num(ws[src])
        sp = {dst: num(ws["spreadModifier"][src]) for src, dst in SPREAD if ws["spreadModifier"].get(src) != 1.0}
        if sp:
            a["spread"] = sp
        aim = ws["aimModifier"]
        for src, dst in (("zoomScale", "zoom"), ("secondZoomScale", "zoom2"), ("zoomTimeScale", "zoomTime")):
            if aim.get(src) != 1.0:
                a[dst] = num(aim[src])
        rm = ws["recoilModifier"]
        hip, aimed = rm.get("fireRecoilStrengthMultiplier"), ((rm.get("aimRecoilModifier") or {}).get("shotKickMultiplier") or {}).get("x")
        if hip != 1.0 or aimed != 1.0:
            a["recoil"] = [num(hip), num(aimed)]
        scope = (mod.get("scopeAttachmentParams") or {}).get("scopeType")
        if scope and scope != "None":
            a["scope"] = scope
        if z := mod.get("zeroingParams"):
            a["zero"] = [num(z.get("defaultRange")), num(z.get("maxRange")), num(z.get("rangeIncrement"))]
        out[p.stem] = a
    return out


def gun_rules(rec: Path, gun_ids: list[str], att: dict[str, dict]) -> dict[str, dict]:
    index = {p.stem: p for p in (rec / "entities/scitem/weapons").rglob("*.json")}
    out = {}
    for gid in gun_ids:
        p = index.get(gid)
        if not p:
            continue
        c = comps(p)
        g: dict = {}
        ports = {}
        for port in (c.get("SItemPortContainerComponentParams") or {}).get("Ports") or []:
            if port.get("Name") in PORTS:
                e = [port["MinSize"], port["MaxSize"]]
                if req := (port.get("RequiredPortTags") or "").split():
                    e.append(req)
                ports[PORTS[port["Name"]][0]] = e
        if ports:
            g["ports"] = ports
        dflt = {}
        for e in ((c.get("SEntityComponentDefaultLoadoutParams") or {}).get("loadout") or {}).get("entries") or []:
            cn = (e.get("entityClassName") or "").lower()
            if e.get("itemPortName") in PORTS and cn in att and PORTS[e["itemPortName"]][0] in ports:
                dflt[PORTS[e["itemPortName"]][0]] = cn
        if dflt:
            g["def"] = dflt
        w = c.get("SCItemWeaponComponentParams") or {}
        aim = w.get("aimAction") or {}
        if aim.get("zoomScale") is not None:
            g["zoom"], g["zoomTime"] = num(aim["zoomScale"]), num(aim.get("zoomTime"))
        modes = {}
        for fa in w.get("fireActions") or []:
            lp = find(fa, "launchParams") if fa else None
            if not lp or not fa.get("name") or fa["name"] in modes:
                continue
            m = {"sound": num(lp.get("soundRadius")), "cost": lp.get("ammoCost")}
            if (sp := lp.get("spreadParams")) and sp.get("firstAttack") is not None:
                m["first"] = num(sp["firstAttack"])
            modes[fa["name"]] = m
        if modes:
            g["modes"] = modes
        if g:
            out[gid] = g
    return out


def magazines(rec: Path) -> dict[str, dict]:
    out = {}
    for p in sorted((rec / "entities/scitem/weapons/magazines").rglob("*.json")):
        c = comps(p)
        n, m = (c.get("SAmmoContainerComponentParams") or {}).get("maxAmmoCount"), mass_of(c)
        if n and m is not None:
            out[p.stem] = {"mass": m, "n": n}
    return out


def belt_items(rec: Path, data: Path) -> dict[str, dict]:
    out = {}
    names = {stem(c["recordName"]): c["name"] for c in load(data / "game-consumables.json").get("consumables", []) if c.get("name") and c.get("recordName")}
    tags = {i["className"].lower(): i["name"] for i in load(data / "game-item-tags.json").get("items", []) if i.get("name") and i.get("className")}
    for p in sorted((rec / "entities/scitem/weapons/throwable").glob("*.json")):
        m = mass_of(comps(p))
        if m is not None and p.stem in tags and "template" not in p.stem:
            out[p.stem] = {"name": tags[p.stem], "kind": "grenade", "mass": m}
    for p in sorted((rec / "entities/scitem/consumables").glob("crlf_consumable_*.json")):
        m = mass_of(comps(p))
        if m is not None and p.stem in names and "_ea_" not in p.stem:
            out[p.stem] = {"name": names[p.stem], "kind": "pen", "mass": m}
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--channel", choices=sorted(CHANNELS), default="live")
    args = ap.parse_args()
    data_dir, out_name, label = CHANNELS[args.channel]
    data, out = GAMEDATA / data_dir, ROOT / "public" / out_name
    kit_file = ROOT / "public" / ("kit.json" if args.channel == "live" else "kit-ptu.json")
    if not kit_file.exists():
        raise SystemExit(f"missing {kit_file.name} — run scripts/build_kit.py --channel {args.channel} first")
    kit = load(kit_file)
    build = kit["build"]
    rec = records_for(args.channel, build)
    names = {i["className"].lower(): i["name"] for i in load(data / "game-item-tags.json").get("items", [])
             if i.get("type") == "WeaponAttachment" and i.get("name") and i.get("className")}
    att = attachments(rec, names)
    doc = {"channel": args.channel, "build": build, "health": health(rec), "move": move(rec), "cover": cover(rec, kit["armor"]),
           "att": att, "guns": gun_rules(rec, [g["id"] for g in kit["guns"]], att), "mags": magazines(rec), "items": belt_items(rec, data)}
    out.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{out.relative_to(ROOT)}: {len(att)} attachments, {len(doc['guns'])} weapons with rules, {len(doc['cover'])} cover exceptions, "
          f"{len(doc['mags'])} magazines, {len(doc['items'])} belt items, {out.stat().st_size // 1024} KB ({label} {build})")


if __name__ == "__main__":
    main()
