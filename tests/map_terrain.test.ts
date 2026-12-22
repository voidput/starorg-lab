// Map relief (src/map/terrain.ts): decoding, sampling, high points, the globe raster, and the baked files.
// Run: node --no-warnings tests/map_terrain.test.ts
import { readFileSync } from "node:fs";
import { ortho } from "../src/map/geo.ts";
import { altAt, compass, contourStep, decodeTerrain, fmtAlt, fmtTexel, highNear, parseTerrainIndex, peaks, renderGlobe, span, type TerrainMeta } from "../src/map/terrain.ts";
import { indexMap, mergePlaces, padsLabel } from "../src/map/data.ts";
import { DEFAULT_STATE, parseState, toSearch } from "../src/map/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;

/** a synthetic body: flat at 0 m with one cone, `top` metres high and `wide` degrees across, at (lat, lon) of the texture */
function body(w: number, h: number, at: { lat: number; lon: number }, top: number, wide: number, m: Partial<TerrainMeta> = {}) {
  const meta: TerrainMeta = { file: "x.png", w, h, scale: 4000, offset: 0.5, yaw: 0, min: 0, max: top, ...m };
  const rgba = new Uint8Array(w * h * 4);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const lat = (0.5 - (r + 0.5) / h) * 180, lon = ((c + 0.5) / w) * 360;
    const d = Math.hypot(lat - at.lat, ((lon - at.lon + 540) % 360) - 180);
    const a = Math.max(0, top * (1 - d / wide));
    const v = Math.round((a / meta.scale + meta.offset) * 65535), i = (r * w + c) * 4;
    rgba[i] = v >> 8; rgba[i + 1] = v & 255; rgba[i + 3] = 255;
  }
  return decodeTerrain(rgba, meta, 300_000);
}

// ---- decode + sample ----
const t = body(360, 180, { lat: 20.5, lon: 40.5 }, 1500, 12);
ok(near(t.lo, 0, 0.1) && near(t.hi, 1500, 1), `decode: two bytes -> metres through scale and offset (${t.lo.toFixed(2)}..${t.hi.toFixed(1)})`);
ok(near(altAt(t, 20.5, 40.5), 1500, 1), "altAt: the cone's top is where it was put (row 0 north, column 0 longitude 0)");
ok(near(altAt(t, -20.5, 40.5), 0, 0.1) && near(altAt(t, 20.5, -139.5), 0, 0.1), "altAt: not mirrored north-south or east-west");
ok(near(altAt(t, 20.5, 46.5), 750, 40), "altAt: halfway down the cone reads half its height (bilinear)");
ok(isFinite(altAt(t, 90, 0)) && isFinite(altAt(t, -90, 179.99)) && near(altAt(t, 20.5, 400.5), altAt(t, 20.5, 40.5), 1e-6), "altAt: poles and wrapped longitudes are fine");
ok(near(fmtAlt(0) === "0 m" ? 1 : 0, 1, 0) && fmtAlt(-310.4) === "−310 m" && fmtAlt(1240.2) === "1,240 m", "fmtAlt");
ok(fmtTexel(3620) === "3.6 km" && fmtTexel(767) === "770 m", "fmtTexel");

// ---- yaw: the texture is turned against the map's longitudes ----
const ty = body(360, 180, { lat: 20.5, lon: 40.5 }, 1500, 12, { yaw: -85 });
ok(near(altAt(ty, 20.5, 40.5 - 85), 1500, 1) && near(altAt(ty, 20.5, 40.5), 0, 0.1), "yaw: map longitude = texture longitude + yaw");
const pk = peaks(ty);
ok(pk.length === 1 && near(pk[0].lat, 20.5, 0.6) && near(pk[0].lon, -44.5, 0.6) && near(pk[0].alt, 1500, 1), `peaks: the one cone, in map longitudes (${JSON.stringify(pk[0])})`);

