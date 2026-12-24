import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { markerRadius, withMarkers } from "./markers";
import { solvePlan } from "./plan";
import { sanitizeState } from "./plans";
import { decodeState, DEFAULT_STATE, encodeState } from "./share";
import { carried, carrierOf, clockTurn, clockTurns, fixFor, holdWindow, hostOf, nearestMarker, perchOf, rotateZ, turned, turnFrom, turnIn, turnMiss, turnSpeed, withFix } from "./spin";
import type { Body, Universe } from "./types";
import { distance, type Vec3 } from "./vec";

const universe = JSON.parse(fs.readFileSync(new URL("../../../public/snares/universe.json", import.meta.url), "utf-8")) as Universe;
const stanton = universe.systems.find((s) => s.name === "Stanton")!;
const byId = new Map(stanton.bodies.map((b) => [b.id, b]));
const named = (name: string, bodies = stanton.bodies) => bodies.find((b) => b.name === name)!;

describe("baked rotation", () => {
  it("carries each body's period and rotating zone from the game files", () => {
    expect(named("Hurston")).toMatchObject({ spin: 2.48, grid: 2_000_000 });
    expect(named("microTech").spin).toBeCloseTo(4.12, 2);
    expect(stanton.bodies.filter((b) => (b.kind === "planet" || b.kind === "moon") && !b.spin)).toEqual([]);
  });

  it("knows which places turn with a body and which hold still", () => {
    const tressler = named("Port Tressler");
    expect(carrierOf(tressler, byId)?.name).toBe("microTech");
    // The baked position is the unturned one.
    expect(distance(tressler.pos, [0, 1, 2].map((i) => named("microTech").pos[i] + tressler.local![i]) as [number, number, number])).toBeLessThan(2);
    expect(carrierOf(named("Everus Harbor"), byId)?.name).toBe("Hurston");
    expect(carrierOf(named("Lorville"), byId)?.name).toBe("Hurston");
    expect(named("Lorville").on).toBe(named("Hurston").id);
    // Moons and Lagrange stations sit outside any rotating zone.
    expect(carrierOf(named("Daymar"), byId)).toBeUndefined();
    expect(carrierOf(named("HUR L1"), byId)).toBeUndefined();
    // Markers round the equator turn with their body; the pole markers do not.
    const all = withMarkers(stanton.bodies);
    const allById = new Map(all.map((b) => [b.id, b]));
    expect(carrierOf(named("Hurston OM-5", all), allById)?.name).toBe("Hurston");
    expect(carrierOf(named("Hurston OM-1", all), allById)).toBeUndefined();
  });

  it("puts each low station over its city", () => {
    const over = (station: string, city: string) => {
      const a = named(station).local!;
      const b = named(city).local!;
      const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
      return (Math.acos(cos) * 180) / Math.PI;
    };
    expect(over("Everus Harbor", "Lorville")).toBeLessThan(20);
    expect(over("Port Tressler", "New Babbage")).toBeLessThan(20);
  });
});

