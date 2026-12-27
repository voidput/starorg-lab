// Where a pasted position is: nearest places, zones it is inside, height / latitude / longitude over a turning body.
// Pure (node tests: tests/position_locate.test.ts). Works on a small `Place` shape so the map (map*.json) and the
// snare planner (snares/universe*.json) can both feed it. Every model choice is named where it is made:
// - a position is system frame, metres (assumed; spec open question 1);
// - inside a body's rotating zone a parked ship turns with the body, so the point is advanced by the turn since the fix;
// - a place that turns with a body is only placed when that body's turn is known (calibrated), else it is left out
//   of "nearest" and counted under the body;
// - longitude needs the turn; latitude and height do not (the turn is about the body's z axis).
import { latLon } from "../../map/geo.ts";
import type { Vec3 } from "./parse.ts";
import type { Turns } from "./store.ts";

export interface Place {
  id: string;
  name: string;
  kind: string;
  /** system-frame position, metres (ignored for a place that turns with a body) */
  pos?: Vec3;
  /** offset from the body it turns with (`tw`), body frame at the baked instant, metres */
  loc?: Vec3;
  tw?: string;
  /** planet / moon: radius, hours per turn, rotating-zone radius (metres) */
  radius?: number;
  spin?: number;
  grid?: number;
  /** quantum arrival, armistice, monitored and jammer radii, metres */
  q?: number;
  arm?: number;
  mon?: number;
  jam?: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: Vec3, b: Vec3) => len(sub(a, b));
const norm = (deg: number) => ((deg % 360) + 360) % 360;

/** turn `v` about the z axis by `deg` degrees (same maths as src/snares/lib/spin.ts rotateZ) */
export function rotateZ(v: Vec3, deg: number): Vec3 {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}
/** degrees a body that turns once in `spin` hours turns in `seconds` (spin.ts turnIn) */
export const turnIn = (spin: number | undefined, seconds: number) => (spin && spin > 0 ? (360 * seconds) / (spin * 3600) : 0);

/** the turn that puts a place with body offset `loc` nearest `position` (spin.ts turnFrom), degrees; undefined when on the axis */
export function turnFrom(position: Vec3, loc: Vec3, body: Vec3): number | undefined {
  const dx = position[0] - body[0], dy = position[1] - body[1];
  if (Math.hypot(dx, dy) < 1 || Math.hypot(loc[0], loc[1]) < 1) return undefined;
  return norm(((Math.atan2(dy, dx) - Math.atan2(loc[1], loc[0])) * 180) / Math.PI);
}

/** how far north or south of a site (metres over the ground) a fix may be and still be offered as standing there, and
 * how high over the body's radius it may be (the files give a site no ground height) (model choices) */
export const STAND_TOL = 1500;
export const STAND_ALT = 12_000;

/** the sites of `body` a fix could be standing at: a turn about the axis does not change a point's latitude, so a site
 * at the fix's latitude is on the fix's circle whatever the turn. Several sites can share a latitude: the caller asks.
 * Each comes with the turn that puts it under the fix and how far off its latitude the fix is; nearest match first. */
export function standingAt(pos: Vec3, body: Place, places: Place[], tol = STAND_TOL): { place: Place; deg: number; miss: number }[] {
  if (!body.pos) return [];
  const rel = sub(pos, body.pos), r = len(rel), R = body.radius ?? r, out: { place: Place; deg: number; miss: number }[] = [];
  if (!(r > 0) || Math.abs(r - R) > STAND_ALT) return out;
  const lat = Math.asin(rel[2] / r);
  for (const p of places) {
    if (p.tw !== body.id || !p.loc) continue;
    const d = len(p.loc);
    if (!(d > 0) || Math.abs(d - R) > STAND_ALT) continue;
    const miss = Math.abs(Math.asin(p.loc[2] / d) - lat) * R;
    if (miss > tol) continue;
    const deg = turnFrom(pos, p.loc, body.pos);
    if (deg !== undefined) out.push({ place: p, deg, miss });
  }
  return out.sort((a, b) => a.miss - b.miss);
}

/** a body's turn at `when` (ms), from a calibration advanced at its turn rate; undefined when never calibrated */
export function turnAt(turns: Turns, body: Place, when: number): number | undefined {
  const tf = turns[body.id];
  return tf ? norm(tf.deg + turnIn(body.spin, (when - tf.t) / 1000)) : undefined;
}

const isBody = (p: Place) => !!p.spin || p.kind === "planet" || p.kind === "moon";

/** the turning body whose rotating zone holds `p` (smallest zone when they nest) */
export function hostOf(p: Vec3, places: Place[]): Place | undefined {
  let best: Place | undefined;
  for (const b of places) {
    if (!b.pos || !b.grid || !b.spin || !isBody(b)) continue;
    if (dist(p, b.pos) < b.grid && (!best || b.grid < best.grid!)) best = b;
  }
  return best;
}

/** the fix carried along by its host body's turn since it was taken: where a ship parked there is now */
export function advance(pos: Vec3, t: number, now: number, places: Place[]): { at: Vec3; host?: Place; deg: number } {
  const host = hostOf(pos, places);
  if (!host?.pos) return { at: pos, deg: 0 };
  const deg = turnIn(host.spin, Math.max(0, now - t) / 1000);
  return { at: add(host.pos, rotateZ(sub(pos, host.pos), deg)), host, deg };
}

/** a body's turn by the clock at `at` (src/snares/lib/spin.ts clockTurn), undefined when it has none. Passed in, so
 * this file stays free of the JSON import node tests cannot load. */
export type Clock = (body: { id: string; spin: number }, at: number) => number | undefined;

/** where a place is at `now`: exact, or undefined when it turns with a body whose turn is unknown (no calibration
 * of the player's own and no clock for it) */
