// Blueprints page (src/blueprints/state.ts, model.ts, owned.ts) on the baked files of both channels: URL state round
// trip and defaults, old links, saved view vs URL, owned toggling, export / import of the owned list, the facet scan
// (mode, category, where from, More filters, contract filter) against hand counts, the search over blueprints and the
// contracts that award them, sorts, groupings, "clear only what hides it", the Plan's contract list, the contracts
// of one blueprint.
// Run: node --no-warnings tests/blueprints_state.test.ts
import { readFileSync } from "node:fs";
import {
  awardRank, indexBlueprints, isBlueprintsData, isMissionsData, recipeText, systemsOf, versionsOf, words, type BlueprintsData, type MissionsData,
} from "../src/contracts/data.ts";
import { contractExtras } from "../src/contracts/extras.ts";
import {
  alsoAwards, amountText, awardLabel, BEST_MIN, contractGiver, contractTitle, FIXED_W, foldContracts, OPTIONAL_COLS, setNotes, setSystems, tableFit, restOfType, bestRank, buildRows, contractList, contractsOf, contractTexts, F, facetCounts, facets, GROUP_IDS,
  groupSpec, listSummary, moreCount, passing, perRunText, progress, revealPatch, scan, searchHit, sizeGradeLabel, sizeLabel, SORT_FIELDS,
  SORT_TIE, whereOf, type BlueprintQuery,
} from "../src/blueprints/model.ts";
import { applyImport, importDiff, ownedFile, parseOwned, readOwnedFile, toggleOwned } from "../src/blueprints/owned.ts";
import {
  clearFilters, clearMore, DEFAULT, hasView, isFiltered, parseState, toFilter, toQuery, toSaved, type BlueprintsState,
} from "../src/blueprints/state.ts";
import { groupBy, ofStat } from "../src/ui/listing.ts";
import { sortByKeys, sortKeysFor } from "../src/ui/sort.ts";

let fails = 0;
const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };

// ---- state: defaults, round trip, validation ----
ok(toQuery(DEFAULT) === "", "defaults give an empty query");
ok(same(parseState(""), DEFAULT), "empty query gives the defaults");
const full: BlueprintsState = {
  channel: "ptu", q: "akura shield", kind: ["ship-component", "armor"], where: ["sure", "none"], type: "Shield", size: [1, 3], mfr: "BEHR", mat: "Iron",
  giver: "Headhunters", sys: ["Stanton", "Pyro"], added: "5.0", own: "missing", m: "63550989-f035-4dc6-a8f6-c6f5c8482c33",
  bp: "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", pc: "15b17f37-0000-0000-0000-000000000000", sort: "time", dir: -1, group: "", view: "plan", list: "missions",
  ver: "changed", vb: "4.10.201.48085", vfrom: "4.10.196.36804", vto: "5.0.205.26720",
};
const fq = toQuery(full);
const back = parseState(`?${fq}`);
ok(same(back, full), `round trip of a full state (${fq})`);
ok(fq.includes("kind=ship-component,armor") && fq.includes("size=1,3") && fq.includes("from=sure,none") && fq.includes("sys=Stanton,Pyro"), "lists are comma separated, in their fixed order");
ok(fq.includes("group=none") && !toQuery({ ...DEFAULT, group: "kind" }).includes("group"), "grouping: Category is the default, None is written as none");
ok(toQuery(parseState("?size=3,1,x,-2,3")) === "size=1,3", "sizes: integers, sorted, deduplicated");
ok(parseState("?kind=armor,nope").kind.join() === "armor", "unknown kinds dropped");
ok(parseState("?from=maybe&own=yes&sort=nope&dir=up&group=x&view=y&list=z").where.length === 0 && parseState("?own=yes").own === "" && parseState("?sort=nope").sort === "name"
  && parseState("?dir=up").dir === 1 && parseState("?group=x").group === "kind" && parseState("?view=y").view === "table" && parseState("?list=z").list === "bp",
  "bad from / own / sort / dir / group / view / list fall back to defaults");
ok(parseState("?sort=own").sort === "name", "the owned column is not a sort key");
ok(parseState("?sys=pyro,NYX,mars").sys.join() === "Pyro,Nyx", "systems: any case, unknown dropped, fixed order");
ok(parseState("?bp=6F72BC54-DDC6-4A08-B68E-0B8506CD43A8").bp === "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", "bp is lower-cased");
ok(parseState("?channel=live").channel === "live" && !toQuery(parseState("?channel=live")).includes("channel"), "channel live left out");

