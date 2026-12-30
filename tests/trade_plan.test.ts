// The best round of a ship (src/trade/plan.ts): checked against every circle tried one by one on small made-up
// markets, and against the page's own routes and round trips on the baked prices.
// Run: node --no-warnings tests/trade_plan.test.ts
import { readFileSync } from "node:fs";
import { indexMap } from "../src/map/data.ts";
import { avoided, DEFAULT, driveOf, flight, loads, loadSecs, loops, parseMarket, perHour, routes, type Ask, type Market, type Pace, type Route, type World } from "../src/trade/model.ts";
import { bestPlan, byBest, shipBest, type Plan } from "../src/trade/plan.ts";
import { worldOf } from "../src/trade/world.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } };
const near = (a: number, b: number, m: string) => ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${m}: ${a} != ${b}`);
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const pace: Pace = { drive: driveOf([532468700, 4259250, 5427125, 9.3, 24])!, tunnel: 240, stop: 300, handling: { load: 120, unload: 120, fee: 100, box: { "32": [18, 18, 680], "8": [8, 8, 190], "1": [2, 2, 40] } } };
const ask = (p: Partial<Ask> = {}): Ask => ({ ...DEFAULT, scu: 64, pace, ...p });

// a repeatable run of random numbers
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function made(places: number, goods: number): { m: Market; w: World } {
  const at = Array.from({ length: places }, () => [rnd() * 6e10, rnd() * 6e10]), rows: unknown[] = [];
  for (let c = 0; c < goods; c++) for (let t = 0; t < places; t++) {
    const x = rnd(), p = Math.round(500 + rnd() * 4000), amount = Math.round(10 + rnd() * 200);
    if (x < 0.3) rows.push([c, t, 32, "2026-12-27", p, p, p, p, amount, amount, 0, 0, 0, 0, 0, 0]);
    else if (x < 0.65) rows.push([c, t, 32, "2026-12-27", 0, 0, 0, 0, 0, 0, p, p, p, p, amount, amount]);
  }
  const m = parseMarket({ source: "t", url: "", fetched: "2026-12-28T00:00:00Z", range: "month", commodities: Array.from({ length: goods }, (_, i) => `G${i}`), terminals: at.map((_, i) => [i + 1, `T${i + 1}`]), rows });
  const d = (a: string, b: string) => Math.hypot(at[+a - 1][0] - at[+b - 1][0], at[+a - 1][1] - at[+b - 1][1]);
  return { m, w: { spot: (t) => ({ id: String(t), name: `T${t}`, sys: "Stanton" }), dist: d } };
}
/** the best rate and the best profit of every circle of 2 to `most` places, with every load or none on every leg */
function brute(m: Market, w: World, a: Ask, places: number, most: number): { hour: number; profit: number } {
  const by = new Map<string, Route[]>();
  for (const r of loads(m, w, a)) { const k = `${r.at!.id}>${r.to!.id}`; by.set(k, [...(by.get(k) ?? []), r]); }
  const best = { hour: 0, profit: 0 };
  const walk = (path: string[], sums: { p: number; s: number; from: boolean; to: boolean }[]) => {
    const here = path[path.length - 1];
    const step = (to: string) => sums.flatMap((x) => [
      { ...x, s: x.s + flight({ legs: [w.dist(here, to)!], jumps: 0 }, pace) + pace.stop },
      ...(by.get(`${here}>${to}`) ?? []).map((r) => ({ p: x.p + r.profit, s: x.s + r.fly! + loadSecs(r, pace) + pace.stop, from: x.from || here === a.from, to: x.to || to === a.to })),
    ]);
    if (path.length > 1) for (const x of step(path[0])) if ((!a.from || x.from) && (!a.to || x.to)) { best.hour = Math.max(best.hour, (x.p / x.s) * 3600); best.profit = Math.max(best.profit, x.p); }
    if (path.length < most) for (let t = 1; t <= places; t++) if (!path.includes(String(t))) walk([...path, String(t)], step(String(t)));
  };
  for (let t = 1; t <= places; t++) walk([String(t)], [{ p: 0, s: 0, from: false, to: false }]);
  return best;
}
const sound = (p: Plan, most: number, tag: string) => {
  ok(p.legs.length >= 2 && p.legs.length <= most && new Set(p.legs.map((l) => l.at.id)).size === p.legs.length, `${tag}: at most ${most} places, none twice`);
  ok(p.legs.every((l, i) => l.to.id === p.legs[(i + 1) % p.legs.length].at.id && (!l.route || (l.route.at!.id === l.at.id && l.route.to!.id === l.to.id))), `${tag}: a closed circle`);
  near(p.profit, p.legs.reduce((s, l) => s + (l.route?.profit ?? 0), 0), `${tag}: profit is the legs'`);
  near(p.hour, (p.profit / p.legs.reduce((s, l) => s + l.secs, 0)) * 3600, `${tag}: per hour`);
  ok(!!p.legs[0].route, `${tag}: begins with a load`);
};

