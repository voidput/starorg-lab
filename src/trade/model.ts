// Trade routes (trade.html): which commodity to buy where and sell where with the hold and the money you have.
// Prices are player reports from UEX (public/trade.json, scripts/build_trade.py), not game files: each price is the
// last report and the lowest / mean / highest of the last month, because a terminal's price moves with its stock.
// Pure: tests/trade.test.ts. Where a terminal is and how far two places are apart come from the caller (the map).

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
    offers.push({ c, t: t.id, term: t.n, box: int(r[2], 32), day: dayOk(str(r[3])), buy, stock: int(r[8]), stockMean: int(r[9]), sell, demand: int(r[14]), demandMean: int(r[15]) });
  }
  if (!offers.length) throw new Error("trade.json: no prices");
  return { source: str(j.source), url: str(j.url), fetched: str(j.fetched), range: j.range === "month" ? "month" : "last", commodities, offers };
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
export interface World {
  spot: (terminal: number) => Spot | undefined;
  /** metres between two place ids, undefined when unknown */
  dist: (a: string, b: string) => number | undefined;
}
export type Sort = "profit" | "gm" | "margin";
export const SORTS: Sort[] = ["profit", "gm", "margin"];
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
  /** leave out places and boxes the ship cannot use; nothing asked when absent */
  need?: Need;
}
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
}

/** SCU on offer / taken as last reported, else the month's mean; 0 = not reported (no limit applied) */
export const stockOf = (o: Offer) => o.stock || o.stockMean;
export const demandOf = (o: Offer) => o.demand || o.demandMean;

/**
 * Every buy-here-sell-there pair of one commodity that pays at the chosen price, best first, at most MAX_ROUTES.
 * The load is the hold, cut down to the stock on offer, to what the buyer takes, and to what the money buys. With
 * commodity, from and to all given the pair is shown even when it loses money.
 */
export function routes(m: Market, w: World, ask: Ask): Route[] {
  return ranked(pairs(m, w, ask), ask.sort).slice(0, MAX_ROUTES);
}

const perGmOf = (profit: number, dist: number | undefined) => (dist !== undefined ? profit / Math.max(dist / 1e9, 1) : -Infinity);
function ranked(out: Route[], sort: Sort): Route[] {
  // a hop under 1 Gm counts as 1 Gm: a 20 km drive between two outposts is not a thousand times the route
  const key = sort === "gm" ? (r: Route) => perGmOf(r.profit, r.dist) : sort === "margin" ? (r: Route) => r.profit / r.cost : (r: Route) => r.profit;
  return out.sort((x, y) => key(y) - key(x) || y.profit - x.profit || x.commodity.localeCompare(y.commodity) || x.buy.t - y.buy.t || x.sell.t - y.sell.t);
}

/** every pair that passes the filters, in no order */
function pairs(m: Market, w: World, ask: Ask): Route[] {
  const scu = Math.min(Math.max(Math.floor(ask.scu) || 0, 0), MAX_SCU);
  if (!scu) return [];
  const want = ask.commodity.toLowerCase();
  const pinned = !!(want && ask.from && ask.to);
  const by = new Map<number, { buys: Offer[]; sells: Offer[] }>();
  for (const o of m.offers) {
    if (want && m.commodities[o.c].toLowerCase() !== want) continue;
    let g = by.get(o.c);
    if (!g) by.set(o.c, (g = { buys: [], sells: [] }));
    if (o.buy[LAST]) g.buys.push(o);
    if (o.sell[LAST]) g.sells.push(o);
  }
  const spots = new Map<number, Spot | undefined>();
  const spot = (t: number) => { if (!spots.has(t)) spots.set(t, w.spot(t)); return spots.get(t); };
  const ok = (s: Spot | undefined, id: string) => (!id || s?.id === id) && (!ask.sys || s?.sys === ask.sys);
  const suits = (s: Spot | undefined, o: Offer) => !ask.need || !unfit(ask.need, s, o);
  const out: Route[] = [];
  for (const [c, g] of by) {
    for (const b of g.buys) {
      const at = spot(b.t);
      if (!ok(at, ask.from) || !suits(at, b)) continue;
      const pay = buyAt(b, ask.basis);
      for (const s of g.sells) {
        if (s.t === b.t) continue;
        const to = spot(s.t);
        if (!ok(to, ask.to) || !suits(to, s) || (at && to && at.id === to.id)) continue;
        const get = sellAt(s, ask.basis);
        if (get <= pay && !pinned) continue;
        let units = scu, cap: Cap = "hold";
        const stock = stockOf(b), demand = demandOf(s);
        if (stock && stock < units) { units = stock; cap = "stock"; }
        if (demand && demand < units) { units = demand; cap = "demand"; }
        if (ask.budget > 0 && Math.floor(ask.budget / pay) < units) { units = Math.floor(ask.budget / pay); cap = "budget"; }
        if (units <= 0) continue;
        out.push({
          commodity: m.commodities[c], buy: b, sell: s, at, to, units, cap, cost: units * pay,
          profit: units * (get - pay), low: units * (s.sell[LO] - b.buy[HI]), mean: units * (s.sell[MEAN] - b.buy[MEAN]), high: units * (s.sell[HI] - b.buy[LO]),
          dist: at && to ? w.dist(at.id, to.id) : undefined,
        });
      }
    }
  }
  return out;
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
}
export const MIN_STOPS = 2, MAX_STOPS = 5, MAX_LOOPS = 20;
/** legs tried out of each place (its best ones): keeps five places quick */
const FAN = 7;

