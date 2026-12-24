import { describe, expect, it } from "vitest";

import { bestDirection, bestPartialDirection, circleOverlap, corridor, enclosingBall, evaluate, type DropPoint, type Route } from "./solver";
import { add, dot, length, normalize, scale, sub, tangentBasis, type Vec3 } from "./vec";

const dest: Vec3 = [0, 0, 0];
const route = (id: string, origin: Vec3, spread = 0): Route => ({ id, label: id, origin, spread });
const deg = (d: number) => (d * Math.PI) / 180;
const at = (angle: number, dist: number): Vec3 => [Math.cos(deg(angle)) * dist, Math.sin(deg(angle)) * dist, 0];

describe("bestDirection", () => {
  it("follows a single route exactly", () => {
    const { direction, phi } = bestDirection(dest, [route("a", [0, 5e9, 0])]);
    expect(direction[1]).toBeCloseTo(1, 9);
    expect(phi).toBeCloseTo(0, 9);
  });

  it("bisects two routes, needing sin of half the angle between them", () => {
    const { direction, phi } = bestDirection(dest, [route("a", at(0, 1e10)), route("b", at(10, 2e10))]);
    expect(direction[0]).toBeCloseTo(Math.cos(deg(5)), 7);
    expect(direction[1]).toBeCloseTo(Math.sin(deg(5)), 7);
    expect(phi).toBeCloseTo(Math.sin(deg(5)), 7);
  });

  it("is governed by the widest pair, not the mean, when routes bunch up", () => {
    const routes = [0, 1, 2, 20].map((a) => route(String(a), at(a, 1e10)));
    const { direction, phi } = bestDirection(dest, routes);
    expect(phi).toBeCloseTo(Math.sin(deg(10)), 6);
    expect(Math.atan2(direction[1], direction[0])).toBeCloseTo(deg(10), 6);
  });

  it("finds the circumcentre of three routes out of plane", () => {
    const origins: Vec3[] = [
      [1e10, 1e8, 0],
      [1e10, -1e8, 0],
      [1e10, 0, 1.5e8],
    ];
    const { direction, phi } = bestDirection(dest, origins.map((o, i) => route(String(i), o)));
    const needs = origins.map((o) => Math.sqrt(1 - dot(direction, normalize(o)) ** 2));
    // All three bind at the optimum.
    expect(Math.max(...needs) - Math.min(...needs)).toBeLessThan(1e-9);
    expect(phi).toBeCloseTo(needs[0], 9);
  });

  it("charges a route for its departure spread", () => {
    const { phi } = bestDirection(dest, [route("a", [1e10, 0, 0], 1e6)]);
    expect(phi).toBeCloseTo(1e-4, 9);
  });
});

describe("corridor", () => {
  it("reaches out to radius over phi", () => {
    const routes = [route("a", at(0, 1e10)), route("b", at(1, 1e10))];
    const c = corridor(dest, routes, { radius: 20000, arrival: 24000 });
    expect(c.minDistance).toBe(44000);
    expect(c.maxDistance).toBeCloseTo(20000 / Math.sin(deg(0.5)), 0);
    expect(c.feasible).toBe(true);

    // Just inside the far end everything is covered, with almost nothing to spare.
    const edge = evaluate(dest, routes, scale(c.direction, c.maxDistance * 0.999), 20000);
    expect(edge.coverage).toBe(1);
    expect(edge.margin).toBeGreaterThan(0);
    expect(edge.margin).toBeLessThan(25);
    const past = evaluate(dest, routes, scale(c.direction, c.maxDistance * 1.05), 20000);
    expect(past.margin).toBeLessThan(0);
  });

  it("is infeasible when the routes diverge before the dropout sphere is cleared", () => {
    const c = corridor(dest, [route("a", at(0, 1e10)), route("b", at(90, 1e10))], { radius: 20000, arrival: 1e6 });
    expect(c.feasible).toBe(false);
  });

  it("keeps the snare out of a lone route's departure zone", () => {
    const c = corridor(dest, [route("a", [1e9, 0, 0], 1000)], { radius: 20000, arrival: 24000 });
    expect(c.maxDistance).toBeCloseTo(1e9 - 1000 - 20000, 3);
  });
});

