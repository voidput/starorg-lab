/**
 * Turns picked locations into solved legs.
 *
 * A plan is a chain: origins -> destination, optionally continuing through
 * route changes (a target drops out at a waypoint, moves a little, and spools
 * again for the next stop). Each hop is a leg with its own routes and its own
 * corridor; the routes of a later leg start where the previous leg dropped the
 * target out.
 */

import {
  bestPartialDirection,
  corridor,
  dampenPosition,
  evaluate,
  evaluateDampen,
  holdAll,
  type Corridor,
  type DropPoint,
  type Evaluation,
  type KeepOut,
  type Route,
} from "./solver";
import { MARKER_ARRIVAL } from "./markers";
import { carried, hostOf } from "./spin";
import { findPath, obstructions, stopOverOf } from "./routing";
import type { Body } from "./types";
import { add, closestOnSegment, distance, dot, normalize, scale, sub, type Vec3 } from "./vec";

/** "auto", "exact", or a radius in metres. */
export type SpreadMode = "auto" | "exact" | number;

const DEFAULT_ARRIVAL = 20_000;
/** Spread assumed around a station or point target in auto mode. */
const POINT_SPREAD = 10_000;

export const arrivalOf = (body: Body): number => body.arrival ?? DEFAULT_ARRIVAL;

/**
 * How far to the side of the straight line a jump ends, metres. Measured: every
 * stop at a Lagrange point, station, jump point or orbital marker sits this far
 * off the line from start to target, square to it (19 readings, 989 to 1,001 m).
 * Which side is not predictable and the game files do not have it, so it is a
 * ring round the drop point. Planets and moons show the same at the moment of
 * the drop; after that the ship is carried by the turn.
 */
export const ARRIVAL_OFFSET = 1_000;

/**
 * How far from an origin's centre a target may spool. Around a planet or moon
 * ships leave from anywhere in orbit, roughly its arrival radius, and the same
 * goes for a city or outpost on one; around a station or marker they leave
 * from close by.
 */
export function spreadOf(body: Body, mode: SpreadMode): number {
  if (mode === "exact") return 0;
  if (typeof mode === "number") return mode;
  return body.kind === "planet" || body.kind === "moon" || body.on ? arrivalOf(body) : POINT_SPREAD;
}

/** The body a location stands for in space: itself, or the one it sits on. */
export const anchorOf = (body: Body): string => body.on ?? body.id;

/** One armistice zone and how much room it leaves. */
export interface ArmisticeGap {
  body: Body;
  /**
   * Metres between the edge of the armistice zone and the nearest point a
   * target can end up: the edge of the snare sphere, or the dampener itself.
   * Negative when they overlap.
   */
  gap: number;
}

/** What the law looks like at a planned position. */
export interface Security {
  /** Places whose monitored zone covers the position: crime here is seen. */
  monitoredBy: Body[];
  /** Places whose jammer covers the position: a dead zone, nothing here is seen. */
  jammedBy: Body[];
  /** Nearest armistice zone, if the system has any. */
  armistice?: ArmisticeGap;
  /** The armistice zone that switches the device off here (see `disabledBy`), if any. */
  disabledBy?: Body;
}

/**
 * How close to an armistice zone a device still works, metres, from the game
 * files (`pulseGreenZoneCheckRange`, `jammerGreenZoneCheckRange`, the same on
 * every player device). Inside it the HUD reads "Q SNARE DEACTIVATED (GREEN
 * ZONE)" or "Q DAMPENER DEACTIVATED (GREEN ZONE)". That it switches the device
 * off is read from those names; whether the range is to the zone's edge or its
 * centre is not in the files, so the planner takes the edge, the safe reading.
 * Not tested in game.
 */
export const GREEN_ZONE: Record<Mode, number> = { snare: 30_000, dampen: 4_000 };

/**
 * The armistice zone that switches a device at `point` off: the nearest one
 * whose edge is closer than `range` (see `GREEN_ZONE`). Undefined when none is.
 */
export function disabledBy(point: Vec3, bodies: Body[], range: number): Body | undefined {
  let best: Body | undefined;
  let nearest = Infinity;
  for (const b of bodies) {
    if (!b.armistice || b.on) continue;
    const gap = distance(point, b.pos) - b.armistice;
    if (gap < range && gap < nearest) {
      best = b;
      nearest = gap;
    }
  }
  return best;
}

/**
 * The balls a dampener bound for `dest` has to stay out of: every armistice
 * zone near enough to matter, widened by the cut-off `greenZone`. A metre is
 * added so a spot on the surface is not flagged by rounding.
 */
export function greenZones(dest: Body, reach: number, bodies: Body[], greenZone = GREEN_ZONE.dampen): KeepOut[] {
  return bodies
    .filter((b) => b.armistice && !b.on && distance(b.pos, dest.pos) < b.armistice + greenZone + arrivalOf(dest) + reach)
    .map((b) => ({ centre: b.pos, radius: b.armistice! + greenZone + 1 }));
}

/** How far from the destination a snare sits in corridor `c`: `placement` 0 is its near end, 1 its far end. */
export function placeIn(c: Corridor, placement: number): number {
  if (!c.feasible) return c.minDistance;
  // Geometric interpolation: the corridor spans orders of magnitude.
  return c.minDistance * Math.pow(c.maxDistance / c.minDistance, Math.min(1, Math.max(0, placement)));
}

/**
 * The armistice zone that switches a snare in corridor `c` off at `placement`.
 * The corridor itself only keeps clear of the destination's own zone
 * (`snareArrival`); this finds a neighbour's, such as a gateway's beside its
 * jump point.
 */
export function corridorDisabledBy(c: Corridor, dest: Body, placement: number, bodies: Body[], greenZone = GREEN_ZONE.snare): Body | undefined {
  return disabledBy(add(dest.pos, scale(c.direction, placeIn(c, placement))), bodies, greenZone);
}

/** Whether a switched-off snare leg has a spot elsewhere in its corridor where the device works. */
export function clearElsewhere(leg: Leg, bodies: Body[], greenZone = GREEN_ZONE.snare): boolean {
  if (leg.mode !== "snare" || !leg.corridor.feasible) return false;
  for (let i = 0; i <= 40; i++) if (!corridorDisabledBy(leg.corridor, leg.dest, i / 40, bodies, greenZone)) return true;
  return false;
}

