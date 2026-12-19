// Stat functions over a resolved build (src/build/stats.ts) against the dataset's own totals.
// Run: node --no-warnings tests/loadout_stats.test.ts
import { readFileSync } from "node:fs";
import { stockBuild } from "../src/build/codec.ts";
import { itemOf, resolve, type ChannelData } from "../src/build/resolve.ts";
import type { LoadoutData } from "../src/build/schema.ts";
import { bandOf, cooling, defence, offence, powerBudget, quantum, request, signature, tripTime } from "../src/build/stats.ts";
import type { TtkData } from "../src/ttkmodel.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

const cd: ChannelData = { L: read("loadout.json") as LoadoutData, T: read("ttk.json") as TtkData };
const r = resolve(cd, stockBuild("live", "AEGS_Gladius"))!;

// stock Gladius reproduces the dataset totals
const d = defence(cd, r);
// compared with the baked totals, not fixed numbers: they move with the build (6,336 / 1,204 / 3,300 on 4.10; 7,414 / 1,565.2 / 3,036 on 5.0)
const tot = cd.L.ships.find((x) => x.id === "AEGS_Gladius")!.totals!;
ok(d.shield > 0 && d.shield === tot.shieldHealth, `shield pool ${d.shield} = totals.shieldHealth ${tot.shieldHealth}`);
ok(near(d.regen, tot.shieldRegen!), `shield regen ${d.regen} = totals.shieldRegen ${tot.shieldRegen} (full power: top band)`);
ok(d.armor === tot.armorHealth && d.hull === 2350 && d.gens === 2 && d.faces === "Bubble", `armour ${d.armor} = totals.armorHealth, hull 2,350, 2 generators, bubble`);
const p = powerBudget(cd, r);
ok(p.supply === 16, `power supply ${p.supply} = totals.powerOutput 16`);
ok(p.req.wpn === 4 && p.req.shd === 6 && p.req.cool === 6 && p.req.rad === 5 && p.req.qd === 3 && p.req.ls === 1 && p.req.thr === null, "requests: weapons 4 pips, shields 6, coolers 6, radar 5, quantum 3, life support 1, thrusters unknown");

// band lookup on the AllStop (powerMin 1/3 of 3 segments; bands low 1, medium 2, high 3)
const allstop = itemOf(cd.L, "SHLD_GODI_S01_AllStop_SCItem")!;
ok(bandOf(allstop, 0) === 0 && bandOf(allstop, 1) === 0.7 && bandOf(allstop, 2) === 0.85 && bandOf(allstop, 3) === 1, "AllStop bands: 0 off, 1 -> 0.7, 2 -> 0.85, 3 -> 1.0");
ok(bandOf(allstop, 0.5) === 0, "under powerMin × power the item is off");
const cool = itemOf(cd.L, "COOL_AEGS_S01_Bracer_SCItem")!;
ok(request(cool) === 3 && bandOf(cool, 3) === 1, "Bracer asks 3 segments, top band at 3");
ok(bandOf({ power: 2, powerMin: 1 }, 2) === 1 && bandOf({ power: 2, powerMin: 1 }, 1) === 0 && bandOf({}, 0) === 1, "no bands: on at its minimum, nothing asked = always on");
// powerMin is baked to 4 dp (2/3 -> 0.6667): the minimum is whole segments, not 2.0001
const snap = itemOf(cd.L, "COOL_LPLT_S02_ColdSnap_SCItem")!;
ok(!!snap && snap.power === 3 && bandOf(snap, 2) > 0 && bandOf(snap, 1) === 0, `ColdSnap (power 3, powerMin ${snap?.powerMin}): on at 2 segments, off at 1`);
for (const f of ["loadout.json", "loadout-ptu.json"]) {
  const L = read(f) as LoadoutData;
  const offAtMin = Object.values(L.items).flat().filter((it) => it.power && it.powerMin != null && Math.round(it.powerMin * it.power) > 0 && bandOf(it, Math.round(it.powerMin * it.power)) === 0);
  ok(offAtMin.length === 0, `${f}: no item is off at its own minimum segments${offAtMin.length ? `: ${offAtMin.slice(0, 4).map((x) => x.id).join(", ")}` : ""}`);
}
ok(request({ power: 2.2 }, "qd") === 3 && request({ power: 2.2 }, "shd") === 2.2, "quantum drives ask whole segments (rounded up)");

// signature against byStateEstimate, with the known residual pinned
const sg = signature(cd, r);
ok(sg.raw.em === 34329 && sg.raw.ir === 14520, `item sums EM ${sg.raw.em} (guns included), IR ${sg.raw.ir}`);
ok(sg.unattributed?.em === 3600 && sg.unattributed?.ir === 0, "byStateEstimate.Online 37,929 − items 34,329 = 3,600 EM unattributed (thrusters, stealth gap 4); IR 0");
ok(near(sg.em, 34329 * 1.13) && near(sg.ir, 14520 * 1.13), "EM / IR × the armour's 1.13 signal multipliers");
ok(near(sg.cs!.x, 6923 * 1.13) && near(sg.cs!.z, 8654 * 1.13), "cross section per axis × 1.13");
ok(sg.items.reduce((a, x) => a + x.em, 0) === 34329 && sg.items.some((x) => x.key === "gun:hardpoint_gun_nose#1" && x.em === 36), "per-item audit rows add up (the Gatling's 36 EM included)");
ok(signature(cd, r, { emWithPower: true }).raw.em === 34329, "EM with power: no change at full request");
const offRad = resolve(cd, { v: 1, ch: "live", ship: "AEGS_Gladius", off: ["rad:hardpoint_radar"] })!;
ok(signature(cd, offRad).raw.em === 34329 - 1800, "a slot switched off leaves the sum (radar 1,800 EM)");

// offence: listed DPS, missiles apart
const o = offence(cd, r);
const T = cd.T!;
const dps = (id: string) => T.guns.find((g) => g.id === id)!.dps!;
ok(near(o.burst, dps("GATS_BallisticGatling_S3") + 2 * dps("KLWE_LaserRepeater_S3"), 1e-9), `burst DPS ${o.burst.toFixed(1)} = Σ listed DPS`);
ok(o.sustained > 0 && o.sustained <= o.burst && o.pips === 4 && o.guns === 3, `sustained ${o.sustained.toFixed(1)} at 4 weapon pips, 3 guns`);
ok(o.missiles === 6 && o.missileDmg > 0, `6 missiles, ${Math.round(o.missileDmg)} damage listed apart`);

// cooling and quantum
const c = cooling(cd, r);
ok(c.coolers === 2 && c.supply === 2 * (cool.stats?.coolantOutput ?? 0), `coolant supply ${c.supply} (2 Bracers at full power)`);
const q = quantum(cd, r)!;
ok(q.drive === "QDRV_WETK_S01_Beacon_SCItem" && q.tank === 0.6 && near(q.range!, 0.6 / q.fuelReq), "quantum: Beacon, tank 0.6, range = tank ÷ fuel requirement");
const v = 1000, a = 10;
ok(near(tripTime(1e6, v, a), 1e6 / v + v / a), "trip time, long trip: d/v + v/a");
ok(near(tripTime(50000, v, a), 2 * Math.sqrt(50000 / a)), "trip time, short trip (d ≤ v²/a): 2·√(d/a)");
ok(tripTime(0, v, a) === 0 && tripTime(1, 0, a) === 0, "trip time: nothing to travel / no drive = 0");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("loadout stats: all ok");
