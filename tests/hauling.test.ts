// Hauling route (src/hauling): reading a contract out of screenshot text, the import / saved-state cleaners, the
// distances off the game map, the route planner, and the baked public/hauling.json.
// Run: node --no-warnings tests/hauling.test.ts
import { readFileSync } from "node:fs";
import { indexMap, type MapData } from "../src/map/data.ts";
import { cleanContracts, cleanState, contractRows, DEFAULT, DEFAULT_CAPACITY, MAX_CONTRACTS, MAX_DELIVERIES, MAX_NAME, MAX_SCU, matchPlace, matchResource, parseContract, readReward, type Contract, type HaulData } from "../src/hauling/model.ts";
import { localInk } from "../src/hauling/crop.ts";
import { atlasOf, EXACT_MAX, planRoute, type Atlas, type Place, type Route } from "../src/hauling/route.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const ms = (f: () => unknown) => { const t = performance.now(); f(); return performance.now() - t; };

const map = read("map.json") as MapData, haul = read("hauling.json") as HaulData;
const atlas = atlasOf(indexMap(read("map.json")));
const places = atlas.places.map((p) => p.name), comms = haul.commodities;
const parse = (t: string) => parseContract(t, places, comms, "shot.png");
const legs = (c: Contract | null) => (c?.deliveries ?? []).map((d) => `${d.pickup}>${d.dropoff}:${d.scu}:${d.resource}`).join(" | ");

