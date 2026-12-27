// Map geometry: the system camera (orthographic, yaw + pitch), surface lat / long, the globe projection,
// label decluttering and derived orbital markers. Pure, unit-tested (tests/map_geo.test.ts).
import type { Vec3 } from "./data.ts";

export interface Camera {
  /** world point at the centre of the view, metres */
  c: Vec3;
  /** pixels per metre */
  ppm: number;
  /** turn about the system z axis, radians */
  yaw: number;
  /** tilt from top-down, radians (0 = looking down the z axis) */
  pitch: number;
}

export const PPM_MIN = 1e-12;
export const PPM_MAX = 2;
export const clampPpm = (ppm: number) => Math.min(PPM_MAX, Math.max(PPM_MIN, ppm));

/** world -> screen [x, y] plus depth toward the viewer (bigger = nearer) */
export function project(cam: Camera, w: number, h: number, p: Vec3): [number, number, number] {
  const x = p[0] - cam.c[0], y = p[1] - cam.c[1], z = p[2] - cam.c[2];
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const rx = x * cy - y * sy;
  const ry = x * sy + y * cy;
  return [w / 2 + rx * cam.ppm, h / 2 - (ry * cp + z * sp) * cam.ppm, z * cp - ry * sp];
}

/** world displacement in the view plane for a screen displacement (pixels; y down) */
export function unprojectDelta(cam: Camera, dx: number, dy: number): Vec3 {
  const rx = dx / cam.ppm, up = -dy / cam.ppm;
  const ry = up * Math.cos(cam.pitch), z = up * Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  return [rx * cy + ry * sy, -rx * sy + ry * cy, z];
}

/** zoom by `factor` keeping the world point under screen offset (dx, dy) from the centre fixed */
export function zoomAt(cam: Camera, factor: number, dx: number, dy: number): Camera {
  const before = unprojectDelta(cam, dx, dy);
  const next = { ...cam, ppm: clampPpm(cam.ppm * factor) };
  const after = unprojectDelta(next, dx, dy);
  next.c = [cam.c[0] + before[0] - after[0], cam.c[1] + before[1] - after[1], cam.c[2] + before[2] - after[2]];
  return next;
}

/** camera that fits every point (each with a radius) in a w × h view with `pad` pixels to spare; keeps yaw / pitch */
export function fit(points: { p: Vec3; r?: number }[], w: number, h: number, cam: Pick<Camera, "yaw" | "pitch">, pad = 40, minHalf = 2e5): Camera {
  if (!points.length) return { c: [0, 0, 0], ppm: 1e-9, yaw: cam.yaw, pitch: cam.pitch };
  // screen-space box at 1 px per metre about the origin, then centre + scale
  const unit: Camera = { c: [0, 0, 0], ppm: 1, yaw: cam.yaw, pitch: cam.pitch };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { p, r = 0 } of points) {
    const [x, y] = project(unit, 0, 0, p);
    x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
  }
  const bw = Math.max(x1 - x0, 2 * minHalf), bh = Math.max(y1 - y0, 2 * minHalf);
  const ppm = clampPpm(Math.max(1e-15, Math.min(Math.max(1, w - 2 * pad) / bw, Math.max(1, h - 2 * pad) / bh)));
  // the world point under the box centre: screen offset from the unit camera's origin, back into the view plane
  const d = unprojectDelta(unit, (x0 + x1) / 2, (y0 + y1) / 2);
  return { c: d, ppm, yaw: cam.yaw, pitch: cam.pitch };
}

// ---- surface ----

export interface LatLon { lat: number; lon: number; /** metres above the body radius (negative = under it) */ alt: number }

/** body-local position (z = spin axis) -> latitude / longitude in degrees + altitude over `radius` */
export function latLon(local: Vec3, radius: number): LatLon {
  const d = Math.hypot(local[0], local[1], local[2]);
  if (!(d > 0)) return { lat: 0, lon: 0, alt: -radius };
  const lat = (Math.asin(Math.max(-1, Math.min(1, local[2] / d))) * 180) / Math.PI;
  const lon = (Math.atan2(local[1], local[0]) * 180) / Math.PI;
  return { lat, lon, alt: d - radius };
}

/** compass heading (degrees, 0 = north, 90 = east) to start on from (lat1, lon1) to reach (lat2, lon2) by the shortest
 * way over the globe; undefined when the two are the same point or one is a pole's opposite. North is the +z pole and
 * longitude grows eastward (assumed to be what the in-game compass shows). */
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number | undefined {
  const r = Math.PI / 180, φ1 = lat1 * r, φ2 = lat2 * r, dλ = (lon2 - lon1) * r;
  const y = Math.sin(dλ) * Math.cos(φ2), x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
  if (Math.hypot(x, y) < 1e-12) return undefined;
  return ((Math.atan2(y, x) / r) % 360 + 360) % 360;
}
/** distance over the ground (metres) between two points on a globe of `radius` */
export function groundDist(lat1: number, lon1: number, lat2: number, lon2: number, radius: number): number {
  const r = Math.PI / 180, a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)));
}
const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** "047° NE" */
export const fmtBearing = (deg: number) => `${String(Math.round(deg) % 360).padStart(3, "0")}° ${POINTS[Math.round(deg / 22.5) % 16]}`;

