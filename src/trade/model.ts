// Trade routes (trade.html): which commodity to buy where and sell where with the hold and the money you have.
// Prices are player reports from UEX (public/trade.json, scripts/build_trade.py), not game files: each price is the
// last report and the lowest / mean / highest of the last month, because a terminal's price moves with its stock.
// Pure: tests/trade.test.ts. Where a terminal is and how far two places are apart come from the caller (the map).

import { travelTime } from "../snares/lib/kinematics.ts";

/** [last report, lowest, mean, highest] in aUEC per SCU; all 0 = not traded */
export type Spread = [number, number, number, number];
export interface Offer {
  /** index in Market.commodities */
  c: number;
  /** UEX terminal id */
  t: number;
  term: string;
  /** largest box (SCU) the terminal trades it in; 0 = not reported */
  box: number;
  /** YYYY-MM-DD of the last report, "" when unknown */
  day: string;
  /** what a player pays there */
  buy: Spread;
  stock: number; stockMean: number;
  /** least SCU on offer in the month, never above `stock`; 0 = not known */
  stockLow: number;
  /** what a player gets there */
  sell: Spread;
  demand: number; demandMean: number;
}
export interface Market {
  source: string; url: string;
  /** ISO time of the baked snapshot */
  fetched: string;
  /** "month": lowest / mean / highest are of the last month; "last": only the last report and a mean were known */
  range: "month" | "last";
  commodities: string[];
  /** contraband: commodity name in lower case -> the jurisdictions whose law lists it (game-law.json) */
  illegal?: Record<string, string[]>;
  offers: Offer[];
  /** ISO time of a list asked from UEX in this browser, when one is in */
  live?: string;
}

export const MAX_SCU = 100_000, MAX_BUDGET = 1_000_000_000_000, MAX_ROUTES = 150;
export const DEFAULT_SCU = 696;
/** a price or an amount above this is a typo in a report (the baker's limit) */
const TOP = 10_000_000;
const LAST = 0, LO = 1, MEAN = 2, HI = 3;

const int = (v: unknown, top = TOP): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n <= top ? n : 0;
};
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const dayOk = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "");

/** [last, lowest, mean, highest] kept in order, 0s when nothing is traded */
export function spread(last: number, lo: number, mean: number, hi: number): Spread {
  const seen = [last, lo, mean, hi].filter((v) => v > 0);
  if (!seen.length) return [0, 0, 0, 0];
  const a = Math.min(...seen), b = Math.max(...seen);
  const m = mean || last || a;
  return [last || m, a, Math.min(Math.max(m, a), b), b];
}

/** public/trade.json -> a market; throws when it is not one */
export function parseMarket(raw: unknown): Market {
  const j = raw as { source?: unknown; url?: unknown; fetched?: unknown; range?: unknown; commodities?: unknown; terminals?: unknown; rows?: unknown } | null;
  if (!j || !Array.isArray(j.commodities) || !Array.isArray(j.terminals) || !Array.isArray(j.rows)) throw new Error("trade.json: not trade data");
  const commodities = j.commodities.map((c) => str(c));
  const terms = j.terminals.map((t) => (Array.isArray(t) ? { id: int(t[0]), n: str(t[1]) } : { id: 0, n: "" }));
  const offers: Offer[] = [];
  for (const r of j.rows) {
    if (!Array.isArray(r)) continue;
    const c = Number(r[0]), t = terms[Number(r[1])];
    if (!Number.isInteger(c) || !commodities[c] || !t?.id) continue;
    const buy = spread(int(r[4]), int(r[5]), int(r[6]), int(r[7])), sell = spread(int(r[10]), int(r[11]), int(r[12]), int(r[13]));
    if (!buy[LAST] && !sell[LAST]) continue;
    offers.push({ c, t: t.id, term: t.n, box: int(r[2], 32), day: dayOk(str(r[3])), buy, stock: int(r[8]), stockMean: int(r[9]), sell, demand: int(r[14]), demandMean: int(r[15]), stockLow: Math.min(int(r[16]), int(r[8])) });
  }
  if (!offers.length) throw new Error("trade.json: no prices");
  const law = (j as { illegal?: unknown }).illegal, illegal: Record<string, string[]> = {};
  if (law && typeof law === "object") for (const [k, v] of Object.entries(law)) illegal[k.toLowerCase()] = Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : [];
  return { source: str(j.source), url: str(j.url), fetched: str(j.fetched), range: j.range === "month" ? "month" : "last", commodities, illegal, offers };
}