describe("turned", () => {
  const microTech = named("microTech");

  it("leaves everything alone at no turn", () => {
    expect(turned(stanton.bodies, {})).toBe(stanton.bodies);
    expect(turned(stanton.bodies, { [microTech.id]: 360 })).toBe(stanton.bodies);
  });

  it("carries a station round its planet and nothing else", () => {
    const moved = turned(stanton.bodies, { [microTech.id]: 90 });
    const before = named("Port Tressler");
    const after = named("Port Tressler", moved);
    expect(distance(after.pos, microTech.pos)).toBeCloseTo(distance(before.pos, microTech.pos), 0);
    expect(after.pos[2]).toBeCloseTo(before.pos[2], 0);
    expect(distance(after.pos, before.pos)).toBeGreaterThan(1_000_000);
    expect(named("microTech", moved).pos).toEqual(microTech.pos);
    expect(named("Everus Harbor", moved).pos).toEqual(named("Everus Harbor").pos);
    // A city stays on its planet's centre, which is how it is planned.
    expect(named("New Babbage", moved).pos).toEqual(microTech.pos);
  });

  it("turns a quarter in a quarter of the period", () => {
    expect(turnIn(microTech, (microTech.spin! * 3600) / 4)).toBeCloseTo(90, 6);
    expect(rotateZ([1, 0, 5], 90)[1]).toBeCloseTo(1, 9);
    // Port Tressler: about 20 km a minute.
    expect(turnSpeed(named("Port Tressler"), microTech) * 60).toBeGreaterThan(19_000);
    expect(turnSpeed(named("Port Tressler"), microTech) * 60).toBeLessThan(21_000);
  });

  it("reads the turn back from a position at the place", () => {
    const moved = turned(stanton.bodies, { [microTech.id]: 137 });
    const at = named("Port Tressler", moved).pos;
    expect(turnFrom(at, named("Port Tressler"), microTech)).toBeCloseTo(137, 3);
  });

  it("carries the equatorial markers round and leaves the poles", () => {
    const all = withMarkers(stanton.bodies);
    const hurston = named("Hurston");
    const moved = turned(all, { [hurston.id]: 90 });
    const r = markerRadius(hurston);
    expect(distance(named("Hurston OM-5", moved).pos, [hurston.pos[0], hurston.pos[1] + r, hurston.pos[2]])).toBeLessThan(1);
    expect(named("Hurston OM-1", moved).pos).toEqual(named("Hurston OM-1", all).pos);
    expect(turned(all, { [hurston.id]: 0 })).toBe(all);
  });

  it("changes which way a route comes in, and whether a planet is in the way", () => {
    const bodies = (degrees: number) => turned(withMarkers(stanton.bodies), { [microTech.id]: degrees });
    const plan = (degrees: number) =>
      solvePlan({
        bodies: bodies(degrees),
        originIds: [named("Crusader").id],
        destIds: [named("Port Tressler").id],
        spread: "auto",
        drift: 50_000,
        radius: 20_000,
        placement: 0.5,
      })[0];
    // Crusader is outside microTech's adoption radius, so every turn the jump stops on
    // microTech's arrival sphere first. Port Tressler sits at high latitude, so from
    // that sphere microTech is always in the way of the last hop, but which marker
    // the route goes round by changes with the turn.
    const after = new Set<string>();
    for (let d = 0; d < 360; d += 15) {
      const via = plan(d).routes[0].via ?? [];
      expect(via[0]?.id).toBe(microTech.id);
      after.add(via.slice(1).map((v) => v.name).join(" › "));
    }
    expect([...after].every((s) => s.startsWith("microTech OM-"))).toBe(true);
    expect(after.size).toBeGreaterThan(1);
  });
});

describe("nearestMarker", () => {
  const all = withMarkers(stanton.bodies);

  it("gives a high-latitude city its pole marker", () => {
    expect(nearestMarker(named("New Babbage"), named("microTech"), all)?.name).toBe("microTech OM-1");
  });

  it("gives a low-latitude city one of the four markers round the equator, for the whole turn", () => {
    const name = nearestMarker(named("Area18"), named("ArcCorp"), all)?.name;
    expect(["ArcCorp OM-3", "ArcCorp OM-4", "ArcCorp OM-5", "ArcCorp OM-6"]).toContain(name);
    // The marker turns with the city, so the turn does not change the answer.
    const moved = turned(all, { [named("ArcCorp").id]: 137 });
    expect(nearestMarker(named("Area18", moved), named("ArcCorp", moved), moved)?.name).toBe(name);
  });

  it("has nothing to say without markers", () => {
    expect(nearestMarker(named("Area18"), named("ArcCorp"), stanton.bodies)).toBeUndefined();
  });
});

describe("hostOf", () => {
  it("finds the rotating zone a point sits in, the smallest when several reach", () => {
    const magda = named("Magda");
    // Where a jump to Magda ends: inside Magda's own rotating zone.
    const onSphere: Vec3 = [magda.pos[0] + (magda.arrival ?? 0), magda.pos[1], magda.pos[2]];
    expect(hostOf(onSphere, stanton.bodies)?.id).toBe("Stanton1c");
    expect(hostOf(named("HUR L1").pos, stanton.bodies)).toBeUndefined();
  });
});

describe("holdWindow", () => {
  it("measures how long cover lasts either side of now", () => {
    const cover = (t: number) => (t > -60 && t < 120 ? 1 : 0);
    expect(holdWindow(cover, 0.98, 10, 3600)).toEqual({ before: 50, after: 110 });
  });

  it("stops at the limit when cover never drops", () => {
    expect(holdWindow(() => 1, 0.98, 10, 600)).toEqual({ before: 600, after: 600 });
  });
});

