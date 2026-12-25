// Daylight and weather of a planet or moon. Pure (tests/map_globe.test.ts).
//
// Daylight is worked out, not looked up: the star stands at the system's centre, a body does not move along an orbit,
// it only turns about its z axis once per `rot` real hours (game files). How far it has turned right now comes from the
// planner's clock (snares/lib/spin.ts), whose offset per body is fitted, or from a turn the player has read in game.
//
// Weather is only partly knowable: the files hold each body's settings (top wind speed, temperature and its range,
// cloud map, whether rain or snow can fall), but the clouds and the wind map move on a timer whose state they do not
// hold. So this gives settings and what holds at any time (wind by latitude), never a forecast.
import type { Vec3 } from "./data.ts";

const D = Math.PI / 180;
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** where the star stands straight overhead, in the map's lat / lon; `turn` = degrees the body has turned from the map's frame */
export interface Sun { lat: number; lon: number }
export function sunOver(body: Vec3, star: Vec3, turn: number): Sun {
  const x = star[0] - body[0], y = star[1] - body[1], z = star[2] - body[2];
  return { lat: Math.atan2(z, Math.hypot(x, y)) / D, lon: wrap(Math.atan2(y, x) / D - turn) };
}

/** height of the star over a level horizon, degrees (negative: night) */
export function sunHeight(sun: Sun, lat: number, lon: number): number {
  const s = Math.sin(lat * D) * Math.sin(sun.lat * D) + Math.cos(lat * D) * Math.cos(sun.lat * D) * Math.cos((lon - sun.lon) * D);
  return Math.asin(Math.max(-1, Math.min(1, s))) / D;
}

/** local time on a 24-hour face (12 = the star at its highest) */
export const localHour = (sun: Sun, lon: number) => (((lon - sun.lon) / 15 + 12) % 24 + 24) % 24;
export const fmtClock = (h: number) => { const m = Math.floor(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

/** real hours until the next sunrise and sunset; undefined where the star does not cross the horizon */
export function nextSun(sun: Sun, lat: number, lon: number, rot: number): { rise: number; set: number } | undefined {
  const c = -Math.tan(lat * D) * Math.tan(sun.lat * D);
  if (!(Math.abs(c) < 1)) return undefined;
  const half = Math.acos(c) / D, at = wrap(lon - sun.lon), until = (a: number) => (((a - at) % 360 + 360) % 360 / 360) * rot;
  return { rise: until(-half), set: until(half) };
}

/** real time, short: "2 h 05 min" / "14 min" */
export function fmtHours(h: number): string {
  const m = Math.round(h * 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

export interface Weather {
  /** kelvin: mean and range */
  T?: number; dT?: number;
  hum?: number; dHum?: number;
  /** top wind speed, m/s */
  wind?: number;
  /** the cloud map moves */
  drift?: 1; rain?: 1; snow?: 1;
  /** mean and top share (%) of the top wind speed per 5 degrees of latitude, from the north pole */
  bands?: [number, number][];
}

/** wind at a latitude, m/s: usual and strongest, whichever way the map is turned */
export function windAt(wx: Weather, lat: number): { mean: number; max: number } | undefined {
  if (!wx.wind || !wx.bands?.length) return undefined;
  const b = wx.bands[Math.max(0, Math.min(wx.bands.length - 1, Math.floor(((90 - lat) / 180) * wx.bands.length)))];
  return { mean: (b[0] / 100) * wx.wind, max: (b[1] / 100) * wx.wind };
}

export interface GlobeMeta { yaw: number; img?: string; clouds?: string; /** colour the air scatters, 0..1 */ air: [number, number, number]; wx: Weather }
export interface GlobeIndex { build?: string; bodies: Record<string, GlobeMeta> }

const num = (v: unknown): v is number => typeof v === "number" && isFinite(v);
const file = (v: unknown) => (typeof v === "string" && /^[\w-]+\.webp$/.test(v) ? v : undefined);

/** raw public/globe/index.json -> index; fields that are not what they should be are dropped */
export function parseGlobeIndex(raw: unknown): GlobeIndex {
  const r = (raw && typeof raw === "object" ? raw : {}) as { build?: unknown; bodies?: unknown };
  const bodies: Record<string, GlobeMeta> = {};
  for (const [id, v] of Object.entries((r.bodies && typeof r.bodies === "object" ? r.bodies : {}) as Record<string, Partial<GlobeMeta> | null>)) {
    if (!v || typeof v !== "object") continue;
    const w = (v.wx && typeof v.wx === "object" ? v.wx : {}) as Weather, wx: Weather = {};
    for (const k of ["T", "dT", "hum", "dHum", "wind"] as const) if (num(w[k])) wx[k] = w[k];
    for (const k of ["drift", "rain", "snow"] as const) if (w[k]) wx[k] = 1;
    if (Array.isArray(w.bands) && w.bands.every((b) => Array.isArray(b) && num(b[0]) && num(b[1]))) wx.bands = w.bands;
    const air = Array.isArray(v.air) && v.air.length === 3 && v.air.every(num) ? v.air : ([0.4, 0.6, 1] as [number, number, number]);
    bodies[id] = { yaw: num(v.yaw) ? v.yaw : 0, img: file(v.img), clouds: file(v.clouds), air, wx };
  }
  return { build: typeof r.build === "string" ? r.build : undefined, bodies };
}
