import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { timeToReach, travelTime, speedAt } from "./kinematics";
import {
  easeFactor,
  flyOut,
  groupOf,
  isBig,
  anchorWeights,
  approaches,
  bestCatches,
  disabledBy,
  effectiveArrival,
  evaluateFor,
  evaluateLeg,
  GREEN_ZONE,
  jammedAt,
  monitoredAt,
  nearestArmistice,
  obstructions,
  scanTargets,
  solvePlan,
  spreadOf,
  weightOf,
} from "./plan";
import { decodeState, DEFAULT_STATE, encodeState } from "./share";
import { parseShowLocation } from "../../shared/position/parse.ts";
import type { Body, QuantumDrive, Universe } from "./types";
import { distance } from "./vec";

const universe = JSON.parse(fs.readFileSync(new URL("../../../public/snares/universe.json", import.meta.url), "utf-8")) as Universe;
const stanton = universe.systems.find((s) => s.name === "Stanton")!;
const named = (name: string) => stanton.bodies.find((b) => b.name === name)!;
const base = { bodies: stanton.bodies, spread: "auto" as const, drift: 50_000, radius: 20_000, placement: 0.5 };

describe("baked data", () => {
  it("places the Stanton planets where the game does", () => {
    expect(named("Hurston").pos[0]).toBeCloseTo(12_850_457_093, -3);
    expect(distance(named("Crusader").pos, [0, 0, 0]) / 1e9).toBeCloseTo(19.15, 1);
    expect(named("Hurston").arrival).toBe(1_050_000);
  });

  it("has the three systems, a snare and drives", () => {
    expect(universe.systems.map((s) => s.name).sort()).toEqual(["Nyx", "Pyro", "Stanton"]);
    expect(universe.interdictors[0]).toMatchObject({ name: "RSI Mantis", snareRadius: 20000, dampenRange: 12000 });
    // Every other interdictor in the game is a dampener with no snare.
    expect(universe.interdictors.length).toBeGreaterThan(3);
    expect(universe.interdictors.slice(1).every((i) => i.snareRadius === 0 && i.dampenRange > 0)).toBe(true);
    expect(universe.drives.length).toBeGreaterThan(20);
  });
});

describe("solvePlan", () => {
  it("covers a real three-origin route in full", () => {
    const [leg] = solvePlan({
      ...base,
      originIds: [named("Hurston").id, named("Crusader").id, named("microTech").id],
      destIds: [named("ARC L1").id],
    });
    expect(leg.routes).toHaveLength(3);
    expect(leg.corridor.feasible).toBe(true);
    expect(leg.evaluation.coverage).toBe(1);
    expect(leg.evaluation.margin).toBeGreaterThan(0);
    expect(leg.distance).toBeGreaterThan(leg.corridor.minDistance);
    expect(leg.distance).toBeLessThan(leg.corridor.maxDistance);
    expect(distance(leg.snare, leg.dest.pos)).toBeCloseTo(leg.distance, 0);
  });

  it("falls back to the best partial cover when routes come from opposite sides", () => {
    const [leg] = solvePlan({
      ...base,
      originIds: [named("Hurston").id, named("microTech").id, named("ARC L1").id],
      destIds: [named("ArcCorp").id],
    });
    expect(leg.corridor.feasible).toBe(false);
    expect(leg.evaluation.coverage).toBeGreaterThan(0);
    expect(leg.evaluation.coverage).toBeLessThan(1);
  });

  it("drops an origin that is also the destination", () => {
    const [leg] = solvePlan({ ...base, originIds: [named("Hurston").id, named("ArcCorp").id], destIds: [named("ArcCorp").id] });
    expect(leg.routes.map((r) => r.label)).toEqual(["Hurston"]);
  });

  it("starts a route change leg from the previous arrival sphere", () => {
    const legs = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [named("CRU L1").id, named("Crusader").id] });
    expect(legs).toHaveLength(2);
    const second = legs[1].routes[0];
    expect(distance(second.origin, named("CRU L1").pos)).toBeCloseTo(named("CRU L1").arrival ?? 20000, 0);
    expect(second.spread).toBe(50_000);
    // The drop-out point is on Hurston's side of the waypoint.
    expect(distance(second.origin, named("Hurston").pos)).toBeLessThan(distance(named("CRU L1").pos, named("Hurston").pos));
  });

  it("treats a city as the planet it is on", () => {
    const lorville = named("Lorville");
    expect(lorville).toMatchObject({ kind: "city", on: named("Hurston").id, pos: named("Hurston").pos });
    expect(spreadOf(lorville, "auto")).toBe(1_050_000);

    // ARC L1 itself: a jump to its station would stop at the point first, which is not what this is about.
    const dest = named("ARC L1").id;
    const [city] = solvePlan({ ...base, originIds: [lorville.id], destIds: [dest] });
    const [planet] = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [dest] });
    expect(city.snare).toEqual(planet.snare);
    expect(city.blocked).toEqual([]);

    // The city and its own planet are one route; a city on the destination's body is none.
    const [both] = solvePlan({ ...base, originIds: [lorville.id, named("Hurston").id], destIds: [dest] });
    expect(both.routes.map((r) => r.label)).toEqual(["Lorville"]);
    const [toCity] = solvePlan({ ...base, originIds: [named("Hurston").id, named("Crusader").id], destIds: [lorville.id] });
    expect(toCity.routes.map((r) => r.label)).toEqual(["Crusader"]);
    expect(toCity.corridor.minDistance).toBe(1_050_000 + 20_000);
  });

  it("returns nothing without both ends", () => {
    expect(solvePlan({ ...base, originIds: [], destIds: [named("ArcCorp").id] })).toEqual([]);
    expect(solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [] })).toEqual([]);
  });
});

