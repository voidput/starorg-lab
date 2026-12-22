// RRR calculator (src/rrr/model.ts): supply lines, the plan against a hold, the URL, and the baked files.
// Run: node --no-warnings tests/rrr.test.ts
import { readFileSync } from "node:fs";
import { AMMO_SIZES, boxesFor, boxText, lineBoxes, cleanFleet, cleanLoad, DEFAULT, loadOf, ownPlan, fitsIn, isFighter, linesFor, MAX_MIS, missileLines, serviceable, parseState, plan, scu, toQuery, yields, type RrrData } from "../src/rrr/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const d: RrrData = {
  channel: "live", build: "t",
  rules: { service: "S", commodity: "RMC", hpPerUnit: 2000, decoysPerScu: 2000, noisePerScu: 2000, missileScu: { "2": 0.25, "3": 1, "9": 10 } },
  carriers: [{ id: "C", name: "Carrier", cargo: 100 }],
  ships: [
    { id: "A", name: "A", hp: 4000, fuel: 2, qt: 1, decoys: 40, noise: 10, decoyScu: 0.02, noiseScu: 0.005, missiles: [[2, 4, 1], [3, 2, 2]], rounds: 1000, roundsScu: 0.5, ammo: [[1, 600, 0.1], [3, 400, 0.4]] },
    { id: "B", name: "B", hp: 10000, fuel: 5, qt: 2, decoys: 0, noise: 0, decoyScu: 0, noiseScu: 0, missiles: [], rounds: 0, roundsScu: 0, ammo: [] },
  ],
};
const full = { dmg: 1, fuel: 1, ord: 1, services: 1, unit: "scu" as const, mis: 0 };

// ---- lines ----
const one = linesFor(d, [["A", 1]], full), by = (k: string) => one.find((l) => l.key === k)!;
ok(near(by("rmc").qty, 2) && near(by("rmc").scu, 2), "RMC: hull health ÷ health per unit, 1 unit = 1 SCU");
ok(near(linesFor(d, [["A", 1]], { ...full, unit: "cscu" }).find((l) => l.key === "rmc")!.scu, 0.02), "RMC in cSCU: a hundredth of the SCU");
ok(near(by("fuel").scu, 2) && near(by("qt").scu, 1), "fuel: tank SCU");
ok(near(by("decoys").qty, 40) && near(by("decoys").scu, 0.02) && near(by("noise").scu, 0.005), "countermeasures: rounds and their SCU");
ok(!one.some((l) => l.key.startsWith("m")), "a ship's stock missiles are not read");
ok(near(by("a1").qty, 600) && near(by("a1").scu, 0.1) && near(by("a3").qty, 400) && near(by("a3").scu, 0.4) && !one.some((l) => l.key === "rounds"), "ballistic ammo: one line per size, no lump line");
const two = linesFor({ ...d, ships: [d.ships[0], { ...d.ships[0], id: "A2", ammo: [[3, 100, 0.1], [5, 10, 1]] }] }, [["A", 1], ["A2", 2]], full);
ok(near(two.find((l) => l.key === "a3")!.qty, 600) && near(two.find((l) => l.key === "a3")!.scu, 0.6) && near(two.find((l) => l.key === "a5")!.scu, 2) && two.map((l) => l.key).filter((x) => /^a\d/.test(x)).join() === "a1,a3,a5", "ballistic ammo: sizes add up across ships, in size order");
const old = { ...d, ships: [{ ...d.ships[0], ammo: undefined }] };
ok(near(linesFor(old, [["A", 1]], full).find((l) => l.key === "rounds")!.qty, 1000) && !linesFor(old, [["A", 1]], full).some((l) => /^a\d/.test(l.key)), "a bake without the split keeps one ballistic line");
const half = linesFor(d, [["A", 2]], { ...full, dmg: 0.5, fuel: 0.25, ord: 0.5 }), h = (k: string) => half.find((l) => l.key === k)!;
ok(near(h("rmc").scu, 2) && near(h("fuel").scu, 1) && near(h("a1").scu, 0.1) && near(h("a3").qty, 400), "count and the three shares scale their own lines");
ok(!linesFor(d, [["B", 1]], full).some((l) => /^[am]\d/.test(l.key) || l.key === "decoys" || l.key === "rounds"), "a ship with no ordnance gets no ordnance lines");
ok(linesFor(d, [["nope", 3]], full).every((l) => l.scu === 0), "unknown ship ids add nothing");
// ---- missile stock ----
const ms = missileLines(d.rules, 4);
ok(ms.length === 2 && near(ms[0].qty, 4) && near(ms[0].scu, 1) && near(ms[1].scu, 4), "missile stock: the same count of each size the files give a volume for; sizes above 4 left out");
ok(missileLines(d.rules, 0).length === 0 && missileLines(d.rules, -3).length === 0 && missileLines(d.rules, 1e9)[0].qty === MAX_MIS, "missile stock: none at 0, capped");