export function placeAt(place: Place, byId: Map<string, Place>, turns: Turns, now: number, clock?: Clock): Vec3 | undefined {
  const body = place.tw ? byId.get(place.tw) : undefined;
  if (place.loc && body?.pos) {
    if (!body.spin) return add(body.pos, place.loc);
    const deg = turnAt(turns, body, now) ?? clock?.({ id: body.id, spin: body.spin }, now);
    return deg === undefined ? undefined : add(body.pos, rotateZ(place.loc, deg));
  }
  return place.pos;
}

export type ZoneKind = "arm" | "mon" | "jam" | "q" | "grid";
export interface Zone { kind: ZoneKind; place: Place; r: number; /** false: a turning place whose turn is unknown might put the point inside */ sure: boolean }
export interface Near { place: Place; d: number }
export interface Over {
  body: Place; alt: number; lat: number; lon?: number;
  /** degrees the point was advanced by the turn since the fix */
  advanced: number;
  /** where `lon` comes from: the player's own calibration, or the turn clock (worked out, checked at few bodies) */
  lonFrom?: "turn" | "clock";
}
export interface Located {
  /** the point now (advanced when inside a rotating zone) */
  at: Vec3;
  nearest: Near[];
  zones: Zone[];
  over?: Over;
  /** places that turn with the host body and were left out of "nearest" (turn unknown) */
  unturned: number;
  /** farther from the star than every placed thing × 1.5: probably another system's position */
  farOut: boolean;
}

/** a system is only picked for a point when its nearest place is this many times closer than any other system's (model choice) */
export const GUESS_MARGIN = 10;

/** the system a point is read in, by the nearest place with a position of its own: every system has its own frame
 * with its star at the centre, so the same numbers are a point in each. Undefined when no system is clearly nearest
 * (deep space, or fewer than one place): the caller keeps its own choice. */
export function guessSystem(pos: Vec3, bySystem: Record<string, Place[]>): string | undefined {
  const rank = Object.entries(bySystem)
    .map(([sys, places]) => ({ sys, d: places.reduce((m, p) => (p.pos ? Math.min(m, dist(pos, p.pos)) : m), Infinity) }))
    .filter((x) => Number.isFinite(x.d))
    .sort((a, b) => a.d - b.d);
  if (!rank.length) return undefined;
  return rank.length === 1 || rank[1].d >= Math.max(rank[0].d, 1) * GUESS_MARGIN ? rank[0].sys : undefined;
}

export const ZONE_KINDS: ZoneKind[] = ["arm", "mon", "jam", "q", "grid"];
/** sanity margin on the system's extent (model choice) */
export const FAR_OUT = 1.5;

/** everything about a fix at `pos`, taken at `t`, seen at `now`; `clock` gives a longitude, and places the sites that
 * turn with a body, without a calibration */
export function locate(pos: Vec3, t: number, now: number, places: Place[], turns: Turns, limit = 5, clock?: Clock): Located {
  const byId = new Map(places.map((p) => [p.id, p]));
  const { at, host, deg } = advance(pos, t, now, places);
  const nearest: Near[] = [];
  const zones: Zone[] = [];
  let unturned = 0;
  const star = places.find((p) => p.kind === "star")?.pos ?? [0, 0, 0];
  let reach = 0;
  for (const pl of places) {
    const p = placeAt(pl, byId, turns, now, clock);
    if (p) {
      const d = dist(at, p);
      nearest.push({ place: pl, d });
      if (pl.pos) reach = Math.max(reach, dist(pl.pos, star));
      for (const k of ["arm", "mon", "jam", "q"] as const) {
        const r = pl[k];
        if (r && d < r) zones.push({ kind: k, place: pl, r, sure: true });
      }
      if (pl === host) zones.push({ kind: "grid", place: pl, r: pl.grid!, sure: true });
      continue;
    }
    // turns with a body whose turn is unknown: the place is somewhere on a circle about the body's axis
    const body = pl.tw ? byId.get(pl.tw) : undefined;
    if (!body?.pos || !pl.loc) continue;
    if (body === host) unturned++;
    const db = dist(at, body.pos), dl = len(pl.loc);
    for (const k of ["arm", "mon", "jam", "q"] as const) {
      const r = pl[k];
      if (!r) continue;
      if (db + dl < r) zones.push({ kind: k, place: pl, r, sure: true });
      else if (Math.abs(db - dl) < r) zones.push({ kind: k, place: pl, r, sure: false });
    }
  }
  nearest.sort((a, b) => a.d - b.d);
  zones.sort((a, b) => ZONE_KINDS.indexOf(a.kind) - ZONE_KINDS.indexOf(b.kind) || Number(b.sure) - Number(a.sure) || a.r - b.r);
  let over: Over | undefined;
  if (host?.pos) {
    // height and latitude from the fix itself (a turn about z changes neither); longitude only with a known turn
    const rel = sub(pos, host.pos);
    const ll = latLon(rel, host.radius ?? 0);
    // the player's own calibration first, else the turn clock at the moment of the fix (as the map and daylight pages)
    const own = turnAt(turns, host, t);
    const turnThen = own ?? clock?.({ id: host.id, spin: host.spin ?? 0 }, t);
    over = { body: host, alt: ll.alt, lat: ll.lat, advanced: deg,
      ...(turnThen === undefined ? {} : { lon: latLon(rotateZ(rel, -turnThen), host.radius ?? 0).lon, lonFrom: own === undefined ? "clock" as const : "turn" as const }) };
  }
  return { at, nearest: nearest.slice(0, limit), zones, over, unturned, farOut: reach > 0 && dist(at, star) > reach * FAR_OUT };
}
