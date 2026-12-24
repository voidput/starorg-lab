import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { planFleet, type Device } from "./fleet";
import { withMarkers } from "./markers";
import { anchorWeights, bestCatches, catchDest, clearElsewhere, countsAsBig, isBig, solvePlan, tooShort, type Mode } from "./plan";
import { clockTurns, turned } from "./spin";
import type { Body, Universe } from "./types";

// Plans near an armistice zone the game switches devices off by, on the baked data.
const universe = JSON.parse(fs.readFileSync(new URL("../../../public/snares/universe.json", import.meta.url), "utf-8")) as Universe;
const at = (system: string, time: number): Body[] => {
  const raw = universe.systems.find((s) => s.name === system)!.bodies;
  return turned(withMarkers(raw), clockTurns(raw, time));
};
const NOON = Date.UTC(2026, 11, 23, 12);
const mantis: Device = { name: "Mantis", radius: 20_000, dampen: 12_000 };

const setup = { spread: "auto" as const, radius: 20_000, dampenRange: 12_000, standoff: 30_000 };
const plan = (bodies: Body[], originIds: string[], destId: string, placement = 0.6, mode: Mode = "snare") =>
  solvePlan({ ...setup, bodies, originIds, destIds: [destId], drift: 50_000, placement, mode })[0];
const catches = (bodies: Body[], dest: Body, placement = 0.6, mode: Mode = "snare") =>
  bestCatches(bodies, dest, { ...setup, mode, placement, include: (b) => isBig(b, bodies) });

describe("best catches beside another place's armistice zone", () => {
  it.each([["Pyro", "Stanton Gateway"], ["Pyro", "Nyx Gateway"], ["Stanton", "Pyro Gateway"]])("offers only working spots at %s's %s", (system, name) => {
    const bodies = at(system, NOON);
    const dest = catchDest(bodies.find((b) => b.name === name)!, bodies, setup.radius);
    for (const placement of [0, 0.6, 1]) {
      const list = catches(bodies, dest, placement);
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) {
        const leg = plan(bodies, c.originIds, dest.id, placement);
        expect(leg.security.disabledBy).toBeUndefined();
        expect(leg.evaluation.coverage).toBeCloseTo(1, 6);
      }
    }
  });
});

describe("a fleet whose lead is switched off", () => {
  const bodies = at("Pyro", NOON);
  const gateway = bodies.find((b) => b.name === "Stanton Gateway")!;
  const dest = catchDest(gateway, bodies, setup.radius);
  // A run from the gateway to its own jump point: the spot is right beside the gateway.
  const base = plan(bodies, [gateway.id], dest.id);

  it.each(["split", "hold", "backstop"] as const)("is not covered by adding a %s ship", (role) => {
    expect(base.security.disabledBy?.id).toBe(gateway.id);
    expect(base.evaluation.coverage).toBe(1);
    const fleet = planFleet(base, mantis, [{ role, device: mantis }], { bodies, placement: 0.6, standoff: 30_000 });
    expect(fleet.coverage).toBe(0);
    expect(clearElsewhere(base, bodies)).toBe(false);
  });

  it("splits routes whose shared spot is switched off between two ships that both work", () => {
    // Grown without the check on where the device works, as the planner did before: its spot is beside the gateway.
    const [group] = bestCatches(bodies, dest, { ...setup, placement: 0.6, greenZone: 0, include: (b) => isBig(b, bodies) });
    const lead = plan(bodies, group.originIds, dest.id);
    expect(lead.security.disabledBy?.id).toBe(gateway.id);
    const fleet = planFleet(lead, mantis, [{ role: "split", device: mantis }], { bodies, placement: 0.6, standoff: 30_000 });
    expect(fleet.ships.filter((s) => !s.idle && s.leg.security.disabledBy)).toEqual([]);
    expect(fleet.coverage).toBeGreaterThan(0.9);
  });
});

describe("a dampener at a station whose zone reaches near its arrival sphere", () => {
  it("sits outside the cut-off and still holds the whole group, all day", () => {
    for (let hour = 0; hour < 24; hour += 2) {
      const bodies = at("Stanton", Date.UTC(2026, 11, 23, hour, 20));
      const grim = bodies.find((b) => b.name === "Grim HEX")!;
      const [best] = catches(bodies, grim, 0.6, "dampen");
      const leg = plan(bodies, best.originIds, grim.id, 0.6, "dampen");
      expect(leg.security.disabledBy).toBeUndefined();
      expect(leg.evaluation.margin).toBeGreaterThanOrEqual(0);
    }
  });

  it("holds what it can when no working spot holds everything", () => {
    const bodies = universe.systems.find((s) => s.name === "Stanton")!.bodies;
    const id = (name: string) => bodies.find((b) => b.name === name)!.id;
    const leg = plan(bodies, [id("ArcCorp"), id("Comm Array ST2-47")], id("Grim HEX"), 0.6, "dampen");
    expect(leg.security.disabledBy).toBeUndefined();
    expect(leg.evaluation.coverage).toBeGreaterThanOrEqual(0.5);
  });
});

describe("tooShort", () => {
  it("names the run whose departure area the snare would reach into", () => {
    const { bodies } = universe.systems.find((s) => s.name === "Stanton")!;
    const gateway = bodies.find((b) => b.name === "Nyx Gateway")!;
    const hop = plan(bodies, [gateway.id], catchDest(gateway, bodies, setup.radius).id);
    expect(hop.corridor.feasible).toBe(false);
    expect(hop.evaluation.coverage).toBe(1);
    expect(tooShort(hop).map((r) => r.id)).toEqual([gateway.id]);
  });
});

describe("countsAsBig", () => {
  it("keeps a small moon in when a place on it has a priority set by hand", () => {
    const { bodies } = universe.systems.find((s) => s.name === "Stanton")!;
    const euterpe = bodies.find((b) => b.name === "Euterpe")!;
    const outpost = bodies.find((b) => b.on === euterpe.id)!;
    expect(isBig(euterpe, bodies)).toBe(false);
    expect(countsAsBig(euterpe, bodies, {})).toBe(false);
    expect(countsAsBig(euterpe, bodies, anchorWeights(bodies, { [outpost.id]: 9 }))).toBe(true);
    expect(countsAsBig(euterpe, bodies, anchorWeights(bodies, { [outpost.id]: 0.5 }))).toBe(false);
  });
});
