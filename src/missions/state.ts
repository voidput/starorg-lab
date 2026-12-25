// Missions page view state: search, filters, sort, grouping, view, open contract, channel. Lives in the URL (a link is
// a share) and in localStorage (a refresh or a later visit keeps it). Parse / serialise are pure
// (tests/missions_state.test.ts). The filtering itself is model.ts filterViews; the older single-type MissionFilter of
// ../contracts/data.ts is still produced by toFilter for callers that use filterMissions.
import {
  buildParam, MISSION_FILTER, SYSTEMS, versionModeParam, type HasKind, type MissionFilter, type SortDir, type SystemName, type VersionMode,
} from "../contracts/data.ts";

/** sort keys (model.ts SORT_FIELDS has the same keys); law and items stay for old links */
export const SORT_KEYS = ["title", "giver", "type", "sys", "law", "pay", "rep", "standing", "bp", "items", "diff", "time", "respawn", "guildrep", "ownrep", "added"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/** group-by modes ("" = none) */
export const GROUP_KEYS = ["", "giver", "type", "sys", "faction", "standing", "chain"] as const;
export type GroupKey = (typeof GROUP_KEYS)[number];

export const VIEW_KEYS = ["table", "cards", "ladder", "compare"] as const;
export type ViewKey = (typeof VIEW_KEYS)[number];

export interface MissionsState {
  channel: string;
  q: string;
  giver: string;
  /** faction record slug */
  faction: string;
  /** guild whose reputation it pays (lower-case guild name: "mercenary"); "" = any */
  guild: string;
  /** game version it was added in ("5.0"); "" = any */
  added: string;
  /** type keys, any of */
  type: string[];
  sys: SystemName[];
  law: MissionFilter["law"];
  /** minimum stated payout; 0 = off */
  pay: number;
  /** stated payout only */
  paid: boolean;
  /** no standing above 0 needed */
  norep: boolean;
  /** most reputation the standing needed may ask for; 0 = off */
  maxrep: number;
  /** all must hold */
  has: HasKind[];
  /** only contracts where an ace pilot flies in a hostile group (needs a file baked with spawn data) */
  ace: boolean;
  src: MissionFilter["src"];
  dev: boolean;
  /** blueprint id: contracts whose pools hold it (link-only) */
  bp: string;
  /** open contract (row id), "" none (link-only) */
  m: string;
  sort: SortKey;
  dir: SortDir;
  group: GroupKey;
  view: ViewKey;
  /** fold contracts that differ only by system / variant into one row */
  vars: boolean;
  /** game-version filter (data.ts versionMatches: "new" = first seen in this build, "changed" = changed in `vb`) and
   *  its build ("" none) */
  ver: VersionMode;
  vb: string;
  /** Compare versions: the two builds ("" = the build before `vto`, the file's build) */
  vfrom: string;
  vto: string;
}

export const DEFAULT: MissionsState = {
  channel: "live", q: "", giver: "", faction: "", guild: "", added: "", type: [], sys: [], law: "", pay: 0, paid: false, norep: false, maxrep: 0,
  has: [], ace: false, src: "c", dev: false, bp: "", m: "", sort: "giver", dir: "asc", group: "giver", view: "table", vars: true,
  ver: "", vb: "", vfrom: "", vto: "",
};
export const LS_KEY = "lab:missions:v1";
/** what localStorage keeps: the whole view but the link-only parts (open contract, blueprint filter) */
export type Saved = Partial<Omit<MissionsState, "m" | "bp">>;

const HAS: HasKind[] = ["bp", "item", "rep"];
const ID = /^[0-9a-f-]{8,64}$/;
/** most blueprint ids one `bp` filter carries (a kit has 9 slots) */
export const BP_MAX = 12;
const CHANNEL = /^[a-z0-9-]{1,16}$/;
const TYPE = /^[A-Za-z0-9_.-]{1,48}$/;
const GUILD = /^[a-z0-9-]{1,32}$/;
const VERSION = /^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$/;
const MAX_TEXT = 200;

const csv = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const text = (v: unknown) => (typeof v === "string" && v.length <= MAX_TEXT ? v : undefined);
const sysList = (v: unknown): SystemName[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const low = v.map((x) => String(x).toLowerCase());
  return SYSTEMS.filter((s) => low.includes(s.toLowerCase()));
};
const hasList = (v: unknown): HasKind[] | undefined => (Array.isArray(v) ? HAS.filter((h) => v.includes(h)) : undefined);
/** type keys: a string (old saves kept one type) or a list; odd-looking values dropped, duplicates removed */
const typeList = (v: unknown): string[] | undefined => {
  const list = typeof v === "string" ? (v ? [v] : []) : Array.isArray(v) ? v : undefined;
  if (!list) return undefined;
  return [...new Set(list.filter((x): x is string => typeof x === "string" && TYPE.test(x)))].slice(0, 32);
};
const law = (v: unknown): MissionFilter["law"] | undefined => (v === "lawful" || v === "illegal" || v === "" ? v : undefined);
const src = (v: unknown): MissionFilter["src"] | undefined => (v === "c" || v === "b" || v === "all" ? v : undefined);
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
};
const sortKey = (v: unknown): SortKey | undefined => (SORT_KEYS.includes(v as SortKey) ? (v as SortKey) : undefined);
/** "none" (the URL word for no grouping) and "" both mean none */
const groupKey = (v: unknown): GroupKey | undefined => (v === "none" || v === "" ? "" : GROUP_KEYS.includes(v as GroupKey) ? (v as GroupKey) : undefined);
const viewKey = (v: unknown): ViewKey | undefined => (VIEW_KEYS.includes(v as ViewKey) ? (v as ViewKey) : undefined);
const dir = (v: unknown): SortDir | undefined => (v === "asc" || v === "desc" ? v : undefined);
const guild = (v: unknown) => (v === "" ? "" : typeof v === "string" && GUILD.test(v.toLowerCase()) ? v.toLowerCase() : undefined);
const version = (v: unknown) => (v === "" ? "" : typeof v === "string" && VERSION.test(v) ? v : undefined);
const id = (v: unknown) => (typeof v === "string" && ID.test(v) ? v : undefined);

