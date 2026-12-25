/**
 * Places that turn with a planet or moon.
 *
 * A body's container has a rotating zone (`grid`): everything it places inside
 * turns with the body once per `spin` hours, about the body's z axis. That is
 * the surface (cities, outposts) and low orbit alike: Everus Harbor, Port
 * Tressler and Seraphim ride their planet's turn, and so do the four orbital
 * markers round its equator (see lib/markers.ts). The two pole markers sit on
 * the axis and stay put; moons and Lagrange stations sit outside any rotating
 * zone and hold still.
 *
 * The game files give the rate of the turn, not where it is at any moment. The
 * planner takes it from a clock with a fitted offset per body (`clockTurn`); a
 * pilot can fix a body's turn from a reading, kept as degrees off the clock
 * (`withFix`). What a spot is worth is said over time: how long it holds as the
 * place turns away.
 */

import turnOffsets from "./turnOffsets.json";
import type { Body } from "./types";
import { add, distance, sub, type Vec3 } from "./vec";

/** How far each turning body has turned from the baked instant, degrees, by body id. */
export type Turns = Record<string, number>;

export function rotateZ(v: Vec3, degrees: number): Vec3 {
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

const norm = (degrees: number) => ((degrees % 360) + 360) % 360;

/** The instant the turn clock counts from: 2020-01-01 00:00 UTC, in milliseconds. */
export const TURN_EPOCH = Date.UTC(2020, 0, 1);
const OFFSETS: Record<string, number> = turnOffsets;

/**
 * How far a body has turned at a moment (milliseconds since 1970, as
 * `Date.now()`), degrees from the baked instant. The turn runs on a clock:
 * `offset + 360 × (hours since TURN_EPOCH / hours per turn)`. The hours per
 * turn are from the game files; the offset per body (lib/turnOffsets.json) is
 * fitted, the files hold none. Checked against jump stops logged on
 * 2026-12-23 at Hurston, Crusader, Arial and Aberdeen: 0.01 to 0.14 degrees
 * off. The other bodies' offsets are unchecked, and whether an offset holds
 * across a game patch is not known. Undefined for a body with no turn or no
 * offset.
 */
export function clockTurn(body: Pick<Body, "id" | "spin">, at: number): number | undefined {
  const offset = OFFSETS[body.id];
  if (!body.spin || offset === undefined) return undefined;
  const turns = (at - TURN_EPOCH) / (body.spin * 3_600_000);
  return norm(offset + (turns - Math.floor(turns)) * 360);
}

/** The clock's turn for every body that has one. */
export function clockTurns(bodies: Body[], at: number): Turns {
  const out: Turns = {};
  for (const b of bodies) {
    const degrees = clockTurn(b, at);
    if (degrees !== undefined) out[b.id] = degrees;
  }
  return out;
}

/** Degrees folded into -180..180. */
export const signed = (degrees: number) => norm(degrees + 180) - 180;

/**
 * The turn of every body: the clock's (see `clockTurns`) with a pilot's fix
 * added for a body that has one. A fix is kept as degrees off the clock, not as
 * an angle, so a plan saved or shared hours ago still turns with the body: an
 * offset the clock gets wrong stays wrong by the same amount. A body with no
 * clock takes its fix as the angle itself.
 */
export function withFix(clocked: Turns, fix: Turns): Turns {
  const out: Turns = { ...clocked };
  for (const [id, degrees] of Object.entries(fix)) out[id] = norm((clocked[id] ?? 0) + degrees);
  return out;
}

/** The fix that puts a body at `degrees` now, given the clock's turn for it (none: the angle itself). */
export const fixFor = (degrees: number, clock: number | undefined): number => signed(degrees - (clock ?? 0));

/** The body a place turns with, when it turns at all. */
export function carrierOf(place: Body, byId: Map<string, Body>): Body | undefined {
  const body = place.rides ? byId.get(place.rides) : undefined;
  return body?.spin && place.local ? body : undefined;
}

/**
 * The bodies with every place in a rotating zone moved to where its body's
 * turn puts it. Surface places stay on their body's centre, which is how the
 * planner treats them. Returns the same array when nothing has turned.
 */
export function turned(bodies: Body[], turns: Turns): Body[] {
  if (!Object.values(turns).some((d) => norm(d) !== 0)) return bodies;
  const byId = new Map(bodies.map((b) => [b.id, b]));
  return bodies.map((place) => {
    const body = carrierOf(place, byId);
    const degrees = body ? norm(turns[body.id] ?? 0) : 0;
    if (!body || !place.local || place.on || degrees === 0) return place;
    return { ...place, pos: add(body.pos, rotateZ(place.local, degrees)) };
  });
}

/** Speed a turning place moves through space at, metres per second. */
export function turnSpeed(place: Body, body: Body): number {
  if (!place.local || !body.spin) return 0;
  return (2 * Math.PI * Math.hypot(place.local[0], place.local[1])) / (body.spin * 3600);
}

/** Degrees a body turns in `seconds`. */
export const turnIn = (body: Body, seconds: number) => (body.spin ? (360 * seconds) / (body.spin * 3600) : 0);

/**
 * The turn that puts `place` nearest a position read in game, degrees: stand
 * at the place, read `/showlocation`, and the plan's turn matches the game's.
 */
export function turnFrom(position: Vec3, place: Body, body: Body): number | undefined {
  if (!place.local) return undefined;
  const dx = position[0] - body.pos[0];
  const dy = position[1] - body.pos[1];
  if (Math.hypot(dx, dy) < 1 || Math.hypot(place.local[0], place.local[1]) < 1) return undefined;
  return norm(((Math.atan2(dy, dx) - Math.atan2(place.local[1], place.local[0])) * 180) / Math.PI);
}

/**
 * Farthest a pasted reading may sit off a place's circle and still set the
 * turn, metres (see `turnMiss`). A jump to a station ends 24 km out, and a
 * reading there was 0.97 to 1.03 degrees off at Everus Harbor (16 to 25 km at
 * Hurston's markers); one parked 2.5 km out was 0.024 degrees off. The three
 * jump-end readings in the log score 6.7 to 22.5 km, the parked one 2.5 km.
 */
export const TURN_PASTE_LIMIT = 4_000;

/**
 * The least distance a reading can be from `place` over every turn of `body`,
 * metres: how far off the place's circle about the body's axis it is. A
 * reading taken at the place gives about 0; one taken at the end of a jump
 * there, 24 km out, gives several km. It is a lower bound on the reading's
 * real distance from the place: a reading off only along the circle (ahead or
 * behind the place in its turn) scores 0 here and still sets a wrong turn.
 */
export function turnMiss(position: Vec3, place: Body, body: Body): number {
  const local = place.local ?? sub(place.pos, body.pos);
  const dx = position[0] - body.pos[0];
  const dy = position[1] - body.pos[1];
  const dz = position[2] - body.pos[2];
  return Math.hypot(Math.hypot(dx, dy) - Math.hypot(local[0], local[1]), dz - local[2]);
}

/**
 * Which of a body's orbital markers is nearest a place on or over it: the
 * marker a jump stops at when the place is on the far side. The equatorial
 * markers turn with the body as the place does, so the same marker stays the
 * nearest one for the whole turn and no knowledge of where the turn is needed.
 */
export function nearestMarker(place: Body, body: Body, bodies: Body[]): Body | undefined {
  if (!place.local) return undefined;
  const offset = (m: Body) => m.local ?? sub(m.pos, body.pos);
  let best: Body | undefined;
  for (const m of bodies) {
    if (m.kind !== "marker" || m.parent !== body.id) continue;
    if (!best || distance(offset(m), place.local) < distance(offset(best), place.local)) best = m;
  }
  return best;
}

/**
 * The body whose rotating zone holds a point: one with a turn whose centre is
 * nearer than its `grid`, the smallest zone when several reach. The zone's
 * radius is from the game files. That a ship at rest inside it is carried
 * round is measured only at arrival spheres, a low-orbit station's arrival
 * point and a marker (511 to 1,155 km from the centre), not near the zone's edge.
 */
export function hostOf(point: Vec3, bodies: Body[]): Body | undefined {
  let best: Body | undefined;
  for (const b of bodies) {
    if (!b.spin || !b.grid || distance(point, b.pos) >= b.grid) continue;
    if (!best || b.grid < (best.grid ?? Infinity)) best = b;
  }
  return best;
}

/**
 * Where a ship at rest at `point` inside `host`'s rotating zone is `seconds`
 * later: carried round the body's axis with it. Same measured basis as `hostOf`.
 */
export function carried(point: Vec3, host: Body, seconds: number): Vec3 {
  return add(host.pos, rotateZ(sub(point, host.pos), turnIn(host, seconds)));
}

/**
 * How long a fixed spot stays good while places turn: `coverAt(t)` is the
 * spot's coverage `t` seconds from now. Scans both ways until it drops under
 * `floor`. Seconds either side; `limit` when it never drops.
 */
export function holdWindow(coverAt: (seconds: number) => number, floor: number, step = 5, limit = 3 * 3600): { before: number; after: number } {
  const scan = (sign: 1 | -1) => {
    for (let t = step; t <= limit; t += step) if (coverAt(sign * t) < floor) return t - step;
    return limit;
  };
  return { before: scan(-1), after: scan(1) };
}

export interface Perch {
  /** Degrees north of the body's equator; negative is south. */
  latitude: number;
  /** Height above the body's surface, metres; 0 for a place on the ground. */
  height: number;
}

/**
 * Where a turning place sits on or over its body. Its path is a circle about
 * the body's axis at this latitude, so seen from over the pole it falls inside
 * the body's outline whenever the place is not over the equator.
 */
export function perchOf(place: Body, body: Body): Perch | undefined {
  if (!place.local) return undefined;
  const out = Math.hypot(place.local[0], place.local[1], place.local[2]);
  if (out === 0) return undefined;
  const surface = body.radius ?? body.obstruction ?? 0;
  return {
    latitude: (Math.asin(place.local[2] / out) * 180) / Math.PI,
    height: place.on ? 0 : Math.max(0, out - surface),
  };
}
