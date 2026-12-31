// The round that earns a ship the most, or the most per hour ("My ships" on trade.html): a circle of 2 to MAX_CIRCLE places where
// every leg is flown with the load that suits it, or empty when that is quicker money. A run out with an empty way back
// is a circle of two places with one empty leg, so runs and round trips are compared by the same measure.
// Pure: tests/trade_plan.test.ts.
import {
  danger, flight, keyOf, leadOf, loads, loadSecs, MAX_STOPS, perHour, routes,
  boxOf, handling, partsOf, type Ask, type Hops, type Lead, type Market, type Pace, type Route, type Sort, type Spot, type World,
} from "./model.ts";
import { carried, type Circle } from "./carry.ts";
import { partOf, withParts, type Hauler } from "./detail.ts";

/** one flight of a plan; `route` = what is bought here and sold at the next stop, `carry` = what is bought here and sold further on,
 *  `through` = SCU aboard that were bought at an earlier stop; none of them = flown empty */
export interface PlanLeg { at: Spot; to: Spot; route?: Route; carry?: Route[]; through?: number; /** seconds: the flight, the loading and unloading, one stop */ secs: number; dist: number | undefined; hops: number; jumps: number }
export interface Plan {
  legs: PlanLeg[];
  /** the legs' profits added up: at the chosen price, and at the month's worst / mean / best */
  profit: number; low: number; mean: number; high: number;
  /** the most money in goods aboard at once */
  cost: number;
  secs: number; hour: number;
  dist: number | undefined; hops: number; jumps: number;
  thin: boolean; unsure: boolean; pvp: boolean; lawless: boolean;
  /** with a place to start from: the flight to the plan's first place */
  lead?: Lead;
}
export const MIN_CIRCLE = 2, MAX_CIRCLE = 6, DEFAULT_CIRCLE = 4;

// the hops between two places are the same for every ship, and asked again for each
const hopCache = new WeakMap<World, Map<string, Hops | null>>();
function hopsOf(w: World, a: string, b: string): Hops | undefined {
  let m = hopCache.get(w);
  if (!m) hopCache.set(w, (m = new Map()));
  const k = `${a}>${b}`;
  let h = m.get(k);
  if (h === undefined) {
    const d = w.hops ? undefined : w.dist(a, b);
    h = (w.hops ? w.hops(a, b) : d !== undefined ? { legs: [d], jumps: 0 } : undefined) ?? null;
    m.set(k, h);
  }
  return h ?? undefined;
}

interface Edge { profit: number; secs: number; route?: Route }

/**
 * The circle of at most `most` places with the highest profit (`goal`: of the round, or per hour) at the chosen price. No place is passed twice,
 * so no stock or demand is counted twice in a round. `ask.from` = a load is bought there; `ask.to` = one is sold there;
 * `ask.commodity` = every load is of it. undefined when nothing pays or no time can be worked out (no pace, no positions).
 *
 * Exact among the loads the page builds: for a rate R, profit - R x seconds is added up along a circle, and a circle
 * above 0 earns more than R. R is raised to the best circle's own rate until none is above 0. Each search goes only
 * where the best walk home in the places left could still beat what was found. The most profit of a round is the first
 * of those searches, at a rate of 0; of two rounds with the same profit either may come out.
 */
