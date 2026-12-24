/**
 * How a quantum jump gets round a body in the way.
 *
 * The game will not plot a jump whose straight line passes through a star,
 * planet or moon; it plots a route of several jumps instead, stopping at that
 * body's orbital markers. The game files give the obstruction radii and the
 * markers but not the route planner itself, so this models it as the shortest
 * chain of clear jumps over the markers of the bodies in the way.
 *
 * A jump to a place that belongs to something bigger also stops there first,
 * even with a clear line (`stopOverOf`): a planet's station or moon by way of
 * the planet's arrival sphere, a Lagrange rest stop by way of its Lagrange
 * point, a gateway station by way of its jump point. Pilot readings show each
 * of these (one planet run, four Lagrange runs, five gateway runs). The game
 * skips the stop when the jump starts close in; this takes the switch to be the
 * `adoption` radius of the stop-over, which the readings only bracket (one
 * reading each side for a planet, none near the switch for the others).
 */

import type { Body } from "./types";
import { closestOnSegment, distance, type Vec3 } from "./vec";

const solid = (body: Body) => !!body.obstruction && (body.kind === "star" || body.kind === "planet" || body.kind === "moon");

/** Bodies whose obstruction sphere the straight line a→b passes through. */
export function obstructions(a: Vec3, b: Vec3, bodies: Body[], ignore: Set<string>): Body[] {
  const hits: Body[] = [];
  for (const body of bodies) {
    if (!body.obstruction || ignore.has(body.id) || !solid(body)) continue;
    // An endpoint inside the sphere is a ship leaving or arriving there.
    if (distance(a, body.pos) < body.obstruction || distance(b, body.pos) < body.obstruction) continue;
    if (closestOnSegment(body.pos, a, b).distance < body.obstruction) hits.push(body);
  }
  return hits;
}

/** How many times the search widens to the markers of bodies found in the way. */
const ROUNDS = 3;

/**
 * The orbital markers a jump from `from` to `to` stops at, in order: none when
 * the straight line is clear, and `undefined` when no clear chain was found.
 * `bodies` must include the markers (see `withMarkers`).
 */
export function findPath(from: Vec3, to: Vec3, bodies: Body[], ignore: Set<string>): Body[] | undefined {
  const blockers = bodies.filter((b) => solid(b) && !ignore.has(b.id));
  const none = new Set<string>();
  let pending = obstructions(from, to, blockers, none);
  if (pending.length === 0) return [];

  const used = new Set<string>();
  const stops: Body[] = [];
  for (let round = 0; round < ROUNDS && pending.length > 0; round++) {
    for (const body of pending) {
      if (used.has(body.id)) continue;
      used.add(body.id);
      for (const marker of bodies) if (marker.kind === "marker" && marker.parent === body.id) stops.push(marker);
    }

    // Shortest chain over: 0 the start, 1..n the markers, n+1 the end.
    const points = [from, ...stops.map((s) => s.pos), to];
    const last = points.length - 1;
    const cost = points.map(() => Infinity);
    const prev = points.map(() => -1);
    const done = points.map(() => false);
    const found = new Map<string, Body>();
    cost[0] = 0;
    for (;;) {
      let at = -1;
      for (let i = 0; i <= last; i++) if (!done[i] && (at < 0 || cost[i] < cost[at])) at = i;
      if (at < 0 || cost[at] === Infinity || at === last) break;
      done[at] = true;
      for (let j = 1; j <= last; j++) {
        if (done[j]) continue;
        const step = distance(points[at], points[j]);
        if (cost[at] + step >= cost[j]) continue;
        const hits = obstructions(points[at], points[j], blockers, none);
        if (hits.length > 0) {
          for (const hit of hits) if (!used.has(hit.id)) found.set(hit.id, hit);
          continue;
        }
        cost[j] = cost[at] + step;
        prev[j] = at;
      }
    }

    if (cost[last] < Infinity) {
      const path: Body[] = [];
      for (let i = prev[last]; i > 0; i = prev[i]) path.unshift(stops[i - 1]);
      return path;
    }
    pending = [...found.values()];
  }
  return undefined;
}