const largest = (sizes: unknown): number => {
  let best = 0;
  for (const p of String(sizes ?? "").split(",")) { const n = Number(p.trim()); if (Number.isInteger(n) && n > best && n <= 32) best = n; }
  return best;
};
const dayOf = (ts: unknown): string => {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

/**
 * A market from UEX's `commodities_prices_all` answer (its `data` list), asked in the browser. That list has the last
 * report and a mean only, so the lowest and highest of `base` (the baked month) are kept and widened by the new
 * report. A commodity or terminal `base` does not know is added. Throws when the list is not a price list.
 */
export function fromUex(list: unknown, base: Market, now: string): Market {
  if (!Array.isArray(list)) throw new Error("UEX: not a price list");
  const commodities = [...base.commodities];
  const cIx = new Map(commodities.map((n, i) => [n.toLowerCase(), i]));
  const old = new Map(base.offers.map((o) => [`${o.c}:${o.t}`, o]));
  const offers: Offer[] = [];
  for (const r of list as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") continue;
    const name = str(r.commodity_name), t = int(r.id_terminal), term = str(r.terminal_name);
    if (!name || !t || !term) continue;
    const pb = int(r.price_buy), ps = int(r.price_sell);
    if (!pb && !ps) continue;
    let c = cIx.get(name.toLowerCase());
    if (c === undefined) { c = commodities.length; commodities.push(name); cIx.set(name.toLowerCase(), c); }
    const was = old.get(`${c}:${t}`);
    const buy = pb ? spread(pb, was?.buy[LO] ?? 0, int(r.price_buy_avg) || was?.buy[MEAN] || 0, was?.buy[HI] ?? 0) : spread(0, 0, 0, 0);
    const sell = ps ? spread(ps, was?.sell[LO] ?? 0, int(r.price_sell_avg) || was?.sell[MEAN] || 0, was?.sell[HI] ?? 0) : spread(0, 0, 0, 0);
    offers.push({
      c, t, term, box: largest(r.container_sizes) || was?.box || 0, day: dayOf(r.date_modified ?? r.date_added) || was?.day || "",
      buy, stock: pb ? int(r.scu_buy) : 0, stockMean: pb ? int(r.scu_buy_avg) || was?.stockMean || 0 : 0,
      sell, demand: ps ? int(r.scu_sell) : 0, demandMean: ps ? int(r.scu_sell_avg) || was?.demandMean || 0 : 0,
      stockLow: pb ? Math.min(was?.stockLow || Infinity, int(r.scu_buy)) : 0,
    });
  }
  if (offers.length < 100) throw new Error("UEX: the list is too short to be the full price list");
  return { ...base, commodities, offers, live: now };
}

/** which price of the month a route is worked out with */
export type Basis = "low" | "mean" | "high" | "last";
export const BASES: Basis[] = ["low", "mean", "high", "last"];
export const BASIS_LABEL: Record<Basis, string> = { low: "Worst", mean: "Mean", high: "Best", last: "Last report" };
/** aUEC per SCU paid: the worst case pays the month's highest */
export const buyAt = (o: Offer, b: Basis) => o.buy[b === "low" ? HI : b === "high" ? LO : b === "mean" ? MEAN : LAST];
/** aUEC per SCU got: the worst case gets the month's lowest */
export const sellAt = (o: Offer, b: Basis) => o.sell[b === "low" ? LO : b === "high" ? HI : b === "mean" ? MEAN : LAST];

/** where a terminal is: a map place (id, name, system), or nothing when the map does not know it */
export interface Spot {
  id: string; name: string; sys: string;
  /** the star map lists a loading dock there (where a Hull C is loaded) */
  dock?: boolean;
  /** rank of the largest hangar or pad the star map lists there (PAD_RANKS); undefined = none listed */
  pad?: number;
  /** the star map lists a hangar or a loading dock there: a station, gateway or city, not an outpost with open pads */
  hub?: boolean;
}
/** landing pad sizes, small to large, as the game names them; a place lists S, M, L or XL */
export const PAD_RANKS = ["Tiny", "XSmall", "Small", "Medium", "Large", "XLarge"] as const;
/** what the ship asks of both ends of a route */
export interface Need {
  /** loaded at a loading dock only (the Hull C) */
  dock: boolean;
  /** rank of the smallest pad that holds the ship; Infinity = none does; 0 = any */
  pad: number;
  /** the one box size its grids take (the Hull C: 32), 0 = any */
  box: number;
}
/** why a place or a terminal's boxes do not suit the ship, "" when they do. A place with no pad listed is let through. */
export function unfit(need: Need, spot: Spot | undefined, o: Offer): "" | "place" | "dock" | "pad" | "box" {
  if (!spot) return "place";
  if (need.dock && !spot.dock) return "dock";
  if (!need.dock && spot.pad !== undefined && spot.pad < need.pad) return "pad";
  if (need.box && o.box && o.box < need.box) return "box";
  return "";
}
/** a flight between two places as quantum hops: metres of each hop, and the jump points passed */
export interface Hops { legs: number[]; jumps: number }
export interface World {
  spot: (terminal: number) => Spot | undefined;
  /** metres between two place ids, undefined when unknown */
  dist: (a: string, b: string) => number | undefined;
  /** the same flight as hops; a world without it flies every known distance as one hop */
  hops?: (a: string, b: string) => Hops | undefined;
}
/** a quantum drive: m/s, m/s2 for both stages, seconds to spool up and to cool down */
export interface Drive { speed: number; a1: number; a2: number; spool: number; cool: number }
/** `[speed, stage one, stage two, spool, cooldown]` of cargo.json as a drive, undefined when it is not one */
export function driveOf(v: unknown): Drive | undefined {
  if (!Array.isArray(v) || v.length < 5 || !v.slice(0, 5).every((n) => typeof n === "number" && Number.isFinite(n) && n > 0)) return undefined;
  return { speed: v[0], a1: v[1], a2: v[2], spool: v[3], cool: v[4] };
}
/** seconds auto-loading takes: a base, and per box size `[load, unload, …]` (cargo.json `loading`) */
export interface Handling { load: number; unload: number; /** aUEC: the base fee; per box it is the third value of `box` */ fee?: number; box: Record<string, number[]> }
/** how fast a round goes: the drive, and what the game files do not give, as seconds */
export interface Pace {
  drive: Drive;
  /** through a jump point: opening, pull-in and the tunnel */
  tunnel: number;
  /** percent taken off the score per jump to another system: a chosen setting, not game data */
  jumpRisk?: number;
  /** today as YYYY-MM-DD, to tell an old report */
  today?: string;
  /** at each place: landing or docking, the terminal, take-off, leaving the atmosphere */
  stop: number;
  handling?: Handling;
  /** the largest box the ship's grids take, 0 or absent = any */
  box?: number;
}
// the jump: about four minutes, as players time it; the stop is this page's own estimate
export const DEFAULT_TUNNEL = 240, DEFAULT_STOP = 300, MAX_SECS = 3600;
export const MAX_BUFFER = 90, MAX_LEG_MIN = 120, MAX_AVOID = 12, MAX_SKIP = 30;
/** seconds in quantum for one flight: per hop spool-up and travel, a cooldown between hops, the tunnel per jump */
export function flight(h: Hops, p: Pace): number {
  const legs = h.legs.filter((m) => m > 0), d = { speed: p.drive.speed, accel1: p.drive.a1, accel2: p.drive.a2 } as Parameters<typeof travelTime>[1];
  return legs.reduce((a, m) => a + p.drive.spool + travelTime(m, d), 0) + Math.max(0, legs.length - 1) * p.drive.cool + h.jumps * p.tunnel;
}
const BOXES = [32, 24, 16, 8, 4, 2, 1];
/** `units` SCU as boxes, the largest first, none over `max`: [size, how many] */
export function split(units: number, max: number): [number, number][] {
  const out: [number, number][] = [];
  let left = Math.max(0, Math.floor(units));
  for (const size of BOXES) {
    if (size > (max || 32) || left < size) continue;
    out.push([size, Math.floor(left / size)]);
    left %= size;
  }
  return out;
}
/** seconds to auto-load and to unload `units` SCU in boxes of at most `box`; 0 without rules */
export function handling(units: number, box: number, h: Handling | undefined): number {
  if (!h || units <= 0) return 0;
  return split(units, box).reduce((a, [size, n]) => a + n * ((h.box[String(size)]?.[0] ?? 0) + (h.box[String(size)]?.[1] ?? 0)), h.load + h.unload);
}
/** the largest box a load goes in: what both terminals trade it in, and what the ship's grids take (`ship`) */
export const boxOf = (r: Pick<Route, "buy" | "sell">, ship = 0) => Math.min(r.buy.box || 32, r.sell.box || 32, ship || 32);
/** what a route carries, one entry a commodity, before the auto-loading fee */
export const partsOf = (r: Route): Part[] => r.parts ?? [{ commodity: r.commodity, buy: r.buy, sell: r.sell, units: r.units, cost: r.cost, profit: r.profit + (r.fee ?? 0), low: r.low + (r.fee ?? 0), mean: r.mean + (r.fee ?? 0), high: r.high + (r.fee ?? 0) }];
/** how sure a route's profit is */
export type Risk = "low" | "medium" | "high";
export const RISK_LABEL: Record<Risk, string> = { low: "Low", medium: "Medium", high: "High" };
/** the score is cut to this when the prices are thin: one price all month at both ends, or an old report */
export const THIN_TRUST = 0.8;
/** and to this when a buyer of the load has no demand reported and too few others have to tell how much is usual (`takenShare`) */
export const UNSURE_TRUST = 0.8;
/** buyers with a demand reported that it takes to say what is usual */
const ENOUGH_BUYERS = 30;
const demands = new WeakMap<Market, { at: number[]; sum: number[] }>();
/**
 * How much of a load of this size a buyer is expected to take, 0 to 1, when it has no demand reported: what the buyers
 * that have one would take of it. A small load nearly always sells; on 2026-12-30 a load of 64 SCU was taken for 88 %,
 * one of 1,440 SCU for 47 %.
 */
export function takenShare(m: Market, units: number): number {
  let d = demands.get(m);
  if (!d) {
    const at = m.offers.filter((o) => o.sell[LAST] && o.demand).map((o) => o.demand).sort((a, b) => a - b), sum = [0];
    for (const x of at) sum.push(sum[sum.length - 1] + x);
    demands.set(m, (d = { at, sum }));
  }
  const n = d.at.length;
  if (n < ENOUGH_BUYERS || !(units > 0)) return UNSURE_TRUST;
  let lo = 0, hi = n;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (d.at[mid] < units) lo = mid + 1; else hi = mid; }
  return (d.sum[lo] + (n - lo) * units) / n / units;
}
/** places players report as heavy PvP, by map id. Not in the game files or in UEX: kept by hand, only from reports */
export const PVP_PLACES: ReadonlySet<string> = new Set([
  "Pyro4_Outpost_col_m_scrp_indy_001", // Chawla's Beach
  "Pyro5a_Outpost_col_m_trdpst_otlw_001", // Ashland
]);
/** the score is cut to this when a run buys or sells at one of them, and to this when an end is in a system without law */
export const PVP_TRUST = 0.5, LAWLESS_TRUST = 0.8;
/** the places routes keep away from: the ones avoided by hand, and the PvP spots unless they are shown or asked for by name */
export const avoided = (s: Pick<TradeState, "avoid" | "calm" | "from" | "to">): string[] =>
  (s.calm ? [...new Set([...s.avoid, ...[...PVP_PLACES].filter((id) => id !== s.from && id !== s.to)])] : s.avoid);
