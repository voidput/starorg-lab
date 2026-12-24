/**
 * Where to park a quantum snare.
 *
 * Ships in quantum fly a straight line from where they spooled to the centre of
 * their destination and drop out at its arrival radius. Every route into one
 * destination therefore meets at it, and a snare of radius R catches a route if
 * the route's line passes within R of the snare.
 *
 * A route is not one line. A ship leaves from somewhere around its origin, a
 * sphere of radius `spread`, so the route is a cone of lines narrowing to the
 * destination: at distance t from the destination along a route of length L the
 * cone is `spread * t / L` wide. A route is fully covered when its whole cone
 * cross-section sits inside the snare.
 *
 * Everything is measured from the destination, and every quantity scales with
 * the distance from it. So the problem splits: find the direction from the
 * destination that keeps the worst route closest (`phi`, a dimensionless
 * spread per metre of distance), then the snare can sit anywhere along that
 * direction out to R / phi and still cover everything.
 */

import { add, cross, dot, length, normalize, scale, sub, tangentBasis, type Vec3 } from "./vec";

export interface Route {
  id: string;
  label: string;
  /** Where the target spools from. */
  origin: Vec3;
  /** Radius around the origin the target may actually leave from, metres. */
  spread: number;
  /**
   * Set when the game plots the jump in several hops: the places the target
   * stops at in order, each a planet, Lagrange point or jump point the target
   * belongs to (its position is then the drop point on that place's arrival
   * sphere), or an orbital marker taken to get round a body in the way.
   * `origin` is then where the last of them leaves it.
   */
  via?: { id: string; name: string; pos: Vec3 }[];
  /** With `via`: where the target really set out from. */
  from?: Vec3;
}

export interface Corridor {
  /** Unit direction from the destination along which the snare covers the most. */
  direction: Vec3;
  /** Required snare radius per metre of distance from the destination. */
  phi: number;
  /** Closest useful distance: the snare sphere just clear of the dropout sphere. */
  minDistance: number;
  /** Farthest distance at which every route is still fully covered. */
  maxDistance: number;
  /** True when a full-coverage position exists. */
  feasible: boolean;
}

export interface RouteCoverage {
  id: string;
  /** Distance from the destination to the snare's closest point on the route axis. */
  along: number;
  /** Distance from the snare to the route axis. */
  offset: number;
  /** Radius of the route's cone where the snare sits. */
  coneRadius: number;
  /** Fraction of the cone cross-section inside the snare, 0..1. */
  coverage: number;
  /** Metres to spare: how far the snare can drift and still cover the route fully. */
  margin: number;
}

export interface Evaluation {
  routes: RouteCoverage[];
  /** Mean coverage over the routes, 0..1. */
  coverage: number;
  /** Smallest margin; negative when some route is only partly covered. */
  margin: number;
}

interface Axis {
  dir: Vec3;
  length: number;
  spread: number;
}

function axes(dest: Vec3, routes: Route[]): Axis[] {
  return routes.map((r) => {
    const v = sub(r.origin, dest);
    return { dir: normalize(v), length: length(v), spread: r.spread };
  });
}

/** Snare radius route `a` needs per metre of distance, with the snare along unit `u`. */
function need(a: Axis, u: Vec3): number {
  const c = dot(u, a.dir);
  // Behind the destination the route never passes: grow with the angle so the
  // minimiser is still pushed back toward it.
  if (c <= 0) return 1 - c;
  const coneSlope = a.length > 0 ? a.spread / a.length : 0;
  return Math.sqrt(Math.max(0, 1 - c * c)) + coneSlope * c;
}

function worst(list: Axis[], u: Vec3): { value: number; index: number } {
  let value = -Infinity;
  let index = 0;
  for (let i = 0; i < list.length; i++) {
    const n = need(list[i], u);
    if (n > value) {
      value = n;
      index = i;
    }
  }
  return { value, index };
}

