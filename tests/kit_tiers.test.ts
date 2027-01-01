// Armour tier list (src/kit/tiers.ts) on the baked data. Run: node --no-warnings tests/kit_tiers.test.ts
import { readFileSync } from "node:fs";
import { decodeKitData, decodeKitRules } from "../src/kitmodel.ts";
import { BLOCK_FROM, lineName, Q_STEPS, tierList, TIERS, valueOf } from "../src/kit/tiers.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const db = decodeKitData(read("kit.json")), rules = decodeKitRules(read("kit-rules.json"));

const adp = db.armorById.get("cds_combat_heavy_core_01_02_02")!;
ok(valueOf(adp, rules, "physical", null) === 0.4 && valueOf(adp, rules, "physical", 0) === 0.34 && valueOf(adp, rules, "physical", 1000) === 0.46, "ADP-mk4 core: 40% found, 34% to 46% crafted (as the Codex item tool says)");
ok(valueOf(adp, rules, "stun", 1000) === 0.69 && valueOf(adp, rules, "cold", 1000) === -84 && valueOf(adp, rules, "mass", 1000) === 28.5, "stun, cold and mass follow their own factor");

const thp = db.armorById.get("thp_light_legs_01_01_01")!;
ok(valueOf(thp, rules, "physical", 0) === null && valueOf(thp, rules, "physical", 1000)! < 0.3, "a x9 factor in the records is not applied");

for (const slot of ["undersuit", "helmet", "core", "arms", "legs"] as const) for (const q of [null, ...Q_STEPS]) {
  const l = tierList(db, rules, { slot, metric: "physical", q });
  ok(l.length > 20 && l.every((r, i) => !i || l[i - 1].rank >= r.rank) && l.every((r) => r.rank >= BLOCK_FROM[r.tier] - 1e-9 && r.rank <= 1), `${slot} at ${q ?? "found"}: in order, each in its tier`);
}
const all = tierList(db, rules, { slot: "core", metric: "physical", q: 1000 });
ok(new Set(all.flatMap((r) => r.pieces.map((p) => p.id))).size === all.reduce((n, r) => n + r.pieces.length, 0), "no piece twice");
ok(!all.some((r) => r.pieces.some((p) => /ai_exclusive/.test(p.id))), "no armour only NPCs wear");
ok(all.filter((r) => !r.craftable).every((r) => r.rank === r.base && r.at.every((x) => x === null)), "not craftable: ranked as found");
ok(tierList(db, rules, { slot: "core", metric: "physical", q: 1000, craftable: true, weight: "Light" }).every((r) => r.craftable && r.weight === "Light"), "filters");
ok(tierList(db, rules, { slot: "backpack", metric: "physical", q: null }).length === 0 && tierList(db, rules, { slot: "backpack", metric: "storage", q: null })[0].tier === "S", "backpacks: no damage values, ranked by storage");
const light = tierList(db, rules, { slot: "core", metric: "mass", q: null }), cold = tierList(db, rules, { slot: "core", metric: "cold", q: null });
ok(light[0].rank < light.at(-1)!.rank && cold[0].rank < cold.at(-1)!.rank && light[0].tier === "S" && TIERS.every((t) => cold.some((r) => r.tier === t)), "mass and cold: the lowest is best");
ok(tierList(db, null, { slot: "core", metric: "physical", q: 1000 }).every((r) => !r.craftable), "no crafting rules: as found");
ok(lineName(["Ana Legs Endro", "Ana Legs Wao"]) === "Ana Legs" && lineName(["Foo Bar", "Baz"]) === "Baz", "row names");

if (process.argv.includes("--print")) for (const slot of ["helmet", "core", "arms", "legs", "undersuit"] as const) {
  const l = tierList(db, rules, { slot, metric: "physical", q: 1000 });
  console.log(slot, l.length, TIERS.map((t) => `${t}${l.filter((r) => r.tier === t).length}`).join(" "), l.slice(0, 9).map((r) => `${r.name} ${(r.base! * 100).toFixed(0)}->${(r.rank * 100).toFixed(1)}`).join("; "));
}
if (fails) { console.error(`${fails} failed`); process.exit(1); }
