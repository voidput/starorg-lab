// Blueprints page (blueprints.html), pure part: one decoded view per baked row, where each one comes from (the four
// "Where from" classes), the search over a blueprint and the contracts that award it, the filter facets with their
// counts, sort fields, groupings, the Plan view's contract list, "clear only what hides it", and the contracts of one
// blueprint surest first. Index, odds, recipe text and craft time come from ../contracts/data.ts.
// No DOM, no React: tests/blueprints_state.test.ts runs it on the baked files.
import {
  awardOdds, awardRank, craftTime, fold, kindLabel, KINDS, recipeText, rowVersion, SYSTEM_BIT, systemsOf, SYSTEMS, versionMatches, versionsOf, words,
  type Award, type BlueprintIndex, type BlueprintKind, type BlueprintMission, type BlueprintsData, type SystemName, addedOf, addedVersions, type Added,
  type VersionFile, type VersionMode,
} from "../contracts/data.ts";
import type { ContractExtra } from "../contracts/extras.ts";
import { readableRecord } from "../contracts/names.ts";
import type { SortValue } from "../ui/sort.ts";

// ---------------------------------------------------------------- where from

export type Where = "sure" | "pool" | "chance" | "none";
export type WhereTone = "nominal" | "info" | "warning" | "neutral";

/** the "Where from" chips and the award badges, surest first */
export const WHERE: { id: Where; label: string; tone: WhereTone; tip: string }[] = [
  { id: "sure", label: "Guaranteed", tone: "nominal", tip: "A released contract awards it on every completion: its pool is awarded at 100 % and holds only this blueprint" },
  { id: "pool", label: "From a pool", tone: "info", tip: "Every completion awards one blueprint of a pool it is in (the pool is awarded at 100 %)" },
  { id: "chance", label: "By chance", tone: "warning", tip: "Only some completions award it: its pool is awarded below 100 %, or on an outcome other than success" },
  { id: "none", label: "No known mission", tone: "neutral", tip: "No released contract in the files names a reward pool with it (starter sets, shops and events are not in the data)" },
];
export const WHERE_IDS = WHERE.map((w) => w.id);
export const whereInfo = (w: Where) => WHERE.find((x) => x.id === w) ?? WHERE[3];

/** the "Where from" class of a surest award (an award on an outcome other than success counts as by chance) */
export const whereOf = (a: Award | null | undefined): Where => (!a ? "none" : a.cls === "sure" ? "sure" : a.cls === "pool" ? "pool" : "chance");

/** badge text of one award: "Guaranteed", "Pool · 1 of 13", "Chance · ≈2.8 %" (odds per run), "Other outcome" */
export function awardLabel(a: Award): string {
  if (a.cls === "sure") return "Guaranteed";
  if (a.cls === "other") return "Other outcome";
  if (a.cls === "pool") return a.size > 1 ? `Pool · 1 of ${a.size}` : "From a pool";
  // the chance to get this blueprint per run (pool chance x its share of the pool), not the pool's own chance
  const r = awardOdds(a) > 0 ? perRunText(a) : null;
  return r ? `Chance · ≈${r}` : "By chance";
}

/** chance per completion as text ("17 %", "<1 %"); null for an other-outcome award (the files do not say) */
export function perRunText(a: Award): string | null {
  if (a.cls === "other") return null;
  const p = awardOdds(a);
  if (p >= 1) return "100 %";
  if (p > 0 && p < 0.001) return "<0.1 %";
  return `${Number((p * 100).toFixed(p * 100 < 10 ? 1 : 0))} %`;
}

// ---------------------------------------------------------------- rows

