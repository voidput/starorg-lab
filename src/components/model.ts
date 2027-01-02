// Component tier list (components.html): every power plant, cooler, shield, quantum drive, radar and ship gun of one
// size in tiers S to D by one stat, as found and crafted at each step of the material quality range. Pure
// (tests/components.test.ts). Stats come from loadout.json and ttk.json (guns), recipe effects from blueprints.json.
// How two recipe slots on one stat combine is a reading (craftTotals in ../contracts/data.ts).
import type { Item, LoadoutData } from "../build/schema.ts";
import { craftStats, craftTotals, type BlueprintsData, type CraftStat } from "../contracts/data.ts";
import { offersOf, type Offer, type ShopsData } from "../shared/shops.ts";
import { Q_STEPS, TIERS, type Tier } from "../kit/tiers.ts";
import type { TtkGun as Gun } from "../ttkmodel.ts";

export const CATS = ["pp", "cool", "shd", "qd", "rad", "gun"] as const;
export type Cat = (typeof CATS)[number];
export const CAT_NAME: Record<Cat, string> = { pp: "Power plants", cool: "Coolers", shd: "Shields", qd: "Quantum drives", rad: "Radars", gun: "Guns" };

type Base = (it: Item, gun?: Gun) => number | null | undefined;
export interface Metric {
  id: string; label: string;
  /** column head where it stands beside the ranked stat */
  short: string;
  unit?: string; digits?: number;
  /** less is better */
  low?: boolean;
  /** recipe property that changes it */
  prop?: string;
  base: Base;
  /** shown per 1,000 EM */
  perEm?: boolean;
}
const stat = (k: string, scale = 1): Base => (it) => (it.stats?.[k] == null ? null : it.stats[k] * scale);
const HEALTH: Metric = { id: "health", label: "Component health", short: "Health", prop: "gpp_health_maxhealth", base: (it) => it.health };
/** 0 on a part that gives off EM is a gap in the records, not a silent part */
const EM: Metric = { id: "em", label: "EM signature", short: "EM", low: true, base: (it) => it.em || null };
const POWER: Metric = { id: "power", label: "Power needed", short: "Power", low: true, digits: 2, base: (it) => it.power };
const sense = (k: "ir" | "em" | "cs", name: string): Metric =>
  ({ id: `see-${k}`, label: `${name} sensitivity`, short: `Sees ${k.toUpperCase()}`, digits: 2, base: (it) => it.detect?.[k]?.s });
const gun = (f: (g: Gun) => number | null | undefined): Base => (_, g) => (g ? f(g) : null);
const PIPS = "gpp_itemresource_powergeneration", DAMAGE = "gpp_weapon_damage";

export const METRICS: Record<Cat, Metric[]> = {
  pp: [
    { id: "pips", label: "Power pips", short: "Pips", prop: PIPS, base: stat("powerOutput") },
    { id: "pips-em", label: "Pips per 1,000 EM", short: "Pips / 1k EM", digits: 2, prop: PIPS, perEm: true, base: stat("powerOutput") },
    EM, HEALTH,
  ],
  cool: [
    { id: "cooling", label: "Cooling", short: "Cooling", digits: 1, prop: "gpp_itemresource_coolantgeneration", base: stat("coolantOutput") },
    { id: "ir", label: "IR signature", short: "IR", low: true, base: (it) => it.ir || null },
    EM, POWER, HEALTH,
  ],
  shd: [
    { id: "hp", label: "Shield strength", short: "Shield", prop: "gpp_shield_maxhealth", base: stat("MaxShieldHealth") },
    { id: "regen", label: "Regen per second", short: "Regen / s", base: stat("MaxShieldRegen") },
    { id: "delay", label: "Delay after a hit", short: "Hit delay", unit: "s", digits: 1, low: true, base: stat("DamagedRegenDelay") },
    { id: "down", label: "Delay once down", short: "Down delay", unit: "s", digits: 1, low: true, base: stat("DownedRegenDelay") },
    EM, POWER, HEALTH,
  ],
  qd: [
    { id: "speed", label: "Quantum speed", short: "Speed", unit: "Mm/s", digits: 1, prop: "gpp_quantum_speed", base: stat("driveSpeed", 1e-6) },
    { id: "fuel", label: "Fuel requirement", short: "Fuel", digits: 4, low: true, prop: "gpp_quantum_fuelrequirement", base: stat("quantumFuelRequirement") },
    { id: "spool", label: "Spool time", short: "Spool", unit: "s", digits: 1, low: true, base: stat("spoolUpTime") },
    { id: "cooldown", label: "Cooldown", short: "Cooldown", unit: "s", digits: 1, low: true, base: stat("cooldownTime") },
    EM, HEALTH,
  ],
  // sensitivity is the same for nearly every radar of a size, so it does not lead
  rad: [EM, POWER, HEALTH, sense("ir", "IR"), sense("em", "EM"), sense("cs", "Cross-section")],
  gun: [
    { id: "sustained", label: "Sustained DPS", short: "Sustained", prop: DAMAGE, base: gun((g) => g.sustained) },
    { id: "burst", label: "Burst DPS", short: "Burst", prop: DAMAGE, base: gun((g) => g.dps) },
    { id: "alpha", label: "Damage per shot", short: "Per shot", digits: 1, prop: DAMAGE, base: gun((g) => Object.values(g.dmg ?? {}).reduce<number>((a, b) => a + (b ?? 0), 0)) },
    { id: "range", label: "Range", short: "Range", unit: "m", base: gun((g) => g.range) },
    { id: "velocity", label: "Projectile speed", short: "Velocity", unit: "m/s", base: gun((g) => g.speed) },
    EM, HEALTH,
  ],
};
export const metricOf = (cat: Cat, id: string): Metric => METRICS[cat].find((m) => m.id === id) ?? METRICS[cat][0];

