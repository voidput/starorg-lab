// RRR calculator (src/rrr/model.ts): supply lines, the plan against a hold, the URL, and the baked files.
// Run: node --no-warnings tests/rrr.test.ts
import { readFileSync } from "node:fs";
import { cleanFleet, DEFAULT, linesFor, parseState, plan, scu, toQuery, yields, type RrrData } from "../src/rrr/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const d: RrrData = {
  channel: "live", build: "t",
  rules: { service: "S", commodity: "RMC", hpPerUnit: 2000, decoysPerScu: 2000, noisePerScu: 2000, missileScu: { "2": 0.25, "3": 1 } },
  carriers: [{ id: "C", name: "Carrier", cargo: 100 }],
  ships: [
    { id: "A", name: "A", hp: 4000, fuel: 2, qt: 1, decoys: 40, noise: 10, decoyScu: 0.02, noiseScu: 0.005, missiles: [[2, 4, 1], [3, 2, 2]], rounds: 1000, roundsScu: 0.5, ammo: [[1, 600, 0.1], [3, 400, 0.4]] },
    { id: "B", name: "B", hp: 10000, fuel: 5, qt: 2, decoys: 0, noise: 0, decoyScu: 0, noiseScu: 0, missiles: [], rounds: 0, roundsScu: 0 },
  ],
};
const full = { dmg: 1, fuel: 1, ord: 1, services: 1, unit: "scu" as const };

// ---- lines ----
const one = linesFor(d, [["A", 1]], full), by = (k: string) => one.find((l) => l.key === k)!;
ok(near(by("rmc").qty, 2) && near(by("rmc").scu, 2), "RMC: hull health ÷ health per unit, 1 unit = 1 SCU");
ok(near(linesFor(d, [["A", 1]], { ...full, unit: "cscu" }).find((l) => l.key === "rmc")!.scu, 0.02), "RMC in cSCU: a hundredth of the SCU");
ok(near(by("fuel").scu, 2) && near(by("qt").scu, 1), "fuel: tank SCU");
ok(near(by("decoys").qty, 40) && near(by("decoys").scu, 0.02) && near(by("noise").scu, 0.005), "countermeasures: rounds and their SCU");
ok(near(by("m2").qty, 4) && near(by("m2").scu, 1) && near(by("m3").qty, 2) && near(by("m3").scu, 2), "missiles: one line per size");
ok(near(by("a1").qty, 600) && near(by("a1").scu, 0.1) && near(by("a3").qty, 400) && near(by("a3").scu, 0.4) && !one.some((l) => l.key === "rounds"), "ship ammunition: one line per size, no lump line");
const two = linesFor({ ...d, ships: [d.ships[0], { ...d.ships[0], id: "A2", ammo: [[3, 100, 0.1], [5, 10, 1]] }] }, [["A", 1], ["A2", 2]], full);
ok(near(two.find((l) => l.key === "a3")!.qty, 600) && near(two.find((l) => l.key === "a3")!.scu, 0.6) && near(two.find((l) => l.key === "a5")!.scu, 2) && two.map((l) => l.key).filter((x) => /^a\d/.test(x)).join() === "a1,a3,a5", "ship ammunition: sizes add up across ships, in size order");
const old = linesFor({ ...d, ships: [{ ...d.ships[0], ammo: undefined }] }, [["A", 1]], full);
ok(near(old.find((l) => l.key === "rounds")!.qty, 1000) && near(old.find((l) => l.key === "rounds")!.scu, 0.5) && !old.some((l) => /^a\d/.test(l.key)), "a bake without the split keeps one ballistic line");
const half = linesFor(d, [["A", 2]], { ...full, dmg: 0.5, fuel: 0.25, ord: 0.5 }), h = (k: string) => half.find((l) => l.key === k)!;
ok(near(h("rmc").scu, 2) && near(h("fuel").scu, 1) && near(h("m2").qty, 4) && near(h("a1").scu, 0.1) && near(h("a3").qty, 400), "count and the three shares scale their own lines");
ok(!linesFor(d, [["B", 1]], full).some((l) => /^[am]\d/.test(l.key) || l.key === "decoys" || l.key === "rounds"), "a ship with no ordnance gets no ordnance lines");
ok(linesFor(d, [["nope", 3]], full).every((l) => l.scu === 0), "unknown ship ids add nothing");
const noVol = linesFor({ ...d, ships: [{ ...d.ships[0], missiles: [[2, 4, 0]] }] }, [["A", 1]], full).find((l) => l.key === "m2")!;
ok(near(noVol.scu, 1), "missiles without a baked volume fall back to the per-size rule");

