// Mining and resources (src/resources/data.ts, state.ts): pure parts, and the baked files' invariants.
import { readFileSync } from "node:fs";
import {
  curveOf, filterMinerals, filterResources, findMineral, findResource, isResourcesData, materialHref, mineralRows, normalizeResourcesData, oreCore, pctText, resourceRows,
  resourcesHref, sortPlaces, trusted, type ResourcesData,
} from "../src/resources/data.ts";
import { DEFAULT, parseState, toQuery } from "../src/resources/state.ts";
import type { BlueprintsData } from "../src/contracts/data.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const load = <T>(f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8")) as T;

ok(oreCore("MineableElement.MinableElement_FPS_Sadaryx") === "sadaryx" && oreCore("quantainium_raw") === "quantainium" && oreCore("harvestable_mineral_1h_hadanite") === "hadanite", "oreCore");
ok(pctText(0.183) === "18 %" && pctText(0.0004) === "< 0.1 %" && pctText(0.052) === "5.2 %" && pctText(null) === "–", "pctText");
ok(resourcesHref({ r: "Gold" }) === "./resources.html?tab=resources&r=Gold" && resourcesHref({ m: "Ore_Gold", channel: "ptu" }) === "./resources.html?m=Ore_Gold&channel=ptu", "resourcesHref");
ok(materialHref(["Gold", 0, "Gold"]) === "./resources.html?tab=resources&r=Gold" && materialHref(["Hadanite", 1, "harvestable_mineral_1h_hadanite"])?.includes("m=harvestable_mineral_1h_hadanite") && materialHref(["Pouchweed", 1, "harvestable_pouchweed"]) === null, "materialHref");
ok(toQuery(DEFAULT) === "" && toQuery(parseState("?r=Gold")) === "tab=resources&r=Gold" && parseState("?m=<x>&kind=ship,nope&sort=bad").m === "" && parseState("?kind=ship,nope").kind.join() === "ship" && parseState("?sort=bad").sort === "name", "state: defaults out, bad values dropped, r alone opens Resources");
const round = "tab=resources&q=ore&kind=hand,ship&sys=Pyro&sort=high&dir=desc&m=Ore_Gold&group=Metal&only=raw,bp&rsort=bps&rdir=desc&r=Gold&channel=ptu";
ok(new URLSearchParams(toQuery(parseState(`?${round}`))).toString() === new URLSearchParams(toQuery(parseState(`?${toQuery(parseState(`?${round}`))}`))).toString() && toQuery(parseState(`?${round}`)).split("&").length === round.split("&").length, "state round trip");

// the loading guard: a partly broken file keeps what is sound and never throws in the list code
const broken = normalizeResourcesData({ counts: {}, minerals: [{ id: "A", name: "A" }, null, { id: "B" }, { id: "C", name: "C", places: [{ loc: "X", qs: "1" }, 3], elements: [{ ore: "o", res: "x" }], curves: [{ steps: [[1, 0.5, 0, 9], "x"] }] }], resources: [{ id: "R", name: "R", cargo: [{ name: "Box" }], rawFrom: [null] }, { name: "no id" }] });
ok(!!broken && broken.minerals.length === 2 && broken.resources.length === 1 && broken.counts.minerals === 2 && broken.counts.resources === 1 && broken.methods.length === 0 && !broken.counts.physics,
  "normalizeResourcesData: entries without id or name dropped, counts filled from the lists");
ok(broken!.minerals[1].places[0].qs.length === 0 && broken!.minerals[1].elements[0].res === null && broken!.minerals[1].curves[0].steps.length === 1 && broken!.resources[0].cargo!.length === 0 && broken!.resources[0].rawFrom!.length === 0,
  "normalizeResourcesData: bad fields made empty or null");
let threw = "";
try { mineralRows(broken!); resourceRows(broken!); sortPlaces(broken!.minerals[1], "quality"); findMineral(broken!, "c"); } catch (e) { threw = String(e); }
ok(!threw, `a normalised broken file reads without throwing (${threw})`);
ok(normalizeResourcesData({ minerals: [] }) === null && normalizeResourcesData(null) === null, "normalizeResourcesData: not the data -> null");

