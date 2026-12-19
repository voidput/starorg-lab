// Long-list helpers, pure and page-agnostic: facet counts, multi / single-pick toggles, grouping (with per-group
// counts and an extra stat such as "owned 3 of 9") flattened into one list of group heads + rows (for a windowed
// list or a grouped table body), arrow-key steps, and the window math (which items of a list of known heights to
// draw for a scroll position). No DOM: tests/listing.test.ts runs it. Guide: docs/ui-kit.md.

// ---------------------------------------------------------------- picks and counts

/** a new list with `v` added or removed (multi-pick chips); `order` keeps the list in that order when given */
export function togglePick<V>(list: readonly V[], v: V, order?: readonly V[]): V[] {
  const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  return order ? order.filter((x) => next.includes(x)) : next;
}

/** single-pick chips: `[v]`, or `[]` when `v` is the one already picked (a second click clears) */
export const pickOne = <V>(list: readonly V[], v: V): V[] => (list.length === 1 && list[0] === v ? [] : [v]);

/** a new set with `v` flipped */
export function toggleIn<V>(set: ReadonlySet<V>, v: V): Set<V> {
  const next = new Set(set);
  if (next.has(v)) next.delete(v); else next.add(v);
  return next;
}

/** how many rows have each key (a row may give several keys, or none; a key counts once per row) */
export function countBy<T>(rows: readonly T[], key: (r: T) => string | readonly string[] | null | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = key(r);
    if (k == null) continue;
    for (const x of typeof k === "string" ? [k] : new Set(k)) m.set(x, (m.get(x) ?? 0) + 1);
  }
  return m;
}

// ---------------------------------------------------------------- groups

export interface ListGroup<T, S = undefined> {
  /** stable id (fold state, React keys) */
  id: string;
  label: string;
  rows: T[];
  /** rows.length */
  count: number;
  /** what `stat` gave for the group's rows (undefined without one) */
  stat: S;
}

export interface GroupByOptions<T, S> {
  /** the group of a row: an id, or { id, label }; null / undefined / "" = the `other` group */
  key: (r: T) => string | { id: string; label: string } | null | undefined;
  /** label of an id (when `key` gives a plain id); default the id itself */
  label?: (id: string) => string;
  /** group order: ids in this order first (unknown ids after, by label), or a comparator; default first seen */
  order?: readonly string[] | ((a: ListGroup<T, S>, b: ListGroup<T, S>) => number);
  /** the group of rows without a key (default { id: "_", label: "Other" }); always last */
  other?: { id: string; label: string };
  /** an extra figure per group from its rows (e.g. ofStat: owned x of y) */
  stat?: (rows: readonly T[]) => S;
}

/** rows into groups; rows keep their order inside a group (sort first, then group) */
export function groupBy<T, S = undefined>(rows: readonly T[], opt: GroupByOptions<T, S>): ListGroup<T, S>[] {
  const other = opt.other ?? { id: "_", label: "Other" };
  const m = new Map<string, ListGroup<T, S>>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = opt.key(r);
    const none = k == null || k === "";
    const id = none ? other.id : typeof k === "string" ? k : k.id;
    const g = m.get(id);
    if (g) { g.rows.push(r); continue; }
    const label = none ? other.label : typeof k === "string" ? (opt.label?.(k) ?? k) : k.label;
    m.set(id, { id, label, rows: [r], count: 0, stat: undefined as S });
  }
  const out = [...m.values()];
  for (const g of out) { g.count = g.rows.length; if (opt.stat) g.stat = opt.stat(g.rows); }
  const o = opt.order;
  if (typeof o === "function") out.sort(o);
  else if (Array.isArray(o)) out.sort(byIdOrder(o));
  return out.filter((g) => g.id !== other.id).concat(out.filter((g) => g.id === other.id));
}

/** group order: by the position of the id in `ids` (unknown ids last, then by label) */
export const byIdOrder = (ids: readonly string[]) => <G extends { id: string; label: string }>(a: G, b: G): number => {
  const ia = ids.indexOf(a.id), ib = ids.indexOf(b.id);
  return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.label.localeCompare(b.label);
};

/** group order: by label (numbers in labels compared as numbers), the ids in `last` after every other group */
export const byLabelOrder = (last: readonly string[] = []) => <G extends { id: string; label: string }>(a: G, b: G): number =>
  Number(last.includes(a.id)) - Number(last.includes(b.id)) || a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" });

/** group order: biggest group first, then by label */
export const byCountOrder = <G extends { label: string; rows: readonly unknown[] }>(a: G, b: G): number =>
  b.rows.length - a.rows.length || a.label.localeCompare(b.label);

/** "x of y" stat for groupBy: how many of the group's rows pass `pred` (owned, done) */
export const ofStat = <T>(pred: (r: T) => boolean) => (rows: readonly T[]): { n: number; of: number } =>
  ({ n: rows.reduce((k, r) => k + (pred(r) ? 1 : 0), 0), of: rows.length });

