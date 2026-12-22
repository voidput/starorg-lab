// Surface relief: the game's global elevation map of a planet / moon (public/terrain, scripts/build_terrain.py),
// decoded to metres, shaded, and drawn on the orthographic globe. Pure (no DOM): tests/map_terrain.test.ts.
//
// What it is and is not: one texel is 1.5 km (Nyx I) to 6 km (Hurston) of ground, shown beside the globe. The game adds finer
// detail on top from per-ecosystem tiles, so this shows mountain ranges, basins and plains, not single rocks or
// the slope of one landing spot. Checked in the baker against the altitude every surface place sits at.
//
// Longitudes here are the map's (the system's axes, like every place in map.json); `yaw` turns them into the
// texture's.

export interface TerrainMeta {
  file: string; w: number; h: number;
  /** metres the 16-bit range spans, and the share of it below altitude 0 */
  scale: number; offset: number;
  /** degrees the body is turned about its spin axis against the system's axes */
  yaw: number;
  min: number; max: number;
  /** the body has an ocean material: ground at or under 0 m is drawn as water */
  sea?: 1;
  /** the same map at full size, when `file` is a smaller copy shown first */
  hi?: { file: string; w: number; h: number };
}
export interface TerrainIndex { build?: string; bodies: Record<string, TerrainMeta> }

export interface Terrain {
  m: TerrainMeta; w: number; h: number;
  /** body radius, metres */
  radius: number;
  /** altitude per texel, metres, row 0 = north pole */
  alt: Float32Array;
  /** hill shading per texel, 0..255 (181 = flat ground) */
  shade: Uint8Array;
  /** altitude -> colour: 256 RGB triples over lo..hi, then 32 for water (shallow to deep) */
  lut: Uint8Array;
  lo: number; hi: number;
  /** ground width of one texel at the equator, metres */
  texel: number;
}

const D = Math.PI / 180;
const num = (v: unknown): v is number => typeof v === "number" && isFinite(v);

/** raw index.json -> index; entries that are not whole are dropped */
export function parseTerrainIndex(raw: unknown): TerrainIndex {
  const r = (raw && typeof raw === "object" ? raw : {}) as { build?: unknown; bodies?: unknown };
  const bodies: Record<string, TerrainMeta> = {};
  if (r.bodies && typeof r.bodies === "object") {
    for (const [id, v] of Object.entries(r.bodies as Record<string, Partial<TerrainMeta>>)) {
      if (!v || typeof v.file !== "string" || !/^[\w.-]+\.png$/.test(v.file)) continue;
      if (!num(v.w) || !num(v.h) || v.w < 2 || v.h < 2 || !num(v.scale) || v.scale <= 0 || !num(v.offset)) continue;
      bodies[id] = { file: v.file, w: v.w, h: v.h, scale: v.scale, offset: v.offset, yaw: num(v.yaw) ? v.yaw : 0, min: num(v.min) ? v.min : 0, max: num(v.max) ? v.max : 0, ...(v.sea ? { sea: 1 as const } : {}),
        ...(v.hi && typeof v.hi.file === "string" && /^[\w.-]+\.png$/.test(v.hi.file) && num(v.hi.w) && num(v.hi.h) && v.hi.w > v.w ? { hi: { file: v.hi.file, w: v.hi.w, h: v.hi.h } } : {}) };
    }
  }
  return { build: typeof r.build === "string" ? r.build : undefined, bodies };
}

// land: low ground dark and cool, high ground pale; muted so the place markers stay the brightest thing
const LAND: [number, [number, number, number]][] = [
  [0, [40, 58, 60]], [0.18, [58, 82, 68]], [0.38, [98, 106, 74]], [0.58, [140, 126, 90]], [0.78, [176, 160, 132]], [1, [232, 228, 220]],
];
const SEA: [number, number, number][] = [[36, 72, 104], [14, 30, 58]];

/** the land ramp as a CSS gradient, low to high (the legend on the globe) */
export const LAND_CSS = `linear-gradient(90deg, ${LAND.map(([t, c]) => `rgb(${c.join(" ")}) ${t * 100}%`).join(", ")})`;
export const SEA_CSS = `rgb(${SEA[0].join(" ")})`;

