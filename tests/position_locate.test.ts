// Shared position maths (src/shared/position/locate.ts) on a hand-built system, then on the baked map data of both
// channels (public/map*.json + the grids from public/snares/universe*.json). Run: node --no-warnings tests/position_locate.test.ts
import { readFileSync } from "node:fs";
import { indexMap } from "../src/map/data.ts";
import { latLon } from "../src/map/geo.ts";
import { gridFileOf, gridsOf, placesOf } from "../src/map/me.ts";
import { advance, guessSystem, hostOf, locate, placeAt, rotateZ, standingAt, turnFrom, turnIn, type Place } from "../src/shared/position/locate.ts";
import type { Vec3 } from "../src/shared/position/parse.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

// ---- hand-built system: star, a turning planet with a city and an orbital station, a still station ----
const P: Vec3 = [1e10, 0, 0];
const places: Place[] = [
  { id: "star", name: "Star", kind: "star", pos: [0, 0, 0] },
  { id: "pl", name: "Planet", kind: "planet", pos: P, radius: 1e6, spin: 2, grid: 2e6, q: 1.05e6 },
  { id: "city", name: "City", kind: "lz", loc: [0, 1e6, 0], tw: "pl", arm: 10_000 },
  { id: "orb", name: "Orbital", kind: "station", loc: [1.5e6, 0, 0], tw: "pl", arm: 12_000 },
  { id: "l1", name: "L1", kind: "station", pos: [9e9, 0, 0], arm: 12_000, mon: 5e10, q: 24_000 },
];
const t0 = 1_000_000;

let r = locate([9e9 + 5_000, 0, 0], t0, t0, places, {});
ok(r.nearest[0].place.id === "l1" && near(r.nearest[0].d, 5000), "nearest place, straight-line distance");
ok(r.nearest.every((n, i) => i === 0 || n.d >= r.nearest[i - 1].d), "nearest is sorted");
ok(!r.nearest.some((n) => n.place.id === "city"), "a place that turns with an uncalibrated body is not placed");
ok(r.zones.some((z) => z.kind === "arm" && z.place.id === "l1" && z.sure), "inside L1's armistice");
ok(r.zones.some((z) => z.kind === "q" && z.place.id === "l1"), "inside L1's arrival sphere");
ok(!r.zones.some((z) => z.kind === "grid") && !r.over, "outside the rotating zone: no height / latitude");
// zone edge ± 1 m
ok(locate([9e9 + 11_999, 0, 0], t0, t0, places, {}).zones.some((z) => z.kind === "arm" && z.place.id === "l1"), "armistice radius - 1 m: inside");
ok(!locate([9e9 + 12_001, 0, 0], t0, t0, places, {}).zones.some((z) => z.kind === "arm" && z.place.id === "l1"), "armistice radius + 1 m: outside");
ok(hostOf([P[0] + 2e6 - 1, 0, 0], places)?.id === "pl" && !hostOf([P[0] + 2e6 + 1, 0, 0], places), "rotating zone radius ± 1 m");

// over a turning body: height and latitude need no turn
const local: Vec3 = [3e5, 4e5, 1.2e6];  // |local| = 1.3e6
const at: Vec3 = [P[0] + local[0], P[1] + local[1], P[2] + local[2]];
r = locate(at, t0, t0, places, {});
const ll = latLon(local, 1e6);
ok(r.over?.body.id === "pl" && near(r.over.alt, 3e5) && near(r.over.lat, ll.lat), "height and latitude of a known offset");
ok(r.over?.lon === undefined, "no longitude without the turn");

