// A list that scrolls itself and mounts only the items in view (useWindowed), so thousands of rows cost a few dozen
// DOM nodes. Items have a fixed height per item (`itemHeight` number or function: group heads and rows may differ).
// Keyboard: one tab stop, ArrowUp / ArrowDown / PageUp / PageDown / Home / End move between items (useRowNav); the
// caller renders each item and gets its tabIndex and whether it is the active one. A page can focus or scroll to an
// item through `handleRef` (search box ArrowDown, "show in list"). Guide: docs/ui-kit.md.
import { useEffect, useRef, type CSSProperties, type ReactNode, type Ref } from "react";
import { cn } from "./tokens.ts";
import { useRowNav, type ListHandle } from "./useRowNav.ts";
import { useWindowed } from "./useWindowed.ts";

export interface ItemRenderState {
  /** give this to the item's focus target (0 on the tab-stop item, else -1) */
  tabIndex: number;
  /** the keyboard-active item */
  active: boolean;
  index: number;
}

export interface WindowedListProps<T> {
  items: readonly T[];
  itemKey: (item: T, i: number) => string;
  /** px; a function for mixed items (group heads and rows) */
  itemHeight: number | ((item: T, i: number) => number);
  renderItem: (item: T, s: ItemRenderState) => ReactNode;
  /** accessible name of the list */
  label: string;
  /** list role: "list" (default) or "listbox" (then items should be role="option") */
  role?: "list" | "listbox";
  /** controlled active (keyboard) item and its change callback */
  activeKey?: string | null;
  onActiveChange?: (key: string) => void;
  /** changes when the content changes in a way that should scroll back to the top (a new filter or sort) */
  resetKey?: string;
  handleRef?: Ref<ListHandle>;
  /** shown instead of the list when there are no items */
  empty?: ReactNode;
  /** the scroller's classes: give it a height (h-[60vh], flex-1 min-h-0 …) */
  className?: string;
  /** the scroller's style (a measured height) */
  style?: CSSProperties;
  id?: string;
}

export function WindowedList<T>({ items, itemKey, itemHeight, renderItem, label, role = "list", activeKey, onActiveChange, resetKey, handleRef, empty, className, style, id }: WindowedListProps<T>) {
  const list = Array.isArray(items) ? items : [];
  const scroller = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const sizeOf = (i: number) => (typeof itemHeight === "number" ? itemHeight : itemHeight(list[i], i));
  const keys = list.map(itemKey);
  const w = useWindowed({ count: list.length, sizeOf, listRef: inner, scroller, sizeKey: `${resetKey ?? ""}|${keys.length}|${keys[0] ?? ""}|${keys[keys.length - 1] ?? ""}|${typeof itemHeight === "number" ? itemHeight : "f"}` });
  const nav = useRowNav({ keys, windowed: w, containerRef: inner, activeKey, onActiveChange, handleRef });

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [resetKey]);

  const itemRole = role === "listbox" ? undefined : "listitem";
  return (
    <div ref={scroller} className={cn("min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none]", className)} style={style}>
      {list.length === 0 && empty}
      <div ref={inner} id={id} role={role} aria-label={label} tabIndex={list.length && !nav.tabStopMounted ? 0 : -1}
        onKeyDown={nav.onKeyDown} onFocus={nav.onFocus}
        className="outline-offset-[-2px]" style={{ height: w.total, position: "relative" }}>
        <div style={{ transform: `translateY(${w.padTop}px)` }}>
          {list.slice(w.start, w.end).map((item, k) => {
            const i = w.start + k;
            return (
              <div role={itemRole} key={keys[i]} data-nav-index={i} style={{ height: sizeOf(i) }} aria-setsize={role === "list" ? list.length : undefined} aria-posinset={role === "list" ? i + 1 : undefined}>
                {renderItem(item, { tabIndex: i === nav.tabIndexAt ? 0 : -1, active: i === nav.activeIndex, index: i })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
