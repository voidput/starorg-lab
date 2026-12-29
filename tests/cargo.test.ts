// Cargo grids (src/cargo/model.ts): the box placement, the floor plan, the page state and its link, and the baked
// public/cargo.json.
// Run: node --no-warnings tests/cargo.test.ts
import { readFileSync } from "node:fs";
import {
  autoLoad, BAY_GAP, baysOf, bestMods, fitted, modsOf, modsText, parseMods, BOX, cleanVehicles, countsText, DEFAULT_SHIP, duration, largestBox, limitMatters, listed, MAX_COUNT, MAX_VEHICLES, onlySize, pack, padOf, parseState, placesWith,
  planOf, scuOf, SIZES, toQuery,
  type CargoData, type Grid, type Loading, type Packing, type Pad, type Ship,
} from "../src/cargo/model.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const ship = (grids: Grid[]): Ship => ({ id: "T", name: "Test", role: "", scu: grids.reduce((a, g) => a + g.d[0] * g.d[1] * g.d[2] * g.c, 0), grids });
const counts = (p: Packing) => p.placed.join(",");

/** every box inside its bay, no two boxes in one cell, every box on the floor or fully on boxes */
function sound(s: Ship, p: Packing): string {
  const bays = baysOf(s), occ = bays.map((b) => new Uint8Array(b.d[0] * b.d[1] * b.d[2]));
  const at = (bay: number, x: number, y: number, z: number) => x + bays[bay].d[0] * (y + bays[bay].d[1] * z);
  // lowest first, so a box's support is in before the box
  for (const b of [...p.boxes].sort((a, c) => a.z - c.z)) {
    const d = bays[b.bay]?.d;
    if (!d) return "box in a bay the ship does not have";
    if (b.x < 0 || b.y < 0 || b.z < 0 || b.x + b.w > d[0] || b.y + b.l > d[1] || b.z + b.h > d[2]) return `a ${b.size} SCU box sticks out of its bay`;
    const [short, long, high] = BOX[b.size];
    if (b.h !== high || Math.min(b.w, b.l) !== short || Math.max(b.w, b.l) !== long) return `a ${b.size} SCU box has the wrong shape`;
    for (let x = b.x; x < b.x + b.w; x++) for (let y = b.y; y < b.y + b.l; y++) {
      if (b.z > 0 && !occ[b.bay][at(b.bay, x, y, b.z - 1)]) return `a ${b.size} SCU box hangs in the air`;
      for (let z = b.z; z < b.z + b.h; z++) {
        if (occ[b.bay][at(b.bay, x, y, z)]) return "two boxes share a cell";
        occ[b.bay][at(b.bay, x, y, z)] = 1;
      }
    }
  }
  return "";
}

// ---- box table ----
ok(SIZES.every((s) => BOX[s][0] * BOX[s][1] * BOX[s][2] === s), "a box's cells multiply to its SCU");
ok(SIZES.every((s) => BOX[s][0] <= BOX[s][1]), "box sides are short, long, height");

