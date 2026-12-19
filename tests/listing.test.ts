// Shared list kit (src/ui/listing.ts, highlight.ts, sort.ts multi-key sort, progress.ts) and the contract extras
// (src/contracts/extras.ts) on the baked missions file: picks, counts, grouping with stats and order, flattening with
// folded groups, keyboard steps, window math, search match ranges, multi-key sort.
// Run: node --no-warnings tests/listing.test.ts
import { readFileSync } from "node:fs";
import { contractExtras, standingNeeded } from "../src/contracts/extras.ts";
import { isMissionsData, type MissionsData } from "../src/contracts/data.ts";
import { highlightParts, matchesQuery, matchRanges, queryWords } from "../src/ui/highlight.ts";
import {
  byCountOrder, byIdOrder, byLabelOrder, countBy, flattenGroups, groupBy, groupOf, indexAt, indexOfKey, navIndex, ofStat,
  pickOne, prefixOffsets, revealOffset, rowsInFolded, stepIndex, toggleIn, togglePick, windowRange,
} from "../src/ui/listing.ts";
import { ofText, pctOf } from "../src/ui/progress.ts";
import { fillHeight } from "../src/ui/useFillHeight.ts";
import { compareValues, nextSort, sortByKeys, sortKeysFor } from "../src/ui/sort.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- picks and counts ----
ok(eq(togglePick(["a"], "b"), ["a", "b"]) && eq(togglePick(["a", "b"], "a"), ["b"]), "togglePick adds and removes");
ok(eq(togglePick(["c"], "a", ["a", "b", "c"]), ["a", "c"]), "togglePick keeps the given order");
ok(eq(pickOne([], "a"), ["a"]) && eq(pickOne(["a"], "b"), ["b"]) && eq(pickOne(["a"], "a"), []), "pickOne: one at most, a second click clears");
ok(eq([...toggleIn(new Set(["x"]), "x")], []) && eq([...toggleIn(new Set<string>(), "x")], ["x"]), "toggleIn flips");
const cb = countBy([{ k: "a" }, { k: ["a", "b", "a"] }, { k: null }, { k: "b" }] as { k: string | string[] | null }[], (r) => r.k);
ok(cb.get("a") === 2 && cb.get("b") === 2 && cb.size === 2, "countBy: several keys per row, each once, null skipped");
ok(countBy(null as unknown as [], () => "a").size === 0, "countBy survives a missing list");

// ---- groups ----
type Row = { id: string; kind: string | null; size: number; owned: boolean; name: string };
const rows: Row[] = [
  { id: "1", kind: "weapon", size: 2, owned: true, name: "Arclight" },
  { id: "2", kind: "armor", size: 1, owned: false, name: "Pembroke" },
  { id: "3", kind: null, size: 10, owned: false, name: "Thing" },
  { id: "4", kind: "weapon", size: 1, owned: false, name: "Coda" },
  { id: "5", kind: "armor", size: 3, owned: true, name: "Morozov" },
  { id: "6", kind: "weapon", size: 3, owned: true, name: "Karna" },
];
const g1 = groupBy(rows, { key: (r) => r.kind, label: (id) => id.toUpperCase(), stat: ofStat((r: Row) => r.owned) });
ok(eq(g1.map((g) => g.id), ["weapon", "armor", "_"]), "groupBy: first-seen order, the other group last");
ok(eq(g1.map((g) => g.label), ["WEAPON", "ARMOR", "Other"]), "groupBy: labels from label(), Other for no key");
ok(eq(g1.map((g) => g.count), [3, 2, 1]) && eq(g1[0].rows.map((r) => r.id), ["1", "4", "6"]), "groupBy: counts, rows keep their order");
ok(eq(g1[0].stat, { n: 2, of: 3 }) && eq(g1[2].stat, { n: 0, of: 1 }), "groupBy: stat per group (owned x of y)");
const g2 = groupBy(rows, { key: (r) => r.kind, order: ["armor", "weapon"], other: { id: "none", label: "No kind" } });
ok(eq(g2.map((g) => g.id), ["armor", "weapon", "none"]) && g2[2].label === "No kind" && g2[0].stat === undefined, "groupBy: id order, custom other group");
const g3 = groupBy(rows, { key: (r) => ({ id: `s${r.size}`, label: `S${r.size}` }), order: byLabelOrder() });
ok(eq(g3.map((g) => g.label), ["S1", "S2", "S3", "S10"]), "groupBy: { id, label } keys; byLabelOrder sorts numbers as numbers");
ok(eq(groupBy(rows, { key: (r) => r.kind, order: byLabelOrder(["weapon"]) }).map((g) => g.id), ["armor", "weapon", "_"]), "byLabelOrder: `last` ids after the rest, other still last");
ok(eq(groupBy(rows, { key: (r) => r.kind, order: byCountOrder }).map((g) => g.id), ["weapon", "armor", "_"]), "byCountOrder: biggest first");
ok(eq([{ id: "b", label: "B" }, { id: "x", label: "X" }, { id: "a", label: "A" }].sort(byIdOrder(["a", "b"])).map((g) => g.id), ["a", "b", "x"]), "byIdOrder: unknown ids last");
ok(groupBy([], { key: () => "a" }).length === 0, "groupBy of nothing is no groups");

