// The globe's camera (globeCam.ts), daylight and weather (sky.ts), and the baked public/globe files.
// Run: node --no-warnings tests/map_globe.test.ts
import { existsSync, readFileSync } from "node:fs";
import { ortho, wrapLon } from "../src/map/geo.ts";
import { dragView, flyView, globeCam, globeInverse, globeProject, HOME_ZOOM, zoomView, type GlobeView } from "../src/map/globeCam.ts";
import { fmtClock, fmtHours, localHour, nextSun, parseGlobeIndex, sunHeight, sunOver, windAt } from "../src/map/sky.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch } from "../src/map/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---- camera ----
const V: GlobeView = { lat0: 20, lon0: 30, zoom: HOME_ZOOM, head: 0, tilt: 0 };
for (const v of [V, { ...V, zoom: 5, head: 130, tilt: 60 }, { ...V, zoom: 2500, head: -40, tilt: 35 }, { ...V, lat0: -88, lon0: -179, zoom: 40 }]) {
  const c = globeCam(v), mid = globeProject(c, v.lat0, v.lon0);
  ok(near(mid.x, 0, 1e-9) && near(mid.y, 0, 1e-9) && mid.front, `the point looked at is the view centre (zoom ${v.zoom}, tilt ${v.tilt})`);
  let worst = 0, n = 0;
  for (const sx of [-0.4, -0.1, 0.2, 0.45]) for (const sy of [-0.45, 0, 0.1]) {
    const ll = globeInverse(c, sx / v.zoom, sy / v.zoom);
    if (!ll) continue;
    const p = globeProject(c, ll.lat, ll.lon);
    n++;
    worst = Math.max(worst, p.front ? Math.hypot(p.x * v.zoom - sx, p.y * v.zoom - sy) : 9);
  }
  ok(n >= 6 && worst < 1e-5, `globeInverse undoes globeProject (${n} points, off by ${worst.toExponential(1)} of the view)`);
}
{
  const north = globeProject(globeCam({ ...V, zoom: 50 }), 20.1, 30), east = globeProject(globeCam({ ...V, zoom: 50 }), 20, 30.1);
  ok(north.y > 0 && near(north.x, 0, 1e-9) && east.x > 0, "north is up and east is right");
  const h90 = globeProject(globeCam({ ...V, zoom: 50, head: 90 }), 20, 30.1);
  ok(h90.y > 0 && Math.abs(h90.x) < 1e-5, "heading 90 puts east up");
  const near1 = globeProject(globeCam({ ...V, zoom: 5, tilt: 60 }), 15, 30), far1 = globeProject(globeCam({ ...V, zoom: 5, tilt: 60 }), 25, 30);
  ok(far1.y > 0 && far1.y < -near1.y, "tilted: ground further off is up the screen and smaller");
}
ok(!globeProject(globeCam(V), -20, -150).front && !globeProject(globeCam(V), 20, 30 + 80).front, "the far side, and ground past the near horizon, are hidden");
ok(globeInverse(globeCam(V), 1.4, 0) === undefined, "globeInverse on the sky is undefined");
{
  const f = globeCam(V, true), a = globeProject(f, -10, 60), b = ortho(-10, 60, V.lat0, V.lon0);
  ok(near(a.x, b.x, 1e-5) && near(a.y, b.y, 1e-5), "flat: the orthographic view the 2D drawing uses");
}
{
  const z = zoomView({ ...V, zoom: 3 }, 6, 200, -120, 800), was = globeInverse(globeCam({ ...V, zoom: 3 }), 200 / 2400, -120 / 2400)!, is = globeInverse(globeCam(z), 200 / 4800, -120 / 4800)!;
  ok(z.zoom === 6 && Math.hypot(was.lat - is.lat, was.lon - is.lon) < 0.15, `zoomView keeps the ground under the pointer (${Math.hypot(was.lat - is.lat, was.lon - is.lon).toFixed(3)}° off)`);
  const d = dragView({ ...V, zoom: 20 }, 100, 0, 16000), p = globeProject(globeCam(d), 20, 30);
  ok(near(p.x * 16000, 100, 2) && Math.abs(p.y * 16000) < 2, "dragView moves the ground with the pointer");
  const b: GlobeView = { lat0: -30, lon0: 170, zoom: 30, head: 0, tilt: 0 }, a = { ...V, zoom: 30 };
  const s = flyView(a, b, 0), m = flyView(a, b, 0.5);
  ok(near(s.lat0, 20) && near(s.lon0, 30) && near(s.zoom, 30) && flyView(a, b, 1) === b && m.zoom < 2, "flyView starts and ends where it should and pulls back half way");
}

