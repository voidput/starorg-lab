// Ship ranking (src/ranking/model.ts) on the real baked data: one row per ship, DPS equal to the TTK Ships table's sums,
// gun sets, effective HP, sort with empty values last, filters, URL state round trip, row links.
// Run: node --no-warnings tests/ranking.test.ts
import { readFileSync } from "node:fs";
import { burstDps, dmgTotal, onShip, sustainedDps, type TtkData, type Volley } from "../src/ttkmodel.ts";
import { stockVolleys } from "../src/ttk/state.ts";
import {
  buildRows, COLS, DEFAULT, effHp, filterRows, parseState, shipLinks, sortRows, toQuery, visibleCols, type RankState,
} from "../src/ranking/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number | null, b: number, e = 1e-9) => a != null && Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

for (const file of ["ttk.json", "ttk-ptu.json"]) {
  const d: TtkData = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  const all = buildRows(d, "all"), crewed = buildRows(d, "crewed"), pilot = buildRows(d, "pilot");
  ok(all.length === d.ships.length && crewed.length === d.ships.length, `${file}: one row per ship (${all.length})`);
  ok(new Set(all.map((r) => r.id)).size === all.length, `${file}: row ids unique`);

  // the TTK Ships table as it computed DPS before the shared functions (ShipsTable.tsx, inline sums), for a few ships
  for (const name of ["Aegis Gladius", "Anvil Arrow", "Drake Cutlass Black", "Aegis Hammerhead", "RSI Constellation Mk IV Andromeda"]) {
    const s = d.ships.find((x) => x.name === name);
    if (!s) { ok(false, `${file}: ${name} in the data`); continue; }
    const vs: Volley[] = onShip(s, d.guns, s.guns.map((g) => ({ gun: d.guns.find((x) => x.id === g.id)!, count: g.count })).filter((v) => v.gun && v.count > 0));
    const dps = vs.reduce((x, v) => x + (dmgTotal(v.gun.dmg) * v.count * v.gun.rate) / 60, 0);
    const sus = vs.reduce((x, v) => x + (v.gun.sustained ?? v.gun.dps ?? 0) * v.count, 0);
    const r = all.find((x) => x.id === s.id)!;
    ok(near(r.burst, dps) && near(r.sus, sus), `${file}: ${name} burst ${dps.toFixed(1)} / sustained ${sus.toFixed(1)} = TTK Ships table`);
    ok(near(burstDps(stockVolleys(d, s, "all")), dps) && near(sustainedDps(stockVolleys(d, s, "all")), sus), `${file}: ${name} shared functions = inline sums`);
  }

  // gun sets: pilot <= crewed <= all, and a turret ship really drops guns going down
  const by = (rs: typeof all) => new Map(rs.map((r) => [r.id, r]));
  const A = by(all), C = by(crewed), P = by(pilot);
  ok(d.ships.every((s) => (P.get(s.id)!.burst ?? 0) <= (C.get(s.id)!.burst ?? 0) + 1e-6 && (C.get(s.id)!.burst ?? 0) <= (A.get(s.id)!.burst ?? 0) + 1e-6), `${file}: burst DPS pilot ≤ crewed ≤ all`);
  ok(d.ships.every((s) => P.get(s.id)!.guns <= C.get(s.id)!.guns && C.get(s.id)!.guns <= A.get(s.id)!.guns), `${file}: gun count pilot ≤ crewed ≤ all`);
  const turret = d.ships.find((s) => s.stations?.some((x) => x.control === "manned") && s.stations.some((x) => x.control === "pilot" && x.guns.length));
  ok(!!turret && P.get(turret.id)!.guns < C.get(turret.id)!.guns, `${file}: ${turret?.name}: pilot set leaves its turret out`);
  const ai = d.ships.find((s) => s.stations?.some((x) => x.control === "ai" && x.guns.length));
  ok(!ai || C.get(ai.id)!.guns < A.get(ai.id)!.guns, `${file}: ${ai?.name ?? "no AI turret ship"}: crewed set leaves AI turrets out`);
  const unarmed = all.filter((r) => !r.guns);
  ok(unarmed.length > 0 && unarmed.every((r) => r.burst === null && r.sus === null), `${file}: ${unarmed.length} unarmed ships have no DPS (null, not 0)`);

  // defence: data as baked, total is the plain sum, effective HP finite and stable against hit size
  const g = d.ships.find((s) => s.name === "Aegis Gladius")!, gr = A.get(g.id)!;
  ok(gr.shield === g.shield.hp && gr.armor === g.armor.hp && gr.hull === g.hull && gr.total === g.shield.hp + g.armor.hp + (g.hull ?? 0), `${file}: Gladius shield / armour / hull / total`);
  ok(all.every((r) => r.ehpP != null && r.ehpE != null && r.ehpP > 0 && r.ehpE > 0), `${file}: effective HP for every ship`);
  ok(near(effHp(d, g, "physical"), gr.ehpP!, 0) && gr.ehpP! < gr.total * 3, `${file}: Gladius effective HP phys ${Math.round(gr.ehpP!)}, energy ${Math.round(gr.ehpE!)}`);

  // sort: empty values last both ways, numbers by size, ties by name
  for (const dir of [1, -1] as const) {
    const s = sortRows(all, "sus", dir);
    const firstNull = s.findIndex((r) => r.sus == null);
    ok(firstNull > 0 && s.slice(firstNull).every((r) => r.sus == null), `${file}: sort sus ${dir > 0 ? "asc" : "desc"}: no-gun ships last`);
    ok(s.slice(0, firstNull).every((r, i, a) => i === 0 || (r.sus! - a[i - 1].sus!) * dir >= 0), `${file}: sort sus ${dir > 0 ? "asc" : "desc"}: in order`);
  }
  ok(sortRows(all, "name", 1)[0].name.localeCompare(sortRows(all, "name", -1)[0].name) < 0, `${file}: sort by name both ways`);
  ok(sortRows(all, "nope", -1)[0].id === sortRows(all, DEFAULT.sort, -1)[0].id, `${file}: unknown sort key falls back to the default`);

  // filters
  const f0 = { q: "", sizes: [], role: "", armed: false };
  ok(filterRows(all, f0).length === all.length, `${file}: no filter keeps all`);
  ok(filterRows(all, { ...f0, sizes: [2, 3] }).every((r) => r.size === 2 || r.size === 3), `${file}: size filter`);
  ok(filterRows(all, { ...f0, role: "Light Fighter" }).length > 0 && filterRows(all, { ...f0, role: "Light Fighter" }).every((r) => r.role === "Light Fighter"), `${file}: role filter`);
  ok(filterRows(all, { ...f0, armed: true }).length === all.length - unarmed.length, `${file}: armed only`);
  ok(filterRows(all, { ...f0, q: "aegis gladius" }).some((r) => r.id === g.id) && filterRows(all, { ...f0, q: "light fighter gladius" }).some((r) => r.id === g.id), `${file}: search every word over name and role`);
  ok(filterRows(all, { ...f0, q: "zzzz" }).length === 0, `${file}: search with no match is empty`);
}