describe("turn fixes in a link", () => {
  it("round-trips a fix off the clock, to a hundredth of a degree, dropping empty and bad entries", () => {
    const state = { ...DEFAULT_STATE, turnFix: { Stanton4: 1.234, Stanton1: -0.056, Stanton2: 0.001, Stanton3: 359 } };
    expect(decodeState(encodeState(state)).turnFix).toEqual({ Stanton4: 1.23, Stanton1: -0.06, Stanton3: -1 });
    expect(decodeState("tf=Stanton4:abc,:40,Stanton1:400,Stanton2:0").turnFix).toEqual({});
    expect(encodeState(DEFAULT_STATE)).not.toContain("tf=");
  });

  it("does not read the angles old links and saved plans pinned a body at", () => {
    // Those were right only when set; the clock is used instead.
    expect(decodeState("t=Stanton4:137.3").turnFix).toEqual({});
    expect(sanitizeState({ ...DEFAULT_STATE, turns: { Stanton4: 45 } }).turnFix).toEqual({});
  });

  it("survives a saved plan", () => {
    expect(sanitizeState({ ...DEFAULT_STATE, turnFix: { Stanton4: 0.5, bad: "x" } }).turnFix).toEqual({ Stanton4: 0.5 });
    expect(sanitizeState({ ...DEFAULT_STATE, turnFix: "nope" }).turnFix).toEqual({});
  });

  it("keeps a fix turning with the clock, so a plan opened later is still right", () => {
    const hurston = named("Hurston");
    const set = Date.parse("2026-12-23T22:00:00Z");
    // A reading puts Hurston 0.3 deg past the clock.
    const read = clockTurn(hurston, set)! + 0.3;
    const fix = fixFor(read, clockTurn(hurston, set));
    expect(fix).toBeCloseTo(0.3, 9);
    // An hour later the body has turned on; the fix rides along.
    const later = set + 3_600_000;
    const turns = withFix(clockTurns(stanton.bodies, later), { [hurston.id]: fix });
    expect(turns[hurston.id]).toBeCloseTo((clockTurn(hurston, later)! + 0.3) % 360, 9);
    // Bodies with no fix follow the clock; a body with no clock takes its fix as the angle.
    expect(turns.Stanton2).toBe(clockTurn(named("Crusader"), later));
    expect(withFix({}, { NoClock: -20 }).NoClock).toBe(340);
    expect(fixFor(359.9, 0.1)).toBeCloseTo(-0.2, 9);
  });
});

describe("perchOf", () => {
  it("says how high a low station sits and at what latitude", () => {
    const perch = perchOf(named("Port Tressler"), named("microTech"))!;
    expect(perch.latitude).toBeGreaterThan(40);
    expect(perch.latitude).toBeLessThan(50);
    // About 126 km over a 1,000 km planet.
    expect(perch.height / 1000).toBeCloseTo(126, 0);
    // Which is why its path, seen from over the pole, falls inside the planet's outline.
    const local = named("Port Tressler").local!;
    expect(Math.hypot(local[0], local[1])).toBeLessThan(named("microTech").radius!);
  });

  it("puts a city on the ground", () => {
    const perch = perchOf(named("Lorville"), named("Hurston"))!;
    expect(perch.height).toBe(0);
    expect(Math.round(perch.latitude)).toBe(35);
  });
});

/**
 * Readings the pilot logged in game with /showlocation (see
 * docs/snares/research/qt-field-samples.md). The turns were fitted from these
 * same marker stops, so the first check is partly circular; the station next
 * to each stop, placed by the same turn, is the independent one.
 */