export const DEFAULT_JUMP_RISK = 40, MAX_JUMP_RISK = 95;
/** the score is cut to this for every quantum hop beyond the first of a flight */
export const HOP_TRUST = 0.9;
/** how little time counts: the score is divided by the round's hours to this power */
export const TIME_POWER = 0.1;
/**
 * Best overall, in the order of what counts: profit, then jumps, then distance and stops. The profit at the month's
 * worst prices, times that profit per aUEC invested, times `trust` (cut per jump to another system, a little per extra
 * quantum hop, and for thin prices), over the round's hours to the power TIME_POWER, so distance and stop time are
 * little more than a tie-break. A round trip passes its number of legs: its whole profit times its return, a leg, so
 * one more good leg lifts it and a weak one does not. A route that loses at the worst prices ranks below every one
 * that does not; a route with no known round time ranks last.
 */
export function scoreOf(worst: number, cost: number, secs: number | undefined, trust = 1, legs = 1): number {
  if (secs === undefined || !(secs > 0)) return -Infinity;
  if (worst <= 0) return -1e30 + worst;
  return (worst * (worst / Math.max(cost, 1)) / Math.max(legs, 1) / Math.pow(secs / 3600, TIME_POWER)) * trust;
}
/** low: the worst prices still pay at least three quarters of the mean; high: under 40 %, or a loss. A jump to
 *  another system, one price all month, an old report, a buyer with no demand reported, or a system without law:
 *  never low. A place known for PvP: always high. */
export function riskOf(x: { low: number; mean: number; jumps?: number; thin?: boolean; unsure?: boolean; pvp?: boolean; lawless?: boolean }): Risk {
  if (x.low <= 0 || x.mean <= 0 || x.pvp) return "high";
  const share = x.low / x.mean, by: Risk = share >= 0.75 ? "low" : share >= 0.4 ? "medium" : "high";
  return by === "low" && (x.jumps || x.thin || x.unsure || x.lawless) ? "medium" : by;
}
export const perHour = (profit: number, secs: number | undefined) => (secs === undefined || !(secs > 0) ? undefined : (profit / secs) * 3600);
export type Sort = "score" | "hour" | "profit" | "gm" | "margin";
export const SORTS: Sort[] = ["score", "hour", "profit", "gm", "margin"];
export interface Ask {
  /** hold in SCU */
  scu: number;
  /** aUEC to spend, 0 = no limit */
  budget: number;
  basis: Basis;
  sort: Sort;
  /** commodity name, "" = any */
  commodity: string;
  /** place ids, "" = any */
  from: string; to: string;
  /** both ends in this system, "" = any */
  sys: string;
  /** both ends in the same system, whichever it is: no jump, loaded or empty */
  stay?: boolean;
  /** leave out places and boxes the ship cannot use; nothing asked when absent */
  need?: Need;
  /** how fast the ship goes round; without it no time is worked out */
  pace?: Pace;
  /** leave out routes that pay less than this at the chosen price, 0 = none */
  min?: number;
  /** leave out routes, and legs of a round trip, that pay less than this at the month's worst prices; 0 = none */
  minLow?: number;
  /** fill what one commodity leaves of the hold with others between the same two places */
  mix?: boolean;
  /** place ids no route buys or sells at */
  avoid?: readonly string[];
  /** only places with a hangar or a loading dock (Spot.hub) */
  hubs?: boolean;
  /** the stock to count on: at the worst price the month's lowest, unless `likely` */
  likely?: boolean;
  /** percent of the reported stock and demand not counted on: someone else got there first */
  buffer?: number;
  /** the longest quantum flight of a leg in minutes, 0 = any; a leg with no known time is left out */
  legMax?: number;
  /** round trips: no commodity twice */
  diff?: boolean;
  /** commodity names left out */
  skip?: readonly string[];
  /** leave contraband out (Market.illegal) unless the run stays in a LAWLESS system; a commodity asked for by name is shown all the same */
  legal?: boolean;
  /** only buyers with a demand reported */
  known?: boolean;
  /** where the ship is now (a map place id, not a filter): the one flight from there to the first buy place is worked out */
  start?: string;
}
/** the one flight from where the ship is to the first buy place */
export interface Lead { dist: number | undefined; secs: number; hops: number; jumps: number }
export function leadOf(w: World, ask: Ask, to: string): Lead | undefined {
  if (!ask.start || !ask.pace) return undefined;
  const dist = w.dist(ask.start, to), h = w.hops ? w.hops(ask.start, to) : dist !== undefined ? { legs: [dist], jumps: 0 } : undefined;
  return h ? { dist, secs: flight(h, ask.pace), hops: h.legs.filter((x) => x > 0).length, jumps: h.jumps } : undefined;
}
/** systems whose places fall under jurisdictions that list no contraband (game-law.json: Rough & Ready, Headhunters,
 *  Citizens For Prosperity, XenoThreat, Ungoverned); a run that stays inside one breaks no law */
export const LAWLESS: ReadonlySet<string> = new Set(["Pyro"]);
export type Cap = "hold" | "stock" | "demand" | "budget";
export interface Route {
  commodity: string;
  buy: Offer; sell: Offer;
  at: Spot | undefined; to: Spot | undefined;
  /** SCU carried, and what held it down */
  units: number; cap: Cap;
  /** aUEC paid for the load at the chosen price */
  cost: number;
  /** profit of the load at the chosen price, and at the month's worst / mean / best pair of prices */
  profit: number; low: number; mean: number; high: number;
  /** metres, undefined when the map cannot say */
  dist: number | undefined;
  /** quantum hops and jump points one way; seconds of that flight. undefined when the map cannot say or no pace was asked */
  hops?: number; jumps?: number; fly?: number;
  /** seconds for the round: load, fly out, unload, fly back empty, a stop at each end */
  secs?: number;
  /** one price all month at both ends (one report, or a steady price: the data cannot tell), or a report older than STALE_DAYS */
  thin?: boolean;
  /** a buyer of the load has no demand reported: it may not take all of it */
  unsure?: boolean;
  /** what the score is cut to for that doubt, already in `trust`; 1 or undefined = none */
  taken?: number;
  /** an end is a known PvP spot; an end is in a system without law */
  pvp?: boolean; lawless?: boolean;
  /** aUEC the auto-loading of this load costs, already taken off every profit here */
  fee?: number;
  /** what the score is multiplied by: the jump cut per jump and HOP_TRUST per extra quantum hop (the way to the start included), THIN_TRUST when thin and `takenShare` of the SCU in doubt when unsure */
  trust?: number;
  /** with a place to start from: the flight to the buy place; undefined when the map cannot say */
  lead?: Lead;
  /** a mixed load: every commodity carried, the first being this route's own; the route's SCU, cost and profits are their sums */
  parts?: Part[];
}
/** one commodity of a mixed load */
export interface Part { commodity: string; buy: Offer; sell: Offer; units: number; cost: number; profit: number; low: number; mean: number; high: number }
export const MAX_PARTS = 6;