describe("evaluate", () => {
  it("reports offset, cone radius and margin", () => {
    const e = evaluate(dest, [route("a", [1e9, 0, 0], 1e6)], [1e7, 5000, 0], 20000);
    expect(e.routes[0].along).toBeCloseTo(1e7);
    expect(e.routes[0].offset).toBeCloseTo(5000);
    expect(e.routes[0].coneRadius).toBeCloseTo(10000);
    expect(e.routes[0].margin).toBeCloseTo(5000);
    expect(e.coverage).toBe(1);
  });

  it("gives partial coverage when the cone is wider than the snare", () => {
    const e = evaluate(dest, [route("a", [1e9, 0, 0], 4e6)], [1e7, 0, 0], 20000);
    // Cone radius 40 km, snare 20 km, concentric: a quarter of the area.
    expect(e.coverage).toBeCloseTo(0.25, 9);
    expect(e.margin).toBeCloseTo(-20000);
  });

  it("does not cover a route the snare sits behind or beyond", () => {
    expect(evaluate(dest, [route("a", [1e9, 0, 0])], [-1e6, 0, 0], 20000).coverage).toBe(0);
    expect(evaluate(dest, [route("a", [1e9, 0, 0])], [2e9, 0, 0], 20000).coverage).toBe(0);
  });
});

describe("circleOverlap", () => {
  it("handles disjoint, contained and crossing circles", () => {
    expect(circleOverlap(1, 1, 3)).toBe(0);
    expect(circleOverlap(3, 1, 0.5)).toBeCloseTo(Math.PI);
    expect(circleOverlap(1, 1, 0)).toBeCloseTo(Math.PI);
    // Two unit circles one radius apart: 2*pi/3 - sqrt(3)/2.
    expect(circleOverlap(1, 1, 1)).toBeCloseTo((2 * Math.PI) / 3 - Math.sqrt(3) / 2, 9);
  });

  it("stays a fraction for a cone millimetres wide on the edge of a 20 km snare", () => {
    for (const cone of [0.0005, 0.0033, 0.32, 1]) {
      const share = (offset: number) => circleOverlap(20_000, cone, offset) / (Math.PI * cone * cone);
      expect(share(20_000 - cone * 0.999)).toBeCloseTo(1, 3);
      expect(share(20_000)).toBeCloseTo(0.5, 3);
      expect(share(20_000 + cone * 0.999)).toBeCloseTo(0, 3);
    }
  });
});

describe("bestPartialDirection", () => {
  it("abandons the outlier to cover the cluster", () => {
    const routes = [route("a", at(0, 1e10)), route("b", at(0.2, 1e10)), route("far", at(60, 1e10))];
    const dist = 1e7;
    const { direction } = bestDirection(dest, routes);
    const u = bestPartialDirection(dest, routes, 20000, dist, direction);
    const e = evaluate(dest, routes, add(dest, scale(u, dist)), 20000);
    expect(e.coverage).toBeCloseTo(2 / 3, 6);
    expect(e.routes.find((r) => r.id === "far")?.coverage).toBe(0);
  });
});

/**
 * The hot loops of `bestDirection` and `enclosingBall` are written out by component for speed (the scout's
 * full Stanton scan went from 9.6 s to 3.2 s in snare mode, 5.5 s to 3.1 s dampening). These are the plain
 * versions they replaced; the fast ones must give the same numbers to the last bit.
 */
