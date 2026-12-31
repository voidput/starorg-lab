// Ship pages (src/ship/model.ts): the join over the data files, places, rivals, names a link may use, the address.
// Run: node --no-warnings tests/ship.test.ts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { shipPage } from "../src/shared/shipPage.ts";
import { factoryLook, hullOf, SHEET, sheetCell, sheetOrder, paintPixels, paintsOf, type HullFile, type PaintFile } from "../src/ship/art.ts";
import {
  addressOf, AXES, buildShips, family, findShips, METRICS, metric, parseState, peersOf, placeOf, resolveShip, rivals, shapeOf, shipNames, standouts, stateIn, toolLinks, toQuery, valueOf, type Files,
} from "../src/ship/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const files: Files = { cd: { L: load("loadout.json"), T: load("ttk.json") }, cargo: load("cargo.json"), repair: load("repair.json"), rrr: load("rrr.json") };
const rows = buildShips(files), get = (id: string) => rows.find((r) => r.id === id)!;

/** size of a WebP with alpha (VP8X header) */
const webpSize = (f: string) => { const b = readFileSync(new URL(`../public/${f}`, import.meta.url)); return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; };
// the join
ok(rows.length > 200 && new Set(rows.map((r) => r.id)).size === rows.length, `every ship once (${rows.length})`);
ok(!rows.some((r) => /^(probe_|EAObjective|Orbital_Sentry)/.test(r.id)), "satellites, sentries and props have no page");
const black = get("DRAK_Cutlass_Black"), hull = get("MISC_Hull_C"), gladius = get("AEGS_Gladius");
ok(black.cargo?.scu === files.cargo!.ships.find((s) => s.id === black.id)!.scu && black.maker === "Drake Interplanetary", "cargo and maker of a ship");
ok(!gladius.cargo && valueOf(metric("cargo"), gladius) === null, "a ship without a hold has no cargo figure, not 0");
const bare = buildShips({ cd: { L: files.cd.L } });
ok(bare.length === rows.length && bare.every((r) => !r.ttk && !r.cargo && METRICS.every((m) => { const v = valueOf(m, r); return v === null || Number.isFinite(v); })), "only the loadout file: every ship still has a page");

// places
const p = placeOf(metric("cargo"), hull, peersOf(rows, hull, "all"))!;
const more = rows.filter((r) => !r.special && (r.cargo?.scu ?? 0) > hull.cargo!.scu).length;
ok(p.place === more + 1 && p.value === hull.cargo!.scu, "a place is one more than the ships ahead");
const em = metric("em"), quiet = [...rows].filter((r) => !r.special && valueOf(em, r) !== null).sort((a, b) => valueOf(em, a)! - valueOf(em, b)!)[0];
ok(placeOf(em, quiet, peersOf(rows, quiet, "all"))!.place === 1, "less is better for a signature");
ok(rows.every((r) => METRICS.every((m) => { const x = placeOf(m, r, peersOf(rows, r, "size")); return !x || (x.place >= 1 && x.place <= x.of && x.share >= 0 && x.share <= 1); })), "every place is within its count");
const ed = rows.find((r) => r.special)!;
ok(peersOf(rows, ed, "size").filter((r) => r.special).length === 1 && peersOf(rows, gladius, "all").every((r) => !r.special), "special editions are not counted, except the ship itself");
const st = standouts(hull, peersOf(rows, hull, "size"));
ok(st.best.some((x) => x.m.key === "cargo") && st.best.every((x) => x.p.share >= 0.75) && st.worst.every((x) => x.p.share <= 0.25), "the Hull C stands out for cargo");

// comparisons
ok(family(rows, black).some((r) => r.id === "DRAK_Cutlass_Red") && !family(rows, black).some((r) => r.id === black.id), "the Cutlass line");
ok(rivals(rows, gladius).length > 0 && rivals(rows, gladius).every((r) => r.size === gladius.size && !r.special && r.id !== gladius.id), "rivals share the size and are no special editions");
ok(findShips(rows, { q: "", maker: "", size: null, special: false }).every((r) => !r.special) && findShips(rows, { q: "wikelo", maker: "", size: null, special: false }).length > 0, "special editions show when searched for");

