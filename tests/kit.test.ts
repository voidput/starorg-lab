// FPS kit model and data checks (phase 1, armour sheet). Run: node --no-warnings tests/kit.test.ts
import { readFileSync } from "node:fs";
import { decodeKitData, environment, gunFits, massBreakdown, protection, takenOneHit, ZONES, type KitData, type Worn } from "../src/kitmodel.ts";
import { exampleKit, gunsOf, wornOf } from "../src/kit/state.ts";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const near = (a: number, b: number, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

const index = read("kit-channels.json") as { id: string; file: string; build: string }[];
ok(Array.isArray(index) && index.some((c) => c.id === "live") && index.some((c) => c.id === "ptu"), "kit-channels.json lists LIVE and PTU");

for (const c of index) {
  const d = read(c.file) as KitData;
  const db = decodeKitData(d);
  const f = c.file;
  ok(d.build === c.build && d.channel === c.id, `${f}: build ${d.build} matches the channel index`);
  ok(db.armor.length > 2000 && db.weapons.length > 300, `${f}: ${db.armor.length} armour pieces, ${db.weapons.length} weapons`);
  ok(db.armor.length === d.armor.length, `${f}: every row decodes`);
  ok(db.armorById.size === db.armor.length && db.weaponById.size === db.weapons.length, `${f}: ids unique`);
  ok(db.armor.every((a) => a.profile || a.slot === "backpack"), `${f}: every armour row resolves a profile or is a backpack`);
  ok(db.armor.filter((a) => a.slot === "backpack").every((a) => !a.profile), `${f}: backpacks carry no resistance`);
  ok(db.weapons.filter((w) => w.modes.some((m) => m.alpha)).every((w) => w.ammo?.damage && Object.keys(w.ammo.damage).length > 0), `${f}: every weapon with alpha has ammo damage`);
  ok(db.weapons.every((w) => typeof w.mass === "number"), `${f}: every weapon has a mass`);
  ok(db.armor.every((a) => a.id === a.id.toLowerCase()) && db.weapons.every((w) => w.id === w.id.toLowerCase()), `${f}: ids are lower-case record short names`);
  ok(readFileSync(new URL(`../public/${f}`, import.meta.url)).length < 600 * 1024, `${f}: under the 600 KB budget`);
  const p = (id: string) => db.profiles.find((x) => x.id === id)!;
  ok(p("HeavyArmor").res.physical![0] === 0.6 && p("UndersuitArmor").res.physical![0] === 0.95 && p("LightArmor").res.physical![0] === 0.8 && p("MediumArmor").res.physical![0] === 0.7,
    `${f}: profile multipliers heavy 0.6 / medium 0.7 / light 0.8 / undersuit 0.95`);

  // the example kit resolves completely on both channels
  const ex = exampleKit(c.id), worn = wornOf(db, ex), guns = gunsOf(db, ex);
  ok(Object.keys(worn).length === 5 && Object.keys(guns).length === 2, `${f}: example kit resolves (5 pieces, 2 weapons)`);

  // worked check (fps-kit-lab Model): 12 physical into a heavy torso over an undersuit: 12 x 0.6 x 0.95 = 6.84
  const pr = protection(worn, "multiply");
  ok(near(pr.torso.physical.through, 0.57) && near(12 * pr.torso.physical.through, 6.84), `${f}: heavy core over undersuit lets 0.57 through (12 -> 6.84)`);
  ok(near(pr.head.physical.through, 0.6), `${f}: heavy helmet alone on the head: 0.6 (undersuit does not reach the head, M1)`);
  ok(near(pr.torso.stun.through, 0.4 * 0.9), `${f}: stun through heavy (0.4) over undersuit (0.9) = 0.36`);
  const po = protection(worn, "outer");
  ok(near(po.torso.physical.through, 0.6) && po.torso.physical.layers.find((l) => l.slot === "undersuit")?.used === false, `${f}: M2 outer piece only: 0.6, undersuit listed but not counted`);
  const under = protection({ undersuit: worn.undersuit }, "outer");
  ok(near(under.arms.energy.through, 0.95) && under.head.energy.through === 1, `${f}: undersuit alone counts under "outer" too; head bare = 1`);
  const naked = protection({});
  ok(ZONES.every((z) => naked[z].physical.through === 1 && naked[z].physical.layers.length === 0), `${f}: nothing worn lets everything through`);

  // damageCap 45 on SuperHeavy (biochemical 10)
  const sh = db.armor.find((a) => a.slot === "helmet" && a.profile?.id === "SuperHeavyArmor")!;
  const ps = protection({ helmet: sh });
  ok(ps.head.physical.cap === 45 && ps.head.biochemical.cap === 10 && near(ps.head.physical.through, 0.125), `${f}: ${sh.name}: physical x0.125 capped at 45, biochemical cap 10`);
  ok(takenOneHit(1000, ps.head.physical) === 45 && near(takenOneHit(100, ps.head.physical), 12.5), `${f}: cap applies after the multiplier (1000 -> 45, 100 -> 12.5)`);

  // environment: weakest piece vs widest envelope, sums
  const ew = environment(worn, "weakest"), ewd = environment(worn, "widest");
  ok(ew.tMin === -30 && ew.tMax === 60 && ewd.tMin === -70 && ewd.tMax === 100, `${f}: example kit temperature weakest -30..60, widest -70..100`);
  ok(ew.radCap === 15200 + 4 * 26800 && ew.storage === 10500 + 6500, `${f}: radiation capacity ${ew.radCap} and storage ${ew.storage} µSCU are sums`);
  ok(environment({}).tMin === null && environment({}).radCap === null, `${f}: nothing worn: no figures`);

  // mass: total equals the breakdown
  const m = massBreakdown(worn, guns, 3);
  ok(m.rows.length === 8 && near(m.total, m.rows.reduce((a, r) => a + (r.mass ?? 0), 0)) && m.missing === 0, `${f}: mass ${m.total} = sum of ${m.rows.length} rows`);
  ok(near(m.total, Object.values(worn).reduce((a, x) => a + (x.mass ?? 0), 0) + 2.65 + 1.4 + 3), `${f}: armour + P4-AR 2.65 + Arclight 1.4 + 3 free`);

  // weapon slot rule
  const rifle = db.weaponById.get("behr_rifle_ballistic_01")!, pistol = db.weaponById.get("klwe_pistol_energy_01")!;
  ok(gunFits(rifle, "primary") && !gunFits(rifle, "sidearm") && gunFits(pistol, "sidearm") && !gunFits(pistol, "primary"), `${f}: rifle = primary/secondary, pistol = sidearm`);
}

// layer rule both ways on a hand-made pair (M2)
{
  const prof = (id: string, m: number, cap?: number) => ({ id, res: { physical: (cap != null ? [m, cap] : [m]) as [number] | [number, number] } });
  const piece = (slot: string, p: ReturnType<typeof prof>) => ({ id: slot, name: slot, slot, weight: null, mfr: null, mass: 1, profile: p, tMin: null, tMax: null, radCap: null, radDiss: null, storage: null });
  const w = { undersuit: piece("undersuit", prof("U", 0.5, 30)), core: piece("core", prof("C", 0.4, 20)) } as unknown as Worn;
  ok(near(protection(w, "multiply").torso.physical.through, 0.2) && protection(w, "multiply").torso.physical.cap === 20, "multiply: 0.5 x 0.4, lowest cap 20");
  ok(near(protection(w, "outer").torso.physical.through, 0.4) && protection(w, "outer").torso.physical.cap === 20 && near(protection(w, "outer").arms.physical.through, 0.5) && protection(w, "outer").arms.physical.cap === 30,
    "outer: core alone on the torso, undersuit still on the arms with its own cap");
}
if (process.exitCode) console.error("kit: failures"); else console.log("kit: all ok");

// ---- rules from raw records: speed steps, tiers, crafted quality (public/kit-rules*.json)
{
  const { decodeKitRules, modAt, craftAt, craftedMult, protectionCrafted, wornCrafted, speedAt, loadMass, massTiers, referenceSets, swaps, classOf } = await import("../src/kitmodel.ts");
  const { craftOf } = await import("../src/kit/state.ts");
  const { withCraft, craftQ } = await import("../src/kit/schema.ts");

  // M20: factor at a quality
  ok(near(modAt([[0, 1000, 0.9, 1.1]], 500), 1) && near(modAt([[0, 1000, 0.9, 1.1]], 0), 0.9) && near(modAt([[0, 1000, 0.9, 1.1]], 1000), 1.1), "modAt: 0-1000 0.9..1.1 gives 0.9 / 1 / 1.1 at 0 / 500 / 1000");
  ok(near(modAt([[500, 1000, 1, 1.2]], 200), 1) && near(modAt([[500, 1000, 1, 1.2]], 750), 1.1), "modAt: below a range that starts at 500 = its start value");
  const two: [number, number, number, number][] = [[0, 499, 0.85, 1], [500, 1000, 1, 1.15]];
  ok(near(modAt(two, 499.5), 1) && near(modAt(two, 0), 0.85) && near(modAt(two, 1000), 1.15), "modAt: two ranges, the 499 to 500 gap reads the nearest end");
  ok(modAt([], 900) === 1, "modAt: an empty range list (the records' null) = x1");
  ok(near(modAt([[0, 1000, 1.2, 0.8]], 1000), 0.8), "modAt: a falling range (recoil) falls");
  // M22
  ok(near(craftedMult(0.6, 1.1), 0.56) && near(craftedMult(0.6, 0.9), 0.64) && near(craftedMult(0.6, 1.1, "through"), 0.6 / 1.1), "craftedMult: 0.6 at x1.1 = 0.56 (blocked share) or 0.545 (let-through)");
  ok(craftedMult(0.6, 9) === 0 && craftedMult(0.6, 0) === 1, "craftedMult: kept inside 0..1");
  // M11
  const live: [number, number][] = [[15, 0.95], [25, 0.9], [35, 0.85]];
  ok(speedAt(live, 14).factor === 1 && speedAt(live, 14).up === null && near(speedAt(live, 14).down!.gap, 1), "speedAt: 14 is full speed, 1 from the first step");
  ok(speedAt(live, 15).factor === 0.95 && speedAt(live, 24.9).factor === 0.95 && speedAt(live, 25).factor === 0.9, "speedAt: 15 / 24.9 / 25 -> 0.95 / 0.95 / 0.90");
  ok(near(speedAt(live, 27).up!.shed, 2) && speedAt(live, 27).up!.factor === 0.95 && near(speedAt(live, 27).down!.gap, 8), "speedAt: 27 sheds more than 2 for 0.95, 8 more for 0.85");
  ok(speedAt(live, 99).down === null && speedAt(live, 99).factor === 0.85, "speedAt: past the last step keeps its factor, no next step");

  for (const c of index) {
    const f = c.file.replace(/^kit/, "kit-rules");
    const db = decodeKitData(read(c.file) as KitData);
    const rules = decodeKitRules(read(f));
    ok(rules.speed.length >= 10 && rules.speed.every((s, i, a) => i === 0 || (s[0] > a[i - 1][0] && s[1] < a[i - 1][1])), `${f}: ${rules.speed.length} speed steps, rising weight, falling factor`);
    ok(rules.craft.size > 900 && [...rules.craft.keys()].every((id) => db.armorById.has(id) || db.weaponById.has(id)), `${f}: ${rules.craft.size} craftable items, every one an item of ${c.file}`);
    ok(readFileSync(new URL(`../public/${f}`, import.meta.url)).length < 300 * 1024, `${f}: under 300 KB`);
    const props = new Set([...rules.craft.values()].flatMap((e) => e.slots.flatMap((s) => s.mods.map((m) => m.prop))));
    ok(![...props].some((p) => /mass|weight/.test(p)), `${f}: no crafting property is a mass`);

    // tiers are a recount of the rows
    const tiers = massTiers(db);
    const heavyCore = tiers.find((t) => t.slot === "core" && t.cls === "Heavy")!;
    const cores = db.armor.filter((a) => a.slot === "core" && classOf(a) === "Heavy");
    ok(heavyCore.n === cores.length && heavyCore.min === Math.min(...cores.map((a) => a.mass!)) && heavyCore.max === Math.max(...cores.map((a) => a.mass!)), `${f}: heavy core tier counts ${heavyCore.n} pieces, mass ${heavyCore.min}..${heavyCore.max}`);
    ok(tiers.filter((t) => t.kind === "armor").reduce((a, t) => a + t.n, 0) === db.armor.filter((a) => a.mass != null).length, `${f}: armour tiers cover every piece with a mass`);
    ok(tiers.filter((t) => t.kind === "gun").reduce((a, t) => a + t.n, 0) === db.weapons.length, `${f}: gun tiers cover every weapon`);
    const refs = referenceSets(tiers);
    ok(refs.length === 3 && refs[0].mass < refs[1].mass && refs[1].mass < refs[2].mass, `${f}: light < medium < heavy set (${refs.map((r) => r.mass).join(" / ")})`);

    // the example kit on the ladder
    const ex = exampleKit(c.id), worn = wornOf(db, ex), guns = gunsOf(db, ex);
    const mb = massBreakdown(worn, guns, 0);
    ok(near(loadMass(mb.rows, "all"), mb.total) && near(loadMass(mb.rows, "carried"), guns.primary!.mass! + guns.sidearm!.mass!), `${f}: load = everything, or the two weapons only`);
    const sp = speedAt(rules.speed, mb.total);
    ok(sp.factor < 1 && sp.at != null && sp.at <= mb.total && (!sp.down || sp.down.at > mb.total), `${f}: example kit (${+mb.total.toFixed(2)}) stands on the step at ${sp.at}: ${sp.factor}`);
    const sw = swaps(db, tiers, worn, guns, rules.speed, mb.total, "all");
    ok(sw.every((s) => s.saves > 0 && speedAt(rules.speed, mb.total - s.saves).factor === s.factor && s.factor > sp.factor), `${f}: every listed swap (${sw.length}) alone moves the kit a step up`);
    ok(swaps(db, tiers, worn, guns, rules.speed, loadMass(mb.rows, "carried"), "carried").every((s) => s.slot === "primary" || s.slot === "secondary" || s.slot === "sidearm"), `${f}: with carried-only weight no armour swap is offered`);

    // crafted: heavy core, one mitigation slot 0.85..1.15 (record), quality 1000 and 0
    const core = rules.craft.get("cds_armor_heavy_core_01_01_01")!;
    ok(!!core && core.slots.some((s) => s.mods.some((m) => m.prop === "armor_damagemitigation")), `${f}: the ADP-mk4 heavy core has a blueprint with a damage mitigation slot`);
    const m1000 = craftAt(core, 1000).factors.armor_damagemitigation, m0 = craftAt(core, 0).factors.armor_damagemitigation;
    ok(near(craftAt(core, 500).factors.armor_damagemitigation, 1) && m1000 > 1 && m0 < 1, `${f}: core mitigation x${m0} / x1 / x${m1000} at quality 0 / 500 / 1000`);
    let kit = withCraft(ex, "core", 1000);
    ok(craftQ(kit, "core") === 1000 && craftQ(kit, "helmet") === null, `${f}: only the core is crafted`);
    const cf = craftOf(db, rules, kit, "multiply");
    const pc = protectionCrafted(worn, "multiply", cf, "blocked");
    ok(near(pc.torso.physical.through, (1 - 0.4 * m1000) * 0.95) && near(pc.head.physical.through, 0.6), `${f}: crafted core at 1000: torso lets ${+pc.torso.physical.through.toFixed(4)} through, head unchanged`);
    ok(near(protectionCrafted(worn, "multiply", {}, "blocked").torso.physical.through, 0.57), `${f}: nothing crafted = the stock table`);
    const wc = wornCrafted(worn, craftOf(db, rules, withCraft(ex, "core", 1000), "multiply"));
    const tf = craftAt(core, 1000).factors;
    ok(near(wc.core!.tMax!, worn.core!.tMax! * (tf.armor_temperaturemax ?? 1)) && wc.core!.mass === worn.core!.mass && wc.helmet === worn.helmet, `${f}: crafted core widens its temperature range, mass unchanged, other pieces untouched`);
    // a gun: damage and fire rate factors; recoil falls with quality
    const gun = rules.craft.get("behr_rifle_ballistic_01")!;
    const g = craftAt(gun, 1000).factors;
    ok(g.weapon_damage > 1 && g.weapon_firerate > 1 && g.weapon_recoil_kick < 1, `${f}: P4-AR at 1000: damage x${g.weapon_damage}, fire rate x${g.weapon_firerate}, recoil kick x${+g.weapon_recoil_kick.toFixed(4)}`);
    ok(near(craftAt(gun, 1000, "average").factors.weapon_recoil_kick, 0.8) && near(g.weapon_recoil_kick, 0.64), `${f}: recoil on two crafting slots multiplies (0.64) or averages (0.8)`);
    // an item without a blueprint ignores its quality
    const noBp = db.armor.find((a) => a.slot === "helmet" && !rules.craft.has(a.id))!;
    ok(!craftOf(db, rules, withCraft({ v: 1, ch: c.id, armor: { helmet: noBp.id } }, "helmet", 800), "multiply").helmet, `${f}: a quality on an item without a blueprint is ignored`);
    ok(Object.keys(craftOf(db, null, kit, "multiply")).length === 0, `${f}: no rules file = nothing crafted`);
  }

  // x.craft: shape, `all`, unknown fields kept
  const k0 = { v: 1 as const, ch: "live", armor: { core: "a", helmet: "b" }, x: { craft: { all: 700, qs: { core: { Casing: 900 } } }, other: 1 } };
  ok(craftQ(k0, "core") === 700 && craftQ(k0, "legs") === 700, "craftQ: `all` covers a slot without its own value");
  const k1 = withCraft(k0, "core", null);
  const c1 = (k1.x as { craft: { q: Record<string, number>; all?: number; qs: unknown } }).craft;
  ok(craftQ(k1, "core") === null && craftQ(k1, "helmet") === 700 && c1.all === undefined && !!c1.qs && (k1.x as { other: number }).other === 1, "withCraft: clearing one slot writes `all` out to the filled slots and keeps unknown fields");
  ok(craftQ(withCraft(k0, "core", 1234.6), "core") === 1000 && craftQ(withCraft(k0, "core", -5), "core") === 0, "withCraft: quality kept inside 0..1000");
  ok(withCraft(withCraft({ v: 1, ch: "live" }, "core", 500), "core", null).x === undefined, "withCraft: the last quality removed leaves no x");
}
