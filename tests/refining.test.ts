// Refining tab (src/resources/refining.ts, state.ts): pure parts, and the baked UEX file's invariants.
import { readFileSync } from "node:fs";
import { findResource, type Method, type ResourcesData } from "../src/resources/data.ts";
import {
  bestFor, bonusText, dayOf, findOre, findStation, isRefineryData, matrix, methodCheck, normalizeRefineryData, oreEntries, oresAt, rankForOre, stationMapHref, stationOrder,
  unmatchedOres, uexMethod, type RefineryData,
} from "../src/resources/refining.ts";
import { DEFAULT, parseState, toQuery } from "../src/resources/state.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const load = <T>(f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8")) as T;

// ---- pure parts on a small hand-made file
const U: RefineryData = {
  source: "UEX", url: "https://uexcorp.space", fetched: "2026-12-20T10:00:00Z", span: ["2026-10-01", "2026-12-19"],
  stations: [{ k: "levski", n: "Levski", s: "Nyx", at: "Nyx_Levski" }, { k: "arc-l1", n: "ARC-L1", s: "Stanton", at: null }, { k: "orbituary", n: "Orbituary", s: "Pyro", at: "RR_P3_LEO" }],
  ores: [
    { u: "Gold (Ore)", r: "Ore_Gold", rows: [[0, 5, "2026-12-19"], [2, 5, null], [1, -3, "2026-11-01"]] },
    { u: "Mystery (Raw)", r: null, rows: [[1, 2, null]] },
  ],
  unmatched: ["Mystery (Raw)"], methods: [{ name: "Dinyx Solventation", y: 3, c: 1, s: 1 }, { name: "Ferron Exchange", y: 3, c: 2, s: 1 }],
};
const D = { resources: [{ id: "Ore_Gold", name: "Gold (Ore)", group: "Metal" }], minerals: [], counts: {}, methods: [] } as unknown as ResourcesData;
ok(isRefineryData(U) && !isRefineryData({ stations: [] }) && !isRefineryData(null), "isRefineryData");
ok(dayOf(U.fetched) === "2026-12-20" && dayOf(null) === null && dayOf("nope") === null, "dayOf");
ok(bonusText(8) === "+8 %" && bonusText(-5) === "−5 %" && bonusText(0) === "0 %", "bonusText");
const ores = oreEntries(U, D);
ok(ores.length === 2 && ores[0].key === "Ore_Gold" && ores[0].res === "Ore_Gold" && ores[1].key === "Mystery (Raw)" && ores[1].res === null, "oreEntries: resource id when it resolves, UEX name otherwise");
ok(unmatchedOres(ores).join() === "Mystery (Raw)", "unmatched ores are listed, not dropped");
ok(oreEntries(U, null).every((o) => o.res === null), "no channel data: nothing resolves");
ok(findOre(ores, "ore_gold") === ores[0] && findOre(ores, "Gold (Ore)") === ores[0] && findOre(ores, "") === undefined, "findOre by id or UEX name");
ok(findStation(U, "Levski") === 0 && findStation(U, "nope") === -1, "findStation");
const ranked = rankForOre(U, ores[0]);
ok(ranked.map((r) => r.station.n).join() === "Levski,Orbituary,ARC-L1" && ranked[0].value === 5 && ranked[2].value === -3, "an ore's refineries best first, name breaks ties");
ok(bestFor(U, ores, "Ore_Gold", 1).length === 1 && bestFor(U, ores, "Nope").length === 0 && bestFor(null, ores, "Ore_Gold").length === 0, "bestFor");
ok(oresAt(ores, 1).map((x) => x.value).join() === "2,-3", "a refinery's ores best first");
ok(stationOrder(U).map((x) => x.s.s).join() === "Stanton,Pyro,Nyx", "refineries by system");
ok(matrix(ores).get(1)?.get("Mystery (Raw)")?.[0] === 2 && !matrix(ores).get(0)?.has("Mystery (Raw)"), "matrix cells");
const m = (name: string, ranks: (number | null)[]): Method => ({ name, speed: null, quality: null, yield: null, cost: null, time: null, ranks });
// yield and cost compared; time is not (the game ranks nine times 1-9, UEX rates speed 1-3)
ok(methodCheck(m("Dinyx Solventation", [3, 1, 1]), uexMethod(U, "dinyx solventation")) === "same" && methodCheck(m("Ferron Exchange", [3, 2, 2]), uexMethod(U, "Ferron Exchange")) === "same"
  && methodCheck(m("Ferron Exchange", [3, 1, 2]), uexMethod(U, "Ferron Exchange")) === "differs"
  && methodCheck(m("X", [1, 1, 1]), undefined) === null && methodCheck(m("Dinyx Solventation", [3, null, 1]), uexMethod(U, "Dinyx Solventation")) === null, "methodCheck: yield and cost only");
const U2: RefineryData = { ...U, methods: [{ name: "Cormack", y: 1, c: 2, s: 3 }, { name: "Gaskin Process", y: 2, c: 3, s: 3 }, { name: "Gaskin Other", y: 1, c: 1, s: 1 }] };
ok(uexMethod(U2, "Cormack Method")?.name === "Cormack" && uexMethod(U2, "Gaskin Process")?.name === "Gaskin Process" && uexMethod(U2, "Gaskin Thing") === undefined && uexMethod(U2, "Nope") === undefined,
  "uexMethod: exact name, else one UEX method with the same first word");
