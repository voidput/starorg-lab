// The height (CSS) that makes a list frame fill the window from its own top down, so the frame's bottom is on screen
// and keyboard movement inside it never leaves the focused row below the fold. Measures the element's page top, and
// again when `watch` (the toolbar above it) resizes or the window does; `ready` re-measures when it changes (the refs mount with the data, another view mounts).
// Used by the Missions and Blueprints lists. Guide: docs/ui-kit.md.
import { useLayoutEffect, useState, type RefObject } from "react";

/** px height (CSS) that fills the window from the top of `ref` down, at least `min` px; follows resizes of `watch` */
export function useFillHeight(ref: RefObject<HTMLElement | null>, watch: RefObject<HTMLElement | null>, ready: unknown, min = 384, gap = 16): string {
  const [top, setTop] = useState(260);
  useLayoutEffect(() => {
    const measure = () => { const el = ref.current; if (el) setTop(Math.round(el.getBoundingClientRect().top + window.scrollY)); };
    measure();
    const ro = new ResizeObserver(measure);
    if (watch.current) ro.observe(watch.current);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, [ref, watch, ready]);
  return fillHeight(top, min, gap);
}

/** the CSS of useFillHeight for a page top of `top` px (pure: tests) */
export const fillHeight = (top: number, min = 384, gap = 16): string => `max(${min}px, calc(100dvh - ${Math.max(0, Math.round(top)) + gap}px))`;
