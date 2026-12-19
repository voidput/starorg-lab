// Missions page, pure part: one decoded view per baked row (public/missions*.json), the column sort values, facet
// lists for the filter rail and the number formats. Index, filters, odds and paging come from ../contracts/data.ts;
// nothing here re-implements them. No DOM, no React: tests/missions_state.test.ts runs it in node.
import {
  awardRank, factionSlug, minRep, missionFactions, missionGiver, missionTitle, missionType, poolAwards, repGain,
  sortBy, standingLabel, systemsOf, type AwardClass, type MissionFilter, type MissionIndex, type MissionRow, type MissionsData,
  type SortDir, type SystemName,
} from "../contracts/data.ts";
import type { SortKey } from "./state.ts";

export interface MissionView {
  /** row index in d.rows */
  i: number;
  id: string;
  title: string;
  /** no title in the files: `title` is the record name */
  untitled: boolean;
  giver: string | null;
  typeKey: string | null;
  type: string | null;
  sys: SystemName[];
  sysMask: number;
  /** 0 lawful, 1 illegal, null not stated */
  law: 0 | 1 | null;
  /** stated payout, its stated maximum, currency when not aUEC */
  pay: number | null;
  payMax: number | null;
  cur: string | null;
  /** calculated reward: no amount in the files */
  calc: boolean;
  /** sum of positive reputation on success, and one line per entry for the cell title */
  rep: number;
  repTitle: string;
  /** reputation on success is calculated (no amount in the files) */
  crep: boolean;
  /** lowest reputation a standing rule asks for, and that standing's name */
  minRep: number | null;
  standing: string | null;
  /** distinct blueprints the pools hold; surest award class among them */
  bps: number;
  best: AwardClass | null;
  items: number;
  s: MissionRow["s"];
  unreleased: boolean;
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
/** "8,000 aUEC", "8,000 MER" */
export const fmtMoney = (n: number, cur?: string | null) => `${fmtInt(n)} ${cur || "aUEC"}`;
/** a number as the files give it (1 decimal at most), thousands separated */
export const fmtNum = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export const factionName = (d: MissionsData, f: number) => (f < 0 ? "no faction stated" : d.factions[f]?.[1] ?? d.factions[f]?.[0] ?? `faction ${f}`);
export const scopeName = (d: MissionsData, sc: number) => d.scopes[sc] ?? `scope ${sc}`;

/** standing name of the rule minRep picked (mode 0 first, else 1 / 3), null when none */
function standingOf(d: MissionsData, r: MissionRow): string | null {
  const rules = r.rq ?? [];
  const own = rules.filter((x) => x[4] === 0 && x[2] >= 0);
  const use = own.length ? own : rules.filter((x) => (x[4] === 1 || x[4] === 3) && x[2] >= 0);
  if (!use.length) return null;
  const rep = (x: (typeof use)[number]) => d.standings[x[2]]?.[1] ?? Infinity;
  const low = use.reduce((a, x) => (rep(x) < rep(a) ? x : a));
  const name = d.standings[low[2]]?.[0] ?? d.standings[low[2]]?.[2] ?? null;
  return name && low[4] === 3 ? `above ${name}` : name;
}

export function viewOf(ix: MissionIndex, i: number): MissionView {
  const d = ix.d, r = d.rows[i];
  const t = missionTitle(d, r);
  const ty = missionType(d, r);
  const awards = poolAwards(d, r).flatMap((p) => p.awards.map((a) => a.award));
  const best = awards.length ? awards.reduce((a, x) => (awardRank(x) < awardRank(a) ? x : a)).cls : null;
  const pos = (r.rep ?? []).filter((x) => x[2] !== 0);
  return {
    i, id: r.id, title: t.text, untitled: t.untitled,
    giver: missionGiver(d, r), typeKey: ty?.[0] ?? null, type: ty?.[1] ?? null,
    sys: systemsOf(r.sy), sysMask: r.sy ?? 0,
    law: r.il === 0 || r.il === 1 ? r.il : null,
    pay: r.rw ?? null, payMax: r.rwm && r.rwm > 0 ? r.rwm : null, cur: r.cur ?? null, calc: !!r.calc,
    rep: repGain(r),
    repTitle: [...pos.map(([f, sc, a]) => `${factionName(d, f)} (${scopeName(d, sc)}): ${a > 0 ? "+" : ""}${fmtInt(a)}`),
      ...(r.crep ?? []).map(([f, sc]) => `${factionName(d, f)} (${scopeName(d, sc)}): calculated, no amount in the files`)].join("\n"),
    crep: !!r.crep?.length,
    minRep: minRep(d, r), standing: standingOf(d, r),
    bps: ix.bpIds[i]?.length ?? 0, best,
    items: r.it?.length ?? 0,
    s: r.s, unreleased: !!r.nr,
  };
}

/** one view per row, in file order (views[i] is row i) */
export function buildRows(ix: MissionIndex): MissionView[] {
  const rows = Array.isArray(ix.d.rows) ? ix.d.rows : [];
  return rows.map((_, i) => viewOf(ix, i));
}

// ---- columns: sort value and the direction a first click starts in
export interface ColDef { key: SortKey; sort: (v: MissionView) => string | number | null; text?: boolean }
export const COLS: ColDef[] = [
  { key: "title", sort: (v) => v.title, text: true },
  { key: "giver", sort: (v) => v.giver, text: true },
  { key: "type", sort: (v) => v.type, text: true },
  { key: "sys", sort: (v) => (v.sysMask ? v.sys.join(" ") : null), text: true },
  { key: "law", sort: (v) => (v.law === null ? null : v.law ? "illegal" : "lawful"), text: true },
  { key: "pay", sort: (v) => (v.pay === null ? null : Math.max(v.pay, v.payMax ?? 0)) },
  { key: "rep", sort: (v) => v.rep || null },
  { key: "standing", sort: (v) => v.minRep },
  { key: "bp", sort: (v) => v.bps || null },
  { key: "items", sort: (v) => v.items || null },
];
export const colDef = (key: string) => COLS.find((c) => c.key === key);

/** views in display order: by one column (empty values last both ways), ties by title then file order */
export function sortRows(views: readonly MissionView[], key: string, dir: SortDir): MissionView[] {
  const c = colDef(key) ?? colDef("giver")!;
  const byTitle = c.key === "title" ? views : sortBy(views, (v) => v.title, "asc");
  return sortBy(byTitle, c.sort, dir);
}

// ---- facets for the rail: only values present in the file
export interface Facet { value: string; label: string; n: number }

/** givers, factions (URL slug) and types with their row counts, labels sorted. Counted over the rows the source /
 *  unreleased settings let through (`scope`), so a count is what picking the option can show; values with no such row
 *  are left out. */
export function facets(d: MissionsData, scope: { src: MissionFilter["src"]; dev: boolean } = { src: "all", dev: true }): { givers: Facet[]; factions: Facet[]; types: Facet[] } {
  const rows = (Array.isArray(d.rows) ? d.rows : []).filter((r) =>
    (scope.dev || !r.nr) && (scope.src === "all" || (scope.src === "b" ? r.s === "b" : r.s !== "b")));
  const g = new Map<number, number>(), f = new Map<number, number>(), t = new Map<number, number>();
  const bump = (m: Map<number, number>, k: number | undefined) => { if (k !== undefined) m.set(k, (m.get(k) ?? 0) + 1); };
  for (const r of rows) {
    bump(g, r.g); bump(t, r.ty);
    for (const x of missionFactions(r)) bump(f, x);
  }
  const by = (a: Facet, b: Facet) => a.label.localeCompare(b.label);
  const SRC: Record<string, string> = { contractor: " · name from contractor", record: " · name from record" };
  return {
    givers: [...g].map(([k, n]) => ({ value: d.givers[k], label: d.givers[k], n })).filter((x) => x.value).sort(by),
    factions: [...f].map(([k, n]) => {
      const e = d.factions[k];
      return { value: factionSlug(e?.[0] ?? ""), label: `${e?.[1] ?? e?.[0] ?? k}${SRC[e?.[2] ?? ""] ?? ""}`, n };
    }).filter((x) => x.value).sort(by),
    types: [...t].map(([k, n]) => ({ value: d.types[k]?.[0], label: d.types[k]?.[1] ?? d.types[k]?.[0], n })).filter((x) => x.value).sort(by),
  };
}

/** the facet list plus the current value when the list lacks it (a link from another build or another source
 *  setting), marked so the user sees which filter emptied the table */
export function withCurrent(list: Facet[], value: string, label = (v: string) => v): Facet[] {
  if (!value || list.some((f) => f.value === value)) return list;
  return [{ value, label: `${label(value)} (not in this view)`, n: 0 }, ...list];
}

/** blueprint id -> name, from the pools (for the "awards: <blueprint>" filter tag) */
export function blueprintNames(d: MissionsData): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of Array.isArray(d.pools) ? d.pools : []) for (const [id, name] of p.b) if (!m.has(id)) m.set(id, name);
  return m;
}

