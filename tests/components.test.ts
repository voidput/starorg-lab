// Component tier list (src/components/model.ts) on the baked LIVE data.
// Run: node --no-warnings tests/components.test.ts
import { readFileSync } from "node:fs";
import { isOld, isShopsData, offersOf } from "../src/shared/shops.ts";
import { bestOf, CATS, METRICS, metricOf, nearSize, parseState, recipesOf, rowsOf, show, sizesOf, toQuery, valueAt, type Db } from "../src/components/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const loadout = load("loadout.json");
const shops = load("shops.json");
const db: Db = { loadout, shops, guns: new Map(load("ttk.json").guns.map((g: { id: string }) => [g.id, g])), recipes: recipesOf(load("blueprints.json")) };

for (const cat of CATS) for (const size of sizesOf(db, cat)) for (const m of METRICS[cat]) for (const q of [null, 0, 1000]) {
  const { rows } = rowsOf(db, { cat, size, metric: m.id, q });
  const sorted = rows.every((r, i) => !i || (m.low ? rows[i - 1].rank <= r.rank : rows[i - 1].rank >= r.rank));
  const tiers = rows.every((r, i) => !i || "SABCD".indexOf(rows[i - 1].tier) <= "SABCD".indexOf(r.tier));
  if (!sorted || !tiers || new Set(rows.map((r) => r.key)).size !== rows.length) ok(false, `${cat} S${size} ${m.id} q${q}: order`);
}
ok(true, "every kind, size and stat sorts best first with tiers in order");
ok(CATS.every((c) => sizesOf(db, c).length > 0), "every kind has sizes");

// made-up part: two additive slots, two factor slots
const curve = (kind: 0 | 1, a: number, b: number) => [kind, [[0, 1000, a, b]]];
const s = (prop: string, c: unknown, row: number) => ({ row, slot: "", mat: "", prop, name: "", curve: c });
const recipe = { id: "x", stats: [s("gpp_itemresource_powergeneration", curve(1, -1, 1), 0), s("gpp_itemresource_powergeneration", curve(1, -1, 1), 1),
  s("gpp_shield_maxhealth", curve(0, 0.9, 1.1), 0), s("gpp_shield_maxhealth", curve(0, 0.9, 1.1), 1)] } as never;
const part = { id: "a", name: "A", size: 1, em: 2000, ir: 0, health: 100, stats: { powerOutput: 14, MaxShieldHealth: 1000 }, pool: {} } as never;
const pips = metricOf("pp", "pips"), hp = metricOf("shd", "hp");
ok(valueAt(pips, part, undefined, recipe, 0) === 12 && valueAt(pips, part, undefined, recipe, 1000) === 16, "additive slots are summed");
ok(valueAt(hp, part, undefined, recipe, 0) === 810 && valueAt(hp, part, undefined, recipe, 1000) === 1210, "factor slots are multiplied");
ok(valueAt(metricOf("pp", "pips-em"), part, undefined, recipe, 1000) === 8, "pips per 1,000 EM uses the crafted pips");
ok(valueAt(pips, part, undefined, undefined, 1000) === null && valueAt(pips, part, undefined, undefined, null) === 14, "no recipe: only the value as found");
ok(valueAt(metricOf("pp", "em"), part, undefined, recipe, 1000) === 2000, "crafting leaves EM alone");

// real records, as the Codex reads them
const pb = rowsOf(db, { cat: "pp", size: 1, metric: "pips", q: 1000 }).rows.find((r) => r.name === "PowerBolt");
ok(!!pb && pb.base === 14 && pb.at[0] === 12 && pb.at[4] === 16 && pb.all.health === 240, "PowerBolt: 14 pips, 12 to 16 crafted, 240 health at max");
const pool = rowsOf(db, { cat: "shd", size: 1, metric: "hp", q: null }).rows;
ok(pool.every((r) => Object.keys(r.item.pool).length > 0 && r.name !== r.item.id), "test and unobtainable records are left out");
const crafted = rowsOf(db, { cat: "gun", size: 7, metric: "burst", q: null, craftable: true }).rows;
ok(crafted.every((r) => !!r.recipe), "craftable only");
const em = rowsOf(db, { cat: "gun", size: 3, metric: "em", q: null });
ok(em.unranked > 0 && em.rows.every((r) => r.rank > 0), "guns without an EM record are left out of the EM ranking and counted");
ok(rowsOf(db, { cat: "gun", size: 3, metric: "burst", q: null }).rows.every((r) => !r.name.includes('"')), "paints share the row of their gun");
const ties = rowsOf(db, { cat: "pp", size: 1, metric: "pips", q: 1000 }).rows;
ok(ties.every((r, i) => !i || ties[i - 1].rank !== r.rank || ties[i - 1].item.em <= r.item.em), "equal parts: lowest EM first");
const best = bestOf("pp", rowsOf(db, { cat: "pp", size: 1, metric: "pips", q: null }).rows);
ok(best.em! > 0 && best.em === Math.min(...rowsOf(db, { cat: "pp", size: 1, metric: "em", q: null }).rows.map((r) => r.rank)), "best EM is the lowest");

// shops
ok(isShopsData(shops) && shops.shops.every((x) => x.length === 4 && !!x[1]), "shops.json has the shape the pages read, every shop has a place");
ok(Object.values(shops.items).flat().every(([i, p]) => !!shops.shops[i] && p > 0), "every offer names a shop and a price");
ok(pb!.offers.length > 0 && pb!.offers.every((x, i, a) => !i || a[i - 1].price <= x.price) && pb!.all.price === pb!.offers[0].price, "offers come cheapest first, the price is the cheapest");
const byPrice = rowsOf(db, { cat: "pp", size: 1, metric: "price", q: 1000 });
ok(byPrice.rows.length > 0 && byPrice.unranked > 0 && byPrice.rows.every((r, i, a) => r.rank > 0 && (!i || a[i - 1].rank <= r.rank)), "ranking by price leaves unsold parts out");
ok(rowsOf(db, { cat: "pp", size: 1, metric: "pips", q: null, sold: true }).rows.every((r) => r.offers.length > 0), "sold in shops only");
ok(rowsOf({ ...db, shops: null }, { cat: "pp", size: 1, metric: "pips", q: null }).rows.length > 0, "the list stands without prices");
const gladius = offersOf(shops, shops.ships.AEGS_Gladius?.buy);
ok(gladius.length > 0 && gladius[0].price > 1e6, "ships have offers by record id");
ok(Object.keys(shops.ships).every((id) => loadout.ships.some((x: { id: string }) => x.id === id)), "every ship with a price has a page");
ok(isOld("2026-01-01", "2026-12-24") && !isOld("2026-12-01", "2026-12-24"), "old reports are marked");

// links
ok(toQuery(parseState("")) === "", "defaults leave the address clean");
const link = "channel=ptu&type=shd&size=3&by=regen&q=250&craft=1&sold=1";
ok(toQuery(parseState(`?${link}`)) === link, "a link round-trips");
ok(toQuery(parseState("?type=nope&size=x&by=zzz&q=7")) === "", "bad values fall back to the defaults");
ok(nearSize([1, 2, 3, 4], 9) === 4 && nearSize([1, 2], 0) === 1, "a size the kind lacks moves to the nearest");
ok(show(null, pips) === "—" && show(6.84, metricOf("shd", "delay")) === "6.8 s", "values print with their unit");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("components: all passed");
