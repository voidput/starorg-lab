// A windowed table with collapsible group heads, on the DataTable look (Table.tsx recipes, same Column<R> type, same
// sort buttons, same row states). It takes the flattened list from listing.ts flattenGroups (group heads + rows, or
// rows alone) already sorted and grouped by the page, and mounts only the rows in view, so thousands of rows stay
// fast. The frame scrolls itself (sticky head); `maxHeight` sizes it. Scroll anchoring is off in the frame: the spacer
// rows change height as the window moves, and the browser would "keep" a spacer in place by shifting scrollTop (a
// reveal landed hundreds of rows past its row).
// Keyboard: one tab stop; ArrowUp / ArrowDown / PageUp / PageDown / Home / End move between rows and group heads
// (useRowNav); Enter / Space on a row runs onRowClick; on a group head they fold it, ArrowLeft / ArrowRight fold /
// unfold. A page focuses or scrolls to a row through `handleRef`. Rows must fit `rowHeight` (cells do not wrap).
// Guide: docs/ui-kit.md.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { columnClass, ROW_STATE, SortHeaderCell, type Column, type RowState, type SortState } from "./DataTable.tsx";
import { GroupHeader } from "./Groups.tsx";
import type { ListGroup, ListItem } from "./listing.ts";
import { Table, TableCaption, TABLE_CLS } from "./Table.tsx";
import { cn } from "./tokens.ts";
import { useMediaQuery } from "./useMediaQuery.ts";
import { useRowNav, type ListHandle } from "./useRowNav.ts";
import { useWindowed } from "./useWindowed.ts";

export interface GroupedTableProps<R, S = undefined> {
  /** sr-only caption */
  caption: string;
  columns: Column<R>[];
  /** flattenGroups(groups | null, rows, folded, rowKey): already sorted */
  items: readonly ListItem<R, S>[];
  sort: SortState;
  onSortChange: (s: SortState) => void;
  /** fold / unfold a group (useFolded().toggle) */
  onToggleGroup?: (id: string) => void;
  /** right side of a group head ("owned 3 of 9", a ProgressBar …) */
  groupStat?: (g: ListGroup<R, S>) => ReactNode;
  /** group head label (default g.label) */
  groupLabel?: (g: ListGroup<R, S>) => ReactNode;
  rowState?: (r: R) => RowState | undefined;
  /** clickable rows: the first cell becomes a button (keyboard reachable) */
  onRowClick?: (r: R) => void;
  rowActionLabel?: (r: R) => string;
  /** controlled keyboard-active item key (row key, or "g:" + group id) and its change callback */
  activeKey?: string | null;
  onActiveChange?: (key: string) => void;
  handleRef?: Ref<ListHandle>;
  /** px per row / group head; default 32 / 34 (44 / 44 on touch) */
  rowHeight?: number;
  groupHeight?: number;
  /** changes when the content changes in a way that should scroll back to the top (a new filter or sort) */
  resetKey?: string;
  /** frame height (default "70vh") */
  maxHeight?: string;
  /** shown in the body when there are no items */
  empty?: ReactNode;
  className?: string;
  id?: string;
}