describe("spread and obstruction", () => {
  it("spreads a planet by its arrival radius and a station by a little", () => {
    expect(spreadOf(named("Hurston"), "auto")).toBe(1_050_000);
    expect(spreadOf(named("Everus Harbor"), "auto")).toBe(10_000);
    expect(spreadOf(named("Hurston"), "exact")).toBe(0);
    expect(spreadOf(named("Hurston"), 5000)).toBe(5000);
  });

  it("flags a line through the star and not one beside it", () => {
    const star = stanton.bodies.find((b) => b.kind === "star")!;
    const through = obstructions(named("Hurston").pos, named("HUR L3").pos, stanton.bodies, new Set());
    expect(through.map((b) => b.id)).toContain(star.id);
    expect(obstructions(named("Hurston").pos, named("HUR L1").pos, stanton.bodies, new Set())).toEqual([]);
  });
});

describe("approaches", () => {
  it("finds the route a point lies on", () => {
    const a = named("Hurston");
    const b = named("ARC-L1 Wide Forest Station");
    const mid = a.pos.map((v, i) => v + (b.pos[i] - v) * 0.9) as unknown as Body["pos"];
    const [best] = approaches(mid, stanton.bodies, { limit: 3 });
    expect(best.miss).toBeLessThan(1000);
    expect(best.remaining).toBeGreaterThan(0);
  });

  it("only offers markers a pilot can select, unless the start is given", () => {
    const target = named("ARC-L1 Wide Forest Station").pos.map((v, i) => v + (i === 0 ? 5e7 : 0)) as unknown as Body["pos"];
    for (const a of approaches(target, stanton.bodies, { limit: 8 })) {
      expect(a.from.hidden || a.to.hidden).toBeFalsy();
      expect([a.from.kind, a.to.kind]).not.toContain("asteroid");
    }
    const hidden = named("ARC L2");
    const fromHidden = approaches(target, stanton.bodies, { from: hidden, limit: 3 });
    expect(fromHidden.every((a) => a.from.id === hidden.id)).toBe(true);
  });
});