/** Minimise a function of direction by a shrinking pattern search on the sphere. */
function refine(start: Vec3, cost: (u: Vec3) => number, step = 0.2): Vec3 {
  let best = start;
  let bestCost = cost(best);
  for (let iteration = 0; iteration < 400 && step > 1e-13; iteration++) {
    const [e1, e2] = tangentBasis(best);
    let improved = false;
    for (const [a, b] of PATTERN) {
      const candidate = normalize(add(best, add(scale(e1, a * step), scale(e2, b * step))));
      const c = cost(candidate);
      if (c < bestCost) {
        best = candidate;
        bestCost = c;
        improved = true;
      }
    }
    if (!improved) step /= 2;
  }
  return best;
}

const PATTERN = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const;

/**
 * `worst(list, u).value` over routes packed flat, for the hot loops of `bestDirection`: the same
 * arithmetic in the same order as `need`, so the same numbers to the last bit, without an array per call.
 */
function worstValue(dx: Float64Array, dy: Float64Array, dz: Float64Array, slope: Float64Array, u0: number, u1: number, u2: number): number {
  let value = -Infinity;
  for (let i = 0; i < dx.length; i++) {
    const c = u0 * dx[i] + u1 * dy[i] + u2 * dz[i];
    const n = c <= 0 ? 1 - c : Math.sqrt(Math.max(0, 1 - c * c)) + slope[i] * c;
    if (n > value) value = n;
  }
  return value;
}

function worstIndex(dx: Float64Array, dy: Float64Array, dz: Float64Array, slope: Float64Array, u0: number, u1: number, u2: number): number {
  let value = -Infinity;
  let index = 0;
  for (let i = 0; i < dx.length; i++) {
    const c = u0 * dx[i] + u1 * dy[i] + u2 * dz[i];
    const n = c <= 0 ? 1 - c : Math.sqrt(Math.max(0, 1 - c * c)) + slope[i] * c;
    if (n > value) {
      value = n;
      index = i;
    }
  }
  return index;
}

/** The direction from the destination that minimises the worst route's need. */
export function bestDirection(dest: Vec3, routes: Route[]): { direction: Vec3; phi: number } {
  const list = axes(dest, routes);
  if (list.length === 0) return { direction: [1, 0, 0], phi: Infinity };
  const dx = Float64Array.from(list, (a) => a.dir[0]);
  const dy = Float64Array.from(list, (a) => a.dir[1]);
  const dz = Float64Array.from(list, (a) => a.dir[2]);
  const slope = Float64Array.from(list, (a) => (a.length > 0 ? a.spread / a.length : 0));

  // Start at the mean heading, walk toward whichever route is worst with a
  // shrinking step (the minimum enclosing ball iteration), then polish.
  // Written out by component; the operations and their order are those of
  // `normalize(add(u, scale(sub(dir, u), 1 / (k + 1))))`.
  let u = normalize(list.reduce<Vec3>((sum, a) => add(sum, a.dir), [0, 0, 0]));
  if (!Number.isFinite(u[0]) || length(u) === 0) u = list[0].dir;
  let u0 = u[0];
  let u1 = u[1];
  let u2 = u[2];
  for (let k = 1; k <= 300; k++) {
    const index = worstIndex(dx, dy, dz, slope, u0, u1, u2);
    const f = 1 / (k + 1);
    const x = u0 + (dx[index] - u0) * f;
    const y = u1 + (dy[index] - u1) * f;
    const z = u2 + (dz[index] - u2) * f;
    const n = Math.hypot(x, y, z);
    if (n > 0) {
      const inv = 1 / n;
      u0 = x * inv;
      u1 = y * inv;
      u2 = z * inv;
    } else {
      u0 = 1;
      u1 = 0;
      u2 = 0;
    }
  }

  // The pattern search of `refine`, written out the same way.
  let bestCost = worstValue(dx, dy, dz, slope, u0, u1, u2);
  let step = 0.2;
  for (let iteration = 0; iteration < 400 && step > 1e-13; iteration++) {
    const [e1, e2] = tangentBasis([u0, u1, u2]);
    let improved = false;
    for (const [a, b] of PATTERN) {
      const as = a * step;
      const bs = b * step;
      const x = u0 + (e1[0] * as + e2[0] * bs);
      const y = u1 + (e1[1] * as + e2[1] * bs);
      const z = u2 + (e1[2] * as + e2[2] * bs);
      const n = Math.hypot(x, y, z);
      let c0 = 1;
      let c1 = 0;
      let c2 = 0;
      if (n > 0) {
        const inv = 1 / n;
        c0 = x * inv;
        c1 = y * inv;
        c2 = z * inv;
      }
      const c = worstValue(dx, dy, dz, slope, c0, c1, c2);
      if (c < bestCost) {
        u0 = c0;
        u1 = c1;
        u2 = c2;
        bestCost = c;
        improved = true;
      }
    }
    if (!improved) step /= 2;
  }
  return { direction: [u0, u1, u2], phi: worstValue(dx, dy, dz, slope, u0, u1, u2) };
}

