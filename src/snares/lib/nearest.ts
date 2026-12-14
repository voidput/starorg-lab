/**
 * "Nearest spots from here": the scout's solved spots, ranked for a pilot at a
 * given position. Each spot's scout value (traffic weight, watched penalty and
 * the `ease` setting, as the scout ranks it) is divided by 1 + the fly time to
 * it in seconds: a model choice, said on the page. Fly time is a straight
 * quantum jump with the given drive (spool + travelTime); a spot whose straight
 * line from here runs through a planet, moon or star is never ranked.
 */

import { travelTime } from "./kinematics";
import { obstructions } from "./routing";
import type { Body, QuantumDrive } from "./types";
import { distance, type Vec3 } from "./vec";

export interface SpotCandidate {
  destId: string;
  /** The scout's value for the spot. */
  value: number;
  /** The solved spot, system frame, metres. */
  spot?: Vec3;
}

export interface FromHere<T extends SpotCandidate> {
  candidate: T;
  distance: number;
  /** Seconds, spool included; undefined without a drive. */
  flyTime?: number;
  rank: number;
}

export function nearestSpots<T extends SpotCandidate>(
  candidates: T[],
  from: Vec3,
  bodies: Body[],
  drive: QuantumDrive | undefined,
  limit = 5,
): { list: FromHere<T>[]; blocked: number } {
  const list: FromHere<T>[] = [];
  let blocked = 0;
  for (const candidate of candidates) {
    if (!candidate.spot || !(candidate.value > 0)) continue;
    if (obstructions(from, candidate.spot, bodies, new Set()).length > 0) {
      blocked++;
      continue;
    }
    const d = distance(from, candidate.spot);
    const flyTime = drive ? drive.spool + travelTime(d, drive) : undefined;
    list.push({ candidate, distance: d, flyTime, rank: flyTime === undefined ? candidate.value : candidate.value / (1 + flyTime) });
  }
  list.sort((a, b) => b.rank - a.rank || a.distance - b.distance || a.candidate.destId.localeCompare(b.candidate.destId));
  return { list: list.slice(0, limit), blocked };
}
