// Power pips (src/build/pips.ts), the fit rule and part swaps of the loadout page, against the baked data.
// Run: node --no-warnings tests/loadout_pips.test.ts
import { readFileSync } from "node:fs";
import { decode, encode, stockBuild } from "../src/build/codec.ts";
import { allocOf, fitPips, groupsOf, PRESETS, presetPips, share, type Pips } from "../src/build/pips.ts";
import { misfit, resolve, type ChannelData } from "../src/build/resolve.ts";
import type { BuildV1, LoadoutData } from "../src/build/schema.ts";
import { noticed, radarSens } from "../src/build/stats.ts";
import { statsOf, swapOptions, withItem } from "../src/loadout/lib.ts";
import type { TtkData } from "../src/ttkmodel.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const cd: ChannelData = { L: read("loadout.json") as LoadoutData, T: read("ttk.json") as TtkData };
const G = stockBuild("live", "AEGS_Gladius");
const sum = (p: Pips) => Object.values(p).reduce((a, v) => a + (v ?? 0), 0);

// ---- every ship, every preset: whole segments, in range, within the supply, and shared out in full ----
let bad: string[] = [], n = 0, offAtEven: string[] = [];
for (const s of cd.L.ships) {
  const r = resolve(cd, stockBuild("live", s.id))!;
  for (const pre of PRESETS) {
    const al = allocOf(cd, r, { ...stockBuild("live", s.id), pips: pre.id });
    n++;
    const fine = al.used <= al.supply && al.groups.every((g) => {
      const v = al.pips[g.cat]!;
      return Number.isInteger(v) && (v === 0 || (v >= g.first && v <= g.max)) && (!g.parts.length || g.parts.reduce((a, p) => a + (al.seg.get(p.key) ?? 0), 0) === v)
        && g.parts.every((p) => { const x = al.seg.get(p.key) ?? 0; return x === 0 || (x >= p.min && x <= p.max); });
    });
    if (!fine) bad.push(`${s.id}/${pre.id}`);
    if (pre.id === "even" && al.supply) for (const g of al.groups) if (g.cat !== "qd" && al.pips[g.cat]! < g.min) offAtEven.push(`${s.id} ${g.cat}`);
  }
}
ok(bad.length === 0, `${n} ship and preset pairs stay in range and within supply${bad.length ? `: ${bad.slice(0, 5).join(", ")}` : ""}`);
ok(offAtEven.length === 0, `Balanced keeps every group but the quantum drive on for every stock ship${offAtEven.length ? `: ${offAtEven.slice(0, 5).join(", ")}` : ""}`);

// ---- one ship in detail ----
const r = resolve(cd, G)!, gs = groupsOf(cd, r), g = (c: string) => gs.find((x) => x.cat === c)!;
ok(g("thr").max === 4 && g("thr").min === 1 && g("wpn").max === 4, "Gladius: engines ask for 4 segments (1 at least), weapons 4");
ok(g("shd").max === 6 && g("shd").min === 2 && g("shd").first === 1, "two AllStops: 6 segments, 2 keep both on, 1 switches one on");
const sh = share(g("shd").parts, 3), one = share(g("shd").parts, 1);
ok([...sh.values()].join() === "2,1" && [...one.values()].join() === "1,0", "3 segments go 2 + 1, 1 segment powers one generator");
const all = Object.fromEntries(gs.map((x) => [x.cat, x.max])) as Pips;
const f = fitPips(gs, 16, all, "wpn");
ok(sum(f) === 16 && f.wpn === 4, "asking for everything fits 16 segments and keeps the group just set");
ok(sum(fitPips(gs, 2, all, "wpn")) <= 2 && fitPips(gs, 0, all).wpn === 0, "a tiny or missing power plant switches groups off");
const nav = presetPips(gs, 16, PRESETS.find((p) => p.id === "nav")!);
ok(nav.wpn === 0 && nav.shd === 0 && nav.qd === g("qd").max, "Quantum preset: weapons and shields off, drive on");

