import { useLayoutEffect, type RefObject } from "react";

/** Measure an element (the sticky top bar) and keep `--hdr` on :root at its height in px.
 *  Sticky rails, HUD offsets and scroll-padding-top read it. */
export function useHeaderHeight(ref: RefObject<HTMLElement | null>, prop = "--hdr") {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty(prop, `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, prop]);
}