// ---- table columns for the room: never wider than the frame, optional columns in order, Best way flexible ----
{
  const width = (f: ReturnType<typeof tableFit>) => (f.phone ? 0 : f.name + FIXED_W.own + (f.shortContracts ? FIXED_W.contractsShort : FIXED_W.contracts) + f.best
    + f.cols.reduce((a, k) => a + OPTIONAL_COLS.find(([x]) => x === k)![1], 0));
  let okAll = true, prev = -1;
  for (let w = 360; w <= 2000; w += 7) {
    const f = tableFit(w);
    if (f.phone) { okAll &&= w < 600; continue; }
    const order = OPTIONAL_COLS.map(([k]) => k).slice(0, f.cols.length);
    okAll &&= width(f) <= w && f.cols.join() === order.join() && f.best > 0 && f.name >= FIXED_W.name && f.cols.length >= prev;
    prev = f.cols.length;
  }
  ok(okAll, "tableFit: phone below 600 px, else the widths add up to at most the frame, optional columns in order and only gained as it widens");
  const t754 = tableFit(754), t1566 = tableFit(1566);
  ok(!t754.phone && t754.best >= BEST_MIN && !t754.cols.includes("mats") && !t1566.phone && t1566.cols.length === OPTIONAL_COLS.length,
    "tableFit: beside the detail at 1280 px Best way keeps its room (no materials); every column at 1600 px");
}

// ---- old links ----
ok(parseState("?from=mission").where.join() === "sure,pool,chance", "old from=mission reads as the three award classes");
ok(parseState("?from=none").where.join() === "none", "old from=none still works");
ok(parseState("?own=owned").own === "owned" && parseState("?giver=Headhunters&mfr=BEHR&mat=Iron&type=Shield").giver === "Headhunters", "old own / giver / mfr / mat / type params");
ok(parseState("?sort=src&dir=desc").sort === "src" && parseState("?sort=kind").sort === "kind" && parseState("?sort=mats").sort === "mats", "old sort keys still sort");

// ---- saved view vs URL ----
const saved = toSaved({ ...full, channel: "live" });
const sv = new URLSearchParams(saved.view);
ok(!sv.has("bp") && !sv.has("m") && !sv.has("pc") && sv.get("q") === full.q && sv.get("view") === "plan", "saved view leaves out bp, pc and m, keeps the view");
const fromSaved = parseState("", saved);
ok(fromSaved.q === full.q && fromSaved.own === "missing" && fromSaved.view === "plan" && fromSaved.bp === "" && fromSaved.m === "", "bare URL takes the saved view");
const linked = parseState("?bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", saved);
ok(linked.q === full.q && linked.own === "missing" && linked.bp === full.bp, "a link that only opens a blueprint opens it on top of the saved view");
ok(parseState("?pc=abc", saved).pc === "abc" && parseState("?pc=abc", saved).view === "plan", "a picked-contract link keeps the saved view");
const linkedM = parseState("?m=15b17f37-0000-0000-0000-000000000000", saved);
ok(linkedM.q === "" && linkedM.own === "" && linkedM.m.startsWith("15b17f37"), "a URL with a view parameter (m filter) is the whole view (saved view ignored)");
ok(parseState("?channel=ptu", saved).channel === "ptu" && parseState("?channel=ptu", saved).q === full.q, "a channel-only URL keeps the saved view");
ok(!hasView("?utm=1") && hasView("?q=x") && hasView("?view=plan") && !hasView("?bp=x&channel=ptu&pc=y"), "hasView: the page's own view parameters only");
ok(parseState("", { view: 42 as unknown as string }).sort === "name", "a broken saved view gives the defaults");
ok(isFiltered(full) && !isFiltered(DEFAULT) && !isFiltered(clearFilters(full)), "isFiltered / clearFilters");
const cl = clearFilters(full);
ok(cl.q === full.q && cl.own === full.own && cl.channel === "ptu" && cl.bp === full.bp && cl.sort === "time" && cl.view === "plan" && cl.group === "",
  "Clear filters leaves mode, search, sort, grouping, view and selection");
ok(!isFiltered({ ...DEFAULT, q: "x", own: "owned" }), "mode and search are not filters Clear filters clears");
const cm = clearMore(full);
ok(cm.type === "" && cm.size.length === 0 && cm.sys.length === 0 && cm.kind.length === 2 && cm.where.length === 2, "clearMore clears only the More filters");
ok(moreCount(full) === 8 && moreCount(toFilter(DEFAULT)) === 0, "moreCount (six fields + Added in + the Game version field)");

