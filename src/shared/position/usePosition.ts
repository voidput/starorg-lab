// React side of the shared position: the store's state, and a clock for ages (re-renders every `ms`).
import { useEffect, useState, useSyncExternalStore } from "react";
import { positionStore, type PositionState } from "./store.ts";

export function usePosition(): PositionState {
  const s = positionStore();
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

/** Date.now(), refreshed every `ms` while `on` (ages, stale flags, the turn of a parked ship) */
export function useNow(on: boolean, ms = 15000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [on, ms]);
  return now;
}
