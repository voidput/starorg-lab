import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { MARKER_ARRIVAL, markerRadius, markersOf, withMarkers } from "./markers";
import { approaches, ARRIVAL_OFFSET, arrivalOf, bestCatches, catchDest, catchElsewhere, describeApproach, dropPoints, hopsBefore, plotted, restartAt, scanTargets, solvePlan, wayToSpot } from "./plan";
import { findPath, obstructions, stopOverOf } from "./routing";
import { carried, turned } from "./spin";
import type { Body, Universe } from "./types";
import { add, distance, normalize, scale, sub, type Vec3 } from "./vec";

const universe = JSON.parse(fs.readFileSync(new URL("../../../public/snares/universe.json", import.meta.url), "utf-8")) as Universe;
const stanton = universe.systems.find((s) => s.name === "Stanton")!;
const bodies = withMarkers(stanton.bodies);
const named = (name: string) => bodies.find((b) => b.name === name)!;
const base = { bodies, spread: "auto" as const, drift: 50_000, radius: 20_000, placement: 0.5 };

describe("orbital markers", () => {
  it("puts six round every star, planet and moon and nothing else", () => {
    const solid = stanton.bodies.filter((b) => b.kind === "star" || b.kind === "planet" || b.kind === "moon");
    expect(bodies.filter((b) => b.kind === "marker")).toHaveLength(solid.length * 6);
    expect(markersOf(named("Port Tressler"))).toEqual([]);
    expect(withMarkers(bodies)).toBe(bodies);
  });

  it("matches the distances measured in game", () => {
    // √2 × obstruction + 10 km. Hurston, Arial and Aberdeen are checked by our own jump stops
    // (docs/snares/research/qt-field-samples.md); microTech by a player-reported distance.
    expect(markerRadius(named("Hurston"))).toBeCloseTo(1_436_800, -1);
    expect(markerRadius(named("Arial"))).toBeCloseTo(504_338, -1);
    expect(markerRadius(named("Aberdeen"))).toBeCloseTo(404_633, -1);
    expect(markerRadius(named("microTech"))).toBeCloseTo(1_439_593, -1);
  });

  it("puts a pole marker √2 km from where a ship stopped for it", () => {
    // Aberdeen OM-2 and OM-1, flown 2026-12-23: the stop is 1 km short of the marker and 1 km to the side.
    const aberdeen = named("Aberdeen");
    const [om1, om2] = markersOf(aberdeen);
    expect(distance([12905756920.381157, 40955429.11824, -403419.210858], om2.pos)).toBeCloseTo(1_414, -1);
    expect(distance([12905757965.201815, 40956185.247234, 403413.11333], om1.pos)).toBeCloseTo(1_414, -1);
  });

  it("names them, poles first, and keeps a star's off the pickers", () => {
    const daymar = named("Daymar");
    const [om1, om2, om3] = markersOf(daymar);
    expect(om1).toMatchObject({ name: "Daymar OM-1", kind: "marker", parent: daymar.id, arrival: MARKER_ARRIVAL });
    expect(om1.pos[2] - daymar.pos[2]).toBeCloseTo(markerRadius(daymar), 3);
    expect(om2.pos[2] - daymar.pos[2]).toBeCloseTo(-markerRadius(daymar), 3);
    expect(om3.pos[1] - daymar.pos[1]).toBeCloseTo(markerRadius(daymar), 3);
    expect(om1.hidden).toBeUndefined();
    expect(markersOf(stanton.bodies.find((b) => b.kind === "star")!).every((m) => m.hidden)).toBe(true);
  });

  it("stays out of the scout's targets and candidates", () => {
    expect(scanTargets(bodies).some((b) => b.kind === "marker")).toBe(false);
    const groups = bestCatches(bodies, named("Port Tressler"), { radius: 20_000, spread: "auto" });
    expect(groups.flatMap((g) => g.originIds).some((id) => id.includes("_OM"))).toBe(false);
  });
});

