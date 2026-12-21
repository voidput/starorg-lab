// Calculator "Read a scan screenshot" (src/resources/scan.ts): the panel text -> numbers, bounds, ore names.
// The samples are the kind of text tesseract.js gives for the ship scan panel: clean, with the usual slips (l for 1,
// O for 0, 5 for S, a % read as 9 or °/o), value under its label, the HUD around the panel, and plain junk.
import { readFileSync } from "node:fs";
import {
  BOUNDS, cleanPixels, lettersOf, matchOre, nameCore, numberOf, parseScan, scaleFor, similarity, toComp, type ScanCandidate,
} from "../src/resources/scan.ts";
import type { ResourcesData } from "../src/resources/data.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };

const D = JSON.parse(readFileSync(new URL("../public/resources.json", import.meta.url), "utf8")) as ResourcesData;
const C: ScanCandidate[] = D.minerals.map((m) => ({ id: m.id, name: m.name, ship: m.kinds.includes("ship") }));

// ---------------------------------------------------------------- tokens
ok(numberOf("8423")?.v === 8423 && numberOf("12,345")?.v === 12345 && numberOf("1,234,567")?.v === 1234567 && numberOf("31,45")?.v === 31.45, "numberOf: plain, thousands, decimal comma");
ok(numberOf("20%")?.pct === true && numberOf("20%")?.v === 20 && numberOf("12.45°/o")?.v === 12.45 && numberOf("2O%")?.v === 20 && numberOf("l2.45%")?.v === 12.45, "numberOf: percent and slips");
ok(numberOf("SOIL") === null && numberOf("ORE") === null && numberOf("MASS") === null && numberOf("") === null && numberOf("1.2.3") === null && numberOf("4-5") === null, "numberOf: words and junk are not numbers");
ok(numberOf("3l.45")?.v === 31.45 && numberOf("8S")?.v === 85 && numberOf(":8423")?.v === 8423 && numberOf("8423.")?.v === 8423, "numberOf: more slips and stray marks");
ok(lettersOf("MA55") === "MASS" && lettersOf("RES1STANCE:") === "RESISTANCE" && lettersOf("AGRlCIUM (0RE)") === "AGRLCIUMORE", "lettersOf");
ok(nameCore("Agricium (Ore)") === "AGRICIUM" && nameCore("Raw Ice") === "ICE" && nameCore("Hephaestanite (R)") === "HEPHAESTANITE" && nameCore("QUANTAINIUM (RAW)") === "QUANTAINIUM", "nameCore: suffixes and prefixes");
ok(nameCore("Aluminium") === "ALUMINUM" && nameCore("QUANTANIUM") === "QUANTAINIUM" && nameCore("Carinite (Pure)") === "CARINITEPURE" && nameCore("AGRICIUM (0RE") === "AGRICIUM", "nameCore: aliases, pure, a half-read bracket");
ok(similarity("GOLD", "GOLD") === 1 && similarity("GOLD", "COLD") === 0.75 && similarity("", "") === 1, "similarity");

// ---------------------------------------------------------------- ore names
const m = (s: string) => matchOre(s, C)?.c.id ?? null;
ok(m("AGRICIUM (ORE)") === "Ore_Agricium" && m("QUANTAINIUM (RAW)") === "Raw_Quantainium" && m("HEPHAESTANITE (RAW)") === "Raw_Hephaestanite", "matchOre: as the panel prints them");
ok(m("AGRlCIUM (0RE)") === "Ore_Agricium" && m("QUANTAlNlUM") === "Raw_Quantainium" && m("LARANlTE (RAW)") === "Raw_Laranite" && m("B0RASE (ORE)") === "Ore_Borase", "matchOre: slips inside the name");
ok(m("ICE (RAW)") === "Raw_Ice" && m("SILICON (RAW)") === "RawSilicon" && m("ALUMINIUM (ORE)") === "Ore_Aluminum" && m("TUNGSTEN") === "Ore_Tungsten", "matchOre: Raw Ice, Raw Silicon, the British spelling");
ok(m("XYZZY") === null && m("GO") === null && m("SCAN RESULTS") === null && m("C-TYPE") === null, "matchOre: unknown names match nothing");
ok(m("COPPER") === "Ore_Copper" && m("COPPPER") === "Ore_Copper" && m("CPR") === null, "matchOre: threshold");

