// Mining and resources page state: the whole view in the URL (defaults left out, a link is a share). The Mining and
// Resources tabs keep their own search-free filters and sort; the search is shared. The Refining tab (UEX refinery
// bonuses) keeps its view and the ore or refinery picked. The Calculator tab (rock calculator, rockcalc.ts) keeps the
// ships, each seat's head / modules / quality / on-off, the gadget and the rock. No DOM: node tests import this.
import type { SortDir } from "../ui/sort.ts";
import { KIND_IDS, MINERAL_SORT, ONLY_IDS, RESOURCE_SORT, SYSTEMS } from "./data.ts";

export type Tab = "mining" | "planets" | "resources" | "refining" | "calc";
export const TABS: readonly Tab[] = ["mining", "planets", "resources", "refining", "calc"];
/** Refining tab: the whole matrix, one ore's refineries, or one refinery's ores */
export type RefView = "matrix" | "ore" | "ref";
export const REF_VIEWS: readonly RefView[] = ["matrix", "ore", "ref"];

export interface ResourcesState {
  channel: string;
  tab: Tab;
  q: string;
  /** Mining: kinds (any of), star systems (any of), sort */
  kind: string[];
  sys: string[];
  sort: string;
  dir: SortDir;
  /** open mineral: its id, or anything findMineral reads (a resource record, an ore key) */
  m: string;
  /** Planets: the body or belt shown (its key, Stanton1 = Hurston; "" = the first that matches) */
  p: string;
  /** Resources: groups (any of), "only" chips (all of), sort */
  group: string[];
  only: string[];
  rsort: string;
  rdir: SortDir;
  /** open resource (record name) */
  r: string;
  /** Refining: view, the ore picked (a resource id, else UEX's name), the refinery picked (its slug) */
  rv: RefView;
  ore: string;
  ref: string;
  /** Calculator: ship keys (empty: the default ship), one seat spec per seat in ship order ("" = stock head, see
   *  rockcalc.ts parseSeat), the gadget key, the rock (mass kg, resistance %, instability; null = not entered), the
   *  scan was made with the gadget on, the mineral picked, and the composition [mineral id, %] */
  ships: string[];
  seats: string[];
  gad: string;
  mass: number | null;
  rres: number | null;
  rinst: number | null;
  sg: boolean;
  rm: string;
  comp: [string, number][];
}

export const DEFAULT: ResourcesState = {
  channel: "live", tab: "mining", q: "", kind: [], sys: [], sort: "name", dir: 1, m: "", p: "", group: [], only: [], rsort: "group", rdir: 1, r: "", rv: "matrix", ore: "", ref: "",
  ships: [], seats: [], gad: "", mass: null, rres: null, rinst: null, sg: false, rm: "", comp: [],
};