describe("findPath", () => {
  it("is empty for a clear line", () => {
    expect(findPath(named("Hurston").pos, named("HUR L1").pos, bodies, new Set())).toEqual([]);
  });

  it("goes round a planet by one of its markers", () => {
    const from = named("Comm Array ST4-22");
    const to = named("Port Tressler");
    expect(obstructions(from.pos, to.pos, bodies, new Set()).map((b) => b.name)).toEqual(["microTech"]);
    const path = findPath(from.pos, to.pos, bodies, new Set([to.id]))!;
    expect(path).toHaveLength(1);
    expect(path[0].parent).toBe(named("microTech").id);
    expect(obstructions(from.pos, path[0].pos, bodies, new Set())).toEqual([]);
    expect(obstructions(path[0].pos, to.pos, bodies, new Set())).toEqual([]);
  });

  it("goes round the star by its route-only points", () => {
    const path = findPath(named("Hurston").pos, named("HUR L3").pos, bodies, new Set())!;
    expect(path.length).toBeGreaterThan(0);
    expect(path.every((m) => m.parent === stanton.bodies.find((b) => b.kind === "star")!.id)).toBe(true);
  });

  it("finds a way for every blocked pair in every system", () => {
    for (const system of universe.systems) {
      const all = withMarkers(system.bodies);
      const places = system.bodies.filter((b) => !["star", "asteroid", "surface", "city"].includes(b.kind) && !b.hidden && !b.on);
      for (const a of places) {
        for (const b of places) {
          if (a === b) continue;
          const path = findPath(a.pos, b.pos, all, new Set([b.id]));
          expect(path, `${system.name}: ${a.name} to ${b.name}`).toBeDefined();
          const stops = [a.pos, ...path!.map((m) => m.pos), b.pos];
          for (let i = 1; i < stops.length; i++) expect(obstructions(stops[i - 1], stops[i], all, new Set([b.id]))).toEqual([]);
        }
      }
    }
  });

  it("gives up without markers to go by", () => {
    expect(findPath(named("Comm Array ST4-22").pos, named("Port Tressler").pos, stanton.bodies, new Set())).toBeUndefined();
  });
});

describe("plotted routes", () => {
  const blockedOrigin = named("Comm Array ST4-22");
  const dest = named("Port Tressler");

  it("restarts a blocked route from the marker it stops at", () => {
    const [leg] = solvePlan({ ...base, originIds: [blockedOrigin.id, named("Crusader").id], destIds: [dest.id] });
    const [rerouted, viaPlanet] = leg.routes;
    expect(rerouted.id).toBe(blockedOrigin.id);
    expect(rerouted.via).toHaveLength(1);
    expect(rerouted.origin).toEqual(rerouted.via![0].pos);
    expect(rerouted.from).toEqual(blockedOrigin.pos);
    // The marker stop is the game's, not a route change: 1 km short and 1 km to the side.
    expect(rerouted.spread).toBeCloseTo(1_414, 0);
    expect(rerouted.label).toBe(`${blockedOrigin.name} › ${rerouted.via![0].name}`);
    // Port Tressler belongs to microTech and Crusader is outside microTech's adoption
    // radius, so that jump stops on microTech's arrival sphere first, on Crusader's side.
    const microTech = named("microTech");
    const [stop] = viaPlanet.via!;
    expect(stop.id).toBe(microTech.id);
    expect(distance(stop.pos, microTech.pos)).toBeCloseTo(microTech.arrival!, 0);
    expect(distance(stop.pos, named("Crusader").pos)).toBeCloseTo(distance(microTech.pos, named("Crusader").pos) - microTech.arrival!, -1);
    expect(viaPlanet.from).toEqual(named("Crusader").pos);
    expect(viaPlanet.label.startsWith(`Crusader › microTech`)).toBe(true);
    expect(leg.blocked).toEqual([]);
  });

  it("still flags the route as blocked when there are no markers", () => {
    const [leg] = solvePlan({ ...base, bodies: stanton.bodies, originIds: [blockedOrigin.id], destIds: [dest.id] });
    expect(leg.routes[0].via).toBeUndefined();
    expect(leg.blocked.map((b) => b.by.name)).toEqual(["microTech"]);
  });

  it("lets the scout count the places that come in round a body", () => {
    const withRoutes = bestCatches(bodies, dest, { radius: 20_000, spread: "auto" });
    const without = bestCatches(stanton.bodies, dest, { radius: 20_000, spread: "auto" });
    const count = (groups: typeof withRoutes) => new Set(groups.flatMap((g) => g.originIds)).size;
    expect(count(withRoutes)).toBeGreaterThan(count(without));
  });

  it("plans the hop to the marker as a leg of its own", () => {
    const [first] = solvePlan({ ...base, originIds: [blockedOrigin.id], destIds: [dest.id] });
    const stop = first.routes[0].via![0];
    const [hop] = solvePlan({ ...base, originIds: [blockedOrigin.id], destIds: [stop.id] });
    expect(hop.dest.kind).toBe("marker");
    expect(hop.blocked).toEqual([]);
    expect(hop.routes[0].via).toBeUndefined();
  });

  it("offers markers as lines to fly to a spot", () => {
    const daymar = named("Daymar");
    const om = named("Daymar OM-1");
    const crusader = named("Crusader").pos;
    const mid = [(om.pos[0] + crusader[0]) / 2, (om.pos[1] + crusader[1]) / 2, (om.pos[2] + crusader[2]) / 2] as const;
    const found = approaches(mid, bodies, { limit: 40 });
    expect(found.some((a) => a.from.kind === "marker" || a.to.kind === "marker")).toBe(true);
    expect(distance(om.pos, daymar.pos)).toBeCloseTo(markerRadius(daymar), 3);
  });
});