// ---- parseContract on contract-screen text as tesseract returns it ----
{
  // one pickup, several drop-offs; reader noise: "lodine", O for 0, a pipe, trailing punctuation, a rank word, the ¤ sign
  const one = parse(`HAULING - SMALL CARGO
Covalex Independent Contractors
Reward
¤ 45,250
Contract Availability 1h 23m
Primary Objectives
Collect lodine from Everus Harbor ROOKIE
Deliver 0/12 SCU of lodine to Baijini Point above ArcCorp.
Deliver O/8 SCU of lodine to Port  Tressler. | COVALEX`);
  ok(legs(one) === "Everus Harbor>Baijini Point:12:Iodine | Everus Harbor>Port Tressler:8:Iodine", `one pickup, two drop-offs (${legs(one)})`);
  ok(one?.reward === 45250 && one.source === "shot.png", `reward read past the ¤ sign (${one?.reward})`);
  ok(new Set(one?.deliveries.map((d) => d.id)).size === 2, "delivery ids unique");

  // several pickups, paired in order; extra spaces, a misread currency letter, dots as thousands
  const two = parse(`Reward  a  112.500
Collect Agricium from  Seraphim Station.
Collect Agricium from Port Tressler COVALEX
Deliver  0/40  SCU of Agricium to Everus  Harbor
Deliver 0/24 SCU of Agricium to Everus Harbor;`);
  ok(legs(two) === "Seraphim Station>Everus Harbor:40:Agricium | Port Tressler>Everus Harbor:24:Agricium", `two pickups (${legs(two)})`);
  ok(two?.reward === 112500, `reward with dots (${two?.reward})`);

  // the "0/12" read with the slash as a pipe, a misspelt place, an unknown place kept tidy, a rank word straight after a place
  const three = parse(`Reward 9,800
Collect Processed Food from Evarus Harbar JUNIOR
Deliver 0|6 SCU of Processed Food to Nowhere Rock 7.;
Deliver 0 / 3 SCU of Processed Food to Checkmate MEMBER`);
  ok(legs(three) === "Everus Harbor>Nowhere Rock 7:6:Processed Food | Everus Harbor>Checkmate:3:Processed Food", `pipe for slash, misspelt and unknown places (${legs(three)})`);

  // a wrapped Collect line naming the body after the place: the place, not the body
  const four = parse("Collect Iodine from Area18 above ArcCorp\nDeliver 0/2 SCU of Iodine to Baijini Point");
  ok(four?.deliveries[0].pickup === "Area18", `a place followed by its body (${four?.deliveries[0].pickup})`);

  ok(parse("Collect Iodine from Everus Harbor\nReward 45,000") === null, "a pickup but no delivery line: null");

  // interleaved Collect / Deliver lines: each delivery takes the pickup of its commodity
  const mix = parse("Collect Tin from Everus Harbor\nDeliver 0/4 SCU of Tin to Port Tressler\nDeliver 0/6 SCU of Tin to Baijini Point\nCollect Gold from Seraphim Station\nDeliver 0/6 SCU of Gold to Area18");
  ok(legs(mix) === "Everus Harbor>Port Tressler:4:Tin | Everus Harbor>Baijini Point:6:Tin | Seraphim Station>Area18:6:Gold", `interleaved lines paired by commodity (${legs(mix)})`);
  // more Collect lines than Deliver lines: no delivery is made up
  const extra = parse("Collect Tin from Everus Harbor\nCollect Gold from Baijini Point\nDeliver 0/4 SCU of Tin to Port Tressler");
  ok(legs(extra) === "Everus Harbor>Port Tressler:4:Tin", `one Deliver line, one delivery (${legs(extra)})`);
  // the commodity misread on one side: interleaved, the Collect line before it; in blocks, the one in the same place
  const inter = parse("Collect Tin from Everus Harbor\nDeliver 0/4 SCU of Tln to Port Tressler\nCollect Gold from Seraphim Station\nDeliver 0/6 SCU of Qold to Area18");
  ok(legs(inter).startsWith("Everus Harbor>Port Tressler") && legs(inter).includes("Seraphim Station>Area18"), `interleaved, misread commodity: the Collect before (${legs(inter)})`);
  // a place followed by "on <body>": the name alone, so a misread one still matches
  const on = parse("Collect Agricium from Everus Harbor\nDeliver 0/8 SCU of Agricium to Areal8 on ArcCorp.");
  ok(on?.deliveries[0].dropoff === "Area18", `"on ArcCorp" cut off (${on?.deliveries[0].dropoff})`);
  // a Deliver line wrapped right after "to", a \r line end, a Unicode line separator
  const wrap = parse("Collect Scrap from Everus Harbor\r\nDeliver 0/8 SCU of Scrap to\nBaijini Point above ArcCorp\u2028Deliver 0/2 SCU of Scrap to Port Tressler");
  ok(legs(wrap) === "Everus Harbor>Baijini Point:8:Scrap | Everus Harbor>Port Tressler:2:Scrap", `wrapped line joined, \\r and U+2028 split (${legs(wrap)})`);
  ok(parse("") === null && parse("nothing to see\n\n|||") === null, "no contract text: null");

  // absurd numbers clamp; no pickup line leaves the pickup empty for the user to fill
  const big = parse("Reward 99,999,999,999\nDeliver 0/123456789012 SCU of Iodine to Everus Harbor");
  ok(big?.reward === 0 && big.deliveries[0].scu === MAX_SCU && big.deliveries[0].pickup === "", `absurd reward dropped, SCU clamped (${big?.reward}, ${big?.deliveries[0].scu})`);
  const many = parse(Array.from({ length: 200 }, (_, i) => `Deliver 0/${i + 1} SCU of Iodine to Everus Harbor`).join("\n"));
  ok(many?.deliveries.length === MAX_DELIVERIES, "deliveries capped");
  ok(parse("Deliver 0/5 SCU of Moon Rocks to Everus Harbor")?.deliveries[0].resource === "Moon Rocks", "an unknown commodity is kept");

  // hostile input stays fast: no pattern may backtrack badly
  const K = 200_000, rep = (s: string) => s.repeat(Math.ceil(K / s.length)).slice(0, K);
  const hostile = [
    rep("Deliver 1 SCU of "), rep("Deliver 0/"), rep("Deliver 9"), rep("Collect a "), rep("Collect a from "), rep(" to "),
    "Reward" + " ".repeat(K), rep("Reward "), rep("a1 "), rep("1,"), rep("SMALL "), rep("O"), rep("1O"), "x".repeat(K),
    rep("Deliver 1 SCU of a to b to c "), rep("Collect a from b from c "), rep("Deliver 1 SCU of x\n"), rep("|"), rep(". "),
    // a long line the patterns cannot end, then a \r: was seconds of backtracking
    "Deliver 1 SCU of a to b ".repeat(830) + "\r x", "Deliver 1 SCU of " + "a to ".repeat(3900) + "\r x", rep("Deliver 1 SCU of a to\n"),
  ];
  let worst = 0, which = -1;
  hostile.forEach((h, i) => { const t = ms(() => parse(h)); if (t > worst) { worst = t; which = i; } });
  ok(worst < 300, `200 kB hostile text parses fast (worst ${worst.toFixed(0)} ms, case ${which})`);
  ok(ms(() => hostile.forEach((h) => readReward(h))) < 300, "readReward on hostile text is fast");
}

