// Game-data channels (LIVE / PTU) per page: public/<base>-channels.json. Generalised from the
// Ordnance page's useChannels; a missing or broken index means LIVE only.
import { useEffect, useState } from "react";

export interface Channel { id: string; label: string; file: string; build?: string }
export type ChannelBase = "ttk" | "fire" | "ordnance" | "map" | "loadout" | "kit";
/** channels every page offers in its switch (an unbaked one shows disabled) */
export const KNOWN_CHANNELS: { id: string; label: string }[] = [{ id: "live", label: "LIVE" }, { id: "ptu", label: "PTU" }];

export const fallbackChannels = (base: ChannelBase): Channel[] => [{ id: "live", label: "LIVE", file: `${base}.json` }];

/** parse a channel index: entries with a string id and file; label defaults to the id in capitals */
export function parseChannels(j: unknown): Channel[] {
  if (!Array.isArray(j)) return [];
  return j
    .filter((c): c is Channel => !!c && typeof c.id === "string" && typeof c.file === "string")
    .map((c) => ({ ...c, label: c.label || c.id.toUpperCase() }));
}

/** fetch `${base}-channels.json` once (AbortController on unmount). `ready` turns true when it settled. */
export function useChannels(base: ChannelBase): { list: Channel[]; ready: boolean } {
  const [list, setList] = useState<Channel[]>(() => fallbackChannels(base));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${base}-channels.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => { const ok = parseChannels(j); if (ok.length) setList(ok); })
      .catch(() => { /* no index: LIVE only */ })
      .finally(() => { if (!ctl.signal.aborted) setReady(true); });
    return () => ctl.abort();
  }, [base]);
  return { list, ready };
}