// a body with a turn clock (its id has an offset): longitude from the clock at the fix's time, marked as such
{
  const H: Vec3 = [12850457093, 0, 0];
  const hurston: Place = { id: "Stanton1", name: "Hurston", kind: "planet", pos: H, radius: 1e6, spin: 2.48, grid: 2e6 };
  const t1 = 1_798_200_000_000;
  const rel: Vec3 = [3e5, 9e5, 4e5];
  const fix: Vec3 = [H[0] + rel[0], H[1] + rel[1], H[2] + rel[2]];
  // a stand-in clock: 30° at t1, 360° per 2.48 h; it must be asked at the fix's time, not at `now`
  const asked: number[] = [];
  const clock = (b: { id: string; spin: number }, at: number) => { asked.push(at); return b.id === "Stanton1" ? 30 + (360 * (at - t1)) / (b.spin * 3_600_000) : undefined; };
  const c = locate(fix, t1, t1 + 600_000, [places[0], hurston], {}, 5, clock);
  ok(asked.length === 1 && asked[0] === t1, "the clock is read at the fix's time");
  ok(c.over?.lonFrom === "clock" && near(c.over.lon!, latLon(rotateZ(rel, -30), 1e6).lon, 1e-9), "longitude from the turn clock at the fix's time");
  ok(locate(fix, t1, t1, [places[0], hurston], {}).over?.lon === undefined, "no clock passed: no longitude, as before");
  const mine = locate(fix, t1, t1, [places[0], hurston], { Stanton1: { deg: 10, t: t1 } }, 5, clock);
  ok(mine.over?.lonFrom === "turn" && near(mine.over.lon!, latLon(rotateZ(rel, -10), 1e6).lon, 1e-9), "the player's own turn wins over the clock");
}
ok(r.unturned === 2, "the planet's two turning places are counted, not placed");
ok(r.zones.some((z) => z.kind === "grid" && z.place.id === "pl"), "inside the rotating zone");
ok(r.zones.some((z) => z.kind === "arm" && z.place.id === "orb" && !z.sure) === false, "orbital armistice far off the circle: not even maybe");
// a parked ship turns with the body
const later = t0 + 600_000;
const adv = advance(at, t0, later, places);
ok(near(adv.deg, turnIn(2, 600)) && near(adv.deg, 30), "10 min on a 2 h day: 30°");
const want = rotateZ(local, 30);
ok(near(adv.at[0], P[0] + want[0]) && near(adv.at[1], want[1]) && near(adv.at[2], want[2]), "the point is carried round the axis");
ok(near(locate(at, t0, later, places, {}).over!.lat, ll.lat), "latitude unchanged by the turn");

// calibrate: a paste taken at the city, with the planet turned 40° from the baked instant
const cityNow: Vec3 = [P[0] + rotateZ([0, 1e6, 0], 40)[0], rotateZ([0, 1e6, 0], 40)[1], 0];
const deg = turnFrom(cityNow, [0, 1e6, 0], P)!;
ok(near(deg, 40), "turnFrom recovers the turn from a paste at a known place");
const turns = { pl: { deg, t: t0 } };
ok(near(placeAt(places[2], new Map(places.map((p) => [p.id, p])), turns, t0)![1], cityNow[1]), "the city is placed once the turn is known");
const later2 = t0 + 3_600_000;  // half a day later: +180°
const cityLater = placeAt(places[2], new Map(places.map((p) => [p.id, p])), turns, later2)!;
ok(near(cityLater[0], P[0] + rotateZ([0, 1e6, 0], 220)[0], 1e-9) && near(cityLater[1], rotateZ([0, 1e6, 0], 220)[1], 1e-6), "the turn advances at the body's rate");
// longitude: a fix taken with the turn known reads the body-frame longitude latLon gives the unturned offset
const fixAt: Vec3 = [P[0] + rotateZ(local, 40)[0], P[1] + rotateZ(local, 40)[1], local[2]];
const withTurn = locate(fixAt, t0, t0, places, turns);
ok(withTurn.over?.lon !== undefined && near(withTurn.over.lon, ll.lon, 1e-9) && near(withTurn.over.lat, ll.lat), "longitude equals latLon(local) once the turn is set");
ok(withTurn.unturned === 0 && withTurn.nearest.some((n) => n.place.id === "city"), "calibrated: turning places are placed");
// maybe-inside: near the circle a turning station sweeps, turn unknown
const onCircle: Vec3 = [P[0], 1.5e6 + 5_000, 0];
ok(locate(onCircle, t0, t0, places, {}).zones.some((z) => z.kind === "arm" && z.place.id === "orb" && !z.sure), "turn unknown, on the station's circle: maybe inside its armistice");
// wrong system
ok(locate([2e11, 0, 0], t0, t0, places, {}).farOut && !locate([9e9, 0, 0], t0, t0, places, {}).farOut, "far beyond everything (×1.5): flagged");

