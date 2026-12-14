import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withMarkers } from "./markers";
import { nearestSpots } from "./nearest";
import { bestCatches, scanTargets, solvePlan } from "./plan";
import { obstructions } from "./routing";
import type { Body, QuantumDrive, Universe } from "./types";

const drive: QuantumDrive = { id: "d", name: "Drive", size: 1, grade: 1, speed: 1e8, accel1: 1e7, accel2: 3e7, spool: 5, cooldown: 0 };
const planet: Body = { id: "P", name: "P", kind: "planet", pos: [5e8, 0, 0], obstruction: 1e7, radius: 9e6 };

describe("nearestSpots", () => {
  const candidates = [
    { destId: "far-good", value: 100, spot: [2e9, 0, 1e8] as const },
    { destId: "near-poor", value: 40, spot: [1e7, 0, 0] as const },
    { destId: "behind-planet", value: 1000, spot: [1e9, 0, 0] as const },
    { destId: "no-spot", value: 500 },
  ];

  it("divides value by 1 + fly time and never ranks a blocked line", () => {
    const { list, blocked } = nearestSpots(candidates, [0, 0, 0], [planet], drive);
    expect(blocked).toBe(1);
    expect(list.map((x) => x.candidate.destId)).toEqual(["near-poor", "far-good"]);
    for (const x of list) expect(x.rank).toBeCloseTo(x.candidate.value / (1 + x.flyTime!), 9);
  });

  it("is stable for a fixed input", () => {
    const a = nearestSpots(candidates, [0, 0, 0], [planet], drive).list.map((x) => x.candidate.destId);
    const b = nearestSpots([...candidates].reverse(), [0, 0, 0], [planet], drive).list.map((x) => x.candidate.destId);
    expect(b).toEqual(a);
  });

  it("ranks by value alone without a drive", () => {
    const { list } = nearestSpots(candidates, [0, 0, 0], [planet], undefined);
    expect(list.map((x) => x.candidate.destId)).toEqual(["far-good", "near-poor"]);
    expect(list[0].flyTime).toBeUndefined();
  });

  it("ranks real Stanton spots from Hurston's L1 the same way twice, none blocked in the list", () => {
    const universe = JSON.parse(readFileSync("public/snares/universe.json", "utf8")) as Universe;
    const bodies = withMarkers(universe.systems.find((s) => s.name === "Stanton")!.bodies);
    const opts = { radius: 20_000, spread: "auto" as const, mode: "snare" as const, dampenRange: 0, standoff: 0, drift: 50_000, limit: 1 };
    const cands = scanTargets(bodies).slice(0, 25).flatMap((dest) => {
      const [best] = bestCatches(bodies, dest, opts);
      if (!best) return [];
      const spot = solvePlan({ bodies, originIds: best.originIds, destIds: [dest.id], spread: "auto", drift: 50_000, radius: 20_000, placement: 0.6 })[0]?.snare;
      return [{ destId: dest.id, value: best.score, spot }];
    });
    const from = bodies.find((b) => b.id === "RR_HUR_L1")!.pos;
    const one = nearestSpots(cands, from, bodies, drive);
    const two = nearestSpots(cands, from, bodies, drive);
    expect(one.list.length).toBeGreaterThan(0);
    expect(two.list.map((x) => x.candidate.destId)).toEqual(one.list.map((x) => x.candidate.destId));
    for (let i = 1; i < one.list.length; i++) expect(one.list[i - 1].rank).toBeGreaterThanOrEqual(one.list[i].rank);
    for (const x of one.list) expect(obstructions(from, x.candidate.spot!, bodies, new Set())).toHaveLength(0);
  }, 30_000); // 25 real solves take about 5 s: over the default limit on a slow runner
});
