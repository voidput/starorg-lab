// Ship ranking (ranking.html), pure part: one row per ship of public/ttk(-ptu).json, its stock build only.
// Phase 1 of docs/plans/specs/ship-ranking-and-patch-diff.md: offence + defence columns, filters, sort, URL state.
// No DOM, no React: tests/ranking.test.ts runs it in node. DPS comes from the same functions as the TTK Ships table
// (stockVolleys / burstDps / sustainedDps), effective HP from ../ttkmodel.ts (fresh, hit) at the TTK page defaults.
import { burstDps, fresh, hit, sustainedDps, type DmgType, type TtkData, type TtkShip } from "../ttkmodel.ts";
import { opts, ST_DEFAULT, stockVolleys, type GunSet, type St } from "../ttk/state.ts";
import { compareNullsLast, type SortDir, type SortValue } from "../ui/sort.ts";

export type { GunSet };
export const GUN_SETS: GunSet[] = ["pilot", "crewed", "all"];

export interface RankRow {
  id: string; name: string; size: number | null; role: string; crew: number | null;
  /** guns of the chosen set (count, "2× S3 + 1× S2", full names) */
  guns: number; gunsTxt: string; gunList: string;
  missiles: number; missileList: string;
  /** null = no gun of the set on this ship */
  burst: number | null; sus: number | null;
  shield: number; faces: number; regen: number; armor: number; hull: number | null;
  total: number;
  ehpP: number | null; ehpE: number | null;
}

// ---- effective HP (model choice) ----
/** Hits per run: each hit is the ship's summed pools / EFF_STEPS, small enough that hit size moves the result < 0.1 %. */
export const EFF_STEPS = 2000;
/** TTK page defaults (ST_DEFAULT) for this ship, regen off, no AI bonus, no generator out. Same code path as the TTK page. */
export function effOpts(d: TtkData, s: TtkShip) {
  const st = { ...ST_DEFAULT, hull: {}, channel: d.channel, ship: s.name, builds: [] } as St;
  return { ...opts({ [d.channel]: d }, st), regen: false };
}
/** Raw damage of one type a stream of hits must fire to take the hull to 0: shield, armour pool and hull through the
 *  TTK model at its defaults, deflection left out (no hit bounces), regen off. null = no hull HP in the data. */
export function effHp(d: TtkData, s: TtkShip, t: DmgType): number | null {
  const o = effOpts(d, s);
  if (!(o.hull && o.hull > 0)) return null;
  const bare: TtkShip = { ...s, armor: { ...s.armor, deflection: {} } };
  const st = fresh(bare, o);
  const h = (st.shield + st.armor + st.hull) / EFF_STEPS;
  let fired = 0, bared = st.shield <= 0 && st.armor <= 0;
  // the last hit counts whole: at most one step (1 / EFF_STEPS of the pools) over
  const shot = { [t]: h };
  for (let i = 0; i < EFF_STEPS * 50 && st.hull > 0; i++) {
    const was = st.hull;
    hit(bare, d.shieldRules, st, shot, o);
    fired += h;
    // shield and armour gone before this hit: every hit left takes the same off the hull, so count them instead
    if (bared && st.hull > 0 && was > st.hull) return fired + Math.ceil(st.hull / (was - st.hull) - 1e-9) * h;
    bared = st.shield <= 0 && st.armor <= 0;
  }
  return st.hull > 0 ? null : fired;
}
const EFF = new WeakMap<TtkData, Map<string, [number | null, number | null]>>();
function effOf(d: TtkData, s: TtkShip): [number | null, number | null] {
  let m = EFF.get(d);
  if (!m) { m = new Map(); EFF.set(d, m); }
  let v = m.get(s.id);
  if (!v) { v = [effHp(d, s, "physical"), effHp(d, s, "energy")]; m.set(s.id, v); }
  return v;
}

/** Works out every ship's effective HP ahead of buildRows, in slices of a few ms, so the page answers meanwhile (all at
 *  once it holds a phone up for a second). Stops when `signal` is aborted. */