/**
 * The routes of an infeasible snare leg that are too short for it: the snare
 * reaches into the area their ships leave from, so some have not jumped yet
 * when they are already inside it. The other way to fail is routes that lie too
 * far apart.
 */
export function tooShort(leg: Leg): Route[] {
  if (leg.mode !== "snare" || leg.corridor.feasible) return [];
  return leg.routes.filter((r, i) => {
    const along = leg.evaluation.routes[i].along;
    return along > 0 && along > distance(r.origin, leg.dest.pos) - r.spread - leg.reach;
  });
}

/** Places whose monitor zone jammer covers `point`: a comm dead zone. Nearest first. */
export function jammedAt(point: Vec3, bodies: Body[]): Body[] {
  return bodies
    .filter((b) => b.jammer && !b.on && distance(b.pos, point) <= b.jammer)
    .sort((a, b) => distance(a.pos, point) - distance(b.pos, point));
}

/**
 * Places whose monitored zone contains `point`, nearest first. None inside a jammer's
 * dead zone: a jammer cancels every monitored zone that reaches into it.
 */
export function monitoredAt(point: Vec3, bodies: Body[]): Body[] {
  if (jammedAt(point, bodies).length > 0) return [];
  return bodies
    .filter((b) => b.monitored && !b.on && distance(b.pos, point) <= b.monitored)
    .sort((a, b) => distance(a.pos, point) - distance(b.pos, point));
}

/**
 * The armistice zone nearest a device at `point`. `reach` is how far from the
 * point a caught target may sit: the snare radius, or 0 for a dampener.
 */
export function nearestArmistice(point: Vec3, reach: number, bodies: Body[]): ArmisticeGap | undefined {
  let best: ArmisticeGap | undefined;
  for (const body of bodies) {
    if (!body.armistice || body.on) continue;
    const gap = distance(body.pos, point) - body.armistice - reach;
    if (!best || gap < best.gap) best = { body, gap };
  }
  return best;
}

/**
 * The arrival radius to plan against: the real one, pushed out when the
 * destination has an armistice zone, so the snare sphere ends up at least
 * `standoff` clear of it. A target pulled out right beside an armistice zone
 * just flies in.
 */
export function effectiveArrival(dest: Body, standoff: number): number {
  return dest.armistice ? Math.max(arrivalOf(dest), dest.armistice + standoff) : arrivalOf(dest);
}

/**
 * The arrival radius a snare's corridor is solved against: `effectiveArrival`,
 * pushed out further when the device would sit within `greenZone` of the
 * destination's own armistice zone, where the game switches it off. This one
 * holds whether or not the pilot cares about the armistice.
 */
export function snareArrival(dest: Body, standoff: number, radius: number, greenZone = GREEN_ZONE.snare): number {
  const arrival = effectiveArrival(dest, standoff);
  return dest.armistice ? Math.max(arrival, dest.armistice + greenZone - radius) : arrival;
}

/**
 * Where to catch traffic bound for `dest`: the place itself, or, for a gateway
 * station, the hidden jump point every far jump stops at first. The hop on from
 * the jump point is 39 to 52 km in Stanton, so it starts too close in for a
 * snare of `reach` to sit on it outside the station's arrival sphere: the last
 * run worth catching is the one into the jump point. Measured: G3 and J4 stop
 * 18,000 m short of the jump point + 1,000 m to the side, G4 hops on to the
 * gateway and stops 24,000 m short.
 */
export function catchDest(dest: Body, bodies: Body[], reach: number): Body {
  if (dest.kind !== "jump" || dest.hidden) return dest;
  const stop = stopOverOf(dest, bodies);
  if (!stop || stop.kind !== "jump" || !stop.hidden) return dest;
  return distance(stop.pos, dest.pos) - arrivalOf(stop) < arrivalOf(dest) + reach ? stop : dest;
}

/**
 * For a snare leg into a place picked by hand whose traffic is better caught
 * elsewhere (a gateway: see `catchDest`), the place to plan it at instead;
 * undefined when the leg is fine as it is. A dampener waits at the arrival
 * sphere itself, so this is for snare legs only.
 */
export function catchElsewhere(leg: Leg, bodies: Body[]): Body | undefined {
  if (leg.mode !== "snare") return undefined;
  const at = catchDest(leg.dest, bodies, leg.reach);
  return at.id !== leg.dest.id ? at : undefined;
}

export interface Blockage {
  routeId: string;
  by: Body;
}

/**
 * "snare": sit out on the routes and pull targets out of quantum.
 * "dampen": sit where targets drop out and stop them spooling again.
 */
export type Mode = "snare" | "dampen";

export interface Leg {
  index: number;
  mode: Mode;
  /** Reach of the device in this mode: snare radius or dampener range, metres. */
  reach: number;
  /** Where each route drops out on the destination's arrival sphere. */
  drops: DropPoint[];
  dest: Body;
  routes: Route[];
  corridor: Corridor;
  /** Distance from the destination the snare is placed at. */
  distance: number;
  /** Direction used: the corridor's, or the best partial one when infeasible. */
  direction: Vec3;
  snare: Vec3;
  evaluation: Evaluation;
  blocked: Blockage[];
  security: Security;
}

export interface PlanInput {
  bodies: Body[];
  originIds: string[];
  /** Destinations in travel order; all but the last are route changes. */
  destIds: string[];
  spread: SpreadMode;
  /** How far a target may move after dropping out at a route change, metres. */
  drift: number;
  radius: number;
  /** Where in the corridor to sit, 0 (nearest the destination) to 1 (farthest). */
  placement: number;
  mode?: Mode;
  /** Dampener range, metres. Used in "dampen" mode. */
  dampenRange?: number;
  /** Distance to keep between the snare sphere and an armistice zone, metres. */
  standoff?: number;
  /** How close to an armistice zone the device still works, metres; `GREEN_ZONE` for the mode when unset. */
  greenZone?: number;
}

export { obstructions };

/**
 * Spread of a route that restarts at a stop: the target drops out there and
 * spools again. Never below the 1,000 m the drop itself lands off the line.
 */
const restartSpread = (drift: number) => Math.max(drift, ARRIVAL_OFFSET);