describe("field readings", () => {
  interface Reading {
    id: string;
    system: string;
    pos: Vec3;
    targetId?: string;
    targetPlacedByTurnDeg?: number;
    secondsSinceFirstLoggedRow: number;
  }
  const samples = JSON.parse(fs.readFileSync(new URL("./fieldSamples.json", import.meta.url), "utf-8")) as { readings: Reading[] };
  const reading = new Map(samples.readings.map((r) => [r.id, r]));
  const at = (id: string) => reading.get(id)!;
  const all = withMarkers(stanton.bodies);
  const place = (bodies: Body[], id: string) => bodies.find((b) => b.id === id)!;

  it("finds a jump to an equatorial marker stopping at the marker as its body turns it", () => {
    for (const [id, marker, body] of [
      ["F2", "Stanton1_OM5", "Stanton1"],
      ["F3", "Stanton1_OM4", "Stanton1"],
      ["G2", "Stanton1_OM6", "Stanton1"],
      ["K2", "Stanton2_OM5", "Stanton2"],
    ] as const) {
      const r = at(id);
      expect(r.targetId).toBe(marker);
      const moved = turned(all, { [body]: r.targetPlacedByTurnDeg! });
      // A stop is about 1 km short of the marker and about 1 km to the side (measured 250 to 2,035 m).
      expect(distance(r.pos, place(moved, marker).pos)).toBeLessThan(2_500);
      expect(distance(r.pos, place(all, marker).pos)).toBeGreaterThan(1_000_000);
    }
  });

  it("finds a pole marker where it is at any turn", () => {
    const r = at("log-172754");
    expect(r.targetId).toBe("Stanton1_OM1");
    for (const degrees of [0, 90, 200, r.targetPlacedByTurnDeg!]) {
      expect(distance(r.pos, place(turned(all, { Stanton1: degrees }), "Stanton1_OM1").pos)).toBeLessThan(2_500);
    }
  });

  it("puts the station next to each stop with the same turn", () => {
    for (const [stop, next, body, station] of [
      ["F3", "F4", "Stanton1", "RR_HUR_LEO"],
      ["K2", "K3", "Stanton2", "RR_CRU_LEO"],
    ] as const) {
      const host = place(stanton.bodies, body);
      const seconds = at(next).secondsSinceFirstLoggedRow - at(stop).secondsSinceFirstLoggedRow;
      const moved = turned(stanton.bodies, { [body]: at(stop).targetPlacedByTurnDeg! + turnIn(host, seconds) });
      // A jump to a station drops out at its 24 km arrival radius.
      expect(Math.abs(distance(at(next).pos, place(moved, station).pos) - 24_000)).toBeLessThan(1_500);
    }
  });

  it("carries a ship parked inside a rotating zone round with the body", () => {
    for (const [from, to, body] of [
      ["M3", "O1", "Stanton1c"],
      ["O2", "O3", "Stanton1"],
      ["O2", "O4", "Stanton1"],
      ["log-172808", "log-172819", "Stanton1a"],
    ] as const) {
      const a = at(from);
      const b = at(to);
      const host = hostOf(a.pos, stanton.bodies);
      expect(host?.id).toBe(body);
      const seconds = b.secondsSinceFirstLoggedRow - a.secondsSinceFirstLoggedRow;
      const speed = (2 * Math.PI * Math.hypot(a.pos[0] - host!.pos[0], a.pos[1] - host!.pos[1])) / (host!.spin! * 3600);
      // The log keeps whole seconds, so allow a second and a half of the turn (measured 59 to 736 m).
      expect(distance(carried(a.pos, host!, seconds), b.pos)).toBeLessThan(1.5 * speed);
    }
  });
});

describe("turnMiss: a reading to set the turn from", () => {
  // Field readings (docs/snares/research/qt-field-samples.md). F4, O2 and K3 were taken at the end of a jump
  // to the station, 24 km out; G1 parked 2.5 km from Everus Harbor, 405 s after F4.
  const F4: Vec3 = [12851495944.115475, 94434.770165, 482707.556209];
  const O2: Vec3 = [12849492929.726416, 397954.619618, 496593.266649];
  const K3: Vec3 = [-18962518602.34387, -2671001672.900095, 5548655.221154];
  const G1: Vec3 = [12851429215.260344, 364573.876105, 494900.805343];
  const hurston = named("Hurston");
  const everus = named("Everus Harbor");

  it("turns away the readings taken at a jump's end", () => {
    expect(turnMiss(F4, everus, hurston)).toBeCloseTo(15_355, -1);
    expect(turnMiss(O2, everus, hurston)).toBeCloseTo(6_700, -2);
    expect(turnMiss(K3, named("Seraphim Station"), named("Crusader"))).toBeCloseTo(22_483, -1);
    for (const at of [F4, O2]) expect(turnMiss(at, everus, hurston)).toBeGreaterThan(4_000);
  });

  it("keeps one taken close in", () => {
    expect(turnMiss(G1, everus, hurston)).toBeCloseTo(2_456, -1);
    expect(turnMiss(G1, everus, hurston)).toBeLessThan(4_000);
  });

  it("is about 0 at the place for any turn", () => {
    const moved = turned(stanton.bodies, { [hurston.id]: 211 });
    expect(turnMiss(named("Everus Harbor", moved).pos, everus, hurston)).toBeLessThan(1);
  });

  it("sizes the error it keeps out: a jump-end turn is about 1 degree off", () => {
    const gap = turnFrom(F4, everus, hurston)! - (turnFrom(G1, everus, hurston)! - turnIn(hurston, 405));
    expect(gap).toBeGreaterThan(0.9);
    expect(gap).toBeLessThan(1.1);
  });
});