export interface BlueprintView {
  /** row index in the baked file */
  i: number;
  id: string;
  name: string;
  /** record short name */
  rec: string;
  /** the blueprint states no display name (name is the crafted item's or the record's) */
  noName: boolean;
  kind: BlueprintKind;
  kindLabel: string;
  type: string;
  size: number | null;
  grade: number | null;
  /** armour class when there is no size */
  cls: string;
  maker: string;
  makerCode: string;
  /** craft time, seconds */
  ct: number | null;
  craft: string;
  mats: string;
  /** distinct released contracts that can award it */
  contracts: number;
  /** distinct unreleased (notForRelease / workInProgress) contracts that can award it, counted apart */
  dev: number;
  /** surest award from a released contract */
  best: Award | null;
  /** its contract (BlueprintsData.missions index), -1 when none */
  bestMission: number;
  where: Where;
  /** systems of its released contracts (SYSTEM_BIT mask) */
  sys: number;
  /** givers of its released contracts (BlueprintsData.givers indices) */
  givers: number[];
  /** when the files first had it (null: not in the first-seen index) */
  added: Added | null;
  /** its own search text, folded, space padded: name, record, type, maker, materials */
  hay: string;
  /** first seen in ("new") or changed in ("changed") the build of the file; null otherwise or without a history */
  ver: "new" | "changed" | null;
}

export function buildRows(ix: BlueprintIndex): BlueprintView[] {
  const d = ix.d;
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const vs = versionsOf(d);
  return rows.map((r, i): BlueprintView => {
    const src = ix.sources[i] ?? [], live = ix.live[i] ?? [];
    const mk = r.mf !== undefined ? d.makers[r.mf] : undefined;
    const type = r.ty !== undefined ? d.types[r.ty] ?? "" : "";
    const best = live[0]?.award ?? null;
    let sys = 0;
    for (const s of live) sys |= d.missions[s.mission]?.sy ?? 0;
    return {
      i, id: r.id, name: r.n, rec: r.k, noName: r.nn === 1,
      kind: r.kd, kindLabel: kindLabel(r.kd),
      type, size: r.sz ?? null, grade: r.gr ?? null, cls: r.cl ?? "",
      maker: mk?.[1] ?? "", makerCode: mk?.[0] ?? "",
      ct: r.ct ?? null, craft: craftTime(r.ct),
      mats: recipeText(d, r),
      contracts: new Set(live.map((s) => s.mission)).size,
      dev: new Set(src.filter((s) => s.dev).map((s) => s.mission)).size,
      best, bestMission: live[0]?.mission ?? -1, where: whereOf(best),
      sys, givers: ix.givers[i] ?? [], added: addedOf(d.seen, r),
      hay: ` ${fold([r.n, r.k, type, mk?.[1] ?? "", mk?.[0] ?? "", ...(r.r ?? []).map(([, m]) => d.mats[m]?.[0] ?? "")].join(" "))} `,
      ver: rowVersion(d.seen, d.build, vs, r),
    };
  });
}

export const sizeLabel = (v: Pick<BlueprintView, "size" | "cls">): string => (v.size != null ? `S${v.size}` : v.cls);
/** "S3 · G2", "Heavy", "" */
export const sizeGradeLabel = (v: Pick<BlueprintView, "size" | "cls" | "grade">): string =>
  [sizeLabel(v), v.grade != null ? `G${v.grade}` : ""].filter(Boolean).join(" · ");
/** "Shield · S3 · Behring": what a tile or list row says under the name */
export const specLine = (v: BlueprintView): string => [v.type || v.kindLabel, sizeGradeLabel(v), v.maker].filter(Boolean).join(" · ");

export const contractGiver = (d: BlueprintsData, m: BlueprintMission | undefined): string => (m?.g !== undefined ? d.givers[m.g] ?? "" : "");
/** a contract's title; when the game builds the title at run time, a readable form of its record name (names.ts
 *  readableRecord: split into words, a leading part repeating the giver dropped; shown as derived, `m.k` stays the raw
 *  record name). Pass `d` so the giver can be dropped. */
export const contractTitle = (m: BlueprintMission | undefined, d?: BlueprintsData): string =>
  (m ? m.t ?? readableRecord(m.k, d ? contractGiver(d, m) : null) : "");
export const contractSystems = (m: BlueprintMission | undefined): string => systemsOf(m?.sy).join(", ");

// ---------------------------------------------------------------- search

/** per contract (BlueprintsData.missions index): its search text, folded and space padded: title (or record name),
 *  giver, star systems, and the factions and type from the missions file once it is loaded */
export function contractTexts(d: BlueprintsData, extras?: ReadonlyMap<string, ContractExtra> | null): string[] {
  return (Array.isArray(d.missions) ? d.missions : []).map((m) => {
    const x = extras?.get(m.id);
    return ` ${fold([contractTitle(m, d), m.k, contractGiver(d, m), contractSystems(m), ...(x?.factions ?? []), x?.type ?? ""].join(" "))} `;
  });
}

