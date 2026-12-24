// What the hover card says about a place: where it is, its zones, amenities (refinery, cargo, hangars, shops),
// the ores that spawn there and its UEX terminal types. Pure (tests/map_data.test.ts).
import { amenitiesOf, amenityShort } from "./amenities.ts";
import type { Index, Kind } from "./data.ts";
import { pathOf } from "./data.ts";
import { componentSlots } from "./loot.ts";
import { catOf, clusterOf, regionOf } from "./sites.ts";
import { termLabel } from "./trade.ts";

export interface HoverInfo {
  name: string;
  kind: Kind;
  /** parent places, nearest last ("Stanton › Hurston") */
  where: string;
  hidden: boolean;
  zones: ("arm" | "mon" | "jam")[];
  /** short amenity names, cargo & refining first */
  amenities: string[];
  refinery: boolean;
  /** ore names that spawn here, best spawn share first */
  ores: string[];
  /** UEX terminal type labels (community data) */
  terms: string[];
  /** places inside / around it */
  kids: number;
  /** a surface site: what it is (category), where on the body, and whether it has a guild hall */
  site?: { what: string; where: string; guildHall: boolean; armistice: boolean; pad?: number; tiles: number; /** ship component loot slots */ comps: number };
}

export function hoverInfo(ix: Index, id: string): HoverInfo | null {
  const l = ix.byId.get(id);
  if (!l) return null;
  const names = amenitiesOf(ix, l);
  const best = new Map<string, number>();
  for (const p of ix.minesAt.get(id) ?? []) for (const r of p.rows ?? []) for (const o of r.ores ?? []) best.set(o[0], Math.max(best.get(o[0]) ?? 0, r.share ?? 0));
  const ores = [...best].sort((a, b) => b[1] - a[1]).map(([k]) => ix.D.mining.ores[k]?.n ?? k);
  const terms = [...new Set((ix.termsAt.get(id) ?? []).map((t) => termLabel(t.t)))];
  return {
    name: l.n, kind: l.k, where: pathOf(ix, id).map((p) => p.n).join(" › "), hidden: !!l.h,
    zones: (["arm", "mon", "jam"] as const).filter((z) => !!l[z]),
    amenities: names.map(amenityShort), refinery: names.includes("Refinery") || (ix.termsAt.get(id) ?? []).some((t) => t.t === "refinery"),
    ores, terms, kids: ix.kids.get(id)?.length ?? 0,
    site: l.site ? {
      what: catOf(l.site.c).one, where: [regionOf(ix, l)?.n, clusterOf(ix, l)?.n].filter(Boolean).join(" › "),
      guildHall: !!l.site.gh, armistice: !!l.site.az, pad: l.site.pad, tiles: (l.site.t?.length ?? 0) / 4, comps: componentSlots(l.site.loot),
    } : undefined,
  };
}
