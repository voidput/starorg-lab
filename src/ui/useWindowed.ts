// Windowing for long lists: which items to mount for the current scroll position, so a list of thousands of rows
// mounts a few dozen. Works with the page scroll (`scroller: "window"`, e.g. a table under a sticky header) or with
// an element that scrolls itself. Item heights are known up front (`sizeOf`); the math is in listing.ts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { prefixOffsets, revealOffset, windowRange } from "./listing.ts";

export interface WindowedOptions {
  count: number;
  /** height in px of item i (fixed per kind of item) */
  sizeOf: (i: number) => number;
  /** the element whose top is item 0's top (a tbody, a list) */
  listRef: RefObject<HTMLElement | null>;
  /** "window": the page scrolls; else the element that scrolls (and holds the list) */
  scroller: "window" | RefObject<HTMLElement | null>;
  /** px hidden at the top of the viewport (a sticky header over the page or the scroller) */
  topInset?: number;
  overscan?: number;
  /** changes whenever `sizeOf` would answer differently (the item list changed) */
  sizeKey?: string | number;
}

export interface Windowed {
  start: number;
  end: number;
  /** px above `start` and below `end`: spacer heights */
  padTop: number;
  padBottom: number;
  total: number;
  /** bring item i into view (`nearest`: only when it is out of view) */
  reveal: (i: number, how?: "start" | "nearest") => void;
}

const isWin = (s: WindowedOptions["scroller"]): s is "window" => s === "window";
/** how long a reveal follows layout changes (frame resize / move) */
const PIN_MS = 900;

export function useWindowed({ count, sizeOf, listRef, scroller, topInset = 0, overscan = 8, sizeKey }: WindowedOptions): Windowed {
  const sizeRef = useRef(sizeOf);
  sizeRef.current = sizeOf;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const offsets = useMemo(() => prefixOffsets(count, (i) => sizeRef.current(i)), [count, sizeKey]);
  const [range, setRange] = useState(() => ({ start: 0, end: Math.min(count, 40) }));
  const offRef = useRef(offsets);
  const pin = useRef<{ i: number; how: "start" | "nearest"; until: number } | null>(null);
  offRef.current = offsets;

  /** the viewport in list coordinates */
  const view = useCallback((): { top: number; height: number } | null => {
    const list = listRef.current;
    if (!list) return null;
    if (isWin(scroller)) {
      const r = list.getBoundingClientRect();
      return { top: -r.top + topInset, height: window.innerHeight - topInset };
    }
    const s = scroller.current;
    if (!s) return null;
    const sr = s.getBoundingClientRect(), lr = list.getBoundingClientRect();
    return { top: sr.top - lr.top + topInset, height: s.clientHeight - topInset };
  }, [listRef, scroller, topInset]);

  const update = useCallback(() => {
    const v = view();
    if (!v) return;
    const next = windowRange(offRef.current, v.top, v.height, overscan);
    setRange((r) => (r.start === next.start && r.end === next.end ? r : next));
  }, [view, overscan]);

  useLayoutEffect(() => { update(); }, [update, offsets]);
  // a new item list ends a pinned reveal (its index meant the old list)
  const lastOffsets = useRef(offsets);
  if (lastOffsets.current !== offsets) { lastOffsets.current = offsets; pin.current = null; }

  const scrollTo = useCallback((i: number, how: "start" | "nearest") => {
    const v = view();
    if (!v) return;
    const to = revealOffset(offRef.current, i, v.top, v.height, how);
    if (to === null) return;
    const delta = to - v.top;
    if (isWin(scroller)) window.scrollTo({ top: window.scrollY + delta });
    else if (scroller.current) scroller.current.scrollTop += delta;
    update();
  }, [view, scroller, update]);

  // a reveal stays pinned while the layout settles: the frame often resizes or moves right after (a toolbar that
  // changed with the filters, a fill height measured again), which would leave the item just outside the frame. The
  // pin ends after PIN_MS or at the first wheel / touch / pointer / key input.
  useEffect(() => {
    let raf = 0;
    const on = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const p = pin.current;
        if (p && performance.now() < p.until) scrollTo(p.i, p.how); else pin.current = null;
        update();
      });
    };
    const unpin = () => { pin.current = null; };
    const target: Window | HTMLElement | null = isWin(scroller) ? window : scroller.current;
    target?.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    // capture: runs before the page's own key handler, which may pin a new reveal (arrow keys)
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const t of inputs) window.addEventListener(t, unpin, { passive: true, capture: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(on) : null;
    if (!isWin(scroller) && scroller.current) ro?.observe(scroller.current);
    return () => {
      cancelAnimationFrame(raf);
      target?.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      for (const t of inputs) window.removeEventListener(t, unpin, { capture: true });
      ro?.disconnect();
    };
  }, [scroller, update, scrollTo]);

  const reveal = useCallback((i: number, how: "start" | "nearest" = "nearest") => {
    pin.current = { i, how, until: performance.now() + PIN_MS };
    scrollTo(i, how);
  }, [scrollTo]);

  const start = Math.min(range.start, count), end = Math.min(Math.max(range.end, start), count);
  const total = offsets[count] ?? 0;
  return { start, end, padTop: offsets[start] ?? 0, padBottom: Math.max(0, total - (offsets[end] ?? total)), total, reveal };
}