/** does a row match the search words: -1 by its own text (or no words), a contract index when only together with
 *  that contract's text (its surest such released contract), -2 not at all */
export function searchHit(ix: BlueprintIndex, v: BlueprintView, ws: readonly string[], chay: readonly string[]): number {
  if (!ws.length || ws.every((w) => v.hay.includes(w))) return -1;
  let last = -1;
  for (const s of ix.live[v.i] ?? []) {
    if (s.mission === last) continue;
    last = s.mission;
    const c = chay[s.mission] ?? "";
    if (ws.every((w) => v.hay.includes(w) || c.includes(w))) return s.mission;
  }
  return -2;
}

// ---------------------------------------------------------------- filters

/** the filter part of the page state */
export interface BlueprintQuery {
  q: string;
  kind: BlueprintKind[];
  where: Where[];
  own: "" | "owned" | "missing";
  type: string;
  size: number[];
  mfr: string;
  mat: string;
  giver: string;
  sys: SystemName[];
  /** game version it was added in ("5.0"); "" = any */
  added: string;
  /** contract id: blueprints that contract's pools hold (a link from the Missions page) */
  m: string;
  /** game-version filter (data.ts versionMatches): mode and its build; absent = off */
  ver?: VersionMode;
  vb?: string;
}

/** facet bits of a row's failures */
export const F = { q: 1, kind: 2, where: 4, own: 8, more: 16, m: 32, ver: 64 } as const;

export interface Scan {
  /** per row: the facets it fails (F bits), 0 = shown */
  fail: Uint8Array;
  /** per row: searchHit (-1 own text, a contract index, -2 no match) */
  via: Int32Array;
}

/** the "More filters" fields a row fails */
export function moreFails(ix: BlueprintIndex, v: BlueprintView, f: BlueprintQuery): ("type" | "size" | "mfr" | "mat" | "giver" | "sys" | "added")[] {
  const d = ix.d, out: ("type" | "size" | "mfr" | "mat" | "giver" | "sys" | "added")[] = [];
  if (f.type && v.type !== f.type) out.push("type");
  if (f.size.length && (v.size == null || !f.size.includes(v.size))) out.push("size");
  if (f.mfr && v.makerCode !== f.mfr) out.push("mfr");
  if (f.mat && !(d.rows[v.i]?.r ?? []).some(([, m]) => d.mats[m]?.[0] === f.mat)) out.push("mat");
  if (f.giver) {
    const g = d.givers.indexOf(f.giver);
    if (g < 0 || !v.givers.includes(g)) out.push("giver");
  }
  if (f.sys.length && !f.sys.some((s) => (v.sys & (SYSTEM_BIT[s] ?? 0)) !== 0)) out.push("sys");
  if (f.added && v.added?.version !== f.added) out.push("added");
  return out;
}

/** one pass over every row: which facets each fails, and how the search found it */
export function scan(ix: BlueprintIndex, views: readonly BlueprintView[], f: BlueprintQuery, owned: ReadonlySet<string>, chay: readonly string[]): Scan {
  const ws = words(f.q);
  const n = views.length;
  const fail = new Uint8Array(n), via = new Int32Array(n);
  const mi = f.m ? ix.missionById.get(f.m) : undefined;
  const mRows = f.m ? new Set(mi === undefined ? [] : ix.missionRows[mi] ?? []) : null;
  const moreOn = !!(f.type || f.size.length || f.mfr || f.mat || f.giver || f.sys.length || f.added);
  const vfile = versionFile(ix.d), vf = { ver: f.ver ?? "", vb: f.vb ?? "" } as const;
  for (let k = 0; k < n; k++) {
    const v = views[k];
    let b = 0;
    const h = searchHit(ix, v, ws, chay);
    via[k] = h;
    if (h === -2) b |= F.q;
    if (f.kind.length && !f.kind.includes(v.kind)) b |= F.kind;
    if (f.where.length && !f.where.includes(v.where)) b |= F.where;
    if (f.own) { const o = owned.has(v.id); if (f.own === "owned" ? !o : o) b |= F.own; }
    if (moreOn && moreFails(ix, v, f).length) b |= F.more;
    if (mRows && !mRows.has(v.i)) b |= F.m;
    if (vf.ver && !versionMatches(vfile, ix.d.rows[v.i], vf)) b |= F.ver;
    fail[k] = b;
  }
  return { fail, via };
}

