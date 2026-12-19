// Missions page pure parts (src/missions/state.ts, src/missions/model.ts) on the real baked data: URL state round
// trip and defaults, saved state cleaning, a shared link not mixed with saved filters, row views, sort with empty
// values last, facets, filters against hand counts, paging.
// Run: node --no-warnings tests/missions_state.test.ts
import { readFileSync } from "node:fs";
import {
  filterMissions, indexMissions, isMissionsData, MISSION_FILTER, missionsHref, pageOf, repGain, type MissionsData,
} from "../src/contracts/data.ts";
import { withCurrent, blueprintNames, buildRows, COLS, facets, fmtMoney, itemGroups, sortRows } from "../src/missions/model.ts";
import {
  activeFilters, cleanSaved, clearFilters, DEFAULT, isSharedView, parseQuery, parseState, SORT_KEYS, toFilter, toggle, toQuery, toSaved,
  type MissionsState,
} from "../src/missions/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
/** same keys and values, key order ignored */
const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

// ---- state: defaults, round trip, bad input
ok(toQuery(DEFAULT) === "", "defaults give an empty query");
ok(JSON.stringify(parseState("")) === JSON.stringify(DEFAULT), "empty query + nothing saved = defaults");
ok(JSON.stringify(toFilter(DEFAULT)) === JSON.stringify(MISSION_FILTER), "default filter = MISSION_FILTER");
const full: MissionsState = {
  ...DEFAULT, channel: "ptu", q: "salvage nyx", giver: "Adagio Holdings", faction: "Lawful_AdagioHoldings", type: "salvage",
  sys: ["Pyro", "Nyx"], law: "lawful", pay: 25000, paid: true, norep: true, has: ["bp", "rep"], src: "all", dev: true,
  bp: "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", m: "67608eaf-63b0-4d4f-9103-7960eeeb9166", sort: "pay", dir: "desc",
};
const qs = toQuery(full);
ok(JSON.stringify(parseState(qs)) === JSON.stringify(full), `round trip: ${qs}`);
ok(qs.includes("sys=Pyro,Nyx") && qs.includes("has=bp,rep"), "lists comma separated, unescaped");
for (const k of SORT_KEYS) for (const dir of ["asc", "desc"] as const) {
  const s = { ...DEFAULT, sort: k, dir };
  if (JSON.stringify(parseState(toQuery(s))) !== JSON.stringify(s)) ok(false, `sort round trip ${k} ${dir}`);
}
ok(true, "sort round trip, every column both ways");
ok(SORT_KEYS.every((k) => COLS.some((c) => c.key === k)) && COLS.length === SORT_KEYS.length, "every sort key has a column");
const bad = parseQuery("sort=bogus&dir=up&law=maybe&src=x&pay=-5&sys=Hurston,nyx&has=bp,zz&m=<script>&bp=nope&channel=LIVE!!");
ok(bad.sort === undefined && bad.dir === undefined && bad.law === undefined && bad.src === undefined && bad.pay === undefined
  && bad.m === undefined && bad.bp === undefined && bad.channel === undefined, "bad values are dropped");
ok(JSON.stringify(bad.sys) === '["Nyx"]' && JSON.stringify(bad.has) === '["bp"]', "lists keep only known values (system case-insensitive)");
ok(parseQuery("pay=1234.9").pay === 1234 && parseQuery("pay=").pay === undefined, "pay: integer, empty ignored");
ok(parseQuery("m=67608EAF-63B0-4D4F-9103-7960EEEB9166").m === "67608eaf-63b0-4d4f-9103-7960eeeb9166", "ids lower-cased");
ok(parseState("channel=ptu").channel === "ptu" && toQuery({ ...DEFAULT, channel: "live" }) === "", "channel left out for LIVE");