export async function warmRows(d: TtkData, signal?: AbortSignal): Promise<void> {
  let from = performance.now();
  for (const s of Array.isArray(d?.ships) ? d.ships : []) {
    effOf(d, s);
    if (performance.now() - from < 12) continue;
    await new Promise((r) => setTimeout(r));
    if (signal?.aborted) return;
    from = performance.now();
  }
}

/** One row per ship of the data set, guns counted from `set`. */
export function buildRows(d: TtkData, set: GunSet): RankRow[] {
  const ships = Array.isArray(d?.ships) ? d.ships : [];
  const mis = new Map((Array.isArray(d?.missiles) ? d.missiles : []).map((m) => [m.id, m.name]));
  return ships.map((s): RankRow => {
    const vs = stockVolleys(d, s, set);
    const n = vs.reduce((a, v) => a + v.count, 0);
    const ms = Array.isArray(s.missiles) ? s.missiles : [];
    const [ehpP, ehpE] = effOf(d, s);
    const hull = s.hull != null && s.hull > 0 ? s.hull : null;
    return {
      id: s.id, name: s.name, size: s.size ?? null, role: s.role ?? "", crew: s.crew ?? null,
      guns: n,
      gunsTxt: vs.map((v) => `${v.count}× S${v.gun.size}`).join(" + "),
      gunList: vs.map((v) => `${v.count}× ${v.gun.name}`).join(", "),
      missiles: ms.reduce((a, m) => a + m.count, 0),
      missileList: ms.map((m) => `${m.count}× ${mis.get(m.id) ?? m.id}`).join(", "),
      burst: n ? burstDps(vs) : null, sus: n ? sustainedDps(vs) : null,
      shield: s.shield.hp, faces: s.shield.faces, regen: s.shield.regen, armor: s.armor.hp, hull,
      total: s.shield.hp + s.armor.hp + (hull ?? 0),
      ehpP, ehpE,
    };
  });
}

// ---- columns: what each one sorts by, its group, and whether it is game data or a model choice ----
export type ColGroup = "id" | "off" | "def";
export const GROUPS: { id: Exclude<ColGroup, "id">; label: string }[] = [{ id: "off", label: "Offence" }, { id: "def", label: "Defence" }];
export interface ColDef { key: string; group: ColGroup; kind: "data" | "model"; sort: (r: RankRow) => SortValue; text?: boolean }
export const COLS: ColDef[] = [
  { key: "name", group: "id", kind: "data", sort: (r) => r.name, text: true },
  { key: "size", group: "id", kind: "data", sort: (r) => r.size },
  { key: "role", group: "id", kind: "data", sort: (r) => r.role || null, text: true },
  { key: "crew", group: "id", kind: "data", sort: (r) => r.crew },
  { key: "burst", group: "off", kind: "model", sort: (r) => r.burst },
  { key: "sus", group: "off", kind: "model", sort: (r) => r.sus },
  { key: "guns", group: "off", kind: "data", sort: (r) => (r.guns ? r.guns : null) },
  { key: "mis", group: "off", kind: "data", sort: (r) => (r.missiles ? r.missiles : null) },
  { key: "shield", group: "def", kind: "data", sort: (r) => r.shield },
  { key: "regen", group: "def", kind: "data", sort: (r) => r.regen },
  { key: "armor", group: "def", kind: "data", sort: (r) => r.armor },
  { key: "hull", group: "def", kind: "data", sort: (r) => r.hull },
  { key: "total", group: "def", kind: "model", sort: (r) => r.total },
  { key: "ehpP", group: "def", kind: "model", sort: (r) => r.ehpP },
  { key: "ehpE", group: "def", kind: "model", sort: (r) => r.ehpE },
];
export const colDef = (key: string) => COLS.find((c) => c.key === key);
/** visible columns for the chosen groups (identity columns always) */
export const visibleCols = (groups: string[]) => COLS.filter((c) => c.group === "id" || groups.includes(c.group));