export function bestPlan(m: Market, w: World, ask: Ask, most = DEFAULT_CIRCLE, goal: "hour" | "profit" = "hour"): Plan | undefined {
  const pace = ask.pace;
  if (!pace) return undefined;
  const size = Math.min(Math.max(Math.round(most) || DEFAULT_CIRCLE, MIN_CIRCLE), Math.min(MAX_CIRCLE, MAX_STOPS));
  const spots: Spot[] = [], ix = new Map<string, number>();
  const place = (s: Spot) => { let i = ix.get(s.id); if (i === undefined) { ix.set(s.id, (i = spots.length)); spots.push(s); } return i; };
  const found = loads(m, w, ask).filter((r) => r.fly !== undefined)
    .sort((x, y) => y.profit - x.profit || x.buy.t - y.buy.t || x.sell.t - y.sell.t || x.buy.c - y.buy.c);
  for (const r of found) { place(r.at!); place(r.to!); }
  const n = spots.length;
  if (!n) return undefined;
  // the ways between two places: every load that is not both poorer and slower than another, and flying empty
  const ways: Edge[][] = Array.from({ length: n * n }, () => []);
  for (const r of found) {
    const e = { profit: r.profit, secs: r.fly! + loadSecs(r, pace) + pace.stop, route: r }, row = ways[place(r.at!) * n + place(r.to!)];
    if (!row.some((o) => o.profit >= e.profit && o.secs <= e.secs)) row.push(e);
  }
  const sells = new Set(found.map((r) => place(r.at!))), buys = new Set(found.map((r) => place(r.to!)));
  // empty flights only from where a load was sold to where one is bought: any other is a detour
  for (const a of buys) for (const b of sells) {
    if (a === b || (ask.stay && spots[a].sys !== spots[b].sys)) continue;
    const h = hopsOf(w, spots[a].id, spots[b].id);
    if (!h) continue;
    const fly = flight(h, pace);
    if (!ask.legMax || fly <= ask.legMax * 60) ways[a * n + b].push({ profit: 0, secs: fly + pace.stop });
  }
  const from = ask.from ? ix.get(ask.from) : undefined, to = ask.to ? ix.get(ask.to) : undefined;
  if ((ask.from && from === undefined) || (ask.to && to === undefined)) return undefined;

  const val = new Float64Array(n * n), pick = new Int32Array(n * n);
  let rate = 0, best: { path: number[]; edges: Edge[] } | undefined;
  for (let turn = 0; turn < 50; turn++) {
    for (let i = 0; i < n * n; i++) {
      // a place asked for by name is one of trade: the leg out of `from` and the one into `to` carry a load
      const must = Math.floor(i / n) === from || i % n === to;
      val[i] = -Infinity; pick[i] = -1;
      ways[i].forEach((e, k) => { const v = e.profit - rate * e.secs; if (v > val[i] && !(must && !e.route)) { val[i] = v; pick[i] = k; } });
    }
    const next = richest(n, size, val, from, to);
    if (!next) break;
    const edges = next.map((a, i) => { const k = a * n + next[(i + 1) % next.length]; return ways[k][pick[k]]; });
    const r = edges.reduce((a, e) => a + e.profit, 0) / edges.reduce((a, e) => a + e.secs, 0);
    if (!(r > rate * (1 + 1e-9))) break;
    rate = r; best = { path: next, edges };
    if (goal === "profit") break;
  }
  return best && planOf(best.path.map((i) => spots[i]), best.edges, w, ask, pace);
}

/** the circle of 2 to `size` places with the highest sum of `val`, over 0; the places in order */
function richest(n: number, size: number, val: Float64Array, from: number | undefined, to: number | undefined): number[] | undefined {
  const anchor = from ?? to, out: number[][] = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) if (val[a * n + b] > -Infinity) out[a].push(b);
    out[a].sort((x, y) => val[a * n + y] - val[a * n + x] || x - y);
  }
  let top = 1e-6, best: number[] | undefined;
  const home = Array.from({ length: size + 1 }, () => new Float64Array(n)), on = new Uint8Array(n), path: number[] = [];
  const walk = (s: number, here: number, sum: number) => {
    const left = size - path.length;
    if (path.length > 1) {
      const all = sum + val[here * n + s];
      if (all > top && (to === undefined || on[to])) { top = all; best = [...path]; }
    }
    if (!left) return;
    for (const b of out[here]) {
      if (on[b] || (anchor === undefined && b < s)) continue;
      const v = sum + val[here * n + b];
      if (v + home[left][b] <= top) continue;
      on[b] = 1; path.push(b);
      walk(s, b, v);
      on[b] = 0; path.pop();
    }
  };
  for (let s = anchor ?? 0; s <= (anchor ?? n - 1); s++) {
    // without a place asked for, a circle is looked for once: from its first place in the list
    const low = anchor === undefined ? s : 0;
    // home[k][i]: the best way from i to s in at most k flights, places passed twice allowed: never less than the true one
    for (let i = low; i < n; i++) home[1][i] = val[i * n + s];
    for (let k = 2; k <= size; k++) for (let i = low; i < n; i++) {
      let b = home[1][i];
      for (const j of out[i]) if (j >= low && j !== s) { const v = val[i * n + j] + home[k - 1][j]; if (v > b) b = v; }
      home[k][i] = b;
    }
    if (home[size][s] <= top) continue;
    on[s] = 1; path.push(s);
    walk(s, s, 0);
    on[s] = 0; path.pop();
  }
  return best;
}