describe("approaches and stop-overs", () => {
  const crusader = named("Crusader");
  const station = named("HUR-L1 Green Glade Station");
  const point = named("HUR L1");
  const toward = (a: Body["pos"], b: Body["pos"], back: number) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return a.map((v, i) => v + ((b[i] - v) * (d - back)) / d) as unknown as Body["pos"];
  };

  it("does not offer the straight line to a station the jump reaches by way of its Lagrange point", () => {
    // 2 Mm short of the station on the straight line from Crusader: no ship flies that line.
    const spot = toward(crusader.pos, station.pos, 2_000_000);
    const found = approaches(spot, stanton.bodies, { from: crusader, limit: 1000 });
    const direct = found.find((a) => a.to.id === station.id && !a.via);
    expect(direct).toBeUndefined();
    // What is offered for the station is a run really flown, and none of them passes the spot.
    for (const a of found.filter((x) => x.to.id === station.id)) {
      expect(a.via?.id).toBe(point.id);
      expect(a.miss).toBeGreaterThan(100_000);
    }
  });

  it("offers a spot on the run from the point to the station as the second run", () => {
    const at = toward(point.pos, crusader.pos, Math.hypot(...point.pos.map((v, i) => v - crusader.pos[i])) - 1_000);
    const spot = toward(at, station.pos, 2_000_000);
    const [best] = approaches(spot, stanton.bodies, { from: crusader, limit: 1 });
    expect(best.to.id).toBe(station.id);
    expect(best.via?.id).toBe(point.id);
    expect(best.after).toBe(true);
    expect(best.miss).toBeLessThan(1);
    expect(best.remaining).toBeCloseTo(2_000_000, -1);
    // The run starts on the point's arrival sphere, 1 km out, on Crusader's side.
    expect(Math.hypot(...best.line[0].map((v, i) => v - point.pos[i]))).toBeCloseTo(1_000, 0);
  });

  it("goes direct from inside the stop-over's adoption radius", () => {
    const magda = named("Magda");
    const harbor = named("Everus Harbor");
    const spot = toward(magda.pos, harbor.pos, 10_000_000);
    const found = approaches(spot, stanton.bodies, { from: magda, limit: 40 });
    const line = found.find((a) => a.to.id === harbor.id)!;
    expect(line.via).toBeUndefined();
    expect(line.miss).toBeLessThan(1);
  });

  it("flies out along the line to the stop-over, not to the station behind it", () => {
    // A spot on the line Crusader to HUR L1, which is where a jump to the station really goes.
    const spot = toward(crusader.pos, point.pos, 20_000_000_000);
    const out = flyOut(spot, crusader, stanton.bodies)!;
    // The point is hidden on the star map, so the station names the line.
    expect(point.hidden).toBe(true);
    expect(out.toward.id).toBe(station.id);
    expect(out.via?.id).toBe(point.id);
    expect(out.miss).toBeLessThan(1);
  });
});

describe("dampen mode", () => {
  const dampen = { ...base, mode: "dampen" as const, dampenRange: 4000 };

  it("sits on the drop-out point of a single route", () => {
    const dest = named("ARC-L1 Wide Forest Station");
    const [leg] = solvePlan({ ...dampen, spread: "exact", originIds: [named("Hurston").id], destIds: [dest.id] });
    expect(leg.mode).toBe("dampen");
    expect(leg.distance).toBeCloseTo(24_000, 0);
    expect(distance(leg.snare, leg.drops[0].point)).toBeLessThan(1);
    expect(leg.evaluation.coverage).toBe(1);
    // The spot is on Hurston's side of the station.
    expect(distance(leg.snare, named("Hurston").pos)).toBeLessThan(distance(dest.pos, named("Hurston").pos));
  });

  it("holds two close drop-out points from between them, and not two far ones", () => {
    // A station reached directly: a jump to ARC-L1 stops at its Lagrange point first,
    // so every far start drops out on the same line.
    const dest = named("MIC-L1 Shallow Frontier Station");
    const near = solvePlan({
      ...dampen,
      spread: "exact",
      originIds: [named("Hurston").id, named("HUR-L1 Green Glade Station").id],
      destIds: [dest.id],
    })[0];
    expect(near.corridor.feasible).toBe(true);
    expect(near.evaluation.routes[0].offset).toBeCloseTo(near.evaluation.routes[1].offset, 0);

    const far = solvePlan({
      ...dampen,
      spread: "exact",
      originIds: [named("Hurston").id, named("Crusader").id, named("microTech").id],
      destIds: [dest.id],
    })[0];
    expect(far.corridor.feasible).toBe(false);
    expect(far.evaluation.coverage).toBeGreaterThan(0);
    expect(far.evaluation.coverage).toBeLessThan(1);
  });

  it("is reached by simply finishing the jump from the last stop", () => {
    const dest = named("ARC-L1 Wide Forest Station");
    const [leg] = solvePlan({ ...dampen, spread: "exact", originIds: [named("Hurston").id], destIds: [dest.id] });
    // From Hurston the jump stops at ARC L1 first; the last run is from there.
    expect(leg.routes[0].via?.map((v) => v.id)).toEqual([named("ARC L1").id]);
    const [best] = approaches(leg.snare, stanton.bodies, { from: named("ARC L1"), limit: 1 });
    expect(best.to.id).toBe(dest.id);
    expect(best.miss).toBeLessThan(100);
    expect(best.remaining).toBeCloseTo(24_000, -2);
  });

  it("reaches more with a longer range", () => {
    const plan = { ...dampen, spread: "exact" as const, originIds: [named("Hurston").id, named("microTech").id], destIds: [named("ARC-L1 Wide Forest Station").id] };
    const short = solvePlan({ ...plan, dampenRange: 4000 })[0];
    const long = solvePlan({ ...plan, dampenRange: 12000 })[0];
    expect(long.evaluation.coverage).toBeGreaterThanOrEqual(short.evaluation.coverage);
    expect(long.evaluation.margin).toBeGreaterThan(short.evaluation.margin);
  });
});