export interface CorridorOptions {
  /** Snare radius, metres. */
  radius: number;
  /** Destination arrival radius, metres. */
  arrival: number;
}

export function corridor(dest: Vec3, routes: Route[], options: CorridorOptions): Corridor {
  const { direction, phi } = bestDirection(dest, routes);
  const minDistance = options.arrival + options.radius;

  // Full coverage holds out to R / phi, but never past the point where the
  // snare would sit inside a route's own departure zone.
  let maxDistance = phi > 0 ? options.radius / phi : Infinity;
  for (const a of axes(dest, routes)) {
    const c = dot(direction, a.dir);
    if (c > 0) maxDistance = Math.min(maxDistance, Math.max(0, a.length - a.spread - options.radius) / c);
  }

  return { direction, phi, minDistance, maxDistance, feasible: routes.length > 0 && maxDistance >= minDistance };
}

/** Area of overlap of two circles of radius `r1`, `r2` whose centres are `d` apart. */
export function circleOverlap(r1: number, r2: number, d: number): number {
  if (d >= r1 + r2) return 0;
  const small = Math.min(r1, r2);
  if (d <= Math.abs(r1 - r2)) return Math.PI * small * small;
  // The two circular segments either side of the shared chord, worked out from the small circle's side.
  // The textbook formula subtracts terms of the big circle's size, which leaves only rounding error when a
  // cone a few millimetres wide sits on the edge of a 20 km snare.
  const big = Math.max(r1, r2);
  const c = Math.min(1, Math.max(-1, ((d - big) * (d + big) + small * small) / (2 * d * small)));
  const halfSmall = Math.acos(c);
  const halfBig = Math.atan2(small * Math.sin(halfSmall), d - small * c);
  return segment(small, halfSmall) + segment(big, halfBig);
}

/** Area a chord cuts off a circle of radius `r`, by half the angle the chord spans at the centre. */
function segment(r: number, half: number): number {
  // half - sin(half) cos(half), whose two terms cancel for a small angle.
  const part = half < 1e-3 ? (2 / 3) * half ** 3 : half - Math.sin(half) * Math.cos(half);
  return r * r * part;
}

/** How well a snare of `radius` at `snare` covers each route into `dest`. */
export function evaluate(dest: Vec3, routes: Route[], snare: Vec3, radius: number): Evaluation {
  const rel = sub(snare, dest);
  const results: RouteCoverage[] = routes.map((route) => {
    const v = sub(route.origin, dest);
    const routeLength = length(v);
    const dir = normalize(v);
    const along = dot(rel, dir);
    const offset = length(cross(rel, dir));
    const inside = along > 0 && along < routeLength;
    const coneRadius = inside && routeLength > 0 ? (route.spread * along) / routeLength : 0;

    let coverage = 0;
    if (inside) {
      coverage =
        coneRadius < 1e-6
          ? offset <= radius
            ? 1
            : 0
          : circleOverlap(radius, coneRadius, offset) / (Math.PI * coneRadius * coneRadius);
    }
    const margin = inside ? radius - offset - coneRadius : -Infinity;
    return { id: route.id, along, offset, coneRadius, coverage: Math.min(1, coverage), margin };
  });

  return {
    routes: results,
    coverage: results.length ? results.reduce((sum, r) => sum + r.coverage, 0) / results.length : 0,
    margin: results.reduce((min, r) => Math.min(min, r.margin), Infinity),
  };
}