// columns: model columns tagged, no flight data in phase 1, groups
ok(["burst", "sus", "total", "ehpP", "ehpE"].every((kk) => COLS.find((c) => c.key === kk)?.kind === "model"), "DPS, total and effective HP columns are model choices");
ok(["shield", "armor", "hull", "regen", "crew", "size"].every((kk) => COLS.find((c) => c.key === kk)?.kind === "data"), "pool and identity columns are game data");
ok(!COLS.some((c) => /flight|boost|accel|time/i.test(c.key)), "no flight / boost / time-to-speed column in phase 1");
ok(visibleCols(["off"]).every((c) => c.group !== "def") && visibleCols(["def"]).some((c) => c.key === "ehpP") && visibleCols([]).every((c) => c.group === "id"), "column groups");

// URL state
ok(toQuery(DEFAULT) === "", "defaults give an empty query");
const st: RankState = { channel: "ptu", sort: "shield", dir: 1, q: "aegis", sizes: [2, 3], role: "Light Fighter", armed: true, cols: ["def"], guns: "pilot" };
const qs = toQuery(st);
ok(qs.includes("channel=ptu") && qs.includes("size=2,3") && qs.includes("dir=asc") && qs.includes("guns=pilot"), `query ${qs}`);
ok(JSON.stringify(parseState(`?${qs}`)) === JSON.stringify(st), "URL round trip");
ok(parseState("?channel=live").channel === "live" && !toQuery({ ...DEFAULT, channel: "live" }).includes("channel"), "LIVE leaves channel out");
ok(parseState("?sort=nope&dir=x&size=a,2,-1&guns=bad&cols=zz").sort === DEFAULT.sort && parseState("?size=a,2,-1").sizes.join() === "2" && parseState("?guns=bad").guns === DEFAULT.guns && parseState("?cols=zz").cols.join() === DEFAULT.cols.join(), "bad URL values fall back");
ok(parseState("", { cols: ["off"], guns: "all" }).guns === "all" && parseState("", { cols: ["off"] }).cols.join() === "off", "saved column groups and gun set apply to a bare URL");
ok(parseState("?guns=pilot&cols=def", { cols: ["off"], guns: "all" }).guns === "pilot" && parseState("?cols=def", { cols: ["off"] }).cols.join() === "def", "the URL wins over what was saved");

// row links: the one form every page reads
ok(shipLinks("AEGS_Gladius", "live").ttk === "./ttk.html?ship=AEGS_Gladius", "TTK link on LIVE");
ok(shipLinks("AEGS_Gladius", "ptu").ttk === "./ttk.html?ship=AEGS_Gladius&channel=ptu" && shipLinks("AEGS_Gladius", "ptu").fire === "./fire.html?ship=AEGS_Gladius&channel=ptu", "TTK / Fire links on PTU");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("ranking: all ok");