// ---- pack: full loads ----
{
  // 4 x 6 x 4 (a Caterpillar module): four 24s, nothing else
  const s = ship([{ n: "Module", d: [4, 6, 4], c: 1 }]), p = pack(s);
  ok(counts(p) === "0,0,0,0,0,4,0" && p.scu === 96, `4x6x4 takes four 24 SCU boxes, got ${counts(p)}`);
  ok(sound(s, p) === "", `4x6x4: ${sound(s, p)}`);
}
{
  // 2 x 4 x 1 (Avenger Titan): height 1 rules out the 8, two 4s fit
  const p = pack(ship([{ n: "Main", d: [2, 4, 1], c: 1 }]));
  ok(counts(p) === "0,0,2,0,0,0,0", `2x4x1 takes two 4 SCU boxes, got ${counts(p)}`);
}
{
  // 5 x 8 x 3: two 32s on the floor, 4s on top of them, 2s in the odd column (Zeus CL main grid)
  const s = ship([{ n: "Main", d: [5, 8, 3], c: 1 }]), p = pack(s);
  ok(counts(p) === "0,12,8,0,0,0,2" && p.scu === s.scu, `5x8x3 full load, got ${counts(p)}`);
  ok(sound(s, p) === "", `5x8x3: ${sound(s, p)}`);
}
{
  // a box lies across the bay when it does not fit along it
  const p = pack(ship([{ n: "Wide", d: [4, 2, 2], c: 1 }]));
  ok(counts(p) === "0,0,0,0,1,0,0" && p.boxes[0].w === 4 && p.boxes[0].l === 2, "a 16 lies across a 4x2x2 bay");
  // and never stands on end: 2 x 2 x 8 high takes 8s, not a 32
  ok(counts(pack(ship([{ n: "Tall", d: [2, 2, 8], c: 1 }]))) === "0,0,0,4,0,0,0", "a 32 does not stand on end");
}
{
  // count: one bay per grid of the ship
  const s = ship([{ n: "Module", d: [4, 6, 4], c: 4 }, { n: "Walkway", d: [4, 1, 2], c: 4 }]);
  ok(baysOf(s).length === 8 && baysOf(s)[1].label === "Module 2" && baysOf(ship([{ n: "Main", d: [1, 1, 1], c: 1 }]))[0].label === "Main", "bays: one per grid, numbered when there are several");
  ok(pack(s).scu === s.scu, "a ship with several grids fills up");
}

// ---- pack: the boxes asked for ----
{
  const s = ship([{ n: "Module", d: [4, 6, 4], c: 1 }]);
  const p = pack(s, { counts: [3, 0, 0, 0, 0, 2, 0] });
  ok(counts(p) === "3,0,0,0,0,2,0" && p.scu === 51 && scuOf(p.left) === 0, "the boxes asked for go in, no more");
  ok(sound(s, p) === "", `asked boxes: ${sound(s, p)}`);
  const over = pack(s, { counts: [0, 0, 0, 0, 0, 9, 2] });
  ok(counts(over) === "0,0,0,0,0,4,0" && over.left.join(",") === "0,0,0,0,0,5,2", "boxes with no room are counted as left over");
  const rest = pack(s, { counts: [0, 0, 0, 0, 0, 2, 0], fill: true });
  ok(rest.scu === s.scu && rest.placed[5] === 4, "fill: the asked boxes stay and the free cells are filled");
  ok(pack(s, { counts: [0, 0, 0, 0, 0, 0, 0] }).boxes.length === 0, "all zero is an empty ship, not a full load");
  ok(pack(s, { counts: null }).scu === s.scu, "no counts is a full load");
}

// ---- the sizes a grid's record lists ----
{
  const small: Grid = { n: "Main", d: [4, 5, 2], c: 1, max: [2, 1, 1] };
  ok(listed(small, 2) && !listed(small, 4) && !listed(small, 16), "max 2x1x1 lists boxes up to 2 SCU");
  // the record's sides are in no fixed order: 2 x 2 x 8 lists a 32 (2 x 8 x 2)
  ok(listed({ n: "Main", d: [5, 8, 3], c: 1, max: [2, 2, 8] }, 32), "the largest item is compared side by side, any way round");
  const only32: Grid = { n: "Main", d: [8, 8, 6], c: 1, max: [2, 8, 2], min: [2, 8, 2] };
  ok(listed(only32, 32) && !listed(only32, 24) && !listed(only32, 1), "min 2x8x2 lists 32 SCU boxes only");
  const s = ship([small]);
  ok(pack(s).placed[4] === 2 && pack(s, { limit: true }).placed[4] === 0 && pack(s, { limit: true }).scu === s.scu, "limit: the grid fills with listed sizes only");
  ok(limitMatters(s) && !limitMatters(ship([{ n: "Main", d: [2, 4, 1], c: 1, max: [2, 2, 1] }])), "limitMatters: only when the full load changes");
  ok(largestBox(s) === 16 && largestBox(s, true) === 2 && largestBox(ship([{ n: "Main", d: [1, 1, 1], c: 1 }])) === 1, "largestBox with and without the listed sizes");
}

