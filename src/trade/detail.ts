// What the route view (trade.html) works out for one route: the boxes in the ship's grids, the load for the way back,
// other places that buy the load, and what other ships would earn between the same two places.
// Pure: tests/trade.test.ts.
import { BOX, SIZES, pack, type Counts, type Placed, type Ship as CargoShip, type Size } from "../cargo/model.ts";
import {
  LAWLESS, bestLegs, boxOf, demandOf, feeOf, limitsOf, loadSecs, MAX_PARTS, partsOf, perHour, routes, scoreOf, sellAt, singles, split, stockOf, unfit, buyAt,
  type Aboard, type Ask, type Basis, type Legs, type Market, type Need, type Offer, type Pace, type Part, type Route, type Spot, type World,
} from "./model.ts";

/** a box in the hold, with the commodity in it as its place in the route's parts */
export interface Stowed extends Placed { part: number }
export interface Stow {
  boxes: Stowed[];
  /** boxes of each part, by size */
  counts: Counts[];
  /** SCU that found no room in the grids in standard boxes */
  left: number;
}

const HALVES: Partial<Record<Size, Size[]>> = { 32: [16, 16], 24: [16, 8], 16: [8, 8], 8: [4, 4], 4: [2, 2], 2: [1, 1] };

/**
 * The route's load in the ship's grids. Every commodity goes in the largest boxes its terminals trade and the ship
 * takes; a size that finds no room is broken into smaller boxes until everything is in (a 32 SCU box needs eight
 * cells in a row, the same SCU in smaller boxes does not). `limit` = only the box sizes the grids' records list.
 */
export function stow(ship: CargoShip, parts: Part[], maxBox = 32, limit = false): Stow {
  const counts: Counts[] = parts.map((p) => {
    const c = SIZES.map(() => 0);
    for (const [size, n] of split(p.units, boxOf(p, maxBox))) c[SIZES.indexOf(size as Size)] = n;
    return c;
  });
  const total = () => SIZES.map((_, i) => counts.reduce((a, c) => a + c[i], 0));
  let packed = pack(ship, { counts: total(), limit });
  for (let si = SIZES.length - 1; si > 0; si--) {
    let short = packed.left[si];
    const into = HALVES[SIZES[si]];
    if (!short || !into || limit) continue;
    for (let k = counts.length - 1; k >= 0 && short > 0; k--) {
      const n = Math.min(short, counts[k][si]);
      counts[k][si] -= n;
      for (const s of into) counts[k][SIZES.indexOf(s)] += n;
      short -= n;
    }
    packed = pack(ship, { counts: total(), limit });
  }
  // the boxes of one size are alike: they are handed out to the commodities in the route's order, so each stands together
  const due = counts.map((c) => [...c]);
  const boxes = packed.boxes.map((b): Stowed => {
    const si = SIZES.indexOf(b.size), part = Math.max(0, due.findIndex((d) => d[si] > 0));
    if (due[part]) due[part][si]--;
    return { ...b, part };
  });
  return { boxes, counts, left: packed.left.reduce((a, n, i) => a + n * SIZES[i], 0) };
}
/** cells of a box, to tell a load's volume from its SCU in tests */
export const cellsOf = (b: Placed) => BOX[b.size][0] * BOX[b.size][1] * BOX[b.size][2];

/** the best load between every two places whatever the commodity asked for: what to carry on the way back */
export const backLegs = (m: Market, w: World, ask: Ask): Legs => bestLegs(m, w, { ...ask, commodity: "", from: "", to: "", start: "", min: 0, minLow: 0 });
export const wayBack = (legs: Legs, r: Route): Route | undefined => (r.at && r.to ? legs.get(r.to.id)?.get(r.at.id) : undefined);
/** aUEC paid for the load at a price of the month (the worst case buys at the highest) */
export const investAt = (r: Route, b: Basis) => partsOf(r).reduce((a, p) => a + p.units * buyAt(p.buy, b), 0);
/** profit as a share of the money invested in the load, 0.33 = 33 % */
export const marginOf = (profit: number, invested: number): number | undefined => (invested > 0 ? profit / invested : undefined);
export const partOf = (r: { commodity: string; buy: Offer; sell: Offer }, units: number, basis: Basis): Part => {
  const at = (b: Basis) => units * (sellAt(r.sell, b) - buyAt(r.buy, b));
  return { commodity: r.commodity, buy: r.buy, sell: r.sell, units, cost: units * buyAt(r.buy, basis), profit: at(basis), low: at("low"), mean: at("mean"), high: at("high") };
};
/** the route between the same two places with this load: money, fee and time worked out again. `lost` = aUEC of goods bought that stay unsold */
export function withParts(r: Route, parts: Part[], ask: Ask, lost = 0): Route {
  const sum = (f: (p: Part) => number) => parts.reduce((a, p) => a + f(p), 0), units = sum((p) => p.units);
  // nothing bought is nothing loaded: no fee
  const fee = !ask.pace ? undefined : units ? feeOf(parts, ask.pace) : r.fee === undefined ? undefined : 0, off = (fee ?? 0) + lost;
  const out: Route = { ...r, parts, units, cap: "hold", cost: sum((p) => p.cost) + lost, profit: sum((p) => p.profit) - off, low: sum((p) => p.low) - off, mean: sum((p) => p.mean) - off, high: sum((p) => p.high) - off, fee };
  if (r.fly !== undefined && ask.pace) out.secs = 2 * r.fly + (units ? loadSecs(out, ask.pace) : 0) + 2 * ask.pace.stop;
  return out;
}
/**
 * The route with other amounts bought (SCU by commodity, the rest as planned): what the player found in stock, or wants
 * to spend. Whole boxes only for a ship that takes one size, and never more than the hold, the first commodities first.
 * Stock, demand and money are not limits here: the player is at the terminal and knows better than the last report.
 * `more` = other goods between the two places, in the load when an amount is given for them; `lost` = aUEC paid for
 * goods aboard that this place does not take.
 */
