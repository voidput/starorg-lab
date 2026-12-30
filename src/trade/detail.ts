// What the route view (trade.html) works out for one route: the boxes in the ship's grids, the load for the way back,
// other places that buy the load, and what other ships would earn between the same two places.
// Pure: tests/trade.test.ts.
import { BOX, SIZES, pack, type Counts, type Placed, type Ship as CargoShip, type Size } from "../cargo/model.ts";
import {
  LAWLESS, bestLegs, boxOf, demandOf, feeOf, loadSecs, partsOf, perHour, routes, scoreOf, sellAt, split, stockOf, unfit, buyAt,
  type Ask, type Basis, type Legs, type Market, type Need, type Pace, type Part, type Route, type Spot, type World,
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
/**
 * The route with other amounts bought (SCU by commodity, the rest as planned): what the player found in stock, or wants
 * to spend. Whole boxes only for a ship that takes one size, and never more than the hold, the first commodities first.
 * Stock, demand and money are not limits here: the player is at the terminal and knows better than the last report.
 */
export function resize(r: Route, amounts: Record<string, number>, ask: Ask): Route {
  const whole = Math.max(1, ask.need?.box ?? 0);
  let room = Math.max(ask.scu, r.units);
  const parts = partsOf(r).map((p): Part => {
    let units = Math.min(Math.max(0, Math.floor(amounts[p.commodity] ?? p.units)), room);
    units -= units % whole;
    room -= units;
    const at = (b: Basis) => units * (sellAt(p.sell, b) - buyAt(p.buy, b));
    return { ...p, units, cost: units * buyAt(p.buy, ask.basis), profit: at(ask.basis), low: at("low"), mean: at("mean"), high: at("high") };
  });
  const sum = (f: (p: Part) => number) => parts.reduce((a, p) => a + f(p), 0), units = sum((p) => p.units);
  // nothing bought is nothing loaded: no fee
  const fee = r.fee === undefined || !ask.pace ? undefined : units ? feeOf(parts, ask.pace) : 0, off = fee ?? 0;
  const out: Route = { ...r, parts, units, cap: "hold", cost: sum((p) => p.cost), profit: sum((p) => p.profit) - off, low: sum((p) => p.low) - off, mean: sum((p) => p.mean) - off, high: sum((p) => p.high) - off, fee };
  if (r.secs !== undefined && r.fly !== undefined && ask.pace) out.secs = 2 * r.fly + (units ? loadSecs(out, ask.pace) : 0) + 2 * ask.pace.stop;
  return out;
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
/** what each ship would earn per hour with the route's own commodities between its two places, with its own hold, drive and box size, best first */
export function compare(m: Market, w: World, ask: Ask, r: Route, ships: Hauler[]): Compared[] {
  if (!r.at || !r.to) return [];
  const out: Compared[] = [];
  // only the route's goods at its two places: the same run for every ship, and a short list makes a hundred ships quick
  const goods = new Set(partsOf(r).map((p) => p.buy.c));
  const ends = new Set([r.at.id, r.to.id]), here = { ...m, offers: m.offers.filter((o) => goods.has(o.c) && ends.has(w.spot(o.t)?.id ?? "")) };
  for (const s of ships) {
    if (!(s.scu > 0)) continue;
    const all = routes(here, w, { ...ask, scu: s.scu, need: s.need, pace: s.pace, from: r.at.id, to: r.to.id, sys: "", start: "", min: 0, minLow: 0, legMax: 0, sort: "profit" });
    const best = all.find((x) => x.commodity === r.commodity) ?? all[0];
    const hour = best && perHour(best.profit, best.secs);
    if (best && best.profit > 0 && hour !== undefined) out.push({ id: s.id, name: s.name, hold: s.scu, route: best, hour });
  }
  return out.sort((a, b) => b.hour - a.hour || b.route.profit - a.route.profit || a.name.localeCompare(b.name));
}

/** the routes shown above the list, each with what it is best at; one that is best at two things is shown once */
export interface Pick { route: Route; for: string[] }
export function picks(list: Route[]): Pick[] {
  const top = (key: (r: Route) => number) => list.reduce<Route | undefined>((a, r) => (key(r) > (a ? key(a) : -Infinity) ? r : a), undefined);
  const out: Pick[] = [];
  for (const [label, r] of [
    ["Best overall", top((x) => scoreOf(x.low, x.cost, x.secs === undefined ? undefined : x.secs + (x.lead?.secs ?? 0), x.trust))],
    ["Most per hour", top((x) => perHour(x.profit, x.secs) ?? -Infinity)],
    ["Surest", top((x) => (x.thin || x.unsure || x.jumps || x.lawless || x.pvp ? -Infinity : x.low))],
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
