// Shops page (shops.html), pure parts: the price list (public/shop-items.json, scripts/build_shop_items.py), search,
// what a place sells, the shopping list's stops, and the link state. No DOM: node tests import this. Guide:
// docs/shops.md.
import type { Offer } from "../shared/shops.ts";

export const SYSTEMS = ["Stanton", "Pyro", "Nyx"] as const;
/** sections in the order of the chips; the file may hold fewer */
export const SECTIONS = ["Weapons and tools", "Armour", "Clothing", "Medical", "Food and drink", "Ship parts", "Ship weapons", "Mining and salvage", "Ships and vehicles", "Other"] as const;

export interface Sale { shop: number; price: number; /** age of the report in days at the snapshot; -1 = no date */ age: number }
export interface Item { id: string; name: string; sec: string; type: string; sales: Sale[]; href: string | null; hay: string }
export interface Shop { name: string; at: string }
export interface Place { id: string; name: string; sys: string }
export interface ShopData { source: string; fetched: string; shops: Shop[]; places: Map<string, Place>; items: Item[]; byId: Map<string, Item> }

type Loose = Record<string, unknown>;
const obj = (x: unknown): x is Loose => !!x && typeof x === "object" && !Array.isArray(x);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): x is string => typeof x === "string" && x !== "";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** search text: words, and the name run together ("multitool" finds "Multi-Tool"); both spellings of armour */
const hayOf = (name: string, type: string, sec: string) => `${fold(name)} ${fold(name).replace(/ /g, "")} ${fold(type)} ${fold(sec)}${sec === "Armour" ? " armor" : ""}`;

/** null when it is not a price list; broken rows are dropped */
export function readShopData(j: unknown): ShopData | null {
  if (!obj(j) || !str(j.fetched) || !Array.isArray(j.items) || !Array.isArray(j.shops) || !obj(j.places)) return null;
  const places = new Map<string, Place>();
  for (const [id, p] of Object.entries(j.places)) if (Array.isArray(p) && str(p[0]) && str(p[1])) places.set(id, { id, name: p[0], sys: p[1] });
  // sales name shops by position, so a broken shop keeps its place with no `at` and its sales are dropped
  const shops: Shop[] = j.shops.map((s) => (Array.isArray(s) && str(s[0]) && str(s[1]) && places.has(s[1]) ? { name: s[0], at: s[1] } : { name: "", at: "" }));
  const cats = arr(j.cats), links = obj(j.links) ? j.links : {};
  const items: Item[] = [];
  for (const r of j.items) {
    if (!Array.isArray(r) || !str(r[0]) || !str(r[1])) continue;
    const c = arr(cats[r[2] as number]), sec = str(c[0]) ? c[0] : "Other", type = str(c[1]) ? c[1] : "Other", n = arr(r[3]), sales: Sale[] = [];
    for (let i = 0; i + 2 < n.length; i += 3) {
      const [shop, price, age] = [n[i], n[i + 1], n[i + 2]] as number[];
      if (shops[shop]?.at && Number.isFinite(price) && price > 0) sales.push({ shop, price, age: Number.isFinite(age) ? age : -1 });
    }
    if (!sales.length) continue;
    const l = links[r[0]];
    // links come from our own bake, but only ever to a page of this site
    items.push({ id: r[0], name: r[1], sec, type, sales, href: str(l) && /^[a-z]+\.html(\?|$)/.test(l) ? `./${l}` : null, hay: hayOf(r[1], type, sec) });
  }
  return items.length ? { source: str(j.source) ? j.source : "", fetched: j.fetched, shops, places, items, byId: new Map(items.map((i) => [i.id, i])) } : null;
}

export const placeOf = (d: ShopData, s: Sale): Place => d.places.get(d.shops[s.shop].at)!;
export const inSystems = (d: ShopData, s: Sale, sys: readonly string[]): boolean => !sys.length || sys.includes(placeOf(d, s).sys);
const dayText = (fetched: string, age: number): string => (age < 0 ? "" : new Date(Date.parse(fetched) - age * 864e5).toISOString().slice(0, 10));
/** a sale as the shared ShopList shows it */
export const offerOf = (d: ShopData, s: Sale): Offer => {
  const p = placeOf(d, s);
  return { shop: d.shops[s.shop].name, place: p.name, sys: p.sys, at: p.id, price: s.price, day: dayText(d.fetched, s.age) };
};
export const OLD_DAYS = 90;
export const isOldSale = (s: Sale): boolean => s.age < 0 || s.age > OLD_DAYS;