function landColor(t: number): [number, number, number] {
  for (let i = 1; i < LAND.length; i++) {
    if (t <= LAND[i][0]) {
      const [t0, a] = LAND[i - 1], [t1, b] = LAND[i], k = (t - t0) / (t1 - t0);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
  }
  return LAND[LAND.length - 1][1];
}

/**
 * RGBA bytes of the baked PNG (R = high byte, G = low byte of the 16-bit texel) -> altitudes + shading.
 * `radius` is the body's, metres (the slope of the ground needs real distances).
 */
export function decodeTerrain(rgba: ArrayLike<number>, m: TerrainMeta, radius: number): Terrain {
  const { w, h } = m, n = w * h;
  const alt = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = (((rgba[i * 4] << 8) | rgba[i * 4 + 1]) / 65535 - m.offset) * m.scale;
    alt[i] = a;
    if (a < lo) lo = a;
    if (a > hi) hi = a;
  }
  if (!(hi > lo)) hi = lo + 1;
  // gradients in metres per metre; rows shrink toward the poles (cos lat), floored so the pole rows stay finite
  const dy = (Math.PI * radius) / h, gx = new Float32Array(n), gy = new Float32Array(n);
  let sum = 0;
  for (let r = 0; r < h; r++) {
    const lat = (0.5 - (r + 0.5) / h) * Math.PI, dx = ((2 * Math.PI * radius) / w) * Math.max(0.08, Math.cos(lat));
    const up = Math.max(0, r - 1) * w, dn = Math.min(h - 1, r + 1) * w, row = r * w;
    for (let c = 0; c < w; c++) {
      const e = alt[row + ((c + 1) % w)], wv = alt[row + ((c + w - 1) % w)];
      const x = (e - wv) / (2 * dx), y = (alt[up + c] - alt[dn + c]) / (2 * dy);
      gx[row + c] = x; gy[row + c] = y;
      sum += x * x + y * y;
    }
  }
  // exaggerate so a typical slope reads the same on a 400 m moon and a 12 km planet
  const zf = 0.55 / Math.max(1e-9, Math.sqrt(sum / n));
  const shade = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x = -gx[i] * zf, y = -gy[i] * zf;
    // light from the north-west, 45° up
    const s = (-0.5 * x + 0.5 * y + Math.SQRT1_2) / Math.sqrt(x * x + y * y + 1);
    shade[i] = Math.max(0, Math.min(255, Math.round(s * 256)));
  }
  const land0 = m.sea ? Math.max(0, lo) : lo, span = Math.max(1, hi - land0);
  const lut = new Uint8Array((256 + 32) * 3);
  for (let i = 0; i < 256; i++) {
    const a = lo + ((hi - lo) * i) / 255, c = landColor(Math.max(0, Math.min(1, (a - land0) / span)));
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
  for (let i = 0; i < 32; i++) for (let k = 0; k < 3; k++) lut[(256 + i) * 3 + k] = SEA[0][k] + ((SEA[1][k] - SEA[0][k]) * i) / 31;
  return { m, w, h, radius, alt, shade, lut, lo, hi, texel: (2 * Math.PI * radius) / w };
}

/** altitude in metres at a map lat / lon (degrees), bilinear between texels */
export function altAt(t: Terrain, lat: number, lon: number): number {
  const { w, h, alt } = t;
  let u = (((lon - t.m.yaw) / 360) % 1) * w - 0.5;
  if (u < 0) u += w;
  const v = Math.max(0, Math.min(h - 1, (0.5 - lat / 180) * h - 0.5));
  const c0 = Math.floor(u) % w, c1 = (c0 + 1) % w, r0 = Math.floor(v), r1 = Math.min(h - 1, r0 + 1), fu = u - Math.floor(u), fv = v - r0;
  const a = alt[r0 * w + c0] + (alt[r0 * w + c1] - alt[r0 * w + c0]) * fu, b = alt[r1 * w + c0] + (alt[r1 * w + c1] - alt[r1 * w + c0]) * fu;
  return a + (b - a) * fv;
}