// ---- daylight ----
{
  // body on the +x axis: the star is towards -x, longitude 180 when the body has not turned
  const s0 = sunOver([1e10, 0, 0], [0, 0, 0], 0), s90 = sunOver([1e10, 0, 0], [0, 0, 0], 90);
  ok(near(Math.abs(s0.lon), 180) && near(s0.lat, 0) && near(s90.lon, 90), "sunOver: the sun moves west as the body turns east");
  ok(sunOver([1e10, 0, 1e9], [0, 0, 0], 0).lat < 0, "sunOver: a body above the star's plane has the sun in the south");
  const sun = { lat: 0, lon: 90 };
  ok(near(sunHeight(sun, 0, 90), 90) && near(sunHeight(sun, 0, 0), 0) && sunHeight(sun, 10, -90) < -70, "sunHeight: overhead, on the horizon, night");
  ok(fmtClock(localHour(sun, 90)) === "12:00" && fmtClock(localHour(sun, 0)) === "06:00" && fmtClock(localHour(sun, 180)) === "18:00", "localHour: noon under the sun, evening east of it");
  const n = nextSun(sun, 0, 91, 3.6)!;
  ok(near(n.set, (89 / 360) * 3.6) && near(n.rise, (269 / 360) * 3.6), `nextSun: just past noon (${fmtHours(n.set)} to sunset)`);
  // the same thing by turning the body: at sunset the sun is on the horizon
  const later = sunOver([1e10, 0, 0], [0, 0, 0], 90 + (n.set / 3.6) * 360);
  ok(Math.abs(sunHeight(later, 0, 91)) < 1e-6, "nextSun: after that long the sun is on the horizon");
  ok(nextSun({ lat: 20, lon: 0 }, 80, 0, 3) === undefined && nextSun({ lat: 20, lon: 0 }, 40, 0, 3)!.set > 0.75, "nextSun: no sunset near the pole, long days towards the sun");
  ok(fmtHours(0.5) === "30 min" && fmtHours(1.999) === "2 h 00 min", "fmtHours");
}

// ---- weather + baked files ----
ok(windAt({ wind: 50, bands: [[10, 20], [50, 100]] }, 45)!.max === 10 && windAt({ wind: 50, bands: [[10, 20], [50, 100]] }, -90)!.mean === 25 && windAt({ wind: 50 }, 0) === undefined, "windAt: rows run from the north pole");
ok(Object.keys(parseGlobeIndex(null).bodies).length === 0 && parseGlobeIndex({ bodies: { A: { img: "../x.webp", wx: { T: "hot", wind: 3 } } } }).bodies.A.img === undefined, "parseGlobeIndex survives junk and drops file names with a path");
{
  const g = parseGlobeIndex(JSON.parse(readFileSync(new URL("../public/globe/index.json", import.meta.url), "utf8")));
  const relief = JSON.parse(readFileSync(new URL("../public/terrain/index.json", import.meta.url), "utf8")) as { bodies: Record<string, { yaw: number }> };
  const all = Object.entries(g.bodies), missing = all.flatMap(([, b]) => [b.img, b.clouds]).filter((f) => f && !existsSync(new URL(`../public/globe/${f}`, import.meta.url)));
  ok(all.length >= 25 && missing.length === 0, `baked: ${all.length} bodies, every file is there (${missing.join()})`);
  ok(all.every(([id, b]) => !relief.bodies[id] || Math.abs(wrapLon(relief.bodies[id].yaw - b.yaw)) < 0.01), "baked: pictures and relief are turned alike");
  ok(all.every(([, b]) => b.wx.T! > 20 && b.wx.T! < 1500 && b.wx.wind! >= 0 && (!b.wx.bands || b.wx.bands.length === 36)), "baked: weather settings are in range");
  ok(!!g.bodies.Stanton4.wx.snow && !g.bodies.Stanton1a.wx.rain, "baked: snow on microTech, no rain on Arial");
}

// ---- state ----
ok(!/photo|day|wx/.test(toSearch(DEFAULT_STATE)), "defaults stay out of the link");
{
  const s = { ...DEFAULT_STATE, photo: false, day: true, wx: true }, back = mergeState({}, parseState(toSearch(s)));
  ok(!back.photo && back.day && back.wx, "photo, day and wx survive the link");
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all good");