/** one line of a flattened, grouped list */
export type ListItem<T, S = undefined> =
  | { kind: "group"; key: string; group: ListGroup<T, S>; folded: boolean }
  | { kind: "row"; key: string; row: T; group: string | null };

/** groups as one list: each group's head, then its rows unless the group is folded. `groups` null = `rows` alone, no
 *  heads. Row items are keyed by `rowKey`, group items "g:" + group id. */
export function flattenGroups<T, S = undefined>(groups: readonly ListGroup<T, S>[] | null, rows: readonly T[], folded: ReadonlySet<string>, rowKey: (r: T) => string): ListItem<T, S>[] {
  if (!groups) return (Array.isArray(rows) ? rows : []).map((row) => ({ kind: "row", key: rowKey(row), row, group: null }));
  const out: ListItem<T, S>[] = [];
  for (const group of groups) {
    const f = folded.has(group.id);
    out.push({ kind: "group", key: `g:${group.id}`, group, folded: f });
    if (!f) for (const row of group.rows) out.push({ kind: "row", key: rowKey(row), row, group: group.id });
  }
  return out;
}

/** rows sitting in folded groups (a search says how many matches it hides) */
export const rowsInFolded = <T, S>(groups: readonly ListGroup<T, S>[] | null, folded: ReadonlySet<string>): number =>
  (groups ?? []).reduce((n, g) => n + (folded.has(g.id) ? g.rows.length : 0), 0);

/** the group a row is in */
export function groupOf<T, S>(groups: readonly ListGroup<T, S>[] | null, pred: (r: T) => boolean): ListGroup<T, S> | undefined {
  return (groups ?? []).find((g) => g.rows.some(pred));
}

/** index of the item with `key` in a flattened list, -1 when absent (scroll to a row, keep the active row) */
export const indexOfKey = (items: readonly { key: string }[], key: string): number =>
  (Array.isArray(items) ? items : []).findIndex((x) => x.key === key);

// ---------------------------------------------------------------- keyboard

/** arrow keys over `n` items: the next index from `from` (-1 = none: the first going down, the last going up), clamped */
export function stepIndex(n: number, from: number, delta: number): number {
  if (n <= 0) return -1;
  if (from < 0 || from >= n) return delta > 0 ? 0 : n - 1;
  return Math.max(0, Math.min(n - 1, from + delta));
}

/** where a navigation key goes from `from` over `n` items: ArrowUp / ArrowDown one, PageUp / PageDown `page`,
 *  Home / End the ends; null = not a navigation key */
export function navIndex(key: string, n: number, from: number, page = 10): number | null {
  switch (key) {
    case "ArrowDown": return stepIndex(n, from, 1);
    case "ArrowUp": return stepIndex(n, from, -1);
    case "PageDown": return stepIndex(n, from, Math.max(1, page));
    case "PageUp": return stepIndex(n, from, -Math.max(1, page));
    case "Home": return n > 0 ? 0 : -1;
    case "End": return n > 0 ? n - 1 : -1;
    default: return null;
  }
}

// ---------------------------------------------------------------- window math

/** tops of `count` items of the heights `sizeOf(i)` gives, plus the total height at [count] */
export function prefixOffsets(count: number, sizeOf: (i: number) => number): number[] {
  const out = new Array<number>(Math.max(0, count) + 1);
  out[0] = 0;
  for (let i = 0; i < count; i++) out[i + 1] = out[i] + Math.max(0, sizeOf(i));
  return out;
}

/** index of the item at `y` (0..count-1) in `offsets` (binary search) */
export function indexAt(offsets: readonly number[], y: number): number {
  const n = offsets.length - 1;
  if (n <= 0) return 0;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid] <= y) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** items to draw for a viewport [top, top + height) in list coordinates, `overscan` items either side: [start, end) */
export function windowRange(offsets: readonly number[], top: number, height: number, overscan = 6): { start: number; end: number } {
  const n = offsets.length - 1;
  if (n <= 0) return { start: 0, end: 0 };
  const total = offsets[n];
  if (top + height <= 0 || top >= total) {
    // list out of view: draw a few at the near end so focus and measuring have something
    const near = top >= total ? n : 0;
    return { start: Math.max(0, near - overscan), end: Math.min(n, near + overscan) };
  }
  const a = indexAt(offsets, Math.max(0, top));
  const b = indexAt(offsets, Math.max(0, top + Math.max(0, height) - 1));
  return { start: Math.max(0, a - overscan), end: Math.min(n, b + 1 + overscan) };
}

/** the scroll offset (list coordinates) that shows item `i`: `start` puts it at the top, `nearest` moves only when it is
 *  out of [top, top + height); null = no move needed */
export function revealOffset(offsets: readonly number[], i: number, top: number, height: number, how: "start" | "nearest" = "nearest"): number | null {
  if (i < 0 || i >= offsets.length - 1) return null;
  const a = offsets[i], b = offsets[i + 1];
  if (how === "start") return a === top ? null : a;
  if (a < top) return a;
  if (b > top + height) return Math.max(0, b - height);
  return null;
}