// ---- plan ----
const once = one.reduce((a, l) => a + l.scu, 0);
ok(near(once, 2 + 2 + 1 + 0.02 + 0.005 + 1 + 2 + 0.5), "one service of A adds up");
const p = plan(d, [["A", 1]], { ...full, services: 3 }, 100);
ok(near(p.once, once) && near(p.total, once * 3) && near(p.free, 100 - once * 3) && p.covers === Math.floor(100 / once), "plan: total, free, whole services covered");
ok(near(p.lines.reduce((a, l) => a + l.share, 0), p.total / 100), "shares of the hold add up to the load");
const tight = plan(d, [["A", 4], ["B", 4]], full, 20);
ok(tight.free < 0 && tight.covers === 0, "a load bigger than the hold: negative free, covers 0");
ok(plan(d, [], full, 100).covers === Infinity && plan(d, [], full, 100).total === 0, "empty fleet: nothing to load");
ok(plan(d, [["A", 1]], { ...full, services: 0 }, 100).total === once, "services below 1 count as 1");

// ---- yields ----
const y = yields(d.rules, "scu");
ok(y[0].per === 2000 && yields(d.rules, "cscu")[0].per === 200000, "yield: hull health per SCU of RMC follows the unit");
ok(near(y.find((x) => x.label === "Missiles S2")!.per, 4) && near(y.find((x) => x.label === "Missiles S3")!.per, 1), "yield: missiles per SCU");

// ---- URL ----
ok(toQuery(DEFAULT) === "", "default state: empty query");
const st = { ...DEFAULT, channel: "ptu", carrier: "AEGS_Idris_M", cap: 900, fleet: [["AEGS_Gladius", 4], ["ANVL_F7A_Mk2", 2]] as [string, number][], dmg: 0.75, fuel: 0.5, ord: 0.25, services: 3, unit: "cscu" as const };
const back = parseState("?" + toQuery(st));
ok(JSON.stringify(back) === JSON.stringify(st), "state survives the URL");
ok(toQuery(st).includes("fleet=AEGS_Gladius:4,ANVL_F7A_Mk2:2"), "fleet reads as id:count in the link");
ok(JSON.stringify(cleanFleet([["A", 2], ["A", 3], ["bad id!", 1], ["B", 0], ["C", 1e9], "x"])) === JSON.stringify([["A", 5], ["C", 99]]), "cleanFleet merges, drops junk, caps counts");
const junk = parseState("?dmg=900&fuel=x&n=-4&cap=-1&unit=zz&fleet=,:,A:abc");
ok(junk.dmg === 1 && junk.fuel === DEFAULT.fuel && junk.services === 1 && junk.cap === null && junk.unit === "scu" && junk.fleet.length === 0, "junk in the URL falls back");
ok(JSON.stringify(parseState("", { carrier: "X", fleet: [["A", 2]] }).fleet) === '[["A",2]]' && parseState("", { carrier: "X" }).carrier === "X", "saved carrier and fleet are used when the URL has none");
ok(scu(0.248) === "0.25" && scu(12.44) === "12.4" && scu(1374) === "1,374", "scu(): precision by size");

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
  ok(b.ships.every((s) => Array.isArray(s.ammo) && s.ammo.every((a) => a.length === 3 && a[0] > 0 && a[1] > 0) && s.ammo.reduce((n, a) => n + a[1], 0) === s.rounds
    && Math.abs(s.ammo.reduce((n, a) => n + a[2], 0) - s.roundsScu) < 1e-3), `${ch.file}: ammunition rows are [size, rounds, SCU] and add up to the ship's rounds`);
  const gl = b.ships.find((s) => s.id === "AEGS_Gladius");
  if (gl) {
    const pl = plan(b, [["AEGS_Gladius", 4]], { dmg: 1, fuel: 1, ord: 1, services: 1, unit: "scu" }, 96);
    ok(pl.total > 4 * (gl.fuel + gl.qt) && pl.total < 200 && pl.lines.every((l) => isFinite(l.scu) && l.scu >= 0), `${ch.file}: four Gladius make a finite, plausible load (${pl.total.toFixed(1)} SCU)`);
  }
}

if (fails) { console.error(`rrr: ${fails} failed`); process.exit(1); }
console.log("rrr: all ok");