export function GroupedTable<R, S = undefined>({
  caption, columns, items, sort, onSortChange, onToggleGroup, groupStat, groupLabel, rowState, onRowClick, rowActionLabel,
  activeKey, onActiveChange, handleRef, rowHeight, groupHeight, resetKey, maxHeight = "70vh", empty, className, id,
}: GroupedTableProps<R, S>) {
  const cols = Array.isArray(columns) ? columns : [];
  const list = Array.isArray(items) ? items : [];
  const coarse = useMediaQuery("(pointer: coarse)");
  const rh = rowHeight ?? (coarse ? 44 : 32), gh = groupHeight ?? (coarse ? 44 : 34);
  const frame = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);
  const [headH, setHeadH] = useState(36);
  useLayoutEffect(() => { if (head.current) setHeadH(head.current.offsetHeight); }, [coarse]);

  const keys = list.map((x) => x.key);
  const sizeOf = (i: number) => (list[i]?.kind === "group" ? gh : rh);
  const w = useWindowed({
    count: list.length, sizeOf, listRef: body, scroller: frame, topInset: headH,
    sizeKey: `${resetKey ?? ""}|${keys.length}|${keys[0] ?? ""}|${keys[keys.length - 1] ?? ""}|${rh}|${gh}|${list.filter((x) => x.kind === "group").length}`,
  });
  const nav = useRowNav({ keys, windowed: w, containerRef: body, activeKey, onActiveChange, handleRef });

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (frame.current) frame.current.scrollTop = 0;
  }, [resetKey]);

  const span = cols.length || 1;
  return (
    <div ref={frame} id={id} className={cn(TABLE_CLS.frame, "overscroll-contain [overflow-anchor:none]", className)} style={{ maxHeight }}>
      <Table aria-rowcount={list.length + 1}>
        <TableCaption>{caption}</TableCaption>
        <thead ref={head}>
          <tr aria-rowindex={1}>
            {cols.map((c) => <SortHeaderCell key={c.key} c={c} sort={sort} onSortChange={onSortChange} />)}
          </tr>
        </thead>
        <tbody ref={body} tabIndex={list.length && !nav.tabStopMounted ? 0 : -1} onKeyDown={nav.onKeyDown} onFocus={nav.onFocus} className="outline-offset-[-2px]">
          {list.length === 0 && (
            <tr><td colSpan={span} className={cn(TABLE_CLS.td, "text-left font-sans text-muted")}>{empty ?? "nothing matches"}</td></tr>
          )}
          {w.padTop > 0 && <tr aria-hidden style={{ height: w.padTop }}><td colSpan={span} className="p-0" /></tr>}
          {list.slice(w.start, w.end).map((it, k) => {
            const i = w.start + k;
            const tab = i === nav.tabIndexAt ? 0 : -1;
            if (it.kind === "group") {
              const g = it.group;
              return (
                <tr key={it.key} aria-rowindex={i + 2} data-nav-index={i} style={{ height: gh }} className="bg-elevated/40">
                  <td colSpan={span} className="border-b border-line px-1 py-0 font-sans">
                    <GroupHeader label={groupLabel ? groupLabel(g) : g.label} count={g.count} stat={groupStat?.(g)} folded={it.folded}
                      onToggle={() => onToggleGroup?.(g.id)} tabIndex={tab} className="sticky left-1 max-w-[min(100%,calc(100vw-3rem))]" />
                  </td>
                </tr>
              );
            }
            const r = it.row;
            const state = rowState?.(r);
            return (
              <tr key={it.key} aria-rowindex={i + 2} data-nav-index={i} style={{ height: rh }}
                className={cn(TABLE_CLS.tr, state && ROW_STATE[state], onRowClick && "cursor-pointer")}
                onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {cols.map((c, ci) => {
                  const content = c.cell(r);
                  const title = c.cellTitle?.(r) ?? (c.sticky && typeof content === "string" ? content : undefined);
                  return (
                    <td key={c.key} title={title} className={cn(TABLE_CLS.td, "py-0 pointer-coarse:py-0", columnClass({ ...c, wrap: false }, false), c.cellClass?.(r))}>
                      {ci === 0 ? (
                        onRowClick ? (
                          <button type="button" tabIndex={tab} aria-label={rowActionLabel?.(r)}
                            onClick={(e) => { e.stopPropagation(); onRowClick(r); }}
                            className="block w-full truncate text-left outline-offset-[-2px] hover:text-accent-300">
                            {content}
                          </button>
                        ) : <span tabIndex={tab} className="block truncate outline-offset-[-2px]">{content}</span>
                      ) : content}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {w.padBottom > 0 && <tr aria-hidden style={{ height: w.padBottom }}><td colSpan={span} className="p-0" /></tr>}
        </tbody>
      </Table>
    </div>
  );
}
