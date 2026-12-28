// Rock calculator (src/resources/rockcalc.ts, state.ts): the SC-ORG-BOT rock calculator's own test cases, ported so both
// give the same answers, the seat links, and the baked gear's invariants.
import { readFileSync } from "node:fs";
import type { ResourcesData } from "../src/resources/data.ts";
import {
  calcMulti, calcOnMineralPatch, compRows, crackability, fleetOutput, formatSeat, gearOf, normalizeGear, notesFor, oreValues, parseSeat, pickMineralPatch, powerMargin,
  resolveFleet, rockYield, seatStats, seatsToState, signedPct, type FleetOutput, type Gadget, type Laser, type Module, type Seat,
} from "../src/resources/rockcalc.ts";
import { DEFAULT, parseState, tabPatch, toQuery } from "../src/resources/state.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const load = <T>(f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8")) as T;

// ---- the bot's cases (frontend/src/components/industrial/RockCalculator/RockAnalyzer.test.tsx, StatsPanel.test.tsx)
const mock: FleetOutput = {
  maxPower: 5000, minPower: 1000, resistanceMod: 0, instabilityMod: 0, optimalWindowMod: 0, optChargeRateMod: 0, overchargeRateMod: 0, shatterMod: 0, clusterMod: 0,
  fleetRes: [], fleetInst: [], minUnknown: false,
};
const req15k = crackability(15000, 45, 150, false, mock);
ok(Math.round(req15k.req).toLocaleString("en-US") === "5,455", `bot RockAnalyzer: mass 15000 at 45 % -> Req: 5,455 (got ${req15k.req})`);
ok(req15k.power === "impossible", "bot: 5000 max power under 5455 needed -> Impossible");
// the analyzer's defaults (mass 5000, resistance 45, instability 150)
const def = crackability(5000, 45, 150, false, mock);
ok(near(def.req, 5000 / 0.55 / 5) && def.power === "difficult" && def.inst === "unstable" && def.finalInst === 150, "bot defaults: 1,818 needed, 5000 is over 2.5x -> Difficult; instability 150 -> Unstable");
ok(crackability(0, 45, 150, false, mock).power === "none", "bot: no mass, awaiting input");
ok(crackability(1000, 100, 0, false, mock).req === Infinity && crackability(1000, 100, 0, false, mock).power === "impossible", "bot: resistance at 100 % -> Impossible, Infinity");
ok(crackability(4000, 0, 0, false, { ...mock, minPower: 700 }).power === "difficult" && crackability(4000, 0, 0, false, { ...mock, maxPower: 1000, minPower: 700 }).power === "crackable"
  && crackability(4000, 0, 0, false, { ...mock, maxPower: 1000, minPower: 801 }).power === "too-much" && crackability(4000, 0, 0, false, { ...mock, maxPower: 870, minPower: 700 }).power === "difficult",
  "bot: 800 needed; over 2.5x or under 1.1x -> Difficult; between -> Crackable; min power over it -> Too Much Power");
ok(crackability(4000, -50, 0, false, mock).req === 800, "bot: negative resistance is clamped to 0 in the power needed");
// no instability entered: no band (not a green "0 · Stable")
const noInst = crackability(5000, 20, null, false, mock);
ok(noInst.inst === "none" && noInst.power !== "none" && noInst.finalInst === 0, "instability not entered: the band stays empty, the power verdict still shows");
ok(crackability(1000, 0, 100.9, false, mock).inst === "stable" && crackability(1000, 0, 101, false, mock).inst === "unstable" && crackability(1000, 0, 301, false, mock).inst === "extreme", "bot instability bands: < 101, < 301");
// StatsPanel: -10 / +15 shown signed
ok(signedPct(-10) === "−10 %" && signedPct(15) === "+15 %" && signedPct(0) === "0 %", "signed percents (bot shows -10% / +15%)");

// ---- calcMulti: multiplied, not added
ok(calcMulti([]) === 0 && calcMulti([10, 10]) === 21 && calcMulti([-30, -50]) === -65 && calcMulti([25, -30]) === -12.5 && calcMulti([1 / 3]) === 0.33, "calcMulti stacks by multiplying, 2 decimals");

