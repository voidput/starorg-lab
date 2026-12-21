// Blueprints page state: the whole view in the URL (defaults left out, a link is a share) and a copy of the view in
// localStorage. A URL with any view parameter is the whole view; a bare URL takes the saved one. The selected
// blueprint (`bp`), the contract picked in the Plan (`pc`) and the contract filter (`m`) come from links and are not
// saved. Older links keep working: `from=mission` (any contract) reads as the three award classes. No DOM: node tests
// import this.
import { buildParam, KINDS, SYSTEMS, versionModeParam, type BlueprintKind, type SystemName, type VersionMode } from "../contracts/data.ts";
import type { SortDir } from "../ui/sort.ts";
import { GROUP_IDS, SORT_KEYS, WHERE_IDS, type BlueprintQuery, type GroupBy, type Where } from "./model.ts";

export const LS_KEY = "lab:blueprints:v1";

export type View = "table" | "collection" | "plan" | "compare";
export const VIEW_IDS: View[] = ["table", "collection", "plan", "compare"];
/** the Plan's list: blueprints, or the contracts that award them */
export type PlanList = "bp" | "missions";

export interface BlueprintsState extends BlueprintQuery {
  channel: string;
  sort: string;
  dir: SortDir;
  group: GroupBy;
  view: View;
  list: PlanList;
  /** blueprint id: detail open */
  bp: string;
  /** contract id picked in the Plan's Missions list */
  pc: string;
  /** game-version filter ("" off: "new" = first seen in this build, "changed" = changed in `vb`) and its build */
  ver: VersionMode;
  vb: string;
  /** Compare versions: the two builds ("" = the build before `vto`, the file's build) */
  vfrom: string;
  vto: string;
}

export const DEFAULT: BlueprintsState = {
  channel: "live", q: "", kind: [], where: [], own: "", type: "", size: [], mfr: "", mat: "", giver: "", sys: [], added: "", m: "",
  sort: "name", dir: 1, group: "kind", view: "table", list: "bp", bp: "", pc: "", ver: "", vb: "", vfrom: "", vto: "",
};

/** what localStorage keeps: the view as a query string, without `bp`, `pc` and `m` */
export interface Saved { view?: string }

/** every parameter the page reads */
export const PARAMS = ["channel", "q", "kind", "from", "own", "type", "size", "mfr", "mat", "giver", "sys", "added", "m", "bp", "pc",
  "sort", "dir", "group", "view", "list", "ver", "vb", "vfrom", "vto"] as const;

const KIND_IDS = KINDS.map((k) => k.id) as string[];
const id = (s: string | null) => (s ?? "").trim().toLowerCase();