/** rows that pass every facet but the ones in `ignore` (F bits) */
export function passing(views: readonly BlueprintView[], s: Scan, ignore = 0): BlueprintView[] {
  const out: BlueprintView[] = [];
  for (let k = 0; k < views.length; k++) if ((s.fail[k] & ~ignore) === 0) out.push(views[k]);
  return out;
}

/** what the game-version filter reads from a file: its first-seen index, its build, its snapshot table */
export const versionFile = (d: BlueprintsData): VersionFile => ({ seen: d.seen, build: d.build, v: versionsOf(d) });

export interface Counts {
  mode: { all: number; owned: number; missing: number };
  kind: Map<string, number>;
  where: Map<string, number>;
  /** the "New in this build" chip: rows first seen in the build of the file, under every other filter */
  ver: Map<string, number>;
}

/** chip counts: each facet counted under every other filter */
export function facetCounts(views: readonly BlueprintView[], s: Scan, owned: ReadonlySet<string>): Counts {
  const mode = { all: 0, owned: 0, missing: 0 };
  const kind = new Map<string, number>(), where = new Map<string, number>(), ver = new Map<string, number>();
  for (let k = 0; k < views.length; k++) {
    const b = s.fail[k], v = views[k];
    if ((b & ~F.own) === 0) { mode.all++; if (owned.has(v.id)) mode.owned++; else mode.missing++; }
    if ((b & ~F.kind) === 0) kind.set(v.kind, (kind.get(v.kind) ?? 0) + 1);
    if ((b & ~F.where) === 0) where.set(v.where, (where.get(v.where) ?? 0) + 1);
    if ((b & ~F.ver) === 0 && v.ver === "new") ver.set("new", (ver.get("new") ?? 0) + 1);
  }
  return { mode, kind, where, ver };
}

/** how many "More filters" are set (the "New in this build" chip is not one) */
export const moreCount = (f: BlueprintQuery): number =>
  [f.type, f.mfr, f.mat, f.giver, f.added].filter(Boolean).length + (f.size.length ? 1 : 0) + (f.sys.length ? 1 : 0) + (f.ver && f.ver !== "new" ? 1 : 0);

/** the state change that shows row `v` again: only what hides it is cleared (the search, a chip row, the mode, one of
 *  the More filters, the contract filter); {} when nothing hides it */
export function revealPatch(ix: BlueprintIndex, v: BlueprintView, f: BlueprintQuery, owned: ReadonlySet<string>, chay: readonly string[]): Partial<BlueprintQuery> {
  const p: Partial<BlueprintQuery> = {};
  if (searchHit(ix, v, words(f.q), chay) === -2) p.q = "";
  if (f.kind.length && !f.kind.includes(v.kind)) p.kind = [];
  if (f.where.length && !f.where.includes(v.where)) p.where = [];
  if (f.own && (f.own === "owned") !== owned.has(v.id)) p.own = "";
  for (const k of moreFails(ix, v, f)) {
    if (k === "size") p.size = [];
    else if (k === "sys") p.sys = [];
    else p[k] = "";
  }
  if (f.m) {
    const mi = ix.missionById.get(f.m);
    if (mi === undefined || !ix.missionRows[mi]?.includes(v.i)) p.m = "";
  }
  if (f.ver && !versionMatches(versionFile(ix.d), ix.d.rows[v.i], { ver: f.ver, vb: f.vb ?? "" })) { p.ver = ""; p.vb = ""; }
  return p;
}

// ---------------------------------------------------------------- More filters' options (whole channel)

export interface Facets {
  types: { value: string; n: number }[];
  sizes: number[];
  makers: { code: string; name: string; n: number }[];
  mats: { name: string; item: boolean; n: number }[];
  givers: { name: string; n: number }[];
  systems: { name: SystemName; n: number }[];
  /** game versions blueprints were added in, newest first */
  added: { value: string; n: number }[];
}