// ---------------------------------------------------------------- search
export function matches(it: Item, q: string): boolean {
  const ws = fold(q).split(" ").filter(Boolean);
  return ws.every((w) => it.hay.includes(w)) || (ws.length > 1 && it.hay.includes(ws.join("")));
}
export interface ItemRow { it: Item; /** cheapest sale in the systems asked */ best: Sale; shops: number }
export function itemRows(d: ShopData, f: { q: string; sec: readonly string[]; sys: readonly string[] }, skip: "" | "sec" | "sys" = ""): ItemRow[] {
  const sys = skip === "sys" ? [] : f.sys;
  return d.items.flatMap((it) => {
    if ((skip !== "sec" && f.sec.length && !f.sec.includes(it.sec)) || !matches(it, f.q)) return [];
    const at = sys.length ? it.sales.filter((s) => inSystems(d, s, sys)) : it.sales;
    return at.length ? [{ it, best: at[0], shops: at.length }] : [];
  });
}
/** names starting with the search first, then by name: "medpen" puts MedPen above a MedPen holster */
export function rankRows(rows: ItemRow[], q: string): ItemRow[] {
  const w = fold(q).replace(/ /g, "");
  if (!w) return rows;
  const score = (r: ItemRow) => { const n = fold(r.it.name).replace(/ /g, ""); return n === w ? 0 : n.startsWith(w) ? 1 : n.includes(w) ? 2 : 3; };
  return rows.map((r) => ({ r, s: score(r) })).sort((a, b) => a.s - b.s).map((x) => x.r);
}

// ---------------------------------------------------------------- places
export interface PlaceRow { place: Place; shops: number[]; items: number }
let placeCache: { d: ShopData; rows: PlaceRow[] } | null = null;
/** every place with a shop, by system then name */
export function placeRows(d: ShopData): PlaceRow[] {
  if (placeCache?.d === d) return placeCache.rows;
  const m = new Map<string, { shops: Set<number>; items: number }>();
  for (const it of d.items) {
    const seen = new Set<string>();
    for (const s of it.sales) {
      const at = d.shops[s.shop].at, e = m.get(at) ?? { shops: new Set<number>(), items: 0 };
      e.shops.add(s.shop);
      if (!seen.has(at)) { seen.add(at); e.items++; }
      m.set(at, e);
    }
  }
  const rank = (s: string) => { const i = (SYSTEMS as readonly string[]).indexOf(s); return i < 0 ? 9 : i; };
  const rows = [...m].map(([id, e]) => ({ place: d.places.get(id)!, items: e.items, shops: [...e.shops].sort((a, b) => d.shops[a].name.localeCompare(d.shops[b].name)) }))
    .sort((a, b) => rank(a.place.sys) - rank(b.place.sys) || a.place.name.localeCompare(b.place.name));
  placeCache = { d, rows };
  return rows;
}
export interface Stock { it: Item; sale: Sale; /** nobody reports it cheaper anywhere */ best: boolean }
/** what a place sells, by name; `shop` keeps one shop */
export function stockOf(d: ShopData, at: string, shop: number | null = null): Stock[] {
  return d.items.flatMap((it) => it.sales.filter((s) => d.shops[s.shop].at === at && (shop === null || s.shop === shop)).map((sale) => ({ it, sale, best: sale.price === it.sales[0].price })));
}

// ---------------------------------------------------------------- shopping list
export type Want = [id: string, n: number];
export const MAX_WANT = 25, MAX_N = 999;
export const addWant = (l: readonly Want[], id: string, n = 1): Want[] =>
  (l.some((w) => w[0] === id) ? l.map((w): Want => (w[0] === id ? [id, Math.min(MAX_N, w[1] + n)] : w)) : l.length < MAX_WANT ? [...l, [id, n]] : [...l]);
export const setWant = (l: readonly Want[], id: string, n: number): Want[] =>
  (n < 1 ? l.filter((w) => w[0] !== id) : l.map((w): Want => (w[0] === id ? [id, Math.min(MAX_N, Math.round(n))] : w)));
