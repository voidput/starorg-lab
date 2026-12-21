// Missions + blueprints baked data (public/missions*.json, public/blueprints*.json from scripts/build_contracts.py) and
// the shared helpers in src/contracts/data.ts: indices resolve, no raw loc keys, joins hold both ways, a recipe matches
// the source file, filters narrow as a hand count says.
// Run: node --no-warnings tests/contracts.test.ts   (source check: SC_GAMEDATA or ../sc-gamedata, skipped when absent)
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import {
  award, awardRank, blueprintsHref, BLUEPRINT_FILTER, craftTime, filterBlueprints, filterMissions, indexBlueprints,
  indexMissions, isBlueprintsData, isMissionsData, MISSION_FILTER, missionsHref, missionTitle, needsStanding, oddsText,
  pageOf, poolAwards, recipeText, givesRep, statesPay, sortBy, systemMask, systemsOf, words, matches,
  craftStats, craftTotals, curveAt, curveTiers, curveValueText,
  addedText, BLUEPRINT_CHANGES, changedText, changesOf, compareRange, firstSeen, fixVersionState, gapsOf, hasSnap, isNewIn, MISSION_CHANGES, prevSnap, removedOf, rowVersion,
  snapsOf, uncheckedIn, versionDiff, versionMatches, versionsOf,
  type BlueprintsData, type MissionsData, type QualityCurve, type RemovedEntry, type Versioned, type Versions,
} from "../src/contracts/data.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const pub = (f: string) => new URL(`../public/${f}`, import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(pub(f), "utf8"));
const inRange = (i: number | undefined, a: readonly unknown[]) => i === undefined || (Number.isInteger(i) && i >= 0 && i < a.length);
const RAW = (s: string) => /~\w*[([]/.test(s) || s.includes("<EM") || s.startsWith("@");
const LONE = /^\[[^\]]*\]$/;
const GAMEDATA = process.env.SC_GAMEDATA || new URL("../../sc-gamedata", import.meta.url).pathname;

// ---- pure helpers
ok(systemsOf(5).join() === "Stanton,Nyx" && systemMask(["Pyro", "Nyx", "Bogus"]) === 6, "systemsOf / systemMask");
ok([0, 1, 2, 3, 4, 5, 6, 7].every((m) => systemMask(systemsOf(m)) === m), "systemsOf / systemMask round trip 0..7");
ok(award(1, 1, 1, 1).cls === "sure" && award(1, 1, 13, 13).cls === "pool" && award(0.25, 1, 6, 6).cls === "chance"
  && award(1, 1, 1, 1, 1).cls === "other" && award(1, 2, 2, 2).cls === "pool", "award classes (sure needs size 1 + chance 1, other on oc)");
ok(oddsText(award(1, 1, 1, 1)) === "Guaranteed" && oddsText(award(1, 1, 13, 13)) === "1 of 13"
  && oddsText(award(0.25, 1, 6, 6)) === "25 % x 1 of 6" && oddsText(award(1, 1, 1, 1, 1)) === "other outcome", "oddsText");
ok(awardRank(award(1, 1, 1, 1)) < awardRank(award(1, 1, 2, 2)) && awardRank(award(1, 1, 2, 2)) < awardRank(award(0.5, 1, 1, 1)), "awardRank sure < pool < chance");
ok(missionsHref({}) === "./missions.html" && missionsHref({ bp: "a-b", channel: "live" }) === "./missions.html?bp=a-b"
  && missionsHref({ m: "x", channel: "ptu" }) === "./missions.html?m=x&channel=ptu", `missionsHref (${missionsHref({ m: "x", channel: "ptu" })})`);
ok(blueprintsHref({ m: "x" }) === "./blueprints.html?m=x" && blueprintsHref({ bp: "y", giver: "A B", channel: "ptu" }) === "./blueprints.html?giver=A+B&bp=y&channel=ptu",
  `blueprintsHref (${blueprintsHref({ bp: "y", giver: "A B", channel: "ptu" })})`);
ok(matches("5CA 'Akura' Shield", words("akura shi")) && !matches("Akura", words("akura x")), "words / matches");
ok(craftTime(780) === "13 min" && craftTime(90) === "1 min 30 s" && craftTime(0) === "0 s", "craftTime");
ok(sortBy([{ v: 2 }, { v: null }, { v: 1 }], (r) => r.v, "desc").map((r) => r.v).join() === "2,1," &&
  sortBy([{ v: "b" }, { v: "" }, { v: "a" }], (r) => r.v).map((r) => r.v).join() === "a,b,", "sortBy: empty values last both ways");
ok(pageOf([1, 2, 3], 2).rows.length === 2 && pageOf([1, 2, 3], 2).more === 1 && pageOf([1], 300).more === 0, "pageOf");

// ---- crafted quality
{
  const two: QualityCurve = [0, [[0, 500, 0.8, 1], [501, 1000, 1, 1.2]]];
  const steps: QualityCurve = [1, [[0, 249, -2, -2], [250, 499, -1, -1], [500, 699, 0, 0], [700, 899, 1, 1], [900, 1000, 2, 2]]];
  const high: QualityCurve = [0, [[500, 1000, 1, 1.2]]];
  ok(curveAt(two, 0) === 0.8 && curveAt(two, 250) === 0.9 && curveAt(two, 500) === 1 && Math.abs(curveAt(two, 750)! - 1.0998) < 1e-3 && curveAt(two, 1000) === 1.2, "curveAt: linear inside each range");
  ok(curveAt(steps, 0) === -2 && curveAt(steps, 499) === -1 && curveAt(steps, 700) === 1 && curveAt(steps, 1000) === 2, "curveAt: stepped additive tiers");
  ok(curveAt(high, 499) === null && curveAt(two, 500.5) === null && curveAt(undefined, 5) === null, "curveAt: null outside every range");
  ok(curveValueText(0, 0.85) === "−15 %" && curveValueText(0, 1.2) === "+20 %" && curveValueText(0, 1) === "±0 %" && curveValueText(1, 2) === "+2" && curveValueText(1, -3) === "−3" && curveValueText(0, null) === "–", "curveValueText");
  ok(curveTiers(two) === "Q0 −20 % → Q500 ±0 % → Q1000 +20 %", `curveTiers joins a continued line (${curveTiers(two)})`);
  ok(curveTiers(steps) === "Q0–249 −2 · Q250–499 −1 · Q500–699 ±0 · Q700–899 +1 · Q900–1000 +2", `curveTiers lists steps (${curveTiers(steps)})`);
  const st = [
    { row: 0, slot: "A", mat: "Iron", prop: "p", name: "P", curve: two }, { row: 1, slot: "B", mat: "Gold", prop: "p", name: "P", curve: two },
    { row: 1, slot: "B", mat: "Gold", prop: "w", name: "W", curve: steps }, { row: 2, slot: "C", mat: "Tin", prop: "w", name: "W", curve: steps },
    { row: 2, slot: "C", mat: "Tin", prop: "h", name: "H", curve: high },
  ];
  const t = craftTotals(st, (row) => [0, 1000, 950][row]);
  ok(t.length === 3 && Math.abs(t[0].value! - 0.96) < 1e-9 && t[0].slots === 2 && t[1].value === 4 && t[1].kind === 1 && Math.abs(t[2].value! - 1.18) < 1e-9, "craftTotals: factors multiply, additive values sum, per-row quality");
  ok(craftTotals(st, () => 100)[2].value === null, "craftTotals: a quality outside the ranges is not stated");
}

// ---- game versions on hand-made data
{
  const V: Versions = { builds: ["4.10.196.1", "4.10.201.2", "5.0.203.3", "5.0.205.4"], first: { c: 1, l: 0, b: 0, bp: 0 }, last: 3 };
  const rows: Versioned[] = [
    { id: "old", s: "b" },                                   // since 4.10.196 or earlier
    { id: "c-old", s: "c" },                                 // since 4.10.201 or earlier (contracts start there)
    { id: "c-new", s: "c", fs: 2, vc: [[3, "WP"]] },         // added 5.0.203, changed 5.0.205
    { id: "b-new", s: "b", fs: 3 },                          // added in the file's build
    { id: "b-ch", s: "b", vc: [[1, "T"], [3, "L"]] },        // changed twice
  ];
  const removed: RemovedEntry[] = [["r1", "Gone One", 0, 1, 2], ["r2", "Brief", 2, 2, 3], ["r3", "Later", 3, 3, 3]];
  ok(versionsOf({ versions: V }) === V && versionsOf({}) === null && versionsOf({ versions: { builds: [], first: {}, last: 0 } }) === null
    && versionsOf({ versions: { ...V, last: 9 } }) === null, "versionsOf: usable table or null");
  ok(JSON.stringify(firstSeen(V, rows[0])) === `{"build":0,"orEarlier":true,"prev":-1}` && JSON.stringify(firstSeen(V, rows[1])) === `{"build":1,"orEarlier":true,"prev":-1}`
    && JSON.stringify(firstSeen(V, rows[2])) === `{"build":2,"orEarlier":false,"prev":1}` && firstSeen(null, rows[0]) === null, "firstSeen: fs or the source's first build");
  ok(addedText(V, rows[2]) === "Added in 5.0.203.3" && addedText(V, rows[1]) === "In the files since 4.10.201.2 or earlier" && addedText(null, rows[2]) === null, "addedText");
  ok(changedText(V, rows[2], MISSION_CHANGES) === "Changed in 5.0.205.4 (reward, reputation reward)" && changedText(V, rows[0], MISSION_CHANGES) === null
    && changesOf(V, { id: "x", vc: [[0, "MT"], [9, "T"]] }, BLUEPRINT_CHANGES).map((c) => `${c.label}:${c.what}`).join() === "4.10.196.1:materials,craft time", "changedText / changesOf (bad index dropped)");
  ok(rows.map((r) => rowVersion(V, r)).join() === ",,changed,new,changed" && isNewIn(V, rows[3]) && !isNewIn(V, rows[0]), "rowVersion: new wins, or-earlier never new");
  const pass = (f: Parameters<typeof versionMatches>[2]) => rows.filter((r) => versionMatches(V, r, f)).map((r) => r.id).join();
  ok(pass({ ver: "new", vb: "" }) === "b-new", "filter new = added in the file's build");
  ok(pass({ ver: "added", vb: "5.0.203.3" }) === "c-new" && pass({ ver: "added", vb: "4.10.201.2" }) === "", "filter added in (or-earlier rows never count as added)");
  ok(pass({ ver: "since", vb: "4.10.196.1" }) === "c-new,b-new" && pass({ ver: "since", vb: "5.0.203.3" }) === "b-new", "filter added since = after that build");
  ok(pass({ ver: "changed", vb: "5.0.205.4" }) === "c-new,b-ch" && pass({ ver: "changed", vb: "4.10.201.2" }) === "b-ch", "filter changed in");
  ok(pass({ ver: "added", vb: "9.9.9.9" }) === "" && rows.every((r) => !versionMatches(null, r, { ver: "new", vb: "" })) && rows.every((r) => versionMatches(null, r, { ver: "", vb: "" })),
    "filter: a build the table lacks or no table = nothing passes; off = all pass");
  const df = versionDiff(V, rows, removed, 0, 3);
  ok(df.added.join() === "3" && JSON.stringify(df.left) === `{"c":2}` && df.changed.map((c) => `${c.row}:${c.codes}`).join() === "4:TL"
    && df.removed.map((x) => x[0]).join() === "r1" && df.addedGone.map((x) => x[0]).join() === "", `versionDiff 4.10.196 -> 5.0.205: contracts (no snapshot at 4.10.196) left out ${JSON.stringify(df)}`);
  const d2 = versionDiff(V, rows, removed, 2, 1);
  ok(d2.added.join() === "2" && JSON.stringify(d2.left) === "{}" && d2.changed.length === 0 && d2.removed.map((x) => x[0]).join() === "r1", `versionDiff swaps a reversed range; 4.10.201 -> 5.0.203 ${JSON.stringify(d2)}`);
  const d3 = versionDiff(V, rows, removed, 2, 3);
  ok(d3.added.join() === "3" && d3.changed.map((c) => `${c.row}:${c.codes}`).join() === "2:WP,4:L" && d3.removed.map((x) => x[0]).join() === "r2", "versionDiff 5.0.203 -> 5.0.205 (c-new changed after it was added)");
  ok(versionDiff(V, rows, removed, 1, 2).addedGone.map((x) => x[0]).join() === "r2" && versionDiff(V, rows, removed, 0, 3, (i) => i !== 2).added.join() === "3", "versionDiff: added and gone again later; keep() limits rows");
  ok(versionDiff(null, rows, removed, 0, 3).added.length === 0 && versionDiff(V, rows, removed, 2, 2).changed.length === 0, "versionDiff: no table or one build = empty");
  ok(removedOf({ removed: [...removed, ["bad", "x", 0, 0, 9], "junk"] }, V).length === 3 && removedOf({}, V).length === 0, "removedOf drops entries that do not resolve");
  ok(JSON.stringify(compareRange(V, "", "")) === `{"from":2,"to":3}` && JSON.stringify(compareRange(V, "4.10.196.1", "")) === `{"from":0,"to":3}`
    && JSON.stringify(compareRange(V, "", "4.10.196.1")) === `{"from":1,"to":0}` && compareRange(null, "", "") === null, "compareRange defaults");
  ok(JSON.stringify(fixVersionState({ ver: "added", vb: "1.2.3.4", vfrom: "4.10.196.1", vto: "9.9.9.9" }, V)) === `{"vb":"","vto":"","ver":""}`
    && JSON.stringify(fixVersionState({ ver: "changed", vb: "5.0.205.4", vfrom: "", vto: "" }, V)) === "{}"
    && JSON.stringify(fixVersionState({ ver: "new", vb: "", vfrom: "", vto: "" }, null)) === `{"ver":""}`, "fixVersionState drops builds the table lacks");
}

// ---- game versions: a kind of record missing from some builds (contracts are in 4 of the 9 snapshots), gaps, carried
{
  // builds: 0 4.10.201 (c, b) · 1 5.0.202 (b only) · 2 5.0.203.25460 (b only) · 3 5.0.203.55743 (c, b) · 4 5.0.205 (c, b)
  const V: Versions = { builds: ["4.10.201.1", "5.0.202.2", "5.0.203.3", "5.0.203.4", "5.0.205.5"], first: { c: 0, l: 0, b: 0 }, last: 4,
    has: { c: [0, 3, 4], l: [0, 3, 4], b: [0, 1, 2, 3, 4] } };
  const rows: Versioned[] = [
    { id: "c-old", s: "c" },
    { id: "c-new", s: "c", fs: 3 },                       // first seen in 5.0.203.4, previous contracts snapshot 4.10.201.1
    { id: "c-ch", s: "c", vc: [[3, "N"]] },
    { id: "b-new", s: "b", fs: 2 },                       // a broker entry added in 5.0.203.3 (its snapshots are in every build)
    { id: "b-gap", s: "b" },                              // missing from 5.0.202.2, back in 5.0.203.3
  ];
  const removed: RemovedEntry[] = [["c-gone", "Gone", 0, 0, 3, "c"], ["b-gap", "Gap", 0, 0, 1, "b", 2]];
  ok(addedText(V, rows[1]) === "First seen in 5.0.203.4 (previous contracts snapshot: 4.10.201.1)" && addedText(V, rows[3]) === "Added in 5.0.203.3",
    "addedText: a contract first seen after a build with no contracts snapshot names the previous one");
  const pass = (f: Parameters<typeof versionMatches>[2]) => rows.filter((r) => versionMatches(V, r, f)).map((r) => r.id).join();
  ok(pass({ ver: "since", vb: "5.0.203.3" }) === "", "added since a build with no contracts snapshot: a contract whose previous contracts snapshot is older does not count");
  ok(pass({ ver: "since", vb: "4.10.201.1" }) === "c-new,b-new" && pass({ ver: "added", vb: "5.0.202.2" }) === "", "added since a contracts snapshot: counts");
  // Compare 5.0.203.3 -> 5.0.203.4: no contracts snapshot at From: contracts left out (not "317 added")
  const d1 = versionDiff(V, rows, removed, 2, 3);
  ok(d1.added.length === 0 && d1.changed.length === 0 && d1.removed.length === 0 && JSON.stringify(d1.left) === `{"c":3}`, `Compare from a broker-only build: contracts left out ${JSON.stringify(d1)}`);
  // Compare 4.10.201 -> 5.0.202: no contracts snapshot at To: left out (not "nothing happened"); the broker gap shows as removed
  const d2 = versionDiff(V, rows, removed, 0, 1);
  ok(JSON.stringify(d2.left) === `{"c":3}` && d2.removed.map((x) => x[0]).join() === "b-gap", `Compare to a broker-only build: contracts left out, a gap is a removal ${JSON.stringify(d2)}`);
  const d3 = versionDiff(V, rows, removed, 1, 2);
  ok(d3.back.map((b) => rows[b.row].id).join() === "b-gap" && d3.added.map((i) => rows[i].id).join() === "b-new", `Compare across a gap's end: back in ${JSON.stringify(d3)}`);
  const d4 = versionDiff(V, rows, removed, 0, 3);
  ok(d4.added.map((i) => rows[i].id).join() === "c-new,b-new" && d4.changed.map((c) => rows[c.row].id).join() === "c-ch" && d4.removed.map((x) => x[0]).join() === "c-gone"
    && d4.back.length === 0 && JSON.stringify(d4.left) === "{}", `Compare between two contracts snapshots: all kinds ${JSON.stringify(d4)}`);
  ok(versionDiff(V, rows, removed, 0, 3, () => true, (x) => x[1] !== "Gone").removed.length === 0, "keepGone limits removed records (the search text)");
  ok(gapsOf(removedOf({ removed }, V), "b-gap").length === 1 && gapsOf(removed, "c-gone").length === 0, "gapsOf: a row's gaps only");
  ok(hasSnap(V, "c", 3) && !hasSnap(V, "c", 2) && prevSnap(V, "c", 3) === 0 && snapsOf({ ...V, has: undefined }, "c").join() === "0,1,2,3,4", "snapsOf / hasSnap / prevSnap (no has: every build from first)");
  ok(uncheckedIn({ ...V, unchecked: [4] }, 3, 4).join() === "4" && uncheckedIn({ ...V, unchecked: [4] }, 0, 3).length === 0 && uncheckedIn(V, 0, 4).length === 0, "uncheckedIn: carried builds in a range");
}

// ---- version history against the snapshots (the bake reads them; recomputed here from the gz files)
const SNAPS = join(GAMEDATA, "snapshots");
const vkey = (b: string) => b.split(".").map(Number);
const vcmp = (a: string, b: string) => { const x = vkey(a), y = vkey(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const snapCache = new Map<string, any>();
function snap(build: string, name: string): any[] | null {
  const k = `${build}/${name}`;
  if (!snapCache.has(k)) {
    const f = join(SNAPS, build, `game-${name}.json.gz`);
    snapCache.set(k, existsSync(f) ? JSON.parse(gunzipSync(readFileSync(f)).toString("utf8"))[name] : null);
  }
  return snapCache.get(k);
}

// ---- the carry-over rule and the snapshot fixture (Python): tests/build_contracts_history_test.py
{
  const r = spawnSync("uv", ["run", "python", "tests/build_contracts_history_test.py"], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (r.error) console.log("skip history fixture: uv not found (run: uv run python tests/build_contracts_history_test.py)");
  else ok(r.status === 0 && /all ok/.test(r.stdout), `version_history fixture: carry-over rule on a fake previous file, PTU-style bake reads no later build (${(r.stdout || r.stderr).trim().split("\n").pop()})`);
}

// ---- baked files
const mIdx = read("missions-channels.json") as { id: string; file: string; build: string }[];
const bIdx = read("blueprints-channels.json") as { id: string; file: string; build: string }[];
ok(mIdx.some((c) => c.id === "live" && c.file === "missions.json") && bIdx.some((c) => c.id === "live" && c.file === "blueprints.json"), "channel indexes list LIVE");
ok([...mIdx, ...bIdx].every((c) => /^\d+\.\d+\.\d+\.\d+$/.test(c.build)), "every channel carries a build stamp");

for (const mc of mIdx) {
  const bc = bIdx.find((c) => c.id === mc.id);
  if (!bc) { ok(false, `${mc.id}: blueprints channel`); continue; }
  const mj: unknown = read(mc.file), bj: unknown = read(bc.file);
  ok(isMissionsData(mj) && isBlueprintsData(bj), `${mc.id}: guards accept the files`);
  const M = mj as MissionsData, B = bj as BlueprintsData;
  const tag = `${mc.id}`;
  ok(M.channel === mc.id && M.build === mc.build && B.build === bc.build && M.build === B.build, `${tag}: channel + build match the indexes, both files one build (${M.build})`);
  for (const f of [mc.file, bc.file]) {
    const sz = statSync(pub(f)).size;
    ok(sz < 4 * 1024 * 1024, `${f}: ${(sz / 1024).toFixed(0)} KB < 4 MB`);
  }

  // ---- missions.json
  const rows = M.rows;
  ok(new Set(rows.map((r) => r.id)).size === rows.length, `${tag}: ${rows.length} mission ids unique`);
  ok(rows.every((r) => /^[0-9a-f-]{36}$/.test(r.id)), `${tag}: mission ids are lower-case GUIDs`);
  const cl = rows.filter((r) => r.s !== "b"), rel = cl.filter((r) => !r.nr);
  const n = M.counts;
  ok(n.contracts === cl.length && n.legacy === rows.filter((r) => r.s === "l").length && n.broker === rows.filter((r) => r.s === "b").length
    && n.released === rel.length && n.payout === rel.filter(statesPay).length && n.calculated === rel.filter((r) => r.calc).length
    && n.untitled === cl.filter((r) => r.t === undefined).length, `${tag}: counts match the rows ${JSON.stringify(n)}`);
  ok(n.contracts > 2500 && n.released > 2000 && n.legacy > 300 && n.calculated > 1500, `${tag}: counts sane`);
  const bad: string[] = [];
  const chk = (c: boolean, what: string) => { if (!c && bad.length < 5) bad.push(what); };
  for (const r of rows) {
    chk(inRange(r.t, M.titles) && inRange(r.d, M.descs) && inRange(r.g, M.givers) && inRange(r.ty, M.types) && inRange(r.gn, M.gens), `${r.k} text`);
    chk((r.pl ?? []).every((p) => inRange(p, M.places)), `${r.k} pl`);
    chk((r.rep ?? []).every(([f, s]) => inRange(f, M.factions) && inRange(s, M.scopes)), `${r.k} rep`);
    chk((r.rq ?? []).every(([f, s, lo, hi, mode]) => (f === -1 || inRange(f, M.factions)) && inRange(s, M.scopes) && (lo === -1 || inRange(lo, M.standings))
      && (hi === -1 || inRange(hi, M.standings)) && [0, 1, 2, 3].includes(mode)), `${r.k} rq`);
    chk((r.pre ?? []).every(([ts, c]) => ts.length > 0 && ts.every((t) => inRange(t, M.tags)) && c > 0), `${r.k} pre`);
    chk((r.ex ?? []).every((t) => inRange(t, M.tags)) && (r.giv ?? []).every(([t]) => inRange(t, M.tags)), `${r.k} ex/giv`);
    chk((r.bp ?? []).every(([p, ch]) => inRange(p, M.pools) && ch > 0 && ch <= 1), `${r.k} bp`);
    chk((r.it ?? []).every(([it]) => inRange(it, M.items)), `${r.k} it`);
    chk(r.sy === undefined || (r.sy >= 1 && r.sy <= 7), `${r.k} sy`);
    chk(r.s !== "l" || !!r.rw, `${r.k} legacy without payout`);
    chk((r.crep ?? []).every(([f, s]) => inRange(f, M.factions) && inRange(s, M.scopes)), `${r.k} crep`);
    chk([...(r.ch ?? []), ...(r.as ?? [])].every((x) => inRange(x, rows) && x !== rows.indexOf(r)), `${r.k} ch/as`);
    chk(!r.bp || r.s === "c", `${r.k} pools on a non-contract row`);
  }
  ok(!bad.length, `${tag}: every index in every row resolves, sy in 1..7, legacy rows state a payout (${bad.join("; ")})`);
  ok(M.tags.every((g, t) => g.every((i) => inRange(i, rows) && (rows[i].giv ?? []).some(([x]) => x === t))), `${tag}: every tag granter is a row that grants it`);
  ok(rows.every((r, i) => (r.giv ?? []).every(([t]) => M.tags[t].includes(i))), `${tag}: every grant is listed under its tag`);
  ok(M.pools.every((p) => p.w === p.b.reduce((a, b) => a + b[2], 0) && p.b.length > 0), `${tag}: pool w = sum of weights`);
  ok(M.places.every(([nm, sy]) => !!nm && sy >= 1 && sy <= 7), `${tag}: every place has a name and a system`);
  const display: string[] = [...M.titles, ...M.descs, ...M.givers, ...M.types.map((t) => t[1]), ...M.factions.map((f) => f[1]),
    ...M.places.map((p) => p[0]), ...M.items.map((i) => i[1] ?? ""), ...M.standings.map((s) => s[0] ?? ""), ...M.pools.flatMap((p) => p.b.map((b) => b[1]))];
  const raw = display.filter(RAW);
  ok(!raw.length, `${tag}: no raw ~mission( / <EM / @ in ${display.length} mission strings (${raw.slice(0, 2)})`);
  ok(!M.titles.some((t) => LONE.test(t)) && !M.givers.some((t) => LONE.test(t)), `${tag}: no title / giver is a lone [placeholder]`);
  ok(!display.some((s) => /<\s*=.*=\s*>/.test(s)), `${tag}: no "<= PLACEHOLDER =>" text`);
  ok(new Set(M.givers.map((g) => g.toLowerCase())).size === M.givers.length, `${tag}: givers unique case-insensitively`);

  // ---- blueprints.json
  const br = B.rows;
  ok(new Set(br.map((r) => r.id)).size === br.length && br.every((r) => /^[0-9a-f-]{36}$/.test(r.id)), `${tag}: ${br.length} blueprint ids unique GUIDs`);
  ok(br.every((r) => inRange(r.ty, B.types) && inRange(r.mf, B.makers) && r.r.length > 0 && r.r.every(([s, m, q]) => inRange(s, B.slots) && inRange(m, B.mats) && q > 0)),
    `${tag}: every blueprint index resolves, every recipe has slots`);
  ok(br.every((r) => !r.pick || r.pick < r.r.length), `${tag}: pick below the slot count`);
  ok(B.counts.blueprints === br.length && B.counts.pools === B.pools.length && B.counts.missions === B.missions.length, `${tag}: blueprint counts match`);
  const bdisplay = [...br.map((r) => r.n), ...B.types, ...B.makers.map((m) => m[1]), ...B.slots, ...B.mats.map((m) => m[0]), ...B.givers,
    ...B.missions.map((m) => m.t ?? "")];
  ok(!bdisplay.some(RAW) && !B.missions.some((m) => m.t && LONE.test(m.t)), `${tag}: no raw loc keys in ${bdisplay.length} blueprint strings`);

  // ---- joins both ways
  const bpIds = new Set(br.map((r) => r.id));
  ok(M.pools.length === B.pools.length && M.pools.every((p, i) => p.n === B.pools[i].n && p.w === B.pools[i].w), `${tag}: pool tables identical in order (${M.pools.length})`);
  ok(M.pools.every((p, i) => p.b.every((b, j) => bpIds.has(b[0]) && br[B.pools[i].b[j][0]]?.id === b[0] && br[B.pools[i].b[j][0]].n === b[1])),
    `${tag}: every pool blueprint resolves to the same blueprint row and name in both files`);
  const mById = new Map(rows.map((r) => [r.id, r]));
  ok(B.missions.every((m) => { const r = mById.get(m.id); return !!r && r.s === "c" && JSON.stringify(r.bp) === JSON.stringify(m.p) && r.k === m.k; }),
    `${tag}: every blueprints missions[] id is a contract row with the same pools`);
  ok(rows.filter((r) => r.bp?.length).length === B.missions.length, `${tag}: every contract with pools is in blueprints missions[]`);
  const livePools = new Set(B.missions.filter((m) => !m.nr).flatMap((m) => m.p.map((x) => x[0])));
  const awarded = new Set(B.pools.filter((_, i) => livePools.has(i)).flatMap((p) => p.b.map((b) => b[0])));
  const anyPool = new Set(B.pools.flatMap((p) => p.b.map((b) => b[0])));
  ok(B.counts.awarded === awarded.size && (B.counts.awardedUnreleased ?? 0) === anyPool.size - awarded.size,
    `${tag}: awarded = blueprints in released contracts' pools (${awarded.size}), ${anyPool.size - awarded.size} only in unreleased ones`);

  const mx = indexMissions(M), bx = indexBlueprints(B);
  ok(bx.sources.every((s, i) => s.length === 0 === !anyPool.has(i)) && bx.live.every((s, i) => s.length === 0 === !awarded.has(i)),
    `${tag}: a blueprint has sources iff a pool holds it, released sources iff a released contract's pool does`);
  ok(bx.sources.every((s) => s.every((x, j) => j === 0 || Number(s[j - 1].dev) < Number(x.dev) || (s[j - 1].dev === x.dev && awardRank(s[j - 1].award) <= awardRank(x.award)))),
    `${tag}: sources sorted released first, then surest`);
  ok(bx.live.every((s) => s.every((x) => !B.missions[x.mission].nr)) && bx.sources.every((s) => s.every((x) => x.dev === !!B.missions[x.mission].nr)), `${tag}: live sources are released contracts only`);
  // both ways: contracts awarding a blueprint (missions side) = sources of it (blueprints side)
  let joinBad = 0;
  for (const [i, r] of br.entries()) {
    const a = (mx.byBlueprint.get(r.id) ?? []).map((ri) => rows[ri].id).sort().join();
    const b = [...new Set(bx.sources[i].map((s) => B.missions[s.mission].id))].sort().join();
    if (a !== b) joinBad++;
  }
  ok(joinBad === 0, `${tag}: missions-by-blueprint = blueprint sources for every blueprint (${joinBad} differ)`);
  ok(rows.every((r, i) => mx.unlocks[i].every((u) => mx.needs[u].some((g) => g.includes(i)) || (rows[u].ch ?? []).includes(i))) &&
    rows.every((r, i) => [...mx.needs[i].flat(), ...(r.ch ?? [])].every((x) => x === i || mx.unlocks[x].includes(i))), `${tag}: needs (tags + broker chain) / unlocks inverse`);

  // ---- review findings, pinned on known records
  const row = (id: string) => rows.find((r) => r.id === id);
  const elim = row("b5e03349-beb2-40b6-917f-d6c7e5f90ee7"), sync = row("87faffd7-87ff-4cda-ab1e-78efc345ab9a");
  ok(!!elim && (elim.ch ?? []).some((x) => rows[x].k === "PU_EliminateSpecific_Unlawful_Stanton3_Pacheco_intro")
    && mx.unlocks[rows.findIndex((r) => r.k === "PU_EliminateSpecific_Unlawful_Stanton3_Pacheco_intro")].includes(rows.indexOf(elim)),
    `${tag}: broker chain.requires baked (Pacheco eliminate needs its intro, the intro unlocks it)`);
  ok(!!sync && (sync.ch ?? []).length > 0 && sync.g !== undefined && M.givers[sync.g] === "Tecia Pacheco", `${tag}: giver from giverRecord when the giver text is a run-time token (Tecia Pacheco)`);
  const fox = row("50b65c1a-14ad-4e69-bba6-efac087a3735");
  ok(!!fox && !!fox.crep?.length && givesRep(fox) && M.factions[fox.crep[0][0]][0] === "FactionReputation_Lawful_FoxwellEnforcement", `${tag}: calculated reputation baked (crep) and counts for has=rep`);
  const dere = row("47b3fee8-f33a-4877-a830-94b55d865ab1");
  ok(!!dere && (dere.rq ?? []).filter((x) => x[0] === -1).length === 2 && (dere.rq ?? []).every((x) => x[0] !== -1 || /^NPC_/.test(M.scopes[x[1]])), `${tag}: faction-less NPC standing rules kept (faction -1, scope named)`);
  const race = rows.find((r) => r.k === "WildstarRacing_Race1_LorvilleOutskirts_TimeTrial");
  if (race) ok(race.rw === 0 && (race.rwm ?? 0) > 0 && filterMissions(mx, { ...MISSION_FILTER, paid: true, src: "all", dev: true }).includes(rows.indexOf(race)), `${tag}: a stated reward of 0 with a stated maximum counts as a payout`);

  ok(Array.isArray(B.props) && Array.isArray(B.curves) && br.every((r) => (r.q ?? []).every(([row, pi, ci]) => row < r.r.length && inRange(pi, B.props!) && inRange(ci, B.curves!)))
    && B.curves!.every((c) => (c[0] === 0 || c[0] === 1) && c[1].length > 0 && c[1].every((x) => x.length === 4 && x.every(Number.isFinite) && x[0] <= x[1])), `${tag}: crafted quality rows, stats and curves resolve`);
  // ---- a known blueprint's recipe against the source file
  const akura = br.find((r) => r.k === "BP_CRAFT_SHLD_BEHR_S03_5CA_SCItem");
  ok(!!akura && recipeText(B, akura) === "Iron 1.2 SCU · Corundum 1.9 SCU · Glacosite x170" && akura.ct === 780 && akura.kd === "ship-component" && akura.sz === 3,
    `${tag}: 5CA 'Akura' recipe "${akura && recipeText(B, akura)}", ${akura?.ct} s`);
  const src = join(GAMEDATA, mc.id === "live" ? "data" : "data-ptu", "game-blueprints.json");
  if (existsSync(src)) {
    const sdoc = JSON.parse(readFileSync(src, "utf8"));
    ok(sdoc._build === M.build, `${tag}: source game-blueprints is the baked build`);
    const s = (sdoc.blueprints as any[]).find((b) => b.recordName.endsWith(".BP_CRAFT_SHLD_BEHR_S03_5CA_SCItem"));
    const leaves = s.tiers[0].costs[0].options.map((o: any) => o.options[0]);
    const mine = akura!.r.map(([sl, m, q, mq]) => [B.slots[sl], B.mats[m][2], q, mq].join("|")).join();
    const theirs = s.tiers[0].costs[0].options.map((o: any, j: number) => [o.label, leaves[j].resource ?? leaves[j].item, leaves[j].scu ?? leaves[j].quantity, leaves[j].minQuality ?? 0].join("|")).join();
    ok(mine === theirs && s.tiers[0].craftTimeSeconds === akura!.ct && s.id === akura!.id, `${tag}: Akura recipe = source (${theirs})`);
    // every regular recipe matches the source, slot by slot
    const byId = new Map((sdoc.blueprints as any[]).map((b) => [b.id.toLowerCase(), b]));
    let diff = 0;
    for (const r of br) {
      const b = byId.get(r.id);
      if (!b || r.rx) continue;
      const t = b.tiers[0].costs[0].options.map((o: any) => { const l = o.options[0]; return [o.label, l.resource ?? l.item, l.scu ?? l.quantity].join("|"); }).join();
      if (t !== r.r.map(([sl, m, q]) => [B.slots[sl], B.mats[m][2], q].join("|")).join()) diff++;
    }
    ok(diff === 0, `${tag}: every regular recipe = source (${diff} differ)`);
    // crafted quality: every modifier with value ranges on a regular recipe's slot is baked, with the source's ranges
    // (a dump made before the extractor read modifiers states none: then nothing is baked and the page says so)
    let qDiff = 0, qCount = 0, qSource = 0;
    for (const r of br) {
      const b = byId.get(r.id);
      if (!b || r.rx) continue;
      const theirs: string[] = [];
      b.tiers[0].costs[0].options.forEach((o: any, j: number) => {
        for (const m of o.modifiers ?? []) {
          if (!(m.ranges ?? []).length) continue;
          qSource++;
          theirs.push([j, m.property, m.kind, m.ranges.map((x: any) => [x.startQuality, x.endQuality, x.atStart, x.atEnd].join(":")).join("/")].join("|"));
        }
      });
      const mine = (r.q ?? []).map(([row, pi, ci]) => [row, B.props![pi][0], B.curves![ci][0] ? "additive" : "factor", B.curves![ci][1].map((x) => x.join(":")).join("/")].join("|"));
      qCount += mine.length;
      if (mine.join() !== theirs.join()) qDiff++;
    }
    ok(qDiff === 0 && qCount === qSource && (mc.id !== "live" || qCount > 4000), `${tag}: crafted quality modifiers = source (${qCount} baked of ${qSource}, ${qDiff} blueprints differ)`);
    const aq = craftStats(B, akura!);
    ok(!qSource ? aq.length === 0 : aq.length === 3 && aq[0].name === "Integrity" && aq[0].slot === "Shell" && aq[1].name === "Max. Shield Strength" && curveAt(aq[0].curve, 1000) === 1.2
      && Math.abs(craftTotals(aq, () => 1000)[1].value! - 1.21) < 1e-9, `${tag}: Akura crafted stats (Shell integrity +20 %, two shield slots x1.21 at 1000)`);
    // every blueprint whose crafted item states a maker (manufacturerCode, or manufacturer on "blueprint" items) has one
    const tagsDoc = JSON.parse(readFileSync(join(GAMEDATA, mc.id === "live" ? "data" : "data-ptu", "game-item-tags.json"), "utf8"));
    const items = new Map((tagsDoc.items as any[]).filter((x) => x.className).map((x) => [x.className.toLowerCase(), x]));
    const noMaker = br.filter((r) => { const it = items.get((byId.get(r.id)?.produces ?? "").toLowerCase()); return it && (it.manufacturerCode || it.manufacturer) && r.mf === undefined; });
    ok(noMaker.length === 0, `${tag}: every blueprint whose item states a maker has one (${noMaker.length} without: ${noMaker.slice(0, 2).map((r) => r.k)})`);
    const chim = br.find((r) => r.k === "BP_CRAFT_SHLD_BEHR_S02_5MA_SCItem");
    ok(!chim || (chim.mf !== undefined && B.makers[chim.mf][0] === "BEHR" && B.makers[chim.mf][1] !== "BEHR"), `${tag}: 5MA 'Chimalli' maker BEHR with its name (item states "manufacturer" only)`);
  } else console.log(`skip ${tag}: no ${src} for the source check`);

  // ---- mission filters against hand counts
  const all = (f: Partial<typeof MISSION_FILTER>) => filterMissions(mx, { ...MISSION_FILTER, ...f });
  const def = all({});
  ok(def.length === rel.length && def.every((i) => rows[i].s !== "b" && !rows[i].nr), `${tag}: default = released c + l (${def.length})`);
  ok(all({ src: "all", dev: true }).length === rows.length && all({ src: "b", dev: true }).length === n.broker, `${tag}: src all / b`);
  const giver = M.givers[rows[def[0]].g!];
  ok(all({ giver }).length === rel.filter((r) => r.g !== undefined && M.givers[r.g] === giver).length && all({ giver }).length < def.length, `${tag}: giver "${giver}" narrows (${all({ giver }).length})`);
  const pyro = all({ sys: ["Pyro"] });
  ok(pyro.length === rel.filter((r) => (r.sy ?? 0) & 2).length && pyro.length < def.length && pyro.length > 0, `${tag}: system Pyro (${pyro.length})`);
  ok(all({ sys: ["Stanton", "Pyro"] }).length === rel.filter((r) => (r.sy ?? 0) & 3).length, `${tag}: systems any-of`);
  ok(all({ law: "illegal" }).length === rel.filter((r) => r.il === 1).length && all({ law: "lawful" }).length === rel.filter((r) => r.il === 0).length, `${tag}: law`);
  ok(all({ paid: true }).length === n.payout && all({ pay: 50000 }).length === rel.filter((r) => Math.max(r.rw ?? 0, r.rwm ?? 0) >= 50000).length, `${tag}: paid / pay`);
  ok(all({ has: ["bp"] }).length === rel.filter((r) => r.bp?.length).length && all({ has: ["bp", "rep"] }).length === rel.filter((r) => r.bp?.length && givesRep(r)).length, `${tag}: has bp, bp+rep`);
  ok(all({ norep: true }).length === rel.filter((r) => !needsStanding(M, r)).length && all({ norep: true }).length < def.length, `${tag}: no standing needed (${all({ norep: true }).length})`);
  const ty = M.types.find((t) => t[0] === "mercenary")?.[0] ?? M.types[0][0];
  ok(all({ type: ty }).length === rel.filter((r) => r.ty !== undefined && M.types[r.ty][0] === ty).length, `${tag}: type ${ty}`);
  const fac = M.factions.findIndex((f) => f[0] === "FactionReputation_Lawful_FoxwellEnforcement");
  ok(fac >= 0 && all({ faction: "Lawful_FoxwellEnforcement" }).length === rel.filter((r) => [...(r.rep ?? []), ...(r.rq ?? [])].some((x) => x[0] === fac)).length
    && all({ faction: "Lawful_FoxwellEnforcement" }).length > 0, `${tag}: faction Foxwell (${all({ faction: "Lawful_FoxwellEnforcement" }).length})`);
  const akuraRows = all({ bp: akura!.id, dev: true, src: "all" });
  ok(akuraRows.length > 0 && akuraRows.every((i) => poolAwards(M, rows[i]).some((p) => p.awards.some((a) => a.id === akura!.id))), `${tag}: bp filter = rows awarding Akura (${akuraRows.length})`);
  ok(all({ q: "salvagers adagio" }).every((i) => /salvagers/i.test(missionTitle(M, rows[i]).text)) && all({ q: "salvagers adagio" }).length > 0, `${tag}: search`);

  // ---- blueprint filters against hand counts
  const ball = (f: Partial<typeof BLUEPRINT_FILTER>, owned?: Set<string>) => filterBlueprints(bx, { ...BLUEPRINT_FILTER, ...f }, owned);
  ok(ball({}).length === br.length, `${tag}: no blueprint filter = all`);
  ok(ball({ from: "none" }).length === br.length - B.counts.awarded && ball({ from: "mission" }).length === B.counts.awarded, `${tag}: from none = blueprints - awarded (released contracts only)`);
  ok(ball({ kind: ["armor"] }).length === br.filter((r) => r.kd === "armor").length && ball({ kind: ["armor", "fps-weapon"] }).length === br.filter((r) => r.kd === "armor" || r.kd === "fps-weapon").length, `${tag}: kind`);
  const iron = br.filter((r) => r.r.some(([, m]) => B.mats[m][0] === "Iron")).length;
  ok(ball({ mat: "Iron" }).length === iron && iron > 0 && iron < br.length, `${tag}: material Iron (${iron})`);
  ok(ball({ size: [3] }).length === br.filter((r) => r.sz === 3).length && ball({ mfr: "BEHR" }).length === br.filter((r) => r.mf !== undefined && B.makers[r.mf][0] === "BEHR").length, `${tag}: size / maker`);
  ok(ball({ q: "akura" }).some((i) => br[i].id === akura!.id) && ball({ q: "glacosite" }).length >= 1, `${tag}: search name + material`);
  const mi = bx.missionById.get(rows[akuraRows[0]].id)!;
  const want = [...new Set(B.missions[mi].p.flatMap(([p]) => B.pools[p].b.map((b) => b[0])))].sort((a, b) => a - b).join();
  ok(ball({ m: B.missions[mi].id }).join() === want, `${tag}: m filter = pool union of that contract`);
  const gName = B.givers[B.missions[mi].g!];
  ok(ball({ giver: gName }).every((i) => bx.live[i].some((s) => B.missions[s.mission].g === B.missions[mi].g)) && ball({ giver: gName }).includes(bx.byId.get(akura!.id)!), `${tag}: giver ${gName}`);
  const owned = new Set([akura!.id]);
  ok(ball({ own: "owned" }, owned).length === 1 && ball({ own: "missing" }, owned).length === br.length - 1, `${tag}: owned / missing`);

  // cross-links resolve on the other page
  const link = new URL(missionsHref({ m: B.missions[mi].id, channel: mc.id }), "http://x/").searchParams.get("m")!;
  const blink = new URL(blueprintsHref({ bp: akura!.id, channel: mc.id }), "http://x/").searchParams.get("bp")!;
  ok(mx.byId.has(link) && bx.byId.has(blink), `${tag}: cross-link ids resolve on the other page`);
  ok(sortBy(def.map((i) => rows[i]), (r) => r.rw, "desc")[0].rw === Math.max(...rel.map((r) => r.rw ?? 0)), `${tag}: sort by payout desc`);

  // ---- game versions in the baked files
  const MV = versionsOf(M), BV = versionsOf(B);
  ok(!!MV && !!BV, `${tag}: both files carry a build table`);
  if (MV && BV) {
    for (const [nm, V, d] of [["missions", MV, M], ["blueprints", BV, B]] as const) {
      const sorted = V.builds.every((b, i) => i === 0 || vcmp(V.builds[i - 1], b) < 0);
      ok(sorted && V.builds[V.last] === d.build && V.last === V.builds.length - 1, `${tag} ${nm}: builds in numeric order, the last is the file's build ${d.build} (no later build: ${V.builds.join(" ")})`);
      const rs: Versioned[] = d.rows;
      ok(rs.every((r) => (r.fs === undefined || (Number.isInteger(r.fs) && r.fs >= 0 && r.fs <= V.last)) && (r.vc ?? []).every(([b, c]) => b > 0 && b <= V.last && /^[A-Z]+$/.test(c) && (r.fs === undefined || b > r.fs)))
        && rs.every((r) => firstSeen(V, r) !== null), `${tag} ${nm}: fs / vc resolve, a change comes after the first build`);
      const rem = removedOf(d, V);
      ok(rem.length === (d.removed ?? []).length && rem.every((x) => x[3] < x[4] && x[2] <= x[3] && (x[6] === undefined || x[6] > x[4]))
        && rem.every((x) => (x[6] === undefined) === !rs.some((r) => r.id === x[0])), `${tag} ${nm}: ${rem.length} removed entries resolve; gone ones are not rows, gaps are`);
      ok(!!V.has && Object.keys(V.first).every((k) => snapsOf(V, k).length > 0 && snapsOf(V, k).includes(V.last))
        && rs.every((r) => r.fs === undefined || hasSnap(V, r.s ?? "bp", r.fs) || r.s === "l") && rs.every((r) => (r.vc ?? []).every(([b]) => r.s === "l" || hasSnap(V, r.s ?? "bp", b))),
        `${tag} ${nm}: every first-seen / change build is a snapshot of the row's kind (${Object.entries(V.has ?? {}).map(([k, h]) => `${k}: ${h.length}`).join(", ")})`);
      const names = nm === "missions" ? MISSION_CHANGES : BLUEPRINT_CHANGES;
      ok(rs.every((r) => (r.vc ?? []).every(([, c]) => [...c].every((x) => x in names))), `${tag} ${nm}: every change code has a name`);
      if (V.live && V.ptu) ok(true, `${tag} ${nm}: LIVE ${V.live}, PTU ${V.ptu}`);
    }
    if (mc.id === "ptu" && MV.ptu) ok(M.build === MV.ptu && MV.builds.every((b) => vcmp(b, M.build) <= 0), `${tag}: the PTU bake uses no build after ${M.build}`);
    // filters narrow as a hand count says
    const mvf = (ver: "new" | "added" | "since" | "changed", vb = "") => rows.filter((r) => versionMatches(MV, r, { ver, vb })).length;
    const handNew = rows.filter((r) => r.fs === MV.last && MV.first[r.s] !== MV.last).length;
    ok(mvf("new") === handNew, `${tag}: missions new in ${M.build} = ${handNew}`);
    const b203 = MV.builds.find((b) => b.startsWith("5.0.203.55743"));
    if (b203) {
      const i = MV.builds.indexOf(b203);
      ok(mvf("added", b203) === rows.filter((r) => r.fs === i).length && mvf("added", b203) > 300, `${tag}: missions added in ${b203}: ${mvf("added", b203)}`);
      ok(mvf("changed", b203) === rows.filter((r) => (r.vc ?? []).some((x) => x[0] === i)).length && mvf("changed", b203) > 0, `${tag}: missions changed in ${b203}: ${mvf("changed", b203)}`);
      ok(mvf("since", MV.builds[0]) === rows.filter((r) => r.fs !== undefined && r.fs > 0 && r.fs !== MV.first[r.s]).length, `${tag}: missions added since ${MV.builds[0]}: ${mvf("since", MV.builds[0])}`);
    }
    const bvf = (ver: "new" | "added" | "since" | "changed", vb = "") => br.filter((r) => versionMatches(BV, r, { ver, vb })).length;
    ok(bvf("since", BV.builds[0]) === br.filter((r) => r.fs !== undefined).length && bvf("since", BV.builds[0]) > 50, `${tag}: blueprints added since ${BV.builds[0]}: ${bvf("since", BV.builds[0])}`);
    const dd = versionDiff(BV, br, removedOf(B, BV), 0, BV.last);
    ok(dd.added.length === bvf("since", BV.builds[0]) && JSON.stringify(dd.left) === "{}", `${tag}: blueprint diff first -> last: ${dd.added.length} added, ${dd.changed.length} changed, ${dd.removed.length} removed`);
    // contracts: a range with no contracts snapshot at one end says nothing about contracts (the 4.10 -> 5.0 jump is
    // not pinned on 5.0.203.55743, and the broker-only builds do not read as "nothing happened")
    const cs = snapsOf(MV, "c");
    const gapB = MV.builds.findIndex((_, i) => i > cs[0] && !cs.includes(i));
    if (gapB > 0) {
      const after = cs.find((i) => i > gapB)!;
      const dg = versionDiff(MV, rows, removedOf(M, MV), gapB, after);
      ok(dg.added.every((i) => rows[i].s === "b") && (dg.left.c ?? 0) > 0, `${tag}: Compare ${MV.builds[gapB]} (no contracts snapshot) -> ${MV.builds[after]}: ${dg.left.c} contracts left out, ${dg.added.length} added`);
      ok(mvf("since", MV.builds[gapB]) === rows.filter((r) => r.s === "b" && r.fs !== undefined && r.fs > gapB).length, `${tag}: no contract counts as added since ${MV.builds[gapB]} (contracts snapshot gap)`);
      const fsC = rows.find((r) => r.s === "c" && r.fs === after);
      if (fsC) ok(addedText(MV, fsC) === `First seen in ${MV.builds[after]} (previous contracts snapshot: ${MV.builds[cs[cs.indexOf(after) - 1]]})`, `${tag}: ${addedText(MV, fsC)}`);
    }

    // recompute from the snapshots: first build of every id (and the removed list), builds <= this file's build
    if (existsSync(SNAPS)) {
      const builds = readdirSync(SNAPS).filter((b) => /^\d/.test(b) && vcmp(b, M.build) <= 0).sort(vcmp);
      for (const [name, V, d] of [["blueprints", BV, B], ["contracts", MV, M], ["missions", MV, M]] as const) {
        const first = new Map<string, string>(), last = new Map<string, string>(), held: string[] = [], gaps: string[] = [];
        let latest = new Set<string>();
        for (const b of builds) {
          const recs = snap(b, name);
          if (!recs) continue;
          held.push(b);
          latest = new Set(recs.map((x: any) => String(x.id).toLowerCase()));
          for (const id of latest) {
            if (last.has(id) && held[held.length - 2] !== last.get(id)) gaps.push(`${id}@${held[held.indexOf(last.get(id)!) + 1]}-${b}`);
            if (!first.has(id)) first.set(id, b);
            last.set(id, b);
          }
        }
        if (!held.length) continue;
        const want = (r: Versioned) => first.get(r.id);
        const rs = (d.rows as Versioned[]).filter((r) => name === "blueprints" || (name === "contracts" ? r.s === "c" : r.s === "b"));
        const bad = rs.filter((r) => { const f = firstSeen(V, r); return !f || V.builds[f.build] !== want(r) || f.orEarlier !== (want(r) === held[0]); });
        ok(bad.length === 0 && rs.length > 0, `${tag} ${name}: first build of ${rs.length} rows = the snapshots (${bad.length} differ${bad.length ? `, e.g. ${bad[0].id}` : ""}), "or earlier" where they start (${held[0]})`);
        const gone = [...last.keys()].filter((id) => !latest.has(id)).sort().join();
        const rem = removedOf(d, V);
        ok(rem.filter((x) => x[6] === undefined).map((x) => x[0]).filter((id) => last.has(id)).sort().join() === gone, `${tag} ${name}: removed = ids gone since an earlier snapshot (${gone.split(",").filter(Boolean).length})`);
        const src = name === "blueprints" ? "bp" : name === "contracts" ? "c" : "b";
        const mine = rem.filter((x) => x[6] !== undefined && x[5] === src).map((x) => `${x[0]}@${V.builds[x[4]]}-${V.builds[x[6]!]}`).sort().join();
        ok(mine === gaps.sort().join(), `${tag} ${name}: gaps (missing from a middle snapshot, then back) = the snapshots (${gaps.length}${gaps.length ? `: ${gaps.join(" ")}` : ""})`);
      }
      // craft-time changes (code T) recomputed for every blueprint
      const ct = new Map<string, number>(), changes = new Map<string, string[]>();
      for (const b of builds) {
        const recs = snap(b, "blueprints");
        if (!recs) continue;
        for (const x of recs) {
          const id = String(x.id).toLowerCase(), t = x.tiers?.[0]?.craftTimeSeconds;
          if (ct.has(id) && t != null && ct.get(id) !== t) changes.set(id, [...(changes.get(id) ?? []), b]);
          if (t != null) ct.set(id, t);
        }
      }
      const mine = new Map(br.filter((r) => (r.vc ?? []).some((x) => x[1].includes("T"))).map((r) => [r.id, r.vc!.filter((x) => x[1].includes("T")).map((x) => BV.builds[x[0]])]));
      ok(JSON.stringify([...changes].sort()) === JSON.stringify([...mine].sort()), `${tag}: craft-time changes = the snapshots (${changes.size} blueprints)`);
    } else console.log(`skip ${tag}: no ${SNAPS} for the history recompute`);
  }
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all ok");