// ---- owned ----
const A = "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", B = "63550989-f035-4dc6-a8f6-c6f5c8482c33";
let own = toggleOwned(new Set(), A);
ok(own.has(A) && own.size === 1, "toggleOwned adds");
const before = own;
own = toggleOwned(own, A);
ok(!own.has(A) && before.has(A), "toggleOwned removes, input set untouched");
ok(toggleOwned(new Set([A]), A, true).has(A) && !toggleOwned(new Set([A]), B, false).has(B), "toggleOwned with an explicit on");
ok(parseOwned({ v: 1, ids: [A, 3, "x", B.toUpperCase(), B] }).size === 2, "parseOwned keeps only lower-case GUIDs");
ok(parseOwned(null).size === 0 && parseOwned([A]).size === 0 && parseOwned({ ids: "x" }).size === 0, "parseOwned on junk is empty");

// ---- export / import ----
const exp = ownedFile(new Set([B, A]), new Date("2026-12-19T10:00:00Z"));
const expJ = JSON.parse(exp);
ok(expJ.v === 1 && expJ.ids[0] === B && expJ.ids[1] === A && expJ.exported === "2026-12-19T10:00:00.000Z", "export: versioned, ids sorted, dated");
const rd = readOwnedFile(exp);
ok(rd.ok && rd.ids.size === 2 && rd.skipped === 0, "import reads an export back");
const rd2 = readOwnedFile(JSON.stringify([A.toUpperCase(), "nope", 7]));
ok(rd2.ok && rd2.ids.has(A) && rd2.skipped === 2, "import: a bare array, any case, junk skipped and counted");
ok(!readOwnedFile(JSON.stringify({ kind: "something-else/loadout", v: 99, ids: [A] })).ok && !readOwnedFile(JSON.stringify({ kind: "starorg-lab/blueprints-owned", v: 2, ids: [A] })).ok
  && readOwnedFile(JSON.stringify({ kind: "starorg-lab/blueprints-owned", v: 1, ids: [A] })).ok, "import: another kind of file, or an unknown export version, is refused");
{
  const noKind = readOwnedFile(JSON.stringify({ ids: [A] }));
  const noV = readOwnedFile(JSON.stringify({ kind: "starorg-lab/blueprints-owned", ids: [A] }));
  const strV = readOwnedFile(JSON.stringify({ kind: "starorg-lab/blueprints-owned", v: "1", ids: [A] }));
  ok(!noKind.ok && /kind/.test(noKind.error) && !noV.ok && /version/.test(noV.error) && !strV.ok,
    "import: an object with no kind, no version or a non-numeric version is refused with a message saying why");
}
ok(!readOwnedFile("{not json").ok && !readOwnedFile('{"x":1}').ok && !readOwnedFile('{"ids":[]}').ok && !readOwnedFile('["x"]').ok, "import: not JSON, no ids, empty or no valid id is an error");
const C = "00000000-0000-0000-0000-00000000000c";
const df = importDiff(new Set([A]), new Set([B, C]), new Set([A, B]));
ok(df.add.join() === [B, C].sort().join() && df.drop.join() === A && df.same === 0 && df.unknown === 1, "importDiff: added, dropped, unknown to this version");
ok(applyImport(new Set([A]), new Set([B]), "merge").size === 2 && applyImport(new Set([A]), new Set([B]), "replace").has(B) && !applyImport(new Set([A]), new Set([B]), "replace").has(A), "applyImport merge / replace");

ok(amountText(1.2) === "1.2" && amountText(1700) === "1,700" && amountText(0.12345) === "0.123", "amountText");

// ---- awards ----
ok(whereOf(null) === "none" && whereOf({ cls: "sure", chance: 1, share: 1, size: 1 }) === "sure" && whereOf({ cls: "other", chance: 1, share: 1, size: 3 }) === "chance", "whereOf (other outcome counts as by chance)");
ok(awardLabel({ cls: "pool", chance: 1, share: 1 / 13, size: 13 }) === "Pool · 1 of 13" && awardLabel({ cls: "chance", chance: 0.25, share: 1, size: 1 }) === "Chance · ≈25 %", "awardLabel");
ok(awardLabel({ cls: "chance", chance: 0.25, share: 1 / 9, size: 9 }) === "Chance · ≈2.8 %" && awardLabel({ cls: "chance", chance: 0, share: 1, size: 1 }) === "By chance",
  "awardLabel: a chance badge gives the odds per run for this blueprint (pool chance x share), not the pool's chance");