// ---- detail helpers
export const RQ_LABEL: Record<number, string> = { 0: "Contract window", 1: "Also required", 2: "Must not be", 3: "Above" };
export const DIFFICULTY = ["Mechanical skill", "Mental load", "Risk of loss", "Game knowledge"] as const;
export const SOURCE_LABEL: Record<MissionRow["s"], string> = { c: "Contract", l: "Legacy contract + broker entry", b: "Broker entry" };

/** item rewards split into always-given entries and choice groups (in file order) */
export function itemGroups(r: MissionRow): { always: NonNullable<MissionRow["it"]>; groups: { choice: number; entries: NonNullable<MissionRow["it"]> }[] } {
  const it = r.it ?? [];
  const always = it.filter((x) => x[2] < 0);
  const groups: { choice: number; entries: NonNullable<MissionRow["it"]> }[] = [];
  for (const x of it) {
    if (x[2] < 0) continue;
    const g = groups.find((y) => y.choice === x[2]);
    if (g) g.entries.push(x); else groups.push({ choice: x[2], entries: [x] });
  }
  return { always, groups };
}

/** rows that grant a completion tag (data.tags), without `self` */
export const grantersOf = (d: MissionsData, tag: number, self = -1): number[] => (d.tags[tag] ?? []).filter((g) => g !== self);

export { standingLabel };