/** orthographic globe: lat / lon (deg) seen from over (lat0, lon0); x right, y up, unit sphere; front = facing the viewer */
export function ortho(lat: number, lon: number, lat0: number, lon0: number): { x: number; y: number; front: boolean } {
  const r = Math.PI / 180;
  const φ = lat * r, λ = (lon - lon0) * r, φ0 = lat0 * r;
  const x = Math.cos(φ) * Math.sin(λ);
  const y = Math.cos(φ0) * Math.sin(φ) - Math.sin(φ0) * Math.cos(φ) * Math.cos(λ);
  const cosc = Math.sin(φ0) * Math.sin(φ) + Math.cos(φ0) * Math.cos(φ) * Math.cos(λ);
  return { x, y, front: cosc >= 0 };
}

/** inverse of ortho for a point on the disc (x² + y² ≤ 1); undefined off the disc */
export function orthoInverse(x: number, y: number, lat0: number, lon0: number): { lat: number; lon: number } | undefined {
  const rho = Math.hypot(x, y);
  if (rho > 1) return undefined;
  const r = Math.PI / 180, φ0 = lat0 * r;
  if (rho < 1e-12) return { lat: lat0, lon: lon0 };
  const c = Math.asin(rho);
  const lat = Math.asin(Math.cos(c) * Math.sin(φ0) + (y * Math.sin(c) * Math.cos(φ0)) / rho);
  const lon = lon0 * r + Math.atan2(x * Math.sin(c), rho * Math.cos(c) * Math.cos(φ0) - y * Math.sin(c) * Math.sin(φ0));
  return { lat: lat / r, lon: wrapLon(lon / r) };
}

/** longitude into (-180, 180] */
export const wrapLon = (lon: number) => { const v = ((((lon + 180) % 360) + 360) % 360) - 180; return v === -180 ? 180 : v; };

/** "12.3° N 45.6° W" */
export function fmtLatLon(lat: number, lon: number, digits = 1): string {
  const a = (v: number) => Math.abs(v).toFixed(digits);
  return `${a(lat)}° ${lat >= 0 ? "N" : "S"} ${a(lon)}° ${lon >= 0 ? "E" : "W"}`;
}

// ---- labels ----

export interface LabelBox {
  id: string; x: number; y: number; w: number; h: number; prio: number;
  /** other x positions to try, in order, when `x` collides (e.g. the left side of the dot) */
  alt?: number[];
}

/**
 * Greedy declutter: labels in priority order (lower first), each kept at the first of its positions (x, then alt)
 * that overlaps no label already kept and lies inside the view. Returns kept id -> the x it was placed at.
 * Ties keep the input order.
 */
export function declutter(boxes: LabelBox[], vw: number, vh: number, gap = 2): Map<string, number> {
  const order = boxes.map((b, i) => [b, i] as const).sort((a, b) => a[0].prio - b[0].prio || a[1] - b[1]).map(([b]) => b);
  const out = new Map<string, number>();
  const cell = 64, grid = new Map<string, LabelBox[]>();
  const keys = (b: LabelBox) => {
    const k: string[] = [];
    for (let gx = Math.floor(b.x / cell); gx <= Math.floor((b.x + b.w) / cell); gx++)
      for (let gy = Math.floor(b.y / cell); gy <= Math.floor((b.y + b.h) / cell); gy++) k.push(`${gx},${gy}`);
    return k;
  };
  for (const b0 of order) {
    for (const x of [b0.x, ...(b0.alt ?? [])]) {
      const b = { ...b0, x };
      if (b.x < 0 || b.y < 0 || b.x + b.w > vw || b.y + b.h > vh) continue;
      const ks = keys(b);
      const hit = ks.some((k) => (grid.get(k) ?? []).some((o) => b.x < o.x + o.w + gap && o.x < b.x + b.w + gap && b.y < o.y + o.h + gap && o.y < b.y + b.h + gap));
      if (hit) continue;
      out.set(b.id, x);
      for (const k of ks) { if (!grid.has(k)) grid.set(k, []); grid.get(k)!.push(b); }
      break;
    }
  }
  return out;
}

// ---- orbital markers (derived) ----

/**
 * OM-1..6 around a planet or moon. The game files carry the rule (NavPoint_SubPoint / CardinalPoint), not the
 * positions; the distance is the fit the snares planner uses (√2 × obstruction radius + margin), so these are
 * derived, not read. OM-1 / OM-2 over the poles, OM-3..6 around the equator, in the body's non-turning frame.
 */
export function markers(center: Vec3, obstruction: number, moon: boolean): { name: string; p: Vec3 }[] {
  const d = Math.SQRT2 * obstruction + (moon ? 7177 : 10000);
  const axes: Vec3[] = [[0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0]];
  return axes.map((a, i) => ({ name: `OM-${i + 1}`, p: [center[0] + a[0] * d, center[1] + a[1] * d, center[2] + a[2] * d] }));
}

/** distance for a player: 12.9 Gm, 12,345 km, 4.2 km, 850 m */
export function fmtDist(m: number): string {
  if (!isFinite(m)) return "—";
  const a = Math.abs(m);
  if (a >= 1e9) return `${(m / 1e9).toFixed(a >= 1e10 ? 1 : 2)} Gm`;
  if (a >= 1e4) return `${Math.round(m / 1000).toLocaleString("en-US")} km`;
  if (a >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m)} m`;
}