// ---- saved state: URL wins; a shared view does not mix with saved filters
const saved = toSaved({ ...full, channel: "ptu" });
ok(!("m" in saved) && !("bp" in saved), "the link-only parts (open contract, blueprint filter) are not saved");
ok(!("bp" in cleanSaved({ bp: full.bp })), "an old save's bp is not read back");
ok(parseState("", { ...saved, bp: full.bp } as unknown).bp === "", "a bare visit after a blueprint link has no bp filter");
ok(same(cleanSaved(JSON.parse(JSON.stringify(saved))), saved), "saved state survives JSON");
ok(JSON.stringify(cleanSaved({ q: 5, sys: "Nyx", src: "zz", dev: "yes", sort: "pay" })) === '{"sort":"pay"}', "broken saved fields dropped");
ok(JSON.stringify(cleanSaved(null)) === "{}" && JSON.stringify(cleanSaved([1])) === "{}", "non-object save = nothing");
const restored = parseState("", saved);
ok(restored.q === full.q && restored.src === "all" && restored.channel === "ptu" && restored.m === "", "no query: the saved view comes back (no open contract)");
const shared = parseState("bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", saved);
ok(shared.bp === full.bp && shared.q === "" && shared.src === "c" && !shared.dev && shared.channel === "ptu", "a shared link: its own params + defaults, saved channel only");
ok(parseState("channel=live", saved).q === full.q && parseState("channel=live", saved).channel === "live", "channel-only URL keeps the saved filters");
const opened = parseState(`m=${full.m}`, saved);
ok(opened.m === full.m && opened.q === full.q && opened.src === "all" && !isSharedView(`m=${full.m}&channel=ptu`) && isSharedView("bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8"),
  "a link that only opens a contract opens it on top of the saved view; a bp link is a whole view");

// ---- helpers
ok(activeFilters(DEFAULT) === 0 && activeFilters(full) === 13, "activeFilters counts each narrowing filter");
const cl = clearFilters(full);
ok(activeFilters(cl) === 0 && cl.channel === "ptu" && cl.sort === "pay" && cl.m === full.m, "clearFilters keeps channel, sort, open contract");
ok(JSON.stringify(toggle(["Nyx"], "Stanton", ["Stanton", "Pyro", "Nyx"])) === '["Stanton","Nyx"]' && JSON.stringify(toggle(["Nyx"], "Nyx", ["Nyx"])) === "[]", "toggle keeps the given order");
ok(fmtMoney(1234567) === "1,234,567 aUEC" && fmtMoney(8000, "MER") === "8,000 MER", "money: thousands separators, currency");
ok(missionsHref({ bp: full.bp, channel: "live" }) === `./missions.html?bp=${full.bp}`, "incoming blueprint link parses into the bp filter");
ok(parseState(missionsHref({ bp: full.bp, channel: "ptu" }).split("?")[1]).bp === full.bp, "missionsHref -> parseState: bp");
ok(parseState(missionsHref({ m: full.m }).split("?")[1]).m === full.m, "missionsHref -> parseState: m");