/**
 * Mixed loads. Every route whose commodity does not fill the hold (its stock or the buyer's demand is short) is
 * filled up with the other commodities between the same two places, best-paying first (profit per SCU at the chosen
 * price), however little they pay as long as they pay, each cut to its own stock and demand and to the money left,
 * at most MAX_PARTS in all. A short route that went whole into another one's mixed load is not listed again.
 */
/** mixed loads where asked, then the least profits: of a whole load, so a small commodity can still top one up.
 *  A route asked for by commodity, start and destination is shown whatever it pays. */
function blend(list: Route[], ask: Ask, m: Market): Route[] {
  const out = charge(ask.mix && !ask.commodity ? mixed(list, ask, m) : list, ask);
  if ((!ask.min && !ask.minLow) || (ask.commodity && ask.from && ask.to)) return out;
  return out.filter((r) => r.profit >= (ask.min ?? 0) && r.low >= (ask.minLow ?? 0));
}
/** aUEC the auto-loading of a load costs: the base once, and every box; undefined = the fee is not known */
export function feeOf(parts: Pick<Part, "units" | "buy" | "sell">[], p: Pace): number | undefined {
  const h = p.handling;
  if (!h || h.fee === undefined) return undefined;
  return parts.reduce((a, x) => a + split(x.units, boxOf(x, p.box)).reduce((b, [size, n]) => b + n * (h.box[String(size)]?.[2] ?? 0), 0), h.fee);
}
/** takes the auto-loading fee of every load off its profits; a route that no longer pays is left out, unless it was asked for */
function charge(list: Route[], ask: Ask): Route[] {
  const h = ask.pace?.handling;
  if (!h || h.fee === undefined) return list;
  for (const r of list) {
    const fee = feeOf(r.parts ?? [r], ask.pace!)!;
    r.fee = fee; r.profit -= fee; r.low -= fee; r.mean -= fee; r.high -= fee;
  }
  return ask.commodity && ask.from && ask.to ? list : list.filter((r) => r.profit > 0);
}
function mixed(list: Route[], ask: Ask, m: Market): Route[] {
  const whole = Math.max(1, ask.need?.box ?? 0);
  const scu = Math.min(Math.max(Math.floor(ask.scu) || 0, 0), MAX_SCU);
  const groups = new Map<string, Route[]>();
  for (const r of list) {
    if (!r.at || !r.to || r.profit <= 0) continue;
    const k = `${r.at.id}>${r.to.id}`, g = groups.get(k);
    if (g) g.push(r); else groups.set(k, [r]);
  }
  const part = (r: Route, units: number): Part => {
    const f = units / r.units;
    return { commodity: r.commodity, buy: r.buy, sell: r.sell, units, cost: r.cost * f, profit: r.profit * f, low: r.low * f, mean: r.mean * f, high: r.high * f };
  };
  const gone = new Set<Route>(), h = ask.pace?.handling;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((x, y) => y.profit / y.units - x.profit / x.units || x.commodity.localeCompare(y.commodity) || x.buy.t - y.buy.t || x.sell.t - y.sell.t);
    // as they were before any of them is made a mixed load
    const plain = new Map(g.map((r) => [r, part(r, r.units)])), thin = new Map(g.map((r) => [r, !!r.thin])), unsure = new Map(g.map((r) => [r, !!r.unsure]));
    for (const head of g) {
      if (head.units >= scu || gone.has(head)) continue;
      const mine = plain.get(head)!, parts = [mine], used = [head];
      let room = scu - mine.units, money = ask.budget > 0 ? ask.budget - mine.cost : Infinity;
      for (const r of g) {
        if (room <= 0 || parts.length >= MAX_PARTS) break;
        const p = plain.get(r)!;
        if (parts.some((q) => q.commodity === p.commodity)) continue;
        let units = Math.min(p.units, room, Math.floor(money / (p.cost / p.units)));
        units -= units % whole;
        if (units <= 0) continue;
        parts.push(part({ ...r, ...p } as Route, units));
        used.push(r);
        room -= units; money -= (p.cost / p.units) * units;
        if (units === p.units && p.units < scu) gone.add(r);
      }
      if (parts.length < 2) continue;
      const sum = (f: (p: Part) => number) => parts.reduce((a, p) => a + f(p), 0);
      head.parts = parts;
      head.units = sum((p) => p.units); head.cost = sum((p) => p.cost); head.profit = sum((p) => p.profit);
      head.low = sum((p) => p.low); head.mean = sum((p) => p.mean); head.high = sum((p) => p.high);
      if (head.units >= scu) head.cap = "hold";
      // a doubt about any commodity is one about the load
      const isThin = used.some((r) => thin.get(r)), isUnsure = used.some((r) => unsure.get(r));
      head.trust = (head.trust ?? 1) * (isThin && !head.thin ? THIN_TRUST : 1) / (head.taken ?? 1);
      head.taken = isUnsure ? takenShare(m, parts.reduce((a, p) => a + (demandOf(p.sell) ? 0 : p.units), 0)) : 1;
      head.trust *= head.taken;
      head.thin = isThin; head.unsure = isUnsure;
      // the other commodities' boxes are loaded and unloaded too; the base time is paid once
      if (head.secs !== undefined && h) head.secs += parts.slice(1).reduce((a, p) => a + handling(p.units, boxOf(p, ask.pace!.box), h) - h.load - h.unload, 0);
    }
  }
  return gone.size ? list.filter((r) => !gone.has(r)) : list;
}

/** SCU on offer / taken as last reported, else the month's mean; 0 = sold out / demand not reported. A sold-out seller is
 *  in a route only when commodity, start and destination are all asked for. The worst case counts on the month's lowest
 *  stock, like it pays the month's highest price: small stocks are often bought up before the next report. */
export const stockOf = (o: Offer, basis: Basis = "last") => (basis === "low" && o.stock && o.stockLow) || o.stock || o.stockMean;
/** the stock a visit finds more often than not: the last report or the month's mean, the lower of the two. In 500 past
 *  reports of stocks that vary, 57 % of the next ones had at least this much and 84 % at least the lowest before them. */
export const likelyOf = (o: Offer) => Math.min(o.stock, o.stockMean || o.stock);
const countOn = (o: Offer, ask: Ask) => (ask.likely && o.stock ? likelyOf(o) : stockOf(o, ask.basis));
/** SCU of a seller's stock and a buyer's demand to plan with, the buffer taken off; a demand not reported is no limit */
export const limitsOf = (b: Offer, s: Offer, ask: Ask): { stock: number; demand: number } => {
  const keep = 1 - Math.min(Math.max(ask.buffer ?? 0, 0), MAX_BUFFER) / 100;
  return { stock: Math.floor(countOn(b, ask) * keep), demand: demandOf(s) ? Math.floor(demandOf(s) * keep) : Infinity };
};
export const demandOf = (o: Offer) => o.demand || o.demandMean;

/**
 * Every buy-here-sell-there pair of one commodity that pays at the chosen price, best first, at most MAX_ROUTES.
 * The load is the hold, cut down to the stock on offer, to what the buyer takes, and to what the money buys. With
 * commodity, from and to all given the pair is shown even when it loses money or the seller is sold out.
 */
export function routes(m: Market, w: World, ask: Ask): Route[] {
  return ranked(blend(pairs(m, w, ask), ask, m), ask.sort).slice(0, MAX_ROUTES);
}