// ---- plan ----
const once = one.reduce((a, l) => a + l.scu, 0);
ok(near(once, 2 + 2 + 1 + 0.02 + 0.005 + 0.5), "one service of A adds up");
const p = plan(d, [["A", 1]], { ...full, services: 3 }, 100);
ok(near(p.once, once) && near(p.total, once * 3) && near(p.free, 100 - once * 3) && p.covers === Math.floor(100 / once), "plan: total, free, whole services covered");
ok(near(p.lines.reduce((a, l) => a + l.share, 0), p.total / 100), "shares of the hold add up to the load");
const tight = plan(d, [["A", 4], ["B", 4]], full, 20);
ok(tight.free < 0 && tight.covers === 0, "a load bigger than the hold: negative free, covers 0");
ok(plan(d, [], full, 100).covers === Infinity && plan(d, [], full, 100).total === 0, "empty fleet: nothing to load");
ok(plan(d, [["A", 1]], { ...full, services: 0 }, 100).total === once, "services below 1 count as 1");
const pm = plan(d, [["A", 1]], { ...full, services: 3, mis: 4 }, 100);
ok(near(pm.stock, 5) && near(pm.total, once * 3 + 5) && pm.covers === Math.floor(95 / once) && near(pm.lines.find((l) => l.key === "m3")!.qty, 4), "plan: the missile stock is loaded once, not per service, and comes off the hold first");
ok(pm.lines.findIndex((l) => l.key === "m2") < pm.lines.findIndex((l) => l.key === "a1"), "plan: missile lines sit before the rounds");
ok(plan(d, [], { ...full, mis: 4 }, 100).total === 0, "empty fleet: no missile stock either");

// ---- yields ----
const y = yields(d.rules, "scu");
ok(y[0].per === 2000 && yields(d.rules, "cscu")[0].per === 200000, "yield: hull health per SCU of RMC follows the unit");
ok(near(y.find((x) => x.label === "Missiles S2")!.per, 4) && near(y.find((x) => x.label === "Missiles S3")!.per, 1) && !y.some((x) => x.label === "Missiles S9"), "yield: missiles per SCU, stocked sizes only");

