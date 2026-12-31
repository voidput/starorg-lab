// Trade routes (src/trade/model.ts): prices and their month range, the routes, the page state and its link, and the
// baked public/trade.json.
// Run: node --no-warnings tests/trade.test.ts
import { readFileSync } from "node:fs";
import {
  age, ANY_STOPS, avoided, PVP_PLACES, board, buyAt, cleanState, DEFAULT, demandOf, driveOf, flight, fmtHops, fmtTime, fromUex, handling, loops, perHour, riskOf, scoreOf, type Pace, MAX_LOOPS, MAX_ROUTES, parseMarket, parseState, routes, sellAt, spread, stockOf, toQuery, unfit,
  type Ask, type Loop, type Market, type World,
} from "../src/trade/model.ts";
import { boxOf, likelyOf, partsOf, split, takenShare, UNSURE_TRUST, openOf, openQuery, untold } from "../src/trade/model.ts";
import { cleanFleet, matchFleet, readFleet } from "../src/trade/fleet.ts";
import { compare, foldPairs, isSure, sameRun, sureFirst, investAt, marginOf, others, aboardOf, goodsFrom, likelyLoad, picks, planB, resize, stow, there } from "../src/trade/detail.ts";
import { pack, scuOf, type CargoData } from "../src/cargo/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } };
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const close = (a: number, b: number, m: string) => ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${m}: ${a} != ${b}`);
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

// rows: [commodity, terminal, box, day, buy, lo, mean, hi, stock, stockMean, sell, lo, mean, hi, demand, demandMean]
const RAW = {
  source: "test", url: "https://example.test", fetched: "2026-12-28T00:00:00Z", range: "month",
  commodities: ["Carbon", "Gold"],
  terminals: [[1, "Harbor"], [2, "Gateway"], [3, "Dig"], [4, "Mine"], [6, "Nowhere"]],
  rows: [
    [0, 0, 32, "2026-12-27", 269, 269, 269, 269, 17876, 19790, 0, 0, 0, 0, 0, 0],
    [0, 1, 32, "2026-12-27", 0, 0, 0, 0, 0, 0, 430, 330, 409, 430, 6993, 12101],
    [1, 2, 8, "2026-11-01", 5000, 4800, 5000, 5400, 100, 300, 0, 0, 0, 0, 0, 0],
    [1, 1, 8, "2026-12-20", 0, 0, 0, 0, 0, 0, 6000, 5200, 5900, 6100, 0, 250],
    [1, 3, 8, "", 0, 0, 0, 0, 0, 0, 9000, 9000, 9000, 9000, 0, 0],
    [1, 4, 8, "2026-12-20", 0, 0, 0, 0, 0, 0, 99999, 99999, 99999, 99999, 0, 0],
    [0, 2, 0, "x", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
};
const SPOTS: Record<number, { id: string; name: string; sys: string }> = {
  1: { id: "harbor", name: "Everus Harbor", sys: "Stanton" }, 2: { id: "gate", name: "Terra Gateway", sys: "Stanton" }, 3: { id: "dig", name: "Dig", sys: "Stanton" }, 4: { id: "mine", name: "Mine", sys: "Pyro" },
};
const world: World = { spot: (t) => SPOTS[t], dist: (a, b) => (a === b ? 0 : a === "mine" || b === "mine" ? undefined : 50e9) };
const ask = (p: Partial<Ask> = {}): Ask => ({ scu: 4608, budget: 0, basis: "mean", sort: "profit", commodity: "", from: "", to: "", sys: "", ...p });
const m = parseMarket(RAW);

// --- prices ---
eq(spread(430, 330, 409, 430), [430, 330, 409, 430], "a spread is kept");
eq(spread(300, 0, 0, 0), [300, 300, 300, 300], "one price is all four");
eq(spread(0, 0, 0, 0), [0, 0, 0, 0], "nothing traded");
eq(spread(500, 330, 409, 430), [500, 330, 409, 500], "a last report above the month's highest widens it");
eq(spread(0, 330, 0, 430), [330, 330, 330, 430], "no last report and no mean: the lowest stands in");
ok(m.offers.length === 6, "the row with no price is dropped");
ok(m.range === "month", "month range read");
const carbonBuy = m.offers[0], carbonSell = m.offers[1];
eq([buyAt(carbonBuy, "low"), sellAt(carbonSell, "low")], [269, 330], "worst: pay the highest, get the lowest");
eq([sellAt(carbonSell, "mean"), sellAt(carbonSell, "high"), sellAt(carbonSell, "last")], [409, 430, 430], "mean, best and last");
const gold = m.offers[2];
eq([buyAt(gold, "low"), buyAt(gold, "high")], [5400, 4800], "buying: the worst price is the highest");
{
  const o = (stock: number, stockLow: number) => ({ ...gold, stock, stockMean: 300, stockLow });
  eq([stockOf(o(457, 3), "low"), stockOf(o(457, 3), "mean"), stockOf(o(457, 3)), stockOf(o(457, 0), "low")], [3, 457, 457, 457], "the worst case counts on the month's lowest stock, when known");
  const lows = parseMarket({ ...RAW, rows: RAW.rows.map((r) => (r[0] === 1 && r[1] === 2 ? [...r, 20] : r)) });
  const units = (basis: "low" | "last") => routes(lows, world, ask({ basis, commodity: "Gold" })).map((r) => `${r.units} ${r.cap}`);
  eq([[...new Set(units("low"))], [...new Set(units("last"))]], [["20 stock"], ["100 stock"]], "and loads no more than that");
  const over = parseMarket({ ...RAW, rows: RAW.rows.map((r) => (r[0] === 1 && r[1] === 2 ? [...r, 900] : r)) });
  eq(over.offers[2].stockLow, 100, "the lowest is never above the last report");
}
eq([stockOf(gold), demandOf(m.offers[3]), demandOf(m.offers[4])], [100, 250, 0], "last report, else the mean, else not reported");
let threw = false;
try { parseMarket({ commodities: [], terminals: [], rows: [] }); } catch { threw = true; }
ok(threw, "an empty file is not a market");

// --- routes ---
// A full Hull C of carbon, Everus Harbor to Terra Gateway: the month's worst pays under half its best.
const hull = routes(m, world, ask({ commodity: "carbon" }));
ok(hull.length === 1, "one carbon route");
eq([hull[0].units, hull[0].cap, hull[0].cost], [4608, "hold", 4608 * 269], "the hold is the limit");
eq([hull[0].low, hull[0].mean, hull[0].high, hull[0].profit], [4608 * 61, 4608 * 140, 4608 * 161, 4608 * 140], "worst, mean, best and the chosen one");
ok(hull[0].dist === 50e9, "distance from the map");
eq(routes(m, world, ask({ commodity: "Carbon", basis: "low" }))[0].profit, 4608 * 61, "worst price chosen");
// a hold larger than what the gateway takes: its last reported demand cuts the load
eq(routes(m, world, ask({ commodity: "Carbon", scu: 9000 })).map((r) => [r.units, r.cap]), [[6993, "demand"]], "demand cuts the load");
// gold: 100 SCU in stock; the Pyro buyer pays most; no distance across to it here
const all = routes(m, world, ask());
eq(all.map((r) => `${r.commodity}>${r.to?.id ?? "?"}`), ["Gold>?", "Carbon>gate", "Gold>mine", "Gold>gate"], "best profit first; a terminal the map does not place still trades");
ok(all[0].to === undefined && all[0].dist === undefined, "no place, no distance");
all.shift();
eq(all.slice(1).map((r) => [r.units, r.cap]), [[100, "stock"], [100, "stock"]], "stock cuts the load");
ok(all[1].dist === undefined, "an unknown distance stays unknown");
eq(routes(m, world, ask({ sort: "gm" })).map((r) => r.to?.id), ["gate", "gate", undefined, "mine"], "per Gm: routes with no distance last");
const near: World = { ...world, dist: (a, b) => (a === "dig" || b === "dig" ? 2e4 : 50e9) };
eq(routes(m, near, ask({ sort: "gm", sys: "Stanton" })).map((r) => r.commodity), ["Gold", "Carbon"], "per Gm: a 20 km hop counts as 1 Gm, not as a thousandth of one");
eq(routes(m, world, ask({ sort: "margin", sys: "Stanton" })).map((r) => r.commodity), ["Carbon", "Gold"], "by margin");
eq(routes(m, world, ask({ sys: "Stanton" })).map((r) => r.commodity), ["Carbon", "Gold"], "both ends in the system");
eq(routes(m, world, ask({ to: "mine" })).length, 1, "a destination");
eq(routes(m, world, ask({ from: "harbor" })).length, 1, "a start");
// money: 269 aUEC a box, 26 900 aUEC buys 100
eq(routes(m, world, ask({ commodity: "Carbon", budget: 26_900 })).map((r) => [r.units, r.cap]), [[100, "budget"]], "the money cuts the load");
eq(routes(m, world, ask({ commodity: "Carbon", budget: 100 })), [], "too little money for one SCU");
eq(routes(m, world, ask({ scu: 0 })), [], "no hold, no route");
// gold at the worst prices to the gateway loses money (5400 paid, 5200 got): left out unless that pair was asked for
eq(routes(m, world, ask({ basis: "low", sys: "Stanton", commodity: "Gold" })), [], "a losing route is left out");
const asked = routes(m, world, ask({ basis: "low", commodity: "Gold", from: "gate", to: "gate" }));
eq(asked, [], "a place does not trade with itself");
const pinned: Market = parseMarket({ ...RAW, terminals: [...RAW.terminals, [5, "Depot"]], rows: [...RAW.rows, [1, 5, 8, "2026-12-01", 0, 0, 0, 0, 0, 0, 5000, 5000, 5000, 5000, 0, 0]] });
const w2: World = { ...world, spot: (t) => (t === 5 ? { id: "depot", name: "Depot", sys: "Stanton" } : SPOTS[t]) };
const loss = routes(pinned, w2, ask({ basis: "low", commodity: "Gold", from: "dig", to: "depot" }));
ok(loss.length === 1 && loss[0].profit === 100 * (5000 - 5400), "the pair asked for is shown with its loss");

// --- what the ship can use ---
// harbor and gate have a loading dock and a Large hangar; dig is an outpost with a Medium pad; mine lists no pad
const SP2: typeof SPOTS = { 1: { ...SPOTS[1], dock: true, pad: 4 }, 2: { ...SPOTS[2], dock: true, pad: 4 }, 3: { ...SPOTS[3], pad: 3 }, 4: SPOTS[4] };
const w3: World = { ...world, spot: (t) => SP2[t] };
const hullC = { dock: true, pad: 4, box: 32 }, large = { dock: false, pad: 4, box: 0 }, medium = { dock: false, pad: 3, box: 0 };
eq(routes(m, w3, ask({ need: hullC })).map((r) => r.commodity), ["Carbon"], "a Hull C: loading docks only, so no outpost and no terminal the map does not place");
eq(routes(m, w3, ask({ need: large })).map((r) => `${r.commodity}>${r.to?.id}`), ["Carbon>gate"], "a Large ship does not set down on a Medium pad");
eq(routes(m, w3, ask({ need: medium })).map((r) => `${r.commodity}>${r.to?.id}`), ["Carbon>gate", "Gold>mine", "Gold>gate"], "a Medium ship does; a place with no pad listed is let through");
eq([unfit(hullC, SP2[3], gold), unfit(large, SP2[3], gold), unfit(medium, SP2[3], gold), unfit(medium, undefined, gold), unfit(large, SP2[4], gold)], ["dock", "pad", "", "place", ""], "why a place does not suit");
eq(unfit({ dock: true, pad: 4, box: 32 }, SP2[1], { ...carbonBuy, box: 24 }), "box", "a terminal with boxes of 24 SCU at most does not load a ship of 32 SCU boxes only");
eq(unfit({ dock: true, pad: 4, box: 32 }, SP2[1], { ...carbonBuy, box: 0 }), "", "box sizes not reported: let through");
eq(routes(m, w3, ask({ need: { dock: false, pad: Infinity, box: 0 } })).length, 0, "a ship no pad holds: no place with a pad listed, so no gold from the dig");

// --- round trips ---
// X: bought at a, sold at b (+10). Y: bought at b, sold at c (+20) and at a (+5). Z: bought at c, sold at a (+30).
const flat = (c: number, t: number, buy: number, sell: number) => [c, t, 32, "2026-12-20", buy, buy, buy, buy, buy && 100000, 0, sell, sell && sell - 2, sell, sell && sell + 2, 0, 0];
const ring = parseMarket({ ...RAW, commodities: ["X", "Y", "Z"], terminals: [[1, "A"], [2, "B"], [3, "C"]],
  rows: [flat(0, 0, 100, 0), flat(0, 1, 0, 110), flat(1, 1, 100, 0), flat(1, 2, 0, 120), flat(1, 0, 0, 105), flat(2, 2, 100, 0), flat(2, 0, 0, 130)] });
const RS: Record<number, { id: string; name: string; sys: string }> = { 1: { id: "a", name: "A", sys: "S" }, 2: { id: "b", name: "B", sys: "S" }, 3: { id: "c", name: "C", sys: "S" } };
const rw: World = { spot: (t) => RS[t], dist: (a, b) => (a === b ? 0 : 10e9) };
const path = (l: Loop) => l.legs.map((x) => `${x.at!.id}-${x.commodity}`).join(" ");
const three = loops(ring, rw, ask({ scu: 10 }), 3);
eq(three.map(path), ["a-X b-Y c-Z"], "three places: one loop, told once whichever place it is entered at");
eq([three[0].profit, three[0].low, three[0].high, three[0].dist, three[0].cost], [600, 540, 660, 30e9, 1000], "a loop adds its legs up; the cost is the dearest leg");
ok(three[0].legs[2].to!.id === "a", "the last leg ends where the first began");
eq(loops(ring, rw, ask({ scu: 10 }), 2).map(path), ["a-X b-Y"], "two places: there and back, both legs loaded");
eq(loops(ring, rw, ask({ scu: 10, from: "b" }), 3).map(path), ["b-Y c-Z a-X"], "a start is where the loop begins");
eq(loops(ring, rw, ask({ scu: 10, to: "c" }), 2), [], "a place the loop must pass, and does not");
eq(loops(ring, rw, ask({ scu: 10, commodity: "Y" }), 2), [], "one commodity on every leg: no way back");
eq(loops(ring, rw, ask({ scu: 10 }), 4), [], "more places than trade with each other");
eq([loops(ring, rw, ask({ scu: 10 }), 9).length, loops(ring, rw, ask({ scu: 10 }), 1).map(path), loops(ring, rw, ask({ scu: 10 }), ANY_STOPS).map(path)], [0, ["a-X b-Y"], ["a-X b-Y c-Z", "a-X b-Y"]], "the count of places is kept between 2 and 8; any = every length together");
eq(loops(ring, rw, ask({ scu: 10, need: { dock: true, pad: 0, box: 0 } }), 3), [], "the ship's limits hold on every leg");

// --- one commodity's board ---
const b = board(m, "gold", "mean");
eq([b.buys.map((o) => o.t), b.sells.map((o) => o.t)], [[3], [6, 4, 2]], "buys cheapest first, sells best first");
eq(board(m, "Nothing", "mean"), { buys: [], sells: [] }, "an unknown commodity has no board");

// --- a list asked from UEX ---
const row = (over: Record<string, unknown>) => ({ id_terminal: 1, terminal_name: "Harbor", commodity_name: "Carbon", price_buy: 0, price_buy_avg: 0, price_sell: 0, price_sell_avg: 0, scu_buy: 0, scu_buy_avg: 0, scu_sell: 0, scu_sell_avg: 0, container_sizes: "1,2,4,8", date_modified: 1798400374, ...over });
const filler = Array.from({ length: 100 }, (_, i) => row({ id_terminal: 100 + i, terminal_name: `T${i}`, commodity_name: "Scrap", price_sell: 10 + i }));
const live = fromUex([
  row({ id_terminal: 2, terminal_name: "Gateway", price_sell: 300, price_sell_avg: 400, scu_sell: 500 }),
  row({ price_buy: 280, price_buy_avg: 270, scu_buy: 9000 }),
  { nonsense: true }, null,
  ...filler,
], m, "2026-12-29T00:00:00Z");
const lc = live.offers.find((o) => o.t === 2 && live.commodities[o.c] === "Carbon")!;
eq(lc.sell, [300, 300, 400, 430], "a new low widens the month's range, the highest is kept");
eq([lc.demand, lc.demandMean, lc.box, lc.day], [500, 12101, 8, "2026-12-27"], "amounts, box and day renewed; the mean kept when UEX gives none");
eq(live.offers.find((o) => o.t === 1)!.buy, [280, 269, 270, 280], "buy side too");
{
  const base = { ...m, offers: m.offers.map((o) => (o.t === 1 ? { ...o, stockLow: 5000 } : o)) };
  const ask1 = (scu_buy: number) => fromUex([row({ price_buy: 280, scu_buy }), ...filler], base, "2026-12-29T00:00:00Z").offers.find((o) => o.t === 1)!;
  eq([ask1(9000).stockLow, ask1(6).stockLow, stockOf(ask1(6), "low")], [5000, 6, 6], "a new report below the month's lowest stock lowers it");
}
ok(live.commodities.includes("Scrap") && live.live === "2026-12-29T00:00:00Z" && live.fetched === m.fetched, "a new commodity is added; the bake's time is kept beside the live one");
ok(!live.offers.some((o) => live.commodities[o.c] === "Gold"), "what UEX no longer lists is gone");
threw = false;
try { fromUex([row({ price_buy: 5 })], m, ""); } catch { threw = true; }
ok(threw, "a short list is refused");
threw = false;
try { fromUex({ status: "error" }, m, ""); } catch { threw = true; }
ok(threw, "an answer that is no list is refused");

// --- age ---
eq([age("2026-12-27", new Date("2026-12-29T10:00:00Z")), age("", new Date()), age("nope", new Date())], [2, undefined, undefined], "days since a report");

// --- state and link ---
eq(cleanState(null), DEFAULT, "nothing saved: the default");
eq([DEFAULT.sort, DEFAULT.lsort], ["profit", "profit"], "most profit first");
eq([DEFAULT.basis, toQuery({ ...DEFAULT, basis: "mean" }), parseState("?price=mean", null).basis, parseState("?scu=8", null).basis], ["low", "?price=mean", "mean", "low"], "the worst case is the default, the mean is in the link");
eq([parseState("", { basis: "mean", sort: "score", lsort: "score", scu: 46 }), parseState("", { basis: "mean", v: 2 }).basis, parseState("", { basis: "high" }).basis, parseState("", { sort: "score", v: 2 }).sort, parseState("", { sort: "hour" }).sort], [{ ...DEFAULT, scu: 46 }, "mean", "high", "score", "hour"], "settings saved with the old default go to the worst case once, a later choice stays");
eq(cleanState({ ship: "MISC_Hull_C", scu: 4608, budget: -5, basis: "low", sort: "gm", commodity: " Carbon ", from: "RR_HUR_LEO", to: "bad id!", sys: "Stanton" }),
  { ...DEFAULT, ship: "MISC_Hull_C", scu: 4608, basis: "low", sort: "gm", commodity: "Carbon", from: "RR_HUR_LEO", sys: "Stanton" }, "bad values fall back");
eq(cleanState({ scu: 0 }).scu, DEFAULT.scu, "a hold of 0 is the default hold");
const st = { ...DEFAULT, ship: "MISC_Hull_C", scu: 4608, budget: 2_000_000, basis: "low" as const, sort: "gm" as const, commodity: "Carbon", from: "RR_HUR_LEO", to: "RR_JP_StantonTerra", sys: "Stanton" };
eq(toQuery(DEFAULT), "", "the default view has no query");
eq(parseState(toQuery(st), {}), st, "a link round trip");
eq(toQuery(st), "?ship=MISC_Hull_C&scu=4608&budget=2000000&sort=gm&c=Carbon&from=RR_HUR_LEO&to=RR_JP_StantonTerra&sys=Stanton", "the link's shape");
eq([parseState("?ship=MISC_Hull_C&fit=0", {}).fit, toQuery({ ...DEFAULT, ship: "X", fit: false }), cleanState({ fit: false }).fit], [false, "?ship=X&fit=0&scu=696", false], "the ship limit can be switched off");
eq([toQuery({ ...DEFAULT, ship: "RSI_Galaxy", scu: 792, mods: "0" }), parseState("?ship=RSI_Galaxy&mod=0&scu=792", {}).mods], ["?ship=RSI_Galaxy&mod=0&scu=792", "0"], "a ship's modules are in the link");
eq([cleanState({ mods: "0" }).mods, cleanState({ ship: "X", mods: "0;drop" }).mods, cleanState({ ship: "X", mods: "0.1" }).mods], ["", "", "0.1"], "modules need a ship and plain numbers");
eq(parseState("?c=Quantanium", st), { ...DEFAULT, commodity: "Quantanium" }, "a link is a whole view: the saved one is not mixed in");
eq(parseState("?channel=live", st), st, "no setting in the link: the saved view");
eq(parseState("?scu=1e9&price=x&c=" + "a".repeat(200), {}).scu, DEFAULT.scu, "a link's bad values fall back");

// --- the baked file ---
const baked = parseMarket(read("trade.json"));
ok(baked.commodities.length > 50 && baked.offers.length > 1000, "the bake has a market");
ok(baked.offers.every((o) => o.buy[1] <= o.buy[2] && o.buy[2] <= o.buy[3] && o.sell[1] <= o.sell[2] && o.sell[2] <= o.sell[3]), "every baked range is in order");
ok(baked.offers.every((o) => o.buy[0] >= o.buy[1] && o.buy[0] <= o.buy[3] && o.sell[0] >= o.sell[1] && o.sell[0] <= o.sell[3]), "every last report is inside its range");
ok(/^\d{4}-\d{2}-\d{2}T/.test(baked.fetched) && !!baked.source, "the bake says when and from where");
// every baked terminal is one the map places (public/map.json `uex.terminals`), so a route has its two ends
const map = read("map.json") as { uex?: { terminals?: { id: number; at?: string }[] } };
const placed = new Set((map.uex?.terminals ?? []).filter((t) => t.at).map((t) => t.id));
const lost = [...new Set(baked.offers.filter((o) => !placed.has(o.t)).map((o) => o.term))];
ok(lost.length <= 5, `terminals the map does not place: ${lost.join(", ")}`);
const top = routes(baked, { spot: (t) => (placed.has(t) ? { id: String(t), name: String(t), sys: "S" } : undefined), dist: () => 1e9 }, ask({ scu: 96 }));
ok(top.length > 0 && top.length <= MAX_ROUTES && top.every((r, i) => !i || top[i - 1].profit >= r.profit), "baked routes come best first");
ok(top.every((r) => r.low <= r.mean && r.mean <= r.high), "worst <= mean <= best on every baked route");
const t0 = performance.now();
const round = loops(baked, { spot: (t) => (placed.has(t) ? { id: String(t), name: String(t), sys: "S" } : undefined), dist: () => 1e9 }, ask({ scu: 96 }), 5);
const took = performance.now() - t0;
ok(round.length > 0 && round.length <= MAX_LOOPS && round.every((l) => l.legs.length === 5 && new Set(l.legs.map((x) => x.at!.id)).size === 5 && l.legs.every((x, i) => x.to!.id === l.legs[(i + 1) % 5].at!.id)), "baked loops of five places close and pass no place twice");
ok(took < 3000, `five-place loops over the baked market took ${Math.round(took)} ms`);
eq(parseState("?stops=5", {}).stops, 5, "the loop's places are in the link");
eq([cleanState({ stops: 1 }).stops, cleanState({ stops: 9 }).stops, cleanState({ stops: 8 }).stops, toQuery({ ...DEFAULT, stops: 4 }), toQuery({ ...DEFAULT, stops: ANY_STOPS, lsort: "hour" }), parseState("?stops=any&lsort=hour", {}).stops, parseState("?stops=any&lsort=hour", {}).lsort],
  [2, 3, 8, "?stops=4", "?stops=any&lsort=hour", 0, "hour"], "places kept between 2 and 8, or any; the round trips have their own sort");

// --- mixed loads ---
// a -> b: X pays 50 a SCU but only 30 are on offer, Y pays 20 with 40 on offer, Z pays 5 with no limit
const MIX = parseMarket({ ...RAW, commodities: ["X", "Y", "Z"], terminals: [[1, "A"], [2, "B"]],
  rows: [[0, 0, 32, "2026-01-01", 10, 10, 10, 10, 30, 0, 0, 0, 0, 0, 0, 0], [0, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 60, 50, 60, 60, 0, 0],
    [1, 0, 32, "2026-01-01", 10, 10, 10, 10, 40, 0, 0, 0, 0, 0, 0, 0], [1, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 30, 30, 30, 30, 0, 0],
    [2, 0, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 0, 0, 0, 0, 0, 0], [2, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 15, 15, 15, 15, 0, 0]] });
const mixRoutes = routes(MIX, rw, ask({ scu: 100, mix: true }));
const top1 = mixRoutes.find((r) => r.parts)!;
eq([top1.parts!.map((p) => `${p.units} ${p.commodity}`), top1.units, top1.cap, top1.cost, top1.profit, top1.low, mixRoutes.filter((r) => r.parts).length, mixRoutes.length],
  [["30 X", "40 Y", "30 Z"], 100, "hold", 1000, 30 * 50 + 40 * 20 + 30 * 5, 30 * 40 + 40 * 20 + 30 * 5, 1, 2], "a mixed load: the best first, the rest of the hold with the next best, however little it pays; a short route that went in whole is not listed again");
// the best one fills the hold on its own, a short one behind it is still filled up
const MIX2 = parseMarket({ ...RAW, commodities: ["X", "Y"], terminals: [[1, "A"], [2, "B"]],
  rows: [[0, 0, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 0, 0, 0, 0, 0, 0], [0, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 60, 60, 60, 60, 0, 0],
    [1, 0, 32, "2026-01-01", 10, 10, 10, 10, 40, 0, 0, 0, 0, 0, 0, 0], [1, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 30, 30, 30, 30, 0, 0]] });
eq(routes(MIX2, rw, ask({ scu: 100, mix: true })).map((r) => (r.parts ? r.parts.map((p) => `${p.units} ${p.commodity}`).join("+") : `${r.units} ${r.commodity}`)), ["100 X", "40 Y+60 X"], "every short route is filled up, not only the best-paying one");
eq([routes(MIX, rw, ask({ scu: 100 })).some((r) => r.parts), routes(MIX, rw, ask({ scu: 100, mix: true, commodity: "X" })).some((r) => r.parts), routes(MIX, rw, ask({ scu: 30, mix: true })).some((r) => r.parts)], [false, false, false], "no mixing unless asked, with a commodity picked, or when the best one fills the hold");
eq(routes(MIX, rw, ask({ scu: 100, mix: true, budget: 500 })).find((r) => r.parts)!.parts!.map((p) => `${p.units} ${p.commodity}`), ["30 X", "20 Y"], "the money left limits what is added");
eq([toQuery({ ...DEFAULT, mix: false }), parseState("?mix=0", {}).mix, cleanState({}).mix], ["?mix=0", false, true], "mixing is on by default and in the link");

// --- avoid, buffer, leg time, different goods ---
eq([routes(MIX, rw, ask({ scu: 100, avoid: ["b"] })).length, routes(MIX, rw, ask({ scu: 100, avoid: ["a"] })).length, routes(MIX, rw, ask({ scu: 100, avoid: ["zz"] })).length], [0, 0, 3], "a place to keep away from is no place to buy or sell");
eq(routes(MIX, rw, ask({ scu: 100, buffer: 50 })).map((r) => `${r.units} ${r.commodity}`).sort(), ["100 Z", "15 X", "20 Y"], "half the reported stock is not counted on; one with ample stock is not cut");
eq(routes(MIX, rw, ask({ scu: 100, buffer: 500 })).length, 3, "the buffer stops at 90 %");
eq([toQuery({ ...DEFAULT, avoid: ["a", "b"], buffer: 20, legMax: 6, diff: true }), parseState("?avoid=a,b,bad%20id,a&buffer=20&leg=6&diff=1", {}).avoid, parseState("?buffer=20&leg=6&diff=1", {}).legMax, cleanState({ buffer: 99, legMax: 999 }).buffer],
  ["?avoid=a%2Cb&buffer=20&leg=6&diff=1", ["a", "b"], 6, 0], "the places to avoid, the buffer, the leg time and different goods are in the link");

// --- stations only ---
const hw: World = { ...rw, spot: (n) => ({ ...RS[n], hub: n !== 2 }) };
eq([loops(ring, hw, ask({ scu: 10 }), 3).length, loops(ring, hw, ask({ scu: 10, hubs: true }), 3).length, routes(ring, hw, ask({ scu: 10, hubs: true })).every((r) => r.at!.id !== "b" && r.to!.id !== "b"), routes(ring, rw, ask({ scu: 10, hubs: true })).length],
  [1, 0, true, 0], "stations only: a place with no hangar or loading dock is no end of a route");
eq([toQuery({ ...DEFAULT, hubs: true }), parseState("?stations=1", {}).hubs, cleanState({}).hubs], ["?stations=1", true, false], "stations only is in the link");

// --- round time ---
// Hull C as delivered (Kama), Area18 -> Lorville 22.88 Gm: the Codex travel tool says 156 s with spool, on stage one alone
const kama = driveOf([532468700, 4259250, 5427125, 9.3, 24])!;
const pace: Pace = { drive: kama, tunnel: 120, stop: 300, handling: { load: 120, unload: 120, box: { "32": [18, 18, 680], "8": [8, 8, 190] } } };
const one = flight({ legs: [22.88e9], jumps: 0 }, pace);
ok(one > 130 && one < 160, `one hop of 22.88 Gm with the Kama is about 2.5 min, got ${one.toFixed(1)} s`);
eq(Math.round(flight({ legs: [22.88e9, 22.88e9], jumps: 1 }, pace) - 2 * one), 144, "a jump adds the tunnel and a cooldown between the two hops");
eq([flight({ legs: [], jumps: 0 }, pace), flight({ legs: [0], jumps: 0 }, pace)], [0, 0], "no way to go, no time");
eq([driveOf([1, 2, 3]), driveOf([1, 2, 3, 0, 5]), driveOf("x")], [undefined, undefined, undefined], "not a drive");
eq([handling(4608, 32, pace.handling), handling(100, 8, pace.handling), handling(100, 8, undefined), handling(0, 8, pace.handling)], [240 + 144 * 36, 240 + 12 * 16 + 0, 0, 0], "auto-loading: a base and a time per box, both ends");
const timed = routes(m, world, ask({ commodity: "Carbon", pace }))[0];
eq([timed.hops, timed.jumps, Math.round(timed.secs! - (2 * timed.fly! + handling(timed.units, 32, pace.handling) + 600))], [1, 0, 0], "a round: out and back, loading, a stop at each end");
ok(routes(m, world, ask({ commodity: "Carbon" }))[0].secs === undefined, "no pace asked, no time");
eq([perHour(3600, 1800), perHour(1, undefined), scoreOf(100, 100, undefined), scoreOf(7200, 7200, 3600), scoreOf(7200, 1800, 3600), Math.round(scoreOf(7200, 7200, 1024 * 3600)), scoreOf(7200, 7200, 3600, 0.6)],
  [7200, undefined, null, 7200, 28800, 3600, 4320], "best overall: worst profit x return; a quarter of the money is four times the score, a thousand times the time halves it, trust cuts it");
// what counts, in order: profit, then jumps, then distance and stops
ok(scoreOf(100, 100, 10 * 3600, 1) > scoreOf(100, 100, 3600, 0.6), "the same profit: far with no jump beats near with a jump");
ok(scoreOf(100, 100, 2 * 3600, 1) > scoreOf(100, 100, 3600, 0.9), "the same profit: one hop twice as long beats two hops");
ok(scoreOf(115, 100, 10 * 3600) > scoreOf(100, 100, 3600), "15 % more profit beats a round ten times shorter");
ok(scoreOf(3, 1, 3600, 1, 3) > scoreOf(2, 1, 3600, 1, 2) && scoreOf(2.1, 1, 3600, 1, 3) < scoreOf(2, 1, 3600, 1, 2), "a round trip: one more good leg lifts it, a weak one does not");
ok(scoreOf(-5, 100, 3600) < scoreOf(1, 1e9, 1e9) && scoreOf(-5, 100, 3600) > scoreOf(100, 100, undefined), "a loss at the worst prices ranks under every gain, an unknown time last");
eq([riskOf({ low: 80, mean: 100 }), riskOf({ low: 50, mean: 100 }), riskOf({ low: 30, mean: 100 }), riskOf({ low: -1, mean: 100 }), riskOf({ low: 100, mean: 100, jumps: 1 }), riskOf({ low: 100, mean: 100, thin: true }), riskOf({ low: 30, mean: 100, jumps: 1 })],
  ["low", "medium", "high", "high", "medium", "medium", "high"], "risk: the worst prices against the mean; a jump or thin prices are never low");
// near and far: the same profit, the near place first by hour and overall; unknown distance last
const NF = parseMarket({ source: "t", url: "", fetched: "2026-01-01T00:00:00Z", range: "month", commodities: ["X"], terminals: [[1, "a"], [2, "near"], [3, "far"], [4, "lost"]],
  rows: [[0, 0, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 0, 0, 0, 0, 0, 0], [0, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 20, 20, 20, 20, 0, 0], [0, 2, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 21, 21, 21, 21, 0, 0], [0, 3, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 30, 30, 30, 30, 0, 0]] });
const nfSpots: Record<number, string> = { 1: "a", 2: "near", 3: "far", 4: "lost" };
const nf: World = { spot: (t) => ({ id: nfSpots[t], name: nfSpots[t], sys: "S" }), dist: (a, b) => (a === "lost" || b === "lost" ? undefined : a === "far" || b === "far" ? 60e9 : 1e9),
  hops: (a, b) => (a === "lost" || b === "lost" ? undefined : a === "far" || b === "far" ? { legs: [30e9, 30e9], jumps: 1 } : { legs: [1e9], jumps: 0 }) };
const order = (sort: Ask["sort"]) => routes(NF, nf, ask({ scu: 100, sort, pace })).map((r) => r.to!.id).join(" ");
eq([order("profit"), order("hour"), order("score")], ["lost far near", "near far lost", "near far lost"], "time ranks the near place first and the unknown distance last");
// the far place pays 10 % more for a jump and twice the time: the jump cut decides, and with no cut the profit does
const nfRoutes = (jumpRisk: number) => routes(NF, nf, ask({ scu: 100, sort: "score", pace: { ...pace, jumpRisk } }));
eq([nfRoutes(40).map((r) => r.to!.id).join(" "), nfRoutes(0).map((r) => r.to!.id).join(" "), nfRoutes(40).map((r) => [r.thin, Math.round(r.trust! * 100)])], ["near far lost", "far near lost", [[true, 64], [true, 35], [true, 64]]], "a jump to another system and its second hop cut the score; one price all month is thin");
// where the ship is now: the way to the buy place is shown and counts; a loop is entered at its nearest place
const led = routes(NF, nf, ask({ scu: 100, sort: "score", pace, start: "far" }))[0];
ok(led.lead?.hops === 2 && led.lead.jumps === 1 && led.lead.secs > 0 && Math.round(led.trust! * 100) === 35, "a start: the flight to the buy place, its jump and hop cuts too");
ok(routes(NF, nf, ask({ scu: 100, pace, start: "lost" }))[0].lead === undefined && routes(NF, nf, ask({ scu: 100, pace }))[0].lead === undefined, "a start the map cannot place, or none: no way to the start");
const rwh: World = { ...rw, hops: (a, b) => (a === b ? { legs: [], jumps: 0 } : { legs: [a === "c" || b === "c" ? 1e9 : 10e9], jumps: 0 }) };
eq([loops(ring, rwh, ask({ scu: 10, pace, start: "c" }), 3).map(path), loops(ring, rwh, ask({ scu: 10, pace }), 3).map(path), loops(ring, rwh, ask({ scu: 10, pace, start: "c" }), 3)[0].lead?.secs], [["c-Z a-X b-Y"], ["a-X b-Y c-Z"], 0], "a loop starts at the place nearest to the ship");
// the way to a loop's first place carries a load when the start sells what that place buys
const APP = parseMarket({ ...RAW, commodities: ["X", "Y", "Z", "W"], terminals: [[1, "A"], [2, "B"], [3, "C"], [9, "S"]],
  rows: [...(ring as unknown as { offers: { c: number; t: number; buy: number[]; sell: number[] }[] }).offers.map((o) => [o.c, o.t - 1, 32, "2026-01-01", o.buy[0], o.buy[1], o.buy[2], o.buy[3], o.buy[0] && 100000, 0, o.sell[0], o.sell[1], o.sell[2], o.sell[3], 0, 0]),
    [3, 3, 32, "2026-01-01", 5, 5, 5, 5, 100000, 0, 0, 0, 0, 0, 0, 0], [3, 2, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 9, 9, 9, 9, 0, 0]] });
const aw: World = { spot: (t) => (t === 9 ? { id: "s", name: "S", sys: "S" } : RS[t]), dist: rw.dist, hops: (a, b) => (a === b ? { legs: [], jumps: 0 } : { legs: [(a === "s" && b === "c") || (a === "c" && b === "s") ? 1e9 : 10e9], jumps: 0 }) };
const withWay = loops(APP, aw, ask({ scu: 10, pace, start: "s" }), 3).find((l) => l.legs.every((x) => x.at!.id !== "s"))!;
eq([withWay.legs[0].at!.id, withWay.approach?.commodity, withWay.approach?.profit, loops(APP, aw, ask({ scu: 10, pace }), 3)[0].approach], ["c", "W", 40, undefined], "the way to the first place takes a load that pays, outside the trip's totals");
eq(routes(NF, nf, ask({ scu: 100, sort: "score", pace })).map((r) => [r.hops, r.jumps]), [[1, 0], [2, 1], [undefined, undefined]], "hops and jumps of a route");
eq(routes(NF, nf, ask({ scu: 100, min: 1050 })).map((r) => r.to!.id), ["lost", "far"], "a least profit leaves the small routes out");
const nearFly = routes(NF, nf, ask({ scu: 100, pace })).find((r) => r.to!.id === "near")!.fly!;
eq([routes(NF, nf, ask({ scu: 100, pace, legMax: Math.ceil(nearFly / 60) })).map((r) => r.to!.id), routes(NF, nf, ask({ scu: 100, legMax: 1 })).length], [["near"], 3], "a longest flight keeps the near place; a leg with no known time goes; without a pace nothing is cut");
// X pays a -> b and b -> a: there and back with one good, which "different goods" refuses
const SAME = parseMarket({ ...RAW, commodities: ["X"], terminals: [[1, "A"], [2, "B"]],
  rows: [[0, 0, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 30, 30, 30, 30, 0, 0], [0, 1, 32, "2026-01-01", 12, 12, 12, 12, 100000, 0, 20, 20, 20, 20, 0, 0]] });
eq([loops(SAME, rw, ask({ scu: 10 }), 2).length, loops(SAME, rw, ask({ scu: 10, diff: true }), 2).length, loops(ring, rw, ask({ scu: 10, diff: true }), 3).length], [1, 0, 1], "different goods: no commodity twice in a round trip");
// carbon: worst 281,088, mean 645,120 for the full hold
eq([routes(m, world, ask({ commodity: "Carbon", minLow: 281088 })).length, routes(m, world, ask({ commodity: "Carbon", minLow: 281089 })).length, routes(m, world, ask({ commodity: "Carbon", from: "harbor", to: "gate", minLow: 9e9 })).length], [1, 0, 1], "a least worst profit; a route asked for by name is shown all the same");
const weakest = Math.min(...three[0].legs.map((l) => l.low));
eq([loops(ring, rw, ask({ scu: 10, minLow: weakest }), 3).length, loops(ring, rw, ask({ scu: 10, minLow: weakest + 1 }), 3).length, weakest < three[0].low], [1, 0, true], "a round trip's least worst profit holds for every leg");
eq(routes(MIX, rw, ask({ scu: 100, mix: true, minLow: 2000 })).map((r) => r.parts?.length), [3], "the least profit is of the whole mixed load: a small commodity still tops it up");
eq([toQuery({ ...DEFAULT, minLow: 250000 }), parseState("?minworst=250000", {}).minLow, cleanState({ minLow: -4 }).minLow], ["?minworst=250000", 250000, 0], "the least worst profit is in the link");
eq([fmtTime(45), fmtTime(1080), fmtTime(7500), fmtTime(undefined), fmtHops(2, 1), fmtHops(1, 0), fmtHops(undefined, 0)], ["45 s", "18 min", "2 h 05 min", "—", "2 hops · 1 jump", "1 hop", ""], "times and hops as text");
const timedLoop = loops(ring, rw, ask({ scu: 10, pace }), 3)[0];
ok(timedLoop.secs !== undefined && timedLoop.hops === 3 && Math.abs(timedLoop.secs - timedLoop.legs.reduce((a, l) => a + l.fly! + handling(l.units, 32, pace.handling) + 300, 0)) < 1e-6, "a round trip's time: every leg flown and loaded, a stop at every place");
eq([toQuery({ ...DEFAULT, min: 50000, tunnel: 90, stop: 0 }), parseState("?min=50000&tunnel=90&stop=0", {}).stop, cleanState({ tunnel: 99999 }).tunnel, DEFAULT.sort], ["?min=50000&tunnel=90&stop=0", 0, 240, "profit"], "least profit and the time estimates are in the link; profit is the default");
eq([toQuery({ ...DEFAULT, jump: 25, start: "RR_HUR_LEO" }), parseState("?jump=25&start=RR_HUR_LEO", {}).jump, parseState("?start=RR_HUR_LEO", {}).start, cleanState({ jump: 300 }).jump], ["?jump=25&start=RR_HUR_LEO", 25, "RR_HUR_LEO", 40], "the jump risk and the start are in the link");
// a good there-and-back against the same two places padded with a weak third leg: any length keeps the short one first
const PAD = parseMarket({ ...RAW, commodities: ["X", "Y", "Z"], terminals: [[1, "A"], [2, "B"], [3, "C"]],
  rows: [[0, 0, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 0, 0, 0, 0, 0, 0], [0, 1, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 60, 60, 60, 60, 0, 0],
    [1, 1, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 0, 0, 0, 0, 0, 0], [1, 0, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 60, 60, 60, 60, 0, 0], [1, 2, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 61, 61, 61, 61, 0, 0],
    [2, 2, 32, "2026-01-01", 10, 10, 10, 10, 100000, 0, 0, 0, 0, 0, 0, 0], [2, 0, 32, "2026-01-01", 0, 0, 0, 0, 0, 0, 11, 11, 11, 11, 0, 0]] });
eq([loops(PAD, rw, ask({ scu: 10, sort: "score", pace }), ANY_STOPS).map((l) => l.legs.length), loops(PAD, rw, ask({ scu: 10, sort: "profit", pace }), ANY_STOPS).map((l) => l.legs.length)], [[2, 3], [3, 2]], "best overall is neutral to length: a weak extra leg does not lift a trip; by profit it does");
const tAny = performance.now();
const anyLen = loops(baked, { spot: (t) => (placed.has(t) ? { id: String(t), name: String(t), sys: "S" } : undefined), dist: () => 1e9 }, ask({ scu: 96, sort: "score", pace }), ANY_STOPS);
const tookAny = performance.now() - tAny;
ok(anyLen.length > 0 && anyLen.every((l) => l.legs.length >= 2 && l.legs.length <= 8 && l.legs.every((x, i) => x.to!.id === l.legs[(i + 1) % l.legs.length].at!.id)), "loops of any length close");
ok(tookAny < 6000, `loops of every length over the baked market took ${Math.round(tookAny)} ms`);
ok(new Set(anyLen.map((l) => l.legs.length)).size > 1 && anyLen.some((l) => l.legs.length <= 4), `any length is not only the longest trips: ${anyLen.map((l) => l.legs.length).join(",")}`);
console.log(`  loops of every length: ${Math.round(tookAny)} ms, lengths in order ${anyLen.map((l) => l.legs.length).join(",")}`);

// what the comparison with other route planners turned up: boxes, fees, unreported demand, contraband, sold out
eq([split(100, 32), split(100, 8), split(7, 0), split(0, 32)], [[[32, 3], [4, 1]], [[8, 12], [4, 1]], [[4, 1], [2, 1], [1, 1]], []], "a load as boxes, the largest first, none over the limit");
const T = (rows: number[][], names = ["X", "Y"], illegal?: Record<string, string[]>) => parseMarket({ ...RAW, commodities: names, illegal, terminals: [[1, "A"], [2, "B"], [3, "C"]],
  rows: rows.map(([c, t, buy, stock, stockMean, sell, demand]) => [c, t, 32, "2026-01-01", buy, buy, buy, buy, stock, stockMean, sell, sell, sell, sell, demand, demand]) });
const FEE = { load: 100, unload: 50, fee: 1000, box: { 32: [10, 10, 100], 8: [4, 4, 30] } };
const feePace: Pace = { ...pace, handling: FEE };
const two = T([[0, 0, 10, 500, 500, 0, 0], [0, 1, 0, 0, 0, 110, 500]]);
const [paid] = routes(two, rw, ask({ scu: 64, pace: feePace })), [small] = routes(two, rw, ask({ scu: 64, pace: { ...feePace, box: 8 } }));
eq([paid.fee, paid.profit, paid.low, partsOf(paid)[0].profit], [1200, 5200, 5200, 6400], "the auto-loading fee is taken off the profit, not off the prices shown");
eq([small.fee, boxOf(small, 8), small.secs! - paid.secs!], [1240, 8, 24], "a ship that takes only small boxes pays and waits for more of them");
eq(routes(T([[0, 0, 10, 5, 5, 0, 0], [0, 1, 0, 0, 0, 110, 500]]), rw, ask({ scu: 64, pace: feePace })).length, 0, "a load that does not earn its fee is left out");
const doubt = T([[0, 0, 10, 500, 500, 0, 0], [0, 1, 0, 0, 0, 110, 0], [0, 2, 0, 0, 0, 100, 500]]);
eq([routes(doubt, rw, ask({ scu: 64 })).map((r) => !!r.unsure).sort(), routes(doubt, rw, ask({ scu: 64, known: true })).map((r) => r.to!.id)], [[false, true], [routes(doubt, rw, ask({ scu: 64 })).find((r) => !r.unsure)!.to!.id]], "a buyer with no demand reported is marked, or left out when asked");
eq(routes(T([[0, 0, 10, 0, 500, 0, 0], [0, 1, 0, 0, 0, 110, 500]]), rw, ask({ scu: 64 })).length, 0, "stock this month and none in the last report: sold out");
eq(routes(T([[0, 0, 10, 0, 0, 0, 0], [0, 1, 0, 0, 0, 110, 500]]), rw, ask({ scu: 64 })).length, 0, "no stock all month: sold out too");
eq(routes(two, rw, ask({ scu: 100, need: { dock: false, pad: 0, box: 32 } }))[0].units, 96, "a ship of one box size carries whole boxes");
const neon = T([[0, 0, 10, 500, 500, 0, 0], [0, 1, 0, 0, 0, 110, 500]], ["Neon", "Y"], { neon: ["UEE"] });
const inPyro: World = { ...rw, spot: (t) => { const s = rw.spot(t); return s && { ...s, sys: "Pyro" }; } };
eq([routes(neon, rw, ask({ scu: 9 })).length, routes(neon, rw, ask({ scu: 9, legal: true })).length, routes(neon, inPyro, ask({ scu: 9, legal: true })).length, routes(neon, rw, ask({ scu: 9, legal: true, commodity: "neon" })).length], [1, 0, 1, 1], "contraband is left out, but not inside Pyro nor when picked by name");
eq(routes(two, rw, ask({ scu: 9, skip: ["x"] })).length, 0, "a commodity left out");
const link = "?skip=" + encodeURIComponent("Gold") + "&legal=0&known=1&unload=0", back = parseState(link, {});
eq([back.skip, back.legal, back.known, back.unload, parseState(toQuery(back), {}).skip, toQuery(DEFAULT)], [["Gold"], false, true, false, ["Gold"], ""], "the new filters are in the link");
ok(Object.keys(baked.illegal ?? {}).includes("neon") && Object.keys(baked.illegal ?? {}).every((n) => baked.commodities.some((c) => c.toLowerCase() === n)), "the baked contraband names commodities of the list");

// one route opened
const cargo = read("cargo.json") as CargoData;
for (const s of cargo.ships.filter((x) => x.scu > 0)) {
  const units = s.scu, held = stow(s, [{ ...partsOf(paid)[0], units }]);
  const inside = held.boxes.reduce((a, b) => a + b.size, 0);
  ok(inside + held.left === units && held.boxes.length <= units, `${s.name}: every SCU is in a box or counted as left (${inside} + ${held.left} of ${units})`);
  ok(held.left === pack(s, { counts: held.counts.reduce((a, c) => a.map((v, i) => v + c[i])) }).left.reduce((a, n, i) => a + n * [1, 2, 4, 8, 16, 24, 32][i], 0), `${s.name}: the boxes named are the boxes packed`);
}
const cat = cargo.ships.find((s) => s.id === "DRAK_Caterpillar")!, mixedHold = stow(cat, [{ ...partsOf(paid)[0], units: 70 }, { ...partsOf(paid)[0], commodity: "Y", units: 33 }]);
eq([mixedHold.counts.map(scuOf), [0, 1].map((k) => mixedHold.boxes.filter((b) => b.part === k).reduce((a, b) => a + b.size, 0)), mixedHold.left], [[70, 33], [70, 33], 0], "each commodity keeps its own SCU in the hold");
const sure = routes(doubt, rw, ask({ scu: 64, pace })).find((r) => !r.unsure)!;
const other = others(doubt, rw, ask({ scu: 64, pace }), sure);
eq(other.map((o) => [o.spot.id, o.got, o.profit, o.unsure]), [[rw.spot(2)!.id, 7040, 6400, true]], "another buyer for the load, its doubt marked");
const ranks = compare(two, rw, ask({ scu: 64, pace }), paid, [{ id: "s", name: "Small", scu: 8, pace }, { id: "b", name: "Big", scu: 320, pace }, { id: "n", name: "None", scu: 0, pace }]);
eq(ranks.map((s) => [s.id, s.route.units]), [["b", 320], ["s", 8]], "ships ranked by what they earn an hour");
// a ship's row shows what the route opens with in that ship, other goods to fill the hold with and all
{
  const wm = baked, at = (t: number) => (placed.has(t) ? { id: String(t), name: String(t), sys: "S" } : undefined), bw = { spot: at, dist: () => 1e9 };
  const q = ask({ scu: 96, pace, mix: true }), hs = [{ id: "a", name: "A", scu: 32, pace }, { id: "b", name: "B", scu: 500, pace }, { id: "c", name: "C", scu: 2000, pace }];
  let seen = 0;
  for (const r of routes(wm, bw, q).slice(0, 12)) for (const c of compare(wm, bw, q, r, hs)) {
    const h = hs.find((x) => x.id === c.id)!, open = sameRun(routes(wm, bw, { ...q, scu: h.scu, need: undefined, pace: h.pace, commodity: "", from: r.at!.id, to: r.to!.id }), r)!;
    seen++; ok(open.profit === c.route.profit && open.units === c.route.units, `${r.commodity} in ${c.name}: listed ${c.route.units} SCU, opens with ${open.units}`);
  }
  ok(seen > 12, "ships compared on the real prices");
  const l = routes(wm, bw, q), f = foldPairs(l), key = (r: { at?: { id: string }; to?: { id: string } }) => `${r.at!.id}>${r.to!.id}`;
  ok(f.reduce((a, x) => a + 1 + x.more.length, 0) === l.length && new Set(f.map((x) => key(x.route))).size === f.length && f.every((x) => x.more.every((m) => key(m) === key(x.route))), "one row a pair of places, no load lost");
  const s = sureFirst(l), firstRisky = s.findIndex((r) => !isSure(r));
  ok(s.length === l.length && (firstRisky < 0 || !s.slice(firstRisky).some(isSure)), "the safe runs come first");
}
const goods2 = T([[0, 0, 10, 500, 500, 0, 0], [0, 1, 0, 0, 0, 110, 500], [1, 0, 10, 500, 500, 0, 0], [1, 1, 0, 0, 0, 900, 500]]);
const cheap = routes(goods2, rw, ask({ scu: 64, pace })).find((r) => r.commodity === "X")!;
eq(compare(goods2, rw, ask({ scu: 64, pace }), cheap, [{ id: "a", name: "A", scu: 64, pace }]).map((x) => [x.route.commodity, x.route.profit]), [["X", cheap.profit]], "the comparison keeps the route's goods, though another pays better");
eq(there(paid, paid, feePace).secs, 2 * (paid.fly! + handling(64, 32, FEE) + 300), "both ways loaded: one flight and one loading each way, a stop at each end");
const best3 = picks(routes(baked, { spot: (t) => (placed.has(t) ? { id: String(t), name: String(t), sys: "S" } : undefined), dist: () => 1e9 }, ask({ scu: 96, pace })));
ok(best3.length >= 1 && best3.length <= 3 && new Set(best3.map((p) => p.route)).size === best3.length && best3.flatMap((p) => p.for).length === 3, "three kinds of best, each route once");

const bakedWorld = { spot: (t: number) => (placed.has(t) ? { id: String(t), name: String(t), sys: "S" } : undefined), dist: () => 1e9 };
{
  const none = baked.offers.filter((o) => o.buy[0] && !o.stock), ids = new Set(none.map((o) => `${o.c}:${o.t}`));
  const bought = routes(baked, bakedWorld, ask({ scu: 1440 })).flatMap((r) => partsOf(r)).filter((p) => ids.has(`${p.buy.c}:${p.buy.t}`));
  eq(bought.length, 0, "no baked route, mixed or not, buys from a seller with no stock");
}
for (const basis of ["low", "mean", "high", "last"] as const) {
  const off = routes(baked, bakedWorld, ask({ scu: 696, basis, mix: true })).filter((r) => Math.abs(investAt(r, basis) - r.cost) > 1);
  eq(off.length, 0, `investment at the ${basis} price is what the route costs, mixed loads too`);
}
eq([marginOf(33, 100), marginOf(-10, 100), marginOf(5, 0)], [0.33, -0.1, undefined], "margin: profit per money invested");

// staying in one system: A and B in one, C in another
{
  const w: World = { spot: (t) => ({ id: String(t), name: String(t), sys: t < 3 ? "Stanton" : "Pyro" }), dist: () => 1e9 }, m3 = T([[0, 0, 10, 500, 500, 0, 0], [0, 1, 0, 0, 0, 20, 500], [0, 2, 0, 0, 0, 90, 500]]);
  const ends = (stay: boolean) => routes(m3, w, ask({ scu: 8, stay })).map((r) => r.to!.id);
  eq([ends(false), ends(true)], [["3", "2"], ["2"]], "no route to another system");
  eq(others(m3, w, ask({ scu: 8, stay: true }), routes(m3, w, ask({ scu: 8, stay: true }))[0]).length, 0, "nor another buyer there");
  eq([toQuery({ ...DEFAULT, stay: true }), parseState("?stay=1", {}).stay, DEFAULT.stay], ["?stay=1", true, false], "staying in one system is in the link");
}

// other amounts than planned: what the terminal turned out to have
{
  const own = ask({ scu: 100, mix: true, pace: feePace }), head = routes(MIX, { ...rw }, own).find((r) => r.parts)!, names = partsOf(head).map((p) => p.commodity);
  const same = resize(head, {}, own), near6 = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  ok((["units", "cost", "profit", "low", "mean", "high", "fee", "secs"] as const).every((k) => near6(same[k]!, head[k]!)), "no change: the plan's own figures");
  const half = resize(head, { [names[0]]: 10, [names[1]]: 0 }, own), p0 = partsOf(half)[0];
  eq([partsOf(half).map((p) => p.units), half.units], [[10, 0, partsOf(head)[2].units], 10 + partsOf(head)[2].units], "amounts by commodity, the rest as planned");
  ok(near6(p0.cost, 10 * buyAt(p0.buy, own.basis)) && near6(half.profit, partsOf(half).reduce((a, p) => a + p.profit, 0) - half.fee!) && half.fee! < head.fee! && half.secs! < head.secs!, "less bought: less cost, fee and time");
  const none = resize(head, Object.fromEntries(names.map((n) => [n, 0])), own);
  eq([none.units, none.cost, none.profit, none.fee], [0, 0, 0, 0], "nothing bought costs nothing");
  eq([resize(head, { [names[0]]: 1e9 }, own).units, resize(head, { [names[0]]: -5 }, own).parts![0].units], [100, 0], "never more than the hold, never below nothing");
  eq(resize(head, { [names[0]]: 31 }, { ...own, need: { dock: false, pad: 0, box: 8 } }).parts![0].units, 24, "whole boxes for a ship that takes one size");
  const one = routes(two, rw, ask({ scu: 64, pace: feePace }))[0];
  eq([resize(one, {}, ask({ scu: 64, pace: feePace })).profit, resize(one, { X: 32 }, ask({ scu: 64, pace: feePace })).units], [one.profit, 32], "a load of one commodity too");
}

// PvP spots: real places of the map, left out unless shown or asked for, high risk and a halved score when they are in
const mapIds = new Set((read("map.json") as { locations: { id: string }[] }).locations.map((l) => l.id)), [hotA, hotB] = [...PVP_PLACES];
ok([...PVP_PLACES].every((id) => mapIds.has(id)), "every PvP spot is a place of the map");
eq([avoided(DEFAULT), avoided({ ...DEFAULT, from: hotA }), avoided({ ...DEFAULT, calm: false, avoid: ["x"] })], [[hotA, hotB], [hotB], ["x"]], "PvP spots are avoided unless asked for by name or shown");
eq([parseState("?pvp=1", null).calm, parseState("?scu=8", null).calm, toQuery({ ...DEFAULT, calm: false }), toQuery(DEFAULT)], [false, true, "?pvp=1", ""], "the PvP filter in the link");
eq([riskOf({ low: 100, mean: 100, pvp: true }), riskOf({ low: 100, mean: 100, lawless: true })], ["high", "medium"], "a PvP spot is high risk, a lawless system never low");
const placedAt = (ids: string[], sys: string): World => ({ spot: (t) => ({ id: ids[t - 1] ?? String(t), name: String(t), sys }), dist: () => 1e9 });
const trusts = [placedAt(["a", "b"], "Stanton"), placedAt(["a", "b"], "Pyro"), placedAt([hotA, "b"], "Pyro")].map((w) => routes(baked, w, ask({ scu: 64, pace }))).map((l) => l.find((r) => !r.thin && !r.unsure && !r.jumps && l.length > 0));
ok(trusts.every((r) => !r || !!r.trust), "every route keeps a trust");
// ships from RSI+: a file in HangarXPLOR's shape, or FleetView's
const hulls = (read("cargo.json") as { ships: { id: string; name: string }[] }).ships;
const xplor = readFleet([{ ship_code: "MISC_Hull_B", name: "Hull B", entity_type: "ship", pledge_cost: "$90.00 USD" }, { ship_code: "RSI_Constellation_Andromeda", name: "Constellation Andromeda", entity_type: "ship" }, { ship_code: "GAMA_Hy_n", name: "Hy\u016bn", entity_type: "ship" }, { ship_code: "AEGS_Eclipse", name: "Eclipse", entity_type: "ship" }, { name: "Hull B", type: "ship" }, { name: "A paint", type: "paint" }, null, 4]);
eq(matchFleet(xplor!, hulls), { ids: ["MISC_Hull_B", "RSI_Constellation_Andromeda_GS", "GAMA_Hyun"], rest: ["Eclipse"] }, "an RSI+ file: its cargo ships once each, the rest named");
eq(["Aurora Mk II", "Aurora Mk I MR", "A2 Hercules", "Hercules Starlifter C2", "Carrack w/C8X", "600i Explorer", "Mercury"].map((name) => matchFleet([{ name, code: "" }], hulls).ids[0]),
  ["RSI_Aurora_Mk2", "RSI_Aurora_GS_MR", "CRUS_Starlifter_A2", "CRUS_Starlifter_C2", "ANVL_Carrack", "ORIG_600i", "CRUS_Star_Runner"], "names the RSI site and the game write differently");
eq([readFleet({ a: 1 }), readFleet([]), readFleet("x")], [undefined, undefined, undefined], "what is not a fleet is refused");
eq([cleanFleet({ ships: ["A", "A", "<b>", 3] }), cleanFleet(["B"]), cleanFleet({}), cleanFleet(null)], [["A"], ["B"], [], []], "the saved list");

// how much of a load a buyer with no demand reported is expected to take
{
  const few = parseMarket(RAW), many = parseMarket({ ...RAW, terminals: Array.from({ length: 40 }, (_, i) => [i + 1, `T${i + 1}`]), rows: Array.from({ length: 40 }, (_, i) => [0, i, 32, "2026-12-27", 0, 0, 0, 0, 0, 0, 430, 430, 430, 430, i < 20 ? 100 : 1000, 100]) });
  eq([takenShare(few, 64), takenShare(many, 0)], [UNSURE_TRUST, UNSURE_TRUST], "too few buyers to tell, or no load");
  eq([50, 100, 200, 1000, 2000].map((u) => +takenShare(many, u).toFixed(4)), [1, 1, 0.75, 0.55, 0.275], "what the buyers with a demand would take");
  const baked = parseMarket(read("trade.json")), at = [8, 64, 256, 1024, 4096].map((u) => takenShare(baked, u));
  ok(at.every((x, i) => x > 0 && x <= 1 && (!i || x < at[i - 1])), `the larger the load the less of it is counted on: ${at}`);
}
// plan B and the likely load, on places in a row: 1 sells, 2, 3 and 4 buy
{
  const buy = (c: number, price: number, stock: number, mean: number, low: number) => [c, 0, 32, "2026-12-27", price, price, price, price, stock, mean, 0, 0, 0, 0, 0, 0, low];
  const sell = (c: number, t: number, price: number, demand = 1000) => [c, t, 32, "2026-12-27", 0, 0, 0, 0, 0, 0, price, price, price, price, demand, demand];
  const m = parseMarket({ source: "t", url: "", fetched: "2026-12-28T00:00:00Z", range: "month", commodities: ["A", "B", "C", "D"], terminals: [[1, "One"], [2, "Two"], [3, "Three"], [4, "Four"]],
    rows: [buy(0, 100, 200, 90, 40), buy(1, 100, 500, 500, 500), buy(2, 100, 500, 500, 500), buy(3, 100, 30, 30, 30), sell(0, 1, 300), sell(1, 1, 150), sell(3, 1, 120), sell(0, 2, 290), sell(2, 2, 260), sell(2, 3, 400)] });
  const w: World = { spot: (t) => ({ id: String(t), name: `T${t}`, sys: "Stanton" }), dist: (a, b) => Math.abs(+a - +b) * 1e9 };
  const a = ask({ scu: 100, basis: "low", sort: "profit" }), plan = routes(m, w, { ...a, to: "2" })[0];
  eq([plan.commodity, plan.units, likelyOf(plan.buy)], ["A", 40, 90], "the safe amount is the month's lowest, the likely one the lower of last report and mean");
  eq([likelyLoad(m, w, a, plan)?.units, likelyLoad(m, w, { ...a, basis: "mean" }, plan)], [90, undefined], "the likely load of the same run, only when planning on the worst case");
  const short = resize(plan, { A: 10 }, a), b = planB(m, w, a, short);
  eq([b.room, b.here!.add.map((p) => [p.commodity, p.units]), b.here!.route.units, b.here!.route.profit], [90, [["B", 90]], 100, 10 * 200 + 90 * 50], "the room is filled with what pays most for the same buyer");
  eq(b.elsewhere.map((x) => [x.route.to!.id, x.add.map((p) => [p.commodity, p.units]), x.unsold, x.lost, x.route.profit]),
    [["4", [["C", 90]], 10, 1000, 90 * 300 - 1000], ["3", [["C", 90]], 0, 0, 10 * 190 + 90 * 160]], "other places, what they do not take counted as lost");
  ok(!b.here!.add.some((p) => p.commodity === "A"), "a commodity of the plan is not offered again");
  eq(planB(m, w, { ...a, budget: 3000 }, short).here!.add.map((p) => [p.commodity, p.units]), [["B", 20]], "no more than the money left buys");
  eq(planB(m, w, a, resize(plan, { A: 0 }, a)).elsewhere[0].route.to!.id, "4", "nothing in stock at all: the best other run from here");
  const slow = { ...a, pace: { ...pace, handling: { load: 120, unload: 120, fee: 100, box: { "32": [18, 18, 680], "16": [12, 12, 400], "8": [8, 8, 190], "4": [4, 4, 100], "2": [3, 3, 60], "1": [2, 2, 40] } } } } as Ask, one = routes(m, w, { ...slow, to: "2" })[0], more = goodsFrom(m, w, slow, one, "2");
  close(resize(one, { A: 10, B: 0 }, slow, more).secs!, resize(one, { A: 10 }, slow).secs!, "a commodity set to nothing takes no loading time and gives none back");
  const x = b.elsewhere[0], open = routes(m, w, { ...a, to: "4" })[0], load = aboardOf(x.route, x.lost);
  close(resize(open, load.units, a, goodsFrom(m, w, a, open, "4"), load.lost).profit, x.route.profit, "opened, it pays what was promised");
}

// an opened route in the address
{
  const o = { commodity: "Recycled Material Composite", at: "RR_P6_L5", dest: "RR_P3_L3" };
  eq(openOf(`?ship=X&${openQuery(o)}`), o, "an opened route comes back from its own link");
  const load = { units: { "Construction Materials": 200, Waste: 0 }, lost: 1200, other: 30 };
  eq(openOf(`?${openQuery({ ...o, load })}`), { ...o, load }, "amounts set by hand come back from the link");
  eq([openOf("?open=Copper&at=A&dest=B&load=x.Copper,-5.Waste,nonsense"), openOf("?open=Copper&load=5.Copper")], [{ commodity: "Copper", at: "A", dest: "B" }, { commodity: "Copper", at: "", dest: "" }], "a broken load, or one with no places, is left out");
  eq([untold(DEFAULT), untold({ ...DEFAULT, budget: 5 }), untold({ ...DEFAULT, from: "A" }), untold({ ...DEFAULT, scu: 96 })], [true, false, false, false], "nothing said about ship, money or route yet");
  eq([openOf("?open=Copper&from=A&to=B"), openOf("?open=Copper&at=A"), openOf("?ship=X"), openOf("?open=Copper&at=%3Cb%3E&dest=B")], [{ commodity: "Copper", at: "", dest: "" }, { commodity: "Copper", at: "", dest: "" }, null, { commodity: "Copper", at: "", dest: "" }], "older links and broken places");
  eq(parseState(`?${openQuery(o)}`, { scu: 5, v: 2 }).scu, DEFAULT.scu, "a link to a route is a whole view: saved settings stay out of it");
}

if (fails) { console.error(`trade: ${fails} failed`); process.exit(1); }
console.log("trade: all ok");
