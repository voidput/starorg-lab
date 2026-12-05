// A slot in the top bar that page parts render into (PageShell's Settings opener under the rail
// breakpoint), so the opener is part of the measured header and --hdr / scroll-padding clear it.
import { useSyncExternalStore } from "react";

let slot: HTMLElement | null = null;
const subs = new Set<() => void>();

/** ref callback for the slot element in AppBar (null on unmount) */
export function setAppBarSlot(el: HTMLElement | null) {
  if (slot === el) return;
  slot = el;
  for (const f of subs) f();
}

/** the slot element, or null while no AppBar is mounted */
export const useAppBarSlot = () => useSyncExternalStore(
  (cb) => { subs.add(cb); return () => { subs.delete(cb); }; },
  () => slot,
  () => null,
);