describe("field readings: routing and offset", () => {
  // Pilot /showlocation readings; see docs/snares/research/qt-field-samples.md.
  const samples = JSON.parse(fs.readFileSync(new URL("./fieldSamples.json", import.meta.url), "utf-8")) as {
    readings: { id: string; pos: Vec3; system: string; targetId: string | null; follows: string | null; targetPlacedByTurnDeg: number | null }[];
  };
  const reading = (id: string) => samples.readings.find((r) => r.id === id)!;
  const systemBodies = (name: string) => withMarkers(universe.systems.find((s) => s.name === name)!.bodies);
  const nyx = systemBodies("Nyx");
  const pyro = systemBodies("Pyro");
  const byId = (id: string, all: Body[] = bodies) => all.find((b) => b.id === id)!;
  const from = (pos: Vec3) => ({ id: "start", label: "start", origin: pos, spread: 0 });

  it("stops on the planet's arrival sphere first from outside its adoption radius", () => {
    // M1 is at HUR-L1 station, 1.289 Gm from Hurston; the target is Magda.
    const magda = byId("Stanton1c");
    const route = plotted(from(reading("M1").pos), magda, bodies);
    expect(route.via?.[route.via.length - 1].id).toBe("Stanton1");
    // Measured 2,751 m, which includes a few seconds of being carried by the turn.
    const stop = route.via![route.via!.length - 1].pos;
    expect(distance(stop, reading("M2").pos)).toBeLessThan(3_500);
    // The run on to Magda starts where the ship has been carried to while it spools: the middle
    // of the measured dwell window (10 to 26 s), 18 s at 739 m/s round Hurston, give or take 8 s.
    const hurston = byId("Stanton1");
    expect(distance(route.origin, stop)).toBeCloseTo(distance(carried(stop, hurston, 18), stop), 0);
    expect(distance(route.origin, stop)).toBeGreaterThan(13_000);
    expect(route.spread).toBeGreaterThan(5_700);
    expect(route.spread).toBeLessThan(6_100);
    expect(distance(route.origin, hurston.pos)).toBeCloseTo(hurston.arrival!, 0);
    expect(distance(dropPoints(magda, [route])[0].point, reading("M3").pos)).toBeLessThan(1_500);
  });

  it("leaves a stop outside any rotating zone where it is", () => {
    const point = byId("Stanton1_L1");
    const at = add(point.pos, [1_000, 0, 0]);
    expect(restartAt(at, bodies, 50_000)).toEqual({ origin: at, spread: 50_000 });
    // On Crusader's arrival sphere: 2,728 m/s, so 8 s either side is 21.8 km of arc.
    const crusader = named("Crusader");
    const onSphere = add(crusader.pos, [crusader.arrival!, 0, 0]);
    const moved = restartAt(onSphere, bodies, 0);
    expect(distance(moved.origin, crusader.pos)).toBeCloseTo(crusader.arrival!, 0);
    expect(moved.spread).toBeGreaterThan(21_300);
    expect(moved.spread).toBeLessThan(22_300);
    // On Hurston's: carried 18 s at 739 m/s, 13.3 km.
    const hurston = named("Hurston");
    const onHurston = add(hurston.pos, [0, -hurston.arrival!, 0]);
    expect(Math.abs(distance(restartAt(onHurston, bodies, 0).origin, onHurston) - 13_300)).toBeLessThan(200);
  });

  it("goes direct from inside the adoption radius", () => {
    // O1 is 93.7 Mm from Hurston.
    const all = turned(bodies, { Stanton1: reading("O2").targetPlacedByTurnDeg! });
    const harbor = byId("RR_HUR_LEO", all);
    const route = plotted(from(reading("O1").pos), harbor, all);
    expect(route.via).toBeUndefined();
    expect(distance(dropPoints(harbor, [route])[0].point, reading("O2").pos)).toBeLessThan(1_300);
  });

  it.each([
    ["I1", "I2", "I3", "Stanton1_L1", "RR_HUR_L1"],
    ["H1", "H2", "H3", "Stanton2_L1", "RR_CRU_L1"],
    ["J1", "J2", "J3", "Stanton1_L5", "RR_HUR_L5"],
    ["K3", "L1", "L2", "Stanton1_L1", "RR_HUR_L1"],
  ])("reaches a Lagrange station by way of its point: %s, %s, %s", (start, pointStop, stationStop, pointId, stationId) => {
    const station = byId(stationId);
    const route = plotted(from(reading(start).pos), station, bodies);
    expect(route.via?.map((v) => v.id)).toEqual([pointId]);
    const atPoint = distance(route.origin, reading(pointStop).pos);
    expect(atPoint).toBeGreaterThan(950);
    expect(atPoint).toBeLessThan(1_050);
    const atStation = distance(dropPoints(station, [route])[0].point, reading(stationStop).pos);
    expect(atStation).toBeGreaterThan(950);
    expect(atStation).toBeLessThan(1_050);
  });

  it.each([
    ["J3", "J4", "J5", "JumpPoint_Stanton_Pyro", "RR_JP_StantonPyro", "Stanton"],
    ["G2", "G3", "G4", "JumpPoint_Stanton_Pyro", "RR_JP_StantonPyro", "Stanton"],
    ["G4", "G5", "G6", "JumpPoint_Stanton_Magnus", "RR_JP_StantonMagnus", "Stanton"],
    ["D2", "D3", "D4", "JumpPoint_Stanton_Terra", "RR_JP_StantonTerra", "Stanton"],
    ["N1", "N2", "N3", "JumpPoint_Nyx_Castra", "RR_JP_NyxCastra", "Nyx"],
  ])("reaches a gateway by way of its jump point: %s, %s, %s", (start, pointStop, stationStop, pointId, stationId, system) => {
    const all = system === "Nyx" ? nyx : bodies;
    const station = byId(stationId, all);
    const route = plotted(from(reading(start).pos), station, all);
    expect(route.via?.map((v) => v.id)).toEqual([pointId]);
    const atPoint = distance(route.origin, reading(pointStop).pos);
    expect(atPoint).toBeGreaterThan(950);
    expect(atPoint).toBeLessThan(1_050);
    // The hop is only 15 to 28 km, so the 1 km ring at its start shows here.
    expect(distance(dropPoints(station, [route])[0].point, reading(stationStop).pos)).toBeLessThan(1_500);
  });

  // Rows V1 to V16 of the log (18:18 to 19:07), one ship and drive (L-22 Alpha Wolf, VK-00). Each check is
  // the planner's own plotted() route and drop point against the logged stop: about 1,000 m, the offset to the side.
  const ring = (at: Vec3, logged: Vec3) => {
    const off = distance(at, logged);
    expect(off).toBeGreaterThan(950);
    expect(off).toBeLessThan(1_050);
  };

  it("arrives direct at a station with no stop-over: Wikelo Emporium Selo Station (V1)", () => {
    // From CRU-L1 Ambitious Dream (U6), 3.29 Gm; the station has an 18,000 m arrival radius and no point it sits in.
    const selo = byId("TheCollectorAsteroid_Stanton2");
    expect(arrivalOf(selo)).toBe(18_000);
    expect(stopOverOf(selo, bodies)).toBeUndefined();
    const route = plotted(from(reading("U6").pos), selo, bodies);
    expect(route.via).toBeUndefined();
    ring(dropPoints(selo, [route])[0].point, reading("V1").pos);
  });

  it("reaches MIC-L4 Red Crossroads by way of MIC L4, 16.15 Mm on (V9, V10, V12)", () => {
    const station = byId("RR_MIC_L4");
    const route = plotted(from(reading("V9").pos), station, bodies);
    expect(route.via?.map((v) => v.id)).toEqual(["Stanton4_L4"]);
    // Outside any rotating zone the restart is the drop itself, 1 km ring.
    ring(route.via![0].pos, reading("V10").pos);
    expect(route.origin).toEqual(route.via![0].pos);
    expect(route.spread).toBe(ARRIVAL_OFFSET);
    expect(distance(route.origin, station.pos) / 1e6).toBeCloseTo(16.15, 1);
    ring(dropPoints(station, [route])[0].point, reading("V12").pos);
  });

  it("jumps from a Lagrange station back to its own point direct (V13 to V14)", () => {
    const point = byId("Stanton4_L4");
    expect(stopOverOf(point, bodies)).toBeUndefined();
    const route = plotted(from(reading("V13").pos), point, bodies);
    expect(route.via).toBeUndefined();
    ring(dropPoints(point, [route])[0].point, reading("V14").pos);
  });

  it("stops at the Stanton-Magnus jump point on the way to Nyx Gateway (V15 to V16)", () => {
    // V16 was labelled "Nyx Gateway" by the logger; it sits 18,028 m from the jump point, 37 km from the gateway.
    const gateway = byId("RR_JP_StantonMagnus");
    const route = plotted(from(reading("V15").pos), gateway, bodies);
    expect(route.via?.map((v) => v.id)).toEqual(["JumpPoint_Stanton_Magnus"]);
    ring(route.via![0].pos, reading("V16").pos);
    expect(catchDest(gateway, bodies, 20_000).id).toBe("JumpPoint_Stanton_Magnus");
    ring(dropPoints(byId("JumpPoint_Stanton_Magnus"), [from(reading("V15").pos)])[0].point, reading("V16").pos);
  });

  it("reaches HUR-L1 Green Glade by way of HUR L1 from ARC L3, 39 Gm (V4, V5, V6)", () => {
    // V5 was read 6 s before the run on, so it may have drifted: 973 m short, 1,037 m to the side.
    const station = byId("RR_HUR_L1");
    const route = plotted(from(reading("V4").pos), station, bodies);
    expect(route.via?.map((v) => v.id)).toEqual(["Stanton1_L1"]);
    expect(distance(route.origin, reading("V5").pos)).toBeLessThan(1_100);
    ring(dropPoints(station, [route])[0].point, reading("V6").pos);
  });

  it("goes direct to a gateway from close to its jump point", () => {
    // D1 is 26.5 km from the Magnus jump point.
    expect(plotted(from(reading("D1").pos), byId("RR_JP_StantonMagnus"), bodies).via).toBeUndefined();
  });

  it("ends 1,000 m to the side of the plain drop point", () => {
    const ends = ["N2", "N3", "D3", "D4", "E2", "G3", "G4", "G5", "G6", "H2", "H3", "I2", "I3", "J2", "J3", "J4", "J5", "L1", "L2", "U3", "U6", "V1", "V3", "V6", "V8", "V10", "V12", "V14", "V16"];
    const miss = (id: string) => {
      const r = reading(id);
      const target = byId(r.targetId!, r.system === "Nyx" ? nyx : bodies);
      const start = reading(r.follows!).pos;
      return distance(add(target.pos, scale(normalize(sub(start, target.pos)), arrivalOf(target))), r.pos);
    };
    for (const id of ends) expect(Math.abs(miss(id) - ARRIVAL_OFFSET), id).toBeLessThan(15);
    // D2's start reading is uncertain.
    expect(Math.abs(miss("D2") - ARRIVAL_OFFSET)).toBeLessThan(250);
    const [drop] = dropPoints(named("Port Tressler"), [from(named("Crusader").pos)]);
    expect(drop.spread).toBe(ARRIVAL_OFFSET);
  });

  it("names the stop-over by the rules", () => {
    const stop = (name: string, all: Body[] = bodies) => stopOverOf(all.find((b) => b.name === name)!, all)?.id;
    expect(stop("Everus Harbor")).toBe("Stanton1");
    expect(stop("Lorville")).toBeUndefined();
    expect(stop("Magda")).toBe("Stanton1");
    expect(stop("HUR-L1 Green Glade Station")).toBe("Stanton1_L1");
    // MIC-L1 sits 5.5 km from its point, inside its own arrival sphere.
    expect(stop("MIC-L1 Shallow Frontier Station")).toBeUndefined();
    expect(stopOverOf(byId("RR_JP_StantonPyro"), bodies)?.id).toBe("JumpPoint_Stanton_Pyro");
    expect(stopOverOf(byId("JumpPoint_Stanton_Pyro"), bodies)).toBeUndefined();
    // A planet's or moon's orbital markers go by the planet like its stations (a guess for a far jump:
    // unflown); the star's route-only markers have no stop-over.
    expect(stop("Hurston OM-4")).toBe("Stanton1");
    expect(stop("Daymar OM-1")).toBe("Stanton2");
    const star = stanton.bodies.find((b) => b.kind === "star")!;
    expect(bodies.filter((b) => b.kind === "marker" && b.parent === star.id).some((m) => stopOverOf(m, bodies))).toBe(false);
    // Orbituary lies outside its planet's adoption radius.
    expect(stopOverOf(byId("RR_P3_LEO", pyro), pyro)).toBeUndefined();
  });

  it("reads the stop-over from the baked container link, and agrees with the distance stand-in", () => {
    // The game's containers put these stations inside their point (sc-gamedata `containerParent`).
    expect(byId("RR_HUR_L1").inside).toBe("Stanton1_L1");
    expect(byId("RR_CRU_L1").inside).toBe("Stanton2_L1");
    expect(byId("RR_HUR_L5").inside).toBe("Stanton1_L5");
    expect(byId("RR_JP_StantonPyro").inside).toBe("JumpPoint_Stanton_Pyro");
    // Same as the star map parent: not baked.
    expect(byId("RR_HUR_LEO").inside).toBeUndefined();
    // Data baked without the link gives the same stop for every Stanton place.
    const bare = withMarkers(stanton.bodies.map((b) => ({ ...b, inside: undefined })));
    const linked = bodies.map((b) => stopOverOf(b, bodies)?.id);
    expect(bare.map((b) => stopOverOf(b, bare)?.id)).toEqual(linked);
    expect(linked.filter(Boolean).length).toBeGreaterThan(40);
  });
});