// names a link may use (RSI+ sends the RSI site's name and maybe its ship code)
for (const [name, id] of [["DRAK_Cutlass_Black", "DRAK_Cutlass_Black"], ["Cutlass Black", "DRAK_Cutlass_Black"], ["Hull C", "MISC_Hull_C"], ["C2 Hercules", "CRUS_Starlifter_C2"], ["Ares Ion", "CRUS_Starfighter_Ion"],
  ["Ares Inferno ", "CRUS_Starfighter_Inferno"], ["F7C-M Super Hornet Heartseeker Mk I", "ANVL_Hornet_F7CM_Heartseeker"], ["MPUV Tractor", "ARGO_MPUV_1T"], ["Dragonfly Black", "DRAK_Dragonfly"], ["Pirate Gladius", "AEGS_Gladius_PIR"], ["Aurora Mk I LX", "RSI_Aurora_GS_LX"]] as const)
  ok(resolveShip(rows, name)?.id === id, `"${name}" opens ${id}`);
ok(resolveShip(rows, "Renamed Hull", "AEGS_Gladius")?.id === "AEGS_Gladius", "an unknown name with a known code opens the code's ship");
for (const name of ["Merchantman", "Ursa", "nonsense", ""]) ok(resolveShip(rows, name) === undefined, `"${name}" opens nothing, not some other ship`);

// address
ok(shipPage("DRAK_Cutlass_Black") === "./ship.html?ship=DRAK_Cutlass_Black" && shipPage("Hull C", "ptu", "cargo") === "./ship.html?ship=Hull+C&channel=ptu&tab=cargo", "the address other pages use");
const s0 = parseState("?ship=Cutlass%20Black&code=DRAK_Cutlass_Black&channel=ptu&tab=combat&among=all&with=AEGS_Gladius,<x>");
ok(s0.ship === "Cutlass Black" && s0.code === "DRAK_Cutlass_Black" && s0.tab === "combat" && s0.peers === "all" && s0.add.join() === "AEGS_Gladius", "an address is read");
ok(JSON.stringify(parseState(`?${toQuery(s0)}`)) === JSON.stringify(s0) && toQuery(parseState("?tab=zzz")) === "", "an address survives a round trip, defaults left out");
ok(toolLinks(gladius, "live").every((l) => l.id !== "cargo" && l.id !== "trade") && toolLinks(hull, "live").some((l) => l.href === `./trade.html?ship=MISC_Hull_C&scu=${hull.cargo!.scu}`), "tool links only where the tool has the ship");

ok(JSON.stringify(load("ship-names.json")) === JSON.stringify(shipNames(files.cd.L)), "ship-names.json matches loadout.json (npm run bake:ship-names)");
ok(resolveShip(rows, "M50")?.id === "ORIG_m50" && resolveShip(rows, "C8R Pisces")?.id === "ANVL_C8R_Pisces", "M50 and C8R Pisces by the RSI site's names");

const h0 = stateIn({ search: "", hash: "#ship=Cutlass%20Black&tab=paints" });
ok(h0.hash && h0.st.ship === "Cutlass Black" && h0.st.tab === "paints" && addressOf(h0.st, true) === "#ship=Cutlass+Black&tab=paints", "a ship after # is read and stays there");
ok(!stateIn({ search: "?ship=Arrow", hash: "#s-guns" }).hash && addressOf(stateIn({ search: "?ship=Arrow", hash: "" }).st, false) === "?ship=Arrow", "a normal link stays a normal link");