// ---- readReward ----
ok(readReward("Reward 45,250") === 45250, "reward: plain");
ok(readReward("Reward\n¤ 45,250\nContract Availability") === 45250, "reward: on the next line after the sign");
ok(readReward("Reward: 1O,OOO aUEC") === 10000, `reward: O read for 0 (${readReward("Reward: 1O,OOO aUEC")})`);
ok(readReward("REWARD a 112.500") === 112500, "reward: dots, a currency letter");
ok(readReward("Reward 45 250 aUEC") === 45250, "reward: a space as thousands separator");
ok(readReward("Reward 45,250\n12 SCU") === 45250, `reward: the number ends at the line (${readReward("Reward 45,250\n12 SCU")})`);
ok(readReward("HAULING - MEDIUM CARGO   85k") === 85000, "reward: the 'k' form beside the size");
ok(readReward("nothing here") === 0 && readReward("") === 0, "reward: none");
ok(readReward("Reward 9,999,999,999") === 0, "reward: beyond any real one is dropped");
ok(readReward("Reward 45,250 1h 20m") === 45250, `reward: a number after it on the line stays apart (${readReward("Reward 45,250 1h 20m")})`);
ok(readReward("Reward: ¤45,250") === 45250, `reward: two sign characters (${readReward("Reward: ¤45,250")})`);
ok(readReward("Reward 9 500") === 9500, `reward: a leading digit group is kept (${readReward("Reward 9 500")})`);
ok(readReward("Reward 8 45,250") === 45250, `reward: a sign read as a digit before a grouped number (${readReward("Reward 8 45,250")})`);

// ---- matchPlace / matchResource ----
ok(matchPlace("Baijini Point above ArcCorp.", places) === "Baijini Point", "place: a known name inside a longer chunk");
ok(matchPlace("Evarus Harbar", places) === "Everus Harbor", "place: misspelt");
ok(matchPlace("baijini", places) === "Baijini Point", "place: a wrapped line's first word");
ok(matchPlace("  Nowhere   Rock 7.;", places) === "Nowhere Rock 7", "place: unknown, tidied");
ok(matchPlace("unknown", places) === "" && matchPlace("   ", places) === "", "place: nothing");
ok(matchPlace("Port Tressler", ["Tressler", "Port Tressler"]) === "Port Tressler" && matchPlace("Tressler", ["Tressler", "Port Tressler"]) === "Tressler", "place: one name inside another");
ok(matchPlace("Area18 above ArcCorp", ["ArcCorp", "Area18"]) === "Area18", "place: of two known names the one read first");
ok(matchPlace("x".repeat(5000), places).length <= MAX_NAME, "place: long junk bounded");
ok(matchResource("lodine", comms) === "Iodine" && matchResource("lodine.", []) === "Iodine", "resource: lodine is Iodine, with or without the list");
ok(matchResource("agricium", comms) === "Agricium" && matchResource("Procesed Food", comms) === "Processed Food", "resource: case, a misspelling");
ok(matchResource("moon rocks.", comms) === "Moon Rocks" && matchResource("", comms) === "", "resource: unknown tidied, empty");