describe("bestCatches", () => {
  const dest = named("ARC-L1 Wide Forest Station");
  const catches = bestCatches(stanton.bodies, dest, { radius: 20_000, spread: "auto" });

  it("returns groups a single position really covers in full, heaviest first", () => {
    expect(catches.length).toBeGreaterThan(0);
    const weights = new Map(stanton.bodies.map((b) => [b.id, b.weight ?? 1]));
    for (let i = 0; i < catches.length; i++) {
      const sum = catches[i].originIds.reduce((total, id) => total + weights.get(id)!, 0);
      expect(catches[i].score).toBeCloseTo(sum, 6);
      if (i > 0) expect(catches[i].score).toBeLessThanOrEqual(catches[i - 1].score);
    }
    for (const group of catches) {
      const [leg] = solvePlan({ ...base, originIds: group.originIds, destIds: [dest.id] });
      expect(leg.routes).toHaveLength(group.originIds.length);
      expect(leg.corridor.feasible).toBe(true);
      expect(leg.evaluation.coverage).toBe(1);
      expect(leg.blocked).toEqual([]);
    }
  });

  it("beats a hand-picked single origin and offers only real markers", () => {
    expect(catches[0].originIds.length).toBeGreaterThan(1);
    const byId = new Map(stanton.bodies.map((b) => [b.id, b]));
    for (const id of catches.flatMap((c) => c.originIds)) {
      const body = byId.get(id)!;
      expect(body.hidden || body.on || body.kind === "star").toBeFalsy();
    }
  });

  it("does not list a group that sits inside a bigger one", () => {
    for (let i = 0; i < catches.length; i++) {
      for (let j = 0; j < i; j++) {
        expect(catches[i].originIds.every((id) => catches[j].originIds.includes(id))).toBe(false);
      }
    }
  });
});

describe("bestCatches for a dampener", () => {
  // Reached directly: every far jump to ARC-L1 comes in from its Lagrange point, so one spot holds them all.
  const dest = named("MIC-L1 Shallow Frontier Station");
  const options = { radius: 20_000, spread: "auto" as const, mode: "dampen" as const, dampenRange: 12_000 };
  const holds = bestCatches(stanton.bodies, dest, options);

  it("returns groups one dampener position really holds", () => {
    expect(holds.length).toBeGreaterThan(0);
    expect(holds[0].originIds.length).toBeGreaterThan(1);
    for (const group of holds) {
      const [leg] = solvePlan({ ...base, mode: "dampen", dampenRange: 12_000, originIds: group.originIds, destIds: [dest.id] });
      expect(leg.corridor.feasible).toBe(true);
      expect(leg.evaluation.coverage).toBe(1);
      expect(group.margin).toBeGreaterThanOrEqual(0);
    }
  });

  it("holds fewer with a shorter range", () => {
    const short = bestCatches(stanton.bodies, dest, { ...options, dampenRange: 4_000 });
    expect(short[0].originIds.length).toBeLessThan(holds[0].originIds.length);
  });
});

describe("traffic weights", () => {
  it("tiers hot places over lesser ones over cold ones", () => {
    const w = (name: string) => named(name).weight!;
    // Hot: cities, refineries, full-service hubs, live gateways.
    expect(w("Hurston")).toBe(10);
    expect(w("Lorville")).toBe(10);
    expect(w("ARC-L1 Wide Forest Station")).toBe(9);
    expect(named("ARC-L1 Wide Forest Station").refinery).toBe(true);
    expect(w("Pyro Gateway")).toBe(9);
    expect(w("Everus Harbor")).toBe(8);
    expect(w("Grim HEX")).toBe(8);
    // Lesser.
    expect(w("ARC-L3 Modern Express Station")).toBe(4);
    expect(w("Daymar")).toBe(2);
    // Cold: a refinery does not rescue a gateway to nowhere.
    expect(named("Terra Gateway")).toMatchObject({ deadEnd: true, refinery: true, weight: 0.5 });
    expect(w("Stanton - Magnus Jump Point")).toBe(0.5);
    expect(w("Comm Array ST1-02")).toBe(0.25);
    expect(stanton.bodies.find((b) => b.kind === "asteroid")!.weight).toBe(0.25);
    expect(named("Nyx Gateway").deadEnd).toBeUndefined();

    // A planet with no city is not a hub.
    const pyro = universe.systems.find((s) => s.name === "Pyro")!;
    expect(pyro.bodies.find((b) => b.kind === "planet")!.weight).toBe(3);
    expect(pyro.bodies.find((b) => b.name === "Checkmate")!.weight).toBe(9);
  });

  it("ranks a few hubs over many comm arrays", () => {
    const [top] = bestCatches(stanton.bodies, named("ARC-L1 Wide Forest Station"), { radius: 20_000, spread: "auto" });
    const kinds = new Map(stanton.bodies.map((b) => [b.id, b]));
    expect(top.originIds.some((id) => (kinds.get(id)!.weight ?? 0) >= 6)).toBe(true);
  });
});