// ---- URL ----
// ---- a load set by hand ----
{
  const o = ownPlan(d, [["A", 1]], { ...full, mis: 2 }, { rmc: 5, fuel: 3, qt: 4 }, 100), l = (k: string) => o.lines.find((x) => x.key === k)!;
  ok(near(l("rmc").lasts!, 2.5) && near(l("fuel").lasts!, 1.5) && near(l("qt").lasts!, 4), "own load: each line lasts its SCU over one service's need");
  ok(l("decoys").lasts === 0 && o.covers === 0 && o.first === "decoys", "own load: a line the fleet draws on but none aboard covers nothing");
  const o2 = ownPlan(d, [["A", 1]], { ...full, mis: 2 }, { rmc: 5, fuel: 3, qt: 4, decoys: 1, noise: 1, a1: 1, a3: 1 }, 100);
  ok(o2.covers === 1 && o2.first === "fuel", "own load: whole services, and the line that runs out first");
  ok(near(o2.total, 16 + 2 * 0.25 + 2 * 1) && near(o2.free, 100 - 18.5), "own load: total is what is aboard plus the missile stock");
  ok(near(o2.lines.find((x) => x.key === "decoys")!.qty, 2000) && near(o2.lines.find((x) => x.key === "a1")!.qty, 6000) && near(o2.lines.find((x) => x.key === "a3")!.qty, 1000), "own load: SCU aboard as rounds, at each size's own rate");
  ok(o.lines.map((x) => x.key).join() === "rmc,fuel,qt,decoys,noise,a1,a3,m2,m3" && l("a1").lasts === 0, "own load: a ballistic line for each size the fleet draws on, none for the rest");
  const stray = ownPlan(d, [["B", 1]], full, { a5: 2, rounds: 3 }, 100);
  ok(stray.lines.map((x) => x.key).join() === "rmc,fuel,qt,decoys,noise,a5,rounds" && stray.lines.find((x) => x.key === "a5")!.lasts === null && near(stray.total, 5), "own load: a size or an old lump amount aboard that the fleet does not use still shows and counts");
  ok(ownPlan(old, [["A", 1]], full, { rounds: 1 }, 100).lines.some((x) => x.key === "rounds" && near(x.lasts!, 2)), "own load: an old bake keeps the one ballistic line");
  ok(toQuery({ ...DEFAULT, own: true, load: { a3: 2, a1: 1 } }) === "own=1&load=a1:1,a3:2" && parseState("?load=a3:2,a99:4,rounds:1").load.a3 === 2 && !("a99" in parseState("?load=a99:4").load), "own load: ballistic sizes in the URL");
  const b = ownPlan(d, [["B", 1]], full, { rmc: 10, decoys: 3 }, 100);
  ok(b.lines.find((x) => x.key === "decoys")!.lasts === null && b.first === "fuel" && b.covers === 0, "own load: a line the fleet takes none of does not limit");
  const none = ownPlan(d, [], full, { rmc: 10 }, 100);
  ok(none.covers === Infinity && none.first === null && near(none.total, 10), "own load: no fleet, nothing to cover");
  const half = ownPlan(d, [["A", 1]], { ...full, dmg: 0.5 }, { rmc: 5 }, 100);
  ok(near(half.lines[0].lasts!, 5), "own load: lighter damage, the same load lasts longer");
  ok(near(ownPlan(d, [["A", 1]], { ...full, unit: "cscu" }, { rmc: 1 }, 100).lines[0].lasts!, 50) , "own load: RMC in cSCU");
  const lo = loadOf(plan(d, [["A", 1]], { ...full, mis: 2 }, 100));
  ok(lo.rmc === 2 && lo.fuel === 2 && lo.qt === 1 && lo.decoys === 1 && lo.a1 === 1 && lo.a3 === 1 && !("rounds" in lo) && !("m2" in lo), "load of a plan: whole SCU, rounded up, no missile lines");
  ok(ownPlan(d, [["A", 1]], full, lo, 100).covers === 1, "load of a plan covers that plan");
  ok(JSON.stringify(cleanLoad({ rmc: "7", fuel: -1, qt: NaN, junk: 3, noise: 1e9 })) === JSON.stringify({ rmc: 7, noise: 1e6 }) && JSON.stringify(cleanLoad(null)) === "{}", "clean load: known lines, positive, capped");
  ok(boxText(boxesFor(40)) === "1 × 32 + 1 × 8" && boxText(boxesFor(6)) === "1 × 4 + 1 × 2" && boxText(boxesFor(5.2)) === "1 × 4 + 1 × 2", "boxes: fewest boxes, a part SCU rounds up");
  ok(boxText(boxesFor(48)) === "1 × 32 + 1 × 16" && boxText(boxesFor(48, 24)) === "2 × 24" && boxText(boxesFor(40, 24)) === "1 × 24 + 1 × 16" && boxText(boxesFor(40, 8)) === "5 × 8", "boxes: none larger than the cap");
  ok(boxText(lineBoxes({ key: "m2", scu: 2.21 }, 8)) === "1 × 2 + 1 × 1" && lineBoxes({ key: "m3", scu: 9 }, 8).length === 0 && boxText(lineBoxes({ key: "fuel", scu: 40 }, 8)) === "5 × 8", "boxes: S1 and S2 missiles go in boxes, larger ride loose");
  ok(boxesFor(0).length === 0 && boxesFor(NaN).length === 0 && boxesFor(-3).length === 0, "boxes: nothing to pack");
  for (const cap of [8, 16, 24, 32]) for (const v of [1, 7, 23, 47, 95, 200, 577, 100000]) ok(boxesFor(v, cap).reduce((a, [z, c]) => a + z * c, 0) === v && boxesFor(v, cap).every(([z]) => z <= cap), `boxes: ${v} SCU in boxes up to ${cap} adds up`);
  ok(parseState("?box=16").box === 16 && parseState("?box=5").box === 8 && parseState("").box === 8 && toQuery({ ...DEFAULT, box: 32 }) === "box=32", "largest box: in the URL");
  const q = toQuery({ ...DEFAULT, own: true, load: { rmc: 50, qt: 2.5 } });
  ok(q === "own=1&load=rmc:50,qt:2.5", "own load: in the URL");
  const back = parseState("?" + q);
  ok(back.own && back.load.rmc === 50 && back.load.qt === 2.5 && !parseState("").own, "own load: read back");
  ok(parseState("", { load: { fuel: 9 } }).load.fuel === 9 && parseState("?load=rmc:1", { load: { fuel: 9 } }).load.fuel === undefined, "own load: saved load, the URL wins");
  ok(JSON.stringify(parseState("?load=x,rmc:abc,:4,fuel:3:9").load) === "{}" || parseState("?load=x,rmc:abc,:4,fuel:3:9").load.fuel === 3, "own load: junk in the URL");
}