const perGmOf = (profit: number, dist: number | undefined) => (dist !== undefined ? profit / Math.max(dist / 1e9, 1) : -Infinity);
/** what a sort ranks by; a round with no known time ranks last by time, not as a round of no time */
export const keyOf = (sort: Sort) => (x: { profit: number; low: number; cost: number; dist: number | undefined; secs?: number; trust?: number; lead?: Lead; legs?: Route[] }) =>
  (sort === "gm" ? perGmOf(x.profit, x.dist) : sort === "margin" ? x.profit / x.cost : sort === "hour" ? perHour(x.profit, x.secs) ?? -Infinity
        : sort === "score" ? scoreOf(x.low, x.cost, x.secs === undefined ? undefined : x.secs + (x.lead?.secs ?? 0), x.trust, x.legs?.length) : x.profit);
export const trustOf = (jumps: number, moreHops: number, thin: boolean, taken: number, p: Pace | undefined) =>
  Math.pow(1 - Math.min(Math.max(p?.jumpRisk ?? DEFAULT_JUMP_RISK, 0), MAX_JUMP_RISK) / 100, jumps) * Math.pow(HOP_TRUST, moreHops) * (thin ? THIN_TRUST : 1) * taken;
/** what the ends of a run say about other players: a known PvP spot, or a system without law */
export const danger = (spots: (Spot | undefined)[]) => ({ pvp: spots.some((s) => !!s && PVP_PLACES.has(s.id)), lawless: spots.some((s) => !!s && LAWLESS.has(s.sys)) });
export const dangerCut = (d: { pvp: boolean; lawless: boolean }) => (d.pvp ? PVP_TRUST : 1) * (d.lawless ? LAWLESS_TRUST : 1);
/** the quantum hops of a flight beyond its first */
export const more = (hops: number | undefined) => Math.max(0, (hops ?? 1) - 1);
function ranked(out: Route[], sort: Sort): Route[] {
  // a hop under 1 Gm counts as 1 Gm: a 20 km drive between two outposts is not a thousand times the route
  const key = keyOf(sort);
  return out.sort((x, y) => key(y) - key(x) || y.profit - x.profit || x.commodity.localeCompare(y.commodity) || x.buy.t - y.buy.t || x.sell.t - y.sell.t);
}

/** every pair that passes the filters, in no order */
function pairs(m: Market, w: World, ask: Ask): Route[] {
  const scu = Math.min(Math.max(Math.floor(ask.scu) || 0, 0), MAX_SCU);
  if (!scu) return [];
  const want = ask.commodity.toLowerCase();
  const pinned = !!(want && ask.from && ask.to);
  const by = new Map<number, { buys: Offer[]; sells: Offer[] }>();
  const skip = new Set((ask.skip ?? []).map((n) => n.toLowerCase())), whole = Math.max(1, ask.need?.box ?? 0);
  for (const o of m.offers) {
    const name = m.commodities[o.c].toLowerCase();
    if (skip.has(name)) continue;
    if (want && m.commodities[o.c].toLowerCase() !== want) continue;
    let g = by.get(o.c);
    if (!g) by.set(o.c, (g = { buys: [], sells: [] }));
    if (o.buy[LAST]) g.buys.push(o);
    if (o.sell[LAST]) g.sells.push(o);
  }
  const spots = new Map<number, Spot | undefined>();
  const spot = (t: number) => { if (!spots.has(t)) spots.set(t, w.spot(t)); return spots.get(t); };
  const avoid = new Set(ask.avoid ?? []);
  const ok = (s: Spot | undefined, id: string) => (!id || s?.id === id) && (!ask.sys || s?.sys === ask.sys) && !(s && avoid.has(s.id)) && (!ask.hubs || !!s?.hub);
  const keep = 1 - Math.min(Math.max(ask.buffer ?? 0, 0), MAX_BUFFER) / 100;
  const suits = (s: Spot | undefined, o: Offer) => !ask.need || !unfit(ask.need, s, o);
  const out: Route[] = [];
  for (const [c, g] of by) {
    const banned = !!ask.legal && !want && !!m.illegal?.[m.commodities[c].toLowerCase()];
    for (const b of g.buys) {
      const at = spot(b.t);
      if (!ok(at, ask.from) || !suits(at, b)) continue;
      // a seller with no stock in its last report is sold out, whatever the month was: UEX gives every seller a stock, and
      // 0 only with its status "Out of Stock". (A buyer's 0 is different: no figure, see `unsure`.)
      if (!b.stock && !pinned) continue;
      const pay = buyAt(b, ask.basis);
      for (const s of g.sells) {
        if (s.t === b.t) continue;
        const to = spot(s.t);
        if (!ok(to, ask.to) || !suits(to, s) || (at && to && at.id === to.id) || (ask.stay && at?.sys !== to?.sys)) continue;
        if (ask.known && !demandOf(s) && !pinned) continue;
        if (banned && !(at && to && LAWLESS.has(at.sys) && LAWLESS.has(to.sys))) continue;
        const get = sellAt(s, ask.basis);
        if (get <= pay && !pinned) continue;
        let units = scu, cap: Cap = "hold";
        const have = countOn(b, ask), stock = Math.floor(have * keep), demand = Math.floor(demandOf(s) * keep);
        if ((have && !stock) || (demandOf(s) && !demand)) continue;
        if (stock && stock < units) { units = stock; cap = "stock"; }
        if (demand && demand < units) { units = demand; cap = "demand"; }
        if (ask.budget > 0 && Math.floor(ask.budget / pay) < units) { units = Math.floor(ask.budget / pay); cap = "budget"; }
        // a ship that takes one box size carries whole boxes of it
        units -= units % whole;
        if (units <= 0) continue;
        const dist = at && to ? w.dist(at.id, to.id) : undefined;
        const r: Route = {
          commodity: m.commodities[c], buy: b, sell: s, at, to, units, cap, cost: units * pay,
          profit: units * (get - pay), low: units * (s.sell[LO] - b.buy[HI]), mean: units * (s.sell[MEAN] - b.buy[MEAN]), high: units * (s.sell[HI] - b.buy[LO]),
          dist,
        };
        const h = !ask.pace || !at || !to ? undefined : w.hops ? w.hops(at.id, to.id) : dist !== undefined ? { legs: [dist], jumps: 0 } : undefined;
        if (h && ask.pace) {
          r.hops = h.legs.filter((x) => x > 0).length; r.jumps = h.jumps; r.fly = flight(h, ask.pace);
          r.secs = 2 * r.fly + handling(units, boxOf(r, ask.pace.box), ask.pace.handling) + 2 * ask.pace.stop;
        }
        if (ask.legMax && ask.pace && !pinned && (r.fly === undefined || r.fly > ask.legMax * 60)) continue;
        const flat = (p: Spread) => p[LO] === p[HI], oldest = [b.day, s.day].filter(Boolean).sort()[0];
        const old = ask.pace?.today && oldest ? (age(oldest, new Date(`${ask.pace.today}T00:00:00Z`)) ?? 0) > STALE_DAYS : false;
        r.unsure = !demandOf(s); r.taken = r.unsure ? takenShare(m, units) : 1;
        r.thin = (flat(b.buy) && flat(s.sell)) || old;
        if (at) r.lead = leadOf(w, ask, at.id);
        const risky = danger([at, to]);
        r.pvp = risky.pvp; r.lawless = risky.lawless;
        r.trust = trustOf((r.jumps ?? 0) + (r.lead?.jumps ?? 0), more(r.hops) + more(r.lead?.hops), r.thin, r.taken, ask.pace) * dangerCut(risky);
        out.push(r);
      }
    }
  }
  return out;
}