// ---- the fleet math on hand-made gear
const helix: Laser = { k: "helix-i", name: "Helix I", cls: "", size: 1, min: 630, max: 3150, ext: 1850, slots: 2, optR: 15, maxR: 45, res: -30, inert: -30, win: -40 };
const pitman: Laser = { k: "pitman", name: "Pitman", cls: "", size: 1, min: null, max: 3150, ext: 1295, slots: 2, optR: 40, maxR: 45, res: 25, inst: 35, inert: -30, rate: -40 };
const rieger3: Module = { k: "rieger-c3", name: "Rieger-C3", cls: "", active: false, power: 25, win: -1 };
const focus3: Module = { k: "focus-iii", name: "Focus III", cls: "", active: false, power: -5, win: 40 };
const vaux: Module = { k: "vaux", name: "Vaux", cls: "", active: false, ext: 15, rate: -20 };
const fltr: Module = { k: "fltr", name: "FLTR", cls: "", active: false, ext: -15, inert: -20 };
const sabir: Gadget = { k: "sabir", name: "Sabir", cls: "", res: -50, inst: 15, win: 50 };
const seat = (laser: Laser | null, modules: Module[], q = 0, on = true): Seat => ({ laser, modules, q, on });
const o1 = fleetOutput([seat(helix, [rieger3, focus3])], [sabir]);
ok(near(o1.maxPower, 3150 * 1.2) && near(o1.minPower, 630 * 1.2), "power: module changes and quality ADDED (+25 - 5 = +20 %), then applied to min and max");
ok(o1.resistanceMod === -65 && o1.instabilityMod === 15 && o1.fleetRes.join() === "-30" && o1.fleetInst.length === 0, "resistance: head and gadget multiplied; the seats' list holds only the head");
ok(o1.optimalWindowMod === 25.1, `window: seat (1 - 0.40) x (1 + 0.39) then x 1.5 for the gadget = +25.1 % (got ${o1.optimalWindowMod})`);
const o2 = fleetOutput([seat(helix, [], 10), seat(helix, [], 0, false), seat(null, [rieger3])], []);
ok(near(o2.maxPower, 3150 * 1.1) && o2.resistanceMod === -30, "a seat off or without a head adds nothing; quality adds to power");
const o3 = fleetOutput([seat(helix, []), seat(pitman, [])], []);
ok(o3.minUnknown && near(o3.minPower, 630) && near(o3.maxPower, 6300) && o3.resistanceMod === -12.5 && o3.instabilityMod === 35, "two seats: power summed, resistance multiplied fleet-wide, a head with no minimum flagged");
const st = seatStats(seat(helix, [vaux, fltr], 10))!;
ok(near(st.ext!, 1850 * 1.1) && st.inert === -44 && st.optR === 15 && st.maxR === 45 && seatStats(seat(null, [])) === null, "seat stats: extraction changes ADDED with quality (+15 - 15 + 10), inert multiplied (-30, -20 -> -44)");
// scanned with the gadget on: only the seats' changes apply
const sg = crackability(10000, 50, 200, true, o1), no = crackability(10000, 50, 200, false, o1);
ok(near(sg.effRes, 35) && near(no.effRes, 17.5) && near(sg.finalInst, 200) && near(no.finalInst, 230), "scanned with the gadget: its -50 % resistance and +15 % instability are not applied twice");
ok(powerMargin(mock, crackability(5000, 0, 0, false, mock)) === 400 && powerMargin(mock, crackability(0, 0, 0, false, mock)) === null, "power margin: top power over power needed");

// ---- what a rock holds: kg from the share, m3 from the game density; no SCU (not in the files), no refined amount
const y = rockYield(15000, [{ name: "Quantainium", pct: 30, density: 20.45 }, { name: "Gold", pct: 10, density: null }], -30);
ok(near(y.rows[0].kg, 4500) && near(y.rows[0].m3!, 4500 / 20450) && y.rows[1].m3 === null, "yield: kg = mass x share, m3 from the game density");
ok(!("scu" in y.rows[0]), "yield: no SCU column (the 0.01 SCU per kg was not the bot calculator's and not in the files)");
ok(y.inertPct === 60 && near(y.inertKg, 9000) && near(y.inertCollectedKg, 6300) && !y.over, "inert: the rest, cut by the seat's inert change");
ok(near(rockYield(20000, [{ name: "Q", pct: 20, density: 1 }], 0).rows[0].kg, rockYield(5000, [{ name: "Q", pct: 80, density: 1 }], 0).rows[0].kg), "bot: 20000 kg at 20 % holds what 5000 kg at 80 % holds");
ok(rockYield(100, [{ name: "A", pct: 70, density: 1 }, { name: "B", pct: 40, density: 1 }], 0).over && rockYield(100, [{ name: "A", pct: 0, density: 1 }], 0).rows.length === 0, "a composition over 100 % is flagged; 0 % rows dropped");