// ---- cleanContracts / cleanState ----
{
  for (const junk of [null, undefined, 5, "x", {}, [], [null, 1, "a", [], {}], { contracts: "x" }, [{ deliveries: "x" }], [{ deliveries: [null, 4] }]])
    ok(Array.isArray(cleanContracts(junk)) && cleanContracts(junk).length === 0, `cleanContracts junk: ${JSON.stringify(junk)}`);
  const d = { pickup: "Everus Harbor", dropoff: "Baijini Point", scu: 12, resource: "Iodine" };
  // the portal's export: source_file, raw_text, ids with spaces
  const portal = cleanContracts([{ id: "Brave Otter", reward: 45250, source_file: "shot.png", raw_text: "Reward 45,250 ...", deliveries: [{ id: "Calm Fox", ...d }] }]);
  ok(portal.length === 1 && portal[0].reward === 45250 && portal[0].source === "shot.png" && !("raw_text" in portal[0]) && portal[0].deliveries[0].scu === 12, "portal export shape");
  ok(cleanContracts({ contracts: [{ id: "a", reward: 1, deliveries: [d] }] }).length === 1, "wrapped { contracts } shape");
  const dup = cleanContracts([{ id: "a", reward: 1, deliveries: [{ ...d, id: "x" }, { ...d, id: "x" }] }, { id: "a", reward: 1, deliveries: [{ ...d, id: "x" }] }]);
  const ids = dup.flatMap((c) => [c.id, ...c.deliveries.map((x) => x.id)]);
  ok(dup.length === 2 && new Set(ids).size === ids.length && dup[0].id === "a" && dup[0].deliveries[0].id === "x", "duplicate ids made unique, the first kept");
  const bad = cleanContracts([{ id: 7, reward: "lots", deliveries: [{ pickup: 5, dropoff: ["x"], scu: "12", resource: null }, { ...d, scu: -5 }, { ...d, scu: 1e12 }, { ...d, scu: NaN }, { ...d, pickup: "y".repeat(9999) }] }])[0];
  ok(bad.reward === 0 && typeof bad.id === "string" && bad.deliveries.length === 5, "wrong types: row kept, fields defaulted");
  ok(bad.deliveries[0].pickup === "" && bad.deliveries[0].scu === 1 && bad.deliveries[0].resource === "", "wrong types: empty names, SCU 1");
  ok(bad.deliveries[1].scu === 1 && bad.deliveries[2].scu === MAX_SCU && bad.deliveries[3].scu === 1 && bad.deliveries[4].pickup.length === MAX_NAME, "SCU clamped, names bounded");
  const huge = Array.from({ length: 100_000 }, (_, i) => ({ id: `c${i}`, reward: i, deliveries: Array.from({ length: 100 }, () => d) }));
  let hc: Contract[] = [];
  const t = ms(() => { hc = cleanContracts(huge); });
  ok(hc.length === MAX_CONTRACTS && hc.every((c) => c.deliveries.length === MAX_DELIVERIES) && t < 500, `huge import capped (${t.toFixed(0)} ms)`);
  ok(contractRows(huge).length === 100_000 && contractRows({ contracts: [1, 2] }).length === 2 && contractRows("x").length === 0, "contractRows: the file's row count");
  // joining a list: ids already used there are not reused
  const mine = cleanContracts([{ id: "a", reward: 1, deliveries: [{ ...d, id: "x" }] }]);
  const more = cleanContracts([{ id: "a", reward: 2, deliveries: [{ ...d, id: "x" }] }, { id: "b", reward: 3, deliveries: [d] }], mine.flatMap((c) => [c.id, ...c.deliveries.map((x) => x.id)]));
  ok(more.length === 2 && more[0].id !== "a" && more[0].deliveries[0].id !== "x" && more[1].id === "b", "cleanContracts: ids unique against the list joined");

  const s0 = cleanState(null);
  ok(JSON.stringify(s0) === JSON.stringify(DEFAULT), "cleanState(null) is the default");
  const s1 = cleanState({ contracts: "x", ship: "bad id!", capacity: -3, start: 4, dock: "yes", done: [1, "a/b/pickup", "x".repeat(500), ...Array(5000).fill("k")] });
  ok(s1.contracts.length === 0 && s1.ship === "" && s1.capacity === DEFAULT_CAPACITY && s1.start === "" && s1.dock === false, "cleanState: junk falls back");
  ok(s1.done[0] === "a/b/pickup" && s1.done.length <= 2000 && s1.done.every((x) => typeof x === "string" && x.length < 120), "cleanState: done list filtered, bounded");
  ok(cleanState({ capacity: 1e12 }).capacity === 1e6 && cleanState({ capacity: 0 }).capacity === DEFAULT_CAPACITY && cleanState({ capacity: 96.4 }).capacity === 96, "cleanState: capacity");
  const good = { contracts: portal, ship: "DRAK_Caterpillar", capacity: 576, start: "Everus Harbor", dock: true, done: ["a/b/pickup"] };
  ok(JSON.stringify(cleanState(JSON.parse(JSON.stringify(good)))) === JSON.stringify(good), "cleanState: a good state survives a save and load");
}

