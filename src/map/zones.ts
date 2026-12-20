// Ground zones of a body: which geology lies where, and the terrain height (public/map-zones.json + one PNG a body,
// baked by scripts/build_map_zones.py from the planet's global textures). Pure except loadGrid (tests/map_zones.test.ts).
import type { Provider } from "./data.ts";
import { groundLabel } from "./mining.ts";

export interface ZoneBody {
  img: string; w: number; h: number;
  /** geology sets of the body, by the id the map holds */
  geo: { k: string; share: number }[];
  /** share of the body that is wetland (saturated ground, stagnant water); absent: the map holds none */
  wet?: number;
  /** altitude over the mean radius = height / 255 * span + low (m); a fit, good to about 100 m */
  alt?: { low: number; span: number };
}
export interface ZonesMeta { build: string; channel: string; bodies: Map<string, ZoneBody> }

/** the file as fetched -> what can be used of it (undefined: nothing) */
export function parseZones(raw: unknown): ZonesMeta | undefined {
  const d = raw as { build?: unknown; channel?: unknown; bodies?: Record<string, Partial<ZoneBody>> } | null;
  if (!d || typeof d !== "object" || !d.bodies || typeof d.bodies !== "object") return undefined;
  const bodies = new Map<string, ZoneBody>();
  for (const [id, b] of Object.entries(d.bodies)) {
    if (!b || typeof b.img !== "string" || !/^[\w./-]+\.png$/.test(b.img) || b.img.includes("..")) continue;
    if (!Number.isInteger(b.w) || !Number.isInteger(b.h) || b.w! < 2 || b.h! < 2 || b.w! > 8192 || b.h! > 4096) continue;
    const geo = Array.isArray(b.geo) ? b.geo.filter((g) => g && typeof g.k === "string").map((g) => ({ k: g.k, share: Number(g.share) || 0 })) : [];
    if (!geo.length) continue;
    const alt = b.alt && isFinite(b.alt.low) && isFinite(b.alt.span) && b.alt.span > 0 ? { low: b.alt.low, span: b.alt.span } : undefined;
    bodies.set(id, { img: b.img, w: b.w!, h: b.h!, geo, alt, wet: typeof b.wet === "number" && b.wet > 0 ? b.wet : undefined });
  }
  return bodies.size ? { build: String(d.build ?? ""), channel: String(d.channel ?? ""), bodies } : undefined;
}

/** wetness value from which the ground counts as wetland */
export const WET_MIN = 240;

/** the decoded map of one body */
export interface ZoneGrid {
  body: ZoneBody;
  /** geology id + 1 per pixel (0 = none), row 0 = north pole, column 0 = longitude 0, columns run east */
  geo: Uint8Array;
  /** height 0..255 per pixel */
  elev: Uint8Array;
  /** 1 on wetland */
  wet: Uint8Array;
  /** raw wetness value of the ground texture, 0..255 (0 on a quarter of Nyx I: meaning unknown) */
  moist: Uint8Array;
}

/** RGBA pixels of the baked PNG (R = geology id + 1, G = height) -> grid */
export function gridFrom(body: ZoneBody, rgba: Uint8ClampedArray | Uint8Array): ZoneGrid | undefined {
  const n = body.w * body.h;
  if (rgba.length < n * 4) return undefined;
  const geo = new Uint8Array(n), elev = new Uint8Array(n), wet = new Uint8Array(n), moist = new Uint8Array(n);
  for (let i = 0; i < n; i++) { geo[i] = rgba[i * 4] <= body.geo.length ? rgba[i * 4] : 0; elev[i] = rgba[i * 4 + 1]; moist[i] = rgba[i * 4 + 2]; wet[i] = moist[i] >= WET_MIN ? 1 : 0; }
  return { body, geo, elev, wet, moist };
}

/** pixel index of a latitude / longitude (degrees, body frame: z = spin axis, longitude from +x towards +y) */
export function zonePixel(w: number, h: number, lat: number, lon: number): number {
  const col = Math.min(w - 1, Math.floor(((((lon % 360) + 360) % 360) / 360) * w));
  const row = Math.min(h - 1, Math.max(0, Math.floor((0.5 - lat / 180) * h)));
  return row * w + col;
}