// ---- floor plan ----
{
  const s = ship([{ n: "A", d: [4, 6, 4], c: 4 }, { n: "B", d: [1, 5, 4], c: 4 }, { n: "C", d: [5, 4, 3], c: 1 }]), bays = baysOf(s), plan = planOf(bays);
  ok(plan.spots.length === bays.length, "one spot per bay");
  const hit = bays.some((a, i) => bays.some((b, j) => j > i
    && plan.spots[i].x < plan.spots[j].x + b.d[0] + BAY_GAP && plan.spots[j].x < plan.spots[i].x + a.d[0] + BAY_GAP
    && plan.spots[i].y < plan.spots[j].y + b.d[1] + BAY_GAP && plan.spots[j].y < plan.spots[i].y + a.d[1] + BAY_GAP));
  ok(!hit, "bays do not touch");
  ok(bays.every((b, i) => plan.spots[i].x + b.d[0] <= plan.w && plan.spots[i].y + b.d[1] <= plan.l), "the plan's size holds every bay");
  ok(plan.spots.some((p) => p.y > 0), "a long list of bays wraps to a second row");
  ok(planOf([]).w === 0 && planOf(baysOf(ship([{ n: "Main", d: [3, 2, 1], c: 1 }]))).w === 3, "empty and single-bay plans");
}

// ---- state and link ----
{
  const st = parseState("?v=DRAK_Caterpillar,RSI_Zeus_CL:1.0.0.0.0.2.0,DRAK_Cutlass_Black::f,MISC_Hull_C:0.0.0.0.0.0.9:f&channel=ptu");
  ok(st.channel === "ptu" && st.vehicles.length === 4, "link: channel and four ships");
  ok(st.vehicles[0].counts === null && !st.vehicles[0].limit, "link: a bare id is a full load");
  ok(st.vehicles[1].counts?.join() === "1,0,0,0,0,2,0", "link: counts by size");
  ok(st.vehicles[2].counts === null && st.vehicles[2].limit, "link: ::f keeps to the listed sizes on a full load");
  ok(st.vehicles[3].limit && st.vehicles[3].counts?.[6] === 9, "link: counts and :f together");
  ok(toQuery(st) === "channel=ptu&v=DRAK_Caterpillar,RSI_Zeus_CL:1.0.0.0.0.2.0,DRAK_Cutlass_Black::f,MISC_Hull_C:0.0.0.0.0.0.9:f", `link round trip, got ${toQuery(st)}`);
  ok(parseState(`?${toQuery(st)}`).vehicles.length === 4, "a link parses back");

  ok(parseState("").vehicles.map((v) => v.id).join() === DEFAULT_SHIP, "nothing saved, no link: the default ship");
  ok(parseState("", { vehicles: [] }).vehicles.length === 0, "an emptied floor stays empty");
  ok(parseState("?v=", { vehicles: [{ id: "X" }] }).vehicles.length === 0, "the link wins over what was saved");
  ok(parseState("", { vehicles: [{ id: "A_B", counts: [1, 2, 3, 4, 5, 6, 7], limit: true }] }).vehicles[0].counts?.[6] === 7, "saved ships come back");

  const many = cleanVehicles(Array.from({ length: 20 }, () => ({ id: "A" })));
  ok(many.length === MAX_VEHICLES, "no more ships than the floor takes");
  const odd = cleanVehicles([{ id: "<b>" }, { id: "OK", counts: [1, 2] }, { id: "OK2", counts: [-5, 1e9, 2.6, NaN, "4", 0, 0] }, null, 7]);
  ok(odd.length === 2 && odd[0].counts === null && odd[1].counts?.join() === `0,${MAX_COUNT},3,0,0,0,0`, "bad ids are dropped, bad counts are cleaned");
  ok(countsText([4, 0, 0, 0, 0, 18, 2]) === "2 × 32, 18 × 24, 4 × 1 SCU" && countsText([0, 0, 0, 0, 0, 0, 0]) === "", "countsText: largest first");
}

