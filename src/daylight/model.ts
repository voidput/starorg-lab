// Daylight page: which places of a planet or moon are in light, for how long, and when that changes.
// The sun's place over a body is worked out in ../map/sky.ts. Pure (tests/daylight.test.ts).
import { localHour, nextSun, sunHeight, sunOver, type Sun } from "../map/sky.ts";
import type { Vec3 } from "../map/data.ts";

/** bodies whose turn was checked against jumps logged in game (snares/lib/spin.ts) */
export const CHECKED = new Set(["Stanton1", "Stanton2", "Stanton1a", "Stanton1b"]);

export interface Spot { id: string; name: string; lat: number; lon: number; /** what it is, small under the name */ kind?: string }
export interface Row extends Spot {
  light: boolean;
  /** local time, 0..24 */
  hour: number;
  /** hours until it changes, and until it changes back; undefined where the sun never crosses the horizon */
  left?: number; back?: number;
  /** lit stretches of the next full day, 0..1 of it */
  lit: [number, number][];
}

export const sunNow = (body: Vec3, star: Vec3, turn: number): Sun => sunOver(body, star, turn);

export function rowOf(s: Spot, sun: Sun, rot: number): Row {
  const light = sunHeight(sun, s.lat, s.lon) > 0, n = nextSun(sun, s.lat, s.lon, rot), hour = localHour(sun, s.lon);
  if (!n) return { ...s, light, hour, lit: light ? [[0, 1]] : [] };
  const rise = n.rise / rot, set = n.set / rot;
  return { ...s, light, hour, left: light ? n.set : n.rise, back: light ? n.rise : n.set, lit: light ? [[0, set], [rise, 1]] : [[rise, set]] };
}

/** lit places first, the most light left at the top; then dark ones, the first to get light at the top */
export function sortRows<R extends Row>(rows: R[]): { light: R[]; dark: R[] } {
  const far = (r: Row) => r.left ?? Infinity;
  return {
    light: rows.filter((r) => r.light).sort((a, b) => far(b) - far(a) || a.name.localeCompare(b.name)),
    dark: rows.filter((r) => !r.light).sort((a, b) => far(a) - far(b) || a.name.localeCompare(b.name)),
  };
}

/** full and half clock hours within the next `hours`, as shares of it (whole hours only when the day is long) */
export function ticks(now: number, hours: number): { at: number; t: number }[] {
  const step = hours > 3.5 ? 3_600_000 : 1_800_000, out: { at: number; t: number }[] = [];
  for (let t = Math.ceil((now + 60_000) / step) * step; t < now + hours * 3_600_000; t += step) out.push({ at: (t - now) / (hours * 3_600_000), t });
  return out;
}