ok(perRunText({ cls: "chance", chance: 0.25, share: 1 / 6, size: 6 }) === "4.2 %" && perRunText({ cls: "other", chance: 1, share: 1, size: 1 }) === null, "perRunText");

// ---- game versions in the state
ok(parseState("?view=compare&vfrom=4.10.196.36804").view === "compare" && parseState("?view=compare&vfrom=4.10.196.36804").vfrom === "4.10.196.36804", "compare view and its From build parse");
{
  const bad = parseState("?ver=bogus&vb=x.y&vfrom=5.0;1&vto=..");
  ok(bad.ver === "" && bad.vb === "" && bad.vfrom === "" && bad.vto === "", "bad version params dropped");
  ok(toQuery({ ...DEFAULT, ver: "new", vb: "5.0.205.26720" }) === "ver=new" && toQuery({ ...DEFAULT, ver: "changed", vb: "5.0.205.26720" }) === "ver=changed&vb=5.0.205.26720", "ver=new carries no build; defaults left out");
  ok(parseState("?ver=added&vb=5.0.205.26720").ver === "" && parseState("?ver=since&vb=5.0.205.26720").ver === "", "added / since modes are gone (Added in is its own filter)");
  ok(isFiltered({ ...DEFAULT, ver: "new" }) && clearFilters({ ...DEFAULT, ver: "changed", vb: "5.0.205.26720", vfrom: "4.10.196.36804" }).ver === ""
    && clearFilters({ ...DEFAULT, vfrom: "4.10.196.36804" }).vfrom === "4.10.196.36804", "the version filter is a filter; Compare's builds are not");
  ok(clearMore({ ...DEFAULT, ver: "new" }).ver === "new" && clearMore({ ...DEFAULT, ver: "changed", vb: "4.10.201.48085" }).ver === "", "clearMore keeps the New chip");
  ok(moreCount(toFilter({ ...DEFAULT, ver: "changed", vb: "4.10.201.48085" })) === 1 && moreCount(toFilter({ ...DEFAULT, ver: "new" })) === 0, "moreCount counts the Game version field");
}