export const listText = (l: readonly Want[]): string => l.map(([id, n]) => (n === 1 ? id : `${id}:${n}`)).join(",");
/** "i12:3,v40" (bad parts and repeats dropped) */
export function parseList(v: unknown): Want[] {
  const out: Want[] = [];
  for (const part of typeof v === "string" ? v.split(",") : []) {
    const m = /^([ivr]\d{1,7})(?::(\d{1,3}))?$/.exec(part.trim());
    const n = m?.[2] ? Number(m[2]) : 1;
    if (m && n > 0 && out.length < MAX_WANT && !out.some((w) => w[0] === m[1])) out.push([m[1], n]);
  }
  return out;
}

export type Aim = "stops" | "price";
export interface Buy { it: Item; n: number; sale: Sale }
export interface Stop { place: Place; buys: Buy[]; cost: number }
export interface Plan { stops: Stop[]; total: number; /** on the list, but no shop in the systems asked sells it */ unsold: Item[]; /** false: too many ways to try them all */ exact: boolean }

/** most choices tried before the best so far is taken */
const BUDGET = 200_000;
/**
 * Where to buy a list. "stops": the fewest places that sell all of it, and of those the cheapest. "price": everything
 * where it is cheapest. A place is a whole landing zone or station, however many shops it has.
 */
