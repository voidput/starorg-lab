/**
 * What a snare parked at a given spot would pull out: the reverse of the
 * planner. No destination is picked; every route between two places in the
 * system is checked against the sphere.
 */

import { arrivalOf, anchorOf, catchDest, MARKER_STOP_SPREAD, obstructions, plotted, spreadOf, weightOf, type SpreadMode, type Weights } from "./plan";
import { stopOverOf } from "./routing";
import { evaluate } from "./solver";
import type { Body } from "./types";
import { distance, type Vec3 } from "./vec";

export interface HitRoute {
  origin: Body;
  /** Fraction of the route's possible paths inside the snare, 0..1. */
  coverage: number;
  /** Set when the jump stops somewhere first (a stop-over or an orbital marker): the last stop's name. */
  via?: string;
}

export interface SnareHit {
  dest: Body;
  /**
   * Set when the routes were checked into another place: the jump point a gateway's traffic stops at
   * first (see `catchDest`). Plan the catch there.
   */
  catchAt?: Body;
  /** Origins whose route into `dest` crosses the snare, fullest cover first. */
  routes: HitRoute[];
  /** Traffic caught: covered origin weights times the destination's. */
  score: number;
}

/** Places a pilot flies between: not the star, markers, hidden ones, or surface spots (those are their body). */
const place = (b: Body) => b.kind !== "star" && b.kind !== "marker" && !b.hidden && !b.on;

/**
 * Every destination with at least one route crossing a snare of `radius` at
 * `point`, heaviest traffic first. A route counts on its last run, where the
 * game plots it, and only outside the destination's arrival sphere, where the
 * ship is still in quantum. A route that stops at a stop-over first (a planet's
 * arrival sphere, a Lagrange point, a jump point: see `stopOverOf`) also counts
 * on its run to that stop, outside the stop's own arrival sphere: the same net
 * pulls it there. A gateway's routes are checked into its jump
 * point, where they stop first (see `catchDest`), and listed under the gateway.
 */
export function snareHits(
  point: Vec3,
  bodies: Body[],
  options: { radius: number; spread: SpreadMode; weights?: Weights },
): SnareHit[] {
  const places = bodies.filter(place);
  const out: SnareHit[] = [];

  for (const dest of places) {
    const target = catchDest(dest, bodies, options.radius);
    const arrival = arrivalOf(target);
    const fromDest = distance(point, target.pos);
    // Inside the arrival sphere every jump here has already ended.
    if (fromDest <= arrival) continue;
    const ignore = new Set([anchorOf(target)]);
    const stopOver = stopOverOf(target, bodies);
    const routes: HitRoute[] = [];
    let score = 0;

    for (const origin of places) {
      if (origin === dest || origin === target) continue;
      // The spot is farther from the destination than the origin is: the line never gets here.
      // Not so with a stop-over first: the last run can come from farther out than the origin.
      const spread = spreadOf(origin, options.spread);
      if (!stopOver && fromDest > distance(origin.pos, target.pos) + spread + options.radius) continue;
      const route = plotted({ id: origin.id, label: origin.name, origin: origin.pos, spread }, target, bodies);
      if (obstructions(route.origin, target.pos, bodies, new Set([...ignore, origin.id])).length > 0) continue;
      const [r] = evaluate(target.pos, [route], point, options.radius).routes;
      let coverage = r.along > arrival ? r.coverage : 0;
      let via = target !== dest ? target.name : route.via?.[route.via.length - 1]?.name;
      // The run to the stop-over, when the route makes one.
      const at = stopOver ? (route.via ?? []).findIndex((v) => v.id === stopOver.id) : -1;
      if (stopOver && at >= 0) {
        const start = at > 0 ? { origin: route.via![at - 1].pos, spread: MARKER_STOP_SPREAD } : { origin: origin.pos, spread };
        const [first] = evaluate(stopOver.pos, [{ id: origin.id, label: origin.name, ...start }], point, options.radius).routes;
        if (first.along > arrivalOf(stopOver) && first.coverage > coverage) {
          coverage = first.coverage;
          via = stopOver.name;
        }
      }
      if (coverage <= 0) continue;
      routes.push({ origin, coverage, via });
      score += coverage * weightOf(origin, options.weights);
    }

    if (routes.length === 0) continue;
    routes.sort((a, b) => b.coverage - a.coverage || weightOf(b.origin, options.weights) - weightOf(a.origin, options.weights));
    out.push({ dest, ...(target !== dest ? { catchAt: target } : {}), routes, score: score * weightOf(dest, options.weights) });
  }

  return out.sort((a, b) => b.score - a.score || b.routes.length - a.routes.length);
}