// ---- real data, both channels ----
for (const ch of ["live", "ptu"]) {
  const file = ch === "live" ? "map.json" : "map-ptu.json";
  const ix = indexMap(JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8")));
  const grids = gridsOf(JSON.parse(readFileSync(new URL(`../public/${gridFileOf(ch)}`, import.meta.url), "utf8")));
  ok(grids.size >= 27, `${ch}: ${grids.size} rotating-zone radii from ${gridFileOf(ch)}`);
  for (const sys of ix.D.systems.map((s) => s.id)) {
    const pl = placesOf(ix, sys, grids);
    const bodies = pl.filter((p) => p.kind === "planet" || p.kind === "moon");
    const withGrid = bodies.filter((b) => b.grid && b.spin);
    const anyNaN = pl.some((p) => (p.pos && !p.pos.every(Number.isFinite)) || (p.loc && !p.loc.every(Number.isFinite)));
    ok(pl.length > 0 && !anyNaN, `${ch} ${sys}: ${pl.length} places, ${bodies.length} bodies, ${withGrid.length} with turn + rotating zone`);
    for (const b of withGrid) {
      const p: Vec3 = [b.pos![0] + (b.radius ?? 0) + 5_000, b.pos![1], b.pos![2]];
      const r2 = locate(p, t0, t0 + 120_000, pl, {});
      if (!(r2.over?.body.id === b.id && near(r2.over.alt, 5000, 1e-3) && r2.nearest.length === 5 && r2.nearest.every((n) => Number.isFinite(n.d)) && !r2.farOut)) {
        ok(false, `${ch} ${sys} ${b.name}: 5 km up is over it, 5 places near, not far out`);
      }
    }
    ok(true, `${ch} ${sys}: locate 5 km over each turning body`);
  }
  // Everus Harbor's own baked position (turn 0): calibrating there gives turn 0, then it is placed exactly there
  const pl = placesOf(ix, "Stanton", grids);
  const ev = pl.find((p) => p.id === "RR_HUR_LEO"), hu = pl.find((p) => p.id === "Stanton1");
  if (ev?.loc && hu?.pos && ev.pos) {
    const d0 = turnFrom(ev.pos, ev.loc, hu.pos)!;
    ok(near(Math.min(d0, 360 - d0), 0, 1e-6), `${ch}: Everus Harbor's baked position reads as turn 0`);
    const r3 = locate(ev.pos, t0, t0, pl, { Stanton1: { deg: d0, t: t0 } });
    ok(r3.nearest[0].place.id === "RR_HUR_LEO" && r3.nearest[0].d < 1 && r3.zones.some((z) => z.kind === "arm" && z.place.id === "RR_HUR_LEO"), `${ch}: at Everus Harbor with the turn set: nearest, inside its armistice`);
    ok(r3.over?.body.id === "Stanton1" && r3.over.lon !== undefined, `${ch}: over Hurston with a longitude`);
  } else ok(false, `${ch}: Everus Harbor / Hurston in the data`);
  const l1 = pl.find((p) => p.id === "RR_HUR_L1")!;
  const r4 = locate([l1.pos![0] + 1000, l1.pos![1], l1.pos![2]], t0, t0, pl, {});
  ok(r4.nearest[0].place.id === "RR_HUR_L1" && near(r4.nearest[0].d, 1000) && !r4.over, `${ch}: 1 km off HUR-L1: nearest, not over a body`);
  const l1Zones = new Set(r4.zones.filter((z) => z.place.id === "RR_HUR_L1").map((z) => z.kind));
  ok(["arm", "mon", "q"].every((k) => l1Zones.has(k as never)), `${ch}: 1 km off HUR-L1: inside its armistice, monitored and arrival zones (${r4.zones.map((z) => `${z.kind}:${z.place.name}`).join(", ")})`);
}


// ---- which system a pasted point is in ----
{
  const far: Place[] = [{ id: "s2", name: "Other star", kind: "star", pos: [0, 0, 0] }, { id: "p2", name: "Far planet", kind: "planet", pos: [5e10, 0, 0] }];
  ok(guessSystem([1e10 + 1.2e6, 0, 0], { A: places, B: far }) === "A", "guess: beside a planet of A, far from everything in B: A");
  ok(guessSystem([3e9, 0, 0], { A: places, B: far }) === undefined, "guess: deep space, no system 10 times nearer: none");
  ok(guessSystem([1, 2, 3], {}) === undefined && guessSystem([1, 2, 3], { A: places }) === "A", "guess: no systems: none; one system: that one");
  // a /showlocation taken 9 km over Nyx I: the same numbers are 6,350,000 km from the nearest place in Stanton
  const pasted: Vec3 = [6468972618.977626, -3795024817.758759, 724383.443885];
  for (const ch of ["live", "ptu"]) {
    const ix = indexMap(JSON.parse(readFileSync(new URL(`../public/${ch === "live" ? "map.json" : "map-ptu.json"}`, import.meta.url), "utf8")));
    const grids = gridsOf(JSON.parse(readFileSync(new URL(`../public/${gridFileOf(ch)}`, import.meta.url), "utf8")));
    const by = Object.fromEntries(["Stanton", "Pyro", "Nyx"].map((s) => [s, placesOf(ix, s, new Map())]));
    ok(guessSystem(pasted, by) === "Nyx", `${ch}: a point 9 km over Nyx I is read in Nyx, whatever system is on screen`);
    const at = locate(pasted, t0, t0, placesOf(ix, "Nyx", grids), {}, 5, () => 30);
    ok(at.over?.body.id === "Nyx1" && near(at.over.alt, 9131.6, 1e-4) && near(at.over.lat, 45.875, 1e-4) && at.over.lon !== undefined && at.over.lonFrom === "clock", `${ch}: over Nyx I, 9.1 km up, 45.9 N, longitude from the clock`);
    for (const l of ix.bySystem.get("Stanton")!.filter((x) => x.k === "planet" && x.pos)) ok(guessSystem([l.pos![0] + (l.body?.radius ?? l.r) + 5000, l.pos![1], l.pos![2]], by) === "Stanton", `${ch}: 5 km over ${l.n} is read in Stanton`);
  }
}

// ---- which site a fix is standing at, whatever the turn ----
{
  const sites = JSON.parse(readFileSync(new URL("../public/map-sites.json", import.meta.url), "utf8")).bodies.Nyx1.sites as { id: string; n: string; loc: Vec3 }[];
  const nyx: Place = { id: "Nyx1", name: "Nyx I", kind: "planet", pos: [6469339220, -3794425469, 0], radius: 1e6, spin: 2.48, grid: 2e6 };
  const pl: Place[] = [nyx, ...sites.map((s) => ({ id: s.id, name: s.n, kind: "outpost", loc: s.loc, tw: "Nyx1" }))];
  // a /showlocation read on foot at Liberated Stronghold Malachi (2026-12-27)
  const got = standingAt([6469982281.993533, -3794258418.150420, -747829.152376], nyx, pl);
  const named = got.filter((g) => !/^(Unoccupied Territory|Meteorite site|Campsite|Probe|Cave)$/.test(g.place.name)).slice(0, 4), m = named.find((g) => g.place.name === "Liberated Stronghold Malachi");
  ok(!!m && m.miss < 500, `standing at: a reading at Malachi's stronghold offers it among the first named sites (${named.map((g) => `${g.place.name} ${Math.round(g.miss)} m`).join(", ")})`);
  ok(!!m && near(m.deg, 284.817, 1e-5), "standing at: with the turn that puts it under the fix");
  ok(standingAt([nyx.pos![0] + 1.2e6, nyx.pos![1], 0], nyx, pl).length === 0, "standing at: 200 km up, nothing offered");
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("position locate: all ok");