/**
 * When no position covers everything, the direction at `dist` from the
 * destination that covers the most: tries the minimax direction, each route's
 * own axis and each pair's midpoint, and polishes the best.
 */
export function bestPartialDirection(dest: Vec3, routes: Route[], radius: number, dist: number, seed: Vec3): Vec3 {
  const list = axes(dest, routes);
  const score = (u: Vec3) => {
    const e = evaluate(dest, routes, add(dest, scale(u, dist)), radius);
    // Coverage first; among equals, the direction that keeps routes closest.
    return -e.coverage + 1e-6 * worst(list, u).value;
  };

  const starts: Vec3[] = [seed, ...list.map((a) => a.dir)];
  for (let i = 0; i < list.length && starts.length < 60; i++) {
    for (let j = i + 1; j < list.length && starts.length < 60; j++) {
      starts.push(normalize(add(list[i].dir, list[j].dir)));
    }
  }

  let best = seed;
  let bestScore = Infinity;
  for (const start of starts) {
    const polished = refine(start, score, 0.02);
    const s = score(polished);
    if (s < bestScore) {
      best = polished;
      bestScore = s;
    }
  }
  return best;
}

/** A point a target may drop out at, give or take `spread`. */
export interface DropPoint {
  id: string;
  point: Vec3;
  spread: number;
}

/** Range a dampener at `p` needs to hold every drop-out point. */
function reachNeeded(points: DropPoint[], p: Vec3): number {
  let value = 0;
  for (const point of points) value = Math.max(value, length(sub(point.point, p)) + point.spread);
  return value;
}

/**
 * The smallest ball holding every drop-out point (each widened by its spread):
 * the one spot nearest to all of them, and the range needed from it. Walks
 * toward whichever point is farthest with a shrinking step, then polishes.
 */
export function enclosingBall(points: DropPoint[], iterations = 400): { centre: Vec3; radius: number } {
  if (points.length === 0) return { centre: [0, 0, 0], radius: 0 };
  const centre0 = scale(points.reduce<Vec3>((sum, p) => add(sum, p.point), [0, 0, 0]), 1 / points.length);
  // Written out by component over packed arrays: the same operations in the same order as
  // `add(centre, scale(sub(far.point, centre), 1 / (k + 1)))` and `reachNeeded`, so the same numbers.
  const px = Float64Array.from(points, (p) => p.point[0]);
  const py = Float64Array.from(points, (p) => p.point[1]);
  const pz = Float64Array.from(points, (p) => p.point[2]);
  const sp = Float64Array.from(points, (p) => p.spread);
  const n = points.length;
  let c0 = centre0[0];
  let c1 = centre0[1];
  let c2 = centre0[2];
  for (let k = 1; k <= iterations; k++) {
    let far = 0;
    let farValue = -Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(px[i] - c0, py[i] - c1, pz[i] - c2) + sp[i];
      if (d > farValue) {
        farValue = d;
        far = i;
      }
    }
    const f = 1 / (k + 1);
    c0 = c0 + (px[far] - c0) * f;
    c1 = c1 + (py[far] - c1) * f;
    c2 = c2 + (pz[far] - c2) * f;
  }
  const reach = (x: number, y: number, z: number) => {
    let value = 0;
    for (let i = 0; i < n; i++) value = Math.max(value, Math.hypot(px[i] - x, py[i] - y, pz[i] - z) + sp[i]);
    return value;
  };

  let radius = reach(c0, c1, c2);
  const axes: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let step = radius * 0.1; step > 0.01; ) {
    let improved = false;
    for (const axis of axes) {
      const x = c0 + axis[0] * step;
      const y = c1 + axis[1] * step;
      const z = c2 + axis[2] * step;
      const r = reach(x, y, z);
      if (r < radius) {
        c0 = x;
        c1 = y;
        c2 = z;
        radius = r;
        improved = true;
      }
    }
    if (!improved) step /= 2;
  }
  return { centre: [c0, c1, c2], radius };
}

/** A ball a device must stay out of: the game switches it off inside. */
export interface KeepOut {
  centre: Vec3;
  radius: number;
}

const isClear = (p: Vec3, keepOut: KeepOut[]) => keepOut.every((k) => length(sub(p, k.centre)) >= k.radius);