const ID = /^[A-Za-z0-9_.:-]{1,96}$/;
/** a UEX ore name may be the key ("Construction Material Rubble" when no resource matched) */
const ORE = /^[A-Za-z0-9_.:() -]{1,96}$/;
const SLUG = /^[a-z0-9-]{1,60}$/;
const list = (q: URLSearchParams, k: string) => (q.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const dirOf = (v: string | null, def: SortDir): SortDir => (v === "desc" ? -1 : v === "asc" ? 1 : def);
const GEAR = /^[a-z0-9-]{1,48}$/;
const SEAT = /^[a-z0-9.-]{0,200}(_q-?\d{1,3})?(_off)?$/;
/** seats with the trailing stock ("") seats left out */
export const trimSeats = (seats: string[]): string[] => {
  const out = [...seats];
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
};
/** a number in range, else null (empty, junk, out of range) */
function numIn(v: string | null, lo: number, hi: number): number | null {
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : null;
}
/** "Ore_Gold:30,Raw_Quantainium:12.5" -> [["Ore_Gold", 30], ["Raw_Quantainium", 12.5]] (bad parts dropped) */
function compOf(v: string | null): [string, number][] {
  const out: [string, number][] = [];
  for (const part of (v ?? "").split(",")) {
    const i = part.lastIndexOf(":");
    if (i <= 0) continue;
    const id = part.slice(0, i).trim(), pct = numIn(part.slice(i + 1), 0, 100);
    if (ID.test(id) && pct !== null && !out.some((x) => x[0] === id)) out.push([id, pct]);
  }
  return out.slice(0, 6);
}

export function parseState(search: string): ResourcesState {
  const q = new URLSearchParams(search);
  const m = (q.get("m") ?? "").trim(), r = (q.get("r") ?? "").trim(), ore = (q.get("ore") ?? "").trim(), ref = (q.get("ref") ?? "").trim().toLowerCase();
  const rv = q.get("rv");
  const tab = q.get("tab");
  const kinds = list(q, "kind").map((x) => x.toLowerCase()), sys = list(q, "sys").map((x) => x.toLowerCase()), only = list(q, "only").map((x) => x.toLowerCase());
  const sort = q.get("sort") ?? "", rsort = q.get("rsort") ?? "";
  return {
    channel: (q.get("channel") ?? "").trim().toLowerCase() || DEFAULT.channel,
    // a link that only opens a resource shows the Resources tab
    tab: TABS.includes(tab as Tab) ? (tab as Tab) : r && !m ? "resources" : DEFAULT.tab,
    q: (q.get("q") ?? "").slice(0, 120),
    kind: KIND_IDS.filter((k) => kinds.includes(k)),
    sys: SYSTEMS.filter((s) => sys.includes(s.toLowerCase())),
    sort: sort in MINERAL_SORT ? sort : DEFAULT.sort,
    dir: dirOf(q.get("dir"), DEFAULT.dir),
    m: ID.test(m) ? m : "",
    p: ID.test((q.get("p") ?? "").trim()) ? (q.get("p") ?? "").trim() : "",
    group: list(q, "group").filter((g) => g.length <= 40).slice(0, 12),
    only: ONLY_IDS.filter((o) => only.includes(o)),
    rsort: rsort in RESOURCE_SORT ? rsort : DEFAULT.rsort,
    rdir: dirOf(q.get("rdir"), DEFAULT.rdir),
    r: ID.test(r) ? r : "",
    rv: REF_VIEWS.includes(rv as RefView) ? (rv as RefView) : DEFAULT.rv,
    ore: ORE.test(ore) ? ore : "",
    ref: SLUG.test(ref) ? ref : "",
    ships: list(q, "ships").map((x) => x.toLowerCase()).filter((x) => GEAR.test(x)).slice(0, 4),
    // empty seats are stock seats: keep their place
    seats: trimSeats((q.get("seats") ?? "").split(",").slice(0, 12).map((x) => x.trim().toLowerCase()).map((x) => (SEAT.test(x) ? x : ""))),
    gad: GEAR.test((q.get("gad") ?? "").toLowerCase()) ? (q.get("gad") ?? "").toLowerCase() : "",
    mass: numIn(q.get("mass"), 0.01, 1e9),
    rres: numIn(q.get("rres"), -100, 100),
    rinst: numIn(q.get("rinst"), 0, 1e6),
    sg: q.get("sg") === "1",
    rm: ID.test((q.get("rm") ?? "").trim()) ? (q.get("rm") ?? "").trim() : "",
    comp: compOf(q.get("comp")),
  };
}

export function toQuery(st: ResourcesState): string {
  const q = new URLSearchParams();
  if (st.channel && st.channel !== DEFAULT.channel) q.set("channel", st.channel);
  if (st.tab !== DEFAULT.tab) q.set("tab", st.tab);
  if (st.q.trim()) q.set("q", st.q.trim());
  if (st.kind.length) q.set("kind", KIND_IDS.filter((k) => st.kind.includes(k)).join(","));
  if (st.sys.length) q.set("sys", SYSTEMS.filter((s) => st.sys.includes(s)).join(","));
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir > 0 ? "asc" : "desc");
  if (st.m) q.set("m", st.m);
  if (st.p && st.tab === "planets") q.set("p", st.p);
  if (st.group.length) q.set("group", st.group.join(","));
  if (st.only.length) q.set("only", ONLY_IDS.filter((o) => st.only.includes(o)).join(","));
  if (st.rsort !== DEFAULT.rsort) q.set("rsort", st.rsort);
  if (st.rdir !== DEFAULT.rdir) q.set("rdir", st.rdir > 0 ? "asc" : "desc");
  if (st.r) q.set("r", st.r);
  if (st.rv !== DEFAULT.rv) q.set("rv", st.rv);
  if (st.ore) q.set("ore", st.ore);
  if (st.ref) q.set("ref", st.ref);
  if (st.ships.length) q.set("ships", st.ships.join(","));
  const seats = trimSeats(st.seats);
  if (seats.length) q.set("seats", seats.join(","));
  if (st.gad) q.set("gad", st.gad);
  if (st.mass !== null) q.set("mass", String(st.mass));
  if (st.rres !== null) q.set("rres", String(st.rres));
  if (st.rinst !== null) q.set("rinst", String(st.rinst));
  if (st.sg) q.set("sg", "1");
  if (st.rm) q.set("rm", st.rm);
  if (st.comp.length) q.set("comp", st.comp.map(([id, p]) => `${id}:${p}`).join(","));
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}

/** switching tabs: the Refining and Calculator tabs have no list, so the open mineral and resource are closed and
 *  the link names only what is on screen */
export const tabPatch = (tab: Tab): Partial<ResourcesState> => (tab === "refining" || tab === "calc" || tab === "planets" ? { tab, m: "", r: "" } : { tab });

/** a filter of the shown tab is on (what "Clear filters" clears; not the search) */
export const isFiltered = (st: ResourcesState): boolean =>
  (st.tab === "mining" ? st.kind.length > 0 || st.sys.length > 0 : st.tab === "planets" ? st.sys.length > 0 : st.tab === "resources" ? st.group.length > 0 || st.only.length > 0 : false);
export const clearFilters = (st: ResourcesState): Partial<ResourcesState> =>
  (st.tab === "mining" ? { kind: [], sys: [] } : st.tab === "planets" ? { sys: [] } : st.tab === "resources" ? { group: [], only: [] } : {});