/** what lies at a point: geology id (-1 none) and altitude over the mean radius in metres (undefined without a fit) */
export function zoneAt(g: ZoneGrid, lat: number, lon: number): { geo: number; wet: boolean; moist: number; alt?: number } {
  const i = zonePixel(g.body.w, g.body.h, lat, lon);
  return { geo: g.geo[i] - 1, wet: !!g.wet[i], moist: g.moist[i], alt: g.body.alt ? (g.elev[i] / 255) * g.body.alt.span + g.body.alt.low : undefined };
}

/** "limestone_02" -> "Limestone 02" */
export const geoName = (k: string) => { const s = groundLabel(k); return s.charAt(0).toUpperCase() + s.slice(1); };

/** CSS colour variables of the geology ids, in order */
export const GEO_COLORS = ["--color-chart-2", "--color-chart-7", "--color-chart-3", "--color-chart-5"];

/** ore key -> the geology ids it spawns on, from the mining rows of the body's providers (row `g` = ground tag) */
export function oreGeology(body: ZoneBody, providers: Provider[]): Map<string, Set<number>> {
  const id = new Map(body.geo.map((g, i) => [g.k.toLowerCase(), i]));
  const out = new Map<string, Set<number>>();
  for (const p of providers) for (const r of p.rows ?? []) {
    const gi = r.g ? id.get(r.g.toLowerCase()) : undefined;
    if (gi === undefined) continue;
    for (const o of r.ores ?? []) { if (!out.has(o[0])) out.set(o[0], new Set()); out.get(o[0])!.add(gi); }
  }
  return out;
}

/** a ground tag that means standing water ("Stagnant Water", "Water_Stagnant") */
export const isWetTag = (g: string | undefined) => !!g && /stagnant/i.test(g);
export const WET_COLOR = "--color-chart-4";

/** what grows or spawns on stagnant water at these providers: ore keys and plant names */
export function wetHarvest(providers: Provider[]): { ores: Set<string>; plants: string[] } {
  const ores = new Set<string>(), plants = new Set<string>();
  for (const p of providers) {
    for (const r of p.rows ?? []) if (isWetTag(r.g)) for (const o of r.ores ?? []) ores.add(o[0]);
    for (const h of p.harv ?? []) if (isWetTag(h.g)) plants.add(h.n);
  }
  return { ores, plants: [...plants].sort((a, b) => a.localeCompare(b)) };
}

/** ores that spawn on a ground the map does not hold (soil, vegetation): name -> ground tags */
export function oreOffMap(body: ZoneBody, providers: Provider[]): Map<string, Set<string>> {
  const have = new Set(body.geo.map((g) => g.k.toLowerCase()));
  const out = new Map<string, Set<string>>();
  for (const p of providers) for (const r of p.rows ?? []) {
    if (!r.g || have.has(r.g.toLowerCase()) || (body.wet && isWetTag(r.g))) continue;
    for (const o of r.ores ?? []) { if (!out.has(o[0])) out.set(o[0], new Set()); out.get(o[0])!.add(r.g); }
  }
  return out;
}

/** fetch and decode a body's PNG (browser only) */
export async function loadGrid(base: string, body: ZoneBody, signal: AbortSignal): Promise<ZoneGrid> {
  const res = await fetch(base + body.img, { signal });
  if (!res.ok) throw new Error(`${body.img}: HTTP ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  if (bmp.width !== body.w || bmp.height !== body.h) throw new Error(`${body.img}: ${bmp.width} x ${bmp.height}, expected ${body.w} x ${body.h}`);
  const c = document.createElement("canvas");
  c.width = body.w; c.height = body.h;
  const ctx = c.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
  if (!ctx) throw new Error("no 2d canvas");
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const g = gridFrom(body, ctx.getImageData(0, 0, body.w, body.h).data);
  if (!g) throw new Error(`${body.img}: short pixel data`);
  return g;
}