describe("armistice and monitored zones", () => {
  const station = named("ARC-L1 Wide Forest Station");
  // A station reached directly, for the scout: every far jump to ARC-L1 comes in from its Lagrange point.
  const direct = named("MIC-L1 Shallow Frontier Station");
  const pyro = universe.systems.find((s) => s.name === "Pyro")!;

  it("come from the game files", () => {
    expect(station.armistice).toBe(12_000);
    expect(station.monitored).toBe(50_000_000);
    expect(named("Comm Array ST1-02").monitored).toBe(50_000_000);
    expect(named("Comm Array ST1-02").armistice).toBeUndefined();
    // Grim HEX keeps the peace in its own space and reports to no one.
    expect(named("Grim HEX").armistice).toBe(12_000);
    expect(named("Grim HEX").monitored).toBeUndefined();
    // A planet's surface zones are not zones in space.
    expect(named("Hurston").armistice).toBeUndefined();
    // Pyro's stations have neither.
    expect(pyro.bodies.find((b) => b.name === "Checkmate")).toMatchObject({ kind: "station" });
    expect(pyro.bodies.find((b) => b.name === "Checkmate")!.armistice).toBeUndefined();
  });

  it("push the snare out so its sphere clears the armistice zone by the stand-off", () => {
    const plan = { ...base, placement: 0, originIds: [named("Hurston").id], destIds: [station.id] };
    const [close] = solvePlan({ ...plan, standoff: 0 });
    const [clear] = solvePlan({ ...plan, standoff: 60_000 });
    // No stand-off: the arrival radius (24 km) already clears the 12 km zone.
    expect(close.distance).toBeCloseTo(44_000, 0);
    expect(close.security.armistice).toMatchObject({ body: station });
    expect(close.security.armistice!.gap).toBeCloseTo(44_000 - 12_000 - 20_000, 0);
    expect(clear.distance).toBeCloseTo(12_000 + 60_000 + 20_000, 0);
    expect(clear.security.armistice!.gap).toBeCloseTo(60_000, 0);
    expect(effectiveArrival(station, 60_000)).toBe(72_000);
    expect(effectiveArrival(named("Hurston"), 60_000)).toBe(1_050_000);
  });

  it("report who is watching a position, or that nobody is", () => {
    const [leg] = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [station.id] });
    expect(leg.security.monitoredBy.map((b) => b.id)).toContain(station.id);
    expect(monitoredAt(named("Everus Harbor").pos, stanton.bodies).length).toBeGreaterThan(1);

    const checkmate = pyro.bodies.find((b) => b.name === "Checkmate")!;
    const origin = pyro.bodies.find((b) => b.kind === "planet")!;
    const [dark] = solvePlan({ ...base, bodies: pyro.bodies, originIds: [origin.id], destIds: [checkmate.id] });
    expect(dark.security.monitoredBy).toEqual([]);
    expect(nearestArmistice(dark.snare, 20_000, pyro.bodies)!.gap).toBeGreaterThan(1e6);
  });

  it("keep best-catch groups honest under a stand-off", () => {
    const wide = bestCatches(stanton.bodies, direct, { radius: 20_000, spread: "auto", standoff: 0 });
    const tight = bestCatches(stanton.bodies, direct, { radius: 20_000, spread: "auto", standoff: 200_000 });
    // Farther out the routes have spread more, so one spot holds fewer of them.
    expect(tight[0].originIds.length).toBeLessThan(wide[0].originIds.length);
    for (const group of tight) {
      const [leg] = solvePlan({ ...base, standoff: 200_000, originIds: group.originIds, destIds: [direct.id] });
      expect(leg.corridor.feasible).toBe(true);
      expect(leg.security.armistice!.gap).toBeGreaterThanOrEqual(200_000 - 1);
    }
  });
});

