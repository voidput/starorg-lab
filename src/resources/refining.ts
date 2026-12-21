// Refinery yield bonuses (public/resources-uex.json from scripts/build_refineries.py) and the Refining tab's pure
// parts: the ore x refinery matrix, an ore's refineries best first, a refinery's ores best first, the joins to the
// page's resources and the UEX method ratings beside the game's words. Every number here is player-reported to UEX
// Corp, not game data: the bonus a refinery gives an ore is worked out on the game servers. No DOM: node tests import
// this. Guide: docs/mining-and-resources.md.
import { findResource, type Method, type ResourcesData } from "./data.ts";

export interface Station {
  /** slug for links (`ref=`) */
  k: string;
  n: string;
  s: string;
  /** location id on the Map page, when the name resolved */
  at: string | null;
}
/** [station index, bonus in % (whole number), date it was last confirmed (YYYY-MM-DD) or null] */
export type Bonus = [station: number, value: number, date: string | null];
export interface UexOre {
  /** UEX's name for the ore */
  u: string;
  /** the raw resource of resources.json it matched at bake time (null: none) */
  r: string | null;
  /** best first */
  rows: Bonus[];
}
export interface UexMethod { name: string; code?: string; y: number | null; c: number | null; s: number | null }
export interface RefineryData {
  source: string; url: string; fetched: string | null;
  span: [string, string] | null;
  stations: Station[]; ores: UexOre[]; unmatched: string[]; methods: UexMethod[];
}