export function resize(r: Route, amounts: Record<string, number>, ask: Ask, more: Route[] = [], lost = 0): Route {
  const whole = Math.max(1, ask.need?.box ?? 0), plan = partsOf(r), known = new Set(plan.map((p) => p.commodity));
  let room = Math.max(ask.scu, r.units);
  const extra = more.filter((x) => amounts[x.commodity] !== undefined && !known.has(x.commodity)).map((x) => ({ ...x, units: 0 }));
  return withParts(r, [...plan, ...extra].map((p) => {
    let units = Math.min(Math.max(0, Math.floor(amounts[p.commodity] ?? p.units)), room);
    units -= units % whole;
    room -= units;
    return partOf(p, units, ask.basis);
  }), ask, lost);
}

const perScu = (r: Route) => r.profit / r.units;
/** the best pair of terminals for each commodity, most profit per SCU first */
const bestOfEach = (list: Route[]): Route[] => {
  const by = new Map<string, Route>();
  for (const r of list) { const was = by.get(r.commodity); if (!was || perScu(r) > perScu(was)) by.set(r.commodity, r); }
  return [...by.values()].sort((a, b) => perScu(b) - perScu(a) || a.commodity.localeCompare(b.commodity));
};
/** every commodity that pays from here, to one place or to all */
export const goodsFrom = (m: Market, w: World, ask: Ask, r: Route, to = ""): Route[] => (r.at ? singles(m, w, { ...ask, from: r.at.id, to, sys: "" }) : []);
/** goods into the room and the money left, most profit per SCU first; whole boxes where the ship takes one size */
function fill(goods: Route[], room: number, money: number, ask: Ask, most: number): Part[] {
  const whole = Math.max(1, ask.need?.box ?? 0), out: Part[] = [];
  for (const g of goods) {
    if (room <= 0 || out.length >= most) break;
    let units = Math.min(g.units, room, Math.floor(money / buyAt(g.buy, ask.basis)));
    units -= units % whole;
    if (units <= 0) continue;
    out.push(partOf(g, units, ask.basis));
    room -= units; money -= units * buyAt(g.buy, ask.basis);
  }
  return out;
}
/** a load to take instead: `route` with everything aboard, `add` = what is bought now, `unsold` = SCU aboard the new place does not take */
export interface Instead { route: Route; add: Part[]; unsold: number; /** aUEC paid for the unsold */ lost: number }
/** a load to open a route with: SCU by commodity, and aUEC paid for goods aboard that it does not sell, and SCU taken by goods for other places */
export type { Aboard };
export const aboardOf = (r: Route, lost = 0): Aboard => ({ units: Object.fromEntries(partsOf(r).map((p) => [p.commodity, p.units])), lost });
/**
 * Plan B, for a terminal that had less than planned. `r` = the run with what was really bought. `here`: goods to fill
 * the room with for the same buyer. `elsewhere`: other places that pay more for what is aboard and what else can be
 * bought here, best profit first; goods a place does not take count as lost. A commodity of the plan is not offered
 * again: the player has just seen how much of it there is.
 */