// the radar
const shape = shapeOf(gladius, peersOf(rows, gladius, "size"));
ok(shape.length === AXES.length && shape.every((v) => v !== null && v >= 0 && v <= 1), "a share for every axis");
ok(shape[AXES.findIndex((a) => a.key === "cargo")] === 0, "no hold counts as 0 on the cargo axis");
ok(shapeOf(bare.find((r) => r.id === "AEGS_Gladius")!, bare)[AXES.findIndex((a) => a.key === "cargo")] === null, "an axis without any data is null, not 0");

// pictures and paints
const hulls = load("hulls.json") as HullFile, paints = load("paints.json") as PaintFile, file = (dir: string, v: string) => existsSync(new URL(`../public/hulls/${dir}/${v}.webp`, import.meta.url));
ok(Object.keys(hulls).length > 250 && Object.values(hulls).every((d) => ["paint", "bare", "thumb"].every((v) => file(d, v))), "every hull in hulls.json has its three pictures");
ok(paints.drawn.every((d) => file(d, "paint") && file(d, "bare")), "every hull marked as drawn has both paint pictures");
ok(paints.build === files.cd.L.build, "paints are of the same build as the ships");
ok(Object.values(paints.ships).flat().every((i) => paints.paints[i]?.slice(1, 4).every((c) => /^[0-9a-f]{6}$/.test(String(c)))), "every paint has three colours");
// flat pictures only: nothing under public/ may be a 3D model somebody could take and use
const served = readdirSync(new URL("../public/", import.meta.url), { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
ok(!served.some((f) => /\.(glb|gltf|stl|obj|fbx|blend|ply|3mf|usd[acz]?|dae|cga|cgf|skin)$/i.test(f.name)), "no 3D model file is served");
ok(served.filter((f) => /[\\/]hulls([\\/]|$)/.test(f.parentPath)).every((f) => /^(thumb|paint|bare)\.webp$/.test(f.name)), "public/hulls holds only the known flat pictures");
const order = sheetOrder(hulls), dim = webpSize("hull-sheet.webp");
ok(dim[0] === SHEET.w * SHEET.cols && dim[1] === SHEET.h * Math.ceil(order.length / SHEET.cols), "the sheet of all hulls has a cell for each (build_hulls.py --sheet)");
ok(sheetCell(order, order[0])?.position === "0% 0%" && sheetCell(order, order[SHEET.cols - 1])?.position === "100% 0%" && !sheetCell(order, "nope"), "cells are found by folder name");
const looks = paintsOf(paints, "DRAK_Cutlass_Black");
ok(looks[0].name === "Factory look" && looks.some((l) => l.name === "Cutlass Coalfire" && l.colours[1] === "aa0000"), "the Cutlass Black's looks");
const opens = (id: string) => factoryLook(paints, id, hullOf(hulls, id)?.dir);
ok(opens("DRAK_Cutlass_Black")?.name === "Factory look" && opens("ORIG_300i")?.name === "Factory look" && opens("AEGS_Javelin")?.name.includes("not known") && !factoryLook(null, "x", "x"), "a page opens on the factory paint, in grey when its colours are not known");
ok(Object.keys(hulls).every((id) => opens(id)), "every ship with a picture opens painted");
ok(paintsOf(paints, "nope").length === 0 && hullOf(null, "x") === undefined, "unknown ships have no picture and no paints");
const px = paintPixels(new Uint8ClampedArray([0, 0, 0, 255, 128, 128, 128, 255, 9, 9, 9, 0]), new Uint8ClampedArray([200, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 0]), ["ff0000", "00ff00", "0000ff"]);
ok(px[0] > 100 && px[1] === 0 && px[4] === px[5] && px[4] > 100 && px[11] === 0, "a primary panel takes the first colour, a bare one keeps its own");
const night = paintPixels(new Uint8ClampedArray([40, 40, 40, 255]), new Uint8ClampedArray([255, 0, 0, 255]), ["000000", "000000", "000000"]);
ok(night[0] > 30 && night[0] < 90, "black paint keeps its reflections");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("ship: all ok");
