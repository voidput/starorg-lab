// Collapsible groups, page-agnostic: the fold state (useFolded: folded group ids remembered in this browser), the
// group head (GroupHeader: chevron, name, count, an extra stat such as "owned 3 of 9"; click, Enter or Space folds,
// ArrowLeft folds, ArrowRight unfolds; aria-expanded), Collapse all / Expand all, a whole section around a group, and
// the notice a search shows when matches sit in folded groups. Group ids come from listing.ts groupBy.
// Guide: docs/ui-kit.md.
import { ChevronRight } from "lucide-react";
import { useCallback, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { loadJson, saveJson } from "../shared/persist.ts";
import { Button } from "./Button.tsx";
import { cn } from "./tokens.ts";

export interface Folded {
  folded: ReadonlySet<string>;
  isFolded: (id: string) => boolean;
  toggle: (id: string) => void;
  /** fold (true) or unfold (false) one group */
  set: (id: string, fold: boolean) => void;
  /** fold (true) or unfold (false) every id given */
  setAll: (ids: readonly string[], fold: boolean) => void;
  /** fold every id given */
  collapseAll: (ids: readonly string[]) => void;
  /** unfold every id given; no ids = unfold everything */
  expandAll: (ids?: readonly string[]) => void;
}

const load = (key: string | null): ReadonlySet<string> => {
  if (!key) return new Set();
  const ids = loadJson<{ ids: unknown }>(key).ids;
  return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : []);
};

/** folded group ids, kept in localStorage under `storageKey` as { ids: [...] }; null = this page view only. A new key
 *  (another grouping) loads that key's own set. */
export function useFolded(storageKey: string | null): Folded {
  const [st, setSt] = useState(() => ({ key: storageKey, set: load(storageKey) }));
  // the key changed: take that key's saved set (derived state, set during render)
  let cur = st;
  if (st.key !== storageKey) { cur = { key: storageKey, set: load(storageKey) }; setSt(cur); }
  const folded = cur.set;

  const change = useCallback((fn: (s: Set<string>) => void) => setSt((prev) => {
    const base = prev.key === storageKey ? prev.set : load(storageKey);
    const n = new Set(base);
    fn(n);
    if (storageKey) saveJson(storageKey, { ids: [...n].sort() });
    return { key: storageKey, set: n };
  }), [storageKey]);

  const toggle = useCallback((id: string) => change((n) => { if (n.has(id)) n.delete(id); else n.add(id); }), [change]);
  const set = useCallback((id: string, fold: boolean) => change((n) => { if (fold) n.add(id); else n.delete(id); }), [change]);
  const setAll = useCallback((ids: readonly string[], fold: boolean) => change((n) => { for (const id of ids) { if (fold) n.add(id); else n.delete(id); } }), [change]);
  const collapseAll = useCallback((ids: readonly string[]) => setAll(ids, true), [setAll]);
  const expandAll = useCallback((ids?: readonly string[]) => (ids ? setAll(ids, false) : change((n) => n.clear())), [setAll, change]);
  return useMemo(() => ({ folded, isFolded: (id: string) => folded.has(id), toggle, set, setAll, collapseAll, expandAll }),
    [folded, toggle, set, setAll, collapseAll, expandAll]);
}

export interface GroupHeaderProps {
  label: ReactNode;
  /** rows in the group */
  count: number;
  /** right side: "owned 3 of 9", a ProgressBar … */
  stat?: ReactNode;
  folded: boolean;
  onToggle: () => void;
  /** id of the element the head shows / hides */
  controls?: string;
  /** keys the head does not handle itself (a list's arrow navigation) */
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
  tabIndex?: number;
  id?: string;
  className?: string;
}

/** the head of a group: one button (aria-expanded) with chevron, name, count and stat */
export function GroupHeader({ label, count, stat, folded, onToggle, controls, onKeyDown, tabIndex, id, className }: GroupHeaderProps) {
  return (
    <button type="button" id={id} tabIndex={tabIndex} aria-expanded={!folded} aria-controls={controls} onClick={onToggle}
      onKeyDown={(e) => {
        if ((e.key === "ArrowLeft" && !folded) || (e.key === "ArrowRight" && folded)) { e.preventDefault(); onToggle(); return; }
        onKeyDown?.(e);
      }}
      className={cn(
        "flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-xs font-semibold text-fg/90 outline-offset-[-2px] hover:bg-elevated/60 pointer-coarse:min-h-11",
        className,
      )}>
      <ChevronRight aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-muted transition-transform motion-reduce:transition-none", !folded && "rotate-90")} />
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0 font-mono font-normal tabular-nums text-muted">{count.toLocaleString("en-US")}</span>
      {stat !== undefined && stat !== null && <span className="ml-auto flex shrink-0 items-center gap-2 font-normal text-muted">{stat}</span>}
    </button>
  );
}

/** a whole group as a section: head + body (not mounted when folded) */
export function GroupSection({ id, children, className, bodyClassName, ...head }: Omit<GroupHeaderProps, "controls" | "className" | "id"> & {
  /** unique DOM id stem */
  id: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const body = `${id}-body`;
  return (
    <section className={cn("min-w-0", className)} aria-label={typeof head.label === "string" ? head.label : undefined}>
      <h3 className="m-0 border-b border-line-soft pb-1"><GroupHeader {...head} controls={body} /></h3>
      <div id={body} hidden={head.folded} className={bodyClassName}>{!head.folded && children}</div>
    </section>
  );
}

/** "Collapse all" while any of `ids` is open, else "Expand all" */
export function FoldAllButton({ ids, fold, className }: { ids: readonly string[]; fold: Folded; className?: string }) {
  const list = Array.isArray(ids) ? ids : [];
  const anyOpen = list.some((id) => !fold.folded.has(id));
  return (
    <Button size="xs" variant="ghost" className={className} disabled={!list.length} onClick={() => fold.setAll(list, anyOpen)}>
      {anyOpen ? "Collapse all" : "Expand all"}
    </Button>
  );
}

/** "12 matches in folded groups · Expand" (nothing when `hidden` is 0). `noun` / `plural` name what is hidden. */
export function FoldedNotice({ hidden, onExpand, noun = "match", plural, className }: {
  hidden: number;
  onExpand: () => void;
  noun?: string;
  /** default noun + "es" after s / x / ch / sh, else + "s" */
  plural?: string;
  className?: string;
}) {
  if (!(hidden > 0)) return null;
  const many = plural ?? (/(s|x|ch|sh)$/.test(noun) ? `${noun}es` : `${noun}s`);
  return (
    <p className={cn("m-0 flex flex-wrap items-center gap-2 text-xs text-muted", className)} role="status">
      <span><b className="font-semibold text-fg">{hidden.toLocaleString("en-US")}</b> {hidden === 1 ? noun : many} in folded groups</span>
      <Button size="xs" onClick={onExpand}>Expand</Button>
    </p>
  );
}