/**
 * How long a ship sits at a stop-over before it jumps on, seconds: shortest
 * and longest. Measured: 23 prompt continuations in the log took 10.1 to 25.9 s
 * from drop to drop, less the planner's own travel time for the second run,
 * median about 17 s. One pilot, two drives (VK-00, XL-1), times to the whole
 * second. Other pilots, slower drives and NPCs are not measured; one that
 * waits longer restarts from farther round. The old model, [12, 45] s from the
 * drives' cooldown and spool, was under-run by the readings.
 */
export const STOP_DWELL: [number, number] = [10, 26];

/**
 * Where a route restarts after dropping out at `point`. A stop inside a
 * body's rotating zone (a planet's or moon's arrival sphere) does not hold
 * still: the ship is carried round with the body while it cools down and
 * spools, 739 m/s on Hurston's arrival sphere and 2,728 m/s on Crusader's
 * (measured: see `hostOf`). So the restart is the middle of the arc it rides
 * during `STOP_DWELL`, and the spread takes in half that arc on top of the
 * drift. Outside any zone the stop is the point itself.
 */
export function restartAt(point: Vec3, bodies: Body[], drift: number): { origin: Vec3; spread: number } {
  const host = hostOf(point, bodies);
  if (!host) return { origin: point, spread: restartSpread(drift) };
  const origin = carried(point, host, (STOP_DWELL[0] + STOP_DWELL[1]) / 2);
  const half = distance(origin, carried(point, host, STOP_DWELL[1]));
  return { origin, spread: Math.max(Math.hypot(drift, half), ARRIVAL_OFFSET) };
}

/**
 * Spread of a route restarted at an orbital marker it stopped at: the stop
 * lands 1,000 m short of the marker and 1,000 m to the side, so √2 km from it.
 * Measured at Q2, T2 and T4: 1,414.2 to 1,414.7 m.
 */
export const MARKER_STOP_SPREAD = Math.hypot(MARKER_ARRIVAL, ARRIVAL_OFFSET);

/**
 * The route as the game plots it. A far start to a place that belongs to
 * something bigger first jumps to that (see `stopOverOf`): the route is
 * restarted on the stop-over's arrival sphere, on the side it came from, once
 * the start is outside the stop-over's adoption radius. On a turning body's
 * sphere the ship is carried while it waits, so the restart is moved along
 * with it (see `restartAt`). Then, if the straight
 * line on to `dest` is blocked, it is restarted from the last orbital marker the
 * jump has to stop at. These stops are the game's own, not the pilot's choice:
 * every one measured sits at the arrival radius + 1,000 m to the side (22+
 * stops), so the restart's spread is that offset (or the carried arc), not the
 * route-change drift. A route with no clear way round is returned as it was at
 * that point, and shows up as blocked.
 */
export function plotted(route: Route, dest: Body, bodies: Body[]): Route {
  const stop = stopOverOf(dest, bodies);
  if (stop?.adoption && distance(route.origin, stop.pos) > stop.adoption) {
    const before = findPath(route.origin, stop.pos, bodies, new Set([stop.id]));
    if (before) {
      const cameFrom = before[before.length - 1]?.pos ?? route.origin;
      const dropped = add(stop.pos, scale(normalize(sub(cameFrom, stop.pos)), arrivalOf(stop)));
      const { origin: at, spread } = restartAt(dropped, bodies, 0);
      route = {
        ...route,
        label: `${route.label} › ${stop.name}`,
        origin: at,
        spread,
        from: route.from ?? route.origin,
        via: [...(route.via ?? []), ...before.map((b) => ({ id: b.id, name: b.name, pos: b.pos })), { id: stop.id, name: stop.name, pos: dropped }],
      };
    }
  }

  const stops = findPath(route.origin, dest.pos, bodies, new Set([anchorOf(dest)]));
  const last = stops?.[stops.length - 1];
  if (!stops || !last) return route;
  return {
    ...route,
    label: `${route.label} › ${last.name}`,
    origin: last.pos,
    spread: MARKER_STOP_SPREAD,
    from: route.from ?? route.origin,
    via: [...(route.via ?? []), ...stops.map((b) => ({ id: b.id, name: b.name, pos: b.pos }))],
  };
}

/**
 * Where each route ends its jump: on the arrival sphere, on the side it came
 * from. The point is the centre of the ring the drop really lands on, so the
 * spread carries `ARRIVAL_OFFSET` on top of the route's own.
 */
export function dropPoints(dest: Body, routes: Route[]): DropPoint[] {
  const arrival = arrivalOf(dest);
  return routes.map((r) => {
    const v = sub(r.origin, dest.pos);
    const total = Math.hypot(v[0], v[1], v[2]);
    return {
      id: r.id,
      point: add(dest.pos, scale(normalize(v), arrival)),
      // The route's cone has narrowed to this by the time it reaches the sphere.
      spread: (total > 0 ? (r.spread * Math.min(arrival, total)) / total : 0) + ARRIVAL_OFFSET,
    };
  });
}

/** How well a device at `point` does against a leg's routes, in the leg's mode. */
export function evaluateLeg(leg: Leg, point: Vec3): Evaluation {
  return leg.mode === "dampen"
    ? evaluateDampen(leg.drops, point, leg.reach)
    : evaluate(leg.dest.pos, leg.routes, point, leg.reach);
}

/**
 * How well the device of `leg` does at `point` against `solved`'s routes: the
 * same plan solved again (later in the turn, say), with `leg`'s own reach and
 * mode and only the routes `leg` is after. `leg` may be a fleet ship's, whose
 * device differs from the lead's that `solved` was planned with.
 */
export function evaluateFor(leg: Leg, solved: Leg, point: Vec3): Evaluation {
  const ids = new Set(leg.routes.map((r) => r.id));
  return evaluateLeg(
    { ...solved, reach: leg.reach, mode: leg.mode, routes: solved.routes.filter((r) => ids.has(r.id)), drops: solved.drops.filter((d) => ids.has(d.id)) },
    point,
  );
}