// ---- loading and landing ----
{
  const rules: Loading = { load: 120, unload: 100, fee: 150, box: { 1: [2, 2, 30], 2: [3, 3, 55], 4: [5, 5, 100], 8: [8, 8, 190], 16: [12, 12, 360], 24: [15, 15, 495], 32: [18, 18, 680] } };
  const a = autoLoad([2, 0, 0, 0, 0, 0, 3], rules);
  ok(a?.boxes === 5 && a.load === 120 + 4 + 54 && a.unload === 100 + 4 + 54 && a.fee === 150 + 60 + 2040, "auto-load: base plus each box");
  ok(autoLoad([0, 0, 0, 0, 0, 0, 0], rules) === null && autoLoad([1, 0, 0, 0, 0, 0, 0], null) === null, "auto-load: nothing without boxes or rules");
  ok(autoLoad([1, 0, 0, 0, 0, 0, 0], { ...rules, box: {} }) === null, "auto-load: no figure when a box size has no value");
  // fewer, larger boxes are quicker and cheaper for the same SCU
  ok(autoLoad([32, 0, 0, 0, 0, 0, 0], rules)!.fee > autoLoad([0, 0, 0, 0, 0, 0, 1], rules)!.fee, "auto-load: 32 x 1 SCU costs more than 1 x 32");

  const pads: Pad[] = [{ n: "Tiny", s: [12, 16, 6] }, { n: "XSmall", s: [24, 32, 12] }, { n: "Small", s: [48, 48, 16], l: "S" }, { n: "Medium", s: [56, 88, 18], l: "M" }, { n: "Large", s: [72, 128, 36], l: "L" }, { n: "XLarge", s: [160, 272, 64], l: "XL" }];
  const boxed = (bb: [number, number, number]): Ship => ({ ...ship([{ n: "a", d: [1, 1, 1], c: 1 }]), bb });
  ok(padOf(boxed([12.25, 17.25, 4.5]), pads)?.n === "XSmall", "pad: an Arrow is XSmall");
  ok(padOf(boxed([26.5, 37.5, 11.5]), pads)?.l === "S", "pad: a Cutlass Black is Small");
  ok(padOf(boxed([39.5, 13.4, 111.5]), pads)?.n === "Large", "pad: a record with its length on z (Caterpillar)");
  ok(padOf(boxed([94, 70, 23]), pads)?.n === "XLarge", "pad: too wide for Large is XLarge, the ship is not turned");
  ok(padOf(boxed([210, 475, 85]), pads) === null, "pad: larger than the largest size");
  ok(padOf(ship([{ n: "a", d: [1, 1, 1], c: 1 }]), pads) === undefined && padOf(boxed([1, 1, 1]), []) === undefined, "pad: unknown without a box or sizes");

  ok(onlySize(ship([{ n: "a", d: [8, 8, 6], c: 8, max: [2, 8, 2], min: [2, 8, 2] }])) === 32, "a ship whose grids list 32 SCU boxes only");
  ok(onlySize(ship([{ n: "a", d: [8, 8, 6], c: 1, max: [2, 8, 2], min: [2, 8, 2] }, { n: "b", d: [2, 2, 2], c: 1, max: [2, 2, 2] }])) === 0, "one grid without a smallest item: not one size only");
  ok(onlySize(ship([{ n: "a", d: [4, 6, 4], c: 1, max: [2, 6, 2] }])) === 0, "an ordinary grid takes several sizes");

  ok(duration(45) === "45 s" && duration(120) === "2 min" && duration(372) === "6 min 12 s" && duration(3840) === "1 h 4 min" && duration(7200) === "2 h", "duration text");
  const places = [{ n: "A", sys: "Pyro", ld: 1 as const, fe: 1 as const }, { n: "B", sys: "Stanton", fe: 1 as const }, { n: "C", sys: "Stanton", ld: 1 as const, dk: 1 as const }];
  ok(placesWith(places, "ld").map((p) => p.n).join() === "A,C" && placesWith(places, "ld", "Stanton").map((p) => p.n).join() === "C" && placesWith(undefined, "fe").length === 0, "places by service and system");
}