function fromQuery(search: string): BlueprintsState {
  const q = new URLSearchParams(search);
  const list = (k: string) => (q.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const from = list("from").map((x) => x.toLowerCase());
  const where = from.includes("mission") ? ["sure", "pool", "chance", ...from] : from;
  const sys = list("sys").map((x) => x.toLowerCase());
  const own = q.get("own"), sort = q.get("sort") ?? "", group = id(q.get("group")), view = id(q.get("view"));
  return {
    channel: id(q.get("channel")) || DEFAULT.channel,
    q: q.get("q") ?? "",
    kind: KIND_IDS.filter((k) => list("kind").includes(k)) as BlueprintKind[],
    where: WHERE_IDS.filter((w) => where.includes(w)) as Where[],
    own: own === "owned" || own === "missing" ? own : "",
    type: q.get("type") ?? "",
    size: [...new Set(list("size").map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b),
    mfr: q.get("mfr") ?? "",
    mat: q.get("mat") ?? "",
    giver: q.get("giver") ?? "",
    sys: SYSTEMS.filter((s) => sys.includes(s.toLowerCase())) as SystemName[],
    added: /^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$/.test(q.get("added") ?? "") ? q.get("added")! : "",
    m: id(q.get("m")),
    bp: id(q.get("bp")),
    pc: id(q.get("pc")),
    sort: SORT_KEYS.includes(sort) ? sort : DEFAULT.sort,
    dir: q.get("dir") === "desc" ? -1 : q.get("dir") === "asc" ? 1 : DEFAULT.dir,
    group: group === "none" ? "" : (GROUP_IDS as string[]).includes(group) ? (group as GroupBy) : DEFAULT.group,
    view: (VIEW_IDS as string[]).includes(view) ? (view as View) : DEFAULT.view,
    list: id(q.get("list")) === "missions" ? "missions" : "bp",
    ver: versionModeParam(q.get("ver") ?? "") ?? "",
    vb: buildParam(q.get("vb")) ?? "",
    vfrom: buildParam(q.get("vfrom")) ?? "",
    vto: buildParam(q.get("vto")) ?? "",
  };
}

/** parameters a link may carry on top of the saved view: the game version, the open blueprint, the picked contract */
const LINK_ONLY = new Set<string>(["channel", "bp", "pc"]);

/** does the query carry a whole shared view (a parameter of this page other than channel / bp / pc) */
export const hasView = (search: string): boolean => {
  const q = new URLSearchParams(search);
  return PARAMS.some((k) => !LINK_ONLY.has(k) && q.has(k));
};

/** page state from the URL when it carries a whole view, else the saved view (with the URL's channel, open blueprint
 *  and picked contract on top), else the defaults */
export function parseState(search: string, saved: Saved = {}): BlueprintsState {
  if (hasView(search)) return fromQuery(search);
  const base = fromQuery(typeof saved.view === "string" ? saved.view : "");
  const q = new URLSearchParams(search);
  const url = fromQuery(search);
  return { ...base, m: "", bp: url.bp, pc: url.pc, channel: q.has("channel") && q.get("channel")!.trim() ? url.channel : base.channel };
}

/** the query string of a state: defaults left out, lists comma separated */
export function toQuery(st: BlueprintsState): string {
  const q = new URLSearchParams();
  if (st.channel && st.channel !== DEFAULT.channel) q.set("channel", st.channel);
  if (st.view !== DEFAULT.view) q.set("view", st.view);
  if (st.q.trim()) q.set("q", st.q.trim());
  if (st.own) q.set("own", st.own);
  if (st.kind.length) q.set("kind", KIND_IDS.filter((k) => st.kind.includes(k as BlueprintKind)).join(","));
  if (st.where.length) q.set("from", WHERE_IDS.filter((w) => st.where.includes(w)).join(","));
  if (st.type) q.set("type", st.type);
  if (st.size.length) q.set("size", [...st.size].sort((a, b) => a - b).join(","));
  if (st.mfr) q.set("mfr", st.mfr);
  if (st.mat) q.set("mat", st.mat);
  if (st.giver) q.set("giver", st.giver);
  if (st.sys.length) q.set("sys", SYSTEMS.filter((s) => st.sys.includes(s)).join(","));
  if (st.added) q.set("added", st.added);
  if (st.m) q.set("m", st.m);
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir > 0 ? "asc" : "desc");
  if (st.group !== DEFAULT.group) q.set("group", st.group || "none");
  if (st.list !== DEFAULT.list) q.set("list", st.list);
  if (st.bp) q.set("bp", st.bp);
  if (st.pc) q.set("pc", st.pc);
  if (st.ver) q.set("ver", st.ver);
  if (st.ver && st.ver !== "new" && st.vb) q.set("vb", st.vb);
  if (st.vfrom) q.set("vfrom", st.vfrom);
  if (st.vto) q.set("vto", st.vto);
  return q.toString().replace(/%2C/g, ",");
}

/** what to save: the view without the link-only parts */
export const toSaved = (st: BlueprintsState): Saved => ({ view: toQuery({ ...st, m: "", bp: "", pc: "" }) });

/** the filter part (what the rows are scanned with) */
export function toFilter(st: BlueprintQuery): BlueprintQuery {
  const { q, kind, where, own, type, size, mfr, mat, giver, sys, added, m, ver, vb } = st;
  return { q, kind, where, own, type, size, mfr, mat, giver, sys, added, m, ver: ver ?? "", vb: vb ?? "" };
}

/** a filter away from the defaults that "Clear filters" clears: not the mode, not the search */
export const isFiltered = (st: BlueprintsState): boolean =>
  st.kind.length > 0 || st.where.length > 0 || st.type !== "" || st.size.length > 0 || st.mfr !== "" || st.mat !== ""
  || st.giver !== "" || st.sys.length > 0 || st.added !== "" || st.m !== "" || st.ver !== "";

/** chips and More filters back to the defaults; mode, search, sort, grouping, view and selection kept */
export const clearFilters = (st: BlueprintsState): BlueprintsState =>
  ({ ...st, kind: [], where: [], type: "", size: [], mfr: "", mat: "", giver: "", sys: [], added: "", m: "", ver: "", vb: "" });

/** the More filters back to the defaults */
export const clearMore = (st: BlueprintsState): BlueprintsState => ({
  ...st, type: "", size: [], mfr: "", mat: "", giver: "", sys: [], added: "", ...(st.ver === "new" ? {} : { ver: "" as const, vb: "" }),
});