/** seconds to auto-load and unload everything a route carries: the base once, every commodity's boxes */
export function loadSecs(r: Route, p: Pace): number {
  const h = p.handling;
  // nothing of a commodity takes no time, and none off the base either
  return h ? partsOf(r).filter((x) => x.units > 0).reduce((a, x) => a + handling(x.units, boxOf(x, p.box), h) - h.load - h.unload, h.load + h.unload) : 0;
}

/** a round trip: buy at each place what sells best at the next, back to where it started */
export interface Loop {
  /** one leg per place, the last one back to the first place */
  legs: Route[];
  /** the legs' profits added up: at the chosen price, and at the month's worst / mean / best */
  profit: number; low: number; mean: number; high: number;
  /** the most money any one leg ties up */
  cost: number;
  /** metres all the way round; undefined when a leg's distance is unknown */
  dist: number | undefined;
  /** seconds all the way round: every leg flown once and loaded, a stop at every place; quantum hops and jumps */
  secs?: number; hops?: number; jumps?: number;
  /** a leg with thin prices; the score's multiplier (every jump of the loop, thin once) */
  thin?: boolean; unsure?: boolean; pvp?: boolean; lawless?: boolean; trust?: number;
  /** with a place to start from: the flight to the loop's first place, which is the one quickest to reach */
  lead?: Lead;
  /** a load that pays on that flight, when the start sells something the first place buys; not in the loop's totals */
  approach?: Route;
}
export const MIN_STOPS = 2, MAX_STOPS = 8, MAX_LOOPS = 20;
/** `stops` = this: loops of every length from MIN_STOPS to MAX_STOPS, the best of all of them */
export const ANY_STOPS = 0;
/** legs tried out of each place (its best ones): keeps five places quick */
const FAN = 7;
/** fewer legs a place for longer loops, so the search stays quick: 8 places is the most that does */
const fanOf = (n: number) => (n <= 5 ? FAN : n === 6 ? 5 : n === 7 ? 4 : 3);

/** every load that pays between two places, mixed and charged as asked, in no order; the filter on the ends is left out */
export const loads = (m: Market, w: World, ask: Ask): Route[] =>
  blend(pairs(m, w, { ...ask, from: "", to: "", start: "" }), { ...ask, from: "", to: "" }, m).filter((r) => r.at && r.to && r.profit > 0);
/** every pair of places and commodity that pays, unmixed and before the auto-loading fee, whatever the money and the least profits; `from` and `to` hold */
export const singles = (m: Market, w: World, ask: Ask): Route[] =>
  pairs(m, w, { ...ask, commodity: "", start: "", budget: 0, legMax: 0 }).filter((r) => r.at && r.to && r.profit > 0);

/** the best-paying load between every two places, by place id: from -> to -> route. The filter on the ends is left out. */
export type Legs = Map<string, Map<string, Route>>;
export function bestLegs(m: Market, w: World, ask: Ask): Legs {
  const best: Legs = new Map();
  // the least profits hold for every leg
  for (const r of loads(m, w, ask)) {
    if (!r.at || !r.to) continue;
    let row = best.get(r.at.id);
    if (!row) best.set(r.at.id, (row = new Map()));
    const was = row.get(r.to.id);
    if (!was || r.profit > was.profit || (r.profit === was.profit && (r.buy.t - was.buy.t || r.sell.t - was.sell.t || r.buy.c - was.buy.c) < 0)) row.set(r.to.id, r);
  }
  return best;
}

/**
 * The best round trips over `stops` places (2 = there and back): at every place the hold is sold and filled again
 * with what pays best to the next place, and the last leg ends where the first began. Every leg carries cargo. A leg
 * is the best pair of `routes` between its two places, so the hold, the money, the price of the month, the system
 * and the ship's limits apply to each; the money is the same for every leg (profit made on the way is not spent).
 * `from` = the place to start at; `to` = a place the loop must pass; `commodity` = every leg carries it. Not every
 * order of places is tried: from each place only its best legs (7 up to five places, 5, 4 and 3 for six, seven and
 * eight), so the loops are the best found, not proven the best. `stops` = ANY_STOPS: every length, ranked together.
 */
export function loops(m: Market, w: World, ask: Ask, stops: number): Loop[] {
  const any = Math.round(stops) === ANY_STOPS && stops !== undefined && !Number.isNaN(stops);
  const lengths = any ? Array.from({ length: MAX_STOPS - MIN_STOPS + 1 }, (_, i) => MIN_STOPS + i) : [Math.min(Math.max(Math.round(stops) || MIN_STOPS, MIN_STOPS), MAX_STOPS)];
  const best = bestLegs(m, w, ask);
  const sorted = new Map([...best].map(([id, row]) => [id, [...row.values()].sort((x, y) => y.profit - x.profit || x.to!.id.localeCompare(y.to!.id))]));
  const found = new Map<string, Loop>();
  for (const n of lengths) {
  const fan = new Map([...sorted].map(([id, row]) => [id, row.slice(0, fanOf(n))]));
  const walk = (start: string, legs: Route[], seen: Set<string>) => {
    const here = legs.length ? legs[legs.length - 1].to!.id : start;
    if (legs.length === n - 1) {
      const home = best.get(here)?.get(start);
      if (!home) return;
      const all = [...legs, home];
      if (ask.to && !all.some((l) => l.at!.id === ask.to)) return;
      if (ask.diff && new Set(all.map((l) => l.buy.c)).size < all.length) return;
      // one loop whichever place it is entered at, unless a start was asked for
      const ids = all.map((l) => l.at!.id);
      const first = ask.from ? 0 : ids.indexOf([...ids].sort()[0]);
      let turned = [...all.slice(first), ...all.slice(0, first)];
      const key = turned.map((l) => `${l.at!.id}:${l.buy.c}`).join(">");
      if (found.has(key)) return;
      // every place of a loop is a buy place, so it can be entered anywhere: at the place quickest to reach from the start
      const leads = turned.map((l) => leadOf(w, ask, l.at!.id));
      let lead = leads[0];
      if (!ask.from && ask.start) {
        const near = leads.reduce((b, l, i) => (l && (b < 0 || l.secs < leads[b]!.secs) ? i : b), -1);
        if (near > 0) { turned = [...turned.slice(near), ...turned.slice(0, near)]; lead = leads[near]; }
      }
      const risky = danger(turned.map((l) => l.at));
      const sum = (f: (l: Route) => number) => turned.reduce((a, l) => a + f(l), 0);
      found.set(key, {
        legs: turned, profit: sum((l) => l.profit), low: sum((l) => l.low), mean: sum((l) => l.mean), high: sum((l) => l.high),
        cost: Math.max(...turned.map((l) => l.cost)), dist: turned.every((l) => l.dist !== undefined) ? sum((l) => l.dist!) : undefined,
        ...(ask.pace && turned.every((l) => l.fly !== undefined) ? {
          secs: sum((l) => l.fly! + loadSecs(l, ask.pace!) + ask.pace!.stop), hops: sum((l) => l.hops ?? 0), jumps: sum((l) => l.jumps ?? 0),
        } : {}),
        thin: turned.some((l) => l.thin), unsure: turned.some((l) => l.unsure), ...risky, trust: trustOf(sum((l) => l.jumps ?? 0) + (lead?.jumps ?? 0), sum((l) => more(l.hops)) + more(lead?.hops), turned.some((l) => !!l.thin), Math.min(...turned.map((l) => l.taken ?? 1)), ask.pace) * dangerCut(risky), lead,
        ...(ask.start && ask.start !== turned[0].at!.id && best.get(ask.start)?.get(turned[0].at!.id) ? { approach: best.get(ask.start)!.get(turned[0].at!.id) } : {}),
      });
      return;
    }
    for (const leg of fan.get(here) ?? []) {
      if (seen.has(leg.to!.id)) continue;
      seen.add(leg.to!.id);
      walk(start, [...legs, leg], seen);
      seen.delete(leg.to!.id);
    }
  };
  for (const start of ask.from ? [ask.from] : [...best.keys()].sort()) walk(start, [], new Set([start]));
  }
  const key = keyOf(ask.sort);
  return [...found.entries()].sort(([ka, x], [kb, y]) => key(y) - key(x) || y.profit - x.profit || ka.localeCompare(kb)).slice(0, MAX_LOOPS).map(([, l]) => l);
}