// ---- the baked data ----
{
  const data = read("cargo.json") as CargoData;
  ok(typeof data.build === "string" && data.channel === "live" && data.cell === 1.25, "cargo.json: build, channel, cell size");
  {
    // modules: one a bay, unknown ones dropped, a ship with none is itself
    const g = (n: string, d: [number, number, number]): Grid => ({ n, d, c: 1 });
    const m: Ship = { ...ship([g("Main", [2, 2, 2])]), mods: [{ p: "Module", n: "Cargo", scu: 16, grids: [g("Lift", [2, 2, 2]), g("Module", [2, 2, 2])] }, { p: "Module", n: "Medical", scu: 1, grids: [g("Module medical", [1, 1, 1])] }, { p: "Rear module", n: "Rear cargo", scu: 4, grids: [g("Rear main", [2, 2, 1])] }] };
    ok(fitted(m, []) === m && fitted(m, undefined) === m && fitted(ship([]), [0]).scu === 0, "no module: the ship as it is");
    ok(String(modsOf(m, [1, 0, 7, 2, 2])) === "1,2" && String(modsOf(m, [0, 1])) === "0", "one module a bay, the first chosen keeps it; unknown ones are dropped");
    const f = fitted(m, [0, 2]);
    ok(f.scu === 28 && f.grids.map((x) => x.n).join("|") === "Main|Cargo module lift|Module|Rear main", `modules add grids and SCU, got ${f.scu} ${f.grids.map((x) => x.n).join("|")}`);
    ok(pack(f).scu === 28 && String(bestMods(m)) === "0,2", "a fitted ship packs like any other; the largest module of each bay");
    ok(String(parseMods("0.2")) === "0,2" && String(parseMods("x.-1.2.2")) === "2" && parseMods(7).length === 0 && modsText([0, 2]) === "0.2", "modules of a link");
    const st = { channel: "live", vehicles: [{ id: "A", counts: null, limit: false, mods: [0, 2] }, { id: "B", counts: null, limit: true }, { id: "C", counts: null, limit: false }] };
    ok(toQuery(st) === "v=A:::0.2,B::f,C" && JSON.stringify(parseState(`?${toQuery(st)}`).vehicles) === JSON.stringify(st.vehicles), `modules in the link, got ${toQuery(st)}`);
  }
  ok(Array.isArray(data.ships) && data.ships.length > 50, "cargo.json: ships");
  ok(new Set(data.ships.map((s) => s.id)).size === data.ships.length, "ship ids are unique");
  ok(data.ships.some((s) => s.id === DEFAULT_SHIP), "the default ship is in the data");
  ok(data.ships.every((s) => (s.scu > 0 && s.grids.length > 0) || (s.mods ?? []).some((m) => m.scu > 0)), "every ship carries cargo, in its own grids or in a module");
  ok(data.ships.every((s) => (s.mods ?? []).every((m) => m.p && m.n && m.scu > 0 && m.scu === m.grids.reduce((a, g) => a + g.d[0] * g.d[1] * g.d[2] * g.c, 0))), "a module's SCU is the sum of its grids");
  const galaxy = data.ships.find((s) => s.id === "RSI_Galaxy");
  if (galaxy) {
    const cargoMod = (galaxy.mods ?? []).findIndex((m) => m.n === "Cargo");
    ok(cargoMod >= 0 && fitted(galaxy, [cargoMod]).scu === galaxy.scu + galaxy.mods![cargoMod].scu, "Galaxy: the cargo module adds its grids");
    ok(String(bestMods(galaxy)) === String([cargoMod]), "Galaxy: the cargo module is the one with the most cargo");
    const full = fitted(galaxy, bestMods(galaxy));
    ok(pack(full).scu === full.scu && sound(full, pack(full)) === "", "Galaxy with the cargo module: a full load fills every cell");
  }
  ok(data.ships.every((s) => s.grids.every((g) => g.c >= 1 && g.d.length === 3 && g.d.every((n) => Number.isInteger(n) && n >= 1))), "every grid is whole cells");
  ok(data.ships.every((s) => s.scu === s.grids.reduce((a, g) => a + g.d[0] * g.d[1] * g.d[2] * g.c, 0)), "a ship's SCU is the sum of its grids");
  const t0 = performance.now();
  for (const s of data.ships) {
    const p = pack(s), why = sound(s, p);
    ok(p.scu === s.scu, `${s.name}: a full load fills every cell (${p.scu} of ${s.scu})`);
    ok(why === "", `${s.name}: ${why}`);
    const lim = pack(s, { limit: true });
    ok(sound(s, lim) === "" && lim.scu <= s.scu, `${s.name}: a full load of listed sizes is sound`);
    ok(lim.boxes.every((b) => listed(baysOf(s)[b.bay].grid, b.size)), `${s.name}: listed sizes only`);
  }
  ok(performance.now() - t0 < 2000, "every ship packs twice in under 2 s");
  const hull = data.ships.find((s) => s.id === "MISC_Hull_C");
  ok(!hull || counts(pack(hull, { limit: true })) === `0,0,0,0,0,0,${hull.scu / 32}`, "Hull C carries 32 SCU boxes only");
  ok(!hull || onlySize(hull) === 32, "Hull C: its grids list one box size");
  ok(data.ships.filter((s) => onlySize(s)).length <= 3, "one-size-only ships are the exception");
  // the loading rules, the pad sizes and the places are baked when their sources are of the same build
  if (data.loading) {
    ok(SIZES.every((s) => data.loading!.box[String(s)]?.length === 3) && data.loading.load >= 0 && data.loading.fee >= 0, "cargo.json: auto-loading values for every box size");
    ok(data.ships.every((s) => autoLoad(pack(fitted(s, bestMods(s))).placed, data.loading) !== null), "every ship's full load (modules in) has an auto-loading figure");
  }
  if (data.pads) {
    ok(data.pads.length >= 4 && data.pads.every((p, i) => i === 0 || p.s.every((n, a) => n >= data.pads![i - 1].s[a])), "cargo.json: pad sizes, smallest first");
    ok(data.ships.every((s) => !s.bb || padOf(s, data.pads) !== undefined), "every ship with a bounding box gets a pad answer");
    const cat = data.ships.find((s) => s.id === DEFAULT_SHIP);
    ok(!cat?.bb || padOf(cat, data.pads)?.n === "Large", "the Caterpillar fits a Large pad");
  }
  if (data.places) {
    ok(data.places.every((p) => p.n && p.sys && (p.fe || p.ld || p.dk)), "cargo.json: every place has a name, a system and a service");
    ok(placesWith(data.places, "ld").length > 0 && placesWith(data.places, "fe").length > placesWith(data.places, "ld").length, "loading docks are rarer than freight elevators");
  }
  const chans = read("cargo-channels.json") as { id: string; file: string; build: string }[];
  ok(chans.some((c) => c.id === "live" && c.file === "cargo.json" && c.build === data.build), "cargo-channels.json names the LIVE file and its build");
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("cargo: all ok");