describe("gateways: catch at the jump point", () => {
  const samples = JSON.parse(fs.readFileSync(new URL("./fieldSamples.json", import.meta.url), "utf-8")) as { readings: { id: string; pos: Vec3 }[] };
  const reading = (id: string) => samples.readings.find((r) => r.id === id)!.pos;
  const byId = (id: string) => bodies.find((b) => b.id === id)!;
  const planets = ["Stanton1", "Stanton3", "Stanton4"];

  it("catches a gateway's traffic at its hidden jump point", () => {
    expect(catchDest(byId("RR_JP_StantonPyro"), bodies, 20_000).id).toBe("JumpPoint_Stanton_Pyro");
    expect(catchDest(byId("RR_JP_StantonMagnus"), bodies, 20_000).id).toBe("JumpPoint_Stanton_Magnus");
    expect(catchDest(byId("RR_JP_StantonTerra"), bodies, 20_000).id).toBe("JumpPoint_Stanton_Terra");
    for (const name of ["Everus Harbor", "HUR-L1 Green Glade Station", "Hurston"]) expect(catchDest(named(name), bodies, 20_000)).toBe(named(name));
  });

  it("finds origins for a gateway at its jump point, where the gateway itself offers none", () => {
    const gateway = byId("RR_JP_StantonPyro");
    const options = { radius: 20_000, spread: "auto" as const };
    // At the gateway every route has already stopped 39 km away, inside the range its armistice zone switches a snare off.
    expect(bestCatches(bodies, gateway, options)).toHaveLength(0);
    const found = bestCatches(bodies, catchDest(gateway, bodies, 20_000), options);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].originIds).toContain("Stanton3");
  });

  it("plans a full catch at the jump point where the gateway itself cannot be", () => {
    for (const id of ["RR_JP_StantonPyro", "RR_JP_StantonMagnus"]) {
      const at = catchDest(byId(id), bodies, 20_000);
      const [leg] = solvePlan({ ...base, originIds: planets, destIds: [at.id], standoff: 30_000 });
      expect(leg.corridor.feasible, id).toBe(true);
      expect(leg.evaluation.coverage, id).toBe(1);
      // Picked by hand, the gateway stays infeasible: the hop in is 39 to 52 km.
      const [direct] = solvePlan({ ...base, originIds: planets, destIds: [id], standoff: 30_000 });
      expect(direct.corridor.feasible, id).toBe(false);
    }
  });

  it("points a gateway picked by hand at its jump point, and the plan there covers", () => {
    for (const [id, point] of [
      ["RR_JP_StantonPyro", "JumpPoint_Stanton_Pyro"],
      ["RR_JP_StantonMagnus", "JumpPoint_Stanton_Magnus"],
      ["RR_JP_StantonTerra", "JumpPoint_Stanton_Terra"],
    ]) {
      const [leg] = solvePlan({ ...base, originIds: planets, destIds: [id], standoff: 30_000 });
      expect(leg.corridor.feasible, id).toBe(false);
      const at = catchElsewhere(leg, bodies);
      expect(at?.id, id).toBe(point);
      expect(at?.hidden).toBe(true);
    }
    // The one click: the same origins planned into the jump point.
    const [leg] = solvePlan({ ...base, originIds: planets, destIds: ["RR_JP_StantonPyro"], standoff: 30_000 });
    const [there] = solvePlan({ ...base, originIds: planets, destIds: [catchElsewhere(leg, bodies)!.id], standoff: 30_000 });
    expect(there.corridor.feasible).toBe(true);
    expect(catchElsewhere(there, bodies)).toBeUndefined();
    // Not for other places, nor for a dampener, which waits at the gateway's own arrival sphere.
    const [everus] = solvePlan({ ...base, originIds: ["Stanton3"], destIds: [named("Everus Harbor").id] });
    expect(catchElsewhere(everus, bodies)).toBeUndefined();
    const [damp] = solvePlan({ ...base, originIds: planets, destIds: ["RR_JP_StantonPyro"], mode: "dampen", dampenRange: 12_000 });
    expect(catchElsewhere(damp, bodies)).toBeUndefined();
  });

  it("finds catches into the jump point without the gateway as an origin", () => {
    const groups = bestCatches(bodies, catchDest(byId("RR_JP_StantonPyro"), bodies, 20_000), { radius: 20_000, spread: "auto" });
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.flatMap((g) => g.originIds)).not.toContain("RR_JP_StantonPyro");
  });

  it("matches the stops flown: 18 km short of the jump point, then 24 km short of the gateway, 1 km to the side", () => {
    const point = byId("JumpPoint_Stanton_Pyro");
    const gateway = byId("RR_JP_StantonPyro");
    expect(Math.abs(distance(reading("G3"), point.pos) - Math.hypot(18_000, 1_000))).toBeLessThan(30);
    expect(Math.abs(distance(reading("J4"), point.pos) - Math.hypot(18_000, 1_000))).toBeLessThan(30);
    expect(Math.abs(distance(reading("G4"), gateway.pos) - Math.hypot(24_000, 1_000))).toBeLessThan(30);
  });
});