export function facets(ix: BlueprintIndex, views: readonly BlueprintView[]): Facets {
  const d = ix.d;
  const count = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const types = new Map<string, number>(), sizes = new Set<number>();
  const makers = new Map<number, number>(), mats = new Map<number, number>(), givers = new Map<number, number>(), sys = new Map<SystemName, number>();
  for (const v of views) {
    const r = d.rows[v.i];
    if (v.type) count(types, v.type);
    if (v.size != null) sizes.add(v.size);
    if (r?.mf !== undefined && d.makers[r.mf]) count(makers, r.mf);
    for (const m of new Set((r?.r ?? []).map((x) => x[1]))) if (d.mats[m]) count(mats, m);
    for (const g of v.givers) count(givers, g);
    for (const s of systemsOf(v.sys)) count(sys, s);
  }
  const byText = <T>(f: (x: T) => string) => (a: T, b: T) => f(a).localeCompare(f(b));
  return {
    types: [...types].map(([value, n]) => ({ value, n })).sort(byText((x) => x.value)),
    sizes: [...sizes].sort((a, b) => a - b),
    makers: [...makers].map(([i, n]) => ({ code: d.makers[i][0], name: d.makers[i][1], n })).sort(byText((x) => x.name)),
    mats: [...mats].map(([i, n]) => ({ name: d.mats[i][0], item: d.mats[i][1] === 1, n })).sort(byText((x) => x.name)),
    givers: [...givers].map(([i, n]) => ({ name: d.givers[i], n })).sort(byText((x) => x.name)),
    systems: SYSTEMS.filter((s) => sys.has(s)).map((name) => ({ name, n: sys.get(name)! })),
    added: addedVersions(d.seen, views.map((v) => d.rows[v.i] ?? {})).map(({ value, n }) => ({ value, n })),
  };
}

// ---------------------------------------------------------------- sort

const CLASS_RANK: Record<string, number> = { Light: 1, Medium: 2, Heavy: 3 };

/** "Best way to get it": surest award, then the best odds per run, then the most contracts; none last */
export const bestRank = (v: BlueprintView): number | null =>
  v.best ? awardRank(v.best) * 1e7 + Math.round((1 - awardOdds(v.best)) * 1e4) * 100 + (99 - Math.min(99, v.contracts)) : null;

export const SORT_FIELDS: Record<string, (v: BlueprintView) => SortValue> = {
  name: (v) => v.name,
  kind: (v) => KINDS.findIndex((k) => k.id === v.kind),
  type: (v) => v.type || null,
  src: bestRank,
  contracts: (v) => v.contracts,
  maker: (v) => v.maker || null,
  /** size, else the armour class (Light < Medium < Heavy) */
  size: (v) => (v.size != null ? v.size : v.cls ? CLASS_RANK[v.cls] ?? null : null),
  grade: (v) => v.grade,
  time: (v) => v.ct,
  added: (v) => v.added?.order ?? null,
  mats: (v) => v.mats || null,
};
/** keys the URL may carry (header clicks reach kind and mats too) */
export const SORT_KEYS = ["name", "kind", "type", "src", "contracts", "maker", "size", "time", "mats", "added"];

/** the Sort select: label and first direction (counts start with the most) */
export const SORT_OPTS: { value: string; label: string; firstDir?: 1 | -1 }[] = [
  { value: "name", label: "Blueprint" },
  { value: "type", label: "Type" },
  { value: "src", label: "Best way to get it" },
  { value: "contracts", label: "Contracts", firstDir: -1 },
  { value: "maker", label: "Maker" },
  { value: "size", label: "Size / grade" },
  { value: "time", label: "Craft time" },
  { value: "added", label: "Added in", firstDir: -1 },
];
export const firstDirOf = (key: string): 1 | -1 => SORT_OPTS.find((o) => o.value === key)?.firstDir ?? 1;
/** tie-breaks after the active field */
export const SORT_TIE = ["grade", "name"];

// ---------------------------------------------------------------- groups

export type GroupBy = "" | "kind" | "type" | "maker" | "where";
export const GROUPS: { value: GroupBy; label: string }[] = [
  { value: "", label: "None" }, { value: "kind", label: "Category" }, { value: "type", label: "Type" },
  { value: "maker", label: "Maker" }, { value: "where", label: "Where from" },
];
export const GROUP_IDS = GROUPS.map((g) => g.value).filter(Boolean) as Exclude<GroupBy, "">[];