// ---- atlasOf on the real map ----
{
  const want = ["Everus Harbor", "Baijini Point", "Port Tressler", "Seraphim Station", "Area18", "Lorville", "Checkmate", "Ruin Station", "Levski"];
  for (const n of want) ok(atlas.find(n)?.name === n, `atlas: ${n} known`);
  ok(atlas.find("area 18")?.name === "Area18" && atlas.find("ARC-L1 Wide Forest Station".toUpperCase()) !== undefined && atlas.find("Nowhere") === undefined, "atlas: found by squashed spelling, any case");
  ok(atlas.places.length > 300 && new Set(atlas.places.map((p) => p.name.toLowerCase())).size === atlas.places.length, `atlas: ${atlas.places.length} places, one per name`);
  const D = atlas.dist;
  const pairs: [string, string][] = [["Everus Harbor", "Lorville"], ["Everus Harbor", "Baijini Point"], ["Area18", "Port Tressler"], ["Everus Harbor", "Checkmate"], ["Ruin Station", "Levski"], ["Levski", "Baijini Point"]];
  for (const [a, b] of pairs) {
    const x = D(a, b), y = D(b, a);
    ok(x !== undefined && y !== undefined && Math.abs(x - y) < 1 && x > 0 && isFinite(x), `dist ${a} - ${b} symmetric (${x?.toExponential(2)})`);
  }
  ok(D("Everus Harbor", "Everus Harbor") === 0 && D("everus harbor", "EVERUS HARBOR") === 0, "dist to itself is 0, any case");
  const body = D("Everus Harbor", "Lorville")!, sys = D("Everus Harbor", "Baijini Point")!, cross = D("Everus Harbor", "Checkmate")!;
  ok(body < 2e7 && sys > 1e9 && sys < 2e11 && body < sys && sys < cross, `same body < same system < across systems (${body.toExponential(1)} / ${sys.toExponential(1)} / ${cross.toExponential(1)})`);
  ok(D("Port Tressler", "Ruin Station")! > D("Port Tressler", "Baijini Point")!, "Stanton - Pyro is a real distance, longer than within Stanton");
  // a name in two systems: the nearest one (Stanton's Pyro Gateway from Everus Harbor, not Nyx's)
  const pyroGw = map.locations.filter((l) => l.n === "Pyro Gateway"), ix = indexMap(read("map.json"));
  ok(pyroGw.length === 2 && new Set(pyroGw.map((l) => l.s)).size === 2, "map: Pyro Gateway in two systems");
  const eh = ix.world.get(ix.byId.get(map.locations.find((l) => l.n === "Everus Harbor")!.id)!.id), st = pyroGw.find((l) => l.s === "Stanton")!;
  const direct = eh && ix.world.get(st.id) ? Math.hypot(...[0, 1, 2].map((i) => eh[i] - ix.world.get(st.id)![i]) as [number, number, number]) : NaN;
  ok(Math.abs(D("Everus Harbor", "Pyro Gateway")! - direct) < 1e3 && D("Everus Harbor", "Pyro Gateway")! < 5e10, `Everus Harbor - Pyro Gateway is Stanton's (${D("Everus Harbor", "Pyro Gateway")?.toExponential(3)} vs ${direct.toExponential(3)})`);
  ok(atlas.find("Pyro Gateway")?.sys === "Stanton" && atlas.find("Nyx Gateway")?.sys === "Stanton" && atlas.find("Stanton Gateway")?.sys === "Pyro", "a shared name shows its Stanton (then Pyro) place");
  ok(atlas.near("Pyro Gateway", "Everus Harbor")?.sys === "Stanton" && atlas.find("Pyro Gateway")!.also.includes("Nyx"), "near: the place of a shared name the route flies to");
  ok(D("Pyro Gateway", "Pyro Gateway") === 0 && D("Area 18", "Area18") === 0, "a shared name to itself, two spellings of one place: 0");
  ok(D("Everus Harbor", "Nowhere Rock 7") === undefined && D("", "Lorville") === undefined, "unknown names: undefined");
  // the dock flag is the map's Loading Dock amenity
  const dockAm = map.amenities.indexOf("Commodity Trading - Loading Dock");
  const raw = new Map(map.locations.map((l) => [l.id, l]));
  ok(dockAm >= 0 && atlas.places.every((p) => p.dock === !!raw.get(p.id)?.am?.includes(dockAm)), "dock flag matches the map's amenities");
  ok(atlas.find("everus harbor")!.dock && !atlas.find("area18")!.dock, "Everus Harbor has a loading dock, Area18 (freight elevator) does not");
  ok(atlas.find("baijini point")!.where === "ArcCorp" && atlas.find("checkmate")!.sys === "Pyro", "where / sys");
}

// ---- planRoute ----
// a line of places 10 Mm apart; "Shed" has no loading dock
const line: Record<string, number> = { A: 0, B: 10, C: 20, D: 30, E: 40, Shed: 15 };
const toy: Atlas = (() => {
  const ps: Place[] = Object.keys(line).map((n) => ({ name: n, id: n, sys: "Stanton", dock: n !== "Shed", where: "Stanton", also: [] }));
  const byName = new Map(ps.map((p) => [p.name.toLowerCase(), p]));
  const find = (n: string) => byName.get(n.toLowerCase());
  return { places: ps, find, near: find, dist: (a, b) => { const x = find(a), y = find(b); return x && y ? Math.abs(line[x.name] - line[y.name]) * 1e6 : undefined; } };
})();
let n = 0;
const C = (...ds: [string, string, number][]): Contract => ({ id: `c${n++}`, reward: 1000, deliveries: ds.map(([pickup, dropoff, scu]) => ({ id: `d${n++}`, pickup, dropoff, scu, resource: "Iodine" })) });