let empty = 0, longer = 0;
for (let k = 0; k < 12; k++) {
  const { m, w } = made(5, 3);
  for (const most of [2, 3, 4]) for (const p of [{}, { from: "2" }, { to: "3" }, { from: "1", to: "4" }, { budget: 60000 }]) {
    const a = ask(p), tag = `market ${k}, ${most} places, ${JSON.stringify(p)}`, got = bestPlan(m, w, a, most), all = brute(m, w, a, 5, most), rich = bestPlan(m, w, a, most, "profit");
    near(got?.hour ?? 0, all.hour, tag);
    near(rich?.profit ?? 0, all.profit, `${tag}, most profit`);
    if (rich) sound(rich, most, `${tag}, most profit`);
    if (!got) continue;
    sound(got, most, tag);
    if (got.legs.some((l) => !l.route)) empty++;
    if (got.legs.length > 2) longer++;
    if (p.from) ok(got.legs[0].at.id === p.from, `${tag}: begins where asked`);
  }
}
ok(empty > 0 && longer > 0, "the made-up markets have rounds with an empty leg and rounds over more than two places");

// the baked prices: never below the best single run or the best round trip of the page
const market = parseMarket(read("trade.json")), world = worldOf(indexMap(read("map.json")));
for (const [scu, budget] of [[46, 0], [576, 500_000], [576, 0]]) {
  const a = ask({ scu, budget, avoid: avoided(DEFAULT), basis: "mean", sort: "hour" }), p = bestPlan(market, world, a, 4)!, tag = `${scu} SCU, ${budget}`;
  sound(p, 4, tag);
  const run = routes(market, world, a)[0];
  ok(p.hour >= perHour(run.profit, run.secs)! * (1 - 1e-9), `${tag}: at least the best single run`);
  for (const n of [2, 3, 4]) { const l = loops(market, world, a, n)[0]; if (l) ok(p.hour >= perHour(l.profit, l.secs)! * (1 - 1e-9), `${tag}: at least the round trip over ${n}`); }
  const worst = { ...a, basis: "low" as const, sort: "profit" as const }, rich = bestPlan(market, world, worst, 4, "profit")!;
  sound(rich, 4, `${tag}, worst case`);
  near(rich.profit, rich.low, `${tag}: at the worst prices the profit is the worst case`);
  ok(rich.profit >= routes(market, world, worst)[0].profit - 1e-6 && [2, 3, 4].every((n) => (loops(market, world, worst, n)[0]?.profit ?? 0) <= rich.profit + 1e-6), `${tag}: no run or round trip of the page pays more in the worst case`);
  if (budget) ok(p.cost <= budget && p.legs.every((l) => !l.route || l.route.cost <= budget), `${tag}: no leg over the money`);
  ok(!p.legs.some((l) => a.avoid!.includes(l.at.id)), `${tag}: keeps away from avoided places`);
}
for (const goal of ["hour", "profit"] as const) for (const scu of [46, 576]) {
  const a = ask({ scu, avoid: avoided(DEFAULT) }), p = bestPlan(market, world, { ...a, stay: true }, 4, goal)!, each = ["Stanton", "Pyro", "Nyx"].map((sys) => bestPlan(market, world, { ...a, sys }, 4, goal)?.[goal] ?? 0);
  ok(p.jumps === 0 && new Set(p.legs.map((l) => l.at.sys)).size === 1, `${scu} SCU, ${goal}: one system, no jump, empty legs too`);
  near(p[goal], Math.max(...each), `${scu} SCU, ${goal}: the best of the systems one by one`);
}
ok(bestPlan(market, world, ask({ pace: undefined })) === undefined && bestPlan(market, world, ask({ scu: 0 })) === undefined && bestPlan(market, world, ask({ from: "nowhere" })) === undefined, "no pace, no hold or an unknown place: no plan");

// ships ranked, one that can run nothing last; the other measures are the page's own first route
const crew = [{ id: "n", name: "None", scu: 0, pace }, { id: "s", name: "Small", scu: 8, pace }, { id: "b", name: "Big", scu: 320, pace }];
for (const by of ["hour", "profit", "margin", "score"] as const) {
  const list = crew.map((s) => shipBest(market, world, ask(), s, by)).sort(byBest);
  ok(list[2].ship.id === "n" && !list[2].plan && list[0].key >= list[1].key, `by ${by}: best first, none last`);
  if (by !== "hour" && by !== "profit") for (const b of list.slice(0, 2)) {
    const r = routes(market, world, ask({ scu: b.ship.scu, sort: by }))[0];
    near(b.plan!.profit, r.profit, `by ${by}, ${b.ship.name}: the page's first route`);
    near(b.plan!.legs.reduce((s, l) => s + l.secs, 0), r.secs!, `by ${by}, ${b.ship.name}: its round's time`);
  }
}

if (fails) { console.error(`trade plan: ${fails} failed`); process.exit(1); }
console.log("trade plan: all ok");