/** cheapest price of a row; filled in by rowsOf, as it is no stat of the part */
export const PRICE: Metric = { id: "price", label: "Shop price", short: "Price", low: true, base: () => null };
for (const c of CATS) METRICS[c].push(PRICE);

/** recipe effects by blueprint key (an item's pool.craft) */
export interface Recipe { id: string; stats: CraftStat[] }
export type Recipes = ReadonlyMap<string, Recipe>;
export function recipesOf(d: BlueprintsData | null): Recipes {
  const out = new Map<string, Recipe>();
  for (const r of d && Array.isArray(d.rows) ? d.rows : []) if (r.k) out.set(r.k, { id: r.id, stats: craftStats(d!, r) });
  return out;
}

const clean = (v: number) => +v.toFixed(6);
/** value of a stat with every material at quality `q`; null quality = as found; null = no value (or no recipe) */
export function valueAt(m: Metric, it: Item, g: Gun | undefined, recipe: Recipe | undefined, q: number | null): number | null {
  let v = m.base(it, g);
  if (v == null || !Number.isFinite(v)) return null;
  if (q != null) {
    if (!recipe) return null;
    for (const t of m.prop ? craftTotals(recipe.stats.filter((s) => s.prop === m.prop), () => q) : []) {
      if (t.value == null) return null;
      v = t.kind === 1 ? v + t.value : v * t.value;
    }
  }
  if (m.perEm) { if (!it.em) return null; v = (v / it.em) * 1000; }
  return clean(v);
}

export interface Row {
  key: string; name: string; item: Item; gun?: Gun; recipe?: Recipe;
  /** shops selling it or one of its paints, cheapest first */
  offers: Offer[];
  base: number;
  /** value at each of Q_STEPS; null = no recipe */
  at: (number | null)[];
  /** every stat of the category at the quality asked for (as found where it cannot be crafted) */
  all: Record<string, number | null>;
  rank: number; tier: Tier;
}
export interface Query { cat: Cat; size: number; metric: string; q: number | null; craftable?: boolean; sold?: boolean }
export interface Db { loadout: LoadoutData; guns: ReadonlyMap<string, Gun>; recipes: Recipes; shops?: ShopsData | null }

/** parts a player can come by: sold, looted, crafted or fitted to a ship; raw record names and test parts are not */
const usable = (db: Db, it: Item) => !!it.pool && (Object.keys(it.pool).length > 0 || !!db.shops?.items[it.id]) && it.name !== it.id && !/_/.test(it.name);
const itemsOf = (db: Db, cat: Cat): Item[] => {
  const l = db.loadout.items?.[cat];
  return (Array.isArray(l) ? l : []).filter((it) => usable(db, it) && (cat !== "gun" || db.guns.has(it.id)));
};
export const sizesOf = (db: Db, cat: Cat): number[] =>
  [...new Set(itemsOf(db, cat).map((i) => i.size).filter((z): z is number => z != null))].sort((a, b) => a - b);
/** the size asked for, else the nearest one the category has */
export const nearSize = (sizes: number[], z: number): number =>
  sizes.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a), sizes[0] ?? z);

