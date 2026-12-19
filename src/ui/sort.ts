// Table sort comparators, ported as-is from the vanilla pages so row order, tie-breaks and where
// empty values land stay identical. Below them: the multi-key sort for the list pages (docs/ui-kit.md).

export type SortDir = 1 | -1;
export type SortValue = number | string | null | undefined;

/** TTK tables (drawTable in the old src/ttk.ts): strings by localeCompare, numbers by difference,
 *  times dir. Empty values (null / undefined: never, no guns) stay at the bottom in both directions. */
export function compareNullsLast(x: SortValue, y: SortValue, dir: SortDir): number {
  if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
  return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * dir;
}

/** Fire compare matrix (old src/fire.ts): strings by localeCompare; numbers by difference with the
 *  ship name as tie-break (also when the difference is NaN, e.g. ∞ − ∞); the whole result times dir. */
export function compareWithTie(x: number | string, y: number | string, tieX: string, tieY: string, dir: SortDir): number {
  return (typeof x === "string" ? x.localeCompare(y as string) : ((x as number) - (y as number)) || tieX.localeCompare(tieY)) * dir;
}

/** Ordnance compare matrix: plain < / > on the key, times dir (stable for equal keys). */
export function compareLtGt(x: number | string, y: number | string, dir: SortDir): number {
  return (x < y ? -1 : x > y ? 1 : 0) * dir;
}

/** Click on a header: the active column flips, a new column starts at `firstDir` (1 on every page today). */
export function nextSort(cur: { key: string; dir: SortDir }, key: string, firstDir: SortDir = 1): { key: string; dir: SortDir } {
  return { key, dir: cur.key === key ? (-cur.dir as SortDir) : firstDir };
}

// ---------------------------------------------------------------- multi-key sort (lists and grouped tables)

/** one key of a multi-key sort: the value of a row, and its direction (default 1, ascending) */
export interface SortKey<R> { value: (r: R) => SortValue; dir?: SortDir }

/** two values: empty (null / undefined / NaN / "") last in either direction; strings by localeCompare with numbers
 *  read as numbers and case ignored ("S2" before "S10"); numbers by difference; times dir */
export function compareValues(x: SortValue, y: SortValue, dir: SortDir = 1): number {
  const ex = x == null || x === "" || (typeof x === "number" && Number.isNaN(x));
  const ey = y == null || y === "" || (typeof y === "number" && Number.isNaN(y));
  if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1;
  if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
  return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" }) * dir;
}

/** rows sorted by `keys` in turn (the first decides, the next ones break ties); stable, so equal rows keep their order.
 *  A new array; `rows` is not touched. */
export function sortByKeys<R>(rows: readonly R[], keys: readonly SortKey<R>[]): R[] {
  const list = Array.isArray(rows) ? rows : [];
  const ks = (Array.isArray(keys) ? keys : []).filter((k) => typeof k?.value === "function");
  if (!ks.length) return [...list];
  // decorate once: each value computed one time per row, not per comparison
  const vals = list.map((r, i) => ({ r, i, v: ks.map((k) => k.value(r)) }));
  vals.sort((a, b) => {
    for (let j = 0; j < ks.length; j++) {
      const c = compareValues(a.v[j], b.v[j], ks[j].dir ?? 1);
      if (c) return c;
    }
    return a.i - b.i;
  });
  return vals.map((x) => x.r);
}

/** the keys for a sort state over named fields: the active field in its direction, then the `tie` fields (ascending
 *  unless they say otherwise) that are not the active one. Unknown active key: the tie fields alone. */
export function sortKeysFor<R>(fields: Readonly<Record<string, (r: R) => SortValue>>, active: { key: string; dir: SortDir }, tie: readonly (string | { key: string; dir: SortDir })[] = []): SortKey<R>[] {
  const out: SortKey<R>[] = [];
  const f = fields[active.key];
  if (f) out.push({ value: f, dir: active.dir });
  for (const t of tie) {
    const key = typeof t === "string" ? t : t.key;
    if (key === active.key || !fields[key]) continue;
    out.push({ value: fields[key], dir: typeof t === "string" ? 1 : t.dir });
  }
  return out;
}
