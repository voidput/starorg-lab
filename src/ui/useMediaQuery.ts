import { useSyncExternalStore } from "react";

/** true while the media query matches (e.g. "(min-width: 56.25rem)" = the rail breakpoint) */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
/** same width as the `rail:` variant (--breakpoint-rail in theme.css) */
export const RAIL_QUERY = "(min-width: 56.25rem)";