export function solveLeg(
  index: number,
  dest: Body,
  routes: Route[],
  bodies: Body[],
  radius: number,
  placement: number,
  ignore: Set<string>,
  mode: Mode = "snare",
  dampenRange = 0,
  standoff = 0,
  greenZone = GREEN_ZONE[mode],
): Leg {
  const drops = dropPoints(dest, routes);
  const blocked: Blockage[] = [];
  for (const route of routes) {
    for (const by of obstructions(route.origin, dest.pos, bodies, new Set([...ignore, anchorOf(dest)]))) {
      blocked.push({ routeId: route.id, by });
    }
  }

  if (mode === "dampen") {
    const position = routes.length > 0 ? dampenPosition(drops, dampenRange, greenZones(dest, dampenRange, bodies, greenZone)) : dest.pos;
    const evaluation = evaluateDampen(drops, position, dampenRange);
    const dist = distance(position, dest.pos);
    const direction = normalize(sub(position, dest.pos));
    return {
      index,
      mode,
      reach: dampenRange,
      drops,
      dest,
      routes,
      // A dampener has one best spot, not a stretch of them.
      corridor: {
        direction,
        phi: 0,
        minDistance: dist,
        maxDistance: dist,
        feasible: routes.length > 0 && evaluation.margin >= 0,
      },
      distance: dist,
      direction,
      snare: position,
      evaluation,
      blocked,
      security: {
        monitoredBy: monitoredAt(position, bodies),
        jammedBy: jammedAt(position, bodies),
        armistice: nearestArmistice(position, 0, bodies),
        disabledBy: disabledBy(position, bodies, greenZone),
      },
    };
  }

  // Never inside the destination's own green-zone cut-off, whatever the stand-off.
  const c = corridor(dest.pos, routes, { radius, arrival: snareArrival(dest, standoff, radius, greenZone) });
  const dist = placeIn(c, placement);
  let direction = c.direction;
  if (!c.feasible && routes.length > 0) {
    direction = bestPartialDirection(dest.pos, routes, radius, dist, c.direction);
  }

  const snare = add(dest.pos, scale(direction, dist));
  return {
    index,
    mode,
    reach: radius,
    drops,
    dest,
    routes,
    corridor: c,
    distance: dist,
    direction,
    snare,
    evaluation: evaluate(dest.pos, routes, snare, radius),
    blocked,
    security: {
      monitoredBy: monitoredAt(snare, bodies),
      jammedBy: jammedAt(snare, bodies),
      armistice: nearestArmistice(snare, radius, bodies),
      disabledBy: disabledBy(snare, bodies, greenZone),
    },
  };
}

export function solvePlan(input: PlanInput): Leg[] {
  const byId = new Map(input.bodies.map((b) => [b.id, b]));
  const origins = input.originIds.map((id) => byId.get(id)).filter((b): b is Body => !!b);
  const dests = input.destIds.map((id) => byId.get(id)).filter((b): b is Body => !!b);
  if (origins.length === 0 || dests.length === 0) return [];

  const legs: Leg[] = [];
  // Two origins on one body (a city and its planet) are one route, and an
  // origin on the destination's own body is no route at all.
  const seen = new Set([anchorOf(dests[0])]);
  let routes: Route[] = origins
    .filter((o) => !seen.has(anchorOf(o)) && !!seen.add(anchorOf(o)))
    .map((o) => ({ id: o.id, label: o.name, origin: o.pos, spread: spreadOf(o, input.spread) }));
  let ignore = new Set(origins.map(anchorOf));

  for (let i = 0; i < dests.length; i++) {
    const dest = dests[i];
    routes = routes.map((r) => plotted(r, dest, input.bodies));
    legs.push(
      solveLeg(
        i,
        dest,
        routes,
        input.bodies,
        input.radius,
        input.placement,
        ignore,
        input.mode,
        input.dampenRange,
        input.standoff,
        input.greenZone,
      ),
    );

    // The next leg starts where this one drops the target: on the arrival
    // sphere, on the side the target came from, give or take its drift.
    // On a turning body's sphere it is carried while it spools again.
    const arrival = arrivalOf(dest);
    routes = routes.map((r) => ({
      id: r.id,
      label: `${r.label} › ${dest.name}`,
      ...restartAt(add(dest.pos, scale(normalize(sub(r.origin, dest.pos)), arrival)), input.bodies, input.drift),
    }));
    ignore = new Set([anchorOf(dest)]);
  }
  return legs;
}

/** How close to the arrival sphere counts as "finish the jump", metres. */
export const ARRIVAL_SLACK = 2_000;

export interface Approach {
  from: Body;
  /** The place to select in game. */
  to: Body;
  /**
   * The place the jump to `to` stops at first (see `stopOverOf`), when it does.
   * The drop-out is then on one of the two runs: see `after`.
   */
  via?: Body;
  /** With `via`: the drop-out is on the run from the stop on to `to`, not on the run to the stop. */
  after?: boolean;
  /**
   * Every place the jump stops at before the run the drop-out is on, in order: the
   * orbital markers it goes round a body by (see `findPath`), and `via` when `after`.
   * Unset when the drop-out is on the first run.
   */
  stops?: Body[];
  /** The run the drop-out is on, start and end: the line the ship really flies. */
  line: [Vec3, Vec3];
  /** Distance left to the end of that run (`via` before the stop, else `to`) at the moment to drop out, metres. */
  remaining: number;
  /** How far off the snare position that drop-out point is, metres. */
  miss: number;
  /** The drop-out point. */
  point: Vec3;
}

/** The place the current run of an approach ends at: what the distance readout counts down to. */
export const approachTarget = (a: Approach): Body => (a.via && !a.after ? a.via : a.to);

/** The runs flown before the one the drop-out is on: length and the arrival radius each ends at, metres. */
export function hopsBefore(a: Approach): { length: number; arrival: number }[] {
  const stops = a.stops ?? [];
  return stops.map((stop, i) => ({ length: distance(i === 0 ? a.from.pos : stops[i - 1].pos, stop.pos), arrival: arrivalOf(stop) }));
}

/**
 * The stop a jump from `from` to `to` makes first, if any: `to`'s stop-over,
 * when the start is outside its adoption radius (the rule `plotted` uses).
 */
function firstStop(from: Vec3, to: Body, bodies: Body[]): Body | undefined {
  const stop = stopOverOf(to, bodies);
  return stop?.adoption && distance(from, stop.pos) > stop.adoption ? stop : undefined;
}