/**
 * How far a Lagrange rest stop may sit from its Lagrange point. The game files
 * make the station a child of the point's container, baked as `inside`. This
 * is only the stand-in for data baked without that link (the station's parent
 * is the star), where the nearest point is taken. Real gaps are 1.08 to 16.7 Mm
 * in Stanton and 11.8 to 36.5 Mm in Pyro, and the nearest wrong match is 1.8 Gm
 * off.
 */
const LAGRANGE_LINK = 50_000_000;

const stopOvers = new WeakMap<Body[], { byId: Map<string, Body>; found: Map<string, Body | null> }>();

/**
 * The place a jump to `dest` stops at first when it starts far off, or
 * `undefined` when it goes straight there. First rule that applies wins:
 * - a place belonging to a planet (a station in its orbit, a moon, a moon's
 *   station or outpost, and the orbital markers of the planet and its moons)
 *   stops on the planet's arrival sphere, when it lies inside the planet's
 *   adoption radius. Places outside it (Pyro's Orbituary and some asteroid
 *   clusters) stay direct. Moon-level stops have no reading and are not
 *   modelled. For a marker this is a guess: no far jump to a marker has been
 *   read, only hops from close in, which go direct either way;
 * - a gateway station stops at the hidden jump point whose adoption sphere it
 *   sits in;
 * - a station of the star's (a Lagrange rest stop) stops at the nearest Lagrange
 *   point, unless that point is inside the station's own arrival sphere.
 * Stars, planets and Lagrange points never have one, nor do the star's own
 * route-only markers. Whether the stop
 * applies to a given start is the caller's call: see `plotted`.
 */
export function stopOverOf(dest: Body, bodies: Body[]): Body | undefined {
  let cache = stopOvers.get(bodies);
  if (!cache) {
    cache = { byId: new Map(bodies.map((b) => [b.id, b])), found: new Map() };
    stopOvers.set(bodies, cache);
  }
  const key = dest.on ?? dest.id;
  if (!cache.found.has(key)) cache.found.set(key, findStopOver(cache.byId.get(key), bodies, cache.byId) ?? null);
  return cache.found.get(key) ?? undefined;
}

function findStopOver(anchor: Body | undefined, bodies: Body[], byId: Map<string, Body>): Body | undefined {
  if (!anchor || ["star", "planet", "lagrange"].includes(anchor.kind)) return undefined;

  let up = anchor.parent ? byId.get(anchor.parent) : undefined;
  for (let i = 1; i < 3 && up && up.kind !== "planet"; i++) up = up.parent ? byId.get(up.parent) : undefined;
  if (up?.kind === "planet") {
    if (up.adoption && distance(anchor.pos, up.pos) < up.adoption) return up;
  }

  const nearest = (match: (b: Body) => boolean) => {
    let best: Body | undefined;
    for (const b of bodies) if (match(b) && (!best || distance(b.pos, anchor.pos) < distance(best.pos, anchor.pos))) best = b;
    return best;
  };

  // The baked container link, when the data has it: the station sits inside the point's container.
  const holder = anchor.inside ? byId.get(anchor.inside) : undefined;
  if (holder && (holder.kind === "lagrange" || (holder.kind === "jump" && holder.hidden))) {
    return distance(holder.pos, anchor.pos) > (anchor.arrival ?? 0) ? holder : undefined;
  }

  // Data without the link: stand in for it by distance.
  if (anchor.kind === "jump" && !anchor.hidden) {
    const point = nearest((b) => b.kind === "jump" && !!b.hidden && !!b.adoption && distance(b.pos, anchor.pos) < b.adoption);
    if (point) return point;
  }

  const parent = anchor.parent ? byId.get(anchor.parent) : undefined;
  if (anchor.kind === "station" && parent?.kind === "star") {
    const point = nearest((b) => b.kind === "lagrange" && distance(b.pos, anchor.pos) <= LAGRANGE_LINK);
    if (point && distance(point.pos, anchor.pos) > (anchor.arrival ?? 0)) return point;
  }
  return undefined;
}