ok(toQuery(DEFAULT) === "", "default state: empty query");
const st = { ...DEFAULT, channel: "ptu", carrier: "AEGS_Idris_M", cap: 900, fleet: [["AEGS_Gladius", 4], ["ANVL_F7A_Mk2", 2]] as [string, number][], dmg: 0.75, fuel: 0.5, ord: 0.25, services: 3, unit: "cscu" as const, mis: 20 };
const back = parseState("?" + toQuery(st));
ok(JSON.stringify(back) === JSON.stringify(st), "state survives the URL");
ok(toQuery(st).includes("fleet=AEGS_Gladius:4,ANVL_F7A_Mk2:2"), "fleet reads as id:count in the link");
ok(JSON.stringify(cleanFleet([["A", 2], ["A", 3], ["bad id!", 1], ["B", 0], ["C", 1e9], "x"])) === JSON.stringify([["A", 5], ["C", 99]]), "cleanFleet merges, drops junk, caps counts");
const junk = parseState("?dmg=900&fuel=x&n=-4&cap=-1&unit=zz&fleet=,:,A:abc");
ok(junk.dmg === 1 && junk.fuel === DEFAULT.fuel && junk.services === 1 && junk.cap === null && junk.unit === "scu" && junk.fleet.length === 0, "junk in the URL falls back");
ok(JSON.stringify(parseState("", { carrier: "X", fleet: [["A", 2]] }).fleet) === '[["A",2]]' && parseState("", { carrier: "X" }).carrier === "X", "saved carrier and fleet are used when the URL has none");
ok(scu(0.248) === "0.25" && scu(12.44) === "12.4" && scu(1374) === "1,374", "scu(): precision by size");

