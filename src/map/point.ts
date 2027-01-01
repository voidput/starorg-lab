// A bare spot on a planet or moon as a selection, so a link can name a place the game files have no object for:
//   map.html?sys=Nyx&sel=p:Nyx1:-842841_-350728_408189&pn=Meet%20here&surf=Nyx1
// The numbers are whole metres in the body's own turning frame, as `loc` in map-sites.json. `_` and not `,` between
// them: Codex takes letters, digits and _ - : . in a place id (docs/open-in-codex.md). Pure (tests/map_point.test.ts).
import type { Index, Loc, Vec3 } from "./data.ts";
import { ORBIT_ALT } from "./scene.ts";

const POINT_ID = /^p:([A-Za-z0-9_]{1,40}):(-?\d{1,9})_(-?\d{1,9})_(-?\d{1,9})$/;
export const MAX_POINT_NAME = 80;

export const isPointId = (id: string) => POINT_ID.test(id);
export const pointId = (body: string, loc: Vec3) => `p:${body}:${loc.map((x) => (Math.round(x) + 0).toFixed(0)).join("_")}`;
/** the spot at a latitude / longitude (degrees), `alt` metres over the radius, in the body's own frame */
export function pointAt(lat: number, lon: number, radius: number, alt = 0): Vec3 {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180, d = radius + alt;
  return [d * Math.cos(la) * Math.cos(lo), d * Math.cos(la) * Math.sin(lo), d * Math.sin(la)];
}
/** a name from a link, fit to show: trimmed, without control or invisible format characters, cut to length */
export const pointName = (raw: string) => Array.from(raw.replace(/[\p{Cc}\p{Cf}]/gu, "").trim()).slice(0, MAX_POINT_NAME).join("").trim();

/** the spot an id names, or undefined: not a point id, no such planet or moon, or not near its ground */
export function pointLoc(ix: Index, id: string, name = ""): Loc | undefined {
  const m = POINT_ID.exec(id), body = m ? ix.byId.get(m[1]) : undefined;
  if (!m || !body || (body.k !== "planet" && body.k !== "moon")) return undefined;
  const loc: Vec3 = [Number(m[2]), Number(m[3]), Number(m[4])];
  const R = body.body?.radius ?? body.r, d = Math.hypot(...loc);
  if (d < R * 0.9 || d > R + ORBIT_ALT) return undefined;
  return { id, n: pointName(name) || "Waypoint", k: "poi", s: body.s, p: body.id, tw: body.id, loc, r: 1, pt: 1 };
}

/** the index plus marked points (the same index when none can be placed); of two on one spot the first counts */
export function withPoints(ix: Index, list: { id: string; n: string }[]): Index {
  const add = new Map<string, Loc>();
  for (const w of list) {
    const l = add.has(w.id) ? undefined : pointLoc(ix, w.id, w.n);
    if (l) add.set(l.id, l);
  }
  if (!add.size) return ix;
  const world = new Map(ix.world), byId = new Map(ix.byId), bySystem = new Map(ix.bySystem);
  for (const l of add.values()) {
    const b = ix.world.get(l.tw!);
    if (b) world.set(l.id, [b[0] + l.loc![0], b[1] + l.loc![1], b[2] + l.loc![2]]);
    byId.set(l.id, l);
    bySystem.set(l.s, [...(bySystem.get(l.s) ?? []), l]);
  }
  return { ...ix, world, byId, bySystem, D: { ...ix.D, locations: [...ix.D.locations, ...add.values()] } };
}
