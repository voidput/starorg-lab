// Ground zones (public/map-zones.json + map-zones/<body>.png from scripts/build_map_zones.py).
// Run: node --no-warnings tests/map_zones.test.ts
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { indexMap } from "../src/map/data.ts";
import { latLon } from "../src/map/geo.ts";
import { sitesOn, withSites } from "../src/map/sites.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch } from "../src/map/state.ts";
import { geoName, gridFrom, oreGeology, oreOffMap, parseZones, wetHarvest, zoneAt, zonePixel } from "../src/map/zones.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const file = (f: string) => readFileSync(new URL(`../public/${f}`, import.meta.url));

/** 8-bit RGB, non-interlaced PNG -> RGBA */
function png(buf: Buffer): { w: number; h: number; rgba: Uint8Array } {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (buf[24] !== 8 || buf[25] !== 2 || buf[28] !== 0) throw new Error("expected 8-bit RGB, not interlaced");
  const parts: Buffer[] = [];
  for (let o = 8; o < buf.length;) { const n = buf.readUInt32BE(o), t = buf.toString("latin1", o + 4, o + 8); if (t === "IDAT") parts.push(buf.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const d = inflateSync(Buffer.concat(parts)), line = w * 3, out = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(line);
  for (let y = 0; y < h; y++) {
    const f = d[y * (line + 1)], cur = new Uint8Array(d.subarray(y * (line + 1) + 1, (y + 1) * (line + 1)));
    for (let i = 0; i < line; i++) {
      const a = i >= 3 ? cur[i - 3] : 0, b = prev[i], c = i >= 3 ? prev[i - 3] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      cur[i] = (cur[i] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255;
    }
    for (let x = 0; x < w; x++) { out[(y * w + x) * 4] = cur[x * 3]; out[(y * w + x) * 4 + 1] = cur[x * 3 + 1]; out[(y * w + x) * 4 + 2] = cur[x * 3 + 2]; out[(y * w + x) * 4 + 3] = 255; }
    prev = cur;
  }
  return { w, h, rgba: out };
}

ok(zonePixel(360, 180, 89.9, 0) === 0 && zonePixel(360, 180, -89.9, 359.5) === 179 * 360 + 359, "pixel: row 0 is the north pole, column 0 is longitude 0");
ok(zonePixel(360, 180, 0, -90) === 90 * 360 + 270 && zonePixel(360, 180, 0, 450) === 90 * 360 + 90, "pixel: longitude wraps, columns run east");
ok(zonePixel(360, 180, 90, 0) === 0 && zonePixel(360, 180, -90, 0) === 179 * 360, "pixel: the poles stay inside the map");
ok(parseZones(null) === undefined && parseZones({ bodies: { X: { img: "../x.png", w: 4, h: 2, geo: [{ k: "a" }] } } }) === undefined && parseZones({ bodies: { X: { img: "a.png", w: 4, h: 2, geo: [] } } }) === undefined, "bad files are refused");
ok(geoName("limestone_02") === "Limestone 02", "geology names are readable");

const meta = parseZones(JSON.parse(file("map-zones.json").toString("utf8")))!;
ok(!!meta && /^\d+\.\d+/.test(meta.build), `map-zones.json carries its build (${meta?.channel} ${meta?.build})`);
const zb = meta.bodies.get("Nyx1")!;
ok(!!zb && zb.geo.length === 4 && Math.abs(zb.geo.reduce((a, g) => a + g.share, 0) - 1) < 0.01, `Nyx I: ${zb?.geo.map((g) => g.k).join(", ")}; shares sum to 1`);
const img = png(file(zb.img));
ok(img.w === zb.w && img.h === zb.h, `the image is ${zb.w} x ${zb.h}`);
const grid = gridFrom(zb, img.rgba)!;
const count = [0, 0, 0, 0, 0];
for (const v of grid.geo) count[v]++;
ok(count[0] === 0 && zb.geo.every((g, i) => Math.abs(count[i + 1] / grid.geo.length - g.share) < 0.01), "every pixel has a geology; the image matches the listed shares");

// the projection: the height under each surface site follows the site's own altitude
const ix = withSites(indexMap(JSON.parse(file("map.json").toString("utf8"))), JSON.parse(file("map-sites.json").toString("utf8")));
const R = ix.byId.get("Nyx1")!.body?.radius ?? 1e6;
const pts = sitesOn(ix, "Nyx1").filter((l) => l.site!.c !== "terraformer" && l.site!.c !== "graveyard").map((l) => { const ll = latLon(l.loc!, R); return [ll.alt, zoneAt(grid, ll.lat, ll.lon).alt!] as const; });
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
const r = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / Math.sqrt(pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0) * pts.reduce((a, p) => a + (p[1] - my) ** 2, 0));
const err = Math.sqrt(mean(pts.map((p) => (p[0] - p[1]) ** 2)));
ok(pts.length > 1500 && r > 0.99, `map height under ${pts.length} sites follows their altitude (r = ${r.toFixed(4)})`);
ok(err < 250, `and gives it to ${Math.round(err)} m rms`);

const prov = ix.minesAt.get("Nyx1") ?? [];
const og = oreGeology(zb, prov), off = oreOffMap(zb, prov);
const gi = (k: string) => zb.geo.findIndex((g) => g.k === k);
ok(!!og.get("gold")?.has(gi("granite_01")) && !!og.get("gold")?.has(gi("granite_02")) && !og.get("gold")?.has(gi("limestone_02")), "gold: on both granites, not on limestone");
ok(!!og.get("aslarite")?.has(gi("limestone_02")), "aslarite: on limestone 02");
ok(off.size > 0 && [...off.values()].every((s) => [...s].every((g) => gi(g) < 0)), `${off.size} ores follow soil or plant cover (no map)`);

// wetland: a small share of the body, where the swamp region's sites are and hardly anyone else's
const wetN = grid.wet.reduce((n, v) => n + v, 0) / grid.wet.length;
ok(!!zb.wet && Math.abs(wetN - zb.wet) < 0.002 && wetN > 0.005 && wetN < 0.1, `wetland is ${(wetN * 100).toFixed(1)} % of Nyx I`);
const sb = ix.sites!.bodies.get("Nyx1")!;
const wetBy = new Map<string, [number, number]>();
for (const l of sitesOn(ix, "Nyx1")) {
  const cl = l.site!.cl === undefined ? undefined : sb.clusters[l.site!.cl], rg = cl?.r === undefined ? undefined : sb.regions[cl.r];
  if (!rg || l.site!.c === "terraformer" || l.site!.c === "graveyard") continue;
  const ll = latLon(l.loc!, R), cur = wetBy.get(rg.b) ?? [0, 0];
  cur[0] += zoneAt(grid, ll.lat, ll.lon).wet ? 1 : 0; cur[1]++;
  wetBy.set(rg.b, cur);
}
const share = (b: string) => { const c = wetBy.get(b); return c ? c[0] / c[1] : 0; };
ok(share("swamp") > 0.3 && [...wetBy.keys()].filter((b) => b !== "swamp").every((b) => share(b) < 0.05), `swamp region: ${(share("swamp") * 100).toFixed(0)} % of its sites on wetland, every other region under 5 %`);
const wh = wetHarvest(prov);
ok(wh.ores.has("sadaryx") && wh.plants.includes("Pouchweed"), "sadaryx and pouchweed are tied to stagnant water");
ok(!off.has("sadaryx"), "so sadaryx is no longer listed as unmapped");

ok(toSearch(DEFAULT_STATE).indexOf("zn=") < 0, "state: default ground layers are not in the link");
ok(parseState(toSearch({ ...DEFAULT_STATE, zn: ["relief", "geo"] })).zn?.join() === "relief,geo", "state: geology zones round-trip");
ok(parseState(toSearch({ ...DEFAULT_STATE, zn: [] })).zn?.length === 0, "state: no ground layer round-trips");
ok(mergeState({ zn: ["geo", "x" as never] }, {}).zn.join() === "geo", "state: unknown ground layers are dropped");

console.log(fails ? `map zones: ${fails} FAIL` : "map zones: all ok");
process.exit(fails ? 1 : 0);
