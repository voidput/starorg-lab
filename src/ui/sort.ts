// Table sort comparators, ported as-is from the vanilla pages so row order, tie-breaks and where
// empty values land stay identical.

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
