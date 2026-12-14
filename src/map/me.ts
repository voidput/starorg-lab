// Map side of the shared position: map.json places as `Place`s for src/shared/position/locate.ts. Pure (node tests:
// tests/position_locate.test.ts runs it on public/map.json and public/map-ptu.json).
// map.json carries each body's radius and turn rate but not its rotating-zone radius (gridRadius); that comes from the
// snare planner's universe file of the same channel (public/snares/universe*.json `grid`), read only once there is a
// position. Without it nothing counts as inside a rotating zone.
import type { Index, SystemId } from "./data.ts";
import type { Place } from "../shared/position/locate.ts";

export function placesOf(ix: Index, sys: string, grids: ReadonlyMap<string, number>): Place[] {
  const list = ix.bySystem.get(sys as SystemId);
  return (Array.isArray(list) ? list : []).map((l) => {
    const body = l.k === "planet" || l.k === "moon";
    return {
      id: l.id, name: l.n, kind: l.k, pos: l.pos, loc: l.loc, tw: l.tw,
      radius: l.body?.radius ?? (body ? l.r : undefined), spin: l.body?.rot ?? l.rot, grid: grids.get(l.id),
      q: l.q, arm: l.arm, mon: l.mon, jam: l.jam,
    };
  });
}

/** body id -> rotating-zone radius (metres) from a snares universe file; empty on anything unexpected */
export function gridsOf(raw: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const systems = (raw as { systems?: unknown })?.systems;
  if (!Array.isArray(systems)) return out;
  for (const s of systems) {
    const bodies = (s as { bodies?: unknown })?.bodies;
    if (!Array.isArray(bodies)) continue;
    for (const b of bodies) {
      const o = b as { id?: unknown; grid?: unknown };
      if (typeof o?.id === "string" && typeof o.grid === "number" && o.grid > 0) out.set(o.id, o.grid);
    }
  }
  return out;
}

/** the universe file holding the grids for a map channel, by the snare planner's naming (universe.json for LIVE,
 * universe-<channel>.json otherwise); "" for an unusable id. A file that is missing gives no grids (shown on the page). */
export const gridFileOf = (channel: string) => (channel === "live" ? "snares/universe.json" : /^[a-z0-9-]{1,16}$/.test(channel) ? `snares/universe-${channel}.json` : "");