// ---- model on the baked data, both channels
for (const file of ["missions.json", "missions-ptu.json"]) {
  const j: unknown = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  if (!isMissionsData(j)) { ok(false, `${file}: missions data`); continue; }
  const d: MissionsData = j;
  const ix = indexMissions(d);
  const views = buildRows(ix);
  ok(views.length === d.rows.length && views.every((v, i) => v.i === i && v.id === d.rows[i].id), `${file}: one view per row (${views.length})`);
  ok(views.every((v) => v.title && !v.title.includes("~mission(") && !v.title.startsWith("@")), `${file}: every view has a readable title`);
  ok(views.filter((v) => v.untitled).length === d.rows.filter((r) => r.t === undefined).length, `${file}: untitled = rows with no title index`);
  ok(views.every((v, i) => v.rep === repGain(d.rows[i]) && v.bps === ix.bpIds[i].length), `${file}: rep and blueprint counts`);

  // default view: released c + l rows only
  const def = filterMissions(ix, toFilter(DEFAULT));
  const hand = d.rows.filter((r) => r.s !== "b" && !r.nr).length;
  ok(def.length === hand && hand === d.counts.released, `${file}: default view = released contracts (${hand})`);

  // a few filters through the page state, against hand counts
  const cnt = (p: Partial<MissionsState>) => filterMissions(ix, toFilter({ ...DEFAULT, ...p })).length;
  const g = d.givers[d.rows.find((r) => r.s === "c" && !r.nr && r.g !== undefined)!.g!];
  ok(cnt({ giver: g }) === d.rows.filter((r) => r.s !== "b" && !r.nr && r.g !== undefined && d.givers[r.g] === g).length, `${file}: giver ${g}`);
  ok(cnt({ sys: ["Nyx"], src: "all", dev: true }) === d.rows.filter((r) => ((r.sy ?? 0) & 4) !== 0).length, `${file}: system Nyx, all rows`);
  ok(cnt({ paid: true, src: "all", dev: true }) === d.rows.filter((r) => Math.max(r.rw ?? 0, r.rwm ?? 0) > 0).length, `${file}: states a payout (reward or its maximum above 0)`);
  ok(cnt({ has: ["bp"], src: "all", dev: true }) === d.rows.filter((r) => r.bp?.length).length, `${file}: has blueprints`);
  ok(cnt({ src: "b", dev: true }) === d.counts.broker, `${file}: broker entries = counts.broker`);

  // sort: every column, empty values last both ways; title order stable
  for (const c of COLS) {
    for (const dir of ["asc", "desc"] as const) {
      const s = sortRows(views, c.key, dir);
      const vals = s.map(c.sort);
      const firstEmpty = vals.findIndex((x) => x == null || x === "");
      const emptyLast = firstEmpty < 0 || vals.slice(firstEmpty).every((x) => x == null || x === "");
      const filled = vals.filter((x) => x != null && x !== "");
      const cmp = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }));
      const ordered = filled.every((x, k) => k === 0 || (dir === "asc" ? cmp(filled[k - 1]!, x!) <= 0 : cmp(filled[k - 1]!, x!) >= 0));
      if (!(s.length === views.length && emptyLast && ordered)) ok(false, `${file}: sort ${c.key} ${dir}`);
    }
  }
  ok(true, `${file}: every column sorts, empty values last both ways`);
  const byPay = sortRows(views, "pay", "desc");
  ok(byPay[0].pay !== null && byPay[byPay.length - 1].pay === null, `${file}: payout desc: stated first, none last`);

  // facets: only values present, counts add up to the rows that carry one
  const f = facets(d);
  const fd = facets(d, { src: DEFAULT.src, dev: DEFAULT.dev });
  ok(fd.givers.every((x) => x.n > 0 && cnt({ giver: x.value }) === x.n) && fd.types.every((x) => cnt({ type: x.value }) === x.n)
    && fd.factions.every((x) => cnt({ faction: x.value }) === x.n), `${file}: default-view facet counts = what picking the option shows (no empty options)`);
  ok(withCurrent(fd.givers, "Nobody")[0].value === "Nobody" && withCurrent(fd.givers, "Nobody")[0].label.includes("not in this view") && withCurrent(fd.givers, "") === fd.givers,
    `${file}: an unknown filter value from a link is offered and marked`);
  ok(f.givers.reduce((a, x) => a + x.n, 0) === d.rows.filter((r) => r.g !== undefined).length, `${file}: giver facet counts`);
  ok(f.types.reduce((a, x) => a + x.n, 0) === d.rows.filter((r) => r.ty !== undefined).length && f.types.every((t) => !t.value.startsWith("missiontype.")), `${file}: type facet counts, keys without prefix`);
  ok(f.factions.every((x) => x.value && !x.value.startsWith("FactionReputation_")), `${file}: faction facet values are URL slugs`);
  ok(f.factions.length > 0 && cnt({ faction: f.factions[0].value, src: "all", dev: true }) === f.factions[0].n, `${file}: faction facet count = filter count (${f.factions[0].label})`);

  // blueprint filter from a pool's blueprint, and its name
  const names = blueprintNames(d);
  const [bid, bname] = [...names][0];
  ok(!!bname && cnt({ bp: bid, src: "all", dev: true }) === (ix.byBlueprint.get(bid)?.length ?? 0), `${file}: bp filter = rows whose pools hold ${bname}`);

  // items split
  const withChoice = d.rows.find((r) => r.it?.some((x) => x[2] >= 0));
  if (withChoice) {
    const gs = itemGroups(withChoice);
    ok(gs.always.length + gs.groups.reduce((a, x) => a + x.entries.length, 0) === withChoice.it!.length, `${file}: item groups keep every entry`);
  }

  // paging
  const p = pageOf(views, 200);
  ok(p.rows.length === Math.min(200, views.length) && p.more === Math.max(0, views.length - 200), `${file}: first page 200, rest counted`);
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all ok");