/** great-circle distance (metres) and initial bearing (degrees from north, clockwise) between two lat / lon */
export function span(radius: number, lat1: number, lon1: number, lat2: number, lon2: number): { dist: number; brg: number } {
  const p1 = lat1 * D, p2 = lat2 * D, dl = (lon2 - lon1) * D;
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const brg = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / D;
  return { dist: 2 * radius * Math.asin(Math.min(1, Math.sqrt(a))), brg: (brg + 360) % 360 };
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const compass = (brg: number) => COMPASS[Math.round((((brg % 360) + 360) % 360) / 45) % 8];

export interface Peak { lat: number; lon: number; alt: number; /** metres it stands over the lowest ground around it */ rise: number }

/**
 * High points: texels higher than everything within `k` texels, that stand at least `minRise` of the body's
 * relief above the lowest ground in that window. Highest rise first, at most `cap`. Lat / lon are the map's.
 */
export function peaks(t: Terrain, k = 4, minRise = 0.06, cap = 400): Peak[] {
  const { w, h, alt } = t, need = (t.hi - t.lo) * minRise, out: Peak[] = [];
  const skip = Math.max(k, Math.round(h * 0.03)); // the pole rows are a few metres of ground stretched wide
  for (let r = skip; r < h - skip; r++) {
    for (let c = 0; c < w; c++) {
      const a = alt[r * w + c];
      let low = a, top = true;
      for (let dr = -k; dr <= k && top; dr++) {
        const row = (r + dr) * w;
        for (let dc = -k; dc <= k; dc++) {
          if (!dr && !dc) continue;
          const b = alt[row + ((c + dc + w) % w)];
          // a plateau counts once: ties go to the texel met first
          if (b > a || (b === a && (dr < 0 || (dr === 0 && dc < 0)))) { top = false; break; }
          if (b < low) low = b;
        }
      }
      if (top && a - low >= need) out.push({ lat: (0.5 - (r + 0.5) / h) * 180, lon: wrap(((c + 0.5) / w) * 360 + t.m.yaw), alt: a, rise: a - low });
    }
  }
  return out.sort((a, b) => b.rise - a.rise).slice(0, cap);
}

const wrap = (lon: number) => { const v = ((((lon + 180) % 360) + 360) % 360) - 180; return v === -180 ? 180 : v; };

export interface HighGround { lat: number; lon: number; alt: number; dist: number; brg: number }

/** the highest texel within `reach` metres of a map lat / lon (undefined when the window holds nothing higher) */
export function highNear(t: Terrain, lat: number, lon: number, reach: number): HighGround | undefined {
  const { w, h, alt } = t, here = altAt(t, lat, lon);
  const rows = Math.ceil((reach / (Math.PI * t.radius)) * h) + 1;
  const r0 = Math.max(0, Math.min(h - 1, Math.round((0.5 - lat / 180) * h - 0.5)));
  const c0 = Math.round((((((lon - t.m.yaw) / 360) % 1) + 1) % 1) * w - 0.5);
  let best: HighGround | undefined;
  for (let r = Math.max(0, r0 - rows); r <= Math.min(h - 1, r0 + rows); r++) {
    const la = (0.5 - (r + 0.5) / h) * 180;
    const cols = Math.min(w >> 1, Math.ceil((reach / (2 * Math.PI * t.radius * Math.max(0.02, Math.cos(la * D)))) * w) + 1);
    for (let dc = -cols; dc <= cols; dc++) {
      const c = (((c0 + dc) % w) + w) % w, a = alt[r * w + c];
      if (a <= here || (best && a <= best.alt)) continue;
      const lo = wrap(((c + 0.5) / w) * 360 + t.m.yaw), s = span(t.radius, lat, lon, la, lo);
      if (s.dist <= reach) best = { lat: la, lon: lo, alt: a, ...s };
    }
  }
  return best;
}

/** contour interval, metres: about `lines` of them over the body's relief, on a 1-2-5 step */
export function contourStep(range: number, lines = 10): number {
  const raw = Math.max(1, range / lines), p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

/** "1,240 m" / "−310 m" */
export const fmtAlt = (m: number) => `${Math.round(m) < 0 ? "−" : ""}${Math.abs(Math.round(m)).toLocaleString("en-US")} m`;

/** ground distance of one texel, for the note beside the globe: "3.6 km" / "770 m" */
export const fmtTexel = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);

export interface GlobeView {
  /** where the buffer's top-left pixel sits on screen and how many buffer pixels one screen pixel is */
  x0: number; y0: number; scale: number;
  /** globe centre and radius on screen */
  cx: number; cy: number; rad: number;
  lat0: number; lon0: number;
  /** contour interval in metres (0 = none) */
  step: number;
}

/** a part of the buffer: rows `from` up to `to`; `band` (pw long, filled with -2147483648 before row 0) carries the contour state from one part to the next */
export interface GlobeRows { from: number; to: number; band: Int32Array }

/**
 * Paint the globe into an RGBA buffer of pw × ph pixels: each pixel inside the disc is unprojected to a lat / lon
 * (the inverse of geo.ortho), coloured by altitude, hill-shaded, dimmed toward the limb, with contour lines where
 * the altitude crosses a multiple of `step`. Pixels off the disc are left transparent.
 */
export function renderGlobe(t: Terrain, out: Uint8ClampedArray, pw: number, ph: number, v: GlobeView, rows?: GlobeRows): void {
  const { w, h, alt, shade, lut, lo, hi } = t, sea = !!t.m.sea;
  const s0 = Math.sin(v.lat0 * D), c0 = Math.cos(v.lat0 * D), lonBase = (v.lon0 - t.m.yaw) * D;
  const kLut = 255 / (hi - lo), kSea = 31 / Math.max(1, -lo), TAU = Math.PI * 2, inv = 1 / (v.scale * v.rad);
  const bandUp = rows?.band ?? new Int32Array(pw).fill(-2147483648);
  for (let py = rows?.from ?? 0, end = Math.min(ph, rows?.to ?? ph); py < end; py++) {
    const Y = -((py + 0.5) / v.scale + v.y0 - v.cy) / v.rad;
    let bandLeft = -2147483648, o = py * pw * 4;
    for (let px = 0; px < pw; px++, o += 4) {
      const X = (px + 0.5) * inv + (v.x0 - v.cx) / v.rad, d = X * X + Y * Y;
      if (d >= 1) { out[o + 3] = 0; bandUp[px] = bandLeft = -2147483648; continue; }
      const Z = Math.sqrt(1 - d);
      const lat = Math.asin(Y * c0 + Z * s0), lon = lonBase + Math.atan2(X, Z * c0 - Y * s0);
      let u = (lon / TAU) % 1;
      if (u < 0) u += 1;
      u = u * w - 0.5;
      if (u < 0) u += w;
      let vv = (0.5 - lat / Math.PI) * h - 0.5;
      if (vv < 0) vv = 0; else if (vv > h - 1) vv = h - 1;
      const cA = u | 0, cB = cA + 1 === w ? 0 : cA + 1, rA = vv | 0, rB = rA + 1 < h ? rA + 1 : rA, fu = u - cA, fv = vv - rA;
      const i00 = rA * w + (cA === w ? 0 : cA), i01 = rA * w + cB, i10 = rB * w + (cA === w ? 0 : cA), i11 = rB * w + cB;
      const a0 = alt[i00] + (alt[i01] - alt[i00]) * fu, a1 = alt[i10] + (alt[i11] - alt[i10]) * fu, a = a0 + (a1 - a0) * fv;
      const h0 = shade[i00] + (shade[i01] - shade[i00]) * fu, h1 = shade[i10] + (shade[i11] - shade[i10]) * fu;
      let li: number, k: number;
      if (sea && a <= 0) { li = (256 + Math.min(31, (-a * kSea) | 0)) * 3; k = 0.9; }
      else { li = ((((a - lo) * kLut) | 0) & 255) * 3; k = 0.42 + ((h0 + (h1 - h0) * fv) / 181) * 0.6; }
      k *= 0.5 + 0.5 * Z;
      if (v.step > 0) {
        const band = Math.floor(a / v.step);
        // a line where this pixel's band differs from the one left of it or above it; not at the limb, where
        // one pixel spans kilometres and every pixel would differ
        if (Z > 0.2 && ((bandLeft !== -2147483648 && band !== bandLeft) || (bandUp[px] !== -2147483648 && band !== bandUp[px]))) k *= 0.66;
        bandLeft = band; bandUp[px] = band;
      }
      out[o] = lut[li] * k; out[o + 1] = lut[li + 1] * k; out[o + 2] = lut[li + 2] * k; out[o + 3] = 255;
    }
  }
}