export function isRefineryData(j: unknown): j is RefineryData {
  const d = j as RefineryData | null;
  return !!d && typeof d === "object" && Array.isArray(d.stations) && Array.isArray(d.ores) && typeof d.source === "string";
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const rating = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** the file as the page reads it: every field the tabs use checked, bad entries dropped (a station index that no
 *  longer exists, a row that is not [index, number, date], a method without a name), wrong-typed scalars nulled.
 *  null when the file is not refinery data at all. A partly broken file then shows what is sound. */
export function normalizeRefineryData(j: unknown): RefineryData | null {
  if (!isRefineryData(j)) return null;
  const stations = j.stations.filter((s): s is Station => obj(s) && str(s.k) && str(s.n) && typeof s.s === "string")
    .map((s) => ({ k: s.k, n: s.n, s: s.s, at: str(s.at) ? s.at : null }));
  // station indexes point into the original list: re-map them to the kept one
  const keep = new Map<number, number>();
  j.stations.forEach((s, i) => { const at = stations.findIndex((x) => obj(s) && x.k === s.k); if (at >= 0 && !keep.has(i)) keep.set(i, at); });
  const ores: UexOre[] = j.ores.filter((o): o is UexOre => obj(o) && str(o.u)).map((o) => ({
    u: o.u, r: str(o.r) ? o.r : null,
    rows: (Array.isArray(o.rows) ? o.rows : [])
      .filter((r): r is Bonus => Array.isArray(r) && Number.isInteger(r[0]) && keep.has(r[0] as number) && typeof r[1] === "number" && Number.isFinite(r[1]))
      .map((r) => [keep.get(r[0])!, r[1], typeof r[2] === "string" && DAY.test(r[2]) ? r[2] : null] as Bonus),
  }));
  const methods: UexMethod[] = (Array.isArray(j.methods) ? j.methods : []).filter((m): m is UexMethod => obj(m) && str(m.name))
    .map((m) => ({ name: m.name, code: str(m.code) ? m.code : undefined, y: rating(m.y), c: rating(m.c), s: rating(m.s) }));
  const span = Array.isArray(j.span) && j.span.length === 2 && j.span.every((x) => typeof x === "string" && DAY.test(x)) ? j.span as [string, string] : null;
  return {
    source: j.source, url: typeof j.url === "string" && j.url.startsWith("https://") ? j.url : "https://uexcorp.space",
    fetched: typeof j.fetched === "string" ? j.fetched : null, span, stations, ores,
    unmatched: Array.isArray(j.unmatched) ? j.unmatched.filter(str) : [], methods,
  };
}

/** "2026-12-21T00:35:54Z" -> "2026-12-21"; null stays null */
export const dayOf = (iso: string | null | undefined): string | null => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);
/** "+8 %", "-5 %", "0 %" */
export const bonusText = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} %`;
/** a station as "Nyx Gateway · Pyro" */
export const stationLabel = (s: Station): string => `${s.n} · ${s.s}`;

/** an ore as the page shows it: the channel's resource when the baked id resolves there, else UEX's own name */
export interface OreEntry {
  /** link key: the resource id, else UEX's name */
  key: string;
  name: string;
  /** resource id in the shown channel (null: no match, listed as unmatched) */
  res: string | null;
  uex: string;
  rows: Bonus[];
}

const SYS_ORDER = ["Stanton", "Pyro", "Nyx"];

export function oreEntries(u: RefineryData, d: ResourcesData | null): OreEntry[] {
  return (Array.isArray(u.ores) ? u.ores : []).map((o) => {
    const r = o.r && d ? findResource(d, o.r) : undefined;
    return { key: r?.id ?? o.u, name: r?.name ?? o.u, res: r?.id ?? null, uex: o.u, rows: Array.isArray(o.rows) ? o.rows : [] };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** UEX ore names that match no resource of the shown channel (the baker's list plus any the channel lacks) */
export const unmatchedOres = (ores: OreEntry[]): string[] => ores.filter((o) => !o.res).map((o) => o.uex);

/** stations by system (Stanton, Pyro, Nyx), then name; with their index into u.stations */
export function stationOrder(u: RefineryData): { i: number; s: Station }[] {
  return u.stations.map((s, i) => ({ i, s }))
    .sort((a, b) => (SYS_ORDER.indexOf(a.s.s) - SYS_ORDER.indexOf(b.s.s)) || a.s.n.localeCompare(b.s.n));
}

export const findOre = (ores: OreEntry[], key: string): OreEntry | undefined => {
  const x = key.trim().toLowerCase();
  return x ? ores.find((o) => o.key.toLowerCase() === x) ?? ores.find((o) => o.uex.toLowerCase() === x || o.res?.toLowerCase() === x) : undefined;
};
export const findStation = (u: RefineryData, k: string): number => u.stations.findIndex((s) => s.k === k.trim().toLowerCase());

export interface Ranked { station: Station; i: number; value: number; date: string | null }
/** an ore's refineries, best bonus first (name breaks ties) */
export function rankForOre(u: RefineryData, o: OreEntry): Ranked[] {
  return o.rows.filter((r) => u.stations[r[0]])
    .map((r) => ({ station: u.stations[r[0]], i: r[0], value: r[1], date: r[2] }))
    .sort((a, b) => b.value - a.value || a.station.n.localeCompare(b.station.n) || a.station.s.localeCompare(b.station.s));
}
/** the best refineries for a resource id (a raw ore), or for each raw form of a refined one; [] when UEX has none */
export function bestFor(u: RefineryData | null, ores: OreEntry[], resId: string, n = 3): Ranked[] {
  if (!u) return [];
  const o = ores.find((x) => x.res === resId);
  return o ? rankForOre(u, o).slice(0, n) : [];
}

export interface OreAt { ore: OreEntry; value: number; date: string | null }
/** a refinery's ores, best bonus first */
export function oresAt(ores: OreEntry[], station: number): OreAt[] {
  const out: OreAt[] = [];
  for (const o of ores) {
    const r = o.rows.find((x) => x[0] === station);
    if (r) out.push({ ore: o, value: r[1], date: r[2] });
  }
  return out.sort((a, b) => b.value - a.value || a.ore.name.localeCompare(b.ore.name));
}

/** matrix cell lookup: station index -> ore key -> [value, date] */
export function matrix(ores: OreEntry[]): Map<number, Map<string, [number, string | null]>> {
  const m = new Map<number, Map<string, [number, string | null]>>();
  for (const o of ores) for (const r of o.rows) {
    if (!m.has(r[0])) m.set(r[0], new Map());
    m.get(r[0])!.set(o.key, [r[1], r[2]]);
  }
  return m;
}

/** the game's yield and cost rating ranks (1 low .. 3 high) beside UEX's for one method: "same", "differs" or null
 *  (one not known). Time is not compared: the game ranks the nine methods' times 1-9, UEX rates speed 1-3, and how
 *  one maps onto the other is not stated anywhere. */
export function methodCheck(game: Method, uex: UexMethod | undefined): "same" | "differs" | null {
  if (!uex) return null;
  const g = Array.isArray(game.ranks) ? game.ranks : [];
  const pairs: [number | null | undefined, number | null][] = [[g[0], uex.y], [g[1], uex.c]];
  if (pairs.some(([a, b]) => a == null || b == null)) return null;
  return pairs.every(([a, b]) => a === b) ? "same" : "differs";
}
/** a method's first word, lower case: "Cormack Method" and UEX's "Cormack" are both "cormack" */
const methodCore = (n: string): string => n.trim().toLowerCase().split(/\s+/)[0] ?? "";
/** UEX's entry for a game method: the same name, else the same first word when exactly one UEX method has it */
export function uexMethod(u: RefineryData | null, name: string): UexMethod | undefined {
  const list = Array.isArray(u?.methods) ? u.methods : [];
  const exact = list.find((m) => m.name.toLowerCase() === name.trim().toLowerCase());
  if (exact) return exact;
  const core = methodCore(name);
  const same = core ? list.filter((m) => methodCore(m.name) === core) : [];
  return same.length === 1 ? same[0] : undefined;
}

/** "map.html" link to a refinery's location */
export const stationMapHref = (s: Station, channel?: string): string | null =>
  s.at ? `./map.html?channel=${channel || "live"}&sys=${s.s}&sel=${encodeURIComponent(s.at)}` : null;