// ---------------------------------------------------------------- whole panels
const clean = `SCAN RESULTS
C-TYPE ASTEROID
MASS: 8423
RESISTANCE: 22%
INSTABILITY: 31.45
COMPOSITION 12.34 SCU
AGRICIUM (ORE) 12.45%
QUANTAINIUM (RAW) 24.32%
INERT MATERIALS 63.23%`;
const a = parseScan(clean, C);
ok(a.mass === 8423 && a.res === 22 && a.inst === 31.45, "clean: mass, resistance, instability");
ok(a.rows.length === 3 && a.rows[0].id === "Ore_Agricium" && a.rows[0].pct === 12.45 && a.rows[1].id === "Raw_Quantainium" && a.rows[2].inert && a.rows[2].pct === 63.23, "clean: composition rows");
ok(a.problems.length === 0, `clean: no problems (${a.problems.join(" | ")})`);
const comp = toComp(a.rows, C);
ok(comp.length === 2 && comp[0][0] === "Ore_Agricium" && comp[0][1] === 12.45 && comp[1][0] === "Raw_Quantainium", "toComp: matched ship ores, inert left out");

// the usual tesseract slips on the HUD font
const garbled = `SCAN RESULTS
MA55 8,423
RESlSTANCE 2O%
INSTABlLlTY 3l.45
C0MPOSITION l2.34 SCU
AGRlCIUM (0RE) l2.45%
QUANTAlNlUM (RAW) 24.32°/o
lNERT MATERlALS 63.23%`;
const b = parseScan(garbled, C);
ok(b.mass === 8423 && b.res === 20 && b.inst === 31.45, `garbled: fields (${b.mass}, ${b.res}, ${b.inst})`);
ok(b.rows.length === 3 && b.rows[0].id === "Ore_Agricium" && b.rows[0].pct === 12.45 && b.rows[1].id === "Raw_Quantainium" && b.rows[1].pct === 24.32 && b.rows[2].inert, "garbled: rows");
ok(b.rows[0].score < 1 && b.rows[0].score >= 0.8, "garbled: a slip shows as a match below 1");
ok(b.problems.length === 0, `garbled: no problems (${b.problems.join(" | ")})`);

// value under its label, the HUD around the panel, labels split in two
const under = `12:44 QT READY
MASS
15 000
RESIS TANCE
45%
INSTABILITY
150.2
COMPOSITION
GOLD (ORE) 30.00%
INERT MATERIALS 70.00%
DIST 1.2 KM`;
const c = parseScan(under, C);
ok(c.mass === 15000 && c.res === 45 && c.inst === 150.2, `under: fields (${c.mass}, ${c.res}, ${c.inst})`);
ok(c.rows.length === 2 && c.rows[0].id === "Ore_Gold" && c.rows[0].pct === 30, "under: rows; the distance line is not a row");

// a % read as a 9, a decimal point lost: left empty, named, not clamped
const bad = `MASS 8423
RESISTANCE 229
INSTABILITY 31.45
AGRICIUM (ORE) 1245%
INERT MATERIALS 87.55%`;
const e = parseScan(bad, C);
ok(e.res === null && e.rejected.res === "229" && e.problems.some((p) => p.startsWith("Resistance read as \"229\"") && p.includes("read as a 9")), "bad: resistance over 100 % left empty and named");
ok(e.rows[0].pct === null && e.rows[0].id === "Ore_Agricium" && e.problems.some((p) => p.includes("over 100 %")), "bad: a share over 100 % left empty");
ok(e.mass === 8423 && e.inst === 31.45, "bad: the other fields still read");