// ---- the baked files ----
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const F0: BlueprintQuery = toFilter(DEFAULT);
for (const [file, mfile] of [["blueprints.json", "missions.json"], ["blueprints-ptu.json", "missions-ptu.json"]]) {
  const j: unknown = read(file);
  if (!isBlueprintsData(j)) { ok(false, `${file}: is blueprints data`); continue; }
  const d: BlueprintsData = j;
  const ix = indexBlueprints(d);
  const views = buildRows(ix);
  const none = new Set<string>();
  const chay0 = contractTexts(d);
  ok(views.length === d.rows.length && views.every((v, i) => v.i === i && v.id === d.rows[i].id), `${file}: one view per row (${views.length})`);
  ok(views.every((v) => v.mats === recipeText(d, d.rows[v.i])), `${file}: materials = recipeText`);
  ok(views.filter((v) => v.contracts > 0).length === d.counts.awarded, `${file}: rows with a contract = counts.awarded (${d.counts.awarded})`);
  ok(views.every((v) => (v.contracts > 0) === (v.best !== null) && (v.where === "none") === (v.best === null)), `${file}: best award and where exactly when a released contract awards it`);
  ok(views.every((v) => v.contracts + v.dev === new Set((ix.sources[v.i] ?? []).map((s) => s.mission)).size), `${file}: released + unreleased = all contracts of a row`);
  ok(views.every((v) => sizeLabel(v) === (v.size != null ? `S${v.size}` : v.cls) && sizeGradeLabel(v).startsWith(sizeLabel(v))), `${file}: size labels`);

  // scan without filters: everything shown; facet counts add up
  const s0 = scan(ix, views, F0, none, chay0);
  ok(passing(views, s0).length === views.length, `${file}: no filter shows every row`);
  const c0 = facetCounts(views, s0, none);
  ok(c0.mode.all === views.length && c0.mode.owned === 0 && c0.mode.missing === views.length, `${file}: mode counts with nothing owned`);
  ok([...c0.kind.values()].reduce((a, b) => a + b, 0) === views.length && [...c0.where.values()].reduce((a, b) => a + b, 0) === views.length, `${file}: category and where-from counts add up`);
  ok((c0.where.get("none") ?? 0) === d.counts.blueprints - d.counts.awarded, `${file}: No known mission = blueprints - awarded`);

  // game versions: the filter narrows as a hand count says; the chip count is the New rows; reveal clears it
  const vs = versionsOf(d);
  if (!vs) ok(false, `${file}: has a build table`);
  else {
    const b = vs.builds.indexOf("5.0.202.46035");
    ok(b > 0 && passing(views, scan(ix, views, { ...F0, ver: "changed", vb: "5.0.202.46035" }, none, chay0)).length === d.rows.filter((r) => (r.vc ?? []).some((x) => x[0] === b)).length, `${file}: changed in 5.0.202.46035`);
    // New = the first-seen index says first seen in the file's build (not its oldest build)
    const sn = scan(ix, views, { ...F0, ver: "new" }, none, chay0);
    const newN = views.filter((v) => v.ver === "new").length;
    const handNew = views.filter((v) => v.added !== null && v.added.version !== null && v.added.build === d.build).length;
    ok(passing(views, sn).length === newN && newN === handNew && (facetCounts(views, s0, none).ver.get("new") ?? 0) === newN, `${file}: New in this build = ${newN} (index, chip count agrees)`);
    ok(views.every((v) => v.ver !== "changed" || (d.rows[v.i].vc ?? []).some((x) => x[0] === vs.last)), `${file}: a "changed" tag = a change in the file's build`);
    const old = views.find((v) => v.ver !== "new")!;
    ok(revealPatch(ix, old, { ...F0, ver: "new" }, none, chay0).ver === "", `${file}: revealing a row the version filter hides clears it`);
    ok(passing(views, scan(ix, views, { ...F0, ver: "changed", vb: "1.2.3.4" }, none, chay0)).length === 0, `${file}: a build the file lacks matches nothing`);
  }

  // mode
  const ownSet = new Set(d.rows.slice(0, 5).map((r) => r.id));
  ok(passing(views, scan(ix, views, { ...F0, own: "owned" }, ownSet, chay0)).length === 5, `${file}: Owned mode gives the ticked rows`);
  ok(passing(views, scan(ix, views, { ...F0, own: "missing" }, ownSet, chay0)).length === d.rows.length - 5, `${file}: Not owned gives the rest`);
  const sk = scan(ix, views, { ...F0, kind: ["armor"], own: "owned" }, ownSet, chay0);
  const ck = facetCounts(views, sk, ownSet);
  const armor = views.filter((v) => v.kind === "armor");
  ok(ck.mode.all === armor.length && ck.mode.owned === armor.filter((v) => ownSet.has(v.id)).length, `${file}: mode counts follow the other filters, not the mode`);
  ok((ck.kind.get("armor") ?? 0) === armor.filter((v) => ownSet.has(v.id)).length && (ck.kind.get("fps-weapon") ?? 0) === views.filter((v) => v.kind === "fps-weapon" && ownSet.has(v.id)).length,
    `${file}: category counts follow the mode, not the category`);

  // chips and More filters against hand counts
  const cnt = (f: Partial<BlueprintQuery>) => passing(views, scan(ix, views, { ...F0, ...f }, none, chay0)).length;
  ok(cnt({ kind: ["armor"] }) === d.rows.filter((r) => r.kd === "armor").length, `${file}: Category armor hand count`);
  ok(cnt({ where: ["sure", "pool", "chance"] }) === d.counts.awarded, `${file}: the three award classes = awarded`);
  ok(cnt({ where: ["sure"] }) === views.filter((v) => v.best?.cls === "sure").length, `${file}: Guaranteed = surest award sure`);
  const mat = d.mats[0][0];
  ok(cnt({ mat }) === d.rows.filter((r) => r.r.some(([, x]) => d.mats[x][0] === mat)).length, `${file}: material ${mat} hand count`);
  const sizes = [...new Set(d.rows.map((r) => r.sz).filter((x) => x !== undefined))] as number[];
  ok(cnt({ size: [sizes[0]] }) === d.rows.filter((r) => r.sz === sizes[0]).length, `${file}: size S${sizes[0]} hand count`);
  const fc = facets(ix, views);
  ok(fc.givers.every((g) => cnt({ giver: g.name }) === g.n), `${file}: giver options' counts = giver filter counts`);
  ok(fc.makers.every((x) => cnt({ mfr: x.code }) === x.n), `${file}: maker options' counts = maker filter counts`);
  // added in: every blueprint is in the first-seen index; 87 came with 5.0; the baseline rows name no version
  ok(!!d.seen && views.every((v) => v.added !== null) && fc.added.every((x) => cnt({ added: x.value }) === x.n) && fc.added[0]?.value === "5.0" && fc.added[0].n === 87,
    `${file}: added-in options (${fc.added.map((x) => `${x.value} ${x.n}`).join(", ")}) = added filter counts, newest first`);
  ok(views.filter((v) => v.added!.version === null).every((v) => v.added!.label === "≤ 4.10") && views.some((v) => v.added!.version === null)
    && views.every((v) => v.added!.ptuOnly === (d.channel === "ptu" && v.added!.version === "5.0")), `${file}: baseline rows read "≤ 4.10"; 5.0 rows are PTU only on the PTU file alone`);
  ok(fc.systems.every((x) => cnt({ sys: [x.name] }) === x.n) && fc.systems.length > 0, `${file}: system options' counts = system filter counts`);
  const pyro = views.filter((v) => (ix.live[v.i] ?? []).some((s) => systemsOf(d.missions[s.mission]?.sy).includes("Pyro"))).length;
  ok(cnt({ sys: ["Pyro"] }) === pyro, `${file}: Pyro = blueprints a released Pyro contract awards (${pyro})`);
  const mi = d.missions.findIndex((m) => m.p.length > 0);
  const m = d.missions[mi];
  const want = new Set(m.p.flatMap(([p]) => d.pools[p].b.map(([r]) => r)));
  ok(cnt({ m: m.id }) === want.size, `${file}: contract filter = the pool union of ${m.k} (${want.size})`);
  ok(cnt({ m: "00000000-0000-0000-0000-000000000000" }) === 0, `${file}: unknown contract filter matches nothing`);

  // search: own text and contract text
  const rich = views.reduce((a, v) => (v.contracts > a.contracts ? v : a), views[0]);
  const ws = words(rich.name);
  ok(searchHit(ix, rich, ws, chay0) === -1, `${file}: a blueprint's own name matches by its own text`);
  const titled = views.find((v) => v.contracts > 0 && d.missions[v.bestMission]?.t && !v.hay.includes(` ${words(d.missions[v.bestMission].t!)[0]} `))!;
  const tw = words(d.missions[titled.bestMission].t!);
  const hit = searchHit(ix, titled, tw, chay0);
  ok(hit >= 0 && tw.every((w) => chay0[hit].includes(w)), `${file}: "${d.missions[titled.bestMission].t}" finds ${titled.name} via a contract`);
  const sysHits = cnt({ q: "nyx" });
  ok(sysHits >= views.filter((v) => (v.sys & 4) !== 0).length, `${file}: searching a system name finds every blueprint a contract there awards (${sysHits})`);
  ok(cnt({ q: "zzqqxx" }) === 0, `${file}: a word nothing has matches nothing`);
  const giver = d.givers.find((g) => fc.givers.some((x) => x.name === g))!;
  ok(cnt({ q: giver }) >= fc.givers.find((x) => x.name === giver)!.n, `${file}: searching a giver finds its blueprints`);

  // factions from the missions file
  const mj: unknown = read(mfile);
  if (isMissionsData(mj)) {
    const md: MissionsData = mj;
    const ex = contractExtras(md, new Set(d.missions.map((x) => x.id)));
    const chay = contractTexts(d, ex);
    const withF = d.missions.findIndex((x) => !x.nr && (ex.get(x.id)?.factions.length ?? 0) > 0);
    if (withF >= 0) {
      const fac = ex.get(d.missions[withF].id)!.factions[0];
      const fw = words(fac);
      const byF = passing(views, scan(ix, views, { ...F0, q: fac }, none, chay));
      ok(byF.length > 0 && byF.some((v) => (ix.live[v.i] ?? []).some((s) => s.mission === withF)), `${file}: searching faction "${fac}" finds the blueprints its contracts award`);
      ok(chay0[withF] !== chay[withF] && fw.every((w) => chay[withF].includes(w)), `${file}: contract text gains its factions once the missions file is in`);
    } else ok(false, `${file}: some contract has a faction`);
  } else ok(false, `${mfile}: missions data`);

  // sorts: every field, both ways, empty values last, ties by name
  for (const key of Object.keys(SORT_FIELDS)) {
    for (const dir of [1, -1] as const) {
      const s = sortByKeys(views, sortKeysFor(SORT_FIELDS, { key, dir }, SORT_TIE));
      const vals = s.map((v) => SORT_FIELDS[key](v));
      const isEmpty = (x: unknown) => x == null || x === "";
      const firstEmpty = vals.findIndex(isEmpty);
      const tailEmpty = firstEmpty < 0 || vals.slice(firstEmpty).every(isEmpty);
      const head = (firstEmpty < 0 ? vals : vals.slice(0, firstEmpty)) as (string | number)[];
      const ordered = head.every((x, i) => i === 0 || (typeof x === "number" ? (x - (head[i - 1] as number)) * dir >= 0
        : String(head[i - 1]).localeCompare(String(x), undefined, { numeric: true, sensitivity: "base" }) * dir <= 0));
      ok(s.length === views.length && tailEmpty && ordered, `${file}: sort ${key} ${dir > 0 ? "asc" : "desc"}: ordered, empty values last`);
    }
  }
  const bySrc = sortByKeys(views, sortKeysFor(SORT_FIELDS, { key: "src", dir: 1 }, SORT_TIE));
  ok(bySrc[0].best?.cls === "sure" && bySrc[bySrc.length - 1].best === null, `${file}: Best way to get it: guaranteed first, no contract last`);
  ok(bySrc.filter((v) => v.best).every((v, i, a) => i === 0 || awardRank(a[i - 1].best!) <= awardRank(v.best!)), `${file}: Best way to get it follows the award rank`);
  ok(bestRank(views.find((v) => !v.best)!) === null, `${file}: bestRank of no contract is empty`);

  // groupings
  for (const g of GROUP_IDS) {
    const sp = groupSpec(g);
    const gs = groupBy(views, { key: sp.key, order: sp.order ?? undefined, other: sp.other, stat: ofStat((v) => ownSet.has(v.id)) });
    ok(gs.reduce((a, x) => a + x.count, 0) === views.length && new Set(gs.map((x) => x.id)).size === gs.length, `${file}: group by ${g}: every row once (${gs.length} groups)`);
    if (g === "where") ok(gs.map((x) => x.id).join() === ["sure", "pool", "chance", "none"].filter((w) => views.some((v) => v.where === w)).join(), `${file}: where groups in surest order`);
  }
  const pg = progress(views, ownSet);
  ok(pg.total === views.length && pg.owned === 5 && pg.kinds.reduce((a, k) => a + k.total, 0) === views.length, `${file}: collection progress adds up`);

  // clear only what hides it
  const target = views.find((v) => v.kind === "armor" && v.contracts > 0)!;
  const hiding: BlueprintQuery = { ...F0, kind: ["fps-weapon"], q: "zzqqxx", own: "owned", type: "nope", sys: [], where: [target.where] };
  const p = revealPatch(ix, target, hiding, none, chay0);
  ok(same(p, { q: "", kind: [], own: "", type: "" }), `${file}: revealPatch clears the search, category, mode and type that hide ${target.name}, not where-from (${JSON.stringify(p)})`);
  ok(Object.keys(revealPatch(ix, target, F0, none, chay0)).length === 0, `${file}: nothing hides it: an empty patch`);
  const after = scan(ix, views, { ...hiding, ...p }, none, chay0);
  ok(after.fail[target.i] === 0, `${file}: after the patch the row is shown`);

  // the contracts of one blueprint, also awards
  const lines = contractsOf(ix, rich.i);
  ok(lines.length === rich.contracts + rich.dev && new Set(lines.map((l) => l.mi)).size === lines.length, `${file}: ${rich.name}: one line per contract (${lines.length})`);
  ok(lines[0].award.cls === rich.best!.cls && !lines[0].dev && lines.every((l, i) => i === 0 || Number(lines[i - 1].dev) <= Number(l.dev)), `${file}: released first, the surest on top`);
  const sib = alsoAwards(ix, views, lines[0].mi, rich.i);
  ok(sib.every((x) => x.v.i !== rich.i) && sib.length === (ix.missionRows[lines[0].mi]?.length ?? 0) - 1, `${file}: Also awards = the contract's other blueprints (${sib.length})`);

  // Plan: List Missions
  const cl0 = contractList(ix, views, ownSet, "", chay0, "");
  ok(cl0.length === d.missions.filter((x, i) => !x.nr && (ix.missionRows[i]?.length ?? 0) > 0).length, `${file}: Missions list = released contracts with blueprints (${cl0.length})`);
  ok(cl0.every((c, i) => i === 0 || cl0[i - 1].missing >= c.missing) && cl0.every((c) => c.total === c.owned + c.missing), `${file}: most missing first, counts add up`);
  ok(cl0.every((c) => c.awards.every((a, i) => i === 0 || Number(c.awards[i - 1].owned) <= Number(a.owned))), `${file}: inside a contract, still missing first`);
  const allOwned = new Set(views.map((v) => v.id));
  ok(contractList(ix, views, allOwned, "", chay0, "missing").length === 0 && contractList(ix, views, allOwned, "", chay0, "owned").length === cl0.length, `${file}: Not owned lists nothing when all is owned`);
  const big = cl0.reduce((a, c) => (c.total > a.total ? c : a), cl0[0]);
  if (big.mission.t) {
    const byTitle = contractList(ix, views, none, big.mission.t, chay0, "").find((c) => c.id === big.id);
    ok(!!byTitle && byTitle.total === big.total, `${file}: searching a contract's title lists all it awards (${big.total})`);
  }
  const one = big.awards[0].v;
  const byName = contractList(ix, views, none, one.name, chay0, "").find((c) => c.id === big.id);
  ok(!!byName && byName.awards.every((a) => words(one.name).every((w) => a.v.hay.includes(w) || chay0[big.mi].includes(w))), `${file}: searching a blueprint name lists only matching blueprints in a contract`);
  // folded: one entry per title + giver + awarded set; every contract once, the order kept, no two sets read the same
  const sets = foldContracts(d, cl0);
  const readAs = (c: (typeof cl0)[number]) => [c.mission.t ?? c.id, contractGiver(d, c.mission), ...c.awards.map((a) => a.v.id).sort(), c.owned, c.missing].join("|");
  ok(sets.reduce((a, x) => a + x.vars.length, 0) === cl0.length && sets.length < cl0.length && sets.every((x) => x.vars[0] === x.c && x.id === x.c.id),
    `${file}: Missions list folds ${cl0.length} contracts into ${sets.length} entries`);
  ok(sets.every((x) => x.vars.every((c) => readAs(c) === readAs(x.c))) && new Set(sets.map((x) => readAs(x.c))).size === sets.filter((x) => x.c.mission.t).length + sets.filter((x) => !x.c.mission.t).length,
    `${file}: a folded entry's contracts read the same (title, giver, blueprints, owned and missing); no two entries do`);
  {
    // what a Missions list line reads: title, giver, systems, counts, and the note that sets look-alikes apart
    const mj2: unknown = read(mfile);
    const ex2 = isMissionsData(mj2) ? contractExtras(mj2, new Set(d.missions.map((x) => x.id))) : null;
    for (const [label, ex] of [["with the missions file", ex2], ["without it", null]] as const) {
      const notes = setNotes(d, sets, ex);
      const line = (x: (typeof sets)[number]) => [contractTitle(x.c.mission, d), contractGiver(d, x.c.mission), setSystems(x), x.c.missing, x.c.owned, x.c.total, notes.get(x.id) ?? ""].join("|");
      const seen = new Map<string, number>();
      for (const x of sets) seen.set(line(x), (seen.get(line(x)) ?? 0) + 1);
      const dup = [...seen].filter(([, k]) => k > 1);
      ok(dup.length === 0, `${file}: Missions list ${label}: no two entries read the same (${notes.size} notes${dup.length ? `; e.g. ${dup[0][0]}` : ""})`);
      ok([...notes.keys()].every((id) => { const x = sets.find((s) => s.id === id)!; return sets.some((s) => s !== x && contractTitle(s.c.mission, d) === contractTitle(x.c.mission, d) && contractGiver(d, s.c.mission) === contractGiver(d, x.c.mission)); }),
        `${file}: notes only on entries that share a title and giver with another`);
    }
  }
  const pos = sets.map((x) => cl0.indexOf(x.c));
  ok(pos.every((x, i) => i === 0 || x > pos[i - 1]) && sets.filter((x) => !x.c.mission.t).every((x) => x.vars.length === 1), `${file}: folding keeps the order; record-name contracts never fold`);
  const rt = restOfType(views, rich);
  ok(rt.rows.every((x) => x.id !== rich.id && x.kind === rich.kind && x.type === rich.type) && rt.rows.length === views.filter((x) => x.kind === rich.kind && x.type === rich.type).length - 1
    && rt.rows.every((x, i) => i === 0 || rt.rows[i - 1].name.localeCompare(x.name, undefined, { numeric: true, sensitivity: "base" }) <= 0), `${file}: rest of ${rt.label}: ${rt.rows.length} others, by name`);
  const ls = listSummary(views, ownSet);
  ok(ls.total === views.length && ls.owned === 5 && Object.values(ls.where).reduce((a, b) => a + b, 0) === views.length, `${file}: Plan summary adds up`);
  ok(passing(views, scan(ix, views, F0, none, chay0), F.q | F.own).length === views.length, `${file}: passing with ignored bits`);
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("blueprints state: all ok");