// ---- high points ----
ok(peaks(body(360, 180, { lat: 0, lon: 0 }, 0, 1)).length === 0, "peaks: flat ground has none");
const s = span(300_000, 0, 0, 0, 90);
ok(near(s.dist, (Math.PI / 2) * 300_000, 1) && near(s.brg, 90, 1e-6) && compass(s.brg) === "E" && compass(span(1, 0, 0, 10, 0).brg) === "N" && compass(span(1, 10, 10, 0, 0).brg) === "SW", "span: quarter turn east, compass points");
const hn = highNear(t, 20.5, 43.5, 25_000);
ok(!!hn && near(hn.alt, 1500, 1) && near(hn.dist, span(300_000, 20.5, 43.5, 20.5, 40.5).dist, 600) && compass(hn.brg) === "W", `highNear: the summit 3° west (${hn && Math.round(hn.dist)} m ${hn && compass(hn.brg)})`);
ok(highNear(t, 20.5, 43.5, 2_000)?.alt !== 1500, "highNear: the summit is out of a 2 km reach");
ok(highNear(t, 20.5, 40.5, 25_000) === undefined, "highNear: nothing higher than the summit itself");
ok(highNear(t, -60, 100, 25_000) === undefined, "highNear: flat ground has no higher neighbour");

// ---- contours ----
ok(contourStep(4096) === 500 && contourStep(585) === 50 && contourStep(11700) === 1000 && contourStep(4096, 40) === 100 && contourStep(0) === 1, "contourStep: 1-2-5 steps");

// ---- globe raster agrees with geo.ortho ----
const N = 200, buf = new Uint8ClampedArray(N * N * 4);
const view = { x0: 0, y0: 0, scale: 1, cx: N / 2, cy: N / 2, rad: 90, lat0: 10, lon0: 30, step: 0 };
renderGlobe(t, buf, N, N, view);
const px = (x: number, y: number) => { const i = (Math.floor(y) * N + Math.floor(x)) * 4; return [buf[i], buf[i + 1], buf[i + 2], buf[i + 3]]; };
ok(px(2, 2)[3] === 0 && px(N / 2, N / 2)[3] === 255, "renderGlobe: transparent off the disc, opaque on it");
const top = ortho(20.5, 40.5, view.lat0, view.lon0), flat = ortho(-10, 10, view.lat0, view.lon0);
const pTop = px(view.cx + top.x * view.rad, view.cy - top.y * view.rad), pFlat = px(view.cx + flat.x * view.rad, view.cy - flat.y * view.rad);
ok(pTop[0] + pTop[1] + pTop[2] > pFlat[0] + pFlat[1] + pFlat[2] + 150, `renderGlobe: the summit is drawn where ortho() puts it (${pTop.slice(0, 3)} vs ${pFlat.slice(0, 3)})`);
// half-resolution buffer over the right half of the view shows the same ground
const half = new Uint8ClampedArray((N / 4) * (N / 2) * 4);
renderGlobe(t, half, N / 4, N / 2, { ...view, x0: N / 2, scale: 0.5 });
const hx = Math.floor((view.cx + top.x * view.rad - N / 2) * 0.5), hy = Math.floor((view.cy - top.y * view.rad) * 0.5), hi = (hy * (N / 4) + hx) * 4;
ok(Math.abs(half[hi] - pTop[0]) < 40 && half[hi + 3] === 255, "renderGlobe: an offset, coarser buffer covers the same ground");
// contours darken some pixels and no others
const lined = new Uint8ClampedArray(N * N * 4);
renderGlobe(t, lined, N, N, { ...view, step: 250 });
let darker = 0, brighter = 0;
for (let i = 0; i < buf.length; i += 4) { if (lined[i] < buf[i] - 2) darker++; else if (lined[i] > buf[i] + 2) brighter++; }
ok(darker > 20 && darker < 4000 && brighter === 0, `renderGlobe: contour lines only darken (${darker} px)`);
// sea
const sea = body(360, 180, { lat: 0, lon: 0 }, 1000, 10, { sea: 1, offset: 0.5 });
sea.alt.fill(-500, 0, 360 * 60);
const sb = new Uint8ClampedArray(N * N * 4);
renderGlobe(sea, sb, N, N, { ...view, lat0: 60, lon0: 0, cx: N / 2, cy: N / 2 });
const si = ((N / 2) * N + N / 2) * 4;
ok(sb[si + 2] > sb[si] + 15, "renderGlobe: ground under 0 m on a body with a sea is blue");