/** groupBy options of a grouping: key, order (null = by label, rows without a key last) and that last group */
export function groupSpec(g: Exclude<GroupBy, "">): { key: (v: BlueprintView) => string | { id: string; label: string } | null; order: readonly string[] | null; other: { id: string; label: string } } {
  switch (g) {
    case "kind": return { key: (v) => ({ id: v.kind, label: v.kindLabel }), order: KINDS.map((k) => k.id), other: { id: "_", label: "Other" } };
    case "type": return { key: (v) => v.type || null, order: null, other: { id: "_", label: "No type stated" } };
    case "maker": return { key: (v) => (v.makerCode ? { id: v.makerCode, label: v.maker || v.makerCode } : null), order: null, other: { id: "_", label: "No maker stated" } };
    case "where": return { key: (v) => ({ id: v.where, label: whereInfo(v.where).label }), order: WHERE_IDS, other: { id: "_", label: "Other" } };
  }
}

// ---------------------------------------------------------------- collection progress

export interface Tally { total: number; owned: number }
export interface Progress extends Tally { kinds: (Tally & { kind: BlueprintKind; label: string })[] }

export function progress(rows: readonly BlueprintView[], owned: ReadonlySet<string>): Progress {
  const by = new Map<BlueprintKind, Tally>();
  const all: Tally = { total: 0, owned: 0 };
  for (const v of rows) {
    let t = by.get(v.kind);
    if (!t) by.set(v.kind, (t = { total: 0, owned: 0 }));
    t.total++; all.total++;
    if (owned.has(v.id)) { t.owned++; all.owned++; }
  }
  return { ...all, kinds: KINDS.filter((k) => by.has(k.id)).map((k) => ({ kind: k.id, label: k.label, ...by.get(k.id)! })) };
}

// ---------------------------------------------------------------- the contracts of one blueprint

export interface ContractLine {
  /** BlueprintsData.missions index */
  mi: number;
  mission: BlueprintMission;
  /** its surest award of this blueprint */
  award: Award;
  /** how many of its pools hold the blueprint */
  pools: number;
  /** unreleased (notForRelease / workInProgress) */
  dev: boolean;
}

/** one line per contract, in the index's order: released first, surest first, best odds, then title */
export function contractsOf(ix: BlueprintIndex, row: number): ContractLine[] {
  const lines = new Map<number, ContractLine>();
  for (const s of ix.sources[row] ?? []) {
    const have = lines.get(s.mission);
    if (have) { have.pools++; continue; }
    const mission = ix.d.missions[s.mission];
    if (mission) lines.set(s.mission, { mi: s.mission, mission, award: s.award, pools: 1, dev: s.dev });
  }
  return [...lines.values()];
}

/** the other blueprints a contract awards, surest first then by name */
export function alsoAwards(ix: BlueprintIndex, views: readonly BlueprintView[], mi: number, self: number): { v: BlueprintView; award: Award }[] {
  const out: { v: BlueprintView; award: Award }[] = [];
  for (const ri of ix.missionRows[mi] ?? []) {
    if (ri === self || !views[ri]) continue;
    const s = (ix.sources[ri] ?? []).find((x) => x.mission === mi);
    if (s) out.push({ v: views[ri], award: s.award });
  }
  return out.sort((a, b) => awardRank(a.award) - awardRank(b.award) || awardOdds(b.award) - awardOdds(a.award) || a.v.name.localeCompare(b.v.name));
}

// ---------------------------------------------------------------- Plan: List Missions

export interface ContractAward { v: BlueprintView; award: Award; owned: boolean }
export interface ContractEntry {
  mi: number;
  id: string;
  mission: BlueprintMission;
  /** the listed blueprints it awards: still missing first, surest first, then by name */
  awards: ContractAward[];
  total: number;
  owned: number;
  missing: number;
}

/** the released contracts that award `rows` (the rows passing every filter but the mode and the search). With a
 *  search, a contract keeps the blueprints whose own text or the contract's text has every word, so a contract's
 *  title lists all it awards and a blueprint's name only that blueprint. The mode keeps every contract (""), those
 *  that award something owned, or something still missing. Most missing first, then most blueprints, then title. */