const key = (r: Row) => r.id;
const flat0 = flattenGroups(null, rows, new Set(), key);
ok(flat0.length === 6 && flat0.every((x) => x.kind === "row" && x.group === null), "flattenGroups(null): the rows alone");
const folded = new Set(["armor"]);
const flat = flattenGroups(g1, rows, folded, key);
ok(eq(flat.map((x) => x.key), ["g:weapon", "1", "4", "6", "g:armor", "g:_", "3"]), "flattenGroups: heads, rows, folded group's rows left out");
ok(flat[4].kind === "group" && flat[4].folded && flat[0].kind === "group" && !flat[0].folded, "flattenGroups: folded flag on heads");
ok(rowsInFolded(g1, folded) === 2 && rowsInFolded(null, folded) === 0, "rowsInFolded counts hidden rows");
ok(groupOf(g1, (r) => r.id === "5")?.id === "armor" && groupOf(g1, (r) => r.id === "x") === undefined, "groupOf finds a row's group");
ok(indexOfKey(flat, "6") === 3 && indexOfKey(flat, "g:_") === 5 && indexOfKey(flat, "zz") === -1, "indexOfKey");

// ---- keyboard ----
ok(stepIndex(5, -1, 1) === 0 && stepIndex(5, -1, -1) === 4 && stepIndex(5, 4, 1) === 4 && stepIndex(5, 0, -1) === 0 && stepIndex(0, 0, 1) === -1, "stepIndex clamps, starts at an end");
ok(navIndex("ArrowDown", 5, 1) === 2 && navIndex("ArrowUp", 5, 1) === 0 && navIndex("Home", 5, 3) === 0 && navIndex("End", 5, 0) === 4, "navIndex arrows, Home, End");
ok(navIndex("PageDown", 50, 5, 10) === 15 && navIndex("PageUp", 50, 5, 10) === 0 && navIndex("PageDown", 8, 5, 10) === 7, "navIndex pages, clamped");
ok(navIndex("a", 5, 1) === null && navIndex("End", 0, -1) === -1, "navIndex: other keys null, empty list -1");

// ---- window math ----
const off = prefixOffsets(5, (i) => (i === 0 ? 40 : 20));
ok(eq(off, [0, 40, 60, 80, 100, 120]), "prefixOffsets: tops and total");
ok(indexAt(off, 0) === 0 && indexAt(off, 39) === 0 && indexAt(off, 40) === 1 && indexAt(off, 119) === 4 && indexAt(off, 500) === 4, "indexAt by binary search");
ok(eq(windowRange(off, 45, 30, 0), { start: 1, end: 3 }), "windowRange: the items crossing the viewport");
ok(eq(windowRange(off, 45, 30, 1), { start: 0, end: 4 }), "windowRange: overscan both sides");
ok(eq(windowRange(off, -500, 100, 2), { start: 0, end: 2 }) && eq(windowRange(off, 900, 100, 2), { start: 3, end: 5 }), "windowRange: list out of view keeps the near end");
ok(eq(windowRange([0], 0, 100), { start: 0, end: 0 }), "windowRange: empty list");
const big = prefixOffsets(10000, () => 32);
const wr = windowRange(big, 32 * 5000, 640, 8);
ok(wr.start === 4992 && wr.end === 5028 && big[10000] === 320000, "windowRange on 10 000 rows mounts a few dozen");
ok(revealOffset(off, 1, 0, 50) === 10 && revealOffset(off, 1, 50, 50) === 40 && revealOffset(off, 1, 40, 50) === null, "revealOffset nearest: down, up, already in view");
ok(revealOffset(off, 2, 0, 50, "start") === 60 && revealOffset(off, 9, 0, 50) === null, "revealOffset start; out of range null");