// ---- picking a mineral never touches the scanner values or the composition
ok(JSON.stringify(pickMineralPatch("Raw_Quantainium")) === '{"rm":"Raw_Quantainium"}', "picking a mineral sets only the mineral (typed scanner values stay)");
const fromDetails = calcOnMineralPatch("Ore_Iron");
ok(fromDetails.tab === "calc" && fromDetails.rm === "Ore_Iron" && fromDetails.m === "" && !("rres" in fromDetails) && !("rinst" in fromDetails) && !("comp" in fromDetails),
  "details -> Calculator: the mineral only, the Mining detail closed, no resistance or instability filled in");
ok(JSON.stringify(tabPatch("calc")) === '{"tab":"calc","m":"","r":""}' && JSON.stringify(tabPatch("resources")) === '{"tab":"resources"}', "leaving the lists for Calculator / Refining closes the open row");

// ---- gear guards: a partly broken file keeps what is sound
const goodShip = { k: "s", name: "S", cls: "", seats: [1], stock: ["h"] };
const goodHead = { k: "h", name: "H", cls: "", size: 1, min: 1, max: 2, ext: null, slots: 0, optR: null, maxR: null };
const ng = normalizeGear({ lasers: [goodHead, { k: "x" }, null], modules: [{ k: "m", name: "M Module" }, 5], gadgets: [], ships: [goodShip, { k: "t", name: "T" }, { k: "u", name: "U", seats: "1", stock: [] }], notes: ["M Module: win record 30, stat sheet none", 3] });
ok(!!ng && ng.lasers.length === 1 && ng.modules.length === 1 && ng.ships.length === 1 && ng.notes.length === 1, "normalizeGear: entries without the fields the calculator reads dropped");
ok(normalizeGear({ lasers: [goodHead], modules: [], gadgets: [], ships: [goodShip], sheets: "1.0" })?.sheets === "1.0" && !("sheets" in ng!) && !("sheets" in normalizeGear({ lasers: [goodHead], modules: [], gadgets: [], ships: [goodShip], sheets: 5 })!),
  "normalizeGear: the build a kept gear was read from passes through, a non-string is dropped");
ok(normalizeGear({ lasers: [], modules: [], gadgets: [], ships: [goodShip] }) === null && normalizeGear(null) === null && normalizeGear({ lasers: [goodHead] }) === null, "normalizeGear: nothing usable -> null");
ok(notesFor(ng!, "M Module").length === 1 && notesFor(ng!, "M").length === 0, "notesFor: a module's own record vs sheet notes");

// ---- seats in a link
ok(formatSeat(parseSeat("helix-i.rieger-c3.focus-iii_q10_off")) === "helix-i.rieger-c3.focus-iii_q10_off", "seat spec round trip");
ok(parseSeat("helix-i_q99").q === 40 && parseSeat("helix-i_q-99").q === -40 && parseSeat("HELIX-I.a.b.c.d").mods.length === 3 && parseSeat("<x>").laser === "" && parseSeat("").on, "seat spec: quality clamped to ±40, three modules at most, junk dropped");
ok(seatsToState([parseSeat("helix-i"), parseSeat(""), parseSeat("")]).join() === "helix-i" && seatsToState([parseSeat(""), parseSeat("none")]).join("|") === "|none", "trailing stock seats left out, inner ones kept");
ok(toQuery(DEFAULT) === "" && parseState("?tab=calc").tab === "calc", "calculator tab in a link");
const q = "tab=calc&ships=argo-mole,misc-prospector&seats=helix-ii.rieger-c3,,klein-s2_q-5_off&gad=sabir&mass=12000&rres=45&rinst=150&sg=1&rm=Raw_Quantainium&comp=Raw_Quantainium:30,Ore_Gold:12.5";
ok(toQuery(parseState(`?${q}`)) === q, `calculator state round trip (${toQuery(parseState(`?${q}`))})`);
const bad = parseState("?ships=<x>,argo-mole&seats=<x>,helix-i&gad=<x>&mass=-5&rres=200&rinst=abc&sg=yes&rm=<x>&comp=Ore_Gold:150,<x>:5,Raw_Ice:20,Raw_Ice:30");
ok(bad.ships.join() === "argo-mole" && bad.seats.join("|") === "|helix-i" && bad.gad === "" && bad.mass === null && bad.rres === null && bad.rinst === null && !bad.sg && bad.rm === "" && JSON.stringify(bad.comp) === '[["Raw_Ice",20]]',
  "calculator state: bad values dropped");

