// The globe's camera: a perspective view of the unit sphere that looks at one point on the ground (lat0, lon0) from
// a distance, turned (`head`) and leaned back (`tilt`). Everything drawn over the globe goes through globeProject and
// globeInverse; the WebGL shader (globeGl.ts) uses the same numbers. Pure, tested in tests/map_globe.test.ts.

export interface GlobeView {
  lat0: number; lon0: number;
  /** globe radius at the point looked at, as a share of the smaller view side */
  zoom: number;
  /** compass bearing that points up the screen, degrees */
  head: number;
  /** lean back from straight down, degrees */
  tilt: number;
}
export type Mat3 = [number, number, number, number, number, number, number, number, number];
export interface GlobeCam {
  /** distance of the eye from the point looked at, in body radii */
  d: number;
  st: number; ct: number;
  /** rows: right, up, out of the ground at the point looked at, in the body's axes */
  m: Mat3;
}

const D = Math.PI / 180;
/** half the view over the tangent of half its opening angle (40 degrees) */
const FOCAL = 0.5 / Math.tan(20 * D);
export const TILT_MAX = 70;
/** whole globe in view */
export const HOME_ZOOM = 0.56;

/** `flat`: seen from so far off that it is orthographic, straight down, north up (the drawing without WebGL) */
export function globeCam(v: GlobeView, flat = false): GlobeCam {
  const la = v.lat0 * D, lo = v.lon0 * D, h = flat ? 0 : v.head * D, t = flat ? 0 : v.tilt * D;
  const sa = Math.sin(la), ca = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo), sh = Math.sin(h), ch = Math.cos(h);
  const e = [-so, co, 0], n = [-sa * co, -sa * so, ca];
  return {
    d: flat ? 1e7 : FOCAL / v.zoom, st: Math.sin(t), ct: Math.cos(t),
    m: [ch * e[0] - sh * n[0], ch * e[1] - sh * n[1], -sh * n[2], sh * e[0] + ch * n[0], sh * e[1] + ch * n[1], ch * n[2], ca * co, ca * so, sa],
  };
}

export const unit = (lat: number, lon: number): [number, number, number] => {
  const c = Math.cos(lat * D);
  return [c * Math.cos(lon * D), c * Math.sin(lon * D), Math.sin(lat * D)];
};

/** a ground point on screen: x right, y up from the view centre in globe radii (times the pixel radius = pixels); front = not hidden behind the horizon */
export function globeProject(c: GlobeCam, lat: number, lon: number): { x: number; y: number; front: boolean } {
  const [px, py, pz] = unit(lat, lon), { m, d, st, ct } = c;
  const x = px * m[0] + py * m[1] + pz * m[2], y = px * m[3] + py * m[4] + pz * m[5], up = px * m[6] + py * m[7] + pz * m[8];
  const z = up - 1, depth = d - (ct * z - st * y);
  if (depth <= 0) return { x: 0, y: 0, front: false };
  const k = d / depth;
  // over the horizon when the eye is above the ground plane at that point
  return { x: x * k, y: (ct * y + st * z) * k, front: up * (1 + d * ct) - y * d * st >= 1 };
}

/** the ground under a screen point (units of globeProject); undefined on the sky */
export function globeInverse(c: GlobeCam, sx: number, sy: number): { lat: number; lon: number } | undefined {
  const { m, d, st, ct } = c;
  let rx = sx / d, ry = (sy / d) * ct + st, rz = (sy / d) * st - ct;
  const len = Math.hypot(rx, ry, rz);
  rx /= len; ry /= len; rz /= len;
  // eye = out + d (0, -st, ct); |eye|^2 - 1 is written out so that it keeps its digits close to the ground
  const oy = -d * st, oz = 1 + d * ct, b = oy * ry + oz * rz, q = d * d + 2 * d * ct, disc = b * b - q;
  if (disc < 0 || b >= 0) return undefined;
  const t = q / (-b + Math.sqrt(disc));
  const x = t * rx, y = oy + t * ry, z = oz + t * rz;
  const gx = x * m[0] + y * m[3] + z * m[6], gy = x * m[1] + y * m[4] + z * m[7], gz = x * m[2] + y * m[5] + z * m[8];
  return { lat: Math.asin(Math.max(-1, Math.min(1, gz))) / D, lon: Math.atan2(gy, gx) / D };
}

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const clampLat = (a: number) => Math.max(-89, Math.min(89, a));

/** the view after the ground is dragged by (dx, dy) screen pixels; `rad` = pixels per globe radius */
export function dragView(v: GlobeView, dx: number, dy: number, rad: number): GlobeView {
  const h = v.head * D, k = 1 / (rad * D), up = (dy * k) / Math.max(0.35, Math.cos(v.tilt * D)), right = -dx * k;
  const east = right * Math.cos(h) + up * Math.sin(h), north = up * Math.cos(h) - right * Math.sin(h);
  return { ...v, lat0: clampLat(v.lat0 + north), lon0: wrap(v.lon0 + east / Math.max(0.15, Math.cos(v.lat0 * D))) };
}

/** the view at another zoom with the ground under the screen point (units of pixels from the centre, y up) kept there */
export function zoomView(v: GlobeView, zoom: number, px: number, py: number, side: number, flat = false): GlobeView {
  const next = { ...v, zoom }, was = globeInverse(globeCam(v, flat), px / (side * v.zoom), py / (side * v.zoom));
  const is = was && globeInverse(globeCam(next, flat), px / (side * zoom), py / (side * zoom));
  if (!was || !is) return next;
  const dLon = wrap(was.lon - is.lon);
  // near the limb or a pole the shift runs away: then plain zoom
  if (Math.abs(dLon) > 40 || Math.abs(was.lat - is.lat) > 40) return next;
  return { ...next, lat0: clampLat(v.lat0 + was.lat - is.lat), lon0: wrap(v.lon0 + dLon) };
}

/** a flight between two views at `t` (0..1): along the great circle, pulling back on the way when it is far */
export function flyView(a: GlobeView, b: GlobeView, t: number): GlobeView {
  if (t >= 1) return b;
  const s = t * t * (3 - 2 * t), p = unit(a.lat0, a.lon0), q = unit(b.lat0, b.lon0);
  const ang = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  let lat0 = a.lat0 + (b.lat0 - a.lat0) * s, lon0 = wrap(a.lon0 + wrap(b.lon0 - a.lon0) * s);
  if (ang > 0.01 && ang < 3.1) {
    const f = Math.sin((1 - s) * ang) / Math.sin(ang), g = Math.sin(s * ang) / Math.sin(ang);
    const x = f * p[0] + g * q[0], y = f * p[1] + g * q[1], z = f * p[2] + g * q[2];
    lat0 = clampLat(Math.atan2(z, Math.hypot(x, y)) / D); lon0 = Math.atan2(y, x) / D;
  }
  // far enough out at the middle to see both ends
  const la = Math.log(a.zoom), lb = Math.log(b.zoom), mid = Math.log(Math.max(HOME_ZOOM, 0.8 / Math.max(1e-6, ang)));
  const dip = Math.max(0, Math.min(la, lb) - mid) * 4 * s * (1 - s);
  return { lat0, lon0, zoom: Math.exp(la + (lb - la) * s - dip), head: wrap(a.head + wrap(b.head - a.head) * s), tilt: a.tilt + (b.tilt - a.tilt) * s };
}