function planOf(at: Spot[], edges: Edge[], w: World, ask: Ask, pace: Pace): Plan {
  let legs = edges.map((e, i): PlanLeg => {
    const a = at[i], b = at[(i + 1) % at.length], h = hopsOf(w, a.id, b.id);
    return { at: a, to: b, route: e.route, secs: e.secs, dist: e.route ? e.route.dist : w.dist(a.id, b.id), hops: h?.legs.filter((x) => x > 0).length ?? 0, jumps: h?.jumps ?? 0 };
  });
  // it can be entered at every place where a load is bought: the one asked for, the quickest to reach, else the best leg
  const leads = legs.map((l) => (l.route ? leadOf(w, ask, l.at.id) : undefined));
  let first = ask.from ? legs.findIndex((l) => l.at.id === ask.from) : -1;
  if (first < 0) first = leads.reduce((b, l, i) => (l && (b < 0 || l.secs < leads[b]!.secs) ? i : b), -1);
  if (first < 0) first = legs.reduce((b, l, i) => (l.route && (b < 0 || l.route.profit > legs[b].route!.profit) ? i : b), -1);
  legs = [...legs.slice(first), ...legs.slice(0, first)];
  const full = legs.flatMap((l) => (l.route ? [l.route] : [])), sum = (f: (r: Route) => number) => full.reduce((a, r) => a + f(r), 0);
  const profit = sum((r) => r.profit), secs = legs.reduce((a, l) => a + l.secs, 0);
  return {
    legs, profit, low: sum((r) => r.low), mean: sum((r) => r.mean), high: sum((r) => r.high),
    cost: Math.max(...full.map((r) => r.cost)), secs, hour: perHour(profit, secs)!,
    dist: legs.every((l) => l.dist !== undefined) ? legs.reduce((a, l) => a + l.dist!, 0) : undefined,
    hops: legs.reduce((a, l) => a + l.hops, 0), jumps: legs.reduce((a, l) => a + l.jumps, 0),
    thin: full.some((r) => r.thin), unsure: full.some((r) => r.unsure), ...danger(legs.map((l) => l.at)), lead: leads[first],
  };
}

/** a round with goods carried past stops, its fees and time worked out: every stop's boxes, the base time and fee once a stop */
function carryPlan(c: Circle, w: World, ask: Ask, pace: Pace): Plan | undefined {
  const k = c.path.length, h = pace.handling, at: Spot[] = [], groups = new Map<string, Circle["hauls"]>();
  for (const x of c.hauls) { at[x.from] = x.pair.at!; at[(x.from + x.legs) % k] = x.pair.to!; const g = `${x.from}:${x.legs}`; groups.set(g, [...(groups.get(g) ?? []), x]); }
  // a stop where nothing is bought or sold is no stop
  if (Array.from({ length: k }, (_, i) => at[i]).some((s) => !s)) return undefined;
  const legs: PlanLeg[] = [], aboard = new Array<number>(k).fill(0), bought = new Set<number>();
  for (let i = 0; i < k; i++) {
    const to = at[(i + 1) % k], hops = hopsOf(w, at[i].id, to.id);
    if (!hops) return undefined;
    legs.push({ at: at[i], to, secs: flight(hops, pace) + pace.stop, dist: w.dist(at[i].id, to.id), hops: hops.legs.filter((x) => x > 0).length, jumps: hops.jumps });
  }
  const box = (r: Route, side: 0 | 1) => (h ? partsOf(r).reduce((a, p) => a + handling(p.units, boxOf(p, pace.box), { load: 0, unload: 0, box: Object.fromEntries(Object.entries(h.box).map(([s, v]) => [s, side ? [0, v[1], 0] : [v[0], 0, 0]])) } as typeof h), 0) : 0);
  const sold = new Set<number>(), full: Route[] = [];
  for (const [, g] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const { from, legs: far } = g[0], r = withParts(g[0].pair, g.map((x) => partOf(x.pair, x.units, ask.basis)).sort((a, b) => b.profit - a.profit), ask);
    r.commodity = r.parts![0].commodity; r.thin = g.some((x) => x.pair.thin); r.unsure = g.some((x) => x.pair.unsure);
    if (h?.fee && bought.has(from)) { r.fee! -= h.fee; r.profit += h.fee; r.low += h.fee; r.mean += h.fee; r.high += h.fee; }
    if (h) { legs[from].secs += box(r, 0) + (bought.has(from) ? 0 : h.load); legs[from + far - 1].secs += box(r, 1) + (sold.has(from + far) ? 0 : h.unload); }
    bought.add(from); sold.add(from + far); full.push(r);
    for (let x = from; x < from + far; x++) { aboard[x] += r.cost; if (x > from) legs[x].through = (legs[x].through ?? 0) + r.units; }
    if (far === 1) legs[from].route = r; else (legs[from].carry ??= []).push(r);
  }
  const sum = (f: (r: Route) => number) => full.reduce((a, r) => a + f(r), 0), secs = legs.reduce((a, l) => a + l.secs, 0), profit = sum((r) => r.profit);
  return {
    legs, profit, low: sum((r) => r.low), mean: sum((r) => r.mean), high: sum((r) => r.high), cost: Math.max(...aboard), secs, hour: perHour(profit, secs)!,
    dist: legs.every((l) => l.dist !== undefined) ? legs.reduce((a, l) => a + l.dist!, 0) : undefined, hops: legs.reduce((a, l) => a + l.hops, 0), jumps: legs.reduce((a, l) => a + l.jumps, 0),
    thin: full.some((r) => r.thin), unsure: full.some((r) => r.unsure), ...danger(at), lead: leadOf(w, ask, at[0].id),
  };
}
/** carrying goods past a stop is more to keep track of: it must earn this much more than selling everything at the next one */
const WORTH_CARRYING = 1.01;
/** the best round with goods carried past stops where that pays, else the best with every load sold at the next stop */
export function bestRound(m: Market, w: World, ask: Ask, most = DEFAULT_CIRCLE, goal: "hour" | "profit" = "hour"): Plan | undefined {
  const near = bestPlan(m, w, ask, most, goal), pace = ask.pace;
  // one commodity a hold, or a least profit for every leg: nothing to carry along
  if (!pace || !ask.mix || ask.min || ask.minLow || most < 3) return near;
  let best = near, top = (near?.[goal] ?? 0) * WORTH_CARRYING;
  for (const c of carried(m, w, ask, most, goal, near ? [near.legs.map((l) => l.at.id)] : [])) {
    if (!c.hauls.some((x) => x.legs > 1)) continue;
    const p = carryPlan(c, w, ask, pace);
    if (p && p[goal] > top) { best = p; top = p[goal]; }
  }
  return best;
}

