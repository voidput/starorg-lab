// Blueprints page (blueprints.html), pure part: one decoded view per baked row, the columns and their sort values,
// the facets the filter rail offers, and the contracts of one blueprint grouped by giver. Index, filters, odds,
// recipe text and craft time come from ../contracts/data.ts. No DOM, no React: tests/blueprints_state.test.ts runs it.
import {
  awardRank, craftTime, kindLabel, KINDS, recipeText, sortBy,
  type Award, type BlueprintIndex, type BlueprintKind, type BlueprintMission, type BlueprintsData,
} from "../contracts/data.ts";
import type { SortDir } from "../ui/sort.ts";

export interface BlueprintView {
  /** row index in the baked file */
  i: number;
  id: string;
  name: string;
  /** the blueprint states no display name (name is the crafted item's or the record's) */
  noName: boolean;
  kind: BlueprintKind;
  kindLabel: string;
  type: string;
  size: number | null;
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
  owned: boolean;
}

export function buildRows(ix: BlueprintIndex, owned: ReadonlySet<string>): BlueprintView[] {
  const d = ix.d;
  const rows = Array.isArray(d.rows) ? d.rows : [];
  return rows.map((r, i): BlueprintView => {
    const src = ix.sources[i] ?? [], live = ix.live[i] ?? [];
    const mk = r.mf !== undefined ? d.makers[r.mf] : undefined;
    return {
      i, id: r.id, name: r.n, noName: r.nn === 1,
      kind: r.kd, kindLabel: kindLabel(r.kd),
      type: r.ty !== undefined ? d.types[r.ty] ?? "" : "",
      size: r.sz ?? null, cls: r.cl ?? "",
      maker: mk?.[1] ?? "", makerCode: mk?.[0] ?? "",
      ct: r.ct ?? null, craft: craftTime(r.ct),
      mats: recipeText(d, r),
      contracts: new Set(live.map((s) => s.mission)).size,
      dev: new Set(src.filter((s) => s.dev).map((s) => s.mission)).size,
      best: live[0]?.award ?? null,
      owned: owned.has(r.id),
    };
  });
}

export const sizeLabel = (v: BlueprintView): string => (v.size != null ? `S${v.size}` : v.cls);

// ---- columns: key (the URL sort value), sort value, first click direction ----
type SortVal = string | number | null;
export interface ColDef { key: string; sort?: (v: BlueprintView) => SortVal; firstDir: SortDir }
export const COLS: ColDef[] = [
  { key: "name", sort: (v) => v.name, firstDir: 1 },
  { key: "own", firstDir: 1 },
  { key: "kind", sort: (v) => KINDS.findIndex((k) => k.id === v.kind), firstDir: 1 },
  { key: "type", sort: (v) => v.type || null, firstDir: 1 },
  { key: "size", sort: (v) => v.size, firstDir: 1 },
  { key: "maker", sort: (v) => v.maker || null, firstDir: 1 },
  { key: "time", sort: (v) => v.ct, firstDir: 1 },
  /** surest award first, then the most contracts */
  { key: "src", sort: (v) => (v.best ? awardRank(v.best) * 1e5 - v.contracts : v.dev ? 9e5 - v.dev : null), firstDir: 1 },
  { key: "mats", sort: (v) => v.mats || null, firstDir: 1 },
];
export const colDef = (key: string) => COLS.find((c) => c.key === key);
export const SORT_KEYS = COLS.filter((c) => c.sort).map((c) => c.key);

/** views by one column; empty values last both ways, ties by name */
export function sortRows(rows: readonly BlueprintView[], key: string, dir: SortDir): BlueprintView[] {
  const c = colDef(key)?.sort ? colDef(key)! : colDef("name")!;
  const byName = sortBy(Array.isArray(rows) ? rows : [], (v) => v.name);
  return c.key === "name" ? (dir > 0 ? byName : sortBy(byName, (v) => v.name, "desc")) : sortBy(byName, c.sort!, dir > 0 ? "asc" : "desc");
}

// ---- facets: what the rail offers, over the whole channel ----
export interface Facets {
  kinds: { id: BlueprintKind; label: string; n: number }[];
  types: { value: string; n: number }[];
  sizes: number[];
  makers: { code: string; name: string; n: number }[];
  mats: { name: string; item: boolean; n: number }[];
  givers: { name: string; n: number }[];
}

export function facets(ix: BlueprintIndex): Facets {
  const d = ix.d;
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const count = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const kinds = new Map<BlueprintKind, number>(), types = new Map<string, number>(), sizes = new Set<number>();
  const makers = new Map<number, number>(), mats = new Map<number, number>(), givers = new Map<number, number>();
  rows.forEach((r, i) => {
    count(kinds, r.kd);
    if (r.ty !== undefined && d.types[r.ty]) count(types, d.types[r.ty]);
    if (r.sz !== undefined) sizes.add(r.sz);
    if (r.mf !== undefined && d.makers[r.mf]) count(makers, r.mf);
    for (const m of new Set((r.r ?? []).map((x) => x[1]))) if (d.mats[m]) count(mats, m);
    for (const g of ix.givers[i] ?? []) count(givers, g);
  });
  const byText = <T>(f: (x: T) => string) => (a: T, b: T) => f(a).localeCompare(f(b));
  return {
    kinds: KINDS.filter((k) => kinds.has(k.id)).map((k) => ({ ...k, n: kinds.get(k.id)! })),
    types: [...types].map(([value, n]) => ({ value, n })).sort(byText((x) => x.value)),
    sizes: [...sizes].sort((a, b) => a - b),
    makers: [...makers].map(([i, n]) => ({ code: d.makers[i][0], name: d.makers[i][1], n })).sort(byText((x) => x.name)),
    mats: [...mats].map(([i, n]) => ({ name: d.mats[i][0], item: d.mats[i][1] === 1, n })).sort(byText((x) => x.name)),
    givers: [...givers].map(([i, n]) => ({ name: d.givers[i], n })).sort(byText((x) => x.name)),
  };
}

// ---- detail: the contracts of one blueprint, grouped by giver ----
export interface SourceLine { mission: BlueprintMission; award: Award; pools: number }
export interface GiverGroup { giver: string; lines: SourceLine[] }

/** one line per contract (its surest pool; `pools` = how many of its pools hold the blueprint), givers in the order of
 *  their surest contract, the files' order of sources inside (surest first) */
export function sourcesByGiver(ix: BlueprintIndex, row: number): GiverGroup[] {
  const d: BlueprintsData = ix.d;
  const lines = new Map<number, SourceLine>();
  for (const s of ix.sources[row] ?? []) {
    const have = lines.get(s.mission);
    if (have) { have.pools++; continue; }
    const mission = d.missions[s.mission];
    if (mission) lines.set(s.mission, { mission, award: s.award, pools: 1 });
  }
  const groups = new Map<string, GiverGroup>();
  for (const l of lines.values()) {
    const giver = l.mission.g !== undefined ? d.givers[l.mission.g] ?? "" : "";
    const g = groups.get(giver);
    if (g) g.lines.push(l); else groups.set(giver, { giver, lines: [l] });
  }
  return [...groups.values()];
}

/** "1.2", "170", "0.05": a recipe amount with at most 3 decimals, thousands separated */
export const amountText = (q: number): string => q.toLocaleString("en-US", { maximumFractionDigits: 3 });