// ---- search highlight ----
ok(eq(queryWords("  P4-AR  sève "), ["p4", "ar", "seve"]), "queryWords folds and splits");
ok(eq(matchRanges("Sève Rifle", "seve"), [[0, 4]]), "matchRanges: accents ignored");
ok(eq(matchRanges("P4-AR Rifle", "p4 ar"), [[0, 2], [3, 5]]), "matchRanges: several words, punctuation ignored");
ok(eq(matchRanges("aaa", "aa"), [[0, 2]]) && eq(matchRanges("banana", "an"), [[1, 5]]), "matchRanges: hits merged when they touch");
ok(eq(matchRanges("ARCLIGHT arclight", "LIGHT"), [[3, 8], [12, 17]]), "matchRanges: case ignored, every hit");
ok(eq(matchRanges("Straße", "strasse"), [[0, 6]]) || eq(matchRanges("Straße", "strasse"), []), "matchRanges: multi-letter folds do not break the offsets");
ok(eq(matchRanges("x", ""), []) && eq(matchRanges("", "a"), []), "matchRanges: empty query or text");
ok(eq(highlightParts("Coda Pistol", "pist"), [{ t: "Coda ", hit: false }, { t: "Pist", hit: true }, { t: "ol", hit: false }]), "highlightParts pieces");
ok(eq(highlightParts("Coda", "zz"), [{ t: "Coda", hit: false }]), "highlightParts: no hit, one plain piece");
ok(matchesQuery("Klaus & Werner Arclight", "arc klaus") && !matchesQuery("Arclight", "arc zz") && matchesQuery("x", "  "), "matchesQuery: every word, empty matches");

// ---- multi-key sort ----
ok(compareValues(null, 1) === 1 && compareValues(1, null) === -1 && compareValues(null, 1, -1) === 1 && compareValues("", "a") === 1 && compareValues(NaN, 2) === 1, "compareValues: empty last both ways");
ok(compareValues("S2", "S10") < 0 && compareValues("a", "B") < 0 && compareValues(2, 10, -1) > 0, "compareValues: numeric strings, case off, dir");
const s1 = sortByKeys(rows, [{ value: (r) => r.kind }, { value: (r) => r.size, dir: -1 }]);
ok(eq(s1.map((r) => r.id), ["5", "2", "6", "1", "4", "3"]), "sortByKeys: first key, ties by the next, empty last");
const s2 = sortByKeys(rows, [{ value: (r) => r.owned ? 0 : 1 }]);
ok(eq(s2.map((r) => r.id), ["1", "5", "6", "2", "3", "4"]), "sortByKeys is stable");
ok(eq(sortByKeys(rows, []).map((r) => r.id), rows.map((r) => r.id)) && sortByKeys(rows, []) !== rows, "sortByKeys: no keys = a copy in order");
const fields = { name: (r: Row) => r.name, size: (r: Row) => r.size, kind: (r: Row) => r.kind };
const ks = sortKeysFor(fields, { key: "size", dir: -1 }, ["size", "name"]);
ok(ks.length === 2 && ks[0].dir === -1 && ks[1].dir === 1, "sortKeysFor: active key first, the tie keys after, not twice");
ok(eq(sortByKeys(rows, ks).map((r) => r.name), ["Thing", "Karna", "Morozov", "Arclight", "Coda", "Pembroke"]), "sortKeysFor + sortByKeys: size desc, name asc");
ok(sortKeysFor(fields, { key: "nope", dir: 1 }, ["name"]).length === 1, "sortKeysFor: unknown active key leaves the tie keys");
ok(eq(nextSort({ key: "size", dir: 1 }, "size"), { key: "size", dir: -1 }) && eq(nextSort({ key: "size", dir: 1 }, "name", -1), { key: "name", dir: -1 }), "nextSort shared by headers and SortControl");

// ---- progress ----
ok(pctOf(1, 3) === 33 && pctOf(5, 0) === 0 && pctOf(12, 10) === 100 && pctOf(-1, 10) === 0, "pctOf rounds and clamps");
ok(ofText(1234, 5000) === "1,234 of 5,000", "ofText");

// ---- contract extras on the baked missions file ----
const md = JSON.parse(readFileSync(new URL("../public/missions.json", import.meta.url), "utf8")) as MissionsData;
ok(isMissionsData(md), "missions.json passes the guard");
const ex = contractExtras(md);
ok(ex.size === md.rows.length, `contractExtras covers every row (${ex.size})`);
const one = md.rows[0];
const only = contractExtras(md, new Set([one.id]));
ok(only.size === 1 && only.has(one.id), "contractExtras: `only` limits the rows");
ok([...ex.values()].every((e) => Array.isArray(e.factions) && e.factions.every((f) => typeof f === "string" && f) && new Set(e.factions).size === e.factions.length), "extras: faction names, no blanks, no repeats");
const withRules = md.rows.filter((r) => (r.rq ?? []).length);
ok(withRules.some((r) => standingNeeded(md, r) !== null), "standingNeeded names a standing for some rows with rules");
ok(md.rows.filter((r) => !(r.rq ?? []).length).every((r) => standingNeeded(md, r) === null), "standingNeeded: no rules, no standing");

// ---- list frame height: fills the window from its top down, never under the minimum
ok(fillHeight(259) === "max(384px, calc(100dvh - 275px))" && fillHeight(470.4, 320, 8) === "max(320px, calc(100dvh - 478px))" && fillHeight(-5) === "max(384px, calc(100dvh - 16px))",
  "fillHeight: window height less the list's page top and a gap, at least the minimum");

if (fails) { console.error(`\n${fails} FAIL`); process.exit(1); }
console.log("\nall ok");