export function planB(m: Market, w: World, ask: Ask, r: Route, top = 3): { room: number; here: Instead | undefined; elsewhere: Instead[] } {
  const aboard = partsOf(r), held = aboard.filter((p) => p.units > 0), taken = new Set(aboard.map((p) => p.commodity));
  const room = Math.max(0, ask.scu - r.units), money = ask.budget > 0 ? Math.max(0, ask.budget - held.reduce((a, p) => a + p.cost, 0)) : Infinity;
  const by = new Map<string, Route[]>();
  for (const x of goodsFrom(m, w, ask, r)) { const l = by.get(x.to!.id); if (l) l.push(x); else by.set(x.to!.id, [x]); }
  const make = (goods: Route[]): Instead | undefined => {
    const each = bestOfEach(goods), kept: Part[] = [];
    let unsold = 0, lost = 0;
    for (const p of held) {
      const g = each.find((x) => x.commodity === p.commodity), units = g ? Math.min(p.units, limitsOf(g.buy, g.sell, ask).demand) : 0;
      if (g && units > 0) kept.push(partOf({ ...g, buy: p.buy }, units, ask.basis));
      unsold += p.units - units; lost += (p.units - units) * buyAt(p.buy, ask.basis);
    }
    const add = fill(each.filter((x) => !taken.has(x.commodity)), room, money, ask, Math.max(0, MAX_PARTS - held.length));
    if (!kept.length && !add.length) return undefined;
    return { route: withParts(goods[0], [...kept, ...add], ask, lost), add, unsold, lost };
  };
  const same = by.get(r.to?.id ?? "") ?? [], add = fill(bestOfEach(same).filter((x) => !taken.has(x.commodity)), room, money, ask, Math.max(0, MAX_PARTS - held.length));
  const here = add.length ? { route: withParts(r, [...aboard, ...add], ask), add, unsold: 0, lost: 0 } : undefined;
  const now = Math.max(r.units ? r.profit : 0, here?.route.profit ?? 0);
  by.delete(r.to?.id ?? "");
  const elsewhere = [...by.values()].map(make).filter((x): x is Instead => !!x && x.route.profit > now)
    .sort((a, b) => b.route.profit - a.route.profit || a.route.to!.name.localeCompare(b.route.to!.name)).slice(0, top);
  return { room, here: here && here.route.profit > (r.units ? r.profit : 0) ? here : undefined, elsewhere };
}
/** the same run with the stock a visit finds more often than not, when that is a better load than the safe one */
export function likelyLoad(m: Market, w: World, ask: Ask, r: Route): Route | undefined {
  if (!r.at || !r.to || ask.basis !== "low") return undefined;
  const all = routes(m, w, { ...ask, likely: true, commodity: "", from: r.at.id, to: r.to.id, sys: "", start: "", min: 0, minLow: 0, legMax: 0, sort: "profit" });
  return all[0] && all[0].profit > r.profit + 1 ? all[0] : undefined;
}
/** out and back, both ways loaded: the profit of both, and one flight each way instead of an empty one */
export function there(r: Route, back: Route, p: Pace | undefined): { profit: number; secs: number | undefined; hour: number | undefined } {
  const profit = r.profit + back.profit;
  const secs = p && r.fly !== undefined && back.fly !== undefined ? r.fly + back.fly + loadSecs(r, p) + loadSecs(back, p) + 2 * p.stop : undefined;
  return { profit, secs, hour: perHour(profit, secs) };
}

/** a place that buys the route's load instead of the planned one */
export interface Other { spot: Spot; got: number; units: number; goods: number; profit: number; unsure: boolean; dist: number | undefined }
/** other buyers of the load, best first: every place that takes some of it, each commodity cut to the demand reported there */
export function others(m: Market, w: World, ask: Ask, r: Route, top = 4): Other[] {
  const parts = partsOf(r), at = new Map<string, { spot: Spot; best: (number[] | undefined)[] }>();
  const avoid = new Set(ask.avoid ?? []);
  for (const o of m.offers) {
    if (!o.sell[0]) continue;
    const k = parts.findIndex((p) => p.buy.c === o.c);
    if (k < 0) continue;
    const spot = w.spot(o.t);
    if (!spot || spot.id === r.to?.id || spot.id === r.at?.id || avoid.has(spot.id) || (ask.stay && spot.sys !== r.to?.sys) || (ask.hubs && !spot.hub) || (ask.need && unfit(ask.need, spot, o))) continue;
    if (ask.legal && m.illegal?.[m.commodities[o.c].toLowerCase()] && !LAWLESS.has(spot.sys)) continue;
    const units = Math.min(parts[k].units, demandOf(o) || Infinity), got = units * sellAt(o, ask.basis);
    let g = at.get(spot.id);
    if (!g) at.set(spot.id, (g = { spot, best: parts.map(() => undefined) }));
    if (!g.best[k] || got > g.best[k]![0]) g.best[k] = [got, units, demandOf(o) ? 0 : 1];
  }
  const out = [...at.values()].map(({ spot, best }): Other => {
    const some = best.filter((b) => b !== undefined), got = some.reduce((a, b) => a + b[0], 0);
    return { spot, got, units: some.reduce((a, b) => a + b[1], 0), goods: some.length, profit: got - r.cost - (r.fee ?? 0), unsure: some.some((b) => b[2] === 1), dist: r.to ? w.dist(r.to.id, spot.id) : undefined };
  });
  return out.sort((a, b) => b.got - a.got || a.spot.name.localeCompare(b.spot.name)).slice(0, top);
}