/** `p` moved straight out of every ball it is in. Moving out of one can land in the next: check with `isClear`. */
function pushedOut(p: Vec3, keepOut: KeepOut[]): Vec3 {
  for (const k of keepOut) {
    const rel = sub(p, k.centre);
    if (length(rel) < k.radius) p = add(k.centre, scale(normalize(rel), k.radius * (1 + 1e-9)));
  }
  return p;
}

/**
 * The spot that holds every drop-out point within `range` and is outside every
 * `keepOut` ball: the centre of the smallest enclosing ball, or, when that is
 * too deep in, the best spot found on the surface of the ball it is in.
 * Undefined when no such spot is found.
 */
export function holdAll(points: DropPoint[], range: number, keepOut: KeepOut[] = [], iterations = 400): { position: Vec3; reach: number } | undefined {
  const { centre, radius } = enclosingBall(points, iterations);
  if (radius > range) return undefined;
  if (isClear(centre, keepOut)) return { position: centre, reach: radius };
  const zone = keepOut.find((k) => length(sub(centre, k.centre)) < k.radius)!;
  const onSurface = (u: Vec3) => add(zone.centre, scale(u, zone.radius * (1 + 1e-9)));
  const position = pushedOut(onSurface(refine(normalize(sub(centre, zone.centre)), (u) => reachNeeded(points, onSurface(u)), 0.1)), keepOut);
  const reach = reachNeeded(points, position);
  return reach <= range && isClear(position, keepOut) ? { position, reach } : undefined;
}

/**
 * Where to hold a quantum dampener.
 *
 * A dampener pulls nothing out of quantum; it stops ships within its range
 * from spooling. So the useful place is where targets end their jump: each
 * route drops out at one point on the destination's arrival sphere, and the
 * dampener holds a target if that point is within range.
 *
 * Returns the point whose farthest drop-out point is nearest (the centre of
 * their smallest enclosing ball) when one position holds them all, and
 * otherwise the candidate that holds the most. Never inside a `keepOut` ball
 * unless every candidate is.
 */
export function dampenPosition(points: DropPoint[], range: number, keepOut: KeepOut[] = []): Vec3 {
  if (points.length === 0) return [0, 0, 0];
  const all = holdAll(points, range, keepOut);
  if (all) return all.position;
  const { centre } = enclosingBall(points);
  const farthest = (p: Vec3) => ({ value: reachNeeded(points, p) });

  // No one spot holds them all: take the candidate that holds the most.
  const candidates: Vec3[] = [centre, ...points.map((p) => p.point)];
  for (let i = 0; i < points.length && candidates.length < 400; i++) {
    for (let j = i + 1; j < points.length && candidates.length < 400; j++) {
      if (length(sub(points[i].point, points[j].point)) <= 2 * range) {
        candidates.push(scale(add(points[i].point, points[j].point), 0.5));
      }
    }
  }
  const outside = keepOut.length > 0 ? candidates.map((p) => pushedOut(p, keepOut)).filter((p) => isClear(p, keepOut)) : candidates;
  let best = centre;
  let bestScore = -Infinity;
  for (const candidate of outside.length > 0 ? outside : candidates) {
    const e = evaluateDampen(points, candidate, range);
    const score = e.coverage - 1e-9 * farthest(candidate).value;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/** How many drop-out points a dampener of `range` at `position` holds. */
export function evaluateDampen(points: DropPoint[], position: Vec3, range: number): Evaluation {
  const results: RouteCoverage[] = points.map((p) => {
    const offset = length(sub(p.point, position));
    const coverage =
      p.spread < 1e-6
        ? offset <= range
          ? 1
          : 0
        : Math.min(1, circleOverlap(range, p.spread, offset) / (Math.PI * p.spread * p.spread));
    return { id: p.id, along: 0, offset, coneRadius: p.spread, coverage, margin: range - offset - p.spread };
  });
  return {
    routes: results,
    coverage: results.length ? results.reduce((sum, r) => sum + r.coverage, 0) / results.length : 0,
    margin: results.reduce((min, r) => Math.min(min, r.margin), Infinity),
  };
}