describe("turn clock", () => {
  // Jump stops logged in game on 2026-12-23 (local time UTC-6): time, marker, position.
  const stops: [string, string, Vec3][] = [
    ["2026-12-23T16:11:35-06:00", "Hurston OM-5", [12849690402.30747, 1215130.941022, 875.069985]],
    ["2026-12-23T16:19:07-06:00", "Hurston OM-6", [12851565350.739704, -913807.047383, -337.156168]],
    ["2026-12-23T17:01:34-06:00", "Crusader OM-5", [-18960411008.241016, -2675486272.921539, -61.795573]],
    ["2026-12-23T17:28:26-06:00", "Arial OM-6", [12892851253.912981, -31004687.859039, -953.476795]],
    ["2026-12-23T17:30:11-06:00", "Arial OM-4", [12892196543.899939, -31313787.541639, 1001.44754]],
    ["2026-12-23T17:35:45-06:00", "Aberdeen OM-6", [12905465692.485638, 41233722.07582, -29.494568]],
  ];

  it.each(stops)("puts %s %s where the ship stopped for it", (time, marker, at) => {
    const all = turned(withMarkers(stanton.bodies), clockTurns(stanton.bodies, Date.parse(time)));
    const found = named(marker, all);
    // A stop is 1,414 m from its marker; the reading is taken a few seconds later, the ship carried
    // with the body meanwhile (which keeps it beside the marker), and the clock is good to about 0.1 deg.
    expect(distance(at, found.pos)).toBeGreaterThan(500);
    expect(distance(at, found.pos)).toBeLessThan(3_000);
    // Unturned, the same marker is nowhere near.
    expect(distance(at, named(marker, withMarkers(stanton.bodies)).pos)).toBeGreaterThan(300_000);
  });

  it("puts the Arial laps and Aberdeen OM-6 (Q7 to T3 in the samples) where the ship stopped", () => {
    const samples = JSON.parse(fs.readFileSync(new URL("./fieldSamples.json", import.meta.url), "utf-8")) as {
      readings: { id: string; time: string; pos: Vec3; role: string; targetId: string | null }[];
    };
    const ids = ["Q7", "R2", "R4", "R6", "S1", "S2", "S3", "S4", "T3"];
    for (const id of ids) {
      const r = samples.readings.find((x) => x.id === id)!;
      expect(r.role, id).toBe("end");
      const all = turned(withMarkers(stanton.bodies), clockTurns(stanton.bodies, Date.parse(r.time)));
      const marker = all.find((b) => b.id === r.targetId)!;
      // Measured 966 to 1,411 m: the clock is good to about 0.1 deg, 0.9 km on Arial's marker ring.
      expect(distance(r.pos, marker.pos), id).toBeGreaterThan(500);
      expect(distance(r.pos, marker.pos), id).toBeLessThan(2_000);
    }
  });

  it("turns once per period and has an offset for every turning body", () => {
    const hurston = named("Hurston");
    const t = Date.parse("2026-12-23T22:00:00Z");
    const a = clockTurn(hurston, t)!;
    expect(clockTurn(hurston, t + hurston.spin! * 3_600_000)).toBeCloseTo(a, 6);
    const quarter = clockTurn(hurston, t + (hurston.spin! * 3_600_000) / 4)!;
    expect((((quarter - a) % 360) + 360) % 360).toBeCloseTo(90, 6);
    for (const system of universe.systems) {
      for (const b of system.bodies) if (b.spin) expect(clockTurn(b, t), b.name).toBeDefined();
    }
    expect(clockTurn(named("Port Tressler"), t)).toBeUndefined();
  });
});