export function planList(d: ShopData, list: readonly Want[], o: { aim: Aim; sys?: readonly string[]; fresh?: boolean; budget?: number }): Plan {
  const want = list.flatMap(([id, n]) => { const it = d.byId.get(id); return it ? [{ it, n }] : []; }).slice(0, MAX_WANT);
  const unsold: Item[] = [], need: { it: Item; n: number; at: Map<string, Sale> }[] = [];
  for (const w of want) {
    const at = new Map<string, Sale>(); // sales are cheapest first: the first one at a place is its best
    for (const s of w.it.sales) {
      const p = d.shops[s.shop].at;
      if (!at.has(p) && inSystems(d, s, o.sys ?? []) && !(o.fresh && isOldSale(s))) at.set(p, s);
    }
    if (at.size) need.push({ ...w, at }); else unsold.push(w.it);
  }
  if (!need.length) return { stops: [], total: 0, unsold, exact: true };

  const pick = (places: readonly string[]) => need.map((w) => {
    let p = "", s: Sale | undefined;
    for (const x of places) { const y = w.at.get(x); if (y && (!s || y.price < s.price)) { s = y; p = x; } }
    return { w, p, s: s! };
  });
  const costOf = (places: readonly string[]) => pick(places).reduce((a, b) => a + b.s.price * b.w.n, 0);
  let places: string[], exact = true;

  if (o.aim === "price") {
    // where several places share the lowest price, one already on the way
    places = [];
    for (const w of [...need].sort((a, b) => a.at.size - b.at.size)) {
      const low = Math.min(...[...w.at.values()].map((s) => s.price)), tied = [...w.at].filter(([, s]) => s.price === low).map(([p]) => p);
      if (!tied.some((p) => places.includes(p))) places.push(tied[0]);
    }
  } else {
    // greedy first: an answer to beat, and the one kept when the search runs out of budget
    let left = need.slice();
    places = [];
    while (left.length) {
      const n = new Map<string, number>();
      for (const w of left) for (const p of w.at.keys()) n.set(p, (n.get(p) ?? 0) + 1);
      const top = [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
      places.push(top);
      left = left.filter((w) => !w.at.has(top));
    }
    // then every set of k places, k = 1, 2, ...: branch on the open item sold in the fewest places
    let tries = o.budget ?? BUDGET, found: string[] | null = null, cost = Infinity;
    const order = [...need].sort((a, b) => a.at.size - b.at.size);
    const walk = (chosen: string[], k: number) => {
      if (tries-- <= 0) return;
      const open = order.find((w) => !chosen.some((p) => w.at.has(p)));
      if (!open) { const c = costOf(chosen); if (c < cost) { cost = c; found = [...chosen]; } return; }
      if (chosen.length < k) for (const p of open.at.keys()) walk([...chosen, p], k);
    };
    for (let k = 1; k <= places.length && !found && tries > 0; k++) walk([], k);
    exact = tries > 0;
    if (found && (exact || (found as string[]).length < places.length || cost < costOf(places))) places = found;
  }
  const stops = new Map<string, Stop>();
  for (const { w, p, s } of pick(places)) {
    const e = stops.get(p) ?? { place: d.places.get(p)!, buys: [], cost: 0 };
    e.buys.push({ it: w.it, n: w.n, sale: s });
    e.cost += s.price * w.n;
    stops.set(p, e);
  }
  return { stops: [...stops.values()], total: [...stops.values()].reduce((a, s) => a + s.cost, 0), unsold, exact };
}

/** stops in the order of the shortest way round, starting at any of them. Up to 7 tried in full, more by nearest next. */
export function orderStops(stops: readonly Stop[], dist: (a: string, b: string) => number | undefined): { stops: Stop[]; metres: number | null } {
  const far = 1e15, n = stops.length, D = stops.map((a) => stops.map((b) => dist(a.place.id, b.place.id) ?? far));
  let best: number[] = stops.map((_, i) => i), len = Infinity;
  const length = (o: number[]) => o.slice(1).reduce((a, x, i) => a + D[o[i]][x], 0);
  if (n <= 7) {
    const walk = (o: number[], l: number) => {
      if (l >= len) return;
      if (o.length === n) { best = o; len = l; return; }
      for (let i = 0; i < n; i++) if (!o.includes(i)) walk([...o, i], l + (o.length ? D[o[o.length - 1]][i] : 0));
    };
    walk([], 0);
  } else {
    for (let s = 0; s < n; s++) {
      const o = [s];
      while (o.length < n) { const a = o[o.length - 1]; let b = -1; for (let i = 0; i < n; i++) if (!o.includes(i) && (b < 0 || D[a][i] < D[a][b])) b = i; o.push(b); }
      const l = length(o);
      if (l < len) { best = o; len = l; }
    }
  }
  const total = length(best);
  return { stops: best.map((i) => stops[i]), metres: total < far ? total : null };
}

// ---------------------------------------------------------------- link state
export type Tab = "items" | "places" | "list" | "refineries";
export const TABS: readonly Tab[] = ["items", "places", "list", "refineries"];
export interface State {
  tab: Tab; q: string; sec: string[]; sys: string[];
  /** open item; place shown; shop of that place (its name) */
  i: string; p: string; shop: string;
  /** list: what the stops are chosen for, leave old reports out */
  aim: Aim; fresh: boolean;
  /** refineries: the ore (UEX's name) */
  ore: string;
  /** a list that came with the link; "" = the browser's own */
  list: string;
}
export const DEFAULT: State = { tab: "items", q: "", sec: [], sys: [], i: "", p: "", shop: "", aim: "stops", fresh: false, ore: "", list: "" };
const few = (v: string | null, of: readonly string[]) => { const w = (v ?? "").toLowerCase().split(",").map((x) => x.trim()); return of.filter((x) => w.includes(x.toLowerCase())); };
const text = (v: string | null, n: number) => (v ?? "").trim().slice(0, n);

export function parseState(search: string): State {
  const q = new URLSearchParams(search), tab = q.get("tab") as Tab, i = text(q.get("i"), 12), p = text(q.get("p"), 96), list = listText(parseList(q.get("list")));
  return {
    tab: TABS.includes(tab) ? tab : list ? "list" : p ? "places" : "items", q: (q.get("q") ?? "").slice(0, 80), sec: few(q.get("type"), SECTIONS), sys: few(q.get("sys"), SYSTEMS),
    i: /^[ivr]\d{1,7}$/.test(i) ? i : "", p: /^[\w.-]+$/.test(p) ? p : "", shop: text(q.get("shop"), 80),
    aim: q.get("aim") === "price" ? "price" : "stops", fresh: q.get("fresh") === "1", ore: text(q.get("ore"), 60), list,
  };
}
/** defaults, and what the shown tab does not use, left out */
export function toQuery(s: State): string {
  const q = new URLSearchParams(), on = (...t: Tab[]) => t.includes(s.tab);
  if (s.tab !== DEFAULT.tab) q.set("tab", s.tab);
  if (s.q.trim() && on("items", "places")) q.set("q", s.q.trim());
  if (s.sec.length && on("items", "places")) q.set("type", s.sec.join(","));
  if (s.sys.length) q.set("sys", s.sys.join(","));
  if (s.i && on("items")) q.set("i", s.i);
  if (s.p && on("places")) q.set("p", s.p);
  if (s.p && s.shop && on("places")) q.set("shop", s.shop);
  if (s.aim !== DEFAULT.aim && on("list")) q.set("aim", s.aim);
  if (s.fresh && on("list")) q.set("fresh", "1");
  if (s.ore && on("refineries")) q.set("ore", s.ore);
  if (s.list && on("list")) q.set("list", s.list);
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}