/** one commodity's terminals: where to buy (cheapest first) and where to sell (best first), at a price of the month */
export function board(m: Market, commodity: string, basis: Basis): { buys: Offer[]; sells: Offer[] } {
  const c = m.commodities.findIndex((n) => n.toLowerCase() === commodity.toLowerCase());
  const mine = c < 0 ? [] : m.offers.filter((o) => o.c === c);
  return {
    buys: mine.filter((o) => o.buy[LAST]).sort((a, b) => buyAt(a, basis) - buyAt(b, basis) || a.t - b.t),
    sells: mine.filter((o) => o.sell[LAST]).sort((a, b) => sellAt(b, basis) - sellAt(a, basis) || a.t - b.t),
  };
}

/** whole days from `day` (YYYY-MM-DD) to `now`; undefined when either is not a date */
export function age(day: string, now: Date): number | undefined {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (!day || Number.isNaN(t)) return undefined;
  return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}
/** a report older than this is flagged */
export const STALE_DAYS = 30;

// --- saved state and the link -----------------------------------------------------------------------------------

export const LS_KEY = "lab:trade:v1";
export interface TradeState extends Omit<Ask, "need" | "pace" | "min" | "minLow" | "mix" | "avoid" | "buffer" | "legMax" | "diff" | "hubs" | "skip" | "legal" | "known" | "stay"> {
  /** no route, leg or empty flight to another system */
  stay: boolean;
  /** only stations: places with a hangar or a loading dock */
  hubs: boolean;
  /** place ids to keep away from; percent of stock and demand not counted on; longest flight of a leg in minutes; no commodity twice in a round trip */
  avoid: string[]; buffer: number; legMax: number; diff: boolean;
  /** least profit of a route at the chosen price, and at the month's worst prices; 0 = none */
  min: number; minLow: number;
  /** commodity names left out; contraband left out; only buyers with a demand reported; the round waits for the unloading */
  skip: string[]; legal: boolean; known: boolean; unload: boolean;
  /** the known PvP spots left out */
  calm: boolean;
  /** seconds through a jump point, and at each stop: what the files do not give */
  tunnel: number; stop: number;
  /** percent off the score per jump to another system */
  jump: number;
  /** fill the hold with more than one commodity where one runs short */
  mix: boolean;
  /** where the ship is now, a map place id; "" = not said */
  start: string;
  /** ship id of cargo.json, "" = none (hold typed in) */
  ship: string;
  /** with a ship: only the places and boxes it can use */
  fit: boolean;
  /** places of a round trip, ANY_STOPS = every length */
  stops: number;
  /** what the round trips are ranked by, apart from the routes */
  lsort: Sort;
  /** with a ship: the modules in it, as "0" or "0.1" (places in the ship's list of cargo.json), "" = as delivered */
  mods: string;
}
export const DEFAULT: TradeState = { ship: "", fit: true, stops: 3, lsort: "profit", scu: DEFAULT_SCU, budget: 0, basis: "low", sort: "profit", commodity: "", from: "", to: "", sys: "", stay: false, min: 0, minLow: 0, tunnel: DEFAULT_TUNNEL, stop: DEFAULT_STOP, jump: DEFAULT_JUMP_RISK, mix: true, start: "", avoid: [], buffer: 0, legMax: 0, diff: false, hubs: false, skip: [], legal: true, known: false, unload: true, calm: true, mods: "" };
const ID = /^[A-Za-z0-9_:.-]{1,80}$/;

export function cleanState(v: unknown): TradeState {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const id = (x: unknown) => (typeof x === "string" && ID.test(x) ? x : "");
  const n = (x: unknown, top: number, d: number) => { const k = Math.floor(Number(x)); return Number.isFinite(k) && k >= 0 && k <= top ? k : d; };
  return {
    ship: id(o.ship), fit: !(o.fit === false || o.fit === "0"), stops: o.stops === ANY_STOPS || o.stops === "0" || o.stops === "any" ? ANY_STOPS : Math.max(n(o.stops, MAX_STOPS, DEFAULT.stops), MIN_STOPS),
    lsort: SORTS.includes(o.lsort as Sort) ? (o.lsort as Sort) : DEFAULT.lsort, scu: n(o.scu, MAX_SCU, DEFAULT.scu) || DEFAULT.scu, budget: n(o.budget, MAX_BUDGET, 0),
    basis: BASES.includes(o.basis as Basis) ? (o.basis as Basis) : DEFAULT.basis, sort: SORTS.includes(o.sort as Sort) ? (o.sort as Sort) : DEFAULT.sort,
    commodity: str(o.commodity, 80), from: id(o.from), to: id(o.to), sys: typeof o.sys === "string" && /^[A-Za-z]{1,20}$/.test(o.sys) ? o.sys : "", stay: o.stay === true || o.stay === "1",
    min: n(o.min, MAX_BUDGET, 0), minLow: n(o.minLow, MAX_BUDGET, 0), tunnel: n(o.tunnel, MAX_SECS, DEFAULT.tunnel), stop: n(o.stop, MAX_SECS, DEFAULT.stop), jump: n(o.jump, MAX_JUMP_RISK, DEFAULT.jump), mix: !(o.mix === false || o.mix === "0"), start: id(o.start),
    avoid: [...new Set((Array.isArray(o.avoid) ? o.avoid : typeof o.avoid === "string" ? o.avoid.split(",") : []).map(id).filter(Boolean))].slice(0, MAX_AVOID),
    buffer: n(o.buffer, MAX_BUFFER, 0), legMax: n(o.legMax, MAX_LEG_MIN, 0), diff: o.diff === true || o.diff === "1", hubs: o.hubs === true || o.hubs === "1",
    skip: [...new Set((Array.isArray(o.skip) ? o.skip : typeof o.skip === "string" ? o.skip.split(",") : []).map((x) => str(x, 80)).filter(Boolean))].slice(0, MAX_SKIP),
    legal: !(o.legal === false || o.legal === "0"), known: o.known === true || o.known === "1", unload: !(o.unload === false || o.unload === "0"),
    calm: !(o.calm === false || o.calm === "0"),
    mods: id(o.ship) && typeof o.mods === "string" && /^\d{1,2}(\.\d{1,2}){0,7}$/.test(o.mods) ? o.mods : "",
  };
}

/** settings saved while the mean price and Best overall were the defaults (no `v`) hold them whether they were chosen
 *  or not: they go to the most profit in the worst case once */