describe("automatic stops: spread from the measured offset", () => {
  const samples = JSON.parse(fs.readFileSync(new URL("./fieldSamples.json", import.meta.url), "utf-8")) as { readings: { id: string; pos: Vec3 }[] };
  const reading = (id: string) => samples.readings.find((r) => r.id === id)!.pos;
  const byId = (id: string) => bodies.find((b) => b.id === id)!;
  const from = (pos: Vec3) => ({ id: "start", label: "start", origin: pos, spread: 0 });

  it("does not take the route-change drift for a stop the game makes", () => {
    // Drift 50 km used to widen the restart at the jump point to 50 km and split the drops at the gateway.
    const [leg] = solvePlan({ ...base, originIds: ["Stanton1", "Stanton2", "Stanton3", "Stanton4"], destIds: ["RR_JP_StantonPyro"], mode: "dampen", dampenRange: 12_000 });
    expect(leg.routes.every((r) => r.spread === ARRIVAL_OFFSET)).toBe(true);
    expect(leg.evaluation.coverage).toBe(1);
  });

  it.each([
    ["U1", "U2", "RR_HUR_L1"],
    ["U4", "U5", "RR_CRU_L1"],
    ["G2", "G3", "RR_JP_StantonPyro"],
    ["J3", "J4", "RR_JP_StantonPyro"],
  ])("puts the stop-over within the 1 km ring of the planner's drop point: %s to %s", (start, stop, destId) => {
    const route = plotted(from(reading(start)), byId(destId), bodies);
    const drop = route.via![route.via!.length - 1].pos;
    // Along the line the stop is within a metre of the arrival radius; the rest is the 1,000 m to the side.
    const off = distance(drop, reading(stop));
    expect(off).toBeGreaterThan(900);
    expect(off).toBeLessThan(1_100);
    expect(route.spread).toBe(ARRIVAL_OFFSET);
  });
});