describe("hand-set weights", () => {
  // Reached directly: every far jump to ARC-L1 comes in from its Lagrange point, so one group holds them all.
  const dest = named("MIC-L1 Shallow Frontier Station");
  const options = { radius: 20_000, spread: "auto" as const };

  it("override the baked weight, for a place and for what sits on it", () => {
    expect(weightOf(named("Daymar"), { [named("Daymar").id]: 40 })).toBe(40);
    expect(weightOf(named("Daymar"), {})).toBe(2);
    // Set on the planet, read through its city; set on the city, folded onto the planet.
    expect(weightOf(named("Lorville"), { [named("Hurston").id]: 0 })).toBe(0);
    expect(anchorWeights(stanton.bodies, { [named("Lorville").id]: 50 })).toEqual({ [named("Hurston").id]: 50 });
  });

  it("pull an event location into the top group", () => {
    const plain = bestCatches(stanton.bodies, dest, options);
    // Somewhere the unweighted best group leaves out.
    const outsider = stanton.bodies.find(
      (b) => b.kind === "moon" && !plain[0].originIds.includes(b.id) && bestCatches(stanton.bodies, dest, { ...options, weights: { [b.id]: 1 } }).length > 0,
    )!;
    const boosted = bestCatches(stanton.bodies, dest, { ...options, weights: { [outsider.id]: 5000 } });
    expect(boosted[0].originIds).toContain(outsider.id);
    expect(boosted[0].score).toBeGreaterThan(5000);
  });

  it("zero out a place without breaking the search", () => {
    const hurston = named("Hurston").id;
    const muted = bestCatches(stanton.bodies, dest, { ...options, weights: { [hurston]: 0 } });
    const plain = bestCatches(stanton.bodies, dest, options);
    expect(muted.length).toBeGreaterThan(0);
    const withHurston = plain.find((c) => c.originIds.includes(hurston));
    const mutedSame = muted.find((c) => c.originIds.includes(hurston));
    if (withHurston && mutedSame) expect(mutedSame.score).toBeLessThan(withHurston.score);
  });
});

describe("scanTargets", () => {
  it("offers real destinations only", () => {
    const targets = scanTargets(stanton.bodies);
    expect(targets.map((b) => b.name)).toContain("Hurston");
    expect(targets.map((b) => b.name)).toContain("Everus Harbor");
    expect(targets.some((b) => b.hidden || b.on || b.kind === "asteroid" || b.kind === "star")).toBe(false);
  });
});

describe("kinematics", () => {
  const drive: QuantumDrive = { id: "d", name: "d", size: 1, grade: 1, speed: 2e8, accel1: 1e7, accel2: 3e7, spool: 4, cooldown: 8 };

  it("is monotonic and symmetric over a long trip", () => {
    const total = 2e10;
    const end = travelTime(total, drive);
    // Ramp 10 s each way covering 1e9 each, cruise 1.8e10 at 2e8 = 90 s.
    expect(end).toBeCloseTo(110, 6);
    expect(timeToReach(total / 2, total, drive)).toBeCloseTo(end / 2, 6);
    expect(timeToReach(1e9, total, drive)).toBeCloseTo(10, 6);
    expect(speedAt(total / 2, total, drive)).toBeCloseTo(2e8);
    expect(speedAt(0, total, drive)).toBe(0);
  });

  it("never reaches drive speed on a short hop", () => {
    const total = 2e8;
    // Mean acceleration 2e7 over each 1e8 half: 2 * sqrt(2 * 1e8 / 2e7).
    expect(travelTime(total, drive)).toBeCloseTo(2 * Math.sqrt(10), 6);
    expect(speedAt(total / 2, total, drive)).toBeLessThan(drive.speed);
  });
});

describe("showlocation", () => {
  it("reads labelled coordinates", () => {
    expect(parseShowLocation("Coordinates: x:12850457093.5 y:-1234.25 z:0.0")).toEqual([12850457093.5, -1234.25, 0]);
    expect(parseShowLocation("x=1 y=2 z=3")).toEqual([1, 2, 3]);
  });

  it("falls back to three bare numbers, and rejects less", () => {
    expect(parseShowLocation("-5.5, 6e3, 7")).toEqual([-5.5, 6000, 7]);
    expect(parseShowLocation("only 1 2")).toBeUndefined();
    expect(parseShowLocation("")).toBeUndefined();
  });
});