export function contractList(ix: BlueprintIndex, rows: readonly BlueprintView[], owned: ReadonlySet<string>, q: string, chay: readonly string[], mode: BlueprintQuery["own"]): ContractEntry[] {
  const ws = words(q);
  const by = new Map<number, Map<number, ContractAward>>();
  for (const v of rows) {
    const o = owned.has(v.id);
    for (const s of ix.live[v.i] ?? []) {
      if (ws.length && !ws.every((w) => v.hay.includes(w) || (chay[s.mission] ?? "").includes(w))) continue;
      let m = by.get(s.mission);
      if (!m) by.set(s.mission, (m = new Map()));
      // sources come surest first: the first award of a row in a contract is its surest there
      if (!m.has(v.i)) m.set(v.i, { v, award: s.award, owned: o });
    }
  }
  const out: ContractEntry[] = [];
  for (const [mi, m] of by) {
    const mission = ix.d.missions[mi];
    if (!mission) continue;
    const awards = [...m.values()].sort((a, b) => Number(a.owned) - Number(b.owned) || awardRank(a.award) - awardRank(b.award)
      || awardOdds(b.award) - awardOdds(a.award) || a.v.name.localeCompare(b.v.name));
    const ownedN = awards.filter((a) => a.owned).length;
    const e: ContractEntry = { mi, id: mission.id, mission, awards, total: awards.length, owned: ownedN, missing: awards.length - ownedN };
    if (mode === "owned" ? e.owned > 0 : mode === "missing" ? e.missing > 0 : e.total > 0) out.push(e);
  }
  return out.sort((a, b) => b.missing - a.missing || b.total - a.total
    || contractTitle(a.mission, ix.d).localeCompare(contractTitle(b.mission, ix.d), undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id));
}

/** contracts that read the same in the Plan's Missions list (same title, giver and listed blueprints, so the same
 *  owned / missing counts) folded into one entry, as the Missions page folds variants: `vars` in list order, the first
 *  shown; the pane shows the picked variant's own odds and lists the others. A contract whose title the game builds
 *  at run time (record name shown) never folds. */
export interface ContractSet {
  /** the first contract's id (the list key) */
  id: string;
  c: ContractEntry;
  vars: ContractEntry[];
}
export function foldContracts(d: BlueprintsData, list: readonly ContractEntry[]): ContractSet[] {
  const out: ContractSet[] = [];
  const at = new Map<string, ContractSet>();
  for (const c of list ?? []) {
    const m = c.mission;
    const key = m.t ? [m.t, contractGiver(d, m), ...c.awards.map((a) => a.v.id).sort()].join("\u0001") : null;
    const have = key ? at.get(key) : undefined;
    if (have) { have.vars.push(c); continue; }
    const set: ContractSet = { id: c.id, c, vars: [c] };
    if (key) at.set(key, set);
    out.push(set);
  }
  return out;
}

/** what tells apart entries of the Missions list that would otherwise read the same (same title and giver; they
 *  were not folded, so they award different blueprints): per set id, the standing it needs when that differs among
 *  them, and, where those still match, the first blueprint it awards that the others with the same line do not
 *  ("with ORC-mkV Core Red", "+2 more"). Sets with a title and giver of their own get nothing. Standing comes from the
 *  missions file (`extras`); without it only the blueprint is used. */
export function setNotes(d: BlueprintsData, sets: readonly ContractSet[], extras?: ReadonlyMap<string, ContractExtra> | null): Map<string, string> {
  const out = new Map<string, string>();
  const by = new Map<string, ContractSet[]>();
  for (const s of sets ?? []) {
    const k = `${contractTitle(s.c.mission, d)}\u0001${contractGiver(d, s.c.mission)}`;
    const l = by.get(k);
    if (l) l.push(s); else by.set(k, [s]);
  }
  const standingOf = (s: ContractSet) => [...new Set(s.vars.map((c) => extras?.get(c.id)?.standing ?? "no standing needed"))].join(" / ");
  for (const same of by.values()) {
    if (same.length < 2) continue;
    const st = new Map(same.map((s) => [s.id, extras ? standingOf(s) : ""]));
    const stDiffers = new Set(st.values()).size > 1;
    // sets still alike after the systems (shown on every line) and the standing
    const line = (s: ContractSet) => `${setSystems(s)}\u0001${stDiffers ? st.get(s.id) : ""}`;
    for (const s of same) {
      const parts: string[] = [];
      if (stDiffers) parts.push(st.get(s.id) ?? "");
      const twins = same.filter((x) => x !== s && line(x) === line(s));
      if (twins.length) {
        const inAll = (id: string) => twins.every((x) => x.c.awards.some((a) => a.v.id === id));
        const own = s.c.awards.filter((a) => !inAll(a.v.id));
        if (own.length) parts.push(`with ${own[0].v.name}${own.length > 1 ? ` +${own.length - 1} more` : ""}`);
        else parts.push(`${s.c.total} blueprint${s.c.total === 1 ? "" : "s"}`);
      }
      if (parts.length) out.set(s.id, parts.filter(Boolean).join(" · "));
    }
  }
  return out;
}