describe("approaches: lines the ship really flies", () => {
  const onFrom = (from: string, via: string, to: string, short: number) => {
    const stop = named(via);
    const at = add(stop.pos, scale(normalize(sub(named(from).pos, stop.pos)), arrivalOf(stop)));
    const dest = named(to);
    return add(dest.pos, scale(normalize(sub(at, dest.pos)), short));
  };

  it("does not offer a run on from a stop-over that heads back through the planet, only its last clear run", () => {
    const straight = onFrom("microTech", "ArcCorp", "Baijini Point", 100_000);
    expect(approaches(straight, bodies, { from: named("microTech") }).some((a) => a.to.name === "Baijini Point" && a.via?.name === "ArcCorp" && a.after && a.miss < 1_000)).toBe(false);
    // The way the game flies it: ArcCorp's sphere, round ArcCorp by a marker, then on to the station.
    const flown = plotted({ id: "m", label: "m", origin: named("microTech").pos, spread: 0 }, named("Baijini Point"), bodies);
    expect(flown.via?.[0].name).toBe("ArcCorp");
    const spot = add(flown.origin, scale(sub(named("Baijini Point").pos, flown.origin), 0.5));
    const found = approaches(spot, bodies, { from: named("microTech"), limit: 200 });
    const none = new Set<string>();
    // Every line offered is clear; the run on from ArcCorp's sphere to Baijini Point goes round ArcCorp by a marker.
    for (const a of found) expect(obstructions(a.line[0], a.line[1], bodies, none), describeApproach(a)).toEqual([]);
    const round = found.filter((a) => a.to.name === "Baijini Point" && a.via?.name === "ArcCorp" && a.after);
    expect(round.length).toBeGreaterThan(0);
    for (const a of round) {
      const last = a.stops![a.stops!.length - 1];
      expect(last.kind).toBe("marker");
      expect(last.parent).toBe(named("ArcCorp").id);
      expect(a.line[0]).toEqual(last.pos);
    }
  });

  it("still offers a clear run on from a stop-over, from where the turn has carried the ship", () => {
    const at = named("Hurston");
    const dropped = add(at.pos, scale(normalize(sub(named("ArcCorp").pos, at.pos)), arrivalOf(at)));
    // The restart `plotted` uses: carried round with Hurston while the ship waits, 13.3 km on.
    const start = restartAt(dropped, bodies, 0).origin;
    expect(distance(start, dropped)).toBeGreaterThan(13_000);
    const magda = named("Magda");
    const spot = add(start, scale(sub(magda.pos, start), 0.5));
    const found = approaches(spot, bodies, { from: named("ArcCorp") });
    const hit = found.find((a) => a.to.name === "Magda" && a.via?.name === "Hurston" && a.after);
    expect(hit).toBeDefined();
    expect(hit!.line[0]).toEqual(start);
    expect(hit!.line[0]).toEqual(plotted({ id: "a", label: "a", origin: named("ArcCorp").pos, spread: 0 }, magda, bodies).origin);
    expect(hit!.miss).toBeLessThan(1_000);
    expect(hit!.stops?.map((s) => s.name)).toEqual(["Hurston"]);
    expect(describeApproach(hit!)).toMatch(/^fly ArcCorp → Magda, it stops at Hurston;/);
  });

  it("offers a jump with a body in the way as its last clear run, from the marker it goes round by", () => {
    const places = bodies.filter((b) => (b.kind === "planet" || b.kind === "moon" || b.kind === "station") && !b.hidden && !b.on);
    let pair: [Body, Body, Body[]] | undefined;
    for (const a of places) for (const b of places) {
      const round = a !== b && !stopOverOf(b, bodies) ? findPath(a.pos, b.pos, bodies, new Set([b.id])) : undefined;
      if (!pair && round && round.length > 0) pair = [a, b, round];
    }
    expect(pair).toBeDefined();
    const [from, to, round] = pair!;
    const last = round[round.length - 1];
    const spot = add(last.pos, scale(sub(to.pos, last.pos), 0.5));
    // From `from` the straight line is blocked: it used to be skipped.
    expect(obstructions(from.pos, to.pos, bodies, new Set([to.id])).length).toBeGreaterThan(0);
    const hit = approaches(spot, bodies, { from }).find((a) => a.to.id === to.id && !a.via);
    expect(hit).toBeDefined();
    expect(hit!.line[0]).toEqual(last.pos);
    expect(hit!.stops?.map((s) => s.id)).toEqual(round.map((s) => s.id));
    expect(hit!.miss).toBeLessThan(1);
    expect(describeApproach(hit!)).toContain(`it stops at ${round.map((s) => s.name).join(", then ")}`);
    expect(hopsBefore(hit!)).toHaveLength(round.length);
  });
});