// shares that do not add up; an unknown ore; a missing field
const off = `MASS 9100
RESISTANCE 30%
TARANITE (RAW) 40.00%
FOOBARITE 20.00%
INERT MATERIALS 20.00%`;
const f = parseScan(off, C);
ok(f.inst === null && f.problems.includes("Instability: not found."), "off: missing field named");
ok(f.rows.length === 3 && f.rows[1].id === null && f.problems.some((p) => p.includes("\"FOOBARITE\"")), "off: unknown ore kept as a row, named");
ok(f.problems.some((p) => p.includes("add up to 80 %")), "off: total check");
ok(toComp(f.rows, C).length === 1, "toComp: unknown rows left out");

// out of range mass, negative instability, junk
ok(parseScan("MASS 0\nRESISTANCE 10%\nINSTABILITY -5", C).mass === null && parseScan("MASS 0", C).rejected.mass === "0", "bounds: mass 0 left empty");
ok(parseScan("INSTABILITY -5", C).inst === null && BOUNDS.inst[0] === 0, "bounds: negative instability left empty");
const junk = parseScan("~~~ ||| \n\n 0O0O \n lorem ipsum 7 \n%%%%", C);
ok(junk.mass === null && junk.res === null && junk.inst === null && junk.rows.length === 0 && junk.problems.length === 3, "junk: nothing read, three fields not found");
ok(parseScan("", C).problems.length === 3 && parseScan(null as unknown as string, C).rows.length === 0, "empty text");
// a hand / ROC scan: the mineral is not ship-mined, matched but not put in the calculator's composition
const roc = parseScan("MASS 12\nRESISTANCE 0%\nINSTABILITY 0\nHADANITE 100%", C);
ok(roc.rows[0]?.id === "Hadanite" && toComp(roc.rows, C).length === 0, "hand-mined gem: matched, not a ship ore");

// a row with another number after the share: the token with the % sign is the share
const extra = parseScan("MASS 9000\nRESISTANCE 20%\nINSTABILITY 40\nAGRICIUM (ORE) 12.45% 87\nQUANTAINIUM (RAW) 24.32% 64\nINERT MATERIALS 63.23%", C);
ok(extra.rows[0]?.pct === 12.45 && extra.rows[1]?.pct === 24.32 && extra.rows[0].id === "Ore_Agricium" && !extra.problems.some((p) => p.includes("add up")), `share with a % wins over a later number (${extra.rows.map((r) => r.pct).join()})`);
// share before the name
const first = parseScan("MASS 9000\nRESISTANCE 20%\nINSTABILITY 40\n24.32% QUANTAINIUM (RAW)\n75.68% INERT MATERIALS", C);
ok(first.rows.length === 2 && first.rows[0].id === "Raw_Quantainium" && first.rows[0].pct === 24.32 && first.rows[1].inert && !first.problems.includes("No composition rows found."), "share written before the name");
// no % anywhere: the last number, as before
ok(parseScan("GOLD (ORE) 30", C).rows[0]?.pct === 30, "no % sign: the last number is the share");

// untrusted input: long lines and many lines stay fast
const t0 = Date.now();
parseScan(`${"MASS ".repeat(5000)}\n${"9".repeat(50000)}\n${"A1 ".repeat(20000)}\n`.repeat(50), C);
ok(Date.now() - t0 < 1500, `long input stays fast (${Date.now() - t0} ms)`);

// ---------------------------------------------------------------- pixels
const dark = [10, 10, 10, 255, 200, 230, 255, 255, 10, 10, 10, 255, 12, 12, 12, 255];
const p = cleanPixels(dark, 4);
ok(p.inverted && p.grey[1] < p.grey[0] && p.grey[0] === 255 && p.grey[1] === 0, "cleanPixels: light text on dark turned dark on light, stretched");
const light = cleanPixels([250, 250, 250, 255, 20, 20, 20, 255, 240, 240, 240, 255, 250, 250, 250, 255], 4);
ok(!light.inverted && light.grey[1] < light.grey[0], "cleanPixels: dark on light kept");
ok(scaleFor(600) === 3 && scaleFor(900) === 2 && scaleFor(2560) === 1, "scaleFor");

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("scan: ok");