/** One run of a jump as flown, before any target point is known. */
interface Run {
  from: Body;
  to: Body;
  start: Vec3;
  end: Body;
  /** How far from `start` the run has to get before a drop-out counts as on it, metres. */
  leaving: number;
  via?: Body;
  after?: boolean;
  stops?: Body[];
  /** Lines still to check for a body in the way before the run is offered: unset once routed round. */
  check?: [Vec3, Vec3][];
}

const runCache = new WeakMap<Body[], Map<string, Run[]>>();

/**
 * Every run a pilot can drop out on, starting from `from`, the way `plotted`
 * flies it: a stop-over first when the start is outside its adoption radius
 * (the run to it, when it cannot be selected itself, and the run on from where
 * the turn carries the ship while it waits, see `restartAt`).
 *
 * With `round`, a line with a body in the way is flown round by orbital
 * markers (`findPath`) and the run is the last, clear one, from the last
 * marker; a jump with no clear way round gives nothing. That costs a path
 * search per pair, about 1 s over every pair in Stanton, so it is only done
 * for one start. Without it the lines are straight and carry `check`: the
 * caller drops a blocked one. Nothing is lost by that over all starts: the last
 * run from a marker is the run from that marker, which is a start of its own
 * (bar the star's hidden markers). Routed runs depend on the bodies only, so
 * they are kept per body list and start; straight ones are cheaper to make again.
 */
function runsFrom(from: Body, selectable: Body[], bodies: Body[], round: boolean): Run[] {
  let cache = runCache.get(bodies);
  if (!cache) runCache.set(bodies, (cache = new Map()));
  const known = round ? cache.get(from.id) : undefined;
  if (known) return known;

  // A line as flown from `a` to `end`: straight, to be checked later, or round any body in the way.
  const flown = (a: Vec3, end: Body, ignore: string): { start: Vec3; stops: Body[]; check?: [Vec3, Vec3] } | undefined => {
    if (!round) return { start: a, stops: [], check: [a, end.pos] };
    const stops = findPath(a, end.pos, bodies, new Set([ignore]));
    return stops && { start: stops[stops.length - 1]?.pos ?? a, stops };
  };
  const runs: Run[] = [];
  const restarts = new Map<string, Vec3>();
  for (const to of selectable) {
    if (to.id === from.id) continue;
    const via = firstStop(from.pos, to, bodies);
    if (!via || via.id === from.id) {
      const line = flown(from.pos, to, anchorOf(to));
      if (line) {
        runs.push({
          from, to, start: line.start, end: to, leaving: line.stops.length ? 0 : arrivalOf(from),
          ...(line.stops.length ? { stops: line.stops } : {}),
          ...(line.check ? { check: [line.check] } : {}),
        });
      }
      continue;
    }
    // To the stop, as `plotted` takes it: round any body in the way, then on from its arrival sphere.
    const before = flown(from.pos, via, via.id);
    if (!before) continue;
    // The run to the stop is the same line as a jump to the stop itself, so only worth an entry of its own
    // when the stop cannot be selected (a hidden jump point).
    if (via.hidden) {
      runs.push({
        from, to, start: before.start, end: via, leaving: before.stops.length ? 0 : arrivalOf(from), via,
        ...(before.stops.length ? { stops: before.stops } : {}),
        ...(before.check ? { check: [before.check] } : {}),
      });
    }
    // On from the stop: where the turn has carried the ship on a turning body's sphere (as `plotted`). Only a
    // planet or moon has a rotating zone round its own arrival sphere; a Lagrange or jump point's lies in none.
    // The same for every place beyond one stop, so worked out once per stop.
    const restartKey = `${via.id}|${before.stops.length ? before.stops[before.stops.length - 1].id : ""}`;
    let at = restarts.get(restartKey);
    if (!at) {
      const dropped = add(via.pos, scale(normalize(sub(before.start, via.pos)), arrivalOf(via)));
      at = via.spin ? restartAt(dropped, bodies, 0).origin : dropped;
      restarts.set(restartKey, at);
    }
    const on = flown(at, to, anchorOf(to));
    if (!on) continue;
    runs.push({
      from, to, start: on.start, end: to, leaving: 0, via, after: true, stops: [...before.stops, via, ...on.stops],
      // A run on from a stop needs the run to the stop to be clear as well.
      ...(on.check && before.check ? { check: [on.check, before.check] } : {}),
    });
  }
  if (round) cache.set(from.id, runs);
  return runs;
}

/**
 * Ways to reach a point in open space: quantum from one location toward
 * another and drop out early. Ranked by how close the line passes; lines that
 * pass the point inside the target's arrival radius or before leaving the
 * start are skipped.
 *
 * The line is the one the ship flies, not the straight one between the two
 * places (see `runsFrom`): a jump that stops at a stop-over first is offered as
 * its two runs, the run on starting where `plotted` restarts it. From a chosen
 * start, a jump with a body in the way is offered as its last run, from the
 * orbital marker it goes round by, with the stops; over every start it is
 * skipped, its last run being the marker's own entry. The run to a stop the
 * pilot can select is left to that place's own entry.
 */