describe("a marker as destination", () => {
  const from = (name: string) => ({ id: name, label: name, origin: named(name).pos, spread: 0 });

  it("takes its planet's stop-over from far off, the same stop as a station there", () => {
    const om = plotted(from("ArcCorp"), named("Hurston OM-4"), bodies);
    const everus = plotted(from("ArcCorp"), named("Everus Harbor"), bodies);
    expect(om.via?.map((v) => v.id)).toEqual(["Stanton1"]);
    expect(everus.via?.[0].id).toBe("Stanton1");
    // Same drop on Hurston's arrival sphere, and the same restart once carried by the turn.
    expect(om.via![0].pos).toEqual(everus.via![0].pos);
    expect(om.origin).toEqual(restartAt(everus.via![0].pos, bodies, 0).origin);
  });

  it("goes direct from inside the planet's adoption radius", () => {
    expect(plotted(from("Magda"), named("Hurston OM-4"), bodies).via).toBeUndefined();
  });
});

describe("the way to a spot", () => {
  it("names the run on from the stop-over when no line out of the station passes within reach", () => {
    const [leg] = solvePlan({ ...base, originIds: [named("ArcCorp").id, named("microTech").id], destIds: [named("HUR-L1 Green Glade Station").id] });
    const way = wayToSpot(leg.snare, leg.dest, bodies, leg.reach);
    expect(way.out!.miss).toBeGreaterThan(leg.reach);
    expect(way.approach).toBeDefined();
    expect(way.approach!.miss).toBeLessThan(1_000);
    expect(describeApproach(way.approach!)).toMatch(/^fly .+ → .+/);
  });

  it("keeps the line out of the destination when it passes within reach", () => {
    const [leg] = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [named("ArcCorp").id] });
    const way = wayToSpot(leg.snare, leg.dest, bodies, leg.reach);
    expect(way.out!.miss).toBeLessThanOrEqual(leg.reach);
    expect(way.approach).toBeUndefined();
  });
});
