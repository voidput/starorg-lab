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