/** query string -> the parts of the state it sets (unknown or bad values left out) */
export function parseQuery(search: string): Partial<MissionsState> {
  const q = new URLSearchParams(search);
  const out: Partial<MissionsState> = {};
  const set = <K extends keyof MissionsState>(k: K, v: MissionsState[K] | undefined) => { if (v !== undefined) out[k] = v; };
  const ch = q.get("channel");
  if (ch && CHANNEL.test(ch)) out.channel = ch;
  for (const k of ["q", "giver", "faction"] as const) if (q.has(k)) set(k, text(q.get(k)));
  if (q.has("guild")) set("guild", guild(q.get("guild")));
  if (q.has("added")) set("added", version(q.get("added")));
  if (q.has("type")) set("type", typeList(csv(q.get("type"))));
  if (q.has("sys")) set("sys", sysList(csv(q.get("sys"))));
  if (q.has("has")) set("has", hasList(csv(q.get("has"))));
  if (q.has("law")) set("law", law(q.get("law")));
  if (q.has("src")) set("src", src(q.get("src")));
  if (q.has("pay")) set("pay", num(q.get("pay")));
  if (q.has("maxrep")) set("maxrep", num(q.get("maxrep")));
  if (q.has("paid")) out.paid = q.get("paid") === "1";
  if (q.has("norep")) out.norep = q.get("norep") === "1";
  if (q.has("ace")) out.ace = q.get("ace") === "1";
  if (q.has("dev")) out.dev = q.get("dev") === "1";
  if (q.has("vars")) out.vars = q.get("vars") !== "0";
  // one blueprint id, or several joined by a comma (a link from the FPS kit: any of them); bad ids are left out
  if (q.has("bp")) set("bp", csv(q.get("bp")?.toLowerCase() ?? "").filter((x) => id(x)).slice(0, BP_MAX).join(",") || undefined);
  if (q.has("m")) set("m", id(q.get("m")?.toLowerCase()));
  if (q.has("sort")) set("sort", sortKey(q.get("sort")));
  if (q.has("dir")) set("dir", dir(q.get("dir")));
  if (q.has("group")) set("group", groupKey(q.get("group")));
  if (q.has("view")) set("view", viewKey(q.get("view")));
  if (q.has("ver")) set("ver", versionModeParam(q.get("ver")));
  for (const k of ["vb", "vfrom", "vto"] as const) if (q.has(k)) set(k, buildParam(q.get(k)));
  return out;
}

