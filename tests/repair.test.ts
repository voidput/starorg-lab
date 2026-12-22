// Repair costs (src/repair/model.ts) on the real baked data: one row per ship, the cost model's arithmetic, scope
// switches, fighters filter, sort with empty values last, URL state round trip.
// Run: node --no-warnings tests/repair.test.ts
import { readFileSync } from "node:fs";
import {
  buildRows, COLS, compsHp, DEFAULT, duration, filterRows, hpPerUnit, isFighter, parseState, sortRows, toQuery,
  type RepairData, type RepairState, type Scope,
} from "../src/repair/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number, b: number, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const FULL: Scope = { hull: "all", armor: false, comps: true, dmg: 1 };

// only the channels that are baked: PTU is added once its TTK file is on the same build
const baked = (JSON.parse(readFileSync(new URL("../public/repair-channels.json", import.meta.url), "utf8")) as { file: string }[]).map((c) => c.file);
for (const file of baked) {
  const d: RepairData = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  const ttk = JSON.parse(readFileSync(new URL(`../public/${file.replace("repair", "ttk")}`, import.meta.url), "utf8"));
  ok(d.build === ttk.build && d.ships.length === ttk.ships.length, `${file}: same build and ships as the TTK file (${d.build}, ${d.ships.length})`);
  ok(d.rules.ammoToMaterial > 0 && d.rules.material === "RMC", `${file}: repair material is RMC`);
  const srt = d.tools.find((t) => t.id === "srt")!, lite = d.tools.find((t) => t.id === "lite")!;
  ok(!!srt && !!lite && d.tools.every((t) => t.healthToAmmo > 0 && t.rate > 0 && t.canister > 0), `${file}: both tools carry a ratio, a rate and a canister size`);
  ok(srt.canister > lite.canister && srt.rate > lite.rate, `${file}: the SRT holds more and repairs faster than the multitool`);
  ok(d.ships.every((s) => s.hullAll != null && s.hull != null && s.hullAll >= s.hull && s.hullParts >= 1), `${file}: all hull parts add up to at least the main part`);

  const rows = buildRows(d, srt, FULL);
  ok(rows.length === d.ships.length && new Set(rows.map((r) => r.id)).size === rows.length, `${file}: one row per ship, ids unique`);
  const g = d.ships.find((s) => s.id === "AEGS_Gladius")!, gr = rows.find((r) => r.id === "AEGS_Gladius")!;
  const per = hpPerUnit(srt, d);
  ok(near(per, srt.healthToAmmo * d.rules.ammoToMaterial), `${file}: health per charge = ratio × factor (${per})`);
  ok(near(gr.hp, g.hullAll! + compsHp(g)) && near(gr.units, gr.hp / per) && near(gr.cans, gr.units / srt.canister), `${file}: Gladius ${gr.hp} health = ${gr.units.toFixed(0)} charge = ${gr.cans.toFixed(2)} canisters`);
  ok(gr.carry === Math.ceil(gr.cans) && near(gr.secs, gr.hp / srt.rate), `${file}: canisters to carry round up, time = health / rate`);
  ok(srt.price ? gr.cost === gr.carry * srt.price.median : gr.cost === null, `${file}: aUEC = canisters to carry × median price`);
  ok(gr.fighter && isFighter(g.role), `${file}: the Gladius is a fighter`);

  const half = buildRows(d, srt, { ...FULL, dmg: 0.5 }).find((r) => r.id === g.id)!;
  ok(near(half.hp, gr.hp / 2), `${file}: half the damage, half the health`);
  const main = buildRows(d, srt, { hull: "main", armor: false, comps: false, dmg: 1 }).find((r) => r.id === g.id)!;
  ok(near(main.hp, g.hull!), `${file}: main part only = the vital part's health`);
  const arm = buildRows(d, srt, { ...FULL, armor: true }).find((r) => r.id === g.id)!;
  ok(near(arm.hp, gr.hp + g.armor), `${file}: armour adds the armour pool`);
  const lr = buildRows(d, lite, FULL).find((r) => r.id === g.id)!;
  ok(near(lr.hp, gr.hp) && lr.secs > gr.secs && lr.cans > gr.cans, `${file}: the multitool needs more canisters and more time for the same health`);
  const exact = buildRows({ ...d, ships: [{ ...g, hullAll: srt.canister * per * 2, comps: [] }] }, srt, FULL)[0];
  ok(exact.carry === 2, `${file}: exactly two canisters of health carries two`);

  const fighters = filterRows(rows, { q: "", sizes: [], set: "fighters" });
  ok(fighters.length > 30 && fighters.length < rows.length && fighters.every((r) => /fighter|interceptor/i.test(r.role)), `${file}: fighters filter (${fighters.length})`);
  ok(filterRows(rows, { q: "gladius", sizes: [], set: "all" }).every((r) => /gladius/i.test(r.name)), `${file}: name filter`);
  ok(filterRows(rows, { q: "", sizes: [1], set: "all" }).every((r) => r.size === 1), `${file}: size filter`);
  for (const c of COLS) {
    const s = sortRows(rows, c.key, -1).map(c.sort);
    const firstNull = s.findIndex((v) => v == null);
    ok(firstNull < 0 || s.slice(firstNull).every((v) => v == null), `${file}: sort ${c.key} keeps empty values last`);
  }
  const top = sortRows(fighters, "hp", -1);
  ok(top[0].hp >= top[top.length - 1].hp, `${file}: costliest fighter first (${top[0].name})`);
}

// URL state
ok(toQuery(DEFAULT) === "", "defaults give an empty query");
const st: RepairState = { ...DEFAULT, channel: "ptu", tool: "lite", set: "all", hull: "main", armor: true, comps: false, dmg: 0.35, sort: "cost", dir: 1, sizes: [1, 2], q: "aegis" };
const back = parseState(`?${toQuery(st)}`);
ok(JSON.stringify(back) === JSON.stringify(st), "state round trip through the URL");
ok(parseState("?sort=nope&dmg=900&hull=x").sort === DEFAULT.sort && parseState("?dmg=900").dmg === 1 && parseState("?hull=x").hull === "all", "bad values fall back");
ok(parseState("", { tool: "lite", set: "all" }).tool === "lite" && parseState("?tool=srt", { tool: "lite" }).tool === "srt", "saved tool, the URL wins");
ok(duration(45) === "45 s" && duration(200) === "3 min 20 s" && duration(3900) === "1 h 05 min", "durations");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("repair: all ok");
