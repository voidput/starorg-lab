// Map page pure helpers: camera projection / fit, surface lat-long + globe, label declutter, ore ranking,
// URL state. Run: node --no-warnings tests/map_geo.test.ts
import type { Mining, Vec3 } from "../src/map/data.ts";
import { bearing, declutter, fit, fmtBearing, groundDist, fmtDist, fmtLatLon, latLon, markers, ortho, orthoInverse, project, unprojectDelta, wrapLon, zoomAt, type Camera } from "../src/map/geo.ts";
import { fmtShare, minesBy, rankOre } from "../src/map/mining.ts";
import { globeStart, type Site } from "../src/map/scene.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch } from "../src/map/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

// ---- camera ----
const cam: Camera = { c: [1e9, 2e9, 0], ppm: 1e-7, yaw: 0, pitch: 0 };
let [x, y] = project(cam, 800, 600, [1e9, 2e9, 0]);
ok(x === 400 && y === 300, "centre projects to the view centre");
[x, y] = project(cam, 800, 600, [1e9 + 1e9, 2e9 + 1e9, 0]);
ok(near(x, 500) && near(y, 200), "top-down: +x right, +y up (screen y down)");
const tilted: Camera = { c: [0, 0, 0], ppm: 1e-6, yaw: 0.4, pitch: 0.9 };
for (const [dx, dy] of [[10, 0], [0, 10], [-25, 13]]) {
  const w = unprojectDelta(tilted, dx, dy);
  const [px, py] = project(tilted, 0, 0, w);
  ok(near(px, dx, 1e-9) && near(py, dy, 1e-9), `unprojectDelta inverts project in the view plane (${dx}, ${dy})`);
}
const z = zoomAt(cam, 2, 100, -50);
const before = project(cam, 800, 600, [cam.c[0] + 100 / cam.ppm, cam.c[1] + 50 / cam.ppm, 0]);
const after = project(z, 800, 600, [cam.c[0] + 100 / cam.ppm, cam.c[1] + 50 / cam.ppm, 0]);
ok(near(before[0], after[0]) && near(before[1], after[1]) && near(z.ppm, 2e-7), "zoomAt keeps the point under the cursor");
const pts: { p: Vec3 }[] = [{ p: [-5e10, 0, 0] }, { p: [5e10, 1e10, 0] }, { p: [0, -2e10, 0] }];
const f = fit(pts, 1000, 500, { yaw: 0, pitch: 0 }, 20);
const sp = pts.map(({ p }) => project(f, 1000, 500, p));
ok(sp.every(([a, b]) => a >= 19.9 && a <= 980.1 && b >= 19.9 && b <= 480.1), "fit keeps every point inside the padded view");
ok(sp.some(([a]) => near(a, 20, 1e-3) || near(a, 980, 1e-3)) || sp.some(([, b]) => near(b, 20, 1e-3) || near(b, 480, 1e-3)), "fit is tight on one axis");
ok(fit([], 100, 100, { yaw: 0, pitch: 0 }).ppm > 0, "fit of nothing is a sane camera");

// ---- surface ----
const ll = latLon([0, 1e6, 1e6], 1e6);
ok(near(ll.lat, 45) && near(ll.lon, 90) && near(ll.alt, Math.SQRT2 * 1e6 - 1e6), "latLon: z is the spin axis, lon from +x toward +y");
ok(latLon([0, 0, 0], 5).alt === -5, "latLon of the centre does not NaN");
const o = ortho(10, 20, 10, 20);
ok(near(o.x, 0) && near(o.y, 0) && o.front, "ortho: the view centre is the disc centre");
ok(!ortho(0, 180, 0, 0).front && ortho(0, 89, 0, 0).front, "ortho: far side is behind, limb is in front");
for (const [la, lo] of [[30, 40], [-60, -120], [5, 175]]) {
  const q = ortho(la, lo, 20, 30);
  const back = q.front ? orthoInverse(q.x, q.y, 20, 30) : undefined;
  if (q.front) ok(!!back && near(back.lat, la, 1e-9) && near(wrapLon(back.lon - lo), 0, 1e-9), `orthoInverse(ortho(${la}, ${lo}))`);
}
ok(orthoInverse(1.2, 0, 0, 0) === undefined, "orthoInverse off the disc is undefined");
ok(wrapLon(190) === -170 && wrapLon(-180) === 180 && wrapLon(540) === 180, "wrapLon into (-180, 180]");
ok(fmtLatLon(12.34, -45.66) === "12.3° N 45.7° W", "fmtLatLon");
const site = (id: string, k: "lz" | "outpost", lat: number, lon: number, orbit = false): Site => ({ l: { id, n: id, k, s: "Stanton", r: 1 }, ll: { lat, lon, alt: 0 }, orbit });
ok(globeStart([site("a", "outpost", 0, 10), site("lz", "lz", 30, -100)], "").lon === -100, "globe opens over the landing zone");
ok(globeStart([site("a", "outpost", 0, 10), site("lz", "lz", 30, -100)], "a").lon === 10, "globe opens over the selected site");
ok(near(globeStart([site("a", "outpost", 0, 170), site("b", "outpost", 0, -170)], "").lon, 180, 1e-9) || near(globeStart([site("a", "outpost", 0, 170), site("b", "outpost", 0, -170)], "").lon, -180, 1e-9), "globe mean longitude wraps the antimeridian");