export function approaches(target: Vec3, bodies: Body[], options: { from?: Body; limit?: number } = {}): Approach[] {
  // Markers a pilot can actually select: not the star, not ones the star map
  // hides, and not bare asteroid bases. A chosen start is taken as given.
  // Surface locations are left out too: they fly the same line as their body.
  const selectable = bodies.filter((b) => b.kind !== "star" && b.kind !== "asteroid" && !b.hidden && !b.on);
  const starts = options.from ? [options.from] : selectable;
  const found: { a: Approach; check?: [Vec3, Vec3][] }[] = [];

  for (const from of starts) {
    for (const r of runsFrom(from, selectable, bodies, !!options.from)) {
      const total = distance(r.start, r.end.pos);
      if (total < 1) continue;
      const hit = closestOnSegment(target, r.start, r.end.pos);
      const remaining = (1 - hit.t) * total;
      const travelled = hit.t * total;
      // Past the arrival sphere a jump has already ended. A point on the
      // sphere itself is reached by simply finishing the jump, so allow a
      // little slack there: that is exactly where a dampener waits.
      if (remaining < arrivalOf(r.end) - ARRIVAL_SLACK || travelled <= r.leaving) continue;
      found.push({
        a: {
          from: r.from,
          to: r.to,
          ...(r.via ? { via: r.via } : {}),
          ...(r.after ? { after: true } : {}),
          ...(r.stops ? { stops: r.stops } : {}),
          line: [r.start, r.end.pos],
          remaining,
          miss: hit.distance,
          point: hit.point,
        },
        check: r.check,
      });
    }
  }

  // Closest pass first, in 1 km steps; among equals, the shortest run-in,
  // which is the easiest drop-out to time.
  found.sort((x, y) => Math.round(x.a.miss / 1000) - Math.round(y.a.miss / 1000) || x.a.remaining - y.a.remaining);
  const out: Approach[] = [];
  // Nothing is ignored: `obstructions` already lets a run start or end inside a body, and a run on from a
  // stop-over planet's arrival sphere that heads back through the planet is blocked, not a way in.
  const none = new Set<string>();
  for (const { a, check } of found) {
    if (out.length >= (options.limit ?? 5)) break;
    if (check?.some(([p, q]) => obstructions(p, q, bodies, none).length > 0)) continue;
    out.push(a);
  }
  return out;
}

export interface Catch {
  /** Origins one snare position covers in full, nearest the centre line first. */
  originIds: string[];
  /** How many of them are not bare asteroid bases: the busier places. */
  major: number;
  /** Sum of the origins' traffic weights: what the group is worth. */
  score: number;
  /** Snare: farthest it can sit from the destination and still cover them all. */
  maxDistance: number;
  /** Dampener: range left over once every arrival is held. */
  margin: number;
}

/**
 * Given only a destination, the groups of origins a single snare can cover in
 * full: where to sit to catch the most traffic. Ranked by the summed traffic
 * weight of a group's origins, so a city planet and two serviced stations
 * outrank a dozen comm arrays.
 *
 * Every marker a pilot could be leaving from is a candidate, bar ones whose
 * straight line to the destination is blocked. Covering the most of them is a
 * maximum-coverage problem; this grows a group greedily from each candidate in
 * turn, always adding the route nearest the group's centre line and keeping it
 * only while one position still covers the whole group and the device works
 * there: a spot a neighbouring armistice zone switches off is no catch.
 */
export function bestCatches(
  bodies: Body[],
  dest: Body,
  options: {
    radius: number;
    spread: SpreadMode;
    limit?: number;
    mode?: Mode;
    dampenRange?: number;
    /** Traffic weights set by hand, by body id, overriding the baked ones. */
    weights?: Weights;
    /** Distance to keep between the snare sphere and an armistice zone, metres. */
    standoff?: number;
    /** How close to an armistice zone the device still works, metres; `GREEN_ZONE` for the mode when unset. */
    greenZone?: number;
    /** Where in the corridor the plan will sit (see `PlanInput`); its near end when unset. */
    placement?: number;
    /** Which places count as origins; all of them when unset. */
    include?: (body: Body) => boolean;
  },
): Catch[] {
  const weigh = (b: Body) => weightOf(b, options.weights);
  const include = options.include ?? (() => true);
  if (options.mode === "dampen") {
    return bestHolds(bodies, dest, options.dampenRange ?? 0, options.spread, weigh, include, options.limit, options.greenZone);
  }
  const corridorOptions = { radius: options.radius, arrival: snareArrival(dest, options.standoff ?? 0, options.radius, options.greenZone) };
  const ignore = new Set([anchorOf(dest)]);
  const zones = bodies.filter((b) => b.armistice && !b.on);
  const works = (c: Corridor) => c.feasible && !corridorDisabledBy(c, dest, options.placement ?? 0, zones, options.greenZone);

  // Surface locations stand for their body, which is already a candidate.
  const candidates = bodies
    .filter((b) => b.kind !== "star" && b.kind !== "marker" && !b.hidden && !b.on && anchorOf(b) !== anchorOf(dest) && include(b))
    // A gateway beside its jump point is the far end of the jump point's own hop, not an origin.
    // (A planet's moons and stations, which also stop over at it, stay: they fly in from far off.)
    .filter((b) => !(dest.kind === "jump" && stopOverOf(b, bodies)?.id === dest.id))
    .filter((b) => distance(b.pos, dest.pos) > corridorOptions.arrival + options.radius)
    // A jump with a body in the way comes in from that body's orbital marker instead.
    .map((b) => ({ b, route: plotted({ id: b.id, label: b.name, origin: b.pos, spread: spreadOf(b, options.spread) }, dest, bodies) }))
    .filter(({ b, route }) => obstructions(route.origin, dest.pos, bodies, new Set([...ignore, b.id])).length === 0)
    .map(({ b, route }) => ({
      route,
      dir: normalize(sub(route.origin, dest.pos)),
      major: b.kind !== "asteroid",
      weight: weigh(b),
    }))
    // A route too wide to cover even alone can never be part of a group.
    .filter((c) => corridor(dest.pos, [c.route], corridorOptions).feasible)
    // Grow from the places that matter most first.
    .sort((a, b) => b.weight - a.weight);

  // Routes a snare can hold together all lie within this angle of its centre
  // line, so anything more than twice that from the line can be ruled out
  // without solving.
  const reach = Math.asin(Math.min(1, options.radius / (corridorOptions.arrival + options.radius)));
  const outOfReach = Math.cos(Math.min(Math.PI, 2 * reach));

  const groups = new Map<string, Catch>();
  const grouped = new Set<string>();
  for (const seed of candidates) {
    // A route already in a group would mostly regrow that same group.
    if (grouped.has(seed.route.id)) continue;
    let group = [seed];
    let fit = corridor(dest.pos, [seed.route], corridorOptions);
    if (!works(fit)) continue;
    const rest = candidates.filter((c) => c !== seed);

    for (let misses = 0; rest.length > 0 && misses < 4; ) {
      // Nearest remaining route to where the group's snare would point.
      let pick = 0;
      for (let i = 1; i < rest.length; i++) {
        if (dot(rest[i].dir, fit.direction) > dot(rest[pick].dir, fit.direction)) pick = i;
      }
      // The nearest is out of reach, so everything left is.
      if (dot(rest[pick].dir, fit.direction) < outOfReach) break;
      const [next] = rest.splice(pick, 1);
      const trial = corridor(dest.pos, [...group, next].map((c) => c.route), corridorOptions);
      if (works(trial)) {
        group = [...group, next];
        fit = trial;
        misses = 0;
      } else {
        misses++;
      }
    }

    const ids = group.map((c) => c.route.id);
    const key = [...ids].sort().join("|");
    if (!groups.has(key)) {
      groups.set(key, {
        originIds: ids,
        major: group.filter((c) => c.major).length,
        score: group.reduce((sum, c) => sum + c.weight, 0),
        maxDistance: fit.maxDistance,
        margin: 0,
      });
    }
    for (const id of ids) grouped.add(id);
  }

  return rankCatches([...groups.values()], options.limit);
}

