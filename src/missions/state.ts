// Missions page view state: filters, sort, open contract, channel. Lives in the URL (a link is a share) and in
// localStorage (a refresh or a later visit keeps it). Parse / serialise are pure (tests/missions_state.test.ts).
// Filter fields and their defaults are MissionFilter / MISSION_FILTER of ../contracts/data.ts.
import { MISSION_FILTER, SYSTEMS, type HasKind, type MissionFilter, type SortDir, type SystemName } from "../contracts/data.ts";

/** sortable columns (model.ts COLS has the same keys) */
export const SORT_KEYS = ["title", "giver", "type", "sys", "law", "pay", "rep", "standing", "bp", "items"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface MissionsState extends MissionFilter {
  channel: string;
  /** open contract (row id), "" none */
  m: string;
  sort: SortKey;
  dir: SortDir;
}

export const DEFAULT: MissionsState = { ...MISSION_FILTER, sys: [], has: [], channel: "live", m: "", sort: "giver", dir: "asc" };
export const LS_KEY = "lab:missions:v1";
/** what localStorage keeps: the whole view but the link-only parts (open contract, blueprint filter) */
export type Saved = Partial<Omit<MissionsState, "m" | "bp">>;

const HAS: HasKind[] = ["bp", "item", "rep"];
const ID = /^[0-9a-f-]{8,64}$/;
const CHANNEL = /^[a-z0-9-]{1,16}$/;
const MAX_TEXT = 200;

const csv = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const text = (v: unknown) => (typeof v === "string" && v.length <= MAX_TEXT ? v : undefined);
const sysList = (v: unknown): SystemName[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const low = v.map((x) => String(x).toLowerCase());
  return SYSTEMS.filter((s) => low.includes(s.toLowerCase()));
};
const hasList = (v: unknown): HasKind[] | undefined => (Array.isArray(v) ? HAS.filter((h) => v.includes(h)) : undefined);
const law = (v: unknown): MissionFilter["law"] | undefined => (v === "lawful" || v === "illegal" || v === "" ? v : undefined);
const src = (v: unknown): MissionFilter["src"] | undefined => (v === "c" || v === "b" || v === "all" ? v : undefined);
const pay = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
};
const sortKey = (v: unknown): SortKey | undefined => (SORT_KEYS.includes(v as SortKey) ? (v as SortKey) : undefined);
const dir = (v: unknown): SortDir | undefined => (v === "asc" || v === "desc" ? v : undefined);
const id = (v: unknown) => (typeof v === "string" && ID.test(v) ? v : undefined);

/** query string -> the parts of the state it sets (unknown or bad values left out) */
export function parseQuery(search: string): Partial<MissionsState> {
  const q = new URLSearchParams(search);
  const out: Partial<MissionsState> = {};
  const set = <K extends keyof MissionsState>(k: K, v: MissionsState[K] | undefined) => { if (v !== undefined) out[k] = v; };
  const ch = q.get("channel");
  if (ch && CHANNEL.test(ch)) out.channel = ch;
  for (const k of ["q", "giver", "faction", "type"] as const) if (q.has(k)) set(k, text(q.get(k)));
  if (q.has("sys")) set("sys", sysList(csv(q.get("sys"))));
  if (q.has("has")) set("has", hasList(csv(q.get("has"))));
  if (q.has("law")) set("law", law(q.get("law")));
  if (q.has("src")) set("src", src(q.get("src")));
  if (q.has("pay")) set("pay", pay(q.get("pay")));
  if (q.has("paid")) out.paid = q.get("paid") === "1";
  if (q.has("norep")) out.norep = q.get("norep") === "1";
  if (q.has("dev")) out.dev = q.get("dev") === "1";
  if (q.has("bp")) set("bp", id(q.get("bp")?.toLowerCase()));
  if (q.has("m")) set("m", id(q.get("m")?.toLowerCase()));
  if (q.has("sort")) set("sort", sortKey(q.get("sort")));
  if (q.has("dir")) set("dir", dir(q.get("dir")));
  return out;
}