export function rowsOf(db: Db, o: Query): { rows: Row[]; unranked: number } {
  const m = metricOf(o.cat, o.metric), seen = new Map<string, Row>();
  let unranked = 0;
  for (const it of itemsOf(db, o.cat)) {
    if (it.size !== o.size) continue;
    const g = db.guns.get(it.id), recipe = it.pool.craft ? db.recipes.get(it.pool.craft) : undefined;
    if (o.craftable && !recipe) continue;
    const base = valueAt(m, it, g, recipe, null);
    if (base == null && m !== PRICE) { unranked++; continue; }
    const at = Q_STEPS.map((q) => valueAt(m, it, g, recipe, q));
    const all = Object.fromEntries(METRICS[o.cat].map((x) => [x.id, valueAt(x, it, g, recipe, recipe ? o.q : null)]));
    // a paint of the same part ("Hazard-Zone") is the same row
    const name = it.name.replace(/\s*"[^"]*"/g, "");
    const key = [name, base, at.join(), Object.values(all).join()].join("|"), had = seen.get(key);
    const offers = offersOf(db.shops, db.shops?.items[it.id]);
    if (had) {
      had.offers = [...had.offers, ...offers].sort((a, b) => a.price - b.price);
      if (had.item.name !== name && it.name === name) Object.assign(had, { item: it, gun: g, recipe });
      continue;
    }
    seen.set(key, { key, name, item: it, gun: g, recipe, offers, base: base ?? 0, at, all, rank: all[m.id] ?? base ?? 0, tier: "S" });
  }
  const found: Row[] = [];
  for (const r of seen.values()) {
    const price = r.offers[0]?.price ?? null;
    r.all.price = price;
    if (o.sold && price == null) continue;
    if (m === PRICE) {
      if (price == null) { unranked++; continue; }
      r.base = r.rank = price;
    }
    found.push(r);
  }
  // equal parts: the quieter one first
  const rows = found.sort((a, b) => (m.low ? a.rank - b.rank : b.rank - a.rank) || (a.item.em || Infinity) - (b.item.em || Infinity) || a.name.localeCompare(b.name));
  // the different values of this size, best first, in five equal parts
  const vals = [...new Set(rows.map((r) => r.rank))];
  for (const r of rows) r.tier = TIERS[Math.floor((vals.indexOf(r.rank) * TIERS.length) / vals.length)];
  return { rows, unranked };
}

/** best value of each stat among the rows; null where all are the same */
export function bestOf(cat: Cat, rows: Row[]): Record<string, number | null> {
  return Object.fromEntries(METRICS[cat].map((m) => {
    const v = rows.map((r) => r.all[m.id]).filter((x): x is number => x != null);
    return [m.id, new Set(v).size > 1 ? (m.low ? Math.min(...v) : Math.max(...v)) : null];
  }));
}

export const show = (v: number | null | undefined, m: Metric): string =>
  (v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: m.digits ?? 0 }) + (m.unit ? ` ${m.unit}` : ""));

// ---------------------------------------------------------------- link state
export const RANKS = ["found", ...Q_STEPS.map(String)];
export interface State { channel: string; cat: Cat; size: number; by: string; rank: string; craftable: boolean; sold: boolean }
export const DEFAULT: State = { channel: "live", cat: "pp", size: 1, by: "pips", rank: "1000", craftable: false, sold: false };
export function parseState(search: string): State {
  const q = new URLSearchParams(search);
  const cat = CATS.find((c) => c === q.get("type")) ?? DEFAULT.cat, size = q.get("size") ?? "";
  return {
    channel: (q.get("channel") ?? "").trim().toLowerCase() || DEFAULT.channel, cat,
    size: /^\d{1,2}$/.test(size) ? Number(size) : DEFAULT.size,
    by: metricOf(cat, q.get("by") ?? "").id,
    rank: RANKS.find((r) => r === q.get("q")) ?? DEFAULT.rank, craftable: q.get("craft") === "1", sold: q.get("sold") === "1",
  };
}
/** defaults left out */
export function toQuery(s: State): string {
  const q = new URLSearchParams();
  if (s.channel !== DEFAULT.channel) q.set("channel", s.channel);
  if (s.cat !== DEFAULT.cat) q.set("type", s.cat);
  if (s.size !== DEFAULT.size) q.set("size", String(s.size));
  if (s.by !== METRICS[s.cat][0].id) q.set("by", s.by);
  if (s.rank !== DEFAULT.rank) q.set("q", s.rank);
  if (s.craftable) q.set("craft", "1");
  if (s.sold) q.set("sold", "1");
  return q.toString();
}