/** the invariants of any route: each routed delivery picked up once, then dropped once; the hold never over; legs add up */
function valid(r: Route, cs: Contract[], cap: number): string {
  const leftKeys = new Set(r.left.map((l) => `${l.contract}/${l.delivery}`));
  const state = new Map<string, number>();
  let load = 0, sum = 0, runs = 0, prev = "";
  for (const s of r.stops) {
    const k = `${s.contract}/${s.delivery}`, st = state.get(k) ?? 0;
    if (s.action === "pickup") { if (st !== 0) return `${k} picked up twice`; state.set(k, 1); load += s.scu; }
    else { if (st !== 1) return `${k} dropped before pickup`; state.set(k, 2); load -= s.scu; }
    if (load !== s.load) return `load mismatch at ${s.key}`;
    if (load > cap) return `over capacity at ${s.key}`;
    if (s.leg !== undefined) sum += s.leg;
    if (s.location.toLowerCase() !== prev) { runs++; prev = s.location.toLowerCase(); }
  }
  for (const c of cs) for (const d of c.deliveries) {
    const k = `${c.id}/${d.id}`;
    if (leftKeys.has(k) ? state.has(k) : state.get(k) !== 2) return `${k} not delivered (or left out and routed)`;
  }
  if (Math.abs(sum - r.dist) > 1e-3) return `dist ${r.dist} != sum of legs ${sum}`;
  if (runs !== r.visits) return `visits ${r.visits} != runs ${runs}`;
  if (load !== 0) return "hold not empty at the end";
  return "";
}
{
  const empty = planRoute([], 100, toy);
  ok(empty.stops.length === 0 && empty.dist === 0 && empty.visits === 0 && empty.peak === 0 && empty.left.length === 0 && empty.unknownLegs === 0, "empty contract list: empty route");

  const simple = [C(["A", "C", 10]), C(["B", "D", 10])];
  const r1 = planRoute(simple, 100, toy);
  ok(valid(r1, simple, 100) === "", `simple: ${valid(r1, simple, 100)}`);
  ok(r1.stops.map((s) => s.location).join("") === "ABCD" && r1.dist === 30e6 && r1.visits === 4, `simple: A B C D, 30 Mm (${r1.stops.map((s) => s.location).join("")}, ${r1.dist})`);

  // the hold forces trips: three 8 SCU loads, a 10 SCU hold
  const tight = [C(["A", "E", 8]), C(["A", "E", 8]), C(["A", "E", 8])];
  const r2 = planRoute(tight, 10, toy);
  ok(valid(r2, tight, 10) === "" && r2.peak === 8 && r2.stops.length === 6, `tight hold: ${valid(r2, tight, 10)} peak ${r2.peak}`);

  // left out: too big, no place, no dock; the rest still routes
  const mixed = [C(["A", "B", 500], ["A", "C", 5]), C(["", "C", 5]), C(["A", "Shed", 5]), C(["Shed", "D", 5])];
  const r3 = planRoute(mixed, 100, toy, { dock: true });
  const why = r3.left.map((l) => l.why).join(",");
  ok(why === "too big,no place,no dock,no dock" && valid(r3, mixed, 100) === "", `left out with reasons (${why}) ${valid(r3, mixed, 100)}`);
  const r3b = planRoute(mixed, 100, toy);
  ok(r3b.left.map((l) => l.why).join(",") === "too big,no place" && valid(r3b, mixed, 100) === "", "without the dock rule the shed is fine");

  // start: honoured, the first leg is measured from it
  const r4 = planRoute(simple, 100, toy, { start: "E" });
  ok(r4.stops[0].leg === toy.dist("E", r4.stops[0].location) && r4.stops[0].leg! > 0 && valid(r4, simple, 100) === "", `start: first leg from E (${r4.stops[0].location} ${r4.stops[0].leg})`);
  const r4b = planRoute([C(["A", "B", 1]), C(["D", "E", 1])], 100, toy, { start: "d" });
  ok(r4b.stops[0].location === "D" && r4b.stops[0].leg === 0, "start at a pickup: no first leg, any case");

  // grouping: all the work at one place in one visit
  const hub = [C(["A", "D", 5], ["A", "B", 5]), C(["A", "D", 5]), C(["B", "D", 5]), C(["D", "A", 5])];
  const r5 = planRoute(hub, 100, toy);
  const runs = r5.stops.map((s) => s.location).filter((l, i, a) => l !== a[i - 1]);
  ok(valid(r5, hub, 100) === "" && runs.length === 4 && r5.dist === 60e6, `steps at one place grouped (${runs.join(" ")}, ${r5.dist})`);
  ok(r5.stops.filter((s) => s.location === "A" && s.action === "pickup").length === 3 && runs.filter((l) => l === "A").length === 1, "all pickups at the hub in one visit");

  // unknown places still route, counted apart
  const unk = [C(["A", "Nowhere", 5]), C(["B", "C", 5])];
  const r6 = planRoute(unk, 100, toy);
  ok(valid(r6, unk, 100) === "" && r6.unknownLegs >= 1 && r6.stops.some((s) => s.leg === undefined), `unknown place: routed, ${r6.unknownLegs} unknown legs`);

  // ids that collide (an unclean list): every delivery still routed
  const clash: Contract[] = [{ id: "x", reward: 0, deliveries: [{ id: "y", pickup: "A", dropoff: "B", scu: 1, resource: "" }] }, { id: "x", reward: 0, deliveries: [{ id: "y", pickup: "C", dropoff: "D", scu: 1, resource: "" }] }];
  const r7 = planRoute(clash, 100, toy);
  ok(r7.stops.length === 4 && r7.stops.at(-1)!.load === 0, `colliding ids: all four steps (${r7.stops.length})`);

  ok(planRoute(simple, NaN, toy).left.length === 2 && planRoute(simple, 0, toy).stops.length === 0, "no usable capacity: everything too big");
  ok(planRoute(simple, Infinity, toy).stops.length === 4, "unlimited hold");

  // against a brute force over every order
  const bf = (cs: Contract[], cap: number, at: Atlas, start?: string) => {
    const ts = cs.flatMap((c) => c.deliveries.map((d) => d));
    let best = Infinity;
    const go = (here: string, picked: Set<number>, droppedN: number, dropped: Set<number>, load: number, dist: number) => {
      if (dist >= best) return;
      if (droppedN === ts.length) { best = dist; return; }
      ts.forEach((d, i) => {
        if (!picked.has(i) && load + d.scu <= cap) { const np = new Set(picked).add(i); go(d.pickup, np, droppedN, dropped, load + d.scu, dist + (here ? at.dist(here, d.pickup)! : 0)); }
        if (picked.has(i) && !dropped.has(i)) { const nd = new Set(dropped).add(i); go(d.dropoff, picked, droppedN + 1, nd, load - d.scu, dist + at.dist(here, d.dropoff)!); }
      });
    };
    go(start ?? "", new Set(), 0, new Set(), 0, 0);
    return best;
  };
  const cases: [string, Contract[], number][] = [
    ["toy, roomy", [C(["A", "E", 5]), C(["B", "C", 5]), C(["D", "A", 5])], 100],
    ["toy, tight", [C(["A", "E", 8]), C(["B", "C", 8]), C(["D", "A", 8])], 10],
    ["real map", [C(["Everus Harbor", "Baijini Point", 40]), C(["Port Tressler", "Everus Harbor", 40]), C(["Seraphim Station", "Port Tressler", 40])], 96],
  ];
  for (const [label, cs, cap] of cases) {
    const at = label === "real map" ? atlas : toy;
    const g = planRoute(cs, cap, at, { start: cs[0].deliveries[0].pickup });
    const b = bf(cs, cap, at, cs[0].deliveries[0].pickup);
    ok(valid(g, cs, cap) === "" && Math.abs(g.dist - b) < 1e-3, `small lists get the shortest order, ${label}: ${valid(g, cs, cap)} ${g.dist} vs ${b}`);
  }

  // the reviewers' load: greedy picked up the Pyro cargo because it was at hand, flew to Pyro and back mid-route
  // (466 Gm); the shortest order is 315.5 Gm (from any start; 352.1 Gm from Everus Harbor)
  const load = [C(["Everus Harbor", "Baijini Point", 40]), C(["Port Tressler", "Area18", 30], ["Port Tressler", "Lorville", 20]), C(["Shubin Mining Facility SAL-2", "Everus Harbor", 24]),
    C(["Baijini Point", "Port Tressler", 50]), C(["Lorville", "Everus Harbor", 16]), C(["Everus Harbor", "Ruin Station", 32])];
  const r9 = planRoute(load, 45, atlas), r9s = planRoute(load, 45, atlas, { start: "Everus Harbor" });
  const pyro = r9.stops.map((s) => atlas.find(s.location)?.sys === "Pyro");
  ok(valid(r9, load, 45) === "" && Math.abs(r9.dist / 1e9 - 315.5) < 0.1 && Math.abs(r9s.dist / 1e9 - 352.1) < 0.1, `cross-system load: ${(r9.dist / 1e9).toFixed(1)} / ${(r9s.dist / 1e9).toFixed(1)} Gm`);
  ok(pyro.lastIndexOf(true) === pyro.length - 1 || pyro.indexOf(true) === 0, `no Pyro round trip mid-route (${r9.stops.map((s) => s.location).join(" > ")})`);
  ok(r9.left.length === 1 && r9.left[0].why === "too big", "the 50 SCU delivery is left out of a 45 SCU hold");
  // past EXACT_MAX deliveries the greedy walk takes over, still a valid route, and fast
  const big = Array.from({ length: 30 }, (_, i) => C([["A", "B", "C", "D", "E"][i % 5], ["E", "D", "C", "B", "A"][(i * 3) % 5], 1 + (i % 7)]));
  let rb: Route | null = null;
  const tb = ms(() => { rb = planRoute(big, 20, toy); });
  ok(valid(rb!, big, 20) === "" && tb < 200, `30 deliveries: greedy, valid (${tb.toFixed(0)} ms)`);
  const at8 = Array.from({ length: EXACT_MAX }, (_, i) => C([["A", "B", "C", "D", "E"][i % 5], ["E", "D", "C", "B", "A"][(i * 2) % 5], 3]));
  const t8 = ms(() => planRoute(at8, 7, toy));
  ok(t8 < 300, `${EXACT_MAX} deliveries searched outright in ${t8.toFixed(0)} ms`);

  // the real map: a run across Stanton
  const real = parse(`Reward 45,250
Collect lodine from Everus Harbor
Deliver 0/12 SCU of lodine to Baijini Point
Deliver 0/8 SCU of lodine to Port Tressler`)!;
  const run = [real, C(["Baijini Point", "Seraphim Station", 30])], r8 = planRoute(run, 46, atlas, { dock: true });
  ok(valid(r8, run, 46) === "" && r8.stops.length === 6, `real map route: ${valid(r8, run, 46)} ${r8.stops.map((s) => s.location).join(" > ")}`);
  ok(r8.left.length === 0 && r8.unknownLegs === 0 && r8.dist > 1e10 && r8.dist < 1e12 && r8.peak <= 46, `real map route: ${(r8.dist / 1e9).toFixed(1)} Gm, peak ${r8.peak}`);
  ok(planRoute([C(["Area18", "Everus Harbor", 5])], 46, atlas, { dock: true }).left[0]?.why === "no dock", "real map: Area18 has no loading dock");
}