describe("fast solver loops match the plain ones", () => {
  type Axis = { dir: Vec3; length: number; spread: number };
  const need = (a: Axis, u: Vec3) => {
    const c = dot(u, a.dir);
    if (c <= 0) return 1 - c;
    const coneSlope = a.length > 0 ? a.spread / a.length : 0;
    return Math.sqrt(Math.max(0, 1 - c * c)) + coneSlope * c;
  };
  const worst = (list: Axis[], u: Vec3) => {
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
  };
  const refine = (start: Vec3, cost: (u: Vec3) => number, step = 0.2): Vec3 => {
    let best = start;
    let bestCost = cost(best);
    for (let iteration = 0; iteration < 400 && step > 1e-13; iteration++) {
      const [e1, e2] = tangentBasis(best);
      let improved = false;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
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
  };
  const plainDirection = (d: Vec3, routes: Route[]) => {
    const list = routes.map((r) => {
      const v = sub(r.origin, d);
      return { dir: normalize(v), length: length(v), spread: r.spread };
    });
    let u = normalize(list.reduce<Vec3>((sum, a) => add(sum, a.dir), [0, 0, 0]));
    if (!Number.isFinite(u[0]) || length(u) === 0) u = list[0].dir;
    for (let k = 1; k <= 300; k++) {
      const { index } = worst(list, u);
      u = normalize(add(u, scale(sub(list[index].dir, u), 1 / (k + 1))));
    }
    u = refine(u, (v) => worst(list, v).value);
    return { direction: u, phi: worst(list, u).value };
  };
  const reachNeeded = (points: DropPoint[], p: Vec3) => {
    let value = 0;
    for (const point of points) value = Math.max(value, length(sub(point.point, p)) + point.spread);
    return value;
  };
  const plainBall = (points: DropPoint[], iterations: number) => {
    let centre = scale(points.reduce<Vec3>((sum, p) => add(sum, p.point), [0, 0, 0]), 1 / points.length);
    for (let k = 1; k <= iterations; k++) {
      let far = points[0];
      let farValue = -Infinity;
      for (const point of points) {
        const d = length(sub(point.point, centre)) + point.spread;
        if (d > farValue) {
          farValue = d;
          far = point;
        }
      }
      centre = add(centre, scale(sub(far.point, centre), 1 / (k + 1)));
    }
    let radius = reachNeeded(points, centre);
    const axes: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let step = radius * 0.1; step > 0.01; ) {
      let improved = false;
      for (const axis of axes) {
        const candidate = add(centre, scale(axis, step));
        const r = reachNeeded(points, candidate);
        if (r < radius) {
          centre = candidate;
          radius = r;
          improved = true;
        }
      }
      if (!improved) step /= 2;
    }
    return { centre, radius };
  };
  // A small fixed generator, so a failure can be replayed.
  const random = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

  it("bestDirection", () => {
    const next = random(7);
    for (let trial = 0; trial < 60; trial++) {
      const d: Vec3 = [(next() - 0.5) * 4e10, (next() - 0.5) * 4e10, (next() - 0.5) * 1e9];
      const routes = Array.from({ length: 1 + Math.floor(next() * 12) }, (_, i) =>
        route(String(i), add(d, [(next() - 0.5) * 6e10, (next() - 0.5) * 6e10, (next() - 0.5) * 6e9]), next() < 0.3 ? 0 : next() * 2e6),
      );
      expect(bestDirection(d, routes)).toEqual(plainDirection(d, routes));
    }
    // Degenerate: every route on top of the destination.
    expect(bestDirection(dest, [route("a", dest)])).toEqual(plainDirection(dest, [route("a", dest)]));
  });

  it("enclosingBall", () => {
    const next = random(11);
    for (let trial = 0; trial < 60; trial++) {
      const points = Array.from({ length: 1 + Math.floor(next() * 15) }, (_, i) => ({
        id: String(i),
        point: [1e10 + (next() - 0.5) * 6e4, -3e9 + (next() - 0.5) * 6e4, (next() - 0.5) * 2e4] as Vec3,
        spread: next() * 3_000,
      }));
      for (const iterations of [60, 400]) expect(enclosingBall(points, iterations)).toEqual(plainBall(points, iterations));
    }
  });
});