describe("share links", () => {
  it("round-trips a plan", () => {
    const state = {
      ...DEFAULT_STATE,
      channel: "ptu" as const,
      originIds: ["Stanton1", "Stanton2"],
      destIds: ["Stanton3_L1", "Stanton3"],
      spread: 50000 as const,
      drift: 75000,
      radius: 25000,
      placement: 0.25,
      activeLeg: 1,
      ship: "DRAK_Cutlass_Blue",
      mode: "dampen" as const,
      dampen: 4000,
      targetDrive: "QDRV_X",
      weights: { Stanton2b: 50, RR_HUR_LEO: 0 },
      standoff: 75000,
      careArmistice: false,
      careComms: false,
    };
    expect(decodeState(encodeState(state))).toEqual(state);
  });

  it("survives garbage", () => {
    expect(decodeState("#p=abc&r=-4&sp=wat&l=x")).toEqual(DEFAULT_STATE);
    expect(decodeState("")).toEqual(DEFAULT_STATE);
    expect(decodeState("ch=wat").channel).toBe("live");
  });

  it("leaves a live link without a channel", () => {
    expect(encodeState(DEFAULT_STATE)).not.toContain("ch=");
    expect(encodeState({ ...DEFAULT_STATE, channel: "ptu" })).toContain("ch=ptu");
  });
});

describe("jammer dead zones", () => {
  const base = { kind: "station" as const, parent: "star", arrival: 1000 };
  const array = { ...base, id: "array", name: "Comm Array", pos: [0, 0, 0] as [number, number, number], monitored: 50_000_000 };
  const outlaw = { ...base, id: "outlaw", name: "Outlaw Station", pos: [1_000_000, 0, 0] as [number, number, number], jammer: 35_000 };
  const bodies = [array, outlaw] as unknown as Body[];

  it("cancels monitoring inside the jammer and nowhere else", () => {
    expect(monitoredAt([1_020_000, 0, 0], bodies)).toEqual([]);
    expect(jammedAt([1_020_000, 0, 0], bodies).map((b) => b.id)).toEqual(["outlaw"]);
    expect(monitoredAt([1_040_000, 0, 0], bodies).map((b) => b.id)).toEqual(["array"]);
    expect(jammedAt([1_040_000, 0, 0], bodies)).toEqual([]);
  });
});

describe("ease of reach", () => {
  it("points the flight out at the marker whose line passes the spot", () => {
    // MIC-L1 is reached directly; a jump to ARC-L1 would come in from its Lagrange point.
    const [leg] = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: ["RR_MIC_L1"] });
    const out = flyOut(leg.snare, leg.dest, stanton.bodies)!;
    expect(out.toward.name).toBe("Hurston");
    expect(out.distance).toBeCloseTo(leg.distance, 0);
    expect(out.miss).toBeLessThan(1);
  });

  it("marks a spot down by the flight out to it", () => {
    expect(easeFactor(0, 50_000)).toBe(1);
    expect(easeFactor(50_000, 50_000)).toBe(0.5);
    expect(easeFactor(1e9, 0)).toBe(1);
    expect(easeFactor(Infinity, 50_000)).toBe(0);
  });
});

describe("narrowing the search", () => {
  it("keeps only the kinds of origin asked for", () => {
    const bodies = stanton.bodies;
    const byId = new Map(bodies.map((b) => [b.id, b]));
    const dest = byId.get("RR_ARC_L1")!;
    const options = { radius: 20_000, spread: "auto" as const };
    const planets = bestCatches(bodies, dest, { ...options, include: (b) => groupOf(b) === "planet" });
    expect(planets.length).toBeGreaterThan(0);
    for (const c of planets) for (const id of c.originIds) expect(byId.get(id)!.kind).toBe("planet");
    expect(bestCatches(bodies, dest, { ...options, include: () => false })).toEqual([]);
    const held = bestCatches(bodies, dest, { ...options, mode: "dampen", dampenRange: 12_000, include: (b) => groupOf(b) === "jump" });
    for (const c of held) for (const id of c.originIds) expect(byId.get(id)!.kind).toBe("jump");
  });
});

