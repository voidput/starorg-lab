// Blueprints page (src/blueprints/state.ts, model.ts, owned.ts) on the baked files of both channels: URL state round
// trip and defaults, saved view vs URL, owned toggling and the owned filter, column sorts, facets, sources grouped by
// giver, the source / contract / material / kind filters against hand counts.
// Run: node --no-warnings tests/blueprints_state.test.ts
import { readFileSync } from "node:fs";
import {
  filterBlueprints, indexBlueprints, isBlueprintsData, recipeText, type BlueprintsData,
} from "../src/contracts/data.ts";
import { amountText, buildRows, COLS, facets, sizeLabel, sortRows, sourcesByGiver } from "../src/blueprints/model.ts";
import { parseOwned, toggleOwned } from "../src/blueprints/owned.ts";
import {
  clearFilters, DEFAULT, hasView, isFiltered, parseState, toFilter, toQuery, toSaved, type BlueprintsState,
} from "../src/blueprints/state.ts";

let fails = 0;
const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };

// ---- state: defaults, round trip, validation ----
ok(toQuery(DEFAULT) === "", "defaults give an empty query");
ok(same(parseState(""), DEFAULT), "empty query gives the defaults");
const full: BlueprintsState = {
  channel: "ptu", q: "akura shield", kind: ["ship-component", "armor"], type: "Shield", size: [1, 3], mfr: "BEHR", mat: "Iron",
  from: "mission", giver: "Headhunters", own: "missing", m: "63550989-f035-4dc6-a8f6-c6f5c8482c33",
  bp: "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", sort: "time", dir: -1,
};
const fq = toQuery(full);
const back = parseState(`?${fq}`);
ok(same(back, full), `round trip of a full state (${fq})`);
ok(fq.includes("kind=ship-component,armor") && fq.includes("size=1,3"), "lists are comma separated, kinds in KINDS order");
ok(toQuery(parseState("?size=3,1,x,-2,3")) === "size=1,3", "sizes: integers, sorted, deduplicated");
ok(parseState("?kind=armor,nope").kind.join() === "armor", "unknown kinds dropped");
ok(parseState("?from=maybe&own=yes&sort=nope&dir=up").from === "" && parseState("?own=yes").own === "" && parseState("?sort=nope").sort === "name"
  && parseState("?dir=up").dir === 1, "bad from / own / sort / dir fall back to defaults");
ok(parseState("?sort=own").sort === "name", "the owned column is not a sort key");
ok(parseState("?bp=6F72BC54-DDC6-4A08-B68E-0B8506CD43A8").bp === "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", "bp is lower-cased");
ok(parseState("?channel=live").channel === "live" && !toQuery(parseState("?channel=live")).includes("channel"), "channel live left out");

// ---- saved view vs URL ----
const saved = toSaved({ ...full, channel: "live" });
const sv = new URLSearchParams(saved.view);
ok(!sv.has("bp") && !sv.has("m") && sv.get("q") === full.q, "saved view leaves out bp and m");
const fromSaved = parseState("", saved);
ok(fromSaved.q === full.q && fromSaved.own === "missing" && fromSaved.bp === "" && fromSaved.m === "", "bare URL takes the saved view");
const linked = parseState("?bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", saved);
ok(linked.q === full.q && linked.own === "missing" && linked.bp === full.bp, "a link that only opens a blueprint opens it on top of the saved view");
const linkedM = parseState("?m=15b17f37-0000-0000-0000-000000000000", saved);
ok(linkedM.q === "" && linkedM.own === "" && linkedM.m.startsWith("15b17f37"), "a URL with a view parameter (m filter) is the whole view (saved view ignored)");
ok(parseState("?channel=ptu", saved).channel === "ptu" && parseState("?channel=ptu", saved).q === full.q, "a channel-only URL keeps the saved view");
ok(!hasView("?utm=1") && hasView("?q=x") && !hasView("?bp=x&channel=ptu"), "hasView: the page's own view parameters only (channel and bp are link-only)");
ok(parseState("", { view: 42 as unknown as string }).sort === "name", "a broken saved view gives the defaults");
ok(isFiltered(full) && !isFiltered(DEFAULT) && !isFiltered(clearFilters(full)), "isFiltered / clearFilters");
ok(clearFilters(full).channel === "ptu" && clearFilters(full).bp === full.bp && clearFilters(full).sort === "time", "clearFilters keeps channel, sort, selection");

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

ok(amountText(1.2) === "1.2" && amountText(1700) === "1,700" && amountText(0.12345) === "0.123", "amountText");

