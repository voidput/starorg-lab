// The browser's own waypoints (localStorage), kept the same in every open tab, and the ones a link brought along.
import { useCallback, useEffect, useRef, useState } from "react";
import { loadJson, saveJson } from "../shared/persist.ts";
import { addWaypoints, cleanWaypoints, decodeWaypoints, withoutWaypoints, type Waypoint } from "./waypoints.ts";

const KEY = "starorg:map:waypoints:v1";
const load = () => cleanWaypoints(loadJson<{ list: unknown }>(KEY).list);

/** take the waypoints of a share link and drop them from the address bar */
function adopt(): Waypoint[] {
  const got = decodeWaypoints(location.hash);
  if (got.length) try { history.replaceState(history.state, "", `${location.pathname}${location.search}${withoutWaypoints(location.hash)}`); } catch { /* the address stays as it is */ }
  return got;
}

export function useWaypoints() {
  const [list, setList] = useState<Waypoint[]>(load);
  const [shared, setShared] = useState<Waypoint[]>([]);
  /** false: this browser does not keep site data, so the list is gone with the page */
  const [kept, setKept] = useState(true);
  useEffect(() => {
    const take = () => { const got = adopt(); if (got.length) setShared(got); };
    take();
    const onStorage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setList(load()); };
    window.addEventListener("hashchange", take);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("hashchange", take); window.removeEventListener("storage", onStorage); };
  }, []);
  // only this tab's own changes are written: a list taken over from another tab is stored already
  const dirty = useRef(false);
  const update = useCallback((change: (l: Waypoint[]) => Waypoint[]) => { dirty.current = true; setList(change); }, []);
  useEffect(() => {
    if (!dirty.current) return;
    dirty.current = false;
    saveJson(KEY, { list });
    try { setKept(localStorage.getItem(KEY) === JSON.stringify({ list })); } catch { setKept(false); }
  }, [list]);
  const dismiss = useCallback(() => setShared([]), []);
  const keep = useCallback(() => { update((l) => addWaypoints(l, shared)); setShared([]); }, [update, shared]);
  const renameShared = useCallback((id: string, n: string) => setShared((l) => l.map((w) => (w.id === id ? { ...w, n } : w))), []);
  return { list, shared, kept, update, keep, dismiss, renameShared };
}