/** Rows by one column; empty values (no guns, no hull) stay at the bottom both ways, ties by name. */
export function sortRows(rows: RankRow[], key: string, dir: SortDir): RankRow[] {
  const c = colDef(key) ?? colDef(DEFAULT.sort)!;
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => compareNullsLast(c.sort(a), c.sort(b), dir) || a.name.localeCompare(b.name));
}

export interface Filters { q: string; sizes: number[]; role: string; armed: boolean }
/** Name / role search (every word), size set, one role, ships with at least one gun of the set. */
export function filterRows(rows: RankRow[], f: Filters): RankRow[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (Array.isArray(rows) ? rows : []).filter((r) => {
    if (f.sizes.length && (r.size == null || !f.sizes.includes(r.size))) return false;
    if (f.role && r.role !== f.role) return false;
    if (f.armed && !r.guns) return false;
    const hay = `${r.name} ${r.role}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// ---- page state in the URL (defaults left out) + the localStorage part ----
export const LS_KEY = "lab:ranking:v1";
export interface RankState extends Filters { channel: string; sort: string; dir: SortDir; cols: string[]; guns: GunSet }
export const DEFAULT: RankState = { channel: "live", sort: "sus", dir: -1, q: "", sizes: [], role: "", armed: false, cols: ["off", "def"], guns: "crewed" };
/** what localStorage keeps (the URL wins over it) */
export interface Saved { cols?: string[]; guns?: string }

const GROUP_IDS = GROUPS.map((g) => g.id) as string[];
const cleanCols = (v: unknown): string[] | null => {
  if (!Array.isArray(v)) return null;
  const c = GROUP_IDS.filter((g) => v.includes(g));
  return c.length ? c : null;
};
const cleanGuns = (v: unknown): GunSet | null => (GUN_SETS.includes(v as GunSet) ? (v as GunSet) : null);

/** Page state from a query string, then what this browser saved (column groups, gun set), then the defaults. */
export function parseState(search: string, saved: Saved = {}): RankState {
  const q = new URLSearchParams(search);
  const list = (k: string) => (q.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const sort = q.get("sort");
  return {
    channel: q.get("channel") || DEFAULT.channel,
    sort: sort && colDef(sort) ? sort : DEFAULT.sort,
    dir: q.get("dir") === "asc" ? 1 : q.get("dir") === "desc" ? -1 : DEFAULT.dir,
    q: q.get("q") ?? "",
    sizes: [...new Set(list("size").map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b),
    role: q.get("role") ?? "",
    armed: q.get("armed") === "1",
    cols: (q.has("cols") ? cleanCols(list("cols")) : null) ?? cleanCols(saved.cols) ?? DEFAULT.cols,
    guns: cleanGuns(q.get("guns")) ?? cleanGuns(saved.guns) ?? DEFAULT.guns,
  };
}

/** Query string for a state ("" at the defaults). Channel key `channel`, left out for LIVE like TTK. */
export function toQuery(st: RankState): string {
  const q = new URLSearchParams();
  if (st.channel !== "live") q.set("channel", st.channel);
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir > 0 ? "asc" : "desc");
  if (st.sizes.length) q.set("size", st.sizes.join(","));
  if (st.role) q.set("role", st.role);
  if (st.q.trim()) q.set("q", st.q.trim());
  if (st.armed) q.set("armed", "1");
  const cols = GROUP_IDS.filter((g) => st.cols.includes(g));
  if (cols.join(",") !== DEFAULT.cols.join(",")) q.set("cols", cols.join(","));
  if (st.guns !== DEFAULT.guns) q.set("guns", st.guns);
  return q.toString().replace(/%2C/g, ",");
}

/** Links a row opens, in the one form every page reads: ?ship=<id>[&channel=ptu]. */
export function shipLinks(id: string, channel: string) {
  const q = `?ship=${encodeURIComponent(id)}${channel !== "live" ? `&channel=${encodeURIComponent(channel)}` : ""}`;
  return { ttk: `./ttk.html${q}`, fire: `./fire.html${q}` };
}