// ---- what pips change ----
const even = statsOf(cd, G)!, quiet = statsOf(cd, { ...G, pips: "quiet" })!, guns = statsOf(cd, { ...G, pips: "guns" })!;
ok(quiet.sig.em < even.sig.em && quiet.sig.ir <= even.sig.ir, "Low signature emits less than Balanced");
ok(quiet.off.burst === 0 && quiet.def.shield === 0 && even.off.burst > 0 && even.def.shield > 0, "weapons and shields off give no damage and no shield");
ok(guns.off.share >= even.off.share, "Guns gives the weapons at least as much as Balanced");
const many = cd.L.ships.find((s) => s.slots.filter((x) => x.cat === "shd").length > 2)!;
const ms = statsOf(cd, stockBuild("live", many.id))!;
ok(ms.def.gens === 2 && ms.al.groups.find((x) => x.cat === "shd")!.spare > 0, `${many.name}: two generators run, the rest are spares`);

// ---- detection ----
const s1 = radarSens(cd, 1), s3 = radarSens(cd, 3);
ok(s1.em === 0.8 && s3.em === 0.95, `radar sensitivity to EM: small ${s1.em}, large ${s3.em}`);
const see = noticed({ em: 1000, ir: 500, cs: { x: 5000, y: 900, z: 8000 } }, { em: 0.8, ir: 0.8, cs: 0.8 });
ok(see.front === 800 && see.side === 4000 && see.above === 6400 && see.why === "em", "noticed = the strongest signal times sensitivity, per direction");

// ---- fit rule and swaps ----
const slot = (ship: string, key: string) => cd.L.ships.find((s) => s.id === ship)!.slots.find((x) => x.key.startsWith(key))!;
const nose = slot("AEGS_Gladius", "gun:hardpoint_gun_nose");
ok(misfit(cd, nose, "KLWE_LaserRepeater_S3") === null && /size/.test(misfit(cd, nose, "KLWE_LaserRepeater_S1_mr01") ?? ""), "a size 3 gun fits the Gladius nose, a size 1 does not");
ok(!!misfit(cd, nose, "HRST_Storm_LaserRepeater_S3") && misfit(cd, nose, "no such gun") === undefined, "a Storm-only gun does not fit; an unknown one is unknown");
let odd = 0, total = 0, listed = 0;
for (const s of cd.L.ships) for (const x of s.slots) if (!x.locked) { total++; if (misfit(cd, x, x.stock) !== null) odd++; }
ok(odd / total < 0.01, `stock parts pass their own slot's rule (${total - odd} of ${total})`);
for (const s of cd.L.ships) for (const x of s.slots) if (!x.locked) { const o = swapOptions(cd, [x]); if (o.some((y) => y.value === x.stock) && o.every((y) => y.value === x.stock || misfit(cd, x, y.value) === null)) listed++; }
ok(listed === total, `every picker holds the stock part and only parts that fit (${listed} of ${total})`);
const pp = slot("AEGS_Gladius", "pp:"), other = swapOptions(cd, [pp]).find((o) => o.value !== pp.stock)!.value;
const b = withItem(G, [pp], other);
ok(resolve(cd, b)!.rows.find((x) => x.key === pp.key)!.item === other && !withItem(b, [pp], pp.stock).slots, "a swap is stored, going back to stock removes it");
ok(statsOf(cd, withItem(G, [pp], null))!.al.used === 0, "no power plant: nothing is powered");

// ---- link ----
const full: BuildV1 = { ...b, pips: "guns", power: { wpn: 3, shd: 4 } };
ok(JSON.stringify(decode(encode(full))) === JSON.stringify(decode(encode(decode(encode(full))!))) && decode(encode(full))!.pips === "guns" && decode(encode(full))!.power!.wpn === 3, "parts, preset and pips survive the link");
ok(allocOf(cd, r, { ...G, pips: "no-such-preset" }).used === allocOf(cd, r, G).used, "an unknown preset reads as Balanced");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("loadout pips: all ok");