// ---- localInk: a flat dark panel on a flat darker ground, light text on the panel ----
{
  const w = 200, h = 100, g = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const panel = x >= 40 && x < 180 && y >= 20 && y < 80, text = panel && y >= 45 && y < 55 && x % 6 < 2 && x >= 60 && x < 160;
    g[y * w + x] = text ? 200 : panel ? 30 : 18;
  }
  const ink = localInk(g, w, h);
  let textInk = 0, textN = 0, otherInk = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, isText = g[i] === 200;
    if (isText) { textN++; if (ink[i] === 0) textInk++; } else if (ink[i] === 0) otherInk++;
  }
  ok(textInk === textN && otherInk === 0, `localInk: the text black, panel and ground white (${textInk}/${textN}, ${otherInk} stray)`);
  // dark text on a light picture
  const inv = localInk(g.map((v) => 255 - v), w, h);
  ok(inv.every((v, i) => (v === 0) === (g[i] === 200)), "localInk: dark text on light");
  ok(ms(() => localInk(new Uint8ClampedArray(1920 * 1080), 1920, 1080)) < 400, "localInk: a 1080p picture is quick");
}

// ---- baked public/hauling.json ----
ok(typeof haul.channel === "string" && typeof haul.build === "string" && Array.isArray(haul.ships) && Array.isArray(haul.commodities), "hauling.json shape");
ok(haul.ships.filter((s) => typeof s.id === "string" && typeof s.name === "string" && s.cargo > 0).length > 50, `hauling.json: ${haul.ships.length} ships with a hold`);
ok(haul.ships.every((s) => Number.isFinite(s.cargo) && s.cargo > 0) && new Set(haul.ships.map((s) => s.id)).size === haul.ships.length, "hauling.json: every ship has cargo, ids unique");
ok(["Iodine", "Agricium", "Processed Food", "Quantainium", "Scrap"].every((c) => haul.commodities.includes(c)) && haul.commodities.every((c) => typeof c === "string" && c.length > 0), "hauling.json: commodity names");
ok(haul.build === map.build && haul.channel === map.channel, `hauling.json build matches map.json (${haul.build})`);

if (fails) { console.error(`hauling: ${fails} failed`); process.exit(1); }
console.log("hauling: all ok");