/** what localStorage held, checked field by field (a broken or old save just drops the bad fields) */
export function cleanSaved(s: unknown): Saved {
  if (!s || typeof s !== "object" || Array.isArray(s)) return {};
  const o = s as Record<string, unknown>;
  const out: Saved = {};
  const set = <K extends keyof Saved>(k: K, v: Saved[K] | undefined) => { if (v !== undefined) out[k] = v; };
  if (typeof o.channel === "string" && CHANNEL.test(o.channel)) out.channel = o.channel;
  for (const k of ["q", "giver", "faction"] as const) set(k, text(o[k]));
  set("guild", guild(o.guild));
  set("added", version(o.added));
  set("type", typeList(o.type));
  set("sys", sysList(o.sys));
  set("has", hasList(o.has));
  set("law", law(o.law));
  set("src", src(o.src));
  set("pay", num(o.pay));
  set("maxrep", num(o.maxrep));
  for (const k of ["paid", "norep", "ace", "dev", "vars"] as const) if (typeof o[k] === "boolean") out[k] = o[k];
  set("sort", sortKey(o.sort));
  set("dir", dir(o.dir));
  set("group", groupKey(o.group));
  set("view", viewKey(o.view));
  set("ver", versionModeParam(o.ver));
  for (const k of ["vb", "vfrom", "vto"] as const) set(k, o[k] === "" ? "" : buildParam(o[k]));
  return out;
}

/** does the URL carry a whole shared view (anything but the channel and the open contract) */
export function isSharedView(search: string): boolean {
  return Object.keys(parseQuery(search)).some((k) => k !== "channel" && k !== "m");
}

/** Page state: defaults < saved < URL. A URL that sets anything but the channel and the open contract is a whole
 *  shared view: the saved filters do not mix into it (the channel and the picked view still come from the save when
 *  the link does not set them: how a person likes to look at the list is theirs). A link that only opens a contract
 *  (?m=) opens it on top of the saved view. */
export function parseState(search: string, saved: unknown = {}): MissionsState {
  const url = parseQuery(search);
  const sv = cleanSaved(saved);
  const shared = isSharedView(search);
  const base: Saved = shared ? { ...(sv.channel ? { channel: sv.channel } : {}), ...(sv.view ? { view: sv.view } : {}) } : sv;
  return { ...DEFAULT, ...base, ...url };
}

/** state -> query string; defaults left out (channel left out for LIVE), so the default view is "" */
export function toQuery(st: MissionsState): string {
  const q = new URLSearchParams();
  if (st.channel !== DEFAULT.channel) q.set("channel", st.channel);
  if (st.q.trim()) q.set("q", st.q.trim());
  if (st.giver) q.set("giver", st.giver);
  if (st.faction) q.set("faction", st.faction);
  if (st.guild) q.set("guild", st.guild);
  if (st.added) q.set("added", st.added);
  if (st.type.length) q.set("type", st.type.join(","));
  const sys = SYSTEMS.filter((s) => st.sys.includes(s));
  if (sys.length) q.set("sys", sys.join(","));
  if (st.law) q.set("law", st.law);
  if (st.pay > 0) q.set("pay", String(Math.floor(st.pay)));
  if (st.maxrep > 0) q.set("maxrep", String(Math.floor(st.maxrep)));
  if (st.paid) q.set("paid", "1");
  if (st.norep) q.set("norep", "1");
  if (st.ace) q.set("ace", "1");
  const has = HAS.filter((h) => st.has.includes(h));
  if (has.length) q.set("has", has.join(","));
  if (st.src !== DEFAULT.src) q.set("src", st.src);
  if (st.dev) q.set("dev", "1");
  if (st.bp) q.set("bp", st.bp);
  if (st.m) q.set("m", st.m);
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir);
  if (st.group !== DEFAULT.group) q.set("group", st.group || "none");
  if (st.view !== DEFAULT.view) q.set("view", st.view);
  if (st.vars !== DEFAULT.vars) q.set("vars", st.vars ? "1" : "0");
  if (st.ver) q.set("ver", st.ver);
  if (st.ver && st.ver !== "new" && st.vb) q.set("vb", st.vb);
  if (st.vfrom) q.set("vfrom", st.vfrom);
  if (st.vto) q.set("vto", st.vto);
  return q.toString().replace(/%2C/g, ",");
}

