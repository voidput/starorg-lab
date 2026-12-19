// Keyboard row navigation for a windowed list or table body: one tab stop (the active item), ArrowUp / ArrowDown,
// PageUp / PageDown, Home / End move it, scrolling the item into view and focusing it once it is mounted. The active
// item is kept by key, so it survives filtering and re-sorting. The page scrolls too when the focused item would be
// outside the window (keepInWindow). Items mark their focus target with
// `data-nav-index={i}` (the element itself, or the first button / link / [tabindex] inside it).
// Used by WindowedList and GroupedTable. Guide: docs/ui-kit.md.
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type FocusEvent, type KeyboardEvent, type Ref, type RefObject } from "react";
import { navIndex } from "./listing.ts";
import type { Windowed } from "./useWindowed.ts";

/** what a page can do to a windowed list from outside (search box ArrowDown, "show in list") */
export interface ListHandle {
  /** scroll item i into view and focus it (and make it the active item) */
  focusIndex: (i: number) => void;
  focusKey: (key: string) => void;
  /** scroll only: `start` puts the item at the top, `nearest` (default) moves only when it is out of view */
  scrollToIndex: (i: number, how?: "start" | "nearest") => void;
  /** false when no item has the key (yet): a page may try again after the next render */
  scrollToKey: (key: string, how?: "start" | "nearest") => boolean;
}

export interface RowNavOptions {
  keys: readonly string[];
  windowed: Windowed;
  /** the element holding the items (searched for [data-nav-index]) */
  containerRef: RefObject<HTMLElement | null>;
  /** controlled active key (optional) and its change callback (arrow moves, clicks inside an item) */
  activeKey?: string | null;
  onActiveChange?: (key: string) => void;
  /** items PageUp / PageDown move (default 10) */
  page?: number;
  handleRef?: Ref<ListHandle>;
}

const FOCUSABLE = "button, a[href], input, select, textarea, [tabindex]";

/** the page scrolls (only as far as needed) so the focused item is inside the window, below the sticky app bar: a
 *  list frame taller than the space left under the toolbar (a phone) never leaves the focused row out of sight */
function keepInWindow(el: HTMLElement) {
  const host = el.closest<HTMLElement>("[data-nav-index]") ?? el;
  const r = host.getBoundingClientRect();
  const hdr = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hdr")) || 56;
  const pad = 8;
  if (r.bottom > window.innerHeight - pad) window.scrollBy({ top: r.bottom - window.innerHeight + pad });
  else if (r.top < hdr + pad) window.scrollBy({ top: r.top - hdr - pad });
}

export function useRowNav({ keys, windowed, containerRef, activeKey: activeProp, onActiveChange, page = 10, handleRef }: RowNavOptions) {
  const [activeState, setActiveState] = useState<string | null>(null);
  const activeKey = activeProp !== undefined ? activeProp : activeState;
  const idx = activeKey == null ? -1 : keys.indexOf(activeKey);
  /** the item that holds the tab stop: the active one, else the first */
  const tabIndexAt = idx >= 0 ? idx : keys.length ? 0 : -1;

  const keysRef = useRef(keys);
  keysRef.current = keys;
  const pendingFocus = useRef<number>(-1);

  const setActive = useCallback((key: string) => {
    if (activeProp === undefined) setActiveState(key);
    onActiveChange?.(key);
  }, [activeProp, onActiveChange]);

  const target = useCallback((i: number): HTMLElement | null => {
    const el = containerRef.current?.querySelector<HTMLElement>(`[data-nav-index="${i}"]`);
    if (!el) return null;
    return el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE) ?? el;
  }, [containerRef]);

  const tryFocus = useCallback(() => {
    const i = pendingFocus.current;
    if (i < 0) return;
    const el = target(i);
    if (el) { pendingFocus.current = -1; el.focus({ preventScroll: true }); keepInWindow(el); }
  }, [target]);

  // after each render, finish a pending focus (the item mounts once the window has moved)
  useEffect(() => { tryFocus(); });

  const focusIndex = useCallback((i: number) => {
    const ks = keysRef.current;
    if (i < 0 || i >= ks.length) return;
    setActive(ks[i]);
    windowed.reveal(i, "nearest");
    pendingFocus.current = i;
    tryFocus();
    // the window may move on the next frame (scroll event): try again then
    requestAnimationFrame(() => requestAnimationFrame(tryFocus));
  }, [setActive, windowed, tryFocus]);

  const scrollToIndex = useCallback((i: number, how: "start" | "nearest" = "nearest") => windowed.reveal(i, how), [windowed]);

  useImperativeHandle(handleRef, () => ({
    focusIndex,
    focusKey: (k) => focusIndex(keysRef.current.indexOf(k)),
    scrollToIndex,
    scrollToKey: (k, how) => {
      const i = keysRef.current.indexOf(k);
      if (i < 0) return false;
      scrollToIndex(i, how);
      return true;
    },
  }), [focusIndex, scrollToIndex]);

  /** on the container: navigation keys (not while typing in a field inside an item) */
  const onKeyDown = useCallback((e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    if (t.matches("input, textarea, select, [contenteditable=true]")) return;
    const to = navIndex(e.key, keysRef.current.length, idx, page);
    if (to == null || to < 0) return;
    e.preventDefault();
    focusIndex(to);
  }, [idx, page, focusIndex]);

  /** on the container: focus landing inside an item makes it the active one; focus on the container itself (the
   *  active item is not mounted) goes on to the active item */
  const onFocus = useCallback((e: FocusEvent<HTMLElement>) => {
    if (e.target === e.currentTarget) { focusIndex(tabIndexAt); return; }
    const host = (e.target as HTMLElement).closest<HTMLElement>("[data-nav-index]");
    const i = host ? Number(host.dataset.navIndex) : -1;
    const k = keysRef.current[i];
    if (k !== undefined && k !== activeKey) setActive(k);
  }, [focusIndex, tabIndexAt, activeKey, setActive]);

  /** is the tab-stop item mounted (else the container takes the tab stop) */
  const tabStopMounted = tabIndexAt >= windowed.start && tabIndexAt < windowed.end;

  return { activeKey, activeIndex: idx, tabIndexAt, tabStopMounted, focusIndex, scrollToIndex, onKeyDown, onFocus };
}