for (const ch of ["", "-ptu"]) {
  const tag = ch || "live", D = load<ResourcesData>(`resources${ch}.json`);
  ok(isResourcesData(D) && D.minerals.length > 25 && D.resources.length > 150, `${tag}: data shape`);
  const N = normalizeResourcesData(D);
  ok(!!N && N.minerals.length === D.minerals.length && N.resources.length === D.resources.length && N.methods.length === D.methods.length
    && N.minerals.every((m, i) => m.places.length === D.minerals[i].places.length && m.elements.length === D.minerals[i].elements.length && m.curves.length === D.minerals[i].curves.length),
    `${tag}: the loading guard keeps every baked entry`);
  ok(new Set(D.minerals.map((m) => m.id)).size === D.minerals.length && new Set(D.resources.map((r) => r.id)).size === D.resources.length, `${tag}: ids unique`);
  ok(D.minerals.every((m) => m.places.length || m.spots.length), `${tag}: every mineral has a place or a spot`);
  ok(D.minerals.every((m) => m.places.every((p) => p.c < m.curves.length && p.el < m.elements.length && (p.src === "override") === (p.c >= 0 && m.curves[p.c].loc !== null))), `${tag}: place curve and physics indices hold, override rows roll an override`);
  const curves = [...D.minerals.flatMap((m) => m.curves), ...D.resources.flatMap((r) => r.curves ?? [])];
  ok(curves.every((c) => { const s = c.steps.reduce((a, x) => a + (x[1] ?? 0), 0); return !c.steps.length || c.steps.some((x) => x[1] === null) || Math.abs(s - 1) < 1e-3; }), `${tag}: a curve's step shares add up to 1`);
  ok(curves.every((c) => c.high === null || !c.steps.length || Math.abs(c.high - c.steps.filter((x) => x[2] >= 700).reduce((a, x) => a + (x[1] ?? 0), 0)) < 2e-3), `${tag}: the share at 700 or more is the steps from 700 up`);
  ok(D.minerals.every((m) => m.curves.every((c) => c.loc === null || c.places === m.places.filter((p) => curveOf(m, p) === c).length)), `${tag}: override place counts`);
  ok(D.resources.every((r) => (!r.refined || !!findResource(D, r.refined.id)) && (r.rawFrom ?? []).every((x) => findResource(D, x.id)?.refined?.id === r.id) && (!r.mineral || D.minerals.some((m) => m.id === r.mineral))), `${tag}: resource links resolve`);

  // the worked example: Quantainium is ship-mined, legendary, hard, refines, volatile
  const q = findMineral(D, "Raw_Quantainium"), rows = mineralRows(D), qr = rows.find((r) => r.id === q?.id);
  ok(!!q && q === findMineral(D, "quantainium_raw") && q === findMineral(D, "quantainium") && q.kinds.join() === "ship" && q.refined?.id === "Quantanium" && q.elements[0]?.d?.g === "hard", `${tag}: Quantainium found by resource, ore key and core word`);
  ok(!!qr && qr.difficulty === "hard" && qr.bestHigh !== null && qr.bestHigh > 0.2 && qr.bestHigh < 0.5, `${tag}: Quantainium row`);
  ok((findResource(D, "Quantanium")?.vol ?? 0) > 0 && findResource(D, "Quantanium")?.mineral === q?.id && D.damage.length > 0, `${tag}: refined Quantainium is volatile and points at its mineral`);
  const gold = findMineral(D, "Ore_Gold")!;
  const best = sortPlaces(gold, "quality");
  ok(best.length === gold.places.length && (!trusted(best[0]) || (curveOf(gold, best[0])?.high ?? 0) >= Math.max(...gold.places.filter(trusted).map((p) => curveOf(gold, p)?.high ?? 0)) - 1e-9), `${tag}: best quality first`);
  ok(sortPlaces(gold, "common") === gold.places && gold.places.every((p, i, a) => i === 0 || a[i - 1].kind !== p.kind || (a[i - 1].share ?? 0) >= (p.share ?? 0)), `${tag}: most common first`);
  ok(filterMinerals(rows, { q: "", kind: ["hand"], sys: [] }).every((r) => r.kinds.includes("hand")) && filterMinerals(rows, { q: "quant", kind: [], sys: [] }).length === 1 && filterMinerals(rows, { q: "", kind: [], sys: ["Nyx"] }).length > 0, `${tag}: mineral filters`);
  const rr = resourceRows(D);
  ok(filterResources(rr, { q: "", group: ["Metal"], only: ["raw"] }).every((r) => r.group === "Metal" && r.raw) && filterResources(rr, { q: "", group: [], only: ["volatile"] }).length === 2, `${tag}: resource filters`);

  // every blueprint material that is a resource, and every hand-mined one, opens something here
  const B = load<BlueprintsData>(`blueprints${ch}.json`);
  const res = B.mats.filter((m) => m[1] === 0), hand = B.mats.filter((m) => m[1] === 1 && /^harvestable_(mineral|ore)_1h_/.test(m[2]));
  ok(res.length > 20 && res.every((m) => !!findResource(D, m[2])), `${tag}: ${res.length} resource materials of the blueprints are resources here`);
  ok(hand.length > 5 && hand.every((m) => !!findMineral(D, m[2])), `${tag}: ${hand.length} hand-mined materials are minerals here (${hand.filter((m) => !findMineral(D, m[2])).map((m) => m[2]).join(", ")})`);
  ok(res.every((m) => findResource(D, m[2])!.name === m[0]), `${tag}: blueprint material names are the resource names (the Blueprints mat filter takes them)`);
}

if (failed) { console.error(`resources: ${failed} failed`); process.exit(1); }
console.log("resources: all ok");