/** what one ship does best; `key` = what ships are ranked by, higher first. No plan = nothing pays */
export interface Berth { ship: Hauler; plan: Plan | undefined; key: number }
/** a ship's best by `sort`, with its own hold, drive, boxes and pads. Profit and per hour: the best circle of at
 *  most `most` places. Any other measure: the best single run, flown back empty. */
export function shipBest(m: Market, w: World, ask: Ask, ship: Hauler, sort: Sort, most = DEFAULT_CIRCLE): Berth {
  const none: Berth = { ship, plan: undefined, key: -Infinity };
  if (!(ship.scu > 0)) return none;
  const own: Ask = { ...ask, scu: ship.scu, need: ship.need, pace: ship.pace, sort };
  if (sort === "hour" || sort === "profit") { const plan = bestRound(m, w, own, most, sort); return plan ? { ship, plan, key: plan[sort] } : none; }
  const r = routes(m, w, own)[0];
  if (!r?.at || !r.to) return none;
  // the way back takes the rest of the round's time; without a known distance there is no time at all
  const back = r.fly !== undefined && ship.pace ? r.fly + ship.pace.stop : NaN, secs = r.secs ?? NaN, hops = r.hops ?? 0, jumps = r.jumps ?? 0;
  const legs: PlanLeg[] = [{ at: r.at, to: r.to, route: r, secs: secs - back, dist: r.dist, hops, jumps }, { at: r.to, to: r.at, secs: back, dist: r.dist, hops, jumps }];
  return { ship, key: keyOf(sort)(r), plan: {
    legs, profit: r.profit, low: r.low, mean: r.mean, high: r.high, cost: r.cost, secs, hour: perHour(r.profit, secs) ?? NaN,
    dist: r.dist === undefined ? undefined : 2 * r.dist, hops: 2 * hops, jumps: 2 * jumps, thin: !!r.thin, unsure: !!r.unsure, pvp: !!r.pvp, lawless: !!r.lawless, lead: r.lead,
  } };
}
/** best ship first, the ones that can run nothing last */
export const byBest = (a: Berth, b: Berth) => (a.key === b.key ? 0 : b.key > a.key ? 1 : -1) || a.ship.name.localeCompare(b.ship.name);