/**
 * The best round trips over `stops` places (2 = there and back): at every place the hold is sold and filled again
 * with what pays best to the next place, and the last leg ends where the first began. Every leg carries cargo. A leg
 * is the best pair of `routes` between its two places, so the hold, the money, the price of the month, the system
 * and the ship's limits apply to each; the money is the same for every leg (profit made on the way is not spent).
 * `from` = the place to start at; `to` = a place the loop must pass; `commodity` = every leg carries it. Not every
 * order of places is tried: from each place only its FAN best legs.
 */
export function loops(m: Market, w: World, ask: Ask, stops: number): Loop[] {
  const n = Math.min(Math.max(Math.round(stops) || MIN_STOPS, MIN_STOPS), MAX_STOPS);
  // the best leg between every two places, whatever the filter on the ends: those are the loop's, not a leg's
  const best = new Map<string, Map<string, Route>>();
  for (const r of pairs(m, w, { ...ask, from: "", to: "" })) {
    if (!r.at || !r.to || r.profit <= 0) continue;
    let row = best.get(r.at.id);
    if (!row) best.set(r.at.id, (row = new Map()));
    const was = row.get(r.to.id);
    if (!was || r.profit > was.profit || (r.profit === was.profit && (r.buy.t - was.buy.t || r.sell.t - was.sell.t || r.buy.c - was.buy.c) < 0)) row.set(r.to.id, r);
  }
  const fan = new Map([...best].map(([id, row]) => [id, [...row.values()].sort((x, y) => y.profit - x.profit || x.to!.id.localeCompare(y.to!.id)).slice(0, FAN)]));
  const found = new Map<string, Loop>();
  const walk = (start: string, legs: Route[], seen: Set<string>) => {
    const here = legs.length ? legs[legs.length - 1].to!.id : start;
    if (legs.length === n - 1) {
      const home = best.get(here)?.get(start);
      if (!home) return;
      const all = [...legs, home];
      if (ask.to && !all.some((l) => l.at!.id === ask.to)) return;
      // one loop whichever place it is entered at, unless a start was asked for
      const ids = all.map((l) => l.at!.id);
      const first = ask.from ? 0 : ids.indexOf([...ids].sort()[0]);
      const turned = [...all.slice(first), ...all.slice(0, first)];
      const key = turned.map((l) => `${l.at!.id}:${l.buy.c}`).join(">");
      if (found.has(key)) return;
      const sum = (f: (l: Route) => number) => turned.reduce((a, l) => a + f(l), 0);
      found.set(key, {
        legs: turned, profit: sum((l) => l.profit), low: sum((l) => l.low), mean: sum((l) => l.mean), high: sum((l) => l.high),
        cost: Math.max(...turned.map((l) => l.cost)), dist: turned.every((l) => l.dist !== undefined) ? sum((l) => l.dist!) : undefined,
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
  const key = ask.sort === "gm" ? (l: Loop) => perGmOf(l.profit, l.dist) : ask.sort === "margin" ? (l: Loop) => l.profit / l.cost : (l: Loop) => l.profit;
  return [...found.entries()].sort(([ka, x], [kb, y]) => key(y) - key(x) || y.profit - x.profit || ka.localeCompare(kb)).slice(0, MAX_LOOPS).map(([, l]) => l);
}

/** one commodity's terminals: where to buy (cheapest mean first) and where to sell (best mean first) */
export function board(m: Market, commodity: string): { buys: Offer[]; sells: Offer[] } {
  const c = m.commodities.findIndex((n) => n.toLowerCase() === commodity.toLowerCase());
  const mine = c < 0 ? [] : m.offers.filter((o) => o.c === c);
  return {
    buys: mine.filter((o) => o.buy[LAST]).sort((a, b) => a.buy[MEAN] - b.buy[MEAN] || a.t - b.t),
    sells: mine.filter((o) => o.sell[LAST]).sort((a, b) => b.sell[MEAN] - a.sell[MEAN] || a.t - b.t),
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
export interface TradeState extends Omit<Ask, "need"> {
  /** ship id of cargo.json, "" = none (hold typed in) */
  ship: string;
  /** with a ship: only the places and boxes it can use */
  fit: boolean;
  /** places of a round trip */
  stops: number;
  /** with a ship: the modules in it, as "0" or "0.1" (places in the ship's list of cargo.json), "" = as delivered */
  mods: string;
}
export const DEFAULT: TradeState = { ship: "", fit: true, stops: 3, scu: DEFAULT_SCU, budget: 0, basis: "mean", sort: "profit", commodity: "", from: "", to: "", sys: "", mods: "" };
const ID = /^[A-Za-z0-9_:.-]{1,80}$/;

export function cleanState(v: unknown): TradeState {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const id = (x: unknown) => (typeof x === "string" && ID.test(x) ? x : "");
  const n = (x: unknown, top: number, d: number) => { const k = Math.floor(Number(x)); return Number.isFinite(k) && k >= 0 && k <= top ? k : d; };
  return {
    ship: id(o.ship), fit: !(o.fit === false || o.fit === "0"), stops: Math.max(n(o.stops, MAX_STOPS, DEFAULT.stops), MIN_STOPS), scu: n(o.scu, MAX_SCU, DEFAULT.scu) || DEFAULT.scu, budget: n(o.budget, MAX_BUDGET, 0),
    basis: BASES.includes(o.basis as Basis) ? (o.basis as Basis) : DEFAULT.basis, sort: SORTS.includes(o.sort as Sort) ? (o.sort as Sort) : DEFAULT.sort,
    commodity: str(o.commodity, 80), from: id(o.from), to: id(o.to), sys: typeof o.sys === "string" && /^[A-Za-z]{1,20}$/.test(o.sys) ? o.sys : "",
    mods: id(o.ship) && typeof o.mods === "string" && /^\d{1,2}(\.\d{1,2}){0,7}$/.test(o.mods) ? o.mods : "",
  };
}

const KEYS = ["ship", "fit", "stops", "scu", "budget", "price", "sort", "c", "from", "to", "sys", "mod"];
/** the link's settings when it carries any, else what was saved. A link is a whole view: what it leaves out is the default. */
export function parseState(search: string, saved: unknown): TradeState {
  const q = new URLSearchParams(search);
  if (!KEYS.some((k) => q.has(k))) return cleanState(saved);
  const g = (k: string) => q.get(k) ?? undefined;
  return cleanState({ ship: g("ship"), fit: g("fit"), stops: g("stops"), scu: g("scu") ?? undefined, budget: g("budget"), basis: g("price"), sort: g("sort"), commodity: g("c"), from: g("from"), to: g("to"), sys: g("sys"), mods: g("mod") });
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
  if (s.stops !== DEFAULT.stops) q.set("stops", String(s.stops));
  const t = q.toString();
  return t ? `?${t}` : "";
}

export const auec = (v: number) => `${Math.round(v).toLocaleString("en-US")} aUEC`;
export const num = (v: number) => Math.round(v).toLocaleString("en-US");
export const fmtDist = (m: number | undefined) => (m === undefined || !isFinite(m) || m <= 0 ? "—" : m >= 1e9 ? `${(m / 1e9).toFixed(m >= 1e10 ? 1 : 2)} Gm` : m >= 1e6 ? `${(m / 1e6).toFixed(1)} Mm` : `${Math.round(m / 1000)} km`);
