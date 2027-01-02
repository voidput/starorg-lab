// Mining page, Planets tab (src/resources/planets.ts, state.ts): pure parts, and the baked planets' invariants.
import { readFileSync } from "node:fs";
import { normalizeResourcesData } from "../src/resources/data.ts";
import { bestIn, filterPlanets, missingText, normalizePlanets, planetGroups, rocksFor, signatureOf, spawnsIn } from "../src/resources/planets.ts";
import { parseState, toQuery } from "../src/resources/state.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const read = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));

ok(toQuery(parseState("?tab=planets&p=Stanton1&sys=Stanton&q=gold")) === "tab=planets&q=gold&sys=Stanton&p=Stanton1" && parseState("?tab=planets&p=<x>").p === "", "URL state");
ok(signatureOf("12,855") === 12855 && signatureOf("gold") === null && signatureOf("12") === null, "signatureOf");

// a biome's multiplier times the spawn's; 0 stops it; a broken row keeps the numbering and is never shown
const [t] = normalizePlanets([{ id: "T", name: "T", rules: "areas", rows: [{ k: "ship", n: "A (Ore)", sig: 4000 }, null, { k: "plant", n: "B" }, { k: "ship", n: "C" }],
  biomes: [{ n: "Wet", all: 4, x: [[2, 2], [0, 0], [1, 5], [9, 1]] }, { n: "Dead", all: 0 }, { n: "Dry", x: [[0, 0], [3, 0]] }, 7] }, { name: "no id" }, 3]);
ok(spawnsIn(t, t.biomes[0]).map((h) => `${h.s.n}${h.x}`).join() === "B8,C4", "spawnsIn multiplies");
ok(missingText(t, t.biomes[0]) === "A" && missingText(t, t.biomes[1]) === "everything" && missingText(t, t.biomes[2]) === "all ship-mined", "missingText");
ok(bestIn(t, 2) === "Wet ×8" && bestIn(t, 0) === "not in Wet, Dead, Dry", "bestIn");
ok(rocksFor(t.rows[0], 12000) === 3 && rocksFor(t.rows[0], 12001) === null && rocksFor(t.rows[0], 4000 * 31) === null && rocksFor(t.rows[2], 4000) === null, "rocksFor");
ok(normalizePlanets(null).length === 0 && normalizePlanets([{ id: "X", name: "X", rows: 3, biomes: {} }])[0].rows.length === 0, "broken input");

for (const ch of ["", "-ptu"]) {
  const tag = ch || "live", raw = read(`../public/resources${ch}.json`), D = normalizeResourcesData(raw)!, P = D.planets!;
  const rules = read(`../scripts/data/mining-areas${ch}.json`) as { build: string; areas: Record<string, { name: string; all: number; mods: Record<string, number> }[]> };
  ok(P.length === raw.planets.length && P.length > 40 && new Set(P.map((p) => p.id)).size === P.length, `${tag}: planets read, ids unique`);
  ok(D.areasBuild === rules.build, `${tag}: names the build of the biome rules`);
  const minerals = new Map(D.minerals.map((m) => [m.id, m])), resources = new Set(D.resources.map((r) => r.id));
  ok(P.every((p) => p.rows.length > 0 && p.rows.every((s) => s.n && (!s.m || minerals.has(s.m)) && (!s.r || resources.has(s.r)) && s.with.every((w) => minerals.has(w)))), `${tag}: every spawn named, links resolve`);
  ok(P.every((p) => p.rows.every((s) => s.k === "plant" || s.m)), `${tag}: every mined spawn is a mineral of the Mining tab`);
  // the Mining tab lists the same rock at the same place
  ok(P.every((p) => p.rows.every((s) => !s.m || minerals.get(s.m)!.places.some((x) => x.loc === p.id))), `${tag}: agrees with the Mining tab's places`);
  ok(P.every((p) => p.rules === "ground" || ["ship", "vehicle", "hand", "plant"].every((k) => {
    const of = p.rows.filter((s) => s.k === k); return !of.length || Math.abs(of.reduce((a, s) => a + (s.share ?? 0), 0) - 1) < 0.002;
  })), `${tag}: shares of a kind add up to 1`);
  for (const [key, areas] of Object.entries(rules.areas)) {
    const p = P.find((x) => x.id.toLowerCase() === key);
    ok(p?.rules === "areas" && p.biomes.length === areas.length && areas.every((a, i) => p.biomes[i].all === a.all && p.biomes[i].x.length === Object.keys(a.mods).length), `${tag}: ${key} keeps every area and multiplier`);
  }
  const hur = P.find((p) => p.id === "Stanton1")!, nyx = P.find((p) => p.id === "Nyx1")!;
  const at = (n: string) => hur.biomes.find((b) => b.n === n)!;
  ok(!spawnsIn(hur, at("Acidic")).some((h) => h.s.k === "ship") && spawnsIn(hur, at("Trash")).map((h) => h.s.n).join() === "Beradom,Compboard" && spawnsIn(hur, at("Polluted")).length === 0, `${tag}: Hurston's acidic, trash and polluted areas`);
  ok(spawnsIn(hur, at("Coastline")).find((h) => h.s.n === "Degnous Root")?.x === 8, `${tag}: Degnous Root ×8 on Hurston's coast`);
  ok(nyx.rules === "ground" && nyx.rows.every((_, i) => bestIn(nyx, i)) && bestIn(nyx, nyx.rows.findIndex((s) => s.n === "Sadaryx")) === "Stagnant water", `${tag}: every Nyx I spawn has a ground`);
  ok(filterPlanets(P, { q: "sadaryx", sys: [] }).map((p) => p.id).join() === "Nyx1" && filterPlanets(P, { q: "tundra", sys: [] })[0].id === "Stanton4" && filterPlanets(P, { q: "", sys: ["Nyx"] }).length === 3, `${tag}: search by spawn, biome, system`);
  ok(planetGroups(P).flatMap((g) => g.rows).length === P.length && planetGroups(P).at(-1)!.label.startsWith("Belts"), `${tag}: groups hold every place, belts last`);
}
if (failed) { console.error(`planets: ${failed} failed`); process.exit(1); }
console.log("planets: ok");