// ---- the baked gear and the bot's ship rules (fleetSetup.ts: MOLE 3 seats of size 2, Prospector and Golem 1 of size 1)
for (const ch of ["", "-ptu"]) {
  const tag = ch || "live", D = load<ResourcesData>(`resources${ch}.json`), g = gearOf(D);
  ok(!!g, `${tag}: gear baked`);
  if (!g) continue;
  const ship = (k: string) => g.ships.find((s) => s.k === k);
  ok(ship("argo-mole")?.seats.join() === "2,2,2" && ship("misc-prospector")?.seats.join() === "1" && ship("drake-golem")?.seats.join() === "1", `${tag}: MOLE 3 size-2 seats, Prospector and Golem one size-1 seat`);
  ok(g.ships.every((s) => s.stock.every((k) => !k || g.lasers.some((l) => l.k === k))), `${tag}: stock heads resolve`);
  ok(g.lasers.every((l) => (l.size === 1 || l.size === 2) && l.max > 0 && (l.min === null || l.min < l.max) && l.slots >= 0 && l.slots <= 3), `${tag}: heads sane`);
  ok(g.modules.every((m) => [m.power, m.ext, m.res, m.inst, m.inert, m.win, m.rate, m.over, m.shat, m.clus].every((v) => v === undefined || (Math.abs(v) <= 100 && v !== 0))), `${tag}: module changes within ±100 %`);
  ok(g.gadgets.length >= 5 && g.gadgets.every((x) => [x.res, x.inst, x.win, x.rate, x.clus].some((v) => v)), `${tag}: gadgets carry changes`);
  const fleet = resolveFleet(g, ["argo-mole"], ["helix-ii.rieger-c3.focus-iii.vaux.xtr", "arbor-mh1", "klein-s2.rieger.nope"]);
  ok(fleet.length === 3 && fleet[0].laser?.k === "helix-ii" && fleet[0].modules.length === 3 && !fleet[0].dropped.length && fleet[1].laser?.k === "arbor-mh2" && fleet[1].dropped.join() === "arbor-mh1"
    && fleet[2].laser?.k === "klein-s2" && fleet[2].modules.map((m) => m.k).join() === "rieger" && fleet[2].dropped.join() === "nope",
    `${tag}: a link's seats: three modules at most, a size-1 head refused on a size-2 seat (stock kept and named), an unknown module named`);
  ok(resolveFleet(g, ["argo-mole"], ["", "", "klein-s2.rieger.focus"])[2].dropped.join() === "focus", `${tag}: modules over the head's slots dropped`);
  ok(resolveFleet(g, [], []).length === 1 && resolveFleet(g, [], [])[0].ship.k === "misc-prospector", `${tag}: no ship in the link: one Prospector`);
  const q2 = D.minerals.find((m) => m.id === "Raw_Quantainium")!;
  ok(JSON.stringify(oreValues(q2)) === '{"res":95,"inst":1000}', `${tag}: Quantainium's own record values (shown beside the fields, never filled in)`);
  const cr = compRows(D, [["Raw_Quantainium", 30], ["Ore_Hadanite", 10], ["", 5]]);
  ok(cr.known.length === 1 && cr.known[0].name === q2.name && (cr.known[0].density ?? 0) > 1 && cr.unknown.join() === "Ore_Hadanite", `${tag}: composition ids not in this build are named, left out of the yield`);
  ok(g.notes.some((n) => n.startsWith("Clearcut Module:")) && notesFor(g, "Clearcut Module").length > 0, `${tag}: the record vs stat sheet notes reach the page`);
  // a stock Prospector on the bot's 15000 kg at 45 %: 5,455 needed, 1,890 top power
  const pro = fleetOutput(resolveFleet(g, ["misc-prospector"], []), []);
  ok(crackability(15000, 45, 150, false, pro).power === "impossible" && pro.maxPower === 1890, `${tag}: stock Prospector (Arbor MH1, 1,890) cannot break the bot's 15,000 kg rock`);
}

if (failed) { console.error(`rockcalc: ${failed} failed`); process.exit(1); }
console.log("rockcalc: all ok");