// ---- index + the baked files ----
ok(Object.keys(parseTerrainIndex({ bodies: { A: { file: "../x.png", w: 4, h: 4, scale: 1, offset: 0 }, B: { file: "b.png", w: 4, h: 4, scale: 0, offset: 0 }, C: { file: "c.png", w: 4, h: 2, scale: 100, offset: 0.5 }, D: null } }).bodies).join() === "C", "parseTerrainIndex drops entries that are not whole (and file names with a path)");
ok(Object.keys(parseTerrainIndex(null).bodies).length === 0 && Object.keys(parseTerrainIndex({ bodies: 3 }).bodies).length === 0, "parseTerrainIndex survives junk");
const baked = parseTerrainIndex(JSON.parse(readFileSync(new URL("../public/terrain/index.json", import.meta.url), "utf8")));
const map = JSON.parse(readFileSync(new URL("../public/map.json", import.meta.url), "utf8")) as { locations: { id: string; k: string }[] };
const ids = new Set(map.locations.filter((l) => l.k === "planet" || l.k === "moon").map((l) => l.id));
const names = Object.keys(baked.bodies);
ok(names.length >= 20 && names.every((id) => ids.has(id)), `baked relief: ${names.length} bodies, each a planet / moon of map.json`);
ok(["Stanton1", "Stanton2b", "Stanton4", "Pyro1", "Nyx1"].every((id) => baked.bodies[id]), "baked relief covers Hurston, Daymar, microTech, Pyro I and Nyx I");
ok(names.every((id) => { const m = baked.bodies[id]; return m.max > m.min && m.w <= 1024 && readFileSync(new URL(`../public/terrain/${m.file}`, import.meta.url)).subarray(1, 4).toString() === "PNG"; }), "every indexed file is a PNG no wider than 1024");
ok(baked.bodies.Stanton4?.yaw === 180 && near(baked.bodies.Pyro1?.yaw ?? 0, -85.23, 0.01) && baked.bodies.Stanton1?.yaw === 0, "yaw: microTech 180°, Pyro -85.23°, Hurston 0° (from the system containers)");

ok(names.every((id) => { const m = baked.bodies[id]; return !m.hi || (m.w <= 512 && m.hi.w > m.w && m.hi.w <= 4096 && readFileSync(new URL(`../public/terrain/${m.hi.file}`, import.meta.url)).subarray(1, 4).toString() === "PNG"); }), "a body with a full-size map opens from a copy no wider than 512");
ok(!!baked.bodies.Nyx1?.hi && baked.bodies.Stanton1?.w === 512, "Nyx I and Hurston open from the small copy");

// ---- places read from the planet containers ----
{
  const places = JSON.parse(readFileSync(new URL("../public/terrain/places.json", import.meta.url), "utf8")) as { bodies: Record<string, { id: string; n: string; t: string; loc: number[]; pads?: number[] }[]> };
  const nyx = places.bodies.Nyx1 ?? [];
  ok(nyx.length > 1000 && new Set(nyx.map((p) => p.id)).size === nyx.length, `places: ${nyx.length} on Nyx I, ids unique`);
  ok(nyx.every((p) => { const r = Math.hypot(p.loc[0], p.loc[1], p.loc[2]); return r > 990_000 && r < 1_010_000; }), "places: every one within 10 km of Nyx I's surface radius");
  ok(nyx.filter((p) => p.pads).length > 100 && nyx.every((p) => !p.pads || p.pads.every((w) => w >= 20 && w <= 200)), "places: landing pads carry a width in metres");
  ok(nyx.some((p) => p.t === "Region" && p.n === "Eastern Expanse"), "places: the regions are in (Eastern Expanse)");
  const raw = JSON.parse(readFileSync(new URL("../public/map.json", import.meta.url), "utf8"));
  const before = raw.locations.length, added = mergePlaces(raw, places);
  const mix = indexMap(raw);
  ok(added === nyx.length && mix.D.locations.length === before + added && mergePlaces(raw, places) === 0, "mergePlaces: adds each place once");
  const one = mix.D.locations.find((l) => l.gen && l.pads)!;
  ok(one.tw === "Nyx1" && one.p === "Nyx1" && one.s === "Nyx" && mix.world.has(one.id) && /landing pad/.test(padsLabel(one.pads!)), "mergePlaces: a place turns with its body and has a system position");
  ok(mergePlaces(null, places) === 0 && mergePlaces(raw, { bodies: { Nope: [{ id: "x", n: "x", loc: [1, 2, 3] }] } }) === 0 && mergePlaces(raw, "x") === 0, "mergePlaces: bad input adds nothing");
}

// ---- view state ----
ok(toSearch(DEFAULT_STATE) === "channel=live&sys=Stanton" && DEFAULT_STATE.relief && !DEFAULT_STATE.peaks, "relief on and high points off by default, neither in the URL");
const q = toSearch({ ...DEFAULT_STATE, relief: false, peaks: true });
ok(q.includes("relief=0") && q.includes("peaks=1") && parseState(q).relief === false && parseState(q).peaks === true, `relief / peaks round-trip (${q})`);

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("map_terrain: all ok");