// ---- which ships a carrier is offered ----
{
  const big = { ...d.ships[0], id: "BIG", role: "Carrier", dim: [80, 200, 40] as [number, number, number] };
  const snub = { ...d.ships[0], id: "SNUB", role: "Snub", dim: [10, 15, 4] as [number, number, number] };
  const hauler = { ...d.ships[0], id: "HAUL", role: "Freight", dim: [30, 60, 12] as [number, number, number] };
  const heavy = { ...d.ships[0], id: "HVY", role: "Heavy Fighter", dim: [40, 40, 12] as [number, number, number] };
  ok(isFighter("Light Fighter") && isFighter("Interceptor") && !isFighter("Freight") && !isFighter(undefined), "isFighter: by role");
  ok(fitsIn(snub, big) && !fitsIn(hauler, big) && !fitsIn(snub, undefined) && !fitsIn({ ...snub, dim: [0, 0, 0] }, big) && !fitsIn({ ...snub, dim: undefined }, big), "fitsIn: a quarter of the carrier per axis, false without a box");
  ok(serviceable(snub, big) && serviceable(heavy, big) && !serviceable(hauler, big) && !serviceable(big, big), "serviceable: fits or is a fighter, never the carrier itself");
  ok(parseState("?all=1").all && !parseState("").all && toQuery({ ...DEFAULT, all: true }) === "all=1", "all ships: in the URL");
}

// ---- baked files ----
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const idx = read("rrr-channels.json") as { id: string; file: string; build: string }[];
ok(Array.isArray(idx) && idx.some((c) => c.id === "live" && c.file === "rrr.json"), "channel index lists LIVE rrr.json");
for (const ch of idx) {
  const b = read(ch.file) as RrrData;
  ok(b.channel === ch.id && b.build === ch.build, `${ch.file}: channel + build match the index`);
  ok(b.carriers.length >= 5 && b.carriers.every((c) => c.cargo > 0 && typeof c.name === "string"), `${ch.file}: carriers have a hold`);
  ok(b.ships.length > 100 && new Set(b.ships.map((s) => s.id)).size === b.ships.length, `${ch.file}: ship ids unique`);
  ok(b.rules.hpPerUnit > 0 && b.rules.decoysPerScu > 0 && Object.keys(b.rules.missileScu).length > 3, `${ch.file}: rules present`);
  ok(b.ships.every((s) => Array.isArray(s.missiles) && s.missiles.every((m) => m.length === 3 && m[1] > 0)), `${ch.file}: missile rows are [size, count, SCU]`);
  ok(b.ships.every((s) => Array.isArray(s.ammo) && s.ammo.every((a) => a.length === 3 && AMMO_SIZES.includes(a[0]) && a[1] > 0) && s.ammo.reduce((n, a) => n + a[1], 0) === s.rounds
    && Math.abs(s.ammo.reduce((n, a) => n + a[2], 0) - s.roundsScu) < 1e-3), `${ch.file}: ammunition rows are [size, rounds, SCU] and add up to the ship's rounds`);
  ok(b.ships.filter((s) => s.rounds > 0).length < b.ships.length / 2, `${ch.file}: energy guns are not counted as ballistic rounds`);
  ok(b.ships.filter((s) => Array.isArray(s.dim) && s.dim.every((x) => x > 0)).length >= b.ships.length - 3, `${ch.file}: ships carry a bounding box`);
  const pol = b.ships.find((s) => s.id === "RSI_Polaris"), offered = b.ships.filter((s) => serviceable(s, pol));
  if (pol) ok(offered.length > 60 && offered.length < b.ships.length - 60 && offered.some((s) => s.id === "AEGS_Gladius") && !offered.some((s) => s.id === "AEGS_Idris_M" || s.id === "RSI_Polaris"), `${ch.file}: a Polaris is offered fighters and small craft, not capital ships (${offered.length} of ${b.ships.length})`);
  const gl = b.ships.find((s) => s.id === "AEGS_Gladius");
  if (gl) {
    const pl = plan(b, [["AEGS_Gladius", 4]], { dmg: 1, fuel: 1, ord: 1, services: 1, unit: "scu", mis: 8 }, 96);
    ok(pl.total > 4 * (gl.fuel + gl.qt) && pl.total < 200 && pl.lines.every((l) => isFinite(l.scu) && l.scu >= 0), `${ch.file}: four Gladius make a finite, plausible load (${pl.total.toFixed(1)} SCU)`);
  }
}

if (fails) { console.error(`rrr: ${fails} failed`); process.exit(1); }
console.log("rrr: all ok");