/** what goes to localStorage */
export function toSaved(st: MissionsState): Saved {
  const { m: _m, bp: _bp, ...rest } = st;
  return rest;
}

/** the older single-type filter of ../contracts/data.ts (type only when exactly one is picked) */
export function toFilter(st: MissionsState): MissionFilter {
  return {
    ...MISSION_FILTER, q: st.q, giver: st.giver, faction: st.faction, type: st.type.length === 1 ? st.type[0] : "", sys: st.sys, law: st.law,
    pay: st.pay, paid: st.paid, norep: st.norep, has: st.has, src: st.src, dev: st.dev, bp: st.bp,
  };
}

/** the filters inside "More filters" that are set (giver, faction, guild, standing, payout, source, unreleased) */
export function moreCount(st: MissionsState): number {
  return [!!st.giver, !!st.faction, !!st.guild, !!st.added, st.norep, st.maxrep > 0, st.pay > 0, st.src !== DEFAULT.src, st.dev !== DEFAULT.dev,
    !!st.ver && st.ver !== "new"].filter(Boolean).length;
}

/** filters that narrow the default view and that Clear filters clears (chips, More filters, blueprint link): not the
 *  search, which has its own clear (Escape or the X), as on the Blueprints page */
export function activeFilters(st: MissionsState): number {
  return [st.type.length > 0, st.sys.length > 0, !!st.law, st.paid, st.has.length > 0, st.ace, !!st.bp, st.ver === "new"].filter(Boolean).length + moreCount(st);
}

/** Clear filters: every filter back to its default; the search, channel, sort, grouping, view, variant folding and
 *  the open contract stay */
export const clearFilters = (st: MissionsState): MissionsState => ({
  ...DEFAULT, channel: st.channel, q: st.q, sort: st.sort, dir: st.dir, group: st.group, view: st.view, vars: st.vars, m: st.m,
  vfrom: st.vfrom, vto: st.vto,
});

/** the list as the open contract saw it at one render: the filter key, the contract, whether the list hides it */
export interface SelSeen { key: string; m: string; hidden: boolean }
/** does a filter change close the open contract: only when the same contract was listed before the change and the
 *  new filters hide it (a link may open a hidden one; clearing some filters while the search still hides it keeps it) */
export const closesOpen = (was: SelSeen | null, now: SelSeen): boolean =>
  !!was && !!now.m && was.m === now.m && was.key !== now.key && !was.hidden && now.hidden;

/** the More filters part back to defaults (the "New in this build" chip is not in More filters: it stays) */
export const clearMore = (st?: Pick<MissionsState, "ver">): Partial<MissionsState> => ({
  giver: "", faction: "", guild: "", added: "", norep: false, maxrep: 0, pay: 0, src: DEFAULT.src, dev: DEFAULT.dev,
  ...(st?.ver === "new" ? {} : { ver: "" as const, vb: "" }),
});

/** toggle one value in a list, keeping `order` */
export function toggle<T>(list: readonly T[], v: T, order: readonly T[]): T[] {
  const on = list.includes(v);
  return order.filter((x) => (x === v ? !on : list.includes(x)));
}

/** "asc" / "desc" <-> the kit's 1 / -1 */
export const dirNum = (d: SortDir): 1 | -1 => (d === "desc" ? -1 : 1);
export const dirStr = (d: number): SortDir => (d < 0 ? "desc" : "asc");
