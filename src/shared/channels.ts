// Game-data channels (LIVE / PTU) per page: public/<base>-channels.json. Generalised from the
// Ordnance page's useChannels; a missing or broken index means LIVE only.
import { useEffect, useState } from "react";

export interface Channel { id: string; label: string; file: string; build?: string }
export type ChannelBase = "ttk" | "fire" | "ordnance" | "map" | "loadout" | "kit" | "missions" | "blueprints" | "resources" | "repair" | "rrr" | "cargo";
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

/** compare dotted builds number by number ("5.0.205.33738" > "5.0.204.47090"); a missing part counts as 0 */
export function compareBuilds(a: string, b: string): number {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** ids to hide: PTU once LIVE's build has passed it (the PTU bake is then older than what is live) */
export function staleChannels(list: Channel[]): string[] {
  const live = list.find((c) => c.id === "live")?.build, ptu = list.find((c) => c.id === "ptu")?.build;
  return live && ptu && compareBuilds(live, ptu) > 0 ? ["ptu"] : [];
}

/** fetch `${base}-channels.json` once (AbortController on unmount). `ready` turns true when it settled.
 *  A stale PTU (see staleChannels) is dropped from `list` and from `known`, the switch's always-shown ids. */
export function useChannels(base: ChannelBase): { list: Channel[]; ready: boolean; known: typeof KNOWN_CHANNELS } {
  const [list, setList] = useState<Channel[]>(() => fallbackChannels(base));
  const [known, setKnown] = useState(KNOWN_CHANNELS);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${base}-channels.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => { 
        const ok = parseChannels(j);
        if (!ok.length) return;
        const stale = staleChannels(ok);
        setList(ok.filter((c) => !stale.includes(c.id)));
        setKnown(KNOWN_CHANNELS.filter((c) => !stale.includes(c.id)));
      })
      .catch(() => { /* no index: LIVE only */ })
      .finally(() => { if (!ctl.signal.aborted) setReady(true); });
    return () => ctl.abort();
  }, [base]);
  return { list, ready, known };
}
