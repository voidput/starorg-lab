// Blueprints page state: the whole view in the URL (defaults left out, a link is a share) and a copy of the view in
// localStorage. A URL with any view parameter is the whole view; a bare URL takes the saved one. The selected
// blueprint (`bp`) and the contract filter (`m`) come from links and are not saved. No DOM: node tests import this.
import { BLUEPRINT_FILTER, KINDS, type BlueprintFilter, type BlueprintKind } from "../contracts/data.ts";
import type { SortDir } from "../ui/sort.ts";
import { SORT_KEYS } from "./model.ts";

export const LS_KEY = "lab:blueprints:v1";

export interface BlueprintsState extends BlueprintFilter {
  channel: string;
  sort: string;
  dir: SortDir;
  /** blueprint id: detail open */
  bp: string;
}

export const DEFAULT: BlueprintsState = { ...BLUEPRINT_FILTER, kind: [], size: [], channel: "live", sort: "name", dir: 1, bp: "" };

/** what localStorage keeps: the view as a query string, without `bp` and `m` */
export interface Saved { view?: string }

/** every parameter the page reads */
export const PARAMS = ["channel", "q", "kind", "type", "size", "mfr", "mat", "from", "giver", "own", "m", "bp", "sort", "dir"] as const;

const KIND_IDS = KINDS.map((k) => k.id) as string[];

function fromQuery(search: string): BlueprintsState {
  const q = new URLSearchParams(search);
  const list = (k: string) => (q.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const from = q.get("from"), own = q.get("own"), sort = q.get("sort") ?? "";
  return {
    channel: (q.get("channel") ?? "").trim().toLowerCase() || DEFAULT.channel,
    q: q.get("q") ?? "",
    kind: KIND_IDS.filter((k) => list("kind").includes(k)) as BlueprintKind[],
    type: q.get("type") ?? "",
    size: [...new Set(list("size").map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b),
    mfr: q.get("mfr") ?? "",
    mat: q.get("mat") ?? "",
    from: from === "mission" || from === "none" ? from : "",
    giver: q.get("giver") ?? "",
    own: own === "owned" || own === "missing" ? own : "",
    m: (q.get("m") ?? "").trim().toLowerCase(),
    bp: (q.get("bp") ?? "").trim().toLowerCase(),
    sort: SORT_KEYS.includes(sort) ? sort : DEFAULT.sort,
    dir: q.get("dir") === "desc" ? -1 : q.get("dir") === "asc" ? 1 : DEFAULT.dir,
  };
}

/** parameters a link may carry on top of the saved view: the game version and the open blueprint */
const LINK_ONLY = new Set<string>(["channel", "bp"]);

/** does the query carry a whole shared view (a parameter of this page other than channel / bp) */
export const hasView = (search: string): boolean => {
  const q = new URLSearchParams(search);
  return PARAMS.some((k) => !LINK_ONLY.has(k) && q.has(k));
};

/** page state from the URL when it carries a whole view, else the saved view (with the URL's channel and open
 *  blueprint on top), else the defaults */
export function parseState(search: string, saved: Saved = {}): BlueprintsState {
  if (hasView(search)) return fromQuery(search);
  const base = fromQuery(typeof saved.view === "string" ? saved.view : "");
  const q = new URLSearchParams(search);
  const url = fromQuery(search);
  return { ...base, m: "", bp: url.bp, channel: q.has("channel") && q.get("channel")!.trim() ? url.channel : base.channel };
}

/** the query string of a state: defaults left out, lists comma separated */
export function toQuery(st: BlueprintsState): string {
  const q = new URLSearchParams();
  if (st.channel && st.channel !== DEFAULT.channel) q.set("channel", st.channel);
  if (st.q.trim()) q.set("q", st.q.trim());
  if (st.kind.length) q.set("kind", KIND_IDS.filter((k) => st.kind.includes(k as BlueprintKind)).join(","));
  if (st.type) q.set("type", st.type);
  if (st.size.length) q.set("size", [...st.size].sort((a, b) => a - b).join(","));
  if (st.mfr) q.set("mfr", st.mfr);
  if (st.mat) q.set("mat", st.mat);
  if (st.from) q.set("from", st.from);
  if (st.giver) q.set("giver", st.giver);
  if (st.own) q.set("own", st.own);
  if (st.m) q.set("m", st.m);
  if (st.bp) q.set("bp", st.bp);
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir > 0 ? "asc" : "desc");
  return q.toString().replace(/%2C/g, ",");
}

/** what to save: the view without the link-only parts */
export const toSaved = (st: BlueprintsState): Saved => ({ view: toQuery({ ...st, m: "", bp: "" }) });

/** the filter part, for filterBlueprints */
export function toFilter(st: BlueprintsState): BlueprintFilter {
  const { q, kind, type, size, mfr, mat, from, giver, own, m } = st;
  return { q, kind, type, size, mfr, mat, from, giver, own, m };
}

/** any filter away from the defaults (the `m` link filter included) */
export const isFiltered = (st: BlueprintsState): boolean =>
  st.q.trim() !== "" || st.kind.length > 0 || st.type !== "" || st.size.length > 0 || st.mfr !== "" || st.mat !== ""
  || st.from !== "" || st.giver !== "" || st.own !== "" || st.m !== "";

/** filters back to the defaults; channel, sort and selection kept */
export const clearFilters = (st: BlueprintsState): BlueprintsState => ({ ...st, ...BLUEPRINT_FILTER, kind: [], size: [] });
