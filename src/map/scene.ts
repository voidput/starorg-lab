// What the map draws: the places of a system (or on a body's surface) that pass the layer and hidden filters,
// label priority, search options. Pure (tests/map_scene.test.ts).
import type { Index, Kind, Loc, SystemId, Vec3 } from "./data.ts";
import { labelOf } from "./data.ts";
import { latLon, type LatLon } from "./geo.ts";
import { LAYER_OF, LAYERS, type LayerId } from "./state.ts";
import { siteInSystemView, sitePrio } from "./sites.ts";

/** label priority: lower is placed first */
export const PRIO: Record<Kind, number> = {
  star: 0, planet: 1, moon: 2, lz: 3, gateway: 4, jump: 4, station: 5, belt: 6, lagrange: 6, asteroid: 8, outpost: 9, poi: 9, comm: 10, pocket: 11,
};

/** hidden places shown anyway: the in-game star map hides Stanton's Lagrange points and the jump points themselves */
const ALWAYS: Set<Kind> = new Set(["lagrange", "jump", "belt"]);

/** `cats`: surface site categories that are on (sites.ts); left out = every category */
export const shown = (l: Loc, layers: Set<LayerId>, hid: boolean, cats?: Set<string>) =>
  layers.has(LAYER_OF[l.k]) && (!l.h || hid || ALWAYS.has(l.k)) && (!l.site || !cats || cats.has(l.site.c));

/** label priority of a place: surface sites rank by what they are (hubs first, unnamed markers last) */
export const prioOf = (l: Loc) => (l.pt ? 2 : l.site ? sitePrio(l.site) : PRIO[l.k]);

/** a system's places that pass the filters and have somewhere to be drawn */
export function systemScene(ix: Index, sys: SystemId, layers: Set<LayerId>, hid: boolean, keep: Set<string> = new Set(), cats?: Set<string>): { l: Loc; p: Vec3 }[] {
  const out: { l: Loc; p: Vec3 }[] = [];
  for (const l of ix.bySystem.get(sys) ?? []) {
    // waypoints lie on a globe: here they would only hide it
    if (l.pt && !keep.has(l.id)) continue;
    // surface sites: only the hubs here (1,700 dots on one planet say nothing); the surface view draws them all
    if (!keep.has(l.id) && (!shown(l, layers, hid, cats) || (l.site && !siteInSystemView(l.site)))) continue;
    const p = ix.world.get(l.id) ?? (l.k === "belt" && l.ring ? ix.world.get(ix.star.get(sys)?.id ?? "") : undefined);
    if (p) out.push({ l, p });
  }
  return out;
}

export interface Site { l: Loc; ll: LatLon; orbit: boolean }

/** above this a place is in orbit, not on the surface (Crusader's cloud cities float at ~80 km) */
export const ORBIT_ALT = 100_000;
/** stations / comm arrays / rocks this high are orbital even under ORBIT_ALT */
const ORBIT_ALT_STATION = 20_000;

/** too high over its body to be a place on the surface */
export const inOrbit = (k: Kind, alt: number) => alt > ORBIT_ALT || ((k === "station" || k === "comm" || k === "asteroid" || k === "gateway") && alt > ORBIT_ALT_STATION);

/** places turning with a body (its `local` frame), as lat / long; orbit = too high to be on the surface */
export function surfaceSites(ix: Index, bodyId: string): Site[] {
  const b = ix.byId.get(bodyId);
  if (!b) return [];
  const R = b.body?.radius ?? b.r;
  const out: Site[] = [];
  for (const l of ix.D.locations) {
    if (l.tw !== bodyId || !l.loc) continue;
    const ll = latLon(l.loc, R);
    out.push({ l, ll, orbit: inOrbit(l.k, ll.alt) });
  }
  return out.sort((a, b2) => a.l.n.localeCompare(b2.l.n));
}

/** places under a body (any depth) that have no position at all: listed, not drawn */
export function unplacedUnder(ix: Index, bodyId: string): Loc[] {
  const out: Loc[] = [];
  const walk = (id: string, depth: number) => {
    for (const k of ix.kids.get(id) ?? []) {
      if (!ix.world.has(k.id) && k.k !== "belt") out.push(k);
      if (depth < 4) walk(k.id, depth + 1);
    }
  };
  walk(bodyId, 0);
  return out;
}

/** layer counts for a system (what the toggles show) */
export function layerCounts(ix: Index, sys: SystemId, hid: boolean): Record<LayerId, number> {
  const out = Object.fromEntries(LAYERS.map((l) => [l.id, 0])) as Record<LayerId, number>;
  for (const l of ix.bySystem.get(sys) ?? []) if (!l.site && !l.pt && (!l.h || hid || ALWAYS.has(l.k))) out[LAYER_OF[l.k]]++;
  out.om = (ix.bySystem.get(sys) ?? []).filter((l) => (l.k === "planet" || l.k === "moon") && l.ob && ix.world.has(l.id)).length * 6;
  return out;
}

const GROUP: Partial<Record<Kind, string>> = {
  star: "Bodies", planet: "Bodies", moon: "Bodies", lz: "Landing zones", station: "Stations", gateway: "Jump points & gateways", jump: "Jump points & gateways",
  lagrange: "Lagrange points", pocket: "Lagrange points", belt: "Asteroids & belts", asteroid: "Asteroids & belts", outpost: "Outposts", poi: "Points of interest", comm: "Comm arrays",
};

/** search options for one system (every place, hidden ones only when `hid`), grouped by layer */
export function searchOptions(ix: Index, sys: SystemId, hid: boolean): { value: string; label: string; group: string }[] {
  const order = Object.values(GROUP).filter((g, i, a) => a.indexOf(g) === i);
  return (ix.bySystem.get(sys) ?? [])
    .filter((l) => (!l.h || hid || ALWAYS.has(l.k)) && !l.site?.g)
    .map((l) => ({ value: l.id, label: labelOf(ix, l), group: l.pt ? "My waypoints" : GROUP[l.k] ?? "Other", prio: prioOf(l) }))
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.prio - b.prio || a.label.localeCompare(b.label))
    .map(({ value, label, group }) => ({ value, label, group }));
}

/** where a globe opens: the selected site, else a waypoint, else the first landing zone, else the sites' mean longitude */
export function globeStart(sites: Site[], sel: string): { lat: number; lon: number } {
  const ground = sites.filter((s) => !s.orbit);
  const pick = ground.find((s) => s.l.id === sel) ?? ground.find((s) => s.l.pt) ?? ground.find((s) => s.l.k === "lz");
  if (pick) return { lat: Math.max(-60, Math.min(60, pick.ll.lat)), lon: pick.ll.lon };
  if (!ground.length) return { lat: 20, lon: 0 };
  let x = 0, y = 0;
  for (const s of ground) { x += Math.cos((s.ll.lon * Math.PI) / 180); y += Math.sin((s.ll.lon * Math.PI) / 180); }
  return { lat: 20, lon: Math.hypot(x, y) < 1e-9 ? 0 : (Math.atan2(y, x) * 180) / Math.PI };
}