// ---- labels ----
const kept = declutter([
  { id: "low", x: 10, y: 10, w: 50, h: 14, prio: 5 },
  { id: "high", x: 20, y: 12, w: 50, h: 14, prio: 1 },
  { id: "far", x: 200, y: 10, w: 50, h: 14, prio: 9 },
  { id: "out", x: 290, y: 10, w: 50, h: 14, prio: 0 },
  { id: "flip", x: 205, y: 12, w: 30, h: 14, prio: 10, alt: [150] },
], 300, 100);
ok(kept.has("high") && !kept.has("low") && kept.has("far") && !kept.has("out"), "declutter: priority wins overlaps, off-view labels dropped");
ok(kept.get("flip") === 150, "declutter: a collided label takes its alternative position");

// ---- markers ----
const om = markers([0, 0, 0], 1000, false);
ok(om.length === 6 && near(om[0].p[2], Math.SQRT2 * 1000 + 10000) && om[0].name === "OM-1", "orbital markers: 6, OM-1 over the north pole");
ok(fmtDist(12_905_757_636) === "12.9 Gm" && fmtDist(50_000_000) === "50,000 km" && fmtDist(1200) === "1.2 km" && fmtDist(850) === "850 m", "fmtDist");

// ---- mining ----
const M: Mining = {
  ores: { qt: { n: "Quantainium", full: "Quantainium (Raw)" }, ag: { n: "Agricium", full: "Agricium (Ore)" } },
  spots: {},
  providers: [
    { key: "A", place: "Alpha", s: "Stanton", at: "a", rows: [
      { kind: "ship", dep: "Q rock", tier: "Rare", share: 0.5, ores: [["qt", 5, 10], ["ag", 1, 2]] },
      { kind: "ship", dep: "Q rock 2", tier: "Legendary", share: 0.25, ores: [["qt", 2, 30]] },
      { kind: "hand", dep: "Gem", share: 10, ores: [["ag", 50, 100]] },
    ] },
    { key: "B", place: "Beta", s: "Pyro", rows: [{ kind: "ship", dep: "Q", tier: "Epic", share: 1, ores: [["qt", 4, 8]] }] },
  ],
};
const r = rankOre(M, "qt");
ok(r.length === 2 && r[0].key === "B" && r[1].key === "A", "rankOre: ship rows by share, high first");
ok(near(r[1].share, 0.75) && r[1].min === 2 && r[1].max === 30 && r[1].tier === "Legendary", "rankOre: shares summed, widest range, rarest tier per place");
ok(rankOre(M, "ag").map((h) => h.kind).join() === "ship,hand", "rankOre: kinds in ship, ROC, hand order");
ok(rankOre(M, "nope").length === 0, "rankOre: unknown ore is empty");
const by = minesBy(M.providers.slice(0, 1));
ok(by.ship.length === 2 && by.hand.length === 1 && by.vehicle.length === 0 && by.ship[0].dep === "Q rock", "minesBy splits kinds, share order");
ok(fmtShare(0.0312) === "0.031" && fmtShare(2.4) === "2.4" && fmtShare(undefined) === "—", "fmtShare");

// ---- URL state ----
const st = { ...DEFAULT_STATE, sys: "Pyro" as const, sel: "Pyro5e", zones: ["mon" as const, "arm" as const], ore: "quantainium", hid: true, layers: ["bodies" as const, "station" as const], tab: "mining" as const };
const qs = toSearch(st);
ok(qs.includes("zones=arm,mon") && qs.includes("layers=bodies,station") && qs.includes("sys=Pyro"), `toSearch readable (${qs})`);
const back = mergeState({}, parseState(qs));
ok(JSON.stringify({ ...back, layers: [...back.layers].sort(), zones: [...back.zones].sort() }) === JSON.stringify({ ...st, layers: [...st.layers].sort(), zones: [...st.zones].sort() }), "parseState(toSearch(s)) round-trips");
ok(toSearch(DEFAULT_STATE) === "channel=live&sys=Stanton", "defaults leave the URL short");
const bad = parseState("?sys=Mars&layers=bodies,evil&zones=xx&tab=nope&hid=1");
ok(bad.sys === undefined && bad.layers?.join() === "bodies" && bad.zones?.length === 0 && bad.tab === undefined && bad.hid === true, "parseState drops unknown values");
const merged = mergeState({ sel: "Old", ore: "gold", sys: "Nyx", zones: ["arm"] }, parseState("?channel=live&sys=Stanton"));
ok(merged.sel === "" && merged.ore === "" && merged.sys === "Stanton" && merged.zones.join() === "arm", "a shared link drops saved selection / finders, keeps saved layers");
ok(mergeState({ sel: "Old", sys: "Nyx" }, {}).sel === "Old", "no URL: the saved view comes back");

// compass heading and ground distance
{
  const b = (a: number | undefined, want: number) => a !== undefined && Math.abs(((a - want + 540) % 360) - 180) < 1e-6;
  ok(b(bearing(0, 0, 10, 0), 0) && b(bearing(0, 0, 0, 10), 90) && b(bearing(0, 0, -10, 0), 180) && b(bearing(0, 0, 0, -10), 270), "bearing: north 0, east 90, south 180, west 270");
  ok(b(bearing(0, 170, 0, -170), 90) && bearing(5, 5, 5, 5) === undefined, "bearing: across the date line goes east; the same point has none");
  ok(Math.abs(bearing(45, 0, 45, 90)! - 54.7356) < 1e-3, "bearing: 45 N to a point 90 east at 45 N starts north-east (54.7), not due east");
  ok(Math.abs(groundDist(0, 0, 0, 90, 1e6) - Math.PI * 5e5) < 1e-3 && groundDist(10, 20, 10, 20, 1e6) === 0, "ground distance: a quarter turn of the equator");
  ok(fmtBearing(47.2) === "047° NE" && fmtBearing(359.7) === "000° N" && fmtBearing(180) === "180° S", "heading text");
}

if (fails) process.exit(1);