// the guard: a partly broken file keeps what is sound, never throws later
const broken = normalizeRefineryData({ source: "UEX", stations: [{ k: "a", n: "A", s: "Stanton" }, null, { k: "b", n: "B", s: "Pyro", at: 5 }], ores: [null, { u: "Gold (Ore)", r: 3, rows: [[0, 5, "2026-01-01"], [1, 2, null], [2, "x", null], [2, 4, 77], "no"] }], methods: "nope", fetched: 12, span: ["2026-01-01"], unmatched: [1, "X"] });
ok(!!broken && broken.stations.length === 2 && broken.stations[1].at === null && broken.ores.length === 1 && broken.ores[0].r === null
  && JSON.stringify(broken.ores[0].rows) === '[[0,5,"2026-01-01"],[1,4,null]]' && broken.methods.length === 0 && broken.fetched === null && broken.span === null && broken.unmatched.join() === "X",
  `normalizeRefineryData: bad entries dropped, indexes re-mapped (${JSON.stringify(broken?.ores[0].rows)})`);
ok(normalizeRefineryData({ stations: [] }) === null && normalizeRefineryData(null) === null, "normalizeRefineryData: not refinery data -> null");
ok(stationOrder(broken!).length === 2 && oresAt(oreEntries(broken!, null), 1).length === 1 && dayOf(broken!.fetched) === null, "a normalised broken file reads without throwing");
ok(stationMapHref(U.stations[0], "ptu") === "./map.html?channel=ptu&sys=Nyx&sel=Nyx_Levski" && stationMapHref(U.stations[1]) === null, "stationMapHref");

// ---- state: the Refining tab in a link
ok(parseState("?tab=refining").tab === "refining" && toQuery(parseState("?tab=refining")) === "tab=refining", "refining tab round trip");
ok(parseState("?tab=refining&rv=ore&ore=Ore_Gold").ore === "Ore_Gold" && parseState("?rv=bad").rv === "matrix" && parseState("?ref=Levski").ref === "levski" && parseState("?ref=<x>").ref === "" && parseState("?ore=<x>").ore === "", "refining state: bad values dropped");
ok(parseState("?ore=Construction Material Rubble").ore === "Construction Material Rubble", "an unmatched UEX name is a valid ore key");
ok(toQuery({ ...DEFAULT, tab: "refining", rv: "ref", ref: "arc-l1" }) === "tab=refining&rv=ref&ref=arc-l1" && toQuery({ ...DEFAULT, rv: "matrix" }) === "", "refining defaults left out");
const q = "tab=refining&rv=ore&ore=Raw_Quantainium&ref=levski";
ok(toQuery(parseState(`?${q}`)) === q, "refining state round trip");

// ---- the baked file
const B = load<RefineryData & { matched?: { build: string } }>("resources-uex.json");
const BM = load<ResourcesData>("resources.json").methods;
ok(BM.filter((x) => methodCheck(x, uexMethod(B, x.name)) === "differs").length <= 3 && BM.every((x) => !!uexMethod(B, x.name)), "baked: every game method has its UEX entry (Cormack Method too); few differ on yield and cost");
ok(isRefineryData(B) && /player-reported/i.test(B.source) && !!dayOf(B.fetched) && B.url.startsWith("https://"), "baked: shape, source says player-reported, a snapshot date");
ok(B.stations.length >= 10 && new Set(B.stations.map((s) => s.k)).size === B.stations.length && B.stations.every((s) => /^[a-z0-9-]+$/.test(s.k) && ["Stanton", "Pyro", "Nyx"].includes(s.s)), "baked: refineries with unique slugs and a known system");
ok(B.ores.length >= 15 && B.ores.every((o) => o.rows.length > 0 && o.rows.every((r) => Number.isInteger(r[1]) && Math.abs(r[1]) <= 20 && r[0] >= 0 && r[0] < B.stations.length && (r[2] === null || /^\d{4}-\d{2}-\d{2}$/.test(r[2])))), "baked: every bonus a whole number within ±20 %, a valid refinery, a date or null");
ok(B.ores.every((o) => o.rows.every((r, i, a) => i === 0 || a[i - 1][1] >= r[1])), "baked: rows best first");
ok(B.ores.every((o) => (o.r === null) === B.unmatched.includes(o.u)), "baked: unmatched lists exactly the ores with no resource");
ok(!JSON.stringify(B).includes("datarunner") && !JSON.stringify(B).includes("id_report"), "baked: no reporter names or report ids");
for (const ch of ["", "-ptu"]) {
  const R = load<ResourcesData>(`resources${ch}.json`), es = oreEntries(B, R);
  const tag = ch || "live";
  ok(B.ores.filter((o) => o.r).every((o) => !!findResource(R, o.r!)?.refined), `${tag}: every matched ore is a raw resource here`);
  ok(es.filter((o) => o.res).length >= B.ores.length - B.unmatched.length - 2, `${tag}: the matched ores resolve`);
  const q2 = es.find((o) => o.res === "Raw_Quantainium");
  ok(!!q2 && bestFor(B, es, "Raw_Quantainium").length > 0, `${tag}: Quantainium has refinery bonuses`);
}

if (failed) { console.error(`refining: ${failed} failed`); process.exit(1); }
console.log("refining: all ok");