export const SAVED_V = 2;
const worstOnce = (saved: unknown): unknown => {
  const o = saved as { v?: unknown; basis?: unknown; sort?: unknown; lsort?: unknown } | null;
  if (!o || typeof o !== "object" || o.v === SAVED_V) return saved;
  return { ...o, basis: o.basis === "mean" ? DEFAULT.basis : o.basis, sort: o.sort === "score" ? DEFAULT.sort : o.sort, lsort: o.lsort === "score" ? DEFAULT.lsort : o.lsort };
};
const KEYS = ["at", "ship", "fit", "stops", "scu", "budget", "price", "sort", "c", "from", "to", "sys", "mod", "min", "tunnel", "stop", "jump", "lsort", "start", "minworst", "mix", "avoid", "buffer", "leg", "diff", "stations", "skip", "legal", "known", "unload", "pvp", "stay"];
/** the link's settings when it carries any, else what was saved. A link is a whole view: what it leaves out is the default. */
export function parseState(search: string, saved: unknown): TradeState {
  const q = new URLSearchParams(search);
  if (!KEYS.some((k) => q.has(k))) return cleanState(worstOnce(saved));
  const g = (k: string) => q.get(k) ?? undefined;
  return cleanState({ ship: g("ship"), fit: g("fit"), stops: g("stops"), lsort: g("lsort"), scu: g("scu") ?? undefined, budget: g("budget"), basis: g("price"), sort: g("sort"), commodity: g("c"), from: g("from"), to: g("to"), sys: g("sys"), stay: g("stay"), mods: g("mod"), min: g("min"), minLow: g("minworst"), tunnel: g("tunnel"), stop: g("stop"), jump: g("jump"), start: g("start"), mix: g("mix"), avoid: g("avoid"), buffer: g("buffer"), legMax: g("leg"), diff: g("diff"), hubs: g("stations"), skip: g("skip"), legal: g("legal"), known: g("known"), unload: g("unload"), calm: g("pvp") === "1" ? "0" : undefined });
}

/** "?ship=MISC_Hull_C&scu=4608&c=Carbon&from=…": only what differs from the default, "" for the default view */
export function toQuery(s: TradeState): string {
  const q = new URLSearchParams();
  if (s.ship) q.set("ship", s.ship);
  if (s.ship && s.mods) q.set("mod", s.mods);
  if (!s.fit) q.set("fit", "0");
  if (s.scu !== DEFAULT.scu || s.ship) q.set("scu", String(s.scu));
  if (s.budget) q.set("budget", String(s.budget));
  if (s.basis !== DEFAULT.basis) q.set("price", s.basis);
  if (s.sort !== DEFAULT.sort) q.set("sort", s.sort);
  if (s.commodity) q.set("c", s.commodity);
  if (s.from) q.set("from", s.from);
  if (s.to) q.set("to", s.to);
  if (s.sys) q.set("sys", s.sys);
  if (s.stay) q.set("stay", "1");
  if (s.stops !== DEFAULT.stops) q.set("stops", s.stops === ANY_STOPS ? "any" : String(s.stops));
  if (s.lsort !== DEFAULT.lsort) q.set("lsort", s.lsort);
  if (s.min) q.set("min", String(s.min));
  if (s.minLow) q.set("minworst", String(s.minLow));
  if (s.tunnel !== DEFAULT.tunnel) q.set("tunnel", String(s.tunnel));
  if (s.stop !== DEFAULT.stop) q.set("stop", String(s.stop));
  if (s.jump !== DEFAULT.jump) q.set("jump", String(s.jump));
  if (s.start) q.set("start", s.start);
  if (!s.mix) q.set("mix", "0");
  if (s.avoid.length) q.set("avoid", s.avoid.join(","));
  if (s.buffer) q.set("buffer", String(s.buffer));
  if (s.legMax) q.set("leg", String(s.legMax));
  if (s.diff) q.set("diff", "1");
  if (s.hubs) q.set("stations", "1");
  if (s.skip.length) q.set("skip", s.skip.join(","));
  if (!s.legal) q.set("legal", "0");
  if (s.known) q.set("known", "1");
  if (!s.unload) q.set("unload", "0");
  if (!s.calm) q.set("pvp", "1");
  const t = q.toString();
  return t ? `?${t}` : "";
}

export const auec = (v: number) => `${Math.round(v).toLocaleString("en-US")} aUEC`;
export const num = (v: number) => Math.round(v).toLocaleString("en-US");
/** "2 h 05 min", "18 min", "45 s": how long a round takes */
export function fmtTime(s: number | undefined): string {
  if (s === undefined || !isFinite(s) || s <= 0) return "—";
  const m = Math.round(s / 60);
  return s < 90 ? `${Math.round(s)} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}
/** "2 hops · 1 jump" */
export const fmtHops = (hops: number | undefined, jumps: number | undefined) =>
  (hops === undefined ? "" : `${hops} hop${hops === 1 ? "" : "s"}${jumps ? ` · ${jumps} jump${jumps === 1 ? "" : "s"}` : ""}`);
export const fmtDist = (m: number | undefined) => (m === undefined || !isFinite(m) || m <= 0 ? "—" : m >= 1e9 ? `${(m / 1e9).toFixed(m >= 1e10 ? 1 : 2)} Gm` : m >= 1e6 ? `${(m / 1e6).toFixed(1)} Mm` : `${Math.round(m / 1000)} km`);

/** a load that is not the planned one: SCU by commodity, aUEC of goods aboard that find no buyer, SCU of the hold that carries goods for other places */
export interface Aboard { units: Record<string, number>; lost?: number; other?: number }
/** the route a link opens: its first commodity, its two places and the load set by hand. A link made by hand may leave the places out and send the `from` and `to` filters */
export interface OpenAt { commodity: string; at: string; dest: string; load?: Aboard }
const MAX_LOAD = 24;
/** "200.Copper,0.Waste" */
function loadOf(q: URLSearchParams): Aboard | undefined {
  const n = (v: string | null, top: number) => (v && /^\d{1,12}$/.test(v) ? Math.min(Number(v), top) : 0), units: Record<string, number> = {};
  for (const part of (q.get("load") ?? "").split(",").slice(0, MAX_LOAD)) {
    const m = /^(\d{1,7})\.(.{1,80})$/.exec(part);
    if (m) units[str(m[2], 80)] = n(m[1], MAX_SCU);
  }
  if (!Object.keys(units).length) return undefined;
  const lost = n(q.get("lost"), MAX_BUDGET), other = n(q.get("other"), MAX_SCU);
  return { units, ...(lost ? { lost } : {}), ...(other ? { other } : {}) };
}
export function openOf(search: string): OpenAt | null {
  const q = new URLSearchParams(search), commodity = str(q.get("open"), 80), id = (k: string) => { const v = q.get(k) ?? ""; return ID.test(v) ? v : ""; };
  if (!commodity) return null;
  const at = id("at"), dest = id("dest"), load = at && dest ? loadOf(q) : undefined;
  return at && dest ? { commodity, at, dest, ...(load ? { load } : {}) } : { commodity, at: "", dest: "" };
}
/** "open=Copper&at=…&dest=…&load=200.Copper", to go after the page's own query */
export function openQuery(o: OpenAt): string {
  const q = new URLSearchParams({ open: o.commodity });
  if (o.at && o.dest) {
    q.set("at", o.at); q.set("dest", o.dest);
    const parts = Object.entries(o.load?.units ?? {});
    if (o.load && parts.length) {
      q.set("load", parts.map(([name, n]) => `${n}.${name}`).join(","));
      if (o.load.lost) q.set("lost", String(Math.round(o.load.lost)));
      if (o.load.other) q.set("other", String(o.load.other));
    }
  }
  return q.toString();
}
/** nothing said yet about ship, money or route: the hold is the page's own guess */
export const untold = (s: TradeState): boolean => !s.ship && !s.budget && s.scu === DEFAULT.scu && !s.commodity && !s.from && !s.to && !s.start;