/** systems of any contract of a set, in SYSTEMS order */
export const setSystems = (set: ContractSet): string => systemsOf(set.vars.reduce((x, c) => x | (c.mission.sy ?? 0), 0)).join(", ");

/** the Plan's "Rest of <type>": the other blueprints of the same category and type (by name), owned first counted */
export function restOfType(views: readonly BlueprintView[], v: BlueprintView): { label: string; rows: BlueprintView[] } {
  const rows = views.filter((x) => x.id !== v.id && x.kind === v.kind && x.type === v.type)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  return { label: v.type || v.kindLabel, rows };
}

/** the Plan's summary with nothing picked: owned, and where from (all and still missing) over the listed blueprints */
export function listSummary(rows: readonly BlueprintView[], owned: ReadonlySet<string>): { total: number; owned: number; where: Record<Where, number>; missingWhere: Record<Where, number> } {
  const where = { sure: 0, pool: 0, chance: 0, none: 0 }, missingWhere = { sure: 0, pool: 0, chance: 0, none: 0 };
  let o = 0;
  for (const v of rows) {
    where[v.where]++;
    if (owned.has(v.id)) o++; else missingWhere[v.where]++;
  }
  return { total: rows.length, owned: o, where, missingWhere };
}

/** "1.2", "170", "0.05": a recipe amount with at most 3 decimals, thousands separated */
export const amountText = (q: number): string => q.toLocaleString("en-US", { maximumFractionDigits: 3 });

// ---------------------------------------------------------------- Table view: columns for the room

/** the optional columns, most wanted first, and their widths in px (padding included) */
export const OPTIONAL_COLS = [["size", 72], ["type", 112], ["added", 76], ["maker", 128], ["time", 104], ["mats", 272]] as const;
export type OptionalCol = (typeof OPTIONAL_COLS)[number][0];
/** fixed widths (px) of the columns always shown; Best way gets at least BEST_MIN */
export const FIXED_W = { name: 176, own: 60, contracts: 92, contractsShort: 72 } as const;
export const BEST_MIN = 340, NAME_MAX = 256, PHONE_BELOW = 600;

/** the column set for a frame `w` px wide: "phone" (name with its award on a second line, and Owned), else the
 *  optional columns that fit beside name, Owned, Contracts and a Best way of at least BEST_MIN, in OPTIONAL_COLS order
 *  (one that does not fit stops the rest), the name's width (grows to NAME_MAX from what is left) and Best way's (the
 *  rest). The widths add up to at most `w`. */
export function tableFit(w: number): { phone: true } | { phone: false; cols: OptionalCol[]; shortContracts: boolean; name: number; best: number } {
  if (!(w >= PHONE_BELOW)) return { phone: true };
  const shortContracts = w < 760;
  let used = FIXED_W.name + FIXED_W.own + (shortContracts ? FIXED_W.contractsShort : FIXED_W.contracts);
  const cols: OptionalCol[] = [];
  for (const [k, cw] of OPTIONAL_COLS) {
    if (used + cw + BEST_MIN > w) break;
    cols.push(k); used += cw;
  }
  const left = w - used - BEST_MIN;
  const grow = Math.max(0, Math.min(NAME_MAX - FIXED_W.name, Math.floor(left / 3)));
  const name = FIXED_W.name + grow;
  return { phone: false, cols, shortContracts, name, best: Math.floor(w - used - grow) };
}
