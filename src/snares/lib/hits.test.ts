import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { snareHits } from "./hits";
import { withMarkers } from "./markers";
import { servedWeight, solvePlan, weightOf } from "./plan";
import type { Body, Universe } from "./types";
import { add, normalize, scale, sub } from "./vec";

const body = (id: string, pos: [number, number, number], extra: Partial<Body> = {}): Body => ({ id, name: id, kind: "station", pos, arrival: 20_000, ...extra });

describe("snareHits", () => {
  const bodies = [body("D", [0, 0, 0]), body("A", [1e9, 0, 0]), body("B", [0, 1e9, 0])];
  const options = { radius: 20_000, spread: "exact" as const };

  it("finds the routes through a spot, both ways along the line", () => {
    const hits = snareHits([1e8, 0, 0], bodies, options);
    expect(hits.map((h) => `${h.routes.map((r) => r.origin.id).join()}>${h.dest.id}`).sort()).toEqual(["A>D", "D>A"]);
    expect(hits.every((h) => h.routes[0].coverage === 1)).toBe(true);
  });

  it("finds nothing off every line", () => {
    expect(snareHits([1e8, 1e7, 5e7], bodies, options)).toEqual([]);
  });

  it("does not count a destination whose arrival sphere the spot is inside", () => {
    const hits = snareHits([10_000, 0, 0], bodies, options);
    expect(hits.map((h) => h.dest.id)).toEqual(["A"]);
  });

  it("reports partial cover of a wide route", () => {
    const [hit] = snareHits([5e8, 30_000, 0], bodies, { radius: 20_000, spread: 100_000 }).filter((h) => h.dest.id === "D");
    expect(hit.routes[0].coverage).toBeGreaterThan(0);
    expect(hit.routes[0].coverage).toBeLessThan(1);
  });

  it("agrees with the planner on real data, quickly", () => {
    const universe = JSON.parse(readFileSync("public/snares/universe.json", "utf8")) as Universe;
    const system = universe.systems.find((s) => s.name === "Stanton")!;
    const all = withMarkers(system.bodies);
    const originIds = ["Stanton1", "RR_HUR_L1", "RR_HUR_L2"];
    const [leg] = solvePlan({ bodies: all, originIds, destIds: ["RR_ARC_L1"], spread: "auto", drift: 10_000, radius: 20_000, placement: 0.5 });
    expect(leg.corridor.feasible).toBe(true);
    const started = performance.now();
    const hits = snareHits(leg.snare, all, { radius: 20_000, spread: "auto" });
    // A guard against an order-of-magnitude slip, not a benchmark: a shared CI runner took 1.7 s where a desk takes 0.4.
    expect(performance.now() - started).toBeLessThan(6000);
    const into = hits.find((h) => h.dest.id === "RR_ARC_L1");
    const full = into?.routes.filter((r) => r.coverage >= 1).map((r) => r.origin.id) ?? [];
    for (const id of originIds) expect(full).toContain(id);
  });
});

describe("snareHits at a gateway", () => {
  it("lists the gateway for a spot on the run into its jump point", () => {
    const universe = JSON.parse(readFileSync("public/snares/universe.json", "utf8")) as Universe;
    const all = withMarkers(universe.systems.find((s) => s.name === "Stanton")!.bodies);
    const point = all.find((b) => b.id === "JumpPoint_Stanton_Pyro")!;
    const hurston = all.find((b) => b.id === "Stanton1")!;
    const out = normalize(sub(hurston.pos, point.pos));
    const hits = snareHits(add(point.pos, scale(out, 300_000)), all, { radius: 20_000, spread: "auto" });
    const gateway = hits.find((h) => h.dest.id === "RR_JP_StantonPyro");
    expect(gateway?.catchAt?.id).toBe(point.id);
    const fromHurston = gateway?.routes.find((r) => r.origin.id === "Stanton1");
    expect(fromHurston?.coverage).toBeGreaterThan(0);
    expect(fromHurston?.via).toBe(point.name);
  });
});

describe("snareHits on the run to a stop-over", () => {
  const universe = JSON.parse(readFileSync("public/snares/universe.json", "utf8")) as Universe;
  const all = withMarkers(universe.systems.find((s) => s.name === "Stanton")!.bodies);
  const named = (name: string) => all.find((b) => b.name === name)!;
  const outOfHurston = (from: string, metres: number) => {
    const hurston = named("Hurston");
    return add(hurston.pos, scale(normalize(sub(named(from).pos, hurston.pos)), metres));
  };
  const originsInto = (hits: ReturnType<typeof snareHits>, dest: string) => hits.find((h) => h.dest.name === dest)?.routes.map((r) => r.origin.name) ?? [];

  it("credits a net on the ArcCorp line to Hurston's stations and moons, which stop on Hurston's sphere first", () => {
    const hits = snareHits(outOfHurston("ArcCorp", 5_000_000), all, { radius: 20_000, spread: "auto" });
    expect(originsInto(hits, "Hurston")).toContain("ArcCorp");
    for (const dest of ["Everus Harbor", "Magda", "Aberdeen"]) {
      expect(originsInto(hits, dest), dest).toContain("ArcCorp");
      expect(hits.find((h) => h.dest.name === dest)!.routes.find((r) => r.origin.name === "ArcCorp")!.via).toBe("Hurston");
    }
  });

  it("does not for a start inside Hurston's adoption radius, which goes direct", () => {
    const hits = snareHits(outOfHurston("Magda", 5_000_000), all, { radius: 20_000, spread: "auto" });
    expect(originsInto(hits, "Hurston")).toContain("Magda");
    expect(originsInto(hits, "Everus Harbor")).not.toContain("Magda");
    expect(originsInto(hits, "Aberdeen")).not.toContain("Magda");
  });
});

describe("servedWeight", () => {
  const universe = JSON.parse(readFileSync("public/snares/universe.json", "utf8")) as Universe;
  const all = withMarkers(universe.systems.find((s) => s.name === "Stanton")!.bodies);
  const named = (name: string) => all.find((b) => b.name === name)!;

  it("adds the places whose jumps stop at a place first", () => {
    expect(servedWeight(named("Hurston"), all)).toBeGreaterThan(weightOf(named("Hurston")));
    expect(servedWeight(named("HUR L1"), all)).toBe(weightOf(named("HUR L1")) + weightOf(named("HUR-L1 Green Glade Station")));
    // A gateway stands for itself: nothing stops at it first.
    expect(servedWeight(named("Pyro Gateway"), all)).toBe(weightOf(named("Pyro Gateway")));
  });
});