/** Hand-set traffic weights by body id. */
export type Weights = Record<string, number>;

/**
 * Traffic weight of a body: the hand-set one if there is one, else the baked
 * one. A surface location is weighed as its body, and a weight set on either
 * counts for both, since they are one route.
 */
export function weightOf(body: Body, overrides?: Weights): number {
  const set = overrides?.[body.id] ?? (body.on ? overrides?.[body.on] : undefined);
  return set ?? body.weight ?? 1;
}

/**
 * Traffic a catch at `dest` serves: its own weight plus that of every place
 * whose jumps stop at it first (see `stopOverOf`), since a snare on the run in
 * pulls those too. Hurston carries its stations and moons, a Lagrange point
 * its station, a jump point its gateway. Each place is counted once.
 */
export function servedWeight(dest: Body, bodies: Body[], overrides?: Weights): number {
  let total = weightOf(dest, overrides);
  for (const b of bodies) {
    if (b === dest || b.on || b.hidden || b.kind === "marker" || b.kind === "star") continue;
    if (stopOverOf(b, bodies)?.id === dest.id) total += weightOf(b, overrides);
  }
  return total;
}

/**
 * Hand-set weights, folded onto the bodies that stand for them: a weight put
 * on a city lands on its planet, which is the candidate the search uses.
 */
export function anchorWeights(bodies: Body[], overrides: Weights): Weights {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const out: Weights = {};
  for (const [id, weight] of Object.entries(overrides)) {
    const body = byId.get(id);
    if (!body) continue;
    const anchor = anchorOf(body);
    out[anchor] = Math.max(out[anchor] ?? -Infinity, weight);
  }
  return out;
}

/** Heaviest first, then biggest, then roomiest; groups inside a listed one dropped. */
function rankCatches(groups: Catch[], limit = 4): Catch[] {
  const ranked = groups.sort(
    (a, b) =>
      b.score - a.score ||
      b.originIds.length - a.originIds.length ||
      b.maxDistance - a.maxDistance ||
      b.margin - a.margin,
  );
  const out: Catch[] = [];
  for (const group of ranked) {
    if (out.length >= limit) break;
    if (out.some((kept) => group.originIds.every((id) => kept.originIds.includes(id)))) continue;
    out.push(group);
  }
  return out;
}

/**
 * The dampener's version of `bestCatches`: the groups of origins whose
 * drop-out points one dampener position holds, grown the same greedy way but
 * over points on the arrival sphere instead of directions.
 */
function bestHolds(
  bodies: Body[],
  dest: Body,
  range: number,
  spread: SpreadMode,
  weigh: (body: Body) => number,
  include: (body: Body) => boolean,
  limit?: number,
  greenZone?: number,
): Catch[] {
  const keepOut = greenZones(dest, range, bodies, greenZone);
  const ignore = new Set([anchorOf(dest)]);
  const plottedRoutes = bodies
    .filter((b) => b.kind !== "star" && b.kind !== "marker" && !b.hidden && !b.on && anchorOf(b) !== anchorOf(dest) && include(b))
    .filter((b) => distance(b.pos, dest.pos) > arrivalOf(dest))
    .map((b) => ({ b, route: plotted({ id: b.id, label: b.name, origin: b.pos, spread: spreadOf(b, spread) }, dest, bodies) }))
    .filter(({ b, route }) => obstructions(route.origin, dest.pos, bodies, new Set([...ignore, b.id])).length === 0);
  const origins = plottedRoutes.map((x) => x.b);
  const drops = dropPoints(
    dest,
    plottedRoutes.map((x) => x.route),
  );
  const candidates = drops
    .map((drop, index) => ({ drop, major: origins[index].kind !== "asteroid", weight: weigh(origins[index]) }))
    // A drop-out area wider than the dampener cannot be held even alone.
    .filter((c) => c.drop.spread <= range)
    .sort((a, b) => b.weight - a.weight);

  const groups: Catch[] = [];
  const seenKeys = new Set<string>();
  const grouped = new Set<string>();
  for (const seed of candidates) {
    if (grouped.has(seed.drop.id)) continue;
    let group = [seed];
    let hold = holdAll([seed.drop], range, keepOut, 60);
    if (!hold) continue;
    const rest = candidates.filter((c) => c !== seed);

    for (let misses = 0; rest.length > 0 && misses < 4; ) {
      let pick = 0;
      let nearest = Infinity;
      for (let i = 0; i < rest.length; i++) {
        const d = distance(rest[i].drop.point, hold.position);
        if (d < nearest) {
          nearest = d;
          pick = i;
        }
      }
      // Everything a dampener holds is within its range of it, so a point
      // more than twice that from the group's centre can never join.
      if (nearest > 2 * range) break;
      const [next] = rest.splice(pick, 1);
      const trial = holdAll([...group, next].map((c) => c.drop), range, keepOut, 60);
      if (trial) {
        group = [...group, next];
        hold = trial;
        misses = 0;
      } else {
        misses++;
      }
    }

    const ids = group.map((c) => c.drop.id);
    const key = [...ids].sort().join("|");
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      groups.push({
        originIds: ids,
        major: group.filter((c) => c.major).length,
        score: group.reduce((sum, c) => sum + c.weight, 0),
        maxDistance: 0,
        margin: range - hold.reach,
      });
    }
    for (const id of ids) grouped.add(id);
  }
  return rankCatches(groups, limit);
}

