// Shops page (src/shops/model.ts): search, the shopping list's stops, link state, and the baked price list.
import { existsSync, readFileSync } from "node:fs";
import {
  addWant, DEFAULT, itemRows, listText, MAX_WANT, orderStops, parseList, parseState, placeRows, planList, rankRows, readShopData, SECTIONS, setWant, stockOf, toQuery, type Want,
} from "../src/shops/model.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

// four places; X, Y, Z only together at C; each alone cheaper elsewhere
const raw = {
  source: "t", fetched: "2026-12-31T00:00:00Z", cats: [["Armour", "Helmets"], ["Weapons and tools", "Tools"]],
  places: { A: ["Alpha", "Stanton"], B: ["Beta", "Stanton"], C: ["Gamma", "Pyro"], D: ["Delta", "Stanton"] },
  shops: [["S1", "A"], ["S2", "B"], ["S3", "C"], ["S4", "D"], ["S5", "A"], ["lost", "Q"]],
  items: [["i1", "X Helmet", 0, [0, 10, 1, 2, 30, 1, 5, 1, 1]], ["i2", "Multi-Tool", 1, [1, 10, 200, 2, 30, 1]], ["i3", "Zed", 1, [3, 10, -1, 2, 30, 1]],
    ["i4", "Only Alpha", 1, [4, 7, 1]], ["i5", "no sale", 1, []], null, ["i6"]],
  links: { i1: "https://evil.example/", i2: "components.html?type=pp" },
};
const d = readShopData(raw)!;
ok(d.items.length === 4 && d.items[0].sales.length === 2, "broken rows, sales at unknown shops and unsold items dropped");
ok(d.byId.get("i1")!.href === null && d.byId.get("i2")!.href === "./components.html?type=pp", "links stay on this site");
ok(readShopData(null) === null && readShopData({ fetched: "x", items: [], shops: [], places: {} }) === null, "not a price list");
const find = (q: string, sys: string[] = [], sec: string[] = []) => rankRows(itemRows(d, { q, sec, sys }), q).map((r) => r.it.id).join();
ok(find("multitool") === "i2" && find("multi tool") === "i2" && find("armor") === "i1" && find("armour helmet") === "i1" && find("zzz") === "", "search");
ok(itemRows(d, { q: "x helmet", sec: [], sys: ["Pyro"] })[0].best.price === 30 && find("only", ["Pyro"]) === "", "system filter changes the cheapest shop");

const three: Want[] = [["i1", 2], ["i2", 1], ["i3", 1]];
const few = planList(d, three, { aim: "stops" }), cheap = planList(d, three, { aim: "price" });
ok(few.stops.length === 1 && few.stops[0].place.id === "C" && few.total === 120 && few.exact, "fewest stops: one place sells all");
ok(cheap.stops.length === 3 && cheap.total === 40, "cheapest: each where it is cheapest, times the number wanted");
ok(planList(d, [...three, ["i4", 1]], { aim: "stops" }).stops.length === 2 && planList(d, [["i4", 1]], { aim: "stops", sys: ["Pyro"] }).unsold[0].id === "i4", "two stops when needed; unsold named");
ok(planList(d, [["i2", 1]], { aim: "price", fresh: true }).stops[0].place.id === "C" && planList(d, [["i3", 1]], { aim: "price", fresh: true }).total === 30, "old and undated reports left out");
const cut = planList(d, [...three, ["i4", 1]], { aim: "stops", budget: 1 });
ok(!cut.exact && cut.stops.reduce((a, s) => a + s.buys.length, 0) === 4, "out of budget: still buys everything, and says so");
ok(planList(d, [["i99", 1]], { aim: "stops" }).stops.length === 0, "unknown ids ignored");
const line: Record<string, number> = { A: 0, B: 5, D: 1 };
ok(orderStops(cheap.stops, (a, b) => Math.abs(line[a] - line[b])).stops.map((s) => s.place.id).join("") === "ADB" || orderStops(cheap.stops, (a, b) => Math.abs(line[a] - line[b])).stops.map((s) => s.place.id).join("") === "BDA", "stops in order of distance");
ok(orderStops(cheap.stops, () => undefined).metres === null && orderStops([], () => 1).stops.length === 0, "no distance known");

ok(listText(parseList("i1:3,v2,i1,bad,i3:0,r4:9999")) === "i1:3,v2", "parseList");
ok(listText(addWant([["i1", 1]], "i1")) === "i1:2" && listText(setWant([["i1", 1], ["i2", 1]], "i1", 0)) === "i2" && addWant(Array.from({ length: MAX_WANT }, (_, i): Want => [`i${i}`, 1]), "i999").length === MAX_WANT, "list edits");
for (const q of ["q=medpen&type=Medical&sys=Pyro&i=i77", "tab=places&p=Nyx_Levski&shop=Cordry%27s", "tab=list&aim=price&fresh=1&list=i1:3,v2", "tab=refineries&ore=Gold+(Ore)"])
  ok(new URLSearchParams(toQuery(parseState(`?${q}`))).toString() === new URLSearchParams(q).toString(), `link state keeps ${q}`);
ok(toQuery(DEFAULT) === "" && parseState("?list=i1").tab === "list" && parseState("?i=<x>&p=a b&tab=no").i === "", "link state defaults");

// the baked file
const D = readShopData(read("shop-items.json"))!;
ok(D.items.length > 2500 && D.shops.length > 400 && D.shops.every((s) => s.at) && D.items.length === read("shop-items.json").items.length, "every baked item and shop is read");
ok(new Set(D.items.map((i) => i.id)).size === D.items.length && D.items.every((i) => (SECTIONS as readonly string[]).includes(i.sec) && i.sales.every((s, k) => !k || s.price >= i.sales[k - 1].price)), "ids unique, sections known, cheapest first");
const places = new Set(read("map.json").locations.map((l: { id: string }) => l.id));
ok([...D.places.keys()].every((p) => places.has(p)), "every shop is at a place of the map");
const kinds = new Map(read("map.json").locations.map((l: { id: string; k: string }) => [l.id, l.k]));
ok([...D.places.keys()].every((p) => !["planet", "moon", "star"].includes(kinds.get(p) as string)), "no shop is placed at a planet: its station or city is known");
ok(D.items.every((i) => !i.href || existsSync(new URL(`../${i.href.slice(2).split("?")[0]}`, import.meta.url))), "links open pages that exist");
ok(rankRows(itemRows(D, { q: "medpen", sec: [], sys: [] }), "medpen")[0].it.name.startsWith("MedPen"), "MedPen found first");
ok(placeRows(D).every((p) => stockOf(D, p.place.id).length >= p.items) && placeRows(D)[0].place.sys === "Stanton", "places");
// a long list of things sold in few places stays quick
const hard = D.items.filter((i) => i.sales.length > 3 && i.sales.length < 30).filter((_, i) => i % 41 === 0).slice(0, MAX_WANT).map((i): Want => [i.id, 1]);
const t0 = performance.now(), big = planList(D, hard, { aim: "stops" }), ms = performance.now() - t0;
ok(big.stops.reduce((a, s) => a + s.buys.length, 0) === hard.length && ms < 1500, `${hard.length} items in ${big.stops.length} stops (${Math.round(ms)} ms, exact ${big.exact})`);
console.log(`shops: ${hard.length} items -> ${big.stops.length} stops, ${Math.round(ms)} ms, exact ${big.exact}`);
if (failed) { console.error(`shops: ${failed} failed`); process.exit(1); }
console.log("shops: ok");