/** a ship to compare: its hold, what it asks of a place, and how fast it goes */
export interface Hauler { id: string; name: string; scu: number; need?: Need; pace?: Pace }
export interface Compared { id: string; name: string; hold: number; route: Route; hour: number }
/** the same run in a list worked out anew: the same two terminals if they are still in it, else the same commodity, else the best */
export const sameRun = (list: Route[], r: Route): Route | undefined => {
  const goods = list.filter((x) => x.commodity === r.commodity);
  return goods.find((x) => x.buy.t === r.buy.t && x.sell.t === r.sell.t) ?? goods[0] ?? list[0];
};
/** what each ship would earn per hour on the run between the route's two places, with its own hold, drive and box size, best first: the figures are those the route opens with in that ship */
export function compare(m: Market, w: World, ask: Ask, r: Route, ships: Hauler[]): Compared[] {
  if (!r.at || !r.to) return [];
  const out: Compared[] = [];
  // only what is traded at the two places: a short list makes a hundred ships quick
  const ends = new Set([r.at.id, r.to.id]), here = { ...m, offers: m.offers.filter((o) => ends.has(w.spot(o.t)?.id ?? "")) };
  for (const s of ships) {
    if (!(s.scu > 0)) continue;
    const all = routes(here, w, { ...ask, scu: s.scu, need: s.need, pace: s.pace, commodity: "", from: r.at.id, to: r.to.id, sys: "", start: "", min: 0, minLow: 0, legMax: 0 });
    const best = sameRun(all, r);
    const hour = best && perHour(best.profit, best.secs);
    if (best && best.profit > 0 && hour !== undefined) out.push({ id: s.id, name: s.name, hold: s.scu, route: best, hour });
  }
  return out.sort((a, b) => b.hour - a.hour || b.route.profit - a.route.profit || a.name.localeCompare(b.name));
}

/** nothing against it but its prices: no jump, no lawless end, demand known, prices reported lately */
export const isSure = (x: Route): boolean => !x.thin && !x.unsure && !x.jumps && !x.lawless && !x.pvp && x.low > 0;
/** the safe runs first, each kind in the order it had: for a player who has not said what they fly */
export const sureFirst = (list: Route[]): Route[] => {
  const marks = (x: Route) => (x.pvp ? 9 : 0) + (x.lawless ? 3 : 0) + (x.jumps ? 2 : 0) + (x.unsure ? 1 : 0) + (x.thin ? 1 : 0) + (x.low <= 0 ? 9 : 0);
  return list.map((r, i) => ({ r, i, m: marks(r) })).sort((a, b) => a.m - b.m || a.i - b.i).map((x) => x.r);
};
/** one row a pair of places: its best load, and the others that fly the same way */
export interface Fold { route: Route; more: Route[] }
export function foldPairs(list: Route[]): Fold[] {
  const by = new Map<string, Fold>(), out: Fold[] = [];
  for (const r of list) {
    const key = r.at && r.to ? `${r.at.id}>${r.to.id}` : `${r.buy.t}>${r.sell.t}`, was = by.get(key);
    if (was) was.more.push(r); else { const f = { route: r, more: [] }; by.set(key, f); out.push(f); }
  }
  return out;
}

/** the routes shown above the list, each with what it is best at; one that is best at two things is shown once */
export interface Pick { route: Route; for: string[] }
export function picks(list: Route[]): Pick[] {
  const top = (key: (r: Route) => number) => list.reduce<Route | undefined>((a, r) => (key(r) > (a ? key(a) : -Infinity) ? r : a), undefined);
  const out: Pick[] = [];
  for (const [label, r] of [
    ["Best overall", top((x) => scoreOf(x.low, x.cost, x.secs === undefined ? undefined : x.secs + (x.lead?.secs ?? 0), x.trust))],
    ["Most per hour", top((x) => perHour(x.profit, x.secs) ?? -Infinity)],
    ["Surest", top((x) => (isSure(x) ? x.low : -Infinity))],
  ] as const) {
    if (!r) continue;
    const was = out.find((p) => p.route === r);
    if (was) was.for.push(label); else out.push({ route: r, for: [label] });
  }
  return out;
}

/** how much of the reported stock and demand a commodity's load takes, 0 to 1 and over; undefined = not reported */
export const shareOf = (units: number, reported: number) => (reported > 0 ? units / reported : undefined);
export const stockShare = (p: Part) => shareOf(p.units, stockOf(p.buy));
export const demandShare = (p: Part) => shareOf(p.units, demandOf(p.sell));
