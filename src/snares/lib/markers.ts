/**
 * Orbital markers: the six quantum travel points the game puts around every
 * planet and moon (OM-1 to OM-6), and the route-only ones around a star.
 *
 * The game files carry the rule, not the positions: the Planet and Moon star
 * map types spawn `NavPoint_SubPoint` entities, which use the `CardinalPoint`
 * record (named OM-1..6, arrival radius 1 km). The engine places them at run
 * time, so they are derived here.
 *
 * The radius is a fit, not a number from the files: `√2 × obstruction radius +
 * 10 km`. √2 is the ratio at which a straight hop between two neighbouring
 * markers just clears the body. Our own jump stops check it: a ship stops
 * √2 km from a marker (1 km short, 1 km to the side), and the stops at Hurston
 * OM-1 and Aberdeen OM-1 and OM-2 are 1,414 to 1,415 m from where this puts
 * them; the equatorial stops round Hurston, Crusader and Arial fit too. Moons
 * used a 7,177 m margin before, fitted to distances players reported for
 * Daymar and Yela; Arial and Aberdeen do not fit it (the polar stops would be
 * 1,755 to 1,765 m out), so one margin is used for both until a reading at a
 * Crusader moon says otherwise. Pyro and Nyx have nothing to check it against.
 *
 * The four equatorial markers (OM-3 to OM-6) ride their body's turn: they sit
 * inside its rotating zone and turn with it, as stations in low orbit do. The
 * pole markers (OM-1, OM-2) sit on the axis, so the turn leaves them where they
 * are. Which is which was named by the pilot in flight: OM-5 at Crusader, and a
 * lap of Arial in the order OM-6, 3, 5, 4 and Aberdeen OM-2, 6, 1. That puts
 * OM-3 on the body's local +y, OM-4 on −y, OM-5 on +x and OM-6 on −x.
 */

import type { Body } from "./types";
import { add, scale, type Vec3 } from "./vec";

/** Ships travelling to a marker drop out this far from it, metres (`CardinalPoint`). */
export const MARKER_ARRIVAL = 1_000;

const MARGIN = 10_000;

/** OM-1 and OM-2 over the poles, OM-3 to OM-6 around the equator. */
const AXES: Vec3[] = [
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
];

/** Distance of a body's orbital markers from its centre, metres. */
export function markerRadius(body: Body): number {
  return Math.SQRT2 * (body.obstruction ?? 0) + MARGIN;
}

/**
 * The six markers around a star, planet or moon; none for anything else. `pos`
 * is the unturned position; an equatorial marker of a turning body also carries
 * `rides` and `local`, so `turned` moves it with the body (see lib/spin.ts).
 */
export function markersOf(body: Body): Body[] {
  if (!body.obstruction || (body.kind !== "star" && body.kind !== "planet" && body.kind !== "moon")) return [];
  const radius = markerRadius(body);
  return AXES.map((axis, index) => ({
    id: `${body.id}_OM${index + 1}`,
    name: `${body.name} OM-${index + 1}`,
    kind: "marker" as const,
    parent: body.id,
    pos: add(body.pos, scale(axis, radius)),
    ...(index >= 2 && body.spin && body.kind !== "star" ? { rides: body.id, local: scale(axis, radius) } : {}),
    arrival: MARKER_ARRIVAL,
    // A star's points only ever show up as stops on a plotted route.
    hidden: body.kind === "star" ? true : undefined,
    weight: 0,
  }));
}

/** A system's bodies with every orbital marker added after them. */
export function withMarkers(bodies: Body[]): Body[] {
  if (bodies.some((b) => b.kind === "marker")) return bodies;
  return [...bodies, ...bodies.flatMap(markersOf)];
}