// ---- the baked files ----
for (const file of ["blueprints.json", "blueprints-ptu.json"]) {
  const j: unknown = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  if (!isBlueprintsData(j)) { ok(false, `${file}: is blueprints data`); continue; }
  const d: BlueprintsData = j;
  const ix = indexBlueprints(d);
  const views = buildRows(ix, new Set());
  ok(views.length === d.rows.length && views.every((v, i) => v.i === i && v.id === d.rows[i].id), `${file}: one view per row (${views.length})`);
  ok(views.every((v) => v.mats === recipeText(d, d.rows[v.i])), `${file}: materials column = recipeText`);
  ok(views.filter((v) => v.contracts > 0).length === d.counts.awarded, `${file}: rows with a contract = counts.awarded (${d.counts.awarded})`);
  ok(views.every((v) => (v.contracts > 0) === (v.best !== null)), `${file}: best award exactly when a released contract awards it`);
  ok(views.every((v) => v.contracts + v.dev === new Set((ix.sources[v.i] ?? []).map((s) => s.mission)).size), `${file}: released + unreleased = all contracts of a row`);
  ok(views.filter((v) => v.contracts === 0 && v.dev > 0).length === (d.counts.awardedUnreleased ?? 0), `${file}: rows awarded only by unreleased contracts = counts.awardedUnreleased (${d.counts.awardedUnreleased})`);
  const daimyo = views.find((v) => v.id === "ca04f474-538a-4d73-8b76-2c20d0433f0f");
  if (daimyo) ok(daimyo.contracts === 0 && daimyo.dev > 0 && daimyo.best === null, `${file}: Monde Arms Daimyo: only unreleased contracts, no award tag`);
  ok(views.every((v) => sizeLabel(v) === (v.size != null ? `S${v.size}` : v.cls)), `${file}: size label`);

  // owned filter
  const ids = d.rows.slice(0, 5).map((r) => r.id);
  const ownSet = ids.reduce((s, id) => toggleOwned(s, id), new Set<string>());
  ok(filterBlueprints(ix, { ...toFilter(DEFAULT), own: "owned" }, ownSet).length === 5, `${file}: own=owned gives the ticked rows`);
  ok(filterBlueprints(ix, { ...toFilter(DEFAULT), own: "missing" }, ownSet).length === d.rows.length - 5, `${file}: own=missing gives the rest`);
  ok(buildRows(ix, ownSet).filter((v) => v.owned).length === 5, `${file}: views carry the owned flag`);

  // source, contract, kind, material filters against hand counts
  const none = filterBlueprints(ix, { ...toFilter(DEFAULT), from: "none" }).length;
  ok(none === d.counts.blueprints - d.counts.awarded, `${file}: from=none = blueprints - awarded (${none})`);
  const mi = d.missions.findIndex((m) => m.p.length > 0);
  const m = d.missions[mi];
  const want = new Set(m.p.flatMap(([p]) => d.pools[p].b.map(([r]) => r)));
  const got = filterBlueprints(ix, { ...toFilter(DEFAULT), m: m.id });
  ok(got.length === want.size && got.every((i) => want.has(i)), `${file}: m filter = the pool union of ${m.k} (${want.size})`);
  ok(filterBlueprints(ix, { ...toFilter(DEFAULT), m: "00000000-0000-0000-0000-000000000000" }).length === 0, `${file}: unknown m matches nothing`);
  ok(filterBlueprints(ix, { ...toFilter(DEFAULT), kind: ["armor"] }).length === d.rows.filter((r) => r.kd === "armor").length, `${file}: kind=armor hand count`);
  const mat = d.mats[0][0];
  ok(filterBlueprints(ix, { ...toFilter(DEFAULT), mat }).length === d.rows.filter((r) => r.r.some(([, x]) => d.mats[x][0] === mat)).length, `${file}: mat=${mat} hand count`);

  // sorts
  for (const c of COLS.filter((x) => x.sort)) {
    for (const dir of [1, -1] as const) {
      const s = sortRows(views, c.key, dir);
      const vals = s.map((v) => c.sort!(v));
      const firstEmpty = vals.findIndex((x) => x == null || x === "");
      const tailEmpty = firstEmpty < 0 || vals.slice(firstEmpty).every((x) => x == null || x === "");
      const head = (firstEmpty < 0 ? vals : vals.slice(0, firstEmpty)) as (string | number)[];
      const ordered = head.every((x, i) => i === 0 || (typeof x === "number" ? (x - (head[i - 1] as number)) * dir >= 0
        : String(head[i - 1]).localeCompare(String(x), undefined, { numeric: true, sensitivity: "base" }) * dir <= 0));
      ok(s.length === views.length && tailEmpty && ordered, `${file}: sort ${c.key} ${dir > 0 ? "asc" : "desc"}: ordered, empty values last`);
    }
  }

  // facets
  const fc = facets(ix);
  ok(fc.kinds.reduce((a, k) => a + k.n, 0) === d.rows.length, `${file}: kind facet counts add up to the rows`);
  ok(fc.sizes.every((z, i) => i === 0 || z > fc.sizes[i - 1]) && fc.sizes.length > 0, `${file}: sizes sorted, distinct`);
  ok(fc.givers.every((g) => filterBlueprints(ix, { ...toFilter(DEFAULT), giver: g.name }).length === g.n), `${file}: giver facet counts = giver filter counts`);
  ok(fc.makers.every((x) => filterBlueprints(ix, { ...toFilter(DEFAULT), mfr: x.code }).length === x.n), `${file}: maker facet counts = maker filter counts`);

  // sources grouped by giver
  const rich = views.reduce((a, v) => (v.contracts > a.contracts ? v : a), views[0]);
  const groups = sourcesByGiver(ix, rich.i);
  const lines = groups.flatMap((g) => g.lines);
  ok(lines.length === rich.contracts + rich.dev && new Set(lines.map((l) => l.mission.id)).size === lines.length, `${file}: ${rich.name}: one line per contract (${rich.contracts})`);
  ok(groups[0].lines[0].award.cls === rich.best!.cls, `${file}: ${rich.name}: first giver holds the surest award`);
  ok(new Set(groups.map((g) => g.giver)).size === groups.length, `${file}: givers not repeated`);
  ok(views.filter((v) => v.contracts === 0 && v.dev === 0).every((v) => sourcesByGiver(ix, v.i).length === 0), `${file}: no groups without a contract`);
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("blueprints state: all ok");