/** what localStorage held, checked field by field (a broken or old save just drops the bad fields) */
export function cleanSaved(s: unknown): Saved {
  if (!s || typeof s !== "object" || Array.isArray(s)) return {};
  const o = s as Record<string, unknown>;
  const out: Saved = {};
  const set = <K extends keyof Saved>(k: K, v: Saved[K] | undefined) => { if (v !== undefined) out[k] = v; };
  if (typeof o.channel === "string" && CHANNEL.test(o.channel)) out.channel = o.channel;
  for (const k of ["q", "giver", "faction", "type"] as const) set(k, text(o[k]));
  set("sys", sysList(o.sys));
  set("has", hasList(o.has));
  set("law", law(o.law));
  set("src", src(o.src));
  set("pay", pay(o.pay));
  for (const k of ["paid", "norep", "dev"] as const) if (typeof o[k] === "boolean") out[k] = o[k];
  set("sort", sortKey(o.sort));
  set("dir", dir(o.dir));
  return out;
}

/** does the URL carry a whole shared view (anything but the channel and the open contract) */
export function isSharedView(search: string): boolean {
  return Object.keys(parseQuery(search)).some((k) => k !== "channel" && k !== "m");
}

/** Page state: defaults < saved < URL. A URL that sets anything but the channel and the open contract is a whole
 *  shared view: the saved filters do not mix into it (the channel still falls back to the saved one). A link that only
 *  opens a contract (?m=) opens it on top of the saved view. */
export function parseState(search: string, saved: unknown = {}): MissionsState {
  const url = parseQuery(search);
  const sv = cleanSaved(saved);
  const shared = isSharedView(search);
  const base: Saved = shared ? (sv.channel ? { channel: sv.channel } : {}) : sv;
  return { ...DEFAULT, ...base, ...url };
}

/** state -> query string; defaults left out (channel left out for LIVE), so the default view is "" */
export function toQuery(st: MissionsState): string {
  const q = new URLSearchParams();
  if (st.channel !== DEFAULT.channel) q.set("channel", st.channel);
  if (st.q.trim()) q.set("q", st.q.trim());
  if (st.giver) q.set("giver", st.giver);
  if (st.faction) q.set("faction", st.faction);
  if (st.type) q.set("type", st.type);
  const sys = SYSTEMS.filter((s) => st.sys.includes(s));
  if (sys.length) q.set("sys", sys.join(","));
  if (st.law) q.set("law", st.law);
  if (st.pay > 0) q.set("pay", String(Math.floor(st.pay)));
  if (st.paid) q.set("paid", "1");
  if (st.norep) q.set("norep", "1");
  const has = HAS.filter((h) => st.has.includes(h));
  if (has.length) q.set("has", has.join(","));
  if (st.src !== DEFAULT.src) q.set("src", st.src);
  if (st.dev) q.set("dev", "1");
  if (st.bp) q.set("bp", st.bp);
  if (st.m) q.set("m", st.m);
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir);
  return q.toString().replace(/%2C/g, ",");
}

/** what goes to localStorage */
export function toSaved(st: MissionsState): Saved {
  const { m: _m, bp: _bp, ...rest } = st;
  return rest;
}

/** the filter part of the state (what filterMissions reads) */
export function toFilter(st: MissionsState): MissionFilter {
  return { q: st.q, giver: st.giver, faction: st.faction, type: st.type, sys: st.sys, law: st.law, pay: st.pay, paid: st.paid, norep: st.norep, has: st.has, src: st.src, dev: st.dev, bp: st.bp };
}

/** filters that narrow the default view (src and dev count when off their default) */
export function activeFilters(st: MissionsState): number {
  const d = DEFAULT;
  return [st.q.trim() !== "", !!st.giver, !!st.faction, !!st.type, st.sys.length > 0, !!st.law, st.pay > 0, st.paid, st.norep,
    st.has.length > 0, st.src !== d.src, st.dev !== d.dev, !!st.bp].filter(Boolean).length;
}

/** Clear filters: every filter back to its default; channel, sort and the open contract stay */
export const clearFilters = (st: MissionsState): MissionsState => ({ ...DEFAULT, channel: st.channel, sort: st.sort, dir: st.dir, m: st.m });

/** toggle one value in a list, keeping `order` */
export function toggle<T>(list: readonly T[], v: T, order: readonly T[]): T[] {
  const on = list.includes(v);
  return order.filter((x) => (x === v ? !on : list.includes(x)));
}