export interface FlyOut {
  /** The place to start from. */
  from: Body;
  /** The marker to point the nose at. */
  toward: Body;
  /** Set when a jump to `toward` heads for this stop-over first: the line flown is the one to it. */
  via?: Body;
  /** How far from `from`'s centre the spot is, metres: what its marker reads on arrival. */
  distance: number;
  /** How far off that line the spot sits, metres. */
  miss: number;
}

/**
 * The no-timing way to a spot: start at `from`, point at another marker, and
 * fly until `from` is `distance` behind. Picks the marker whose line passes
 * closest to the spot. Undefined when no marker lies on the spot's side.
 *
 * The line is the one a jump to that marker really takes: toward its stop-over
 * when it has one from here (a Lagrange station is flown by way of its point).
 */
export function flyOut(spot: Vec3, from: Body, bodies: Body[]): FlyOut | undefined {
  const rel = sub(spot, from.pos);
  const out = Math.hypot(rel[0], rel[1], rel[2]);
  let best: FlyOut | undefined;
  for (const toward of bodies) {
    if (toward.kind === "star" || toward.kind === "asteroid" || toward.hidden || toward.on || anchorOf(toward) === anchorOf(from)) continue;
    const via = firstStop(from.pos, toward, bodies);
    if (via && anchorOf(via) === anchorOf(from)) continue;
    const dir = normalize(sub((via ?? toward).pos, from.pos));
    const along = dot(rel, dir);
    if (along <= 0) continue;
    const miss = Math.sqrt(Math.max(0, out * out - along * along));
    // Among equal lines, the marker that is itself on the line names it best.
    if (!best || miss < best.miss - 0.5 || (miss < best.miss + 0.5 && !via && best.via)) best = { from, toward, ...(via ? { via } : {}), distance: out, miss };
  }
  return best;
}

/**
 * The way to name for reaching a spot planned at `from`: the no-timing line
 * out of `from` (`flyOut`) when it passes within the device's `reach`, else the
 * closest quantum line from anywhere (`approaches`) when that passes closer. A
 * Lagrange or gateway station's own markers can all lie well off the spot (a
 * HUR-L1 Green Glade plan from ArcCorp and microTech: 32 km), while the run on
 * from the stop-over passes right by it.
 */
export function wayToSpot(spot: Vec3, from: Body, bodies: Body[], reach: number): { out?: FlyOut; approach?: Approach } {
  const out = flyOut(spot, from, bodies);
  if (out && out.miss <= reach) return { out };
  const [approach] = approaches(spot, bodies, { limit: 1 });
  if (approach && (!out || approach.miss < out.miss)) return { ...(out ? { out } : {}), approach };
  return out ? { out } : {};
}

/** The line flown to a spot read from `wayToSpot`'s approach, in a few words. */
export function describeApproach(a: Approach): string {
  const end = approachTarget(a);
  const left = a.remaining <= arrivalOf(end) + ARRIVAL_SLACK ? "finish the jump" : `drop out with ${Math.round(a.remaining / 1000).toLocaleString("en-US")} km left to ${end.name}`;
  const stops = [...(a.stops ?? []), ...(a.via && !a.after ? [a.via] : [])];
  return `fly ${a.from.name} → ${a.to.name}${stops.length ? `, it stops at ${stops.map((s) => s.name).join(", then ")}` : ""}; ${left}`;
}

/**
 * How much a spot is marked down for being hard to reach: 1 right at the
 * start, a half when the flight out to it is `half` metres long.
 */
export const easeFactor = (sublight: number, half: number): number => (half > 0 && Number.isFinite(half) ? half / (half + Math.max(0, sublight)) : 1);

/** The kinds of place the searches can be narrowed to. */
export type PlaceGroup = "planet" | "moon" | "station" | "lagrange" | "jump" | "asteroid";
export const PLACE_GROUPS: { id: PlaceGroup; label: string }[] = [
  { id: "planet", label: "Planets" },
  { id: "moon", label: "Moons" },
  { id: "station", label: "Stations" },
  { id: "lagrange", label: "L-points" },
  { id: "jump", label: "Gateways" },
  { id: "asteroid", label: "Asteroid bases" },
];

const bigIn = new WeakMap<Body[], Set<string>>();

/**
 * The places worth a snare by themselves: planets, Lagrange points, gateways and jump points, and anything that
 * trades commodities or refines. A moon counts when a place on its surface does, since that traffic flies the
 * moon's line, and so do the Wikelo Emporium stations. Comm arrays, bare asteroid and mining bases and empty moons do not. Data baked before the trade
 * flag falls back to "has any service".
 */
export function isBig(body: Body, bodies: Body[]): boolean {
  let big = bigIn.get(bodies);
  if (!big) {
    const flagged = bodies.some((b) => b.trade);
    // The Wikelo Emporium stations (TheCollectorAsteroid_*) list no amenity in the files, but players haul
    // collected goods to them: counted by name.
    const shop = (b: Body) => !!b.refinery || (flagged ? !!b.trade : !!b.services) || b.id.startsWith("TheCollectorAsteroid_");
    big = new Set<string>();
    for (const b of bodies) {
      if (b.kind === "planet" || b.kind === "lagrange" || b.kind === "jump" || shop(b)) big.add(b.on ?? b.id);
    }
    bigIn.set(bodies, big);
  }
  return big.has(body.on ?? body.id);
}

/**
 * Whether "Big places only" keeps a place in the searches: a big one, or one given a priority of 1 or more by
 * hand. `weights` are the folded ones (`anchorWeights`), so a priority set on an outpost keeps its moon in.
 */
export const countsAsBig = (body: Body, bodies: Body[], weights: Weights): boolean => isBig(body, bodies) || (weights[anchorOf(body)] ?? 0) >= 1;

/** The group a place falls in. Platforms and other oddments count as stations. */
export function groupOf(body: Body): PlaceGroup {
  const kind = body.kind;
  return kind === "planet" || kind === "moon" || kind === "lagrange" || kind === "jump" || kind === "asteroid" ? kind : "station";
}

/** Places worth scanning as a destination: ones pilots actually fly to. */
export function scanTargets(bodies: Body[]): Body[] {
  return bodies.filter((b) => b.kind !== "star" && b.kind !== "asteroid" && b.kind !== "other" && b.kind !== "marker" && !b.hidden && !b.on);
}