describe("green-zone cut-off (game files)", () => {
  it("is baked from the device: 30 km for the snare, 4 km for the dampener", () => {
    const mantis = universe.interdictors.find((i) => i.id === "RSI_Mantis")!;
    expect(mantis).toMatchObject({ snareGreenZone: 30_000, dampenGreenZone: 4_000, activationTime: 3, fireTime: 5 });
    expect(universe.interdictors.every((i) => i.snareGreenZone === GREEN_ZONE.snare && i.dampenGreenZone === GREEN_ZONE.dampen)).toBe(true);
  });

  it("keeps a snare 30 km clear of the destination's zone even with no stand-off", () => {
    const grim = named("Grim HEX");
    expect(grim.armistice).toBe(12_000);
    const [leg] = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [grim.id], placement: 0, standoff: 0 });
    expect(leg.distance).toBeGreaterThanOrEqual(42_000 - 1);
    expect(leg.security.disabledBy).toBeUndefined();
    // Without the cut-off the spot would be 38 km out, 26 km from the zone's edge.
    const [old] = solvePlan({ ...base, originIds: [named("Hurston").id], destIds: [grim.id], placement: 0, standoff: 0, greenZone: 0 });
    expect(old.distance).toBeCloseTo(38_000, 0);
  });

  it("names the zone that switches a device off", () => {
    const everus = named("Everus Harbor");
    const spot = [everus.pos[0], everus.pos[1], everus.pos[2] + everus.armistice! + 20_000] as [number, number, number];
    expect(disabledBy(spot, stanton.bodies, 30_000)?.id).toBe(everus.id);
    expect(disabledBy(spot, stanton.bodies, 4_000)).toBeUndefined();
  });

  it("does not move a plan made with the default stand-off", () => {
    for (const name of ["Everus Harbor", "Port Tressler", "ARC-L1 Wide Forest Station", "Grim HEX"]) {
      const plan = { ...base, originIds: [named("Hurston").id, named("microTech").id, named("ArcCorp").id], destIds: [named(name).id], standoff: 30_000 };
      const [withCut] = solvePlan(plan);
      const [without] = solvePlan({ ...plan, greenZone: 0 });
      expect(withCut.distance, name).toBe(without.distance);
    }
  });

  it("never flags a dampener on the drop points: every Stanton zone ends 6 km or more inside the arrival sphere", () => {
    const zones = stanton.bodies.filter((b) => b.armistice && !b.on);
    expect(zones).toHaveLength(24);
    for (const zone of zones) {
      expect(zone.arrival! - zone.armistice!, zone.name).toBeGreaterThanOrEqual(6_000);
      const origins = ["Hurston", "ArcCorp", "microTech", "Crusader"].map((n) => named(n).id);
      const [leg] = solvePlan({ ...base, originIds: origins, destIds: [zone.id], mode: "dampen", dampenRange: 12_000 });
      expect(leg.security.disabledBy, zone.name).toBeUndefined();
    }
  });
});

describe("evaluateFor: a fleet ship's device against a re-solved plan", () => {
  it("uses the ship's own reach, not the lead's the plan was solved with", () => {
    const [solved] = solvePlan({ ...base, originIds: [named("Hurston").id, named("microTech").id], destIds: [named("Port Tressler").id] });
    const ship = { ...solved, reach: 5_000, routes: solved.routes.slice(0, 1) };
    // A spot 10 km off the lead's: inside a 20 km net, outside a 5 km one.
    const side = Math.abs(solved.direction[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const d = solved.direction;
    const cross = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]];
    const n = Math.hypot(...cross);
    const spot = solved.snare.map((v, i) => v + (cross[i] / n) * 10_000) as [number, number, number];
    const lead = evaluateLeg({ ...solved, routes: solved.routes.slice(0, 1), drops: solved.drops.slice(0, 1) }, spot).coverage;
    const own = evaluateFor(ship, solved, spot).coverage;
    expect(own).toBe(evaluateLeg({ ...ship, drops: solved.drops.slice(0, 1) }, spot).coverage);
    expect(own).toBeLessThan(lead);
  });
});

describe("isBig", () => {
  const big = (name: string) => isBig(named(name), stanton.bodies);
  it("counts planets, Lagrange points, gateways and anywhere that trades or refines", () => {
    for (const name of ["Hurston", "CRU L2", "Pyro Gateway", "Terra Gateway", "Everus Harbor", "HUR-L1 Green Glade Station", "Grim HEX", "Wikelo Emporium Dasi Station", "Wikelo Emporium Kinga Station", "Wikelo Emporium Selo Station"]) expect(big(name), name).toBe(true);
  });
  it("counts a moon for the trading outposts on it, and leaves an empty one out", () => {
    expect(big("Daymar")).toBe(true);
    expect(big("Euterpe")).toBe(false);
  });
  it("leaves out comm arrays, platforms and bare asteroid bases", () => {
    for (const name of ["Comm Array ST1-02", "Attritus OLP", "Security Post Kareah"]) expect(big(name), name).toBe(false);
    expect(stanton.bodies.filter((b) => b.kind === "asteroid").some((b) => isBig(b, stanton.bodies))).toBe(false);
  });
});
